import * as THREE from 'three'

export const WORLD_FORMAT = 'vibe-draw-world'
export const WORLD_VERSION = 1

const MAX_OBJECTS = 10000
const MAX_DEPTH = 64

const GEOMETRY_DEFINITIONS = {
  BoxGeometry: {
    keys: ['width', 'height', 'depth', 'widthSegments', 'heightSegments', 'depthSegments'],
    build: (p) => new THREE.BoxGeometry(p.width, p.height, p.depth, p.widthSegments, p.heightSegments, p.depthSegments),
  },
  SphereGeometry: {
    keys: ['radius', 'widthSegments', 'heightSegments', 'phiStart', 'phiLength', 'thetaStart', 'thetaLength'],
    build: (p) => new THREE.SphereGeometry(p.radius, p.widthSegments, p.heightSegments, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength),
  },
  CylinderGeometry: {
    keys: ['radiusTop', 'radiusBottom', 'height', 'radialSegments', 'heightSegments', 'openEnded', 'thetaStart', 'thetaLength'],
    build: (p) => new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength),
  },
  ConeGeometry: {
    keys: ['radius', 'height', 'radialSegments', 'heightSegments', 'openEnded', 'thetaStart', 'thetaLength'],
    build: (p) => new THREE.ConeGeometry(p.radius, p.height, p.radialSegments, p.heightSegments, p.openEnded, p.thetaStart, p.thetaLength),
  },
  PlaneGeometry: {
    keys: ['width', 'height', 'widthSegments', 'heightSegments'],
    build: (p) => new THREE.PlaneGeometry(p.width, p.height, p.widthSegments, p.heightSegments),
  },
  TorusGeometry: {
    keys: ['radius', 'tube', 'radialSegments', 'tubularSegments', 'arc'],
    build: (p) => new THREE.TorusGeometry(p.radius, p.tube, p.radialSegments, p.tubularSegments, p.arc),
  },
  TorusKnotGeometry: {
    keys: ['radius', 'tube', 'tubularSegments', 'radialSegments', 'p', 'q'],
    build: (p) => new THREE.TorusKnotGeometry(p.radius, p.tube, p.tubularSegments, p.radialSegments, p.p, p.q),
  },
  CircleGeometry: {
    keys: ['radius', 'segments', 'thetaStart', 'thetaLength'],
    build: (p) => new THREE.CircleGeometry(p.radius, p.segments, p.thetaStart, p.thetaLength),
  },
  RingGeometry: {
    keys: ['innerRadius', 'outerRadius', 'thetaSegments', 'phiSegments', 'thetaStart', 'thetaLength'],
    build: (p) => new THREE.RingGeometry(p.innerRadius, p.outerRadius, p.thetaSegments, p.phiSegments, p.thetaStart, p.thetaLength),
  },
  TetrahedronGeometry: {
    keys: ['radius', 'detail'],
    build: (p) => new THREE.TetrahedronGeometry(p.radius, p.detail),
  },
  OctahedronGeometry: {
    keys: ['radius', 'detail'],
    build: (p) => new THREE.OctahedronGeometry(p.radius, p.detail),
  },
  IcosahedronGeometry: {
    keys: ['radius', 'detail'],
    build: (p) => new THREE.IcosahedronGeometry(p.radius, p.detail),
  },
  DodecahedronGeometry: {
    keys: ['radius', 'detail'],
    build: (p) => new THREE.DodecahedronGeometry(p.radius, p.detail),
  },
  CapsuleGeometry: {
    keys: ['radius', 'length', 'capSegments', 'radialSegments'],
    build: (p) => new THREE.CapsuleGeometry(p.radius, p.length, p.capSegments, p.radialSegments),
  },
}

const MATERIAL_BUILDERS = {
  MeshBasicMaterial: () => new THREE.MeshBasicMaterial(),
  MeshLambertMaterial: () => new THREE.MeshLambertMaterial(),
  MeshPhongMaterial: () => new THREE.MeshPhongMaterial(),
  MeshStandardMaterial: () => new THREE.MeshStandardMaterial(),
  MeshPhysicalMaterial: () => new THREE.MeshPhysicalMaterial(),
  MeshNormalMaterial: () => new THREE.MeshNormalMaterial(),
  MeshToonMaterial: () => new THREE.MeshToonMaterial(),
}

