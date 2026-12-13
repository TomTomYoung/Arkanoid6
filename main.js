import {createGame,step,pause,resume} from './core/game.js';
import {Board,capsuleInfo} from './view/canvas.js';
import {Sounds} from './view/audio.js';
import {bindInput,recordFrame} from './input.js';
import {settings,records,saveRecords,saveSettings,storageAvailable} from './storage.js';

const $=id=>document.getElementById(id);
async function readJson(url){const r=await fetch(url);if(!r.ok)throw Error(url);return r.json();}
async function startApp(){
  const [stages,cfg]=await Promise.all([readJson('./data/stages.json'),readJson('./data/balance.json')]);
  const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0]||1;
  let state=createGame(stages,cfg,newSeed()),recording=null,priorBest=0,previousOverlay='';
  state.phase='title';
  const board=new Board($('game')),sounds=new Sounds(),prefs=settings(),history=records(stages.length);
  const fmt=n=>n.toLocaleString('ja-JP');
  const canPlay=()=>!$('options').open && ['play','serve'].includes(state.phase);
  let previousTime=0,accumulator=0;
  const input=bindInput({canvas:$('game'),drag:$('drag'),fire:$('fire'),getState:()=>state,canPlay,onPause:togglePause,unlock:()=>sounds.unlock()});
  const stageItems=stages.map((stage,i)=>{
    const li=document.createElement('li'),num=document.createElement('b');num.textContent=String(i+1).padStart(2,'0');
    li.append(num,document.createTextNode(stage.name));$('stages').append(li);return li;
  });
  for(const [key,[name,color]] of Object.entries(capsuleInfo)){
    const li=document.createElement('li'),icon=document.createElement('span');
    icon.className='capsule';icon.style.setProperty('--hue',color);icon.textContent=key;li.append(icon,document.createTextNode(name));$('capsules').append(li);
  }
  function restart(seed){
    sounds.unlock();state=createGame(stages,cfg,seed);priorBest=history.best;
    recording={version:cfg.version,seed:state.seed,frames:[]};
    board.clear();input.reset();accumulator=0;previousTime=0;previousOverlay='';
    document.activeElement?.blur?.();updateUI();
  }
  function togglePause(){
    if($('options').open)return;
    if(state.phase==='paused'){sounds.unlock();resume(state);document.activeElement?.blur?.();}
    else pause(state);
    input.reset();sounds.silence();accumulator=0;previousTime=0;updateUI();
  }
  function suspend(){
    pause(state);input.reset();sounds.silence();accumulator=0;previousTime=0;updateUI();
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();});
  window.addEventListener('blur',suspend);
  $('pause').onclick=togglePause;
  function syncPrefs(){
    $('sound').textContent=prefs.muted?'♪ 消音':'♪ 音声';$('sound').setAttribute('aria-pressed',String(!prefs.muted));
    $('volume').value=prefs.volume;$('muted').checked=prefs.muted;$('shake').checked=prefs.shake;$('detail').value=prefs.detail;
  }
  $('sound').onclick=()=>{sounds.unlock();prefs.muted=!prefs.muted;if(prefs.muted)sounds.silence();saveSettings(prefs);syncPrefs();$('sound').blur();};
  $('settings').onclick=()=>{suspend();$('options').showModal();};
  $('options').addEventListener('close',()=>{$('settings').blur();updateUI();});
  for(const id of ['volume','muted','shake','detail'])$(id).addEventListener('input',()=>{
    prefs.volume=Number($('volume').value);prefs.muted=$('muted').checked;prefs.shake=$('shake').checked;prefs.detail=$('detail').value;
    if(prefs.muted)sounds.silence();saveSettings(prefs);syncPrefs();
  });
  syncPrefs();
  function action(label,fn,primary=true){
    const b=document.createElement('button');b.type='button';b.textContent=label;if(primary)b.className='primary';
    b.onclick=fn;$('card').append(b);return b;
  }
  function line(tag,msg){const node=document.createElement(tag);node.textContent=msg;$('card').append(node);return node;}
  function result(){
    const heading=state.won?'全6面クリア':'ゲームオーバー';
    line('h2',heading);line('p','ROUND 0'+(state.stage+1)+'　'+stages[state.stage].name);
    const stats=document.createElement('div');stats.className='results';
    const diff=state.score-priorBest;
    for(const [label,value] of [['スコア',fmt(state.score)],['前回までのベストとの差',(diff>=0?'+':'−')+fmt(Math.abs(diff))],['最大連鎖',state.maxChain+' 個'],['金の最高配当',fmt(state.goldBest)]]){
      const a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=value;stats.append(a,b);
    }
    $('card').append(stats);
    const details=document.createElement('details'),summary=document.createElement('summary');
    summary.textContent='面別得点';details.append(summary);
    state.stageScores.slice(0,state.stage+1).forEach((n,i)=>{const d=document.createElement('div');d.textContent=(i+1)+' '+stages[i].name+'　'+fmt(n)+' 点';details.append(d);});$('card').append(details);
    if(!storageAvailable())line('p','この端末には記録を保存できませんでした。');
    action('同じ配置で再挑戦',()=>restart(state.seed));action('新しく開始',()=>restart(newSeed()),false);
  }
  function overlay(){
    if(previousOverlay===state.phase)return;
    previousOverlay=state.phase;
    const visible=['title','paused','result','clear','miss'].includes(state.phase);
    $('overlay').hidden=!visible;if(!visible)return;
    $('card').replaceChildren();
    switch(state.phase){
      case 'title':{
        const title=line('h1','連鎖炉');
        const logo=document.createElement('img');
        logo.src='./kiln.svg';logo.alt='';logo.width=48;logo.height=48;
        title.prepend(logo);
        line('div','CHAIN KILN').className='subtitle';
        line('p','全6面のブロック崩し。連鎖で道を切り開き、双塔炉の炉心を砕こう。');action('▶　ゲーム開始',()=>restart(newSeed()));
        if(history.last)action('前回と同じ配置',()=>restart(history.last.seed),false);
        break;
      }
      case 'paused':line('h2','一時停止');action('再開',togglePause);break;
      case 'clear':line('h2',state.stage===5?'炉心撃破':'ステージクリア');line('p','残機ボーナス　+'+fmt(state.lives*500));break;
      case 'miss':line('h2','落球');line('p','残機　'+state.lives);break;
      case 'result':result();break;
    }
    $('live').textContent=$('card').innerText;
  }
  const lastText=new Map();
  function put(id,msg){const str=String(msg);if(lastText.get(id)!==str){$(id).textContent=str;lastText.set(id,str);}}
  let lastStage=-1,lastLives=-1;
  function updateUI(){
    overlay();put('score',String(state.score).padStart(6,'0'));put('small-score',fmt(state.score));put('best',fmt(history.best));
    const chain=Math.max(0,...state.balls.map(b=>b.chain));put('chain',chain);put('small-chain',chain);put('small-lives',state.lives);
    if(lastLives!==state.lives){lastLives=state.lives;$('lives').replaceChildren();for(let i=0;i<lastLives;i++){const mark=document.createElement('i');mark.className='life';$('lives').append(mark);}$('lives').setAttribute('aria-label','残機'+lastLives);}
    if(lastStage!==state.stage){lastStage=state.stage;put('round','ROUND 0'+(state.stage+1));put('stage-name',stages[state.stage].name);stageItems.forEach((li,i)=>{li.className=i===lastStage?'active':i<lastStage?'done':'';});}
    const remaining=state.bricks.filter(b=>b.hp>0).length;put('remaining',state.stage===5?'炉心 '+(state.bricks.find(b=>b.kind==='B')?.hp??0)+'/6':'残り '+remaining);
    const buffs=Object.entries(state.effects).filter(([,n])=>n>0).map(([k,n])=>capsuleInfo[k][0]+' '+Math.ceil(n/cfg.stepHz)+'秒');put('effects',buffs.join(' ／ ')||'装備なし');
    $('pause').disabled=['title','result'].includes(state.phase);$('pause').setAttribute('aria-label',state.phase==='paused'?'再開':'一時停止');
    const g=state.gold;$('gold').hidden=!g;
    if(g){const amount=fmt(cfg.prizes[g.tier]),next=fmt(cfg.prizes[g.tier+1]);
      put('gold',g.chasing?'仮 '+amount+' → '+next+'　あと'+((g.tier===0?4:6)-g.count)+'個':'中央で '+amount+' 確定 ／ 端で '+next+' に挑戦');}
    $('hint').hidden=state.phase!=='serve';if(state.phase==='serve')put('hint',matchMedia('(pointer: coarse)').matches?'発射ボタンでサーブ':'クリック または SPACE でサーブ');
  }
  function tick(now){
    const dt=previousTime?Math.max(0,(now-previousTime)/1000):0;previousTime=now;
    if(!['paused','result','title'].includes(state.phase)){
      accumulator=Math.min(accumulator+dt,8/cfg.stepHz);
      while(accumulator+1e-10>=1/cfg.stepHz){
        accumulator=Math.max(0,accumulator-1/cfg.stepHz);
        const f=input.frame(),old=state.phase;recordFrame(recording,f);
        const events=step(state,f);board.consume(events,prefs,cfg);sounds.play(events,prefs);
        if(prefs.shake && prefs.detail!=='low' && events.some(e=>e.type==='break' && (e.kind==='B'||(e.kind==='X' && e.depth===0))))navigator.vibrate?.(20);
        if(events.some(e=>e.type==='clear')){history.rounds[state.stage]=Math.max(history.rounds[state.stage],state.stageScores[state.stage]);saveRecords(history);}
        if(state.phase==='result'){history.best=Math.max(history.best,state.score);history.last={version:cfg.version,seed:state.seed,score:state.score,stage:state.stage+1};saveRecords(history);break;}
        if(old!==state.phase && state.phase==='serve'){input.reset();board.clear();}
      }
    }
    updateUI();board.draw(state,state.phase==='paused'?1:Math.min(1,accumulator*cfg.stepHz),state.phase==='paused'?0:Math.min(.06,dt),prefs);
    requestAnimationFrame(tick);
  }
  updateUI();requestAnimationFrame(tick);
}
startApp().catch(err=>{console.error(err);$('card').textContent='ゲームデータを読み込めませんでした。ページを再読み込みしてください。';});
