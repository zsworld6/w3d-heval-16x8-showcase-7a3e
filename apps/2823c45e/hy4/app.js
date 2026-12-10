import { buildScene } from './js/scene.js';
import { createComposer } from './js/composer.js';
import { FlowPlayer } from './js/player.js';

const ui = {
  frame: document.getElementById('canvas-frame'),
  loading: document.getElementById('loading'),
  play: document.getElementById('play-toggle'),
  step: document.getElementById('step'),
  reset: document.getElementById('reset'),
  reload: document.getElementById('reload-data'),
  direction: document.getElementById('direction'),
  speed: document.getElementById('speed'),
  speedValue: document.getElementById('speed-value'),
  mode: document.getElementById('mode-readout'),
  elapsed: document.getElementById('elapsed'),
  frameCount: document.getElementById('frame-count'),
  directionReadout: document.getElementById('direction-readout'),
  tubeCount: document.getElementById('tube-count'),
  rateList: document.getElementById('rate-list'),
  status: document.getElementById('status'),
};

function buildRateRows(player) {
  ui.rateList.replaceChildren();
  player.config.forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'rate-row';
    row.dataset.tubeId = entry.id;
    const link = document.createElement('span');
    link.textContent = entry.label ?? entry.id;
    const zone = document.createElement('span');
    zone.className = 'zone-tag';
    zone.textContent = entry.zone ?? '';
    link.append(zone);
    const rate = document.createElement('span');
    rate.className = 'rate-cell';
    const initial = document.createElement('span');
    initial.className = 'init-cell';
    const live = document.createElement('span');
    live.className = 'live offset-cell';
    row.append(link, rate, initial, live);
    ui.rateList.append(row);
  });
}

function syncControls(player) {
  ui.play.innerHTML = player.playing ? '❚❚&nbsp; Pause' : '▶&nbsp; Play';
  ui.play.setAttribute('aria-pressed', String(player.playing));
  ui.mode.textContent = player.playing ? 'PLAYING' : 'PAUSED';
  ui.mode.dataset.mode = player.playing ? 'playing' : 'paused';
  ui.direction.value = player.direction;
  ui.speed.value = String(player.speed);
  ui.speedValue.textContent = `${player.speed.toFixed(2)}×`;
}

function renderReadouts(player) {
  const state = player.getState();
  ui.elapsed.textContent = `${state.elapsed.toFixed(2)} s`;
  ui.frameCount.textContent = String(state.frames);
  ui.directionReadout.textContent = state.direction === 'forward' ? 'Forward' : 'Reverse';
  ui.tubeCount.textContent = String(state.config.length);
  ui.status.textContent = state.status.message;
  ui.status.dataset.kind = state.status.kind;
  const rows = ui.rateList.children;
  state.config.forEach((entry, index) => {
    const row = rows[index];
    if (!row) return;
    row.querySelector('.rate-cell').textContent = entry.rate.toFixed(2);
    row.querySelector('.init-cell').textContent = entry.initialOffset.toFixed(2);
    row.querySelector('.offset-cell').textContent = state.offsets[index].toFixed(3);
  });
}

function bindControls(player, afterChange) {
  ui.play.addEventListener('click', () => { player.togglePlay(); afterChange(); });
  ui.step.addEventListener('click', () => { player.step(); afterChange(); });
  ui.reset.addEventListener('click', () => { player.reset(); afterChange(); });
  ui.direction.addEventListener('change', () => { player.setDirection(ui.direction.value); afterChange(); });
  ui.speed.addEventListener('input', () => { player.setSpeed(ui.speed.value); afterChange(); });
  ui.reload.addEventListener('click', async () => {
    ui.reload.disabled = true;
    ui.status.dataset.kind = 'info';
    ui.status.textContent = 'Reloading public/data/flow-rates.json…';
    try {
      await player.loadData();
    } finally {
      ui.reload.disabled = false;
      afterChange();
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
    if (event.code === 'Space') { event.preventDefault(); player.togglePlay(); afterChange(); }
    else if (event.key === '.') { player.step(); afterChange(); }
    else if (event.key.toLowerCase() === 'r') { player.reset(); afterChange(); }
  });
}

function exposeApi(player, viewer) {
  const afterChange = () => { syncControls(player); renderReadouts(player); };
  const api = {
    getState: () => player.getState(),
    getOffsets: () => player.getOffsets(),
    getConfig: () => player.getState().config,
    getTubes: () => viewer.tubes.map((tube) => ({ id: tube.id, offset: tube.texture.offset.x })),
    play: () => { player.play(); afterChange(); },
    pause: () => { player.pause(); afterChange(); },
    togglePlay: () => { player.togglePlay(); afterChange(); },
    step: () => { player.step(); afterChange(); },
    reset: () => { player.reset(); afterChange(); },
    setDirection: (value) => { const ok = player.setDirection(value); afterChange(); return ok; },
    setSpeed: (value) => { const ok = player.setSpeed(value); afterChange(); return ok; },
    reload: async () => { const result = await player.loadData(); afterChange(); return result; },
    scene: viewer.scene,
    camera: viewer.camera,
    controls: viewer.controls,
    renderer: viewer.renderer,
    tubes: viewer.tubes,
  };
  api.reloadData = api.reload;
  Object.defineProperty(api, 'state', { get: () => player.getState() });
  window.flowPlayer = api;
  window.__flowPlayer = api;
  return afterChange;
}

async function main() {
  const viewer = await buildScene(ui.frame);
  const composer = createComposer(viewer);
  const player = new FlowPlayer(viewer.tubes);
  const afterChange = exposeApi(player, viewer);
  buildRateRows(player);
  bindControls(player, afterChange);
  afterChange();

  const size = viewer.resize();
  composer.setSize(size.width, size.height, size.pixelRatio);
  window.addEventListener('resize', () => {
    const next = viewer.resize();
    composer.setSize(next.width, next.height, next.pixelRatio);
  });

  await player.loadData({ startup: true });
  afterChange();
  ui.loading.remove();

  const bootTime = performance.now();
  let lastReadout = 0;
  function tick(now) {
    player.advance(now);
    viewer.controls.update();
    viewer.beam.material[1].opacity = 0.5 + 0.5 * Math.cos(((now - bootTime) / 1000) * Math.PI);

    composer.render();

    if (now - lastReadout >= 100) {
      renderReadouts(player);
      lastReadout = now;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.flowPlayerReady = true;
}

main().catch((error) => {
  console.error(error);
  window.flowPlayerError = String(error);
  ui.loading.textContent = `Scene initialization failed: ${error.message}`;
  ui.status.dataset.kind = 'error';
  ui.status.textContent = `Scene initialization failed: ${error.message}`;
});
