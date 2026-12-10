import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = () => window.innerWidth <= 760;

/* ---------- Loader ---------- */
const loaderBar = document.getElementById('loaderBar');
const loaderPercent = document.getElementById('loaderPercent');
const loaderStart = performance.now();
let loaderFinished = false;

function finishLoader() {
  if (loaderFinished) return;
  loaderFinished = true;
  window.clearTimeout(window.__norbLoaderTimer);
  document.body.classList.add('is-loaded');
  document.body.classList.remove('is-loading');
}

function tickLoader(now) {
  if (loaderFinished) return;
  const progress = clamp((now - loaderStart) / 1850);
  const eased = 1 - Math.pow(1 - progress, 3);
  const value = Math.round(eased * 100);
  loaderBar.style.width = `${eased * 100}%`;
  loaderPercent.textContent = `${String(value).padStart(2, '0')}%`;
  if (progress >= 1) {
    window.setTimeout(finishLoader, 120);
    return;
  }
  requestAnimationFrame(tickLoader);
}

requestAnimationFrame(tickLoader);
window.setTimeout(finishLoader, 2150);

function makeLetterTexture(letter, background, ink, index) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');

  const gradient = context.createLinearGradient(0, 0, 512, 512);
  gradient.addColorStop(0, background);
  gradient.addColorStop(1, index % 2 ? '#16171b' : background);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);

  context.strokeStyle = index === 3 ? 'rgba(8,9,10,.12)' : 'rgba(255,255,255,.18)';
  context.lineWidth = 1;
  for (let line = 0; line <= 512; line += 64) {
    context.beginPath();
    context.moveTo(line, 0);
    context.lineTo(line, 512);
    context.stroke();
    context.beginPath();
    context.moveTo(0, line);
    context.lineTo(512, line);
    context.stroke();
  }

  context.fillStyle = ink;
  context.font = '700 19px Arial';
  context.textBaseline = 'middle';
  for (let x = -90; x < 560; x += 245) {
    context.fillText('NORB STUDIO', x, 44);
    context.fillText('NORB STUDIO', x, 468);
  }

  context.fillStyle = ink;
  context.font = '700 300px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(letter, 256, 264);

  context.strokeStyle = ink;
  context.globalAlpha = 0.55;
  context.lineWidth = 3;
  context.strokeRect(20, 20, 472, 472);
  context.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function initLoaderCube() {
  const canvas = document.getElementById('loaderCanvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0, 0, 7.4);

  scene.add(new THREE.AmbientLight(0xffffff, 2.2));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.4);
  keyLight.position.set(4, 6, 8);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(0xc8ff3d, 30, 20);
  rimLight.position.set(-4, -2, 5);
  scene.add(rimLight);

  const faces = [
    ['N', '#c8ff3d', '#08090a'],
    ['O', '#6d5cff', '#f1eee5'],
    ['R', '#ff5c39', '#08090a'],
    ['B', '#f1eee5', '#08090a'],
    ['S', '#5fe5ff', '#08090a'],
    ['T', '#17181c', '#c8ff3d']
  ];

  const materials = faces.map(([letter, background, ink], index) =>
    new THREE.MeshStandardMaterial({
      map: makeLetterTexture(letter, background, ink, index),
      roughness: 0.34,
      metalness: 0.08
    })
  );

  const geometry = new THREE.BoxGeometry(2.25, 2.25, 2.25);
  const cube = new THREE.Mesh(geometry, materials);
  scene.add(cube);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0x08090a, transparent: true, opacity: 0.8 })
  );
  edges.scale.setScalar(1.012);
  cube.add(edges);

  function resize() {
    const size = Math.max(140, Math.round(canvas.getBoundingClientRect().width || 240));
    renderer.setSize(size, size, false);
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    update(delta) {
      if (loaderFinished) return;
      cube.rotation.x += delta * 0.62;
      cube.rotation.y += delta * 0.9;
      cube.rotation.z += delta * 0.12;
      renderer.render(scene, camera);
    },
    dispose() {
      window.removeEventListener('resize', resize);
      renderer.dispose();
    }
  };
}

