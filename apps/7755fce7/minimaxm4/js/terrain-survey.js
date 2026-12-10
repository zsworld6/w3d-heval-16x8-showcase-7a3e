import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const noise = window.noise;
if (!noise || typeof noise.seed !== 'function' || typeof noise.simplex3 !== 'function') {
  throw new Error('js/perlin.js must be loaded before js/terrain-survey.js');
}

/* ------------------------------------------------------------------ *
 * Configuration
 * ------------------------------------------------------------------ */

const NOISE_SEED = 1337;
const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const NOISE_OCTAVES = 5;
const TIME_RATE = 0.2;
const MAX_FRAME_DELTA = 1.0;
const HALF = TERRAIN_SIZE / 2;
const BOUNDS = { minX: -HALF, maxX: HALF, minY: -HALF, maxY: HALF };
const MIN_SEPARATION = 2.0;
const POST_OFFSET = 0.35;
const INITIAL_SELECTED_ID = 'survey-1';
const INITIAL_POSTS = [
  { id: 'survey-1', x: -6.0, y: -4.0 },
  { id: 'survey-2', x: 5.0, y: -2.5 },
  { id: 'survey-3', x: 0.0, y: 5.5 },
];

const POLE_BOTTOM = -0.9;
const POLE_TOP = 1.9;
const POLE_LENGTH = POLE_TOP - POLE_BOTTOM;
const HEAD_Z = POLE_TOP + 0.22;
const RING_Z = 0.45;
const CONE_Z = HEAD_Z + 0.85;
const PICK_Z = 1.0;
const PICK_LENGTH = 3.4;
const FIT_MARGIN = 0.84;
const MIN_TERRAIN_HEIGHT = 3.5 * Math.pow(0.5, 0.2);
const MAX_TERRAIN_HEIGHT = 3.5 * Math.pow(2.5, 0.2);

const CAMERA_ELEVATION = THREE.MathUtils.degToRad(34);
const CAMERA_AZIMUTH = THREE.MathUtils.degToRad(16);
const CAMERA_DIRECTION = new THREE.Vector3(
  Math.sin(CAMERA_AZIMUTH) * Math.cos(CAMERA_ELEVATION),
  Math.sin(CAMERA_ELEVATION),
  Math.cos(CAMERA_AZIMUTH) * Math.cos(CAMERA_ELEVATION)
);

const NUMERIC_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/* ------------------------------------------------------------------ *
 * DOM
 * ------------------------------------------------------------------ */

const host = document.getElementById('canvas-host');
const labelsHost = document.getElementById('labels');

const ui = {
  timeInput: document.getElementById('time-input'),
  timeReadout: document.getElementById('time-readout'),
  pauseBtn: document.getElementById('pause-btn'),
  resumeBtn: document.getElementById('resume-btn'),
  applyTimeBtn: document.getElementById('apply-time-btn'),
  runState: document.getElementById('run-state'),
  postList: document.getElementById('post-list'),
  selectedId: document.getElementById('selected-id'),
  selectedZ: document.getElementById('selected-z'),
  xInput: document.getElementById('x-input'),
  yInput: document.getElementById('y-input'),
  moveBtn: document.getElementById('move-btn'),
  resetBtn: document.getElementById('reset-btn'),
  error: document.getElementById('error'),
  status: document.getElementById('status'),
  specs: document.getElementById('specs'),
  rulesHint: document.getElementById('rules-hint'),
};

/* ------------------------------------------------------------------ *
 * Scene, camera, renderer, controls
 * ------------------------------------------------------------------ */

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 10000);

let renderer = null;
let canvas;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  canvas = renderer.domElement;
  renderer.setClearColor(0xffffff);
  /*
   * three r160 reads light intensities as physical units, which makes the
   * original demo's light values roughly PI times darker than when it was
   * written. A linear exposure of PI restores the original look without
   * touching the light or material definitions below.
   */
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = Math.PI;
} catch (error) {
  renderer = null;
  canvas = document.createElement('canvas');
  const message = document.createElement('p');
  message.className = 'viewport-fatal';
  message.textContent = 'WebGL is unavailable: the survey editor is running without 3D rendering.';
  host.appendChild(message);
}
host.appendChild(canvas);

const controls = new OrbitControls(camera, canvas);
controls.minDistance = 5;
controls.maxDistance = 180;

