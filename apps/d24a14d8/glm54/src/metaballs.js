import { Color } from 'three';

export const DEFAULTS = Object.freeze({
  isolevel: 1,
  speed: 1,
  paused: false,
});

// Orbital centers. Each one rides a tilted ellipse around the origin; their
// overlapping Gaussian falloffs merge into one continuously deforming blob.
const CENTER_SPECS = [
  { radius: 0.2, height: 0.05, speed: 0.8, phase: 0.0, tilt: 0.5, strength: 2.2, sigma: 0.115, color: '#ffb36b' },
  { radius: 0.18, height: -0.08, speed: -1.15, phase: Math.PI * 0.62, tilt: -0.35, strength: 2.0, sigma: 0.112, color: '#ff7a59' },
  { radius: 0.22, height: 0.11, speed: 0.55, phase: Math.PI * 1.35, tilt: 0.85, strength: 1.75, sigma: 0.108, color: '#ffd9a0' },
  { radius: 0.16, height: -0.13, speed: 1.65, phase: Math.PI * 0.2, tilt: -0.7, strength: 1.6, sigma: 0.105, color: '#ff9f43' },
  { radius: 0.14, height: 0.15, speed: -0.7, phase: Math.PI * 0.9, tilt: 0.2, strength: 1.4, sigma: 0.1, color: '#ffe4b8' },
];

export class MetaballField {
  constructor(resolution = 48) {
    this.resolution = resolution;
    this.time = 0;
    this.centers = CENTER_SPECS.map((spec) => ({
      ...spec,
      color: new Color(spec.color),
      x: 0,
      y: 0,
      z: 0,
    }));
    this.updateCenters();
  }

  /** Advance the field's internal time without changing geometry. */
  setTime(seconds) {
    this.time = seconds;
    this.updateCenters();
  }

  updateCenters() {
    const t = this.time;
    for (const c of this.centers) {
      const angle = c.phase + t * c.speed;
      const wobble = Math.sin(t * 0.55 + c.phase) * 0.1;
      const r = c.radius * (1 + wobble);
      const tilt = c.tilt + Math.sin(t * 0.23 + c.phase) * 0.18;
      c.x = Math.cos(angle) * r;
      c.y = Math.sin(angle) * r * Math.sin(tilt) + c.height;
      c.z = Math.sin(angle) * r * Math.cos(tilt);
    }
  }

  /**
   * Fill `field` (Float32Array, resolution^3) with metaball density in
   * [-0.5, 0.5]^3. Each ball only writes into its own bounded sub-box, so the
   * cost scales with the number of balls rather than the full grid.
   */
  sample(field) {
    const n = this.resolution;
    const inv = 1 / (n - 1);
    field.fill(0);

    for (const c of this.centers) {
      const reach = c.sigma * 3.4;
      const minGX = Math.max(0, Math.floor((c.x - reach + 0.5) * (n - 1)));
      const maxGX = Math.min(n - 1, Math.ceil((c.x + reach + 0.5) * (n - 1)));
      const minGY = Math.max(0, Math.floor((c.y - reach + 0.5) * (n - 1)));
      const maxGY = Math.min(n - 1, Math.ceil((c.y + reach + 0.5) * (n - 1)));
      const minGZ = Math.max(0, Math.floor((c.z - reach + 0.5) * (n - 1)));
      const maxGZ = Math.min(n - 1, Math.ceil((c.z + reach + 0.5) * (n - 1)));
      const denom = 2 * c.sigma * c.sigma;

      for (let gz = minGZ; gz <= maxGZ; gz++) {
        const wz = gz * inv - 0.5;
        const dz = wz - c.z;
        const dz2 = dz * dz;
        for (let gy = minGY; gy <= maxGY; gy++) {
          const wy = gy * inv - 0.5;
          const dy = wy - c.y;
          const dydz = dy * dy + dz2;
          let idx = gz * n * n + gy * n;
          for (let gx = minGX; gx <= maxGX; gx++) {
            const wx = gx * inv - 0.5;
            const dx = wx - c.x;
            const r2 = dx * dx + dydz;
            field[idx + gx] += c.strength * Math.exp(-r2 / denom);
          }
        }
      }
    }
    // Smooth window: force the field to zero on the cube faces so the
    // isosurface is always closed inside the sampled volume.
    const fadeStart = 0.4;
    const fadeEnd = 0.498;
    for (let z = 0; z < n; z++) {
      const az = Math.abs(z * inv - 0.5);
      for (let y = 0; y < n; y++) {
        const ay = Math.abs(y * inv - 0.5);
        let idx = z * n * n + y * n;
        for (let x = 0; x < n; x++) {
          const ax = Math.abs(x * inv - 0.5);
          const m = Math.max(ax, ay, az);
          if (m <= fadeStart) { idx++; continue; }
          const t = Math.min(1, (m - fadeStart) / (fadeEnd - fadeStart));
          const window = 1 - t * t * (3 - 2 * t);
          field[idx++] *= window;
        }
      }
    }
    return field;
  }
}

/** Deterministic pseudo-random in [0, 1), for star placement. */
export function seededRandom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
