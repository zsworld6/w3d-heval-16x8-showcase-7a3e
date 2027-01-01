import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'vibe-draw-world-v1';
const geometries = {
  BoxGeometry: ['width','height','depth','widthSegments','heightSegments','depthSegments'],
  SphereGeometry: ['radius','widthSegments','heightSegments','phiStart','phiLength','thetaStart','thetaLength'],
  CylinderGeometry: ['radiusTop','radiusBottom','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],
  ConeGeometry: ['radius','height','radialSegments','heightSegments','openEnded','thetaStart','thetaLength'],
  PlaneGeometry: ['width','height','widthSegments','heightSegments'],
  TorusGeometry: ['radius','tube','radialSegments','tubularSegments','arc'],
  CircleGeometry: ['radius','segments','thetaStart','thetaLength'],
  DodecahedronGeometry: ['radius','detail'], IcosahedronGeometry: ['radius','detail'], OctahedronGeometry: ['radius','detail'], TetrahedronGeometry: ['radius','detail']
};
const materials = ['MeshStandardMaterial','MeshPhysicalMaterial','MeshPhongMaterial','MeshLambertMaterial','MeshBasicMaterial'];
const materialFields = ['color','emissive','specular','shininess','roughness','metalness','opacity','transparent','wireframe','side','flatShading','depthWrite','depthTest','visible','emissiveIntensity'];
function jsonSafe(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object' || seen.has(value) || (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)) throw new Error('userData must contain only JSON-safe values');
  seen.add(value);
  const result = Array.isArray(value) ? value.map(item => jsonSafe(item, seen)) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, jsonSafe(item, seen)]));
  seen.delete(value); return result;
}
function serializeMaterial(material) {
  if (!material || !materials.includes(material.type)) throw new Error(`Unsupported material: ${material?.type || 'unknown'}`);
  for (const [key, value] of Object.entries(material)) if (value?.isTexture) throw new Error(`Unsupported material texture: ${key}`);
  const properties = {};
  for (const key of materialFields) if (material[key] !== undefined) properties[key] = material[key]?.isColor ? material[key].getHex() : material[key];
  return { type: material.type, properties: jsonSafe(properties) };
}
function serializeObject(object) {
  let type;
  if (object.type === 'Mesh' && !object.isSkinnedMesh && !object.isInstancedMesh) type = 'Mesh';
  else if (object.type === 'Group') type = 'Group';
  else if (object.type === 'Object3D') type = 'Object3D';
  else throw new Error(`Unsupported object: ${object.type}`);
  const result = { type, id: object.uuid, name: object.name, userData: jsonSafe(object.userData), position: object.position.toArray(), rotation: object.rotation.toArray(), scale: object.scale.toArray(), visible: object.visible, castShadow: object.castShadow, receiveShadow: object.receiveShadow, children: object.children.map(serializeObject) };
  if (type === 'Mesh') {
    const geometry = object.geometry;
    if (!geometry || !geometries[geometry.type] || !geometry.parameters) throw new Error(`Unsupported geometry: ${geometry?.type || 'unknown'}`);
    const parameters = {};
    for (const key of geometries[geometry.type]) if (geometry.parameters[key] !== undefined) parameters[key] = geometry.parameters[key];
    result.geometry = { type: geometry.type, parameters: jsonSafe(parameters) };
    result.material = Array.isArray(object.material) ? object.material.map(serializeMaterial) : serializeMaterial(object.material);
  }
  return result;
}
function finiteArray(value, length) { return Array.isArray(value) && value.length === length && value.every(n => typeof n === 'number' && Number.isFinite(n)); }
function deserializeMaterial(data) {
  if (!data || !materials.includes(data.type) || !data.properties || typeof data.properties !== 'object' || Array.isArray(data.properties)) throw new Error('Invalid material');
  const props = data.properties;
  for (const [key, value] of Object.entries(props)) {
    if (!materialFields.includes(key)) throw new Error('Unsupported material property');
    if (['transparent','wireframe','flatShading','depthWrite','depthTest','visible'].includes(key) ? typeof value !== 'boolean' : typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Invalid material property');
  }
  return new THREE[data.type](props);
}
function deserializeObject(data, ids, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 100 || !['Mesh','Group','Object3D'].includes(data.type) || typeof data.id !== 'string' || !data.id || ids.has(data.id) || typeof data.name !== 'string' || !data.userData || typeof data.userData !== 'object' || Array.isArray(data.userData) || !finiteArray(data.position,3) || !finiteArray(data.scale,3) || !Array.isArray(data.rotation) || data.rotation.length !== 4 || !finiteArray(data.rotation.slice(0,3),3) || !['XYZ','YZX','ZXY','XZY','YXZ','ZYX'].includes(data.rotation[3]) || !Array.isArray(data.children) || !['visible','castShadow','receiveShadow'].every(key => typeof data[key] === 'boolean')) throw new Error('Invalid object in snapshot');
  ids.add(data.id); const userData = jsonSafe(data.userData); let object;
  if (data.type === 'Mesh') {
    const geometry = data.geometry;
    if (!geometry || !geometries[geometry.type] || !geometry.parameters || typeof geometry.parameters !== 'object' || Array.isArray(geometry.parameters)) throw new Error('Unsupported geometry in snapshot');
    for (const [key,value] of Object.entries(geometry.parameters)) if (!geometries[geometry.type].includes(key) || (key === 'openEnded' ? typeof value !== 'boolean' : typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 10000 || ((key.toLowerCase().includes('segments') || key === 'detail') && (!Number.isInteger(value) || value < 0 || value > 128)))) throw new Error('Invalid geometry parameters');
    const args = geometries[geometry.type].map(key => geometry.parameters[key]);
    const meshMaterial = Array.isArray(data.material) ? data.material.map(deserializeMaterial) : deserializeMaterial(data.material);
    if (Array.isArray(meshMaterial) && !meshMaterial.length) throw new Error('Invalid material array');
    object = new THREE.Mesh(new THREE[geometry.type](...args), meshMaterial);
  } else object = new THREE[data.type]();
  object.uuid = data.id; object.name = data.name; object.userData = userData;
  object.position.fromArray(data.position); object.rotation.fromArray(data.rotation); object.scale.fromArray(data.scale);
  object.visible = data.visible; object.castShadow = data.castShadow; object.receiveShadow = data.receiveShadow;
  data.children.forEach(child => object.add(deserializeObject(child, ids, depth + 1)));
  return object;
}
function snapshot() { return { version: 1, objects: world.children.map(serializeObject) }; }
function parseSnapshot(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !Array.isArray(data.objects)) throw new Error('Invalid or unsupported snapshot');
  const ids = new Set(); return data.objects.map(item => deserializeObject(item, ids));
}
function status(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }

const scene = new THREE.Scene(); scene.background = new THREE.Color('#f6f6fa');
const camera = new THREE.PerspectiveCamera(38, 1, .1, 200); camera.position.set(9,8,11);
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
$('viewport').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.target.set(0,1,0); controls.maxPolarAngle = Math.PI / 2.05; controls.minDistance = 4; controls.maxDistance = 35;
scene.add(new THREE.HemisphereLight(0xffffff, 0xd7d4e5, 2.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-5, 10, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024,1024); Object.assign(sun.shadow.camera, {left:-15,right:15,top:15,bottom:-15}); sun.shadow.bias = -0.0003; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200), new THREE.MeshStandardMaterial({color:'#f6f6fa', roughness:1})); ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
const grid = new THREE.GridHelper(40,40,0xdedce9,0xe9e8ef); grid.position.y = .005; grid.material.transparent = true; grid.material.opacity = .7; scene.add(grid);
const world = new THREE.Group(); world.name = 'User world'; scene.add(world);
let selected = null;
function makeMesh(type, color, position, name) {
  const geometry = type === 'box' ? new THREE.BoxGeometry(1.5,1.5,1.5) : type === 'sphere' ? new THREE.SphereGeometry(.85,32,20) : type === 'cylinder' ? new THREE.CylinderGeometry(.7,.7,1.5,32) : new THREE.ConeGeometry(.8,1.7,32);
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.7})); mesh.position.set(...position); mesh.name = name; mesh.userData.isUserCreated = true; mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function starter() {
  const base = makeMesh('cylinder','#d9d0f1',[0,.18,0],'Island'); base.geometry.dispose(); base.geometry = new THREE.CylinderGeometry(3.2,3.2,.35,64); world.add(base);
  const house = makeMesh('box','#f5d6c6',[-.5,1.15,0],'Little house'); house.scale.set(1.2,1.25,1.05); world.add(house);
  const roof = makeMesh('cone','#a18bd5',[-.5,2.7,0],'Roof'); roof.geometry.dispose(); roof.geometry = new THREE.ConeGeometry(1.5,1.15,4); roof.rotation.y = Math.PI/4; world.add(roof);
  const door = makeMesh('box','#a38acb',[-.5,.9, .8],'Door'); door.scale.set(.32,.68,.08); world.add(door);
  const tree = new THREE.Group(); tree.name = 'Little tree'; tree.userData.isUserCreated = true; tree.position.set(1.65,.35,.3);
  const trunk = makeMesh('cylinder','#c8a58d',[0,.45,0],'Trunk'); trunk.scale.set(.22,.6,.22); tree.add(trunk);
  const leaves = makeMesh('sphere','#a8d7ba',[0,1.35,0],'Leaves'); leaves.scale.set(.8,1,.8); tree.add(leaves); world.add(tree);
  const ball = makeMesh('sphere','#f1b8a5',[-2,.66,1.3],'Pebble'); ball.scale.set(.38,.38,.38); world.add(ball);
}
function refresh() {
  $('object-count').textContent = world.children.length;
  $('object-list').replaceChildren(...world.children.map(object => { const button = document.createElement('button'); button.className = 'object-row' + (object === selected ? ' active' : ''); const icon = document.createElement('span'); icon.className = 'object-dot'; icon.textContent = object.isGroup ? '♧' : '◇'; const name = document.createElement('span'); name.textContent = object.name || object.type; const eye = document.createElement('span'); eye.className = 'eye'; eye.textContent = '◉'; button.append(icon,name,eye); button.onclick = () => select(object); return button; }));
  $('no-selection').classList.toggle('hidden', !!selected); $('properties').classList.toggle('hidden', !selected);
  if (!selected) return;
  $('object-name').value = selected.name; const mesh = selected.isMesh ? selected : selected.getObjectByProperty('isMesh', true); $('object-color').value = '#' + (mesh?.material?.color?.getHexString() || 'ffffff');
  $('transforms').replaceChildren(...['position','rotation','scale'].map(property => { const row = document.createElement('div'); row.className = 'transform-row'; const label = document.createElement('span'); label.textContent = property[0].toUpperCase()+property.slice(1); row.append(label); ['x','y','z'].forEach(axis => { const input = document.createElement('input'); input.type = 'number'; input.step = '0.1'; input.value = Number(selected[property][axis].toFixed(2)); input.setAttribute('aria-label',`${property} ${axis}`); input.onchange = () => { const number = Number(input.value); if (Number.isFinite(number)) selected[property][axis] = number; }; row.append(input); }); return row; }));
}
function select(object) { selected = object; refresh(); }
function replaceWorld(objects) { world.clear(); world.add(...objects); select(null); }
function load(auto = false) { try { const text = localStorage.getItem(STORAGE_KEY); if (!text) { if (!auto) status('No saved world found on this device.'); return false; } const objects = parseSnapshot(text); replaceWorld(objects); status(auto ? 'Saved world restored on this device.' : 'World loaded successfully.'); return true; } catch (error) { status(`Could not load world: ${error.message}`, true); return false; } }
$('save-world').onclick = () => { try { const text = JSON.stringify(snapshot()); localStorage.setItem(STORAGE_KEY,text); status('World saved on this device.'); } catch (error) { status(`Could not save world: ${error.message}`, true); } };
$('load-world').onclick = () => load();
$('clear-world').onclick = () => { try { localStorage.removeItem(STORAGE_KEY); status('Saved world cleared. Your current scene is unchanged.'); } catch (error) { status(`Could not clear saved world: ${error.message}`,true); } };
if (!load(true)) { starter(); refresh(); }
for (const button of document.querySelectorAll('[data-add]')) button.onclick = () => { const type = button.dataset.add; const names = {box:'Cube',sphere:'Sphere',cylinder:'Cylinder',cone:'Cone'}; const colors = {box:'#aa98e5',sphere:'#f0b5a2',cylinder:'#a6d8bc',cone:'#eacb80'}; const mesh = makeMesh(type,colors[type],[0, .9, 3.8],`${names[type]} ${world.children.length + 1}`); world.add(mesh); select(mesh); };
$('object-name').oninput = event => { if (selected) { selected.name = event.target.value; refresh(); $('object-name').focus(); } };
$('object-color').oninput = event => { if (!selected) return; selected.traverse(object => { if (object.isMesh) (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => material.color?.set(event.target.value)); }); };
$('delete-object').onclick = () => { if (selected) world.remove(selected); select(null); };
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(); let down;
renderer.domElement.addEventListener('pointerdown', event => { down = [event.clientX,event.clientY]; });
renderer.domElement.addEventListener('pointerup', event => { if (!down || Math.hypot(event.clientX-down[0],event.clientY-down[1]) > 5) return; const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height)*2+1); raycaster.setFromCamera(pointer,camera); const hit = raycaster.intersectObjects(world.children,true)[0]; let object = hit?.object; while (object && object.parent !== world) object = object.parent; select(object || null); });
$('zoom-in').onclick = () => { camera.position.lerp(controls.target,.2); controls.update(); }; $('zoom-out').onclick = () => { camera.position.sub(controls.target).multiplyScalar(1.25).add(controls.target); controls.update(); };
$('export').onclick = () => { const exporter = new GLTFExporter(); exporter.parse(world, result => { const blob = new Blob([JSON.stringify(result,null,2)],{type:'model/gltf+json'}); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'vibe-draw-world.gltf'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href),1000); }, error => status(`Export failed: ${error.message}`,true), {binary:false}); };
function resize() { const width = $('viewport').clientWidth, height = $('viewport').clientHeight; if (!width || !height) return; renderer.setSize(width,height,false); camera.aspect = width/height; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe($('viewport')); resize(); function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); } animate();
$('canvas-tab').onclick = () => { $('world-view').classList.add('hidden'); $('canvas-view').classList.remove('hidden'); $('canvas-tab').classList.add('active'); $('world-tab').classList.remove('active'); sizeDrawing(); };
$('world-tab').onclick = () => { $('canvas-view').classList.add('hidden'); $('world-view').classList.remove('hidden'); $('world-tab').classList.add('active'); $('canvas-tab').classList.remove('active'); resize(); };
const drawing = $('drawing'), context = drawing.getContext('2d'); let drawingActive = false, erasing = false;
function sizeDrawing() { if (drawing.width !== drawing.clientWidth || drawing.height !== drawing.clientHeight) { drawing.width = drawing.clientWidth; drawing.height = drawing.clientHeight; } }
drawing.addEventListener('pointerdown', event => { drawingActive = true; drawing.setPointerCapture(event.pointerId); context.beginPath(); context.moveTo(event.offsetX,event.offsetY); });
drawing.addEventListener('pointermove', event => { if (!drawingActive) return; context.globalCompositeOperation = erasing ? 'destination-out' : 'source-over'; context.strokeStyle = '#7562dc'; context.lineWidth = erasing ? 25 : 3; context.lineCap = 'round'; context.lineTo(event.offsetX,event.offsetY); context.stroke(); });
drawing.addEventListener('pointerup', () => drawingActive = false); $('pen').onclick = () => { erasing = false; $('pen').classList.add('selected'); $('erase').classList.remove('selected'); }; $('erase').onclick = () => { erasing = true; $('erase').classList.add('selected'); $('pen').classList.remove('selected'); }; $('clear-drawing').onclick = () => context.clearRect(0,0,drawing.width,drawing.height);