const MATERIAL_PROPERTIES = [
  'name', 'color', 'emissive', 'specular', 'sheenColor', 'attenuationColor', 'specularColor',
  'blendColor', 'normalScale', 'clearcoatNormalScale', 'iridescenceThicknessRange',
  'roughness', 'metalness', 'opacity', 'transparent', 'alphaTest', 'side', 'vertexColors',
  'flatShading', 'wireframe', 'wireframeLinewidth', 'fog', 'depthTest', 'depthWrite',
  'blending', 'toneMapped', 'emissiveIntensity', 'shininess', 'reflectivity',
  'refractionRatio', 'combine', 'clearcoat', 'clearcoatRoughness', 'ior', 'iridescence',
  'iridescenceIOR', 'sheen', 'sheenRoughness', 'transmission', 'thickness',
  'attenuationDistance', 'specularIntensity', 'anisotropy', 'anisotropyRotation',
  'envMapIntensity', 'lightMapIntensity', 'aoMapIntensity', 'bumpScale',
  'displacementScale', 'displacementBias', 'alphaHash', 'premultipliedAlpha',
  'forceSinglePass', 'dithering', 'alphaToCoverage', 'colorWrite', 'visible',
  'shadowSide', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'precision',
]

const COLOR_PROPERTIES = new Set(['color', 'emissive', 'specular', 'sheenColor', 'attenuationColor', 'specularColor', 'blendColor'])
const VECTOR_PROPERTIES = new Set(['normalScale', 'clearcoatNormalScale'])
const MATERIAL_PARAMETER_KEYS = new Set(MATERIAL_PROPERTIES)
const RESTRICTED_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

function fail(message) {
  throw new Error(message)
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function assertFiniteNumber(value, path) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${path} must be a finite number`)
  }
  return value
}

function validateGeometryNumber(key, value, path) {
  assertFiniteNumber(value, path)
  if (key.endsWith('Segments') && (!Number.isInteger(value) || value < 1 || value > 10000)) {
    fail(`${path} must be a whole number between 1 and 10000`)
  }
  if (key === 'detail' && (!Number.isInteger(value) || value < 0 || value > 20)) {
    fail(`${path} must be a whole number between 0 and 20`)
  }
  if ((key === 'p' || key === 'q') && (!Number.isInteger(value) || value < 1)) {
    fail(`${path} must be a positive whole number`)
  }
  return value
}

function cleanValue(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') return undefined
  if (ArrayBuffer.isView(value)) return Array.from(value, (entry) => Number.isFinite(entry) ? entry : 0)
  if (value instanceof ArrayBuffer) return Array.from(new Uint8Array(value))
  if (value instanceof THREE.Color) return `#${value.getHexString()}`
  if (value instanceof THREE.Vector2) return [value.x, value.y]
  if (value instanceof THREE.Vector3) return [value.x, value.y, value.z]
  if (value instanceof THREE.Vector4) return [value.x, value.y, value.z, value.w]
  if (value instanceof THREE.Euler) return [value.x, value.y, value.z]
  if (value instanceof THREE.Quaternion) return [value.x, value.y, value.z, value.w]
  if (typeof value !== 'object') return undefined
  if (seen.has(value)) return undefined
  seen.add(value)

  if (Array.isArray(value)) {
    const result = []
    for (const entry of value) {
      const cleaned = cleanValue(entry, seen)
      if (cleaned !== undefined) result.push(cleaned)
      else result.push(null)
    }
    return result
  }

  if (!isPlainObject(value)) return undefined
  const result = {}
  for (const key of Object.keys(value)) {
    if (RESTRICTED_KEYS.has(key)) continue
    const cleaned = cleanValue(value[key], seen)
    if (cleaned !== undefined) result[key] = cleaned
  }
  return result
}

export function sanitizeUserData(userData) {
  if (!isPlainObject(userData)) return {}
  return cleanValue(userData) || {}
}

function transformArray(value, path) {
  if (!Array.isArray(value) || value.length !== 3) fail(`${path} must be an array of three numbers`)
  return value.map((entry, index) => assertFiniteNumber(entry, `${path}[${index}]`))
}

function getObjectId(object) {
  const configuredId = object.userData?.id
  const candidate = typeof configuredId === 'string' && configuredId.trim() ? configuredId : (object.uuid || object.name)
  if (typeof candidate !== 'string' || candidate.length === 0) {
    fail(`Object "${object.type}" has no usable ID`)
  }
  return candidate
}

function getObjectKind(object, path) {
  if (object instanceof THREE.Mesh) {
    if (object.isSkinnedMesh || object.isInstancedMesh || object.isBatchedMesh) {
      fail(`${path} is a specialized mesh (${object.type}) that is not supported by offline snapshots`)
    }
    return 'mesh'
  }
  if (object instanceof THREE.Group) return 'group'
  if (object instanceof THREE.Object3D && object.type === 'Object3D') return 'object'
  fail(`${path} is a ${object.type || 'unknown object'}; only primitive meshes, groups, and Object3D nodes are supported`)
}

