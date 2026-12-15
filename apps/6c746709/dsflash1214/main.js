import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TAU = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const TERRAIN_SIZE = 12;
const HALF_SIZE = TERRAIN_SIZE / 2;
const BASE_ELEVATION = -2.25;
const RELIEF_FACTOR = 0.75;
const SKIRT_BOTTOM = -4.15;
const DRAG_THRESHOLD = 6;
const PROBE_BEACON_ELEVATION = 1;

const DEFAULTS = Object.freeze({
  amplitude: 1.15,
  wavelength: 2.6,
  phase: 45,
  resolution: 96,
});

const DEFAULT_TEXT = Object.freeze({
  amplitude: '1.15',
  wavelength: '2.60',
  phase: '45',
  resolution: '96',
});

const FIELD_RULES = Object.freeze({
  amplitude: {
    label: 'Amplitude',
    min: 0.2,
    max: 2.2,
    unit: 'm',
    integer: false,
  },
  wavelength: {
    label: 'Wavelength',
    min: 1.2,
    max: 6,
    unit: 'm',
    integer: false,
  },
  phase: {
    label: 'Phase',
    min: 0,
    max: 360,
    unit: '°',
    integer: false,
  },
  resolution: {
    label: 'Grid resolution',
    min: 32,
    max: 160,
    unit: 'cells',
    integer: true,
  },
});

const FIELD_KEYS = Object.keys(FIELD_RULES);

const COLOR_STOPS = [
  { t: 0, color: new THREE.Color(0x082431) },
  { t: 0.32, color: new THREE.Color(0x0d3e4c) },
  { t: 0.58, color: new THREE.Color(0x146b6c) },
  { t: 0.8, color: new THREE.Color(0x4ea58e) },
  { t: 1, color: new THREE.Color(0xc9d2a4) },
];

const SKIRT_TOP_COLOR = new THREE.Color(0x0b2b35);
const SKIRT_BOTTOM_COLOR = new THREE.Color(0x031017);
const colorScratch = new THREE.Color();

const elements = {
  app: document.getElementById('app'),
  form: document.getElementById('terrain-form'),
  feedback: document.getElementById('form-feedback'),
  feedbackText: document.getElementById('form-feedback-text'),
  resetButton: document.getElementById('reset-button'),
  viewport: document.getElementById('viewport'),
  canvas: document.getElementById('scene-canvas'),
  fallback: document.getElementById('webgl-fallback'),
  probeCard: document.getElementById('probe-card'),
  probeTitle: document.getElementById('probe-title'),
  probeHint: document.getElementById('probe-hint'),
  probeId: document.getElementById('probe-id'),
  probeX: document.getElementById('probe-x'),
  probeY: document.getElementById('probe-y'),
  probeZ: document.getElementById('probe-z'),
  probeGrid: document.getElementById('probe-grid'),
  probeDepth: document.getElementById('probe-depth'),
  legendDeep: document.getElementById('legend-deep'),
  legendShallow: document.getElementById('legend-shallow'),
  statGrid: document.getElementById('stat-grid'),
  statVerts: document.getElementById('stat-verts'),
};

const inputs = {};
const fields = {};
const errorElements = {};

FIELD_KEYS.forEach((key) => {
  inputs[key] = document.getElementById(key);
  fields[key] = document.querySelector(`[data-field="${key}"]`);
  errorElements[key] = document.getElementById(`${key}-error`);
});

let scene;
let camera;
let renderer;
let controls;
let waterMaterial;
let terrainMesh;
let terrainGrid;
let terrainOutline;
let terrainSkirt;
let probeMarker;
let probeCore;
let probePulse;
let probeBeacon;
let probeBeam;
let probeSurfaceRing;
let marineSnow;

let currentTerrain = null;
let activeProbe = null;
let sceneReady = false;
let hasFramedScene = false;
let elapsed = 0;

const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const activePointers = new Set();
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let pointerDown = null;
let multiTouchGesture = false;

init();

function init() {
  bindFormEvents();
  bindPointerEvents();

  try {
    initScene();
    sceneReady = true;
    rebuildTerrain({ ...DEFAULTS });
    resizeRenderer();
    applyHomeView();
    renderer.setAnimationLoop(renderFrame);
    document.body.dataset.sceneReady = 'true';
  } catch (error) {
    showFallback(error);
  }
}

