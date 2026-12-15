import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DURATION = 12;
const START_TIME = 0;
const WINGS = ['wing-left', 'wing-right'];
const DEFAULT_WING = 'wing-left';
const FOLD_ANGLE = 68;
const NUMERIC_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const LIMITS = Object.freeze({
  position: 12,
  rotation: 360,
  scaleMin: 0.25,
  scaleMax: 2.5,
});

const WING_MOUNTS = {
  'wing-left': new THREE.Vector3(-1.28, 2.56, 0),
  'wing-right': new THREE.Vector3(1.28, 2.56, 0),
};

const WING_COLORS = {
  'wing-left': '#38bdf8',
  'wing-right': '#f2a33a',
};

const WING_SOFTS = {
  'wing-left': 'rgba(56, 189, 248, 0.18)',
  'wing-right': 'rgba(242, 163, 58, 0.18)',
};

const dom = {
  stage: document.getElementById('stage'),
  canvas: document.getElementById('scene-canvas'),
  wingSelect: document.getElementById('wing-select'),
  wingChipLabel: document.getElementById('wing-chip-label'),
  transformPanel: document.getElementById('transform-panel'),
  transformForm: document.getElementById('transform-form'),
  transformFeedback: document.getElementById('transform-feedback'),
  posX: document.getElementById('pos-x'),
  posY: document.getElementById('pos-y'),
  posZ: document.getElementById('pos-z'),
  rotX: document.getElementById('rot-x'),
  rotY: document.getElementById('rot-y'),
  rotZ: document.getElementById('rot-z'),
  scale: document.getElementById('scale'),
  leftExtension: document.getElementById('left-extension'),
  rightExtension: document.getElementById('right-extension'),
  leftMeter: document.getElementById('left-meter'),
  rightMeter: document.getElementById('right-meter'),
  leftMeta: document.getElementById('left-meta'),
  rightMeta: document.getElementById('right-meta'),
  phaseBadge: document.getElementById('phase-badge'),
  telemetryTime: document.getElementById('telemetry-time'),
  telemetryKeys: document.getElementById('telemetry-keys'),
  keyframeCount: document.getElementById('keyframe-count'),
  timeDisplay: document.getElementById('time-display'),
  timeSlider: document.getElementById('time-slider'),
  playheadMarker: document.getElementById('playhead-marker'),
  markersLeft: document.getElementById('markers-wing-left'),
  markersRight: document.getElementById('markers-wing-right'),
  restartBtn: document.getElementById('restart-btn'),
  playBtn: document.getElementById('play-btn'),
  playLabel: document.getElementById('play-label'),
  exportBtn: document.getElementById('export-btn'),
  importBtn: document.getElementById('import-btn'),
  importFile: document.getElementById('import-file'),
  resetBtn: document.getElementById('reset-btn'),
  toast: document.getElementById('toast'),
};

const timeValueEls = Array.from(document.querySelectorAll('.js-time-value'));
const transformInputs = [
  dom.posX,
  dom.posY,
  dom.posZ,
  dom.rotX,
  dom.rotY,
  dom.rotZ,
  dom.scale,
];

const transformFields = [
  { el: dom.posX, label: 'Position X', min: -LIMITS.position, max: LIMITS.position },
  { el: dom.posY, label: 'Position Y', min: -LIMITS.position, max: LIMITS.position },
  { el: dom.posZ, label: 'Position Z', min: -LIMITS.position, max: LIMITS.position },
  { el: dom.rotX, label: 'Rotation X', min: -LIMITS.rotation, max: LIMITS.rotation },
  { el: dom.rotY, label: 'Rotation Y', min: -LIMITS.rotation, max: LIMITS.rotation },
  { el: dom.rotZ, label: 'Rotation Z', min: -LIMITS.rotation, max: LIMITS.rotation },
  { el: dom.scale, label: 'Uniform scale', min: LIMITS.scaleMin, max: LIMITS.scaleMax },
];

const state = {
  selectedWing: DEFAULT_WING,
  currentTime: START_TIME,
  isPlaying: false,
  keyframes: createInitialKeyframes(),
};

let sceneRefs = null;
let lastFrameTime = performance.now();
let toastTimer = 0;

function makeKeyframe(time, position, rotation, scale) {
  return {
    time,
    position: [...position],
    rotation: [...rotation],
    scale,
  };
}

function createInitialKeyframes() {
  return {
    'wing-left': [
      makeKeyframe(0, [0, 0, 0], [0, 10, FOLD_ANGLE], 0.86),
      makeKeyframe(2, [0, 0, 0], [0, 10, FOLD_ANGLE], 0.86),
      makeKeyframe(8, [0, 0, 0], [0, 0, 0], 1),
      makeKeyframe(12, [0, 0, 0], [0, 0, 0], 1),
    ],
    'wing-right': [
      makeKeyframe(0, [0, 0, 0], [0, -10, -FOLD_ANGLE], 0.86),
      makeKeyframe(2, [0, 0, 0], [0, -10, -FOLD_ANGLE], 0.86),
      makeKeyframe(8, [0, 0, 0], [0, 0, 0], 1),
      makeKeyframe(12, [0, 0, 0], [0, 0, 0], 1),
    ],
  };
}

function cloneTransform(transform) {
  return {
    position: [...transform.position],
    rotation: [...transform.rotation],
    scale: transform.scale,
  };
}

function cloneKeyframes(keyframes) {
  const result = {};
  for (const wing of WINGS) {
    result[wing] = keyframes[wing].map((frame) => ({
      time: frame.time,
      ...cloneTransform(frame),
    }));
  }
  return result;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a, b, alpha) {
  return a + (b - a) * alpha;
}

