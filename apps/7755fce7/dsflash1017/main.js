import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const NOISE_SEED = 421337;
const TERRAIN_SIZE = 20;
const TERRAIN_SEGMENTS = 100;
const TERRAIN_BOUND = TERRAIN_SIZE / 2;
const MIN_POST_SEPARATION = 3;
const POST_Z_OFFSET = 0.16;
const POST_RENDER_ORDER = 20;

const INITIAL_POSTS = [
  { id: "survey-1", x: -4.5, y: 1.8 },
  { id: "survey-2", x: 3.2, y: -3.4 },
  { id: "survey-3", x: 0.4, y: 5.2 },
];

if (!window.noise || typeof window.noise.simplex3 !== "function") {
  throw new Error("The procedural noise library did not load.");
}

window.noise.seed(NOISE_SEED);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  10000,
);
camera.position.z = 30;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setClearColor(0xffffff);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.querySelector("#viewport").appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
let narrowViewport = window.innerWidth < 640;

function configureViewportFraming() {
  controls.target.set(0, narrowViewport ? -11 : 0, 0);
  controls.update();
}

configureViewportFraming();

const geometry = new THREE.PlaneGeometry(
  TERRAIN_SIZE,
  TERRAIN_SIZE,
  TERRAIN_SEGMENTS,
  TERRAIN_SEGMENTS,
);
const material = new THREE.MeshStandardMaterial({
  color: 0x77aa33,
  side: THREE.DoubleSide,
  wireframe: false,
});
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.name = "terrainMesh";
terrainMesh.rotation.x += Math.PI / 2;
terrainMesh.rotation.x += 0.3;
scene.add(terrainMesh);

const markerGroup = new THREE.Group();
markerGroup.name = "markerGroup";
terrainMesh.add(markerGroup);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight);

const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
scene.add(hemisphereLight);

let controlledTime = 0;
let paused = false;
let selectedPostId = INITIAL_POSTS[0].id;
let lastFrameTime = performance.now();

const posts = INITIAL_POSTS.map((definition) => ({
  id: definition.id,
  initialX: definition.x,
  initialY: definition.y,
  x: definition.x,
  y: definition.y,
  z: 0,
  group: null,
  visual: null,
  selectionOrnament: null,
  button: null,
  coordsElement: null,
}));

const postById = new Map(posts.map((post) => [post.id, post]));

const postPalette = {
  pole: new THREE.MeshStandardMaterial({
    color: 0xeeb340,
    roughness: 0.64,
    metalness: 0.06,
    emissive: 0x3d2805,
    emissiveIntensity: 0.2,
    depthTest: false,
    depthWrite: false,
  }),
  band: new THREE.MeshStandardMaterial({
    color: 0x24352f,
    roughness: 0.8,
    metalness: 0.08,
    depthTest: false,
    depthWrite: false,
  }),
  cap: new THREE.MeshStandardMaterial({
    color: 0xf06d4f,
    roughness: 0.55,
    metalness: 0.05,
    emissive: 0x381008,
    emissiveIntensity: 0.18,
    depthTest: false,
    depthWrite: false,
  }),
  foot: new THREE.MeshStandardMaterial({
    color: 0x20332d,
    roughness: 0.85,
    depthTest: false,
    depthWrite: false,
  }),
  halo: new THREE.MeshBasicMaterial({
    color: 0x8dffe0,
    transparent: true,
    opacity: 0.94,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  }),
};

function terrainHeight(x, y, time) {
  let amplitude = 0;
  let scale = 2;
  let frequency = 0.05;

  for (let octave = 0; octave < 5; octave += 1) {
    amplitude += Math.abs(
      scale * window.noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, time * 0.2),
    );
    scale *= 0.5;
    frequency *= 2;
  }

  return 3.5 * Math.pow(Math.sin(amplitude * 4) + 1.5, 0.2);
}

function sampleHeight(x, y) {
  return terrainHeight(Number(x), Number(y), controlledTime);
}

function makeMesh(geometry, material, renderOrder = POST_RENDER_ORDER) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = renderOrder;
  return mesh;
}

