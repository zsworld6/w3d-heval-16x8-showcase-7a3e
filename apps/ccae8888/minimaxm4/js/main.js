// Norb Studio — entry point. Builds the 3D world behind the loader, runs one render loop
// and turns scroll + pointer input into motion for every section.

import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, easeInOutCubic, nextFrame, wait, $, $$ } from './util.js';
import { createLightfield, createGrain } from './background.js';
import { buildEnvironment } from './env.js';
import { LetterCube, createLoader } from './loader.js';
import { createHero, createDust, makeGlowTexture } from './hero.js';
import { createMaterialFactory } from './materials.js';
import { createStory, createStoryDOM } from './story.js';
import { createGallery } from './gallery.js';
import { createContact } from './contact.js';
import { WORKS, renderArtwork } from './artworks.js';

const DISPLAY_FONT = '"Bricolage Grotesque", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const CAM_Z = 14;
const FOV = 40;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const body = document.body;
const S = { vw: window.innerWidth, vh: window.innerHeight, hero: { top: 0, height: window.innerHeight }, story: null, works: null, contact: null };
const P = { hero: 0, story: 0, worksIn: 0, works: 0, contactIn: 0, wipe2: 0, stage: 0 };
const pointer = { nx: 0, ny: 0, sx: 0, sy: 0, cx: -1, cy: -1, active: false, dirty: false };

// ------------------------------------------------------------------ DOM
const heroEl = $('#hero');
const wordmark = $('#hero-wordmark');
const labelId = $('.hero__label-id');
const labelName = $('.hero__label-name');
const labelHint = $('.hero__label-hint');
const wipeStory = $('#wipe-story');
const wipeContact = $('#wipe-contact');
const marqueeTrack = $('#marquee-track');
const caption = $('#works-caption');
const workTitle = $('#works-title');
const workMeta = $('#works-meta');
const workDesc = $('#works-desc');
const workCur = $('#works-cur');
const rail = $('#works-rail');
const header = $('#header');
const navLinks = $$('.nav__link');
const cursor = $('#cursor');
const menu = $('#menu');
const menuToggle = $('#menu-toggle');
const form = $('#contact-form');
const formWrap = $('.form-wrap');
const formNote = $('#form-note');
const fields = $$('.field', form);
const keyEls = $$('.field__key', form);
const sculptEl = $('#contact-sculpt');

const lightfield = createLightfield($('#lightfield'));
const grainTick = createGrain($('#grain'));
const storyDOM = createStoryDOM();

let marqueeHalf = 1;
function measure() {
  S.vw = window.innerWidth;
  S.vh = window.innerHeight;
  const y = window.scrollY;
  for (const k of ['hero', 'story', 'works', 'contact']) {
    const r = $(`#${k}`).getBoundingClientRect();
    S[k] = { top: r.top + y, height: r.height };
  }
  marqueeHalf = Math.max(1, marqueeTrack.scrollWidth / 2);
}

// ------------------------------------------------------------------ 3D world
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#stage'), antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  renderer = null;
}

const world = { ready: false, allReady: false, hero: null, story: null, gallery: null, contact: null, dust: null, materials: null };
let scene = null;
let camera = null;
let cube = null;
let loader = null;
let cursorLight = null;
let dprCap = S.vw < 720 ? 1.5 : 2;
let softwareGL = false;
let tier = 'pbr';

