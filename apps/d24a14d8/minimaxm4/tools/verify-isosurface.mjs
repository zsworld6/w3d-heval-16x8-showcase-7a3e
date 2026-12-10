/**
 * Numeric checks for the isosurface pipeline (no browser needed):
 *
 *   node tools/verify-isosurface.mjs
 *
 * Verifies that the grid sampler matches a direct point evaluation of the
 * field, that the extracted mesh is watertight and consistently wound, that
 * its triangles face outward, and that the default isolevel never touches the
 * boundary of the sampled domain.
 */

import {
  CENTER_COUNT,
  DOMAIN_HALF,
  LOOP_SECONDS,
  STRIDE,
  centerPosition,
  createCenters,
  densityAt,
  updateCenters,
} from '../src/field.js';
import { IsosurfaceExtractor } from '../src/marchingCubes.js';

const RESOLUTION = Number(process.argv[2] ?? 64);
const ISOLEVEL = Number(process.argv[3] ?? 0.5);
const SAMPLES = Number(process.argv[4] ?? 24);

const { centers, palette } = createCenters();
const extractor = new IsosurfaceExtractor(RESOLUTION, DOMAIN_HALF);
const nodes = extractor.nodes;
const cell = extractor.cell;

let failures = 0;
function check(label, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

// 1. the grid sampler is a faithful evaluation of the field
{
  let worst = 0;
  for (const time of [0, 3.7, 11.1, 19.99]) {
    updateCenters(centers, time);
    extractor.sample(centers);
    for (let k = 0; k < nodes; k += 3) {
      for (let j = 0; j < nodes; j += 3) {
        for (let i = 0; i < nodes; i += 3) {
          const x = -DOMAIN_HALF + i * cell;
          const y = -DOMAIN_HALF + j * cell;
          const z = -DOMAIN_HALF + k * cell;
          const expected = densityAt(x, y, z, centers);
          worst = Math.max(worst, Math.abs(expected - extractor.field[i + nodes * (j + nodes * k)]));
        }
      }
    }
  }
  check('grid samples match densityAt()', worst < 1e-6, `max error ${worst.toExponential(2)}`);
}

// 2. loop periodicity: the field at t = 0 equals the field at t = LOOP_SECONDS
{
  const a = new Float64Array(centers.length);
  const b = new Float64Array(centers.length);
  updateCenters(a, 0);
  updateCenters(b, LOOP_SECONDS);
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  check('centres loop seamlessly', worst < 1e-9, `max drift ${worst.toExponential(2)}`);
}

// 3. mesh topology, orientation and bounds over the whole loop
let minTriangles = Infinity;
let maxTriangles = 0;
let maxExtent = 0;
let componentCounts = new Set();
let totalMs = 0;
let openSamples = 0;
let slivers = 0;
let maxGenus = 0;

for (let s = 0; s < SAMPLES; s++) {
  const time = (s / SAMPLES) * LOOP_SECONDS;
  updateCenters(centers, time);

  const t0 = performance.now();
  extractor.sample(centers);
  const mesh = extractor.extract(ISOLEVEL, centers, palette);
  totalMs += performance.now() - t0;

  const { positions, normals, indices, vertexCount, triangleCount } = mesh;
  minTriangles = Math.min(minTriangles, triangleCount);
  maxTriangles = Math.max(maxTriangles, triangleCount);

  let inBounds = true;
  let unitNormals = true;
  let extent = 0;
  for (let v = 0; v < vertexCount; v++) {
    for (let a = 0; a < 3; a++) {
      const p = positions[v * 3 + a];
      if (!(Math.abs(p) <= DOMAIN_HALF + 1e-6)) inBounds = false;
      extent = Math.max(extent, Math.abs(p));
    }
    const len = Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]);
    if (Math.abs(len - 1) > 1e-4) unitNormals = false;
  }
  maxExtent = Math.max(maxExtent, extent);

  // directed edges: every edge must be used once in each direction (closed, consistently wound)
  const directed = new Map();
  let degenerate = 0;
  let facing = 0;
  let volume = 0;
  for (let t = 0; t < triangleCount; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];
    for (const [a, b] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const key = a * vertexCount + b;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const area2 = Math.hypot(nx, ny, nz);
    if (area2 === 0) degenerate++;
    else if (area2 < 1e-12) slivers++;
    else {
      const mx = normals[ia * 3] + normals[ib * 3] + normals[ic * 3];
      const my = normals[ia * 3 + 1] + normals[ib * 3 + 1] + normals[ic * 3 + 1];
      const mz = normals[ia * 3 + 2] + normals[ib * 3 + 2] + normals[ic * 3 + 2];
      if (nx * mx + ny * my + nz * mz > 0) facing++;
    }
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }

  let unmatched = 0;
  for (const [key, count] of directed) {
    const a = Math.floor(key / vertexCount);
    const b = key % vertexCount;
    if (count !== 1 || directed.get(b * vertexCount + a) !== 1) unmatched++;
  }

  // connected components (union-find)
  const parent = Int32Array.from({ length: vertexCount }, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (let t = 0; t < triangleCount; t++) {
    const a = find(indices[t * 3]);
    const b = find(indices[t * 3 + 1]);
    const c = find(indices[t * 3 + 2]);
    parent[b] = a;
    parent[c] = a;
  }
  let components = 0;
  for (let v = 0; v < vertexCount; v++) if (find(v) === v) components++;
  componentCounts.add(components);

  const touching = extent > DOMAIN_HALF - cell * 0.75;
  if (touching) openSamples++;

  if (s === 0 || s === SAMPLES / 2) {
    console.log(
      `     t=${time.toFixed(2)}s  ${triangleCount} triangles, ${vertexCount} vertices, ` +
        `${components} component(s), volume ${volume.toFixed(3)}`,
    );
  }

  check(`t=${time.toFixed(2)}s vertices inside the domain`, inBounds);
  check(`t=${time.toFixed(2)}s unit normals`, unitNormals);
  check(`t=${time.toFixed(2)}s no zero-area triangles`, degenerate === 0, `${degenerate} degenerate, ${slivers} slivers`);
  if (!touching) {
    check(`t=${time.toFixed(2)}s closed and consistently wound`, unmatched === 0, `${unmatched} unmatched edges`);
    // closed orientable surface: V - E + F = 2C - 2g, with E = 3F / 2 and genus g >= 0
    const euler = vertexCount - triangleCount / 2;
    const genus = (2 * components - euler) / 2;
    maxGenus = Math.max(maxGenus, genus);
    check(
      `t=${time.toFixed(2)}s Euler characteristic V - E + F = 2C - 2g`,
      Number.isInteger(genus) && genus >= 0,
      `V=${vertexCount} F=${triangleCount} C=${components} g=${genus}`,
    );
  }
  check(`t=${time.toFixed(2)}s triangles face outward`, facing > triangleCount * 0.999 && volume > 0, `${facing}/${triangleCount}, volume ${volume.toFixed(3)}`);
}

console.log('');
console.log(`resolution ${RESOLUTION} (${nodes}^3 nodes), isolevel ${ISOLEVEL}, ${CENTER_COUNT} centres`);
console.log(`triangles ${minTriangles}..${maxTriangles}, max extent ${maxExtent.toFixed(3)} of ${DOMAIN_HALF}`);
console.log(`components seen: ${[...componentCounts].sort().join(', ')}; max genus ${maxGenus}; samples touching the boundary: ${openSamples}`);
console.log(`average sample + extract: ${(totalMs / SAMPLES).toFixed(2)} ms`);
if (ISOLEVEL === 0.5) check('default isolevel stays clear of the domain boundary', openSamples === 0);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
