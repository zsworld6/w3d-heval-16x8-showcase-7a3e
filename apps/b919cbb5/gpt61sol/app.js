import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const DURATION = 12;
const ids = ['wing-left', 'wing-right'];
const defaults = () => Object.fromEntries(ids.map((id, i) => [id, [0, 6, 12].map((time, j) => ({time, position:[i ? 0.88 : -0.88, 2.45, 0], rotation:[0, 0, (i ? 1 : -1) * [78, 35, 0][j]], scale:1}))]));
let keyframes = defaults(), time = 0, playing = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#181e1c');
scene.fog = new THREE.Fog('#181e1c', 19, 42);
const camera = new THREE.PerspectiveCamera(39, 1, .1, 100);
camera.position.set(10, 7.4, 12.8);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('scene').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.8, 0); controls.enableDamping = true; controls.minDistance = 6; controls.maxDistance = 26; controls.maxPolarAngle = Math.PI / 2.05;
scene.add(new THREE.HemisphereLight('#d9ead5', '#444f42', 2));
const light = new THREE.DirectionalLight('#f0f3dc', 3.5); light.position.set(-5, 10, 7); light.castShadow = true; light.shadow.mapSize.set(2048,2048); light.shadow.camera.left=-9;light.shadow.camera.right=9;light.shadow.camera.top=9;light.shadow.camera.bottom=-9;light.shadow.normalBias=.025;scene.add(light);
const rim = new THREE.DirectionalLight('#9fbdbb', 2);rim.position.set(5,5,-7);scene.add(rim);
const mat = (color, metalness=.4, roughness=.5) => new THREE.MeshStandardMaterial({color,metalness,roughness});
function mesh(geometry, material, parent, position=[0,0,0]) { const obj=new THREE.Mesh(geometry,material);obj.position.set(...position);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj; }
const ground = mesh(new THREE.PlaneGeometry(200,200),mat('#1b241e',.05,.95),scene);ground.rotation.x=-Math.PI/2;ground.position.y=-.02;
const grid = new THREE.GridHelper(60,60,'#3b4b3b','#2c382e');grid.position.y=.003;grid.material.transparent=true;grid.material.opacity=.55;scene.add(grid);
const metal=mat('#aeb5a5',.75,.34), dark=mat('#333e35',.7,.45), gold=mat('#b9a572',.65,.45);
mesh(new THREE.CylinderGeometry(1.05,1.22,.25,64),dark,scene,[0,.125,0]);
mesh(new THREE.CylinderGeometry(.72,.86,.92,64),metal,scene,[0,.69,0]);
mesh(new THREE.CylinderGeometry(.88,.88,.13,64),dark,scene,[0,1.2,0]);
mesh(new THREE.CylinderGeometry(.45,.45,.25,32),gold,scene,[0,1.38,0]);
const bus = mesh(new THREE.BoxGeometry(1.65,1.65,1.5),gold,scene,[0,2.38,0]);
mesh(new THREE.BoxGeometry(1.48,1.38,.05),metal,bus,[0,0,.78]);
mesh(new THREE.BoxGeometry(1.2,1.1,.035),dark,bus,[0,0,.82]);
for(let x=-.4;x<=.4;x+=.4)for(let y=-.35;y<=.35;y+=.35)mesh(new THREE.BoxGeometry(.27,.22,.025),mat('#828e80'),bus,[x,y,.85]);
mesh(new THREE.BoxGeometry(1.45,.07,1.36),metal,bus,[0,.85,0]);
mesh(new THREE.CylinderGeometry(.045,.045,.65,12),metal,scene,[.43,3.54,-.22]);
mesh(new THREE.SphereGeometry(.09,12,8),gold,scene,[.43,3.9,-.22]);
const wings={};
ids.forEach((id, index)=>{
 const side=index ? 1:-1;const wing=new THREE.Group();wing.name=id;scene.add(wing);wings[id]=wing;
 const frame=mat(index?'#688d8c':'#a2b07f',.75,.4), cell=mat(index?'#294f58':'#354c50',.65,.32), lines=mat(index?'#669394':'#839b85',.6,.4);
 mesh(new THREE.BoxGeometry(.55,.12,.17),metal,wing,[side*.2,0,0]);
 for(let panel=0;panel<3;panel++){
  const cx=side*(.8+panel*1.12);
  mesh(new THREE.BoxGeometry(1.08,.085,2.05),frame,wing,[cx,0,0]);
  mesh(new THREE.BoxGeometry(1.00,.025,1.96),cell,wing,[cx,.055,0]);
  for(let col=0;col<4;col++)for(let row=0;row<8;row++){
   mesh(new THREE.BoxGeometry(.222,.008,.214),cell,wing,[cx-.367+col*.245,.074,-.856+row*.245]);
  }
  for(let col=0;col<5;col++)mesh(new THREE.BoxGeometry(.009,.009,1.96),lines,wing,[cx-.49+col*.245,.081,0]);
  for(let row=0;row<9;row++)mesh(new THREE.BoxGeometry(.99,.009,.009),lines,wing,[cx,.081,-.98+row*.245]);
  mesh(new THREE.BoxGeometry(.075,.13,2.12),metal,wing,[cx+side*.53,0,0]);
 }
 mesh(new THREE.CylinderGeometry(.15,.15,.28,24),dark,wing).rotation.x=Math.PI/2;
});

