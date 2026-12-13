import { BufferGeometry, Float32BufferAttribute } from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

export const RESOLUTION = 48;
export const PERIOD = 12;

const bound = 3.1;
const stride = RESOLUTION * RESOLUTION;
const coordinates = Float32Array.from({ length: RESOLUTION }, (_, index) =>
  -bound + 2 * bound * index / (RESOLUTION - 1));
const samples = new Float32Array(stride * RESOLUTION);
const corners = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];
const offsets = corners.map(([dx, dy, dz]) => dx + dy * RESOLUTION + dz * stride);
const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const edgePositions = new Float32Array(36);
const edgeNormals = new Float32Array(36);

const orbits = [
  { phase: 2.52, radius: 1.42, height: 0.27, size: 0.92, strength: 2.48, direction: 1 },
  { phase: 2.20, radius: 0.56, height: -0.62, size: 0.74, strength: 2.02, direction: -1 },
  { phase: -0.19, radius: 0.74, height: -0.58, size: 0.88, strength: 2.45, direction: 1 },
  { phase: -0.88, radius: 0.46, height: 0.79, size: 0.83, strength: 2.48, direction: -1 },
  { phase: -0.73, radius: 1.48, height: 0.21, size: 0.72, strength: 2.22, direction: 1 },
].map(orbit => ({
  ...orbit,
  inverseSize: 1 / (orbit.size * orbit.size),
  weights: Array.from({ length: 3 }, () => new Float32Array(RESOLUTION)),
}));

function sampleField(time) {
  const phase = 2 * Math.PI * time / PERIOD;
  samples.fill(0);

  for (const [index, orbit] of orbits.entries()) {
    const angle = orbit.phase + phase * orbit.direction;
    const radius = orbit.radius + 0.14 * Math.sin(phase + index * 1.25) * Math.sin(phase);
    orbit.center = [radius * Math.cos(angle), orbit.height + 0.29 * Math.sin(phase * 2 + index * 0.71) * Math.sin(phase), radius * Math.sin(angle)];
    for (let axis = 0; axis < 3; axis++) {
      for (let index = 0; index < RESOLUTION; index++) {
        const delta = coordinates[index] - orbit.center[axis];
        orbit.weights[axis][index] = Math.exp(-delta * delta * orbit.inverseSize);
      }
    }

    const [xWeights, yWeights, zWeights] = orbit.weights;
    let point = 0;
    for (const zWeight of zWeights) {
      for (const yWeight of yWeights) {
        const factor = orbit.strength * yWeight * zWeight;
        for (let column = 0; column < RESOLUTION; column++, point++) {
          samples[point] += factor * xWeights[column];
        }
      }
    }
  }
}

function writeEdge(edge, column, row, layer, base, level) {
  const [start, end] = edges[edge];
  const startDensity = samples[base + offsets[start]];
  const endDensity = samples[base + offsets[end]];
  const fraction = (level - startDensity) / (endDensity - startDensity);
  const [startX, startY, startZ] = corners[start];
  const [endX, endY, endZ] = corners[end];
  const x0 = coordinates[column + startX];
  const y0 = coordinates[row + startY];
  const z0 = coordinates[layer + startZ];
  const px = x0 + fraction * (coordinates[column + endX] - x0);
  const py = y0 + fraction * (coordinates[row + endY] - y0);
  const pz = z0 + fraction * (coordinates[layer + endZ] - z0);

  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (const { center, inverseSize, strength } of orbits) {
    const dx = px - center[0];
    const dy = py - center[1];
    const dz = pz - center[2];
    const weight = strength * inverseSize * Math.exp(-(dx * dx + dy * dy + dz * dz) * inverseSize);
    nx += weight * dx;
    ny += weight * dy;
    nz += weight * dz;
  }
  const normalLength = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  const slot = edge * 3;
  edgePositions[slot] = px;
  edgePositions[slot + 1] = py;
  edgePositions[slot + 2] = pz;
  edgeNormals[slot] = nx / normalLength;
  edgeNormals[slot + 1] = ny / normalLength;
  edgeNormals[slot + 2] = nz / normalLength;
}

export function buildSurface(time, level) {
  sampleField(time);
  const positions = [];
  const normals = [];
  const limit = RESOLUTION - 1;

  for (let layer = 0; layer < limit; layer++) {
    for (let row = 0; row < limit; row++) {
      let base = row * RESOLUTION + layer * stride;
      for (let column = 0; column < limit; column++, base++) {
        let mask = 0;
        for (let corner = 0; corner < 8; corner++) {
          if (samples[base + offsets[corner]] < level) mask |= 1 << corner;
        }
        const crossings = edgeTable[mask];
        if (!crossings) continue;

        for (let edge = 0; edge < 12; edge++) {
          if (crossings & (1 << edge)) writeEdge(edge, column, row, layer, base, level);
        }

        const start = mask * 16;
        for (let index = start; triTable[index] !== -1; index++) {
          const slot = triTable[index] * 3;
          positions.push(edgePositions[slot], edgePositions[slot + 1], edgePositions[slot + 2]);
          normals.push(edgeNormals[slot], edgeNormals[slot + 1], edgeNormals[slot + 2]);
        }
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  return geometry;
}
