import * as THREE from 'three'

export const STORAGE_KEY = 'vibe-draw:world:v1'
export const SNAPSHOT_KIND = 'vibe-draw-world'
export const SNAPSHOT_VERSION = 1

const MAX_OBJECTS = 500
const MAX_CHILDREN = 200
const MAX_DEPTH = 32
const MAX_STRING_LENGTH = 4000

const GEOMETRY_SPECS = {
  BoxGeometry: [
    { name: 'width', kind: 'number', fallback: 1 },
    { name: 'height', kind: 'number', fallback: 1 },
    { name: 'depth', kind: 'number', fallback: 1 },
    { name: 'widthSegments', kind: 'int', fallback: 1 },
    { name: 'heightSegments', kind: 'int', fallback: 1 },
    { name: 'depthSegments', kind: 'int', fallback: 1 },
  ],
  SphereGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'widthSegments', kind: 'int', fallback: 32 },
    { name: 'heightSegments', kind: 'int', fallback: 16 },
    { name: 'phiStart', kind: 'number', fallback: 0 },
    { name: 'phiLength', kind: 'number', fallback: Math.PI * 2 },
    { name: 'thetaStart', kind: 'number', fallback: 0 },
    { name: 'thetaLength', kind: 'number', fallback: Math.PI },
  ],
  CylinderGeometry: [
    { name: 'radiusTop', kind: 'number', fallback: 1 },
    { name: 'radiusBottom', kind: 'number', fallback: 1 },
    { name: 'height', kind: 'number', fallback: 1 },
    { name: 'radialSegments', kind: 'int', fallback: 32 },
    { name: 'heightSegments', kind: 'int', fallback: 1 },
    { name: 'openEnded', kind: 'boolean', fallback: false },
    { name: 'thetaStart', kind: 'number', fallback: 0 },
    { name: 'thetaLength', kind: 'number', fallback: Math.PI * 2 },
  ],
  ConeGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'height', kind: 'number', fallback: 1 },
    { name: 'radialSegments', kind: 'int', fallback: 32 },
    { name: 'heightSegments', kind: 'int', fallback: 1 },
    { name: 'openEnded', kind: 'boolean', fallback: false },
    { name: 'thetaStart', kind: 'number', fallback: 0 },
    { name: 'thetaLength', kind: 'number', fallback: Math.PI * 2 },
  ],
  PlaneGeometry: [
    { name: 'width', kind: 'number', fallback: 1 },
    { name: 'height', kind: 'number', fallback: 1 },
    { name: 'widthSegments', kind: 'int', fallback: 1 },
    { name: 'heightSegments', kind: 'int', fallback: 1 },
  ],
  CircleGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'segments', kind: 'int', fallback: 32 },
    { name: 'thetaStart', kind: 'number', fallback: 0 },
    { name: 'thetaLength', kind: 'number', fallback: Math.PI * 2 },
  ],
  RingGeometry: [
    { name: 'innerRadius', kind: 'number', fallback: 0.5 },
    { name: 'outerRadius', kind: 'number', fallback: 1 },
    { name: 'thetaSegments', kind: 'int', fallback: 32 },
    { name: 'phiSegments', kind: 'int', fallback: 1 },
    { name: 'thetaStart', kind: 'number', fallback: 0 },
    { name: 'thetaLength', kind: 'number', fallback: Math.PI * 2 },
  ],
  TorusGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'tube', kind: 'number', fallback: 0.4 },
    { name: 'radialSegments', kind: 'int', fallback: 12 },
    { name: 'tubularSegments', kind: 'int', fallback: 48 },
    { name: 'arc', kind: 'number', fallback: Math.PI * 2 },
  ],
  TorusKnotGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'tube', kind: 'number', fallback: 0.4 },
    { name: 'tubularSegments', kind: 'int', fallback: 64 },
    { name: 'radialSegments', kind: 'int', fallback: 8 },
    { name: 'p', kind: 'int', fallback: 2 },
    { name: 'q', kind: 'int', fallback: 3 },
  ],
  DodecahedronGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'detail', kind: 'int', fallback: 0 },
  ],
  IcosahedronGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'detail', kind: 'int', fallback: 0 },
  ],
  OctahedronGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'detail', kind: 'int', fallback: 0 },
  ],
  TetrahedronGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'detail', kind: 'int', fallback: 0 },
  ],
  CapsuleGeometry: [
    { name: 'radius', kind: 'number', fallback: 1 },
    { name: 'length', kind: 'number', fallback: 1 },
    { name: 'capSegments', kind: 'int', fallback: 4 },
    { name: 'radialSegments', kind: 'int', fallback: 8 },
  ],
}

