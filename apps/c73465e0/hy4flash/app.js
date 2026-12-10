import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import {
  STORAGE_KEY,
  deserializeWorld,
  parseSnapshot,
  serializeWorld,
  validateSnapshot,
} from './persistence.js'

const $ = (selector) => document.querySelector(selector)

const dom = {
  tabSketch: $('#tab-sketch'),
  tabWorld: $('#tab-world'),
  sketchPanel: $('#sketch-panel'),
  worldPanel: $('#world-panel'),
  viewport: $('#viewport'),
  threeCanvas: $('#three-canvas'),
  objectCount: $('#object-count'),
  viewportEmpty: $('#viewport-empty'),
  selectedName: $('#selected-name'),
  selectedType: $('#selected-type'),
  saveWorld: $('#save-world'),
  loadWorld: $('#load-world'),
  clearSavedWorld: $('#clear-saved-world'),
  exportScene: $('#export-scene'),
  worldStatus: $('#world-status'),
  savedMeta: $('#saved-meta'),
  deleteObject: $('#delete-object'),
  codeInput: $('#code-input'),
  codeError: $('#code-error'),
  runCode: $('#run-code'),
  sketchFrame: $('#sketch-frame'),
  sketchCanvas: $('#sketch-canvas'),
  sketchHint: $('#sketch-hint'),
  brushPen: $('#brush-pen'),
  brushEraser: $('#brush-eraser'),
  colorSwatches: $('#color-swatches'),
  brushSize: $('#brush-size'),
  brushSizeValue: $('#brush-size-value'),
  undoStroke: $('#undo-stroke'),
  clearSketch: $('#clear-sketch'),
  make3d: $('#make-3d'),
}

const PALETTE = [0x6aa9ff, 0xff6b6b, 0x7ee081, 0xffc857, 0xc792ff, 0x63d7d1]

let scene
let camera
let renderer
let orbitControls
let transformControls
let worldRoot
let selectedObject = null
let isTransforming = false
let objectCounter = 0

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()

function setStatus(message, kind = 'info') {
  dom.worldStatus.textContent = message
  dom.worldStatus.dataset.kind = kind
}

function setCodeError(message) {
  dom.codeError.textContent = message ?? ''
}

function readStorage() {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch (error) {
    throw new Error(`Browser storage is unavailable: ${error.message}`)
  }
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

function updateSavedMeta() {
  const stored = readStorageSafe()
  if (stored === null) {
    dom.savedMeta.textContent = 'No saved world yet'
    return
  }

  try {
    const snapshot = parseSnapshot(stored)
    const result = validateSnapshot(snapshot)
    if (!result.ok) {
      dom.savedMeta.textContent = 'Saved data is invalid — clear it to reset'
      return
    }
    const when = result.snapshot.savedAt
      ? new Date(result.snapshot.savedAt).toLocaleString()
      : 'unknown time'
    dom.savedMeta.textContent = `${pluralize(result.snapshot.objectCount, 'object')} · saved ${when}`
  } catch {
    dom.savedMeta.textContent = 'Saved data is unreadable — clear it to reset'
  }
}

function readStorageSafe() {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function updateWorldUI() {
  if (!worldRoot) return
  const count = collectWorldObjects().length
  dom.objectCount.textContent = `${pluralize(count, 'object')}`
  dom.viewportEmpty.classList.toggle('is-hidden', count > 0)
  updateInspector()
}

function updateInspector() {
  if (!selectedObject || !selectedObject.parent) {
    dom.selectedName.textContent = 'Nothing selected'
    dom.selectedType.textContent = '—'
    dom.deleteObject.disabled = false
    return
  }
  dom.selectedName.textContent =
    selectedObject.userData?.name || selectedObject.name || `Object ${selectedObject.uuid.slice(0, 8)}`
  dom.selectedType.textContent = selectedObject.type
}

function selectObject(object) {
  selectedObject = object || null
  if (transformControls) {
    if (selectedObject) transformControls.attach(selectedObject)
    else transformControls.detach()
  }
  updateInspector()
}

function topLevelObject(object) {
  let current = object
  while (current && current.parent !== worldRoot && current.parent !== scene) current = current.parent
  return current && (current.parent === worldRoot || current.parent === scene) ? current : null
}

function collectWorldObjects() {
  const roots = worldRoot ? worldRoot.children.slice() : []
  if (!scene) return roots

  scene.traverse((object) => {
    if (object === scene || object === worldRoot) return
    if (object.parent === scene && object.userData?.isUserCreated === true && !roots.includes(object)) {
      roots.push(object)
    }
  })
  return roots
}

function registerUserObject(object, options = {}) {
  if (!object?.isObject3D) throw new Error('Only THREE.Object3D instances can be added')

  const id = object.userData?.id || object.uuid
  const name = object.userData?.name || object.name || `User Object ${objectCounter + 1}`
  object.userData = { ...(object.userData || {}), id, name }
  object.name = name
  object.userData.isUserCreated = true
  object.userData.isSerializedFromCode = true

  if (options.position) object.position.copy(options.position)
  worldRoot.add(object)
  objectCounter += 1
  updateWorldUI()

  if (!options.silent) setStatus(`Added ${name} to the world.`, 'success')
  return object
}

function nextPosition() {
  const index = worldRoot.children.length
  const column = index % 5
  const row = Math.floor(index / 5)
  return new THREE.Vector3((column - 2) * 1.7, 0.9, -1.1 - row * 1.8)
}

function makeMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.18 })
}

