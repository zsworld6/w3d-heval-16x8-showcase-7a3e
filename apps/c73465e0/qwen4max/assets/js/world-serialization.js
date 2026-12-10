import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw-world';
export const SNAPSHOT_FORMAT = 'vibe-draw-world';
export const SNAPSHOT_VERSION = 1;

const MAX_NODES = 5000;
const MAX_DEPTH = 64;
const MAX_STRING_LENGTH = 4096;
const ROTATION_ORDERS = new Set(['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class WorldSerializationError extends Error {
  constructor(message, code = 'INVALID_SNAPSHOT', details = {}) {
    super(message);
    this.name = 'WorldSerializationError';
    this.code = code;
    this.details = details;
  }
}

function fail(message, code = 'INVALID_SNAPSHOT', details = {}) {
  throw new WorldSerializationError(message, code, details);
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertString(value, path, { allowEmpty = true, maxLength = MAX_STRING_LENGTH } = {}) {
  if (typeof value !== 'string') fail(`${path} must be a string.`);
  if (!allowEmpty && value.length === 0) fail(`${path} must not be empty.`);
  if (value.length > maxLength) fail(`${path} is too long.`);
  return value;
}

function assertFiniteNumber(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${path} must be a finite number.`);
  }
  return value;
}

function assertInteger(value, path, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  assertFiniteNumber(value, path);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    fail(`${path} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function assertBoolean(value, path) {
  if (typeof value !== 'boolean') fail(`${path} must be a boolean.`);
  return value;
}

function assertVector(value, path, length = 3) {
  if (!Array.isArray(value) || value.length !== length) {
    fail(`${path} must be an array of ${length} numbers.`);
  }
  return value.map((component, index) => assertFiniteNumber(component, `${path}[${index}]`));
}

function assertColor(value, path) {
  assertString(value, path, { maxLength: 7 });
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) fail(`${path} must be a #rrggbb color.`);
  return value.toLowerCase();
}

export function cloneJsonSafe(value, path = 'userData', seen = new WeakSet()) {
  if (value === null) return null;
  const valueType = typeof value;
  if (valueType === 'string') return assertString(value, path);
  if (valueType === 'boolean') return value;
  if (valueType === 'number') return assertFiniteNumber(value, path);
  if (valueType !== 'object') {
    fail(`${path} contains an unsupported ${valueType} value.`, 'UNSUPPORTED_OBJECT');
  }
  if (seen.has(value)) fail(`${path} contains a circular reference.`, 'UNSUPPORTED_OBJECT');
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry, index) => cloneJsonSafe(entry, `${path}[${index}]`, seen));
    }
    if (!isPlainObject(value)) {
      fail(`${path} must be a plain JSON object.`, 'UNSUPPORTED_OBJECT');
    }
    const result = {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) fail(`${path} contains a forbidden key.`);
      result[key] = cloneJsonSafe(value[key], `${path}.${key}`, seen);
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

const numberParameter = (minimum = 0, maximum = Number.MAX_SAFE_INTEGER) => ({
  kind: 'number',
  minimum,
  maximum,
});
const integerParameter = (minimum = 1, maximum = 4096) => ({
  kind: 'integer',
  minimum,
  maximum,
});
const booleanParameter = () => ({ kind: 'boolean' });

