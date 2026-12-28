import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const WING_IDS = ['wing-left', 'wing-right'];
const INITIAL_DURATION = 10;
const INITIAL_START_TIME = 0;
const HINGE_Y = 2.25;
const HINGE_X = 1.05;
const FOLD_ANGLE_DEG = 78;
const MAX_KEYFRAME_TIME = 120;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const FIELD_SPECS = [
  { key: 'position.x', id: 'pos-x', label: 'Position X', min: -10, max: 10, group: 'position', axis: 'x' },
  { key: 'position.y', id: 'pos-y', label: 'Position Y', min: -10, max: 10, group: 'position', axis: 'y' },
  { key: 'position.z', id: 'pos-z', label: 'Position Z', min: -10, max: 10, group: 'position', axis: 'z' },
  { key: 'rotation.x', id: 'rot-x', label: 'Rotation X', min: -360, max: 360, group: 'rotation', axis: 'x' },
  { key: 'rotation.y', id: 'rot-y', label: 'Rotation Y', min: -360, max: 360, group: 'rotation', axis: 'y' },
  { key: 'rotation.z', id: 'rot-z', label: 'Rotation Z', min: -360, max: 360, group: 'rotation', axis: 'z' },
  { key: 'scale', id: 'scale', label: 'Uniform Scale', min: 0.1, max: 5, group: 'scale' },
];

const CAMERA_PRESETS = {
  iso: { position: [7.56, 6.225, 9.72], target: [0, 2.85, 0] },
  front: { position: [0, 3.5, 15.8], target: [0, 2.85, 0] },
  top: { position: [0.001, 18.5, 0.001], target: [0, 2.2, 0] },
};

const dom = {
  app: document.getElementById('app'),
  viewport: document.getElementById('viewport'),
  mount: document.getElementById('canvas-mount'),
  selector: document.getElementById('wing-selector'),
  selectControl: document.getElementById('select-control'),
  selectedSideLabel: document.getElementById('selected-side-label'),
  applyButton: document.getElementById('apply-transform-button'),
  timeline: document.getElementById('timeline'),
  currentTime: document.getElementById('current-time'),
  durationDisplay: document.getElementById('duration-display'),
  playbackStateText: document.getElementById('playback-state-text'),
  playPauseButton: document.getElementById('play-pause-button'),
  playLabel: document.getElementById('play-label'),
  playIcon: document.getElementById('play-icon'),
  restartButton: document.getElementById('restart-button'),
  runtimePill: document.getElementById('runtime-pill'),
  runtimeLabel: document.getElementById('runtime-label'),
  poseModeLabel: document.getElementById('pose-mode-label'),
  cursorKeyframeState: document.getElementById('cursor-keyframe-state'),
  keyframeCount: document.getElementById('keyframe-count'),
  keyframeCountUnit: document.getElementById('keyframe-count-unit'),
  keyframeTrack: document.getElementById('keyframe-track'),
  timelineTicks: document.getElementById('timeline-ticks'),
  exportButton: document.getElementById('export-json-button'),
  importButton: document.getElementById('import-json-button'),
  downloadButton: document.getElementById('download-json-button'),
  timelineJson: document.getElementById('timeline-json'),
  fileInput: document.getElementById('import-file-input'),
  filePickerLabel: document.getElementById('file-picker-label'),
  ioStatus: document.getElementById('io-status'),
  resetButton: document.getElementById('reset-scene-button'),
  errorBanner: document.getElementById('error-banner'),
  wingChips: Array.from(document.querySelectorAll('[data-select-wing]')),
  cameraButtons: Array.from(document.querySelectorAll('[data-camera-view]')),
};

