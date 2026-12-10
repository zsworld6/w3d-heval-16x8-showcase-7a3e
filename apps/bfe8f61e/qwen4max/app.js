import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const ROOM = Object.freeze({ width: 12, depth: 10, height: 4.2 });
const BOUNDS = Object.freeze({ minX: -5.8, maxX: 5.8, minZ: -4.8, maxZ: 4.8 });
const MOVABLE_IDS = Object.freeze(["exhibit", "bench"]);
const STORAGE_KEY = "form-field-exhibit-revisions-v1";
const EPSILON = 1e-6;
const FOOTPRINTS = Object.freeze({
  exhibit: Object.freeze({ minX: -1.45, maxX: 1.45, minZ: -0.95, maxZ: 1.45 }),
  bench: Object.freeze({ minX: -1.65, maxX: 1.65, minZ: -0.55, maxZ: 0.55 })
});
const BOOKMARKS = Object.freeze({
  overview: Object.freeze({
    position: [12.8, 10.2, 14.2],
    target: [0, 1, 0],
    fov: 38
  }),
  person: Object.freeze({
    position: [4.7, 1.65, 4.6],
    target: [-1.4, 1.45, -1.3],
    fov: 50
  })
});
const ELEMENT_INFO = Object.freeze({
  exhibit: {
    name: "Exhibit group",
    description: "Nested plinth and display panel move as one top-level group.",
    meta: "Top-level group · 2 nested assemblies"
  },
  bench: {
    name: "Gallery bench",
    description: "A single top-level bench group with a fixed local assembly.",
    meta: "Top-level group · walnut seat"
  }
});

const dom = {
  canvasHost: document.querySelector("#canvas-host"),
  sceneLoading: document.querySelector("#scene-loading"),
  elementSelect: document.querySelector("#element-select"),
  selectedDescription: document.querySelector("#selected-description"),
  positionX: document.querySelector("#position-x"),
  positionZ: document.querySelector("#position-z"),
  rotationY: document.querySelector("#rotation-y"),
  rangeX: document.querySelector("#range-x"),
  rangeZ: document.querySelector("#range-z"),
  transformError: document.querySelector("#transform-error"),
  visibilityToggle: document.querySelector("#visibility-toggle"),
  visibilityHelp: document.querySelector("#visibility-help"),
  hierarchyTree: document.querySelector("#hierarchy-tree"),
  selectionName: document.querySelector("#selection-name"),
  selectionMeta: document.querySelector("#selection-meta"),
  cameraOverview: document.querySelector("#camera-overview"),
  cameraPerson: document.querySelector("#camera-person"),
  saveForm: document.querySelector("#save-form"),
  revisionName: document.querySelector("#revision-name"),
  revisionList: document.querySelector("#revision-list"),
  revisionEmpty: document.querySelector("#revision-empty"),
  revisionCount: document.querySelector("#revision-count"),
  resetButton: document.querySelector("#reset-button"),
  exportButton: document.querySelector("#export-button"),
  importButton: document.querySelector("#import-button"),
  importFile: document.querySelector("#import-file"),
  toastRegion: document.querySelector("#toast-region")
};

let scene;
let camera;
let renderer;
let controls;
let layoutRoot;
let canonicalTemplate;
let defaultLayout;
let selectedId = "exhibit";
let activeView = "overview";
let cameraTween = null;
let revisions = [];
let storageWarning = "";
let pointerStart = null;
let resizeObserver;

const objects = new Map();
const outlines = new Map();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function tag(object, id, type, name) {
  object.userData.layoutId = id;
  object.userData.layoutType = type;
  object.name = name;
  objects.set(id, object);
  return object;
}

function roundNumber(value) {
  return Math.round(value * 1e6) / 1e6;
}

function roundArray(values) {
  return values.map(roundNumber);
}

function degreesToRadians(value) {
  return (value * Math.PI) / 180;
}

function radiansToDegrees(value) {
  return (value * 180) / Math.PI;
}

function makeFloorTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  context.fillStyle = "#cdb896";
  context.fillRect(0, 0, 512, 512);
  const plankHeight = 64;
  for (let row = 0; row < 8; row += 1) {
    const shade = 198 + ((row * 17) % 22);
    context.fillStyle = `rgb(${shade + 12}, ${shade - 4}, ${shade - 34})`;
    context.fillRect(0, row * plankHeight, 512, plankHeight - 2);
    context.fillStyle = "rgba(92, 72, 48, 0.16)";
    context.fillRect(0, row * plankHeight + plankHeight - 2, 512, 2);
    const offset = (row % 2) * 128;
    for (let seam = offset; seam < 512; seam += 256) {
      context.fillRect(seam, row * plankHeight, 2, plankHeight - 2);
    }
    context.fillStyle = "rgba(255, 248, 232, 0.08)";
    for (let grain = 0; grain < 12; grain += 1) {
      const grainY = row * plankHeight + 6 + ((grain * 13) % 50);
      context.fillRect(0, grainY, 512, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.4, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeArtTexture(variant) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const context = canvas.getContext("2d");
  const palettes = [
    { background: "#efe5d2", primary: "#bd5b38", secondary: "#263c4a", tertiary: "#d9a441" },
    { background: "#dfe3d5", primary: "#c46a43", secondary: "#31473b", tertiary: "#e8d8b4" },
    { background: "#2e4658", primary: "#e9dcc3", secondary: "#c6784d", tertiary: "#9eb0a4" }
  ];
  const palette = palettes[variant % palettes.length];
  context.fillStyle = palette.background;
  context.fillRect(0, 0, 512, 640);
  if (variant === 0) {
    context.fillStyle = palette.primary;
    context.beginPath();
    context.arc(270, 250, 150, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palette.secondary;
    context.fillRect(70, 360, 250, 190);
    context.fillStyle = palette.tertiary;
    context.beginPath();
    context.arc(360, 470, 95, Math.PI, Math.PI * 2);
    context.fill();
    context.strokeStyle = palette.secondary;
    context.lineWidth = 8;
    context.beginPath();
    context.moveTo(70, 110);
    context.lineTo(440, 110);
    context.stroke();
  } else if (variant === 1) {
    context.fillStyle = palette.primary;
    context.beginPath();
    context.arc(256, 330, 180, Math.PI, 0);
    context.fill();
    context.fillStyle = palette.secondary;
    context.fillRect(96, 330, 320, 170);
    context.fillStyle = palette.tertiary;
    context.beginPath();
    context.arc(256, 330, 90, 0, Math.PI);
    context.fill();
    context.strokeStyle = palette.secondary;
    context.lineWidth = 6;
    for (let line = 0; line < 5; line += 1) {
      context.beginPath();
      context.moveTo(80, 110 + line * 22);
      context.lineTo(432, 110 + line * 22);
      context.stroke();
    }
  } else {
    context.fillStyle = palette.primary;
    context.fillRect(80, 90, 160, 460);
    context.fillStyle = palette.secondary;
    context.beginPath();
    context.arc(330, 220, 110, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = palette.tertiary;
    context.beginPath();
    context.moveTo(270, 380);
    context.lineTo(450, 380);
    context.lineTo(360, 560);
    context.closePath();
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02, ...options });
}

function makeBox(width, height, depth, material, position, id, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (id) tag(mesh, id, "Mesh", name);
  return mesh;
}

function buildGallery() {
  layoutRoot = new THREE.Group();
  layoutRoot.name = "Gallery room";
  scene.add(layoutRoot);

  const wallMaterial = makeMaterial(0xf2efe6, { roughness: 0.95 });
  const trimMaterial = makeMaterial(0xded8ca, { roughness: 0.9 });
  const frameMaterial = makeMaterial(0x3a332c, { roughness: 0.65 });
  const floorMaterial = makeMaterial(0xffffff, { map: makeFloorTexture(), roughness: 0.86 });
  const walnutMaterial = makeMaterial(0x6b4a32, { roughness: 0.55 });
  const metalMaterial = makeMaterial(0x2b2d2b, { roughness: 0.45, metalness: 0.55 });
  const plinthMaterial = makeMaterial(0xe8e4da, { roughness: 0.75 });
  const copperMaterial = makeMaterial(0xb87345, { roughness: 0.32, metalness: 0.72 });

  const room = tag(new THREE.Group(), "room", "Group", "Room shell");
  layoutRoot.add(room);

  const floor = makeBox(ROOM.width, 0.16, ROOM.depth, floorMaterial, [0, -0.08, 0], "ground-floor", "Ground floor");
  room.add(floor);

  const walls = tag(new THREE.Group(), "rear-walls", "Group", "Rear walls");
  room.add(walls);
  walls.add(makeBox(ROOM.width, ROOM.height, 0.18, wallMaterial, [0, ROOM.height / 2, -4.91], "back-wall", "Back wall"));
  walls.add(makeBox(0.18, ROOM.height, ROOM.depth, wallMaterial, [-5.91, ROOM.height / 2, 0], "left-wall", "Left wall"));
  walls.add(makeBox(ROOM.width, 0.12, 0.06, trimMaterial, [0, 0.06, -4.79]));
  walls.add(makeBox(0.06, 0.12, ROOM.depth, trimMaterial, [-5.79, 0.06, 0]));

  const rearArt = tag(new THREE.Group(), "rear-wall-art", "Group", "Rear wall artwork");
  rearArt.position.set(2.7, 2.25, -4.8);
  walls.add(rearArt);
  rearArt.add(makeBox(2.2, 1.6, 0.08, frameMaterial, [0, 0, 0], "rear-art-frame", "Rear artwork frame"));
  const rearArtPanel = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.4), makeMaterial(0xffffff, { map: makeArtTexture(1), roughness: 0.9 }));
  rearArtPanel.position.set(0, 0, 0.05);
  tag(rearArtPanel, "rear-art-panel", "Mesh", "Rear artwork panel");
  rearArt.add(rearArtPanel);

  const leftArt = tag(new THREE.Group(), "left-wall-art", "Group", "Left wall artwork");
  leftArt.position.set(-5.8, 2.2, -1.6);
  leftArt.rotation.y = Math.PI / 2;
  walls.add(leftArt);
  leftArt.add(makeBox(1.6, 2, 0.08, frameMaterial, [0, 0, 0], "left-art-frame", "Left artwork frame"));
  const leftArtPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), makeMaterial(0xffffff, { map: makeArtTexture(2), roughness: 0.9 }));
  leftArtPanel.position.set(0, 0, 0.05);
  tag(leftArtPanel, "left-art-panel", "Mesh", "Left artwork panel");
  leftArt.add(leftArtPanel);

  const exhibit = tag(new THREE.Group(), "exhibit", "Group", "Exhibit group");
  exhibit.position.set(-1.7, 0, -1.4);
  layoutRoot.add(exhibit);

  const panel = tag(new THREE.Group(), "display-panel", "Group", "Display panel");
  panel.position.set(0, 0, -0.65);
  exhibit.add(panel);
  panel.add(makeBox(2.7, 3.15, 0.14, frameMaterial, [0, 1.65, 0], "panel-frame", "Panel frame"));
  const panelArt = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 2.82), makeMaterial(0xffffff, { map: makeArtTexture(0), roughness: 0.88 }));
  panelArt.position.set(0, 1.68, 0.081);
  tag(panelArt, "panel-artwork", "Mesh", "Panel artwork");
  panel.add(panelArt);
  panel.add(makeBox(0.18, 0.12, 0.5, metalMaterial, [-1.1, 0.06, -0.05]));
  panel.add(makeBox(0.18, 0.12, 0.5, metalMaterial, [1.1, 0.06, -0.05]));

  const plinth = tag(new THREE.Group(), "plinth-assembly", "Group", "Plinth assembly");
  plinth.position.set(-0.62, 0, 0.75);
  exhibit.add(plinth);
  plinth.add(makeBox(1.15, 0.12, 1.15, plinthMaterial, [0, 0.06, 0], "plinth-base", "Plinth base"));
  plinth.add(makeBox(1.02, 1, 1.02, plinthMaterial, [0, 0.62, 0], "plinth-body", "Plinth body"));
  const sculpture = tag(new THREE.Group(), "sculpture", "Group", "Sculpture");
  sculpture.position.set(0, 1.18, 0);
  plinth.add(sculpture);
  const sculptureForm = new THREE.Mesh(new THREE.TorusKnotGeometry(0.34, 0.11, 128, 16, 2, 3), copperMaterial);
  sculptureForm.position.set(0, 0.42, 0);
  sculptureForm.rotation.set(0.4, 0.2, 0.2);
  sculptureForm.castShadow = true;
  tag(sculptureForm, "sculpture-form", "Mesh", "Sculpture form");
  sculpture.add(sculptureForm);

  const bench = tag(new THREE.Group(), "bench", "Group", "Gallery bench");
  bench.position.set(2.3, 0, 2.4);
  bench.rotation.y = degreesToRadians(-15);
  layoutRoot.add(bench);
  bench.add(makeBox(3.2, 0.16, 0.9, walnutMaterial, [0, 0.52, 0], "bench-seat", "Bench seat"));
  const benchLegs = tag(new THREE.Group(), "bench-legs", "Group", "Bench legs");
  bench.add(benchLegs);
  const legPositions = [[-1.4, 0.24, -0.32], [1.4, 0.24, -0.32], [-1.4, 0.24, 0.32], [1.4, 0.24, 0.32]];
  legPositions.forEach((position, index) => {
    benchLegs.add(makeBox(0.12, 0.48, 0.12, metalMaterial, position, `bench-leg-${index + 1}`, `Bench leg ${index + 1}`));
  });
  benchLegs.add(makeBox(2.9, 0.08, 0.08, metalMaterial, [0, 0.18, 0]));

  MOVABLE_IDS.forEach((id) => {
    const outline = makeSelectionOutline(FOOTPRINTS[id]);
    outline.visible = id === selectedId;
    objects.get(id).add(outline);
    outlines.set(id, outline);
  });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), makeMaterial(0xe1dcd1, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.17;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(60, 60, 0xcfc8bb, 0xd8d2c7);
  grid.position.y = -0.16;
  grid.material.transparent = true;
  grid.material.opacity = 0.32;
  scene.add(grid);
}

