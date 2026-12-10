import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const WING_NAMES = ['wing-left', 'wing-right'];
const INITIAL_DURATION = 12;
const TIME_EPSILON = 1e-6;
const LIMITS = {
  position: { min: -8, max: 8 },
  rotation: { min: -360, max: 360 },
  scale: { min: 0.1, max: 3 },
};
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const WING_STYLES = {
  'wing-left': {
    accent: '#e8b45a',
    bright: '#ffd083',
    cell: 0xd9a33e,
    cellAlternate: 0xc48a2c,
    emissive: 0x4a2a06,
  },
  'wing-right': {
    accent: '#58d3e8',
    bright: '#8ce8f5',
    cell: 0x39b9d4,
    cellAlternate: 0x2a96b4,
    emissive: 0x073c4d,
  },
};
const INITIAL_KEYFRAMES = {
  'wing-left': [
    { time: 0, position: [-0.95, 2.55, 0], rotation: [0, 65, -18], scale: 1 },
    { time: 2, position: [-0.95, 2.55, 0], rotation: [0, 65, -18], scale: 1 },
    { time: 8, position: [-0.95, 2.55, 0], rotation: [0, 0, 0], scale: 1 },
    { time: 12, position: [-0.95, 2.55, 0], rotation: [0, 0, 0], scale: 1 },
  ],
  'wing-right': [
    { time: 0, position: [0.95, 2.55, 0], rotation: [0, -65, 18], scale: 1 },
    { time: 2, position: [0.95, 2.55, 0], rotation: [0, -65, 18], scale: 1 },
    { time: 8, position: [0.95, 2.55, 0], rotation: [0, 0, 0], scale: 1 },
    { time: 12, position: [0.95, 2.55, 0], rotation: [0, 0, 0], scale: 1 },
  ],
};

const elements = {
  stage: document.getElementById('stage'),
  canvas: document.getElementById('scene-canvas'),
  wingSelect: document.getElementById('wing-select'),
  wingDot: document.getElementById('wing-dot'),
  form: document.getElementById('transform-form'),
  formStatus: document.getElementById('form-status'),
  keyframeBadge: document.getElementById('keyframe-badge'),
  timeline: document.getElementById('timeline'),
  timelineProgress: document.getElementById('timeline-progress'),
  timelineRuler: document.getElementById('timeline-ruler'),
  leftKeyframes: document.getElementById('left-keyframes'),
  rightKeyframes: document.getElementById('right-keyframes'),
  currentTime: document.getElementById('current-time'),
  durationLabel: document.getElementById('duration-label'),
  phaseLabel: document.getElementById('phase-label'),
  keyframeCount: document.getElementById('keyframe-count'),
  playButton: document.getElementById('play-button'),
  playLabel: document.getElementById('play-label'),
  playIcon: document.getElementById('play-icon'),
  restartButton: document.getElementById('restart-button'),
  exportButton: document.getElementById('export-button'),
  importButton: document.getElementById('import-button'),
  importFile: document.getElementById('import-file'),
  resetScene: document.getElementById('reset-scene'),
  resetView: document.getElementById('reset-view'),
  sceneStatus: document.getElementById('scene-status'),
  legendButtons: [...document.querySelectorAll('.legend-item')],
  fields: {
    position: ['pos-x', 'pos-y', 'pos-z'].map((id) => document.getElementById(id)),
    rotation: ['rot-x', 'rot-y', 'rot-z'].map((id) => document.getElementById(id)),
    scale: [document.getElementById('scale')],
  },
};

let keyframes = cloneKeyframes(INITIAL_KEYFRAMES);
let duration = INITIAL_DURATION;
let currentTime = 0;
let selectedWing = 'wing-left';
let playing = false;
let lastFrameTime = performance.now();
let pointerStart = null;