function lerpVector3(a, b, alpha) {
  return [lerp(a[0], b[0], alpha), lerp(a[1], b[1], alpha), lerp(a[2], b[2], alpha)];
}

function formatFieldValue(value) {
  const rounded = Math.round((value + Number.EPSILON) * 1000) / 1000;
  if (Math.abs(rounded) < 0.0005) {
    return '0';
  }
  return String(rounded);
}

function formatSigned(value, digits = 1) {
  const factor = 10 ** digits;
  let rounded = Math.round(value * factor) / factor;
  if (Object.is(rounded, -0) || Math.abs(rounded) < 0.5 / factor) {
    rounded = 0;
  }
  const sign = rounded >= 0 ? '+' : '';
  return `${sign}${rounded.toFixed(digits)}`;
}

function timeToTrackPosition(time) {
  const ratio = clamp(time / DURATION, 0, 1);
  return `calc(${(ratio * 100).toFixed(3)}% + ${(9 - ratio * 18).toFixed(2)}px)`;
}

/* Scene construction */
function initScene() {
  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a12);
  scene.fog = new THREE.Fog(0x060a12, 25, 60);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 160);
  camera.position.set(6.5, 4.75, 9.8);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2.0, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.82;
  controls.panSpeed = 0.75;
  controls.minDistance = 6;
  controls.maxDistance = 24;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.screenSpacePanning = false;
  controls.update();
  controls.saveState();

  addLighting(scene);
  addEnvironment(scene);
  addPedestal(scene);
  addSatelliteBus(scene);

  const wings = {
    'wing-left': createWing('wing-left', scene),
    'wing-right': createWing('wing-right', scene),
  };

  return { renderer, scene, camera, controls, wings };
}

function addLighting(scene) {
  const hemisphere = new THREE.HemisphereLight(0xa8c9ff, 0x0a111d, 1.05);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xeef6ff, 2.55);
  keyLight.position.set(6.5, 12.5, 8.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 35;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -9;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.radius = 4;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xffa15c, 1.4);
  rimLight.position.set(-9, 6, -7);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0x4cc9f0, 0.82);
  fillLight.position.set(-5, 3.5, 9);
  scene.add(fillLight);

  const underGlow = new THREE.PointLight(0x38bdf8, 4.5, 7, 2);
  underGlow.position.set(0, 1.35, 0.5);
  scene.add(underGlow);
}

function addEnvironment(scene) {
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x050911,
    roughness: 0.94,
    metalness: 0.28,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(36, 36, 0x2b5a76, 0x163149);
  grid.position.y = 0.008;
  grid.material.transparent = true;
  grid.material.opacity = 0.5;
  grid.material.depthWrite = false;
  scene.add(grid);

  const ringGeometry = new THREE.RingGeometry(1, 1.012, 128);
  const ringConfigs = [
    { radius: 2.45, opacity: 0.3 },
    { radius: 3.6, opacity: 0.19 },
    { radius: 5.2, opacity: 0.12 },
  ];

  for (const config of ringConfigs) {
    const ring = new THREE.Mesh(
      ringGeometry,
      new THREE.MeshBasicMaterial({
        color: 0x4fb9db,
        transparent: true,
        opacity: config.opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(config.radius);
    ring.position.y = 0.015;
    scene.add(ring);
  }

  const padMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d1725,
    roughness: 0.34,
    metalness: 0.72,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.66, 0.075, 64), padMaterial);
  pad.position.y = 0.0375;
  pad.receiveShadow = true;
  pad.castShadow = true;
  scene.add(pad);

  const padRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.59, 0.016, 10, 72),
    new THREE.MeshStandardMaterial({
      color: 0x52bad6,
      emissive: 0x1a7b9d,
      emissiveIntensity: 0.95,
      metalness: 0.45,
      roughness: 0.26,
    }),
  );
  padRing.rotation.x = Math.PI / 2;
  padRing.position.y = 0.08;
  scene.add(padRing);

  addStarfield(scene);
}

function addStarfield(scene) {
  const count = 520;
  const positions = new Float32Array(count * 3);
  let seed = 91357;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let index = 0; index < count; index += 1) {
    const theta = random() * Math.PI * 2;
    const elevation = 0.05 + random() * 1.12;
    const radius = 44 + random() * 24;
    const horizontal = Math.cos(elevation) * radius;
    positions[index * 3] = Math.cos(theta) * horizontal;
    positions[index * 3 + 1] = Math.sin(elevation) * radius + 1.5;
    positions[index * 3 + 2] = Math.sin(theta) * horizontal;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xa8c9ff,
    size: 0.17,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(geometry, material);
  stars.name = 'starfield';
  scene.add(stars);
}

function addMesh(parent, geometry, material, position, options = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  if (position) {
    mesh.position.set(position[0], position[1], position[2]);
  }
  if (options.rotation) {
    mesh.rotation.set(options.rotation[0], options.rotation[1], options.rotation[2]);
  }
  mesh.castShadow = Boolean(options.castShadow);
  mesh.receiveShadow = Boolean(options.receiveShadow);
  parent.add(mesh);
  return mesh;
}