function makeSelectionOutline(footprint) {
  const points = [
    new THREE.Vector3(footprint.minX, 0.035, footprint.minZ),
    new THREE.Vector3(footprint.maxX, 0.035, footprint.minZ),
    new THREE.Vector3(footprint.maxX, 0.035, footprint.maxZ),
    new THREE.Vector3(footprint.minX, 0.035, footprint.maxZ)
  ];
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({ color: 0xc75b35, transparent: true, opacity: 0.95 });
  return new THREE.LineLoop(geometry, material);
}

function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9e5dc);
  scene.fog = new THREE.Fog(0xe9e5dc, 34, 70);

  camera = new THREE.PerspectiveCamera(BOOKMARKS.overview.fov, 1, 0.1, 120);
  camera.position.set(...BOOKMARKS.overview.position);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  dom.canvasHost.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...BOOKMARKS.overview.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.5;
  controls.maxDistance = 35;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.screenSpacePanning = false;
  controls.addEventListener("start", () => {
    cameraTween = null;
  });

  const hemisphere = new THREE.HemisphereLight(0xfff8ec, 0x8a8174, 2.1);
  scene.add(hemisphere);
  const keyLight = new THREE.DirectionalLight(0xffefd5, 3.1);
  keyLight.position.set(6, 11, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 40;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xdbe8ff, 1.15);
  fillLight.position.set(-7, 6, -4);
  scene.add(fillLight);

  buildGallery();
  canonicalTemplate = serializeRoot();
  defaultLayout = captureLayout();

  resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(dom.canvasHost);
  resizeRenderer();
  renderer.setAnimationLoop(animate);
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  const width = Math.max(1, dom.canvasHost.clientWidth);
  const height = Math.max(1, dom.canvasHost.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function animate(time) {
  if (cameraTween) {
    const progress = Math.min(1, (time - cameraTween.startTime) / cameraTween.duration);
    const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, eased);
    controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, eased);
    camera.fov = THREE.MathUtils.lerp(cameraTween.fromFov, cameraTween.toFov, eased);
    camera.updateProjectionMatrix();
    if (progress >= 1) cameraTween = null;
  }
  controls.update();
  renderer.render(scene, camera);
}

