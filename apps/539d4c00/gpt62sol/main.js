import { demoRoutes, formatRoute, parseRoute, sampleRoute } from './routes.js';
import { createViewer, demoObject } from './viewer.js';
import { loadLocalModel, localModels } from './model-loader.js';

const element = (id) => document.getElementById(id);
const selector = element('model-select');
const editor = element('route-json');
const routeError = element('route-error');
const lineNumbers = element('line-numbers');
const slider = element('time-slider');
const timeReadout = element('time-readout');
const playbackStatus = element('playback-status');
const transport = ['play', 'pause', 'restart'].map(element);
const axes = ['x', 'y', 'z'];
const coordinates = axes.map((axis) => element(`position-${axis}`));
const models = new Map();
const demoIds = Object.keys(demoRoutes);

let selected = null;
let viewer;
let nextModel = 1;
let sky = false;
let noticeTimer;
let theme = 'dark';
try {
  if (localStorage.getItem('render-theme') === 'light') theme = 'light';
} catch {}

function notice(message, error = false) {
  const status = element('load-status');
  clearTimeout(noticeTimer);
  status.textContent = message;
  status.classList.toggle('error', error);
  status.hidden = false;
  noticeTimer = setTimeout(() => { status.hidden = true; }, error ? 7500 : 3000);
}

function routeMessage(message = '') {
  routeError.textContent = message;
  routeError.hidden = !message;
  editor.setAttribute('aria-invalid', String(Boolean(message)));
}

function setTheme() {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#101116' : '#f2f1f7';
  const toggle = element('theme');
  toggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  toggle.querySelector('use').setAttribute('href', theme === 'dark' ? '#sun-icon' : '#moon-icon');
  viewer?.setTheme(theme, sky);
}

function syncEditor() {
  const lines = editor.value.split('\n').length;
  lineNumbers.innerHTML = Array.from({ length: lines }, (unused, index) => index + 1).join('<br>');
  lineNumbers.scrollTop = editor.scrollTop;
}

function syncPosition(force = false) {
  coordinates.forEach((input, index) => {
    input.disabled = !selected;
    if (force || input !== document.activeElement) {
      input.value = selected ? String(Number(selected.object.position[axes[index]].toFixed(3))) : '';
    }
  });
}

function syncClock() {
  const time = selected?.time ?? 0;
  const duration = selected?.duration ?? 0;
  slider.value = time;
  slider.style.setProperty('--progress', `${duration ? time / duration * 100 : 0}%`);
  const readout = time.toFixed(2);
  if (timeReadout.value !== readout) timeReadout.value = readout;
  slider.setAttribute('aria-valuetext', `${readout} seconds`);
}

function syncPlayback() {
  const label = !selected?.frames ? 'STANDBY' : selected.anchor ? 'PLAYING' : selected.time === selected.duration ? 'COMPLETE' : selected.paused ? 'PAUSED' : 'READY';
  playbackStatus.lastChild.textContent = ` ${label}`;
  playbackStatus.classList.toggle('playing', label === 'PLAYING');
}

function syncTimeline() {
  const frames = selected?.frames ?? (!models.size ? demoRoutes[demoIds[0]] : null);
  const duration = frames?.at(-1).time ?? 0;
  slider.max = duration || 1;
  slider.disabled = !selected?.frames;
  transport.forEach((button) => { button.disabled = !selected?.frames; });
  element('duration-readout').textContent = ` / ${duration.toFixed(2)} s`;
  const markers = element('keyframe-markers');
  markers.replaceChildren();
  for (const { time } of frames ?? []) {
    const marker = document.createElement('i');
    marker.style.left = `${time / duration * 100}%`;
    markers.append(marker);
  }
  const ticks = element('time-ticks');
  ticks.replaceChildren();
  if (duration) {
    for (let index = 0; index <= 4; index++) {
      const tick = document.createElement('span');
      tick.textContent = `${Number((duration * (index / 4)).toPrecision(3))}s`;
      ticks.append(tick);
    }
  }
  syncPlayback();
  syncClock();
}

function seek(model, time) {
  model.time = Math.max(0, Math.min(time, model.duration));
  sampleRoute(model.frames, model.time, model.object.position);
  if (model === selected) {
    syncClock();
    syncPosition();
  }
}

function advance(model, now) {
  if (!model.anchor) return;
  const { origin, started } = model.anchor;
  seek(model, origin + Math.max(0, now - started) / 1000);
  if (model.time === model.duration) {
    model.anchor = null;
    if (model === selected) syncPlayback();
  }
}

function pause(model, updateTime = false) {
  if (!model?.anchor) return;
  if (updateTime) advance(model, performance.now());
  model.anchor = null;
  model.paused = true;
  if (model === selected) syncPlayback();
}

function assignRoute(model, frames) {
  model.frames = frames;
  model.duration = frames.at(-1).time;
  model.anchor = null;
  model.paused = false;
  seek(model, 0);
  viewer?.setRoute(model.object, frames);
}

function select(id) {
  selected = models.get(id) ?? null;
  selector.value = id;
  editor.value = formatRoute(selected?.frames ?? (!selected ? demoRoutes[demoIds[0]] : null));
  editor.placeholder = `Example:\n${formatRoute([{ time: 0, position: [0, 0, 0] }, { time: 2, position: [2, 0, 0] }])}`;
  editor.scrollTop = editor.scrollLeft = 0;
  syncEditor();
  routeMessage();
  syncPosition(true);
  syncTimeline();
  viewer?.select(element('translate').getAttribute('aria-pressed') === 'true' ? selected?.object : null);
}

