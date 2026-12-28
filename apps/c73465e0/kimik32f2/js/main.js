import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { WorldManager } from './world.js';
import { STORAGE_KEY, serializeObject3D, validateSnapshot } from './serialization.js';
import { SketchBoard } from './sketch2d.js';

const worldViewport = document.getElementById('world-viewport');
const sketchViewport = document.getElementById('sketch-viewport');
const sketchCanvas = document.getElementById('sketch-canvas');
const worldUI = document.getElementById('world-ui');
const sketchUI = document.getElementById('sketch-ui');
const statusEl = document.getElementById('world-status');
const objectsListEl = document.getElementById('objects-list');
const objectCountPill = document.getElementById('object-count-pill');
const transformModeBadge = document.getElementById('transform-mode-badge');
const toastEl = document.getElementById('toast');

let activeTab = 'threejs';
let toastTimer = null;

function showToast(text, duration = 2600) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, duration);
}

function onStatus(state, text) {
  statusEl.dataset.state = state;
  statusEl.textContent = text;
}

// Renderer (scene graph and persistence also work if WebGL is unavailable)
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.72;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  worldViewport.appendChild(renderer.domElement);
} catch (err) {
  console.warn('[Vibe Draw] WebGL renderer could not be created:', err.message);
  worldViewport.style.background = 'linear-gradient(180deg, #bfe0ff 0%, #e6f2ff 60%, #f1f5f9 100%)';
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdcebf7);
scene.fog = new THREE.Fog(0xdcebf7, 55, 175);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1500);
camera.position.set(8.5, 6.2, 11);

const envObjects = new Set();
function markEnv(obj) {
  envObjects.add(obj);
  return obj;
}

// Sky
const sky = markEnv(new Sky());
sky.scale.setScalar(450000);
sky.material.uniforms.turbidity.value = 6;
sky.material.uniforms.rayleigh.value = 1.6;
sky.material.uniforms.mieCoefficient.value = 0.005;
sky.material.uniforms.mieDirectionalG.value = 0.8;
const sunPosition = new THREE.Vector3().setFromSphericalCoords(
  1,
  THREE.MathUtils.degToRad(76),
  THREE.MathUtils.degToRad(150)
);
sky.material.uniforms.sunPosition.value.copy(sunPosition);
scene.add(sky);

// Lighting (environment-only, never saved or exported)
const ambientLight = markEnv(new THREE.AmbientLight(0xffffff, 1.25));
scene.add(ambientLight);

const sunLight = markEnv(new THREE.DirectionalLight(0xfff7eb, 2.6));
sunLight.position.set(10, 15, 7);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 60;
sunLight.shadow.camera.left = -22;
sunLight.shadow.camera.right = 22;
sunLight.shadow.camera.top = 22;
sunLight.shadow.camera.bottom = -22;
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.02;
scene.add(sunLight);

const fillLight = markEnv(new THREE.DirectionalLight(0xa5b4fc, 0.95));
fillLight.position.set(-8, 7, -6);
scene.add(fillLight);

const hemiLight = markEnv(new THREE.HemisphereLight(0xeaf4ff, 0x94a3b8, 0.85));
hemiLight.position.set(0, 10, 0);
scene.add(hemiLight);

// Ground plane for soft shadows
const ground = markEnv(new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.95, metalness: 0 })
));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.015;
ground.receiveShadow = true;
scene.add(ground);

