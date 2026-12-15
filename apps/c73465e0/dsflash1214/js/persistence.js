import * as THREE from 'three';

export const SNAPSHOT_FORMAT = 'vibe-draw-world';
export const SNAPSHOT_VERSION = 1;
export const STORAGE_KEY = 'vibe-draw-world.v1';
export const MAX_SNAPSHOT_NODES = 5000;
export const MAX_SNAPSHOT_DEPTH = 64;

const MAX_NAME_LENGTH = 500;
const MAX_ID_LENGTH = 200;
const MAX_USER_DATA_DEPTH = 24;
const VALID_ROTATION_ORDERS = new Set(['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY']);

export class WorldSnapshotError extends Error {
  constructor(message, code = 'SNAPSHOT_ERROR', details = {}) {
    super(message);
    this.name = 'WorldSnapshotError';
    this.code = code;
    Object.assign(this, details);
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function describeObject(object) {
  const type = object?.type || object?.constructor?.name || 'Unknown';
  const name = typeof object?.name === 'string' && object.name.trim() ? ` "${object.name.trim()}"` : '';
  return `${type}${name}`;
}

function hexColor(color) {
  return `#${color.getHexString()}`;
}

function ensureFiniteNumber(value, path, message = 'must be a finite number') {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new WorldSnapshotError(`${path} ${message}.`, 'INVALID_SNAPSHOT');
  }
}

function validateColor(value, path) {
  if (typeof value !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(value.trim())) {
    throw new WorldSnapshotError(`${path} must be a 6-digit hex color.`, 'INVALID_SNAPSHOT');
  }
  return value.startsWith('#') ? value : `#${value}`;
}

export function toJsonSafe(value, seen = new WeakSet(), depth = 0) {
  if (depth > MAX_USER_DATA_DEPTH) return undefined;
  if (value === null) return null;

  const valueType = typeof value;
  if (valueType === 'string' || valueType === 'boolean') return value;
  if (valueType === 'number') return Number.isFinite(value) ? value : null;
  if (valueType === 'bigint') return value.toString();
  if (valueType === 'undefined' || valueType === 'function' || valueType === 'symbol') return undefined;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (value?.isColor && typeof value.getHexString === 'function') {
    return hexColor(value);
  }

  if (typeof Node !== 'undefined' && value instanceof Node) return undefined;
  if (value?.isTexture || value?.isRenderTarget || value?.isWebGLRenderer) return undefined;

  const vectorLike = value?.isVector2 || value?.isVector3 || value?.isVector4 || value?.isQuaternion || value?.isEuler;
  if (!Array.isArray(value) && !isPlainObject(value) && !vectorLike) return undefined;
  if (seen.has(value)) return undefined;

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((entry) => {
        const safeEntry = toJsonSafe(entry, seen, depth + 1);
        return safeEntry === undefined ? null : safeEntry;
      });
    }

    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === '__proto__') continue;
      const safeEntry = toJsonSafe(entry, seen, depth + 1);
      if (safeEntry !== undefined) result[key] = safeEntry;
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

function assertJsonSafe(value, path, seen = new WeakSet(), depth = 0) {
  if (depth > MAX_USER_DATA_DEPTH) {
    throw new WorldSnapshotError(`${path} is nested too deeply.`, 'INVALID_SNAPSHOT');
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    ensureFiniteNumber(value, path);
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new WorldSnapshotError(`${path} contains a circular reference.`, 'INVALID_SNAPSHOT');
    }
    seen.add(value);
    value.forEach((entry, index) => assertJsonSafe(entry, `${path}[${index}]`, seen, depth + 1));
    seen.delete(value);
    return;
  }
  if (!isPlainObject(value)) {
    throw new WorldSnapshotError(`${path} contains a non-JSON value.`, 'INVALID_SNAPSHOT');
  }
  if (seen.has(value)) {
    throw new WorldSnapshotError(`${path} contains a circular reference.`, 'INVALID_SNAPSHOT');
  }
  seen.add(value);
  for (const [key, entry] of Object.entries(value)) {
    assertJsonSafe(entry, `${path}.${key}`, seen, depth + 1);
  }
  seen.delete(value);
}

