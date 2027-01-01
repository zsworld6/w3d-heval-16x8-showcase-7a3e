import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULT_POINTS = [
  [.06,.07,.08],[.93,.06,.09],[.92,.91,.08],[.07,.94,.06],
  [.08,.08,.92],[.94,.07,.94],[.93,.92,.93],[.07,.93,.91]
];
const TETS = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
const faces = new Map();
TETS.forEach((tet, ti) => {
  for (let omit=0; omit<4; omit++) {
    const face=tet.filter((_,i)=>i!==omit).slice().sort((a,b)=>a-b).join('-');
    if (!faces.has(face)) faces.set(face, []);
    faces.get(face).push(ti);
  }
});
const ADJACENCIES = [...faces.values()].filter(v=>v.length===2).map(([a,b])=>[a,b]);

let points = DEFAULT_POINTS.map(p=>[...p]);
let periodic = true;
let selected = 0;
const view = {points:true,tets:true,links:true};
const wrap = x => ((x % 1) + 1) % 1;
const nearestDelta = d => d - Math.round(d);
function centroid(tet) {
  const first=points[tet[0]];
  const coords=[0,0,0];
  tet.forEach((idx,n)=>{
    const p=points[idx];
    for(let k=0;k<3;k++) coords[k] += n===0 ? p[k] : (periodic ? first[k]+nearestDelta(p[k]-first[k]) : p[k]);
  });
  return coords.map(x=>x/4).map(x=>periodic?wrap(x):x);
}
function dualEnd(a,b) { return b.map((x,k)=>periodic ? a[k]+nearestDelta(x-a[k]) : x); }

const host=document.querySelector('#canvasWrap');
const scene=new THREE.Scene();
scene.background=new THREE.Color('#08131a');
const camera=new THREE.PerspectiveCamera(42,1,.01,100);
camera.position.set(2.12,1.72,2.1);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.05;
host.appendChild(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);
controls.target.set(.5,.5,.5); controls.enableDamping=true; controls.dampingFactor=.075; controls.minDistance=1.35; controls.maxDistance=7;
scene.add(new THREE.HemisphereLight(0xbde9ed,0x263346,2.05));
const key=new THREE.DirectionalLight(0xd7f9f1,2.4);key.position.set(2.4,3.8,2.5);scene.add(key);
const fill=new THREE.DirectionalLight(0x5e9eee,1.05);fill.position.set(-2,1,-2);scene.add(fill);

const helperGroup=new THREE.Group(); scene.add(helperGroup);
const objectGroup=new THREE.Group(); scene.add(objectGroup);
const pointGroup=new THREE.Group(),tetGroup=new THREE.Group(),linkGroup=new THREE.Group(),centerGroup=new THREE.Group();
objectGroup.add(tetGroup,linkGroup,pointGroup,centerGroup);
const edgeMat=new THREE.LineBasicMaterial({color:0x5b7581,transparent:true,opacity:.58});
const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
edges.forEach(([a,b])=>{
  const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...points[a]),new THREE.Vector3(...points[b])]);
  helperGroup.add(new THREE.Line(g,edgeMat));
});
// Subtle floor grid and unit-cell axes.
const grid=new THREE.GridHelper(1,10,0x29414a,0x172b33);grid.position.set(.5,-.006,.5);helperGroup.add(grid);
function axis(from,to,color) {const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from),new THREE.Vector3(...to)]);helperGroup.add(new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:.92})));}
axis([0,0,0],[1.12,0,0],0xf18a86);axis([0,0,0],[0,1.12,0],0x7ed9ad);axis([0,0,0],[0,0,1.12],0x7eb9ff);
function textSprite(text,color) {
  const c=document.createElement('canvas');c.width=128;c.height=64;const ctx=c.getContext('2d');
  ctx.font='600 34px Manrope, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,64,32);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false});const sprite=new THREE.Sprite(mat);sprite.scale.set(.18,.09,1);return sprite;
}
const axisTags=[['X','#f18a86',[1.18,0,0]],['Y','#7ed9ad',[0,1.18,0]],['Z','#7eb9ff',[0,0,1.18]]];
axisTags.forEach(([t,c,p])=>{const s=textSprite(t,c);s.position.set(...p);helperGroup.add(s);});
for(let i=0;i<=10;i++){
 const v=i/10;
 for(const [p1,p2,axisColor] of [ [[v,0,0],[v,0,.018],0xf18a86], [[0,v,0],[.018,v,0],0x7ed9ad], [[0,0,v],[.018,0,v],0x7eb9ff] ]){
   const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...p1),new THREE.Vector3(...p2)]);helperGroup.add(new THREE.Line(g,new THREE.LineBasicMaterial({color:axisColor,transparent:true,opacity:.65})));
 }
}

