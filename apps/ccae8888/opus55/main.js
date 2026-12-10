import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const isMobile = matchMedia('(max-width: 820px)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- loader ---------- */
const loader = document.getElementById('loader');
const loaderName = document.getElementById('loaderName');
const loaderBar = document.getElementById('loaderBar');
const NAME = 'NORB STUDIO · ';
let typed = 0;
const typer = setInterval(() => {
  typed = (typed + 1) % (NAME.length + 1);
  loaderName.textContent = NAME.slice(0, typed);
}, 90);
const loadStart = performance.now();
const LOAD_TIME = 1600;
function tickLoader() {
  const t = clamp((performance.now() - loadStart) / LOAD_TIME);
  loaderBar.style.width = (t * 100).toFixed(1) + '%';
  if (t < 1) requestAnimationFrame(tickLoader);
  else {
    clearInterval(typer);
    loader.classList.add('done');
    document.body.classList.remove('is-loading');
    document.body.classList.add('ready');
  }
}
requestAnimationFrame(tickLoader);

/* ---------- shared ---------- */
function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.1;
  return r;
}
const palette = [0xff4fd8, 0x7a5cff, 0x00e5ff, 0xffd23f, 0x5effa8, 0xff6b3d];

/* ---------- hero ---------- */
const heroCanvas = document.getElementById('heroCanvas');
const heroR = makeRenderer(heroCanvas);
const heroScene = new THREE.Scene();
heroScene.fog = new THREE.Fog(0x07060d, 14, 34);
const pmrem = new THREE.PMREMGenerator(heroR);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
heroScene.environment = envTex;
const heroCam = new THREE.PerspectiveCamera(isMobile ? 60 : 45, 1, 0.1, 100);
heroCam.position.set(0, 0, 16);

heroScene.add(new THREE.AmbientLight(0xffffff, 0.3));
const l1 = new THREE.PointLight(0xff4fd8, 120, 40); l1.position.set(-8, 5, 6); heroScene.add(l1);
const l2 = new THREE.PointLight(0x00e5ff, 120, 40); l2.position.set(8, -4, 6); heroScene.add(l2);
const cursorLight = new THREE.PointLight(0xffffff, 60, 14); cursorLight.position.set(0, 0, 5); heroScene.add(cursorLight);

const world = new THREE.Group();
heroScene.add(world);

const geos = [
  new THREE.IcosahedronGeometry(1.2, 0),
  new THREE.TorusKnotGeometry(0.8, 0.28, 160, 24),
  new THREE.TorusGeometry(1, 0.35, 32, 80),
  new THREE.OctahedronGeometry(1.2, 0),
  new THREE.BoxGeometry(1.6, 1.6, 1.6, 4, 4, 4),
  new THREE.SphereGeometry(1, 64, 64),
  new THREE.ConeGeometry(1, 1.8, 5),
  new THREE.DodecahedronGeometry(1.1, 0),
  new THREE.CapsuleGeometry(0.55, 1.2, 12, 24),
];

const shapes = [];
const COUNT = isMobile ? 14 : 22;
for (let i = 0; i < COUNT; i++) {
  const color = new THREE.Color(palette[i % palette.length]);
  const kind = i % 3;
  const mat = kind === 0
    ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.1, roughness: 0.05, transmission: 0.9, thickness: 1.5, ior: 1.5, iridescence: 1, clearcoat: 1 })
    : kind === 1
      ? new THREE.MeshStandardMaterial({ color, metalness: 0.9, roughness: 0.18 })
      : new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.35, clearcoat: 1, sheen: 1, sheenColor: new THREE.Color(0xffffff) });
  const mesh = new THREE.Mesh(geos[i % geos.length], mat);
  const r = 4 + Math.random() * 7;
  const a = Math.random() * Math.PI * 2;
  const home = new THREE.Vector3(Math.cos(a) * r * (isMobile ? 0.6 : 1.25), (Math.random() - 0.5) * (isMobile ? 14 : 9), -Math.random() * 10 + 1);
  if (i === 0) home.set(isMobile ? 1.2 : 4.2, isMobile ? 2.6 : 0.6, 2);
  mesh.position.copy(home);
  const s = i === 0 ? 1.9 : 0.45 + Math.random() * 0.8;
  mesh.scale.setScalar(s);
  mesh.userData = {
    home, baseScale: s, baseColor: color.clone(), hoverColor: new THREE.Color(palette[(i + 2) % palette.length]),
    spin: new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0),
    phase: Math.random() * 10, hover: 0, vel: new THREE.Vector3(), kick: 0,
  };
  mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
  world.add(mesh);
  shapes.push(mesh);
}

