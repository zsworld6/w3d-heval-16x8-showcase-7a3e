import { createWorldView, WORLD_STORAGE_KEY } from './world.js'
import { parseWorldSnapshot } from './world-serialization.js'

const SKETCH_STORAGE_KEY = 'vibe-draw-sketch-v1'
const VIEW_STORAGE_KEY = 'vibe-draw-active-view'

const tab2D = document.getElementById('tab-2d')
const tab3D = document.getElementById('tab-3d')
const view2D = document.getElementById('view-2d')
const view3D = document.getElementById('view-3d')

const canvas = document.getElementById('sketch-canvas')
const canvasWrap = canvas.parentElement
const ctx = canvas.getContext('2d')
const welcome = document.getElementById('canvas-welcome')
const sketchToastElement = document.getElementById('sketch-toast')
const undoButton = document.getElementById('undo-sketch')
const brushSizeInput = document.getElementById('brush-size')
const autoDrawButton = document.getElementById('auto-draw')
const make3DButton = document.getElementById('make-3d')
const improveButton = document.getElementById('improve-drawing')

const statusElement = document.getElementById('world-status')
const worldHost = document.getElementById('world-canvas-host')

const world = createWorldView({ host: worldHost, statusElement })

let activeTab = '2d'
let tool = 'pen'
let color = '#182431'
let brushSize = 5
let strokes = []
let currentStroke = null
let selectedStroke = null
let selectedStrokeStart = null
let dragStart = null
let erasing = false
let autoDrawEnabled = false
let autoDrawTimer = null
let toastTimer = null
let resizeFrame = null