const GEOMETRY_SPECS = {
  BoxGeometry: {
    ctor: THREE.BoxGeometry,
    params: [
      { name: 'width', kind: 'number', min: 0, max: 1000000 },
      { name: 'height', kind: 'number', min: 0, max: 1000000 },
      { name: 'depth', kind: 'number', min: 0, max: 1000000 },
      { name: 'widthSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'heightSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'depthSegments', kind: 'integer', min: 1, max: 512 },
    ],
  },
  SphereGeometry: {
    ctor: THREE.SphereGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'widthSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'heightSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'phiStart', kind: 'number' },
      { name: 'phiLength', kind: 'number', min: 0 },
      { name: 'thetaStart', kind: 'number' },
      { name: 'thetaLength', kind: 'number', min: 0 },
    ],
  },
  CylinderGeometry: {
    ctor: THREE.CylinderGeometry,
    params: [
      { name: 'radiusTop', kind: 'number', min: 0, max: 1000000 },
      { name: 'radiusBottom', kind: 'number', min: 0, max: 1000000 },
      { name: 'height', kind: 'number', min: 0, max: 1000000 },
      { name: 'radialSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'heightSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'openEnded', kind: 'boolean' },
      { name: 'thetaStart', kind: 'number' },
      { name: 'thetaLength', kind: 'number', min: 0 },
    ],
  },
  ConeGeometry: {
    ctor: THREE.ConeGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'height', kind: 'number', min: 0, max: 1000000 },
      { name: 'radialSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'heightSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'openEnded', kind: 'boolean' },
      { name: 'thetaStart', kind: 'number' },
      { name: 'thetaLength', kind: 'number', min: 0 },
    ],
  },
  TorusGeometry: {
    ctor: THREE.TorusGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'tube', kind: 'number', min: 0, max: 1000000 },
      { name: 'radialSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'tubularSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'arc', kind: 'number', min: 0 },
    ],
  },
  PlaneGeometry: {
    ctor: THREE.PlaneGeometry,
    params: [
      { name: 'width', kind: 'number', min: 0, max: 1000000 },
      { name: 'height', kind: 'number', min: 0, max: 1000000 },
      { name: 'widthSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'heightSegments', kind: 'integer', min: 1, max: 512 },
    ],
  },
  CircleGeometry: {
    ctor: THREE.CircleGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'segments', kind: 'integer', min: 1, max: 512 },
      { name: 'thetaStart', kind: 'number' },
      { name: 'thetaLength', kind: 'number', min: 0 },
    ],
  },
  CapsuleGeometry: {
    ctor: THREE.CapsuleGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'length', kind: 'number', min: 0, max: 1000000 },
      { name: 'capSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'radialSegments', kind: 'integer', min: 1, max: 512 },
    ],
  },
  RingGeometry: {
    ctor: THREE.RingGeometry,
    params: [
      { name: 'innerRadius', kind: 'number', min: 0, max: 1000000 },
      { name: 'outerRadius', kind: 'number', min: 0, max: 1000000 },
      { name: 'thetaSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'phiSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'thetaStart', kind: 'number' },
      { name: 'thetaLength', kind: 'number', min: 0 },
    ],
  },
  OctahedronGeometry: {
    ctor: THREE.OctahedronGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'detail', kind: 'integer', min: 0, max: 16 },
    ],
  },
  IcosahedronGeometry: {
    ctor: THREE.IcosahedronGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'detail', kind: 'integer', min: 0, max: 16 },
    ],
  },
  TetrahedronGeometry: {
    ctor: THREE.TetrahedronGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'detail', kind: 'integer', min: 0, max: 16 },
    ],
  },
  DodecahedronGeometry: {
    ctor: THREE.DodecahedronGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'detail', kind: 'integer', min: 0, max: 16 },
    ],
  },
  TorusKnotGeometry: {
    ctor: THREE.TorusKnotGeometry,
    params: [
      { name: 'radius', kind: 'number', min: 0, max: 1000000 },
      { name: 'tube', kind: 'number', min: 0, max: 1000000 },
      { name: 'tubularSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'radialSegments', kind: 'integer', min: 1, max: 512 },
      { name: 'p', kind: 'integer', min: 1, max: 128 },
      { name: 'q', kind: 'integer', min: 1, max: 128 },
    ],
  },
};

function validateGeometryParameter(definition, value, path, code = 'INVALID_SNAPSHOT') {
  if (definition.kind === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new WorldSnapshotError(`${path} must be a boolean.`, code);
    }
    return value;
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new WorldSnapshotError(`${path} must be a finite number.`, code);
  }
  if (definition.kind === 'integer' && !Number.isInteger(value)) {
    throw new WorldSnapshotError(`${path} must be an integer.`, code);
  }
  if (definition.min !== undefined && value < definition.min) {
    throw new WorldSnapshotError(`${path} must be at least ${definition.min}.`, code);
  }
  if (definition.max !== undefined && value > definition.max) {
    throw new WorldSnapshotError(`${path} must be at most ${definition.max}.`, code);
  }
  return value;
}

function serializeGeometry(geometry, path) {
  if (!(geometry instanceof THREE.BufferGeometry)) {
    throw new WorldSnapshotError(
      `Unsupported geometry on ${path}: expected a primitive BufferGeometry.`,
      'UNSUPPORTED_GEOMETRY',
    );
  }

  const spec = GEOMETRY_SPECS[geometry.type];
  if (!spec) {
    throw new WorldSnapshotError(
      `Unsupported geometry type "${geometry.type}" at ${path}. Supported primitives: ${Object.keys(GEOMETRY_SPECS).join(', ')}.`,
      'UNSUPPORTED_GEOMETRY',
    );
  }

  if (!isPlainObject(geometry.parameters)) {
    throw new WorldSnapshotError(
      `Geometry "${geometry.type}" at ${path} has no serializable primitive parameters.`,
      'UNSUPPORTED_GEOMETRY',
    );
  }

  const parameters = {};
  for (const definition of spec.params) {
    if (!Object.prototype.hasOwnProperty.call(geometry.parameters, definition.name)) {
      throw new WorldSnapshotError(
        `Geometry "${geometry.type}" at ${path} is missing parameter "${definition.name}".`,
        'UNSUPPORTED_GEOMETRY',
      );
    }
    parameters[definition.name] = validateGeometryParameter(
      definition,
      geometry.parameters[definition.name],
      `${path}.parameters.${definition.name}`,
      'UNSUPPORTED_GEOMETRY',
    );
  }

  return { type: geometry.type, parameters };
}

