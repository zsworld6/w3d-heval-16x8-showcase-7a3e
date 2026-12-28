export const SNAPSHOT_VERSION = 1;
export const ARENA_SIZE = 12;
export const ARENA_HALF = ARENA_SIZE / 2;
export const POSITION_LIMIT = 5;
export const MAX_QUEUE_LENGTH = 50;
export const STORAGE_KEY = 'robot-queue-studio:snapshot';

export const LIMITS = Object.freeze({
  move: Object.freeze({ field: 'distance', min: 0.5, max: 50, unit: 'm', label: 'Distance', defaultValue: 2, step: 0.5 }),
  turn: Object.freeze({ field: 'degrees', min: -360, max: 360, unit: '°', label: 'Degrees', defaultValue: 90, step: 15 }),
  jump: Object.freeze({ field: 'distance', min: 0.5, max: 50, unit: 'm', label: 'Distance', defaultValue: 1.5, step: 0.5 }),
});

export const DEFAULT_SNAPSHOT = Object.freeze({
  version: 1,
  queue: Object.freeze([
    Object.freeze({ type: 'move', distance: 2 }),
    Object.freeze({ type: 'turn', degrees: 90 }),
    Object.freeze({ type: 'jump', distance: 1 }),
    Object.freeze({ type: 'move', distance: 3 }),
  ]),
  robot: Object.freeze({ x: 0, z: 0, heading: 0 }),
});

export class SnapshotValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SnapshotValidationError';
  }
}

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function cleanNumber(value, decimals = 6) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Math.abs(rounded) < 1 / factor ? 0 : rounded;
}

export function normalizeHeading(degrees) {
  const wrapped = ((degrees % 360) + 360) % 360;
  return cleanNumber(wrapped > 180 ? wrapped - 360 : wrapped);
}

export function cleanPose(pose) {
  return {
    x: cleanNumber(pose.x),
    z: cleanNumber(pose.z),
    heading: normalizeHeading(pose.heading),
  };
}

export function isWithinBounds(x, z, tolerance = 1e-7) {
  return Number.isFinite(x)
    && Number.isFinite(z)
    && Math.abs(x) <= POSITION_LIMIT + tolerance
    && Math.abs(z) <= POSITION_LIMIT + tolerance;
}

export function validateInstruction(raw, path = 'instruction') {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: `${path} must be an object` };
  }
  if (typeof raw.type !== 'string' || !Object.hasOwn(LIMITS, raw.type)) {
    return { ok: false, reason: `${path}.type must be "move", "turn", or "jump"` };
  }

  const spec = LIMITS[raw.type];
  const value = raw[spec.field];
  if (!finiteNumber(value)) {
    return { ok: false, reason: `${path}.${spec.field} must be a finite number` };
  }
  if (value < spec.min || value > spec.max) {
    return {
      ok: false,
      reason: `${path}.${spec.field} must be between ${spec.min} and ${spec.max}${spec.unit === 'm' ? '' : spec.unit} (received ${value})`,
    };
  }

  return {
    ok: true,
    value: raw.type === 'turn'
      ? { type: 'turn', degrees: value }
      : { type: raw.type, distance: value },
  };
}

export function validateRobotPose(raw, path = 'robot') {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: `${path} must be an object with x, z, and heading` };
  }
  for (const key of ['x', 'z', 'heading']) {
    if (!finiteNumber(raw[key])) {
      return { ok: false, reason: `${path}.${key} must be a finite number` };
    }
  }
  if (!isWithinBounds(raw.x, raw.z)) {
    return {
      ok: false,
      reason: `${path} position (${raw.x}, ${raw.z}) is outside the arena limit of ±${POSITION_LIMIT}`,
    };
  }
  if (raw.heading < -360 || raw.heading > 360) {
    return { ok: false, reason: `${path}.heading must be between -360 and 360 degrees` };
  }
  return {
    ok: true,
    value: {
      x: cleanNumber(raw.x),
      z: cleanNumber(raw.z),
      heading: cleanNumber(raw.heading),
    },
  };
}

export function validateSnapshot(raw) {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: 'Snapshot root must be a JSON object' };
  }
  if (raw.version !== undefined && raw.version !== SNAPSHOT_VERSION) {
    return { ok: false, reason: `Unsupported snapshot version ${String(raw.version)}; expected version ${SNAPSHOT_VERSION}` };
  }
  if (!Array.isArray(raw.queue)) {
    return { ok: false, reason: 'Snapshot queue must be an array' };
  }
  if (raw.queue.length > MAX_QUEUE_LENGTH) {
    return { ok: false, reason: `Snapshot queue has ${raw.queue.length} steps; maximum is ${MAX_QUEUE_LENGTH}` };
  }

  const queue = [];
  for (let index = 0; index < raw.queue.length; index += 1) {
    const result = validateInstruction(raw.queue[index], `queue[${index}]`);
    if (!result.ok) return result;
    queue.push(result.value);
  }

  const robotResult = validateRobotPose(raw.robot);
  if (!robotResult.ok) return robotResult;

  return {
    ok: true,
    value: {
      version: SNAPSHOT_VERSION,
      queue,
      robot: robotResult.value,
    },
  };
}

