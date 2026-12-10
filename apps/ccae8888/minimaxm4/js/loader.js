// The loading screen: a rotating letter cube whose six faces carry the letters of
// "NORB STUDIO". As it spins, the faces advance through the name (N-O-R-B-S-T → O-R-B-S-T-U …)
// so the studio name keeps repeating on the cube. When loading ends the very same cube
// flies into the header and stays there as a live 3D logo.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, damp, smoothstep, easeOutBack, easeInOutCubic, easeOutCubic, $, $$ } from './util.js';

const LETTERS = 'NORBSTUDIO';
const FACE_COLORS = ['#d4ff3a', '#17171f', '#8b6cff', '#ff5a3c', '#f3f1ea', '#bfe6ff'];
const LETTER_COLORS = ['#0b0b10', '#d4ff3a', '#f3f1ea', '#0b0b10', '#0b0b10', '#3b2bb8'];
// Face order: +z (front), +x (right), +y (top), -z (back), -x (left), -y (bottom).
const FACE_DIRS = [
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, -1],
  [-1, 0, 0],
  [0, -1, 0],
];
const FACE_EULER = [
  [0, 0, 0],
  [0, Math.PI / 2, 0],
  [-Math.PI / 2, 0, 0],
  [0, Math.PI, 0],
  [0, -Math.PI / 2, 0],
  [Math.PI / 2, 0, 0],
];

function drawLetter(g, S, char, index, displayFont, monoFont) {
  const k = S / 512;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#fff';
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = 4;
  g.strokeRect(30, 30, 452, 452);

  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `800 360px ${displayFont}`;
  const m = g.measureText(char);
  const asc = m.actualBoundingBoxAscent || 260;
  const desc = m.actualBoundingBoxDescent || 0;
  g.fillText(char, 256, 256 + (asc - desc) / 2 - 16);

  g.font = `500 22px ${monoFont}`;
  g.textAlign = 'left';
  g.fillText('NORB STUDIO', 52, 460);
  g.textAlign = 'right';
  g.fillText(`${String(index + 1).padStart(2, '0')}/10`, 460, 460);
}

