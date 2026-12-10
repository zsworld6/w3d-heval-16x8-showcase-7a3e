import * as THREE from 'three';

export const WORLD_STORAGE_KEY = 'vibe-draw.world.v1';
export const WORLD_FORMAT = 'vibe-draw-world';
export const WORLD_VERSION = 1;

const MAX_SNAPSHOT_LENGTH = 8_000_000;
const MAX_NODES = 2_000;
const MAX_DEPTH = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ROTATION_ORDERS = new Set(['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY']);

export class WorldPersistenceError extends Error {
  constructor(message, code = 'WORLD_PERSISTENCE_ERROR') {
    super(message);
    this.name = 'WorldPersistenceError';
    this.code = code;
  }
}

const numberField = (minimum = -1_000_000, maximum = 1_000_000) => ({ kind: 'number', minimum, maximum });
const integerField = (minimum = 0, maximum = 4096) => ({ kind: 'integer', minimum, maximum });
const booleanField = { kind: 'boolean' };

const GEOMETRY_DEFINITIONS = {
  BoxGeometry: {
    constructor: THREE.BoxGeometry,
    fields: {
      width: numberField(0), height: numberField(0), depth: numberField(0),
      widthSegments: integerField(1), heightSegments: integerField(1), depthSegments: integerField(1),
    },
  },
  PlaneGeometry: {
    constructor: THREE.PlaneGeometry,
    fields: {
      width: numberField(0), height: numberField(0),
      widthSegments: integerField(1), heightSegments: integerField(1),
    },
  },
  SphereGeometry: {
    constructor: THREE.SphereGeometry,
    fields: {
      radius: numberField(0), widthSegments: integerField(3), heightSegments: integerField(2),
      phiStart: numberField(), phiLength: numberField(0), thetaStart: numberField(), thetaLength: numberField(0),
    },
  },
  CylinderGeometry: {
    constructor: THREE.CylinderGeometry,
    fields: {
      radiusTop: numberField(0), radiusBottom: numberField(0), height: numberField(0),
      radialSegments: integerField(3), heightSegments: integerField(1), openEnded: booleanField,
      thetaStart: numberField(), thetaLength: numberField(0),
    },
  },
  ConeGeometry: {
    constructor: THREE.ConeGeometry,
    fields: {
      radius: numberField(0), height: numberField(0), radialSegments: integerField(3),
      heightSegments: integerField(1), openEnded: booleanField,
      thetaStart: numberField(), thetaLength: numberField(0),
    },
  },
  CircleGeometry: {
    constructor: THREE.CircleGeometry,
    fields: {
      radius: numberField(0), segments: integerField(3), thetaStart: numberField(), thetaLength: numberField(0),
    },
  },
  RingGeometry: {
    constructor: THREE.RingGeometry,
    fields: {
      innerRadius: numberField(0), outerRadius: numberField(0), thetaSegments: integerField(3),
      phiSegments: integerField(1), thetaStart: numberField(), thetaLength: numberField(0),
    },
  },
  TorusGeometry: {
    constructor: THREE.TorusGeometry,
    fields: {
      radius: numberField(0), tube: numberField(0), radialSegments: integerField(2),
      tubularSegments: integerField(3), arc: numberField(0),
    },
  },
  TorusKnotGeometry: {
    constructor: THREE.TorusKnotGeometry,
    fields: {
      radius: numberField(0), tube: numberField(0), tubularSegments: integerField(3),
      radialSegments: integerField(2), p: integerField(1, 128), q: integerField(1, 128),
    },
  },
  CapsuleGeometry: {
    constructor: THREE.CapsuleGeometry,
    fields: {
      radius: numberField(0), length: numberField(0), capSegments: integerField(1), radialSegments: integerField(3),
    },
  },
  IcosahedronGeometry: {
    constructor: THREE.IcosahedronGeometry,
    fields: { radius: numberField(0), detail: integerField(0, 32) },
  },
  OctahedronGeometry: {
    constructor: THREE.OctahedronGeometry,
    fields: { radius: numberField(0), detail: integerField(0, 32) },
  },
  TetrahedronGeometry: {
    constructor: THREE.TetrahedronGeometry,
    fields: { radius: numberField(0), detail: integerField(0, 32) },
  },
  DodecahedronGeometry: {
    constructor: THREE.DodecahedronGeometry,
    fields: { radius: numberField(0), detail: integerField(0, 32) },
  },
};

