import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { serializeWorld, deserializeWorld, storageKey } from './persistence.js'
import { starterWorld, part, pine } from './island.js'
import { icon } from './icons.js'

const find = (selector) => document.querySelector(selector)
const view = find('#view')
const renderer = new T.WebGLRenderer({ canvas: view, alpha: true, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const scene = new T.Scene()
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 150)
camera.position.set(7.6, 7.6, 15)
const orbit = new OrbitControls(camera, view)
orbit.target.y = 0.82
orbit.minZoom = 0.25
orbit.maxZoom = 6
orbit.update()
orbit.saveState()
const transform = new TransformControls(camera, view)
transform.setSize(0.75)
transform.addEventListener('dragging-changed', (event) => (orbit.enabled = !event.value))
const sun = new T.DirectionalLight(0xffefd7, 2.38)
sun.position.set(-5, 10, 6)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 })
sun.shadow.normalBias = 0.018
sun.shadow.bias = -0.00025
const rim = new T.DirectionalLight(0xfff6df, 1.3)
rim.position.set(4, 4, -6)
export const world = new T.Group()
scene.add(world, sun, rim, new T.HemisphereLight(0xfffaff, 0xffdbdf, 1.65), transform)
const mobile = matchMedia('(max-width:760px)')
const panel = find('.scene')
const axes = ['Y', 'X', 'Z'].map((key, index) => ({
  direction: new T.Vector3(Number(key === 'X'), Number(key === 'Y'), Number(key === 'Z')),
  line: document.querySelectorAll('.axes path')[index],
  circle: document.querySelectorAll('.axes circle')[index + 1],
  label: document.querySelectorAll('.axes text')[index],
}))
function orientAxes() {
  const rotation = camera.quaternion.clone().invert()
  for (const axis of axes) {
    const point = axis.direction.clone().applyQuaternion(rotation)
    const left = 45 + point.x * 37,
      top = 45 - point.y * 37
    axis.line.setAttribute('d', `M45 45L${left} ${top}`)
    axis.circle.setAttribute('cx', left)
    axis.circle.setAttribute('cy', top)
    axis.label.setAttribute('x', left)
    axis.label.setAttribute('y', top + 4)
  }
}
let pending = false
function render() {
  if (pending) return
  pending = true
  requestAnimationFrame(() => {
    pending = false
    find('output').value = `${Math.round(camera.zoom * 100)}%`
    orientAxes()
    renderer.render(scene, camera)
  })
}
function resize() {
  if (view.parentElement.hidden) return
  const width = view.clientWidth,
    height = view.clientHeight
  const side = mobile.matches ? 0 : panel.offsetWidth - 58
  const bottom = mobile.matches ? 230 : 0
  const size = Math.max(
    0.1,
    Math.min(
      (height - bottom - (mobile.matches ? 60 : 0)) / 10.1,
      (width - side) / (mobile.matches ? 8.3 : 9.6),
    ),
  )
  camera.left = -(width - side) / 2 / size
  camera.right = (width + side) / 2 / size
  camera.top = (height - bottom + (mobile.matches ? 60 : 0)) / 2 / size
  camera.bottom = camera.top - height / size
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
  render()
}
window.addEventListener('resize', resize)
orbit.addEventListener('change', render)
transform.addEventListener('change', render)
transform.addEventListener('objectChange', dirty)
for (const direction of ['plus', 'minus'])
  find('#' + direction).onclick = () => {
    camera.zoom = T.MathUtils.clamp(
      camera.zoom + (direction === 'plus' ? 0.1 : -0.1),
      orbit.minZoom,
      orbit.maxZoom,
    )
    camera.updateProjectionMatrix()
    render()
  }
find('#reset').onclick = () => orbit.reset()

let selected = null,
  mode = 'select'