let loaderVisual = null;
try {
  loaderVisual = initLoaderCube();
} catch (error) {
  console.warn('Loader 3D unavailable:', error);
}

/* ---------- Hero 3D scene ---------- */
const shapeTagLabel = document.getElementById('shapeTagLabel');
const shapeTagTitle = document.getElementById('shapeTagTitle');
const sceneCanvas = document.getElementById('sceneCanvas');

function seededRandom(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function initScene() {
  const renderer = new THREE.WebGLRenderer({
    canvas: sceneCanvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = environment.texture;
  } catch (error) {
    console.warn('Environment map unavailable:', error);
  }

  scene.add(new THREE.AmbientLight(0xffffff, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 3.2);
  key.position.set(5, 6, 8);
  scene.add(key);
  const violetLight = new THREE.PointLight(0x6d5cff, 55, 22);
  violetLight.position.set(-5, -2, 5);
  scene.add(violetLight);
  const acidLight = new THREE.PointLight(0xc8ff3d, 35, 16);
  acidLight.position.set(5, 2, 4);
  scene.add(acidLight);

  const shapeWorld = new THREE.Group();
  scene.add(shapeWorld);
  const interactive = [];
  const floaters = [];
  let baseWorldY = 0;

  const coreGeometry = new THREE.IcosahedronGeometry(1.55, 1);
  const core = new THREE.Mesh(
    coreGeometry,
    new THREE.MeshPhysicalMaterial({
      color: 0xc8ff3d,
      roughness: 0.2,
      metalness: 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      iridescence: 0.45,
      flatShading: true
    })
  );
  core.userData = { name: 'Aether Core 002', baseScale: 1, impulse: 0 };
  shapeWorld.add(core);
  interactive.push(core);

  const coreEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(coreGeometry),
    new THREE.LineBasicMaterial({ color: 0x11130d, transparent: true, opacity: 0.42 })
  );
  coreEdges.scale.setScalar(1.008);
  core.add(coreEdges);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xf1eee5,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide
  });
  const ringOne = new THREE.Mesh(new THREE.TorusGeometry(2.72, 0.012, 8, 180), ringMaterial);
  ringOne.rotation.set(1.12, 0.34, 0.2);
  shapeWorld.add(ringOne);
  const ringTwo = new THREE.Mesh(
    new THREE.TorusGeometry(2.15, 0.008, 8, 180),
    new THREE.MeshBasicMaterial({ color: 0xc8ff3d, transparent: true, opacity: 0.38 })
  );
  ringTwo.rotation.set(0.42, 0.95, -0.4);
  shapeWorld.add(ringTwo);

  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.68, 0.18, 170, 16, 2, 3),
    new THREE.MeshPhysicalMaterial({
      color: 0xff5c39,
      roughness: 0.18,
      metalness: 0.42,
      clearcoat: 1,
      emissive: 0x421006,
      emissiveIntensity: 0.65,
      iridescence: 0.4
    })
  );
  knot.position.set(1.42, -0.85, 1.25);
  knot.rotation.set(0.5, 0.3, 0.1);
  knot.userData = { name: 'Molten Knot 003', baseScale: 1, impulse: 0 };
  shapeWorld.add(knot);
  interactive.push(knot);

  function addFloater(geometry, color, position, scale, name, phase) {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.22,
        metalness: 0.38,
        clearcoat: 1,
        clearcoatRoughness: 0.18,
        iridescence: 0.35
      })
    );
    mesh.position.set(...position);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(phase * 0.3, phase * 0.5, phase * 0.2);
    mesh.userData = {
      name,
      baseScale: scale,
      basePosition: new THREE.Vector3(...position),
      phase,
      speed: 0.42 + phase * 0.045,
      impulse: 0
    };
    shapeWorld.add(mesh);
    floaters.push(mesh);
    interactive.push(mesh);
    return mesh;
  }

  addFloater(new THREE.TorusGeometry(0.66, 0.19, 16, 60), 0x6d5cff, [1.85, 1.72, -0.7], 0.95, 'Orbit Loop 004', 1);
  addFloater(new THREE.OctahedronGeometry(0.72, 0), 0xf1eee5, [-1.72, 1.5, -0.9], 0.8, 'Facet Study 005', 2);
  addFloater(new THREE.ConeGeometry(0.62, 1.2, 6), 0xff5c39, [2.15, -1.58, -0.4], 0.86, 'Soft Signal 006', 3);
  addFloater(new THREE.DodecahedronGeometry(0.6, 0), 0x5fe5ff, [-1.45, -1.85, -1.35], 0.88, 'Quiet Object 007', 4);
  addFloater(new THREE.SphereGeometry(0.52, 32, 24), 0xc8ff3d, [2.55, 0.18, -1.2], 0.82, 'Liquid Volume 008', 5);
  addFloater(new THREE.BoxGeometry(0.84, 0.84, 0.84), 0x6d5cff, [0.95, 2.55, -1.9], 0.75, 'Folded Space 009', 6);
  addFloater(new THREE.CapsuleGeometry(0.34, 0.9, 8, 16), 0xff5c39, [0.45, -2.45, -1.1], 0.8, 'Drift Form 010', 7);

  const particleCount = 420;
  const particlePositions = new Float32Array(particleCount * 3);
  const random = seededRandom(48271);
  for (let index = 0; index < particleCount; index += 1) {
    particlePositions[index * 3] = (random() - 0.5) * 17;
    particlePositions[index * 3 + 1] = (random() - 0.5) * 10;
    particlePositions[index * 3 + 2] = -4.5 + random() * 3.5;
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({ color: 0xf1eee5, size: 0.018, transparent: true, opacity: 0.46, depthWrite: false })
  );
  scene.add(particles);

  const grid = new THREE.GridHelper(18, 26, 0xc8ff3d, 0x5d5f63);
  grid.position.set(0, -3.3, -2.5);
  grid.material.transparent = true;
  grid.material.opacity = 0.09;
  scene.add(grid);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  let hovered = null;

  function onPointerMove(event) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  }

  function onPointerDown() {
    if (hovered) hovered.userData.impulse = 1;
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });

  function layout() {
    const mobile = isMobile();
    shapeWorld.position.set(mobile ? 0.5 : 2.7, mobile ? 2.05 : 0.05, mobile ? -1.4 : 0);
    shapeWorld.scale.setScalar(mobile ? 0.62 : 1);
    shapeWorld.rotation.y = mobile ? -0.24 : 0;
    baseWorldY = shapeWorld.position.y;
  }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    layout();
  }

  function setHovered(next) {
    if (next === hovered) return;
    hovered = next;
    document.body.classList.toggle('is-hovering-shape', Boolean(next));
    if (next) {
      shapeTagLabel.textContent = 'Now hovering';
      shapeTagTitle.textContent = next.userData.name;
    } else {
      shapeTagLabel.textContent = 'Currently orbiting';
      shapeTagTitle.textContent = 'Chromatic Study 001';
    }
  }

  function updateHover(scrollY) {
    if (scrollY > window.innerHeight * 0.95) {
      setHovered(null);
      return;
    }
    raycaster.setFromCamera(smoothPointer, camera);
    const hits = raycaster.intersectObjects(interactive, true);
    let next = null;
    if (hits.length) {
      let object = hits[0].object;
      while (object && !interactive.includes(object)) object = object.parent;
      next = object || null;
    }
    setHovered(next);
  }

  function updateScale(mesh, delta) {
    const data = mesh.userData;
    const base = data.baseScale || 1;
    const target = base * (mesh === hovered ? 1.14 : 1) * (1 + data.impulse * 0.16);
    mesh.scale.setScalar(lerp(mesh.scale.x, target, 0.12));
    data.impulse *= Math.pow(0.035, delta);
  }

  function update(delta, elapsed, scrollY) {
    smoothPointer.x = lerp(smoothPointer.x, pointer.x, 0.055);
    smoothPointer.y = lerp(smoothPointer.y, pointer.y, 0.055);
    camera.position.x = lerp(camera.position.x, smoothPointer.x * 0.32, 0.05);
    camera.position.y = lerp(camera.position.y, -smoothPointer.y * 0.22, 0.05);
    camera.lookAt(0, 0, 0);

    const heroProgress = clamp(scrollY / window.innerHeight);
    shapeWorld.position.y = lerp(shapeWorld.position.y, baseWorldY - heroProgress * 0.85, 0.05);
    shapeWorld.rotation.y = lerp(shapeWorld.rotation.y, (isMobile() ? -0.24 : 0) + heroProgress * 1.25 + smoothPointer.x * 0.1, 0.04);
    shapeWorld.rotation.x = lerp(shapeWorld.rotation.x, -smoothPointer.y * 0.08 + Math.sin(elapsed * 0.35) * 0.025, 0.04);

    core.rotation.y += delta * (reducedMotion ? 0.05 : 0.26);
    core.rotation.x += delta * 0.075;
    ringOne.rotation.z += delta * 0.18;
    ringOne.rotation.y -= delta * 0.1;
    ringTwo.rotation.z -= delta * 0.25;
    knot.rotation.x += delta * 0.34;
    knot.rotation.y += delta * 0.48;
    updateScale(core, delta);
    updateScale(knot, delta);
    updateHover(scrollY);

    floaters.forEach((mesh, index) => {
      const data = mesh.userData;
      mesh.position.x = data.basePosition.x + Math.cos(elapsed * data.speed * 0.7 + data.phase) * 0.12;
      mesh.position.y = data.basePosition.y + Math.sin(elapsed * data.speed + data.phase) * 0.22;
      mesh.rotation.x += delta * (0.12 + index * 0.012);
      mesh.rotation.y += delta * (0.18 + index * 0.015);
      updateScale(mesh, delta);
    });

    particles.rotation.y += delta * 0.008;
    particles.rotation.x = Math.sin(elapsed * 0.1) * 0.02;
    grid.position.z = -2.5 + ((elapsed * 0.12) % 1.2);

    renderer.render(scene, camera);
  }

  layout();
  window.addEventListener('resize', resize);

  return {
    update,
    resize
  };
}

