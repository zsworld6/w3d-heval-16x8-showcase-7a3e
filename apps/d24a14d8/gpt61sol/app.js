import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const $ = id => document.getElementById(id);
const host = $('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#edf2eb');
scene.fog = new THREE.Fog('#edf2eb', 11, 23);
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor('#edf2eb');
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
host.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 5;
controls.maxDistance = 18;
controls.enablePan = false;
function resetCamera() { camera.position.set(6.8, 4.6, 8.3); controls.target.set(0, -.05, 0); controls.update(); }
resetCamera();
scene.add(new THREE.HemisphereLight(0xffffff, 0x486144, 2.4));
const key = new THREE.DirectionalLight(0xfffaf0, 3.5); key.position.set(-3, 6, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0xbde3b8, 2.5); rim.position.set(4, 3, -4); scene.add(rim);
const material = new THREE.MeshStandardMaterial({ color: 0x438455, roughness: .26, metalness: .20, side: THREE.DoubleSide });
const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); scene.add(mesh);
const grid = new THREE.GridHelper(16, 40, 0xb9c9b3, 0xd7e0d1); grid.position.y = -2.35; grid.material.transparent = true; grid.material.opacity = .52; scene.add(grid);
const box = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(-2.2,-2.2,-2.2),new THREE.Vector3(2.2,2.2,2.2)), 0xb4c5ac); box.material.transparent=true;box.material.opacity=.32;scene.add(box);

const N = 40, SIZE = 4.4, HALF = SIZE / 2, STRIDE = N + 1;
const field = new Float32Array(STRIDE ** 3);
const corners = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
let time = 0, iso = 1, speed = 1, playing = false;
function centers(t) {
  const a = t * Math.PI * 2 / 20;
  return [[-.78 + .23*Math.sin(a), .28 + .36*Math.cos(a), .13], [.63 + .28*Math.cos(a), .55*Math.sin(a+.6), .25], [-.10 + .5*Math.sin(a+.7), 1.00+.16*Math.cos(a*2), -.25], [-.30+.24*Math.cos(a), -.91+.15*Math.sin(a*2), .25], [.35*Math.cos(a+1), -.15, -.86+.2*Math.sin(a)]];
}
function rebuild() {
  const sources = centers(time);
  for(let z=0;z<=N;z++) for(let y=0;y<=N;y++) for(let x=0;x<=N;x++) {
    const px=x*SIZE/N-HALF, py=y*SIZE/N-HALF, pz=z*SIZE/N-HALF;
    let value=0;
    for (const [cx,cy,cz] of sources) value += .51 / ((px-cx)**2+(py-cy)**2+(pz-cz)**2+.085);
    field[x+STRIDE*(y+STRIDE*z)] = value;
  }
  const positions=[], values=new Float32Array(8), vertices=Array.from({length:12},()=>new THREE.Vector3());
  for(let z=0;z<N;z++) for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
    let cube=0;
    for(let c=0;c<8;c++) {const [dx,dy,dz]=corners[c]; const v=field[x+dx+STRIDE*(y+dy+STRIDE*(z+dz))]; values[c]=v; if(v<iso)cube|=1<<c;}
    const mask=edgeTable[cube]; if(!mask)continue;
    for(let e=0;e<12;e++) if(mask & (1<<e)) {
      const [a,b]=edges[e], ca=corners[a], cb=corners[b];
      const u=(iso-values[a])/(values[b]-values[a]);
      vertices[e].set((x+ca[0]+u*(cb[0]-ca[0]))*SIZE/N-HALF,(y+ca[1]+u*(cb[1]-ca[1]))*SIZE/N-HALF,(z+ca[2]+u*(cb[2]-ca[2]))*SIZE/N-HALF);
    }
    for(let i=cube*16;triTable[i]!==-1;i+=3) for(let j=2;j>=0;j--) {const v=vertices[triTable[i+j]];positions.push(v.x,v.y,v.z);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  // Analytic field gradients keep the unindexed triangle surface smoothly shaded.
  const normals=[];
  for(let i=0;i<positions.length;i+=3) {let nx=0,ny=0,nz=0;for(const [cx,cy,cz] of sources){const dx=positions[i]-cx,dy=positions[i+1]-cy,dz=positions[i+2]-cz;const w=1.02/(dx*dx+dy*dy+dz*dz+.085)**2;nx+=dx*w;ny+=dy*w;nz+=dz*w;}const len=Math.hypot(nx,ny,nz)||1;normals.push(nx/len,ny/len,nz/len);}
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  const old = mesh.geometry; mesh.geometry = geometry; old.dispose();
  $('triangle-count').textContent=(positions.length/9).toLocaleString('en-US');
  $('time-value').textContent=time.toFixed(2);$('simulation-time').textContent=time.toFixed(2);$('timeline').value=time;
  $('iso-label').textContent=iso.toFixed(2);
}
function setPlaying(value){playing=value;$('play-label').textContent=value?'Pause simulation':'Play simulation';$('play-icon').textContent=value?'Ⅱ':'▶';$('state-label').textContent=value?'RUNNING':'PAUSED';$('play').setAttribute('aria-pressed',String(value));}
function setSpeed(value){speed=value;document.querySelectorAll('[data-speed]').forEach(button=>{const active=Number(button.dataset.speed)===speed;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});$('speed-value').textContent=speed.toFixed(2).replace(/0$/,'')+'×';}
$('play').addEventListener('click',()=>setPlaying(!playing));
$('step').addEventListener('click',()=>{setPlaying(false);time=(time+1/30*speed)%20;rebuild();});
document.querySelectorAll('[data-speed]').forEach(button=>button.addEventListener('click',()=>setSpeed(Number(button.dataset.speed))));
$('timeline').addEventListener('input',event=>{time=Number(event.target.value)%20;rebuild();});
$('isolevel').addEventListener('input',event=>{const input=event.target;const value=input.valueAsNumber;if(!Number.isFinite(value)||value<.3||value>3){input.setAttribute('aria-invalid','true');$('iso-error').textContent='Enter a density from 0.30 to 3.00.';return;}input.removeAttribute('aria-invalid');$('iso-error').textContent='';iso=value;rebuild();});
$('reset').addEventListener('click',()=>{time=0;iso=1;setPlaying(false);setSpeed(1);$('isolevel').value='1.00';$('isolevel').removeAttribute('aria-invalid');$('iso-error').textContent='';resetCamera();rebuild();});
new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}).observe(host);
rebuild();
let last=performance.now(),accumulator=0;
renderer.setAnimationLoop(now=>{const delta=Math.min((now-last)/1000,.1);last=now;if(playing){accumulator+=delta;if(accumulator>=1/30){time=(time+accumulator*speed)%20;accumulator=0;rebuild();}}else accumulator=0;controls.update();renderer.render(scene,camera);});
