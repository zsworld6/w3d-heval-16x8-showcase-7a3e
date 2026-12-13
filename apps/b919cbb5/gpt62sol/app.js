import { createViewport } from './scene.js';

const duration = 12;
const wingNames = ['wing-left', 'wing-right'];
const defaults = [[0, 16, 30, 13], [3, 22, 54, 29], [6, 17, 33, 15], [9, 13, 11, 5], [12, 10, 0, 0]];
const fields = ['px', 'py', 'pz', 'rx', 'ry', 'rz', 'scale'].map(id => document.getElementById(id));
const selector = document.getElementById('wing');
const wingWrap = document.getElementById('wing-wrap');
const slider = document.getElementById('scrub');
const timeDisplay = document.getElementById('time');
const markers = document.getElementById('markers');
const playButton = document.getElementById('play-button');
const form = document.getElementById('transform');
const formMessage = document.getElementById('form-message');
const dataMessage = document.getElementById('data-message');
const fileInput = document.getElementById('json-file');
const sceneContainer = document.getElementById('scene');
const hint = 'Sets a keyframe at the current timeline time.';
const limits = fields.map(field => [Number(field.min), Number(field.max)]);
const rangeValid = (value, index) => Number.isFinite(value) && value >= limits[index][0] && value <= limits[index][1];
const quantizeTime = seconds => Math.round(seconds * 100) / 100;
const formatTime = seconds => `${seconds.toFixed(2)} s`;

let timeline = initialTimeline();
let time = 0;
let playStart = null;
let activeMarker = null;
let markerByTime = new Map();
let importGeneration = 0;
let viewport;

try {
  viewport = createViewport(sceneContainer, document.getElementById('tag-left'), document.getElementById('tag-right'));
} catch {
  const fallback = document.createElement('p');
  fallback.className = 'scene-error';
  fallback.textContent = 'The 3D preview needs WebGL. You can still edit, play, and export the timeline.';
  sceneContainer.replaceChildren(fallback);
  for (const tag of document.querySelectorAll('.wing-tag')) tag.hidden = true;
}

function initialTimeline() {
  return Object.fromEntries(wingNames.map((name, index) => {
    const side = index === 0 ? -1 : 1;
    return [name, defaults.map(([seconds, pitch, yaw, lift]) => ({
      time: seconds,
      position: [side * 1.04, 1.80, 0.02],
      rotation: [pitch, -side * yaw, side * lift],
      scale: 1,
    }))];
  }));
}

function valuesOf(frame) {
  return [...frame.position, ...frame.rotation, frame.scale];
}

function transformFrom(values) {
  return { position: values.slice(0, 3), rotation: values.slice(3, 6), scale: values[6] };
}

function sample(frames, seconds) {
  const next = frames.findIndex(frame => frame.time >= seconds);
  if (next < 0) return frames.at(-1);
  if (next === 0 || frames[next].time === seconds) return frames[next];
  const before = frames[next - 1];
  const after = frames[next];
  const fraction = (seconds - before.time) / (after.time - before.time);
  const target = valuesOf(after);
  return transformFrom(valuesOf(before).map((value, index) => value + (target[index] - value) * fraction));
}

function showMessage(element, text, variant = '') {
  element.textContent = text;
  element.className = `form-message ${variant}`;
  element.hidden = !text;
}

function clearValidation() {
  for (const field of fields) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  }
  showMessage(formMessage, hint);
}

function evaluate(seconds) {
  time = quantizeTime(Math.min(duration, Math.max(0, seconds)));
  slider.value = time;
  slider.style.setProperty('--progress', `${time / duration * 100}%`);
  timeDisplay.value = `${formatTime(time)} / ${formatTime(duration)}`;
  const nextMarker = markerByTime.get(time);
  if (nextMarker !== activeMarker) {
    activeMarker?.removeAttribute('aria-current');
    nextMarker?.setAttribute('aria-current', 'true');
    activeMarker = nextMarker;
  }

  for (const name of wingNames) {
    const transform = sample(timeline[name], time);
    viewport?.setWing(name, transform);
    if (name === selector.value) {
      const values = valuesOf(transform);
      fields.forEach((field, index) => { field.value = Number(values[index].toPrecision(13)).toString(); });
    }
  }
  wingWrap.classList.toggle('is-right', selector.value === 'wing-right');
}

function drawMarkers() {
  const times = [...new Set(wingNames.flatMap(name => timeline[name].map(frame => frame.time)))].sort((first, second) => first - second);
  markerByTime = new Map();
  activeMarker = null;
  const fragment = document.createDocumentFragment();
  for (const seconds of times) {
    const button = document.createElement('button');
    const diamond = document.createElement('i');
    const label = `Jump to keyframe at ${formatTime(seconds)}`;
    button.type = 'button';
    button.className = 'marker';
    button.style.left = `${seconds / duration * 100}%`;
    button.setAttribute('aria-label', label);
    button.title = label;
    diamond.className = 'key-symbol';
    button.append(diamond);
    button.addEventListener('click', () => seek(seconds));
    markerByTime.set(seconds, button);
    fragment.append(button);
  }
  markers.replaceChildren(fragment);
}

