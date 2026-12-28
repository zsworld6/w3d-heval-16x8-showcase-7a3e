import {
  ARENA_HALF,
  DEFAULT_SNAPSHOT,
  LIMITS,
  MAX_QUEUE_LENGTH,
  POSITION_LIMIT,
  STORAGE_KEY,
  SnapshotValidationError,
  cleanNumber,
  cleanPose,
  clonePose,
  cloneQueue,
  computePreview,
  describeInstruction,
  interpolateStep,
  makeSnapshot,
  normalizeHeading,
  parseSnapshotText,
  planStep,
  validateInstruction,
  validateSnapshot,
} from './queue-engine.js';
import { createStudioScene } from './studio-scene.js';

const $ = (id) => document.getElementById(id);

const elements = {
  sceneContainer: $('scene-container'),
  canvas: $('arena-canvas'),
  webglWarning: $('webgl-warning'),
  runBadge: $('run-badge'),
  runBadgeText: $('run-badge-text'),
  poseHud: $('robot-pose'),
  poseX: $('pose-x'),
  poseZ: $('pose-z'),
  poseHeading: $('pose-heading'),
  speedButton: $('speed-button'),
  topViewButton: $('top-view-button'),
  cameraResetButton: $('camera-reset-button'),
  playButton: $('play-button'),
  stopButton: $('stop-button'),
  resetButton: $('reset-button'),
  loadSampleButton: $('load-sample-button'),
  saveButton: $('save-button'),
  loadJsonButton: $('load-json-button'),
  statusBanner: $('status-banner'),
  statusText: $('status-text'),
  errorBanner: $('error-banner'),
  errorText: $('error-text'),
  queueCountBadge: $('queue-count-badge'),
  appendForm: $('append-form'),
  instructionType: $('instruction-type'),
  instructionValue: $('instruction-value'),
  instructionValueLabel: $('instruction-value-label'),
  instructionUnit: $('instruction-unit'),
  composerHint: $('composer-hint'),
  queueList: $('queue-list'),
  queueEmpty: $('queue-empty'),
  clearQueueButton: $('clear-queue-button'),
  fileInput: $('json-file-input'),
  importModal: $('import-modal'),
  closeImportButton: $('close-import-button'),
  cancelImportButton: $('cancel-import-button'),
  chooseFileButton: $('choose-file-button'),
  fileDropzone: $('file-dropzone'),
  importText: $('import-json-text'),
  importError: $('import-error'),
  importJsonButton: $('import-json-button'),
  useCurrentJsonButton: $('use-current-json'),
  restoreLocalButton: $('restore-local-button'),
};

const defaultValidated = validateSnapshot(DEFAULT_SNAPSHOT);
if (!defaultValidated.ok) throw new SnapshotValidationError(defaultValidated.reason);

const state = {
  queue: cloneQueue(defaultValidated.value.queue),
  robot: clonePose(defaultValidated.value.robot),
  playing: false,
  activeIndex: null,
  completedSteps: 0,
  failedIndex: null,
  error: null,
  status: `Ready · ${defaultValidated.value.queue.length} steps queued`,
  speed: 1,
};

let studio;
try {
  studio = createStudioScene(elements.sceneContainer, elements.canvas);
} catch (error) {
  console.error('Scene initialization failed:', error);
  studio = {
    isFallback: true,
    scene: null,
    robot: { robotRoot: { position: { x: 0, y: 0, z: 0 } }, hopGroup: { position: { y: 0 } } },
    updateRobot() {},
    updatePreview() {},
    render() {},
    resize() {},
    resetCamera() {},
    setTopView() {},
    isTopView: false,
  };
}

if (studio.isFallback) elements.webglWarning.hidden = false;

let activeStep = null;
let wheelAngleTotal = 0;
let currentPreview = [];
let sampleRequestToken = 0;
let lastFocusedBeforeModal = null;
let lastImportError = '';

function formatPoseNumber(value) {
  const clean = cleanNumber(value, 2);
  return clean.toFixed(2);
}

