import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
if(!reduced){const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.remove('reveal-pending');observer.unobserve(entry.target);}}),{threshold:.15});document.querySelectorAll('.story h2,.story-bottom').forEach(element=>{element.classList.add('reveal-pending');observer.observe(element);});}
const pointer = new THREE.Vector2();
window.addEventListener('pointermove', e => { pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1)); });

function setup(id, background) {
  const element = document.getElementById(id);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: !background });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(background || 0xe9e9e3, background ? 1 : 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  element.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, .1, 100);
  camera.position.set(0, 0, 15);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .04).texture;
  room.dispose(); pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2));
  const light = new THREE.DirectionalLight(0xffffff, 4); light.position.set(-3, 5, 6); scene.add(light);
  const resize = () => { const {width, height} = element.getBoundingClientRect(); renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(element); resize();
  return {renderer,scene,camera,element};
}
const chrome = new THREE.MeshStandardMaterial({color:0xd9ded8, metalness:1, roughness:.17});
const violet = new THREE.MeshPhysicalMaterial({color:0x9e91ef, metalness:.15, roughness:.23, clearcoat:1});
const orange = new THREE.MeshPhysicalMaterial({color:0xff6a20, metalness:.15, roughness:.22, clearcoat:1});
const lime = new THREE.MeshStandardMaterial({color:0xd3fc51, metalness:.3, roughness:.28});
let hero, gallery;
try {
  hero = setup('hero-canvas');
  hero.camera.position.z=11.6;
  const sculpture = new THREE.Group(); hero.scene.add(sculpture);
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.47,.52,220,40,2,3),chrome);
  knot.rotation.set(.7,.2,-.25); sculpture.add(knot);
  const coil = new THREE.Group();
  for(let i=0;i<11;i++){const ring=new THREE.Mesh(new THREE.TorusGeometry(.92,.17,24,80),violet);ring.position.z=(i-5)*.24;coil.add(ring);}
  coil.position.set(2.15,.42,-.45);coil.rotation.set(.55,-.7,-.5);sculpture.add(coil);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.82,64,48),orange);ball.position.set(-2.2,-1.2,.5);sculpture.add(ball);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(.64,.12,24,64),lime);orbit.position.set(1.7,-1.5,.9);orbit.rotation.set(.7,.3,.5);sculpture.add(orbit);
  const small = new THREE.Mesh(new THREE.SphereGeometry(.23,32,24),chrome);small.position.set(-2.5,1.3,0);sculpture.add(small);
  const shadowCanvas = document.createElement('canvas');shadowCanvas.width=128;shadowCanvas.height=128;
  const ctx=shadowCanvas.getContext('2d');const grad=ctx.createRadialGradient(64,64,0,64,64,64);grad.addColorStop(0,'rgba(40,40,25,.22)');grad.addColorStop(1,'rgba(40,40,25,0)');ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(8,1.2),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false}));shadow.position.set(.5,-2.5,-1);hero.scene.add(shadow);
  const raycaster=new THREE.Raycaster();let hover=false;
  hero.element.addEventListener('pointermove',e=>{const rect=hero.element.getBoundingClientRect();raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),hero.camera);hover=raycaster.intersectObjects(sculpture.children,true).length>0;});
  hero.element.addEventListener('pointerleave',()=>hover=false);
  hero.element.addEventListener('click',()=>{ball.material.color.setHex(ball.material.color.getHex()===0xff6a20?0xd3fc51:0xff6a20);});
  hero.animate = t => {const mobile=innerWidth<600;sculpture.scale.setScalar(mobile?.84:1);sculpture.position.x=mobile?0:1;sculpture.rotation.y=THREE.MathUtils.lerp(sculpture.rotation.y,pointer.x*.16,.025);sculpture.rotation.x=THREE.MathUtils.lerp(sculpture.rotation.x,-pointer.y*.09,.025);if(!reduced){knot.rotation.y=t*.13;sculpture.position.y=Math.sin(t*.7)*.09;coil.rotation.z=-.5+Math.sin(t*.4)*.1;ball.position.y=-1.2+Math.sin(t*.8)*.16;orbit.rotation.y=t*.3;}const target=hover?1.06:1;knot.scale.lerp(new THREE.Vector3(target,target,target),.05);hero.renderer.render(hero.scene,hero.camera);};
  gallery=setup('gallery-canvas',0x242521);
  gallery.camera.position.set(0,1.2,17);gallery.camera.lookAt(0,0,0);
  const helix=new THREE.Group();gallery.scene.add(helix);
  const pieces=[];
  const colors=[0xbab0ed,0xe66b37,0xc9e769,0xa9c6d3];
  for(let i=0;i<4;i++){
    const piece=new THREE.Group();
    const panel=new THREE.Mesh(new THREE.BoxGeometry(3.65,3.8,.12),new THREE.MeshStandardMaterial({color:colors[i],roughness:.7}));piece.add(panel);
    let geometry;
    if(i===0)geometry=new THREE.TorusKnotGeometry(.85,.29,130,24,2,3);
    if(i===1)geometry=new THREE.IcosahedronGeometry(1.2,0);
    if(i===2)geometry=new THREE.TorusGeometry(.9,.35,32,80);
    if(i===3)geometry=new THREE.OctahedronGeometry(1.3,0);
    const art=new THREE.Mesh(geometry,[chrome,chrome,violet,orange][i]);art.position.z=.7;art.rotation.set(.4,.3,.4);piece.add(art);
    helix.add(piece);pieces.push({piece,art});
  }
  let step=0,rotation=0,lastIndex=-1;
  const names=['Soft rebellion','Future relics','Infinite play','Somewhere else'];
  const categories=['3D EXPLORATION / MATERIAL STUDY','ART DIRECTION / DIGITAL SCULPTURE','MOTION DESIGN / EXPERIMENT','VISUAL IDENTITY / NEW WORLDS'];
  document.getElementById('next').addEventListener('click',()=>step++);
  document.getElementById('prev').addEventListener('click',()=>step--);
  gallery.animate=t=>{
    const rect=document.querySelector('.gallery-stage').getBoundingClientRect();
    const progress=THREE.MathUtils.clamp((innerHeight*.55-rect.top)/Math.max(innerHeight,rect.height),-1,1);
    const target=step*Math.PI/2+progress*1.6;
    rotation=THREE.MathUtils.lerp(rotation,target,reduced?1:.045);
    pieces.forEach(({piece,art},i)=>{const angle=i*Math.PI/2-rotation;const verticalAngle=Math.atan2(Math.sin(angle),Math.cos(angle));piece.position.set(Math.sin(angle)*3.25,verticalAngle*1.25,Math.cos(angle)*2-1.6);piece.rotation.y=verticalAngle*.12;piece.scale.setScalar(innerWidth<600?.76:1);if(!reduced){art.rotation.y=t*.2+i;art.rotation.z=t*.08;}});
    const index=((Math.round(rotation/(Math.PI/2))%4)+4)%4;
    if(index!==lastIndex){document.getElementById('work-number').textContent=`0${index+1} / 04`;document.getElementById('work-title').textContent=names[index];document.getElementById('work-category').textContent=categories[index];lastIndex=index;}
    gallery.camera.position.z=innerWidth<600?20:17;gallery.renderer.render(gallery.scene,gallery.camera);
  };
  const clock=new THREE.Clock();function frame(){requestAnimationFrame(frame);const t=clock.getElapsedTime();if(document.hidden)return;hero.animate(t);const bounds=gallery.element.getBoundingClientRect();if(bounds.top<innerHeight&&bounds.bottom>0)gallery.animate(t);}frame();
} catch(error){console.error('3D rendering unavailable:',error);document.querySelector('.drag-hint').textContent='ART DIRECTION / 3D / MOTION';}

let letterOffset=0;
const loadingLetters='NORBSTUDIO';
const letterTimer=setInterval(()=>{document.querySelectorAll('.cube span').forEach((face,i)=>face.textContent=loadingLetters[(i+letterOffset)%loadingLetters.length]);letterOffset++;},210);
setTimeout(()=>clearInterval(letterTimer),1800);
document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.currentTarget);const subject=encodeURIComponent(`A new idea from ${data.get('name')}`);const body=encodeURIComponent(`${data.get('message')}\n\nFrom: ${data.get('name')}\nEmail: ${data.get('email')}`);window.location.href=`mailto:hello@norbstudio.com?subject=${subject}&body=${body}`;document.querySelector('.form-status').textContent='Your email draft is ready in your mail app. Send it there to start the conversation.';});