const renderer = new THREE.WebGLRenderer({
  canvas: elements.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1119);
scene.fog = new THREE.Fog(0x0a1119, 26, 64);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2.35, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 5;
controls.maxDistance = 34;
controls.maxPolarAngle = Math.PI / 2.03;
controls.screenSpacePanning = false;

const wingObjects = new Map();
const raycaster = new THREE.Raycaster();
const pointerVector = new THREE.Vector2();

buildEnvironment();
buildPedestal();
buildSatelliteBus();
wingObjects.set('wing-left', buildWing('wing-left', -1));
wingObjects.set('wing-right', buildWing('wing-right', 1));
setupLighting();
frameCamera(true);
resizeRenderer();
selectWing('wing-left');
renderTimelineDecorations();
evaluateScene();
bindEvents();
requestAnimationFrame(animate);

function cloneKeyframes(source) {
  return Object.fromEntries(
    WING_NAMES.map((name) => [
      name,
      source[name].map((keyframe) => ({
        time: keyframe.time,
        position: [...keyframe.position],
        rotation: [...keyframe.rotation],
        scale: keyframe.scale,
      })),
    ]),
  );
}

function clonePose(pose) {
  return {
    position: [...pose.position],
    rotation: [...pose.rotation],
    scale: pose.scale,
  };
}

function buildEnvironment() {
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b121a,
    roughness: 0.94,
    metalness: 0.08,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(48, 48, 0x27404f, 0x16242f);
  grid.position.y = 0.006;
  grid.material.transparent = true;
  grid.material.opacity = 0.34;
  scene.add(grid);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x24404f,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  [2.7, 4.6].forEach((radius) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.012, radius, 96), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    scene.add(ring);
  });
}

function buildPedestal() {
  const pedestal = new THREE.Group();
  pedestal.name = 'fixed-pedestal';
  const graphite = new THREE.MeshStandardMaterial({ color: 0x25313d, roughness: 0.48, metalness: 0.72 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x151f29, roughness: 0.4, metalness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x4a6172, roughness: 0.3, metalness: 0.85 });

  addMesh(pedestal, new THREE.CylinderGeometry(1.72, 1.86, 0.18, 56), darkMetal, [0, 0.09, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(0.74, 0.9, 1.24, 44), graphite, [0, 0.8, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(1.13, 1.13, 0.16, 56), darkMetal, [0, 1.5, 0]);
  const topRing = addMesh(pedestal, new THREE.TorusGeometry(1.13, 0.035, 12, 72), trim, [0, 1.59, 0]);
  topRing.rotation.x = Math.PI / 2;

  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    addMesh(
      pedestal,
      new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12),
      trim,
      [Math.cos(angle) * 0.92, 1.6, Math.sin(angle) * 0.92],
    );
  }
  scene.add(pedestal);
}

function buildSatelliteBus() {
  const bus = new THREE.Group();
  bus.name = 'satellite-bus';
  const shell = new THREE.MeshStandardMaterial({ color: 0x8794a1, roughness: 0.34, metalness: 0.78 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x1b2733, roughness: 0.42, metalness: 0.65 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc99a45, roughness: 0.3, metalness: 0.82 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202c38, roughness: 0.38, metalness: 0.8 });

  const body = addMesh(bus, new THREE.BoxGeometry(1.5, 1.7, 1.25), shell, [0, 2.55, 0]);
  const bodyEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(body.geometry),
    new THREE.LineBasicMaterial({ color: 0xc5d2dc, transparent: true, opacity: 0.38 }),
  );
  bodyEdges.position.copy(body.position);
  bus.add(bodyEdges);

  addMesh(bus, new THREE.BoxGeometry(1.18, 1.28, 0.05), panel, [0, 2.55, 0.65]);
  [2.18, 2.55, 2.92].forEach((height) => {
    addMesh(bus, new THREE.BoxGeometry(1.02, 0.07, 0.035), gold, [0, height, 0.69]);
  });
  [-1, 1].forEach((side) => {
    addMesh(bus, new THREE.BoxGeometry(0.05, 1.18, 0.92), panel, [side * 0.78, 2.55, 0]);
  });
  addMesh(bus, new THREE.CylinderGeometry(0.035, 0.035, 0.76, 16), dark, [0, 3.78, 0]);
  addMesh(bus, new THREE.CylinderGeometry(0.3, 0.08, 0.18, 32, 1, true), shell, [0, 4.18, 0]);
  addMesh(bus, new THREE.SphereGeometry(0.065, 18, 14), gold, [0, 4.3, 0]);
  addMesh(bus, new THREE.CylinderGeometry(0.22, 0.34, 0.26, 28), dark, [0, 1.63, 0]);
  scene.add(bus);
}

