import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const NOISE_SEED = 7755;
const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const TERRAIN_HALF = TERRAIN_SIZE / 2;
const NOISE_OCTAVES = 5;
const POST_OFFSET = 0.12;
const MIN_POST_SEPARATION = 2;
const INITIAL_POSTS = [
  { id: 'survey-1', x: -4.5, y: -2.5 },
  { id: 'survey-2', x: 3.8, y: -3.2 },
  { id: 'survey-3', x: 1.2, y: 4.2 },
];

noise.seed(NOISE_SEED);

const stage = document.querySelector('#stage');
const timeDisplay = document.querySelector('#time-display');
const timeInput = document.querySelector('#time-input');
const timeError = document.querySelector('#time-error');
const timeState = document.querySelector('#time-state');
const pauseButton = document.querySelector('#pause-resume');
const pauseLabel = document.querySelector('#pause-resume-label');
const livePill = document.querySelector('.live-pill');
const liveLabel = document.querySelector('#live-label');
const applyTimeButton = document.querySelector('#apply-time');
const moveForm = document.querySelector('#move-form');
const xInput = document.querySelector('#x-input');
const yInput = document.querySelector('#y-input');
const moveError = document.querySelector('#move-error');
const selectedPostLabel = document.querySelector('#selected-post-label');
const resetButton = document.querySelector('#reset-survey');
const surveyStatus = document.querySelector('#survey-status');
const postButtons = new Map(
  [...document.querySelectorAll('.post-item')].map((button) => [button.dataset.postId, button]),
);

let controlledTime = 0;
let paused = false;
let selectedPostId = INITIAL_POSTS[0].id;
let lastFrameTime = performance.now();
let lastReadoutUpdate = 0;
const posts = INITIAL_POSTS.map((post) => ({ ...post }));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9ede7);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1000);
camera.position.set(23, 21, 28);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.setAttribute('aria-label', 'Terrain canvas. Drag to orbit, scroll to zoom, click a survey post to select it.');
stage.prepend(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3.2, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 15;
controls.maxDistance = 80;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.update();

const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
const material = new THREE.MeshStandardMaterial({
  color: 0x77aa33,
  side: THREE.DoubleSide,
  wireframe: false,
  roughness: 0.88,
  metalness: 0,
});
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.name = 'terrain';
terrainMesh.rotation.x = -Math.PI / 2 + 0.3;
scene.add(terrainMesh);

const wireframe = new THREE.Mesh(
  geometry,
  new THREE.MeshBasicMaterial({
    color: 0x27401f,
    wireframe: true,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  }),
);
wireframe.name = 'terrain-segments';
wireframe.position.z = 0.012;
terrainMesh.add(wireframe);

const pointLight = new THREE.PointLight(0xdddddd, 1.6);
pointLight.position.set(70, 70, 30);
pointLight.decay = 0;
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455, 2.2);
scene.add(hemisphereLight);

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);

const postMaterial = new THREE.MeshStandardMaterial({ color: 0xf2b544, roughness: 0.45, metalness: 0.05 });
const baseGeometry = new THREE.CylinderGeometry(0.25, 0.3, 0.12, 20);
baseGeometry.rotateX(Math.PI / 2);
const mastGeometry = new THREE.CylinderGeometry(0.055, 0.07, 1, 12);
mastGeometry.rotateX(Math.PI / 2);
const roundCapGeometry = new THREE.SphereGeometry(0.16, 18, 12);
const selectedCapGeometry = new THREE.OctahedronGeometry(0.25, 0);
const selectionRingGeometry = new THREE.TorusGeometry(0.5, 0.035, 10, 40);
const markerObjects = new Map();

function makeLabelSprite(number) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(32, 43, 36, 0.92)';
  context.beginPath();
  context.roundRect(18, 10, 92, 44, 14);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '600 28px ui-monospace, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(number, 64, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: true, depthWrite: false }));
  sprite.scale.set(0.82, 0.41, 1);
  return sprite;
}

