import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const RESOLUTION = 30;
const SIDE = RESOLUTION + 1;
const PLANE = SIDE * SIDE;
const BOUNDS = 3.45;
const CELL = (BOUNDS * 2) / RESOLUTION;
const DURATION = 12;
const SLIDER_MAX = 1000;
const STEP_TIME = 0.1;
const REBUILD_INTERVAL = 1 / 24;
const ISO_MIN = 0.35;
const ISO_MAX = 2.4;
const SOFTENING = 0.12;
const STRENGTHS = [0.72, 0.58, 0.54, 0.5, 0.46];
const SPEEDS = [0.25, 0.5, 1, 2, 4];
const DEFAULTS = Object.freeze({ time: 0, isolevel: 1, speed: 1, paused: false });
const CAMERA_DIRECTION = new THREE.Vector3(0.95, 0.58, 1.35).normalize();

const CORNER_OFFSETS = new Int8Array([
  0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1
]);
const EDGE_A = new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3]);
const EDGE_B = new Int8Array([1, 2, 3, 0, 5, 6, 7, 4, 4, 5, 6, 7]);

const sceneElement = document.getElementById('scene');
const playPauseButton = document.getElementById('playPause');
const playIcon = document.getElementById('play-icon');
const playLabel = document.getElementById('play-label');
const runState = document.getElementById('run-state');
const stepButton = document.getElementById('step');
const resetButton = document.getElementById('reset');
const speedSelect = document.getElementById('speed');
const timelineSlider = document.getElementById('timeline');
const timelineReadout = document.getElementById('timeline-readout');
const isolevelInput = document.getElementById('isolevel');
const isoFeedback = document.getElementById('iso-feedback');
const triangleCountOutput = document.getElementById('triangle-count');
const simulationTimeOutput = document.getElementById('simulation-time');

const state = { ...DEFAULTS, rebuilds: 0, disposals: 0 };
const stats = { triangleCount: 0 };
const field = new Float32Array(SIDE * PLANE);
const cubeValues = new Float32Array(8);
const edgeX = new Float32Array(12);
const edgeY = new Float32Array(12);
const edgeZ = new Float32Array(12);
const edgeNX = new Float32Array(12);
const edgeNY = new Float32Array(12);
const edgeNZ = new Float32Array(12);
const normalScratch = new Float32Array(3);
let positionBuffer = new Float32Array(90000);
let normalBuffer = new Float32Array(90000);
let vertexFloatCount = 0;
let lastCommittedIso = formatIso(state.isolevel);
let previousTimestamp = performance.now();
let rebuildAccumulator = 0;
let resetHoldUntil = 0;

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.setClearColor(0x050a13, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
sceneElement.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x07101e, 0.018);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = false;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.minDistance = 7;
controls.maxDistance = 34;

scene.add(new THREE.AmbientLight(0x6d91b8, 0.7));
scene.add(new THREE.HemisphereLight(0xb7e9ff, 0x101326, 1.1));

const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
keyLight.position.set(5.5, 8, 6.5);
scene.add(keyLight);

const rimLight = new THREE.PointLight(0x8c7cff, 55, 22, 2);
rimLight.position.set(-5, 2.5, -4);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0x57e5ff, 38, 20, 2);
fillLight.position.set(4.5, -2.5, 4);
scene.add(fillLight);

const grid = new THREE.GridHelper(9, 18, 0x367e9b, 0x1b4056);
grid.position.y = -3.62;
grid.material.transparent = true;
grid.material.opacity = 0.22;
grid.material.depthWrite = false;
scene.add(grid);

const boundsBox = new THREE.BoxGeometry(BOUNDS * 2, BOUNDS * 2, BOUNDS * 2);
const boundsEdges = new THREE.EdgesGeometry(boundsBox);
boundsBox.dispose();
const boundsLines = new THREE.LineSegments(
  boundsEdges,
  new THREE.LineBasicMaterial({ color: 0x65c9e8, transparent: true, opacity: 0.15, depthWrite: false })
);
scene.add(boundsLines);