const MATERIAL_TYPES = new Set([
  'MeshStandardMaterial',
  'MeshPhysicalMaterial',
  'MeshBasicMaterial',
  'MeshPhongMaterial',
  'MeshLambertMaterial',
  'MeshNormalMaterial',
  'MeshToonMaterial',
  'MeshMatcapMaterial',
  'MeshDepthMaterial',
  'MeshDistanceMaterial',
  'LineBasicMaterial',
  'LineDashedMaterial',
  'PointsMaterial',
  'SpriteMaterial',
])

const MATERIAL_FIELDS = [
  'roughness',
  'metalness',
  'opacity',
  'transparent',
  'side',
  'wireframe',
  'wireframeLinewidth',
  'flatShading',
  'visible',
  'depthTest',
  'depthWrite',
  'depthFunc',
  'alphaTest',
  'blending',
  'toneMapped',
  'fog',
  'vertexColors',
  'shininess',
  'clearcoat',
  'clearcoatRoughness',
  'transmission',
  'ior',
  'thickness',
  'sheen',
  'sheenRoughness',
  'iridescence',
  'iridescenceIOR',
  'envMapIntensity',
  'emissiveIntensity',
  'size',
  'sizeAttenuation',
  'dashSize',
  'gapSize',
  'scale',
]

const COLOR_FIELDS = new Set(['color', 'emissive', 'specular', 'sheenColor'])

const TEXTURE_FIELDS = new Set([
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'envMap',
  'lightMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'transmissionMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'thicknessMap',
  'gradientMap',
  'matcap',
])

export class PersistenceError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PersistenceError'
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isSafeKey(key) {
  return key !== '__proto__' && key !== 'prototype' && key !== 'constructor'
}

function jsonSafe(value, path = 'value', seen = new Set()) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    if (typeof value === 'string' && value.length > MAX_STRING_LENGTH) {
      throw new PersistenceError(`${path} exceeds ${MAX_STRING_LENGTH} characters`)
    }
    return value
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new PersistenceError(`${path} is not a finite number`)
    return value
  }

  if (typeof value !== 'object') {
    throw new PersistenceError(`${path} contains an unsupported ${typeof value} value`)
  }

  if (seen.has(value)) return '[Circular]'
  seen.add(value)

  try {
    if (Array.isArray(value)) {
      if (value.length > MAX_CHILDREN) {
        throw new PersistenceError(`${path} has too many entries`)
      }
      return value.map((item, index) => jsonSafe(item, `${path}[${index}]`, seen))
    }

    if (value.isColor && typeof value.getHexString === 'function') {
      return `#${value.getHexString()}`
    }

    if (value.isEuler) return [value.x, value.y, value.z, value.order]
    if (value.isQuaternion) return [value.x, value.y, value.z, value.w]
    if (value.isVector2 || value.isVector3 || value.isVector4 || value.isMatrix3 || value.isMatrix4) {
      return jsonSafe(value.toArray(), path, seen)
    }

    if (!isPlainObject(value)) {
      throw new PersistenceError(`${path} is not a JSON-safe object`)
    }

    const result = {}
    for (const [key, item] of Object.entries(value)) {
      if (!isSafeKey(key)) continue
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue
      result[key] = jsonSafe(item, `${path}.${key}`, seen)
    }
    return result
  } finally {
    seen.delete(value)
  }
}

function sanitizeUserData(userData, path) {
  const data = {}
  const skipped = []

  if (userData === undefined || userData === null) return { data, skipped }
  if (!isPlainObject(userData)) {
    return { data, skipped: [`${path} is not a plain object`] }
  }

  for (const [key, value] of Object.entries(userData)) {
    if (!isSafeKey(key)) continue
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
      skipped.push(`${path}.${key}`)
      continue
    }
    try {
      data[key] = jsonSafe(value, `${path}.${key}`)
    } catch {
      skipped.push(`${path}.${key}`)
    }
  }

  return { data, skipped }
}

