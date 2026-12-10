import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ------------------------------------------------------------------ *
 * Array Deployment Choreographer
 * Procedural geometry only — no external assets or network requests.
 * ------------------------------------------------------------------ */

const WING_IDS = ['wing-left', 'wing-right'];
const DEFAULT_DURATION = 10;
const POSITION_LIMIT = 20;
const ROTATION_LIMIT = 360;
const SCALE_MIN = 0.05;
const SCALE_MAX = 5;
const TIME_EPSILON = 0.005;
const DEG = Math.PI / 180;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round2 = (value) => Math.round(value * 100) / 100;

function createDefaultKeyframes() {
  const right = [
    { time: 0.0, position: { x: 1.18, y: 3.0, z: 0 }, rotation: { x: 0, y: 0, z: 88 }, scale: 0.5 },
    { time: 2.6, position: { x: 1.26, y: 3.02, z: 0 }, rotation: { x: 0, y: 0, z: 60 }, scale: 0.66 },
    { time: 5.2, position: { x: 1.36, y: 3.04, z: 0 }, rotation: { x: 0, y: 0, z: 28 }, scale: 0.84 },
    { time: 7.8, position: { x: 1.46, y: 3.02, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 1.0 },
    { time: 10.0, position: { x: 1.46, y: 3.02, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 1.0 },
  ];
  const left = right.map((frame) => ({
    time: frame.time,
    position: { x: -frame.position.x, y: frame.position.y, z: frame.position.z },
    rotation: { x: frame.rotation.x, y: -frame.rotation.y, z: -frame.rotation.z },
    scale: frame.scale,
  }));
  return { 'wing-left': left, 'wing-right': right };
}

const state = {
  time: 0,
  duration: DEFAULT_DURATION,
  playing: false,
  selection: 'wing-left',
  keyframes: createDefaultKeyframes(),
  dirty: false,
};

/* ------------------------------------------------------------------ *
 * DOM
 * ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);

const viewport = $('viewport');
const timelineSlider = $('timeline-slider');
const track = $('timeline-track');
const trackFill = $('track-fill');
const playhead = $('playhead');
const keyframeLayer = $('keyframe-layer');
const rulerEl = $('timeline-ruler');
const timelineTime = $('timeline-time');
const flightClock = $('flight-clock');
const statusSequence = $('status-sequence');
const liveText = $('live-text');
const playLabel = $('play-label');
const liveBadge = $('live-badge');
const arraySpan = $('array-span');
const toastRegion = $('toast-region');

const playToggle = $('play-toggle');
const restartButton = $('restart');

const transformForm = $('transform-form');
const transformError = $('transform-error');
const applyTime = $('apply-time');
const scaleReadout = $('scale-readout');

const selectedName = $('selected-name');
const selectedMaterial = $('selected-material');
const selectedSummary = $('selected-summary');
const wingRadios = Array.from(document.querySelectorAll('input[name="wing"]'));

const importDialog = $('import-dialog');
const importInput = $('import-json-input');
const importError = $('import-error');
const confirmImport = $('confirm-import');
const importFile = $('import-file');
const loadFileButton = $('load-file');

const FIELD_DEFS = [
  { id: 'pos-x', kind: 'position', label: 'Position X', min: -POSITION_LIMIT, max: POSITION_LIMIT, unit: 'm' },
  { id: 'pos-y', kind: 'position', label: 'Position Y', min: -POSITION_LIMIT, max: POSITION_LIMIT, unit: 'm' },
  { id: 'pos-z', kind: 'position', label: 'Position Z', min: -POSITION_LIMIT, max: POSITION_LIMIT, unit: 'm' },
  { id: 'rot-x', kind: 'rotation', label: 'Rotation X', min: -ROTATION_LIMIT, max: ROTATION_LIMIT, unit: '°' },
  { id: 'rot-y', kind: 'rotation', label: 'Rotation Y', min: -ROTATION_LIMIT, max: ROTATION_LIMIT, unit: '°' },
  { id: 'rot-z', kind: 'rotation', label: 'Rotation Z', min: -ROTATION_LIMIT, max: ROTATION_LIMIT, unit: '°' },
  { id: 'scale', kind: 'scale', label: 'Uniform scale', min: SCALE_MIN, max: SCALE_MAX, unit: '' },
];
const fieldInputs = FIELD_DEFS.map((def) => $(def.id));

/* ------------------------------------------------------------------ *
 * Renderer / scene
 * ------------------------------------------------------------------ */

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070a);
scene.fog = new THREE.Fog(0x07090c, 34, 92);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 240);
const CAMERA_TARGET = new THREE.Vector3(0, 3.5, 0);
const CAMERA_DIRECTION = new THREE.Vector3(0.46, 0.26, 0.85).normalize();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(CAMERA_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 5;
controls.maxDistance = 48;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minPolarAngle = 0.12;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.7;

let userInteracted = false;
controls.addEventListener('start', () => { userInteracted = true; });

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnvironment = new RoomEnvironment();
scene.environment = pmrem.fromScene(roomEnvironment, 0.04).texture;
roomEnvironment.dispose();
pmrem.dispose();

/* ------------------------------------------------------------------ *
 * Shared geometry / material helpers
 * ------------------------------------------------------------------ */

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYLINDER = new THREE.CylinderGeometry(1, 1, 1, 24);
const UNIT_SPHERE = new THREE.SphereGeometry(1, 20, 14);
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 20);

function standard(color, metalness, roughness, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 0.7,
    ...extra,
  });
}

function addBox(parent, material, size, position) {
  const mesh = new THREE.Mesh(UNIT_BOX, material);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, material, radius, height, position, axis = 'y') {
  const mesh = new THREE.Mesh(UNIT_CYLINDER, material);
  mesh.scale.set(radius, height, radius);
  mesh.position.set(position[0], position[1], position[2]);
  if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCylinderBetween(parent, material, from, to, radius) {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const mesh = new THREE.Mesh(UNIT_CYLINDER, material);
  mesh.scale.set(radius, length, radius);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(parent, material, radius, position) {
  const mesh = new THREE.Mesh(UNIT_SPHERE, material);
  mesh.scale.setScalar(radius);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ *
 * Lighting
 * ------------------------------------------------------------------ */

const hemisphere = new THREE.HemisphereLight(0x9cc0e0, 0x0a0c10, 0.72);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xffe2bd, 3.1);
keyLight.position.set(8.5, 14, 9);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 40;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x6f9bd8, 0.95);
fillLight.position.set(-9, 7, -3);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x62d4dc, 1.1);
rimLight.position.set(-5, 8, -10);
scene.add(rimLight);

const warmBounce = new THREE.PointLight(0xffa45c, 14, 12, 2);
warmBounce.position.set(2.4, 4.6, 2.6);
scene.add(warmBounce);

const coolBounce = new THREE.PointLight(0x4f8fc4, 9, 11, 2);
coolBounce.position.set(-3.2, 2.6, -2.4);
scene.add(coolBounce);

