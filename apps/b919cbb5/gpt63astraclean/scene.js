import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const up = new THREE.Vector3(0,1,0);
const metal = color => new THREE.MeshPhongMaterial({color,shininess:42,specular:0x555966});
const flat = color => new THREE.MeshBasicMaterial({color});
const white = metal(0xd8e1e9), silver = metal(0x8999ad), dark = metal(0x232e41), black = metal(0x091122);
const gold = metal(0xd58a27), copper = metal(0x814919), bright = flat(0x83efff);
function place(parent,object,xPos=0,yPos=0,zPos=0) {
  parent.add(object);
  object.position.set(xPos,yPos,zPos);
  return object;
}
function mesh(parent,geometry,material,...position) {
  return place(parent,new THREE.Mesh(geometry,material),...position);
}
function box(parent,material,width,height,depth,xPos,yPos,zPos,radius=0) {
  const shape = radius ? new RoundedBoxGeometry(width,height,depth,1,radius) : new THREE.BoxGeometry(width,height,depth);
  return mesh(parent,shape,material,xPos,yPos,zPos);
}
function disc(parent,material,radius,height,xPos,yPos,zPos,base=radius) {
  return mesh(parent,new THREE.CylinderGeometry(radius,base,height,48),material,xPos,yPos,zPos);
}
function rod(parent,material,start,end,radius) {
  const from = new THREE.Vector3(...start), to = new THREE.Vector3(...end);
  const axis = to.clone().sub(from);
  const beam = mesh(parent,new THREE.CylinderGeometry(radius,radius,axis.length(),10),material);
  beam.position.lerpVectors(from,to,0.5);
  beam.quaternion.setFromUnitVectors(up,axis.normalize());
}
function ground(scene) {
  const plane = mesh(scene,new THREE.PlaneGeometry(200,200),new THREE.ShaderMaterial({
    vertexShader:`varying vec2 point;
      void main(){point=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 point;
      void main(){
        float radius=length(point);
        vec2 lines=abs(fract(point-.5)-.5)/max(fwidth(point),vec2(.0001));
        float grid=1.-min(min(lines.x,lines.y),1.);
        float fade=exp(-radius*.085);
        vec3 base=mix(vec3(.051,.078,.132),vec3(.145,.207,.302),fade);
        base+=grid*fade*vec3(.105,.138,.176);
        base*=.43+.57*smoothstep(1.3,2.4,radius);
        gl_FragColor=vec4(base,1.);
      }`
  }));
  plane.rotation.x = -Math.PI/2;
  const ink = flat(0x405775);
  for(const radius of [2.4,3.8,4.05]) {
    mesh(scene,new THREE.RingGeometry(radius,radius+.014,160),ink,0,.01,0).rotation.x = -Math.PI/2;
  }
  const ticks = [];
  for(let index=0;index<120;index++) {
    const angle = index*Math.PI/60;
    for(const radius of [3.83,index%5 ? 3.91 : 4.04]) ticks.push(radius*Math.cos(angle),.015,radius*Math.sin(angle));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(ticks,3));
  scene.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x5a7397})));
}
function pedestal(scene) {
  for(const [material,radius,height,level,base] of [
    [black,1.52,.13,.07],[dark,1.46,.16,.2,1.52],[silver,1.42,.06,.3],
    [dark,1.17,.23,.44,1.32],[black,1.12,.1,.59],[bright,1.1,.035,.65],
    [dark,1.13,.14,.735],[silver,.91,.08,.84,1.06],[dark,.83,.68,1.19],
    [black,.94,.13,1.53],[silver,1,.09,1.64],[dark,1.03,.18,1.76]
  ]) disc(scene,material,radius,height,0,level,0,base);
  for(let index=0;index<16;index++) {
    const support = place(scene,new THREE.Group());
    support.rotation.y = index*Math.PI/8;
    box(support,silver,.085,.58,.04,0,1.18,.83);
    disc(support,white,.04,.04,0,.34,1.37);
  }
}
function satellite(scene) {
  const bus = place(scene,new THREE.Group(),0,2.8,0);
  box(bus,dark,2.08,1.92,1.91,0,0,0,.14);
  box(bus,gold,2.13,1.64,1.94,0,0,0,.09);
  for(const side of [-1,1]) {
    box(bus,white,2.19,.13,2.02,0,side*.857,0,.05);
    box(bus,silver,1.62,1.52,.09,0,0,side*.99,.06);
    box(bus,white,1.51,1.42,.08,0,0,side*1.04,.05);
    box(bus,dark,.08,1.56,2,side*.85,0,0);
    box(bus,dark,.08,1.68,1.22,side*1.06,0,0);
    for(const edge of [-1,1]) {
      box(bus,silver,.11,1.67,.1,side*1.025,0,edge*.927,.02);
      for(let index=0;index<10;index++) box(bus,copper,.21,.019,.34,side*.98,index*.15-.67,edge*.805);
      for(const depth of [-.7,0,.7]) disc(bus,dark,.034,.03,side*.91,.93,depth);
    }
    for(const level of [-.6,0,.6]) disc(bus,dark,.032,.03,side*.654,level,1.085).rotation.x=Math.PI/2;
  }
  box(bus,dark,1.13,.3,.06,0,-.415,1.09,.025);
  for(let index=0;index<11;index++) box(bus,silver,.036,.24,.055,index*.095-.48,-.41,1.135);
  box(bus,silver,.94,.78,.08,-.09,.21,1.1,.06);
  const eye = place(bus,new THREE.Group(),-.1,.21,1.14);
  eye.rotation.x = Math.PI/2;
  for(const [material,radius,level] of [[dark,.36,.04],[white,.299,.12],[black,.248,.18],[metal(0x183a68),.185,.235],[flat(0x4087ba),.09,.24]]) {
    disc(eye,material,radius,.1,0,level,0);
  }
  for(let index=0;index<3;index++) box(bus,index===0?bright:dark,.088,.06,.04,.49,.42-index*.14,1.09);
  disc(bus,dark,.55,.13,0,1,0);
  disc(bus,silver,.35,.37,0,1.17,0);
  const dish = place(bus,new THREE.Group(),0,1.29,0);
  dish.quaternion.setFromUnitVectors(up,new THREE.Vector3(-.72,.8,.82).normalize());
  const profile = [];
  for(let index=0;index<=20;index++) profile.push(new THREE.Vector2(index*.047,index*index*.00082));
  const ceramic = metal(0xd3dfed);
  ceramic.side = THREE.DoubleSide;
  mesh(dish,new THREE.LatheGeometry(profile,64),ceramic);
  mesh(dish,new THREE.TorusGeometry(.94,.029,8,64),silver,0,.33,0).rotation.x = Math.PI/2;
  disc(dish,silver,.18,.1,0,.06,0);
  for(let index=0;index<3;index++) {
    const angle = index*Math.PI*2/3;
    rod(dish,dark,[.83*Math.cos(angle),.26,.83*Math.sin(angle)],[0,.86,0],.017);
  }
  disc(dish,gold,.107,.24,0,.88,0);
  disc(dish,black,.112,.05,0,1,0);
  for(const side of [-1,1]) {
    disc(bus,dark,.08,.15,side*.86,1,-.68);
    disc(bus,white,.016,.69,side*.86,1.4,-.68);
    disc(bus,gold,.04,.09,side*.86,1.76,-.68);
  }
}
function solarCells(right) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1152;
  const paint = canvas.getContext('2d');
  paint.fillStyle='#06133b';
  paint.fillRect(0,0,768,1152);
  for(let row=0;row<12;row++) {
    for(let col=0;col<8;col++) {
      paint.save();
      paint.translate(col*96,row*96);
      const tone = 32 + Math.sin(col*12+row*23)*4 + row*.55;
      const hue = right ? 234 : 221;
      const gradient=paint.createLinearGradient(0,0,92,96);
      gradient.addColorStop(0,`hsl(${hue},78%,${tone+11}%)`);
      gradient.addColorStop(1,`hsl(${hue},82%,${tone-7}%)`);
      paint.fillStyle=gradient;
      paint.beginPath();
      for(const point of [[9,2],[87,2],[94,9],[94,87],[87,94],[9,94],[2,87],[2,9]]) paint.lineTo(...point);
      paint.closePath();
      paint.fill();
      paint.fillStyle='#b8d7ff42';
      for(let line=6;line<94;line+=6) paint.fillRect(line,5,1,86);
      paint.fillStyle='#d5e6ffad';
      paint.fillRect(0,0,96,row%4?2:5);
      paint.fillRect(0,0,col%4?2:5,96);
      paint.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshPhongMaterial({map:texture,specular:0x243674,shininess:15});
}
function wing(scene,name,side) {
  const root = place(scene,new THREE.Group());
  root.name = name;
  const cells = solarCells(side===1);
  box(root,dark,.52,.24,.55,side*.22,0,0);
  for(const edge of [-1,1]) {
    rod(root,gold,[side*.19,0,edge*.14],[side*.79,0,edge*1.08],.058);
    rod(root,silver,[side*.21,0,edge*.16],[side*.82,0,edge*.16],.045);
    disc(root,gold,.126,.22,side*.31,0,edge*.33).rotation.x=Math.PI/2;
  }
  for(let index=0;index<3;index++) {
    const center = side*(1.59+index*1.74);
    box(root,white,1.68,.105,2.78,center,0,0,.024);
    box(root,black,1.59,.12,2.68,center,0,0);
    for(const edge of [-1,1]) {
      const panel = mesh(root,new THREE.PlaneGeometry(1.55,2.64),cells,center,edge*.062,0);
      panel.rotation.x=-edge*Math.PI/2;
      box(root,silver,1.68,.125,.035,center,0,edge*1.36);
      if(index<2) box(root,gold,.15,.145,.27,center+side*.87,0,edge*.92,.022);
    }
  }
  const border = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(5.24,.15,2.87)),new THREE.LineBasicMaterial({color:0x54d9ff}));
  place(root,border,side*3.33,0,0);
  return {root,border,anchor:new THREE.Vector3(side*3.5,.1,-1.05)};
}
export function createScene(names,tags) {
  const view = document.querySelector('#viewport');
  const renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1422);
  const camera = new THREE.PerspectiveCamera(32,1,.1,160);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.minDistance=2;
  controls.maxDistance=65;
  controls.maxPolarAngle=Math.PI*.495;
  scene.add(new THREE.HemisphereLight(0xe4eeff,0x849ec9,1.55));
  place(scene,new THREE.DirectionalLight(0xfff3dd,2.15),-5,10,6);
  place(scene,new THREE.DirectionalLight(0xbdd9ff,1.35),5,4,-5);
  ground(scene);
  pedestal(scene);
  satellite(scene);
  const wings = names.map((name,index)=>wing(scene,name,index?1:-1));
  const context = document.querySelector('#axes').getContext('2d');
  context.scale(2,2);
  function axes() {
    context.clearRect(0,0,78,78);
    context.font='bold 11px Arial';
    context.textAlign='center';
    context.textBaseline='middle';
    const inverse = camera.quaternion.clone().invert();
    ['#ff6c7d','#54e4a0','#62aaff'].forEach((color,index)=>{
      const point = new THREE.Vector3().setComponent(index,1).applyQuaternion(inverse);
      context.strokeStyle=context.fillStyle=color;
      context.lineWidth=2;
      context.beginPath();
      context.moveTo(39,39);
      context.lineTo(39+point.x*24,39-point.y*24);
      context.stroke();
      context.fillText('XYZ'[index],39+point.x*33,39-point.y*33);
    });
  }
  function draw() {
    renderer.render(scene,camera);
    axes();
    tags.forEach((tag,index)=>{
      const {root,anchor}=wings[index];
      const projected = root.localToWorld(anchor.clone()).project(camera);
      tag.style.left = `${50+projected.x*50}%`;
      tag.style.top = `${50-projected.y*50}%`;
      tag.style.visibility = Math.abs(projected.z)>1?'hidden':'visible';
    });
  }
  function resize() {
    const width=view.clientWidth, height=view.clientHeight;
    renderer.setSize(width,height);
    camera.aspect=width/height;
    camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.max(8.9,16.3/camera.aspect)/46));
    camera.updateProjectionMatrix();
    draw();
  }
  function fit() {
    controls.target.set(.37,2.52,0);
    camera.position.set(.39,.64,1).setLength(23).add(controls.target);
    controls.update();
    resize();
  }
  controls.addEventListener('change',draw);
  new ResizeObserver(resize).observe(view);
  document.querySelector('#fit').onclick=fit;
  for(const [action,factor] of [['plus',.84],['minus',1/.84]]) {
    document.querySelector(`[data-icon=${action}]`).onclick=()=>{
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
    };
  }
  document.querySelector('#fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():view.requestFullscreen();
  return {fit,update(poses,selected){
    wings.forEach(({root,border},index)=>{
      const pose=poses[index];
      root.position.fromArray(pose);
      root.rotation.set(...pose.slice(3,6).map(THREE.MathUtils.degToRad),'YXZ');
      root.scale.setScalar(pose[6]);
      border.visible=index===selected;
    });
    draw();
  }};
}
