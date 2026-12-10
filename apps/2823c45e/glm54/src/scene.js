import {
  AdditiveBlending,
  AmbientLight,
  Box3,
  CanvasTexture,
  Color,
  CurvePath,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  GridHelper,
  Group,
  Layers,
  LineBasicMaterial,
  LineCurve3,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  NoToneMapping,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  Shape,
  SphereGeometry,
  Sphere,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createComposer, createDarkeningMaterials, darkenNonBloomed, restoreMaterial } from './composer.js';

const BLOOM_LAYER = 1;
const FLOW_TILE_RATIO = 1 / 8;
const CAMERA_DIRECTION = new Vector3(0.015, 0.62, 0.785).normalize();
const PORTRAIT_DIRECTION = new Vector3(0.38, 0.78, 0.5).normalize();
const PORTRAIT_FOV = 64;
const FIT_PADDING = 1.0;
const FIT_MARGIN = 1.06;

const tubeDefinitions = [
  { id: 'dedicated-1', points: [[-15, -5, 0], [15, -5, 0]] },
  { id: 'dedicated-2', points: [[-15, -5, 15], [15, -5, 15]] },
  { id: 'dedicated-3', points: [[-15, -5, -20], [15, -5, -20]] },
  { id: 'dedicated-4', points: [[-15, -5, 15], [-15, -5, -40], [40, -5, -40], [40, -5, -10], [60, -5, -10]] },
  { id: 'dedicated-5', points: [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]] },
  { id: 'mobile-1', points: [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]] },
  { id: 'mobile-2', points: [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]] },
];

function applyConfig(object, config = {}) {
  if (config.position) {
    object.position.set(
      config.position.x ?? object.position.x,
      config.position.y ?? object.position.y,
      config.position.z ?? object.position.z
    );
  }
  if (config.rotation) {
    object.rotation.set(
      config.rotation.x ?? object.rotation.x,
      config.rotation.y ?? object.rotation.y,
      config.rotation.z ?? object.rotation.z
    );
  }
  if (config.scale) {
    object.scale.set(
      config.scale.x ?? object.scale.x,
      config.scale.y ?? object.scale.y,
      config.scale.z ?? object.scale.z
    );
  }
}

function createArcRect(width, height, arc) {
  const shape = new Shape();
  const right = width - arc;
  const bottom = height - arc;
  shape.moveTo(right, height);
  shape.arc(0, -arc, arc, Math.PI / 2, 0, true);
  shape.lineTo(width, arc);
  shape.arc(-arc, 0, arc, 0, (3 * Math.PI) / 2, true);
  shape.lineTo(arc, 0);
  shape.arc(0, arc, arc, (3 * Math.PI) / 2, Math.PI, true);
  shape.lineTo(0, bottom);
  shape.arc(arc, 0, arc, Math.PI, Math.PI / 2, true);
  shape.lineTo(right, height);
  return shape;
}

function createPanel(width, height, arc, color, config) {
  const geometry = new ExtrudeGeometry(createArcRect(width, height, arc), {
    depth: 0,
    bevelEnabled: false,
    curveSegments: 48,
  });
  const material = new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity: 0.28, depthWrite: false });
  const mesh = new Mesh(geometry, material);
  applyConfig(mesh, config);
  return mesh;
}

function makeLabelTexture(lines, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 184;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(8, 26, 31, 0.9)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = 'rgba(122, 206, 199, 0.34)';
  context.lineWidth = 2;
  context.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
  context.fillStyle = accent;
  context.fillRect(0, 0, 8, canvas.height);
  context.fillRect(34, 34, 12, 12);
  context.font = '600 28px "Segoe UI", "Liberation Sans", Arial, sans-serif';
  context.fillStyle = '#e7fbf7';
  context.fillText(lines[0], 60, 52);
  context.font = '22px "Segoe UI", "Liberation Sans", Arial, sans-serif';
  context.fillStyle = '#9dc3c0';
  context.fillText(lines[1], 34, 98);
  context.fillText(lines[2], 34, 136);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = 'srgb';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  return texture;
}

