import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw-world';
export const SNAPSHOT_FORMAT = 'vibe-draw-world';
export const SNAPSHOT_VERSION = 1;

export const LEGACY_STORAGE_KEYS = [
  'vibe-draw-world',
  'vibe-draw-world-v1',
  'vibe-draw-world-snapshot',
  'vibe-draw-scene-snapshot',
  'vibe-draw-saved-world',
  'vibe-draw-scene',
  'vibe-3d-world',
  'vibe-3d-code-world',
  'vibe-3d-code',
  'vibe3d-world',
  'vibe3d-world-snapshot',
  'vibeDrawWorld',
  'vibeDraw.world',
  'vibe-world-snapshot',
  'saved-world',
  'savedWorld',
  'world',
  'worldSnapshot'
];

const MAX_DEPTH = 32;
const MAX_NODES = 500;
const MAX_STRING_LENGTH = 4096;
const EULER_ORDERS = new Set(['XYZ', 'YZX', 'ZXY', 'XZY', 'YXZ', 'ZYX']);
const DROP = Symbol('drop');
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class SnapshotError extends Error {
  constructor(message, code = 'invalid') {
    super(message);
    this.name = 'SnapshotError';
    this.code = code;
  }
}

const geometryArg = (name, kind = 'number') => [name, kind];

export const GEOMETRY_DEFINITIONS = {
  BoxGeometry: { args: [geometryArg('width'), geometryArg('height'), geometryArg('depth'), geometryArg('widthSegments'), geometryArg('heightSegments'), geometryArg('depthSegments')] },
  SphereGeometry: { args: [geometryArg('radius'), geometryArg('widthSegments'), geometryArg('heightSegments'), geometryArg('phiStart'), geometryArg('phiLength'), geometryArg('thetaStart'), geometryArg('thetaLength')] },
  CylinderGeometry: { args: [geometryArg('radiusTop'), geometryArg('radiusBottom'), geometryArg('height'), geometryArg('radialSegments'), geometryArg('heightSegments'), geometryArg('openEnded', 'boolean'), geometryArg('thetaStart'), geometryArg('thetaLength')] },
  ConeGeometry: { args: [geometryArg('radius'), geometryArg('height'), geometryArg('radialSegments'), geometryArg('heightSegments'), geometryArg('openEnded', 'boolean'), geometryArg('thetaStart'), geometryArg('thetaLength')] },
  TorusGeometry: { args: [geometryArg('radius'), geometryArg('tube'), geometryArg('radialSegments'), geometryArg('tubularSegments'), geometryArg('arc')] },
  PlaneGeometry: { args: [geometryArg('width'), geometryArg('height'), geometryArg('widthSegments'), geometryArg('heightSegments')] },
  CircleGeometry: { args: [geometryArg('radius'), geometryArg('segments'), geometryArg('thetaStart'), geometryArg('thetaLength')] },
  RingGeometry: { args: [geometryArg('innerRadius'), geometryArg('outerRadius'), geometryArg('thetaSegments'), geometryArg('phiSegments'), geometryArg('thetaStart'), geometryArg('thetaLength')] },
  TetrahedronGeometry: { args: [geometryArg('radius'), geometryArg('detail')] },
  OctahedronGeometry: { args: [geometryArg('radius'), geometryArg('detail')] },
  DodecahedronGeometry: { args: [geometryArg('radius'), geometryArg('detail')] },
  IcosahedronGeometry: { args: [geometryArg('radius'), geometryArg('detail')] },
  CapsuleGeometry: { args: [geometryArg('radius'), geometryArg('length'), geometryArg('capSegments'), geometryArg('radialSegments')] }
};

export const MATERIAL_CLASSES = {
  MeshBasicMaterial: THREE.MeshBasicMaterial,
  MeshLambertMaterial: THREE.MeshLambertMaterial,
  MeshPhongMaterial: THREE.MeshPhongMaterial,
  MeshStandardMaterial: THREE.MeshStandardMaterial,
  MeshPhysicalMaterial: THREE.MeshPhysicalMaterial,
  MeshNormalMaterial: THREE.MeshNormalMaterial,
  MeshToonMaterial: THREE.MeshToonMaterial
};

