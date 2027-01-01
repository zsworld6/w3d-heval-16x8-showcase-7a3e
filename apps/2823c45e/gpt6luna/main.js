import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const stage = document.querySelector('#stage');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#081114');
scene.fog = new THREE.Fog('#081114', 125, 270);
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, .1, 500);
camera.position.set(1, 78, 123);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0); controls.enableDamping = true; controls.dampingFactor = .06;
controls.minDistance = 70; controls.maxDistance = 190; controls.maxPolarAngle = Math.PI * .48;

scene.add(new THREE.HemisphereLight(0xc5eee3, 0x18272a, 2.2));
const key = new THREE.DirectionalLight(0xa6f4dc, 2.5); key.position.set(-45, 80, 36); scene.add(key);
const rim = new THREE.PointLight(0x43d3ac, 95, 155); rim.position.set(0, 24, 0); scene.add(rim);

function standard(color, roughness=.6, metalness=.1, emissive='#000000', intensity=0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity:intensity });
}
const floor = new THREE.Mesh(new THREE.PlaneGeometry(230,150), standard('#142326',.9,.25));
floor.rotation.x=-Math.PI/2; floor.position.y=-9; scene.add(floor);
const grid = new THREE.GridHelper(220,44,'#35615a','#1a302f'); grid.position.y=-8.94; grid.material.transparent=true; grid.material.opacity=.32; scene.add(grid);
function box(w,h,d,mat,x,y,z,parent=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);parent.add(m);return m;}
// Zone platforms and perimeter rails retain the two distinct machine-room areas.
const platformA=box(64,1.3,53,standard('#17292b',.65,.3),-48,-8.25,0);
const platformB=box(77,1.3,53,standard('#202629',.65,.3),43,-8.25,0);
function zoneLine(x,z,w,d,color){const mat=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.65});const pts=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[-w/2,-d/2]].map(([a,b])=>new THREE.Vector3(x+a,-7.5,z+b));const g=new THREE.BufferGeometry().setFromPoints(pts);scene.add(new THREE.Line(g,mat));}
zoneLine(-48,0,64,53,0x52d5ae);zoneLine(43,0,77,53,0xe3aa6b);
const cabinetMat=standard('#33474a',.35,.72,'#0e2424',.55), edgeMat=standard('#101b1e',.4,.65), glassMat=new THREE.MeshStandardMaterial({color:'#1d3838',roughness:.22,metalness:.45,emissive:'#236b5c',emissiveIntensity:.2});
function cabinet(x,z,accent){const g=new THREE.Group();scene.add(g);box(10,21,10,cabinetMat,0,2,0,g);box(10.3,1,10.3,edgeMat,0,12.5,0,g);box(10.3,1,10.3,edgeMat,0,-8.5,0,g);box(7.7,16,.22,glassMat,0,2,5.12,g);for(let y=-4;y<=8;y+=3.4){box(6.7,.35,.3,standard(accent,.3,.2,accent,.65),0,y,5.32,g);box(.45,1.3,.28,standard('#b7e5d7',.3,.2,'#83ffe0',.7),-3,y+.7,5.32,g)}for(const xx of [-4,4])box(.25,18,.28,standard(accent,.25,.3,accent,.4),xx,2,5.3,g);g.position.set(x,0,z);return g;}
[-67,-48,-29].forEach((x,i)=>cabinet(x,-14,i===1?'#52d5ae':'#386f64'));
[-67,-48,-29].forEach((x,i)=>{const c=cabinet(x,14,i===1?'#52d5ae':'#386f64');c.rotation.y=Math.PI});
[-7,12,31,50,69].forEach((x,i)=>cabinet(x,-14,i%2?'#e1a36b':'#9d876f'));
[-7,12,31,50,69].forEach((x,i)=>{const c=cabinet(x,14,i%2?'#e1a36b':'#9d876f');c.rotation.y=Math.PI});
// Small hub terminals make the network routes readable at a glance.
const hubMat=standard('#738f8a',.28,.6,'#245a4d',.5);[-20,0,20,40].forEach(x=>{box(3,5,3,hubMat,x,-4,0);const lamp=new THREE.Mesh(new THREE.SphereGeometry(.65,12,8),new THREE.MeshBasicMaterial({color:'#7fffd0'}));lamp.position.set(x,-.5,0);scene.add(lamp)});

