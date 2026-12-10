import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { parseProject, serializeProject, ProjectValidationError } from './js/project.js'
import { generateHeightData, erodeHeightData, carveRiver } from './js/terrain-data.js'

const byId = (id) => document.getElementById(id)
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))

const elements = {
  canvas: byId('canvas'),
  viewport: byId('viewport'),
  minimap: byId('minimap'),
  gridToggle: byId('gridToggle'),
  importFile: byId('importFile'),
  busyIndicator: byId('busyIndicator'),
  projectStatus: byId('projectStatus')
}

const state = {
  config: {
    size: 5,
    resolution: 129,
    seed: 482917,
    geologicalComplexity: 1.1,
    domainWarping: 0.45,
    reliefAmplitude: 1.6,
    featureScale: 1.2,
    terrainType: 'continental',
    advancedMode: true
  },
  heightData: new Float64Array(0),
  gridVisible: true,
  mode: 'orbit',
  brush: { size: 180, strength: 0.5, mode: 'raise' }
}

const terrainNames = {
  continental: 'Continental study',
  mountain_range: 'Mountain range study',
  island_chain: 'Archipelago study',
  valley_system: 'River valley study'
}

let scene
let camera
let renderer
let controls
let terrainMesh
let waterMesh
let gridHelper
let brushRing
let worldSize = 0
let pointerIsDown = false
let flattenHeight = 0
let activePointerId = null
let toastTimer
let elevationMinimum = 0
let elevationMaximum = 1

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const palette = [
  { stop: 0, color: new THREE.Color('#334f59') },
  { stop: 0.17, color: new THREE.Color('#54706b') },
  { stop: 0.27, color: new THREE.Color('#a29d73') },
  { stop: 0.36, color: new THREE.Color('#61734f') },
  { stop: 0.57, color: new THREE.Color('#6e7757') },
  { stop: 0.75, color: new THREE.Color('#88877a') },
  { stop: 0.9, color: new THREE.Color('#b7b9aa') },
  { stop: 1, color: new THREE.Color('#e1e2d7') }
]

function samplePalette(amount, target = new THREE.Color()) {
  const value = clamp(amount, 0, 1)
  for (let index = 1; index < palette.length; index += 1) {
    if (value <= palette[index].stop) {
      const left = palette[index - 1]
      const right = palette[index]
      const mix = (value - left.stop) / (right.stop - left.stop)
      return target.copy(left.color).lerp(right.color, mix)
    }
  }
  return target.copy(palette[palette.length - 1].color)
}

