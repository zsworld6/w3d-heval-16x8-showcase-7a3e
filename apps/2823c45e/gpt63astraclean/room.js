import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const cyan = 0x21dfff;
const violet = 0xa680ff;
const paths = [
  [[-75,0],[-45,0]],
  [[-75,15],[-45,15]],
  [[-75,-20],[-45,-20]],
  [[-75,15],[-75,-40],[-20,-40],[-20,-10],[0,-10]],
  [[-45,15],[-45,-35],[-30,-35],[-30,10],[0,10]],
  [[0,10],[15,1],[56,1],[71,10]],
  [[0,-10],[15,-1],[56,-1],[71,-10]]
];

function basic(color, intensity = 1) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
}

function add(parent, geometry, material, left, height, depth) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(left, height, depth);
  parent.add(mesh);
  return mesh;
}

function box(parent, width, height, depth, material, left, up, front, bevel = 0) {
  const geometry = bevel ? new RoundedBoxGeometry(width, height, depth, 2, bevel) : new THREE.BoxGeometry(width,height,depth);
  return add(parent, geometry, typeof material === 'number' ? new THREE.MeshStandardMaterial({color:material}) : material, left, up, front);
}

function route(scene, points, index) {
  const color = index < 5 ? cyan : violet;
  const curve = new THREE.CurvePath();
  const vertices = points.map(([left, depth]) => new THREE.Vector3(left, 1.15, depth));
  let start = vertices[0];
  for (let point = 1; point < vertices.length; point++) {
    const end = vertices[point];
    if (point === vertices.length - 1) {
      curve.add(new THREE.LineCurve3(start, end));
    } else {
      const before = end.clone().lerp(start, 2 / start.distanceTo(end));
      const next = vertices[point + 1];
      const after = end.clone().lerp(next, 2 / next.distanceTo(end));
      curve.add(new THREE.LineCurve3(start, before));
      curve.add(new THREE.QuadraticBezierCurve3(before, end, after));
      start = after;
    }
  }
  const strip = document.createElement('canvas');
  strip.width = 256;
  strip.height = 8;
  const context = strip.getContext('2d');
  const gradient = context.createLinearGradient(0,0,256,0);
  gradient.addColorStop(0, '#101010');
  gradient.addColorStop(.38, '#181818');
  gradient.addColorStop(.81, '#fff');
  gradient.addColorStop(.93, '#fff');
  gradient.addColorStop(.94, '#101010');
  context.fillStyle = gradient;
  context.fillRect(0,0,256,8);
  const texture = new THREE.CanvasTexture(strip);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = Math.round(curve.getLength() / 8);
  const material = basic(index < 5 ? 0x57f7ff : 0xc499ff, 2);
  material.map = texture;
  const segments = Math.ceil(curve.getLength() * 2);
  const tube = add(scene,new THREE.TubeGeometry(curve,segments,.45,10),material,0,0,0);
  tube.name = `Tube ${index + 1}`;
  const sleeve = basic(color);
  sleeve.transparent = true;
  sleeve.opacity = .24;
  sleeve.depthWrite = false;
  add(scene,new THREE.TubeGeometry(curve,segments,.78,10),sleeve,0,0,0);
  return texture;
}

function border(width, depth, radius) {
  const shape = new THREE.Shape();
  const right = width / 2 - radius;
  const top = depth / 2 - radius;
  const quarter = Math.PI / 2;
  shape.absarc(right, top, radius, 0, quarter);
  shape.absarc(-right, top, radius, quarter, Math.PI);
  shape.absarc(-right, -top, radius, Math.PI, 3 * quarter);
  shape.absarc(right, -top, radius, 3 * quarter, 4 * quarter);
  return shape;
}

