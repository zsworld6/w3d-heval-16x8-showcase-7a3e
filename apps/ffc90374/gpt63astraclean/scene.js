import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { faces, edges } from './model.js';

const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({canvas, alpha:true, antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(24, 1, 0.01, 100);
camera.up.set(0,0,1);
const controls = new OrbitControls(camera, canvas);
controls.minDistance = 1.15;
controls.maxDistance = 14;
const distance = 4.8;
const target = new THREE.Vector3(.5,.5,.5);
const vector = values => new THREE.Vector3(...values);
const render = () => renderer.render(scene, camera);
controls.addEventListener('change', render);
controls.addEventListener('start', () => document.querySelector('#view').selectedIndex = 0);

export function orient(index) {
  const directions = [[.376,-.77,.515], [0,-1,0], [1,0,0], [0,-.0001,1]];
  controls.target.copy(target);
  camera.position.copy(vector(directions[index])).setLength(distance).add(target);
  controls.update();
}
orient(0);
export function zoom(factor) {
  camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
  controls.update();
}

new ResizeObserver(() => {
  const {clientWidth:width,clientHeight:height} = canvas;
  renderer.setSize(width,height,false);
  camera.aspect = width/height;
  const span = Math.max(1.93,1.88/camera.aspect);
  camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(span/(2*distance)));
  const lift = Math.min(1,Math.max(0,(camera.aspect-1)*4));
  camera.setViewOffset(width,height,0,height*.038*lift,width,height);
  camera.updateProjectionMatrix();
  render();
}).observe(canvas);

scene.add(new THREE.HemisphereLight(0xffffff,0xc3d3ff,1.65));
const light = new THREE.DirectionalLight(0xffffff,2.1);
light.position.set(-2,-4,6);
scene.add(light);

const sphere = new THREE.SphereGeometry(1,36,24);
const rod = new THREE.CylinderGeometry(1,1,1,12);
const up = vector([0,1,0]);
function connect(mesh, start, end, radius) {
  const delta = vector(end).sub(vector(start));
  mesh.position.fromArray(start).addScaledVector(delta,.5);
  mesh.scale.set(radius,delta.length(),radius);
  mesh.quaternion.setFromUnitVectors(up,delta.normalize());
}
function segment(start,end,radius,color) {
  const mesh = new THREE.Mesh(rod,new THREE.MeshBasicMaterial({color}));
  connect(mesh,start,end,radius);
  scene.add(mesh);
}

function billboard(size,paint) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 128;
  paint(surface.getContext('2d'));
  const map = new THREE.CanvasTexture(surface);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map,depthWrite:false,depthTest:false}));
  sprite.scale.setScalar(size);
  sprite.renderOrder = 8;
  return sprite;
}

const grid = new THREE.GridHelper(1,10,0x9caecc,0x9caecc);
grid.rotation.x = Math.PI/2;
grid.position.set(.5,.5,0);
grid.material.transparent = true;
grid.material.opacity = .39;
scene.add(grid);
const origin = [0,0,0];
const hiddenCorner = [0,1,0];
const dashed = new THREE.LineDashedMaterial({color:0x899bb8,dashSize:.018,gapSize:.012});
['#e94856','#11a36c','#2562ec'].forEach((color,axis) => {
  const unit = vector(origin).setComponent(axis,1);
  for (let side=0;side<4;side++) {
    const start = [...origin];
    start[(axis+1)%3] = side%2;
    start[(axis+2)%3] = side>>1;
    const end = vector(start).add(unit).toArray();
    if (start.join() === hiddenCorner.join() || end.join() === hiddenCorner.join()) {
      const geometry = new THREE.BufferGeometry().setFromPoints([vector(start),vector(end)]);
      scene.add(new THREE.Line(geometry,dashed).computeLineDistances());
    } else {
      segment(start,end,.00175,0x8394ae);
    }
  }
  const base = axis === 1 ? [1,0,0] : origin;
  segment(base,unit.clone().multiplyScalar(1.085).add(vector(base)).toArray(),.0031,color);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(.013,.041,20),new THREE.MeshBasicMaterial({color}));
  arrow.quaternion.setFromUnitVectors(up,unit);
  arrow.position.copy(unit).multiplyScalar(1.095).add(vector(base));
  const label = billboard(.09, context => {
    context.font = 'bold 76px sans-serif';
    context.fillStyle = color;
    context.textAlign = 'center';
    context.fillText('XYZ'[axis],64,90);
  });
  label.position.copy(unit).multiplyScalar(1.158).add(vector(base));
  scene.add(arrow,label);
});

