import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const ids = ['wing-left', 'wing-right'];
const duration = 10;
let time = 0, playing = false, selected = ids[0];
const initial = () => Object.fromEntries(ids.map((id, i) => [id, [0, 5, 10].map((t, n) => ({time:t, position:[i ? 1.05 : -1.05, 2.85, 0], rotation:[0, 0, (i ? 1 : -1) * [72, 32, 0][n]], scale:1}))]));
let keyframes = initial();
for (const kind of ['position','rotation']) {
  for (const axis of ['x','y','z']) {
    const field = document.createElement('div'); field.className='vector-field';
    const limit = kind === 'position' ? 10 : 360;
    field.innerHTML=`<label for="${kind}-${axis}">${axis.toUpperCase()}</label><input id="${kind}-${axis}" name="${kind}-${axis}" aria-label="${kind} ${axis.toUpperCase()}" type="number" step="0.01" min="-${limit}" max="${limit}" required>`;
    $(`${kind}-fields`).append(field);
  }
}
const scene = new THREE.Scene();
scene.background = new THREE.Color('#191d21');
scene.fog = new THREE.Fog('#191d21', 26, 60);
const camera = new THREE.PerspectiveCamera(36, 1, .1, 100);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.35;
$('scene').append(renderer.domElement);
renderer.domElement.setAttribute('aria-label','Satellite with two articulated solar wings on a cylindrical pedestal');
renderer.domElement.setAttribute('role','img');
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping=true;controls.minDistance=7;controls.maxDistance=32;controls.maxPolarAngle=Math.PI*.48;
function frame(){camera.position.set(12,9.5,15);controls.target.set(0,2.4,0);controls.update();}
frame();
scene.add(new THREE.HemisphereLight(0xc9dcf4,0x44413b,2.0));
const sun = new THREE.DirectionalLight(0xffe6ce,3.8);sun.position.set(-5,12,8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12});sun.shadow.normalBias=.04;scene.add(sun);
const fill = new THREE.DirectionalLight(0x9fc9f9,2.4);fill.position.set(6,5,-8);scene.add(fill);
const mat=(color,metalness=.5,roughness=.45)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
const graphite=mat('#3c4248',.7),silver=mat('#aeb6bc',.8,.29),gold=mat('#bd9560',.7,.4),dark=mat('#171f2c',.4);
function mesh(geometry,material,parent=scene,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function box(w,h,d,m,p,x=0,y=0,z=0){return mesh(new THREE.BoxGeometry(w,h,d),m,p,x,y,z);}
const floor=mesh(new THREE.PlaneGeometry(200,200),mat('#20252a',.1,.94));floor.rotation.x=-Math.PI/2;floor.position.y=-.012;floor.castShadow=false;
const grid=new THREE.GridHelper(80,80,0x41494e,0x2d353b);grid.position.y=.003;grid.material.transparent=true;grid.material.opacity=.42;scene.add(grid);
mesh(new THREE.CylinderGeometry(1.7,1.85,.22,80),graphite,scene,0,.11,0);
mesh(new THREE.CylinderGeometry(1.35,1.52,.62,80),mat('#30383e',.7),scene,0,.53,0);
mesh(new THREE.CylinderGeometry(1.45,1.45,.07,80),silver,scene,0,.88,0);
mesh(new THREE.CylinderGeometry(.42,.55,1.05,40),graphite,scene,0,1.4,0);
mesh(new THREE.CylinderGeometry(.68,.68,.14,48),silver,scene,0,1.96,0);
const bus=new THREE.Group();scene.add(bus);
box(1.95,1.65,1.65,gold,bus,0,2.85,0);
box(1.8,1.48,.06,graphite,bus,0,2.85,.855);
for(let i=0;i<8;i++)box(1.45,.045,.045,silver,bus,0,2.38+i*.12,.9);
box(1.95,.1,1.75,silver,bus,0,3.7,0);box(1.95,.1,1.75,silver,bus,0,2,0);
for(const x of [-.96,.96])for(const z of [-.81,.81])box(.09,1.65,.09,silver,bus,x,2.85,z);
mesh(new THREE.CylinderGeometry(.39,.5,.18,40),graphite,bus,0,3.84,0);
const dish=mesh(new THREE.SphereGeometry(.48,40,20,0,Math.PI*2,0,Math.PI*.42),silver,bus,0,3.95,0);dish.scale.y=.35;
mesh(new THREE.CylinderGeometry(.018,.018,.5,8),silver,bus,0,4.23,0);
box(.07,.65,.07,silver,bus,.68,3.98,-.6);
const wings={};
ids.forEach((id,index)=>{
  const group=new THREE.Group();group.name=id;scene.add(group);wings[id]=group;
  const sign=index?1:-1;
  const cellMat=mat(index?'#254753':'#243b67',.68,.3);
  const traceMat=mat(index?'#6a9296':'#6c87b1',.55,.45);
  const hinge=mesh(new THREE.CylinderGeometry(.16,.16,1.9,24),silver,group);hinge.rotation.x=Math.PI/2;
  box(.55,.12,.17,silver,group,sign*.25,0,0);
  for(let panel=0;panel<3;panel++){
    const cx=sign*(1.08+panel*1.52);
    box(1.49,.09,2.35,silver,group,cx,0,0);
    box(1.4,.025,2.24,dark,group,cx,.057,0);
    for(let col=0;col<4;col++)for(let row=0;row<8;row++){
      const x=cx+(col-1.5)*.338,z=(row-3.5)*.272;
      box(.316,.015,.25,cellMat,group,x,.077,z);
      box(.006,.002,.246,traceMat,group,x,.086,z);
    }
    for(const z of [-1.17,1.17])box(1.49,.055,.035,silver,group,cx,.07,z);
    if(panel<2)for(const z of [-.83,.83])box(.19,.12,.12,graphite,group,sign*(1.84+panel*1.52),0,z);
  }
  box(.2,.07,2.35,mat(index?'#91b8ab':'#e4a06b',.5),group,sign*.45,.09,0);
});
function evaluate(frames,t){
  if(t<=frames[0].time)return structuredClone(frames[0]);
  if(t>=frames.at(-1).time)return structuredClone(frames.at(-1));
  const end=frames.findIndex(f=>f.time>=t),a=frames[end-1],b=frames[end],u=(t-a.time)/(b.time-a.time);
  return {position:a.position.map((v,i)=>THREE.MathUtils.lerp(v,b.position[i],u)),rotation:a.rotation.map((v,i)=>THREE.MathUtils.lerp(v,b.rotation[i],u)),scale:THREE.MathUtils.lerp(a.scale,b.scale,u)};
}
function updateFields(){const value=evaluate(keyframes[selected],time);for(const kind of ['position','rotation'])['x','y','z'].forEach((a,i)=>{$(`${kind}-${a}`).value=Number(value[kind][i].toFixed(4));});$('scale').value=Number(value.scale.toFixed(4));}
function evaluateTime(t){time=Math.max(0,Math.min(duration,t));for(const id of ids){const v=evaluate(keyframes[id],time);wings[id].position.fromArray(v.position);wings[id].rotation.set(...v.rotation.map(THREE.MathUtils.degToRad));wings[id].scale.setScalar(v.scale);}$('scrubber').value=time;$('time-display').textContent=time.toFixed(2).padStart(5,'0');$('edit-time').innerHTML=`${time.toFixed(2)} <small>s</small>`;$('playhead').style.left=`${time/duration*100}%`;updateFields();}
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function setPlaying(value){playing=value;$('play').innerHTML=value?'Ⅱ <span>Pause</span>':'▶ <span>Play</span>';$('play-state').textContent=value?'PLAYING':'PAUSED';}
function drawKeys(){ids.forEach((id,i)=>{const track=$(i?'right-track':'left-track');track.replaceChildren();for(const f of keyframes[id]){const k=document.createElement('span');k.className='key';k.style.left=`${f.time/10*100}%`;k.title=`${id}: ${f.time.toFixed(2)} s`;track.append(k);}});$('key-count').textContent=ids.reduce((n,id)=>n+keyframes[id].length,0);}
function select(id){selected=id;$('wing').value=id;$('component-id').textContent=id;$('selected-label').textContent=`${id.replace('-',' ').toUpperCase()} SELECTED`;updateFields();}
$('wing').addEventListener('change',e=>select(e.target.value));
$('scrubber').addEventListener('input',e=>{setPlaying(false);evaluateTime(Number(e.target.value));});
$('play').addEventListener('click',()=>{if(!playing&&time>=duration)evaluateTime(0);setPlaying(!playing);});
$('restart').addEventListener('click',()=>{setPlaying(false);evaluateTime(0);status('Sequence restarted. Keyframes preserved.');});
$('frame').addEventListener('click',frame);
$('transform').addEventListener('focusin',()=>setPlaying(false));
$('transform').addEventListener('submit',e=>{
  e.preventDefault();const value={time};
  for(const kind of ['position','rotation']){const limit=kind==='position'?10:360;value[kind]=[];for(const axis of ['x','y','z']){const input=$(`${kind}-${axis}`),n=Number(input.value);if(input.value.trim()===''||!Number.isFinite(n)||Math.abs(n)>limit){status(`${kind} ${axis.toUpperCase()} must be a number from -${limit} to ${limit}.`,true);input.focus();return;}value[kind].push(n);}}
  const scale=$('scale');value.scale=Number(scale.value);if(scale.value.trim()===''||!Number.isFinite(value.scale)||value.scale<.1||value.scale>3){status('Scale must be a number from 0.1 to 3.',true);scale.focus();return;}
  const frames=keyframes[selected],existing=frames.findIndex(f=>Math.abs(f.time-time)<.000001);if(existing>=0)frames[existing]=value;else frames.push(value);frames.sort((a,b)=>a.time-b.time);evaluateTime(time);drawKeys();status(`Keyframe saved for ${selected} at ${time.toFixed(2)} s.`);
});
$('reset').addEventListener('click',()=>{setPlaying(false);keyframes=initial();select(ids[0]);evaluateTime(0);drawKeys();frame();status('Scene reset to initial deployment sequence.');});
$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({version:1,duration,keyframes},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='array-deployment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Deployment sequence exported.');});
function validateImport(data){
  if(!data||data.version!==1||data.duration!==10||!data.keyframes||Object.keys(data.keyframes).length!==2)throw new Error('Expected version 1, duration 10, and both wing tracks.');
  const result={};for(const id of ids){const frames=data.keyframes[id];if(!Array.isArray(frames)||!frames.length||frames.length>2000)throw new Error(`${id} requires 1–2000 keyframes.`);const seen=new Set();result[id]=frames.map(f=>{if(!f||typeof f.time!=='number'||!Number.isFinite(f.time)||f.time<0||f.time>10||seen.has(f.time))throw new Error('Keyframe times must be unique numbers from 0 to 10.');seen.add(f.time);for(const kind of ['position','rotation']){const limit=kind==='position'?10:360;if(!Array.isArray(f[kind])||f[kind].length!==3||!f[kind].every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=limit))throw new Error(`${kind} must contain three numbers within ±${limit}.`);}if(typeof f.scale!=='number'||!Number.isFinite(f.scale)||f.scale<.1||f.scale>3)throw new Error('Scale must be from 0.1 to 3.');return {time:f.time,position:[...f.position],rotation:[...f.rotation],scale:f.scale};}).sort((a,b)=>a.time-b.time);}return result;
}
$('import').addEventListener('click',()=>{$('import-file').click();});
$('import-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;setPlaying(false);try{if(file.size>2_000_000)throw new Error('File exceeds the 2 MB limit.');const next=validateImport(JSON.parse(await file.text()));keyframes=next;evaluateTime(time);drawKeys();status('Deployment sequence imported.');}catch(error){status(`Import rejected: ${error.message}`,true);}finally{e.target.value='';}});
const resize=new ResizeObserver(()=>{const w=$('scene').clientWidth,h=$('scene').clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();});resize.observe($('scene'));
drawKeys();evaluateTime(0);
let last=performance.now();
renderer.setAnimationLoop(now=>{const dt=Math.min((now-last)/1000,.1);last=now;if(playing){evaluateTime(time+dt);if(time>=duration)setPlaying(false);}controls.update();renderer.render(scene,camera);});