function createPostVisual(post) {
  const group = new THREE.Group();
  group.name = post.id;
  group.userData.surveyId = post.id;
  group.rotation.x = -terrainMesh.rotation.x;

  const visual = new THREE.Group();
  visual.name = `${post.id}-visual`;
  group.add(visual);

  const foot = makeMesh(new THREE.CylinderGeometry(0.46, 0.58, 0.12, 18), postPalette.foot);
  foot.name = `${post.id}-foot`;
  foot.position.y = 0.06;
  visual.add(foot);

  const pole = makeMesh(new THREE.CylinderGeometry(0.098, 0.14, 2.35, 10), postPalette.pole);
  pole.name = `${post.id}-pole`;
  pole.position.y = 1.175;
  visual.add(pole);

  for (const height of [0.58, 1.24, 1.9]) {
    const band = makeMesh(new THREE.TorusGeometry(0.145, 0.032, 6, 16), postPalette.band);
    band.position.y = height;
    band.rotation.x = Math.PI / 2;
    visual.add(band);
  }

  const cap = makeMesh(new THREE.ConeGeometry(0.29, 0.54, 5), postPalette.cap);
  cap.name = `${post.id}-cap`;
  cap.position.y = 2.62;
  visual.add(cap);

  const flagGeometry = new THREE.BufferGeometry();
  flagGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.52, 0, 0.62, 0.26, 0], 3),
  );
  flagGeometry.computeVertexNormals();
  const flag = makeMesh(
    flagGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xf4c46a,
      roughness: 0.7,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  flag.position.set(0.08, 2.1, 0);
  visual.add(flag);

  const ornament = new THREE.Group();
  ornament.name = `${post.id}-selection-ornament`;
  ornament.visible = false;

  const lowerHalo = makeMesh(new THREE.TorusGeometry(0.68, 0.052, 7, 30), postPalette.halo);
  lowerHalo.position.y = 0.48;
  lowerHalo.rotation.x = Math.PI / 2;
  ornament.add(lowerHalo);

  const upperHalo = makeMesh(new THREE.TorusGeometry(0.5, 0.045, 7, 28), postPalette.halo);
  upperHalo.position.y = 2.18;
  upperHalo.rotation.x = Math.PI / 2;
  ornament.add(upperHalo);

  const tip = makeMesh(new THREE.ConeGeometry(0.16, 0.62, 6), postPalette.halo);
  tip.position.y = 3.14;
  ornament.add(tip);

  visual.add(ornament);

  post.group = group;
  post.visual = visual;
  post.selectionOrnament = ornament;
  group.position.set(post.x, post.y, post.z);
  group.traverse((object) => {
    if (object.isMesh) {
      object.renderOrder = POST_RENDER_ORDER;
    }
  });
  markerGroup.add(group);
}

function refreshPostHeight(post) {
  post.z = sampleHeight(post.x, post.y) + POST_Z_OFFSET;
  post.group.position.set(post.x, post.y, post.z);
}

function refreshAllPosts() {
  for (const post of posts) {
    refreshPostHeight(post);
  }
}

const xInput = document.querySelector("#post-x");
const yInput = document.querySelector("#post-y");
const timeInput = document.querySelector("#time-input");
const timeReadout = document.querySelector("#time-readout");
const pauseButton = document.querySelector("#pause-resume");
const applyTimeButton = document.querySelector("#apply-time");
const moveButton = document.querySelector("#move-selected");
const resetButton = document.querySelector("#reset-survey");
const runState = document.querySelector("#run-state");
const selectedPostLabel = document.querySelector("#selected-post-label");
const feedback = document.querySelector("#survey-error");
const postList = document.querySelector("#post-list");

let invalidInputs = [];

function formatCoordinate(value) {
  return Number(value).toFixed(2);
}

function buildPostList() {
  const fragment = document.createDocumentFragment();

  for (const post of posts) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "post-button";
    button.dataset.postId = post.id;
    button.setAttribute("aria-label", `Select ${post.id}`);
    button.setAttribute("aria-pressed", String(post.id === selectedPostId));

    const name = document.createElement("span");
    name.className = "post-name";
    name.textContent = post.id;

    const coordinates = document.createElement("span");
    coordinates.className = "post-coords";
    coordinates.textContent = `${formatCoordinate(post.x)}, ${formatCoordinate(post.y)}`;

    button.append(name, coordinates);
    button.addEventListener("click", () => selectPost(post.id));
    item.appendChild(button);
    fragment.appendChild(item);

    post.button = button;
    post.coordsElement = coordinates;
  }

  postList.appendChild(fragment);
}

