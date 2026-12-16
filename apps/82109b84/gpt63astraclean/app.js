import { updateScene } from './scene.js';

const element = id => document.getElementById(id);
const slider = element('timeline');
const limit = Number(slider.max);
const time = element('time');
const speed = element('speed');
const play = element('play');
const playIcon = play.querySelector('path');
const triangle = playIcon.getAttribute('d');
const error = element('error');
let seconds = 0;
let frame = null;
let previous;

function playing(active) {
  cancelAnimationFrame(frame);
  previous = performance.now();
  frame = active ? requestAnimationFrame(advance) : null;
  play.title = active ? 'Pause' : 'Play';
  play.setAttribute('aria-label', play.title);
  playIcon.setAttribute('d', active ? 'M5 4h5v16H5zm9 0h5v16h-5z' : triangle);
  element('status').textContent = active ? 'Playing' : 'Paused';
  element('status').classList.toggle('playing', active);
}

function seek(value) {
  seconds = Math.max(0, Math.min(value, limit));
  updateScene(seconds);
  time.value = seconds.toFixed(2);
  slider.value = seconds;
  slider.style.setProperty('--progress', `${100 * seconds / limit}%`);
  if (seconds === limit) playing(false);
}

function advance(now) {
  const elapsed = Math.max(0, now - previous);
  previous = now;
  seek(seconds + elapsed * Number(speed.value) / 1000);
  if (frame !== null) frame = requestAnimationFrame(advance);
}

function manualSeek(value) {
  error.textContent = '';
  seek(value);
}

play.onclick = () => {
  if (seconds === limit) manualSeek(0);
  playing(frame === null);
};
element('reset').onclick = () => {
  playing(false);
  speed.value = '1';
  manualSeek(0);
};
function step(delta) {
  playing(false);
  manualSeek(Number((seconds + delta).toFixed(12)));
}
element('back').onclick = () => step(-0.1);
element('forward').onclick = () => step(0.1);
slider.oninput = () => manualSeek(slider.valueAsNumber);
time.onfocus = () => {
  playing(false);
  time.select();
};
let pendingEntry = false;
time.oninput = () => { pendingEntry = true; };
function commitTime() {
  pendingEntry = false;
  const raw = time.value.trim();
  const value = Number(raw);
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !(value >= 0 && value <= limit)) {
    time.value = seconds.toFixed(2);
    error.textContent = `Enter a number from 0 to ${limit} seconds.`;
    return;
  }
  manualSeek(value);
}
time.onchange = commitTime;
time.onblur = () => {
  if (pendingEntry) commitTime();
};
time.onkeydown = event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    time.blur();
  }
};
element('tags').onclick = event => {
  const labels = element('labels');
  labels.hidden = !labels.hidden;
  event.currentTarget.setAttribute('aria-pressed', String(!labels.hidden));
};
element('fullscreen').hidden = !document.fullscreenEnabled;
element('fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
if (matchMedia('(pointer: coarse)').matches) element('zoom').textContent = 'Pinch';
seek(0);
