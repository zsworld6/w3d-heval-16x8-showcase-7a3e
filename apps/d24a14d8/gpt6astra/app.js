import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

const $ = id => document.getElementById(id);
const duration = 20;
const state = { time: 0, speed: 1, isolevel: 1.2, playing: false };
const container = $('scene');
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
catch (error) { $('webgl-error').hidden = false; throw error; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0xf3f4ef, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
container.appendChild(renderer.domElement);
renderer.domElement.setAttribute('aria-label', 'Orbital metaball isosurface in a three-dimensional sampling volume');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 3.5;
controls.maxDistance = 12;
controls.enablePan = false;
function resetCamera() {
  camera.position.set(3.9, 2.65, 4.7);
  controls.target.set(0, 0.12, 0);
  controls.update();
}
resetCamera();
scene.add(new THREE.HemisphereLight(0xf4fff9, 0x4e6a51, 2.3));
const key = new THREE.DirectionalLight(0xffffff, 4.5); key.position.set(-3, 5, 4); scene.add(key);
const fill = new THREE.DirectionalLight(0x9affdf, 2.3); fill.position.set(3, 1, -3); scene.add(fill);
const rim = new THREE.DirectionalLight(0xf3ffe1, 2.8); rim.position.set(0, 4, -4); scene.add(rim);
const material = new THREE.MeshStandardMaterial({ color: 0x058c72, metalness: 0.35, roughness: 0.23, side: THREE.DoubleSide });
const resolution = 40;
const extractor = new MarchingCubes(resolution, material, false, false, 30000);
const surface = new THREE.Mesh(new THREE.BufferGeometry(), material);
scene.add(surface);
const cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2, 2, 2)), new THREE.LineBasicMaterial({ color: 0xa2b4a1, transparent: true, opacity: 0.38 }));
scene.add(cage);
const grid = new THREE.GridHelper(4, 20, 0xb9c5b3, 0xd9dfd2);
grid.position.y = -1.025;
grid.material.transparent = true; grid.material.opacity = 0.65;
scene.add(grid);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0xe9ede3, transparent: true, opacity: 0.35, depthWrite: false }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -1.03; scene.add(floor);

function rebuild() {
  const phase = state.time / duration * Math.PI * 2;
  const centers = [
    [0.30 * Math.cos(phase), 0.35 + 0.10 * Math.sin(phase), 0.19 * Math.sin(phase)],
    [-0.32 * Math.cos(phase + 0.4), 0.12 * Math.sin(phase + 1), 0.28 * Math.sin(phase + 0.7)],
    [0.32 * Math.cos(phase + 1.2), -0.36, 0.27 * Math.sin(phase + 1.2)],
    [0.39 * Math.sin(phase + 0.5), 0.05, -0.30 * Math.cos(phase + 0.5)],
    [-0.26 * Math.cos(phase + 0.6), -0.35 * Math.sin(phase + 1.1), -0.28 * Math.cos(phase)]
  ];
  extractor.reset();
  extractor.isolation = state.isolevel;
  // Sample the bounded scalar field. The addon linearly interpolates edge crossings.
  let index = 0;
  for (let z = 0; z < resolution; z++) {
    const pz = z / resolution * 2 - 1;
    for (let y = 0; y < resolution; y++) {
      const py = y / resolution * 2 - 1;
      for (let x = 0; x < resolution; x++, index++) {
        const px = x / resolution * 2 - 1;
        let density = 0;
        for (const c of centers) density += 0.062 / ((px-c[0])**2 + (py-c[1])**2 + (pz-c[2])**2 + 0.012);
        extractor.field[index] = density;
      }
    }
  }
  extractor.update();
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const attribute = extractor.geometry.getAttribute(name);
    geometry.setAttribute(name, new THREE.BufferAttribute(attribute.array.slice(0, extractor.count * 3), 3));
  }
  geometry.computeBoundingSphere();
  const previous = surface.geometry;
  surface.geometry = geometry;
  previous.dispose();
  $('triangles').textContent = (extractor.count / 3).toLocaleString('en-US');
  $('time-output').innerHTML = `${state.time.toFixed(2).padStart(5, '0')} <span>s</span>`;
  $('metric-time').textContent = `${state.time.toFixed(2)} s`;
  $('timeline').value = state.time;
  $('timeline').style.background = `linear-gradient(to right, #00694f ${state.time/duration*100}%, #d9e0d4 ${state.time/duration*100}%)`;
}
function setPlaying(value) {
  state.playing = value;
  $('play-label').textContent = value ? 'Pause' : 'Play';
  $('play-icon').textContent = value ? 'Ⅱ' : '▶';
  $('play').setAttribute('aria-label', value ? 'Pause simulation' : 'Play simulation');
  $('state-label').textContent = value ? 'RUNNING' : 'PAUSED';
  $('scene-status').textContent = value ? 'SIMULATION RUNNING' : 'SIMULATION PAUSED';
}
function setSpeed(value) {
  state.speed = value;
  document.querySelectorAll('[data-speed]').forEach(button => {
    const selected = Number(button.dataset.speed) === value;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected);
  });
}
$('play').addEventListener('click', () => setPlaying(!state.playing));
$('step').addEventListener('click', () => { setPlaying(false); state.time = (state.time + 0.1) % duration; rebuild(); });
document.querySelectorAll('[data-speed]').forEach(button => button.addEventListener('click', () => setSpeed(Number(button.dataset.speed))));
$('timeline').addEventListener('input', event => { state.time = Number(event.target.value) % duration; rebuild(); });
$('isolevel').addEventListener('input', event => {
  const input = event.target;
  const value = input.valueAsNumber;
  const valid = input.value.trim() !== '' && Number.isFinite(value) && value >= 0.5 && value <= 3;
  input.setAttribute('aria-invalid', !valid);
  $('iso-error').textContent = valid ? '' : 'Enter a number between 0.5 and 3.0.';
  if (valid) { state.isolevel = value; rebuild(); }
});
$('reset').addEventListener('click', () => {
  setPlaying(false); setSpeed(1); state.time = 0; state.isolevel = 1.2;
  $('isolevel').value = '1.20'; $('isolevel').removeAttribute('aria-invalid'); $('iso-error').textContent = '';
  resetCamera(); rebuild();
});
function resize() {
  const { width, height } = container.getBoundingClientRect();
  renderer.setSize(width, height);
  camera.aspect = width / height;
  // Offset the optical center to leave space for the heading above the volume.
  camera.setViewOffset(width, height, 0, -height * (width < 500 ? 0.16 : 0.07), width, height);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(container);
resize(); rebuild(); setSpeed(1);
let previousTime = performance.now();
let accumulated = 0;
function animate(now) {
  const dt = Math.min((now - previousTime) / 1000, 0.1); previousTime = now;
  if (state.playing) {
    accumulated += dt;
    if (accumulated >= 1 / 30) { state.time = (state.time + accumulated * state.speed) % duration; accumulated = 0; rebuild(); }
  } else accumulated = 0;
  controls.update(); renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
window.addEventListener('pagehide', () => { surface.geometry.dispose(); extractor.geometry.dispose(); material.dispose(); controls.dispose(); renderer.dispose(); });