const GEOMETRY_SCHEMAS = {
  BoxGeometry: {
    constructor: THREE.BoxGeometry,
    parameters: {
      width: numberParameter(0),
      height: numberParameter(0),
      depth: numberParameter(0),
      widthSegments: integerParameter(1),
      heightSegments: integerParameter(1),
      depthSegments: integerParameter(1),
    },
    defaults: { width: 1, height: 1, depth: 1, widthSegments: 1, heightSegments: 1, depthSegments: 1 },
  },
  SphereGeometry: {
    constructor: THREE.SphereGeometry,
    parameters: {
      radius: numberParameter(0),
      widthSegments: integerParameter(3),
      heightSegments: integerParameter(2),
      phiStart: numberParameter(-Infinity),
      phiLength: numberParameter(-Infinity),
      thetaStart: numberParameter(-Infinity),
      thetaLength: numberParameter(-Infinity),
    },
    defaults: {
      radius: 1,
      widthSegments: 32,
      heightSegments: 16,
      phiStart: 0,
      phiLength: Math.PI * 2,
      thetaStart: 0,
      thetaLength: Math.PI,
    },
  },
  PlaneGeometry: {
    constructor: THREE.PlaneGeometry,
    parameters: {
      width: numberParameter(0),
      height: numberParameter(0),
      widthSegments: integerParameter(1),
      heightSegments: integerParameter(1),
    },
    defaults: { width: 1, height: 1, widthSegments: 1, heightSegments: 1 },
  },
  CircleGeometry: {
    constructor: THREE.CircleGeometry,
    parameters: {
      radius: numberParameter(0),
      segments: integerParameter(3),
      thetaStart: numberParameter(-Infinity),
      thetaLength: numberParameter(-Infinity),
    },
    defaults: { radius: 1, segments: 32, thetaStart: 0, thetaLength: Math.PI * 2 },
  },
  CylinderGeometry: {
    constructor: THREE.CylinderGeometry,
    parameters: {
      radiusTop: numberParameter(0),
      radiusBottom: numberParameter(0),
      height: numberParameter(0),
      radialSegments: integerParameter(3),
      heightSegments: integerParameter(1),
      openEnded: booleanParameter(),
      thetaStart: numberParameter(-Infinity),
      thetaLength: numberParameter(-Infinity),
    },
    defaults: {
      radiusTop: 1,
      radiusBottom: 1,
      height: 1,
      radialSegments: 32,
      heightSegments: 1,
      openEnded: false,
      thetaStart: 0,
      thetaLength: Math.PI * 2,
    },
  },
  ConeGeometry: {
    constructor: THREE.ConeGeometry,
    parameters: {
      radius: numberParameter(0),
      height: numberParameter(0),
      radialSegments: integerParameter(3),
      heightSegments: integerParameter(1),
      openEnded: booleanParameter(),
      thetaStart: numberParameter(-Infinity),
      thetaLength: numberParameter(-Infinity),
    },
    defaults: {
      radius: 1,
      height: 1,
      radialSegments: 32,
      heightSegments: 1,
      openEnded: false,
      thetaStart: 0,
      thetaLength: Math.PI * 2,
    },
  },
  TorusGeometry: {
    constructor: THREE.TorusGeometry,
    parameters: {
      radius: numberParameter(0),
      tube: numberParameter(0),
      radialSegments: integerParameter(3),
      tubularSegments: integerParameter(3),
      arc: numberParameter(-Infinity),
    },
    defaults: { radius: 1, tube: 0.4, radialSegments: 16, tubularSegments: 100, arc: Math.PI * 2 },
  },
  TorusKnotGeometry: {
    constructor: THREE.TorusKnotGeometry,
    parameters: {
      radius: numberParameter(0),
      tube: numberParameter(0),
      tubularSegments: integerParameter(3),
      radialSegments: integerParameter(3),
      p: numberParameter(-Infinity),
      q: numberParameter(-Infinity),
    },
    defaults: { radius: 1, tube: 0.4, tubularSegments: 64, radialSegments: 8, p: 2, q: 3 },
  },
  RingGeometry: {
    constructor: THREE.RingGeometry,
    parameters: {
      innerRadius: numberParameter(0),
      outerRadius: numberParameter(0),
      thetaSegments: integerParameter(3),
      phiSegments: integerParameter(1),
      thetaStart: numberParameter(-Infinity),
      thetaLength: numberParameter(-Infinity),
    },
    defaults: {
      innerRadius: 0.5,
      outerRadius: 1,
      thetaSegments: 32,
      phiSegments: 1,
      thetaStart: 0,
      thetaLength: Math.PI * 2,
    },
  },
  CapsuleGeometry: {
    constructor: THREE.CapsuleGeometry,
    parameters: {
      radius: numberParameter(0),
      length: numberParameter(0),
      capSegments: integerParameter(1),
      radialSegments: integerParameter(3),
    },
    defaults: { radius: 1, length: 1, capSegments: 4, radialSegments: 8 },
  },
  TetrahedronGeometry: {
    constructor: THREE.TetrahedronGeometry,
    parameters: { radius: numberParameter(0), detail: integerParameter(0, 12) },
    defaults: { radius: 1, detail: 0 },
  },
  OctahedronGeometry: {
    constructor: THREE.OctahedronGeometry,
    parameters: { radius: numberParameter(0), detail: integerParameter(0, 12) },
    defaults: { radius: 1, detail: 0 },
  },
  DodecahedronGeometry: {
    constructor: THREE.DodecahedronGeometry,
    parameters: { radius: numberParameter(0), detail: integerParameter(0, 12) },
    defaults: { radius: 1, detail: 0 },
  },
  IcosahedronGeometry: {
    constructor: THREE.IcosahedronGeometry,
    parameters: { radius: numberParameter(0), detail: integerParameter(0, 12) },
    defaults: { radius: 1, detail: 0 },
  },
};

