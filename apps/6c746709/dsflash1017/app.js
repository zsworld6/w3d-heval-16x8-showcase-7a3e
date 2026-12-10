import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TAU = Math.PI * 2;
const TERRAIN_SIZE = 100;
const SEA_LEVEL = 2.6;
const DEFAULTS = Object.freeze({
  amplitude: 4.5,
  wavelength: 18.5,
  phase: 0,
  resolution: 96,
});
const LIMITS = Object.freeze({
  amplitude: { min: 0.5, max: 9, label: 'Amplitude' },
  wavelength: { min: 5, max: 36, label: 'Wavelength' },
  phase: { min: -180, max: 180, label: 'Phase' },
  resolution: { min: 16, max: 160, label: 'Grid resolution', integer: true },
});

const canvas = document.querySelector('#scene');
const form = document.querySelector('#terrainForm');
const validation = document.querySelector('#validationMessage');
const validationText = document.querySelector('#validationText');
const gridBadge = document.querySelector('#gridBadge');
const resetButton = document.querySelector('#resetButton');
const clearProbeButton = document.querySelector('#clearProbeButton');
const probeEmpty = document.querySelector('#probeEmpty');
const probeData = document.querySelector('#probeData');
const probeX = document.querySelector('#probeX');
const probeY = document.querySelector('#probeY');
const probeZ = document.querySelector('#probeZ');
const probeVertex = document.querySelector('#probeVertex');
const probeDepth = document.querySelector('#probeDepth');

const fields = {
  amplitude: {
    input: document.querySelector('#amplitude'),
    slider: document.querySelector('#amplitudeRange'),
    wrapper: document.querySelector('[data-field="amplitude"]'),
  },
  wavelength: {
    input: document.querySelector('#wavelength'),
    slider: document.querySelector('#wavelengthRange'),
    wrapper: document.querySelector('[data-field="wavelength"]'),
  },
  phase: {
    input: document.querySelector('#phase'),
    slider: document.querySelector('#phaseRange'),
    wrapper: document.querySelector('[data-field="phase"]'),
  },
  resolution: {
    input: document.querySelector('#resolution'),
    slider: document.querySelector('#resolutionRange'),
    wrapper: document.querySelector('[data-field="resolution"]'),
  },
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x061a20, 0.0031);

const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 900);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = false;
controls.minDistance = 42;
controls.maxDistance = 275;
controls.minPolarAngle = 0.24;
controls.maxPolarAngle = Math.PI * 0.485;
controls.rotateSpeed = 0.58;
controls.zoomSpeed = 0.72;
controls.target.set(-13, -3.5, 0);
controls.addEventListener('change', () => {
  if (pointerState) {
    pointerState.moved = true;
  }
});

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(520, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x06161f) },
      horizonColor: { value: new THREE.Color(0x0e3c43) },
      bottomColor: { value: new THREE.Color(0x02090c) },
      glowColor: { value: new THREE.Color(0x1a7775) },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 glowColor;
      varying vec3 vWorldPosition;
      void main() {
        vec3 direction = normalize(vWorldPosition);
        float heightMix = smoothstep(-0.5, 0.22, direction.y);
        vec3 color = mix(bottomColor, horizonColor, heightMix);
        color = mix(color, topColor, smoothstep(0.08, 0.92, direction.y));
        vec3 glowDirection = normalize(vec3(-0.42, 0.38, 0.55));
        float glow = pow(max(dot(direction, glowDirection), 0.0), 6.0);
        color += glowColor * glow * 0.18;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }),
);
scene.add(sky);

const hemisphereLight = new THREE.HemisphereLight(0xb8f7e9, 0x020d12, 1.55);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xebfff8, 2.45);
keyLight.position.set(42, 72, 28);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -70;
keyLight.shadow.camera.right = 70;
keyLight.shadow.camera.top = 70;
keyLight.shadow.camera.bottom = -70;
keyLight.shadow.camera.near = 20;
keyLight.shadow.camera.far = 180;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.035;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffb978, 1.05);
fillLight.position.set(-56, 24, -38);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0x5bc9d2, 1.25);
rimLight.position.set(36, 12, -62);
scene.add(rimLight);

