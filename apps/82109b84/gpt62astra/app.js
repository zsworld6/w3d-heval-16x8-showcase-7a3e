import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = id => document.getElementById(id);
const host = byId('scene');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
camera.position.set(0, 1, 7);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
host.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.update();

const loader = new THREE.TextureLoader();
function texture(path) {
  const image = loader.load(`./source/img/${path}`);
  image.colorSpace = THREE.SRGBColorSpace;
  return image;
}
const sides = ['right', 'left', 'up', 'down', 'front', 'back'];
scene.add(new THREE.Mesh(new THREE.BoxGeometry(400, 400, 400), sides.map(side => new THREE.MeshBasicMaterial({
  side: THREE.DoubleSide, color: 0x706574, map: texture(`dispair ridge/dispair-ridge_${side}.png`)
}))));
let seed = 17813;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
const stars = [];
for (let index = 0; index < 4200; index++) {
  const height = random() * 2 - 1;
  const angle = random() * Math.PI * 2;
  const radial = 160 * Math.sqrt(1 - height * height);
  stars.push(radial * Math.cos(angle), height * 160, radial * Math.sin(angle));
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xcac6c7, size: 1, sizeAttenuation: false, transparent: true, opacity: 0.64 })));
const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }));
monolith.add(new THREE.LineSegments(new THREE.EdgesGeometry(monolith.geometry), new THREE.LineBasicMaterial({ color: 0x696169 })));
scene.add(monolith);
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(1, 1, 1);
scene.add(light);

const markers = [];
function marker(name, object, radius, core = false) {
  const element = document.createElement('span');
  element.className = `label${core ? ' core' : ''}`;
  element.textContent = name;
  byId('labels').append(element);
  markers.push({ element, object, radius, name });
}
marker('Monolith', monolith, 1, true);
const specifications = [
  ['Mercury', 0.2, 2, 4.3, 2.67, 'mercurymap'],
  ['Venus', 0.4, 4, 0.8, -1.10, 'venusmap'],
  ['Earth', 0.5, 6, 0.6, 2.52, 'earthmap'],
  ['Mars', 0.35, 8, 0.3, -2.32, 'marsmap1k'],
  ['Jupiter', 1, 12, 0.1, -0.13, 'jupitermap'],
  ['Saturn', 0.7, 16, 0.09, -2.85, 'saturnmap'],
  ['Uranus', 0.7, 18, 0.07, -0.68, 'uranusmap'],
  ['Neptune', 0.7, 20, 0.05, -1.80, 'neptunemap']
];
const planets = specifications.map(([name, size, radius, rate, phase, map]) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), new THREE.MeshPhongMaterial({ map: texture(`planets/${map}.jpg`), shininess: 6 }));
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.add(mesh);
  scene.add(pivot);
  if (name === 'Saturn' || name === 'Uranus') {
    const saturn = name === 'Saturn';
    const geometry = saturn ? new THREE.RingGeometry(0.9, 1.3, 30) : new THREE.RingGeometry(1, 1.1, 31);
    const ring = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: texture(`planets/${saturn ? 'saturnringcolor' : 'uranusringcolour'}.jpg`), side: THREE.DoubleSide }));
    ring.rotation.x = Math.PI / 2;
    pivot.add(ring);
    if (!saturn) pivot.rotation.z = Math.PI / 2;
  }
  const path = Array.from({ length: 360 }, (_, index) => {
    const angle = index * Math.PI / 180;
    return new THREE.Vector3(radius * Math.cos(angle), 0, radius * Math.sin(angle));
  });
  scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(path), new THREE.LineBasicMaterial({ color: 0xaa998e, transparent: true, opacity: 0.32 })));
  marker(name, pivot, size);
  return { pivot, mesh, radius, rate, phase, axis: name === 'Venus' ? 'x' : 'y' };
});

const end = 120;
const increment = 0.25;
const timeline = byId('timeline');
const input = byId('time');
let time = 0;
let playing = false;
let previous = performance.now();
let editing = false;
function setPlaying(value) {
  playing = value;
  previous = performance.now();
  byId('play').querySelector('span').textContent = playing ? 'Pause' : 'Play';
  byId('play').querySelector('use').setAttribute('href', playing ? '#pauseicon' : '#playicon');
  byId('state').textContent = playing ? 'Playing' : 'Paused';
  byId('state').classList.toggle('running', playing);
}
function setTime(value) {
  time = THREE.MathUtils.clamp(value, 0, end);
  for (const planet of planets) {
    const angle = planet.phase + planet.rate * time;
    planet.pivot.position.set(planet.radius * Math.cos(angle), 0, planet.radius * Math.sin(angle));
    planet.mesh.rotation[planet.axis] = 0.6 * time;
  }
  if (!editing) input.value = time.toFixed(2);
  timeline.value = time;
  timeline.style.setProperty('--percent', `${100 * time / end}%`);
  byId('readout').firstChild.data = `${time.toFixed(2)} `;
  if (time === end && playing) setPlaying(false);
}
function seek(value) {
  byId('error').textContent = '';
  input.removeAttribute('aria-invalid');
  previous = performance.now();
  setTime(value);
  scene.updateMatrixWorld();
}
byId('play').onclick = () => {
  if (!playing && time === end) seek(0);
  setPlaying(!playing);
};
for (const [id, sign] of [['prev', -1], ['next', 1]]) {
  byId(id).onclick = () => { setPlaying(false); seek(time + sign * increment); };
}
byId('reset').onclick = () => {
  setPlaying(false);
  byId('speed').value = '1';
  seek(0);
};
timeline.oninput = () => seek(Number(timeline.value));
input.oninput = () => { editing = true; };
function commit() {
  if (!editing) return;
  editing = false;
  const text = input.value.trim();
  const value = Number(text);
  if (!text || !Number.isFinite(value) || value < 0 || value > end) {
    input.value = time.toFixed(2);
    input.setAttribute('aria-invalid', 'true');
    byId('error').textContent = 'Enter a time between 0 and 120 seconds.';
  } else seek(value);
}
input.onchange = commit;
input.onblur = commit;
input.onkeydown = event => { if (event.key === 'Enter') { commit(); input.blur(); } };
function resize() {
  camera.aspect = host.clientWidth / host.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(host.clientWidth, host.clientHeight, false);
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(host);
const projected = new THREE.Vector3();
function placeLabels() {
  const width = host.clientWidth;
  const height = host.clientHeight;
  const occupied = [];
  for (const { element, object, radius, name } of markers) {
    projected.copy(object.position);
    projected.y += radius + 0.16;
    projected.project(camera);
    const left = (projected.x + 1) * width / 2 + 3;
    const top = (1 - projected.y) * height / 2 - 11;
    const right = left + 24 + name.length * 6.5;
    const visible = projected.z > -1 && projected.z < 1 && left > 4 && right < width && top > 46 && top < height - 35 && !occupied.some(box => Math.abs(box.top - top) < 15 && box.right + 4 > left && box.left < right + 4);
    element.hidden = !visible;
    if (visible) {
      occupied.push({ left, top, right });
      element.style.transform = `translate(${left}px,${top}px)`;
    }
  }
}
resize();
setTime(0);
renderer.setAnimationLoop(now => {
  if (playing) setTime(time + Math.max(0, now - previous) / 1000 * Number(byId('speed').value));
  previous = now;
  renderer.render(scene, camera);
  placeLabels();
});
