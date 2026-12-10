// Wires the timeline model to the DOM controls and the Three.js scene.

import {
  WING_IDS,
  FIELDS,
  LIMITS,
  TIME_STEP,
  classifyNumber,
  countKeyframes,
  createState,
  evaluateAll,
  evaluateWing,
  findKeyframe,
  formatNumber,
  formatTime,
  getFieldValue,
  parseTimeline,
  quantizeTime,
  removeKeyframe,
  resetState,
  serialize,
  setFieldValue,
  stringifyTimeline,
  upsertKeyframe,
  validateTransform,
} from './model.js';
import { createSceneView } from './scene.js';

const WING_INFO = {
  'wing-left': 'Blue cells, silver frame, hinge at (-0.85, 1.75, 0).',
  'wing-right': 'Orange cells, gold frame, hinge at (0.85, 1.75, 0).',
};

const state = createState();
const $ = (id) => document.getElementById(id);

const el = {
  stage: $('stage'),
  canvas: $('scene-canvas'),
  fallback: $('stage-fallback'),
  frameView: $('frame-view'),
  tags: Object.fromEntries(WING_IDS.map((id) => [id, document.querySelector(`[data-label="${id}"]`)])),
  wingSelect: $('wing-select'),
  wingHint: $('wing-hint'),
  form: $('transform-form'),
  fields: Object.fromEntries(FIELDS.map((field) => [field.id, $(field.id)])),
  transformError: $('transform-error'),
  transformStatus: $('transform-status'),
  slider: $('timeline'),
  scrub: $('scrub'),
  timeDisplay: $('time-display'),
  lanes: Object.fromEntries(WING_IDS.map((id) => [id, $(`lane-${id}`)])),
  laneRows: Object.fromEntries(WING_IDS.map((id) => [id, document.querySelector(`.lane[data-wing="${id}"]`)])),
  ticks: $('timeline-ticks'),
  playPause: $('play-pause'),
  playPauseIcon: $('play-pause-icon'),
  playPauseLabel: $('play-pause-label'),
  restart: $('restart'),
  deleteKeyframe: $('delete-keyframe'),
  timelineStatus: $('timeline-status'),
  exportJson: $('export-json'),
  importJson: $('import-json'),
  importFile: $('import-file'),
  json: $('timeline-json'),
  dataError: $('data-error'),
  dataStatus: $('data-status'),
  resetScene: $('reset-scene'),
  sceneStatus: $('scene-status'),
};

let view = null;
try {
  view = createSceneView({ canvas: el.canvas, stage: el.stage, labels: el.tags });
} catch (error) {
  console.error(error);
  el.fallback.hidden = false;
  el.frameView.disabled = true;
}

// Unquantised playback clock; `state.time` is always snapped to TIME_STEP.
let playhead = 0;
let lastFrame = null;
let timelineNote = '';

function setMessage(node, text, tone) {
  node.textContent = text;
  node.className = `msg msg-${tone}`;
  node.hidden = text === '';
}

