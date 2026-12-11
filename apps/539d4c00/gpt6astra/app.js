import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { validateRoute, sampleRoute } from './routes.js';

const $ = id => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#25292b');
const camera = new THREE.PerspectiveCamera(42, 1, .1, 200);
camera.position.set(10, 8, 12);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('viewport').prepend(renderer.domElement);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, .6, 0); orbit.enableDamping = true; orbit.maxDistance = 70; orbit.minDistance = .5;
scene.add(new THREE.HemisphereLight(0xe9f1ff, 0x676758, 2.8));
const sun = new THREE.DirectionalLight(0xffffff, 3.5);
sun.position.set(3, 10, 5); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = -12; sun.shadow.camera.right = 12; sun.shadow.camera.top = 12; sun.shadow.camera.bottom = -12; sun.shadow.normalBias = .03;
scene.add(sun);
const grid = new THREE.GridHelper(40, 40, 0x535b5c, 0x373f41); grid.position.y = -.01; scene.add(grid);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: .22 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.02; ground.receiveShadow = true; scene.add(ground);
const transform = new TransformControls(camera, renderer.domElement); transform.setMode('translate'); transform.setSize(.75); scene.add(transform);
transform.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; if (e.value && current()) current().playing = false; });
transform.addEventListener('objectChange', () => syncPosition());
const models = new Map(); let selected = ''; let gizmo = false; let pathLine; let markers; let skyTexture;
const current = () => models.get(selected);
function addModel(id, object, route) {
  if (models.has(id)) return;
  object.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(object); models.set(id, { id, object, route, time: 0, playing: false });
  object.position.fromArray(sampleRoute(route, 0));
}
function loadDemo() {
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshStandardMaterial({ color: '#c4e99a', roughness: .48, metalness: .08 }));
  cube.rotation.y = .12;
  addModel('demo-cube', cube, validateRoute([{time:0,position:[-2,.85,0]},{time:2,position:[-2,.85,-2.5]},{time:4,position:[2,.85,-2.5]},{time:6,position:[2,.85,1.8]},{time:8,position:[-2,.85,0]}]));
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 4), new THREE.MeshStandardMaterial({ color: '#a397d6', roughness:.5, metalness:.1 }));
  pyramid.rotation.y = Math.PI / 4;
  addModel('demo-pyramid', pyramid, validateRoute([{time:0,position:[2,1.1,.5]},{time:3,position:[3,1.1,-3]},{time:6,position:[-1,1.1,-3]},{time:9,position:[2,1.1,.5]}]));
  selectModel(selected || 'demo-cube');
}
function drawRoute() {
  for (const old of [pathLine, markers]) if (old) { scene.remove(old); old.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  const m = current(); if (!m) return;
  const points = m.route.map(f => new THREE.Vector3(f.position[0], .025, f.position[2]));
  pathLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: 0xb6cf87, dashSize: .14, gapSize: .12, transparent: true, opacity: .6 }));
  pathLine.computeLineDistances(); scene.add(pathLine);
  markers = new THREE.Group(); points.forEach(p => { const marker = new THREE.Mesh(new THREE.RingGeometry(.07, .11, 24), new THREE.MeshBasicMaterial({ color:0xd4edaa, side: THREE.DoubleSide })); marker.rotation.x = -Math.PI/2; marker.position.copy(p); markers.add(marker); }); scene.add(markers);
}
function renderList() {
  $('model-list').replaceChildren(); $('model-select').replaceChildren();
  for (const m of models.values()) {
    const option = new Option(m.id, m.id); $('model-select').add(option);
    const b = document.createElement('button'); b.className = 'model-item' + (m.id === selected ? ' selected' : '');
    const icon = document.createElement('span'); icon.className = 'model-icon'; icon.textContent = m.id.includes('pyramid') ? '△' : '◇';
    const label = document.createElement('span'); const name = document.createElement('strong'); name.textContent = m.id; const detail = document.createElement('small'); detail.textContent = `${m.route.length} keyframes · ${m.route.at(-1).time.toFixed(1)}s`; label.append(name, detail);
    const dot = document.createElement('span'); dot.className = 'dot'; b.append(icon, label, dot); b.onclick = () => selectModel(m.id); $('model-list').append(b);
  }
  $('model-select').value = selected; $('count').textContent = String(models.size).padStart(2, '0');
}
function selectModel(id) {
  selected = id; const m = current(); renderList();
  $('route').value = '[\n' + m.route.map(f => `  { "time": ${f.time},\n    "position": [${f.position.join(', ')}] }`).join(',\n') + '\n]';
  $('error').textContent = ''; $('apply-status').textContent = 'Route is up to date';
  $('selected-label').textContent = id; $('timeline-model').textContent = id;
  $('scrub').max = m.route.at(-1).time;
  $('route-duration').textContent = `Duration: ${m.route.at(-1).time.toFixed(2)}s`;
  $('key-count').textContent = `${m.route.length} KEYFRAMES`;
  $('ticks').replaceChildren(); for(let i=0;i<5;i++){const s=document.createElement('span');s.textContent=(m.route.at(-1).time*i/4).toFixed(1)+'s';$('ticks').append(s);}
  transform.detach(); if (gizmo) transform.attach(m.object);
  drawRoute(); syncUI();
}
function syncPosition() { if (!current()) return; ['x','y','z'].forEach(a => { if (document.activeElement !== $('pos-'+a)) $('pos-'+a).value = current().object.position[a].toFixed(2); }); }
function syncUI() { const m = current(); if (!m) return; $('time').innerHTML = `${m.time.toFixed(2)} <small>/ ${m.route.at(-1).time.toFixed(2)} s</small>`; $('scrub').value = m.time; $('play-state').textContent = m.playing ? 'PLAYING' : 'PAUSED'; syncPosition(); }
function seek(time) { const m=current(); m.time=Math.max(0,Math.min(time,m.route.at(-1).time)); m.object.position.fromArray(sampleRoute(m.route,m.time)); syncUI(); }
$('demo').onclick = loadDemo;
$('model-select').onchange = e => selectModel(e.target.value);
$('scrub').oninput = e => { current().playing=false; seek(Number(e.target.value)); };
$('play').onclick = () => { const m=current(); if(m.time>=m.route.at(-1).time) seek(0); m.playing=true; syncUI(); };
$('pause').onclick = () => {current().playing=false;syncUI();};
$('restart').onclick = () => {current().playing=false;seek(0);};
$('apply').onclick = () => {
  try { const route = validateRoute(JSON.parse($('route').value)); const m=current(); m.route=route; m.time=0; m.playing=false; m.object.position.fromArray(sampleRoute(route,0)); selectModel(m.id); $('apply-status').textContent='Route applied successfully'; }
  catch(e) { $('error').textContent=e instanceof SyntaxError ? 'Invalid JSON. Check your syntax and try again.' : e.message; }
};
$('route').oninput = () => {$('apply-status').textContent='Unapplied changes';};
['x','y','z'].forEach(a => $('pos-'+a).onchange = e => {const n=Number(e.target.value);if(Number.isFinite(n)){current().playing=false;current().object.position[a]=n;syncUI();}});
$('translate').onclick = () => {gizmo=!gizmo;$('translate').classList.toggle('active',gizmo);if(gizmo)transform.attach(current().object);else transform.detach();};
$('grid').onchange = e => {grid.visible=e.target.checked;};
$('theme').onclick = () => {const light=document.body.classList.toggle('light');if(!$('sky').checked)scene.background=new THREE.Color(light?'#dce2d8':'#25292b');};
$('sky').onchange = async e => {
  if(e.target.checked){try{if(!skyTexture){skyTexture=await new RGBELoader().loadAsync('./source/public/assets/kloppenheim_02_puresky_2k.hdr');skyTexture.mapping=THREE.EquirectangularReflectionMapping;}if($('sky').checked){scene.background=skyTexture;scene.environment=skyTexture;}}catch(err){$('error').textContent='Could not load the local skybox.';}}
  else {scene.background=new THREE.Color(document.body.classList.contains('light')?'#dce2d8':'#25292b');scene.environment=null;}
};
$('reset-view').onclick = () => {camera.position.set(10,8,12);orbit.target.set(0,.6,0);};
$('frame').onclick = () => {const box=new THREE.Box3().setFromObject(current().object);const center=box.getCenter(new THREE.Vector3());const size=Math.max(box.getSize(new THREE.Vector3()).length(),2);orbit.target.copy(center);camera.position.copy(center).add(new THREE.Vector3(1,.7,1).multiplyScalar(size*1.3));};
$('capture').onclick = () => {renderer.render(scene,camera);const a=document.createElement('a');a.download='web-render-scene.png';a.href=renderer.domElement.toDataURL('image/png');a.click();};
$('load').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file=e.target.files[0];if(!file)return;
  try {
    const ext=file.name.split('.').pop().toLowerCase(); let object;
    if(ext==='obj')object=new OBJLoader().parse(await file.text());
    else if(ext==='fbx')object=new FBXLoader().parse(await file.arrayBuffer(),'');
    else if(ext==='glb'||ext==='gltf')object=(await new GLTFLoader().parseAsync(await file.arrayBuffer(),'')).scene;
    else if(ext==='splat') {
      const buffer=await file.arrayBuffer();if(buffer.byteLength%32)throw new Error('Invalid splat file.');
      const view=new DataView(buffer), positions=[], colors=[];
      for(let i=0;i<buffer.byteLength;i+=32){positions.push(view.getFloat32(i,true),-view.getFloat32(i+4,true),-view.getFloat32(i+8,true));colors.push(view.getUint8(i+24)/255,view.getUint8(i+25)/255,view.getUint8(i+26)/255);}
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));object=new THREE.Points(geometry,new THREE.PointsMaterial({size:.035,vertexColors:true}));
    }else throw new Error('Unsupported model format.');
    let id=file.name;let i=2;while(models.has(id))id=`${file.name} (${i++})`;
    const p=object.position.toArray();addModel(id,object,validateRoute([{time:0,position:p},{time:5,position:[...p]}]));selectModel(id);$('frame').click();
  }catch(err){$('error').textContent=`Model load failed: ${err.message}`;}
  e.target.value='';
};
const resize = new ResizeObserver(() => {const el=$('viewport');renderer.setSize(el.clientWidth,el.clientHeight);camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();});resize.observe($('viewport'));
loadDemo();$('translate').classList.remove('active');
let last=performance.now();
function animate(now){requestAnimationFrame(animate);const delta=(now-last)/1000;last=now;for(const m of models.values())if(m.playing){m.time=Math.min(m.route.at(-1).time,m.time+delta);m.object.position.fromArray(sampleRoute(m.route,m.time));if(m.time>=m.route.at(-1).time)m.playing=false;}syncUI();orbit.update();renderer.render(scene,camera);}requestAnimationFrame(animate);
