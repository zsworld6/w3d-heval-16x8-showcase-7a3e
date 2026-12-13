export const HOME = Object.freeze({ x: 0, z: 0, heading: 0 });
export const LIMIT = 5;
export const MAX_STEPS = 64;
export const COMMANDS = Object.freeze({
  move: { key: 'distance', initial: 1, min: -12, max: 12, unit: 'u' },
  turn: { key: 'degrees', initial: 90, min: -360, max: 360, unit: '°' },
  jump: { key: 'distance', initial: 1, min: .1, max: 12, unit: 'u' }
});

const numeric = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const normalize = heading => ((heading % 360) + 360) % 360;

function assertInstruction(item, index) {
  const spec = record(item) && typeof item.type === 'string' && Object.hasOwn(COMMANDS, item.type) ? COMMANDS[item.type] : null;
  if (!spec) throw new Error(`Step ${index + 1}: unknown instruction type.`);
  if (!numeric(item[spec.key], spec.min, spec.max)) {
    throw new Error(`Step ${index + 1}: ${spec.key} must be between ${spec.min} and ${spec.max}.`);
  }
  return spec;
}

export function validateSnapshot(snapshot) {
  if (!record(snapshot) || snapshot.version !== 1) throw new Error('Expected a version 1 snapshot.');
  if (!Array.isArray(snapshot.queue) || snapshot.queue.length > MAX_STEPS) throw new Error(`Queue must contain 0–${MAX_STEPS} instructions.`);
  const { robot } = snapshot;
  if (!record(robot) || !numeric(robot.x, -LIMIT, LIMIT) || !numeric(robot.z, -LIMIT, LIMIT) ||
      !numeric(robot.heading, 0, 360) || robot.heading === 360) {
    throw new Error(`Robot pose must have X and Z between −${LIMIT} and ${LIMIT}, and a heading from 0° up to (but not including) 360°.`);
  }
  const queue = snapshot.queue.map((item, index) => {
    const spec = assertInstruction(item, index);
    return { type: item.type, [spec.key]: item[spec.key] };
  });
  return { version: 1, queue, robot: { x: robot.x, z: robot.z, heading: robot.heading } };
}

export function planStep(from, item, index) {
  assertInstruction(item, index);
  if (item.type === 'turn') return { ...from, heading: normalize(from.heading + item.degrees) };
  const angle = from.heading * Math.PI / 180;
  const x = from.x + Math.sin(angle) * item.distance;
  const z = from.z + Math.cos(angle) * item.distance;
  if (Math.abs(x) > LIMIT + 1e-9 || Math.abs(z) > LIMIT + 1e-9) {
    throw new Error(`Step ${index + 1}: ${item.type} would leave the arena (X ${x.toFixed(2)}, Z ${z.toFixed(2)}; limit ±${LIMIT}).`);
  }
  const clamp = value => Math.max(-LIMIT, Math.min(LIMIT, Math.abs(value) < 1e-10 ? 0 : value));
  return { x: clamp(x), z: clamp(z), heading: from.heading };
}