const ambientLight = new THREE.AmbientLight(0x183d41, 0.55);
scene.add(ambientLight);

const waterUniforms = {
  uTime: { value: 0 },
  uColorA: { value: new THREE.Color(0x2b9b97) },
  uColorB: { value: new THREE.Color(0x8ce9dd) },
};

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(290, 290, 1, 1),
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: waterUniforms,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vWorldPosition;

      float gridLine(float coordinate, float spacing, float width) {
        float distanceToLine = abs(fract(coordinate / spacing - 0.5) - 0.5) * spacing;
        return 1.0 - smoothstep(0.0, width, distanceToLine);
      }

      void main() {
        vec3 toCamera = cameraPosition - vWorldPosition;
        vec3 viewDirection = normalize(toCamera);
        float distanceToCamera = length(toCamera);
        float fresnel = pow(1.0 - abs(viewDirection.y), 2.4);
        float grid = max(gridLine(vWorldPosition.x, 10.0, 0.055), gridLine(vWorldPosition.z, 10.0, 0.055));
        float largeGrid = max(gridLine(vWorldPosition.x, 50.0, 0.09), gridLine(vWorldPosition.z, 50.0, 0.09));
        float rippleA = sin(vWorldPosition.x * 0.29 + uTime * 0.42);
        float rippleB = sin(vWorldPosition.z * 0.34 - uTime * 0.34);
        float shimmer = rippleA * rippleB * 0.5 + 0.5;
        float edgeFade = 1.0 - smoothstep(95.0, 260.0, distanceToCamera);
        vec3 color = mix(uColorA, uColorB, 0.22 + shimmer * 0.34 + fresnel * 0.35);
        float alpha = (0.105 + grid * 0.075 + largeGrid * 0.07 + fresnel * 0.11 + shimmer * 0.018) * edgeFade;
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = SEA_LEVEL;
water.renderOrder = 2;
scene.add(water);

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.93,
  metalness: 0.04,
});

const terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMaterial);
terrainMesh.castShadow = true;
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

const skirtMaterial = new THREE.MeshStandardMaterial({
  color: 0x0a252d,
  roughness: 0.96,
  metalness: 0.02,
  side: THREE.DoubleSide,
});
let skirtMesh = null;

const boundaryMaterial = new THREE.LineBasicMaterial({
  color: 0x86eee0,
  transparent: true,
  opacity: 0.34,
  depthWrite: false,
});
let boundaryLine = null;

const probeGroup = new THREE.Group();
probeGroup.visible = false;
probeGroup.renderOrder = 6;
scene.add(probeGroup);

const probeRingMaterial = new THREE.MeshBasicMaterial({
  color: 0xffd28b,
  transparent: true,
  opacity: 0.95,
  side: THREE.DoubleSide,
  depthWrite: false,
  depthTest: false,
});
const probeRing = new THREE.Mesh(new THREE.RingGeometry(1.42, 1.7, 64), probeRingMaterial);
probeRing.rotation.x = -Math.PI / 2;
probeRing.position.y = 0.11;
probeRing.renderOrder = 7;
probeGroup.add(probeRing);

const probeInnerRing = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.42, 40),
  new THREE.MeshBasicMaterial({
    color: 0xffe3b4,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
  }),
);
probeInnerRing.rotation.x = -Math.PI / 2;
probeInnerRing.position.y = 0.12;
probeInnerRing.renderOrder = 7;
probeGroup.add(probeInnerRing);

const probeStem = new THREE.Mesh(
  new THREE.CylinderGeometry(0.055, 0.085, 3.8, 8),
  new THREE.MeshBasicMaterial({
    color: 0xffd28b,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  }),
);
probeStem.position.y = 1.85;
probeStem.renderOrder = 6;
probeGroup.add(probeStem);

const probeCap = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.35, 0),
  new THREE.MeshBasicMaterial({
    color: 0xffdf9f,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    depthTest: false,
  }),
);
probeCap.position.y = 3.85;
probeCap.renderOrder = 7;
probeGroup.add(probeCap);

