import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const defaults = { amplitude: 6, wavelength: 24, phase: 0, resolution: 100 };
const limits = { amplitude: [1,15], wavelength: [8,60], phase: [0,6.28], resolution: [16,200] };
const viewport = $('viewport');
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
catch { $('render-error').hidden = false; }
if (renderer) {
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0xe9efec, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe9efec, 150, 280);
const camera = new THREE.PerspectiveCamera(39, 1, .1, 500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 48; controls.maxDistance = 195;
controls.maxPolarAngle = Math.PI * .48;
controls.target.set(0,-5,0);
function home() { camera.position.set(91, 77, 102); controls.target.set(0,-5,0); controls.update(); }
home();
scene.add(new THREE.HemisphereLight(0xf6fff7, 0x597c75, 2.5));
const light = new THREE.DirectionalLight(0xfff8dd, 2.6); light.position.set(-35,70,30); scene.add(light);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000,2000),new THREE.MeshBasicMaterial({color:0xe9efec}));
floor.rotation.x = -Math.PI/2; floor.position.y=-20; scene.add(floor);
const grid = new THREE.GridHelper(112, 28, 0xb9cbbf, 0xd0dcd1); grid.position.y=-19.85; scene.add(grid);
const sea = new THREE.Mesh(new THREE.PlaneGeometry(80,80),new THREE.MeshPhysicalMaterial({color:0x9acfc6,transparent:true,opacity:.22,roughness:.3,metalness:.05,side:THREE.DoubleSide,depthWrite:false}));
sea.rotation.x=-Math.PI/2; sea.renderOrder=2; scene.add(sea);
const seaOutline = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-40,0,-40),new THREE.Vector3(40,0,-40),new THREE.Vector3(40,0,40),new THREE.Vector3(-40,0,40)]), new THREE.LineBasicMaterial({color:0x76a99b,transparent:true,opacity:.65}));scene.add(seaOutline);
let terrain, wire, sides;
const marker = new THREE.Group();
const dot = new THREE.Mesh(new THREE.SphereGeometry(.65,20,12),new THREE.MeshBasicMaterial({color:0xf9bd69,depthTest:false})); dot.renderOrder=5;marker.add(dot);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35,.09,8,40),new THREE.MeshBasicMaterial({color:0xffe6b2,depthTest:false})); ring.rotation.x=-Math.PI/2; ring.renderOrder=5;marker.add(ring);
const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(0,7,0)]),new THREE.LineBasicMaterial({color:0xe5a553,depthTest:false}));stem.renderOrder=5;marker.add(stem);marker.visible=false;scene.add(marker);
function clearProbe(){marker.visible=false;$('probe-empty').hidden=false;$('probe-values').hidden=true;$('probe-status').textContent='INACTIVE';}
function height(x,z,p){const k=2*Math.PI/p.wavelength;return -8+p.amplitude*(.50*Math.sin(x*k+p.phase)*Math.cos(z*k*.73)+.28*Math.sin(z*k*.8+x*k*.35+p.phase)+.17*Math.cos(x*k*1.7-z*k*.9+p.phase));}
function rebuild(p){
  for(const obj of [terrain,wire,sides]) if(obj){scene.remove(obj);obj.geometry.dispose();obj.material.dispose();}
  const geometry=new THREE.PlaneGeometry(80,80,p.resolution,p.resolution);geometry.rotateX(-Math.PI/2);
  const pos=geometry.attributes.position;const colors=[];let min=Infinity,max=-Infinity;
  const low=new THREE.Color('#285c68'),mid=new THREE.Color('#71a394'),high=new THREE.Color('#d7d4a0');
  for(let i=0;i<pos.count;i++){const h=height(pos.getX(i),pos.getZ(i),p);pos.setY(i,h);min=Math.min(min,h);max=Math.max(max,h);const t=THREE.MathUtils.clamp((h+8+p.amplitude)/(2*p.amplitude),0,1);const c=t<.5?low.clone().lerp(mid,t*2):mid.clone().lerp(high,(t-.5)*2);colors.push(c.r,c.g,c.b);}
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  terrain=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87,side:THREE.DoubleSide}));scene.add(terrain);
  wire=new THREE.Mesh(geometry.clone(),new THREE.MeshBasicMaterial({color:0x244e48,wireframe:true,transparent:true,opacity:.065,depthWrite:false}));wire.position.y=.015;scene.add(wire);
  const edge=[];const n=p.resolution;for(let i=0;i<=n;i++)edge.push(i);for(let i=1;i<=n;i++)edge.push(i*(n+1)+n);for(let i=n-1;i>=0;i--)edge.push(n*(n+1)+i);for(let i=n-1;i>=0;i--)edge.push(i*(n+1));
  const vertices=[];for(let j=0;j<edge.length;j++){const a=edge[j],b=edge[(j+1)%edge.length];const ax=pos.getX(a),ay=pos.getY(a),az=pos.getZ(a),bx=pos.getX(b),by=pos.getY(b),bz=pos.getZ(b);vertices.push(ax,ay,az,ax,-19.5,az,bx,by,bz,bx,by,bz,ax,-19.5,az,bx,-19.5,bz);}
  const sideGeo=new THREE.BufferGeometry();sideGeo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));sideGeo.computeVertexNormals();sides=new THREE.Mesh(sideGeo,new THREE.MeshStandardMaterial({color:0x456f65,roughness:1,side:THREE.DoubleSide}));scene.add(sides);
  $('vertex-count').textContent=pos.count.toLocaleString('en-US')+' vertices';$('grid-count').textContent=`${n} × ${n} grid`;$('min-elevation').textContent=min.toFixed(1)+' m';$('max-elevation').textContent=max.toFixed(1)+' m';clearProbe();
}
rebuild(defaults);
$('terrain-form').addEventListener('submit',e=>{e.preventDefault();const p={};for(const key of Object.keys(defaults)){const input=$(key),value=input.value.trim(),number=Number(value),[min,max]=limits[key];if(value===''||!Number.isFinite(number)||number<min||number>max||(key==='resolution'&&!Number.isInteger(number))){$('validation').textContent=`${key==='resolution'?'Grid resolution':key[0].toUpperCase()+key.slice(1)} must be ${key==='resolution'?'a whole number':'a number'} from ${min} to ${max}.`;$('validation').hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;}p[key]=number;input.removeAttribute('aria-invalid');} $('validation').hidden=true;rebuild(p);});
$('reset').addEventListener('click',()=>{for(const key in defaults){$(key).value=defaults[key];$(key).removeAttribute('aria-invalid');}$('validation').hidden=true;rebuild(defaults);home();});
$('home-view').addEventListener('click',home);
function zoom(factor){camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);controls.update();}
$('zoom-in').addEventListener('click',()=>zoom(.85));$('zoom-out').addEventListener('click',()=>zoom(1.15));
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down=null,moved=false,activePointers=new Set();
renderer.domElement.addEventListener('pointerdown',e=>{activePointers.add(e.pointerId);if(activePointers.size>1)moved=true;else{down={x:e.clientX,y:e.clientY,time:performance.now()};moved=false;}});
renderer.domElement.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4)moved=true;});
renderer.domElement.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);down=null;});
renderer.domElement.addEventListener('pointerup',e=>{activePointers.delete(e.pointerId);if(!down||moved||e.button!==0||performance.now()-down.time>700){down=null;return;}down=null;const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(terrain)[0];if(!hit)return;const pos=terrain.geometry.attributes.position;let nearest=0,best=Infinity;const v=new THREE.Vector3();for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);const d=v.distanceToSquared(hit.point);if(d<best){best=d;nearest=i;}}v.fromBufferAttribute(pos,nearest);marker.position.copy(v);marker.visible=true;$('probe-empty').hidden=true;$('probe-values').hidden=false;$('probe-status').textContent='SELECTED';for(const axis of ['x','y','z'])$('probe-'+axis).textContent=v[axis].toFixed(2)+' m';});
const resize=()=>{const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();};new ResizeObserver(resize).observe(viewport);resize();
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
}
