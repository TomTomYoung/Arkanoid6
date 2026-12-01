const prefix='arkanoid6.v1.';
let available=true;
function read(key){try{const raw=localStorage.getItem(prefix+key);return raw?JSON.parse(raw):null;}catch{return null;}}
function write(key,data){try{localStorage.setItem(prefix+key,JSON.stringify(data));return true;}catch{available=false;return false;}}
export const storageAvailable=()=>available;
const integer=n=>Number.isSafeInteger(n) && n>=0;
export function settings(){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const v=read('settings') || {};
  return {volume:typeof v.volume==='number' && v.volume>=0 && v.volume<=100?v.volume:65,
    muted:v.muted===true,shake:typeof v.shake==='boolean'?v.shake:!reduced,
    detail:['full','low'].includes(v.detail)?v.detail:reduced?'low':'full'};
}
export const saveSettings=value=>write('settings',value);
export function records(count){
  const stored=read('records') || {};
  return {best:integer(stored.best)?stored.best:0,rounds:Array.from({length:count},(_,i)=>integer(stored.rounds?.[i])?stored.rounds[i]:0),
    last:stored.last && integer(stored.last.seed) && integer(stored.last.score)?stored.last:null};
}
export const saveRecords=value=>write('records',value);