function makeMesh(geometry, color) {
  const mesh = new THREE.Mesh(geometry, makeMaterial(color))
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function createPrimitive(kind) {
  const color = PALETTE[objectCounter % PALETTE.length]

  if (kind === 'sphere') {
    return makeMesh(new THREE.SphereGeometry(0.62, 32, 24), color)
  }
  if (kind === 'cylinder') {
    return makeMesh(new THREE.CylinderGeometry(0.48, 0.48, 1.2, 32), color)
  }
  if (kind === 'torus') {
    const torus = makeMesh(new THREE.TorusGeometry(0.58, 0.2, 16, 48), color)
    torus.rotation.x = Math.PI / 2.4
    return torus
  }
  if (kind === 'group') {
    const group = new THREE.Group()
    group.add(makeMesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), color))
    const sphere = makeMesh(new THREE.SphereGeometry(0.34, 24, 16), PALETTE[(objectCounter + 2) % PALETTE.length])
    sphere.position.set(0.8, 0.1, 0)
    group.add(sphere)
    const cone = makeMesh(new THREE.ConeGeometry(0.34, 0.7, 24), PALETTE[(objectCounter + 4) % PALETTE.length])
    cone.position.set(0.4, 0.62, 0)
    group.add(cone)
    return group
  }
  if (kind === 'object') {
    const object = new THREE.Object3D()
    const child = makeMesh(new THREE.IcosahedronGeometry(0.55, 1), color)
    child.position.y = 0.35
    object.add(child)
    return object
  }
  return makeMesh(new THREE.BoxGeometry(1, 1, 1), color)
}

function addPrimitive(kind) {
  const object = createPrimitive(kind)
  object.userData.name = `${kind[0].toUpperCase()}${kind.slice(1)} ${objectCounter + 1}`
  registerUserObject(object, { position: nextPosition() })
  selectObject(object)
}

function replaceWorldObjects(objects) {
  const previous = collectWorldObjects().map((object) => ({ object, parent: object.parent }))

  try {
    previous.forEach(({ object }) => object.parent?.remove(object))
    objects.forEach((object) => worldRoot.add(object))
  } catch (error) {
    objects.forEach((object) => {
      if (object.parent === worldRoot) worldRoot.remove(object)
    })
    previous.forEach(({ object, parent }) => parent?.add(object))
    throw error
  }

  selectObject(null)
  updateWorldUI()
}