function vectorToArray(vector, path) {
  return [vector.x, vector.y, vector.z].map((value, index) => {
    if (!Number.isFinite(value)) {
      throw new PersistenceError(`${path}[${index}] is not a finite number`)
    }
    return value
  })
}

function colorToHex(color, fallback = '#ffffff') {
  return color && color.isColor && typeof color.getHexString === 'function'
    ? `#${color.getHexString()}`
    : fallback
}

function serializeGeometry(geometry, path) {
  if (!geometry || typeof geometry.type !== 'string') {
    throw new PersistenceError(`${path} has no readable geometry`)
  }

  const spec = GEOMETRY_SPECS[geometry.type]
  if (!spec) {
    throw new PersistenceError(
      `${path} uses unsupported geometry "${geometry.type}" (only primitive geometries can be saved)`,
    )
  }

  const source = isPlainObject(geometry.parameters) ? geometry.parameters : {}
  const parameters = {}

  for (const entry of spec) {
    const rawValue = source[entry.name] === undefined ? entry.fallback : source[entry.name]
    if (entry.kind === 'boolean') {
      parameters[entry.name] = Boolean(rawValue)
      continue
    }
    const numericValue = Number(rawValue)
    if (!Number.isFinite(numericValue)) {
      throw new PersistenceError(`${path}.geometry.parameters.${entry.name} is not finite`)
    }
    parameters[entry.name] = entry.kind === 'int' ? Math.trunc(numericValue) : numericValue
  }

  return { type: geometry.type, parameters }
}

function serializeMaterial(material, path) {
  if (!material || typeof material.type !== 'string' || !MATERIAL_TYPES.has(material.type)) {
    throw new PersistenceError(
      `${path} uses unsupported material "${material?.type ?? 'unknown'}"`,
    )
  }

  for (const field of TEXTURE_FIELDS) {
    if (material[field] !== null && material[field] !== undefined) {
      throw new PersistenceError(`${path} uses unsupported texture "${field}"`)
    }
  }

  const parameters = {}
  parameters.color = colorToHex(material.color)
  if (material.emissive?.isColor) parameters.emissive = colorToHex(material.emissive)
  if (material.specular?.isColor) parameters.specular = colorToHex(material.specular)
  if (material.sheenColor?.isColor) parameters.sheenColor = colorToHex(material.sheenColor)

  for (const field of MATERIAL_FIELDS) {
    const value = material[field]
    if (typeof value === 'number' && Number.isFinite(value)) parameters[field] = value
    else if (typeof value === 'boolean') parameters[field] = value
  }

  return { type: material.type, color: parameters.color, parameters }
}

function serializeMaterialSet(material, path) {
  if (Array.isArray(material)) {
    if (material.length === 0) throw new PersistenceError(`${path} has an empty material array`)
    return material.map((item, index) => serializeMaterial(item, `${path}[${index}]`))
  }
  return [serializeMaterial(material, path)]
}

