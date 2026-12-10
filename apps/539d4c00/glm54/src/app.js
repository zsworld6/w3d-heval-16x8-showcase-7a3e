import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  GridHelper,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PointLight,
  PlaneGeometry,
  PMREMGenerator,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const $ = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/* ------------------------------------------------------------------ *
 * Route utilities — pure functions so validation and sampling stay
 * deterministic and never mutate caller-owned data.
 * ------------------------------------------------------------------ */

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseRoute(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON — ${error.message}`);
  }
  return validateRoute(value);
}

function validateRoute(value) {
  let frames = value;

  if (value && typeof value === 'object' && !Array.isArray(value) && 'keyframes' in value) {
    frames = value.keyframes;
  }

  if (!Array.isArray(frames)) {
    throw new Error('Route must be an array of keyframes or an object with a "keyframes" array.');
  }
  if (frames.length === 0) {
    throw new Error('Route needs at least one keyframe.');
  }
  if (frames.length > 120) {
    throw new Error('Routes are limited to 120 keyframes.');
  }

  const clean = frames.map((frame, index) => {
    if (frame === null || typeof frame !== 'object' || Array.isArray(frame)) {
      throw new Error(`Keyframe ${index + 1} must be an object with "t" and "position".`);
    }
    if (!isFiniteNumber(frame.t)) {
      throw new Error(`Keyframe ${index + 1} needs a numeric "t".`);
    }
    if (frame.t < 0) {
      throw new Error(`Keyframe ${index + 1} has a negative time.`);
    }
    if (!Array.isArray(frame.position) || frame.position.length !== 3) {
      throw new Error(`Keyframe ${index + 1} needs a "position" of [x, y, z].`);
    }
    const position = frame.position.map((component, componentIndex) => {
      if (!isFiniteNumber(component)) {
        throw new Error(
          `Keyframe ${index + 1} position ${['x', 'y', 'z'][componentIndex]} must be a finite number.`,
        );
      }
      return component;
    });
    return { t: frame.t, position };
  });

  clean.sort((a, b) => a.t - b.t);
  for (let i = 1; i < clean.length; i += 1) {
    if (clean[i].t === clean[i - 1].t) {
      throw new Error(`Keyframes need unique times — duplicate at t=${clean[i].t}.`);
    }
  }

  const duration = clean[clean.length - 1].t;
  if (duration <= 0) {
    throw new Error('Route duration must be greater than zero.');
  }

  return { keyframes: clean, duration };
}

function sampleRoute(route, time) {
  const frames = route.keyframes;
  if (time <= frames[0].t) return frames[0].position.slice();
  if (time >= route.duration) return frames[frames.length - 1].position.slice();

  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= time) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const alpha = (time - a.t) / (b.t - a.t);
  return [
    a.position[0] + (b.position[0] - a.position[0]) * alpha,
    a.position[1] + (b.position[1] - a.position[1]) * alpha,
    a.position[2] + (b.position[2] - a.position[2]) * alpha,
  ];
}

function formatRoute(route) {
  return JSON.stringify(
    { keyframes: route.keyframes.map((frame) => ({ t: frame.t, position: frame.position })) },
    null,
    2,
  );
}

function cloneRoute(route) {
  return {
    keyframes: route.keyframes.map((frame) => ({ t: frame.t, position: frame.position.slice() })),
    duration: route.duration,
  };
}

function defaultRoute() {
  return {
    keyframes: [
      { t: 0, position: [0, 0, 0] },
      { t: 2, position: [1.4, 0.9, 0.6] },
      { t: 4, position: [-0.8, 0, -1.2] },
    ],
    duration: 4,
  };
}

const DEMO_CUBE_ROUTE = {
  keyframes: [
    { t: 0, position: [-2.4, 0, 0.8] },
    { t: 1.4, position: [-1.1, 0.75, 1.7] },
    { t: 2.6, position: [0.6, 0, 0.1] },
    { t: 4, position: [2, 0.55, 1.4] },
  ],
  duration: 4,
};

const DEMO_PYRAMID_ROUTE = {
  keyframes: [
    { t: 0, position: [2.2, 0, -1] },
    { t: 1.3, position: [0.9, 0, -2] },
    { t: 2.5, position: [-0.9, 1.15, -0.5] },
    { t: 4, position: [-2.1, 0, 0.9] },
  ],
  duration: 4,
};

/* ------------------------------------------------------------------ *
 * App state
 * ------------------------------------------------------------------ */

const state = {
  models: [],
  selectedId: null,
  playing: false,
  time: 0,
  duration: 4,
  theme: localStorage.getItem('route-lab-theme') === 'light' ? 'light' : 'dark',
  lastSavedJson: '',
};

let idCounter = 0;
const nextId = (prefix) => `${prefix}-${(idCounter += 1)}`;

const app = $('app');
const stage = $('stage');

/* ------------------------------------------------------------------ *
 * Renderer / scene
 * ------------------------------------------------------------------ */

const renderer = new WebGLRenderer({
  canvas: stage,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;

const scene = new Scene();
scene.background = new Color('#0b0e12');

const camera = new PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 300);
const DESKTOP_CAMERA = new Vector3(6.2, 4.1, 8.6);
const MOBILE_CAMERA = new Vector3(7.4, 5, 10.2);
camera.position.copy(DESKTOP_CAMERA);

const controls = new OrbitControls(camera, stage);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 3;
controls.maxDistance = 28;
controls.maxPolarAngle = Math.PI / 2.05;
controls.minPolarAngle = 0.18;
controls.enablePan = true;
controls.panSpeed = 0.8;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.9;
controls.update();

const transformControls = new TransformControls(camera, stage);
transformControls.setMode('translate');
transformControls.setSpace('world');
transformControls.setSize(0.8);
transformControls.enabled = false;
scene.add(transformControls);

let gizmoDragging = false;

transformControls.addEventListener('dragging-changed', (event) => {
  gizmoDragging = event.value;
  controls.enabled = !event.value;
  if (event.value) {
    pausePlayback();
    const entry = selectedEntry();
    if (entry) entry.dragOrigin = entry.group.position.clone();
  }
});

transformControls.addEventListener('objectChange', () => {
  const entry = selectedEntry();
  if (!entry || !gizmoDragging) return;
  const sampled = sampleRoute(entry.route, state.time);
  entry.manualOffset.set(
    entry.group.position.x - sampled[0],
    entry.group.position.y - sampled[1],
    entry.group.position.z - sampled[2],
  );
});

transformControls.addEventListener('mouseUp', () => {
  const entry = selectedEntry();
  if (entry) entry.dragOrigin = null;
});

const stageGroup = new Group();
scene.add(stageGroup);

/* ------------------------------- lights ------------------------------- */

const keyLight = new DirectionalLight('#fff3dd', 2.7);
keyLight.position.set(-4.5, 9, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 28;
keyLight.shadow.bias = -0.0002;
keyLight.shadow.normalBias = 0.02;
keyLight.shadow.radius = 3.5;
scene.add(keyLight);

const rimLight = new DirectionalLight('#bcd4ff', 1.2);
rimLight.position.set(6, 4.5, -6);
scene.add(rimLight);

const fillLight = new DirectionalLight('#ffd9a8', 0.6);
fillLight.position.set(4, 2.5, 6);
scene.add(fillLight);

const hemiLight = new HemisphereLight('#dfeaff', '#3a3227', 0.9);
scene.add(hemiLight);

const accentLight = new PointLight('#d7ff4f', 7, 10, 2);
accentLight.position.set(-2.6, 1.6, -1.6);
scene.add(accentLight);

/* ------------------------------- skybox ------------------------------- */

const skyUniforms = {
  topColor: { value: new Color('#2f4a6b') },
  midColor: { value: new Color('#93a7b4') },
  bottomColor: { value: new Color('#e8dcc6') },
  sunColor: { value: new Color('#ffe9c4') },
  sunDirection: { value: new Vector3(-0.42, 0.2, -0.88).normalize() },
};

const skyMaterial = new ShaderMaterial({
  side: BackSide,
  depthWrite: false,
  uniforms: skyUniforms,
  vertexShader: /* glsl */ `
    varying vec3 vWorldDirection;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldDirection = normalize(worldPosition.xyz - cameraPosition);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
      gl_Position.z = gl_Position.w;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 topColor;
    uniform vec3 midColor;
    uniform vec3 bottomColor;
    uniform vec3 sunColor;
    uniform vec3 sunDirection;
    varying vec3 vWorldDirection;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }

    void main() {
      vec3 dir = normalize(vWorldDirection);
      float h = dir.y;

      float upperMix = pow(clamp(h, 0.0, 1.0), 0.55);
      vec3 col = mix(midColor, topColor, upperMix);
      float lowerMix = pow(clamp(-h, 0.0, 1.0), 0.65);
      col = mix(col, bottomColor, lowerMix);

      float sunDot = max(dot(dir, normalize(sunDirection)), 0.0);
      col += sunColor * pow(sunDot, 260.0) * 2.4;
      col += sunColor * pow(sunDot, 8.0) * 0.13;

      float cloudBand = smoothstep(0.02, 0.32, h) * (1.0 - smoothstep(0.32, 0.72, h));
      vec2 cloudUv = dir.xz / max(h + 0.28, 0.12) * 1.6;
      float clouds = noise(cloudUv * 1.7) * 0.6 + noise(cloudUv * 4.1) * 0.4;
      clouds = smoothstep(0.52, 0.92, clouds);
      col = mix(col, mix(midColor, vec3(1.0), 0.55), clouds * cloudBand * 0.5);

      float horizon = exp(-abs(h) * 6.0);
      col += vec3(0.05, 0.042, 0.03) * horizon;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});