function initializeScene() {
  renderer = new THREE.WebGLRenderer({
    canvas: elements.canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  scene = new THREE.Scene()
  scene.background = new THREE.Color('#b8c5bf')
  camera = new THREE.PerspectiveCamera(38, 1, 1, 50000)
  controls = new OrbitControls(camera, elements.canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.075
  controls.rotateSpeed = 0.65
  controls.zoomSpeed = 0.8
  controls.panSpeed = 0.65
  controls.maxPolarAngle = Math.PI * 0.475
  controls.minDistance = 1
  controls.maxDistance = 50000

  const hemisphere = new THREE.HemisphereLight(0xe9f1e9, 0x3d4b43, 2.15)
  scene.add(hemisphere)

  const sun = new THREE.DirectionalLight(0xfff3d9, 3.1)
  sun.name = 'sun'
  sun.castShadow = true
  sun.shadow.mapSize.set(window.innerWidth < 700 ? 1024 : 2048, window.innerWidth < 700 ? 1024 : 2048)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 1.5
  scene.add(sun)
  scene.add(sun.target)

  const fill = new THREE.DirectionalLight(0xc3d6d2, 0.65)
  fill.position.set(1, 0.6, -1)
  scene.add(fill)

  brushRing = new THREE.Mesh(
    new THREE.RingGeometry(0.91, 1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xe4f7a4, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })
  )
  brushRing.visible = false
  brushRing.renderOrder = 8
  scene.add(brushRing)

  updateWorldObjects()
  generateFromControls(false)
  resetCamera()
  resizeRenderer()

  const resizeObserver = new ResizeObserver(resizeRenderer)
  resizeObserver.observe(elements.viewport)
  renderer.setAnimationLoop(() => {
    controls.update()
    renderer.render(scene, camera)
  })
}

function updateWorldObjects() {
  const nextWorldSize = state.config.size * 1000
  if (nextWorldSize === worldSize && waterMesh && gridHelper) return
  worldSize = nextWorldSize

  scene.fog = new THREE.Fog('#b8c5bf', worldSize * 1.25, worldSize * 3.4)
  camera.far = worldSize * 10
  camera.updateProjectionMatrix()

  const sun = scene.getObjectByName('sun')
  sun.position.set(-worldSize * 0.55, worldSize * 0.9, worldSize * 0.38)
  sun.target.position.set(0, 0, 0)
  sun.shadow.camera.left = -worldSize * 0.8
  sun.shadow.camera.right = worldSize * 0.8
  sun.shadow.camera.top = worldSize * 0.8
  sun.shadow.camera.bottom = -worldSize * 0.8
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = worldSize * 2.5
  sun.shadow.camera.updateProjectionMatrix()

  if (waterMesh) {
    scene.remove(waterMesh)
    waterMesh.geometry.dispose()
    waterMesh.material.dispose()
  }
  waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldSize * 1.55, worldSize * 1.55).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x527b80, roughness: 0.3, metalness: 0.08, transparent: true, opacity: 0.79, depthWrite: false })
  )
  waterMesh.position.y = 0
  waterMesh.receiveShadow = true
  waterMesh.renderOrder = 3
  waterMesh.name = 'water'
  scene.add(waterMesh)

  if (gridHelper) {
    scene.remove(gridHelper)
    gridHelper.geometry.dispose()
    gridHelper.material.dispose()
  }
  gridHelper = new THREE.GridHelper(worldSize * 1.18, 28, 0xd4ded5, 0xc4d0c8)
  gridHelper.name = 'ground-grid'
  gridHelper.position.y = 2.2
  gridHelper.material.transparent = true
  gridHelper.material.opacity = 0.2
  gridHelper.material.depthWrite = false
  gridHelper.visible = state.gridVisible
  gridHelper.renderOrder = 4
  scene.add(gridHelper)

}

function ensureTerrainMesh() {
  const { resolution } = state.config
  const vertexCount = resolution * resolution
  if (!terrainMesh) {
    const geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1)
    geometry.rotateX(-Math.PI / 2)
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 })
    terrainMesh = new THREE.Mesh(geometry, material)
    terrainMesh.name = 'terrain'
    terrainMesh.castShadow = true
    terrainMesh.receiveShadow = true
    terrainMesh.renderOrder = 1
    scene.add(terrainMesh)
  } else if (terrainMesh.geometry.attributes.position.count !== vertexCount || terrainMesh.geometry.parameters.width !== worldSize) {
    terrainMesh.geometry.dispose()
    terrainMesh.geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1)
    terrainMesh.geometry.rotateX(-Math.PI / 2)
  }
}

function updateTerrainSurface(updateOverview = true) {
  if (!terrainMesh || state.heightData.length !== terrainMesh.geometry.attributes.position.count) return
  const geometry = terrainMesh.geometry
  const positions = geometry.attributes.position
  elevationMinimum = Infinity
  elevationMaximum = -Infinity

  for (let index = 0; index < state.heightData.length; index += 1) {
    const height = state.heightData[index]
    positions.setY(index, height)
    if (height < elevationMinimum) elevationMinimum = height
    if (height > elevationMaximum) elevationMaximum = height
  }
  positions.needsUpdate = true
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  if (!geometry.attributes.color || geometry.attributes.color.count !== state.heightData.length) {
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(state.heightData.length * 3), 3))
  }
  const colors = geometry.attributes.color
  const normals = geometry.attributes.normal
  const range = elevationMaximum - elevationMinimum
  const color = new THREE.Color()
  for (let index = 0; index < state.heightData.length; index += 1) {
    const normalized = range > 0 && Number.isFinite(range) ? (state.heightData[index] - elevationMinimum) / range : 0.5
    samplePalette(normalized, color)
    const slopeShade = 0.84 + Math.max(0, normals.getY(index)) * 0.16
    const variation = 0.975 + Math.sin(index * 12.9898) * 0.018
    colors.setXYZ(index, color.r * slopeShade * variation, color.g * slopeShade * variation, color.b * slopeShade * variation)
  }
  colors.needsUpdate = true
  updateElevationUI()
  if (updateOverview) drawMinimap()
}

