// Pure timeline + transform logic for the Array Deployment Choreographer.
// No DOM or Three.js dependencies, so the same rules drive the UI, the 3D
// view and the JSON import/export.

export const WING_IDS = Object.freeze(['wing-left', 'wing-right']);

export const LIMITS = Object.freeze({
  position: Object.freeze({ min: -10, max: 10, step: 0.05 }),
  rotation: Object.freeze({ min: -360, max: 360, step: 1 }),
  scale: Object.freeze({ min: 0.1, max: 5, step: 0.05 }),
});

export const DEFAULT_DURATION = 10;
export const MIN_DURATION = 1;
export const MAX_DURATION = 120;
export const TIME_STEP = 0.01;
export const EXPORT_FORMAT = 'array-deployment-choreographer';

export const FIELDS = Object.freeze([
  { id: 'pos-x', group: 'position', axis: 0, label: 'Position X' },
  { id: 'pos-y', group: 'position', axis: 1, label: 'Position Y' },
  { id: 'pos-z', group: 'position', axis: 2, label: 'Position Z' },
  { id: 'rot-x', group: 'rotation', axis: 0, label: 'Rotation X' },
  { id: 'rot-y', group: 'rotation', axis: 1, label: 'Rotation Y' },
  { id: 'rot-z', group: 'rotation', axis: 2, label: 'Rotation Z' },
  { id: 'scale', group: 'scale', axis: -1, label: 'Uniform scale' },
]);

// Hinge points on the bus and the stowed (folded) hinge angle in degrees.
// The left wing extends along -X, the right wing along +X, so the two fold
// angles are mirror images of each other.
export const HINGE = Object.freeze({
  'wing-left': Object.freeze({ position: Object.freeze([-0.85, 1.75, 0]), fold: -90 }),
  'wing-right': Object.freeze({ position: Object.freeze([0.85, 1.75, 0]), fold: 90 }),
});

const TIME_EPSILON = 1e-6;
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const PARTIAL_NUMBER_PATTERN = /^[+-]?(?:\d*\.?\d*|\.\d*)(?:[eE][+-]?)?$/;

