// The "light field": a low-resolution 2D canvas of drifting aurora blobs that sits behind
// everything. It is cheap to draw, upscales into a soft gradient and shifts palette per section.

import { TAU, lerp, clamp, mixRgb, rgba } from './util.js';

// One palette per stage: hero, story 1-4, works, contact.
export const PALETTES = [
  { base: [7, 7, 12], blobs: [[64, 36, 214, 0.58], [12, 132, 138, 0.42], [104, 150, 20, 0.26], [20, 34, 130, 0.5]] },
  { base: [8, 10, 6], blobs: [[92, 130, 18, 0.5], [12, 110, 110, 0.32], [48, 34, 150, 0.38], [20, 60, 40, 0.4]] },
  { base: [12, 7, 6], blobs: [[190, 54, 28, 0.46], [206, 110, 20, 0.26], [62, 34, 150, 0.38], [120, 20, 40, 0.34]] },
  { base: [7, 6, 14], blobs: [[78, 46, 214, 0.54], [144, 32, 150, 0.32], [28, 66, 180, 0.38], [40, 24, 120, 0.42]] },
  { base: [6, 8, 13], blobs: [[44, 114, 180, 0.46], [16, 146, 142, 0.32], [60, 44, 164, 0.38], [24, 50, 110, 0.42]] },
  { base: [6, 6, 12], blobs: [[46, 34, 160, 0.48], [128, 32, 110, 0.32], [84, 126, 18, 0.22], [20, 28, 110, 0.46]] },
  { base: [7, 9, 8], blobs: [[110, 156, 22, 0.42], [16, 130, 130, 0.32], [62, 44, 164, 0.34], [30, 60, 40, 0.4]] },
];

const BLOBS = [
  { ox: 0.72, oy: 0.26, ax: 0.15, ay: 0.13, fx: 0.13, fy: 0.09, ph: 0.0, r: 0.66 },
  { ox: 0.2, oy: 0.72, ax: 0.17, ay: 0.12, fx: 0.09, fy: 0.12, ph: 1.7, r: 0.6 },
  { ox: 0.56, oy: 0.9, ax: 0.22, ay: 0.1, fx: 0.07, fy: 0.15, ph: 3.1, r: 0.48 },
  { ox: 0.1, oy: 0.16, ax: 0.12, ay: 0.15, fx: 0.11, fy: 0.08, ph: 4.4, r: 0.52 },
];

export function createLightfield(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) return { update() {}, resize() {} };

  let W = 2;
  let H = 2;
  const base = [7, 7, 12];
  const colors = PALETTES[0].blobs.map((b) => b.slice());

  function resize() {
    const scale = 0.2;
    W = canvas.width = Math.max(96, Math.round(window.innerWidth * scale));
    H = canvas.height = Math.max(96, Math.round(window.innerHeight * scale));
  }

  /**
   * @param {number} t      seconds
   * @param {number} stage  fractional palette index (0 = hero … 6 = contact)
   * @param {number} px     pointer x in [-1, 1]
   * @param {number} py     pointer y in [-1, 1]
   * @param {number} energy 0..1 extra brightness (e.g. while the hero is active)
   */
  function update(t, stage, px = 0, py = 0, energy = 0) {
    const i = clamp(Math.floor(stage), 0, PALETTES.length - 1);
    const j = Math.min(PALETTES.length - 1, i + 1);
    const f = clamp(stage - i);
    const A = PALETTES[i];
    const B = PALETTES[j];
    for (let k = 0; k < 3; k++) base[k] = lerp(A.base[k], B.base[k], f);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba(base);
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';
    const big = Math.max(W, H);
    for (let k = 0; k < BLOBS.length; k++) {
      const b = BLOBS[k];
      const ca = A.blobs[k];
      const cb = B.blobs[k];
      for (let c = 0; c < 3; c++) colors[k][c] = lerp(ca[c], cb[c], f);
      const alpha = lerp(ca[3], cb[3], f) * (1 + energy * 0.18);
      const x = (b.ox + Math.sin(t * b.fx + b.ph) * b.ax - px * 0.035 * (k + 1)) * W;
      const y = (b.oy + Math.cos(t * b.fy + b.ph * 1.3) * b.ay + py * 0.03 * (k + 1)) * H;
      const r = b.r * big;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(colors[k], alpha));
      g.addColorStop(0.55, rgba(colors[k], alpha * 0.32));
      g.addColorStop(1, rgba(colors[k], 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Vignette keeps the edges dark so type stays readable.
    ctx.globalCompositeOperation = 'source-over';
    const v = ctx.createRadialGradient(W * 0.5, H * 0.48, big * 0.25, W * 0.5, H * 0.5, big * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  resize();
  return { update, resize };
}

/** Film grain: a tiny tiled noise texture generated at runtime (no image files). */
export function createGrain(el) {
  const size = 180;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  const img = g.createImageData(size, size);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(rnd() * 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  el.style.backgroundImage = `url(${c.toDataURL('image/png')})`;
  let last = 0;
  return function tick(now) {
    if (now - last < 70) return;
    last = now;
    el.style.backgroundPosition = `${Math.floor(rnd() * size)}px ${Math.floor(rnd() * size)}px`;
  };
}

export { TAU };
