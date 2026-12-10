import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const TAU = Math.PI * 2;

const CORNER_OFFSETS = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1]
];

const EDGE_ENDPOINTS = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7]
];

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function createMetaballs(phase) {
  const theta = phase * TAU;
  const balls = [];

  for (let index = 0; index < 3; index++) {
    const orbit = theta + (index * TAU) / 3;
    balls.push({
      x: 1.12 * Math.sin(orbit),
      y: 0.62 * Math.sin(2 * orbit + 0.35),
      z: 0.78 * Math.cos(orbit),
      strength: 1.62 + 0.07 * Math.sin(3 * orbit),
      sigma: 0.78
    });
  }

  balls.push(
    {
      x: 0.68 * Math.cos(2 * theta + 0.8),
      y: 0.88 * Math.sin(theta + 1.1),
      z: 0.42 * Math.sin(3 * theta + 0.4),
      strength: 1.25,
      sigma: 0.7
    },
    {
      x: 0.55 * Math.sin(3 * theta + 2.1),
      y: 0.48 * Math.cos(2 * theta + 0.6),
      z: 0.82 * Math.cos(theta + 1.8),
      strength: 1.2,
      sigma: 0.72
    },
    {
      x: 0.28 * Math.sin(2 * theta + 1.4),
      y: 0.34 * Math.cos(3 * theta),
      z: 0.24 * Math.sin(theta + 0.7),
      strength: 1.0,
      sigma: 0.68
    }
  );

  for (const ball of balls) {
    ball.invTwoSigmaSquared = 1 / (2 * ball.sigma * ball.sigma);
  }

  return balls;
}

export function sampleDensityField(gridSize, halfExtent, phase) {
  const balls = createMetaballs(phase);
  const field = new Float32Array(gridSize * gridSize * gridSize);
  const cellSize = (2 * halfExtent) / (gridSize - 1);
  let index = 0;

  for (let z = 0; z < gridSize; z++) {
    const sampleZ = -halfExtent + z * cellSize;

    for (let y = 0; y < gridSize; y++) {
      const sampleY = -halfExtent + y * cellSize;

      for (let x = 0; x < gridSize; x++) {
        const sampleX = -halfExtent + x * cellSize;
        let density = 0.022;

        for (let ballIndex = 0; ballIndex < balls.length; ballIndex++) {
          const ball = balls[ballIndex];
          const deltaX = sampleX - ball.x;
          const deltaY = sampleY - ball.y;
          const deltaZ = sampleZ - ball.z;
          const distanceSquared = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
          density += ball.strength * Math.exp(-distanceSquared * ball.invTwoSigmaSquared);
        }

        field[index++] = density;
      }
    }
  }

  return field;
}

