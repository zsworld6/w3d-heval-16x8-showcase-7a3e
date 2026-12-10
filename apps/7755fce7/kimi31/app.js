import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const TERRAIN_HALF = TERRAIN_SIZE / 2;
const NOISE_SEED = 417;
const NOISE_TIME_SCALE = 0.2;
const POST_OFFSET = 0.12;
const MINIMUM_SEPARATION = 3;
const INITIAL_POSTS = [
  { id: 'survey-1', x: -5, y: -4 },
  { id: 'survey-2', x: 4.5, y: -1.5 },
  { id: 'survey-3', x: 0.5, y: 5 }
];

const sceneContainer = document.querySelector('#scene-container');
const viewport = document.querySelector('#viewport');
const pauseButton = document.querySelector('#pause-button');
const pauseLabel = document.querySelector('#pause-label');
const pauseIcon = document.querySelector('#pause-icon');
const resumeIcon = document.querySelector('#resume-icon');
const simulationState = document.querySelector('#simulation-state');
const headerStatus = document.querySelector('#header-status');
const headerStatusDot = document.querySelector('#header-status-dot');
const timeDisplay = document.querySelector('#time-display');
const timeForm = document.querySelector('#time-form');
const timeInput = document.querySelector('#time-input');
const timeMessage = document.querySelector('#time-message');
const moveForm = document.querySelector('#move-form');
const postXInput = document.querySelector('#post-x');
const postYInput = document.querySelector('#post-y');
const moveMessage = document.querySelector('#move-message');
const postList = document.querySelector('#post-list');
const selectedName = document.querySelector('#selected-name');
const sceneSelectedName = document.querySelector('#scene-selected-name');
const sceneSelectedCoordinates = document.querySelector('#scene-selected-coordinates');
const markerLabelsContainer = document.querySelector('#marker-labels');
const loadingState = document.querySelector('#loading-state');

let controlledTime = 0;
let paused = false;
let selectedPostId = 'survey-1';
let posts = INITIAL_POSTS.map((post) => ({ ...post }));
let previousFrameTimestamp = null;

noise.seed(NOISE_SEED);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe2e8df);
scene.fog = new THREE.Fog(0xe2e8df, 46, 92);

const camera = new THREE.PerspectiveCamera(47, 1, 0.1, 1000);
camera.position.set(17, 16, 23);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.setClearColor(0xe2e8df, 1);
renderer.domElement.setAttribute('aria-label', 'Interactive terrain. Drag to orbit, scroll to zoom, or select a survey post.');
renderer.domElement.setAttribute('role', 'img');
sceneContainer.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.8, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 13;
controls.maxDistance = 62;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.48;
controls.panSpeed = 0.7;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.update();
controls.saveState();

const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
const material = new THREE.MeshStandardMaterial({
  color: 0x77aa33,
  side: THREE.DoubleSide,
  wireframe: false
});
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.name = 'segmented-terrain';
terrainMesh.rotation.x = -Math.PI / 2;
scene.add(terrainMesh);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.y = 70;
pointLight.position.x = 70;
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

const groundGrid = new THREE.GridHelper(34, 34, 0x82947e, 0xaab7a4);
groundGrid.position.y = -0.12;
groundGrid.material.transparent = true;
groundGrid.material.opacity = 0.22;
groundGrid.material.depthWrite = false;
scene.add(groundGrid);

const gridPairs = [];
const gridStep = 0.5;
for (let fixed = -8; fixed <= 8; fixed += 2) {
  for (let variable = -TERRAIN_HALF; variable < TERRAIN_HALF; variable += gridStep) {
    gridPairs.push([variable, fixed], [variable + gridStep, fixed]);
    gridPairs.push([fixed, variable], [fixed, variable + gridStep]);
  }
}

for (let variable = -TERRAIN_HALF; variable < TERRAIN_HALF; variable += gridStep) {
  gridPairs.push([variable, -TERRAIN_HALF], [variable + gridStep, -TERRAIN_HALF]);
  gridPairs.push([variable, TERRAIN_HALF], [variable + gridStep, TERRAIN_HALF]);
  gridPairs.push([-TERRAIN_HALF, variable], [-TERRAIN_HALF, variable + gridStep]);
  gridPairs.push([TERRAIN_HALF, variable], [TERRAIN_HALF, variable + gridStep]);
}

