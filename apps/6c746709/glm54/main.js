import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULTS = Object.freeze({
  amplitude: 1.8,
  wavelength: 5.5,
  phase: 35,
  resolution: 96,
});

const LIMITS = Object.freeze({
  amplitude: { min: 0.2, max: 3 },
  wavelength: { min: 1, max: 12 },
  phase: { min: -180, max: 180 },
  resolution: { min: 16, max: 160, integer: true },
});

const TERRAIN_SIZE = 28;
const WATER_LEVEL = 0;
const BASE_DEPTH = -4.8;
const TAU = Math.PI * 2;
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const canvas = document.querySelector('#scene');
const form = document.querySelector('#terrain-form');
const rebuildButton = document.querySelector('#rebuild');
const resetButton = document.querySelector('#reset');
const validationMessage = document.querySelector('#validation-message');
const validationText = document.querySelector('#validation-text');
const meshSummary = document.querySelector('#mesh-summary');
const metaGrid = document.querySelector('#meta-grid');
const buildStatus = document.querySelector('#build-status');
const probePanel = document.querySelector('#probe-panel');
const probeStatus = document.querySelector('#probe-status');
const probePromptText = document.querySelector('#probe-prompt-text');
const coordX = document.querySelector('#coord-x');
const coordY = document.querySelector('#coord-y');
const coordZ = document.querySelector('#coord-z');
const depthFill = document.querySelector('#depth-fill');
const depthValue = document.querySelector('#depth-value');
const probeMeta = document.querySelector('#probe-meta');

const inputFields = {
  amplitude: document.querySelector('#amplitude'),
  wavelength: document.querySelector('#wavelength'),
  phase: document.querySelector('#phase'),
  resolution: document.querySelector('#resolution'),
};

const fieldLabels = {
  amplitude: 'Amplitude',
  wavelength: 'Wavelength',
  phase: 'Phase',
  resolution: 'Grid resolution',
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x06282e, 0.0115);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 300);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.enablePan = false;
controls.minDistance = 9;
controls.maxDistance = 62;
controls.minPolarAngle = 0.22;
controls.maxPolarAngle = Math.PI * 0.395;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.8;
controls.target.set(0, -2.2, 0);

const clock = new THREE.Clock();
const causticsTime = { value: 0 };

// ---------------------------------------------------------------------------
// Atmosphere and water
// ---------------------------------------------------------------------------