function serializedMaterialValue(material, key) {
  let value
  try {
    value = material[key]
  } catch {
    return undefined
  }
  if (value === undefined || typeof value === 'function') return undefined
  if (value instanceof THREE.Color) return `#${value.getHexString()}`
  if (value instanceof THREE.Vector2) return [value.x, value.y]
  if (value instanceof THREE.Vector3) return [value.x, value.y, value.z]
  if (value instanceof THREE.Vector4) return [value.x, value.y, value.z, value.w]
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    if (value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) return [...value]
    if (value.every((entry) => typeof entry === 'string')) return [...value]
  }
  return undefined
}

function serializeMaterial(material, path) {
  if (!(material instanceof THREE.Material)) fail(`${path} is not a Three.js material`)
  if (!MATERIAL_BUILDERS[material.type]) {
    fail(`${path} uses unsupported material type ${material.type}`)
  }

  for (const key of Object.keys(material)) {
    const value = material[key]
    if (value && typeof value === 'object' && value.isTexture) {
      fail(`${path} uses a texture (${key}); textured materials cannot be stored in an offline primitive snapshot`)
    }
  }

  const parameters = {}
  for (const key of MATERIAL_PROPERTIES) {
    const value = serializedMaterialValue(material, key)
    if (value !== undefined) parameters[key] = value
  }

  return {
    type: material.type,
    name: typeof material.name === 'string' ? material.name : '',
    parameters,
    userData: sanitizeUserData(material.userData),
  }
}

function serializeGeometry(geometry, path) {
  if (!(geometry instanceof THREE.BufferGeometry)) fail(`${path} is not a Three.js geometry`)
  const definition = GEOMETRY_DEFINITIONS[geometry.type]
  if (!definition) {
    fail(`${path} uses unsupported geometry type ${geometry.type}; use a Three.js primitive geometry`)
  }
  if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0) {
    fail(`${path} has morph targets, which are not supported by primitive snapshots`)
  }

  const source = geometry.parameters
  if (!isPlainObject(source)) fail(`${path}.parameters is missing`)
  const parameters = {}
  for (const key of definition.keys) {
    const value = source[key]
    if (value === undefined) fail(`${path}.parameters.${key} is missing`)
    if (typeof value === 'number') parameters[key] = validateGeometryNumber(key, value, `${path}.parameters.${key}`)
    else if (typeof value === 'boolean' || typeof value === 'string') parameters[key] = value
    else fail(`${path}.parameters.${key} is not JSON-safe`)
  }
  return { type: geometry.type, parameters }
}

function serializeObject(object, path, ids) {
  if (!(object instanceof THREE.Object3D)) fail(`${path} is not a Three.js Object3D`)

  const kind = getObjectKind(object, path)
  const id = getObjectId(object)
  if (ids.has(id)) fail(`${path} reuses duplicate object ID "${id}"`)
  ids.add(id)

  const serializedUserData = sanitizeUserData(object.userData)
  serializedUserData.id = id
  if (!serializedUserData.name && object.name) serializedUserData.name = object.name

  const data = {
    id,
    type: kind,
    objectType: object.type,
    name: typeof object.name === 'string' ? object.name : (object.userData?.name || ''),
    visible: object.visible !== false,
    castShadow: object.castShadow === true,
    receiveShadow: object.receiveShadow === true,
    renderOrder: Number.isFinite(object.renderOrder) ? object.renderOrder : 0,
    position: [object.position.x, object.position.y, object.position.z],
    rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
    rotationOrder: object.rotation.order,
    quaternion: [object.quaternion.x, object.quaternion.y, object.quaternion.z, object.quaternion.w],
    scale: [object.scale.x, object.scale.y, object.scale.z],
    userData: serializedUserData,
    children: [],
  }

  if (kind === 'mesh') {
    data.geometry = serializeGeometry(object.geometry, `${path}.geometry`)
    if (Array.isArray(object.material)) {
      if (object.material.length === 0) fail(`${path}.material is an empty array`)
      data.material = object.material.map((material, index) => serializeMaterial(material, `${path}.material[${index}]`))
      data.materialIsArray = true
    } else {
      data.material = serializeMaterial(object.material, `${path}.material`)
      data.materialIsArray = false
    }
  }

  for (let index = 0; index < object.children.length; index += 1) {
    data.children.push(serializeObject(object.children[index], `${path}.children[${index}]`, ids))
  }
  return data
}