function formatHeading(value) {
  const normalized = normalizeHeading(value);
  return `${Number.isInteger(normalized) ? normalized.toFixed(0) : normalized.toFixed(1)}°`;
}

function updateTelemetry(height = 0) {
  const { x, z, heading } = state.robot;
  elements.poseX.textContent = formatPoseNumber(x);
  elements.poseZ.textContent = formatPoseNumber(z);
  elements.poseHeading.textContent = formatHeading(heading);
  elements.poseHud.dataset.x = String(cleanNumber(x));
  elements.poseHud.dataset.z = String(cleanNumber(z));
  elements.poseHud.dataset.heading = String(normalizeHeading(heading));
  elements.poseHud.dataset.height = String(cleanNumber(height));
  elements.sceneContainer.dataset.pose = `${cleanNumber(x)},${cleanNumber(z)},${normalizeHeading(heading)}`;
}

function syncRobotVisual(height = 0, pitch = 0, wheelAngle = wheelAngleTotal) {
  studio.updateRobot(state.robot, height, pitch, wheelAngle);
  updateTelemetry(height);
}

function setStatus(message, mode = 'idle') {
  state.status = message;
  elements.statusText.textContent = message;
  elements.statusBanner.classList.toggle('is-busy', mode === 'running');
  elements.statusBanner.classList.toggle('is-complete', mode === 'complete');
}

function setRunBadge(kind, label) {
  elements.runBadge.classList.remove('is-running', 'is-error', 'is-complete');
  if (kind) elements.runBadge.classList.add(`is-${kind}`);
  elements.runBadgeText.textContent = label;
}

function showImportError(message) {
  lastImportError = message || '';
  elements.importError.textContent = lastImportError;
  elements.importError.hidden = !lastImportError;
}

function showError(message, { inModal = false } = {}) {
  const modalOpen = !elements.importModal.hidden;
  state.error = message;
  elements.errorText.textContent = message;
  elements.errorBanner.hidden = modalOpen;
  elements.sceneContainer.dataset.error = message;
  if (modalOpen || inModal) {
    showImportError(message);
  } else {
    showImportError('');
  }
  if (!state.playing) setRunBadge('error', state.failedIndex !== null ? 'STEP ERROR' : 'CHECK INPUT');
}

function clearError() {
  state.error = null;
  elements.errorText.textContent = '';
  elements.errorBanner.hidden = true;
  elements.sceneContainer.dataset.error = '';
}

function updateExecutionUI() {
  elements.playButton.disabled = state.playing;
  elements.stopButton.disabled = !state.playing;
  elements.playButton.setAttribute('aria-busy', String(state.playing));
  elements.sceneContainer.dataset.playing = String(state.playing);
  elements.sceneContainer.dataset.activeStep = state.activeIndex === null ? '' : String(state.activeIndex);
  document.body.dataset.playing = String(state.playing);

  const rows = elements.queueList.querySelectorAll('.queue-item');
  rows.forEach((row) => {
    const index = Number(row.dataset.index);
    row.classList.toggle('is-active', state.playing && state.activeIndex === index);
    row.classList.toggle('is-complete', !state.playing && index < state.completedSteps);
    row.classList.toggle('is-error', state.failedIndex === index);
  });

  if (state.failedIndex !== null) {
    setRunBadge('error', `STEP ${state.failedIndex} ERROR`);
  } else if (state.playing && state.activeIndex !== null) {
    setRunBadge('running', `RUNNING · ${state.activeIndex + 1}/${state.queue.length}`);
  } else if (state.queue.length > 0 && state.completedSteps >= state.queue.length) {
    setRunBadge('complete', 'COMPLETE');
  } else {
    setRunBadge('', 'READY');
  }
}

function updatePreviewFromPose() {
  currentPreview = computePreview(state.queue, state.robot);
  studio.updatePreview(currentPreview);
  const rows = elements.queueList.querySelectorAll('.queue-item');
  rows.forEach((row) => {
    const index = Number(row.dataset.index);
    const entry = currentPreview[index];
    const outOfBounds = Boolean(entry && !entry.inBounds);
    row.classList.toggle('is-out-of-bounds', outOfBounds);
    row.dataset.inBounds = String(!outOfBounds);
    if (outOfBounds) {
      row.title = 'This step would exit arena bounds when reached by Play.';
    } else {
      row.removeAttribute('title');
    }
  });
}