if (renderer) {
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  // Material tier: real GPUs get physically based materials, software renderers get matcaps.
  const detected = /swiftshader|llvmpipe|software/i.test(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '');
  const tierParam = new URLSearchParams(window.location.search).get('tier');
  tier = tierParam === 'pbr' || tierParam === 'matcap' ? tierParam : detected ? 'matcap' : 'pbr';
  softwareGL = tier === 'matcap';
  if (softwareGL) {
    dprCap = 1;
    // Matcaps bake their own highlights, so they need no filmic curve (keeps brand colours vivid).
    renderer.toneMapping = THREE.NoToneMapping;
  }

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(FOV, S.vw / S.vh, 0.1, 200);
  camera.position.set(0, 0, CAM_Z);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x222230, 0.75));
  const keyLight = new THREE.DirectionalLight(0xfff3e2, 2.3);
  keyLight.position.set(5, 8, 7);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x8b6cff, 1.7);
  rimLight.position.set(-7, -3, -5);
  scene.add(rimLight);
  cursorLight = new THREE.PointLight(0xd4ff3a, 0, 12, 2);
  scene.add(cursorLight);

  cube = new LetterCube({ displayFont: DISPLAY_FONT, monoFont: MONO_FONT });
  loader = createLoader({ cube, reducedMotion });
} else {
  body.classList.add('no-webgl', 'is-ready', 'is-loader-done');
}

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmpV = new THREE.Vector3();
const pointerWorld = new THREE.Vector3();
const keyPoints = keyEls.map(() => new THREE.Vector3());
const sculptPoint = new THREE.Vector3();
const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;

function applySize() {
  if (!renderer) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  renderer.setSize(S.vw, S.vh, false);
  camera.aspect = S.vw / S.vh;
  camera.updateProjectionMatrix();
  const halfW = halfH * camera.aspect;
  if (world.hero) world.hero.layout(camera.aspect, halfW, halfH);
  if (world.story) world.story.layout(camera.aspect, halfW, halfH);
  if (world.gallery) world.gallery.layout(camera.aspect, halfW, halfH);
  if (loader) loader.resize(S.vw, S.vh);
}

/** Project a viewport pixel onto the plane z = zPlane for the current camera pose. */
function screenToWorld(clientX, clientY, out, zPlane = 0) {
  tmpV.set((clientX / S.vw) * 2 - 1, -(clientY / S.vh) * 2 + 1, 0.5).unproject(camera).sub(camera.position);
  const k = (zPlane - camera.position.z) / tmpV.z;
  return out.copy(camera.position).addScaledVector(tmpV, k);
}

async function fontsReady() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('800 64px "Bricolage Grotesque"'),
        document.fonts.load('500 16px "JetBrains Mono"'),
        document.fonts.load('italic 400 64px "Instrument Serif"'),
      ]),
      wait(1600),
    ]);
  } catch (err) {
    /* fall back to system fonts */
  }
}

/** Render one object (with its parents) once into a 4×4 corner, so its shader pipeline is compiled off-screen. */
function warmUp(obj) {
  const chain = [];
  for (let o = obj; o && o !== scene; o = o.parent) chain.push(o);
  const prev = chain.map((o) => o.visible);
  chain.forEach((o) => {
    o.visible = true;
  });
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 4, 4);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  chain.forEach((o, i) => {
    o.visible = prev[i];
  });
  renderer.clear();
}

/** Resolves once the GPU has finished everything that was submitted so far (WebGL2 fence, never blocks). */
function gpuIdle() {
  const gl = renderer.getContext();
  if (!gl.fenceSync) return Promise.resolve();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return new Promise((resolve) => {
    const poll = () => {
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.TIMEOUT_EXPIRED) {
        setTimeout(poll, 12);
        return;
      }
      gl.deleteSync(sync);
      resolve();
    };
    setTimeout(poll, 12);
  });
}