function updateElevationUI() {
  byId('maxElevation').textContent = `${Math.round(elevationMaximum).toLocaleString()} m`
  byId('minElevation').textContent = `${Math.round(elevationMinimum).toLocaleString()} m`
  byId('heightRange').textContent = `${Math.round(elevationMaximum - elevationMinimum).toLocaleString()} m relief`
  byId('vertexCount').textContent = `${state.heightData.length.toLocaleString()} vertices`
  byId('terrainName').textContent = terrainNames[state.config.terrainType]
}

function drawMinimap() {
  const canvas = elements.minimap
  const context = canvas.getContext('2d')
  if (!context || state.heightData.length === 0) return
  const width = canvas.width
  const height = canvas.height
  const image = context.createImageData(width, height)
  const resolution = state.config.resolution
  const range = elevationMaximum - elevationMinimum || 1
  const color = new THREE.Color()

  for (let y = 0; y < height; y += 1) {
    const row = Math.min(resolution - 1, Math.floor((y / height) * resolution))
    for (let x = 0; x < width; x += 1) {
      const column = Math.min(resolution - 1, Math.floor((x / width) * resolution))
      const index = row * resolution + column
      const currentHeight = state.heightData[index]
      if (currentHeight < 0) {
        color.set('#395c64')
      } else {
        samplePalette((currentHeight - elevationMinimum) / range, color)
      }
      const left = state.heightData[row * resolution + Math.max(0, column - 1)]
      const up = state.heightData[Math.max(0, row - 1) * resolution + column]
      const shade = clamp(0.87 + (currentHeight - left + currentHeight - up) / Math.max(30, range) * 1.8, 0.58, 1.12)
      const pixel = (y * width + x) * 4
      image.data[pixel] = clamp(color.r * shade * 255, 0, 255)
      image.data[pixel + 1] = clamp(color.g * shade * 255, 0, 255)
      image.data[pixel + 2] = clamp(color.b * shade * 255, 0, 255)
      image.data[pixel + 3] = 255
    }
  }
  context.putImageData(image, 0, 0)
}

function resetCamera() {
  if (!camera || !controls) return
  camera.position.set(worldSize * 0.7, worldSize * 0.65, worldSize * 0.82)
  controls.target.set(0, Math.max(20, elevationMaximum * 0.12), 0)
  camera.lookAt(controls.target)
  controls.update()
}

