import { createNetworkScene } from './network-scene.js';
import {
  createDefaultFlowData,
  loadFlowData,
} from './flow-data.js';

const FLOW_DATA_URL = './public/data/flow-rates.json';
const FIXED_FRAME_SECONDS = 1 / 60;
const MAX_FRAME_SECONDS = 0.2;

const state = {
  flowData: createDefaultFlowData(),
  playing: true,
  direction: 1,
  speed: 1,
  playbackSeconds: 0,
  dataStatus: 'loading',
  dataMessage: 'Loading flow-rates.json…',
  reloadRequest: 0,
};

const elements = {
  viewport: document.getElementById('viewport'),
  playPause: document.getElementById('play-pause'),
  playLabel: document.getElementById('play-label'),
  playIcon: document.getElementById('play-icon'),
  step: document.getElementById('step'),
  reset: document.getElementById('reset'),
  directionButtons: Array.from(document.querySelectorAll('[data-direction]')),
  speed: document.getElementById('speed'),
  speedValue: document.getElementById('speed-value'),
  speedStatus: document.getElementById('speed-status'),
  reload: document.getElementById('reload-data'),
  dataStatus: document.getElementById('data-status'),
  playState: document.getElementById('play-state'),
  playbackTime: document.getElementById('playback-time'),
  directionStatus: document.getElementById('direction-status'),
  liveDot: document.getElementById('live-dot'),
  notice: document.getElementById('notice'),
  boot: document.getElementById('boot'),
  bootMessage: document.getElementById('boot-message'),
  error: document.getElementById('boot-error'),
};

let networkScene;

