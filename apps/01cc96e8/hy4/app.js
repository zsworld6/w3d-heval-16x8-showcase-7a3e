import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const PROJECT_VERSION = '2.0.0'
const SUPPORTED_VERSIONS = new Set(['1.0.0', PROJECT_VERSION])
const TERRAIN_TYPES = new Set([
  'continental',
  'island_chain',
  'mountain_range',
  'valley_system',
  'plateau',
  'coastal',
  'desert',
  'volcanic',
  'glacier',
  'canyon'
])

const CONFIG_RULES = [
  { key: 'size', min: 1, max: 20 },
  { key: 'resolution', min: 2, max: 512, integer: true },
  { key: 'seed', min: -2147483648, max: 2147483647, integer: true },
  { key: 'geologicalComplexity', min: 0, max: 2 },
  { key: 'domainWarping', min: 0, max: 1 },
  { key: 'reliefAmplitude', min: 0.2, max: 4 },
  { key: 'featureScale', min: 0.1, max: 3 }
]

const DEFAULT_CONFIG = {
  size: 5,
  resolution: 129,
  seed: 123456,
  geologicalComplexity: 1,
  domainWarping: 0.5,
  reliefAmplitude: 2,
  featureScale: 1.5,
  terrainType: 'continental',
  advancedMode: true
}

const DEFAULT_BRUSH = {
  size: 10,
  strength: 0.5,
  mode: 'raise'
}

