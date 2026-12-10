import { fetchFlowData } from './flow-data.js';
import { FlowPlayer } from './flow-player.js';
import { createMachineRoom } from './scene.js';

const $ = (selector) => document.querySelector(selector);

const elements = {
  canvasFrame: $('#canvas-frame'),
  loadingScreen: $('#loading-screen'),
  dataStatus: $('#data-status'),
  statusDot: $('.status-dot'),
  playButton: $('#play-button'),
  stepButton: $('#step-button'),
  resetButton: $('#reset-button'),
  forwardButton: $('#forward-button'),
  reverseButton: $('#reverse-button'),
  speedInput: $('#speed-input'),
  speedValue: $('#speed-value'),
  reloadButton: $('#reload-button'),
  playState: $('#play-state'),
  dataNote: $('#data-note'),
  metricTubes: $('#metric-tubes'),
  metricTime: $('#metric-time'),
  metricRate: $('#metric-rate'),
  directionLabel: $('#direction-label'),
  messageRegion: $('#message-region'),
};

const player = new FlowPlayer();
let machineRoom;
let currentFlowData;
let messageTimer;
let reloadToken = 0;
let sceneReady = false;

function showMessage(message, { error = false, sticky = false } = {}) {
  window.clearTimeout(messageTimer);
  elements.messageRegion.textContent = message;
  elements.messageRegion.classList.toggle('error', error);
  elements.messageRegion.classList.add('visible');
  if (!sticky) {
    messageTimer = window.setTimeout(() => elements.messageRegion.classList.remove('visible'), error ? 5200 : 2600);
  }
}

function hideMessage() {
  window.clearTimeout(messageTimer);
  elements.messageRegion.classList.remove('visible', 'error');
}

function setDataStatus(label, state = '') {
  elements.dataStatus.textContent = label;
  elements.statusDot.classList.remove('live', 'error');
  if (state) elements.statusDot.classList.add(state);
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${remainder.toFixed(2).padStart(5, '0')}`;
}

function renderPlaybackState() {
  const playing = player.playing;
  elements.playButton.classList.toggle('playing', playing);
  elements.playButton.setAttribute('aria-label', playing ? 'Pause flow' : 'Play flow');
  elements.playButton.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  elements.playState.textContent = playing ? 'PLAYING' : player.elapsed > 0 ? 'PAUSED' : 'READY';
  elements.playState.classList.toggle('playing', playing);
  elements.stepButton.disabled = playing;
  elements.directionLabel.textContent = player.direction === 1 ? 'FWD' : 'REV';

  const forwardSelected = player.direction === 1;
  elements.forwardButton.classList.toggle('selected', forwardSelected);
  elements.reverseButton.classList.toggle('selected', !forwardSelected);
  elements.forwardButton.setAttribute('aria-pressed', String(forwardSelected));
  elements.reverseButton.setAttribute('aria-pressed', String(!forwardSelected));
  elements.speedValue.textContent = `${player.speed.toFixed(player.speed % 1 ? 2 : 1)}×`;
  elements.metricTime.textContent = formatTime(player.elapsed);

  if (currentFlowData) {
    const totalRate = currentFlowData.tubes.reduce((sum, tube) => sum + tube.rate, 0);
    elements.metricRate.textContent = String(Math.round(totalRate * player.speed * 42)).padStart(3, '0');
  }
}

function bindTubeData(flowData) {
  const dataById = new Map(flowData.tubes.map((tube) => [tube.id, tube]));
  machineRoom.flowTubes.forEach((tube) => {
    const data = dataById.get(tube.id);
    tube.rate = data.rate;
    tube.initialOffset = data.initialOffset;
    tube.label = data.label;
  });
  player.setTubes(machineRoom.flowTubes);
}

function applyFlowData(flowData) {
  currentFlowData = flowData;
  bindTubeData(flowData);
  elements.metricTubes.textContent = String(flowData.tubes.length).padStart(2, '0');
  player.apply();
  renderPlaybackState();
}

function setDirection(direction) {
  if (player.direction === direction) return;
  player.setDirection(direction);
  renderPlaybackState();
  hideMessage();
}

function updateSpeedFill() {
  const percent = ((Number(elements.speedInput.value) - 0.25) / 2.75) * 100;
  elements.speedInput.style.setProperty('--range-fill', `${percent}%`);
}

async function reloadFlowData() {
  if (!sceneReady || elements.reloadButton.disabled) return;
  const token = ++reloadToken;
  const previousStatus = {
    label: elements.dataStatus.textContent,
    className: elements.statusDot.className,
    note: elements.dataNote.textContent,
  };

  elements.reloadButton.disabled = true;
  elements.reloadButton.textContent = 'Reloading…';
  elements.dataStatus.textContent = 'Reloading';
  hideMessage();

  try {
    const nextData = await fetchFlowData(undefined, { disableCache: true });
    if (token !== reloadToken) return;
    applyFlowData(nextData);
    setDataStatus('Data live', 'live');
    elements.dataNote.textContent = `Loaded ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    showMessage('Flow data reloaded. Rates and initial offsets applied.');
  } catch (error) {
    if (token !== reloadToken) return;
    elements.dataStatus.textContent = previousStatus.label;
    elements.statusDot.className = previousStatus.className;
    elements.dataNote.textContent = previousStatus.note;
    showMessage(error instanceof Error ? error.message : 'Invalid flow data; previous configuration retained.', {
      error: true,
    });
  } finally {
    if (token === reloadToken) {
      elements.reloadButton.disabled = false;
      elements.reloadButton.textContent = 'Reload data';
    }
  }
}

function bindControls() {
  elements.playButton.addEventListener('click', () => {
    player.toggle();
    renderPlaybackState();
    hideMessage();
  });
  elements.stepButton.addEventListener('click', () => {
    player.step();
    renderPlaybackState();
    hideMessage();
  });
  elements.resetButton.addEventListener('click', () => {
    player.reset();
    renderPlaybackState();
    hideMessage();
  });
  elements.forwardButton.addEventListener('click', () => setDirection(1));
  elements.reverseButton.addEventListener('click', () => setDirection(-1));
  elements.speedInput.addEventListener('input', () => {
    player.setSpeed(Number(elements.speedInput.value));
    updateSpeedFill();
    renderPlaybackState();
  });
  elements.reloadButton.addEventListener('click', reloadFlowData);
}

function renderLoop(timestamp) {
  if (!machineRoom) return;
  player.update(timestamp);
  const pulse = (Math.sin(timestamp * 0.0024 - Math.PI / 2) + 1) / 2;
  machineRoom.setBeamOpacity(0.36 + pulse * 0.52);
  machineRoom.controls.update();
  machineRoom.render();
  requestAnimationFrame(renderLoop);
}

async function boot() {
  player.subscribe(renderPlaybackState);
  bindControls();
  updateSpeedFill();
  renderPlaybackState();

  try {
    const [flowData, room] = await Promise.all([fetchFlowData(), createMachineRoom(elements.canvasFrame)]);
    machineRoom = room;
    sceneReady = true;
    applyFlowData(flowData);
    setDataStatus('Data live', 'live');
    elements.loadingScreen.classList.add('hidden');
    window.setTimeout(() => elements.loadingScreen.remove(), 650);
    requestAnimationFrame(renderLoop);
  } catch (error) {
    setDataStatus('Scene error', 'error');
    const message = error instanceof Error ? error.message : 'Unable to start network scene.';
    elements.loadingScreen.querySelector('p').textContent = message;
    showMessage(message, { error: true, sticky: true });
  }
}

boot();