/* ------------------------------------------------------------------ *
 * Terrain plane, material and lights (unchanged from the demo)
 * ------------------------------------------------------------------ */

const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
const position = geometry.attributes.position;

const material = new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false });

const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.name = 'terrain';
/*
 * Same plane and the same 0.3 rad tilt as the demo, rotated so that the
 * displaced +z axis points up: survey posts stand on the surface instead of
 * hanging underneath it.
 */
terrainMesh.rotation.x = -Math.PI / 2 + 0.3;
terrainMesh.frustumCulled = false;
scene.add(terrainMesh);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.y = 70;
pointLight.position.x = 70;
/* keep the light visible: r160 falls off with the square of the distance */
pointLight.decay = 0;
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

/* ------------------------------------------------------------------ *
 * Survey posts
 * ------------------------------------------------------------------ */

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);

const poleMaterial = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.55, metalness: 0.05 });
const headMaterial = new THREE.MeshStandardMaterial({ color: 0x2f6fb3, roughness: 0.45, metalness: 0.1 });
const accentMaterial = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4, metalness: 0.1 });
const pickMaterial = new THREE.MeshBasicMaterial({ visible: false });

const POLE_GEOMETRY = new THREE.CylinderGeometry(0.1, 0.13, POLE_LENGTH, 18).rotateX(Math.PI / 2);
const POLE_SELECTED_GEOMETRY = new THREE.CylinderGeometry(0.16, 0.2, POLE_LENGTH, 18).rotateX(Math.PI / 2);
const HEAD_GEOMETRY = new THREE.SphereGeometry(0.26, 20, 14);
const HEAD_SELECTED_GEOMETRY = new THREE.OctahedronGeometry(0.44, 0);
const RING_GEOMETRY = new THREE.TorusGeometry(0.8, 0.07, 12, 44);
const CONE_GEOMETRY = new THREE.ConeGeometry(0.3, 0.7, 18).rotateX(-Math.PI / 2);
const PICK_GEOMETRY = new THREE.CylinderGeometry(0.5, 0.5, PICK_LENGTH, 12).rotateX(Math.PI / 2);

const posts = INITIAL_POSTS.map((definition) => {
  const object = new THREE.Group();
  object.name = definition.id;
  object.userData = { id: definition.id, kind: 'survey-post', selected: false };

  const pole = new THREE.Mesh(POLE_GEOMETRY, poleMaterial);
  pole.name = `${definition.id}-pole`;
  pole.position.z = POLE_BOTTOM + POLE_LENGTH / 2;

  const head = new THREE.Mesh(HEAD_GEOMETRY, headMaterial);
  head.name = `${definition.id}-head`;
  head.position.z = HEAD_Z;

  const ring = new THREE.Mesh(RING_GEOMETRY, accentMaterial);
  ring.name = `${definition.id}-ring`;
  ring.position.z = RING_Z;

  const cone = new THREE.Mesh(CONE_GEOMETRY, accentMaterial);
  cone.name = `${definition.id}-cone`;
  cone.position.z = CONE_Z;

  const pick = new THREE.Mesh(PICK_GEOMETRY, pickMaterial);
  pick.name = `${definition.id}-pick`;
  pick.position.z = PICK_Z;

  object.add(pole, head, pick);
  markerGroup.add(object);

  const listItem = document.querySelector(`[data-post-id="${definition.id}"]`);
  const label = document.createElement('div');
  label.className = 'post-label';
  label.textContent = definition.id;
  labelsHost.appendChild(label);

  return {
    id: definition.id,
    x: definition.x,
    y: definition.y,
    z: 0,
    object,
    pole,
    head,
    ring,
    cone,
    pick,
    listItem,
    coordsEl: listItem ? listItem.querySelector('.post-coords') : null,
    label,
    labelZ: HEAD_Z + 0.5,
  };
});

/* ------------------------------------------------------------------ *
 * State
 * ------------------------------------------------------------------ */

let controlledTime = 0;
let isPaused = false;
let selectedId = INITIAL_SELECTED_ID;
let lastError = null;
let lastStatus = null;
let viewportWidth = 1;
let viewportHeight = 1;
let cameraFramed = false;
let lastFrameMs = null;
let frameCount = 0;

function selectedPost() {
  return posts.find((post) => post.id === selectedId) || posts[0];
}