async function init() {
  if (!renderer) return;
  const dbg = window.__norbDebug ? (label) => { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); console.log(`${label} @${performance.now().toFixed(0)}`); } : () => {};
  const glow = makeGlowTexture();
  loader.setTarget(0.1, 'Waking the cube');
  await nextFrame();

  loader.setTarget(0.3, 'Lighting the studio');
  world.materials = createMaterialFactory(tier);
  if (!softwareGL) scene.environment = buildEnvironment(renderer, 256);
  dbg('env submitted');
  await fontsReady();
  cube.redrawLetters();
  dbg('fonts');

  loader.setTarget(0.5, 'Casting shapes');
  await nextFrame();
  world.hero = createHero({ glowTexture: glow, materials: world.materials });
  scene.add(world.hero.group);
  world.dust = createDust(glow);
  scene.add(world.dust.points);
  applySize();
  dbg('hero built');

  loader.setTarget(0.7, 'Warming up shaders');
  await nextFrame();
  renderer.compile(scene, camera);
  // Compile the main shape pipeline off-screen; the smaller ones join a moment after the reveal.
  warmUp(world.hero.warmTargets[0]);
  loader.setTarget(0.95);
  dbg('warm submitted');
  await gpuIdle();
  dbg('gpu idle');

  world.ready = true;
  loader.ready();

  const later = () => initDeferred();
  setTimeout(later, 2300);
  window.addEventListener('scroll', later, { once: true, passive: true });
}

// The story, gallery and contact scenes are only needed once the visitor scrolls, so they are
// built afterwards, a small step per frame, to keep the first paint fast and the page responsive.
let deferredStarted = false;
async function pause() {
  await nextFrame();
}
async function initDeferred() {
  if (deferredStarted || !renderer) return;
  deferredStarted = true;
  const dbg = window.__norbDebug ? (label) => console.log(`${label} @${performance.now().toFixed(0)}`) : () => {};
  const texW = softwareGL || S.vw < 720 ? 540 : 720;
  const steps = [
    async () => {
      world.story = createStory({ materials: world.materials });
      scene.add(world.story.mesh);
      world.contact = createContact({ materials: world.materials });
      scene.add(world.contact.group);
      applySize();
    },
    async () => {
      const canvases = [];
      for (let i = 0; i < WORKS.length; i++) {
        canvases.push(renderArtwork(i, texW, Math.round((texW * 4) / 3)));
        await pause();
      }
      world.gallery = createGallery({ renderer, reducedMotion, canvases, materials: world.materials });
      scene.add(world.gallery.group);
      applySize();
    },
    async () => {
      if (!world.gallery) return;
      for (const p of world.gallery.pieces) {
        renderer.initTexture(p.front.map);
        await pause();
      }
      renderer.compile(scene, camera);
      for (const o of [world.story.mesh, world.gallery.group, world.contact.group]) {
        if (!o) continue;
        warmUp(o);
        await pause();
      }
    },
  ];
  for (let i = 0; i < steps.length; i++) {
    await nextFrame();
    await steps[i]();
    dbg(`deferred ${i} done`);
  }
  world.allReady = true;
}

// ------------------------------------------------------------------ scroll → progress
function computeProgress() {
  const y = smoothY;
  const vh = S.vh;
  P.hero = clamp(y / vh);
  P.story = clamp((y - S.story.top) / Math.max(1, S.story.height - vh));
  P.worksIn = clamp((y - S.works.top + vh) / vh);
  P.works = clamp((y - S.works.top) / Math.max(1, S.works.height - vh));
  P.contactIn = clamp((y - S.contact.top + vh * 0.85) / (vh * 0.85));
  P.wipe2 = (y - (S.works.top + S.works.height - vh)) / vh;

  let stage = lerp(0, 1 + P.story * 3, smoothstep(0.4, 1, P.hero));
  if (P.worksIn > 0) stage = lerp(4, 5, smoothstep(0.2, 0.9, P.worksIn));
  if (P.contactIn > 0) stage = lerp(stage, 6, smoothstep(0.3, 1, P.contactIn));
  P.stage = stage;
}

