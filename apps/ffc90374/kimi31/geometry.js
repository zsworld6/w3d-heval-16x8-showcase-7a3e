export const DEFAULT_POINTS = Object.freeze([
  [0.06, 0.18, 0.20],
  [0.10, 0.62, 0.26],
  [0.14, 0.25, 0.64],
  [0.28, 0.58, 0.60],
  [0.66, 0.48, 0.55],
  [0.44, 0.04, 0.52],
  [0.40, 0.50, 0.02],
  [0.52, 0.58, 0.36],
]);

export const TETRAHEDRA = Object.freeze([
  [0, 1, 2, 3],
  [0, 2, 1, 4],
  [0, 3, 1, 5],
  [0, 2, 3, 6],
  [1, 3, 2, 7],
  [1, 2, 4, 7],
  [1, 5, 3, 7],
  [2, 6, 3, 7],
]);

export const DEFAULT_VISIBILITY = Object.freeze({ points: true, tetrahedra: true, links: true });

export function moduloUnit(value) {
  return ((value % 1) + 1) % 1;
}

export function minimumImage(delta) {
  return delta - Math.round(delta);
}

export function clonePoints(points = DEFAULT_POINTS) {
  return points.map((point) => [...point]);
}

export function findFaceLinks(tetrahedra = TETRAHEDRA) {
  const links = [];
  for (let first = 0; first < tetrahedra.length; first += 1) {
    for (let second = first + 1; second < tetrahedra.length; second += 1) {
      const secondVertices = new Set(tetrahedra[second]);
      const face = tetrahedra[first].filter((vertex) => secondVertices.has(vertex)).sort((a, b) => a - b);
      if (face.length === 3) links.push({ tetrahedra: [first, second], face });
    }
  }
  return links;
}

export function computeTetrahedron(pointList, vertices, periodic) {
  const origin = pointList[vertices[0]];
  const unwrappedVertices = vertices.map((pointIndex, vertexIndex) => {
    const point = pointList[pointIndex];
    if (!periodic || vertexIndex === 0) return [...point];
    return point.map((coordinate, axis) => origin[axis] + minimumImage(coordinate - origin[axis]));
  });

  const unwrapped = [0, 1, 2].map((axis) => (
    unwrappedVertices.reduce((sum, point) => sum + point[axis], 0) / 4
  ));
  const position = periodic ? unwrapped.map(moduloUnit) : [...unwrapped];
  return { position, unwrapped, unwrappedVertices };
}

export function computeGeometry(points, periodic) {
  const cells = TETRAHEDRA.map((vertices) => computeTetrahedron(points, vertices, periodic));
  const links = findFaceLinks().map(({ tetrahedra, face }, index) => {
    const [first, second] = tetrahedra;
    const start = [...cells[first].position];
    const homeEnd = cells[second].position;
    const directDelta = homeEnd.map((coordinate, axis) => coordinate - start[axis]);
    const delta = periodic ? directDelta.map(minimumImage) : directDelta;
    const end = start.map((coordinate, axis) => coordinate + delta[axis]);
    const crossesBoundary = periodic && directDelta.some((component, axis) => Math.abs(component - delta[axis]) > 1e-9);
    return { index, tetrahedra: [...tetrahedra], face: [...face], start, end, crossesBoundary };
  });
  return { cells, links };
}

export function parseCoordinates(values) {
  const axes = ["X", "Y", "Z"];
  const parsed = values.map((value, axis) => {
    const text = String(value).trim();
    const coordinate = Number(text);
    if (text === "" || !Number.isFinite(coordinate)) {
      return { error: `${axes[axis]} must be a numeric value.` };
    }
    if (coordinate < 0 || coordinate > 1) {
      return { error: `${axes[axis]} must be between 0 and 1.` };
    }
    return { value: coordinate };
  });
  const invalid = parsed.find((result) => result.error);
  if (invalid) return { error: `${invalid.error} Enter a number from 0 to 1; no geometry was changed.` };
  return { value: parsed.map((result) => result.value) };
}

function roundedPoint(point) {
  return point.map((value) => Number(value.toFixed(8)));
}

export function createExportData(state, derived) {
  return {
    mode: state.periodic ? "periodic" : "non-periodic",
    unitCube: { minimum: [0, 0, 0], maximum: [1, 1, 1] },
    points: state.points.map(roundedPoint),
    tetrahedra: TETRAHEDRA.map((vertices) => [...vertices]),
    barycenters: derived.cells.map((cell) => roundedPoint(cell.position)),
    barycentersUnwrapped: derived.cells.map((cell) => roundedPoint(cell.unwrapped)),
    links: derived.links.map((link) => ({
      tetrahedra: [...link.tetrahedra],
      sharedFace: [...link.face],
      start: roundedPoint(link.start),
      end: roundedPoint(link.end),
      crossesPeriodicBoundary: link.crossesBoundary,
    })),
    visibility: { ...state.visibility },
  };
}
