import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame,step,pause,resume} from '../core/game.js';
import {returnAngle,sweepCircle} from '../core/physics.js';
import {getCapsule,hitBrick,returnBall} from '../core/rules.js';
import {capsulePlan} from '../core/random.js';
import {recordFrame} from '../input.js';

const json=name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const stages=json('stages'),cfg=json('balance');
function fresh(){return createGame(stages,cfg,123456);}
function play(s){step(s,{pressed:true});return s.balls[0];}
function advance(s,n){for(let i=0;i<n;i++)step(s);}
function go(s,index){
  while(s.stage<index){
    play(s);for(const b of s.bricks)if(b.hp>0)b.hp=0;
    step(s);advance(s,Math.round(.7*cfg.stepHz));
  }
}
function hitNormals(s,ball,count){for(const b of s.bricks.filter(x=>x.kind==='o' && x.hp).slice(0,count))hitBrick(s,b,ball);}
function golden(s,ball,u){ball.x=s.paddle.x+s.paddle.w/2*u;returnBall(s,ball,0);}

test('six layouts, counts and launch speed',()=>{
  const counts=[37,29,31,34,48,22],s=fresh();
  for(let i=0;i<6;i++){
    go(s,i);assert.equal(s.bricks.filter(b=>b.hp>0).length,counts[i]);assert.equal(s.balls[0].speed,cfg.initialSpeed[i]);
  }
});
test('fixed bag, stable capsules and fixed gold',()=>{
  const p=capsulePlan(stages,79,cfg.bag),items=[];
  stages.forEach((l,i)=>[...l.rows.join('')].forEach((k,j)=>{if(k==='c')items.push(p[i][j]);if(k==='j')assert.equal(p[i][j],'J');}));
  assert.equal(items.slice(0,12).sort().join(''),[...cfg.bag].sort().join(''));
  assert.deepEqual(p,capsulePlan(stages,79,cfg.bag));assert.notDeepEqual(p,capsulePlan(stages,7,cfg.bag));
});
test('paddle angle and swept moving circle handle faces, seams and corners',()=>{
  for(const [u,a] of [[0,0],[.5,31],[-1,-62]])assert.equal(returnAngle(u,0,cfg),a);
  const box={x:10,y:20,w:46,h:22};
  assert.equal(sweepCircle(20,0,0,1000,6,box,.05).t,.014);
  assert.equal(sweepCircle(4,13,0,590,6,box,.008),null);
  const corner=sweepCircle(3,13,500,500,6,box,.02);assert.ok(Math.abs(corner.nx+Math.SQRT1_2)<1e-6);
  assert.equal(sweepCircle(20,50,0,-590,6,box,.05,true),null);
  const s=fresh(),b=play(s);b.x=300;b.y=632;b.dx=0;b.dy=1;b.speed=590;
  step(s,{axis:1});assert.ok(b.dy<0);assert.equal(s.events.filter(e=>e.type==='paddle').length,1);
  const seam=fresh(),orb=play(seam);
  Object.assign(orb,{x:71,y:136,dx:0,dy:-1,speed:590});
  const a=seam.grid[0],d=seam.grid[1];seam.grid[11].hp=0;seam.grid[12].hp=0;
  for(let i=0;i<5;i++)step(seam);
  assert.equal(a.hp+d.hp,0);assert.ok(seam.score===200);assert.equal(seam.capHits,0);
});
test('one shot in stage two destroys 17 cells and releases two capsules',()=>{
  const s=fresh();go(s,1);const b=play(s);Object.assign(b,{x:287,y:181,dx:0,dy:-1,speed:590});
  for(let i=0;i<9 && !b.chain;i++)step(s);
  assert.equal(b.chain,17);assert.equal(s.drops.length,2);assert.equal(s.bricks.filter(x=>x.hp>0).length,12);
});
test('a volley of eight normals scores 1400, lasers score base and explosions propagate',()=>{
  const s=fresh(),b=play(s);hitNormals(s,b,8);assert.equal(s.score,1400);
  const l=fresh();go(l,1);const before=l.score;hitBrick(l,l.grid[27],null);
  assert.equal(l.score-before,7*150+10*100);assert.equal(l.maxChain,0);
});
test('gold cash out, misses and tiers, independent of laser and other balls',()=>{
  for(const [choice,amount] of [[0,1000],[1,3000],[2,8000]]){
    const s=fresh(),b=play(s);getCapsule(s,'J');golden(s,b,choice?.9:.7);
    if(choice){hitNormals(s,b,4);assert.equal(s.gold.tier,1);golden(s,b,choice===1?0:-1);}
    if(choice===2)hitNormals(s,b,6);
    assert.equal(s.gold,null);assert.equal(s.goldBest,amount);
  }
  const s=fresh(),b=play(s);getCapsule(s,'J');golden(s,b,1);getCapsule(s,'M');
  hitNormals(s,null,2);hitNormals(s,s.balls[1],2);hitNormals(s,b,3);
  assert.equal(s.gold.count,3);golden(s,b,1);assert.equal(s.gold,null);assert.equal(s.goldBest,0);
  getCapsule(s,'J');golden(s,b,1);Object.assign(b,{y:709,dy:1,dx:0});step(s);
  assert.equal(s.gold,null);assert.equal(s.lives,3);assert.equal(s.balls.length,2);
});
test('W S M L P can coexist and do not grant extra lives',()=>{
  const s=fresh(),b=play(s);
  for(const k of 'WSMLP')getCapsule(s,k);
  assert.equal(s.paddle.w,144);assert.equal(s.balls.length,3);
  assert.ok(Object.values(s.effects).every(v=>v>0));getCapsule(s,'M');assert.equal(s.score,300);
  step(s,{held:true});assert.equal(s.shots.length,2);
  const target=s.bricks.find(x=>x.kind==='o');assert.equal(hitBrick(s,target,b,true),true);
  for(const orb of s.balls){orb.y=709;orb.dy=1;orb.dx=0;}
  step(s);assert.equal(s.lives,2);assert.equal(s.phase,'miss');assert.equal(s.paddle.w,96);
  advance(s,54);assert.equal(s.phase,'serve');assert.equal(target.hp,0);assert.equal(s.balls[0].speed,360);
});
test('core requires both towers then six direct hits and takes priority over loss',()=>{
  const s=fresh();go(s,5);const b=play(s),boss=s.bricks.find(x=>x.kind==='B');
  hitBrick(s,boss,b,true);assert.equal(boss.hp,6);
  for(const tower of s.bricks.filter(x=>x.kind==='T')){hitBrick(s,tower,null);hitBrick(s,tower,b);}
  assert.equal(s.coreOpen,true);hitBrick(s,boss,null);assert.equal(boss.hp,6);
  for(let i=0;i<6;i++)hitBrick(s,boss,b,true);
  getCapsule(s,'J');golden(s,b,1);b.y=709;b.dx=0;b.dy=1;step(s);
  assert.equal(s.phase,'clear');assert.equal(s.lives,3);assert.equal(s.goldBest,1000);
  advance(s,84);assert.equal(s.phase,'result');assert.equal(s.won,true);
});
test('three final falls end the run; pause freezes physics',()=>{
  const s=fresh();pause(s);const snap=JSON.stringify(s.balls);advance(s,45);assert.equal(JSON.stringify(s.balls),snap);resume(s);
  for(let i=0;i<3;i++){const b=play(s);b.y=709;b.dx=0;b.dy=1;step(s);advance(s,54);}
  assert.equal(s.phase,'result');assert.equal(s.lives,0);assert.equal(s.won,false);
});
test('same quantized input log reproduces the run across rendering schedules',()=>{
  const s=fresh(),record={frames:[]};
  for(let i=0;i<2800;i++){
    const f={axis:0,x:Math.round((288+225*Math.sin(i*.013))*256)/256,pressed:i%80===0,held:i%11<3};
    recordFrame(record,f);step(s,f);
  }
  const tape=record.frames.flatMap(f=>Array(f.repeat).fill(f));
  for(const hz of [30,60,120]){
    const other=fresh(),per=cfg.stepHz/hz;
    for(let i=0;i<tape.length;i+=per)for(const f of tape.slice(i,i+per))step(other,f);
    assert.deepEqual(other,s);
  }
});