function buildWing(name, side) {
  const style = WING_STYLES[name];
  const wing = new THREE.Group();
  wing.name = name;
  const hingeMaterial = new THREE.MeshStandardMaterial({ color: 0x2a3744, roughness: 0.35, metalness: 0.85 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x18232e, roughness: 0.44, metalness: 0.7 });
  const cellMaterial = new THREE.MeshStandardMaterial({
    color: style.cell,
    roughness: 0.28,
    metalness: 0.56,
    emissive: style.emissive,
    emissiveIntensity: 0.22,
  });
  const alternateMaterial = new THREE.MeshStandardMaterial({
    color: style.cellAlternate,
    roughness: 0.32,
    metalness: 0.52,
    emissive: style.emissive,
    emissiveIntensity: 0.18,
  });

  const hinge = addMesh(wing, new THREE.CylinderGeometry(0.13, 0.13, 0.42, 24), hingeMaterial, [side * 0.12, 0, 0]);
  hinge.rotation.z = Math.PI / 2;
  addMesh(wing, new THREE.BoxGeometry(0.52, 0.12, 0.12), hingeMaterial, [side * 0.38, 0, 0]);

  const panelCenter = side * 2.2;
  addMesh(wing, new THREE.BoxGeometry(3.3, 1.6, 0.1), frameMaterial, [panelCenter, 0, 0]);
  for (let column = 0; column < 6; column += 1) {
    for (let row = 0; row < 3; row += 1) {
      const material = (column + row) % 2 === 0 ? cellMaterial : alternateMaterial;
      addMesh(
        wing,
        new THREE.BoxGeometry(0.48, 0.44, 0.04),
        material,
        [panelCenter + (column - 2.5) * 0.52, (row - 1) * 0.48, 0.075],
      );
    }
  }

  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(3.42, 1.72, 0.16)),
    new THREE.LineBasicMaterial({ color: style.bright, transparent: true, opacity: 0.95 }),
  );
  outline.position.set(panelCenter, 0, 0);
  outline.visible = false;
  wing.add(outline);
  wing.userData.outline = outline;
  wing.userData.cellMaterials = [cellMaterial, alternateMaterial];
  scene.add(wing);
  return wing;
}

function setupLighting() {
  const hemisphere = new THREE.HemisphereLight(0xb9d7ff, 0x1a1410, 0.72);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xffe2b0, 2.3);
  keyLight.position.set(6, 11, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -12;
  keyLight.shadow.camera.right = 12;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -12;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 36;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x6ed7ff, 1.25);
  fillLight.position.set(-7, 5, -6);
  scene.add(fillLight);

  const rimLight = new THREE.PointLight(0x8ce8f5, 14, 24, 2);
  rimLight.position.set(0, 6, -7);
  scene.add(rimLight);
}

