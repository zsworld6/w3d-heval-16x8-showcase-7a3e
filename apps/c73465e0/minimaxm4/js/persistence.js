/**
 * Offline world persistence for Vibe Draw.
 *
 * A world snapshot is a plain JSON document written to localStorage. Every node
 * is described explicitly (id, name, transform, JSON-safe userData, geometry
 * parameters and material properties), so restoring a world never depends on
 * in-memory object references or window-level reference maps.
 */
import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw-world';
export const SNAPSHOT_FORMAT = 'vibe-draw-world';
export const SNAPSHOT_VERSION = 1;

export const LIMITS = Object.freeze({
  maxNodes: 5000,
  maxDepth: 64,
  maxIdLength: 128,
  maxNameLength: 256,
  maxCoordinate: 1e9,
  maxParameter: 1e6,
  maxSegments: 512,
  maxMaterialsPerMesh: 16,
  maxReportedErrors: 12,
});

const num = (key, fallback, min, max) => ({ key, type: 'number', fallback, min, max });
const size = (key, fallback) => num(key, fallback, -LIMITS.maxParameter, LIMITS.maxParameter);
const seg = (key, fallback) => num(key, fallback, 0, LIMITS.maxSegments);
const angle = (key, fallback) => num(key, fallback, -1e4, 1e4);
const flag = (key, fallback) => ({ key, type: 'boolean', fallback });

const GEOMETRY_SPECS = {
  BoxGeometry: {
    ctor: THREE.BoxGeometry,
    params: [
      size('width', 1), size('height', 1), size('depth', 1),
      seg('widthSegments', 1), seg('heightSegments', 1), seg('depthSegments', 1),
    ],
  },
  SphereGeometry: {
    ctor: THREE.SphereGeometry,
    params: [
      size('radius', 1), seg('widthSegments', 32), seg('heightSegments', 16),
      angle('phiStart', 0), angle('phiLength', Math.PI * 2),
      angle('thetaStart', 0), angle('thetaLength', Math.PI),
    ],
  },
  CylinderGeometry: {
    ctor: THREE.CylinderGeometry,
    params: [
      size('radiusTop', 1), size('radiusBottom', 1), size('height', 1),
      seg('radialSegments', 32), seg('heightSegments', 1), flag('openEnded', false),
      angle('thetaStart', 0), angle('thetaLength', Math.PI * 2),
    ],
  },
  ConeGeometry: {
    ctor: THREE.ConeGeometry,
    params: [
      size('radius', 1), size('height', 1),
      seg('radialSegments', 32), seg('heightSegments', 1), flag('openEnded', false),
      angle('thetaStart', 0), angle('thetaLength', Math.PI * 2),
    ],
  },
  TorusGeometry: {
    ctor: THREE.TorusGeometry,
    params: [
      size('radius', 1), size('tube', 0.4),
      seg('radialSegments', 12), seg('tubularSegments', 48), angle('arc', Math.PI * 2),
    ],
  },
  TorusKnotGeometry: {
    ctor: THREE.TorusKnotGeometry,
    params: [
      size('radius', 1), size('tube', 0.4),
      seg('tubularSegments', 64), seg('radialSegments', 8),
      num('p', 2, 0, 64), num('q', 3, 0, 64),
    ],
  },
  PlaneGeometry: {
    ctor: THREE.PlaneGeometry,
    params: [size('width', 1), size('height', 1), seg('widthSegments', 1), seg('heightSegments', 1)],
  },
  CircleGeometry: {
    ctor: THREE.CircleGeometry,
    params: [size('radius', 1), seg('segments', 32), angle('thetaStart', 0), angle('thetaLength', Math.PI * 2)],
  },
  RingGeometry: {
    ctor: THREE.RingGeometry,
    params: [
      size('innerRadius', 0.5), size('outerRadius', 1),
      seg('thetaSegments', 32), seg('phiSegments', 1),
      angle('thetaStart', 0), angle('thetaLength', Math.PI * 2),
    ],
  },
  CapsuleGeometry: {
    ctor: THREE.CapsuleGeometry,
    params: [size('radius', 1), size('length', 1), seg('capSegments', 4), seg('radialSegments', 8)],
  },
  IcosahedronGeometry: { ctor: THREE.IcosahedronGeometry, params: [size('radius', 1), num('detail', 0, 0, 16)] },
  OctahedronGeometry: { ctor: THREE.OctahedronGeometry, params: [size('radius', 1), num('detail', 0, 0, 16)] },
  DodecahedronGeometry: { ctor: THREE.DodecahedronGeometry, params: [size('radius', 1), num('detail', 0, 0, 16)] },
  TetrahedronGeometry: { ctor: THREE.TetrahedronGeometry, params: [size('radius', 1), num('detail', 0, 0, 16)] },
};