function clearFeedback() {
  feedback.textContent = "";
  for (const input of invalidInputs) {
    input.removeAttribute("aria-invalid");
  }
  invalidInputs = [];
}

function showFeedback(message, inputs = []) {
  feedback.textContent = message;
  clearInvalidInputs();
  invalidInputs = inputs;
  for (const input of invalidInputs) {
    input.setAttribute("aria-invalid", "true");
  }
}

function clearInvalidInputs() {
  for (const input of invalidInputs) {
    input.removeAttribute("aria-invalid");
  }
  invalidInputs = [];
}

function updatePostButton(post) {
  post.button.setAttribute("aria-pressed", String(post.id === selectedPostId));
  post.coordsElement.textContent = `${formatCoordinate(post.x)}, ${formatCoordinate(post.y)}`;
}

function updateSelectionGeometry() {
  for (const post of posts) {
    const selected = post.id === selectedPostId;
    post.selectionOrnament.visible = selected;
    post.visual.scale.setScalar(selected ? 1.1 : 1);
    post.group.userData.selected = selected;
    post.button.setAttribute("aria-pressed", String(selected));
  }
}

function syncSelectionControls() {
  const selected = postById.get(selectedPostId);
  selectedPostLabel.textContent = selectedPostId;
  xInput.value = formatCoordinate(selected.x);
  yInput.value = formatCoordinate(selected.y);
}

function syncTimelineControls() {
  const label = paused ? "Resume" : "Pause";
  pauseButton.textContent = label;
  pauseButton.setAttribute("aria-pressed", String(paused));
  runState.textContent = paused ? "Paused" : "Live";
  runState.dataset.state = paused ? "paused" : "running";
  timeReadout.textContent = `t = ${controlledTime.toFixed(2)} s`;

  if (document.activeElement !== timeInput) {
    timeInput.value = controlledTime.toFixed(2);
  }
}

function syncTimelineReadout() {
  timeReadout.textContent = `t = ${controlledTime.toFixed(2)} s`;
  if (document.activeElement !== timeInput) {
    timeInput.value = controlledTime.toFixed(2);
  }
}

function selectPost(id) {
  if (!postById.has(id) || selectedPostId === id) {
    if (postById.has(id)) {
      clearFeedback();
    }
    return;
  }

  selectedPostId = id;
  updateSelectionGeometry();
  syncSelectionControls();
  clearFeedback();
}

function updateTerrainVertices() {
  const position = geometry.attributes.position;

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    position.setZ(index, sampleHeight(x, y));
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.attributes.normal.needsUpdate = true;
  geometry.computeBoundingSphere();
}

function refreshTerrain() {
  updateTerrainVertices();
  refreshAllPosts();
}

function parseCoordinate(rawValue) {
  const value = String(rawValue).trim();
  if (value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function moveSelectedPost() {
  const x = parseCoordinate(xInput.value);
  const y = parseCoordinate(yInput.value);

  if (x === null || y === null) {
    showFeedback("Move rejected: local X and Y must be numeric values.", [xInput, yInput]);
    return;
  }

  if (
    x < -TERRAIN_BOUND ||
    x > TERRAIN_BOUND ||
    y < -TERRAIN_BOUND ||
    y > TERRAIN_BOUND
  ) {
    showFeedback(
      `Move rejected: out of range. X and Y must be between ${(-TERRAIN_BOUND).toFixed(2)} and ${TERRAIN_BOUND.toFixed(2)}.`,
      [xInput, yInput],
    );
    return;
  }

  const selected = postById.get(selectedPostId);
  for (const other of posts) {
    if (other.id === selected.id) {
      continue;
    }
    const distance = Math.hypot(x - other.x, y - other.y);
    if (distance < MIN_POST_SEPARATION) {
      showFeedback(
        `Move rejected: too close to ${other.id}. Minimum separation is ${MIN_POST_SEPARATION.toFixed(1)} terrain units (requested distance ${distance.toFixed(2)}).`,
        [xInput, yInput],
      );
      return;
    }
  }

  selected.x = x;
  selected.y = y;
  refreshPostHeight(selected);
  updatePostButton(selected);
  syncSelectionControls();
  clearFeedback();
}

function applyTime() {
  const rawValue = timeInput.value.trim();
  const nextTime = rawValue === "" ? null : Number(rawValue);

  if (nextTime === null || !Number.isFinite(nextTime) || nextTime < 0) {
    showFeedback("Apply Time rejected: enter a non-negative numeric time in seconds.", [timeInput]);
    return;
  }

  controlledTime = nextTime;
  lastFrameTime = performance.now();
  refreshTerrain();
  clearFeedback();
  syncTimelineControls();
}

function resetSurvey() {
  controlledTime = 0;
  paused = false;
  selectedPostId = posts[0].id;

  for (const post of posts) {
    post.x = post.initialX;
    post.y = post.initialY;
    refreshPostHeight(post);
    updatePostButton(post);
  }

  lastFrameTime = performance.now();
  updateSelectionGeometry();
  refreshTerrain();
  syncSelectionControls();
  syncTimelineControls();
  clearFeedback();
}

function togglePause() {
  paused = !paused;
  lastFrameTime = performance.now();
  syncTimelineControls();
}

pauseButton.addEventListener("click", togglePause);
applyTimeButton.addEventListener("click", applyTime);
moveButton.addEventListener("click", moveSelectedPost);
resetButton.addEventListener("click", resetSurvey);

timeInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    applyTime();
  }
});