function clearGroup(group){
  while(group.children.length){const obj=group.children.pop();obj.parent=null;obj.traverse?.(child=>{if(child.geometry)child.geometry.dispose();if(child.material){const ms=Array.isArray(child.material)?child.material:[child.material];ms.forEach(m=>{if(m.map)m.map.dispose();m.dispose();});}});}
}
function triangleGeometry(tet) {
  const verts=[];const [a,b,c,d]=tet.map(i=>new THREE.Vector3(...points[i]));
  [[a,b,c],[a,d,b],[a,c,d],[b,d,c]].forEach(tri=>tri.forEach(v=>verts.push(v.x,v.y,v.z)));
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));g.computeVertexNormals();return g;
}
function rebuild() {
  clearGroup(tetGroup);clearGroup(linkGroup);clearGroup(pointGroup);clearGroup(centerGroup);
  TETS.forEach((tet,i)=>{
    const mat=new THREE.MeshPhysicalMaterial({color:[0x53c9b7,0x5c9fe4,0x8bcf9e,0x65b9ce,0x9a8fe0,0x4ea993][i],transparent:true,opacity:.17,side:THREE.DoubleSide,roughness:.36,metalness:.05,depthWrite:false});
    const mesh=new THREE.Mesh(triangleGeometry(tet),mat);tetGroup.add(mesh);
    const lineGeom=new THREE.EdgesGeometry(mesh.geometry,1);const wire=new THREE.LineSegments(lineGeom,new THREE.LineBasicMaterial({color:mat.color,transparent:true,opacity:.46}));tetGroup.add(wire);
  });
  points.forEach((p,i)=>{
    const geometry=new THREE.SphereGeometry(i===selected ? .026 : .019,20,16);
    const material=new THREE.MeshStandardMaterial({color:i===selected?0xa2fff0:0x59d9c4,emissive:i===selected?0x1d6659:0x123d3a,emissiveIntensity:1.15,roughness:.3});
    const sphere=new THREE.Mesh(geometry,material);sphere.position.set(...p);pointGroup.add(sphere);
  });
  const centers=TETS.map(centroid);
  centers.forEach((p,i)=>{const s=new THREE.Mesh(new THREE.SphereGeometry(.014,16,12),new THREE.MeshBasicMaterial({color:0xf5bb68}));s.position.set(...p);centerGroup.add(s);});
  ADJACENCIES.forEach(([ia,ib])=>{
    const a=centers[ia],end=dualEnd(a,centers[ib]);
    const geom=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a),new THREE.Vector3(...end)]);
    linkGroup.add(new THREE.Line(geom,new THREE.LineDashedMaterial({color:0x77b7f5,dashSize:.025,gapSize:.012,transparent:true,opacity:.9})));linkGroup.children.at(-1).computeLineDistances();
  });
  pointGroup.visible=view.points;tetGroup.visible=view.tets;linkGroup.visible=view.links;centerGroup.visible=view.links;
  document.querySelector('#pointCount').textContent=String(points.length).padStart(2,'0');
  document.querySelector('#tetCount').textContent=String(TETS.length).padStart(2,'0');
  document.querySelector('#faceCount').textContent=String(ADJACENCIES.length).padStart(2,'0');
}
function syncInputs(){const p=points[selected];['coordX','coordY','coordZ'].forEach((id,k)=>document.getElementById(id).value=p[k].toFixed(2));}
function error(message){const el=document.querySelector('#errorBox');el.textContent=message;el.classList.toggle('visible',Boolean(message));}
const select=document.querySelector('#pointSelect');
points.forEach((_,i)=>{const o=document.createElement('option');o.value=i;o.textContent=`Point ${String(i+1).padStart(2,'0')}  ·  P${i}`;select.append(o);});
select.addEventListener('change',()=>{selected=Number(select.value);syncInputs();rebuild();error('');});
document.querySelector('#applyBtn').addEventListener('click',()=>{
 const vals=['coordX','coordY','coordZ'].map(id=>document.getElementById(id).value.trim());
 const nums=vals.map(Number);
 if(vals.some(v=>v===''||!Number.isFinite(Number(v)))){error('Enter a numeric value for X, Y, and Z. No changes were applied.');return;}
 if(nums.some(v=>v<0||v>1)){error('Coordinates must stay within the unit cube (0 to 1). No changes were applied.');return;}
 points[selected]=nums;error('');rebuild();
});
document.querySelector('#periodicToggle').addEventListener('change',e=>{periodic=e.target.checked;document.querySelector('#modeDetail').textContent=periodic?'Minimum-image geometry':'Direct Euclidean geometry';rebuild();});
[['showPoints','points'],['showTets','tets'],['showLinks','links']].forEach(([id,key])=>document.getElementById(id).addEventListener('change',e=>{view[key]=e.target.checked;rebuild();}));
document.querySelector('#resetBtn').addEventListener('click',()=>{
 points=DEFAULT_POINTS.map(p=>[...p]);periodic=true;view.points=true;view.tets=true;view.links=true;selected=0;
 document.querySelector('#periodicToggle').checked=true;document.querySelector('#showPoints').checked=true;document.querySelector('#showTets').checked=true;document.querySelector('#showLinks').checked=true;document.querySelector('#modeDetail').textContent='Minimum-image geometry';select.value='0';syncInputs();error('');rebuild();
});
document.querySelector('#exportBtn').addEventListener('click',()=>{
 const barycenters=TETS.map((tet,i)=>({tetrahedron:i,point:centroid(tet)}));
 const bary=barycenters.map(x=>x.point);
 const links=ADJACENCIES.map(([a,b])=>({tetrahedra:[a,b],from:bary[a],to:dualEnd(bary[a],bary[b])}));
 const data={mode:periodic?'periodic':'non-periodic',points:points.map((p,id)=>({id,coordinates:[...p]})),tetrahedra:TETS.map((vertices,id)=>({id,vertices:[...vertices]})),barycenters,links};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='periodic-centroid-cell.json';a.click();URL.revokeObjectURL(url);
});
function resize(){const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(host);resize();syncInputs();rebuild();
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
