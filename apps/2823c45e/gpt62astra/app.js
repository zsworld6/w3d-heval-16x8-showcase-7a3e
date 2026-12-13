import {buildScene,tubeIds} from './scene.js';

const byId=id=>document.getElementById(id);
const scene=buildScene(byId('stage'));
let config=null,position=0,anchor=0,playing=false,direction=1,speed=1;
function elapsed(now){return position+(playing?(now-anchor)*.001*direction*speed:0)}
function sync(){const now=performance.now();position=elapsed(now);anchor=now}
function controls(){
  byId('play').querySelector('span').textContent=playing?'Pause':'Play';
  byId('play').querySelector('use').setAttribute('href',playing?'#pause-icon':'#triangle');
  byId('state').textContent=playing?'Playing':'Paused';
  byId('play').disabled=!config;byId('reset').disabled=!config;byId('step').disabled=playing||!config;
  byId('forward').setAttribute('aria-pressed',String(direction===1));byId('reverse').setAttribute('aria-pressed',String(direction===-1));
}
byId('play').onclick=()=>{sync();playing=!playing;controls()};
byId('step').onclick=()=>{if(!playing)position+=direction*speed/60};
byId('reset').onclick=()=>{playing=false;position=0;controls()};
for(const [id,sign] of [['forward',1],['reverse',-1]])byId(id).onclick=()=>{sync();direction=sign;controls()};
byId('speed').onchange=event=>{sync();speed=Number(event.target.value)};
function validate(data){
  if(!Array.isArray(data?.tubes)||data.tubes.length!==tubeIds.length)throw Error('Expected seven tubes');
  const remaining=new Set(tubeIds);
  for(const tube of data.tubes){if(!tube||!remaining.delete(tube.id)||!Number.isFinite(tube.rate)||tube.rate<0||!Number.isFinite(tube.initialOffset)||tube.initialOffset<0||tube.initialOffset>=1)throw Error('Invalid tube configuration')}
  return data.tubes;
}
async function reload(){
  byId('reload').disabled=true;
  try{const response=await fetch('./public/data/flow-rates.json',{cache:'no-store'});if(!response.ok)throw Error('Dataset unavailable');const next=validate(await response.json());config=next;position=0;playing=false;byId('status').textContent='Dataset loaded';byId('data-dot').style.background='';controls()}
  catch{byId('status').textContent=config?'Reload rejected':'Dataset unavailable';byId('data-dot').style.background='#ffac67'}
  finally{byId('reload').disabled=false}
}
byId('reload').onclick=reload;controls();reload();
function frame(){const time=elapsed(performance.now());const ms=Math.round(Math.abs(time)*1000);const pad=(value,length=2)=>String(value).padStart(length,'0');byId('time').textContent=`${time<0?'−':''}${pad(Math.floor(ms/60000))}:${pad(Math.floor(ms/1000)%60)}.${pad(ms%1000,3)}`;scene.draw(time,config);requestAnimationFrame(frame)}
requestAnimationFrame(frame);