/* ------------------------------------------------------------------ *
 * Procedural terrain (five octaves + non-linear remap)
 * ------------------------------------------------------------------ */

function terrain(x, y, time) {
  const noiseOctaves = NOISE_OCTAVES;
  const depth = time * TIME_RATE;
  let a = 0.0;
  let scale = 2.0;
  let freq = 0.05;
  for (let n = 0; n < noiseOctaves; n++) {
    a += Math.abs(scale * noise.simplex3(x * freq + 2.4, y * freq - 1.3, depth));
    scale *= 0.5;
    freq *= 2.0;
  }
  return 3.5 * Math.pow(Math.sin(a * 4) + 1.5, 0.2);
}

function sampleHeight(x, y, time = controlledTime) {
  return terrain(x, y, time);
}

function updateMarkers() {
  for (const post of posts) {
    post.z = sampleHeight(post.x, post.y);
    post.object.position.set(post.x, post.y, post.z + POST_OFFSET);
  }
}

function updateTerrain() {
  const array = position.array;
  const time = controlledTime;
  for (let i = 0, offset = 0; i < position.count; i++, offset += 3) {
    array[offset + 2] = terrain(array[offset], array[offset + 1], time);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  updateMarkers();
}

/* ------------------------------------------------------------------ *
 * Selection
 * ------------------------------------------------------------------ */

function applySelectionVisuals() {
  for (const post of posts) {
    const selected = post.id === selectedId;
    post.object.userData.selected = selected;
    post.pole.geometry = selected ? POLE_SELECTED_GEOMETRY : POLE_GEOMETRY;
    post.head.geometry = selected ? HEAD_SELECTED_GEOMETRY : HEAD_GEOMETRY;
    post.head.material = selected ? accentMaterial : headMaterial;
    if (selected) {
      post.object.add(post.ring, post.cone);
    } else {
      post.object.remove(post.ring, post.cone);
    }
    post.labelZ = selected ? CONE_Z + 0.6 : HEAD_Z + 0.5;
    post.label.classList.toggle('is-selected', selected);
  }
}

function selectPost(id, options = {}) {
  if (!posts.some((post) => post.id === id)) {
    return false;
  }
  selectedId = id;
  applySelectionVisuals();
  refreshPostUi();
  syncMoveInputs();
  if (!options.silent) {
    renderNow();
  }
  return true;
}

/* ------------------------------------------------------------------ *
 * UI helpers
 * ------------------------------------------------------------------ */

function format(value) {
  return value.toFixed(2);
}

function parseNumeric(input) {
  if (input.validity && input.validity.badInput) return NaN;
  const raw = String(input.value === null || input.value === undefined ? '' : input.value).trim();
  if (raw === '' || !NUMERIC_PATTERN.test(raw)) return NaN;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
}

function clearFieldErrors() {
  ui.xInput.removeAttribute('aria-invalid');
  ui.yInput.removeAttribute('aria-invalid');
  ui.timeInput.removeAttribute('aria-invalid');
}

function clearError() {
  lastError = null;
  ui.error.textContent = '';
  ui.error.hidden = true;
  clearFieldErrors();
}

function showError(message, field) {
  lastError = message;
  lastStatus = null;
  ui.status.textContent = '';
  ui.status.hidden = true;
  ui.error.textContent = message;
  ui.error.hidden = false;
  clearFieldErrors();
  if (field) field.setAttribute('aria-invalid', 'true');
}

function setStatus(message) {
  clearError();
  lastStatus = message;
  ui.status.textContent = message;
  ui.status.hidden = false;
}

function syncMoveInputs() {
  const post = selectedPost();
  ui.xInput.value = String(post.x);
  ui.yInput.value = String(post.y);
}

function refreshPostUi() {
  for (const post of posts) {
    const selected = post.id === selectedId;
    if (post.listItem) {
      post.listItem.setAttribute('aria-selected', String(selected));
      post.listItem.tabIndex = selected ? 0 : -1;
    }
    if (post.coordsEl) {
      post.coordsEl.textContent = `x ${format(post.x)} · y ${format(post.y)}`;
    }
  }
  ui.selectedId.textContent = selectedId;
  refreshReadouts();
}

function refreshReadouts() {
  ui.timeReadout.textContent = `${format(controlledTime)} s`;
  ui.selectedZ.textContent = format(selectedPost().z + POST_OFFSET);
}

function refreshRunState() {
  ui.pauseBtn.setAttribute('aria-pressed', String(isPaused));
  ui.resumeBtn.setAttribute('aria-pressed', String(!isPaused));
  ui.runState.textContent = isPaused ? 'Paused' : 'Running';
  ui.runState.dataset.state = isPaused ? 'paused' : 'running';
}

/* ------------------------------------------------------------------ *
 * Commands
 * ------------------------------------------------------------------ */

function setPaused(paused) {
  isPaused = Boolean(paused);
  refreshRunState();
  setStatus(isPaused ? 'Animation paused.' : 'Animation resumed.');
  renderNow();
  return isPaused;
}

function applyTime(value) {
  controlledTime = value;
  updateTerrain();
  refreshReadouts();
  renderNow();
  return controlledTime;
}

function moveSelected(x, y) {
  if (!Number.isFinite(x)) {
    showError('Error: x must be a number. Post not moved.', ui.xInput);
    return { ok: false, error: lastError };
  }
  if (!Number.isFinite(y)) {
    showError('Error: y must be a number. Post not moved.', ui.yInput);
    return { ok: false, error: lastError };
  }
  if (x < BOUNDS.minX || x > BOUNDS.maxX) {
    showError(
      `Error: x = ${format(x)} is outside the terrain bounds (${BOUNDS.minX} to ${BOUNDS.maxX}). Post not moved.`,
      ui.xInput
    );
    return { ok: false, error: lastError };
  }
  if (y < BOUNDS.minY || y > BOUNDS.maxY) {
    showError(
      `Error: y = ${format(y)} is outside the terrain bounds (${BOUNDS.minY} to ${BOUNDS.maxY}). Post not moved.`,
      ui.yInput
    );
    return { ok: false, error: lastError };
  }
  for (const other of posts) {
    if (other.id === selectedId) continue;
    const distance = Math.hypot(x - other.x, y - other.y);
    if (distance < MIN_SEPARATION) {
      showError(
        `Error: too close to ${other.id} (distance ${format(distance)}, minimum separation ${format(MIN_SEPARATION)}). Post not moved.`
      );
      return { ok: false, error: lastError };
    }
  }

  const post = selectedPost();
  post.x = x;
  post.y = y;
  updateMarkers();
  refreshPostUi();
  syncMoveInputs();
  setStatus(`${post.id} moved to (${format(x)}, ${format(y)}).`);
  renderNow();
  return { ok: true, post: { id: post.id, x: post.x, y: post.y, z: post.z + POST_OFFSET } };
}

function resetSurvey() {
  INITIAL_POSTS.forEach((definition, index) => {
    posts[index].x = definition.x;
    posts[index].y = definition.y;
  });
  controlledTime = 0;
  isPaused = false;
  selectedId = INITIAL_SELECTED_ID;
  applySelectionVisuals();
  updateTerrain();
  refreshRunState();
  refreshPostUi();
  syncMoveInputs();
  ui.timeInput.value = '0';
  setStatus('Survey reset: posts, selection and time restored, animation running.');
  renderNow();
}

/* ------------------------------------------------------------------ *
 * Picking (list + raycasting)
 * ------------------------------------------------------------------ */

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let pointerDownAt = null;

function pickPostAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  pointerNdc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  markerGroup.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(markerGroup.children, true);
  if (hits.length === 0) return null;
  let node = hits[0].object;
  while (node && node.parent !== markerGroup) node = node.parent;
  return node ? node.name : null;
}

