import { initHeroScene } from './js/hero.js';
import { initGalleryScene } from './js/gallery.js';
import { PROJECTS } from './js/projects.js';

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(pointer: fine)').matches;

const loader = document.getElementById('loader');
const loaderNumber = document.getElementById('loader-number');
const loaderBar = document.getElementById('loader-bar');
const heroSection = document.getElementById('home');
const heroCanvas = document.getElementById('hero-canvas');
const storySection = document.getElementById('story');
const storyScrolly = document.getElementById('story-scrolly');
const storySticky = document.getElementById('story-sticky');
const storyChapters = Array.from(document.querySelectorAll('.story-chapter'));
const storyBigNumber = document.getElementById('story-big-number');
const storyProgressFill = document.querySelector('.story-progress-fill');
const workSection = document.getElementById('work');
const workSticky = document.getElementById('work-sticky');
const helixCanvas = document.getElementById('helix-canvas');
const workCurrent = document.getElementById('work-current');
const workIndex = document.getElementById('work-index');
const workTitle = document.getElementById('work-title');
const workMeta = document.getElementById('work-meta');
const workNav = document.getElementById('work-nav');
const contactSection = document.getElementById('contact');
const formScene = document.getElementById('form-scene');
const contactForm = document.getElementById('contact-form');
const formStatus = document.getElementById('form-status');
const scrollProgressBar = document.getElementById('scroll-progress-bar');
const navLinks = Array.from(document.querySelectorAll('.nav-link'));
const replayButton = document.getElementById('replay-intro');

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (from, to, amount) => from + (to - from) * amount;
const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function formatIndex(index) {
  return String(index + 1).padStart(2, '0');
}

/* Intro / loading screen */
let loaderFrame = 0;
let loaderDisposeTimer = 0;
let heroRevealTimer = 0;
let loaderWatchdog = 0;
let heroStarted = false;
let galleryStarted = false;

function runIntro(duration = 950) {
  cancelAnimationFrame(loaderFrame);
  window.clearTimeout(loaderDisposeTimer);
  window.clearTimeout(heroRevealTimer);
  window.clearTimeout(loaderWatchdog);

  if (heroStarted && heroScene.setPaused) heroScene.setPaused(true);

  loader.style.display = 'flex';
  loader.classList.remove('is-hidden');
  loader.removeAttribute('aria-hidden');
  root.classList.add('is-loading');
  root.classList.remove('intro-complete');
  loaderNumber.textContent = '000';
  loaderBar.style.transform = 'scaleX(0)';

  const totalDuration = reducedMotion ? 320 : duration;
  const startTime = performance.now();
  let completed = false;

  heroRevealTimer = window.setTimeout(
    () => {
      root.classList.add('intro-complete');
    },
    reducedMotion ? 40 : 520
  );

  const onForceIntro = () => finishIntro();
  window.addEventListener('norb-force-intro', onForceIntro, { once: true });
  loaderWatchdog = window.setTimeout(() => finishIntro(), totalDuration + 600);

  function finishIntro() {
    if (completed) return;
    completed = true;
    cancelAnimationFrame(loaderFrame);
    window.clearTimeout(heroRevealTimer);
    window.clearTimeout(loaderWatchdog);
    window.removeEventListener('norb-force-intro', onForceIntro);
    loader.classList.add('is-hidden');
    loader.setAttribute('aria-hidden', 'true');
    root.classList.remove('is-loading');
    root.classList.add('intro-complete');
    window.clearTimeout(window.__introFallback);

    loaderDisposeTimer = window.setTimeout(() => {
      if (!loader.classList.contains('is-hidden')) return;
      loader.style.display = 'none';
    }, 620);

    window.setTimeout(() => {
      if (!heroStarted) startHeroScene();
      else if (heroScene.setPaused) heroScene.setPaused(false);
      requestAnimationFrame(measureAll);
    }, 24);
  }

  function frame(now) {
    if (loader.classList.contains('is-hidden')) {
      finishIntro();
      return;
    }
    const elapsed = now - startTime;
    const progress = clamp(elapsed / totalDuration, 0, 1);
    loaderNumber.textContent = String(Math.floor(progress * 100)).padStart(3, '0');
    loaderBar.style.transform = `scaleX(${progress.toFixed(4)})`;

    if (progress < 1) {
      loaderFrame = requestAnimationFrame(frame);
    } else {
      finishIntro();
    }
  }

  loaderFrame = requestAnimationFrame(frame);
}

