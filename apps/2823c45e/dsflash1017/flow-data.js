export const TUBE_IDS = Object.freeze([
  'line-1',
  'line-2',
  'line-3',
  'line-4',
  'line-5',
  'mobile-1',
  'mobile-2',
]);

const DEFAULT_RATES = {
  'line-1': 1.32,
  'line-2': 1.2,
  'line-3': 1.14,
  'line-4': 1.32,
  'line-5': 1.2,
  'mobile-1': 1.32,
  'mobile-2': 1.2,
};

export function createDefaultFlowData() {
  return {
    version: 1,
    tubes: TUBE_IDS.map((id, index) => ({
      id,
      rate: DEFAULT_RATES[id],
      initialOffset: index * 0.17,
    })),
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

export function normalizeFlowData(value) {
  if (!isPlainObject(value)) {
    throw new Error('Flow data must be a JSON object.');
  }

  if (value.version !== undefined && value.version !== 1) {
    throw new Error(`Unsupported flow data version: ${value.version}.`);
  }

  let entries;
  if (Array.isArray(value.tubes)) {
    entries = value.tubes;
  } else if (isPlainObject(value.tubes)) {
    entries = Object.entries(value.tubes).map(([id, entry]) => {
      if (!isPlainObject(entry)) {
        throw new Error(`Tube "${id}" must be an object.`);
      }
      return { id, ...entry };
    });
  } else {
    throw new Error('Flow data must contain a "tubes" array.');
  }

  if (entries.length !== TUBE_IDS.length) {
    throw new Error(`Flow data must define exactly ${TUBE_IDS.length} tubes.`);
  }

  const byId = new Map();
  for (const entry of entries) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string') {
      throw new Error('Every tube entry needs a string id.');
    }
    if (!TUBE_IDS.includes(entry.id)) {
      throw new Error(`Unknown tube id: ${entry.id}.`);
    }
    if (byId.has(entry.id)) {
      throw new Error(`Duplicate tube id: ${entry.id}.`);
    }

    const rate = readFiniteNumber(entry.rate, `${entry.id}.rate`);
    const initialOffset = readFiniteNumber(
      entry.initialOffset ?? entry.offset,
      `${entry.id}.initialOffset`
    );
    if (rate < 0) {
      throw new Error(`${entry.id}.rate must be zero or greater.`);
    }

    byId.set(entry.id, { id: entry.id, rate, initialOffset });
  }

  const missing = TUBE_IDS.filter((id) => !byId.has(id));
  if (missing.length) {
    throw new Error(`Missing tube data: ${missing.join(', ')}.`);
  }

  return {
    version: 1,
    tubes: TUBE_IDS.map((id) => byId.get(id)),
  };
}

export async function loadFlowData(url) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Could not load flow data (HTTP ${response.status}).`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('Flow data is not valid JSON.');
  }

  return normalizeFlowData(data);
}
