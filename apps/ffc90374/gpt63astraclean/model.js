export const defaults = [
  [0.12,0.17,0.72], [0.89,0.15,0.76], [0.85,0.79,0.80], [0.18,0.86,0.61],
  [0.20,0.23,0.09], [0.84,0.19,0.19], [0.92,0.82,0.16], [0.09,0.74,0.23],
  [0.49,0.50,0.44], [0.44,0.56,0.96]
];

export const tetrahedra = [
  [8,0,1,3], [8,1,2,3], [4,8,5,6], [8,4,6,7],
  [8,0,1,4], [8,1,4,5], [8,2,6,1], [8,6,5,1],
  [8,3,7,2], [8,7,6,2], [8,0,3,7], [8,0,4,7],
  [9,0,1,3], [9,1,2,3]
];

export const faces = new Map();
export const edges = new Map();
const neighbors = [];
tetrahedra.forEach((vertices, index) => {
  for (const vertex of vertices) {
    const face = vertices.filter(id => id !== vertex).sort();
    const key = face.join();
    if (faces.has(key)) {
      const shared = faces.get(key);
      shared.internal = true;
      neighbors.push([shared.owner,index]);
    } else {
      faces.set(key, { face, owner:index, internal:false });
    }
    for (const other of face) {
      if (vertex < other) edges.set(`${vertex},${other}`, [vertex,other]);
    }
  }
});

function nearest(value, origin) {
  return value - Math.round(value - origin);
}

export function compute(points, periodic) {
  const barycenters = tetrahedra.map(vertices => {
    const first = points[vertices[0]];
    return first.map((origin, axis) => {
      const mean = vertices.reduce((sum, id) => {
        const value = points[id][axis];
        return sum + (periodic ? nearest(value,origin) : value);
      }, 0) / 4;
      return periodic ? mean - Math.floor(mean) : mean;
    });
  });
  const links = neighbors.map(([from,to]) => {
    const start = barycenters[from];
    const end = barycenters[to].map((value,axis) => periodic ? nearest(value,start[axis]) : value);
    return { from, to, start, end };
  });
  return { periodic, points, tetrahedra, barycenters, links };
}
