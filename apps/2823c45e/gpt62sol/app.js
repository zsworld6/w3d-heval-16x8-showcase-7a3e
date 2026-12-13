import { Playback, validateFlowData } from './playback.js';
import { createRoom, linkIds } from './room.js';

const ui = Object.fromEntries([
  'viewport', 'scene', 'scene-message', 'wired-label', 'mobile-label', 'play', 'play-icon', 'play-text',
  'step', 'reset', 'direction', 'speed', 'reload', 'state', 'state-dot', 'time', 'data-status',
].map(id => [id, document.getElementById(id)]));
const playback = new Playback();
let data;

async function loadFlowData() {
  const response = await fetch('./public/data/flow-rates.json', { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return validateFlowData(await response.json(), linkIds);
}

function dataStatus(message, isError = false) {
  ui['data-status'].textContent = message;
  ui['data-status'].classList.toggle('error', isError);
}

function syncControls() {
  const { playing } = playback;
  ui.state.textContent = data ? (playing ? 'Playing' : 'Paused') : 'No data';
  ui['state-dot'].classList.toggle('playing', playing);
  ui['play-text'].textContent = playing ? 'Pause' : 'Play';
  ui['play-icon'].setAttribute('href', playing ? '#i-pause' : '#i-play');
  for (const control of [ui.play, ui.reset, ui.direction, ui.speed]) control.disabled = !data;
  ui.step.disabled = !data || playing;
}

function formatTime(seconds) {
  const total = Math.floor(seconds * 1000 + 1e-6);
  const minutes = String(Math.floor(total / 60000)).padStart(2, '0');
  const wholeSeconds = String(Math.floor(total / 1000) % 60).padStart(2, '0');
  const fraction = String(total % 1000).padStart(3, '0');
  return `${minutes}:${wholeSeconds}.${fraction}`;
}

async function start() {
  const [roomResult, dataResult] = await Promise.allSettled([
    createRoom(ui.scene, [ui['wired-label'], ui['mobile-label']]),
    loadFlowData(),
  ]);
  if (roomResult.status === 'rejected') {
    ui['scene-message'].textContent = 'Room topology could not load. Check that WebGL is available and refresh.';
    dataStatus('Room unavailable', true);
    console.error(roomResult.reason);
    return;
  }

  if (dataResult.status === 'fulfilled') {
    data = dataResult.value;
    playback.restart(performance.now(), true);
    dataStatus('flow-rates.json · Loaded');
  } else {
    dataStatus(`Data unavailable: ${dataResult.reason.message}`, true);
  }

  ui.play.addEventListener('click', () => {
    playback.toggle(performance.now());
    syncControls();
  });
  ui.step.addEventListener('click', () => playback.step());
  ui.reset.addEventListener('click', () => {
    playback.restart(performance.now());
    syncControls();
  });
  ui.direction.addEventListener('change', () => playback.setDirection(Number(ui.direction.value), performance.now()));
  ui.speed.addEventListener('change', () => playback.setSpeed(Number(ui.speed.value), performance.now()));
  ui.reload.addEventListener('click', async () => {
    ui.reload.disabled = true;
    dataStatus('Checking flow-rates.json…');
    try {
      const candidate = await loadFlowData();
      data = candidate;
      playback.restart(performance.now(), playback.playing);
      syncControls();
      dataStatus('flow-rates.json · Reloaded');
    } catch (error) {
      dataStatus(`Reload rejected: ${error instanceof SyntaxError ? 'Invalid JSON' : error.message}`, true);
    } finally {
      ui.reload.disabled = false;
    }
  });

  const room = roomResult.value;
  let lastTime;
  function frame(now) {
    const sample = playback.sample(now);
    const formatted = formatTime(sample.elapsed);
    if (formatted !== lastTime) {
      ui.time.textContent = formatted;
      lastTime = formatted;
    }
    room.render(data, sample);
    requestAnimationFrame(frame);
  }

  syncControls();
  ui.reload.disabled = false;
  ui.viewport.dataset.ready = 'true';
  ui['scene-message'].hidden = true;
  requestAnimationFrame(frame);
}

start();