function validateGeometrySnapshot(geometry, path) {
  if (!isPlainObject(geometry)) {
    throw new WorldSnapshotError(`${path} must be an object.`, 'INVALID_SNAPSHOT');
  }
  const spec = GEOMETRY_SPECS[geometry.type];
  if (!spec) {
    throw new WorldSnapshotError(
      `Unsupported geometry type "${String(geometry.type)}" at ${path}.`,
      'UNSUPPORTED_GEOMETRY',
    );
  }
  if (!isPlainObject(geometry.parameters)) {
    throw new WorldSnapshotError(`${path}.parameters must be an object.`, 'INVALID_SNAPSHOT');
  }

  const parameters = {};
  for (const definition of spec.params) {
    if (!Object.prototype.hasOwnProperty.call(geometry.parameters, definition.name)) {
      throw new WorldSnapshotError(
        `${path}.parameters is missing "${definition.name}".`,
        'INVALID_SNAPSHOT',
      );
    }
    parameters[definition.name] = validateGeometryParameter(
      definition,
      geometry.parameters[definition.name],
      `${path}.parameters.${definition.name}`,
    );
  }
  return { type: geometry.type, parameters };
}

const COMMON_MATERIAL_PROPERTY_KINDS = {
  opacity: 'number',
  transparent: 'boolean',
  side: 'number',
  visible: 'boolean',
  wireframe: 'boolean',
  vertexColors: 'boolean',
  depthTest: 'boolean',
  depthWrite: 'boolean',
  colorWrite: 'boolean',
  alphaTest: 'number',
  alphaHash: 'boolean',
  alphaToCoverage: 'boolean',
  premultipliedAlpha: 'boolean',
  dithering: 'boolean',
  toneMapped: 'boolean',
  fog: 'boolean',
  forceSinglePass: 'boolean',
  blending: 'number',
  blendSrc: 'number',
  blendDst: 'number',
  blendEquation: 'number',
  blendSrcAlpha: 'numberOrNull',
  blendDstAlpha: 'numberOrNull',
  blendEquationAlpha: 'numberOrNull',
  blendAlpha: 'number',
  depthFunc: 'number',
  shadowSide: 'numberOrNull',
  polygonOffset: 'boolean',
  polygonOffsetFactor: 'number',
  polygonOffsetUnits: 'number',
  precision: 'stringOrNull',
  flatShading: 'boolean',
};

const STANDARD_EXTRA_PROPERTIES = {
  roughness: 'number',
  metalness: 'number',
  emissiveIntensity: 'number',
  envMapIntensity: 'number',
  normalScale: 'vector2',
};

const MATERIAL_SPEC_CONFIGS = {
  MeshBasicMaterial: {
    ctor: THREE.MeshBasicMaterial,
    extra: { reflectivity: 'number', refractionRatio: 'number', combine: 'number' },
    colorProps: ['blendColor'],
  },
  MeshStandardMaterial: {
    ctor: THREE.MeshStandardMaterial,
    extra: STANDARD_EXTRA_PROPERTIES,
    colorProps: ['emissive', 'blendColor'],
  },
  MeshPhysicalMaterial: {
    ctor: THREE.MeshPhysicalMaterial,
    extra: {
      ...STANDARD_EXTRA_PROPERTIES,
      clearcoat: 'number',
      clearcoatRoughness: 'number',
      ior: 'number',
      reflectivity: 'number',
      transmission: 'number',
      thickness: 'number',
      attenuationDistance: 'number',
      sheen: 'number',
      sheenRoughness: 'number',
      iridescence: 'number',
      iridescenceIOR: 'number',
      specularIntensity: 'number',
      anisotropy: 'number',
      anisotropyRotation: 'number',
      iridescenceThicknessRange: 'numberArray',
      clearcoatNormalScale: 'vector2',
    },
    colorProps: ['emissive', 'specularColor', 'sheenColor', 'attenuationColor', 'blendColor'],
  },
  MeshPhongMaterial: {
    ctor: THREE.MeshPhongMaterial,
    extra: {
      shininess: 'number',
      reflectivity: 'number',
      refractionRatio: 'number',
      combine: 'number',
      emissiveIntensity: 'number',
      normalScale: 'vector2',
    },
    colorProps: ['emissive', 'specular', 'blendColor'],
  },
  MeshLambertMaterial: {
    ctor: THREE.MeshLambertMaterial,
    extra: {
      emissiveIntensity: 'number',
      reflectivity: 'number',
      refractionRatio: 'number',
      combine: 'number',
      normalScale: 'vector2',
    },
    colorProps: ['emissive', 'blendColor'],
  },
  MeshToonMaterial: {
    ctor: THREE.MeshToonMaterial,
    extra: { emissiveIntensity: 'number', normalScale: 'vector2' },
    colorProps: ['emissive', 'blendColor'],
  },
  MeshNormalMaterial: {
    ctor: THREE.MeshNormalMaterial,
    extra: { normalScale: 'vector2' },
    colorProps: ['blendColor'],
  },
};

