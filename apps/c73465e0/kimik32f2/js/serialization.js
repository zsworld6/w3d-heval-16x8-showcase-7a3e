import * as THREE from 'three';

export const SNAPSHOT_VERSION = 1;
export const STORAGE_KEY = 'vibe-draw-world';

export class SnapshotError extends Error {
  constructor(message, code = 'INVALID_SNAPSHOT', details = []) {
    super(message);
    this.name = 'SnapshotError';
    this.code = code;
    this.details = details;
  }
}

export class UnsupportedObjectError extends SnapshotError {
  constructor(message) {
    super(message, 'UNSUPPORTED_OBJECT');
    this.name = 'UnsupportedObjectError';
  }
}

const numField = (key, min = -1e6, max = 1e6) => ({ key, kind: 'number', min, max });
const boolField = (key) => ({ key, kind: 'boolean' });
const segField = (key) => numField(key, 0, 1024);
const sizeField = (key) => numField(key, 0, 1e5);
const detailField = () => numField('detail', 0, 5);

export const GEOMETRY_SPECS = {
  BoxGeometry: {
    ctor: THREE.BoxGeometry,
    fields: [sizeField('width'), sizeField('height'), sizeField('depth'), segField('widthSegments'), segField('heightSegments'), segField('depthSegments')],
  },
  SphereGeometry: {
    ctor: THREE.SphereGeometry,
    fields: [sizeField('radius'), segField('widthSegments'), segField('heightSegments'), numField('phiStart'), numField('phiLength'), numField('thetaStart'), numField('thetaLength')],
  },
  CylinderGeometry: {
    ctor: THREE.CylinderGeometry,
    fields: [sizeField('radiusTop'), sizeField('radiusBottom'), sizeField('height'), segField('radialSegments'), segField('heightSegments'), boolField('openEnded'), numField('thetaStart'), numField('thetaLength')],
  },
  ConeGeometry: {
    ctor: THREE.ConeGeometry,
    fields: [sizeField('radius'), sizeField('height'), segField('radialSegments'), segField('heightSegments'), boolField('openEnded'), numField('thetaStart'), numField('thetaLength')],
  },
  PlaneGeometry: {
    ctor: THREE.PlaneGeometry,
    fields: [sizeField('width'), sizeField('height'), segField('widthSegments'), segField('heightSegments')],
  },
  CircleGeometry: {
    ctor: THREE.CircleGeometry,
    fields: [sizeField('radius'), segField('segments'), numField('thetaStart'), numField('thetaLength')],
  },
  RingGeometry: {
    ctor: THREE.RingGeometry,
    fields: [sizeField('innerRadius'), sizeField('outerRadius'), segField('thetaSegments'), segField('phiSegments'), numField('thetaStart'), numField('thetaLength')],
  },
  TorusGeometry: {
    ctor: THREE.TorusGeometry,
    fields: [sizeField('radius'), sizeField('tube'), segField('radialSegments'), segField('tubularSegments'), numField('arc')],
  },
  TorusKnotGeometry: {
    ctor: THREE.TorusKnotGeometry,
    fields: [sizeField('radius'), sizeField('tube'), segField('tubularSegments'), segField('radialSegments'), numField('p'), numField('q')],
  },
  CapsuleGeometry: {
    ctor: THREE.CapsuleGeometry,
    fields: [sizeField('radius'), sizeField('length'), segField('capSegments'), segField('radialSegments')],
  },
  DodecahedronGeometry: {
    ctor: THREE.DodecahedronGeometry,
    fields: [sizeField('radius'), detailField()],
  },
  IcosahedronGeometry: {
    ctor: THREE.IcosahedronGeometry,
    fields: [sizeField('radius'), detailField()],
  },
  OctahedronGeometry: {
    ctor: THREE.OctahedronGeometry,
    fields: [sizeField('radius'), detailField()],
  },
  TetrahedronGeometry: {
    ctor: THREE.TetrahedronGeometry,
    fields: [sizeField('radius'), detailField()],
  },
};