function posesFromKeyframes() {
  return WING_IDS.flatMap((id) => state.keyframes[id].map((keyframe) => ({ id, ...keyframe })));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ---------- synchronisation ---------- */

function syncTime() {
  const progress = state.duration > 0 ? state.time / state.duration : 0;
  el.timeDisplay.textContent = `${formatTime(state.time)} s / ${formatTime(state.duration)} s`;
  el.slider.max = String(state.duration);
  el.slider.value = String(state.time);
  el.slider.setAttribute('aria-valuetext', `${formatTime(state.time)} of ${formatTime(state.duration)} seconds`);
  el.slider.style.setProperty('--fill', `${(progress * 100).toFixed(2)}%`);
  el.scrub.style.setProperty('--p', progress.toFixed(5));
}

function syncFields(transform) {
  if (!transform) return;
  for (const field of FIELDS) {
    const input = el.fields[field.id];
    const value = formatNumber(getFieldValue(transform, field));
    if (input.value !== value) input.value = value;
    input.setAttribute('aria-valuenow', value);
  }
}

function syncTransport() {
  el.playPauseLabel.textContent = state.playing ? 'Pause' : 'Play';
  el.playPauseIcon.classList.toggle('is-pause', state.playing);
}

function syncSelection() {
  el.wingSelect.value = state.selected;
  el.wingHint.textContent = WING_INFO[state.selected];
  for (const id of WING_IDS) {
    el.laneRows[id].classList.toggle('is-selected', id === state.selected);
    el.tags[id].classList.toggle('is-selected', id === state.selected);
  }
  if (view) view.setSelection(state.selected);
}

function syncSummary() {
  const count = countKeyframes(state);
  el.timelineStatus.textContent = `${count} keyframe${count === 1 ? '' : 's'} · component-wise linear interpolation · playback loops${
    timelineNote ? ` · ${timelineNote}` : ''
  }`;
}

function rebuildTicks() {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60];
  const step = steps.find((candidate) => candidate >= state.duration / 10) ?? 60;
  const ticks = [];
  for (let time = 0; time <= state.duration + 1e-6; time += step) {
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.style.setProperty('--at', (time / state.duration).toFixed(5));
    tick.textContent = `${formatNumber(Math.round(time * 100) / 100)}s`;
    ticks.push(tick);
  }
  el.ticks.replaceChildren(...ticks);
}

function rebuildMarkers() {
  for (const id of WING_IDS) {
    const markers = state.keyframes[id].map((keyframe) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'kf';
      marker.dataset.time = String(keyframe.time);
      marker.style.setProperty('--at', (keyframe.time / state.duration).toFixed(5));
      const label = `${id} keyframe at ${formatTime(keyframe.time)} seconds`;
      marker.setAttribute('aria-label', label);
      marker.title = label;
      return marker;
    });
    el.lanes[id].replaceChildren(...markers);
  }
  rebuildTicks();
  syncMarkerStates();
  syncSummary();
}

function syncMarkerStates() {
  for (const id of WING_IDS) {
    for (const marker of el.lanes[id].children) {
      marker.classList.toggle('is-current', Math.abs(Number(marker.dataset.time) - state.time) < 1e-6);
    }
  }
  const track = state.keyframes[state.selected];
  const hasKeyframe = Boolean(findKeyframe(track, state.time));
  el.deleteKeyframe.disabled = !hasKeyframe || track.length <= 1;
  el.deleteKeyframe.title = hasKeyframe
    ? `Remove the ${state.selected} keyframe at ${formatTime(state.time)} s`
    : `No ${state.selected} keyframe at ${formatTime(state.time)} s`;
}

function refresh({ fields = true } = {}) {
  const transforms = evaluateAll(state);
  if (view) {
    for (const id of WING_IDS) view.setWingTransform(id, transforms[id]);
  }
  syncTime();
  syncMarkerStates();
  if (fields) syncFields(transforms[state.selected]);
  syncTransport();
}

/* ---------- playback ---------- */

function setPlaying(playing) {
  if (state.playing === playing) return;
  state.playing = playing;
  lastFrame = null;
  playhead = state.time;
  syncTransport();
}

function seek(time, note = '') {
  state.time = quantizeTime(time, state.duration);
  playhead = state.time;
  timelineNote = note;
  syncSummary();
  refresh();
}

function togglePlayback() {
  if (!state.playing && state.time >= state.duration) state.time = 0;
  setPlaying(!state.playing);
  refresh();
}

function restart() {
  setPlaying(false);
  seek(0, 'restarted at 0.00 s, edits kept');
}

function tick(now) {
  requestAnimationFrame(tick);
  if (state.playing) {
    const delta = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    playhead += delta;
    if (playhead >= state.duration) playhead -= state.duration;
    state.time = quantizeTime(playhead, state.duration);
    refresh();
  }
  if (view && view.update()) document.documentElement.dataset.ready = 'true';
}