const DEFAULT_EROSION = {
  iterations: 100,
  rainStrength: 0.02,
  erosionStrength: 0.3,
  thermalRate: 0.1
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function validateConfig(raw) {
  if (!isObject(raw)) {
    throw new Error('Missing or invalid "config": expected an object.')
  }

  const config = {}

  for (const rule of CONFIG_RULES) {
    if (!hasOwn(raw, rule.key)) {
      throw new Error(`Missing config field "config.${rule.key}".`)
    }

    const value = raw[rule.key]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Invalid config field "config.${rule.key}": expected a finite number.`)
    }
    if (rule.integer && !Number.isInteger(value)) {
      throw new Error(`Invalid config field "config.${rule.key}": expected an integer.`)
    }
    if (value < rule.min || value > rule.max) {
      throw new Error(`Invalid config field "config.${rule.key}": expected ${rule.min} to ${rule.max}.`)
    }
    config[rule.key] = value
  }

  if (!hasOwn(raw, 'terrainType')) {
    throw new Error('Missing config field "config.terrainType".')
  }
  if (typeof raw.terrainType !== 'string' || !TERRAIN_TYPES.has(raw.terrainType)) {
    throw new Error('Invalid config field "config.terrainType": unknown terrain type.')
  }
  config.terrainType = raw.terrainType

  if (!hasOwn(raw, 'advancedMode')) {
    throw new Error('Missing config field "config.advancedMode".')
  }
  if (typeof raw.advancedMode !== 'boolean') {
    throw new Error('Invalid config field "config.advancedMode": expected a boolean.')
  }
  config.advancedMode = raw.advancedMode

  return config
}

function parseProjectText(text) {
  const content = text.replace(/^\uFEFF/, '')
  if (content.trim().length === 0) {
    throw new Error('The project file is empty.')
  }

  let raw
  try {
    raw = JSON.parse(content)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Malformed JSON: ${detail}`)
  }

  if (!isObject(raw)) {
    throw new Error('The project root must be a JSON object.')
  }

  if (typeof raw.version !== 'string' || !SUPPORTED_VERSIONS.has(raw.version)) {
    const found = typeof raw.version === 'string' ? raw.version : 'missing or invalid'
    throw new Error(`Unsupported project version (${found}); expected ${PROJECT_VERSION}.`)
  }

  const config = validateConfig(raw.config)

  let gridVisible = raw.gridVisible
  if (gridVisible === undefined) {
    if (typeof raw.showGrid === 'boolean') {
      gridVisible = raw.showGrid
    } else if (typeof raw.gridVisibility === 'boolean') {
      gridVisible = raw.gridVisibility
    }
  }
  if (typeof gridVisible !== 'boolean') {
    throw new Error('Missing or invalid "gridVisible": expected a boolean grid visibility flag.')
  }

  const values = raw.heightData !== undefined ? raw.heightData : raw.heights
  if (!Array.isArray(values)) {
    throw new Error('Missing or invalid "heightData": expected a numeric array.')
  }

  const expectedLength = config.resolution * config.resolution
  if (values.length !== expectedLength) {
    throw new Error(`Height-array length mismatch: got ${values.length}, expected ${expectedLength} for resolution ${config.resolution}.`)
  }

  for (let index = 0; index < values.length; index++) {
    const value = values[index]
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Non-finite or non-numeric height at index ${index}.`)
    }
  }

  return {
    version: raw.version,
    config,
    gridVisible,
    heightData: Float64Array.from(values)
  }
}

function hash2(ix, iy, seed) {
  let hash = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177)
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const tx = x - ix
  const ty = y - iy
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const top = hash2(ix, iy, seed) + (hash2(ix + 1, iy, seed) - hash2(ix, iy, seed)) * sx
  const bottom = hash2(ix, iy + 1, seed) + (hash2(ix + 1, iy + 1, seed) - hash2(ix, iy + 1, seed)) * sx
  return top + (bottom - top) * sy
}

function fbm(x, y, seed, octaves, persistence = 0.52) {
  let frequency = 1
  let amplitude = 1
  let total = 0
  let normalization = 0

  for (let octave = 0; octave < octaves; octave++) {
    total += valueNoise(x * frequency, y * frequency, seed + octave * 1013) * amplitude
    normalization += amplitude
    amplitude *= persistence
    frequency *= 2
  }

  return total / normalization
}

function ridgedNoise(x, y, seed, octaves) {
  let frequency = 1
  let amplitude = 1
  let total = 0
  let normalization = 0

  for (let octave = 0; octave < octaves; octave++) {
    const noise = valueNoise(x * frequency, y * frequency, seed + octave * 811)
    total += (1 - Math.abs(noise * 2 - 1)) * amplitude
    normalization += amplitude
    amplitude *= 0.55
    frequency *= 2
  }

  return total / normalization
}

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function generateHeightfield(config) {
  const resolution = config.resolution
  const heights = new Float64Array(resolution * resolution)
  const seed = Math.trunc(config.seed)
  const octaves = Math.round(3 + config.geologicalComplexity * 3)
  const ridgeOctaves = Math.max(3, octaves - 1)
  const scale = 2.4 * config.featureScale
  const amplitude = 125 * config.reliefAmplitude * (0.75 + config.size / 10)

  for (let row = 0; row < resolution; row++) {
    const y = row / (resolution - 1)
    for (let column = 0; column < resolution; column++) {
      const x = column / (resolution - 1)
      const warpX = fbm(x * 1.8 + 11.3, y * 1.8 + 4.2, seed + 17, 3) - 0.5
      const warpY = fbm(x * 1.8 + 31.7, y * 1.8 + 22.1, seed + 31, 3) - 0.5
      const nx = (x - 0.5) * scale + warpX * config.domainWarping * 1.25
      const ny = (y - 0.5) * scale + warpY * config.domainWarping * 1.25

      const broad = fbm(nx, ny, seed, octaves)
      const ridge = ridgedNoise(nx * 1.35 + 3.1, ny * 1.35 - 2.4, seed + 401, ridgeOctaves)
      const detail = fbm(nx * 5.2, ny * 5.2, seed + 907, 3, 0.55) - 0.5
      let shape = broad * 0.56 + ridge * 0.44

      const dx = x - 0.5
      const dy = y - 0.5
      const radial = Math.sqrt(dx * dx + dy * dy) * 2

      if (config.terrainType === 'mountain_range') {
        shape = 0.22 + ridge * 0.82 + broad * 0.12
      } else if (config.terrainType === 'island_chain' || config.terrainType === 'coastal') {
        shape = shape * (1.08 - Math.min(1, radial) * 0.55) + 0.08
      } else if (config.terrainType === 'valley_system' || config.terrainType === 'canyon') {
        const channel = 1 - Math.abs(dy * 2.4 + Math.sin(dx * 7) * 0.15)
        shape = shape * 0.6 + Math.pow(Math.max(0, channel), 2) * 0.4
      } else if (config.terrainType === 'plateau' || config.terrainType === 'desert') {
        shape = 0.42 + Math.max(0, shape - 0.48) * 1.7 + detail * 0.12
      } else if (config.terrainType === 'volcanic') {
        shape = shape * 0.65 + Math.pow(Math.max(0, 1 - radial * 1.5), 2) * 0.4
      } else if (config.terrainType === 'glacier') {
        shape = 0.34 + ridge * 0.52 + broad * 0.18
      }

      const height = (shape - 0.5) * amplitude + detail * amplitude * 0.09 * config.geologicalComplexity
      heights[row * resolution + column] = height
    }
  }

  return heights
}

class TerrainEditor {
  constructor(canvas) {
    this.canvas = canvas
    this.viewport = document.getElementById('viewport')
    this.previewCanvas = document.getElementById('noise-preview')
    this.config = { ...DEFAULT_CONFIG }
    this.heightData = new Float64Array(0)
    this.gridVisible = true
    this.mode = 'orbit'
    this.brushSettings = { ...DEFAULT_BRUSH }
    this.erosionConfig = { ...DEFAULT_EROSION }
    this.pendingGeneration = null
    this.isPainting = false
    this.flattenTarget = 0
    this.heightRange = { min: 0, max: 0 }
    this.pointer = new THREE.Vector2()
    this.raycaster = new THREE.Raycaster()

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x9fc4dc)
    this.scene.fog = new THREE.Fog(0x9fc4dc, 4200, 11000)

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.5, 20000)
    this.camera.position.set(0, 1900, 2450)
    this.camera.lookAt(0, 0, 0)

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x9fc4dc, 1)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

    this.controls = new OrbitControls(this.camera, this.canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07
    this.controls.minDistance = 120
    this.controls.maxDistance = 9000
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04
    this.controls.target.set(0, 0, 0)
    this.controls.update()

    this.setupLights()
    this.setupGrid()
    this.setupTerrainMesh()
    this.setupBrushPreview()
    this.generateTerrain()
    this.resize()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.viewport)
    this.animate()
  }

  setupLights() {
    this.scene.add(new THREE.AmbientLight(0xb7c9d8, 0.6))
    this.scene.add(new THREE.HemisphereLight(0xffefcf, 0x263441, 1.0))

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.65)
    sun.position.set(-1200, 2200, 900)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -3200
    sun.shadow.camera.right = 3200
    sun.shadow.camera.top = 3200
    sun.shadow.camera.bottom = -3200
    sun.shadow.camera.near = 100
    sun.shadow.camera.far = 7000
    this.scene.add(sun)

    const fill = new THREE.DirectionalLight(0xb6d2ff, 0.35)
    fill.position.set(900, 600, -900)
    this.scene.add(fill)
  }

  setupGrid() {
    this.gridHelper = new THREE.GridHelper(5000, 50, 0x8fa8b7, 0x48606f)
    this.gridHelper.material.transparent = true
    this.gridHelper.material.opacity = 0.5
    this.gridHelper.material.depthWrite = false
    this.gridHelper.userData.role = 'grid'
    this.scene.add(this.gridHelper)
  }

  setupTerrainMesh() {
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      side: THREE.DoubleSide
    })
    this.terrain = new THREE.Mesh(new THREE.BufferGeometry(), this.terrainMaterial)
    this.terrain.rotation.x = -Math.PI / 2
    this.terrain.receiveShadow = true
    this.terrain.userData.role = 'terrain'
    this.scene.add(this.terrain)
  }

  setupBrushPreview() {
    const geometry = new THREE.RingGeometry(0.86, 1, 64)
    const material = new THREE.MeshBasicMaterial({
      color: 0xff8533,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      side: THREE.DoubleSide
    })
    this.brushPreview = new THREE.Mesh(geometry, material)
    this.brushPreview.rotation.x = -Math.PI / 2
    this.brushPreview.renderOrder = 20
    this.brushPreview.visible = false
    this.brushPreview.userData.role = 'brush-preview'
    this.scene.add(this.brushPreview)
  }

  createGeometry(config, heights) {
    const worldSize = config.size * 1000
    const resolution = config.resolution
    const geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1)
    const position = geometry.getAttribute('position')
    const colors = new Float32Array(heights.length * 3)

    let min = Infinity
    let max = -Infinity
    let total = 0
    for (let index = 0; index < heights.length; index++) {
      min = Math.min(min, heights[index])
      max = Math.max(max, heights[index])
      total += heights[index]
    }

    const range = max - min || 1
    const water = new THREE.Color(0x355e66)
    const grass = new THREE.Color(0x557d43)
    const soil = new THREE.Color(0x897452)
    const rock = new THREE.Color(0x8c8d87)
    const snow = new THREE.Color(0xe7eef1)
    const color = new THREE.Color()

    for (let index = 0; index < heights.length; index++) {
      position.setZ(index, heights[index])
      const normalized = (heights[index] - min) / range

      if (normalized < 0.22) {
        color.lerpColors(water, grass, normalized / 0.22)
      } else if (normalized < 0.48) {
        color.lerpColors(grass, soil, (normalized - 0.22) / 0.26)
      } else if (normalized < 0.78) {
        color.lerpColors(soil, rock, (normalized - 0.48) / 0.3)
      } else {
        color.lerpColors(rock, snow, (normalized - 0.78) / 0.22)
      }

      colors[index * 3] = color.r
      colors[index * 3 + 1] = color.g
      colors[index * 3 + 2] = color.b
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    position.needsUpdate = true
    geometry.computeVertexNormals()
    geometry.getAttribute('normal').needsUpdate = true
    geometry.computeBoundingSphere()

    return { geometry, min, max, average: total / heights.length }
  }

  cancelPendingGeneration() {
    if (this.pendingGeneration !== null) {
      window.clearTimeout(this.pendingGeneration)
      this.pendingGeneration = null
    }
  }

  commitTerrain(config, heights, gridVisible, built) {
    this.cancelPendingGeneration()
    this.config = { ...config }
    this.heightData = heights
    this.gridVisible = gridVisible
    this.heightRange = { min: built.min, max: built.max }

    const previousGeometry = this.terrain.geometry
    this.terrain.geometry = built.geometry
    if (previousGeometry) previousGeometry.dispose()

    this.terrain.position.y = -built.average * 0.5
    this.gridHelper.scale.setScalar(this.config.size / 5)
    this.gridHelper.position.y = built.min + this.terrain.position.y - 8
    this.gridHelper.visible = gridVisible
    this.updateNoisePreview()
  }

  refreshFromHeightfield() {
    const built = this.createGeometry(this.config, this.heightData)
    this.commitTerrain(this.config, this.heightData, this.gridVisible, built)
  }

  generateTerrain() {
    const heights = generateHeightfield(this.config)
    const built = this.createGeometry(this.config, heights)
    this.commitTerrain(this.config, heights, this.gridVisible, built)
  }

  updateConfig(partial) {
    this.config = { ...this.config, ...partial }
    this.cancelPendingGeneration()
    this.pendingGeneration = window.setTimeout(() => {
      this.pendingGeneration = null
      this.generateTerrain()
    }, 140)
  }

  randomizeSeed() {
    this.config.seed = Math.floor(Math.random() * 1000000)
    this.generateTerrain()
  }

  applyProject(project) {
    const built = this.createGeometry(project.config, project.heightData)
    this.commitTerrain(project.config, project.heightData.slice(), project.gridVisible, built)
    this.isPainting = false
    this.brushPreview.visible = false
  }

  setGridVisible(visible) {
    this.gridVisible = visible
    this.gridHelper.visible = visible
  }

  isGridVisible() {
    return this.gridVisible
  }

  setMode(mode) {
    if (mode !== 'orbit' && mode !== 'brush') return
    this.mode = mode
    this.controls.enabled = mode === 'orbit'
    this.isPainting = false
    this.canvas.style.cursor = mode === 'orbit' ? 'grab' : 'crosshair'
    if (mode === 'orbit') this.brushPreview.visible = false
  }

  getMode() {
    return this.mode
  }

  getConfig() {
    return { ...this.config }
  }

  getHeightData() {
    return Array.from(this.heightData)
  }

  getCamera() {
    return this.camera
  }

  getControls() {
    return this.controls
  }

  getScene() {
    return this.scene
  }

  getTerrainMesh() {
    return this.terrain
  }

  getTerrainMeshCount() {
    return this.scene.children.filter((child) => child.userData.role === 'terrain').length
  }

  getBrushSettings() {
    return { ...this.brushSettings }
  }

  setBrushSettings(settings) {
    this.brushSettings = { ...this.brushSettings, ...settings }
    this.brushPreview.material.color.setHex(this.brushSettings.mode === 'mountain' ? 0x9b5b31 : 0xff8533)
  }

  applyMountainPreset(name) {
    const preset = name === 'desert'
      ? { size: 200, strength: 0.6 }
      : { size: 250, strength: 0.8 }
    this.setBrushSettings({ mode: 'mountain', ...preset })
  }

  pointerToGrid(event) {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null

    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )
    this.terrain.updateWorldMatrix(true, false)
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const hit = this.raycaster.intersectObject(this.terrain, false)[0]
    if (!hit) return null

    const local = this.terrain.worldToLocal(hit.point.clone())
    const worldSize = this.config.size * 1000
    const resolution = this.config.resolution
    const gridX = Math.round((local.x / worldSize + 0.5) * (resolution - 1))
    const gridY = Math.round((0.5 - local.y / worldSize) * (resolution - 1))
    if (gridX < 0 || gridY < 0 || gridX >= resolution || gridY >= resolution) return null

    return { gridX, gridY, point: hit.point }
  }

  moveBrushPreview(event) {
    if (this.mode !== 'brush') {
      this.brushPreview.visible = false
      return
    }

    const hit = this.pointerToGrid(event)
    if (!hit) {
      this.brushPreview.visible = false
      return
    }

    this.brushPreview.position.set(hit.point.x, hit.point.y + 3, hit.point.z)
    this.brushPreview.scale.setScalar(Math.max(2, this.brushSettings.size))
    this.brushPreview.visible = true
  }

  hideBrushPreview() {
    this.brushPreview.visible = false
  }

  beginStroke(event) {
    this.isPainting = true
    this.flattenTarget = 0
    this.paintAt(event, true)
  }

  handlePointerMove(event) {
    this.moveBrushPreview(event)
    if (this.isPainting && this.mode === 'brush') this.paintAt(event, false)
  }

  endStroke() {
    this.isPainting = false
  }

  paintAt(event, isStart) {
    const hit = this.pointerToGrid(event)
    if (!hit) return

    const resolution = this.config.resolution
    const cellSize = (this.config.size * 1000) / (resolution - 1)
    const radius = Math.max(1, Math.round(this.brushSettings.size / cellSize))
    const centerX = hit.gridX
    const centerY = hit.gridY

    if (isStart && this.brushSettings.mode === 'flatten') {
      this.flattenTarget = this.heightData[centerY * resolution + centerX]
    }

    for (let row = centerY - radius; row <= centerY + radius; row++) {
      if (row < 0 || row >= resolution) continue
      for (let column = centerX - radius; column <= centerX + radius; column++) {
        if (column < 0 || column >= resolution) continue

        const distance = Math.hypot(column - centerX, row - centerY) / radius
        if (distance > 1) continue

        const falloff = (1 - distance * distance) ** 2
        const index = row * resolution + column
        const strength = this.brushSettings.strength

        if (this.brushSettings.mode === 'raise') {
          this.heightData[index] += strength * 11 * falloff
        } else if (this.brushSettings.mode === 'lower') {
          this.heightData[index] -= strength * 11 * falloff
        } else if (this.brushSettings.mode === 'flatten') {
          this.heightData[index] += (this.flattenTarget - this.heightData[index]) * falloff * 0.55
        } else if (this.brushSettings.mode === 'mountain') {
          const ridge = 0.68 + valueNoise(column * 0.14, row * 0.14, this.config.seed + 77) * 0.32
          this.heightData[index] += strength * 19 * falloff * ridge
        } else if (this.brushSettings.mode === 'smooth') {
          const samples = []
          for (const [offsetX, offsetY] of [[-1, 0], [1, 0], [0, -1], [0, 1], [0, 0]]) {
            const neighborX = Math.min(resolution - 1, Math.max(0, column + offsetX))
            const neighborY = Math.min(resolution - 1, Math.max(0, row + offsetY))
            samples.push(this.heightData[neighborY * resolution + neighborX])
          }
          const average = samples.reduce((sum, value) => sum + value, 0) / samples.length
          this.heightData[index] += (average - this.heightData[index]) * falloff * 0.6
        }
      }
    }

    this.refreshFromHeightfield()
    this.moveBrushPreview(event)
  }

  sampleHeight(x, y) {
    const resolution = this.config.resolution
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const clamp = (value) => Math.min(resolution - 1, Math.max(0, value))
    const top = this.heightData[clamp(y0) * resolution + clamp(x0)] * (1 - fx)
      + this.heightData[clamp(y0) * resolution + clamp(x0 + 1)] * fx
    const bottom = this.heightData[clamp(y0 + 1) * resolution + clamp(x0)] * (1 - fx)
      + this.heightData[clamp(y0 + 1) * resolution + clamp(x0 + 1)] * fx
    return top * (1 - fy) + bottom * fy
  }

  addHeight(x, y, amount) {
    const resolution = this.config.resolution
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const clamp = (value) => Math.min(resolution - 1, Math.max(0, value))
    const weights = [
      [x0, y0, (1 - fx) * (1 - fy)],
      [x0 + 1, y0, fx * (1 - fy)],
      [x0, y0 + 1, (1 - fx) * fy],
      [x0 + 1, y0 + 1, fx * fy]
    ]
    for (const [column, row, weight] of weights) {
      this.heightData[clamp(row) * resolution + clamp(column)] += amount * weight
    }
  }

  applyErosion(partial = {}) {
    this.erosionConfig = { ...this.erosionConfig, ...partial }
    const resolution = this.config.resolution
    const iterations = Math.min(500, Math.max(1, Math.round(this.erosionConfig.iterations)))
    const droplets = Math.round(iterations * (4 + this.erosionConfig.rainStrength * 100))
    const random = mulberry32(Math.trunc(this.config.seed) ^ 0x9e3779b9)
    const strength = this.erosionConfig.erosionStrength

    for (let drop = 0; drop < droplets; drop++) {
      let x = 1 + random() * (resolution - 3)
      let y = 1 + random() * (resolution - 3)
      let directionX = 0
      let directionY = 0
      let speed = 1
      let water = 1
      let sediment = 0

      for (let step = 0; step < 30; step++) {
        const height = this.sampleHeight(x, y)
        const gradientX = this.sampleHeight(x + 1, y) - this.sampleHeight(x - 1, y)
        const gradientY = this.sampleHeight(x, y + 1) - this.sampleHeight(x, y - 1)
        directionX = directionX * 0.55 - gradientX * 0.12
        directionY = directionY * 0.55 - gradientY * 0.12
        const length = Math.hypot(directionX, directionY)
        if (length < 0.0001) break
        directionX /= length
        directionY /= length

        const nextX = x + directionX
        const nextY = y + directionY
        if (nextX < 1 || nextY < 1 || nextX >= resolution - 2 || nextY >= resolution - 2) break

        const nextHeight = this.sampleHeight(nextX, nextY)
        const delta = nextHeight - height
        const capacity = Math.max(-delta, 0.02) * speed * water * 4 * strength

        if (sediment > capacity || delta > 0) {
          const deposit = delta > 0 ? Math.min(delta, sediment) : (sediment - capacity) * 0.35
          this.addHeight(x, y, deposit)
          sediment -= deposit
        } else {
          const erode = Math.min((capacity - sediment) * 0.35, -delta) * 7 * strength
          if (erode > 0) {
            this.addHeight(x, y, -erode)
            sediment += erode
          }
        }

        speed = Math.sqrt(Math.max(0.05, speed * speed + delta * 2))
        water *= 0.985
        x = nextX
        y = nextY
      }
    }

    const source = this.heightData.slice()
    const thermalRate = this.erosionConfig.thermalRate
    const threshold = 3 - thermalRate * 4
    for (let row = 1; row < resolution - 1; row++) {
      for (let column = 1; column < resolution - 1; column++) {
        const index = row * resolution + column
        const average = (
          source[index - 1] + source[index + 1] +
          source[index - resolution] + source[index + resolution]
        ) / 4
        const difference = source[index] - average
        if (difference > threshold) {
          this.heightData[index] -= (difference - threshold) * thermalRate * 0.16
        }
      }
    }

    this.refreshFromHeightfield()
  }

  createRiver() {
    const resolution = this.config.resolution
    let min = Infinity
    let max = -Infinity
    for (let index = 0; index < this.heightData.length; index++) {
      min = Math.min(min, this.heightData[index])
      max = Math.max(max, this.heightData[index])
    }
    const channelHeight = min + (max - min) * 0.18

    for (let row = 0; row < resolution; row++) {
      const v = (row / (resolution - 1) - 0.5) * 2
      for (let column = 0; column < resolution; column++) {
        const u = (column / (resolution - 1) - 0.5) * 2
        const center = 0.46 * u + Math.sin(u * 3.4) * 0.16
        const distance = Math.abs(v - center)
        const halfWidth = 0.11
        if (distance < halfWidth) {
          const falloff = (1 - distance / halfWidth) ** 2
          const index = row * resolution + column
          this.heightData[index] += (channelHeight - this.heightData[index]) * falloff * 0.82
        }
      }
    }

    this.refreshFromHeightfield()
  }

  getErosionConfig() {
    return { ...this.erosionConfig }
  }

  updateNoisePreview() {
    if (!this.previewCanvas || this.heightData.length === 0) return
    const context = this.previewCanvas.getContext('2d')
    if (!context) return

    const width = this.previewCanvas.width
    const height = this.previewCanvas.height
    const image = context.createImageData(width, height)
    const range = this.heightRange.max - this.heightRange.min || 1

    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const sourceX = Math.min(this.config.resolution - 1, Math.floor(column * this.config.resolution / width))
        const sourceY = Math.min(this.config.resolution - 1, Math.floor(row * this.config.resolution / height))
        const value = (this.heightData[sourceY * this.config.resolution + sourceX] - this.heightRange.min) / range
        const shade = Math.round(Math.max(0, Math.min(1, value)) * 255)
        const index = (row * width + column) * 4
        image.data[index] = shade
        image.data[index + 1] = shade
        image.data[index + 2] = shade
        image.data[index + 3] = 255
      }
    }

    context.putImageData(image, 0, 0)
  }

  exportHeightmap() {
    const resolution = this.config.resolution
    const canvas = document.createElement('canvas')
    canvas.width = resolution
    canvas.height = resolution
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context is unavailable.')

    const image = context.createImageData(resolution, resolution)
    const range = this.heightRange.max - this.heightRange.min || 1
    for (let index = 0; index < this.heightData.length; index++) {
      const normalized = (this.heightData[index] - this.heightRange.min) / range
      const shade = Math.round(Math.max(0, Math.min(1, normalized)) * 255)
      const pixel = index * 4
      image.data[pixel] = shade
      image.data[pixel + 1] = shade
      image.data[pixel + 2] = shade
      image.data[pixel + 3] = 255
    }

    context.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png')
  }

  exportProject() {
    return JSON.stringify({
      version: PROJECT_VERSION,
      config: this.getConfig(),
      seed: this.config.seed,
      gridVisible: this.gridVisible,
      heightData: this.getHeightData(),
      timestamp: Date.now()
    }, null, 2)
  }

  resize() {
    const width = Math.max(1, this.viewport.clientWidth)
    const height = Math.max(1, this.viewport.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  animate = () => {
    requestAnimationFrame(this.animate)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }
}

class UIController {
  constructor(editor) {
    this.editor = editor
    this.canvas = document.getElementById('canvas')
    this.fileInput = document.getElementById('importProjectFile')
    this.importChain = Promise.resolve()
    this.generationSliders = [
      { id: 'terrainSize', key: 'size', format: (value) => `${value} km` },
      { id: 'geologicalComplexity', key: 'geologicalComplexity', format: (value) => value.toFixed(1) },
      { id: 'domainWarping', key: 'domainWarping', format: (value) => value.toFixed(2) },
      { id: 'reliefAmplitude', key: 'reliefAmplitude', format: (value) => `${value.toFixed(1)}x` },
      { id: 'featureScale', key: 'featureScale', format: (value) => `${value.toFixed(1)}x` }
    ]
    this.bindEvents()
    this.syncControls()
    this.syncBrushControls()
    this.syncErosionControls()
    this.syncModeButton()
  }

  byId(id) {
    return document.getElementById(id)
  }

  setDisplay(id, value) {
    const element = this.byId(id)
    if (element) element.textContent = value
  }

  setStatus(text, isError = false) {
    const status = this.byId('status')
    status.textContent = text
    status.classList.toggle('error', isError)
  }

  setProjectStatus(text, kind = '') {
    const status = this.byId('project-status')
    status.textContent = text
    status.classList.toggle('success', kind === 'success')
    status.classList.toggle('error', kind === 'error')
  }

  bindEvents() {
    for (const item of this.generationSliders) {
      const slider = this.byId(item.id)
      slider.addEventListener('input', () => {
        const value = parseFloat(slider.value)
        if (!Number.isFinite(value)) return
        this.editor.updateConfig({ [item.key]: value })
        this.setDisplay(`${item.id}Value`, item.format(value))
      })
    }

    const seedInput = this.byId('seed')
    const commitSeed = () => {
      const value = parseInt(seedInput.value, 10)
      if (!Number.isFinite(value) || !Number.isInteger(value)) return
      this.editor.updateConfig({ seed: value })
      this.setDisplay('seedValue', String(value))
    }
    seedInput.addEventListener('input', commitSeed)
    seedInput.addEventListener('change', commitSeed)

    this.byId('randomizeSeed').addEventListener('click', () => {
      this.editor.randomizeSeed()
      this.syncControls()
    })

    this.byId('gridToggle').addEventListener('change', (event) => {
      this.editor.setGridVisible(event.target.checked)
    })

    for (const button of document.querySelectorAll('.brush-mode')) {
      button.addEventListener('click', () => {
        this.editor.setBrushSettings({ mode: button.dataset.mode })
        this.syncBrushControls()
      })
    }

    const brushSize = this.byId('brushSize')
    brushSize.addEventListener('input', () => {
      const value = parseFloat(brushSize.value)
      this.editor.setBrushSettings({ size: value })
      this.setDisplay('brushSizeValue', `${value}m`)
    })

    const brushStrength = this.byId('brushStrength')
    brushStrength.addEventListener('input', () => {
      const value = parseFloat(brushStrength.value)
      this.editor.setBrushSettings({ strength: value })
      this.setDisplay('brushStrengthValue', String(value))
    })

    this.byId('alaskanPreset').addEventListener('click', () => {
      this.editor.applyMountainPreset('alaskan')
      this.syncBrushControls()
    })

    this.byId('desertMountainPreset').addEventListener('click', () => {
      this.editor.applyMountainPreset('desert')
      this.syncBrushControls()
    })

    const erosionSliders = [
      { id: 'erosionIterations', parse: parseInt, format: (value) => String(value) },
      { id: 'rainStrength', parse: parseFloat, format: (value) => value.toFixed(3) },
      { id: 'erosionStrength', parse: parseFloat, format: (value) => value.toFixed(2) },
      { id: 'thermalRate', parse: parseFloat, format: (value) => value.toFixed(2) }
    ]
    for (const item of erosionSliders) {
      const slider = this.byId(item.id)
      slider.addEventListener('input', () => {
        const value = item.parse(slider.value)
        this.setDisplay(`${item.id}Value`, item.format(value))
      })
    }

    this.byId('gentleErosion').addEventListener('click', () => {
      this.editor.applyErosion({ iterations: 50, rainStrength: 0.01, erosionStrength: 0.1, thermalRate: 0.05 })
      this.syncErosionControls()
      this.setStatus('Gentle rain erosion applied to the live heightfield.')
    })

    this.byId('createRiver').addEventListener('click', () => {
      this.editor.createRiver()
      this.setStatus('River channel carved into the live heightfield.')
    })

    this.byId('applyCustomErosion').addEventListener('click', () => {
      this.editor.applyErosion({
        iterations: parseInt(this.byId('erosionIterations').value, 10),
        rainStrength: parseFloat(this.byId('rainStrength').value),
        erosionStrength: parseFloat(this.byId('erosionStrength').value),
        thermalRate: parseFloat(this.byId('thermalRate').value)
      })
      this.setStatus('Custom hydraulic and thermal erosion applied.')
    })

    this.byId('exportHeightmap').addEventListener('click', () => {
      try {
        this.download('heightmap.png', this.editor.exportHeightmap())
        this.setProjectStatus('Heightmap exported from the current heightfield.', 'success')
      } catch (error) {
        this.setProjectStatus(`Heightmap export failed: ${this.errorText(error)}`, 'error')
      }
    })

    this.byId('exportProject').addEventListener('click', () => {
      try {
        const json = this.editor.exportProject()
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
        this.download('terrain-project.json', url)
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        this.setProjectStatus(`Project exported with ${this.editor.getHeightData().length} numeric heights.`, 'success')
      } catch (error) {
        this.setProjectStatus(`Project export failed: ${this.errorText(error)}`, 'error')
      }
    })

    this.byId('importProject').addEventListener('click', () => this.fileInput.click())

    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files && this.fileInput.files[0]
      if (!file) return
      this.importChain = this.importChain
        .then(() => this.importFile(file))
        .catch((error) => this.reportImportError(error))
    })

    this.byId('modeToggle').addEventListener('click', () => this.toggleMode())
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault()
        this.toggleMode()
      }
    })

    this.canvas.addEventListener('pointerdown', (event) => {
      if (this.editor.getMode() !== 'brush' || event.button !== 0) return
      event.preventDefault()
      this.canvas.setPointerCapture(event.pointerId)
      this.editor.beginStroke(event)
    })

    this.canvas.addEventListener('pointermove', (event) => this.editor.handlePointerMove(event))
    this.canvas.addEventListener('pointerup', () => this.editor.endStroke())
    this.canvas.addEventListener('pointercancel', () => this.editor.endStroke())
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.editor.isPainting) this.editor.hideBrushPreview()
    })

    window.addEventListener('resize', () => this.editor.resize())
  }

  toggleMode() {
    const next = this.editor.getMode() === 'orbit' ? 'brush' : 'orbit'
    this.editor.setMode(next)
    this.syncModeButton()
    this.setStatus(next === 'orbit'
      ? 'Orbit Mode: Drag to rotate, wheel to zoom | Brush Mode: Click and drag to sculpt'
      : 'Brush Mode: Drag on the terrain to sculpt | Tab returns to orbit')
  }

  syncModeButton() {
    const mode = this.editor.getMode()
    const button = this.byId('modeToggle')
    button.textContent = `Mode: ${mode.charAt(0).toUpperCase()}${mode.slice(1)}`
    button.classList.toggle('brush', mode === 'brush')
  }

  syncControls() {
    const config = this.editor.getConfig()
    for (const item of this.generationSliders) {
      const slider = this.byId(item.id)
      slider.value = String(config[item.key])
      this.setDisplay(`${item.id}Value`, item.format(config[item.key]))
    }
    this.byId('seed').value = String(config.seed)
    this.setDisplay('seedValue', String(config.seed))
    this.byId('gridToggle').checked = this.editor.isGridVisible()
    this.syncErosionControls()
  }

  syncBrushControls() {
    const settings = this.editor.getBrushSettings()
    for (const button of document.querySelectorAll('.brush-mode')) {
      button.classList.toggle('active', button.dataset.mode === settings.mode)
    }
    this.byId('brushSize').value = String(settings.size)
    this.setDisplay('brushSizeValue', `${settings.size}m`)
    this.byId('brushStrength').value = String(settings.strength)
    this.setDisplay('brushStrengthValue', String(settings.strength))
  }

  syncErosionControls() {
    const config = this.editor.getErosionConfig()
    this.byId('erosionIterations').value = String(config.iterations)
    this.setDisplay('erosionIterationsValue', String(config.iterations))
    this.byId('rainStrength').value = String(config.rainStrength)
    this.setDisplay('rainStrengthValue', config.rainStrength.toFixed(3))
    this.byId('erosionStrength').value = String(config.erosionStrength)
    this.setDisplay('erosionStrengthValue', config.erosionStrength.toFixed(2))
    this.byId('thermalRate').value = String(config.thermalRate)
    this.setDisplay('thermalRateValue', config.thermalRate.toFixed(2))
  }

  async importFile(file) {
    try {
      const text = await file.text()
      const project = parseProjectText(text)
      this.editor.applyProject(project)
      this.syncControls()
      this.setProjectStatus(`Imported ${project.config.resolution}×${project.config.resolution} heights; grid ${project.gridVisible ? 'on' : 'off'}.`, 'success')
      this.setStatus(`Project imported: ${project.heightData.length} heights applied to the live terrain.`)
    } catch (error) {
      this.reportImportError(error)
    } finally {
      this.fileInput.value = ''
    }
  }

  errorText(error) {
    return error instanceof Error ? error.message : String(error)
  }

  reportImportError(error) {
    const message = `Import failed: ${this.errorText(error)}`
    this.setProjectStatus(message, 'error')
    this.setStatus(message, true)
  }

  download(filename, url) {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  }
}

const canvas = document.getElementById('canvas')
const editor = new TerrainEditor(canvas)
const ui = new UIController(editor)

window.weltbuilder = editor
window.terrainBuilder = editor
window.weltbuilderUI = ui