const layers = {};
for (const name of ['points','tetrahedra','barycenters','links']) {
  layers[name] = new THREE.Group();
  scene.add(layers[name]);
}
const ring = billboard(.126, context => {
  for (const [radius,width,color] of [[43,14,'white'],[47,6,'#245aff']]) {
    context.beginPath();
    context.arc(64,64,radius,0,Math.PI*2);
    context.lineWidth = width;
    context.strokeStyle = color;
    context.stroke();
  }
});
layers.points.add(ring);

const blue = new THREE.MeshPhongMaterial({color:0x1451ed,specular:0x91c3ff,shininess:38,transparent:true});
const amber = new THREE.MeshPhongMaterial({color:0xff8708,specular:0xffe6a3,shininess:34,transparent:true});
const orange = new THREE.MeshBasicMaterial({color:0xff8011,transparent:true});
const wire = new THREE.MeshBasicMaterial({color:0x325ee9,transparent:true,opacity:.88});
const pointMeshes = [];
const centerMeshes = [];
const dualMeshes = [];
const edgeMeshes = [];
const triangles = [];

function add(layer,geometry,material,order) {
  const mesh = new THREE.Mesh(geometry,material);
  mesh.renderOrder = order;
  layer.add(mesh);
  return mesh;
}

function initialize(model) {
  for (const point of model.points) {
    const mesh = add(layers.points,sphere,blue,5);
    mesh.scale.setScalar(.032);
    pointMeshes.push(mesh);
  }
  for (const center of model.barycenters) {
    const mesh = add(layers.barycenters,sphere,amber,5);
    mesh.scale.setScalar(.021);
    centerMeshes.push(mesh);
  }
  for (const link of model.links) dualMeshes.push(add(layers.links,rod,orange,4));
  for (const pair of edges.values()) edgeMeshes.push({pair,mesh:add(layers.tetrahedra,rod,wire,2)});
  for (const {face,internal} of faces.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(9),3));
    const material = new THREE.MeshBasicMaterial({
      color:0x497bff,transparent:true,opacity:internal ? .048 : .16,
      depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true
    });
    triangles.push({face,mesh:add(layers.tetrahedra,geometry,material,1)});
  }
}

export function update(model) {
  if (!pointMeshes.length) initialize(model);
  const {points,barycenters,links} = model;
  points.forEach((point,index) => pointMeshes[index].position.fromArray(point));
  barycenters.forEach((center,index) => centerMeshes[index].position.fromArray(center));
  links.forEach(({start,end},index) => connect(dualMeshes[index],start,end,.0053));
  for (const {pair:[first,last],mesh} of edgeMeshes) connect(mesh,points[first],points[last],.0025);
  for (const {face,mesh} of triangles) {
    const attribute = mesh.geometry.attributes.position;
    face.forEach((id,index) => attribute.setXYZ(index,...points[id]));
    attribute.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }
  display();
}

export function display() {
  ring.position.copy(pointMeshes[document.querySelector('#point').selectedIndex].position);
  for (const [name,layer] of Object.entries(layers)) layer.visible = document.getElementById(name).checked;
  render();
}

export function pickPoint(select) {
  const ray = new THREE.Raycaster();
  let start;
  canvas.addEventListener('pointerdown', event => { start = [event.clientX,event.clientY]; });
  canvas.addEventListener('click', event => {
    if (!start || !layers.points.visible || Math.hypot(event.clientX-start[0],event.clientY-start[1])>4) return;
    ray.setFromCamera({x:event.offsetX/canvas.clientWidth*2-1,y:1-event.offsetY/canvas.clientHeight*2},camera);
    const [hit] = ray.intersectObjects(pointMeshes);
    if (hit) select(pointMeshes.indexOf(hit.object));
  });
}
