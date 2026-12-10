import {
  CanvasTexture,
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
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TextureLoader,
  TubeGeometry,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { computeUV, mergeImages } from './util.js';

const ASSETS = './public/';
const textureLoader = new TextureLoader();

function initConfig(object, config) {
  if (!config) return;

  const { position, rotation, scale, repeat } = config;
  if (position) {
    for (const axis of ['x', 'y', 'z']) {
      if (typeof position[axis] !== 'undefined') object.position[axis] = position[axis];
    }
  }
  if (rotation) {
    for (const axis of ['x', 'y', 'z']) {
      if (typeof rotation[axis] !== 'undefined') object.rotation[axis] = rotation[axis];
    }
  }
  if (scale) {
    for (const axis of ['x', 'y', 'z']) {
      if (typeof scale[axis] !== 'undefined') object.scale[axis] = scale[axis];
    }
  }
  if (repeat && object.repeat) {
    if (typeof repeat.x !== 'undefined') {
      object.wrapS = RepeatWrapping;
      object.repeat.x = repeat.x;
    }
    if (typeof repeat.y !== 'undefined') {
      object.wrapT = RepeatWrapping;
      object.repeat.y = repeat.y;
    }
  }
}

function createGroup(...items) {
  const group = new Group();
  items.filter(Boolean).forEach((item) => group.add(item));
  return group;
}

function createLayer(number) {
  const layer = new Layers();
  layer.set(number);
  return layer;
}

function createClone(mesh, config) {
  const clone = mesh.clone();
  initConfig(clone, config);
  return clone;
}

function createTexture(path, config) {
  const texture = textureLoader.load(path);
  texture.colorSpace = SRGBColorSpace;
  initConfig(texture, config);
  return texture;
}

function createEarth(config) {
  const geometry = new SphereGeometry(5, 64, 64);
  const texture = createTexture(`${ASSETS}images/3d/earth.png`);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: texture }));
  initConfig(mesh, config);
  mesh.layers.enable(1);
  return mesh;
}

function createMachine(path, config) {
  const geometry = new CylinderGeometry(5, 5, 2, 64);
  const texture = createTexture(path);
  const capMaterial = new MeshBasicMaterial({ map: texture });
  const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
  const mesh = new Mesh(geometry, [sideMaterial, capMaterial, capMaterial]);
  initConfig(mesh, config);
  return mesh;
}

function createArcRect(width, height, arc) {
  const shape = new Shape();
  const w = width - arc;
  const h = height - arc;
  shape.moveTo(w, height);
  shape.arc(0, -arc, arc, Math.PI / 2, 0, true);
  shape.lineTo(width, arc);
  shape.arc(-arc, 0, arc, 0, (3 * Math.PI) / 2, true);
  shape.lineTo(arc, 0);
  shape.arc(0, arc, arc, (3 * Math.PI) / 2, Math.PI, true);
  shape.lineTo(0, h);
  shape.arc(arc, 0, arc, Math.PI, Math.PI / 2, true);
  shape.lineTo(w, height);
  return shape;
}

function createFace(width, height, arc, config) {
  const geometry = new ShapeGeometry(createArcRect(width, height, arc), 64);
  const material = new MeshBasicMaterial({
    color: 'rgb(159, 161, 162)',
    side: DoubleSide,
    transparent: true,
  });
  const mesh = new Mesh(geometry, material);
  initConfig(mesh, config);
  return mesh;
}

function createPath(pointsArray) {
  const points = pointsArray.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let index = 0; index < points.length - 1; index += 1) {
    path.curves.push(new LineCurve3(points[index], points[index + 1]));
  }
  return path;
}

async function createTube(id, ...pointsArray) {
  const geometry = new TubeGeometry(createPath(pointsArray), 64, 0.3, 8, false);
  const dataUrl = await mergeImages(
    [`${ASSETS}images/3d/2.png`, `${ASSETS}images/3d/1.png`],
    [1, 7]
  );
  const texture = createTexture(dataUrl, { repeat: { x: 1 } });
  texture.wrapS = RepeatWrapping;
  const material = new MeshBasicMaterial({ map: texture, transparent: true });
  const mesh = new Mesh(geometry, material);
  return { id, texture, mesh };
}