const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop: { value: new THREE.Color('#0a4650') },
    uHorizon: { value: new THREE.Color('#0a343c') },
    uBottom: { value: new THREE.Color('#020c10') },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: `
    uniform vec3 uTop;
    uniform vec3 uHorizon;
    uniform vec3 uBottom;
    varying vec3 vWorldPosition;

    void main() {
      vec3 direction = normalize(vWorldPosition);
      float height = direction.y;
      vec3 color = mix(uHorizon, uTop, smoothstep(0.0, 0.7, height));
      color = mix(uBottom, color, smoothstep(-0.42, 0.02, height));

      vec3 sunDirection = normalize(vec3(-0.42, 0.72, -0.32));
      float sunGlow = pow(max(dot(direction, sunDirection), 0.0), 18.0);
      color += vec3(0.10, 0.27, 0.24) * sunGlow * 0.34;

      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});

const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 40, 24), skyMaterial);
sky.renderOrder = -20;
scene.add(sky);

const waterUniforms = {
  uTime: { value: 0 },
  uDeep: { value: new THREE.Color('#062e35') },
  uShallow: { value: new THREE.Color('#54cbc1') },
};

const waterMaterial = new THREE.ShaderMaterial({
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
    uniform vec3 uDeep;
    uniform vec3 uShallow;
    varying vec3 vWorldPosition;

    void main() {
      vec2 p = vWorldPosition.xz;
      float t = uTime;

      float waveA = sin(p.x * 0.72 + p.y * 0.28 + t * 0.42);
      float waveB = sin(p.x * -0.36 + p.y * 0.94 - t * 0.31);
      float waveC = sin((p.x + p.y) * 1.65 + t * 0.62);
      float ripple = waveA * 0.5 + waveB * 0.32 + waveC * 0.18;
      float sparkle = smoothstep(0.68, 0.98, ripple * 0.5 + 0.5);

      vec3 normal = normalize(vec3(
        cos(p.x * 0.72 + p.y * 0.28 + t * 0.42) * 0.12 +
          cos((p.x + p.y) * 1.65 + t * 0.62) * 0.035,
        1.0,
        cos(p.x * -0.36 + p.y * 0.94 - t * 0.31) * 0.12 +
          cos((p.x + p.y) * 1.65 + t * 0.62) * 0.035
      ));

      vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
      float fresnel = pow(1.0 - clamp(dot(viewDirection, normal), 0.0, 1.0), 2.2);
      float radialFade = 1.0 - smoothstep(20.0, 85.0, length(p));
      float alpha = (0.035 + fresnel * 0.20 + sparkle * 0.065) * radialFade;

      vec3 color = mix(uDeep, uShallow, clamp(fresnel * 0.75 + sparkle * 0.25, 0.0, 1.0));
      color += sparkle * vec3(0.16, 0.34, 0.30);

      gl_FragColor = vec4(color, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});

const water = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), waterMaterial);
water.rotation.x = -Math.PI / 2;
water.position.y = WATER_LEVEL;
water.renderOrder = 4;
scene.add(water);

function createSurveyGrid() {
  const vertices = [];
  const radii = [5, 10, 15, 20, 25, 30];
  const segments = 160;

  for (const radius of radii) {
    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * TAU;
      const angleB = ((index + 1) / segments) * TAU;
      vertices.push(
        Math.cos(angleA) * radius, 0, Math.sin(angleA) * radius,
        Math.cos(angleB) * radius, 0, Math.sin(angleB) * radius,
      );
    }
  }

  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * TAU;
    vertices.push(
      Math.cos(angle) * 2.5, 0, Math.sin(angle) * 2.5,
      Math.cos(angle) * 30, 0, Math.sin(angle) * 30,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0x68d9cc,
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const grid = new THREE.LineSegments(geometry, material);
  grid.position.y = WATER_LEVEL + 0.012;
  grid.renderOrder = 3;
  scene.add(grid);
}

createSurveyGrid();

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(105, 80),
  new THREE.MeshStandardMaterial({
    color: 0x04171b,
    roughness: 1,
    metalness: 0,
  }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -10.2;
floor.receiveShadow = true;
scene.add(floor);

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------

const hemisphere = new THREE.HemisphereLight(0x91e8dc, 0x031114, 1.5);
scene.add(hemisphere);

const sun = new THREE.DirectionalLight(0xffe2b0, 3.2);
sun.position.set(13, 21, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -22;
sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 65;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x35b9c4, 1.25);
fill.position.set(-15, 7, -12);
scene.add(fill);

const surfaceGlow = new THREE.PointLight(0x7dffe8, 16, 32, 2);
surfaceGlow.position.set(-2, 4.5, 2);
scene.add(surfaceGlow);

// ---------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------

function smoothstep(min, max, value) {
  const x = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return x * x * (3 - 2 * x);
}

function sampleRelief(x, z, wavelength, phase) {
  const u = x / wavelength;
  const v = z / wavelength;

  let height = 0;
  height += 0.52 * Math.sin(TAU * (u * 0.82 + v * 0.34) + phase);
  height += 0.26 * Math.sin(TAU * (u * -0.42 + v * 1.06) * 1.65 + phase * 0.62 + 1.2);
  height += 0.14 * Math.sin(TAU * (u * 0.72 - v * 0.61) * 2.7 - phase * 0.38 + 2.4);
  height += 0.08 * Math.sin(TAU * (u * 1.9 + v * 1.45) * 4.1 + 0.7);

  const warp = Math.sin(TAU * (u * 0.55 - v * 0.48) + phase * 0.45) * 0.35;
  height += 0.18 * Math.sin(TAU * ((u + warp) * 1.25 + (v - warp) * 0.72) + phase * 0.8);

  const ridge = 1 - Math.abs(Math.sin(TAU * (u * 0.55 + v * 0.95) + phase * 0.5));
  height += (ridge - 0.55) * 0.18;

  return height;
}

function sampleHeight(x, z, parameters) {
  const phase = THREE.MathUtils.degToRad(parameters.phase);
  const edge = Math.max(Math.abs(x), Math.abs(z)) / (TERRAIN_SIZE / 2);
  const edgeFade = smoothstep(0.68, 1, edge);
  const relief = sampleRelief(x, z, parameters.wavelength, phase);

  return BASE_DEPTH +
    parameters.amplitude * relief * (1 - edgeFade * 0.86) -
    edgeFade * 1.2;
}

function grain(x, z) {
  const value = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function createTerrainGeometry(parameters) {
  const geometry = new THREE.PlaneGeometry(
    TERRAIN_SIZE,
    TERRAIN_SIZE,
    parameters.resolution,
    parameters.resolution,
  );
  geometry.rotateX(-Math.PI / 2);

  const position = geometry.attributes.position;
  const heights = new Float32Array(position.count);
  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const height = sampleHeight(x, z, parameters);
    heights[index] = height;
    position.setY(index, height);
    minHeight = Math.min(minHeight, height);
    maxHeight = Math.max(maxHeight, height);
  }

  geometry.computeVertexNormals();

  const normals = geometry.attributes.normal;
  const colors = new Float32Array(position.count * 3);
  const deep = new THREE.Color('#07272d');
  const low = new THREE.Color('#123f3e');
  const mid = new THREE.Color('#397064');
  const high = new THREE.Color('#a3a077');
  const color = new THREE.Color();
  const heightRange = Math.max(maxHeight - minHeight, 0.001);

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const normalizedHeight = (heights[index] - minHeight) / heightRange;

    if (normalizedHeight < 0.32) {
      color.lerpColors(deep, low, normalizedHeight / 0.32);
    } else if (normalizedHeight < 0.7) {
      color.lerpColors(low, mid, (normalizedHeight - 0.32) / 0.38);
    } else {
      color.lerpColors(mid, high, (normalizedHeight - 0.7) / 0.3);
    }

    const slope = 1 - normals.getY(index);
    const shade = 0.84 + normals.getY(index) * 0.16 - slope * 0.1;
    const speckle = 0.95 + grain(x * 0.55, z * 0.55) * 0.1;
    color.multiplyScalar(shade * speckle);

    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.93,
  metalness: 0.015,
});

terrainMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = causticsTime;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vSurveyWorldPos;',
    )
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSurveyWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vSurveyWorldPos;\nuniform float uTime;',
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float causticA = sin(vSurveyWorldPos.x * 1.55 + uTime * 0.32) *
        sin(vSurveyWorldPos.z * 1.25 - uTime * 0.27);
      float causticB = sin((vSurveyWorldPos.x + vSurveyWorldPos.z) * 2.3 + uTime * 0.48);
      float caustic = smoothstep(0.35, 0.95, causticA * 0.65 + causticB * 0.35);
      diffuseColor.rgb += vec3(0.10, 0.30, 0.26) * caustic * 0.16;`,
    );

  terrainMaterial.userData.shader = shader;
};