const skyDome = new Mesh(new SphereGeometry(160, 48, 32), skyMaterial);
skyDome.frustumCulled = false;
scene.add(skyDome);

/* ------------------------------- ground ------------------------------- */

const groundMaterial = new MeshStandardMaterial({
  color: '#262b30',
  roughness: 0.86,
  metalness: 0.05,
});
const ground = new Mesh(new CircleGeometry(26, 96), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.012;
ground.receiveShadow = true;
scene.add(ground);

const underGlowMaterial = new MeshBasicMaterial({
  color: '#d7ff4f',
  transparent: true,
  opacity: 0.12,
  blending: AdditiveBlending,
  depthWrite: false,
});
const underGlow = new Mesh(new RingGeometry(2.4, 3.8, 72), underGlowMaterial);
underGlow.rotation.x = -Math.PI / 2;
underGlow.position.y = 0.002;
scene.add(underGlow);

let grid = null;
function buildGrid(theme) {
  if (grid) {
    scene.remove(grid);
    grid.geometry.dispose();
    grid.material.dispose();
  }
  const major = theme === 'light' ? 0x8a8f89 : 0x5c666f;
  const minor = theme === 'light' ? 0xb4b6ae : 0x333b43;
  grid = new GridHelper(26, 52, major, minor);
  grid.position.y = 0.001;
  grid.material.transparent = true;
  grid.material.opacity = theme === 'light' ? 0.55 : 0.4;
  grid.material.depthWrite = false;
  scene.add(grid);
}

const ringGroup = new Group();
const ringMaterials = [];
for (const radius of [2.2, 4.1, 6.4, 9.2]) {
  const material = new MeshBasicMaterial({
    color: '#9aa39c',
    transparent: true,
    opacity: 0.15,
    side: DoubleSide,
    depthWrite: false,
  });
  ringMaterials.push(material);
  const ring = new Mesh(new RingGeometry(radius - 0.012, radius + 0.012, 128), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  ringGroup.add(ring);
}
scene.add(ringGroup);

/* ------------------------------- textures ------------------------------- */

function makeRadialTexture(inner = 'rgba(0,0,0,0.55)', outer = 'rgba(0,0,0,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.55, inner.replace(/[\d.]+\)$/, '0.22)'));
  gradient.addColorStop(1, outer);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const shadowTexture = makeRadialTexture();

const labelTextureCache = new Map();
function makeLabelTexture(text, accent = false) {
  const key = `${text}-${accent}`;
  if (labelTextureCache.has(key)) return labelTextureCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 512, 128);
  context.font = '600 38px "Space Grotesk", Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = accent ? '#d7ff4f' : 'rgba(242,244,246,0.82)';
  context.fillText(text, 256, 66);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  labelTextureCache.set(key, texture);
  return texture;
}

/* ------------------------------- demo models ------------------------------- */

function makeCubeModel() {
  const group = new Group();
  const geometry = new RoundedBoxGeometry(1, 1, 1, 5, 0.075);
  const material = new MeshStandardMaterial({
    color: '#d9dde2',
    roughness: 0.28,
    metalness: 0.45,
  });
  const cube = new Mesh(geometry, material);
  cube.position.y = 0.5;
  cube.castShadow = true;
  cube.receiveShadow = true;
  group.add(cube);

  const bandMaterial = new MeshBasicMaterial({ color: '#d7ff4f' });
  const band = new Mesh(new TorusGeometry(0.508, 0.016, 8, 4), bandMaterial);
  band.rotation.x = Math.PI / 2;
  band.rotation.z = Math.PI / 4;
  band.position.y = 0.79;
  group.add(band);

  return group;
}

function makePyramidModel() {
  const group = new Group();
  const geometry = new ConeGeometry(0.92, 1.25, 4, 1);
  geometry.rotateY(Math.PI / 4);
  const material = new MeshStandardMaterial({
    color: '#d7ff4f',
    roughness: 0.36,
    metalness: 0.22,
    flatShading: true,
  });
  const pyramid = new Mesh(geometry, material);
  pyramid.position.y = 0.625;
  pyramid.castShadow = true;
  pyramid.receiveShadow = true;
  group.add(pyramid);

  const wire = new LineSegments(
    new EdgesGeometry(geometry, 20),
    new LineBasicMaterial({ color: '#141a08', transparent: true, opacity: 0.32 }),
  );
  wire.position.copy(pyramid.position);
  group.add(wire);

  return group;
}

/* ------------------------------- model loading ------------------------------- */

function normalizeModel(object) {
  const wrapper = new Group();
  wrapper.add(object);
  const bounds = new Box3().setFromObject(object);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = 1.9 / maxDim;
  wrapper.scale.setScalar(scale);
  object.position.sub(center);
  wrapper.position.y = (size.y * scale) / 2;
  return wrapper;
}

function setShadows(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material && child.material.isMeshStandardMaterial) {
        child.material.envMapIntensity = 0.6;
      }
    }
  });
}

