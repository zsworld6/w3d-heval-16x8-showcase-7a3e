import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';

export const initial={version:1,elements:[node('floor','floor'),node('walls','walls'),node('display','group',-1,0, [node('plinth','plinth'),node('panel','panel')]),node('bench','bench',3.1,1.75)]};
function node(id,type,x=0,z=0,children=[]){return {id,type,x,z,rotation:0,visible:true,children}}
export const names={floor:'Gallery floor',walls:'Gallery walls',display:'Plinth & panel group',plinth:'Display plinth',panel:'Exhibit panel',bench:'Gallery bench'};
const sizes={floor:[12,8.4],walls:[12,8.4],bench:[3.05,.94],plinth:[2.9,1.62],panel:[2.26,.24]};
export function validate(data){
 const fail=msg=>{throw Error(msg)};
 if(!data||data.version!==1||!Array.isArray(data.elements))fail('Invalid layout format or version.');
 function walk(list,expected,parent){
  if(!Array.isArray(list)||list.length!==expected.length)fail('Invalid element hierarchy.');
  for(const ref of expected){const item=list.find(entry=>entry?.id===ref.id);if(!item||item.type!==ref.type)fail('Invalid element hierarchy or type.');
   if(Object.keys(item).some(key=>!Object.hasOwn(ref,key)))fail('Unexpected element property.');
   if(![item.x,item.z,item.rotation].every(Number.isFinite)||typeof item.visible!=='boolean')fail('Invalid transform or visibility value.');
   if(Math.abs(item.rotation)>180)fail('Rotation must be between −180° and 180°.');
   const angle=parent.angle+item.rotation*Math.PI/180, cx=parent.x+Math.cos(parent.angle)*item.x+Math.sin(parent.angle)*item.z,cz=parent.z-Math.sin(parent.angle)*item.x+Math.cos(parent.angle)*item.z;
   const size=sizes[item.id]||[0,0];const halfX=(Math.abs(Math.cos(angle))*size[0]+Math.abs(Math.sin(angle))*size[1])/2,halfZ=(Math.abs(Math.sin(angle))*size[0]+Math.abs(Math.cos(angle))*size[1])/2;
   if(Math.abs(cx)+halfX>6.000001||Math.abs(cz)+halfZ>4.200001)fail(`${names[item.id]} would extend beyond the room bounds.`);
   walk(item.children,ref.children,{x:cx,z:cz,angle});
  }
 }
 walk(data.elements,initial.elements,{x:0,z:0,angle:0});return data;
}

