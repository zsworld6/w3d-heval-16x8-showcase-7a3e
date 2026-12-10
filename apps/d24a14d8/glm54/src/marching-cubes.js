import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from 'three';
import { edgeTable, triTable } from './marching-cubes-tables.js';

/**
 * Marching cubes over a bounded, regularly sampled scalar field.
 *
 * The grid holds `resolution` samples per axis covering the closed cube
 * [-0.5, 0.5]^3, so (resolution - 1)^3 cells are polygonised. Vertices are
 * placed by linear interpolation along cube edges, and shaded with the
 * central-difference gradient of the field (which points outward for a
 * density that increases toward the ball centres).
 *
 * Each call to `extract()` returns a brand-new BufferGeometry sized exactly
 * to the triangle count; the caller owns it and must dispose the superseded
 * geometry. Field sampling buffers are reused between calls.
 */

// Edge endpoints as grid-index offsets: [ax, ay, az, bx, by, bz].
const EDGE_ENDS = [
  [0, 0, 0, 1, 0, 0], // 0  +x
  [1, 0, 0, 1, 1, 0], // 1  +y
  [1, 1, 0, 0, 1, 0], // 2  -x
  [0, 1, 0, 0, 0, 0], // 3  -y
  [0, 0, 1, 1, 0, 1], // 4  +x
  [1, 0, 1, 1, 1, 1], // 5  +y
  [1, 1, 1, 0, 1, 1], // 6  -x
  [0, 1, 1, 0, 0, 1], // 7  -y
  [0, 0, 0, 0, 0, 1], // 8  +z
  [1, 0, 0, 1, 0, 1], // 9  +z
  [1, 1, 0, 1, 1, 1], // 10 +z
  [0, 1, 0, 0, 1, 1], // 11 +z
];

export class IsosurfaceExtractor {
  /**
   * @param {number} resolution samples per axis (>= 3)
   * @param {number} maxTriangles capacity of the scratch buffers
   */
  constructor(resolution = 48, maxTriangles = 120000) {
    if (!Number.isInteger(resolution) || resolution < 3) {
      throw new Error('Resolution must be an integer >= 3');
    }
    this.resolution = resolution;
    this.size = resolution;
    this.size2 = resolution * resolution;
    this.size3 = this.size2 * resolution;
    this.stride = resolution;
    this.stride2 = this.size2;
    this.field = new Float32Array(this.size3);
    this.maxTriangles = maxTriangles;

    this.scratchPositions = new Float32Array(maxTriangles * 9);
    this.scratchNormals = new Float32Array(maxTriangles * 9);
    this.triangleCount = 0;
    this.vertexCount = 0;
    this.overflow = false;

    // Per-cell scratch.
    this.edgeVertices = new Float32Array(12 * 3);
    this.edgeNormals = new Float32Array(12 * 3);
    this.cornerValues = new Float32Array(8);
    this.gradient = [0, 0, 0];
  }

