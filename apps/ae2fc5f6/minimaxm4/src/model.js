// Robot Queue Studio - program model.
// Pure logic with no DOM and no three.js, so it can be exercised from Node.
//
// Conventions
//   * The arena is a grid of 1x1 cells. The robot stands on cell centres, so a
//     valid pose has x and z within -ARENA_HALF..ARENA_HALF.
//   * heading is in degrees: 0 faces +X, 90 faces +Z, and a positive turn is
//     clockwise when the arena is seen from above.
//   * move / jump carry a whole-cell "distance"; turn carries whole "degrees".

export const ARENA_HALF = 5;
// Distance from the outermost cell centre to the inner face of the wall.
export const WALL_OFFSET = 0.8;
export const MAX_STEPS = 64;
export const DIST_MIN = 1;
export const DIST_MAX = 99;
export const DEG_MIN = -360;
export const DEG_MAX = 360;
export const HEADING_MIN = 0;
export const HEADING_MAX = 360;
export const STEP_TYPES = Object.freeze(['move', 'turn', 'jump']);
export const SNAPSHOT_VERSION = 1;
export const BOUNDS_EPSILON = 1e-6;

const DEFAULT_VALUES = Object.freeze({ move: 1, turn: 90, jump: 1 });

export function defaultValue(type) {
  return DEFAULT_VALUES[type];
}

export function valueKey(type) {
  return type === 'turn' ? 'degrees' : 'distance';
}

export function stepValue(step) {
  return step.type === 'turn' ? step.degrees : step.distance;
}

export function describeStep(step) {
  return step.type === 'turn' ? `turn ${step.degrees}°` : `${step.type} ${step.distance}`;
}

export function describeValue(value) {
  if (value === undefined) return 'missing';
  if (typeof value === 'number' && Number.isNaN(value)) return 'NaN';
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

// Collapses floating point dust (0.9999999999 -> 1) so poses stay readable.
export function snap(value) {
  const nearest = Math.round(value);
  return Math.abs(value - nearest) < 1e-9 ? nearest : value;
}

export function normalizeHeading(degrees) {
  let heading = snap(degrees) % 360;
  if (heading < 0) heading += 360;
  if (heading >= 360 - 1e-9 || Math.abs(heading) < 1e-9) heading = 0;
  return heading;
}

export function formatNumber(value, digits = 2) {
  const factor = 10 ** digits;
  const rounded = Math.round(snap(value) * factor) / factor;
  if (rounded === 0) return '0';
  return String(rounded);
}

export function inBounds(value) {
  return value >= -ARENA_HALF - BOUNDS_EPSILON && value <= ARENA_HALF + BOUNDS_EPSILON;
}

function isWholeNumber(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function validateStep(raw, index = 0) {
  const label = `Step ${index + 1} (index ${index})`;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${label} must be an object with a "type" (got ${describeValue(raw)}).` };
  }
  if (!STEP_TYPES.includes(raw.type)) {
    return {
      ok: false,
      error: `${label} has an unknown type ${describeValue(raw.type)}; expected "move", "turn" or "jump".`,
    };
  }
  const key = valueKey(raw.type);
  const value = raw[key];
  if (raw.type === 'turn') {
    if (!isWholeNumber(value) || value < DEG_MIN || value > DEG_MAX) {
      return {
        ok: false,
        error: `${label}: turn needs a whole-number "degrees" from ${DEG_MIN} to ${DEG_MAX} (got ${describeValue(value)}).`,
      };
    }
    return { ok: true, value: { type: 'turn', degrees: value } };
  }
  if (!isWholeNumber(value) || value < DIST_MIN || value > DIST_MAX) {
    return {
      ok: false,
      error: `${label}: ${raw.type} needs a whole-number "distance" from ${DIST_MIN} to ${DIST_MAX} (got ${describeValue(value)}).`,
    };
  }
  return { ok: true, value: { type: raw.type, distance: value } };
}

export function validatePose(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `"robot" must be an object with "x", "z" and "heading" (got ${describeValue(raw)}).` };
  }
  for (const axis of ['x', 'z']) {
    const value = raw[axis];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, error: `"robot.${axis}" must be a finite number (got ${describeValue(value)}).` };
    }
    if (!inBounds(value)) {
      return {
        ok: false,
        error: `"robot.${axis}" = ${formatNumber(value)} is outside the arena; ${axis} must be within ${-ARENA_HALF} to ${ARENA_HALF}.`,
      };
    }
  }
  const heading = raw.heading === undefined ? 0 : raw.heading;
  if (typeof heading !== 'number' || !Number.isFinite(heading)) {
    return { ok: false, error: `"robot.heading" must be a finite number (got ${describeValue(heading)}).` };
  }
  if (heading < HEADING_MIN || heading > HEADING_MAX) {
    return {
      ok: false,
      error: `"robot.heading" = ${formatNumber(heading)} is out of range; heading must be within ${HEADING_MIN} to ${HEADING_MAX}.`,
    };
  }
  return { ok: true, value: { x: snap(raw.x), z: snap(raw.z), heading: normalizeHeading(heading) } };
}

// A snapshot is { version, queue: [step, ...], robot: { x, z, heading } }.
// "robot" is the start pose the queue runs from. Unknown keys are ignored.
export function validateSnapshot(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: `Snapshot must be a JSON object (got ${describeValue(data)}).` };
  }
  if (data.version !== undefined && data.version !== SNAPSHOT_VERSION) {
    return { ok: false, error: `Unsupported snapshot "version" ${describeValue(data.version)} (expected ${SNAPSHOT_VERSION}).` };
  }
  if (!Array.isArray(data.queue)) {
    return { ok: false, error: `Snapshot field "queue" must be an array of steps (got ${describeValue(data.queue)}).` };
  }
  if (data.queue.length > MAX_STEPS) {
    return { ok: false, error: `Snapshot queue has ${data.queue.length} steps; the maximum is ${MAX_STEPS}.` };
  }
  const queue = [];
  for (let index = 0; index < data.queue.length; index++) {
    const result = validateStep(data.queue[index], index);
    if (!result.ok) return result;
    queue.push(result.value);
  }
  const pose = data.robot === undefined ? { ok: true, value: { x: 0, z: 0, heading: 0 } } : validatePose(data.robot);
  if (!pose.ok) return pose;
  return { ok: true, value: { version: SNAPSHOT_VERSION, queue, robot: pose.value } };
}

export function parseSnapshot(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Not valid JSON (${error.message}).` };
  }
  return validateSnapshot(data);
}

