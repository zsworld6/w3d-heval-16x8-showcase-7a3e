import { createMachineRoom } from './scene.js';
import { fetchFlowData, SPEEDS } from './flowData.js';
import { FlowPlayback, offsetAt, beamOpacityAt } from './playback.js';

const ui = {
  status: document.getElementById('status'),
  play: document.getElementById('btn-play'),
  step: document.getElementById('btn-step'),
  reset: document.getElementById('btn-reset'),
  forward: document.getElementById('btn-forward'),
  reverse: document.getElementById('btn-reverse'),
  speed: document.getElementById('speed'),
  reload: document.getElementById('btn-reload'),
  readout: document.getElementById('readout'),
  message: document.getElementById('message'),
};

function showMessage(text, kind = '') {
  ui.message.textContent = text;
  ui.message.dataset.kind = kind;
}

function setStatus(label, state) {
  ui.status.textContent = label;
  ui.status.dataset.state = state;
}

async function start() {
  const container = document.getElementById('canvas-frame');
  const [loaded, room] = await Promise.all([fetchFlowData(), createMachineRoom(container)]);
  if (!loaded.ok) {
    setStatus('Error', 'error');
    showMessage(`flow-rates.json rejected: ${loaded.errors.join(' ')}`, 'error');
    room.render();
    return;
  }

  const playback = new FlowPlayback(loaded.data);
  const tubeById = new Map(room.tubes.map((t) => [t.id, t]));
  let reloading = false;

  function applyOffsets() {
    for (const tube of playback.data.tubes) {
      tubeById.get(tube.id).texture.offset.x = offsetAt(tube, playback.elapsed);
    }
    room.setBeamOpacity(beamOpacityAt(Math.abs(playback.elapsed)));
  }

  function syncUI() {
    ui.play.textContent = playback.playing ? 'Pause' : 'Play';
    ui.play.setAttribute('aria-pressed', String(playback.playing));
    ui.step.disabled = playback.playing;
    ui.forward.setAttribute('aria-checked', String(playback.direction === 1));
    ui.reverse.setAttribute('aria-checked', String(playback.direction === -1));
    ui.speed.value = String(playback.speed);
    if (!reloading) setStatus(playback.playing ? 'Playing' : 'Paused', playback.playing ? 'playing' : 'paused');
  }

  function updateReadout() {
    ui.readout.value = `t = ${playback.elapsed.toFixed(3)} s · frame ${playback.frame}`;
  }

  ui.play.addEventListener('click', () => {
    playback.toggle();
    syncUI();
  });
  ui.step.addEventListener('click', () => {
    if (playback.step()) applyOffsets();
    updateReadout();
  });
  ui.reset.addEventListener('click', () => {
    playback.reset();
    applyOffsets();
    updateReadout();
    syncUI();
  });
  ui.forward.addEventListener('click', () => {
    playback.setDirection(1);
    syncUI();
  });
  ui.reverse.addEventListener('click', () => {
    playback.setDirection(-1);
    syncUI();
  });
  ui.speed.addEventListener('change', () => {
    const speed = Number(ui.speed.value);
    if (SPEEDS.includes(speed)) playback.setSpeed(speed);
    syncUI();
  });
  ui.reload.addEventListener('click', async () => {
    if (reloading) return;
    reloading = true;
    ui.reload.disabled = true;
    setStatus('Reloading', 'loading');
    showMessage('Reloading flow-rates.json…');
    const result = await fetchFlowData();
    reloading = false;
    ui.reload.disabled = false;
    if (result.ok) {
      playback.setData(result.data);
      applyOffsets();
      showMessage(`Data reloaded: ${result.data.tubes.length} tubes at ${result.data.frameRate} fps.`, 'ok');
    } else {
      showMessage(`Reload rejected; keeping current data. ${result.errors.join(' ')}`, 'error');
    }
    syncUI();
  });

  window.addEventListener('resize', () => room.resize());

  let last = null;
  function frame(now) {
    const delta = last === null ? 0 : (now - last) / 1000;
    last = now;
    if (playback.playing) {
      playback.advance(delta);
      applyOffsets();
      updateReadout();
    }
    room.render();
    requestAnimationFrame(frame);
  }

  applyOffsets();
  updateReadout();
  [ui.play, ui.reset, ui.forward, ui.reverse, ui.speed, ui.reload].forEach((el) => (el.disabled = false));
  syncUI();
  showMessage(`Loaded ${loaded.data.tubes.length} tube rates.`, 'ok');

  window.__flowPlayer = {
    playback,
    offsets: () => room.tubes.map((t) => ({ id: t.id, offset: t.texture.offset.x })),
    three: room.three,
  };

  requestAnimationFrame(frame);
}

start().catch((err) => {
  console.error(err);
  setStatus('Error', 'error');
  showMessage(`Failed to start: ${err.message}`, 'error');
});
