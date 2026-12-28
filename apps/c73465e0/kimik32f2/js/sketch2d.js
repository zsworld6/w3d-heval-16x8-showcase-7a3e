import * as THREE from 'three';

export class SketchBoard {
  constructor({ canvas, onMake3D }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onMake3D = onMake3D || (() => {});
    this.strokes = [];
    this.currentStroke = null;
    this.tool = 'pen';
    this.color = '#007bff';
    this.size = 6;
    this.visible = false;
    this.drawing = false;

    this._bindEvents();
    this.resize();
  }

  setVisible(visible) {
    this.visible = visible;
    if (visible) this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = w;
    this.height = h;
    this.redraw();
  }

  _bindEvents() {
    const toLocal = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / Math.max(1, rect.width),
        y: (e.clientY - rect.top) / Math.max(1, rect.height),
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      this.drawing = true;
      try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this.currentStroke = {
        tool: this.tool,
        color: this.color,
        size: this.size,
        points: [toLocal(e)],
      };
      this.strokes.push(this.currentStroke);
      this.redraw();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drawing || !this.currentStroke) return;
      const pt = toLocal(e);
      const pts = this.currentStroke.points;
      const last = pts[pts.length - 1];
      const dx = (pt.x - last.x) * this.width;
      const dy = (pt.y - last.y) * this.height;
      if (Math.hypot(dx, dy) < 2) return;
      pts.push(pt);
      this._drawIncremental(this.currentStroke, last, pt);
    });

    const endStroke = (e) => {
      if (!this.drawing) return;
      this.drawing = false;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this.currentStroke = null;
    };
    this.canvas.addEventListener('pointerup', endStroke);
    this.canvas.addEventListener('pointercancel', endStroke);
  }

  _drawIncremental(stroke, from, to) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.tool === 'eraser' ? '#f8fafc' : stroke.color;
    ctx.lineWidth = stroke.tool === 'eraser' ? stroke.size * 3 : stroke.size;
    ctx.beginPath();
    ctx.moveTo(from.x * this.width, from.y * this.height);
    ctx.lineTo(to.x * this.width, to.y * this.height);
    ctx.stroke();
    ctx.restore();
  }

  _drawStroke(stroke) {
    const ctx = this.ctx;
    const pts = stroke.points;
    if (!pts.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.tool === 'eraser' ? '#f8fafc' : stroke.color;
    ctx.lineWidth = stroke.tool === 'eraser' ? stroke.size * 3 : stroke.size;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * this.width, pts[0].y * this.height);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x * this.width + 0.1, pts[0].y * this.height);
    }
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * this.width, pts[i].y * this.height);
    }
    ctx.stroke();
    ctx.restore();
  }

  redraw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const step = 28;
    for (let x = step; x < this.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = step; y < this.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    ctx.restore();
    for (const stroke of this.strokes) this._drawStroke(stroke);
  }

  setTool(tool) {
    this.tool = tool;
  }

  setColor(color) {
    this.color = color;
    this.tool = 'pen';
  }

  setSize(size) {
    this.size = Number(size) || 6;
  }

  undo() {
    this.strokes.pop();
    this.redraw();
  }

  clear() {
    this.strokes = [];
    this.redraw();
  }

  drawSampleSketch() {
    this.strokes = [];
    const addPath = (pts, color = '#007bff', size = 6) => {
      this.strokes.push({ tool: 'pen', color, size, points: pts.map(([x, y]) => ({ x: 0.5 + x * 0.35, y: 0.52 - y * 0.35 })) });
    };
    addPath([[-0.5, -0.2], [-0.5, 0.35], [0, 0.85], [0.5, 0.35], [0.5, -0.2], [-0.5, -0.2]]);
    addPath([[-0.15, -0.2], [-0.15, 0.2], [0.15, 0.2], [0.15, -0.2]], '#007bff', 5);
    addPath([[-0.7, -0.2], [0.7, -0.2]], '#16a34a', 7);
    this.redraw();
  }

  make3D() {
    const model = this.buildModelFromStrokes();
    if (model) this.onMake3D(model);
    return model;
  }

  buildModelFromStrokes() {
    const segments = [];
    for (const stroke of this.strokes) {
      if (stroke.tool !== 'pen' || stroke.points.length === 0) continue;
      const scale = Math.min(6, 5.5);
      const to3D = (p) => new THREE.Vector3((p.x - 0.5) * scale, (0.62 - p.y) * scale, 0);
      const pts = stroke.points.map(to3D);
      const radius = Math.max(0.03, Math.min(0.22, stroke.size * 0.008));
      let last = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const next = pts[i];
        if (next.distanceTo(last) < 0.06) continue;
        segments.push({ from: last.clone(), to: next.clone(), radius, color: stroke.color });
        last = next;
        if (segments.length >= 320) break;
      }
      if (segments.length >= 320) break;
    }

    if (segments.length === 0) return null;

    const group = new THREE.Group();
    group.name = `Sketch Model ${Date.now().toString(36).slice(-4)}`;
    const up = new THREE.Vector3(0, 1, 0);
    const materialCache = new Map();

    for (const seg of segments) {
      const dir = seg.to.clone().sub(seg.from);
      const length = dir.length();
      if (length < 0.01) continue;
      const mid = seg.from.clone().add(seg.to).multiplyScalar(0.5);
      const geometry = new THREE.CapsuleGeometry(seg.radius, length, 4, 10);
      if (!materialCache.has(seg.color)) {
        materialCache.set(seg.color, new THREE.MeshStandardMaterial({ color: seg.color, roughness: 0.45, metalness: 0.05 }));
      }
      const mesh = new THREE.Mesh(geometry, materialCache.get(seg.color));
      mesh.position.copy(mid);
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      group.add(mesh);
    }

    group.userData = { isUserCreated: true, source: 'sketch' };
    return group;
  }
}