const gltfLoader = new GLTFLoader();
const objLoader = new OBJLoader();
const fbxLoader = new FBXLoader();

async function loadModelFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const url = URL.createObjectURL(file);
  try {
    return await loadFromUrl(url, extension, file.name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadFromUrl(url, extension, name) {
  if (extension === 'glb' || extension === 'gltf') {
    const gltf = await gltfLoader.loadAsync(url);
    return { object: gltf.scene, type: 'glb', name };
  }
  if (extension === 'obj') {
    const object = await objLoader.loadAsync(url);
    let hasMesh = false;
    object.traverse((child) => {
      if (child.isMesh) {
        hasMesh = true;
        child.material = new MeshStandardMaterial({
          color: '#cfd6dd',
          roughness: 0.42,
          metalness: 0.35,
        });
      }
    });
    if (!hasMesh) throw new Error('OBJ file contains no mesh data.');
    return { object, type: 'obj', name };
  }
  if (extension === 'fbx') {
    const object = await fbxLoader.loadAsync(url);
    return { object, type: 'fbx', name };
  }
  throw new Error('Unsupported model format.');
}

/* ------------------------------- model registry ------------------------------- */

function modelTypeLabel(type) {
  if (type === 'demo-cube') return 'CUBE';
  if (type === 'demo-pyramid') return 'PYRAMID';
  return type.toUpperCase();
}

function makeShadowBlob() {
  const material = new MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const blob = new Mesh(new PlaneGeometry(1.9, 1.9), material);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.006;
  blob.renderOrder = 1;
  return blob;
}

function addModel({ object, name, type, route = defaultRoute(), normalize = true, id = null }) {
  const normalized = normalize ? normalizeModel(object) : object;
  setShadows(normalized);

  const anchor = new Group();
  anchor.add(normalized);
  stageGroup.add(anchor);

  const entry = {
    id: id || nextId('model'),
    name,
    type,
    group: anchor,
    normalized,
    route: cloneRoute(route),
    manualOffset: new Vector3(),
    dragOrigin: null,
    baseRotation: normalized.rotation.clone(),
    baseScale: normalized.scale.clone(),
    blob: makeShadowBlob(),
  };
  normalized.userData.modelId = entry.id;
  scene.add(entry.blob);

  if (type === 'demo-cube') {
    normalized.rotation.set(0.14, 0.42, -0.06);
    entry.baseRotation.copy(normalized.rotation);
    const tag = new Mesh(
      new PlaneGeometry(1.35, 0.34),
      new MeshBasicMaterial({
        map: makeLabelTexture('demo-cube', true),
        transparent: true,
        depthWrite: false,
      }),
    );
    tag.position.set(0, 1.34, 0);
    tag.userData.billboard = true;
    tag.renderOrder = 3;
    anchor.add(tag);
  }
  if (type === 'demo-pyramid') {
    normalized.rotation.set(0, 0.5, 0);
    entry.baseRotation.copy(normalized.rotation);
    const tag = new Mesh(
      new PlaneGeometry(1.6, 0.4),
      new MeshBasicMaterial({
        map: makeLabelTexture('demo-pyramid', false),
        transparent: true,
        depthWrite: false,
      }),
    );
    tag.position.set(0, 1.5, 0);
    tag.userData.billboard = true;
    tag.renderOrder = 3;
    anchor.add(tag);
  }

  entry.group.position.fromArray(sampleRoute(entry.route, state.time));
  state.models.push(entry);
  syncDuration();
  return entry;
}

function removeModel(id) {
  const index = state.models.findIndex((model) => model.id === id);
  if (index === -1) return;
  const entry = state.models[index];
  if (transformControls.object === entry.group) transformControls.detach();
  stageGroup.remove(entry.group);
  scene.remove(entry.blob);
  disposeObject(entry.group);
  entry.blob.geometry.dispose();
  entry.blob.material.dispose();
  state.models.splice(index, 1);

  if (state.selectedId === id) {
    const next = state.models[0] ?? null;
    selectModel(next ? next.id : null);
  }
  if (!state.models.length) {
    state.time = 0;
    pausePlayback();
  }
  syncDuration();
  renderModelList();
  syncPlaybackUI();
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((material) => {
        if (material.map && !labelTextureCache.has(material.map)) material.map.dispose();
        material.dispose();
      });
    }
  });
}

