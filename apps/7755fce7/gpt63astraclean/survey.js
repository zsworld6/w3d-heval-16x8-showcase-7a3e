import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const byId = id => document.getElementById(id);
const viewport = byId('viewport');
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
const canvas = renderer.domElement;
viewport.append(canvas);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const geometry = new THREE.PlaneGeometry(20, 20, 100, 100);
const material = new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false });
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.rotation.x = Math.PI / 2 + 0.3;
scene.add(terrainMesh);
const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight, new THREE.HemisphereLight(0x8899cc, 0x334455));
const sunlight = new THREE.DirectionalLight(0xfffadc, 4.1);
sunlight.position.set(-7, 2, 8);
terrainMesh.add(sunlight);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const world = (...coords) => new THREE.Vector3(...coords).applyQuaternion(terrainMesh.quaternion);
camera.up.copy(world(0, 0, 1));
camera.position.copy(world(16, -30, 26));
const controls = new OrbitControls(camera, canvas);
controls.target.copy(world(0, 0, 3.4));
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minZoom = 0.45;
controls.maxZoom = 5;
controls.update();
controls.saveState();
byId('fit').onclick = () => controls.reset();
function zoom(factor) {
  camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
  camera.updateProjectionMatrix();
}
byId('plus').onclick = () => zoom(1.25);
byId('minus').onclick = () => zoom(0.8);

const grid = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `varying vec2 ground, screenPos;
    void main(){
      ground = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      screenPos = gl_Position.xy;
    }`,
  fragmentShader: `varying vec2 ground, screenPos;
    void main(){
      vec2 distanceToLine = abs(fract(ground * .5 + .5) - .5) / fwidth(ground * .5);
      float line = 1. - min(min(distanceToLine.x, distanceToLine.y), 1.);
      float fade = 1. - smoothstep(.62, 1., max(abs(screenPos.x), abs(screenPos.y)));
      float shadow = 1. - smoothstep(0., 2.4, length(max(abs(ground - vec2(.35,-.3)) - 9.95, 0.)));
      gl_FragColor = vec4(mix(vec3(.56,.72,.83), vec3(.01,.025,.05), shadow),
                          mix(line * .17, .65, shadow) * fade);
    }`
}));
grid.position.z = 1.48;
grid.material.transparent = true;
grid.material.opacity = 0.12;
terrainMesh.add(grid);

