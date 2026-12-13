import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildSurface, PERIOD } from './field.js';

const $ = id => document.getElementById(id);
const stage = $('stage');
const timeline = $('timeline');
const levelInput = $('isolevel');
const levelMessage = $('level-message');
const timeText = $('time').firstChild;
const triangleOutput = $('triangles');
const playButton = $('play');
const speedButtons = [...document.querySelectorAll('[data-speed]')];
const numberFormat = new Intl.NumberFormat('en-US');
const defaultLevel = 1;
const minLevel = 0.6;
const maxLevel = 2;
const stepSize = 1 / 30;
const fieldHint = levelMessage.textContent;
const homePosition = new THREE.Vector3(3.85, 2.65, 6.48);
const homeTarget = new THREE.Vector3(0, -0.12, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 55);
camera.position.copy(homePosition);
camera.lookAt(homeTarget);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
} catch {
  $('viewport-error').hidden = false;
}

const surface = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({
  color: '#37b491', roughness: 0.31, metalness: 0.21, clearcoat: 0.46,
  clearcoatRoughness: 0.27, side: THREE.DoubleSide,
}));
scene.add(surface);

scene.add(new THREE.HemisphereLight(0xbfffe9, 0x235256, 1.65));
function addLight(color, intensity, position) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  scene.add(light);
}
addLight(0xfff4db, 3.0, [-3.5, 6, 5]);
addLight(0x6affdc, 2.6, [1.0, 3.0, -5.5]);
addLight(0x95dbff, 0.85, [5, 0, 2]);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, extensions: { derivatives: true },
  vertexShader: `
    varying vec2 groundPoint;
    void main() {
      groundPoint = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 groundPoint;
    float grid(vec2 point, float scale) {
      vec2 cell = point / scale;
      vec2 width = max(fwidth(cell), vec2(0.0001));
      vec2 line = abs(fract(cell + 0.5) - 0.5) / width;
      return (1.0 - min(min(line.x, line.y), 1.0)) * (1.0 - smoothstep(0.22, 0.65, max(width.x, width.y)));
    }
    void main() {
      float distance = length(groundPoint);
      float fade = 1.0 - smoothstep(3.2, 14.0, distance);
      float lines = max(grid(groundPoint, 0.5) * 0.22, grid(groundPoint, 2.0) * 0.43) * fade;
      float shadow = exp(-dot(groundPoint * vec2(0.60, 0.83), groundPoint * vec2(0.60, 0.83)));
      gl_FragColor = vec4(mix(vec3(0.029, 0.073, 0.073), vec3(0.28, 0.54, 0.49), lines / (lines + shadow * 0.58 + 0.0001)), max(shadow * 0.48, lines));
    }
  `,
}));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -2.02;
scene.add(ground);

const axes = ['x', 'y', 'z'].map((letter, index) => {
  const group = $(`axis-${letter}`);
  const direction = new THREE.Vector3().setComponent(index, 1);
  return { direction, line: group.querySelector('line'), label: group.querySelector('text') };
});
const reverseCamera = new THREE.Quaternion();
const projectedAxis = new THREE.Vector3();

function drawAxes() {
  reverseCamera.copy(camera.quaternion).invert();
  for (const { direction, line, label } of axes) {
    projectedAxis.copy(direction).applyQuaternion(reverseCamera);
    line.setAttribute('x2', 39 + projectedAxis.x * 20);
    line.setAttribute('y2', 39 - projectedAxis.y * 20);
    label.setAttribute('x', 39 + projectedAxis.x * 29);
    label.setAttribute('y', 39 - projectedAxis.y * 29);
  }
}

let time = 0;
let level = defaultLevel;
let speed = 1;
let playing = false;
let frameRequest = 0;
let lastFrame = null;
let lastBuild = 0;
let needsSurface = true;
let controls;

function renderFrame(timestamp) {
  frameRequest = 0;
  if (playing) {
    if (lastFrame !== null) time = (time + Math.min((timestamp - lastFrame) / 1000, 0.15) * speed) % PERIOD;
    lastFrame = timestamp;
    if (timestamp - lastBuild >= 30) needsSurface = true;
  }

  if (needsSurface) {
    const geometry = buildSurface(time, level);
    const previous = surface.geometry;
    surface.geometry = geometry;
    previous.dispose();
    triangleOutput.value = numberFormat.format(geometry.attributes.position.count / 3);
    timeText.nodeValue = time.toFixed(2);
    timeline.value = time;
    timeline.setAttribute('aria-valuetext', `${time.toFixed(2)} seconds`);
    timeline.style.setProperty('--progress', `${(time / PERIOD) * 100}%`);
    needsSurface = false;
    lastBuild = timestamp;
  }

  if (renderer) {
    renderer.render(scene, camera);
    drawAxes();
  }
  if (playing) invalidate();
}

function invalidate() {
  if (!frameRequest) frameRequest = requestAnimationFrame(renderFrame);
}

function rebuild() {
  needsSurface = true;
  invalidate();
}

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.domElement.setAttribute('aria-label', 'Interactive three-dimensional metaball surface');
  stage.prepend(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(homeTarget);
  controls.minDistance = 3;
  controls.maxDistance = 20;
  controls.maxPolarAngle = Math.PI * 0.54;
  controls.update();
  controls.saveState();
  controls.addEventListener('change', invalidate);
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  }).observe(stage);
}

function setPlaying(value) {
  playing = value;
  lastFrame = null;
  playButton.querySelector('span').textContent = playing ? 'Pause' : 'Play';
  playButton.querySelector('use').setAttribute('href', playing ? '#pause-icon' : '#play-icon');
  $('status').classList.toggle('running', playing);
  $('status-text').textContent = playing ? 'Playing' : 'Paused';
  rebuild();
}

function setSpeed(value) {
  speed = value;
  for (const button of speedButtons) button.setAttribute('aria-pressed', Number(button.dataset.speed) === speed);
}

function setLevelError(message = '') {
  levelMessage.textContent = message || fieldHint;
  levelMessage.classList.toggle('error', Boolean(message));
  if (message) levelInput.setAttribute('aria-invalid', 'true');
  else levelInput.removeAttribute('aria-invalid');
}

playButton.addEventListener('click', () => setPlaying(!playing));
$('step').addEventListener('click', () => {
  setPlaying(false);
  time = (time + stepSize) % PERIOD;
  rebuild();
});
for (const button of speedButtons) button.addEventListener('click', () => setSpeed(Number(button.dataset.speed)));

timeline.addEventListener('input', () => {
  time = Number(timeline.value);
  lastFrame = null;
  rebuild();
});

$('isolevel-form').addEventListener('submit', event => {
  event.preventDefault();
  const input = levelInput.value.trim();
  const candidate = Number(input);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(input) || !Number.isFinite(candidate)) {
    setLevelError('Enter a numeric isolevel.');
    return;
  }
  if (candidate < minLevel || candidate > maxLevel) {
    setLevelError('Enter a value from 0.60 to 2.00.');
    return;
  }
  setLevelError();
  level = candidate;
  rebuild();
});

$('reset').addEventListener('click', () => {
  time = 0;
  level = defaultLevel;
  levelInput.value = defaultLevel.toFixed(2);
  setLevelError();
  setSpeed(1);
  setPlaying(false);
  controls?.reset();
});

invalidate();