/* ------------------------------------------------------------------ *
 * Environment shell + ground
 * ------------------------------------------------------------------ */

const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop: { value: new THREE.Color(0x101a26) },
    uBottom: { value: new THREE.Color(0x04060a) },
    uHorizon: { value: new THREE.Color(0x2c4056) },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vWorldPosition;
    uniform vec3 uTop;
    uniform vec3 uBottom;
    uniform vec3 uHorizon;
    void main() {
      vec3 direction = normalize(vWorldPosition);
      float height = direction.y;
      vec3 color = mix(uBottom, uTop, smoothstep(-0.25, 0.75, height));
      float horizon = exp(-pow((height - 0.03) * 5.5, 2.0));
      color += uHorizon * horizon * 0.42;
      gl_FragColor = vec4(color, 1.0);
    }
  `,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(110, 32, 20), skyMaterial);
skyDome.frustumCulled = false;
scene.add(skyDome);

function createGroundTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(256, 256, 8, 256, 256, 250);
  gradient.addColorStop(0, '#26313c');
  gradient.addColorStop(0.32, '#161d25');
  gradient.addColorStop(0.68, '#0b0f14');
  gradient.addColorStop(1, '#06080b');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const groundMaterial = standard(0xffffff, 0.12, 0.88, {
  map: createGroundTexture(),
  envMapIntensity: 0.25,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(120, 120, 0x2a3a4c, 0x141c26);
grid.position.y = 0.004;
grid.material.transparent = true;
grid.material.opacity = 0.42;
grid.material.depthWrite = false;
scene.add(grid);

const stageGlowMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: { uColor: { value: new THREE.Color(0x39566c) } },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform vec3 uColor;
    void main() {
      float distanceToCenter = distance(vUv, vec2(0.5));
      float alpha = smoothstep(0.5, 0.04, distanceToCenter);
      gl_FragColor = vec4(uColor, alpha * 0.2);
    }
  `,
});
const stageGlow = new THREE.Mesh(new THREE.CircleGeometry(6.2, 64), stageGlowMaterial);
stageGlow.rotation.x = -Math.PI / 2;
stageGlow.position.y = 0.008;
scene.add(stageGlow);

const distantMaterial = new THREE.MeshStandardMaterial({
  color: 0x121923,
  metalness: 0.6,
  roughness: 0.7,
});
for (const [x, z, width, height] of [
  [-14, -18, 5.5, 0.6], [11, -22, 7.5, 0.9], [-24, -9, 4.5, 0.45],
  [22, -12, 6.2, 0.7], [-8, -27, 9, 1.1], [17, -30, 12, 1.4],
]) {
  const structure = new THREE.Mesh(UNIT_BOX, distantMaterial);
  structure.scale.set(width, height, 1.6);
  structure.position.set(x, height / 2, z);
  scene.add(structure);
}

const beaconMaterial = new THREE.MeshBasicMaterial({ color: 0xff8a4a, transparent: true, opacity: 0.7 });
for (const [x, z] of [[-14, -18], [11, -22], [22, -12], [17, -30]]) {
  const beacon = new THREE.Mesh(UNIT_SPHERE, beaconMaterial);
  beacon.scale.setScalar(0.06);
  beacon.position.set(x, 0.72, z - 0.9);
  scene.add(beacon);
}

function addStageRing(inner, outer, opacity) {
  const material = new THREE.MeshBasicMaterial({
    color: 0xf4a259,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  scene.add(ring);
  return ring;
}
addStageRing(1.72, 1.755, 0.3);
addStageRing(2.32, 2.34, 0.12);

const tickMaterial = new THREE.MeshBasicMaterial({
  color: 0xd8a06a,
  transparent: true,
  opacity: 0.2,
  depthWrite: false,
});
for (let index = 0; index < 24; index += 1) {
  const angle = (index / 24) * Math.PI * 2;
  const tick = new THREE.Mesh(UNIT_BOX, tickMaterial);
  tick.scale.set(0.018, 0.004, index % 6 === 0 ? 0.2 : 0.11);
  tick.position.set(Math.cos(angle) * 2.02, 0.014, Math.sin(angle) * 2.02);
  tick.rotation.y = -angle;
  scene.add(tick);
}

/* ------------------------------------------------------------------ *
 * Pedestal
 * ------------------------------------------------------------------ */

const pedestal = new THREE.Group();
pedestal.name = 'pedestal';
scene.add(pedestal);

const pedestalBody = standard(0x39434e, 0.94, 0.3, { envMapIntensity: 1.0 });
const pedestalDark = standard(0x1a2027, 0.88, 0.38);
const pedestalAccent = standard(0x4a525b, 0.95, 0.28, { emissive: 0x1b0f05, emissiveIntensity: 0.5 });

addCylinder(pedestal, pedestalDark, 1.62, 0.14, [0, 0.07, 0]);
addCylinder(pedestal, pedestalBody, 1.0, 1.5, [0, 0.9, 0]);
addCylinder(pedestal, pedestalBody, 0.95, 0.14, [0, 1.72, 0]);
addCylinder(pedestal, pedestalDark, 0.56, 0.08, [0, 1.81, 0]);

const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.028, 12, 72), pedestalAccent);
ringA.rotation.x = Math.PI / 2;
ringA.position.y = 0.3;
ringA.castShadow = true;
pedestal.add(ringA);

const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.024, 12, 72), pedestalAccent);
ringB.rotation.x = Math.PI / 2;
ringB.position.y = 1.5;
ringB.castShadow = true;
pedestal.add(ringB);

const glowRingMaterial = new THREE.MeshStandardMaterial({
  color: 0xffb066,
  emissive: 0xff8a2a,
  emissiveIntensity: 1.6,
  metalness: 0.2,
  roughness: 0.35,
});
for (const angleIndex of [0, 1, 2, 3]) {
  const angle = (angleIndex / 4) * Math.PI * 2 + Math.PI / 4;
  const strip = addBox(pedestal, glowRingMaterial, [0.035, 1.15, 0.02], [Math.cos(angle) * 1.005, 0.9, Math.sin(angle) * 1.005]);
  strip.rotation.y = -angle;
}
const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.018, 10, 80), glowRingMaterial);
glowRing.rotation.x = Math.PI / 2;
glowRing.position.y = 1.66;
pedestal.add(glowRing);

addCylinder(pedestal, pedestalDark, 1.5, 0.05, [0, 0.16, 0]);

for (let index = 0; index < 8; index += 1) {
  const angle = (index / 8) * Math.PI * 2;
  addCylinder(pedestal, pedestalDark, 0.045, 0.035, [Math.cos(angle) * 1.36, 0.16, Math.sin(angle) * 1.36]);
}

for (let index = 0; index < 6; index += 1) {
  const angle = (index / 6) * Math.PI * 2 + 0.3;
  const rib = addBox(pedestal, pedestalDark, [0.035, 1.15, 0.07], [Math.cos(angle) * 0.86, 0.9, Math.sin(angle) * 0.86]);
  rib.rotation.y = -angle;
}

