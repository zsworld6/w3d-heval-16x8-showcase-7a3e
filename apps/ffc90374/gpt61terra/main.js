import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const defaults = [[0.18,0.18,0.18],[0.82,0.18,0.18],[0.82,0.82,0.18],[0.18,0.82,0.18],[0.18,0.18,0.82],[0.82,0.18,0.82],[0.82,0.82,0.82],[0.18,0.82,0.82]];
const tetrahedra = [[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
let points = defaults.map(point => [...point]);
let barycenters = [];
let links = [];
const periodic = document.querySelector('#periodic');
const visibility = { points: document.querySelector('#show-points'), tetrahedra: document.querySelector('#show-tetrahedra'), dual: document.querySelector('#show-dual') };
const select = document.querySelector('#point-select');
const inputs = ['x','y','z'].map(axis => document.querySelector(`#coord-${axis}`));
const error = document.querySelector('#error');
const viewport = document.querySelector('#viewport');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
camera.position.set(2.65, 2.15, 3.1);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.5, 0.48, 0.5);
controls.enableDamping = true;
controls.minDistance = 1.5;
controls.maxDistance = 9;
scene.add(new THREE.AmbientLight(0xffffff, 1.5));
const light = new THREE.DirectionalLight(0xffffff, 2.1); light.position.set(3, 5, 4); scene.add(light);
const root = new THREE.Group(); scene.add(root);
const pointGroup = new THREE.Group(), tetraGroup = new THREE.Group(), dualGroup = new THREE.Group();
root.add(tetraGroup, dualGroup, pointGroup);

function line(from, to, color, opacity = 1) {
  const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...to)]);
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
}
const cubeCorners = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([a,b]) => scene.add(line(cubeCorners[a],cubeCorners[b],0x819889,0.55)));
// Fine reference grid on the floor of the unit domain.
for (let index = 1; index < 10; index++) {
  const value = index / 10;
  scene.add(line([value,0,0],[value,0,1],0x789183,0.13));
  scene.add(line([0,0,value],[1,0,value],0x789183,0.13));
}
function label(text, color, position) {
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 64;
  const context = canvas.getContext('2d'); context.fillStyle = color; context.font = 'bold 28px Arial'; context.textAlign = 'center'; context.fillText(text,64,42);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:texture, transparent:true, depthTest:false})); sprite.position.set(...position); sprite.scale.set(.24,.12,1); scene.add(sprite);
}
[['X','#f0b58a',[1.13,0,0]],['Y','#bce978',[0,1.14,0]],['Z','#9ed8d2',[0,0,1.14]]].forEach(([text,color,position]) => label(text,color,position));
scene.add(line([0,0,0],[1.08,0,0],0xd79772,.8),line([0,0,0],[0,1.08,0],0xb3d97b,.8),line([0,0,0],[0,0,1.08],0x83bdbb,.8));

const sharedFaces = [];
for (let first = 0; first < tetrahedra.length; first++) for (let second = first + 1; second < tetrahedra.length; second++) {
  const face = tetrahedra[first].filter(vertex => tetrahedra[second].includes(vertex));
  if (face.length === 3) sharedFaces.push({ tetrahedra: [first, second], face });
}
const wrap = value => ((value % 1) + 1) % 1;
const minimumImage = value => value - Math.round(value);
function compute() {
  barycenters = tetrahedra.map(tetra => {
    const origin = points[tetra[0]];
    return origin.map((coordinate, axis) => {
      const sum = tetra.reduce((total, vertex) => total + (periodic.checked ? coordinate + minimumImage(points[vertex][axis] - coordinate) : points[vertex][axis]), 0) / 4;
      return periodic.checked ? wrap(sum) : sum;
    });
  });
  links = sharedFaces.map(({tetrahedra: pair, face}) => {
    const start = [...barycenters[pair[0]]];
    const end = barycenters[pair[1]].map((coordinate, axis) => periodic.checked ? start[axis] + minimumImage(coordinate - start[axis]) : coordinate);
    return { tetrahedra: [...pair], face: [...face], start, end };
  });
}
function clear(group) {
  while (group.children.length) {
    const object = group.children[0]; group.remove(object);
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach(material => material.dispose()); else object.material?.dispose();
  }
}
function rebuild() {
  compute(); [pointGroup,tetraGroup,dualGroup].forEach(clear);
  points.forEach((point,index) => {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(.021,20,16),new THREE.MeshStandardMaterial({color:0xc9f780,roughness:.35,emissive:0x334a19})); sphere.position.set(...point); pointGroup.add(sphere);
  });
  const colors = [0x9bd5ac,0x68bfa0,0x9fd2ad,0x71bda5,0xa0ce96,0x7dbb9c];
  tetrahedra.forEach((tetra,index) => {
    const vertices = tetra.map(vertex => points[vertex]);
    const positions = [0,2,1,0,1,3,0,3,2,1,2,3].flatMap(vertex => vertices[vertex]);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3)); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:colors[index],transparent:true,opacity:.14,side:THREE.DoubleSide,depthWrite:false,roughness:.8})); tetraGroup.add(mesh);
    [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]].forEach(([a,b]) => tetraGroup.add(line(vertices[a],vertices[b],0xa7d9b3,.42)));
  });
  barycenters.forEach(center => { const marker = new THREE.Mesh(new THREE.SphereGeometry(.012,16,12),new THREE.MeshBasicMaterial({color:0xf7c889})); marker.position.set(...center); dualGroup.add(marker); });
  links.forEach(link => dualGroup.add(line(link.start,link.end,0xf5bd77)));
  syncVisibility();
}
function syncVisibility() { pointGroup.visible = visibility.points.checked; tetraGroup.visible = visibility.tetrahedra.checked; dualGroup.visible = visibility.dual.checked; }
function loadPoint() { const point = points[Number(select.value)]; inputs.forEach((input,index) => input.value = point[index].toFixed(2)); error.textContent = ''; }
defaults.forEach((_,index) => { const option = document.createElement('option'); option.value = index; option.textContent = `P${index}  /  Vertex ${String(index + 1).padStart(2,'0')}`; select.appendChild(option); });
select.addEventListener('change',loadPoint);
document.querySelector('#apply').addEventListener('click',() => {
  const values = inputs.map(input => input.value.trim() === '' ? NaN : Number(input.value));
  if (values.some(value => !Number.isFinite(value) || value < 0 || value > 1)) { error.textContent = 'Enter a number from 0 to 1 for each coordinate.'; return; }
  points[Number(select.value)] = values; error.textContent = ''; rebuild();
});
periodic.addEventListener('change',rebuild);
Object.values(visibility).forEach(input => input.addEventListener('change',syncVisibility));
document.querySelector('#reset').addEventListener('click',() => { points = defaults.map(point => [...point]); periodic.checked = true; Object.values(visibility).forEach(input => input.checked = true); select.value = '0'; loadPoint(); rebuild(); });
document.querySelector('#export').addEventListener('click',() => {
  const data = { periodic: periodic.checked, points, tetrahedra, barycenters, links };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'centroid-cell-workbench.json'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
});
function resize() { const width = viewport.clientWidth, height = viewport.clientHeight; renderer.setSize(width,height,false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(viewport);
loadPoint(); rebuild(); resize();
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); }
animate();