const MATERIAL_SCHEMAS = {
  MeshBasicMaterial: {
    constructor: THREE.MeshBasicMaterial,
    properties: {
      color: { kind: 'color' },
      opacity: numberParameter(0),
      transparent: booleanParameter(),
      side: integerParameter(0, 2),
      visible: booleanParameter(),
      depthTest: booleanParameter(),
      depthWrite: booleanParameter(),
      alphaTest: numberParameter(0),
      wireframe: booleanParameter(),
    },
  },
  MeshStandardMaterial: {
    constructor: THREE.MeshStandardMaterial,
    properties: {
      color: { kind: 'color' },
      opacity: numberParameter(0),
      transparent: booleanParameter(),
      side: integerParameter(0, 2),
      visible: booleanParameter(),
      depthTest: booleanParameter(),
      depthWrite: booleanParameter(),
      alphaTest: numberParameter(0),
      wireframe: booleanParameter(),
      roughness: numberParameter(0, 1),
      metalness: numberParameter(0, 1),
      emissive: { kind: 'color' },
      emissiveIntensity: numberParameter(0),
      flatShading: booleanParameter(),
    },
  },
  MeshPhongMaterial: {
    constructor: THREE.MeshPhongMaterial,
    properties: {
      color: { kind: 'color' },
      opacity: numberParameter(0),
      transparent: booleanParameter(),
      side: integerParameter(0, 2),
      visible: booleanParameter(),
      depthTest: booleanParameter(),
      depthWrite: booleanParameter(),
      alphaTest: numberParameter(0),
      wireframe: booleanParameter(),
      emissive: { kind: 'color' },
      emissiveIntensity: numberParameter(0),
      shininess: numberParameter(0),
      specular: { kind: 'color' },
      reflectivity: numberParameter(0, 1),
      flatShading: booleanParameter(),
    },
  },
  MeshLambertMaterial: {
    constructor: THREE.MeshLambertMaterial,
    properties: {
      color: { kind: 'color' },
      opacity: numberParameter(0),
      transparent: booleanParameter(),
      side: integerParameter(0, 2),
      visible: booleanParameter(),
      depthTest: booleanParameter(),
      depthWrite: booleanParameter(),
      alphaTest: numberParameter(0),
      wireframe: booleanParameter(),
      emissive: { kind: 'color' },
      emissiveIntensity: numberParameter(0),
      reflectivity: numberParameter(0, 1),
      flatShading: booleanParameter(),
    },
  },
};

const TEXTURE_PROPERTIES = [
  'map',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'emissiveMap',
  'envMap',
  'lightMap',
  'metalnessMap',
  'normalMap',
  'roughnessMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'anisotropyMap',
];

function describeObject(object) {
  const name = object && typeof object.name === 'string' && object.name ? object.name : 'unnamed object';
  const type = object && typeof object.type === 'string' ? object.type : typeof object;
  return `${name} (${type})`;
}

