import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const NOISE_SEED = 7331;
const TERRAIN_SIZE = 20;
const TERRAIN_HALF = TERRAIN_SIZE / 2;
const TERRAIN_SEGMENTS = 100;
const MIN_SEPARATION = 3;
const POST_OFFSET = 0.28;
const TIME_TO_NOISE = 0.2;

const INITIAL_POSTS = [
  { id: 'survey-1', x: -5.4, y: -3.2, label: 'S1' },
  { id: 'survey-2', x: 5.2, y: -4.0, label: 'S2' },
  { id: 'survey-3', x: 0.8, y: 5.4, label: 'S3' }
];

const noise = window.noise;
noise.seed(NOISE_SEED);

const dom = {
  viewport: document.getElementById('viewport'),
  pauseButton: document.getElementById('pauseButton'),
  statusBadge: document.getElementById('statusBadge'),
  statusText: document.getElementById('statusText'),
  timeReadout: document.getElementById('timeReadout'),
  timeForm: document.getElementById('timeForm'),
  timeInput: document.getElementById('timeInput'),
  timeError: document.getElementById('timeError'),
  postList: document.getElementById('postList'),
  selectedPostLabel: document.getElementById('selectedPostLabel'),
  moveForm: document.getElementById('moveForm'),
  postXInput: document.getElementById('postXInput'),
  postYInput: document.getElementById('postYInput'),
  moveError: document.getElementById('moveError'),
  resetSurveyButton: document.getElementById('resetSurveyButton')
};

let controlledTime = 0;
let isPaused = false;
let selectedPostId = INITIAL_POSTS[0].id;
let lastFrameTimestamp = null;
let lastSyncedTimeValue = '0.00';
let cameraHasUserMoved = false;
let pointerDown = null;
let hoverFrame = 0;
let suppressNextClick = false;
let suppressClickTimer = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 250);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
dom.viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
controls.minDistance = 10;
controls.maxDistance = 68;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 1.15, 0.25);
controls.addEventListener('start', () => {
  cameraHasUserMoved = true;
});

function terrain(v, timeSeconds = controlledTime) {
  let noiseOctaves = 5;
  let a = 0.0;
  let scale = 2.0;
  let freq = 0.05;
  const noiseTime = timeSeconds * TIME_TO_NOISE;
  for (let n = 0; n < noiseOctaves; n++) {
    a += Math.abs(scale * noise.simplex3(
      v.x * freq + 2.4,
      v.y * freq - 1.3,
      noiseTime
    ));
    scale *= 0.5;
    freq *= 2.0;
  }
  return 3.5 * Math.pow(Math.sin(a * 4) + 1.5, 0.2);
}

function sampleHeight(x, y, timeSeconds = controlledTime) {
  return terrain({ x: Number(x), y: Number(y) }, timeSeconds);
}

const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
const material = new THREE.MeshStandardMaterial({
  color: 0x77aa33,
  side: THREE.DoubleSide,
  wireframe: false
});
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.name = 'terrainMesh';
terrainMesh.rotation.x = -Math.PI / 2;
terrainMesh.position.y = -2.9;
terrainMesh.castShadow = false;
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