function createOption(value, label, selectedValue) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  option.selected = value === selectedValue;
  return option;
}

function renderQueue() {
  const fragment = document.createDocumentFragment();
  const labels = { move: 'Move', turn: 'Turn', jump: 'Jump' };

  state.queue.forEach((instruction, index) => {
    const spec = LIMITS[instruction.type];
    const row = document.createElement('li');
    row.className = 'queue-item';
    row.dataset.index = String(index);
    row.dataset.type = instruction.type;

    const indexBadge = document.createElement('span');
    indexBadge.className = 'step-index';
    indexBadge.textContent = String(index);
    indexBadge.title = `Queue index ${index} (row ${index + 1})`;

    const typeSelect = document.createElement('select');
    typeSelect.className = 'step-select';
    typeSelect.dataset.action = 'change-type';
    typeSelect.setAttribute('aria-label', `Type for queue index ${index}`);
    for (const type of ['move', 'turn', 'jump']) {
      typeSelect.append(createOption(type, labels[type], instruction.type));
    }

    const inputWrap = document.createElement('div');
    inputWrap.className = 'step-input-wrap';
    const valueInput = document.createElement('input');
    valueInput.className = 'step-input';
    valueInput.type = 'number';
    valueInput.inputMode = 'decimal';
    valueInput.min = String(spec.min);
    valueInput.max = String(spec.max);
    valueInput.step = String(spec.step);
    valueInput.value = String(instruction[spec.field]);
    valueInput.dataset.field = spec.field;
    valueInput.setAttribute('aria-label', `${spec.label} for queue index ${index}`);

    const unit = document.createElement('span');
    unit.className = 'input-unit';
    unit.textContent = spec.unit;
    inputWrap.append(valueInput, unit);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'remove-step';
    removeButton.dataset.action = 'remove';
    removeButton.dataset.index = String(index);
    removeButton.setAttribute('aria-label', 'Remove');
    removeButton.title = `Remove step at index ${index} (${instruction.type})`;
    removeButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M9.5 7V4.8h5V7M8 9.5v8m4-8v8m4-8v8M7 7l.7 12h8.6L17 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    row.append(indexBadge, typeSelect, inputWrap, removeButton);
    fragment.append(row);
  });

  elements.queueList.replaceChildren(fragment);
  const count = state.queue.length;
  elements.queueCountBadge.textContent = `${count} ${count === 1 ? 'step' : 'steps'}`;
  elements.queueList.dataset.count = String(count);
  elements.queueEmpty.hidden = count !== 0;
  elements.clearQueueButton.disabled = count === 0 || state.playing;
  elements.sceneContainer.dataset.queueLength = String(count);
  updateExecutionUI();
}

function resetExecutionMarkers() {
  state.completedSteps = 0;
  state.failedIndex = null;
  state.activeIndex = null;
}

function invalidatePendingSampleLoads() {
  sampleRequestToken += 1;
  elements.loadSampleButton.setAttribute('aria-busy', 'false');
  elements.loadSampleButton.disabled = false;
}

function cancelPlaybackToLastValidPose() {
  if (activeStep) {
    state.robot = clonePose(activeStep.startPose);
  }
  if (activeStep) wheelAngleTotal = activeStep.wheelStart;
  activeStep = null;
  state.playing = false;
  state.activeIndex = null;
  syncRobotVisual(0, 0, wheelAngleTotal);
  updateExecutionUI();
}

function getActiveProgress(now) {
  if (!activeStep) return 0;
  const elapsed = activeStep.baseProgress * activeStep.durationMs + (now - activeStep.startedAt) * state.speed;
  return Math.max(0, Math.min(1, elapsed / activeStep.durationMs));
}

