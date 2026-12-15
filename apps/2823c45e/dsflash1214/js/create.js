import {
  CanvasTexture,
  CurvePath,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineCurve3,
  LineSegments,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  TubeGeometry,
  Vector3,
} from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { computeUV, initConfig, mergeImages, publicUrl } from './util.js';

let fontPromise;
let tubeTexturePromise;
let earthTexture;
const machineTextures = new Map();
const gradientTextures = new Map();

export function createArcRect(width, height, arc) {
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

function loadTexture(path, { repeat = false } = {}) {
  const texture = new TextureLoader().load(publicUrl(path));
  texture.colorSpace = SRGBColorSpace;
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
  }
  return texture;
}

function getEarthTexture() {
  if (!earthTexture) earthTexture = loadTexture('3d/earth.png');
  return earthTexture;
}

function getMachineTexture(path) {
  const url = publicUrl(path);
  if (!machineTextures.has(url)) {
    machineTextures.set(url, loadTexture(path));
  }
  return machineTextures.get(url);
}

function getGradientTexture(path) {
  const url = publicUrl(path);
  if (!gradientTextures.has(url)) {
    gradientTextures.set(url, loadTexture(path, { repeat: true }));
  }
  return gradientTextures.get(url);
}

function getTubeBaseTexture() {
  if (!tubeTexturePromise) {
    tubeTexturePromise = mergeImages(
      publicUrl('3d/2.png'),
      publicUrl('3d/1.png'),
      1,
      7
    ).then((canvas) => {
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = RepeatWrapping;
      texture.wrapT = RepeatWrapping;
      texture.minFilter = LinearMipmapLinearFilter;
      texture.magFilter = LinearFilter;
      texture.repeat.set(1, 1);
      texture.needsUpdate = true;
      return texture;
    });
  }
  return tubeTexturePromise;
}

function getFont() {
  if (!fontPromise) {
    fontPromise = new Promise((resolve, reject) => {
      new TTFLoader().load(
        publicUrl('fontFamily/simhei.ttf'),
        (fontData) => resolve(new Font(fontData)),
        undefined,
        (error) => reject(error)
      );
    });
  }
  return fontPromise;
}

function createPath(points) {
  const vectors = points.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let i = 0; i < vectors.length - 1; i += 1) {
    path.curves.push(new LineCurve3(vectors[i], vectors[i + 1]));
  }
  return path;
}

