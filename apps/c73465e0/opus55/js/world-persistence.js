import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw.world.v1';
export const SNAPSHOT_FORMAT = 'vibe-draw-world';
export const SNAPSHOT_VERSION = 1;

const MAX_NODES = 5000;
const MAX_DEPTH = 64;
const MAX_USERDATA_DEPTH = 32;
const MAX_STRING = 10000;
const EULER_ORDERS = ['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY'];

export class SnapshotError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export class UnsupportedObjectError extends Error {
  constructor(message, path) {
    super(`${path}: ${message}`);
    this.name = 'UnsupportedObjectError';
    this.path = path;
  }
}

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

const VALUE_CHECKS = {
  num: (v) => isFiniteNumber(v) && Math.abs(v) <= 1e6,
  size: (v) => isFiniteNumber(v) && v >= 0 && v <= 1e6,
  seg: (v) => isInt(v, 1, 512),
  detail: (v) => isInt(v, 0, 6),
  bool: (v) => typeof v === 'boolean',
  unit: (v) => isFiniteNumber(v) && v >= 0 && v <= 1,
  nonneg: (v) => isFiniteNumber(v) && v >= 0 && v <= 1e6,
  ior: (v) => isFiniteNumber(v) && v >= 1 && v <= 2.333,
  side: (v) => v === THREE.FrontSide || v === THREE.BackSide || v === THREE.DoubleSide,
  string: (v) => typeof v === 'string' && v.length <= 512,
  color: (v) => Array.isArray(v) && v.length === 3 && v.every((c) => isFiniteNumber(c) && c >= 0 && c <= 1e3),
};

const polyhedron = (ctor) => ({ ctor, params: [['radius', 'size'], ['detail', 'detail']] });

const GEOMETRIES = {
  BoxGeometry: {
    ctor: THREE.BoxGeometry,
    params: [['width', 'size'], ['height', 'size'], ['depth', 'size'], ['widthSegments', 'seg'], ['heightSegments', 'seg'], ['depthSegments', 'seg']],
  },
  SphereGeometry: {
    ctor: THREE.SphereGeometry,
    params: [['radius', 'size'], ['widthSegments', 'seg'], ['heightSegments', 'seg'], ['phiStart', 'num'], ['phiLength', 'num'], ['thetaStart', 'num'], ['thetaLength', 'num']],
  },
  CylinderGeometry: {
    ctor: THREE.CylinderGeometry,
    params: [['radiusTop', 'size'], ['radiusBottom', 'size'], ['height', 'size'], ['radialSegments', 'seg'], ['heightSegments', 'seg'], ['openEnded', 'bool'], ['thetaStart', 'num'], ['thetaLength', 'num']],
  },
  ConeGeometry: {
    ctor: THREE.ConeGeometry,
    params: [['radius', 'size'], ['height', 'size'], ['radialSegments', 'seg'], ['heightSegments', 'seg'], ['openEnded', 'bool'], ['thetaStart', 'num'], ['thetaLength', 'num']],
  },
  TorusGeometry: {
    ctor: THREE.TorusGeometry,
    params: [['radius', 'size'], ['tube', 'size'], ['radialSegments', 'seg'], ['tubularSegments', 'seg'], ['arc', 'num']],
  },
  TorusKnotGeometry: {
    ctor: THREE.TorusKnotGeometry,
    params: [['radius', 'size'], ['tube', 'size'], ['tubularSegments', 'seg'], ['radialSegments', 'seg'], ['p', 'num'], ['q', 'num']],
  },
  PlaneGeometry: {
    ctor: THREE.PlaneGeometry,
    params: [['width', 'size'], ['height', 'size'], ['widthSegments', 'seg'], ['heightSegments', 'seg']],
  },
  CircleGeometry: {
    ctor: THREE.CircleGeometry,
    params: [['radius', 'size'], ['segments', 'seg'], ['thetaStart', 'num'], ['thetaLength', 'num']],
  },
  RingGeometry: {
    ctor: THREE.RingGeometry,
    params: [['innerRadius', 'size'], ['outerRadius', 'size'], ['thetaSegments', 'seg'], ['phiSegments', 'seg'], ['thetaStart', 'num'], ['thetaLength', 'num']],
  },
  CapsuleGeometry: {
    ctor: THREE.CapsuleGeometry,
    params: [['radius', 'size'], ['length', 'size'], ['capSegments', 'seg'], ['radialSegments', 'seg']],
  },
  TetrahedronGeometry: polyhedron(THREE.TetrahedronGeometry),
  OctahedronGeometry: polyhedron(THREE.OctahedronGeometry),
  DodecahedronGeometry: polyhedron(THREE.DodecahedronGeometry),
  IcosahedronGeometry: polyhedron(THREE.IcosahedronGeometry),
};

