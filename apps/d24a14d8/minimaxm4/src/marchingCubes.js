/**
 * Marching cubes with linear edge interpolation.
 *
 * The extractor samples the density field on a regular grid, finds every cell
 * the isosurface crosses, places one vertex per crossed grid edge (shared by
 * the up to four cells that meet there) by linear interpolation between the two
 * end-node values, and stitches the vertices into triangles with the classic
 * 256-entry lookup tables.
 *
 * Vertex normals are the analytic density gradient, so the surface shades
 * smoothly even though the mesh itself is only piecewise linear.
 */

import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { STRIDE, sampleField } from './field.js';

/** Corner offsets of a cell, in lookup-table order (bit n set = corner n below the isolevel). */
const CORNER_X = [0, 1, 1, 0, 0, 1, 1, 0];
const CORNER_Y = [0, 0, 1, 1, 0, 0, 1, 1];
const CORNER_Z = [0, 0, 0, 0, 1, 1, 1, 1];

/**
 * For each of the 12 cell edges: the grid axis it runs along and its two end
 * corners, listed as (lower node, upper node) along that axis. The lower node
 * is what identifies the edge, because it is the node the edge starts from in
 * the neighbouring cells that share it.
 */
const EDGE_AXIS = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2];
const EDGE_LOW = [0, 1, 3, 0, 4, 5, 7, 4, 0, 1, 2, 3];
const EDGE_HIGH = [1, 2, 2, 3, 5, 6, 6, 7, 4, 5, 6, 7];

/**
 * Interpolation parameters are kept this far away from the end nodes. A node
 * that lies exactly on the isosurface would otherwise collapse every vertex
 * around it into one point and leave zero-area triangles behind.
 */
const EDGE_EPSILON = 1e-3;

function grow(array) {
  const larger = new array.constructor(array.length * 2);
  larger.set(array);
  return larger;
}

export class IsosurfaceExtractor {
  /**
   * @param {number} resolution number of cells per axis
   * @param {number} half half-size of the sampled cube, in world units
   */
  constructor(resolution, half) {
    this.resolution = resolution;
    this.nodes = resolution + 1;
    this.half = half;
    this.cell = (2 * half) / resolution;

    const total = this.nodes * this.nodes * this.nodes;
    this.field = new Float32Array(total);
    // vertex index cached per grid edge, one buffer per axis (edge from node n to its +axis neighbour)
    this.edgeX = new Int32Array(total);
    this.edgeY = new Int32Array(total);
    this.edgeZ = new Int32Array(total);
    this.cellEdges = new Int32Array(12);

    // scratch buffers, reused between extractions and grown on demand
    this.positions = new Float32Array(3 * 8192);
    this.normals = new Float32Array(3 * 8192);
    this.colors = new Float32Array(3 * 8192);
    this.indices = new Uint32Array(3 * 16384);
  }

  /** Samples the bounded density field for the current centre positions. */
  sample(centers) {
    sampleField(this.field, this.nodes, this.half, centers);
    return this;
  }

  /**
   * Extracts the isosurface at `isolevel` from the most recently sampled field.
   * Returns freshly allocated, exact-size arrays ready for a BufferGeometry.
   */
  extract(isolevel, centers, palette) {
    const nodes = this.nodes;
    const cells = this.resolution;
    const layer = nodes * nodes;
    const field = this.field;
    const edgeX = this.edgeX;
    const edgeY = this.edgeY;
    const edgeZ = this.edgeZ;
    const cellEdges = this.cellEdges;
    const cell = this.cell;
    const origin = -this.half;
    const iso = isolevel;

    edgeX.fill(-1);
    edgeY.fill(-1);
    edgeZ.fill(-1);

    let positions = this.positions;
    let normals = this.normals;
    let colors = this.colors;
    let indices = this.indices;
    let vertexCount = 0;
    let indexCount = 0;

    /**
     * Appends a vertex at world position (x, y, z). The outward normal is the
     * negated density gradient; the colour is the kernel-weighted blend of the
     * centre colours, so each lobe is tinted by the centre that drives it.
     */
    const addVertex = (x, y, z) => {
      if ((vertexCount + 1) * 3 > positions.length) {
        positions = this.positions = grow(positions);
        normals = this.normals = grow(normals);
        colors = this.colors = grow(colors);
      }

      let gx = 0;
      let gy = 0;
      let gz = 0;
      let weight = 0;
      let cr = 0;
      let cg = 0;
      let cb = 0;
      let nearest = 0;
      let nearestD2 = Infinity;

      for (let o = 0, c = 0; o < centers.length; o += STRIDE, c += 3) {
        const dx = x - centers[o];
        const dy = y - centers[o + 1];
        const dz = z - centers[o + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < nearestD2) {
          nearestD2 = d2;
          nearest = o;
        }
        const invR2 = 1 / (centers[o + 3] * centers[o + 3]);
        const q = d2 * invR2;
        if (q >= 1) continue;
        const w = 1 - q;
        const w2 = w * w;
        const k = centers[o + 4] * w2 * w;
        const g = -6 * centers[o + 4] * w2 * invR2; // grad k = g * (p - centre)
        gx += g * dx;
        gy += g * dy;
        gz += g * dz;
        weight += k;
        cr += k * palette[c];
        cg += k * palette[c + 1];
        cb += k * palette[c + 2];
      }

      let nx = -gx;
      let ny = -gy;
      let nz = -gz;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz);

      if (weight > 1e-9 && length > 1e-9) {
        nx /= length;
        ny /= length;
        nz /= length;
        cr /= weight;
        cg /= weight;
        cb /= weight;
      } else {
        // interpolation drifted outside every kernel: fall back to the nearest centre
        const dx = x - centers[nearest];
        const dy = y - centers[nearest + 1];
        const dz = z - centers[nearest + 2];
        const d = Math.sqrt(nearestD2) || 1;
        nx = dx / d;
        ny = dy / d;
        nz = dz / d;
        const c = (nearest / STRIDE) * 3;
        cr = palette[c];
        cg = palette[c + 1];
        cb = palette[c + 2];
      }

      const v = vertexCount++;
      const v3 = v * 3;
      positions[v3] = x;
      positions[v3 + 1] = y;
      positions[v3 + 2] = z;
      normals[v3] = nx;
      normals[v3 + 1] = ny;
      normals[v3 + 2] = nz;
      colors[v3] = cr;
      colors[v3 + 1] = cg;
      colors[v3 + 2] = cb;
      return v;
    };

