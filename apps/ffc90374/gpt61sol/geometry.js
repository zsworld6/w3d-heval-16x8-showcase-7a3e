export const DEFAULT_POINTS = [[.16,.19,.18],[.79,.16,.22],[.81,.78,.17],[.21,.82,.23],[.18,.22,.79],[.76,.21,.83],[.82,.79,.78],[.22,.76,.81]];
export const TETRAHEDRA = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
export const minimumImage = x => x - Math.floor(x + .5);
export const wrap = x => ((x % 1) + 1) % 1;
export function calculate(points, periodic) {
  const vertices = TETRAHEDRA.map(t => t.map(i => points[i].map((x,k) => periodic ? points[t[0]][k] + minimumImage(x-points[t[0]][k]) : x)));
  const barycenters = vertices.map(v => [0,1,2].map(k => { const x = v.reduce((s,p)=>s+p[k],0)/4; return periodic ? wrap(x) : x; }));
  const links=[];
  for(let a=0;a<TETRAHEDRA.length;a++) for(let b=a+1;b<TETRAHEDRA.length;b++) {
    const face=TETRAHEDRA[a].filter(i=>TETRAHEDRA[b].includes(i));
    if(face.length===3) links.push({cells:[a,b],face,start:[...barycenters[a]],end:barycenters[b].map((x,k)=>periodic?barycenters[a][k]+minimumImage(x-barycenters[a][k]):x)});
  }
  return {vertices,barycenters,links};
}