// Infinite-style anti-aliased grid shader
const gridMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    uMinorColor: { value: new THREE.Color('#94a3b8') },
    uMajorColor: { value: new THREE.Color('#475569') },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPosition = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    varying vec3 vWorldPosition;
    uniform vec3 uMinorColor;
    uniform vec3 uMajorColor;
    void main() {
      vec2 coord = vWorldPosition.xz;
      vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
      float minorAlpha = 1.0 - min(min(grid.x, grid.y), 1.0);
      vec2 coord5 = coord / 5.0;
      vec2 grid5 = abs(fract(coord5 - 0.5) - 0.5) / fwidth(coord5);
      float majorAlpha = 1.0 - min(min(grid5.x, grid5.y), 1.0);
      float dist = length(vWorldPosition.xz);
      float fade = 1.0 - smoothstep(20.0, 65.0, dist);
      float alpha = max(minorAlpha * 0.32, majorAlpha * 0.55) * fade;
      vec3 col = mix(uMinorColor, uMajorColor, majorAlpha);
      if (alpha < 0.004) discard;
      gl_FragColor = vec4(col, alpha);
    }
  `,
});
const gridMesh = markEnv(new THREE.Mesh(new THREE.PlaneGeometry(300, 300), gridMaterial));
gridMesh.rotation.x = -Math.PI / 2;
gridMesh.position.y = 0.001;
scene.add(gridMesh);

// Controls
let orbitControls = null;
if (renderer) {
  orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.08;
  orbitControls.target.set(0, 1.2, -0.5);
  orbitControls.maxPolarAngle = Math.PI * 0.495;
  orbitControls.minDistance = 1.5;
  orbitControls.maxDistance = 95;
  orbitControls.update();
}

const transformControls = renderer ? markEnv(new TransformControls(camera, renderer.domElement)) : null;
if (transformControls) {
  transformControls.setSize(0.85);
  transformControls.addEventListener('dragging-changed', (event) => {
    if (orbitControls) orbitControls.enabled = !event.value;
  });
  scene.add(transformControls);
}

const selectionBox = markEnv(new THREE.BoxHelper(new THREE.Object3D(), 0x007bff));
selectionBox.material.depthTest = false;
selectionBox.material.transparent = true;
selectionBox.material.opacity = 0.85;
selectionBox.visible = false;
scene.add(selectionBox);

// World manager
let sketchBoard = null;
const worldManager = new WorldManager({
  scene,
  camera,
  envObjects,
  onStatus,
  onObjectsChanged: () => renderObjectsList(),
  onSelectionChanged: (selected) => {
    renderObjectsList();
    updateTransformBar();
    if (!selected) selectionBox.visible = false;
  },
});
worldManager.transformControls = transformControls;

function updateTransformBar() {
  const labels = { translate: 'Move', rotate: 'Rotate', scale: 'Scale' };
  transformModeBadge.textContent = labels[worldManager.transformMode] || 'Move';
  document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
    const isActive = btn.dataset.mode === worldManager.transformMode;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
}

function renderObjectsList() {
  if (!objectsListEl) return;
  const roots = worldManager.getUserRoots();
  objectCountPill.textContent = String(roots.length);
  objectsListEl.replaceChildren();

  for (const root of roots) {
    const li = document.createElement('li');
    li.className = 'object-item' + (worldManager.selectedObject === root ? ' selected' : '');

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'object-select-btn';
    selectBtn.title = `Select ${root.name || root.type}`;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'object-name-label';
    nameSpan.textContent = root.name || 'Unnamed';

    const tag = document.createElement('span');
    tag.className = 'object-type-tag';
    tag.textContent = root.type === 'Mesh' ? 'Mesh' : root.type === 'Group' ? 'Group' : root.type === 'Object3D' ? 'Obj3D' : root.type;

    selectBtn.append(nameSpan, tag);
    selectBtn.addEventListener('click', () => {
      worldManager.setSelectedObject(root);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'object-remove-btn';
    removeBtn.setAttribute('aria-label', `Delete ${root.name || 'object'}`);
    removeBtn.title = 'Remove from scene';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      worldManager.removeUserObject(root);
    });

    li.append(selectBtn, removeBtn);
    objectsListEl.appendChild(li);
  }
}

// Auto-restore valid snapshots before first frame; corrupt snapshots are rejected cleanly.
worldManager.loadWorld({ autoRestore: true });
renderObjectsList();
updateTransformBar();

// Axis orientation widget (2D canvas, bottom-right)
const axisCanvas = document.getElementById('axis-gizmo');
const axisCtx = axisCanvas.getContext('2d');
const axisVectors = [
  { dir: new THREE.Vector3(1, 0, 0), color: '#ef4444', label: 'X' },
  { dir: new THREE.Vector3(0, 1, 0), color: '#22c55e', label: 'Y' },
  { dir: new THREE.Vector3(0, 0, 1), color: '#3b82f6', label: 'Z' },
];

function drawAxisGizmo() {
  if (!axisCtx || activeTab !== 'threejs') return;
  const w = axisCanvas.width;
  const h = axisCanvas.height;
  axisCtx.clearRect(0, 0, w, h);
  const inv = camera.quaternion.clone().invert();
  const projected = axisVectors.map((axis) => {
    const v = axis.dir.clone().applyQuaternion(inv);
    return { ...axis, x: v.x, y: -v.y, z: v.z };
  });
  projected.sort((a, b) => a.z - b.z);
  const cx = w / 2;
  const cy = h / 2;
  const len = w * 0.32;
  for (const axis of projected) {
    const endX = cx + axis.x * len;
    const endY = cy + axis.y * len;
    axisCtx.strokeStyle = axis.color;
    axisCtx.lineWidth = 3;
    axisCtx.beginPath();
    axisCtx.moveTo(cx, cy);
    axisCtx.lineTo(endX, endY);
    axisCtx.stroke();

    axisCtx.fillStyle = axis.color;
    axisCtx.beginPath();
    axisCtx.arc(endX, endY, 8, 0, Math.PI * 2);
    axisCtx.fill();

    axisCtx.fillStyle = '#ffffff';
    axisCtx.font = 'bold 10px system-ui, sans-serif';
    axisCtx.textAlign = 'center';
    axisCtx.textBaseline = 'middle';
    axisCtx.fillText(axis.label, endX, endY + 0.5);
  }
  axisCtx.fillStyle = '#64748b';
  axisCtx.beginPath();
  axisCtx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  axisCtx.fill();
}

// Raycast selection on click (not drag)
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let downPos = null;

if (renderer) {
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY, time: performance.now() };
  });

  dom.addEventListener('pointerup', (e) => {
    if (!downPos || activeTab !== 'threejs') return;
    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    downPos = null;
    if (moved > 6) return;
    if (transformControls && (transformControls.dragging || transformControls.axis)) return;

    const rect = dom.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);

    const roots = worldManager.getUserRoots();
    const hits = raycaster.intersectObjects(roots, true).filter((hit) => {
      let cur = hit.object;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    });

    if (!hits.length) {
      worldManager.setSelectedObject(null);
      return;
    }

    const hitObject = hits[0].object;
    if (e.shiftKey) {
      worldManager.setSelectedObject(hitObject);
      return;
    }

    let target = hitObject;
    let cur = hitObject;
    while (cur && cur.parent && cur.parent !== scene) {
      if (cur.parent.userData?.isUserCreated === true && cur.parent.type !== 'Object3D') {
        target = cur.parent;
      }
      cur = cur.parent;
    }
    while (target.parent && target.parent !== scene) target = target.parent;
    worldManager.setSelectedObject(target);
  });
}

// Tabs
function normalizeTab(tab) {
  if (tab === 'threejs' || tab === 'world' || tab === '3d' || tab === '3D World') return 'threejs';
  return 'tldraw';
}

function setActiveTab(tab) {
  activeTab = normalizeTab(tab);
  const isWorld = activeTab === 'threejs';

  const tabTldraw = document.getElementById('tab-tldraw');
  const tabThree = document.getElementById('tab-threejs');
  tabTldraw.classList.toggle('active', !isWorld);
  tabTldraw.setAttribute('aria-pressed', String(!isWorld));
  tabThree.classList.toggle('active', isWorld);
  tabThree.setAttribute('aria-pressed', String(isWorld));

  worldUI.hidden = !isWorld;
  sketchUI.hidden = isWorld;
  sketchViewport.hidden = isWorld;
  worldViewport.style.visibility = isWorld ? 'visible' : 'hidden';

  if (sketchBoard) sketchBoard.setVisible(!isWorld);
  if (isWorld) onResize();
  return activeTab;
}

document.getElementById('tab-tldraw').addEventListener('click', () => setActiveTab('tldraw'));
document.getElementById('tab-threejs').addEventListener('click', () => setActiveTab('threejs'));

// Persistence buttons
document.getElementById('save-world-btn').addEventListener('click', () => {
  worldManager.saveWorld();
});

document.getElementById('load-world-btn').addEventListener('click', () => {
  const result = worldManager.loadWorld();
  if (result.ok) showToast(result.message, 2200);
});

document.getElementById('clear-saved-world-btn').addEventListener('click', () => {
  worldManager.clearSavedWorld();
});

// Panel collapse toggle
const togglePanelBtn = document.getElementById('toggle-panel-btn');
const panelExtra = document.getElementById('panel-extra');
togglePanelBtn.addEventListener('click', () => {
  const expanded = togglePanelBtn.getAttribute('aria-expanded') === 'true';
  togglePanelBtn.setAttribute('aria-expanded', String(!expanded));
  panelExtra.hidden = expanded;
});

// Primitives & hierarchies
const PALETTE = [0x007bff, 0x10b981, 0xf59e0b, 0xef4444, 0x8b5cf6, 0x06b6d4, 0xec4899, 0x84cc16];
let placementIndex = 0;

function nextPlacement() {
  const idx = placementIndex++;
  if (idx === 0) return [0, -1.5];
  const ring = Math.floor((idx - 1) / 8) + 1;
  const posInRing = (idx - 1) % 8;
  const angle = (posInRing / 8) * Math.PI * 2 + ring * 0.35;
  const radius = 2.1 * ring;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius - 1.2];
}

function makePrimitive(kind) {
  let geometry;
  let label;
  let yOffset;
  const color = PALETTE[placementIndex % PALETTE.length];

  switch (kind) {
    case 'sphere':
      geometry = new THREE.SphereGeometry(0.65, 32, 24);
      label = 'Sphere';
      yOffset = 0.65;
      break;
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.55, 0.55, 1.25, 32);
      label = 'Cylinder';
      yOffset = 0.625;
      break;
    case 'cone':
      geometry = new THREE.ConeGeometry(0.65, 1.35, 32);
      label = 'Cone';
      yOffset = 0.675;
      break;
    case 'torus':
      geometry = new THREE.TorusGeometry(0.6, 0.22, 16, 48);
      label = 'Torus';
      yOffset = 0.85;
      break;
    case 'capsule':
      geometry = new THREE.CapsuleGeometry(0.45, 0.85, 8, 20);
      label = 'Capsule';
      yOffset = 0.88;
      break;
    case 'cube':
    default:
      geometry = new THREE.BoxGeometry(1, 1, 1);
      label = 'Cube';
      yOffset = 0.5;
      break;
  }

  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.08 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${label} ${++worldManager.addCounter}`;
  mesh.userData = { isUserCreated: true, primitive: kind };
  const [x, z] = nextPlacement();
  mesh.position.set(x, yOffset, z);
  worldManager.addUserObject(mesh, { select: true });
  return mesh;
}