addOrbitRing(2.05, 1.25, [Math.PI / 2.5, 0.1, 0], 0x5ac6e8);
addOrbitRing(1.75, 1.65, [0.3, Math.PI / 3, 0.4], 0x9b8cff);
addOrbitRing(2.35, 0.9, [Math.PI / 2, 0, Math.PI / 6], 0x54e0c5);

const centers = STRENGTHS.map(() => new THREE.Vector3());
const markerGeometry = new THREE.SphereGeometry(0.075, 16, 12);
const haloGeometry = new THREE.SphereGeometry(0.16, 16, 12);
const markerColors = [0x9ff3ff, 0x7de1ff, 0xb1a2ff, 0x75ffd3, 0xffc4dc];
const markers = centers.map((_, index) => {
  const color = markerColors[index];
  const marker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color }));
  const halo = new THREE.Mesh(
    haloGeometry,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false })
  );
  marker.add(halo);
  scene.add(marker);
  return marker;
});

const surfaceMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x74dff5,
  metalness: 0.2,
  roughness: 0.24,
  clearcoat: 0.75,
  clearcoatRoughness: 0.22,
  emissive: 0x062b3a,
  emissiveIntensity: 0.35,
  side: THREE.DoubleSide
});
const surfaceMesh = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
surfaceMesh.frustumCulled = false;
scene.add(surfaceMesh);

function formatIso(value) {
  return value.toFixed(2);
}

function wrapTime(value) {
  return ((value % DURATION) + DURATION) % DURATION;
}

function defaultCameraPosition() {
  let distance = 11.8;
  if (window.innerWidth <= 700) distance = 18.5;
  else if (window.innerWidth <= 1000) distance = 15;
  return CAMERA_DIRECTION.clone().multiplyScalar(distance);
}

function restoreCamera() {
  const position = defaultCameraPosition();
  camera.zoom = 1;
  camera.position.copy(position);
  controls.target.set(0, 0, 0);
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.saveState();
  controls.reset();
  camera.position.copy(position);
  controls.target.set(0, 0, 0);
  controls.update();
  controls.enableDamping = damping;
}

function applyViewportProjection() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  if (width <= 700) {
    camera.setViewOffset(width, height, 0, Math.round(height * 0.2), width, height);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

function addOrbitRing(radiusX, radiusZ, rotation, color) {
  const points = [];
  for (let index = 0; index < 96; index++) {
    const angle = (index / 96) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radiusX, 0, Math.sin(angle) * radiusZ));
  }
  const ring = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false })
  );
  ring.rotation.set(rotation[0], rotation[1], rotation[2]);
  scene.add(ring);
}

function updateCenters(time) {
  const angle = (time / DURATION) * Math.PI * 2;
  centers[0].set(0.26 * Math.sin(2 * angle), 0.25 * Math.cos(3 * angle), 0.22 * Math.sin(angle));
  centers[1].set(1.45 * Math.cos(angle), 0.85 * Math.sin(2 * angle + 0.6), 1.25 * Math.sin(angle));
  centers[2].set(1.35 * Math.cos(angle + 2.1), 0.62 * Math.sin(angle + 1.1), 1.35 * Math.sin(angle + 2.1));
  centers[3].set(0.8 * Math.cos(-2 * angle + 1.4), 1.25 * Math.sin(angle + 2.8), 1.05 * Math.cos(2 * angle + 0.4));
  centers[4].set(0.75 * Math.cos(3 * angle + 3.6), 1.05 * Math.cos(2 * angle + 1.7), 1.25 * Math.sin(3 * angle + 3.6));
  for (let index = 0; index < centers.length; index++) markers[index].position.copy(centers[index]);
}

function densityAt(x, y, z) {
  let density = 0;
  for (let index = 0; index < centers.length; index++) {
    const center = centers[index];
    const dx = x - center.x;
    const dy = y - center.y;
    const dz = z - center.z;
    density += STRENGTHS[index] / (dx * dx + dy * dy + dz * dz + SOFTENING);
  }
  return density;
}

