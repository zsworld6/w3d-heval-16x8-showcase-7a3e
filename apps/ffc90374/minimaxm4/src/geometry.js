export const UNIT_MIN = 0;
export const UNIT_MAX = 1;
export const UNIT_EPSILON = 1e-9;

export const DEFAULT_POINTS = Object.freeze([
  Object.freeze([0.78, 0.55, 0.4]),
  Object.freeze([0.18, 0.55, 0.4]),
  Object.freeze([0.78, 0.95, 0.4]),
  Object.freeze([0.78, 0.55, 0.8]),
  Object.freeze([0.18, 0.95, 0.4]),
  Object.freeze([0.78, 0.95, 0.8]),
  Object.freeze([0.18, 0.55, 0.8]),
  Object.freeze([0.18, 0.95, 0.8]),
  Object.freeze([0.18, 0.95, 0.6]),
  Object.freeze([0.18, 0.75, 0.8]),
  Object.freeze([0.98, 0.95, 0.8]),
]);

export const TETRAHEDRA = Object.freeze([
  Object.freeze([0, 1, 4, 8]),
  Object.freeze([0, 1, 8, 9]),
  Object.freeze([0, 1, 9, 6]),
  Object.freeze([0, 8, 7, 9]),
  Object.freeze([0, 2, 4, 8]),
  Object.freeze([0, 2, 8, 10]),
  Object.freeze([0, 2, 10, 5]),
  Object.freeze([0, 8, 7, 10]),
  Object.freeze([0, 3, 6, 9]),
  Object.freeze([0, 3, 9, 10]),
  Object.freeze([0, 3, 10, 5]),
  Object.freeze([0, 9, 7, 10]),
]);

export function minImageDelta(delta) {
  return delta - Math.round(delta);
}

export function isInsideUnitCube(point, epsilon = UNIT_EPSILON) {
  return point.every((value) => value >= UNIT_MIN - epsilon && value <= UNIT_MAX + epsilon);
}

export function tetrahedronVertices(points, tetrahedron, periodic) {
  const anchor = points[tetrahedron[0]];
  return tetrahedron.map((pointIndex, position) => {
    const point = points[pointIndex];
    if (!periodic || position === 0) return [point[0], point[1], point[2]];
    return [
      anchor[0] + minImageDelta(point[0] - anchor[0]),
      anchor[1] + minImageDelta(point[1] - anchor[1]),
      anchor[2] + minImageDelta(point[2] - anchor[2]),
    ];
  });
}

export function centroid(vertices) {
  const sum = [0, 0, 0];
  for (const vertex of vertices) {
    sum[0] += vertex[0];
    sum[1] += vertex[1];
    sum[2] += vertex[2];
  }
  const count = vertices.length;
  return [sum[0] / count, sum[1] / count, sum[2] / count];
}

export function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function signedVolume(vertices) {
  const [a, b, c, d] = vertices;
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const wx = d[0] - a[0];
  const wy = d[1] - a[1];
  const wz = d[2] - a[2];
  return (ux * (vy * wz - vz * wy) - uy * (vx * wz - vz * wx) + uz * (vx * wy - vy * wx)) / 6;
}

export function buildFaceAdjacency(tetrahedra) {
  const firstOwner = new Map();
  const pairs = [];
  tetrahedra.forEach((tetrahedron, index) => {
    for (let skip = 0; skip < 4; skip += 1) {
      const face = tetrahedron.filter((_, position) => position !== skip).sort((a, b) => a - b);
      const key = face.join('-');
      if (firstOwner.has(key)) {
        pairs.push({ a: firstOwner.get(key), b: index, face });
      } else {
        firstOwner.set(key, index);
      }
    }
  });
  return pairs;
}

export function incidentTetrahedra(tetrahedra, pointIndex) {
  const result = [];
  tetrahedra.forEach((tetrahedron, index) => {
    if (tetrahedron.includes(pointIndex)) result.push(index);
  });
  return result;
}

export function computeModel(points, tetrahedra, periodic) {
  const vertices = tetrahedra.map((tetrahedron) => tetrahedronVertices(points, tetrahedron, periodic));
  const barycenters = vertices.map(centroid);
  const links = buildFaceAdjacency(tetrahedra).map(({ a, b, face }) => {
    const from = barycenters[a];
    const to = periodic
      ? from.map((value, axis) => value + minImageDelta(barycenters[b][axis] - value))
      : [barycenters[b][0], barycenters[b][1], barycenters[b][2]];
    return {
      a,
      b,
      face,
      from: [from[0], from[1], from[2]],
      to,
      length: distance(from, to),
      crossesBoundary: !isInsideUnitCube(from) || !isInsideUnitCube(to),
    };
  });
  return { vertices, barycenters, links };
}

const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseCoordinate(raw, label) {
  const text = String(raw ?? '').trim();
  if (text === '') return { ok: false, error: `${label} is required.` };
  if (!NUMBER_PATTERN.test(text)) {
    return { ok: false, error: `${label} must be a number (received "${text}").` };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, error: `${label} must be a finite number (received "${text}").` };
  }
  if (value < UNIT_MIN || value > UNIT_MAX) {
    return {
      ok: false,
      error: `${label} = ${text} is outside the unit cube [${UNIT_MIN}, ${UNIT_MAX}].`,
    };
  }
  return { ok: true, value: value === 0 ? 0 : value };
}

export function validateCoordinates(raw) {
  const labels = ['X', 'Y', 'Z'];
  const values = [];
  const errors = {};
  labels.forEach((label, axis) => {
    const result = parseCoordinate(raw[axis], label);
    if (result.ok) values.push(result.value);
    else errors[label.toLowerCase()] = result.error;
  });
  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    values: ok ? values : null,
    errors,
    message: ok ? '' : labels.map((label) => errors[label.toLowerCase()]).filter(Boolean).join(' '),
  };
}

export function formatNumber(value, digits = 4) {
  return String(Number(value.toFixed(digits)));
}

export function roundPoint(point, digits = 9) {
  const factor = 10 ** digits;
  return point.map((value) => {
    const rounded = Math.round(value * factor) / factor;
    return rounded === 0 ? 0 : rounded;
  });
}