function addMesh(parent, geometry, material, position) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.fromArray(position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function requiredCameraDistance() {
  const aspect = Math.max(elements.stage.clientWidth / Math.max(elements.stage.clientHeight, 1), 0.4);
  return Math.max(10.8, 15.8 / aspect);
}

function frameCamera(resetDirection) {
  const distance = requiredCameraDistance();
  const direction = resetDirection
    ? new THREE.Vector3(0.58, 0.34, 0.74).normalize()
    : camera.position.clone().sub(controls.target).normalize();
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  controls.update();
}

function resizeRenderer() {
  const width = Math.max(elements.stage.clientWidth, 1);
  const height = Math.max(elements.stage.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  const offset = camera.position.clone().sub(controls.target);
  const minimumDistance = requiredCameraDistance();
  if (offset.length() < minimumDistance) {
    offset.setLength(minimumDistance);
    camera.position.copy(controls.target).add(offset);
  }
  controls.update();
}

function sampleTrack(track, time) {
  if (time <= track[0].time) return clonePose(track[0]);
  const lastKeyframe = track[track.length - 1];
  if (time >= lastKeyframe.time) return clonePose(lastKeyframe);

  for (let index = 0; index < track.length - 1; index += 1) {
    const start = track[index];
    const end = track[index + 1];
    if (time >= start.time && time <= end.time) {
      const span = end.time - start.time;
      const alpha = span <= TIME_EPSILON ? 1 : (time - start.time) / span;
      return {
        position: start.position.map((value, axis) => value + (end.position[axis] - value) * alpha),
        rotation: start.rotation.map((value, axis) => value + (end.rotation[axis] - value) * alpha),
        scale: start.scale + (end.scale - start.scale) * alpha,
      };
    }
  }
  return clonePose(lastKeyframe);
}

function applyPoseToWing(name, pose) {
  const wing = wingObjects.get(name);
  wing.position.fromArray(pose.position);
  wing.rotation.set(
    THREE.MathUtils.degToRad(pose.rotation[0]),
    THREE.MathUtils.degToRad(pose.rotation[1]),
    THREE.MathUtils.degToRad(pose.rotation[2]),
  );
  wing.scale.setScalar(pose.scale);
}

function evaluateScene() {
  WING_NAMES.forEach((name) => applyPoseToWing(name, sampleTrack(keyframes[name], currentTime)));
  updateFieldsFromPose(sampleTrack(keyframes[selectedWing], currentTime));
  updateTimeDisplay();
  updateKeyframeBadge();
  updatePhaseLabel();
}

function updateFieldsFromPose(pose) {
  elements.fields.position.forEach((input, index) => {
    input.value = formatNumber(pose.position[index]);
  });
  elements.fields.rotation.forEach((input, index) => {
    input.value = formatNumber(pose.rotation[index]);
  });
  elements.fields.scale[0].value = formatNumber(pose.scale);
}

function formatNumber(value) {
  const normalized = Math.abs(value) < 0.0005 ? 0 : value;
  return normalized.toFixed(3);
}

function formatTime(value) {
  return value.toFixed(2).padStart(5, '0');
}

function updateTimeDisplay() {
  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  elements.timeline.value = String(currentTime);
  elements.timeline.setAttribute('aria-valuetext', `${formatTime(currentTime)} seconds`);
  elements.timelineProgress.style.width = `${progress}%`;
  elements.currentTime.textContent = formatTime(currentTime);
  elements.durationLabel.textContent = formatTime(duration);
  document.querySelectorAll('.keyframe-marker').forEach((marker) => {
    const isActive =
      marker.dataset.wing === selectedWing &&
      Math.abs(Number(marker.dataset.time) - currentTime) <= 0.005;
    marker.classList.toggle('active', isActive);
  });
}

function updateKeyframeBadge() {
  const exactKeyframe = keyframes[selectedWing].some(
    (keyframe) => Math.abs(keyframe.time - currentTime) <= TIME_EPSILON,
  );
  elements.keyframeBadge.textContent = exactKeyframe ? 'Keyframe' : 'Interpolated';
  elements.keyframeBadge.classList.toggle('interpolated', !exactKeyframe);
  elements.keyframeBadge.title = exactKeyframe
    ? `A keyframe exists at ${formatTime(currentTime)} s`
    : `Linearly interpolated at ${formatTime(currentTime)} s`;
}

function updatePhaseLabel() {
  const leftPose = sampleTrack(keyframes['wing-left'], currentTime);
  const rightPose = sampleTrack(keyframes['wing-right'], currentTime);
  const foldAmount =
    (Math.abs(leftPose.rotation[1]) +
      Math.abs(leftPose.rotation[2]) +
      Math.abs(rightPose.rotation[1]) +
      Math.abs(rightPose.rotation[2])) /
    4;
  elements.phaseLabel.textContent =
    foldAmount > 30 ? 'Stowed configuration' : foldAmount > 4 ? 'Deploying arrays' : 'Arrays deployed';
}

function renderTimelineDecorations() {
  elements.timeline.max = String(duration);
  elements.timelineRuler.replaceChildren();
  const tickCount = 7;
  for (let index = 0; index < tickCount; index += 1) {
    const tickTime = (duration * index) / (tickCount - 1);
    const tick = document.createElement('span');
    tick.className = 'ruler-tick';
    tick.style.left = `${(index / (tickCount - 1)) * 100}%`;
    tick.textContent = `${Number(tickTime.toFixed(1))} s`;
    elements.timelineRuler.append(tick);
  }

  const layers = {
    'wing-left': elements.leftKeyframes,
    'wing-right': elements.rightKeyframes,
  };
  WING_NAMES.forEach((name) => {
    const layer = layers[name];
    layer.replaceChildren();
    keyframes[name].forEach((keyframe) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'keyframe-marker';
      marker.style.left = `${(keyframe.time / duration) * 100}%`;
      marker.dataset.wing = name;
      marker.dataset.time = String(keyframe.time);
      marker.title = `${name} keyframe at ${formatTime(keyframe.time)} s`;
      marker.setAttribute('aria-label', `Jump to ${name} keyframe at ${formatTime(keyframe.time)} seconds`);
      marker.addEventListener('click', () => {
        setPlaying(false);
        currentTime = keyframe.time;
        selectWing(name);
        evaluateScene();
        setSceneStatus(`Jumped to ${name} keyframe at ${formatTime(currentTime)} s`, 'success');
      });
      layer.append(marker);
    });
  });
  const total = WING_NAMES.reduce((sum, name) => sum + keyframes[name].length, 0);
  elements.keyframeCount.textContent = `${total} keyframe${total === 1 ? '' : 's'}`;
}

function selectWing(name) {
  if (!WING_NAMES.includes(name)) return;
  selectedWing = name;
  elements.wingSelect.value = name;
  const style = WING_STYLES[name];
  document.documentElement.style.setProperty('--accent', style.accent);
  document.documentElement.style.setProperty('--accent-bright', style.bright);
  elements.wingDot.style.background = style.accent;
  elements.legendButtons.forEach((button) => {
    const isSelected = button.dataset.wing === name;
    button.classList.toggle('selected', isSelected);
    button.setAttribute('aria-pressed', String(isSelected));
  });
  wingObjects.forEach((wing, wingName) => {
    const isSelected = wingName === name;
    wing.userData.outline.visible = isSelected;
    wing.userData.cellMaterials.forEach((material, index) => {
      material.emissiveIntensity = isSelected ? (index === 0 ? 0.48 : 0.38) : index === 0 ? 0.22 : 0.18;
    });
  });
  updateFieldsFromPose(sampleTrack(keyframes[name], currentTime));
  updateKeyframeBadge();
  updateTimeDisplay();
}

function setPlaying(nextPlaying) {
  playing = nextPlaying;
  lastFrameTime = performance.now();
  elements.playButton.setAttribute('aria-pressed', String(playing));
  elements.playLabel.textContent = playing ? 'Pause' : 'Play';
  elements.playIcon.setAttribute('href', playing ? '#i-pause' : '#i-play');
}

function setFormStatus(message, tone = 'neutral') {
  elements.formStatus.textContent = message;
  elements.formStatus.classList.toggle('error', tone === 'error');
  elements.formStatus.classList.toggle('success', tone === 'success');
}

function setSceneStatus(message, tone = 'neutral') {
  elements.sceneStatus.textContent = message;
  elements.sceneStatus.classList.toggle('error', tone === 'error');
  elements.sceneStatus.classList.toggle('success', tone === 'success');
}

function clearFieldErrors() {
  Object.values(elements.fields)
    .flat()
    .forEach((input) => input.removeAttribute('aria-invalid'));
}

function readTransformFields() {
  const errors = [];
  const pose = { position: [], rotation: [], scale: 1 };
  const groups = [
    { key: 'position', label: 'Position', axes: ['X', 'Y', 'Z'], limits: LIMITS.position },
    { key: 'rotation', label: 'Rotation', axes: ['X', 'Y', 'Z'], limits: LIMITS.rotation },
    { key: 'scale', label: 'Uniform scale', axes: [''], limits: LIMITS.scale },
  ];

  groups.forEach((group) => {
    elements.fields[group.key].forEach((input, index) => {
      const axisLabel = group.axes[index] ? `${group.label} ${group.axes[index]}` : group.label;
      const rawValue = input.value;
      const trimmedValue = typeof rawValue === 'string' ? rawValue.trim() : '';
      let errorMessage = '';
      if (trimmedValue === '') {
        errorMessage = `${axisLabel} is required.`;
      } else if (!NUMBER_PATTERN.test(trimmedValue)) {
        errorMessage = `${axisLabel} must be a numeric value.`;
      } else {
        const value = Number(trimmedValue);
        if (!Number.isFinite(value)) {
          errorMessage = `${axisLabel} must be a finite number.`;
        } else if (value < group.limits.min || value > group.limits.max) {
          errorMessage = `${axisLabel} must be between ${group.limits.min.toFixed(2)} and ${group.limits.max.toFixed(2)}.`;
        } else {
          if (group.key === 'scale') pose.scale = value;
          else pose[group.key].push(value);
        }
      }
      if (errorMessage) {
        input.setAttribute('aria-invalid', 'true');
        errors.push({ input, message: errorMessage });
      } else {
        input.removeAttribute('aria-invalid');
      }
    });
  });

  if (errors.length > 0) {
    const suffix = errors.length > 1 ? ` ${errors.length} fields need attention.` : '';
    return { ok: false, message: `${errors[0].message}${suffix}`, firstInvalid: errors[0].input };
  }
  return { ok: true, pose };
}

function upsertKeyframe(name, time, pose) {
  const track = keyframes[name];
  const nextKeyframe = { time, ...clonePose(pose) };
  const existingIndex = track.findIndex((keyframe) => Math.abs(keyframe.time - time) <= TIME_EPSILON);
  if (existingIndex >= 0) track[existingIndex] = nextKeyframe;
  else track.push(nextKeyframe);
  track.sort((first, second) => first.time - second.time);
}

function validateFiniteNumber(value, label, minimum, maximum) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  if (value < minimum || value > maximum) {
    throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
  }
  return value;
}