function outwardNormalAt(x, y, z) {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let index = 0; index < centers.length; index++) {
    const center = centers[index];
    const dx = x - center.x;
    const dy = y - center.y;
    const dz = z - center.z;
    const radiusSquared = dx * dx + dy * dy + dz * dz + SOFTENING;
    const coefficient = (2 * STRENGTHS[index]) / (radiusSquared * radiusSquared);
    nx += coefficient * dx;
    ny += coefficient * dy;
    nz += coefficient * dz;
  }
  const length = Math.hypot(nx, ny, nz) || 1;
  normalScratch[0] = nx / length;
  normalScratch[1] = ny / length;
  normalScratch[2] = nz / length;
}

function sampleField() {
  let index = 0;
  for (let k = 0; k < SIDE; k++) {
    const z = -BOUNDS + k * CELL;
    for (let j = 0; j < SIDE; j++) {
      const y = -BOUNDS + j * CELL;
      for (let i = 0; i < SIDE; i++) {
        const x = -BOUNDS + i * CELL;
        field[index++] = densityAt(x, y, z);
      }
    }
  }
}

function ensureCapacity(extraFloats) {
  const needed = vertexFloatCount + extraFloats;
  if (needed <= positionBuffer.length) return;
  let capacity = positionBuffer.length * 2;
  while (capacity < needed) capacity *= 2;
  const nextPositions = new Float32Array(capacity);
  const nextNormals = new Float32Array(capacity);
  nextPositions.set(positionBuffer);
  nextNormals.set(normalBuffer);
  positionBuffer = nextPositions;
  normalBuffer = nextNormals;
}

function pushEdgeVertex(edge) {
  positionBuffer[vertexFloatCount] = edgeX[edge];
  positionBuffer[vertexFloatCount + 1] = edgeY[edge];
  positionBuffer[vertexFloatCount + 2] = edgeZ[edge];
  normalBuffer[vertexFloatCount] = edgeNX[edge];
  normalBuffer[vertexFloatCount + 1] = edgeNY[edge];
  normalBuffer[vertexFloatCount + 2] = edgeNZ[edge];
  vertexFloatCount += 3;
}

function buildEdgeVertices(x, y, z, edgeMask) {
  for (let edge = 0; edge < 12; edge++) {
    if ((edgeMask & (1 << edge)) === 0) continue;
    const first = EDGE_A[edge];
    const second = EDGE_B[edge];
    const firstOffset = first * 3;
    const secondOffset = second * 3;
    const firstValue = cubeValues[first];
    const secondValue = cubeValues[second];
    const denominator = firstValue - secondValue;
    let interpolation = Math.abs(denominator) > 1e-7 ? firstValue / denominator : 0.5;
    interpolation = Math.max(0, Math.min(1, interpolation));
    const ax = x + CORNER_OFFSETS[firstOffset] * CELL;
    const ay = y + CORNER_OFFSETS[firstOffset + 1] * CELL;
    const az = z + CORNER_OFFSETS[firstOffset + 2] * CELL;
    const bx = x + CORNER_OFFSETS[secondOffset] * CELL;
    const by = y + CORNER_OFFSETS[secondOffset + 1] * CELL;
    const bz = z + CORNER_OFFSETS[secondOffset + 2] * CELL;
    const px = ax + (bx - ax) * interpolation;
    const py = ay + (by - ay) * interpolation;
    const pz = az + (bz - az) * interpolation;
    edgeX[edge] = px;
    edgeY[edge] = py;
    edgeZ[edge] = pz;
    outwardNormalAt(px, py, pz);
    edgeNX[edge] = normalScratch[0];
    edgeNY[edge] = normalScratch[1];
    edgeNZ[edge] = normalScratch[2];
  }
}