function initScene() {
  renderer = new THREE.WebGLRenderer({
    canvas: elements.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x061922, 22, 46);

  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 90);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.78;
  controls.panSpeed = 0.72;
  controls.minDistance = 9;
  controls.maxDistance = 40;
  controls.minPolarAngle = 0.2;
  controls.maxPolarAngle = 1.42;
  controls.target.set(0, -1.45, 0);

  createLights();
  createWaterPlane();
  createMarineSnow();
  createSurveyFloor();
  createTerrainObjects();
  createProbeMarker();

  if ('ResizeObserver' in window) {
    const resizeObserver = new ResizeObserver(resizeRenderer);
    resizeObserver.observe(elements.viewport);
  }
  window.addEventListener('resize', resizeRenderer, { passive: true });
}

function createLights() {
  const hemisphere = new THREE.HemisphereLight(0x9de3e8, 0x04131b, 1.55);
  scene.add(hemisphere);

  const compactDisplay = window.matchMedia('(max-width: 720px)').matches;
  const keyLight = new THREE.DirectionalLight(0xe6fdff, 2.65);
  keyLight.position.set(7.5, 12, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(compactDisplay ? 1024 : 2048, compactDisplay ? 1024 : 2048);
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 8.5;
  keyLight.shadow.camera.bottom = -8.5;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 34;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.035;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x4fc9d3, 0.95);
  fillLight.position.set(-9, 4.5, -7);
  scene.add(fillLight);

  const warmLight = new THREE.PointLight(0xffb468, 28, 26, 2);
  warmLight.position.set(6.5, 1.2, -5);
  scene.add(warmLight);
}

function createWaterPlane() {
  const geometry = new THREE.PlaneGeometry(15.6, 15.6, 72, 72);
  geometry.rotateX(-Math.PI / 2);

  waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(0x0b4352) },
      uShallowColor: { value: new THREE.Color(0x48cbc3) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPosition;
      varying vec2 vSurfaceUv;

      void main() {
        vec3 displaced = position;
        float swell = sin(position.x * 0.72 + position.z * 0.48 + uTime * 0.65) * 0.026
                    + sin(position.x * -0.58 + position.z * 1.08 - uTime * 0.5) * 0.018;
        displaced.y += swell;
        vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
        vWorldPosition = worldPosition.xyz;
        vSurfaceUv = uv;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      varying vec3 vWorldPosition;
      varying vec2 vSurfaceUv;

      void main() {
        vec2 p = vWorldPosition.xz;
        float waveA = sin(p.x * 1.18 + p.y * 0.68 + uTime * 0.62);
        float waveB = sin(p.x * -0.54 + p.y * 1.62 - uTime * 0.47);
        float waveC = sin((p.x + p.y) * 2.35 + uTime * 0.84);
        float ripple = 0.5 + 0.5 * (waveA * 0.48 + waveB * 0.32 + waveC * 0.20);
        float crest = smoothstep(0.58, 0.96, ripple);
        float glint = smoothstep(0.86, 0.995, ripple);
        vec2 gridDistance = abs(fract(p + 0.5) - 0.5);
        float grid = 1.0 - smoothstep(0.006, 0.022, min(gridDistance.x, gridDistance.y));
        float borderCoord = max(abs(vSurfaceUv.x - 0.5), abs(vSurfaceUv.y - 0.5)) * 2.0;
        float border = smoothstep(0.986, 0.998, borderCoord);
        float highlight = clamp(crest * 0.42 + grid * 0.40 + border * 0.8 + glint * 0.25, 0.0, 1.0);
        vec3 color = mix(uDeepColor, uShallowColor, highlight);
        color += vec3(0.16, 0.21, 0.19) * glint;
        float alpha = 0.09 + crest * 0.11 + grid * 0.13 + border * 0.32 + glint * 0.08;
        gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.68));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const water = new THREE.Mesh(geometry, waterMaterial);
  water.renderOrder = 2;
  scene.add(water);
}