// particle dust
const dustGeo = new THREE.BufferGeometry();
const DUST = 900;
const dpos = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) {
  dpos[i * 3] = (Math.random() - 0.5) * 40;
  dpos[i * 3 + 1] = (Math.random() - 0.5) * 24;
  dpos[i * 3 + 2] = (Math.random() - 0.5) * 30 - 5;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.05, color: 0xbfb4ff, transparent: true, opacity: 0.7, depthWrite: false }));
heroScene.add(dust);

// wire ring
const ring = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.015, 8, 200), new THREE.MeshBasicMaterial({ color: 0x7a5cff, transparent: true, opacity: 0.5 }));
ring.rotation.x = Math.PI / 2.3;
ring.position.z = -4;
heroScene.add(ring);

const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2(9, 9);
const ptrSmooth = new THREE.Vector2();
let dragging = false, dragX = 0, dragY = 0, worldRotY = 0, worldRotX = 0, rotVelY = 0, rotVelX = 0;
let hovered = null;

function setPtr(e) {
  const rect = heroCanvas.getBoundingClientRect();
  ptr.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ptr.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}
heroCanvas.addEventListener('pointermove', (e) => {
  setPtr(e);
  if (dragging) {
    rotVelY = (e.clientX - dragX) * 0.004;
    rotVelX = (e.clientY - dragY) * 0.003;
    dragX = e.clientX; dragY = e.clientY;
  }
});
heroCanvas.addEventListener('pointerdown', (e) => {
  setPtr(e);
  dragging = true; dragX = e.clientX; dragY = e.clientY;
  ray.setFromCamera(ptr, heroCam);
  const hit = ray.intersectObjects(shapes)[0];
  if (hit) {
    const m = hit.object;
    m.userData.kick = 1;
    m.userData.vel.copy(hit.face.normal).transformDirection(m.matrixWorld).multiplyScalar(-0.35);
    m.userData.spin.multiplyScalar(-1).addScalar(Math.random() * 2);
  }
});
addEventListener('pointerup', () => { dragging = false; });
heroCanvas.addEventListener('pointerleave', () => { ptr.set(9, 9); });