export function serializeObject(object, path = 'world[0]') {
  if (!object || !object.isObject3D) {
    throw new PersistenceError(`${path} is not a THREE.Object3D`)
  }

  if (object.isSkinnedMesh || object.isInstancedMesh) {
    throw new PersistenceError(`${path} uses unsupported mesh type "${object.type}"`)
  }

  let type
  if (object.isMesh) type = 'mesh'
  else if (object.isGroup) type = 'group'
  else if (object.type === 'Object3D') type = 'object'
  else {
    throw new PersistenceError(`${path} uses unsupported object type "${object.type}"`)
  }

  const id = typeof object.userData?.id === 'string' && object.userData.id.trim()
    ? object.userData.id
    : object.uuid
  if (!id || typeof id !== 'string') throw new PersistenceError(`${path} has no valid id`)

  const { data: userData } = sanitizeUserData(object.userData, `${path}.userData`)
  const name = typeof object.name === 'string' && object.name.trim()
    ? object.name
    : typeof userData.name === 'string' && userData.name.trim()
      ? userData.name
      : `${type} ${id.slice(0, 8)}`

  const record = {
    id,
    type,
    name,
    position: vectorToArray(object.position, `${path}.position`),
    rotation: vectorToArray(object.rotation, `${path}.rotation`),
    quaternion: [
      object.quaternion.x,
      object.quaternion.y,
      object.quaternion.z,
      object.quaternion.w,
    ],
    scale: vectorToArray(object.scale, `${path}.scale`),
    visible: object.visible !== false,
    castShadow: Boolean(object.castShadow),
    receiveShadow: Boolean(object.receiveShadow),
    renderOrder: Number.isFinite(object.renderOrder) ? object.renderOrder : 0,
    userData: { ...userData, id, name },
  }

  record.quaternion.forEach((value, index) => {
    if (!Number.isFinite(value)) {
      throw new PersistenceError(`${path}.quaternion[${index}] is not a finite number`)
    }
  })

  if (type === 'mesh') {
    record.geometry = serializeGeometry(object.geometry, `${path}.geometry`)
    const materials = serializeMaterialSet(object.material, `${path}.material`)
    record.material = materials[0]
    if (materials.length > 1) record.materials = materials
  }

  if (object.children.length > 0) {
    if (object.children.length > MAX_CHILDREN) {
      throw new PersistenceError(`${path} has too many children`)
    }
    record.children = object.children.map((child, index) =>
      serializeObject(child, `${path}.children[${index}]`),
    )
  }

  return record
}

function validateVector(value, path, length, fallback) {
  if (value === undefined) return [...fallback]
  if (!Array.isArray(value) || value.length !== length) {
    throw new PersistenceError(`${path} must be an array of ${length} numbers`)
  }
  return value.map((item, index) => {
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      throw new PersistenceError(`${path}[${index}] is not a finite number`)
    }
    return item
  })
}

function validateGeometry(record, path) {
  if (!isPlainObject(record)) throw new PersistenceError(`${path} must be an object`)
  const spec = GEOMETRY_SPECS[record.type]
  if (!spec) throw new PersistenceError(`${path} has unsupported geometry type "${record.type}"`)
  if (!isPlainObject(record.parameters)) {
    throw new PersistenceError(`${path}.parameters must be an object`)
  }

  const parameters = {}
  for (const entry of spec) {
    const rawValue = record.parameters[entry.name] === undefined
      ? entry.fallback
      : record.parameters[entry.name]

    if (entry.kind === 'boolean') {
      if (typeof rawValue !== 'boolean') {
        throw new PersistenceError(`${path}.parameters.${entry.name} must be a boolean`)
      }
      parameters[entry.name] = rawValue
      continue
    }

    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
      throw new PersistenceError(`${path}.parameters.${entry.name} must be a finite number`)
    }
    if (entry.kind === 'int' && !Number.isInteger(rawValue)) {
      throw new PersistenceError(`${path}.parameters.${entry.name} must be an integer`)
    }
    parameters[entry.name] = rawValue
  }

  return { type: record.type, parameters }
}

function normalizeColor(value, path) {
  if (typeof value !== 'string' || !/^#?[\da-f]{6}$/i.test(value)) {
    throw new PersistenceError(`${path} must be a six-digit hex color`)
  }
  return value.startsWith('#') ? value.toLowerCase() : `#${value.toLowerCase()}`
}

function validateMaterial(record, path) {
  if (!isPlainObject(record)) throw new PersistenceError(`${path} must be an object`)
  if (typeof record.type !== 'string' || !MATERIAL_TYPES.has(record.type)) {
    throw new PersistenceError(`${path} has unsupported material type "${record.type}"`)
  }

  const color = normalizeColor(record.color ?? '#ffffff', `${path}.color`)
  const source = record.parameters === undefined ? {} : record.parameters
  if (!isPlainObject(source)) throw new PersistenceError(`${path}.parameters must be an object`)

  const parameters = { color }
  for (const [key, value] of Object.entries(source)) {
    if (!isSafeKey(key)) continue
    if (TEXTURE_FIELDS.has(key)) {
      throw new PersistenceError(`${path}.parameters.${key} is not JSON-safe`)
    }

    const allowed = COLOR_FIELDS.has(key) || MATERIAL_FIELDS.includes(key)
    if (!allowed) continue

    if (typeof value === 'boolean') {
      parameters[key] = value
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      parameters[key] = value
    } else if (COLOR_FIELDS.has(key)) {
      parameters[key] = normalizeColor(value, `${path}.parameters.${key}`)
    }
  }

  return { type: record.type, color, parameters }
}

