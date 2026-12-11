import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x151f29);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(0, 1, 7);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.querySelector('#universe').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(1, 1, 1);
scene.add(light);
const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }));
scene.add(monolith);

// Seeded stars keep the background identical on every load.
let seed = 42;
function random() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
const stars = [];
for (let i = 0; i < 1600; i++) {
  const y = random() * 2 - 1, angle = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y);
  stars.push(180 * r * Math.cos(angle), 180 * y, 180 * r * Math.sin(angle));
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x91a7bb, size: 0.22, transparent: true, opacity: 0.65 })));
const loader = new THREE.TextureLoader();
function texture(name) { const map = loader.load(`./source/img/planets/${name}.jpg`); map.colorSpace = THREE.SRGBColorSpace; return map; }
const specs = [
  ['Mercury', .2, 2, 4.3, 'mercurymap', '#a8a398'],
  ['Venus', .4, 4, .8, 'venusmap', '#d2bd8c'],
  ['Earth', .5, 6, .6, 'earthmap', '#79a7ca'],
  ['Mars', .35, 8, .3, 'marsmap1k', '#c48268'],
  ['Jupiter', 1, 12, .1, 'jupitermap', '#cbb49b'],
  ['Saturn', .7, 16, .09, 'saturnmap', '#d5c59d'],
  ['Uranus', .7, 18, .07, 'uranusmap', '#8dc9cb'],
  ['Neptune', .7, 20, .05, 'neptunemap', '#688cda'],
];
const planets = specs.map(([name, size, radius, rate, map, color]) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), new THREE.MeshPhongMaterial({ map: texture(map) }));
  mesh.name = name;
  scene.add(mesh);
  if (name === 'Saturn' || name === 'Uranus') {
    const saturn = name === 'Saturn';
    const ring = new THREE.Mesh(new THREE.RingGeometry(saturn ? .9 : 1, saturn ? 1.3 : 1.1, saturn ? 30 : 31), new THREE.MeshLambertMaterial({ map: texture(saturn ? 'saturnringcolor' : 'uranusringcolour'), side: THREE.DoubleSide }));
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }
  const points = Array.from({ length: 192 }, (_, i) => new THREE.Vector3(Math.cos(i / 192 * Math.PI * 2) * radius, 0, Math.sin(i / 192 * Math.PI * 2) * radius));
  scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x57717f, transparent: true, opacity: .20 })));
  const li = document.createElement('li');
  li.innerHTML = `<i style="background:${color}"></i>${name}<small>${String(specs.findIndex(s => s[0] === name) + 1).padStart(2, '0')}</small>`;
  document.querySelector('#planet-list').appendChild(li);
  return { mesh, radius, rate, name };
});

const END = 120, STEP = .5;
let time = 0, speed = 1, playing = false, previousFrame = performance.now();
const input = document.querySelector('#time-input');
const slider = document.querySelector('#timeline-slider');
const error = document.querySelector('#time-error');
const speedSelect = document.querySelector('#speed');
function applyTime() {
  for (const { mesh, radius, rate, name } of planets) {
    mesh.position.set(Math.cos(time * rate) * radius, 0, Math.sin(time * rate) * radius);
    mesh.rotation.set(name === 'Venus' ? time * .6 : 0, name === 'Venus' ? 0 : time * .6, name === 'Uranus' ? Math.PI / 2 : 0);
  }
  slider.value = time;
  if (document.activeElement !== input) input.value = time.toFixed(2);
}
function setPlaying(value) {
  playing = value;
  previousFrame = performance.now();
  document.querySelector('#play-label').textContent = playing ? 'Pause' : 'Play';
  document.querySelector('#play-icon').textContent = playing ? 'Ⅱ' : '▶';
  document.querySelector('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  document.querySelector('#status').textContent = playing ? 'PLAYING' : time === END ? 'COMPLETE' : 'PAUSED';
  document.querySelector('#status-dot').classList.toggle('playing', playing);
}
function seek(value) {
  time = Math.max(0, Math.min(END, value));
  previousFrame = performance.now();
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  input.value = time.toFixed(2);
  applyTime();
  setPlaying(playing && time < END);
}
document.querySelector('#play').addEventListener('click', () => setPlaying(!playing && time < END));
document.querySelector('#step-back').addEventListener('click', () => seek(time - STEP));
document.querySelector('#step-forward').addEventListener('click', () => seek(time + STEP));
slider.addEventListener('input', () => seek(Number(slider.value)));
let inputEdited = false;
input.addEventListener('input', () => { inputEdited = true; });
function commitInput() {
  inputEdited = false;
  const raw = input.value.trim();
  const value = Number(raw);
  if (!raw || !Number.isFinite(value) || value < 0 || value > END) {
    input.value = time.toFixed(2);
    input.setAttribute('aria-invalid', 'true');
    error.textContent = 'Enter a number from 0 to 120 seconds.';
    return;
  }
  seek(value);
}
input.addEventListener('change', () => { if (inputEdited) commitInput(); });
input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); commitInput(); } });
speedSelect.addEventListener('change', () => { speed = Number(speedSelect.value); });
document.querySelector('#reset').addEventListener('click', () => {
  setPlaying(false); speed = 1; speedSelect.value = '1'; seek(0);
});
window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
applyTime();
function frame(now) {
  const delta = Math.max(0, (now - previousFrame) / 1000);
  previousFrame = now;
  if (playing) {
    time = Math.min(END, time + delta * speed);
    applyTime();
    if (time === END) setPlaying(false);
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