const COLOR_MATERIAL_PROPERTIES = new Set(['color', 'emissive', 'specular', 'sheenColor', 'attenuationColor']);

export const MATERIAL_PROPERTY_KINDS = {
  color: 'color',
  emissive: 'color',
  specular: 'color',
  sheenColor: 'color',
  attenuationColor: 'color',
  name: 'string',
  opacity: 'number',
  transparent: 'boolean',
  alphaTest: 'number',
  side: 'number',
  wireframe: 'boolean',
  flatShading: 'boolean',
  metalness: 'number',
  roughness: 'number',
  emissiveIntensity: 'number',
  shininess: 'number',
  clearcoat: 'number',
  clearcoatRoughness: 'number',
  transmission: 'number',
  thickness: 'number',
  ior: 'number',
  reflectivity: 'number',
  sheen: 'number',
  sheenRoughness: 'number',
  vertexColors: 'boolean',
  depthWrite: 'boolean',
  depthTest: 'boolean',
  fog: 'boolean',
  toneMapped: 'boolean',
  visible: 'boolean'
};

const TEXTURE_PROPERTIES = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap',
  'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'clearcoatMap',
  'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap',
  'transmissionMap', 'thicknessMap', 'iridescenceMap', 'gradientMap', 'matcap'
];

function unsupported(message) {
  return new SnapshotError(message, 'unsupported');
}

function invalid(message) {
  return new SnapshotError(`Saved world is invalid: ${message}`, 'invalid');
}

function corrupt(message) {
  return new SnapshotError(`Saved world is corrupt: ${message}`, 'corrupt');
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function colorToHex(color) {
  return color.getHexString();
}

function colorFromHex(value, path) {
  if (typeof value !== 'string' || !/^[0-9a-f]{6}$/i.test(value)) {
    throw invalid(`${path} must be a six-digit hex color.`);
  }
  return new THREE.Color(`#${value}`);
}

function finiteArray(values, length, path) {
  if (!Array.isArray(values) || values.length !== length) {
    throw invalid(`${path} must be an array of ${length} finite numbers.`);
  }
  return values.map((value, index) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw invalid(`${path}[${index}] must be a finite number.`);
    }
    return value;
  });
}

function jsonSafe(value, path, ancestors, strict = false) {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    if (strict) throw unsupported(`${path} contains a non-JSON value.`);
    return DROP;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw unsupported(`${path} contains a non-finite number.`);
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LENGTH) throw unsupported(`${path} is too large to serialize.`);
    return value;
  }
  if (typeof value === 'bigint') throw unsupported(`${path} contains a BigInt.`);
  if (ancestors.has(value)) throw unsupported(`${path} contains a circular reference.`);

  if (value instanceof Date) return Number.isNaN(value.getTime()) ? DROP : value.toISOString();
  if (value.isColor === true) return `#${colorToHex(value)}`;
  if (value.isVector2 === true) return [value.x, value.y];
  if (value.isVector3 === true) return [value.x, value.y, value.z];
  if (value.isVector4 === true) return [value.x, value.y, value.z, value.w];
  if (value.isQuaternion === true) return [value.x, value.y, value.z, value.w];
  if (value.isEuler === true) return { x: value.x, y: value.y, z: value.z, order: value.order };
  if (value.isMatrix3 === true || value.isMatrix4 === true) return value.toArray();

  if (
    value.isObject3D === true || value.isMaterial === true || value.isTexture === true ||
    value.isBufferGeometry === true || value.isBufferAttribute === true ||
    value instanceof Map || value instanceof Set || value instanceof ArrayBuffer
  ) {
    throw unsupported(`${path} contains an unsupported Three.js or collection value.`);
  }

  if (Array.isArray(value)) {
    ancestors.add(value);
    const result = [];
    for (let index = 0; index < value.length; index += 1) {
      const item = jsonSafe(value[index], `${path}[${index}]`, ancestors, strict);
      result.push(item === DROP ? null : item);
    }
    ancestors.delete(value);
    return result;
  }

  if (!isPlainObject(value)) {
    throw unsupported(`${path} contains an unsupported object.`);
  }

  ancestors.add(value);
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (BLOCKED_KEYS.has(key)) {
      if (strict) throw unsupported(`${path}.${key} is not allowed.`);
      continue;
    }
    if (typeof item === 'string' && item.length > MAX_STRING_LENGTH) {
      throw unsupported(`${path}.${key} is too large to serialize.`);
    }
    const safe = jsonSafe(item, `${path}.${key}`, ancestors, strict);
    if (safe !== DROP) result[key] = safe;
  }
  ancestors.delete(value);
  return result;
}

