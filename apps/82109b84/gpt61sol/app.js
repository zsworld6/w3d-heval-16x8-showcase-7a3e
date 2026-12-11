import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080c0f);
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

// Seeded stars remain identical across reloads, without remote assets.
let seed = 1937;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const stars = [];
for (let i = 0; i < 1800; i++) {
  const y = random() * 2 - 1, a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - y * y) * 180;
  stars.push(Math.cos(a) * r, y * 180, Math.sin(a) * r);
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0x8caaa9, size: 0.16, transparent: true, opacity: 0.65 })));
const loader = new THREE.TextureLoader();
const texture = name => { const map = loader.load(`./source/img/planets/${name}.jpg`); map.colorSpace = THREE.SRGBColorSpace; return map; };
const definitions = [
  ['Mercury', .2, 2, 4.3, 'mercurymap'],
  ['Venus', .4, 4, .8, 'venusmap'],
  ['Earth', .5, 6, .6, 'earthmap'],
  ['Mars', .35, 8, .3, 'marsmap1k'],
  ['Jupiter', 1, 12, .1, 'jupitermap'],
  ['Saturn', .7, 16, .09, 'saturnmap'],
  ['Uranus', .7, 18, .07, 'uranusmap'],
  ['Neptune', .7, 20, .05, 'neptunemap']
];
const planets = definitions.map(([name, radius, orbit, rate, map]) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32), new THREE.MeshPhongMaterial({ map: texture(map) }));
  mesh.name = name;
  scene.add(mesh);
  if (name === 'Saturn' || name === 'Uranus') {
    const saturn = name === 'Saturn';
    const ring = new THREE.Mesh(new THREE.RingGeometry(saturn ? .9 : 1, saturn ? 1.3 : 1.1, saturn ? 30 : 31), new THREE.MeshLambertMaterial({ map: texture(saturn ? 'saturnringcolor' : 'uranusringcolour'), side: THREE.DoubleSide }));
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }
  const points = Array.from({ length: 193 }, (_, i) => new THREE.Vector3(Math.cos(i / 192 * Math.PI * 2) * orbit, 0, Math.sin(i / 192 * Math.PI * 2) * orbit));
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x516464, transparent: true, opacity: .22 })));
  return { mesh, orbit, rate, name };
});

const input = document.querySelector('#time');
const slider = document.querySelector('#timeline');
const speed = document.querySelector('#speed');
const error = document.querySelector('#error');
let time = 0, playing = false, previousFrame;
const END = 120;
function renderTime() {
  // Every transform is an absolute function of the single simulation time.
  for (const { mesh, orbit, rate, name } of planets) {
    mesh.position.set(Math.cos(time * rate) * orbit, 0, Math.sin(time * rate) * orbit);
    mesh.rotation.set(name === 'Venus' ? time * .6 : 0, name === 'Venus' ? 0 : time * .6, name === 'Uranus' ? Math.PI / 2 : 0);
  }
  slider.value = time;
  if (document.activeElement !== input) input.value = time.toFixed(2);
  renderer.render(scene, camera);
}
function setPlaying(value) {
  playing = value;
  document.querySelector('#status').textContent = playing ? 'Playing' : time === END ? 'Complete' : 'Paused';
  document.querySelector('#play-label').textContent = playing ? 'Pause' : 'Play';
  document.querySelector('#play-icon').textContent = playing ? 'Ⅱ' : '▶';
  document.querySelector('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  document.querySelector('#play').title = playing ? 'Pause' : 'Play';
}
function seek(value) {
  time = Math.max(0, Math.min(END, value));
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  input.value = time.toFixed(2);
  if (time === END) setPlaying(false);
  else setPlaying(playing);
  renderTime();
}
document.querySelector('#play').onclick = () => { if (time < END) setPlaying(!playing); };
document.querySelector('#back').onclick = () => seek(time - 1);
document.querySelector('#forward').onclick = () => seek(time + 1);
document.querySelector('#reset').onclick = () => { setPlaying(false); speed.value = '1'; seek(0); };
slider.addEventListener('input', () => seek(Number(slider.value)));
let inputDirty = false;
input.addEventListener('input', () => { inputDirty = true; });
function commitInput() {
  if (!inputDirty) return;
  inputDirty = false;
  const raw = input.value.trim();
  const value = Number(raw);
  if (!raw || !Number.isFinite(value) || value < 0 || value > END) {
    input.value = time.toFixed(2);
    input.setAttribute('aria-invalid', 'true');
    error.textContent = 'Enter a time from 0 to 120 seconds.';
    return;
  }
  seek(value);
}
input.addEventListener('change', commitInput);
input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); commitInput(); } });
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
function frame(stamp) {
  const delta = previousFrame === undefined ? 0 : (stamp - previousFrame) / 1000;
  previousFrame = stamp;
  if (playing) {
    time = Math.min(END, time + delta * Number(speed.value));
    if (time === END) setPlaying(false);
  }
  controls.update();
  renderTime();
  requestAnimationFrame(frame);
}
renderTime();
requestAnimationFrame(frame);
