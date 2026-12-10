import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULTS = Object.freeze({
  amplitude: 3.2,
  wavelength: 18,
  phase: 0.85,
  resolution: 48,
});

const TERRAIN_SIZE = 64;
const SEA_SIZE = 72;
const BASE_DEPTH = -10.5;
const DRAG_THRESHOLD = 5;
const NUMERIC_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const dom = {
  canvas: document.querySelector('#scene-canvas'),
  viewport: document.querySelector('#viewport'),
  form: document.querySelector('#terrain-form'),
  fields: [...document.querySelectorAll('#terrain-form input')],
  rebuild: document.querySelector('#rebuild-btn'),
  reset: document.querySelector('#reset-btn'),
  notice: document.querySelector('#validation-message'),
  noticeText: document.querySelector('#validation-text'),
  noticeIcon: document.querySelector('.notice-icon'),
  headerStatus: document.querySelector('#header-status'),
  probePanel: document.querySelector('#probe-panel'),
  probeEmpty: document.querySelector('#probe-empty'),
  probeX: document.querySelector('#probe-x'),
  probeY: document.querySelector('#probe-y'),
  probeZ: document.querySelector('#probe-z'),
  probeStatus: document.querySelector('#probe-status'),
  probeDepth: document.querySelector('#probe-depth'),
  clearProbe: document.querySelector('#clear-probe'),
  viewHintTitle: document.querySelector('#view-hint strong'),
  vertexCount: document.querySelector('#vertex-count'),
  triangleCount: document.querySelector('#triangle-count'),
  normalState: document.querySelector('#normal-state'),
  activeGrid: document.querySelector('#active-grid'),
  meshRevision: document.querySelector('#mesh-revision'),
};

const fieldByName = Object.fromEntries(dom.fields.map((field) => [field.name, field]));
const initialCameraPosition = new THREE.Vector3(52, 40, 58);
const initialTarget = new THREE.Vector3(0, -8, 0);

let currentParams = { ...DEFAULTS };
let buildRevision = 0;
let activeProbe = null;
let pointerStart = null;
let terrainMesh = null;
let terrainWireframe = null;
let probeMarker = null;
let seaGridTexture = null;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061b29);
scene.fog = new THREE.Fog(0x061b29, 105, 230);

const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
camera.position.copy(initialCameraPosition);

const renderer = new THREE.WebGLRenderer({
  canvas: dom.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(initialTarget);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.6;
controls.screenSpacePanning = false;
controls.minDistance = 34;
controls.maxDistance = 180;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

const colorRamp = [
  { at: 0, color: new THREE.Color('#123b5f') },
  { at: 0.27, color: new THREE.Color('#176b7f') },
  { at: 0.52, color: new THREE.Color('#3f9d8d') },
  { at: 0.76, color: new THREE.Color('#a9b982') },
  { at: 1, color: new THREE.Color('#e7c891') },
];

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.91,
  metalness: 0.025,
  side: THREE.DoubleSide,
});

const wireframeMaterial = new THREE.LineBasicMaterial({
  color: 0xb1edfa,
  transparent: true,
  opacity: 0.075,
  depthWrite: false,
});

function addLighting() {
  const hemisphere = new THREE.HemisphereLight(0x9ae0ff, 0x062033, 1.35);
  scene.add(hemisphere);

  const sunlight = new THREE.DirectionalLight(0xfff0d8, 2.35);
  sunlight.position.set(-32, 58, 28);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.left = -58;
  sunlight.shadow.camera.right = 58;
  sunlight.shadow.camera.top = 58;
  sunlight.shadow.camera.bottom = -58;
  sunlight.shadow.camera.near = 1;
  sunlight.shadow.camera.far = 160;
  sunlight.shadow.bias = -0.0006;
  sunlight.shadow.normalBias = 0.025;
  scene.add(sunlight);

  const coolFill = new THREE.DirectionalLight(0x4da9ff, 0.75);
  coolFill.position.set(38, 16, -34);
  scene.add(coolFill);
}

function createSeaGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 256, 256);
  context.strokeStyle = 'rgba(153, 231, 255, 0.34)';
  context.lineWidth = 2;
  context.strokeRect(1, 1, 254, 254);
  context.strokeStyle = 'rgba(153, 231, 255, 0.11)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(128, 0);
  context.lineTo(128, 256);
  context.moveTo(0, 128);
  context.lineTo(256, 128);
  context.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function addSeaLevel() {
  const planeGeometry = new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE);

  const seaSurface = new THREE.Mesh(
    planeGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x56c6ed,
      transparent: true,
      opacity: 0.13,
      roughness: 0.2,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  seaSurface.rotation.x = -Math.PI / 2;
  seaSurface.name = 'sea-level-plane';
  seaSurface.renderOrder = 2;
  scene.add(seaSurface);

  seaGridTexture = createSeaGridTexture();
  const surfaceGrid = new THREE.Mesh(
    planeGeometry.clone(),
    new THREE.MeshBasicMaterial({
      map: seaGridTexture,
      transparent: true,
      opacity: 0.27,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  surfaceGrid.rotation.x = -Math.PI / 2;
  surfaceGrid.position.y = 0.025;
  surfaceGrid.name = 'sea-level-grid';
  surfaceGrid.renderOrder = 3;
  scene.add(surfaceGrid);

  const half = SEA_SIZE / 2;
  const border = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-half, 0.045, -half),
      new THREE.Vector3(half, 0.045, -half),
      new THREE.Vector3(half, 0.045, half),
      new THREE.Vector3(-half, 0.045, half),
    ]),
    new THREE.LineBasicMaterial({ color: 0x7de1f4, transparent: true, opacity: 0.58 }),
  );
  border.name = 'sea-level-border';
  border.renderOrder = 4;
  scene.add(border);
}

function waveElevation(x, z, params) {
  const waveNumber = (Math.PI * 2) / params.wavelength;
  const phase = params.phase;
  const radial = Math.sqrt(x * x + z * z);
  const composite =
    0.58 * Math.sin(waveNumber * x + phase) +
    0.34 * Math.cos(waveNumber * z * 0.82 - phase * 0.65) +
    0.26 * Math.sin(waveNumber * (x + z) * 0.62 + phase * 1.4) +
    0.16 * Math.cos(waveNumber * radial * 1.15 - phase * 0.35) +
    0.08 * Math.sin(waveNumber * 2.15 * x + phase * 0.4) *
      Math.cos(waveNumber * 1.8 * z - phase * 0.9);
  return composite / 1.42;
}

function rampColor(value, target) {
  const clamped = THREE.MathUtils.clamp(value, 0, 1);
  for (let index = 1; index < colorRamp.length; index += 1) {
    const upper = colorRamp[index];
    const lower = colorRamp[index - 1];
    if (clamped <= upper.at) {
      return target.lerpColors(lower.color, upper.color, (clamped - lower.at) / (upper.at - lower.at));
    }
  }
  return target.copy(colorRamp[colorRamp.length - 1].color);
}