const surfaceGridPositions = new Float32Array(gridPairs.length * 3);
const surfaceGridGeometry = new THREE.BufferGeometry();
surfaceGridGeometry.setAttribute('position', new THREE.BufferAttribute(surfaceGridPositions, 3));
const surfaceGrid = new THREE.LineSegments(
  surfaceGridGeometry,
  new THREE.LineBasicMaterial({ color: 0x294f31, transparent: true, opacity: 0.2, depthWrite: false })
);
surfaceGrid.name = 'terrain-survey-grid';
surfaceGrid.renderOrder = 1;
terrainMesh.add(surfaceGrid);

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);

const markerMaterials = {
  foot: new THREE.MeshStandardMaterial({ color: 0x244333, roughness: 0.85 }),
  pole: new THREE.MeshStandardMaterial({ color: 0xf0f0d9, roughness: 0.65 }),
  beacon: new THREE.MeshStandardMaterial({ color: 0xe5edcf, roughness: 0.55 }),
  selected: new THREE.MeshStandardMaterial({ color: 0xdfff8c, roughness: 0.5 }),
  hit: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
};

const markerParts = new Map();
const markerLabels = new Map();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const projectedPosition = new THREE.Vector3();

function sampleHeight(x, y) {
  let amplitude = 0;
  let scale = 2;
  let frequency = 0.05;
  const noiseTime = controlledTime * NOISE_TIME_SCALE;

  for (let octave = 0; octave < 5; octave += 1) {
    amplitude += Math.abs(scale * noise.simplex3(
      x * frequency + 2.4,
      y * frequency - 1.3,
      noiseTime
    ));
    scale *= 0.5;
    frequency *= 2;
  }

  return 3.5 * Math.pow(Math.sin(amplitude * 4) + 1.5, 0.2);
}

function createPostMarker(post) {
  const marker = new THREE.Group();
  marker.name = post.id;
  marker.userData.postId = post.id;
  marker.userData.isSurveyPost = true;

  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.1, 16), markerMaterials.foot);
  foot.rotation.x = Math.PI / 2;
  foot.position.z = 0.05;
  marker.add(foot);

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.022, 8, 32), markerMaterials.pole);
  baseRing.position.z = 0.025;
  marker.add(baseRing);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.94, 10), markerMaterials.pole);
  pole.rotation.x = Math.PI / 2;
  pole.position.z = 0.55;
  marker.add(pole);

  const flagGeometry = new THREE.BufferGeometry();
  flagGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0.03, 0, 0.88,
    0.5, 0, 0.79,
    0.03, 0, 0.65
  ], 3));
  flagGeometry.computeVertexNormals();
  const flagMaterial = new THREE.MeshStandardMaterial({ color: 0xf3f2d9, side: THREE.DoubleSide, roughness: 0.8 });
  const flag = new THREE.Mesh(flagGeometry, flagMaterial);
  marker.add(flag);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), markerMaterials.beacon);
  beacon.position.z = 1.08;
  marker.add(beacon);

  const selectedBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), markerMaterials.selected);
  selectedBeacon.position.z = 1.13;
  selectedBeacon.visible = false;
  marker.add(selectedBeacon);

  const selectionAssembly = new THREE.Group();
  const selectionRing = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.027, 8, 40), markerMaterials.selected);
  selectionRing.position.z = 0.035;
  selectionAssembly.add(selectionRing);

  const tickGeometry = new THREE.BoxGeometry(0.19, 0.035, 0.025);
  for (let index = 0; index < 4; index += 1) {
    const angle = index * Math.PI / 2;
    const tick = new THREE.Mesh(tickGeometry, markerMaterials.selected);
    tick.position.set(Math.cos(angle) * 0.57, Math.sin(angle) * 0.57, 0.035);
    tick.rotation.z = angle;
    selectionAssembly.add(tick);
  }
  selectionAssembly.visible = false;
  marker.add(selectionAssembly);

  const hitTarget = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.65, 8), markerMaterials.hit);
  hitTarget.rotation.x = Math.PI / 2;
  hitTarget.position.z = 0.72;
  hitTarget.userData.postId = post.id;
  marker.add(hitTarget);

  markerGroup.add(marker);
  markerParts.set(post.id, { marker, beacon, selectedBeacon, selectionAssembly });

  const label = document.createElement('div');
  label.className = 'marker-label';
  label.textContent = post.id;
  label.dataset.postId = post.id;
  markerLabelsContainer.appendChild(label);
  markerLabels.set(post.id, label);
}

