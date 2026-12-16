import sample from './fixtures/iq-sample.json' with { type: 'json' };
import { createArena, limit } from './arena.js';
import { icon } from './icons.js';

const select = selector => document.querySelector(selector);
const renderPose = createArena(select('#viewport'));
const list = select('#queue');
const status = select('#status');
const message = select('#message');
const storageKey = 'robot-queue-studio';
const maxSteps = 100;
const specs = {
  move: { key:'distance', min:-10, max:10, initial:1 },
  turn: { key:'degrees', min:-360, max:360, initial:90 },
  jump: { key:'distance', min:0, max:10, initial:1 }
};
let queue, start, robot, animation;

const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const inside = pose => inRange(pose.x,-limit,limit) && inRange(pose.z,-limit,limit);
function exactKeys(object, keys) {
  return object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object,key));
}
function validate(snapshot) {
  if (!exactKeys(snapshot,['version','robot','queue']) || snapshot.version !== 1 ||
      !Array.isArray(snapshot.queue) || snapshot.queue.length > maxSteps) {
    throw new Error('Expected a version 1 snapshot with up to 100 steps.');
  }
  const pose = snapshot.robot;
  if (!exactKeys(pose,['x','z','heading']) || !inside(pose) || !inRange(pose.heading,0,360) || pose.heading === 360) {
    throw new Error('Expected X and Z within ±5 and heading from 0° to below 360°.');
  }
  snapshot.queue.forEach((step,index) => {
    if (typeof step?.type !== 'string' || !Object.hasOwn(specs,step.type)) throw new Error(`Unknown instruction at step ${index+1}.`);
    const { key,min,max } = specs[step.type];
    if (!exactKeys(step,['type',key]) || !inRange(step[key],min,max)) throw new Error(`Step ${index+1}: expected ${key} from ${min} to ${max}.`);
  });
}
function notify(text = '', error = false) {
  message.hidden = !text;
  message.textContent = text;
  message.className = error ? 'error' : '';
}
function display(pose, height = 0) {
  renderPose(pose,height);
  select('#posX').value = pose.x.toFixed(2);
  select('#posZ').value = pose.z.toFixed(2);
  select('#heading').value = `${Math.round(pose.heading * 10)/10}°`;
}
function mode(label) {
  const playing = label === 'Playing';
  status.textContent = label;
  status.className = playing ? 'running' : label === 'Stopped' ? 'error' : '';
  document.querySelectorAll('#queue button,#queue input,#save,#sample,#load').forEach(control => control.disabled = playing);
  document.querySelectorAll('#append button').forEach(control => control.disabled = playing || queue.length >= maxSteps);
  select('#clear').disabled = select('#play').disabled = playing || !queue.length;
}
function ready() {
  notify();
  list.querySelector('.invalid')?.classList.remove('invalid');
  mode('Ready');
}
function showQueue() {
  list.replaceChildren();
  select('#count').textContent = queue.length;
  queue.forEach((step,index) => {
    const { type } = step;
    const { key,min,max } = specs[type];
    const row = document.createElement('li');
    row.className = type;
    row.innerHTML = `<span class="number">${index+1}</span>
      <label for="step${index}">${icon(type)}${type}</label>
      <div class="value"><input type="number" id="step${index}" aria-label="Step ${index+1} ${type} ${key}" min="${min}" max="${max}" step="any" required value="${step[key]}"><span></span></div>
      <button class="plain" aria-label="Remove step ${index+1}" title="Remove step">${icon('remove')}</button>`;
    const field = row.querySelector('input');
    function updateUnit() {
      field.nextElementSibling.textContent = type === 'turn' ? '°' : Math.abs(step[key]) === 1 ? 'unit' : 'units';
    }
    updateUnit();
    field.oninput = () => {
      ready();
      if (field.validity.valid) step[key] = field.valueAsNumber;
      else row.classList.add('invalid');
      updateUnit();
    };
    field.onblur = () => {
      if (!field.validity.valid) {
        field.value = step[key];
        row.classList.remove('invalid');
        notify(`Step ${index+1}: enter ${key} from ${min} to ${max}.`,true);
      }
    };
    row.querySelector('button').onclick = () => {
      queue.splice(index,1);
      showQueue();
    };
    list.append(row);
  });
  ready();
}
function reset() {
  cancelAnimationFrame(animation);
  robot = { ...start };
  display(robot);
  showQueue();
}
function load(snapshot) {
  validate(snapshot);
  start = { ...snapshot.robot };
  queue = structuredClone(snapshot.queue);
  reset();
  list.scrollTop = 0;
}
document.querySelectorAll('#append button').forEach(button => {
  button.onclick = () => {
    const type = button.className;
    const { key, initial } = specs[type];
    queue.push({ type, [key]:initial });
    showQueue();
    list.scrollTop = list.scrollHeight;
  };
});
select('#clear').onclick = () => { queue = []; showQueue(); };
select('#reset').onclick = reset;
select('#sample').onclick = () => { load(sample); notify('Sample loaded.'); };
select('#load').onclick = () => select('#file').click();
select('#file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    if (file.size > 1000000) throw new Error('File exceeds 1 MB.');
    load(JSON.parse(await file.text()));
    notify('Snapshot loaded.');
  } catch (error) {
    notify(`Load failed: ${error instanceof SyntaxError ? 'Malformed JSON.' : error.message}`,true);
  }
};
select('#save').onclick = () => {
  const json = JSON.stringify({ version:1,queue,robot },null,2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([json],{type:'application/json'}));
  link.download = 'robot-queue.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
  try {
    localStorage.setItem(storageKey,json);
    notify('Saved locally and downloaded JSON.');
  } catch {
    notify('Downloaded JSON. Local storage unavailable.',true);
  }
};
select('#expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : select('#arena').requestFullscreen();

const rounded = value => Math.round(value*1e10)/1e10;
function run(index) {
  if (index === queue.length) {
    mode('Complete');
    return;
  }
  const step = queue[index];
  const radians = robot.heading*Math.PI/180;
  const distance = step.distance ?? 0;
  const rotation = step.degrees ?? 0;
  const target = {
    x: rounded(robot.x - Math.sin(radians)*distance),
    z: rounded(robot.z + Math.cos(radians)*distance),
    heading: rounded((robot.heading + rotation + 360)%360)%360
  };
  const row = list.children[index];
  const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (offset < 0 || offset + row.offsetHeight > list.clientHeight) list.scrollTop += offset;
  if (!inside(target)) {
    row.classList.add('invalid');
    mode('Stopped');
    notify(`Step ${index+1} (index ${index}) would exit the arena bounds.`,true);
    return;
  }
  row.classList.add('active');
  const duration = Math.max(step.type === 'jump' ? 800 : 540,Math.abs(distance)*360,Math.abs(rotation)*5);
  const began = performance.now();
  function tick(now) {
    const progress = Math.min(1,Math.max(0,(now-began)/duration));
    if (progress === 1) {
      robot = target;
      display(robot);
      row.classList.remove('active');
      run(index+1);
      return;
    }
    const amount = progress*progress*(3-2*progress);
    display({
      x: robot.x+(target.x-robot.x)*amount,
      z: robot.z+(target.z-robot.z)*amount,
      heading: (robot.heading+rotation*amount+360)%360
    },step.type === 'jump' ? 6*amount*(1-amount) : 0);
    animation = requestAnimationFrame(tick);
  }
  animation = requestAnimationFrame(tick);
}
select('#play').onclick = () => {
  ready();
  mode('Playing');
  run(0);
};
try {
  const saved = localStorage.getItem(storageKey);
  load(saved === null ? sample : JSON.parse(saved));
} catch {
  load(sample);
}