function serializeNode(object) {
  return {
    id: object.userData.layoutId,
    type: object.userData.layoutType,
    name: object.name,
    position: roundArray(object.position.toArray()),
    rotation: roundArray([
      radiansToDegrees(object.rotation.x),
      radiansToDegrees(object.rotation.y),
      radiansToDegrees(object.rotation.z)
    ]),
    visible: object.visible,
    children: object.children.filter((child) => child.userData.layoutId).map(serializeNode)
  };
}

function serializeRoot() {
  return {
    id: "gallery",
    type: "Scene",
    name: "Gallery room",
    children: layoutRoot.children.filter((child) => child.userData.layoutId).map(serializeNode)
  };
}

function captureLayout() {
  return {
    format: "exhibit-layout-snapshot",
    version: 1,
    room: { ...ROOM },
    view: activeView,
    scene: serializeRoot()
  };
}

function rotatedOffsets(id, rotationDegrees) {
  const footprint = FOOTPRINTS[id];
  const angle = degreesToRadians(rotationDegrees);
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const corners = [
    [footprint.minX, footprint.minZ],
    [footprint.minX, footprint.maxZ],
    [footprint.maxX, footprint.minZ],
    [footprint.maxX, footprint.maxZ]
  ];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  corners.forEach(([localX, localZ]) => {
    const worldX = localX * cosine + localZ * sine;
    const worldZ = -localX * sine + localZ * cosine;
    minX = Math.min(minX, worldX);
    maxX = Math.max(maxX, worldX);
    minZ = Math.min(minZ, worldZ);
    maxZ = Math.max(maxZ, worldZ);
  });
  return { minX, maxX, minZ, maxZ };
}

function allowedRanges(id, rotationDegrees) {
  const offsets = rotatedOffsets(id, rotationDegrees);
  return {
    minX: BOUNDS.minX - offsets.minX,
    maxX: BOUNDS.maxX - offsets.maxX,
    minZ: BOUNDS.minZ - offsets.minZ,
    maxZ: BOUNDS.maxZ - offsets.maxZ
  };
}

function validateTransform(id, candidate) {
  if (!MOVABLE_IDS.includes(id)) return "This element is fixed and cannot be moved.";
  if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.z) || !Number.isFinite(candidate.rotation)) {
    return "Enter finite numeric values for position and rotation.";
  }
  if (candidate.rotation < -180 || candidate.rotation > 180) {
    return "Rotation must be between −180° and 180°. The change was rejected.";
  }
  const offsets = rotatedOffsets(id, candidate.rotation);
  if (
    candidate.x + offsets.minX < BOUNDS.minX - EPSILON ||
    candidate.x + offsets.maxX > BOUNDS.maxX + EPSILON ||
    candidate.z + offsets.minZ < BOUNDS.minZ - EPSILON ||
    candidate.z + offsets.maxZ > BOUNDS.maxZ + EPSILON
  ) {
    const ranges = allowedRanges(id, candidate.rotation);
    return `Footprint leaves the room. At this rotation, X must be ${formatRange(ranges.minX, ranges.maxX)} m and Z must be ${formatRange(ranges.minZ, ranges.maxZ)} m. The change was rejected.`;
  }
  return "";
}