function platform(scene, center, width, depth, color) {
  const group = new THREE.Group();
  group.position.x = center;
  scene.add(group);
  const layer = (inset, height, thickness, material) => {
    const shape = border(width - inset,depth - inset,3);
    const slab = new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});
    add(group,slab,material,0,height,0).rotation.x = -Math.PI / 2;
  };
  layer(1,-3.7,1.3,basic(0x0b162b));
  layer(.7,-2.4,.42,basic(color,1.4));
  layer(0,-2,1.9,new THREE.MeshStandardMaterial({color:0x233555}));
  layer(0,-.1,.19,basic(color,1.5));
  layer(.56,.09,.04,basic(color === cyan ? 0x103152 : 0x22234c));
  const points = [];
  for (let left = -width/2 + 5; left < width/2; left += 5) points.push(left,.15,-depth/2+1,left,.15,depth/2-1);
  for (let front = -depth/2 + 4; front < depth/2-1; front += 5) points.push(-width/2+1,.15,front,width/2-1,.15,front);
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  group.add(new THREE.LineSegments(lines,new THREE.LineBasicMaterial({color,transparent:true,opacity:.15})));
  const stencil = document.createElement('canvas');
  stencil.width = 512;
  stencil.height = 96;
  const context = stencil.getContext('2d');
  context.fillStyle = '#fff';
  context.font = 'bold 68px monospace';
  context.textAlign = 'center';
  context.fillText(color === cyan ? 'Z O N E  0 1' : 'Z O N E  0 2',256,73);
  const ink = basic(color);
  ink.map = new THREE.CanvasTexture(stencil);
  ink.transparent = true;
  add(group,new THREE.PlaneGeometry(22,4.125),ink,0,.24,depth/2-5).rotation.x = -Math.PI/2;
  for (const sign of [-1,1]) {
    for (let tick = 0; tick < 5; tick++) {
      box(group,.6,.1,1.5,basic(color),sign*(width/2-4-tick*1.1),.2,depth/2-2.8).rotation.y = .35;
    }
  }
  return group;
}