function createMaterialSpec(config) {
  const sample = new config.ctor();
  const allPropertyKinds = { ...COMMON_MATERIAL_PROPERTY_KINDS, ...config.extra };
  const propertyKinds = {};

  for (const [key, kind] of Object.entries(allPropertyKinds)) {
    if (key in sample) propertyKinds[key] = kind;
  }

  const colorProps = config.colorProps.filter((key) => sample[key]?.isColor);

  return {
    ctor: config.ctor,
    hasColor: Boolean(sample.color?.isColor),
    propertyKinds,
    colorProps: new Set(colorProps),
  };
}

const MATERIAL_SPECS = Object.fromEntries(
  Object.entries(MATERIAL_SPEC_CONFIGS).map(([type, config]) => [type, createMaterialSpec(config)]),
);

const MATERIAL_TEXTURE_SLOTS = [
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
  'iridescenceMap',
  'iridescenceThicknessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'thicknessMap',
  'transmissionMap',
  'anisotropyMap',
  'gradientMap',
];

function serializeMaterial(material, path) {
  if (!(material instanceof THREE.Material)) {
    throw new WorldSnapshotError(`Unsupported material at ${path}.`, 'UNSUPPORTED_MATERIAL');
  }

  const spec = MATERIAL_SPECS[material.type];
  if (!spec) {
    throw new WorldSnapshotError(
      `Unsupported material type "${material.type}" at ${path}. Supported materials: ${Object.keys(MATERIAL_SPECS).join(', ')}.`,
      'UNSUPPORTED_MATERIAL',
    );
  }

  for (const slot of MATERIAL_TEXTURE_SLOTS) {
    if (material[slot] !== undefined && material[slot] !== null) {
      throw new WorldSnapshotError(
        `Material "${material.type}" at ${path} uses texture slot "${slot}", which cannot be stored without external references.`,
        'UNSUPPORTED_MATERIAL_TEXTURE',
      );
    }
  }

  if (Array.isArray(material.clippingPlanes) && material.clippingPlanes.length > 0) {
    throw new WorldSnapshotError(
      `Material "${material.type}" at ${path} uses clipping planes, which are not supported by offline snapshots.`,
      'UNSUPPORTED_MATERIAL',
    );
  }

  const properties = {};
  for (const [key, kind] of Object.entries(spec.propertyKinds)) {
    const value = material[key];
    if (value === undefined || value === null) continue;

    if (kind === 'boolean') {
      if (typeof value !== 'boolean') {
        throw new WorldSnapshotError(`Material property ${key} at ${path} is not boolean.`, 'UNSUPPORTED_MATERIAL');
      }
      properties[key] = value;
    } else if (kind === 'number' || kind === 'numberOrNull') {
      if (typeof value !== 'number') {
        throw new WorldSnapshotError(`Material property ${key} at ${path} is not a number.`, 'UNSUPPORTED_MATERIAL');
      }
      if (!Number.isFinite(value)) continue;
      properties[key] = value;
    } else if (kind === 'stringOrNull') {
      if (typeof value !== 'string') {
        throw new WorldSnapshotError(`Material property ${key} at ${path} is not a string.`, 'UNSUPPORTED_MATERIAL');
      }
      properties[key] = value;
    } else if (kind === 'numberArray') {
      if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) {
        throw new WorldSnapshotError(`Material property ${key} at ${path} must be a finite number array.`, 'UNSUPPORTED_MATERIAL');
      }
      properties[key] = [...value];
    } else if (kind === 'vector2') {
      if (!value?.isVector2 || !Number.isFinite(value.x) || !Number.isFinite(value.y)) {
        throw new WorldSnapshotError(`Material property ${key} at ${path} must be a finite Vector2.`, 'UNSUPPORTED_MATERIAL');
      }
      properties[key] = [value.x, value.y];
    }
  }

  for (const key of spec.colorProps) {
    const color = material[key];
    if (color?.isColor) properties[key] = hexColor(color);
  }

  return {
    type: material.type,
    name: typeof material.name === 'string' ? material.name : '',
    ...(material.color?.isColor ? { color: hexColor(material.color) } : {}),
    properties,
    userData: toJsonSafe(isPlainObject(material.userData) ? material.userData : {}),
  };
}