function setSketchToast(message, duration = 2400) {
  if (!sketchToastElement) return
  sketchToastElement.textContent = message
  sketchToastElement.classList.add('is-visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => sketchToastElement.classList.remove('is-visible'), duration)
}

function loadSketch() {
  try {
    const raw = localStorage.getItem(SKETCH_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return
    const valid = parsed.filter((stroke) => {
      if (!stroke || typeof stroke.color !== 'string' || !Number.isFinite(stroke.size)) return false
      if (!['pen', 'rect', 'ellipse'].includes(stroke.tool)) return false
      if (stroke.tool === 'pen') return Array.isArray(stroke.points) && stroke.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
      return ['x', 'y', 'w', 'h'].every((key) => Number.isFinite(stroke[key]))
    })
    strokes = valid.slice(-500).map((stroke) => stroke.tool === 'pen'
      ? { title: stroke.title, tool: stroke.tool, color: stroke.color, size: stroke.size, improved: !!stroke.improved, points: stroke.points.map(({ x, y }) => ({ x, y })) }
      : { tool: stroke.tool, color: stroke.color, size: stroke.size, improved: !!stroke.improved, x: stroke.x, y: stroke.y, w: stroke.w, h: stroke.h })
    updateWelcomeVisibility()
  } catch {
    strokes = []
  }
}

function saveSketch() {
  try {
    localStorage.setItem(SKETCH_STORAGE_KEY, JSON.stringify(strokes.slice(-500)))
  } catch {
    // Sketch persistence is a convenience; the world snapshot remains independent.
  }
}

function updateWelcomeVisibility() {
  welcome?.classList.toggle('is-hidden', strokes.length > 0)
}

function resizeSketchCanvas() {
  if (!canvas) return
  const rect = canvasWrap.getBoundingClientRect()
  const width = Math.max(1, Math.round(rect.width))
  const height = Math.max(1, Math.round(rect.height))
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  redrawSketch()
}

function drawDotGrid(width, height) {
  ctx.fillStyle = '#fbfaf6'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = 'rgba(34, 48, 61, 0.105)'
  const spacing = 26
  for (let y = spacing / 2; y < height; y += spacing) {
    for (let x = spacing / 2; x < width; x += spacing) {
      ctx.beginPath()
      ctx.arc(x, y, 0.85, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function pathForPen(stroke) {
  ctx.beginPath()
  const points = stroke.points
  if (points.length === 0) return
  if (points.length === 1) {
    ctx.moveTo(points[0].x, points[0].y)
    return
  }
  ctx.moveTo(points[0].x, points[0].y)
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index]
    const next = points[index + 1]
    const midX = (current.x + next.x) / 2
    const midY = (current.y + next.y) / 2
    ctx.quadraticCurveTo(current.x, current.y, midX, midY)
  }
  const last = points[points.length - 1]
  ctx.lineTo(last.x, last.y)
}

function drawStroke(stroke) {
  ctx.save()
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (stroke.improved) {
    ctx.shadowColor = stroke.color
    ctx.shadowBlur = 10
    ctx.globalAlpha = 0.96
  }
  if (stroke.tool === 'pen') {
    pathForPen(stroke)
    ctx.stroke()
    if (stroke.points.length === 1) {
      ctx.beginPath()
      ctx.arc(stroke.points[0].x, stroke.points[0].y, Math.max(1, stroke.size / 2), 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (stroke.tool === 'rect') {
    ctx.strokeRect(stroke.x, stroke.y, stroke.w, stroke.h)
  } else if (stroke.tool === 'ellipse') {
    ctx.beginPath()
    ctx.ellipse(stroke.x + stroke.w / 2, stroke.y + stroke.h / 2, Math.abs(stroke.w / 2), Math.abs(stroke.h / 2), 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

function drawSelection(stroke) {
  ctx.save()
  ctx.strokeStyle = 'rgba(23, 105, 255, 0.8)'
  ctx.lineWidth = 1
  ctx.setLineDash([5, 4])
  const bounds = strokeBounds(stroke)
  const padding = 7
  ctx.strokeRect(bounds.x - padding, bounds.y - padding, bounds.w + padding * 2, bounds.h + padding * 2)
  ctx.restore()
}

function redrawSketch() {
  if (!ctx) return
  const rect = canvasWrap.getBoundingClientRect()
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  ctx.clearRect(0, 0, width, height)
  drawDotGrid(width, height)
  for (const stroke of strokes) drawStroke(stroke)
  if (currentStroke) drawStroke(currentStroke)
  if (tool === 'select' && selectedStroke) drawSelection(selectedStroke)
}

function strokeBounds(stroke) {
  if (stroke.tool === 'pen') {
    const xs = stroke.points.map((point) => point.x)
    const ys = stroke.points.map((point) => point.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }
  return {
    x: Math.min(stroke.x, stroke.x + stroke.w),
    y: Math.min(stroke.y, stroke.y + stroke.h),
    w: Math.abs(stroke.w),
    h: Math.abs(stroke.h),
  }
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const lengthSq = (bx - ax) ** 2 + (by - ay) ** 2
  if (lengthSq === 0) return Math.hypot(px - ax, py - ay)
  let t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lengthSq
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay)))
}

function strokeContains(stroke, x, y, tolerance = 8) {
  if (stroke.tool === 'pen') {
    if (stroke.points.length === 1) return Math.hypot(x - stroke.points[0].x, y - stroke.points[0].y) <= stroke.size + tolerance
    for (let index = 1; index < stroke.points.length; index += 1) {
      const previous = stroke.points[index - 1]
      const current = stroke.points[index]
      if (distanceToSegment(x, y, previous.x, previous.y, current.x, current.y) <= stroke.size + tolerance) return true
    }
    return false
  }
  const bounds = strokeBounds(stroke)
  if (x < bounds.x - tolerance || x > bounds.x + bounds.w + tolerance || y < bounds.y - tolerance || y > bounds.y + bounds.h + tolerance) return false
  return true
}

function eraseAt(x, y) {
  const before = strokes.length
  strokes = strokes.filter((stroke) => !strokeContains(stroke, x, y, 12))
  if (strokes.length !== before) {
    selectedStroke = null
    updateWelcomeVisibility()
    saveSketch()
    redrawSketch()
  }
}

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function handleCanvasPointerDown(event) {
  if (event.button !== 0) return
  event.preventDefault()
  canvas.setPointerCapture?.(event.pointerId)
  const point = canvasPoint(event)
  dragStart = point

  if (tool === 'eraser') {
    erasing = true
    eraseAt(point.x, point.y)
    return
  }

  if (tool === 'select') {
    selectedStroke = null
    for (let index = strokes.length - 1; index >= 0; index -= 1) {
      if (strokeContains(strokes[index], point.x, point.y, 5)) {
        selectedStroke = strokes[index]
        selectedStrokeStart = JSON.parse(JSON.stringify(selectedStroke))
        break
      }
    }
    redrawSketch()
    return
  }

  if (tool === 'pen') {
    currentStroke = { tool: 'pen', color, size: brushSize, points: [point], improved: false }
  } else {
    currentStroke = { tool, color, size: brushSize, x: point.x, y: point.y, w: 0, h: 0, improved: false }
  }
  updateWelcomeVisibility()
  redrawSketch()
}

function handleCanvasPointerMove(event) {
  const point = canvasPoint(event)

  if (erasing) {
    eraseAt(point.x, point.y)
    return
  }

  if (tool === 'select' && selectedStroke && selectedStrokeStart && dragStart) {
    const dx = point.x - dragStart.x
    const dy = point.y - dragStart.y
    if (selectedStroke.tool === 'pen') {
      selectedStroke.points = selectedStrokeStart.points.map((original) => ({ x: original.x + dx, y: original.y + dy }))
    } else {
      selectedStroke.x = selectedStrokeStart.x + dx
      selectedStroke.y = selectedStrokeStart.y + dy
    }
    redrawSketch()
    return
  }

  if (!currentStroke) return
  if (currentStroke.tool === 'pen') {
    const last = currentStroke.points[currentStroke.points.length - 1]
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 1.3) currentStroke.points.push(point)
  } else {
    currentStroke.w = point.x - currentStroke.x
    currentStroke.h = point.y - currentStroke.y
  }
  redrawSketch()
}

function handleCanvasPointerUp(event) {
  if (erasing) {
    erasing = false
    dragStart = null
    return
  }

  if (tool === 'select' && selectedStroke) {
    saveSketch()
    selectedStrokeStart = null
    dragStart = null
    return
  }

  if (!currentStroke) {
    dragStart = null
    return
  }

  if (currentStroke.tool !== 'pen') {
    currentStroke.x = Math.min(currentStroke.x, currentStroke.x + currentStroke.w)
    currentStroke.y = Math.min(currentStroke.y, currentStroke.y + currentStroke.h)
    currentStroke.w = Math.abs(currentStroke.w)
    currentStroke.h = Math.abs(currentStroke.h)
    if (currentStroke.w < 2 && currentStroke.h < 2) {
      currentStroke = null
      dragStart = null
      redrawSketch()
      return
    }
  }
  strokes.push(currentStroke)
  currentStroke = null
  dragStart = null
  updateWelcomeVisibility()
  saveSketch()
  redrawSketch()
  scheduleAutoDraw()
  void event
}

function cancelCanvasPointer() {
  erasing = false
  currentStroke = null
  selectedStrokeStart = null
  dragStart = null
  redrawSketch()
}

function selectTool(nextTool) {
  tool = nextTool
  document.body.dataset.sketchTool = tool
  document.querySelectorAll('[data-tool]').forEach((button) => button.classList.toggle('is-active', button.dataset.tool === tool))
  if (tool !== 'select') selectedStroke = null
  redrawSketch()
}

function setColor(nextColor) {
  color = nextColor
  document.querySelectorAll('.swatch').forEach((button) => button.classList.toggle('is-active', button.dataset.color === color))
}

function undoSketch() {
  if (strokes.length === 0) {
    setSketchToast('Nothing to undo yet.')
    return
  }
  strokes.pop()
  selectedStroke = null
  updateWelcomeVisibility()
  saveSketch()
  redrawSketch()
  setSketchToast('Last mark undone.')
}

function setAutoDraw(enabled) {
  autoDrawEnabled = enabled
  autoDrawButton?.setAttribute('aria-pressed', String(enabled))
  if (!enabled) clearTimeout(autoDrawTimer)
  setSketchToast(enabled ? 'Auto Draw on — make a mark and pause. It will build a model locally.' : 'Auto Draw off.')
}

function scheduleAutoDraw() {
  clearTimeout(autoDrawTimer)
  if (!autoDrawEnabled || strokes.length === 0) return
  autoDrawTimer = setTimeout(() => {
    if (!autoDrawEnabled) return
    world.addSketchModel({ strokes })
    setAutoDraw(false)
    setSketchToast('Auto Draw added a model to your 3D World.')
  }, 1800)
}

function make3D() {
  const sketchData = { strokes: strokes.map((stroke) => ({ ...stroke })) }
  world.addSketchModel(sketchData)
  setActiveTab('3d')
  setSketchToast(strokes.length ? 'Your sketch is now editable geometry in the 3D World.' : 'A starter study was added. Draw a sketch to shape the next one.')
}

function improveDrawing() {
  if (strokes.length === 0) {
    setSketchToast('Draw a few marks first, then Improve will clean up the linework.')
    return
  }
  strokes = strokes.map((stroke) => ({ ...stroke, improved: true }))
  saveSketch()
  redrawSketch()
  setSketchToast('Linework polished locally. Ready for 3D.')
}

function setActiveTab(nextTab) {
  activeTab = nextTab
  const is2D = nextTab === '2d'
  tab2D?.classList.toggle('is-active', is2D)
  tab3D?.classList.toggle('is-active', !is2D)
  tab2D?.setAttribute('aria-selected', String(is2D))
  tab3D?.setAttribute('aria-selected', String(!is2D))
  tab2D?.setAttribute('tabindex', is2D ? '0' : '-1')
  tab3D?.setAttribute('tabindex', is2D ? '-1' : '0')
  view2D?.classList.toggle('is-active', is2D)
  view3D?.classList.toggle('is-active', !is2D)
  document.body.dataset.activeView = nextTab
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, nextTab)
  } catch {
    // The active-tab hint is optional.
  }
  if (is2D) {
    requestAnimationFrame(resizeSketchCanvas)
  } else {
    requestAnimationFrame(() => world.resize())
  }
}

function handleTabKeydown(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  const next = activeTab === '2d' ? '3d' : '2d'
  setActiveTab(next)
  const nextTab = next === '2d' ? tab2D : tab3D
  nextTab?.focus()
}

tab2D?.addEventListener('click', () => setActiveTab('2d'))
tab3D?.addEventListener('click', () => setActiveTab('3d'))
tab2D?.addEventListener('keydown', handleTabKeydown)
tab3D?.addEventListener('keydown', handleTabKeydown)

canvas?.addEventListener('pointerdown', handleCanvasPointerDown)
canvas?.addEventListener('pointermove', handleCanvasPointerMove)
canvas?.addEventListener('pointerup', handleCanvasPointerUp)
canvas?.addEventListener('pointercancel', cancelCanvasPointer)
canvas?.addEventListener('pointerleave', (event) => {
  if (event.buttons === 0) return
  if (currentStroke) handleCanvasPointerUp(event)
})

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.addEventListener('click', () => selectTool(button.dataset.tool))
})
document.querySelectorAll('[data-color]').forEach((button) => {
  button.addEventListener('click', () => setColor(button.dataset.color))
})
document.querySelectorAll('[data-add-primitive]').forEach((button) => {
  button.addEventListener('click', () => world.spawnPrimitive(button.dataset.addPrimitive))
})
document.querySelector('[data-add-group]')?.addEventListener('click', () => world.spawnGroup())
document.getElementById('btn-save-world')?.addEventListener('click', () => world.saveWorld())
document.getElementById('btn-load-world')?.addEventListener('click', () => world.loadWorld())
document.getElementById('btn-clear-world')?.addEventListener('click', () => world.clearSavedWorld())
document.getElementById('export-scene')?.addEventListener('click', () => world.exportWorld())
document.getElementById('delete-selected')?.addEventListener('click', () => world.deleteSelected())
document.querySelectorAll('[data-transform-mode]').forEach((button) => {
  button.addEventListener('click', () => world.setTransformMode(button.dataset.transformMode))
})

undoButton?.addEventListener('click', undoSketch)
autoDrawButton?.addEventListener('click', () => setAutoDraw(!autoDrawEnabled))
make3DButton?.addEventListener('click', make3D)
improveButton?.addEventListener('click', improveDrawing)
brushSizeInput?.addEventListener('input', () => {
  brushSize = Number(brushSizeInput.value) || 5
})

window.addEventListener('keydown', (event) => {
  const target = event.target
  if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
  if (activeTab !== '2d') return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    undoSketch()
    return
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const shortcuts = { v: 'select', p: 'pen', r: 'rect', o: 'ellipse', e: 'eraser' }
  const nextTool = shortcuts[event.key.toLowerCase()]
  if (nextTool) selectTool(nextTool)
})

window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(() => {
    resizeSketchCanvas()
    world.resize()
  })
})

window.VibeDraw = {
  storageKey: WORLD_STORAGE_KEY,
  sketchStorageKey: SKETCH_STORAGE_KEY,
  world,
  getSnapshot: () => world.getSnapshot(),
  getSnapshotText: () => JSON.stringify(world.getSnapshot()),
  validateSnapshot: (raw) => parseWorldSnapshot(raw),
  setActiveTab,
}
window.__vibeDraw = window.VibeDraw

selectTool('pen')
setColor(color)
loadSketch()
resizeSketchCanvas()
let restoredView = '2d'
try {
  restoredView = sessionStorage.getItem(VIEW_STORAGE_KEY) === '3d' ? '3d' : '2d'
} catch {
  restoredView = '2d'
}
setActiveTab(restoredView)