const COMMON_MATERIAL_NUMBERS = {
  opacity: numberField(0, 1),
  alphaTest: numberField(0, 1),
};

const COMMON_MATERIAL_BOOLEANS = [
  'transparent', 'depthWrite', 'depthTest', 'visible', 'colorWrite', 'vertexColors',
  'premultipliedAlpha', 'dithering',
];

const TEXTURE_FIELDS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'normalMap', 'displacementMap', 'roughnessMap',
  'metalnessMap', 'emissiveMap', 'envMap', 'lightMap', 'specularMap', 'gradientMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'iridescenceMap',
  'iridescenceThicknessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap',
  'thicknessMap', 'specularIntensityMap', 'specularColorMap', 'anisotropyMap', 'matcap',
];

const MATERIAL_DEFINITIONS = {
  MeshBasicMaterial: {
    constructor: THREE.MeshBasicMaterial,
    colors: ['color'],
    numbers: {},
    booleans: ['wireframe', 'fog'],
    vectors: {},
  },
  MeshStandardMaterial: {
    constructor: THREE.MeshStandardMaterial,
    colors: ['color', 'emissive'],
    numbers: {
      roughness: numberField(0, 1), metalness: numberField(0, 1), emissiveIntensity: numberField(0),
      envMapIntensity: numberField(0), lightMapIntensity: numberField(0), aoMapIntensity: numberField(0),
      bumpScale: numberField(), displacementScale: numberField(), displacementBias: numberField(),
    },
    booleans: ['wireframe', 'flatShading', 'fog'],
    vectors: { normalScale: 2 },
  },
  MeshPhysicalMaterial: {
    constructor: THREE.MeshPhysicalMaterial,
    colors: ['color', 'emissive', 'attenuationColor', 'sheenColor', 'specularColor'],
    numbers: {
      roughness: numberField(0, 1), metalness: numberField(0, 1), emissiveIntensity: numberField(0),
      envMapIntensity: numberField(0), lightMapIntensity: numberField(0), aoMapIntensity: numberField(0),
      bumpScale: numberField(), displacementScale: numberField(), displacementBias: numberField(),
      clearcoat: numberField(0, 1), clearcoatRoughness: numberField(0, 1), ior: numberField(1, 2.333),
      sheen: numberField(0, 1), sheenRoughness: numberField(0, 1), transmission: numberField(0, 1),
      thickness: numberField(0), attenuationDistance: numberField(0), specularIntensity: numberField(0, 1),
      anisotropy: numberField(0, 1), anisotropyRotation: numberField(), iridescence: numberField(0, 1),
      iridescenceIOR: numberField(1, 2.333),
    },
    booleans: ['wireframe', 'flatShading', 'fog'],
    vectors: { normalScale: 2, clearcoatNormalScale: 2, iridescenceThicknessRange: 2 },
  },
  MeshLambertMaterial: {
    constructor: THREE.MeshLambertMaterial,
    colors: ['color', 'emissive'],
    numbers: {
      emissiveIntensity: numberField(0), envMapIntensity: numberField(0), lightMapIntensity: numberField(0),
      aoMapIntensity: numberField(0), bumpScale: numberField(), displacementScale: numberField(), displacementBias: numberField(),
    },
    booleans: ['wireframe', 'flatShading', 'fog'],
    vectors: { normalScale: 2 },
  },
  MeshPhongMaterial: {
    constructor: THREE.MeshPhongMaterial,
    colors: ['color', 'emissive', 'specular'],
    numbers: {
      shininess: numberField(0), emissiveIntensity: numberField(0), envMapIntensity: numberField(0),
      lightMapIntensity: numberField(0), aoMapIntensity: numberField(0), bumpScale: numberField(),
      displacementScale: numberField(), displacementBias: numberField(),
    },
    booleans: ['wireframe', 'flatShading', 'fog'],
    vectors: { normalScale: 2 },
  },
  MeshNormalMaterial: {
    constructor: THREE.MeshNormalMaterial,
    colors: [],
    numbers: { bumpScale: numberField(), displacementScale: numberField(), displacementBias: numberField() },
    booleans: ['wireframe', 'flatShading', 'fog'],
    vectors: { normalScale: 2 },
  },
};

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function cloneJsonSafe(value, path = 'userData', ancestors = new Set(), depth = 0) {
  if (depth > MAX_DEPTH) throw new WorldPersistenceError(`${path} is nested too deeply.`, 'INVALID_USER_DATA');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new WorldPersistenceError(`${path} contains a non-finite number.`, 'INVALID_USER_DATA');
    return value;
  }
  if (typeof value === 'bigint') throw new WorldPersistenceError(`${path} contains a bigint, which is not JSON-safe.`, 'INVALID_USER_DATA');
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value !== 'object') throw new WorldPersistenceError(`${path} contains an unsupported value.`, 'INVALID_USER_DATA');
  if (ancestors.has(value)) throw new WorldPersistenceError(`${path} contains a circular reference.`, 'INVALID_USER_DATA');

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry, index) => {
        const cloned = cloneJsonSafe(entry, `${path}[${index}]`, ancestors, depth + 1);
        return cloned === undefined ? null : cloned;
      });
    }
    if (!isPlainObject(value)) {
      throw new WorldPersistenceError(`${path} must contain only plain objects and arrays.`, 'INVALID_USER_DATA');
    }
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) throw new WorldPersistenceError(`${path} contains a reserved key.`, 'INVALID_USER_DATA');
      const cloned = cloneJsonSafe(entry, `${path}.${key}`, ancestors, depth + 1);
      if (cloned !== undefined) result[key] = cloned;
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