function createLabelSprite(lines, accent, position) {
  const material = new SpriteMaterial({
    map: makeLabelTexture(lines, accent),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const sprite = new Sprite(material);
  sprite.scale.set(31, 8.9, 1);
  sprite.position.set(position.x, position.y, position.z ?? 0);
  return sprite;
}

function createPath(points) {
  const vectors = points.map((point) => new Vector3(point[0], point[1], point[2]));
  const path = new CurvePath();
  for (let index = 0; index < vectors.length - 1; index += 1) {
    path.add(new LineCurve3(vectors[index], vectors[index + 1]));
  }
  return path;
}

function createFlowCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const context = canvas.getContext('2d');

  const bodyGradient = context.createLinearGradient(0, 0, 0, canvas.height);
  bodyGradient.addColorStop(0, 'rgba(8, 42, 46, 0.55)');
  bodyGradient.addColorStop(0.22, 'rgba(24, 116, 114, 0.85)');
  bodyGradient.addColorStop(0.5, 'rgba(74, 202, 194, 0.95)');
  bodyGradient.addColorStop(0.78, 'rgba(24, 116, 114, 0.85)');
  bodyGradient.addColorStop(1, 'rgba(8, 42, 46, 0.55)');
  context.fillStyle = bodyGradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.globalCompositeOperation = 'lighter';
  const tileWidth = canvas.width * FLOW_TILE_RATIO;
  for (let index = 0; index < 8; index += 1) {
    const start = index * tileWidth;
    const pulse = context.createLinearGradient(start, 0, start + tileWidth, 0);
    pulse.addColorStop(0, 'rgba(28, 190, 182, 0)');
    pulse.addColorStop(0.34, 'rgba(94, 243, 224, 0.55)');
    pulse.addColorStop(0.62, 'rgba(196, 252, 246, 0.9)');
    pulse.addColorStop(0.78, 'rgba(94, 243, 224, 0.6)');
    pulse.addColorStop(1, 'rgba(28, 190, 182, 0)');
    context.fillStyle = pulse;
    context.fillRect(start, 0, tileWidth, canvas.height);
  }
  context.globalCompositeOperation = 'source-over';
  return canvas;
}

export async function createMachineRoom(container) {
  const scene = new Scene();
  scene.background = new Color('#071a20');

  const camera = new PerspectiveCamera(52, 1, 0.1, 2000);
  const renderer = new WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = 'srgb';
  renderer.toneMapping = NoToneMapping;
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minPolarAngle = 0.12;
  controls.autoRotate = false;

  scene.add(new AmbientLight(0xffffff, 1.4));

  const bloomLayer = new Layers();
  bloomLayer.set(BLOOM_LAYER);

  const textureLoader = new TextureLoader();
  const earthTexture = textureLoader.load('./public/assets/3d/earth.png');
  earthTexture.colorSpace = 'srgb';
  const machineTexture = textureLoader.load('./public/assets/3d/move.png');
  machineTexture.colorSpace = 'srgb';
  const electronicsTexture = textureLoader.load('./public/assets/3d/electronics.png');
  electronicsTexture.colorSpace = 'srgb';
  const gradientTexture = textureLoader.load('./public/assets/3d/gradient.png');
  gradientTexture.colorSpace = 'srgb';

  const earthGeometry = new SphereGeometry(5, 48, 48);
  const createEarth = (config) => {
    const mesh = new Mesh(earthGeometry, new MeshBasicMaterial({ map: earthTexture }));
    applyConfig(mesh, config);
    mesh.layers.enable(BLOOM_LAYER);
    return mesh;
  };

  const machineGeometry = new CylinderGeometry(5, 5, 2, 48);
  const createMachine = (map, config) => {
    const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
    const capMaterial = new MeshBasicMaterial({ map });
    const mesh = new Mesh(machineGeometry, [sideMaterial, capMaterial, capMaterial]);
    applyConfig(mesh, config);
    return mesh;
  };

  const dedicatedGroup = new Group();
  const mobileGroup = new Group();

  const earth = createEarth({ position: { x: -15, y: -1 } });
  const machine = createMachine(machineTexture, { position: { x: 15, y: -5, z: -20 } });
  const earthClone = createEarth({ position: { x: 15, y: -1 } });
  const machineCloneA = createMachine(machineTexture, { position: { x: -15 } });
  const machineCloneB = createMachine(machineTexture, { position: { x: -15, y: -1, z: 15 }, rotation: { x: Math.PI / 2 } });
  const machineCloneC = createMachine(machineTexture, { position: { x: 15, y: -1, z: 15 }, rotation: { x: Math.PI / 2 } });
  const dedicatedFloor = createPanel(50, 60, 4, '#3d5e5c', {
    rotation: { x: -Math.PI / 2 },
    position: { x: -25, y: -6.1, z: -30 },
  });

  dedicatedGroup.add(earth, machine, earthClone, machineCloneA, machineCloneB, machineCloneC, dedicatedFloor);
  dedicatedGroup.position.x = -60;

  const mobileEarth = createEarth({ position: { x: 0, y: -1, z: -10 } });
  const mobileMachine = createMachine(machineTexture, { position: { x: 0, y: -5, z: 10 } });
  const mobileMachineB = createMachine(electronicsTexture, { position: { x: 26, y: -5 } });
  const mobileMachineC = createMachine(electronicsTexture, { position: { x: 45, y: -5 } });
  const mobileFloor = createPanel(100, 56, 2, '#3d5e5c', {
    rotation: { x: -Math.PI / 2 },
    position: { x: 13, y: -6.1, z: -28 },
  });
  mobileGroup.add(mobileEarth, mobileMachine, mobileMachineB, mobileMachineC, mobileFloor);

  const gltf = await new GLTFLoader().loadAsync('./public/assets/models/computer.gltf');
  const computerColors = ['#9a999f', '#77777d', '#82c7bd', '#d7c3a5', '#f1e2cd', '#a7a7ad', '#5f9ea0', '#6495ed'];
  gltf.scene.traverse((child) => {
    if (child.isMesh) {
      child.material = new MeshBasicMaterial({ color: computerColors.pop() });
      child.add(new LineSegments(new EdgesGeometry(child.geometry), new LineBasicMaterial({ color: '#dcdcdc' })));
    }
  });
  gltf.scene.scale.setScalar(150);
  gltf.scene.position.set(71, -6, 15);
  const computerClone = gltf.scene.clone(true);
  computerClone.position.z = -5;
  mobileGroup.add(gltf.scene, computerClone);

  const typeface = await new TTFLoader().loadAsync('./public/assets/fonts/simhei.ttf');
  const font = new Font(typeface);
  const createZoneText = (text, color, config) => {
    const geometry = new ExtrudeGeometry(font.generateShapes(text, 3), {
      depth: 1,
      bevelEnabled: false,
      curveSegments: 48,
    });
    geometry.center();
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
    applyConfig(mesh, config);
    return mesh;
  };

  dedicatedGroup.add(createZoneText('专线网络接入区', 'rgb(210, 178, 124)', { position: { y: -3, z: 25 } }));
  mobileGroup.add(createZoneText('移动网络接入区', 'rgb(216, 120, 133)', { position: { x: 39, y: -3, z: 22 } }));

  const dedicatedLabel = createLabelSprite(['DEDICATED / 01', 'MACHINES 100', 'HIGH RISK 10 · 10%'], '#e5b875', { x: -56, y: 24 });
  const mobileLabel = createLabelSprite(['MOBILE / 02', 'MACHINES 59', 'LOW RISK 5 · 8%'], '#e88492', { x: 34, y: 24 });
  const zoneLabels = [dedicatedLabel, mobileLabel];
  scene.add(dedicatedLabel, mobileLabel);

  const beamMaterial = new MeshBasicMaterial({
    map: gradientTexture,
    side: DoubleSide,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: AdditiveBlending,
    color: '#ff4b3e',
  });
  const beam = new Mesh(
    new ExtrudeGeometry(createArcRect(100, 56, 2), { steps: 48, depth: 1, bevelEnabled: false }),
    [new MeshBasicMaterial({ visible: false }), beamMaterial]
  );
  applyConfig(beam, { scale: { z: 10 }, rotation: { x: Math.PI / 2 }, position: { x: -13, y: 3.9, z: -28 } });
  scene.add(beam);

  const grid = new GridHelper(260, 52, '#2f6a68', '#1c4547');
  grid.scale.z = 160 / 260;
  grid.position.set(7, -6.45, -8);
  grid.material.transparent = true;
  grid.material.opacity = 0.22;
  grid.material.depthWrite = false;
  scene.add(grid);

  const fitRoot = new Group();
  fitRoot.add(dedicatedGroup, mobileGroup);
  scene.add(fitRoot);

  const flowCanvas = createFlowCanvas();
  const flowTubes = tubeDefinitions.map((definition) => {
    const texture = new CanvasTexture(flowCanvas);
    texture.colorSpace = 'srgb';
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const geometry = new TubeGeometry(createPath(definition.points), 96, 0.34, 10, false);
    const material = new MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.98 });
    const mesh = new Mesh(geometry, material);
    mesh.layers.enable(BLOOM_LAYER);
    (definition.id.startsWith('dedicated') ? dedicatedGroup : mobileGroup).add(mesh);
    return { ...definition, rate: 0, initialOffset: 0, label: definition.id, texture, mesh };
  });

  const { bloomComposer, finalComposer, setSize: setComposerSize } = createComposer(scene, camera, renderer);
  const darkening = createDarkeningMaterials();
  const darkenedMaterials = new Map();

  function renderSelectiveBloom() {
    scene.traverse(darkenNonBloomed(bloomLayer, darkenedMaterials, darkening));
    bloomComposer.render();
    scene.traverse(restoreMaterial(darkenedMaterials));
    finalComposer.render();
  }

  const boundingBox = new Box3();
  const boundingSphere = new Sphere();
  const corner = new Vector3();

  function frameCamera() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const aspect = width / height;
    const portrait = aspect < 0.85;
    const direction = portrait ? PORTRAIT_DIRECTION : CAMERA_DIRECTION;

    camera.fov = portrait ? PORTRAIT_FOV : 52;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);

    boundingBox.setFromObject(dedicatedGroup);
    boundingBox.union(new Box3().setFromObject(mobileGroup));
    boundingBox.getBoundingSphere(boundingSphere);
    controls.target.copy(boundingSphere.center);
    if (portrait) controls.target.y -= 5;

    const verticalFov = (camera.fov * Math.PI) / 180;
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    let distance = (boundingSphere.radius / Math.sin(limitingFov / 2)) * 0.3;

    for (let iteration = 0; iteration < 14; iteration += 1) {
      camera.position.copy(boundingSphere.center).addScaledVector(direction, distance);
      camera.lookAt(boundingSphere.center);
      camera.updateMatrixWorld();

      let maxExtent = 0;
      for (let x = 0; x < 2; x += 1) {
        for (let y = 0; y < 2; y += 1) {
          for (let z = 0; z < 2; z += 1) {
            corner.set(
              x ? boundingBox.max.x : boundingBox.min.x,
              y ? boundingBox.max.y : boundingBox.min.y,
              z ? boundingBox.max.z : boundingBox.min.z
            );
            corner.project(camera);
            maxExtent = Math.max(maxExtent, Math.abs(corner.x), Math.abs(corner.y));
          }
        }
      }

      if (maxExtent <= FIT_MARGIN) break;
      distance *= Math.min(1.35, Math.max(1.01, maxExtent / FIT_MARGIN));
    }

    distance *= FIT_PADDING;
    camera.position.copy(boundingSphere.center).addScaledVector(direction, distance);
    camera.lookAt(boundingSphere.center);
    camera.updateMatrixWorld();

    controls.minDistance = distance * 0.45;
    controls.maxDistance = distance * 2.6;
    const labelScale = portrait ? 0.85 : 1;
    zoneLabels.forEach((label) => label.scale.set(31 * labelScale, 8.9 * labelScale, 1));
    controls.update();
  }

  let previousAspect = 0;
  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    setComposerSize(width, height);
    const aspect = width / height;
    if (Math.abs(aspect - previousAspect) > Math.max(0.01, previousAspect * 0.02)) {
      previousAspect = aspect;
      frameCamera();
    } else {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
  }

  frameCamera();
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  return {
    scene,
    camera,
    renderer,
    controls,
    flowTubes,
    render: renderSelectiveBloom,
    setBeamOpacity(opacity) {
      beamMaterial.opacity = opacity;
    },
    dispose() {
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        object.geometry?.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.filter(Boolean).forEach((material) => {
          material.map?.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
