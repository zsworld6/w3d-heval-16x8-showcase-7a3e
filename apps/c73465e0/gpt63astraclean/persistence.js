import * as THREE from 'three'

export const storageKey = 'vibe-draw.world.v1'
const shapes = [
  'Box',
  'Sphere',
  'Plane',
  'Cone',
  'Cylinder',
  'Torus',
  'TorusKnot',
  'Circle',
  'Ring',
  'Capsule',
  'Icosahedron',
  'Octahedron',
  'Tetrahedron',
  'Dodecahedron',
]
const geometries = new Map(
  shapes.map((shape) => {
    const Constructor = THREE[shape + 'Geometry']
    const sample = new Constructor()
    return [sample.type, { Constructor, defaults: sample.parameters }]
  }),
)
const materials = new Map(
  ['Basic', 'Standard', 'Phong', 'Lambert', 'Normal', 'Toon', 'Physical'].map((kind) => {
    const Constructor = THREE[`Mesh${kind}Material`]
    return [new Constructor().type, Constructor]
  }),
)
const classes = { mesh: THREE.Mesh, group: THREE.Group, object: THREE.Object3D }
const fields =
  'name opacity transparent side visible wireframe wireframeLinewidth flatShading roughness metalness emissiveIntensity shininess reflectivity refractionRatio depthTest depthWrite colorWrite alphaTest fog toneMapped vertexColors blending premultipliedAlpha polygonOffset polygonOffsetUnits polygonOffsetFactor dithering transmission thickness ior clearcoat clearcoatRoughness specularIntensity sheen sheenRoughness iridescence iridescenceIOR'.split(
    ' ',
  )
const colors = ['color', 'emissive', 'specular', 'specularColor', 'sheenColor', 'attenuationColor']
const flags = ['visible', 'castShadow', 'receiveShadow', 'frustumCulled']
function check(condition, message = 'Invalid world snapshot') {
  if (!condition) throw new Error(message)
}
function record(value) {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}
function exactKeys(value, keys) {
  check(
    record(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
  )
}
function vector(value) {
  check(Array.isArray(value) && value.length === 3 && value.every(Number.isFinite))
  return value
}
function metadata(value, depth = 0) {
  check(depth < 48, 'Invalid or cyclic userData')
  if (depth && (value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value)))
    return value
  if (depth && Array.isArray(value)) return Array.from(value, (item) => metadata(item, depth + 1))
  check(record(value), 'Unsupported userData')
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      check(!['__proto__', 'constructor', 'prototype'].includes(key), 'Invalid userData key')
      return [key, metadata(item, depth + 1)]
    }),
  )
}

function readGeometry(data, budget) {
  exactKeys(data, ['type', 'parameters'])
  const schema = geometries.get(data?.type)
  check(schema, `Unsupported geometry: ${data?.type}`)
  const params = data.parameters
  exactKeys(params, Object.keys(schema.defaults))
  let cost = 1
  const args = Object.entries(schema.defaults).map(([key, fallback]) => {
    const value = params[key]
    if (typeof fallback === 'boolean') check(typeof value === 'boolean')
    else check(Number.isFinite(value) && Math.abs(value) <= 100000)
    if (/segments$/i.test(key)) {
      check(Number.isInteger(value) && value > 0 && value <= 512)
      cost *= value + 1
    }
    if (key === 'detail') {
      check(Number.isInteger(value) && value >= 0 && value <= 8)
      cost *= (value + 1) ** 2 * 60
    }
    if (['p', 'q'].includes(key)) check(Number.isInteger(value) && value !== 0)
    if (['width', 'height', 'depth', 'radius', 'tube', 'length'].includes(key)) check(value > 0)
    if (['radiusTop', 'radiusBottom', 'innerRadius'].includes(key)) check(value >= 0)
    return value
  })
  if (data.type === 'RingGeometry') check(params.outerRadius > params.innerRadius)
  if (data.type === 'CylinderGeometry') check(params.radiusTop + params.radiusBottom > 0)
  check((budget.remaining -= cost) >= 0, 'World too complex')
  const geometry = new schema.Constructor(...args)
  for (const attr of Object.values(geometry.attributes)) check(attr.array.every(Number.isFinite))
  return geometry
}

