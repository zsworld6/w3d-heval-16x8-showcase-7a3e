import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tau = Math.PI * 2;
const ticker = document.querySelector('#ticker-line');
const topics = ['Digital sculpture', 'Motion design', 'Art direction', 'Creative coding'];
ticker.innerHTML = Array.from({length:4}, () => topics.map(topic => `<strong>${topic}</strong><b>✳</b>`).join('')).join('');
let letterIndex = 0;
const cubeLetters = document.querySelectorAll('.cube i');
const letters = 'NORB STUDIO'.replace(' ', '');
const roll = setInterval(() => {letterIndex++; cubeLetters.forEach((face,index) => face.textContent = letters[(index + letterIndex) % letters.length]);},150);
setTimeout(() => {clearInterval(roll);document.querySelector('.loader').remove();},1400);
new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle('visible',entry.isIntersecting)),{threshold:.08}).observe(document.querySelector('.story'));

const scene = new THREE.Scene();
const canvas = document.querySelector('#scene');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true, preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
renderer.setClearColor(0,0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
const environment = pmrem.fromScene(room,.025);
scene.environment = environment.texture;
room.dispose();pmrem.dispose();
const camera = new THREE.OrthographicCamera(-4,4,3,-3,.1,50);
camera.position.set(0,0,14);
const sculpture = new THREE.Group();scene.add(sculpture);
const material = (color,roughness=.32,metalness=.1) => new THREE.MeshStandardMaterial({color,roughness,metalness});
const orange = material(0xff4507,.24,.16);
const cobalt = material(0x1028e8,.31,.33);
const chrome = material(0xf5f5f1,.105,1);
function addMesh(parent,geo,mat,x=0,y=0,z=0){const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
const ring = addMesh(sculpture,new THREE.TorusGeometry(1.32,.53,72,144),orange,.08,1.06,-.35);
ring.rotation.order='ZXY';ring.rotation.set(.77,-.44,-.49);
const v = (x,y,z) => new THREE.Vector3(x,y,z);
function ribbedTube(points,radius,ribs,mat){
  const path=new THREE.CatmullRomCurve3(points);
  const slices=ribs*7,columns=48,frames=path.computeFrenetFrames(slices,false);
  const vertices=[],colors=[],indices=[];
  for(let step=0;step<=slices;step++){
    const dist=step/slices,center=path.getPointAt(dist),wave=.5-.5*Math.cos(dist*ribs*tau);
    const profile=Math.pow(wave,.5),edge=Math.min(1,(dist+.00001)*slices/2,(1.00001-dist)*slices/2);
    const localRadius=radius*(.845+.155*profile)*Math.sqrt(edge);
    for(let side=0;side<=columns;side++){
      const angle=side/columns*tau;
      const point=center.clone().addScaledVector(frames.normals[step],localRadius*Math.cos(angle)).addScaledVector(frames.binormals[step],localRadius*Math.sin(angle));
      vertices.push(...point.toArray());const shade=.6+.4*profile;colors.push(shade,shade,shade);
      if(step<slices&&side<columns){const base=step*(columns+1)+side;indices.push(base,base+1,base+columns+1,base+1,base+columns+2,base+columns+1);}
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const finish=mat.clone();finish.vertexColors=true;finish.side=THREE.DoubleSide;return new THREE.Mesh(geometry,finish);
}
const hose=ribbedTube([v(-2.13,-1.15,.27),v(-2.03,-.24,.31),v(-1.62,.38,.6),v(-1.05,.4,.93),v(-.63,-.19,1.1),v(-.52,-.96,.88),v(-.24,-1.53,.35),v(.45,-1.77,.01)],.46,58,cobalt);
sculpture.add(hose);
const sphere = addMesh(sculpture,new THREE.SphereGeometry(.91,80,64),chrome,1.03,-.59,.36);
const checkerCanvas=document.createElement('canvas');checkerCanvas.width=checkerCanvas.height=128;
const paint=checkerCanvas.getContext('2d');paint.fillStyle='#eeeadd';paint.fillRect(0,0,128,128);paint.fillStyle='#20201e';paint.fillRect(0,0,64,64);paint.fillRect(64,64,64,64);
const pattern=new THREE.CanvasTexture(checkerCanvas);pattern.wrapS=pattern.wrapT=THREE.RepeatWrapping;pattern.colorSpace=THREE.SRGBColorSpace;pattern.anisotropy=4;pattern.repeat.set(9,1.5);
function ribbon(){
  const path=new THREE.CatmullRomCurve3([v(-.58,-2.08,.55),v(.04,-1.78,1.1),v(.84,-1.55,1.55),v(1.77,-1.14,1.36),v(2.22,-.63,.68),v(2.18,-.25,-.18),v(1.77,-.21,-.73)]);
  const verts=[],uvs=[],indexes=[];
  for(let step=0;step<=128;step++){
    const dist=step/128,center=path.getPointAt(dist),tangent=path.getTangentAt(dist),normal=v(-tangent.y,tangent.x,0).normalize().applyAxisAngle(tangent,-.35+1.35*Math.sin(dist*tau));
    for(const sign of [-1,1]){verts.push(...center.clone().addScaledVector(normal,sign*.27).toArray());uvs.push(dist,(sign+1)/2);}
    if(step<128){const id=step*2;indexes.push(id,id+2,id+1,id+1,id+2,id+3);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indexes);geometry.computeVertexNormals();
  return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map:pattern,side:THREE.DoubleSide,roughness:.57}));
}
sculpture.add(ribbon());
const satellite=addMesh(sculpture,new THREE.SphereGeometry(.19,36,24),cobalt,2.1,1.32,-.3);
const bead=addMesh(sculpture,new THREE.SphereGeometry(.115,32,24),orange,-1.98,1.45,.3);
const light=new THREE.DirectionalLight(0xfff8ee,2);light.position.set(-3,6,5);scene.add(light);
const fill=new THREE.DirectionalLight(0xc8ddff,.8);fill.position.set(5,1,2);scene.add(fill);
let width=0,height=0;
function resize(){width=canvas.clientWidth;height=canvas.clientHeight;renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));renderer.setSize(width,height,false);const ratio=width/Math.max(1,height),vertical=Math.max(2.85,2.9/ratio);camera.top=vertical;camera.bottom=-vertical;camera.left=-vertical*ratio;camera.right=vertical*ratio;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe(canvas);resize();
let dragging=false,lastX=0,rotation=0,offsetX=0,offsetY=0;
canvas.addEventListener('pointerdown',event=>{dragging=true;lastX=event.clientX;canvas.setPointerCapture(event.pointerId);});
canvas.addEventListener('pointermove',event=>{const rect=canvas.getBoundingClientRect();offsetX=(event.clientX-rect.left)/rect.width-.5;offsetY=(event.clientY-rect.top)/rect.height-.5;if(dragging){rotation+=(event.clientX-lastX)*.011;lastX=event.clientX;}});
for(const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,()=>dragging=false);
canvas.addEventListener('pointerleave',()=>{offsetX=0;offsetY=0;});
document.querySelector('.rotate').onclick=()=>rotation+=Math.PI/3;
const archive=[['Ripple Study','#c5c9ff'],['Solar Loop','#ffd168'],['Liquid Orbit','#ff9c75'],['Fold Sequence','#a4d9c9'],['Soft Current','#d4abed']];
const orbit=document.querySelector('#orbit'),work=document.querySelector('#work');
const cards=archive.map(([title,color],index)=>{const card=document.createElement('article');card.className='art-card';card.innerHTML=`<img alt="${title}, a digital sculpture" style="background:${color}"><h3>${title} <small>FIG. 00${index+1}</small></h3>`;orbit.append(card);return card;});
function renderArchive(){
  const gallery=new THREE.Scene();gallery.environment=scene.environment;gallery.add(light.clone());const eye=new THREE.PerspectiveCamera(33,1.36,.1,50);eye.position.set(0,.2,6);eye.lookAt(0,0,0);
  renderer.setPixelRatio(1);renderer.setSize(480,352,false);
  archive.forEach(([,bg],index)=>{gallery.background=new THREE.Color(bg);const group=new THREE.Group();gallery.add(group);
    if(index===0||index===4){const obj=hose.clone();obj.scale.setScalar(.72);obj.position.set(.68,.4,0);obj.rotation.z=index===4?1.7:-.2;if(index===4)obj.material=material(0xff6a2b);group.add(obj);}
    else if(index===1){const obj=addMesh(group,new THREE.TorusKnotGeometry(.94,.29,160,36,2,3),orange);obj.rotation.x=.7;}
    else if(index===2){for(let part=0;part<7;part++){const angle=part/7*tau;addMesh(group,new THREE.SphereGeometry(.55,40,32),chrome,Math.cos(angle)*.92,Math.sin(angle)*.92,Math.cos(angle*2)*.4);}}
    else{for(let part=0;part<12;part++){const obj=addMesh(group,new THREE.TorusGeometry(.7,.14,22,64),part%2?cobalt:chrome,(part-5.5)*.17,Math.sin(part*.4)*.28,0);obj.rotation.y=1.1;obj.rotation.x=part*.09;}}
    renderer.render(gallery,eye);cards[index].querySelector('img').src=canvas.toDataURL('image/webp',.88);gallery.remove(group);
  });resize();renderer.render(scene,camera);
}
const artworkObserver=new IntersectionObserver(entries=>{if(entries[0].isIntersecting){renderArchive();artworkObserver.disconnect();}},{rootMargin:'400px'});artworkObserver.observe(work);
let currentIndex=0;
function layoutGallery(){const progress=THREE.MathUtils.clamp(-work.getBoundingClientRect().top/(work.offsetHeight-innerHeight),0,1)*4;currentIndex=Math.round(progress);document.querySelector('#counter').textContent=`0${currentIndex+1} / 05`;
  cards.forEach((card,index)=>{const delta=index-progress,angle=delta*1.32,small=innerWidth<761;card.style.transform=`translate(-50%,-50%) translate3d(${Math.sin(angle)*(small?75:160)}px,${delta*(small?125:190)}px,${Math.cos(angle)*95}px) rotateY(${Math.sin(angle)*42}deg) rotateZ(${Math.sin(angle)*6}deg)`;card.style.opacity=String(Math.max(.22,1-Math.abs(delta)*.35));});}
function moveGallery(delta){const target=(currentIndex+delta+5)%5;window.scrollTo({top:scrollY+work.getBoundingClientRect().top+(work.offsetHeight-innerHeight)*target/4,behavior:reduced?'instant':'smooth'});}
document.querySelector('#prev').onclick=()=>moveGallery(-1);document.querySelector('#next').onclick=()=>moveGallery(1);
addEventListener('scroll',layoutGallery,{passive:true});addEventListener('resize',layoutGallery);layoutGallery();
document.querySelector('form').addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.target);const body=`${data.get('idea')}\n\n${data.get('name')}\n${data.get('email')}`;location.href=`mailto:hello@norbstudio.com?subject=${encodeURIComponent('Studio enquiry from '+data.get('name'))}&body=${encodeURIComponent(body)}`;document.querySelector('.form-status').textContent='Continue in your email app to send your enquiry.';});
let onscreen=true;new IntersectionObserver(entries=>onscreen=entries[0].isIntersecting).observe(canvas);
function animate(time){requestAnimationFrame(animate);if(!onscreen||document.hidden)return;const secs=reduced?0:time*.001;sculpture.rotation.y+=(rotation+offsetX*.18+Math.sin(secs*.34)*.075-sculpture.rotation.y)*.09;sculpture.rotation.x+=(-offsetY*.12-sculpture.rotation.x)*.08;sculpture.position.y=Math.sin(secs*.8)*.045;satellite.position.y=1.32+Math.sin(secs)*.085;bead.position.y=1.45+Math.sin(secs*.9)*.065;renderer.render(scene,camera);}
requestAnimationFrame(animate);
