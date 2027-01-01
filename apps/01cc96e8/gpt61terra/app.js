import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({canvas:$('canvas'), antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa6b8ad);
scene.fog = new THREE.Fog(0xa6b8ad, 6500, 13000);
const camera = new THREE.PerspectiveCamera(42, 1, 1, 30000);
camera.position.set(4400, 3800, 5200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2 - 0.02; controls.minDistance = 150; controls.maxDistance = 16000;
scene.add(new THREE.HemisphereLight(0xe9f3ea, 0x53624f, 2));
const sun = new THREE.DirectionalLight(0xfff5dc, 2.3); sun.position.set(-2500, 4500, 2500); scene.add(sun);
let config = {size:5,resolution:256,seed:123456,geologicalComplexity:1,domainWarping:0.5,reliefAmplitude:2,featureScale:1.5,terrainType:'continental',advancedMode:true};
let heights, terrain, grid, mode = 'orbit', brushMode = 'raise', drawing = false, flatHeight = null;
const material = new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, side:THREE.DoubleSide});
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
const colors = [new THREE.Color('#485d45'),new THREE.Color('#758669'),new THREE.Color('#9c9b80'),new THREE.Color('#d6d4c2'),new THREE.Color('#eef0e7')];
function shade() {
  const pos = terrain.geometry.attributes.position, color = terrain.geometry.attributes.color;
  let min = Infinity, max = -Infinity;
  for (const height of heights) { min = Math.min(min,height); max = Math.max(max,height); }
  const range = Math.max(max-min,1);
  for(let index=0;index<heights.length;index++) {
    pos.setZ(index, heights[index]);
    const value = Math.max(0, Math.min(3.999, (heights[index]-min)/range*4));
    const c = colors[Math.floor(value)].clone().lerp(colors[Math.floor(value)+1], value%1);
    color.setXYZ(index,c.r,c.g,c.b);
  }
  pos.needsUpdate = true; color.needsUpdate = true; terrain.geometry.computeVertexNormals(); terrain.geometry.computeBoundingSphere();
}
function installTerrain(nextConfig, nextHeights, visible) {
  const geometry = new THREE.PlaneGeometry(nextConfig.size*1000,nextConfig.size*1000,nextConfig.resolution-1,nextConfig.resolution-1);
  geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(nextHeights.length*3),3));
  const mesh = new THREE.Mesh(geometry,material); mesh.rotation.x=-Math.PI/2;
  const nextGrid = new THREE.GridHelper(nextConfig.size*1000,20,0xc0d4b8,0x829c84); nextGrid.position.y=2; nextGrid.visible=visible;
  if(terrain){scene.remove(terrain);terrain.geometry.dispose();} if(grid){scene.remove(grid);grid.geometry.dispose();grid.material.dispose();}
  config = {...nextConfig}; heights = nextHeights; terrain=mesh; grid=nextGrid; scene.add(terrain,grid); shade();
  $('terrainInfo').textContent = `${config.size} km × ${config.size} km`;
}
function hash(x,y,seed){let n=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,69069);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise(x,y,seed){const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);const a=hash(ix,iy,seed)*(1-sx)+hash(ix+1,iy,seed)*sx,b=hash(ix,iy+1,seed)*(1-sx)+hash(ix+1,iy+1,seed)*sx;return a*(1-sy)+b*sy;}
function generate(){
 const n=config.resolution, data=new Float32Array(n*n);
 for(let row=0;row<n;row++) for(let col=0;col<n;col++){
  const x=col/(n-1),y=row/(n-1), warp=config.domainWarping;
  const wx=x+(noise(x*2+12,y*2,config.seed)-.5)*warp*.3, wy=y+(noise(x*2,y*2+18,config.seed)-.5)*warp*.3;
  let value=0, amp=1, total=0; for(let octave=0;octave<5;octave++){let f=Math.pow(2,octave)*config.featureScale*1.35;value+=noise(wx*f,wy*f,config.seed+octave*19)*amp;total+=amp;amp*=.35+config.geologicalComplexity*.1;}
  const edge=Math.min(1, Math.min(x,1-x,y,1-y)*5+.2); data[row*n+col]=Math.max(0,(value/total-.30))*config.reliefAmplitude*1150*edge;
 }
 installTerrain(config,data,grid ? grid.visible : true);
}
function syncUI(){for(const [id,key,suffix] of [['terrainSize','size',' km'],['geologicalComplexity','geologicalComplexity',''],['domainWarping','domainWarping',''],['reliefAmplitude','reliefAmplitude','×'],['featureScale','featureScale','×']]){$(id).value=config[key];$(id+'Value').textContent=config[key]+suffix;} $('seed').value=config.seed;$('gridToggle').checked=grid.visible;}
let regeneration;
for(const [id,key] of [['terrainSize','size'],['geologicalComplexity','geologicalComplexity'],['domainWarping','domainWarping'],['reliefAmplitude','reliefAmplitude'],['featureScale','featureScale'],['seed','seed']]) $(id).addEventListener('input',()=>{const value=Number($(id).value);if(!Number.isFinite(value)||$(id).value==='')return;config[key]=value;syncUI();clearTimeout(regeneration);regeneration=setTimeout(generate,150);});
$('randomizeSeed').onclick=()=>{config.seed=Math.floor(Math.random()*1000000);syncUI();clearTimeout(regeneration);generate();};
$('gridToggle').onchange=()=>{grid.visible=$('gridToggle').checked;};
for(const id of ['brushSize','brushStrength','erosionIterations','rainStrength','erosionStrength','thermalRate']){const update=()=>$(id+'Value').textContent=$(id).value+(id==='brushSize'?' m':'');$(id).addEventListener('input',update);update();}
for(const button of document.querySelectorAll('.brush-mode')) button.onclick=()=>{document.querySelectorAll('.brush-mode').forEach(item=>item.classList.remove('active'));button.classList.add('active');brushMode=button.dataset.mode;};
function setMode(next){mode=next;controls.enabled=mode==='orbit';$('modeToggle').textContent=mode==='orbit'?'◉   Orbit mode':'✎   Brush mode';renderer.domElement.style.cursor=mode==='brush'?'crosshair':'grab';}
$('modeToggle').onclick=()=>setMode(mode==='orbit'?'brush':'orbit');
document.addEventListener('keydown',event=>{if(event.key==='Tab' && !['INPUT','BUTTON'].includes(document.activeElement.tagName)){event.preventDefault();setMode(mode==='orbit'?'brush':'orbit');}});
function sculpt(event){
 if(mode!=='brush'||!drawing)return;const rect=renderer.domElement.getBoundingClientRect();pointer.set((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height)*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(terrain)[0];if(!hit)return;
 const local=terrain.worldToLocal(hit.point.clone()), n=config.resolution, size=config.size*1000, radius=Number($('brushSize').value), strength=Number($('brushStrength').value)*8;
 if(flatHeight===null)flatHeight=local.z;
 const cx=(local.x/size+.5)*(n-1), cy=(.5-local.y/size)*(n-1), r=radius/size*(n-1);const before=brushMode==='smooth'?heights.slice():heights;
 for(let y=Math.max(0,Math.floor(cy-r));y<=Math.min(n-1,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<=Math.min(n-1,Math.ceil(cx+r));x++){const distance=Math.hypot(x-cx,y-cy);if(distance>r)continue;const i=y*n+x, weight=(1-distance/r)*Math.min(1,strength/8);if(brushMode==='raise')heights[i]+=strength*weight;else if(brushMode==='lower')heights[i]-=strength*weight;else if(brushMode==='flatten')heights[i]+=(flatHeight-heights[i])*weight*.2;else {let sum=0,count=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let xx=x+dx,yy=y+dy;if(xx>=0&&xx<n&&yy>=0&&yy<n){sum+=before[yy*n+xx];count++;}}heights[i]+=(sum/count-heights[i])*weight*.4;}}
 shade();
}
renderer.domElement.addEventListener('pointerdown',event=>{if(mode==='brush'&&event.button===0){drawing=true;flatHeight=null;renderer.domElement.setPointerCapture(event.pointerId);sculpt(event);}});renderer.domElement.addEventListener('pointermove',sculpt);renderer.domElement.addEventListener('pointerup',()=>{drawing=false;flatHeight=null;});
$('alaskanPreset').onclick=()=>{$('brushSize').value=500;$('brushSize').dispatchEvent(new Event('input'));setMode('brush');};$('desertMountainPreset').onclick=()=>{$('brushSize').value=350;$('brushSize').dispatchEvent(new Event('input'));setMode('brush');};
function erode(amount,iterations){const n=config.resolution;for(let pass=0;pass<iterations;pass++){const previous=heights.slice();for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){const i=y*n+x;const avg=(previous[i-1]+previous[i+1]+previous[i-n]+previous[i+n])/4;heights[i]+=(avg-previous[i])*amount;}}shade();}
$('applyCustomErosion').onclick=()=>erode(Math.min(.45,Number($('erosionStrength').value)*.2+Number($('thermalRate').value)*.2+Number($('rainStrength').value)),Math.max(1,Math.round(Number($('erosionIterations').value)/10)));
$('gentleErosion').onclick=()=>erode(.15,8);$('createRiver').onclick=()=>{const n=config.resolution;for(let y=0;y<n;y++)for(let x=0;x<n;x++){const d=Math.abs(x-(n*.5+Math.sin(y/n*7)*n*.12));if(d<n*.04)heights[y*n+x]-=30*(1-d/(n*.04));}shade();};
function download(blob,name){const url=URL.createObjectURL(blob), link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('exportProject').onclick=()=>download(new Blob([JSON.stringify({version:'1.0.0',config:{...config},heightData:Array.from(heights),gridVisible:grid.visible})],{type:'application/json'}),'terrain-project.json');
$('exportHeightmap').onclick=()=>{const canvas=document.createElement('canvas'),n=config.resolution;canvas.width=canvas.height=n;const ctx=canvas.getContext('2d'),image=ctx.createImageData(n,n);let min=Infinity,max=-Infinity;for(const h of heights){min=Math.min(min,h);max=Math.max(max,h);}for(let i=0;i<heights.length;i++){const value=Math.round((heights[i]-min)/(max-min||1)*255);image.data.set([value,value,value,255],i*4);}ctx.putImageData(image,0,0);canvas.toBlob(blob=>download(blob,'heightmap.png'));};
function validate(project){
 if(!project || typeof project!=='object' || Array.isArray(project))throw Error('Project must be a JSON object.');
 if(project.version!=='1.0.0')throw Error('Unsupported project version.');
 const c=project.config;if(!c || typeof c!=='object' || Array.isArray(c))throw Error('Missing or invalid configuration.');
 const ranges={size:[1,20],resolution:[2,512],seed:[-2147483648,2147483647],geologicalComplexity:[0,2],domainWarping:[0,1],reliefAmplitude:[.2,4],featureScale:[.1,3]};
 for(const [key,[min,max]] of Object.entries(ranges)){if(typeof c[key]!=='number'||!Number.isFinite(c[key])||c[key]<min||c[key]>max)throw Error(`Invalid configuration field: ${key}.`);}
 if(!Number.isInteger(c.resolution)||!Number.isInteger(c.seed)||!Number.isInteger(c.size))throw Error('Size, resolution, and seed must be integers.');
 if(!['continental','island_chain','mountain_range','valley_system','plateau','coastal','desert','volcanic','glacier','canyon'].includes(c.terrainType))throw Error('Invalid terrain type.');
 if(typeof c.advancedMode!=='boolean')throw Error('Invalid advanced mode.');
 if(typeof project.gridVisible!=='boolean')throw Error('Grid visibility must be a boolean.');
 if(!Array.isArray(project.heightData)||project.heightData.length!==c.resolution*c.resolution)throw Error('Height array length does not match the resolution.');
 if(project.heightData.some(h=>typeof h!=='number'||!Number.isFinite(h)||!Number.isFinite(Math.fround(h))))throw Error('Height array contains invalid or non-finite values.');
 return {config:{...c},heights:new Float64Array(project.heightData),visible:project.gridVisible};
}
$('importProject').onclick=()=>$('projectFile').click();
$('projectFile').onchange=async event=>{const file=event.target.files[0];if(!file)return;try{const text=await file.text();if(!text.trim())throw Error('The project file is empty.');let project;try{project=JSON.parse(text);}catch{throw Error('The project file is not valid JSON.');}const validated=validate(project);clearTimeout(regeneration);installTerrain(validated.config,validated.heights,validated.visible);syncUI();$('message').textContent='';}catch(error){$('message').textContent=`Import failed: ${error.message}`;}finally{event.target.value='';}};
function resize(){const width=viewport.clientWidth,height=viewport.clientHeight;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height,false);}window.addEventListener('resize',resize);generate();syncUI();resize();renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