function selectedEntry() {
  return state.models.find((model) => model.id === state.selectedId) ?? null;
}

/* ------------------------------------------------------------------ *
 * Theme
 * ------------------------------------------------------------------ */

const THEMES = {
  dark: {
    skyTop: '#2c4767',
    skyMid: '#8ea3b2',
    skyBottom: '#e8dcc6',
    sun: '#ffe9c4',
    ground: '#262b30',
    hemiSky: '#dfeaff',
    hemiGround: '#3a3227',
    key: '#fff3dd',
    rim: '#bcd4ff',
    fill: '#ffd9a8',
    exposure: 1.05,
    glow: 0.13,
    ring: '#9aa39c',
    ringOpacity: 0.15,
    accent: 7,
  },
  light: {
    skyTop: '#6f9dc6',
    skyMid: '#cddde7',
    skyBottom: '#f4ecdd',
    sun: '#fff7e2',
    ground: '#d9d6cd',
    hemiSky: '#ffffff',
    hemiGround: '#6b6355',
    key: '#fff8ea',
    rim: '#cfe2ff',
    fill: '#ffe2b8',
    exposure: 1.0,
    glow: 0.16,
    ring: '#6f746e',
    ringOpacity: 0.18,
    accent: 3.5,
  },
};

const pmrem = new PMREMGenerator(renderer);
let environmentTarget = null;

function updateEnvironment() {
  const envScene = new Scene();
  const dome = new Mesh(new SphereGeometry(60, 32, 16), skyMaterial);
  envScene.add(dome);
  const target = pmrem.fromScene(envScene, 0.03);
  if (environmentTarget) environmentTarget.dispose();
  environmentTarget = target;
  scene.environment = target.texture;
  dome.geometry.dispose();
}

function applyTheme(theme) {
  state.theme = theme;
  localStorage.setItem('route-lab-theme', theme);
  document.documentElement.dataset.theme = theme;
  app.dataset.theme = theme;
  const palette = THEMES[theme];

  skyUniforms.topColor.value.set(palette.skyTop);
  skyUniforms.midColor.value.set(palette.skyMid);
  skyUniforms.bottomColor.value.set(palette.skyBottom);
  skyUniforms.sunColor.value.set(palette.sun);
  groundMaterial.color.set(palette.ground);
  hemiLight.color.set(palette.hemiSky);
  hemiLight.groundColor.set(palette.hemiGround);
  keyLight.color.set(palette.key);
  rimLight.color.set(palette.rim);
  fillLight.color.set(palette.fill);
  renderer.toneMappingExposure = palette.exposure;
  underGlowMaterial.opacity = palette.glow;
  accentLight.intensity = palette.accent;
  ringMaterials.forEach((material) => {
    material.color.set(palette.ring);
    material.opacity = palette.ringOpacity;
  });

  buildGrid(theme);
  updateEnvironment();

  const themeToggle = $('theme-toggle');
  themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#0d1014' : '#e9e6dc');
}