const COMMON_MATERIAL_PROPS = {
  name: 'string',
  opacity: 'unit',
  transparent: 'bool',
  wireframe: 'bool',
  side: 'side',
  visible: 'bool',
  depthWrite: 'bool',
  depthTest: 'bool',
  alphaTest: 'unit',
};

const STANDARD_PROPS = {
  ...COMMON_MATERIAL_PROPS,
  color: 'color',
  emissive: 'color',
  emissiveIntensity: 'nonneg',
  roughness: 'unit',
  metalness: 'unit',
  flatShading: 'bool',
  envMapIntensity: 'nonneg',
};

const MATERIALS = {
  MeshStandardMaterial: { ctor: THREE.MeshStandardMaterial, props: STANDARD_PROPS },
  MeshPhysicalMaterial: {
    ctor: THREE.MeshPhysicalMaterial,
    props: {
      ...STANDARD_PROPS,
      clearcoat: 'unit',
      clearcoatRoughness: 'unit',
      ior: 'ior',
      transmission: 'unit',
      thickness: 'nonneg',
      sheen: 'unit',
      sheenRoughness: 'unit',
      sheenColor: 'color',
      specularIntensity: 'unit',
      specularColor: 'color',
      iridescence: 'unit',
    },
  },
  MeshBasicMaterial: { ctor: THREE.MeshBasicMaterial, props: { ...COMMON_MATERIAL_PROPS, color: 'color' } },
  MeshLambertMaterial: {
    ctor: THREE.MeshLambertMaterial,
    props: { ...COMMON_MATERIAL_PROPS, color: 'color', emissive: 'color', emissiveIntensity: 'nonneg', flatShading: 'bool' },
  },
  MeshPhongMaterial: {
    ctor: THREE.MeshPhongMaterial,
    props: {
      ...COMMON_MATERIAL_PROPS,
      color: 'color',
      emissive: 'color',
      emissiveIntensity: 'nonneg',
      specular: 'color',
      shininess: 'nonneg',
      flatShading: 'bool',
    },
  },
  MeshToonMaterial: {
    ctor: THREE.MeshToonMaterial,
    props: { ...COMMON_MATERIAL_PROPS, color: 'color', emissive: 'color', emissiveIntensity: 'nonneg' },
  },
  MeshNormalMaterial: { ctor: THREE.MeshNormalMaterial, props: { ...COMMON_MATERIAL_PROPS, flatShading: 'bool' } },
};

export const SUPPORTED_GEOMETRY_TYPES = Object.keys(GEOMETRIES);
export const SUPPORTED_MATERIAL_TYPES = Object.keys(MATERIALS);

const describe = (object) => {
  const label = object.name || object.userData?.name || object.uuid.slice(0, 8);
  return `"${label}" (${object.type})`;
};

const sanitizeJson = (value, depth, seen, stats) => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    stats.skipped += 1;
    return undefined;
  }
  if (typeof value !== 'object' || depth > MAX_USERDATA_DEPTH || seen.has(value)) {
    stats.skipped += 1;
    return undefined;
  }
  if (Array.isArray(value)) {
    seen.add(value);
    const out = value.map((item) => {
      const clean = sanitizeJson(item, depth + 1, seen, stats);
      return clean === undefined ? null : clean;
    });
    seen.delete(value);
    return out;
  }
  if (!isPlainObject(value)) {
    stats.skipped += 1;
    return undefined;
  }
  seen.add(value);
  const out = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__') {
      stats.skipped += 1;
      continue;
    }
    const clean = sanitizeJson(value[key], depth + 1, seen, stats);
    if (clean !== undefined) out[key] = clean;
  }
  seen.delete(value);
  return out;
};

const geometryArgs = (spec, parameters) => spec.params.map(([key]) => parameters[key]);

