export const ARENA_HALF = 6;
export const ROBOT_RADIUS = 0.6;
export const POSITION_LIMIT = ARENA_HALF - ROBOT_RADIUS;
export const MAX_QUEUE_LENGTH = 100;
export const DISTANCE_LIMIT = 100;
export const DEGREE_LIMIT = 720;
export const JUMP_DEGREE_LIMIT = 360;
export const HEIGHT_MIN = 0.2;
export const HEIGHT_MAX = 10;
export const HEADING_LIMIT = 3600;
export const DEFAULT_JUMP_HEIGHT = 1.25;
export const BOUNDS_EPSILON = 1e-7;

export const TYPE_LABELS = Object.freeze({
  move: 'Move',
  turn: 'Turn',
  jump: 'Jump'
});

export const DEFAULT_ROBOT = Object.freeze({
  x: 0,
  z: 0,
  heading: 0
});

export const DEFAULT_QUEUE = Object.freeze([
  Object.freeze({ type: 'move', distance: 2.2 }),
  Object.freeze({ type: 'turn', degrees: 90 }),
  Object.freeze({ type: 'jump', distance: 2.2, degrees: 35, height: 1.5 }),
  Object.freeze({ type: 'turn', degrees: -55 }),
  Object.freeze({ type: 'move', distance: 1.8 })
]);

export function normalizeHeading(degrees) {
  if (!Number.isFinite(degrees)) return 0;
  return ((degrees % 360) + 360) % 360;
}

export function headingRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function directionForHeading(degrees) {
  const radians = headingRadians(degrees);
  return {
    x: Math.sin(radians),
    z: -Math.cos(radians)
  };
}

export function round(value, digits = 4) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function numberError(value, name, minimum, maximum) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return `${name} must be a finite number.`;
  }
  if (value < minimum || value > maximum) {
    return `${name} must be between ${minimum} and ${maximum}.`;
  }
  return null;
}

/**
 * Validate and canonicalize a single queue instruction.
 * Unknown properties are ignored so snapshots stay forward-compatible.
 */
export function validateStep(rawStep, index = 0) {
  const prefix = `Step ${index + 1} (index ${index})`;
  if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
    return { ok: false, error: `${prefix} must be an object.` };
  }

  const type = rawStep.type;
  if (type !== 'move' && type !== 'turn' && type !== 'jump') {
    return {
      ok: false,
      error: `${prefix} has an unknown instruction type "${String(type)}".`
    };
  }

  if (type === 'move') {
    const error = numberError(rawStep.distance, `${prefix} distance`, -DISTANCE_LIMIT, DISTANCE_LIMIT);
    if (error) return { ok: false, error };
    return { ok: true, step: { type: 'move', distance: rawStep.distance } };
  }

  if (type === 'turn') {
    const error = numberError(rawStep.degrees, `${prefix} degrees`, -DEGREE_LIMIT, DEGREE_LIMIT);
    if (error) return { ok: false, error };
    return { ok: true, step: { type: 'turn', degrees: rawStep.degrees } };
  }

  const distanceError = numberError(
    rawStep.distance,
    `${prefix} distance`,
    -DISTANCE_LIMIT,
    DISTANCE_LIMIT
  );
  if (distanceError) return { ok: false, error: distanceError };

  const step = { type: 'jump', distance: rawStep.distance };

  if (rawStep.degrees !== undefined) {
    const degreesError = numberError(
      rawStep.degrees,
      `${prefix} arc degrees`,
      -JUMP_DEGREE_LIMIT,
      JUMP_DEGREE_LIMIT
    );
    if (degreesError) return { ok: false, error: degreesError };
    step.degrees = rawStep.degrees;
  }

  if (rawStep.height !== undefined) {
    const heightError = numberError(
      rawStep.height,
      `${prefix} height`,
      HEIGHT_MIN,
      HEIGHT_MAX
    );
    if (heightError) return { ok: false, error: heightError };
    step.height = rawStep.height;
  }

  return { ok: true, step };
}

