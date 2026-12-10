import {
  DEFAULT_QUEUE,
  DEFAULT_ROBOT,
  MAX_QUEUE_LENGTH,
  POSITION_LIMIT,
  TYPE_LABELS,
  describeStep,
  endPoseForStep,
  jumpHeightAt,
  normalizeHeading,
  poseAtProgress,
  round,
  stepDegrees,
  stepDuration,
  stepHeight,
  toSnapshotStep,
  validateSnapshot,
  validateStep,
  validateStepAtPose
} from './simulation.js';
import * as THREE from 'three';
import { ArenaScene } from './scene.js';

const STORAGE_KEY = 'robot-queue-studio:program:v1';
const SAMPLE_SNAPSHOT = Object.freeze({
  version: 1,
  queue: [
    { type: 'move', distance: 2 },
    { type: 'turn', degrees: 90 },
    { type: 'jump', distance: 1 },
    { type: 'move', distance: 3 }
  ],
  robot: { x: 0, z: 0, heading: 0 }
});

const STEP_ICONS = {
  move: '<svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3 9h11M10 5l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  turn: '<svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M5.2 5.2A6 6 0 1 1 4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M5.5 2.5v4.1h4.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  jump: '<svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2.5 13.5c1.2-5.4 5.1-8.2 11-7.8M10.2 3.3l3.8 2.4-2.4 3.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 15h12" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".5"/></svg>'
};

const PLAY_ICON = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7 4.8v10.4L15 10 7 4.8Z" fill="currentColor"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6 5h2.7v10H6zM11.3 5H14v10h-2.7z" fill="currentColor"/></svg>';

const state = {
  queue: DEFAULT_QUEUE.map((step) => ({ ...step })),
  robot: { ...DEFAULT_ROBOT },
  startPose: { ...DEFAULT_ROBOT },
  running: false,
  playback: null,
  completedSteps: 0,
  nextStepIndex: 0,
  errorStep: null,
  progress: 0,
  selectedType: 'move',
  composerValues: {
    move: { distance: 1.5 },
    turn: { degrees: 90 },
    jump: { distance: 2, degrees: 35, height: 1.5 }
  }
};

const $ = (id) => document.getElementById(id);

const elements = {
  scene: $('scene'),
  queueList: $('queueList'),
  emptyState: $('emptyState'),
  stepCount: $('stepCount'),
  totalTime: $('totalTime'),
  statusCard: $('statusCard'),
  statusLabel: $('statusLabel'),
  statusDetail: $('statusDetail'),
  statusMessage: $('statusMessage'),
  progressTrack: $('progressTrack'),
  progressBar: $('progressBar'),
  playBtn: $('playBtn'),
  playIcon: $('playIcon'),
  playLabel: $('playLabel'),
  resetBtn: $('resetBtn'),
  loadSampleBtn: $('loadSampleBtn'),
  saveBtn: $('saveBtn'),
  loadJsonBtn: $('loadJsonBtn'),
  fileInput: $('fileInput'),
  typeSwitch: $('typeSwitch'),
  addForm: $('addForm'),
  addFields: $('addFields'),
  telemetryX: $('telemetryX'),
  telemetryZ: $('telemetryZ'),
  telemetryH: $('telemetryH'),
  toast: $('toast')
};

const arena = new ArenaScene(elements.scene);

let toastTimer = null;
function showToast(message, type = 'info', duration = 3200) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.className = `toast show${type === 'error' ? ' error' : type === 'success' ? ' success' : ''}`;
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove('show');
  }, duration);
}

function isLocked() {
  return state.running || Boolean(state.playback);
}

function totalDuration() {
  return state.queue.reduce((total, step) => total + stepDuration(step), 0);
}

function completedDuration() {
  return state.queue
    .slice(0, state.completedSteps)
    .reduce((total, step) => total + stepDuration(step), 0);
}

function currentOverallProgress() {
  const total = totalDuration();
  if (total <= 0) return state.queue.length === 0 ? 0 : 1;
  if (state.completedSteps >= state.queue.length && !state.playback) return 1;
  const current = state.playback
    ? Math.min(state.playback.duration, state.playback.elapsed)
    : 0;
  return Math.min(1, (completedDuration() + current) / total);
}

function easeInOutCubic(value) {
  return value < 0.5
    ? 4 * value * value * value
    : 1 - ((-2 * value + 2) ** 3) / 2;
}

