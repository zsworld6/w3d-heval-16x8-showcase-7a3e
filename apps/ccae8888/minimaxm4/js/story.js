// The narrative: four chapters that morph one single form through five shapes
// (soft cube → blob → torus → trefoil knot → spring) while the text is scrubbed by scroll.

import * as THREE from 'three';
import { TAU, clamp, lerp, damp, smoothstep, easeOutCubic, easeInOutCubic, $, $$ } from './util.js';
import { COLORS } from './materials.js';

const SEG_U = 200;
const SEG_V = 132;

const C = new THREE.Vector3();
const T = new THREE.Vector3();
const N = new THREE.Vector3();
const B = new THREE.Vector3();
const REF = new THREE.Vector3(0.31, 0.83, 0.46).normalize();

function dirFromUV(u, v, out) {
  const th = u * TAU;
  const ph = v * Math.PI;
  return out.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
}

function softCube(u, v, out) {
  dirFromUV(u, v, out);
  const n = 6;
  const d = Math.pow(Math.pow(Math.abs(out.x), n) + Math.pow(Math.abs(out.y), n) + Math.pow(Math.abs(out.z), n), 1 / n);
  return out.multiplyScalar(1.2 / d);
}

function blob(u, v, out) {
  dirFromUV(u, v, out);
  const th = u * TAU;
  const ph = v * Math.PI;
  const r = 1.14 + 0.17 * Math.sin(2 * th + 0.6) * Math.sin(2 * ph) + 0.09 * Math.sin(3 * th + 1.2) * Math.sin(3 * ph);
  return out.multiplyScalar(r);
}

const TORUS_R = 1.02;
const TORUS_r = 0.42;
function torus(u, v, out) {
  const a = u * TAU;
  const b = v * TAU;
  const q = TORUS_R + TORUS_r * Math.cos(a);
  return out.set(q * Math.cos(b), q * Math.sin(b), TORUS_r * Math.sin(a));
}

function knotCenter(t, out) {
  return out.set(Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t)).multiplyScalar(0.4);
}
const KNOT_r = 0.27;
function knot(u, v, out) {
  const a = u * TAU;
  const t = v * TAU;
  const e = 1e-3;
  knotCenter(t, C);
  knotCenter(t + e, T).sub(knotCenter(t - e, N)).normalize();
  N.copy(REF).addScaledVector(T, -REF.dot(T)).normalize();
  B.crossVectors(T, N);
  return out.copy(C).addScaledVector(N, Math.cos(a) * KNOT_r).addScaledVector(B, Math.sin(a) * KNOT_r);
}

const SPRING_TURNS = 3.5;
const SPRING_R = 0.78;
const SPRING_H = 3.3;
const SPRING_r = 0.2;
function springCenter(f, out) {
  const a = f * TAU * SPRING_TURNS;
  return out.set(SPRING_R * Math.cos(a), (f - 0.5) * SPRING_H, SPRING_R * Math.sin(a));
}
function spring(u, v, out) {
  const a = u * TAU;
  const f = v;
  const ang = f * TAU * SPRING_TURNS;
  springCenter(f, C);
  const k = TAU * SPRING_TURNS;
  T.set(-SPRING_R * Math.sin(ang) * k, SPRING_H, SPRING_R * Math.cos(ang) * k).normalize();
  N.set(Math.cos(ang), 0, Math.sin(ang));
  B.crossVectors(T, N);
  return out.copy(C).addScaledVector(N, Math.cos(a) * SPRING_r).addScaledVector(B, Math.sin(a) * SPRING_r);
}

const FORMS = [
  { fn: softCube, outward: (u, v, o) => o },
  { fn: blob, outward: (u, v, o) => o },
  { fn: torus, outward: (u, v, o) => o.set(TORUS_R * Math.cos(v * TAU), TORUS_R * Math.sin(v * TAU), 0) },
  { fn: knot, outward: (u, v, o) => knotCenter(v * TAU, o) },
  { fn: spring, outward: (u, v, o) => springCenter(v, o) },
];

function orientation(fn, outward) {
  const p = new THREE.Vector3();
  const pu = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const n = new THREE.Vector3();
  const o = new THREE.Vector3();
  const e = 1e-3;
  let s = 0;
  for (const [u, v] of [[0.3, 0.5], [0.62, 0.3], [0.1, 0.72], [0.8, 0.8], [0.45, 0.2]]) {
    fn(u, v, p);
    fn(u + e, v, pu).sub(p);
    fn(u, v + e, pv).sub(p);
    n.crossVectors(pu, pv);
    outward(u, v, o);
    s += n.dot(o);
  }
  return s >= 0 ? 1 : -1;
}

