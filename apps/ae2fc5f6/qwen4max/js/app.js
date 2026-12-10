import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ARENA_HALF,
  MAX_QUEUE,
  defaultStep,
  makeSnapshot,
  normalizeHeading,
  stepEndPose,
  stepLeavesArena,
  validateSnapshot,
  validateStep,
} from './queue-core.js';

const STORAGE_KEY = 'robot-queue-studio:v1';
const MOVE_SPEED = 2.2;
const TURN_SPEED = 170;
const MAX_TRAIL_POINTS = 4000;
const DEFAULT_QUEUE = [
  { type: 'move', distance: 2 },
  { type: 'turn', degrees: 90 },
  { type: 'jump', distance: 1 },
  { type: 'move', distance: 3 },
];

const state = {
  queue: DEFAULT_QUEUE.map((step) => ({ ...step })),
  robot: { x: 0, z: 0, heading: 0 },
  playing: false,
  playIndex: 0,
  anim: null,
  userTouched: false,
};

const elements = {
  container: document.getElementById('scene-container'),
  queueList: document.getElementById('queue-list'),
  queueCount: document.getElementById('queue-count'),
  status: document.getElementById('status'),
  play: document.getElementById('btn-play'),
  reset: document.getElementById('btn-reset'),
  sample: document.getElementById('btn-sample'),
  save: document.getElementById('btn-save'),
  load: document.getElementById('btn-load'),
  fileInput: document.getElementById('file-input'),
  appendForm: document.getElementById('append-form'),
  appendType: document.getElementById('append-type'),
  appendButton: document.getElementById('btn-append'),
  poseX: document.getElementById('pose-x'),
  poseZ: document.getElementById('pose-z'),
  poseHeading: document.getElementById('pose-heading'),
};

function setStatus(message, kind = 'info') {
  elements.status.textContent = message;
  elements.status.className = `status status-${kind}`;
}

function markTouched() {
  state.userTouched = true;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);
scene.fog = new THREE.Fog(0x0b0e14, 24, 46);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 120);
camera.position.set(7.5, 8.5, 9.5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
elements.container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.4, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 4;
controls.maxDistance = 26;
controls.maxPolarAngle = 1.45;

scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x0b0e14, 0.85));
const sun = new THREE.DirectionalLight(0xfff1de, 2.1);
sun.position.set(6, 11, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -8;
sun.shadow.camera.right = 8;
sun.shadow.camera.top = 8;
sun.shadow.camera.bottom = -8;
sun.shadow.bias = -0.0004;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x35c7dd, 0.55);
rim.position.set(-7, 5, -6);
scene.add(rim);

function buildArena() {
  const arena = new THREE.Group();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF * 2 + 0.4, ARENA_HALF * 2 + 0.4),
    new THREE.MeshStandardMaterial({ color: 0x10151f, roughness: 0.92, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  arena.add(floor);

  const grid = new THREE.GridHelper(ARENA_HALF * 2, ARENA_HALF * 2, 0x3d5a80, 0x22304a);
  grid.position.y = 0.01;
  arena.add(grid);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b2433,
    roughness: 0.7,
    metalness: 0.25,
  });
  const glowMaterial = new THREE.MeshStandardMaterial({
    color: 0x0e3a44,
    emissive: 0x35c7dd,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });
  const wallLength = ARENA_HALF * 2 + 0.6;
  const wallHeight = 0.55;
  const wallThickness = 0.24;
  const offsets = [
    { x: 0, z: ARENA_HALF + wallThickness / 2, rot: 0 },
    { x: 0, z: -ARENA_HALF - wallThickness / 2, rot: 0 },
    { x: ARENA_HALF + wallThickness / 2, z: 0, rot: Math.PI / 2 },
    { x: -ARENA_HALF - wallThickness / 2, z: 0, rot: Math.PI / 2 },
  ];
  for (const offset of offsets) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(wallLength, wallHeight, wallThickness),
      wallMaterial
    );
    wall.position.set(offset.x, wallHeight / 2, offset.z);
    wall.rotation.y = offset.rot;
    wall.castShadow = true;
    wall.receiveShadow = true;
    arena.add(wall);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(wallLength, 0.05, wallThickness + 0.02),
      glowMaterial
    );
    strip.position.set(offset.x, wallHeight + 0.025, offset.z);
    strip.rotation.y = offset.rot;
    arena.add(strip);
  }
  const postMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a3850,
    roughness: 0.5,
    metalness: 0.4,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.9, 12), postMaterial);
      post.position.set(sx * (ARENA_HALF + 0.12), 0.45, sz * (ARENA_HALF + 0.12));
      post.castShadow = true;
      arena.add(post);
    }
  }
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x080b11, roughness: 1 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  arena.add(apron);
  return arena;
}
scene.add(buildArena());