function sanitizeUserData(userData, path) {
  if (userData === undefined || userData === null) return {};
  if (!isPlainObject(userData)) throw unsupported(`${path} must be a plain object.`);
  const result = jsonSafe(userData, path, new Set(), false);
  if (!isPlainObject(result)) throw unsupported(`${path} must be a plain object.`);
  return result;
}

function sanitizeParameters(parameters, path) {
  if (!isPlainObject(parameters)) throw unsupported(`${path} must be a JSON-serializable object.`);
  const result = jsonSafe(parameters, path, new Set(), true);
  if (!isPlainObject(result)) throw unsupported(`${path} must be a JSON-serializable object.`);
  if (Object.prototype.hasOwnProperty.call(result, 'objectId')) {
    throw unsupported(`${path} must contain values, not an objectId reference.`);
  }
  return result;
}

function objectKind(object) {
  if (!object || object.isObject3D !== true) return null;
  if (object.constructor === THREE.Mesh && !object.isInstancedMesh && !object.isSkinnedMesh) return 'mesh';
  if (object.constructor === THREE.Group) return 'group';
  if (object.constructor === THREE.Object3D && !object.isTransformControls) return 'object';
  return null;
}

function serializeMaterial(material, path) {
  if (!material || material.isMaterial !== true) {
    throw unsupported(`${path} is missing or is not a Three.js material.`);
  }
  const type = material.type;
  if (!Object.prototype.hasOwnProperty.call(MATERIAL_CLASSES, type)) {
    throw unsupported(`${path} uses unsupported material type "${type}".`);
  }
  for (const property of TEXTURE_PROPERTIES) {
    if (material[property] != null) {
      throw unsupported(`${path}.${property} contains a texture that cannot be serialized offline.`);
    }
  }

  const parameters = {};
  for (const [property, kind] of Object.entries(MATERIAL_PROPERTY_KINDS)) {
    const value = material[property];
    if (value === undefined || value === null) continue;
    if (kind === 'color') {
      if (!value.isColor) throw unsupported(`${path}.${property} is not a Three.js color.`);
      parameters[property] = colorToHex(value);
    } else if (typeof value === kind && (kind !== 'number' || Number.isFinite(value))) {
      parameters[property] = value;
    } else {
      throw unsupported(`${path}.${property} is not a JSON-safe ${kind}.`);
    }
  }

  const color = material.color?.isColor ? colorToHex(material.color) : (parameters.color || 'ffffff');
  return { type, color, parameters };
}

function validateMaterialData(data, path) {
  if (!isPlainObject(data)) throw invalid(`${path} must be an object.`);
  if (typeof data.type !== 'string' || !Object.prototype.hasOwnProperty.call(MATERIAL_CLASSES, data.type)) {
    throw invalid(`${path}.type "${data.type}" is not supported.`);
  }
  if (typeof data.color !== 'string' || !/^[0-9a-f]{6}$/i.test(data.color)) {
    throw invalid(`${path}.color must be a six-digit hex string.`);
  }
  if (!isPlainObject(data.parameters)) throw invalid(`${path}.parameters must be an object.`);

  for (const [property, value] of Object.entries(data.parameters)) {
    if (!Object.prototype.hasOwnProperty.call(MATERIAL_PROPERTY_KINDS, property)) {
      throw invalid(`${path}.parameters.${property} is not an allowed material property.`);
    }
    const kind = MATERIAL_PROPERTY_KINDS[property];
    if (kind === 'color') {
      if (typeof value !== 'string' || !/^[0-9a-f]{6}$/i.test(value)) {
        throw invalid(`${path}.parameters.${property} must be a six-digit hex string.`);
      }
    } else if (typeof value !== kind || (kind === 'number' && !Number.isFinite(value))) {
      throw invalid(`${path}.parameters.${property} must be a ${kind}.`);
    }
  }
  if (data.parameters.color !== undefined && data.parameters.color.toLowerCase() !== data.color.toLowerCase()) {
    throw invalid(`${path}.parameters.color does not match ${path}.color.`);
  }
}

