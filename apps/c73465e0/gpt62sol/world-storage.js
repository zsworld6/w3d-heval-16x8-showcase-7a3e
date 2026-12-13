import * as THREE from 'three';

export const WORLD_STORAGE_KEY = 'vibe-draw.world';
const VERSION = 1;
const MAX_NODES = 1000;
const MAX_VERTICES = 1_000_000;
const MAX_DEPTH = 64;
const MAX_LENGTH = 2_000_000;
const MAX_MATRIX_COMPONENT = 1e15;

const geometries = {
  BoxGeometry: 'width height depth widthSegments heightSegments depthSegments',
  SphereGeometry: 'radius widthSegments heightSegments phiStart phiLength thetaStart thetaLength',
  ConeGeometry: 'radius height radialSegments heightSegments openEnded thetaStart thetaLength',
  CylinderGeometry: 'radiusTop radiusBottom height radialSegments heightSegments openEnded thetaStart thetaLength',
  PlaneGeometry: 'width height widthSegments heightSegments',
  CircleGeometry: 'radius segments thetaStart thetaLength',
  RingGeometry: 'innerRadius outerRadius thetaSegments phiSegments thetaStart thetaLength',
  TorusGeometry: 'radius tube radialSegments tubularSegments arc',
  TorusKnotGeometry: 'radius tube tubularSegments radialSegments p q',
  CapsuleGeometry: 'radius length capSegments radialSegments',
  DodecahedronGeometry: 'radius detail',
  IcosahedronGeometry: 'radius detail',
  OctahedronGeometry: 'radius detail',
  TetrahedronGeometry: 'radius detail',
};

const materials = new Map([
  THREE.MeshBasicMaterial, THREE.MeshStandardMaterial, THREE.MeshPhysicalMaterial,
  THREE.MeshPhongMaterial, THREE.MeshLambertMaterial, THREE.MeshToonMaterial, THREE.MeshNormalMaterial,
].map(Constructor => [Constructor.name, new Constructor()]));

const objectTypes = new Map([
  ['Mesh', THREE.Mesh], ['Group', THREE.Group], ['Object3D', THREE.Object3D],
]);
const rotationOrders = new Set(['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']);
const objectFlags = ['visible', 'castShadow', 'receiveShadow', 'frustumCulled', 'matrixAutoUpdate'];
const materialInternals = new Set(['uuid', 'type', 'version', 'defines', '_listeners']);
const optionalMaterialValues = {
  blendSrcAlpha: value => Number.isInteger(value),
  blendDstAlpha: value => Number.isInteger(value),
  blendEquationAlpha: value => Number.isInteger(value),
  shadowSide: value => [0, 1, 2].includes(value),
  precision: value => ['highp', 'mediump', 'lowp'].includes(value),
};

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function copyJSON(value, depth = 0, ancestors = new Set()) {
  requireValue(depth <= MAX_DEPTH, 'userData is too deeply nested');
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return value;
  requireValue(Array.isArray(value) || isRecord(value), 'userData must contain only JSON-safe values');
  requireValue(!ancestors.has(value), 'userData contains a cycle');
  ancestors.add(value);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(value).filter(key => !(Array.isArray(value) && key === 'length'));
  requireValue(keys.every(key => typeof key === 'string' && descriptors[key].enumerable && 'value' in descriptors[key]),
    'userData contains unsupported properties');
  if (Array.isArray(value)) {
    requireValue(keys.length === value.length && keys.every((key, index) => key === String(index)),
      'userData contains a sparse or extended array');
  }
  const result = Array.isArray(value)
    ? keys.map(key => copyJSON(descriptors[key].value, depth + 1, ancestors))
    : Object.fromEntries(keys.map(key => [key, copyJSON(descriptors[key].value, depth + 1, ancestors)]));
  ancestors.delete(value);
  return result;
}

function tuple(value, size) {
  requireValue(Array.isArray(value) && value.length === size &&
    Array.from(value).every(Number.isFinite), 'Invalid numeric tuple');
  return value;
}

