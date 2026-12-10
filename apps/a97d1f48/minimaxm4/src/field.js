import { Box3, Vector3 } from 'three';
import { PALETTE } from './palette.js';

// The field is generated from a fixed seed with a seeded PRNG, so every
// page load produces exactly the same ribbons, lengths and default colors.
export const FIELD_SEED = 0x5eed0f1e;
export const GRID_COLS = 6;
export const GRID_ROWS = 5;
export const RIBBON_COUNT = GRID_COLS * GRID_ROWS;
export const POINTS_PER_RIBBON = 64;

const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Neighbouring ribbons in the grid always get different default colors.
function defaultColorIndex(col, row) {
  return (((2 * row - col + 1) % PALETTE.length) + PALETTE.length) % PALETTE.length;
}

export function createField() {
  const random = mulberry32(FIELD_SEED);
  const spacingX = 3.1;
  const spacingZ = 3.0;
  const ribbons = [];

  for (let index = 0; index < RIBBON_COUNT; index++) {
    const col = index % GRID_COLS;
    const row = Math.floor(index / GRID_COLS);
    const staggered = row % 2 === 1 ? spacingX * 0.25 : -spacingX * 0.25;

    // Every random draw happens in a fixed order, one ribbon at a time.
    const p = {
      centerX: (col - (GRID_COLS - 1) / 2) * spacingX + staggered + (random() - 0.5) * 1.4,
      centerZ: (row - (GRID_ROWS - 1) / 2) * spacingZ + (random() - 0.5) * 1.4,
      span: 5.2 + random() * 3.0,
      height: 2.7 + random() * 2.9,
      heading: (random() - 0.5) * 0.7 + (row % 2 === 0 ? -0.1 : 0.1),
      skew: (random() - 0.5) * 0.5,
      bendA: (random() - 0.5) * 2.6,
      bendB: (random() - 0.5) * 1.2,
      bendPhase: random() * TAU,
      ripple: 0.05 + random() * 0.09,
      rippleFreq: 1.2 + random() * 1.4,
      ripplePhase: random() * TAU,
      twist: (random() - 0.5) * TAU * 1.3,
      // Start with the flat face toward the side camera (width lying in the
      // arch plane), then let the twist roll the ribbon along its length.
      twistPhase: Math.PI / 2 + (random() - 0.5) * 1.0,
      width: 0.58 + random() * 0.18,
    };

    const axis = new Vector3(Math.cos(p.heading), 0, Math.sin(p.heading));
    const perp = new Vector3(-axis.z, 0, axis.x);

    const points = [];
    for (let k = 0; k < POINTS_PER_RIBBON; k++) {
      const t = k / (POINTS_PER_RIBBON - 1);
      const u = t * 2 - 1;
      const envelope = Math.max(0, 1 - u * u);
      const arch = Math.pow(envelope, 0.85);
      const y =
        p.height * arch * (1 + p.skew * u) +
        p.height * p.ripple * Math.sin(p.rippleFreq * TAU * t + p.ripplePhase) * envelope;
      const lateral =
        p.bendA * Math.sin(Math.PI * u) +
        p.bendB * Math.sin(TAU * u + p.bendPhase) * (0.35 + 0.65 * envelope);
      const along = u * p.span * 0.5;
      points.push(
        new Vector3(
          p.centerX + axis.x * along + perp.x * lateral,
          Math.max(0, y),
          p.centerZ + axis.z * along + perp.z * lateral,
        ),
      );
    }

    let length = 0;
    for (let k = 1; k < points.length; k++) length += points[k].distanceTo(points[k - 1]);

    const box = new Box3().setFromPoints(points);
    box.expandByScalar(p.width * 0.5);
    const center = box.getCenter(new Vector3());

    // Horizontal direction from the ribbon toward the camera used for the
    // side orthographic view: perpendicular to the ribbon's main axis and
    // always on the +Z half-space.
    const sideDir = new Vector3().subVectors(points[points.length - 1], points[0]);
    sideDir.y = 0;
    if (sideDir.lengthSq() < 1e-8) sideDir.set(1, 0, 0);
    sideDir.normalize();
    sideDir.set(sideDir.z, 0, -sideDir.x);
    if (sideDir.z < 0) sideDir.negate();

    ribbons.push({
      id: index + 1,
      points,
      length,
      box,
      center,
      sideDir,
      perp,
      width: p.width,
      twist: p.twist,
      twistPhase: p.twistPhase,
      defaultColorIdx: defaultColorIndex(col, row),
    });
  }

  return ribbons;
}
