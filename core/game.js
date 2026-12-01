import {ballContact, clamp, direction, EPS, sweepCircle} from './physics.js';
import {blocks, emit, failGold, getCapsule, hitBrick, returnBall, score, settleGold} from './rules.js';
import {capsulePlan} from './random.js';

export function validate(stages,cfg) {
  if (stages.length!==cfg.initialSpeed.length) throw Error('面数と初速の個数が一致しません');
  for (const [i,stage] of stages.entries()) {
    if (!stage.rows.length || stage.rows.some(row=>row.length!==11 || [...row].some(k=>k!=='.' && !blocks[k]))) throw Error('盤面定義が不正です '+(i+1));
    const last=i===stages.length-1, cells=stage.rows.join('');
    if ([...cells].filter(k=>k==='T').length!==(last?2:0) || [...cells].filter(k=>k==='B').length!==(last?1:0)) throw Error('塔と炉心の配置が不正です');
  }
}
function serve(s) {
  const c=s.cfg;
  s.phase='serve'; s.lastDamage=s.ticks;
  s.paddle={x:c.width/2,px:c.width/2,w:c.paddleWidth};
  s.aim=1;
  const x=s.paddle.x,y=c.paddleY-c.radius-0.01;
  s.balls=[{id:s.nextId++,x,y,px:x,py:y,...direction(25),speed:c.initialSpeed[s.stage],chain:0,history:[],behind:false}];
}
function clearEffects(s) {
  s.drops=[]; s.shots=[]; s.effects={W:0,S:0,L:0,P:0};
  s.slowRecovery=0; s.fireDelay=0; s.paddle.w=s.cfg.paddleWidth;
}
function enter(s,index) {
  const c=s.cfg;
  s.stage=index; s.grid=[]; s.bricks=[]; s.coreOpen=false;
  s.stages[index].rows.forEach((row,y)=>[...row].forEach((kind,x)=>{
    if (kind==='.') return;
    const id=y*11+x, b={id,kind,row:y,col:x,hp:blocks[kind][0],capsule:s.plan[index][id],
      x:c.gridX+x*c.colPitch,y:c.gridY+y*c.rowPitch,w:c.brickWidth,h:c.brickHeight};
    s.grid[id]=b; s.bricks.push(b);
  }));
  clearEffects(s); serve(s);
}
export function createGame(stages,cfg,seed) {
  validate(stages,cfg);
  const s={cfg,stages,seed:seed>>>0 || 1,stage:0,score:0,lives:3,maxChain:0,goldBest:0,
    ticks:0,nextId:1,events:[],gold:null,capHits:0,paddle:{},stageScores:stages.map(()=>0),won:false};
  s.plan=capsulePlan(stages,s.seed,cfg.bag);
  enter(s,0); return s;
}
export function pause(s) {
  if (['serve','play','miss','clear'].includes(s.phase)) {s.beforePause=s.phase; s.phase='paused';}
}
export function resume(s) { if(s.phase==='paused') s.phase=s.beforePause; }
function speedFactor(s) {
  return s.effects.S ? 0.75 : 1-0.25*s.slowRecovery/(s.cfg.stepHz/2);
}
function move(s,dt,paddleV) {
  const c=s.cfg,p=s.paddle,factor=speedFactor(s);
  p.x=clamp(p.x+paddleV*dt,p.w/2,c.width-p.w/2);
  for (const b of s.balls) if (!b.lost && b.contacts<8) {
    b.x+=b.dx*b.speed*factor*dt; b.y+=b.dy*b.speed*factor*dt;
    if (!b.behind && b.y+c.radius<c.gridY) {b.behind=true;emit(s,'behind',{x:b.x,y:b.y});}
  }
  for (const d of s.drops) d.y+=c.dropSpeed*dt;
  for (const shot of s.shots) shot.y-=780*dt;
}
function nextEvent(s,remain,paddleV) {
  let event=null;
  function offer(t,priority,id,type,object,detail) {
    if (t < -EPS || t > remain+EPS) return;
    const earlier=!event || t<event.t-EPS;
    if (earlier || (Math.abs(t-event.t)<=EPS && (priority<event.priority || (priority===event.priority && id<event.id))))
      event={t:clamp(t,0,remain),priority,id,type,object,detail};
  }
  for (const b of s.balls) if(!b.lost && b.contacts<8) {
    const hit=ballContact(s,b,remain,paddleV,speedFactor(s));
    if(hit) {
      const loss=hit.contacts.every(e=>e.type==='loss');
      offer(hit.t,loss?3:1,b.id,loss?'loss':'ball',b,hit.contacts);
    }
  }
  for (const d of s.drops) {
    const box={x:s.paddle.x-s.paddle.w/2-12,y:s.cfg.paddleY-7,w:s.paddle.w+24,h:s.cfg.paddleHeight+14};
    if (d.x>=box.x && d.x<=box.x+box.w && d.y>=box.y && d.y<=box.y+box.h) offer(0,0,d.id,'drop',d);
    else {
      const hit=sweepCircle(d.x,d.y,-paddleV,s.cfg.dropSpeed,0,box,remain);
      if(hit) offer(hit.t,0,d.id,'drop',d);
    }
  }
  for(const shot of s.shots) {
    for(const brick of s.bricks) if(brick.hp && shot.x>=brick.x && shot.x<=brick.x+brick.w && shot.y>=brick.y)
      offer(Math.max(0,(shot.y-brick.y-brick.h)/780),2,shot.id,'shot',shot,brick);
  }
  return event;
}
function rebound(s,b,hits,paddleV) {
  if (++b.contacts===8) s.capHits++;
  const solids=[];
  for (const h of hits) {
    if(h.type==='brick' && !h.brick.hp) continue;
    if(h.type==='brick' && hitBrick(s,h.brick,b,s.effects.P>0)) continue;
    if(h.type!=='loss') solids.push(h);
  }
  if (!solids.length) return;
  const pad=solids.find(h=>h.type==='paddle');
  if (pad) {
    returnBall(s,b,paddleV);
    // A return against the side wall must point back into the playfield.
    if (solids.some(h=>h.type==='wall' && h.nx*b.dx<0)) b.dx*=-1;
  }
  let nx=0,ny=0;
  for (const h of solids) {nx+=h.nx;ny+=h.ny;}
  let n=Math.hypot(nx,ny);
  if (n<EPS) {nx=solids[0].nx;ny=solids[0].ny;n=1;}
  nx/=n; ny/=n;
  if (!pad) {
    const dot=b.dx*nx+b.dy*ny;
    if(dot<0){b.dx-=2*dot*nx;b.dy-=2*dot*ny;}
    if (solids.every(h=>h.type==='wall' || h.brick?.kind==='#')) {
      const surface=solids.map(h=>h.brick ? 's'+h.brick.id : h.nx+','+h.ny).join('/');
      b.history.push(surface); if(b.history.length>6)b.history.shift();
      if(b.history.length===6 && b.history.every((v,i,a)=>v===a[i%2]) && Math.abs(b.dy)<0.1) {
        const angle=Math.atan2(b.dy,Math.abs(b.dx))+5*Math.PI/180;
        b.dx=Math.sign(b.dx)*Math.cos(angle); b.dy=Math.sin(angle); b.history=[];
      }
      emit(s,'wall',{x:b.x,y:b.y});
    } else b.history=[];
  }
  b.x=clamp(b.x+0.01*nx,s.cfg.radius,s.cfg.width-s.cfg.radius); b.y=Math.max(s.cfg.radius,b.y+0.01*ny);
}
function play(s,input,paddleV,dt) {
  const c=s.cfg;
  if (s.effects.L && input.held && !s.fireDelay) {
    for(const sign of [-1,1]) {
      const x=s.paddle.x+sign*(s.paddle.w/2-4),y=c.paddleY-1;
      s.shots.push({id:s.nextId++,x,y,px:x,py:y});
    }
    s.fireDelay=c.stepHz/4; emit(s,'laser');
  }
  for(const b of s.balls)b.contacts=0;
  let remain=dt, goldLost=false;
  while(remain>EPS) {
    const e=nextEvent(s,remain,paddleV);
    if(!e){move(s,remain,paddleV);break;}
    move(s,e.t,paddleV); remain-=e.t;
    if(e.type==='ball') rebound(s,e.object,e.detail,paddleV);
    if(e.type==='loss'){s.lastFallX=e.object.x;e.object.lost=true;if(s.gold?.ballId===e.id)goldLost=true;}
    if(e.type==='shot'){s.shots=s.shots.filter(x=>x!==e.object);hitBrick(s,e.detail,null);}
    if(e.type==='drop'){s.drops=s.drops.filter(x=>x!==e.object);getCapsule(s,e.object.kind);}
  }
  s.shots=s.shots.filter(x=>x.y>=0);
  s.drops=s.drops.filter(x=>x.y-7<=c.height);
  s.balls=s.balls.filter(x=>!x.lost);
  const boss=s.bricks.find(b=>b.kind==='B');
  if(boss ? !boss.hp : !s.bricks.some(b=>b.hp>0)) {
    settleGold(s); score(s,s.lives*500); clearEffects(s);
    s.phase='clear';s.wait=Math.round(0.7*c.stepHz);emit(s,'clear',{index:s.stage});
  } else if(!s.balls.length) {
    failGold(s);clearEffects(s);s.lives--;s.paddle.x=c.width/2;s.paddle.px=s.paddle.x;
    s.phase='miss';s.wait=Math.round(0.45*c.stepHz);emit(s,'miss',{x:s.lastFallX ?? s.paddle.x});
  } else if(goldLost) failGold(s);
}
export function step(s,input={}) {
  s.events.length=0;
  if(['paused','result','title'].includes(s.phase)) return s.events;
  const c=s.cfg,dt=1/c.stepHz,p=s.paddle;
  p.px=p.x;
  for(const o of [...s.balls,...s.drops,...s.shots]){o.px=o.x;o.py=o.y;}
  if(s.phase==='clear' || s.phase==='miss') {
    if (--s.wait<=0) {
      if(s.phase==='clear' && s.stage===s.stages.length-1) {s.phase='result';s.won=true;}
      else if(!s.lives) s.phase='result';
      else if(s.phase==='clear') enter(s,s.stage+1);
      else serve(s);
    }
    return s.events;
  }
  const wanted=input.x==null ? p.x+(input.axis || 0)*c.paddleSpeed*dt : input.x;
  const target=clamp(wanted,p.w/2,c.width-p.w/2);
  const paddleV=clamp((target-p.x)/dt,-c.paddleSpeed,c.paddleSpeed);
  if(Math.abs(paddleV)>EPS)s.aim=Math.sign(paddleV);
  if(s.phase==='serve') {
    p.x+=paddleV*dt;
    const b=s.balls[0]; b.x=p.x;
    if(input.pressed){Object.assign(b,direction(25*s.aim));s.phase='play';emit(s,'launch',{x:b.x,y:b.y});}
    return s.events;
  }
  s.ticks++;
  if(s.fireDelay>0)s.fireDelay--;
  if(s.slowRecovery>0)s.slowRecovery--;
  play(s,input,paddleV,dt);
  for(const k of Object.keys(s.effects)) {
    if(s.effects[k]>0 && --s.effects[k]===0) {
      if(k==='W')p.w=c.paddleWidth;
      if(k==='S')s.slowRecovery=c.stepHz/2;
    }
  }
  return s.events;
}
