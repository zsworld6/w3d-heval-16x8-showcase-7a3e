import sample from './fixtures/iq-sample.json' with { type: 'json' };
import { COMMANDS, HOME, MAX_STEPS, normalize, planStep, validateSnapshot } from './program.js';
import { createScene } from './scene.js';

const storageKey = 'robot-queue-studio.v1';
const byId = id => document.getElementById(id);
const queueList = byId('queue');
const playButton = byId('play');
const fileInput = byId('json-file');
const messageBox = byId('message');
const statusBox = byId('run-status');
const telemetry = [byId('pose-x'), byId('pose-z'), byId('pose-heading')];
const appendButtons = [...document.querySelectorAll('[data-add]')];
const lockedButtons = [byId('sample'), byId('save'), byId('load')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let scene;
try {
  scene = createScene(byId('viewport'));
} catch (error) {
  const fallback = byId('scene-error');
  fallback.textContent = '3D view unavailable. Enable WebGL to see the robot and arena.';
  fallback.hidden = false;
  byId('camera-home').disabled = true;
  console.warn('3D view unavailable:', error);
}

let queue = [];
let pose = { ...HOME };
let rows = [];
let active = -1;
let completed = 0;
let failed = -1;
let running = false;
let frame = 0;
let fileTicket = 0;

const indexLabel = value => String(value).padStart(2, '0');
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

function report(message, state = 'ready', error = false) {
  byId('message-text').textContent = message;
  messageBox.dataset.error = String(error);
  statusBox.dataset.state = state;
  statusBox.querySelector('span').textContent = state.toUpperCase();
  const stepError = byId('step-error');
  stepError.hidden = !error || failed < 0 || !message.startsWith('Step ');
  stepError.textContent = stepError.hidden ? '' : message;
}

function displayPose(current, elevation = 0) {
  scene?.setPose(current, elevation);
  telemetry[0].textContent = current.x.toFixed(2);
  telemetry[1].textContent = current.z.toFixed(2);
  telemetry[2].textContent = `${String(Math.round(normalize(current.heading)) % 360).padStart(3, '0')}°`;
}

function showPath() {
  if (!scene) return;
  let from = pose;
  const segments = [];
  for (const [index, item] of queue.entries()) {
    try {
      const to = planStep(from, item, index);
      if (item.type !== 'turn') segments.push({ from, to, type: item.type });
      from = to;
    } catch {
      break;
    }
  }
  scene.setPath(segments);
}

function updateControls() {
  playButton.disabled = running || !queue.length;
  playButton.querySelector('span').textContent = running ? 'Playing…' : 'Play Queue';
  for (const button of appendButtons) button.disabled = running || queue.length >= MAX_STEPS;
  for (const button of lockedButtons) button.disabled = running;
  for (const [index, row] of rows.entries()) {
    row.classList.toggle('active', index === active);
    row.classList.toggle('done', index < completed);
    row.classList.toggle('failed', index === failed);
    row.querySelector('input').disabled = running;
    row.querySelector('button').disabled = running;
    if (index === active) row.setAttribute('aria-current', 'step');
    else row.removeAttribute('aria-current');
  }
}

function clearProgress() {
  active = -1;
  completed = 0;
  failed = -1;
}

function edited() {
  clearProgress();
  updateControls();
  showPath();
  report('Queue updated. Ready to play.');
}

function renderQueue() {
  queueList.replaceChildren();
  rows = queue.map((item, index) => {
    const spec = COMMANDS[item.type];
    const row = document.createElement('li');
    row.className = 'queue-row';
    row.dataset.type = item.type;
    row.innerHTML = `<span class="step">${indexLabel(index + 1)}</span><span class="command-icon">${icon(item.type)}</span><span class="command">${item.type}</span><label class="value"><input type="number" step="any" required><span aria-hidden="true">${spec.unit}</span></label><button type="button" class="icon-button remove">${icon('close')}</button>`;
    const input = row.querySelector('input');
    input.min = spec.min;
    input.max = spec.max;
    input.value = Number.isFinite(item[spec.key]) ? item[spec.key] : '';
    input.setAttribute('aria-label', `Step ${index + 1} ${item.type} ${spec.key}`);
    if (!input.validity.valid) input.setAttribute('aria-invalid', 'true');
    input.addEventListener('input', () => {
      item[spec.key] = input.valueAsNumber;
      input.setAttribute('aria-invalid', String(!input.validity.valid));
      edited();
    });
    const remove = row.querySelector('button');
    remove.setAttribute('aria-label', `Remove step ${index + 1}`);
    remove.title = 'Remove instruction';
    remove.addEventListener('click', () => {
      queue.splice(index, 1);
      renderQueue();
      edited();
      const next = rows[Math.min(index, rows.length - 1)];
      (next?.querySelector('button') ?? appendButtons[0]).focus();
    });
    return row;
  });
  if (rows.length) queueList.append(...rows);
  else {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'Queue empty. Add an instruction to get started.';
    queueList.append(empty);
  }
  byId('step-count').textContent = `${indexLabel(queue.length)} ${queue.length === 1 ? 'STEP' : 'STEPS'}`;
  updateControls();
}

function stopPlayback() {
  cancelAnimationFrame(frame);
  frame = 0;
  running = false;
  clearProgress();
}

function applySnapshot(valid, message) {
  stopPlayback();
  queue = valid.queue;
  pose = valid.robot;
  renderQueue();
  displayPose(pose);
  showPath();
  report(message);
}

function startStep(index) {
  if (index === queue.length) {
    running = false;
    active = -1;
    frame = 0;
    updateControls();
    report(`Run complete. ${completed} ${completed === 1 ? 'instruction' : 'instructions'} executed.`, 'done');
    return;
  }

  const from = pose;
  const item = queue[index];
  let to;
  try {
    to = planStep(from, item, index);
  } catch (error) {
    running = false;
    active = -1;
    failed = index;
    frame = 0;
    displayPose(pose);
    updateControls();
    if (index > 3) rows[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    report(error.message, 'error', true);
    return;
  }

  active = index;
  updateControls();
  if (index > 3) rows[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  report(`Running step ${index + 1} of ${queue.length} · ${item.type.toUpperCase()}`, 'running');
  const magnitude = Math.abs(item.distance ?? item.degrees / 90);
  const duration = reducedMotion.matches ? 110 : Math.min(1450, 420 + magnitude * 155);
  const started = performance.now();
  const animate = now => {
    const progress = Math.max(0, Math.min(1, (now - started) / duration));
    if (progress === 1) {
      pose = to;
      completed = index + 1;
      displayPose(pose);
      startStep(index + 1);
      return;
    }
    const blend = reducedMotion.matches ? 0 : progress * progress * (3 - 2 * progress);
    const arc = item.type === 'jump' && !reducedMotion.matches ? 4 * progress * (1 - progress) * Math.min(2.65, .88 + magnitude * .32) : 0;
    displayPose({
      x: from.x + (to.x - from.x) * blend,
      z: from.z + (to.z - from.z) * blend,
      heading: from.heading + (item.type === 'turn' ? item.degrees * blend : 0)
    }, arc);
    frame = requestAnimationFrame(animate);
  };
  frame = requestAnimationFrame(animate);
}

playButton.addEventListener('click', () => {
  if (running || !queue.length) return;
  clearProgress();
  running = true;
  showPath();
  startStep(0);
});

byId('reset').addEventListener('click', () => {
  fileTicket++;
  stopPlayback();
  pose = { ...HOME };
  displayPose(pose);
  showPath();
  updateControls();
  report('Robot reset to origin. Queue kept.');
});

byId('camera-home').addEventListener('click', () => scene?.home());

for (const button of appendButtons) {
  button.addEventListener('click', () => {
    const type = button.dataset.add;
    const spec = COMMANDS[type];
    queue.push({ type, [spec.key]: spec.initial });
    renderQueue();
    edited();
    const input = rows.at(-1).querySelector('input');
    input.focus();
    input.select();
  });
}

byId('sample').addEventListener('click', () => {
  fileTicket++;
  applySnapshot(validateSnapshot(sample), 'Sample loaded. Four instructions queued.');
});

byId('save').addEventListener('click', () => {
  let snapshot;
  try {
    snapshot = validateSnapshot({ version: 1, queue, robot: pose });
  } catch (error) {
    report(`Cannot save. ${error.message}`, 'error', true);
    return;
  }
  const json = JSON.stringify(snapshot, null, 2);
  let stored = false;
  try {
    localStorage.setItem(storageKey, json);
    stored = true;
  } catch {}
  const url = URL.createObjectURL(new Blob([`${json}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'robot-queue-studio.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  report(stored ? 'Snapshot saved locally and downloaded as JSON.' : 'JSON downloaded. Local storage is unavailable.');
});

byId('load').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  const ticket = ++fileTicket;
  try {
    if (file.size > 128 * 1024) throw new Error('Snapshot exceeds 128 KB.');
    const snapshot = validateSnapshot(JSON.parse(await file.text()));
    if (ticket !== fileTicket) return;
    applySnapshot(snapshot, 'JSON snapshot loaded. Ready to play.');
  } catch (error) {
    if (ticket !== fileTicket) return;
    const reason = error instanceof SyntaxError ? 'File is not valid JSON.' : error.message;
    report(`Load rejected. ${reason} Queue and pose unchanged.`, running ? 'running' : 'error', true);
  }
});

let initial;
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) initial = validateSnapshot(JSON.parse(saved));
} catch {}
if (initial) applySnapshot(initial, 'Restored local snapshot. Ready to play.');
else applySnapshot(validateSnapshot(sample), 'Ready. Edit the queue or press Play Queue to begin.');