const MATERIAL_PROP_RULES = {
  color: { type: 'color' },
  emissive: { type: 'color' },
  specular: { type: 'color' },
  sheenColor: { type: 'color' },
  specularColor: { type: 'color' },
  emissiveIntensity: { type: 'number' },
  opacity: { type: 'number' },
  transparent: { type: 'boolean' },
  side: { type: 'side' },
  wireframe: { type: 'boolean' },
  flatShading: { type: 'boolean' },
  fog: { type: 'boolean' },
  roughness: { type: 'number' },
  metalness: { type: 'number' },
  shininess: { type: 'number' },
  clearcoat: { type: 'number' },
  clearcoatRoughness: { type: 'number' },
  ior: { type: 'number' },
  sheen: { type: 'number' },
  sheenRoughness: { type: 'number' },
  transmission: { type: 'number' },
  thickness: { type: 'number' },
  specularIntensity: { type: 'number' },
  iridescence: { type: 'number' },
  iridescenceIOR: { type: 'number' },
};

const BASE_PROPS = ['color', 'opacity', 'transparent', 'side', 'wireframe', 'fog'];
const LIT_PROPS = ['emissive', 'emissiveIntensity', 'flatShading'];

const MATERIAL_SPECS = {
  MeshBasicMaterial: { ctor: THREE.MeshBasicMaterial, props: [...BASE_PROPS] },
  MeshLambertMaterial: { ctor: THREE.MeshLambertMaterial, props: [...BASE_PROPS, ...LIT_PROPS] },
  MeshPhongMaterial: {
    ctor: THREE.MeshPhongMaterial,
    props: [...BASE_PROPS, ...LIT_PROPS, 'specular', 'shininess'],
  },
  MeshStandardMaterial: {
    ctor: THREE.MeshStandardMaterial,
    props: [...BASE_PROPS, ...LIT_PROPS, 'roughness', 'metalness'],
  },
  MeshPhysicalMaterial: {
    ctor: THREE.MeshPhysicalMaterial,
    props: [
      ...BASE_PROPS, ...LIT_PROPS, 'roughness', 'metalness',
      'clearcoat', 'clearcoatRoughness', 'ior', 'sheen', 'sheenColor', 'sheenRoughness',
      'transmission', 'thickness', 'specularIntensity', 'specularColor',
      'iridescence', 'iridescenceIOR',
    ],
  },
  MeshToonMaterial: {
    ctor: THREE.MeshToonMaterial,
    props: [...BASE_PROPS, 'emissive', 'emissiveIntensity'],
  },
};

const TEXTURE_KEYS = [
  'map', 'lightMap', 'aoMap', 'emissiveMap', 'bumpMap', 'normalMap', 'displacementMap',
  'roughnessMap', 'metalnessMap', 'alphaMap', 'envMap', 'specularMap', 'gradientMap',
  'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap', 'iridescenceMap',
  'iridescenceThicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap',
  'thicknessMap', 'specularIntensityMap', 'specularColorMap', 'anisotropyMap', 'matcap',
];

const ROTATION_ORDERS = ['XYZ', 'YZX', 'ZXY', 'XZY', 'YXZ', 'ZYX'];
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function describeValue(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  const type = typeof value;
  if (type === 'undefined') return 'undefined';
  if (type === 'object') {
    const name = value.constructor && value.constructor.name;
    return name && name !== 'Object' ? `a ${name} instance` : 'an object';
  }
  return `a ${type}`;
}

function isValidId(value) {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > LIMITS.maxIdLength) return false;
  if (value.trim().length === 0) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\u0000-\u001f\u007f]/.test(value);
}

function isFiniteTriple(value) {
  if (Array.isArray(value)) {
    return value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMITS.maxCoordinate);
  }
  if (isPlainObject(value)) {
    return ['x', 'y', 'z'].every((axis) => typeof value[axis] === 'number' && Number.isFinite(value[axis]) && Math.abs(value[axis]) <= LIMITS.maxCoordinate);
  }
  return false;
}

function tripleToArray(value) {
  return Array.isArray(value) ? [value[0], value[1], value[2]] : [value.x, value.y, value.z];
}

/**
 * Deep-clones a value that is guaranteed to be representable in JSON. Returns
 * `{ ok: true, value }` for JSON-safe data and `{ ok: false, reason }` for
 * anything else (functions, cycles, class instances, non-finite numbers, ...).
 */
