import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { campsite } from './campsite.js';
import { serialize,deserialize,dispose,storageKey } from './persistence.js';
import { icon } from './icons.js';

const el=id=>document.getElementById(id);
document.querySelectorAll('[data-i]').forEach(node=>node.innerHTML=icon(node.dataset.i));
const scene=new THREE.Scene();window.__threeScene=scene;
const collection=new THREE.Group();collection.name='World objects';scene.add(collection);collection.add(...campsite());
const roots=()=>{const result=[...collection.children];function visit(node){if(node===collection)return;if(node.userData.isUserCreated)result.push(node);else node.children.forEach(visit);}scene.children.forEach(visit);return result;};
let selected=null,renderer,controls,topView=false;
function notify(message,kind=''){el('status').className=kind;el('status').lastElementChild.textContent=message;}
const themes={van:['#fff0df','#bd7737'],tree:['#eaf1e5','#739266'],fire:['#fbeae2','#c87954'],land:['#f0eadf','#9b8054'],cube:['#eeeaf5','#8c77ae']};
const objectKind=value=>typeof value==='string'&&Object.hasOwn(themes,value)?value:'cube';
function refresh(){
  const nodes=roots(),list=el('objects');list.replaceChildren();el('count').textContent=String(nodes.length).padStart(2,'0');
  for(const obj of nodes){const button=document.createElement('button'),kind=objectKind(obj.userData.icon);button.className='object'+(obj===selected?' selected':'');button.style.setProperty('--tint',themes[kind][0]);button.style.setProperty('--tone',themes[kind][1]);button.innerHTML=`<span class="objicon">${icon(kind)}</span><span class="objname"></span><span class="objtype"></span>`;button.children[1].textContent=obj.name||'Untitled';button.children[2].textContent=obj.type;button.onclick=()=>{selected=selected===obj?null:obj;refresh();};list.append(button);}
  document.querySelector('.inspector')?.remove();if(!selected)return;
  const inspector=document.createElement('div');inspector.className='inspector';inspector.innerHTML='<label>Name<input aria-label="Object name"></label><div class="coords"></div><button>Remove object</button>';inspector.querySelector('input').value=selected.name;inspector.querySelector('input').onchange=event=>{selected.name=event.target.value;refresh();};
  for(const axis of ['x','y','z']){const label=document.createElement('label');label.textContent=axis.toUpperCase();const input=document.createElement('input');input.type='number';input.step='.25';input.value=selected.position[axis];input.setAttribute('aria-label','Position '+axis);input.onchange=()=>{if(Number.isFinite(input.valueAsNumber))selected.position[axis]=input.valueAsNumber;};label.append(input);inspector.children[1].append(label);}
  inspector.querySelector('button').onclick=()=>{selected.removeFromParent();dispose([selected]);selected=null;refresh();};list.after(inspector);
}
function load(auto=false){try{const text=localStorage.getItem(storageKey);if(text===null){notify(auto?'No saved world yet':'No saved world to load');return;}const next=deserialize(text),old=roots();old.forEach(obj=>obj.removeFromParent());next.forEach(obj=>collection.add(obj));dispose(old);selected=null;refresh();notify(auto?'Saved world restored':'World loaded from this device','good');}catch(error){notify(`Could not load saved world: ${error.message}`,'bad');}}
el('save').onclick=()=>{try{localStorage.setItem(storageKey,serialize(roots()));notify('World saved on this device','good');}catch(error){notify(`Save failed: ${error.message}`,'bad');}};
el('load').onclick=()=>load();el('clear').onclick=()=>{try{localStorage.removeItem(storageKey);notify('Saved world cleared','good');}catch{notify('Could not clear saved world','bad');}};
refresh();load(true);
const choices={Box:()=>new THREE.BoxGeometry(.85,.85,.85),Sphere:()=>new THREE.SphereGeometry(.52,24,16),Cone:()=>new THREE.ConeGeometry(.48,1.1,16),Cylinder:()=>new THREE.CylinderGeometry(.45,.45,1,20),Torus:()=>new THREE.TorusGeometry(.44,.15,12,24),Group:()=>new THREE.Group(),Object3D:()=>new THREE.Object3D()};
el('add').onclick=()=>{el('addmenu').hidden=!el('addmenu').hidden;};for(const [type,make] of Object.entries(choices)){const btn=document.createElement('button');btn.textContent=type;btn.onclick=()=>{const made=make(),obj=made.isObject3D?made:new THREE.Mesh(made,new THREE.MeshStandardMaterial({color:'#df9773',roughness:.75}));obj.name=type;obj.position.set(1.2,.7,2);obj.castShadow=obj.receiveShadow=true;obj.userData={id:obj.uuid,isUserCreated:true};collection.add(obj);selected=obj;el('addmenu').hidden=true;refresh();};el('addmenu').append(btn);}
el('export').onclick=async()=>{try{const objects=roots();if(!objects.length)throw Error('No objects to export');const output=new THREE.Scene();for(const obj of objects)output.add(obj.clone(true));const data=await new GLTFExporter().parseAsync(output,{binary:false});const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'model/gltf+json'}));const link=document.createElement('a');link.href=url;link.download='scene.gltf';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('glTF exported','good');}catch(error){notify(`Export failed: ${error.message}`,'bad');}};

