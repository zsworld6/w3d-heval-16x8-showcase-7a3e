import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { generate } from './terrain.js';

const select = selector => document.querySelector(selector);
const canvas = select('#scene');
const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-100,100,100,-100,.1,1000);
const controls = new OrbitControls(camera,canvas);
controls.minZoom = .5;
controls.maxZoom = 6;
controls.maxPolarAngle = Math.PI * .48;
const sun = new THREE.DirectionalLight(0xfffdf2,2.4);
sun.position.set(-80,95,35);
scene.add(sun,new THREE.HemisphereLight(0xe4f6ff,0x88b6eb,1.85));

const marker = new THREE.Group();
for (const [radius,color] of [[1,0xffffff],[.65,0xff661e]]) {
  const dot = new THREE.Mesh(new THREE.CircleGeometry(radius,40),new THREE.MeshBasicMaterial({color,transparent:true,depthTest:false}));
  dot.renderOrder = radius === 1 ? 5 : 6;
  marker.add(dot);
}
scene.add(marker);
let model;
let pendingFrame;

function render() {
  if (!pendingFrame) pendingFrame = requestAnimationFrame(draw);
}

function draw() {
  pendingFrame = null;
  const angle = controls.getAzimuthalAngle();
  select('#compass').style.transform = `rotate(${angle}rad)`;
  select('#compass').style.setProperty('--reverse',`${-angle}rad`);
  marker.quaternion.copy(camera.quaternion);
  marker.scale.setScalar(16 * camera.right / (canvas.clientWidth * camera.zoom));
  renderer.render(scene,camera);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  renderer.setSize(width,height,false);
  const units = Math.max(140 / (width * (width < 550 ? .94 : .88)),(75 + model.depth * .85)/(height * .76));
  camera.right = width * units / 2;
  camera.left = -camera.right;
  camera.top = height * units / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  render();
}

function fit() {
  controls.target.set(0,-model.depth/2,0);
  camera.position.set(105,128,172).add(controls.target);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.update();
  render();
}

function zoom(factor) {
  camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor,controls.minZoom,controls.maxZoom);
  camera.updateProjectionMatrix();
  render();
}

select('#plus').onclick = () => zoom(1.25);
select('#minus').onclick = () => zoom(.8);
select('#fit').onclick = fit;
select('#water').onclick = () => {
  model.sea.visible = !model.sea.visible;
  select('#water').setAttribute('aria-checked',model.sea.visible);
  render();
};
select('#help').onclick = () => select('dialog').showModal();
select('dialog button').onclick = () => select('dialog').close();

function showProbe(point) {
  marker.visible = Boolean(point);
  if (point) marker.position.copy(point);
  document.querySelectorAll('output').forEach((output,index) => {
    output.value = point ? point.getComponent(index).toFixed(2) : '—';
  });
  select('#state').textContent = point ? 'Active' : 'Idle';
  select('#state').classList.toggle('active',Boolean(point));
  select('#message').textContent = point ? 'Vertex coordinates in meters.' : 'Click the terrain to place a probe.';
  render();
}

const ray = new THREE.Raycaster();
function probe(event) {
  const rect = canvas.getBoundingClientRect();
  ray.setFromCamera({x:2*(event.clientX-rect.left)/rect.width-1,y:1-2*(event.clientY-rect.top)/rect.height},camera);
  const [hit] = ray.intersectObjects([model.terrain,model.sides]);
  if (hit?.object !== model.terrain) return;
  const positions = model.terrain.geometry.attributes.position;
  const vertex = new THREE.Vector3();
  const nearest = new THREE.Vector3();
  let minimum = Infinity;
  for (let index = 0; index < positions.count; index++) {
    vertex.fromBufferAttribute(positions,index);
    const distance = vertex.distanceToSquared(hit.point);
    if (distance < minimum) {
      minimum = distance;
      nearest.copy(vertex);
    }
  }
  showProbe(nearest);
}

let press;
canvas.addEventListener('pointerdown',event => {
  press = event.isPrimary && event.button === 0 ? event : null;
});
function moved(event) {
  return Math.hypot(event.clientX-press.clientX,event.clientY-press.clientY) > 4;
}
canvas.addEventListener('pointermove',event => {
  if (press && moved(event)) press = null;
});
canvas.addEventListener('pointercancel',() => press = null);
canvas.addEventListener('pointerup',event => {
  if (press && event.pointerId === press.pointerId && !moved(event)) probe(event);
  press = null;
});

const fields = [
  ['amplitude','Amplitude',0,24,12,'m'],
  ['wavelength','Wavelength',5,100,42,'m'],
  ['phase','Phase',0,360,45,'°'],
  ['resolution','Grid resolution',8,256,160,'']
].map(([key,label,min,max,initial,unit]) => {
  const field = document.createElement('div');
  field.className = 'field';
  field.innerHTML = `<label for="${key}">${label}</label>
    <div class="value"><input type="text" inputmode="decimal" id="${key}" autocomplete="off" title="${min} – ${max}">${unit}</div>
    <input type="range" min="${min}" max="${max}" aria-label="${label} slider">`;
  select('#fields').append(field);
  const [input,slider] = field.querySelectorAll('input');
  function sync(value) {
    input.value = value;
    slider.value = value;
    slider.style.setProperty('--progress',`${(slider.value-min)*100/(max-min)}%`);
  }
  slider.oninput = () => sync(slider.value);
  input.oninput = () => sync(input.value);
  return {key,label,min,max,input,reset:() => sync(initial)};
});

function rebuild(resetView) {
  const settings = {};
  for (const {key,label,min,max,input} of fields) {
    const text = input.value.trim();
    const number = Number(text);
    const integer = key === 'resolution';
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text) || number < min || number > max || (integer && !Number.isInteger(number))) {
      select('#error').textContent = `${label} must be a ${integer ? 'whole ' : ''}number from ${min} to ${max}.`;
      input.focus();
      return;
    }
    settings[key] = number;
  }
  select('#error').textContent = '';
  const next = generate(settings);
  if (model) {
    scene.remove(model.group);
    model.group.traverse(object => {
      object.geometry?.dispose();
      object.material?.dispose();
    });
    if (!resetView) {
      const shift = (model.depth-next.depth)/2;
      controls.target.y += shift;
      camera.position.y += shift;
    }
  }
  model = next;
  model.sea.visible = select('#water').getAttribute('aria-checked') === 'true';
  scene.add(model.group);
  select('#deep').textContent = Number(model.depth.toFixed(2));
  select('#mid').textContent = Number((model.depth/2).toFixed(2));
  if (resetView) fit();
  resize();
  showProbe(null);
}

function reset() {
  fields.forEach(field => field.reset());
  select('#water').setAttribute('aria-checked',true);
  rebuild(true);
}
select('#reset').onclick = reset;
select('form').onsubmit = event => {
  event.preventDefault();
  rebuild(false);
};
controls.addEventListener('change',render);
reset();
new ResizeObserver(resize).observe(canvas);
