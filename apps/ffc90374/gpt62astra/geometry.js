export const defaults = [[.50,.49,.51],[.40,.94,.40],[.61,.09,.57],[.14,.41,.20],[.77,.47,.13],[.91,.55,.65],[.52,.59,.91],[.09,.48,.70]];
export const tetrahedra = Array.from({length:5}, (_, index) => {
  const first=3+index, next=3+(index+1)%5;
  const upper=index===0?[first,0,1,next]:index===1?[next,0,1,first]:[0,1,first,next];
  return [upper,[0,2,next,first]];
}).flat();
const pairs=[];
tetrahedra.forEach((cell,target)=>tetrahedra.slice(0,target).forEach((other,source)=>{
  if(cell.filter(vertex=>other.includes(vertex)).length===3)pairs.push([source,target]);
}));
const minimum=value=>value-Math.round(value);
export function model(points,periodic){
  const barycenters=tetrahedra.map(cell=>points[cell[0]].map((anchor,axis)=>{
    const mean=cell.reduce((sum,vertex)=>sum+(periodic?minimum(points[vertex][axis]-anchor):points[vertex][axis]),0)/4;
    const center=anchor+mean;
    return periodic?center-Math.floor(center):mean;
  }));
  const links=pairs.map(([source,target])=>{
    const start=barycenters[source];
    const end=start.map((value,axis)=>periodic?value+minimum(barycenters[target][axis]-value):barycenters[target][axis]);
    return {source,target,start,end};
  });
  return {mode:periodic?'periodic':'non-periodic',periodic,points,tetrahedra,barycenters,links};
}
