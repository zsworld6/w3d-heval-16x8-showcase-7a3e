import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Playback,validateData,IDS} from './playback.js';

const $=id=>document.getElementById(id);
const player=new Playback();
const viewport=$('viewport');
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
viewport.prepend(renderer.domElement);
const scene=new THREE.Scene();
scene.background=new THREE.Color('#151c20');
const camera=new THREE.PerspectiveCamera(42,1,.1,1000);
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI/2.1;controls.minDistance=80;controls.maxDistance=400;controls.autoRotate=false;
function home(){const mobile=viewport.clientWidth<500;camera.position.set(mobile?165:145,mobile?210:155,mobile?235:175);controls.target.set(-8,-3,-5);controls.update();}
$('home').onclick=home;
scene.add(new THREE.AmbientLight(0xcfe8e9,2));
const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(0,100,60);scene.add(light);
const grid=new THREE.GridHelper(500,70,0x26373e,0x203037);grid.position.y=-7;grid.material.transparent=true;grid.material.opacity=.5;scene.add(grid);
const loader=new THREE.TextureLoader();
const assets='./source/v4-vue/public/3d/';
function material(color,extra={}){return new THREE.MeshStandardMaterial({color,roughness:.65,metalness:.25,...extra});}
function box(w,h,d,x,y,z,color){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(color));m.position.set(x,y,z);scene.add(m);return m;}
function line(points,color,opacity=1){const m=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color,transparent:true,opacity}));scene.add(m);return m;}
function label(text,x,y,z,color='#b5e3d6',width=32){const c=document.createElement('canvas');c.width=768;c.height=100;const ctx=c.getContext('2d');ctx.font='500 33px Arial';ctx.textAlign='center';ctx.fillStyle=color;ctx.fillText(text,384,57);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));sprite.position.set(x,y,z);sprite.scale.set(width,width*100/768,1);scene.add(sprite);return sprite;}
function zone(x,z,w,d,color,name){box(w,1,d,x,-6.5,z,'#263338');const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2;line([[x0,-5.9,z0],[x1,-5.9,z0],[x1,-5.9,z1],[x0,-5.9,z1],[x0,-5.9,z0]],color,.8);label(name,x,-2,z1+5,color,w*.8);}
zone(-60,0,50,60,'#82d9c1','DEDICATED NETWORK');zone(37,0,100,56,'#e7939c','MOBILE NETWORK');
label('01  /  DEDICATED ACCESS',-64,28,0,'#a7d7ca',45);label('100 machines   ·   10 high risk',-64,23,0,'#8faaa5',39);
label('02  /  MOBILE ACCESS',40,28,0,'#e4b0b4',42);label('59 machines   ·   5 low risk',40,23,0,'#b99fa4',36);
function machine(x,z,path='move.png',vertical=false){const tex=loader.load(assets+path);tex.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.CylinderGeometry(5,5,2,48),[material('#397e8a'),new THREE.MeshBasicMaterial({map:tex}),new THREE.MeshBasicMaterial({map:tex})]);m.position.set(x,vertical?0:-4,z);if(vertical)m.rotation.x=Math.PI/2;scene.add(m);const base=new THREE.Mesh(new THREE.CylinderGeometry(6.6,6.6,.6,48),material('#34474c'));base.position.set(x,-5.3,z);scene.add(base);}
function earth(x,z){const tex=loader.load(assets+'earth.png');tex.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.SphereGeometry(5,40,32),new THREE.MeshBasicMaterial({map:tex,color:0x9fe5dd}));m.position.set(x,0,z);m.layers.enable(1);scene.add(m);const ring=new THREE.Mesh(new THREE.TorusGeometry(6.7,.12,8,64),new THREE.MeshBasicMaterial({color:0x72d9c7}));ring.rotation.x=Math.PI/2;ring.position.set(x,-4.8,z);ring.layers.enable(1);scene.add(ring);}
earth(-75,0);earth(-45,0);earth(0,-10);
machine(-45,-20);machine(-75,-20);machine(-75,15,'move.png',true);machine(-45,15,'move.png',true);machine(0,10);machine(26,0,'electronics.png');machine(45,0,'electronics.png');
new GLTFLoader().load('./source/v4-vue/public/com/computer.gltf',gltf=>{gltf.scene.traverse(o=>{if(o.isMesh)o.material=material('#8ba5ac');});gltf.scene.scale.setScalar(150);gltf.scene.position.set(71,-6,15);scene.add(gltf.scene);const second=gltf.scene.clone();second.position.z=-5;scene.add(second);},undefined,()=>{for(const z of [-5,15]){box(9,7,1,71,1,z,'#9bb2b8');box(6,.5,5,71,-4,z,'#667d85');}});
const paths=[
 [[-75,-4,0],[-45,-4,0]], [[-75,-4,15],[-45,-4,15]], [[-75,-4,-20],[-45,-4,-20]],
 [[-75,-4,15],[-75,-4,-40],[-20,-4,-40],[-20,-4,-10],[0,-4,-10]],
 [[-45,-4,15],[-45,-4,-35],[-30,-4,-35],[-30,-4,10],[0,-4,10]],
 [[0,-4,10],[15,-4,0],[56,-4,0],[71,-4,10]], [[0,-4,-10],[15,-4,0],[56,-4,0],[71,-4,-10]]
];
const textures=[];
paths.forEach((points,i)=>{const path=new THREE.CurvePath();for(let j=1;j<points.length;j++)path.add(new THREE.LineCurve3(new THREE.Vector3(...points[j-1]),new THREE.Vector3(...points[j])));
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=32;const ctx=canvas.getContext('2d');ctx.fillStyle=i<5?'#397f75':'#886c75';ctx.fillRect(0,0,256,32);for(let n=0;n<4;n++){const x=n*64;ctx.fillStyle='#f9d68b';ctx.beginPath();ctx.moveTo(x+8,3);ctx.lineTo(x+29,16);ctx.lineTo(x+8,29);ctx.lineTo(x+18,16);ctx.closePath();ctx.fill();}const texture=new THREE.CanvasTexture(canvas);texture.wrapS=THREE.RepeatWrapping;texture.colorSpace=THREE.SRGBColorSpace;texture.repeat.x=path.getLength()/22;textures.push(texture);
 const mesh=new THREE.Mesh(new THREE.TubeGeometry(path,128,.48,8,false),new THREE.MeshBasicMaterial({map:texture}));mesh.name=IDS[i];mesh.layers.enable(1);scene.add(mesh);
});
// Translucent perimeter walls preserve the mobile-zone alert beam.
const beamTexture=loader.load(assets+'gradient.png');
const beamMaterial=new THREE.MeshBasicMaterial({color:0xe75a70,map:beamTexture,transparent:true,opacity:.22,side:THREE.DoubleSide,depthWrite:false});
for(const [w,x,z,rotation] of [[100,37,-28,0],[100,37,28,0],[56,-13,0,Math.PI/2],[56,87,0,Math.PI/2]]){const wall=new THREE.Mesh(new THREE.PlaneGeometry(w,10),beamMaterial);wall.position.set(x,-.8,z);wall.rotation.y=rotation;scene.add(wall);}
line([[-13,-5.7,-28],[87,-5.7,-28],[87,-5.7,28],[-13,-5.7,28],[-13,-5.7,-28]],0xe47d8b);
const bloom=new EffectComposer(renderer);bloom.renderToScreen=false;bloom.addPass(new RenderPass(scene,camera));bloom.addPass(new UnrealBloomPass(new THREE.Vector2(1,1),.7,.45,.25));
const final=new EffectComposer(renderer);final.addPass(new RenderPass(scene,camera));final.addPass(new ShaderPass(new THREE.ShaderMaterial({uniforms:{baseTexture:{value:null},bloomTexture:{value:bloom.renderTarget2.texture}},vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D baseTexture;uniform sampler2D bloomTexture;varying vec2 vUv;void main(){gl_FragColor=texture2D(baseTexture,vUv)+texture2D(bloomTexture,vUv);}' }),'baseTexture'));final.addPass(new OutputPass());
const dark=new THREE.MeshBasicMaterial({color:0x000000});const hidden=new Map();const bloomLayer=new THREE.Layers();bloomLayer.set(1);
function render(){const bg=scene.background;scene.background=new THREE.Color(0);scene.traverse(o=>{if((o.isMesh||o.isSprite||o.isLine)&&!bloomLayer.test(o.layers)){hidden.set(o,o.material);o.material=dark;}});bloom.render();for(const [o,m]of hidden)o.material=m;hidden.clear();scene.background=bg;final.render();}
function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);bloom.setSize(w,h);final.setSize(w,h);}
new ResizeObserver(resize).observe(viewport);home();resize();
const names=['Gateway A → Gateway B','Access A → Access B','Router A → Router B','Dedicated → Mobile gateway','Dedicated → Mobile access','Mobile access → Workstation A','Mobile gateway → Workstation B'];
$('routes').innerHTML=IDS.map((id,i)=>`<tr><td><span class="online-dot"></span> FL-${String(i+1).padStart(2,'0')}</td><td>${names[i]}</td><td><i class="${i<5?'mint':'coral'}"></i>${i<5?'Dedicated':'Mobile'}</td><td id="rate-${i}">—</td><td id="offset-${i}">—</td><td>● Available</td></tr>`).join('');
function sync(){const offsets=player.offsets();offsets.forEach((offset,i)=>{textures[i].offset.x=offset;$('offset-'+i).textContent=offset.toFixed(4);});const ms=Math.round(Math.abs(player.time)*1000);$('time').textContent=(player.time<0?'−':'')+String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');$('play-label').textContent=player.playing?'Pause':'Play';$('play-icon').textContent=player.playing?'Ⅱ':'▶';$('play-state').textContent=player.playing?'PLAYING':'PAUSED';$('step').disabled=player.playing||!player.data.length;}
function settle(){player.tick(performance.now());}
$('play').onclick=()=>{settle();player.playing=!player.playing;sync();};
$('step').onclick=()=>{settle();player.step();sync();};
$('reset').onclick=()=>{settle();player.reset();sync();};
for(const [id,direction]of [['forward',1],['reverse',-1]])$(id).onclick=()=>{settle();player.direction=direction;for(const name of ['forward','reverse']){$(name).classList.toggle('selected',name===id);$(name).setAttribute('aria-pressed',String(name===id));}sync();};
$('speed').oninput=e=>{settle();player.speed=Number(e.target.value);$('speed-value').value=player.speed.toFixed(2)+'×';};
async function reload(){const button=$('reload');button.disabled=true;button.textContent='↻  Loading…';try{const response=await fetch('./public/data/flow-rates.json',{cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);const next=validateData(await response.json());player.data=next;player.reset();player.last=performance.now();next.forEach((t,i)=>$('rate-'+i).textContent=t.rate.toFixed(2));$('play').disabled=false;$('reset').disabled=false;$('data-badge').textContent='VALID';$('data-badge').classList.remove('error');$('data-status').className='';$('data-status').textContent='Configuration loaded successfully.';sync();}catch(error){$('data-status').className='error';$('data-status').textContent='Data rejected: '+error.message;$('data-badge').textContent=player.data.length?'RELOAD ERROR':'NO DATA';$('data-badge').classList.add('error');}finally{button.disabled=false;button.textContent='↻  Reload Data';}}
$('reload').onclick=reload;
await reload();
// One render loop; controls never start another animation chain.
function frame(now){requestAnimationFrame(frame);player.tick(now);sync();controls.update();beamMaterial.opacity=.16+.08*(.5+.5*Math.sin(player.time*Math.PI));render();}
requestAnimationFrame(frame);