function updateTelemetry(pose = state.robot) {
  const heading = Math.round(normalizeHeading(pose.heading)) % 360;
  elements.telemetryX.textContent = round(pose.x, 1).toFixed(1);
  elements.telemetryZ.textContent = round(pose.z, 1).toFixed(1);
  elements.telemetryH.textContent = `${String(heading).padStart(3, '0')}°`;
}

function updateProgress() {
  state.progress = currentOverallProgress();
  const percentage = Math.round(state.progress * 100);
  elements.progressBar.style.width = `${percentage}%`;
  elements.progressTrack.setAttribute('aria-valuenow', String(percentage));
  elements.totalTime.textContent = `${totalDuration().toFixed(1)} s`;
}

function setStatus(kind, label, detail, message) {
  elements.statusCard.dataset.state = kind;
  elements.statusLabel.textContent = label;
  elements.statusDetail.textContent = detail;
  elements.statusMessage.textContent = message;
}

function updateStatus() {
  const count = state.queue.length;
  if (state.errorStep !== null) {
    const step = state.queue[state.errorStep];
    setStatus(
      'error',
      'Boundary error',
      `Step ${state.errorStep + 1} / ${count}`,
      `${validateStepAtPose(step, state.robot, state.errorStep).message || 'Step rejected.'}`
    );
    return;
  }

  if (state.running && state.playback) {
    const index = state.playback.stepIndex;
    setStatus(
      'running',
      'Running',
      `Step ${index + 1} / ${count}`,
      `Executing ${describeStep(state.playback.step)}…`
    );
    return;
  }

  if (!state.running && state.playback) {
    const index = state.playback.stepIndex;
    setStatus(
      'paused',
      'Paused',
      `Step ${index + 1} / ${count}`,
      `Paused during ${describeStep(state.playback.step)}. Press play to continue.`
    );
    return;
  }

  if (state.completedSteps >= count && count > 0) {
    setStatus(
      'complete',
      'Complete',
      `${count} / ${count} steps`,
      `Queue finished at X ${round(state.robot.x, 1).toFixed(1)}, Z ${round(state.robot.z, 1).toFixed(1)}.`
    );
    return;
  }

  setStatus(
    'ready',
    'Ready',
    count === 1 ? '1 step' : `${count} steps`,
    count === 0
      ? 'Add a move, turn, or jump instruction to build a program.'
      : 'Robot at start pose. Press play to run the queue.'
  );
}

function updatePlayButton() {
  const playing = state.running && Boolean(state.playback);
  elements.playIcon.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
  elements.playLabel.textContent = playing ? 'Pause' : state.playback ? 'Resume' : 'Play';
  elements.playBtn.setAttribute('aria-label', playing ? 'Pause program' : 'Play program');
}

function updateControls() {
  const locked = isLocked();
  const count = state.queue.length;
  elements.stepCount.textContent = String(count).padStart(2, '0');
  elements.emptyState.hidden = count !== 0;

  elements.queueList.querySelectorAll('input, button').forEach((control) => {
    control.disabled = locked;
  });
  elements.addFields.querySelectorAll('input').forEach((input) => {
    input.disabled = locked;
  });
  elements.typeSwitch.querySelectorAll('button').forEach((button) => {
    button.disabled = locked;
  });
  elements.addForm.querySelector('button').disabled = locked;
  elements.loadSampleBtn.disabled = locked;
  elements.saveBtn.disabled = locked;
  elements.loadJsonBtn.disabled = locked;
  elements.resetBtn.disabled = false;
  elements.playBtn.disabled = false;

  updatePlayButton();
  updateProgress();
}

function updateQueueClasses() {
  const rows = elements.queueList.querySelectorAll('.queue-item');
  rows.forEach((row, index) => {
    row.classList.toggle('active', Boolean(state.playback) && state.playback.stepIndex === index);
    row.classList.toggle('done', index < state.completedSteps && state.errorStep === null);
    row.classList.toggle('error', state.errorStep === index);
    const remove = row.querySelector('.remove-step');
    if (remove) remove.disabled = isLocked();
    row.querySelectorAll('input').forEach((input) => {
      input.disabled = isLocked();
    });
  });
}

function numberField(stepIndex, field, value, unit, extraClass = '') {
  return `
    <label class="field ${extraClass}">
      <input
        type="number"
        step="any"
        inputmode="decimal"
        data-step="${stepIndex}"
        data-field="${field}"
        value="${value}"
        aria-label="${field} for step ${stepIndex + 1}"
      >
      <span class="field-unit">${unit}</span>
    </label>
  `;
}

