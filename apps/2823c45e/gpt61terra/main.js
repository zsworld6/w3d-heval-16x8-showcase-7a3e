import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const container = document.querySelector('#scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x102124);
scene.fog = new THREE.Fog(0x102124, 160, 340);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
camera.position.set(105, 115, 160);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.prepend(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.minDistance = 70;
controls.maxDistance = 300;
controls.maxPolarAngle = Math.PI / 2.05;
controls.update();
scene.add(new THREE.AmbientLight(0xb9e8d5, 1.4));
const light = new THREE.DirectionalLight(0xffffff, 2.2); light.position.set(-40, 100, 50); scene.add(light);
const bloomLayer = new THREE.Layers(); bloomLayer.set(1);
const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(new RenderPass(scene, camera));
bloomComposer.addPass(new UnrealBloomPass(new THREE.Vector2(800, 500), 0.8, 0.6, 0.3));
const finalComposer = new EffectComposer(renderer);
finalComposer.addPass(new RenderPass(scene, camera));
const mixPass = new ShaderPass(new THREE.ShaderMaterial({ uniforms: { baseTexture: { value: null }, bloomTexture: { value: bloomComposer.renderTarget2.texture } }, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'uniform sampler2D baseTexture; uniform sampler2D bloomTexture; varying vec2 vUv; void main(){gl_FragColor=texture2D(baseTexture,vUv)+texture2D(bloomTexture,vUv);}' }), 'baseTexture');
finalComposer.addPass(mixPass);
const dark = new THREE.MeshBasicMaterial({ color: 0x000000 });
const materials = new Map();
function render() {
  scene.traverse(object => { if ((object.isMesh || object.isSprite || object.isLine) && !bloomLayer.test(object.layers)) { materials.set(object, object.material); object.material = dark; } });
  bloomComposer.render();
  materials.forEach((material, object) => { object.material = material; }); materials.clear();
  finalComposer.render();
}
function resize() { const width = container.clientWidth, height = container.clientHeight; camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height); bloomComposer.setSize(width, height); finalComposer.setSize(width, height); }
window.addEventListener('resize', resize); resize();
const box = (width, height, depth, color, x, y, z, metalness = 0.25) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(width,height,depth), new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness })); mesh.position.set(x,y,z); scene.add(mesh); return mesh; };
function textSprite(text, options = {}) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = options.height || 128;
  const context = canvas.getContext('2d');
  if (options.background) { context.fillStyle = options.background; context.fillRect(0,0,canvas.width,canvas.height); context.fillStyle = options.accent || '#c9ed80'; context.fillRect(0,0,5,canvas.height); }
  context.fillStyle = options.color || '#d8e9da'; context.font = options.font || 'bold 32px Arial'; context.textAlign = options.align || 'center'; context.textBaseline = 'middle'; context.fillText(text, options.align === 'left' ? 24 : 256, canvas.height/2);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })); sprite.position.set(...options.position); sprite.scale.set(options.width || 30, options.scaleHeight || 7, 1); scene.add(sprite); return sprite;
}
function zone(x, width, title, number, alert = false) {
  box(width, 2, 55, 0x304b48, x, -3, 0);
  box(width-1, .2, 54, 0x203b39, x, -1.9, 0);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(width,2,55)),new THREE.LineBasicMaterial({color: alert ? 0x9e6d5f : 0x6a9c87})); edges.position.set(x,-3,0); scene.add(edges);
  textSprite(title,{position:[x, 25, -22],width:42,scaleHeight:6,background:'#263c37',color:'#e4f0dc',font:'bold 27px Arial'});
  textSprite(number + '  /  ACCESS ZONE',{position:[x, 20, -22],width:35,scaleHeight:3,color:alert?'#f4a495':'#a9d8bd',font:'22px monospace'});
}
zone(-46, 65, 'DEDICATED NETWORK', '01'); zone(34, 87, 'MOBILE NETWORK', '02', true);
function rack(x,z, color = 0x74978a) {
  const group = new THREE.Group(); group.position.set(x,0,z); scene.add(group);
  const body = new THREE.Mesh(new THREE.BoxGeometry(8,15,7),new THREE.MeshStandardMaterial({color:0x233d3c,metalness:.5,roughness:.5})); body.position.y=6; group.add(body);
  const front = new THREE.Mesh(new THREE.BoxGeometry(7.2,13,.3),new THREE.MeshStandardMaterial({color:0x101f22})); front.position.set(0,6,3.55); group.add(front);
  for(let row=0; row<6; row++){ const unit = new THREE.Mesh(new THREE.BoxGeometry(6.4,1.4,.15),new THREE.MeshStandardMaterial({color:0x3e5b55})); unit.position.set(0,1.1+row*2,3.75); group.add(unit); const led = new THREE.Mesh(new THREE.BoxGeometry(.4,.25,.2),new THREE.MeshBasicMaterial({color: row===4?0xf8a077:0xb8ed96})); led.position.set(2.4,1.1+row*2,3.87); group.add(led); }
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry),new THREE.LineBasicMaterial({color})); outline.position.copy(body.position); group.add(outline);
}
[[-65,-12],[-48,-12],[-65,12],[-48,12],[12,-12],[30,-12],[48,-12],[66,-12],[12,12],[30,12],[48,12],[66,12]].forEach(([x,z])=>rack(x,z));
function globe(x,z){ const mesh = new THREE.Mesh(new THREE.SphereGeometry(5,24,16),new THREE.MeshStandardMaterial({color:0x477f71,wireframe:true,emissive:0x15382e})); mesh.position.set(x,5,z); scene.add(mesh); const ring = new THREE.Mesh(new THREE.TorusGeometry(7,.09,8,64),new THREE.MeshBasicMaterial({color:0xb5e7a5})); ring.rotation.x=Math.PI/2; ring.position.set(x,5,z); scene.add(ring); }
globe(-30,0); globe(-80,0); globe(-2,0);
// An alert beam marks the mobile access zone without moving the camera.
const beamMat = new THREE.MeshBasicMaterial({color:0xff755f,transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false});
const beam = new THREE.Mesh(new THREE.BoxGeometry(87,20,55),beamMat); beam.position.set(34,8,0); scene.add(beam);
const beamEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(87,20,55)),new THREE.LineBasicMaterial({color:0xc57668,transparent:true,opacity:.42})); beamEdges.position.copy(beam.position); scene.add(beamEdges);
textSprite('●  ALERT  /  01 ZONE FLAGGED',{position:[37,30,1],width:39,scaleHeight:5,background:'#563a35',color:'#ffc0a8',font:'bold 23px monospace'});
const ids = ['dedicated-1','dedicated-2','dedicated-3','backbone-1','backbone-2','mobile-1','mobile-2'];
const paths = [ [[-80,0],[-30,0]], [[-65,12],[-48,12]], [[-65,-12],[-48,-12]], [[-48,12],[-38,23],[0,23],[12,12]], [[-48,-12],[-38,-23],[0,-23],[12,-12]], [[-2,0],[12,0],[66,0],[66,12]], [[-2,0],[12,-4],[66,-4],[66,-12]] ];
function flowTexture() { const canvas=document.createElement('canvas'); canvas.width=256; canvas.height=16; const ctx=canvas.getContext('2d'); ctx.fillStyle='#174f48';ctx.fillRect(0,0,256,16); for(let x=0;x<256;x+=64){ const gradient=ctx.createLinearGradient(x,0,x+48,0);gradient.addColorStop(0,'#1c5e51');gradient.addColorStop(.7,'#75f7c8');gradient.addColorStop(1,'#e1ffbf');ctx.fillStyle=gradient;ctx.fillRect(x,3,48,10); } const texture=new THREE.CanvasTexture(canvas); texture.wrapS=texture.wrapT=THREE.RepeatWrapping; texture.repeat.set(3,1); texture.colorSpace=THREE.SRGBColorSpace; return texture; }
const textures = paths.map(points => { const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,-.4,z)),false,'centripetal'); const texture=flowTexture(); const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,100,.32,8,false),new THREE.MeshBasicMaterial({map:texture})); mesh.layers.enable(1); scene.add(mesh); return texture; });
let config = null, elapsed = 0, playing = true, direction = 1, speed = 1, lastFrame = null;
const status = document.querySelector('#status'), time = document.querySelector('#time'), message = document.querySelector('#message');
function updateOffsets(){ if(!config)return; config.forEach((flow,index)=>{textures[index].offset.x=flow.offset-flow.rate*elapsed;}); }
function showTime(){ const absolute=Math.abs(elapsed), hours=Math.floor(absolute/3600), minutes=Math.floor(absolute/60)%60, seconds=Math.floor(absolute)%60, milliseconds=Math.floor((absolute%1)*1000); const pad=n=>String(n).padStart(2,'0'); time.innerHTML=`${elapsed<0?'−':''}${pad(hours)}:${pad(minutes)}<span>:${pad(seconds)}</span><small>.${String(milliseconds).padStart(3,'0')}</small>`; document.querySelector('#timeline-fill').style.width=`${8+(absolute%10)*9}%`; }
function syncPlayback(){ document.querySelector('#play-label').textContent=playing?'Pause':'Play'; document.querySelector('#play-icon').textContent=playing?'Ⅱ':'▶'; status.innerHTML=`<i></i> ${playing?'PLAYING':'PAUSED'}`; document.querySelector('#step').disabled=playing; document.querySelector('#step').style.opacity=playing?'.45':'1'; }
function validate(data){ if(!data || !Array.isArray(data.flows) || data.flows.length!==ids.length) throw new Error('Expected exactly seven flows'); const seen=new Set(); for(const flow of data.flows){ if(!flow || !ids.includes(flow.id) || seen.has(flow.id) || typeof flow.rate!=='number' || !Number.isFinite(flow.rate) || flow.rate<0 || typeof flow.offset!=='number' || !Number.isFinite(flow.offset)) throw new Error('Invalid flow configuration'); seen.add(flow.id); } return ids.map(id=>({...data.flows.find(flow=>flow.id===id)})); }
async function reload(initial=false){ try { const response=await fetch('./public/data/flow-rates.json',{cache:'no-store'}); if(!response.ok) throw new Error(`HTTP ${response.status}`); const next=validate(await response.json()); config=next; updateOffsets(); message.textContent='7 flows loaded successfully'; message.classList.remove('error'); if(initial) document.querySelector('#loading').remove(); } catch(error){ message.textContent=`Data error: ${error.message}`; message.classList.add('error'); if(initial) document.querySelector('#loading').textContent='UNABLE TO LOAD FLOW DATA'; } }
document.querySelector('#play').addEventListener('click',()=>{playing=!playing;lastFrame=null;syncPlayback();});
document.querySelector('#step').addEventListener('click',()=>{if(!playing){elapsed+=direction*speed/60;updateOffsets();showTime();}});
document.querySelector('#reset').addEventListener('click',()=>{playing=false;elapsed=0;lastFrame=null;updateOffsets();showTime();syncPlayback();});
for(const [id,value] of [['forward',1],['reverse',-1]]) document.querySelector('#'+id).addEventListener('click',()=>{direction=value;document.querySelector('#forward').classList.toggle('selected',value===1);document.querySelector('#reverse').classList.toggle('selected',value===-1);});
document.querySelector('#speed').addEventListener('input',event=>{speed=Number(event.target.value);document.querySelector('#speed-value').innerHTML=`${speed.toFixed(speed%1===0?1:2)}<span>×</span>`;});
document.querySelector('#reload').addEventListener('click',()=>reload());
syncPlayback(); await reload(true);
function animate(timestamp){ requestAnimationFrame(animate); if(lastFrame!==null && playing && config){elapsed+=(timestamp-lastFrame)/1000*direction*speed;updateOffsets();showTime();} lastFrame=timestamp; controls.update(); render(); }
requestAnimationFrame(animate);