for (const input of [xInput, yInput]) {
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      moveSelectedPost();
    }
  });
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerStart = null;

renderer.domElement.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) {
    pointerStart = null;
    return;
  }
  pointerStart = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener("pointerup", (event) => {
  if (!pointerStart || event.button !== 0) {
    pointerStart = null;
    return;
  }

  const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (moved > 6) {
    return;
  }

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(markerGroup.children, true);

  if (intersections.length === 0) {
    return;
  }

  let object = intersections[0].object;
  while (object && object !== markerGroup) {
    const surveyId = object.userData?.surveyId;
    if (surveyId && postById.has(surveyId)) {
      selectPost(surveyId);
      return;
    }
    object = object.parent;
  }
});

renderer.domElement.addEventListener("pointercancel", () => {
  pointerStart = null;
});

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const nextNarrowViewport = width < 640;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  if (nextNarrowViewport !== narrowViewport) {
    narrowViewport = nextNarrowViewport;
    configureViewportFraming();
  }
}

window.addEventListener("resize", onResize);

function getState() {
  const selected = postById.get(selectedPostId);
  const postsById = Object.fromEntries(
    posts.map((post) => [post.id, { id: post.id, x: post.x, y: post.y, z: post.z }]),
  );

  return {
    controlledTime,
    time: controlledTime,
    t: controlledTime,
    paused,
    isPaused: paused,
    running: !paused,
    isRunning: !paused,
    selectedPostId,
    selectedId: selectedPostId,
    selectedPost: selectedPostId,
    selectedPostData: selected
      ? { id: selected.id, x: selected.x, y: selected.y, z: selected.z }
      : null,
    selectedPostObject: selected
      ? { id: selected.id, x: selected.x, y: selected.y, z: selected.z }
      : null,
    posts: posts.map((post) => ({
      id: post.id,
      x: post.x,
      y: post.y,
      z: post.z,
    })),
    postsById,
    postPositions: postsById,
    bounds: {
      minX: -TERRAIN_BOUND,
      maxX: TERRAIN_BOUND,
      minY: -TERRAIN_BOUND,
      maxY: TERRAIN_BOUND,
    },
    minSeparation: MIN_POST_SEPARATION,
    minPairwiseSeparation: MIN_POST_SEPARATION,
    postZOffset: POST_Z_OFFSET,
    noiseSeed: NOISE_SEED,
  };
}

for (const post of posts) {
  createPostVisual(post);
}

buildPostList();
syncSelectionControls();
updateSelectionGeometry();
refreshTerrain();
syncTimelineControls();

window.terrainSurvey = {
  scene,
  camera,
  controls,
  terrainMesh,
  markerGroup,
  getState,
  sampleHeight,
  get controlledTime() {
    return controlledTime;
  },
  get paused() {
    return paused;
  },
};

function animate(timestamp) {
  requestAnimationFrame(animate);

  const delta = Math.min((timestamp - lastFrameTime) / 1000, 0.1);
  lastFrameTime = timestamp;

  if (!paused) {
    controlledTime += delta;
    refreshTerrain();
    syncTimelineReadout();
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