const routeDefs=[
 ['private-main',[[-48,-5,0],[0,-4,0],[43,-5,0]]],
 ['private-east',[[-67,-5,14],[-48,-4,3],[-25,-4,0],[0,-4,0],[22,-4,-1],[43,-5,-14]]],
 ['private-west',[[-67,-5,-14],[-48,-4,-3],[-25,-4,0],[0,-4,0],[22,-4,1],[43,-5,14]]],
 ['private-uplink-a',[[-67,-5,14],[-67,-4,27],[-25,-4,27],[-25,-4,0]]],
 ['private-uplink-b',[[-29,-5,14],[-29,-4,27],[43,-4,27],[43,-5,14]]],
 ['mobile-a',[[-7,-5,-14],[0,-4,0],[31,-4,0],[69,-5,-14]]],
 ['mobile-b',[[-7,-5,14],[0,-4,0],[31,-4,0],[69,-5,14]]]
];
function flowTexture(color){const c=document.createElement('canvas');c.width=512;c.height=64;const x=c.getContext('2d');const grad=x.createLinearGradient(0,0,512,0);grad.addColorStop(0,'rgba(0,0,0,0)');grad.addColorStop(.15,color);grad.addColorStop(.38,'rgba(255,255,255,.82)');grad.addColorStop(.5,color);grad.addColorStop(.7,'rgba(255,255,255,.38)');grad.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=grad;x.fillRect(0,0,512,64);for(let y=5;y<64;y+=16){x.fillStyle='rgba(220,255,244,.28)';x.fillRect(0,y,512,1)}const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,1);t.colorSpace=THREE.SRGBColorSpace;return t;}
const routes=new Map();
for(const [id,points] of routeDefs){const color=id.startsWith('mobile')?0xf0ad6c:0x58e3b4;const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const geometry=new THREE.TubeGeometry(curve,Math.max(80,points.length*32),.58,10,false);const texture=flowTexture(id.startsWith('mobile')?'#f2ad70':'#55e4b5');const material=new THREE.MeshStandardMaterial({color:'#c6ddd4',map:texture,emissive:id.startsWith('mobile')?'#79451d':'#164e40',emissiveMap:texture,emissiveIntensity:1.55,roughness:.35,metalness:.28});const mesh=new THREE.Mesh(geometry,material);scene.add(mesh);routes.set(id,{texture,mesh,rate:0,initial:0});}

// Label sprites remain scene-anchored and visible while controls orbit the room.
function labelTexture(title,sub,color){const c=document.createElement('canvas');c.width=512;c.height=128;const x=c.getContext('2d');x.fillStyle='rgba(7,19,20,.84)';x.beginPath();x.roundRect(2,2,508,124,12);x.fill();x.strokeStyle=color;x.lineWidth=2;x.stroke();x.fillStyle=color;x.font='500 20px monospace';x.fillText(sub,24,39);x.fillStyle='#e2f1eb';x.font='600 29px sans-serif';x.fillText(title,24,84);return new THREE.CanvasTexture(c)}
function makeLabel(title,sub,color,pos){const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTexture(title,sub,color),transparent:true,depthTest:false}));sprite.position.set(...pos);sprite.scale.set(30,7.5,1);scene.add(sprite)}
makeLabel('Dedicated network','ZONE 01 / PRIVATE','#78f0cb',[-48,22,0]);makeLabel('Mobile network','ZONE 02 / MOBILE','#ffbd75',[43,22,0]);
// Pulsing alert beam is independent from flow playback.
const beamGeo=new THREE.CylinderGeometry(.13,.5,20,20,1,true);const beamMat=new THREE.MeshBasicMaterial({color:'#ff4e43',transparent:true,opacity:.19,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending});const beam=new THREE.Mesh(beamGeo,beamMat);beam.position.set(0,1,0);scene.add(beam);
const beacon=new THREE.Mesh(new THREE.SphereGeometry(1.3,20,14),new THREE.MeshBasicMaterial({color:'#ff6351'}));beacon.position.set(0,12,0);scene.add(beacon);

// Selective bloom: only emissive scene objects survive the darkening pass.
const bloomLayer=new THREE.Layers();bloomLayer.set(1);const darkMaterial=new THREE.MeshBasicMaterial({color:'black'});const materialCache=new Map();
const bloomScene=new THREE.Scene();const renderPass=new RenderPass(scene,camera);const bloomComposer=new EffectComposer(renderer);bloomComposer.renderToScreen=false;bloomComposer.addPass(renderPass);bloomComposer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),1.25,.35,.18));
const finalComposer=new EffectComposer(renderer);finalComposer.addPass(new RenderPass(scene,camera));const blend=new ShaderPass(new THREE.ShaderMaterial({uniforms:{baseTexture:{value:null},bloomTexture:{value:bloomComposer.renderTarget2.texture}},vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'uniform sampler2D baseTexture;uniform sampler2D bloomTexture;varying vec2 vUv;void main(){gl_FragColor=texture2D(baseTexture,vUv)+texture2D(bloomTexture,vUv);}' }), 'baseTexture');finalComposer.addPass(blend);const fxaa=new ShaderPass(FXAAShader);fxaa.renderToScreen=true;finalComposer.addPass(fxaa);
function darken(obj){if((obj.isMesh||obj.isSprite)&&bloomLayer.test(obj.layers)===false){materialCache.set(obj.uuid,obj.material);obj.material=darkMaterial}}
function restore(obj){const original=materialCache.get(obj.uuid);if(original){obj.material=original;materialCache.delete(obj.uuid)}}
// Mark only the route flow and alert as bloom sources; the overall room remains crisp.
routes.forEach(({mesh})=>mesh.layers.enable(1));beam.layers.enable(1);beacon.layers.enable(1);