const markerGroup = new THREE.Group();
markerGroup.name = 'markerGroup';
terrainMesh.add(markerGroup);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.x = 70;
pointLight.position.y = 70;
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xfff4dd, 2.4);
keyLight.position.set(11, 18, 10);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 15;
keyLight.shadow.camera.bottom = -15;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 55;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.035;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xa9c8ff, 0.8);
fillLight.position.set(-12, 8, -10);
scene.add(fillLight);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.ShadowMaterial({ opacity: 0.17 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.04;
ground.receiveShadow = true;
scene.add(ground);

const postMaterials = {
  pad: new THREE.MeshStandardMaterial({ color: 0x263b30, roughness: 0.76, metalness: 0.12 }),
  pole: new THREE.MeshStandardMaterial({ color: 0xf2ead7, roughness: 0.58, metalness: 0.14 }),
  neutral: new THREE.MeshStandardMaterial({ color: 0xe9e3d1, roughness: 0.5, metalness: 0.12 }),
  selected: new THREE.MeshStandardMaterial({
    color: 0xf06a37,
    roughness: 0.4,
    metalness: 0.18,
    emissive: 0x501706,
    emissiveIntensity: 0.32
  })
};

const postGeometry = {
  stem: new THREE.CylinderGeometry(0.04, 0.055, 0.45, 10),
  pad: new THREE.CylinderGeometry(0.39, 0.44, 0.12, 24),
  pole: new THREE.CylinderGeometry(0.07, 0.105, 1.95, 14),
  collar: new THREE.TorusGeometry(0.145, 0.035, 8, 24),
  sphere: new THREE.SphereGeometry(0.2, 18, 14),
  diamond: new THREE.OctahedronGeometry(0.31, 0),
  ring: new THREE.TorusGeometry(0.64, 0.055, 10, 40)
};
postGeometry.stem.rotateX(Math.PI / 2);
postGeometry.pad.rotateX(Math.PI / 2);
postGeometry.pole.rotateX(Math.PI / 2);

function createLabelSprite(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(21, 35, 27, 0.9)';
  context.beginPath();
  const x = 32;
  const y = 24;
  const width = 192;
  const height = 80;
  const radius = 40;
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
  context.fill();
  context.strokeStyle = 'rgba(255, 250, 236, 0.24)';
  context.lineWidth = 3;
  context.stroke();

  context.fillStyle = '#fff8e8';
  context.font = '700 50px -apple-system, "Segoe UI", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 128, 67);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false
  }));
  sprite.name = `${text}-label`;
  sprite.scale.set(1.55, 0.775, 1);
  sprite.position.set(0, 0, 3.08);
  sprite.renderOrder = 4;
  return sprite;
}

function markPostObject(object, postId) {
  object.userData.postId = postId;
}

function createPost(definition) {
  const group = new THREE.Group();
  group.name = definition.id;
  markPostObject(group, definition.id);

  const stem = new THREE.Mesh(postGeometry.stem, postMaterials.pad);
  stem.name = `${definition.id}-stem`;
  stem.position.z = -0.16;
  markPostObject(stem, definition.id);

  const pad = new THREE.Mesh(postGeometry.pad, postMaterials.pad);
  pad.name = `${definition.id}-pad`;
  pad.position.z = 0.07;
  markPostObject(pad, definition.id);

  const pole = new THREE.Mesh(postGeometry.pole, postMaterials.pole);
  pole.name = `${definition.id}-pole`;
  pole.position.z = 1.11;
  markPostObject(pole, definition.id);

  const collar = new THREE.Mesh(postGeometry.collar, postMaterials.pole);
  collar.name = `${definition.id}-collar`;
  collar.position.z = 2.04;
  markPostObject(collar, definition.id);

  const sphereHead = new THREE.Mesh(postGeometry.sphere, postMaterials.neutral);
  sphereHead.name = `${definition.id}-sphere`;
  sphereHead.position.z = 2.28;
  markPostObject(sphereHead, definition.id);

  const diamondHead = new THREE.Mesh(postGeometry.diamond, postMaterials.selected);
  diamondHead.name = `${definition.id}-diamond`;
  diamondHead.position.z = 2.38;
  markPostObject(diamondHead, definition.id);

  const selectionRing = new THREE.Mesh(postGeometry.ring, postMaterials.selected);
  selectionRing.name = `${definition.id}-selection-ring`;
  selectionRing.position.z = 0.14;
  markPostObject(selectionRing, definition.id);

  const label = createLabelSprite(definition.label);
  markPostObject(label, definition.id);

  for (const mesh of [stem, pad, pole, collar, sphereHead, diamondHead, selectionRing]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }

  group.add(stem, pad, pole, collar, sphereHead, diamondHead, selectionRing, label);
  markerGroup.add(group);

  return {
    id: definition.id,
    initialX: definition.x,
    initialY: definition.y,
    x: definition.x,
    y: definition.y,
    group,
    sphereHead,
    diamondHead,
    selectionRing
  };
}

const posts = INITIAL_POSTS.map(createPost);

function getSelectedPost() {
  return posts.find((post) => post.id === selectedPostId) || posts[0];
}

