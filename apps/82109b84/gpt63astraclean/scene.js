import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { drawSky } from './sky.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 1000);
camera.position.set(0, 1, 7);
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#space'), alpha: true, antialias: true });
const controls = new OrbitControls(camera, renderer.domElement);
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(1, 1, 1);
scene.add(light);
const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial({ color: 0 }));
scene.add(monolith);
monolith.add(new THREE.LineSegments(new THREE.EdgesGeometry(monolith.geometry),
  new THREE.LineBasicMaterial({ color: 0x95bdff, transparent: true, opacity: 0.38 })));

const loader = new THREE.TextureLoader().setPath('./source/img/planets/');
function texture(filename) {
  const map = loader.load(filename + '.jpg', render);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function planet(name, size, radius, rate, phase, below = false) {
  const map = texture(name.toLowerCase() + (name === 'Mars' ? 'map1k' : 'map'));
  const material = new THREE.MeshPhongMaterial({ map, emissiveMap: map, emissive: 0x636375, shininess: 12 });
  material.color.multiplyScalar(Math.PI);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 32, 32), material);
  mesh.name = name;
  scene.add(mesh);

  const orbit = new THREE.EllipseCurve(0, 0, radius, radius).getPoints(512);
  const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbit),
    new THREE.LineBasicMaterial({ color: 0x98bdff, transparent: true, opacity: 0.32 }));
  path.rotation.x = Math.PI / 2;
  scene.add(path);

  const label = document.createElement('span');
  label.className = below ? 'tag below' : 'tag';
  label.textContent = name;
  document.querySelector('#labels').append(label);
  return { mesh, radius, rate, phase, label, size, below };
}

const planets = [
  planet('Mercury', 0.2, 2, 4.3, 2.217, true),
  planet('Venus', 0.4, 4, 0.8, 1.056, true),
  planet('Earth', 0.5, 6, 0.6, 3.007, true),
  planet('Mars', 0.35, 8, 0.3, -0.34),
  planet('Jupiter', 1, 12, 0.1, -2.388),
  planet('Saturn', 0.7, 16, 0.09, -0.458),
  planet('Uranus', 0.7, 18, 0.07, -1.206),
  planet('Neptune', 0.7, 20, 0.05, -2.023)
];

function ring(name, inner, outer, segments, filename) {
  const geometry = new THREE.RingGeometry(inner, outer, segments);
  const material = new THREE.MeshLambertMaterial({ map: texture(filename), side: THREE.DoubleSide });
  material.color.multiplyScalar(4);
  const disk = new THREE.Mesh(geometry, material);
  disk.rotation.x = Math.PI / 2;
  scene.getObjectByName(name).add(disk);
}
ring('Saturn', 0.9, 1.3, 30, 'saturnringcolor');
ring('Uranus', 1, 1.1, 31, 'uranusringcolour');
scene.getObjectByName('Uranus').rotation.set(0, 0, Math.PI / 2, 'ZYX');

function render() {
  renderer.render(scene, camera);
  const occupied = [];
  const labelSpacing = innerWidth <= 760 ? 56 : 75;
  for (const { mesh, label, size, below } of planets) {
    const point = mesh.position.clone().applyMatrix4(camera.matrixWorldInverse);
    const radius = size * innerHeight * camera.projectionMatrix.elements[5] / (-2 * point.z);
    point.applyMatrix4(camera.projectionMatrix);
    const left = (point.x + 1) * innerWidth / 2;
    const top = (1 - point.y) * innerHeight / 2 + (below ? 1 : -1) * (radius + 43);
    label.hidden = point.z > 1 || point.z < -1 || left < 36 || left > innerWidth - 36 ||
      top < 85 || top > innerHeight - 235 || occupied.some(other =>
        Math.abs(left - other.left) < labelSpacing && Math.abs(top - other.top) < 43);
    if (!label.hidden) {
      occupied.push({ left, top });
      label.style.left = `${left}px`;
      label.style.top = `${top}px`;
    }
  }
}

export function updateScene(seconds) {
  for (const { mesh, phase, rate, radius } of planets) {
    const angle = phase + rate * seconds;
    mesh.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    mesh.rotation[mesh.name === 'Venus' ? 'x' : 'y'] = 0.6 * seconds;
  }
  render();
}

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.zoom = THREE.MathUtils.clamp(camera.aspect / 1.53, 0.48, 1);
  camera.updateProjectionMatrix();
  render();
}
window.addEventListener('resize', resize);
controls.addEventListener('change', render);
resize();
drawSky(document.querySelector('#sky'));