function makeSampleGroup() {
  const group = new THREE.Group();
  const n = ++worldManager.addCounter;
  group.name = `Group ${n}`;
  group.userData = { isUserCreated: true };

  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshStandardMaterial({ color: '#06b6d4', roughness: 0.4 })
  );
  box.name = 'Cyan Box';
  box.position.set(-0.4, 0.3, 0);
  box.userData = { part: 'box' };

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 24, 16),
    new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.35 })
  );
  sphere.name = 'Yellow Sphere';
  sphere.position.set(0.35, 0.3, 0.1);
  sphere.userData = { part: 'sphere' };

  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.28, 0.8),
    new THREE.MeshStandardMaterial({ color: '#84cc16', roughness: 0.45 })
  );
  bar.name = 'Lime Bar';
  bar.position.set(0, 0.85, 0);
  bar.rotation.set(0, 0, Math.PI / 4);
  bar.userData = { part: 'bar' };

  group.add(box, sphere, bar);
  const [x, z] = nextPlacement();
  group.position.set(x, 0.05, z);
  group.rotation.y = (Math.random() - 0.5) * 0.6;
  worldManager.addUserObject(group, { select: true });
  return group;
}

function makeSampleObject3D() {
  const root = new THREE.Object3D();
  const n = ++worldManager.addCounter;
  root.name = `Object3D Root ${n}`;
  root.userData = { isUserCreated: true, hierarchy: true };

  const pivot = new THREE.Object3D();
  pivot.name = 'Pivot Arm';
  pivot.position.set(0.4, 0.5, 0);
  pivot.rotation.set(0, 0.4, 0.25);
  pivot.userData = { role: 'pivot' };

  const innerPivot = new THREE.Object3D();
  innerPivot.name = 'Inner Pivot';
  innerPivot.position.set(0.5, 0.3, 0);

  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: '#a855f7', roughness: 0.25, metalness: 0.2 })
  );
  gem.name = 'Purple Gem';
  gem.position.set(0, 0.25, 0);

  innerPivot.add(gem);
  pivot.add(innerPivot);
  root.add(pivot);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.42, 0.25, 24),
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
  );
  base.name = 'Base Cylinder';
  base.position.set(0, 0.125, 0);
  root.add(base);

  const [x, z] = nextPlacement();
  root.position.set(x, 0, z);
  worldManager.addUserObject(root, { select: true });
  return root;
}