function stepBoundsErrorMessage(index, instruction, plan) {
  const itemNumber = index + 1;
  if (!plan.ok || plan.kind === 'instruction') {
    return `Step ${index} (index ${index}, step ${itemNumber} of ${state.queue.length}) rejected at step start: ${plan.reason}. Robot stopped at the last valid pose.`;
  }
  return `Step ${index} (${describeInstruction(instruction)}) rejected at step start: would exit arena bounds (zero-based index ${index}, step ${itemNumber} of ${state.queue.length}; safe x, z range ±${POSITION_LIMIT}). Robot stopped at the last valid pose.`;
}

function rejectStepAtStart(index, plan) {
  state.robot = cleanPose(state.robot);
  state.playing = false;
  state.activeIndex = null;
  state.failedIndex = index;
  activeStep = null;
  syncRobotVisual(0, 0, wheelAngleTotal);
  const message = stepBoundsErrorMessage(index, state.queue[index], plan);
  showError(message);
  setStatus(`Stopped before step ${index} · last valid pose preserved`, 'error');
  updateExecutionUI();
  updatePreviewFromPose();
  return false;
}

function beginStep(index, now) {
  const instruction = state.queue[index];
  const plan = planStep(state.robot, instruction);
  if (!plan.ok || !plan.inBounds) {
    return rejectStepAtStart(index, plan);
  }

  state.activeIndex = index;
  state.failedIndex = null;
  activeStep = {
    index,
    instruction: plan.instruction,
    startPose: clonePose(state.robot),
    plan,
    durationMs: plan.durationSeconds * 1000,
    startedAt: now,
    baseProgress: 0,
    wheelStart: wheelAngleTotal,
  };
  updateExecutionUI();
  return true;
}

function finishPlayback(now) {
  const total = state.queue.length;
  state.playing = false;
  state.activeIndex = null;
  state.failedIndex = null;
  state.completedSteps = total;
  activeStep = null;
  syncRobotVisual(0, 0, wheelAngleTotal);
  clearError();
  setStatus(`Complete · ${total}/${total} steps executed`, 'complete');
  updateExecutionUI();
  updatePreviewFromPose();
  void now;
}

function startPlayback() {
  if (state.playing) return false;
  if (state.queue.length === 0) {
    clearError();
    setStatus('Queue is empty — append a step before pressing Play', 'idle');
    setRunBadge('', 'EMPTY QUEUE');
    return false;
  }

  clearError();
  resetExecutionMarkers();
  state.robot = cleanPose(state.robot);
  state.playing = true;
  activeStep = null;
  syncRobotVisual(0, 0, wheelAngleTotal);
  setStatus(`Running ${state.queue.length} ${state.queue.length === 1 ? 'step' : 'steps'} · bounds checked at each step start`, 'running');

  const started = beginStep(0, performance.now());
  updateExecutionUI();
  return started;
}

function stopPlayback() {
  if (!state.playing) return false;
  cancelPlaybackToLastValidPose();
  state.completedSteps = 0;
  state.failedIndex = null;
  clearError();
  setStatus('Stopped · restored to the last completed step pose', 'idle');
  updateExecutionUI();
  updatePreviewFromPose();
  return true;
}

function resetStudio() {
  invalidatePendingSampleLoads();
  activeStep = null;
  state.playing = false;
  state.robot = { x: 0, z: 0, heading: 0 };
  wheelAngleTotal = 0;
  resetExecutionMarkers();
  clearError();
  showImportError('');
  syncRobotVisual(0, 0, 0);
  updatePreviewFromPose();
  setStatus('Reset to origin (0, 0, 0°) · queue preserved', 'idle');
  updateExecutionUI();
  return true;
}

function applyValidatedSnapshot(snapshot, label) {
  const checked = validateSnapshot(snapshot);
  if (!checked.ok) return false;

  invalidatePendingSampleLoads();
  activeStep = null;
  state.playing = false;
  state.queue = cloneQueue(checked.value.queue);
  state.robot = clonePose(checked.value.robot);
  wheelAngleTotal = 0;
  resetExecutionMarkers();
  clearError();
  showImportError('');
  if (!elements.importModal.hidden) closeImportModal({ restoreFocus: true });

  syncRobotVisual(0, 0, 0);
  renderQueue();
  updatePreviewFromPose();
  const count = state.queue.length;
  setStatus(`${label} · ${count} ${count === 1 ? 'step' : 'steps'} loaded`, 'idle');
  updateExecutionUI();
  return true;
}

