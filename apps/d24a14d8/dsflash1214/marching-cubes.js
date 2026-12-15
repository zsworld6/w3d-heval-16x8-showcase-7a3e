import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import { FIELD_HALF_EXTENT, sampleScalarField } from './field.js';

const CORNER_OFFSETS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

const EDGE_CORNERS = [
  [0, 1],
  [1, 3],
  [2, 3],
  [0, 2],
  [4, 5],
  [5, 7],
  [6, 7],
  [4, 6],
  [0, 4],
  [1, 5],
  [3, 7],
  [2, 6],
];

const CORNER_BITS = [1, 2, 8, 4, 16, 32, 128, 64];

class FloatBuffer {
  constructor(initialLength = 24000) {
    this.data = new Float32Array(initialLength);
    this.length = 0;
  }

  ensureCapacity(additional) {
    if (this.length + additional <= this.data.length) return;

    let nextLength = this.data.length * 2;
    while (nextLength < this.length + additional) {
      nextLength *= 2;
    }

    const nextData = new Float32Array(nextLength);
    nextData.set(this.data);
    this.data = nextData;
  }

  push3(first, second, third) {
    this.ensureCapacity(3);
    this.data[this.length] = first;
    this.data[this.length + 1] = second;
    this.data[this.length + 2] = third;
    this.length += 3;
  }

  toFloat32Array() {
    return this.data.slice(0, this.length);
  }
}

