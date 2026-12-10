/**
 * Geometry, material and texture factories ported from the v4-vue demo.
 */

import {
  CanvasTexture,
  CylinderGeometry,
  CurvePath,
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
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  TubeGeometry,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { SCENE } from '../config.js';
import { drawLabelCanvas } from '../ui/labels.js';

const TUBE_LEAD_COUNT = 1;
const TUBE_BODY_COUNT = 7;

export function applyConfig(object, conf) {
  if (!conf) return object;
  const { position, rotation, scale } = conf;
  if (position) {
    if (typeof position.x !== 'undefined') object.position.x = position.x;
    if (typeof position.y !== 'undefined') object.position.y = position.y;
    if (typeof position.z !== 'undefined') object.position.z = position.z;
  }
  if (rotation) {
    if (typeof rotation.x !== 'undefined') object.rotation.x = rotation.x;
    if (typeof rotation.y !== 'undefined') object.rotation.y = rotation.y;
    if (typeof rotation.z !== 'undefined') object.rotation.z = rotation.z;
  }
  if (scale) {
    if (typeof scale.x !== 'undefined') object.scale.x = scale.x;
    if (typeof scale.y !== 'undefined') object.scale.y = scale.y;
    if (typeof scale.z !== 'undefined') object.scale.z = scale.z;
  }
  return object;
}

export function createArcRect(width, height, arc) {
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

export function computeUV(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const rangeX = max.x - min.x;
  const rangeY = max.y - min.y;
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, (uv.getX(i) - min.x) / rangeX, (uv.getY(i) - min.y) / rangeY);
  }
  uv.needsUpdate = true;
  return geometry;
}

export function createPath(points) {
  const vectors = points.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let i = 0; i < vectors.length - 1; i += 1) {
    path.curves.push(new LineCurve3(vectors[i], vectors[i + 1]));
  }
  return path;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`could not load ${src}`));
    image.src = src;
  });
}

async function mergeImages(leadSrc, bodySrc, leadCount, bodyCount) {
  const [lead, body] = await Promise.all([loadImage(leadSrc), loadImage(bodySrc)]);
  const canvas = document.createElement('canvas');
  canvas.width = lead.width * leadCount + body.width * bodyCount;
  canvas.height = lead.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let x = 0;
  for (let i = 0; i < leadCount; i += 1) {
    ctx.drawImage(lead, x, 0, lead.width, lead.height);
    x += lead.width;
  }
  for (let i = 0; i < bodyCount; i += 1) {
    ctx.drawImage(body, x, 0, body.width, body.height);
    x += body.width;
  }
  return canvas;
}

function fallbackTubeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const tile = canvas.width / (TUBE_LEAD_COUNT + TUBE_BODY_COUNT);
  for (let i = 0; i < TUBE_LEAD_COUNT + TUBE_BODY_COUNT; i += 1) {
    const gradient = ctx.createLinearGradient(i * tile, 0, (i + 1) * tile, 0);
    gradient.addColorStop(0, 'rgba(18, 150, 219, 0)');
    gradient.addColorStop(0.5, 'rgba(18, 150, 219, 0.95)');
    gradient.addColorStop(1, 'rgba(18, 150, 219, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(i * tile, 0, tile, canvas.height);
  }
  return canvas;
}

export class SceneFactory {
  constructor(assets) {
    this.assets = assets;
    this.textureLoader = new TextureLoader();
    this.tubeCanvas = null;
    this.tubeSource = null;
    this.font = null;
  }

  createGroup(...objects) {
    const group = new Group();
    objects.forEach((object) => group.add(object));
    return group;
  }

  createClone(mesh, conf) {
    const clone = mesh.clone();
    applyConfig(clone, conf);
    return clone;
  }

  createTexture(src) {
    return this.textureLoader.load(src);
  }

  createEarth(conf) {
    const geometry = new SphereGeometry(5, 64, 64);
    const material = new MeshBasicMaterial({ map: this.createTexture(this.assets.earth) });
    const mesh = new Mesh(geometry, material);
    applyConfig(mesh, conf);
    mesh.layers.enable(SCENE.bloomLayer);
    return mesh;
  }

