const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const compact = matchMedia('(max-width: 680px)');
const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('#navigation');

function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  menu.querySelector('span').textContent = open ? '−' : '+';
  nav.classList.toggle('is-open', open);
}

menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
compact.addEventListener('change', () => setMenu(false));

if (!reduced.matches) {
  const faces = document.querySelectorAll('.loader-cube span');
  window.setTimeout(() => faces.forEach((face, index) => { face.textContent = 'STUDIO'[index]; }), 565);
  document.documentElement.classList.add('motion');
  const reveal = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('seen');
      observer.unobserve(entry.target);
    }
  }, { threshold:.13 });
  document.querySelectorAll('.reveal').forEach((element) => reveal.observe(element));
}

const work = document.querySelector('#work');
const helix = document.querySelector('#helix');
const cards = [...helix.querySelectorAll('.work-card')];
const counter = document.querySelector('#work-count');
const end = cards.length - 1;
let phase = 0, target = 0, anchor = null, active = -1, galleryFrame = 0;

function clampPhase(value) {
  return Math.max(0, Math.min(end, value));
}

function scrollPhase() {
  const range = Math.max(345, work.offsetHeight - Math.min(innerHeight * .77, helix.offsetHeight) - 95);
  return clampPhase((innerHeight * .19 - work.getBoundingClientRect().top) / range * end);
}

function paintGallery() {
  galleryFrame = 0;
  const change = target - phase;
  phase = Math.abs(change) < .003 || reduced.matches ? target : phase + change * .14;
  const radius = Math.min(helix.clientWidth * .29, 189);
  const pitch = compact.matches ? 72 : 112;
  cards.forEach((card, index) => {
    const offset = index - phase;
    const angle = offset * 1.16;
    const distance = Math.abs(offset);
    const depth = (Math.cos(angle) - 1) * 125 - distance * 12;
    const rotation = Math.sin(angle) * (compact.matches ? 30 : 40);
    card.style.transform = `translate(-50%, -50%) translate3d(${Math.sin(angle) * radius}px, ${offset * pitch}px, ${depth}px) rotateY(${rotation}deg)`;
    card.style.opacity = Math.max(0, 1 - distance * .19 - Math.max(0, distance - 2.12) * .60);
    card.style.visibility = distance > 3.05 ? 'hidden' : 'visible';
  });
  const current = Math.round(phase);
  if (active !== current) {
    active = current;
    cards.forEach((card, index) => {
      if (index === active) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
    });
    counter.textContent = `${String(active + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`;
  }
  if (phase !== target) queueGallery();
}

function queueGallery() {
  if (!galleryFrame) galleryFrame = requestAnimationFrame(paintGallery);
}

function followScroll() {
  const natural = scrollPhase();
  if (anchor && Math.abs(natural - anchor.scroll) < .65) {
    target = clampPhase(anchor.choice + natural - anchor.scroll);
  } else {
    anchor = null;
    target = natural;
  }
  queueGallery();
}

function choose(index) {
  target = (index + cards.length) % cards.length;
  anchor = { scroll:scrollPhase(), choice:target };
  queueGallery();
}

document.querySelector('#prev-work').addEventListener('click', () => choose(Math.round(target) - 1));
document.querySelector('#next-work').addEventListener('click', () => choose(Math.round(target) + 1));
cards.forEach((card, index) => card.addEventListener('click', () => choose(index)));
helix.addEventListener('keydown', (event) => {
  const steps = { ArrowUp:-1, ArrowDown:1, ArrowLeft:-1, ArrowRight:1 };
  const step = steps[event.key];
  if (!step) return;
  event.preventDefault();
  const index = (Math.round(target) + step + cards.length) % cards.length;
  choose(index);
  window.setTimeout(() => { if (cards[index].style.visibility === 'visible') cards[index].focus({ preventScroll:true }); }, reduced.matches ? 40 : 220);
});
window.addEventListener('scroll', followScroll, { passive:true });
window.addEventListener('resize', followScroll);
followScroll();

const form = document.querySelector('#contact-form');
const stage = form.closest('.form-stage');
stage.addEventListener('pointermove', (event) => {
  if (reduced.matches || event.pointerType === 'touch') return;
  const bounds = stage.getBoundingClientRect();
  form.style.setProperty('--form-x', `${(0.5 - (event.clientY - bounds.top) / bounds.height) * 7}deg`);
  form.style.setProperty('--form-y', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 9}deg`);
});
stage.addEventListener('pointerleave', () => {
  form.style.removeProperty('--form-x');
  form.style.removeProperty('--form-y');
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const subject = encodeURIComponent(`Project inquiry from ${data.get('name')}`);
  const body = encodeURIComponent(`${data.get('message')}\n\nFrom: ${data.get('name')} (${data.get('email')})`);
  document.querySelector('#form-status').textContent = 'If your email app doesn’t open, write to hello@norb.studio.';
  location.href = `mailto:hello@norb.studio?subject=${subject}&body=${body}`;
});