const view=el('viewport'),camera=new THREE.PerspectiveCamera(22,1,.1,150);
function home(){if(!controls)return;const target=new THREE.Vector3(0,.68,0);const dist=Math.max(9.25,11.4/camera.aspect)/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));camera.position.copy(new THREE.Vector3(...(topView?[.001,1,0]:[7.8,5.9,10])).normalize().multiplyScalar(dist)).add(target);camera.zoom=1;camera.updateProjectionMatrix();controls.target.copy(target);controls.update();}
try{
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;view.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-label','Interactive 3D campsite with a camper van, pine trees and campfire');
  const background=0xe8eae4;scene.background=new THREE.Color(background);scene.fog=new THREE.Fog(background,31,62);
  scene.add(new THREE.HemisphereLight(0xfff9ed,0xd9ddc9,2.05));const sun=new THREE.DirectionalLight(0xfff4e4,2.05);sun.position.set(-4,9,6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7});sun.shadow.normalBias=.025;sun.shadow.bias=-.00015;scene.add(sun);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(300,300),new THREE.MeshStandardMaterial({color:'#d5d8d0',roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-.60;floor.receiveShadow=true;scene.add(floor);
  const grid=new THREE.GridHelper(160,160,0xaeb5a9,0xaeb5a9);grid.material.transparent=true;grid.material.opacity=.38;grid.position.y=-.591;scene.add(grid);
  controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.48;controls.minDistance=4;controls.maxDistance=40;
  const resize=()=>{if(!view.clientWidth)return;renderer.setSize(view.clientWidth,view.clientHeight,false);camera.aspect=view.clientWidth/view.clientHeight;home();};new ResizeObserver(resize).observe(view);resize();renderer.setAnimationLoop(()=>{if(!el('world').hidden){controls.update();renderer.render(scene,camera);}});
}catch(error){el('viewport').querySelector('.viewlabel').textContent='3D preview unavailable';}
function pointerMode(pan){if(controls)controls.mouseButtons.LEFT=pan?THREE.MOUSE.PAN:THREE.MOUSE.ROTATE;el('pan').classList.toggle('chosen',pan);el('orbit').classList.toggle('chosen',!pan);}
el('orbit').onclick=()=>pointerMode(false);el('pan').onclick=()=>pointerMode(true);el('reset').onclick=()=>{topView=false;el('perspective').children[1].textContent='Perspective';home();};el('perspective').onclick=()=>{topView=!topView;el('perspective').children[1].textContent=topView?'Top view':'Perspective';home();};
for(const [id,amount] of [['zoomIn',1.2],['zoomOut',1/1.2]])el(id).onclick=()=>{camera.zoom=THREE.MathUtils.clamp(camera.zoom*amount,.35,4);camera.updateProjectionMatrix();};

const paper=el('paper'),pen=paper.getContext('2d');paper.width=1600;paper.height=760;let drawing=false;
const point=event=>{const rect=paper.getBoundingClientRect();return [(event.clientX-rect.left)*paper.width/rect.width,(event.clientY-rect.top)*paper.height/rect.height];};paper.onpointerdown=event=>{drawing=true;paper.setPointerCapture(event.pointerId);pen.beginPath();pen.moveTo(...point(event));};paper.onpointermove=event=>{if(drawing){pen.strokeStyle=el('ink').value;pen.lineWidth=4;pen.lineCap='round';pen.lineTo(...point(event));pen.stroke();}};paper.onpointerup=paper.onpointercancel=()=>drawing=false;el('clearDraw').onclick=()=>pen.clearRect(0,0,paper.width,paper.height);
function tab(world){el('world').hidden=el('export').hidden=!world;el('drawing').hidden=world;el('drawTab').classList.toggle('active',!world);el('worldTab').classList.toggle('active',world);el('title').innerHTML=(world?'World Studio':'Draw Studio')+'<span>.</span>';el('subtitle').textContent=world?'Build, explore, and save your own little world.':'Sketch your next idea on a blank canvas.';}
el('drawTab').onclick=()=>tab(false);el('worldTab').onclick=()=>tab(true);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./offline.js').catch(()=>{});