export function createGallery(stage,onPick){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;stage.prepend(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xe8edf2);scene.fog=new THREE.FogExp2(0xe8edf2,.008);
 const camera=new THREE.PerspectiveCamera(29,1,.1,180), controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.49;controls.minDistance=1.4;controls.maxDistance=60;controls.target.set(0,1,0);
 scene.add(new THREE.HemisphereLight(0xfffaf3,0xa5adb4,2));const sun=new THREE.DirectionalLight(0xfff6e7,2.35);sun.position.set(-1,13,9);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.5,far:40});sun.shadow.bias=-.00035;sun.shadow.normalBias=.014;sun.shadow.radius=3;scene.add(sun);
 const objects={};function group(id,parent=scene){const obj=new THREE.Group();obj.userData.id=id;objects[id]=obj;parent.add(obj);return obj}
 function box(parent,w,h,d,x,y,z,color,texture=null){const material=new THREE.MeshStandardMaterial({color,roughness:.88,map:texture});const obj=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);obj.position.set(x,y,z);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj}
 const base=box(scene,300,.1,300,0,-.55,0,0xd1d9e2);base.castShadow=false;const grid=new THREE.GridHelper(160,160,0xbac5d1,0xc2ccd7);grid.position.y=-.497;grid.material.transparent=true;grid.material.opacity=.55;scene.add(grid);
 const floor=group('floor');box(floor,11.88,.12,8.28,0,-.394,0,0x98989a);box(floor,12,.33,8.4,0,-.165,0,0xd8cdb9);
 for(let col=0;col<8;col++)for(let row=0;row<6;row++){const tone=[0xe6ddcd,0xe2d9ca,0xe9e0d1,0xe5dbcb][(col*7+row*3)%4];box(floor,1.488,.022,1.387,-5.25+1.5*col,.004,-3.5+1.4*row,tone)}
 const walls=group('walls');box(walls,12,3.48,.18,0,1.75,-4.11,0xece7dd);box(walls,.18,3.48,8.22,-5.91,1.75,.09,0xe8e4da);box(walls,11.82,.13,.06,.09,.09,-4,0xc5c0b6);box(walls,.06,.13,8.2,-5.8,.09,.1,0xc5c0b6);
 function texture(width,height,draw){const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');draw(ctx,width,height);const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tex}
 function artwork(kind){return texture(400,500,ctx=>{const rect=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)},circle=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill()};rect(0,0,400,500,'#f3e9d5');ctx.save();ctx.beginPath();ctx.rect(24,26,352,448);ctx.clip();if(kind===0){circle(205,158,132,'#c75e3d');rect(22,250,356,225,'#dfc59b');for(let line=0;line<10;line++){ctx.strokeStyle='#2d3a40';ctx.lineWidth=10;ctx.beginPath();ctx.arc(14,551,110+line*16,Math.PI,Math.PI*2);ctx.stroke()}}else if(kind===1){rect(24,26,352,448,'#adc4d1');circle(226,237,154,'#284c75');rect(72,237,308,240,'#284c75');circle(226,238,88,'#e4ded1');rect(138,238,176,250,'#e4ded1');circle(98,90,43,'#e5c695')}else if(kind===2){rect(24,26,352,448,'#e1ba91');rect(24,26,165,231,'#ba6046');circle(252,274,125,'#eadaaf');rect(188,274,188,200,'#303e46');rect(24,362,165,112,'#899791')}else{rect(24,26,352,448,'#eddfc7');circle(190,218,139,'#c86942');rect(24,219,352,255,'#e0bf8b');ctx.fillStyle='#2b4555';ctx.beginPath();ctx.moveTo(-24,480);ctx.lineTo(220,181);ctx.lineTo(400,480);ctx.fill();ctx.fillStyle='#8fa2a4';ctx.beginPath();ctx.moveTo(174,480);ctx.lineTo(310,307);ctx.lineTo(416,480);ctx.fill()}ctx.restore()})}
 function frame(parent,w,h,x,y,z,angle,kind){const mount=new THREE.Group();mount.position.set(x,y,z);mount.rotation.y=angle;parent.add(mount);box(mount,w,h,.09,0,0,0,0x514539);const art=new THREE.Mesh(new THREE.PlaneGeometry(w-.08,h-.08),new THREE.MeshStandardMaterial({map:artwork(kind),roughness:.95}));art.position.z=.049;mount.add(art);return mount}
 function caption(parent,x,y,z,angle){const plate=box(parent,.32,.13,.016,x,y,z,0xf6f4ed);plate.rotation.y=angle;const line=box(plate,.22,.014,.004,0,.022,.011,0x7d7c77);line.castShadow=false}
 frame(walls,2.3,2.15,-5.75,1.97,1.17,Math.PI/2,0);caption(walls,-5.75,1.13,-.31,Math.PI/2);
 frame(walls,1.72,2.08,-1.45,1.99,-3.94,0,1);caption(walls,-.34,1.14,-3.97,0);
 frame(walls,1.72,2.08,1.20,1.99,-3.94,0,2);caption(walls,2.32,1.14,-3.97,0);
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(1.82,.94),new THREE.MeshBasicMaterial({map:texture(512,256,ctx=>{ctx.fillStyle='#4c4e4b';ctx.font='bold 108px Arial';ctx.fillText('01',12,141);ctx.font='bold 22px monospace';ctx.fillText('FORM STUDIES',16,188);ctx.fillRect(16,210,90,3)}),transparent:true}));sign.position.set(4.44,2.04,-4.009);walls.add(sign);
 const display=group('display'), plinth=group('plinth',display),panel=group('panel',display);box(plinth,2.76,.08,1.48,0,.055,0,0xa99f90);box(plinth,2.9,.78,1.62,0,.48,0,0xf3eee2);box(panel,1.77,.07,.24,0,.914,0,0x574e43);frame(panel,2.26,1.7,0,1.79,0,0,3);
 const bench=group('bench');for(const x of [-1.1,1.1]){box(bench,.18,.56,.76,x,.31,0,0x383d40);box(bench,.4,.055,.8,x,.05,0,0x33383a)}box(bench,2.77,.12,.53,0,.53,0,0x473e35);for(let slat=0;slat<5;slat++)box(bench,3.05,.13,.167,0,.655,-.374+.187*slat,[0x9a6238,0xa26c41,0x96643c][slat%3]);
 const outline=new THREE.Group();scene.add(outline);const blue=new THREE.LineBasicMaterial({color:0x396ce7});let bookmark='overview';
 function cameraView(mode){bookmark=mode;const aspect=camera.aspect;const dist=Math.max(30.7,47.8/aspect);if(mode==='overview'){camera.fov=20;controls.target.set(0,.7,0);camera.position.copy(new THREE.Vector3(.5,.43,.82).normalize().multiplyScalar(dist).add(controls.target))}else{camera.fov=62;camera.position.set(4.9,1.7,3.7);controls.target.set(-1,1.6,-1.6)}camera.updateProjectionMatrix();controls.update()}
 function resize(){camera.aspect=stage.clientWidth/stage.clientHeight;renderer.setSize(stage.clientWidth,stage.clientHeight,false);camera.updateProjectionMatrix();cameraView(bookmark)}new ResizeObserver(resize).observe(stage);resize();
 function sync(data,selected){function update(items){for(const item of items){const obj=objects[item.id];obj.position.x=item.x;obj.position.z=item.z;obj.rotation.y=THREE.MathUtils.degToRad(item.rotation);obj.visible=item.visible;update(item.children)}}update(data.elements);scene.updateMatrixWorld(true);for(const line of [...outline.children]){outline.remove(line);line.geometry.dispose()}const obj=objects[selected];const bounds=new THREE.Box3().setFromObject(obj);let visible=true;obj.traverseAncestors(parent=>{visible&&=parent.visible});if(!obj.visible||!visible)return;for(const side of [-1,1])for(const end of [-1,1]){const x=side===1?bounds.max.x+.12:bounds.min.x-.12,z=end===1?bounds.max.z+.12:bounds.min.z-.12,y=.034;const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x-side*.34,y,z),new THREE.Vector3(x,y,z),new THREE.Vector3(x,y,z-end*.34)]),blue);outline.add(line)}}
 let start;renderer.domElement.addEventListener('pointerdown',event=>{start=[event.clientX,event.clientY]});renderer.domElement.addEventListener('pointerup',event=>{if(!start||event.button!==0||Math.hypot(event.clientX-start[0],event.clientY-start[1])>4)return;const rect=stage.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);for(const hit of ray.intersectObjects(Object.values(objects),true)){let obj=hit.object,eligible=true,id;while(obj){eligible&&=obj.visible;id??=obj.userData.id;obj=obj.parent}if(eligible&&id){onPick(id);break}}});renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});return {sync,cameraView};
}