let sceneVisual = null;
try {
  sceneVisual = initScene();
} catch (error) {
  console.warn('Hero 3D unavailable:', error);
  document.body.classList.add('no-webgl');
}

/* ---------- Gallery helix ---------- */
const artworks = [
  { title: 'Soft Machine', category: 'Generative sculpture / 2026', mark: 'SM—01', colors: ['#321b5f', '#ff5c39', '#0b0b12'], glow: 'rgba(255,92,57,.65)', accent: '#c8ff3d' },
  { title: 'Liquid Index', category: 'Motion system / 2026', mark: 'LI—02', colors: ['#0b2d3a', '#5fe5ff', '#6d5cff'], glow: 'rgba(95,229,255,.55)', accent: '#ff5c39' },
  { title: 'Gravity Bloom', category: 'Art direction / 2025', mark: 'GB—03', colors: ['#3a210c', '#ffb347', '#ff5c39'], glow: 'rgba(255,179,71,.6)', accent: '#f1eee5' },
  { title: 'Afterimage', category: 'Identity in motion / 2025', mark: 'AI—04', colors: ['#111118', '#6d5cff', '#ff5c39'], glow: 'rgba(109,92,255,.7)', accent: '#c8ff3d' },
  { title: 'Folded Light', category: 'Spatial study / 2025', mark: 'FL—05', colors: ['#0d2e25', '#54ffc1', '#c8ff3d'], glow: 'rgba(84,255,193,.55)', accent: '#ff5c39' },
  { title: 'Synthetic Nature', category: 'Procedural world / 2024', mark: 'SN—06', colors: ['#29143c', '#f06cff', '#5fe5ff'], glow: 'rgba(240,108,255,.6)', accent: '#c8ff3d' },
  { title: 'Signal Garden', category: 'Interactive film / 2024', mark: 'SG—07', colors: ['#222c08', '#c8ff3d', '#f1eee5'], glow: 'rgba(200,255,61,.55)', accent: '#6d5cff' },
  { title: 'Night Sculpture', category: '3D campaign / 2024', mark: 'NS—08', colors: ['#0a0a10', '#4a4bff', '#ff5c39'], glow: 'rgba(74,75,255,.65)', accent: '#5fe5ff' }
];

