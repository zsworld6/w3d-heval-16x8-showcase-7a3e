import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const DEFAULT_STATE = Object.freeze({
  time: 4.8,
  isoLevel: 1,
  speed: 1,
  playing: true,
});

const LOOP_DURATION = 20;
const FIELD_BOUND = 2.8;
const FIELD_SIZE = FIELD_BOUND * 2;
const GRID_RESOLUTION = window.innerWidth <= 760 ? 34 : 40;
const SOFTENING = 0.055;
const ISO_MIN = 0.5;
const ISO_MAX = 3;
const STEP_SECONDS = 0.1;
const REBUILD_INTERVAL = 1 / 24;
const CAMERA_HOME = new THREE.Vector3(5.35, 3.75, 6.45);
const TARGET_HOME = new THREE.Vector3(0, 0.03, 0);

const viewport = document.querySelector('#viewport');
const canvas = document.querySelector('#scene');
const triangleCountEl = document.querySelector('#triangleCount');
const buildTimeEl = document.querySelector('#buildTime');
const gridResolutionEl = document.querySelector('#gridResolution');
const isoStatEl = document.querySelector('#isoStat');
const viewportTimeEl = document.querySelector('#viewportTime');
const statusTextEl = document.querySelector('#statusText');
const playButton = document.querySelector('#playButton');
const playLabel = document.querySelector('#playLabel');
const stepButton = document.querySelector('#stepButton');
const resetButton = document.querySelector('#resetButton');
const resetTopButton = document.querySelector('#resetTopButton');
const timeline = document.querySelector('#timeline');
const timelineReadout = document.querySelector('#timelineReadout');
const speedReadout = document.querySelector('#speedReadout');
const speedButtons = [...document.querySelectorAll('.speed-option')];
const isoForm = document.querySelector('#isoForm');
const isoInput = document.querySelector('#isoInput');
const isoInputWrap = document.querySelector('#isoInputWrap');
const isoError = document.querySelector('#isoError');
const toast = document.querySelector('#toast');

const state = {
  ...DEFAULT_STATE,
  committedIso: DEFAULT_STATE.isoLevel,
  playing: DEFAULT_STATE.playing,
  triangleCount: 0,
  buildMs: 0,
  lastBuildAt: -Infinity,
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05090c, 0.026);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.copy(CAMERA_HOME);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const controls = new OrbitControls(camera, canvas);
controls.target.copy(TARGET_HOME);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 4.4;
controls.maxDistance = 15;
controls.rotateSpeed = 0.7;
controls.zoomSpeed = 0.65;
controls.enablePan = false;
controls.update();

scene.add(new THREE.HemisphereLight(0xbafff0, 0x070912, 1.65));

const keyLight = new THREE.DirectionalLight(0xe8fff9, 3.6);
keyLight.position.set(4.5, 5.8, 4.2);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x5d78ff, 2.25);
fillLight.position.set(-5.5, 1.5, -3.4);
scene.add(fillLight);

const rimLight = new THREE.PointLight(0xff5c9b, 32, 18, 2);
rimLight.position.set(-3.8, -1.8, 4.8);
scene.add(rimLight);

const coreLight = new THREE.PointLight(0x50ffda, 9, 8, 2);
coreLight.position.set(0, 0.15, 0);
scene.add(coreLight);

const grid = new THREE.GridHelper(13, 26, 0x245b5d, 0x103034);
grid.position.y = -2.62;
grid.material.transparent = true;
grid.material.opacity = 0.34;
grid.material.depthWrite = false;
scene.add(grid);

const ringMaterialOuter = new THREE.LineBasicMaterial({
  color: 0x2c756f,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
});
const ringMaterialInner = new THREE.LineBasicMaterial({
  color: 0x4fc7b8,
  transparent: true,
  opacity: 0.24,
  depthWrite: false,
});
const outerRing = makeCircle(3.22, -2.6, 160, ringMaterialOuter);
const innerRing = makeCircle(2.72, -2.59, 140, ringMaterialInner);
scene.add(outerRing, innerRing);

