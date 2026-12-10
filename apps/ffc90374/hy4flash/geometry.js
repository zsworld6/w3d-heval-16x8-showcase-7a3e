export const DEFAULT_POINTS = [
  [0.18, 0.18, 0.18],
  [0.82, 0.18, 0.18],
  [0.82, 0.82, 0.18],
  [0.18, 0.82, 0.18],
  [0.18, 0.18, 0.82],
  [0.82, 0.18, 0.82],
  [0.82, 0.82, 0.82],
  [0.18, 0.82, 0.82],
];

export const TETRAHEDRA = [
  { id: 'T0', vertices: [0, 1, 3, 4], color: '#59d9c4' },
  { id: 'T1', vertices: [2, 1, 3, 6], color: '#5ba8ff' },
  { id: 'T2', vertices: [7, 3, 4, 6], color: '#b38bff' },
  { id: 'T3', vertices: [5, 1, 4, 6], color: '#ffb45c' },
  { id: 'T4', vertices: [6, 1, 3, 4], color: '#ff7fa8' },
];

export function cloneDefaultPoints() {
  return DEFAULT_POINTS.map((point) => [...point]);
}

export function wrapDelta(value) {
  return value - Math.round(value);
}

export function unwrapPoint(point, anchor) {
  return point.map((component, axis) => anchor[axis] + wrapDelta(component - anchor[axis]));
}

export function unwrapTetrahedron(points, vertices) {
  const anchor = points[vertices[0]];
  return vertices.map((index) => unwrapPoint(points[index], anchor));
}

export function computeBarycenter(points, vertices, periodic) {
  const anchor = points[vertices[0]];
  const center = [0, 0, 0];

  for (const index of vertices) {
    const point = points[index];
    for (let axis = 0; axis < 3; axis += 1) {
      center[axis] += periodic ? anchor[axis] + wrapDelta(point[axis] - anchor[axis]) : point[axis];
    }
  }

  return center.map((component) => component / vertices.length);
}

function faceKey(face) {
  return [...face].sort((left, right) => left - right).join('-');
}

function tetraFaces(vertices) {
  return [
    [vertices[0], vertices[1], vertices[2]],
    [vertices[0], vertices[1], vertices[3]],
    [vertices[0], vertices[2], vertices[3]],
    [vertices[1], vertices[2], vertices[3]],
  ];
}

export function computeGeometry(points, periodic) {
  const tetrahedra = TETRAHEDRA.map((tetrahedron) => ({
    id: tetrahedron.id,
    vertices: [...tetrahedron.vertices],
    color: tetrahedron.color,
    vertexPositions: periodic
      ? unwrapTetrahedron(points, tetrahedron.vertices)
      : tetrahedron.vertices.map((index) => [...points[index]]),
    barycenter: computeBarycenter(points, tetrahedron.vertices, periodic),
  }));

  const faces = new Map();
  tetrahedra.forEach((tetrahedron, tetrahedronIndex) => {
    for (const face of tetraFaces(tetrahedron.vertices)) {
      const key = faceKey(face);
      if (!faces.has(key)) faces.set(key, { face: [...face], tetrahedra: [] });
      faces.get(key).tetrahedra.push(tetrahedronIndex);
    }
  });

  const links = [];
  for (const { face, tetrahedra: incident } of faces.values()) {
    if (incident.length !== 2) continue;
    const first = Math.min(...incident);
    const second = Math.max(...incident);
    const start = [...tetrahedra[first].barycenter];
    const target = tetrahedra[second].barycenter;
    const imageOffset = start.map((component, axis) =>
      periodic ? wrapDelta(target[axis] - component) : target[axis] - component,
    );

    links.push({
      id: `L${links.length}`,
      tetrahedra: [tetrahedra[first].id, tetrahedra[second].id],
      sharedFace: [...face].sort((left, right) => left - right),
      start,
      end: start.map((component, axis) => component + imageOffset[axis]),
      imageOffset,
      targetBarycenter: [...target],
    });
  }

  return { tetrahedra, links };
}

const COORDINATE_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const AXIS_LABELS = ['X', 'Y', 'Z'];

export function validateCoordinateInput(rawValues) {
  const values = [];

  for (let axis = 0; axis < 3; axis += 1) {
    const raw = String(rawValues[axis] ?? '').trim();
    const label = AXIS_LABELS[axis];

    if (!raw || !COORDINATE_PATTERN.test(raw)) {
      return { ok: false, axis, error: `${label} must be a numeric value between 0 and 1.` };
    }

    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      return { ok: false, axis, error: `${label} = ${raw} is outside the unit cube (0–1).` };
    }

    values.push(value);
  }

  return { ok: true, value: values };
}

export function createExportData(points, periodic) {
  const { tetrahedra, links } = computeGeometry(points, periodic);

  return {
    mode: periodic ? 'periodic' : 'non-periodic',
    points: points.map((point, index) => ({ id: `P${index}`, position: [...point] })),
    tetrahedra: tetrahedra.map((tetrahedron) => ({
      id: tetrahedron.id,
      vertices: [...tetrahedron.vertices],
      vertexPositions: tetrahedron.vertexPositions.map((vertex) => [...vertex]),
      barycenter: [...tetrahedron.barycenter],
    })),
    barycenters: tetrahedra.map((tetrahedron) => ({
      tetrahedron: tetrahedron.id,
      position: [...tetrahedron.barycenter],
    })),
    links: links.map((link) => ({
      id: link.id,
      tetrahedra: [...link.tetrahedra],
      sharedFace: [...link.sharedFace],
      start: [...link.start],
      end: [...link.end],
      imageOffset: [...link.imageOffset],
      targetBarycenter: [...link.targetBarycenter],
    })),
  };
}