for (const type of ['position','rotation']) for (const coord of ['x','y','z']) {
 const wrap=document.createElement('div');wrap.className='num-wrap';
 const label=document.createElement('label');label.htmlFor=`${type}-${coord}`;label.textContent=coord.toUpperCase();
 const input=document.createElement('input');input.id=label.htmlFor;input.type='number';input.step='any';input.required=true;input.min=type==='position'?-10:-180;input.max=type==='position'?10:180;input.setAttribute('aria-label',`${type} ${coord}`);
 wrap.append(label,input);$(`${type}-fields`).append(wrap);
}
function evaluate(frames,t){
 if(t<=frames[0].time)return frames[0];if(t>=frames.at(-1).time)return frames.at(-1);
 const upper=frames.findIndex(f=>f.time>=t);const a=frames[upper-1],b=frames[upper],u=(t-a.time)/(b.time-a.time);
 return {position:a.position.map((v,i)=>THREE.MathUtils.lerp(v,b.position[i],u)),rotation:a.rotation.map((v,i)=>THREE.MathUtils.lerp(v,b.rotation[i],u)),scale:THREE.MathUtils.lerp(a.scale,b.scale,u)};
}
function showFields(){const value=evaluate(keyframes[$('wing').value],time);for(const type of ['position','rotation'])['x','y','z'].forEach((a,i)=>$(type+'-'+a).value=Number(value[type][i].toFixed(4)));$('scale').value=Number(value.scale.toFixed(4));$('object-material').textContent=$('wing').value==='wing-left'?'PORT ARRAY':'STARBOARD ARRAY';}
function setTime(t){time=Math.max(0,Math.min(DURATION,t));for(const id of ids){const v=evaluate(keyframes[id],time);wings[id].position.set(...v.position);wings[id].rotation.set(...v.rotation.map(THREE.MathUtils.degToRad));wings[id].scale.setScalar(v.scale);}const text=time.toFixed(2).padStart(5,'0');$('time-display').textContent=text;$('inspector-time').innerHTML=`${text} <small>s</small>`;$('scrubber').value=time;showFields();}
function markers(){ids.forEach((id,i)=>{const container=$(i?'right-keys':'left-keys');container.replaceChildren();keyframes[id].forEach(f=>{const dot=document.createElement('span');dot.className='key';dot.style.left=`${f.time/DURATION*100}%`;dot.title=`${id}: ${f.time.toFixed(2)} s`;container.append(dot);});});$('key-count').textContent=ids.reduce((n,id)=>n+keyframes[id].length,0);}
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function pause(){playing=false;$('play').textContent='▶';$('play').setAttribute('aria-label','Play');$('play-status').textContent='PAUSED';}
$('wing').addEventListener('change',()=>{showFields();message('Ready to edit');});
$('transform-form').addEventListener('submit',e=>{e.preventDefault();const inputs=[...$('transform-form').querySelectorAll('input')];if(inputs.some(el=>el.value.trim()===''||!Number.isFinite(Number(el.value))||!el.checkValidity())){message('Enter all values: position −10 to 10 m, rotation −180 to 180°, scale 0.1 to 3.',true);return;}pause();const frame={time,position:['x','y','z'].map(a=>Number($('position-'+a).value)),rotation:['x','y','z'].map(a=>Number($('rotation-'+a).value)),scale:Number($('scale').value)};const list=keyframes[$('wing').value];const existing=list.findIndex(f=>Math.abs(f.time-time)<.00001);if(existing<0)list.push(frame);else list[existing]=frame;list.sort((a,b)=>a.time-b.time);markers();setTime(time);message(`Keyframe saved at ${time.toFixed(2)} s.`);});
$('scrubber').addEventListener('input',e=>{pause();setTime(Number(e.target.value));message('Ready to edit');});
$('play').addEventListener('click',()=>{if(playing){pause();return;}if(time>=DURATION)setTime(0);playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause');$('play-status').textContent='PLAYING';});
$('restart').addEventListener('click',()=>{pause();setTime(0);message('Sequence restarted. Edits retained.');});
$('reset').addEventListener('click',()=>{pause();keyframes=defaults();$('wing').value='wing-left';controls.reset();markers();setTime(0);message('Scene restored to initial state.');});
$('export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({version:1,duration:DURATION,keyframes},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='array-deployment.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Timeline exported.');});
function validateData(data){if(!data||data.version!==1||data.duration!==DURATION||!data.keyframes||Object.keys(data.keyframes).length!==2)throw Error('Unsupported timeline format.');const result={};for(const id of ids){const frames=data.keyframes[id];if(!Array.isArray(frames)||!frames.length||frames.length>2000)throw Error('Each wing needs 1–2000 keyframes.');const seen=new Set();result[id]=frames.map(f=>{if(!f||typeof f.time!=='number'||!Number.isFinite(f.time)||f.time<0||f.time>DURATION||seen.has(f.time))throw Error('Keyframe times must be unique and between 0 and 12 s.');seen.add(f.time);for(const [field,limit] of [['position',10],['rotation',180]])if(!Array.isArray(f[field])||f[field].length!==3||f[field].some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>limit))throw Error('Invalid position or rotation values.');if(typeof f.scale!=='number'||!Number.isFinite(f.scale)||f.scale<.1||f.scale>3)throw Error('Scale must be between 0.1 and 3.');return {time:f.time,position:[...f.position],rotation:[...f.rotation],scale:f.scale};}).sort((a,b)=>a.time-b.time);}return result;}
$('import').addEventListener('click',()=>$('import-file').click());
$('import-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2e6)throw Error('File exceeds 2 MB.');const parsed=validateData(JSON.parse(await file.text()));pause();keyframes=parsed;markers();setTime(time);message('Timeline imported successfully.');}catch(error){message(`Import failed: ${error instanceof SyntaxError?'Malformed JSON.':error.message} Current work retained.`,true);}e.target.value='';});
controls.saveState();new ResizeObserver(()=>{const el=$('scene');camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);}).observe($('scene'));
markers();setTime(0);let last=performance.now();function animate(now){requestAnimationFrame(animate);const delta=Math.min((now-last)/1000,.1);last=now;if(playing){setTime(time+delta);if(time>=DURATION)pause();}controls.update();renderer.render(scene,camera);}requestAnimationFrame(animate);
