export const FLOW_DATA_PATH = 'data/flow-rates.json';

export const TUBE_IDS = Object.freeze([
  'zone1-tube-1',
  'zone1-tube-2',
  'zone1-tube-3',
  'zone1-tube-4',
  'zone1-tube-5',
  'zone2-tube-1',
  'zone2-tube-2',
]);

export const DEFAULT_FLOW_DATA = Object.freeze({
  schemaVersion: 1,
  tubes: Object.freeze([
    Object.freeze({ id: 'zone1-tube-1', rate: 1.32, initialOffset: 0.04 }),
    Object.freeze({ id: 'zone1-tube-2', rate: 1.2, initialOffset: 0.2 }),
    Object.freeze({ id: 'zone1-tube-3', rate: 1.14, initialOffset: 0.36 }),
    Object.freeze({ id: 'zone1-tube-4', rate: 1.32, initialOffset: 0.12 }),
    Object.freeze({ id: 'zone1-tube-5', rate: 1.2, initialOffset: 0.58 }),
    Object.freeze({ id: 'zone2-tube-1', rate: 1.32, initialOffset: 0 }),
    Object.freeze({ id: 'zone2-tube-2', rate: 1.2, initialOffset: 0.72 }),
  ]),
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateFlowData(raw, expectedIds = TUBE_IDS) {
  if (!isPlainObject(raw)) {
    throw new Error('Flow data must be a JSON object.');
  }

  if (typeof raw.schemaVersion !== 'undefined' && raw.schemaVersion !== 1) {
    throw new Error('Unsupported schemaVersion; expected 1.');
  }

  if (!Array.isArray(raw.tubes)) {
    throw new Error('Flow data must contain a "tubes" array.');
  }

  if (raw.tubes.length === 0) {
    throw new Error('The "tubes" array cannot be empty.');
  }

  const expected = new Set(expectedIds);
  const seen = new Set();
  const tubes = [];

  raw.tubes.forEach((entry, index) => {
    if (!isPlainObject(entry)) {
      throw new Error(`tubes[${index}] must be an object.`);
    }
    if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
      throw new Error(`tubes[${index}].id must be a non-empty string.`);
    }
    if (!expected.has(entry.id)) {
      throw new Error(`Unknown tube id "${entry.id}".`);
    }
    if (seen.has(entry.id)) {
      throw new Error(`Duplicate tube id "${entry.id}".`);
    }
    if (!isFiniteNumber(entry.rate) || entry.rate < 0) {
      throw new Error(`Tube "${entry.id}" rate must be a finite non-negative number.`);
    }
    if (!isFiniteNumber(entry.initialOffset)) {
      throw new Error(`Tube "${entry.id}" initialOffset must be a finite number.`);
    }

    seen.add(entry.id);
    tubes.push({
      id: entry.id,
      rate: entry.rate,
      initialOffset: entry.initialOffset,
    });
  });

  const missing = expectedIds.filter((id) => !seen.has(id));
  if (missing.length > 0) {
    throw new Error(`Missing tube configuration for: ${missing.join(', ')}.`);
  }

  return {
    schemaVersion: 1,
    tubes,
    byId: new Map(tubes.map((tube) => [tube.id, tube])),
  };
}

export async function fetchFlowData(url = FLOW_DATA_PATH) {
  const response = await fetch(new URL(`./public/${url.replace(/^\.?\//, '')}`, document.baseURI), {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Flow data request failed with HTTP ${response.status}.`);
  }

  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }

  return validateFlowData(parsed);
}