function createMarineSnow() {
  const count = 150;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const colorLow = new THREE.Color(0x5fb6b4);
  const colorHigh = new THREE.Color(0xd9ffff);
  let seed = 11939;

  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let index = 0; index < count; index += 1) {
    const offset = index * 3;
    positions[offset] = (random() - 0.5) * 16.4;
    positions[offset + 1] = -3.4 + random() * 7.8;
    positions[offset + 2] = (random() - 0.5) * 16.4;
    colorScratch.copy(colorLow).lerp(colorHigh, random());
    colors[offset] = colorScratch.r;
    colors[offset + 1] = colorScratch.g;
    colors[offset + 2] = colorScratch.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.04,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  marineSnow = new THREE.Points(geometry, material);
  scene.add(marineSnow);
}

function createSurveyFloor() {
  const floorGrid = new THREE.PolarGridHelper(10.4, 16, 5, 64, 0x2c6c74, 0x153a42);
  floorGrid.position.y = SKIRT_BOTTOM - 0.12;
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.34;
  floorGrid.material.depthWrite = false;
  scene.add(floorGrid);
}

function createTerrainObjects() {
  const bumpTexture = createSedimentTexture(renderer.capabilities.getMaxAnisotropy());
  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
    bumpMap: bumpTexture,
    bumpScale: 0.06,
  });

  terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMaterial);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;

  terrainGrid = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      color: 0x8cefe5,
      transparent: true,
      opacity: 0.085,
      depthWrite: false,
      toneMapped: false,
    })
  );
  terrainGrid.renderOrder = 1;

  terrainOutline = new THREE.LineLoop(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({
      color: 0x9cf6ec,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    })
  );
  terrainOutline.renderOrder = 1;

  terrainSkirt = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.03,
      side: THREE.DoubleSide,
    })
  );
  terrainSkirt.castShadow = true;
  terrainSkirt.receiveShadow = true;

  scene.add(terrainSkirt, terrainMesh, terrainGrid, terrainOutline);
}

function createSedimentTexture(anisotropy) {
  const size = 256;
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = size;
  textureCanvas.height = size;
  const context = textureCanvas.getContext('2d');
  const image = context.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const grain = Math.sin(x * 0.17 + y * 0.11) * 0.1 + Math.sin(x * 0.43 - y * 0.29) * 0.06;
      const ripple = Math.sin(x * 0.19 + y * 0.07) * 0.08;
      const value = Math.max(0, Math.min(255, Math.round(128 + (grain + ripple) * 120)));
      image.data[offset] = value;
      image.data[offset + 1] = value;
      image.data[offset + 2] = value;
      image.data[offset + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 7);
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = Math.min(anisotropy, 4);
  return texture;
}

function createProbeMarker() {
  probeMarker = new THREE.Group();
  probeMarker.visible = false;

  const amberMaterial = new THREE.MeshBasicMaterial({ color: 0xffc45d, toneMapped: false, fog: false });
  probeCore = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 12), amberMaterial);
  probeCore.position.y = 0.12;
  probeMarker.add(probeCore);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc45d,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.255, 40), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.07;
  ring.renderOrder = 5;
  probeMarker.add(ring);

  const pulseMaterial = new THREE.MeshBasicMaterial({
    color: 0xffcf7a,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
  });
  probePulse = new THREE.Mesh(new THREE.RingGeometry(0.225, 0.275, 48), pulseMaterial);
  probePulse.rotation.x = -Math.PI / 2;
  probePulse.position.y = 0.065;
  probePulse.renderOrder = 6;
  probeMarker.add(probePulse);

  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc45d,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  probeBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 8), beamMaterial);
  probeBeam.renderOrder = 1;
  probeMarker.add(probeBeam);

  probeBeacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe0a0, toneMapped: false, fog: false })
  );
  probeMarker.add(probeBeacon);

  const surfaceRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xd9fff8,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  probeSurfaceRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.013, 8, 48), surfaceRingMaterial);
  probeSurfaceRing.rotation.x = Math.PI / 2;
  probeSurfaceRing.renderOrder = 4;
  probeMarker.add(probeSurfaceRing);

  scene.add(probeMarker);
}