const vertices = geometry.attributes.position;
const edges = [];
for (let index = 0; index < 100; index++) {
  edges.push(index, 100 + index * 101, 10200 - index, 10100 - index * 101);
}
const sides = new THREE.BufferGeometry();
const wall = new THREE.BufferAttribute(new Float32Array(edges.length * 6), 3);
const triangles = [];
edges.forEach((vertex, index) => {
  const top = 2 * index;
  const next = index < edges.length - 4 ? top + 8 : (top + 2) % 8;
  wall.setXYZ(top, vertices.getX(vertex), vertices.getY(vertex), 4);
  wall.setXYZ(top + 1, vertices.getX(vertex), vertices.getY(vertex), 1.5);
  triangles.push(top, next, top + 1, next, next + 1, top + 1);
});
sides.setAttribute('position', wall);
sides.setIndex(triangles);
terrainMesh.add(new THREE.Mesh(sides, new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `varying vec3 local;
    void main(){ local = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `varying vec3 local;
    void main(){
      float layer = local.z + 0.06*sin(local.x + local.y);
      float stripe = 0.035*sin(layer*26.) + 0.025*sin(layer*43.);
      vec3 soil = mix(vec3(.09,.15,.16), vec3(.32,.39,.18), smoothstep(1.4,4.3,layer));
      gl_FragColor = vec4((soil + stripe) * (local.x > 9.999 ? .67 : 1.), 1.);
    }`
})));

let controlledTime = 0;
let paused = false;
window.noise.seed(4207);
function sampleHeight(x, y) {
  let amplitude = 2;
  let frequency = 0.05;
  let sum = 0;
  for (let octave = 0; octave < 5; octave++) {
    sum += Math.abs(amplitude * window.noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, controlledTime * 0.2));
    amplitude *= 0.5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(sum * 4) + 1.5, 0.2);
}

const markerGroup = new THREE.Group();
terrainMesh.add(markerGroup);
const initial = [[-5, 1], [2, 5], [4, -4]];
const offset = 0.15;
const minSeparation = 1.5;
const mint = '#68e6bd';
const dark = '#0c1820';
let selected = 0;

function badge(number, active) {
  const label = document.createElement('canvas');
  label.width = label.height = 128;
  const context = label.getContext('2d');
  context.beginPath();
  context.arc(64, 64, 58, 0, Math.PI * 2);
  context.fillStyle = active ? mint : '#ffffff';
  context.fill();
  context.strokeStyle = dark;
  context.lineWidth = 8;
  context.stroke();
  context.fillStyle = dark;
  context.font = 'bold 53px Arial';
  context.textAlign = 'center';
  context.fillText(number, 64, 83);
  const map = new THREE.CanvasTexture(label);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const posts = initial.map(([x, y], index) => {
  const post = new THREE.Group();
  post.name = `survey-${index + 1}`;
  post.position.set(x, y, 0);
  markerGroup.add(post);
  function part(shape, color, height) {
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color }));
    mesh.position.z = height;
    post.add(mesh);
    return mesh;
  }
  part(new THREE.CylinderGeometry(.085, .085, 2.6, 16), dark, .8).rotation.x = Math.PI / 2;
  part(new THREE.CylinderGeometry(.092, .092, 1.33, 16), 'white', 1.05).rotation.x = Math.PI / 2;
  part(new THREE.SphereGeometry(.24), dark, 0);
  const rim = part(new THREE.TorusGeometry(.24, .065, 12, 40), 'white', .1);
  const ring = part(new THREE.TorusGeometry(.64, .055, 12, 64), mint, .18);
  ring.material.depthTest = false;
  ring.renderOrder = 1;
  const number = `0${index + 1}`;
  const maps = [badge(number, false), badge(number, true)];
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: maps[0] }));
  sprite.position.z = 2.25;
  post.add(sprite);
  const button = document.createElement('button');
  button.innerHTML = `<strong>${number}</strong>${post.name}<span></span>`;
  button.onclick = () => select(index);
  byId('posts').append(button);
  return { post, button, ring, rim, sprite, maps };
});

function resize() {
  const {clientWidth: width, clientHeight: height} = viewport;
  renderer.setSize(width, height);
  const units = Math.max(30 / width, 23 / height);
  camera.right = width * units / 2;
  camera.top = height * units / 2;
  camera.left = -camera.right;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  posts.forEach(({sprite, ring}) => sprite.scale.setScalar(Math.max(1.15, 27 * units) * (ring.visible ? 1.16 : 1)));
}
new ResizeObserver(resize).observe(viewport);

function updatePost({post}) {
  const {x, y} = post.position;
  post.position.z = sampleHeight(x, y) + offset;
}
function refresh() {
  for (let index = 0; index < vertices.count; index++) {
    vertices.setZ(index, sampleHeight(vertices.getX(index), vertices.getY(index)));
  }
  vertices.needsUpdate = true;
  geometry.computeVertexNormals();
  edges.forEach((vertex, index) => wall.setZ(index * 2, vertices.getZ(vertex)));
  wall.needsUpdate = true;
  posts.forEach(updatePost);
  byId('elapsed').value = controlledTime.toFixed(2);
}
function select(index) {
  selected = index;
  posts.forEach(({post, button, ring, rim, sprite, maps}, current) => {
    const active = current === selected;
    ring.visible = active;
    rim.material.color.set(active ? mint : 'white');
    sprite.material.map = maps[Number(active)];
    button.setAttribute('aria-pressed', active);
    const {x, y} = post.position;
    button.querySelector('span').textContent = `(${x}, ${y})`;
    if (active) {
      byId('x').value = x;
      byId('y').value = y;
    }
  });
  byId('moveForm').querySelector('p').textContent = '';
  resize();
}

const raycaster = new THREE.Raycaster();
let start;
canvas.addEventListener('pointerdown', event => { start = event; });
canvas.addEventListener('pointerup', event => {
  if (!start || event.button !== 0 || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 5) return;
  const bounds = canvas.getBoundingClientRect();
  raycaster.setFromCamera({
    x: (event.clientX - bounds.left) / bounds.width * 2 - 1,
    y: 1 - (event.clientY - bounds.top) / bounds.height * 2
  }, camera);
  const hit = raycaster.intersectObject(markerGroup).find(hit => hit.object.visible);
  if (hit) select(markerGroup.children.indexOf(hit.object.parent));
});

byId('moveForm').onsubmit = event => {
  event.preventDefault();
  const error = event.target.querySelector('p');
  const x = byId('x').valueAsNumber;
  const y = byId('y').valueAsNumber;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    error.textContent = 'Enter a number for both X and Y.';
  } else if (Math.abs(x) > 10 || Math.abs(y) > 10) {
    error.textContent = 'X and Y must each be between −10 and 10.';
  } else if (posts.some(({post}, index) => index !== selected &&
    Math.hypot(post.position.x - x, post.position.y - y) < minSeparation)) {
    error.textContent = `Keep posts at least ${minSeparation} units apart.`;
  } else {
    posts[selected].post.position.set(x, y, 0);
    updatePost(posts[selected]);
    select(selected);
    draw();
  }
};

let previous;
function setPaused(value) {
  paused = value;
  previous = performance.now();
  byId('toggle').querySelector('span').textContent = paused ? 'Resume' : 'Pause';
  byId('toggle').querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
  byId('status').textContent = paused ? 'Paused' : 'Live';
  byId('status').classList.toggle('paused', paused);
}
byId('toggle').onclick = () => setPaused(!paused);
function setTime(value) {
  controlledTime = value;
  previous = performance.now();
  byId('timeForm').querySelector('p').textContent = '';
  refresh();
  draw();
}
byId('timeForm').onsubmit = event => {
  event.preventDefault();
  const value = byId('time').valueAsNumber;
  if (!Number.isFinite(value) || value < 0) {
    event.target.querySelector('p').textContent = 'Enter a non-negative time in seconds.';
    return;
  }
  setTime(value);
};
function reset() {
  initial.forEach(([x, y], index) => posts[index].post.position.set(x, y, 0));
  select(0);
  byId('time').value = 0;
  setPaused(false);
  setTime(0);
}
byId('reset').onclick = reset;

window.terrainSurvey = {
  scene, terrainMesh, markerGroup, sampleHeight,
  getState: () => ({
    controlledTime, paused, selectedId: posts[selected].post.name, minSeparation, offset,
    posts: posts.map(({post}) => ({ id: post.name, ...post.position }))
  })
};

const north = world(0, 1, 0);
function draw() {
  controls.update();
  renderer.render(scene, camera);
  const direction = north.clone().transformDirection(camera.matrixWorldInverse);
  byId('compass').style.transform = `rotate(${Math.atan2(direction.x, direction.y)}rad)`;
}
function animate() {
  const now = performance.now();
  if (!paused) {
    controlledTime += (now - previous) / 1000;
    refresh();
  }
  previous = now;
  draw();
  requestAnimationFrame(animate);
}
reset();
requestAnimationFrame(animate);
