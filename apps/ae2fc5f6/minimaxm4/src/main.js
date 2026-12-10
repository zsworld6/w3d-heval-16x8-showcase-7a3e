// Robot Queue Studio - UI controller: editable queue, playback, snapshots.

import { createStage } from './scene.js';
import {
  DEG_MAX,
  DEG_MIN,
  DIST_MAX,
  DIST_MIN,
  MAX_STEPS,
  STEP_TYPES,
  buildPlan,
  defaultValue,
  describeStep,
  formatNumber,
  normalizeHeading,
  parseSnapshot,
  rejectionMessage,
  simulateStep,
  stepValue,
  toSnapshot,
  validatePose,
  validateStep,
  valueKey,
} from './model.js';

const STORAGE_KEY = 'robot-queue-studio.snapshot.v1';
const SAMPLE_URL = './fixtures/iq-sample.json';
const DOWNLOAD_NAME = 'robot-queue-studio.json';

const $ = (id) => document.getElementById(id);

const els = {
  app: $('app'),
  play: $('btn-play'),
  reset: $('btn-reset'),
  sample: $('btn-sample'),
  save: $('btn-save'),
  load: $('btn-load'),
  file: $('file-input'),
  restore: $('btn-restore'),
  pasteToggle: $('btn-paste-toggle'),
  pastePanel: $('paste-panel'),
  paste: $('paste-json'),
  applyJson: $('btn-apply-json'),
  list: $('queue-list'),
  empty: $('queue-empty'),
  count: $('queue-count'),
  clear: $('btn-clear'),
  appendForm: $('append-form'),
  appendType: $('append-type'),
  appendValue: $('append-value'),
  appendLabel: $('append-value-label'),
  formError: $('form-error'),
  runStatus: $('run-status'),
  runError: $('run-error'),
  progress: $('progress-bar'),
  loadMessage: $('load-message'),
  startX: $('start-x'),
  startZ: $('start-z'),
  startHeading: $('start-heading'),
  poseError: $('pose-error'),
  readout: $('pose-readout'),
};

const state = {
  queue: [],
  start: { x: 0, z: 0, heading: 0 },
  pose: { x: 0, z: 0, heading: 0 },
  plan: buildPlan({ x: 0, z: 0, heading: 0 }, []),
};

// status: idle | playing | done | error
const run = {
  status: 'idle',
  cursor: 0, // steps fully completed
  active: -1, // step being animated
  rejectedIndex: -1,
  error: '',
  note: '',
  from: null,
  to: null,
  startedAt: 0,
  duration: 0,
  prev: 0,
  travel: 0,
  turn: 0,
  arc: 0,
};

let stage = null;
try {
  stage = createStage({ canvas: $('scene'), container: $('viewport') });
} catch (error) {
  const fallback = $('webgl-fallback');
  fallback.hidden = false;
  fallback.textContent = `WebGL is unavailable, so the 3D arena cannot be drawn (${error.message}). The queue editor still works.`;
}

const lerp = (a, b, t) => a + (b - a) * t;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const plural = (count) => (count === 1 ? '' : 's');