const wireframeMaterial = new THREE.MeshBasicMaterial({
  color: 0x78eadc,
  wireframe: true,
  transparent: true,
  opacity: 0.04,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const terrainGroup = new THREE.Group();
scene.add(terrainGroup);

let terrainMesh = null;
let terrainWireframe = null;
let terrainGeometry = null;
let currentParameters = { ...DEFAULTS };

function buildTerrain(parameters) {
  clearProbe();

  const nextGeometry = createTerrainGeometry(parameters);
  const nextMesh = new THREE.Mesh(nextGeometry, terrainMaterial);
  nextMesh.castShadow = true;
  nextMesh.receiveShadow = true;

  const nextWireframe = new THREE.Mesh(nextGeometry, wireframeMaterial);
  nextWireframe.renderOrder = 1;

  if (terrainMesh) {
    terrainGroup.remove(terrainMesh, terrainWireframe);
    terrainGeometry.dispose();
  }

  terrainGeometry = nextGeometry;
  terrainMesh = nextMesh;
  terrainWireframe = nextWireframe;
  terrainGroup.add(terrainMesh, terrainWireframe);

  currentParameters = { ...parameters };
  updateRocks(parameters);
  updateTerrainMeta(parameters);
}

function updateTerrainMeta(parameters) {
  const vertexCount = (parameters.resolution + 1) ** 2;
  meshSummary.textContent = `${vertexCount.toLocaleString('en-US')} vertices`;
  metaGrid.textContent = `${parameters.resolution}²`;
}

// ---------------------------------------------------------------------------
// Rocks and drifting particles
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  return function random() {
    let nextSeed = seed += 0x6D2B79F5;
    nextSeed = Math.imul(nextSeed ^ (nextSeed >>> 15), nextSeed | 1);
    nextSeed ^= nextSeed + Math.imul(nextSeed ^ (nextSeed >>> 7), nextSeed | 61);
    return ((nextSeed ^ (nextSeed >>> 14)) >>> 0) / 4294967296;
  };
}

const rockRandom = mulberry32(0x6e657265);
const rockCount = 28;
const rockData = [];
const rockGeometry = new THREE.IcosahedronGeometry(1, 1);
const rockMaterial = new THREE.MeshStandardMaterial({
  color: 0x3a554c,
  roughness: 0.96,
  metalness: 0.02,
  flatShading: true,
});
const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, rockCount);
rocks.castShadow = true;
rocks.receiveShadow = true;
scene.add(rocks);