/* Hero scene */
let heroScene = { resize() {}, dispose() {} };

function startHeroScene() {
  heroStarted = true;
  heroScene = initHeroScene(heroCanvas, heroSection, { reducedMotion });
}

/* Story scroll choreography */
let storyTarget = 0;
let storyCurrent = 0;
let storyActive = -1;

function applyStory(progress) {
  const chapterCount = storyChapters.length;
  const raw = progress * (chapterCount - 1);

  storySticky.style.setProperty('--turn-a', `${(progress * 260 - 20).toFixed(2)}deg`);
  storySticky.style.setProperty('--turn-b', `${(36 - progress * 200).toFixed(2)}deg`);
  storySticky.style.setProperty('--turn-c', `${(progress * 160).toFixed(2)}deg`);
  if (storyProgressFill) storyProgressFill.style.transform = `scaleY(${progress.toFixed(4)})`;

  const active = clamp(Math.round(raw), 0, chapterCount - 1);
  if (active !== storyActive) {
    storyActive = active;
    storySticky.dataset.active = String(active);
    storyBigNumber.textContent = `0${active + 1}`;
    storyBigNumber.classList.remove('is-tick');
    void storyBigNumber.offsetWidth;
    storyBigNumber.classList.add('is-tick');
  }

  storyChapters.forEach((chapter, index) => {
    const delta = raw - index;
    const distance = Math.abs(delta);
    const opacity = 1 - smoothstep(0.24, 0.7, distance);
    const translateY = -delta * 42;
    chapter.style.opacity = opacity.toFixed(3);
    chapter.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0) scale(${(0.982 + opacity * 0.018).toFixed(3)})`;
    chapter.style.visibility = opacity > 0.015 ? 'visible' : 'hidden';
    chapter.style.pointerEvents = opacity > 0.6 ? 'auto' : 'none';
  });
}

/* Gallery DOM + scene */
let galleryScene = null;
let galleryActive = 0;
const galleryButtons = [];

function setupGalleryNav() {
  PROJECTS.forEach((project, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.index = String(index);
    button.setAttribute('aria-label', `View ${project.title}`);
    button.innerHTML = `<span>${formatIndex(index)}</span>`;
    button.addEventListener('click', () => scrollToProject(index));
    workNav.appendChild(button);
    galleryButtons.push(button);
  });
  updateGalleryInfo(0, true);
}

function updateGalleryInfo(index, immediate = false) {
  const project = PROJECTS[index];
  if (!project) return;
  galleryActive = index;

  workIndex.textContent = formatIndex(index);
  workTitle.textContent = project.title;
  workMeta.textContent = `${project.category} — ${project.year}`;
  workCurrent.style.setProperty('--work-accent', project.accent);

  galleryButtons.forEach((button, buttonIndex) => {
    const isActive = buttonIndex === index;
    button.classList.toggle('is-active', isActive);
    if (isActive) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });

  if (!immediate) {
    workCurrent.classList.remove('is-swapping');
    void workCurrent.offsetWidth;
    workCurrent.classList.add('is-swapping');
  }
}

function scrollToProject(index) {
  const rect = workSection.getBoundingClientRect();
  const sectionTop = window.scrollY + rect.top;
  const scrollable = Math.max(workSection.offsetHeight - window.innerHeight, 1);
  const targetY = sectionTop + (index / Math.max(PROJECTS.length - 1, 1)) * scrollable;
  window.scrollTo({
    top: targetY,
    behavior: reducedMotion ? 'auto' : 'smooth',
  });
}

function ensureGalleryScene() {
  if (galleryStarted) return;
  galleryStarted = true;
  galleryScene = initGalleryScene(helixCanvas, workSticky, PROJECTS, {
    reducedMotion,
    onActiveChange: (index) => updateGalleryInfo(index),
    onCardSelect: (index) => scrollToProject(index),
  });
  measureAll();
  updateGalleryInfo(Math.round(getWorkProgress() * (PROJECTS.length - 1)));
}

function setupGalleryLazyStart() {
  document.querySelectorAll('a[href="#work"]').forEach((link) => {
    link.addEventListener('click', ensureGalleryScene);
  });

  if (location.hash === '#work') ensureGalleryScene();

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        ensureGalleryScene();
        observer.disconnect();
      },
      { rootMargin: '1200px 0px 1200px 0px', threshold: 0.01 }
    );
    observer.observe(workSection);
  } else {
    ensureGalleryScene();
  }
}

/* Scroll measurements */
const sectionStops = [
  { id: 'home', element: heroSection },
  { id: 'story', element: storySection },
  { id: 'work', element: workSection },
  { id: 'contact', element: contactSection },
];

function getWorkProgress() {
  const workRect = workSection.getBoundingClientRect();
  const workDistance = Math.max(workSection.offsetHeight - window.innerHeight, 1);
  return clamp(-workRect.top / workDistance, 0, 1);
}

function measureAll() {
  const maxScroll = Math.max(root.scrollHeight - window.innerHeight, 1);
  const scrollRatio = clamp(window.scrollY / maxScroll, 0, 1);
  scrollProgressBar.style.transform = `scaleX(${scrollRatio.toFixed(4)})`;

  const storyRect = storyScrolly.getBoundingClientRect();
  const storyDistance = Math.max(storyScrolly.offsetHeight - window.innerHeight, 1);
  storyTarget = clamp(-storyRect.top / storyDistance, 0, 1);

  const workProgress = getWorkProgress();
  if (galleryScene) galleryScene.setTargetProgress(workProgress);

  const marker = window.scrollY + window.innerHeight * 0.36;
  let currentSection = 'home';
  sectionStops.forEach((stop) => {
    if (marker >= stop.element.offsetTop) currentSection = stop.id;
  });
  navLinks.forEach((link) => {
    link.classList.toggle('is-active', link.getAttribute('href') === `#${currentSection}`);
  });
}