  /** Central-difference gradient at a world-space point, in [-0.5, 0.5]^3. */
  gradientAt(x, y, z, out) {
    const n = this.resolution;
    const field = this.field;
    const s = this.stride;
    const s2 = this.stride2;

    const gx = (x + 0.5) * (n - 1);
    const gy = (y + 0.5) * (n - 1);
    const gz = (z + 0.5) * (n - 1);

    const ix = Math.round(gx);
    const iy = Math.round(gy);
    const iz = Math.round(gz);

    const at = (cx, cy, cz) => {
      const px = cx < 0 ? 0 : cx > n - 1 ? n - 1 : cx;
      const py = cy < 0 ? 0 : cy > n - 1 ? n - 1 : cy;
      const pz = cz < 0 ? 0 : cz > n - 1 ? n - 1 : cz;
      return field[px + py * s + pz * s2];
    };

    const worldPerSample = 1 / (n - 1);
    const nx = (at(ix + 1, iy, iz) - at(ix - 1, iy, iz)) / (2 * worldPerSample);
    const ny = (at(ix, iy + 1, iz) - at(ix, iy - 1, iz)) / (2 * worldPerSample);
    const nz = (at(ix, iy, iz + 1) - at(ix, iy, iz - 1)) / (2 * worldPerSample);

    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-12) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      return;
    }
    // Density increases toward the centres, so the outward normal is -gradient.
    out[0] = -nx / length;
    out[1] = -ny / length;
    out[2] = -nz / length;
  }

  /**
   * Polygonise the field at `isolevel`.
   * @returns {BufferGeometry} new geometry with non-indexed triangles
   */
  extract(isolevel) {
    const n = this.resolution;
    const field = this.field;
    const s = this.stride;
    const s2 = this.stride2;
    const positions = this.scratchPositions;
    const normals = this.scratchNormals;
    const edgeVertices = this.edgeVertices;
    const edgeNormals = this.edgeNormals;
    const cornerValues = this.cornerValues;
    const grad = this.gradient;
    const scale = 1 / (n - 1);
    const offset = -0.5;
    const maxTriangles = this.maxTriangles;

    let write = 0;
    let triangles = 0;
    let overflow = false;

    for (let z = 0; z < n - 1 && !overflow; z++) {
      const zBase = z * s2;
      for (let y = 0; y < n - 1 && !overflow; y++) {
        const yBase = zBase + y * s;
        for (let x = 0; x < n - 1; x++) {
          const i0 = yBase + x;
          const i1 = i0 + 1;
          const i2 = i0 + s + 1;
          const i3 = i0 + s;
          const i4 = i0 + s2;
          const i5 = i4 + 1;
          const i6 = i4 + s + 1;
          const i7 = i4 + s;

          cornerValues[0] = field[i0];
          cornerValues[1] = field[i1];
          cornerValues[2] = field[i2];
          cornerValues[3] = field[i3];
          cornerValues[4] = field[i4];
          cornerValues[5] = field[i5];
          cornerValues[6] = field[i6];
          cornerValues[7] = field[i7];

          let cubeIndex = 0;
          if (cornerValues[0] < isolevel) cubeIndex |= 1;
          if (cornerValues[1] < isolevel) cubeIndex |= 2;
          if (cornerValues[2] < isolevel) cubeIndex |= 4;
          if (cornerValues[3] < isolevel) cubeIndex |= 8;
          if (cornerValues[4] < isolevel) cubeIndex |= 16;
          if (cornerValues[5] < isolevel) cubeIndex |= 32;
          if (cornerValues[6] < isolevel) cubeIndex |= 64;
          if (cornerValues[7] < isolevel) cubeIndex |= 128;

          const bits = edgeTable[cubeIndex];
          if (bits === 0) continue;

          for (let e = 0; e < 12; e++) {
            if ((bits & (1 << e)) === 0) continue;
            const ends = EDGE_ENDS[e];
            const va = field[i0 + ends[0] + ends[1] * s + ends[2] * s2];
            const vb = field[i0 + ends[3] + ends[4] * s + ends[5] * s2];

            let t = (isolevel - va) / (vb - va);
            if (!Number.isFinite(t)) t = 0.5;
            t = t < 0 ? 0 : t > 1 ? 1 : t;

            const vx = x + ends[0] + (ends[3] - ends[0]) * t;
            const vy = y + ends[1] + (ends[4] - ends[1]) * t;
            const vz = z + ends[2] + (ends[5] - ends[2]) * t;

            const o = e * 3;
            edgeVertices[o] = vx * scale + offset;
            edgeVertices[o + 1] = vy * scale + offset;
            edgeVertices[o + 2] = vz * scale + offset;

            this.gradientAt(edgeVertices[o], edgeVertices[o + 1], edgeVertices[o + 2], grad);
            edgeNormals[o] = grad[0];
            edgeNormals[o + 1] = grad[1];
            edgeNormals[o + 2] = grad[2];
          }

          const tableOffset = cubeIndex * 16;
          for (let t = 0; triTable[tableOffset + t] !== -1; t += 3) {
            if (triangles >= maxTriangles) {
              overflow = true;
              break;
            }
            for (let c = 0; c < 3; c++) {
              const edge = triTable[tableOffset + t + c];
              const src = edge * 3;
              positions[write] = edgeVertices[src];
              positions[write + 1] = edgeVertices[src + 1];
              positions[write + 2] = edgeVertices[src + 2];
              normals[write] = edgeNormals[src];
              normals[write + 1] = edgeNormals[src + 1];
              normals[write + 2] = edgeNormals[src + 2];
              write += 3;
            }
            triangles++;
          }
        }
      }
    }

    this.triangleCount = triangles;
    this.vertexCount = triangles * 3;
    this.overflow = overflow;

    const geometry = new BufferGeometry();
    const positionArray = positions.slice(0, triangles * 9);
    const normalArray = normals.slice(0, triangles * 9);
    geometry.setAttribute('position', new BufferAttribute(positionArray, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('normal', new BufferAttribute(normalArray, 3).setUsage(DynamicDrawUsage));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