/* ------------------------------------------------------------------ *
 * Satellite bus
 * ------------------------------------------------------------------ */

const bus = new THREE.Group();
bus.name = 'satellite-bus';
bus.position.y = 2.75;
scene.add(bus);

const foilMaterial = standard(0x9d7743, 0.9, 0.44, { flatShading: true, envMapIntensity: 0.9 });
const foilDarkMaterial = standard(0x77552c, 0.9, 0.48, { flatShading: true, envMapIntensity: 0.8 });
const busFrameMaterial = standard(0x8f99a3, 0.95, 0.28, { envMapIntensity: 1.0 });
const busDarkMaterial = standard(0x1d2228, 0.8, 0.42);
const radiatorMaterial = standard(0xaeb9c2, 0.35, 0.48, { envMapIntensity: 0.7 });
const lensMaterial = standard(0x0a1a2c, 0.6, 0.12, { emissive: 0x1a4f8a, emissiveIntensity: 1.1 });
const leftAccentMaterial = standard(0xf4a259, 0.5, 0.35, { emissive: 0xff8a2a, emissiveIntensity: 0.9 });
const rightAccentMaterial = standard(0x6fd6d1, 0.5, 0.35, { emissive: 0x2fd6d0, emissiveIntensity: 0.9 });

const coreGeometry = new THREE.BoxGeometry(2.4, 1.9, 2.1, 12, 10, 12);
const corePositions = coreGeometry.attributes.position;
const coreVertex = new THREE.Vector3();
for (let index = 0; index < corePositions.count; index += 1) {
  coreVertex.fromBufferAttribute(corePositions, index);
  const crinkle =
    Math.sin(coreVertex.x * 11.7) * Math.cos(coreVertex.y * 9.3) * Math.sin(coreVertex.z * 13.1) +
    Math.sin(coreVertex.x * 23.0 + coreVertex.z * 17.0) * 0.35;
  coreVertex.multiplyScalar(1 + crinkle * 0.0075);
  corePositions.setXYZ(index, coreVertex.x, coreVertex.y, coreVertex.z);
}
coreGeometry.computeVertexNormals();

const busCore = new THREE.Mesh(coreGeometry, foilMaterial);
busCore.castShadow = true;
busCore.receiveShadow = true;
bus.add(busCore);

addBox(bus, foilDarkMaterial, [2.46, 0.07, 2.16], [0, 0.44, 0]);
addBox(bus, foilDarkMaterial, [2.46, 0.07, 2.16], [0, -0.48, 0]);
addBox(bus, busDarkMaterial, [2.2, 0.06, 1.9], [0, 0.97, 0]);
addBox(bus, foilMaterial, [0.9, 0.16, 0.7], [-0.5, 1.08, -0.35]);
addBox(bus, foilDarkMaterial, [0.62, 0.12, 0.52], [0.52, 1.06, 0.36]);
addBox(bus, busFrameMaterial, [0.4, 0.05, 0.4], [0.56, 1.15, 0.36]);
for (const x of [-0.94, 0.94]) {
  addBox(bus, busDarkMaterial, [0.03, 1.5, 2.12], [x, 0, 0]);
  addBox(bus, busDarkMaterial, [2.42, 1.5, 0.03], [0, 0, x]);
}
for (const x of [-0.62, 0.62]) {
  addBox(bus, foilDarkMaterial, [0.02, 1.6, 0.02], [x, 0, 1.06]);
}
addBox(bus, leftAccentMaterial, [0.5, 0.05, 0.02], [-0.7, -0.66, 1.07]);
addBox(bus, rightAccentMaterial, [0.5, 0.05, 0.02], [0.7, -0.66, 1.07]);

for (const x of [-1.17, 1.17]) {
  for (const z of [-1.02, 1.02]) {
    addBox(bus, busFrameMaterial, [0.055, 1.86, 0.055], [x, 0, z]);
    addBox(bus, busDarkMaterial, [0.1, 0.1, 0.1], [x, 0.9, z]);
  }
}

addBox(bus, radiatorMaterial, [1.56, 1.24, 0.06], [0, 0.06, 1.075]);
for (let index = 0; index < 7; index += 1) {
  addBox(bus, radiatorMaterial, [1.36, 0.018, 0.055], [0, -0.42 + index * 0.15, 1.115]);
}
addBox(bus, busDarkMaterial, [1.42, 0.92, 0.08], [0, -0.08, -1.075]);
for (const x of [-0.42, 0, 0.42]) {
  addCylinder(bus, busFrameMaterial, 0.055, 0.12, [x, 0.28, -1.13], 'z');
  addCylinder(bus, lensMaterial, 0.035, 0.02, [x, 0.28, -1.195], 'z');
}

for (const x of [-0.85, 0.85]) {
  for (const z of [-0.72, 0.72]) {
    const nozzle = new THREE.Mesh(UNIT_CONE, busDarkMaterial);
    nozzle.scale.set(0.12, 0.22, 0.12);
    nozzle.rotation.x = Math.PI;
    nozzle.position.set(x, -1.0, z);
    nozzle.castShadow = true;
    bus.add(nozzle);
    addCylinder(bus, busFrameMaterial, 0.075, 0.03, [x, -1.1, z]);
  }
}

const dishGroup = new THREE.Group();
dishGroup.position.set(0.52, 1.1, -0.34);
dishGroup.rotation.x = -0.52;
bus.add(dishGroup);

const dishPoints = [];
for (let index = 0; index <= 12; index += 1) {
  const radius = (index / 12) * 0.37;
  dishPoints.push(new THREE.Vector2(radius, radius * radius * 1.05));
}
const dishMaterial = standard(0xc7ccd1, 0.9, 0.24, { side: THREE.DoubleSide, envMapIntensity: 1.1 });
const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPoints, 40), dishMaterial);
dish.castShadow = true;
dishGroup.add(dish);

const dishRim = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.012, 8, 48), busFrameMaterial);
dishRim.rotation.x = Math.PI / 2;
dishRim.position.y = 0.37 * 0.37 * 1.05;
dishGroup.add(dishRim);

addCylinder(dishGroup, busFrameMaterial, 0.014, 0.3, [0, 0.15, 0]);
addSphere(dishGroup, busDarkMaterial, 0.04, [0, 0.31, 0]);
addCylinder(bus, busFrameMaterial, 0.03, 0.34, [0.52, 0.94, -0.34]);

const tracker = new THREE.Group();
tracker.position.set(-1.25, 0.52, 0.56);
bus.add(tracker);
addCylinder(tracker, busDarkMaterial, 0.105, 0.22, [0, 0, 0], 'x');
addCylinder(tracker, lensMaterial, 0.075, 0.02, [-0.115, 0, 0], 'x');
addBox(tracker, busFrameMaterial, [0.1, 0.05, 0.16], [0.1, 0.1, 0]);

