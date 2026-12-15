export const TIMELINE_MIN = 0;
export const TIMELINE_MAX = 120;
export const STEP_SIZE = 0.5;
export const DEFAULT_SPEED = 1;
export const SPEED_OPTIONS = [0.5, 1, 2, 4];

const DEG_TO_RAD = Math.PI / 180;
const FULL_TURN = Math.PI * 2;
const TIME_PRECISION = 100;
const NUMERIC_TIME_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

export const PLANETS = [
  {
    key: 'mercury',
    label: 'Mercury',
    radius: 0.2,
    orbitRadius: 2,
    orbitPeriod: 8,
    orbitPhaseDegrees: 190,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/mercurymap.jpg',
    fallbackColor: 0x99938a,
  },
  {
    key: 'venus',
    label: 'Venus',
    radius: 0.4,
    orbitRadius: 4,
    orbitPeriod: 16,
    orbitPhaseDegrees: 300,
    spinRate: 0.6,
    spinAxis: 'x',
    texture: './source/img/planets/venusmap.jpg',
    fallbackColor: 0xd2b276,
  },
  {
    key: 'earth',
    label: 'Earth',
    radius: 0.5,
    orbitRadius: 6,
    orbitPeriod: 24,
    orbitPhaseDegrees: 220,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/earthmap.jpg',
    fallbackColor: 0x4d7fae,
  },
  {
    key: 'mars',
    label: 'Mars',
    radius: 0.35,
    orbitRadius: 8,
    orbitPeriod: 36,
    orbitPhaseDegrees: 310,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/marsmap1k.jpg',
    fallbackColor: 0xb25539,
  },
  {
    key: 'jupiter',
    label: 'Jupiter',
    radius: 1,
    orbitRadius: 12,
    orbitPeriod: 56,
    orbitPhaseDegrees: 215,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/jupitermap.jpg',
    fallbackColor: 0xc5a170,
  },
  {
    key: 'saturn',
    label: 'Saturn',
    radius: 0.7,
    orbitRadius: 16,
    orbitPeriod: 72,
    orbitPhaseDegrees: 325,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/saturnmap.jpg',
    fallbackColor: 0xcbb987,
    ring: {
      innerRadius: 0.9,
      outerRadius: 1.3,
      segments: 30,
      texture: './source/img/planets/saturnringcolor.jpg',
      fallbackColor: 0xd9caa5,
    },
  },
  {
    key: 'uranus',
    label: 'Uranus',
    radius: 0.7,
    orbitRadius: 18,
    orbitPeriod: 88,
    orbitPhaseDegrees: 260,
    spinRate: 0.6,
    spinAxis: 'y',
    rotationOrder: 'ZYX',
    baseTiltZ: Math.PI / 2,
    texture: './source/img/planets/uranusmap.jpg',
    fallbackColor: 0xa1c8ce,
    ring: {
      innerRadius: 1,
      outerRadius: 1.1,
      segments: 31,
      texture: './source/img/planets/uranusringcolour.jpg',
      fallbackColor: 0xa6cdd5,
    },
  },
  {
    key: 'neptune',
    label: 'Neptune',
    radius: 0.7,
    orbitRadius: 20,
    orbitPeriod: 104,
    orbitPhaseDegrees: 280,
    spinRate: 0.6,
    spinAxis: 'y',
    texture: './source/img/planets/neptunemap.jpg',
    fallbackColor: 0x426cb0,
  },
];

export function clampTime(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return TIMELINE_MIN;
  }
  return Math.min(TIMELINE_MAX, Math.max(TIMELINE_MIN, numericValue));
}

export function normalizeTime(value) {
  const clamped = clampTime(value);
  const rounded = Math.round(clamped * TIME_PRECISION) / TIME_PRECISION;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatTime(value) {
  return normalizeTime(value).toFixed(2);
}

export function computePlanetState(planet, time) {
  const safeTime = Number.isFinite(time) ? time : TIMELINE_MIN;
  const orbitAngle = planet.orbitPhaseDegrees * DEG_TO_RAD + (safeTime * FULL_TURN) / planet.orbitPeriod;
  return {
    orbitAngle,
    x: Math.cos(orbitAngle) * planet.orbitRadius,
    y: 0,
    z: Math.sin(orbitAngle) * planet.orbitRadius,
    spin: safeTime * planet.spinRate,
  };
}

export function computePlanetTransforms(time) {
  const transforms = {};
  for (const planet of PLANETS) {
    transforms[planet.key] = computePlanetState(planet, time);
  }
  return transforms;
}

export function validateTimeEntry(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (trimmed === '') {
    return {
      valid: false,
      reason: 'blank',
      message: `Invalid time. Enter a value from ${TIMELINE_MIN} to ${TIMELINE_MAX} s.`,
    };
  }
  if (!NUMERIC_TIME_PATTERN.test(trimmed)) {
    return {
      valid: false,
      reason: 'nonnumeric',
      message: `Invalid time. Enter a number from ${TIMELINE_MIN} to ${TIMELINE_MAX} s.`,
    };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < TIMELINE_MIN || value > TIMELINE_MAX) {
    return {
      valid: false,
      reason: 'range',
      message: `Invalid time. Enter a value between ${TIMELINE_MIN} and ${TIMELINE_MAX} s.`,
    };
  }
  return { valid: true, value: Object.is(value, -0) ? 0 : value };
}
