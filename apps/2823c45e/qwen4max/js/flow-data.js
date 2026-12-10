export const FLOW_DATA_URL = 'public/data/flow-rates.json';

export const TUBE_IDS = [
  'dedicated-link-1',
  'dedicated-link-2',
  'dedicated-link-3',
  'dedicated-route-4',
  'dedicated-route-5',
  'mobile-link-1',
  'mobile-link-2',
];

export const DEFAULT_FLOW_DATA = {
  version: 1,
  tubes: [
    { id: 'dedicated-link-1', rate: 1.32, initialOffset: 0 },
    { id: 'dedicated-link-2', rate: 1.2, initialOffset: 0.15 },
    { id: 'dedicated-link-3', rate: 1.14, initialOffset: 0.3 },
    { id: 'dedicated-route-4', rate: 1.32, initialOffset: 0.45 },
    { id: 'dedicated-route-5', rate: 1.2, initialOffset: 0.6 },
    { id: 'mobile-link-1', rate: 1.32, initialOffset: 0.1 },
    { id: 'mobile-link-2', rate: 1.2, initialOffset: 0.5 },
  ],
};

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateFlowData(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('flow data must be a JSON object');
  }
  if ('version' in raw && raw.version !== 1) {
    throw new Error(`unsupported flow data version: ${JSON.stringify(raw.version)}`);
  }
  if (!Array.isArray(raw.tubes) || raw.tubes.length === 0) {
    throw new Error('"tubes" must be a non-empty array');
  }

  const seen = new Set();
  const tubes = raw.tubes.map((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`tubes[${index}] must be an object`);
    }
    const { id, rate } = entry;
    const initialOffset = 'initialOffset' in entry ? entry.initialOffset : entry.offset;
    if (typeof id !== 'string' || id.length === 0) {
      throw new Error(`tubes[${index}] needs a non-empty string "id"`);
    }
    if (!TUBE_IDS.includes(id)) {
      throw new Error(`unknown tube id "${id}"`);
    }
    if (seen.has(id)) {
      throw new Error(`duplicate tube id "${id}"`);
    }
    if (!isFiniteNumber(rate) || rate < 0) {
      throw new Error(`tube "${id}" needs a finite "rate" >= 0`);
    }
    if (!isFiniteNumber(initialOffset)) {
      throw new Error(`tube "${id}" needs a finite "initialOffset"`);
    }
    seen.add(id);
    return { id, rate, initialOffset };
  });

  const missing = TUBE_IDS.filter((id) => !seen.has(id));
  if (missing.length > 0) {
    throw new Error(`missing tube entries: ${missing.join(', ')}`);
  }
  return { version: 1, tubes };
}

export async function loadFlowData(url = FLOW_DATA_URL) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while fetching ${url}`);
  }
  let raw;
  try {
    raw = await response.json();
  } catch {
    throw new Error('response is not valid JSON');
  }
  return validateFlowData(raw);
}