function validateVector(value, label, limits) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error(`${label} must be an array of three numbers.`);
  }
  return value.map((component, index) =>
    validateFiniteNumber(component, `${label} component ${index + 1}`, limits.min, limits.max),
  );
}

function validateImportDocument(documentValue) {
  if (!documentValue || typeof documentValue !== 'object' || Array.isArray(documentValue)) {
    throw new Error('Expected a JSON object with version, duration, and keyframes.');
  }
  if (documentValue.version !== 1) {
    throw new Error('Unsupported timeline version; expected version 1.');
  }
  const importedDuration = validateFiniteNumber(documentValue.duration, 'Duration', 0.01, 120);
  if (!documentValue.keyframes || typeof documentValue.keyframes !== 'object' || Array.isArray(documentValue.keyframes)) {
    throw new Error('Expected keyframes for wing-left and wing-right.');
  }

  const importedKeyframes = {};
  WING_NAMES.forEach((name) => {
    const track = documentValue.keyframes[name];
    if (!Array.isArray(track) || track.length === 0) {
      throw new Error(`${name} must contain at least one keyframe.`);
    }
    const parsedTrack = track.map((entry, index) => {
      const label = `${name} keyframe ${index + 1}`;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`${label} must be an object.`);
      }
      return {
        time: validateFiniteNumber(entry.time, `${label} time`, 0, importedDuration),
        position: validateVector(entry.position, `${label} position`, LIMITS.position),
        rotation: validateVector(entry.rotation, `${label} rotation`, LIMITS.rotation),
        scale: validateFiniteNumber(entry.scale, `${label} scale`, LIMITS.scale.min, LIMITS.scale.max),
      };
    });
    parsedTrack.sort((first, second) => first.time - second.time);
    for (let index = 1; index < parsedTrack.length; index += 1) {
      if (parsedTrack[index].time - parsedTrack[index - 1].time <= TIME_EPSILON) {
        throw new Error(`${name} contains duplicate or nearly identical keyframe times.`);
      }
    }
    importedKeyframes[name] = parsedTrack;
  });

  return { duration: importedDuration, keyframes: importedKeyframes };
}

