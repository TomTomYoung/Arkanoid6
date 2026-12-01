export class Sounds {
  constructor(){this.ctx=null;this.voices=new Set();}
  unlock(){
    try {
      if(!this.ctx){const Audio=window.AudioContext||window.webkitAudioContext;if(Audio)this.ctx=new Audio();}
      if(this.ctx?.state==='suspended')this.ctx.resume().catch(()=>{});
    }catch{}
  }
  tone(hz,end,duration,wave,amplitude,delay=0){
    const a=this.ctx;if(!a || a.state!=='running' || this.voices.size>=12 || amplitude<=0)return;
    const osc=a.createOscillator(),gain=a.createGain(),start=a.currentTime+delay;
    osc.type=wave;osc.frequency.setValueAtTime(hz,start);osc.frequency.exponentialRampToValueAtTime(end,start+duration);
    gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(Math.max(.00015,amplitude),start+.004);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(gain).connect(a.destination);this.voices.add(osc);
    osc.onended=()=>{this.voices.delete(osc);gain.disconnect();osc.disconnect();};
    osc.start(start);osc.stop(start+duration+.01);
  }
  silence(){for(const o of this.voices){try{o.stop();}catch{}}this.voices.clear();}
  play(events,prefs){
    if(prefs.muted)return;
    const vol=prefs.volume/100*.17;
    const tone=(hz,end,d,w='sine',v=.55,delay=0)=>this.tone(hz,end,d,w,v*vol,delay);
    const sequence=(notes,spacing=.064)=>notes.forEach((n,i)=>tone(n,n*1.01,.14,'triangle',.7,i*spacing));
    const rank=e=>e.type==='miss'||e.type==='clear'?0:e.type==='break' && (e.kind==='X'||[4,8,12].includes(e.chain))?1:2;
    for(const e of [...events].sort((a,b)=>rank(a)-rank(b))){
      switch(e.type){
        case 'paddle': tone(185,63,.10,'triangle',1);tone(720+420*Math.abs(e.u),270,.045);break;
        case 'wall':tone(240,160,.04,'triangle',.23);break;
        case 'break':{
          if(e.kind==='X')tone(125,32,.15,'sawtooth',.45,e.depth*.024);
          if([4,8,12].includes(e.chain))sequence([330,415,520].map(n=>n*(1+(e.mult-2)*.2)),.027);
          else tone(580+e.mult*85,190,.06,'triangle',.62,e.depth*.024);
          break;
        }
        case 'damage':tone(175,86,.07,'square',.28);break;
        case 'launch':tone(290,650,.11);break;
        case 'laser':tone(920,250,.07,'sawtooth',.26);break;
        case 'pickup':sequence([440,660]);break;
        case 'wager':tone(190,450,.2,'triangle');break;
        case 'tier':sequence([523,659,784]);break;
        case 'bank':sequence(e.amount>=8000?[523,659,784,1046]:[880,1175],.06);break;
        case 'behind':sequence([400,600,800],.032);break;
        case 'miss':this.silence();tone(300,47,.27,'triangle',1);return;
        case 'clear':sequence([392,494,587,784]);break;
        case 'open':sequence([247,370,494]);break;
        case 'goldLost':tone(350,140,.11);break;
      }
    }
  }
}