canvas.addEventListener('pointerdown', (event) => {
  pointerDownAt = { x: event.clientX, y: event.clientY };
});

canvas.addEventListener('click', (event) => {
  const down = pointerDownAt;
  pointerDownAt = null;
  if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
  const id = pickPostAt(event.clientX, event.clientY);
  if (id) selectPost(id);
});

ui.postList.addEventListener('click', (event) => {
  const item = event.target.closest('[data-post-id]');
  if (item) selectPost(item.dataset.postId);
});

ui.postList.addEventListener('keydown', (event) => {
  const item = event.target.closest('[data-post-id]');
  if (!item) return;
  const index = posts.findIndex((post) => post.id === item.dataset.postId);
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    selectPost(item.dataset.postId);
    return;
  }
  let next = null;
  if (event.key === 'ArrowDown') next = (index + 1) % posts.length;
  else if (event.key === 'ArrowUp') next = (index - 1 + posts.length) % posts.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = posts.length - 1;
  if (next !== null) {
    event.preventDefault();
    selectPost(posts[next].id);
    posts[next].listItem.focus();
  }
});

/* ------------------------------------------------------------------ *
 * Buttons and inputs
 * ------------------------------------------------------------------ */

ui.pauseBtn.addEventListener('click', () => setPaused(true));
ui.resumeBtn.addEventListener('click', () => setPaused(false));

