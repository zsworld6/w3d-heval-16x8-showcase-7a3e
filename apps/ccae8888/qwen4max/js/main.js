import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ================================================================
   NORB STUDIO — one persistent WebGL stage, choreographed by scroll
   ================================================================ */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const smoothstep = (value, edge0, edge1) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const mulberry32 = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const isCoarse = window.matchMedia('(pointer: coarse)').matches;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const PALETTE = {
  violet: 0x7c5cff,
  cyan: 0x4de3ff,
  coral: 0xff5c7a,
  lime: 0xd4ff4f,
  ink: 0xf2f1f7,
};

/* ---------------- LOADER ---------------- */
const loader = document.getElementById('loader');
const loaderBar = document.getElementById('loaderBar');
const cubeFaces = [...document.querySelectorAll('.cube-face span')];
const NAME = 'NORBSTUDIO';
let letterOffset = 0;
const letterTimer = setInterval(() => {
  letterOffset = (letterOffset + 1) % NAME.length;
  cubeFaces.forEach((face, index) => {
    face.textContent = NAME[(letterOffset + index) % NAME.length];
  });
}, 420);
let barProgress = 0;
const barTimer = setInterval(() => {
  barProgress = Math.min(100, barProgress + 9 + Math.random() * 10);
  loaderBar.style.width = barProgress + '%';
}, 130);
setTimeout(() => {
  clearInterval(letterTimer);
  clearInterval(barTimer);
  loaderBar.style.width = '100%';
  loader.classList.add('done');
  document.body.classList.add('loaded');
  setTimeout(() => loader.remove(), 700);
}, 1700);

/* ---------------- RENDERER / SCENE ---------------- */
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isCoarse ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07070b);
scene.fog = new THREE.FogExp2(0x07070b, 0.02);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(0, 0, 14);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

scene.add(new THREE.AmbientLight(0x8877cc, 0.5));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(6, 9, 7);
scene.add(keyLight);
const violetLight = new THREE.PointLight(PALETTE.violet, 160, 60, 2);
violetLight.position.set(-9, -4, 5);
scene.add(violetLight);
const cyanLight = new THREE.PointLight(PALETTE.cyan, 120, 60, 2);
cyanLight.position.set(9, 5, -3);
scene.add(cyanLight);

