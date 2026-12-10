/**
 * A small offline sketch pad. Strokes stay in memory; "Make 3D" turns the
 * rough shape into a primitive that is added to the 3D world. No network, no
 * backend - every heuristic below runs locally in the browser.
 */

export const SKETCH_COLORS = ['#1f2937', '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];
export const SKETCH_SIZES = [
  { label: 'S', value: 3 },
  { label: 'M', value: 6 },
  { label: 'L', value: 11 },
];

function chaikin(points, iterations) {
  let current = points;
  for (let pass = 0; pass < iterations; pass += 1) {
    if (current.length < 3) break;
    const next = [current[0]];
    for (let i = 0; i < current.length - 1; i += 1) {
      const a = current[i];
      const b = current[i + 1];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

function resample(points, spacing) {
  if (points.length < 2) return points;
  const out = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const previous = points[i - 1];
    const point = points[i];
    const segment = Math.hypot(point.x - previous.x, point.y - previous.y);
    if (segment === 0) continue;
    let distance = spacing - carry;
    while (distance <= segment) {
      const t = distance / segment;
      out.push({ x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t });
      distance += spacing;
    }
    carry = segment - (distance - spacing);
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 0.5) out.push(last);
  return out;
}

function circlePoints(cx, cy, radius, count = 48) {
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  return points;
}

function rectPoints(x0, y0, x1, y1) {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
    { x: x0, y: y0 },
  ];
}

function trianglePoints(cx, top, size) {
  return [
    { x: cx, y: top },
    { x: cx + size, y: top + size * 1.6 },
    { x: cx - size, y: top + size * 1.6 },
    { x: cx, y: top },
  ];
}

const PRESETS = [
  function tree(width, height) {
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) * 0.26;
    return [
      { color: '#10b981', size: 6, points: trianglePoints(cx, cy - size * 1.1, size) },
      { color: '#ef4444', size: 6, points: rectPoints(cx - size * 0.2, cy + size * 0.5, cx + size * 0.2, cy + size * 1.4) },
    ];
  },
  function house(width, height) {
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) * 0.24;
    return [
      { color: '#3b82f6', size: 6, points: rectPoints(cx - size, cy - size * 0.1, cx + size, cy + size * 1.2) },
      { color: '#f59e0b', size: 6, points: trianglePoints(cx, cy - size * 1.1, size) },
    ];
  },
  function sun(width, height) {
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) * 0.26;
    return [{ color: '#f59e0b', size: 6, points: circlePoints(cx, cy, size) }];
  },
  function pillar(width, height) {
    const cx = width / 2;
    const cy = height / 2;
    const size = Math.min(width, height) * 0.12;
    return [{ color: '#8b5cf6', size: 6, points: rectPoints(cx - size, cy - size * 2.4, cx + size, cy + size * 2.4) }];
  },
];