/* ---------- transform editing ---------- */

function clearFieldErrors() {
  for (const field of FIELDS) {
    el.fields[field.id].classList.remove('is-invalid');
    el.fields[field.id].removeAttribute('aria-invalid');
  }
  setMessage(el.transformError, '', 'error');
}

function applyTransform() {
  const raw = {};
  for (const field of FIELDS) raw[field.id] = el.fields[field.id].value;

  clearFieldErrors();
  setMessage(el.transformStatus, '', 'ok');

  const result = validateTransform(raw);
  if (!result.ok) {
    for (const error of result.errors) {
      el.fields[error.id].classList.add('is-invalid');
      el.fields[error.id].setAttribute('aria-invalid', 'true');
    }
    setMessage(el.transformError, `${result.errors.map((error) => error.message).join('\n')}\nNothing was changed.`, 'error');
    return;
  }

  setPlaying(false);
  const time = quantizeTime(state.time, state.duration);
  const { replaced } = upsertKeyframe(state, state.selected, time, result.values);
  state.time = time;
  playhead = time;
  timelineNote = `${replaced ? 'replaced' : 'created'} ${state.selected} keyframe at ${formatTime(time)} s`;
  rebuildMarkers();
  refresh();
  setMessage(
    el.transformStatus,
    `Applied to ${state.selected}. ${replaced ? 'Replaced' : 'Created'} its keyframe at ${formatTime(time)} s.`,
    'ok',
  );
}

function deleteKeyframe() {
  const outcome = removeKeyframe(state, state.selected, state.time);
  if (outcome !== 'removed') return;
  timelineNote = `deleted ${state.selected} keyframe at ${formatTime(state.time)} s`;
  rebuildMarkers();
  refresh();
}

/* ---------- import / export / reset ---------- */

function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportTimeline() {
  const text = stringifyTimeline(state);
  el.json.value = text;
  downloadText('array-deployment-timeline.json', text);
  setMessage(el.dataError, '', 'error');
  setMessage(
    el.dataStatus,
    `Exported ${countKeyframes(state)} keyframes to array-deployment-timeline.json. The JSON is also shown below.`,
    'ok',
  );
}

function importTimeline(text, source = '') {
  setMessage(el.dataStatus, '', 'ok');
  if (text.trim() === '') {
    setMessage(el.dataError, 'Import rejected: there is no JSON to read. Paste JSON into the box or load a file. The current timeline was kept.', 'error');
    return false;
  }

  const result = parseTimeline(text, state.duration);
  if (!result.ok) {
    setMessage(el.dataError, `Import rejected: ${result.error} The current timeline was kept.`, 'error');
    return false;
  }

  state.duration = result.duration;
  state.keyframes = result.keyframes;
  state.time = quantizeTime(state.time, state.duration);
  playhead = state.time;
  timelineNote = `imported ${countKeyframes(state)} keyframes`;
  if (view) view.setFitPoses(posesFromKeyframes());
  rebuildMarkers();
  refresh();
  setMessage(el.dataError, '', 'error');
  setMessage(el.dataStatus, `Imported ${countKeyframes(state)} keyframes${source ? ` from ${source}` : ''}.`, 'ok');
  return true;
}

function resetScene() {
  resetState(state);
  playhead = 0;
  lastFrame = null;
  timelineNote = '';
  clearFieldErrors();
  setMessage(el.transformStatus, '', 'ok');
  setMessage(el.dataError, '', 'error');
  setMessage(el.dataStatus, '', 'ok');
  el.json.value = '';
  el.importFile.value = '';
  syncSelection();
  rebuildMarkers();
  refresh();
  if (view) {
    view.setFitPoses(posesFromKeyframes());
    view.resetView();
  }
  setMessage(el.sceneStatus, 'Scene reset to the initial geometry, keyframes, selection and start time.', 'ok');
}

/* ---------- events ---------- */