export const SUPPORTED_MATERIALS = {
  MeshStandardMaterial: THREE.MeshStandardMaterial,
  MeshPhysicalMaterial: THREE.MeshPhysicalMaterial,
  MeshBasicMaterial: THREE.MeshBasicMaterial,
  MeshLambertMaterial: THREE.MeshLambertMaterial,
  MeshPhongMaterial: THREE.MeshPhongMaterial,
  MeshNormalMaterial: THREE.MeshNormalMaterial,
  MeshToonMaterial: THREE.MeshToonMaterial,
};

const MATERIAL_COLOR_PARAMS = ['color', 'emissive', 'specular', 'sheenColor', 'attenuationColor', 'specularColor'];
const MATERIAL_NUM_PARAMS = [
  'roughness', 'metalness', 'emissiveIntensity', 'shininess', 'reflectivity', 'refractionRatio',
  'opacity', 'alphaTest', 'clearcoat', 'clearcoatRoughness', 'ior', 'transmission', 'thickness',
  'sheen', 'sheenRoughness', 'specularIntensity', 'envMapIntensity', 'wireframeLinewidth',
];
const MATERIAL_BOOL_PARAMS = [
  'transparent', 'wireframe', 'flatShading', 'vertexColors', 'fog', 'depthTest', 'depthWrite',
  'toneMapped', 'dithering', 'alphaToCoverage',
];
const MATERIAL_ENUM_PARAMS = ['side', 'blending'];

const MATERIAL_PARAM_KIND = new Map();
for (const key of MATERIAL_COLOR_PARAMS) MATERIAL_PARAM_KIND.set(key, 'color');
for (const key of MATERIAL_NUM_PARAMS) MATERIAL_PARAM_KIND.set(key, 'number');
for (const key of MATERIAL_BOOL_PARAMS) MATERIAL_PARAM_KIND.set(key, 'boolean');
for (const key of MATERIAL_ENUM_PARAMS) MATERIAL_PARAM_KIND.set(key, 'enum');

const TEXTURE_SLOTS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap',
  'emissiveMap', 'envMap', 'lightMap', 'displacementMap', 'specularMap', 'clearcoatMap',
  'clearcoatRoughnessMap', 'sheenColorMap', 'gradientMap', 'transmissionMap', 'thicknessMap',
];

const ROTATION_ORDERS = new Set(['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']);
const MAX_DEPTH = 64;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function defineSafe(obj, key, value) {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

export function makeUserDataJsonSafe(value, seen = new WeakSet(), depth = 0) {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (t === 'undefined' || t === 'function' || t === 'symbol' || t === 'bigint') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (depth > 25 || seen.has(value) || value.isObject3D || value.isMaterial || value.isTexture) return undefined;

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = [];
      for (const item of value) {
        const safe = makeUserDataJsonSafe(item, seen, depth + 1);
        out.push(safe === undefined ? null : safe);
      }
      return out;
    }
    const out = {};
    for (const key of Object.keys(value)) {
      const safe = makeUserDataJsonSafe(value[key], seen, depth + 1);
      if (safe !== undefined) defineSafe(out, key, safe);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function parseColorValue(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 0xffffff) {
    return Math.floor(value);
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return parseInt(s.slice(1), 16);
    if (/^[0-9a-f]{6}$/i.test(s)) return parseInt(s, 16);
    if (/^#[0-9a-f]{3}$/i.test(s) || /^[0-9a-f]{3}$/i.test(s)) {
      const hex = s.replace('#', '');
      return parseInt(hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2], 16);
    }
  }
  return null;
}

function isValidFieldValue(value, field) {
  if (field.kind === 'boolean') return typeof value === 'boolean';
  return typeof value === 'number' && Number.isFinite(value) && value >= field.min && value <= field.max;
}

function describeNode(node) {
  const name = node.name || (typeof node.userData?.name === 'string' ? node.userData.name : '');
  const ctorName = node.constructor && node.constructor.name ? node.constructor.name : node.type;
  const typeLabel = node.type === ctorName ? ctorName : `${ctorName} (${node.type})`;
  return `${name ? `"${name}"` : 'unnamed'} [${typeLabel}]`;
}

