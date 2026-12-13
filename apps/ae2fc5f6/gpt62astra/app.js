import {createArena} from './arena.js';
import {types,origin,validate,destination} from './program.js';
import sample from './fixtures/iq-sample.json' with {type:'json'};

const paths={cube:'m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5m-9 5v10',queue:'M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1',focus:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',orbit:'M7 4c4-3 12 2 14 7s0 9-4 9C10 20 1 12 3 7c1-3 6-2 10 0m-2 5h2',axis:'M5 3v16h16M5 19l10-10',reset:'M3 9a9 9 0 1 1 0 7M3 3v6h6',play:'m7 4 13 8-13 8Z',folder:'M3 6h7l2 3h9v11H3Z',layers:'m12 3 10 5-10 5-10-5Zm-9 10 9 5 9-5m-18 5 9 5 9-5',down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',up:'M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5',move:'M4 12h15m-6-6 6 6-6 6',turn:'M4 18v-5a5 5 0 0 1 5-5h10m-5-5 5 5-5 5',jump:'M3 18c2-15 14-17 17-2m-6-3 6 4 2-7',close:'m6 6 12 12m0-12L6 18'};
const icon=name=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${name==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(node=>{node.outerHTML=icon(node.dataset.icon)});
const byId=id=>document.getElementById(id);
const key='robot-queue-studio.v1';let state=validate(sample),playing=false,frame=0;
function status(message,error=false){byId('status').classList.toggle('error',error);byId('status').lastElementChild.textContent=message}
try{const saved=localStorage.getItem(key);if(saved)state=validate(JSON.parse(saved))}catch{status('Stored session unavailable; sample loaded.',true)}
let renderPose=()=>{};
try{renderPose=createArena(byId('scene'))}catch{status('3D viewport unavailable. WebGL is required.',true)}
function display(pose,lift=0){renderPose(pose,lift);byId('px').textContent=pose.x.toFixed(1);byId('pz').textContent=pose.z.toFixed(1);byId('ph').textContent=`${Math.round(pose.heading)}°`}
function ready(){status('Ready to execute')}
function draw(){
  const list=byId('queue');list.replaceChildren();byId('count').textContent=`${String(state.queue.length).padStart(2,'0')} STEPS`;
  state.queue.forEach((step,index)=>{
    const {field,min,max,unit}=types[step.type];const row=document.createElement('div');row.className=`step ${step.type}`;
    row.innerHTML=`<span class="index">${String(index+1).padStart(2,'0')}</span><span class="glyph">${icon(step.type)}</span><strong>${step.type}</strong><label class="param"><input aria-label="Step ${index+1} ${field}" type="number" step="any" min="${min}" max="${max}" value="${step[field]}"><span>${unit}</span></label><button class="remove" aria-label="Remove step ${index+1}">${icon('close')}</button>`;
    const input=row.querySelector('input');input.onchange=()=>{if(!Number.isFinite(input.valueAsNumber)||!input.validity.valid){input.value=step[field];status(`Step ${index+1}: enter a value from ${min} to ${max}.`,true);return}step[field]=input.valueAsNumber;ready()};
    row.querySelector('button').onclick=()=>{state.queue.splice(index,1);draw();ready()};list.append(row);
  });
  if(!state.queue.length)list.textContent='No steps yet. Append an instruction to begin.';
  for(const node of document.querySelectorAll('#queue button,#queue input,#append button,#sample,#save,#load'))node.disabled=playing;
  byId('play').disabled=playing||!state.queue.length;byId('play').innerHTML=icon('play')+(playing?'Playing…':'Play');
}
for(const [type,spec] of Object.entries(types)){
  const button=document.createElement('button');button.className=type;button.title=`Append ${type}`;button.innerHTML=icon(type)+type[0].toUpperCase()+type.slice(1);
  button.onclick=()=>{if(state.queue.length>=100){status('Queue limit: 100 steps.',true);return}state.queue.push({type,[spec.field]:spec.initial});draw();byId('queue').scrollTop=byId('queue').scrollHeight;ready()};byId('append').append(button);
}
function stop(){cancelAnimationFrame(frame);playing=false;draw();display(state.robot)}
function run(index){
  if(index>=state.queue.length){stop();status('Execution complete');return}
  const step=state.queue[index],from={...state.robot};let to;
  try{to=destination(from,step,index)}catch(error){stop();status(error.message,true);return}
  const row=byId('queue').children[index];byId('queue').querySelector('.active')?.classList.remove('active');row.classList.add('active');byId('queue').scrollTop=Math.max(0,row.offsetTop-byId('queue').firstElementChild.offsetTop-45);
  status(`Executing step ${index+1} of ${state.queue.length} · ${step.type}`);
  const start=performance.now(),duration=step.type==='turn'?Math.max(450,Math.abs(step.degrees)*7):Math.max(680,Math.abs(step.distance)*410);
  function tick(now){const fraction=Math.max(0,Math.min(1,(now-start)/duration)),ease=fraction*fraction*(3-2*fraction);display({x:from.x+(to.x-from.x)*ease,z:from.z+(to.z-from.z)*ease,heading:from.heading+(to.heading-from.heading)*ease},step.type==='jump'?4*fraction*(1-fraction)*1.65:0);
    if(fraction<1){frame=requestAnimationFrame(tick);return}state.robot={...to,heading:((to.heading%360)+360)%360};display(state.robot);run(index+1)}
  frame=requestAnimationFrame(tick);
}
byId('play').onclick=()=>{if(playing||!state.queue.length)return;playing=true;draw();run(0)};
byId('reset').onclick=()=>{state.robot=origin();stop();status('Pose reset · ready to execute')};
byId('sample').onclick=()=>{state=validate(sample);stop();status('Sample queue loaded')};
byId('save').onclick=()=>{const json=JSON.stringify(state,null,2);let stored=true;try{localStorage.setItem(key,json)}catch{stored=false}const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='robot-queue.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);status(stored?'Session saved · JSON exported':'JSON exported · local storage unavailable',!stored)};
byId('load').onclick=()=>byId('file').click();byId('file').onchange=async event=>{const file=event.target.files[0];event.target.value='';if(!file)return;try{if(file.size>100000)throw Error('File exceeds 100 KB.');const next=validate(JSON.parse(await file.text()));state=next;stop();status('JSON session loaded')}catch(error){status(`Load rejected: ${error.message}`,true)}};
draw();display(state.robot);