function createPost(post, index) {
  const group = new THREE.Group();
  group.name = post.id;
  group.userData.postId = post.id;

  const base = new THREE.Mesh(baseGeometry, postMaterial);
  base.position.z = 0.06;
  const mast = new THREE.Mesh(mastGeometry, postMaterial);
  const cap = new THREE.Mesh(roundCapGeometry, postMaterial);
  const ring = new THREE.Mesh(selectionRingGeometry, postMaterial);
  ring.position.z = 0.05;
  const label = makeLabelSprite(String(index + 1).padStart(2, '0'));

  for (const object of [base, mast, cap, ring, label]) {
    object.userData.postId = post.id;
    group.add(object);
  }

  markerGroup.add(group);
  markerObjects.set(post.id, { group, base, mast, cap, ring, label });
}

posts.forEach(createPost);

function sampleHeight(x, y, time = controlledTime) {
  let amplitude = 0;
  let scale = 2;
  let frequency = 0.05;
  for (let octave = 0; octave < NOISE_OCTAVES; octave += 1) {
    amplitude += Math.abs(scale * noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, time * 0.2));
    scale *= 0.5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(amplitude * 4) + 1.5, 0.2);
}

function updatePostAppearance(postId) {
  const marker = markerObjects.get(postId);
  const selected = postId === selectedPostId;
  const mastHeight = selected ? 1.65 : 1.2;
  marker.mast.scale.z = mastHeight;
  marker.mast.position.z = POST_OFFSET + mastHeight / 2;
  marker.cap.geometry = selected ? selectedCapGeometry : roundCapGeometry;
  marker.cap.position.z = POST_OFFSET + mastHeight + 0.15;
  marker.label.position.z = POST_OFFSET + mastHeight + 0.58;
  marker.ring.visible = selected;
  marker.base.scale.set(selected ? 1.18 : 1, selected ? 1.18 : 1, 1);
}

function updateMarkerPositions() {
  for (const post of posts) {
    const marker = markerObjects.get(post.id);
    marker.group.position.set(post.x, post.y, sampleHeight(post.x, post.y) + POST_OFFSET);
  }
}

function updateTerrain() {
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    positions.setZ(index, sampleHeight(positions.getX(index), positions.getY(index)));
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.attributes.normal.needsUpdate = true;
  updateMarkerPositions();
}

geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 3.5), 15);
updateTerrain();
for (const post of posts) updatePostAppearance(post.id);

function formatCoordinate(value) {
  return Number(value.toFixed(2)).toString();
}

function updateTimeReadout(force = false) {
  const now = performance.now();
  if (!force && now - lastReadoutUpdate < 80) return;
  lastReadoutUpdate = now;
  timeDisplay.innerHTML = `${controlledTime.toFixed(2)}<span class="time-unit">s</span>`;
}

function updatePlaybackUi() {
  pauseButton.classList.toggle('is-paused', paused);
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseLabel.textContent = paused ? 'Resume' : 'Pause';
  timeState.textContent = paused ? 'Paused' : 'Running';
  timeState.classList.toggle('is-paused', paused);
  livePill.classList.toggle('is-paused', paused);
  liveLabel.textContent = paused ? 'Simulation paused' : 'Live simulation';
}