export function createSketch({ canvas, onChange } = {}) {
  const context = canvas.getContext('2d');
  const state = {
    strokes: [],
    current: null,
    color: SKETCH_COLORS[0],
    size: SKETCH_SIZES[1].value,
    width: 1,
    height: 1,
    dpr: 1,
    preset: 0,
  };

  function notify() {
    if (typeof onChange === 'function') onChange(state.strokes.length);
  }

  function drawStroke(stroke) {
    const points = stroke.points;
    if (!points || points.length === 0) return;
    context.strokeStyle = stroke.color;
    context.fillStyle = stroke.color;
    context.lineWidth = stroke.size;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (points.length === 1) {
      context.beginPath();
      context.arc(points[0].x, points[0].y, stroke.size / 2, 0, Math.PI * 2);
      context.fill();
      return;
    }
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i += 1) {
      const next = points[i + 1];
      context.quadraticCurveTo(points[i].x, points[i].y, (points[i].x + next.x) / 2, (points[i].y + next.y) / 2);
    }
    const last = points[points.length - 1];
    context.lineTo(last.x, last.y);
    context.stroke();
  }

  function redraw() {
    if (!context) return;
    context.save();
    context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, state.width, state.height);
    context.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    context.lineWidth = 1;
    for (let x = 40; x < state.width; x += 40) {
      context.beginPath();
      context.moveTo(x + 0.5, 0);
      context.lineTo(x + 0.5, state.height);
      context.stroke();
    }
    for (let y = 40; y < state.height; y += 40) {
      context.beginPath();
      context.moveTo(0, y + 0.5);
      context.lineTo(state.width, y + 0.5);
      context.stroke();
    }
    state.strokes.forEach(drawStroke);
    if (state.current) drawStroke(state.current);
    context.restore();
  }

  function resize() {
    const host = canvas.parentElement || canvas;
    const rect = host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = Math.max(1, Math.floor(rect.width));
    state.height = Math.max(1, Math.floor(rect.height));
    state.dpr = dpr;
    canvas.width = Math.round(state.width * dpr);
    canvas.height = Math.round(state.height * dpr);
    redraw();
  }

  function toPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch { /* synthetic events may not have an active pointer */ }
    }
    state.current = { color: state.color, size: state.size, points: [toPoint(event)] };
    redraw();
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!state.current) return;
    const point = toPoint(event);
    const last = state.current.points[state.current.points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;
    state.current.points.push(point);
    redraw();
  });

  function finishStroke() {
    if (!state.current) return;
    if (state.current.points.length > 1) state.strokes.push(state.current);
    state.current = null;
    redraw();
    notify();
  }

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  function clear() {
    state.strokes = [];
    state.current = null;
    redraw();
    notify();
  }

  function improve() {
    if (state.strokes.length === 0) return 0;
    state.strokes = state.strokes.map((stroke) => {
      const smoothed = resample(chaikin(stroke.points, 2), 6);
      const bounds = measure(smoothed);
      const diagonal = Math.hypot(bounds.width, bounds.height);
      const first = smoothed[0];
      const last = smoothed[smoothed.length - 1];
      if (smoothed.length > 4 && diagonal > 0 && Math.hypot(first.x - last.x, first.y - last.y) < diagonal * 0.12) {
        smoothed.push({ x: first.x, y: first.y });
      }
      return { ...stroke, points: smoothed };
    });
    redraw();
    notify();
    return state.strokes.length;
  }

  function autoDraw() {
    const preset = PRESETS[state.preset % PRESETS.length];
    state.preset += 1;
    state.strokes = preset(state.width, state.height).map((stroke) => ({
      color: stroke.color,
      size: stroke.size,
      points: resample(chaikin(stroke.points, 1), 6),
    }));
    redraw();
    notify();
    return state.strokes.length;
  }

  function measure(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    points.forEach((point) => {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    });
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function analyze() {
    const strokes = state.strokes.filter((stroke) => stroke.points.length > 1);
    if (strokes.length === 0) return null;
    const points = strokes.flatMap((stroke) => stroke.points);
    if (points.length < 6) return null;
    const bounds = measure(points);
    const diagonal = Math.hypot(bounds.width, bounds.height);
    if (diagonal < 12) return null;

    const main = strokes.reduce((longest, stroke) =>
      (stroke.points.length >= longest.points.length ? stroke : longest), strokes[0]);
    const first = main.points[0];
    const last = main.points[main.points.length - 1];
    const closed = Math.hypot(first.x - last.x, first.y - last.y) < diagonal * 0.3;

    let shape = 'box';
    if (closed) {
      const centroid = {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      };
      const radii = points.map((point) => Math.hypot(point.x - centroid.x, point.y - centroid.y));
      const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
      const variance = radii.reduce((sum, radius) => sum + (radius - mean) ** 2, 0) / radii.length;
      const circularity = mean > 0 ? Math.sqrt(variance) / mean : 1;
      if (circularity < 0.2) {
        shape = 'sphere';
      } else {
        const band = bounds.height / 3 || 1;
        const topPoints = points.filter((point) => point.y <= bounds.minY + band);
        const bottomPoints = points.filter((point) => point.y >= bounds.maxY - band);
        const topWidth = topPoints.length > 1 ? measure(topPoints).width : 0;
        const bottomWidth = bottomPoints.length > 1 ? measure(bottomPoints).width : 0;
        shape = bottomWidth > 0 && topWidth < bottomWidth * 0.55 ? 'cone' : 'box';
      }
    } else {
      shape = bounds.height > bounds.width * 1.3 ? 'cylinder' : 'box';
    }

    return {
      shape,
      width: bounds.width,
      height: bounds.height,
      color: main.color,
      strokeCount: strokes.length,
    };
  }

  return {
    resize,
    redraw,
    clear,
    improve,
    autoDraw,
    analyze,
    setColor(color) { state.color = color; },
    setSize(size) { state.size = size; },
    get color() { return state.color; },
    get size() { return state.size; },
    get strokeCount() { return state.strokes.length; },
  };
}
