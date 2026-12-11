import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const palette = [{name:'amber',hex:'#e8b653'},{name:'coral',hex:'#df897a'},{name:'sky',hex:'#79aabf'},{name:'lilac',hex:'#ae9dc5'},{name:'ice',hex:'#cfddd6'},{name:'mint',hex:'#9ec6a6'}];
const viewport = $('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#101813');
scene.fog = new THREE.Fog('#101813', 45, 105);
const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
viewport.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label','Interactive three-dimensional ribbon field');
const camera = new THREE.PerspectiveCamera(36,1,.1,200);
const ortho = new THREE.OrthographicCamera(-15,15,10,-10,.1,200);
const controls = new OrbitControls(camera,renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = .08;
controls.minDistance = 13; controls.maxDistance = 70;
controls.maxPolarAngle = Math.PI*.83;
scene.add(new THREE.HemisphereLight('#e9f4e3','#4b5c3c',2.2));
const light = new THREE.DirectionalLight('#fff0d6',3.4); light.position.set(-5,15,8); scene.add(light);
const fill = new THREE.DirectionalLight('#accddf',1.8); fill.position.set(6,3,-12); scene.add(fill);
const grid = new THREE.GridHelper(100,50,'#34412e','#263324'); grid.position.y=-4.5; grid.material.transparent=true;grid.material.opacity=.32;scene.add(grid);
const field = new THREE.Group();scene.add(field);
const ribbons=[];
let selected=null,hovered=null,inspecting=false;
const pointer = new THREE.Vector2(); const raycaster = new THREE.Raycaster();

// Every ribbon is a sampled polyline with a gently twisting, flat cross section.
for(let id=0;id<64;id++){
  const row=id%16, layer=Math.floor(id/16);
  const points=[],positions=[],indices=[];
  const phase=row*.095+layer*.13;
  for(let j=0;j<=160;j++){
    const t=j/160,x=(t-.5)*24;
    const y=1.65*Math.sin(t*Math.PI*2.15+phase)+.68*Math.sin(t*Math.PI*4.1+phase*.6)+layer*.45-.8;
    const z=(row-7.5)*.49+1.35*Math.sin(t*Math.PI*2+phase*.45)+layer*.11;
    const p=new THREE.Vector3(x,y,z);points.push(p);
    const width=.105+.055*Math.sin(Math.PI*t);
    const twist=.25+Math.sin(t*7+phase)*.7;
    positions.push(x,y-Math.sin(twist)*width,z-Math.cos(twist)*width,x,y+Math.sin(twist)*width,z+Math.cos(twist)*width);
    if(j<160){const a=j*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const colorIndex=(Math.floor(row/3)+layer)%6;
  const material=new THREE.MeshStandardMaterial({color:palette[colorIndex].hex,side:THREE.DoubleSide,roughness:.48,metalness:.18});
  const mesh=new THREE.Mesh(geometry,material);mesh.userData.id=id;field.add(mesh);
  let length=0;for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1]);
  const lineGeometry=new THREE.BufferGeometry().setFromPoints(points);
  const line=new THREE.Line(lineGeometry,new THREE.LineBasicMaterial({color:'#e4f4ce',transparent:true,opacity:.85,depthTest:false}));line.visible=false;line.renderOrder=2;field.add(line);
  ribbons.push({id,mesh,line,points,length,colorIndex,defaultColor:colorIndex});
}
function updateHighlights(){for(const r of ribbons){r.mesh.material.emissive.set(r.id===selected?'#637b39':r.id===hovered?'#74825b':'#000000');r.mesh.material.emissiveIntensity=r.id===selected?.35:.23;r.line.visible=r.id===hovered||r.id===selected;}}
function syncUI(){
  const r=selected===null?null:ribbons[selected];
  $('ribbon-id').value=r?r.id:'';
  $('length').textContent=r?`${r.length.toFixed(2)} units`:'—';
  $('color-name').textContent=r?palette[r.colorIndex].name:'—';
  $('color-dot').style.background=r?palette[r.colorIndex].hex:'transparent';
  $('selection-dot').style.opacity=r?'1':'.2';
  $('selected-status').textContent=r?`Ribbon ${String(r.id).padStart(2,'0')} selected`:'No selection';
  $('inspect').disabled=!r;$('inspect').checked=inspecting;
  document.querySelectorAll('.swatch').forEach((b,i)=>{b.disabled=!r;b.classList.toggle('active',!!r&&r.colorIndex===i);b.setAttribute('aria-pressed',String(!!r&&r.colorIndex===i));});
  updateHighlights();
}
function select(id){selected=id;$('id-error').textContent='';if(id===null&&inspecting)setInspect(false);else if(inspecting)frameInspect();syncUI();}
function frameInspect(){
  const r=ribbons[selected];const box=new THREE.Box3().setFromObject(r.mesh);const center=box.getCenter(new THREE.Vector3());const size=box.getSize(new THREE.Vector3());const aspect=viewport.clientWidth/viewport.clientHeight;
  const halfHeight=Math.max(size.y*.85+1.2,(size.x+3)/aspect/2);
  ortho.left=-halfHeight*aspect;ortho.right=halfHeight*aspect;ortho.top=halfHeight;ortho.bottom=-halfHeight;ortho.position.set(center.x,center.y,center.z+40);ortho.up.set(0,1,0);ortho.lookAt(center);ortho.updateProjectionMatrix();
  for(const item of ribbons)item.mesh.visible=item.id===selected;
}
function setInspect(enabled){
  if(enabled&&selected===null)return;
  inspecting=enabled;controls.enabled=!enabled;grid.visible=!enabled;
  setHover(null);
  if(enabled)frameInspect();else for(const r of ribbons)r.mesh.visible=true;
  $('scene-mode').textContent=enabled?'INSPECT VIEW':'FIELD VIEW';$('visible-count').textContent=enabled?'1 object':'64 objects';
  $('camera-status').textContent=enabled?'ORTHOGRAPHIC +':'PERSPECTIVE +';
  $('view-description').innerHTML=enabled?'Isolated ribbon <span>Side view</span>':'Full field <span>Perspective view</span>';
  syncUI();
}
function resetCamera(){if(inspecting)setInspect(false);const mobile=viewport.clientWidth<600;camera.position.set(27,24,32).multiplyScalar(mobile?1.18:1);controls.target.set(0,.1,0);controls.update();}
function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();if(inspecting)frameInspect();}
new ResizeObserver(resize).observe(viewport);
for(const [i,color] of palette.entries()){
  const button=document.createElement('button');button.className='swatch';button.title=color.name;button.setAttribute('aria-label',`Recolor ${color.name}`);button.style.background=color.hex;
  button.addEventListener('click',()=>{if(selected===null)return;const r=ribbons[selected];r.colorIndex=i;r.mesh.material.color.set(color.hex);syncUI();});$('palette').append(button);
}
function selectInput(){const raw=$('ribbon-id').value.trim(),id=Number(raw);if(!raw||!Number.isInteger(id)||id<0||id>=64){$('id-error').textContent='Enter a whole number from 0 to 63.';$('ribbon-id').setAttribute('aria-invalid','true');return;}$('ribbon-id').removeAttribute('aria-invalid');select(id);}
$('ribbon-id').addEventListener('keydown',e=>{if(e.key==='Enter')selectInput();});$('select-id').addEventListener('click',selectInput);
$('clear-colors').addEventListener('click',()=>{for(const r of ribbons){r.colorIndex=r.defaultColor;r.mesh.material.color.set(palette[r.colorIndex].hex);}syncUI();});
$('inspect').addEventListener('change',e=>setInspect(e.target.checked));
$('reset-camera').addEventListener('click',resetCamera);
window.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='i'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){setInspect(!inspecting);}});
function hit(event){const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,inspecting?ortho:camera);return raycaster.intersectObjects(ribbons.filter(r=>r.mesh.visible).map(r=>r.mesh))[0]?.object.userData.id??null;}
function setHover(id){hovered=id;$('hover-status').innerHTML=`HOVER <b>${id===null?'—':'RIBBON '+String(id).padStart(2,'0')}</b>`;$('hover-label').hidden=id===null;if(id!==null)$('hover-label').textContent=`RIBBON / ${String(id).padStart(2,'0')}`;renderer.domElement.style.cursor=id===null?'grab':'pointer';updateHighlights();}
let down=null;
renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};});
renderer.domElement.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5){$('ribbon-id').removeAttribute('aria-invalid');select(hit(e));}down=null;});
renderer.domElement.addEventListener('pointermove',e=>{if(e.buttons)return;setHover(hit(e));const rect=viewport.getBoundingClientRect();$('hover-label').style.left=`${Math.min(e.clientX-rect.left+14,rect.width-105)}px`;$('hover-label').style.top=`${Math.max(0,e.clientY-rect.top-32)}px`;});
renderer.domElement.addEventListener('pointerleave',()=>setHover(null));
resetCamera();resize();select(24);
renderer.setAnimationLoop(()=>{if(!inspecting)controls.update();renderer.render(scene,inspecting?ortho:camera);});
// A small read-only hook makes geometry and state available for local verification.
window.ribbonInspector={getState:()=>({selected,hovered,inspecting,visible:ribbons.filter(r=>r.mesh.visible).length,colors:ribbons.map(r=>palette[r.colorIndex].name),lengths:ribbons.map(r=>r.length),camera:camera.position.toArray(),orbitEnabled:controls.enabled})};