function handleSnapshotResult(result, label) {
  if (!result.ok) {
    const message = `${label} rejected: ${result.reason}. Current program, pose, and playback were left unchanged.`;
    const modalWasOpen = !elements.importModal.hidden;
    if (modalWasOpen) closeImportModal({ restoreFocus: false });
    showError(message);
    setStatus('Snapshot rejected · state unchanged', 'idle');
    if (modalWasOpen) elements.loadJsonButton.focus({ preventScroll: true });
    return false;
  }
  return applyValidatedSnapshot(result.value, label);
}

async function loadSampleFromFixture() {
  const token = ++sampleRequestToken;
  elements.loadSampleButton.setAttribute('aria-busy', 'true');
  elements.loadSampleButton.disabled = true;
  setStatus('Loading ./fixtures/iq-sample.json…', 'running');

  try {
    const response = await fetch('./fixtures/iq-sample.json');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    const text = await response.text();
    if (token !== sampleRequestToken) return false;
    return handleSnapshotResult(parseSnapshotText(text), 'Load Sample');
  } catch (error) {
    if (token !== sampleRequestToken) return false;
    const message = `Load Sample rejected: could not read ./fixtures/iq-sample.json (${error.message}). Current program and pose were left unchanged.`;
    showError(message);
    setStatus('Sample load failed · state unchanged', 'idle');
    return false;
  } finally {
    if (token === sampleRequestToken) {
      elements.loadSampleButton.setAttribute('aria-busy', 'false');
      elements.loadSampleButton.disabled = false;
    }
  }
}

function saveSnapshot() {
  const snapshot = makeSnapshot(state.queue, state.robot);
  const serialized = JSON.stringify(snapshot, null, 2);
  let savedLocally = false;
  let storageError = null;

  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
    savedLocally = true;
  } catch (error) {
    storageError = error;
  }

  const blob = new Blob([serialized], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'robot-queue-snapshot.json';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

  updateRestoreButton();
  if (savedLocally) {
    clearError();
    setStatus(`Saved to localStorage and downloaded JSON · ${state.queue.length} steps`, 'complete');
    return true;
  }

  showError(`Save warning: localStorage write failed (${storageError?.message || 'storage unavailable'}), but the JSON download was triggered.`);
  return false;
}

function updateRestoreButton() {
  let hasSaved = false;
  try {
    hasSaved = window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    hasSaved = false;
  }
  elements.restoreLocalButton.disabled = !hasSaved;
  elements.restoreLocalButton.textContent = hasSaved ? 'Restore last local save' : 'No local save yet';
}

function openImportModal({ focusEditor = true } = {}) {
  lastFocusedBeforeModal = document.activeElement;
  elements.importModal.hidden = false;
  document.body.classList.add('modal-open');
  showImportError('');
  elements.errorBanner.hidden = true;
  updateRestoreButton();
  if (focusEditor) elements.importText.focus({ preventScroll: true });
}

function closeImportModal({ restoreFocus = true } = {}) {
  if (elements.importModal.hidden) return;
  elements.importModal.hidden = true;
  document.body.classList.remove('modal-open');
  elements.fileDropzone.classList.remove('is-dragover');
  elements.errorBanner.hidden = !state.error;
  if (restoreFocus) {
    const target = lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)
      ? lastFocusedBeforeModal
      : elements.loadJsonButton;
    target.focus({ preventScroll: true });
  }
}

async function handleJsonFile(file, { fromModal = false } = {}) {
  if (!file) return false;
  try {
    const text = await file.text();
    return handleSnapshotResult(parseSnapshotText(text), `Snapshot ${file.name}`);
  } catch (error) {
    const message = `Snapshot ${file.name} rejected: could not read file (${error.message}). Current state was left unchanged.`;
    const modalWasOpen = !elements.importModal.hidden;
    if (modalWasOpen) closeImportModal({ restoreFocus: false });
    showError(message);
    setStatus('Snapshot rejected · state unchanged', 'idle');
    if (modalWasOpen || fromModal) elements.loadJsonButton.focus({ preventScroll: true });
    return false;
  } finally {
    elements.fileInput.value = '';
  }
}