function encodeMaterial(material) {
  const Constructor = materials.get(material?.type)
  check(
    Constructor && material.constructor === Constructor,
    `Unsupported material: ${material?.type || 'array'}`,
  )
  const defaults = new Constructor()
  const parameters = {}
  for (const key of fields) if (key in defaults) parameters[key] = material[key]
  for (const key of colors) if (key in defaults) parameters[key] = material[key].toArray()
  for (const key of Object.keys(defaults)) {
    if (
      key in parameters ||
      [
        'uuid',
        'version',
        'userData',
        '_alphaTest',
        '_transmission',
        '_clearcoat',
        '_sheen',
        '_iridescence',
      ].includes(key)
    )
      continue
    const original = defaults[key]
    const current = material[key]
    check(
      original === current ||
        original?.equals?.(current) ||
        ((Array.isArray(original) || record(original)) &&
          JSON.stringify(original) === JSON.stringify(current)),
      `Unsupported material property: ${key}`,
    )
  }
  return { type: material.type, parameters, userData: metadata(material.userData) }
}
function readMaterial(data) {
  exactKeys(data, ['type', 'parameters', 'userData'])
  const Constructor = materials.get(data?.type)
  check(Constructor && record(data.parameters), 'Invalid material')
  const material = new Constructor()
  const params = data.parameters
  const allowed = [...fields, ...colors].filter((key) => key in material)
  exactKeys(params, allowed)
  for (const key of allowed) {
    const value = params[key]
    if (colors.includes(key)) material[key].fromArray(vector(value))
    else {
      check(typeof value === typeof material[key] && (typeof value !== 'number' || Number.isFinite(value)))
      if (['opacity', 'metalness', 'roughness', 'alphaTest'].includes(key)) check(value >= 0 && value <= 1)
      if (key === 'side') check([0, 1, 2].includes(value))
      if (key === 'blending') check([0, 1, 2, 3, 4, 5].includes(value))
      material[key] = value
    }
  }
  material.userData = metadata(data.userData)
  return material
}

function encodeNode(node, budget, depth = 0) {
  const type = Object.keys(classes).find((key) => node.constructor === classes[key])
  check(
    type && node.matrixAutoUpdate && !node.animations.length && node.layers.mask === 1,
    `Unsupported object: ${node.type}`,
  )
  check(depth < 64 && --budget.nodes >= 0, 'World too complex')
  const data = {
    type,
    id: node.uuid,
    name: node.name,
    userData: metadata(node.userData),
    position: node.position.toArray(),
    rotation: node.rotation.toArray().slice(0, 3),
    order: node.rotation.order,
    scale: node.scale.toArray(),
    renderOrder: node.renderOrder,
    children: node.children.map((child) => encodeNode(child, budget, depth + 1)),
  }
  for (const key of flags) data[key] = node[key]
  if (type === 'mesh') {
    const geometry = node.geometry
    data.geometry = { type: geometry.type, parameters: geometry.parameters }
    const rebuilt = readGeometry(data.geometry, budget)
    const same = (left, right) =>
      left?.length === right?.length && (!left || left.every((item, index) => item === right[index]))
    check(
      geometry.constructor === rebuilt.constructor &&
        !Object.keys(geometry.morphAttributes).length &&
        geometry.drawRange.start === 0 &&
        geometry.drawRange.count === Infinity &&
        JSON.stringify(geometry.groups) === JSON.stringify(rebuilt.groups) &&
        same(geometry.index?.array, rebuilt.index?.array) &&
        new Set([...Object.keys(geometry.attributes), ...Object.keys(rebuilt.attributes)]).size ===
          Object.keys(rebuilt.attributes).length &&
        Object.entries(rebuilt.attributes).every(([key, attr]) =>
          same(attr.array, geometry.attributes[key]?.array),
        ),
      'Unsupported modified geometry',
    )
    data.material = encodeMaterial(node.material)
  }
  return data
}

export function deserializeWorld(text) {
  const snapshot = JSON.parse(text)
  exactKeys(snapshot, ['version', 'objects'])
  check(snapshot?.version === 1 && Array.isArray(snapshot.objects))
  const ids = new Set()
  const budget = { remaining: 1000000 }
  function decode(data, depth = 0) {
    check(
      depth < 64 &&
        ids.size < 3000 &&
        record(data) &&
        typeof data.type === 'string' &&
        Object.hasOwn(classes, data.type),
    )
    check(typeof data.id === 'string' && data.id.trim() && !ids.has(data.id) && typeof data.name === 'string')
    ids.add(data.id)
    check(Array.isArray(data.children) && ['XYZ', 'XZY', 'YXZ', 'YZX', 'ZXY', 'ZYX'].includes(data.order))
    check(Number.isFinite(data.renderOrder) && flags.every((key) => typeof data[key] === 'boolean'))
    const mesh = data.type === 'mesh'
    exactKeys(data, [
      'type',
      'id',
      'name',
      'userData',
      'position',
      'rotation',
      'order',
      'scale',
      'renderOrder',
      'children',
      ...flags,
      ...(mesh ? ['geometry', 'material'] : []),
    ])
    const node = mesh
      ? new THREE.Mesh(readGeometry(data.geometry, budget), readMaterial(data.material))
      : new classes[data.type]()
    node.uuid = data.id
    node.name = data.name
    node.userData = metadata(data.userData)
    node.position.fromArray(vector(data.position))
    node.rotation.set(...vector(data.rotation), data.order)
    node.scale.fromArray(vector(data.scale))
    node.renderOrder = data.renderOrder
    for (const key of flags) node[key] = data[key]
    for (const child of data.children) node.add(decode(child, depth + 1))
    return node
  }
  return snapshot.objects.map((data) => decode(data))
}

export function serializeWorld(objects) {
  const budget = { nodes: 3000, remaining: 1000000 }
  const text = JSON.stringify({ version: 1, objects: objects.map((node) => encodeNode(node, budget)) })
  deserializeWorld(text)
  return text
}
