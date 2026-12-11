import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
function setup(id){
 const host=document.getElementById(id),scene=new THREE.Scene();
 const camera=new THREE.PerspectiveCamera(35,1,.1,100);camera.position.set(0,0,10);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0,0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.3;host.appendChild(renderer.domElement);
 const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;pmrem.dispose();
 scene.add(new THREE.HemisphereLight(0xffffff,0x59644b,3));const light=new THREE.DirectionalLight(0xffffff,4);light.position.set(-3,6,5);scene.add(light);
 const resize=()=>{camera.aspect=host.clientWidth/host.clientHeight;camera.updateProjectionMatrix();renderer.setSize(host.clientWidth,host.clientHeight)};new ResizeObserver(resize).observe(host);resize();return{host,scene,camera,renderer};
}
const hero=setup('hero-canvas');
const sculpture=new THREE.Group();hero.scene.add(sculpture);
const chrome=new THREE.MeshPhysicalMaterial({color:0xe6e6e1,metalness:1,roughness:.13,clearcoat:1});
const knot=new THREE.Mesh(new THREE.TorusKnotGeometry(1.37,.43,240,40,2,3),chrome);knot.rotation.set(.4,.1,-.35);sculpture.add(knot);
const dark=new THREE.MeshPhysicalMaterial({color:0x171b18,metalness:.8,roughness:.19,clearcoat:1});
const ring=new THREE.Mesh(new THREE.TorusGeometry(1.78,.13,24,120),dark);ring.rotation.set(1.05,.5,.5);sculpture.add(ring);
const orange=new THREE.Mesh(new THREE.SphereGeometry(.48,48,32),new THREE.MeshPhysicalMaterial({color:0xff5d20,roughness:.24,metalness:.15,clearcoat:1}));orange.position.set(1.85,.88,.25);sculpture.add(orange);
const lilac=new THREE.Mesh(new THREE.TorusGeometry(.38,.14,24,80),new THREE.MeshPhysicalMaterial({color:0xb39af1,roughness:.28,metalness:.2}));lilac.position.set(-2,-.85,.3);lilac.rotation.set(.45,.4,.4);sculpture.add(lilac);
const ball=new THREE.Mesh(new THREE.SphereGeometry(.13,24,16),dark);ball.position.set(-1.9,1.15,.2);sculpture.add(ball);
sculpture.position.y=.12;
let px=0,py=0;hero.host.addEventListener('pointermove',e=>{const r=hero.host.getBoundingClientRect();px=(e.clientX-r.left)/r.width-.5;py=(e.clientY-r.top)/r.height-.5});hero.host.addEventListener('pointerleave',()=>{px=0;py=0});
const gallery=setup('gallery-canvas');gallery.camera.position.z=12;
const helix=new THREE.Group();gallery.scene.add(helix);
const palettes=[['#d0b4f8','#fb4c2b'],['#c4f4a1','#171b18'],['#fd653a','#e9d8fa'],['#c6c8cf','#3767de']];
function artwork(i){const c=document.createElement('canvas');c.width=640;c.height=800;const x=c.getContext('2d');const [bg,fg]=palettes[i];x.fillStyle=bg;x.fillRect(0,0,640,800);x.fillStyle=fg;
 if(i===0){for(let j=0;j<7;j++){x.beginPath();x.ellipse(320,205+j*67,220-j*13,57,Math.sin(j)*.25,0,Math.PI*2);x.fill();x.strokeStyle=bg;x.lineWidth=3;x.stroke()}}
 if(i===1){for(let j=0;j<9;j++){x.save();x.translate(320,400);x.rotate(j*.38);x.strokeStyle=fg;x.lineWidth=22;x.strokeRect(-160+j*8,-220+j*9,320-j*16,440-j*18);x.restore()}}
 if(i===2){for(let j=0;j<5;j++){x.beginPath();x.arc(170+(j%2)*265,170+j*110,112,0,Math.PI*2);x.fill();x.fillStyle=j%2?fg:'#262820'}}
 if(i===3){for(let j=0;j<18;j++){x.beginPath();x.ellipse(320,400,80+j*9,80+j*12,j*.12,0,Math.PI*2);x.strokeStyle=j%2?fg:'#f0f0e9';x.lineWidth=9;x.stroke()}}
 x.fillStyle=i===1?'#17201b':'#ffffff';x.font='20px sans-serif';x.fillText('NORB — EXPLORATION 00'+(i+1),35,755);return new THREE.CanvasTexture(c)}
const cards=[];for(let i=0;i<8;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(2.35,2.95),new THREE.MeshBasicMaterial({map:artwork(i%4),side:THREE.DoubleSide}));helix.add(m);cards.push(m)}
let orbit=0,targetOrbit=0;const titles=['Soft rebellion','Infinite playground','Oddly familiar','Chromatic loops'];const types=['MATERIAL STUDY','SPATIAL EXPLORATION','FORM & FEELING','MOTION EXPERIMENT'];let selected=0;
function step(dir){selected=(selected+dir+4)%4;targetOrbit+=dir*Math.PI/2;document.getElementById('art-title').textContent=titles[selected];document.getElementById('art-type').textContent=`0${selected+1} / ${types[selected]}`}
document.getElementById('prev').onclick=()=>step(-1);document.getElementById('next').onclick=()=>step(1);
let dragX=null;gallery.host.addEventListener('pointerdown',e=>{dragX=e.clientX;gallery.host.setPointerCapture(e.pointerId)});gallery.host.addEventListener('pointerup',e=>{if(dragX!==null&&Math.abs(e.clientX-dragX)>20)step(e.clientX<dragX?1:-1);dragX=null});
const clock=new THREE.Clock();function frame(){requestAnimationFrame(frame);const t=clock.getElapsedTime();if(!reduce){knot.rotation.y=t*.13;sculpture.rotation.z=Math.sin(t*.3)*.07;sculpture.position.y=Math.sin(t*.7)*.09;orange.position.y=.88+Math.sin(t)*.12;lilac.rotation.y=t*.3}sculpture.rotation.y+=(px*.4-sculpture.rotation.y)*.035;sculpture.rotation.x+=(-py*.25-sculpture.rotation.x)*.035;hero.renderer.render(hero.scene,hero.camera);
 const r=document.getElementById('work').getBoundingClientRect();const scroll=(innerHeight*.6-r.top)/innerHeight;orbit+=(targetOrbit-orbit)*.045;cards.forEach((card,i)=>{const a=i*Math.PI/2+orbit+(reduce?0:scroll*.7);card.position.set(Math.sin(a)*3.1,(i-3.5)*.57,Math.cos(a)*1.5);card.rotation.y=Math.sin(a)*-.3;card.rotation.z=Math.sin(a)*.09});helix.rotation.z=-.12;gallery.renderer.render(gallery.scene,gallery.camera)}frame();
setTimeout(()=>document.getElementById('loader').classList.add('done'),1050);
document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const subject=encodeURIComponent('A new idea from '+data.get('name'));const body=encodeURIComponent(data.get('message')+'\n\nFrom: '+data.get('name')+'\n'+data.get('email'));const a=document.createElement('a');a.href=`mailto:hello@norbstudio.com?subject=${subject}&body=${body}`;a.click();document.getElementById('form-status').textContent='Your email draft is ready. Send it from your email app to say hello.'});