function geometryFrom(data, context) {
  requireValue(isRecord(data) && Object.hasOwn(geometries, data.type), `Unsupported geometry: ${data?.type ?? 'unknown'}`);
  const keys = geometries[data.type].split(' ');
  const parameters = data.parameters;
  requireValue(isRecord(parameters) && Object.keys(parameters).length === keys.length, 'Invalid geometry parameters');
  const args = keys.map(key => {
    const value = parameters[key];
    const valid = key === 'openEnded' ? typeof value === 'boolean'
      : /segments/i.test(key) ? Number.isInteger(value) && value >= 1 && value <= 256
        : key === 'detail' ? Number.isInteger(value) && value >= 0 && value <= 16
          : key === 'p' || key === 'q' ? Number.isInteger(value) && value > 0 && value <= 256
            : Number.isFinite(value) && Math.abs(value) <= 100000;
    requireValue(valid, `Invalid ${data.type} parameter: ${key}`);
    return value;
  });
  const geometry = new THREE[data.type](...args);
  context.vertices += geometry.attributes.position.count;
  requireValue(context.vertices <= MAX_VERTICES, 'World has too many vertices');
  for (const attribute of Object.values(geometry.attributes)) {
    requireValue(attribute.array.every(Number.isFinite), 'Geometry produces non-finite vertices');
  }
  if (data.name !== undefined) {
    requireValue(typeof data.name === 'string', 'Invalid geometry name');
    geometry.name = data.name;
  }
  if (data.userData !== undefined) {
    requireValue(isRecord(data.userData), 'Invalid geometry userData');
    geometry.userData = copyJSON(data.userData);
  }
  return geometry;
}

function sameAttribute(left, right) {
  if (!left || !right) return left === right;
  return left.constructor === right.constructor && left.array.constructor === right.array.constructor &&
    left.itemSize === right.itemSize && left.normalized === right.normalized && left.count === right.count &&
    left.array.every((value, index) => value === right.array[index]);
}

function geometryData(geometry, context) {
  const type = geometry?.type;
  requireValue(Object.hasOwn(geometries, type) && Object.getPrototypeOf(geometry) === THREE[type].prototype,
    `Unsupported geometry: ${type ?? 'unknown'}`);
  requireValue(isRecord(geometry.userData), 'Invalid geometry userData');
  const data = { type, parameters: { ...geometry.parameters }, name: geometry.name, userData: copyJSON(geometry.userData) };
  const baseline = geometryFrom(data, context);
  try {
    requireValue(Object.keys(geometry.morphAttributes).length === 0 &&
      geometry.drawRange.start === 0 && geometry.drawRange.count === Infinity &&
      JSON.stringify(geometry.groups) === JSON.stringify(baseline.groups) &&
      sameAttribute(geometry.index, baseline.index) &&
      Object.keys(geometry.attributes).length === Object.keys(baseline.attributes).length &&
      Object.keys(baseline.attributes).every(key => sameAttribute(geometry.attributes[key], baseline.attributes[key])),
    `Unsupported modified geometry: ${type}`);
    return data;
  } finally {
    baseline.dispose();
  }
}

function materialFields(baseline) {
  return Object.keys(baseline).filter(key => !materialInternals.has(key) && baseline[key] !== null)
    .map(key => key.startsWith('_') ? key.slice(1) : key);
}

function materialData(material) {
  const baseline = materials.get(material?.type);
  requireValue(baseline && Object.getPrototypeOf(material) === Object.getPrototypeOf(baseline),
    `Unsupported material: ${material?.type ?? 'unknown'}`);
  for (const key of ['onBeforeCompile', 'onBuild', 'onBeforeRender', 'customProgramCacheKey']) {
    requireValue(material[key] === baseline[key], `Unsupported material callback: ${key}`);
  }
  requireValue(JSON.stringify(material.defines) === JSON.stringify(baseline.defines), 'Unsupported custom material defines');
  const parameters = Object.fromEntries(materialFields(baseline).map(key => {
    const value = material[key];
    return [key, baseline[key]?.isColor ? [value?.r, value?.g, value?.b]
      : baseline[key]?.isVector2 ? [value?.x, value?.y]
        : key === 'attenuationDistance' && value === Infinity ? 'unbounded' : value];
  }));
  for (const key of Object.keys(baseline).filter(key => baseline[key] === null && material[key] !== null)) {
    requireValue(Object.hasOwn(optionalMaterialValues, key), `Unsupported material property: ${key}`);
    parameters[key] = material[key];
  }
  const properties = validateMaterial({ type: material.type, parameters });
  return { type: material.type, parameters: properties };
}

