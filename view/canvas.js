export const capsuleInfo = {
  W:['幅広','#73f3cb'], S:['減速','#8caaff'], M:['分裂','#d59cff'],
  L:['レーザー','#ff907e'], P:['貫通','#83d7ff'], J:['金','#ffcb67']
};
const brickColors=['#64ddc0','#67bcea','#a49bea','#f09d80','#e7c56c','#6dc6c7'];
const brickColor=b=>({X:'#ff8c65',a:'#a8b8ce','#':'#526479',T:'#f79f72',B:'#f4b85c'}[b.kind] || brickColors[(b.row+Math.floor(b.col/4))%brickColors.length]);
const lerp=(a,b,t)=>a+(b-a)*t;
export class Board {
  constructor(canvas) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d');this.clear();
  }
  clear(){this.bits=[];this.labels=[];this.shake=0;this.pulse=0;this.assist=null;this.fall=null;this.clock=0;}
  consume(events,prefs,cfg) {
    for(const e of events) {
      if(e.type==='break') {
        const color=brickColor(e), count=Math.ceil((e.kind==='X'?10:4)/(prefs.detail==='low'?4:1));
        for(let i=0;i<count && this.bits.length<cfg.particleCap;i++) {
          this.bits.push({x:e.x,y:e.y,vx:(Math.random()-.5)*165,vy:(Math.random()-.7)*125,
            life:.28+Math.random()*.15,delay:e.depth*.024,color,size:2+Math.random()*3});
        }
        if(cfg.chainThresholds.includes(e.chain))this.label(e.x,e.y,'×'+e.mult,'#f8d57c');
        if(e.kind==='X' && e.depth===0)this.shake=.1;
        if(e.kind==='B')this.shake=.1;
      }
      if(e.type==='paddle')this.pulse=.07;
      if(e.type==='pickup')this.label(e.x,e.y-14,e.kind+' '+capsuleInfo[e.kind][0],capsuleInfo[e.kind][1]);
      if(e.type==='bank')this.label(e.x,e.y-45,'+'+e.amount.toLocaleString('ja-JP'),'#ffcb67');
      if(e.type==='tier')this.label(e.x,e.y,'3,000 確定待ち','#ffcb67');
      if(e.type==='open')this.label(cfg.width/2,85,'炉心開放','#ffc37c');
      if(e.type==='assist')this.assist={id:e.brickId,life:1};
      if(e.type==='miss')this.fall={x:e.x,life:.45};
      if(e.type==='goldLost')this.label(e.x,e.y-38,'挑戦終了','#acbccb');
    }
  }
  label(x,y,text,color){this.labels.push({x,y,text,color,life:.8});}
  draw(s,alpha,dt,prefs) {
    const c=this.ctx, cfg=s.cfg, w=cfg.width,h=cfg.height;
    const rect=this.canvas.getBoundingClientRect(), dpr=Math.min(devicePixelRatio||1,2);
    const cw=Math.max(1,Math.round(rect.width*dpr)),ch=Math.max(1,Math.round(rect.height*dpr));
    if(this.canvas.width!==cw || this.canvas.height!==ch){this.canvas.width=cw;this.canvas.height=ch;}
    c.setTransform(cw/w,0,0,ch/h,0,0);c.globalAlpha=1;
    this.clock+=dt;this.shake=Math.max(0,this.shake-dt);this.pulse=Math.max(0,this.pulse-dt);
    const shake=prefs.shake && prefs.detail!=='low'?this.shake/.1*cfg.shakePx:0;
    c.fillStyle='#101a28';c.fillRect(0,0,w,h);c.save();
    c.translate(shake*Math.sin(this.clock*190),shake*Math.cos(this.clock*130));
    c.fillStyle='#243348';
    for(let y=15;y<h;y+=24)for(let x=12;x<w;x+=24)c.fillRect(x,y,1.5,1.5);
    c.strokeStyle='#253448';c.lineWidth=1;c.strokeRect(9,9,w-18,h-18);
    for(const x of [8,w-9]) {
      for(let y=33;y<h-25;y+=52){c.fillStyle='#324253';c.fillRect(x-2,y,4,12);}
    }
    c.fillStyle='#506479';c.font='11px monospace';c.textAlign='left';
    c.fillText('R / 0'+(s.stage+1),24,35);
    c.textAlign='right';c.fillText('CHAIN KILN',w-24,35);
    c.restore();
    this.bricks(s);
    for(const sh of s.shots){const y=lerp(sh.py,sh.y,alpha);c.fillStyle='#ffab84';c.fillRect(sh.x-2,y,4,13);c.fillStyle='#fff0c9';c.fillRect(sh.x-1,y,2,8);}
    for(const b of this.bits) {
      if(b.delay>0){b.delay-=dt;continue;}
      b.life-=dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.vy+=190*dt;
      c.globalAlpha=Math.min(1,Math.max(0,b.life*5));c.fillStyle=b.color;c.fillRect(b.x,b.y,b.size,b.size);
    }
    this.bits=this.bits.filter(b=>b.life>0);c.globalAlpha=1;
    for(const d of s.drops){
      const y=lerp(d.py,d.y,alpha);
      this.round(d.x-13,y-7,26,14,7,capsuleInfo[d.kind][1]);
      c.fillStyle='#102132';c.font='bold 11px monospace';c.textAlign='center';c.fillText(d.kind,d.x,y+4);
    }
    const p=s.paddle, px=lerp(p.px,p.x,alpha), y=cfg.paddleY, pw=p.w;
    if(s.phase==='serve') {
      const sign=s.aim, len=74;c.save();c.setLineDash([4,6]);c.strokeStyle='#77dcc59e';c.lineWidth=2;
      c.beginPath();c.moveTo(px,y-8);c.lineTo(px+sign*len*.423,y-8-len*.906);c.stroke();c.restore();
    }
    const ph=15-2*this.pulse/.07, py=y+15-ph;
    this.round(px-pw/2,py,pw,ph,6,'#345563');this.round(px-pw/2+2,py+1,pw-4,ph-4,5,s.gold?'#ffcf70':'#92f6da');
    for(const side of [-1,1]) {
      const x=px+side*pw*.425;
      this.round(x-pw*.07,py+2,pw*.14,ph-5,3,s.gold?'#e88b46':'#549caa');
      if(s.gold){c.fillStyle='#382611';c.textAlign='center';c.font='bold 9px sans-serif';c.fillText(side<0?'◀':'▶',x,py+10);}
    }
    c.fillStyle=s.gold?'#79512d':'#3b787d';c.textAlign='center';c.font='bold 10px monospace';c.fillText(s.gold?'●':'III',px,py+11);
    for(const b of s.balls) {
      const x=lerp(b.px,b.x,alpha),by=lerp(b.py,b.y,alpha);
      const color=s.gold?.ballId===b.id?'#ffc860':s.effects.P?'#8bdcff':'#98f9df';
      if(b.behind){c.strokeStyle=color+'77';c.lineWidth=4;c.beginPath();c.moveTo(x,by);c.lineTo(x-b.dx*20,by-b.dy*20);c.stroke();}
      c.beginPath();c.arc(x,by,cfg.radius+3,0,Math.PI*2);c.fillStyle=color+'44';c.fill();
      c.beginPath();c.arc(x,by,cfg.radius,0,Math.PI*2);c.fillStyle=color;c.fill();
      c.beginPath();c.arc(x-1,by-1,3.3,0,Math.PI*2);c.fillStyle='#fff';c.fill();
    }
    for(const e of this.labels){e.life-=dt;e.y-=23*dt;c.globalAlpha=Math.min(1,Math.max(0,e.life*4));c.font='bold 15px monospace';c.textAlign='center';c.strokeStyle='#101824';c.lineWidth=3;c.strokeText(e.text,e.x,e.y);c.fillStyle=e.color;c.fillText(e.text,e.x,e.y);}
    this.labels=this.labels.filter(e=>e.life>0);c.globalAlpha=1;
    if(this.assist && (this.assist.life-=dt)<=0)this.assist=null;
    if(this.fall){c.fillStyle='#ff987a';c.textAlign='center';c.fillText('×',this.fall.x,h-8);if((this.fall.life-=dt)<=0)this.fall=null;}
  }
  round(x,y,w,h,r,color){const c=this.ctx;c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();}
  bricks(s){
    const c=this.ctx;
    for(const b of s.bricks) if(b.hp) {
      const {x,y,w,h,kind}=b, color=brickColor(b);
      this.round(x,y+2,w,h,3,'#07101a');this.round(x,y,w,h,3,color);
      c.fillStyle='#ffffff52';c.fillRect(x+3,y+2,w-6,2);
      c.fillStyle='#14213455';c.fillRect(x+2,y+h-4,w-4,3);
      c.strokeStyle='#203142a8';c.lineWidth=1.5;c.textAlign='center';
      const cx=x+w/2,cy=y+h/2; c.fillStyle='#233447';c.font='bold 13px monospace';
      if(kind==='X'){c.beginPath();c.moveTo(cx,cy-6);c.lineTo(cx+6,cy);c.lineTo(cx,cy+6);c.lineTo(cx-6,cy);c.closePath();c.stroke();c.fillRect(cx-2,cy-2,4,4);}
      if('cwj'.includes(kind)){this.round(cx-8,cy-4,16,8,4,kind==='j'?'#fcd077':'#244659');c.fillStyle=kind==='j'?'#503b1e':'#b8f5e6';c.fillRect(cx-2,cy-2,4,4);}
      if(kind==='#'){c.fillStyle='#8996a5';c.fillRect(x+4,cy-1,3,3);c.fillRect(x+w-7,cy-1,3,3);}
      if(kind==='T')c.fillText('ϟ',cx,cy+5);
      if((kind==='a'||kind==='T') && b.hp===1){c.beginPath();c.moveTo(cx-3,y);c.lineTo(cx+1,cy-2);c.lineTo(cx-3,cy+1);c.lineTo(cx+4,y+h);c.stroke();}
      if(kind==='B'){this.round(x+3,y+4,w-6,h-8,2,s.coreOpen?'#44291d':'#4c5965');c.fillStyle=s.coreOpen?'#ffc766':'#9ba9b8';for(let i=0;i<b.hp;i++)c.fillRect(x+7+i*5,cy-4,3,8);}
      if(this.assist?.id===b.id){c.lineWidth=2;c.strokeStyle='#fff5a7';c.strokeRect(x-1,y-1,w+2,h+2);}
    }
  }
}
