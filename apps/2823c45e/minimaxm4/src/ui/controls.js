/**
 * Binds the playback controls to the flow player and keeps the read-outs in
 * sync. Every control maps to a single player action, and the read-outs are a
 * pure projection of the player state.
 */

import { PLAYBACK } from '../config.js';

const SYNC_INTERVAL_MS = 80;

const SHORTCUTS = {
  ' ': 'play-pause',
  s: 'step',
  r: 'reset',
  d: 'direction',
  '[': 'slower',
  ']': 'faster',
  l: 'reload',
};

function formatNumber(value) {
  return value.toFixed(3);
}

export function createControls({ player, onReload }) {
  const byId = (id) => document.getElementById(id);
  const elements = {
    app: byId('app'),
    playPause: byId('btn-play-pause'),
    playPauseLabel: byId('play-pause-label'),
    playIcon: byId('icon-play'),
    pauseIcon: byId('icon-pause'),
    step: byId('btn-step'),
    reset: byId('btn-reset'),
    forward: byId('btn-forward'),
    reverse: byId('btn-reverse'),
    speed: byId('speed'),
    speedValue: byId('speed-value'),
    reload: byId('btn-reload'),
    state: byId('hud-state'),
    time: byId('hud-time'),
    frame: byId('hud-frame'),
    fps: byId('hud-fps'),
    dataStatus: byId('data-status'),
    dataSummary: byId('data-summary'),
    tableBody: byId('tube-rows'),
  };

  const liveCells = new Map();
  let lastSync = -Infinity;

  const sync = (force = false) => {
    const now = performance.now();
    if (!force && now - lastSync < SYNC_INTERVAL_MS) return;
    lastSync = now;

    const state = player.snapshot();
    const playing = state.playing;

    elements.playPauseLabel.textContent = playing ? 'Pause' : 'Play';
    elements.playPause.dataset.state = playing ? 'playing' : 'paused';
    elements.playIcon.hidden = playing;
    elements.pauseIcon.hidden = !playing;

    elements.forward.setAttribute('aria-pressed', String(state.direction === 'forward'));
    elements.reverse.setAttribute('aria-pressed', String(state.direction === 'reverse'));

    if (Number(elements.speed.value) !== state.speed) elements.speed.value = String(state.speed);
    elements.speedValue.textContent = `${state.speed.toFixed(2)}×`;

    elements.state.textContent = playing ? 'Playing' : 'Paused';
    elements.time.textContent = `t = ${formatNumber(state.elapsed)} s`;
    elements.frame.textContent = `frame ${state.frames}`;

    const app = elements.app;
    app.dataset.playback = playing ? 'playing' : 'paused';
    app.dataset.direction = state.direction;
    app.dataset.speed = state.speed.toFixed(2);
    app.dataset.elapsed = formatNumber(state.elapsed);
    app.dataset.frames = String(state.frames);

    for (const row of state.tubes) {
      const cell = liveCells.get(row.id);
      if (!cell) continue;
      cell.textContent = formatNumber(row.offset);
      cell.parentElement.dataset.offset = row.offset.toFixed(6);
    }
  };

  const setTubes = (tubes) => {
    elements.tableBody.textContent = '';
    liveCells.clear();
    for (const tube of tubes) {
      const row = document.createElement('tr');
      row.dataset.tubeId = tube.id;

      const name = document.createElement('th');
      name.scope = 'row';
      const label = document.createElement('span');
      label.className = 'tube-label';
      label.textContent = tube.label;
      const id = document.createElement('span');
      id.className = 'tube-id';
      id.textContent = tube.id;
      name.append(label, id);
      name.title = tube.id;

      const rate = document.createElement('td');
      rate.className = 'num';
      rate.textContent = formatNumber(tube.rate);

      const initial = document.createElement('td');
      initial.className = 'num';
      initial.textContent = formatNumber(tube.offset);

      const live = document.createElement('td');
      live.className = 'num live';
      live.textContent = formatNumber(tube.offset);

      row.append(name, rate, initial, live);
      elements.tableBody.append(row);
      liveCells.set(tube.id, live);
    }
    elements.dataSummary.textContent = `${tubes.length} tubes`;
    sync(true);
  };

  const setDataStatus = ({ state, message }) => {
    elements.dataStatus.dataset.state = state;
    elements.dataStatus.textContent = message;
    elements.app.dataset.dataStatus = state;
    elements.reload.disabled = state === 'loading';
  };

  const setFps = (value) => {
    elements.fps.textContent = `${Math.round(value)} fps`;
  };

  const actions = {
    'play-pause': () => player.toggle(),
    step: () => player.step(),
    reset: () => player.reset(),
    forward: () => player.setDirection(1),
    reverse: () => player.setDirection(-1),
    direction: () => player.setDirection(player.direction > 0 ? -1 : 1),
    slower: () => player.setSpeed(player.speed - PLAYBACK.speed.step),
    faster: () => player.setSpeed(player.speed + PLAYBACK.speed.step),
    reload: () => onReload(),
  };

  const run = (name) => {
    actions[name]();
    sync(true);
  };

  const bind = (element, name) => {
    element.addEventListener('click', (event) => {
      run(name);
      if (event.detail > 0) element.blur();
    });
  };

  bind(elements.playPause, 'play-pause');
  bind(elements.step, 'step');
  bind(elements.reset, 'reset');
  bind(elements.forward, 'forward');
  bind(elements.reverse, 'reverse');
  bind(elements.reload, 'reload');
  elements.speed.addEventListener('input', () => {
    player.setSpeed(Number(elements.speed.value));
    sync(true);
  });

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest('button, select, textarea, a, summary, input:not([type="range"])')
    ) {
      return;
    }
    const name = SHORTCUTS[event.key.toLowerCase()];
    if (!name) return;
    event.preventDefault();
    run(name);
  });

  player.subscribe(() => sync(false));

  return { sync, setTubes, setDataStatus, setFps, run };
}