function validateMaterialProperty(kind, value, path) {
  if (kind === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new WorldSnapshotError(`${path} must be a boolean.`, 'INVALID_SNAPSHOT');
    }
    return value;
  }
  if (kind === 'number') {
    ensureFiniteNumber(value, path);
    return value;
  }
  if (kind === 'numberOrNull') {
    if (value === null) return null;
    ensureFiniteNumber(value, path);
    return value;
  }
  if (kind === 'stringOrNull') {
    if (value !== null && typeof value !== 'string') {
      throw new WorldSnapshotError(`${path} must be a string or null.`, 'INVALID_SNAPSHOT');
    }
    return value;
  }
  if (kind === 'numberArray') {
    if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) {
      throw new WorldSnapshotError(`${path} must be an array of finite numbers.`, 'INVALID_SNAPSHOT');
    }
    if (path.endsWith('iridescenceThicknessRange') && value.length !== 2) {
      throw new WorldSnapshotError(`${path} must contain exactly two numbers.`, 'INVALID_SNAPSHOT');
    }
    return [...value];
  }
  if (kind === 'vector2') {
    if (!Array.isArray(value) || value.length !== 2 || !value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) {
      throw new WorldSnapshotError(`${path} must contain exactly two finite numbers.`, 'INVALID_SNAPSHOT');
    }
    return [value[0], value[1]];
  }
  if (kind === 'color') {
    return validateColor(value, path);
  }
  throw new WorldSnapshotError(`${path} has an unsupported material property type.`, 'INVALID_SNAPSHOT');
}

function validateMaterialSnapshot(material, path) {
  if (!isPlainObject(material)) {
    throw new WorldSnapshotError(`${path} must be an object.`, 'INVALID_SNAPSHOT');
  }

  const spec = MATERIAL_SPECS[material.type];
  if (!spec) {
    throw new WorldSnapshotError(
      `Unsupported material type "${String(material.type)}" at ${path}.`,
      'UNSUPPORTED_MATERIAL',
    );
  }
  if (material.name !== undefined && typeof material.name !== 'string') {
    throw new WorldSnapshotError(`${path}.name must be a string.`, 'INVALID_SNAPSHOT');
  }
  if (!isPlainObject(material.properties)) {
    throw new WorldSnapshotError(`${path}.properties must be an object.`, 'INVALID_SNAPSHOT');
  }
  if (material.userData !== undefined) {
    if (!isPlainObject(material.userData)) {
      throw new WorldSnapshotError(`${path}.userData must be an object.`, 'INVALID_SNAPSHOT');
    }
    assertJsonSafe(material.userData, `${path}.userData`);
  }

  if (spec.hasColor) {
    if (material.color === undefined) {
      throw new WorldSnapshotError(`${path}.color is required for ${material.type}.`, 'INVALID_SNAPSHOT');
    }
    validateColor(material.color, `${path}.color`);
  } else if (material.color !== undefined) {
    validateColor(material.color, `${path}.color`);
  }

  const properties = {};
  for (const [key, value] of Object.entries(material.properties)) {
    const kind = spec.propertyKinds[key] || (spec.colorProps.has(key) ? 'color' : undefined);
    if (!kind) {
      throw new WorldSnapshotError(
        `Material property "${key}" is not supported for ${material.type} at ${path}.`,
        'INVALID_SNAPSHOT',
      );
    }
    validateMaterialProperty(kind, value, `${path}.properties.${key}`);
    properties[key] = value;
  }

  return material;
}

function createMaterialFromSnapshot(material) {
  const spec = MATERIAL_SPECS[material.type];
  const created = new spec.ctor();

  try {
    if (typeof material.name === 'string') created.name = material.name;
    if (material.color !== undefined && created.color?.isColor) {
      created.color.set(material.color);
    }

    for (const [key, value] of Object.entries(material.properties)) {
      if (spec.colorProps.has(key)) {
        if (!created[key]?.isColor) {
          throw new WorldSnapshotError(`Material property "${key}" cannot be restored on ${material.type}.`, 'INVALID_SNAPSHOT');
        }
        created[key].set(value);
      } else if (spec.propertyKinds[key] === 'vector2' && created[key]?.isVector2) {
        created[key].set(value[0], value[1]);
      } else {
        created[key] = Array.isArray(value) ? [...value] : value;
      }
    }

    created.userData = toJsonSafe(isPlainObject(material.userData) ? material.userData : {});
    created.needsUpdate = true;
    return created;
  } catch (error) {
    created.dispose();
    throw error;
  }
}

function createMaterialsFromSnapshot(materialData, path) {
  if (Array.isArray(materialData)) {
    if (materialData.length === 0) {
      throw new WorldSnapshotError(`${path} material array cannot be empty.`, 'INVALID_SNAPSHOT');
    }
    const created = [];
    try {
      for (const entry of materialData) created.push(createMaterialFromSnapshot(entry));
      return created;
    } catch (error) {
      created.forEach((material) => material.dispose());
      throw error;
    }
  }
  return createMaterialFromSnapshot(materialData);
}

