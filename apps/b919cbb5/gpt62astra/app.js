import {buildScene} from './scene.js';

const byId=id=>document.getElementById(id);
const names=['wing-left','wing-right'];
const end=12;
const specs=[['position','Position','m',3,-10,10],['rotation','Rotation','deg',3,-360,360],['scale','Uniform scale','×',1,.1,5]];
const inputs={};
for(const [key,title,unit,count,min,max] of specs){
  const section=document.createElement('div');section.className='fieldgroup';section.innerHTML=`<div class="fieldtitle">${title}<span class="unit">${unit}</span></div><div class="inputs"></div>`;
  inputs[key]=[];for(let index=0;index<count;index++){const axis=count===1?'S':'XYZ'[index];const label=document.createElement('label');label.innerHTML=`<span>${axis}</span><input type="text" inputmode="decimal" aria-label="${title} ${axis}" title="${title}: ${min} to ${max}">`;section.lastChild.append(label);inputs[key].push(label.lastChild)}byId('fields').append(section);
}
function defaults(){return Object.fromEntries(names.map((name,index)=>{const side=index?1:-1;return [name,[8,42,74,38,8].map((angle,step)=>({time:step*3,position:[side*.83,2.16,0],rotation:[0,side*(angle-8),side*8],scale:1}))]}))}
let tracks=defaults(),time=0,playing=false,startStamp=0,startTime=0;
const scene=buildScene(byId('stage'));
function evaluate(frames,value){const after=frames.findIndex(frame=>frame.time>=value);if(after<0)return frames.at(-1);if(after===0)return frames[0];const start=frames[after-1],stop=frames[after];const weight=(value-start.time)/(stop.time-start.time);const mix=(first,last)=>first+(last-first)*weight;return {position:start.position.map((v,i)=>mix(v,stop.position[i])),rotation:start.rotation.map((v,i)=>mix(v,stop.rotation[i])),scale:mix(start.scale,stop.scale)}}
function update(){for(const name of names){const value=evaluate(tracks[name],time);const wing=scene.wings[name];wing.position.fromArray(value.position);wing.rotation.set(...value.rotation.map(deg=>deg*Math.PI/180));wing.scale.setScalar(value.scale);
  if(byId('wing').value===name){for(const [key] of specs){inputs[key].forEach((input,index)=>{const number=key==='scale'?value.scale:value[key][index];input.value=Number(number.toFixed(6)).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6,useGrouping:false})})}}}
  scene.invalidate(byId('wing').value);byId('now').textContent=time.toFixed(2).padStart(5,'0');byId('scrub').value=time;byId('cursor').style.left=`${time/end*100}%`;
}
function drawTracks(){names.forEach((name,index)=>{const lane=byId(index?'rightLane':'leftLane');lane.replaceChildren();for(const frame of tracks[name]){const mark=document.createElement('span');mark.className='diamond';mark.style.left=`${frame.time/end*100}%`;lane.append(mark)}})}
function message(text='Creates a keyframe at the current time.',error=false){byId('message').textContent=text;byId('message').classList.toggle('error',error)}
function play(state){playing=state;startStamp=performance.now();startTime=time;byId('play').textContent=state?'Ⅱ  Pause':'▶  Play';byId('play').setAttribute('aria-pressed',String(state))}
byId('wing').onchange=()=>{update();message()};byId('editor').onfocusin=()=>{if(playing)play(false)};
byId('editor').onsubmit=event=>{event.preventDefault();const frame={time};for(const [key,title,,count,min,max] of specs){const values=[];for(const input of inputs[key]){const text=input.value.trim();const value=Number(text);if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)||!Number.isFinite(value)||value<min||value>max){message(`${title} must be a number from ${min} to ${max}.`,true);input.focus();return}values.push(value)}frame[key]=count===1?values[0]:values}play(false);const name=byId('wing').value;tracks[name]=[...tracks[name].filter(item=>item.time!==time),frame].sort((a,b)=>a.time-b.time);drawTracks();update();message(`Keyframe saved for ${name} at ${time.toFixed(2)} s.`)};
byId('scrub').oninput=event=>{play(false);time=Number(event.target.value);update();message()};
byId('play').onclick=()=>{if(!playing&&time>=end){time=0;update()}play(!playing)};
byId('restart').onclick=()=>{play(false);time=0;update();message()};
byId('resetScene').onclick=()=>{play(false);tracks=defaults();byId('wing').value=names[0];time=0;scene.resetView();drawTracks();update();message('Initial scene restored.')};
byId('exp').onclick=()=>{const data={version:1,duration:end,tracks};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='array-deployment.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
function validate(data){if(data?.version!==1||data.duration!==end||!data.tracks)throw Error('Unsupported timeline format.');const clean={};for(const name of names){const frames=data.tracks[name];if(!Array.isArray(frames)||!frames.length||frames.length>10000)throw Error(`Invalid ${name} track.`);const times=new Set();clean[name]=frames.map(frame=>{if(!frame||!Number.isFinite(frame.time)||frame.time<0||frame.time>end||times.has(frame.time))throw Error('Invalid or duplicate keyframe time.');times.add(frame.time);const result={time:frame.time};for(const [key,,,count,min,max] of specs){const values=count===1?[frame[key]]:frame[key];if(!Array.isArray(values)||values.length!==count||!values.every(value=>Number.isFinite(value)&&value>=min&&value<=max))throw Error(`Invalid ${key} value.`);result[key]=frame[key]}return result}).sort((a,b)=>a.time-b.time)}return clean}
byId('imp').onclick=()=>byId('file').click();byId('file').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{if(file.size>5000000)throw Error('File is too large.');let data;try{data=JSON.parse(await file.text())}catch{throw Error('Malformed JSON.')}const loaded=validate(data);play(false);tracks=loaded;time=0;drawTracks();update();message('Timeline imported.')}catch(error){message(`Import failed: ${error.message}`,true)}finally{event.target.value=''}};
for(let sec=0;sec<=end;sec+=2){const tick=document.createElement('span');tick.textContent=`${sec}s`;byId('ruler').append(tick)}
drawTracks();update();function animate(stamp){if(playing){time=Math.min(end,Math.round((startTime+Math.max(0,stamp-startStamp)/1000)*100)/100);update();if(time>=end)play(false)}scene.render();requestAnimationFrame(animate)}requestAnimationFrame(animate);