addCylinder(bus, busFrameMaterial, 0.012, 0.8, [-0.55, 1.38, 0.56]);
addSphere(bus, standard(0xff6a55, 0.2, 0.4, { emissive: 0xff3b20, emissiveIntensity: 2.2 }), 0.03, [-0.55, 1.79, 0.56]);

addBox(bus, busDarkMaterial, [0.1, 0.56, 0.64], [1.22, 0.25, 0]);
addBox(bus, busDarkMaterial, [0.1, 0.56, 0.64], [-1.22, 0.25, 0]);
for (const xSign of [-1, 1]) {
  addCylinder(bus, busFrameMaterial, 0.035, 0.62, [xSign * 1.42, 0.25, 0], 'x');
  addBox(bus, busFrameMaterial, [0.08, 0.16, 0.16], [xSign * 1.74, 0.25, 0]);
}

addBox(bus, leftAccentMaterial, [0.42, 0.045, 0.02], [-0.78, 0.25, 1.075]);
addBox(bus, rightAccentMaterial, [0.42, 0.045, 0.02], [0.78, 0.25, 1.075]);

/* ------------------------------------------------------------------ *
 * Solar wings
 * ------------------------------------------------------------------ */

function createWingMaterials(accent) {
  const isLeft = accent === 'amber';
  return {
    frame: standard(isLeft ? 0xb9793f : 0x6f9fa4, 0.88, 0.3, {
      emissive: isLeft ? 0x3a1c06 : 0x0b2b2c,
      emissiveIntensity: 0.18,
      envMapIntensity: 0.95,
    }),
    cell: standard(isLeft ? 0x16294d : 0x0f3540, 0.55, 0.3, {
      emissive: isLeft ? 0x0a1a38 : 0x062226,
      emissiveIntensity: 0.4,
      envMapIntensity: 0.5,
    }),
    backing: standard(isLeft ? 0x6d4a2a : 0x33484c, 0.82, 0.4, { envMapIntensity: 0.8 }),
    boom: standard(0x9aa3ad, 0.96, 0.24, { envMapIntensity: 1.05 }),
    dark: standard(0x22262b, 0.82, 0.44),
    light: new THREE.MeshStandardMaterial({
      color: isLeft ? 0xffb066 : 0x8ff0ea,
      emissive: isLeft ? 0xff8a2a : 0x2fd6d0,
      emissiveIntensity: 1.8,
      roughness: 0.3,
      metalness: 0.1,
    }),
  };
}

function createSolarTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, size, size);
  gradient.addColorStop(0, '#1b3560');
  gradient.addColorStop(0.45, '#0c1a33');
  gradient.addColorStop(0.7, '#122747');
  gradient.addColorStop(1, '#1d3866');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  context.strokeStyle = 'rgba(168, 196, 235, 0.4)';
  context.lineWidth = 3;
  context.strokeRect(1.5, 1.5, size - 3, size - 3);
  context.strokeStyle = 'rgba(140, 172, 220, 0.16)';
  context.lineWidth = 1;
  for (let index = 1; index < 4; index += 1) {
    context.beginPath();
    context.moveTo((size * index) / 4, 0);
    context.lineTo((size * index) / 4, size);
    context.stroke();
    context.beginPath();
    context.moveTo(0, (size * index) / 4);
    context.lineTo(size, (size * index) / 4);
    context.stroke();
  }
  context.fillStyle = 'rgba(210, 230, 255, 0.08)';
  context.fillRect(0, 0, size, size * 0.12);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const SOLAR_TEXTURE = createSolarTexture();
const PANEL_LENGTH = 1.35;
const PANEL_HEIGHT = 1.3;
const PANEL_THICKNESS = 0.07;
const PANEL_GAP = 0.06;
const PANEL_CELL_GEOMETRY = new THREE.PlaneGeometry(PANEL_LENGTH - 0.11, PANEL_HEIGHT - 0.11);

function createPanel(materials, columns, rows) {
  const panel = new THREE.Group();
  addBox(panel, materials.backing, [PANEL_LENGTH, PANEL_HEIGHT, PANEL_THICKNESS], [0, 0, 0]);

  const rail = 0.048;
  const railThickness = PANEL_THICKNESS * 1.45;
  addBox(panel, materials.frame, [PANEL_LENGTH, rail, railThickness], [0, PANEL_HEIGHT / 2 - rail / 2, 0]);
  addBox(panel, materials.frame, [PANEL_LENGTH, rail, railThickness], [0, -PANEL_HEIGHT / 2 + rail / 2, 0]);
  addBox(panel, materials.frame, [rail, PANEL_HEIGHT, railThickness], [PANEL_LENGTH / 2 - rail / 2, 0, 0]);
  addBox(panel, materials.frame, [rail, PANEL_HEIGHT, railThickness], [-PANEL_LENGTH / 2 + rail / 2, 0, 0]);

  const cellTexture = SOLAR_TEXTURE.clone();
  cellTexture.repeat.set(columns, rows);
  cellTexture.needsUpdate = true;
  const cellMaterial = new THREE.MeshStandardMaterial({
    map: cellTexture,
    color: 0xffffff,
    metalness: 0.62,
    roughness: 0.3,
    envMapIntensity: 1.15,
    emissive: 0x0a1830,
    emissiveIntensity: 0.45,
  });

  const front = new THREE.Mesh(PANEL_CELL_GEOMETRY, cellMaterial);
  front.position.z = PANEL_THICKNESS / 2 + 0.003;
  panel.add(front);
  const back = new THREE.Mesh(PANEL_CELL_GEOMETRY, cellMaterial);
  back.position.z = -PANEL_THICKNESS / 2 - 0.003;
  back.rotation.y = Math.PI;
  panel.add(back);

  for (const xSign of [-1, 1]) {
    for (const ySign of [-1, 1]) {
      addBox(panel, materials.dark, [0.07, 0.07, PANEL_THICKNESS * 1.6], [xSign * (PANEL_LENGTH / 2 - 0.035), ySign * (PANEL_HEIGHT / 2 - 0.035), 0]);
    }
  }
  return panel;
}

const wingRigs = {};

