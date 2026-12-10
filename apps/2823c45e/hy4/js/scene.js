import {
  AmbientLight,
  CanvasTexture,
  Color,
  CurvePath,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  Layers,
  LineBasicMaterial,
  LineCurve3,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PerspectiveCamera,
  PointLight,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

const ASSETS = './public/';
const TUBE_DEFS = [
  {
    id: 'zone1-tube-1',
    zone: '专线网络接入区',
    label: '专线 · 链路 01',
    group: 1,
    points: [[-15, -5, 0], [15, -5, 0]],
  },
  {
    id: 'zone1-tube-2',
    zone: '专线网络接入区',
    label: '专线 · 链路 02',
    group: 1,
    points: [[-15, -5, 15], [15, -5, 15]],
  },
  {
    id: 'zone1-tube-3',
    zone: '专线网络接入区',
    label: '专线 · 链路 03',
    group: 1,
    points: [[-15, -5, -20], [15, -5, -20]],
  },
  {
    id: 'zone1-tube-4',
    zone: '专线网络接入区',
    label: '专线 · 链路 04',
    group: 1,
    points: [[-15, -5, 15], [-15, -5, -40], [40, -5, -40], [40, -5, -10], [60, -5, -10]],
  },
  {
    id: 'zone1-tube-5',
    zone: '专线网络接入区',
    label: '专线 · 链路 05',
    group: 1,
    points: [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]],
  },
  {
    id: 'zone2-tube-1',
    zone: '移动网络接入区',
    label: '移动 · 链路 01',
    group: 2,
    points: [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]],
  },
  {
    id: 'zone2-tube-2',
    zone: '移动网络接入区',
    label: '移动 · 链路 02',
    group: 2,
    points: [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]],
  },
];