function roundedRectPath(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawLabelPanel(panel) {
  const canvas = document.createElement('canvas');
  canvas.width = 660;
  canvas.height = 330;
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;

  roundedRectPath(context, 3, 3, width - 6, height - 6, 26);
  context.save();
  context.clip();

  context.fillStyle = 'rgba(72, 58, 46, 0.94)';
  context.fillRect(0, 0, width, height);

  const headerGradient = context.createLinearGradient(0, 0, width, 0);
  headerGradient.addColorStop(0, 'rgba(161, 89, 41, 0.98)');
  headerGradient.addColorStop(1, 'rgba(126, 67, 31, 0.98)');
  context.fillStyle = headerGradient;
  context.fillRect(0, 0, width, 102);

  const bodyGradient = context.createLinearGradient(0, 102, 0, height);
  bodyGradient.addColorStop(0, 'rgba(72, 58, 46, 0.96)');
  bodyGradient.addColorStop(1, 'rgba(34, 29, 25, 0.96)');
  context.fillStyle = bodyGradient;
  context.fillRect(0, 102, width, height - 102);

  context.fillStyle = 'rgba(255, 240, 214, 0.16)';
  context.fillRect(24, 116, width - 48, 2);
  context.restore();

  roundedRectPath(context, 3, 3, width - 6, height - 6, 26);
  context.lineWidth = 4;
  context.strokeStyle = 'rgba(247, 216, 173, 0.72)';
  context.stroke();

  context.textBaseline = 'middle';
  context.fillStyle = '#fffaf2';
  context.font = '700 40px "SimheiLocal", "SimHei", "Microsoft YaHei", sans-serif';
  context.fillText(panel.title, 28, 51);

  context.fillStyle = 'rgba(255, 247, 235, 0.96)';
  context.font = '400 31px "SimheiLocal", "SimHei", "Microsoft YaHei", sans-serif';
  panel.rows.forEach((row, index) => {
    context.fillText(row, 28, 155 + index * 57);
  });

  return canvas;
}

export function installCreators(Gvo) {
  function createGroup(...items) {
    const group = new Group();
    items.forEach((item) => group.add(item));
    return group;
  }

  function createClone(object, conf) {
    const clone = object.clone();
    initConfig(clone, conf);
    return clone;
  }

  function createImportModel(path, conf) {
    return new Promise((resolve, reject) => {
      new GLTFLoader().load(
        publicUrl(path),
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
            if (child.isMesh) {
              child.material = new MeshBasicMaterial({
                color: colorArr.length ? colorArr.pop() : '#7f8a90',
              });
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
        (error) => reject(error)
      );
    });
  }

  function createEarth(conf) {
    const geometry = new SphereGeometry(5, 64, 64);
    const material = new MeshBasicMaterial({ map: getEarthTexture() });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'earth';
    initConfig(mesh, conf);
    mesh.layers.enable(1);
    return mesh;
  }

  function createMachine(path, conf) {
    const geometry = new CylinderGeometry(5, 5, 2, 64);
    const texture = getMachineTexture(path);
    const bottomMaterial = new MeshBasicMaterial({ map: texture });
    const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
    const mesh = new Mesh(geometry, [sideMaterial, bottomMaterial, bottomMaterial]);
    mesh.name = 'machine';
    initConfig(mesh, conf);
    return mesh;
  }

  function createFace(width, height, arc, conf) {
    const shape = createArcRect(width, height, arc);
    const geometry = new ShapeGeometry(shape, 64);
    const material = new MeshBasicMaterial({
      color: 'rgb(159, 161, 162)',
      side: DoubleSide,
      transparent: true,
      opacity: 1,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'zone-floor';
    initConfig(mesh, conf);
    return mesh;
  }

  async function createTube(...args) {
    const options = args.length && !Array.isArray(args[0]) ? args.shift() : {};
    const path = createPath(args);
    const geometry = new TubeGeometry(path, 64, 0.3, 8, false);
    const baseTexture = await getTubeBaseTexture();
    const texture = baseTexture.clone();
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.offset.set(0, 0);
    texture.needsUpdate = true;

    const material = new MeshBasicMaterial({ map: texture, transparent: true });
    const mesh = new Mesh(geometry, material);
    mesh.name = options.id || 'network-tube';
    return { texture, mesh };
  }

  async function createText(text, color, conf) {
    const font = await getFont();
    const geometry = new TextGeometry(text, {
      font,
      size: 3,
      height: 1,
      curveSegments: 48,
      bevelEnabled: false,
    });
    geometry.center();
    const material = new MeshBasicMaterial({ color });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'zone-label-3d';
    initConfig(mesh, conf);
    return mesh;
  }

  async function createSpriteLabel(panel, conf) {
    if (document.fonts && document.fonts.load) {
      try {
        await document.fonts.load('31px "SimheiLocal"');
      } catch (error) {
        // The browser fallback font still renders the label cleanly.
      }
    }

    const canvas = drawLabelPanel(panel);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;

    const spriteWidth = 30;
    const spriteHeight = 15;
    const shape = createArcRect(spriteWidth, spriteHeight, 2.5);
    const geometry = new ShapeGeometry(shape, 48);
    computeUV(geometry);
    geometry.translate(-spriteWidth / 2, -spriteHeight / 2, 0);

    const material = new SpriteMaterial({
      map: texture,
      opacity: 0.95,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new Sprite(material);
    sprite.geometry = geometry;
    sprite.name = panel.id;
    sprite.renderOrder = 2;
    initConfig(sprite, conf);
    return { sprite, texture, canvas };
  }

  function createLightBeam(width, height, arc, color, conf) {
    const shape = createArcRect(width, height, arc);
    const geometry = new ExtrudeGeometry(shape, {
      steps: 64,
      depth: 1,
      bevelEnabled: false,
    });
    const bottomMaterial = new MeshBasicMaterial({ visible: false });
    const sideMaterial = new MeshBasicMaterial({
      map: getGradientTexture('3d/gradient.png'),
      side: DoubleSide,
      transparent: true,
      opacity: 1,
      depthWrite: true,
      color,
    });
    const mesh = new Mesh(geometry, [bottomMaterial, sideMaterial]);
    mesh.name = 'alert-beam';
    initConfig(mesh, conf);
    return mesh;
  }

  Gvo.prototype.createGroup = createGroup;
  Gvo.prototype.createClone = createClone;
  Gvo.prototype.createImportModel = createImportModel;
  Gvo.prototype.createEarth = createEarth;
  Gvo.prototype.createMachine = createMachine;
  Gvo.prototype.createFace = createFace;
  Gvo.prototype.createTube = createTube;
  Gvo.prototype.createText = createText;
  Gvo.prototype.createSpriteLabel = createSpriteLabel;
  Gvo.prototype.createLightBeam = createLightBeam;
}

export default installCreators;
