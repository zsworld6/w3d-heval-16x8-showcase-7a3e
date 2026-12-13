import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const byId = id => document.getElementById(id);
const stage = byId('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
stage.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', 'Interactive three-dimensional metaball surface');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 40);
camera.position.set(1.28, 0.95, 3.12);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, -0.035, 0);
orbit.minDistance = 1.8;
orbit.maxDistance = 7;
orbit.enablePan = false;
orbit.update();
orbit.saveState();

const studio = new RoomEnvironment();
const generator = new THREE.PMREMGenerator(renderer);
const environment = generator.fromScene(studio, 0.035);
scene.environment = environment.texture;
studio.dispose();
generator.dispose();
function light(color, intensity, position) {
  const lamp = new THREE.DirectionalLight(color, intensity);
  lamp.position.set(...position);
  scene.add(lamp);
}
light(0xffe4ff, 3.2, [-2, 4, 3]);
light(0xe4b4ff, 2, [1, 3, -2]);
light(0xad86ff, 1.1, [-3, -0.4, 0]);
const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide,
  metalness: 0.62, roughness: 0.24, clearcoat: 0.48, clearcoatRoughness: 0.22, envMapIntensity: 1.05 });
const surface = new THREE.Mesh(new THREE.BufferGeometry(), material);
scene.add(surface);

const grid = new THREE.GridHelper(3.8, 38, 0x645575, 0x51485f);
grid.position.y = -0.73;
grid.material.transparent = true;
grid.material.opacity = 0.42;
grid.material.depthWrite = false;
scene.add(grid);
const box = new THREE.BoxGeometry(1.95, 1.48, 1.62);
const frame = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineDashedMaterial({ color: 0x908199, opacity: 0.23, transparent: true, dashSize: 0.016, gapSize: 0.018 }));
frame.computeLineDistances();
scene.add(frame);
box.dispose();
const corners = [];
for (const side of [-1, 1]) for (const height of [-1, 1]) for (const depth of [-1, 1]) {
  const point = [side * 0.975, height * 0.74, depth * 0.81];
  for (let axis = 0; axis < 3; axis++) {
    const end = [...point];
    end[axis] -= Math.sign(end[axis]) * 0.055;
    corners.push(...point, ...end);
  }
}
const marks = new THREE.BufferGeometry();
marks.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
scene.add(new THREE.LineSegments(marks, new THREE.LineBasicMaterial({ color: 0x8c7c9c, transparent: true, opacity: 0.57 })));
const shadowCanvas = document.createElement('canvas');
shadowCanvas.width = shadowCanvas.height = 128;
const context = shadowCanvas.getContext('2d');
const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 63);
gradient.addColorStop(0, 'rgba(7,3,14,.78)');
gradient.addColorStop(0.5, 'rgba(12,5,18,.46)');
gradient.addColorStop(1, 'rgba(12,5,18,0)');
context.fillStyle = gradient;
context.fillRect(0, 0, 128, 128);
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 1.45), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -0.726;
scene.add(shadow);