const boundsGeometry = new THREE.EdgesGeometry(
  new THREE.BoxGeometry(FIELD_SIZE, FIELD_SIZE, FIELD_SIZE),
);
const boundsMaterial = new THREE.LineBasicMaterial({
  color: 0x5ea9a2,
  transparent: true,
  opacity: 0.1,
  depthWrite: false,
});
const fieldBounds = new THREE.LineSegments(boundsGeometry, boundsMaterial);
scene.add(fieldBounds);

const dustGeometry = new THREE.BufferGeometry();
const dustPositions = new Float32Array(210 * 3);
for (let i = 0; i < 210; i += 1) {
  const radius = 3.2 + Math.random() * 5.8;
  const theta = Math.random() * Math.PI * 2;
  const y = (Math.random() - 0.5) * 8.5;
  dustPositions[i * 3] = Math.cos(theta) * radius;
  dustPositions[i * 3 + 1] = y;
  dustPositions[i * 3 + 2] = Math.sin(theta) * radius;
}
dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
const dustMaterial = new THREE.PointsMaterial({
  color: 0x6dd9cc,
  size: 0.023,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
});
const dust = new THREE.Points(dustGeometry, dustMaterial);
scene.add(dust);

const surfaceMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.27,
  metalness: 0.22,
  emissive: 0x062f31,
  emissiveIntensity: 0.62,
  side: THREE.DoubleSide,
  flatShading: false,
});

const wireMaterial = new THREE.MeshBasicMaterial({
  color: 0xd5fff7,
  wireframe: true,
  transparent: true,
  opacity: 0.047,
  side: THREE.DoubleSide,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

const emptyGeometry = new THREE.BufferGeometry();
const surfaceMesh = new THREE.Mesh(emptyGeometry, surfaceMaterial);
surfaceMesh.frustumCulled = false;
const wireMesh = new THREE.Mesh(emptyGeometry, wireMaterial);
wireMesh.frustumCulled = false;
wireMesh.renderOrder = 2;
scene.add(surfaceMesh, wireMesh);

const colorPalette = makeColorPalette(48);
const field = new Float32Array(GRID_RESOLUTION ** 3);
const gradient = new Float32Array(GRID_RESOLUTION ** 3 * 3);
const positions = [];
const normals = [];
const colors = [];

gridResolutionEl.textContent = String(GRID_RESOLUTION);

let toastTimer = 0;
let scrubWasPlaying = false;
let lastTimestamp = performance.now();
let clockElapsed = 0;

function makeCircle(radius, y, segments, material) {
  const points = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
  }
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), material);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function makeColorPalette(levels) {
  const palette = new Float32Array(levels * 3);
  const low = new THREE.Color('#1752b7');
  const middle = new THREE.Color('#00baa9');
  const high = new THREE.Color('#aeffe6');
  const scratch = new THREE.Color();

  for (let i = 0; i < levels; i += 1) {
    const t = i / (levels - 1);
    if (t < 0.53) {
      scratch.copy(low).lerp(middle, t / 0.53);
    } else {
      scratch.copy(middle).lerp(high, (t - 0.53) / 0.47);
    }
    palette[i * 3] = scratch.r;
    palette[i * 3 + 1] = scratch.g;
    palette[i * 3 + 2] = scratch.b;
  }

  return palette;
}