/* ---------------- STARFIELD ---------------- */
const starCount = isCoarse ? 260 : 520;
const starPositions = new Float32Array(starCount * 3);
const starRandom = mulberry32(7);
for (let index = 0; index < starCount; index++) {
  const radius = 18 + starRandom() * 30;
  const theta = starRandom() * Math.PI * 2;
  const phi = Math.acos(2 * starRandom() - 1);
  starPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
  starPositions[index * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
  starPositions[index * 3 + 2] = radius * Math.cos(phi) - 10;
}
const starGeometry = new THREE.BufferGeometry();
starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const starMaterial = new THREE.PointsMaterial({
  color: 0xbfb8ff, size: 0.09, transparent: true, opacity: 0.75,
  blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
});
const stars = new THREE.Points(starGeometry, starMaterial);
scene.add(stars);

/* ---------------- HERO: interactive floating shapes ---------------- */
const heroGroup = new THREE.Group();
scene.add(heroGroup);
const heroMeshes = [];

const heroSpecs = [
  { geo: new THREE.TorusKnotGeometry(1.05, 0.34, 180, 26), color: PALETTE.violet, pos: [-6.4, 2.3, -2.5], rough: 0.18, metal: 0.75, spin: [0.25, 0.4] },
  { geo: new THREE.IcosahedronGeometry(1.35, 0), color: PALETTE.cyan, pos: [6.6, 2.6, -3.5], rough: 0.3, metal: 0.4, flat: true, spin: [0.3, 0.22] },
  { geo: new RoundedBoxGeometry(1.7, 1.7, 1.7, 4, 0.22), color: PALETTE.coral, pos: [-5.6, -2.6, -1], rough: 0.22, metal: 0.6, spin: [0.32, 0.28] },
  { geo: new THREE.TorusGeometry(1.15, 0.4, 26, 70), color: PALETTE.lime, pos: [6.1, -2.4, -1.6], rough: 0.28, metal: 0.5, spin: [0.4, 0.3] },
  { geo: new THREE.OctahedronGeometry(1.05, 0), color: PALETTE.ink, pos: [-2.9, 3.6, -5.5], rough: 0.15, metal: 0.85, flat: true, spin: [0.2, 0.35] },
  { geo: new THREE.CapsuleGeometry(0.55, 1.3, 8, 18), color: PALETTE.violet, pos: [3.1, -3.6, -4.5], rough: 0.35, metal: 0.45, spin: [0.3, 0.24] },
  { geo: new THREE.IcosahedronGeometry(2.6, 1), color: PALETTE.violet, pos: [0.4, 0.4, -9.5], rough: 0.5, metal: 0.2, wire: true, spin: [0.08, 0.12] },
  { geo: new THREE.ConeGeometry(0.85, 1.7, 5), color: PALETTE.cyan, pos: [-8.2, -0.4, -5], rough: 0.3, metal: 0.5, flat: true, spin: [0.26, 0.3] },
  { geo: new THREE.TorusKnotGeometry(0.65, 0.22, 140, 20, 3, 4), color: PALETTE.coral, pos: [8.4, 0.6, -5.5], rough: 0.2, metal: 0.7, spin: [0.35, 0.28] },
];

heroSpecs.forEach((spec, index) => {
  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    roughness: spec.rough,
    metalness: spec.metal,
    flatShading: !!spec.flat,
    wireframe: !!spec.wire,
    transparent: true,
    emissive: spec.color,
    emissiveIntensity: spec.wire ? 0.35 : 0.08,
  });
  const mesh = new THREE.Mesh(spec.geo, material);
  mesh.position.set(...spec.pos);
  mesh.rotation.set(index * 0.7, index * 1.3, index * 0.4);
  mesh.userData = {
    basePos: new THREE.Vector3(...spec.pos),
    baseScale: spec.wire ? 1 : 1,
    targetScale: 1,
    floatPhase: index * 1.37,
    floatAmp: 0.28 + (index % 3) * 0.12,
    spin: new THREE.Vector2(...spec.spin),
    impulse: new THREE.Vector3(),
    baseEmissive: spec.wire ? 0.35 : 0.08,
    targetEmissive: spec.wire ? 0.35 : 0.08,
    interactive: !spec.wire,
  };
  heroGroup.add(mesh);
  heroMeshes.push(mesh);
});

/* ---------------- STORY: wireframe monolith ---------------- */
const storyGroup = new THREE.Group();
scene.add(storyGroup);
const storyMaterials = [];
const monolith = new THREE.Mesh(
  new THREE.IcosahedronGeometry(3.4, 1),
  new THREE.MeshStandardMaterial({
    color: PALETTE.violet, wireframe: true, transparent: true,
    emissive: PALETTE.violet, emissiveIntensity: 0.5,
  })
);
const monolithCore = new THREE.Mesh(
  new THREE.IcosahedronGeometry(2.1, 0),
  new THREE.MeshStandardMaterial({
    color: 0x14121f, roughness: 0.15, metalness: 0.9, flatShading: true, transparent: true,
    emissive: PALETTE.cyan, emissiveIntensity: 0.06,
  })
);
storyGroup.add(monolith, monolithCore);
storyMaterials.push(monolith.material, monolithCore.material);
const storySatellites = [];
for (let index = 0; index < 5; index++) {
  const satellite = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: [PALETTE.cyan, PALETTE.coral, PALETTE.lime][index % 3],
      roughness: 0.3, metalness: 0.6, flatShading: true, transparent: true,
      emissive: [PALETTE.cyan, PALETTE.coral, PALETTE.lime][index % 3], emissiveIntensity: 0.25,
    })
  );
  satellite.userData.orbit = { radius: 4.4 + index * 0.5, speed: 0.25 + index * 0.07, phase: index * 1.9, tilt: index * 0.5 };
  storyGroup.add(satellite);
  storySatellites.push(satellite);
  storyMaterials.push(satellite.material);
}

