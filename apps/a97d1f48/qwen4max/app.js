import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PALETTE = [
  { name: 'amber', hex: '#f6b73c' },
  { name: 'coral', hex: '#ff7a6b' },
  { name: 'sky', hex: '#5bc0ff' },
  { name: 'lilac', hex: '#b49aff' },
  { name: 'ice', hex: '#c9e9ff' },
  { name: 'mint', hex: '#6fe3b1' },
];

const RIBBON_COUNT = 24;
const SEGMENTS = 32;
const SEED = 0x5eed;
const UP = new THREE.Vector3(0, 1, 0);
const ORBIT_TARGET = new THREE.Vector3(0, 0, 0);
const DEFAULT_DIRECTION = new THREE.Vector3(1, 0.68, 1.12).normalize();

const host = document.getElementById('canvas-host');
const stage = document.querySelector('.stage');
const idForm = document.getElementById('id-form');
const idInput = document.getElementById('ribbon-id');
const idError = document.getElementById('id-error');
const selectionEmpty = document.getElementById('selection-empty');
const selectionDetails = document.getElementById('selection-details');
const selectionState = document.getElementById('selection-state');
const selectedIdLabel = document.getElementById('selected-id');
const selectedColorDot = document.getElementById('selected-color-dot');
const selectedColorLabel = document.getElementById('selected-color');
const selectedLengthLabel = document.getElementById('selected-length');
const selectedVerticesLabel = document.getElementById('selected-vertices');
const paletteButtons = [...document.querySelectorAll('.palette-btn')];
const clearColorsButton = document.getElementById('clear-colors');
const inspectToggle = document.getElementById('inspect-toggle');
const inspectHint = document.getElementById('inspect-hint');
const resetCameraButton = document.getElementById('reset-camera');
const viewLabel = document.getElementById('view-label');
const viewDot = document.getElementById('view-dot');
const objectCount = document.getElementById('object-count');
const hoverBadge = document.getElementById('hover-badge');
const toast = document.getElementById('toast');

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function formatId(id) {
  return String(id).padStart(2, '0');
}

