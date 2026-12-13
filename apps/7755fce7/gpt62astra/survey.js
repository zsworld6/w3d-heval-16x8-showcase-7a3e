import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-16, 16, 10, -10, .1, 200);
camera.position.set(17, 20, 31);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0, 0);
viewport.prepend(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3.3, 0);
controls.maxPolarAngle = Math.PI * .48;
controls.minZoom = .55;
controls.maxZoom = 4;
controls.update();

const seed = 4172;
noise.seed(seed);
let controlledTime = 0;
let paused = false;
let lastFrame = performance.now();
function sampleHeight(x, y) {
  let amplitude = 2, frequency = .05, sum = 0;
  for (let octave = 0; octave < 5; octave++) {
    sum += Math.abs(amplitude * noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, controlledTime * .2));
    amplitude *= .5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(sum * 4) + 1.5, .2);
}

const geometry = new THREE.PlaneGeometry(20, 20, 100, 100);
const positions = geometry.attributes.position;
const material = new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide });
material.onBeforeCompile = shader => {
  shader.vertexShader = 'varying float elevation;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nelevation=position.z;');
  shader.fragmentShader = 'varying float elevation;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float altitude = smoothstep(3.04,4.21,elevation);
    diffuseColor.rgb *= mix(vec3(.64,.64,.78),vec3(1.7,1.06,1.85),altitude);
    float level = elevation*8.;
    float line = abs(fract(level+.5)-.5)/max(fwidth(level),.0001);
    diffuseColor.rgb *= mix(.60,1.,smoothstep(.18,1.06,line));`);
};
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.rotation.x = -Math.PI / 2;
scene.add(terrainMesh);
const pointLight = new THREE.PointLight(0xdddddd, .5);
pointLight.position.set(70,70,0);
scene.add(pointLight, new THREE.HemisphereLight(0x8899cc,0x334455));
const sun = new THREE.DirectionalLight(0xfff4cd, 2.65);
sun.position.set(-15,24,7);
scene.add(sun);

const border = [];
for (let step=0;step<100;step++) border.push(step);
for (let step=0;step<100;step++) border.push(step*101+100);
for (let step=0;step<100;step++) border.push(10200-step);
for (let step=0;step<100;step++) border.push((100-step)*101);
const sideGeometry = new THREE.BufferGeometry();
const sidePositions = new THREE.BufferAttribute(new Float32Array(border.length*6),3);
const indices = [];
for (const [index, vertex] of border.entries()) {
  const top=index*2, next=(top+2)%(border.length*2);
  sidePositions.setXYZ(top,positions.getX(vertex),positions.getY(vertex),4);
  sidePositions.setXYZ(top+1,positions.getX(vertex),positions.getY(vertex),2.1);
  indices.push(top,next,top+1,next,next+1,top+1);
}
sideGeometry.setAttribute('position',sidePositions);
sideGeometry.setIndex(indices);
const soil = new THREE.ShaderMaterial({side: THREE.DoubleSide,vertexShader:`varying vec3 local;void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 local;void main(){float z=local.z+.04*sin(local.x*2.+local.y)+.07*cos(local.y*.8);vec3 c=mix(vec3(.23,.19,.105),vec3(.45,.37,.20),smoothstep(2.1,3.9,z));c+=.035*sin(z*26.);c+=.045*step(2.42,z)-.03*step(2.53,z);c*=abs(local.x)>9.999?.84:1.;gl_FragColor=vec4(c,1.);}`});
terrainMesh.add(new THREE.Mesh(sideGeometry,soil));
const shadowCanvas=document.createElement('canvas');
shadowCanvas.width=shadowCanvas.height=256;
const context=shadowCanvas.getContext('2d');
context.filter='blur(8px)';context.fillStyle='rgba(48,58,34,.28)';context.fillRect(22,22,212,212);
const shadow=new THREE.Mesh(new THREE.PlaneGeometry(24,24),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));
shadow.position.set(.3,.3,2.04);terrainMesh.add(shadow);

const initial=[[-5,2],[3.8,5],[3,-5]];
const markerGroup=new THREE.Group();
terrainMesh.add(markerGroup);
const markerOffset=.05, minSeparation=1.5;
let selectedId='survey-1';
const posts=initial.map(([x,y],index)=>{
  const id=`survey-${index+1}`, marker=new THREE.Group();
  marker.name=id; markerGroup.add(marker);
  function part(shape,color,height){
    const mesh=new THREE.Mesh(shape,new THREE.MeshStandardMaterial({color,roughness:.85}));
    mesh.position.z=height;mesh.userData.postId=id;marker.add(mesh);return mesh;
  }
  const stake=part(new THREE.CylinderGeometry(.065,.085,1.25,10),0x3c4637,.5);stake.rotation.x=Math.PI/2;
  part(new THREE.SphereGeometry(.22,16,12),0xed963d,1.15);
  const ring=part(new THREE.TorusGeometry(.44,.065,8,40),0xffdc7a,.13);
  const button=document.createElement('button');button.className='post';button.innerHTML=`<i></i>${id}<span></span>`;
  byId('posts').append(button);button.onclick=()=>select(id);
  const label=document.createElement('button');label.className='map-label';label.style.minHeight='0';label.textContent=id;label.onclick=()=>select(id);viewport.append(label);
  return {id,x,y,marker,ring,button,label};
});
function placeMarkers(){
  for(const post of posts) post.marker.position.set(post.x,post.y,sampleHeight(post.x,post.y)+markerOffset);
}
function updateSurface(){
  for(let index=0;index<positions.count;index++)positions.setZ(index,sampleHeight(positions.getX(index),positions.getY(index)));
  positions.needsUpdate=true;geometry.computeVertexNormals();
  for(const [index,vertex] of border.entries())sidePositions.setZ(index*2,positions.getZ(vertex));
  sidePositions.needsUpdate=true;placeMarkers();
}
function select(id){
  selectedId=id;byId('move-error').textContent='';
  for(const post of posts){
    const active=post.id===id;
    post.ring.visible=active;post.label.classList.toggle('active',active);
    post.button.setAttribute('aria-pressed',active);
    post.button.lastChild.textContent=`${post.x.toFixed(1)}, ${post.y.toFixed(1)}`;
    if(active){byId('local-x').value=post.x;byId('local-y').value=post.y;}
  }
}
const projected=new THREE.Vector3();
function draw(){
  controls.update();renderer.render(scene,camera);
  const width=viewport.clientWidth,height=viewport.clientHeight;
  for(const post of posts){
    post.marker.localToWorld(projected.set(0,0,1.45)).project(camera);
    post.label.style.transform=`translate(${(projected.x+1)*width*.5}px,${(1-projected.y)*height*.5}px) translate(-50%,-100%)`;
  }
  byId('elapsed').value=controlledTime.toFixed(2)+' s';
}
function resize(){
  const width=viewport.clientWidth,height=viewport.clientHeight,aspect=width/height;
  const span=Math.max(16.8,31.5/aspect);
  camera.left=-span*aspect/2;camera.right=-camera.left;camera.top=span/2;camera.bottom=-span/2;
  camera.updateProjectionMatrix();renderer.setSize(width,height,false);draw();
}
byId('position').onsubmit=event=>{
  event.preventDefault();const x=byId('local-x').valueAsNumber,y=byId('local-y').valueAsNumber;
  let error='';
  if(!Number.isFinite(x)||!Number.isFinite(y))error='Enter a number for both coordinates.';
  else if(Math.abs(x)>10||Math.abs(y)>10)error='Coordinates must be between −10 and 10.';
  else if(posts.some(post=>post.id!==selectedId&&Math.hypot(post.x-x,post.y-y)<minSeparation))error='Keep posts at least 1.5 units apart.';
  if(error){byId('move-error').textContent=error;return;}
  Object.assign(posts.find(post=>post.id===selectedId),{x,y});placeMarkers();select(selectedId);draw();
};
function syncClock(){
  byId('pause').textContent=paused?'▶  Resume':'Ⅱ  Pause';byId('pause').setAttribute('aria-label',paused?'Resume':'Pause');
  byId('status').innerHTML=`<i></i> ${paused?'PAUSED':'LIVE'}`;
}
byId('pause').onclick=()=>{paused=!paused;lastFrame=performance.now();syncClock();};
byId('timeline').onsubmit=event=>{
  event.preventDefault();const value=byId('time').valueAsNumber;
  if(!Number.isFinite(value)||value<0){byId('time-error').textContent='Enter a non-negative time in seconds.';return;}
  controlledTime=value;lastFrame=performance.now();byId('time-error').textContent='';updateSurface();draw();
};
function reset(){
  initial.forEach(([x,y],index)=>Object.assign(posts[index],{x,y}));
  paused=false;controlledTime=0;lastFrame=performance.now();byId('time').value=0;byId('time-error').textContent='';
  select('survey-1');syncClock();updateSurface();draw();
}
byId('reset').onclick=reset;
const raycaster=new THREE.Raycaster();let down;
renderer.domElement.addEventListener('pointerdown',event=>{down=[event.clientX,event.clientY];});
renderer.domElement.addEventListener('pointerup',event=>{
  if(!down||Math.hypot(event.clientX-down[0],event.clientY-down[1])>5)return;
  const rect=renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera({x:(event.clientX-rect.left)/rect.width*2-1,y:1-(event.clientY-rect.top)/rect.height*2},camera);
  const hit=raycaster.intersectObjects(markerGroup.children,true).find(hit=>hit.object.visible);
  if(hit)select(hit.object.userData.postId);
});
window.terrainSurvey={scene,terrainMesh,markerGroup,sampleHeight,getState:()=>({controlledTime,paused,selectedId,seed,minSeparation,markerOffset,posts:posts.map(({id,x,y,marker})=>({id,x,y,z:marker.position.z}))})};
reset();resize();new ResizeObserver(resize).observe(viewport);
function frame(now){
  if(!paused){controlledTime+=Math.max(0,now-lastFrame)/1000;updateSurface();}
  lastFrame=now;draw();requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