const resolution = 48;
const extractor = new MarchingCubes(resolution, material, false, false, 24000);
const sources = [[-0.31,0.32,-0.03,0.30],[0.22,0.24,-0.14,0.27],[0.42,-0.04,0.10,0.29],[-0.44,-0.15,0.13,0.31],[0.08,-0.32,0.17,0.315],[-0.025,0.015,-0.04,0.24]];
const axisSamples = Array.from({length:3}, () => new Float32Array(resolution));
const lowColor = new THREE.Color('#62329f');
const midColor = new THREE.Color('#b781e9');
const highColor = new THREE.Color('#edb3ed');
const color = new THREE.Color();
let time = 0, isolevel = 0.6, speed = 1, playing = false;
function rebuild() {
  extractor.field.fill(0);
  extractor.normal_cache.fill(0);
  const phase = time * Math.PI / 5;
  sources.forEach(([baseX, baseY, baseZ, radius], index) => {
    const twist = phase + index * 1.7;
    const center = [baseX + 0.095 * Math.cos(twist), baseY + 0.09 * Math.sin(twist), baseZ + 0.14 * Math.sin(phase + index * 2.2)];
    for (let axis = 0; axis < 3; axis++) for (let sample = 0; sample < resolution; sample++) {
      const offset = (sample * 2 / resolution - 1 - center[axis]) / radius;
      axisSamples[axis][sample] = Math.exp(-offset * offset);
    }
    let point = 0;
    for (let depth = 0; depth < resolution; depth++) for (let row = 0; row < resolution; row++) {
      const factor = 1.6 * axisSamples[2][depth] * axisSamples[1][row];
      for (let column = 0; column < resolution; column++) extractor.field[point++] += factor * axisSamples[0][column];
    }
  });
  extractor.isolation = isolevel;
  extractor.update();
  const geometry = new THREE.BufferGeometry();
  const length = extractor.count * 3;
  const positions = extractor.positionArray.slice(0, length);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(extractor.normalArray.slice(0, length), 3));
  geometry.normalizeNormals();
  const colors = new Float32Array(length);
  for (let offset = 0; offset < length; offset += 3) {
    const height = THREE.MathUtils.clamp(0.52 + positions[offset + 1] * 0.86 + positions[offset] * 0.31, 0, 1);
    if (height < 0.5) color.lerpColors(lowColor, midColor, height * 2);
    else color.lerpColors(midColor, highColor, height * 2 - 1);
    color.toArray(colors, offset);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const old = surface.geometry;
  surface.geometry = geometry;
  old.dispose();
  byId('triangles').textContent = (extractor.count / 3).toLocaleString('en-US');
  byId('time').innerHTML = `${time.toFixed(2)} <small>s</small>`;
  byId('timeout').textContent = `${time.toFixed(2)} s`;
  byId('timeline').value = time.toFixed(2);
  byId('timeline').style.setProperty('--pos', `${time * 10}%`);
  render();
}
function render() { renderer.render(scene, camera); }
orbit.addEventListener('change', render);
function resize() {
  const {width, height} = stage.getBoundingClientRect();
  camera.aspect = width / height;
  camera.fov = camera.aspect < 1.5 ? 37 : 30;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  render();
}
new ResizeObserver(resize).observe(stage);
let lastTick = performance.now();
function setPlaying(next) {
  playing = next;
  lastTick = performance.now();
  byId('toggle').querySelector('span').textContent = next ? 'Pause' : 'Play';
  byId('play-icon').setAttribute('href', next ? '#pause' : '#play');
  byId('state').innerHTML = `<i></i> ${next ? 'Playing' : 'Paused'}`;
  byId('state').classList.toggle('running', next);
}
function setSpeed(next) {
  speed = next;
  for (const button of byId('speeds').children) button.setAttribute('aria-pressed', Number(button.dataset.speed) === next);
}
byId('toggle').onclick = () => setPlaying(!playing);
byId('step').onclick = () => { setPlaying(false); time = (time + 0.1) % 10; rebuild(); };
for (const button of byId('speeds').children) button.onclick = () => setSpeed(Number(button.dataset.speed));
byId('timeline').oninput = event => { time = Number(event.target.value) % 10; lastTick = performance.now(); rebuild(); };
const level = byId('level');
function validateLevel() {
  const valid = Number.isFinite(level.valueAsNumber) && level.valueAsNumber >= 0.2 && level.valueAsNumber <= 1.5;
  level.setAttribute('aria-invalid', !valid);
  byId('hint').textContent = valid ? 'Range: 0.20 – 1.50' : 'Enter a value from 0.20 to 1.50';
  return valid;
}
level.oninput = validateLevel;
level.onchange = () => { if (validateLevel()) { isolevel = level.valueAsNumber; rebuild(); } };
level.onkeydown = event => { if (event.key === 'Enter') level.blur(); };
byId('reset').onclick = () => {
  setPlaying(false); setSpeed(1); time = 0; isolevel = 0.6;
  level.value = '0.60'; validateLevel(); orbit.reset(); rebuild();
};
function animate(now) {
  if (playing && now - lastTick >= 1000 / 30) {
    time = (time + (now - lastTick) / 1000 * speed) % 10;
    lastTick = now; rebuild();
  }
  requestAnimationFrame(animate);
}
resize(); rebuild(); requestAnimationFrame(animate);