function validateMaterial(data) {
  requireValue(isRecord(data) && materials.has(data.type) && isRecord(data.parameters), 'Unsupported or invalid material');
  const baseline = materials.get(data.type);
  const fields = materialFields(baseline);
  requireValue(fields.every(key => Object.hasOwn(data.parameters, key)), 'Missing material properties');
  return Object.fromEntries(Object.entries(data.parameters).map(([key, value]) => {
    if (Object.hasOwn(optionalMaterialValues, key)) {
      requireValue(optionalMaterialValues[key](value), `Invalid material property: ${key}`);
    } else {
      requireValue(fields.includes(key), `Unsupported material property: ${key}`);
      const sample = baseline[key];
      if (sample?.isColor) tuple(value, 3);
      else if (sample?.isVector2) tuple(value, 2);
      else if (key === 'userData') {
        requireValue(isRecord(value), 'Invalid material userData');
        value = copyJSON(value);
      } else {
        requireValue((key === 'attenuationDistance' && value === 'unbounded') ||
          (typeof value === typeof sample && (typeof sample !== 'number' || Number.isFinite(value))),
          `Invalid material property: ${key}`);
        if (key === 'side') requireValue([0, 1, 2].includes(value), 'Invalid material side');
        if (key === 'blending') requireValue([0, 1, 2, 3, 4, 5].includes(value), 'Invalid material blending');
      }
    }
    return [key, value];
  }));
}

function materialFrom(data) {
  const parameters = validateMaterial(data);
  const material = new THREE[data.type]();
  for (const [key, value] of Object.entries(parameters)) {
    if (material[key]?.isColor) material[key].setRGB(...value);
    else if (material[key]?.isVector2) material[key].fromArray(value);
    else if (key === 'attenuationDistance' && value === 'unbounded') material[key] = Infinity;
    else material[key] = value;
  }
  return material;
}

function checkNode(data, context, depth, parentMatrix) {
  requireValue(++context.nodes <= MAX_NODES && depth <= MAX_DEPTH, 'World hierarchy exceeds storage limits');
  requireValue(isRecord(data) && objectTypes.has(data.type), `Unsupported object: ${data?.type ?? 'unknown'}`);
  requireValue(typeof data.id === 'string' && data.id.length > 0 && !context.ids.has(data.id), 'Missing or duplicate object ID');
  context.ids.add(data.id);
  requireValue(typeof data.name === 'string' && isRecord(data.userData) && Array.isArray(data.children), 'Invalid object metadata');
  tuple(data.position, 3);
  tuple(data.rotation, 3);
  tuple(data.scale, 3);
  requireValue(rotationOrders.has(data.rotationOrder), 'Invalid rotation order');
  for (const key of objectFlags) requireValue(typeof data[key] === 'boolean', `Invalid ${key} flag`);
  requireValue(Number.isInteger(data.layers) && data.layers >= 0 && data.layers <= 0xffffffff &&
    Number.isFinite(data.renderOrder), 'Invalid render settings');
  if (!data.matrixAutoUpdate) tuple(data.matrix, 16);
  if (data.type !== 'Mesh') requireValue(!('geometry' in data) && !('material' in data), 'Unexpected mesh data');
  const matrix = new THREE.Matrix4();
  if (data.matrixAutoUpdate) {
    const rotation = new THREE.Euler(...data.rotation, data.rotationOrder);
    matrix.compose(new THREE.Vector3(...data.position), new THREE.Quaternion().setFromEuler(rotation),
      new THREE.Vector3(...data.scale));
  } else matrix.fromArray(data.matrix);
  requireValue(matrix.elements.every(value => Math.abs(value) <= MAX_MATRIX_COMPONENT), 'Object transform is out of range');
  if (parentMatrix) matrix.premultiply(parentMatrix);
  requireValue(matrix.elements.every(value => Math.abs(value) <= MAX_MATRIX_COMPONENT), 'World transform is out of range');
  return matrix;
}