/* ------------------------------------------------------------------ *
 * Animation
 * ------------------------------------------------------------------ */

function updateModels() {
  state.models.forEach((entry) => {
    const sampled = sampleRoute(entry.route, state.time);
    entry.group.position.set(
      sampled[0] + entry.manualOffset.x,
      sampled[1] + entry.manualOffset.y,
      sampled[2] + entry.manualOffset.z,
    );
    entry.blob.position.set(sampled[0] + entry.manualOffset.x, 0.006, sampled[2] + entry.manualOffset.z);
    const height = Math.max(0, sampled[1] + entry.manualOffset.y);
    const blobScale = clamp(1 + height * 0.22, 1, 1.5);
    entry.blob.scale.setScalar(blobScale);
    entry.blob.material.opacity = clamp(0.52 - height * 0.16, 0.16, 0.52);
    entry.blob.rotation.z = Math.atan2(camera.position.x - sampled[0], camera.position.z - sampled[2]);
  });
}

function updateBillboards() {
  state.models.forEach((entry) => {
    entry.group.traverse((child) => {
      if (child.userData.billboard) child.quaternion.copy(camera.quaternion);
    });
  });
}

/* ------------------------------- route path ------------------------------- */

const routePathMaterial = new LineBasicMaterial({
  color: '#d7ff4f',
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});
let routePath = null;
const routeMarkers = new Group();
scene.add(routeMarkers);

function rebuildRoutePath() {
  if (routePath) {
    scene.remove(routePath);
    routePath.geometry.dispose();
    routePath = null;
  }
  routeMarkers.clear();

  const entry = selectedEntry();
  if (!entry) return;

  const points = [];
  const frames = entry.route.keyframes;
  for (let i = 0; i < frames.length - 1; i += 1) {
    const a = frames[i];
    const b = frames[i + 1];
    for (let step = 0; step < 16; step += 1) {
      const alpha = step / 16;
      const point = sampleRoute(entry.route, a.t + (b.t - a.t) * alpha);
      points.push(new Vector3(point[0], point[1] + 0.015, point[2]));
    }
  }
  const last = frames[frames.length - 1];
  points.push(new Vector3(last.position[0], last.position[1] + 0.015, last.position[2]));

  routePath = new Line(new BufferGeometry().setFromPoints(points), routePathMaterial);
  routePath.renderOrder = 2;
  scene.add(routePath);

  frames.forEach((frame) => {
    const marker = new Mesh(
      new SphereGeometry(0.055, 12, 8),
      new MeshBasicMaterial({ color: '#d7ff4f' }),
    );
    marker.position.set(frame.position[0], frame.position[1] + 0.02, frame.position[2]);
    routeMarkers.add(marker);
  });
}

/* ------------------------------------------------------------------ *
 * UI references + helpers
 * ------------------------------------------------------------------ */

const timeSlider = $('time-slider');
const timeReadout = $('time-readout');
const timelineFill = $('timeline-fill');
const liveBadge = $('live-badge');
const playButton = $('play-btn');
const playLabel = $('play-label');
const keyframeStrip = $('keyframe-strip');
const timelineFoot = $('timeline-foot');
const routeJson = $('route-json');
const routeFeedback = $('route-feedback');
const routeContext = $('route-context');
const editorShell = $('editor-shell');
const modelList = $('model-list');
const modelCount = $('model-count');
const announcer = $('announcer');
const toastStack = $('toast-stack');
const applyButton = $('apply-btn');
const revertButton = $('revert-btn');