function serializeMaterial(material, path) {
  if (!material?.isMaterial) throw new WorldPersistenceError(`${path} is not a material.`, 'UNSUPPORTED_MATERIAL');
  const definition = MATERIAL_DEFINITIONS[material.type];
  if (!definition) throw new WorldPersistenceError(`${path} uses unsupported material ${material.type || 'Unknown'}.`, 'UNSUPPORTED_MATERIAL');
  for (const field of TEXTURE_FIELDS) {
    if (material[field]) {
      throw new WorldPersistenceError(`${path} uses texture maps, which are not supported in local snapshots.`, 'UNSUPPORTED_MATERIAL');
    }
  }

  const result = {
    type: material.type,
    name: material.name || '',
    side: material.side,
    blending: material.blending,
    userData: cloneJsonSafe(material.userData || {}, `${path}.userData`),
  };

  for (const [field, rule] of Object.entries({ ...COMMON_MATERIAL_NUMBERS, ...definition.numbers })) {
    if (!(field in material)) continue;
    if (field === 'attenuationDistance' && material[field] === Infinity) continue;
    if (typeof material[field] !== 'number' || !Number.isFinite(material[field])) {
      throw new WorldPersistenceError(`${path}.${field} must be finite.`, 'INVALID_MATERIAL');
    }
    if (material[field] < rule.minimum || material[field] > rule.maximum) {
      throw new WorldPersistenceError(`${path}.${field} is outside the supported range.`, 'INVALID_MATERIAL');
    }
    result[field] = material[field];
  }
  for (const field of [...COMMON_MATERIAL_BOOLEANS, ...definition.booleans]) {
    if (field in material) {
      if (typeof material[field] !== 'boolean') throw new WorldPersistenceError(`${path}.${field} must be a boolean.`, 'INVALID_MATERIAL');
      result[field] = material[field];
    }
  }
  for (const field of definition.colors) {
    if (!material[field]?.isColor) throw new WorldPersistenceError(`${path}.${field} is not a color.`, 'INVALID_MATERIAL');
    result[field] = `#${material[field].getHexString()}`;
  }
  for (const [field, size] of Object.entries(definition.vectors)) {
    const vector = material[field];
    if (!vector || !Number.isFinite(vector.x) || !Number.isFinite(vector.y)) {
      if (!Array.isArray(vector) || vector.length !== size || !vector.every(Number.isFinite)) {
        throw new WorldPersistenceError(`${path}.${field} is invalid.`, 'INVALID_MATERIAL');
      }
      result[field] = [...vector];
    } else {
      result[field] = [vector.x, vector.y];
    }
  }
  if (!Number.isInteger(result.side) || result.side < 0 || result.side > 2) {
    throw new WorldPersistenceError(`${path}.side is invalid.`, 'INVALID_MATERIAL');
  }
  if (!Number.isInteger(result.blending) || result.blending < 0 || result.blending > 5) {
    throw new WorldPersistenceError(`${path}.blending is invalid.`, 'INVALID_MATERIAL');
  }
  return result;
}

