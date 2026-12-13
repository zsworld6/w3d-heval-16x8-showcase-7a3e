import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const routes={A1:[[-75,0],[-45,0]],A2:[[-75,15],[-45,15]],A3:[[-75,-20],[-45,-20]],A4:[[-75,15],[-75,-40],[-20,-40],[-20,-10],[0,-10]],A5:[[-45,15],[-45,-35],[-30,-35],[-30,10],[0,10]],B1:[[0,10],[15,0],[56,0],[71,10]],B2:[[0,-10],[15,0],[56,0],[71,-10]]};
export const tubeIds=Object.keys(routes);
export function buildScene(stage){
  let dirty=true,lastTime,lastConfig;
  const invalidate=()=>{dirty=true};
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));stage.prepend(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','Interactive 3D machine-room topology');
  const scene=new THREE.Scene();scene.background=new THREE.Color('#101119');scene.fog=new THREE.FogExp2('#101119',.0023);
  const camera=new THREE.OrthographicCamera(-100,100,60,-60,.1,1400);
  const compact=stage.clientWidth<640;
  camera.position.copy(compact?new THREE.Vector3(182,205,150):new THREE.Vector3(92,136,213));const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(-1,3,-3);controls.enablePan=true;controls.minZoom=.45;controls.maxZoom=5;controls.maxPolarAngle=Math.PI*.465;controls.update();
  scene.add(new THREE.HemisphereLight(0xf1e7ff,0x5c536b,1.95));const light=new THREE.DirectionalLight(0xf9f3ff,2.8);light.position.set(-75,150,70);scene.add(light);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;light.castShadow=true;Object.assign(light.shadow.camera,{left:-120,right:120,top:95,bottom:-95});light.shadow.camera.updateProjectionMatrix();light.shadow.mapSize.set(2048,2048);light.shadow.normalBias=.12;controls.addEventListener('change',invalidate);
  const basic=(color,power=1)=>new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(power)});
  const solid=color=>new THREE.MeshStandardMaterial({color,roughness:.7,metalness:.23});
  function mesh(shape,material,parent,x,y,z){const obj=new THREE.Mesh(shape,material);obj.position.set(x,y,z);parent.add(obj);return obj}
  const boxGeometry=new THREE.BoxGeometry();function box(parent,x,y,z,width,height,depth,material){const obj=mesh(boxGeometry,material,parent,x,y,z);obj.scale.set(width,height,depth);return obj}
  function ring(x,y,z,radius,thick,material){const obj=mesh(new THREE.TorusGeometry(radius,thick,6,80),material,scene,x,y,z);obj.rotation.x=Math.PI/2;return obj}
  function cyl(x,y,z,radius,height,material){return mesh(new THREE.CylinderGeometry(radius,radius,height,48),material,scene,x,y,z)}
  const purple=basic('#af84ff',2.6),gold=basic('#ffb75f',2.4),iron=solid('#292633'),silver=solid('#92909f'),slate=solid('#45404f'),dark=solid('#17161f');
  const grid=new THREE.GridHelper(1100,160,0x333140,0x333140);grid.position.y=-5.3;grid.material.transparent=true;grid.material.opacity=.65;scene.add(grid);
  function plateShape(width,depth,cut){const shape=new THREE.Shape();[[cut,0],[width-cut,0],[width,cut],[width,depth-cut],[width-cut,depth],[cut,depth],[0,depth-cut],[0,cut]].forEach(([px,py],index)=>index?shape.lineTo(px,py):shape.moveTo(px,py));shape.closePath();return shape}
  function plate(x,z,width,depth,y,height,material,cut=2){const obj=mesh(new THREE.ExtrudeGeometry(plateShape(width,depth,cut),{depth:height,bevelEnabled:false}),material,scene,x-width/2,y,z+depth/2);obj.rotation.x=-Math.PI/2;return obj}
  const top=solid('#37323f'),tile=solid('#41394e'),seam=basic('#595064');
  function platform(x,width,depth,accent){plate(x,0,width-4,depth-3,-4.9,2.8,dark);plate(x,0,width,depth,-2.5,1.1,iron);plate(x,0,width,depth,-1.45,.25,accent);plate(x,0,width,depth,-1.2,1.2,top);plate(x,0,width-2,depth-2,0,.16,tile);
    for(let offset=-width/2+7;offset<width/2-1;offset+=7)box(scene,x+offset,.18,0,.10,.08,depth-3,seam);
    for(let offset=-depth/2+7;offset<depth/2-1;offset+=7)box(scene,x,.18,offset,width-3,.08,.10,seam);
    for(const side of [-1,1])for(let pos=-width/2+5;pos<width/2-3;pos+=3){box(scene,x+pos,-2,side*(depth/2+.05),1.1,.36,.24,slate)}
  }
  platform(-60,54,62,purple);platform(37,102,58,gold);
  function floorText(text,x,z,width){const canvas=document.createElement('canvas');canvas.width=768;canvas.height=80;const ctx=canvas.getContext('2d');ctx.font='bold 47px monospace';ctx.fillStyle='#c4b6cc';ctx.textBaseline='middle';ctx.fillText(text,4,42);const mat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false});const obj=mesh(new THREE.PlaneGeometry(width,width*80/768),mat,scene,x,.27,z);obj.rotation.x=-Math.PI/2}
  floorText('A / DEDICATED',-59,26,40);floorText('B / MOBILE NETWORK',35,24,55);
  const loader=new THREE.TextureLoader();const earth=loader.load('./source/v4-vue/public/3d/earth.png',invalidate);earth.colorSpace=THREE.SRGBColorSpace;
  function globe(x,z){cyl(x,.75,z,6.7,1.3,iron);ring(x,1.45,z,5.9,.18,purple);cyl(x,2,z,4.4,1.4,slate);mesh(new THREE.SphereGeometry(5.5,48,32),new THREE.MeshStandardMaterial({map:earth,color:0xba96ef,emissive:0x241233}),scene,x,8,z);const globeGrid=mesh(new THREE.SphereGeometry(5.55,18,12),new THREE.MeshBasicMaterial({color:0xc7acff,wireframe:true,transparent:true,opacity:.24}),scene,x,8,z);globeGrid.rotation.z=.12;ring(x,8,z,6.25,.12,purple).rotation.x=1.2;}
  function hub(x,z){cyl(x,.95,z,5.6,1.5,iron);cyl(x,2.05,z,5,1.1,silver);ring(x,2.68,z,4.55,.15,purple);cyl(x,2.7,z,3.5,.45,slate);for(let idx=0;idx<4;idx++){const angle=idx*Math.PI/2;box(scene,x+2*Math.cos(angle),3,z+2*Math.sin(angle),1,.18,.65,purple)}}
  function cabinet(x,z,height){const group=new THREE.Group();scene.add(group);group.position.set(x,0,z);box(group,0,1,0,9.8,1.7,9,iron);box(group,0,height/2+1.6,0,8,height,7.6,silver);box(group,0,height/2+1.6,3.9,7.15,height-.9,.28,dark);const slots=Math.floor(height/1.8);for(let idx=0;idx<slots;idx++){const y=2.7+idx*1.8;box(group,0,y,4.18,6.55,1.38,.42,slate);box(group,-.65,y+.1,4.41,3.7,.25,.12,iron);box(group,2.45,y+.1,4.42,.42,.34,.12,purple)}box(group,0,height+1.8,0,8.5,.55,8.1,slate);for(let idx=0;idx<5;idx++)box(group,0,height+2.12,-2+idx,5.6,.1,.36,iron);box(group,4.06,height/2+1.5,-1.55,.15,height-2,1.1,slate)}
  globe(-75,0);globe(-45,0);globe(0,-10);hub(-75,15);hub(-45,15);hub(0,10);cabinet(-75,-20,13);cabinet(-45,-20,13);cabinet(26,0,17);cabinet(45,0,17);
  new GLTFLoader().load('./source/v4-vue/public/com/computer.gltf',({scene:model})=>{const original=new THREE.Box3().setFromObject(model);const size=original.getSize(new THREE.Vector3());model.scale.multiplyScalar(11/size.y);const bounds=new THREE.Box3().setFromObject(model);const center=bounds.getCenter(new THREE.Vector3());model.position.set(71-center.x,.4-bounds.min.y,12-center.z);model.traverse(part=>{if(part.isMesh){part.castShadow=true;part.material.color.lerp(new THREE.Color('#9d84cc'),.32)}});scene.add(model);const clone=model.clone();clone.position.z-=20;scene.add(clone);renderer.shadowMap.needsUpdate=true;invalidate()});
  const textures={};for(const [id,coords] of Object.entries(routes)){const path=new THREE.CurvePath();coords.slice(1).forEach(([x,z],index)=>{const [lastX,lastZ]=coords[index];path.add(new THREE.LineCurve3(new THREE.Vector3(lastX,1.15,lastZ),new THREE.Vector3(x,1.15,z)))});
    const data=new Uint8Array(64*4);for(let idx=0;idx<64;idx++){const level=idx<11?1:Math.max(.13,1-(idx-10)/18);data.set([152*level,97*level,255*level,255],idx*4)}const texture=new THREE.DataTexture(data,64,1);texture.wrapS=THREE.RepeatWrapping;texture.repeat.x=path.getLength()/11;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;textures[id]=texture;mesh(new THREE.TubeGeometry(path,160,.52,8,false),new THREE.MeshBasicMaterial({map:texture,color:new THREE.Color(2.3,2.1,3.8)}),scene,0,0,0)
  }
  const beamMat=new THREE.ShaderMaterial({uniforms:{intensity:{value:1}},vertexShader:'varying float h; void main(){h=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float h;uniform float intensity;void main(){gl_FragColor=vec4(1.,.40,.09,.23*pow(1.-h,1.8)*intensity);}',side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
  const perimeter=[[-12,-27],[86,-27],[88,-25],[88,26],[86,28],[-12,28],[-14,26],[-14,-25],[-12,-27]];perimeter.slice(1).forEach(([x,z],index)=>{const [lastX,lastZ]=perimeter[index];const piece=mesh(new THREE.PlaneGeometry(Math.hypot(x-lastX,z-lastZ),12),beamMat,scene,(x+lastX)/2,6.3,(z+lastZ)/2);piece.rotation.y=-Math.atan2(z-lastZ,x-lastX)});
  const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));composer.addPass(new UnrealBloomPass(new THREE.Vector2(512,256),.55,.32,1.04));composer.addPass(new OutputPass());
  const anchors=[['label-a',-62,22,-15],['label-b',36,25,-6]].map(([id,x,y,z])=>[document.getElementById(id),new THREE.Vector3(x,y,z)]);
  for(const [index,[label]] of anchors.entries()){label.tabIndex=0;const detail=document.createElement('span');detail.className='details';detail.textContent=index?'59 machines · 5 low risk (8%)':'100 machines · 10 high risk (10%)';label.append(detail)}
  scene.traverse(obj=>{if(obj.material?.isMeshStandardMaterial){obj.receiveShadow=true;obj.castShadow=true}});renderer.shadowMap.needsUpdate=true;
  function resize(){const {clientWidth:width,clientHeight:height}=stage;const aspect=width/height;const span=Math.max(94,(compact?172:206)/aspect);camera.top=span/2;camera.bottom=-span/2;camera.right=span*aspect/2;camera.left=-camera.right;camera.updateProjectionMatrix();renderer.setSize(width,height,false);composer.setSize(width,height);invalidate()}new ResizeObserver(resize).observe(stage);resize();
  return {draw(time,config){if(!dirty&&time===lastTime&&config===lastConfig)return;lastTime=time;lastConfig=config;dirty=false;if(config)for(const {id,initialOffset,rate} of config)textures[id].offset.x=initialOffset-rate*time;beamMat.uniforms.intensity.value=.9+.15*Math.cos(time*3);for(const [label,point] of anchors){const pos=point.clone().project(camera);label.style.left=`${(pos.x+1)*50}%`;label.style.top=`${(1-pos.y)*50}%`}composer.render()},controls};
}
