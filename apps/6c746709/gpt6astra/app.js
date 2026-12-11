import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const canvas = $('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9eeea');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor('#e9eeea');
renderer.outputColorSpace = THREE.SRGBColorSpace;
const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 1000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.minDistance = 70;
controls.maxDistance = 330;
controls.maxPolarAngle = Math.PI * .48;
function resetCamera(){camera.position.set(132, 108, 143);controls.target.set(0,-5,0);controls.update();}
resetCamera();
$('view-reset').addEventListener('click', resetCamera);
scene.add(new THREE.HemisphereLight(0xffffff,0x59786c,2.4));
const sun = new THREE.DirectionalLight(0xfff9df,3.0);sun.position.set(-50,100,30);scene.add(sun);
const fill = new THREE.DirectionalLight(0x9bd2d6,1.3);fill.position.set(70,20,-60);scene.add(fill);

const grid = new THREE.GridHelper(140,14,0xb7c9bc,0xd1ddd2);grid.position.y=-26;scene.add(grid);
const water = new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshPhysicalMaterial({color:0x9dd5c8,transparent:true,opacity:.22,roughness:.3,metalness:.05,side:THREE.DoubleSide,depthWrite:false}));
water.rotation.x=-Math.PI/2;water.renderOrder=2;scene.add(water);
const waterBorder = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(100,.02,100)),new THREE.LineBasicMaterial({color:0x76a899,transparent:true,opacity:.45}));scene.add(waterBorder);
const bounds = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(100,40,100)),new THREE.LineBasicMaterial({color:0x8ea99a,transparent:true,opacity:.32}));bounds.position.y=-6;scene.add(bounds);