const geometryMatchesParameters = (geometry, spec, args) => {
  const reference = new spec.ctor(...args);
  try {
    const names = Object.keys(geometry.attributes).sort().join(',');
    if (names !== Object.keys(reference.attributes).sort().join(',')) return false;
    if (Object.keys(geometry.morphAttributes).length > 0) return false;
    for (const name of Object.keys(reference.attributes)) {
      const actual = geometry.attributes[name];
      const expected = reference.attributes[name];
      if (actual.isInterleavedBufferAttribute || actual.count !== expected.count || actual.itemSize !== expected.itemSize) return false;
      for (let i = 0; i < expected.array.length; i += 1) {
        if (Math.abs(actual.array[i] - expected.array[i]) > 1e-5) return false;
      }
    }
    const actualIndex = geometry.index;
    const expectedIndex = reference.index;
    if (!!actualIndex !== !!expectedIndex) return false;
    if (expectedIndex) {
      if (actualIndex.count !== expectedIndex.count) return false;
      for (let i = 0; i < expectedIndex.array.length; i += 1) {
        if (actualIndex.array[i] !== expectedIndex.array[i]) return false;
      }
    }
    return true;
  } finally {
    reference.dispose();
  }
};

const serializeGeometry = (geometry, path) => {
  const spec = GEOMETRIES[geometry?.type];
  if (!spec || geometry.constructor !== spec.ctor) {
    throw new UnsupportedObjectError(
      `geometry ${geometry?.type ?? 'unknown'} is not a supported primitive (supported: ${SUPPORTED_GEOMETRY_TYPES.join(', ')})`,
      path,
    );
  }
  const parameters = {};
  for (const [key, kind] of spec.params) {
    const value = geometry.parameters?.[key];
    if (!VALUE_CHECKS[kind](value)) {
      throw new UnsupportedObjectError(`${geometry.type} parameter "${key}" has unsupported value ${String(value)}`, path);
    }
    parameters[key] = value;
  }
  if (!geometryMatchesParameters(geometry, spec, geometryArgs(spec, parameters))) {
    throw new UnsupportedObjectError(`${geometry.type} vertex data was modified after creation and cannot be rebuilt from parameters`, path);
  }
  return { type: geometry.type, parameters };
};

const serializeMaterial = (material, path) => {
  if (Array.isArray(material)) throw new UnsupportedObjectError('multi-material meshes are not supported', path);
  const spec = MATERIALS[material?.type];
  if (!spec || material.constructor !== spec.ctor) {
    throw new UnsupportedObjectError(
      `material ${material?.type ?? 'unknown'} is not supported (supported: ${SUPPORTED_MATERIAL_TYPES.join(', ')})`,
      path,
    );
  }
  for (const [key, value] of Object.entries(material)) {
    if (value && value.isTexture) throw new UnsupportedObjectError(`material texture "${key}" cannot be stored offline`, path);
  }
  const properties = {};
  for (const [key, kind] of Object.entries(spec.props)) {
    const value = material[key];
    if (value === undefined) continue;
    const stored = kind === 'color' ? value.toArray() : value;
    if (!VALUE_CHECKS[kind](stored)) {
      throw new UnsupportedObjectError(`material property "${key}" has unsupported value ${String(value)}`, path);
    }
    properties[key] = stored;
  }
  return { type: material.type, properties };
};

const kindOf = (object) => {
  if (object.constructor === THREE.Mesh && object.isMesh) return 'mesh';
  if (object.constructor === THREE.Group && object.isGroup) return 'group';
  if (object.constructor === THREE.Object3D) return 'object3d';
  return null;
};

const serializeNode = (object, parentPath, ctx, depth) => {
  const path = parentPath ? `${parentPath} > ${describe(object)}` : describe(object);
  const kind = kindOf(object);
  if (!kind) {
    throw new UnsupportedObjectError(`${object.type} objects are not supported (only Mesh, Group and Object3D)`, path);
  }
  if (depth > MAX_DEPTH) throw new UnsupportedObjectError(`hierarchy deeper than ${MAX_DEPTH} levels`, path);
  ctx.count += 1;
  if (ctx.count > MAX_NODES) throw new UnsupportedObjectError(`world has more than ${MAX_NODES} objects`, path);

  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  if (object.matrixAutoUpdate) {
    position.copy(object.position);
    quaternion.copy(object.quaternion);
    scale.copy(object.scale);
  } else {
    object.matrix.decompose(position, quaternion, scale);
  }
  const rotation = new THREE.Euler().setFromQuaternion(quaternion, object.rotation.order);

  const transform = {
    position: position.toArray(),
    rotation: [rotation.x, rotation.y, rotation.z, rotation.order],
    scale: scale.toArray(),
  };
  if (![...transform.position, ...transform.scale, rotation.x, rotation.y, rotation.z].every(isFiniteNumber)) {
    throw new UnsupportedObjectError('transform contains non-finite numbers', path);
  }

  const node = {
    id: object.uuid,
    kind,
    name: object.name,
    visible: object.visible,
    castShadow: object.castShadow,
    receiveShadow: object.receiveShadow,
    renderOrder: Number.isInteger(object.renderOrder) ? object.renderOrder : 0,
    transform,
    userData: sanitizeJson(object.userData ?? {}, 0, new WeakSet(), ctx.stats) ?? {},
  };
  if (kind === 'mesh') {
    node.geometry = serializeGeometry(object.geometry, path);
    node.material = serializeMaterial(object.material, path);
  }
  node.children = object.children.map((child) => serializeNode(child, path, ctx, depth + 1));
  return node;
};