function buildForm({ fn, outward }) {
  const flip = orientation(fn, outward) < 0;
  const f = flip ? (u, v, out) => fn(1 - u, v, out) : fn;
  const cols = SEG_U + 1;
  const count = cols * (SEG_V + 1);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let j = 0; j <= SEG_V; j++) {
    for (let i = 0; i <= SEG_U; i++) {
      f(i / SEG_U, j / SEG_V, p);
      const k = (j * cols + i) * 3;
      pos[k] = p.x;
      pos[k + 1] = p.y;
      pos[k + 2] = p.z;
    }
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  const at = (i, j, out) => {
    const k = (j * cols + i) * 3;
    return out.set(pos[k], pos[k + 1], pos[k + 2]);
  };
  for (let j = 0; j <= SEG_V; j++) {
    for (let i = 0; i <= SEG_U; i++) {
      const i0 = (i - 1 + SEG_U) % SEG_U;
      const i1 = (i + 1) % SEG_U;
      const j0 = Math.max(j - 1, 0);
      const j1 = Math.min(j + 1, SEG_V);
      at(i1, j, a).sub(at(i0, j, p));
      at(i, j1, b).sub(at(i, j0, n));
      a.cross(b);
      if (a.lengthSq() < 1e-14) at(i, j, a).normalize();
      else a.normalize();
      const k = (j * cols + i) * 3;
      nor[k] = a.x;
      nor[k + 1] = a.y;
      nor[k + 2] = a.z;
    }
  }
  return { pos, nor };
}