function toJsonSafe(value, path, seen) {
  if (value === null) return { ok: true, value: null };
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return { ok: true, value };
  if (type === 'number') {
    return Number.isFinite(value) ? { ok: true, value } : { ok: false, reason: `${path} is not a finite number` };
  }
  if (type !== 'object') {
    return { ok: false, reason: `${path} is ${describeValue(value)}, which JSON cannot store` };
  }
  if (seen.has(value)) return { ok: false, reason: `${path} is part of a circular reference` };
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getOwnPropertySymbols(value).length > 0) {
        return { ok: false, reason: `${path} has symbol keys, which JSON cannot store` };
      }
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const entry = toJsonSafe(value[i], `${path}[${i}]`, seen);
        if (!entry.ok) return entry;
        out.push(entry.value);
      }
      return { ok: true, value: out };
    }
    if (!isPlainObject(value)) {
      return { ok: false, reason: `${path} is ${describeValue(value)}, which JSON cannot store` };
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      return { ok: false, reason: `${path} has symbol keys, which JSON cannot store` };
    }
    const out = {};
    for (const key of Object.keys(value)) {
      let raw;
      try {
        raw = value[key];
      } catch (error) {
        return { ok: false, reason: `${path}.${key} could not be read (${error.message})` };
      }
      const entry = toJsonSafe(raw, `${path}.${key}`, seen);
      if (!entry.ok) return entry;
      out[key] = entry.value;
    }
    return { ok: true, value: out };
  } finally {
    seen.delete(value);
  }
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function checkParameterValue(spec, value) {
  if (spec.type === 'boolean') {
    return typeof value === 'boolean' ? null : 'must be a boolean';
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a finite number';
  if (value < spec.min || value > spec.max) return `must be between ${spec.min} and ${spec.max}`;
  return null;
}

function checkMaterialValue(key, value) {
  const rule = MATERIAL_PROP_RULES[key];
  if (!rule) return 'is not a supported material property';
  if (rule.type === 'color') {
    return typeof value === 'string' && COLOR_PATTERN.test(value) ? null : 'must be a #rrggbb color string';
  }
  if (rule.type === 'boolean') return typeof value === 'boolean' ? null : 'must be a boolean';
  if (rule.type === 'side') {
    return Number.isInteger(value) && value >= 0 && value <= 2 ? null : 'must be 0, 1 or 2';
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a finite number';
  return Math.abs(value) <= LIMITS.maxParameter ? null : `must be within ±${LIMITS.maxParameter}`;
}

/* ------------------------------------------------------------------ *
 * Geometry + material construction
 * ------------------------------------------------------------------ */

function createGeometry(type, parameters) {
  const spec = GEOMETRY_SPECS[type];
  return new spec.ctor(...spec.params.map((param) => parameters[param.key]));
}

function createMaterial(node) {
  const spec = MATERIAL_SPECS[node.type];
  const material = new spec.ctor();
  if (typeof node.name === 'string' && node.name) material.name = node.name;
  for (const [key, value] of Object.entries(node.properties)) {
    if (MATERIAL_PROP_RULES[key].type === 'color') material[key].set(value);
    else material[key] = value;
  }
  material.needsUpdate = true;
  return material;
}

function attributesMatch(a, b) {
  const keysA = Object.keys(a.attributes).sort();
  const keysB = Object.keys(b.attributes).sort();
  if (keysA.length !== keysB.length || keysA.some((key, i) => key !== keysB[i])) return false;
  for (const key of keysA) {
    const attrA = a.attributes[key];
    const attrB = b.attributes[key];
    if (!attrA || !attrB || attrA.count !== attrB.count || attrA.itemSize !== attrB.itemSize) return false;
    const arrayA = attrA.array;
    const arrayB = attrB.array;
    if (!arrayA || !arrayB || arrayA.length !== arrayB.length) return false;
    for (let i = 0; i < arrayA.length; i += 1) {
      if (Math.abs(arrayA[i] - arrayB[i]) > 1e-4) return false;
    }
  }
  const indexA = a.index;
  const indexB = b.index;
  if (Boolean(indexA) !== Boolean(indexB)) return false;
  if (indexA && indexB) {
    if (indexA.count !== indexB.count || indexA.array.length !== indexB.array.length) return false;
    for (let i = 0; i < indexA.array.length; i += 1) {
      if (indexA.array[i] !== indexB.array[i]) return false;
    }
  }
  return (a.groups?.length ?? 0) === (b.groups?.length ?? 0);
}

/**
 * Confirms that a geometry is still exactly what its parameters describe, so a
 * hand-edited buffer is reported as unsupported instead of being silently
 * replaced by a pristine primitive on restore.
 */
function geometryMatchesParameters(geometry, type, parameters) {
  let reference = null;
  try {
    reference = createGeometry(type, parameters);
    return attributesMatch(geometry, reference);
  } catch {
    return false;
  } finally {
    if (reference && typeof reference.dispose === 'function') reference.dispose();
  }
}

/* ------------------------------------------------------------------ *
 * Serialization (scene graph -> JSON snapshot)
 * ------------------------------------------------------------------ */

export function classifyObject(object) {
  if (!object || object.isObject3D !== true) {
    return { kind: null, reason: 'not a THREE.Object3D' };
  }
  if (object.isSkinnedMesh) return { kind: null, reason: 'SkinnedMesh is not supported' };
  if (object.isInstancedMesh) return { kind: null, reason: 'InstancedMesh is not supported' };
  if (object.isMesh) return { kind: 'mesh' };
  if (object.isGroup) return { kind: 'group' };
  if (object.type === 'Object3D' && object.constructor === THREE.Object3D) return { kind: 'object' };
  return { kind: null, reason: `${object.type || 'Object'} is not supported` };
}

function readId(object) {
  const fromUserData = object.userData && object.userData.id;
  if (isValidId(fromUserData)) return fromUserData;
  return isValidId(object.uuid) ? object.uuid : null;
}

function readName(object) {
  const fromUserData = object.userData && object.userData.name;
  if (typeof fromUserData === 'string' && fromUserData.trim()) return fromUserData.slice(0, LIMITS.maxNameLength);
  if (typeof object.name === 'string' && object.name.trim()) return object.name.slice(0, LIMITS.maxNameLength);
  return '';
}

function serializeGeometry(mesh, path, problems) {
  const geometry = mesh.geometry;
  if (!geometry || geometry.isBufferGeometry !== true) {
    problems.push({ path, name: readName(mesh), type: 'Mesh', reason: 'mesh has no BufferGeometry' });
    return null;
  }
  const spec = GEOMETRY_SPECS[geometry.type];
  if (!spec) {
    problems.push({
      path,
      name: readName(mesh),
      type: 'Mesh',
      reason: `${geometry.type || 'custom geometry'} is not a supported primitive geometry`,
    });
    return null;
  }
  if (!(geometry instanceof spec.ctor)) {
    problems.push({ path, name: readName(mesh), type: 'Mesh', reason: `${geometry.type} is not a plain ${geometry.type} instance` });
    return null;
  }
  if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0) {
    problems.push({ path, name: readName(mesh), type: 'Mesh', reason: 'geometry uses morph targets' });
    return null;
  }
  const source = isPlainObject(geometry.parameters) ? geometry.parameters : {};
  const parameters = {};
  for (const param of spec.params) {
    const raw = source[param.key];
    const value = raw === undefined ? param.fallback : raw;
    const problem = checkParameterValue(param, value);
    if (problem) {
      problems.push({
        path,
        name: readName(mesh),
        type: 'Mesh',
        reason: `geometry parameter "${param.key}" ${problem}`,
      });
      return null;
    }
    parameters[param.key] = value;
  }
  if (!geometryMatchesParameters(geometry, geometry.type, parameters)) {
    problems.push({
      path,
      name: readName(mesh),
      type: 'Mesh',
      reason: 'geometry was modified after creation, so its parameters no longer describe it',
    });
    return null;
  }
  return { type: geometry.type, parameters };
}

function serializeMaterial(material, path, problems, name) {
  if (!material || material.isMaterial !== true) {
    problems.push({ path, name, type: 'Mesh', reason: 'mesh has no material' });
    return null;
  }
  const spec = MATERIAL_SPECS[material.type];
  if (!spec) {
    problems.push({ path, name, type: 'Mesh', reason: `${material.type || 'custom material'} is not a supported material` });
    return null;
  }
  if (!(material instanceof spec.ctor)) {
    problems.push({ path, name, type: 'Mesh', reason: `${material.type} is not a plain ${material.type} instance` });
    return null;
  }
  const texturedKey = TEXTURE_KEYS.find((key) => material[key] != null);
  if (texturedKey) {
    problems.push({ path, name, type: 'Mesh', reason: `material uses the "${texturedKey}" texture, which cannot be stored offline` });
    return null;
  }
  if (material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    problems.push({ path, name, type: 'Mesh', reason: 'material has a custom shader hook' });
    return null;
  }
  const properties = {};
  for (const key of spec.props) {
    const value = material[key];
    if (value === undefined) continue;
    if (MATERIAL_PROP_RULES[key].type === 'color') {
      if (!value || value.isColor !== true) {
        problems.push({ path, name, type: 'Mesh', reason: `material property "${key}" is not a color` });
        return null;
      }
      properties[key] = `#${value.getHexString()}`;
      continue;
    }
    const problem = checkMaterialValue(key, value);
    if (problem) {
      problems.push({ path, name, type: 'Mesh', reason: `material property "${key}" ${problem}` });
      return null;
    }
    properties[key] = value;
  }
  return {
    type: material.type,
    name: typeof material.name === 'string' ? material.name : '',
    color: properties.color || '#ffffff',
    properties,
  };
}

function serializeNode(object, path, context, depth) {
  const { kind, reason } = classifyObject(object);
  if (!kind) {
    context.problems.push({ path, name: readName(object) || path, type: object && object.type ? object.type : 'Object', reason });
    return null;
  }
  if (context.ancestors.has(object)) {
    context.problems.push({ path, name: readName(object), type: object.type, reason: 'object is part of a cyclic hierarchy' });
    return null;
  }
  if (depth > LIMITS.maxDepth) {
    context.problems.push({ path, name: readName(object), type: object.type, reason: `hierarchy is deeper than ${LIMITS.maxDepth} levels` });
    return null;
  }
  context.nodeCount += 1;
  if (context.nodeCount > LIMITS.maxNodes) {
    context.problems.push({ path, name: readName(object), type: object.type, reason: `world has more than ${LIMITS.maxNodes} objects` });
    return null;
  }
  const id = readId(object);
  if (!id) {
    context.problems.push({ path, name: readName(object), type: object.type, reason: 'object has no usable id' });
    return null;
  }
  if (context.ids.has(id)) {
    context.problems.push({ path, name: readName(object), type: object.type, reason: `duplicate object id "${id}"` });
    return null;
  }
  context.ids.add(id);

  const name = readName(object);
  const userData = toJsonSafe(object.userData === undefined ? {} : object.userData, `${path}.userData`, new Set());
  if (!userData.ok) {
    context.problems.push({ path, name, type: object.type, reason: `userData is not JSON-safe (${userData.reason})` });
    return null;
  }
  if (!isPlainObject(userData.value)) {
    context.problems.push({ path, name, type: object.type, reason: 'userData must be a plain object' });
    return null;
  }

  const { position, rotation, scale } = object;
  const transformValues = [position.x, position.y, position.z, rotation.x, rotation.y, rotation.z, scale.x, scale.y, scale.z];
  if (!transformValues.every((value) => Number.isFinite(value) && Math.abs(value) <= LIMITS.maxCoordinate)) {
    context.problems.push({
      path,
      name,
      type: object.type,
      reason: `transform must stay within ±${LIMITS.maxCoordinate}`,
    });
    return null;
  }

  const node = {
    id,
    type: kind,
    name,
    position: [position.x, position.y, position.z],
    rotation: [rotation.x, rotation.y, rotation.z],
    scale: [scale.x, scale.y, scale.z],
    transform: {
      position: [position.x, position.y, position.z],
      rotation: [rotation.x, rotation.y, rotation.z],
      scale: [scale.x, scale.y, scale.z],
      rotationOrder: rotation.order,
    },
    visible: object.visible !== false,
    castShadow: object.castShadow === true,
    receiveShadow: object.receiveShadow === true,
    userData: userData.value,
  };

  if (kind === 'mesh') {
    const geometry = serializeGeometry(object, path, context.problems);
    if (!geometry) return null;
    node.geometry = geometry;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.length === 0 || materials.length > LIMITS.maxMaterialsPerMesh) {
      context.problems.push({
        path,
        name,
        type: 'Mesh',
        reason: `mesh must use between 1 and ${LIMITS.maxMaterialsPerMesh} materials`,
      });
      return null;
    }
    const serialized = materials.map((material, index) =>
      serializeMaterial(material, `${path}.material[${index}]`, context.problems, name));
    if (serialized.some((entry) => !entry)) return null;
    node.material = Array.isArray(object.material) ? serialized : serialized[0];
  }

  if (object.children.length > 0) {
    context.ancestors.add(object);
    const children = [];
    object.children.forEach((child, index) => {
      const serialized = serializeNode(child, `${path}.children[${index}]`, context, depth + 1);
      if (serialized) children.push(serialized);
    });
    context.ancestors.delete(object);
    node.children = children;
  }
  return node;
}

