import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STORAGE_KEY,serializeWorld,deserializeWorld} from './persistence.js';
const $=id=>document.getElementById(id);
const scene=new THREE.Scene();scene.background=new THREE.Color('#e9edf0');
const world=new THREE.Group();scene.add(world);
const camera=new THREE.PerspectiveCamera(42,1,.1,1000);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.outputColorSpace=THREE.SRGBColorSpace;
$('viewport').append(renderer.domElement);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
function resetView(){camera.position.set(8,6,9);controls.target.set(0,.7,0);controls.update();}resetView();
scene.add(new THREE.HemisphereLight(0xffffff,0x89958e,2.4));
const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(4,8,5);light.castShadow=true;scene.add(light);
const grid=new THREE.GridHelper(100,100,0xb5c0c5,0xd1d9dd);grid.position.y=-.01;scene.add(grid);
let selected=null;
const status=(text,error=false)=>{$('status').textContent=text;$('status').classList.toggle('error',error);};
function refresh(){
  $('objects').replaceChildren();
  world.children.forEach(o=>{const b=document.createElement('button');b.className='object'+(o===selected?' selected':'');const sw=document.createElement('span');sw.className='swatch';if(o.material?.color)sw.style.background='#'+o.material.color.getHexString();b.append(sw,document.createTextNode(o.name||o.type));b.onclick=()=>{selected=o;refresh();};$('objects').append(b);});
  $('count').textContent=`${world.children.length} objects`;
  $('name').value=selected?.name||'';
  ['X','Y','Z'].forEach(k=>{$('pos'+k).value=selected?selected.position[k.toLowerCase()]:'';$('pos'+k).disabled=!selected;});
  $('name').disabled=!selected;$('delete').disabled=!selected;
  $('color').disabled=!selected?.material?.color;if(selected?.material?.color)$('color').value='#'+selected.material.color.getHexString();
}
function addObject(type){
  let o;
  if(type==='Group') {o=new THREE.Group();const a=new THREE.Mesh(new THREE.BoxGeometry(.8,.8,.8),new THREE.MeshStandardMaterial({color:'#78bca6'}));a.position.y=.4;const b=new THREE.Mesh(new THREE.SphereGeometry(.35,32,24),new THREE.MeshStandardMaterial({color:'#e4b16a'}));b.position.set(.65,.35,0);o.add(a,b);}
  else {const g={Box:()=>new THREE.BoxGeometry(1,1,1),Sphere:()=>new THREE.SphereGeometry(.65,32,24),Cylinder:()=>new THREE.CylinderGeometry(.5,.5,1.3,32),Cone:()=>new THREE.ConeGeometry(.6,1.4,32),Torus:()=>new THREE.TorusGeometry(.55,.18,16,48)}[type]();o=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:['#78bca6','#e6b66e','#839fce'][world.children.length%3],roughness:.45}));o.position.y=.7;}
  o.name=`${type} ${world.children.length+1}`;o.position.x=(world.children.length%4-1.5)*1.6;o.userData={id:o.uuid,isUserCreated:true};o.traverse(c=>{c.castShadow=true;c.receiveShadow=true;});world.add(o);selected=o;refresh();
}
$('add').onclick=()=>addObject($('primitive').value);
$('name').oninput=e=>{if(selected){selected.name=e.target.value;refresh();}};
$('color').oninput=e=>{selected?.material?.color?.set(e.target.value);refresh();};
['X','Y','Z'].forEach(k=>$('pos'+k).onchange=e=>{const v=Number(e.target.value);if(selected&&Number.isFinite(v))selected.position[k.toLowerCase()]=v;});
function dispose(o){o.traverse(c=>{c.geometry?.dispose();if(c.material)(Array.isArray(c.material)?c.material:[c.material]).forEach(m=>m.dispose());});}
$('delete').onclick=()=>{if(selected){world.remove(selected);dispose(selected);selected=null;refresh();}};
$('save').onclick=()=>{try{const snapshot=serializeWorld(world.children);deserializeWorld(snapshot).forEach(dispose);const raw=JSON.stringify(snapshot);localStorage.setItem(STORAGE_KEY,raw);status(`World saved · ${snapshot.objects.length} objects`);}catch(e){status(`Save failed: ${e.message}. Saved world was not changed.`,true);}};
function load(auto=false){try{const raw=localStorage.getItem(STORAGE_KEY);if(raw===null){status('No saved world yet.');return false;}const next=deserializeWorld(JSON.parse(raw));const previous=[...world.children];world.clear();world.add(...next);selected=null;previous.forEach(dispose);refresh();status(`${auto?'Restored':'Loaded'} saved world · ${next.length} objects`);return true;}catch(e){status(`Cannot load saved world: ${e.message}. Clear it to start fresh.`,true);return false;}}
$('load').onclick=()=>load();
$('clear').onclick=()=>{try{localStorage.removeItem(STORAGE_KEY);status('Saved world cleared. Current world is unchanged.');}catch(e){status(`Cannot clear saved world: ${e.message}`,true);}};
$('export').onclick=()=>{if(!world.children.length){status('Add an object before exporting.',true);return;}const output=new THREE.Scene();world.children.forEach(o=>output.add(o.clone(true)));new GLTFExporter().parse(output,result=>{const url=URL.createObjectURL(new Blob([JSON.stringify(result)],{type:'model/gltf+json'}));const a=document.createElement('a');a.href=url;a.download='scene.gltf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Exported scene.gltf.');},e=>status(`Export failed: ${e.message}`,true),{binary:false});};
$('resetView').onclick=resetView;
const ray=new THREE.Raycaster();renderer.domElement.addEventListener('pointerdown',e=>{const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);const hit=ray.intersectObjects(world.children,true)[0];if(hit){let o=hit.object;while(o.parent!==world)o=o.parent;selected=o;refresh();}});
new ResizeObserver(()=>{const w=$('viewport').clientWidth,h=$('viewport').clientHeight;if(w&&h){renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}}).observe($('viewport'));
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
function tab(isWorld){$('world').hidden=!isWorld;$('world').style.display=isWorld?'grid':'none';$('drawing').hidden=isWorld;$('worldTab').classList.toggle('active',isWorld);$('canvasTab').classList.toggle('active',!isWorld);if(!isWorld)resizeDrawing();}
$('worldTab').onclick=()=>tab(true);$('canvasTab').onclick=()=>tab(false);
const drawing=$('draw'),ctx=drawing.getContext('2d');let drawingActive=false;
function resizeDrawing(){const r=drawing.getBoundingClientRect();if(drawing.width!==r.width||drawing.height!==r.height){drawing.width=r.width;drawing.height=r.height;}}
drawing.onpointerdown=e=>{drawingActive=true;drawing.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(e.offsetX,e.offsetY);};drawing.onpointermove=e=>{if(drawingActive){ctx.strokeStyle=$('ink').value;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineTo(e.offsetX,e.offsetY);ctx.stroke();}};drawing.onpointerup=drawing.onpointercancel=()=>drawingActive=false;$('clearDrawing').onclick=()=>ctx.clearRect(0,0,drawing.width,drawing.height);
addObject('Box');addObject('Sphere');addObject('Cone');selected=null;refresh();load(true);
