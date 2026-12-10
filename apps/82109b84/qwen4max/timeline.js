export const TIME_START = 0;
export const TIME_END = 100;
export const TIME_STEP = 1;
export const DEFAULT_SPEED = 1;
export const SPEED_OPTIONS = [0.5, 1, 2, 4];

export const PLANET_DEFINITIONS = [
  {
    name: 'mercury',
    radius: 0.2,
    orbitRadius: 2,
    orbitRate: 0.43,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: 0.35,
    texture: 'mercurymap.jpg',
  },
  {
    name: 'venus',
    radius: 0.4,
    orbitRadius: 4,
    orbitRate: 0.08,
    spinRate: 0.6,
    spinAxis: 'x',
    phase: -2.4,
    texture: 'venusmap.jpg',
  },
  {
    name: 'earth',
    radius: 0.5,
    orbitRadius: 6,
    orbitRate: 0.06,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: -0.9,
    texture: 'earthmap.jpg',
  },
  {
    name: 'mars',
    radius: 0.35,
    orbitRadius: 8,
    orbitRate: 0.03,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: -2.0,
    texture: 'marsmap1k.jpg',
  },
  {
    name: 'jupiter',
    radius: 1,
    orbitRadius: 12,
    orbitRate: 0.01,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: -1.35,
    texture: 'jupitermap.jpg',
  },
  {
    name: 'saturn',
    radius: 0.7,
    orbitRadius: 16,
    orbitRate: 0.009,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: -1.85,
    texture: 'saturnmap.jpg',
  },
  {
    name: 'uranus',
    radius: 0.7,
    orbitRadius: 18,
    orbitRate: 0.007,
    spinRate: 0.6,
    spinAxis: 'y',
    tiltZ: Math.PI / 2,
    phase: -1.25,
    texture: 'uranusmap.jpg',
  },
  {
    name: 'neptune',
    radius: 0.7,
    orbitRadius: 20,
    orbitRate: 0.005,
    spinRate: 0.6,
    spinAxis: 'y',
    phase: -1.75,
    texture: 'neptunemap.jpg',
  },
];

export function clampTime(value) {
  if (!Number.isFinite(value)) return TIME_START;
  return Math.min(TIME_END, Math.max(TIME_START, value));
}

export function formatTime(value) {
  return clampTime(value).toFixed(2);
}

export function parseTimeEntry(raw) {
  const trimmed = String(raw).trim();
  if (trimmed === '') {
    return { valid: false, reason: 'blank', message: 'Time cannot be blank. Enter a number from 0 to 100.' };
  }
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return { valid: false, reason: 'nonnumeric', message: 'Time must be a number. Enter a number from 0 to 100.' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { valid: false, reason: 'nonnumeric', message: 'Time must be a finite number from 0 to 100.' };
  }
  if (value < TIME_START || value > TIME_END) {
    return { valid: false, reason: 'range', message: 'Time is out of range. Enter a number from 0 to 100.' };
  }
  return { valid: true, value };
}

export function computePlanetTransform(definition, time) {
  const angle = definition.phase + definition.orbitRate * time;
  const spin = definition.spinRate * time;
  const rotation = [0, 0, 0];
  if (definition.spinAxis === 'x') {
    rotation[0] = spin;
  } else {
    rotation[1] = spin;
  }
  if (definition.tiltZ) {
    rotation[2] = definition.tiltZ;
  }
  return {
    position: [
      Math.cos(angle) * definition.orbitRadius,
      0,
      Math.sin(angle) * definition.orbitRadius,
    ],
    rotation,
    rotationOrder: definition.tiltZ ? 'ZYX' : 'XYZ',
  };
}
