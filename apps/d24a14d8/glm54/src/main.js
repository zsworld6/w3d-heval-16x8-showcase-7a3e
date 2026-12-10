import { DEFAULTS, MetaballField } from './metaballs.js';
import { IsosurfaceExtractor } from './marching-cubes.js';
import { LabScene } from './scene.js';

const LOOP_SECONDS = 12;
const STEP_SECONDS = 1 / 30;
const ISO_MIN = 0.35;
const ISO_MAX = 1.8;
const SPEEDS = [0.25, 0.5, 1, 2, 4];

const $ = (id) => document.getElementById(id);

const els = {
  time: $('timeValue'),
  triangles: $('triangleValue'),
  vertices: $('vertexValue'),
  build: $('buildValue'),
  isoReadout: $('isoReadout'),
  playPause: $('playPause'),
  playIcon: $('playIcon'),
  playLabel: $('playLabel'),
  step: $('stepButton'),
  speedGroup: $('speedGroup'),
  speedOutput: $('speedOutput'),
  timeline: $('timeline'),
  timelineOutput: $('timelineOutput'),
  isoRange: $('isoRange'),
  isolevel: $('isolevel'),
  isoOutput: $('isoOutput'),
  isoError: $('isoError'),
  isoField: $('isoField'),
  stateMeta: $('stateMeta'),
  liveBadge: $('liveBadge'),
  liveLabel: $('liveLabel'),
  liveRegion: $('liveRegion'),
  reset: $('resetButton'),
  resetTop: $('resetTop'),
  viewButtons: Array.from(document.querySelectorAll('[data-view]')),
  rotateHint: $('rotateHint'),
};

const icons = {
  play: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.86l10.4-6.86a1 1 0 0 0 0-1.72L9.52 4.28A1 1 0 0 0 8 5.14Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6.5" y="5" width="3.4" height="14" rx="1"/><rect x="14.1" y="5" width="3.4" height="14" rx="1"/></svg>',
};

function formatIso(value) {
  return Number(value).toFixed(2);
}

function setRangeProgress(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const value = Number(input.value);
  const progress = ((value - min) / (max - min)) * 100;
  input.style.setProperty('--progress', `${progress}%`);
}

function showError(message) {
  els.isoError.textContent = message;
  els.isoError.classList.add('is-visible');
  els.isolevel.classList.add('is-invalid');
  els.isolevel.setAttribute('aria-invalid', 'true');
}

function clearError() {
  els.isoError.textContent = '';
  els.isoError.classList.remove('is-visible');
  els.isolevel.classList.remove('is-invalid');
  els.isolevel.removeAttribute('aria-invalid');
}

class Simulation {
  constructor() {
    this.scene = new LabScene(document.getElementById('scene'));
    this.field = new MetaballField(48);
    this.extractor = new IsosurfaceExtractor(48, 600000);

    this.time = 0;
    this.speed = DEFAULTS.speed;
    this.paused = DEFAULTS.paused;
    this.isolevel = DEFAULTS.isolevel;
    this.lastFrame = performance.now();
  }

  rebuild() {
    const started = performance.now();
    this.field.setTime(this.time);
    this.field.sample(this.extractor.field);
    const geometry = this.extractor.extract(this.isolevel);

    // Hand the new geometry to the mesh and dispose the superseded one.
    this.scene.setGeometry(geometry);
    this.scene.syncCenterMarkers(this.field.centers);

    const elapsed = performance.now() - started;
    els.build.textContent = elapsed.toFixed(1);
    els.triangles.textContent = this.extractor.triangleCount.toLocaleString('en-US');
    els.vertices.textContent = this.extractor.vertexCount.toLocaleString('en-US');
    els.isoReadout.textContent = formatIso(this.isolevel);
  }

  setPaused(paused) {
    this.paused = paused;
    this.updatePlayState();
  }

  updatePlayState() {
    els.playPause.setAttribute('aria-pressed', String(!this.paused));
    els.playLabel.textContent = this.paused ? 'Play' : 'Pause';
    els.playIcon.innerHTML = this.paused ? icons.play : icons.pause;
    els.liveBadge.dataset.paused = String(this.paused);
    els.liveLabel.textContent = this.paused ? 'Paused' : 'Simulating';
    els.stateMeta.textContent = this.paused ? 'Paused' : 'Running';
    els.stateMeta.dataset.paused = String(this.paused);
  }

  step() {
    this.paused = true;
    this.time = (this.time + STEP_SECONDS) % LOOP_SECONDS;
    this.rebuild();
    this.updatePlayState();
    this.syncTimeline();
    this.announce(`Stepped to ${this.time.toFixed(2)} seconds`);
  }

