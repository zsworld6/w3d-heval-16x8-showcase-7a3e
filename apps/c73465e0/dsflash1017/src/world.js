import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { parseWorldSnapshot, serializeWorld } from './world-serialization.js'

export const WORLD_STORAGE_KEY = 'vibe-draw-world-v1'

const COLORS = {
  ink: '#192331',
  muted: '#68758a',
  accent: '#1769ff',
  accentSoft: '#e8f0ff',
  success: '#16875d',
  warning: '#a66200',
  danger: '#c33838',
}

let idCounter = 0

function newId(prefix = 'object') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`
  idCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`
}

function markObject(object, name, prefix = 'object') {
  const id = newId(prefix)
  object.name = name
  object.userData = {
    ...(object.userData || {}),
    id,
    name,
    isUserCreated: true,
    isSerializedFromCode: true,
  }
  object.castShadow = true
  object.receiveShadow = true
  return object
}

function standardMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.56,
    metalness: 0.08,
    ...options,
  })
}

function makePrimitive(type, options = {}) {
  let geometry
  switch (type) {
    case 'sphere':
      geometry = new THREE.SphereGeometry(0.5, 28, 20)
      break
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.52, 0.52, 1, 28, 1)
      break
    case 'cone':
      geometry = new THREE.ConeGeometry(0.58, 1.15, 28, 1)
      break
    case 'torus':
      geometry = new THREE.TorusGeometry(0.56, 0.18, 18, 48)
      break
    case 'torusKnot':
      geometry = new THREE.TorusKnotGeometry(0.52, 0.16, 64, 12, 2, 3)
      break
    case 'icosahedron':
      geometry = new THREE.IcosahedronGeometry(0.62, 0)
      break
    case 'dodecahedron':
      geometry = new THREE.DodecahedronGeometry(0.62, 0)
      break
    case 'capsule':
      geometry = new THREE.CapsuleGeometry(0.35, 0.62, 8, 20)
      break
    case 'cube':
    default:
      geometry = new THREE.BoxGeometry(1, 1, 1)
  }
  const mesh = new THREE.Mesh(geometry, standardMaterial(options.color || '#64a8ff', options.material))
  if (options.position) mesh.position.set(...options.position)
  if (options.rotation) mesh.rotation.set(...options.rotation)
  if (options.scale) mesh.scale.set(...options.scale)
  return mesh
}

function buildStarterWorld() {
  const objects = []

  const sculpture = new THREE.Group()
  markObject(sculpture, 'Orbit Bloom', 'group')
  const base = makePrimitive('cylinder', {
    color: '#38485f',
    material: { roughness: 0.4, metalness: 0.34 },
    position: [0, 0.17, 0],
    scale: [1.9, 0.34, 1.9],
  })
  markObject(base, 'Sculpture Base', 'mesh')
  const stem = makePrimitive('cylinder', {
    color: '#ffb84a',
    material: { roughness: 0.34, metalness: 0.24 },
    position: [0, 0.9, 0],
    scale: [0.16, 1.05, 0.16],
  })
  markObject(stem, 'Golden Stem', 'mesh')
  const bloom = makePrimitive('sphere', {
    color: '#ff6d61',
    material: { roughness: 0.28, metalness: 0.16 },
    position: [0, 1.54, 0],
    scale: [1.16, 1.16, 1.16],
  })
  markObject(bloom, 'Coral Bloom', 'mesh')
  const halo = makePrimitive('torus', {
    color: '#f7d75c',
    material: { roughness: 0.24, metalness: 0.54 },
    position: [0, 1.54, 0],
    rotation: [Math.PI / 2, 0, -0.18],
    scale: [1.45, 1.45, 1.45],
  })
  markObject(halo, 'Solar Halo', 'mesh')
  const satellite = makePrimitive('sphere', {
    color: '#62d9c5',
    material: { roughness: 0.2, metalness: 0.08 },
    position: [1.06, 1.76, 0.1],
    scale: [0.34, 0.34, 0.34],
  })
  markObject(satellite, 'Mint Moon', 'mesh')
  sculpture.add(base, stem, bloom, halo, satellite)
  objects.push(sculpture)

  const cube = makePrimitive('cube', {
    color: '#4f86f7',
    material: { roughness: 0.34, metalness: 0.2 },
    position: [-3.05, 0.62, 0.55],
    rotation: [0.14, 0.58, 0.08],
    scale: [1.18, 1.18, 1.18],
  })
  markObject(cube, 'Signal Cube', 'mesh')
  objects.push(cube)

  const crystal = makePrimitive('icosahedron', {
    color: '#b77cff',
    material: { roughness: 0.18, metalness: 0.3, flatShading: true },
    position: [3.0, 0.86, -0.4],
    rotation: [0.18, -0.4, 0.06],
    scale: [1.35, 1.35, 1.35],
  })
  markObject(crystal, 'Amethyst Seed', 'mesh')
  objects.push(crystal)

  const ribbon = makePrimitive('torusKnot', {
    color: '#19b8a2',
    material: { roughness: 0.3, metalness: 0.42 },
    position: [0.7, 2.45, -3.15],
    rotation: [0.35, 0.4, 0.1],
    scale: [1.36, 1.36, 1.36],
  })
  markObject(ribbon, 'Ribbon Knot', 'mesh')
  objects.push(ribbon)

  return objects
}