function renderQueue() {
  elements.queueList.innerHTML = state.queue.map((step, index) => {
    let fields = '';
    if (step.type === 'move') {
      fields = numberField(index, 'distance', step.distance, 'm');
    } else if (step.type === 'turn') {
      fields = numberField(index, 'degrees', step.degrees, '°');
    } else {
      fields = [
        numberField(index, 'distance', step.distance, 'm', 'field-jump'),
        numberField(index, 'degrees', stepDegrees(step), '°', 'field-jump'),
        numberField(index, 'height', stepHeight(step), 'm', 'field-jump')
      ].join('');
    }

    return `
      <li class="queue-item" data-index="${index}">
        <span class="step-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="step-kind" data-type="${step.type}">
          <span class="step-kind-icon">${STEP_ICONS[step.type]}</span>
          <span class="step-kind-name">${TYPE_LABELS[step.type]}<span class="step-number">/${String(index + 1).padStart(2, '0')}</span></span>
        </span>
        <span class="step-fields">${fields}</span>
        <button class="remove-step" type="button" data-remove="${index}" title="Remove step ${index + 1}" aria-label="Remove step ${index + 1}">
          <svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        </button>
      </li>
    `;
  }).join('');

  updateQueueClasses();
  updateControls();
}

function renderComposer() {
  const type = state.selectedType;
  const values = state.composerValues[type];
  elements.typeSwitch.querySelectorAll('button').forEach((button) => {
    button.classList.toggle('active', button.dataset.type === type);
  });

  if (type === 'move') {
    elements.addFields.innerHTML = `
      <label class="field">
        <input type="number" step="any" inputmode="decimal" data-composer="distance" value="${values.distance}" aria-label="Move distance">
        <span class="field-unit">m</span>
      </label>
    `;
  } else if (type === 'turn') {
    elements.addFields.innerHTML = `
      <label class="field">
        <input type="number" step="any" inputmode="decimal" data-composer="degrees" value="${values.degrees}" aria-label="Turn degrees">
        <span class="field-unit">°</span>
      </label>
    `;
  } else {
    elements.addFields.innerHTML = `
      <label class="field">
        <input type="number" step="any" inputmode="decimal" data-composer="distance" value="${values.distance}" aria-label="Jump distance">
        <span class="field-unit">m</span>
      </label>
      <label class="field">
        <input type="number" step="any" inputmode="decimal" data-composer="degrees" value="${values.degrees}" aria-label="Jump arc degrees">
        <span class="field-unit">° arc</span>
      </label>
      <label class="field">
        <input type="number" step="any" inputmode="decimal" data-composer="height" value="${values.height}" aria-label="Jump height">
        <span class="field-unit">m h</span>
      </label>
    `;
  }

  elements.addFields.querySelectorAll('input').forEach((input) => {
    input.disabled = isLocked();
  });
}

function storeComposerValues() {
  const values = {};
  elements.addFields.querySelectorAll('input[data-composer]').forEach((input) => {
    values[input.dataset.composer] = Number(input.value);
  });
  if (Object.keys(values).length) {
    state.composerValues[state.selectedType] = values;
  }
}

function setRobotPose(pose, jumpHeight = 0, motion = {}) {
  state.robot = { x: pose.x, z: pose.z, heading: pose.heading };
  arena.setRobotPose(pose, jumpHeight, motion);
  updateTelemetry(pose);
}

function buildProgramPath() {
  const points = [{ x: state.startPose.x, y: 0, z: state.startPose.z }];
  let pose = { ...state.startPose };
  let endPoint = null;
  let invalidPoint = null;

  for (let index = 0; index < state.queue.length; index += 1) {
    const step = state.queue[index];
    const check = validateStepAtPose(step, pose, index);
    if (!check.ok) {
      let previousPoint = { ...pose };
      for (let sample = 1; sample <= 32; sample += 1) {
        const progress = sample / 32;
        const point = poseAtProgress(step, pose, progress);
        if (
          Math.abs(point.x) > POSITION_LIMIT + 1e-7 ||
          Math.abs(point.z) > POSITION_LIMIT + 1e-7
        ) {
          points.push({
            x: THREE.MathUtils.lerp(previousPoint.x, point.x, 0.92),
            y: 0,
            z: THREE.MathUtils.lerp(previousPoint.z, point.z, 0.92)
          });
          break;
        }
        points.push({
          x: point.x,
          y: step.type === 'jump' ? jumpHeightAt(step, progress) : 0,
          z: point.z
        });
        previousPoint = point;
      }
      invalidPoint = check.exitPoint;
      break;
    }

    if (step.type !== 'turn') {
      const samples = 32;
      for (let sample = 1; sample <= samples; sample += 1) {
        const progress = sample / samples;
        const point = poseAtProgress(step, pose, progress);
        points.push({
          x: point.x,
          y: step.type === 'jump' ? jumpHeightAt(step, progress) : 0,
          z: point.z
        });
      }
    }

    pose = endPoseForStep(step, pose);
    if (index === state.queue.length - 1) endPoint = { x: pose.x, z: pose.z };
  }

  if (state.queue.length === 0) endPoint = { x: state.startPose.x, z: state.startPose.z };
  arena.setProgramPath(points, endPoint, invalidPoint);
}

