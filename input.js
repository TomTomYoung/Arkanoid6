import {clamp} from './core/physics.js';
export function bindInput({canvas,drag,fire,getState,canPlay,onPause,unlock}) {
  const keys=new Set(),buttons=new Set();
  let x=null,pressed=false,dragging=null;
  function reset(){keys.clear();buttons.clear();pressed=false;x=null;dragging=null;}
  function down(id){if(!buttons.has(id)){if(!buttons.size)pressed=true;buttons.add(id);}unlock();}
  window.addEventListener('keydown',e=>{
    if(e.code==='Escape' && !e.repeat && !document.querySelector('dialog[open]')){e.preventDefault();onPause();return;}
    if(!canPlay() || e.target.matches('button,input,select,summary'))return;
    if(['ArrowLeft','ArrowRight','KeyA','KeyD','Space'].includes(e.code)){
      e.preventDefault();keys.add(e.code);if(e.code==='Space'&&!e.repeat)down('key');
      if(e.code!=='Space')x=null;
    }
  });
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')buttons.delete('key');});
  function boardX(e){const b=canvas.getBoundingClientRect();return (e.clientX-b.left)/b.width*getState().cfg.width;}
  canvas.addEventListener('pointermove',e=>{if(canPlay() && e.pointerType!=='touch')x=boardX(e);});
  canvas.addEventListener('pointerdown',e=>{
    if(!canPlay()||e.button!==0||e.pointerType==='touch')return;
    e.preventDefault();document.activeElement?.blur?.();canvas.setPointerCapture(e.pointerId);x=boardX(e);down('p'+e.pointerId);
  });
  drag.addEventListener('pointerdown',e=>{
    if(!canPlay()||dragging)return;
    drag.setPointerCapture(e.pointerId);dragging={id:e.pointerId,start:e.clientX,paddle:getState().paddle.x};unlock();
  });
  drag.addEventListener('pointermove',e=>{
    if(dragging?.id!==e.pointerId || !canPlay())return;
    const s=getState();x=clamp(dragging.paddle+(e.clientX-dragging.start)*s.cfg.width/canvas.getBoundingClientRect().width,0,s.cfg.width);
  });
  fire.addEventListener('pointerdown',e=>{
    if(!canPlay())return;e.preventDefault();fire.setPointerCapture(e.pointerId);down('p'+e.pointerId);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>{
    buttons.delete('p'+e.pointerId);if(dragging?.id===e.pointerId)dragging=null;
  });
  function frame(){
    const left=keys.has('ArrowLeft') || keys.has('KeyA'),right=keys.has('ArrowRight') || keys.has('KeyD');
    const f={x:x===null?null:Math.round(x*256)/256,axis:Number(right)-Number(left),held:buttons.size>0,pressed};
    pressed=false;return f;
  }
  return {frame,reset};
}
export function recordFrame(record,input){
  const last=record.frames.at(-1);
  if(last && last.x===input.x && last.axis===input.axis && last.held===input.held && last.pressed===input.pressed)last.repeat++;
  else record.frames.push({...input,repeat:1});
}
