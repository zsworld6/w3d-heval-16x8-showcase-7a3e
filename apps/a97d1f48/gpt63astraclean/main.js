import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createField, createGrid, eye, palette, recolor } from './field.js';

const element = id => document.getElementById(id);
const canvas = element('scene');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
const scene = new THREE.Scene();
const ribbons = createField(scene);
const grid = createGrid();
scene.add(grid);
const orbit = new THREE.PerspectiveCamera(35, 1, .1, 300);
const side = new THREE.OrthographicCamera(-1,1,1,-1,.1,100);
const mobile = matchMedia('(max-width:760px), (max-aspect-ratio: 1/1)');
const panel = document.querySelector('aside');
const marker = element('marker');
const hover = element('hover');
const input = element('ident');
const ray = new THREE.Raycaster();
const meshes = ribbons.map(ribbon => ribbon.mesh);
const padded = id => String(id).padStart(3, '0');
let width, height, areaWidth, areaHeight, centerY, controls;
let selected = ribbons[23], hovered, inspecting = false, pointerDown;
let anchor = null;

function fitSide() {
  const box = new THREE.Box3().setFromObject(selected.mesh);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const scale = 1.15 * Math.max(size.x/areaWidth, size.y/areaHeight);
  side.position.copy(center);
  side.position.z += 40;
  side.left = -areaWidth * scale / 2;
  side.right = side.left + width * scale;
  side.top = centerY * scale;
  side.bottom = side.top - height * scale;
  side.updateProjectionMatrix();
}

function layout(reset = false) {
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  const rect = panel.getBoundingClientRect();
  document.body.style.setProperty('--panel-height', `${rect.height}px`);
  areaWidth = mobile.matches ? width : rect.left;
  areaHeight = mobile.matches ? rect.top - 75 : height - 160;
  centerY = mobile.matches ? 70 + areaHeight / 2 : height / 2;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(width, height, false);
  if (reset) {
    controls?.dispose();
    orbit.up.set(0,1,0);
    if (mobile.matches) orbit.up.applyAxisAngle(eye, -.48);
    orbit.position.copy(eye).multiplyScalar(44);
    controls = new OrbitControls(orbit, canvas);
    controls.minDistance = 3;
    controls.maxDistance = 125;
    controls.enabled = !inspecting;
    controls.addEventListener('change', () => {
      anchor = null;
      setHover(null);
      draw();
    });
  }
  const reference = new THREE.PerspectiveCamera();
  reference.position.copy(eye).multiplyScalar(44);
  reference.up.copy(orbit.up);
  reference.lookAt(0,0,0);
  reference.updateMatrixWorld();
  let slope = 0;
  const temp = new THREE.Vector3();
  for (const ribbon of ribbons) {
    for (const point of ribbon.points) {
      temp.copy(point).applyMatrix4(reference.matrixWorldInverse);
      slope = Math.max(slope, Math.abs(temp.x)*height/(-temp.z*areaWidth*.91), Math.abs(temp.y)*height/(-temp.z*areaHeight*.84));
    }
  }
  orbit.fov = THREE.MathUtils.radToDeg(2 * Math.atan(slope));
  orbit.setViewOffset(width,height,(width-areaWidth)/2,height/2-centerY,width,height);
  if (inspecting) fitSide();
  anchor = null;
  draw();
}

function drawAxes(camera) {
  const context = element('axes').getContext('2d');
  context.clearRect(0,0,200,200);
  const axes = ['X','Y','Z'].map((label,index) => {
    const vector = new THREE.Vector3().setComponent(index,1).transformDirection(camera.matrixWorldInverse);
    return {label, vector, color:['#ff787c','#69e3af','#6daaff'][index]};
  });
  context.lineWidth = 3;
  context.font = 'bold 23px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const {label,vector,color} of axes.sort((first,second)=>first.vector.z-second.vector.z)) {
    const angle = Math.atan2(-vector.y,vector.x);
    const extent = Math.hypot(vector.x,vector.y);
    if (extent < .01) continue;
    context.strokeStyle = context.fillStyle = color;
    context.beginPath();
    context.moveTo(100,100);
    context.lineTo(100+vector.x*61,100-vector.y*61);
    context.stroke();
    context.fillText(label,100+Math.cos(angle)*(61*extent+17),100+Math.sin(angle)*(61*extent+17));
  }
  context.fillStyle = '#cbd2e4';
  context.beginPath();
  context.arc(100,100,6,0,Math.PI*2);
  context.fill();
}

function pick(coords) {
  ray.setFromCamera(coords, inspecting ? side : orbit);
  const hit = ray.intersectObjects(inspecting ? [selected.mesh] : meshes,false)[0];
  return hit ? ribbons[meshes.indexOf(hit.object)] : null;
}

function positionMarker() {
  marker.hidden = true;
  if (!selected || inspecting) return;
  if (!anchor) {
    const candidates = selected.points.filter((point,index) => index > 18 && index < 162 && index%5 === 0)
      .map(point => point.clone().project(orbit)).sort((first,second) => second.y-first.y);
    anchor = candidates.find(point => pick(point) === selected) ?? candidates[0];
  }
  const left = (anchor.x+1)*width/2;
  const top = (1-anchor.y)*height/2;
  if (left < 48 || left > areaWidth-48 || top < 72 || top > centerY+areaHeight/2+40 || Math.abs(anchor.z)>1) return;
  marker.hidden = false;
  marker.style.left = `${left}px`;
  marker.style.top = `${top}px`;
}