function refreshScenePath() {
  buildProgramPath();
}

function resetExecution({ silent = false } = {}) {
  state.running = false;
  state.playback = null;
  state.completedSteps = 0;
  state.nextStepIndex = 0;
  state.errorStep = null;
  state.progress = 0;
  setRobotPose(state.startPose, 0, {});
  refreshScenePath();
  updateStatus();
  updateProgress();
  updateControls();
  updateQueueClasses();
  if (!silent) showToast('Robot reset to the start pose.', 'info', 2200);
}

function handleQueueChanged() {
  state.running = false;
  state.playback = null;
  state.completedSteps = 0;
  state.nextStepIndex = 0;
  state.errorStep = null;
  state.progress = 0;
  setRobotPose(state.startPose, 0, {});
  renderQueue();
  refreshScenePath();
  updateStatus();
  updateProgress();
  updateControls();
}

function finishQueue() {
  state.running = false;
  state.playback = null;
  state.completedSteps = state.queue.length;
  state.nextStepIndex = state.queue.length;
  state.errorStep = null;
  state.progress = 1;
  setRobotPose(state.robot, 0, {});
  updateStatus();
  updateProgress();
  updateControls();
  updateQueueClasses();
}

function rejectStep(index, check) {
  state.running = false;
  state.playback = null;
  state.errorStep = index;
  state.completedSteps = index;
  state.nextStepIndex = index;
  setRobotPose(state.robot, 0, {});
  updateStatus();
  updateProgress();
  updateControls();
  updateQueueClasses();
  refreshScenePath();
  if (check.exitPoint) {
    arena.pulse(check.exitPoint.x, check.exitPoint.z, 0xe4513b);
  }
  showToast(check.message, 'error', 5200);
}

function startNextStep() {
  if (state.nextStepIndex >= state.queue.length) {
    finishQueue();
    return;
  }

  const index = state.nextStepIndex;
  const step = state.queue[index];
  const check = validateStepAtPose(step, state.robot, index);
  if (!check.ok) {
    rejectStep(index, check);
    return;
  }

  state.errorStep = null;
  state.playback = {
    stepIndex: index,
    step,
    fromPose: { x: state.robot.x, z: state.robot.z, heading: state.robot.heading },
    elapsed: 0,
    baseElapsed: 0,
    startedAt: performance.now(),
    duration: stepDuration(step)
  };
  state.running = true;
  updateStatus();
  updateProgress();
  updateControls();
  updateQueueClasses();
  updatePlaybackPose(0);
}

function updatePlaybackPose(progress) {
  if (!state.playback) return;
  const { step, fromPose } = state.playback;
  const eased = easeInOutCubic(progress);
  const pose = poseAtProgress(step, fromPose, eased);
  const jumpHeight = step.type === 'jump' ? jumpHeightAt(step, eased) : 0;
  setRobotPose(pose, jumpHeight, {
    moving: step.type === 'move',
    turning: step.type === 'turn',
    jumping: step.type === 'jump'
  });
}

function completeCurrentStep() {
  if (!state.playback) return;
  const finishedIndex = state.playback.stepIndex;
  const step = state.playback.step;
  const endPose = endPoseForStep(step, state.playback.fromPose);

  state.completedSteps = finishedIndex + 1;
  state.nextStepIndex = finishedIndex + 1;
  state.playback = null;
  setRobotPose(endPose, 0, {});

  if (state.nextStepIndex >= state.queue.length) {
    finishQueue();
    return;
  }

  startNextStep();
}