function resizeRenderer() {
  if (!renderer || !camera) return
  const width = Math.max(1, elements.viewport.clientWidth)
  const height = Math.max(1, elements.viewport.clientHeight)
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function readGenerationControls() {
  const numericFields = ['terrainSize', 'resolution', 'seed', 'geologicalComplexity', 'domainWarping', 'reliefAmplitude', 'featureScale']
  for (const id of numericFields) {
    const input = byId(id)
    if (!input.checkValidity() || input.value.trim() === '') {
      input.reportValidity()
      throw new Error(`Enter a valid ${input.labels?.[0]?.textContent || 'generation value'}.`)
    }
  }
  return {
    size: Number(byId('terrainSize').value),
    resolution: Number(byId('resolution').value),
    seed: Number(byId('seed').value),
    geologicalComplexity: Number(byId('geologicalComplexity').value),
    domainWarping: Number(byId('domainWarping').value),
    reliefAmplitude: Number(byId('reliefAmplitude').value),
    featureScale: Number(byId('featureScale').value),
    terrainType: byId('terrainType').value,
    advancedMode: state.config.advancedMode
  }
}

function generateFromControls(showConfirmation = true) {
  try {
    const nextConfig = readGenerationControls()
    state.config = nextConfig
    state.heightData = generateHeightData(nextConfig)
    updateWorldObjects()
    ensureTerrainMesh()
    updateTerrainSurface()
    elements.projectStatus.textContent = 'Generated'
    if (showConfirmation) showToast('Terrain generated', `${nextConfig.resolution} × ${nextConfig.resolution} mesh created from seed ${nextConfig.seed}.`)
  } catch (error) {
    if (!(error instanceof ProjectValidationError)) showToast('Unable to generate terrain', error.message, true)
  }
}

function syncGenerationControls() {
  const config = state.config
  byId('terrainSize').value = config.size
  byId('resolution').value = config.resolution
  if (byId('resolution').value !== String(config.resolution)) {
    const option = document.createElement('option')
    option.value = config.resolution
    option.textContent = `${config.resolution} × ${config.resolution}`
    byId('resolution').append(option)
  }
  byId('resolution').value = config.resolution
  byId('seed').value = config.seed
  byId('geologicalComplexity').value = config.geologicalComplexity
  byId('domainWarping').value = config.domainWarping
  byId('reliefAmplitude').value = config.reliefAmplitude
  byId('featureScale').value = config.featureScale
  byId('terrainType').value = config.terrainType
  elements.gridToggle.checked = state.gridVisible
  updateRangeDisplays()
}

function applyImportedProject(project) {
  state.config = project.config
  state.heightData = project.heightData
  state.gridVisible = project.gridVisible
  updateWorldObjects()
  ensureTerrainMesh()
  gridHelper.visible = state.gridVisible
  updateTerrainSurface()
  syncGenerationControls()
  elements.projectStatus.textContent = 'Imported'
}

async function handleImportSelection(event) {
  const file = event.target.files?.[0]
  if (!file) return
  try {
    const source = await file.text()
    const project = parseProject(source)
    applyImportedProject(project)
    showToast('Project imported', `Restored ${project.heightData.length.toLocaleString()} exact height values, generation settings, and grid visibility.`)
  } catch (error) {
    const message = error instanceof ProjectValidationError ? error.message : 'The project could not be read. Choose a valid Weltbuilder JSON file.'
    showToast('Import failed — no changes made', message, true)
  } finally {
    event.target.value = ''
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportProject() {
  try {
    const source = serializeProject(state)
    downloadBlob(new Blob([source], { type: 'application/json' }), `weltbuilder-seed-${state.config.seed}.json`)
    elements.projectStatus.textContent = 'Exported'
    showToast('Project exported', `${state.heightData.length.toLocaleString()} lossless heights saved with the full generation configuration.`)
  } catch (error) {
    showToast('Export failed', error.message, true)
  }
}

function exportHeightmap() {
  if (!state.heightData.length) return
  const resolution = state.config.resolution
  const canvas = document.createElement('canvas')
  canvas.width = resolution
  canvas.height = resolution
  const context = canvas.getContext('2d')
  const image = context.createImageData(resolution, resolution)
  const range = elevationMaximum - elevationMinimum || 1
  for (let index = 0; index < state.heightData.length; index += 1) {
    const value = Math.round(clamp((state.heightData[index] - elevationMinimum) / range, 0, 1) * 255)
    image.data[index * 4] = value
    image.data[index * 4 + 1] = value
    image.data[index * 4 + 2] = value
    image.data[index * 4 + 3] = 255
  }
  context.putImageData(image, 0, 0)
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast('Heightmap export failed', 'The browser could not create a PNG file.', true)
      return
    }
    downloadBlob(blob, `weltbuilder-heightmap-${state.config.seed}.png`)
    showToast('Heightmap exported', `${resolution} × ${resolution} PNG created from the current sculpted terrain.`)
  }, 'image/png')
}