function extractSurface() {
  vertexFloatCount = 0;
  let triangleCount = 0;
  const isolevel = state.isolevel;
  for (let k = 0; k < RESOLUTION; k++) {
    const z = -BOUNDS + k * CELL;
    for (let j = 0; j < RESOLUTION; j++) {
      const y = -BOUNDS + j * CELL;
      for (let i = 0; i < RESOLUTION; i++) {
        const x = -BOUNDS + i * CELL;
        const q = i + j * SIDE + k * PLANE;
        cubeValues[0] = isolevel - field[q];
        cubeValues[1] = isolevel - field[q + 1];
        cubeValues[2] = isolevel - field[q + 1 + SIDE];
        cubeValues[3] = isolevel - field[q + SIDE];
        cubeValues[4] = isolevel - field[q + PLANE];
        cubeValues[5] = isolevel - field[q + 1 + PLANE];
        cubeValues[6] = isolevel - field[q + 1 + SIDE + PLANE];
        cubeValues[7] = isolevel - field[q + SIDE + PLANE];

        let cubeIndex = 0;
        for (let corner = 0; corner < 8; corner++) {
          if (cubeValues[corner] < 0) cubeIndex |= 1 << corner;
        }
        const edgeMask = edgeTable[cubeIndex];
        if (edgeMask === 0) continue;

        buildEdgeVertices(x, y, z, edgeMask);
        const tableOffset = cubeIndex * 16;
        for (let entry = 0; entry < 16 && triTable[tableOffset + entry] !== -1; entry += 3) {
          ensureCapacity(9);
          pushEdgeVertex(triTable[tableOffset + entry]);
          pushEdgeVertex(triTable[tableOffset + entry + 2]);
          pushEdgeVertex(triTable[tableOffset + entry + 1]);
          triangleCount++;
        }
      }
    }
  }
  return {
    triangleCount,
    positions: positionBuffer.slice(0, vertexFloatCount),
    normals: normalBuffer.slice(0, vertexFloatCount)
  };
}

function updateReadouts() {
  const timeText = `${state.time.toFixed(2)} s`;
  const sliderValue = Math.min(SLIDER_MAX - 1, Math.round((state.time / DURATION) * SLIDER_MAX));
  triangleCountOutput.textContent = String(stats.triangleCount);
  simulationTimeOutput.textContent = timeText;
  timelineReadout.textContent = timeText;
  timelineSlider.value = String(sliderValue);
  timelineSlider.style.setProperty('--progress', `${(sliderValue / SLIDER_MAX) * 100}%`);
  timelineSlider.setAttribute('aria-valuetext', `${state.time.toFixed(2)} seconds of ${DURATION.toFixed(2)} seconds`);
}

function clearIsoFeedback() {
  isolevelInput.classList.remove('invalid');
  isolevelInput.removeAttribute('aria-invalid');
  isoFeedback.classList.remove('error');
  isoFeedback.textContent = 'Lower values expand and merge the field.';
}

function syncControls() {
  playIcon.textContent = state.paused ? '▶' : '❚❚';
  playLabel.textContent = state.paused ? 'Play' : 'Pause';
  playPauseButton.setAttribute('aria-label', `Play/Pause, currently ${state.paused ? 'paused' : 'running'}`);
  playPauseButton.setAttribute('aria-pressed', String(!state.paused));
  runState.textContent = state.paused ? 'Paused' : 'Running';
  runState.classList.toggle('paused', state.paused);
  speedSelect.value = String(state.speed);
  isolevelInput.value = formatIso(state.isolevel);
  lastCommittedIso = formatIso(state.isolevel);
  clearIsoFeedback();
  updateReadouts();
}

function rebuildSurface() {
  updateCenters(state.time);
  sampleField();
  const extracted = extractSurface();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(extracted.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(extracted.normals, 3));
  geometry.computeBoundingSphere();

  const supersededGeometry = surfaceMesh.geometry;
  surfaceMesh.geometry = geometry;
  if (supersededGeometry) {
    supersededGeometry.dispose();
    state.disposals++;
  }

  stats.triangleCount = extracted.triangleCount;
  state.rebuilds++;
  updateReadouts();
}