export function serializeWorld(roots, { counter = 0 } = {}) {
  const ctx = { count: 0, stats: { skipped: 0 } };
  const objects = roots.map((root) => serializeNode(root, '', ctx, 1));
  const snapshot = {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    savedAt: new Date().toISOString(),
    counter,
    objects,
  };
  validateSnapshot(snapshot);
  return { snapshot, nodeCount: ctx.count, skippedUserDataValues: ctx.stats.skipped };
}

const fail = (path, message) => {
  throw new SnapshotError(`${path}: ${message}`);
};

const requireKeys = (value, path, required, optional = []) => {
  if (!isPlainObject(value)) fail(path, 'expected an object');
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) fail(path, `unexpected field "${key}"`);
  }
  for (const key of required) {
    if (!(key in value)) fail(path, `missing field "${key}"`);
  }
};

const checkVec3 = (value, path) => {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(VALUE_CHECKS.num)) fail(path, 'expected 3 finite numbers');
};

const validateJsonValue = (value, path, depth) => {
  if (depth > MAX_USERDATA_DEPTH) fail(path, 'userData nested too deeply');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail(path, 'non-finite number');
    return;
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING) fail(path, 'string too long');
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => validateJsonValue(item, `${path}[${i}]`, depth + 1));
    return;
  }
  if (!isPlainObject(value)) fail(path, 'value is not JSON-safe');
  for (const [key, item] of Object.entries(value)) {
    if (key === '__proto__') fail(path, 'forbidden key "__proto__"');
    validateJsonValue(item, `${path}.${key}`, depth + 1);
  }
};

const validateGeometry = (geometry, path) => {
  requireKeys(geometry, path, ['type', 'parameters']);
  const spec = GEOMETRIES[geometry.type];
  if (!spec) fail(path, `unsupported geometry type ${JSON.stringify(geometry.type)}`);
  requireKeys(geometry.parameters, `${path}.parameters`, spec.params.map(([key]) => key));
  for (const [key, kind] of spec.params) {
    if (!VALUE_CHECKS[kind](geometry.parameters[key])) fail(`${path}.parameters.${key}`, `invalid ${kind} value`);
  }
};

const validateMaterial = (material, path) => {
  requireKeys(material, path, ['type', 'properties']);
  const spec = MATERIALS[material.type];
  if (!spec) fail(path, `unsupported material type ${JSON.stringify(material.type)}`);
  requireKeys(material.properties, `${path}.properties`, [], Object.keys(spec.props));
  for (const [key, value] of Object.entries(material.properties)) {
    if (!VALUE_CHECKS[spec.props[key]](value)) fail(`${path}.properties.${key}`, `invalid ${spec.props[key]} value`);
  }
};

const NODE_KEYS = ['id', 'kind', 'name', 'visible', 'castShadow', 'receiveShadow', 'renderOrder', 'transform', 'userData', 'children'];

const validateNode = (node, path, ctx, depth) => {
  if (depth > MAX_DEPTH) fail(path, `hierarchy deeper than ${MAX_DEPTH} levels`);
  ctx.count += 1;
  if (ctx.count > MAX_NODES) fail(path, `more than ${MAX_NODES} objects`);
  const isMesh = isPlainObject(node) && node.kind === 'mesh';
  requireKeys(node, path, isMesh ? [...NODE_KEYS, 'geometry', 'material'] : NODE_KEYS);
  if (typeof node.id !== 'string' || node.id.length === 0 || node.id.length > 128) fail(`${path}.id`, 'expected a non-empty string');
  if (ctx.ids.has(node.id)) fail(`${path}.id`, `duplicate id ${JSON.stringify(node.id)}`);
  ctx.ids.add(node.id);
  if (!['mesh', 'group', 'object3d'].includes(node.kind)) fail(`${path}.kind`, `unsupported kind ${JSON.stringify(node.kind)}`);
  if (!VALUE_CHECKS.string(node.name)) fail(`${path}.name`, 'expected a string');
  for (const key of ['visible', 'castShadow', 'receiveShadow']) {
    if (typeof node[key] !== 'boolean') fail(`${path}.${key}`, 'expected a boolean');
  }
  if (!isInt(node.renderOrder, -1e6, 1e6)) fail(`${path}.renderOrder`, 'expected an integer');

  requireKeys(node.transform, `${path}.transform`, ['position', 'rotation', 'scale']);
  checkVec3(node.transform.position, `${path}.transform.position`);
  checkVec3(node.transform.scale, `${path}.transform.scale`);
  const rotation = node.transform.rotation;
  if (!Array.isArray(rotation) || rotation.length !== 4 || !rotation.slice(0, 3).every(VALUE_CHECKS.num) || !EULER_ORDERS.includes(rotation[3])) {
    fail(`${path}.transform.rotation`, 'expected [x, y, z, order]');
  }

  if (!isPlainObject(node.userData)) fail(`${path}.userData`, 'expected an object');
  validateJsonValue(node.userData, `${path}.userData`, 0);

  if (isMesh) {
    validateGeometry(node.geometry, `${path}.geometry`);
    validateMaterial(node.material, `${path}.material`);
  }
  if (!Array.isArray(node.children)) fail(`${path}.children`, 'expected an array');
  node.children.forEach((child, i) => validateNode(child, `${path}.children[${i}]`, ctx, depth + 1));
};