function buildMaterial(data) {
  const parameters = {};
  for (const [property, value] of Object.entries(data.parameters)) {
    parameters[property] = COLOR_MATERIAL_PROPERTIES.has(property)
      ? colorFromHex(value, `material.parameters.${property}`)
      : value;
  }
  const MaterialClass = MATERIAL_CLASSES[data.type];
  return new MaterialClass(parameters);
}

function serializeGeometry(geometry, path) {
  if (!geometry || geometry.isBufferGeometry !== true) {
    throw unsupported(`${path} is missing or is not a buffer geometry.`);
  }
  if (!Object.prototype.hasOwnProperty.call(GEOMETRY_DEFINITIONS, geometry.type)) {
    throw unsupported(`${path} uses unsupported geometry type "${geometry.type}".`);
  }
  const definition = GEOMETRY_DEFINITIONS[geometry.type];

  const parameters = sanitizeParameters(geometry.parameters || {}, `${path}.parameters`);
  const allowed = new Set(definition.args.map(([name]) => name));
  for (const [name, kind] of definition.args) {
    if (typeof parameters[name] !== kind || (kind === 'number' && !Number.isFinite(parameters[name]))) {
      throw unsupported(`${path}.parameters.${name} must be a finite ${kind}.`);
    }
  }
  for (const name of Object.keys(parameters)) {
    if (!allowed.has(name)) throw unsupported(`${path}.parameters.${name} is not a primitive geometry parameter.`);
  }
  return { type: geometry.type, parameters };
}

function validateGeometryData(data, path) {
  if (!isPlainObject(data)) throw invalid(`${path} must be an object.`);
  if (typeof data.type !== 'string' || !Object.prototype.hasOwnProperty.call(GEOMETRY_DEFINITIONS, data.type)) {
    throw invalid(`${path}.type "${data.type}" is not supported.`);
  }
  const definition = GEOMETRY_DEFINITIONS[data.type];
  if (!isPlainObject(data.parameters)) throw invalid(`${path}.parameters must be an object.`);

  const allowed = new Set(definition.args.map(([name]) => name));
  for (const [name, kind] of definition.args) {
    const value = data.parameters[name];
    if (typeof value !== kind || (kind === 'number' && !Number.isFinite(value))) {
      throw invalid(`${path}.parameters.${name} must be a finite ${kind}.`);
    }
  }
  for (const name of Object.keys(data.parameters)) {
    if (!allowed.has(name)) throw invalid(`${path}.parameters.${name} is not a primitive geometry parameter.`);
  }
}

function buildGeometry(data) {
  const definition = GEOMETRY_DEFINITIONS[data.type];
  const GeometryClass = THREE[data.type];
  if (typeof GeometryClass !== 'function') throw invalid(`geometry type "${data.type}" is unavailable.`);
  const args = definition.args.map(([name]) => data.parameters[name]);
  try {
    return new GeometryClass(...args);
  } catch (error) {
    throw invalid(`geometry "${data.type}" could not be rebuilt (${error.message}).`);
  }
}

function transformData(object, path) {
  const position = [object.position.x, object.position.y, object.position.z];
  const rotation = [object.rotation.x, object.rotation.y, object.rotation.z];
  const scale = [object.scale.x, object.scale.y, object.scale.z];
  for (const [name, values] of Object.entries({ position, rotation, scale })) {
    for (const value of values) {
      if (!Number.isFinite(value)) throw unsupported(`${path}.${name} contains a non-finite number.`);
    }
  }
  return {
    position,
    rotation,
    rotationOrder: object.rotation.order,
    quaternion: [object.quaternion.x, object.quaternion.y, object.quaternion.z, object.quaternion.w],
    scale
  };
}