function setError(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function updatePostList() {
  for (const post of posts) {
    const button = postButtons.get(post.id);
    const selected = post.id === selectedPostId;
    button.setAttribute('aria-pressed', String(selected));
    button.querySelector('[data-coordinates]').textContent = `${formatCoordinate(post.x)}, ${formatCoordinate(post.y)}`;
  }
  const selectedPost = posts.find((post) => post.id === selectedPostId);
  selectedPostLabel.textContent = selectedPostId;
  xInput.value = formatCoordinate(selectedPost.x);
  yInput.value = formatCoordinate(selectedPost.y);
}

function selectPost(postId, announce = true) {
  if (!markerObjects.has(postId)) return;
  selectedPostId = postId;
  for (const post of posts) updatePostAppearance(post.id);
  updatePostList();
  setError(moveError, '');
  if (announce) surveyStatus.textContent = `${postId} selected.`;
}

function readNumericInput(input, label) {
  const raw = input.value.trim();
  if (raw === '') return { error: `Enter a numeric ${label} value.` };
  const value = Number(raw);
  if (!Number.isFinite(value)) return { error: `Enter a finite numeric ${label} value.` };
  return { value };
}

pauseButton.addEventListener('click', () => {
  paused = !paused;
  lastFrameTime = performance.now();
  updatePlaybackUi();
  updateTimeReadout(true);
  surveyStatus.textContent = paused ? 'Simulation paused.' : 'Simulation resumed.';
});

applyTimeButton.addEventListener('click', () => {
  const result = readNumericInput(timeInput, 'time');
  if (result.error) {
    setError(timeError, result.error);
    return;
  }
  if (result.value < 0) {
    setError(timeError, 'Time must be zero or greater.');
    return;
  }
  controlledTime = result.value;
  lastFrameTime = performance.now();
  updateTerrain();
  updateTimeReadout(true);
  setError(timeError, '');
  surveyStatus.textContent = `Time applied: ${controlledTime.toFixed(2)} seconds.`;
});

moveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const xResult = readNumericInput(xInput, 'x');
  const yResult = readNumericInput(yInput, 'y');
  if (xResult.error || yResult.error) {
    setError(moveError, xResult.error || yResult.error);
    return;
  }
  const x = xResult.value;
  const y = yResult.value;
  if (Math.abs(x) > TERRAIN_HALF || Math.abs(y) > TERRAIN_HALF) {
    setError(moveError, `Coordinates must stay within −${TERRAIN_HALF} to ${TERRAIN_HALF}.`);
    return;
  }
  const blocker = posts.find((post) => post.id !== selectedPostId && Math.hypot(x - post.x, y - post.y) + 1e-9 < MIN_POST_SEPARATION);
  if (blocker) {
    setError(moveError, `Too close to ${blocker.id}. Keep posts at least ${MIN_POST_SEPARATION} units apart.`);
    return;
  }
  const selectedPost = posts.find((post) => post.id === selectedPostId);
  selectedPost.x = x;
  selectedPost.y = y;
  const marker = markerObjects.get(selectedPostId);
  marker.group.position.set(x, y, sampleHeight(x, y) + POST_OFFSET);
  updatePostList();
  setError(moveError, '');
  surveyStatus.textContent = `${selectedPostId} moved to (${formatCoordinate(x)}, ${formatCoordinate(y)}).`;
});

resetButton.addEventListener('click', () => {
  posts.forEach((post, index) => {
    post.x = INITIAL_POSTS[index].x;
    post.y = INITIAL_POSTS[index].y;
  });
  selectedPostId = INITIAL_POSTS[0].id;
  controlledTime = 0;
  paused = false;
  lastFrameTime = performance.now();
  timeInput.value = '0';
  for (const post of posts) updatePostAppearance(post.id);
  updateTerrain();
  updatePostList();
  updatePlaybackUi();
  updateTimeReadout(true);
  setError(timeError, '');
  setError(moveError, '');
  surveyStatus.textContent = 'Survey reset. Camera view preserved.';
});

for (const [postId, button] of postButtons) {
  button.addEventListener('click', () => selectPost(postId));
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;

function findPostId(object) {
  let current = object;
  while (current) {
    if (current.userData.postId) return current.userData.postId;
    current = current.parent;
  }
  return null;
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  pointerDown = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || event.button !== 0) return;
  const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (distance > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObject(terrainMesh, true);
  if (!intersections.length) return;
  const postId = findPostId(intersections[0].object);
  if (postId) selectPost(postId);
});

renderer.domElement.addEventListener('pointercancel', () => { pointerDown = null; });

function resizeRenderer() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(stage);
resizeRenderer();

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const delta = Math.max(0, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  if (!paused) {
    controlledTime += delta;
    updateTerrain();
    updateTimeReadout();
  }
  controls.update();
  renderer.render(scene, camera);
}

updatePlaybackUi();
updatePostList();
updateTimeReadout(true);
requestAnimationFrame(animate);

window.terrainSurvey = {
  scene,
  terrainMesh,
  markerGroup,
  getState() {
    return {
      controlledTime,
      paused,
      selectedPostId,
      seed: NOISE_SEED,
      noiseOctaves: NOISE_OCTAVES,
      bounds: { min: -TERRAIN_HALF, max: TERRAIN_HALF },
      minSeparation: MIN_POST_SEPARATION,
      postOffset: POST_OFFSET,
      posts: posts.map((post) => ({ ...post, z: sampleHeight(post.x, post.y) })),
      camera: {
        position: camera.position.toArray(),
        target: controls.target.toArray(),
      },
    };
  },
  sampleHeight,
};