function updateSurfaceGrid() {
  for (let index = 0; index < gridPairs.length; index += 1) {
    const [x, y] = gridPairs[index];
    const offset = index * 3;
    surfaceGridPositions[offset] = x;
    surfaceGridPositions[offset + 1] = y;
    surfaceGridPositions[offset + 2] = sampleHeight(x, y) + 0.022;
  }
  surfaceGridGeometry.attributes.position.needsUpdate = true;
  surfaceGridGeometry.computeBoundingSphere();
}

function updateMarker(post) {
  const parts = markerParts.get(post.id);
  const elevation = sampleHeight(post.x, post.y);
  parts.marker.position.set(post.x, post.y, elevation + POST_OFFSET);
  parts.marker.userData.x = post.x;
  parts.marker.userData.y = post.y;
  parts.marker.userData.z = elevation + POST_OFFSET;
  parts.marker.userData.elevation = elevation;
}

function updatePostElevations() {
  for (const post of posts) {
    const elevation = document.querySelector(`[data-elevation="${post.id}"]`);
    if (elevation) {
      elevation.textContent = `${sampleHeight(post.x, post.y).toFixed(2)} m`;
    }
  }
}

function updateTerrainAndMarkers() {
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    positions.setZ(index, sampleHeight(positions.getX(index), positions.getY(index)));
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  updateSurfaceGrid();

  for (const post of posts) {
    updateMarker(post);
  }
  updatePostElevations();
}

function formatCoordinate(value) {
  return value.toFixed(2).replace('-', '−');
}

function getSelectedPost() {
  return posts.find((post) => post.id === selectedPostId);
}

function renderPostList() {
  postList.innerHTML = posts.map((post) => {
    const selected = post.id === selectedPostId;
    return `
      <button class="post-item${selected ? ' selected' : ''}" type="button" data-post-id="${post.id}" aria-pressed="${selected}" aria-label="Select ${post.id}">
        <span class="post-glyph" aria-hidden="true"></span>
        <span class="post-copy">
          <span class="post-name">${post.id}</span>
          <span class="post-coordinates">${formatCoordinate(post.x)}, ${formatCoordinate(post.y)}</span>
        </span>
        <span class="post-elevation" data-elevation="${post.id}">${sampleHeight(post.x, post.y).toFixed(2)} m</span>
      </button>
    `;
  }).join('');
}

function syncSelectedInputs() {
  const selectedPost = getSelectedPost();
  postXInput.value = selectedPost.x;
  postYInput.value = selectedPost.y;
  postXInput.removeAttribute('aria-invalid');
  postYInput.removeAttribute('aria-invalid');
}

function updateSelection() {
  for (const post of posts) {
    const selected = post.id === selectedPostId;
    const parts = markerParts.get(post.id);
    parts.beacon.visible = !selected;
    parts.selectedBeacon.visible = selected;
    parts.selectionAssembly.visible = selected;
    parts.marker.userData.selected = selected;
    markerLabels.get(post.id).classList.toggle('selected', selected);
  }

  const selectedPost = getSelectedPost();
  selectedName.textContent = selectedPost.id;
  sceneSelectedName.textContent = selectedPost.id;
  sceneSelectedCoordinates.textContent = `${formatCoordinate(selectedPost.x)}, ${formatCoordinate(selectedPost.y)}`;
  renderPostList();
}

