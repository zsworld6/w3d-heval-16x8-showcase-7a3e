import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $=s=>document.querySelector(s), viewport=$('#viewport');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false}); renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setSize(viewport.clientWidth,viewport.clientHeight); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12; viewport.prepend(renderer.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color('#eae9e2');
const camera=new THREE.PerspectiveCamera(36,viewport.clientWidth/viewport.clientHeight,.1,100); camera.position.set(8.7,7.3,9.5);
const controls=new OrbitControls(camera,renderer.domElement); controls.target.set(0,1.15,0); controls.enableDamping=true; controls.dampingFactor=.075; controls.maxPolarAngle=Math.PI*.48; controls.minDistance=5.5; controls.maxDistance=18;
scene.add(new THREE.HemisphereLight('#fffdf4','#9a9b91',2.1)); const sun=new THREE.DirectionalLight('#fff3dd',3); sun.position.set(-3,8,4); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-9;sun.shadow.camera.right=9;sun.shadow.camera.top=9;sun.shadow.camera.bottom=-9; scene.add(sun);
const mat=(color,rough=.84)=>new THREE.MeshStandardMaterial({color,roughness:rough});
const floorMat=mat('#d6d3c9'), wallMat=mat('#eeeae0'), sideMat=mat('#e5e0d5'), wood=mat('#987758'), topWood=mat('#b28e69'), white=mat('#d9d5ca'), canvas=mat('#c6b6a0');
function box(parent,name,w,h,d,material,x,y,z){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.name=name;m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
const room=new THREE.Group(); room.name='Gallery shell'; scene.add(room);
box(room,'Ground floor',8,.16,7,floorMat,0,-.08,0);
box(room,'Rear wall',8,3.8,.18,wallMat,0,1.9,-3.5);
box(room,'Left wall',.18,3.8,7,sideMat,-4,1.9,0);
// discreet warm ceiling edge and floor perimeter
const trim=mat('#c9c4b8'); box(room,'Rear skirting',7.9,.12,.08,trim,0,.1,-3.37); box(room,'Left skirting',.08,.12,6.9,trim,-3.87,.1,0);
const display=new THREE.Group(); display.name='Plinth + panel'; scene.add(display);
box(display,'Display plinth',1.45,.62,1.05,white,0,.31,0);
box(display,'Plinth cap',1.52,.055,1.12,mat('#e5e1d7'),0,.65,0);
box(display,'Artwork panel',.94,1.38,.10,canvas,0,1.37,-.31);
box(display,'Panel edge',.045,1.38,.025,topWood,-.49,1.37,-.365);
// subtle image-like relief on artwork, all geometry authored locally
const art=mat('#9a8974'); box(display,'Artwork field',.58,.72,.012,art,.09,1.38,-.252);
const frame=mat('#e5dfd3'); box(display,'Artwork inner light',.36,.18,.014,frame,.1,1.43,-.239);
const bench=new THREE.Group(); bench.name='Gallery bench'; scene.add(bench);
box(bench,'Bench seat',1.75,.16,.48,topWood,0,.53,0);
box(bench,'Bench apron',1.5,.20,.34,wood,0,.35,0);
for(const x of [-.64,.64]){box(bench,'Bench leg',.12,.35,.36,wood,x,.175,0)}
// Room coordinate marks and restrained architectural detail
const grid=new THREE.GridHelper(8,16,'#c7c5bb','#dedcd3'); grid.position.y=.006; grid.material.transparent=true;grid.material.opacity=.32;scene.add(grid);

const specs={display:{label:'Plinth + panel',group:display,base:{x:0,z:-.25,rotation:0,visible:true},half:[.78,.6]},bench:{label:'Gallery bench',group:bench,base:{x:0,z:1.75,rotation:0,visible:true},half:[1,.34]}};
const select=$('#elementSelect'); for(const [id,s] of Object.entries(specs)){const o=document.createElement('option');o.value=id;o.textContent=s.label;select.append(o)}
let state={};for(const [id,s]of Object.entries(specs))state[id]={...s.base};let selected='display'; let revisions=[];
function applyState(next){state=structuredClone(next);for(const[id,s]of Object.entries(specs)){const v=state[id];s.group.position.x=v.x;s.group.position.z=v.z;s.group.rotation.y=THREE.MathUtils.degToRad(v.rotation);s.group.visible=v.visible}syncFields();}
function syncFields(){const v=state[selected];$('#posX').value=v.x.toFixed(2);$('#posZ').value=v.z.toFixed(2);$('#rotation').value=((v.rotation%360+360)%360).toString();$('#visibility').checked=v.visible;select.value=selected}
function within(id,v){const [hx,hz]=specs[id].half, a=THREE.MathUtils.degToRad(v.rotation);const ex=Math.abs(hx*Math.cos(a))+Math.abs(hz*Math.sin(a)),ez=Math.abs(hz*Math.cos(a))+Math.abs(hx*Math.sin(a));return Number.isFinite(v.x)&&Number.isFinite(v.z)&&Number.isFinite(v.rotation)&&v.x-ex>=-3.85&&v.x+ex<=3.85&&v.z-ez>=-3.35&&v.z+ez<=3.35}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2300)}
function edit(key,value,input){const n=Number(value);const candidate={...state[selected],[key]:n};input.classList.toggle('invalid',!Number.isFinite(n)||!within(selected,candidate));if(!Number.isFinite(n)||!within(selected,candidate)){input.value=key==='rotation'?((state[selected][key]%360+360)%360):state[selected][key].toFixed(2);input.classList.remove('invalid');toast('Value rejected: the object must stay within the room bounds.');return}state[selected]=candidate;applyState(state)}
for(const[id,key]of [['posX','x'],['posZ','z'],['rotation','rotation']]){const el=$('#'+id);el.addEventListener('change',()=>edit(key,el.value,el));el.addEventListener('input',()=>el.classList.remove('invalid'))}
select.addEventListener('change',()=>{selected=select.value;syncFields()});$('#visibility').addEventListener('change',e=>{state[selected].visible=e.target.checked;applyState(state)});
const initial={pos:[8.7,7.3,9.5],target:[0,1.15,0],fov:36};function setCamera(kind){const overview=kind==='overview';const p=overview?[8.7,7.3,9.5]:[0,2.0,7.1],target=overview?[0,1.15,0]:[0,1.4,-.5];camera.position.set(...p);camera.fov=overview?36:48;camera.updateProjectionMatrix();controls.target.set(...target);controls.update();$('#viewName').textContent=overview?'Overview':'At eye level';document.querySelectorAll('.bookmark').forEach(b=>b.classList.toggle('active',b.dataset.camera===kind))}
document.querySelectorAll('.bookmark').forEach(b=>b.addEventListener('click',()=>setCamera(b.dataset.camera)));$('#resetView').onclick=()=>setCamera('overview');
const defaultState=()=>Object.fromEntries(Object.entries(specs).map(([id,s])=>[id,{...s.base}]));
function renderRevisions(){const list=$('#revisionList');$('#revisionCount').textContent=revisions.length;if(!revisions.length){list.innerHTML='<div class="empty-state"><span class="empty-icon">◷</span><span>No saved revisions yet</span><small>Save a layout to keep a local snapshot.</small></div>';return}list.innerHTML='';revisions.forEach((r,i)=>{const row=document.createElement('div');row.className='revision-item';row.innerHTML=`<span class="revision-number">${String(i+1).padStart(2,'0')}</span><span class="revision-info"><b></b><small>${new Date(r.savedAt).toLocaleString()}</small></span><span class="revision-spacer"></span><button class="load">Load</button><button class="delete">×</button>`;row.querySelector('b').textContent=r.name;row.querySelector('.load').onclick=()=>{applyState(r.layout);toast(`Loaded “${r.name}”`)};row.querySelector('.delete').onclick=()=>{revisions.splice(i,1);persistRevisions();renderRevisions();toast('Revision deleted')};list.append(row)})}
function persistRevisions(){localStorage.setItem('roomstudy.revisions',JSON.stringify(revisions))}try{revisions=JSON.parse(localStorage.getItem('roomstudy.revisions')||'[]');if(!Array.isArray(revisions))revisions=[]}catch{revisions=[]}renderRevisions();
$('#saveRevision').onclick=()=>{let name=prompt('Name this layout revision',`Revision ${revisions.length+1}`);if(name===null)return;name=name.trim();if(!name){toast('Add a name to save this revision.');return}revisions.unshift({name,savedAt:new Date().toISOString(),layout:structuredClone(state)});persistRevisions();renderRevisions();toast('Layout revision saved locally')};
function exportData(){return{format:'roomstudy-layout',version:1,room:{width:8,depth:7},objects:Object.fromEntries(Object.entries(state).map(([id,v])=>[id,{type:specs[id].label,parent:'Gallery shell',...v}]))}}
function exportJSON(){const blob=new Blob([JSON.stringify(exportData(),null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='roomstudy-layout.json';a.click();URL.revokeObjectURL(a.href);toast('Layout exported')}
$('#exportBtn').onclick=exportJSON;$('#exportTop').onclick=exportJSON;
function validateImport(data){if(!data||typeof data!=='object'||Array.isArray(data)||data.format!=='roomstudy-layout'||data.version!==1)throw Error('Unsupported layout file.');if(!data.room||data.room.width!==8||data.room.depth!==7)throw Error('Room dimensions do not match this gallery.');if(!data.objects||typeof data.objects!=='object'||Array.isArray(data.objects))throw Error('Missing object hierarchy.');const keys=Object.keys(data.objects).sort(),expected=Object.keys(specs).sort();if(keys.join('|')!==expected.join('|'))throw Error('The layout has an unexpected object hierarchy.');const next={};for(const id of expected){const o=data.objects[id];if(!o||o.type!==specs[id].label||o.parent!=='Gallery shell'||typeof o.visible!=='boolean'||typeof o.x!=='number'||typeof o.z!=='number'||typeof o.rotation!=='number'||!Number.isFinite(o.rotation))throw Error(`Invalid properties for ${specs[id].label}.`);next[id]={x:o.x,z:o.z,rotation:o.rotation,visible:o.visible};if(!within(id,next[id]))throw Error(`${specs[id].label} extends beyond the room bounds.`)}return next}
$('#importBtn').onclick=()=>$('#fileInput').click();$('#fileInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{const parsed=JSON.parse(await file.text());const next=validateImport(parsed);applyState(next);toast('Layout imported successfully')}catch(err){toast(err.message||'Could not read layout file.')}};
$('#resetLayout').onclick=()=>{if(!confirm('Reset the room objects to their original positions?'))return;applyState(defaultState());toast('Room layout reset')};
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera)}animate();
function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}new ResizeObserver(resize).observe(viewport);
