import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { surface, floor, rebuild } from './surface.js';

const find = selector => document.querySelector(selector);
for (let index = -4; index <= 4; index++) {
  const radius = Math.sqrt(400 - 19 * index * index);
  find('#logo').insertAdjacentHTML('beforeend', `<ellipse cx="${index*4.3}" rx="${radius*.44}" ry="${radius}"/>`);
}
if (navigator.maxTouchPoints) find('.hint span').textContent = 'Pinch';
const canvas = find('#scene');
const renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.add(surface, floor);
const camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,60);
camera.position.set(6,3,10);
const orbit = new OrbitControls(camera, canvas);
orbit.enablePan = false;
orbit.minZoom = .5;
orbit.maxZoom = 3;
orbit.saveState();
const orientation = camera.quaternion.clone();
const context = find('#axes').getContext('2d');
function render() {
  renderer.render(scene, camera);
  context.clearRect(0,0,180,180);
  context.font = '600 23px Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 3;
  const inverse = camera.quaternion.clone().invert();
  ['#ff96a1','#96eac8','#a7acff'].forEach((color,index) => {
    const axis = new THREE.Vector3().setComponent(index,1).applyQuaternion(inverse);
    context.strokeStyle = context.fillStyle = color;
    context.beginPath();
    context.moveTo(90,90);
    context.lineTo(90+52*axis.x,90-52*axis.y);
    context.stroke();
    context.fillText('XYZ'[index],90+74*axis.x,90-74*axis.y);
  });
}
orbit.addEventListener('change', render);
function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const area = find('main').getBoundingClientRect();
  const scale = Math.min(width/5.15, (area.height-40)/4.52);
  const center = area.top + scrollY + area.height/2 - 22;
  renderer.setSize(width,height,false);
  camera.left = -width/(2*scale);
  camera.right = -camera.left;
  camera.top = height/(2*scale);
  camera.bottom = -camera.top;
  camera.setViewOffset(width,height,0,height/2-center,width,height);
  render();
}
new ResizeObserver(resize).observe(find('main'));

const timeline = find('#time');
const field = find('#level');
const duration = Number(timeline.max);
let time = 0;
let level = 1;
let speed = 1;
let playing = false;
let frame;
let last;

function update() {
  const count = rebuild(time * 2 * Math.PI / duration, level, orientation);
  find('#count').textContent = count.toLocaleString('en-US');
  find('#readout').value = `${time.toFixed(2)} s`;
  timeline.value = time;
  timeline.style.setProperty('--progress', `${100*time/duration}%`);
  render();
}
function tick(now) {
  time = (time + Math.max(0,now-last)*speed/1000) % duration;
  last = now;
  update();
  frame = requestAnimationFrame(tick);
}
function play(active) {
  playing = active;
  cancelAnimationFrame(frame);
  if (playing) {
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  find('#status').textContent = playing ? 'Playing' : 'Paused';
  find('#status').classList.toggle('running',playing);
  find('#play span').textContent = playing ? 'Pause' : 'Play';
  find('#symbol').setAttribute('d',playing ? 'M6 5h3v14H6zM15 5h3v14h-3z' : 'M6 4v16l13-8Z');
}
find('#play').onclick = () => play(!playing);
find('#step').onclick = () => {
  play(false);
  time = Math.round((time + .1) * 1000) / 1000 % duration;
  update();
};
timeline.oninput = () => {
  time = timeline.valueAsNumber;
  last = performance.now();
  update();
};
const speeds = document.querySelectorAll('#speed button');
function setSpeed(value) {
  speed = value;
  speeds.forEach(button => button.setAttribute('aria-pressed',parseFloat(button.textContent) === value));
}
speeds.forEach(button => button.onclick = () => setSpeed(parseFloat(button.textContent)));

function showLevel() {
  field.value = level.toFixed(2);
  field.removeAttribute('aria-invalid');
  find('#error').hidden = true;
}
function commitLevel() {
  const text = field.value.trim();
  const value = Number(text);
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text) || value < .5 || value > 2) {
    find('#error').hidden = false;
    field.setAttribute('aria-invalid','true');
    return;
  }
  level = Number(value.toFixed(2));
  showLevel();
  update();
}
field.onchange = commitLevel;
field.onkeydown = event => {
  if (event.key === 'Enter') field.blur();
  if (event.key === 'Escape') showLevel();
};
function adjust(delta) {
  level = Number(THREE.MathUtils.clamp(level+delta,.5,2).toFixed(2));
  showLevel();
  update();
}
find('#less').onclick = () => adjust(-.05);
find('#more').onclick = () => adjust(.05);
find('#reset').onclick = () => {
  play(false);
  setSpeed(1);
  time = 0;
  level = 1;
  showLevel();
  orbit.reset();
  update();
};
find('#fullscreen').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
if (!document.fullscreenEnabled) find('#fullscreen').style.display = 'none';
resize();
update();