function createWing(wingId) {
  const isRight = wingId === 'wing-right';
  const dir = isRight ? 1 : -1;
  const materials = createWingMaterials(isRight ? 'teal' : 'amber');
  const root = new THREE.Group();
  root.name = wingId;
  const rig = new THREE.Group();
  root.add(rig);

  addBox(rig, materials.dark, [0.3, 0.44, 0.5], [dir * 0.14, 0, 0]);
  addBox(rig, materials.frame, [0.38, 0.14, 0.58], [dir * 0.18, 0.2, 0]);
  addCylinder(rig, materials.boom, 0.11, 0.46, [dir * 0.42, 0, 0], 'x');
  addCylinder(rig, materials.boom, 0.05, 0.66, [dir * 0.75, 0, 0], 'x');
  for (const zSign of [-1, 1]) {
    addCylinderBetween(rig, materials.boom, [dir * 0.32, 0, zSign * 0.31], [dir * 1.04, 0, zSign * 0.54], 0.016);
  }

  for (let index = 0; index < 3; index += 1) {
    const panel = createPanel(materials, 5, 4);
    panel.position.set(dir * (1.05 + PANEL_LENGTH / 2 + index * (PANEL_LENGTH + PANEL_GAP)), 0, 0);
    rig.add(panel);
  }

  for (const index of [1, 2]) {
    const jointX = 1.05 + index * PANEL_LENGTH + (index - 1) * PANEL_GAP + PANEL_GAP / 2;
    addCylinder(rig, materials.dark, 0.05, PANEL_HEIGHT + 0.08, [dir * jointX, 0, 0], 'y');
    for (const ySign of [-1, 1]) {
      addCylinder(rig, materials.frame, 0.058, 0.05, [dir * jointX, ySign * (PANEL_HEIGHT / 2 + 0.04), 0], 'y');
    }
  }

  const tipX = 1.05 + 3 * PANEL_LENGTH + 2 * PANEL_GAP;
  addBox(rig, materials.frame, [0.14, PANEL_HEIGHT + 0.08, 0.1], [dir * (tipX + 0.02), 0, 0]);
  addSphere(rig, materials.light, 0.055, [dir * (tipX + 0.1), PANEL_HEIGHT * 0.36, 0]);

  scene.add(root);
  wingRigs[wingId] = { root, rig, materials, dir, tipLocal: new THREE.Vector3(dir * (tipX + 0.1), 0, 0) };
  return wingRigs[wingId];
}

createWing('wing-left');
createWing('wing-right');

function updateWingHighlight() {
  for (const wingId of WING_IDS) {
    const { materials } = wingRigs[wingId];
    const selected = wingId === state.selection;
    materials.frame.emissiveIntensity = selected ? 0.62 : 0.16;
    materials.cell.emissiveIntensity = selected ? 0.62 : 0.3;
    materials.light.emissiveIntensity = selected ? 3.0 : 1.5;
  }
}

/* ------------------------------------------------------------------ *
 * Timeline evaluation
 * ------------------------------------------------------------------ */

function cloneKeyframes(keyframes) {
  const copy = {};
  for (const wingId of WING_IDS) {
    copy[wingId] = keyframes[wingId].map((frame) => ({
      time: frame.time,
      position: { ...frame.position },
      rotation: { ...frame.rotation },
      scale: frame.scale,
    }));
  }
  return copy;
}

function sanitizeFrames(frames, wingId, sourceDuration) {
  if (!Array.isArray(frames)) {
    throw new Error(`Keyframes for "${wingId}" must be an array.`);
  }
  if (frames.length < 2) {
    throw new Error(`Wing "${wingId}" needs at least two keyframes.`);
  }
  if (frames.length > 200) {
    throw new Error(`Wing "${wingId}" has too many keyframes (maximum 200).`);
  }

  const parsed = frames.map((frame, index) => {
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" must be an object.`);
    }
    const numeric = (value, label) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`Keyframe ${index + 1} for "${wingId}": ${label} must be a finite number.`);
      }
      return value;
    };
    const time = numeric(frame.time, 'time');
    if (time < 0 || time > sourceDuration + TIME_EPSILON) {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" is outside the timeline (0–${sourceDuration} s).`);
    }
    const position = frame.position;
    const rotation = frame.rotation;
    if (!position || typeof position !== 'object' || !rotation || typeof rotation !== 'object') {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" needs position and rotation objects.`);
    }
    const px = numeric(position.x, 'position.x');
    const py = numeric(position.y, 'position.y');
    const pz = numeric(position.z, 'position.z');
    const rx = numeric(rotation.x, 'rotation.x');
    const ry = numeric(rotation.y, 'rotation.y');
    const rz = numeric(rotation.z, 'rotation.z');
    const scale = numeric(frame.scale, 'scale');
    if (Math.abs(px) > POSITION_LIMIT || Math.abs(py) > POSITION_LIMIT || Math.abs(pz) > POSITION_LIMIT) {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" has a position outside ±${POSITION_LIMIT} m.`);
    }
    if (Math.abs(rx) > ROTATION_LIMIT || Math.abs(ry) > ROTATION_LIMIT || Math.abs(rz) > ROTATION_LIMIT) {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" has a rotation outside ±${ROTATION_LIMIT}°.`);
    }
    if (scale < SCALE_MIN || scale > SCALE_MAX) {
      throw new Error(`Keyframe ${index + 1} for "${wingId}" has a scale outside ${SCALE_MIN}–${SCALE_MAX}.`);
    }
    return {
      time: round2(time),
      position: { x: px, y: py, z: pz },
      rotation: { x: rx, y: ry, z: rz },
      scale,
    };
  });

  parsed.sort((left, right) => left.time - right.time);
  for (let index = 1; index < parsed.length; index += 1) {
    if (parsed[index].time - parsed[index - 1].time < TIME_EPSILON) {
      throw new Error(`Wing "${wingId}" has duplicate keyframes at ${parsed[index].time.toFixed(2)} s.`);
    }
  }
  return parsed;
}

function sampleFrames(frames, time) {
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (time <= first.time) return first;
  if (time >= last.time) return last;
  let index = 1;
  while (index < frames.length && frames[index].time < time) index += 1;
  const end = frames[index];
  const start = frames[index - 1];
  const span = end.time - start.time;
  const alpha = span <= 0 ? 0 : (time - start.time) / span;
  const mix = (from, to) => from + (to - from) * alpha;
  return {
    position: {
      x: mix(start.position.x, end.position.x),
      y: mix(start.position.y, end.position.y),
      z: mix(start.position.z, end.position.z),
    },
    rotation: {
      x: mix(start.rotation.x, end.rotation.x),
      y: mix(start.rotation.y, end.rotation.y),
      z: mix(start.rotation.z, end.rotation.z),
    },
    scale: mix(start.scale, end.scale),
  };
}

function evaluateAt(time) {
  const clampedTime = clamp(time, 0, state.duration);
  return {
    'wing-left': sampleFrames(state.keyframes['wing-left'], clampedTime),
    'wing-right': sampleFrames(state.keyframes['wing-right'], clampedTime),
  };
}

function poseFromDegrees(degrees) {
  return {
    x: degrees.x * DEG,
    y: degrees.y * DEG,
    z: degrees.z * DEG,
  };
}

function applyPose(wingId, pose) {
  const rig = wingRigs[wingId].root;
  rig.position.set(pose.position.x, pose.position.y, pose.position.z);
  rig.rotation.set(pose.rotation.x * DEG, pose.rotation.y * DEG, pose.rotation.z * DEG);
  rig.scale.setScalar(pose.scale);
}