/**
 * Serializes world roots into a snapshot. When any object cannot be described
 * exactly, the whole save is refused: `ok` is false, `snapshot` is null and
 * `problems` lists every offender so the caller can report them.
 */
export function serializeWorld(roots, options = {}) {
  const context = { problems: [], ids: new Set(), ancestors: new Set(), nodeCount: 0 };
  const objects = [];
  roots.forEach((root, index) => {
    const node = serializeNode(root, `objects[${index}]`, context, 0);
    if (node) objects.push(node);
  });
  if (context.problems.length > 0) {
    return { ok: false, snapshot: null, problems: context.problems, nodeCount: context.nodeCount };
  }
  const snapshot = {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    generator: 'vibe-draw',
    savedAt: options.now || new Date().toISOString(),
    objectCount: objects.length,
    nodeCount: context.nodeCount,
    objects,
  };
  return { ok: true, snapshot, problems: [], nodeCount: context.nodeCount };
}

/* ------------------------------------------------------------------ *
 * Validation (untrusted JSON -> normalized snapshot)
 * ------------------------------------------------------------------ */

function validateTransform(node, path, errors) {
  const result = { position: null, rotation: null, scale: null, rotationOrder: 'XYZ' };
  const nested = node.transform;
  if (nested !== undefined && nested !== null && !isPlainObject(nested)) {
    errors.push(`${path}.transform must be an object`);
    return null;
  }
  for (const key of ['position', 'rotation', 'scale']) {
    const flat = node[key];
    const fromNested = nested && nested[key] !== undefined ? nested[key] : undefined;
    if (flat === undefined && fromNested === undefined) {
      errors.push(`${path}.${key} is missing`);
      return null;
    }
    if (flat !== undefined && !isFiniteTriple(flat)) {
      errors.push(`${path}.${key} must be three finite numbers`);
      return null;
    }
    if (fromNested !== undefined && !isFiniteTriple(fromNested)) {
      errors.push(`${path}.transform.${key} must be three finite numbers`);
      return null;
    }
    const flatArray = flat === undefined ? null : tripleToArray(flat);
    const nestedArray = fromNested === undefined ? null : tripleToArray(fromNested);
    if (flatArray && nestedArray && flatArray.some((value, i) => Math.abs(value - nestedArray[i]) > 1e-9)) {
      errors.push(`${path}.${key} does not match ${path}.transform.${key}`);
      return null;
    }
    result[key] = flatArray || nestedArray;
  }
  const order = nested && nested.rotationOrder !== undefined ? nested.rotationOrder : node.rotationOrder;
  if (order !== undefined) {
    if (typeof order !== 'string' || !ROTATION_ORDERS.includes(order)) {
      errors.push(`${path}.transform.rotationOrder must be one of ${ROTATION_ORDERS.join(', ')}`);
      return null;
    }
    result.rotationOrder = order;
  }
  return result;
}