export function serializeWorld(objects) {
  if (!Array.isArray(objects)) fail('World objects must be an array')
  const ids = new Set()
  const serializedObjects = objects.map((object, index) => serializeObject(object, `objects[${index}]`, ids))
  return {
    format: WORLD_FORMAT,
    version: WORLD_VERSION,
    savedAt: new Date().toISOString(),
    objects: serializedObjects,
  }
}

function normalizeKind(type, path) {
  const normalized = typeof type === 'string' ? type.toLowerCase() : ''
  if (normalized !== 'mesh' && normalized !== 'group' && normalized !== 'object') {
    fail(`${path}.type must be mesh, group, or object`)
  }
  return normalized
}

function validateNodeShape(data, path) {
  if (!isPlainObject(data)) fail(`${path} must be an object`)
  if (typeof data.id !== 'string' || data.id.trim() === '') fail(`${path}.id must be a non-empty string`)
  const kind = normalizeKind(data.type, path)
  if (typeof data.name !== 'string') fail(`${path}.name must be a string`)
  if (!Array.isArray(data.position)) fail(`${path}.position is missing`)
  if (!Array.isArray(data.scale)) fail(`${path}.scale is missing`)
  if (data.quaternion !== undefined && (!Array.isArray(data.quaternion) || data.quaternion.length !== 4)) {
    fail(`${path}.quaternion must be an array of four numbers`)
  }
  if (data.rotation !== undefined && !Array.isArray(data.rotation)) fail(`${path}.rotation must be an array`)
  if (data.userData !== undefined && !isPlainObject(data.userData)) fail(`${path}.userData must be a JSON object`)
  if (data.children !== undefined && !Array.isArray(data.children)) fail(`${path}.children must be an array`)
  if (kind === 'mesh') {
    if (!isPlainObject(data.geometry)) fail(`${path}.geometry is missing`)
    if (data.material === undefined) fail(`${path}.material is missing`)
  }
  return kind
}

function applyTransform(object, data, path) {
  const position = transformArray(data.position, `${path}.position`)
  const scale = transformArray(data.scale, `${path}.scale`)
  object.position.set(...position)
  object.scale.set(...scale)

  if (data.rotation !== undefined) {
    const rotation = transformArray(data.rotation, `${path}.rotation`)
    const order = typeof data.rotationOrder === 'string' ? data.rotationOrder : 'XYZ'
    if (!['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY'].includes(order)) fail(`${path}.rotationOrder is invalid`)
    object.rotation.set(rotation[0], rotation[1], rotation[2], order)
  } else if (data.quaternion !== undefined) {
    const quaternion = data.quaternion.map((entry, index) => assertFiniteNumber(entry, `${path}.quaternion[${index}]`))
    object.quaternion.set(...quaternion).normalize()
  }
}

function buildMaterial(data, path) {
  if (!isPlainObject(data)) fail(`${path} must be an object`)
  const builder = MATERIAL_BUILDERS[data.type]
  if (!builder) fail(`${path}.type ${String(data.type)} is not a supported material type`)
  const material = builder()
  const parameters = data.parameters === undefined ? {} : data.parameters
  if (!isPlainObject(parameters)) fail(`${path}.parameters must be an object`)

  for (const [key, value] of Object.entries(parameters)) {
    if (RESTRICTED_KEYS.has(key)) continue
    if (!MATERIAL_PARAMETER_KEYS.has(key)) fail(`${path}.parameters.${key} is not a supported material property`)
    const current = material[key]
    if (COLOR_PROPERTIES.has(key)) {
      if (typeof value !== 'string' || !/^#?[0-9a-fA-F]{6}$/.test(value)) fail(`${path}.parameters.${key} must be a hex color`)
      material[key] = new THREE.Color(value.startsWith('#') ? value : `#${value}`)
    } else if (VECTOR_PROPERTIES.has(key)) {
      if (!Array.isArray(value) || value.length !== 2) fail(`${path}.parameters.${key} must be a two-number array`)
      material[key] = new THREE.Vector2(assertFiniteNumber(value[0], `${path}.parameters.${key}[0]`), assertFiniteNumber(value[1], `${path}.parameters.${key}[1]`))
    } else if (current instanceof THREE.Color) {
      if (typeof value !== 'string') fail(`${path}.parameters.${key} must be a color string`)
      material[key] = new THREE.Color(value)
    } else if (Array.isArray(value)) {
      if (!value.every((entry) => typeof entry === 'number' && Number.isFinite(entry))) fail(`${path}.parameters.${key} must be a number array`)
      material[key] = [...value]
    } else if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
      material[key] = value
    } else {
      fail(`${path}.parameters.${key} is not JSON-safe`)
    }
  }

  material.name = typeof data.name === 'string' ? data.name : ''
  material.userData = sanitizeUserData(data.userData)
  material.needsUpdate = true
  return material
}