function buildRibbon(id, random) {
  const index = id - 1;
  const lane = (index - (RIBBON_COUNT - 1) / 2) * 0.64;
  const phase = random() * Math.PI * 2;
  const twistPhase = random() * Math.PI * 2;
  const amplitude = 1.05 + random() * 0.65;
  const frequency = 1.55 + random() * 0.5;
  const baseY = (index % 4 - 1.5) * 0.42 + (random() - 0.5) * 0.3;
  const width = 0.28 + random() * 0.16;
  const points = [];

  for (let step = 0; step <= SEGMENTS; step += 1) {
    const t = step / SEGMENTS;
    const x = (t - 0.5) * 18;
    const y = baseY
      + amplitude * Math.sin(t * Math.PI * 2 * frequency + phase)
      + 0.35 * Math.sin(t * Math.PI * 4 + phase * 0.7);
    const z = lane
      + 0.9 * Math.sin(t * Math.PI * 2 + phase)
      + 0.35 * Math.cos(t * Math.PI * 3 + twistPhase);
    points.push(new THREE.Vector3(x, y, z));
  }

  let length = 0;
  for (let step = 1; step < points.length; step += 1) {
    length += points[step].distanceTo(points[step - 1]);
  }

  const positions = new Float32Array(points.length * 2 * 3);
  const edgePositions = new Float32Array(SEGMENTS * 4 * 3);
  const indices = [];
  const leftPoints = [];
  const rightPoints = [];

  for (let step = 0; step < points.length; step += 1) {
    const previous = points[Math.max(0, step - 1)];
    const next = points[Math.min(points.length - 1, step + 1)];
    const tangent = next.clone().sub(previous).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    const t = step / SEGMENTS;
    const twist = 0.55 * Math.sin(t * Math.PI * 2 + twistPhase)
      + 0.25 * Math.sin(t * Math.PI * 4 + phase);
    const offset = side.multiplyScalar(Math.cos(twist) * width * 0.5)
      .add(normal.multiplyScalar(Math.sin(twist) * width * 0.5));
    const left = points[step].clone().sub(offset);
    const right = points[step].clone().add(offset);
    leftPoints.push(left);
    rightPoints.push(right);
    positions.set([left.x, left.y, left.z, right.x, right.y, right.z], step * 6);

    if (step < SEGMENTS) {
      const a = step * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  for (let step = 0; step < SEGMENTS; step += 1) {
    const leftA = leftPoints[step];
    const leftB = leftPoints[step + 1];
    const rightA = rightPoints[step];
    const rightB = rightPoints[step + 1];
    edgePositions.set([
      leftA.x, leftA.y, leftA.z, leftB.x, leftB.y, leftB.z,
      rightA.x, rightA.y, rightA.z, rightB.x, rightB.y, rightB.z,
    ], step * 12);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const colorIndex = index % PALETTE.length;
  const material = new THREE.MeshStandardMaterial({
    color: PALETTE[colorIndex].hex,
    emissive: PALETTE[colorIndex].hex,
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.ribbonId = id;

  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });
  const edge = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  edge.visible = false;

  const group = new THREE.Group();
  group.add(mesh, edge);

  const box = new THREE.Box3().setFromPoints(points).expandByScalar(width);
  const center = box.getCenter(new THREE.Vector3());

  return { id, points, length, width, colorIndex, mesh, edge, group, box, center };
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(host.clientWidth, host.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.setAttribute('aria-label', 'Interactive 3D ribbon field');
renderer.domElement.style.touchAction = 'none';
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0e141c');
scene.fog = new THREE.FogExp2('#0e141c', 0.008);

const hemisphere = new THREE.HemisphereLight(0xcfe0ff, 0x1a2030, 2.1);
const keyLight = new THREE.DirectionalLight(0xffffff, 2.8);
keyLight.position.set(6, 12, 8);
const fillLight = new THREE.DirectionalLight(0x8fb4ff, 1.4);
fillLight.position.set(-9, 5, -7);
scene.add(hemisphere, keyLight, fillLight);

const grid = new THREE.GridHelper(34, 34, 0x2b394a, 0x1b2531);
grid.position.y = -3.4;
grid.material.transparent = true;
grid.material.opacity = 0.55;
scene.add(grid);

const random = createRandom(SEED);
const ribbons = [];
for (let id = 1; id <= RIBBON_COUNT; id += 1) {
  const ribbon = buildRibbon(id, random);
  ribbons.push(ribbon);
  scene.add(ribbon.group);
}

const camera = new THREE.PerspectiveCamera(40, host.clientWidth / host.clientHeight, 0.1, 200);
const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
let activeCamera = camera;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 12;
controls.maxDistance = 70;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.copy(ORBIT_TARGET);

let selectedId = null;
let hoverId = null;
let inspectActive = false;
let savedOrbit = null;
let toastTimer = null;
let toastHideTimer = null;
let pointerDown = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function getRibbon(id) {
  return ribbons[id - 1];
}

function defaultDistance() {
  const aspect = host.clientWidth / Math.max(1, host.clientHeight);
  if (aspect < 1) return 36;
  if (aspect < 1.35) return 31;
  return 28;
}

function updateHighlights() {
  for (const ribbon of ribbons) {
    const isSelected = ribbon.id === selectedId;
    const isHovered = ribbon.id === hoverId;
    const color = PALETTE[ribbon.colorIndex];
    ribbon.mesh.material.color.set(color.hex);
    ribbon.mesh.material.emissive.set(color.hex);
    ribbon.mesh.material.emissiveIntensity = isSelected ? 0.5 : isHovered ? 0.26 : 0;
    ribbon.edge.visible = isSelected || isHovered;
    ribbon.edge.material.opacity = isSelected ? 0.95 : 0.55;
    ribbon.edge.material.color.set(isSelected ? 0xffffff : 0xdfe9f5);
  }
}

function updateViewUI() {
  viewLabel.textContent = inspectActive
    ? `Inspect · Ribbon #${formatId(selectedId)}`
    : 'Perspective · Orbit';
  viewDot.classList.toggle('inspect', inspectActive);
  objectCount.textContent = inspectActive ? '1' : String(RIBBON_COUNT);
  inspectToggle.setAttribute('aria-pressed', String(inspectActive));
  stage.classList.toggle('inspecting', inspectActive);
}

function updateSelectionUI() {
  const ribbon = selectedId ? getRibbon(selectedId) : null;
  idInput.value = ribbon ? String(ribbon.id) : '';
  selectionEmpty.hidden = Boolean(ribbon);
  selectionDetails.hidden = !ribbon;
  selectionState.textContent = ribbon ? 'Active' : 'None';
  selectionState.classList.toggle('active', Boolean(ribbon));

  if (ribbon) {
    const color = PALETTE[ribbon.colorIndex];
    selectedIdLabel.textContent = `#${formatId(ribbon.id)}`;
    selectedColorDot.style.background = color.hex;
    selectedColorLabel.textContent = color.name;
    selectedLengthLabel.textContent = `${ribbon.length.toFixed(2)} u`;
    selectedVerticesLabel.textContent = String(ribbon.points.length);
    inspectToggle.disabled = false;
    inspectHint.textContent = inspectActive
      ? 'Press I or toggle to exit.'
      : 'Isolate and frame this ribbon.';
  } else {
    inspectToggle.disabled = true;
    inspectHint.textContent = 'Select a ribbon to isolate it.';
  }

  for (const button of paletteButtons) {
    const index = PALETTE.findIndex((entry) => entry.name === button.dataset.color);
    button.disabled = !ribbon;
    const active = Boolean(ribbon && ribbon.colorIndex === index);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  window.clearTimeout(toastHideTimer);
  toast.textContent = message;
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('visible'));
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('visible');
    toastHideTimer = window.setTimeout(() => { toast.hidden = true; }, 200);
  }, 1800);
}

function hideHoverBadge() {
  hoverBadge.hidden = true;
}

function showHoverBadge(id, clientX, clientY) {
  const stageRect = stage.getBoundingClientRect();
  hoverBadge.textContent = `Ribbon #${formatId(id)}`;
  hoverBadge.hidden = false;
  const left = Math.min(
    Math.max(8, clientX - stageRect.left + 14),
    stageRect.width - hoverBadge.offsetWidth - 8,
  );
  const top = Math.min(
    Math.max(8, clientY - stageRect.top + 14),
    stageRect.height - hoverBadge.offsetHeight - 8,
  );
  hoverBadge.style.left = `${left}px`;
  hoverBadge.style.top = `${top}px`;
}

function frameSelectedRibbon() {
  const ribbon = getRibbon(selectedId);
  if (!ribbon) return;
  const aspect = host.clientWidth / Math.max(1, host.clientHeight);
  const direction = new THREE.Vector3(0, 0.42, 1).normalize();
  orthoCamera.position.copy(ribbon.center).addScaledVector(direction, 30);
  orthoCamera.up.copy(UP);
  orthoCamera.lookAt(ribbon.center);
  orthoCamera.updateMatrixWorld();

  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(orthoCamera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(orthoCamera.quaternion);
  let maxX = 0;
  let maxY = 0;
  for (const point of ribbon.points) {
    const relative = point.clone().sub(ribbon.center);
    maxX = Math.max(maxX, Math.abs(relative.dot(right)));
    maxY = Math.max(maxY, Math.abs(relative.dot(up)));
  }
  const halfWidth = Math.max(maxX * 1.22, 2);
  const halfHeight = Math.max(maxY * 1.55, halfWidth / aspect, 2);
  orthoCamera.left = -halfHeight * aspect;
  orthoCamera.right = halfHeight * aspect;
  orthoCamera.top = halfHeight;
  orthoCamera.bottom = -halfHeight;
  orthoCamera.updateProjectionMatrix();
}

function applyInspectVisibility() {
  for (const ribbon of ribbons) {
    ribbon.group.visible = !inspectActive || ribbon.id === selectedId;
  }
  grid.visible = !inspectActive;
}

function enterInspect() {
  if (!selectedId || inspectActive) return;
  savedOrbit = {
    position: camera.position.clone(),
    target: controls.target.clone(),
  };
  inspectActive = true;
  controls.enabled = false;
  applyInspectVisibility();
  frameSelectedRibbon();
  activeCamera = orthoCamera;
  updateViewUI();
  updateSelectionUI();
  updateHighlights();
  showToast('Inspect mode · orthographic side view');
}

function exitInspect(restoreOrbit = true) {
  if (!inspectActive) return;
  inspectActive = false;
  controls.enabled = true;
  applyInspectVisibility();
  activeCamera = camera;
  if (restoreOrbit && savedOrbit) {
    camera.position.copy(savedOrbit.position);
    controls.target.copy(savedOrbit.target);
    controls.update();
  }
  savedOrbit = null;
  updateViewUI();
  updateSelectionUI();
  updateHighlights();
}

function toggleInspect() {
  if (!selectedId) return;
  if (inspectActive) {
    exitInspect();
    showToast('Orbit view restored');
  } else {
    enterInspect();
  }
}

function selectRibbon(id) {
  if (!Number.isInteger(id) || id < 1 || id > RIBBON_COUNT) return;
  selectedId = id;
  hoverId = null;
  hideHoverBadge();
  if (inspectActive) {
    applyInspectVisibility();
    frameSelectedRibbon();
  }
  updateSelectionUI();
  updateViewUI();
  updateHighlights();
}

function clearSelection() {
  selectedId = null;
  hoverId = null;
  hideHoverBadge();
  if (inspectActive) exitInspect();
  updateSelectionUI();
  updateViewUI();
  updateHighlights();
}

function resetCamera() {
  if (inspectActive) exitInspect(false);
  camera.position.copy(DEFAULT_DIRECTION).multiplyScalar(defaultDistance()).add(ORBIT_TARGET);
  controls.target.copy(ORBIT_TARGET);
  camera.lookAt(ORBIT_TARGET);
  controls.update();
  showToast('Camera reset');
}

function showIdError(message) {
  idError.textContent = message;
  idError.hidden = false;
  idInput.setAttribute('aria-invalid', 'true');
}

function hideIdError() {
  idError.hidden = true;
  idError.textContent = '';
  idInput.removeAttribute('aria-invalid');
}

function pickRibbon(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, activeCamera);
  const meshes = ribbons.filter((ribbon) => ribbon.group.visible).map((ribbon) => ribbon.mesh);
  const hits = raycaster.intersectObjects(meshes, false);
  return hits.length ? hits[0].object.userData.ribbonId : null;
}

idForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const raw = idInput.value.trim();
  const value = Number(raw);
  if (raw === '' || !Number.isInteger(value) || value < 1 || value > RIBBON_COUNT) {
    showIdError(`Enter an integer from 1 to ${RIBBON_COUNT}.`);
    return;
  }
  hideIdError();
  selectRibbon(value);
  showToast(`Selected ribbon #${formatId(value)}`);
});

idInput.addEventListener('input', hideIdError);

for (const button of paletteButtons) {
  button.addEventListener('click', () => {
    if (!selectedId) return;
    const index = PALETTE.findIndex((entry) => entry.name === button.dataset.color);
    if (index < 0) return;
    const ribbon = getRibbon(selectedId);
    ribbon.colorIndex = index;
    updateHighlights();
    updateSelectionUI();
    showToast(`Ribbon #${formatId(selectedId)} → ${PALETTE[index].name}`);
  });
}

clearColorsButton.addEventListener('click', () => {
  for (const ribbon of ribbons) {
    ribbon.colorIndex = (ribbon.id - 1) % PALETTE.length;
  }
  updateHighlights();
  updateSelectionUI();
  showToast('Default palette restored');
});

inspectToggle.addEventListener('click', toggleInspect);
resetCameraButton.addEventListener('click', resetCamera);

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (document.activeElement === idInput) idInput.blur();
    clearSelection();
    return;
  }
  if (event.key !== 'i' && event.key !== 'I') return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
  if (!selectedId) return;
  event.preventDefault();
  toggleInspect();
});