export function validateQueue(rawQueue) {
  if (!Array.isArray(rawQueue)) {
    return { ok: false, error: 'Queue must be an array.' };
  }
  if (rawQueue.length > MAX_QUEUE_LENGTH) {
    return {
      ok: false,
      error: `Queue cannot contain more than ${MAX_QUEUE_LENGTH} steps.`
    };
  }

  const steps = [];
  for (let index = 0; index < rawQueue.length; index += 1) {
    const result = validateStep(rawQueue[index], index);
    if (!result.ok) return result;
    steps.push(result.step);
  }

  return { ok: true, steps };
}

/**
 * Validate a complete snapshot without mutating the input.
 * A valid result contains a fresh, canonical snapshot.
 */
export function validateSnapshot(rawSnapshot) {
  if (!rawSnapshot || typeof rawSnapshot !== 'object' || Array.isArray(rawSnapshot)) {
    return { ok: false, error: 'Snapshot must be a JSON object.' };
  }
  if (rawSnapshot.version !== 1) {
    return {
      ok: false,
      error: `Unsupported snapshot version "${String(rawSnapshot.version)}". Expected 1.`
    };
  }
  if (!rawSnapshot.robot || typeof rawSnapshot.robot !== 'object' || Array.isArray(rawSnapshot.robot)) {
    return { ok: false, error: 'Snapshot is missing a valid robot pose.' };
  }

  const queueResult = validateQueue(rawSnapshot.queue);
  if (!queueResult.ok) return queueResult;

  const robot = rawSnapshot.robot;
  const xError = numberError(robot.x, 'Robot x', -POSITION_LIMIT, POSITION_LIMIT);
  if (xError) return { ok: false, error: xError };
  const zError = numberError(robot.z, 'Robot z', -POSITION_LIMIT, POSITION_LIMIT);
  if (zError) return { ok: false, error: zError };
  const headingError = numberError(robot.heading, 'Robot heading', -HEADING_LIMIT, HEADING_LIMIT);
  if (headingError) return { ok: false, error: headingError };

  return {
    ok: true,
    snapshot: {
      version: 1,
      queue: queueResult.steps,
      robot: {
        x: robot.x,
        z: robot.z,
        heading: normalizeHeading(robot.heading)
      }
    }
  };
}

export function toSnapshotStep(step) {
  if (step.type === 'move') {
    return { type: 'move', distance: step.distance };
  }
  if (step.type === 'turn') {
    return { type: 'turn', degrees: step.degrees };
  }

  const snapshot = { type: 'jump', distance: step.distance };
  if (step.degrees !== undefined) snapshot.degrees = step.degrees;
  if (step.height !== undefined) snapshot.height = step.height;
  return snapshot;
}

export function stepDegrees(step) {
  return step && step.type !== 'move' && Number.isFinite(step.degrees)
    ? step.degrees
    : 0;
}

export function stepHeight(step) {
  return step && step.type === 'jump' && Number.isFinite(step.height)
    ? step.height
    : DEFAULT_JUMP_HEIGHT;
}

export function describeStep(step) {
  if (!step) return 'Unknown step';
  if (step.type === 'move') return `Move ${step.distance} m`;
  if (step.type === 'turn') return `Turn ${step.degrees}°`;
  const arc = stepDegrees(step);
  return `Jump ${step.distance} m · ${arc}° arc`;
}

/**
 * Stable plan-view point along a constant-radius arc.
 * For a heading change of `degrees`, the chord length is distance * sinc(delta / 2)
 * and its direction is the heading at the arc midpoint.
 */
export function arcPoint(pose, distance, degrees, progress) {
  const delta = headingRadians(degrees) * progress;
  const halfDelta = delta / 2;
  const sinc = Math.abs(halfDelta) < 1e-8 ? 1 : Math.sin(halfDelta) / halfDelta;
  const travel = distance * progress * sinc;
  const direction = directionForHeading(pose.heading + (degrees * progress) / 2);
  return {
    x: pose.x + direction.x * travel,
    z: pose.z + direction.z * travel
  };
}