function formatRange(minimum, maximum) {
  return `${minimum.toFixed(2)} to ${maximum.toFixed(2)}`;
}

function getTransform(id) {
  const object = objects.get(id);
  return {
    x: object.position.x,
    z: object.position.z,
    rotation: radiansToDegrees(object.rotation.y),
    visible: object.visible
  };
}

function setTransform(id, candidate) {
  const object = objects.get(id);
  object.position.set(candidate.x, 0, candidate.z);
  object.rotation.set(0, degreesToRadians(candidate.rotation), 0);
  object.visible = candidate.visible;
}

function syncInspector() {
  const transform = getTransform(selectedId);
  const ranges = allowedRanges(selectedId, transform.rotation);
  dom.positionX.value = String(roundNumber(transform.x));
  dom.positionZ.value = String(roundNumber(transform.z));
  dom.rotationY.value = String(roundNumber(transform.rotation));
  dom.positionX.min = String(ranges.minX);
  dom.positionX.max = String(ranges.maxX);
  dom.positionZ.min = String(ranges.minZ);
  dom.positionZ.max = String(ranges.maxZ);
  dom.rangeX.textContent = `${formatRange(ranges.minX, ranges.maxX)} m`;
  dom.rangeZ.textContent = `${formatRange(ranges.minZ, ranges.maxZ)} m`;
  dom.visibilityToggle.checked = transform.visible;
  dom.visibilityHelp.textContent = transform.visible ? "Shown in the gallery" : "Hidden from the gallery";
  dom.selectedDescription.textContent = ELEMENT_INFO[selectedId].description;
  dom.selectionName.textContent = ELEMENT_INFO[selectedId].name;
  dom.selectionMeta.textContent = transform.visible ? ELEMENT_INFO[selectedId].meta : "Hidden · still selected";
  dom.elementSelect.value = selectedId;
  dom.hierarchyTree.querySelectorAll("[data-select]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.select === selectedId);
  });
  MOVABLE_IDS.forEach((id) => {
    outlines.get(id).visible = id === selectedId && objects.get(id).visible;
  });
  clearFieldError();
}

function selectElement(id) {
  if (!MOVABLE_IDS.includes(id)) return;
  selectedId = id;
  syncInspector();
}

function showFieldError(input, message) {
  [dom.positionX, dom.positionZ, dom.rotationY].forEach((field) => field.classList.remove("is-invalid"));
  if (input) input.classList.add("is-invalid");
  dom.transformError.textContent = message;
  dom.transformError.hidden = false;
}

function clearFieldError() {
  [dom.positionX, dom.positionZ, dom.rotationY].forEach((field) => field.classList.remove("is-invalid"));
  dom.transformError.hidden = true;
  dom.transformError.textContent = "";
}

function candidateFromField(field, rawValue) {
  const current = getTransform(selectedId);
  const value = Number(rawValue);
  if (field === "x") current.x = value;
  if (field === "z") current.z = value;
  if (field === "rotation") current.rotation = value;
  return current;
}

function fieldInput(input, field) {
  const rawValue = input.value.trim();
  if (rawValue === "" || rawValue === "-" || rawValue === "." || rawValue === "-.") {
    clearFieldError();
    return;
  }
  const value = Number(rawValue);
  if (!Number.isFinite(value)) {
    showFieldError(input, "Enter a finite number.");
    return;
  }
  const candidate = candidateFromField(field, rawValue);
  const error = validateTransform(selectedId, candidate);
  if (error) {
    showFieldError(input, error);
    return;
  }
  clearFieldError();
  setTransform(selectedId, candidate);
  const ranges = allowedRanges(selectedId, candidate.rotation);
  dom.positionX.min = String(ranges.minX);
  dom.positionX.max = String(ranges.maxX);
  dom.positionZ.min = String(ranges.minZ);
  dom.positionZ.max = String(ranges.maxZ);
  dom.rangeX.textContent = `${formatRange(ranges.minX, ranges.maxX)} m`;
  dom.rangeZ.textContent = `${formatRange(ranges.minZ, ranges.maxZ)} m`;
  outlines.get(selectedId).visible = objects.get(selectedId).visible;
}

function commitField(input, field) {
  const rawValue = input.value.trim();
  const value = Number(rawValue);
  if (rawValue === "" || !Number.isFinite(value)) {
    showToast("Invalid value rejected. The active layout is unchanged.", "error");
    syncInspector();
    showFieldError(input, "Enter a finite number. The change was rejected.");
    return;
  }
  const candidate = candidateFromField(field, rawValue);
  const error = validateTransform(selectedId, candidate);
  if (error) {
    showToast(error, "error");
    syncInspector();
    showFieldError(input, error);
    return;
  }
  setTransform(selectedId, candidate);
  syncInspector();
}

