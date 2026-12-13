import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {defaults,tetrahedra,model} from './geometry.js';

const byId=id=>document.getElementById(id),stage=byId('stage');
const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,30);
camera.position.set(2.65,1.99,3.28);
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.domElement.setAttribute('aria-label','Interactive unit cube with tetrahedra and centroid-dual links');
stage.append(renderer.domElement);
const legend=document.createElement('span');legend.className='centroid-key';legend.textContent='Barycenter';stage.append(legend);
const controls=new OrbitControls(camera,renderer.domElement);
controls.target.set(.5,.47,.5);controls.enableDamping=true;controls.minZoom=.45;controls.maxZoom=5;controls.update();
const group=()=>{const result=new THREE.Group();scene.add(result);return result;};
const pointGroup=group(),cellGroup=group(),dualGroup=group();
const vector=values=>new THREE.Vector3(...values);
function line(start,end,material,parent=scene){
  const shape=new THREE.Line(new THREE.BufferGeometry().setFromPoints([vector(start),vector(end)]),material);
  parent.add(shape);return shape;
}
const stroke=(color,opacity=1)=>new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity});
function label(text,color,height,position,parent=scene){
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
  const ctx=canvas.getContext('2d');ctx.font='bold 40px monospace';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=5;ctx.strokeStyle='#f4f5ee';ctx.strokeText(text,64,34);ctx.fillStyle=color;ctx.fillText(text,64,34);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:false}));sprite.scale.set(height*2,height,1);sprite.position.copy(vector(position));sprite.renderOrder=8;parent.add(sprite);return sprite;
}
const grid=new THREE.GridHelper(1.8,18,0xbfc5b5,0xc7cdbe);grid.position.set(.5,-.006,.5);grid.material.transparent=true;grid.material.opacity=.54;scene.add(grid);
const box=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1)),stroke(0x89917f,.78));box.position.set(.5,.5,.5);scene.add(box);
['X','Y','Z'].forEach((name,axis)=>{
  const end=[0,0,0];end[axis]=1.12;
  const colors=['#a76850','#647957','#5a798b'];line([0,0,0],end,stroke(colors[axis]));
  const arrow=new THREE.Mesh(new THREE.ConeGeometry(.011,.038,10),new THREE.MeshBasicMaterial({color:colors[axis]}));arrow.position.copy(vector(end));arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),vector(end).normalize());scene.add(arrow);
  end[axis]+=.055;label(name,colors[axis],.078,end);
});
label('0','#828978',.047,[-.04,-.03,0]);
const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-2,4,3);scene.add(light,new THREE.AmbientLight(0xffffff,1.55));
const sphere=(radius,material,parent)=>{const mesh=new THREE.Mesh(new THREE.SphereGeometry(radius,20,16),material);parent.add(mesh);return mesh;};
const charcoal=new THREE.MeshStandardMaterial({color:0x363a31,roughness:.4});
const dots=defaults.map(()=>sphere(.020,charcoal,pointGroup));
const tags=defaults.map((_,index)=>label(`P${index}`,'#52594d',.052,[0,0,0],pointGroup));
const cells=tetrahedra.map((_,index)=>{
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(12),3));geo.setIndex([0,1,2,0,2,3,0,3,1,1,3,2]);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:index%2?0xd78a61:0xd16c49,opacity:index%2?.105:.135,side:THREE.DoubleSide,transparent:true,depthWrite:false}));cellGroup.add(mesh);return mesh;
});
const edges=new Map(),edgeMaterial=stroke(0x995738,.77);
tetrahedra.forEach(cell=>cell.forEach((first,index)=>cell.slice(index+1).forEach(second=>{
  const key=[first,second].sort().join(':');if(!edges.has(key))edges.set(key,line([0,0,0],[0,0,0],edgeMaterial,cellGroup));
})));
let points=structuredClone(defaults),data=model(points,true);
const teal=new THREE.MeshBasicMaterial({color:0x347b89,depthTest:false,transparent:true});
const centers=tetrahedra.map(()=>{const mesh=sphere(.014,teal,dualGroup);mesh.renderOrder=5;return mesh;});
const dash=new THREE.LineDashedMaterial({color:0x367a88,dashSize:.024,gapSize:.011,depthTest:false,transparent:true});
const links=data.links.map(()=>{const shape=line([0,0,0],[0,0,0],dash,dualGroup);shape.renderOrder=4;return shape;});
function updatePositions(geo,coords){const attr=geo.attributes.position;coords.forEach((coord,index)=>attr.setXYZ(index,...coord));attr.needsUpdate=true;geo.computeBoundingSphere();}
function refresh(){
  data=model(points,byId('periodic').checked);
  points.forEach((point,index)=>{dots[index].position.copy(vector(point));tags[index].position.set(point[0]+.035,point[1]+.039,point[2]);});
  cells.forEach((mesh,index)=>updatePositions(mesh.geometry,tetrahedra[index].map(vertex=>points[vertex])));
  edges.forEach((shape,key)=>updatePositions(shape.geometry,key.split(':').map(vertex=>points[vertex])));
  centers.forEach((mesh,index)=>mesh.position.copy(vector(data.barycenters[index])));
  links.forEach((shape,index)=>{const {start,end}=data.links[index];updatePositions(shape.geometry,[start,end]);shape.computeLineDistances();});
  byId('mode-info').textContent=data.periodic?'Minimum-image wrapping enabled.':'Direct Euclidean coordinates enabled.';
}
function visibility(){pointGroup.visible=byId('points').checked;cellGroup.visible=byId('tetrahedra').checked;dualGroup.visible=byId('dual').checked;legend.hidden=!dualGroup.visible;}
const inputs=['x','y','z'].map(byId),selector=byId('selector');
points.forEach((_,index)=>selector.add(new Option(`P${index}  —  Point ${index}`,index)));
function populate(){inputs.forEach((input,axis)=>{const value=points[Number(selector.value)][axis];input.value=Number(value.toFixed(2))===value?value.toFixed(2):String(value);input.removeAttribute('aria-invalid');});byId('error').hidden=true;}
selector.addEventListener('change',populate);
const status=text=>{byId('status').textContent=text;};
byId('edit-form').addEventListener('submit',event=>{
  event.preventDefault();const values=inputs.map(input=>Number(input.value));
  const invalid=inputs.map((input,index)=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(input.value.trim())||!Number.isFinite(values[index])||values[index]<0||values[index]>1);
  inputs.forEach((input,index)=>input.setAttribute('aria-invalid',String(invalid[index])));
  if(invalid.includes(true)){byId('error').textContent='Enter a number from 0 to 1 for each coordinate.';byId('error').hidden=false;return;}
  points[Number(selector.value)]=values;refresh();populate();status(`Point P${selector.value} updated`);
});
byId('periodic').addEventListener('change',()=>{refresh();status(data.periodic?'Periodic mode enabled':'Euclidean mode enabled');});
['points','tetrahedra','dual'].forEach(id=>byId(id).addEventListener('change',visibility));
byId('reset').addEventListener('click',()=>{points=structuredClone(defaults);['periodic','points','tetrahedra','dual'].forEach(id=>byId(id).checked=true);selector.value='0';refresh();visibility();populate();status('Defaults restored');});
byId('export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const download=document.createElement('a');download.href=url;download.download='centroid-cell.json';download.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('JSON exported');});
byId('stats').innerHTML=[[points.length,'Points'],[cells.length,'Tetrahedra'],[centers.length,'Barycenters'],[links.length,'Dual links']].map(([count,name])=>`<div><strong>${String(count).padStart(2,'0')}</strong><small>${name}</small></div>`).join('');
new ResizeObserver(()=>{const width=stage.clientWidth,height=stage.clientHeight,aspect=width/height;const half=Math.max(.94,.92/aspect);camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();renderer.setSize(width,height,false);}).observe(stage);
refresh();populate();renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