export function extractSurface({ field, gridSize, halfExtent, isolevel }) {
  const gridSizeSquared = gridSize * gridSize;
  const cellSize = (2 * halfExtent) / (gridSize - 1);
  const positions = [];
  const normals = [];
  const colors = [];
  const normalCache = new Float32Array(field.length * 3);
  const normalReady = new Uint8Array(field.length);
  const cornerValues = new Float32Array(8);
  const cornerIndices = new Int32Array(8);
  const edgePositions = new Float32Array(36);
  const edgeNormals = new Float32Array(36);
  const edgeColors = new Float32Array(36);

  function normalOffsetFor(index) {
    if (!normalReady[index]) {
      const x = index % gridSize;
      const y = Math.floor(index / gridSize) % gridSize;
      const z = Math.floor(index / gridSizeSquared);
      const left = index - (x > 0 ? 1 : 0);
      const right = index + (x < gridSize - 1 ? 1 : 0);
      const below = index - (y > 0 ? gridSize : 0);
      const above = index + (y < gridSize - 1 ? gridSize : 0);
      const back = index - (z > 0 ? gridSizeSquared : 0);
      const front = index + (z < gridSize - 1 ? gridSizeSquared : 0);
      const cacheIndex = index * 3;

      normalCache[cacheIndex] = field[left] - field[right];
      normalCache[cacheIndex + 1] = field[below] - field[above];
      normalCache[cacheIndex + 2] = field[back] - field[front];
      normalReady[index] = 1;
    }

    return index * 3;
  }

  function writeEdgeColor(offset, worldX, worldY, worldZ) {
    const horizontal = clamp01((worldX + halfExtent) / (2 * halfExtent));
    const vertical = clamp01((worldY + halfExtent) / (2 * halfExtent));
    const depth = clamp01((worldZ + halfExtent) / (2 * halfExtent));

    edgeColors[offset] = 0.17 + 0.31 * vertical + 0.13 * horizontal;
    edgeColors[offset + 1] = 0.52 + 0.18 * depth + 0.09 * vertical;
    edgeColors[offset + 2] = 0.9 - 0.12 * vertical + 0.08 * horizontal;
  }

  for (let z = 0; z < gridSize - 1; z++) {
    for (let y = 0; y < gridSize - 1; y++) {
      for (let x = 0; x < gridSize - 1; x++) {
        const baseIndex = x + y * gridSize + z * gridSizeSquared;
        let cubeIndex = 0;

        for (let corner = 0; corner < 8; corner++) {
          const offset = CORNER_OFFSETS[corner];
          const index = baseIndex + offset[0] + offset[1] * gridSize + offset[2] * gridSizeSquared;
          const value = field[index];
          cornerValues[corner] = value;
          cornerIndices[corner] = index;
          if (value < isolevel) cubeIndex |= 1 << corner;
        }

        const edgeMask = edgeTable[cubeIndex];
        if (edgeMask === 0) continue;

        const originX = -halfExtent + x * cellSize;
        const originY = -halfExtent + y * cellSize;
        const originZ = -halfExtent + z * cellSize;

        for (let edge = 0; edge < 12; edge++) {
          if ((edgeMask & (1 << edge)) === 0) continue;

          const endpoints = EDGE_ENDPOINTS[edge];
          const firstCorner = endpoints[0];
          const secondCorner = endpoints[1];
          const firstValue = cornerValues[firstCorner];
          const secondValue = cornerValues[secondCorner];
          const denominator = secondValue - firstValue;
          const ratio = clamp01(
            Math.abs(denominator) < 1e-8 ? 0.5 : (isolevel - firstValue) / denominator
          );
          const firstOffset = CORNER_OFFSETS[firstCorner];
          const secondOffset = CORNER_OFFSETS[secondCorner];
          const offset = edge * 3;

          const worldX = originX + (firstOffset[0] + (secondOffset[0] - firstOffset[0]) * ratio) * cellSize;
          const worldY = originY + (firstOffset[1] + (secondOffset[1] - firstOffset[1]) * ratio) * cellSize;
          const worldZ = originZ + (firstOffset[2] + (secondOffset[2] - firstOffset[2]) * ratio) * cellSize;
          edgePositions[offset] = worldX;
          edgePositions[offset + 1] = worldY;
          edgePositions[offset + 2] = worldZ;

          const firstNormal = normalOffsetFor(cornerIndices[firstCorner]);
          const secondNormal = normalOffsetFor(cornerIndices[secondCorner]);
          let normalX = normalCache[firstNormal] + (normalCache[secondNormal] - normalCache[firstNormal]) * ratio;
          let normalY = normalCache[firstNormal + 1] + (normalCache[secondNormal + 1] - normalCache[firstNormal + 1]) * ratio;
          let normalZ = normalCache[firstNormal + 2] + (normalCache[secondNormal + 2] - normalCache[firstNormal + 2]) * ratio;
          const normalLength = Math.hypot(normalX, normalY, normalZ) || 1;
          normalX /= normalLength;
          normalY /= normalLength;
          normalZ /= normalLength;
          edgeNormals[offset] = normalX;
          edgeNormals[offset + 1] = normalY;
          edgeNormals[offset + 2] = normalZ;

          writeEdgeColor(offset, worldX, worldY, worldZ);
        }

        const triangleOffset = cubeIndex * 16;
        for (let vertex = 0; triTable[triangleOffset + vertex] !== -1; vertex += 3) {
          for (let corner = 0; corner < 3; corner++) {
            const offset = triTable[triangleOffset + vertex + corner] * 3;
            positions.push(edgePositions[offset], edgePositions[offset + 1], edgePositions[offset + 2]);
            normals.push(edgeNormals[offset], edgeNormals[offset + 1], edgeNormals[offset + 2]);
            colors.push(edgeColors[offset], edgeColors[offset + 1], edgeColors[offset + 2]);
          }
        }
      }
    }
  }

  return {
    positions,
    normals,
    colors,
    triangleCount: positions.length / 9
  };
}