for (let index = 0; index < rockCount; index += 1) {
  const angle = rockRandom() * TAU;
  const radius = 3.5 + rockRandom() * 11;
  const scaleX = 0.16 + rockRandom() * 0.58;
  const scaleY = 0.12 + rockRandom() * 0.42;
  const scaleZ = 0.16 + rockRandom() * 0.58;
  rockData.push({
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius,
    scaleX,
    scaleY,
    scaleZ,
    rotation: rockRandom() * TAU,
    tilt: (rockRandom() - 0.5) * 0.45,
  });
}

const rockMatrix = new THREE.Matrix4();
const rockPosition = new THREE.Vector3();
const rockQuaternion = new THREE.Quaternion();
const rockEuler = new THREE.Euler();
const rockScale = new THREE.Vector3();

function updateRocks(parameters) {
  rockData.forEach((rock, index) => {
    const ground = sampleHeight(rock.x, rock.z, parameters);
    rockPosition.set(rock.x, ground + rock.scaleY * 0.32, rock.z);
    rockEuler.set(rock.tilt, rock.rotation, rock.tilt * 0.7);
    rockQuaternion.setFromEuler(rockEuler);
    rockScale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
    rockMatrix.compose(rockPosition, rockQuaternion, rockScale);
    rocks.setMatrixAt(index, rockMatrix);
  });
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
}

function createGlowTexture() {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 64;
  textureCanvas.height = 64;
  const context = textureCanvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(200,255,245,0.8)');
  gradient.addColorStop(1, 'rgba(160,255,240,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const particleCount = window.innerWidth < 700 ? 360 : 620;
const particlePositions = new Float32Array(particleCount * 3);
const particleSpeeds = new Float32Array(particleCount);
const particleDrift = new Float32Array(particleCount);
const particleRandom = mulberry32(0x73656162);

for (let index = 0; index < particleCount; index += 1) {
  const radius = Math.sqrt(particleRandom()) * 23;
  const angle = particleRandom() * TAU;
  particlePositions[index * 3] = Math.cos(angle) * radius;
  particlePositions[index * 3 + 1] = -5.6 + particleRandom() * 6.1;
  particlePositions[index * 3 + 2] = Math.sin(angle) * radius;
  particleSpeeds[index] = 0.018 + particleRandom() * 0.055;
  particleDrift[index] = particleRandom() * TAU;
}

const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
const particleMaterial = new THREE.PointsMaterial({
  color: 0xb9fff3,
  size: 0.07,
  map: createGlowTexture(),
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
});
const particles = new THREE.Points(particleGeometry, particleMaterial);
particles.renderOrder = 2;
scene.add(particles);

// ---------------------------------------------------------------------------
// Probe marker
// ---------------------------------------------------------------------------

const probeGroup = new THREE.Group();
probeGroup.visible = false;
scene.add(probeGroup);

const probeCoreMaterial = new THREE.MeshBasicMaterial({
  color: 0xffc36b,
  toneMapped: false,
});
const probeRingMaterial = new THREE.MeshBasicMaterial({
  color: 0xffc36b,
  transparent: true,
  opacity: 0.9,
  depthWrite: false,
  toneMapped: false,
});
const probeBeamMaterial = new THREE.LineBasicMaterial({
  color: 0xffc36b,
  transparent: true,
  opacity: 0.24,
  depthWrite: false,
  toneMapped: false,
});
const probeSurfaceMaterial = new THREE.MeshBasicMaterial({
  color: 0xffd79a,
  transparent: true,
  opacity: 0.5,
  depthWrite: false,
  side: THREE.DoubleSide,
  toneMapped: false,
});

const probeCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), probeCoreMaterial);
probeCore.position.y = 0.31;
probeGroup.add(probeCore);

const probeRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.012, 8, 64), probeRingMaterial);
const probePulseMaterial = probeRingMaterial.clone();
const probePulse = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.009, 8, 64), probePulseMaterial);
probeRing.rotation.x = Math.PI / 2;
probeRing.position.y = 0.025;
probeGroup.add(probeRing);
probePulse.rotation.x = Math.PI / 2;
probePulse.position.y = 0.025;
probeGroup.add(probePulse);

const probeHalo = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.008, 8, 48), probeRingMaterial.clone());
probeHalo.rotation.x = Math.PI / 2;
probeHalo.position.y = 0.31;
probeGroup.add(probeHalo);

const probeBeamGeometry = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, 1, 0),
]);
const probeBeam = new THREE.Line(probeBeamGeometry, probeBeamMaterial);
probeGroup.add(probeBeam);

const probeSurfaceRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.34, 0.008, 8, 64),
  probeSurfaceMaterial,
);
probeSurfaceRing.rotation.x = Math.PI / 2;
probeGroup.add(probeSurfaceRing);

const probeLight = new THREE.PointLight(0xffb85e, 0, 5, 2);
probeLight.position.y = 0.45;
probeGroup.add(probeLight);

let probeVertexIndex = -1;
let probeDepth = 0;
let probeAppearTime = 0;

function setProbeStandby() {
  probeGroup.visible = false;
  probeLight.intensity = 0;
  probeVertexIndex = -1;
  probeDepth = 0;

  probePanel.classList.remove('is-active');
  probeStatus.querySelector('span').textContent = 'STANDBY';
  probePromptText.textContent = 'Click the seabed to place a probe.';
  coordX.textContent = '—';
  coordY.textContent = '—';
  coordZ.textContent = '—';
  depthFill.style.width = '0%';
  depthValue.textContent = '—';
  probeMeta.textContent = 'Nearest vertex · awaiting sample';
}

function clearProbe() {
  setProbeStandby();
}

function formatCoordinate(value) {
  return value.toFixed(2);
}

function placeProbeAtVertex(vertex, vertexIndex, vertexCount) {
  probeGroup.position.copy(vertex);
  probeGroup.visible = true;
  probeVertexIndex = vertexIndex;
  probeDepth = Math.max(0, WATER_LEVEL - vertex.y);
  probeAppearTime = clock.elapsedTime;

  probeBeam.scale.y = Math.max(0.1, probeDepth);
  probeBeam.computeLineDistances();
  probeSurfaceRing.position.y = probeDepth + 0.025;

  const xText = formatCoordinate(vertex.x);
  const yText = formatCoordinate(vertex.y);
  const zText = formatCoordinate(vertex.z);
  coordX.textContent = xText;
  coordY.textContent = yText;
  coordZ.textContent = zText;

  const depthText = probeDepth.toFixed(2);
  depthValue.textContent = `${depthText} m`;
  depthFill.style.width = `${THREE.MathUtils.clamp((probeDepth / 10) * 100, 2, 100)}%`;
  probeMeta.textContent = `Vertex ${vertexIndex + 1} / ${vertexCount.toLocaleString('en-US')} · nearest grid sample`;
  probePromptText.textContent = 'Probe locked to the nearest terrain vertex.';
  probePanel.classList.add('is-active');
  probeStatus.querySelector('span').textContent = 'ACTIVE';
  probeLight.intensity = 1.4;
}

// ---------------------------------------------------------------------------
// Validation, rebuild, reset
// ---------------------------------------------------------------------------

function hideValidation() {
  validationMessage.hidden = true;
  validationText.textContent = '';
  Object.values(inputFields).forEach((input) => {
    input.closest('.field').classList.remove('is-invalid');
  });
}

function showValidation(message, invalidInputs) {
  validationText.textContent = message;
  validationMessage.hidden = false;
  invalidInputs.forEach((input) => {
    input.closest('.field').classList.add('is-invalid');
  });

  if (invalidInputs.length > 0) {
    invalidInputs[0].focus({ preventScroll: true });
  }
}

