import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.querySelector('#scene').appendChild(renderer.domElement);
camera.position.set(0, 1, 7);
const controls = new OrbitControls(camera, renderer.domElement);
const loader = new THREE.TextureLoader();
scene.background = new THREE.CubeTextureLoader().load(['right', 'left', 'up', 'down', 'front', 'back'].map(face => `./source/img/dispair ridge/dispair-ridge_${face}.png`));
const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }));
scene.add(monolith);
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(1, 1, 1);
scene.add(light);
const definitions = [
  ['mercury', 0.2, 2, 4.3, 'mercurymap.jpg'], ['venus', 0.4, 4, 0.8, 'venusmap.jpg'],
  ['earth', 0.5, 6, 0.6, 'earthmap.jpg'], ['mars', 0.35, 8, 0.3, 'marsmap1k.jpg'],
  ['jupiter', 1, 12, 0.1, 'jupitermap.jpg'], ['saturn', 0.7, 16, 0.09, 'saturnmap.jpg'],
  ['uranus', 0.7, 18, 0.07, 'uranusmap.jpg'], ['neptune', 0.7, 20, 0.05, 'neptunemap.jpg']
];
const planets = definitions.map(([name, size, radius, speed, texture]) => {
  const map = loader.load(`./source/img/planets/${texture}`);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), new THREE.MeshPhongMaterial({ map }));
  mesh.name = name;
  if (name === 'saturn' || name === 'uranus') {
    const saturn = name === 'saturn';
    const ringMap = loader.load(`./source/img/planets/${saturn ? 'saturnringcolor.jpg' : 'uranusringcolour.jpg'}`);
    ringMap.colorSpace = THREE.SRGBColorSpace;
    const ring = new THREE.Mesh(new THREE.RingGeometry(saturn ? 0.9 : 1, saturn ? 1.3 : 1.1, saturn ? 30 : 31), new THREE.MeshLambertMaterial({ map: ringMap, side: THREE.DoubleSide }));
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }
  scene.add(mesh);
  const points = [];
  for (let index = 0; index <= 256; index++) {
    const angle = index / 256 * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, -0.02, Math.sin(angle) * radius));
  }
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0xa8c6ae, transparent: true, opacity: 0.16 })));
  return { name, mesh, radius, speed };
});
const end = 1000, step = 1;
let time = 0, playing = false, lastFrame = null;
const slider = document.querySelector('#timeline'), timeInput = document.querySelector('#time'), speedInput = document.querySelector('#speed'), error = document.querySelector('#error'), playButton = document.querySelector('#play');
function updateTransforms() {
  for (const planet of planets) {
    const angle = time * planet.speed;
    planet.mesh.position.set(Math.cos(angle) * planet.radius, 0, Math.sin(angle) * planet.radius);
    planet.mesh.rotation.set(planet.name === 'venus' ? time * 0.6 : 0, planet.name === 'venus' ? 0 : time * 0.6, planet.name === 'uranus' ? Math.PI / 2 : 0);
  }
}
function displayTime() {
  slider.value = time;
  slider.style.background = `linear-gradient(to right, #c8e6a6 ${time / end * 100}%, #536359 ${time / end * 100}%)`;
  if (document.activeElement !== timeInput) timeInput.value = time.toFixed(2);
}
function seek(value) {
  time = Math.max(0, Math.min(end, value));
  updateTransforms();
  displayTime();
  if (time >= end && playing) setPlaying(false);
}
function setPlaying(value) {
  playing = value;
  lastFrame = null;
  document.querySelector('#status').textContent = playing ? 'PLAYING' : 'PAUSED';
  document.querySelector('#play-icon').textContent = playing ? '❚❚' : '▶';
  playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  playButton.title = playing ? 'Pause' : 'Play';
}
playButton.addEventListener('click', () => setPlaying(!playing && time < end));
document.querySelector('#back').addEventListener('click', () => seek(time - step));
document.querySelector('#forward').addEventListener('click', () => seek(time + step));
document.querySelector('#reset').addEventListener('click', () => { setPlaying(false); speedInput.value = '1'; error.textContent = ''; timeInput.value = '0.00'; seek(0); });
slider.addEventListener('input', () => { error.textContent = ''; seek(Number(slider.value)); });
function commitTime() {
  const raw = timeInput.value.trim(), value = Number(raw);
  if (!raw || !Number.isFinite(value) || value < 0 || value > end) {
    timeInput.value = time.toFixed(2);
    error.textContent = `Enter a time from 0 to ${end} seconds.`;
    return;
  }
  error.textContent = '';
  seek(value);
  timeInput.value = time.toFixed(2);
}
timeInput.addEventListener('change', commitTime);
timeInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); commitTime(); } });
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
function animate(timestamp) {
  requestAnimationFrame(animate);
  if (playing && lastFrame !== null) seek(time + (timestamp - lastFrame) / 1000 * Number(speedInput.value));
  lastFrame = playing ? timestamp : null;
  controls.update();
  renderer.render(scene, camera);
}
seek(0);
requestAnimationFrame(animate);