function beginExecution() {
  if (!state.queue.length) {
    showToast('Add at least one instruction before playing.', 'error');
    return;
  }

  if (state.playback) {
    state.playback.startedAt = performance.now();
    state.running = true;
    updateStatus();
    updateProgress();
    updateControls();
    updateQueueClasses();
    return;
  }

  if (
    state.errorStep !== null ||
    state.completedSteps >= state.queue.length ||
    state.nextStepIndex >= state.queue.length
  ) {
    resetExecution({ silent: true });
  }

  state.running = true;
  startNextStep();
}

function pauseExecution() {
  if (!state.running || !state.playback) return;
  state.playback.baseElapsed = state.playback.elapsed;
  state.running = false;
  arena.setRobotPose(state.robot, arena.robotLift.position.y, {});
  updateStatus();
  updateControls();
}

function togglePlayback() {
  if (state.running) {
    pauseExecution();
  } else {
    const commit = commitQueueInputs();
    if (!commit.ok) return;
    beginExecution();
  }
}

function removeStep(index) {
  if (isLocked()) return;
  if (index < 0 || index >= state.queue.length) return;
  state.queue.splice(index, 1);
  handleQueueChanged();
  showToast(`Step ${index + 1} removed.`, 'info', 2200);
}

function addStep(event) {
  event.preventDefault();
  if (isLocked()) return;
  if (state.queue.length >= MAX_QUEUE_LENGTH) {
    showToast(`Queue cannot contain more than ${MAX_QUEUE_LENGTH} steps.`, 'error');
    return;
  }

  storeComposerValues();
  const values = state.composerValues[state.selectedType];
  const raw = { type: state.selectedType, ...values };
  const result = validateStep(raw, state.queue.length);
  if (!result.ok) {
    showToast(result.error, 'error');
    elements.addFields.querySelectorAll('input').forEach((input) => {
      const value = Number(input.value);
      input.classList.toggle('invalid', !Number.isFinite(value));
    });
    return;
  }

  state.queue.push(result.step);
  handleQueueChanged();
  showToast(`${TYPE_LABELS[result.step.type]} step added at index ${state.queue.length - 1}.`, 'success', 2400);
}

function commitQueueInputs() {
  const inputs = Array.from(elements.queueList.querySelectorAll('input[data-step]'));
  const updates = [];

  for (const input of inputs) {
    const index = Number(input.dataset.step);
    const field = input.dataset.field;
    const value = Number(input.value);
    if (!input.value.trim() || !Number.isFinite(value)) {
      input.classList.add('invalid');
      showToast(`Step ${index + 1} (index ${index}) needs a finite number.`, 'error');
      return { ok: false, changed: false };
    }

    const raw = { ...state.queue[index], [field]: value };
    const result = validateStep(raw, index);
    if (!result.ok) {
      input.classList.add('invalid');
      showToast(result.error, 'error');
      return { ok: false, changed: false };
    }
    updates.push({ index, step: result.step });
  }

  let changed = false;
  for (const update of updates) {
    if (JSON.stringify(update.step) !== JSON.stringify(state.queue[update.index])) {
      state.queue[update.index] = update.step;
      changed = true;
    }
  }

  if (changed) handleQueueChanged();
  return { ok: true, changed };
}

function snapshotForSave() {
  return {
    version: 1,
    queue: state.queue.map(toSnapshotStep),
    robot: {
      x: state.startPose.x,
      z: state.startPose.z,
      heading: normalizeHeading(state.startPose.heading)
    }
  };
}