function updateComposerForType(type, resetValue = true) {
  const safeType = Object.hasOwn(LIMITS, type) ? type : 'move';
  const spec = LIMITS[safeType];
  elements.instructionValueLabel.textContent = spec.label;
  elements.instructionUnit.textContent = spec.unit;
  elements.instructionValue.min = String(spec.min);
  elements.instructionValue.max = String(spec.max);
  elements.instructionValue.step = String(spec.step);
  elements.instructionValue.removeAttribute('aria-invalid');
  if (resetValue) elements.instructionValue.value = String(spec.defaultValue);

  if (safeType === 'turn') {
    elements.composerHint.textContent = 'Turn −360° to 360°. Positive turns right from 0° (+Z) toward +X.';
  } else if (safeType === 'jump') {
    elements.composerHint.textContent = 'Jump 0.5–50 m in a parabolic arc along the current heading.';
  } else {
    elements.composerHint.textContent = 'Move 0.5–50 m forward along the robot nose.';
  }
}

function appendInstruction(input) {
  if (state.queue.length >= MAX_QUEUE_LENGTH) {
    showError(`Cannot append step: queue maximum is ${MAX_QUEUE_LENGTH} instructions.`);
    return false;
  }

  const checked = validateInstruction(input, 'New instruction');
  if (!checked.ok) {
    elements.instructionValue.setAttribute('aria-invalid', 'true');
    showError(`Cannot append step: ${checked.reason}. The queue was not changed.`);
    return false;
  }

  if (state.playing) cancelPlaybackToLastValidPose();
  const index = state.queue.length;
  state.queue.push({ ...checked.value });
  resetExecutionMarkers();
  clearError();
  elements.instructionValue.removeAttribute('aria-invalid');
  renderQueue();
  updatePreviewFromPose();
  setStatus(`Appended ${describeInstruction(checked.value)} at index ${index} · queue length ${state.queue.length}`, 'idle');
  return true;
}

function removeQueueItem(index) {
  if (!Number.isInteger(index) || index < 0 || index >= state.queue.length) return false;
  const removed = state.queue[index];
  if (state.playing) cancelPlaybackToLastValidPose();
  state.queue.splice(index, 1);
  resetExecutionMarkers();
  clearError();
  renderQueue();
  updatePreviewFromPose();
  setStatus(`Removed ${removed.type} at index ${index} · ${state.queue.length} ${state.queue.length === 1 ? 'step' : 'steps'} remaining`, 'idle');
  return true;
}

function clearQueue() {
  if (state.playing) cancelPlaybackToLastValidPose();
  state.queue = [];
  resetExecutionMarkers();
  clearError();
  renderQueue();
  updatePreviewFromPose();
  setStatus('Queue cleared · robot pose unchanged', 'idle');
  return true;
}

function restoreLocalSnapshot() {
  let text = null;
  try {
    text = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    const message = `Local save unavailable: ${error.message}`;
    showError(message, { inModal: true });
    return false;
  }
  if (text === null) {
    showImportError('No snapshot has been saved to localStorage yet.');
    return false;
  }
  return handleSnapshotResult(parseSnapshotText(text), 'Local save');
}

elements.appendForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const type = elements.instructionType.value;
  const rawValue = elements.instructionValue.value.trim();
  const spec = LIMITS[type] || LIMITS.move;
  const candidate = {
    type,
    [spec.field]: rawValue === '' ? Number.NaN : Number(rawValue),
  };
  appendInstruction(candidate);
});

elements.instructionType.addEventListener('change', () => {
  updateComposerForType(elements.instructionType.value, true);
  clearError();
});

elements.instructionValue.addEventListener('input', () => {
  elements.instructionValue.removeAttribute('aria-invalid');
});

elements.queueList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action="remove"]');
  if (!button) return;
  removeQueueItem(Number(button.dataset.index));
});

