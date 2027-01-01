import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const initialQueue = [{type:'move',distance:2},{type:'turn',degrees:90},{type:'jump',distance:1},{type:'move',distance:3}];
let queue = structuredClone(initialQueue);
let pose = {x:0,z:0,heading:0};
let playing = false, runId = 0, activeIndex = -1;
const limits = {move:10,jump:10,turn:360};
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9eee4);
const camera = new THREE.PerspectiveCamera(36, 1, .1, 100);
camera.position.set(13, 14, 17);
const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('scene').appendChild(renderer.domElement);
const controls = new OrbitControls(camera,renderer.domElement);
controls.target.set(0,.3,0); controls.enableDamping = true; controls.minDistance=10; controls.maxDistance=32; controls.maxPolarAngle=Math.PI/2.05;
scene.add(new THREE.HemisphereLight(0xffffff,0x98a98b,2.1));
const sun = new THREE.DirectionalLight(0xffffff,2.3); sun.position.set(-5,12,8); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-9;sun.shadow.camera.right=9;sun.shadow.camera.top=9;sun.shadow.camera.bottom=-9;sun.shadow.normalBias=.02;scene.add(sun);
const mat = (color,extra={}) => new THREE.MeshStandardMaterial({color,roughness:.72,...extra});
const floorMat=mat(0xdce7d3), wallMat=mat(0xc3d3b8), lineMat=new THREE.LineBasicMaterial({color:0xb8c9af,transparent:true,opacity:.8});
function box(w,h,d,material,x,y,z,parent=scene,radius=0){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
box(10,.16,10,floorMat,0,-.08,0);
for(let n=-5;n<=5;n++){const points=[new THREE.Vector3(n,.008,-5),new THREE.Vector3(n,.008,5),new THREE.Vector3(-5,.008,n),new THREE.Vector3(5,.008,n)];const lines=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),lineMat);scene.add(lines);}
box(10.3,.42,.18,wallMat,0,.2,-5.08);box(10.3,.42,.18,wallMat,0,.2,5.08);box(.18,.42,10,wallMat,-5.08,.2,0);box(.18,.42,10,wallMat,5.08,.2,0);
// Alternating edge markers make the arena boundaries easy to read.
for(let n=-4.5;n<5;n+=1){box(.48,.025,.12,mat(0xa6bc99),n,.43,-5.08);box(.12,.025,.48,mat(0xa6bc99),-5.08,.43,n);}
const robot = new THREE.Group(); scene.add(robot);
const cream=mat(0xf5f4e9), dark=mat(0x39463d), green=mat(0xbde45f), orange=mat(0xf38d5e), pale=mat(0xd9e6d0);
box(1.05,.26,.78,dark,0,.22,0,robot);
box(.94,.65,.7,cream,0,.64,0,robot);
box(.65,.12,.04,pale,0,.65,-.37,robot);
box(.22,.08,.05,green,0,.66,-.4,robot);
box(.22,.42,.28,cream,-.65,.62,0,robot);box(.22,.42,.28,cream,.65,.62,0,robot);
box(.33,.22,.46,dark,-.31,.11,0,robot);box(.33,.22,.46,dark,.31,.11,0,robot);
box(1.05,.68,.76,cream,0,1.3,0,robot);
box(.83,.39,.04,dark,0,1.3,-.4,robot);
box(.12,.12,.03,green,-.22,1.33,-.43,robot);box(.12,.12,.03,green,.22,1.33,-.43,robot);
box(.15,.16,.15,orange,0,1.11,-.48,robot);
box(.07,.22,.07,dark,0,1.72,0,robot);
const antenna=new THREE.Mesh(new THREE.SphereGeometry(.1,16,12),orange);antenna.position.set(0,1.87,0);antenna.castShadow=true;robot.add(antenna);
function resize(){const el=$('scene');const w=el.clientWidth,h=el.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false)}
new ResizeObserver(resize).observe($('scene'));resize();
function frame(){requestAnimationFrame(frame);controls.update();renderer.render(scene,camera)}frame();
function updatePose(){robot.position.set(pose.x,pose.y||0,pose.z);robot.rotation.y=-pose.heading*Math.PI/180;$('position').textContent=`${format(pose.x)}, ${format(pose.z)}`;$('heading').textContent=`${format(((pose.heading%360)+360)%360)}°`}
function format(value){return String(Math.round(value*100)/100)}
function message(text,error=false){$('message').className='message'+(error?' error':'');$('message').textContent=text}
function renderQueue(){
 $('count').textContent=String(queue.length).padStart(2,'0');$('queue').replaceChildren();
 queue.forEach((step,index)=>{const row=document.createElement('div');row.className='queue-row'+(index===activeIndex?' active':'');const field=step.type==='turn'?'degrees':'distance';const symbol={move:'↑',turn:'↻',jump:'⌁'}[step.type];
 row.innerHTML=`<span class="row-number">${String(index+1).padStart(2,'0')}</span><span class="action-icon ${step.type}">${symbol}</span><span class="action-name">${step.type[0].toUpperCase()+step.type.slice(1)}</span><label class="value-wrap"><input type="number" aria-label="${step.type} ${field} for step ${index+1}" min="${step.type==='turn'?-360:0}" max="${limits[step.type]}" step="${step.type==='turn'?15:0.5}" value="${step[field]}"><span>${step.type==='turn'?'DEG':'UNITS'}</span></label><button class="remove" aria-label="Remove step ${index+1}">×</button>`;
 const input=row.querySelector('input');input.disabled=playing;input.addEventListener('change',()=>{const v=Number(input.value);if(input.value.trim()===''||!Number.isFinite(v)||v<(step.type==='turn'?-360:0)||v>limits[step.type]){input.value=step[field];message(`Enter a valid ${field} for step ${index+1}.`,true);return}step[field]=v;message('Sequence updated. Ready to play.')});
 const remove=row.querySelector('.remove');remove.disabled=playing;remove.onclick=()=>{queue.splice(index,1);renderQueue();message('Action removed from your sequence.')};$('queue').append(row)});
 document.querySelectorAll('[data-add]').forEach(button=>button.disabled=playing);$('play').disabled=playing;
}
function validate(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||data.version!==1||!Array.isArray(data.queue)||data.queue.length>100||!data.robot||typeof data.robot!=='object'||Array.isArray(data.robot))throw Error('Invalid snapshot format.');
 const r=data.robot;if(![r.x,r.z,r.heading].every(v=>typeof v==='number'&&Number.isFinite(v))||Math.abs(r.x)>5||Math.abs(r.z)>5||Math.abs(r.heading)>360)throw Error('Robot pose is out of range.');
 const clean=data.queue.map((s,i)=>{if(!s||typeof s!=='object'||!['move','turn','jump'].includes(s.type))throw Error(`Invalid step ${i+1}.`);const key=s.type==='turn'?'degrees':'distance',v=s[key];if(typeof v!=='number'||!Number.isFinite(v)||v<(s.type==='turn'?-360:0)||v>limits[s.type])throw Error(`Invalid value at step ${i+1}.`);return {type:s.type,[key]:v}});
 return {queue:clean,robot:{x:r.x,z:r.z,heading:r.heading}};
}
function applySnapshot(data){const valid=validate(data);runId++;playing=false;activeIndex=-1;queue=valid.queue;pose=valid.robot;updatePose();renderQueue();$('robot-status').innerHTML='<span class="status-dot"></span> READY';message('Snapshot loaded. Ready to roll.')}
function snapshot(){return {version:1,queue:structuredClone(queue),robot:{x:pose.x,z:pose.z,heading:((pose.heading%360)+360)%360}}}
document.querySelectorAll('[data-add]').forEach(button=>button.onclick=()=>{if(queue.length>=100){message('A sequence can contain up to 100 steps.',true);return}const type=button.dataset.add;queue.push(type==='turn'?{type,degrees:90}:{type,distance:1});renderQueue();message(`${type[0].toUpperCase()+type.slice(1)} added to your sequence.`)});
$('reset').onclick=()=>{runId++;playing=false;activeIndex=-1;pose={x:0,z:0,heading:0};updatePose();renderQueue();$('robot-status').innerHTML='<span class="status-dot"></span> READY';message('Robot reset to its starting position.')};
$('play').onclick=async()=>{if(!queue.length){message('Add an action before playing.',true);return}playing=true;const id=++runId;$('robot-status').innerHTML='<span class="status-dot"></span> MOVING';
 for(let index=0;index<queue.length;index++){if(id!==runId)return;activeIndex=index;renderQueue();const step=queue[index],start={...pose};let end={...start};if(step.type==='turn')end.heading+=step.degrees;else{const angle=start.heading*Math.PI/180;end.x+=Math.sin(angle)*step.distance;end.z-=Math.cos(angle)*step.distance;if(Math.abs(end.x)>5+1e-8||Math.abs(end.z)>5+1e-8){playing=false;activeIndex=-1;renderQueue();$('robot-status').textContent='STOPPED';message(`Step ${index+1} would exit the arena. Stopped at the last valid pose.`,true);return}}
 message(`Playing step ${index+1} of ${queue.length}…`);const duration=step.type==='turn'?600:Math.max(500,step.distance*350);await new Promise(resolve=>{let startTime;function animate(time){if(id!==runId){resolve();return}if(!startTime)startTime=time;const t=Math.min((time-startTime)/duration,1),smooth=t*t*(3-2*t);pose={x:start.x+(end.x-start.x)*smooth,z:start.z+(end.z-start.z)*smooth,heading:start.heading+(end.heading-start.heading)*smooth,y:step.type==='jump'?Math.sin(Math.PI*t)*1.2:0};updatePose();if(t<1)requestAnimationFrame(animate);else{pose=end;updatePose();resolve()}}requestAnimationFrame(animate)});
 }
 if(id!==runId)return;playing=false;activeIndex=-1;renderQueue();$('robot-status').innerHTML='<span class="status-dot"></span> READY';message('Sequence complete. Nice moves!');
};
$('sample').onclick=async()=>{try{const response=await fetch('./fixtures/iq-sample.json');if(!response.ok)throw Error('Could not load sample.');applySnapshot(await response.json())}catch(error){message(`Could not load sample: ${error.message}`,true)}};
$('save').onclick=()=>{try{const json=JSON.stringify(snapshot(),null,2);localStorage.setItem('robot-queue-studio',json);const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='robot-queue.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Saved to this browser and downloaded as JSON.')}catch(error){message(`Could not save: ${error.message}`,true)}};
$('load').onclick=()=>$('file').click();$('file').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{applySnapshot(JSON.parse(await file.text()))}catch(error){message(`Could not load JSON: ${error.message}`,true)}event.target.value=''};
updatePose();renderQueue();