function serializeNode(object, path, ancestors) {
  if (!object?.isObject3D) throw new WorldPersistenceError(`${path} is not an Object3D.`, 'UNSUPPORTED_OBJECT');
  if (ancestors.has(object)) throw new WorldPersistenceError(`${path} contains a circular hierarchy.`, 'UNSUPPORTED_OBJECT');
  if (!['Mesh', 'Group', 'Object3D'].includes(object.type)) {
    throw new WorldPersistenceError(`${path} (${object.name || object.type || 'unnamed'}) is unsupported. Only meshes, groups, and Object3D hierarchies can be saved.`, 'UNSUPPORTED_OBJECT');
  }
  if (!Array.isArray(object.children)) throw new WorldPersistenceError(`${path} has an invalid hierarchy.`, 'UNSUPPORTED_OBJECT');

  ancestors.add(object);
  try {
    const id = typeof object.userData?.id === 'string' && object.userData.id ? object.userData.id : object.uuid;
    const name = object.name || object.userData?.name || object.type;
    if (typeof id !== 'string' || !id) throw new WorldPersistenceError(`${path} has no stable ID.`, 'INVALID_OBJECT');
    if (typeof name !== 'string') throw new WorldPersistenceError(`${path} has an invalid name.`, 'INVALID_OBJECT');
    const transformValues = [...object.position.toArray(), ...object.rotation.toArray().slice(0, 3), ...object.scale.toArray()];
    if (!transformValues.every(Number.isFinite)) throw new WorldPersistenceError(`${path} has a non-finite transform.`, 'INVALID_OBJECT');
    const userData = cloneJsonSafe(object.userData || {}, `${path}.userData`);
    userData.id = id;
    userData.name = name;

    const result = {
      id,
      type: object.type,
      name,
      userData,
      position: object.position.toArray(),
      rotation: object.rotation.toArray().slice(0, 3),
      rotationOrder: object.rotation.order,
      scale: object.scale.toArray(),
      visible: object.visible,
      castShadow: Boolean(object.castShadow),
      receiveShadow: Boolean(object.receiveShadow),
      renderOrder: object.renderOrder,
      matrixAutoUpdate: object.matrixAutoUpdate,
      children: [],
    };

    if (object.type === 'Mesh') {
      if (!object.geometry?.isBufferGeometry || !GEOMETRY_DEFINITIONS[object.geometry.type]) {
        throw new WorldPersistenceError(`${path} uses unsupported geometry ${object.geometry?.type || 'Unknown'}.`, 'UNSUPPORTED_GEOMETRY');
      }
      if (!isPlainObject(object.geometry.parameters)) {
        throw new WorldPersistenceError(`${path} has no serializable geometry parameters.`, 'UNSUPPORTED_GEOMETRY');
      }
      result.geometry = {
        type: object.geometry.type,
        parameters: cloneJsonSafe(object.geometry.parameters, `${path}.geometry.parameters`),
      };
      result.material = Array.isArray(object.material)
        ? object.material.map((material, index) => serializeMaterial(material, `${path}.material[${index}]`))
        : serializeMaterial(object.material, `${path}.material`);
    }

    result.children = object.children.map((child, index) => serializeNode(child, `${path}.children[${index}]`, ancestors));
    return result;
  } finally {
    ancestors.delete(object);
  }
}

export function serializeWorld(root) {
  if (!root?.isObject3D || !Array.isArray(root.children)) {
    throw new WorldPersistenceError('Save expects a Three.js world root.', 'INVALID_WORLD');
  }
  const snapshot = {
    format: WORLD_FORMAT,
    version: WORLD_VERSION,
    savedAt: new Date().toISOString(),
    objects: root.children.map((object, index) => serializeNode(object, `objects[${index}]`, new Set())),
  };
  assertValidSnapshot(snapshot);
  return snapshot;
}

function validateVector(value, path, errors) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((entry) => typeof entry === 'number' && Number.isFinite(entry) && Math.abs(entry) <= 1_000_000)) {
    errors.push(`${path} must contain exactly three finite numbers.`);
  }
}