function getObjectKind(object, path) {
  if (!(object instanceof THREE.Object3D)) {
    throw new WorldSnapshotError(
      `${path} contains an unsupported value (${object?.constructor?.name || typeof object}). Only Mesh, Group, and Object3D hierarchies can be saved.`,
      'UNSUPPORTED_OBJECT',
    );
  }

  if (object instanceof THREE.Mesh) {
    if (object.constructor !== THREE.Mesh) {
      throw new WorldSnapshotError(
        `Unsupported object ${describeObject(object)} at ${path}. Only primitive THREE.Mesh instances are supported; ${object.constructor.name} cannot be serialized.`,
        'UNSUPPORTED_OBJECT',
      );
    }
    return 'Mesh';
  }

  if (object instanceof THREE.Group) {
    if (object.constructor !== THREE.Group) {
      throw new WorldSnapshotError(
        `Unsupported object ${describeObject(object)} at ${path}. Only plain THREE.Group instances are supported.`,
        'UNSUPPORTED_OBJECT',
      );
    }
    return 'Group';
  }

  if (object.constructor !== THREE.Object3D) {
    throw new WorldSnapshotError(
      `Unsupported object ${describeObject(object)} at ${path}. Only primitive Mesh, Group, and plain Object3D nodes can be saved.`,
      'UNSUPPORTED_OBJECT',
    );
  }

  return 'Object3D';
}

function getObjectId(object, path) {
  const userDataId = object.userData?.id;
  const rawId = typeof userDataId === 'string' && userDataId.trim()
    ? userDataId.trim()
    : typeof object.uuid === 'string'
      ? object.uuid.trim()
      : '';

  if (!rawId) {
    throw new WorldSnapshotError(`Object at ${path} has no usable ID.`, 'INVALID_OBJECT');
  }
  if (rawId.length > MAX_ID_LENGTH) {
    throw new WorldSnapshotError(`Object at ${path} has an ID longer than ${MAX_ID_LENGTH} characters.`, 'INVALID_OBJECT');
  }
  return rawId;
}

function getObjectName(object, id, kind) {
  const userDataName = typeof object.userData?.name === 'string' ? object.userData.name.trim() : '';
  const objectName = typeof object.name === 'string' ? object.name.trim() : '';
  const fallback = `${kind === 'Object3D' ? 'Object' : kind} ${id.slice(0, 8)}`;
  return (userDataName || objectName || fallback).slice(0, MAX_NAME_LENGTH);
}

function readFiniteVector(object, property, path) {
  const vector = object[property];
  const values = [vector.x, vector.y, vector.z];
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
    throw new WorldSnapshotError(`${path}.${property} contains a non-finite transform value.`, 'INVALID_TRANSFORM');
  }
  return values;
}

function serializeUserData(userData, path) {
  if (userData === undefined || userData === null) return {};
  if (!isPlainObject(userData)) {
    throw new WorldSnapshotError(`${path} must be a plain object.`, 'INVALID_USER_DATA');
  }
  const safe = toJsonSafe(userData);
  return isPlainObject(safe) ? safe : {};
}

function serializeNode(object, path, seenIds, active, depth, counter) {
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw new WorldSnapshotError(`Object hierarchy at ${path} exceeds the maximum depth of ${MAX_SNAPSHOT_DEPTH}.`, 'HIERARCHY_TOO_DEEP');
  }
  counter.count += 1;
  if (counter.count > MAX_SNAPSHOT_NODES) {
    throw new WorldSnapshotError(`World contains more than ${MAX_SNAPSHOT_NODES} objects.`, 'HIERARCHY_TOO_LARGE');
  }
  if (active.has(object)) {
    throw new WorldSnapshotError(`Object hierarchy at ${path} contains a cycle.`, 'CIRCULAR_HIERARCHY');
  }

  const kind = getObjectKind(object, path);
  const id = getObjectId(object, path);
  if (seenIds.has(id)) {
    throw new WorldSnapshotError(`Duplicate object ID "${id}" at ${path}.`, 'DUPLICATE_ID');
  }
  seenIds.add(id);

  const name = getObjectName(object, id, kind);
  const userData = serializeUserData(object.userData, `${path}.userData`);
  userData.id = id;
  if (typeof userData.name !== 'string' || !userData.name.trim()) userData.name = name;
  if (userData.isUserCreated === undefined) userData.isUserCreated = true;

  const rotationOrder = VALID_ROTATION_ORDERS.has(object.rotation?.order) ? object.rotation.order : 'XYZ';

  const node = {
    id,
    type: kind,
    name,
    userData,
    position: readFiniteVector(object, 'position', path),
    rotation: readFiniteVector(object, 'rotation', path),
    rotationOrder,
    scale: readFiniteVector(object, 'scale', path),
    visible: object.visible !== false,
    castShadow: Boolean(object.castShadow),
    receiveShadow: Boolean(object.receiveShadow),
    frustumCulled: object.frustumCulled !== false,
    renderOrder: Number.isFinite(object.renderOrder) ? object.renderOrder : 0,
    children: [],
  };

  if (kind === 'Mesh') {
    node.geometry = serializeGeometry(object.geometry, `${path}.geometry`);
    if (Array.isArray(object.material)) {
      if (object.material.length === 0) {
        throw new WorldSnapshotError(`Mesh at ${path} has an empty material array.`, 'UNSUPPORTED_MATERIAL');
      }
      node.material = object.material.map((material, index) =>
        serializeMaterial(material, `${path}.material[${index}]`),
      );
    } else {
      node.material = serializeMaterial(object.material, `${path}.material`);
    }
  }

  active.add(object);
  try {
    node.children = object.children.map((child, index) =>
      serializeNode(child, `${path}.children[${index}]`, seenIds, active, depth + 1, counter),
    );
  } finally {
    active.delete(object);
  }

  return node;
}