function saveWorld() {
  try {
    const snapshot = serializeWorld(collectWorldObjects())
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    updateSavedMeta()
    setStatus(`Saved ${pluralize(snapshot.objectCount, 'object')} to this browser.`, 'success')
    return true
  } catch (error) {
    setStatus(
      `Save aborted — ${error.message}. Your existing saved world was left unchanged.`,
      'error',
    )
    return false
  }
}

function loadWorld({ automatic = false } = {}) {
  let raw
  try {
    raw = readStorage()
    if (raw === null) {
      if (!automatic) setStatus('No saved world found. Save your scene first.', 'warning')
      return false
    }

    const validation = validateSnapshot(parseSnapshot(raw))
    if (!validation.ok) {
      setStatus(
        `${automatic ? 'Auto-restore' : 'Load'} rejected — invalid saved world (${validation.errors[0]}). The scene was not changed.`,
        'error',
      )
      return false
    }

    const objects = deserializeWorld(validation.snapshot)
    replaceWorldObjects(objects)
    setStatus(
      `${automatic ? 'Auto-restored' : 'Loaded'} ${pluralize(objects.length, 'object')} from local storage.`,
      'success',
    )
    return true
  } catch (error) {
    setStatus(
      `${automatic ? 'Auto-restore' : 'Load'} failed — ${error.message}. The scene was not changed.`,
      'error',
    )
    return false
  }
}

function clearSavedWorld() {
  try {
    const existed = window.localStorage.getItem(STORAGE_KEY) !== null
    window.localStorage.removeItem(STORAGE_KEY)
    replaceWorldObjects([])
    updateSavedMeta()
    setStatus(
      existed
        ? 'Saved world cleared. The current scene is now empty.'
        : 'There was no saved world to clear. The current scene is empty.',
      existed ? 'success' : 'warning',
    )
    return existed
  } catch (error) {
    setStatus(`Could not clear the saved world — ${error.message}.`, 'error')
    return false
  }
}

function exportScene() {
  const roots = collectWorldObjects()
  if (roots.length === 0) {
    setStatus('No user-created objects found to export. Try creating some objects first.', 'warning')
    return
  }

  const exportTarget = new THREE.Scene()
  roots.forEach((object) => exportTarget.add(object.clone(true)))

  const exporter = new GLTFExporter()
  exporter.parse(
    exportTarget,
    (gltf) => {
      try {
        const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'scene.gltf'
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setStatus(`Exported ${pluralize(roots.length, 'object')} as scene.gltf.`, 'success')
      } catch (error) {
        setStatus(`Export failed — ${error.message}`, 'error')
      }
    },
    (error) => setStatus(`Export failed — ${error?.message ?? 'unknown error'}`, 'error'),
    { binary: false },
  )
}

function deleteSelected() {
  if (!selectedObject) {
    setStatus('Select an object before deleting it.', 'warning')
    return false
  }
  const name = selectedObject.userData?.name || selectedObject.name || 'Object'
  selectedObject.parent?.remove(selectedObject)
  selectObject(null)
  updateWorldUI()
  setStatus(`Deleted ${name}.`, 'success')
  return true
}

function runCode() {
  try {
    const factory = new Function('THREE', `"use strict";\n${dom.codeInput.value}`)
    const result = factory(THREE)
    const objects = Array.isArray(result) ? result : [result]
    if (objects.some((object) => !object?.isObject3D)) {
      throw new Error('the code must return a THREE.Object3D')
    }
    objects.forEach((object) => registerUserObject(object, { silent: true }))
    setCodeError('')
    setStatus(`Added ${pluralize(objects.length, 'object')} from code.`, 'success')
    return objects
  } catch (error) {
    setCodeError(error.message)
    setStatus(`Code failed — ${error.message}`, 'error')
    return null
  }
}

function setTransformMode(mode) {
  if (!transformControls || !['translate', 'rotate', 'scale'].includes(mode)) return
  transformControls.setMode(mode)
  document.querySelectorAll('[data-transform]').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.transform === mode)
  })
}