elements.queueList.addEventListener('change', (event) => {
  const target = event.target;
  const row = target.closest('.queue-item');
  if (!row) return;
  const index = Number(row.dataset.index);
  const current = state.queue[index];
  if (!current) return;

  if (target.matches('select[data-action="change-type"]')) {
    const nextType = target.value;
    if (!Object.hasOwn(LIMITS, nextType) || nextType === current.type) return;
    if (state.playing) cancelPlaybackToLastValidPose();
    const spec = LIMITS[nextType];
    state.queue[index] = { type: nextType, [spec.field]: spec.defaultValue };
    resetExecutionMarkers();
    clearError();
    renderQueue();
    updatePreviewFromPose();
    setStatus(`Changed queue index ${index} to ${describeInstruction(state.queue[index])}`, 'idle');
    return;
  }

  if (target.matches('input.step-input')) {
    const raw = target.value.trim();
    const value = raw === '' ? Number.NaN : Number(raw);
    const checked = validateInstruction({ type: current.type, [target.dataset.field]: value }, `queue[${index}]`);
    if (!checked.ok) {
      target.value = String(current[target.dataset.field]);
      target.removeAttribute('aria-invalid');
      showError(`Edit rejected for queue index ${index}: ${checked.reason}. The previous value was kept.`);
      return;
    }
    if (state.playing) cancelPlaybackToLastValidPose();
    state.queue[index] = { ...checked.value };
    resetExecutionMarkers();
    clearError();
    renderQueue();
    updatePreviewFromPose();
    setStatus(`Updated index ${index} · ${describeInstruction(state.queue[index])}`, 'idle');
  }
});

elements.queueList.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target.matches('input.step-input')) {
    event.preventDefault();
    event.target.blur();
  }
});

elements.clearQueueButton.addEventListener('click', clearQueue);
elements.playButton.addEventListener('click', startPlayback);
elements.stopButton.addEventListener('click', stopPlayback);
elements.resetButton.addEventListener('click', resetStudio);
elements.loadSampleButton.addEventListener('click', () => {
  void loadSampleFromFixture();
});
elements.saveButton.addEventListener('click', saveSnapshot);

elements.loadJsonButton.addEventListener('click', () => {
  openImportModal({ focusEditor: true });
  elements.fileInput.click();
});

elements.closeImportButton.addEventListener('click', () => closeImportModal());
elements.cancelImportButton.addEventListener('click', () => closeImportModal());
elements.chooseFileButton.addEventListener('click', () => elements.fileInput.click());

elements.fileInput.addEventListener('change', () => {
  const file = elements.fileInput.files && elements.fileInput.files[0];
  if (file) void handleJsonFile(file, { fromModal: !elements.importModal.hidden });
});

elements.importJsonButton.addEventListener('click', () => {
  handleSnapshotResult(parseSnapshotText(elements.importText.value), 'Pasted JSON');
});

elements.useCurrentJsonButton.addEventListener('click', () => {
  elements.importText.value = JSON.stringify(makeSnapshot(state.queue, state.robot), null, 2);
  showImportError('');
  elements.importText.focus();
});

elements.restoreLocalButton.addEventListener('click', restoreLocalSnapshot);

elements.importModal.addEventListener('click', (event) => {
  if (event.target === elements.importModal) closeImportModal();
});

for (const eventName of ['dragenter', 'dragover']) {
  elements.fileDropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    event.stopPropagation();
    elements.fileDropzone.classList.add('is-dragover');
  });
}

for (const eventName of ['dragleave', 'drop']) {
  elements.fileDropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    event.stopPropagation();
    elements.fileDropzone.classList.remove('is-dragover');
  });
}

elements.fileDropzone.addEventListener('drop', (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (file) void handleJsonFile(file, { fromModal: true });
});