function validateGeometryNode(node, path, errors) {
  if (!isPlainObject(node)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  const spec = GEOMETRY_SPECS[node.type];
  if (!spec) {
    errors.push(`${path}.type "${String(node.type)}" is not a supported primitive geometry`);
    return null;
  }
  if (!isPlainObject(node.parameters)) {
    errors.push(`${path}.parameters must be an object`);
    return null;
  }
  const known = new Set(spec.params.map((param) => param.key));
  const unknown = Object.keys(node.parameters).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    errors.push(`${path}.parameters has unsupported keys: ${unknown.join(', ')}`);
    return null;
  }
  const parameters = {};
  for (const param of spec.params) {
    const value = node.parameters[param.key];
    if (value === undefined) {
      errors.push(`${path}.parameters.${param.key} is missing`);
      return null;
    }
    const problem = checkParameterValue(param, value);
    if (problem) {
      errors.push(`${path}.parameters.${param.key} ${problem}`);
      return null;
    }
    parameters[param.key] = value;
  }
  return { type: node.type, parameters };
}

function validateMaterialNode(node, path, errors) {
  if (!isPlainObject(node)) {
    errors.push(`${path} must be an object`);
    return null;
  }
  const spec = MATERIAL_SPECS[node.type];
  if (!spec) {
    errors.push(`${path}.type "${String(node.type)}" is not a supported material`);
    return null;
  }
  if (node.name !== undefined && typeof node.name !== 'string') {
    errors.push(`${path}.name must be a string`);
    return null;
  }
  if (!isPlainObject(node.properties)) {
    errors.push(`${path}.properties must be an object`);
    return null;
  }
  const properties = {};
  for (const [key, value] of Object.entries(node.properties)) {
    if (!spec.props.includes(key)) {
      errors.push(`${path}.properties.${key} is not supported by ${node.type}`);
      return null;
    }
    const problem = checkMaterialValue(key, value);
    if (problem) {
      errors.push(`${path}.properties.${key} ${problem}`);
      return null;
    }
    properties[key] = value;
  }
  if (node.color !== undefined) {
    const problem = checkMaterialValue('color', node.color);
    if (problem) {
      errors.push(`${path}.color ${problem}`);
      return null;
    }
    if (properties.color !== undefined && properties.color.toLowerCase() !== node.color.toLowerCase()) {
      errors.push(`${path}.color does not match ${path}.properties.color`);
      return null;
    }
    if (properties.color === undefined) properties.color = node.color;
  }
  return { type: node.type, name: typeof node.name === 'string' ? node.name : '', properties };
}