function initThreeScene() {
  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b1020)
  scene.fog = new THREE.FogExp2(0x0b1020, 0.014)

  camera = new THREE.PerspectiveCamera(54, 1, 0.1, 400)
  camera.position.set(6.8, 5.4, 9.2)

  renderer = new THREE.WebGLRenderer({
    canvas: dom.threeCanvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.outputColorSpace = THREE.SRGBColorSpace

  worldRoot = new THREE.Group()
  worldRoot.name = 'User World'
  scene.add(worldRoot)

  const hemisphere = new THREE.HemisphereLight(0xc8dcff, 0x1b2342, 1.35)
  scene.add(hemisphere)

  const sun = new THREE.DirectionalLight(0xffffff, 2.5)
  sun.position.set(8, 13, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -30
  sun.shadow.camera.right = 30
  sun.shadow.camera.top = 30
  sun.shadow.camera.bottom = -30
  sun.shadow.bias = -0.0004
  scene.add(sun)

  const fill = new THREE.DirectionalLight(0x8aa8ff, 0.8)
  fill.position.set(-8, 5, -7)
  scene.add(fill)

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0x111a30, roughness: 1, metalness: 0 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  scene.add(ground)

  const grid = new THREE.GridHelper(120, 120, 0x5573c7, 0x26345e)
  grid.position.y = 0.001
  grid.material.transparent = true
  grid.material.opacity = 0.5
  scene.add(grid)

  orbitControls = new OrbitControls(camera, renderer.domElement)
  orbitControls.enableDamping = true
  orbitControls.dampingFactor = 0.075
  orbitControls.target.set(0, 1, 0)
  orbitControls.minDistance = 2.5
  orbitControls.maxDistance = 45
  orbitControls.maxPolarAngle = Math.PI * 0.49
  orbitControls.update()

  transformControls = new TransformControls(camera, renderer.domElement)
  transformControls.setSize(0.86)
  transformControls.addEventListener('dragging-changed', (event) => {
    isTransforming = event.value
    orbitControls.enabled = !event.value
  })
  scene.add(transformControls)

  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || isTransforming || transformControls.axis) return
    const rect = renderer.domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(collectWorldObjects(), true)[0]
    selectObject(hit ? topLevelObject(hit.object) : null)
  })

  const resize = () => {
    const rect = dom.viewport.getBoundingClientRect()
    if (rect.width < 2 || rect.height < 2) return
    renderer.setSize(rect.width, rect.height, false)
    camera.aspect = rect.width / rect.height
    camera.updateProjectionMatrix()
  }
  new ResizeObserver(resize).observe(dom.viewport)
  resize()

  const animate = () => {
    window.requestAnimationFrame(animate)
    orbitControls.update()
    if (!dom.worldPanel.hidden) renderer.render(scene, camera)
  }
  animate()

  window.__threeScene = scene
  window.THREE = THREE
}

function setActiveTab(tab) {
  const isWorld = tab === 'world'
  dom.tabSketch.classList.toggle('is-active', !isWorld)
  dom.tabWorld.classList.toggle('is-active', isWorld)
  dom.tabSketch.setAttribute('aria-selected', String(!isWorld))
  dom.tabWorld.setAttribute('aria-selected', String(isWorld))
  dom.sketchPanel.classList.toggle('is-active', !isWorld)
  dom.worldPanel.classList.toggle('is-active', isWorld)
  dom.sketchPanel.hidden = isWorld
  dom.worldPanel.hidden = !isWorld
  if (isWorld) {
    window.requestAnimationFrame(() => renderer?.setSize(
      Math.max(1, dom.viewport.clientWidth),
      Math.max(1, dom.viewport.clientHeight),
      false,
    ))
  }
}

const sketch = {
  context: null,
  strokes: [],
  activeStroke: null,
  color: '#ff6b6b',
  size: 12,
  mode: 'pen',
}

