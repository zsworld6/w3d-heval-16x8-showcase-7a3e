/**
 * Loading and validation for public/data/flow-rates.json.
 *
 * A configuration is accepted only when it describes every tube of the scene
 * exactly once, with a finite numeric `rate` and initial `offset` (the alias
 * `initialOffset` is also accepted). Anything else is rejected as a whole, so
 * a rejected reload can never partially reach the scene.
 */

const MAX_MAGNITUDE = 1e6;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function describe(entry) {
  if (entry.key !== null) return `tubes["${entry.key}"]`;
  return `tubes[${entry.index}]`;
}

function readNumber(entry, field, errors) {
  const value = entry.value[field];
  if (!isFiniteNumber(value)) {
    errors.push(`${describe(entry)} needs a finite number "${field}"`);
    return null;
  }
  if (Math.abs(value) > MAX_MAGNITUDE) {
    errors.push(`${describe(entry)} "${field}" must stay within ±${MAX_MAGNITUDE}`);
    return null;
  }
  return value;
}

function readOffset(entry, errors) {
  const hasOffset = 'offset' in entry.value;
  const hasInitial = 'initialOffset' in entry.value;
  if (!hasOffset && !hasInitial) {
    errors.push(`${describe(entry)} needs a finite number "offset"`);
    return null;
  }
  if (hasOffset && hasInitial) {
    const offset = readNumber(entry, 'offset', errors);
    const initial = readNumber(entry, 'initialOffset', errors);
    if (offset !== null && initial !== null && offset !== initial) {
      errors.push(`${describe(entry)} has conflicting "offset" and "initialOffset"`);
      return null;
    }
    return offset !== null ? offset : initial;
  }
  return readNumber(entry, hasOffset ? 'offset' : 'initialOffset', errors);
}

/**
 * @param {unknown} input parsed JSON payload
 * @param {readonly string[]} knownIds tube ids that exist in the scene
 * @returns {{ok: true, config: {tubes: Array<object>, meta: object}} | {ok: false, errors: string[]}}
 */
export function validateFlowConfig(input, knownIds) {
  const errors = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['the document root must be a JSON object'] };
  }

  const rawTubes = input.tubes;
  let entries;
  if (Array.isArray(rawTubes)) {
    entries = rawTubes.map((value, index) => ({ value, index, key: null }));
  } else if (isPlainObject(rawTubes)) {
    entries = Object.entries(rawTubes).map(([key, value]) => ({ value, index: null, key }));
  } else {
    return { ok: false, errors: ['"tubes" must be an array of tube objects'] };
  }

  if (entries.length === 0) {
    return { ok: false, errors: ['"tubes" must configure at least one tube'] };
  }

  const byId = new Map();
  for (const entry of entries) {
    if (!isPlainObject(entry.value)) {
      errors.push(`${describe(entry)} must be an object`);
      continue;
    }

    let id = entry.key;
    if (id === null) {
      id = entry.value.id;
    } else if ('id' in entry.value && entry.value.id !== id) {
      errors.push(`${describe(entry)} declares id "${entry.value.id}" which does not match its key`);
      continue;
    }

    if (typeof id !== 'string' || id.trim() === '') {
      errors.push(`${describe(entry)} needs a non-empty string "id"`);
      continue;
    }
    if (!knownIds.includes(id)) {
      errors.push(`${describe(entry)} refers to unknown tube "${id}"`);
      continue;
    }
    if (byId.has(id)) {
      errors.push(`tube "${id}" is configured more than once`);
      continue;
    }

    const rate = readNumber(entry, 'rate', errors);
    const offset = readOffset(entry, errors);
    if (rate === null || offset === null) continue;

    const label = typeof entry.value.label === 'string' && entry.value.label.trim() !== ''
      ? entry.value.label.trim()
      : id;
    byId.set(id, { id, label, rate, offset });
  }

  const missing = knownIds.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    errors.push(`missing configuration for ${missing.join(', ')}`);
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const meta = {};
  if (typeof input.version === 'number') meta.version = input.version;
  if (typeof input.description === 'string') meta.description = input.description;

  return {
    ok: true,
    config: {
      tubes: knownIds.map((id) => byId.get(id)),
      meta,
    },
  };
}

/**
 * Fetches and validates the flow configuration. Never throws: every failure is
 * reported as `{ ok: false, errors }` so callers can keep the current state.
 */
export async function fetchFlowConfig(url, knownIds) {
  let response;
  try {
    response = await fetch(url, { cache: 'no-store' });
  } catch (error) {
    return { ok: false, errors: [`request failed: ${error.message}`] };
  }

  if (!response.ok) {
    return { ok: false, errors: [`request failed with HTTP ${response.status}`] };
  }

  let text;
  try {
    text = await response.text();
  } catch (error) {
    return { ok: false, errors: [`response could not be read: ${error.message}`] };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`invalid JSON: ${error.message}`] };
  }

  return validateFlowConfig(parsed, knownIds);
}