function parseNumeric(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

function durationFor(step) {
  if (step.type === 'turn') return 120 + 1.5 * Math.abs(step.degrees);
  if (step.type === 'jump') return 360 + 60 * step.distance;
  return 120 + 180 * step.distance;
}

// ---------------------------------------------------------------- pose + HUD

let lastReadout = '';
let lastPoseKey = '';

function commitPose(pose, extras) {
  state.pose = { x: pose.x, z: pose.z, heading: pose.heading };
  stage?.setPose(state.pose, extras);
  const heading = normalizeHeading(pose.heading);
  const x = formatNumber(pose.x);
  const z = formatNumber(pose.z);
  const h = formatNumber(heading);
  const readout = `x ${x} · z ${z} · heading ${h}°`;
  if (readout !== lastReadout) {
    els.readout.textContent = readout;
    lastReadout = readout;
  }
  const key = `${x}|${z}|${h}`;
  if (key !== lastPoseKey) {
    els.app.dataset.pose = key;
    lastPoseKey = key;
  }
}

// ------------------------------------------------------------------- status

function renderStatus() {
  const total = state.queue.length;
  const plan = state.plan;
  let text;
  let tone = 'muted';
  if (run.status === 'playing') {
    text = `Playing step ${run.active + 1} of ${total} - ${describeStep(state.queue[run.active])}`;
    tone = 'live';
  } else if (run.status === 'done') {
    const p = state.pose;
    text = `Finished ${total} step${plural(total)} - robot at x ${formatNumber(p.x)}, z ${formatNumber(p.z)}, heading ${formatNumber(normalizeHeading(p.heading))}°.`;
    tone = 'ok';
  } else if (run.status === 'error') {
    const p = state.pose;
    text = `Stopped before step ${run.rejectedIndex + 1} of ${total} - robot held at the last valid pose (x ${formatNumber(p.x)}, z ${formatNumber(p.z)}, heading ${formatNumber(normalizeHeading(p.heading))}°).`;
    tone = 'error';
  } else if (run.note) {
    text = run.note;
  } else if (total === 0) {
    text = 'Queue is empty - append a step or load the sample.';
  } else if (plan.rejectedIndex >= 0) {
    text = `Ready - ${total} step${plural(total)} queued. Step ${plan.rejectedIndex + 1} (index ${plan.rejectedIndex}) would exit the arena and will be rejected when played.`;
    tone = 'warn';
  } else {
    text = `Ready - ${total} step${plural(total)} queued. Press Play.`;
  }
  els.runStatus.textContent = text;
  els.runStatus.dataset.tone = tone;
  if (run.status === 'error') {
    els.runError.textContent = run.error;
    els.runError.hidden = false;
  } else {
    els.runError.textContent = '';
    els.runError.hidden = true;
  }
  const completed =
    run.status === 'playing' ? run.cursor : run.status === 'done' ? total : run.status === 'error' ? run.rejectedIndex : 0;
  els.progress.style.width = `${total ? (completed / total) * 100 : 0}%`;
  els.app.dataset.status = run.status;
  els.app.dataset.steps = String(total);
}

function syncRowMarks() {
  const rows = els.list.children;
  const finished = run.status !== 'idle';
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const active = run.status === 'playing' && i === run.active;
    const done = finished && i < run.cursor;
    const rejected = run.status === 'error' && i === run.rejectedIndex;
    row.classList.toggle('is-active', active);
    row.classList.toggle('is-done', done);
    row.classList.toggle('is-rejected', rejected);
    const input = row.querySelector('.step-value');
    if (rejected) input.setAttribute('aria-invalid', 'true');
    else if (!row.classList.contains('is-invalid')) input.removeAttribute('aria-invalid');
  }
  // Keep the running step in view inside the list only; scrolling the whole
  // panel here would hide the status line behind the sticky toolbar.
  const activeRow = run.status === 'playing' ? rows[run.active] : null;
  if (activeRow) {
    const listBox = els.list.getBoundingClientRect();
    const rowBox = activeRow.getBoundingClientRect();
    if (rowBox.top < listBox.top) els.list.scrollTop -= listBox.top - rowBox.top + 4;
    else if (rowBox.bottom > listBox.bottom) els.list.scrollTop += rowBox.bottom - listBox.bottom + 4;
  }
}

function showAlert(element, message, tone) {
  element.textContent = message;
  element.className = `alert ${tone}`;
  element.hidden = false;
}

function clearAlert(element) {
  element.textContent = '';
  element.hidden = true;
}

const showFormError = (message) => showAlert(els.formError, message, 'error');
const clearFormError = () => clearAlert(els.formError);
const showPoseError = (message) => showAlert(els.poseError, message, 'error');
const clearPoseError = () => clearAlert(els.poseError);
const setLoadMessage = (message, tone) => showAlert(els.loadMessage, message, tone);

// -------------------------------------------------------------- queue view