function createGlowTexture() {
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const context = glowCanvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 228, 176, 0.95)');
  gradient.addColorStop(0.18, 'rgba(255, 202, 120, 0.48)');
  gradient.addColorStop(0.52, 'rgba(255, 176, 96, 0.12)');
  gradient.addColorStop(1, 'rgba(255, 164, 76, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(glowCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const probeGlow = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: createGlowTexture(),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  }),
);
probeGlow.position.y = 3.85;
probeGlow.scale.set(4.7, 4.7, 1);
probeGlow.renderOrder = 8;
probeGroup.add(probeGlow);

const particleCount = 520;
const particlePositions = new Float32Array(particleCount * 3);
const particleSpeeds = new Float32Array(particleCount);
const particlePhases = new Float32Array(particleCount);
const particleRandom = mulberry32(196701);
for (let index = 0; index < particleCount; index += 1) {
  particlePositions[index * 3] = (particleRandom() - 0.5) * 185;
  particlePositions[index * 3 + 1] = -14 + particleRandom() * 25;
  particlePositions[index * 3 + 2] = (particleRandom() - 0.5) * 185;
  particleSpeeds[index] = 0.11 + particleRandom() * 0.24;
  particlePhases[index] = particleRandom() * TAU;
}

const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
const particles = new THREE.Points(
  particleGeometry,
  new THREE.PointsMaterial({
    color: 0xa6e9de,
    size: 0.13,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }),
);
particles.frustumCulled = false;
scene.add(particles);

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const clock = new THREE.Clock();
const colorPalette = [
  new THREE.Color(0x082c38),
  new THREE.Color(0x0d5052),
  new THREE.Color(0x347d6d),
  new THREE.Color(0x7c9f78),
  new THREE.Color(0xd4b77e),
];
const tempColor = new THREE.Color();
let currentParams = { ...DEFAULTS };
let pointerState = null;
let elapsed = 0;

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function fract(value) {
  return value - Math.floor(value);
}

