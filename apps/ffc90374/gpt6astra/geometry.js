export const DEFAULT_POINTS = [
  [0.25,0.25,0.25],[0.72,0.28,0.27],[0.70,0.72,0.29],[0.29,0.70,0.25],
  [0.27,0.27,0.72],[0.70,0.25,0.70],[0.72,0.70,0.72],[0.25,0.72,0.70]
];
export const TETRAHEDRA = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
export const wrap = x => ((x % 1) + 1) % 1;
export const minimumImage = x => x - Math.round(x);
export function calculate(points, periodic) {
  const vertices = TETRAHEDRA.map(tet => tet.map(index => points[index].map((x,k) => periodic ? points[tet[0]][k] + minimumImage(x - points[tet[0]][k]) : x)));
  const centers = vertices.map(v => [0,1,2].map(k => v.reduce((sum,p) => sum+p[k],0)/4));
  const barycenters = centers.map(p => p.map(x => periodic ? wrap(x) : x));
  const faces = new Map(), links = [];
  TETRAHEDRA.forEach((tet,i) => tet.forEach((_,omitted) => {
    const face = tet.filter((_,k) => k !== omitted).sort((a,b)=>a-b), key=face.join(',');
    if(faces.has(key)) {
      const source=faces.get(key), start=[...barycenters[source]], target=i;
      const end=barycenters[target].map((x,k)=>periodic ? start[k]+minimumImage(x-start[k]) : x);
      links.push({source,target,face,start,end});
    } else faces.set(key,i);
  }));
  return {vertices, centers, barycenters, links};
}