function syncRow(row, step, index) {
  row.dataset.type = step.type;
  row.dataset.value = String(stepValue(step));
  row.querySelector('.step-type').value = step.type;
  const input = row.querySelector('.step-value');
  const turn = step.type === 'turn';
  input.value = String(stepValue(step));
  input.min = String(turn ? DEG_MIN : DIST_MIN);
  input.max = String(turn ? DEG_MAX : DIST_MAX);
  input.setAttribute('aria-label', `Step ${index + 1} ${valueKey(step.type)}`);
  row.querySelector('.step-unit').textContent = turn ? 'degrees' : 'cells';
}

function createRow(step, index) {
  const row = document.createElement('li');
  row.className = 'step';
  row.dataset.index = String(index);

  const badge = document.createElement('span');
  badge.className = 'step-index';
  badge.textContent = String(index + 1);
  badge.title = `Queue index ${index}`;

  const select = document.createElement('select');
  select.className = 'step-type';
  select.setAttribute('aria-label', `Step ${index + 1} instruction`);
  for (const type of STEP_TYPES) {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = type;
    select.appendChild(option);
  }

  const input = document.createElement('input');
  input.className = 'step-value';
  input.type = 'number';
  input.step = '1';
  input.inputMode = 'numeric';

  const unit = document.createElement('span');
  unit.className = 'step-unit';

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'step-remove';
  remove.setAttribute('aria-label', `Remove step ${index + 1}`);
  remove.title = `Remove step ${index + 1}`;
  const icon = document.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '✕';
  remove.append(icon, ' Remove');

  row.append(badge, select, input, unit, remove);
  syncRow(row, step, index);
  return row;
}

function renderQueue() {
  const fragment = document.createDocumentFragment();
  state.queue.forEach((step, index) => fragment.appendChild(createRow(step, index)));
  els.list.replaceChildren(fragment);
  els.list.hidden = state.queue.length === 0;
  els.empty.hidden = state.queue.length > 0;
  els.count.textContent = `${state.queue.length} step${plural(state.queue.length)}`;
  els.clear.disabled = state.queue.length === 0;
}

function syncStartInputs() {
  els.startX.value = String(state.start.x);
  els.startZ.value = String(state.start.z);
  els.startHeading.value = String(state.start.heading);
}

// ---------------------------------------------------------------- playback

function stopPlayback() {
  run.status = 'idle';
  run.cursor = 0;
  run.active = -1;
  run.rejectedIndex = -1;
  run.error = '';
  stage?.setJumpTarget(null);
}

// Every program change (edit, load, reset) returns the robot to the start
// pose, so the visible pose is always either the start or a result of play.
function afterEdit({ keepDom = false, keepStart = false } = {}) {
  stopPlayback();
  run.note = '';
  state.plan = buildPlan(state.start, state.queue);
  commitPose(state.start);
  if (!keepDom) renderQueue();
  stage?.setPreview(state.plan);
  renderStatus();
  syncRowMarks();
  if (!keepStart) syncStartInputs();
}

function beginStep(index, at) {
  const step = state.queue[index];
  const from = state.pose;
  const result = simulateStep(from, step);
  if (!result.valid) {
    // Step start: the step would leave the arena, so it never runs.
    run.status = 'error';
    run.active = -1;
    run.cursor = index;
    run.rejectedIndex = index;
    run.error = rejectionMessage(index, step, from, result);
    stage?.setJumpTarget(null);
    renderStatus();
    syncRowMarks();
    return;
  }
  run.status = 'playing';
  run.active = index;
  run.cursor = index;
  run.from = { ...from };
  run.to = { x: result.x, z: result.z, heading: result.heading };
  run.duration = durationFor(step);
  run.startedAt = at;
  run.prev = 0;
  run.travel = step.type === 'move' ? step.distance : 0;
  run.turn = step.type === 'turn' ? step.degrees : 0;
  run.arc = step.type === 'jump' ? result.arcHeight : 0;
  stage?.setJumpTarget(step.type === 'jump' ? run.to : null);
  renderStatus();
  syncRowMarks();
}