function setPlaying(playing) {
  if (!playing && playStart === null) return;
  playStart = playing ? performance.now() - time * 1000 : null;
  playButton.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  playButton.querySelector('use').setAttribute('href', playing ? '#pause' : '#play');
}

function seek(seconds) {
  setPlaying(false);
  clearValidation();
  evaluate(seconds);
}

slider.addEventListener('input', () => seek(slider.valueAsNumber));
selector.addEventListener('change', () => seek(time));
document.getElementById('restart-button').addEventListener('click', () => seek(0));

playButton.addEventListener('click', () => {
  if (playStart !== null) {
    setPlaying(false);
    return;
  }
  clearValidation();
  if (time >= duration) evaluate(0);
  setPlaying(true);
});

form.addEventListener('focusin', event => {
  if (fields.includes(event.target)) setPlaying(false);
});

form.addEventListener('submit', event => {
  event.preventDefault();
  clearValidation();
  const values = fields.map(field => field.valueAsNumber);
  const invalid = values.findIndex((value, index) => !rangeValid(value, index));
  if (invalid !== -1) {
    const field = fields[invalid];
    const name = field.getAttribute('aria-label');
    const [min, max] = limits[invalid];
    const message = Number.isFinite(values[invalid]) ? `${name} must be between ${min} and ${max}.` : `Enter a valid number for ${name}.`;
    showMessage(formMessage, message, 'error');
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', 'form-message');
    field.focus();
    return;
  }

  setPlaying(false);
  const frames = timeline[selector.value];
  const newFrame = { time, ...transformFrom(values) };
  const existing = frames.findIndex(frame => frame.time === time);
  if (existing === -1) frames.push(newFrame);
  else frames[existing] = newFrame;
  frames.sort((first, second) => first.time - second.time);
  drawMarkers();
  evaluate(time);
  showMessage(formMessage, `Keyframe ${existing === -1 ? 'added' : 'updated'} at ${formatTime(time)}.`, 'success');
});

function readTimeline(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON. Choose a valid timeline file.');
  }
  if (data?.version !== 1 || data.duration !== duration || !data.wings || typeof data.wings !== 'object') {
    throw new Error('Expected a version 1, 12-second timeline exported by this workbench.');
  }
  return Object.fromEntries(wingNames.map(name => {
    const frames = data.wings[name];
    if (!Array.isArray(frames) || frames.length === 0 || frames.length > duration * 100 + 1) {
      throw new Error(`${name} must contain between 1 and ${duration * 100 + 1} keyframes.`);
    }
    const seen = new Set();
    const validated = frames.map(frame => {
      if (!Number.isFinite(frame?.time) || frame.time < 0 || frame.time > duration || frame.time !== quantizeTime(frame.time)) {
        throw new Error(`${name} has a keyframe with an invalid time (use 0–12 s in 0.01 s increments).`);
      }
      if (seen.has(frame.time)) throw new Error(`${name} has duplicate keyframes at ${formatTime(frame.time)}.`);
      seen.add(frame.time);
      if (![frame.position, frame.rotation].every(vector => Array.isArray(vector) && vector.length === 3) || !valuesOf(frame).every(rangeValid)) {
        throw new Error(`${name} has an invalid transform at ${formatTime(frame.time)}.`);
      }
      return { time: frame.time, ...transformFrom(valuesOf(frame)) };
    });
    return [name, validated.sort((first, second) => first.time - second.time)];
  }));
}

document.getElementById('export').addEventListener('click', () => {
  const json = JSON.stringify({ version: 1, duration, wings: timeline }, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'array-deployment.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showMessage(dataMessage, 'Timeline exported.', 'success');
});

document.getElementById('import').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  const generation = ++importGeneration;
  try {
    const next = readTimeline(await file.text());
    if (generation !== importGeneration) return;
    timeline = next;
    drawMarkers();
    seek(time);
    showMessage(dataMessage, 'Timeline imported.', 'success');
  } catch (error) {
    if (generation === importGeneration) showMessage(dataMessage, `Import failed: ${error.message} Current timeline kept.`, 'error');
  }
});

document.getElementById('reset').addEventListener('click', () => {
  importGeneration += 1;
  timeline = initialTimeline();
  selector.value = wingNames[0];
  viewport?.resetView();
  drawMarkers();
  seek(0);
  showMessage(dataMessage, 'Scene reset to the initial deployment.', 'success');
});

function animate(now) {
  if (playStart !== null) {
    const elapsed = (now - playStart) / 1000;
    if (elapsed >= duration) {
      evaluate(duration);
      setPlaying(false);
    } else if (quantizeTime(elapsed) !== time) evaluate(elapsed);
  }
  viewport?.render();
  requestAnimationFrame(animate);
}

drawMarkers();
evaluate(0);
requestAnimationFrame(animate);
