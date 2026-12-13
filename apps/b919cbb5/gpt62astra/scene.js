import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function buildScene(stage) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x242e36);
  scene.fog = new THREE.FogExp2(0x242e36, .034);
  const renderer = new THREE.WebGLRenderer({ antialias:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','3D satellite assembly on a cylindrical test pedestal');
  const camera = new THREE.OrthographicCamera(-8,8,4,-4,.1,150);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.maxPolarAngle=Math.PI*.48; controls.minZoom=.45; controls.maxZoom=4;
  let dirty=true,selection='wing-left';
  controls.addEventListener('change',()=>{dirty=true});
  function resetView(){camera.position.set(6.8,9.25,15); camera.zoom=1; controls.target.set(0,1.95,0);controls.update();camera.updateProjectionMatrix();dirty=true}
  resetView();
  scene.add(new THREE.HemisphereLight(0xeef5ff,0x84796c,2));
  const sun=new THREE.DirectionalLight(0xfff2d5,3.4);sun.position.set(-4,11,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-9,right:9,top:8,bottom:-8});sun.shadow.bias=-.0006;scene.add(sun);
  const rim=new THREE.DirectionalLight(0xc8e2ff,2);rim.position.set(5,5,-7);scene.add(rim);
  const mat=(color,metalness=.4,roughness=.5)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
  const metal=mat(0x929fa7,.69), dark=mat(0x303a41,.55),black=mat(0x19242c), gold=mat(0xc59b45,.62), amber=mat(0xe19a46), cream=mat(0xe2d7b3,.45);
  function mesh(parent,geo,material,x,y,z){const item=new THREE.Mesh(geo,material);item.position.set(x,y,z);item.castShadow=true;item.receiveShadow=true;parent.add(item);return item}
  const box=(parent,w,h,d,material,x,y,z)=>mesh(parent,new THREE.BoxGeometry(w,h,d),material,x,y,z);
  const cyl=(parent,top,bottom,h,material,x,y,z,n=64)=>mesh(parent,new THREE.CylinderGeometry(top,bottom,h,n),material,x,y,z);
  const ground=mesh(scene,new THREE.PlaneGeometry(180,180),mat(0x26313a,.12,.91),0,-.025,0); ground.rotation.x=-Math.PI/2;
  const grid=new THREE.GridHelper(120,120,0x50606a,0x46555e);grid.material.transparent=true;grid.material.opacity=.56;scene.add(grid);
  function ring(radius,width,color){const item=mesh(scene,new THREE.RingGeometry(radius-width,radius,120),new THREE.MeshBasicMaterial({color}),0,.008,0);item.rotation.x=-Math.PI/2;item.castShadow=false}
  ring(2.25,.018,0x717a7a);ring(2.34,.01,0x4d5d64);
  for(let tick=0;tick<60;tick++){const angle=tick*Math.PI/30;box(scene,.018,.01,tick%5===0?.17:.07,tick%15===0?amber:dark,Math.sin(angle)*2.38,.01,Math.cos(angle)*2.38).rotation.y=angle}
  cyl(scene,1.42,1.55,.22,black,0,.12,0);cyl(scene,1.3,1.40,.11,metal,0,.28,0);cyl(scene,1.22,1.31,.46,dark,0,.55,0);cyl(scene,1.31,1.31,.045,amber,0,.78,0);cyl(scene,1.35,1.35,.12,black,0,.86,0);cyl(scene,1.26,1.33,.07,metal,0,.95,0);cyl(scene,.51,.78,.35,dark,0,1.14,0);cyl(scene,.49,.52,.22,metal,0,1.39,0);
  for(let index=0;index<32;index++){const angle=index*Math.PI/16;box(scene,.035,.34,.035,metal,Math.cos(angle)*1.27,.53,Math.sin(angle)*1.27)}
  const bus=new THREE.Group();scene.add(bus);bus.position.y=2.01;
  box(bus,1.52,1.18,1.48,gold,0,.06,0);box(bus,1.62,.11,1.58,metal,0,-.53,0);box(bus,1.62,.11,1.58,cream,0,.68,0);
  for(const side of [-1,1]){for(const depth of [-1,1])box(bus,.08,1.20,.08,metal,side*.77,.06,depth*.75);box(bus,1.22,.79,.04,dark,0,.11,side*.755);for(let row=0;row<9;row++)box(bus,1.13,.037,.055,metal,0,-.21+row*.08,side*.79)}
  box(bus,.50,.36,.08,gold,.34,-.21,.84);box(bus,.34,.15,.02,cream,.34,-.21,.89);
  cyl(bus,.17,.21,.32,dark,-.13,.88,.07);const dish=new THREE.Group();dish.position.set(-.13,1.01,.07);dish.rotation.z=-.43;dish.rotation.x=.34;bus.add(dish);
  const dishMat=mat(0xd7dcd8,.45);dishMat.side=THREE.DoubleSide;mesh(dish,new THREE.LatheGeometry([new THREE.Vector2(.01,0),new THREE.Vector2(.23,.035),new THREE.Vector2(.43,.13),new THREE.Vector2(.55,.23)],48),dishMat,0,0,0);cyl(dish,.02,.03,.4,metal,0,.22,0);cyl(dish,.055,.04,.09,amber,0,.44,0);
  cyl(bus,.014,.022,.76,metal,.61,1.11,-.53);cyl(bus,.03,.03,.09,amber,.61,1.51,-.53);
  function cells(right){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=640;const ctx=canvas.getContext('2d');ctx.fillStyle='#96a1ad';ctx.fillRect(0,0,512,640);
    for(let col=0;col<4;col++)for(let row=0;row<7;row++){const x=col*128+2,y=row*91.43+2,w=124,h=87;ctx.fillStyle=`hsl(${right?213:220}, ${45+(row*5+col*3)%15}%, ${24+(row*7+col*5)%11}%)`;ctx.beginPath();ctx.moveTo(x+6,y);ctx.lineTo(x+w-6,y);ctx.lineTo(x+w,y+6);ctx.lineTo(x+w,y+h-6);ctx.lineTo(x+w-6,y+h);ctx.lineTo(x+6,y+h);ctx.lineTo(x,y+h-6);ctx.lineTo(x,y+6);ctx.closePath();ctx.fill();ctx.fillStyle='#ffffff30';for(let line=1;line<21;line++)ctx.fillRect(x+line*6,y+3,.8,h-6);ctx.fillStyle='#adc1db';ctx.fillRect(x+1,y+h/2,w-2,1.4)}
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();return new THREE.MeshStandardMaterial({map:tex,metalness:.28,roughness:.47})}
  const wings={};for(const sign of [-1,1]){const group=new THREE.Group();group.name=sign<0?'wing-left':'wing-right';wings[group.name]=group;scene.add(group);const panel=cells(sign>0);box(group,.65,.14,.23,metal,sign*.27,0,0);for(const depth of [-.38,.38])box(group,.50,.09,.08,gold,sign*.39,0,depth);
    for(let part=0;part<3;part++){const x=sign*(1.36+part*1.65);box(group,1.60,.10,1.96,metal,x,0,0);const face=mesh(group,new THREE.PlaneGeometry(1.53,1.88),panel,x,.052,0);face.rotation.x=-Math.PI/2;for(const depth of [-.95,.95])box(group,1.58,.055,.038,cream,x,.062,depth);for(const depth of [-.65,.65])box(group,.13,.09,.19,gold,x+sign*.81,0,depth)}
  }
  const resize=()=>{const {width,height}=stage.getBoundingClientRect();const ratio=width/height;const half=Math.max(2.95,6.85/ratio);Object.assign(camera,{left:-half*ratio,right:half*ratio,top:half,bottom:-half});camera.updateProjectionMatrix();renderer.setSize(width,height,false);dirty=true};new ResizeObserver(resize).observe(stage);resize();
  const markers=Object.keys(wings).map((name,index)=>{const label=document.createElement('div');label.className='wing-marker';label.textContent=name;stage.append(label);return {label,name,anchor:new THREE.Vector3((index?1:-1)*3.1,.05,.98)}});
  const projected=new THREE.Vector3();
  return {wings,resetView,invalidate(name){selection=name;dirty=true},render(){controls.update();if(!dirty)return;renderer.render(scene,camera);for(const {label,name,anchor} of markers){projected.copy(anchor).applyMatrix4(wings[name].matrixWorld).project(camera);label.style.left=`${(1+projected.x)*50}%`;label.style.top=`calc(${(1-projected.y)*50}% + 22px)`;label.classList.toggle('selected',selection===name)}dirty=false}};
}