function createText(text, color, config) {
  return new Promise((resolve) => {
    new TTFLoader().load(`${ASSETS}fontFamily/simhei.ttf`, (data) => {
      const font = new Font(data);
      const geometry = new TextGeometry(text, {
        font,
        size: 3,
        height: 1,
        depth: 1,
        curveSegments: 64,
      });
      geometry.center();
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
      initConfig(mesh, config);
      resolve(mesh);
    }, undefined, () => resolve(null));
  });
}

function drawLabelTexture(title, lines, accent) {
  const canvas = document.createElement('canvas');
  const width = 540;
  const height = 230;
  const ratio = 2;
  canvas.width = width * ratio;
  canvas.height = height * ratio;

  const context = canvas.getContext('2d');
  context.scale(ratio, ratio);

  context.fillStyle = 'rgba(20, 31, 35, 0.94)';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  context.lineWidth = 2;
  context.strokeRect(1, 1, width - 2, height - 2);

  context.fillStyle = accent;
  context.fillRect(0, 0, width, 56);

  context.fillStyle = '#ffffff';
  context.font = '600 28px "RoomHei3D", "RoomHei", sans-serif';
  context.textBaseline = 'middle';
  context.fillText(title, 28, 29);

  context.font = '22px "RoomHei3D", "RoomHei", sans-serif';
  lines.forEach((line, index) => {
    context.fillStyle = index % 2 === 0 ? '#d8e5e6' : '#a9bfc2';
    context.fillText(line, 28, 87 + index * 42);
  });

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  return texture;
}

function createSpriteText(spec, config) {
  const texture = drawLabelTexture(spec.title, spec.lines, spec.accent);
  const spriteMaterial = new SpriteMaterial({ map: texture, opacity: 0.86, transparent: true });
  const sprite = new Sprite(spriteMaterial);
  const shape = createArcRect((15 * 540) / 230, 15, 2.5);
  const geometry = new ShapeGeometry(shape, 64);
  computeUV(geometry);
  sprite.geometry = geometry;
  initConfig(sprite, config);
  return { spriteMaterial, sprite };
}

function createLightBeam(width, height, arc, color, config) {
  const geometry = new ExtrudeGeometry(createArcRect(width, height, arc), {
    steps: 64,
    depth: 1,
    bevelEnabled: false,
  });
  const bottomMaterial = new MeshBasicMaterial({ visible: false });
  const texture = createTexture(`${ASSETS}images/3d/gradient.png`);
  const sideMaterial = new MeshBasicMaterial({
    map: texture,
    side: DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: true,
    color,
  });
  const mesh = new Mesh(geometry, [bottomMaterial, sideMaterial]);
  initConfig(mesh, config);
  return mesh;
}

function createImportModel(path, config) {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(path, (gltf) => {
      const colors = [
        '#999999',
        'rgb(110, 105, 112)',
        '#7fffd4',
        '#ffe4c4',
        '#faebd7',
        '#a9a9a9',
        '#5f9ea0',
        '#6495ed',
      ];
      gltf.scene.traverse((child) => {
        if (child.isMesh) {
          child.material = new MeshBasicMaterial({ color: colors.pop() });
          if (colors.length === 1) {
            const edges = new LineSegments(
              new EdgesGeometry(child.geometry),
              new LineBasicMaterial({ color: '#dcdcdc' })
            );
            child.add(edges);
          }
        }
      });
      initConfig(gltf.scene, config);
      resolve(gltf.scene);
    }, undefined, reject);
  });
}

export default function installCreateMethods(Gvo) {
  Gvo.prototype.createGroup = createGroup;
  Gvo.prototype.createLayer = createLayer;
  Gvo.prototype.createClone = createClone;
  Gvo.prototype.createEarth = createEarth;
  Gvo.prototype.createMachine = createMachine;
  Gvo.prototype.createFace = createFace;
  Gvo.prototype.createTube = createTube;
  Gvo.prototype.createText = createText;
  Gvo.prototype.createSpriteText = createSpriteText;
  Gvo.prototype.createLightBeam = createLightBeam;
  Gvo.prototype.createImportModel = createImportModel;
}