const fieldControls = new Map(
  FIELD_SPECS.map((spec) => {
    const input = document.getElementById(spec.id);
    const shell = input.closest('.axis-input-shell, .scale-input-shell');
    return [spec.key, { spec, input, shell }];
  }),
);

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createInitialKeyframes() {
  return {
    'wing-left': [
      {
        time: 0,
        position: { x: -HINGE_X, y: HINGE_Y, z: 0 },
        rotation: { x: 0, y: 0, z: -FOLD_ANGLE_DEG },
        scale: 1,
      },
      {
        time: INITIAL_DURATION,
        position: { x: -HINGE_X, y: HINGE_Y, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
    ],
    'wing-right': [
      {
        time: 0,
        position: { x: HINGE_X, y: HINGE_Y, z: 0 },
        rotation: { x: 0, y: 0, z: FOLD_ANGLE_DEG },
        scale: 1,
      },
      {
        time: INITIAL_DURATION,
        position: { x: HINGE_X, y: HINGE_Y, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      },
    ],
  };
}

const state = {
  currentTime: INITIAL_START_TIME,
  startTime: INITIAL_START_TIME,
  duration: INITIAL_DURATION,
  selectedWing: 'wing-left',
  playing: false,
  playbackAnchorMs: 0,
  playbackAnchorTime: 0,
  keyframes: createInitialKeyframes(),
};

function formatNumber(value) {
  if (!Number.isFinite(value)) return String(value);
  const clean = Math.abs(value) < 1e-9 ? 0 : value;
  return String(Number(clean.toFixed(4)));
}

function formatPrecise(value) {
  if (!Number.isFinite(value)) return String(value);
  const clean = Math.abs(value) < 1e-10 ? 0 : value;
  return String(Number(clean.toFixed(6)));
}

function lerp(a, b, alpha) {
  return a + (b - a) * alpha;
}

function clonePoseFromKeyframe(keyframe) {
  return {
    position: { ...keyframe.position },
    rotation: { ...keyframe.rotation },
    scale: keyframe.scale,
  };
}

function interpolatePose(a, b, alpha) {
  return {
    position: {
      x: lerp(a.position.x, b.position.x, alpha),
      y: lerp(a.position.y, b.position.y, alpha),
      z: lerp(a.position.z, b.position.z, alpha),
    },
    rotation: {
      x: lerp(a.rotation.x, b.rotation.x, alpha),
      y: lerp(a.rotation.y, b.rotation.y, alpha),
      z: lerp(a.rotation.z, b.rotation.z, alpha),
    },
    scale: lerp(a.scale, b.scale, alpha),
  };
}

function sampleTrack(track, time) {
  if (!Array.isArray(track) || track.length === 0) {
    return { position: { x: 0, y: HINGE_Y, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 1 };
  }
  if (time <= track[0].time) return clonePoseFromKeyframe(track[0]);
  const last = track[track.length - 1];
  if (time >= last.time) return clonePoseFromKeyframe(last);

  for (let index = 0; index < track.length; index += 1) {
    const current = track[index];
    if (Math.abs(time - current.time) < 1e-9) return clonePoseFromKeyframe(current);
    const next = track[index + 1];
    if (next && time > current.time && time < next.time) {
      const span = next.time - current.time;
      const alpha = span > 0 ? (time - current.time) / span : 0;
      return interpolatePose(current, next, alpha);
    }
  }
  return clonePoseFromKeyframe(last);
}

function showError(message) {
  dom.errorBanner.textContent = message;
  dom.errorBanner.hidden = false;
}

function clearError() {
  dom.errorBanner.hidden = true;
  dom.errorBanner.textContent = '';
}

function setIoStatus(message, isSuccess = false) {
  dom.ioStatus.textContent = message;
  dom.ioStatus.classList.toggle('is-success', isSuccess);
  dom.ioStatus.title = message;
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setClearColor(0x070b13, 1);
renderer.domElement.setAttribute(
  'aria-label',
  '3D satellite assembly with editable solar wings wing-left and wing-right. Drag to orbit.',
);
renderer.domElement.tabIndex = 0;
dom.mount.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.name = 'array-deployment-scene';
scene.background = new THREE.Color(0x070b13);
scene.fog = new THREE.Fog(0x070b13, 28, 68);

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const roomEnvironment = new RoomEnvironment(renderer);
const environmentTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
scene.environment = environmentTarget.texture;
roomEnvironment.traverse((object) => {
  if (!object.isMesh) return;
  object.geometry.dispose();
  if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
  else object.material.dispose();
});
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 140);
camera.position.set(...CAMERA_PRESETS.iso.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(...CAMERA_PRESETS.iso.target);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 5.5;
controls.maxDistance = 36;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

const hemiLight = new THREE.HemisphereLight(0xb7d5ff, 0x1b2538, 1.75);
scene.add(hemiLight);

const ambientLight = new THREE.AmbientLight(0x8fb0da, 0.32);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xfff0d8, 3.5);
keyLight.position.set(8, 14, 10);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -11;
keyLight.shadow.camera.right = 11;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -6;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 42;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x60a5fa, 1.45);
fillLight.position.set(-10, 7, 8);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x2dd4bf, 1.85);
rimLight.position.set(-7, 9, -11);
scene.add(rimLight);

const sharedGeometry = {
  unitBox: new THREE.BoxGeometry(1, 1, 1),
};

function makeStandardMaterial(options) {
  return new THREE.MeshStandardMaterial(options);
}

function addBox(parent, size, position, material, options = {}) {
  const mesh = new THREE.Mesh(sharedGeometry.unitBox, material);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  if (options.name) mesh.name = options.name;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, radiusTop, radiusBottom, height, segments, position, material, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addStrutBetween(parent, start, end, radius, material) {
  const startVec = new THREE.Vector3(...start);
  const endVec = new THREE.Vector3(...end);
  const direction = new THREE.Vector3().subVectors(endVec, startVec);
  const length = direction.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
  mesh.position.copy(startVec).add(endVec).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function batchUnitBoxes(root) {
  const groups = new Map();
  root.children.forEach((child) => {
    if (!child.isMesh || child.isInstancedMesh || child.geometry !== sharedGeometry.unitBox) return;
    const key = `${child.material.uuid}:${child.castShadow}:${child.receiveShadow}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(child);
  });

  groups.forEach((meshes) => {
    if (meshes.length < 2) return;
    const first = meshes[0];
    const batch = new THREE.InstancedMesh(sharedGeometry.unitBox, first.material, meshes.length);
    batch.name = `${root.name || 'assembly'}-box-batch`;
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    meshes.forEach((mesh, index) => {
      mesh.updateMatrix();
      batch.setMatrixAt(index, mesh.matrix);
      root.remove(mesh);
    });
    batch.instanceMatrix.needsUpdate = true;
    root.add(batch);
  });
}

function buildGround() {
  const groundGroup = new THREE.Group();
  groundGroup.name = 'ground-system';

  const groundMaterial = new THREE.MeshLambertMaterial({ color: 0x0d1624 });
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), groundMaterial);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.y = 0;
  groundPlane.receiveShadow = true;
  groundPlane.name = 'ground-plane';
  groundGroup.add(groundPlane);

  const grid = new THREE.GridHelper(50, 50, 0x284765, 0x16263b);
  grid.position.y = 0.008;
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  groundGroup.add(grid);

  const padMaterial = makeStandardMaterial({ color: 0x18253a, roughness: 0.66, metalness: 0.45 });
  const pad = addCylinder(groundGroup, 2.35, 2.52, 0.12, 64, [0, 0.06, 0], padMaterial);
  pad.name = 'landing-pad';

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
  });
  const subtleRingMaterial = new THREE.MeshBasicMaterial({
    color: 0x275078,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });

  [
    [2.18, 2.21, ringMaterial],
    [3.5, 3.52, subtleRingMaterial],
    [5.4, 5.43, subtleRingMaterial],
    [7.8, 7.83, subtleRingMaterial],
  ].forEach(([inner, outer, material]) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = inner < 3 ? 0.125 : 0.014;
    groundGroup.add(ring);
  });

  const tickMaterial = makeStandardMaterial({
    color: 0x3f6488,
    emissive: 0x0d2c47,
    emissiveIntensity: 0.4,
    roughness: 0.5,
    metalness: 0.5,
  });
  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * Math.PI * 2;
    const radius = 1.98;
    addBox(
      groundGroup,
      [0.04, 0.015, index % 3 === 0 ? 0.28 : 0.16],
      [Math.sin(angle) * radius, 0.128, Math.cos(angle) * radius],
      tickMaterial,
      { rotation: [0, angle, 0], castShadow: false },
    );
  }

  const beaconBaseMaterial = makeStandardMaterial({ color: 0x26364d, metalness: 0.65, roughness: 0.4 });
  const beaconGlowMaterial = makeStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  [
    [-5.8, -4.2],
    [5.8, -4.2],
    [-5.8, 4.2],
    [5.8, 4.2],
  ].forEach(([x, z]) => {
    addCylinder(groundGroup, 0.13, 0.18, 0.42, 16, [x, 0.21, z], beaconBaseMaterial);
    addCylinder(groundGroup, 0.09, 0.09, 0.08, 16, [x, 0.45, z], beaconGlowMaterial);
  });

  batchUnitBoxes(groundGroup);
  scene.add(groundGroup);
}

function buildPedestal() {
  const pedestal = new THREE.Group();
  pedestal.name = 'pedestal';

  const bodyMaterial = makeStandardMaterial({ color: 0x3b4b63, roughness: 0.38, metalness: 0.76 });
  const darkMetal = makeStandardMaterial({ color: 0x1f2b3d, roughness: 0.42, metalness: 0.82 });
  const trimMetal = makeStandardMaterial({ color: 0x7587a3, roughness: 0.28, metalness: 0.88 });
  const goldMaterial = makeStandardMaterial({ color: 0xdca648, roughness: 0.32, metalness: 0.8 });
  const glowMaterial = makeStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.1,
    roughness: 0.25,
  });

  const base = addCylinder(pedestal, 1.26, 1.4, 0.2, 64, [0, 0.22, 0], darkMetal);
  base.name = 'pedestal-base';
  const cylinder = addCylinder(pedestal, 0.86, 0.98, 1.05, 64, [0, 0.845, 0], bodyMaterial);
  cylinder.name = 'pedestal-cylinder';
  addCylinder(pedestal, 1.0, 1.0, 0.13, 64, [0, 1.43, 0], trimMetal);
  addCylinder(pedestal, 0.46, 0.56, 0.13, 40, [0, 1.56, 0], darkMetal);

  [0.34, 1.34].forEach((y, index) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(index === 0 ? 1.03 : 0.94, 0.022, 10, 64),
      index === 0 ? goldMaterial : glowMaterial,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    pedestal.add(ring);
  });

  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2;
    addBox(
      pedestal,
      [0.075, 0.82, 0.11],
      [Math.cos(angle) * 0.93, 0.85, Math.sin(angle) * 0.93],
      darkMetal,
      { rotation: [0, Math.PI / 2 - angle, 0] },
    );
  }

  for (let index = 0; index < 5; index += 1) {
    const angle = -0.62 + index * 0.31;
    addBox(
      pedestal,
      [0.06, 0.12, 0.025],
      [Math.sin(angle) * 0.96, 0.86, Math.cos(angle) * 0.96],
      glowMaterial,
      { rotation: [0, angle, 0], castShadow: false },
    );
  }

  batchUnitBoxes(pedestal);
  scene.add(pedestal);
  return pedestal;
}

function buildBus() {
  const bus = new THREE.Group();
  bus.name = 'satellite-bus';
  bus.position.set(0, HINGE_Y, 0);

  const chassisMaterial = makeStandardMaterial({ color: 0x273549, roughness: 0.4, metalness: 0.72 });
  const railMaterial = makeStandardMaterial({ color: 0x7c8ea8, roughness: 0.28, metalness: 0.88 });
  const darkMetal = makeStandardMaterial({ color: 0x151f2e, roughness: 0.45, metalness: 0.78 });
  const goldMaterials = [
    makeStandardMaterial({ color: 0xdca43f, roughness: 0.32, metalness: 0.8 }),
    makeStandardMaterial({ color: 0xf0c15a, roughness: 0.28, metalness: 0.82 }),
    makeStandardMaterial({ color: 0xc2882d, roughness: 0.36, metalness: 0.78 }),
  ];
  const lensMaterial = makeStandardMaterial({
    color: 0x0b2442,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.55,
    roughness: 0.12,
    metalness: 0.9,
  });

  const core = addBox(bus, [1.5, 1.3, 1.3], [0, 0, 0], chassisMaterial);
  core.name = 'bus-core';

  [-1, 1].forEach((zSign) => {
    for (let col = 0; col < 3; col += 1) {
      for (let row = 0; row < 3; row += 1) {
        if (zSign === 1 && col === 1 && row === 1) continue;
        const material = goldMaterials[(col + row + (zSign > 0 ? 1 : 0)) % goldMaterials.length];
        addBox(
          bus,
          [0.43, 0.36, 0.025],
          [(col - 1) * 0.475, (row - 1) * 0.405, zSign * 0.66],
          material,
        );
      }
    }
  });

  [-1, 1].forEach((xSign) => {
    for (let col = 0; col < 3; col += 1) {
      for (let row = 0; row < 3; row += 1) {
        const material = goldMaterials[(col * 2 + row + (xSign > 0 ? 1 : 2)) % goldMaterials.length];
        addBox(
          bus,
          [0.025, 0.35, 0.36],
          [xSign * 0.76, (row - 1) * 0.405, (col - 1) * 0.42],
          material,
        );
      }
    }
  });

  addBox(bus, [1.54, 0.06, 1.34], [0, 0.67, 0], goldMaterials[1]);

  [-1, 1].forEach((xSign) => {
    [-1, 1].forEach((zSign) => {
      addBox(bus, [0.065, 1.34, 0.065], [xSign * 0.755, 0, zSign * 0.655], railMaterial);
      addBox(bus, [1.56, 0.06, 0.06], [0, xSign * 0.655, zSign * 0.655], railMaterial);
      addBox(bus, [0.06, 0.06, 1.36], [xSign * 0.755, zSign * 0.655, 0], railMaterial);
    });
  });

  addBox(bus, [0.56, 0.52, 0.07], [0, 0, 0.69], darkMetal);
  addCylinder(bus, 0.18, 0.2, 0.15, 32, [0, 0, 0.77], lensMaterial, [Math.PI / 2, 0, 0]);
  const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.018, 10, 48), goldMaterials[1]);
  lensRing.position.set(0, 0, 0.85);
  bus.add(lensRing);

  [-0.2, 0.2].forEach((x) => {
    addBox(bus, [0.08, 0.035, 0.025], [x, -0.2, 0.732], lensMaterial, { castShadow: false });
  });

  [-1, 1].forEach((side) => {
    addBox(bus, [0.34, 0.22, 0.32], [side * 0.86, 0, 0], darkMetal);
    [-0.31, 0.31].forEach((z) => {
      addBox(bus, [0.22, 0.38, 0.055], [side * 0.96, 0, z], railMaterial);
    });
    addCylinder(bus, 0.17, 0.17, 0.07, 28, [side * 1.04, 0, 0.35], goldMaterials[0], [Math.PI / 2, 0, 0]);
    addCylinder(bus, 0.17, 0.17, 0.07, 28, [side * 1.04, 0, -0.35], goldMaterials[0], [Math.PI / 2, 0, 0]);
  });

  [-0.46, 0.46].forEach((x) => {
    [-0.42, 0.42].forEach((z) => {
      addCylinder(bus, 0.07, 0.17, 0.26, 24, [x, -0.78, z], darkMetal);
      addCylinder(bus, 0.06, 0.06, 0.03, 20, [x, -0.92, z], lensMaterial);
    });
  });

  addCylinder(bus, 0.055, 0.07, 0.48, 20, [0, 0.94, -0.12], railMaterial);
  const dishGroup = new THREE.Group();
  dishGroup.position.set(0, 1.17, -0.12);
  dishGroup.rotation.x = 0.48;
  bus.add(dishGroup);

  const dishRadius = 0.46;
  const dishMaterial = makeStandardMaterial({
    color: 0xf0cb78,
    roughness: 0.3,
    metalness: 0.76,
    side: THREE.DoubleSide,
  });
  const dishGeometry = new THREE.SphereGeometry(dishRadius, 36, 12, 0, Math.PI * 2, 0, Math.PI * 0.38);
  const dishMesh = new THREE.Mesh(dishGeometry, dishMaterial);
  dishMesh.rotation.x = Math.PI;
  dishMesh.position.y = dishRadius;
  dishMesh.castShadow = true;
  dishMesh.receiveShadow = true;
  dishGroup.add(dishMesh);

  const rimRadius = dishRadius * Math.sin(Math.PI * 0.38);
  const rimHeight = dishRadius - dishRadius * Math.cos(Math.PI * 0.38);
  const feedY = 0.56;
  addCylinder(dishGroup, 0.04, 0.055, 0.14, 16, [0, feedY, 0], railMaterial);
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2;
    addStrutBetween(
      dishGroup,
      [Math.cos(angle) * rimRadius, rimHeight, Math.sin(angle) * rimRadius],
      [0, feedY - 0.04, 0],
      0.011,
      railMaterial,
    );
  }

  addCylinder(bus, 0.025, 0.025, 0.7, 12, [0.52, 1.02, 0.38], railMaterial);
  addCylinder(bus, 0.055, 0.055, 0.06, 16, [0.52, 1.38, 0.38], lensMaterial);

  batchUnitBoxes(bus);
  scene.add(bus);
  return bus;
}

function createWingMaterials(wingId) {
  const isLeft = wingId === 'wing-left';
  const cellColor = isLeft ? 0x2b6ef2 : 0x14b8a6;
  const cellEmissive = isLeft ? 0x0a2a78 : 0x05443d;
  const accentColor = isLeft ? 0x5b92ff : 0x2dd4bf;
  const frameColor = isLeft ? 0x91b4f5 : 0x8ad8cd;

  return {
    cell: makeStandardMaterial({
      color: cellColor,
      emissive: cellEmissive,
      emissiveIntensity: 0.28,
      metalness: 0.56,
      roughness: 0.25,
      envMapIntensity: 0.85,
    }),
    substrate: makeStandardMaterial({ color: isLeft ? 0x162742 : 0x123335, roughness: 0.5, metalness: 0.58 }),
    frame: makeStandardMaterial({ color: frameColor, roughness: 0.28, metalness: 0.82 }),
    accent: makeStandardMaterial({
      color: accentColor,
      emissive: cellEmissive,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.72,
    }),
    darkMetal: makeStandardMaterial({ color: 0x202d40, roughness: 0.38, metalness: 0.82 }),
    gold: makeStandardMaterial({ color: 0xe0ac4b, roughness: 0.3, metalness: 0.82 }),
  };
}

function createWing(wingId) {
  const isLeft = wingId === 'wing-left';
  const side = isLeft ? -1 : 1;
  const materials = createWingMaterials(wingId);
  const group = new THREE.Group();
  group.name = wingId;
  group.userData.wingId = wingId;
  group.userData.role = isLeft ? 'port-solar-array' : 'starboard-solar-array';

  const segmentLength = 1.04;
  const segmentGap = 0.08;
  const chord = 1.78;
  const startOffset = 0.46;

  addCylinder(group, 0.15, 0.15, 0.7, 32, [0, 0, 0], materials.darkMetal, [Math.PI / 2, 0, 0]);
  [-0.37, 0.37].forEach((z) => {
    addCylinder(group, 0.175, 0.175, 0.065, 28, [0, 0, z], materials.gold, [Math.PI / 2, 0, 0]);
    const accentRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 8, 36), materials.accent);
    accentRing.position.set(0, 0, z + Math.sign(z) * 0.036);
    group.add(accentRing);
  });

  addBox(group, [0.52, 0.1, 0.24], [side * 0.25, 0, 0], materials.darkMetal);
  addBox(group, [0.14, 0.11, 1.16], [side * 0.42, 0, 0], materials.gold);

  const cellCols = 4;
  const cellRows = 8;
  const margin = 0.065;
  const gapX = 0.015;
  const gapZ = 0.017;
  const cellWidth = (segmentLength - margin * 2 - gapX * (cellCols - 1)) / cellCols;
  const cellDepth = (chord - margin * 2 - gapZ * (cellRows - 1)) / cellRows;
  const cellGeometry = new THREE.BoxGeometry(cellWidth, 0.068, cellDepth);
  const totalCells = cellCols * cellRows * 3;
  const cellInstances = new THREE.InstancedMesh(cellGeometry, materials.cell, totalCells);
  cellInstances.castShadow = true;
  cellInstances.receiveShadow = true;
  cellInstances.name = `${wingId}-solar-cells`;

  const matrixHelper = new THREE.Object3D();
  const instanceTint = new THREE.Color();
  let instanceIndex = 0;

  for (let segment = 0; segment < 3; segment += 1) {
    const distance = startOffset + segmentLength / 2 + segment * (segmentLength + segmentGap);
    const centerX = side * distance;

    addBox(group, [segmentLength, 0.052, chord], [centerX, 0, 0], materials.substrate);
    [-1, 1].forEach((zSign) => {
      addBox(
        group,
        [segmentLength + 0.025, 0.084, 0.044],
        [centerX, 0, zSign * (chord / 2 - 0.022)],
        materials.frame,
      );
    });
    [-1, 1].forEach((xSign) => {
      addBox(
        group,
        [0.044, 0.084, chord],
        [centerX + xSign * (segmentLength / 2 - 0.022), 0, 0],
        materials.frame,
      );
    });

    addBox(group, [segmentLength - 0.12, 0.012, 0.018], [centerX, 0.042, 0], materials.accent, {
      castShadow: false,
    });

    for (let col = 0; col < cellCols; col += 1) {
      const localX =
        distance - segmentLength / 2 + margin + cellWidth / 2 + col * (cellWidth + gapX);
      for (let row = 0; row < cellRows; row += 1) {
        const localZ =
          -chord / 2 + margin + cellDepth / 2 + row * (cellDepth + gapZ);
        matrixHelper.position.set(side * localX, 0, localZ);
        matrixHelper.updateMatrix();
        cellInstances.setMatrixAt(instanceIndex, matrixHelper.matrix);
        const shade = (col + row + segment) % 3 === 0 ? 0.78 : (col + row) % 2 === 0 ? 1 : 0.9;
        instanceTint.setRGB(shade, shade, shade);
        cellInstances.setColorAt(instanceIndex, instanceTint);
        instanceIndex += 1;
      }
    }
  }

  cellInstances.instanceMatrix.needsUpdate = true;
  if (cellInstances.instanceColor) cellInstances.instanceColor.needsUpdate = true;
  group.add(cellInstances);

  for (let joint = 0; joint < 2; joint += 1) {
    const distance = startOffset + (joint + 1) * segmentLength + (joint + 0.5) * segmentGap;
    [-0.56, 0, 0.56].forEach((z) => {
      addCylinder(
        group,
        0.052,
        0.052,
        0.3,
        16,
        [side * distance, 0, z],
        materials.gold,
        [Math.PI / 2, 0, 0],
      );
    });
  }

  const tipDistance = startOffset + 3 * segmentLength + 2 * segmentGap + 0.07;
  addBox(group, [0.14, 0.09, chord * 0.86], [side * tipDistance, 0, 0], materials.accent);

  const haloMaterial = new THREE.MeshBasicMaterial({
    color: isLeft ? 0x8bb6ff : 0x67f5df,
    transparent: true,
    opacity: 0.95,
    depthTest: true,
  });
  const selectionHalo = new THREE.Group();
  selectionHalo.name = `${wingId}-selection-halo`;
  [-0.43, 0.43].forEach((z) => {
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.016, 10, 48), haloMaterial);
    haloRing.position.z = z;
    selectionHalo.add(haloRing);
  });
  batchUnitBoxes(group);
  group.add(selectionHalo);

  scene.add(group);
  return { group, materials, selectionHalo };
}

buildGround();
const pedestalGroup = buildPedestal();
const busGroup = buildBus();
const leftWingBuild = createWing('wing-left');
const rightWingBuild = createWing('wing-right');

const wingBuilds = {
  'wing-left': leftWingBuild,
  'wing-right': rightWingBuild,
};
const wingObjects = {
  'wing-left': leftWingBuild.group,
  'wing-right': rightWingBuild.group,
};

function applyPoseToWing(wingId, pose) {
  const object = wingObjects[wingId];
  object.position.set(pose.position.x, pose.position.y, pose.position.z);
  object.rotation.set(
    pose.rotation.x * DEG_TO_RAD,
    pose.rotation.y * DEG_TO_RAD,
    pose.rotation.z * DEG_TO_RAD,
    'XYZ',
  );
  object.scale.setScalar(pose.scale);
  object.updateMatrix();
}

function readPoseFromWing(wingId) {
  const object = wingObjects[wingId];
  return {
    position: { x: object.position.x, y: object.position.y, z: object.position.z },
    rotation: { x: object.rotation.x * RAD_TO_DEG, y: object.rotation.y * RAD_TO_DEG, z: object.rotation.z * RAD_TO_DEG },
    scale: object.scale.x,
  };
}

function clearInvalidFields() {
  fieldControls.forEach(({ input, shell }) => {
    input.removeAttribute('aria-invalid');
    if (shell) shell.classList.remove('is-invalid');
  });
}

function syncFieldsFromPose(pose) {
  FIELD_SPECS.forEach((spec) => {
    const { input } = fieldControls.get(spec.key);
    let value;
    if (spec.group === 'scale') value = pose.scale;
    else value = pose[spec.group][spec.axis];
    input.value = formatNumber(value);
  });
  clearInvalidFields();
}

function updatePoseModeLabel() {
  const leftAngle = Math.abs(readPoseFromWing('wing-left').rotation.z);
  const rightAngle = Math.abs(readPoseFromWing('wing-right').rotation.z);
  const average = (leftAngle + rightAngle) / 2;
  if (average > 68) dom.poseModeLabel.textContent = 'STOWED';
  else if (average < 8) dom.poseModeLabel.textContent = 'DEPLOYED';
  else dom.poseModeLabel.textContent = `DEPLOYING ${Math.round(100 - (average / FOLD_ANGLE_DEG) * 100)}%`;
}

function updateSelectionVisuals() {
  const isLeft = state.selectedWing === 'wing-left';
  dom.selector.value = state.selectedWing;
  dom.selectControl.dataset.wing = state.selectedWing;
  dom.selectedSideLabel.textContent = isLeft ? 'PORT · BLUE ARRAY' : 'STARBOARD · TEAL ARRAY';
  dom.selectedSideLabel.style.color = isLeft ? 'var(--left)' : 'var(--right)';

  dom.wingChips.forEach((chip) => {
    const active = chip.dataset.selectWing === state.selectedWing;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  });

  WING_IDS.forEach((wingId) => {
    wingBuilds[wingId].selectionHalo.visible = wingId === state.selectedWing;
  });
}

function updateCursorKeyframeHint() {
  const track = state.keyframes[state.selectedWing] || [];
  const match = track.find((keyframe) => Math.abs(keyframe.time - state.currentTime) < 1e-6);
  if (match) {
    dom.cursorKeyframeState.textContent = 'Keyframe at cursor · Apply replaces';
  } else {
    dom.cursorKeyframeState.textContent = 'Interpolated pose · Apply adds a keyframe';
  }
}

function updateTimeUI() {
  dom.currentTime.textContent = `${state.currentTime.toFixed(2)} s`;
  dom.currentTime.dataset.value = formatPrecise(state.currentTime);
  dom.durationDisplay.textContent = `${state.duration.toFixed(2)} s`;
  dom.timeline.max = String(state.duration);
  dom.timeline.value = String(state.currentTime);
  const percent = state.duration > 0 ? (state.currentTime / state.duration) * 100 : 0;
  dom.timeline.style.setProperty('--progress', `${Math.min(100, Math.max(0, percent))}%`);
  updateCursorKeyframeHint();
  dom.app.dataset.currentTime = formatPrecise(state.currentTime);
}

function evaluateTimeline(time, options = {}) {
  const clamped = Math.min(state.duration, Math.max(state.startTime, Number(time) || 0));
  state.currentTime = clamped;
  let activeSelectedPose = null;

  WING_IDS.forEach((wingId) => {
    const pose = sampleTrack(state.keyframes[wingId], clamped);
    applyPoseToWing(wingId, pose);
    if (wingId === state.selectedWing) activeSelectedPose = pose;
  });

  if (activeSelectedPose && options.syncFields !== false) syncFieldsFromPose(activeSelectedPose);
  updateTimeUI();
  updatePoseModeLabel();
}

function renderTimelineTicks() {
  dom.timelineTicks.replaceChildren();
  for (let index = 0; index <= 4; index += 1) {
    const span = document.createElement('span');
    const value = (state.duration * index) / 4;
    span.textContent = `${value.toFixed(1)}s`;
    dom.timelineTicks.appendChild(span);
  }
}

function renderKeyframeMarkers() {
  dom.keyframeTrack.replaceChildren();
  let total = 0;

  WING_IDS.forEach((wingId) => {
    const track = state.keyframes[wingId] || [];
    total += track.length;
    const lane = document.createElement('div');
    lane.className = `key-lane ${wingId === 'wing-left' ? 'key-lane-left' : 'key-lane-right'}`;
    lane.setAttribute('role', 'group');
    lane.setAttribute('aria-label', `${wingId} keyframe markers`);

    track.forEach((keyframe) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'key-marker';
      const leftPercent = (keyframe.time / state.duration) * 100;
      button.style.left = `${Math.min(100, Math.max(0, leftPercent))}%`;
      button.dataset.wing = wingId;
      button.dataset.time = String(keyframe.time);
      const label = `${wingId} keyframe at ${keyframe.time.toFixed(2)} seconds`;
      button.setAttribute('aria-label', label);
      button.title = label;
      button.addEventListener('click', () => {
        pausePlayback();
        clearError();
        evaluateTimeline(keyframe.time);
      });
      lane.appendChild(button);
    });

    dom.keyframeTrack.appendChild(lane);
  });

  dom.keyframeCount.textContent = String(total);
  dom.keyframeCountUnit.textContent = total === 1 ? 'key' : 'keys';
  dom.app.dataset.keyframeCount = String(total);
}

function setPlaying(playing) {
  state.playing = Boolean(playing);
  state.playbackAnchorMs = performance.now();
  state.playbackAnchorTime = state.currentTime;
  dom.playLabel.textContent = state.playing ? 'Pause' : 'Play';
  dom.playPauseButton.title = state.playing ? 'Pause deployment (Space)' : 'Play deployment (Space)';
  dom.playIcon.innerHTML = state.playing
    ? '<svg viewBox="0 0 20 20" focusable="false"><path d="M5.8 4.5h3v11h-3zM11.2 4.5h3v11h-3z" class="icon-fill" /></svg>'
    : '<svg viewBox="0 0 20 20" focusable="false"><path d="M6.5 4.5 15 10l-8.5 5.5z" class="icon-fill" /></svg>';
  dom.runtimePill.dataset.state = state.playing ? 'playing' : 'paused';
  dom.runtimeLabel.textContent = state.playing ? 'Playing deployment' : 'Ready · Paused';
  dom.playbackStateText.textContent = state.playing ? 'PLAYING' : 'PAUSED';
  dom.app.dataset.playing = String(state.playing);
}

function pausePlayback() {
  if (state.playing) setPlaying(false);
}

function togglePlayback() {
  clearError();
  if (state.playing) {
    pausePlayback();
    return;
  }
  if (state.currentTime >= state.duration - 1e-6) {
    evaluateTimeline(state.startTime);
  }
  setPlaying(true);
}

function restartTimeline() {
  pausePlayback();
  clearError();
  evaluateTimeline(state.startTime);
  setIoStatus(`Restarted at ${state.startTime.toFixed(2)} s · keyframes preserved`, true);
  dom.app.dispatchEvent(new CustomEvent('timelinerestart', { detail: { time: state.currentTime } }));
}

function selectWing(wingId, options = {}) {
  if (!WING_IDS.includes(wingId)) return;
  state.selectedWing = wingId;
  updateSelectionVisuals();
  syncFieldsFromPose(readPoseFromWing(wingId));
  updateCursorKeyframeHint();
  dom.app.dataset.selectedWing = wingId;
  if (options.clearFeedback !== false) {
    clearError();
    setIoStatus(`Selected ${wingId} · fields show current pose`, false);
  }
}

const NUMERIC_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function validateTransformFields() {
  const pose = {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: 1,
  };
  const errors = [];
  let firstInvalidInput = null;

  FIELD_SPECS.forEach((spec) => {
    const { input, shell } = fieldControls.get(spec.key);
    const raw = input.value;
    const trimmed = raw.trim();
    let message = '';
    let parsed = NaN;

    if (!trimmed) {
      message = `${spec.label} is incomplete (empty field).`;
    } else if (!NUMERIC_PATTERN.test(trimmed)) {
      const shortValue = trimmed.length > 18 ? `${trimmed.slice(0, 18)}…` : trimmed;
      message = `${spec.label} must be numeric, not "${shortValue}".`;
    } else {
      parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        message = `${spec.label} must be a finite number.`;
      } else if (parsed < spec.min || parsed > spec.max) {
        message = `${spec.label} is out of range (${formatNumber(parsed)}; allowed ${spec.min} to ${spec.max}).`;
      }
    }

    const invalid = Boolean(message);
    input.setAttribute('aria-invalid', String(invalid));
    if (shell) shell.classList.toggle('is-invalid', invalid);
    if (invalid) {
      errors.push(message);
      if (!firstInvalidInput) firstInvalidInput = input;
    } else if (spec.group === 'scale') {
      pose.scale = parsed;
    } else {
      pose[spec.group][spec.axis] = parsed;
    }
  });

  return { valid: errors.length === 0, pose, errors, firstInvalidInput };
}

function applyTransform() {
  const validation = validateTransformFields();
  if (!validation.valid) {
    const summary = validation.errors.slice(0, 3).join(' ');
    const extra = validation.errors.length > 3 ? ` (+${validation.errors.length - 3} more field errors)` : '';
    showError(
      `Transform rejected: ${summary}${extra} The wing pose and keyframes were left unchanged.`,
    );
    setIoStatus('Transform rejected · nothing applied', false);
    return false;
  }

  clearError();
  const { pose } = validation;
  const wingId = state.selectedWing;
  applyPoseToWing(wingId, pose);

  const keyframe = {
    time: state.currentTime,
    position: { ...pose.position },
    rotation: { ...pose.rotation },
    scale: pose.scale,
  };
  const track = state.keyframes[wingId].filter((entry) => Math.abs(entry.time - state.currentTime) >= 1e-6);
  track.push(keyframe);
  track.sort((a, b) => a.time - b.time);
  state.keyframes[wingId] = track;

  syncFieldsFromPose(pose);
  renderKeyframeMarkers();
  updateTimeUI();
  updatePoseModeLabel();

  const replacedCount = state.keyframes[wingId].length;
  setIoStatus(`Saved ${wingId} key at ${state.currentTime.toFixed(2)} s (${replacedCount} on wing)`, true);
  dom.app.dispatchEvent(
    new CustomEvent('transformapplied', { detail: { wing: wingId, time: state.currentTime, keyframe: deepClone(keyframe) } }),
  );
  return true;
}

function serializeKeyframe(keyframe) {
  return {
    time: keyframe.time,
    position: { x: keyframe.position.x, y: keyframe.position.y, z: keyframe.position.z },
    rotation: { x: keyframe.rotation.x, y: keyframe.rotation.y, z: keyframe.rotation.z },
    scale: keyframe.scale,
  };
}

function buildExportPayload() {
  return {
    format: 'array-deployment-choreographer',
    version: 1,
    startTime: state.startTime,
    duration: state.duration,
    currentTime: state.currentTime,
    rotationUnit: 'degrees',
    keyframes: {
      'wing-left': state.keyframes['wing-left'].map(serializeKeyframe),
      'wing-right': state.keyframes['wing-right'].map(serializeKeyframe),
    },
  };
}

function serializeTimeline() {
  return JSON.stringify(buildExportPayload(), null, 2);
}

function downloadText(text, filename) {
  try {
    if (typeof Blob === 'undefined' || !URL.createObjectURL) return false;
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

function exportJson({ download = true } = {}) {
  const text = serializeTimeline();
  dom.timelineJson.value = text;
  const total = state.keyframes['wing-left'].length + state.keyframes['wing-right'].length;
  if (download) downloadText(text, 'array-deployment-timeline.json');
  clearError();
  setIoStatus(`Exported ${total} keyframes as JSON`, true);
  dom.app.dispatchEvent(new CustomEvent('jsonexport', { detail: { json: text, downloaded: download } }));
  return text;
}

function normalizeWingKey(key) {
  if (key === 'wing-left' || key === 'left' || key === 'port') return 'wing-left';
  if (key === 'wing-right' || key === 'right' || key === 'starboard') return 'wing-right';
  return null;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function readVector3(value, label, min, max) {
  let parts;
  if (Array.isArray(value) && value.length === 3) {
    parts = { x: value[0], y: value[1], z: value[2] };
  } else if (isPlainObject(value)) {
    parts = { x: value.x, y: value.y, z: value.z };
  } else {
    throw new Error(`${label} must provide x, y, and z components.`);
  }

  const result = {};
  ['x', 'y', 'z'].forEach((axis) => {
    const number = readFiniteNumber(parts[axis], `${label}.${axis}`);
    if (number < min || number > max) {
      throw new Error(`${label}.${axis} (${number}) is out of range (${min} to ${max}).`);
    }
    result[axis] = number;
  });
  return result;
}

function readScale(value) {
  let number = value;
  if (isPlainObject(value)) {
    if (typeof value.value === 'number') number = value.value;
    else if (typeof value.uniform === 'number') number = value.uniform;
    else if (value.x !== undefined && value.y !== undefined && value.z !== undefined) {
      const x = readFiniteNumber(value.x, 'scale.x');
      const y = readFiniteNumber(value.y, 'scale.y');
      const z = readFiniteNumber(value.z, 'scale.z');
      if (Math.abs(x - y) > 1e-5 || Math.abs(x - z) > 1e-5) {
        throw new Error('Scale must be uniform (equal x, y, and z).');
      }
      number = x;
    } else {
      throw new Error('Scale must be a number or a uniform {x, y, z} value.');
    }
  }
  number = readFiniteNumber(number, 'scale');
  if (number < 0.1 || number > 5) {
    throw new Error(`Uniform scale (${number}) is out of range (0.1 to 5).`);
  }
  return number;
}

function parseTracksFromPayload(payload) {
  const tracks = {};
  const addTrack = (wingKey, rawTrack) => {
    const wingId = normalizeWingKey(wingKey);
    if (!wingId) throw new Error(`Unknown wing identifier "${wingKey}". Expected wing-left or wing-right.`);
    if (tracks[wingId]) throw new Error(`Duplicate keyframe track for ${wingId}.`);
    tracks[wingId] = rawTrack;
  };

  if (Array.isArray(payload)) {
    payload.forEach((entry) => {
      if (!isPlainObject(entry)) throw new Error('Keyframe list entries must be objects.');
      const wingId = normalizeWingKey(entry.wing || entry.wingId || entry.target);
      if (!wingId) throw new Error('Each keyframe in an array payload needs wing: "wing-left" or "wing-right".');
      if (!tracks[wingId]) tracks[wingId] = [];
      tracks[wingId].push(entry);
    });
    return tracks;
  }

  if (!isPlainObject(payload)) {
    throw new Error('Root JSON value must be an object or a keyframe array.');
  }

  const source = payload.keyframes ?? payload.tracks ?? payload.wings;
  if (source !== undefined) {
    if (Array.isArray(source)) {
      source.forEach((entry) => {
        if (!isPlainObject(entry)) throw new Error('Track entries must be objects.');
        if (Array.isArray(entry.keyframes)) {
          const wingKey = entry.wing || entry.wingId || entry.id || entry.name;
          addTrack(wingKey, entry.keyframes);
        } else {
          const wingId = normalizeWingKey(entry.wing || entry.wingId || entry.target);
          if (!wingId) throw new Error('Flat keyframe entries must specify wing-left or wing-right.');
          if (!tracks[wingId]) tracks[wingId] = [];
          tracks[wingId].push(entry);
        }
      });
      return tracks;
    }
    if (!isPlainObject(source)) throw new Error('keyframes must be an object or array.');
    Object.entries(source).forEach(([wingKey, value]) => {
      const rawTrack = Array.isArray(value) ? value : isPlainObject(value) ? value.keyframes : undefined;
      addTrack(wingKey, rawTrack);
    });
    return tracks;
  }

  Object.keys(payload).forEach((key) => {
    if (normalizeWingKey(key)) addTrack(key, payload[key]);
  });
  return tracks;
}

function validateImportPayload(payload) {
  const rawTracks = parseTracksFromPayload(payload);
  const wingKeys = Object.keys(rawTracks);
  if (wingKeys.length === 0) {
    throw new Error('No timeline keyframes found. Include keyframes for wing-left and/or wing-right.');
  }

  const unitCandidate = isPlainObject(payload) ? payload.rotationUnit : undefined;
  const candidateKeyframes = deepClone(state.keyframes);

  wingKeys.forEach((wingId) => {
    const rawTrack = rawTracks[wingId];
    if (!Array.isArray(rawTrack) || rawTrack.length === 0) {
      throw new Error(`${wingId} keyframe track must be a non-empty array.`);
    }
    if (rawTrack.length > 1000) {
      throw new Error(`${wingId} keyframe track exceeds 1000 keyframes.`);
    }

    const parsedTrack = rawTrack.map((item, index) => {
      if (!isPlainObject(item)) throw new Error(`${wingId} keyframe ${index + 1} must be an object.`);
      const rawTime = item.time ?? item.t;
      const time = readFiniteNumber(rawTime, `${wingId} keyframe ${index + 1} time`);
      if (time < 0 || time > MAX_KEYFRAME_TIME) {
        throw new Error(`${wingId} keyframe time (${time}) must be between 0 and ${MAX_KEYFRAME_TIME} seconds.`);
      }
      const position = readVector3(item.position ?? item.pos, `${wingId} position`, -10, 10);
      let rotation = readVector3(item.rotation ?? item.rot, `${wingId} rotation`, -1e7, 1e7);
      const itemUnit = item.rotationUnit || unitCandidate;
      if (itemUnit === 'radians') {
        rotation = {
          x: rotation.x * RAD_TO_DEG,
          y: rotation.y * RAD_TO_DEG,
          z: rotation.z * RAD_TO_DEG,
        };
      } else if (itemUnit && itemUnit !== 'degrees' && itemUnit !== 'deg') {
        throw new Error(`Unsupported rotationUnit "${itemUnit}". Use "degrees" or "radians".`);
      }
      const rotationDegrees = readVector3(rotation, `${wingId} rotation (degrees)`, -360, 360);
      const scale = readScale(item.scale ?? item.uniformScale);

      return {
        time,
        position,
        rotation: rotationDegrees,
        scale,
      };
    });

    parsedTrack.sort((a, b) => a.time - b.time);
    for (let index = 1; index < parsedTrack.length; index += 1) {
      if (Math.abs(parsedTrack[index].time - parsedTrack[index - 1].time) < 1e-7) {
        throw new Error(`${wingId} has duplicate keyframe time ${parsedTrack[index].time}.`);
      }
    }
    candidateKeyframes[wingId] = parsedTrack;
  });

  let duration = state.duration;
  if (isPlainObject(payload) && payload.duration !== undefined) {
    const rawDuration = readFiniteNumber(payload.duration, 'duration');
    if (rawDuration < 0.5 || rawDuration > MAX_KEYFRAME_TIME) {
      throw new Error(`duration must be between 0.5 and ${MAX_KEYFRAME_TIME} seconds.`);
    }
    duration = rawDuration;
  }
  const maxKeyTime = Math.max(
    ...candidateKeyframes['wing-left'].map((item) => item.time),
    ...candidateKeyframes['wing-right'].map((item) => item.time),
  );
  duration = Math.max(duration, maxKeyTime, INITIAL_START_TIME + 0.1);

  let currentTime = null;
  if (isPlainObject(payload) && payload.currentTime !== undefined) {
    currentTime = readFiniteNumber(payload.currentTime, 'currentTime');
  }

  return { keyframes: candidateKeyframes, duration, currentTime };
}

function importJsonText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    showError('Import failed: No JSON provided. Paste timeline JSON into the JSON field or choose a .json file. Current work was unchanged.');
    setIoStatus('Import rejected · scene unchanged', false);
    return false;
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = String(error && error.message ? error.message : 'Syntax error').slice(0, 120);
    showError(`Import failed: Malformed JSON (${detail}). Current keyframes and wing poses were not changed.`);
    setIoStatus('Import rejected · malformed JSON', false);
    return false;
  }

  try {
    const validated = validateImportPayload(parsed);
    pausePlayback();
    clearError();
    state.keyframes = validated.keyframes;
    state.duration = validated.duration;
    state.startTime = INITIAL_START_TIME;
    const requestedTime = validated.currentTime === null ? state.currentTime : validated.currentTime;
    const restoredTime = Math.min(state.duration, Math.max(state.startTime, requestedTime));
    renderKeyframeMarkers();
    renderTimelineTicks();
    evaluateTimeline(restoredTime);
    const total = state.keyframes['wing-left'].length + state.keyframes['wing-right'].length;
    setIoStatus(`Imported ${total} keyframes · timeline evaluated`, true);
    dom.app.dispatchEvent(new CustomEvent('jsonimport', { detail: { keyframes: deepClone(state.keyframes) } }));
    return true;
  } catch (error) {
    const detail = String(error && error.message ? error.message : 'Invalid timeline data.').slice(0, 240);
    showError(`Import failed: ${detail} Current keyframes and wing poses were not changed.`);
    setIoStatus('Import rejected · scene unchanged', false);
    return false;
  }
}

function handleImportButton() {
  const text = dom.timelineJson.value;
  if (text.trim()) {
    importJsonText(text);
    return;
  }
  const file = dom.fileInput.files && dom.fileInput.files[0];
  if (file) {
    importFile(file);
    return;
  }
  showError('Import failed: Paste timeline JSON into the Timeline JSON field or choose a .json file first. Current work was unchanged.');
  setIoStatus('Choose a JSON file or paste JSON to import', false);
  try {
    dom.fileInput.click();
  } catch {
    dom.timelineJson.focus();
  }
}

function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsText(file);
  });
}

async function importFile(file) {
  try {
    const text = await readFileText(file);
    dom.timelineJson.value = text;
    importJsonText(text);
  } catch {
    showError('Import failed: The selected file could not be read. Current work was unchanged.');
    setIoStatus('Import rejected · file unreadable', false);
  }
}

function resetScene() {
  pausePlayback();
  clearError();
  state.keyframes = createInitialKeyframes();
  state.duration = INITIAL_DURATION;
  state.startTime = INITIAL_START_TIME;
  state.currentTime = INITIAL_START_TIME;
  state.selectedWing = 'wing-left';

  WING_IDS.forEach((wingId) => {
    wingObjects[wingId].quaternion.identity();
    wingObjects[wingId].rotation.set(0, 0, 0);
  });

  updateSelectionVisuals();
  evaluateTimeline(INITIAL_START_TIME);
  renderKeyframeMarkers();
  renderTimelineTicks();
  setCameraView('iso');
  clearInvalidFields();
  dom.fileInput.value = '';
  dom.filePickerLabel.textContent = 'Choose .json file';
  dom.timelineJson.value = '';
  setIoStatus('Scene reset · initial keyframes and selection restored', true);
  dom.app.dispatchEvent(new CustomEvent('scenereset'));
}

function setCameraView(name) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  camera.position.set(...preset.position);
  controls.target.set(...preset.target);
  controls.update();
  dom.cameraButtons.forEach((button) => {
    const active = button.dataset.cameraView === name;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function resizeRenderer() {
  const width = dom.viewport.clientWidth;
  const height = dom.viewport.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = camera.aspect < 1.05 ? 45 : 38;
  camera.updateProjectionMatrix();
}

dom.selector.addEventListener('change', () => selectWing(dom.selector.value));
dom.wingChips.forEach((chip) => {
  chip.addEventListener('click', () => selectWing(chip.dataset.selectWing));
});
dom.cameraButtons.forEach((button) => {
  button.addEventListener('click', () => setCameraView(button.dataset.cameraView));
});
controls.addEventListener('start', () => {
  dom.cameraButtons.forEach((button) => {
    button.classList.remove('is-active');
    button.setAttribute('aria-pressed', 'false');
  });
});

FIELD_SPECS.forEach(({ key }) => {
  const { input, shell } = fieldControls.get(key);
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    if (shell) shell.classList.remove('is-invalid');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyTransform();
    }
  });
});

dom.applyButton.addEventListener('click', applyTransform);
dom.playPauseButton.addEventListener('click', togglePlayback);
dom.restartButton.addEventListener('click', restartTimeline);
dom.resetButton.addEventListener('click', resetScene);
dom.exportButton.addEventListener('click', () => exportJson({ download: true }));
dom.downloadButton.addEventListener('click', () => exportJson({ download: true }));
dom.importButton.addEventListener('click', handleImportButton);

dom.timeline.addEventListener('input', () => {
  pausePlayback();
  clearError();
  evaluateTimeline(Number(dom.timeline.value));
});
dom.timeline.addEventListener('change', () => {
  pausePlayback();
  evaluateTimeline(Number(dom.timeline.value));
});

dom.fileInput.addEventListener('change', () => {
  const file = dom.fileInput.files && dom.fileInput.files[0];
  if (!file) return;
  dom.filePickerLabel.textContent = file.name;
  importFile(file);
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() };
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown) return;
  const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  const elapsed = performance.now() - pointerDown.time;
  pointerDown = null;
  if (distance > 6 || elapsed > 600 || event.button !== 0) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([wingObjects['wing-left'], wingObjects['wing-right']], true);
  if (hits.length === 0) return;
  let object = hits[0].object;
  while (object && !object.userData.wingId) object = object.parent;
  if (object && object.userData.wingId) selectWing(object.userData.wingId);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    clearError();
    return;
  }
  const target = event.target;
  const isControl =
    target instanceof HTMLElement &&
    (target.matches('input, select, textarea, button') || target.isContentEditable);
  if (isControl || event.metaKey || event.ctrlKey || event.altKey) return;

  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    pausePlayback();
    const delta = (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 1 : 0.1);
    evaluateTimeline(Math.round((state.currentTime + delta) * 1000) / 1000);
  } else if (event.key === '1') {
    selectWing('wing-left');
  } else if (event.key === '2') {
    selectWing('wing-right');
  } else if (event.key === 'r' || event.key === 'R') {
    restartTimeline();
  }
});

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(dom.viewport);
window.addEventListener('resize', resizeRenderer);

function animate(now) {
  if (state.playing) {
    const nextTime = state.playbackAnchorTime + Math.max(0, (now - state.playbackAnchorMs) / 1000);
    if (nextTime >= state.duration) {
      evaluateTimeline(state.duration);
      pausePlayback();
    } else {
      evaluateTimeline(nextTime);
    }
  }

  controls.update();
  renderer.render(scene, camera);
  window.requestAnimationFrame(animate);
}

resizeRenderer();
updateSelectionVisuals();
evaluateTimeline(INITIAL_START_TIME);
renderKeyframeMarkers();
renderTimelineTicks();
setPlaying(false);
window.requestAnimationFrame(animate);

const publicApi = {
  scene,
  camera,
  renderer,
  controls,
  orbitControls: controls,
  pedestal: pedestalGroup,
  bus: busGroup,
  wings: wingObjects,
  wingIds: [...WING_IDS],
  getState() {
    return {
      currentTime: state.currentTime,
      startTime: state.startTime,
      duration: state.duration,
      selectedWing: state.selectedWing,
      playing: state.playing,
      keyframes: deepClone(state.keyframes),
      transforms: {
        'wing-left': readPoseFromWing('wing-left'),
        'wing-right': readPoseFromWing('wing-right'),
      },
    };
  },
  sampleAt(time) {
    const clamped = Math.min(state.duration, Math.max(state.startTime, Number(time) || 0));
    return {
      time: clamped,
      'wing-left': sampleTrack(state.keyframes['wing-left'], clamped),
      'wing-right': sampleTrack(state.keyframes['wing-right'], clamped),
    };
  },
  setTime(time) {
    pausePlayback();
    evaluateTimeline(time);
  },
  selectWing,
  applyTransform,
  play: () => setPlaying(true),
  pause: pausePlayback,
  restart: restartTimeline,
  resetScene,
  exportJSON: serializeTimeline,
  importJSON: importJsonText,
};

window.__choreographer = publicApi;
window.scene = scene;