function updateTerrainGeometry() {
  const positions = geometry.attributes.position;
  const array = positions.array;
  for (let i = 0; i < array.length; i += 3) {
    array[i + 2] = terrain({ x: array[i], y: array[i + 1] });
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.attributes.normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

function updateMarkers() {
  for (const post of posts) {
    post.group.position.set(post.x, post.y, sampleHeight(post.x, post.y) + POST_OFFSET);
  }
}

function updateSelectionVisuals() {
  for (const post of posts) {
    const selected = post.id === selectedPostId;
    post.selectionRing.visible = selected;
    post.diamondHead.visible = selected;
    post.sphereHead.visible = !selected;
    post.group.scale.setScalar(selected ? 1.1 : 1);
  }
}

function formatCoord(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

function formatTime(value) {
  return value.toFixed(2);
}

function syncTimeUI(forceInput = false) {
  const formatted = formatTime(controlledTime);
  dom.timeReadout.textContent = `T+ ${formatted}s`;
  if (forceInput) {
    dom.timeInput.value = formatted;
    lastSyncedTimeValue = formatted;
  } else if (document.activeElement !== dom.timeInput && dom.timeInput.value === lastSyncedTimeValue) {
    dom.timeInput.value = formatted;
    lastSyncedTimeValue = formatted;
  }
}

function updatePauseUI() {
  dom.pauseButton.textContent = isPaused ? 'Resume' : 'Pause';
  dom.pauseButton.setAttribute('aria-pressed', String(isPaused));
  dom.statusText.textContent = isPaused ? 'PAUSED' : 'LIVE';
  dom.statusBadge.classList.toggle('is-paused', isPaused);
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function clearError(element) {
  element.textContent = '';
  element.hidden = true;
}

function updatePostListUI() {
  for (const post of posts) {
    const item = dom.postList.querySelector(`[data-post-id="${post.id}"]`);
    if (!item) continue;
    const selected = post.id === selectedPostId;
    item.classList.toggle('is-selected', selected);
    item.setAttribute('aria-pressed', String(selected));
    const coords = item.querySelector('.post-coords');
    if (coords) {
      coords.textContent = `X ${formatCoord(post.x)} · Y ${formatCoord(post.y)}`;
    }
  }
}

function buildPostList() {
  dom.postList.textContent = '';
  for (const post of posts) {
    const listItem = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'post-item';
    button.dataset.postId = post.id;
    button.setAttribute('aria-label', post.id);
    button.setAttribute('aria-pressed', 'false');

    const shape = document.createElement('span');
    shape.className = 'post-shape';
    shape.setAttribute('aria-hidden', 'true');

    const copy = document.createElement('span');
    copy.className = 'post-copy';
    const name = document.createElement('span');
    name.className = 'post-name';
    name.textContent = post.id;
    const coords = document.createElement('span');
    coords.className = 'post-coords';
    copy.append(name, coords);

    const tag = document.createElement('span');
    tag.className = 'post-tag';
    tag.textContent = 'Selected';

    button.append(shape, copy, tag);
    button.addEventListener('click', () => selectPost(post.id));
    listItem.appendChild(button);
    dom.postList.appendChild(listItem);
  }
  updatePostListUI();
}

function selectPost(postId, options = {}) {
  if (!posts.some((post) => post.id === postId)) return;
  selectedPostId = postId;
  const selected = getSelectedPost();
  updateSelectionVisuals();
  updatePostListUI();
  dom.selectedPostLabel.textContent = selected.id;
  if (options.syncInputs !== false) {
    dom.postXInput.value = formatCoord(selected.x);
    dom.postYInput.value = formatCoord(selected.y);
  }
  clearError(dom.moveError);
  if (isPaused) {
    renderer.render(scene, camera);
  }
}

function parseCoordinate(rawValue, axisName) {
  const trimmed = String(rawValue).trim();
  if (trimmed === '') {
    return { error: `Enter a numeric ${axisName} coordinate.` };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { error: `Local ${axisName} must be a number.` };
  }
  if (value < -TERRAIN_HALF || value > TERRAIN_HALF) {
    return { error: `Local ${axisName} must be within the terrain bounds (−${TERRAIN_HALF} to ${TERRAIN_HALF}).` };
  }
  return { value };
}

function applyTimeFromInput() {
  const rawValue = dom.timeInput.value.trim();
  if (rawValue === '') {
    showError(dom.timeError, 'Enter a numeric time value.');
    return;
  }
  const value = Number(rawValue);
  if (!Number.isFinite(value)) {
    showError(dom.timeError, 'Enter a numeric time value.');
    return;
  }
  if (value < 0) {
    showError(dom.timeError, 'Time must be zero or greater.');
    return;
  }

  clearError(dom.timeError);
  controlledTime = value;
  lastFrameTimestamp = null;
  updateTerrainGeometry();
  updateMarkers();
  syncTimeUI(true);
  renderer.render(scene, camera);
}

function moveSelectedPost() {
  const selected = getSelectedPost();
  const xResult = parseCoordinate(dom.postXInput.value, 'X');
  if (xResult.error) {
    showError(dom.moveError, xResult.error);
    return;
  }
  const yResult = parseCoordinate(dom.postYInput.value, 'Y');
  if (yResult.error) {
    showError(dom.moveError, yResult.error);
    return;
  }

  const candidateX = xResult.value;
  const candidateY = yResult.value;
  let tooClosePost = null;
  let closestDistance = Infinity;

  for (const post of posts) {
    if (post.id === selected.id) continue;
    const distance = Math.hypot(candidateX - post.x, candidateY - post.y);
    if (distance < MIN_SEPARATION && distance < closestDistance) {
      tooClosePost = post;
      closestDistance = distance;
    }
  }

  if (tooClosePost) {
    showError(
      dom.moveError,
      `Move rejected: ${closestDistance.toFixed(2)} units from ${tooClosePost.id} (minimum spacing is ${MIN_SEPARATION.toFixed(1)}).`
    );
    return;
  }

  clearError(dom.moveError);
  selected.x = candidateX;
  selected.y = candidateY;
  selected.group.position.set(selected.x, selected.y, sampleHeight(selected.x, selected.y) + POST_OFFSET);
  dom.postXInput.value = formatCoord(selected.x);
  dom.postYInput.value = formatCoord(selected.y);
  updatePostListUI();
  renderer.render(scene, camera);
}

function resetSurvey() {
  controlledTime = 0;
  isPaused = false;
  selectedPostId = INITIAL_POSTS[0].id;
  lastFrameTimestamp = null;

  for (const post of posts) {
    post.x = post.initialX;
    post.y = post.initialY;
  }

  clearError(dom.moveError);
  clearError(dom.timeError);
  updateTerrainGeometry();
  updateMarkers();
  updateSelectionVisuals();
  updatePostListUI();
  updatePauseUI();
  syncTimeUI(true);
  dom.selectedPostLabel.textContent = selectedPostId;
  const selected = getSelectedPost();
  dom.postXInput.value = formatCoord(selected.x);
  dom.postYInput.value = formatCoord(selected.y);
  renderer.render(scene, camera);
}

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function resolvePostId(object) {
  let current = object;
  while (current && current !== markerGroup) {
    if (current.userData && current.userData.postId) {
      return current.userData.postId;
    }
    current = current.parent;
  }
  return null;
}

function pickPostAt(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  markerGroup.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(pointerNdc, camera);
  const intersections = raycaster.intersectObjects(markerGroup.children, true);
  for (const intersection of intersections) {
    const postId = resolvePostId(intersection.object);
    if (postId) return postId;
  }
  return null;
}

dom.pauseButton.addEventListener('click', () => {
  isPaused = !isPaused;
  lastFrameTimestamp = null;
  clearError(dom.timeError);
  updatePauseUI();
});

dom.timeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyTimeFromInput();
});

dom.timeInput.addEventListener('input', () => {
  clearError(dom.timeError);
});

dom.moveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  moveSelectedPost();
});