const helix = document.getElementById('helix');
const galleryIndex = document.getElementById('galleryIndex');
const galleryTitle = document.getElementById('galleryTitle');
const galleryCategory = document.getElementById('galleryCategory');
const galleryProgress = document.getElementById('galleryProgress');
const cards = [];
let activeArtwork = -1;
let targetHelixRotation = 0;
let currentHelixRotation = 0;

function drawArtwork(canvas, artwork, index) {
  const context = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const random = seededRandom((index + 1) * 7919);

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, artwork.colors[0]);
  background.addColorStop(0.55, artwork.colors[1]);
  background.addColorStop(1, artwork.colors[2]);
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  const glowX = width * (0.25 + random() * 0.5);
  const glowY = height * (0.18 + random() * 0.32);
  const glow = context.createRadialGradient(glowX, glowY, 0, glowX, glowY, width * 0.72);
  glow.addColorStop(0, artwork.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);

  context.strokeStyle = 'rgba(255,255,255,.07)';
  context.lineWidth = 1;
  for (let x = 0; x <= width; x += 64) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = 0; y <= height; y += 64) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  context.save();
  context.translate(width / 2, height * 0.44);
  context.globalCompositeOperation = 'screen';

  if (index % 4 === 0) {
    context.fillStyle = artwork.accent;
    context.globalAlpha = 0.5;
    context.beginPath();
    context.arc(28, -26, 108, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    for (let ring = 0; ring < 6; ring += 1) {
      context.beginPath();
      context.ellipse(0, 0, 92 + ring * 52, 136 + ring * 38, random() * Math.PI, 0, Math.PI * 2);
      context.strokeStyle = ring % 2 ? artwork.accent : 'rgba(255,255,255,.75)';
      context.lineWidth = 2 + ring * 0.7;
      context.stroke();
    }
  } else if (index % 4 === 1) {
    for (let ribbon = 0; ribbon < 6; ribbon += 1) {
      const offset = -190 + ribbon * 70;
      context.beginPath();
      context.moveTo(-width * 0.48, offset);
      context.bezierCurveTo(-width * 0.1, offset - 160, width * 0.1, offset + 180, width * 0.48, offset - 40);
      context.strokeStyle = ribbon % 2 ? artwork.accent : 'rgba(255,255,255,.7)';
      context.lineWidth = 22 - ribbon * 2;
      context.stroke();
    }
  } else if (index % 4 === 2) {
    for (let polygon = 0; polygon < 8; polygon += 1) {
      context.save();
      context.rotate((polygon * Math.PI) / 11);
      context.beginPath();
      for (let point = 0; point < 6; point += 1) {
        const angle = (point / 6) * Math.PI * 2;
        const radius = 110 + polygon * 18 + random() * 18;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius * 0.78;
        if (point === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.strokeStyle = polygon % 2 ? artwork.accent : 'rgba(255,255,255,.72)';
      context.lineWidth = 2.5;
      context.stroke();
      context.restore();
    }
  } else {
    context.rotate(-0.42);
    for (let stripe = -7; stripe <= 7; stripe += 1) {
      context.fillStyle = stripe % 3 === 0 ? artwork.accent : `rgba(255,255,255,${0.1 + random() * 0.24})`;
      context.fillRect(stripe * 82 - 22, -height * 0.62, 34 + random() * 20, height * 1.24);
    }
    context.beginPath();
    context.arc(0, 0, 130, 0, Math.PI * 2);
    context.fillStyle = artwork.colors[0];
    context.globalAlpha = 0.7;
    context.fill();
  }

  context.restore();

  for (let speck = 0; speck < 240; speck += 1) {
    context.fillStyle = `rgba(255,255,255,${random() * 0.1})`;
    context.fillRect(random() * width, random() * height, 1 + random() * 3, 1 + random() * 3);
  }

  context.save();
  context.globalAlpha = 0.12;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 3;
  context.font = '700 190px Arial';
  context.textAlign = 'right';
  context.strokeText(String(index + 1).padStart(2, '0'), width - 28, height - 30);
  context.restore();

  context.fillStyle = 'rgba(255,255,255,.85)';
  context.font = '700 15px Arial';
  context.textAlign = 'left';
  context.fillText(`NORB STUDIO / ${artwork.mark}`, 28, 38);
}

function buildGallery() {
  const count = artworks.length;
  document.getElementById('galleryTotal').textContent = String(count).padStart(2, '0');

  artworks.forEach((artwork, index) => {
    const card = document.createElement('article');
    card.className = 'art-card';
    card.style.setProperty('--angle', `${(index * 360) / count}deg`);
    card.style.setProperty('--y', `${(index - (count - 1) / 2) * 76}px`);
    card.innerHTML = `
      <div class="art-card__visual">
        <canvas width="640" height="820" aria-hidden="true"></canvas>
      </div>
      <div class="art-card__caption">
        <strong>${artwork.title}</strong>
        <span>${String(index + 1).padStart(2, '0')}</span>
      </div>`;
    drawArtwork(card.querySelector('canvas'), artwork, index);
    helix.appendChild(card);
    cards.push(card);
  });
}

buildGallery();

function updateGallery(progress) {
  targetHelixRotation = -progress * 360;
  galleryProgress.style.width = `${(progress * 100).toFixed(2)}%`;

  let nearest = 0;
  let smallestDelta = Infinity;
  cards.forEach((card, index) => {
    const angle = (((index * (360 / cards.length) - targetHelixRotation) % 360) + 360) % 360;
    const delta = Math.abs(angle > 180 ? 360 - angle : angle);
    const focus = 1 - delta / 180;
    card.style.setProperty('--focus', (0.16 + focus * focus * 0.84).toFixed(3));
    card.style.filter = `brightness(${(0.52 + focus * 0.55).toFixed(2)}) saturate(${(0.8 + focus * 0.32).toFixed(2)})`;
    card.style.zIndex = String(Math.round(focus * 100));
    if (delta < smallestDelta) {
      smallestDelta = delta;
      nearest = index;
    }
  });

  if (nearest !== activeArtwork) {
    activeArtwork = nearest;
    cards.forEach((card, index) => card.classList.toggle('is-active', index === nearest));
    galleryIndex.textContent = String(nearest + 1).padStart(2, '0');
    galleryTitle.textContent = artworks[nearest].title;
    galleryCategory.textContent = artworks[nearest].category;
  }
}

updateGallery(0);
currentHelixRotation = targetHelixRotation;
helix.style.setProperty('--helix-rotation', `${currentHelixRotation}deg`);

/* ---------- Reveals ---------- */
const revealElements = document.querySelectorAll('[data-reveal]');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  revealElements.forEach((element) => observer.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add('is-visible'));
}

/* ---------- Contact form ---------- */
const contactForm = document.getElementById('contactForm');
const formStatus = document.getElementById('formStatus');

contactForm.addEventListener('pointermove', (event) => {
  if (reducedMotion) return;
  const bounds = contactForm.getBoundingClientRect();
  const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
  const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
  contactForm.style.setProperty('--tilt-y', `${(horizontal * 8).toFixed(2)}deg`);
  contactForm.style.setProperty('--tilt-x', `${(-vertical * 7).toFixed(2)}deg`);
  contactForm.style.setProperty('--gx', `${((horizontal + 0.5) * 100).toFixed(1)}%`);
  contactForm.style.setProperty('--gy', `${((vertical + 0.5) * 100).toFixed(1)}%`);
});

contactForm.addEventListener('pointerleave', () => {
  contactForm.style.setProperty('--tilt-x', '0deg');
  contactForm.style.setProperty('--tilt-y', '0deg');
  contactForm.style.setProperty('--gx', '50%');
  contactForm.style.setProperty('--gy', '0%');
});

contactForm.querySelectorAll('input, textarea').forEach((field) => {
  const sync = () => field.closest('.field').classList.toggle('is-filled', field.value.trim().length > 0);
  field.addEventListener('input', sync);
  sync();
});

contactForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const isValid = contactForm.checkValidity();
  contactForm.classList.toggle('is-error', !isValid);
  if (!isValid) {
    formStatus.textContent = 'Please complete all fields with a valid email.';
    return;
  }
  formStatus.textContent = 'Transmission received — we will be in touch soon.';
  contactForm.reset();
  contactForm.querySelectorAll('.field').forEach((field) => field.classList.remove('is-filled'));
});