function addPedestal(scene) {
  const group = new THREE.Group();
  group.name = 'pedestal';

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x2a3648,
    roughness: 0.4,
    metalness: 0.68,
  });
  const midMetal = new THREE.MeshStandardMaterial({
    color: 0x52657e,
    roughness: 0.32,
    metalness: 0.72,
  });
  const lightMetal = new THREE.MeshStandardMaterial({
    color: 0x8297b0,
    roughness: 0.27,
    metalness: 0.78,
  });
  const glowMetal = new THREE.MeshStandardMaterial({
    color: 0x5ddcf7,
    emissive: 0x1692b8,
    emissiveIntensity: 1.15,
    roughness: 0.22,
    metalness: 0.45,
  });

  addMesh(group, new THREE.CylinderGeometry(1.08, 1.14, 0.12, 48), darkMetal, [0, 0.06, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(1.15, 1.15, 0.035, 48), midMetal, [0, 0.125, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(0.62, 0.68, 0.88, 40), midMetal, [0, 0.56, 0], {
    castShadow: true,
    receiveShadow: true,
  });

  const ribGeometry = new THREE.BoxGeometry(0.05, 0.72, 0.075);
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    const rib = addMesh(
      group,
      ribGeometry,
      darkMetal,
      [Math.cos(angle) * 0.65, 0.56, Math.sin(angle) * 0.65],
      { castShadow: true, receiveShadow: true },
    );
    rib.rotation.y = -angle;
  }

  addMesh(group, new THREE.CylinderGeometry(0.76, 0.76, 0.13, 44), lightMetal, [0, 1.065, 0], {
    castShadow: true,
    receiveShadow: true,
  });

  const collarGlow = addMesh(group, new THREE.TorusGeometry(0.765, 0.018, 10, 64), glowMetal, [0, 1.13, 0], {
    rotation: [Math.PI / 2, 0, 0],
  });
  collarGlow.castShadow = false;

  addMesh(group, new THREE.CylinderGeometry(0.46, 0.54, 0.43, 40), midMetal, [0, 1.345, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(0.82, 0.86, 0.12, 48), midMetal, [0, 1.62, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(0.7, 0.7, 0.025, 48), lightMetal, [0, 1.6925, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(0.38, 0.42, 0.185, 36), darkMetal, [0, 1.7975, 0], {
    castShadow: true,
    receiveShadow: true,
  });

  scene.add(group);
}

function addSatelliteBus(scene) {
  const group = new THREE.Group();
  group.name = 'satellite-bus';
  group.position.set(0, 2.47, 0);

  const coreMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b4d66,
    roughness: 0.34,
    metalness: 0.7,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x202c3d,
    roughness: 0.42,
    metalness: 0.65,
  });
  const goldFoil = new THREE.MeshStandardMaterial({
    color: 0xc3924d,
    roughness: 0.33,
    metalness: 0.8,
    emissive: 0x3b2308,
    emissiveIntensity: 0.22,
  });
  const lightMetal = new THREE.MeshStandardMaterial({
    color: 0x9bacbf,
    roughness: 0.26,
    metalness: 0.8,
  });
  const opticMaterial = new THREE.MeshStandardMaterial({
    color: 0x14485b,
    emissive: 0x28c7e8,
    emissiveIntensity: 1.55,
    roughness: 0.16,
    metalness: 0.36,
  });

  addMesh(group, new THREE.BoxGeometry(1.74, 1.16, 1.16), coreMaterial, [0, 0, 0], {
    castShadow: true,
    receiveShadow: true,
  });

  addMesh(group, new THREE.BoxGeometry(1.82, 0.075, 1.24), darkMetal, [0, 0.575, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(1.82, 0.075, 1.24), darkMetal, [0, -0.575, 0], {
    castShadow: true,
    receiveShadow: true,
  });

  const cornerGeometry = new THREE.BoxGeometry(0.075, 1.16, 0.075);
  for (const x of [-0.87, 0.87]) {
    for (const z of [-0.58, 0.58]) {
      addMesh(group, cornerGeometry, darkMetal, [x, 0, z], {
        castShadow: true,
        receiveShadow: true,
      });
    }
  }

  const foilTileFront = new THREE.BoxGeometry(0.63, 0.37, 0.028);
  const foilTileSide = new THREE.BoxGeometry(0.028, 0.37, 0.68);
  for (const z of [-0.592, 0.592]) {
    for (const x of [-0.335, 0.335]) {
      for (const y of [-0.205, 0.205]) {
        addMesh(group, foilTileFront, goldFoil, [x, y, z], {
          castShadow: true,
          receiveShadow: true,
        });
      }
    }
  }
  for (const x of [-0.879, 0.879]) {
    for (const y of [-0.205, 0.205]) {
      addMesh(group, foilTileSide, goldFoil, [x, y, 0], {
        castShadow: true,
        receiveShadow: true,
      });
    }
  }

  addMesh(group, new THREE.BoxGeometry(0.43, 0.19, 0.085), darkMetal, [0.36, 0.25, 0.61], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(
    group,
    new THREE.CylinderGeometry(0.078, 0.078, 0.065, 24),
    lightMetal,
    [0.36, 0.25, 0.67],
    { rotation: [Math.PI / 2, 0, 0], castShadow: true },
  );
  addMesh(
    group,
    new THREE.CylinderGeometry(0.05, 0.05, 0.016, 24),
    opticMaterial,
    [0.36, 0.25, 0.704],
    { rotation: [Math.PI / 2, 0, 0] },
  );

  addMesh(group, new THREE.CylinderGeometry(0.11, 0.13, 0.08, 20), darkMetal, [-0.38, 0.62, -0.2], {
    castShadow: true,
  });
  addMesh(group, new THREE.CylinderGeometry(0.026, 0.032, 0.46, 14), lightMetal, [-0.38, 0.82, -0.2], {
    castShadow: true,
  });

  const dishPoints = [];
  for (let step = 0; step <= 12; step += 1) {
    const t = step / 12;
    dishPoints.push(new THREE.Vector2(0.045 + t * 0.33, t * t * 0.16));
  }
  const dishMaterial = new THREE.MeshStandardMaterial({
    color: 0xa6b7cb,
    roughness: 0.24,
    metalness: 0.82,
    side: THREE.DoubleSide,
  });
  const dishGroup = new THREE.Group();
  dishGroup.position.set(-0.38, 1.04, -0.2);
  dishGroup.rotation.set(0.85, 0.25, 0);
  const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPoints, 36), dishMaterial);
  dish.castShadow = true;
  dishGroup.add(dish);
  const feedRod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.25, 10), lightMetal);
  feedRod.position.y = 0.125;
  dishGroup.add(feedRod);
  const feedTip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), opticMaterial);
  feedTip.position.y = 0.26;
  dishGroup.add(feedTip);
  group.add(dishGroup);

  for (const wing of WINGS) {
    const dir = wing === 'wing-left' ? -1 : 1;
    addMesh(group, new THREE.BoxGeometry(0.16, 0.46, 0.46), darkMetal, [dir * 0.92, 0.09, 0], {
      castShadow: true,
      receiveShadow: true,
    });
    addMesh(
      group,
      new THREE.CylinderGeometry(0.1, 0.1, 0.4, 22),
      lightMetal,
      [dir * 1.08, 0.09, 0],
      { rotation: [0, 0, Math.PI / 2], castShadow: true },
    );
  }

  scene.add(group);
}