function syncSceneToTime(time, { updateFields = true } = {}) {
  const clampedTime = clamp(time, 0, state.duration);
  state.time = clampedTime;
  const poses = evaluateAt(clampedTime);
  for (const wingId of WING_IDS) applyPose(wingId, poses[wingId]);
  timelineSlider.value = String(clampedTime);
  timelineSlider.setAttribute('aria-valuenow', clampedTime.toFixed(2));
  timelineSlider.setAttribute('aria-valuetext', `${clampedTime.toFixed(2)} seconds`);
  timelineTime.textContent = formatTime(clampedTime, false);
  flightClock.textContent = `${formatTime(clampedTime, false)} s`;
  applyTime.textContent = `${formatTime(clampedTime, false)} s`;
  updatePlayhead(clampedTime);
  updateKeyframeMarkers(clampedTime);
  updateArraySpan(poses);
  if (updateFields) fillTransformFields(poses[state.selection]);
}

function formatTime(time, withUnit = true) {
  const formatted = time.toFixed(2);
  return withUnit ? `${formatted} s` : formatted;
}

function updatePlayhead(time) {
  const percent = (time / state.duration) * 100;
  const clampedPercent = clamp(percent, 0, 100);
  playhead.style.left = `${clampedPercent}%`;
  trackFill.style.width = `${clampedPercent}%`;
}

function updateArraySpan(poses) {
  const leftTip = wingRigs['wing-left'].tipLocal
    .clone()
    .multiplyScalar(poses['wing-left'].scale)
    .applyEuler(new THREE.Euler(
      poses['wing-left'].rotation.x * DEG,
      poses['wing-left'].rotation.y * DEG,
      poses['wing-left'].rotation.z * DEG,
    ))
    .add(wingRigs['wing-left'].root.position);
  const rightTip = wingRigs['wing-right'].tipLocal
    .clone()
    .multiplyScalar(poses['wing-right'].scale)
    .applyEuler(new THREE.Euler(
      poses['wing-right'].rotation.x * DEG,
      poses['wing-right'].rotation.y * DEG,
      poses['wing-right'].rotation.z * DEG,
    ))
    .add(wingRigs['wing-right'].root.position);
  const span = Math.abs(rightTip.x - leftTip.x);
  arraySpan.textContent = `${span.toFixed(1)} m`;
}

function rebuildKeyframeMarkers() {
  keyframeLayer.replaceChildren();
  for (const wingId of WING_IDS) {
    state.keyframes[wingId].forEach((frame, index) => {
      const marker = document.createElement('span');
      marker.className = `keyframe ${wingId}`;
      marker.style.left = `${(frame.time / state.duration) * 100}%`;
      marker.title = `${wingId} · ${formatTime(frame.time)} · ${describePose(frame)}`;
      marker.dataset.wing = wingId;
      marker.dataset.time = String(frame.time);
      marker.dataset.index = String(index);
      keyframeLayer.appendChild(marker);
    });
  }
}

function describePose(frame) {
  const position = `${frame.position.x.toFixed(2)}, ${frame.position.y.toFixed(2)}, ${frame.position.z.toFixed(2)}`;
  return `XYZ ${position} · scale ${frame.scale.toFixed(2)}`;
}

function updateKeyframeMarkers(time) {
  for (const marker of keyframeLayer.querySelectorAll('.keyframe')) {
    const isActive = Math.abs(Number(marker.dataset.time) - time) < TIME_EPSILON;
    const isSelected = marker.dataset.wing === state.selection;
    marker.classList.toggle('active', isActive);
    marker.classList.toggle('selected', isSelected);
  }
}

/* ------------------------------------------------------------------ *
 * Transform fields
 * ------------------------------------------------------------------ */

function formatFieldValue(value) {
  return value.toFixed(2);
}

function fillTransformFields(pose) {
  const values = [
    pose.position.x, pose.position.y, pose.position.z,
    pose.rotation.x, pose.rotation.y, pose.rotation.z,
    pose.scale,
  ];
  FIELD_DEFS.forEach((def, index) => {
    fieldInputs[index].value = formatFieldValue(values[index]);
    fieldInputs[index].removeAttribute('aria-invalid');
    fieldInputs[index].classList.remove('invalid');
  });
  scaleReadout.textContent = `${Math.round(pose.scale * 100)}%`;
  clearTransformError();
}

const DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseFieldValue(raw, def) {
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: false, message: `${def.label} is required.` };
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return { ok: false, message: `${def.label} must be a number (for example 1.5 or -2).` };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false, message: `${def.label} must be a finite number.` };
  if (value < def.min || value > def.max) {
    let range;
    if (def.kind === 'scale') {
      range = `${def.min} and ${def.max}`;
    } else {
      const unit = def.kind === 'rotation' ? '°' : ' m';
      range = `${def.min} and ${def.max}${unit}`;
    }
    return { ok: false, message: `${def.label} must be between ${range}.` };
  }
  return { ok: true, value };
}

function clearTransformError() {
  transformError.textContent = '';
  transformError.classList.remove('visible');
  transformError.setAttribute('aria-hidden', 'true');
}

function showTransformError(message, invalidIds = []) {
  transformError.textContent = message;
  transformError.classList.add('visible');
  transformError.setAttribute('aria-hidden', 'false');
  for (const input of fieldInputs) {
    input.classList.toggle('invalid', invalidIds.includes(input.id));
    input.setAttribute('aria-invalid', invalidIds.includes(input.id) ? 'true' : 'false');
  }
  transformError.focus({ preventScroll: true });
}

function validateTransformForm() {
  clearTransformError();
  const values = {};
  const errors = [];
  const invalidIds = [];
  for (const def of FIELD_DEFS) {
    const result = parseFieldValue(fieldInputs[FIELD_DEFS.indexOf(def)].value, def);
    if (!result.ok) {
      errors.push(result.message);
      invalidIds.push(def.id);
    } else {
      values[def.id] = result.value;
    }
  }
  if (errors.length > 0) {
    return { ok: false, message: errors[0], invalidIds };
  }
  return {
    ok: true,
    pose: {
      position: { x: values['pos-x'], y: values['pos-y'], z: values['pos-z'] },
      rotation: { x: values['rot-x'], y: values['rot-y'], z: values['rot-z'] },
      scale: values.scale,
    },
  };
}

function putKeyframe(wingId, time, pose) {
  const frames = state.keyframes[wingId];
  const roundedTime = round2(time);
  const existingIndex = frames.findIndex((frame) => Math.abs(frame.time - roundedTime) < TIME_EPSILON);
  const normalizedPose = {
    position: {
      x: round2(pose.position.x),
      y: round2(pose.position.y),
      z: round2(pose.position.z),
    },
    rotation: {
      x: round2(pose.rotation.x),
      y: round2(pose.rotation.y),
      z: round2(pose.rotation.z),
    },
    scale: round2(pose.scale),
  };
  const frame = { time: roundedTime, ...normalizedPose };
  state.dirty = true;
  statusSequence.textContent = 'Edited';
  if (existingIndex >= 0) {
    frames[existingIndex] = frame;
  } else {
    frames.push(frame);
    frames.sort((left, right) => left.time - right.time);
  }
  rebuildKeyframeMarkers();
  syncSceneToTime(state.time);
}