function formatPlaybackTime(seconds) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const wholeSeconds = Math.floor(safeSeconds % 60);
  const tenths = Math.floor((safeSeconds % 1) * 10);
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${tenths}`;
}

function getTubeOffsets() {
  if (!networkScene) return {};
  return Object.fromEntries(
    Array.from(networkScene.tubeBindings, ([id, binding]) => [
      id,
      binding.texture.offset.x,
    ])
  );
}

function applyFlowOffsets() {
  if (!networkScene) return;
  for (const tube of state.flowData.tubes) {
    const binding = networkScene.tubeBindings.get(tube.id);
    if (!binding) continue;
    binding.texture.offset.x =
      tube.initialOffset +
      state.direction * tube.rate * state.playbackSeconds;
  }
}

function setNotice(message, tone = 'info') {
  if (!elements.notice) return;
  elements.notice.textContent = message;
  elements.notice.dataset.tone = tone;
  elements.notice.classList.add('is-visible');
  window.clearTimeout(setNotice.timer);
  setNotice.timer = window.setTimeout(() => {
    elements.notice.classList.remove('is-visible');
  }, 2600);
}

function updateDataStatus() {
  if (!elements.dataStatus) return;
  elements.dataStatus.textContent = state.dataMessage;
  elements.dataStatus.dataset.status = state.dataStatus;
  elements.reload?.toggleAttribute('data-loading', state.dataStatus === 'loading');
}

function updatePlaybackUI() {
  document.body.dataset.playing = String(state.playing);
  document.body.dataset.direction = state.direction === 1 ? 'forward' : 'reverse';
  document.body.dataset.speed = String(state.speed);
  document.body.dataset.playbackSeconds = state.playbackSeconds.toFixed(6);

  if (elements.playState) {
    elements.playState.textContent = state.playing ? 'PLAYING' : 'PAUSED';
    elements.playState.classList.toggle('is-paused', !state.playing);
  }
  if (elements.liveDot) {
    elements.liveDot.classList.toggle('is-paused', !state.playing);
  }
  if (elements.playLabel) {
    elements.playLabel.textContent = state.playing ? 'Pause' : 'Play';
  }
  if (elements.playIcon) {
    elements.playIcon.dataset.mode = state.playing ? 'pause' : 'play';
  }
  if (elements.playPause) {
    elements.playPause.setAttribute(
      'aria-label',
      state.playing ? 'Pause network flow' : 'Play network flow'
    );
    elements.playPause.setAttribute('aria-pressed', String(state.playing));
  }
  if (elements.playbackTime) {
    elements.playbackTime.textContent = formatPlaybackTime(state.playbackSeconds);
  }
  if (elements.directionStatus) {
    elements.directionStatus.textContent =
      state.direction === 1 ? 'FORWARD' : 'REVERSE';
  }
  if (elements.speedStatus) {
    elements.speedStatus.textContent = `${state.speed.toFixed(2)}×`;
  }
  if (elements.speedValue) {
    elements.speedValue.textContent = `${state.speed.toFixed(2)}×`;
  }
  if (elements.speed) {
    elements.speed.value = String(state.speed);
  }
  for (const button of elements.directionButtons) {
    const forward = button.dataset.direction === 'forward';
    const active = forward === (state.direction === 1);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function setPlaying(playing, { announce = false } = {}) {
  state.playing = Boolean(playing);
  updatePlaybackUI();
  if (announce) {
    setNotice(state.playing ? 'Playback started.' : 'Playback paused.', 'info');
  }
}

function togglePlayback() {
  setPlaying(!state.playing, { announce: true });
}

function stepFrame() {
  if (state.playing) state.playing = false;
  state.playbackSeconds += FIXED_FRAME_SECONDS * state.speed;
  applyFlowOffsets();
  updatePlaybackUI();
  setNotice('Advanced one frame.', 'info');
}

function resetPlayback() {
  state.playing = false;
  state.playbackSeconds = 0;
  applyFlowOffsets();
  updatePlaybackUI();
  setNotice('Reset to initial offsets and paused.', 'info');
}

function setDirection(direction) {
  state.direction = direction === 'reverse' || direction === -1 ? -1 : 1;
  applyFlowOffsets();
  updatePlaybackUI();
  setNotice(
    state.direction === 1 ? 'Flow direction: forward.' : 'Flow direction: reverse.',
    'info'
  );
}

function setSpeed(speed) {
  const numeric = Number(speed);
  if (!Number.isFinite(numeric)) return;
  state.speed = Math.min(3, Math.max(0.25, numeric));
  updatePlaybackUI();
}

async function reloadData() {
  const requestId = ++state.reloadRequest;
  state.dataStatus = 'loading';
  state.dataMessage = 'Reloading flow data…';
  updateDataStatus();

  try {
    const nextData = await loadFlowData(FLOW_DATA_URL);
    if (requestId !== state.reloadRequest) return;
    state.flowData = nextData;
    applyFlowOffsets();
    state.dataStatus = 'ok';
    state.dataMessage = `Data loaded · ${nextData.tubes.length} tubes`;
    updateDataStatus();
    updatePlaybackUI();
    setNotice('Flow data reloaded.', 'success');
  } catch (error) {
    if (requestId !== state.reloadRequest) return;
    state.dataStatus = 'error';
    state.dataMessage = `Reload rejected: ${error.message}`;
    updateDataStatus();
    setNotice(`Reload rejected. ${error.message}`, 'error');
  }
}

function bindControls() {
  elements.playPause?.addEventListener('click', togglePlayback);
  elements.step?.addEventListener('click', stepFrame);
  elements.reset?.addEventListener('click', resetPlayback);
  elements.reload?.addEventListener('click', reloadData);

  for (const button of elements.directionButtons) {
    button.addEventListener('click', () => {
      setDirection(button.dataset.direction);
    });
  }

  elements.speed?.addEventListener('input', (event) => {
    setSpeed(event.target.value);
  });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('button, input, select, textarea')) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      togglePlayback();
    } else if (event.code === 'ArrowRight') {
      event.preventDefault();
      stepFrame();
    } else if (event.key.toLowerCase() === 'r') {
      resetPlayback();
    }
  });
}

function startAnimationLoop() {
  let lastTimestamp = performance.now();
  function animate(timestamp) {
    requestAnimationFrame(animate);
    const deltaSeconds = Math.min(
      Math.max((timestamp - lastTimestamp) / 1000, 0),
      MAX_FRAME_SECONDS
    );
    lastTimestamp = timestamp;

    if (state.playing) {
      state.playbackSeconds += deltaSeconds * state.speed;
      applyFlowOffsets();
    }

    networkScene.render(deltaSeconds, timestamp / 1000);
    if (elements.playbackTime) {
      elements.playbackTime.textContent = formatPlaybackTime(state.playbackSeconds);
    }
    document.body.dataset.playbackSeconds = state.playbackSeconds.toFixed(6);
  }
  requestAnimationFrame(animate);
}

function exposeDebugApi() {
  const api = {
    getState: () => ({
      playing: state.playing,
      direction: state.direction === 1 ? 'forward' : 'reverse',
      speed: state.speed,
      playbackSeconds: state.playbackSeconds,
      dataStatus: state.dataStatus,
      dataMessage: state.dataMessage,
      tubeOffsets: getTubeOffsets(),
    }),
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    toggle: togglePlayback,
    step: stepFrame,
    reset: resetPlayback,
    setDirection,
    setSpeed,
    reloadData,
  };
  window.__FLOW_PLAYER__ = api;
  window.flowPlayer = api;
}

async function boot() {
  bindControls();
  updatePlaybackUI();
  updateDataStatus();

  try {
    const dataPromise = loadFlowData(FLOW_DATA_URL).catch((error) => {
      state.dataStatus = 'error';
      state.dataMessage = `Using built-in defaults: ${error.message}`;
      return null;
    });

    networkScene = await createNetworkScene(elements.viewport);
    const startupData = await dataPromise;

    if (startupData) {
      state.flowData = startupData;
      state.dataStatus = 'ok';
      state.dataMessage = `Data loaded · ${startupData.tubes.length} tubes`;
    }

    applyFlowOffsets();
    updateDataStatus();
    updatePlaybackUI();
    exposeDebugApi();
    startAnimationLoop();

    document.body.classList.add('is-ready');
    elements.boot?.classList.add('is-hidden');
    elements.error?.setAttribute('hidden', '');

    if (state.dataStatus === 'error') {
      setNotice(state.dataMessage, 'error');
    }
  } catch (error) {
    console.error(error);
    if (elements.bootMessage) {
      elements.bootMessage.textContent = 'The scene could not be initialized.';
    }
    if (elements.error) {
      elements.error.hidden = false;
      elements.error.textContent = error instanceof Error ? error.message : String(error);
    }
  }
}

boot();
