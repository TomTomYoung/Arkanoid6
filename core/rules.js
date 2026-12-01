import {clamp, direction, returnAngle} from './physics.js';

export const blocks = {
  o:[1,100], a:[2,250], X:[1,150], '#':[-1,0],
  c:[1,100], w:[1,100], j:[1,100], T:[2,300], B:[6,2000]
};
export function emit(s, type, fields = {}) { s.events.push({type, ...fields}); }
export function targets(s) {
  return s.bricks.filter(b => b.hp > 0 && (b.kind !== 'B' || s.coreOpen));
}
export function score(s, amount) {
  s.score += amount;
  s.stageScores[s.stage] += amount;
}
function bank(s, amount) {
  score(s,amount);
  s.goldBest = Math.max(s.goldBest,amount);
  emit(s,'bank',{amount,x:s.paddle.x,y:s.cfg.paddleY});
  s.gold = null;
}
export function settleGold(s) {
  if (s.gold) bank(s,s.cfg.prizes[s.gold.tier]);
}
export function failGold(s) {
  if (s.gold) emit(s,'goldLost',{x:s.paddle.x,y:s.cfg.paddleY});
  s.gold = null;
}
function goldReturn(s,ball,u) {
  const g = s.gold;
  if (!g || (g.ballId !== null && g.ballId !== ball.id)) return;
  if (g.chasing) return failGold(s);
  if (Math.abs(u) <= 0.7 + 1e-9) return settleGold(s);
  g.ballId = ball.id;
  g.chasing = true;
  g.count = 0;
  emit(s,'wager',{x:ball.x,y:ball.y});
}
function goldBreak(s,ball) {
  const g=s.gold;
  if (!g?.chasing || g.ballId !== ball.id) return;
  if (++g.count < (g.tier === 0 ? 4 : 6)) return;
  g.chasing = false;
  g.tier++;
  if (g.tier === 2) return settleGold(s);
  emit(s,'tier',{x:ball.x,y:ball.y,amount:s.cfg.prizes[g.tier]});
}

export function returnBall(s,ball,paddleVX) {
  const c = s.cfg, u = clamp((ball.x-s.paddle.x)/(s.paddle.w/2),-1,1);
  let angle = returnAngle(u,paddleVX,c);
  const remaining = targets(s);
  if (remaining.length <= 3 && remaining.length && s.ticks-s.lastDamage >= 12*c.stepHz) {
    const distance = b => Math.hypot(b.x+b.w/2-ball.x,b.y+b.h/2-ball.y);
    const target = remaining.reduce((a,b) => distance(b)<distance(a) ? b : a);
    const wanted = Math.atan2(target.x+target.w/2-ball.x,ball.y-target.y-target.h/2)*180/Math.PI;
    angle = clamp(angle+clamp(wanted-angle,-8,8),-c.maxAngle,c.maxAngle);
    s.lastDamage = s.ticks;
    emit(s,'assist',{brickId:target.id});
  }
  Object.assign(ball,direction(angle),{speed:Math.min(c.speedMax,ball.speed+c.speedStep),chain:0,behind:false,history:[]});
  goldReturn(s,ball,u);
  emit(s,'paddle',{x:ball.x,y:ball.y,u});
}

export function hitBrick(s, target, source, piercing = false) {
  const explosions = [];
  function damage(b, power, depth, direct) {
    if (!b || b.hp <= 0 || (b.kind === 'B' && (!s.coreOpen || !source || !direct))) return;
    b.hp = Math.max(0,b.hp-power);
    s.lastDamage = s.ticks;
    const x=b.x+b.w/2,y=b.y+b.h/2;
    if (b.hp) { emit(s,'damage',{x,y,kind:b.kind}); return; }
    if (b.kind === 'T' && !s.bricks.some(item=>item.kind==='T' && item.hp)) {
      s.coreOpen = true;
      emit(s,'open',{x,y});
    }
    let mult=1;
    if (source) {
      source.chain++;
      mult += s.cfg.chainThresholds.filter(n=>source.chain>=n).length;
      s.maxChain=Math.max(s.maxChain,source.chain);
      goldBreak(s,source);
    }
    score(s,blocks[b.kind][1]*mult);
    emit(s,'break',{x,y,kind:b.kind,depth,chain:source?.chain || 0,mult,row:b.row,col:b.col});
    if (b.capsule) s.drops.push({id:s.nextId++,kind:b.capsule,x,y,px:x,py:y});
    if (b.kind === 'X') explosions.push({b,depth});
  }
  const goesThrough = piercing && 'oacwjX'.includes(target.kind);
  damage(target,goesThrough ? 2 : 1,0,true);
  for (let i=0;i<explosions.length;i++) {
    const {b,depth}=explosions[i];
    for (let row=b.row-1;row<=b.row+1;row++) {
      for (let col=b.col-1;col<=b.col+1;col++) {
        if (col>=0 && col<11 && row>=0 && (row!==b.row || col!==b.col))
          damage(s.grid[row*11+col],1,depth+1,false);
      }
    }
  }
  return goesThrough;
}
export function getCapsule(s,kind) {
  const p = s.paddle, c=s.cfg;
  emit(s,'pickup',{kind,x:p.x,y:c.paddleY});
  if (kind === 'J') {
    if (s.gold) {
      score(s,c.prizes[0]); s.goldBest=Math.max(s.goldBest,c.prizes[0]);
      emit(s,'bank',{amount:c.prizes[0],x:p.x,y:c.paddleY});
    } else s.gold={tier:0,chasing:false,count:0,ballId:null};
  } else if (kind === 'M') {
    const live = s.balls.filter(b=>!b.lost);
    if (!live.length) return;
    if (live.length===3) {score(s,300); return;}
    const parent=live.reduce((a,b)=>b.y>a.y ? b : a);
    const deg=Math.atan2(parent.dx,-parent.dy)*180/Math.PI;
    const angles=live.length===1 ? [-18,18] : [18];
    for (const offset of angles) s.balls.push({...parent,...direction(deg+offset),
      px:parent.x,py:parent.y,id:s.nextId++,chain:0,history:[],contacts:0});
  } else {
    s.effects[kind]=Math.round(c.timers[kind]*c.stepHz);
    if (kind==='W') {
      p.w=144;
      p.x=clamp(p.x,p.w/2,c.width-p.w/2);
    }
    if (kind==='S') s.slowRecovery=0;
  }
}