function createWing(wing, scene) {
  const dir = wing === 'wing-left' ? -1 : 1;
  const isLeft = wing === 'wing-left';
  const accentHex = isLeft ? 0x38bdf8 : 0xf2a33a;
  const accentCss = isLeft ? '#38bdf8' : '#f2a33a';
  const emissiveHex = isLeft ? 0x0a3d5a : 0x5c3309;
  const cellColors = isLeft ? [0x197fa6, 0x269ec8, 0x136d91] : [0xb97120, 0xd38c30, 0x965b18];

  const group = new THREE.Group();
  group.name = wing;

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: isLeft ? 0x1e425b : 0x45331e,
    roughness: 0.38,
    metalness: 0.68,
  });
  const trimMaterial = new THREE.MeshStandardMaterial({
    color: isLeft ? 0x3d718e : 0x926c37,
    roughness: 0.3,
    metalness: 0.78,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.55,
    roughness: 0.24,
    metalness: 0.52,
  });
  const backMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d1623,
    roughness: 0.56,
    metalness: 0.45,
  });
  const conductorMaterial = new THREE.MeshStandardMaterial({
    color: 0xb6cfdf,
    roughness: 0.24,
    metalness: 0.8,
  });
  const cellMaterials = cellColors.map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color,
        emissive: emissiveHex,
        emissiveIntensity: isLeft ? 0.42 : 0.36,
        roughness: 0.26,
        metalness: 0.5,
      }),
  );

  addMesh(group, new THREE.CylinderGeometry(0.19, 0.19, 0.3, 28), frameMaterial, [0, 0, 0], {
    rotation: [Math.PI / 2, 0, 0],
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(
    group,
    new THREE.TorusGeometry(0.192, 0.019, 10, 36),
    accentMaterial,
    [0, 0, 0.158],
    { castShadow: true },
  );
  addMesh(
    group,
    new THREE.TorusGeometry(0.192, 0.019, 10, 36),
    accentMaterial,
    [0, 0, -0.158],
    { castShadow: true },
  );

  addMesh(group, new THREE.BoxGeometry(0.38, 0.14, 0.18), frameMaterial, [dir * 0.36, 0, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(0.4, 0.028, 0.16), trimMaterial, [dir * 0.36, 0.105, 0], {
    castShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(0.4, 0.028, 0.16), trimMaterial, [dir * 0.36, -0.105, 0], {
    castShadow: true,
  });

  const panelCenter = dir * 1.66;
  addMesh(group, new THREE.BoxGeometry(2.28, 1.36, 0.085), frameMaterial, [panelCenter, 0, 0], {
    castShadow: true,
    receiveShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(2.28, 0.035, 0.1), trimMaterial, [panelCenter, 0.6625, 0], {
    castShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(2.28, 0.035, 0.1), trimMaterial, [panelCenter, -0.6625, 0], {
    castShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(0.04, 1.36, 0.11), accentMaterial, [dir * 2.78, 0, 0], {
    castShadow: true,
  });
  addMesh(group, new THREE.BoxGeometry(0.035, 1.36, 0.11), trimMaterial, [dir * 0.5375, 0, 0], {
    castShadow: true,
  });

  addMesh(group, new THREE.BoxGeometry(2.12, 1.2, 0.014), backMaterial, [panelCenter, 0, -0.052], {
    receiveShadow: true,
  });
  for (const y of [-0.36, 0, 0.36]) {
    addMesh(group, new THREE.BoxGeometry(2.1, 0.022, 0.014), trimMaterial, [panelCenter, y, -0.061]);
  }

  const innerWidth = 2.04;
  const innerHeight = 1.12;
  const columns = 6;
  const rows = 3;
  const gap = 0.045;
  const cellWidth = (innerWidth - gap * (columns - 1)) / columns;
  const cellHeight = (innerHeight - gap * (rows - 1)) / rows;
  const cellGeometry = new THREE.BoxGeometry(cellWidth, cellHeight, 0.022);

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const offsetX = (column - (columns - 1) / 2) * (cellWidth + gap);
      const offsetY = (row - (rows - 1) / 2) * (cellHeight + gap);
      addMesh(
        group,
        cellGeometry,
        cellMaterials[(row * 2 + column) % cellMaterials.length],
        [panelCenter + offsetX, offsetY, 0.052],
        { receiveShadow: true },
      );
    }
  }

  for (const offsetX of [-0.38, 0.38]) {
    addMesh(
      group,
      new THREE.BoxGeometry(0.011, 1.04, 0.006),
      conductorMaterial,
      [panelCenter + offsetX, 0, 0.0655],
    );
  }

  const outlineGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.36, 1.44, 0.16));
  const outlineMaterial = new THREE.LineBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.95,
    depthTest: true,
  });
  const outline = new THREE.LineSegments(outlineGeometry, outlineMaterial);
  outline.position.set(panelCenter, 0, 0);
  outline.visible = false;
  outline.renderOrder = 4;
  group.add(outline);

  const mount = WING_MOUNTS[wing];
  group.position.copy(mount);
  scene.add(group);

  return {
    group,
    outline,
    cellMaterials,
    accentMaterial,
    baseEmissive: isLeft ? 0.42 : 0.36,
    selectedEmissive: isLeft ? 0.64 : 0.58,
    accentCss,
  };
}

