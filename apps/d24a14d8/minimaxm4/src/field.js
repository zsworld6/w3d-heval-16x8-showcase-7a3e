/**
 * Bounded density field driven by orbital centres.
 *
 * The field lives on the cube [-DOMAIN_HALF, DOMAIN_HALF]^3. Every centre
 * contributes a compactly supported Wyvill kernel
 *
 *     k(p) = strength * (1 - |p - c|^2 / radius^2)^3        for |p - c| < radius
 *
 * and the density is the saturated sum of all kernels, clamped to [0, 1].
 *
 * Each centre follows a closed path built from two circular motions whose turn
 * counts are whole numbers, so the whole field loops seamlessly every
 * LOOP_SECONDS of simulation time.
 */

export const LOOP_SECONDS = 20;
export const DOMAIN_HALF = 1.2;

/** Layout of the packed centre buffer: x, y, z, radius, strength. */
export const STRIDE = 5;

const TAU = Math.PI * 2;

/**
 * Orbital centres. `orbit` and `wobble` are circular motions around the given
 * axis; `turns` is the number of revolutions per loop (negative = clockwise).
 * A wobble that turns the opposite way on the same axis combines with the
 * orbit into an ellipse, which is what makes the lobes drift in and out of
 * the core.
 */
const CENTER_DEFS = [
  {
    name: 'Core', color: '#ffd27a', radius: 0.7, strength: 1,
    offset: [0, 0, 0],
    orbit: { r: 0.08, turns: 1, phase: 0.3, axis: [0.25, 1, 0.15] },
    wobble: { r: 0.06, turns: 2, phase: 1.9, axis: [1, 0.3, 0.5] },
  },
  {
    name: 'A', color: '#ff5fa2', radius: 0.62, strength: 1,
    offset: [0.03, 0.02, -0.02],
    orbit: { r: 0.72, turns: 1, phase: 0, axis: [0.3, 1, 0.1] },
    wobble: { r: 0.1, turns: -1, phase: 0, axis: [0.3, 1, 0.1] },
  },
  {
    name: 'B', color: '#a970ff', radius: 0.6, strength: 1,
    offset: [-0.03, 0.03, 0.02],
    orbit: { r: 0.7, turns: -1, phase: 2.1, axis: [-0.5, 0.8, 0.3] },
    wobble: { r: 0.11, turns: 1, phase: 0, axis: [-0.5, 0.8, 0.3] },
  },
  {
    name: 'C', color: '#5b8dff', radius: 0.58, strength: 1,
    offset: [0.02, -0.04, 0.02],
    orbit: { r: 0.74, turns: 2, phase: 4.0, axis: [0.6, 0.5, 0.65] },
    wobble: { r: 0.09, turns: -2, phase: 0, axis: [0.6, 0.5, 0.65] },
  },
  {
    name: 'D', color: '#2fc8ff', radius: 0.6, strength: 1,
    offset: [-0.02, -0.02, -0.03],
    orbit: { r: 0.71, turns: -2, phase: 1.2, axis: [0.9, 0.25, -0.35] },
    wobble: { r: 0.1, turns: 2, phase: 0, axis: [0.9, 0.25, -0.35] },
  },
  {
    name: 'E', color: '#3fe6bd', radius: 0.57, strength: 1,
    offset: [0.03, 0.03, 0.03],
    orbit: { r: 0.73, turns: 3, phase: 5.2, axis: [-0.35, 0.4, 0.85] },
    wobble: { r: 0.1, turns: -3, phase: 0, axis: [-0.35, 0.4, 0.85] },
  },
  {
    name: 'F', color: '#7fe87a', radius: 0.59, strength: 1,
    offset: [-0.03, 0, 0.03],
    orbit: { r: 0.7, turns: -3, phase: 3.0, axis: [0.2, -0.55, 0.8] },
    wobble: { r: 0.09, turns: 3, phase: 0, axis: [0.2, -0.55, 0.8] },
  },
];

export const CENTER_COUNT = CENTER_DEFS.length;

/** Summary of the centres for the on-screen legend. */
export const CENTER_INFO = Object.freeze(
  CENTER_DEFS.map((def) => Object.freeze({
    name: def.name,
    color: def.color,
    radius: def.radius,
    turns: Math.abs(def.orbit.turns),
  })),
);

/**
 * Packed orbit table, one row per centre:
 * offset(3) | orbit r, turns, phase | u(3) | v(3) | wobble r, turns, phase | u(3) | v(3) | radius | strength
 */
const ORBIT_STRIDE = 23;
const orbits = new Float64Array(CENTER_COUNT * ORBIT_STRIDE);

/** Writes an orthonormal in-plane basis (u, v) for the given axis into `out`. */
function writePlaneBasis(nx, ny, nz, out, offset) {
  const length = Math.hypot(nx, ny, nz) || 1;
  nx /= length;
  ny /= length;
  nz /= length;
  // any seed vector that is not parallel to the axis will do
  const hx = Math.abs(ny) > 0.9 ? 1 : 0;
  const hy = Math.abs(ny) > 0.9 ? 0 : 1;
  const dot = hx * nx + hy * ny;
  let ux = hx - dot * nx;
  let uy = hy - dot * ny;
  let uz = -dot * nz;
  const uLength = Math.hypot(ux, uy, uz);
  ux /= uLength;
  uy /= uLength;
  uz /= uLength;
  out[offset] = ux;
  out[offset + 1] = uy;
  out[offset + 2] = uz;
  out[offset + 3] = ny * uz - nz * uy;
  out[offset + 4] = nz * ux - nx * uz;
  out[offset + 5] = nx * uy - ny * ux;
}

function srgbToLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function hexToLinear(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [
    srgbToLinear(((value >> 16) & 255) / 255),
    srgbToLinear(((value >> 8) & 255) / 255),
    srgbToLinear((value & 255) / 255),
  ];
}

for (let i = 0; i < CENTER_COUNT; i++) {
  const def = CENTER_DEFS[i];
  const o = i * ORBIT_STRIDE;
  orbits.set(def.offset, o);
  orbits[o + 3] = def.orbit.r;
  orbits[o + 4] = def.orbit.turns;
  orbits[o + 5] = def.orbit.phase;
  writePlaneBasis(def.orbit.axis[0], def.orbit.axis[1], def.orbit.axis[2], orbits, o + 6);
  orbits[o + 12] = def.wobble.r;
  orbits[o + 13] = def.wobble.turns;
  orbits[o + 14] = def.wobble.phase;
  writePlaneBasis(def.wobble.axis[0], def.wobble.axis[1], def.wobble.axis[2], orbits, o + 15);
  orbits[o + 21] = def.radius;
  orbits[o + 22] = def.strength;
}

/**
 * Creates the packed centre buffer (x, y, z, radius, strength per centre) and
 * the per-centre linear RGB palette used to tint the surface.
 */
export function createCenters() {
  const centers = new Float64Array(CENTER_COUNT * STRIDE);
  const palette = new Float32Array(CENTER_COUNT * 3);
  for (let i = 0; i < CENTER_COUNT; i++) {
    palette.set(hexToLinear(CENTER_DEFS[i].color), i * 3);
  }
  updateCenters(centers, 0);
  return { centers, palette };
}

const scratch = [0, 0, 0];

/** Position of centre `index` at simulation time `time` (seconds). */
export function centerPosition(index, time, out) {
  const o = index * ORBIT_STRIDE;
  const w = (TAU * time) / LOOP_SECONDS;
  const a = w * orbits[o + 4] + orbits[o + 5];
  const b = w * orbits[o + 13] + orbits[o + 14];
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  const ra = orbits[o + 3];
  const rb = orbits[o + 12];
  out[0] = orbits[o] + ra * (ca * orbits[o + 6] + sa * orbits[o + 9]) + rb * (cb * orbits[o + 15] + sb * orbits[o + 18]);
  out[1] = orbits[o + 1] + ra * (ca * orbits[o + 7] + sa * orbits[o + 10]) + rb * (cb * orbits[o + 16] + sb * orbits[o + 19]);
  out[2] = orbits[o + 2] + ra * (ca * orbits[o + 8] + sa * orbits[o + 11]) + rb * (cb * orbits[o + 17] + sb * orbits[o + 20]);
  return out;
}

/** Moves every centre along its orbit to the given simulation time. */
export function updateCenters(centers, time) {
  for (let i = 0; i < CENTER_COUNT; i++) {
    centerPosition(i, time, scratch);
    const o = i * STRIDE;
    centers[o] = scratch[0];
    centers[o + 1] = scratch[1];
    centers[o + 2] = scratch[2];
    centers[o + 3] = orbits[i * ORBIT_STRIDE + 21];
    centers[o + 4] = orbits[i * ORBIT_STRIDE + 22];
  }
  return centers;
}

/** Density of the field at a single point, in [0, 1]. */
export function densityAt(x, y, z, centers) {
  let sum = 0;
  for (let o = 0; o < centers.length; o += STRIDE) {
    const dx = x - centers[o];
    const dy = y - centers[o + 1];
    const dz = z - centers[o + 2];
    const radius = centers[o + 3];
    const q = (dx * dx + dy * dy + dz * dz) / (radius * radius);
    if (q < 1) {
      const w = 1 - q;
      sum += centers[o + 4] * w * w * w;
    }
  }
  return sum > 1 ? 1 : sum;
}

/**
 * Samples the bounded density field on a regular grid of `nodes^3` points
 * spanning [-half, half]^3 (x fastest, then y, then z).
 *
 * A centre can only raise the density inside its own support, so each centre
 * visits just the nodes it can reach. The result is identical to evaluating
 * densityAt() at every node, but skips the nodes that are guaranteed to be 0.
 */
export function sampleField(field, nodes, half, centers) {
  field.fill(0);
  const cell = (2 * half) / (nodes - 1);
  const last = nodes - 1;
  const toIndex = (v) => Math.min(last, Math.max(0, Math.round((v + half) / cell)));

  for (let o = 0; o < centers.length; o += STRIDE) {
    const cx = centers[o];
    const cy = centers[o + 1];
    const cz = centers[o + 2];
    const radius = centers[o + 3];
    const strength = centers[o + 4];
    const radius2 = radius * radius;
    const invRadius2 = 1 / radius2;

    const i0 = toIndex(cx - radius);
    const i1 = toIndex(cx + radius);
    const j0 = toIndex(cy - radius);
    const j1 = toIndex(cy + radius);
    const k0 = toIndex(cz - radius);
    const k1 = toIndex(cz + radius);

    for (let k = k0; k <= k1; k++) {
      const dz = k * cell - half - cz;
      const dz2 = dz * dz;
      if (dz2 >= radius2) continue;
      for (let j = j0; j <= j1; j++) {
        const dy = j * cell - half - cy;
        const dyz2 = dy * dy + dz2;
        if (dyz2 >= radius2) continue;
        let index = i0 + nodes * (j + nodes * k);
        for (let i = i0; i <= i1; i++, index++) {
          const dx = i * cell - half - cx;
          const q = (dx * dx + dyz2) * invRadius2;
          if (q < 1) {
            const w = 1 - q;
            field[index] += strength * w * w * w;
          }
        }
      }
    }
  }

  // the density saturates at 1
  for (let i = 0; i < field.length; i++) {
    if (field[i] > 1) field[i] = 1;
  }
  return field;
}