export function serializeObject3D(object) {
  if (!(object instanceof THREE.Object3D)) {
    throw new WorldSnapshotError(
      'Only THREE.Mesh, THREE.Group, and THREE.Object3D instances can be serialized.',
      'UNSUPPORTED_OBJECT',
    );
  }
  return serializeNode(object, 'object', new Set(), new Set(), 0, { count: 0 });
}

export function createWorldSnapshot(objects, { savedAt = new Date().toISOString() } = {}) {
  if (!Array.isArray(objects)) {
    throw new WorldSnapshotError('World objects must be provided as an array.', 'INVALID_ARGUMENT');
  }

  const seenIds = new Set();
  const counter = { count: 0 };
  const serializedObjects = objects.map((object, index) =>
    serializeNode(object, `objects[${index}]`, seenIds, new Set(), 0, counter),
  );

  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    savedAt,
    objects: serializedObjects,
  };
}

function validateVec3(value, path) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new WorldSnapshotError(`${path} must be an array of three numbers.`, 'INVALID_SNAPSHOT');
  }
  value.forEach((entry, index) => ensureFiniteNumber(entry, `${path}[${index}]`));
  return [value[0], value[1], value[2]];
}

function validateNode(node, path, ids, depth, counter) {
  if (!isPlainObject(node)) {
    throw new WorldSnapshotError(`${path} must be an object.`, 'INVALID_SNAPSHOT');
  }
  if (depth > MAX_SNAPSHOT_DEPTH) {
    throw new WorldSnapshotError(`${path} exceeds the maximum depth of ${MAX_SNAPSHOT_DEPTH}.`, 'INVALID_SNAPSHOT');
  }
  counter.count += 1;
  if (counter.count > MAX_SNAPSHOT_NODES) {
    throw new WorldSnapshotError(`Snapshot contains more than ${MAX_SNAPSHOT_NODES} objects.`, 'INVALID_SNAPSHOT');
  }

  if (!['Mesh', 'Group', 'Object3D'].includes(node.type)) {
    throw new WorldSnapshotError(
      `Unsupported object type "${String(node.type)}" at ${path}.`,
      'UNSUPPORTED_OBJECT',
    );
  }

  if (typeof node.id !== 'string' || !node.id.trim()) {
    throw new WorldSnapshotError(`${path}.id must be a non-empty string.`, 'INVALID_SNAPSHOT');
  }
  const id = node.id.trim();
  if (id.length > MAX_ID_LENGTH) {
    throw new WorldSnapshotError(`${path}.id is too long.`, 'INVALID_SNAPSHOT');
  }
  if (ids.has(id)) {
    throw new WorldSnapshotError(`Duplicate object ID "${id}" at ${path}.`, 'DUPLICATE_ID');
  }
  ids.add(id);

  if (typeof node.name !== 'string' || node.name.length > MAX_NAME_LENGTH) {
    throw new WorldSnapshotError(`${path}.name must be a string of at most ${MAX_NAME_LENGTH} characters.`, 'INVALID_SNAPSHOT');
  }

  if (!isPlainObject(node.userData)) {
    throw new WorldSnapshotError(`${path}.userData must be an object.`, 'INVALID_SNAPSHOT');
  }
  assertJsonSafe(node.userData, `${path}.userData`);

  validateVec3(node.position, `${path}.position`);
  validateVec3(node.rotation, `${path}.rotation`);
  validateVec3(node.scale, `${path}.scale`);

  if (node.rotationOrder !== undefined && !VALID_ROTATION_ORDERS.has(node.rotationOrder)) {
    throw new WorldSnapshotError(`${path}.rotationOrder is invalid.`, 'INVALID_SNAPSHOT');
  }
  for (const flag of ['visible', 'castShadow', 'receiveShadow', 'frustumCulled']) {
    if (node[flag] !== undefined && typeof node[flag] !== 'boolean') {
      throw new WorldSnapshotError(`${path}.${flag} must be a boolean.`, 'INVALID_SNAPSHOT');
    }
  }
  if (node.renderOrder !== undefined) {
    ensureFiniteNumber(node.renderOrder, `${path}.renderOrder`);
  }

  if (node.type === 'Mesh') {
    validateGeometrySnapshot(node.geometry, `${path}.geometry`);
    if (Array.isArray(node.material)) {
      if (node.material.length === 0) {
        throw new WorldSnapshotError(`${path}.material array cannot be empty.`, 'INVALID_SNAPSHOT');
      }
      node.material.forEach((material, index) =>
        validateMaterialSnapshot(material, `${path}.material[${index}]`),
      );
    } else {
      validateMaterialSnapshot(node.material, `${path}.material`);
    }
  }

  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) {
      throw new WorldSnapshotError(`${path}.children must be an array.`, 'INVALID_SNAPSHOT');
    }
    node.children.forEach((child, index) =>
      validateNode(child, `${path}.children[${index}]`, ids, depth + 1, counter),
    );
  }

  return node;
}