function applyProgress(t) {
  const step = state.queue[run.active];
  const a = run.from;
  const b = run.to;
  const e = easeInOutCubic(t);
  const delta = e - run.prev;
  run.prev = e;
  let x = a.x;
  let z = a.z;
  let heading = a.heading;
  let lift = 0;
  let pitch = 0;
  let squash = 0;
  if (step.type === 'turn') {
    heading = a.heading + run.turn * e;
    stage?.rollWheels(0, run.turn * delta);
  } else if (step.type === 'move') {
    x = lerp(a.x, b.x, e);
    z = lerp(a.z, b.z, e);
    stage?.rollWheels(run.travel * delta, 0);
  } else {
    x = lerp(a.x, b.x, t);
    z = lerp(a.z, b.z, t);
    lift = 4 * run.arc * t * (1 - t);
    const span = Math.max(Math.hypot(b.x - a.x, b.z - a.z), 0.5);
    pitch = Math.atan2(4 * run.arc * (1 - 2 * t), span) * 0.4;
    squash = 0.1 * Math.max(0, 1 - Math.min(t, 1 - t) / 0.12) - 0.05 * Math.sin(Math.PI * t);
  }
  commitPose({ x, z, heading }, { lift, pitch, squash });
}

function finish() {
  run.status = 'done';
  run.active = -1;
  run.cursor = state.queue.length;
  stage?.setJumpTarget(null);
  renderStatus();
  syncRowMarks();
}

function advance(now) {
  let guard = 0;
  while (run.status === 'playing' && guard < 256) {
    guard += 1;
    const t = (now - run.startedAt) / run.duration;
    if (t < 1) {
      applyProgress(Math.max(0, t));
      break;
    }
    applyProgress(1);
    commitPose(run.to);
    const nextAt = run.startedAt + run.duration;
    if (run.active + 1 >= state.queue.length) {
      finish();
      break;
    }
    beginStep(run.active + 1, nextAt);
  }
}

function play() {
  stopPlayback();
  run.note = '';
  if (state.queue.length === 0) {
    run.note = 'Nothing to play - the queue is empty. Append a step or load the sample.';
    renderStatus();
    syncRowMarks();
    return;
  }
  commitPose(state.start);
  beginStep(0, performance.now());
}

function reset() {
  stopPlayback();
  run.note = '';
  commitPose(state.start);
  renderStatus();
  syncRowMarks();
  syncStartInputs();
}

// ----------------------------------------------------------------- editing

function rowContext(target) {
  const row = target.closest('.step');
  if (!row) return null;
  const index = Number(row.dataset.index);
  const step = state.queue[index];
  return step ? { row, index, step } : null;
}

// A row edit is applied as it is typed. The value it started from is kept so
// that an edit which ends on an invalid value can be rolled back whole.
els.list.addEventListener('focusin', (event) => {
  if (!event.target.classList.contains('step-value')) return;
  const ctx = rowContext(event.target);
  if (ctx) ctx.row.dataset.base = String(stepValue(ctx.step));
});

els.list.addEventListener('focusout', (event) => {
  if (!event.target.classList.contains('step-value')) return;
  const row = event.target.closest('.step');
  if (row) delete row.dataset.base;
});

els.list.addEventListener('input', (event) => {
  if (!event.target.classList.contains('step-value')) return;
  const ctx = rowContext(event.target);
  if (!ctx) return;
  if (ctx.row.dataset.base === undefined) ctx.row.dataset.base = String(stepValue(ctx.step));
  const raw = { type: ctx.step.type, [valueKey(ctx.step.type)]: parseNumeric(event.target.value) };
  const result = validateStep(raw, ctx.index);
  if (!result.ok) {
    ctx.row.classList.add('is-invalid');
    event.target.setAttribute('aria-invalid', 'true');
    showFormError(`${result.error} The step is unchanged.`);
    return;
  }
  ctx.row.classList.remove('is-invalid');
  ctx.row.dataset.value = String(stepValue(result.value));
  event.target.removeAttribute('aria-invalid');
  clearFormError();
  state.queue[ctx.index] = result.value;
  afterEdit({ keepDom: true });
});