function fmtTime(seconds) {
  const clamped = Math.max(0, seconds);
  const whole = Math.floor(clamped);
  const hundredths = Math.floor((clamped - whole) * 100);
  return `${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function syncDuration() {
  const durations = state.models.map((model) => model.route.duration);
  state.duration = durations.length ? Math.max(...durations) : 4;
  timeSlider.max = String(state.duration);
  state.time = clamp(state.time, 0, state.duration);
  syncTimeUI();
}

function syncTimeUI() {
  const progress = state.duration > 0 ? (state.time / state.duration) * 100 : 0;
  timelineFill.style.width = `${progress}%`;
  if (document.activeElement !== timeSlider) timeSlider.value = String(state.time);
  timeReadout.innerHTML = `${fmtTime(state.time)} <small>/ ${fmtTime(state.duration)}</small>`;
}

function syncPlaybackUI() {
  playButton.classList.toggle('playing', state.playing);
  playLabel.textContent = state.playing ? 'Pause' : 'Play';
  liveBadge.textContent = state.playing ? 'PLAYING' : 'PAUSED';
  liveBadge.classList.toggle('playing', state.playing);
  syncTimeUI();
  renderKeyframeStrip();
}

function playPlayback() {
  if (!state.models.length) {
    toast('Load a model or the route demo first.', 'error');
    return;
  }
  if (state.time >= state.duration - 0.0001) state.time = 0;
  state.playing = true;
  syncPlaybackUI();
  announcer.textContent = 'Playback started';
}

function pausePlayback() {
  if (!state.playing) return;
  state.playing = false;
  syncPlaybackUI();
  announcer.textContent = 'Playback paused';
}

function restartPlayback() {
  state.time = 0;
  if (state.models.length) state.playing = true;
  syncPlaybackUI();
  announcer.textContent = state.playing ? 'Playback restarted' : 'Timeline reset';
}

timeSlider.addEventListener('input', () => {
  pausePlayback();
  state.time = Number(timeSlider.value);
  syncTimeUI();
});

playButton.addEventListener('click', () => {
  if (state.playing) pausePlayback();
  else playPlayback();
});
$('pause-btn').addEventListener('click', pausePlayback);
$('restart-btn').addEventListener('click', restartPlayback);

/* ------------------------------- model list ------------------------------- */

const TYPE_ICONS = {
  glb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m12 3 8 4.6v8.8L12 21l-8-4.6V7.6L12 3Z"/><path d="m4.2 7.8 7.8 4.4 7.8-4.4M12 12.2V21"/></svg>',
  obj: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m12 3 7.8 4.5v9L12 21l-7.8-4.5v-9L12 3Z"/><path d="M12 12 4.2 7.5M12 12l7.8-4.5M12 12v9"/></svg>',
  fbx: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 4.5h9.5a4.5 4.5 0 0 1 0 9H9v6H5v-15Z"/><path d="M9 8.5h5.5"/></svg>',
  'demo-cube': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="14" height="14" rx="2"/><path d="M5 9.5h14M9.5 5v14"/></svg>',
  'demo-pyramid': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m12 4 8.5 15.5h-17L12 4Z"/><path d="M12 4v15.5"/></svg>',
};

function renderModelList() {
  modelCount.textContent = String(state.models.length);
  if (!state.models.length) {
    modelList.innerHTML = '<p class="empty-models">Nothing staged yet. Load the demo or bring your own model.</p>';
    return;
  }
  modelList.innerHTML = '';
  state.models.forEach((entry) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `model-item${entry.id === state.selectedId ? ' active' : ''}`;
    button.dataset.modelId = entry.id;
    button.setAttribute('aria-pressed', entry.id === state.selectedId ? 'true' : 'false');
    button.innerHTML = `
      <span class="model-swatch">${TYPE_ICONS[entry.type] || TYPE_ICONS.glb}</span>
      <span class="model-meta">
        <span class="model-name">${escapeHtml(entry.name)}</span>
        <span class="model-type">${modelTypeLabel(entry.type)} · ${entry.route.keyframes.length} KEYS</span>
      </span>
      <span class="model-remove" role="button" tabindex="0" aria-label="Remove ${escapeHtml(entry.name)}" title="Remove model">×</span>
    `;
    button.addEventListener('click', (event) => {
      if (event.target.closest('.model-remove')) {
        event.stopPropagation();
        removeModel(entry.id);
        return;
      }
      selectModel(entry.id);
    });
    const remove = button.querySelector('.model-remove');
    remove.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        removeModel(entry.id);
      }
    });
    modelList.appendChild(button);
  });
}

function selectModel(id) {
  state.selectedId = id;
  const entry = selectedEntry();

  if (!entry) {
    transformControls.detach();
    transformControls.enabled = false;
    routeContext.textContent = 'No model selected';
    routeJson.value = '';
    state.lastSavedJson = '';
    routeFeedback.className = 'route-feedback';
    routeFeedback.textContent = 'Select a model to edit its keyframes.';
    editorShell.classList.remove('invalid');
    routeJson.removeAttribute('aria-invalid');
    timelineFoot.textContent = 'Load a model or the route demo to begin.';
    renderModelList();
    rebuildRoutePath();
    syncPlaybackUI();
    return;
  }

  transformControls.attach(entry.group);
  transformControls.enabled = true;

  state.lastSavedJson = formatRoute(entry.route);
  routeJson.value = state.lastSavedJson;
  routeJson.removeAttribute('aria-invalid');
  routeFeedback.className = 'route-feedback';
  routeFeedback.textContent = 'Edit the keyframes, then apply to update the route.';
  editorShell.classList.remove('invalid');
  routeContext.innerHTML = `Editing <strong>${escapeHtml(entry.name)}</strong> · ${entry.route.keyframes.length} keyframes`;
  timelineFoot.textContent = `${entry.name} · ${entry.route.keyframes.length} keyframes · linear translation`;
  renderModelList();
  rebuildRoutePath();
  syncPlaybackUI();
}

/* ------------------------------- route editor ------------------------------- */

function renderKeyframeStrip() {
  const entry = selectedEntry();
  if (!entry) {
    keyframeStrip.innerHTML = '<span class="keyframe-empty">No route yet — load a model to begin.</span>';
    return;
  }
  keyframeStrip.innerHTML = '';
  entry.route.keyframes.forEach((frame) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'keyframe-chip';
    chip.textContent = fmtTime(frame.t);
    chip.title = `Jump to keyframe at ${fmtTime(frame.t)}`;
    if (state.time >= frame.t - 0.001) chip.classList.add('past');
    if (Math.abs(state.time - frame.t) < 0.045) chip.classList.add('active');
    chip.addEventListener('click', () => {
      pausePlayback();
      state.time = frame.t;
      syncTimeUI();
      renderKeyframeStrip();
    });
    keyframeStrip.appendChild(chip);
  });
}

routeJson.addEventListener('input', () => {
  routeFeedback.className = 'route-feedback';
  routeFeedback.textContent = 'Unsaved changes — apply route to update motion.';
  editorShell.classList.remove('invalid');
  routeJson.removeAttribute('aria-invalid');
});

applyButton.addEventListener('click', () => {
  const entry = selectedEntry();
  if (!entry) {
    showRouteError('Select a model before applying a route.');
    return;
  }
  let parsed;
  try {
    parsed = parseRoute(routeJson.value);
  } catch (error) {
    showRouteError(error.message);
    return;
  }

  entry.route = parsed;
  entry.manualOffset.set(0, 0, 0);
  entry.group.position.fromArray(sampleRoute(parsed, state.time));
  state.lastSavedJson = formatRoute(parsed);
  routeJson.value = state.lastSavedJson;
  routeJson.removeAttribute('aria-invalid');
  routeFeedback.className = 'route-feedback success';
  routeFeedback.textContent = `Route applied — ${parsed.keyframes.length} keyframes, ${fmtTime(parsed.duration)} duration.`;
  editorShell.classList.remove('invalid');
  routeContext.innerHTML = `Editing <strong>${escapeHtml(entry.name)}</strong> · ${parsed.keyframes.length} keyframes`;
  timelineFoot.textContent = `${entry.name} · ${parsed.keyframes.length} keyframes · linear translation`;
  syncDuration();
  renderModelList();
  rebuildRoutePath();
  syncPlaybackUI();
  toast(`Route applied to ${entry.name}.`);
});

revertButton.addEventListener('click', () => {
  const entry = selectedEntry();
  if (!entry) {
    showRouteError('Select a model before reverting a route.');
    return;
  }
  routeJson.value = state.lastSavedJson || formatRoute(entry.route);
  routeFeedback.className = 'route-feedback';
  routeFeedback.textContent = 'Restored the last applied route.';
  editorShell.classList.remove('invalid');
  routeJson.removeAttribute('aria-invalid');
});

function showRouteError(message) {
  routeFeedback.className = 'route-feedback error';
  routeFeedback.textContent = message;
  editorShell.classList.add('invalid');
  routeJson.setAttribute('aria-invalid', 'true');
  announcer.textContent = `Route error: ${message}`;
  toast(message, 'error');
  routeJson.focus();
}

/* ------------------------------------------------------------------ *
 * Loading
 * ------------------------------------------------------------------ */

const dropZone = $('drop-zone');
const fileInput = $('file-input');
const browseButton = $('browse-btn');
const urlInput = $('model-url');

browseButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  await handleFile(file);
  fileInput.value = '';
});

['dragenter', 'dragover'].forEach((type) => {
  dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    dropZone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach((type) => {
  dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    dropZone.classList.remove('dragover');
  });
});
dropZone.addEventListener('drop', async (event) => {
  const file = event.dataTransfer?.files?.[0];
  if (file) await handleFile(file);
});

async function handleFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (!['glb', 'gltf', 'obj', 'fbx'].includes(extension)) {
    toast('Unsupported format. Use GLB, GLTF, OBJ or FBX.', 'error');
    return;
  }
  toast(`Loading ${file.name}…`);
  try {
    const loaded = await loadModelFile(file);
    stageLoadedModel(loaded);
    toast(`${file.name} staged.`);
  } catch (error) {
    console.error(error);
    toast(`Could not load ${file.name}: ${error.message}`, 'error');
  }
}

$('url-load-btn').addEventListener('click', async () => {
  const rawUrl = urlInput.value.trim();
  if (!rawUrl) {
    toast('Paste a model URL first.', 'error');
    return;
  }
  const extension = rawUrl.split('?')[0].split('#')[0].split('.').pop().toLowerCase();
  if (!['glb', 'gltf', 'obj', 'fbx'].includes(extension)) {
    toast('URL must end in .glb, .gltf, .obj or .fbx.', 'error');
    return;
  }
  toast('Loading remote model…');
  try {
    const name = decodeURIComponent(rawUrl.split('/').pop().split('?')[0] || 'remote model');
    const loaded = await loadFromUrl(rawUrl, extension, name);
    stageLoadedModel(loaded);
    urlInput.value = '';
    toast(`${name} staged.`);
  } catch (error) {
    console.error(error);
    toast(`Could not load URL: ${error.message}`, 'error');
  }
});

function stageLoadedModel(loaded) {
  const entry = addModel({
    object: loaded.object,
    name: loaded.name,
    type: loaded.type,
    route: defaultRoute(),
  });
  selectModel(entry.id);
  renderModelList();
  syncPlaybackUI();
}

/* ------------------------------------------------------------------ *
 * Demo
 * ------------------------------------------------------------------ */

$('demo-btn').addEventListener('click', () => {
  const hasCube = state.models.some((model) => model.id === 'demo-cube');
  const hasPyramid = state.models.some((model) => model.id === 'demo-pyramid');

  if (hasCube || hasPyramid) {
    restoreDemoRoutes();
    toast('Route demo is already staged — routes restored to defaults.');
    return;
  }
  addDemoModels();
  toast('Route demo staged: demo-cube + demo-pyramid.');
});

function restoreDemoRoutes() {
  state.models.forEach((entry) => {
    if (entry.id === 'demo-cube') entry.route = cloneRoute(DEMO_CUBE_ROUTE);
    if (entry.id === 'demo-pyramid') entry.route = cloneRoute(DEMO_PYRAMID_ROUTE);
    entry.manualOffset.set(0, 0, 0);
  });
  state.time = 0;
  state.playing = false;
  syncDuration();
  selectModel(state.selectedId === 'demo-pyramid' ? 'demo-pyramid' : 'demo-cube');
  syncPlaybackUI();
}

function addDemoModels() {
  const cube = addModel({
    object: makeCubeModel(),
    name: 'demo-cube',
    type: 'demo-cube',
    route: DEMO_CUBE_ROUTE,
    normalize: false,
    id: 'demo-cube',
  });
  const pyramid = addModel({
    object: makePyramidModel(),
    name: 'demo-pyramid',
    type: 'demo-pyramid',
    route: DEMO_PYRAMID_ROUTE,
    normalize: false,
    id: 'demo-pyramid',
  });
  cube.group.updateMatrixWorld(true);
  pyramid.group.updateMatrixWorld(true);
  state.time = 0;
  state.playing = false;
  syncDuration();
  selectModel('demo-cube');
  renderModelList();
  syncPlaybackUI();
}

/* ------------------------------------------------------------------ *
 * Misc controls
 * ------------------------------------------------------------------ */

$('theme-toggle').addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

$('screenshot-btn').addEventListener('click', () => {
  renderer.render(scene, camera);
  stage.toBlob((blob) => {
    if (!blob) {
      toast('Screenshot failed.', 'error');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `route-lab-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Screenshot saved.');
  }, 'image/png');
});