function buildTerrainGeometry(params) {
  const resolution = params.resolution;
  const vertexCount = resolution * resolution;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array((resolution - 1) * (resolution - 1) * 6);
  const step = TERRAIN_SIZE / (resolution - 1);
  const half = TERRAIN_SIZE / 2;
  const color = new THREE.Color();

  let positionOffset = 0;
  let uvOffset = 0;
  for (let row = 0; row < resolution; row += 1) {
    const z = -half + row * step;
    for (let column = 0; column < resolution; column += 1) {
      const x = -half + column * step;
      const wave = waveElevation(x, z, params);
      const y = BASE_DEPTH + params.amplitude * wave;

      positions[positionOffset] = x;
      positions[positionOffset + 1] = y;
      positions[positionOffset + 2] = z;

      rampColor((wave + 1) / 2, color);
      colors[positionOffset] = color.r;
      colors[positionOffset + 1] = color.g;
      colors[positionOffset + 2] = color.b;

      uvs[uvOffset] = column / (resolution - 1);
      uvs[uvOffset + 1] = row / (resolution - 1);

      positionOffset += 3;
      uvOffset += 2;
    }
  }

  let indexOffset = 0;
  for (let row = 0; row < resolution - 1; row += 1) {
    for (let column = 0; column < resolution - 1; column += 1) {
      const topLeft = row * resolution + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + resolution;
      const bottomRight = bottomLeft + 1;
      indices[indexOffset] = topLeft;
      indices[indexOffset + 1] = bottomLeft;
      indices[indexOffset + 2] = topRight;
      indices[indexOffset + 3] = topRight;
      indices[indexOffset + 4] = bottomLeft;
      indices[indexOffset + 5] = bottomRight;
      indexOffset += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function replaceTerrain(params) {
  const geometry = buildTerrainGeometry(params);

  if (terrainMesh) {
    scene.remove(terrainMesh);
    terrainMesh.geometry.dispose();
  }
  if (terrainWireframe) {
    scene.remove(terrainWireframe);
    terrainWireframe.geometry.dispose();
  }

  terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
  terrainMesh.name = 'seabed-terrain';
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  terrainWireframe = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), wireframeMaterial);
  terrainWireframe.name = 'seabed-wireframe';
  terrainWireframe.position.y = 0.025;
  terrainWireframe.renderOrder = 1;
  scene.add(terrainWireframe);
}

function createProbeMarker() {
  const group = new THREE.Group();
  group.name = 'probe-marker';
  group.visible = false;

  const beaconMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd28a,
    emissive: 0xff9b37,
    emissiveIntensity: 1.35,
    roughness: 0.35,
    metalness: 0.15,
    depthTest: false,
  });
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc16b,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthTest: false,
  });

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 10, 48), ringMaterial);
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.12;
  halo.renderOrder = 10;

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.4, 12), beaconMaterial);
  stem.position.y = 1.3;
  stem.renderOrder = 10;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 24, 16), beaconMaterial);
  head.position.y = 2.65;
  head.renderOrder = 10;

  const tether = new THREE.Group();
  tether.name = 'probe-tether';
  const tetherLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]),
    new THREE.LineBasicMaterial({ color: 0xffc16b, transparent: true, opacity: 0.5, depthTest: false }),
  );
  tetherLine.renderOrder = 9;
  const surfaceRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 40), ringMaterial.clone());
  surfaceRing.rotation.x = -Math.PI / 2;
  surfaceRing.position.y = 1;
  surfaceRing.material.opacity = 0.72;
  surfaceRing.renderOrder = 10;
  tether.add(tetherLine, surfaceRing);

  group.add(halo, stem, head, tether);
  group.userData.halo = halo;
  group.userData.tether = tether;
  group.userData.surfaceRing = surfaceRing;
  scene.add(group);
  return group;
}

function showNotice(message, type = 'info') {
  dom.notice.className = `notice${type === 'info' ? '' : ` ${type}`}`;
  dom.notice.setAttribute('role', type === 'error' ? 'alert' : 'status');
  dom.noticeIcon.textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
  dom.noticeText.textContent = message;
}

function clearInvalidFields() {
  for (const field of dom.fields) {
    field.closest('.field').classList.remove('is-invalid');
    field.removeAttribute('aria-invalid');
  }
}

