import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const canvas = document.querySelector('#room');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, .05, 100);
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI * .496;
controls.maxDistance = 48;
controls.minDistance = 1;
const sun = new THREE.DirectionalLight(0xfff8ec, 2.1);
sun.position.set(5, 10, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:1,far:30});
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = .018;
sun.shadow.bias = -.00012;
sun.shadow.radius = 4;
scene.add(sun,new THREE.HemisphereLight(0xf5f8ff,0xded8d2,2.13));

function group(parent, x=0, y=0, z=0, angle=0){
  const node = new THREE.Group();
  node.position.set(x,y,z);
  node.rotation.y = angle;
  parent.add(node);
  return node;
}
function box(parent, width,height,depth, x,y,z, color, radius=0){
  const geometry = radius ? new RoundedBoxGeometry(width,height,depth,2,radius) : new THREE.BoxGeometry(width,height,depth);
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color}));
  mesh.position.set(x,y,z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function texture(width,height,paint){
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  paint(sheet.getContext('2d'),width,height);
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
function print(parent,width,height,x,y,z,map){
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  panel.position.set(x,y,z);
  parent.add(panel);
  return panel;
}
function shade(parent,width,depth,x,y,z,blur,opacity){
  const map = texture(512,512,(ctx)=>{
    ctx.filter = `blur(${blur}px)`;
    ctx.fillRect(blur*2,blur*2,512-blur*4,512-blur*4);
  });
  const shadow = print(parent,width,depth,x,y,z,map);
  shadow.material.opacity = opacity;
  shadow.rotation.x = -Math.PI/2;
}
shade(scene,13.3,11.3,0,-.31,.1,30,.24);
shade(scene,11.2,9.3,0,-.305,0,12,.23);
box(scene,10.18,.25,8.18,-.09,-.145,-.09,0xb7b9bf);
box(scene,10.18,.075,8.18,-.09,-.0375,-.09,0xdad7d2);
const tiles = texture(2000,1600,(ctx,width,height)=>{
  ctx.fillStyle = '#d9d6d1';
  ctx.fillRect(0,0,width,height);
  for(let row=0; row<8; row++)for(let col=0; col<10; col++){
    ctx.fillStyle = `rgba(255,255,255,${Math.random()*.12})`;
    ctx.fillRect(col*200,row*200,200,200);
    ctx.strokeStyle='#c1bfbb';
    ctx.strokeRect(col*200,row*200,200,200);
  }
  for(let dot=0; dot<240000; dot++){
    ctx.fillStyle='rgba(65,57,51,.046)';
    ctx.fillRect(Math.random()*width,Math.random()*height,2,2);
  }
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(10,8),new THREE.MeshStandardMaterial({map:tiles}));
ground.rotation.x=-Math.PI/2;
ground.position.y=.002;
ground.receiveShadow=true;
scene.add(ground);
const left = group(scene,-5,0,0,Math.PI/2);
const back = group(scene,0,0,-4);
for(const [wall,width] of [[left,8],[back,10.18]]){
  const center=wall===left?0:-.09;
  box(wall,width,4.2,.18,center,2.1,-.09,0xfaf9f5);
  box(wall,width,.09,.024,center,.05,.012,0xcac9c6);
  shade(wall,width*1.14,1.3,center,.006,-.39,46,.24);
  shade(wall,width*1.08,.44,center,.009,-.145,34,.24);
  print(wall,1,4.2,wall===left?4:-5,2.1,.003,texture(256,64,ctx=>{
    const fade=ctx.createLinearGradient(0,0,256,0);
    fade.addColorStop(0,'transparent');fade.addColorStop(.5,'#36343540');fade.addColorStop(1,'transparent');
    ctx.fillStyle=fade;ctx.fillRect(0,0,256,64);
  }));
}

const ink='#141923', blue='#133dc7', orange='#fa5224', cream='#fff4dc', gold='#ffb51d';
function artwork(style){
  return texture(1200,1200,ctx=>{
    function rect(color,x,y,width,height){ctx.fillStyle=color;ctx.fillRect(x,y,width,height)}
    function circle(color,x,y,radius){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fill()}
    rect(cream,0,0,1200,1200);
    if(style==='wide'){
      rect(blue,0,0,392,1200);
      circle(cream,18,1190,363);
      circle(orange,665,352,271);
      rect(ink,941,0,259,1200);
      for(let stripe=0;stripe<8;stripe++)rect(cream,951+stripe*34,0,11,1200);
      ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(185,1200);ctx.lineTo(940,521);ctx.lineTo(940,1200);ctx.fill();
      rect(gold,940,840,260,360);
    }else if(style==='sun'){
      circle(gold,577,457,486);
      rect(orange,0,813,1200,387);
      circle(ink,385,928,383);rect(ink,2,928,766,272);
      rect(cream,796,811,136,400);
    }else{
      rect(blue,0,0,1200,1200);
      for(let stripe=0;stripe<8;stripe++){
        ctx.strokeStyle=cream;ctx.lineWidth=28;ctx.beginPath();
        ctx.arc(600,638,540-stripe*58,Math.PI,2*Math.PI);
        ctx.lineTo(1140-stripe*58,1200);ctx.stroke();
      }
      circle(orange,300,910,210);
    }
  });
}
function plaque(parent,x,y,z){
  box(parent,.38,.21,.023,x,y,z,0xffffff);
  print(parent,.32,.16,x,y,z+.013,texture(160,80,ctx=>{
    ctx.fillStyle=ink;ctx.fillRect(0,5,85,11);
    for(let line=0;line<4;line++)ctx.fillRect(0,32+line*11,line===3?105:158,4);
  }));
}
function frame(wall,x,width,height,style){
  box(wall,width,height,.095,x,2.17,.067,0x292522,.012);
  box(wall,width-.07,height-.07,.02,x,2.17,.115,0xfffcf4);
  print(wall,width-.23,height-.23,x,2.17,.127,artwork(style));
  plaque(wall,x+width/2+.38,1.53,.014);
}
frame(back,-.88,4.42,2.36,'wide');
frame(left,1.39,2.04,2.54,'sun');
print(left,2.62,2.65,-2.14,2.18,.005,texture(900,900,ctx=>{
  ctx.fillStyle=blue;ctx.font='bold 320px Arial';ctx.fillText('01',10,280);
  ctx.fillStyle=ink;ctx.font='bold 125px Arial';ctx.fillText('Form &',18,458);ctx.fillText('Color',18,585);
  ctx.fillRect(20,675,95,9);ctx.font='bold 36px Arial';ctx.fillText('G A L L E R Y   /   A',20,765);
}));

const exhibit = group(scene);
const plinth = group(exhibit), panel = group(exhibit), bench = group(scene);
const nodes = {group:exhibit,plinth,panel,bench};
shade(plinth,2.96,2.96,0,.012,0,49,.33);
box(plinth,1.62,.1,1.62,0,.05,0,0x898887);
box(plinth,1.76,1.18,1.76,0,.66,0,0xfffefa,.016);
plaque(plinth,.49,.93,.87);
const sculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(.525,.165,240,40,2,3),new THREE.MeshStandardMaterial({color:0xff4915,roughness:.27,metalness:.18}));
sculpture.rotation.set(.38,.45,.96);
sculpture.castShadow=sculpture.receiveShadow=true;
sculpture.position.y=1.25-new THREE.Box3().setFromObject(sculpture,true).min.y;
plinth.add(sculpture);
shade(plinth,1.46,1.4,0,1.254,0,65,.32);
shade(panel,3,.94,0,.012,0,43,.32);
box(panel,1.93,.11,.64,0,.055,0,0x363639,.018);
box(panel,1.85,2.88,.16,0,1.55,0,0xfffdfa,.01);
print(panel,1.61,2.13,0,1.8,.082,artwork('arch'));
plaque(panel,-.585,.48,.093);
shade(bench,4.3,1.68,0,.014,0,49,.27);
for(const side of [-1,1]){
  const offset=side*1.12;
  shade(bench,.56,1,offset,.017,0,45,.4);
  for(const end of [-1,1])box(bench,.105,.51,.077,offset,.255,end*.29,0x242429,.012);
  for(const height of [.035,.49])box(bench,.105,.068,.66,offset,height,0,0x232528,.01);
}
for(let slat=0;slat<5;slat++)box(bench,3.04,.115,.15,0,.57,(slat-2)*.169,[0xc78953,0xcd925c,0xc58a50,0xd49864,0xc88b53][slat],.017);

const axes=document.querySelector('#axes').getContext('2d');
function render(){
  renderer.render(scene,camera);
  axes.clearRect(0,0,156,156);
  for(const [index,color] of ['#df545f','#24a173','#3368e8'].entries()){
    const vector=new THREE.Vector3().setComponent(index,1).transformDirection(camera.matrixWorldInverse);
    const x=78+vector.x*57,y=78-vector.y*57;
    axes.strokeStyle=axes.fillStyle=color;axes.lineWidth=4;axes.beginPath();axes.moveTo(78,78);axes.lineTo(x,y);axes.stroke();
    axes.beginPath();axes.arc(x,y,18,0,2*Math.PI);axes.fill();
    axes.fillStyle='white';axes.font='bold 21px Arial';axes.textAlign='center';axes.fillText('XYZ'[index],x,y+7);
  }
}
export function update(layout){
  for(const item of layout.objects.flatMap(node=>[node,...node.children])){
    const node=nodes[item.id];
    node.position.set(item.x,0,item.z);
    node.rotation.y=THREE.MathUtils.degToRad(item.rotation);
    node.visible=item.visible;
  }
  render();
}
let mode='overview';
export function bookmark(view){
  mode=view;
  camera.clearViewOffset();
  camera.zoom=1;
  if(mode==='overview'){
    camera.position.set(12,13.7,19);
    controls.target.set(0,1.5,0);
    camera.fov=32;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld();
    const bounds=new THREE.Box3();
    for(const x of [-5.18,5])for(const z of [-4.18,4])for(const y of [-.27,4.2]){
      if(x===5 && z===4 && y===4.2)continue;
      bounds.expandByPoint(new THREE.Vector3(x,y,z).project(camera));
    }
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    const mobile=canvas.clientWidth<600;
    camera.zoom=Math.min((mobile?1.84:1.72)/size.x,1.49/size.y);
    camera.setViewOffset(canvas.clientWidth,canvas.clientHeight,canvas.clientWidth*center.x*camera.zoom/2,-canvas.clientHeight*(center.y*camera.zoom+.035)/2,canvas.clientWidth,canvas.clientHeight);
  }else{
    camera.position.set(2.35,1.65,3.83);
    controls.target.set(-.65,1.52,-1.45);
    camera.fov=70;
  }
  camera.updateProjectionMatrix();
  controls.update();
  render();
}
controls.addEventListener('change',render);
new ResizeObserver(()=>{
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  bookmark(mode);
}).observe(canvas);
