// Pure seabed model: height field, nearest-vertex search and depth colour ramp.
// No rendering code lives here so the maths can be exercised without a browser.

import { CLEARANCE, CRUST, EXTENT, HALF } from './config.js';

const TAU = Math.PI * 2;
const radians = (degrees) => (degrees * Math.PI) / 180;

/**
 * Three swells are summed. Their weights add up to 1, so the relief never
 * exceeds the amplitude. The first swell is the one the wavelength and phase
 * inputs describe; the other two add cross ripples at fixed harmonic ratios.
 */
export const SWELLS = Object.freeze(
  [
    { weight: 0.7, bearing: 20, harmonic: 1, phaseScale: 1, phaseBias: 0 },
    { weight: 0.22, bearing: -37, harmonic: 2.17, phaseScale: 1.7, phaseBias: 1.1 },
    { weight: 0.08, bearing: 71, harmonic: 4.3, phaseScale: -0.6, phaseBias: 2.4 },
  ].map((swell) => ({
    ...swell,
    dx: Math.cos(radians(swell.bearing)),
    dz: Math.sin(radians(swell.bearing)),
  })),
);

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Sample the seabed on a regular grid of `resolution` vertices per side.
 * Heights are relative to the mean seabed level; `mean` places that level
 * far enough below sea level (y = 0) that no crest can breach the surface.
 */
export function buildField(params) {
  const { amplitude, wavelength, phase, resolution } = params;
  const n = resolution;
  const cells = n - 1;
  const cell = EXTENT / cells;
  const mean = -(amplitude + CLEARANCE);

  const waves = SWELLS.map((swell, index) => {
    const length = wavelength / swell.harmonic;
    const k = TAU / length;
    return {
      // The primary swell is always drawn. The finer ripples fade out when the
      // grid cannot resolve them (fewer than ~4 cells per wavelength).
      gain: index === 0 ? swell.weight : swell.weight * smoothstep(2, 4, length / cell),
      kx: k * swell.dx,
      kz: k * swell.dz,
      offset: swell.phaseScale * radians(phase) + swell.phaseBias,
    };
  });

  const heights = new Float32Array(n * n);
  let min = Infinity;
  let max = -Infinity;
  for (let j = 0; j < n; j++) {
    const z = -HALF + j * cell;
    for (let i = 0; i < n; i++) {
      const x = -HALF + i * cell;
      let h = 0;
      for (const wave of waves) h += wave.gain * Math.sin(wave.kx * x + wave.kz * z + wave.offset);
      h *= amplitude;
      heights[j * n + i] = h;
      if (h < min) min = h;
      if (h > max) max = h;
    }
  }

  return {
    params: { ...params },
    n,
    cell,
    mean,
    heights,
    min,
    max,
    yMin: mean + min,
    yMax: mean + max,
    baseY: mean + min - CRUST,
    vertexCount: n * n,
    triangleCount: cells * cells * 2,
    /** World position of grid vertex (column i, row j). */
    vertex(i, j, out = [0, 0, 0]) {
      out[0] = -HALF + i * cell;
      out[1] = mean + heights[j * n + i];
      out[2] = -HALF + j * cell;
      return out;
    },
  };
}

/** Index of the grid vertex closest (in 3D) to a point on the terrain surface. */
export function findNearestVertex(field, px, py, pz) {
  const { n, cell, mean, heights } = field;
  let best = 0;
  let bestDistance = Infinity;
  for (let j = 0; j < n; j++) {
    const dz = -HALF + j * cell - pz;
    for (let i = 0; i < n; i++) {
      const dx = -HALF + i * cell - px;
      const dy = mean + heights[j * n + i] - py;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = j * n + i;
      }
    }
  }
  return best;
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Depth palette: abyssal blue at the deepest troughs, pale sand at the crests. */
const RAMP = [
  [0.0, 0x0c2c40],
  [0.28, 0x17566a],
  [0.52, 0x3a8a8a],
  [0.76, 0x97b894],
  [1.0, 0xecd9a6],
].map(([t, hex]) => ({
  t,
  hex,
  linear: [
    srgbToLinear(((hex >> 16) & 255) / 255),
    srgbToLinear(((hex >> 8) & 255) / 255),
    srgbToLinear((hex & 255) / 255),
  ],
}));

/**
 * Write the linear-space RGB for ramp position t (0 = deepest, 1 = highest)
 * into `target` starting at `offset`. Returns `target`.
 */
export function rampLinear(t, target, offset = 0) {
  const clamped = Math.min(1, Math.max(0, t));
  let upper = 1;
  while (upper < RAMP.length - 1 && clamped > RAMP[upper].t) upper += 1;
  const a = RAMP[upper - 1];
  const b = RAMP[upper];
  const mix = (clamped - a.t) / (b.t - a.t);
  target[offset] = a.linear[0] + (b.linear[0] - a.linear[0]) * mix;
  target[offset + 1] = a.linear[1] + (b.linear[1] - a.linear[1]) * mix;
  target[offset + 2] = a.linear[2] + (b.linear[2] - a.linear[2]) * mix;
  return target;
}

/** CSS colour for ramp position t. */
export function rampCss(t) {
  const target = rampLinear(t, [0, 0, 0]);
  const channel = (c) => Math.round(255 * linearToSrgb(Math.min(1, Math.max(0, c))));
  return `rgb(${channel(target[0])}, ${channel(target[1])}, ${channel(target[2])})`;
}

/** CSS gradient using the same stops, for the depth legend. */
export function rampGradient() {
  const stops = RAMP.map((stop) => {
    const r = (stop.hex >> 16) & 255;
    const g = (stop.hex >> 8) & 255;
    const b = stop.hex & 255;
    return `rgb(${r}, ${g}, ${b}) ${(stop.t * 100).toFixed(0)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
