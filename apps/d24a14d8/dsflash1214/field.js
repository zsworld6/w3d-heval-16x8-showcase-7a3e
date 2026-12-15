export const SIM_DURATION = 16;
export const ISO_MIN = 0.45;
export const ISO_MAX = 2.20;
export const DEFAULT_ISO = 1.0;
export const FIELD_HALF_EXTENT = 1.25;
export const FIELD_SOFTENING = 0.018;

export const ORBIT_SOURCES = [
  {
    id: 'S-01',
    radius: 0.34,
    orbit: [0.48, 0.28, 0.42],
    harmonics: [1, 2, 1],
    phase: [0.2, 0.9, 1.4],
    color: '#7ef7e8',
  },
  {
    id: 'S-02',
    radius: 0.30,
    orbit: [0.40, 0.38, 0.44],
    harmonics: [2, 1, 2],
    phase: [2.2, 0.2, 0.8],
    color: '#72d8ff',
  },
  {
    id: 'S-03',
    radius: 0.26,
    orbit: [0.52, 0.24, 0.34],
    harmonics: [1, 3, 2],
    phase: [4.1, 1.7, 2.9],
    color: '#a9d2ff',
  },
  {
    id: 'S-04',
    radius: 0.22,
    orbit: [0.34, 0.40, 0.46],
    harmonics: [2, 2, 3],
    phase: [5.0, 3.1, 1.2],
    color: '#ffb678',
  },
];

const BASE_ANGULAR_SPEED = (Math.PI * 2) / SIM_DURATION;

export function getOrbitalCenters(time) {
  return ORBIT_SOURCES.map((source) => {
    const [harmX, harmY, harmZ] = source.harmonics;
    const [phaseX, phaseY, phaseZ] = source.phase;
    const theta = BASE_ANGULAR_SPEED * time;

    return {
      x: source.orbit[0] * Math.sin(theta * harmX + phaseX),
      y: source.orbit[1] * Math.sin(theta * harmY + phaseY),
      z: source.orbit[2] * Math.sin(theta * harmZ + phaseZ),
      radius: source.radius,
      r2: source.radius * source.radius,
      color: source.color,
      id: source.id,
    };
  });
}

export function sampleScalarField(resolution, halfExtent, centers) {
  const values = new Float32Array(resolution * resolution * resolution);
  const normals = new Float32Array(values.length * 3);
  const step = (halfExtent * 2) / (resolution - 1);
  const sourceCount = centers.length;
  const centerX = new Float64Array(sourceCount);
  const centerY = new Float64Array(sourceCount);
  const centerZ = new Float64Array(sourceCount);
  const radiusSq = new Float64Array(sourceCount);

  for (let sourceIndex = 0; sourceIndex < sourceCount; sourceIndex += 1) {
    const center = centers[sourceIndex];
    centerX[sourceIndex] = center.x;
    centerY[sourceIndex] = center.y;
    centerZ[sourceIndex] = center.z;
    radiusSq[sourceIndex] = center.radius * center.radius;
  }

  let sampleIndex = 0;
  for (let zIndex = 0; zIndex < resolution; zIndex += 1) {
    const z = -halfExtent + zIndex * step;

    for (let yIndex = 0; yIndex < resolution; yIndex += 1) {
      const y = -halfExtent + yIndex * step;

      for (let xIndex = 0; xIndex < resolution; xIndex += 1) {
        const x = -halfExtent + xIndex * step;
        let density = 0;
        let normalX = 0;
        let normalY = 0;
        let normalZ = 0;

        for (let sourceIndex = 0; sourceIndex < sourceCount; sourceIndex += 1) {
          const dx = x - centerX[sourceIndex];
          const dy = y - centerY[sourceIndex];
          const dz = z - centerZ[sourceIndex];
          const inverseDistance = 1 / (dx * dx + dy * dy + dz * dz + FIELD_SOFTENING);
          const contribution = radiusSq[sourceIndex] * inverseDistance;
          const gradientFactor = 2 * contribution * inverseDistance;

          density += contribution;
          normalX += dx * gradientFactor;
          normalY += dy * gradientFactor;
          normalZ += dz * gradientFactor;
        }

        values[sampleIndex] = density;

        const normalLength = Math.sqrt(
          normalX * normalX + normalY * normalY + normalZ * normalZ,
        );
        const normalOffset = sampleIndex * 3;
        if (normalLength > 1e-12) {
          normals[normalOffset] = normalX / normalLength;
          normals[normalOffset + 1] = normalY / normalLength;
          normals[normalOffset + 2] = normalZ / normalLength;
        } else {
          normals[normalOffset] = 0;
          normals[normalOffset + 1] = 1;
          normals[normalOffset + 2] = 0;
        }

        sampleIndex += 1;
      }
    }
  }

  return { values, normals, resolution, halfExtent, step };
}

export function getOrbitPathPoints(source, halfExtent, samples = 144) {
  const points = new Float32Array(samples * 3);
  const [ax, ay, az] = source.orbit;
  const [harmX, harmY, harmZ] = source.harmonics;
  const [phaseX, phaseY, phaseZ] = source.phase;
  const clamp = (coordinate) => Math.max(-halfExtent, Math.min(halfExtent, coordinate));

  for (let index = 0; index < samples; index += 1) {
    const time = (index / samples) * SIM_DURATION;
    const theta = BASE_ANGULAR_SPEED * time;
    const offset = index * 3;
    points[offset] = clamp(ax * Math.sin(theta * harmX + phaseX));
    points[offset + 1] = clamp(ay * Math.sin(theta * harmY + phaseY));
    points[offset + 2] = clamp(az * Math.sin(theta * harmZ + phaseZ));
  }

  return points;
}
