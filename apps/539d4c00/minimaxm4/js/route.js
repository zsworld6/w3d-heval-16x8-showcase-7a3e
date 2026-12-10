/**
 * Route math and validation.
 *
 * A route is `{ keyframes: [{ t, position: [x, y, z] }] }` with strictly
 * increasing times. Everything in this module is pure: it never touches the
 * DOM or three.js, so the same (route, time) pair always produces the exact
 * same translation.
 */

const fail = (error) => ({ ok: false, error });

function readPosition(keyframe, label) {
  const raw =
    keyframe.position !== undefined
      ? keyframe.position
      : keyframe.pos !== undefined
        ? keyframe.pos
        : keyframe.translation;

  if (raw === undefined) {
    return fail(`Invalid keyframes: ${label} is missing a "position".`);
  }

  if (Array.isArray(raw)) {
    if (raw.length !== 3) {
      return fail(
        `Invalid keyframes: ${label} "position" must contain exactly 3 numbers (got ${raw.length}).`,
      );
    }
    const position = [];
    for (let index = 0; index < 3; index += 1) {
      const value = raw[index];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail(
          `Invalid keyframes: ${label} "position"[${index}] must be a finite number.`,
        );
      }
      position.push(value);
    }
    return { ok: true, value: position };
  }

  if (raw !== null && typeof raw === 'object') {
    const position = [];
    for (const axis of ['x', 'y', 'z']) {
      const value = raw[axis];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail(`Invalid keyframes: ${label} "position.${axis}" must be a finite number.`);
      }
      position.push(value);
    }
    return { ok: true, value: position };
  }

  return fail(`Invalid keyframes: ${label} "position" must be an array of 3 numbers.`);
}

/**
 * Validates an already parsed route object.
 * Returns `{ ok: true, route }` with a normalised copy, or `{ ok: false, error }`.
 */
export function validateRoute(data) {
  if (data === null || typeof data !== 'object') {
    return fail(
      'Invalid keyframes: the route must be a JSON object with a "keyframes" array, or an array of keyframes.',
    );
  }

  const list = Array.isArray(data) ? data : data.keyframes;
  if (!Array.isArray(list)) {
    return fail('Invalid keyframes: "keyframes" must be an array.');
  }
  if (list.length === 0) {
    return fail('Invalid keyframes: the route needs at least one keyframe.');
  }

  const keyframes = [];
  for (let index = 0; index < list.length; index += 1) {
    const keyframe = list[index];
    const label = `keyframe #${index + 1}`;

    if (keyframe === null || typeof keyframe !== 'object' || Array.isArray(keyframe)) {
      return fail(`Invalid keyframes: ${label} must be an object such as { "t": 0, "position": [0, 0, 0] }.`);
    }

    const time = keyframe.t !== undefined ? keyframe.t : keyframe.time;
    if (time === undefined) {
      return fail(`Invalid keyframes: ${label} is missing a time "t".`);
    }
    if (typeof time !== 'number' || !Number.isFinite(time)) {
      return fail(`Invalid keyframes: ${label} "t" must be a finite number.`);
    }
    if (time < 0) {
      return fail(`Invalid keyframes: ${label} "t" must be 0 or greater (got ${time}).`);
    }

    const position = readPosition(keyframe, label);
    if (!position.ok) return position;

    keyframes.push({ t: time, position: position.value, order: index });
  }

  const sorted = keyframes
    .slice()
    .sort((a, b) => (a.t === b.t ? a.order - b.order : a.t - b.t));

  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].t === sorted[index - 1].t) {
      return fail(
        `Invalid keyframes: keyframe #${sorted[index - 1].order + 1} and keyframe #${
          sorted[index].order + 1
        } share the same time t=${sorted[index].t}.`,
      );
    }
  }

  return {
    ok: true,
    route: { keyframes: sorted.map(({ t, position }) => ({ t, position })) },
  };
}

/** Parses and validates route JSON text. Never throws. */
export function parseRoute(input) {
  const text = typeof input === 'string' ? input : String(input ?? '');
  if (text.trim() === '') {
    return fail('Invalid JSON: the route is empty.');
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return fail(`Invalid JSON: ${error && error.message ? error.message : String(error)}`);
  }

  return validateRoute(data);
}

/** Builds a route from trusted keyframes (throws when they are invalid). */
export function createRoute(keyframes) {
  const result = validateRoute({ keyframes });
  if (!result.ok) throw new Error(result.error);
  return result.route;
}

export function cloneRoute(route) {
  return {
    keyframes: route.keyframes.map((keyframe) => ({
      t: keyframe.t,
      position: keyframe.position.slice(),
    })),
  };
}

/** Total length of the timeline in seconds (the last keyframe time). */
export function routeDuration(route) {
  if (!route || !Array.isArray(route.keyframes) || route.keyframes.length === 0) return 0;
  return route.keyframes[route.keyframes.length - 1].t;
}

/**
 * Linear translation at `time`. Times before the first keyframe hold the first
 * position, times after the last keyframe hold the last position.
 */
export function evaluateRoute(route, time) {
  const keyframes = route && Array.isArray(route.keyframes) ? route.keyframes : [];
  if (keyframes.length === 0) return [0, 0, 0];

  const first = keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (!Number.isFinite(time) || time <= first.t) return first.position.slice();
  if (time >= last.t) return last.position.slice();

  let index = 0;
  while (index < keyframes.length - 2 && keyframes[index + 1].t <= time) index += 1;

  const from = keyframes[index];
  const to = keyframes[index + 1];
  const alpha = (time - from.t) / (to.t - from.t);

  return [
    from.position[0] + (to.position[0] - from.position[0]) * alpha,
    from.position[1] + (to.position[1] - from.position[1]) * alpha,
    from.position[2] + (to.position[2] - from.position[2]) * alpha,
  ];
}

/** Which keyframe pair the given time falls into (used for the readout). */
export function segmentAt(route, time) {
  const keyframes = route && Array.isArray(route.keyframes) ? route.keyframes : [];
  if (keyframes.length === 0) return { kind: 'empty', index: 0, alpha: 0 };
  if (keyframes.length === 1) return { kind: 'single', index: 0, alpha: 0 };

  const last = keyframes.length - 1;
  if (time <= keyframes[0].t) return { kind: 'before', index: 0, alpha: 0 };
  if (time >= keyframes[last].t) return { kind: 'after', index: last, alpha: 1 };

  let index = 0;
  while (index < last - 1 && keyframes[index + 1].t <= time) index += 1;
  const from = keyframes[index];
  const to = keyframes[index + 1];
  return { kind: 'between', index, alpha: (time - from.t) / (to.t - from.t) };
}

/** Pretty JSON for the editor textarea (one keyframe per line). */
export function serializeRoute(route) {
  const keyframes = route && Array.isArray(route.keyframes) ? route.keyframes : [];
  if (keyframes.length === 0) return '{\n  "keyframes": []\n}';
  const lines = keyframes.map(
    (keyframe) =>
      `    { "t": ${keyframe.t}, "position": [${keyframe.position.join(', ')}] }`,
  );
  return `{\n  "keyframes": [\n${lines.join(',\n')}\n  ]\n}`;
}

export function describeRoute(route) {
  const keyframes = route && Array.isArray(route.keyframes) ? route.keyframes : [];
  return { keyframes: keyframes.length, duration: routeDuration(route) };
}

export function formatSeconds(value) {
  const number = Number.isFinite(value) ? value : 0;
  return number.toFixed(2);
}