    for (let k = 0; k < cells; k++) {
      for (let j = 0; j < cells; j++) {
        let q = nodes * (j + nodes * k); // node (0, j, k)
        // Classification of the -x face of the first cell in this row. The bits
        // follow the lookup-table corner numbers: corners 0, 3 on z = k and
        // corners 4, 7 on z = k + 1.
        let face =
          (field[q] < iso ? 1 : 0) |
          (field[q + nodes] < iso ? 8 : 0) |
          (field[q + layer] < iso ? 16 : 0) |
          (field[q + nodes + layer] < iso ? 128 : 0);

        for (let i = 0; i < cells; i++, q++) {
          // The +x face of a cell is the -x face of the next one, so only four
          // new corners are classified per cell. On that face corners 1 and 5
          // sit one bit above 0 and 4, while corners 2 and 6 sit one bit below
          // 3 and 7.
          const r = q + 1;
          const next =
            (field[r] < iso ? 1 : 0) |
            (field[r + nodes] < iso ? 8 : 0) |
            (field[r + layer] < iso ? 16 : 0) |
            (field[r + nodes + layer] < iso ? 128 : 0);
          const cubeIndex = face | ((next & 0x11) << 1) | ((next & 0x88) >> 1);
          face = next;

          const crossed = edgeTable[cubeIndex];
          if (crossed === 0) continue; // cell is entirely inside or outside

          // one shared vertex per crossed grid edge, placed by linear interpolation
          for (let e = 0; e < 12; e++) {
            if ((crossed & (1 << e)) === 0) continue;
            const a = EDGE_LOW[e];
            const b = EDGE_HIGH[e];
            const axis = EDGE_AXIS[e];
            const node = q + CORNER_X[a] + nodes * CORNER_Y[a] + layer * CORNER_Z[a];
            const cache = axis === 0 ? edgeX : axis === 1 ? edgeY : edgeZ;
            let v = cache[node];
            if (v < 0) {
              const va = field[node];
              const vb = field[q + CORNER_X[b] + nodes * CORNER_Y[b] + layer * CORNER_Z[b]];
              const t = Math.min(1 - EDGE_EPSILON, Math.max(EDGE_EPSILON, (iso - va) / (vb - va)));
              const x = CORNER_X[a] + (axis === 0 ? t : 0);
              const y = CORNER_Y[a] + (axis === 1 ? t : 0);
              const z = CORNER_Z[a] + (axis === 2 ? t : 0);
              v = addVertex(origin + (i + x) * cell, origin + (j + y) * cell, origin + (k + z) * cell);
              cache[node] = v;
            }
            cellEdges[e] = v;
          }

          const row = cubeIndex << 4;
          for (let t = 0; triTable[row + t] !== -1; t += 3) {
            if (indexCount + 3 > indices.length) indices = this.indices = grow(indices);
            indices[indexCount++] = cellEdges[triTable[row + t]];
            indices[indexCount++] = cellEdges[triTable[row + t + 1]];
            indices[indexCount++] = cellEdges[triTable[row + t + 2]];
          }
        }
      }
    }

    return {
      positions: positions.slice(0, vertexCount * 3),
      normals: normals.slice(0, vertexCount * 3),
      colors: colors.slice(0, vertexCount * 3),
      indices: indices.slice(0, indexCount),
      vertexCount,
      triangleCount: indexCount / 3,
    };
  }
}