function readParameters() {
  const params = {};
  const errors = [];
  let firstInvalid = null;

  for (const field of dom.fields) {
    const label = field.dataset.label;
    const unit = field.dataset.unit ? ` ${field.dataset.unit}` : '';
    const minimum = Number(field.dataset.min);
    const maximum = Number(field.dataset.max);
    const raw = field.value.trim();
    const value = Number(raw);
    let error = '';

    if (!raw || !NUMERIC_PATTERN.test(raw) || !Number.isFinite(value)) {
      error = `${label} must be a numeric value.`;
    } else if (value < minimum || value > maximum) {
      error = `${label} must be between ${minimum} and ${maximum}${unit}.`;
    } else if (field.dataset.integer === 'true' && !Number.isInteger(value)) {
      error = `${label} must be a whole number.`;
    }

    if (error) {
      errors.push(error);
      field.closest('.field').classList.add('is-invalid');
      field.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = field;
    } else {
      params[field.name] = value;
    }
  }

  return { params, errors, firstInvalid };
}

function updateMeshStats() {
  const resolution = currentParams.resolution;
  const vertices = resolution * resolution;
  const triangles = (resolution - 1) * (resolution - 1) * 2;
  dom.vertexCount.textContent = vertices.toLocaleString('en-US');
  dom.triangleCount.textContent = triangles.toLocaleString('en-US');
  dom.normalState.textContent = 'Recomputed';
  dom.activeGrid.textContent = `${resolution} × ${resolution}`;
  dom.meshRevision.textContent = String(buildRevision).padStart(2, '0');
  document.body.dataset.build = String(buildRevision);
}

function formatCoordinate(value) {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} m`;
}

function clearProbe() {
  activeProbe = null;
  if (probeMarker) probeMarker.visible = false;
  dom.probePanel.classList.remove('has-probe');
  dom.probeX.textContent = '—';
  dom.probeY.textContent = '—';
  dom.probeZ.textContent = '—';
  dom.probeStatus.textContent = 'Awaiting selection';
  dom.probeDepth.textContent = 'Depth —';
  dom.clearProbe.disabled = true;
  dom.viewHintTitle.textContent = 'Click terrain to probe';
  dom.headerStatus.textContent = 'Mesh live';
  document.body.dataset.probe = 'none';
}

function setProbe(index, point) {
  const worldPoint = terrainMesh.localToWorld(point.clone());
  probeMarker.position.copy(worldPoint);
  probeMarker.userData.tether.scale.y = Math.max(-worldPoint.y, 0.1);
  probeMarker.visible = true;

  activeProbe = {
    index,
    x: worldPoint.x,
    y: worldPoint.y,
    z: worldPoint.z,
  };

  dom.probePanel.classList.add('has-probe');
  dom.probeX.textContent = formatCoordinate(worldPoint.x);
  dom.probeY.textContent = formatCoordinate(worldPoint.y);
  dom.probeZ.textContent = formatCoordinate(worldPoint.z);
  dom.probeStatus.textContent = `Vertex #${index} selected`;
  dom.probeDepth.textContent = `Depth ${Math.max(0, -worldPoint.y).toFixed(2)} m`;
  dom.clearProbe.disabled = false;
  dom.viewHintTitle.textContent = 'Probe locked · click to move';
  dom.headerStatus.textContent = 'Probe locked';
  document.body.dataset.probe = 'active';
}

function nearestVertex(geometry, localPoint) {
  const positions = geometry.attributes.position;
  let bestIndex = 0;
  let bestDistance = Infinity;

  for (let index = 0; index < positions.count; index += 1) {
    const dx = positions.getX(index) - localPoint.x;
    const dy = positions.getY(index) - localPoint.y;
    const dz = positions.getZ(index) - localPoint.z;
    const distance = dx * dx + dy * dy + dz * dz;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }

  return {
    index: bestIndex,
    point: new THREE.Vector3(
      positions.getX(bestIndex),
      positions.getY(bestIndex),
      positions.getZ(bestIndex),
    ),
  };
}

function probeAt(clientX, clientY) {
  if (!terrainMesh) return;
  const rect = renderer.domElement.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;

  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  const intersections = raycaster.intersectObject(terrainMesh, false);
  if (intersections.length === 0) return;

  const localPoint = terrainMesh.worldToLocal(intersections[0].point.clone());
  const nearest = nearestVertex(terrainMesh.geometry, localPoint);
  setProbe(nearest.index, nearest.point);
}