  setSpeed(speed) {
    this.speed = speed;
    els.speedOutput.textContent = `${speed}×`;
    for (const button of els.speedGroup.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === speed));
    }
  }

  setIsolevel(value, { fromRange = false } = {}) {
    if (!Number.isFinite(value) || value < ISO_MIN || value > ISO_MAX) return false;
    this.isolevel = value;
    if (!fromRange) els.isoRange.value = String(value);
    els.isolevel.value = formatIso(value);
    els.isoOutput.textContent = formatIso(value);
    els.isoReadout.textContent = formatIso(value);
    setRangeProgress(els.isoRange);
    this.rebuild();
    this.announce(`Isolevel set to ${formatIso(value)}`);
    return true;
  }

  commitIsolevel() {
    const raw = els.isolevel.value.trim();
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) {
      showError('Use a number, for example 1.25.');
      return;
    }
    if (value < ISO_MIN || value > ISO_MAX) {
      showError('Out of range — enter a value between 0.35 and 1.80.');
      return;
    }
    clearError();
    this.setIsolevel(value);
  }

  reset() {
    this.time = 0;
    this.speed = DEFAULTS.speed;
    this.paused = DEFAULTS.paused;
    this.isolevel = DEFAULTS.isolevel;
    clearError();
    this.setSpeed(DEFAULTS.speed);
    this.setIsolevel(DEFAULTS.isolevel);
    this.scene.resetCamera();
    this.rebuild();
    this.updatePlayState();
    this.syncTimeline();
    this.announce('Simulation reset to defaults');
  }

  syncTimeline() {
    els.timeline.value = String(this.time);
    setRangeProgress(els.timeline);
    els.timelineOutput.textContent = `${this.time.toFixed(2)} / ${LOOP_SECONDS.toFixed(2)} s`;
    els.time.textContent = this.time.toFixed(2);
  }

  announce(message) {
    els.liveRegion.textContent = '';
    window.setTimeout(() => {
      els.liveRegion.textContent = message;
    }, 30);
  }

  update(now) {
    const delta = Math.min((now - this.lastFrame) / 1000, 1);
    this.lastFrame = now;

    if (!this.paused) {
      this.time = (this.time + delta * this.speed) % LOOP_SECONDS;
      this.rebuild();
    }

    this.syncTimeline();
    this.scene.render();
    requestAnimationFrame((t) => this.update(t));
  }

  start() {
    this.updatePlayState();
    this.setSpeed(this.speed);
    this.setIsolevel(this.isolevel);
    this.syncTimeline();
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.update(t));
  }
}

function init() {
  const simulation = new Simulation();
  simulation.start();
  window.__isosurfaceLab = simulation;

  els.playPause.addEventListener('click', () => {
    simulation.setPaused(!simulation.paused);
    if (!simulation.paused) simulation.lastFrame = performance.now();
  });

  els.step.addEventListener('click', () => simulation.step());

  els.speedGroup.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-speed]');
    if (!button) return;
    simulation.setSpeed(Number(button.dataset.speed));
  });

  els.timeline.addEventListener('input', () => {
    const value = Number(els.timeline.value);
    simulation.time = ((value % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
    simulation.rebuild();
    simulation.syncTimeline();
    if (!simulation.paused) {
      simulation.setPaused(true);
      simulation.lastFrame = performance.now();
    }
  });

  els.isoRange.addEventListener('input', () => {
    const value = Number(els.isoRange.value);
    clearError();
    simulation.setIsolevel(value, { fromRange: true });
  });

  els.isolevel.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.isolevel.blur();
      return;
    }
    // Only allow numeric editing keys; reject spaces and other junk early.
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
    }
  });

  els.isolevel.addEventListener('input', () => {
    // Keep the field numeric while typing so invalid text can't accumulate.
    const cleaned = els.isolevel.value.replace(/[^0-9.\-]/g, '');
    if (cleaned !== els.isolevel.value) els.isolevel.value = cleaned;
    clearError();
  });

  els.isolevel.addEventListener('blur', () => simulation.commitIsolevel());

  els.reset.addEventListener('click', () => simulation.reset());
  els.resetTop.addEventListener('click', () => simulation.reset());

  for (const button of els.viewButtons) {
    button.addEventListener('click', () => {
      const view = button.dataset.view;
      if (view === 'reset') simulation.scene.resetCamera();
      else simulation.scene.setView(view);
    });
  }


  const canvas = document.getElementById('scene');
  canvas.addEventListener('pointerdown', () => {
    els.rotateHint.classList.add('is-hidden');
  }, { once: true });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    const isTyping = target instanceof HTMLElement && (
      target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
    );
    const isButton = target instanceof HTMLElement && target.tagName === 'BUTTON';
    if (event.code === 'Space' && !isTyping && !isButton) {
      event.preventDefault();
      simulation.setPaused(!simulation.paused);
    } else if (event.key.toLowerCase() === 's' && !isTyping) {
      event.preventDefault();
      simulation.step();
    } else if (event.key.toLowerCase() === 'r' && !isTyping) {
      event.preventDefault();
      simulation.reset();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) simulation.lastFrame = performance.now();
  });
}

try {
  init();
} catch (error) {
  console.error(error);
  const fallback = document.createElement('div');
  fallback.className = 'webgl-fallback';
  fallback.innerHTML = '<div><h1>WebGL is unavailable</h1><p>This laboratory needs WebGL2 to render the isosurface. Try a current version of Chrome, Firefox, or Safari with hardware acceleration enabled.</p></div>';
  document.getElementById('app').appendChild(fallback);
}