document.querySelectorAll('[data-add]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const kind = btn.dataset.add;
    makePrimitive(kind);
  });
});

document.getElementById('add-group-btn').addEventListener('click', () => {
  makeSampleGroup();
});

document.getElementById('add-object3d-btn').addEventListener('click', () => {
  makeSampleObject3D();
});

document.getElementById('clear-scene-btn').addEventListener('click', () => {
  const count = worldManager.clearUserObjects();
  showToast(count > 0 ? `Cleared ${count} object(s) from scene. Saved snapshot unchanged.` : 'Scene has no user objects to clear.');
});

// Code editor
const codeTextarea = document.getElementById('code-textarea');
document.getElementById('add-code-btn').addEventListener('click', () => {
  const obj = worldManager.addObjectFromCode(codeTextarea.value);
  if (obj) {
    showToast(`Added "${obj.name}" to the 3D world.`);
  } else {
    showToast('Failed to add object. Ensure your code returns a THREE.Object3D.', 3400);
  }
});

document.querySelector('[data-code-template="hierarchy"]').addEventListener('click', () => {
  codeTextarea.value = `const group = new THREE.Group();
group.name = 'Custom Hierarchy';
group.userData = { theme: 'demo', tags: ['group', 'offline'] };

const box = new THREE.Mesh(
  new THREE.BoxGeometry(1.2, 1.2, 1.2),
  new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.1 })
);
box.name = 'Center Box';
box.position.set(0, 0.8, 0);
group.add(box);

const pivot = new THREE.Object3D();
pivot.name = 'Satellite Pivot';
pivot.position.set(0, 1.5, 0);

const ball = new THREE.Mesh(
  new THREE.SphereGeometry(0.35, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0xf472b6 })
);
ball.name = 'Satellite';
ball.position.set(1.4, 0, 0);
pivot.add(ball);
group.add(pivot);

group.position.set(0, 0, -2);
return group;`;
});

