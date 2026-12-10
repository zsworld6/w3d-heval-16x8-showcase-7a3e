import { createLoader, createHero, createGallery, createContact, GALLERY_WORKS } from './scene.js';

/* ──────────────────────────────────────────────────────────
   NORB STUDIO — interactions
   ────────────────────────────────────────────────────────── */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  scroll: window.scrollY,
  vh: window.innerHeight,
  loaderDone: false,
};

/* ── custom cursor ──────────────────────────────────────── */
const cursor = document.createElement('div');
const cursorRing = document.createElement('div');
cursor.className = 'cursor';
cursorRing.className = 'cursor-ring';
document.body.append(cursor, cursorRing);
let cx = window.innerWidth / 2, cy = window.innerHeight / 2, rx = cx, ry = cy;
window.addEventListener('pointermove', (e) => {
  cx = e.clientX; cy = e.clientY;
  document.body.classList.add('has-cursor');
  if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
    cursor.style.transform = `translate(${cx}px,${cy}px) translate(-50%,-50%)`;
  }
}, { passive: true });
(function cursorLoop() {
  rx = lerp(rx, cx, 0.16); ry = lerp(ry, cy, 0.16);
  cursorRing.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
  requestAnimationFrame(cursorLoop);
})();
$$('a, button, [data-field]').forEach(el => {
  el.addEventListener('pointerenter', () => document.body.classList.add('cursor-hover'));
  el.addEventListener('pointerleave', () => document.body.classList.remove('cursor-hover'));
});

/* ── loader ────────────────────────────────────────────── */
const loader = $('#loader');
const loaderCanvas = $('#loader-canvas');
const loaderCount = $('#loader-count');
const loaderBar = $('#loader-bar');

const loaderScene = createLoader(loaderCanvas, loaderCount, loaderBar);
loaderScene.start();

document.body.classList.add('is-locked');

async function runLoader() {
  await new Promise(r => setTimeout(r, reduceMotion ? 80 : 260));
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    await new Promise(r => setTimeout(r, 26 + Math.random() * 22));
    loaderScene.setProgress(i / steps);
  }
  await new Promise(r => setTimeout(r, reduceMotion ? 80 : 420));
  finishLoader();
}

function finishLoader() {
  if (state.loaderDone) return;
  state.loaderDone = true;
  loader.classList.add('is-done');
  document.body.classList.remove('is-locked');
  setTimeout(() => {
    loaderScene.stop();
    loader.style.display = 'none';
    startHero();
  }, 700);
}

runLoader();

/* ── hero ──────────────────────────────────────────────── */
let hero = null;
let heroStarted = false;
function startHero() {
  if (heroStarted) return;
  heroStarted = true;
  hero = createHero($('#hero-canvas'));
  hero.start();
}
// Safety: if anything stalls, reveal the page anyway.
setTimeout(finishLoader, 6500);

/* ── nav ───────────────────────────────────────────────── */
const nav = $('#nav');
const sections = $$('[data-nav]');
let lastScroll = 0;
function updateNav() {
  const y = window.scrollY;
  if (y > 120 && y > lastScroll + 4) nav.classList.add('nav--hidden');
  else if (y < lastScroll - 4 || y < 120) nav.classList.remove('nav--hidden');
  lastScroll = y;

  const probe = 80;
  let mode = 'dark';
  sections.forEach(sec => {
    const r = sec.getBoundingClientRect();
    if (r.top <= probe && r.bottom > probe) mode = sec.dataset.nav;
  });
  nav.classList.toggle('nav--light', mode === 'light');
  nav.classList.toggle('nav--dark', mode === 'dark');
}
window.addEventListener('scroll', updateNav, { passive: true });

/* ── mobile menu ───────────────────────────────────────── */
const burger = $('#burger');
const menu = $('#mobile-menu');
burger.addEventListener('click', () => {
  const open = menu.classList.toggle('is-open');
  burger.classList.toggle('is-open', open);
  burger.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-hidden', String(!open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  document.body.classList.toggle('is-locked', open);
  burger.querySelectorAll('span').forEach((s, i) => {
    s.style.transform = open ? (i === 0 ? 'translateY(3.5px) rotate(45deg)' : 'translateY(-3.5px) rotate(-45deg)') : '';
  });
});
menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  menu.classList.remove('is-open');
  burger.classList.remove('is-open');
  burger.setAttribute('aria-expanded', 'false');
  menu.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('is-locked');
  burger.querySelectorAll('span').forEach(s => s.style.transform = '');
}));

/* ── scroll progress ───────────────────────────────────── */
const progressBar = $('.scroll-progress i');

/* ── narrative chapters ────────────────────────────────── */
const visual = $('#narrative-visual');
const chapters = $$('.chapter');
const chapterBar = $('#chapter-bar');
const chapterIndex = $('#chapter-index');

/* ── gallery ───────────────────────────────────────────── */
const galleryEl = $('#work');
const galleryCanvas = $('#gallery-canvas');
let gallery = null;
let galleryStarted = false;
function ensureGallery() {
  if (galleryStarted) return;
  galleryStarted = true;
  gallery = createGallery(galleryCanvas);
  gallery.start();
}

/* ── contact ───────────────────────────────────────────── */
const contactEl = $('#contact');
const contactCanvas = $('#contact-canvas');
let contact = null;
let contactStarted = false;
function ensureContact() {
  if (contactStarted) return;
  contactStarted = true;
  contact = createContact(contactCanvas);
  contact.start();
}
const form = $('#contact-form');