els.list.addEventListener('change', (event) => {
  const target = event.target;
  const ctx = rowContext(target);
  if (!ctx) return;
  if (target.classList.contains('step-value')) {
    if (ctx.row.classList.contains('is-invalid')) {
      // Rejected edit: roll the step back to the value it had before the edit.
      const base = Number(ctx.row.dataset.base);
      const value = Number.isFinite(base) ? base : stepValue(ctx.step);
      state.queue[ctx.index] = { type: ctx.step.type, [valueKey(ctx.step.type)]: value };
      ctx.row.classList.remove('is-invalid');
      target.removeAttribute('aria-invalid');
      syncRow(ctx.row, state.queue[ctx.index], ctx.index);
      delete ctx.row.dataset.base;
      afterEdit({ keepDom: true });
    }
    return;
  }
  if (!target.classList.contains('step-type')) return;
  const nextType = target.value;
  if (!STEP_TYPES.includes(nextType) || nextType === ctx.step.type) return;
  const candidate = stepValue(ctx.step);
  const sensible =
    nextType === 'turn'
      ? Math.abs(candidate) >= 15 && Math.abs(candidate) <= DEG_MAX
      : candidate >= DIST_MIN && candidate <= 10;
  const value = sensible ? candidate : defaultValue(nextType);
  state.queue[ctx.index] = { type: nextType, [valueKey(nextType)]: value };
  afterEdit({ keepDom: true });
  syncRow(ctx.row, state.queue[ctx.index], ctx.index);
  clearFormError();
});

els.list.addEventListener('click', (event) => {
  const button = event.target.closest('.step-remove');
  if (!button) return;
  const ctx = rowContext(button);
  if (!ctx) return;
  state.queue.splice(ctx.index, 1);
  afterEdit();
  clearFormError();
  const rows = els.list.children;
  if (rows.length > 0) rows[Math.min(ctx.index, rows.length - 1)].querySelector('.step-remove').focus();
  else els.appendValue.focus();
});

els.clear.addEventListener('click', () => {
  if (state.queue.length === 0) return;
  state.queue = [];
  afterEdit();
  clearFormError();
  els.appendValue.focus();
});

function syncAppendForm() {
  const type = els.appendType.value;
  const turn = type === 'turn';
  els.appendLabel.textContent = turn ? 'Degrees (°)' : 'Distance (cells)';
  els.appendValue.min = String(turn ? DEG_MIN : DIST_MIN);
  els.appendValue.max = String(turn ? DEG_MAX : DIST_MAX);
  els.appendValue.value = String(defaultValue(type));
}

els.appendType.addEventListener('change', syncAppendForm);

els.appendForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const type = els.appendType.value;
  const raw = { type, [valueKey(type)]: parseNumeric(els.appendValue.value) };
  const result = validateStep(raw, state.queue.length);
  if (!result.ok) {
    showFormError(`${result.error} Nothing was appended.`);
    return;
  }
  if (state.queue.length >= MAX_STEPS) {
    showFormError(`The queue is limited to ${MAX_STEPS} steps; nothing was appended.`);
    return;
  }
  state.queue.push(result.value);
  afterEdit();
  clearFormError();
});

let startEditBase = null;

function applyStartPose(commit) {
  const result = validatePose({
    x: parseNumeric(els.startX.value),
    z: parseNumeric(els.startZ.value),
    heading: parseNumeric(els.startHeading.value),
  });
  if (!result.ok) {
    if (!commit) return; // mid-typing: wait for the edit to be committed
    if (startEditBase) state.start = startEditBase;
    showPoseError(`Start pose rejected: ${result.error} The start pose is unchanged.`);
    afterEdit();
    return;
  }
  clearPoseError();
  state.start = result.value;
  afterEdit({ keepDom: true, keepStart: !commit });
}

for (const input of [els.startX, els.startZ, els.startHeading]) {
  input.addEventListener('focus', () => {
    if (!startEditBase) startEditBase = { ...state.start };
  });
  input.addEventListener('input', () => {
    if (!startEditBase) startEditBase = { ...state.start };
    applyStartPose(false);
  });
  input.addEventListener('change', () => {
    applyStartPose(true);
    startEditBase = null;
  });
  input.addEventListener('blur', () => {
    startEditBase = null;
  });
}

// --------------------------------------------------------------- snapshots