function setStatus(element, kind, message) {
  if (!element) return
  element.dataset.kind = kind
  element.textContent = message
}

function sentence(message) {
  const trimmed = String(message || '').trim()
  if (!trimmed) return ''
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

function formatCount(topLevel, total) {
  return `${topLevel} object${topLevel === 1 ? '' : 's'} · ${total} node${total === 1 ? '' : 's'}`
}

function countNodes(objects) {
  let count = 0
  for (const object of objects) {
    let cursor = 0
    object.traverse(() => { cursor += 1 })
    count += cursor
  }
  return count
}

function topLevelAncestor(object, root) {
  let current = object
  while (current && current.parent && current.parent !== root) current = current.parent
  return current && current.parent === root ? current : null
}

export function createWorldView({ host, statusElement, onSelectionChange }) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#c9dceb')
  scene.fog = new THREE.Fog('#c9dceb', 22, 62)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220)
  camera.position.set(7.8, 5.9, 10.7)
  camera.lookAt(0, 1.25, 0)

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D world viewport')
  host.appendChild(renderer.domElement)

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#8bbce8') },
        bottomColor: { value: new THREE.Color('#f5ead7') },
        offset: { value: 8 },
        exponent: { value: 0.72 },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform float offset;
        uniform float exponent;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
          float blend = pow(max(h, 0.0), exponent);
          gl_FragColor = vec4(mix(bottomColor, topColor, blend), 1.0);
        }
      `,
    }),
  )
  scene.add(sky)

  const hemisphere = new THREE.HemisphereLight('#f8fbff', '#738a90', 2.1)
  scene.add(hemisphere)
  const keyLight = new THREE.DirectionalLight('#fff5e4', 4.6)
  keyLight.position.set(8, 13, 7)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(2048, 2048)
  keyLight.shadow.camera.left = -14
  keyLight.shadow.camera.right = 14
  keyLight.shadow.camera.top = 14
  keyLight.shadow.camera.bottom = -14
  keyLight.shadow.bias = -0.0005
  scene.add(keyLight)
  const rimLight = new THREE.DirectionalLight('#8fa9ff', 1.5)
  rimLight.position.set(-8, 6, -7)
  scene.add(rimLight)

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(34, 96),
    new THREE.MeshStandardMaterial({ color: '#d8e2e4', roughness: 0.92, metalness: 0.02 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.012
  ground.receiveShadow = true
  scene.add(ground)

  const grid = new THREE.GridHelper(50, 50, '#8fa7b6', '#b9c8d2')
  grid.material.transparent = true
  grid.material.opacity = 0.52
  grid.position.y = 0.004
  scene.add(grid)

  const worldRoot = new THREE.Group()
  worldRoot.name = 'Vibe Draw World'
  scene.add(worldRoot)

  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 1.1, 0)
  orbit.enableDamping = true
  orbit.dampingFactor = 0.075
  orbit.minDistance = 3.4
  orbit.maxDistance = 31
  orbit.maxPolarAngle = Math.PI * 0.485
  orbit.update()

  const transform = new TransformControls(camera, renderer.domElement)
  transform.setSize(0.82)
  transform.addEventListener('dragging-changed', (event) => {
    orbit.enabled = !event.value
  })
  scene.add(transform)

  let selectionHelper = null
  let selectedObject = null
  let pointerStart = null
  let disposed = false
  let mode = 'translate'

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()

  function setSelection(object) {
    selectedObject = object || null
    if (selectionHelper) {
      scene.remove(selectionHelper)
      selectionHelper.geometry.dispose()
      selectionHelper.material.dispose()
      selectionHelper = null
    }
    if (selectedObject) {
      selectionHelper = new THREE.BoxHelper(selectedObject, '#ff7a2f')
      selectionHelper.material.depthTest = false
      selectionHelper.material.transparent = true
      selectionHelper.material.opacity = 0.95
      scene.add(selectionHelper)
      transform.attach(selectedObject)
    } else {
      transform.detach()
    }
    onSelectionChange?.(selectedObject)
  }

  function refreshObjectCount(status = null) {
    const objects = worldRoot.children
    if (!status && statusElement) {
      setStatus(statusElement, 'neutral', `Ready — ${formatCount(objects.length, countNodes(objects))} in this world.`)
    }
    return { topLevel: objects.length, total: countNodes(objects) }
  }

  function addObjects(objects, behavior = 'select') {
    for (const object of objects) worldRoot.add(object)
    if (behavior === 'select' && objects.length) setSelection(objects[objects.length - 1])
    refreshObjectCount()
  }

  function replaceWorldObjects(objects) {
    setSelection(null)
    const previous = worldRoot.children.slice()
    for (const object of previous) worldRoot.remove(object)
    for (const object of objects) worldRoot.add(object)
    refreshObjectCount()
  }

  function clearCurrentWorld() {
    setSelection(null)
    for (const object of worldRoot.children.slice()) worldRoot.remove(object)
    refreshObjectCount()
  }

  const starterObjects = buildStarterWorld()
  addObjects(starterObjects, 'none')

  async function saveWorld() {
    let snapshot
    let serialized
    try {
      snapshot = serializeWorld(worldRoot.children.slice())
      serialized = JSON.stringify(snapshot)
      parseWorldSnapshot(serialized)
      localStorage.setItem(WORLD_STORAGE_KEY, serialized)
    } catch (error) {
      setStatus(statusElement, 'error', `Save failed: ${sentence(error.message)} Your previous saved world was not changed.`)
      return false
    }

    const counts = refreshObjectCount('quiet')
    const savedAt = new Date(snapshot.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    setStatus(statusElement, 'success', `Saved locally at ${savedAt} — ${formatCount(counts.topLevel, counts.total)}.`)
    return true
  }

  function loadWorld({ automatic = false } = {}) {
    let raw
    try {
      raw = localStorage.getItem(WORLD_STORAGE_KEY)
    } catch (error) {
      setStatus(statusElement, 'error', `Could not read browser storage: ${sentence(error.message)}`)
      return false
    }
    if (!raw) {
      if (!automatic) setStatus(statusElement, 'warning', 'No saved world found in this browser. Use Save World first.')
      return false
    }

    let parsed
    try {
      parsed = parseWorldSnapshot(raw)
    } catch (error) {
      const prefix = automatic ? 'Saved world could not be restored' : 'Load failed'
      setStatus(statusElement, 'error', `${prefix}: ${sentence(error.message)} Current scene was not changed. Clear Saved World to recover.`)
      return false
    }

    replaceWorldObjects(parsed.objects)
    const prefix = automatic ? 'Restored saved world' : 'Loaded saved world'
    setStatus(statusElement, 'success', `${prefix} — ${formatCount(parsed.objects.length, parsed.objectCount)}.`)
    return true
  }

  function clearSavedWorld() {
    try {
      localStorage.removeItem(WORLD_STORAGE_KEY)
    } catch (error) {
      setStatus(statusElement, 'error', `Could not clear browser storage: ${sentence(error.message)}`)
      return false
    }
    setStatus(statusElement, 'success', 'Saved world cleared from this browser. The current scene is unchanged.')
    return true
  }

  function exportWorld() {
    const exportScene = new THREE.Scene()
    exportScene.name = 'Vibe Draw World'
    for (const object of worldRoot.children) {
      exportScene.add(object.clone(true))
    }
    if (exportScene.children.length === 0) {
      setStatus(statusElement, 'warning', 'Nothing to export. Add an object to the world first.')
      return
    }

    setStatus(statusElement, 'neutral', 'Preparing glTF export…')
    const exporter = new GLTFExporter()
    exporter.parse(
      exportScene,
      (result) => {
        try {
          const output = JSON.stringify(result)
          const blob = new Blob([output], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = 'scene.gltf'
          link.style.display = 'none'
          document.body.appendChild(link)
          link.click()
          link.remove()
          setTimeout(() => URL.revokeObjectURL(url), 5000)
          setStatus(statusElement, 'success', `Exported scene.gltf — ${formatCount(worldRoot.children.length, countNodes(worldRoot.children))}.`)
        } catch (error) {
          setStatus(statusElement, 'error', `Export failed: ${error.message}`)
        }
      },
      (error) => {
        setStatus(statusElement, 'error', `Export failed: ${error?.message || 'The scene could not be converted to glTF.'}`)
      },
      { binary: false },
    )
  }

  function pointerPosition(event) {
    const rect = renderer.domElement.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
  }

  function handlePointerDown(event) {
    if (event.button !== 0 || transform.dragging) return
    pointerStart = { x: event.clientX, y: event.clientY }
  }

  function handlePointerUp(event) {
    if (!pointerStart || event.button !== 0 || transform.dragging) return
    const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y)
    pointerStart = null
    if (moved > 6) return
    pointerPosition(event)
    raycaster.setFromCamera(pointer, camera)
    const intersections = raycaster.intersectObjects(worldRoot.children, true)
    if (intersections.length === 0) {
      setSelection(null)
      return
    }
    const topLevel = topLevelAncestor(intersections[0].object, worldRoot)
    if (topLevel) setSelection(topLevel)
  }

  function handleKeyDown(event) {
    const target = event.target
    if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedObject) {
      event.preventDefault()
      deleteSelected()
    }
    if (event.key === 'Escape') setSelection(null)
  }

  function deleteSelected() {
    if (!selectedObject) return
    const name = selectedObject.userData?.name || selectedObject.name || 'Object'
    worldRoot.remove(selectedObject)
    setSelection(null)
    refreshObjectCount()
    setStatus(statusElement, 'success', `Removed “${name}”. Save World to keep this change.`)
  }

  function setTransformMode(nextMode) {
    mode = nextMode
    transform.setMode(mode)
    document.querySelectorAll('[data-transform-mode]').forEach((button) => {
      button.classList.toggle('active', button.dataset.transformMode === mode)
    })
    setStatus(statusElement, 'neutral', `${mode[0].toUpperCase()}${mode.slice(1)} mode active${selectedObject ? ` for “${selectedObject.userData?.name || selectedObject.name}”` : '. Select an object to edit it.'}`)
  }

  function spawnPrimitive(type) {
    const names = {
      cube: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus',
      icosahedron: 'Crystal', capsule: 'Capsule',
    }
    const palette = ['#4f86f7', '#ff7a59', '#17b8a6', '#f3bd45', '#a96cff', '#58c6ec']
    const index = worldRoot.children.length
    const angle = index * 2.39996
    const radius = 2.3 + (index % 3) * 0.8
    const colors = { torus: '#f3bd45', icosahedron: '#a96cff', sphere: '#17b8a6' }
    const object = makePrimitive(type, {
      color: colors[type] || palette[index % palette.length],
      material: { roughness: 0.36, metalness: 0.16 },
      position: [Math.cos(angle) * radius, type === 'torus' ? 1.15 : 0.7, Math.sin(angle) * radius],
      rotation: type === 'torus' ? [Math.PI / 2, 0.2, 0] : [0.1, angle, 0],
    })
    if (type === 'capsule') object.position.y = 0.9
    markObject(object, `${names[type] || 'Object'} ${worldRoot.children.length + 1}`, 'mesh')
    worldRoot.add(object)
    setSelection(object)
    refreshObjectCount()
    setStatus(statusElement, 'success', `Added “${object.userData.name}”. Save World to keep it.`)
    return object
  }

  function spawnGroup() {
    const group = new THREE.Group()
    markObject(group, `Sculpture ${worldRoot.children.length + 1}`, 'group')
    const index = worldRoot.children.length
    const angle = index * 2.39996
    group.position.set(Math.cos(angle) * 3.4, 0, Math.sin(angle) * 3.4)
    group.rotation.y = -angle * 0.65

    const base = makePrimitive('cylinder', {
      color: '#30445d',
      material: { roughness: 0.42, metalness: 0.3 },
      position: [0, 0.12, 0],
      scale: [1.32, 0.24, 1.32],
    })
    markObject(base, 'Group Base', 'mesh')
    const body = makePrimitive(index % 2 ? 'dodecahedron' : 'icosahedron', {
      color: index % 2 ? '#58c6ec' : '#ff8a65',
      material: { roughness: 0.32, metalness: 0.22, flatShading: true },
      position: [0, 0.9, 0],
      rotation: [0.16, 0.42, 0.08],
      scale: [1.12, 1.12, 1.12],
    })
    markObject(body, 'Group Form', 'mesh')
    const accent = makePrimitive('sphere', {
      color: '#f7d65d',
      position: [0.72, 1.38, 0.1],
      scale: [0.38, 0.38, 0.38],
    })
    markObject(accent, 'Group Accent', 'mesh')
    group.add(base, body, accent)

    worldRoot.add(group)
    setSelection(group)
    refreshObjectCount()
    setStatus(statusElement, 'success', `Added “${group.userData.name}” with 3 child meshes. Save World to keep it.`)
    return group
  }

  function addSketchModel(drawing = {}) {
    const strokes = drawing.strokes || []
    const group = new THREE.Group()
    markObject(group, strokes.length ? 'Sketch Study' : 'Imagined Object', 'group')

    const fallbackColors = ['#4f86f7', '#ff7a59', '#17b8a6', '#f3bd45', '#a96cff']
    const strokeColors = [...new Set(strokes.map((stroke) => stroke.color).filter(Boolean))]
    const colors = strokeColors.length ? strokeColors : fallbackColors
    const count = Math.min(5, Math.max(3, Math.ceil(strokes.length / 2) || 4))
    const shapes = ['icosahedron', 'torus', 'sphere', 'cube', 'capsule']
    for (let index = 0; index < count; index += 1) {
      const type = shapes[index % shapes.length]
      const mesh = makePrimitive(type, {
        color: colors[index % colors.length],
        material: { roughness: 0.36, metalness: 0.14, flatShading: type === 'icosahedron' },
        position: [(index - (count - 1) / 2) * 1.12, 0.65 + (index % 2) * 0.42, (index % 2 ? -1 : 1) * 0.3],
        rotation: [0.15, index * 0.56, index % 2 ? -0.18 : 0.12],
        scale: type === 'torus' ? [1.2, 1.2, 1.2] : [0.92, 0.92, 0.92],
      })
      markObject(mesh, `Sketch Part ${index + 1}`, 'mesh')
      group.add(mesh)
    }

    group.position.set(0, 0, 2.5)
    group.rotation.y = 0.2
    worldRoot.add(group)
    setSelection(group)
    refreshObjectCount()
    setStatus(statusElement, 'success', `3D model added from your sketch — ${formatCount(worldRoot.children.length, countNodes(worldRoot.children))}. Save World to keep it.`)
    return group
  }

  function resize() {
    const width = host.clientWidth || 1
    const height = host.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(host)
  resize()

  function animate() {
    if (disposed) return
    requestAnimationFrame(animate)
    orbit.update()
    if (selectionHelper && selectedObject) selectionHelper.update()
    renderer.render(scene, camera)
  }
  animate()

  renderer.domElement.addEventListener('pointerdown', handlePointerDown)
  renderer.domElement.addEventListener('pointerup', handlePointerUp)
  window.addEventListener('keydown', handleKeyDown)

  function loadAutomaticSnapshot() {
    let raw
    try {
      raw = localStorage.getItem(WORLD_STORAGE_KEY)
    } catch (error) {
      setStatus(statusElement, 'error', `Browser storage is unavailable: ${sentence(error.message)}`)
      return
    }
    if (!raw) {
      refreshObjectCount()
      return
    }
    loadWorld({ automatic: true })
  }
  loadAutomaticSnapshot()

  return {
    saveWorld,
    loadWorld,
    clearSavedWorld,
    exportWorld,
    deleteSelected,
    setTransformMode,
    spawnPrimitive,
    spawnGroup,
    addSketchModel,
    addObject(object) {
      if (!(object instanceof THREE.Object3D)) throw new Error('Only Three.js Object3D instances can be added')
      worldRoot.add(object)
      setSelection(object)
      refreshObjectCount()
      return object
    },
    clearScene() {
      clearCurrentWorld()
      setStatus(statusElement, 'success', 'Current scene cleared. Saved storage was not changed.')
    },
    resize,
    getObjects: () => worldRoot.children.slice(),
    getSelection: () => selectedObject,
    getSnapshot: () => serializeWorld(worldRoot.children.slice()),
    destroy() {
      disposed = true
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      renderer.domElement.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('keydown', handleKeyDown)
      renderer.dispose()
    },
    colors: COLORS,
    mode: () => mode,
  }
}