function serializeGeometry(geometry, object) {
  if (!geometry || !geometry.isBufferGeometry) {
    fail(`Unsupported geometry on ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  const schema = GEOMETRY_SCHEMAS[geometry.type];
  if (!schema || geometry.isBufferGeometry && geometry.type === 'BufferGeometry') {
    fail(`Unsupported geometry "${geometry.type}" on ${describeObject(object)}. Only primitive geometries can be saved.`, 'UNSUPPORTED_OBJECT');
  }
  const parameters = {};
  const source = geometry.parameters || {};
  for (const [key, rule] of Object.entries(schema.parameters)) {
    const value = source[key] === undefined ? schema.defaults[key] : source[key];
    parameters[key] = validateParameter(value, rule, `geometry.parameters.${key}`);
  }
  return { type: geometry.type, parameters };
}

function serializeMaterial(material, object) {
  if (Array.isArray(material)) {
    fail(`Multi-material meshes are not supported on ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  if (!material || !material.isMaterial) {
    fail(`Unsupported material on ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  const schema = MATERIAL_SCHEMAS[material.type];
  if (!schema) {
    fail(`Unsupported material "${material.type}" on ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  for (const property of TEXTURE_PROPERTIES) {
    if (material[property]) {
      fail(`Textured material "${material.type}" on ${describeObject(object)} cannot be saved offline.`, 'UNSUPPORTED_OBJECT');
    }
  }
  const properties = {};
  for (const [key, rule] of Object.entries(schema.properties)) {
    const value = material[key];
    if (rule.kind === 'color') {
      if (!value || !value.isColor) fail(`material.properties.${key} must be a color.`);
      properties[key] = `#${value.getHexString()}`;
    } else {
      properties[key] = validateParameter(value, rule, `material.properties.${key}`);
    }
  }
  return { type: material.type, properties };
}

function validateParameter(value, rule, path) {
  if (rule.kind === 'color') return assertColor(value, path);
  if (rule.kind === 'boolean') return assertBoolean(value, path);
  if (rule.kind === 'integer') return assertInteger(value, path, rule.minimum, rule.maximum);
  assertFiniteNumber(value, path);
  if (value < rule.minimum || value > rule.maximum) {
    fail(`${path} must be between ${rule.minimum} and ${rule.maximum}.`);
  }
  return value;
}

function serializeNode(object, depth, seenObjects, seenIds) {
  if (!object || !object.isObject3D) {
    fail(`Unsupported object ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  if (object.isScene) fail('Scenes cannot be saved as world objects.', 'UNSUPPORTED_OBJECT');
  if (
    object.isCamera ||
    object.isLight ||
    object.isLine ||
    object.isPoints ||
    object.isSprite ||
    object.isBone ||
    object.isSkinnedMesh ||
    object.isInstancedMesh ||
    object.isLOD ||
    object.isBatchedMesh
  ) {
    fail(`Unsupported object ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  if (seenObjects.has(object)) {
    fail(`Circular object hierarchy at ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');
  }
  if (depth > MAX_DEPTH) fail('Object hierarchy is too deep.', 'UNSUPPORTED_OBJECT');
  seenObjects.add(object);

  const userData = cloneJsonSafe(object.userData ?? {}, `${describeObject(object)}.userData`);
  const id = assertString(
    typeof userData.id === 'string' && userData.id.length > 0 ? userData.id : object.uuid,
    'object.id',
    { allowEmpty: false, maxLength: 200 }
  );
  if (seenIds.has(id)) fail(`Duplicate object id "${id}".`, 'UNSUPPORTED_OBJECT');
  seenIds.add(id);

  const type = object.isMesh && object.type === 'Mesh' ? 'mesh' : object.isGroup && object.type === 'Group' ? 'group' : object.type === 'Object3D' ? 'object' : null;
  if (!type) fail(`Unsupported object ${describeObject(object)}.`, 'UNSUPPORTED_OBJECT');

  const node = {
    id,
    type,
    name: assertString(object.name ?? '', 'object.name', { maxLength: 200 }),
    userData,
    transform: {
      position: assertVector(object.position.toArray(), 'transform.position'),
      rotation: assertVector([object.rotation.x, object.rotation.y, object.rotation.z], 'transform.rotation'),
      rotationOrder: assertString(object.rotation.order, 'transform.rotationOrder', { maxLength: 3 }),
      scale: assertVector(object.scale.toArray(), 'transform.scale'),
      visible: assertBoolean(object.visible, 'transform.visible'),
      castShadow: assertBoolean(object.castShadow, 'transform.castShadow'),
      receiveShadow: assertBoolean(object.receiveShadow, 'transform.receiveShadow'),
      renderOrder: assertInteger(object.renderOrder, 'transform.renderOrder', -Number.MAX_SAFE_INTEGER),
      frustumCulled: assertBoolean(object.frustumCulled, 'transform.frustumCulled'),
    },
    children: object.children.map((child) => serializeNode(child, depth + 1, seenObjects, seenIds)),
  };
  if (!ROTATION_ORDERS.has(node.transform.rotationOrder)) fail('Invalid rotation order.');
  if (type === 'mesh') {
    node.geometry = serializeGeometry(object.geometry, object);
    node.material = serializeMaterial(object.material, object);
  }
  seenObjects.delete(object);
  return node;
}

export function serializeWorld(objects, { savedAt = new Date().toISOString() } = {}) {
  if (!Array.isArray(objects)) fail('World objects must be an array.');
  const seenObjects = new WeakSet();
  const seenIds = new Set();
  const serialized = objects.map((object) => serializeNode(object, 0, seenObjects, seenIds));
  if (seenIds.size > MAX_NODES) fail('World contains too many objects.', 'UNSUPPORTED_OBJECT');
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    savedAt: assertString(savedAt, 'savedAt', { maxLength: 100 }),
    objects: serialized,
  };
}

function validateGeometrySnapshot(geometry, path) {
  if (!isPlainObject(geometry)) fail(`${path} must be an object.`);
  const schema = GEOMETRY_SCHEMAS[geometry.type];
  if (!schema) fail(`${path}.type is not a supported primitive geometry.`);
  if (!isPlainObject(geometry.parameters)) fail(`${path}.parameters must be an object.`);
  const parameters = {};
  for (const key of Object.keys(geometry.parameters)) {
    if (!Object.hasOwn(schema.parameters, key)) fail(`${path}.parameters.${key} is not supported.`);
  }
  for (const [key, rule] of Object.entries(schema.parameters)) {
    if (!Object.hasOwn(geometry.parameters, key)) fail(`${path}.parameters.${key} is missing.`);
    parameters[key] = validateParameter(geometry.parameters[key], rule, `${path}.parameters.${key}`);
  }
  return { type: geometry.type, parameters };
}

function validateMaterialSnapshot(material, path) {
  if (!isPlainObject(material)) fail(`${path} must be an object.`);
  const schema = MATERIAL_SCHEMAS[material.type];
  if (!schema) fail(`${path}.type is not a supported material.`);
  if (!isPlainObject(material.properties)) fail(`${path}.properties must be an object.`);
  const properties = {};
  for (const key of Object.keys(material.properties)) {
    if (!Object.hasOwn(schema.properties, key)) fail(`${path}.properties.${key} is not supported.`);
  }
  for (const [key, rule] of Object.entries(schema.properties)) {
    if (!Object.hasOwn(material.properties, key)) fail(`${path}.properties.${key} is missing.`);
    properties[key] = validateParameter(material.properties[key], rule, `${path}.properties.${key}`);
  }
  return { type: material.type, properties };
}

function validateTransformSnapshot(transform, path) {
  if (!isPlainObject(transform)) fail(`${path} must be an object.`);
  const rotationOrder = assertString(transform.rotationOrder, `${path}.rotationOrder`, { maxLength: 3 });
  if (!ROTATION_ORDERS.has(rotationOrder)) fail(`${path}.rotationOrder is invalid.`);
  return {
    position: assertVector(transform.position, `${path}.position`),
    rotation: assertVector(transform.rotation, `${path}.rotation`),
    rotationOrder,
    scale: assertVector(transform.scale, `${path}.scale`),
    visible: assertBoolean(transform.visible, `${path}.visible`),
    castShadow: assertBoolean(transform.castShadow, `${path}.castShadow`),
    receiveShadow: assertBoolean(transform.receiveShadow, `${path}.receiveShadow`),
    renderOrder: assertInteger(transform.renderOrder, `${path}.renderOrder`, -Number.MAX_SAFE_INTEGER),
    frustumCulled: assertBoolean(transform.frustumCulled, `${path}.frustumCulled`),
  };
}

function validateNodeSnapshot(node, path, seenIds, depth) {
  if (!isPlainObject(node)) fail(`${path} must be an object.`);
  if (depth > MAX_DEPTH) fail('Snapshot hierarchy is too deep.');
  const id = assertString(node.id, `${path}.id`, { allowEmpty: false, maxLength: 200 });
  if (seenIds.has(id)) fail(`Duplicate object id "${id}" in snapshot.`);
  seenIds.add(id);
  if (!['mesh', 'group', 'object'].includes(node.type)) fail(`${path}.type is invalid.`);
  const name = assertString(node.name, `${path}.name`, { maxLength: 200 });
  const userData = cloneJsonSafe(node.userData, `${path}.userData`);
  const transform = validateTransformSnapshot(node.transform, `${path}.transform`);
  if (!Array.isArray(node.children)) fail(`${path}.children must be an array.`);
  const children = node.children.map((child, index) => validateNodeSnapshot(child, `${path}.children[${index}]`, seenIds, depth + 1));
  const validated = { id, type: node.type, name, userData, transform, children };
  if (node.type === 'mesh') {
    validated.geometry = validateGeometrySnapshot(node.geometry, `${path}.geometry`);
    validated.material = validateMaterialSnapshot(node.material, `${path}.material`);
  } else if (node.geometry !== undefined || node.material !== undefined) {
    fail(`${path} must not contain geometry or material.`);
  }
  return validated;
}

export function validateSnapshot(snapshot) {
  if (!isPlainObject(snapshot)) fail('Saved world must be a JSON object.');
  if (snapshot.format !== SNAPSHOT_FORMAT) fail('Saved world format is not recognized.');
  if (snapshot.version !== SNAPSHOT_VERSION) fail('Saved world version is not supported.');
  const savedAt = assertString(snapshot.savedAt, 'savedAt', { maxLength: 100 });
  if (!Array.isArray(snapshot.objects)) fail('Saved world objects must be an array.');
  const seenIds = new Set();
  const objects = snapshot.objects.map((node, index) => validateNodeSnapshot(node, `objects[${index}]`, seenIds, 0));
  if (seenIds.size > MAX_NODES) fail('Saved world contains too many objects.');
  return { format: SNAPSHOT_FORMAT, version: SNAPSHOT_VERSION, savedAt, objects };
}

function buildNode(node, disposables) {
  let object;
  if (node.type === 'mesh') {
    const geometrySchema = GEOMETRY_SCHEMAS[node.geometry.type];
    const materialSchema = MATERIAL_SCHEMAS[node.material.type];
    const geometry = new geometrySchema.constructor(...Object.keys(geometrySchema.parameters).map((key) => node.geometry.parameters[key]));
    const materialOptions = {};
    for (const [key, value] of Object.entries(node.material.properties)) {
      materialOptions[key] = MATERIAL_SCHEMAS[node.material.type].properties[key].kind === 'color' ? new THREE.Color(value) : value;
    }
    const material = new materialSchema.constructor(materialOptions);
    disposables.push(geometry, material);
    object = new THREE.Mesh(geometry, material);
  } else if (node.type === 'group') {
    object = new THREE.Group();
  } else {
    object = new THREE.Object3D();
  }
  object.uuid = node.id;
  object.name = node.name;
  object.userData = cloneJsonSafe(node.userData);
  object.position.fromArray(node.transform.position);
  object.rotation.order = node.transform.rotationOrder;
  object.rotation.set(node.transform.rotation[0], node.transform.rotation[1], node.transform.rotation[2]);
  object.scale.fromArray(node.transform.scale);
  object.visible = node.transform.visible;
  object.castShadow = node.transform.castShadow;
  object.receiveShadow = node.transform.receiveShadow;
  object.renderOrder = node.transform.renderOrder;
  object.frustumCulled = node.transform.frustumCulled;
  for (const child of node.children) object.add(buildNode(child, disposables));
  return object;
}

export function deserializeWorld(snapshot) {
  const validated = validateSnapshot(snapshot);
  const disposables = [];
  try {
    const objects = validated.objects.map((node) => buildNode(node, disposables));
    return { snapshot: validated, objects };
  } catch (error) {
    for (const disposable of disposables) disposable.dispose?.();
    throw error;
  }
}

export function countNodes(nodes) {
  return nodes.reduce((total, node) => total + 1 + countNodes(node.children || []), 0);
}
