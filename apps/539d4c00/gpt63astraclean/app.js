import * as THREE from 'three';
import { createViewer, loadFile } from './viewer.js';
import { icons } from './icons.js';

const byId = id => document.getElementById(id);
const models = new Map();
const selector = byId('models');
const slider = byId('slider');
const editor = byId('json');
const message = byId('message');
let current;

icons();
const viewer = createViewer(byId('scene'), byId('axes'), selectModel, () => {
  pause();
  updatePosition();
});

function addModel(id, object, frames, color) {
  if (models.has(id)) return;
  const root = new THREE.Group();
  root.name = id;
  root.add(object);
  root.position.fromArray(frames[0].position);
  models.set(id, { root, frames, color, time: 0, started: null, draft: format(frames) });
  selector.add(new Option(id, id));
  viewer.add(root);
}

function demo() {
  const defaults = [
    ['demo-cube', '#7954f4', [[-1.7,0,0],[0.5,0,2],[2.8,0,1.5],[3.4,0,-1.3]]],
    ['demo-pyramid', '#ff873d', [[1.55,0,-0.45],[0,1,-2],[-2,0,-2],[-3,0,1]]]
  ];
  for (const [id, color, positions] of defaults) {
    if (models.has(id)) continue;
    const frames = positions.map((position, index) => ({ time: index * 2, position }));
    addModel(id, viewer.shape(id, color), frames, color);
  }
  selectModel('demo-cube');
  viewer.reset();
}

function selectModel(id) {
  current = models.get(id);
  for (const control of document.querySelectorAll('aside button:not(#demo),aside input,select,textarea,.timeline button,#slider,#move')) {
    control.disabled = !current;
  }
  if (!current) {
    tool(false);
    viewer.select(null);
    editor.value = '';
    highlight();
    fields.forEach(field => field.value = '');
    slider.value = 0;
    byId('ticks').replaceChildren();
    byId('ticks').style.setProperty('--progress', '0%');
    byId('time').textContent = '0.00s / 0.00s';
    byId('count').lastChild.textContent = '0 keyframes';
    notify('Load a model or the route demo to begin.', true);
    return;
  }
  selector.value = id;
  selector.parentElement.style.setProperty('--model', current.color);
  viewer.select(current.root, current.frames, current.color);
  message.textContent = '';
  editor.value = current.draft;
  editor.scrollTop = editor.scrollLeft = 0;
  highlight();
  buildTimeline();
  updateUI();
}

function buildTimeline() {
  const frames = current.frames;
  const duration = frames.at(-1).time;
  slider.max = duration;
  const ticks = byId('ticks');
  ticks.replaceChildren();
  const intervals = duration <= 8 && Number.isInteger(duration) ? duration : 5;
  for (let index = 0; index <= intervals; index++) {
    const label = document.createElement('span');
    label.style.left = `${index / intervals * 100}%`;
    label.textContent = `${Number((duration * (index / intervals)).toPrecision(3))}s`;
    ticks.append(label);
  }
  for (const frame of frames) {
    const marker = document.createElement('em');
    marker.style.left = `${frame.time / duration * 100}%`;
    ticks.append(marker);
  }
  byId('count').lastChild.textContent = `${frames.length} keyframes`;
}

function setTime(model, seconds) {
  const frames = model.frames;
  const duration = frames.at(-1).time;
  model.time = THREE.MathUtils.clamp(seconds, 0, duration);
  if (model.time === duration) model.started = null;
  const next = frames.findIndex(frame => frame.time >= model.time);
  const end = frames[next];
  const start = frames[next - 1];
  const position = model.root.position;
  if (!start || model.time === end.time) {
    position.fromArray(end.position);
  } else {
    const fraction = (model.time - start.time) / (end.time - start.time);
    position.fromArray(start.position).lerp(new THREE.Vector3(...end.position), fraction);
  }
  if (model === current) updateUI();
}

function pause() {
  current.started = null;
  updateUI();
}

function updateUI() {
  slider.value = current.time;
  byId('ticks').style.setProperty('--progress', `${current.time / slider.max * 100}%`);
  byId('time').innerHTML = `<b>${current.time.toFixed(2)}s</b> / ${Number(slider.max).toFixed(2)}s`;
  byId('play').setAttribute('aria-pressed', current.started !== null);
  byId('pause').setAttribute('aria-pressed', current.started === null && current.time > 0);
  updatePosition();
}

function updatePosition() {
  for (const field of fields) {
    if (document.activeElement !== field) field.value = current.root.position[field.name].toFixed(2);
  }
}

const fields = ['x','y','z'].map((axis, index) => {
  const label = document.createElement('label');
  const color = ['#ea5265','#10ad7e','#417cf2'][index];
  label.innerHTML = `<span style="color:${color}">${axis.toUpperCase()}</span><input name="${axis}" type="number" step="0.01">`;
  byId('position').append(label);
  const field = label.lastChild;
  field.oninput = () => {
    if (Number.isFinite(field.valueAsNumber)) {
      pause();
      current.root.position[axis] = field.valueAsNumber;
    }
  };
  field.onblur = () => field.value = current.root.position[axis].toFixed(2);
  return field;
});