function applySnapshotText(text, source) {
  const parsed = parseSnapshot(text);
  if (!parsed.ok) {
    setLoadMessage(`Snapshot rejected - ${parsed.error} Queue and robot are unchanged.`, 'error');
    return false;
  }
  state.queue = parsed.value.queue;
  state.start = parsed.value.robot;
  afterEdit();
  clearFormError();
  clearPoseError();
  const rejected = state.plan.rejectedIndex;
  let message = `Loaded ${state.queue.length} step${plural(state.queue.length)} from ${source}.`;
  if (rejected >= 0) {
    message += ` Step ${rejected + 1} (index ${rejected}) would exit the arena and will be rejected when played.`;
  }
  setLoadMessage(message, rejected >= 0 ? 'warn' : 'ok');
  return true;
}

async function loadSample() {
  setLoadMessage(`Loading ${SAMPLE_URL}…`, 'info');
  try {
    const response = await fetch(SAMPLE_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    applySnapshotText(await response.text(), SAMPLE_URL);
  } catch (error) {
    setLoadMessage(`Could not load ${SAMPLE_URL} (${error.message}). Queue and robot are unchanged.`, 'error');
  }
}

function downloadJson(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function save() {
  const text = JSON.stringify(toSnapshot(state.queue, state.start), null, 2);
  const notes = [];
  let tone = 'ok';
  try {
    localStorage.setItem(STORAGE_KEY, text);
    notes.push('stored in localStorage');
  } catch (error) {
    notes.push(`localStorage unavailable (${error.message})`);
    tone = 'error';
  }
  try {
    downloadJson(text, DOWNLOAD_NAME);
    notes.push(`downloaded ${DOWNLOAD_NAME}`);
  } catch (error) {
    notes.push(`download failed (${error.message})`);
    tone = 'error';
  }
  setLoadMessage(`Saved ${state.queue.length} step${plural(state.queue.length)}: ${notes.join(' and ')}.`, tone);
}

function restoreSaved() {
  let text;
  try {
    text = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    setLoadMessage(`localStorage is unavailable (${error.message}). Queue and robot are unchanged.`, 'error');
    return;
  }
  if (text === null) {
    setLoadMessage('No saved snapshot in localStorage yet - press Save first.', 'info');
    return;
  }
  applySnapshotText(text, 'localStorage');
}

els.play.addEventListener('click', play);
els.reset.addEventListener('click', reset);
els.sample.addEventListener('click', loadSample);
els.save.addEventListener('click', save);
els.restore.addEventListener('click', restoreSaved);
els.load.addEventListener('click', () => els.file.click());

els.file.addEventListener('change', async () => {
  const file = els.file.files && els.file.files[0];
  els.file.value = '';
  if (!file) return;
  try {
    applySnapshotText(await file.text(), file.name);
  } catch (error) {
    setLoadMessage(`Could not read ${file.name} (${error.message}). Queue and robot are unchanged.`, 'error');
  }
});

els.pasteToggle.addEventListener('click', () => {
  const open = els.pastePanel.hidden;
  els.pastePanel.hidden = !open;
  els.pasteToggle.setAttribute('aria-expanded', String(open));
  if (open) els.paste.focus();
});

els.applyJson.addEventListener('click', () => {
  applySnapshotText(els.paste.value, 'the pasted JSON');
});

// --------------------------------------------------------------- main loop

function frame(now) {
  if (run.status === 'playing') advance(now);
  stage?.render(now);
  requestAnimationFrame(frame);
}

// Small handle for debugging and automated checks.
window.robotQueueStudio = {
  getState: () => ({
    status: run.status,
    queue: state.queue.map((step) => ({ ...step })),
    start: { ...state.start },
    pose: { ...state.pose },
    rejectedIndex: state.plan.rejectedIndex,
    error: run.error,
  }),
  getSnapshot: () => toSnapshot(state.queue, state.start),
  renderStats: () => stage?.stats() ?? null,
  play,
  reset,
  loadSnapshotText: (text) => applySnapshotText(String(text), 'robotQueueStudio.loadSnapshotText'),
};

syncAppendForm();
afterEdit();
requestAnimationFrame(frame);