/* State evaluation and rendering */
function evaluateWing(wing, time) {
  const frames = state.keyframes[wing];
  if (time <= frames[0].time) {
    return cloneTransform(frames[0]);
  }
  if (time >= frames[frames.length - 1].time) {
    return cloneTransform(frames[frames.length - 1]);
  }

  for (let index = 0; index < frames.length - 1; index += 1) {
    const start = frames[index];
    const end = frames[index + 1];
    if (time >= start.time && time <= end.time) {
      const span = end.time - start.time;
      const alpha = span <= 0 ? 0 : (time - start.time) / span;
      return {
        position: lerpVector3(start.position, end.position, alpha),
        rotation: lerpVector3(start.rotation, end.rotation, alpha),
        scale: lerp(start.scale, end.scale, alpha),
      };
    }
  }

  return cloneTransform(frames[frames.length - 1]);
}

function applyWingTransform(wingRef, transform) {
  const mount = WING_MOUNTS[wingRef.group.name];
  wingRef.group.position.set(
    mount.x + transform.position[0],
    mount.y + transform.position[1],
    mount.z + transform.position[2],
  );
  wingRef.group.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation[0]),
    THREE.MathUtils.degToRad(transform.rotation[1]),
    THREE.MathUtils.degToRad(transform.rotation[2]),
    'XYZ',
  );
  wingRef.group.scale.setScalar(transform.scale);
  wingRef.group.updateMatrixWorld(true);
}

function applyEvaluatedState(options = {}) {
  const { syncFields = true, forceFields = false } = options;
  const transforms = {};

  for (const wing of WINGS) {
    const transform = evaluateWing(wing, state.currentTime);
    transforms[wing] = transform;
    applyWingTransform(sceneRefs.wings[wing], transform);
  }

  updateTelemetry(transforms);
  updateTimeUI();

  if (syncFields) {
    const activeElement = document.activeElement;
    const isEditing = transformInputs.includes(activeElement);
    if (forceFields || !isEditing) {
      populateTransformFields(transforms[state.selectedWing]);
    }
  }
}

function updateWingSelectionVisuals() {
  dom.transformPanel.dataset.wing = state.selectedWing;
  dom.wingChipLabel.textContent = state.selectedWing;
  dom.wingSelect.value = state.selectedWing;

  for (const wing of WINGS) {
    const wingRef = sceneRefs.wings[wing];
    const selected = wing === state.selectedWing;
    wingRef.outline.visible = selected;
    wingRef.accentMaterial.emissiveIntensity = selected ? 1.08 : 0.55;
    for (const material of wingRef.cellMaterials) {
      material.emissiveIntensity = selected ? wingRef.selectedEmissive : wingRef.baseEmissive;
    }
  }
}

function populateTransformFields(transform) {
  dom.posX.value = formatFieldValue(transform.position[0]);
  dom.posY.value = formatFieldValue(transform.position[1]);
  dom.posZ.value = formatFieldValue(transform.position[2]);
  dom.rotX.value = formatFieldValue(transform.rotation[0]);
  dom.rotY.value = formatFieldValue(transform.rotation[1]);
  dom.rotZ.value = formatFieldValue(transform.rotation[2]);
  dom.scale.value = formatFieldValue(transform.scale);
  for (const input of transformInputs) {
    setFieldInvalid(input, false);
  }
}

function setFieldInvalid(input, invalid) {
  const field = input.closest('.axis-field');
  if (field) {
    field.classList.toggle('is-invalid', invalid);
  }
  if (invalid) {
    input.setAttribute('aria-invalid', 'true');
  } else {
    input.removeAttribute('aria-invalid');
  }
}

function clearTransformError() {
  dom.transformFeedback.textContent = '';
  for (const input of transformInputs) {
    setFieldInvalid(input, false);
  }
}

function markInvalidFields(elements) {
  for (const input of transformInputs) {
    setFieldInvalid(input, elements.includes(input));
  }
}