function bindTransformField(input, field) {
  input.addEventListener("input", () => fieldInput(input, field));
  input.addEventListener("change", () => commitField(input, field));
  input.addEventListener("blur", () => commitField(input, field));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitField(input, field);
    }
  });
}

function assertPlainObject(value, path) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${path} must be an object.`);
  }
}

function assertExactKeys(value, allowedKeys, path) {
  const keys = Object.keys(value);
  const unexpected = keys.filter((key) => !allowedKeys.includes(key));
  const missing = allowedKeys.filter((key) => !keys.includes(key));
  if (unexpected.length || missing.length) {
    throw new Error(`${path} has an invalid schema. Unexpected: ${unexpected.join(", ") || "none"}; missing: ${missing.join(", ") || "none"}.`);
  }
}

function assertNumberArray(value, length, path) {
  if (!Array.isArray(value) || value.length !== length || value.some((entry) => typeof entry !== "number" || !Number.isFinite(entry))) {
    throw new Error(`${path} must be an array of ${length} finite numbers.`);
  }
}

function arraysMatch(left, right) {
  return left.length === right.length && left.every((value, index) => Math.abs(value - right[index]) <= EPSILON);
}

function validateNode(node, template, path) {
  assertPlainObject(node, path);
  assertExactKeys(node, ["id", "type", "name", "position", "rotation", "visible", "children"], path);
  if (node.id !== template.id || node.type !== template.type || node.name !== template.name) {
    throw new Error(`${path} does not match the required hierarchy, type, or name. Expected ${template.type} “${template.name}” (${template.id}).`);
  }
  assertNumberArray(node.position, 3, `${path}.position`);
  assertNumberArray(node.rotation, 3, `${path}.rotation`);
  if (typeof node.visible !== "boolean") throw new Error(`${path}.visible must be a boolean.`);
  if (!Array.isArray(node.children)) throw new Error(`${path}.children must be an array.`);

  if (MOVABLE_IDS.includes(node.id)) {
    if (Math.abs(node.position[1]) > EPSILON || Math.abs(node.rotation[0]) > EPSILON || Math.abs(node.rotation[2]) > EPSILON) {
      throw new Error(`${path} must stay grounded with rotation only around Y.`);
    }
    const error = validateTransform(node.id, { x: node.position[0], z: node.position[2], rotation: node.rotation[1], visible: node.visible });
    if (error) throw new Error(`${path}: ${error}`);
  } else {
    if (!arraysMatch(node.position, template.position) || !arraysMatch(node.rotation, template.rotation) || node.visible !== template.visible) {
      throw new Error(`${path} is a fixed node and must keep its canonical transform and visibility.`);
    }
  }

  if (node.children.length !== template.children.length) {
    throw new Error(`${path}.children must contain exactly ${template.children.length} nested nodes in the canonical order.`);
  }
  node.children.forEach((child, index) => validateNode(child, template.children[index], `${path}.children[${index}]`));
}

function validateLayout(data) {
  assertPlainObject(data, "Layout");
  assertExactKeys(data, ["format", "version", "room", "view", "scene"], "Layout");
  if (data.format !== "exhibit-layout-snapshot") throw new Error("Layout.format must be “exhibit-layout-snapshot”.");
  if (data.version !== 1) throw new Error("Layout.version must be 1.");
  assertPlainObject(data.room, "Layout.room");
  assertExactKeys(data.room, ["width", "depth", "height"], "Layout.room");
  if (data.room.width !== ROOM.width || data.room.depth !== ROOM.depth || data.room.height !== ROOM.height) {
    throw new Error(`Layout.room must match the ${ROOM.width} × ${ROOM.depth} × ${ROOM.height} m gallery.`);
  }
  if (!Object.hasOwn(BOOKMARKS, data.view)) throw new Error("Layout.view must be “overview” or “person”.");
  assertPlainObject(data.scene, "Layout.scene");
  assertExactKeys(data.scene, ["id", "type", "name", "children"], "Layout.scene");
  if (data.scene.id !== canonicalTemplate.id || data.scene.type !== canonicalTemplate.type || data.scene.name !== canonicalTemplate.name) {
    throw new Error("Layout.scene does not match the gallery root.");
  }
  if (!Array.isArray(data.scene.children) || data.scene.children.length !== canonicalTemplate.children.length) {
    throw new Error("Layout.scene.children does not match the required top-level hierarchy.");
  }
  data.scene.children.forEach((child, index) => validateNode(child, canonicalTemplate.children[index], `Layout.scene.children[${index}]`));
  return data;
}

function parseLayout(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON. The active scene is unchanged.");
  }
  return validateLayout(parsed);
}

function applyNode(node) {
  const object = objects.get(node.id);
  object.position.set(...node.position);
  object.rotation.set(...node.rotation.map(degreesToRadians));
  object.visible = node.visible;
  node.children.forEach(applyNode);
}

function applyLayout(layout) {
  layout.scene.children.forEach(applyNode);
  syncInspector();
  setView(layout.view, !reducedMotion.matches);
}

function setView(name, animate = true) {
  if (!Object.hasOwn(BOOKMARKS, name)) return;
  activeView = name;
  const bookmark = BOOKMARKS[name];
  dom.cameraOverview.classList.toggle("is-active", name === "overview");
  dom.cameraPerson.classList.toggle("is-active", name === "person");
  dom.cameraOverview.setAttribute("aria-pressed", String(name === "overview"));
  dom.cameraPerson.setAttribute("aria-pressed", String(name === "person"));
  const toPosition = new THREE.Vector3(...bookmark.position);
  const toTarget = new THREE.Vector3(...bookmark.target);
  if (!animate || reducedMotion.matches) {
    camera.position.copy(toPosition);
    controls.target.copy(toTarget);
    camera.fov = bookmark.fov;
    camera.updateProjectionMatrix();
    cameraTween = null;
    controls.update();
    return;
  }
  cameraTween = {
    startTime: performance.now(),
    duration: 700,
    fromPosition: camera.position.clone(),
    toPosition,
    fromTarget: controls.target.clone(),
    toTarget,
    fromFov: camera.fov,
    toFov: bookmark.fov
  };
}

function generateId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `revision-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function persistRevisions(nextRevisions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRevisions));
    return true;
  } catch {
    showToast("Local storage is unavailable or full. The revision was not saved.", "error");
    return false;
  }
}