function parseField(key) {
  const input = inputFields[key];
  const raw = input.value.trim().replace(/[−–]/g, '-');
  const limits = LIMITS[key];
  const label = fieldLabels[key];

  if (raw === '') {
    return { valid: false, message: `Enter a value for ${label.toLowerCase()}.` };
  }

  if (!NUMBER_PATTERN.test(raw)) {
    return { valid: false, message: `${label} must be a number.` };
  }

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return { valid: false, message: `${label} must be a finite number.` };
  }

  if (limits.integer && !Number.isInteger(value)) {
    return {
      valid: false,
      message: `${label} must be a whole number between ${limits.min} and ${limits.max}.`,
    };
  }

  if (value < limits.min || value > limits.max) {
    return {
      valid: false,
      message: `${label} must be between ${limits.min} and ${limits.max}.`,
    };
  }

  return { valid: true, value };
}

function validateForm() {
  const values = {};
  const errors = [];
  const invalidInputs = [];

  Object.keys(inputFields).forEach((key) => {
    const result = parseField(key);
    if (result.valid) {
      values[key] = result.value;
    } else {
      errors.push(result.message);
      invalidInputs.push(inputFields[key]);
    }
  });

  return { values, errors, invalidInputs };
}

function setBuildStatus(message) {
  buildStatus.textContent = message;
}

function rebuildFromForm() {
  const result = validateForm();
  if (result.errors.length > 0) {
    const extra = result.errors.length > 1
      ? ` ${result.errors.length - 1} more field${result.errors.length > 2 ? 's' : ''} need${result.errors.length > 2 ? '' : 's'} attention.`
      : '';
    showValidation(result.errors[0] + extra, result.invalidInputs);
    return false;
  }

  hideValidation();
  buildTerrain(result.values);
  setBuildStatus('Terrain rebuilt');
  rebuildButton.classList.remove('is-rebuilt');
  void rebuildButton.offsetWidth;
  rebuildButton.classList.add('is-rebuilt');
  return true;
}

function resetWorkbench() {
  Object.entries(DEFAULTS).forEach(([key, value]) => {
    inputFields[key].value = String(value);
  });

  hideValidation();
  buildTerrain({ ...DEFAULTS });
  applyDefaultCameraPose();
  setBuildStatus('Defaults restored');
  rebuildButton.classList.remove('is-rebuilt');
  resetButton.blur();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  rebuildFromForm();
});

resetButton.addEventListener('click', resetWorkbench);

form.addEventListener('input', (event) => {
  const field = event.target.closest('.field');
  if (field) {
    field.classList.remove('is-invalid');
  }

  if (!form.querySelector('.field.is-invalid')) {
    validationMessage.hidden = true;
    validationText.textContent = '';
  }
});

// ---------------------------------------------------------------------------
// Picking and camera-drag discrimination
// ---------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const nearestVertex = new THREE.Vector3();
const localIntersection = new THREE.Vector3();

let activePointerId = null;
let pointerDownX = 0;
let pointerDownY = 0;
let pointerDownTime = 0;
let pointerMoved = false;

function findNearestVertexIndex(intersectionPoint) {
  const position = terrainGeometry.attributes.position;
  localIntersection.copy(intersectionPoint);
  terrainMesh.worldToLocal(localIntersection);

  let nearestIndex = 0;
  let nearestDistance = Infinity;

  for (let index = 0; index < position.count; index += 1) {
    const dx = position.getX(index) - localIntersection.x;
    const dy = position.getY(index) - localIntersection.y;
    const dz = position.getZ(index) - localIntersection.z;
    const distance = dx * dx + dy * dy + dz * dz;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  return nearestIndex;
}

function probeAt(clientX, clientY) {
  if (!terrainMesh) return;

  pointer.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointer, camera);

  const intersection = raycaster.intersectObject(terrainMesh, false)[0];
  if (!intersection) return;

  const vertexIndex = findNearestVertexIndex(intersection.point);
  const position = terrainGeometry.attributes.position;
  nearestVertex
    .fromBufferAttribute(position, vertexIndex)
    .applyMatrix4(terrainMesh.matrixWorld);

  placeProbeAtVertex(nearestVertex, vertexIndex, position.count);
}