function evaluateHeight(x, z, parameters) {
  const waveNumber = TAU / parameters.wavelength;
  const phase = parameters.phase * DEG_TO_RAD;
  const warp = Math.sin(x * 0.34 + z * 0.21 + phase * 0.35) * 0.55;
  const primary = Math.sin(waveNumber * (x * 0.86 + z * 0.5) + phase + warp);
  const secondary =
    Math.sin(waveNumber * 1.72 * (-x * 0.42 + z * 0.91) - phase * 0.72 + warp * 0.75) * 0.34;
  const cross = Math.cos(waveNumber * 0.52 * (x * 0.62 - z * 0.78) + phase * 0.25) * 0.076;
  const ridge =
    (Math.abs(Math.sin(waveNumber * 0.83 * (x * 0.52 + z * 0.85) - phase * 0.28 + warp * 0.3)) - 0.5) *
    0.26;
  const raw = primary * 0.58 + secondary + cross + ridge;
  const shaped = Math.tanh(raw * 1.15) / Math.tanh(1.15);
  return BASE_ELEVATION + shaped * parameters.amplitude * RELIEF_FACTOR;
}

function sampleTerrainColor(heightRatio, target) {
  for (let index = 1; index < COLOR_STOPS.length; index += 1) {
    const previous = COLOR_STOPS[index - 1];
    const next = COLOR_STOPS[index];

    if (heightRatio <= next.t) {
      const local = THREE.MathUtils.clamp(
        (heightRatio - previous.t) / (next.t - previous.t),
        0,
        1
      );
      return target.copy(previous.color).lerp(next.color, local);
    }
  }

  return target.copy(COLOR_STOPS[COLOR_STOPS.length - 1].color);
}

