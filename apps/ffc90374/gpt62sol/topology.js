export const defaults = [
  [0.20, 0.24, 0.46],
  [0.48, 0.72, 0.46],
  [0.045, 0.47, 0.32],
  [0.065, 0.44, 0.67],
  [0.52, 0.39, 0.82],
  [0.81, 0.48, 0.51],
  [0.54, 0.54, 0.15],
  [0.565, 0.28, 0.68],
];

export const tetrahedra = [
  [1, 0, 2, 3],
  [1, 0, 3, 4],
  [1, 0, 4, 5],
  [1, 0, 5, 6],
  [1, 0, 6, 2],
  [2, 3, 0, 7],
];

export const adjacency = (() => {
  const faces = new Map();
  const neighbors = [];
  tetrahedra.forEach((tetrahedron, index) => {
    tetrahedron.forEach((_, opposite) => {
      const face = tetrahedron.filter((_, corner) => corner !== opposite).sort((first, second) => first - second);
      const key = face.join(',');
      const matches = faces.get(key) ?? [];
      matches.forEach((from) => neighbors.push({ from, to: index, face }));
      matches.push(index);
      faces.set(key, matches);
    });
  });
  return neighbors;
})();

const wrap = (value) => value - Math.floor(value);

function closestImage(origin, position) {
  return position.map((value, axis) => {
    const delta = value - origin[axis];
    if (delta >= 0.5) return value - 1;
    if (delta < -0.5) return value + 1;
    return value;
  });
}

export function computeGeometry(points, periodic) {
  const cells = tetrahedra.map((tetrahedron) => {
    const origin = points[tetrahedron[0]];
    return tetrahedron.map((index) => periodic ? closestImage(origin, points[index]) : points[index]);
  });
  const barycenters = cells.map((cell) => cell[0].map((_, axis) => {
    const average = cell.reduce((sum, vertex) => sum + vertex[axis], 0) / cell.length;
    return periodic ? wrap(average) : average;
  }));
  const links = adjacency.map(({ from, to, face }) => {
    const start = barycenters[from];
    const end = periodic ? closestImage(start, barycenters[to]) : barycenters[to];
    return { from, to, face, start, end };
  });
  return { cells, barycenters, links };
}