function round2(value) {
  return Math.round(value * 100) / 100;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function copyValues(keyframe) {
  return {
    position: [...keyframe.position],
    rotation: [...keyframe.rotation],
    scale: keyframe.scale,
  };
}

export function createInitialKeyframes() {
  const keyframes = {};
  for (const id of WING_IDS) {
    const hinge = HINGE[id];
    const stowed = () => ({ position: [...hinge.position], rotation: [0, 0, hinge.fold], scale: 1 });
    const deployed = { position: [...hinge.position], rotation: [0, 0, 0], scale: 1 };
    keyframes[id] = [
      { time: 0, ...stowed() },
      { time: DEFAULT_DURATION / 2, ...deployed },
      { time: DEFAULT_DURATION, ...stowed() },
    ];
  }
  return keyframes;
}

export function createState() {
  return {
    duration: DEFAULT_DURATION,
    time: 0,
    playing: false,
    selected: WING_IDS[0],
    keyframes: createInitialKeyframes(),
  };
}

export function resetState(state) {
  state.duration = DEFAULT_DURATION;
  state.time = 0;
  state.playing = false;
  state.selected = WING_IDS[0];
  state.keyframes = createInitialKeyframes();
  return state;
}

export function quantizeTime(time, duration) {
  const value = Number(time);
  if (!Number.isFinite(value)) return 0;
  return Math.min(duration, Math.max(0, round2(value)));
}

export function countKeyframes(state) {
  return WING_IDS.reduce((total, id) => total + state.keyframes[id].length, 0);
}

export function findKeyframe(track, time) {
  return track.find((keyframe) => Math.abs(keyframe.time - time) < TIME_EPSILON) || null;
}

// Component-wise linear interpolation between the two keyframes that surround
// `time`. Times outside the track hold the nearest end keyframe.
export function evaluateTrack(track, time) {
  if (!track || track.length === 0) return null;
  const first = track[0];
  const last = track[track.length - 1];
  if (time <= first.time + TIME_EPSILON) return copyValues(first);
  if (time >= last.time - TIME_EPSILON) return copyValues(last);

  let index = 0;
  while (index < track.length - 2 && track[index + 1].time <= time) index += 1;
  const a = track[index];
  const b = track[index + 1];
  if (Math.abs(time - a.time) < TIME_EPSILON) return copyValues(a);
  if (Math.abs(time - b.time) < TIME_EPSILON) return copyValues(b);

  const span = b.time - a.time;
  const t = span > 0 ? (time - a.time) / span : 0;
  return {
    position: a.position.map((value, i) => lerp(value, b.position[i], t)),
    rotation: a.rotation.map((value, i) => lerp(value, b.rotation[i], t)),
    scale: lerp(a.scale, b.scale, t),
  };
}

export function evaluateWing(state, id, time = state.time) {
  return evaluateTrack(state.keyframes[id], time);
}

export function evaluateAll(state, time = state.time) {
  const result = {};
  for (const id of WING_IDS) result[id] = evaluateWing(state, id, time);
  return result;
}

export function getFieldValue(transform, field) {
  return field.axis < 0 ? transform.scale : transform[field.group][field.axis];
}

export function setFieldValue(transform, field, value) {
  if (field.axis < 0) transform.scale = value;
  else transform[field.group][field.axis] = value;
}

// Distinguishes empty, half-typed ("-", "1e"), non-numeric and valid input.
export function classifyNumber(text) {
  const source = typeof text === 'string' ? text : String(text ?? '');
  const trimmed = source.trim();
  if (trimmed === '') return { kind: 'empty' };
  if (!NUMBER_PATTERN.test(trimmed)) {
    return { kind: PARTIAL_NUMBER_PATTERN.test(trimmed) ? 'incomplete' : 'invalid' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { kind: 'invalid' };
  return { kind: 'ok', value };
}

export function validateTransform(raw) {
  const errors = [];
  const values = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
  for (const field of FIELDS) {
    const limits = LIMITS[field.group];
    const range = `between ${limits.min} and ${limits.max}`;
    const result = classifyNumber(raw[field.id]);
    let message = null;
    if (result.kind === 'empty') {
      message = `${field.label} is missing. Enter a number ${range}.`;
    } else if (result.kind === 'incomplete') {
      message = `${field.label} is incomplete. Finish the number, for example ${limits.step}.`;
    } else if (result.kind === 'invalid') {
      message = `${field.label} is not a number. Enter a number ${range}.`;
    } else if (result.value < limits.min || result.value > limits.max) {
      message = `${field.label} is out of range. ${result.value} is not ${range}.`;
    }
    if (message) errors.push({ id: field.id, message });
    else setFieldValue(values, field, result.value);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, values };
}

// Creates a keyframe at `time`, or replaces the one already stored there.
export function upsertKeyframe(state, id, time, values) {
  const track = state.keyframes[id];
  const keyframe = {
    time: round2(time),
    position: [...values.position],
    rotation: [...values.rotation],
    scale: values.scale,
  };
  const existingIndex = track.findIndex((item) => Math.abs(item.time - keyframe.time) < TIME_EPSILON);
  const replaced = existingIndex >= 0;
  if (replaced) track[existingIndex] = keyframe;
  else track.push(keyframe);
  track.sort((a, b) => a.time - b.time);
  return { replaced, keyframe };
}

export function removeKeyframe(state, id, time) {
  const track = state.keyframes[id];
  const index = track.findIndex((item) => Math.abs(item.time - time) < TIME_EPSILON);
  if (index < 0) return 'missing';
  if (track.length <= 1) return 'last';
  track.splice(index, 1);
  return 'removed';
}

export function formatNumber(value) {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1e4) / 1e4;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function formatTime(time) {
  return (Math.round(time * 100) / 100).toFixed(2);
}

export function serialize(state) {
  const keyframes = {};
  for (const id of WING_IDS) {
    keyframes[id] = state.keyframes[id].map((keyframe) => ({
      time: keyframe.time,
      position: [...keyframe.position],
      rotation: [...keyframe.rotation],
      scale: keyframe.scale,
    }));
  }
  return {
    format: EXPORT_FORMAT,
    version: 1,
    duration: state.duration,
    keyframes,
  };
}

export function stringifyTimeline(state) {
  return `${JSON.stringify(serialize(state), null, 2)}\n`;
}

function fail(error) {
  return { ok: false, error };
}

function readVector(entry, key, where) {
  const limits = LIMITS[key];
  const value = entry[key];
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error(`${where}: "${key}" must be an array of three numbers.`);
  }
  return value.map((component, index) => {
    if (typeof component !== 'number' || !Number.isFinite(component)) {
      throw new Error(`${where}: "${key}" component ${index + 1} must be a number.`);
    }
    if (component < limits.min || component > limits.max) {
      throw new Error(`${where}: "${key}" component ${index + 1} must be between ${limits.min} and ${limits.max}.`);
    }
    return component;
  });
}

// Validates the whole document first so a rejected import never touches the
// current timeline.
export function parseTimeline(text, fallbackDuration = DEFAULT_DURATION) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return fail(`The text is not valid JSON (${error.message}).`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return fail('The JSON root must be an object.');
  }

  let duration = fallbackDuration;
  if (data.duration !== undefined) {
    if (
      typeof data.duration !== 'number' ||
      !Number.isFinite(data.duration) ||
      data.duration < MIN_DURATION ||
      data.duration > MAX_DURATION
    ) {
      return fail(`"duration" must be a number between ${MIN_DURATION} and ${MAX_DURATION}.`);
    }
    duration = round2(data.duration);
  }

  const source = data.keyframes !== undefined ? data.keyframes : data;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return fail('"keyframes" must be an object with a "wing-left" and a "wing-right" array.');
  }

  const keyframes = {};
  try {
    for (const id of WING_IDS) {
      const list = source[id];
      if (!Array.isArray(list)) return fail(`Keyframes for ${id} are missing or are not an array.`);
      if (list.length === 0) return fail(`${id} needs at least one keyframe.`);

      const track = [];
      list.forEach((entry, index) => {
        const where = `${id} keyframe ${index + 1}`;
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new Error(`${where} must be an object.`);
        }
        if (typeof entry.time !== 'number' || !Number.isFinite(entry.time)) {
          throw new Error(`${where}: "time" must be a number.`);
        }
        if (entry.time < 0 || entry.time > duration) {
          throw new Error(`${where}: "time" must be between 0 and ${duration}.`);
        }
        const position = readVector(entry, 'position', where);
        const rotation = readVector(entry, 'rotation', where);
        const scale = entry.scale;
        if (typeof scale !== 'number' || !Number.isFinite(scale)) {
          throw new Error(`${where}: "scale" must be a number.`);
        }
        if (scale < LIMITS.scale.min || scale > LIMITS.scale.max) {
          throw new Error(`${where}: "scale" must be between ${LIMITS.scale.min} and ${LIMITS.scale.max}.`);
        }
        const time = round2(entry.time);
        const keyframe = { time, position, rotation, scale };
        const duplicate = track.findIndex((item) => Math.abs(item.time - time) < TIME_EPSILON);
        if (duplicate >= 0) track[duplicate] = keyframe;
        else track.push(keyframe);
      });
      track.sort((a, b) => a.time - b.time);
      keyframes[id] = track;
    }
  } catch (error) {
    return fail(error.message);
  }

  return { ok: true, duration, keyframes };
}
