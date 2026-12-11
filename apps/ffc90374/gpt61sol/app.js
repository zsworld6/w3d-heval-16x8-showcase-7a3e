import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {DEFAULT_POINTS,TETRAHEDRA,calculate} from './geometry.js';

const $=id=>document.getElementById(id);
const colors=['#73a78c','#70a5ac','#9eadd0','#aa9fbd','#a4b586','#86bfa7'];
let points=structuredClone(DEFAULT_POINTS), periodic=true, data;
const scene=new THREE.Scene();scene.background=new THREE.Color('#eff3ed');
const camera=new THREE.PerspectiveCamera(36,1,.01,100);camera.position.set(2.15,1.65,2.4);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
$('viewport').prepend(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(.5,.46,.5);controls.enableDamping=true;controls.minDistance=1.2;controls.maxDistance=7;controls.update();
scene.add(new THREE.HemisphereLight(0xffffff,0x829b83,2.5));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(2,5,3);scene.add(sun);
const grid=new THREE.GridHelper(2.2,22,0xc3cfbd,0xdbe3d5);grid.position.set(.5,-.025,.5);grid.material.transparent=true;grid.material.opacity=.6;scene.add(grid);
const box=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1)),new THREE.LineBasicMaterial({color:0x96a990,transparent:true,opacity:.65}));box.position.set(.5,.5,.5);scene.add(box);
function label(text,color,size=.055){const c=document.createElement('canvas');c.width=128;c.height=64;const ctx=c.getContext('2d');ctx.font='500 33px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,64,32);const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true}));s.scale.set(size*2,size,1);return s;}
const axes=[{end:[1.2,0,0],color:0xa45e4c,text:'X'},{end:[0,1.2,0],color:0x57966c,text:'Y'},{end:[0,0,1.2],color:0x648ca8,text:'Z'}];
axes.forEach(a=>{const arrow=new THREE.ArrowHelper(new THREE.Vector3(...a.end).normalize(),new THREE.Vector3(),1.18,a.color,.045,.02);scene.add(arrow);const l=label(a.text,'#'+a.color.toString(16),.065);l.position.set(...a.end);l.position.multiplyScalar(1.05);scene.add(l);});const origin=label('0','#879382',.045);origin.position.set(-.04,-.04,0);scene.add(origin);
const pointGroup=new THREE.Group(),tetGroup=new THREE.Group(),dualGroup=new THREE.Group(),centerGroup=new THREE.Group();scene.add(pointGroup,tetGroup,dualGroup,centerGroup);
const spheres=points.map((p,i)=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(.018,20,16),new THREE.MeshStandardMaterial({color:0x39584a,roughness:.4}));pointGroup.add(mesh);const name=label('P'+i,'#48624d',.045);pointGroup.add(name);return {mesh,name};});
const cells=TETRAHEDRA.map((t,i)=>{const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));const mesh=new THREE.Mesh(geom,new THREE.MeshPhysicalMaterial({color:colors[i],transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false,roughness:.7}));tetGroup.add(mesh);const edges=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3)),new THREE.LineBasicMaterial({color:colors[i],transparent:true,opacity:.75}));tetGroup.add(edges);const center=new THREE.Mesh(new THREE.OctahedronGeometry(.018),new THREE.MeshStandardMaterial({color:0xd29142,roughness:.4}));centerGroup.add(center);return {geom,edges,center};});
const linkGeometry=new THREE.BufferGeometry();linkGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36),3));dualGroup.add(new THREE.LineSegments(linkGeometry,new THREE.LineBasicMaterial({color:0x9364ad,linewidth:2,depthTest:false,transparent:true,opacity:.95})));
const faces=[[0,2,1],[0,1,3],[0,3,2],[1,2,3]],edgePairs=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
function update(){
  data=calculate(points,periodic);
  spheres.forEach(({mesh,name},i)=>{mesh.position.set(...points[i]);name.position.set(...points[i]);name.position.y+=.045;mesh.material.color.set(i===Number($('point-select').value)?0xc88638:0x39584a);});
  cells.forEach((cell,i)=>{const v=data.vertices[i];cell.geom.attributes.position.array.set(faces.flatMap(f=>f.flatMap(j=>v[j])));cell.geom.attributes.position.needsUpdate=true;cell.geom.computeVertexNormals();cell.geom.computeBoundingSphere();cell.edges.geometry.attributes.position.array.set(edgePairs.flatMap(e=>e.flatMap(j=>v[j])));cell.edges.geometry.attributes.position.needsUpdate=true;cell.edges.geometry.computeBoundingSphere();cell.center.position.set(...data.barycenters[i]);});
  linkGeometry.attributes.position.array.set(data.links.flatMap(l=>[...l.start,...l.end]));linkGeometry.attributes.position.needsUpdate=true;linkGeometry.computeBoundingSphere();
  $('cell-data').innerHTML=TETRAHEDRA.map((t,i)=>`<tr style="--cell-color:${colors[i]}"><td>T${i}</td><td>${t.map(j=>'P'+j).join(' · ')}</td>${data.barycenters[i].map(x=>`<td>${x.toFixed(4)}</td>`).join('')}<td>${data.links.filter(l=>l.cells.includes(i)).map(l=>'T'+l.cells.find(j=>j!==i)).join(' , ')}</td></tr>`).join('');
  $('mode-badge').textContent=periodic?'PERIODIC SPACE':'EUCLIDEAN SPACE';$('scene-status').textContent=periodic?'Periodic boundaries active':'Euclidean boundaries active';$('mode-description').textContent=periodic?'Minimum-image convention':'Direct Euclidean geometry';$('data-description').textContent=periodic?'Wrapped centroids in the unit cube':'Euclidean centroids in the unit cube';
}
function fillInputs(){const p=points[Number($('point-select').value)];['x','y','z'].forEach((a,i)=>$('coord-'+a).value=p[i].toFixed(3));$('error').textContent='';}
$('point-select').innerHTML=points.map((p,i)=>`<option value="${i}">P${i} — Vertex ${String(i+1).padStart(2,'0')}</option>`).join('');
$('point-select').addEventListener('change',()=>{fillInputs();update();});
function apply(){const values=['x','y','z'].map(a=>$('coord-'+a).value.trim());const coordinates=values.map(Number);if(values.some(x=>x==='')||coordinates.some(x=>!Number.isFinite(x)||x<0||x>1)){ $('error').textContent='Enter a number from 0 to 1 for each coordinate.';return;}points[Number($('point-select').value)]=coordinates;fillInputs();update();}
$('apply').addEventListener('click',apply);['x','y','z'].forEach(a=>$('coord-'+a).addEventListener('keydown',e=>{if(e.key==='Enter')apply();}));
$('periodic').addEventListener('change',e=>{periodic=e.target.checked;update();});
function visibility(){pointGroup.visible=$('points-visible').checked;tetGroup.visible=$('tets-visible').checked;dualGroup.visible=$('links-visible').checked;}
['points-visible','tets-visible','links-visible'].forEach(id=>$(id).addEventListener('change',visibility));
$('reset').addEventListener('click',()=>{points=structuredClone(DEFAULT_POINTS);periodic=true;$('periodic').checked=true;['points-visible','tets-visible','links-visible'].forEach(id=>$(id).checked=true);$('point-select').value='0';visibility();fillInputs();update();});
$('export').addEventListener('click',()=>{const payload={mode:periodic?'periodic':'non-periodic',periodic,points:structuredClone(points),tetrahedra:TETRAHEDRA,barycenters:data.barycenters,links:data.links};const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='periodic-centroid-cell.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('home').addEventListener('click',()=>{camera.position.set(2.15,1.65,2.4);controls.target.set(.5,.46,.5);controls.update();});
new ResizeObserver(()=>{const el=$('viewport');camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);}).observe($('viewport'));
fillInputs();update();renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