// Transform bar & delete
document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    worldManager.setTransformMode(btn.dataset.mode);
  });
});

document.getElementById('delete-selected-btn').addEventListener('click', () => {
  const sel = worldManager.selectedObject;
  if (sel) {
    const name = sel.name || 'object';
    worldManager.removeUserObject(sel);
    showToast(`Deleted "${name}" from scene.`);
  } else {
    showToast('Select an object in the 3D view first to delete it.');
  }
});

// Export glTF
document.getElementById('export-scene-btn').addEventListener('click', () => {
  worldManager.exportScene({ download: true })
    .then((gltf) => {
      if (gltf) showToast('Exported scene.gltf (user-created objects).');
    })
    .catch(() => {
      // Errors are already surfaced via alert/console in exportScene
    });
});

// Keyboard shortcuts
function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (isTypingTarget(document.activeElement) || isTypingTarget(e.target)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (activeTab !== 'threejs') return;

  if (e.key === 'q' || e.key === 'Q') {
    e.preventDefault();
    worldManager.cycleTransformMode();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (worldManager.selectedObject) {
      e.preventDefault();
      worldManager.removeUserObject(worldManager.selectedObject);
    }
  } else if (e.key === 'Escape') {
    worldManager.setSelectedObject(null);
  }
});

// Sketch (2D Canvas tab)
sketchBoard = new SketchBoard({
  canvas: sketchCanvas,
  onMake3D: (model) => {
    worldManager.addUserObject(model, { select: true, position: [0, 0, 0] });
    setActiveTab('threejs');
    showToast(`Created "${model.name}" from your sketch (${model.children.length} capsule meshes).`);
  },
});

