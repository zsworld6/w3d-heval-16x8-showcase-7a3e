import { defaults, compute } from './model.js';
import { update, display, orient, zoom, pickPoint } from './scene.js';

const element = id => document.getElementById(id);
const selector = element('point');
const periodic = element('periodic');
const inputs = ['x','y','z'].map(element);
const error = element('error');
let model;

document.querySelectorAll('svg:not(.logo)').forEach(icon => icon.setAttribute('viewBox','0 0 24 24'));
defaults.forEach((point,index) => selector.add(new Option(`Point ${index}`,index)));

function refresh(points) {
  model = compute(points,periodic.checked);
  update(model);
}

function select(index) {
  selector.selectedIndex = index;
  inputs.forEach((input,axis) => {
    const value = model.points[index][axis];
    input.value = Number(value.toFixed(2)) === value ? value.toFixed(2) : value;
  });
  error.textContent = '';
  display();
}

function reset() {
  document.querySelectorAll('input[type=checkbox]').forEach(input => input.checked = true);
  refresh(defaults);
  select(0);
}
reset();
element('pointCount').textContent = model.points.length;
element('tetCount').textContent = model.tetrahedra.length;
element('centerCount').textContent = model.barycenters.length;
element('linkCount').textContent = model.links.length;
pickPoint(select);
selector.onchange = () => select(selector.selectedIndex);
periodic.onchange = () => refresh(model.points);
document.querySelectorAll('input[type=checkbox]:not(#periodic)').forEach(input => input.onchange = display);
element('reset').onclick = reset;
document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  const coordinates = inputs.map(input => input.valueAsNumber);
  if (coordinates.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
    error.textContent = 'Enter a number from 0 to 1 for each coordinate.';
    return;
  }
  const points = model.points.slice();
  points[selector.selectedIndex] = coordinates;
  refresh(points);
  error.textContent = '';
};

element('export').onclick = () => {
  const file = new Blob([JSON.stringify(model,null,2)],{type:'application/json'});
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(file);
  anchor.download = 'centroid-cell.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href),1000);
};

const view = element('view');
view.onchange = () => orient(view.selectedIndex);
element('home').onclick = () => {
  view.selectedIndex = 0;
  orient(0);
};
element('plus').onclick = () => zoom(.85);
element('minus').onclick = () => zoom(1/.85);
const viewport = element('viewport');
const expand = element('expand');
expand.onclick = () => {
  const full = viewport.classList.toggle('full');
  expand.title = full ? 'Restore viewport' : 'Expand viewport';
  expand.setAttribute('aria-label',expand.title);
  expand.querySelector('path').setAttribute('d',full ? 'M9 4v5H4m11-5v5h5m-5 11v-5h5M9 20v-5H4' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5');
  document.body.style.overflow = full ? 'hidden' : '';
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && viewport.classList.contains('full')) expand.click();
});