function getNodeKind(obj) {
  if (
    obj.isMesh === true &&
    obj.type === 'Mesh' &&
    !obj.isInstancedMesh &&
    !obj.isSkinnedMesh &&
    !obj.isBatchedMesh
  ) {
    return 'mesh';
  }
  if (obj.isGroup === true && obj.type === 'Group') return 'group';
  if (obj.isObject3D === true && obj.type === 'Object3D') return 'object';
  return null;
}

function normalizeNodeKind(type) {
  if (type === 'mesh' || type === 'Mesh') return 'mesh';
  if (type === 'group' || type === 'Group') return 'group';
  if (type === 'object' || type === 'Object3D') return 'object';
  return null;
}

function serializeGeometry(geometry) {
  if (!geometry || geometry.isBufferGeometry !== true) {
    throw new UnsupportedObjectError('mesh has no valid buffer geometry');
  }
  const spec = GEOMETRY_SPECS[geometry.type];
  if (!spec) {
    throw new UnsupportedObjectError(`unsupported geometry type "${geometry.type || 'unknown'}" (only primitive geometries with parameters are supported)`);
  }
  const raw = geometry.parameters;
  if (!raw || typeof raw !== 'object') {
    throw new UnsupportedObjectError(`geometry "${geometry.type}" has no serializable parameters`);
  }
  const parameters = {};
  for (const field of spec.fields) {
    const value = raw[field.key];
    if (!isValidFieldValue(value, field)) {
      throw new UnsupportedObjectError(`geometry "${geometry.type}" parameter "${field.key}" is missing or not JSON-safe`);
    }
    defineSafe(parameters, field.key, value);
  }
  return { type: geometry.type, parameters };
}

function serializeMaterial(material) {
  if (!material || typeof material.type !== 'string') {
    throw new UnsupportedObjectError('mesh has no valid material');
  }
  if (!SUPPORTED_MATERIALS[material.type]) {
    throw new UnsupportedObjectError(`unsupported material type "${material.type}"`);
  }
  for (const slot of TEXTURE_SLOTS) {
    if (material[slot]) {
      throw new UnsupportedObjectError(`unsupported material texture "${slot}" on ${material.type}`);
    }
  }
  const parameters = {};
  for (const key of MATERIAL_COLOR_PARAMS) {
    if (material[key] && material[key].isColor) {
      defineSafe(parameters, key, material[key].getHex());
    }
  }
  for (const key of MATERIAL_NUM_PARAMS) {
    if (typeof material[key] === 'number') {
      if (!Number.isFinite(material[key])) {
        throw new UnsupportedObjectError(`material parameter "${key}" is not finite`);
      }
      defineSafe(parameters, key, material[key]);
    }
  }
  for (const key of MATERIAL_BOOL_PARAMS) {
    if (typeof material[key] === 'boolean') defineSafe(parameters, key, material[key]);
  }
  for (const key of MATERIAL_ENUM_PARAMS) {
    if (typeof material[key] === 'number' && Number.isFinite(material[key])) {
      defineSafe(parameters, key, material[key]);
    }
  }
  const out = {
    type: material.type,
    color: material.color && material.color.isColor ? material.color.getHexString() : 'ffffff',
    parameters,
  };
  if (typeof material.name === 'string' && material.name) out.name = material.name;
  return out;
}