export function poseAtProgress(step, fromPose, progress) {
  const t = clamp(progress, 0, 1);
  if (step.type === 'turn') {
    return {
      x: fromPose.x,
      z: fromPose.z,
      heading: fromPose.heading + step.degrees * t
    };
  }

  if (step.type === 'move') {
    const direction = directionForHeading(fromPose.heading);
    return {
      x: fromPose.x + direction.x * step.distance * t,
      z: fromPose.z + direction.z * step.distance * t,
      heading: fromPose.heading
    };
  }

  const point = arcPoint(fromPose, step.distance, stepDegrees(step), t);
  return {
    x: point.x,
    z: point.z,
    heading: fromPose.heading + stepDegrees(step) * t
  };
}

export function endPoseForStep(step, pose) {
  return poseAtProgress(step, pose, 1);
}

export function sampleStepPath(step, pose, samples = 28) {
  if (step.type === 'turn') {
    return [{ x: pose.x, z: pose.z }];
  }

  const points = [];
  const count = Math.max(2, samples);
  for (let index = 0; index <= count; index += 1) {
    const point = poseAtProgress(step, pose, index / count);
    points.push({ x: point.x, z: point.z });
  }
  return points;
}

function pointOutsideArena(point) {
  return (
    Math.abs(point.x) > POSITION_LIMIT + BOUNDS_EPSILON ||
    Math.abs(point.z) > POSITION_LIMIT + BOUNDS_EPSILON
  );
}

function positiveMod(value, modulus) {
  return ((value % modulus) + modulus) % modulus;
}

/**
 * Check a step at its start pose. The entire swept path is checked, so an
 * arcing jump cannot cut a corner through a wall even if its landing point is
 * back inside the arena.
 *
 * For a circular arc the maximum of |x| or |z| is attained at an endpoint or
 * at one of the circle's four cardinal points. Checking those points is
 * therefore an exact test against a square arena.
 */
export function validateStepAtPose(step, pose, index = 0) {
  if (step.type === 'turn') {
    return { ok: true };
  }

  const candidates = [
    poseAtProgress(step, pose, 0),
    poseAtProgress(step, pose, 1)
  ];

  const delta = headingRadians(stepDegrees(step));
  if (step.type === 'jump' && Math.abs(delta) > 1e-9) {
    const signedRadius = step.distance / delta;
    const radius = Math.abs(signedRadius);
    const direction = directionForHeading(pose.heading);
    const normal = { x: -direction.z, z: direction.x };
    const sign = Math.sign(delta);
    const center = {
      x: pose.x + normal.x * signedRadius,
      z: pose.z + normal.z * signedRadius
    };
    const startAngle = Math.atan2(pose.z - center.z, pose.x - center.x);
    const sweep = Math.abs(delta);

    for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      const forward = positiveMod(angle - startAngle, Math.PI * 2);
      const backward = positiveMod(startAngle - angle, Math.PI * 2);
      const withinArc = sign > 0
        ? forward <= sweep + 1e-9
        : backward <= sweep + 1e-9;
      if (withinArc) {
        candidates.push({
          x: center.x + radius * Math.cos(angle),
          z: center.z + radius * Math.sin(angle)
        });
      }
    }
  }

  for (const point of candidates) {
    if (pointOutsideArena(point)) {
      return {
        ok: false,
        exitPoint: point,
        message: `Step ${index + 1} (index ${index}) would exit the arena bounds.`
      };
    }
  }

  return { ok: true };
}

export function jumpHeightAt(step, progress) {
  const t = clamp(progress, 0, 1);
  return 4 * stepHeight(step) * t * (1 - t);
}

export function stepDuration(step) {
  if (step.type === 'move') {
    return clamp(Math.abs(step.distance) * 0.3, 0.35, 1.4);
  }
  if (step.type === 'turn') {
    return clamp(Math.abs(step.degrees) / 150, 0.3, 1.1);
  }
  return clamp(0.7 + Math.abs(step.distance) * 0.3, 0.8, 1.9);
}
