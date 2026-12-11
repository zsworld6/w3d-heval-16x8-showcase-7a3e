import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
import { KEY, baseline, validateBookmark } from './poses.js';
const $ = id => document.getElementById(id);
const asset = path => new URL(path, import.meta.url).href;
let mesh, controls, selected = '', bookmarks = [], pose = structuredClone(baseline);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
camera.position.set(0,0,5);
const renderer = new THREE.WebGLRenderer({canvas:$('canvas'),antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const outline = new OutlineEffect(renderer,{defaultColor:[0,0,0],defaultAlpha:0.8,defaultThickness:0.01});
function makeControls() { controls = new ArcballControls(camera,renderer.domElement,scene); controls.enableAnimations=false; controls.setGizmosVisible(false); }
makeControls();
scene.background = new THREE.CubeTextureLoader().load(['posx','negx','posy','negy','posz','negz'].map(f=>asset(`SantaMariaDeiMiracoli/${f}.jpg`)));
scene.add(new THREE.AmbientLight(0xffffff,0.3));
const light = new THREE.DirectionalLight(0xffffff,1); light.position.set(0,0,1); scene.add(light);
function status(message,error=false) { $('status').textContent=message; $('status').classList.toggle('error',error); }
function syncInputs() { document.querySelectorAll('[data-pose]').forEach(input=>{const [g,a]=input.dataset.pose.split('.');input.value=a ? pose[g][a] : pose[g];input.removeAttribute('aria-invalid');}); }
function applyPose(value) {
 pose=structuredClone(value);
 if(mesh){mesh.position.set(...pose.position);mesh.rotation.set(...pose.rotationDeg.map(THREE.MathUtils.degToRad),'XYZ');mesh.scale.setScalar(pose.scale);mesh.updateMatrixWorld(true);}
 syncInputs();
}
function capture(name) {
 // Arcball pans its gizmo center independently of the public target property.
 return validateBookmark({version:1,name,model:pose,camera:{position:camera.position.toArray(),target:controls._gizmos.position.toArray()}});
}
function restore(b) {
 controls.dispose();camera.position.fromArray(b.camera.position);camera.up.set(0,1,0);camera.zoom=1;camera.updateProjectionMatrix();
 makeControls();controls.target.fromArray(b.camera.target);controls.setCamera(camera);controls.update();controls.setGizmosVisible(false);applyPose(b.model);
}
function renderBookmarks() {
 $('bookmarks').replaceChildren(new Option('Select a bookmark',''),...bookmarks.map(b=>new Option(b.name,b.name)));
 $('bookmarks').value=selected;$('delete').disabled=$('export').disabled=!selected;$('count').textContent=String(bookmarks.length).padStart(2,'0');
}
function persist(next,name) {localStorage.setItem(KEY,JSON.stringify({version:1,selected:name,bookmarks:next}));bookmarks=next;selected=name;renderBookmarks();}
function save(b) {
 if(bookmarks.some(item=>item.name===b.name)&&!confirm(`Overwrite bookmark "${b.name}"?`))return false;
 persist(bookmarks.filter(item=>item.name!==b.name).concat(b),b.name);return true;
}
document.querySelectorAll('[data-pose]').forEach(input=>input.addEventListener('input',()=>{
 const next=structuredClone(pose),[g,a]=input.dataset.pose.split('.'),value=input.value.trim()?Number(input.value):NaN;
 if(a)next[g][a]=value;else next[g]=value;
 try{validateBookmark({...capture('Current pose'),model:next});applyPose(next);status('Pose updated');}
 catch(e){input.setAttribute('aria-invalid','true');status(e.message,true);}
}));
$('reset').onclick=()=>{applyPose(baseline);status('Baseline pose restored');};
$('save').onclick=()=>{try{if(save(capture($('name').value))){$('name').value='';status('Bookmark saved');}}catch(e){status(e.message,true);}};
$('bookmarks').onchange=()=>{const name=$('bookmarks').value;try{persist(bookmarks,name);if(name)restore(bookmarks.find(b=>b.name===name));status(name?`Restored ${name}`:'No bookmark selected');}catch(e){$('bookmarks').value=selected;status(e.message,true);}};
$('delete').onclick=()=>{if(!selected||!confirm(`Delete bookmark "${selected}"?`))return;try{persist(bookmarks.filter(b=>b.name!==selected),'');status('Bookmark deleted');}catch(e){status(e.message,true);}};
$('export').onclick=()=>{
 const b=bookmarks.find(b=>b.name===selected);if(!b)return;
 const json=JSON.stringify(b,null,2);$('json').value=json;
 const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='sketchsphere-pose.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Bookmark exported');
};
$('import').onclick=()=>{try{let data;try{data=JSON.parse($('json').value);}catch{throw Error('Invalid JSON. Check the pasted document.');}const b=validateBookmark(data);if(save(b)){restore(b);status(`Imported ${b.name}`);}}catch(e){status(e.message,true);}};
try{
 const raw=localStorage.getItem(KEY);
 if(raw){const data=JSON.parse(raw);if(data.version!==1||!Array.isArray(data.bookmarks)||typeof data.selected!=='string')throw Error();
 const loaded=data.bookmarks.map(validateBookmark);if(new Set(loaded.map(b=>b.name)).size!==loaded.length||(data.selected&&!loaded.some(b=>b.name===data.selected)))throw Error();
 bookmarks=loaded;selected=data.selected;if(selected)restore(bookmarks.find(b=>b.name===selected));}
}catch{status('Saved bookmarks could not be read. Storage has not been changed.',true);}
renderBookmarks();syncInputs();
function resize(){const {width,height}=$('canvas-holder').getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe($('canvas-holder'));resize();
try{
 const [geometry,vertexShader,fragmentShader]=await Promise.all([new STLLoader().loadAsync(asset('low_drogon-scaled.stl')),fetch(asset('shader.vert')).then(r=>r.text()),fetch(asset('shader.frag')).then(r=>r.text())]);
 const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:{lightPosition:{value:new THREE.Vector4(0,0,1,0)}}});
 mesh=new THREE.Mesh(geometry,material);scene.add(mesh);applyPose(pose);$('loading').hidden=true;$('model-state').textContent='MODEL READY';
 renderer.setAnimationLoop(()=>{controls.update();outline.render(scene,camera);});
}catch(e){status(`Model could not load: ${e.message}`,true);}