  createMachine(src, conf) {
    const geometry = new CylinderGeometry(5, 5, 2, 64);
    const capMaterial = new MeshBasicMaterial({ map: this.createTexture(src) });
    const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
    const mesh = new Mesh(geometry, [sideMaterial, capMaterial, capMaterial]);
    applyConfig(mesh, conf);
    return mesh;
  }

  createFace(width, height, arc, conf) {
    const geometry = new ShapeGeometry(createArcRect(width, height, arc), 64);
    const material = new MeshBasicMaterial({
      color: 'rgb(159, 161, 162)',
      side: DoubleSide,
      transparent: true,
      opacity: 1,
    });
    const mesh = new Mesh(geometry, material);
    applyConfig(mesh, conf);
    return mesh;
  }

  async createTubeTexture() {
    if (!this.tubeCanvas) {
      try {
        this.tubeCanvas = await mergeImages(
          this.assets.tubeLead,
          this.assets.tubeBody,
          TUBE_LEAD_COUNT,
          TUBE_BODY_COUNT
        );
      } catch (error) {
        console.warn(`[flow] tube texture fallback: ${error.message}`);
        this.tubeCanvas = fallbackTubeCanvas();
      }
    }
    const texture = new CanvasTexture(this.tubeCanvas);
    if (this.tubeSource) {
      texture.source = this.tubeSource;
      texture.needsUpdate = true;
    } else {
      this.tubeSource = texture.source;
    }
    texture.wrapS = RepeatWrapping;
    texture.repeat.set(1, 1);
    return texture;
  }

  async createTube(id, points) {
    const geometry = new TubeGeometry(createPath(points), 64, 0.3);
    const texture = await this.createTubeTexture();
    const material = new MeshBasicMaterial({ map: texture, transparent: true });
    const mesh = new Mesh(geometry, material);
    mesh.name = id;
    return { id, texture, mesh };
  }

  async loadFont() {
    if (!this.font) {
      const data = await new TTFLoader().loadAsync(this.assets.font);
      this.font = new Font(data);
    }
    return this.font;
  }

  async createText(text, color, conf) {
    const font = await this.loadFont();
    const geometry = new TextGeometry(text, { font, size: 3, height: 1, curveSegments: 8 });
    geometry.center();
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
    applyConfig(mesh, conf);
    return mesh;
  }

  async createImportModel(src, conf) {
    const gltf = await new GLTFLoader().loadAsync(src);
    const palette = [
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
      if (!child.isMesh) return;
      child.material = new MeshBasicMaterial({ color: palette.pop() });
      if (palette.length === 1) {
        const edges = new LineSegments(
          new EdgesGeometry(child.geometry),
          new LineBasicMaterial({ color: '#dcdcdc' })
        );
        child.add(edges);
      }
    });
    applyConfig(gltf.scene, conf);
    return gltf.scene;
  }

  createSpriteLabel(selector, conf) {
    const canvas = drawLabelCanvas(document.querySelector(selector));
    const texture = new CanvasTexture(canvas);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    const material = new SpriteMaterial({ map: texture, opacity: 0.8 });
    const sprite = new Sprite(material);
    const shape = createArcRect((15 * canvas.width) / canvas.height, 15, 2.5);
    sprite.geometry = computeUV(new ShapeGeometry(shape, 64));
    applyConfig(sprite, conf);
    return { sprite, material };
  }

  createLightBeam(width, height, arc, color, conf) {
    const geometry = new ExtrudeGeometry(createArcRect(width, height, arc), {
      steps: 1,
      depth: 1,
      bevelEnabled: false,
    });
    const capMaterial = new MeshBasicMaterial({ visible: false });
    const sideMaterial = new MeshBasicMaterial({
      map: this.createTexture(this.assets.beamGradient),
      side: DoubleSide,
      transparent: true,
      opacity: 1,
      depthWrite: true,
      color,
    });
    const mesh = new Mesh(geometry, [capMaterial, sideMaterial]);
    applyConfig(mesh, conf);
    return mesh;
  }
}