function readTransformFields() {
  clearTransformError();

  const missing = transformFields.filter((field) => field.el.value.trim() === '');
  if (missing.length > 0) {
    markInvalidFields(missing.map((field) => field.el));
    throw new Error('Incomplete transform: enter numeric values for all position, rotation, and scale fields. No changes were applied.');
  }

  const nonNumeric = transformFields.filter((field) => !NUMERIC_PATTERN.test(field.el.value.trim()));
  if (nonNumeric.length > 0) {
    markInvalidFields(nonNumeric.map((field) => field.el));
    const first = nonNumeric[0];
    throw new Error(`${first.label} must be numeric (received "${first.el.value.trim()}"). No changes were applied.`);
  }

  const outOfRange = transformFields.filter((field) => {
    const value = Number(field.el.value.trim());
    return !Number.isFinite(value) || value < field.min || value > field.max;
  });
  if (outOfRange.length > 0) {
    markInvalidFields(outOfRange.map((field) => field.el));
    const first = outOfRange[0];
    throw new Error(`${first.label} must be between ${first.min} and ${first.max}. No changes were applied.`);
  }

  return {
    position: [Number(dom.posX.value.trim()), Number(dom.posY.value.trim()), Number(dom.posZ.value.trim())],
    rotation: [Number(dom.rotX.value.trim()), Number(dom.rotY.value.trim()), Number(dom.rotZ.value.trim())],
    scale: Number(dom.scale.value.trim()),
  };
}

function upsertKeyframe(wing, time, transform) {
  const frames = state.keyframes[wing];
  const keyframe = {
    time: Math.round(time * 100) / 100,
    ...cloneTransform(transform),
  };
  const existingIndex = frames.findIndex((frame) => Math.abs(frame.time - keyframe.time) < 0.005);
  if (existingIndex >= 0) {
    frames[existingIndex] = keyframe;
  } else {
    frames.push(keyframe);
    frames.sort((a, b) => a.time - b.time);
  }
}

function updateTelemetry(transforms) {
  const left = transforms['wing-left'];
  const right = transforms['wing-right'];
  const leftExtension = clamp(1 - Math.abs(left.rotation[2]) / FOLD_ANGLE, 0, 1);
  const rightExtension = clamp(1 - Math.abs(right.rotation[2]) / FOLD_ANGLE, 0, 1);

  dom.leftExtension.textContent = `${Math.round(leftExtension * 100)}%`;
  dom.rightExtension.textContent = `${Math.round(rightExtension * 100)}%`;
  dom.leftMeter.style.width = `${(leftExtension * 100).toFixed(1)}%`;
  dom.rightMeter.style.width = `${(rightExtension * 100).toFixed(1)}%`;
  dom.leftMeta.textContent = `θz ${formatSigned(left.rotation[2])}° · S ${left.scale.toFixed(2)}`;
  dom.rightMeta.textContent = `θz ${formatSigned(right.rotation[2])}° · S ${right.scale.toFixed(2)}`;

  const averageExtension = (leftExtension + rightExtension) / 2;
  let phase = 'stowed';
  let label = 'STOWED';
  if (averageExtension > 0.96) {
    phase = 'deployed';
    label = 'DEPLOYED';
  } else if (averageExtension > 0.04) {
    phase = 'deploying';
    label = 'DEPLOYING';
  }
  dom.phaseBadge.dataset.phase = phase;
  dom.phaseBadge.textContent = label;
}

function updateTimeUI() {
  const time = clamp(state.currentTime, 0, DURATION);
  const display = `${time.toFixed(2)} s`;
  const ratio = time / DURATION;

  dom.timeDisplay.textContent = display;
  dom.telemetryTime.textContent = display;
  for (const element of timeValueEls) {
    element.textContent = time.toFixed(2);
  }

  dom.timeSlider.value = time.toFixed(2);
  dom.timeSlider.style.setProperty('--progress', `${(ratio * 100).toFixed(3)}%`);
  dom.timeSlider.setAttribute('aria-valuetext', `${time.toFixed(2)} seconds`);
  dom.playheadMarker.style.left = timeToTrackPosition(time);
  updateMarkerCurrentState();
}

function renderMarkers() {
  const rails = {
    'wing-left': dom.markersLeft,
    'wing-right': dom.markersRight,
  };

  for (const wing of WINGS) {
    const rail = rails[wing];
    rail.replaceChildren();
    for (const frame of state.keyframes[wing]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'keyframe-marker';
      button.dataset.time = String(frame.time);
      button.dataset.wing = wing;
      button.style.left = timeToTrackPosition(frame.time);
      button.style.setProperty('--marker-color', WING_COLORS[wing]);
      button.style.setProperty('--marker-soft', WING_SOFTS[wing]);
      button.setAttribute('aria-label', `${wing} keyframe at ${frame.time.toFixed(2)} seconds`);
      button.title = `${wing} keyframe · ${frame.time.toFixed(2)} s`;
      button.addEventListener('click', () => {
        seekToTime(frame.time);
      });
      rail.appendChild(button);
    }
  }

  updateKeyframeCounts();
  updateMarkerCurrentState();
}

function updateKeyframeCounts() {
  const total = WINGS.reduce((sum, wing) => sum + state.keyframes[wing].length, 0);
  dom.keyframeCount.textContent = `${total} keyframe${total === 1 ? '' : 's'}`;
  dom.telemetryKeys.textContent = `${total} total`;
}

function updateMarkerCurrentState() {
  const markers = document.querySelectorAll('.keyframe-marker');
  for (const marker of markers) {
    const time = Number(marker.dataset.time);
    marker.classList.toggle('is-current', Math.abs(time - state.currentTime) < 0.005);
  }
}

function updatePlaybackUI() {
  dom.playBtn.classList.toggle('is-playing', state.isPlaying);
  dom.playBtn.setAttribute('aria-pressed', String(state.isPlaying));
  dom.playLabel.textContent = state.isPlaying ? 'Pause' : 'Play';
}