function commitIsolevel() {
  const raw = isolevelInput.value.trim();
  const value = Number(raw);
  if (raw === '' || !Number.isFinite(value) || value < ISO_MIN || value > ISO_MAX) {
    isolevelInput.value = lastCommittedIso;
    isolevelInput.classList.add('invalid');
    isolevelInput.setAttribute('aria-invalid', 'true');
    isoFeedback.classList.add('error');
    isoFeedback.textContent = `Rejected — enter ${ISO_MIN.toFixed(2)} to ${ISO_MAX.toFixed(2)}.`;
    return false;
  }
  state.isolevel = value;
  lastCommittedIso = formatIso(value);
  isolevelInput.value = lastCommittedIso;
  clearIsoFeedback();
  rebuildSurface();
  return true;
}

function stepSimulation() {
  state.paused = true;
  state.time = wrapTime(state.time + STEP_TIME);
  rebuildAccumulator = 0;
  rebuildSurface();
  syncControls();
}

function resetSimulation() {
  state.time = DEFAULTS.time;
  state.isolevel = DEFAULTS.isolevel;
  state.speed = DEFAULTS.speed;
  state.paused = DEFAULTS.paused;
  rebuildAccumulator = 0;
  resetHoldUntil = performance.now() + 350;
  restoreCamera();
  rebuildSurface();
  syncControls();
}

playPauseButton.addEventListener('click', () => {
  state.paused = !state.paused;
  rebuildAccumulator = 0;
  syncControls();
});

stepButton.addEventListener('click', stepSimulation);
resetButton.addEventListener('click', resetSimulation);

speedSelect.addEventListener('change', () => {
  const speed = Number(speedSelect.value);
  if (SPEEDS.includes(speed)) state.speed = speed;
  else speedSelect.value = String(state.speed);
});

timelineSlider.addEventListener('input', () => {
  const sliderValue = Number(timelineSlider.value);
  state.time = wrapTime((sliderValue / SLIDER_MAX) * DURATION);
  rebuildAccumulator = 0;
  rebuildSurface();
});

isolevelInput.addEventListener('input', () => {
  if (isolevelInput.classList.contains('invalid')) clearIsoFeedback();
});

isolevelInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitIsolevel();
  }
});

isolevelInput.addEventListener('change', () => {
  if (isolevelInput.value.trim() === lastCommittedIso) return;
  commitIsolevel();
});

window.addEventListener('resize', applyViewportProjection);

function animate(timestamp) {
  requestAnimationFrame(animate);
  const delta = Math.min(Math.max((timestamp - previousTimestamp) / 1000, 0), 0.25);
  previousTimestamp = timestamp;
  if (!state.paused && timestamp >= resetHoldUntil) {
    state.time = wrapTime(state.time + delta * state.speed);
    rebuildAccumulator += delta;
    if (rebuildAccumulator >= REBUILD_INTERVAL) {
      rebuildAccumulator = 0;
      rebuildSurface();
    } else {
      updateReadouts();
    }
  }
  controls.update();
  renderer.render(scene, camera);
}

applyViewportProjection();
restoreCamera();
rebuildSurface();
syncControls();
requestAnimationFrame(animate);

const laboratory = {
  defaults: { ...DEFAULTS },
  get state() {
    return {
      ...state,
      triangleCount: stats.triangleCount,
      geometryId: surfaceMesh.geometry.uuid,
      cameraPosition: camera.position.toArray(),
      cameraTarget: controls.target.toArray()
    };
  },
  get centers() {
    return centers.map((center) => center.toArray());
  },
  three: { renderer, scene, camera, controls, surfaceMesh, surfaceMaterial, field },
  rebuild: rebuildSurface,
  step: stepSimulation,
  reset: resetSimulation,
  setTime(value) {
    if (!Number.isFinite(value)) return;
    state.time = wrapTime(value);
    rebuildSurface();
  }
};
window.__isosurfaceLab = laboratory;
window.isosurfaceLab = laboratory;
