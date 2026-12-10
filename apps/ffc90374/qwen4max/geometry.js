export const DEFAULT_POINTS = [
  [0.1, 0.1, 0.1],
  [0.9, 0.1, 0.1],
  [0.9, 0.9, 0.1],
  [0.1, 0.9, 0.1],
  [0.1, 0.1, 0.9],
  [0.9, 0.1, 0.9],
  [0.9, 0.9, 0.9],
  [0.1, 0.9, 0.9],
];

export const TETRAHEDRA = [
  [0, 1, 2, 6],
  [0, 1, 5, 6],
  [0, 3, 2, 6],
  [0, 3, 7, 6],
  [0, 4, 5, 6],
  [0, 4, 7, 6],
];

export function wrapDelta(delta) {
  return delta - Math.round(delta);
}

export function wrapUnit(value) {
  const wrapped = value - Math.floor(value);
  const cleaned = Number(wrapped.toFixed(12));
  if (cleaned === 0 || cleaned === 1) {
    return 0;
  }
  return Object.is(cleaned, -0) ? 0 : cleaned;
}

export function computeBarycenters(points, tetrahedra, periodic) {
  return tetrahedra.map((tetrahedron) => {
    const firstVertex = points[tetrahedron[0]];
    const center = [0, 0, 0];

    for (let axis = 0; axis < 3; axis += 1) {
      let accumulated = 0;
      for (let vertexIndex = 0; vertexIndex < 4; vertexIndex += 1) {
        const vertex = points[tetrahedron[vertexIndex]];
        if (periodic) {
          const delta = vertex[axis] - firstVertex[axis];
          accumulated += firstVertex[axis] + wrapDelta(delta);
        } else {
          accumulated += vertex[axis];
        }
      }
      center[axis] = Number((accumulated / 4).toFixed(12));
    }

    return periodic ? center.map(wrapUnit) : center;
  });
}

export function computeLinks(barycenters, tetrahedra, periodic) {
  const links = [];

  for (let tetIndexA = 0; tetIndexA < tetrahedra.length; tetIndexA += 1) {
    for (let tetIndexB = tetIndexA + 1; tetIndexB < tetrahedra.length; tetIndexB += 1) {
      const sharedFace = tetrahedra[tetIndexA]
        .filter((vertex) => tetrahedra[tetIndexB].includes(vertex))
        .sort((left, right) => left - right);

      if (sharedFace.length !== 3) {
        continue;
      }

      const start = barycenters[tetIndexA];
      const target = barycenters[tetIndexB];
      const shift = periodic
        ? [0, 1, 2].map((axis) => {
            const rounded = Math.round(start[axis] - target[axis]);
            return Object.is(rounded, -0) ? 0 : rounded;
          })
        : [0, 0, 0];
      const end = [0, 1, 2].map((axis) => Number((target[axis] + shift[axis]).toFixed(12)));

      links.push({
        from: tetIndexA,
        to: tetIndexB,
        sharedFace,
        start: [...start],
        end,
        shift,
      });
    }
  }

  return links;
}

export function buildExportData(state) {
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    points: state.points.map((point) => [...point]),
    tetrahedra: TETRAHEDRA.map((tetrahedron) => [...tetrahedron]),
    barycenters: state.barycenters.map((center) => [...center]),
    links: state.links.map((link) => ({
      from: link.from,
      to: link.to,
      sharedFace: [...link.sharedFace],
      start: [...link.start],
      end: [...link.end],
      shift: [...link.shift],
    })),
  };
}
