import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const END = 120;
const STEP = 0.25;
const DEFAULT_SPEED = '1';
const planets = [
  { name: 'Mercury', size: 0.2, radius: 2, rate: 4.3, phase: 0.45, color: '#b3a194', map: 'mercurymap.jpg' },
  { name: 'Venus', size: 0.4, radius: 4, rate: 0.8, phase: 2.57, color: '#e7af72', map: 'venusmap.jpg', spinAxis: 'x' },
  { name: 'Earth', size: 0.5, radius: 6, rate: 0.6, phase: -0.32, color: '#6cafff', map: 'earthmap.jpg' },
  { name: 'Mars', size: 0.35, radius: 8, rate: 0.3, phase: -2.27, color: '#e37d63', map: 'marsmap1k.jpg' },
  { name: 'Jupiter', size: 1, radius: 12, rate: 0.1, phase: -0.31, color: '#e4b08a', map: 'jupitermap.jpg' },
  { name: 'Saturn', size: 0.7, radius: 16, rate: 0.09, phase: -2.72, color: '#f1d293', map: 'saturnmap.jpg', ring: [0.9, 1.3, 30, 'saturnringcolor.jpg'] },
  { name: 'Uranus', size: 0.7, radius: 18, rate: 0.07, phase: -1.09, color: '#9edee1', map: 'uranusmap.jpg', tilt: Math.PI / 2, ring: [1, 1.1, 31, 'uranusringcolour.jpg'] },
  { name: 'Neptune', size: 0.7, radius: 20, rate: 0.05, phase: -1.82, color: '#809cff', map: 'neptunemap.jpg' },
];

const viewport = document.querySelector('#viewport');
const annotationLayer = document.querySelector('#annotations');
const legend = document.querySelector('#legend');
const timeline = document.querySelector('#timeline');
const timeInput = document.querySelector('#time');
const speedInput = document.querySelector('#speed');
const error = document.querySelector('#time-error');
const playButton = document.querySelector('#play');
const state = document.querySelector('#state');

for (const { name, color } of planets) {
  const item = document.createElement('li');
  item.textContent = name;
  item.style.setProperty('--planet', color);
  legend.append(item);
}

let simulationTime = 0;
let lastFrame = null;
let pendingFrame = null;
let playing = false;
let editing = false;

const view = createView();

function createView() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    document.querySelector('#scene-error').hidden = false;
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-label', 'Interactive three-dimensional solar system');
  viewport.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
  camera.position.set(0, 1, 7);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', queueFrame);

  const light = new THREE.DirectionalLight(0xffffff, 1.5);
  light.position.set(1, 1, 1);
  scene.add(light, createStars());

  const monolithShape = new THREE.BoxGeometry(1, 2, 1);
  const monolith = new THREE.Mesh(monolithShape, new THREE.MeshBasicMaterial({ color: 0x000000 }));
  monolith.name = 'Monolith';
  monolith.add(new THREE.LineSegments(new THREE.EdgesGeometry(monolithShape), new THREE.LineBasicMaterial({ color: 0x607d9e, transparent: true, opacity: 0.52 })));
  scene.add(monolith);

  const loader = new THREE.TextureLoader();
  function loadTexture(file) {
    const texture = loader.load(`./source/img/planets/${file}`, queueFrame);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const annotations = [];
  function addAnnotation(target, text, height, core = false) {
    const label = document.createElement('span');
    label.className = core ? 'annotation core' : 'annotation';
    label.textContent = text;
    annotationLayer.append(label);
    annotations.push({ target, label, height });
  }

  addAnnotation(monolith, 'Monolith', 1.23, true);
  const bodies = planets.map((planet) => {
    const orbit = new THREE.Group();
    orbit.name = `${planet.name} orbit`;
    const axis = new THREE.Group();
    axis.rotation.z = planet.tilt ?? 0;
    orbit.add(axis);

    const map = loadTexture(planet.map);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(planet.size, 32, 32), new THREE.MeshPhongMaterial({
      map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.15, shininess: 7,
    }));
    sphere.name = planet.name;
    axis.add(sphere);

    if (planet.ring) {
      const [inner, outer, segments, file] = planet.ring;
      const ringMap = loadTexture(file);
      const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, segments), new THREE.MeshLambertMaterial({
        map: ringMap, emissiveMap: ringMap, emissive: 0xffffff, emissiveIntensity: 0.17, side: THREE.DoubleSide,
      }));
      ring.name = `${planet.name} ring`;
      ring.rotation.x = Math.PI / 2;
      axis.add(ring);
    }

    const guidePoints = Array.from({ length: 256 }, (_, index) => {
      const angle = index / 256 * Math.PI * 2;
      return new THREE.Vector3(planet.radius * Math.cos(angle), 0, planet.radius * Math.sin(angle));
    });
    const guide = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(guidePoints), new THREE.LineBasicMaterial({
      color: 0x7eabd9, transparent: true, opacity: planet.radius < 9 ? 0.32 : 0.22, depthWrite: false,
    }));
    scene.add(guide, orbit);
    addAnnotation(orbit, planet.name, planet.name === 'Uranus' ? 1.42 : planet.size + 0.2);
    return { planet, orbit, sphere };
  });

  let width;
  let height;
  function resize() {
    width = Math.max(1, viewport.clientWidth);
    height = Math.max(1, viewport.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    queueFrame();
  }
  new ResizeObserver(resize).observe(viewport);
  resize();

  const projected = new THREE.Vector3();
  return {
    seek(seconds) {
      for (const { planet, orbit, sphere } of bodies) {
        const angle = planet.phase + seconds * planet.rate;
        orbit.position.set(Math.cos(angle) * planet.radius, 0, Math.sin(angle) * planet.radius);
        sphere.rotation[planet.spinAxis ?? 'y'] = seconds * 0.6;
      }
    },
    render() {
      renderer.render(scene, camera);
      for (const { target, label, height: offset } of annotations) {
        projected.copy(target.position);
        projected.y += offset;
        projected.project(camera);
        label.hidden = Math.abs(projected.x) > 0.89 || Math.abs(projected.y) > 0.76 || Math.abs(projected.z) > 1;
        if (!label.hidden) {
          label.style.left = `${(projected.x + 1) * width / 2}px`;
          label.style.top = `${(1 - projected.y) * height / 2 - 18}px`;
        }
      }
    },
  };
}