function buildMorphGeometry() {
  const built = FORMS.map(buildForm);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(built[0].pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(built[0].nor, 3));
  const uvs = new Float32Array((SEG_U + 1) * (SEG_V + 1) * 2);
  for (let j = 0; j <= SEG_V; j++) {
    for (let i = 0; i <= SEG_U; i++) {
      const k = (j * (SEG_U + 1) + i) * 2;
      uvs[k] = i / SEG_U;
      uvs[k + 1] = j / SEG_V;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const indices = [];
  const cols = SEG_U + 1;
  for (let j = 0; j < SEG_V; j++) {
    for (let i = 0; i < SEG_U; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  geo.setIndex(indices);
  geo.morphAttributes.position = built.slice(1).map((f) => new THREE.Float32BufferAttribute(f.pos, 3));
  geo.morphAttributes.normal = built.slice(1).map((f) => new THREE.Float32BufferAttribute(f.nor, 3));
  geo.morphTargetsRelative = false;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.4);
  return geo;
}

const LOOKS = [
  { color: new THREE.Color(COLORS.lime), metalness: 0.0, roughness: 0.36, clearcoat: 0.7, iridescence: 0.001, env: 1.0 },
  { color: new THREE.Color(COLORS.coral), metalness: 0.0, roughness: 0.2, clearcoat: 1.0, iridescence: 0.001, env: 1.0 },
  { color: new THREE.Color('#7b5cff'), metalness: 0.75, roughness: 0.18, clearcoat: 0.6, iridescence: 0.3, env: 1.25 },
  { color: new THREE.Color('#e9edf7'), metalness: 1.0, roughness: 0.06, clearcoat: 0.3, iridescence: 1.0, env: 1.4 },
  { color: new THREE.Color(COLORS.lime), metalness: 0.9, roughness: 0.2, clearcoat: 1.0, iridescence: 0.4, env: 1.25 },
];

export function createStory({ materials }) {
  const geometry = buildMorphGeometry();
  const material = materials.make('gloss');
  if (materials.tier === 'pbr') {
    material.iridescenceIOR = 1.6;
    material.iridescenceThicknessRange = [200, 480];
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'story-form';
  mesh.frustumCulled = false;
  mesh.visible = false;

  const weights = [0, 0, 0, 0, 0];
  const anchor = new THREE.Vector3();
  const worksAnchor = new THREE.Vector3();
  const state = { scale: 2.3, spin: 0, tilt: 0 };

  function layout(aspect, halfW, halfH) {
    const k = smoothstep(0.62, 1.35, aspect);
    anchor.set(lerp(0, 0.4, k) * halfW, lerp(0.4, 0.04, k) * halfH, 0);
    worksAnchor.set(lerp(0, 0.26, k) * halfW, lerp(0.2, 0, k) * halfH, 0);
    state.scale = lerp(1.5, 2.25, k);
  }

  /**
   * @param {object} o
   * @param {number} o.heroP   hero scroll progress
   * @param {number} o.storyP  0..1 inside the pinned story
   * @param {number} o.worksIn 0..1 while the works section scrolls into view
   */
  function update(dt, t, { heroP, storyP, worksIn, px, py }) {
    const vis = smoothstep(0.5, 1, heroP) * (1 - smoothstep(0.5, 1, worksIn));
    mesh.visible = vis > 0.002;
    if (!mesh.visible) return;

    const c = storyP * 4;
    weights.fill(0);
    let morph = 0;
    if (c < 3) {
      const k = Math.max(0, Math.floor(c));
      const w = smoothstep(0.74, 1, c - k);
      morph = w;
      weights[k] = 1 - w;
      weights[k + 1] = w;
    } else {
      const w = smoothstep(0.02, 0.5, worksIn);
      morph = w;
      weights[3] = 1 - w;
      weights[4] = w;
    }
    const inf = mesh.morphTargetInfluences;
    for (let i = 0; i < 4; i++) inf[i] = weights[i + 1];

    // blend the look of the material with the same weights
    let r = 0, g = 0, b = 0, metal = 0, rough = 0, coat = 0, irid = 0, env = 0;
    for (let i = 0; i < 5; i++) {
      const w = weights[i];
      if (w <= 0) continue;
      const L = LOOKS[i];
      r += L.color.r * w; g += L.color.g * w; b += L.color.b * w;
      metal += L.metalness * w; rough += L.roughness * w; coat += L.clearcoat * w; irid += L.iridescence * w; env += L.env * w;
    }
    const look = { metalness: metal, roughness: rough, clearcoat: coat, iridescence: irid, env };
    materials.setLook(material, r, g, b, look);

    const move = easeInOutCubic(smoothstep(0, 0.6, worksIn));
    mesh.position.lerpVectors(anchor, worksAnchor, move);
    const pulse = Math.sin(morph * Math.PI);
    mesh.scale.setScalar(Math.max(0.0001, state.scale * vis * (1 + pulse * 0.07)));

    state.spin += dt * (0.32 + pulse * 2.4 + (1 - vis) * 1.5);
    state.tilt = damp(state.tilt, px * 0.22, 3, dt);
    mesh.rotation.set(0.36 + Math.sin(t * 0.31) * 0.2 + py * 0.12, state.spin, state.tilt);
  }

  return { mesh, layout, update, anchor };
}

/** DOM half of the story: chapter reveals, scrubbed word highlights, ghost type, counter. */
export function createStoryDOM() {
  const chapters = $$('.chapter').map((el) => {
    const body = $('.chapter__body', el);
    const words = body.textContent.trim().split(/\s+/);
    body.textContent = '';
    const spans = words.map((w, i) => {
      const s = document.createElement('span');
      s.className = 'w';
      s.textContent = w;
      s.style.setProperty('--i', ((i / Math.max(1, words.length - 1)) * 0.78).toFixed(3));
      body.appendChild(s);
      body.appendChild(document.createTextNode(' '));
      return s;
    });
    return { el, body, spans, live: false, vars: [-1, -1, -1, -1, -1] };
  });
  const ghost = $('.story__ghost');
  const ghostWords = $$('.story__ghost span');
  const cur = $('#story-cur');
  const bar = $('#story-bar');
  let lastCur = -1;
  let lastBar = -1;
  let lastGhost = -1;

  function update({ heroP, storyP, worksIn }) {
    const active = heroP > 0.25 && worksIn < 0.35;
    const c = storyP * 4;

    chapters.forEach((ch, k) => {
      const lp = c - k;
      // The first chapter is already on stage when the story section arrives.
      const live = active && (k === 0 ? lp >= 0 : lp > 0) && (k === 3 ? storyP < 1.0001 : lp < 1);
      if (live !== ch.live) {
        ch.live = live;
        ch.el.classList.toggle('is-live', live);
      }
      if (!live) return;
      const e = k === 0 ? 1 : smoothstep(0.02, 0.24, lp);
      const x = k === 3 ? 0 : smoothstep(0.8, 0.97, lp);
      const v = [
        easeOutCubic(clamp(e * 1.6)),
        easeOutCubic(clamp(e * 1.6 - 0.14)),
        easeOutCubic(clamp(e * 1.6 - 0.28)),
        easeOutCubic(clamp(e * 1.6 - 0.42)),
        x,
      ];
      for (let i = 0; i < 5; i++) {
        const q = Math.round(v[i] * 500) / 500;
        if (q !== ch.vars[i]) {
          ch.vars[i] = q;
          ch.el.style.setProperty(`--e${i < 4 ? i : 'x'}`, q);
        }
      }
      const p = lerp(k === 0 ? 0.4 : 0, 1.1, smoothstep(0.12, 0.74, lp));
      ch.body.style.setProperty('--p', p.toFixed(3));
    });

    const ghostOpacity = smoothstep(0.35, 0.95, heroP) * (1 - smoothstep(0, 0.3, worksIn));
    const gq = Math.round(ghostOpacity * 200) / 200;
    if (gq !== lastGhost) {
      lastGhost = gq;
      ghost.style.opacity = gq;
      ghost.classList.toggle('is-live', gq > 0.001);
    }
    if (gq > 0.001) {
      ghostWords.forEach((w, k) => {
        const lp = c - k;
        const o = k === 3 ? smoothstep(0.02, 0.24, lp) : smoothstep(0.02, 0.24, lp) * (1 - smoothstep(0.8, 0.97, lp));
        w.style.opacity = o.toFixed(3);
        w.style.transform = `translate3d(${lerp(7, -9, lp).toFixed(2)}vw, 0, 0)`;
      });
    }

    const idx = clamp(Math.floor(c), 0, 3);
    if (idx !== lastCur) {
      lastCur = idx;
      if (cur) cur.textContent = String(idx + 1).padStart(2, '0');
    }
    const bq = Math.round(storyP * 400) / 400;
    if (bq !== lastBar) {
      lastBar = bq;
      if (bar) bar.style.transform = `scaleX(${bq})`;
    }
  }

  return { update };
}
