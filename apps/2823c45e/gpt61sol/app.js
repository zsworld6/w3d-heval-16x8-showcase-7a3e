import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = id => document.getElementById(id);
const host = $('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#141d21');
const camera = new THREE.PerspectiveCamera(43, 1, .1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
host.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-8, 0, -6);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.05;
controls.minDistance = 70; controls.maxDistance = 400;
scene.add(new THREE.AmbientLight(0xb9e8ed, 2));
const light = new THREE.DirectionalLight(0xd0ffff, 3); light.position.set(-30, 80, 40); scene.add(light);
const grid = new THREE.GridHelper(400, 50, 0x30464d, 0x233339); grid.position.y = -7; scene.add(grid);
const loader = new THREE.TextureLoader();
const asset = name => `./source/v4-vue/public/3d/${name}.png`;
const earthTexture = loader.load(asset('earth')); earthTexture.colorSpace = THREE.SRGBColorSpace;
function edges(mesh, color=0x45646d) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({color,transparent:true,opacity:.6})); mesh.add(e); }
function platform(w,h,x,z,color){
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,1,h), new THREE.MeshStandardMaterial({color:0x23383e,metalness:.5,roughness:.65}));
  mesh.position.set(x,-6.3,z);scene.add(mesh);edges(mesh,color);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(w,.12,h),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.15}));rim.position.set(x,-5.7,z);scene.add(rim);
}
platform(50,60,-60,0,0x68cbd2);platform(100,56,37,0,0xd78c9c);
function globe(x,z){ const mesh=new THREE.Mesh(new THREE.SphereGeometry(5,40,32),new THREE.MeshBasicMaterial({map:earthTexture,color:0x97e2e8}));mesh.position.set(x,0,z);mesh.layers.enable(1);scene.add(mesh);const ring=new THREE.Mesh(new THREE.TorusGeometry(6,.12,8,64),new THREE.MeshBasicMaterial({color:0x69cdd7}));ring.rotation.x=Math.PI/2;ring.position.set(x,-4.8,z);scene.add(ring); }
function machine(x,z,type='move',vertical=false){const tex=loader.load(asset(type));tex.colorSpace=THREE.SRGBColorSpace;const mesh=new THREE.Mesh(new THREE.CylinderGeometry(5,5,2,48),[new THREE.MeshStandardMaterial({color:0x267d96,metalness:.65,roughness:.3}),new THREE.MeshBasicMaterial({map:tex}),new THREE.MeshBasicMaterial({map:tex})]);mesh.position.set(x,-3.8,z);if(vertical)mesh.rotation.x=Math.PI/2;scene.add(mesh);edges(mesh,0x5ca7bd);}
globe(-75,0);globe(-45,0);machine(-75,-20);machine(-45,-20);machine(-75,15,'move',true);machine(-45,15,'move',true);
globe(0,-10);machine(0,10);machine(26,0,'electronics');machine(45,0,'electronics');
function computer(x,z){const g=new THREE.Group();const screen=new THREE.Mesh(new THREE.BoxGeometry(8,5.5,.7),new THREE.MeshStandardMaterial({color:0x6a8a94,metalness:.6,roughness:.35}));screen.position.y=0;g.add(screen);const display=new THREE.Mesh(new THREE.PlaneGeometry(6.7,4.2),new THREE.MeshBasicMaterial({color:0x2d6875}));display.position.set(0,0,.36);g.add(display);const base=new THREE.Mesh(new THREE.BoxGeometry(8,.4,4),new THREE.MeshStandardMaterial({color:0x78949a}));base.position.set(0,-3.5,1.3);g.add(base);const stem=new THREE.Mesh(new THREE.BoxGeometry(1,2,1),base.material);stem.position.y=-2.5;g.add(stem);g.position.set(x,-1.5,z);scene.add(g);edges(screen);}
computer(71,15);computer(71,-5);
function label(text,sub,x,y,z,color){const c=document.createElement('canvas');c.width=768;c.height=160;const ctx=c.getContext('2d');ctx.fillStyle='rgba(20,33,38,.94)';ctx.fillRect(0,0,768,160);ctx.fillStyle=color;ctx.fillRect(0,0,5,160);ctx.font='500 33px Arial';ctx.fillText(text,25,57);ctx.fillStyle='#9fb5bd';ctx.font='25px Arial';ctx.fillText(sub,25,111);const tex=new THREE.CanvasTexture(c);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));sprite.position.set(x,y,z);sprite.scale.set(35,7.3,1);scene.add(sprite);}
label('01  DEDICATED NETWORK','100 machines   /   10 high risk',-62,17,-16,'#7cdae0');label('02  MOBILE NETWORK','59 machines   /   5 low risk',41,20,-13,'#ed9aa8');
function floorLabel(text,x,z,color){const c=document.createElement('canvas');c.width=1024;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.font='48px Arial';ctx.textAlign='center';ctx.fillText(text,512,80);const m=new THREE.Mesh(new THREE.PlaneGeometry(40,5),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,side:THREE.DoubleSide,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(x,-5.5,z);scene.add(m);}
floorLabel('专线网络接入区',-60,25,'#9bdee1');floorLabel('移动网络接入区',38,23,'#e4a6b0');
// The alert perimeter is rendered in the base pass, excluded from bloom.
const beamCanvas=document.createElement('canvas');beamCanvas.width=8;beamCanvas.height=128;const bc=beamCanvas.getContext('2d');const gradient=bc.createLinearGradient(0,0,0,128);gradient.addColorStop(0,'rgba(239,95,119,0)');gradient.addColorStop(1,'rgba(239,95,119,.4)');bc.fillStyle=gradient;bc.fillRect(0,0,8,128);
const beamMaterial=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(beamCanvas),transparent:true,side:THREE.DoubleSide,depthWrite:false});
for(const [w,x,z,rotation] of [[100,37,-28,0],[100,37,28,0],[56,-13,0,Math.PI/2],[56,87,0,Math.PI/2]]){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,10),beamMaterial);m.position.set(x,-.5,z);m.rotation.y=rotation;scene.add(m);}
const paths=[
  [[-75,-5,0],[-45,-5,0]], [[-75,-5,15],[-45,-5,15]], [[-75,-5,-20],[-45,-5,-20]],
  [[-75,-5,15],[-75,-5,-40],[-20,-5,-40],[-20,-5,-10],[0,-5,-10]],
  [[-45,-5,15],[-45,-5,-35],[-30,-5,-35],[-30,-5,10],[0,-5,10]],
  [[0,-5,10],[15,-5,0],[56,-5,0],[71,-5,10]],[[0,-5,-10],[15,-5,0],[56,-5,0],[71,-5,-10]]
];
const ids=paths.map((_,i)=>i<5?`dedicated-${i+1}`:`mobile-${i-4}`);
const textures=[];
paths.forEach((points,i)=>{const path=new THREE.CurvePath();points.slice(1).forEach((p,j)=>path.add(new THREE.LineCurve3(new THREE.Vector3(...points[j]),new THREE.Vector3(...p))));
  const c=document.createElement('canvas');c.width=256;c.height=32;const ctx=c.getContext('2d');ctx.fillStyle=i<5?'#245c69':'#663e50';ctx.fillRect(0,0,256,32);ctx.fillStyle=i<5?'#9cfaff':'#ffc0d0';for(let x=0;x<256;x+=64){ctx.beginPath();ctx.moveTo(x,1);ctx.lineTo(x+25,16);ctx.lineTo(x,31);ctx.lineTo(x+15,16);ctx.closePath();ctx.fill();}const texture=new THREE.CanvasTexture(c);texture.wrapS=THREE.RepeatWrapping;texture.repeat.x=path.getLength()/18;textures.push(texture);
  const tube=new THREE.Mesh(new THREE.TubeGeometry(path,128,.38,8,false),new THREE.MeshBasicMaterial({map:texture}));tube.name=ids[i];tube.layers.enable(1);scene.add(tube);
});
const bloomLayer=new THREE.Layers();bloomLayer.set(1);const black=new THREE.MeshBasicMaterial({color:0x000000});const hidden=new Map();
const bloom=new EffectComposer(renderer);bloom.renderToScreen=false;bloom.addPass(new RenderPass(scene,camera));bloom.addPass(new UnrealBloomPass(new THREE.Vector2(1,1),.7,.3,.5));
const final=new EffectComposer(renderer);final.addPass(new RenderPass(scene,camera));final.addPass(new ShaderPass(new THREE.ShaderMaterial({uniforms:{tDiffuse:{value:null},bloomTexture:{value:bloom.renderTarget2.texture}},vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D tDiffuse; uniform sampler2D bloomTexture; varying vec2 vUv; void main(){gl_FragColor=texture2D(tDiffuse,vUv)+texture2D(bloomTexture,vUv);}' })));final.addPass(new OutputPass());
let framed=false;
function resize(){const w=host.clientWidth,h=host.clientHeight;camera.aspect=w/h;if(!framed){camera.position.set(-100,135,170);if(w<500)camera.position.set(-125,205,265);framed=true;}camera.updateProjectionMatrix();renderer.setSize(w,h);bloom.setSize(w,h);final.setSize(w,h);}
new ResizeObserver(resize).observe(host);resize();

let config=null,playing=false,elapsed=0,position=0,direction=1,speed=1,last=performance.now(),loading=false;
const wrap=n=>n-Math.floor(n);
function updateOffsets(){if(config)config.tubes.forEach((tube,i)=>textures[i].offset.x=wrap(tube.initialOffset-tube.rate*position));}
function advance(seconds){elapsed+=seconds;position+=seconds*direction;updateOffsets();}
function sync(now=performance.now()){if(playing)advance((now-last)/1000*speed);last=now;}
function updateUI(){const ms=Math.round(elapsed*1000);$('time').textContent=`${String(Math.floor(ms/60000)).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}.${String(ms%1000).padStart(3,'0')}`;$('playback-status').textContent=playing?'Playing':'Paused';$('play').title=playing?'Pause':'Play';$('play').setAttribute('aria-label',playing?'Pause':'Play');$('play').innerHTML=playing?'<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>':'<svg viewBox="0 0 24 24"><path d="m9 5 10 7-10 7Z"/></svg>';$('step').disabled=playing||!config;$('play').disabled=!config;}
$('play').onclick=()=>{sync();playing=!playing;updateUI();};
$('step').onclick=()=>{if(!playing&&config){advance(1/60*speed);updateUI();}};
$('reset').onclick=()=>{playing=false;elapsed=0;position=0;last=performance.now();updateOffsets();updateUI();};
for(const [id,value] of [['forward',1],['reverse',-1]])$(id).onclick=()=>{sync();direction=value;$('forward').setAttribute('aria-pressed',direction===1);$('reverse').setAttribute('aria-pressed',direction===-1);};
$('speed').onchange=()=>{sync();speed=Number($('speed').value);};
function validate(data){if(!data||data.version!==1||!Array.isArray(data.tubes)||data.tubes.length!==7)throw Error('Expected version 1 and exactly seven tubes.');const seen=new Set();for(const t of data.tubes){if(!t||!ids.includes(t.id)||seen.has(t.id))throw Error('Tube IDs must be unique and match all seven channels.');if(typeof t.rate!=='number'||!Number.isFinite(t.rate)||t.rate<0||t.rate>100)throw Error('Rates must be finite numbers from 0 to 100.');if(typeof t.initialOffset!=='number'||!Number.isFinite(t.initialOffset)||t.initialOffset<0||t.initialOffset>=1)throw Error('Initial offsets must be numbers from 0 (inclusive) to 1 (exclusive).');seen.add(t.id);}return {version:1,tubes:ids.map(id=>({...data.tubes.find(t=>t.id===id)}))};}
async function reload(){if(loading)return;loading=true;$('reload').disabled=true;try{const response=await fetch('./public/data/flow-rates.json',{cache:'no-store'});if(!response.ok)throw Error(`HTTP ${response.status}`);const next=validate(await response.json());
  // Commit only after the entire document has passed validation.
  sync();config=next;elapsed=0;position=0;playing=false;updateOffsets();$('error').hidden=true;$('data-status').textContent='Data validated · 7 channels';$('channels').replaceChildren(...config.tubes.map((t,i)=>{const row=document.createElement('div');row.className='channel';row.innerHTML=`<span><i class="${i<5?'cyan':'rose'}"></i>${i<5?'DED':'MOB'} / ${String(i<5?i+1:i-4).padStart(2,'0')}</span><div class="bar"><span style="width:${Math.min(100,t.rate/1.5*100)}%"></span></div><span>${t.rate.toFixed(2)}</span>`;return row;}));updateUI();
}catch(error){$('error').hidden=false;$('error').textContent=`Data not loaded: ${error.message}`;}finally{loading=false;$('reload').disabled=false;}}
$('reload').onclick=reload;
// One animation loop owns rendering and playback. Controls never schedule loops.
function animate(now){requestAnimationFrame(animate);sync(now);updateUI();controls.update();const bg=scene.background;scene.background=new THREE.Color(0);scene.traverse(o=>{if((o.isMesh||o.isSprite||o.isLine)&&!bloomLayer.test(o.layers)){hidden.set(o,o.material);o.material=black;}});bloom.render();hidden.forEach((material,o)=>o.material=material);hidden.clear();scene.background=bg;final.render();}
updateUI();reload();requestAnimationFrame(animate);
// Read-only diagnostics support reproducible playback checks.
window.flowPlayer={getState:()=>({playing,elapsed,position,direction,speed,offsets:Object.fromEntries(ids.map((id,i)=>[id,textures[i].offset.x]))}),validate};