function buildGeometry(data, path) {
  const definition = GEOMETRY_DEFINITIONS[data.type]
  if (!definition) fail(`${path}.type ${String(data.type)} is not a supported primitive geometry`)
  if (!isPlainObject(data.parameters)) fail(`${path}.parameters must be an object`)
  const parameters = {}
  for (const key of definition.keys) {
    const value = data.parameters[key]
    if (value === undefined) fail(`${path}.parameters.${key} is missing`)
    if (typeof value === 'number') parameters[key] = validateGeometryNumber(key, value, `${path}.parameters.${key}`)
    else if (typeof value === 'boolean' || typeof value === 'string') parameters[key] = value
    else fail(`${path}.parameters.${key} is not JSON-safe`)
  }
  try {
    return definition.build(parameters)
  } catch (error) {
    fail(`${path} could not be reconstructed: ${error.message}`)
  }
}

function buildNode(data, path, ids, counter, depth) {
  if (depth > MAX_DEPTH) fail(`${path} exceeds the maximum hierarchy depth of ${MAX_DEPTH}`)
  if (counter.count >= MAX_OBJECTS) fail(`Snapshot exceeds the maximum of ${MAX_OBJECTS} objects`)
  const kind = validateNodeShape(data, path)
  if (ids.has(data.id)) fail(`${path}.id "${data.id}" is duplicated`)
  ids.add(data.id)
  counter.count += 1

  let object
  if (kind === 'mesh') {
    const geometry = buildGeometry(data.geometry, `${path}.geometry`)
    let material
    if (data.materialIsArray === true) {
      if (!Array.isArray(data.material) || data.material.length === 0) fail(`${path}.material must be a non-empty array`)
      material = data.material.map((entry, index) => buildMaterial(entry, `${path}.material[${index}]`))
    } else if (Array.isArray(data.material)) {
      if (data.material.length === 0) fail(`${path}.material must not be empty`)
      material = data.material.map((entry, index) => buildMaterial(entry, `${path}.material[${index}]`))
    } else {
      material = buildMaterial(data.material, `${path}.material`)
    }
    object = new THREE.Mesh(geometry, material)
  } else if (kind === 'group') {
    object = new THREE.Group()
  } else {
    object = new THREE.Object3D()
  }

  object.name = data.name
  applyTransform(object, data, path)
  object.visible = data.visible !== false
  object.castShadow = data.castShadow === true
  object.receiveShadow = data.receiveShadow === true
  object.renderOrder = Number.isFinite(data.renderOrder) ? data.renderOrder : 0
  object.userData = sanitizeUserData(data.userData)
  object.userData.id = data.id
  object.userData.name = data.name
  object.userData.isUserCreated = true
  object.userData.isSerializedFromCode = true

  if (data.children !== undefined) {
    data.children.forEach((child, index) => {
      object.add(buildNode(child, `${path}.children[${index}]`, ids, counter, depth + 1))
    })
  }
  return object
}

export function parseWorldSnapshot(raw) {
  let snapshot
  try {
    snapshot = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (error) {
    fail(`Snapshot is not valid JSON: ${error.message}`)
  }

  if (!isPlainObject(snapshot)) fail('Snapshot must be a JSON object')
  if (snapshot.format !== undefined && snapshot.format !== WORLD_FORMAT) fail(`Snapshot format must be ${WORLD_FORMAT}`)
  if (snapshot.version !== undefined && snapshot.version !== WORLD_VERSION) fail(`Unsupported snapshot version ${snapshot.version}`)
  if (!Array.isArray(snapshot.objects)) fail('Snapshot objects must be an array')

  const ids = new Set()
  const counter = { count: 0 }
  const stagingRoot = new THREE.Group()
  stagingRoot.name = '__snapshot_staging__'
  snapshot.objects.forEach((entry, index) => {
    stagingRoot.add(buildNode(entry, `objects[${index}]`, ids, counter, 0))
  })

  const objects = stagingRoot.children.slice()
  for (const object of objects) stagingRoot.remove(object)
  return { objects, objectCount: counter.count, savedAt: snapshot.savedAt || null }
}