function setMode(mode) {
  state.mode = mode
  if (controls) controls.enabled = mode === 'orbit'
  elements.viewport.classList.toggle('brush-active', mode === 'brush')
  document.querySelectorAll('.mode-switch button').forEach((button) => {
    const active = button.dataset.mode === mode
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
  })
  if (brushRing && mode === 'orbit') brushRing.visible = false
  pointerIsDown = false
  const hint = byId('interactionHint')
  hint.innerHTML = mode === 'brush'
    ? '<span class="mouse-icon"></span><span><strong>Drag</strong> to sculpt</span><i></i><span><strong>[ / ]</strong> brush size</span><i></i><span><strong>Tab</strong> orbit mode</span>'
    : '<span class="mouse-icon"></span><span><strong>Drag</strong> to orbit</span><i></i><span><strong>Scroll</strong> to zoom</span><i></i><span><strong>Right drag</strong> to pan</span>'
}

function terrainIntersection(event) {
  if (!terrainMesh) return null
  const rectangle = elements.canvas.getBoundingClientRect()
  pointer.x = ((event.clientX - rectangle.left) / rectangle.width) * 2 - 1
  pointer.y = -((event.clientY - rectangle.top) / rectangle.height) * 2 + 1
  raycaster.setFromCamera(pointer, camera)
  return raycaster.intersectObject(terrainMesh, false)[0] || null
}

function nearestHeightIndex(point) {
  const resolution = state.config.resolution
  const column = clamp(Math.round(((point.x + worldSize / 2) / worldSize) * (resolution - 1)), 0, resolution - 1)
  const row = clamp(Math.round(((point.z + worldSize / 2) / worldSize) * (resolution - 1)), 0, resolution - 1)
  return row * resolution + column
}

function applyBrush(point) {
  const resolution = state.config.resolution
  const radius = state.brush.size
  const centerColumn = clamp(Math.round(((point.x + worldSize / 2) / worldSize) * (resolution - 1)), 0, resolution - 1)
  const centerRow = clamp(Math.round(((point.z + worldSize / 2) / worldSize) * (resolution - 1)), 0, resolution - 1)
  const gridRadius = Math.ceil((radius / worldSize) * (resolution - 1))
  const source = state.brush.mode === 'smooth' ? state.heightData.slice() : state.heightData

  for (let row = Math.max(0, centerRow - gridRadius); row <= Math.min(resolution - 1, centerRow + gridRadius); row += 1) {
    for (let column = Math.max(0, centerColumn - gridRadius); column <= Math.min(resolution - 1, centerColumn + gridRadius); column += 1) {
      const x = (column / (resolution - 1)) * worldSize - worldSize / 2
      const z = (row / (resolution - 1)) * worldSize - worldSize / 2
      const distance = Math.hypot(x - point.x, z - point.z)
      if (distance >= radius) continue
      const linear = 1 - distance / radius
      const falloff = linear * linear * (3 - 2 * linear)
      const index = row * resolution + column
      const current = source[index]

      if (state.brush.mode === 'raise' || state.brush.mode === 'lower') {
        const direction = state.brush.mode === 'raise' ? 1 : -1
        state.heightData[index] += direction * falloff * state.brush.strength * 7.5
      } else if (state.brush.mode === 'flatten') {
        state.heightData[index] += (flattenHeight - current) * falloff * state.brush.strength * 0.2
      } else if (state.brush.mode === 'smooth') {
        const left = source[row * resolution + Math.max(0, column - 1)]
        const right = source[row * resolution + Math.min(resolution - 1, column + 1)]
        const up = source[Math.max(0, row - 1) * resolution + column]
        const down = source[Math.min(resolution - 1, row + 1) * resolution + column]
        const average = (left + right + up + down) * 0.25
        state.heightData[index] += (average - current) * falloff * state.brush.strength * 0.55
      } else if (state.brush.mode === 'mountain') {
        const crags = 0.78 + Math.sin(x * 0.027 + z * 0.019) * 0.12 + Math.cos(z * 0.041) * 0.1
        state.heightData[index] += Math.pow(falloff, 1.3) * state.brush.strength * 12 * crags
      }
    }
  }
  updateTerrainSurface(false)
  elements.projectStatus.textContent = 'Sculpted'
}