function applyTransform(event) {
  event.preventDefault();
  const result = validateTransformForm();
  if (!result.ok) {
    showTransformError(result.message, result.invalidIds);
    return false;
  }
  putKeyframe(state.selection, state.time, result.pose);
  toast(`Keyframe set · ${state.selection} · ${formatTime(state.time)}`);
  return true;
}

transformForm.addEventListener('submit', applyTransform);

const scaleInput = $('scale');
scaleInput.addEventListener('input', () => {
  const value = Number(scaleInput.value);
  scaleReadout.textContent = Number.isFinite(value) && scaleInput.value.trim() !== ''
    ? `${Math.round(value * 100)}%`
    : '—';
  if (scaleInput.classList.contains('invalid')) clearTransformError();
});
for (const input of fieldInputs) {
  input.addEventListener('focus', () => {
    if (state.playing) setPlaying(false);
  });
  input.addEventListener('input', () => {
    input.classList.remove('invalid');
    input.setAttribute('aria-invalid', 'false');
    if (transformError.classList.contains('visible')) clearTransformError();
  });
}

/* ------------------------------------------------------------------ *
 * Selection + timeline UI
 * ------------------------------------------------------------------ */

function selectWing(wingId, { silent = false } = {}) {
  if (!WING_IDS.includes(wingId)) return;
  state.selection = wingId;
  for (const radio of wingRadios) radio.checked = radio.value === wingId;
  selectedName.textContent = wingId;
  const isRight = wingId === 'wing-right';
  selectedMaterial.textContent = isRight ? 'Cyan' : 'Amber';
  selectedSummary.classList.toggle('right-wing', isRight);
  updateWingHighlight();
  fillTransformFields(evaluateAt(state.time)[wingId]);
  updateKeyframeMarkers(state.time);
  if (!silent) toast(`${wingId} selected`);
}

for (const radio of wingRadios) {
  radio.addEventListener('change', () => {
    if (radio.checked) selectWing(radio.value);
  });
}

timelineSlider.addEventListener('input', () => {
  if (state.playing) setPlaying(false);
  const nextTime = clamp(Number(timelineSlider.value), 0, state.duration);
  syncSceneToTime(nextTime);
});

timelineSlider.addEventListener('keydown', (event) => {
  const step = event.shiftKey ? 1 : 0.1;
  let nextTime = null;
  if (event.key === 'ArrowRight') nextTime = state.time + step;
  if (event.key === 'ArrowLeft') nextTime = state.time - step;
  if (event.key === 'Home') nextTime = 0;
  if (event.key === 'End') nextTime = state.duration;
  if (nextTime !== null) {
    event.preventDefault();
    if (state.playing) setPlaying(false);
    syncSceneToTime(nextTime);
  }
});

timelineSlider.addEventListener('focus', () => track.classList.add('has-focus'));
timelineSlider.addEventListener('blur', () => track.classList.remove('has-focus'));

function buildRuler() {
  rulerEl.replaceChildren();
  const marks = 20;
  for (let index = 0; index <= marks; index += 1) {
    const mark = document.createElement('i');
    mark.className = `ruler-mark${index % 5 === 0 ? ' major' : ''}`;
    mark.style.left = `${(index / marks) * 100}%`;
    if (index % 5 === 0) {
      const label = document.createElement('span');
      label.textContent = `${round2((index / marks) * state.duration)}s`;
      mark.appendChild(label);
    }
    rulerEl.appendChild(mark);
  }
}

function setPlaying(playing) {
  state.playing = playing;
  playToggle.classList.toggle('playing', playing);
  playToggle.setAttribute('aria-label', playing ? 'Pause deployment' : 'Play deployment');
  playLabel.textContent = playing ? 'Pause' : 'Play';
  playToggle.title = playing ? 'Pause deployment' : 'Play deployment';
  liveBadge.classList.toggle('playing', playing);
  liveText.textContent = playing ? 'Playing' : 'Ready';
  statusSequence.textContent = playing ? 'Deploying' : state.dirty ? 'Edited' : 'Nominal';
  flightClock.textContent = `${formatTime(state.time, false)} s`;
  if (playing && state.time >= state.duration - TIME_EPSILON) {
    syncSceneToTime(0);
  }
  if (playing) {
    clearTransformError();
    // Mark fields untouched: playback must not overwrite edits in progress.
  }
}

playToggle.addEventListener('click', () => setPlaying(!state.playing));

restartButton.addEventListener('click', () => {
  const wasPlaying = state.playing;
  syncSceneToTime(0);
  setPlaying(wasPlaying);
  toast('Returned to start · edits retained');
});

/* Quick poses apply a full transform at the current time. */
for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => {
    const preset = button.dataset.preset;
    const isRight = state.selection === 'wing-right';
    const dir = isRight ? 1 : -1;
    const pose = preset === 'folded'
      ? {
          position: { x: dir * 1.15, y: 3.0, z: 0 },
          rotation: { x: 0, y: 0, z: dir * 100 },
          scale: 0.42,
        }
      : {
          position: { x: dir * 1.38, y: 3.02, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: 1,
        };
    fillTransformFields(pose);
    if (applyTransform(new Event('submit', { bubbles: true, cancelable: true }))) {
      toast(`${preset === 'folded' ? 'Folded' : 'Deployed'} pose applied · ${formatTime(state.time)}`);
    }
  });
}

/* ------------------------------------------------------------------ *
 * JSON import / export
 * ------------------------------------------------------------------ */

const FORMAT_ID = 'array-deployment';
const FORMAT_VERSION = 1;