let measureQueued = false;
function queueMeasure() {
  if (measureQueued) return;
  measureQueued = true;
  requestAnimationFrame(() => {
    measureQueued = false;
    measureAll();
  });
}

/* Reveal animations */
function setupReveals() {
  const elements = Array.from(document.querySelectorAll('.reveal, .reveal-line'));
  if (!('IntersectionObserver' in window)) {
    elements.forEach((element) => element.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -5% 0px' }
  );
  elements.forEach((element) => observer.observe(element));
}

/* Custom cursor */
const cursor = {
  enabled: finePointer,
  dot: document.getElementById('cursor-dot'),
  ring: document.getElementById('cursor-ring'),
  label: document.getElementById('cursor-label'),
  x: window.innerWidth / 2,
  y: window.innerHeight / 2,
  ringX: window.innerWidth / 2,
  ringY: window.innerHeight / 2,
  visible: false,
  overField: false,
  overLink: false,
  state: 'default',
  text: '',
};

function setCursorState(state, label) {
  if (cursor.state === state && cursor.text === label) return;
  cursor.state = state;
  cursor.text = label;
  cursor.ring.dataset.state = state;
  cursor.label.textContent = label;
  root.dataset.cursor = state;
}

function setupCursor() {
  if (!cursor.enabled) return;
  root.classList.add('has-custom-cursor');
  setCursorState('default', '');

  document.addEventListener(
    'pointermove',
    (event) => {
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      cursor.visible = true;
      cursor.dot.classList.add('is-visible');
      cursor.ring.classList.add('is-visible');

      const target = event.target;
      cursor.overField = Boolean(target.closest && target.closest('input, textarea, select'));
      cursor.overLink = Boolean(target.closest && target.closest('a, button, [role="button"]'));
      updateCursorState();
    },
    { passive: true }
  );

  document.addEventListener('pointerdown', () => {
    cursor.ring.classList.add('is-pressed');
  });
  document.addEventListener('pointerup', () => {
    cursor.ring.classList.remove('is-pressed');
  });
  root.addEventListener('pointerleave', () => {
    cursor.visible = false;
    cursor.dot.classList.remove('is-visible');
    cursor.ring.classList.remove('is-visible');
  });
}

function updateCursorState() {
  if (!cursor.enabled) return;
  if (cursor.overField) {
    setCursorState('field', '');
  } else if (heroSection.classList.contains('is-sculpting')) {
    setCursorState('play', 'PLAY');
  } else if (workSticky.classList.contains('is-card-hover')) {
    setCursorState('play', 'VIEW');
  } else if (cursor.overLink) {
    setCursorState('link', '↗');
  } else {
    setCursorState('default', '');
  }
}

/* Contact form */
function setupContactForm() {
  if (!contactForm) return;

  if (finePointer && !reducedMotion) {
    formScene.addEventListener(
      'pointermove',
      (event) => {
        const rect = formScene.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
        const ny = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
        contactForm.style.setProperty('--ry', `${(-nx * 6).toFixed(2)}deg`);
        contactForm.style.setProperty('--rx', `${(ny * 3.5).toFixed(2)}deg`);
      },
      { passive: true }
    );
    formScene.addEventListener('pointerleave', () => {
      contactForm.style.setProperty('--ry', '0deg');
      contactForm.style.setProperty('--rx', '0deg');
    });
  }

  contactForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!contactForm.checkValidity()) {
      contactForm.reportValidity();
      return;
    }

    const submitButton = contactForm.querySelector('.form-submit');
    const submitLabel = contactForm.querySelector('.submit-label');
    const submitArrow = contactForm.querySelector('.submit-arrow');
    submitButton.disabled = true;
    submitLabel.textContent = 'Signal launched';
    submitArrow.textContent = '✓';
    contactForm.classList.add('is-sent');
    formStatus.textContent = 'Received loud and clear. We’ll reply within 2 working days.';
  });
}