function exportTimeline() {
  const exportDocument = {
    version: 1,
    duration,
    keyframes: cloneKeyframes(keyframes),
  };
  const blob = new Blob([JSON.stringify(exportDocument, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'array-deployment.json';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const total = WING_NAMES.reduce((sum, name) => sum + keyframes[name].length, 0);
  setSceneStatus(`Exported ${total} keyframes · array-deployment.json`, 'success');
}

async function importTimeline(file) {
  try {
    const text = await file.text();
    let parsedDocument;
    try {
      parsedDocument = JSON.parse(text);
    } catch {
      throw new Error('The file is not valid JSON.');
    }
    const validated = validateImportDocument(parsedDocument);
    keyframes = validated.keyframes;
    duration = validated.duration;
    currentTime = 0;
    setPlaying(false);
    renderTimelineDecorations();
    evaluateScene();
    clearFieldErrors();
    const total = WING_NAMES.reduce((sum, name) => sum + keyframes[name].length, 0);
    setFormStatus(`Imported ${total} keyframes across ${formatTime(duration)} s.`, 'success');
    setSceneStatus(`Import complete · ${total} keyframes restored`, 'success');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The file could not be read.';
    setFormStatus(`Import failed: ${message} Current timeline is unchanged.`, 'error');
    setSceneStatus(`Import rejected · current timeline preserved`, 'error');
  } finally {
    elements.importFile.value = '';
  }
}

function resetScene() {
  setPlaying(false);
  keyframes = cloneKeyframes(INITIAL_KEYFRAMES);
  duration = INITIAL_DURATION;
  currentTime = 0;
  selectedWing = 'wing-left';
  elements.timeline.max = String(INITIAL_DURATION);
  selectWing('wing-left');
  renderTimelineDecorations();
  evaluateScene();
  frameCamera(true);
  clearFieldErrors();
  setFormStatus('Scene reset · original deployment restored.', 'success');
  setSceneStatus('Reset complete · 8 initial keyframes restored', 'success');
}

function bindEvents() {
  elements.wingSelect.addEventListener('change', () => {
    selectWing(elements.wingSelect.value);
    setSceneStatus(`Selected ${selectedWing}`, 'neutral');
  });
  elements.legendButtons.forEach((button) => {
    button.addEventListener('click', () => selectWing(button.dataset.wing));
  });

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = readTransformFields();
    if (!result.ok) {
      setFormStatus(result.message, 'error');
      setSceneStatus('Transform rejected · no changes applied', 'error');
      result.firstInvalid.focus();
      return;
    }
    setPlaying(false);
    upsertKeyframe(selectedWing, currentTime, result.pose);
    applyPoseToWing(selectedWing, result.pose);
    renderTimelineDecorations();
    updateFieldsFromPose(result.pose);
    updateTimeDisplay();
    updateKeyframeBadge();
    updatePhaseLabel();
    setFormStatus(`Keyframe saved for ${selectedWing} at ${formatTime(currentTime)} s.`, 'success');
    setSceneStatus(`Applied ${selectedWing} · keyframe pinned at ${formatTime(currentTime)} s`, 'success');
  });

  Object.values(elements.fields)
    .flat()
    .forEach((input) => {
      input.setAttribute('aria-describedby', 'form-status');
      input.addEventListener('input', () => {
        input.removeAttribute('aria-invalid');
        if (!document.querySelector('[aria-invalid="true"]')) {
          setFormStatus('Apply pins the selected wing’s pose at the playhead.');
        }
      });
      input.addEventListener('focus', () => {
        if (playing) setPlaying(false);
      });
    });

  elements.timeline.addEventListener('pointerdown', () => setPlaying(false));
  elements.timeline.addEventListener('input', () => {
    setPlaying(false);
    currentTime = THREE.MathUtils.clamp(Number(elements.timeline.value), 0, duration);
    evaluateScene();
    setSceneStatus(`Scrubbed to ${formatTime(currentTime)} s`, 'neutral');
  });

  elements.playButton.addEventListener('click', () => {
    if (playing) {
      setPlaying(false);
      setSceneStatus(`Paused at ${formatTime(currentTime)} s`, 'neutral');
      return;
    }
    if (currentTime >= duration - TIME_EPSILON) currentTime = 0;
    setPlaying(true);
    evaluateScene();
    setSceneStatus('Playing deployment sequence', 'success');
  });

  elements.restartButton.addEventListener('click', () => {
    setPlaying(false);
    currentTime = 0;
    evaluateScene();
    setFormStatus('Restarted at the start time. All keyframe edits are preserved.');
    setSceneStatus('Restarted at 00.00 s · edits preserved', 'success');
  });

  elements.exportButton.addEventListener('click', exportTimeline);
  elements.importButton.addEventListener('click', () => elements.importFile.click());
  elements.importFile.addEventListener('change', () => {
    const file = elements.importFile.files?.[0];
    if (file) importTimeline(file);
  });
  elements.resetScene.addEventListener('click', resetScene);
  elements.resetView.addEventListener('click', () => {
    frameCamera(true);
    setSceneStatus('Camera view restored', 'neutral');
  });

  elements.canvas.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
  });
  elements.canvas.addEventListener('pointerup', (event) => {
    if (!pointerStart) return;
    const movement = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    pointerStart = null;
    if (movement > 5) return;
    const bounds = elements.canvas.getBoundingClientRect();
    pointerVector.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerVector, camera);
    const intersections = raycaster.intersectObjects([...wingObjects.values()], true);
    if (intersections.length === 0) return;
    let target = intersections[0].object;
    while (target && !WING_NAMES.includes(target.name)) target = target.parent;
    if (target) {
      selectWing(target.name);
      setSceneStatus(`Selected ${target.name} from the assembly view`, 'neutral');
    }
  });

  elements.canvas.tabIndex = 0;
  elements.canvas.setAttribute(
    'aria-label',
    'Interactive 3D satellite assembly. Drag to orbit, scroll to zoom, or use arrow keys to orbit, plus and minus to zoom, and Home to reset the view.',
  );
  elements.canvas.addEventListener('keydown', (event) => {
    const offset = camera.position.clone().sub(controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    let handled = true;
    switch (event.key) {
      case 'ArrowLeft':
        spherical.theta -= 0.08;
        break;
      case 'ArrowRight':
        spherical.theta += 0.08;
        break;
      case 'ArrowUp':
        spherical.phi = Math.max(0.12, spherical.phi - 0.06);
        break;
      case 'ArrowDown':
        spherical.phi = Math.min(controls.maxPolarAngle, spherical.phi + 0.06);
        break;
      case '+':
      case '=':
        spherical.radius = Math.max(controls.minDistance, spherical.radius * 0.9);
        break;
      case '-':
      case '_':
        spherical.radius = Math.min(controls.maxDistance, spherical.radius * 1.1);
        break;
      case 'Home':
        frameCamera(true);
        break;
      default:
        handled = false;
    }
    if (!handled) return;
    event.preventDefault();
    if (event.key !== 'Home') {
      offset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
  });
  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(elements.stage);
  window.addEventListener('resize', resizeRenderer);
}

function animate(frameTime) {
  requestAnimationFrame(animate);
  const deltaSeconds = Math.min(Math.max((frameTime - lastFrameTime) / 1000, 0), 0.1);
  lastFrameTime = frameTime;
  if (playing) {
    currentTime = Math.min(duration, currentTime + deltaSeconds);
    evaluateScene();
    if (currentTime >= duration - TIME_EPSILON) {
      currentTime = duration;
      setPlaying(false);
      evaluateScene();
      setSceneStatus(`Playback complete · ${formatTime(duration)} s`, 'success');
    }
  }
  controls.update();
  renderer.render(scene, camera);
}