function validateMaterialSet(record, path) {
  if (Array.isArray(record.materials)) {
    if (record.materials.length === 0) throw new PersistenceError(`${path}.materials is empty`)
    return {
      material: validateMaterial(record.materials[0], `${path}.materials[0]`),
      materials: record.materials.map((item, index) =>
        validateMaterial(item, `${path}.materials[${index}]`),
      ),
    }
  }
  if (record.material === undefined) {
    throw new PersistenceError(`${path} is missing a material`)
  }
  const material = validateMaterial(record.material, `${path}.material`)
  return { material, materials: [material] }
}

function validateObject(record, path, seenIds, depth) {
  if (depth > MAX_DEPTH) throw new PersistenceError(`${path} exceeds maximum nesting depth`)
  if (!isPlainObject(record)) throw new PersistenceError(`${path} must be an object`)

  if (typeof record.id !== 'string' || record.id.trim().length === 0 || record.id.length > 200) {
    throw new PersistenceError(`${path}.id must be a non-empty string`)
  }
  if (seenIds.has(record.id)) throw new PersistenceError(`${path}.id "${record.id}" is duplicated`)
  seenIds.add(record.id)

  if (!['mesh', 'group', 'object'].includes(record.type)) {
    throw new PersistenceError(`${path}.type "${record.type}" is unsupported`)
  }

  const name = typeof record.name === 'string' && record.name.trim()
    ? record.name.slice(0, 200)
    : `${record.type} ${record.id.slice(0, 8)}`

  const position = validateVector(record.position, `${path}.position`, 3, [0, 0, 0])
  const rotation = validateVector(record.rotation, `${path}.rotation`, 3, [0, 0, 0])
  const scale = validateVector(record.scale, `${path}.scale`, 3, [1, 1, 1])
  const quaternion = record.quaternion === undefined
    ? null
    : validateVector(record.quaternion, `${path}.quaternion`, 4, [0, 0, 0, 1])

  if (record.userData !== undefined && !isPlainObject(record.userData)) {
    throw new PersistenceError(`${path}.userData must be a plain object`)
  }
  const userData = jsonSafe(record.userData ?? {}, `${path}.userData`)
  if (!isPlainObject(userData)) throw new PersistenceError(`${path}.userData must be a plain object`)
  userData.id = record.id
  userData.name = name

  const clean = {
    id: record.id,
    type: record.type,
    name,
    position,
    rotation,
    quaternion,
    scale,
    visible: record.visible === undefined ? true : Boolean(record.visible),
    castShadow: record.castShadow === true,
    receiveShadow: record.receiveShadow === true,
    renderOrder: Number.isFinite(record.renderOrder) ? record.renderOrder : 0,
    userData,
    children: [],
  }

  if (record.type === 'mesh') {
    clean.geometry = validateGeometry(record.geometry, `${path}.geometry`)
    const materials = validateMaterialSet(record, `${path}.material`)
    clean.material = materials.material
    if (materials.materials.length > 1) clean.materials = materials.materials
  }

  if (record.children !== undefined) {
    if (!Array.isArray(record.children)) {
      throw new PersistenceError(`${path}.children must be an array`)
    }
    if (record.children.length > MAX_CHILDREN) {
      throw new PersistenceError(`${path}.children has too many entries`)
    }
    clean.children = record.children.map((child, index) =>
      validateObject(child, `${path}.children[${index}]`, seenIds, depth + 1),
    )
  }

  return clean
}