function loadStoredRevisions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Invalid storage");
    const valid = [];
    parsed.forEach((entry) => {
      try {
        assertPlainObject(entry, "Revision");
        assertExactKeys(entry, ["id", "name", "createdAt", "layout"], "Revision");
        if (typeof entry.id !== "string" || typeof entry.name !== "string" || entry.name.trim().length === 0 || entry.name.length > 48) throw new Error("Invalid revision metadata");
        if (typeof entry.createdAt !== "string" || Number.isNaN(Date.parse(entry.createdAt))) throw new Error("Invalid revision date");
        validateLayout(entry.layout);
        valid.push(entry);
      } catch {
        storageWarning = "Some stored revisions were invalid and were skipped.";
      }
    });
    revisions = valid;
  } catch {
    revisions = [];
    storageWarning = "Stored revisions could not be read. The gallery baseline is active.";
  }
}

function renderRevisions() {
  dom.revisionList.replaceChildren();
  dom.revisionCount.textContent = String(revisions.length);
  dom.revisionEmpty.hidden = revisions.length > 0;
  const formatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  revisions.forEach((revision) => {
    const item = document.createElement("article");
    item.className = "revision-item";
    const header = document.createElement("div");
    header.className = "revision-item-header";
    const titleWrap = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "revision-name";
    title.textContent = revision.name;
    const date = document.createElement("span");
    date.className = "revision-date";
    date.textContent = formatter.format(new Date(revision.createdAt));
    titleWrap.append(title, date);
    header.append(titleWrap);
    const actions = document.createElement("div");
    actions.className = "revision-item-actions";
    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.className = "button button-quiet";
    loadButton.dataset.action = "load";
    loadButton.dataset.id = revision.id;
    loadButton.textContent = "Load";
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "button button-danger";
    deleteButton.dataset.action = "delete";
    deleteButton.dataset.id = revision.id;
    deleteButton.setAttribute("aria-label", `Delete revision ${revision.name}`);
    deleteButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10M9 9v4m2-4v4" /></svg><span>Delete</span>';
    actions.append(loadButton, deleteButton);
    item.append(header, actions);
    dom.revisionList.append(item);
  });
}

function saveRevision(event) {
  event.preventDefault();
  const name = dom.revisionName.value.trim();
  if (!name) {
    showToast("Enter a revision name before saving.", "error");
    dom.revisionName.focus();
    return;
  }
  if (revisions.some((revision) => revision.name.toLowerCase() === name.toLowerCase())) {
    showToast("A revision with that name already exists. Choose another name.", "error");
    dom.revisionName.focus();
    return;
  }
  const revision = { id: generateId(), name, createdAt: new Date().toISOString(), layout: captureLayout() };
  const nextRevisions = [revision, ...revisions];
  if (!persistRevisions(nextRevisions)) return;
  revisions = nextRevisions;
  dom.revisionName.value = "";
  renderRevisions();
  showToast(`Saved “${name}” to this browser.`);
}

function loadRevision(id) {
  const revision = revisions.find((entry) => entry.id === id);
  if (!revision) return;
  try {
    const layout = validateLayout(revision.layout);
    applyLayout(layout);
    showToast(`Loaded “${revision.name}”.`);
  } catch (error) {
    showToast(`Revision could not be loaded: ${error.message} The active layout is unchanged.`, "error");
  }
}