function alertBeam(group) {
  const outline = border(100.2,56.2,3).getPoints(16);
  const vertices = [];
  for (let index = 0; index < outline.length; index++) {
    const start = outline[index];
    const end = outline[(index + 1) % outline.length];
    vertices.push(start.x,0,start.y,end.x,0,end.y,end.x,11,end.y,start.x,0,start.y,end.x,11,end.y,start.x,11,start.y);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const material = new THREE.ShaderMaterial({
    transparent:true, side:THREE.DoubleSide, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{pulse:{value:1}},
    vertexShader:`varying float fade;
      void main(){fade = 1.0-position.y/11.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying float fade; uniform float pulse;
      void main(){gl_FragColor=vec4(1.,.026,.082,fade*fade*pulse);}`
  });
  add(group,geometry,material,0,.2,0);
  return material.uniforms.pulse;
}

function base(scene, left, front, color) {
  const group = new THREE.Group();
  group.position.set(left,0,front);
  scene.add(group);
  const shadow = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 point;
      void main(){point=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 point;
      void main(){gl_FragColor=vec4(.001,.003,.009,.9*(1.-smoothstep(.2,.5,length(point))));}`
  });
  add(group,new THREE.PlaneGeometry(19,19),shadow,.6,.21,.6).rotation.x = -Math.PI/2;
  for (const [radius,height,up,tint] of [[6.2,.7,.55,0x081525],[6,.32,1.04,color],[5.7,.75,1.55,0x233958],[5.4,.1,1.96,0x0c1932]]) {
    add(group,new THREE.CylinderGeometry(radius,radius,height,48),basic(tint),0,up,0);
  }
  add(group,new THREE.TorusGeometry(5.2,.1,6,64),basic(color,2),0,2,0).rotation.x = Math.PI/2;
  return group;
}

function rack(group, color, rows) {
  const height = rows * 1.65 + 1.4;
  box(group,8.5,height,7.6,0x344968,0,2+height/2,0,.43);
  box(group,7.9,height-.7,7.8,0x070e1d,0,2+height/2,0,.16);
  const light = basic(color,2);
  for (let row = 0; row < rows; row++) {
    const up = 3.5 + row * 1.65;
    box(group,7.3,1.34,.32,0x273b57,0,up,4,.09);
    box(group,4.2,.29,.12,light,-.9,up,4.18);
    box(group,.4,.4,.13,basic(0x5effce,1.6),2.85,up,4.18);
  }
  for (const sign of [-1,1]) {
    box(group,.15,height-.9,.2,light,4*sign,2+height/2,3.8);
    box(group,.08,height-.9,.2,light,4.26*sign,2+height/2,-3);
  }
  for (let slot = -2; slot <= 2; slot++) box(group,5,.08,.36,0x0d1b32,0,height+2,slot*.85);
}

function monitor(group) {
  box(group,6,.45,3.8,0x6981a7,0,2.2,0,.2);
  box(group,1.35,4,1,0x799ac0,0,4,0);
  box(group,11,7.8,1.15,0x536d95,0,8,0,.4);
  box(group,10.6,7.4,.4,0x091323,0,8,.52,.15);
  box(group,9.7,6.35,.1,basic(0x3451b8),0,8,.76);
  for (let line = 0; line < 5; line++) {
    const width = [5,3,7,5,4][line];
    box(group,width,.24,.1,basic(line%2 ? violet : cyan),width/2-3.8,10-line,.86);
  }
  box(group,6,.28,1.6,0x87a5ce,0,2.2,3);
}

function populate(scene) {
  platform(scene,-60,50,60,cyan);
  const pulse = alertBeam(platform(scene,37,100,56,violet));
  const earth = new THREE.TextureLoader().load('./source/v4-vue/public/3d/earth.png');
  const globe = new THREE.SphereGeometry(5.35,48,32);
  for (const [left,front,color] of [[-75,0,cyan],[-45,0,cyan],[0,-10,violet]]) {
    const group = base(scene,left,front,color);
    const surface = new THREE.MeshBasicMaterial({map:earth,color:0x71dfff});
    add(group,globe,surface,0,8,0).rotation.y = left*.12;
    add(group,new THREE.SphereGeometry(5.42,20,12),new THREE.MeshBasicMaterial({color:cyan,wireframe:true,transparent:true,opacity:.19}),0,8,0);
    add(group,new THREE.TorusGeometry(5.52,.11,8,64),basic(cyan,2),0,8,0).rotation.x = .27;
  }
  for (const left of [-75,-45]) {
    rack(base(scene,left,-20,cyan),cyan,7);
    rack(base(scene,left,15,cyan),cyan,3);
  }
  rack(base(scene,0,10,violet),violet,4);
  for (const left of [26,45]) rack(base(scene,left,0,violet),violet,8);
  for (const front of [10,-10]) monitor(base(scene,71,front,violet));
  return {textures:paths.map((points,index) => route(scene,points,index)),pulse};
}

export function createRoom(canvas) {
  const renderer = new THREE.WebGLRenderer({canvas});
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070f20);
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,1200);
  const controls = new OrbitControls(camera,canvas);
  controls.minZoom = .45;
  controls.maxZoom = 5;
  controls.maxPolarAngle = Math.PI*.49;
  const key = new THREE.DirectionalLight(0xdbedff,2.2);
  key.position.set(-50,100,45);
  scene.add(key,new THREE.HemisphereLight(0xb7d2ff,0x677fd3,1.6));
  const grid = new THREE.GridHelper(1200,150,0x19304b,0x19304b);
  grid.position.y = -4;
  grid.material.transparent = true;
  grid.material.opacity = .34;
  scene.add(grid);
  const {textures,pulse} = populate(scene);
  const target = new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:2});
  const composer = new EffectComposer(renderer,target);
  composer.addPass(new RenderPass(scene,camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(512,256),.68,.45,.54));
  composer.addPass(new OutputPass());

  let portrait;
  let width, height;
  function fit() {
    controls.target.set(0,0,0);
    camera.position.set(...(portrait ? [300,450,125] : [100,270,330]));
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const vertical = width / height < 1.05;
    const scale = vertical ? Math.min(width/132,Math.max(1,height-140)/150) : Math.min(width/222,height/104);
    camera.right = width / (2*scale);
    camera.left = -camera.right;
    camera.top = height / (2*scale);
    camera.bottom = -camera.top;
    camera.setViewOffset(width,height,0,vertical ? -4 : -height*.065,width,height);
    if (portrait !== vertical) {
      portrait = vertical;
      fit();
    }
    const ratio = Math.min(devicePixelRatio,1.75);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width,height,false);
    composer.setPixelRatio(ratio);
    composer.setSize(width,height);
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  function zoom(factor) {
    camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor,controls.minZoom,controls.maxZoom);
    camera.updateProjectionMatrix();
  }
  function label(id,point,below = false) {
    const element = document.getElementById(id);
    const projected = new THREE.Vector3(...point).project(camera);
    const left = (projected.x+1)*width/2;
    const top = (1-projected.y)*height/2;
    const margin = element.offsetWidth/2+8;
    const leader = portrait ? 17 : 35;
    const bottom = below ? top+leader+element.offsetHeight : top-leader;
    element.style.left = `${THREE.MathUtils.clamp(left,margin,width-margin)}px`;
    element.style.top = `${THREE.MathUtils.clamp(bottom,element.offsetHeight+6,height-6)}px`;
    element.style.setProperty('--leader',`${leader}px`);
    element.classList.toggle('below',below);
    element.style.visibility = Math.max(Math.abs(projected.x),Math.abs(projected.y)) > 1.1 ? 'hidden' : 'visible';
  }
  function render(now) {
    pulse.value = .25+.16*Math.cos(now*Math.PI/1000);
    composer.render();
    label('dedicated',portrait ? [-69,12,-23] : [-60,12,-26]);
    label('mobile',portrait ? [74,0,26] : [38,11,-26],portrait);
  }
  return { textures,fit,zoom,render };
}