/* ---------------- GALLERY: generative art on a 3D helix ---------------- */
const PIECES = [
  { title: 'Chromatic Drift', year: '2026' },
  { title: 'Orbital Bloom', year: '2026' },
  { title: 'Signal Lattice', year: '2025' },
  { title: 'Liquid Chrome', year: '2025' },
  { title: 'Neon Relic', year: '2025' },
  { title: 'Gravity Well', year: '2024' },
  { title: 'Prism Field', year: '2024' },
  { title: 'Static Garden', year: '2024' },
  { title: 'Phase Shift', year: '2023' },
  { title: 'Afterglow', year: '2023' },
];
const ART_COLORS = ['#7c5cff', '#4de3ff', '#ff5c7a', '#d4ff4f', '#f2f1f7'];

function makeArtTexture(pieceIndex) {
  const width = 512, height = 640;
  const art = document.createElement('canvas');
  art.width = width; art.height = height;
  const ctx = art.getContext('2d');
  const rand = mulberry32(pieceIndex * 1013 + 77);
  const pick = () => ART_COLORS[Math.floor(rand() * ART_COLORS.length)];

  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#100e1c');
  bgGrad.addColorStop(1, '#07070b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const style = pieceIndex % 5;
  if (style === 0) {
    for (let blob = 0; blob < 7; blob++) {
      const x = rand() * width, y = rand() * height * 0.85, r = 60 + rand() * 160;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const color = pick();
      grad.addColorStop(0, color + 'ee');
      grad.addColorStop(1, color + '00');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (style === 1) {
    const cx = width * (0.3 + rand() * 0.4), cy = height * (0.3 + rand() * 0.3);
    for (let ring = 26; ring > 0; ring--) {
      ctx.beginPath();
      ctx.arc(cx, cy, ring * 14 + rand() * 6, 0, Math.PI * 2);
      ctx.strokeStyle = pick() + (ring % 3 === 0 ? 'ff' : '66');
      ctx.lineWidth = 2 + rand() * 7;
      ctx.stroke();
    }
  } else if (style === 2) {
    for (let line = 0; line < 46; line++) {
      ctx.beginPath();
      const baseY = line * 14;
      for (let x = 0; x <= width; x += 8) {
        const y = baseY + Math.sin(x * 0.02 + line * 0.55) * (14 + rand() * 22);
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = pick() + 'bb';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  } else if (style === 3) {
    const cell = 52;
    for (let gy = 0; gy < 12; gy++) {
      for (let gx = 0; gx < 10; gx++) {
        const r = 4 + rand() * 20;
        ctx.beginPath();
        ctx.arc(gx * cell + 26, gy * cell + 26, r, 0, Math.PI * 2);
        ctx.fillStyle = pick() + (rand() > 0.5 ? 'dd' : '55');
        ctx.fill();
      }
    }
  } else {
    for (let ribbon = 0; ribbon < 9; ribbon++) {
      ctx.beginPath();
      ctx.moveTo(-30, rand() * height);
      ctx.bezierCurveTo(width * 0.3, rand() * height, width * 0.7, rand() * height, width + 30, rand() * height);
      ctx.strokeStyle = pick() + 'cc';
      ctx.lineWidth = 8 + rand() * 30;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 0.16;
  for (let dot = 0; dot < 900; dot++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
    ctx.fillRect(rand() * width, rand() * height, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(7,7,11,0.82)';
  ctx.fillRect(0, height - 92, width, 92);
  ctx.fillStyle = '#f2f1f7';
  ctx.font = '700 30px Archivo, Arial, sans-serif';
  ctx.fillText(PIECES[pieceIndex].title.toUpperCase(), 26, height - 50);
  ctx.fillStyle = '#9b98ad';
  ctx.font = '500 19px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(`NORB STUDIO — ${String(pieceIndex + 1).padStart(2, '0')} / ${PIECES[pieceIndex].year}`, 26, height - 20);

  ctx.strokeStyle = 'rgba(242,241,247,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, width - 12, height - 12);

  const texture = new THREE.CanvasTexture(art);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const galleryGroup = new THREE.Group();
scene.add(galleryGroup);
const HELIX_TURNS = 2;
const HELIX_SPACING = 1.7;
const helixCards = [];
const cardGeometry = new THREE.PlaneGeometry(3, 3.75);
PIECES.forEach((piece, index) => {
  const material = new THREE.MeshBasicMaterial({
    map: makeArtTexture(index),
    transparent: true,
    side: THREE.DoubleSide,
  });
  const card = new THREE.Mesh(cardGeometry, material);
  card.userData.angle = index * ((Math.PI * 2 * HELIX_TURNS) / PIECES.length);
  card.userData.height = -index * HELIX_SPACING;
  galleryGroup.add(card);
  helixCards.push(card);
});
const helixAxis = new THREE.Mesh(
  new THREE.CylinderGeometry(0.025, 0.025, PIECES.length * HELIX_SPACING + 6, 8),
  new THREE.MeshBasicMaterial({ color: PALETTE.violet, transparent: true, opacity: 0.5 })
);
helixAxis.position.y = -(PIECES.length - 1) * HELIX_SPACING * 0.5;
galleryGroup.add(helixAxis);
const helixBeads = [];
PIECES.forEach((piece, index) => {
  const bead = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 12, 12),
    new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true })
  );
  bead.position.y = -index * HELIX_SPACING;
  galleryGroup.add(bead);
  helixBeads.push(bead);
});

const pieceIndexEl = document.getElementById('pieceIndex');
const pieceTitleEl = document.getElementById('pieceTitle');
const pieceYearEl = document.getElementById('pieceYear');
const pieceProgressEl = document.getElementById('pieceProgress');
let activePiece = -1;

function layoutHelix() {
  const aspect = window.innerWidth / window.innerHeight;
  const radius = aspect < 0.8 ? 2.5 : aspect < 1.2 ? 3.8 : 5.2;
  const cardScale = aspect < 0.8 ? 0.72 : aspect < 1.2 ? 0.88 : 1;
  galleryGroup.position.x = aspect < 0.8 ? 0 : aspect < 1.2 ? 0.8 : 1.7;
  helixCards.forEach((card) => {
    const angle = card.userData.angle;
    card.position.set(Math.sin(angle) * radius, card.userData.height, Math.cos(angle) * radius);
    card.rotation.y = angle;
    card.scale.setScalar(cardScale);
  });
}

/* ---------------- CONTACT: reactive ring ---------------- */
const contactGroup = new THREE.Group();
scene.add(contactGroup);
const contactMaterials = [];
const contactRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.6, 0.55, 30, 90),
  new THREE.MeshStandardMaterial({
    color: PALETTE.violet, roughness: 0.16, metalness: 0.8, transparent: true,
    emissive: PALETTE.violet, emissiveIntensity: 0.12,
  })
);
contactRing.rotation.set(0.9, 0.4, 0.2);
contactGroup.add(contactRing);
contactMaterials.push(contactRing.material);
const contactOrbs = [];
for (let index = 0; index < 4; index++) {
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.3 + index * 0.09, 24, 24),
    new THREE.MeshStandardMaterial({
      color: [PALETTE.cyan, PALETTE.coral, PALETTE.lime, PALETTE.ink][index],
      roughness: 0.2, metalness: 0.7, transparent: true,
      emissive: [PALETTE.cyan, PALETTE.coral, PALETTE.lime, PALETTE.ink][index], emissiveIntensity: 0.15,
    })
  );
  orb.userData.orbit = { radius: 3.6 + index * 0.4, speed: 0.4 + index * 0.12, phase: index * 2.1 };
  contactGroup.add(orb);
  contactOrbs.push(orb);
  contactMaterials.push(orb.material);
}
let contactPulse = 0;

/* ---------------- SCROLL CHOREOGRAPHY ---------------- */
const sections = {
  hero: document.getElementById('hero'),
  story: document.getElementById('story'),
  gallery: document.getElementById('gallery'),
  contact: document.getElementById('contact'),
};
let metrics = {};
function measure() {
  const vh = window.innerHeight;
  metrics = {
    vh,
    storyTop: sections.story.offsetTop,
    storyBottom: sections.story.offsetTop + sections.story.offsetHeight,
    galleryTop: sections.gallery.offsetTop,
    galleryHeight: sections.gallery.offsetHeight,
    contactTop: sections.contact.offsetTop,
  };
}
measure();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
setTimeout(measure, 2500);

const weights = { hero: 1, story: 0, gallery: 0, contact: 0 };
let helixProgress = 0;

function updateScrollTargets(dt) {
  const y = window.scrollY;
  const vh = metrics.vh || window.innerHeight;
  const targets = {
    hero: 1 - smoothstep(y, vh * 0.12, vh * 0.95),
    story:
      smoothstep(y, metrics.storyTop - vh, metrics.storyTop - vh * 0.3) *
      (1 - smoothstep(y, metrics.galleryTop - vh * 0.95, metrics.galleryTop - vh * 0.35)),
    gallery:
      smoothstep(y, metrics.galleryTop - vh * 0.8, metrics.galleryTop - vh * 0.1) *
      (1 - smoothstep(y, metrics.galleryTop + metrics.galleryHeight - vh * 1.05, metrics.galleryTop + metrics.galleryHeight - vh * 0.5)),
    contact: smoothstep(y, metrics.contactTop - vh * 0.9, metrics.contactTop - vh * 0.3),
  };
  for (const key of Object.keys(weights)) weights[key] = lerp(weights[key], targets[key], damp(6.5, dt));

  const rawProgress = clamp((y - metrics.galleryTop) / Math.max(1, metrics.galleryHeight - vh), 0, 1);
  helixProgress = lerp(helixProgress, rawProgress, damp(6, dt));

  const floatIndex = helixProgress * (PIECES.length - 1);
  const nearest = clamp(Math.round(floatIndex), 0, PIECES.length - 1);
  if (nearest !== activePiece && weights.gallery > 0.2) {
    activePiece = nearest;
    pieceIndexEl.textContent = `${String(nearest + 1).padStart(2, '0')} / ${PIECES.length}`;
    pieceTitleEl.textContent = PIECES[nearest].title;
    pieceYearEl.textContent = PIECES[nearest].year;
  }
  pieceProgressEl.style.width = (helixProgress * 100).toFixed(1) + '%';
}

function applyGroupWeight(group, materials, weight, baseScale = 1) {
  group.visible = weight > 0.015;
  if (!group.visible) return;
  const scale = baseScale * (0.75 + 0.25 * weight);
  group.scale.setScalar(scale);
  materials.forEach((material) => { material.opacity = weight; });
}

/* ---------------- POINTER / RAYCAST / CURSOR ---------------- */
const pointer = new THREE.Vector2(-10, -10);
const pointerSmooth = new THREE.Vector2(0, 0);
const raycaster = new THREE.Raycaster();
let hoveredMesh = null;
let cursorX = -100, cursorY = -100, ringX = -100, ringY = -100;
let domHot = false;
const cursorDot = document.querySelector('.cursor-dot');
const cursorRing = document.querySelector('.cursor-ring');

window.addEventListener('pointermove', (event) => {
  cursorX = event.clientX;
  cursorY = event.clientY;
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener('pointerdown', () => {
  if (hoveredMesh) {
    hoveredMesh.userData.impulse.set(
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 9,
      (Math.random() - 0.5) * 5
    );
    contactPulse = 1;
  }
});
document.addEventListener('pointerover', (event) => {
  domHot = !!event.target.closest('a, button, input, select, textarea, .field, .story-block');
});

function updateHeroInteraction() {
  if (weights.hero < 0.4 || isCoarse) {
    if (hoveredMesh) {
      hoveredMesh.userData.targetScale = 1;
      hoveredMesh.userData.targetEmissive = hoveredMesh.userData.baseEmissive;
      hoveredMesh = null;
    }
    return;
  }
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(heroMeshes.filter((mesh) => mesh.userData.interactive));
  const next = hits.length ? hits[0].object : null;
  if (next !== hoveredMesh) {
    if (hoveredMesh) {
      hoveredMesh.userData.targetScale = 1;
      hoveredMesh.userData.targetEmissive = hoveredMesh.userData.baseEmissive;
    }
    hoveredMesh = next;
    if (hoveredMesh) {
      hoveredMesh.userData.targetScale = 1.3;
      hoveredMesh.userData.targetEmissive = 0.6;
    }
  }
}

/* ---------------- FORM: tactile 3D fields ---------------- */
document.querySelectorAll('.field').forEach((field) => {
  field.addEventListener('pointermove', (event) => {
    if (isCoarse) return;
    const rect = field.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    const rotateX = (0.5 - ny) * 9;
    const rotateY = (nx - 0.5) * 11;
    field.style.transform = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(14px)`;
    contactPulse = Math.min(1, contactPulse + 0.05);
  });
  field.addEventListener('pointerleave', () => { field.style.transform = ''; });
  field.addEventListener('focusin', () => { contactPulse = 1; });
});

document.querySelectorAll('[data-magnetic]').forEach((element) => {
  element.addEventListener('pointermove', (event) => {
    if (isCoarse) return;
    const rect = element.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    element.style.transform = `translate(${dx * 0.12}px, ${dy * 0.22}px)`;
  });
  element.addEventListener('pointerleave', () => { element.style.transform = ''; });
});

const form = document.getElementById('contactForm');
const submitBtn = document.getElementById('submitBtn');
const formStatus = document.getElementById('formStatus');
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!form.checkValidity()) {
    formStatus.textContent = 'A few fields are still empty — the void refuses incomplete transmissions.';
    formStatus.classList.add('error');
    form.reportValidity();
    return;
  }
  formStatus.classList.remove('error');
  formStatus.textContent = 'Transmission received. We reply within two orbits (48h).';
  submitBtn.textContent = 'Idea received ✓';
  submitBtn.classList.add('sent');
  contactPulse = 1;
});

/* ---------------- REVEALS ---------------- */
const observer = new IntersectionObserver(
  (entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }),
  { threshold: 0.15 }
);
document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));

/* ---------------- RESIZE ---------------- */
function layoutHero() {
  const aspect = window.innerWidth / window.innerHeight;
  const xFactor = clamp(aspect / 1.35, 0.34, 1);
  const groupScale = aspect < 0.8 ? 0.78 : 1;
  heroMeshes.forEach((mesh) => {
    const base = mesh.userData.basePos;
    mesh.userData.layoutPos = new THREE.Vector3(base.x * xFactor, base.y, base.z);
  });
  heroGroup.userData.scale = groupScale;
  storyGroup.position.set(aspect < 0.8 ? 0 : 6.2, aspect < 0.8 ? 3.4 : 0.4, -6);
  storyGroup.userData.scale = aspect < 0.8 ? 0.6 : 1;
  contactGroup.position.set(aspect < 0.8 ? 0 : 6.4, aspect < 0.8 ? 4.6 : 0.6, -5);
  contactGroup.userData.scale = aspect < 0.8 ? 0.55 : 1;
}
function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  layoutHero();
  layoutHelix();
  measure();
}
layoutHero();
layoutHelix();
window.addEventListener('resize', onResize);

/* ---------------- MAIN LOOP ---------------- */
const clock = new THREE.Clock();
const heroMaterials = heroMeshes.map((mesh) => mesh.material);
let lastTime = performance.now();

function animate() {
  const elapsed = clock.getElapsedTime();
  const now = performance.now();
  const dt = clamp((now - lastTime) / 1000, 0.001, 0.1);
  lastTime = now;
  const motion = reducedMotion ? 0.25 : 1;

  updateScrollTargets(dt);
  updateHeroInteraction();

  pointerSmooth.x = lerp(pointerSmooth.x, pointer.x > -5 ? pointer.x : 0, damp(2.5, dt));
  pointerSmooth.y = lerp(pointerSmooth.y, pointer.y > -5 ? pointer.y : 0, damp(2.5, dt));
  camera.position.x = pointerSmooth.x * 0.9 * motion;
  camera.position.y = pointerSmooth.y * 0.6 * motion;
  camera.lookAt(0, 0, 0);

  stars.rotation.y = elapsed * 0.008 * motion;
  stars.rotation.x = Math.sin(elapsed * 0.05) * 0.02 * motion;

  /* hero */
  applyGroupWeight(heroGroup, heroMaterials, weights.hero, heroGroup.userData.scale || 1);
  if (heroGroup.visible) {
    heroMeshes.forEach((mesh) => {
      const data = mesh.userData;
      const layout = data.layoutPos || data.basePos;
      mesh.position.x = layout.x;
      mesh.position.z = layout.z;
      mesh.position.y = layout.y + Math.sin(elapsed * 0.7 + data.floatPhase) * data.floatAmp * motion;
      mesh.rotation.x += (data.spin.x * 0.01 + data.impulse.x * 0.016) * motion;
      mesh.rotation.y += (data.spin.y * 0.01 + data.impulse.y * 0.016) * motion;
      mesh.rotation.z += data.impulse.z * 0.016 * motion;
      data.impulse.multiplyScalar(0.955);
      const scale = lerp(mesh.scale.x, data.targetScale, damp(8, dt));
      mesh.scale.setScalar(scale);
      mesh.material.emissiveIntensity = lerp(mesh.material.emissiveIntensity, data.targetEmissive, damp(8, dt));
    });
  }

  /* story */
  applyGroupWeight(storyGroup, storyMaterials, weights.story, storyGroup.userData.scale || 1);
  if (storyGroup.visible) {
    monolith.rotation.y = elapsed * 0.18 * motion;
    monolith.rotation.x = Math.sin(elapsed * 0.2) * 0.3 * motion;
    monolithCore.rotation.y = -elapsed * 0.3 * motion;
    monolithCore.rotation.z = elapsed * 0.14 * motion;
    storySatellites.forEach((satellite) => {
      const orbit = satellite.userData.orbit;
      const angle = elapsed * orbit.speed * motion + orbit.phase;
      satellite.position.set(
        Math.cos(angle) * orbit.radius,
        Math.sin(angle * 0.9 + orbit.tilt) * 1.8,
        Math.sin(angle) * orbit.radius * 0.5
      );
      satellite.rotation.y = angle * 2;
    });
  }

  /* gallery helix */
  applyGroupWeight(galleryGroup, [...helixCards.map((card) => card.material), helixAxis.material, ...helixBeads.map((bead) => bead.material)], weights.gallery, 1);
  if (galleryGroup.visible) {
    const floatIndex = helixProgress * (PIECES.length - 1);
    galleryGroup.rotation.y = -floatIndex * ((Math.PI * 2 * HELIX_TURNS) / PIECES.length) + Math.sin(elapsed * 0.3) * 0.02 * motion;
    galleryGroup.position.y = floatIndex * HELIX_SPACING;
    helixAxis.material.opacity = weights.gallery * 0.5;
    helixCards.forEach((card, index) => {
      const dist = Math.abs(index - floatIndex);
      const focus = clamp(1 - dist * 0.35, 0.35, 1);
      card.material.opacity = weights.gallery * focus;
      const baseScale = card.scale.x;
      const target = (window.innerWidth / window.innerHeight < 0.8 ? 0.72 : window.innerWidth / window.innerHeight < 1.2 ? 0.88 : 1) * (1 + clamp(1 - dist, 0, 1) * 0.12);
      card.scale.setScalar(lerp(baseScale, target, damp(8, dt)));
    });
    helixBeads.forEach((bead, index) => {
      bead.material.opacity = weights.gallery * clamp(1 - Math.abs(index - floatIndex) * 0.3, 0.2, 1);
    });
  }

  /* contact */
  contactPulse = Math.max(0, contactPulse - 0.02);
  applyGroupWeight(contactGroup, contactMaterials, weights.contact, (contactGroup.userData.scale || 1) * (1 + contactPulse * 0.1));
  if (contactGroup.visible) {
    contactRing.rotation.x += (0.004 + contactPulse * 0.02) * motion;
    contactRing.rotation.y += (0.006 + contactPulse * 0.025) * motion;
    contactRing.material.emissiveIntensity = 0.12 + contactPulse * 0.5;
    contactOrbs.forEach((orb) => {
      const orbit = orb.userData.orbit;
      const angle = elapsed * orbit.speed * motion + orbit.phase;
      orb.position.set(Math.cos(angle) * orbit.radius, Math.sin(angle * 1.3) * 1.6, Math.sin(angle) * orbit.radius * 0.4);
    });
  }

  /* cursor */
  if (!isCoarse) {
    ringX = lerp(ringX, cursorX, damp(11, dt));
    ringY = lerp(ringY, cursorY, damp(11, dt));
    cursorDot.style.transform = `translate(${cursorX - 3}px, ${cursorY - 3}px)`;
    const ringSize = document.body.classList.contains('cursor-hot') ? 56 : 34;
    cursorRing.style.transform = `translate(${ringX - ringSize / 2}px, ${ringY - ringSize / 2}px)`;
    document.body.classList.toggle('cursor-hot', domHot || !!hoveredMesh);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