function validateNode(node, path, context, depth) {
  if (!isPlainObject(node)) {
    context.errors.push(`${path} must be an object`);
    return null;
  }
  if (depth > LIMITS.maxDepth) {
    context.errors.push(`${path} is deeper than ${LIMITS.maxDepth} levels`);
    return null;
  }
  context.nodeCount += 1;
  if (context.nodeCount > LIMITS.maxNodes) {
    context.errors.push(`snapshot has more than ${LIMITS.maxNodes} objects`);
    return null;
  }
  if (!isValidId(node.id)) {
    context.errors.push(`${path}.id must be a non-empty string`);
    return null;
  }
  if (context.ids.has(node.id)) {
    context.errors.push(`${path}.id "${node.id}" is duplicated`);
    return null;
  }
  context.ids.add(node.id);
  if (node.type !== 'mesh' && node.type !== 'group' && node.type !== 'object') {
    context.errors.push(`${path}.type "${String(node.type)}" must be "mesh", "group" or "object"`);
    return null;
  }
  if (node.name !== undefined && typeof node.name !== 'string') {
    context.errors.push(`${path}.name must be a string`);
    return null;
  }
  const transform = validateTransform(node, path, context.errors);
  if (!transform) return null;

  let userData = {};
  if (node.userData !== undefined) {
    if (!isPlainObject(node.userData)) {
      context.errors.push(`${path}.userData must be a plain object`);
      return null;
    }
    const safe = toJsonSafe(node.userData, `${path}.userData`, new Set());
    if (!safe.ok) {
      context.errors.push(`${path}.userData is not JSON-safe (${safe.reason})`);
      return null;
    }
    if (safe.value.id !== undefined && safe.value.id !== node.id) {
      context.errors.push(`${path}.userData.id does not match ${path}.id`);
      return null;
    }
    userData = safe.value;
  }

  for (const key of ['visible', 'castShadow', 'receiveShadow']) {
    if (node[key] !== undefined && typeof node[key] !== 'boolean') {
      context.errors.push(`${path}.${key} must be a boolean`);
      return null;
    }
  }

  const normalized = {
    id: node.id,
    type: node.type,
    name: typeof node.name === 'string' ? node.name.slice(0, LIMITS.maxNameLength) : '',
    position: transform.position,
    rotation: transform.rotation,
    scale: transform.scale,
    rotationOrder: transform.rotationOrder,
    visible: node.visible !== false,
    castShadow: node.castShadow === true,
    receiveShadow: node.receiveShadow === true,
    userData,
    children: [],
  };

  if (node.type === 'mesh') {
    if (node.geometry === undefined) {
      context.errors.push(`${path}.geometry is required for meshes`);
      return null;
    }
    if (node.material === undefined) {
      context.errors.push(`${path}.material is required for meshes`);
      return null;
    }
    const geometry = validateGeometryNode(node.geometry, `${path}.geometry`, context.errors);
    if (!geometry) return null;
    let material;
    if (Array.isArray(node.material)) {
      if (node.material.length === 0 || node.material.length > LIMITS.maxMaterialsPerMesh) {
        context.errors.push(`${path}.material must list between 1 and ${LIMITS.maxMaterialsPerMesh} materials`);
        return null;
      }
      material = [];
      for (let i = 0; i < node.material.length; i += 1) {
        const entry = validateMaterialNode(node.material[i], `${path}.material[${i}]`, context.errors);
        if (!entry) return null;
        material.push(entry);
      }
    } else {
      material = validateMaterialNode(node.material, `${path}.material`, context.errors);
      if (!material) return null;
    }
    normalized.geometry = geometry;
    normalized.material = material;
  } else if (node.geometry != null || node.material != null) {
    context.errors.push(`${path} is a ${node.type} and must not carry geometry or material data`);
    return null;
  }

  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      context.errors.push(`${path}.children must be an array`);
      return null;
    }
    for (let i = 0; i < node.children.length; i += 1) {
      const child = validateNode(node.children[i], `${path}.children[${i}]`, context, depth + 1);
      if (!child) return null;
      normalized.children.push(child);
    }
  }
  return normalized;
}

