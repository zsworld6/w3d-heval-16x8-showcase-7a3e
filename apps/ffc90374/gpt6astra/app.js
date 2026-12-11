import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {DEFAULT_POINTS,TETRAHEDRA,calculate} from './geometry.js';

const $ = id => document.getElementById(id);
const colors = [0x67ad96,0x88b6ae,0xa7ba86,0x66a49b,0x9abb91,0x75b8b2];
let points=structuredClone(DEFAULT_POINTS), periodic=true, data;
const scene=new THREE.Scene();
scene.background=new THREE.Color('#f4f7f5');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
$('viewport').appendChild(renderer.domElement);
const camera=new THREE.PerspectiveCamera(36,1,.01,100);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.minDistance=1.3;controls.maxDistance=7;
function home(){camera.position.set(2.45,1.95,2.65);controls.target.set(.43,.39,.43);controls.update()}
home();
scene.add(new THREE.HemisphereLight(0xffffff,0x879a8e,2.3));
const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(2,4,3);scene.add(light);
const grid=new THREE.GridHelper(2.4,24,0xc6d4ca,0xe0e7e1);grid.position.set(.5,-.025,.5);scene.add(grid);
const box=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1)),new THREE.LineBasicMaterial({color:0x9bafa3,transparent:true,opacity:.65}));box.position.set(.5,.5,.5);scene.add(box);
function label(text,color,size=.07){
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
 const ctx=canvas.getContext('2d');ctx.font='500 29px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,64,32);
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),depthTest:false,transparent:true}));sprite.scale.set(size*2,size,1);return sprite;
}
[[new THREE.Vector3(1,0,0),0xb9685b,'X'],[new THREE.Vector3(0,1,0),0x579e76,'Y'],[new THREE.Vector3(0,0,1),0x6a91b7,'Z']].forEach(([direction,color,text])=>{
 scene.add(new THREE.ArrowHelper(direction,new THREE.Vector3(),1.18,color,.045,.02));const s=label(text,'#'+color.toString(16),.075);s.position.copy(direction.multiplyScalar(1.25));scene.add(s);
});
const origin=label('0','#879b8d',.045);origin.position.set(-.04,-.04,0);scene.add(origin);
const pointGroup=new THREE.Group(),tetGroup=new THREE.Group(),dualGroup=new THREE.Group();scene.add(pointGroup,tetGroup,dualGroup);
const pointGeometry=new THREE.SphereGeometry(.017,24,16);
const spheres=points.map((p,i)=>{const sphere=new THREE.Mesh(pointGeometry,new THREE.MeshStandardMaterial({color:0x286b5a,roughness:.36}));pointGroup.add(sphere);const text=label('P'+i,'#466956',.052);pointGroup.add(text);return {sphere,text}});
const selection=new THREE.Mesh(new THREE.SphereGeometry(.024,24,16),new THREE.MeshBasicMaterial({color:0xc79549,wireframe:true,transparent:true,opacity:.6}));pointGroup.add(selection);
const tets=TETRAHEDRA.map((_,i)=>{
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));
 const mesh=new THREE.Mesh(geometry,new THREE.MeshPhysicalMaterial({color:colors[i],transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false,roughness:.6}));tetGroup.add(mesh);
 const edgeGeometry=new THREE.BufferGeometry();edgeGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));
 const edges=new THREE.LineSegments(edgeGeometry,new THREE.LineBasicMaterial({color:colors[i],transparent:true,opacity:.75}));tetGroup.add(edges);return {mesh,edges};
});
const centers=TETRAHEDRA.map(()=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(.012,16,12),new THREE.MeshStandardMaterial({color:0xc28036,roughness:.35}));dualGroup.add(mesh);return mesh});
const linkGeometry=new THREE.BufferGeometry();linkGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));
const linkLines=new THREE.LineSegments(linkGeometry,new THREE.LineBasicMaterial({color:0xc17b2f}));dualGroup.add(linkLines);
// A wrapped endpoint may lie outside the primary cube; mark its periodic image there.
const imageCenters=TETRAHEDRA.map(()=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(.008,12,8),new THREE.MeshBasicMaterial({color:0xd19c56}));dualGroup.add(mesh);return mesh});
const faces=[[0,2,1],[0,1,3],[0,3,2],[1,2,3]], edges=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
function update(){
 data=calculate(points,periodic);
 spheres.forEach(({sphere,text},i)=>{sphere.position.fromArray(points[i]);text.position.fromArray(points[i]).add(new THREE.Vector3(.025,.035,.01))});
 selection.position.fromArray(points[+$('point-select').value || 0]);
 tets.forEach(({mesh,edges:line},i)=>{
  const v=data.vertices[i];mesh.geometry.attributes.position.array.set(faces.flatMap(face=>face.flatMap(j=>v[j])));mesh.geometry.attributes.position.needsUpdate=true;mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingSphere();
  line.geometry.attributes.position.array.set(edges.flatMap(edge=>edge.flatMap(j=>v[j])));line.geometry.attributes.position.needsUpdate=true;line.geometry.computeBoundingSphere();
 });
 centers.forEach((mesh,i)=>mesh.position.fromArray(data.barycenters[i]));
 linkGeometry.attributes.position.array.set(data.links.flatMap(link=>[...link.start,...link.end]));linkGeometry.attributes.position.needsUpdate=true;linkGeometry.computeBoundingSphere();
 imageCenters.forEach((mesh,i)=>{const link=data.links[i];mesh.position.fromArray(link.end);mesh.visible=periodic&&link.end.some((x,k)=>Math.abs(x-data.barycenters[link.target][k])>.5)});
 $('mode-badge').textContent=periodic?'PERIODIC':'EUCLIDEAN';$('boundary-description').textContent=periodic?'Minimum-image convention':'Direct Euclidean geometry';
}
function populate(){points.forEach((_,i)=>{const option=document.createElement('option');option.value=i;option.textContent=`P${i} — Vertex ${String(i+1).padStart(2,'0')}`;$('point-select').appendChild(option)})}
function fillInputs(){['x','y','z'].forEach((axis,k)=>$('coord-'+axis).value=points[+$('point-select').value][k].toFixed(2));selection.position.fromArray(points[+$('point-select').value]);$('input-message').textContent=''}
populate();fillInputs();update();
$('point-select').addEventListener('change',fillInputs);
$('point-form').addEventListener('submit',event=>{
 event.preventDefault();const inputs=['x','y','z'].map(axis=>$('coord-'+axis));const values=inputs.map(input=>Number(input.value));
 const invalid=inputs.some((input,k)=>input.value.trim()===''||!Number.isFinite(values[k])||values[k]<0||values[k]>1);
 $('input-message').classList.toggle('error',invalid);
 if(invalid){$('input-message').textContent='Enter a number from 0 to 1 for every coordinate.';return}
 points[+$('point-select').value]=values;update();$('input-message').textContent=`Point P${$('point-select').value} updated.`;
});
$('periodic').addEventListener('change',e=>{periodic=e.target.checked;update()});
[['points-visible',pointGroup],['tets-visible',tetGroup],['links-visible',dualGroup]].forEach(([id,group])=>$(id).addEventListener('change',e=>group.visible=e.target.checked));
$('reset').addEventListener('click',()=>{points=structuredClone(DEFAULT_POINTS);periodic=true;$('periodic').checked=true;['points-visible','tets-visible','links-visible'].forEach(id=>$(id).checked=true);pointGroup.visible=tetGroup.visible=dualGroup.visible=true;$('point-select').value='0';$('input-message').classList.remove('error');fillInputs();update()});
$('home-view').addEventListener('click',home);
$('export').addEventListener('click',()=>{const output={mode:periodic?'periodic':'euclidean',periodic,points:structuredClone(points),tetrahedra:TETRAHEDRA,barycenters:data.barycenters,links:data.links};const url=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='periodic-centroid-cell.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
TETRAHEDRA.forEach((tet,i)=>{const item=document.createElement('div');item.className='tet-item';item.innerHTML=`<strong><i style="background:#${colors[i].toString(16)}"></i>T${i}</strong><span>[ ${tet.join(', ')} ]</span>`;$('tet-list').appendChild(item)});
new ResizeObserver(()=>{const {width,height}=$('viewport').getBoundingClientRect();camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height)}).observe($('viewport'));
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