export function buildIsosurfaceGeometry({
  resolution,
  isoLevel,
  centers,
  halfExtent = FIELD_HALF_EXTENT,
}) {
  const { values, normals, step } = sampleScalarField(
    resolution,
    halfExtent,
    centers,
  );
  const positions = new FloatBuffer();
  const surfaceNormals = new FloatBuffer();
  const rowStride = resolution;
  const sliceStride = resolution * resolution;
  const cellCount = resolution - 1;
  const edgePositions = new Float64Array(12 * 3);
  const edgeNormals = new Float64Array(12 * 3);
  let triangleCount = 0;

  for (let zIndex = 0; zIndex < cellCount; zIndex += 1) {
    const z0 = -halfExtent + zIndex * step;

    for (let yIndex = 0; yIndex < cellCount; yIndex += 1) {
      const y0 = -halfExtent + yIndex * step;

      for (let xIndex = 0; xIndex < cellCount; xIndex += 1) {
        const x0 = -halfExtent + xIndex * step;
        const cornerBase = xIndex + yIndex * rowStride + zIndex * sliceStride;
        const cornerIndices = [
          cornerBase,
          cornerBase + 1,
          cornerBase + rowStride,
          cornerBase + rowStride + 1,
          cornerBase + sliceStride,
          cornerBase + sliceStride + 1,
          cornerBase + rowStride + sliceStride,
          cornerBase + rowStride + sliceStride + 1,
        ];
        const cornerValues = [
          values[cornerIndices[0]],
          values[cornerIndices[1]],
          values[cornerIndices[2]],
          values[cornerIndices[3]],
          values[cornerIndices[4]],
          values[cornerIndices[5]],
          values[cornerIndices[6]],
          values[cornerIndices[7]],
        ];

        let cubeIndex = 0;
        for (let corner = 0; corner < 8; corner += 1) {
          if (cornerValues[corner] < isoLevel) {
            cubeIndex |= CORNER_BITS[corner];
          }
        }

        const edgeBits = edgeTable[cubeIndex];
        if (edgeBits === 0) continue;

        for (let edge = 0; edge < 12; edge += 1) {
          if (!(edgeBits & (1 << edge))) continue;

          const [cornerA, cornerB] = EDGE_CORNERS[edge];
          const valueA = cornerValues[cornerA];
          const valueB = cornerValues[cornerB];
          const difference = valueB - valueA;
          let mu = Math.abs(difference) > 1e-12
            ? (isoLevel - valueA) / difference
            : 0.5;
          mu = Math.max(0, Math.min(1, mu));

          const offsetA = CORNER_OFFSETS[cornerA];
          const offsetB = CORNER_OFFSETS[cornerB];
          const edgeOffset = edge * 3;
          edgePositions[edgeOffset] = x0 + (offsetA[0] + (offsetB[0] - offsetA[0]) * mu) * step;
          edgePositions[edgeOffset + 1] = y0 + (offsetA[1] + (offsetB[1] - offsetA[1]) * mu) * step;
          edgePositions[edgeOffset + 2] = z0 + (offsetA[2] + (offsetB[2] - offsetA[2]) * mu) * step;

          const normalIndexA = cornerIndices[cornerA] * 3;
          const normalIndexB = cornerIndices[cornerB] * 3;
          let normalX = normals[normalIndexA] + (normals[normalIndexB] - normals[normalIndexA]) * mu;
          let normalY = normals[normalIndexA + 1] + (normals[normalIndexB + 1] - normals[normalIndexA + 1]) * mu;
          let normalZ = normals[normalIndexA + 2] + (normals[normalIndexB + 2] - normals[normalIndexA + 2]) * mu;
          const normalLength = Math.sqrt(normalX * normalX + normalY * normalY + normalZ * normalZ);
          if (normalLength > 1e-8) {
            normalX /= normalLength;
            normalY /= normalLength;
            normalZ /= normalLength;
          } else {
            normalX = normals[normalIndexA];
            normalY = normals[normalIndexA + 1];
            normalZ = normals[normalIndexA + 2];
          }
          edgeNormals[edgeOffset] = normalX;
          edgeNormals[edgeOffset + 1] = normalY;
          edgeNormals[edgeOffset + 2] = normalZ;
        }

        const tableOffset = cubeIndex * 16;
        for (let entry = 0; triTable[tableOffset + entry] !== -1; entry += 3) {
          let firstEdge = triTable[tableOffset + entry] * 3;
          let secondEdge = triTable[tableOffset + entry + 1] * 3;
          let thirdEdge = triTable[tableOffset + entry + 2] * 3;

          const edgeX1 = edgePositions[secondEdge] - edgePositions[firstEdge];
          const edgeY1 = edgePositions[secondEdge + 1] - edgePositions[firstEdge + 1];
          const edgeZ1 = edgePositions[secondEdge + 2] - edgePositions[firstEdge + 2];
          const edgeX2 = edgePositions[thirdEdge] - edgePositions[firstEdge];
          const edgeY2 = edgePositions[thirdEdge + 1] - edgePositions[firstEdge + 1];
          const edgeZ2 = edgePositions[thirdEdge + 2] - edgePositions[firstEdge + 2];
          const faceX = edgeY1 * edgeZ2 - edgeZ1 * edgeY2;
          const faceY = edgeZ1 * edgeX2 - edgeX1 * edgeZ2;
          const faceZ = edgeX1 * edgeY2 - edgeY1 * edgeX2;
          const averageNormalX = edgeNormals[firstEdge] + edgeNormals[secondEdge] + edgeNormals[thirdEdge];
          const averageNormalY = edgeNormals[firstEdge + 1] + edgeNormals[secondEdge + 1] + edgeNormals[thirdEdge + 1];
          const averageNormalZ = edgeNormals[firstEdge + 2] + edgeNormals[secondEdge + 2] + edgeNormals[thirdEdge + 2];

          if (faceX * averageNormalX + faceY * averageNormalY + faceZ * averageNormalZ < 0) {
            const swapEdge = secondEdge;
            secondEdge = thirdEdge;
            thirdEdge = swapEdge;
          }

          positions.push3(
            edgePositions[firstEdge],
            edgePositions[firstEdge + 1],
            edgePositions[firstEdge + 2],
          );
          positions.push3(
            edgePositions[secondEdge],
            edgePositions[secondEdge + 1],
            edgePositions[secondEdge + 2],
          );
          positions.push3(
            edgePositions[thirdEdge],
            edgePositions[thirdEdge + 1],
            edgePositions[thirdEdge + 2],
          );

          surfaceNormals.push3(
            edgeNormals[firstEdge],
            edgeNormals[firstEdge + 1],
            edgeNormals[firstEdge + 2],
          );
          surfaceNormals.push3(
            edgeNormals[secondEdge],
            edgeNormals[secondEdge + 1],
            edgeNormals[secondEdge + 2],
          );
          surfaceNormals.push3(
            edgeNormals[thirdEdge],
            edgeNormals[thirdEdge + 1],
            edgeNormals[thirdEdge + 2],
          );

          triangleCount += 1;
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions.toFloat32Array(), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(surfaceNormals.toFloat32Array(), 3));

  if (triangleCount > 0) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  } else {
    geometry.boundingBox = new THREE.Box3(
      new THREE.Vector3(-0.1, -0.1, -0.1),
      new THREE.Vector3(0.1, 0.1, 0.1),
    );
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.1);
  }

  return {
    geometry,
    triangleCount,
    vertexCount: triangleCount * 3,
  };
}