document.addEventListener('keydown', (event) => {
  if (elements.importModal.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeImportModal();
    return;
  }
  if (event.key !== 'Tab') return;

  const focusable = Array.from(
    elements.importModal.querySelectorAll('button:not(:disabled), textarea, input:not([disabled])'),
  ).filter((element) => element.offsetParent !== null);
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

const speeds = [1, 2, 4];
elements.speedButton.addEventListener('click', () => {
  const now = performance.now();
  if (activeStep) {
    activeStep.baseProgress = getActiveProgress(now);
    activeStep.startedAt = now;
  }
  const nextIndex = (speeds.indexOf(state.speed) + 1) % speeds.length;
  state.speed = speeds[nextIndex];
  elements.speedButton.textContent = `${state.speed}×`;
  elements.speedButton.setAttribute('aria-label', `Playback speed ${state.speed}x`);
});

elements.topViewButton.addEventListener('click', () => {
  const next = !studio.isTopView;
  studio.setTopView(next);
  elements.topViewButton.setAttribute('aria-pressed', String(next));
  elements.topViewButton.textContent = next ? 'Isometric' : 'Top view';
});

elements.cameraResetButton.addEventListener('click', () => {
  studio.resetCamera();
  elements.topViewButton.setAttribute('aria-pressed', 'false');
  elements.topViewButton.textContent = 'Top view';
});

function animationFrame(now) {
  if (state.playing && activeStep) {
    const progress = getActiveProgress(now);
    const frame = interpolateStep(activeStep.startPose, activeStep.plan, progress);
    state.robot = {
      x: frame.pose.x,
      z: frame.pose.z,
      heading: frame.pose.heading,
    };
    const currentWheelAngle = activeStep.wheelStart + frame.travel * 3.4;
    syncRobotVisual(frame.height, frame.pitch, currentWheelAngle);

    if (progress >= 1) {
      state.robot = clonePose(activeStep.plan.endPose);
      wheelAngleTotal = activeStep.wheelStart + (activeStep.instruction.distance || 0) * 3.4;
      state.completedSteps = activeStep.index + 1;
      syncRobotVisual(0, 0, wheelAngleTotal);
      activeStep = null;

      const nextIndex = state.completedSteps;
      if (nextIndex < state.queue.length) {
        beginStep(nextIndex, now);
      } else {
        finishPlayback(now);
      }
    }
  }

  studio.render(now / 1000);
  window.requestAnimationFrame(animationFrame);
}

renderQueue();
updateComposerForType('move', false);
syncRobotVisual(0, 0, 0);
updatePreviewFromPose();
updateRestoreButton();
updateExecutionUI();
window.requestAnimationFrame(animationFrame);

const publicApi = {
  storageKey: STORAGE_KEY,
  bounds: {
    arenaHalfSize: ARENA_HALF,
    positionLimit: POSITION_LIMIT,
    min: -POSITION_LIMIT,
    max: POSITION_LIMIT,
  },
  limits: LIMITS,
  scene: studio.scene || null,
  camera: studio.camera || null,
  controls: studio.controls || null,
  renderer: studio.renderer || null,
  robotObject: studio.robot.robotRoot,
  getState() {
    return {
      queue: cloneQueue(state.queue),
      robot: clonePose(state.robot),
      playing: state.playing,
      activeIndex: state.activeIndex,
      currentStep: state.activeIndex,
      completedSteps: state.completedSteps,
      failedIndex: state.failedIndex,
      error: state.error,
      status: state.status,
      speed: state.speed,
    };
  },
  getSnapshot() {
    return makeSnapshot(state.queue, state.robot);
  },
  getRobotPosition() {
    const hopGroup = studio.robot.hopGroup;
    return {
      x: state.robot.x,
      y: hopGroup ? hopGroup.position.y : 0,
      z: state.robot.z,
      heading: state.robot.heading,
    };
  },
  play: startPlayback,
  stop: stopPlayback,
  reset: resetStudio,
  loadSample: loadSampleFromFixture,
  loadSnapshot(input) {
    const result = typeof input === 'string' ? parseSnapshotText(input) : validateSnapshot(input);
    return handleSnapshotResult(result, 'Snapshot');
  },
  appendInstruction(input) {
    return appendInstruction(input);
  },
  removeInstruction(index) {
    return removeQueueItem(index);
  },
};

window.robotQueueStudio = publicApi;
window.__robotQueueStudio = publicApi;