function buildSurfaceGeometry(parameters) {
  const resolution = parameters.resolution;
  const rowCount = resolution + 1;
  const vertexCount = rowCount * rowCount;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint16Array(resolution * resolution * 6);
  const relief = parameters.amplitude * RELIEF_FACTOR;
  const minPossible = BASE_ELEVATION - relief;
  const maxPossible = BASE_ELEVATION + relief;
  const span = maxPossible - minPossible;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let row = 0; row < rowCount; row += 1) {
    const z = -HALF_SIZE + (row / resolution) * TERRAIN_SIZE;

    for (let column = 0; column < rowCount; column += 1) {
      const x = -HALF_SIZE + (column / resolution) * TERRAIN_SIZE;
      const y = evaluateHeight(x, z, parameters);
      const vertexIndex = row * rowCount + column;
      const positionOffset = vertexIndex * 3;
      const uvOffset = vertexIndex * 2;

      positions[positionOffset] = x;
      positions[positionOffset + 1] = y;
      positions[positionOffset + 2] = z;
      uvs[uvOffset] = column / resolution;
      uvs[uvOffset + 1] = row / resolution;

      sampleTerrainColor((y - minPossible) / span, colorScratch);
      colors[positionOffset] = colorScratch.r;
      colors[positionOffset + 1] = colorScratch.g;
      colors[positionOffset + 2] = colorScratch.b;

      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  let indexOffset = 0;
  for (let row = 0; row < resolution; row += 1) {
    for (let column = 0; column < resolution; column += 1) {
      const topLeft = row * rowCount + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + rowCount;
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
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    positions,
    minY,
    maxY,
    vertexCount,
  };
}

function buildGridGeometry(positions, resolution) {
  const rowCount = resolution + 1;
  const segmentCount = 2 * rowCount * resolution;
  const linePositions = new Float32Array(segmentCount * 2 * 3);
  let cursor = 0;

  const addSegment = (startIndex, endIndex) => {
    const start = startIndex * 3;
    const end = endIndex * 3;
    linePositions[cursor] = positions[start];
    linePositions[cursor + 1] = positions[start + 1] + 0.012;
    linePositions[cursor + 2] = positions[start + 2];
    linePositions[cursor + 3] = positions[end];
    linePositions[cursor + 4] = positions[end + 1] + 0.012;
    linePositions[cursor + 5] = positions[end + 2];
    cursor += 6;
  };

  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < resolution; column += 1) {
      const index = row * rowCount + column;
      addSegment(index, index + 1);
    }
  }

  for (let column = 0; column < rowCount; column += 1) {
    for (let row = 0; row < resolution; row += 1) {
      const index = row * rowCount + column;
      addSegment(index, index + rowCount);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  return geometry;
}

function buildOutlineGeometry(positions, resolution) {
  const rowCount = resolution + 1;
  const perimeter = [];

  for (let column = 0; column < resolution; column += 1) perimeter.push(column);
  for (let row = 0; row < resolution; row += 1) perimeter.push(row * rowCount + resolution);
  for (let column = resolution; column > 0; column -= 1) perimeter.push(resolution * rowCount + column);
  for (let row = resolution; row > 0; row -= 1) perimeter.push(row * rowCount);

  const outlinePositions = new Float32Array(perimeter.length * 3);

  perimeter.forEach((vertexIndex, index) => {
    const source = vertexIndex * 3;
    const target = index * 3;
    outlinePositions[target] = positions[source];
    outlinePositions[target + 1] = positions[source + 1] + 0.018;
    outlinePositions[target + 2] = positions[source + 2];
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));
  return geometry;
}

function buildSkirtGeometry(positions, resolution) {
  const rowCount = resolution + 1;
  const skirtPositions = [];
  const skirtColors = [];
  const skirtIndices = [];
  const sideIndices = [
    Array.from({ length: rowCount }, (_, column) => column),
    Array.from({ length: rowCount }, (_, row) => row * rowCount + resolution),
    Array.from({ length: rowCount }, (_, index) => resolution * rowCount + (resolution - index)),
    Array.from({ length: rowCount }, (_, index) => (resolution - index) * rowCount),
  ];

  const colorSpan = BASE_ELEVATION + 2 - SKIRT_BOTTOM;

  const pushSkirtColor = (y) => {
    const heightRatio = THREE.MathUtils.clamp((y - SKIRT_BOTTOM) / colorSpan, 0, 1);
    colorScratch.copy(SKIRT_BOTTOM_COLOR).lerp(SKIRT_TOP_COLOR, heightRatio * 0.9);
    skirtColors.push(colorScratch.r, colorScratch.g, colorScratch.b);
  };

  sideIndices.forEach((side) => {
    const baseVertex = skirtPositions.length / 3;

    side.forEach((vertexIndex) => {
      const offset = vertexIndex * 3;
      const x = positions[offset];
      const y = positions[offset + 1];
      const z = positions[offset + 2];

      skirtPositions.push(x, y, z);
      pushSkirtColor(y);
      skirtPositions.push(x, SKIRT_BOTTOM, z);
      pushSkirtColor(SKIRT_BOTTOM);
    });

    for (let index = 0; index < resolution; index += 1) {
      const topA = baseVertex + index * 2;
      const bottomA = topA + 1;
      const topB = topA + 2;
      const bottomB = topA + 3;
      skirtIndices.push(topA, bottomA, bottomB, topA, bottomB, topB);
    }
  });

  const bottomBase = skirtPositions.length / 3;
  const bottomCorners = [
    [-HALF_SIZE, SKIRT_BOTTOM, -HALF_SIZE],
    [HALF_SIZE, SKIRT_BOTTOM, -HALF_SIZE],
    [HALF_SIZE, SKIRT_BOTTOM, HALF_SIZE],
    [-HALF_SIZE, SKIRT_BOTTOM, HALF_SIZE],
  ];

  bottomCorners.forEach((corner) => {
    skirtPositions.push(corner[0], corner[1], corner[2]);
    pushSkirtColor(SKIRT_BOTTOM);
  });

  skirtIndices.push(
    bottomBase,
    bottomBase + 1,
    bottomBase + 2,
    bottomBase,
    bottomBase + 2,
    bottomBase + 3
  );

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
  geometry.setIndex(skirtIndices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function rebuildTerrain(parameters) {
  const normalized = {
    amplitude: Number(parameters.amplitude),
    wavelength: Number(parameters.wavelength),
    phase: Number(parameters.phase),
    resolution: Number(parameters.resolution),
  };

  currentTerrain = {
    params: normalized,
    minY: null,
    maxY: null,
    vertexCount: Math.pow(normalized.resolution + 1, 2),
  };

  if (sceneReady) {
    const surface = buildSurfaceGeometry(normalized);
    terrainMesh.geometry.dispose();
    terrainMesh.geometry = surface.geometry;

    const gridGeometry = buildGridGeometry(surface.positions, normalized.resolution);
    terrainGrid.geometry.dispose();
    terrainGrid.geometry = gridGeometry;

    const outlineGeometry = buildOutlineGeometry(surface.positions, normalized.resolution);
    terrainOutline.geometry.dispose();
    terrainOutline.geometry = outlineGeometry;

    const skirtGeometry = buildSkirtGeometry(surface.positions, normalized.resolution);
    terrainSkirt.geometry.dispose();
    terrainSkirt.geometry = skirtGeometry;

    currentTerrain.minY = surface.minY;
    currentTerrain.maxY = surface.maxY;
    currentTerrain.vertexCount = surface.vertexCount;
  }

  clearProbe();
  updateModelReadouts(currentTerrain);
}

function updateModelReadouts(terrain) {
  const resolution = terrain.params.resolution;
  elements.statGrid.textContent = `${resolution} × ${resolution}`;
  elements.statVerts.textContent = terrain.vertexCount.toLocaleString('en-US');
  elements.legendDeep.textContent = Number.isFinite(terrain.minY) ? `${terrain.minY.toFixed(2)} m` : '—';
  elements.legendShallow.textContent = Number.isFinite(terrain.maxY)
    ? `${terrain.maxY.toFixed(2)} m`
    : '—';
}

function clearProbe() {
  activeProbe = null;

  if (probeMarker) {
    probeMarker.visible = false;
  }

  elements.probeCard.classList.remove('is-active');
  elements.probeCard.dataset.active = 'false';
  elements.probeTitle.textContent = 'No active probe';
  elements.probeHint.textContent = 'Click the seabed to lock a probe to the nearest vertex.';
  elements.probeId.hidden = true;
  elements.probeX.textContent = '—';
  elements.probeY.textContent = '—';
  elements.probeZ.textContent = '—';
  elements.probeGrid.textContent = 'Grid —';
  elements.probeDepth.textContent = 'Depth —';
}

function showProbeResult(probe) {
  activeProbe = probe;

  const beamHeight = PROBE_BEACON_ELEVATION - probe.y;
  probeMarker.position.set(probe.x, probe.y, probe.z);
  probeMarker.visible = true;
  probeBeam.scale.y = beamHeight;
  probeBeam.position.y = beamHeight / 2;
  probeBeacon.position.y = beamHeight;
  probeSurfaceRing.position.y = -probe.y + 0.025;
  probePulse.scale.setScalar(1);
  probePulse.material.opacity = 0.55;

  elements.probeCard.classList.add('is-active');
  elements.probeCard.dataset.active = 'true';
  elements.probeTitle.textContent = 'Seabed vertex locked';
  elements.probeHint.textContent = 'Marker snapped to the nearest terrain vertex.';
  elements.probeId.hidden = false;
  elements.probeX.textContent = formatCoordinate(probe.x);
  elements.probeY.textContent = formatCoordinate(probe.y);
  elements.probeZ.textContent = formatCoordinate(probe.z);
  elements.probeGrid.textContent = `Vertex ${probe.column} · ${probe.row}`;
  elements.probeDepth.textContent = `Depth ${Math.abs(probe.y).toFixed(2)} m`;
}

function formatCoordinate(value) {
  const normalized = Math.abs(value) < 0.005 ? 0 : value;
  return normalized.toFixed(2);
}

function probeFromClientPoint(clientX, clientY) {
  if (!sceneReady || !terrainMesh.geometry.attributes.position) return;

  const bounds = renderer.domElement.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;

  pointerNdc.x = ((clientX - bounds.left) / bounds.width) * 2 - 1;
  pointerNdc.y = -((clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  const intersections = raycaster.intersectObject(terrainMesh, false);
  if (!intersections.length) return;

  const hitPoint = intersections[0].point;
  const positionAttribute = terrainMesh.geometry.attributes.position;
  const positionArray = positionAttribute.array;
  let nearestIndex = -1;
  let nearestDistance = Infinity;

  for (let index = 0; index < positionAttribute.count; index += 1) {
    const offset = index * 3;
    const dx = positionArray[offset] - hitPoint.x;
    const dy = positionArray[offset + 1] - hitPoint.y;
    const dz = positionArray[offset + 2] - hitPoint.z;
    const distance = dx * dx + dy * dy + dz * dz;

    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  if (nearestIndex < 0) return;

  const offset = nearestIndex * 3;
  const rowCount = currentTerrain.params.resolution + 1;
  showProbeResult({
    index: nearestIndex,
    column: nearestIndex % rowCount,
    row: Math.floor(nearestIndex / rowCount),
    x: positionArray[offset],
    y: positionArray[offset + 1],
    z: positionArray[offset + 2],
  });
}

function bindPointerEvents() {
  elements.canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    activePointers.add(event.pointerId);

    if (activePointers.size > 1) {
      multiTouchGesture = true;
      if (pointerDown) pointerDown.moved = true;
      return;
    }

    pointerDown = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
  });

  elements.canvas.addEventListener('pointermove', (event) => {
    if (!pointerDown || event.pointerId !== pointerDown.id) return;

    const deltaX = event.clientX - pointerDown.x;
    const deltaY = event.clientY - pointerDown.y;

    if (Math.hypot(deltaX, deltaY) > DRAG_THRESHOLD) {
      pointerDown.moved = true;
      elements.canvas.classList.add('is-dragging');
    }
  });

  const finishPointer = (event, cancelled) => {
    if (pointerDown && event.pointerId === pointerDown.id) {
      const canProbe =
        !cancelled &&
        !pointerDown.moved &&
        !multiTouchGesture &&
        activePointers.size === 1;

      pointerDown = null;

      if (canProbe) {
        probeFromClientPoint(event.clientX, event.clientY);
      }
    }

    activePointers.delete(event.pointerId);

    if (activePointers.size === 0) {
      multiTouchGesture = false;
      elements.canvas.classList.remove('is-dragging');
    }
  };

  elements.canvas.addEventListener('pointerup', (event) => finishPointer(event, false));
  elements.canvas.addEventListener('pointercancel', (event) => finishPointer(event, true));

  window.addEventListener('blur', () => {
    activePointers.clear();
    pointerDown = null;
    multiTouchGesture = false;
    elements.canvas.classList.remove('is-dragging');
  });
}

function bindFormEvents() {
  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = readForm();

    if (!result.valid) {
      elements.feedback.classList.remove('is-pulsing');
      void elements.feedback.offsetWidth;
      elements.feedback.classList.add('is-pulsing');
      inputs[result.firstInvalid].focus();
      return;
    }

    rebuildTerrain(result.parameters);
  });

  elements.resetButton.addEventListener('click', () => {
    FIELD_KEYS.forEach((key) => {
      inputs[key].value = DEFAULT_TEXT[key];
      setFieldError(key, '');
    });
    clearFormFeedback();
    rebuildTerrain({ ...DEFAULTS });
    if (sceneReady) applyHomeView();
  });

  FIELD_KEYS.forEach((key) => {
    inputs[key].addEventListener('input', () => {
      if (!fields[key].classList.contains('has-error')) return;

      const result = parseFieldValue(key, inputs[key].value);
      setFieldError(key, result.error || '');

      if (!FIELD_KEYS.some((fieldKey) => fields[fieldKey].classList.contains('has-error'))) {
        clearFormFeedback();
      }
    });
  });
}

function parseFieldValue(key, rawValue) {
  const rule = FIELD_RULES[key];
  const trimmed = String(rawValue).trim();
  const rangeLabel = `${rule.min} and ${rule.max}${rule.unit === 'cells' ? '' : rule.unit === '°' ? '°' : ` ${rule.unit}`}`;
  const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  if (!trimmed) {
    return { error: `${rule.label} is required.` };
  }

  if (!numericPattern.test(trimmed)) {
    return { error: `Enter a numeric value between ${rangeLabel}.` };
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return { error: `Enter a numeric value between ${rangeLabel}.` };
  }

  if (rule.integer && !Number.isInteger(value)) {
    return { error: `Enter a whole number between ${rule.min} and ${rule.max}.` };
  }

  if (value < rule.min || value > rule.max) {
    return { error: `Enter a value between ${rangeLabel}.` };
  }

  return { value };
}

function readForm() {
  const parameters = {};
  let firstInvalid = null;

  FIELD_KEYS.forEach((key) => {
    const result = parseFieldValue(key, inputs[key].value);
    setFieldError(key, result.error || '');

    if (result.error) {
      if (!firstInvalid) firstInvalid = key;
    } else {
      parameters[key] = result.value;
    }
  });

  if (firstInvalid) {
    elements.feedbackText.textContent =
      'Invalid input: check the highlighted fields. The current terrain was preserved.';
    elements.feedback.hidden = false;
    return { valid: false, firstInvalid };
  }

  clearFormFeedback();
  return { valid: true, parameters };
}

function setFieldError(key, message) {
  const hasError = Boolean(message);
  fields[key].classList.toggle('has-error', hasError);
  inputs[key].setAttribute('aria-invalid', hasError ? 'true' : 'false');
  errorElements[key].textContent = message || '';
  errorElements[key].hidden = !hasError;
}

function clearFormFeedback() {
  elements.feedback.hidden = true;
  elements.feedbackText.textContent = '';
  elements.feedback.classList.remove('is-pulsing');
}

function getHomeView() {
  const width = elements.viewport.clientWidth || window.innerWidth;
  const height = elements.viewport.clientHeight || window.innerHeight;
  const aspect = width / Math.max(height, 1);

  if (aspect < 1.1) {
    return {
      position: new THREE.Vector3(14, 17, 22),
      target: new THREE.Vector3(0, -2.1, 0),
    };
  }

  if (aspect < 1.28) {
    return {
      position: new THREE.Vector3(14, 12, 21),
      target: new THREE.Vector3(0, -1.8, 0),
    };
  }

  return {
    position: new THREE.Vector3(13.5, 11, 21),
    target: new THREE.Vector3(0, -1.7, 0),
  };
}

function applyHomeView() {
  if (!camera || !controls) return;

  const homeView = getHomeView();
  camera.position.copy(homeView.position);
  controls.target.copy(homeView.target);
  controls.update();
}

function resizeRenderer() {
  if (!renderer || !camera) return;

  const width = Math.max(1, elements.viewport.clientWidth);
  const height = Math.max(1, elements.viewport.clientHeight);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);

  camera.aspect = width / height;

  if (width <= 720) {
    camera.setViewOffset(width, height, 0, Math.round(height * 0.15), width, height);
  } else {
    camera.clearViewOffset();
  }

  camera.updateProjectionMatrix();

  if (!hasFramedScene) {
    applyHomeView();
    hasFramedScene = true;
  }
}

function animateProbe(time) {
  if (!activeProbe) return;

  const pulsePhase = (time * 0.75) % 1;
  probePulse.scale.setScalar(1 + pulsePhase * 3.2);
  probePulse.material.opacity = (1 - pulsePhase) * 0.55;
  probeCore.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
  probeBeacon.rotation.y = time * 1.2;
  probeBeacon.position.y = probeBeam.scale.y + Math.sin(time * 2.4) * 0.035;
  probeSurfaceRing.scale.setScalar(1 + Math.sin(time * 2.2) * 0.05);
}

function renderFrame() {
  const delta = Math.min(clock.getDelta(), 0.05);
  const motionScale = reduceMotion.matches ? 0 : 1;
  elapsed += delta * motionScale;

  waterMaterial.uniforms.uTime.value = elapsed;
  marineSnow.position.y = Math.sin(elapsed * 0.18) * 0.2;
  marineSnow.rotation.y = Math.sin(elapsed * 0.05) * 0.04;

  animateProbe(elapsed);
  controls.update();
  renderer.render(scene, camera);
}

function showFallback(error) {
  console.error('Seabed Survey could not initialize WebGL.', error);
  sceneReady = false;
  elements.fallback.hidden = false;
}