function buildRobot() {
  const robot = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0xcdd6e4, roughness: 0.45, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232b3a, roughness: 0.6, metalness: 0.3 });
  const face = new THREE.MeshStandardMaterial({ color: 0x0d1119, roughness: 0.3, metalness: 0.5 });
  const eye = new THREE.MeshStandardMaterial({
    color: 0x0a2b33,
    emissive: 0x35c7dd,
    emissiveIntensity: 1.6,
  });
  const nose = new THREE.MeshStandardMaterial({
    color: 0xff8a3d,
    emissive: 0xff6a1f,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.5, 0.8), shell);
  body.position.y = 0.52;
  robot.add(body);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.05), eye);
  chest.position.set(0, 0.52, 0.41);
  robot.add(chest);

  for (const side of [-1, 1]) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.92), dark);
    tread.position.set(side * 0.42, 0.17, 0);
    robot.add(tread);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.4, 10), dark);
    arm.position.set(side * 0.44, 0.62, 0.12);
    arm.rotation.x = Math.PI / 2.6;
    robot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), nose);
    hand.position.set(side * 0.44, 0.5, 0.3);
    robot.add(hand);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 12), dark);
  neck.position.y = 0.83;
  robot.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.46), shell);
  head.position.y = 1.06;
  robot.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.05), face);
  visor.position.set(0, 1.08, 0.235);
  robot.add(visor);
  for (const side of [-1, 1]) {
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), eye);
    pupil.position.set(side * 0.11, 1.08, 0.265);
    robot.add(pupil);
  }

  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 16), nose);
  noseCone.rotation.x = Math.PI / 2;
  noseCone.position.set(0, 0.97, 0.36);
  robot.add(noseCone);

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 8), dark);
  antenna.position.set(-0.16, 1.36, -0.1);
  robot.add(antenna);
  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), nose);
  antennaTip.position.set(-0.16, 1.5, -0.1);
  robot.add(antennaTip);

  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.24), nose);
  fin.position.set(0, 0.86, -0.32);
  robot.add(fin);

  robot.traverse((part) => {
    if (part.isMesh) part.castShadow = true;
  });
  return robot;
}
const robotMesh = buildRobot();
scene.add(robotMesh);

const previewGroup = new THREE.Group();
scene.add(previewGroup);
const blockedMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.12, 16, 12),
  new THREE.MeshStandardMaterial({ color: 0xff5d6c, emissive: 0xff2233, emissiveIntensity: 1.1 })
);
blockedMarker.visible = false;
scene.add(blockedMarker);

const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
const trailGeometry = new THREE.BufferGeometry();
trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
trailGeometry.setDrawRange(0, 0);
const trailLine = new THREE.Line(
  trailGeometry,
  new THREE.LineBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.9 })
);
trailLine.frustumCulled = false;
scene.add(trailLine);
let trailCount = 0;

function clearTrail() {
  trailCount = 0;
  trailGeometry.setDrawRange(0, 0);
}

function pushTrailPoint(x, y, z) {
  if (trailCount > 0) {
    const last = (trailCount - 1) * 3;
    const dx = trailPositions[last] - x;
    const dy = trailPositions[last + 1] - y;
    const dz = trailPositions[last + 2] - z;
    if (dx * dx + dy * dy + dz * dz < 0.0006) return;
  }
  if (trailCount >= MAX_TRAIL_POINTS) return;
  const offset = trailCount * 3;
  trailPositions[offset] = x;
  trailPositions[offset + 1] = y;
  trailPositions[offset + 2] = z;
  trailCount += 1;
  trailGeometry.setDrawRange(0, trailCount);
  trailGeometry.attributes.position.needsUpdate = true;
}