/* Interaction handlers */
function selectWing(wing) {
  if (!WINGS.includes(wing)) {
    dom.wingSelect.value = state.selectedWing;
    return;
  }
  state.selectedWing = wing;
  clearTransformError();
  updateWingSelectionVisuals();
  applyEvaluatedState({ syncFields: true, forceFields: true });
}

function seekToTime(rawTime) {
  const numeric = Number(rawTime);
  if (!Number.isFinite(numeric)) {
    return;
  }
  state.isPlaying = false;
  updatePlaybackUI();
  state.currentTime = Math.round(clamp(numeric, 0, DURATION) * 100) / 100;
  clearTransformError();
  applyEvaluatedState({ syncFields: true, forceFields: true });
}

function togglePlayback() {
  if (state.isPlaying) {
    state.isPlaying = false;
    state.currentTime = Math.round(state.currentTime * 100) / 100;
    updatePlaybackUI();
    applyEvaluatedState({ syncFields: true, forceFields: false });
    return;
  }

  if (state.currentTime >= DURATION - 0.005) {
    state.currentTime = START_TIME;
  }
  lastFrameTime = performance.now();
  state.isPlaying = true;
  clearTransformError();
  updatePlaybackUI();
  applyEvaluatedState({ syncFields: true, forceFields: true });
}

function restartPlayback() {
  state.isPlaying = false;
  state.currentTime = START_TIME;
  clearTransformError();
  updatePlaybackUI();
  applyEvaluatedState({ syncFields: true, forceFields: true });
  showToast('Rewound to start time. Keyframe edits were preserved.', 'info');
}

function applyTransformFromForm(event) {
  if (event) {
    event.preventDefault();
  }

  let transform;
  try {
    transform = readTransformFields();
  } catch (error) {
    dom.transformFeedback.textContent = error.message;
    return;
  }

  state.isPlaying = false;
  updatePlaybackUI();

  const keyTime = Math.round(state.currentTime * 100) / 100;
  state.currentTime = keyTime;

  applyWingTransform(sceneRefs.wings[state.selectedWing], transform);
  upsertKeyframe(state.selectedWing, keyTime, transform);
  renderMarkers();
  applyEvaluatedState({ syncFields: true, forceFields: true });

  showToast(`Keyframe saved for ${state.selectedWing} at ${keyTime.toFixed(2)} s.`, 'success');
}

function buildExportPayload() {
  return {
    format: 'array-deployment-choreographer',
    version: 1,
    duration: DURATION,
    startTime: START_TIME,
    keyframes: cloneKeyframes(state.keyframes),
  };
}

function exportJSON() {
  const payload = buildExportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'array-deployment-choreographer.json';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  showToast('Timeline exported as JSON.', 'success');
}

function strictNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed !== '' && NUMERIC_PATTERN.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function parseImportedVector(value, label, wing, index, min, max) {
  let components;
  if (Array.isArray(value)) {
    components = value;
  } else if (value && typeof value === 'object') {
    components = [value.x, value.y, value.z];
  } else {
    throw new Error(`${wing} keyframe ${index + 1} needs a "${label}" array of three numbers.`);
  }

  if (components.length !== 3) {
    throw new Error(`${wing} keyframe ${index + 1} "${label}" must contain exactly three values.`);
  }

  return components.map((rawValue, axisIndex) => {
    const numeric = strictNumber(rawValue);
    const axis = 'XYZ'[axisIndex];
    if (numeric === null) {
      throw new Error(`${wing} keyframe ${index + 1} ${label} ${axis} must be numeric.`);
    }
    if (numeric < min || numeric > max) {
      throw new Error(`${wing} keyframe ${index + 1} ${label} ${axis} must be between ${min} and ${max}.`);
    }
    return numeric;
  });
}

function validateImportedKeyframe(item, wing, index) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error(`${wing} keyframe ${index + 1} must be an object.`);
  }

  const time = strictNumber(item.time ?? item.t);
  if (time === null) {
    throw new Error(`${wing} keyframe ${index + 1} needs a numeric "time".`);
  }
  if (time < 0 || time > DURATION) {
    throw new Error(`${wing} keyframe ${index + 1} time must be between 0 and ${DURATION} seconds.`);
  }

  const position = parseImportedVector(item.position, 'position', wing, index, -LIMITS.position, LIMITS.position);
  const rotation = parseImportedVector(item.rotation, 'rotation', wing, index, -LIMITS.rotation, LIMITS.rotation);

  let scaleSource = item.scale;
  if (scaleSource && typeof scaleSource === 'object') {
    scaleSource = scaleSource.uniform ?? scaleSource.x ?? scaleSource.y ?? scaleSource.z;
  }
  const scale = strictNumber(scaleSource);
  if (scale === null) {
    throw new Error(`${wing} keyframe ${index + 1} needs a numeric "scale".`);
  }
  if (scale < LIMITS.scaleMin || scale > LIMITS.scaleMax) {
    throw new Error(`${wing} keyframe ${index + 1} scale must be between ${LIMITS.scaleMin} and ${LIMITS.scaleMax}.`);
  }

  return {
    time: Math.round(time * 100) / 100,
    position,
    rotation,
    scale,
  };
}

function parseAndValidateImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('The JSON root must be an object or keyframe array.');
  }

  let source = null;
  if (parsed.keyframes && typeof parsed.keyframes === 'object' && !Array.isArray(parsed.keyframes)) {
    source = parsed.keyframes;
  } else if (Array.isArray(parsed)) {
    source = {
      'wing-left': [],
      'wing-right': [],
    };
    parsed.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`Keyframe entry ${index + 1} must be an object.`);
      }
      const target = entry.wing ?? entry.name ?? entry.track;
      if (!WINGS.includes(target)) {
        throw new Error(`Keyframe entry ${index + 1} must target wing-left or wing-right.`);
      }
      source[target].push(entry);
    });
  } else if (Array.isArray(parsed['wing-left']) || Array.isArray(parsed['wing-right'])) {
    source = parsed;
  } else {
    throw new Error('Missing a "keyframes" object with wing-left and wing-right tracks.');
  }

  if (
    parsed.duration !== undefined &&
    (typeof parsed.duration !== 'number' || !Number.isFinite(parsed.duration) || parsed.duration <= 0)
  ) {
    throw new Error('The optional "duration" value must be a positive number.');
  }

  const validated = {};
  for (const wing of WINGS) {
    const track = source[wing];
    if (!Array.isArray(track) || track.length === 0) {
      throw new Error(`Track "${wing}" must contain at least one keyframe.`);
    }

    const frames = track
      .map((item, index) => validateImportedKeyframe(item, wing, index))
      .sort((a, b) => a.time - b.time);

    const deduped = [];
    for (const frame of frames) {
      if (deduped.length > 0 && Math.abs(deduped[deduped.length - 1].time - frame.time) < 0.005) {
        deduped[deduped.length - 1] = frame;
      } else {
        deduped.push(frame);
      }
    }
    validated[wing] = deduped;
  }

  return validated;
}

async function handleImportFile() {
  const file = dom.importFile.files && dom.importFile.files[0];
  if (!file) {
    return;
  }

  try {
    const text = await file.text();
    const importedKeyframes = parseAndValidateImport(text);

    state.keyframes = importedKeyframes;
    state.isPlaying = false;
    state.currentTime = Math.round(clamp(state.currentTime, 0, DURATION) * 100) / 100;

    clearTransformError();
    updatePlaybackUI();
    renderMarkers();
    applyEvaluatedState({ syncFields: true, forceFields: true });

    const total = WINGS.reduce((sum, wing) => sum + state.keyframes[wing].length, 0);
    showToast(`Timeline imported: ${total} keyframes restored.`, 'success');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown validation error.';
    showToast(`Import rejected: ${message} Current work was kept.`, 'error', 6500);
  } finally {
    dom.importFile.value = '';
  }
}

function resetScene() {
  state.keyframes = createInitialKeyframes();
  state.selectedWing = DEFAULT_WING;
  state.currentTime = START_TIME;
  state.isPlaying = false;

  clearTransformError();
  updatePlaybackUI();
  updateWingSelectionVisuals();
  renderMarkers();
  sceneRefs.controls.reset();
  applyEvaluatedState({ syncFields: true, forceFields: true });

  showToast('Scene reset to initial geometry, keyframes, selection, and start time.', 'success');
}

function showToast(message, tone = 'info', duration = 3400) {
  window.clearTimeout(toastTimer);
  dom.toast.textContent = message;
  dom.toast.dataset.tone = tone;
  dom.toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  dom.toast.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
  dom.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, duration);
}

function resizeScene() {
  const width = Math.max(1, Math.floor(dom.stage.clientWidth));
  const height = Math.max(1, Math.floor(dom.stage.clientHeight));
  sceneRefs.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  sceneRefs.renderer.setSize(width, height, false);
  sceneRefs.camera.aspect = width / height;
  sceneRefs.camera.updateProjectionMatrix();
}

function bindEvents() {
  dom.wingSelect.addEventListener('change', (event) => {
    selectWing(event.target.value);
  });

  dom.transformForm.addEventListener('submit', applyTransformFromForm);

  for (const input of transformInputs) {
    input.addEventListener('input', () => {
      setFieldInvalid(input, false);
      if (dom.transformFeedback.textContent) {
        dom.transformFeedback.textContent = '';
      }
    });
  }

  dom.timeSlider.addEventListener('input', (event) => {
    seekToTime(event.target.value);
  });

  dom.restartBtn.addEventListener('click', restartPlayback);
  dom.playBtn.addEventListener('click', togglePlayback);
  dom.exportBtn.addEventListener('click', exportJSON);

  dom.importBtn.addEventListener('click', () => {
    dom.importFile.value = '';
    dom.importFile.click();
  });
  dom.importFile.addEventListener('change', handleImportFile);
  dom.resetBtn.addEventListener('click', resetScene);

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const target = event.target;
    const isControlFocused =
      target instanceof HTMLElement &&
      (target.matches('input, select, textarea, button, a') || target.isContentEditable);
    if (isControlFocused) {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      togglePlayback();
    }
  });

  if ('ResizeObserver' in window) {
    const resizeObserver = new ResizeObserver(resizeScene);
    resizeObserver.observe(dom.stage);
  }
  window.addEventListener('resize', resizeScene);
}

function animate(now) {
  const delta = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 0.1);
  lastFrameTime = now;

  if (state.isPlaying) {
    const nextTime = state.currentTime + delta;
    if (nextTime >= DURATION) {
      state.currentTime = DURATION;
      state.isPlaying = false;
      updatePlaybackUI();
    } else {
      state.currentTime = nextTime;
    }
    applyEvaluatedState({ syncFields: true, forceFields: false });
  }

  sceneRefs.controls.update();
  sceneRefs.renderer.render(sceneRefs.scene, sceneRefs.camera);
  window.requestAnimationFrame(animate);
}

function init() {
  sceneRefs = initScene();
  bindEvents();
  updateWingSelectionVisuals();
  renderMarkers();
  updatePlaybackUI();
  applyEvaluatedState({ syncFields: true, forceFields: true });
  resizeScene();
  window.requestAnimationFrame(animate);
}

init();