export function validateSnapshot(snapshot) {
  requireKeys(snapshot, 'snapshot', ['format', 'version', 'savedAt', 'counter', 'objects']);
  if (snapshot.format !== SNAPSHOT_FORMAT) fail('snapshot.format', `expected "${SNAPSHOT_FORMAT}"`);
  if (snapshot.version !== SNAPSHOT_VERSION) fail('snapshot.version', `unsupported version ${JSON.stringify(snapshot.version)}`);
  if (typeof snapshot.savedAt !== 'string' || Number.isNaN(Date.parse(snapshot.savedAt))) fail('snapshot.savedAt', 'expected an ISO date');
  if (!isInt(snapshot.counter, 0, 1e9)) fail('snapshot.counter', 'expected a non-negative integer');
  if (!Array.isArray(snapshot.objects)) fail('snapshot.objects', 'expected an array');
  const ctx = { count: 0, ids: new Set() };
  snapshot.objects.forEach((node, i) => validateNode(node, `objects[${i}]`, ctx, 1));
  return { nodeCount: ctx.count, rootCount: snapshot.objects.length };
}

export function parseSnapshot(raw) {
  if (typeof raw !== 'string' || raw.length === 0) throw new SnapshotError('saved world is empty');
  let snapshot;
  try {
    snapshot = JSON.parse(raw);
  } catch (error) {
    throw new SnapshotError(`saved world is not valid JSON (${error.message})`);
  }
  const summary = validateSnapshot(snapshot);
  return { snapshot, ...summary };
}

const buildNode = (node, created) => {
  let object;
  if (node.kind === 'mesh') {
    const geometrySpec = GEOMETRIES[node.geometry.type];
    const geometry = new geometrySpec.ctor(...geometryArgs(geometrySpec, node.geometry.parameters));
    created.push(geometry);
    const materialSpec = MATERIALS[node.material.type];
    const material = new materialSpec.ctor();
    created.push(material);
    for (const [key, value] of Object.entries(node.material.properties)) {
      if (materialSpec.props[key] === 'color') material[key].fromArray(value);
      else material[key] = value;
    }
    material.needsUpdate = true;
    object = new THREE.Mesh(geometry, material);
  } else if (node.kind === 'group') {
    object = new THREE.Group();
  } else {
    object = new THREE.Object3D();
  }
  object.uuid = node.id;
  object.name = node.name;
  object.visible = node.visible;
  object.castShadow = node.castShadow;
  object.receiveShadow = node.receiveShadow;
  object.renderOrder = node.renderOrder;
  object.position.fromArray(node.transform.position);
  const [x, y, z, order] = node.transform.rotation;
  object.rotation.set(x, y, z, order);
  object.scale.fromArray(node.transform.scale);
  object.userData = JSON.parse(JSON.stringify(node.userData));
  for (const child of node.children) object.add(buildNode(child, created));
  return object;
};

export function buildObjects(snapshot) {
  validateSnapshot(snapshot);
  const created = [];
  try {
    return snapshot.objects.map((node) => buildNode(node, created));
  } catch (error) {
    created.forEach((resource) => resource.dispose());
    throw new SnapshotError(`could not rebuild saved world (${error.message})`);
  }
}

export function disposeObject(root) {
  root.traverse((object) => {
    if (object.isMesh) {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material?.dispose());
    }
  });
}