function validateMaterial(material, path, errors) {
  if (!isPlainObject(material)) {
    errors.push(`${path} must be an object.`);
    return;
  }
  const definition = MATERIAL_DEFINITIONS[material.type];
  if (!definition) {
    errors.push(`${path} uses unsupported material ${String(material.type)}.`);
    return;
  }
  if (typeof material.name !== 'string' || material.name.length > 256) errors.push(`${path}.name is invalid.`);
  if (!Number.isInteger(material.side) || material.side < 0 || material.side > 2) errors.push(`${path}.side is invalid.`);
  if (!Number.isInteger(material.blending) || material.blending < 0 || material.blending > 5) errors.push(`${path}.blending is invalid.`);
  try {
    cloneJsonSafe(material.userData, `${path}.userData`);
  } catch (error) {
    errors.push(error.message);
  }
  for (const [field, rule] of Object.entries({ ...COMMON_MATERIAL_NUMBERS, ...definition.numbers })) {
    if (!(field in material)) continue;
    const value = material[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < rule.minimum || value > rule.maximum) {
      errors.push(`${path}.${field} is invalid.`);
    }
  }
  for (const field of [...COMMON_MATERIAL_BOOLEANS, ...definition.booleans]) {
    if (field in material && typeof material[field] !== 'boolean') errors.push(`${path}.${field} must be a boolean.`);
  }
  for (const field of definition.colors) {
    if (typeof material[field] !== 'string' || !/^#[0-9a-f]{6}$/i.test(material[field])) errors.push(`${path}.${field} must be a six-digit hex color.`);
  }
  for (const [field, size] of Object.entries(definition.vectors)) {
    const value = material[field];
    if (!Array.isArray(value) || value.length !== size || !value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) {
      errors.push(`${path}.${field} is invalid.`);
    }
  }
}

function validateNode(node, path, state, depth) {
  if (state.errors.length >= 30) return;
  if (depth > MAX_DEPTH) {
    state.errors.push(`${path} exceeds the maximum hierarchy depth.`);
    return;
  }
  state.count += 1;
  if (state.count > MAX_NODES) {
    state.errors.push('The snapshot contains too many objects.');
    return;
  }
  if (!isPlainObject(node)) {
    state.errors.push(`${path} must be an object.`);
    return;
  }
  if (typeof node.id !== 'string' || !node.id.trim() || node.id.length > 128) {
    state.errors.push(`${path}.id must be a non-empty string.`);
  } else if (state.ids.has(node.id)) {
    state.errors.push(`${path}.id duplicates another object ID.`);
  } else {
    state.ids.add(node.id);
  }
  if (!['Mesh', 'Group', 'Object3D'].includes(node.type)) state.errors.push(`${path}.type is unsupported.`);
  if (typeof node.name !== 'string' || node.name.length > 256) state.errors.push(`${path}.name is invalid.`);
  validateVector(node.position, `${path}.position`, state.errors);
  validateVector(node.rotation, `${path}.rotation`, state.errors);
  validateVector(node.scale, `${path}.scale`, state.errors);
  if (!ROTATION_ORDERS.has(node.rotationOrder)) state.errors.push(`${path}.rotationOrder is invalid.`);
  for (const field of ['visible', 'castShadow', 'receiveShadow', 'matrixAutoUpdate']) {
    if (typeof node[field] !== 'boolean') state.errors.push(`${path}.${field} must be a boolean.`);
  }
  if (!Number.isInteger(node.renderOrder) || Math.abs(node.renderOrder) > 1_000_000) state.errors.push(`${path}.renderOrder is invalid.`);
  try {
    cloneJsonSafe(node.userData, `${path}.userData`);
  } catch (error) {
    state.errors.push(error.message);
  }

  if (node.type === 'Mesh') {
    if (!isPlainObject(node.geometry) || !GEOMETRY_DEFINITIONS[node.geometry.type]) {
      state.errors.push(`${path}.geometry is unsupported.`);
    } else {
      if (!isPlainObject(node.geometry.parameters)) {
        state.errors.push(`${path}.geometry.parameters must be an object.`);
      } else {
        const fields = GEOMETRY_DEFINITIONS[node.geometry.type].fields;
        for (const [field, rule] of Object.entries(fields)) {
          const value = node.geometry.parameters[field];
          if (rule.kind === 'boolean') {
            if (typeof value !== 'boolean') state.errors.push(`${path}.geometry.parameters.${field} must be a boolean.`);
          } else if (typeof value !== 'number' || !Number.isFinite(value) || value < rule.minimum || value > rule.maximum || (rule.kind === 'integer' && !Number.isInteger(value))) {
            state.errors.push(`${path}.geometry.parameters.${field} is invalid.`);
          }
        }
        try {
          cloneJsonSafe(node.geometry.parameters, `${path}.geometry.parameters`);
        } catch (error) {
          state.errors.push(error.message);
        }
      }
    }
    if (Array.isArray(node.material)) {
      if (node.material.length === 0 || node.material.length > 64) state.errors.push(`${path}.material must contain between 1 and 64 materials.`);
      node.material.forEach((material, index) => validateMaterial(material, `${path}.material[${index}]`, state.errors));
    } else {
      validateMaterial(node.material, `${path}.material`, state.errors);
    }
  }

  if (!Array.isArray(node.children)) {
    state.errors.push(`${path}.children must be an array.`);
  } else {
    node.children.forEach((child, index) => validateNode(child, `${path}.children[${index}]`, state, depth + 1));
  }
}

export function validateWorldSnapshot(snapshot) {
  const state = { errors: [], ids: new Set(), count: 0 };
  if (!isPlainObject(snapshot)) return { valid: false, errors: ['The saved world must be an object.'] };
  if (snapshot.format !== WORLD_FORMAT) state.errors.push('The saved world has an unknown format.');
  if (snapshot.version !== WORLD_VERSION) state.errors.push(`The saved world version is not supported. Expected version ${WORLD_VERSION}.`);
  if (typeof snapshot.savedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.savedAt))) state.errors.push('The saved world has an invalid timestamp.');
  if (!Array.isArray(snapshot.objects)) {
    state.errors.push('The saved world objects must be an array.');
  } else {
    if (snapshot.objects.length > MAX_NODES) state.errors.push('The saved world contains too many root objects.');
    snapshot.objects.forEach((node, index) => validateNode(node, `objects[${index}]`, state, 0));
  }
  return { valid: state.errors.length === 0, errors: state.errors };
}