function serializeNode(obj, path, depth) {
  if (depth > MAX_DEPTH) {
    throw new SnapshotError(`Object hierarchy exceeds maximum depth of ${MAX_DEPTH}`);
  }
  if (!obj || obj.isObject3D !== true) {
    throw new UnsupportedObjectError(`${path}: encountered a non-Object3D child`);
  }
  const kind = getNodeKind(obj);
  if (!kind) {
    throw new UnsupportedObjectError(`${path}: unsupported object ${describeNode(obj)} — only primitive Meshes, Groups, and Object3D hierarchies can be saved`);
  }

  const pos = [obj.position.x, obj.position.y, obj.position.z];
  const rot = [obj.rotation.x, obj.rotation.y, obj.rotation.z];
  const scl = [obj.scale.x, obj.scale.y, obj.scale.z];
  for (const [label, arr] of [['position', pos], ['rotation', rot], ['scale', scl]]) {
    if (arr.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
      throw new SnapshotError(`${path}: ${describeNode(obj)} has unsupported non-finite ${label} value`);
    }
  }

  const nodeUserData = makeUserDataJsonSafe(obj.userData || {}) || {};
  const node = {
    id: obj.uuid,
    type: kind,
    name: (typeof obj.name === 'string' && obj.name) ? obj.name : (typeof nodeUserData.name === 'string' ? nodeUserData.name : ''),
    position: pos,
    rotation: rot,
    rotationOrder: ROTATION_ORDERS.has(obj.rotation.order) ? obj.rotation.order : 'XYZ',
    scale: scl,
    visible: obj.visible !== false,
    castShadow: obj.castShadow === true,
    receiveShadow: obj.receiveShadow === true,
    userData: nodeUserData,
  };

  if (kind === 'mesh') {
    try {
      node.geometry = serializeGeometry(obj.geometry);
    } catch (err) {
      throw wrapNodeError(err, path, obj);
    }
    if (Array.isArray(obj.material)) {
      throw new UnsupportedObjectError(`${path}: unsupported object ${describeNode(obj)} — material arrays are not supported`);
    }
    try {
      node.material = serializeMaterial(obj.material);
    } catch (err) {
      throw wrapNodeError(err, path, obj);
    }
  }

  const children = [];
  for (let i = 0; i < obj.children.length; i++) {
    children.push(serializeNode(obj.children[i], `${path}.children[${i}]`, depth + 1));
  }
  node.children = children;
  return node;
}

function wrapNodeError(err, path, obj) {
  if (err instanceof SnapshotError) {
    const prefix = `${path}: ${describeNode(obj)} — `;
    return new (err.code === 'UNSUPPORTED_OBJECT' ? UnsupportedObjectError : SnapshotError)(prefix + err.message);
  }
  return new SnapshotError(`${path}: failed to serialize ${describeNode(obj)}: ${err.message}`);
}

export function serializeObject3D(obj) {
  return serializeNode(obj, 'object', 0);
}

export function createSnapshot(roots) {
  if (!Array.isArray(roots)) {
    throw new SnapshotError('roots must be an array of Object3D');
  }
  const objects = roots.map((obj, index) => serializeNode(obj, `objects[${index}]`, 0));
  return {
    version: SNAPSHOT_VERSION,
    savedAt: new Date().toISOString(),
    objects,
  };
}

function validateGeometryData(geometry, path, errors) {
  if (!isPlainObject(geometry)) {
    errors.push(`${path}: missing or invalid geometry`);
    return;
  }
  const spec = typeof geometry.type === 'string' ? GEOMETRY_SPECS[geometry.type] : null;
  if (!spec) {
    errors.push(`${path}: unsupported geometry type "${String(geometry.type)}"`);
    return;
  }
  if (!isPlainObject(geometry.parameters)) {
    errors.push(`${path}: geometry "${geometry.type}" has invalid parameters`);
    return;
  }
  for (const field of spec.fields) {
    const value = geometry.parameters[field.key];
    if (!isValidFieldValue(value, field)) {
      errors.push(`${path}: invalid geometry parameter "${field.key}"`);
      return;
    }
  }
}