function getOrbitalCenters(time) {
  const phase = (time / LOOP_DURATION) * Math.PI * 2;
  return [
    {
      x: Math.cos(phase * 3 + 0.35) * 0.95,
      y: Math.sin(phase * 2 + 1.15) * 0.57,
      z: Math.sin(phase * 2 + 2.35) * 0.75,
      weight: 0.76,
    },
    {
      x: Math.cos(phase * 2 + 2.25) * 0.88,
      y: Math.cos(phase * 3 + 3.75) * 0.66,
      z: Math.sin(phase * 3 + 0.85) * 0.8,
      weight: 0.67,
    },
    {
      x: Math.sin(phase * 3 + 4.45) * 0.87,
      y: Math.sin(phase * 2 + 0.4) * 0.72,
      z: Math.cos(phase * 2 + 5.15) * 0.82,
      weight: 0.58,
    },
    {
      x: Math.cos(phase * 2 + 5.7) * 0.5,
      y: Math.cos(phase * 2 + 2.1) * 0.4,
      z: Math.sin(phase * 3 + 3.3) * 0.48,
      weight: 0.4,
    },
  ];
}

function sampleField(time) {
  const resolution = GRID_RESOLUTION;
  const sizeSq = resolution * resolution;
  const stride = FIELD_SIZE / (resolution - 1);
  const centers = getOrbitalCenters(time);

  for (let z = 0; z < resolution; z += 1) {
    const pz = -FIELD_BOUND + z * stride;
    for (let y = 0; y < resolution; y += 1) {
      const py = -FIELD_BOUND + y * stride;
      const row = z * sizeSq + y * resolution;
      for (let x = 0; x < resolution; x += 1) {
        const px = -FIELD_BOUND + x * stride;
        let density = 0;

        for (let c = 0; c < centers.length; c += 1) {
          const center = centers[c];
          const dx = px - center.x;
          const dy = py - center.y;
          const dz = pz - center.z;
          density += center.weight / (dx * dx + dy * dy + dz * dz + SOFTENING);
        }

        field[row + x] = -density;
      }
    }
  }

  for (let z = 0; z < resolution; z += 1) {
    const zPrev = Math.max(0, z - 1);
    const zNext = Math.min(resolution - 1, z + 1);
    const zDenominator = (zNext - zPrev) * stride;

    for (let y = 0; y < resolution; y += 1) {
      const yPrev = Math.max(0, y - 1);
      const yNext = Math.min(resolution - 1, y + 1);
      const yDenominator = (yNext - yPrev) * stride;

      for (let x = 0; x < resolution; x += 1) {
        const xPrev = Math.max(0, x - 1);
        const xNext = Math.min(resolution - 1, x + 1);
        const xDenominator = (xNext - xPrev) * stride;
        const index = z * sizeSq + y * resolution + x;
        const gradientIndex = index * 3;

        gradient[gradientIndex] =
          (field[z * sizeSq + y * resolution + xPrev] -
            field[z * sizeSq + y * resolution + xNext]) /
          xDenominator;
        gradient[gradientIndex + 1] =
          (field[z * sizeSq + yPrev * resolution + x] -
            field[z * sizeSq + yNext * resolution + x]) /
          yDenominator;
        gradient[gradientIndex + 2] =
          (field[zPrev * sizeSq + y * resolution + x] -
            field[zNext * sizeSq + y * resolution + x]) /
          zDenominator;
      }
    }
  }
}

