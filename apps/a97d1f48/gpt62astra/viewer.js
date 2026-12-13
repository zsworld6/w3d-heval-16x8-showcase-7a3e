import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = id => document.getElementById(id);
const stage = byId('stage');
const colors = {amber:'#f3b85e', coral:'#f48173', sky:'#76b5ec', lilac:'#b09cde', ice:'#bce0e5', mint:'#8bd1ae'};
const assignments = ['mint','ice','sky','lilac','lilac','coral','amber','amber','mint','ice','sky','lilac','coral','coral','amber','sky','ice','mint'];
const scene = new THREE.Scene();
scene.background = new THREE.Color('#151719');
scene.fog = new THREE.FogExp2('#151719',.020);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
stage.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label','Interactive field of 18 procedural ribbons');
const camera = new THREE.PerspectiveCamera(36,1,.1,180);
const side = new THREE.OrthographicCamera(-1,1,1,-1,.1,180);
const controls = new OrbitControls(camera,renderer.domElement);
controls.maxPolarAngle = Math.PI*.88;
controls.minDistance = 4;
controls.maxDistance = 75;
scene.add(new THREE.HemisphereLight(0xffffff,0x8f939e,1.65));
const lamp = new THREE.DirectionalLight(0xfff3df,2.1);
lamp.position.set(-4,10,5);scene.add(lamp);
const grid = new THREE.GridHelper(120,100,0x484d51,0x383c40);
grid.position.y=-2.95;grid.material.transparent=true;grid.material.opacity=.53;scene.add(grid);
const ribbons=[];
const steps=144;
for(let row=0;row<18;row++){
  const lane=row-8.5,phase=lane*.172;
  const vertices=[],indices=[],points=[];
  const width=.34+.07*(1+Math.cos(row*.84));
  for(let sample=0;sample<=steps;sample++){
    const unit=sample/steps;
    const along=unit*2-1;
    const x=along*(7.5+.7*Math.cos(row*.7))+Math.sin(row*.9)*.65;
    const wave=unit*Math.PI*2.23+phase;
    const y=.95*Math.sin(wave-.6)+1.17*Math.sin(1.62*wave+.72)+.33*Math.cos(lane*.42)+.06*lane;
    const z=lane*.52+1.03*Math.cos(wave+.3)+.48*Math.sin(unit*7+row*.31);
    const roll=.48+.85*Math.sin(wave+row*.11);
    const dy=width*.5*Math.sin(roll), dz=width*.5*Math.cos(roll);
    points.push(new THREE.Vector3(x,y,z));
    for(const [across,thickness] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
      vertices.push(x,y+across*dy+thickness*.022*Math.cos(roll),z+across*dz-thickness*.022*Math.sin(roll));
    }
    if(sample<steps)for(let edge=0;edge<4;edge++){
      const first=sample*4+edge,next=sample*4+(edge+1)%4;
      indices.push(first,next,first+4,next,next+4,first+4);
    }
  }
  indices.push(0,3,2,0,2,1,steps*4,steps*4+1,steps*4+2,steps*4,steps*4+2,steps*4+3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.68,metalness:.08}));
  mesh.userData={id:row+1,name:assignments[row],length:points.reduce((sum,point,index)=>sum+(index?point.distanceTo(points[index-1]):0),0)};
  const edgePoints=[];
  for(let index=0;index<steps;index++)for(const edge of [0,1])for(const offset of [0,1]){
    edgePoints.push(...vertices.slice(((index+offset)*4+edge)*3,((index+offset)*4+edge)*3+3));
  }
  const lines=new THREE.BufferGeometry();lines.setAttribute('position',new THREE.Float32BufferAttribute(edgePoints,3));
  mesh.add(new THREE.LineSegments(lines,new THREE.LineBasicMaterial({color:0xffeed0,transparent:true,opacity:.74})));
  ribbons.push(mesh);scene.add(mesh);
}
let selected=ribbons[6], hovered=null, inspecting=false, aspect=1;
const padded=value=>String(value).padStart(3,'0');
const buttons={};
for(const [name,color] of Object.entries(colors)){
  const button=document.createElement('button');button.className='swatch';button.innerHTML=`<i style="background:${color}"></i>${name}`;
  button.onclick=()=>{if(selected){selected.userData.name=name;sync();}};
  buttons[name]=button;byId('palette').append(button);
}
function refresh(){
  ribbons.forEach(mesh=>{
    mesh.material.color.set(colors[mesh.userData.name]);
    mesh.material.emissive.setHex(mesh===hovered?0x48443e:mesh===selected?0x211b13:0);
    mesh.children[0].visible=mesh===hovered||mesh===selected;
    mesh.visible=!inspecting||mesh===selected;
  });
  byId('hoverId').textContent=hovered?'#'+padded(hovered.userData.id):'—';
  renderer.domElement.style.cursor=hovered?'pointer':inspecting?'default':'grab';
}
function sync(){
  byId('ribbonId').value=selected?padded(selected.userData.id):'';
  byId('error').textContent='';
  byId('length').textContent=selected?selected.userData.length.toFixed(2)+' u':'—';
  const name=selected?.userData.name;
  byId('colorName').innerHTML=name?`<i style="background:${colors[name]}"></i>${name[0].toUpperCase()+name.slice(1)}`:'—';
  for(const [color,button] of Object.entries(buttons)){button.disabled=!selected;button.setAttribute('aria-pressed',color===name);}
  byId('mode').disabled=!selected;byId('mode').setAttribute('aria-checked',inspecting);
  byId('camLabel').textContent=inspecting?'Orthographic':'Perspective';
  controls.enabled=!inspecting;grid.visible=!inspecting;
  if(inspecting)frameSide();refresh();
}
function frameSide(){
  const box=new THREE.Box3().setFromObject(selected),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
  const half=Math.max(size.y*.73,size.x/aspect*.59,.8);
  side.left=-half*aspect;side.right=half*aspect;side.top=half;side.bottom=-half;side.position.copy(center);side.position.z+=12;side.lookAt(center);side.updateProjectionMatrix();
}
const fieldBox=new THREE.Box3();ribbons.forEach(mesh=>fieldBox.expandByObject(mesh));
function resetCamera(){
  const direction=new THREE.Vector3(-.49,.53,1).normalize();
  const center=fieldBox.getCenter(new THREE.Vector3());
  camera.position.copy(center).addScaledVector(direction,25);camera.lookAt(center);camera.updateMatrixWorld();
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  let distance=0;
  const tangent=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
  for(const mesh of ribbons){const attribute=mesh.geometry.attributes.position;
    for(let index=0;index<attribute.count;index+=4){const point=new THREE.Vector3().fromBufferAttribute(attribute,index).sub(center);
      distance=Math.max(distance,point.dot(direction)+Math.max(Math.abs(point.dot(right))/(aspect*tangent*.85),Math.abs(point.dot(up))/(tangent*.76)));
    }
  }
  camera.position.copy(center).addScaledVector(direction,distance);controls.target.copy(center);controls.update();
}
function resize(){const width=stage.clientWidth,height=stage.clientHeight;aspect=width/height;camera.aspect=aspect;camera.updateProjectionMatrix();renderer.setSize(width,height,false);resetCamera();if(inspecting)frameSide();}
new ResizeObserver(resize).observe(stage);
function select(mesh){selected=mesh;if(!mesh)inspecting=false;sync();}
function toggle(){if(selected){inspecting=!inspecting;hovered=null;sync();}}
byId('mode').onclick=toggle;
byId('clear').onclick=()=>{ribbons.forEach((mesh,index)=>mesh.userData.name=assignments[index]);sync();};
document.querySelector('.viewfoot button').onclick=()=>{inspecting=false;hovered=null;resetCamera();sync();};
function submitId(){const value=byId('ribbonId').value.trim();if(!/^\d+$/.test(value)||+value<1||+value>18){byId('error').textContent='Enter a whole number from 1 to 18.';return;}hovered=null;select(ribbons[+value-1]);}
byId('enter').onclick=submitId;
byId('ribbonId').onkeydown=event=>{if(event.key==='Enter'){submitId();if(!byId('error').textContent)event.target.blur();}};
window.addEventListener('keydown',event=>{if(!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.key.toLowerCase()==='i'&&event.target.tagName!=='INPUT')toggle();});
const ray=new THREE.Raycaster();
function pick(event){const rect=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),inspecting?side:camera);return ray.intersectObjects(inspecting?[selected]:ribbons,false)[0]?.object??null;}
let down=null;
const canvas=renderer.domElement;
canvas.addEventListener('pointerdown',event=>{if(event.button===0)down={x:event.clientX,y:event.clientY};});
canvas.addEventListener('pointermove',event=>{if(event.buttons)return;const hit=pick(event);if(hovered!==hit){hovered=hit;refresh();}});
canvas.addEventListener('pointerleave',()=>{hovered=null;refresh();});
canvas.addEventListener('pointercancel',()=>down=null);
canvas.addEventListener('pointerup',event=>{if(down&&Math.hypot(event.clientX-down.x,event.clientY-down.y)<5){hovered=pick(event);select(hovered);}down=null;});
sync();resize();renderer.setAnimationLoop(()=>renderer.render(scene,inspecting?side:camera));