/* UI loop for smooth scroll-driven transitions and cursor motion */
let lastUiFrame = performance.now();

function uiLoop(now) {
  const dt = Math.min((now - lastUiFrame) / 1000, 0.5);
  lastUiFrame = now;

  storyCurrent = reducedMotion ? storyTarget : damp(storyCurrent, storyTarget, 8.5, dt);
  applyStory(storyCurrent);

  if (cursor.enabled && cursor.visible) {
    cursor.ringX = damp(cursor.ringX, cursor.x, 22, dt);
    cursor.ringY = damp(cursor.ringY, cursor.y, 22, dt);
    cursor.dot.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0)`;
    cursor.ring.style.transform = `translate3d(${cursor.ringX}px, ${cursor.ringY}px, 0)`;
    updateCursorState();
  }

  requestAnimationFrame(uiLoop);
}

/* Footer replay */
if (replayButton) {
  replayButton.addEventListener('click', () => {
    const previousBehavior = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    root.style.scrollBehavior = previousBehavior;
    runIntro(reducedMotion ? 320 : 920);
  });
}

/* Boot */
setupGalleryNav();
setupGalleryLazyStart();
setupReveals();
setupCursor();
setupContactForm();

applyStory(0);
measureAll();
runIntro(950);

window.addEventListener('scroll', queueMeasure, { passive: true });
window.addEventListener('resize', queueMeasure, { passive: true });
window.addEventListener('load', queueMeasure, { once: true });
requestAnimationFrame(uiLoop);