export function validateSnapshot(input) {
  const errors = []
  const fail = (message) => errors.push(message)

  if (!isPlainObject(input)) {
    return { ok: false, errors: ['snapshot must be a JSON object'] }
  }

  if (input.kind !== SNAPSHOT_KIND) fail(`snapshot.kind must be "${SNAPSHOT_KIND}"`)
  if (input.version !== SNAPSHOT_VERSION) {
    fail(`snapshot.version ${String(input.version)} is not supported`)
  }
  if (!Array.isArray(input.objects)) fail('snapshot.objects must be an array')

  if (errors.length > 0) return { ok: false, errors }
  if (input.objects.length > MAX_OBJECTS) {
    return { ok: false, errors: [`snapshot has more than ${MAX_OBJECTS} objects`] }
  }

  const seenIds = new Set()
  const objects = []
  input.objects.forEach((record, index) => {
    try {
      objects.push(validateObject(record, `objects[${index}]`, seenIds, 0))
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error))
    }
  })

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    errors: [],
    snapshot: {
      kind: SNAPSHOT_KIND,
      version: SNAPSHOT_VERSION,
      savedAt: typeof input.savedAt === 'string' ? input.savedAt.slice(0, 40) : null,
      objectCount: objects.length,
      objects,
    },
  }
}

export function serializeWorld(objects) {
  const list = Array.from(objects ?? [])
  if (list.length > MAX_OBJECTS) {
    throw new PersistenceError(`World has more than ${MAX_OBJECTS} objects`)
  }

  const records = list.map((object, index) => serializeObject(object, `world[${index}]`))
  const snapshot = {
    kind: SNAPSHOT_KIND,
    version: SNAPSHOT_VERSION,
    savedAt: new Date().toISOString(),
    objectCount: records.length,
    objects: records,
  }

  const result = validateSnapshot(snapshot)
  if (!result.ok) throw new PersistenceError(`Snapshot validation failed: ${result.errors[0]}`)
  return result.snapshot
}

export function parseSnapshot(text) {
  if (typeof text !== 'string') throw new PersistenceError('Saved snapshot is missing')
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new PersistenceError(`Saved snapshot is not valid JSON: ${error.message}`)
  }
}

function createGeometry(record) {
  const constructor = THREE[record.type]
  if (typeof constructor !== 'function') {
    throw new PersistenceError(`Geometry ${record.type} is unavailable in this Three.js build`)
  }
  const args = GEOMETRY_SPECS[record.type].map((entry) => record.parameters[entry.name])
  return new constructor(...args)
}

function applyMaterialParameters(material, parameters) {
  for (const [key, value] of Object.entries(parameters)) {
    if (!isSafeKey(key) || TEXTURE_FIELDS.has(key) || !(key in material)) continue
    const current = material[key]
    if (current && current.isColor && typeof value === 'string') current.set(value)
    else if (typeof current === 'number' && typeof value === 'number') material[key] = value
    else if (typeof current === 'boolean' && typeof value === 'boolean') material[key] = value
  }
  material.needsUpdate = true
}

function createMaterial(record) {
  const constructor = THREE[record.type]
  if (typeof constructor !== 'function') {
    throw new PersistenceError(`Material ${record.type} is unavailable in this Three.js build`)
  }
  const material = new constructor()
  applyMaterialParameters(material, record.parameters)
  return material
}

function createMaterialSet(record) {
  const materials = (record.materials ?? [record.material]).map(createMaterial)
  return materials.length === 1 ? materials[0] : materials
}

function createObject(record) {
  let object

  if (record.type === 'mesh') {
    object = new THREE.Mesh(createGeometry(record.geometry), createMaterialSet(record))
  } else if (record.type === 'group') {
    object = new THREE.Group()
  } else {
    object = new THREE.Object3D()
  }

  object.uuid = record.id
  object.name = record.name
  object.userData = { ...record.userData, id: record.id, name: record.name, isSerializedFromCode: true }
  object.position.fromArray(record.position)
  object.rotation.set(record.rotation[0], record.rotation[1], record.rotation[2])
  if (record.quaternion) object.quaternion.fromArray(record.quaternion)
  object.scale.fromArray(record.scale)
  object.visible = record.visible
  object.castShadow = record.castShadow
  object.receiveShadow = record.receiveShadow
  object.renderOrder = record.renderOrder

  for (const child of record.children) object.add(createObject(child))
  return object
}

export function deserializeWorld(input) {
  const result = validateSnapshot(input)
  if (!result.ok) {
    throw new PersistenceError(`Invalid snapshot: ${result.errors.join('; ')}`)
  }
  return result.snapshot.objects.map(createObject)
}