/**
 * Validates an untrusted snapshot document. Nothing is constructed here, so a
 * rejected snapshot can never leave half-built objects behind.
 */
export function validateSnapshot(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { ok: false, errors: ['Snapshot must be a JSON object.'], snapshot: null };
  }
  if (data.format !== SNAPSHOT_FORMAT) {
    errors.push(`Unexpected snapshot format "${String(data.format)}" (expected "${SNAPSHOT_FORMAT}").`);
  }
  if (data.version !== SNAPSHOT_VERSION) {
    errors.push(`Unsupported snapshot version "${String(data.version)}" (expected ${SNAPSHOT_VERSION}).`);
  }
  if (!Array.isArray(data.objects)) {
    errors.push('Snapshot is missing an "objects" array.');
  }
  if (data.savedAt !== undefined && data.savedAt !== null && typeof data.savedAt !== 'string') {
    errors.push('"savedAt" must be a string.');
  }
  if (errors.length > 0) return { ok: false, errors, snapshot: null };

  const context = { errors, ids: new Set(), nodeCount: 0 };
  const objects = [];
  for (let i = 0; i < data.objects.length; i += 1) {
    const node = validateNode(data.objects[i], `objects[${i}]`, context, 0);
    if (!node) break;
    objects.push(node);
  }
  if (errors.length > 0) return { ok: false, errors, snapshot: null };
  return {
    ok: true,
    errors: [],
    snapshot: {
      format: SNAPSHOT_FORMAT,
      version: SNAPSHOT_VERSION,
      savedAt: typeof data.savedAt === 'string' ? data.savedAt : null,
      objectCount: objects.length,
      nodeCount: context.nodeCount,
      objects,
    },
  };
}

/* ------------------------------------------------------------------ *
 * Construction (normalized snapshot -> live THREE objects)
 * ------------------------------------------------------------------ */

function assignIdentity(object, id) {
  try {
    Object.defineProperty(object, 'uuid', { value: id, configurable: true, writable: false, enumerable: true });
  } catch {
    /* the generated uuid stays in place; userData.id keeps the stored identity */
  }
}

function buildNode(node) {
  let object;
  if (node.type === 'mesh') {
    const geometry = createGeometry(node.geometry.type, node.geometry.parameters);
    const material = Array.isArray(node.material)
      ? node.material.map((entry) => createMaterial(entry))
      : createMaterial(node.material);
    object = new THREE.Mesh(geometry, material);
  } else if (node.type === 'group') {
    object = new THREE.Group();
  } else {
    object = new THREE.Object3D();
  }

  object.userData = cloneJson(node.userData);
  if (node.name) {
    object.name = node.name;
    object.userData.name = node.name;
  }
  object.position.set(node.position[0], node.position[1], node.position[2]);
  object.rotation.set(node.rotation[0], node.rotation[1], node.rotation[2], node.rotationOrder);
  object.scale.set(node.scale[0], node.scale[1], node.scale[2]);
  object.visible = node.visible;
  object.castShadow = node.castShadow;
  object.receiveShadow = node.receiveShadow;
  assignIdentity(object, node.id);

  for (const child of node.children) object.add(buildNode(child));
  return object;
}