function rebuild() {
  clearInvalidFields();
  const { params, errors, firstInvalid } = readParameters();

  if (errors.length > 0) {
    showNotice(`Validation failed: ${errors.join(' ')}`, 'error');
    dom.headerStatus.textContent = 'Mesh preserved';
    firstInvalid?.focus();
    return false;
  }

  currentParams = { ...params };
  clearProbe();
  replaceTerrain(currentParams);
  buildRevision += 1;
  updateMeshStats();
  showNotice(`Terrain rebuilt · ${dom.vertexCount.textContent} vertices · normals recomputed · probe cleared.`, 'success');
  dom.headerStatus.textContent = 'Mesh live';
  return true;
}

function reset() {
  for (const [name, value] of Object.entries(DEFAULTS)) {
    fieldByName[name].value = String(value);
  }
  clearInvalidFields();

  currentParams = { ...DEFAULTS };
  clearProbe();
  replaceTerrain(currentParams);
  buildRevision += 1;
  updateMeshStats();

  const wasDamping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(initialCameraPosition);
  controls.target.copy(initialTarget);
  controls.update();
  controls.enableDamping = wasDamping;

  showNotice('Defaults restored · terrain rebuilt and probe cleared.', 'success');
  dom.headerStatus.textContent = 'Mesh live';
}

function resize() {
  const width = Math.max(1, dom.viewport.clientWidth);
  const height = Math.max(1, dom.viewport.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = width < 700 ? 52 : 46;
  camera.updateProjectionMatrix();
}

function bindEvents() {
  dom.form.addEventListener('submit', (event) => {
    event.preventDefault();
    rebuild();
  });
  dom.reset.addEventListener('click', reset);
  dom.clearProbe.addEventListener('click', clearProbe);

  for (const field of dom.fields) {
    field.addEventListener('input', () => {
      field.closest('.field').classList.remove('is-invalid');
      field.removeAttribute('aria-invalid');
      if (dom.notice.classList.contains('error')) {
        showNotice('Parameters changed. Click Rebuild to apply.', 'info');
      }
    });
  }

  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    pointerStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    };
  });

  renderer.domElement.addEventListener('pointerup', (event) => {
    if (!pointerStart || event.pointerId !== pointerStart.id) return;
    const start = pointerStart;
    pointerStart = null;
    const travel = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    const elapsed = performance.now() - start.time;
    if (event.button === 0 && travel <= DRAG_THRESHOLD && elapsed < 800) {
      probeAt(event.clientX, event.clientY);
    }
  });

  renderer.domElement.addEventListener('pointercancel', () => {
    pointerStart = null;
  });

  window.addEventListener('resize', resize);
  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(dom.viewport);
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  if (seaGridTexture) {
    seaGridTexture.offset.x = (seaGridTexture.offset.x + 0.00035) % 1;
    seaGridTexture.offset.y = (seaGridTexture.offset.y + 0.00016) % 1;
  }
  if (activeProbe && probeMarker) {
    const pulse = 1 + 0.09 * Math.sin(now * 0.004);
    probeMarker.userData.halo.scale.set(pulse, pulse, pulse);
    probeMarker.userData.surfaceRing.material.opacity = 0.58 + 0.22 * (0.5 + 0.5 * Math.sin(now * 0.004));
  }
  controls.update();
  renderer.render(scene, camera);
}

addLighting();
addSeaLevel();
probeMarker = createProbeMarker();
replaceTerrain(currentParams);
buildRevision = 1;
updateMeshStats();
clearProbe();
bindEvents();
resize();
requestAnimationFrame(animate);

window.seabedSurvey = {
  scene,
  camera,
  renderer,
  controls,
  rebuild,
  reset,
  clearProbe,
  get mesh() { return terrainMesh; },
  get params() { return { ...currentParams }; },
  get probe() { return activeProbe ? { ...activeProbe } : null; },
};
