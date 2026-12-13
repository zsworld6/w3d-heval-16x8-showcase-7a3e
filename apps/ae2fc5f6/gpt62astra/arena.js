import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createArena(host) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  host.prepend(renderer.domElement);
  const camera=new THREE.OrthographicCamera(-10,10,6,-6,.1,150);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.enablePan=false; controls.minZoom=.6; controls.maxZoom=3;
  controls.maxPolarAngle=Math.PI*.465;controls.minPolarAngle=.15;
  function home(){camera.position.set(10,11,15);controls.target.set(0,.32,0);camera.zoom=1;camera.updateProjectionMatrix();controls.update()}
  home();document.querySelector('#camera').onclick=home;
  scene.add(new THREE.HemisphereLight(0xfaffed,0x69766c,2.1));
  const sun=new THREE.DirectionalLight(0xfff2d2,3.1);sun.position.set(-6,13,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10});sun.shadow.normalBias=.025;scene.add(sun);
  const fill=new THREE.DirectionalLight(0xcde6ff,1.3);fill.position.set(5,6,-8);scene.add(fill);
  function material(color){return new THREE.MeshStandardMaterial({color,roughness:.77,metalness:.18})}
  const graphite=material(0x343e3b),black=material(0x141c1c),steel=material(0x6d7973),ivory=material(0xe6e8d8),lime=material(0xb4df55),orange=material(0xff8520),glass=material(0x122426);
  function box(parent,width,height,depth,x,y,z,mat,round=0){const mesh=new THREE.Mesh(round?new RoundedBoxGeometry(width,height,depth,2,round):new THREE.BoxGeometry(width,height,depth),mat);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh}
  function line(points,color,opacity=1){const mesh=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points.map(point=>new THREE.Vector3(...point))),new THREE.LineBasicMaterial({color,transparent:true,opacity}));scene.add(mesh)}
  box(scene,12.85,.45,12.85,0,-.26,0,graphite,.09);
  box(scene,12.45,.1,12.45,0,-.05,0,material(0x404940));
  const lines=[];for(let index=-6;index<=6;index++){lines.push([index,.007,-6.2],[index,.007,6.2],[-6.2,.007,index],[6.2,.007,index])}line(lines,0xa1b19a,.46);
  const ticks=[];for(let x=-5;x<=5;x+=2)for(let z=-5;z<=5;z+=2)ticks.push([x-.08,.014,z],[x+.08,.014,z],[x,.014,z-.08],[x,.014,z+.08]);line(ticks,0xd3ddc7,.67);
  const dots=[];for(let x=-30;x<=30;x++)for(let z=-30;z<=30;z++)dots.push(x,-.5,z);
  const dotGeometry=new THREE.BufferGeometry();dotGeometry.setAttribute('position',new THREE.Float32BufferAttribute(dots,3));scene.add(new THREE.Points(dotGeometry,new THREE.PointsMaterial({color:0x7d9076,size:.032,transparent:true,opacity:.45})));
  const registration=[];for(let quarter=0;quarter<4;quarter++)for(let tick=0;tick<12;tick++){const start=quarter*Math.PI/2+tick*.095,end=start+.095;registration.push([1.44*Math.cos(start),.018,1.44*Math.sin(start)],[1.44*Math.cos(end),.018,1.44*Math.sin(end)])}line(registration,0xc5d6a6,.7);
  const stencil=document.createElement('canvas');stencil.width=512;stencil.height=96;const ink=stencil.getContext('2d');ink.fillStyle='#c3ceb7';ink.font='bold 66px monospace';ink.fillText('ARENA / 01',8,72);const texture=new THREE.CanvasTexture(stencil);texture.colorSpace=THREE.SRGBColorSpace;
  const decal=new THREE.Mesh(new THREE.PlaneGeometry(2.7,.5),new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:.65,depthWrite:false}));decal.rotation.x=-Math.PI/2;decal.position.set(-4.3,.022,5.45);scene.add(decal);
  for(let side=0;side<4;side++){
    const wall=new THREE.Group();wall.rotation.y=side*Math.PI/2;scene.add(wall);
    for(let panel=0;panel<6;panel++){
      const pos=-5.25+panel*2.1;
      box(wall,2.065,.39,.28,pos,.19,-6.28,graphite,.035);
      box(wall,2.04,.052,.28,pos,.4,-6.28,steel,.015);
      box(wall,1.65,.08,.025,pos,.26,-6.126,lime);
      for(const offset of [-.89,.89])box(wall,.06,.29,.02,pos+offset,.17,-6.126,black);
    }
    box(wall,.52,.53,.52,-6.24,.2,-6.24,black,.05);
    box(wall,.46,.055,.46,-6.24,.49,-6.24,lime,.02);
    for(let mark=0;mark<6;mark++){const stripe=box(wall,.14,.012,.34,-5.77+mark*.26,.018,-5.82,lime);stripe.rotation.y=-.44}
  }
  const shadowPlane=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.31}));shadowPlane.rotation.x=-Math.PI/2;shadowPlane.position.y=-.51;shadowPlane.receiveShadow=true;scene.add(shadowPlane);
  const robot=new THREE.Group();scene.add(robot);robot.scale.setScalar(1.16);
  const shell=(w,h,d,x,y,z,mat,r=.04)=>box(robot,w,h,d,x,y,z,mat,r);
  function wheel(x,y,z,radius,depth,mat){const part=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,depth,20),mat);part.rotation.z=Math.PI/2;part.position.set(x,y,z);robot.add(part);return part}
  for(const side of [-1,1]){
    shell(.38,.61,1.42,side*.66,.32,0,black,.18);
    for(const pos of [-.41,0,.41]){wheel(side*.855,.32,pos,.19,.05,graphite);wheel(side*.885,.32,pos,.087,.017,steel)}
    for(let pos=-.51;pos<=.55;pos+=.18)shell(.4,.06,.07,side*.66,.606,pos,graphite,.015);
    shell(.44,.14,1.23,side*.65,.66,0,ivory);
  }
  shell(1.2,.36,1.04,0,.58,0,graphite,.12);shell(1.27,.68,.98,0,1,0,ivory,.13);
  shell(.77,.38,.05,0,1.03,.497,graphite);for(let slot=0;slot<4;slot++)shell(.065,.21,.025,-.24+slot*.115,1.03,.53,black,.013);
  shell(.14,.1,.035,.245,1.09,.53,orange,.015);
  for(const side of [-1,1]){wheel(side*.68,1.08,0,.245,.24,graphite);shell(.3,.55,.59,side*.8,1.02,.02,orange,.085);shell(.32,.22,.43,side*.82,.72,.08,black)}
  shell(.65,.18,.62,0,1.4,0,black);shell(1.57,.93,1.14,0,1.92,0,ivory,.16);
  shell(1.37,.62,.12,0,1.94,.544,black,.115);shell(1.23,.49,.08,0,1.94,.607,glass,.1);
  const eye=new THREE.MeshBasicMaterial({color:0xb5ffdc});for(const side of [-1,1])shell(.255,.125,.026,side*.31,1.98,.659,eye,.045);
  shell(1.07,.045,.09,0,1.54,.48,steel,.015);shell(.39,.06,.64,-.36,2.391,-.04,orange,.025);
  for(let vent=0;vent<4;vent++)shell(.44,.016,.038,.31,2.393,-.22+vent*.105,graphite,.008);
  shell(.095,.41,.095,.57,2.52,-.36,graphite);shell(.16,.13,.16,.57,2.77,-.36,orange);
  const nose=new THREE.Mesh(new THREE.ConeGeometry(.23,.46,4),orange);nose.rotation.x=Math.PI/2;nose.position.set(0,.76,.77);robot.add(nose);
  const arrow=new THREE.Shape();arrow.moveTo(0,0);arrow.lineTo(-.27,.34);arrow.lineTo(0,.23);arrow.lineTo(.27,.34);arrow.closePath();const marker=new THREE.Mesh(new THREE.ShapeGeometry(arrow),new THREE.MeshBasicMaterial({color:0xc4f46c,side:THREE.DoubleSide}));marker.rotation.x=-Math.PI/2;marker.position.set(0,.025,1.5);robot.add(marker);
  function resize(){const width=host.clientWidth,height=host.clientHeight,aspect=width/height;const half=Math.max(5.95,9.75/aspect);camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();renderer.setSize(width,height,false)}
  new ResizeObserver(resize).observe(host);resize();
  renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
  return (pose,lift=0)=>{robot.position.set(pose.x,lift,pose.z);robot.rotation.y=pose.heading*Math.PI/180};
}