dom.resetSurveyButton.addEventListener('click', resetSurvey);

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  pointerDown = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || pointerDown.pointerId !== event.pointerId) return;
  const travel = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (travel > 6) {
    suppressNextClick = true;
    clearTimeout(suppressClickTimer);
    suppressClickTimer = window.setTimeout(() => {
      suppressNextClick = false;
    }, 0);
    return;
  }
  const postId = pickPostAt(event.clientX, event.clientY);
  if (postId) {
    selectPost(postId);
    suppressNextClick = true;
    clearTimeout(suppressClickTimer);
    suppressClickTimer = window.setTimeout(() => {
      suppressNextClick = false;
    }, 0);
  }
});

renderer.domElement.addEventListener('pointercancel', () => {
  pointerDown = null;
});

renderer.domElement.addEventListener('click', (event) => {
  if (suppressNextClick) {
    suppressNextClick = false;
    return;
  }
  const postId = pickPostAt(event.clientX, event.clientY);
  if (postId) {
    selectPost(postId);
  }
});

renderer.domElement.addEventListener('pointermove', (event) => {
  if (pointerDown) return;
  cancelAnimationFrame(hoverFrame);
  hoverFrame = requestAnimationFrame(() => {
    const postId = pickPostAt(event.clientX, event.clientY);
    renderer.domElement.style.cursor = postId ? 'pointer' : 'grab';
  });
});

