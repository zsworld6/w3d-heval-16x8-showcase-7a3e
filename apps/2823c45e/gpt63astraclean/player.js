import { createRoom } from './room.js';

const find = id => document.getElementById(id);
const room = createRoom(document.querySelector('canvas'));
const time = document.querySelector('time');
const toggle = find('toggle');
const step = find('step');
const reset = find('reset');
const reload = find('reload');
let data;
let playing = false;
let direction = 1;
let speed = 1;
let position = 0;
let epoch = 0;

function elapsed(now) {
  return position + (playing ? (now - epoch) * direction * speed / 1000 : 0);
}

function seek(seconds) {
  room.textures.forEach((texture, index) => {
    const { rate, offset } = data[index];
    const phase = offset - seconds * rate;
    texture.offset.x = phase - Math.floor(phase);
  });
  const milliseconds = Math.round(Math.abs(seconds) * 1000);
  const minutes = String(Math.floor(milliseconds / 60000)).padStart(2, '0');
  const remainder = (milliseconds % 60000 / 1000).toFixed(3).padStart(6, '0');
  time.textContent = `${seconds < 0 && milliseconds ? '−' : ''}${minutes}:${remainder}`;
}

function syncClock() {
  const now = performance.now();
  position = elapsed(now);
  epoch = now;
  if (data) seek(position);
}

function setPlaying(next) {
  syncClock();
  playing = next;
  step.disabled = playing;
  toggle.ariaLabel = toggle.title = playing ? 'Pause' : 'Play';
  find('state').textContent = playing ? 'Playing' : 'Paused';
  find('symbol').setAttribute('d', playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3l15 9-15 9z');
}

toggle.onclick = () => setPlaying(!playing);
reset.onclick = () => {
  setPlaying(false);
  position = 0;
  seek(position);
};
step.onclick = () => {
  position += direction * speed / 60;
  seek(position);
};
for (const name of ['forward', 'reverse']) {
  find(name).onclick = () => {
    syncClock();
    direction = name === 'forward' ? 1 : -1;
    find('forward').ariaPressed = String(direction === 1);
    find('reverse').ariaPressed = String(direction === -1);
  };
}
find('speed').onchange = event => {
  syncClock();
  speed = Number(event.target.value);
};

function validate(json) {
  const validTube = tube => Number.isFinite(tube?.rate) && tube.rate >= 0 &&
    Number.isFinite(tube.offset) && tube.offset >= 0 && tube.offset < 1;
  for (const [zone, count] of [['dedicated', 5], ['mobile', 2]]) {
    const tubes = json?.[zone];
    if (!Array.isArray(tubes) || tubes.length !== count || !tubes.every(validTube)) {
      throw new Error('Invalid flow data');
    }
  }
  return [...json.dedicated, ...json.mobile];
}

let noticeTimer;
async function loadData() {
  reload.disabled = true;
  clearTimeout(noticeTimer);
  const notice = find('notice');
  notice.textContent = '';
  try {
    const response = await fetch('./public/data/flow-rates.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Data unavailable');
    const config = validate(await response.json());
    const initial = !data;
    data = config;
    toggle.disabled = reset.disabled = false;
    find('status').className = 'ready';
    find('status').textContent = 'Data loaded';
    if (initial) setPlaying(true);
    else {
      syncClock();
      notice.textContent = 'Flow data reloaded';
      noticeTimer = setTimeout(() => notice.textContent = '', 2500);
    }
  } catch {
    if (!data) find('status').textContent = 'Data error';
    notice.textContent = data ? 'Reload failed. Keeping current flow data.' : 'Cannot load flow-rates.json. Try Reload Data.';
  } finally {
    reload.disabled = false;
  }
}

reload.onclick = loadData;
loadData();
find('fit').onclick = room.fit;
find('zoomIn').onclick = () => room.zoom(1.2);
find('zoomOut').onclick = () => room.zoom(1 / 1.2);
find('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
document.querySelectorAll('svg:not(.logo)').forEach(icon => icon.setAttribute('viewBox', '0 0 24 24'));

function frame() {
  const now = performance.now();
  if (playing) seek(elapsed(now));
  room.render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
