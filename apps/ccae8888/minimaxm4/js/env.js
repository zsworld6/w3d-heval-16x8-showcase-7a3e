// The studio environment: an analytic HDR light rig (soft boxes and colour bars).
// It is evaluated into the six faces of a cube map and prefiltered with PMREM for the
// physically based materials — and the very same function bakes the matcaps used by the
// lightweight material tier, so both tiers reflect the same lime / violet / coral bars.

import * as THREE from 'three';

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const box = (x, a, b, s) => sm(a - s, a + s, x) * (1 - sm(b - s, b + s, x));

// Panels live on the walls of a unit cube: [axis, sign, uMin, uMax, vMin, vMax, soft, r, g, b]
const PANELS = [
  [1, 1, -0.85, 0.85, -0.85, 0.85, 0.1, 6.0, 6.0, 6.0],          // overhead soft box (white)
  [0, -1, -0.9, 0.9, 0.05, 0.55, 0.08, 3.6, 5.2, 0.4],          // lime key bar (left)
  [0, 1, -1.0, 1.0, -0.6, -0.1, 0.08, 3.0, 2.0, 7.0],           // violet bar (right)
  [1, -1, -0.1, 0.8, 0.45, 1.4, 0.12, 4.2, 1.1, 0.6],           // coral bounce (floor, front)
  [2, -1, -0.7, 0.5, -0.1, 0.7, 0.1, 2.6, 3.6, 4.6],            // ice back wall
  [2, 1, 0.2, 1.0, 0.15, 0.95, 0.1, 3.4, 3.0, 2.5],             // warm fill (front)
];
const SPOTS = [
  [-0.5, 0.62, 0.6, 900, 16],
  [0.72, 0.6, 0.34, 900, 16],
  [0.1, 0.3, -0.95, 500, 6],
];
const D = [0, 0, 0];

/**
 * Radiance arriving from direction (dx, dy, dz); `blur` widens every light (rough reflections).
 * @param {number[]} out receives [r, g, b]
 */
export function radiance(dx, dy, dz, out, blur = 1) {
  // Dark room with a brighter ceiling and a soft horizon band (keeps chrome readable).
  const up = Math.max(0, dy);
  const band = Math.exp(-(dy * dy) / 0.08) * 0.2;
  let r = 0.07 + 0.08 * up + band * 0.9;
  let g = 0.07 + 0.08 * up + band * 0.95;
  let b = 0.09 + 0.09 * up + band;
  D[0] = dx;
  D[1] = dy;
  D[2] = dz;
  for (let i = 0; i < PANELS.length; i++) {
    const p = PANELS[i];
    const axis = p[0];
    const along = D[axis] * p[1];
    if (along <= 0.02) continue;
    const u = D[(axis + 1) % 3] / along;
    const v = D[(axis + 2) % 3] / along;
    const m = box(u, p[2], p[3], p[6] * blur) * box(v, p[4], p[5], p[6] * blur);
    if (m <= 0) continue;
    r += p[7] * m;
    g += p[8] * m;
    b += p[9] * m;
  }
  const spotScale = 1 / (blur * blur);
  for (let i = 0; i < SPOTS.length; i++) {
    const s = SPOTS[i];
    const c = Math.max(0, (dx * s[0] + dy * s[1] + dz * s[2]) / Math.hypot(s[0], s[1], s[2]));
    const m = Math.pow(c, s[3] / (blur * blur)) * s[4] * spotScale;
    r += m;
    g += m;
    b += m;
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
  return out;
}

export function buildEnvironment(renderer, size = 256) {
  const N = size;
  const faces = [];
  const rgb = [0, 0, 0];
  const dirs = [
    (s, t) => [1, -t, -s],
    (s, t) => [-1, -t, s],
    (s, t) => [s, 1, t],
    (s, t) => [s, -1, -t],
    (s, t) => [s, -t, 1],
    (s, t) => [-s, -t, -1],
  ];
  for (let f = 0; f < 6; f++) {
    const data = new Uint16Array(N * N * 4);
    for (let y = 0; y < N; y++) {
      const t = ((y + 0.5) / N) * 2 - 1;
      for (let x = 0; x < N; x++) {
        const s = ((x + 0.5) / N) * 2 - 1;
        const d = dirs[f](s, t);
        const l = Math.hypot(d[0], d[1], d[2]);
        radiance(d[0] / l, d[1] / l, d[2] / l, rgb);
        const k = (y * N + x) * 4;
        data[k] = THREE.DataUtils.toHalfFloat(Math.min(rgb[0], 60));
        data[k + 1] = THREE.DataUtils.toHalfFloat(Math.min(rgb[1], 60));
        data[k + 2] = THREE.DataUtils.toHalfFloat(Math.min(rgb[2], 60));
        data[k + 3] = THREE.DataUtils.toHalfFloat(1);
      }
    }
    const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.needsUpdate = true;
    faces.push(tex);
  }
  const cube = new THREE.CubeTexture(faces);
  cube.format = THREE.RGBAFormat;
  cube.type = THREE.HalfFloatType;
  cube.colorSpace = THREE.LinearSRGBColorSpace;
  cube.minFilter = THREE.LinearFilter;
  cube.magFilter = THREE.LinearFilter;
  cube.generateMipmaps = false;
  cube.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromCubemap(cube);
  pmrem.dispose();
  cube.dispose();
  for (const f of faces) f.dispose();
  return target.texture;
}