renderer.domElement.addEventListener('pointerleave', () => {
  cancelAnimationFrame(hoverFrame);
  renderer.domElement.style.cursor = 'grab';
});

function frameCamera(force = false) {
  const width = Math.max(1, dom.viewport.clientWidth);
  const height = Math.max(1, dom.viewport.clientHeight);
  const aspect = width / height;

  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);

  if (force || !cameraHasUserMoved) {
    const target = new THREE.Vector3(0, 1.15, 0.25);
    const viewDirection = new THREE.Vector3(0.32, 0.55, 0.77).normalize();
    const distance = aspect < 1.05 ? 40 : 36;
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(viewDirection, distance);
    controls.update();
  }
}

function getState() {
  const selected = getSelectedPost();
  const postStates = posts.map((post) => {
    const height = sampleHeight(post.x, post.y);
    return {
      id: post.id,
      x: post.x,
      y: post.y,
      z: post.group.position.z,
      localZ: post.group.position.z,
      height,
      offset: post.group.position.z - height,
      selected: post.id === selectedPostId
    };
  });
  return {
    controlledTime,
    time: controlledTime,
    paused: isPaused,
    isPaused,
    running: !isPaused,
    isRunning: !isPaused,
    selectedPostId,
    selectedId: selectedPostId,
    selectedPost: postStates.find((post) => post.id === selected.id) || null,
    posts: postStates,
    postsById: Object.fromEntries(postStates.map((post) => [post.id, post])),
    bounds: {
      min: -TERRAIN_HALF,
      max: TERRAIN_HALF,
      minX: -TERRAIN_HALF,
      maxX: TERRAIN_HALF,
      minY: -TERRAIN_HALF,
      maxY: TERRAIN_HALF
    },
    minSeparation: MIN_SEPARATION,
    postOffset: POST_OFFSET
  };
}

buildPostList();
updateTerrainGeometry();
updateMarkers();
updateSelectionVisuals();
selectPost(INITIAL_POSTS[0].id);
updatePauseUI();
syncTimeUI(true);
frameCamera(true);
scene.updateMatrixWorld(true);

window.terrainSurvey = {
  scene,
  camera,
  renderer,
  controls,
  terrainMesh,
  markerGroup,
  sampleHeight,
  getState,
  postOffset: POST_OFFSET,
  minSeparation: MIN_SEPARATION
};

Object.defineProperty(window.terrainSurvey, 'controlledTime', {
  enumerable: true,
  get: () => controlledTime
});

const resizeObserver = new ResizeObserver(() => {
  frameCamera(false);
});
resizeObserver.observe(dom.viewport);

function animate(timestamp) {
  requestAnimationFrame(animate);

  if (lastFrameTimestamp === null) {
    lastFrameTimestamp = timestamp;
  }
  const delta = Math.min(Math.max((timestamp - lastFrameTimestamp) / 1000, 0), 0.5);
  lastFrameTimestamp = timestamp;

  if (!isPaused) {
    controlledTime += delta;
    updateTerrainGeometry();
    updateMarkers();
    syncTimeUI(false);
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