function draw() {
  for (const ribbon of ribbons) {
    ribbon.uniforms.highlight.value = ribbon === hovered ? .95 : ribbon === selected && !inspecting ? .78 : 0;
  }
  const camera = inspecting ? side : orbit;
  renderer.render(scene, camera);
  drawAxes(camera);
  positionMarker();
}

function setHover(ribbon, event) {
  hover.hidden = !ribbon;
  if (ribbon) {
    hover.style.left = `${Math.min(width-108,event.clientX)}px`;
    hover.style.top = `${Math.min(height-54,event.clientY)}px`;
    hover.style.setProperty('--tone',palette[ribbon.color]);
    hover.textContent = `ID ${padded(ribbon.id)}`;
  }
  canvas.style.cursor = ribbon ? 'pointer' : 'grab';
  if (hovered !== ribbon) {
    hovered = ribbon;
    draw();
  }
}

const swatches = Object.entries(palette).map(([name,tone]) => {
  const button = document.createElement('button');
  button.style.setProperty('--tone',tone);
  button.setAttribute('aria-label',name);
  button.title = name;
  button.onclick = () => {
    recolor(selected,name);
    update();
  };
  element('palette').append(button);
  return button;
});

function update() {
  if (!selected) inspecting = false;
  input.value = selected ? padded(selected.id) : '';
  input.setAttribute('aria-invalid','false');
  element('error').hidden = true;
  element('prev').disabled = selected?.id === 1;
  element('next').disabled = selected?.id === ribbons.length;
  element('length').textContent = selected ? `${selected.length.toFixed(2)} units` : '—';
  element('color').textContent = selected?.color ?? '—';
  element('color').style.setProperty('--tone',selected ? palette[selected.color] : 'transparent');
  element('clear').disabled = !selected;
  element('inspect').disabled = !selected;
  element('inspect').setAttribute('aria-checked',String(inspecting));
  element('count').textContent = inspecting ? '1 ribbon' : `${ribbons.length} ribbons`;
  element('projection').textContent = inspecting ? 'Orthographic' : 'Perspective';
  document.body.classList.toggle('isolated',inspecting);
  for (const button of swatches) {
    button.disabled = !selected;
    button.setAttribute('aria-pressed',String(button.title === selected?.color));
  }
  if (selected) {
    marker.innerHTML = `ID ${padded(selected.id)}<i></i>`;
    marker.style.setProperty('--tone',palette[selected.color]);
  }
  grid.visible = !inspecting;
  controls.enabled = !inspecting;
  for (const ribbon of ribbons) ribbon.mesh.visible = !inspecting || ribbon === selected;
  if (inspecting) fitSide();
  anchor = null;
  setHover(null);
  draw();
}

function select(ribbon) {
  selected = ribbon;
  update();
}

function toggleMode() {
  if (!selected) return;
  inspecting = !inspecting;
  update();
}

canvas.addEventListener('pointerdown', event => {
  pointerDown = event.button === 0 && event.isPrimary ? event : null;
  setHover(null);
});
canvas.addEventListener('pointermove', event => {
  if (pointerDown && Math.hypot(event.clientX-pointerDown.clientX,event.clientY-pointerDown.clientY)>4) pointerDown = null;
  if (!event.buttons && event.pointerType !== 'touch') setHover(pick(pointerCoords(event)),event);
});
canvas.addEventListener('pointerleave', () => setHover(null));
canvas.addEventListener('pointerup', event => {
  if (pointerDown?.pointerId === event.pointerId) select(pick(pointerCoords(event)));
  pointerDown = null;
});
function pointerCoords(event) {
  return new THREE.Vector2(event.clientX/width*2-1,1-event.clientY/height*2);
}
input.onfocus = () => input.select();
input.onkeydown = event => {
  if (event.key !== 'Enter') return;
  const value = input.value.trim();
  const ribbon = ribbons[Number(value)-1];
  if (!/^\d+$/.test(value) || !ribbon) {
    element('error').hidden = false;
    input.setAttribute('aria-invalid','true');
    return;
  }
  select(ribbon);
  input.blur();
};
element('prev').onclick = () => select(selected ? ribbons[selected.id-2] : ribbons.at(-1));
element('next').onclick = () => select(ribbons[selected?.id ?? 0]);
element('inspect').onclick = toggleMode;
element('clear').onclick = () => select(null);
element('reset').onclick = () => {
  inspecting = false;
  layout(true);
  update();
};
element('restore').onclick = () => {
  for (const ribbon of ribbons) recolor(ribbon,ribbon.base);
  update();
};
window.addEventListener('keydown',event => {
  if (event.target !== input && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'i') toggleMode();
});
layout(true);
update();
mobile.addEventListener('change', () => layout(true));
window.addEventListener('resize', () => layout());
new ResizeObserver(() => layout()).observe(panel);