// ------------------------------------------------------------------ works caption + rail
const railButtons = WORKS.map((w, i) => {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', `${w.title}, ${w.year}`);
  b.innerHTML = `<span>${String(i + 1).padStart(2, '0')}</span>`;
  b.addEventListener('click', () => {
    const top = S.works.top + (i / (WORKS.length - 1)) * (S.works.height - S.vh);
    window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
  li.appendChild(b);
  rail.appendChild(li);
  return b;
});

let shownWork = 0;
let swapTimer = 0;
function showWork(i) {
  if (i === shownWork) return;
  shownWork = i;
  caption.classList.add('is-swap');
  clearTimeout(swapTimer);
  swapTimer = setTimeout(() => {
    const w = WORKS[i];
    workTitle.textContent = w.title;
    workMeta.textContent = `${w.year} · ${w.medium}`;
    workDesc.textContent = w.desc;
    workCur.textContent = String(i + 1).padStart(2, '0');
    caption.classList.remove('is-swap');
  }, 190);
  railButtons.forEach((b, k) => b.classList.toggle('is-active', k === i));
}
railButtons[0].classList.add('is-active');

// ------------------------------------------------------------------ hero label
function updateHeroLabel(shape) {
  if (shape) {
    labelId.textContent = `Fig. ${String(shape.index + 1).padStart(2, '0')}`;
    labelName.textContent = `${shape.def.name} — ${shape.def.mat}`;
    labelHint.textContent = 'Click to spin';
  } else {
    labelId.textContent = 'Fig. 00';
    labelName.textContent = 'Fourteen shapes in orbit';
    labelHint.textContent = 'Hover · click';
  }
  cursor.classList.toggle('is-hover', !!shape);
}

// ------------------------------------------------------------------ per-frame DOM updates
const last = { fade: -1, wipe1: -1, wipe2: -1, nav: '', scrolled: false, captionIn: false };
function updateDOM() {
  const fade = 1 - smoothstep(0.1, 0.48, P.hero);
  if (Math.abs(fade - last.fade) > 0.002) {
    last.fade = fade;
    heroEl.style.setProperty('--fade', fade.toFixed(3));
  }
  if (P.hero < 1) {
    wordmark.style.transform = `translate3d(${(-pointer.sx * 16).toFixed(1)}px, ${(pointer.sy * 8 - P.hero * 110).toFixed(1)}px, 0)`;
  }

  const w1 = (P.hero - 0.4) / 0.6;
  if (w1 > 0 && w1 < 1) {
    const k = easeInOutCubic(w1);
    wipeStory.classList.add('is-live');
    wipeStory.style.transform = `translate3d(0, ${lerp(104, -104, k).toFixed(2)}%, 0)`;
    wipeStory.firstElementChild.style.transform = `translate3d(${lerp(16, -16, k).toFixed(2)}vw, 0, 0)`;
  } else if (last.wipe1 !== 0) {
    wipeStory.classList.remove('is-live');
    wipeStory.style.transform = 'translate3d(0, 104%, 0)';
  }
  last.wipe1 = w1 > 0 && w1 < 1 ? 1 : 0;

  const w2 = (P.wipe2 - 0.08) / 0.8;
  if (w2 > 0 && w2 < 1) {
    const k = easeInOutCubic(w2);
    wipeContact.classList.add('is-live');
    wipeContact.style.transform = `translate3d(0, ${lerp(104, -104, k).toFixed(2)}%, 0)`;
    wipeContact.firstElementChild.style.transform = `translate3d(${lerp(-16, 16, k).toFixed(2)}vw, 0, 0)`;
  } else if (last.wipe2 !== 0) {
    wipeContact.classList.remove('is-live');
    wipeContact.style.transform = 'translate3d(0, 104%, 0)';
  }
  last.wipe2 = w2 > 0 && w2 < 1 ? 1 : 0;

  if (P.worksIn > 0 && P.wipe2 < 0.6) {
    const x = (time * 46 + smoothY * 0.3) % marqueeHalf;
    marqueeTrack.style.transform = `translate3d(${(-x).toFixed(1)}px, 0, 0)`;
  }

  storyDOM.update({ heroP: P.hero, storyP: P.story, worksIn: P.worksIn });

  const capIn = P.worksIn > 0.8 && P.wipe2 < 0.25;
  if (capIn !== last.captionIn) {
    last.captionIn = capIn;
    caption.classList.toggle('is-in', capIn);
  }
  if (world.gallery) showWork(world.gallery.state.active);

  const y = smoothY;
  const vh = S.vh;
  const nav = y >= S.contact.top - vh * 0.6 ? 'contact' : y >= S.works.top - vh * 0.6 ? 'works' : y >= S.story.top - vh * 0.6 ? 'story' : '';
  if (nav !== last.nav) {
    last.nav = nav;
    navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${nav}`));
  }
  const scrolled = y > 24;
  if (scrolled !== last.scrolled) {
    last.scrolled = scrolled;
    header.classList.toggle('is-scrolled', scrolled);
  }
}

// ------------------------------------------------------------------ per-frame 3D updates
let frameNo = 0;
const perf = { sum: 0, n: 0 };
let introStarted = false;

function updateWorld(dt, real) {
  frameNo++;
  const parallax = (1 - smoothstep(0.05, 0.6, P.contactIn)) * (reducedMotion ? 0.25 : 1);
  camera.position.set(pointer.sx * 0.85 * parallax, pointer.sy * 0.5 * parallax, CAM_Z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  screenToWorld(((pointer.sx + 1) / 2) * S.vw, ((1 - pointer.sy) / 2) * S.vh, pointerWorld);

  if (loader.phase !== 'loading' && !introStarted && world.hero) {
    introStarted = true;
    body.classList.remove('is-loading');
    world.hero.startIntro();
  }

  if (world.hero) {
    world.hero.state.converge.copy(world.story ? world.story.anchor : pointerWorld.set(0, 0, 0));
    const heroActive = P.hero < 0.6;
    world.hero.update(dt, time, {
      heroP: P.hero,
      pointer: pointerWorld,
      pointerActive: pointer.active && heroActive,
      camera,
    });

    if (world.hero.group.visible && pointer.active && heroActive && (pointer.dirty || frameNo % 3 === 0)) {
      raycaster.setFromCamera(ndc.set(pointer.nx, pointer.ny), camera);
      const hits = raycaster.intersectObjects(world.hero.pickables, false);
      const shape = hits.length ? world.hero.shapes[hits[0].object.userData.shapeIndex] : null;
      if (shape !== world.hero.state.hovered) {
        world.hero.setHovered(shape);
        updateHeroLabel(shape);
      }
    } else if (!heroActive && world.hero.state.hovered) {
      world.hero.setHovered(null);
      updateHeroLabel(null);
    }
    pointer.dirty = false;

    const lit = pointer.active && world.hero.group.visible && heroActive ? 34 : 0;
    cursorLight.intensity = damp(cursorLight.intensity, lit, 5, dt);
    cursorLight.position.set(pointerWorld.x, pointerWorld.y, 2.8);
  }

  if (world.story) world.story.update(dt, time, { heroP: P.hero, storyP: P.story, worksIn: P.worksIn, px: pointer.sx, py: pointer.sy });
  if (world.gallery) world.gallery.update(dt, time, { worksIn: P.worksIn, worksP: P.works, contactIn: P.contactIn, px: pointer.sx });

  if (world.contact) {
    let keySize = 0.2;
    let sculptSize = 1;
    if (P.contactIn > 0) {
      const upp = (2 * halfH) / S.vh;
      keyEls.forEach((el, i) => {
        const r = el.getBoundingClientRect();
        screenToWorld(r.left + r.width / 2, r.top + r.height / 2, keyPoints[i], 0.55);
        keySize = Math.min(r.width, r.height) * 0.46 * upp;
      });
      const sr = sculptEl.getBoundingClientRect();
      screenToWorld(sr.left + sr.width * 0.62, sr.top + sr.height * 0.5, sculptPoint);
      sculptSize = (Math.min(sr.height * 0.5, sr.width * 0.3) / 1.34) * upp;
    }
    world.contact.update(dt, time, { contactIn: P.contactIn, keyPoints, keySize, sculptPoint, sculptSize });
  }
  if (world.dust) {
    const intro = world.hero && world.hero.state.introStarted ? smoothstep(0.3, 0.9, world.hero.state.introT) : 0;
    world.dust.update(dt, time, intro * (1 - smoothstep(0.05, 0.5, P.contactIn)));
  }

  loader.update(real);
  const r0 = performance.now();
  renderer.render(scene, camera);
  renderer.autoClear = false;
  renderer.clearDepth();
  renderer.render(cube.scene, cube.camera);
  renderer.autoClear = true;
  if (window.__norbDebug) { const ms = performance.now() - r0; if (ms > 60) console.log(`slow render ${ms.toFixed(0)}ms at t=${performance.now().toFixed(0)} phase=${loader.phase} calls=${renderer.info.render.calls}`); }

  // Adaptive resolution: on high-DPI screens that cannot keep up, render fewer pixels.
  if (world.ready && !document.hidden && !softwareGL) {
    perf.sum += real;
    perf.n++;
    if (perf.n >= 45) {
      const avg = perf.sum / perf.n;
      if (avg > 0.036 && dprCap > 1) {
        dprCap = Math.max(1, dprCap - 0.5);
        applySize();
      }
      perf.sum = 0;
      perf.n = 0;
    }
  }
}

// ------------------------------------------------------------------ main loop
let lastTime = performance.now();
let time = 0;
let smoothY = window.scrollY;

function frame(now) {
  requestAnimationFrame(frame);
  const real = clamp((now - lastTime) / 1000, 0, 1);
  lastTime = now;
  const dt = Math.min(0.05, real);
  time += dt;

  const rawY = window.scrollY;
  smoothY = reducedMotion ? rawY : damp(smoothY, rawY, 9, real);
  if (Math.abs(smoothY - rawY) < 0.05) smoothY = rawY;
  computeProgress();

  pointer.sx = damp(pointer.sx, pointer.nx, 4.5, real);
  pointer.sy = damp(pointer.sy, pointer.ny, 4.5, real);

  if (renderer) updateWorld(dt, real);
  updateDOM();
  lightfield.update(time, P.stage, pointer.sx, pointer.sy, 1 - P.hero);
  if (grainTick) grainTick(now);

  if (cursor) {
    const x = damp(cursor._x ?? -200, pointer.cx, 14, dt);
    const y = damp(cursor._y ?? -200, pointer.cy, 14, dt);
    cursor._x = x;
    cursor._y = y;
    cursor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }
}

// ------------------------------------------------------------------ input
window.addEventListener('pointermove', (e) => {
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
  pointer.nx = (e.clientX / S.vw) * 2 - 1;
  pointer.ny = -(e.clientY / S.vh) * 2 + 1;
  pointer.active = true;
  pointer.dirty = true;
  if (cursor && finePointer) cursor.classList.add('is-visible');
}, { passive: true });

window.addEventListener('pointerdown', (e) => {
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
  pointer.nx = (e.clientX / S.vw) * 2 - 1;
  pointer.ny = -(e.clientY / S.vh) * 2 + 1;
  pointer.active = true;
  pointer.dirty = true;
}, { passive: true });

document.addEventListener('mouseleave', () => {
  pointer.active = false;
  if (cursor) cursor.classList.remove('is-visible');
});

window.addEventListener('click', (e) => {
  if (!renderer || e.target.closest('a, button, input, textarea, label, .menu')) return;
  ndc.set((e.clientX / S.vw) * 2 - 1, -(e.clientY / S.vh) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  if (world.hero && world.hero.group.visible && P.hero < 0.6) {
    const hits = raycaster.intersectObjects(world.hero.pickables, false);
    if (hits.length) {
      const shape = world.hero.shapes[hits[0].object.userData.shapeIndex];
      world.hero.kick(shape, camera);
      if (labelHint) labelHint.textContent = 'Spinning…';
    }
  } else if (world.gallery && world.gallery.group.visible && P.worksIn > 0.9) {
    const hits = raycaster.intersectObjects(world.gallery.pickables, false);
    if (hits.length) {
      const i = hits[0].object.userData.pieceIndex;
      const top = S.works.top + (i / (WORKS.length - 1)) * (S.works.height - S.vh);
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }
});

// Hover feedback for DOM controls → custom cursor
document.addEventListener('pointerover', (e) => {
  if (!cursor) return;
  const hit = e.target.closest('a, button, .field, .chip');
  if (hit) cursor.classList.add('is-hover');
  else if (!(world.hero && world.hero.state.hovered)) cursor.classList.remove('is-hover');
});

// Form: tactile 3D plates
let activeField = -1;
function setActiveField(i) {
  activeField = i;
  if (world.contact) world.contact.setActive(i);
}
fields.forEach((field, i) => {
  field.addEventListener('pointerenter', () => setActiveField(i));
  field.addEventListener('pointerleave', () => {
    if (!field.contains(document.activeElement)) setActiveField(-1);
    field.style.setProperty('--rx', '0deg');
    field.style.setProperty('--ry', '0deg');
  });
  field.addEventListener('pointermove', (e) => {
    const r = field.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = ((e.clientY - r.top) / r.height) * 2 - 1;
    field.style.setProperty('--rx', `${(-y * 6).toFixed(2)}deg`);
    field.style.setProperty('--ry', `${(x * 9).toFixed(2)}deg`);
  });
  field.addEventListener('focusin', () => setActiveField(i));
  field.addEventListener('focusout', () => {
    if (!field.matches(':hover')) setActiveField(-1);
  });
});

window.addEventListener('pointermove', (e) => {
  if (!finePointer || P.contactIn <= 0) return;
  const x = (e.clientX / S.vw) * 2 - 1;
  const y = (e.clientY / S.vh) * 2 - 1;
  form.style.setProperty('--fry', `${(-8 + x * 5).toFixed(2)}deg`);
  form.style.setProperty('--frx', `${(2 - y * 3).toFixed(2)}deg`);
}, { passive: true });

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = form.elements.name.value.trim();
  const email = form.elements.email.value.trim();
  const message = form.elements.message.value.trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
    formNote.textContent = 'Please add your name, a valid email and a short message.';
    formNote.classList.add('is-error');
    const firstEmpty = !name ? form.elements.name : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? form.elements.email : form.elements.message;
    firstEmpty.focus();
    return;
  }
  formNote.classList.remove('is-error');
  formNote.textContent = 'We never share your details. Pinky promise.';
  formWrap.classList.add('is-sent');
  if (world.contact) world.contact.send();
  setActiveField(-1);
  form.reset();
});

$('#form-reset').addEventListener('click', () => {
  formWrap.classList.remove('is-sent');
  if (world.contact) world.contact.reset();
});

// Menu
function setMenu(open) {
  menu.classList.toggle('is-open', open);
  menu.setAttribute('aria-hidden', String(!open));
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}
menuToggle.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
$$('.menu a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
});

// Brand + replay: the logo cube reacts, and the intro can be replayed
$('.brand').addEventListener('pointerenter', () => {
  if (cube) cube.boost = 9;
});
$('#replay-intro').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'instant' });
  smoothY = 0;
  if (!loader || !world.hero) return;
  introStarted = false;
  loader.restart();
  loader.ready();
  world.hero.replayIntro();
});

let resizeRaf = 0;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    measure();
    applySize();
    lightfield.resize();
  });
});

window.__norb = { get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; }, world, get loader() { return loader; }, get cube() { return cube; } };

// ------------------------------------------------------------------ go
measure();
applySize();
requestAnimationFrame(frame);
init();