export function parseSnapshotText(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, reason: 'Snapshot file is empty' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: `Invalid JSON syntax: ${error.message}` };
  }
  return validateSnapshot(parsed);
}

export function cloneQueue(queue) {
  return queue.map((item) => ({ ...item }));
}

export function clonePose(pose) {
  return { x: pose.x, z: pose.z, heading: pose.heading };
}

export function forwardVector(headingDegrees) {
  const radians = (headingDegrees * Math.PI) / 180;
  return { x: Math.sin(radians), z: Math.cos(radians) };
}

export function jumpPeakHeight(distance) {
  return Math.min(2.4, 0.95 + distance * 0.08);
}

export function stepDurationSeconds(instruction) {
  if (instruction.type === 'turn') {
    return Math.max(0.24, Math.min(0.95, 0.12 + Math.abs(instruction.degrees) * 0.0032));
  }
  if (instruction.type === 'jump') {
    return Math.max(0.5, Math.min(1.15, 0.38 + instruction.distance * 0.012));
  }
  return Math.max(0.28, Math.min(1.15, 0.2 + instruction.distance * 0.02));
}

export function describeInstruction(instruction) {
  if (instruction.type === 'turn') return `turn ${instruction.degrees}°`;
  return `${instruction.type} ${instruction.distance} m`;
}

export function planStep(startPose, rawInstruction, sampleCount = 32) {
  const checked = validateInstruction(rawInstruction, 'step');
  if (!checked.ok) {
    return { ok: false, kind: 'instruction', reason: checked.reason };
  }

  const instruction = checked.value;
  const endPose = {
    x: startPose.x,
    z: startPose.z,
    heading: startPose.heading,
  };
  let arcHeight = 0;

  if (instruction.type === 'turn') {
    endPose.heading = startPose.heading + instruction.degrees;
  } else {
    const direction = forwardVector(startPose.heading);
    endPose.x = cleanNumber(startPose.x + direction.x * instruction.distance);
    endPose.z = cleanNumber(startPose.z + direction.z * instruction.distance);
    if (instruction.type === 'jump') arcHeight = jumpPeakHeight(instruction.distance);
  }

  const cleanEnd = cleanPose(endPose);
  const samples = [];
  let inBounds = true;

  for (let sampleIndex = 0; sampleIndex <= sampleCount; sampleIndex += 1) {
    const t = sampleIndex / sampleCount;
    const x = startPose.x + (endPose.x - startPose.x) * t;
    const z = startPose.z + (endPose.z - startPose.z) * t;
    const point = { x, z, t };
    if (!isWithinBounds(x, z)) inBounds = false;
    samples.push(point);
  }

  return {
    ok: true,
    instruction,
    endPose: cleanEnd,
    samples,
    arcHeight,
    inBounds,
    durationSeconds: stepDurationSeconds(instruction),
  };
}

export function interpolateStep(startPose, plan, progress) {
  const t = Math.max(0, Math.min(1, progress));
  const instruction = plan.instruction;
  if (instruction.type === 'turn') {
    return {
      pose: {
        x: startPose.x,
        z: startPose.z,
        heading: startPose.heading + instruction.degrees * t,
      },
      height: 0,
      pitch: 0,
      travel: 0,
    };
  }

  const height = instruction.type === 'jump'
    ? 4 * plan.arcHeight * t * (1 - t)
    : 0;
  return {
    pose: {
      x: startPose.x + (plan.endPose.x - startPose.x) * t,
      z: startPose.z + (plan.endPose.z - startPose.z) * t,
      heading: startPose.heading,
    },
    height,
    pitch: instruction.type === 'jump' ? -Math.sin(2 * Math.PI * t) * 0.15 : 0,
    travel: instruction.distance * t,
  };
}

export function computePreview(queue, startPose) {
  let cursor = clonePose(startPose);
  return queue.map((instruction) => {
    const start = clonePose(cursor);
    const plan = planStep(cursor, instruction);
    if (!plan.ok) {
      return { instruction, start, end: start, inBounds: false, reason: plan.reason, plan: null };
    }
    cursor = clonePose(plan.endPose);
    return {
      instruction,
      start,
      end: clonePose(plan.endPose),
      inBounds: plan.inBounds,
      reason: plan.inBounds ? null : 'Path leaves arena bounds',
      plan,
    };
  });
}

export function makeSnapshot(queue, robotPose) {
  return {
    version: SNAPSHOT_VERSION,
    queue: cloneQueue(queue),
    robot: {
      x: cleanNumber(robotPose.x),
      z: cleanNumber(robotPose.z),
      heading: normalizeHeading(robotPose.heading),
    },
  };
}