const marker = new THREE.Group();
const dot = new THREE.Mesh(new THREE.SphereGeometry(1,20,16),new THREE.MeshBasicMaterial({color:0xe98b49,depthTest:false}));dot.renderOrder=5;marker.add(dot);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7,.15,8,36),new THREE.MeshBasicMaterial({color:0xfff5df,depthTest:false}));ring.rotation.x=-Math.PI/2;ring.renderOrder=5;marker.add(ring);
const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(0,8,0)]),new THREE.LineBasicMaterial({color:0xbe713f,depthTest:false}));stem.renderOrder=5;marker.add(stem);marker.visible=false;scene.add(marker);
const defaults={amplitude:14,wavelength:48,phase:.8,resolution:80};
let terrain, wire, skirt, current;
function clearProbe(){marker.visible=false;['x','y','z'].forEach(axis=>$('coord-'+axis).textContent='—');$('probe-status').textContent='Awaiting selection';$('probe-id').textContent='—';$('probe-dot').style.background='';}
function heightAt(x,z,p){const k=2*Math.PI/p.wavelength;return p.amplitude*(.43*Math.sin(x*k+p.phase)*Math.cos(z*k*.72)+.30*Math.sin(z*k*.85+x*k*.32+p.phase)+.17*Math.cos(x*k*1.6-z*k*.7+p.phase)*Math.sin(z*k*.8)) - 5;}
function dispose(obj){if(!obj)return;scene.remove(obj);obj.geometry.dispose();obj.material.dispose();}
function rebuild(p){
  const geometry=new THREE.PlaneGeometry(100,100,p.resolution,p.resolution);geometry.rotateX(-Math.PI/2);
  const positions=geometry.attributes.position;const colors=[];const color=new THREE.Color();
  const stops=[new THREE.Color('#215b65'),new THREE.Color('#378b86'),new THREE.Color('#7cae8c'),new THREE.Color('#d1c48b')];
  for(let i=0;i<positions.count;i++){const y=heightAt(positions.getX(i),positions.getZ(i),p);positions.setY(i,y);const t=THREE.MathUtils.clamp((y+5)/p.amplitude*.5+.5,0,.999)*3;const index=Math.floor(t);color.copy(stops[index]).lerp(stops[index+1],t-index);colors.push(color.r,color.g,color.b);}
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  const next=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87,metalness:.03,side:THREE.DoubleSide}));
  dispose(terrain);dispose(wire);dispose(skirt);terrain=next;scene.add(terrain);
  wire=new THREE.Mesh(geometry.clone(),new THREE.MeshBasicMaterial({color:0x285e55,wireframe:true,transparent:true,opacity:.13,depthWrite:false}));wire.position.y=.025;scene.add(wire);
  const sideVertices=[];
  // Close the four terrain edges down to the survey's base elevation.
  for(let edge=0;edge<4;edge++){for(let j=0;j<p.resolution;j++){const point=t=>edge===0?[-50+t*100,-50]:edge===1?[50,-50+t*100]:edge===2?[50-t*100,50]:[-50,50-t*100];const [x1,z1]=point(j/p.resolution),[x2,z2]=point((j+1)/p.resolution);const y1=heightAt(x1,z1,p),y2=heightAt(x2,z2,p);sideVertices.push(x1,y1,z1,x1,-26,z1,x2,y2,z2,x2,y2,z2,x1,-26,z1,x2,-26,z2);}}
  const sideGeometry=new THREE.BufferGeometry();sideGeometry.setAttribute('position',new THREE.Float32BufferAttribute(sideVertices,3));sideGeometry.computeVertexNormals();skirt=new THREE.Mesh(sideGeometry,new THREE.MeshStandardMaterial({color:0x537e70,roughness:1,side:THREE.DoubleSide,transparent:true,opacity:.8}));scene.add(skirt);
  current={...p};clearProbe();$('vertex-count').textContent=positions.count.toLocaleString();$('triangle-count').textContent=(p.resolution*p.resolution*2).toLocaleString();$('resolution-copy').textContent=p.resolution;$('legend-high').textContent=(p.amplitude-5>=0?'+':'')+(p.amplitude-5).toFixed(1);$('legend-low').textContent=(-p.amplitude-5).toFixed(1);$('mesh-state').textContent='Mesh generated';
}
function validate(){const values={};let message='';for(const key of Object.keys(defaults)){const input=$(key);const n=Number(input.value);const invalid=input.value.trim()===''||!Number.isFinite(n)||n<Number(input.min)||n>Number(input.max)||(key==='resolution'&&!Number.isInteger(n));input.setAttribute('aria-invalid',String(invalid));if(invalid&&!message)message=`${key==='resolution'?'Grid resolution':key[0].toUpperCase()+key.slice(1)} must be ${key==='resolution'?'a whole number':'a number'} from ${input.min} to ${input.max}.`;values[key]=n;} $('validation').textContent=message;$('validation').hidden=!message;return message?null:values;}
$('terrain-form').addEventListener('submit',e=>{e.preventDefault();const p=validate();if(p)rebuild(p);});
$('reset').addEventListener('click',()=>{for(const [key,value] of Object.entries(defaults)){$(key).value=value;$(key).removeAttribute('aria-invalid');}$('validation').hidden=true;rebuild(defaults);resetCamera();});
rebuild(defaults);
const raycaster=new THREE.Raycaster();const pointer=new THREE.Vector2();let down=null;let dragged=false;let activePointers=new Set();
canvas.addEventListener('pointerdown',e=>{activePointers.add(e.pointerId);if(activePointers.size>1)dragged=true;else{down={x:e.clientX,y:e.clientY,id:e.pointerId};dragged=false;}});
canvas.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)dragged=true;});
canvas.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);down=null;});
canvas.addEventListener('pointerup',e=>{
  activePointers.delete(e.pointerId);if(!down||dragged||down.id!==e.pointerId||e.button!==0){if(!activePointers.size)down=null;return;}down=null;
  const rect=canvas.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(terrain)[0];if(!hit)return;
  const local=terrain.worldToLocal(hit.point.clone());const positions=terrain.geometry.attributes.position;let nearest=0,min=Infinity;const v=new THREE.Vector3();
  for(let i=0;i<positions.count;i++){v.fromBufferAttribute(positions,i);const dist=v.distanceToSquared(local);if(dist<min){min=dist;nearest=i;}}
  v.fromBufferAttribute(positions,nearest);terrain.localToWorld(v);marker.position.copy(v);marker.visible=true;['x','y','z'].forEach(axis=>$('coord-'+axis).textContent=v[axis].toFixed(2));$('probe-status').textContent='Vertex selected';$('probe-id').textContent='#'+nearest.toString().padStart(4,'0');$('probe-dot').style.background='#c7794c';
});
const observer=new ResizeObserver(()=>{const box=canvas.parentElement.getBoundingClientRect();renderer.setSize(box.width,box.height,false);camera.aspect=box.width/box.height;camera.updateProjectionMatrix();});observer.observe(canvas.parentElement);
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