function addModel(id, name, object, frames) {
  const model = { object, frames: null, duration: 0, time: 0, anchor: null, paused: false };
  object.name = id;
  models.set(id, model);
  viewer?.add(object);
  if (frames) assignRoute(model, frames);
  if (selector.disabled) selector.replaceChildren();
  selector.add(new Option(name, id));
  selector.disabled = false;
  element('model-count').textContent = `${models.size} ${models.size === 1 ? 'MODEL' : 'MODELS'}`;
  element('preview-tag').hidden = true;
}

try {
  viewer = createViewer(element('stage'), element('scene-labels'), element('axis'), {
    beginDrag: () => pause(selected),
    translate: () => syncPosition(true),
    skyError: () => notice('Could not load the local skybox.', true),
  });
  for (const id of demoIds) {
    const object = demoObject(id);
    object.name = id;
    sampleRoute(demoRoutes[id], 0, object.position);
    viewer.add(object, true);
    viewer.setRoute(object, demoRoutes[id]);
  }
} catch (error) {
  const fallback = element('view-error');
  fallback.textContent = 'WebGL is unavailable. Enable hardware acceleration to see the scene.';
  fallback.hidden = false;
  console.warn('Unable to initialize the 3D viewport:', error);
}

element('load-demo').addEventListener('click', () => {
  const missing = demoIds.filter((id) => !models.has(id));
  for (const id of missing) addModel(id, id, demoObject(id), demoRoutes[id]);
  if (missing.length) {
    viewer?.resetView();
    select(missing[0]);
  } else {
    notice('Both demo models are already in the scene.');
  }
});

const files = element('files');
element('load-model').addEventListener('click', () => files.click());
files.addEventListener('change', async () => {
  const chosen = Array.from(files.files);
  files.value = '';
  const supported = localModels(chosen);
  if (!supported.length) {
    if (chosen.length) notice('Select an OBJ, FBX, GLB, glTF, or SPLAT model.', true);
    return;
  }
  element('load-model').disabled = true;
  const failures = [];
  let newest;
  for (const file of supported) {
    try {
      const object = await loadLocalModel(file, chosen);
      newest = `model-${nextModel++}`;
      addModel(newest, file.name, object);
    } catch (error) {
      failures.push(`${file.name}: ${error.message || 'Could not load model.'}`);
    }
  }
  element('load-model').disabled = false;
  if (newest) {
    select(newest);
    viewer?.frame(selected.object);
  }
  if (failures.length) notice(failures.join(' '), true);
});

selector.addEventListener('change', () => select(selector.value));
editor.addEventListener('input', () => { syncEditor(); routeMessage(); });
editor.addEventListener('scroll', () => { lineNumbers.scrollTop = editor.scrollTop; });
element('apply-route').addEventListener('click', () => {
  let frames;
  try {
    frames = parseRoute(editor.value);
    if (!selected) throw new Error('Load and select a model before applying a route.');
  } catch (error) {
    routeMessage(error.message);
    return;
  }
  assignRoute(selected, frames);
  routeMessage();
  syncTimeline();
  syncPosition(true);
});

slider.addEventListener('input', () => {
  if (!selected?.frames) return;
  const time = slider.valueAsNumber;
  selected.anchor = null;
  selected.paused = true;
  seek(selected, time);
  syncPlayback();
});

element('play').addEventListener('click', () => {
  if (!selected?.frames || selected.anchor) return;
  if (selected.time >= selected.duration) seek(selected, 0);
  selected.anchor = { origin: selected.time, started: performance.now() };
  selected.paused = false;
  seek(selected, selected.time);
  syncPlayback();
});

element('pause').addEventListener('click', () => pause(selected, true));
element('restart').addEventListener('click', () => {
  if (!selected?.frames) return;
  selected.anchor = null;
  selected.paused = false;
  seek(selected, 0);
  syncPlayback();
});

coordinates.forEach((input, index) => {
  input.addEventListener('change', () => {
    if (selected && Number.isFinite(input.valueAsNumber)) {
      pause(selected);
      selected.object.position[axes[index]] = input.valueAsNumber;
    }
    syncPosition(true);
  });
  input.addEventListener('blur', () => syncPosition(true));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur();
  });
});

function toggle(id, apply) {
  element(id).addEventListener('click', (event) => {
    const button = event.currentTarget;
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(enabled));
    apply(enabled);
  });
}

toggle('translate', (enabled) => viewer?.select(enabled ? selected?.object : null));
toggle('grid', (enabled) => viewer?.showGrid(enabled));
toggle('skybox', (enabled) => { sky = enabled; setTheme(); });
element('frame').addEventListener('click', () => viewer?.frame(selected?.object));
element('screenshot').addEventListener('click', () => viewer ? viewer.screenshot() : notice('The viewport is not available.', true));
element('theme').addEventListener('click', () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('render-theme', theme); } catch {}
  setTheme();
});

function animate(now) {
  for (const model of models.values()) advance(model, now);
  viewer?.render();
  requestAnimationFrame(animate);
}

setTheme();
select('');
requestAnimationFrame(animate);