function sizeRenderer(r, cam, el) {
  const w = el.clientWidth, h = el.clientHeight;
  if (r.domElement.width !== Math.floor(w * r.getPixelRatio()) || r.domElement.height !== Math.floor(h * r.getPixelRatio())) {
    r.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
}

const clock = new THREE.Clock();
const ZERO2 = new THREE.Vector2();
const tmpV = new THREE.Vector3();
function renderHero(t, dt) {
  sizeRenderer(heroR, heroCam, heroCanvas);
  const p = ptr.x > 5 ? ZERO2 : ptr;
  ptrSmooth.lerp(p, 0.06);

  if (!dragging) { rotVelY *= 0.94; rotVelX *= 0.94; }
  worldRotY += rotVelY + 0.0008;
  worldRotX = clamp(worldRotX + rotVelX, -0.5, 0.5) * 0.98;
  world.rotation.y = worldRotY * 0.4 + ptrSmooth.x * 0.15;
  world.rotation.x = worldRotX + -ptrSmooth.y * 0.1;

  heroCam.position.x = ptrSmooth.x * 1.2;
  heroCam.position.y = ptrSmooth.y * 0.8 + scrollY * 0.004;
  heroCam.lookAt(0, scrollY * 0.002, 0);

  tmpV.set(ptrSmooth.x, ptrSmooth.y, 0.5).unproject(heroCam).sub(heroCam.position).normalize();
  cursorLight.position.copy(heroCam.position).addScaledVector(tmpV, 10);

  ray.setFromCamera(ptr, heroCam);
  const hit = ptr.x > 5 ? null : ray.intersectObjects(shapes)[0];
  hovered = hit ? hit.object : null;
  heroCanvas.style.cursor = hovered ? 'pointer' : '';

  for (const m of shapes) {
    const u = m.userData;
    u.hover = lerp(u.hover, m === hovered ? 1 : 0, 0.1);
    u.kick *= 0.95;
    u.home.add(u.vel);
    u.vel.multiplyScalar(0.93);
    m.position.x = lerp(m.position.x, u.home.x + Math.sin(t * 0.5 + u.phase) * 0.4, 0.08);
    m.position.y = lerp(m.position.y, u.home.y + Math.cos(t * 0.6 + u.phase) * 0.5, 0.08);
    m.position.z = lerp(m.position.z, u.home.z + u.hover * 1.2, 0.08);
    const spd = 1 + u.hover * 4 + u.kick * 10;
    m.rotation.x += u.spin.x * dt * spd;
    m.rotation.y += u.spin.y * dt * spd + 0.002;
    const s = u.baseScale * (1 + u.hover * 0.25 + Math.sin(u.kick * Math.PI) * 0.3);
    m.scale.setScalar(s);
    m.material.color.copy(u.baseColor).lerp(u.hoverColor, u.hover);
    if (m.material.emissive) m.material.emissive.copy(u.hoverColor).multiplyScalar(u.hover * 0.35);
    // softly return to bounds
    u.home.x = clamp(u.home.x, -14, 14); u.home.y = clamp(u.home.y, -9, 9); u.home.z = clamp(u.home.z, -12, 4);
  }
  dust.rotation.y = t * 0.02;
  ring.rotation.z = t * 0.1;
  l1.position.x = Math.sin(t * 0.4) * 9;
  l2.position.y = Math.cos(t * 0.3) * 6;
  heroR.render(heroScene, heroCam);
}

/* ---------- gallery helix ---------- */
const works = [
  ['Chromatic Drift', 'Generative sculpture · 2026'], ['Soft Machines', 'Brand world · 2025'],
  ['Orbital Bloom', 'Music visual · 2025'], ['Glass Choir', 'Installation · 2024'],
  ['Neon Monolith', 'Motion study · 2024'], ['Liquid Grammar', 'Typography in 3D · 2024'],
  ['Pressure Garden', 'Interactive · 2023'], ['Halo Engine', 'Brand film · 2023'],
  ['Velvet Static', 'Print series · 2023'], ['Prism Hours', 'Installation · 2022'],
  ['Kinetic Fog', 'Music visual · 2022'], ['Paper Planets', 'Editorial · 2022'],
  ['Mute Signal', 'Generative · 2021'], ['Tidal Lattice', 'Sculpture · 2021'],
  ['Hollow Sun', 'Motion study · 2020'], ['First Cube', 'Where it began · 2019'],
];

function rand(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
function paintArt(i) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 512;
  const g = c.getContext('2d');
  const R = rand(i * 977 + 13);
  const cols = ['#ff4fd8', '#7a5cff', '#00e5ff', '#ffd23f', '#5effa8', '#ff6b3d', '#10b0ff'];
  const pick = () => cols[Math.floor(R() * cols.length)];
  const bg = g.createLinearGradient(0, 0, 384, 512);
  bg.addColorStop(0, ['#120c2a', '#1b0b1f', '#06162a', '#1a1408'][i % 4]);
  bg.addColorStop(1, '#05040a');
  g.fillStyle = bg; g.fillRect(0, 0, 384, 512);
  const style = i % 4;
  if (style === 0) {
    for (let k = 0; k < 6; k++) {
      const x = R() * 384, y = R() * 512, r = 60 + R() * 160;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, pick()); rg.addColorStop(1, 'transparent');
      g.globalCompositeOperation = 'lighter'; g.fillStyle = rg; g.fillRect(0, 0, 384, 512);
    }
  } else if (style === 1) {
    g.lineWidth = 2;
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = pick(); g.globalAlpha = 0.7;
      g.beginPath();
      for (let x = 0; x <= 384; x += 8) g.lineTo(x, 256 + Math.sin(x * 0.02 + k * 0.3) * (40 + k * 4) * Math.cos(k * 0.2));
      g.stroke();
    }
  } else if (style === 2) {
    for (let k = 0; k < 9; k++) {
      g.save(); g.translate(192, 256); g.rotate(R() * Math.PI);
      const s = 260 - k * 26;
      const lg = g.createLinearGradient(-s / 2, 0, s / 2, 0);
      lg.addColorStop(0, pick()); lg.addColorStop(1, pick());
      g.fillStyle = lg; g.globalAlpha = 0.55; g.fillRect(-s / 2, -s / 2, s, s); g.restore();
    }
  } else {
    for (let k = 0; k < 14; k++) {
      g.beginPath(); g.globalAlpha = 0.85;
      g.arc(192, 256 + (k - 7) * 6, 170 - k * 11, 0, Math.PI * 2);
      g.strokeStyle = pick(); g.lineWidth = 5 + R() * 8; g.stroke();
    }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(255,255,255,${R() * 0.06})`; g.fillRect(R() * 384, R() * 512, 1, 1); }
  g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 20px Arial';
  g.fillText(works[i][0].toUpperCase(), 22, 480);
  g.font = '12px Arial'; g.fillStyle = 'rgba(255,255,255,.5)';
  g.fillText('NORB STUDIO — N°' + String(i + 1).padStart(2, '0'), 22, 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const galCanvas = document.getElementById('galleryCanvas');
const galR = makeRenderer(galCanvas);
const galScene = new THREE.Scene();
galScene.fog = new THREE.Fog(0x0b0820, 10, 24);
const galCam = new THREE.PerspectiveCamera(isMobile ? 62 : 42, 1, 0.1, 100);
const helix = new THREE.Group();
galScene.add(helix);
const RADIUS = isMobile ? 3.2 : 4.6, STEP = 0.9, ANG = Math.PI * 2 / 6.5;
const cards = works.map((w, i) => {
  const geo = new THREE.PlaneGeometry(2.1, 2.8, 16, 1);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) pos.setZ(k, -Math.pow(pos.getX(k), 2) * 0.12);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ map: paintArt(i), side: THREE.DoubleSide, transparent: true });
  const m = new THREE.Mesh(geo, mat);
  const a = i * ANG;
  m.position.set(Math.sin(a) * RADIUS, -i * STEP, Math.cos(a) * RADIUS);
  m.rotation.y = a;
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.2, 2.9)), new THREE.LineBasicMaterial({ color: palette[i % palette.length], transparent: true, opacity: 0.5 }));
  frame.position.z = -0.12;
  m.add(frame);
  helix.add(m);
  return m;
});
// spine
const spinePts = [];
for (let k = 0; k <= 400; k++) { const i = k / 400 * (works.length - 1); spinePts.push(new THREE.Vector3(Math.sin(i * ANG) * (RADIUS - 0.4), -i * STEP, Math.cos(i * ANG) * (RADIUS - 0.4))); }
helix.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePts), 400, 0.02, 6), new THREE.MeshBasicMaterial({ color: 0x7a5cff, transparent: true, opacity: 0.6 })));
const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, works.length * STEP + 6, 8), new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.4 }));
core.position.y = -(works.length - 1) * STEP / 2;
helix.add(core);
const gstars = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.04, color: 0x88e0ff, transparent: true, opacity: 0.6 }));
gstars.position.y = -6;
galScene.add(gstars);

const gallerySec = document.getElementById('gallery');
const giIndex = document.getElementById('giIndex'), giTitle = document.getElementById('giTitle'), giMeta = document.getElementById('giMeta'), gProg = document.getElementById('galleryProgress');
let galP = 0, galPS = 0, activeIdx = -1, galMouse = 0;
galCanvas.addEventListener('pointermove', (e) => { galMouse = (e.clientX / innerWidth) * 2 - 1; });

function renderGallery(t) {
  sizeRenderer(galR, galCam, galCanvas);
  const rect = gallerySec.getBoundingClientRect();
  galP = clamp(-rect.top / (rect.height - innerHeight));
  galPS = lerp(galPS, galP, 0.08);
  const f = galPS * (works.length - 1);
  helix.rotation.y = -f * ANG + galMouse * 0.15;
  helix.position.y = f * STEP;
  galCam.position.set(0, 0.4, RADIUS + (isMobile ? 6 : 6.2));
  galCam.lookAt(0, 0, RADIUS - 1);
  cards.forEach((m, i) => {
    const d = Math.abs(i - f);
    const k = clamp(1 - d / 2.5);
    m.scale.setScalar(0.8 + k * 0.35);
    m.material.opacity = 0.35 + k * 0.65;
    m.position.x = Math.sin(i * ANG) * (RADIUS + k * 0.8);
    m.position.z = Math.cos(i * ANG) * (RADIUS + k * 0.8);
    m.children[0].material.opacity = 0.2 + k * 0.8;
  });
  const idx = Math.round(f);
  if (idx !== activeIdx) {
    activeIdx = idx;
    giIndex.textContent = String(idx + 1).padStart(2, '0') + ' / ' + works.length;
    giTitle.textContent = works[idx][0];
    giMeta.textContent = works[idx][1];
  }
  gProg.style.height = (galPS * 100).toFixed(1) + '%';
  gstars.rotation.y = t * 0.03;
  galR.render(galScene, galCam);
}

/* ---------- story ---------- */
const highlight = /^(cube|geometry|light,|worlds|code,|hand\.|dark\.|still\.)$/i;
document.querySelectorAll('.reveal-words').forEach((h) => {
  h.innerHTML = h.textContent.trim().split(/\s+/).map((w) => `<span class="w${highlight.test(w) ? ' hl' : ''}">${w}</span>`).join(' ');
});
const chapters = [...document.querySelectorAll('[data-chapter]')];
const counters = [...document.querySelectorAll('[data-count]')];
function updateStory() {
  for (const ch of chapters) {
    const r = ch.getBoundingClientRect();
    const p = clamp((innerHeight - r.top) / (r.height));
    ch.style.setProperty('--p', p.toFixed(3));
    const words = ch.querySelectorAll('.w');
    const shown = Math.floor(clamp((p - 0.42) / 0.4) * words.length + 0.001);
    words.forEach((w, i) => w.classList.toggle('on', i < shown));
    if (ch.classList.contains('chapter-final')) {
      const k = clamp((p - 0.55) / 0.3);
      counters.forEach((c) => { c.textContent = Math.round(+c.dataset.count * k); });
    }
  }
}

/* ---------- contact form ---------- */
const form = document.getElementById('form3d');
const stage = form.parentElement;
stage.addEventListener('pointermove', (e) => {
  if (isMobile) return;
  const r = stage.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  form.style.setProperty('--ry', (x * 18).toFixed(2) + 'deg');
  form.style.setProperty('--rx', (-y * 14).toFixed(2) + 'deg');
});
stage.addEventListener('pointerleave', () => { form.style.removeProperty('--ry'); form.style.removeProperty('--rx'); });
form.querySelectorAll('.field').forEach((f) => {
  f.addEventListener('pointerenter', (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    f.style.setProperty('--my', (e.clientY - r.top) + 'px');
    f.classList.remove('ripple'); void f.offsetWidth; f.classList.add('ripple');
  });
  f.addEventListener('animationend', () => f.classList.remove('ripple', 'invalid'));
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  let ok = true;
  form.querySelectorAll('.field').forEach((f) => {
    const el = f.querySelector('input,textarea,select');
    if (!el.checkValidity()) { ok = false; f.classList.add('invalid'); }
  });
  const status = document.getElementById('formStatus');
  if (!ok) { status.style.color = '#ff4f6d'; status.textContent = 'A few fields still need some love.'; return; }
  status.style.color = '';
  status.textContent = 'Message received — we\'ll be in touch within two days. ✦';
  form.reset();
});

/* ---------- loop ---------- */
const heroSec = document.getElementById('hero');
function visible(el) { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (visible(heroSec)) renderHero(t, dt);
  if (visible(gallerySec)) renderGallery(t);
  updateStory();
  requestAnimationFrame(loop);
}
loop();