/* ── main scroll handler ───────────────────────────────── */
function onScroll() {
  state.scroll = window.scrollY;
  state.vh = window.innerHeight;
  const doc = document.documentElement;
  const max = doc.scrollHeight - state.vh;
  progressBar.style.transform = `scaleX(${max > 0 ? state.scroll / max : 0})`;

  // narrative
  const gridTop = $('.narrative__grid').getBoundingClientRect().top + state.scroll;
  const gridH = $('.narrative__grid').getBoundingClientRect().height;
  const p = clamp((state.scroll + state.vh * 0.5 - gridTop) / Math.max(1, gridH), 0, 1);
  const idx = clamp(Math.floor(p * chapters.length), 0, chapters.length - 1);
  if (visual) visual.dataset.active = String(idx);
  if (chapterBar) chapterBar.style.transform = `translateX(${idx * 100}%)`;
  if (chapterIndex) chapterIndex.textContent = String(idx + 1).padStart(2, '0');
  chapters.forEach((c, i) => c.classList.toggle('is-active', i === idx));

  // gallery progress
  const gr = galleryEl.getBoundingClientRect();
  const galleryH = galleryEl.offsetHeight - state.vh;
  const gp = clamp(-gr.top / Math.max(1, galleryH), 0, 1);
  if (gallery) gallery.state.progress = gp;
  if (gp > -0.1) ensureGallery();

  // contact parallax focus
  if (contact) {
    const cr = contactEl.getBoundingClientRect();
    contact.state.focus = clamp(1 - cr.top / state.vh, 0, 1);
  }

  updateNav();
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

/* ── reveal animations ─────────────────────────────────── */
const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('is-in'); });
}, { threshold: 0.12 });
$$('.narrative__head, .stat, .contact__intro, .contact__details, .form').forEach(el => {
  el.setAttribute('data-reveal', '');
  revealObserver.observe(el);
});

/* ── stats counter ─────────────────────────────────────── */
const statObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    statObserver.unobserve(e.target);
    const el = e.target;
    const target = parseInt(el.dataset.count, 10);
    const start = performance.now();
    const dur = 1600;
    (function tick(now) {
      const p = clamp((now - start) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased)).padStart(2, '0');
      if (p < 1) requestAnimationFrame(tick);
    })(start);
  });
}, { threshold: 0.6 });
$$('.stat__num[data-count]').forEach(el => statObserver.observe(el));

/* ── form interactions ─────────────────────────────────── */
$$('[data-field]').forEach(field => {
  const input = field.querySelector('input, textarea, select');
  if (!input) return;
  const check = () => field.classList.toggle('is-filled', !!input.value.trim());
  input.addEventListener('input', check);
  input.addEventListener('change', check);
  check();

  field.addEventListener('pointerenter', () => document.body.classList.add('cursor-hover'));
  field.addEventListener('pointerleave', () => document.body.classList.remove('cursor-hover'));
});

const success = $('#contact-success');
$('#contact-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#name');
  const email = $('#email');
  const message = $('#message');
  let valid = true;
  [name, email, message].forEach(el => {
    const field = el.closest('[data-field]');
    const bad = !el.value.trim() || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value));
    field.classList.toggle('is-error', bad);
    if (bad) valid = false;
  });
  if (!valid) return;
  form.classList.add('is-sent');
  success.hidden = false;
  requestAnimationFrame(() => success.classList.add('is-visible'));
});
$('#form-reset').addEventListener('click', () => {
  form.reset();
  $$('[data-field]').forEach(f => f.classList.remove('is-filled', 'is-error'));
  success.classList.remove('is-visible');
  setTimeout(() => { success.hidden = true; }, 600);
  form.classList.remove('is-sent');
});
// clear error state while typing
$$('[data-field] input, [data-field] textarea').forEach(el => {
  el.addEventListener('input', () => el.closest('[data-field]').classList.remove('is-error'));
});

/* ── 3D tilt on the form ───────────────────────────────── */
if (!reduceMotion && matchMedia('(hover:hover) and (pointer:fine)').matches) {
  form.addEventListener('pointermove', (e) => {
    const r = form.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    form.style.transform = `perspective(1100px) rotateX(${(-py * 2.4).toFixed(2)}deg) rotateY(${(px * 2.4).toFixed(2)}deg)`;
  });
  form.addEventListener('pointerleave', () => { form.style.transform = ''; });
}

/* ── start scenes when relevant ────────────────────────── */
const sceneObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    if (e.target === galleryEl) ensureGallery();
    if (e.target === contactEl) ensureContact();
    sceneObserver.unobserve(e.target);
  });
}, { rootMargin: '400px' });
sceneObserver.observe(galleryEl);
sceneObserver.observe(contactEl);

/* ── pause offscreen scenes ────────────────────────────── */
const visObserver = new IntersectionObserver((entries) => {
  entries.forEach(e => {
    if (e.target === galleryEl && gallery) gallery.state.visible = e.isIntersecting;
    if (e.target === contactEl && contact) contact.state.visible = e.isIntersecting;
    if (e.target === document.querySelector('.hero') && hero) hero.state.visible = e.isIntersecting;
  });
}, { threshold: 0 });
visObserver.observe(galleryEl);
visObserver.observe(contactEl);
visObserver.observe($('.hero'));

/* ── resize scenes ─────────────────────────────────────── */
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    hero?.resize();
    gallery?.resize();
    contact?.resize();
  }, 150);
});

/* ── graceful webgl failure ────────────────────────────── */
window.addEventListener('error', (e) => {
  if (e.message && /webgl|context/i.test(e.message)) {
    document.body.classList.add('no-webgl');
  }
});

/* expose for debugging */
window.__norb = { state, get hero() { return hero; }, get gallery() { return gallery; } };