function resizeSketchCanvas() {
  const rect = dom.sketchFrame.getBoundingClientRect()
  if (rect.width < 2 || rect.height < 2) return
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  dom.sketchCanvas.width = Math.floor(rect.width * ratio)
  dom.sketchCanvas.height = Math.floor(rect.height * ratio)
  sketch.context.setTransform(ratio, 0, 0, ratio, 0, 0)
  redrawSketch()
}

function drawStroke(stroke) {
  const context = sketch.context
  if (!context || stroke.points.length === 0) return
  context.save()
  context.globalCompositeOperation = stroke.mode === 'eraser' ? 'destination-out' : 'source-over'
  context.strokeStyle = stroke.color
  context.fillStyle = stroke.color
  context.lineWidth = stroke.size
  context.lineCap = 'round'
  context.lineJoin = 'round'

  if (stroke.points.length === 1) {
    context.beginPath()
    context.arc(stroke.points[0].x, stroke.points[0].y, stroke.size / 2, 0, Math.PI * 2)
    context.fill()
  } else {
    context.beginPath()
    context.moveTo(stroke.points[0].x, stroke.points[0].y)
    for (let index = 1; index < stroke.points.length; index += 1) {
      context.lineTo(stroke.points[index].x, stroke.points[index].y)
    }
    context.stroke()
  }
  context.restore()
}

function redrawSketch() {
  sketch.context?.clearRect(0, 0, dom.sketchCanvas.width, dom.sketchCanvas.height)
  sketch.strokes.forEach(drawStroke)
  if (sketch.activeStroke) drawStroke(sketch.activeStroke)
  dom.sketchHint.classList.toggle('is-hidden', sketch.strokes.length > 0 || sketch.activeStroke !== null)
}

function sketchPoint(event) {
  const rect = dom.sketchCanvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function initSketch() {
  sketch.context = dom.sketchCanvas.getContext('2d')
  new ResizeObserver(resizeSketchCanvas).observe(dom.sketchFrame)
  resizeSketchCanvas()

  dom.sketchCanvas.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    dom.sketchCanvas.setPointerCapture(event.pointerId)
    sketch.activeStroke = {
      color: sketch.color,
      size: sketch.size,
      mode: sketch.mode,
      points: [sketchPoint(event)],
    }
    redrawSketch()
  })

  dom.sketchCanvas.addEventListener('pointermove', (event) => {
    if (!sketch.activeStroke) return
    sketch.activeStroke.points.push(sketchPoint(event))
    redrawSketch()
  })

  const finishStroke = () => {
    if (!sketch.activeStroke) return
    sketch.strokes.push(sketch.activeStroke)
    sketch.activeStroke = null
    redrawSketch()
  }
  dom.sketchCanvas.addEventListener('pointerup', finishStroke)
  dom.sketchCanvas.addEventListener('pointercancel', finishStroke)

  dom.brushPen.addEventListener('click', () => {
    sketch.mode = 'pen'
    dom.brushPen.classList.add('is-active')
    dom.brushEraser.classList.remove('is-active')
  })
  dom.brushEraser.addEventListener('click', () => {
    sketch.mode = 'eraser'
    dom.brushEraser.classList.add('is-active')
    dom.brushPen.classList.remove('is-active')
  })

  dom.colorSwatches.addEventListener('click', (event) => {
    const button = event.target.closest('[data-color]')
    if (!button) return
    sketch.color = button.dataset.color
    dom.colorSwatches.querySelectorAll('.swatch').forEach((swatch) => {
      swatch.classList.toggle('is-active', swatch === button)
    })
  })

  dom.brushSize.addEventListener('input', () => {
    sketch.size = Number(dom.brushSize.value)
    dom.brushSizeValue.textContent = String(sketch.size)
  })

  dom.undoStroke.addEventListener('click', () => {
    sketch.strokes.pop()
    redrawSketch()
  })

  dom.clearSketch.addEventListener('click', () => {
    sketch.strokes = []
    sketch.activeStroke = null
    redrawSketch()
  })

  dom.make3d.addEventListener('click', () => {
    const group = new THREE.Group()
    group.userData.name = 'Sketch prototype'

    const colors = [...new Set(sketch.strokes.filter((stroke) => stroke.mode === 'pen').map((stroke) => stroke.color))]
    const swatches = colors.length > 0 ? colors : ['#6aa9ff', '#ff6b6b', '#7ee081']

    const base = makeMesh(new THREE.CylinderGeometry(1.45, 1.6, 0.22, 40), 0x2d3c66)
    base.position.y = 0.11
    group.add(base)

    swatches.slice(0, 5).forEach((color, index) => {
      const angle = (index / Math.min(swatches.length, 5)) * Math.PI * 2
      const shape = index % 2 === 0
        ? new THREE.BoxGeometry(0.58, 0.9 + index * 0.12, 0.58)
        : new THREE.SphereGeometry(0.42 + index * 0.04, 24, 18)
      const piece = makeMesh(shape, color)
      piece.position.set(Math.cos(angle) * 0.82, 0.8 + index * 0.08, Math.sin(angle) * 0.82)
      piece.rotation.y = -angle
      group.add(piece)
    })

    registerUserObject(group, { position: nextPosition(), silent: true })
    selectObject(group)
    setActiveTab('world')
    setStatus(
      `Built ${pluralize(swatches.length, 'shape')} from your sketch. Save World to keep it.`,
      'success',
    )
  })
}