export function validateWorldSnapshot(input) {
  let snapshot = input;
  if (typeof input === 'string') {
    try {
      snapshot = JSON.parse(input);
    } catch (error) {
      throw new WorldSnapshotError(`Invalid snapshot JSON: ${error.message}`, 'INVALID_SNAPSHOT');
    }
  }

  if (!isPlainObject(snapshot)) {
    throw new WorldSnapshotError('Snapshot must be a JSON object.', 'INVALID_SNAPSHOT');
  }
  if (snapshot.format !== SNAPSHOT_FORMAT) {
    throw new WorldSnapshotError(
      `Invalid snapshot format "${String(snapshot.format)}". Expected "${SNAPSHOT_FORMAT}".`,
      'INVALID_SNAPSHOT',
    );
  }
  if (snapshot.version !== SNAPSHOT_VERSION) {
    throw new WorldSnapshotError(
      `Unsupported snapshot version "${String(snapshot.version)}". Expected ${SNAPSHOT_VERSION}.`,
      'UNSUPPORTED_VERSION',
    );
  }
  if (!Array.isArray(snapshot.objects)) {
    throw new WorldSnapshotError('Snapshot "objects" must be an array.', 'INVALID_SNAPSHOT');
  }
  if (snapshot.savedAt !== undefined && typeof snapshot.savedAt !== 'string') {
    throw new WorldSnapshotError('Snapshot "savedAt" must be a string.', 'INVALID_SNAPSHOT');
  }

  const ids = new Set();
  const counter = { count: 0 };
  snapshot.objects.forEach((node, index) =>
    validateNode(node, `objects[${index}]`, ids, 0, counter),
  );

  return snapshot;
}

function createGeometryFromSnapshot(geometryData) {
  const spec = GEOMETRY_SPECS[geometryData.type];
  const args = spec.params.map((definition) => geometryData.parameters[definition.name]);
  return new spec.ctor(...args);
}

function buildNode(node, allCreated) {
  let object;
  let geometry;
  let materials;

  try {
    if (node.type === 'Mesh') {
      geometry = createGeometryFromSnapshot(node.geometry);
      materials = createMaterialsFromSnapshot(node.material, `objects.${node.id}.material`);
      object = new THREE.Mesh(geometry, materials);
    } else if (node.type === 'Group') {
      object = new THREE.Group();
    } else {
      object = new THREE.Object3D();
    }
  } catch (error) {
    geometry?.dispose();
    if (Array.isArray(materials)) materials.forEach((material) => material.dispose());
    else materials?.dispose();
    throw error;
  }

  object.name = node.name;
  const safeUserData = toJsonSafe(isPlainObject(node.userData) ? node.userData : {});
  object.userData = isPlainObject(safeUserData) ? safeUserData : {};
  object.userData.id = node.id;
  if (typeof object.userData.name !== 'string' || !object.userData.name.trim()) {
    object.userData.name = node.name;
  }
  object.userData.isUserCreated = true;
  object.uuid = node.id;

  object.position.set(...node.position);
  object.rotation.order = node.rotationOrder || 'XYZ';
  object.rotation.set(...node.rotation);
  object.scale.set(...node.scale);
  object.visible = node.visible !== false;
  object.castShadow = node.castShadow === true;
  object.receiveShadow = node.receiveShadow === true;
  object.frustumCulled = node.frustumCulled !== false;
  object.renderOrder = Number.isFinite(node.renderOrder) ? node.renderOrder : 0;

  allCreated.push(object);

  for (const childNode of node.children || []) {
    const child = buildNode(childNode, allCreated);
    object.add(child);
  }

  return object;
}

function disposeObjectHierarchy(root) {
  const geometries = new Set();
  const materials = new Set();

  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) {
      object.material.forEach((material) => materials.add(material));
    } else if (object.material) {
      materials.add(object.material);
    }
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function deserializeWorldSnapshot(input) {
  const snapshot = validateWorldSnapshot(input);
  const builtNodes = [];
  const roots = [];

  try {
    for (const node of snapshot.objects) {
      roots.push(buildNode(node, builtNodes));
    }
    return roots;
  } catch (error) {
    const partialRoots = new Set(roots);
    for (const object of builtNodes) {
      if (!object.parent) partialRoots.add(object);
    }
    partialRoots.forEach(disposeObjectHierarchy);
    if (error instanceof WorldSnapshotError) throw error;
    throw new WorldSnapshotError(`Could not rebuild saved world: ${error.message}`, 'SNAPSHOT_BUILD_FAILED');
  }
}

export function describeSnapshotError(error) {
  if (error instanceof WorldSnapshotError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