function serializeObject(object, context) {
  const { ids, depth, path, nodeCount } = context;
  if (depth > MAX_DEPTH) throw unsupported(`${path} exceeds the maximum hierarchy depth.`);
  if (nodeCount.value >= MAX_NODES) throw unsupported(`The world exceeds ${MAX_NODES} objects.`);
  nodeCount.value += 1;

  const type = objectKind(object);
  if (!type) {
    const name = object?.name || object?.type || 'unknown';
    throw unsupported(`${path} has unsupported object type "${name}". Only primitive meshes, groups, and Object3D hierarchies can be saved.`);
  }

  const id = typeof object.userData?.id === 'string' && object.userData.id
    ? object.userData.id
    : object.uuid;
  if (ids.has(id)) throw unsupported(`${path} has duplicate ID "${id}".`);
  ids.add(id);

  const name = typeof object.userData?.name === 'string' && object.userData.name
    ? object.userData.name
    : (object.name || `Object ${id.slice(0, 8)}`);
  const userData = sanitizeUserData({
    ...(isPlainObject(object.userData) ? object.userData : {}),
    id,
    name,
    isUserCreated: true
  }, `${path}.userData`);

  const result = {
    id,
    uuid: object.uuid,
    type,
    name,
    ...transformData(object, path),
    visible: Boolean(object.visible),
    castShadow: Boolean(object.castShadow),
    receiveShadow: Boolean(object.receiveShadow),
    userData,
    children: []
  };

  if (type === 'mesh') {
    result.geometry = serializeGeometry(object.geometry, `${path}.geometry`);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.length === 0) throw unsupported(`${path} has no material.`);
    const serializedMaterials = materials.map((material, index) => (
      serializeMaterial(material, `${path}.material${materials.length > 1 ? `[${index}]` : ''}`)
    ));
    result.material = serializedMaterials[0];
    if (serializedMaterials.length > 1) result.materials = serializedMaterials;
  }

  for (let index = 0; index < object.children.length; index += 1) {
    result.children.push(serializeObject(object.children[index], {
      ...context,
      depth: depth + 1,
      path: `${path}.children[${index}]`
    }));
  }
  return result;
}

function countSerializedNodes(objects) {
  let count = 0;
  const visit = (node) => {
    count += 1;
    node.children?.forEach(visit);
  };
  objects.forEach(visit);
  return count;
}

export function createSnapshot(roots = [], options = {}) {
  const rootList = Array.from(roots || []);
  const context = { ids: new Set(), depth: 0, path: 'objects', nodeCount: { value: 0 } };
  const objects = rootList.map((root, index) => serializeObject(root, {
    ...context,
    path: `objects[${index}]`
  }));
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    savedAt: typeof options.savedAt === 'string' ? options.savedAt : new Date().toISOString(),
    objectCount: countSerializedNodes(objects),
    objects
  };
}

export function serializeObjectToData(object) {
  return serializeObject(object, { ids: new Set(), depth: 0, path: 'object', nodeCount: { value: 0 } });
}

function validateSafeJson(value, path) {
  return jsonSafe(value, path, new Set(), true);
}