function updatePreview() {
  previewGroup.traverse((part) => {
    if (part.isMesh || part.isLine) {
      part.geometry.dispose();
      part.material.dispose();
    }
  });
  previewGroup.clear();
  blockedMarker.visible = false;
  if (state.playing || state.queue.length === 0) return;
  const points = [];
  let pose = { ...state.robot };
  points.push(new THREE.Vector3(pose.x, 0.05, pose.z));
  for (const step of state.queue) {
    if (stepLeavesArena(pose, step)) {
      const end = stepEndPose(pose, step);
      blockedMarker.position.set(end.x, 0.15, end.z);
      blockedMarker.visible = true;
      break;
    }
    if (step.type === 'turn') {
      const startRad = (pose.heading * Math.PI) / 180;
      const sweep = (step.degrees * Math.PI) / 180;
      const segments = Math.max(4, Math.ceil(Math.abs(step.degrees) / 12));
      for (let index = 1; index <= segments; index += 1) {
        const angle = startRad + (sweep * index) / segments;
        points.push(
          new THREE.Vector3(pose.x + Math.sin(angle) * 0.55, 0.05, pose.z + Math.cos(angle) * 0.55)
        );
      }
      points.push(new THREE.Vector3(pose.x, 0.05, pose.z));
    } else if (step.type === 'jump') {
      const end = stepEndPose(pose, step);
      const height = jumpHeight(step.distance);
      const segments = 16;
      for (let index = 1; index <= segments; index += 1) {
        const t = index / segments;
        points.push(
          new THREE.Vector3(
            pose.x + (end.x - pose.x) * t,
            0.05 + 4 * height * t * (1 - t),
            pose.z + (end.z - pose.z) * t
          )
        );
      }
    } else {
      const end = stepEndPose(pose, step);
      points.push(new THREE.Vector3(end.x, 0.05, end.z));
    }
    pose = stepEndPose(pose, step);
  }
  if (points.length < 2) return;
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineDashedMaterial({
    color: 0x35c7dd,
    dashSize: 0.18,
    gapSize: 0.12,
    transparent: true,
    opacity: 0.75,
  });
  const line = new THREE.Line(geometry, material);
  line.computeLineDistances();
  previewGroup.add(line);
  const goal = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.26, 24),
    new THREE.MeshBasicMaterial({ color: 0x35c7dd, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
  );
  goal.rotation.x = -Math.PI / 2;
  goal.position.set(pose.x, 0.03, pose.z);
  previewGroup.add(goal);
}

function jumpHeight(distance) {
  return 0.5 + 0.22 * distance;
}

function applyPose(x, y, z, heading) {
  robotMesh.position.set(x, y, z);
  robotMesh.rotation.y = (heading * Math.PI) / 180;
  elements.poseX.textContent = x.toFixed(2);
  elements.poseZ.textContent = z.toFixed(2);
  elements.poseHeading.textContent = `${Math.round(normalizeHeading(heading))}°`;
}

function refreshRobot() {
  applyPose(state.robot.x, 0, state.robot.z, state.robot.heading);
}

function updateCount() {
  const total = state.queue.length;
  elements.queueCount.textContent = `${total} step${total === 1 ? '' : 's'}`;
}

function clearRowHighlights() {
  for (const row of elements.queueList.children) {
    row.classList.remove('step-active', 'step-error');
  }
}

function renderQueue() {
  elements.queueList.textContent = '';
  if (state.queue.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'queue-empty';
    empty.textContent = 'Queue is empty — append a step to begin.';
    elements.queueList.appendChild(empty);
  }
  state.queue.forEach((step, index) => {
    const row = document.createElement('li');
    row.className = 'step-row';
    row.dataset.index = String(index);

    const badge = document.createElement('span');
    badge.className = 'step-index';
    badge.textContent = String(index + 1);
    row.appendChild(badge);

    const typeSelect = document.createElement('select');
    typeSelect.setAttribute('aria-label', `Step ${index + 1} type`);
    for (const type of ['move', 'turn', 'jump']) {
      const option = document.createElement('option');
      option.value = type;
      option.textContent = type;
      typeSelect.appendChild(option);
    }
    typeSelect.value = step.type;
    typeSelect.addEventListener('change', () => {
      markTouched();
      state.queue[index] = defaultStep(typeSelect.value);
      renderQueue();
      updatePreview();
    });
    row.appendChild(typeSelect);

    const valueWrap = document.createElement('span');
    valueWrap.className = 'step-value';
    const valueInput = document.createElement('input');
    valueInput.type = 'number';
    valueInput.step = step.type === 'turn' ? '15' : '0.5';
    valueInput.value = String(step.type === 'turn' ? step.degrees : step.distance);
    valueInput.setAttribute(
      'aria-label',
      `Step ${index + 1} ${step.type === 'turn' ? 'degrees' : 'distance'}`
    );
    valueInput.addEventListener('input', () => {
      markTouched();
      const parsed = Number(valueInput.value);
      const candidate =
        step.type === 'turn'
          ? { type: 'turn', degrees: parsed }
          : { type: step.type, distance: parsed };
      const result = validateStep(candidate);
      if (result.ok && valueInput.value.trim() !== '') {
        state.queue[index] = result.step;
        row.classList.remove('step-invalid', 'step-error');
      } else {
        row.classList.add('step-invalid');
      }
      updatePreview();
    });
    valueWrap.appendChild(valueInput);
    const unit = document.createElement('span');
    unit.className = 'step-unit';
    unit.textContent = step.type === 'turn' ? '°' : 'm';
    valueWrap.appendChild(unit);
    row.appendChild(valueWrap);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'step-remove';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `Remove step ${index + 1}`);
    remove.addEventListener('click', () => {
      markTouched();
      state.queue.splice(index, 1);
      renderQueue();
      updatePreview();
      setStatus(`Removed step ${index + 1}.`, 'info');
    });
    row.appendChild(remove);

    elements.queueList.appendChild(row);
  });
  updateCount();
  setEditingEnabled(!state.playing);
}