ui.applyTimeBtn.addEventListener('click', () => {
  const value = parseNumeric(ui.timeInput);
  if (!Number.isFinite(value)) {
    showError('Error: time must be a number. Time not changed.', ui.timeInput);
    return;
  }
  applyTime(value);
  setStatus(`Time set to ${format(value)} s.`);
});

ui.moveBtn.addEventListener('click', () => {
  moveSelected(parseNumeric(ui.xInput), parseNumeric(ui.yInput));
});

ui.resetBtn.addEventListener('click', resetSurvey);

ui.timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') ui.applyTimeBtn.click();
});
ui.xInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') ui.moveBtn.click();
});
ui.yInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') ui.moveBtn.click();
});

/* ------------------------------------------------------------------ *
 * Camera framing and resizing
 * ------------------------------------------------------------------ */

const fitPoint = new THREE.Vector3();

function collectFitPoints() {
  terrainMesh.updateMatrixWorld(true);
  const points = [];
  for (const x of [BOUNDS.minX, BOUNDS.maxX]) {
    for (const y of [BOUNDS.minY, BOUNDS.maxY]) {
      points.push(new THREE.Vector3(x, y, MIN_TERRAIN_HEIGHT).applyMatrix4(terrainMesh.matrixWorld));
      points.push(new THREE.Vector3(x, y, MAX_TERRAIN_HEIGHT).applyMatrix4(terrainMesh.matrixWorld));
    }
  }
  for (const post of posts) {
    points.push(
      new THREE.Vector3(post.x, post.y, post.z + POST_OFFSET + post.labelZ + 0.9).applyMatrix4(terrainMesh.matrixWorld)
    );
  }
  return points;
}

function placeCamera(distance, target) {
  camera.position.copy(target).addScaledVector(CAMERA_DIRECTION, distance);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
}

function fitsAt(distance, target, points) {
  placeCamera(distance, target);
  for (const point of points) {
    fitPoint.copy(point).project(camera);
    if (fitPoint.z <= -1 || fitPoint.z >= 1) return false;
    if (Math.abs(fitPoint.x) > FIT_MARGIN || Math.abs(fitPoint.y) > FIT_MARGIN) return false;
  }
  return true;
}

function frameCamera() {
  const points = collectFitPoints();
  const target = new THREE.Vector3(0, 0, (MIN_TERRAIN_HEIGHT + MAX_TERRAIN_HEIGHT) / 2).applyMatrix4(terrainMesh.matrixWorld);
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  let distance = 30;

  const fitDistance = () => {
    let low = 4;
    let high = 800;
    for (let i = 0; i < 48; i++) {
      const mid = (low + high) / 2;
      if (fitsAt(mid, target, points)) high = mid;
      else low = mid;
    }
    distance = high;
  };

  for (let pass = 0; pass < 3; pass++) {
    fitDistance();
    placeCamera(distance, target);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      fitPoint.copy(point).project(camera);
      minX = Math.min(minX, fitPoint.x);
      maxX = Math.max(maxX, fitPoint.x);
      minY = Math.min(minY, fitPoint.y);
      maxY = Math.max(maxY, fitPoint.y);
    }
    const halfHeight = distance * Math.tan(verticalFov / 2);
    const halfWidth = halfHeight * camera.aspect;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    target
      .addScaledVector(right, ((minX + maxX) / 2) * halfWidth)
      .addScaledVector(up, ((minY + maxY) / 2) * halfHeight);
  }

  fitDistance();
  placeCamera(distance, target);
  controls.target.copy(target);
  controls.update();
}

function resizeRenderer() {
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (width === 0 || height === 0) return;
  viewportWidth = width;
  viewportHeight = height;
  if (renderer) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, true);
  }
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (!cameraFramed) {
    cameraFramed = true;
    frameCamera();
  }
}