document.querySelectorAll('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sketchBoard.setTool(btn.dataset.tool);
    document.querySelectorAll('[data-tool]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  });
});

document.querySelectorAll('.swatch[data-color]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sketchBoard.setColor(btn.dataset.color);
    document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b === btn));
    const penBtn = document.querySelector('[data-tool="pen"]');
    const eraserBtn = document.querySelector('[data-tool="eraser"]');
    if (penBtn && eraserBtn) {
      penBtn.classList.add('active');
      penBtn.setAttribute('aria-pressed', 'true');
      eraserBtn.classList.remove('active');
      eraserBtn.setAttribute('aria-pressed', 'false');
    }
  });
});

document.getElementById('brush-size').addEventListener('input', (e) => {
  sketchBoard.setSize(e.target.value);
});

document.getElementById('sketch-undo-btn').addEventListener('click', () => sketchBoard.undo());
document.getElementById('sketch-clear-btn').addEventListener('click', () => sketchBoard.clear());
document.getElementById('sketch-sample-btn').addEventListener('click', () => sketchBoard.drawSampleSketch());
document.getElementById('make-3d-btn').addEventListener('click', () => {
  const model = sketchBoard.make3D();
  if (!model) {
    showToast('Draw a stroke first (or click Sample), then press Make 3D.', 3200);
  }
});

// Resize & render loop
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.fov = camera.aspect < 0.8 ? 64 : 50;
  camera.updateProjectionMatrix();
  if (renderer) {
    renderer.setSize(w, h);
  }
  if (sketchBoard && activeTab === 'tldraw') sketchBoard.resize();
}

window.addEventListener('resize', onResize);
onResize();

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  void dt;
  lastTime = now;

  if (activeTab === 'threejs' && renderer) {
    if (orbitControls) orbitControls.update();
    const sel = worldManager.selectedObject;
    if (sel && worldManager.isUserObjectInScene(sel)) {
      selectionBox.setFromObject(sel);
      selectionBox.visible = true;
    } else {
      selectionBox.visible = false;
    }
    drawAxisGizmo();
    renderer.render(scene, camera);
  }
}
requestAnimationFrame(animate);

// Public globals (mirrors Vibe Draw's window.__threeScene for external tooling)
window.__threeScene = scene;
window.__threeCamera = camera;
window.__threeRenderer = renderer;
window.THREE = THREE;

const api = {
  THREE,
  scene,
  camera,
  worldManager,
  STORAGE_KEY,
  saveWorld: () => worldManager.saveWorld(),
  loadWorld: () => worldManager.loadWorld(),
  clearSavedWorld: () => worldManager.clearSavedWorld(),
  clearScene: () => worldManager.clearUserObjects(),
  addObject: (obj) => worldManager.addUserObject(obj),
  addObjectFromCode: (code) => worldManager.addObjectFromCode(code),
  exportScene: (options) => worldManager.exportScene(options),
  getStoredObjects: () => worldManager.getStoredObjects(),
  serializeObject3D: (obj) => serializeObject3D(obj),
  validateSnapshot: (snap) => validateSnapshot(snap),
  setActiveTab: (tab) => setActiveTab(tab),
};
window.vibeDraw = api;
window.__vibeDraw = api;
window.saveWorld = api.saveWorld;
window.loadWorld = api.loadWorld;
window.clearSavedWorld = api.clearSavedWorld;
window.addObjectFromCode = api.addObjectFromCode;
