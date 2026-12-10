export const ARENA_HALF = 5;
export const ROBOT_RADIUS = 0.5;
export const POSE_LIMIT = ARENA_HALF - ROBOT_RADIUS;
export const MIN_DISTANCE = 0.1;
export const MAX_DISTANCE = 9;
export const MAX_TURN = 360;
export const MAX_QUEUE = 100;
export const STEP_TYPES = ['move', 'turn', 'jump'];

const EPSILON = 1e-9;

export function normalizeHeading(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function forwardVector(headingDegrees) {
  const radians = (headingDegrees * Math.PI) / 180;
  return { x: Math.sin(radians), z: Math.cos(radians) };
}

export function inBounds(x, z) {
  return (
    Number.isFinite(x) &&
    Number.isFinite(z) &&
    Math.abs(x) <= POSE_LIMIT + EPSILON &&
    Math.abs(z) <= POSE_LIMIT + EPSILON
  );
}

export function defaultStep(type) {
  if (type === 'turn') return { type: 'turn', degrees: 90 };
  if (type === 'jump') return { type: 'jump', distance: 1 };
  return { type: 'move', distance: 1 };
}

export function validateStep(step) {
  if (!step || typeof step !== 'object' || Array.isArray(step)) {
    return { ok: false, error: 'step must be an object' };
  }
  if (!STEP_TYPES.includes(step.type)) {
    return { ok: false, error: `type must be one of ${STEP_TYPES.join(', ')}` };
  }
  if (step.type === 'turn') {
    if (typeof step.degrees !== 'number' || !Number.isFinite(step.degrees)) {
      return { ok: false, error: 'degrees must be a finite number' };
    }
    if (Math.abs(step.degrees) > MAX_TURN + EPSILON) {
      return { ok: false, error: `degrees must be between -${MAX_TURN} and ${MAX_TURN}` };
    }
    return { ok: true, step: { type: 'turn', degrees: step.degrees } };
  }
  if (typeof step.distance !== 'number' || !Number.isFinite(step.distance)) {
    return { ok: false, error: 'distance must be a finite number' };
  }
  if (step.distance < MIN_DISTANCE - EPSILON || step.distance > MAX_DISTANCE + EPSILON) {
    return { ok: false, error: `distance must be between ${MIN_DISTANCE} and ${MAX_DISTANCE}` };
  }
  return { ok: true, step: { type: step.type, distance: step.distance } };
}

export function stepEndPose(pose, step) {
  if (step.type === 'turn') {
    return { x: pose.x, z: pose.z, heading: normalizeHeading(pose.heading + step.degrees) };
  }
  const forward = forwardVector(pose.heading);
  return {
    x: pose.x + forward.x * step.distance,
    z: pose.z + forward.z * step.distance,
    heading: pose.heading,
  };
}

export function stepLeavesArena(pose, step) {
  const end = stepEndPose(pose, step);
  return !inBounds(end.x, end.z);
}

export function validateSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'snapshot must be a JSON object' };
  }
  if (raw.version !== 1) {
    return { ok: false, error: 'unsupported snapshot version (expected 1)' };
  }
  if (!Array.isArray(raw.queue)) {
    return { ok: false, error: 'queue must be an array' };
  }
  if (raw.queue.length > MAX_QUEUE) {
    return { ok: false, error: `queue exceeds ${MAX_QUEUE} steps` };
  }
  const queue = [];
  for (let index = 0; index < raw.queue.length; index += 1) {
    const result = validateStep(raw.queue[index]);
    if (!result.ok) {
      return { ok: false, error: `queue[${index}]: ${result.error}` };
    }
    queue.push(result.step);
  }
  const robot = raw.robot;
  if (!robot || typeof robot !== 'object' || Array.isArray(robot)) {
    return { ok: false, error: 'robot must be an object with x, z, heading' };
  }
  for (const key of ['x', 'z', 'heading']) {
    if (typeof robot[key] !== 'number' || !Number.isFinite(robot[key])) {
      return { ok: false, error: `robot.${key} must be a finite number` };
    }
  }
  if (!inBounds(robot.x, robot.z)) {
    return {
      ok: false,
      error: `robot position must stay within ±${POSE_LIMIT} on x and z`,
    };
  }
  if (Math.abs(robot.heading) > 36000) {
    return { ok: false, error: 'robot.heading is out of range' };
  }
  return {
    ok: true,
    snapshot: {
      version: 1,
      queue,
      robot: { x: robot.x, z: robot.z, heading: normalizeHeading(robot.heading) },
    },
  };
}

export function makeSnapshot(queue, robot) {
  return {
    version: 1,
    queue: queue.map((step) => ({ ...step })),
    robot: { x: robot.x, z: robot.z, heading: normalizeHeading(robot.heading) },
  };
}