renderer.domElement.addEventListener('pointermove', (event) => {
  const id = pickRibbon(event.clientX, event.clientY);
  if (id !== hoverId) {
    hoverId = id;
    updateHighlights();
  }
  if (id) {
    showHoverBadge(id, event.clientX, event.clientY);
    renderer.domElement.style.cursor = 'pointer';
  } else {
    hideHoverBadge();
    renderer.domElement.style.cursor = inspectActive ? 'default' : 'grab';
  }
});

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown = { x: event.clientX, y: event.clientY };
  if (!inspectActive) renderer.domElement.style.cursor = 'grabbing';
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || event.button !== 0) {
    pointerDown = null;
    return;
  }
  const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (distance > 6) return;
  const id = pickRibbon(event.clientX, event.clientY);
  if (id) {
    selectRibbon(id);
  } else {
    clearSelection();
  }
});

renderer.domElement.addEventListener('pointerleave', () => {
  pointerDown = null;
  hoverId = null;
  hideHoverBadge();
  updateHighlights();
  renderer.domElement.style.cursor = inspectActive ? 'default' : 'grab';
});

function handleResize() {
  const width = host.clientWidth;
  const height = host.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (inspectActive) frameSelectedRibbon();
}

const resizeObserver = new ResizeObserver(handleResize);
resizeObserver.observe(host);
window.addEventListener('resize', handleResize);

resetCamera();
updateSelectionUI();
updateViewUI();
updateHighlights();
renderer.setAnimationLoop(() => {
  if (controls.enabled) controls.update();
  renderer.render(scene, activeCamera);
});