function encodeNode(object, context, depth, parentMatrix) {
  const Constructor = objectTypes.get(object?.type);
  requireValue(Constructor && Object.getPrototypeOf(object) === Constructor.prototype,
    `Unsupported object: ${object?.name || object?.type || 'unknown'} (${object?.type || 'unknown type'})`);
  requireValue(!object.animations.length && object.matrixWorldAutoUpdate && !object.customDepthMaterial && !object.customDistanceMaterial &&
    ['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow'].every(key => object[key] === THREE.Object3D.prototype[key]),
  `Unsupported object settings: ${object.name || object.type}`);
  requireValue(isRecord(object.userData), 'Object userData must be a JSON record');
  const data = {
    id: object.uuid, type: object.type, name: object.name, userData: copyJSON(object.userData),
    position: object.position.toArray(), rotation: object.rotation.toArray().slice(0, 3),
    rotationOrder: object.rotation.order, scale: object.scale.toArray(), layers: object.layers.mask >>> 0,
    renderOrder: object.renderOrder, children: [],
  };
  for (const key of objectFlags) data[key] = object[key];
  if (!object.matrixAutoUpdate) data.matrix = object.matrix.toArray();
  const matrix = checkNode(data, context, depth, parentMatrix);
  if (object.isMesh) {
    data.geometry = geometryData(object.geometry, context);
    if (Array.isArray(object.material)) requireValue(object.material.length > 0 && object.material.length <= 256,
      'Unsupported material array length');
    data.material = Array.isArray(object.material) ? Array.from(object.material, materialData) : materialData(object.material);
  }
  data.children = object.children.map(child => encodeNode(child, context, depth + 1, matrix));
  return data;
}

function decodeNode(data, context, depth, parentMatrix) {
  const matrix = checkNode(data, context, depth, parentMatrix);
  const Constructor = objectTypes.get(data.type);
  let object;
  if (data.type === 'Mesh') {
    if (Array.isArray(data.material)) requireValue(data.material.length > 0 && data.material.length <= 256,
      'Invalid material array length');
    const geometry = geometryFrom(data.geometry, context);
    const material = Array.isArray(data.material) ? data.material.map(materialFrom) : materialFrom(data.material);
    object = new Constructor(geometry, material);
  } else object = new Constructor();
  object.uuid = data.id;
  object.name = data.name;
  object.userData = copyJSON(data.userData);
  object.position.fromArray(data.position);
  object.rotation.set(...data.rotation, data.rotationOrder);
  object.scale.fromArray(data.scale);
  for (const key of objectFlags) object[key] = data[key];
  object.layers.mask = data.layers | 0;
  object.renderOrder = data.renderOrder;
  if (object.matrixAutoUpdate) object.updateMatrix();
  else object.matrix.fromArray(data.matrix);
  for (const child of data.children) object.add(decodeNode(child, context, depth + 1, matrix));
  return object;
}

const newContext = () => ({ ids: new Set(), nodes: 0, vertices: 0 });

export function serializeWorld(objects) {
  const context = newContext();
  const snapshot = JSON.stringify({ version: VERSION, objects: objects.map(object => encodeNode(object, context, 0)) });
  requireValue(snapshot.length <= MAX_LENGTH, 'World exceeds the snapshot size limit');
  return snapshot;
}

export function deserializeWorld(snapshot) {
  requireValue(typeof snapshot === 'string' && snapshot.length <= MAX_LENGTH, 'Invalid snapshot size');
  const data = JSON.parse(snapshot);
  requireValue(isRecord(data) && data.version === VERSION && Array.isArray(data.objects), 'Invalid or unsupported world snapshot');
  const context = newContext();
  return data.objects.map(object => decodeNode(object, context, 0));
}

export function saveWorld(storage, objects) {
  const snapshot = serializeWorld(objects);
  storage.setItem(WORLD_STORAGE_KEY, snapshot);
}

export function loadWorld(storage) {
  const snapshot = storage.getItem(WORLD_STORAGE_KEY);
  return snapshot === null ? null : deserializeWorld(snapshot);
}

export function clearSavedWorld(storage) {
  storage.removeItem(WORLD_STORAGE_KEY);
}