canvas.addEventListener('pointerdown', (event) => {
  canvas.setPointerCapture(event.pointerId);
  if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) {
    pointerMoved = true;
    return;
  }

  activePointerId = event.pointerId;
  pointerDownX = event.clientX;
  pointerDownY = event.clientY;
  pointerDownTime = performance.now();
  pointerMoved = false;
});

canvas.addEventListener('pointermove', (event) => {
  if (event.pointerId !== activePointerId) return;

  const distanceX = event.clientX - pointerDownX;
  const distanceY = event.clientY - pointerDownY;
  if (Math.hypot(distanceX, distanceY) > 6) {
    pointerMoved = true;
  }
});

function finishPointer(event, cancelled) {
  if (event.pointerId !== activePointerId) return;

  const elapsed = performance.now() - pointerDownTime;
  const isTap = !cancelled &&
    !pointerMoved &&
    elapsed < 700 &&
    event.clientX >= 0 &&
    event.clientY >= 0 &&
    event.clientX <= window.innerWidth &&
    event.clientY <= window.innerHeight;

  activePointerId = null;
  if (isTap) {
    probeAt(event.clientX, event.clientY);
  }
}

canvas.addEventListener('pointerup', (event) => finishPointer(event, false));
canvas.addEventListener('pointercancel', (event) => finishPointer(event, true));

canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

// ---------------------------------------------------------------------------
// Responsive camera and animation
// ---------------------------------------------------------------------------

let mobileLayout = null;

function applyDefaultCameraPose() {
  if (mobileLayout) {
    camera.position.set(0, 48, 60);
    controls.target.set(0, -3.3, 0);
  } else {
    camera.position.set(30, 25, 36);
    controls.target.set(0, -2.8, 0);
  }
  controls.update();
}

function updateLayout() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const nextMobileLayout = width / height < 0.8;

  if (mobileLayout !== null && nextMobileLayout !== mobileLayout) {
    mobileLayout = nextMobileLayout;
    applyDefaultCameraPose();
  } else {
    mobileLayout = nextMobileLayout;
  }

  camera.aspect = width / height;
  camera.fov = mobileLayout ? 52 : 35;

  if (mobileLayout) {
    camera.setViewOffset(width, height, 0, 100, width, height);
  } else {
    camera.setViewOffset(width, height, -width * 0.108, 40, width, height);
  }

  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileLayout ? 1.75 : 2));
  renderer.setSize(width, height);
}

window.addEventListener('resize', updateLayout);

function animate() {
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  waterUniforms.uTime.value = elapsed;
  causticsTime.value = elapsed;

  const positions = particleGeometry.attributes.position;
  for (let index = 0; index < particleCount; index += 1) {
    let y = positions.getY(index) + particleSpeeds[index] * delta;
    if (y > 0.7) {
      y = -5.8;
    }
    positions.setY(index, y);
    positions.setX(
      index,
      positions.getX(index) +
        Math.sin(elapsed * 0.18 + particleDrift[index]) * delta * 0.008,
    );
  }
  positions.needsUpdate = true;

  if (probeGroup.visible) {
    const pulse = (elapsed * 0.85) % 1;
    probePulse.scale.setScalar(1 + pulse * 0.42);
    probePulseMaterial.opacity = 0.7 * (1 - pulse);
    probeHalo.rotation.z = elapsed * 0.9;
    probeHalo.scale.setScalar(1 + Math.sin(elapsed * 2.4) * 0.08);
    probeCore.rotation.y = elapsed * 1.4;
    probeCore.rotation.x = elapsed * 0.55;
    probeLight.intensity = 1.25 + Math.sin(elapsed * 2.1) * 0.28;
    probeSurfaceRing.scale.setScalar(1 + Math.sin(elapsed * 1.6) * 0.06);

    const appear = THREE.MathUtils.clamp((elapsed - probeAppearTime) / 0.32, 0, 1);
    const eased = 1 - (1 - appear) ** 3;
    probeGroup.scale.setScalar(0.72 + eased * 0.28);
  }

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

updateLayout();
applyDefaultCameraPose();
buildTerrain({ ...DEFAULTS });
setProbeStandby();
setBuildStatus('Ready');
requestAnimationFrame(animate);