function extractSurface(time, isoLevel) {
  const startedAt = performance.now();
  const resolution = GRID_RESOLUTION;
  const sizeSq = resolution * resolution;
  const stride = FIELD_SIZE / (resolution - 1);
  const iso = -isoLevel;
  const maxCorner = resolution - 2;
  const cornerOffsets = [
    0,
    1,
    resolution,
    resolution + 1,
    sizeSq,
    sizeSq + 1,
    sizeSq + resolution,
    sizeSq + resolution + 1,
  ];
  const cornerX = [0, 1, 0, 1, 0, 1, 0, 1];
  const cornerY = [0, 0, 1, 1, 0, 0, 1, 1];
  const cornerZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const edgeCorners = [
    [0, 1],
    [1, 3],
    [2, 3],
    [0, 2],
    [4, 5],
    [5, 7],
    [6, 7],
    [4, 6],
    [0, 4],
    [1, 5],
    [3, 7],
    [2, 6],
  ];
  const values = new Float32Array(8);
  const offsets = new Int32Array(8);
  const edgePosition = new Float32Array(36);
  const edgeNormal = new Float32Array(36);
  const edgeColor = new Float32Array(36);
  const paletteSteps = colorPalette.length / 3;

  positions.length = 0;
  normals.length = 0;
  colors.length = 0;

  sampleField(time);

  for (let z = 0; z < maxCorner; z += 1) {
    for (let y = 0; y < maxCorner; y += 1) {
      for (let x = 0; x < maxCorner; x += 1) {
        const base = z * sizeSq + y * resolution + x;
        let cubeIndex = 0;

        for (let corner = 0; corner < 8; corner += 1) {
          const offset = base + cornerOffsets[corner];
          offsets[corner] = offset;
          values[corner] = field[offset];
          if (values[corner] < iso) {
            cubeIndex |= 1 << corner;
          }
        }

        const edgeMask = edgeTable[cubeIndex];
        if (edgeMask === 0) {
          continue;
        }

        for (let edge = 0; edge < 12; edge += 1) {
          if ((edgeMask & (1 << edge)) === 0) {
            continue;
          }

          const [cornerA, cornerB] = edgeCorners[edge];
          const valueA = values[cornerA];
          const valueB = values[cornerB];
          let mu = (iso - valueA) / (valueB - valueA);
          if (!Number.isFinite(mu)) {
            mu = 0.5;
          }
          mu = Math.min(1, Math.max(0, mu));

          const ax = x + cornerX[cornerA];
          const ay = y + cornerY[cornerA];
          const az = z + cornerZ[cornerA];
          const bx = x + cornerX[cornerB];
          const by = y + cornerY[cornerB];
          const bz = z + cornerZ[cornerB];

          const px = -FIELD_BOUND + lerp(ax, bx, mu) * stride;
          const py = -FIELD_BOUND + lerp(ay, by, mu) * stride;
          const pz = -FIELD_BOUND + lerp(az, bz, mu) * stride;

          const gradientA = offsets[cornerA] * 3;
          const gradientB = offsets[cornerB] * 3;
          let nx = lerp(gradient[gradientA], gradient[gradientB], mu);
          let ny = lerp(gradient[gradientA + 1], gradient[gradientB + 1], mu);
          let nz = lerp(gradient[gradientA + 2], gradient[gradientB + 2], mu);
          const normalLengthSq = nx * nx + ny * ny + nz * nz;
          if (normalLengthSq > 1e-12) {
            const inverseLength = 1 / Math.sqrt(normalLengthSq);
            nx *= inverseLength;
            ny *= inverseLength;
            nz *= inverseLength;
          } else {
            const inverseLength = 1 / Math.max(1e-6, Math.hypot(px, py, pz));
            nx = px * inverseLength;
            ny = py * inverseLength;
            nz = pz * inverseLength;
          }

          const colorHeight = Math.min(1, Math.max(0, (py + FIELD_BOUND) / FIELD_SIZE));
          const colorIndex = Math.min(paletteSteps - 1, Math.floor(colorHeight * paletteSteps));

          const edgeOffset = edge * 3;
          edgePosition[edgeOffset] = px;
          edgePosition[edgeOffset + 1] = py;
          edgePosition[edgeOffset + 2] = pz;
          edgeNormal[edgeOffset] = nx;
          edgeNormal[edgeOffset + 1] = ny;
          edgeNormal[edgeOffset + 2] = nz;
          edgeColor[edgeOffset] = colorPalette[colorIndex * 3];
          edgeColor[edgeOffset + 1] = colorPalette[colorIndex * 3 + 1];
          edgeColor[edgeOffset + 2] = colorPalette[colorIndex * 3 + 2];
        }

        const triOffset = cubeIndex * 16;
        for (let i = 0; i < 16; i += 3) {
          const edgeA = triTable[triOffset + i];
          if (edgeA === -1) {
            break;
          }
          const edgeB = triTable[triOffset + i + 1];
          const edgeC = triTable[triOffset + i + 2];
          appendVertex(edgeA);
          appendVertex(edgeB);
          appendVertex(edgeC);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), FIELD_SIZE * 0.72);

  state.triangleCount = positions.length / 9;
  state.buildMs = performance.now() - startedAt;
  return geometry;

  function appendVertex(edge) {
    const offset = edge * 3;
    positions.push(
      edgePosition[offset],
      edgePosition[offset + 1],
      edgePosition[offset + 2],
    );
    normals.push(edgeNormal[offset], edgeNormal[offset + 1], edgeNormal[offset + 2]);
    colors.push(edgeColor[offset], edgeColor[offset + 1], edgeColor[offset + 2]);
  }
}

function replaceGeometry(geometry) {
  const previous = surfaceMesh.geometry;
  surfaceMesh.geometry = geometry;
  wireMesh.geometry = geometry;
  previous.dispose();
}

function rebuildSurface() {
  replaceGeometry(extractSurface(state.time, state.isoLevel));
  state.lastBuildAt = clockElapsed;
  triangleCountEl.textContent = state.triangleCount.toLocaleString('en-US');
  buildTimeEl.textContent = state.buildMs.toFixed(1);
}

function wrapTime(time) {
  return ((time % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
}

function formatTimestamp(time) {
  return wrapTime(time).toFixed(2).padStart(5, '0');
}

function updateTimelineUI() {
  const progress = Math.min(1, Math.max(0, state.time / LOOP_DURATION));
  const timestamp = formatTimestamp(state.time);
  timeline.value = String(state.time);
  timeline.style.setProperty('--fill', `${progress * 100}%`);
  timelineReadout.textContent = `${timestamp} / ${LOOP_DURATION.toFixed(2)} s`;
  viewportTimeEl.textContent = timestamp;
}

function updatePlaybackUI() {
  document.body.classList.toggle('is-paused', !state.playing);
  statusTextEl.textContent = state.playing ? 'Simulation live' : 'Simulation paused';
  playLabel.textContent = state.playing ? 'Pause' : 'Play';
  playButton.setAttribute('aria-pressed', String(state.playing));
  playButton.setAttribute('aria-label', state.playing ? 'Pause simulation' : 'Play simulation');
}

function updateSpeedUI() {
  speedReadout.textContent = `${state.speed.toFixed(2)}×`;
  for (const button of speedButtons) {
    const selected = Number(button.dataset.speed) === state.speed;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
}

function updateIsoUI() {
  isoStatEl.textContent = state.isoLevel.toFixed(2);
  isoInput.value = state.isoLevel.toFixed(2);
}

function clearIsoError() {
  isoInputWrap.classList.remove('has-error');
  isoInput.removeAttribute('aria-invalid');
  isoError.textContent = '';
}

function showIsoError(message) {
  isoInputWrap.classList.add('has-error');
  isoInput.setAttribute('aria-invalid', 'true');
  isoError.textContent = message;
}

function commitIsoLevel() {
  const raw = isoInput.value.trim();
  const parsed = Number(raw);

  if (raw === '' || !Number.isFinite(parsed) || parsed < ISO_MIN || parsed > ISO_MAX) {
    showIsoError(`Use a number from ${ISO_MIN.toFixed(2)} to ${ISO_MAX.toFixed(2)}.`);
    return false;
  }

  clearIsoError();
  const rounded = Math.round(parsed * 100) / 100;
  state.committedIso = rounded;
  isoInput.value = rounded.toFixed(2);

  if (rounded !== state.isoLevel) {
    state.isoLevel = rounded;
    isoStatEl.textContent = rounded.toFixed(2);
    rebuildSurface();
  }
  return true;
}

function seekTo(time, rebuild = true) {
  state.time = wrapTime(time);
  updateTimelineUI();
  if (rebuild) {
    rebuildSurface();
  }
}

function stepSimulation() {
  state.playing = false;
  updatePlaybackUI();
  seekTo(state.time + STEP_SECONDS);
  stepButton.classList.add('is-active');
  window.setTimeout(() => stepButton.classList.remove('is-active'), 140);
}

function resetSimulation() {
  state.time = DEFAULT_STATE.time;
  state.isoLevel = DEFAULT_STATE.isoLevel;
  state.committedIso = DEFAULT_STATE.isoLevel;
  state.speed = DEFAULT_STATE.speed;
  state.playing = DEFAULT_STATE.playing;
  clearIsoError();
  updatePlaybackUI();
  updateSpeedUI();
  updateIsoUI();
  updateTimelineUI();
  camera.position.copy(CAMERA_HOME);
  controls.target.copy(TARGET_HOME);
  controls.update();
  rebuildSurface();
  showToast('Laboratory reset to defaults');
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 1800);
}

function resizeRenderer() {
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  const aspect = width / height;
  camera.aspect = aspect;
  camera.fov = aspect < 0.9 ? 42 : 38;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

playButton.addEventListener('click', () => {
  state.playing = !state.playing;
  updatePlaybackUI();
});

stepButton.addEventListener('click', stepSimulation);
resetButton.addEventListener('click', resetSimulation);
resetTopButton.addEventListener('click', resetSimulation);

timeline.addEventListener('pointerdown', () => {
  scrubWasPlaying = state.playing;
  state.playing = false;
  updatePlaybackUI();
});

timeline.addEventListener('input', () => {
  seekTo(Number(timeline.value));
});

window.addEventListener('pointerup', () => {
  if (scrubWasPlaying) {
    state.playing = true;
    updatePlaybackUI();
  }
  scrubWasPlaying = false;
});

for (const button of speedButtons) {
  button.addEventListener('click', () => {
    state.speed = Number(button.dataset.speed);
    updateSpeedUI();
  });
}

isoForm.addEventListener('submit', (event) => {
  event.preventDefault();
  commitIsoLevel();
});

isoInput.addEventListener('input', () => {
  if (isoInputWrap.classList.contains('has-error')) {
    clearIsoError();
  }
});

isoInput.addEventListener('blur', () => {
  if (isoInput.value.trim() !== state.isoLevel.toFixed(2)) {
    commitIsoLevel();
  }
});

window.addEventListener('keydown', (event) => {
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, button, a, [contenteditable="true"]')
  ) {
    return;
  }

  if (event.code === 'Space') {
    event.preventDefault();
    state.playing = !state.playing;
    updatePlaybackUI();
  } else if (event.code === 'ArrowRight') {
    event.preventDefault();
    stepSimulation();
  }
});

if (typeof ResizeObserver !== 'undefined') {
  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(viewport);
} else {
  window.addEventListener('resize', resizeRenderer);
}

resizeRenderer();
updatePlaybackUI();
updateSpeedUI();
updateIsoUI();
updateTimelineUI();
rebuildSurface();

function animate(timestamp) {
  requestAnimationFrame(animate);

  const delta = Math.min(0.05, Math.max(0, (timestamp - lastTimestamp) / 1000));
  lastTimestamp = timestamp;
  clockElapsed += delta;

  if (state.playing) {
    state.time = wrapTime(state.time + delta * state.speed);
    updateTimelineUI();
    if (clockElapsed - state.lastBuildAt >= REBUILD_INTERVAL) {
      rebuildSurface();
    }
  }

  dust.rotation.y += delta * 0.018;
  rimLight.position.x = Math.cos(clockElapsed * 0.28) * 4.2;
  rimLight.position.z = Math.sin(clockElapsed * 0.28) * 4.2;

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