function setMessage(element, message, type = '') {
  element.textContent = message;
  element.classList.remove('error', 'success');
  if (type) {
    element.classList.add(type);
  }
}

function selectPost(postId) {
  if (!posts.some((post) => post.id === postId)) {
    return;
  }
  selectedPostId = postId;
  updateSelection();
  syncSelectedInputs();
  setMessage(moveMessage, '');
  renderer.render(scene, camera);
}

function updateSimulationUI() {
  pauseLabel.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.setAttribute('aria-label', paused ? 'Resume animation' : 'Pause animation');
  pauseIcon.classList.toggle('is-hidden', paused);
  resumeIcon.classList.toggle('is-hidden', !paused);
  simulationState.textContent = paused ? 'Paused' : 'Running';
  simulationState.classList.toggle('paused', paused);
  headerStatus.textContent = paused ? 'Simulation paused' : 'Simulation live';
  headerStatusDot.classList.toggle('paused', paused);
}

function updateTimeDisplay() {
  timeDisplay.textContent = controlledTime.toFixed(2);
}

function readNumericInput(input) {
  if (input.value.trim() === '') {
    return null;
  }
  const value = Number(input.value);
  return Number.isFinite(value) ? value : null;
}

function applyControlledTime() {
  const nextTime = readNumericInput(timeInput);
  if (nextTime === null || nextTime < 0) {
    timeInput.setAttribute('aria-invalid', 'true');
    setMessage(timeMessage, 'Enter a valid time of zero or greater.', 'error');
    return false;
  }

  controlledTime = nextTime;
  timeInput.value = Number(nextTime.toFixed(4));
  timeInput.removeAttribute('aria-invalid');
  setMessage(timeMessage, `Time applied · ${controlledTime.toFixed(2)} seconds`, 'success');
  updateTerrainAndMarkers();
  updateTimeDisplay();
  renderer.render(scene, camera);
  return true;
}

function moveSelectedPost() {
  const nextX = readNumericInput(postXInput);
  const nextY = readNumericInput(postYInput);
  const selectedPost = getSelectedPost();

  if (nextX === null || nextY === null) {
    if (nextX === null) postXInput.setAttribute('aria-invalid', 'true');
    if (nextY === null) postYInput.setAttribute('aria-invalid', 'true');
    setMessage(moveMessage, 'Enter valid numeric values for both local X and Y.', 'error');
    return false;
  }

  postXInput.removeAttribute('aria-invalid');
  postYInput.removeAttribute('aria-invalid');

  if (Math.abs(nextX) > TERRAIN_HALF || Math.abs(nextY) > TERRAIN_HALF) {
    setMessage(moveMessage, 'Position is outside the terrain. Both coordinates must be between −10 and 10 m.', 'error');
    return false;
  }

  const nearbyPost = posts.find((post) => {
    if (post.id === selectedPost.id) return false;
    return Math.hypot(post.x - nextX, post.y - nextY) < MINIMUM_SEPARATION - 1e-9;
  });

  if (nearbyPost) {
    setMessage(moveMessage, `Too close to ${nearbyPost.id}. Keep survey posts at least ${MINIMUM_SEPARATION} m apart.`, 'error');
    return false;
  }

  selectedPost.x = nextX;
  selectedPost.y = nextY;
  updateMarker(selectedPost);
  updateSelection();
  syncSelectedInputs();
  updatePostElevations();
  setMessage(moveMessage, `${selectedPost.id} moved to ${formatCoordinate(nextX)}, ${formatCoordinate(nextY)}.`, 'success');
  renderer.render(scene, camera);
  return true;
}

function resetSurvey() {
  posts = INITIAL_POSTS.map((post) => ({ ...post }));
  selectedPostId = 'survey-1';
  controlledTime = 0;
  paused = false;
  previousFrameTimestamp = null;
  timeInput.value = '0';
  timeInput.removeAttribute('aria-invalid');
  setMessage(timeMessage, '');
  setMessage(moveMessage, '');
  updateTerrainAndMarkers();
  updateSelection();
  syncSelectedInputs();
  updateSimulationUI();
  updateTimeDisplay();
  renderer.render(scene, camera);
}