const orbitButton = $('orbit-btn');
const panButton = $('pan-btn');

function setNavigationMode(mode) {
  controls.enableRotate = true;
  controls.enablePan = true;
  controls.mouseButtons.LEFT = mode === 'pan' ? 2 : 0;
  orbitButton.classList.toggle('active', mode === 'orbit');
  panButton.classList.toggle('active', mode === 'pan');
  orbitButton.setAttribute('aria-pressed', mode === 'orbit' ? 'true' : 'false');
  panButton.setAttribute('aria-pressed', mode === 'pan' ? 'true' : 'false');
  announcer.textContent = mode === 'pan' ? 'Pan mode active — drag to pan' : 'Orbit mode active — drag to orbit';
}

orbitButton.addEventListener('click', () => setNavigationMode('orbit'));
panButton.addEventListener('click', () => setNavigationMode('pan'));

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  if (width <= 760) {
    camera.position.copy(MOBILE_CAMERA);
    controls.target.set(0, 0.55, 0);
  } else {
    camera.position.copy(DESKTOP_CAMERA);
    controls.target.set(0, 0.55, 0);
  }
  controls.update();
});

/* ------------------------------- toasts ------------------------------- */

function toast(message, type = 'info') {
  const node = document.createElement('div');
  node.className = `toast${type === 'error' ? ' error' : ''}`;
  node.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  toastStack.appendChild(node);
  requestAnimationFrame(() => node.classList.add('show'));
  setTimeout(() => {
    node.classList.remove('show');
    setTimeout(() => node.remove(), 260);
  }, 3200);
}