export function assertValidSnapshot(snapshot) {
  const validation = validateWorldSnapshot(snapshot);
  if (!validation.valid) throw new WorldPersistenceError(validation.errors[0], 'INVALID_SNAPSHOT');
  return snapshot;
}

function deserializeMaterial(data, path) {
  const definition = MATERIAL_DEFINITIONS[data.type];
  if (!definition) throw new WorldPersistenceError(`${path} is unsupported.`, 'INVALID_SNAPSHOT');
  const material = new definition.constructor();
  material.name = data.name;
  material.side = data.side;
  material.blending = data.blending;
  material.userData = cloneJsonSafe(data.userData, `${path}.userData`);
  for (const field of Object.keys({ ...COMMON_MATERIAL_NUMBERS, ...definition.numbers })) {
    if (field in data) material[field] = data[field];
  }
  for (const field of [...COMMON_MATERIAL_BOOLEANS, ...definition.booleans]) {
    if (field in data) material[field] = data[field];
  }
  for (const field of definition.colors) material[field].set(data[field]);
  for (const field of Object.keys(definition.vectors)) {
    if (material[field]?.isVector2) material[field].set(data[field][0], data[field][1]);
    else if (Array.isArray(material[field])) material[field] = [...data[field]];
  }
  return material;
}

function deserializeNode(data, path) {
  let object;
  if (data.type === 'Mesh') {
    const definition = GEOMETRY_DEFINITIONS[data.geometry.type];
    const fields = Object.keys(definition.fields);
    const parameters = data.geometry.parameters;
    const geometry = new definition.constructor(...fields.map((field) => parameters[field]));
    const material = Array.isArray(data.material)
      ? data.material.map((entry, index) => deserializeMaterial(entry, `${path}.material[${index}]`))
      : deserializeMaterial(data.material, `${path}.material`);
    object = new THREE.Mesh(geometry, material);
  } else if (data.type === 'Group') {
    object = new THREE.Group();
  } else if (data.type === 'Object3D') {
    object = new THREE.Object3D();
  } else {
    throw new WorldPersistenceError(`${path} has an unsupported type.`, 'INVALID_SNAPSHOT');
  }

  object.uuid = data.id;
  object.name = data.name;
  object.userData = cloneJsonSafe(data.userData, `${path}.userData`);
  object.userData.id = data.id;
  object.userData.name = data.name;
  object.position.fromArray(data.position);
  object.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2], data.rotationOrder);
  object.scale.fromArray(data.scale);
  object.visible = data.visible;
  object.castShadow = data.castShadow;
  object.receiveShadow = data.receiveShadow;
  object.renderOrder = data.renderOrder;
  object.matrixAutoUpdate = data.matrixAutoUpdate;
  try {
    for (const [index, child] of data.children.entries()) object.add(deserializeNode(child, `${path}.children[${index}]`));
  } catch (error) {
    disposeObjects([object]);
    throw error;
  }
  object.updateMatrix();
  return object;
}