function resizeRenderer() {
  const width = Math.max(1, sceneContainer.clientWidth);
  const height = Math.max(1, sceneContainer.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function updateMarkerLabels() {
  terrainMesh.updateMatrixWorld(true);
  const width = sceneContainer.clientWidth;
  const height = sceneContainer.clientHeight;

  for (const post of posts) {
    const parts = markerParts.get(post.id);
    const label = markerLabels.get(post.id);
    projectedPosition.set(0, 0, post.id === selectedPostId ? 1.55 : 1.4);
    projectedPosition.applyMatrix4(parts.marker.matrixWorld).project(camera);
    const visible = projectedPosition.z > -1 && projectedPosition.z < 1;
    const screenX = (projectedPosition.x * 0.5 + 0.5) * width;
    const screenY = (-projectedPosition.y * 0.5 + 0.5) * height;
    label.style.display = visible ? 'flex' : 'none';
    label.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -115%)`;
  }
}

function zoomCamera(factor) {
  const offset = camera.position.clone().sub(controls.target);
  const distance = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
  offset.setLength(distance);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

pauseButton.addEventListener('click', () => {
  paused = !paused;
  if (paused) {
    timeInput.value = Number(controlledTime.toFixed(4));
  }
  setMessage(timeMessage, '');
  updateSimulationUI();
});

timeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyControlledTime();
});

moveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  moveSelectedPost();
});

postList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-post-id]');
  if (button) {
    selectPost(button.dataset.postId);
  }
});

document.querySelector('#reset-survey').addEventListener('click', resetSurvey);
document.querySelector('#reset-view').addEventListener('click', () => controls.reset());
document.querySelector('#zoom-in').addEventListener('click', () => zoomCamera(0.84));
document.querySelector('#zoom-out').addEventListener('click', () => zoomCamera(1.19));

let pointerStart = null;
renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button === 0) {
    pointerStart = { x: event.clientX, y: event.clientY };
  }
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerStart || event.button !== 0) {
    pointerStart = null;
    return;
  }

  const movement = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (movement > 6) {
    return;
  }

  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    -((event.clientY - bounds.top) / bounds.height) * 2 + 1
  );
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(markerGroup.children, true);
  if (!intersections.length) {
    return;
  }

  let object = intersections[0].object;
  while (object && !object.userData.postId) {
    object = object.parent;
  }
  if (object?.userData.postId) {
    selectPost(object.userData.postId);
  }
});

renderer.domElement.addEventListener('pointercancel', () => {
  pointerStart = null;
});

for (const post of posts) {
  createPostMarker(post);
}

updateTerrainAndMarkers();
updateSelection();
syncSelectedInputs();
updateSimulationUI();
updateTimeDisplay();
resizeRenderer();

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(viewport);

window.terrainSurvey = {
  scene,
  terrainMesh,
  markerGroup,
  getState() {
    return {
      controlledTime,
      paused,
      isPaused: paused,
      selectedPostId,
      posts: posts.map((post) => {
        const elevation = sampleHeight(post.x, post.y);
        return {
          id: post.id,
          x: post.x,
          y: post.y,
          z: elevation + POST_OFFSET,
          elevation,
          offset: POST_OFFSET
        };
      }),
      seed: NOISE_SEED,
      bounds: { min: -TERRAIN_HALF, max: TERRAIN_HALF },
      minimumSeparation: MINIMUM_SEPARATION
    };
  },
  sampleHeight
};

function animate(timestamp) {
  requestAnimationFrame(animate);

  if (previousFrameTimestamp === null) {
    previousFrameTimestamp = timestamp;
  }
  const elapsedSeconds = Math.max(0, (timestamp - previousFrameTimestamp) / 1000);
  previousFrameTimestamp = timestamp;

  if (!paused) {
    controlledTime += elapsedSeconds;
    updateTerrainAndMarkers();
  }

  controls.update();
  updateTimeDisplay();
  updateMarkerLabels();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
loadingState.classList.add('loaded');
window.setTimeout(() => loadingState.classList.add('is-hidden'), 300);