/* ------------------------------------------------------------------ *
 * Labels and render loop
 * ------------------------------------------------------------------ */

const labelPoint = new THREE.Vector3();

function updateLabels() {
  for (const post of posts) {
    labelPoint
      .set(post.x, post.y, post.z + POST_OFFSET + post.labelZ)
      .applyMatrix4(terrainMesh.matrixWorld)
      .project(camera);
    const visible =
      labelPoint.z > -1 &&
      labelPoint.z < 1 &&
      Math.abs(labelPoint.x) <= 1.02 &&
      Math.abs(labelPoint.y) <= 1.02;
    if (!visible) {
      post.label.style.transform = 'translate(-9999px, -9999px)';
      continue;
    }
    const x = (labelPoint.x * 0.5 + 0.5) * viewportWidth;
    const y = (-labelPoint.y * 0.5 + 0.5) * viewportHeight;
    post.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
}

function renderNow() {
  controls.update();
  if (renderer) renderer.render(scene, camera);
  updateLabels();
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  if (lastFrameMs === null) lastFrameMs = nowMs;
  const delta = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0), MAX_FRAME_DELTA);
  lastFrameMs = nowMs;

  if (!isPaused) {
    controlledTime += delta;
    updateTerrain();
  }
  controls.update();
  if (renderer) renderer.render(scene, camera);
  updateLabels();

  frameCount += 1;
  if (frameCount % 6 === 0) refreshReadouts();
}

document.addEventListener('visibilitychange', () => {
  lastFrameMs = null;
});

/* ------------------------------------------------------------------ *
 * Public state
 * ------------------------------------------------------------------ */

function getState() {
  scene.updateMatrixWorld();
  return {
    time: controlledTime,
    controlledTime,
    paused: isPaused,
    running: !isPaused,
    selectedId,
    selected: selectedId,
    posts: posts.map((post) => {
      const world = post.object.getWorldPosition(new THREE.Vector3());
      return {
        id: post.id,
        x: post.x,
        y: post.y,
        z: post.z + POST_OFFSET,
        localZ: post.z + POST_OFFSET,
        height: post.z,
        offset: POST_OFFSET,
        selected: post.id === selectedId,
        world: { x: world.x, y: world.y, z: world.z },
      };
    }),
    bounds: { ...BOUNDS },
    minSeparation: MIN_SEPARATION,
    postOffset: POST_OFFSET,
    seed: NOISE_SEED,
    octaves: NOISE_OCTAVES,
    segments: TERRAIN_SEGMENTS,
    terrainSize: TERRAIN_SIZE,
    vertexCount: position.count,
    camera: { position: camera.position.toArray(), target: controls.target.toArray() },
    error: lastError,
    status: lastStatus,
  };
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

noise.seed(NOISE_SEED);

ui.specs.innerHTML = [
  `seed ${NOISE_SEED}`,
  `${NOISE_OCTAVES} octaves`,
  `${TERRAIN_SEGMENTS} × ${TERRAIN_SEGMENTS} segments`,
  `${TERRAIN_SIZE} × ${TERRAIN_SIZE} units`,
]
  .map((entry) => `<span>${entry}</span>`)
  .join('');
ui.rulesHint.textContent = `Terrain bounds ${BOUNDS.minX} to ${BOUNDS.maxX} · minimum post separation ${MIN_SEPARATION.toFixed(1)}`;

updateTerrain();
applySelectionVisuals();
refreshRunState();
refreshPostUi();
syncMoveInputs();
ui.timeInput.value = '0';
resizeRenderer();
renderNow();
requestAnimationFrame(frame);

if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => {
    resizeRenderer();
    renderNow();
  }).observe(host);
} else {
  window.addEventListener('resize', () => {
    resizeRenderer();
    renderNow();
  });
}

window.terrainSurvey = {
  THREE,
  scene,
  camera,
  renderer,
  controls,
  terrainMesh,
  markerGroup,
  getState,
  sampleHeight,
  selectPost,
  moveSelected,
  applyTime,
  resetSurvey,
  setPaused,
  constants: {
    NOISE_SEED,
    TERRAIN_SIZE,
    TERRAIN_SEGMENTS,
    NOISE_OCTAVES,
    TIME_RATE,
    MIN_SEPARATION,
    POST_OFFSET,
    BOUNDS,
    INITIAL_POSTS,
  },
};