el.wingSelect.addEventListener('change', () => {
  if (!WING_IDS.includes(el.wingSelect.value)) return;
  state.selected = el.wingSelect.value;
  clearFieldErrors();
  setMessage(el.transformStatus, '', 'ok');
  syncSelection();
  refresh();
});

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  applyTransform();
});

for (const field of FIELDS) {
  const input = el.fields[field.id];
  const limits = LIMITS[field.group];

  // Editing takes over from playback so typed values are not overwritten.
  input.addEventListener('focus', () => setPlaying(false));

  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const typed = classifyNumber(input.value);
    const base = typed.kind === 'ok' ? typed.value : getFieldValue(evaluateWing(state, state.selected), field);
    const step = limits.step * (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
    const value = formatNumber(clamp(base + step, limits.min, limits.max));
    input.value = value;
    input.setAttribute('aria-valuenow', value);
  });
}

el.slider.addEventListener('input', () => {
  setPlaying(false);
  seek(Number(el.slider.value));
});

el.slider.addEventListener('keydown', (event) => {
  const step = event.shiftKey ? TIME_STEP : 0.1;
  let delta = 0;
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') delta = step;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') delta = -step;
  else if (event.key === 'PageUp') delta = 1;
  else if (event.key === 'PageDown') delta = -1;
  else return;
  event.preventDefault();
  setPlaying(false);
  seek(state.time + delta);
});

el.playPause.addEventListener('click', togglePlayback);
el.restart.addEventListener('click', restart);
el.deleteKeyframe.addEventListener('click', deleteKeyframe);

for (const id of WING_IDS) {
  el.lanes[id].addEventListener('click', (event) => {
    const marker = event.target.closest('.kf');
    if (!marker) return;
    state.selected = id;
    syncSelection();
    setPlaying(false);
    seek(Number(marker.dataset.time), `jumped to ${id} keyframe at ${formatTime(Number(marker.dataset.time))} s`);
  });
}

el.exportJson.addEventListener('click', exportTimeline);
el.importJson.addEventListener('click', () => importTimeline(el.json.value));
el.importFile.addEventListener('change', async () => {
  const file = el.importFile.files && el.importFile.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    el.json.value = text;
    importTimeline(text, file.name);
  } catch (error) {
    setMessage(el.dataError, `Import rejected: ${file.name} could not be read (${error.message}). The current timeline was kept.`, 'error');
  }
});

el.resetScene.addEventListener('click', resetScene);
el.frameView.addEventListener('click', () => {
  if (view) view.resetView();
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, button, a, [contenteditable="true"]')) return;
  if (event.key === ' ') {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === 'r' || event.key === 'R') {
    restart();
  } else if (event.key === 'ArrowRight') {
    setPlaying(false);
    seek(state.time + 0.1);
  } else if (event.key === 'ArrowLeft') {
    setPlaying(false);
    seek(state.time - 0.1);
  }
});

/* ---------- start ---------- */

syncSelection();
rebuildMarkers();
refresh();
if (view) {
  view.setFitPoses(posesFromKeyframes());
  view.resize();
  new ResizeObserver(() => view.resize()).observe(el.stage);
}
requestAnimationFrame(tick);

// Read-only snapshot for debugging and automated checks.
window.__adc = {
  getState: () => ({
    duration: state.duration,
    time: state.time,
    playing: state.playing,
    selected: state.selected,
    keyframes: serialize(state).keyframes,
    transforms: evaluateAll(state),
  }),
  getWingObjects: () =>
    view
      ? Object.fromEntries(
          WING_IDS.map((id) => {
            const wing = view.scene.getObjectByName(id);
            return [
              id,
              {
                position: wing.position.toArray(),
                rotation: [wing.rotation.x, wing.rotation.y, wing.rotation.z].map((angle) => angle / (Math.PI / 180)),
                scale: wing.scale.x,
              },
            ];
          }),
        )
      : null,
};