export function disposeObjectTree(object) {
  object.traverse((entry) => {
    if (entry.geometry && typeof entry.geometry.dispose === 'function') entry.geometry.dispose();
    const materials = Array.isArray(entry.material) ? entry.material : entry.material ? [entry.material] : [];
    for (const material of materials) {
      if (material && typeof material.dispose === 'function') material.dispose();
    }
  });
}

/**
 * Builds every object described by a validated snapshot before the caller
 * touches the scene, so a failure cannot partially mutate the world.
 */
export function buildWorldObjects(snapshot) {
  const objects = [];
  try {
    for (const node of snapshot.objects) {
      const object = buildNode(node);
      object.userData.isUserCreated = true;
      objects.push(object);
    }
    return { ok: true, objects, errors: [] };
  } catch (error) {
    for (const object of objects) disposeObjectTree(object);
    return { ok: false, objects: [], errors: [`Saved world could not be rebuilt (${error.message}).`] };
  }
}

/* ------------------------------------------------------------------ *
 * localStorage access
 * ------------------------------------------------------------------ */

export function getStorage() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = '__vibe_draw_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

export function readSnapshotText() {
  const storage = getStorage();
  if (!storage) return { ok: false, reason: 'storage-unavailable', text: null };
  try {
    return { ok: true, text: storage.getItem(STORAGE_KEY) };
  } catch (error) {
    return { ok: false, reason: 'storage-unavailable', text: null, error };
  }
}

export function writeSnapshotText(text) {
  const storage = getStorage();
  if (!storage) return { ok: false, reason: 'storage-unavailable' };
  try {
    storage.setItem(STORAGE_KEY, text);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: 'write-failed', error };
  }
}

export function clearSnapshotText() {
  const storage = getStorage();
  if (!storage) return { ok: false, reason: 'storage-unavailable' };
  try {
    storage.removeItem(STORAGE_KEY);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: 'storage-unavailable', error };
  }
}

/* ------------------------------------------------------------------ *
 * High level operations
 * ------------------------------------------------------------------ */

/**
 * Serializes and stores the world. When the world contains anything that
 * cannot be described exactly, nothing is written and the previously stored
 * snapshot stays untouched.
 */
export function saveWorld(roots) {
  const serialized = serializeWorld(roots);
  if (!serialized.ok) {
    return { ok: false, reason: 'unsupported', problems: serialized.problems, snapshot: null };
  }
  let text;
  try {
    text = JSON.stringify(serialized.snapshot);
  } catch (error) {
    return {
      ok: false,
      reason: 'serialize-failed',
      problems: [{ path: 'snapshot', name: 'world', type: 'World', reason: error.message }],
      snapshot: null,
    };
  }
  const written = writeSnapshotText(text);
  if (!written.ok) {
    return { ok: false, reason: written.reason, problems: [], snapshot: serialized.snapshot, error: written.error };
  }
  return { ok: true, reason: null, problems: [], snapshot: serialized.snapshot, text, bytes: text.length };
}

/**
 * Reads, validates and rebuilds the stored world. The caller only receives
 * objects when every step succeeded.
 */
export function loadWorld() {
  const read = readSnapshotText();
  if (!read.ok) return { ok: false, reason: 'storage-unavailable', errors: [], objects: [], snapshot: null };
  if (read.text === null || read.text === undefined) {
    return { ok: false, reason: 'missing', errors: [], objects: [], snapshot: null };
  }
  let data;
  try {
    data = JSON.parse(read.text);
  } catch (error) {
    return {
      ok: false,
      reason: 'corrupt',
      errors: [`stored world is not valid JSON (${error.message})`],
      objects: [],
      snapshot: null,
    };
  }
  const validated = validateSnapshot(data);
  if (!validated.ok) {
    return { ok: false, reason: 'corrupt', errors: validated.errors, objects: [], snapshot: null };
  }
  const built = buildWorldObjects(validated.snapshot);
  if (!built.ok) {
    return { ok: false, reason: 'corrupt', errors: built.errors, objects: [], snapshot: null };
  }
  return {
    ok: true,
    reason: null,
    errors: [],
    objects: built.objects,
    snapshot: validated.snapshot,
    savedAt: validated.snapshot.savedAt,
  };
}

export function describeProblems(problems, limit = 3) {
  if (!problems || problems.length === 0) return '';
  const shown = problems.slice(0, limit).map((problem) => `"${problem.name || problem.path}" (${problem.reason})`);
  const remaining = problems.length - shown.length;
  return remaining > 0 ? `${shown.join(', ')} and ${remaining} more` : shown.join(', ');
}

export function describeErrors(errors, limit = LIMITS.maxReportedErrors) {
  if (!errors || errors.length === 0) return '';
  const shown = errors.slice(0, limit);
  const remaining = errors.length - shown.length;
  return remaining > 0 ? `${shown.join(' ')} (+${remaining} more problems)` : shown.join(' ');
}