function handlePointerDown(event) {
  if (state.mode !== 'brush' || event.button !== 0) return
  const intersection = terrainIntersection(event)
  if (!intersection) return
  event.preventDefault()
  pointerIsDown = true
  activePointerId = event.pointerId
  elements.canvas.setPointerCapture(event.pointerId)
  flattenHeight = state.heightData[nearestHeightIndex(intersection.point)]
  applyBrush(intersection.point)
}

function handlePointerMove(event) {
  if (state.mode !== 'brush') return
  const intersection = terrainIntersection(event)
  if (!intersection) {
    brushRing.visible = false
    return
  }
  brushRing.visible = true
  brushRing.position.copy(intersection.point)
  brushRing.position.y += 4
  brushRing.scale.setScalar(state.brush.size)
  if (pointerIsDown && event.pointerId === activePointerId) applyBrush(intersection.point)
}

function handlePointerUp(event) {
  if (event.pointerId !== activePointerId) return
  pointerIsDown = false
  activePointerId = null
  if (elements.canvas.hasPointerCapture(event.pointerId)) elements.canvas.releasePointerCapture(event.pointerId)
  drawMinimap()
}

function applyErosion(settings) {
  erodeHeightData(state.heightData, state.config.resolution, settings)
  updateTerrainSurface()
  elements.projectStatus.textContent = 'Eroded'
  showToast('Erosion applied', `${settings.iterations} passes weathered the current terrain without regenerating it.`)
}

