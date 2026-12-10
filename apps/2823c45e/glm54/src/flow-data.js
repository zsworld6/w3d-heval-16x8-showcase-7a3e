export const FLOW_DATA_URL = './public/data/flow-rates.json';
export const TUBE_IDS = [
  'dedicated-1',
  'dedicated-2',
  'dedicated-3',
  'dedicated-4',
  'dedicated-5',
  'mobile-1',
  'mobile-2',
];

export class FlowDataError extends Error {
  constructor(message, path) {
    super(path ? `${message} (${path})` : message);
    this.name = 'FlowDataError';
    this.path = path;
  }
}

function assertObject(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new FlowDataError('Expected an object', path);
  }
}

function assertFiniteNumber(value, path, { min = 0, max = Number.POSITIVE_INFINITY } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new FlowDataError(`Expected a finite number from ${min} to ${max}`, path);
  }
}

export function normalizeFlowData(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new FlowDataError('Flow data must be a JSON object', 'root');
  }

  if (input.schemaVersion !== 1) {
    throw new FlowDataError('Unsupported schemaVersion; expected 1', 'schemaVersion');
  }

  if (!Array.isArray(input.tubes) || input.tubes.length !== TUBE_IDS.length) {
    throw new FlowDataError(`tubes must contain exactly ${TUBE_IDS.length} entries`, 'tubes');
  }

  const seenIds = new Set();
  const tubesById = new Map();

  input.tubes.forEach((entry, index) => {
    const path = `tubes[${index}]`;
    assertObject(entry, path);

    if (typeof entry.id !== 'string' || !TUBE_IDS.includes(entry.id)) {
      throw new FlowDataError('Unknown tube id', `${path}.id`);
    }
    if (seenIds.has(entry.id)) {
      throw new FlowDataError('Duplicate tube id', `${path}.id`);
    }
    seenIds.add(entry.id);

    if (typeof entry.label !== 'string' || entry.label.trim().length === 0 || entry.label.length > 64) {
      throw new FlowDataError('Expected a non-empty label up to 64 characters', `${path}.label`);
    }

    assertFiniteNumber(entry.rate, `${path}.rate`, { min: 0, max: 5 });
    assertFiniteNumber(entry.initialOffset, `${path}.initialOffset`, { min: 0, max: 1 });

    tubesById.set(entry.id, {
      id: entry.id,
      rate: entry.rate,
      initialOffset: entry.initialOffset,
      label: entry.label.trim(),
    });
  });

  const missing = TUBE_IDS.filter((id) => !tubesById.has(id));
  if (missing.length > 0) {
    throw new FlowDataError(`Missing tube ids: ${missing.join(', ')}`, 'tubes');
  }

  return {
    schemaVersion: 1,
    tubes: TUBE_IDS.map((id) => tubesById.get(id)),
  };
}

export async function fetchFlowData(url = FLOW_DATA_URL, { fetcher = globalThis.fetch, disableCache = false } = {}) {
  let response;
  try {
    response = await fetcher(url, {
      headers: disableCache ? { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } : {},
      cache: disableCache ? 'no-store' : 'default',
    });
  } catch (error) {
    throw new FlowDataError(`Unable to load flow data: ${error.message}`, url);
  }

  if (!response.ok) {
    throw new FlowDataError(`Unable to load flow data (HTTP ${response.status})`, url);
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new FlowDataError(`Invalid JSON: ${error.message}`, url);
  }

  return normalizeFlowData(payload);
}