function makeLetterTexture(char, index, displayFont, monoFont) {
  const S = 384;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  drawLetter(c.getContext('2d', { willReadFrequently: true }), S, char, index, displayFont, monoFont);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export class LetterCube {
  constructor({ displayFont, monoFont }) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    this.camera.position.set(0, 0, 24);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(3, 5, 6);
    this.scene.add(key);

    this.root = new THREE.Group();
    this.spinner = new THREE.Group();
    this.root.add(this.spinner);
    this.scene.add(this.root);

    const mats = FACE_COLORS.map((color) => new THREE.MeshLambertMaterial({ color, toneMapped: false }));
    // BoxGeometry group order is +x, -x, +y, -y, +z, -z.
    const body = new THREE.Mesh(new RoundedBoxGeometry(2, 2, 2, 5, 0.14), [
      mats[1], mats[4], mats[2], mats[5], mats[0], mats[3],
    ]);
    this.spinner.add(body);

    this.displayFont = displayFont;
    this.monoFont = monoFont;
    this.textures = Array.from(LETTERS).map((ch, i) => makeLetterTexture(ch, i, displayFont, monoFont));
    const planeGeo = new THREE.PlaneGeometry(1.9, 1.9);
    this.faces = FACE_DIRS.map((dir, i) => {
      const material = new THREE.MeshBasicMaterial({
        alphaMap: this.textures[i],
        color: LETTER_COLORS[i],
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(planeGeo, material);
      mesh.position.set(dir[0] * 1.003, dir[1] * 1.003, dir[2] * 1.003);
      mesh.rotation.set(...FACE_EULER[i]);
      this.spinner.add(mesh);
      return { mesh, material, shown: i, to: i, flip: 1 };
    });

    this.shiftIndex = 0;
    this.shiftTimer = 0;
    this.shiftInterval = 0.34;
    this.spin = 0.6;
    this.spinSpeed = 1;
    this.boost = 0;
    this.upp = 1;
    this.vw = 1;
    this.vh = 1;
    this.onShift = null;
  }

  /** Redraw the face textures once the web fonts have arrived. */
  redrawLetters() {
    this.textures.forEach((tex, i) => {
      drawLetter(tex.image.getContext('2d', { willReadFrequently: true }), 384, LETTERS[i], i, this.displayFont, this.monoFont);
      tex.needsUpdate = true;
    });
  }

  setViewport(w, h) {
    this.vw = w;
    this.vh = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.upp = (2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / h;
  }

  /** Place the cube in CSS pixels: centre (cx, cy) and edge length in px. */
  place(cx, cy, size) {
    this.root.position.set((cx - this.vw / 2) * this.upp, -(cy - this.vh / 2) * this.upp, 0);
    this.root.scale.setScalar((size * this.upp) / 2);
  }

  shift() {
    this.shiftIndex = (this.shiftIndex + 1) % LETTERS.length;
    for (const f of this.faces) {
      f.to = (f.to + 1) % LETTERS.length;
      f.flip = Math.min(f.flip, 0);
    }
    if (this.onShift) this.onShift(this.shiftIndex);
  }

  update(dt, t) {
    this.boost = damp(this.boost, 0, 2.2, dt);
    this.spin += dt * (this.spinSpeed + this.boost);
    this.spinner.rotation.set(0.46 + Math.sin(t * 0.8) * 0.3, this.spin, 0.2 * Math.sin(t * 0.55));

    this.shiftTimer += dt;
    if (this.shiftTimer >= this.shiftInterval) {
      this.shiftTimer = 0;
      this.shift();
    }

    for (const f of this.faces) {
      if (f.flip >= 1) continue;
      f.flip = Math.min(1, f.flip + dt / 0.3);
      if (f.flip >= 0.5 && f.shown !== f.to) {
        f.shown = f.to;
        f.material.alphaMap = this.textures[f.to];
      }
      const k = f.flip < 0.5 ? 1 - f.flip * 2 : (f.flip - 0.5) * 2;
      f.mesh.scale.x = Math.max(0.001, easeOutBack(k));
    }
  }
}

const MIN_TIME = 1.1; // seconds the cube is shown before it is allowed to leave
const EXIT_TIME = 0.62;

export function createLoader({ cube, reducedMotion }) {
  const el = $('#loader');
  const pctEl = $('#loader-pct');
  const barEl = $('#loader-bar');
  const statusEl = $('#loader-status');
  const letterEls = $$('#loader-letters span');
  const dockEl = $('#brand-cube');

  let t = 0;
  let progress = 0;
  let target = 0;
  let phase = 'loading';
  let exitT = 0;
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let from = { x: vw / 2, y: vh * 0.47, size: 240 };
  const minTime = reducedMotion ? 0.5 : MIN_TIME;

  function stage() {
    return { x: vw / 2, y: vh * (vw <= 720 ? 0.44 : 0.47), size: Math.min(vw * 0.86, vh * 0.74, 640) * 0.4 };
  }

  function dock() {
    const r = dockEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) * 0.78 };
  }

  function highlight(shiftIndex) {
    const on = new Set();
    for (let i = 0; i < 6; i++) on.add((i + shiftIndex) % LETTERS.length);
    letterEls.forEach((s, i) => s.classList.toggle('is-on', on.has(i)));
  }
  cube.onShift = highlight;
  highlight(0);

  function resize(w, h) {
    vw = w;
    vh = h;
    cube.setViewport(w, h);
  }

  function setTarget(p, label) {
    target = Math.max(target, clamp(p));
    if (label && statusEl) statusEl.textContent = label;
  }

  let isReady = false;
  function ready() {
    isReady = true;
    target = 1;
    if (window.__norbDebug) console.log(`loader.ready t=${t.toFixed(2)} @${performance.now().toFixed(0)}`);
  }

  function beginExit() {
    if (window.__norbDebug) console.log(`loader.beginExit t=${t.toFixed(2)} @${performance.now().toFixed(0)}`);
    phase = 'exit';
    exitT = 0;
    from = stage();
    cube.shiftInterval = 0.15;
    document.body.classList.add('is-ready');
  }

  function update(dt) {
    t += dt;
    if (phase === 'loading') {
      const clock = clamp(t / minTime);
      progress = damp(progress, Math.min(clock, target), 14, dt);
      if (isReady && t >= minTime) {
        progress = 1;
        beginExit();
      }
      cube.spinSpeed = lerp(0.9, 3.4, smoothstep(0, 1.1, t));
      const s = stage();
      const appear = easeOutBack(clamp(t / 0.55));
      cube.place(s.x, s.y, s.size * Math.max(0.001, appear));
    } else if (phase === 'exit') {
      exitT = Math.min(1, exitT + dt / EXIT_TIME);
      const k = easeInOutCubic(exitT);
      const d = dock();
      const arc = Math.sin(k * Math.PI) * vh * 0.06;
      cube.place(lerp(from.x, d.x, k), lerp(from.y, d.y, k) - arc, lerp(from.size, d.size, k));
      cube.spinSpeed = lerp(7.5, 1.1, easeOutCubic(exitT));
      if (exitT >= 1) {
        phase = 'done';
        cube.shiftInterval = 1.25;
        document.body.classList.add('is-loader-done');
      }
    } else {
      const d = dock();
      cube.place(d.x, d.y, d.size);
      cube.spinSpeed = damp(cube.spinSpeed, 0.95, 4, dt);
    }

    cube.update(dt, t);

    if (phase !== 'done') {
      const shown = Math.round(progress * 100);
      if (pctEl) pctEl.textContent = String(shown).padStart(3, '0');
      if (barEl) barEl.style.transform = `scaleX(${progress.toFixed(4)})`;
    }
  }

  function restart() {
    phase = 'loading';
    isReady = false;
    t = 0;
    progress = 0;
    target = 0;
    exitT = 0;
    cube.shiftInterval = 0.34;
    cube.shiftTimer = 0;
    document.body.classList.remove('is-ready', 'is-loader-done');
    document.body.classList.add('is-loading');
  }

  resize(vw, vh);
  return { update, resize, setTarget, ready, restart, get phase() { return phase; }, get progress() { return progress; } };
}