function updateRangeDisplays() {
  const formats = {
    geologicalComplexity: (value) => value.toFixed(2),
    domainWarping: (value) => value.toFixed(2),
    reliefAmplitude: (value) => `${value.toFixed(1)}×`,
    featureScale: (value) => `${value.toFixed(1)}×`,
    brushSize: (value) => `${Math.round(value)} m`,
    brushStrength: (value) => value.toFixed(2),
    erosionIterations: (value) => String(Math.round(value)),
    rainStrength: (value) => value.toFixed(3),
    erosionStrength: (value) => value.toFixed(2),
    thermalRate: (value) => value.toFixed(2)
  }
  for (const [id, format] of Object.entries(formats)) {
    const input = byId(id)
    const value = Number(input.value)
    byId(`${id}Value`).textContent = format(value)
    const progress = ((value - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100
    input.style.setProperty('--range-progress', `${progress}%`)
  }
}

function showToast(title, message, isError = false) {
  window.clearTimeout(toastTimer)
  const toast = byId('toast')
  toast.classList.toggle('error', isError)
  byId('toastTitle').textContent = title
  byId('toastMessage').textContent = message
  byId('toastIcon').innerHTML = isError ? '<strong>!</strong>' : '<svg><use href="#icon-check"/></svg>'
  toast.hidden = false
  toastTimer = window.setTimeout(() => { toast.hidden = true }, isError ? 8500 : 4200)
}

function setupInterface() {
  document.querySelectorAll('.tool-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tool-tab').forEach((item) => {
        const active = item === tab
        item.classList.toggle('active', active)
        item.setAttribute('aria-selected', String(active))
      })
      document.querySelectorAll('.tool-panel').forEach((panel) => {
        const active = panel.id === tab.dataset.panel
        panel.classList.toggle('active', active)
        panel.hidden = !active
      })
      if (tab.dataset.panel === 'sculptPanel') setMode('brush')
    })
  })

  document.querySelectorAll('input[type="range"]').forEach((input) => input.addEventListener('input', updateRangeDisplays))
  byId('brushSize').addEventListener('input', (event) => { state.brush.size = Number(event.target.value) })
  byId('brushStrength').addEventListener('input', (event) => { state.brush.strength = Number(event.target.value) })
  byId('generateTerrain').addEventListener('click', () => generateFromControls())
  byId('seed').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') generateFromControls()
  })
  byId('randomizeSeed').addEventListener('click', () => {
    const values = new Uint32Array(1)
    crypto.getRandomValues(values)
    byId('seed').value = values[0] % 1000000000
    generateFromControls(false)
  })

  byId('modeToggle').addEventListener('click', () => setMode(state.mode === 'orbit' ? 'brush' : 'orbit'))
  byId('orbitMode').addEventListener('click', () => setMode('orbit'))
  byId('resetCamera').addEventListener('click', resetCamera)
  byId('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await elements.viewport.requestFullscreen()
    } catch {
      showToast('Fullscreen unavailable', 'Your browser did not allow fullscreen mode.', true)
    }
  })

  document.querySelectorAll('.brush-mode').forEach((button) => {
    button.addEventListener('click', () => {
      state.brush.mode = button.dataset.mode
      document.querySelectorAll('.brush-mode').forEach((item) => item.classList.toggle('active', item === button))
      setMode('brush')
    })
  })
  byId('alaskanPreset').addEventListener('click', () => {
    state.brush = { ...state.brush, size: 420, strength: 0.9, mode: 'mountain' }
    byId('brushSize').value = 420
    byId('brushStrength').value = 0.9
    document.querySelectorAll('.brush-mode').forEach((item) => item.classList.toggle('active', item.dataset.mode === 'mountain'))
    updateRangeDisplays()
    setMode('brush')
  })
  byId('desertMountainPreset').addEventListener('click', () => {
    state.brush = { ...state.brush, size: 520, strength: 0.45, mode: 'flatten' }
    byId('brushSize').value = 520
    byId('brushStrength').value = 0.45
    document.querySelectorAll('.brush-mode').forEach((item) => item.classList.toggle('active', item.dataset.mode === 'flatten'))
    updateRangeDisplays()
    setMode('brush')
  })

  elements.gridToggle.addEventListener('change', () => {
    state.gridVisible = elements.gridToggle.checked
    if (gridHelper) gridHelper.visible = state.gridVisible
  })
  byId('importProject').addEventListener('click', () => elements.importFile.click())
  elements.importFile.addEventListener('change', handleImportSelection)
  byId('exportProject').addEventListener('click', exportProject)
  byId('exportHeightmap').addEventListener('click', exportHeightmap)
  byId('dismissToast').addEventListener('click', () => {
    window.clearTimeout(toastTimer)
    byId('toast').hidden = true
  })

  byId('gentleErosion').addEventListener('click', () => applyErosion({ iterations: 45, rainStrength: 0.02, erosionStrength: 0.25, thermalRate: 0.08 }))
  byId('applyCustomErosion').addEventListener('click', () => applyErosion({
    iterations: Number(byId('erosionIterations').value),
    rainStrength: Number(byId('rainStrength').value),
    erosionStrength: Number(byId('erosionStrength').value),
    thermalRate: Number(byId('thermalRate').value)
  }))
  byId('createRiver').addEventListener('click', () => {
    carveRiver(state.heightData, state.config.resolution, worldSize, state.config.seed)
    updateTerrainSurface()
    elements.projectStatus.textContent = 'River carved'
    showToast('River carved', 'A meandering channel was cut into the current heightfield.')
  })

  elements.canvas.addEventListener('pointerdown', handlePointerDown)
  elements.canvas.addEventListener('pointermove', handlePointerMove)
  elements.canvas.addEventListener('pointerup', handlePointerUp)
  elements.canvas.addEventListener('pointercancel', handlePointerUp)
  elements.canvas.addEventListener('pointerleave', () => {
    if (!pointerIsDown && brushRing) brushRing.visible = false
  })
  window.addEventListener('pointerup', handlePointerUp)

  document.addEventListener('keydown', (event) => {
    const editing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)
    if (event.key === 'Tab' && !editing) {
      event.preventDefault()
      setMode(state.mode === 'orbit' ? 'brush' : 'orbit')
    }
    if (state.mode === 'brush' && !editing && (event.key === '[' || event.key === ']')) {
      const direction = event.key === ']' ? 1 : -1
      state.brush.size = clamp(state.brush.size + direction * 20, 10, 600)
      byId('brushSize').value = state.brush.size
      updateRangeDisplays()
    }
  })

  updateRangeDisplays()
}

setupInterface()
try {
  initializeScene()
} catch (error) {
  byId('webglError').hidden = false
  elements.projectStatus.textContent = 'WebGL unavailable'
  console.error('Weltbuilder could not initialize WebGL:', error)
}