function validateObjectData(data, context) {
  const { ids, depth, path, nodeCount } = context;
  if (depth > MAX_DEPTH) throw invalid(`${path} exceeds the maximum hierarchy depth.`);
  if (nodeCount.value >= MAX_NODES) throw invalid(`The world exceeds ${MAX_NODES} objects.`);
  nodeCount.value += 1;
  if (!isPlainObject(data)) throw invalid(`${path} must be an object.`);
  if (typeof data.id !== 'string' || !data.id) throw invalid(`${path}.id must be a non-empty string.`);
  if (ids.has(data.id)) throw invalid(`${path}.id "${data.id}" is duplicated.`);
  ids.add(data.id);
  if (data.uuid !== undefined && typeof data.uuid !== 'string') throw invalid(`${path}.uuid must be a string.`);
  if (typeof data.name !== 'string') throw invalid(`${path}.name must be a string.`);
  if (!['mesh', 'group', 'object'].includes(data.type)) throw invalid(`${path}.type "${data.type}" is not supported.`);

  finiteArray(data.position, 3, `${path}.position`);
  finiteArray(data.rotation, 3, `${path}.rotation`);
  finiteArray(data.scale, 3, `${path}.scale`);
  if (data.rotationOrder !== undefined && !EULER_ORDERS.has(data.rotationOrder)) {
    throw invalid(`${path}.rotationOrder must be a supported Euler order.`);
  }
  if (data.quaternion !== undefined) finiteArray(data.quaternion, 4, `${path}.quaternion`);
  for (const property of ['visible', 'castShadow', 'receiveShadow']) {
    if (data[property] !== undefined && typeof data[property] !== 'boolean') {
      throw invalid(`${path}.${property} must be a boolean.`);
    }
  }
  if (!isPlainObject(data.userData)) throw invalid(`${path}.userData must be a plain object.`);
  validateSafeJson(data.userData, `${path}.userData`);
  if (data.userData.id !== undefined && data.userData.id !== data.id) {
    throw invalid(`${path}.userData.id does not match ${path}.id.`);
  }
  if (data.children !== undefined && !Array.isArray(data.children)) {
    throw invalid(`${path}.children must be an array.`);
  }

  if (data.type === 'mesh') {
    validateGeometryData(data.geometry, `${path}.geometry`);
    if (!isPlainObject(data.material)) throw invalid(`${path}.material must be an object.`);
    validateMaterialData(data.material, `${path}.material`);
    if (data.materials !== undefined) {
      if (!Array.isArray(data.materials) || data.materials.length < 1) {
        throw invalid(`${path}.materials must be a non-empty array.`);
      }
      data.materials.forEach((material, index) => validateMaterialData(material, `${path}.materials[${index}]`));
      if (JSON.stringify(data.materials[0]) !== JSON.stringify(data.material)) {
        throw invalid(`${path}.materials[0] must equal ${path}.material.`);
      }
    }
  } else {
    if (data.geometry !== undefined || data.material !== undefined || data.materials !== undefined) {
      throw invalid(`${path} is a ${data.type} and cannot contain geometry or material data.`);
    }
  }

  for (let index = 0; index < (data.children || []).length; index += 1) {
    validateObjectData(data.children[index], {
      ...context,
      depth: depth + 1,
      path: `${path}.children[${index}]`
    });
  }
}

export function validateSnapshot(snapshot) {
  if (!isPlainObject(snapshot)) throw invalid('the snapshot root must be an object.');
  if (snapshot.format !== SNAPSHOT_FORMAT) throw invalid(`format must be "${SNAPSHOT_FORMAT}".`);
  if (snapshot.version !== SNAPSHOT_VERSION) throw invalid(`version must be ${SNAPSHOT_VERSION}.`);
  if (snapshot.savedAt !== undefined && typeof snapshot.savedAt !== 'string') throw invalid('savedAt must be a string.');
  if (!Array.isArray(snapshot.objects)) throw invalid('objects must be an array.');
  if (snapshot.objects.length > MAX_NODES) throw invalid(`objects exceeds ${MAX_NODES} root objects.`);

  const context = { ids: new Set(), depth: 0, path: 'objects', nodeCount: { value: 0 } };
  snapshot.objects.forEach((object, index) => validateObjectData(object, {
    ...context,
    path: `objects[${index}]`
  }));
  if (snapshot.objectCount !== undefined && snapshot.objectCount !== context.nodeCount.value) {
    throw invalid('objectCount does not match the serialized hierarchy.');
  }
  return snapshot;
}

function buildObject(data) {
  let object;
  if (data.type === 'mesh') {
    const geometry = buildGeometry(data.geometry);
    const materialData = data.materials || [data.material];
    const materials = materialData.map(buildMaterial);
    object = new THREE.Mesh(geometry, materials.length === 1 ? materials[0] : materials);
  } else if (data.type === 'group') {
    object = new THREE.Group();
  } else {
    object = new THREE.Object3D();
  }

  object.uuid = data.uuid || data.id;
  object.name = data.name;
  object.position.fromArray(data.position);
  object.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2], data.rotationOrder || 'XYZ');
  object.scale.fromArray(data.scale);
  object.visible = data.visible !== false;
  object.castShadow = Boolean(data.castShadow);
  object.receiveShadow = Boolean(data.receiveShadow);
  object.userData = { ...data.userData, id: data.id, name: data.name, isUserCreated: true };

  for (const child of data.children || []) object.add(buildObject(child));
  return object;
}

