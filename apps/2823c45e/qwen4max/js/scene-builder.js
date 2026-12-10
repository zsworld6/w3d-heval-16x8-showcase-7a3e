import {
  Group,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  CylinderGeometry,
  MeshBasicMaterial,
  Mesh,
  LineBasicMaterial,
  LineSegments,
  EdgesGeometry,
  Vector2,
  Vector3,
  CurvePath,
  LineCurve3,
  TubeGeometry,
  CanvasTexture,
  SpriteMaterial,
  Sprite,
  ExtrudeGeometry,
  RepeatWrapping,
  DoubleSide,
  NearestFilter,
  SRGBColorSpace,
  TextureLoader,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

const textureLoader = new TextureLoader();

function initConfig(object, conf) {
  if (!conf) {
    return;
  }
  for (const key of ['position', 'rotation', 'scale']) {
    if (conf[key]) {
      for (const axis of ['x', 'y', 'z']) {
        if (typeof conf[key][axis] !== 'undefined') {
          object[key][axis] = conf[key][axis];
        }
      }
    }
  }
  if (conf.repeat) {
    if (typeof conf.repeat.x !== 'undefined') {
      object.wrapS = RepeatWrapping;
      object.repeat.x = conf.repeat.x;
    }
    if (typeof conf.repeat.y !== 'undefined') {
      object.wrapT = RepeatWrapping;
      object.repeat.y = conf.repeat.y;
    }
  }
}

function createGroup(...children) {
  const group = new Group();
  children.forEach((child) => group.add(child));
  return group;
}

function createClone(mesh, conf) {
  const clone = mesh.clone();
  initConfig(clone, conf);
  return clone;
}

function createArcRect(width, height, arc) {
  const shape = new Shape();
  const w = width - arc;
  const h = height - arc;
  shape.moveTo(w, height);
  shape.arc(0, -1 * arc, arc, Math.PI / 2, 0, true);
  shape.lineTo(width, arc);
  shape.arc(-1 * arc, 0, arc, 0, (3 * Math.PI) / 2, true);
  shape.lineTo(arc, 0);
  shape.arc(0, arc, arc, (3 * Math.PI) / 2, Math.PI, true);
  shape.lineTo(0, h);
  shape.arc(arc, 0, arc, Math.PI, Math.PI / 2, true);
  shape.lineTo(w, height);
  return shape;
}

function computeUV(geometry) {
  geometry.computeBoundingBox();
  const { max, min } = geometry.boundingBox;
  const offset = new Vector2(0 - min.x, 0 - min.y);
  const range = new Vector2(max.x - min.x, max.y - min.y);
  const uvAttr = geometry.getAttribute('uv');
  uvAttr.array = uvAttr.array.map((item, index) =>
    index % 2 ? item / range.y + offset.y : item / range.x + offset.x
  );
  uvAttr.needsUpdate = true;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`failed to load image ${src}`));
    image.src = src;
  });
}

async function mergeImage(src1, src2, a, b) {
  const [img1, img2] = await Promise.all([loadImage(src1), loadImage(src2)]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = img1.width * a + img2.width * b;
  canvas.height = img1.height;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let width = 0;
  for (let i = 0; i < a; i++) {
    ctx.drawImage(img1, width, 0, img1.width, img1.height);
    width += img1.width;
  }
  for (let i = 0; i < b; i++) {
    ctx.drawImage(img2, width, 0, img2.width, img2.height);
    width += img2.width;
  }
  return canvas.toDataURL('image/png');
}

function createTexture(path, conf) {
  const texture = textureLoader.load(path);
  texture.colorSpace = SRGBColorSpace;
  initConfig(texture, conf);
  return texture;
}

function createEarth(conf) {
  const geometry = new SphereGeometry(5, 64, 64);
  const texture = createTexture('assets/3d/earth.png');
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: texture }));
  initConfig(mesh, conf);
  mesh.layers.enable(1);
  return mesh;
}

function createMachine(path, conf) {
  const geometry = new CylinderGeometry(5, 5, 2, 64);
  const texture = createTexture(path);
  const bottomMaterial = new MeshBasicMaterial({ map: texture });
  const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
  const mesh = new Mesh(geometry, [sideMaterial, bottomMaterial, bottomMaterial]);
  initConfig(mesh, conf);
  return mesh;
}