/* ---------- Scroll loop ---------- */
const heroSection = document.getElementById('top');
const gallerySection = document.getElementById('work');
let bounds = { galleryStart: 0, galleryEnd: 1, heroEnd: 1 };
let sceneOpacity = 1;
let currentScrollY = window.scrollY;

function updateBounds() {
  bounds = {
    heroEnd: heroSection.offsetHeight,
    galleryStart: gallerySection.offsetTop,
    galleryEnd: gallerySection.offsetTop + gallerySection.offsetHeight
  };
}

function updateScroll() {
  currentScrollY = window.scrollY;
  document.body.classList.toggle('is-scrolled', currentScrollY > 40);

  const galleryTravel = Math.max(1, bounds.galleryEnd - bounds.galleryStart - window.innerHeight);
  updateGallery(clamp((currentScrollY - bounds.galleryStart) / galleryTravel));
}

function onScroll() {
  currentScrollY = window.scrollY;
  document.body.classList.toggle('is-scrolled', currentScrollY > 40);
}

window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', () => {
  updateBounds();
  onScroll();
});

updateBounds();
updateScroll();

const clock = new THREE.Clock();

function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (loaderVisual && !loaderFinished) loaderVisual.update(delta);
  if (sceneVisual) sceneVisual.update(delta, elapsed, currentScrollY);

  currentHelixRotation = lerp(currentHelixRotation, targetHelixRotation, 0.14);
  helix.style.setProperty('--helix-rotation', `${currentHelixRotation.toFixed(2)}deg`);

  let targetOpacity = 1;
  if (currentScrollY > bounds.heroEnd * 0.65) targetOpacity = 0.42;
  if (currentScrollY > bounds.heroEnd + (bounds.galleryStart - bounds.heroEnd) * 0.42) targetOpacity = 0.18;
  if (currentScrollY > bounds.galleryEnd) targetOpacity = 0.3;
  sceneOpacity = lerp(sceneOpacity, targetOpacity, 0.06);
  document.documentElement.style.setProperty('--scene-opacity', sceneOpacity.toFixed(3));

  if (loaderFinished && loaderVisual) {
    loaderVisual.dispose();
    loaderVisual = null;
  }
}

requestAnimationFrame(animate);