function createStars() {
  let seed = 2101;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stars = new THREE.Group();
  for (const [count, size, opacity] of [[6900, 0.9, 0.65], [390, 1.55, 0.92]]) {
    const points = [];
    const colors = [];
    for (let index = 0; index < count; index++) {
      const angle = random() * Math.PI * 2;
      const vertical = random() * 2 - 1;
      const horizontal = Math.sqrt(1 - vertical * vertical);
      points.push(135 * horizontal * Math.cos(angle), 135 * vertical, 135 * horizontal * Math.sin(angle));
      const glow = 0.10 + random() ** 3 * 0.82;
      colors.push(glow * 0.63, glow * 0.78, glow);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    stars.add(new THREE.Points(geometry, new THREE.PointsMaterial({
      size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity, depthWrite: false,
    })));
  }
  return stars;
}

function queueFrame() {
  if (pendingFrame === null) pendingFrame = requestAnimationFrame(frame);
}

function frame(timestamp) {
  pendingFrame = null;
  if (playing) {
    const elapsed = Math.max(0, timestamp - lastFrame) / 1000;
    lastFrame = Math.max(timestamp, lastFrame);
    setTime(simulationTime + elapsed * Number(speedInput.value), false);
  }
  view?.render();
  if (playing) queueFrame();
}

function formatTime() {
  if (playing) return simulationTime.toFixed(2);
  const value = String(simulationTime);
  if (value.includes('e')) return value;
  const [whole, fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

function setPlaying(next) {
  playing = next;
  lastFrame = next ? performance.now() : null;
  state.dataset.playing = String(next);
  state.lastChild.textContent = next ? ' PLAYING' : ' PAUSED';
  playButton.querySelector('use').setAttribute('href', next ? '#pause-icon' : '#play-icon');
  playButton.querySelector('span').textContent = next ? 'Pause' : 'Play';
  if (!editing) timeInput.value = formatTime();
  if (next) queueFrame();
}

function setTime(seconds, render = true) {
  simulationTime = Math.min(END, Math.max(0, seconds));
  if (playing && simulationTime === END) setPlaying(false);
  view?.seek(simulationTime);
  if (!editing) timeInput.value = formatTime();
  timeline.value = simulationTime;
  timeline.style.setProperty('--progress', `${simulationTime / END * 100}%`);
  timeline.setAttribute('aria-valuetext', `${formatTime()} seconds`);
  if (render) queueFrame();
}

function clearError() {
  timeInput.removeAttribute('aria-invalid');
  error.hidden = true;
  error.textContent = '';
}

function commitTime() {
  const entry = timeInput.value.trim();
  const seconds = Number(entry);
  editing = false;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(entry) || !Number.isFinite(seconds) || seconds < 0 || seconds > END) {
    timeInput.value = formatTime();
    timeInput.setAttribute('aria-invalid', 'true');
    error.hidden = false;
    error.textContent = `Enter a time from 0 to ${END} seconds.`;
    return;
  }
  clearError();
  if (playing) lastFrame = performance.now();
  setTime(seconds);
}

function step(delta) {
  setPlaying(false);
  setTime(simulationTime + delta);
}

playButton.addEventListener('click', () => {
  if (playing) setPlaying(false);
  else if (simulationTime < END) setPlaying(true);
});
document.querySelector('#back').addEventListener('click', () => step(-STEP));
document.querySelector('#forward').addEventListener('click', () => step(STEP));
document.querySelector('#reset').addEventListener('click', () => {
  editing = false;
  setPlaying(false);
  speedInput.value = DEFAULT_SPEED;
  clearError();
  setTime(0);
});
timeline.addEventListener('input', () => {
  editing = false;
  clearError();
  if (playing) lastFrame = performance.now();
  setTime(timeline.valueAsNumber);
});
timeInput.addEventListener('input', () => { editing = true; });
timeInput.addEventListener('change', commitTime);
timeInput.addEventListener('blur', () => { if (editing) commitTime(); });
timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTime();
  }
});

setTime(0);
