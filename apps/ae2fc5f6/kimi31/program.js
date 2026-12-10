export const ARENA_LIMIT = 4;
export const MAX_QUEUE_LENGTH = 40;
export const STORAGE_KEY = "robot-queue-studio:v1";

export const STEP_RULES = Object.freeze({
  move: { property: "distance", min: 1, max: 8, unit: "cells", label: "Distance", tag: "LINEAR" },
  turn: { property: "degrees", min: -360, max: 360, unit: "deg", label: "Rotation", tag: "ROTATE" },
  jump: { property: "distance", min: 1, max: 4, unit: "cells", label: "Distance", tag: "ARC" },
});

export const DEFAULT_SNAPSHOT = Object.freeze({
  version: 1,
  queue: [
    { type: "move", distance: 2 },
    { type: "turn", degrees: 90 },
    { type: "jump", distance: 1 },
    { type: "move", distance: 3 },
  ],
  robot: { x: 0, z: 0, heading: 0 },
});

export class SnapshotError extends Error {
  constructor(message) {
    super(message);
    this.name = "SnapshotError";
  }
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function checkExactKeys(value, expected, label) {
  const keys = Object.keys(value).sort();
  const sortedExpected = [...expected].sort();
  if (keys.length !== sortedExpected.length || keys.some((key, index) => key !== sortedExpected[index])) {
    throw new SnapshotError(`${label} must contain exactly: ${expected.join(", ")}.`);
  }
}

function checkFiniteNumber(value, label, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SnapshotError(`${label} must be a finite number.`);
  }
  if (value < min || value > max) {
    throw new SnapshotError(`${label} must be between ${min} and ${max}.`);
  }
}

function validateStep(step, index) {
  const label = `Step ${index + 1} (index ${index})`;
  if (!isPlainObject(step)) throw new SnapshotError(`${label} must be an object.`);
  if (typeof step.type !== "string" || !Object.hasOwn(STEP_RULES, step.type)) {
    throw new SnapshotError(`${label} has an unsupported instruction type.`);
  }
  const rule = STEP_RULES[step.type];
  checkExactKeys(step, ["type", rule.property], label);
  checkFiniteNumber(step[rule.property], `${label} ${rule.property}`, rule.min, rule.max);
  if (step.type !== "turn" && !Number.isInteger(step.distance)) {
    throw new SnapshotError(`${label} distance must be a whole number.`);
  }
  return { type: step.type, [rule.property]: step[rule.property] };
}

export function validateSnapshot(candidate) {
  if (!isPlainObject(candidate)) throw new SnapshotError("Snapshot must be a JSON object.");
  checkExactKeys(candidate, ["version", "queue", "robot"], "Snapshot");
  if (candidate.version !== 1) throw new SnapshotError("Snapshot version must be 1.");
  if (!Array.isArray(candidate.queue)) throw new SnapshotError("Snapshot queue must be an array.");
  if (candidate.queue.length > MAX_QUEUE_LENGTH) {
    throw new SnapshotError(`Snapshot queue cannot exceed ${MAX_QUEUE_LENGTH} steps.`);
  }
  if (!isPlainObject(candidate.robot)) throw new SnapshotError("Snapshot robot must be an object.");
  checkExactKeys(candidate.robot, ["x", "z", "heading"], "Snapshot robot");
  checkFiniteNumber(candidate.robot.x, "Robot x", -ARENA_LIMIT, ARENA_LIMIT);
  checkFiniteNumber(candidate.robot.z, "Robot z", -ARENA_LIMIT, ARENA_LIMIT);
  checkFiniteNumber(candidate.robot.heading, "Robot heading", -360, 360);
  const queue = candidate.queue.map(validateStep);
  return {
    version: 1,
    queue,
    robot: {
      x: candidate.robot.x,
      z: candidate.robot.z,
      heading: normalizeHeading(candidate.robot.heading),
    },
  };
}

export function parseSnapshot(text) {
  let candidate;
  try {
    candidate = JSON.parse(text);
  } catch {
    throw new SnapshotError("This file is not valid JSON. Check its syntax and try again.");
  }
  return validateSnapshot(candidate);
}

export function cloneDefaultSnapshot() {
  return {
    version: 1,
    queue: DEFAULT_SNAPSHOT.queue.map((step) => ({ ...step })),
    robot: { ...DEFAULT_SNAPSHOT.robot },
  };
}

export function normalizeHeading(heading) {
  const normalized = ((heading % 360) + 360) % 360;
  return Math.abs(normalized - 360) < 1e-8 || Math.abs(normalized) < 1e-8 ? 0 : normalized;
}

export function roundCoordinate(value) {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getStepTarget(step, pose) {
  if (step.type === "turn") {
    return { x: pose.x, z: pose.z, heading: normalizeHeading(pose.heading + step.degrees) };
  }
  const radians = pose.heading * Math.PI / 180;
  return {
    x: roundCoordinate(pose.x + Math.sin(radians) * step.distance),
    z: roundCoordinate(pose.z + Math.cos(radians) * step.distance),
    heading: normalizeHeading(pose.heading),
  };
}

export function isPoseInBounds(pose) {
  const epsilon = 1e-6;
  return pose.x >= -ARENA_LIMIT - epsilon && pose.x <= ARENA_LIMIT + epsilon
    && pose.z >= -ARENA_LIMIT - epsilon && pose.z <= ARENA_LIMIT + epsilon;
}

export function createDefaultStep(type) {
  if (type === "turn") return { type, degrees: 90 };
  return { type, distance: 1 };
}

export function formatCoordinate(value) {
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  return rounded.toFixed(1);
}

export function formatHeading(value) {
  return `${Math.round(normalizeHeading(value))}°`;
}