byId('play').onclick = () => {
  if (current.time >= Number(slider.max)) setTime(current, 0);
  current.started = performance.now() - current.time * 1000;
  updateUI();
};
byId('pause').onclick = pause;
byId('restart').onclick = () => { pause(); setTime(current, 0); };
slider.oninput = () => {
  current.started = null;
  setTime(current, slider.valueAsNumber);
};
selector.onchange = () => selectModel(selector.value);
byId('demo').onclick = demo;
byId('remove').onclick = () => {
  viewer.remove(current.root);
  models.delete(selector.value);
  selector.remove(selector.selectedIndex);
  selectModel(selector.value);
};

function format(frames) {
  const rows = frames.map(({ time, position }) =>
    `  {\n    "time": ${time},\n    "position": [${position.join(', ')}]\n  }`);
  return `[\n${rows.join(',\n')}\n]`;
}

function validate(text) {
  let frames;
  try { frames = JSON.parse(text); }
  catch { throw new Error('Invalid JSON. Check your quotes, brackets and commas.'); }
  if (!Array.isArray(frames) || frames.length < 2) throw new Error('Enter an array of at least two keyframes.');
  let previous = -1;
  for (const [index, frame] of frames.entries()) {
    if (!Number.isFinite(frame?.time) || frame.time < 0 || frame.time <= previous) {
      throw new Error(`Keyframe ${index + 1}: times must be non-negative numbers in strictly increasing order.`);
    }
    if (!Array.isArray(frame.position) || frame.position.length !== 3 || !frame.position.every(Number.isFinite)) {
      throw new Error(`Keyframe ${index + 1}: position must contain three numbers [x, y, z].`);
    }
    previous = frame.time;
  }
  return frames;
}

function editRoute(apply) {
  let frames;
  try { frames = validate(editor.value); }
  catch (error) { notify(error.message); return; }
  current.draft = format(frames);
  if (apply) {
    current.frames = frames;
    current.started = null;
    setTime(current, 0);
  }
  selectModel(selector.value);
  if (apply) notify('Route applied', true);
}

function notify(text, success = false) {
  message.classList.toggle('success', success);
  message.textContent = text;
}

function highlight() {
  const preview = byId('highlight');
  preview.replaceChildren();
  for (const line of editor.value.split('\n')) {
    const row = document.createElement('div');
    for (const part of line.split(/("[^"\n]*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)) {
      const token = document.createElement('bdi');
      token.className = part.startsWith('"') ? 'key' : /^-?\d/.test(part) ? 'num' : '';
      token.textContent = part;
      row.append(token);
    }
    preview.append(row);
  }
  editor.onscroll();
}
editor.onscroll = () => byId('highlight').scrollTo(editor.scrollLeft, editor.scrollTop);
editor.oninput = () => {
  message.textContent = '';
  current.draft = editor.value;
  highlight();
};
byId('format').onclick = () => editRoute(false);
byId('apply').onclick = () => editRoute(true);

byId('load').onclick = () => byId('files').click();
byId('files').onchange = async event => {
  const files = Array.from(event.target.files);
  event.target.value = '';
  for (const file of files) {
    try {
      const object = await loadFile(file);
      let id = file.name;
      for (let suffix = 2; models.has(id); suffix++) id = `${file.name} (${suffix})`;
      addModel(id, object, [{time:0, position:[0,0,0]}, {time:4, position:[2,0,0]}], '#7354ed');
      selectModel(id);
      viewer.reset();
      tool(true);
    } catch { notify(`Cannot load ${file.name}. Use a self-contained OBJ, FBX, GLB, GLTF or SPLAT file.`); }
  }
};

function tool(move) {
  byId('move').setAttribute('aria-pressed', move);
  byId('selectTool').setAttribute('aria-pressed', !move);
  viewer.translate(move);
}
byId('selectTool').onclick = () => tool(false);
byId('move').onclick = () => tool(true);
for (const name of ['grid','sky']) {
  const button = byId(name);
  button.onclick = () => {
    const active = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', active);
    viewer[name](active);
  };
}
byId('reset').onclick = viewer.reset;
byId('shot').onclick = viewer.screenshot;
byId('theme').onclick = () => {
  const dark = document.body.classList.toggle('dark');
  viewer.theme(dark);
  byId('theme').dataset.icon = dark ? 'sun' : 'moon';
  byId('theme').replaceChildren();
  icons();
};
demo();
function animate(now) {
  for (const model of models.values()) {
    if (model.started !== null) setTime(model, (now - model.started) / 1000);
  }
  viewer.render();
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