function setEditingEnabled(enabled) {
  for (const control of elements.queueList.querySelectorAll('select, input, button')) {
    control.disabled = !enabled;
  }
  for (const control of [
    elements.reset,
    elements.sample,
    elements.save,
    elements.load,
    elements.appendType,
    elements.appendButton,
  ]) {
    control.disabled = !enabled;
  }
}

function easeInOut(t) {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

function beginStep(now) {
  clearRowHighlights();
  if (state.playIndex >= state.queue.length) {
    finishPlayback(`Queue complete — ${state.queue.length} steps executed.`, 'success');
    return;
  }
  const step = state.queue[state.playIndex];
  if (stepLeavesArena(state.robot, step)) {
    const row = elements.queueList.children[state.playIndex];
    if (row) row.classList.add('step-error');
    finishPlayback(
      `Step ${state.playIndex + 1} (${step.type}) would exit the arena bounds. ` +
        'Playback stopped at the last valid pose.',
      'error'
    );
    return;
  }
  const row = elements.queueList.children[state.playIndex];
  if (row) {
    row.classList.add('step-active');
    row.scrollIntoView({ block: 'nearest' });
  }
  const from = { ...state.robot };
  const to = stepEndPose(from, step);
  let duration;
  if (step.type === 'turn') duration = Math.max(0.18, Math.abs(step.degrees) / TURN_SPEED);
  else if (step.type === 'jump') duration = 0.55 + step.distance * 0.13;
  else duration = Math.max(0.15, step.distance / MOVE_SPEED);
  state.anim = { step, from, to, start: now, duration: duration * 1000 };
}

function finishPlayback(message, kind) {
  state.playing = false;
  state.anim = null;
  elements.play.textContent = '▶ Play';
  elements.play.classList.remove('is-playing');
  setEditingEnabled(true);
  refreshRobot();
  updatePreview();
  if (message) setStatus(message, kind);
}

function startPlayback() {
  markTouched();
  if (state.playing) {
    finishPlayback('Playback stopped.', 'info');
    return;
  }
  if (state.queue.length === 0) {
    setStatus('Queue is empty — append a step before playing.', 'error');
    return;
  }
  const invalidRow = elements.queueList.querySelector('.step-invalid');
  if (invalidRow) {
    const index = Number(invalidRow.dataset.index) + 1;
    invalidRow.classList.add('step-error');
    setStatus(`Step ${index} has an invalid value. Fix it before playing.`, 'error');
    return;
  }
  for (let index = 0; index < state.queue.length; index += 1) {
    const result = validateStep(state.queue[index]);
    if (!result.ok) {
      setStatus(`Step ${index + 1}: ${result.error}.`, 'error');
      return;
    }
  }
  clearTrail();
  pushTrailPoint(state.robot.x, 0.04, state.robot.z);
  state.playing = true;
  state.playIndex = 0;
  elements.play.textContent = '■ Stop';
  elements.play.classList.add('is-playing');
  setEditingEnabled(false);
  updatePreview();
  setStatus(`Playing ${state.queue.length} steps…`, 'info');
  beginStep(performance.now());
}

function tick(now) {
  requestAnimationFrame(tick);
  controls.update();
  if (state.playing && state.anim) {
    const anim = state.anim;
    const t = Math.min(1, (now - anim.start) / anim.duration);
    if (anim.step.type === 'turn') {
      const heading = anim.from.heading + anim.step.degrees * easeInOut(t);
      applyPose(anim.from.x, 0, anim.from.z, heading);
    } else {
      const blend = anim.step.type === 'jump' ? t : easeInOut(t);
      const x = anim.from.x + (anim.to.x - anim.from.x) * blend;
      const z = anim.from.z + (anim.to.z - anim.from.z) * blend;
      const y =
        anim.step.type === 'jump' ? 4 * jumpHeight(anim.step.distance) * t * (1 - t) : 0;
      applyPose(x, y, z, anim.from.heading);
      pushTrailPoint(x, 0.04 + y, z);
    }
    if (t >= 1) {
      state.robot = { ...anim.to };
      state.anim = null;
      refreshRobot();
      state.playIndex += 1;
      beginStep(now);
    }
  }
  renderer.render(scene, camera);
}

function applySnapshot(snapshot, message) {
  state.queue = snapshot.queue.map((step) => ({ ...step }));
  state.robot = { ...snapshot.robot };
  clearTrail();
  renderQueue();
  refreshRobot();
  updatePreview();
  setStatus(message, 'success');
}

function stopPlaybackQuietly() {
  if (state.playing) finishPlayback(null, 'info');
}

elements.play.addEventListener('click', startPlayback);

elements.reset.addEventListener('click', () => {
  markTouched();
  stopPlaybackQuietly();
  state.robot = { x: 0, z: 0, heading: 0 };
  clearTrail();
  clearRowHighlights();
  refreshRobot();
  updatePreview();
  setStatus('Robot reset to the origin. Queue kept.', 'info');
});

elements.appendForm.addEventListener('submit', (event) => {
  event.preventDefault();
  markTouched();
  if (state.queue.length >= MAX_QUEUE) {
    setStatus(`Queue is full (${MAX_QUEUE} steps max).`, 'error');
    return;
  }
  const step = defaultStep(elements.appendType.value);
  state.queue.push(step);
  renderQueue();
  updatePreview();
  setStatus(`Appended ${step.type} as step ${state.queue.length}.`, 'info');
  elements.queueList.lastElementChild?.scrollIntoView({ block: 'nearest' });
});

elements.sample.addEventListener('click', async () => {
  markTouched();
  try {
    const response = await fetch('./fixtures/iq-sample.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = validateSnapshot(await response.json());
    if (!result.ok) throw new Error(result.error);
    stopPlaybackQuietly();
    applySnapshot(result.snapshot, 'Sample queue loaded from fixtures/iq-sample.json.');
  } catch (error) {
    setStatus(`Could not load sample: ${error.message}. State unchanged.`, 'error');
  }
});

elements.save.addEventListener('click', () => {
  markTouched();
  const snapshot = makeSnapshot(state.queue, state.robot);
  const json = JSON.stringify(snapshot, null, 2);
  let stored = true;
  try {
    localStorage.setItem(STORAGE_KEY, json);
  } catch {
    stored = false;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'robot-queue.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  setStatus(
    stored
      ? 'Saved to browser storage and downloaded robot-queue.json.'
      : 'Downloaded robot-queue.json (browser storage unavailable).',
    stored ? 'success' : 'info'
  );
});

elements.load.addEventListener('click', () => {
  markTouched();
  elements.fileInput.click();
});

elements.fileInput.addEventListener('change', async () => {
  const file = elements.fileInput.files?.[0];
  elements.fileInput.value = '';
  if (!file) return;
  markTouched();
  let result;
  try {
    result = validateSnapshot(JSON.parse(await file.text()));
  } catch (error) {
    setStatus(`Load rejected: ${error.message}. State unchanged.`, 'error');
    return;
  }
  if (!result.ok) {
    setStatus(`Load rejected: ${result.error}. State unchanged.`, 'error');
    return;
  }
  stopPlaybackQuietly();
  applySnapshot(result.snapshot, `Loaded ${result.snapshot.queue.length} steps from ${file.name}.`);
});

function resize() {
  const width = elements.container.clientWidth;
  const height = elements.container.clientHeight;
  if (width === 0 || height === 0) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(elements.container);
resize();

async function init() {
  renderQueue();
  refreshRobot();
  updatePreview();
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const result = validateSnapshot(JSON.parse(stored));
      if (result.ok && !state.userTouched) {
        applySnapshot(result.snapshot, 'Restored your last saved session.');
        return;
      }
    }
  } catch {}
  try {
    const response = await fetch('./fixtures/iq-sample.json');
    if (!response.ok) return;
    const result = validateSnapshot(await response.json());
    if (result.ok && !state.userTouched && !state.playing) {
      state.queue = result.snapshot.queue;
      state.robot = result.snapshot.robot;
      renderQueue();
      refreshRobot();
      updatePreview();
      setStatus('Sample queue ready — press Play to run it.', 'info');
    }
  } catch {}
}

init();
requestAnimationFrame(tick);