function status(message, kind = '') {
  find('#status').textContent = message
  find('#status').className = kind
}
function dirty() {
  status('Unsaved changes', 'dirty')
  render()
}
function setMode(next) {
  mode = next
  document
    .querySelectorAll('[data-mode]')
    .forEach((button) => button.setAttribute('aria-pressed', button.dataset.mode === mode))
  transform.detach()
  if (selected?.visible && mode !== 'select') {
    transform.setMode(mode)
    transform.attach(selected)
  }
  render()
}
function select(node) {
  selected = node
  find('#copy').disabled = find('#delete').disabled = !node
  setMode(mode)
  listObjects()
}
const symbols = new Map([
  ['Cozy cabin', 'house'],
  ['Pine trees', 'tree'],
  ['Pine tree', 'tree'],
  ['Garden', 'flower'],
  ['Floating island', 'land'],
])
function listObjects() {
  const list = find('#objects')
  list.replaceChildren()
  find('small').textContent = world.children.length
  for (const node of world.children) {
    const row = document.createElement('div')
    row.className = 'row' + (node === selected ? ' active' : '')
    const symbol = symbols.get(node.name) || 'cube'
    const name = node.name || node.type
    row.innerHTML = `<button><span class="${symbol}">${icon(symbol)}</span><b></b></button><button>${icon(node.visible ? 'eye' : 'hidden')}</button>`
    row.querySelector('b').textContent = name
    row.firstChild.onclick = () => select(selected === node ? null : node)
    row.lastChild.title = (node.visible ? 'Hide ' : 'Show ') + name
    row.lastChild.onclick = () => {
      node.visible = !node.visible
      select(selected)
      dirty()
    }
    list.append(row)
  }
}
function collapse(closed) {
  panel.classList.toggle('closed', closed)
  find('#toggle').setAttribute('aria-expanded', !closed)
}
collapse(mobile.matches)
mobile.onchange = () => collapse(mobile.matches)
find('#toggle').onclick = () => collapse(!panel.classList.contains('closed'))
document
  .querySelectorAll('[data-mode]')
  .forEach((button) => (button.onclick = () => setMode(button.dataset.mode)))
const ray = new T.Raycaster()
let start
view.addEventListener('pointerdown', (event) => {
  start = event.button === 0 && !transform.dragging ? [event.clientX, event.clientY] : null
})
view.addEventListener('pointerup', (event) => {
  if (!start || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 4) return
  start = null
  const rect = view.getBoundingClientRect()
  ray.setFromCamera(
    { x: (2 * event.offsetX) / rect.width - 1, y: 1 - (2 * event.offsetY) / rect.height },
    camera,
  )
  let node = ray.intersectObjects(world.children.filter((item) => item.visible))[0]?.object
  while (node && node.parent !== world) node = node.parent
  select(node || null)
})
function dispose(node) {
  node.traverse((child) => {
    child.geometry?.dispose()
    for (const material of [child.material].flat()) material?.dispose()
  })
}
function add(node) {
  world.add(node)
  setMode('translate')
  select(node)
  find('#objects').scrollTop = find('#objects').scrollHeight
  dirty()
  if (mobile.matches) collapse(true)
}
find('#copy').onclick = () => {
  try {
    const copy = selected.clone()
    if (copy.userData.id === selected.uuid) copy.userData.id = copy.uuid
    copy.position.x += 0.65
    copy.name += ' copy'
    add(copy)
  } catch {
    status('Cannot duplicate object', 'error')
  }
}
find('#delete').onclick = () => {
  world.remove(selected)
  dispose(selected)
  select(null)
  dirty()
}
const dialog = find('dialog')
find('#add').onclick = () => dialog.showModal()
find('.heading button').onclick = () => dialog.close()
const choices = {
  Cube: () => new T.BoxGeometry(),
  Sphere: () => new T.SphereGeometry(0.55),
  Cone: () => new T.ConeGeometry(0.6, 1.25, 12),
  Cylinder: () => new T.CylinderGeometry(0.5, 0.5, 1.1, 16),
  Torus: () => new T.TorusGeometry(0.45, 0.17),
  'Pine tree': null,
}
for (const [name, create] of Object.entries(choices)) {
  const button = document.createElement('button')
  button.innerHTML = icon(!create ? 'tree' : name === 'Sphere' ? 'sphere' : 'cube') + name
  button.onclick = () => {
    const node = create ? part(null, create(), 0x8855ff, 0.5, 0.75, 2) : pine(null, 0.5, 2, 0.65)
    node.name = name
    node.userData = { isUserCreated: true, id: node.uuid, name }
    add(node)
    dialog.close()
  }
  find('#choices').append(button)
}
find('#run').onclick = () => {
  try {
    const node = new Function('THREE', find('textarea').value)(T)
    if (!(node instanceof T.Object3D)) throw new Error('Return a Three.js object')
    if (!node.name) node.name = typeof node.userData.name === 'string' ? node.userData.name : node.type
    add(node)
    find('dialog p').textContent = ''
    dialog.close()
  } catch (error) {
    find('dialog p').textContent = error.message
  }
}
window.addEventListener('keydown', (event) => {
  if (dialog.open || view.parentElement.hidden || event.ctrlKey || event.metaKey) return
  const next = { v: 'select', g: 'translate', r: 'rotate', s: 'scale' }[event.key.toLowerCase()]
  if (next) setMode(next)
  if (event.key === 'Delete') find('#delete').click()
  if (event.key === 'Escape') select(null)
})