function saveProgram() {
  if (isLocked()) return;
  const commit = commitQueueInputs();
  if (!commit.ok) return;

  const snapshot = snapshotForSave();
  const result = validateSnapshot(snapshot);
  if (!result.ok) {
    showToast(`Cannot save: ${result.error}`, 'error');
    return;
  }

  const json = JSON.stringify(result.snapshot, null, 2);
  let storageMessage = 'Saved to browser storage and downloaded JSON.';
  try {
    window.localStorage.setItem(STORAGE_KEY, json);
  } catch {
    storageMessage = 'Downloaded JSON. Browser storage is unavailable.';
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'robot-queue-studio.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(storageMessage, 'success', 3600);
}

function applySnapshot(snapshot) {
  state.queue = snapshot.queue.map((step) => ({ ...step }));
  state.startPose = { ...snapshot.robot };
  state.robot = { ...snapshot.robot };
  state.running = false;
  state.playback = null;
  state.completedSteps = 0;
  state.nextStepIndex = 0;
  state.errorStep = null;
  state.progress = 0;
  setRobotPose(state.startPose, 0, {});
  renderQueue();
  refreshScenePath();
  updateStatus();
  updateProgress();
  updateControls();
}

async function loadSample() {
  if (isLocked()) return;
  let data = SAMPLE_SNAPSHOT;
  let fromFixture = false;

  try {
    const response = await fetch('./fixtures/iq-sample.json', { cache: 'no-store' });
    if (response.ok) {
      data = await response.json();
      fromFixture = true;
    }
  } catch {
    fromFixture = false;
  }

  const result = validateSnapshot(data);
  if (!result.ok) {
    showToast(`Sample rejected: ${result.error}`, 'error', 5200);
    return;
  }

  applySnapshot(result.snapshot);
  showToast(
    fromFixture
      ? 'Sample loaded from fixtures/iq-sample.json.'
      : 'Sample loaded from the embedded fixture copy.',
    'success',
    3000
  );
}

async function loadJsonFile(file) {
  if (!file || isLocked()) return;

  let text;
  try {
    text = await file.text();
  } catch {
    showToast('Could not read the selected JSON file.', 'error');
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    showToast(`Invalid JSON: ${error.message}`, 'error', 5200);
    return;
  }

  const result = validateSnapshot(parsed);
  if (!result.ok) {
    showToast(`Snapshot rejected: ${result.error}`, 'error', 5200);
    return;
  }

  applySnapshot(result.snapshot);
  showToast('JSON snapshot loaded.', 'success');
}

function handleQueueInput(event) {
  const input = event.target.closest('input[data-step]');
  if (!input) return;
  const index = Number(input.dataset.step);
  const field = input.dataset.field;
  const value = Number(input.value);
  const raw = { ...state.queue[index], [field]: value };
  const result = validateStep(raw, index);
  input.classList.toggle('invalid', !result.ok);
}

function handleQueueChange(event) {
  const input = event.target.closest('input[data-step]');
  if (!input) return;
  commitQueueInputs();
}

function handleQueueKeydown(event) {
  if (event.key !== 'Enter') return;
  const input = event.target.closest('input[data-step]');
  if (!input) return;
  event.preventDefault();
  input.blur();
}

function handleQueueClick(event) {
  const remove = event.target.closest('[data-remove]');
  if (!remove) return;
  removeStep(Number(remove.dataset.remove));
}

function handleTypeSwitch(event) {
  const button = event.target.closest('button[data-type]');
  if (!button || isLocked()) return;
  storeComposerValues();
  state.selectedType = button.dataset.type;
  renderComposer();
}

function isEditableTarget(target) {
  return Boolean(
    target &&
    (target.closest('input, textarea, select, button, [contenteditable="true"]'))
  );
}

function handleKeydown(event) {
  if (event.code !== 'Space' || event.repeat || isEditableTarget(event.target)) return;
  event.preventDefault();
  togglePlayback();
}

function handleVisibilityChange() {
  if (document.hidden && state.running) pauseExecution();
}

function tick(now) {
  if (!Number.isFinite(now)) {
    requestAnimationFrame(tick);
    return;
  }
  if (state.running && state.playback) {
    state.playback.elapsed = state.playback.baseElapsed + (now - state.playback.startedAt) / 1000;
    const progress = Math.min(1, state.playback.elapsed / state.playback.duration);
    updatePlaybackPose(progress);
    updateProgress();

    if (progress >= 1) {
      completeCurrentStep();
    }
  }

  requestAnimationFrame(tick);
}

elements.playBtn.addEventListener('click', togglePlayback);
elements.resetBtn.addEventListener('click', () => resetExecution());
elements.loadSampleBtn.addEventListener('click', loadSample);
elements.saveBtn.addEventListener('click', saveProgram);
elements.loadJsonBtn.addEventListener('click', () => {
  if (!isLocked()) elements.fileInput.click();
});
elements.fileInput.addEventListener('change', () => {
  const file = elements.fileInput.files?.[0];
  elements.fileInput.value = '';
  loadJsonFile(file);
});
elements.queueList.addEventListener('input', handleQueueInput);
elements.queueList.addEventListener('change', handleQueueChange);
elements.queueList.addEventListener('keydown', handleQueueKeydown);
elements.queueList.addEventListener('click', handleQueueClick);
elements.typeSwitch.addEventListener('click', handleTypeSwitch);
elements.addForm.addEventListener('submit', addStep);
window.addEventListener('keydown', handleKeydown);
document.addEventListener('visibilitychange', handleVisibilityChange);

setRobotPose(state.startPose, 0, {});
renderQueue();
renderComposer();
refreshScenePath();
updateStatus();
updateProgress();
updateControls();
requestAnimationFrame(tick);