function validateMaterialData(material, path, errors) {
  if (!isPlainObject(material)) {
    errors.push(`${path}: missing or invalid material`);
    return;
  }
  if (typeof material.type !== 'string' || !SUPPORTED_MATERIALS[material.type]) {
    errors.push(`${path}: unsupported material type "${String(material.type)}"`);
    return;
  }
  if (material.name !== undefined && typeof material.name !== 'string') {
    errors.push(`${path}: invalid material name`);
  }
  if (material.color !== undefined && parseColorValue(material.color) === null) {
    errors.push(`${path}: invalid material color`);
  }
  if (material.parameters !== undefined) {
    if (!isPlainObject(material.parameters)) {
      errors.push(`${path}: material parameters must be a plain object`);
      return;
    }
    for (const [key, value] of Object.entries(material.parameters)) {
      const kind = MATERIAL_PARAM_KIND.get(key);
      if (!kind) {
        errors.push(`${path}: unsupported material parameter "${key}"`);
        return;
      }
      if (kind === 'boolean' && typeof value !== 'boolean') {
        errors.push(`${path}: material parameter "${key}" must be a boolean`);
        return;
      }
      if (kind === 'color') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 0xffffff) {
          errors.push(`${path}: invalid material color parameter "${key}"`);
          return;
        }
      } else if (kind !== 'boolean' && (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e6)) {
        errors.push(`${path}: material parameter "${key}" must be a finite number`);
        return;
      }
    }
  }
}

function validateNodeData(data, path, depth, errors, seenIds) {
  if (depth > MAX_DEPTH) {
    errors.push(`${path}: hierarchy exceeds maximum depth of ${MAX_DEPTH}`);
    return;
  }
  if (!isPlainObject(data)) {
    errors.push(`${path}: expected an object`);
    return;
  }
  if (typeof data.id !== 'string' || data.id.length === 0 || data.id.length > 200) {
    errors.push(`${path}: missing or invalid "id"`);
  } else if (seenIds.has(data.id)) {
    errors.push(`${path}: duplicate object id "${data.id}"`);
  } else {
    seenIds.add(data.id);
  }

  const kind = normalizeNodeKind(data.type);
  if (!kind) {
    errors.push(`${path}: unsupported object type "${String(data.type)}"`);
    return;
  }

  if (data.name !== undefined && typeof data.name !== 'string') {
    errors.push(`${path}: "name" must be a string`);
  }

  for (const [key] of [['position'], ['rotation'], ['scale']]) {
    if (data[key] !== undefined) {
      if (!Array.isArray(data[key]) || data[key].length !== 3 || data[key].some((v) => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e8)) {
        errors.push(`${path}: "${key}" must be an array of 3 finite numbers`);
      }
    }
  }

  if (data.rotationOrder !== undefined && !ROTATION_ORDERS.has(data.rotationOrder)) {
    errors.push(`${path}: invalid rotationOrder "${String(data.rotationOrder)}"`);
  }
  for (const key of ['visible', 'castShadow', 'receiveShadow']) {
    if (data[key] !== undefined && typeof data[key] !== 'boolean') {
      errors.push(`${path}: "${key}" must be a boolean`);
    }
  }
  if (data.userData !== undefined && !isPlainObject(data.userData)) {
    errors.push(`${path}: "userData" must be a plain JSON object`);
  }

  if (kind === 'mesh') {
    validateGeometryData(data.geometry, `${path}.geometry`, errors);
    validateMaterialData(data.material, `${path}.material`, errors);
  }

  if (data.children !== undefined) {
    if (!Array.isArray(data.children)) {
      errors.push(`${path}: "children" must be an array`);
      return;
    }
    if (data.children.length > 10000) {
      errors.push(`${path}: too many children`);
      return;
    }
    for (let i = 0; i < data.children.length; i++) {
      validateNodeData(data.children[i], `${path}.children[${i}]`, depth + 1, errors, seenIds);
    }
  }
}