const state={playing:false,direction:1,speed:1,elapsed:0,lastStamp:null,raf:0};let activeData=null;
function validateData(raw){if(!raw||raw.version!==1||!Array.isArray(raw.routes))throw new Error('Expected version 1 with a routes array.');if(raw.routes.length!==routes.size)throw new Error(`Expected exactly ${routes.size} routes.`);const next=new Map();for(const item of raw.routes){if(!item||typeof item.id!=='string'||!Number.isFinite(item.rate)||item.rate<0||item.rate>10||!Number.isFinite(item.offset)||item.offset<0||item.offset>=1)throw new Error('Each route needs an id, a rate from 0 to 10, and an offset from 0 to 1.');if(!routes.has(item.id)||next.has(item.id))throw new Error(`Unknown or duplicate route: ${item.id}`);next.set(item.id,{rate:item.rate,offset:item.offset})}if(next.size!==routes.size)throw new Error('Route IDs do not match the scene.');return next}
function commitData(data){activeData=data;state.elapsed=0;for(const [id,route] of routes){const config=data.get(id);route.rate=config.rate;route.initial=config.offset;route.texture.offset.x=config.offset}state.lastStamp=null;}
async function loadData(){const response=await fetch('./public/data/flow-rates.json',{cache:'no-store'});if(!response.ok)throw new Error(`Data request failed (${response.status}).`);return validateData(await response.json())}
const notice=document.querySelector('#notice');let noticeTimer;function message(text){notice.textContent=text;notice.classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.classList.remove('show'),2800)}
function setPlaying(value){state.playing=value;state.lastStamp=null;document.querySelector('#play').textContent=value?'❚❚  Pause':'▶  Play';document.querySelector('#play').classList.toggle('primary',!value);const status=document.querySelector('#status');status.classList.toggle('paused',!value);status.querySelector('span').textContent=value?'PLAYING':'PAUSED'}
function draw(){scene.traverse(darken);bloomComposer.render();scene.traverse(restore);finalComposer.render()}
function renderFrame(now){state.raf=requestAnimationFrame(renderFrame);if(state.playing){if(state.lastStamp!==null){state.elapsed+=(now-state.lastStamp)/1000*state.speed*state.direction}state.lastStamp=now;for(const r of routes.values())r.texture.offset.x=r.initial+r.rate*state.elapsed}else state.lastStamp=null;controls.update();const pulse=.5+.5*Math.sin(now*.002);beam.material.opacity=.12+pulse*.11;beacon.scale.setScalar(.85+pulse*.25);draw()}
function reset(){state.elapsed=0;setPlaying(false);for(const r of routes.values())r.texture.offset.x=r.initial}
document.querySelector('#play').addEventListener('click',()=>setPlaying(!state.playing));
document.querySelector('#step').addEventListener('click',()=>{if(state.playing)return;state.elapsed+=state.direction*state.speed/60;for(const r of routes.values())r.texture.offset.x=r.initial+r.rate*state.elapsed});
document.querySelector('#reset').addEventListener('click',reset);
document.querySelector('#direction').addEventListener('change',e=>{state.direction=Number(e.target.value);state.lastStamp=null});
document.querySelector('#speed').addEventListener('input',e=>{state.speed=Number(e.target.value);document.querySelector('#speedout').textContent=`${state.speed.toFixed(2)}×`;state.lastStamp=null});
document.querySelector('#reload').addEventListener('click',async e=>{const button=e.currentTarget;button.disabled=true;button.textContent='Loading…';try{const candidate=await loadData();commitData(candidate);message('Flow data reloaded; playback reset to the new initial offsets.')}catch(err){message(`Reload rejected: ${err.message}`)}finally{button.disabled=false;button.textContent='↻  Reload data'}});
function resize(){camera.aspect=innerWidth/innerHeight;if(camera.aspect<.8){camera.position.set(1,150,345);controls.maxDistance=430}else{camera.position.set(1,78,123);controls.maxDistance=190}controls.target.set(0,0,0);controls.update();camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);bloomComposer.setSize(innerWidth,innerHeight);finalComposer.setSize(innerWidth,innerHeight);const pr=renderer.getPixelRatio();fxaa.material.uniforms.resolution.value.set(1/(innerWidth*pr),1/(innerHeight*pr))}addEventListener('resize',resize);resize();
try{commitData(await loadData())}catch(err){message(`Could not load flow data: ${err.message}`);for(const r of routes.values()){r.initial=0;r.texture.offset.x=0}}
state.raf=requestAnimationFrame(renderFrame);
