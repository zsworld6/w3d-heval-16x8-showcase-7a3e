/**
 * Model registry, demo geometry and file/URL loaders.
 *
 * Every model owns an independent timeline: its own route, playhead, loop flag
 * and play state. Nothing in here ever touches rotation or scale — routes only
 * move models in translation.
 */

import { THREE, GLTFLoader, OBJLoader, FBXLoader } from './lib/three-deps.js';
import { createRoute } from './route.js';

const SUPPORTED_FORMATS = new Set(['glb', 'gltf', 'obj', 'fbx', 'splat']);

export function extensionOf(name) {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

export function isSupportedModel(name) {
  return SUPPORTED_FORMATS.has(extensionOf(name));
}

export function slugify(value) {
  return String(value || '')
    .replace(/\.[^./\\]+$/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 48);
}

/** Returns an id that is not used by the registry yet. */
export function uniqueId(base, registry) {
  const clean = slugify(base) || 'model';
  if (!registry.has(clean)) return clean;
  let suffix = 2;
  while (registry.has(`${clean}-${suffix}`)) suffix += 1;
  return `${clean}-${suffix}`;
}

/* ───────────────────────── demo models ───────────────────────── */

function addEdges(mesh, color) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, 1);
  const lines = new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }),
  );
  mesh.add(lines);
  return lines;
}

function buildDemoCube() {
  const group = new THREE.Group();
  group.name = 'demo-cube';
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.32, metalness: 0.15 }),
  );
  addEdges(mesh, 0x0f172a);
  group.add(mesh);
  return group;
}

function buildDemoPyramid() {
  const group = new THREE.Group();
  group.name = 'demo-pyramid';
  const mesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 1.5, 4),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.38, metalness: 0.1 }),
  );
  addEdges(mesh, 0x0f172a);
  group.add(mesh);
  // A deliberately non-zero rotation: the route player must never change it.
  group.rotation.y = Math.PI / 4;
  return group;
}

export const DEMO_DEFINITIONS = [
  {
    id: 'demo-cube',
    name: 'demo-cube',
    build: buildDemoCube,
    defaultRoute: () =>
      createRoute([
        { t: 0, position: [-3, 0.5, -1] },
        { t: 2, position: [0, 1.6, 1] },
        { t: 4, position: [3, 0.5, -1] },
      ]),
  },
  {
    id: 'demo-pyramid',
    name: 'demo-pyramid',
    build: buildDemoPyramid,
    defaultRoute: () =>
      createRoute([
        { t: 0, position: [0, 0.75, -3] },
        { t: 1.5, position: [0, 0.75, 0] },
        { t: 3, position: [0, 0.75, 3] },
      ]),
  },
];

/** Default route for an imported model: a short there-and-back from where it landed. */
export function defaultRouteForObject(object) {
  const { x, y, z } = object.position;
  return createRoute([
    { t: 0, position: [x, y, z] },
    { t: 2, position: [x + 2, y, z] },
    { t: 4, position: [x, y, z] },
  ]);
}

/* ───────────────────────── registry ───────────────────────── */

export class ModelRegistry {
  constructor() {
    this.models = [];
    this.listeners = new Set();
  }

  list() {
    return this.models.slice();
  }

  has(id) {
    return this.models.some((model) => model.id === id);
  }

  get(id) {
    return this.models.find((model) => model.id === id) || null;
  }

  /**
   * Adds a model. The caller is responsible for passing a unique id
   * (see `uniqueId`); `add` refuses to create a duplicate id.
   */
  add({ id, name, kind, object, route }) {
    if (!id) throw new Error('A model needs an id.');
    if (this.has(id)) return null;

    const model = {
      id,
      name: name || id,
      kind: kind || 'file',
      object,
      route: route || null,
      time: 0,
      playing: false,
      loop: false,
      manual: false,
      anchorWall: 0,
      anchorTime: 0,
    };
    this.models.push(model);
    this.emit('add', model);
    return model;
  }

  remove(id) {
    const index = this.models.findIndex((model) => model.id === id);
    if (index === -1) return null;
    const [model] = this.models.splice(index, 1);
    this.emit('remove', model);
    return model;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, model) {
    for (const listener of this.listeners) listener(type, model);
  }
}

/* ───────────────────────── loading ───────────────────────── */

const SPLAT_BYTES = 32;

/** Minimal .splat reader: 32 bytes per splat (position, scale, RGBA, rotation). */
export function buildSplatObject(arrayBuffer) {
  const count = Math.floor(arrayBuffer.byteLength / SPLAT_BYTES);
  if (count === 0) throw new Error('The .splat file does not contain any splats.');

  const view = new DataView(arrayBuffer);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    const offset = index * SPLAT_BYTES;
    // Splat files are stored with a Y-down convention; flip Y and Z for three.js.
    positions[index * 3] = view.getFloat32(offset, true);
    positions[index * 3 + 1] = -view.getFloat32(offset + 4, true);
    positions[index * 3 + 2] = -view.getFloat32(offset + 8, true);

    const scaleX = view.getFloat32(offset + 12, true);
    const scaleY = view.getFloat32(offset + 16, true);
    const scaleZ = view.getFloat32(offset + 20, true);
    sizes[index] = Math.max(scaleX, scaleY, scaleZ);

    colors[index * 3] = view.getUint8(offset + 24) / 255;
    colors[index * 3 + 1] = view.getUint8(offset + 25) / 255;
    colors[index * 3 + 2] = view.getUint8(offset + 26) / 255;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('splatColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('splatSize', new THREE.BufferAttribute(sizes, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  const material = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 splatColor;
      attribute float splatSize;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        vColor = splatColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(splatSize * uScale / max(-mvPosition.z, 0.0001), 1.0, 96.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        vec2 offset = gl_PointCoord - 0.5;
        float distance = dot(offset, offset) * 4.0;
        if (distance > 1.0) discard;
        gl_FragColor = vec4(vColor, 1.0 - distance * 0.85);
        #include <colorspace_fragment>
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'splat';
  points.userData.splatMaterial = material;
  return points;
}

/**
 * Loads a model from a URL (blob:, relative or absolute).
 * `manager` lets a .gltf resolve its sibling files when several are selected.
 */
export async function loadModelFromUrl(url, options = {}) {
  const { name = url, manager } = options;
  const extension = extensionOf(name) || extensionOf(url);

  if (!SUPPORTED_FORMATS.has(extension)) {
    throw new Error(
      `Unsupported format "${extension || 'unknown'}". Use .glb, .gltf, .obj, .fbx or .splat.`,
    );
  }

  if (extension === 'glb' || extension === 'gltf') {
    const loader = new GLTFLoader(manager);
    const gltf = await loader.loadAsync(url);
    const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!scene) throw new Error('The glTF file does not contain a scene.');
    return scene;
  }

  if (extension === 'obj') {
    return new OBJLoader(manager).loadAsync(url);
  }

  if (extension === 'fbx') {
    return new FBXLoader(manager).loadAsync(url);
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not read the .splat file (HTTP ${response.status}).`);
  }
  return buildSplatObject(await response.arrayBuffer());
}

/** Frees the GPU resources held by a model that is being removed. */
export function disposeObject(object) {
  if (!object || typeof object.traverse !== 'function') return;
  object.traverse((child) => {
    if (child.geometry && typeof child.geometry.dispose === 'function') child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material || {})) {
        if (value && value.isTexture && typeof value.dispose === 'function') value.dispose();
      }
      if (typeof material.dispose === 'function') material.dispose();
    }
  });
}