export function validateSnapshot(snapshot) {
  const errors = [];
  if (!isPlainObject(snapshot)) {
    return { valid: false, errors: ['Snapshot must be a JSON object.'] };
  }
  if (snapshot.version !== undefined && snapshot.version !== SNAPSHOT_VERSION) {
    errors.push(`Unsupported snapshot version "${String(snapshot.version)}".`);
  }
  if (!Array.isArray(snapshot.objects)) {
    errors.push('Snapshot is missing an "objects" array.');
  } else {
    if (snapshot.objects.length > 10000) {
      errors.push('Snapshot contains too many top-level objects.');
    }
    const seenIds = new Set();
    for (let i = 0; i < snapshot.objects.length; i++) {
      validateNodeData(snapshot.objects[i], `objects[${i}]`, 0, errors, seenIds);
    }
  }
  return { valid: errors.length === 0, errors };
}

function buildGeometry(geometryData) {
  const spec = GEOMETRY_SPECS[geometryData.type];
  const args = spec.fields.map((field) => geometryData.parameters[field.key]);
  return new spec.ctor(...args);
}

function buildMaterial(materialData) {
  const Ctor = SUPPORTED_MATERIALS[materialData.type];
  const mat = new Ctor();
  const params = materialData.parameters || {};
  for (const [key, value] of Object.entries(params)) {
    const kind = MATERIAL_PARAM_KIND.get(key);
    if (kind === 'color') {
      if (mat[key] && mat[key].isColor) mat[key].setHex(value);
    } else if (key in mat) {
      mat[key] = value;
    }
  }
  if (params.color === undefined && materialData.color !== undefined) {
    const hex = parseColorValue(materialData.color);
    if (hex !== null && mat.color && mat.color.isColor) mat.color.setHex(hex);
  }
  if (typeof materialData.name === 'string') mat.name = materialData.name;
  mat.needsUpdate = true;
  return mat;
}

function buildNode(data) {
  let obj;
  if (data.type === 'mesh' || data.type === 'Mesh') {
    const geometry = buildGeometry(data.geometry);
    const material = buildMaterial(data.material);
    obj = new THREE.Mesh(geometry, material);
  } else if (data.type === 'group' || data.type === 'Group') {
    obj = new THREE.Group();
  } else {
    obj = new THREE.Object3D();
  }

  obj.uuid = data.id;
  obj.name = typeof data.name === 'string' ? data.name : '';
  if (Array.isArray(data.position)) obj.position.set(data.position[0], data.position[1], data.position[2]);
  const order = data.rotationOrder || 'XYZ';
  if (Array.isArray(data.rotation)) obj.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2], order);
  else obj.rotation.order = order;
  if (Array.isArray(data.scale)) obj.scale.set(data.scale[0], data.scale[1], data.scale[2]);
  obj.visible = data.visible !== undefined ? data.visible : true;
  obj.castShadow = data.castShadow === true;
  obj.receiveShadow = data.receiveShadow === true;
  obj.userData = JSON.parse(JSON.stringify(data.userData || {}));

  if (Array.isArray(data.children)) {
    for (const childData of data.children) {
      obj.add(buildNode(childData));
    }
  }
  return obj;
}

export function disposeObject3D(root) {
  const geometries = new Set();
  const materials = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
      else materials.add(obj.material);
    }
  });
  geometries.forEach((g) => {
    try { g.dispose(); } catch (_) { /* ignore */ }
  });
  materials.forEach((m) => {
    try { m.dispose(); } catch (_) { /* ignore */ }
  });
}

export function buildStagedObjects(snapshot) {
  const validation = validateSnapshot(snapshot);
  if (!validation.valid) {
    throw new SnapshotError(validation.errors[0] || 'Invalid snapshot', 'INVALID_SNAPSHOT', validation.errors);
  }
  const roots = [];
  try {
    for (const objData of snapshot.objects) {
      roots.push(buildNode(objData));
    }
  } catch (err) {
    roots.forEach(disposeObject3D);
    if (err instanceof SnapshotError) throw err;
    throw new SnapshotError(`Failed to construct objects from snapshot: ${err.message}`);
  }
  return roots;
}

export function countSnapshotObjects(roots) {
  let nodes = 0;
  let meshes = 0;
  for (const root of roots) {
    root.traverse((obj) => {
      nodes++;
      if (obj.isMesh) meshes++;
    });
  }
  return { roots: roots.length, nodes, meshes };
}
