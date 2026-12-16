import { createScene } from './scene.js';

const paths = {
  satellite:'M9 8h6v8H9z M1 8h6v8H1z M17 8h6v8h-6z M1 12h6m10 0h6M12 8V4m-2 0h4m-2 12v4',
  upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download:'M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5',
  reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  fit:'M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',
  fullscreen:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM5 10h14m-7 0V2',
  scroll:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v5',
  hand:'M7 13V6a1.6 1.6 0 0 1 3.2 0v5-8a1.6 1.6 0 0 1 3.2 0v8-6a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0v7a7 7 0 0 1-7 7q-4 0-6-3l-4-6q-1-3 2-2z',
  sliders:'M3 7h3m5 0h10M3 17h10m5 0h3M8.5 4.5a2.5 2.5 0 1 0 .01 0m7 10a2.5 2.5 0 1 0 .01 0',
  clock:'M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',
  scale:'M4 10V4h6M14 20h6v-6M4 4l16 16',
  diamond:'M10 3 1 12l9 9 9-9zM7 12h6m-3-3v6',
  info:'M12 2a10 10 0 1 0 .01 0M12 11v5m0-9v.4',
  timeline:'M2 6h20M2 12h20M2 18h20M7 4v4m9 2v4M9 16v4',
  restart:'M5 5v14M19 5 8 12l11 7z',play:'M6 4v16l13-8z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  panel:'M2 5h20v14H2zM9 5v14m6-14v14M2 12h20'
};
const icon = name => `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" fill="${['play','pause','restart'].includes(name)?'currentColor':'none'}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const get = selector => document.querySelector(selector);
document.querySelectorAll('[data-icon]').forEach(element => {
  element.insertAdjacentHTML('afterbegin',icon(element.dataset.icon));
  if(element.ariaLabel) element.title = element.ariaLabel;
});

const names = ['wing-left','wing-right'];
const buttons = [];
const tags = names.map(name => {
  get('.names').insertAdjacentHTML('beforeend',`<div>${icon('panel')}${name}</div>`);
  for(const container of ['.selector','#viewport']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = container === '#viewport' ? 'tag' : 'choice';
    button.innerHTML = (container === '.selector' ? icon('panel') : '') + name;
    button.onclick = () => select(name);
    button.value = name;
    get(container).append(button);
    buttons.push(button);
  }
  return buttons.at(-1);
});
for(const group of ['position','rotation']) {
  for(const axis of ['X','Y','Z']) {
    get('#'+group).insertAdjacentHTML('beforeend',`<label>${axis}<input aria-label="${group} ${axis}" inputmode="decimal"></label>`);
  }
}
for(let second=0;second<=10;second++) {
  get('.ruler').insertAdjacentHTML('beforeend',`<span style="left:${second*10}%">${second}s</span>`);
}
const fields = [...document.querySelectorAll('form input')];
const limits = [[-20,20],[-20,20],[-20,20],[-360,360],[-360,360],[-360,360],[0.1,5]];
fields.forEach((field,index) => {
  field.title = `${field.ariaLabel}: ${limits[index].join(' to ')}`;
  field.onfocus = () => playing(false);
});
const scene = createScene(names,tags);
const scrub = get('#scrub');
const lanes = document.querySelectorAll('.lane');
const hint = get('#status span').textContent;
let tracks, selected, time = 0, animation, lastTick;

function initial() {
  return Object.fromEntries(names.map((name,index) => {
    const side = index ? 1 : -1;
    return [name,[0,35,85,35,0].map((angle,step) => ({
      time:step*2.5, position:[side*1.1,2.8,0], rotation:[18,side*angle,0], scale:1
    }))];
  }));
}
function values(frame) {
  return [...frame.position,...frame.rotation,frame.scale];
}
function evaluate(track) {
  const end = track.findIndex(frame => frame.time >= time);
  if(end <= 0) return values(track[end === 0 ? 0 : track.length-1]);
  const before = track[end-1], after = track[end];
  if(time === after.time) return values(after);
  const fraction = (time-before.time)/(after.time-before.time);
  const target = values(after);
  return values(before).map((value,index) => value+(target[index]-value)*fraction);
}
function seek(seconds) {
  time = Math.round(seconds*100)/100;
  scrub.value = time;
  get('.cursor').style.left = `${time*10}%`;
  get('#time').innerHTML = icon('clock')+time.toFixed(2)+' s';
  get('#current').textContent = time.toFixed(2)+' s';
  const poses = names.map(name => evaluate(tracks[name]));
  const index = names.indexOf(selected);
  fields.forEach((field,key) => {
    const value = poses[index][key];
    field.value = Number(value.toFixed(2)) === value ? value.toFixed(2) : String(+value.toPrecision(12));
  });
  scene.update(poses,index);
  message();
}
function message(error) {
  get('#status').classList.toggle('error',Boolean(error));
  get('#status span').textContent = error || hint;
}
function markers() {
  names.forEach((name,index) => {
    lanes[index].innerHTML = tracks[name].map(frame => `<i style="left:${frame.time*10}%"></i>`).join('');
  });
}
function select(name) {
  selected = name;
  buttons.forEach(button => button.setAttribute('aria-pressed',button.value===name));
  seek(time);
}
function playing(active) {
  cancelAnimationFrame(animation);
  animation = null;
  get('#play').innerHTML = active ? icon('pause')+'Pause' : icon('play')+'Play';
  if(!active) return;
  if(time>=10) seek(0);
  lastTick = performance.now()-time*1000;
  function tick(now) {
    seek(Math.min(10,Math.max(0,(now-lastTick)/1000)));
    if(time>=10) playing(false);
    else animation = requestAnimationFrame(tick);
  }
  animation = requestAnimationFrame(tick);
}
get('#play').onclick = () => playing(animation===null);
get('#restart').onclick = () => { playing(false); seek(0); };
scrub.onpointerdown = () => playing(false);
scrub.oninput = () => { playing(false); seek(+scrub.value); };
function valid(value,index) {
  const [min,max] = limits[index];
  return Number.isFinite(value) && value>=min && value<=max;
}
get('form').onsubmit = event => {
  event.preventDefault();
  playing(false);
  const numeric = /^[+-]?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?$/i;
  const numbers = fields.map(field => numeric.test(field.value.trim()) ? Number(field.value) : NaN);
  const bad = numbers.findIndex((value,index) => !valid(value,index));
  if(bad!==-1) {
    get('#toast').hidden = true;
    message(`Enter a number for ${fields[bad].ariaLabel} from ${limits[bad].join(' to ')}.`);
    fields[bad].focus();
    return;
  }
  const frame = {time,position:numbers.slice(0,3),rotation:numbers.slice(3,6),scale:numbers[6]};
  tracks[selected] = [...tracks[selected].filter(item => item.time!==time),frame].sort((first,second)=>first.time-second.time);
  markers();
  seek(time);
  notify(`Keyframe saved · ${selected} at ${time.toFixed(2)} s`);
};
let timer;
function notify(text) {
  clearTimeout(timer);
  const toast = get('#toast');
  toast.textContent = text;
  toast.hidden = false;
  timer = setTimeout(()=>toast.hidden=true,3200);
}
get('#export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify({duration:10,tracks},null,2)],{type:'application/json'}));
  link.download = 'array-deployment.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
function parse(text) {
  const data = JSON.parse(text);
  if(data.duration!==10) throw Error();
  for(const name of names) {
    const track = data.tracks[name];
    if(!Array.isArray(track) || !track.length) throw Error();
    let previous = -1;
    for(const frame of track) {
      if(!Number.isFinite(frame.time) || frame.time<=previous || frame.time<0 || frame.time>10 || Math.round(frame.time*100)/100!==frame.time ||
         ![frame.position,frame.rotation].every(vector=>Array.isArray(vector)&&vector.length===3) || !values(frame).every(valid)) throw Error();
      previous = frame.time;
    }
  }
  return data.tracks;
}
get('#import').onclick = () => { playing(false); get('#file').click(); };
get('#file').onchange = async event => {
  const file = event.target.files[0];
  if(!file) return;
  event.target.value = '';
  try { tracks = parse(await file.text()); }
  catch { notify('Invalid JSON or wing keyframes. Timeline unchanged.'); return; }
  markers();
  seek(time);
  notify('Timeline imported');
};
function reset() {
  playing(false);
  tracks = initial();
  time = 0;
  markers();
  scene.fit();
  select(names[0]);
  get('#toast').hidden = true;
}
get('#reset').onclick = reset;
reset();