const textureLoader = new TextureLoader();

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Cannot load ${src}`));
    image.src = src;
  });
}

function loadFontData(src) {
  return new Promise((resolve, reject) => {
    new TTFLoader().load(src, resolve, undefined, reject);
  });
}

function loadComputer(src) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(src, (gltf) => resolve(gltf.scene), undefined, reject);
  });
}

async function loadFontFace() {
  try {
    const face = new FontFace('SimHeiFlow', `url("${ASSETS}fontFamily/simhei.ttf")`);
    await face.load();
    document.fonts.add(face);
    return 'SimHeiFlow, sans-serif';
  } catch (error) {
    console.warn('Label font unavailable:', error);
    return 'sans-serif';
  }
}

function roundedShape(width, height, arc) {
  const shape = new Shape();
  const w = width - arc;
  const h = height - arc;
  shape.moveTo(w, height);
  shape.arc(0, -arc, arc, Math.PI / 2, 0, true);
  shape.lineTo(width, h);
  shape.arc(width - arc, h, arc, 0, -Math.PI / 2, true);
  shape.lineTo(arc, 0);
  shape.arc(arc, arc, arc, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(0, h);
  shape.arc(arc, h, arc, Math.PI, Math.PI / 2, true);
  shape.lineTo(w, height);
  return shape;
}

function applyConfig(object, config = {}) {
  const { position, rotation, scale } = config;
  for (const key of ['x', 'y', 'z']) {
    if (position && position[key] !== undefined) object.position[key] = position[key];
    if (rotation && rotation[key] !== undefined) object.rotation[key] = rotation[key];
    if (scale && scale[key] !== undefined) object.scale[key] = scale[key];
  }
  return object;
}

function cloneMesh(mesh, config) {
  return applyConfig(mesh.clone(), config);
}

function createTexture(path) {
  const texture = textureLoader.load(path);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function createEarth(config) {
  const mesh = new Mesh(
    new SphereGeometry(5, 64, 64),
    new MeshBasicMaterial({ map: createTexture(`${ASSETS}3d/earth.png`) })
  );
  mesh.layers.enable(1);
  return applyConfig(mesh, config);
}

function createMachine(path, config) {
  const texture = createTexture(path);
  const cap = new MeshBasicMaterial({ map: texture });
  const side = new MeshBasicMaterial({ color: '#1296DB' });
  return applyConfig(new Mesh(new CylinderGeometry(5, 5, 2, 64), [side, cap, cap]), config);
}

function createFace(width, height, arc, config) {
  const geometry = new ShapeGeometry(roundedShape(width, height, arc), 64);
  const material = new MeshBasicMaterial({
    color: 'rgb(159, 161, 162)',
    side: DoubleSide,
    transparent: true,
    opacity: 1,
  });
  return applyConfig(new Mesh(geometry, material), config);
}

function createText(text, color, font, config) {
  const geometry = new TextGeometry(text, {
    font,
    size: 3,
    height: 1,
    curveSegments: 8,
  });
  geometry.center();
  return applyConfig(new Mesh(geometry, new MeshBasicMaterial({ color })), config);
}

function createLightBeam(width, height, arc, color, config) {
  const geometry = new ExtrudeGeometry(roundedShape(width, height, arc), {
    steps: 64,
    depth: 1,
    bevelEnabled: false,
  });
  const sideMaterial = new MeshBasicMaterial({
    map: createTexture(`${ASSETS}3d/gradient.png`),
    side: DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: true,
    color,
  });
  const beam = new Mesh(geometry, [new MeshBasicMaterial({ visible: false }), sideMaterial]);
  return applyConfig(beam, config);
}

function makeRoundedPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function createSpriteLabel(title, lines, fontFamily, config) {
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  makeRoundedPath(ctx, 4, 4, 532, 292, 18);
  ctx.fillStyle = 'rgba(72, 58, 46, 0.8)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(161, 89, 41, 0.8)';
  ctx.fillRect(4, 4, 532, 64);
  ctx.restore();
  ctx.fillStyle = 'white';
  ctx.font = `30px ${fontFamily}`;
  ctx.fillText(title, 34, 48);
  ctx.font = `23px ${fontFamily}`;
  lines.forEach((line, index) => ctx.fillText(line, 34, 108 + index * 44));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, opacity: 0.85, transparent: true }));
  sprite.scale.set(24, (24 * canvas.height) / canvas.width, 1);
  return applyConfig(sprite, config);
}

async function createFlowCanvas() {
  const [head, tail] = await Promise.all([
    loadImage(`${ASSETS}3d/2.png`),
    loadImage(`${ASSETS}3d/1.png`),
  ]);
  const scale = 0.5;
  const unitWidth = Math.round(head.width * scale);
  const height = Math.round(head.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = unitWidth * 8;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(head, 0, 0, unitWidth, height);
  for (let index = 1; index < 8; index += 1) {
    ctx.drawImage(tail, unitWidth * index, 0, unitWidth, height);
  }
  return canvas;
}

function createTube(points, flowCanvas) {
  const vectors = points.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let index = 0; index < vectors.length - 1; index += 1) {
    path.add(new LineCurve3(vectors[index], vectors[index + 1]));
  }
  const texture = new CanvasTexture(flowCanvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1, 1);
  const mesh = new Mesh(
    new TubeGeometry(path, 64, 0.3),
    new MeshBasicMaterial({ map: texture, transparent: true })
  );
  return { texture, mesh };
}

function createComputerModel(model, config) {
  const colors = ['#999', 'rgb(110, 105, 112)', '#7fffd4', '#ffe4c4', '#faebd7', '#a9a9a9', '#5f9ea0', '#6495ed'];
  model.traverse((child) => {
    if (child.isMesh) {
      child.material = new MeshBasicMaterial({ color: colors.pop() });
      if (colors.length === 1) {
        child.add(new LineSegments(
          new EdgesGeometry(child.geometry),
          new LineBasicMaterial({ color: '#dcdcdc' })
        ));
      }
    }
  });
  return applyConfig(model, config);
}

export async function buildScene(frame) {
  const scene = new Scene();
  const normalScene = new Scene();
  scene.background = new Color('rgb(25, 35, 39)');
  scene.add(new AmbientLight(0xffffff));
  const pointLight = new PointLight(0xff0000, 10);
  pointLight.position.set(0, 50, 0);
  scene.add(pointLight);

  const camera = new PerspectiveCamera(75, frame.clientWidth / frame.clientHeight, 0.1, 1000);
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(frame.clientWidth, frame.clientHeight);
  renderer.autoClear = false;
  frame.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 30;
  controls.maxDistance = 400;

  const [flowCanvas, fontData, computerModel, fontFamily] = await Promise.all([
    createFlowCanvas(),
    loadFontData(`${ASSETS}fontFamily/simhei.ttf`),
    loadComputer(`${ASSETS}com/computer.gltf`),
    loadFontFace(),
  ]);
  const font = new Font(fontData);

  const earth = createEarth({ position: { x: -15, y: -1 } });
  const machine = createMachine(`${ASSETS}3d/move.png`, { position: { x: 15, z: -20, y: -5 } });

  const zone1 = new Group();
  zone1.position.x = -60;
  zone1.add(
    machine,
    cloneMesh(machine, { position: { x: -15 } }),
    cloneMesh(machine, { rotation: { x: Math.PI / 2 }, position: { x: -15, y: -1, z: 15 } }),
    cloneMesh(machine, { rotation: { x: Math.PI / 2 }, position: { x: 15, y: -1, z: 15 } }),
    earth,
    cloneMesh(earth, { position: { x: 15, y: -1 } }),
    createFace(50, 60, 4, { rotation: { x: Math.PI / 2 }, position: { x: -25, y: -6.1, z: -30 } }),
    createText('专线网络接入区', 'rgb(210, 178, 124)', font, { position: { y: -3, z: 25 } })
  );

  const zone2 = new Group();
  const electronics = createMachine(`${ASSETS}3d/electronics.png`, { position: { x: 26, y: -5 } });
  const computer1 = createComputerModel(computerModel, {
    scale: { x: 150, y: 150, z: 150 },
    position: { x: 71, y: -6, z: 15 },
  });
  zone2.add(
    cloneMesh(earth, { position: { x: 0, z: -10, y: -1 } }),
    cloneMesh(machine, { position: { x: 0, y: -5, z: 10 } }),
    electronics,
    cloneMesh(electronics, { position: { x: 45, y: -5 } }),
    computer1,
    cloneMesh(computer1, { position: { z: -5 } }),
    createFace(100, 56, 2, { rotation: { x: Math.PI / 2 }, position: { x: -13, y: -6.1, z: -28 } }),
    createText('移动网络接入区', 'rgb(216, 120, 133)', font, { position: { x: 39, y: -3, z: 22 } })
  );

  const tubes = TUBE_DEFS.map((definition) => {
    const { texture, mesh } = createTube(definition.points, flowCanvas);
    (definition.group === 1 ? zone1 : zone2).add(mesh);
    return { id: definition.id, zone: definition.zone, label: definition.label, texture };
  });
  scene.add(zone1, zone2);

  const label1 = createSpriteLabel('专线网络接入区', [
    '区域机器总数：100',
    '高风险漏洞机器总数：10',
    '高风险漏洞机器占比：10%',
  ], fontFamily, { position: { x: -65, y: 23 } });
  const label2 = createSpriteLabel('移动网络接入区', [
    '区域机器总数：59',
    '低风险漏洞机器总数：5',
    '低风险漏洞机器占比：8%',
  ], fontFamily, { position: { x: 36, y: 23 } });
  const beam = createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  normalScene.add(label1, label2, beam);

  let cameraTouched = false;
  controls.addEventListener('start', () => { cameraTouched = true; });

  function fitCamera() {
    if (cameraTouched) return;
    if (camera.aspect < 0.85) {
      camera.position.set(-20, 95, 165);
      controls.target.set(0, -45, -5);
    } else {
      camera.position.set(-20, 40, 90);
      controls.target.set(0, 0, 0);
    }
    controls.update();
  }

  function resize() {
    const width = frame.clientWidth;
    const height = frame.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    fitCamera();
    return { width, height, pixelRatio: renderer.getPixelRatio() };
  }

  const bloomLayer = new Layers();
  bloomLayer.set(1);

  return {
    scene,
    normalScene,
    camera,
    renderer,
    controls,
    tubes,
    beam,
    bloomLayer,
    resize,
  };
}

export { TUBE_DEFS };