function createFace(width, height, arc, conf) {
  const geometry = new ShapeGeometry(createArcRect(width, height, arc), 64);
  const material = new MeshBasicMaterial({
    color: 'rgb(159, 161, 162)',
    side: DoubleSide,
    transparent: true,
    opacity: 1,
  });
  const mesh = new Mesh(geometry, material);
  initConfig(mesh, conf);
  return mesh;
}

function createPath(pointsArr) {
  const points = pointsArr.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let i = 0; i < points.length - 1; i++) {
    path.curves.push(new LineCurve3(points[i], points[i + 1]));
  }
  return path;
}

function createImportModel(path, conf) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(
      path,
      (gltf) => {
        const colorArr = [
          '#999',
          'rgb(110, 105, 112)',
          '#7fffd4',
          '#ffe4c4',
          '#faebd7',
          '#a9a9a9',
          '#5f9ea0',
          '#6495ed',
        ];
        gltf.scene.traverse((child) => {
          if (child instanceof Mesh) {
            child.material = new MeshBasicMaterial({ color: colorArr.pop() });
            if (colorArr.length === 1) {
              const material = new LineBasicMaterial({ color: '#dcdcdc' });
              child.add(new LineSegments(new EdgesGeometry(child.geometry), material));
            }
          }
        });
        initConfig(gltf.scene, conf);
        resolve(gltf.scene);
      },
      undefined,
      (error) => reject(new Error(`failed to load model ${path}: ${error.message || error}`))
    );
  });
}

function loadFont() {
  return new Promise((resolve, reject) => {
    new TTFLoader().load(
      'assets/fontFamily/simhei.ttf',
      (data) => resolve(new Font(data)),
      undefined,
      () => reject(new Error('failed to load font assets/fontFamily/simhei.ttf'))
    );
  });
}

function createText(font, text, color, conf) {
  const geometry = new TextGeometry(text, {
    font,
    size: 3,
    height: 1,
    curveSegments: 64,
  });
  geometry.center();
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
  initConfig(mesh, conf);
  return mesh;
}

async function loadLabelFont() {
  try {
    const face = new FontFace('SimHeiLabel', 'url(assets/fontFamily/simhei.ttf)');
    await face.load();
    document.fonts.add(face);
    return 'SimHeiLabel';
  } catch {
    return 'sans-serif';
  }
}

function drawLabelCanvas(panel, fontFamily) {
  const scale = 2;
  const width = 270;
  const headingHeight = 40;
  const lineHeight = 26;
  const height = headingHeight + panel.lines.length * lineHeight + 14;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(161, 89, 41, 0.8)';
  ctx.fillRect(0, 0, width, headingHeight);
  ctx.fillStyle = 'rgba(72, 58, 46, 0.8)';
  ctx.fillRect(0, headingHeight, width, height - headingHeight);
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.font = `16px ${fontFamily}`;
  ctx.fillText(panel.heading, 20, headingHeight / 2);
  ctx.font = `14px ${fontFamily}`;
  panel.lines.forEach((line, index) => {
    ctx.fillText(line, 20, headingHeight + 14 + index * lineHeight);
  });
  return canvas;
}

function createSpriteText(panel, fontFamily, conf) {
  const canvas = drawLabelCanvas(panel, fontFamily);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  const material = new SpriteMaterial({ map: texture, transparent: true, opacity: 0.9 });
  const sprite = new Sprite(material);
  const geometry = new ShapeGeometry(
    createArcRect((15 * canvas.width) / canvas.height, 15, 2.5),
    64
  );
  computeUV(geometry);
  sprite.geometry = geometry;
  initConfig(sprite, conf);
  return sprite;
}

function createLightBeam(width, height, arc, color, conf) {
  const geometry = new ExtrudeGeometry(createArcRect(width, height, arc), {
    steps: 64,
    depth: 1,
    bevelEnabled: false,
  });
  const bottomMaterial = new MeshBasicMaterial({ visible: false });
  const texture = createTexture('assets/3d/gradient.png');
  const sideMaterial = new MeshBasicMaterial({
    map: texture,
    side: DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: true,
    color,
  });
  const mesh = new Mesh(geometry, [bottomMaterial, sideMaterial]);
  initConfig(mesh, conf);
  return mesh;
}