export function buildSnapshotObjects(snapshot) {
  validateSnapshot(snapshot);
  try {
    return snapshot.objects.map(buildObject);
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw invalid(`objects could not be rebuilt (${error.message}).`);
  }
}

export function disposeObjectTree(root) {
  const geometries = new Set();
  const materials = new Set();
  root?.traverse((object) => {
    if (object.geometry?.dispose) geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach((material) => {
      if (material?.dispose) materials.add(material);
    });
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

function getStorage(storage) {
  const target = storage || globalThis.localStorage;
  if (!target) throw new SnapshotError('Local storage is unavailable in this browser.', 'storage');
  return target;
}

function isSnapshotKey(key) {
  return /world|snapshot/i.test(key) && /vibe|draw|3d|scene|saved/i.test(key);
}

function presentKeys(storage) {
  const keys = new Set();
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      if (storage.getItem(key) !== null) keys.add(key);
    } catch (error) {
      throw new SnapshotError(`Local storage could not be read (${error.message}).`, 'storage');
    }
  }
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key && isSnapshotKey(key) && storage.getItem(key) !== null) keys.add(key);
  }
  return [...keys];
}

export function readSnapshot(storage) {
  const target = getStorage(storage);
  let keys;
  try {
    keys = presentKeys(target);
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError(`Local storage could not be read (${error.message}).`, 'storage');
  }
  if (keys.length === 0) return null;

  const key = keys.includes(STORAGE_KEY) ? STORAGE_KEY : keys[0];
  let raw;
  try {
    raw = target.getItem(key);
  } catch (error) {
    throw new SnapshotError(`Local storage could not be read (${error.message}).`, 'storage');
  }
  if (raw === null) return null;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw corrupt(`invalid JSON in "${key}". The current scene was left unchanged.`);
  }
  try {
    validateSnapshot(parsed);
  } catch (error) {
    if (error instanceof SnapshotError) {
      throw corrupt(`${error.message.replace(/^Saved world is invalid: /, '')} The current scene was left unchanged.`);
    }
    throw corrupt('the snapshot could not be validated. The current scene was left unchanged.');
  }
  return { key, snapshot: parsed, raw };
}

export function writeSnapshot(snapshot, storage) {
  const target = getStorage(storage);
  validateSnapshot(snapshot);
  let raw;
  try {
    raw = JSON.stringify(snapshot);
  } catch (error) {
    throw new SnapshotError(`The world could not be serialized (${error.message}).`, 'storage');
  }
  try {
    target.setItem(STORAGE_KEY, raw);
  } catch (error) {
    throw new SnapshotError(`The world could not be written to local storage (${error.message}).`, 'storage');
  }
  return { key: STORAGE_KEY, snapshot, raw };
}

export function clearSnapshot(storage) {
  const target = getStorage(storage);
  let keys;
  try {
    keys = presentKeys(target);
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError(`Local storage could not be read (${error.message}).`, 'storage');
  }
  let removed = 0;
  for (const key of keys) {
    try {
      target.removeItem(key);
      removed += 1;
    } catch (error) {
      throw new SnapshotError(`Local storage could not be cleared (${error.message}).`, 'storage');
    }
  }
  return removed;
}

export const persistence = {
  STORAGE_KEY,
  SNAPSHOT_FORMAT,
  SNAPSHOT_VERSION,
  GEOMETRY_DEFINITIONS,
  MATERIAL_CLASSES,
  MATERIAL_PROPERTY_KINDS,
  SnapshotError,
  createSnapshot,
  serializeObjectToData,
  validateSnapshot,
  buildSnapshotObjects,
  disposeObjectTree,
  readSnapshot,
  writeSnapshot,
  clearSnapshot
};
