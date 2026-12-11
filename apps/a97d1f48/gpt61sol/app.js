import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
const palette = { amber: '#dfb35f', coral: '#dc8d7e', sky: '#7faac7', lilac: '#b3a0cf', ice: '#b6cfcc', mint: '#a4bf89' };
const names = Object.keys(palette);
const host = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#101613');
scene.fog = new THREE.Fog('#101613', 44, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 180);
const ortho = new THREE.OrthographicCamera(-20,20,10,-10,.1,180);
let activeCamera = camera;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .075;
controls.minDistance = 13;
controls.maxDistance = 75;
controls.maxPolarAngle = Math.PI * .48;
scene.add(new THREE.HemisphereLight('#f0fff2', '#293329', 2.4));
const light = new THREE.DirectionalLight('#fff2d6', 2.1);
light.position.set(-6,18,8);scene.add(light);
const grid = new THREE.GridHelper(100, 50, '#344239', '#26342b');
grid.position.y = -4.1;
grid.material.transparent = true;grid.material.opacity=.27;scene.add(grid);

const ribbons = [];
const meshes = [];
let selected = null, hovered = null, inspecting = false;
let pointerDown = null;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

// Every path is sampled from the same analytic field, without random state.
for(let r=0;r<60;r++) {
  const lane = (r-29.5)*.255;
  const points=[];
  for(let j=0;j<128;j++) {
    const t=j/127, x=(t-.5)*29;
    const y=2.9*Math.sin(x*.235+lane*.18)+1.1*Math.sin(x*.43-lane*.3)+.65*Math.cos(lane*.48)+.07*lane;
    const z=lane+1.25*Math.sin(x*.24+lane*.17);
    points.push(new THREE.Vector3(x,y,z));
  }
  let length=0;
  const positions=[], normals=[], indices=[];
  for(let j=0;j<points.length;j++) {
    if(j)length+=points[j].distanceTo(points[j-1]);
    const p=points[j];
    const tangent=points[Math.min(j+1,127)].clone().sub(points[Math.max(0,j-1)]).normalize();
    const across=new THREE.Vector3(-tangent.z, .16*Math.cos(p.x*.2+lane*.2), tangent.x).normalize().multiplyScalar(.083);
    const normal=new THREE.Vector3().crossVectors(across,tangent).normalize();
    for(const sign of [-1,1]){const v=p.clone().addScaledVector(across,sign);positions.push(v.x,v.y,v.z);normals.push(normal.x,normal.y,normal.z);}
    if(j<127){const a=j*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setIndex(indices);geometry.computeBoundingSphere();
  const colorName=names[Math.floor(r/10)];
  const material=new THREE.MeshStandardMaterial({color:palette[colorName],roughness:.65,metalness:.12,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);mesh.userData.id=r+1;
  scene.add(mesh);meshes.push(mesh);
  ribbons.push({id:r+1,mesh,points,length,colorName,defaultColor:colorName});
}

function paint(){
  for(const ribbon of ribbons){
    const mat=ribbon.mesh.material;
    mat.color.set(palette[ribbon.colorName]);
    mat.emissive.set(ribbon.id===selected?'#c8edab':ribbon.id===hovered?'#ffffff':'#000000');
    mat.emissiveIntensity=ribbon.id===selected?.33:ribbon.id===hovered?.22:0;
    mat.transparent=selected!==null&&!inspecting&&ribbon.id!==selected;
    mat.opacity=mat.transparent?.79:1;
  }
}
function updateUI(){
  const ribbon=ribbons[selected-1];
  $('selection-status').textContent=ribbon?'01 ACTIVE':'NONE ACTIVE';
  $('ribbon-id').value=ribbon?String(selected):'';
  $('length').textContent=ribbon?`${ribbon.length.toFixed(2)} units`:'—';
  $('color-name').textContent=ribbon?ribbon.colorName:'—';
  $('color-dot').style.background=ribbon?palette[ribbon.colorName]:'transparent';
  $('inspect-toggle').disabled=!ribbon;
  for(const button of $('palette').children){button.disabled=!ribbon;button.classList.toggle('active',!!ribbon&&ribbon.colorName===button.dataset.color);button.setAttribute('aria-pressed',String(!!ribbon&&ribbon.colorName===button.dataset.color));}
  $('id-error').textContent='';
  paint();
}
function select(id){
  selected=id;
  if(inspecting){if(id===null)setInspect(false);else frameInspect();}
  updateUI();
}
for(const name of names){
  const button=document.createElement('button');button.className='swatch';button.style.setProperty('--swatch',palette[name]);button.dataset.color=name;button.title=name;button.setAttribute('aria-label',`Recolor ${name}`);
  button.addEventListener('click',()=>{if(selected!==null){ribbons[selected-1].colorName=name;updateUI();}});$('palette').appendChild(button);
}
function inputSelect(){
  const raw=$('ribbon-id').value.trim();
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<1||Number(raw)>60){$('id-error').textContent='Enter a whole number from 1 to 60.';return;}
  select(Number(raw));
}
$('ribbon-id').addEventListener('keydown',e=>{if(e.key==='Enter')inputSelect();});
$('select-id').addEventListener('click',inputSelect);
$('clear-colors').addEventListener('click',()=>{for(const r of ribbons)r.colorName=r.defaultColor;updateUI();});
function frameInspect(){
  const r=ribbons[selected-1];
  for(const ribbon of ribbons)ribbon.mesh.visible=ribbon.id===selected;
  const box=new THREE.Box3().setFromPoints(r.points);const center=box.getCenter(new THREE.Vector3());const size=box.getSize(new THREE.Vector3());
  const aspect=host.clientWidth/host.clientHeight;
  const halfHeight=Math.max(size.y*.85, (size.x/2+2)/aspect, 5);
  ortho.left=-halfHeight*aspect;ortho.right=halfHeight*aspect;ortho.top=halfHeight;ortho.bottom=-halfHeight;
  ortho.position.set(center.x,center.y,center.z+40);ortho.lookAt(center);ortho.updateProjectionMatrix();
  $('isolated-id').textContent=`#${String(selected).padStart(3,'0')}`;
}
function setInspect(enabled){
  if(enabled&&selected===null)return;
  inspecting=enabled;controls.enabled=!enabled;activeCamera=enabled?ortho:camera;grid.visible=!enabled;
  if(enabled)frameInspect();else for(const r of ribbons)r.mesh.visible=true;
  $('inspect-toggle').setAttribute('aria-checked',String(enabled));
  $('scene-title').textContent=enabled?'RIBBON / ORTHOGRAPHIC':'FIELD / PERSPECTIVE';
  $('view-description').innerHTML=enabled?'Side orthographic view<span>Orbit camera paused</span>':'Perspective view<span>Orbit camera enabled</span>';
  $('visible-count').textContent=enabled?'01 / 60 VISIBLE':'60 / 60 VISIBLE';
  $('inspect-badge').hidden=!enabled;
  document.querySelector('.scene-caption').hidden=enabled;
  hovered=null;updateHover();paint();
}
$('inspect-toggle').addEventListener('click',()=>setInspect(!inspecting));
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='i'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)&&selected!==null)setInspect(!inspecting);});
function resetCamera(){
  if(inspecting)setInspect(false);
  camera.position.set(25,21,30);controls.target.set(0,0,0);controls.update();
}
$('reset-camera').addEventListener('click',resetCamera);
function hit(event){
  const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
  raycaster.setFromCamera(pointer,activeCamera);
  return raycaster.intersectObjects(meshes.filter(mesh=>mesh.visible),false)[0]?.object.userData.id??null;
}
function updateHover(){ $('hover-label').innerHTML=hovered===null?'HOVER <b>—</b>':`HOVER <b>#${String(hovered).padStart(3,'0')}</b>`;renderer.domElement.style.cursor=hovered?'pointer':inspecting?'default':'grab';}
renderer.domElement.addEventListener('pointermove',event=>{const next=hit(event);if(next!==hovered){hovered=next;updateHover();paint();}});
renderer.domElement.addEventListener('pointerleave',()=>{hovered=null;updateHover();paint();});
renderer.domElement.addEventListener('pointerdown',event=>{pointerDown={x:event.clientX,y:event.clientY};});
renderer.domElement.addEventListener('pointerup',event=>{if(pointerDown&&Math.hypot(event.clientX-pointerDown.x,event.clientY-pointerDown.y)<5)select(hit(event));pointerDown=null;});
function resize(){const width=host.clientWidth,height=host.clientHeight;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();if(inspecting)frameInspect();}
new ResizeObserver(resize).observe(host);
resetCamera();resize();select(24);
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,activeCamera);});