export async function buildWorld(scene, normalScene) {
  const [tubeImage, font, labelFont] = await Promise.all([
    mergeImage('assets/3d/2.png', 'assets/3d/1.png', 1, 7),
    loadFont(),
    loadLabelFont(),
  ]);

  const tubes = new Map();
  async function createTube(id, ...pointsArr) {
    const geometry = new TubeGeometry(createPath(pointsArr), 64, 0.3);
    const texture = createTexture(tubeImage, { repeat: { x: 1 } });
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: texture, transparent: true }));
    tubes.set(id, texture);
    return mesh;
  }

  const earth = createEarth({ position: { x: -15, y: -1 } });
  const machine = createMachine('assets/3d/move.png', {
    position: { x: 15, z: -20, y: -5 },
  });

  const earth1 = createClone(earth, { position: { x: 15, y: -1 } });
  const machine1 = createClone(machine, { position: { x: -15 } });
  const machine2 = createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: -15, y: -1, z: 15 },
  });
  const machine3 = createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: 15, y: -1, z: 15 },
  });
  const face1 = createFace(50, 60, 4, {
    rotation: { x: Math.PI / 2 },
    position: { x: -25, y: -6.1, z: -30 },
  });
  const tube1 = await createTube('dedicated-link-1', [-15, -5, 0], [15, -5, 0]);
  const tube2 = await createTube('dedicated-link-2', [-15, -5, 15], [15, -5, 15]);
  const tube3 = await createTube('dedicated-link-3', [-15, -5, -20], [15, -5, -20]);
  const tube4 = await createTube(
    'dedicated-route-4',
    [-15, -5, 15],
    [-15, -5, -40],
    [40, -5, -40],
    [40, -5, -10],
    [60, -5, -10]
  );
  const tube5 = await createTube(
    'dedicated-route-5',
    [15, -5, 15],
    [15, -5, -35],
    [30, -5, -35],
    [30, -5, 10],
    [60, -5, 10]
  );
  const text1 = createText(font, '专线网络接入区', 'rgb(210, 178, 124)', {
    position: { y: -3, z: 25 },
  });
  const sceneGroup1 = createGroup(
    machine,
    machine1,
    earth,
    earth1,
    machine2,
    machine3,
    face1,
    tube1,
    tube2,
    tube3,
    tube4,
    tube5,
    text1
  );
  sceneGroup1.position.x = -60;

  const earth2 = createClone(earth, { position: { x: 0, z: -10, y: -1 } });
  const machine4 = createClone(machine, { position: { x: 0, y: -5, z: 10 } });
  const machine5 = createMachine('assets/3d/electronics.png', {
    position: { x: 26, y: -5 },
  });
  const machine6 = createClone(machine5, { position: { x: 45, y: -5 } });
  const computer1 = await createImportModel('assets/model/computer.gltf', {
    scale: { x: 150, y: 150, z: 150 },
    position: { x: 71, y: -6, z: 15 },
  });
  const computer2 = createClone(computer1, { position: { z: -5 } });
  const tube6 = await createTube(
    'mobile-link-1',
    [0, -5, 10],
    [15, -5, 0],
    [56, -5, 0],
    [71, -5, 10]
  );
  const tube7 = await createTube(
    'mobile-link-2',
    [0, -5, -10],
    [15, -5, 0],
    [56, -5, 0],
    [71, -5, -10]
  );
  const face2 = createFace(100, 56, 2, {
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: -6.1, z: -28 },
  });
  const text2 = createText(font, '移动网络接入区', 'rgb(216, 120, 133)', {
    position: { x: 39, y: -3, z: 22 },
  });
  const sceneGroup2 = createGroup(
    earth2,
    machine4,
    machine5,
    machine6,
    tube6,
    tube7,
    computer1,
    computer2,
    face2,
    text2
  );

  const spriteText1 = createSpriteText(
    {
      heading: '专线网络接入区',
      lines: ['区域机器总数：100', '高风险漏洞机器总数：10', '高风险漏洞机器占比：10%'],
    },
    labelFont,
    { position: { x: -65, y: 23 } }
  );
  const spriteText2 = createSpriteText(
    {
      heading: '移动网络接入区',
      lines: ['区域机器总数：59', '低风险漏洞机器总数：5', '低风险漏洞机器占比：8%'],
    },
    labelFont,
    { position: { x: 36, y: 23 } }
  );
  const beam = createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  const normalSceneGroup = createGroup(spriteText1, spriteText2, beam);

  scene.add(sceneGroup1);
  scene.add(sceneGroup2);
  normalScene.add(normalSceneGroup);

  return { tubes, beamMaterial: beam.material[1] };
}