function hash2(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function lerp(a, b, amount) {
  return a + (b - a) * amount;
}

function smoothCurve(value) {
  return value * value * (3 - 2 * value);
}

function valueNoise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothCurve(x - x0);
  const ty = smoothCurve(y - y0);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

function fbm(x, y) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < 4; octave += 1) {
    value += valueNoise(x * frequency, y * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / total;
}

function terrainHeight(x, z, params) {
  const phase = params.phase * (Math.PI / 180);
  const waveNumber = TAU / params.wavelength;
  const angle = 0.38;
  const u = x * Math.cos(angle) + z * Math.sin(angle);
  const v = -x * Math.sin(angle) + z * Math.cos(angle);
  const primary = Math.sin(u * waveNumber + phase);
  const secondary = Math.sin(v * waveNumber * 1.47 - phase * 0.8 + 0.9);
  const longSwell = Math.sin((u * 0.31 + v * 0.17) * waveNumber * 0.63 + phase * 0.45);
  const broadDetail = fbm((x + 41) / 18.5, (z - 17) / 16.5) - 0.5;
  const fineDetail = fbm((x - 13) / 5.6, (z + 27) / 6.2) - 0.5;
  const ridge = Math.pow(1 - Math.abs(primary), 2.7) - 0.46;
  const basin = Math.exp(-(((x + 24) * (x + 24)) / 290 + ((z - 18) * (z - 18)) / 220));
  const shape = (
    primary * 0.48
    + secondary * 0.27
    + longSwell * 0.2
    + broadDetail * 0.3
    + fineDetail * 0.075
    + ridge * 0.14
    - basin * 0.22
  );
  return -8.45 + params.amplitude * shape;
}

function sampleElevationColor(height, minHeight, maxHeight, target) {
  const normalized = THREE.MathUtils.clamp((height - minHeight) / Math.max(maxHeight - minHeight, 0.0001), 0, 1);
  if (normalized < 0.32) {
    target.copy(colorPalette[0]).lerp(colorPalette[1], normalized / 0.32);
  } else if (normalized < 0.62) {
    target.copy(colorPalette[1]).lerp(colorPalette[2], (normalized - 0.32) / 0.3);
  } else if (normalized < 0.84) {
    target.copy(colorPalette[2]).lerp(colorPalette[3], (normalized - 0.62) / 0.22);
  } else {
    target.copy(colorPalette[3]).lerp(colorPalette[4], (normalized - 0.84) / 0.16);
  }
  return target;
}

function createTerrainGeometry(params) {
  const segments = params.resolution;
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  const count = position.count;
  const colors = new Float32Array(count * 3);
  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let index = 0; index < count; index += 1) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const height = terrainHeight(x, z, params);
    position.setY(index, height);
    minHeight = Math.min(minHeight, height);
    maxHeight = Math.max(maxHeight, height);
  }

  for (let index = 0; index < count; index += 1) {
    const height = position.getY(index);
    sampleElevationColor(height, minHeight, maxHeight, tempColor);
    colors[index * 3] = tempColor.r;
    colors[index * 3 + 1] = tempColor.g;
    colors[index * 3 + 2] = tempColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function edgePoints(resolution, params, edge) {
  const points = [];
  const half = TERRAIN_SIZE / 2;
  for (let index = 0; index <= resolution; index += 1) {
    const offset = -half + (index / resolution) * TERRAIN_SIZE;
    let x = offset;
    let z = -half;
    if (edge === 1) {
      x = half;
      z = offset;
    } else if (edge === 2) {
      x = -offset;
      z = half;
    } else if (edge === 3) {
      x = -half;
      z = -offset;
    }
    points.push(new THREE.Vector3(x, terrainHeight(x, z, params), z));
  }
  return points;
}

function createBoundaryGeometry(params) {
  const points = [];
  for (let edge = 0; edge < 4; edge += 1) {
    const edgeSet = edgePoints(params.resolution, params, edge);
    for (let index = 0; index < edgeSet.length - 1; index += 1) {
      points.push(edgeSet[index].clone().add(new THREE.Vector3(0, 0.055, 0)));
    }
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.LineLoop(geometry, boundaryMaterial);
}

function createSkirtGeometry(params) {
  const positions = [];
  const indices = [];
  const drop = 3.3;

  for (let edge = 0; edge < 4; edge += 1) {
    const edgeSet = edgePoints(params.resolution, params, edge);
    const baseIndex = positions.length / 3;
    for (const point of edgeSet) {
      positions.push(point.x, point.y - 0.025, point.z);
      positions.push(point.x, point.y - drop, point.z);
    }
    for (let index = 0; index < params.resolution; index += 1) {
      const topA = baseIndex + index * 2;
      const bottomA = topA + 1;
      const topB = topA + 2;
      const bottomB = topA + 3;
      indices.push(topA, bottomA, topB, topB, bottomA, bottomB);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function rebuildTerrain(params) {
  const oldGeometry = terrainMesh.geometry;
  terrainMesh.geometry = createTerrainGeometry(params);
  if (oldGeometry) {
    oldGeometry.dispose();
  }

  if (boundaryLine) {
    scene.remove(boundaryLine);
    boundaryLine.geometry.dispose();
  }
  boundaryLine = createBoundaryGeometry(params);
  scene.add(boundaryLine);

  if (skirtMesh) {
    scene.remove(skirtMesh);
    skirtMesh.geometry.dispose();
  }
  skirtMesh = new THREE.Mesh(createSkirtGeometry(params), skirtMaterial);
  skirtMesh.receiveShadow = true;
  scene.add(skirtMesh);

  gridBadge.textContent = `${params.resolution + 1}² nodes`;
  currentParams = { ...params };
  clearProbe();
}

function updateSliderFill(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const value = Number(slider.value);
  const percent = ((value - min) / Math.max(max - min, 0.0001)) * 100;
  slider.style.setProperty('--fill', `${percent}%`);
}

function formatInputValue(key, value) {
  if (key === 'resolution') {
    return String(Math.round(value));
  }
  return String(Number(value.toFixed(3)));
}

function setFieldValues(values) {
  for (const key of Object.keys(fields)) {
    fields[key].input.value = formatInputValue(key, values[key]);
    fields[key].slider.value = String(values[key]);
    updateSliderFill(fields[key].slider);
    fields[key].wrapper.classList.remove('is-invalid');
  }
  validation.hidden = true;
  validationText.textContent = '';
}

function readFormValues() {
  const values = {};
  const errors = [];
  const invalidKeys = new Set();

  for (const key of Object.keys(fields)) {
    const config = LIMITS[key];
    const rawValue = fields[key].input.value.trim();
    const numericValue = Number(rawValue);

    if (rawValue === '' || !Number.isFinite(numericValue)) {
      errors.push(`${config.label} must be a number.`);
      invalidKeys.add(key);
      continue;
    }

    if (numericValue < config.min || numericValue > config.max) {
      errors.push(`${config.label} must be between ${config.min} and ${config.max}.`);
      invalidKeys.add(key);
      continue;
    }

    if (config.integer && !Number.isInteger(numericValue)) {
      errors.push(`${config.label} must be a whole number.`);
      invalidKeys.add(key);
      continue;
    }

    values[key] = numericValue;
  }

  return { values, errors, invalidKeys };
}

function showValidation(errors, invalidKeys) {
  for (const key of Object.keys(fields)) {
    fields[key].wrapper.classList.toggle('is-invalid', invalidKeys.has(key));
  }
  validationText.textContent = errors.join(' ');
  validation.hidden = errors.length === 0;
  if (errors.length > 0) {
    const firstKey = Object.keys(fields).find((key) => invalidKeys.has(key));
    if (firstKey) {
      fields[firstKey].input.focus();
      fields[firstKey].input.select();
    }
  }
}

function clearFieldValidation(key) {
  fields[key].wrapper.classList.remove('is-invalid');
  const remainingInvalid = Object.values(fields).some((field) => field.wrapper.classList.contains('is-invalid'));
  if (!remainingInvalid) {
    validation.hidden = true;
    validationText.textContent = '';
  }
}

function clearProbe() {
  probeGroup.visible = false;
  probeData.hidden = true;
  probeEmpty.hidden = false;
  clearProbeButton.hidden = true;
}

function formatCoordinate(value) {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}${Math.abs(value).toFixed(2)}`;
}

function findNearestVertex(point) {
  const position = terrainMesh.geometry.attributes.position;
  let nearestIndex = 0;
  let nearestDistance = Infinity;

  for (let index = 0; index < position.count; index += 1) {
    const dx = position.getX(index) - point.x;
    const dz = position.getZ(index) - point.z;
    const distance = dx * dx + dz * dz;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  return {
    index: nearestIndex,
    point: new THREE.Vector3(
      position.getX(nearestIndex),
      position.getY(nearestIndex),
      position.getZ(nearestIndex),
    ),
  };
}

function placeProbe(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const intersections = raycaster.intersectObject(terrainMesh, false);
  if (intersections.length === 0) {
    return;
  }

  const nearest = findNearestVertex(intersections[0].point);
  probeGroup.position.copy(nearest.point);
  probeGroup.position.y += 0.03;
  probeGroup.visible = true;

  probeX.textContent = formatCoordinate(nearest.point.x);
  probeY.textContent = formatCoordinate(nearest.point.y);
  probeZ.textContent = formatCoordinate(nearest.point.z);
  probeVertex.textContent = `Node ${nearest.index + 1}`;
  probeDepth.textContent = `${Math.max(0, SEA_LEVEL - nearest.point.y).toFixed(2)} m below sea level`;
  probeEmpty.hidden = true;
  probeData.hidden = false;
  clearProbeButton.hidden = false;
}

function resizeRenderer() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) {
    return;
  }
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function setDefaultView() {
  const compact = window.innerWidth <= 720;
  const direction = new THREE.Vector3(0.72, 0.62, 0.92).normalize();
  const distance = compact ? 153 : 118;
  controls.target.set(compact ? 0 : -13, compact ? -4 : -3.5, 0);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.fov = compact ? 45 : 43;
  camera.updateProjectionMatrix();
  controls.update();
}

function resetWorkbench() {
  setFieldValues(DEFAULTS);
  rebuildTerrain(DEFAULTS);
  setDefaultView();
}

function syncSlider(key) {
  const field = fields[key];
  const numericValue = Number(field.input.value);
  if (Number.isFinite(numericValue)) {
    field.slider.value = String(numericValue);
    updateSliderFill(field.slider);
  }
  clearFieldValidation(key);
}

function handleSubmit(event) {
  event.preventDefault();
  const result = readFormValues();
  if (result.errors.length > 0) {
    showValidation(result.errors, result.invalidKeys);
    return;
  }
  setFieldValues(result.values);
  rebuildTerrain(result.values);
}

for (const key of Object.keys(fields)) {
  const field = fields[key];
  updateSliderFill(field.slider);
  field.slider.addEventListener('input', () => {
    field.input.value = formatInputValue(key, Number(field.slider.value));
    updateSliderFill(field.slider);
    clearFieldValidation(key);
  });
  field.input.addEventListener('input', () => syncSlider(key));
}

form.addEventListener('submit', handleSubmit);
resetButton.addEventListener('click', resetWorkbench);
clearProbeButton.addEventListener('click', clearProbe);

canvas.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'mouse' && event.button !== 0) {
    return;
  }
  pointerState = {
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    moved: false,
  };
  canvas.classList.add('is-dragging');
});

canvas.addEventListener('pointermove', (event) => {
  if (!pointerState || pointerState.pointerId !== event.pointerId) {
    return;
  }
  if (Math.hypot(event.clientX - pointerState.x, event.clientY - pointerState.y) > 5) {
    pointerState.moved = true;
  }
});

window.addEventListener('pointerup', (event) => {
  canvas.classList.remove('is-dragging');
  if (!pointerState || pointerState.pointerId !== event.pointerId) {
    return;
  }
  const state = pointerState;
  pointerState = null;
  if (event.pointerType === 'mouse' && event.button !== 0) {
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const insideCanvas = (
    event.clientX >= rect.left
    && event.clientX <= rect.right
    && event.clientY >= rect.top
    && event.clientY <= rect.bottom
  );
  const travel = Math.hypot(event.clientX - state.x, event.clientY - state.y);
  if (state.moved || travel > 5 || !insideCanvas) {
    return;
  }
  placeProbe(event.clientX, event.clientY);
});

window.addEventListener('pointercancel', () => {
  pointerState = null;
  canvas.classList.remove('is-dragging');
});

canvas.addEventListener('pointerleave', () => {
  if (!pointerState) {
    canvas.classList.remove('is-dragging');
  }
});

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  elapsed += delta;
  waterUniforms.uTime.value = elapsed;

  for (let index = 0; index < particleCount; index += 1) {
    const positionIndex = index * 3;
    particlePositions[positionIndex + 1] -= particleSpeeds[index] * delta;
    particlePositions[positionIndex] += Math.sin(elapsed * 0.18 + particlePhases[index]) * delta * 0.012;
    if (particlePositions[positionIndex + 1] < -14) {
      particlePositions[positionIndex + 1] = 11;
    }
  }
  particleGeometry.attributes.position.needsUpdate = true;

  if (probeGroup.visible) {
    const pulse = 1 + Math.sin(elapsed * 3.1) * 0.075;
    probeRing.scale.setScalar(pulse);
    probeInnerRing.scale.setScalar(1 + Math.sin(elapsed * 3.1 + 1.2) * 0.16);
    probeGlow.material.opacity = 0.58 + Math.sin(elapsed * 2.4) * 0.1;
    probeCap.rotation.y += delta * 0.7;
  }

  controls.update();
  renderer.render(scene, camera);
}

resizeRenderer();
setDefaultView();
setFieldValues(DEFAULTS);
rebuildTerrain(DEFAULTS);
animate();

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(canvas);
window.addEventListener('resize', resizeRenderer);