export function instantiateWorld(snapshot) {
  assertValidSnapshot(snapshot);
  const stagingRoot = new THREE.Group();
  try {
    for (const [index, data] of snapshot.objects.entries()) stagingRoot.add(deserializeNode(data, `objects[${index}]`));
    return stagingRoot;
  } catch (error) {
    disposeObjects([...stagingRoot.children]);
    if (error instanceof WorldPersistenceError) throw error;
    throw new WorldPersistenceError(`The saved world could not be constructed: ${error.message}`, 'INVALID_SNAPSHOT');
  }
}

export function disposeObjects(objects) {
  const geometries = new Set();
  const materials = new Set();
  for (const object of objects) {
    object.traverse((child) => {
      if (child.geometry && !geometries.has(child.geometry)) {
        geometries.add(child.geometry);
        child.geometry.dispose();
      }
      const childMaterials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
      for (const material of childMaterials) {
        if (!materials.has(material)) {
          materials.add(material);
          material.dispose();
        }
      }
    });
  }
}

export function restoreWorld(root, snapshot) {
  if (!root?.isObject3D) throw new WorldPersistenceError('Restore expects a Three.js world root.', 'INVALID_WORLD');
  const stagingRoot = instantiateWorld(snapshot);
  const previous = [...root.children];
  for (const object of previous) root.remove(object);
  const restored = [...stagingRoot.children];
  if (restored.length) root.add(...restored);
  disposeObjects(previous);
  return restored;
}

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    if (!globalThis.localStorage) throw new Error('localStorage is unavailable.');
    return globalThis.localStorage;
  } catch {
    throw new WorldPersistenceError('Browser storage is unavailable. Check privacy settings and try again.', 'STORAGE_UNAVAILABLE');
  }
}

export function saveWorld(root, storage) {
  const targetStorage = resolveStorage(storage);
  const snapshot = serializeWorld(root);
  let serialized;
  try {
    serialized = JSON.stringify(snapshot);
  } catch {
    throw new WorldPersistenceError('The world could not be converted to JSON. Your previous save is unchanged.', 'SERIALIZATION_FAILED');
  }
  try {
    targetStorage.setItem(WORLD_STORAGE_KEY, serialized);
  } catch (error) {
    throw new WorldPersistenceError(`Could not save this world. Browser storage may be full or blocked. ${error.message || ''}`.trim(), 'STORAGE_WRITE_FAILED');
  }
  return snapshot;
}

export function readWorldSnapshot(storage) {
  const targetStorage = resolveStorage(storage);
  let raw;
  try {
    raw = targetStorage.getItem(WORLD_STORAGE_KEY);
  } catch (error) {
    throw new WorldPersistenceError(`Could not read the saved world. ${error.message || ''}`.trim(), 'STORAGE_READ_FAILED');
  }
  if (raw === null) return null;
  if (typeof raw !== 'string' || raw.length > MAX_SNAPSHOT_LENGTH) {
    throw new WorldPersistenceError('The saved world is too large or invalid. Your current world is unchanged.', 'INVALID_SNAPSHOT');
  }
  let snapshot;
  try {
    snapshot = JSON.parse(raw);
  } catch {
    throw new WorldPersistenceError('The saved world contains invalid JSON. Your current world is unchanged.', 'INVALID_SNAPSHOT');
  }
  try {
    assertValidSnapshot(snapshot);
  } catch (error) {
    throw new WorldPersistenceError(`${error.message} Your current world is unchanged.`, 'INVALID_SNAPSHOT');
  }
  return snapshot;
}

export function loadWorld(root, storage) {
  const snapshot = readWorldSnapshot(storage);
  if (!snapshot) return null;
  const objects = restoreWorld(root, snapshot);
  return { snapshot, objects };
}

export function clearSavedWorld(storage) {
  const targetStorage = resolveStorage(storage);
  try {
    const existed = targetStorage.getItem(WORLD_STORAGE_KEY) !== null;
    targetStorage.removeItem(WORLD_STORAGE_KEY);
    return existed;
  } catch (error) {
    throw new WorldPersistenceError(`Could not clear the saved world. ${error.message || ''}`.trim(), 'STORAGE_CLEAR_FAILED');
  }
}