function initEvents() {
  dom.tabSketch.addEventListener('click', () => setActiveTab('sketch'))
  dom.tabWorld.addEventListener('click', () => setActiveTab('world'))

  document.querySelectorAll('[data-add]').forEach((button) => {
    button.addEventListener('click', () => addPrimitive(button.dataset.add))
  })
  document.querySelectorAll('[data-transform]').forEach((button) => {
    button.addEventListener('click', () => setTransformMode(button.dataset.transform))
  })

  dom.deleteObject.addEventListener('click', deleteSelected)
  dom.saveWorld.addEventListener('click', saveWorld)
  dom.loadWorld.addEventListener('click', () => loadWorld())
  dom.clearSavedWorld.addEventListener('click', clearSavedWorld)
  dom.exportScene.addEventListener('click', exportScene)
  dom.runCode.addEventListener('click', runCode)

  document.addEventListener('keydown', (event) => {
    const target = event.target
    if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selectedObject) {
        event.preventDefault()
        deleteSelected()
      }
    } else if (event.key.toLowerCase() === 'w') setTransformMode('translate')
    else if (event.key.toLowerCase() === 'e') setTransformMode('rotate')
    else if (event.key.toLowerCase() === 'r') setTransformMode('scale')
  })
}

function exposeApi() {
  window.vibeDraw = {
    version: 1,
    THREE,
    get scene() { return scene },
    get worldRoot() { return worldRoot },
    get objects() { return worldRoot ? [...worldRoot.children] : [] },
    get selected() { return selectedObject },
    storageKey: STORAGE_KEY,
    addObject: registerUserObject,
    addPrimitive,
    selectObject,
    saveWorld,
    loadWorld,
    clearSavedWorld,
    exportScene,
    deleteSelected,
    runCode,
    setActiveTab,
    serializeWorld: () => serializeWorld(collectWorldObjects()),
    getStoredSnapshot: () => parseSnapshot(readStorage() ?? ''),
    persistence: { serializeWorld, parseSnapshot, validateSnapshot, deserializeWorld },
  }
}

function start() {
  initSketch()
  initEvents()
  try {
    initThreeScene()
  } catch (error) {
    setStatus(`3D view unavailable — ${error.message}`, 'error')
    console.error(error)
    return
  }
  exposeApi()
  updateSavedMeta()

  window.requestAnimationFrame(() => {
    loadWorld({ automatic: true })
  })
}

start()