/* ------------------------------- mobile tabs ------------------------------- */

const mobileTabs = document.createElement('div');
mobileTabs.className = 'mobile-tabs';
mobileTabs.innerHTML = `
  <button class="mobile-tab active" data-tab="assets" type="button">Assets</button>
  <button class="mobile-tab" data-tab="route" type="button">Route</button>
`;
app.appendChild(mobileTabs);
document.body.dataset.mobileTab = 'assets';

mobileTabs.addEventListener('click', (event) => {
  const button = event.target.closest('.mobile-tab');
  if (!button) return;
  document.body.dataset.mobileTab = button.dataset.tab;
  mobileTabs.querySelectorAll('.mobile-tab').forEach((tab) => {
    tab.classList.toggle('active', tab === button);
  });
});

/* ------------------------------- keyboard ------------------------------- */

window.addEventListener('keydown', (event) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (state.playing) pausePlayback();
    else playPlayback();
  }
  if (event.key === 'Home') {
    state.time = 0;
    syncTimeUI();
    renderKeyframeStrip();
  }
  if (event.key === 'Escape') {
    pausePlayback();
  }
});

/* ------------------------------------------------------------------ *
 * Render loop
 * ------------------------------------------------------------------ */

let lastTime = performance.now();

function renderLoop() {
  requestAnimationFrame(renderLoop);
  const now = performance.now();
  const delta = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (state.playing) {
    state.time += delta;
    if (state.time >= state.duration) {
      state.time = state.duration;
      state.playing = false;
      syncPlaybackUI();
      announcer.textContent = 'Playback finished';
    } else {
      syncTimeUI();
    }
  }

  updateModels();
  updateBillboards();
  controls.update();
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

applyTheme(state.theme);
buildGrid(state.theme);
setNavigationMode('orbit');
syncDuration();
renderModelList();
selectModel(null);
renderLoop();

// Stage the demo immediately so the route player has content on load.
addDemoModels();

window.addEventListener('error', (event) => {
  console.error(event.error || event.message);
});