function exportSequence() {
  const payload = {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    duration: state.duration,
    time: state.time,
    selection: state.selection,
    keyframes: cloneKeyframes(state.keyframes),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)],  { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `array-deployment-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Deployment sequence exported', 'success');
}

function parseImportedSequence(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error('Malformed JSON. Check for missing commas, braces, or quotes.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The JSON root must be a sequence object.');
  }
  if (parsed.format !== FORMAT_ID) {
    throw new Error(`Unsupported sequence format. Expected "${FORMAT_ID}".`);
  }
  if (parsed.version !== FORMAT_VERSION) {
    throw new Error(`Unsupported sequence version. Expected version ${FORMAT_VERSION}.`);
  }
  if (typeof parsed.duration !== 'number' || !Number.isFinite(parsed.duration) || parsed.duration <= 0 || parsed.duration > 600) {
    throw new Error('Sequence duration must be a number between 0 and 600 seconds.');
  }
  const duration = round2(parsed.duration);
  if (!parsed.keyframes || typeof parsed.keyframes !== 'object' || Array.isArray(parsed.keyframes)) {
    throw new Error('Sequence must include a keyframes object.');
  }
  const keyframes = {
    'wing-left': sanitizeFrames(parsed.keyframes['wing-left'], 'wing-left', duration),
    'wing-right': sanitizeFrames(parsed.keyframes['wing-right'], 'wing-right', duration),
  };
  for (const wingId of WING_IDS) {
    const frames = keyframes[wingId];
    if (frames[0].time > TIME_EPSILON) {
      throw new Error(`Wing "${wingId}" needs a keyframe at 0 s.`);
    }
    if (Math.abs(frames[frames.length - 1].time - duration) > TIME_EPSILON) {
      throw new Error(`Wing "${wingId}" needs a keyframe at ${duration} s.`);
    }
  }
  let time = 0;
  if (parsed.time !== undefined) {
    if (typeof parsed.time !== 'number' || !Number.isFinite(parsed.time) || parsed.time < 0 || parsed.time > duration) {
      throw new Error(`Sequence time must be a number between 0 and ${duration} s.`);
    }
    time = clamp(parsed.time, 0, duration);
  }
  let selection = 'wing-left';
  if (parsed.selection !== undefined) {
    if (!WING_IDS.includes(parsed.selection)) {
      throw new Error('Selection must be "wing-left" or "wing-right".');
    }
    selection = parsed.selection;
  }
  return { duration, time, selection, keyframes };
}

function importSequenceText(text) {
  try {
    const result = parseImportedSequence(text);
    state.keyframes = result.keyframes;
    state.duration = result.duration;
    state.dirty = true;
    statusSequence.textContent = 'Edited';
    state.time = result.time;
    setPlaying(false);
    selectWing(result.selection, { silent: true });
    rebuildKeyframeMarkers();
    timelineSlider.max = String(result.duration);
    buildRuler();
    syncSceneToTime(result.time);
    closeImportDialog();
    toast('Sequence imported · keyframes restored', 'success');
    return true;
  } catch (error) {
    importError.textContent = error.message;
    importError.classList.add('visible');
    return false;
  }
}

function openImportDialog() {
  importError.textContent = '';
  importError.classList.remove('visible');
  importInput.value = '';
  importDialog.showModal();
  importInput.focus();
}

function closeImportDialog() {
  if (importDialog.open) importDialog.close();
}

$('export-json').addEventListener('click', exportSequence);

$('import-json').addEventListener('click', openImportDialog);

confirmImport.addEventListener('click', () => {
  if (importInput.value.trim() === '') {
    importError.textContent = 'Paste a sequence JSON object before importing.';
    importError.classList.add('visible');
    return;
  }
  importSequenceText(importInput.value);
});

loadFileButton.addEventListener('click', () => importFile.click());

importFile.addEventListener('change', () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    importInput.value = String(reader.result);
    importSequenceText(String(reader.result));
  };
  reader.onerror = () => {
    importError.textContent = 'The selected file could not be read.';
    importError.classList.add('visible');
  };
  reader.readAsText(file);
  importFile.value = '';
});

importDialog.addEventListener('close', () => {
  importError.textContent = '';
  importError.classList.remove('visible');
});

importDialog.addEventListener('click', (event) => {
  if (event.target === importDialog) closeImportDialog();
});

/* ------------------------------------------------------------------ *
 * Reset
 * ------------------------------------------------------------------ */

const INITIAL_DURATION = DEFAULT_DURATION;

function resetScene() {
  setPlaying(false);
  state.duration = INITIAL_DURATION;
  state.time = 0;
  state.keyframes = createDefaultKeyframes();
  state.dirty = false;
  statusSequence.textContent = 'Nominal';
  timelineSlider.max = String(INITIAL_DURATION);
  timelineSlider.value = '0';
  rebuildKeyframeMarkers();
  buildRuler();
  selectWing('wing-left', { silent: true });
  syncSceneToTime(0);
  clearTransformError();
  closeImportDialog();
  toast('Scene reset · initial deployment restored', 'success');
  statusSequence.textContent = 'Nominal';
}

$('reset-scene').addEventListener('click', resetScene);

/* ------------------------------------------------------------------ *
 * Viewport + render loop
 * ------------------------------------------------------------------ */

let resizeFrame = 0;
let cameraNeedsFit = true;

function fitCamera() {
  const rect = viewport.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const halfHeight = 4.55;
  const halfWidth = 5.35;
  const distanceForHeight = halfHeight / Math.tan(verticalFov / 2);
  const distanceForWidth = halfWidth / (Math.tan(verticalFov / 2) * camera.aspect);
  const distance = Math.max(distanceForHeight, Math.min(distanceForWidth, distanceForHeight * 1.35)) * 1.02;
  camera.position.copy(CAMERA_TARGET).addScaledVector(CAMERA_DIRECTION, distance);
  controls.target.copy(CAMERA_TARGET);
  controls.update();
  cameraNeedsFit = false;
}

function resize() {
  const rect = viewport.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(rect.width, rect.height, false);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();
  if (cameraNeedsFit) fitCamera();
}

window.addEventListener('resize', () => {
  if (resizeFrame) cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    resize();
  });
});

const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (state.playing) {
    const nextTime = state.time + delta;
    if (nextTime >= state.duration) {
      syncSceneToTime(state.duration, { updateFields: true });
      setPlaying(false);
    } else {
      syncSceneToTime(nextTime, { updateFields: true });
    }
  }
  controls.update();
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ *
 * Keyboard shortcuts
 * ------------------------------------------------------------------ */

window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  const isEditable = target instanceof HTMLElement && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
  if (isEditable) return;
  if (event.key === ' ' || event.key === 'k') {
    event.preventDefault();
    setPlaying(!state.playing);
  } else if (event.key === 'r' || event.key === 'R') {
    event.preventDefault();
    restartButton.click();
  } else if (event.key === 'Home') {
    event.preventDefault();
    syncSceneToTime(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    syncSceneToTime(state.duration);
  } else if (event.key === 'Tab') {
    return;
  }
});

$('focus-view').addEventListener('click', () => {
  fitCamera();
  toast('Assembly framing restored');
});

/* ------------------------------------------------------------------ *
 * Toasts
 * ------------------------------------------------------------------ */

let toastTimer = 0;

function toast(message, tone = 'info') {
  toastRegion.replaceChildren();
  const element = document.createElement('div');
  element.className = `toast ${tone === 'error' ? 'error' : tone === 'success' ? 'success' : ''}`;
  element.textContent = message;
  toastRegion.appendChild(element);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    element.classList.add('leaving');
    window.setTimeout(() => element.remove(), 220);
  }, 2600);
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

buildRuler();
rebuildKeyframeMarkers();
selectWing(state.selection, { silent: true });
syncSceneToTime(0);
resize();
fitCamera();
animate();

// Keep initial numeric fields aligned with the exact scene pose.
window.__arrayChoreographer = {
  state,
  selectWing,
  syncSceneToTime,
  evaluateAt,
  resetScene,
  putKeyframe,
  applyTransform,
  parseImportedSequence,
};