function deleteRevision(id) {
  const revision = revisions.find((entry) => entry.id === id);
  if (!revision) return;
  const nextRevisions = revisions.filter((entry) => entry.id !== id);
  if (!persistRevisions(nextRevisions)) return;
  revisions = nextRevisions;
  renderRevisions();
  showToast(`Deleted “${revision.name}”.`);
}

function resetLayout() {
  applyLayout(defaultLayout);
  selectElement("exhibit");
  showToast("Layout reset to the gallery baseline. Saved revisions are unchanged.");
}

function exportLayout() {
  const layout = captureLayout();
  const blob = new Blob([JSON.stringify(layout, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  link.href = url;
  link.download = `exhibit-layout-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Exported the current layout as JSON.");
}

async function importLayout(file) {
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) {
    showToast("The JSON file is too large. The active scene is unchanged.", "error");
    return;
  }
  try {
    const text = await file.text();
    const layout = parseLayout(text);
    applyLayout(layout);
    showToast("Imported layout. Hierarchy, types, and bounds passed validation.");
  } catch (error) {
    showToast(`Import rejected: ${error.message} The active scene is unchanged.`, "error");
  }
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " is-error" : ""}`;
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 20 20");
  icon.setAttribute("class", "toast-icon");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", type === "error" ? "M10 3 2 17h16L10 3Zm0 5v4m0 3v.5" : "m4 10 4 4 8-8");
  icon.append(path);
  const text = document.createElement("span");
  text.textContent = message;
  toast.append(icon, text);
  dom.toastRegion.append(toast);
  while (dom.toastRegion.children.length > 3) dom.toastRegion.firstElementChild.remove();
  window.setTimeout(() => {
    toast.classList.add("is-leaving");
    window.setTimeout(() => toast.remove(), 200);
  }, 4600);
}

function findMovableAncestor(object) {
  let current = object;
  while (current) {
    if (MOVABLE_IDS.includes(current.userData.layoutId)) return current;
    current = current.parent;
  }
  return null;
}

function pickElement(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const targets = MOVABLE_IDS.map((id) => objects.get(id)).filter((object) => object.visible);
  const hits = raycaster.intersectObjects(targets, true);
  const hit = hits.find((entry) => entry.object.isMesh);
  if (!hit) return null;
  return findMovableAncestor(hit.object);
}

function bindViewport() {
  renderer.domElement.addEventListener("pointerdown", (event) => {
    pointerStart = { x: event.clientX, y: event.clientY, button: event.button };
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!pointerStart || pointerStart.button !== 0 || event.button !== 0) return;
    const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    pointerStart = null;
    if (distance > 6) return;
    const picked = pickElement(event);
    if (picked) selectElement(picked.userData.layoutId);
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (event.buttons) return;
    const picked = pickElement(event);
    renderer.domElement.style.cursor = picked ? "pointer" : "grab";
  });
  renderer.domElement.addEventListener("pointerleave", () => {
    renderer.domElement.style.cursor = "grab";
  });
}

function bindUI() {
  dom.elementSelect.addEventListener("change", () => selectElement(dom.elementSelect.value));
  dom.hierarchyTree.addEventListener("click", (event) => {
    const button = event.target.closest("[data-select]");
    if (button) selectElement(button.dataset.select);
  });
  bindTransformField(dom.positionX, "x");
  bindTransformField(dom.positionZ, "z");
  bindTransformField(dom.rotationY, "rotation");
  dom.visibilityToggle.addEventListener("change", () => {
    const object = objects.get(selectedId);
    object.visible = dom.visibilityToggle.checked;
    syncInspector();
  });
  dom.cameraOverview.addEventListener("click", () => setView("overview"));
  dom.cameraPerson.addEventListener("click", () => setView("person"));
  dom.saveForm.addEventListener("submit", saveRevision);
  dom.revisionList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "load") loadRevision(button.dataset.id);
    if (button.dataset.action === "delete") deleteRevision(button.dataset.id);
  });
  dom.resetButton.addEventListener("click", resetLayout);
  dom.exportButton.addEventListener("click", exportLayout);
  dom.importButton.addEventListener("click", () => dom.importFile.click());
  dom.importFile.addEventListener("change", async () => {
    const file = dom.importFile.files?.[0];
    dom.importFile.value = "";
    await importLayout(file);
  });
  bindViewport();
}

function showSceneError(message) {
  dom.sceneLoading.classList.remove("is-hidden");
  dom.sceneLoading.textContent = message;
}

function init() {
  try {
    initThree();
    loadStoredRevisions();
    bindUI();
    selectElement("exhibit");
    setView("overview", false);
    renderRevisions();
    dom.sceneLoading.classList.add("is-hidden");
    if (storageWarning) showToast(storageWarning, "error");
  } catch (error) {
    showSceneError("The 3D gallery could not start. WebGL may be unavailable in this browser.");
    showToast(`Scene initialization failed: ${error.message}`, "error");
  }
}

init();