export function jumpHeight(distance) {
  return Math.min(1.6, 0.75 + 0.22 * distance);
}

// Where a step would leave the robot if nothing stopped it. "valid" is the
// bounds check that the runner performs at the start of the step.
export function simulateStep(pose, step) {
  const heading = normalizeHeading(pose.heading);
  if (step.type === 'turn') {
    return {
      valid: true,
      x: pose.x,
      z: pose.z,
      heading: normalizeHeading(heading + step.degrees),
      arcHeight: 0,
    };
  }
  const radians = (heading * Math.PI) / 180;
  const x = snap(pose.x + step.distance * Math.cos(radians));
  const z = snap(pose.z + step.distance * Math.sin(radians));
  return {
    valid: inBounds(x) && inBounds(z),
    x,
    z,
    heading,
    arcHeight: step.type === 'jump' ? jumpHeight(step.distance) : 0,
  };
}

// Runs the whole queue on paper: every step that stays inside the arena, plus
// the first step that would leave it (if any). Nothing here mutates state.
export function buildPlan(start, queue) {
  const steps = [];
  let pose = { x: start.x, z: start.z, heading: normalizeHeading(start.heading) };
  let rejected = null;
  for (let index = 0; index < queue.length; index++) {
    const step = queue[index];
    const result = simulateStep(pose, step);
    if (!result.valid) {
      rejected = { index, step, from: pose, target: { x: result.x, z: result.z } };
      break;
    }
    const to = { x: result.x, z: result.z, heading: result.heading };
    steps.push({ index, step, from: pose, to, arcHeight: result.arcHeight });
    pose = to;
  }
  return {
    start: { x: start.x, z: start.z, heading: normalizeHeading(start.heading) },
    steps,
    rejected,
    rejectedIndex: rejected ? rejected.index : -1,
    finalPose: pose,
  };
}

export function rejectionMessage(index, step, from, target) {
  return (
    `Step ${index + 1} (index ${index}) rejected: ${describeStep(step)} would exit the arena bounds — ` +
    `it would end at x ${formatNumber(target.x)}, z ${formatNumber(target.z)}, but the arena is limited to ` +
    `x ${-ARENA_HALF} to ${ARENA_HALF} and z ${-ARENA_HALF} to ${ARENA_HALF}. ` +
    `The robot stopped at the last valid pose: x ${formatNumber(from.x)}, z ${formatNumber(from.z)}, ` +
    `heading ${formatNumber(normalizeHeading(from.heading))}°.`
  );
}

// Point where a ray leaving "from" along the unit direction (dx, dz) crosses
// the wall line. Used only for drawing the rejected step.
export function boundaryExit(from, dx, dz) {
  const limit = ARENA_HALF + WALL_OFFSET;
  let distance = Infinity;
  if (dx > 1e-12) distance = Math.min(distance, (limit - from.x) / dx);
  if (dx < -1e-12) distance = Math.min(distance, (-limit - from.x) / dx);
  if (dz > 1e-12) distance = Math.min(distance, (limit - from.z) / dz);
  if (dz < -1e-12) distance = Math.min(distance, (-limit - from.z) / dz);
  if (!Number.isFinite(distance) || distance < 0) distance = 0;
  return { distance, x: from.x + dx * distance, z: from.z + dz * distance };
}

export function toSnapshot(queue, start) {
  return {
    version: SNAPSHOT_VERSION,
    queue: queue.map((step) =>
      step.type === 'turn' ? { type: 'turn', degrees: step.degrees } : { type: step.type, distance: step.distance },
    ),
    robot: { x: start.x, z: start.z, heading: normalizeHeading(start.heading) },
  };
}