find('#save').onclick = () => {
  try {
    const text = serializeWorld(world.children)
    localStorage.setItem(storageKey, text)
    status('World saved locally', 'ok')
  } catch (error) {
    status('Save failed: ' + error.message, 'error')
  }
}
function load(auto = false) {
  let nodes
  try {
    const text = localStorage.getItem(storageKey)
    if (text === null) status('No saved world yet')
    else {
      nodes = deserializeWorld(text)
      status(auto ? 'World restored' : 'World loaded', 'ok')
    }
  } catch (error) {
    status(
      error instanceof DOMException
        ? 'Local storage unavailable'
        : 'Invalid saved world. Clear or save again.',
      'error',
    )
  }
  if (!nodes && !auto) return
  transform.detach()
  for (const node of world.children) dispose(node)
  world.clear()
  for (const node of nodes || starterWorld()) world.add(node)
  select(null)
  setMode('select')
}
find('#load').onclick = () => load()
find('#clear').onclick = () => {
  try {
    localStorage.removeItem(storageKey)
    status('Saved world cleared', 'ok')
  } catch {
    status('Could not clear storage', 'error')
  }
}
find('#export').onclick = async () => {
  try {
    if (!world.children.length) return status('No objects to export', 'error')
    const output = new T.Scene()
    for (const node of world.children) output.add(node.clone())
    const result = await new GLTFExporter().parseAsync(output, { binary: false })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(result)], { type: 'model/gltf+json' }))
    link.download = 'scene.gltf'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    status('Scene exported', 'ok')
  } catch (error) {
    status('Export failed: ' + error.message, 'error')
  }
}
resize()
load(true)

const paper = find('#paper'),
  brush = paper.getContext('2d')
const strokes = []
function paint() {
  paper.width = paper.clientWidth * devicePixelRatio
  paper.height = paper.clientHeight * devicePixelRatio
  brush.scale(devicePixelRatio, devicePixelRatio)
  brush.lineWidth = 4
  brush.lineJoin = brush.lineCap = 'round'
  for (const stroke of strokes) {
    brush.strokeStyle = stroke.color
    brush.beginPath()
    for (const point of stroke.points) brush.lineTo(...point)
    brush.stroke()
  }
}
paper.onpointerdown = (event) => {
  paper.setPointerCapture(event.pointerId)
  strokes.push({ color: find('input').value, points: [[event.offsetX, event.offsetY]] })
}
paper.onpointermove = (event) => {
  if (!paper.hasPointerCapture(event.pointerId)) return
  strokes.at(-1).points.push([event.offsetX, event.offsetY])
  paint()
}
find('#undo').onclick = () => {
  strokes.pop()
  paint()
}
find('#erase').onclick = () => {
  strokes.length = 0
  paint()
}
function tab(draw) {
  find('main').hidden = draw
  find('#canvasTab').hidden = !draw
  find('#export').disabled = draw
  find('#draw').setAttribute('aria-pressed', draw)
  find('#world').setAttribute('aria-pressed', !draw)
  if (draw) paint()
  else resize()
}
find('#draw').onclick = () => tab(true)
find('#world').onclick = () => tab(false)
window.addEventListener('resize', () => {
  if (!find('#canvasTab').hidden) paint()
})
