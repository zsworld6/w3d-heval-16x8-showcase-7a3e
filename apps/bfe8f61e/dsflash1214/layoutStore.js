export const SCHEMA = 'gallery-snapshot/v1';

export const ROOM = Object.freeze({
  width: 10.4,
  depth: 8.4,
  height: 4.65,
  bounds: Object.freeze({
    minX: -4.8,
    maxX: 4.8,
    minZ: -3.8,
    maxZ: 3.8,
  }),
});

export const ELEMENT_ORDER = Object.freeze(['plinthPanelGroup', 'bench']);

export const ELEMENT_SPECS = Object.freeze({
  plinthPanelGroup: Object.freeze({
    id: 'plinthPanelGroup',
    name: 'Plinth / Panel Group',
    shortName: 'Plinth / Panel',
    type: 'group',
    footprint: Object.freeze({ halfX: 1.46, halfZ: 0.72 }),
    defaultState: Object.freeze({ x: -1.35, z: -1.1, rotation: 0, visible: true }),
  }),
  bench: Object.freeze({
    id: 'bench',
    name: 'Gallery Bench',
    shortName: 'Bench',
    type: 'bench',
    footprint: Object.freeze({ halfX: 1.4, halfZ: 0.48 }),
    defaultState: Object.freeze({ x: 1.55, z: 1, rotation: -16, visible: true }),
  }),
});

const ROOM_HIERARCHY = Object.freeze({
  id: 'galleryRoom',
  type: 'room',
  children: [
    { id: 'floor', type: 'floor', children: [] },
    {
      id: 'rearWalls',
      type: 'walls',
      children: [
        { id: 'backWall', type: 'wall', children: [] },
        { id: 'leftWall', type: 'wall', children: [] },
        { id: 'rightWall', type: 'wall', children: [] },
      ],
    },
  ],
});

const ELEMENT_HIERARCHY = Object.freeze({
  plinthPanelGroup: [
    {
      id: 'plinthGroup',
      type: 'plinthGroup',
      children: [
        { id: 'plinthStep', type: 'plinthStep', children: [] },
        { id: 'plinthBody', type: 'plinth', children: [] },
        { id: 'plinthCap', type: 'plinthCap', children: [] },
        { id: 'plinthPlaque', type: 'plaque', children: [] },
      ],
    },
    {
      id: 'panelGroup',
      type: 'panelGroup',
      children: [
        {
          id: 'mainPanel',
          type: 'panel',
          children: [
            { id: 'mainPanelFrame', type: 'panelFrame', children: [] },
            { id: 'mainPanelArtwork', type: 'panelArtwork', children: [] },
          ],
        },
        {
          id: 'companionPanel',
          type: 'panel',
          children: [
            { id: 'companionBase', type: 'panelBase', children: [] },
            { id: 'companionFrame', type: 'panelFrame', children: [] },
            { id: 'companionArtwork', type: 'panelArtwork', children: [] },
          ],
        },
      ],
    },
  ],
  bench: [
    {
      id: 'benchFrame',
      type: 'benchFrame',
      children: [
        { id: 'benchSeat', type: 'seat', children: [] },
        { id: 'benchApron', type: 'apron', children: [] },
        {
          id: 'benchLegs',
          type: 'legs',
          children: [
            { id: 'legFrontLeft', type: 'leg', children: [] },
            { id: 'legFrontRight', type: 'leg', children: [] },
            { id: 'legBackLeft', type: 'leg', children: [] },
            { id: 'legBackRight', type: 'leg', children: [] },
          ],
        },
      ],
    },
    {
      id: 'benchCushions',
      type: 'cushions',
      children: [
        { id: 'leftCushion', type: 'cushion', children: [] },
        { id: 'rightCushion', type: 'cushion', children: [] },
        { id: 'accentCushion', type: 'accentCushion', children: [] },
      ],
    },
  ],
});

export const REVISIONS_STORAGE_KEY = 'gallery-snapshot:revisions:v1';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function roundValue(value, places = 3) {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function cleanNumber(value) {
  return Number(roundValue(value, 2).toFixed(2));
}

function cloneHierarchy(node) {
  return {
    id: node.id,
    type: node.type,
    children: (node.children || []).map(cloneHierarchy),
  };
}

export function createDefaultState() {
  const state = {};
  for (const id of ELEMENT_ORDER) {
    const { defaultState } = ELEMENT_SPECS[id];
    state[id] = { ...defaultState };
  }
  return state;
}

export function cloneState(state) {
  const clone = {};
  for (const id of ELEMENT_ORDER) {
    const item = state[id];
    clone[id] = {
      x: item.x,
      z: item.z,
      rotation: item.rotation,
      visible: item.visible,
    };
  }
  return clone;
}

export function isDefaultState(state) {
  return ELEMENT_ORDER.every((id) => {
    const current = state[id];
    const initial = ELEMENT_SPECS[id].defaultState;
    return (
      Math.abs(current.x - initial.x) < 1e-9 &&
      Math.abs(current.z - initial.z) < 1e-9 &&
      Math.abs(current.rotation - initial.rotation) < 1e-9 &&
      current.visible === initial.visible
    );
  });
}

export function rotatedHalfExtents(elementId, rotationDegrees) {
  const { footprint } = ELEMENT_SPECS[elementId];
  const radians = (rotationDegrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    x: footprint.halfX * cos + footprint.halfZ * sin,
    z: footprint.halfX * sin + footprint.halfZ * cos,
  };
}

export function getAllowedRange(elementId, axis, rotationDegrees) {
  const extents = rotatedHalfExtents(elementId, rotationDegrees);
  const inwardMin = (value) => Math.ceil((value - 1e-9) * 100) / 100;
  const inwardMax = (value) => Math.floor((value + 1e-9) * 100) / 100;
  if (axis === 'x') {
    return {
      min: inwardMin(ROOM.bounds.minX + extents.x),
      max: inwardMax(ROOM.bounds.maxX - extents.x),
    };
  }
  return {
    min: inwardMin(ROOM.bounds.minZ + extents.z),
    max: inwardMax(ROOM.bounds.maxZ - extents.z),
  };
}

export function formatMeters(value) {
  const rounded = cleanNumber(value);
  return rounded < 0 ? `-${Math.abs(rounded).toFixed(2)}` : rounded.toFixed(2);
}

export function formatDegrees(value) {
  return String(cleanNumber(value));
}

export function validateElementState(elementId, raw) {
  const spec = ELEMENT_SPECS[elementId];
  if (!spec) {
    return { ok: false, error: `Unknown element "${elementId}".` };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: `${spec.name} must be an object.` };
  }
  if (!isFiniteNumber(raw.x)) {
    return { ok: false, error: `${spec.name} X position must be a finite number.`, field: 'x' };
  }
  if (!isFiniteNumber(raw.z)) {
    return { ok: false, error: `${spec.name} Z position must be a finite number.`, field: 'z' };
  }
  if (!isFiniteNumber(raw.rotation)) {
    return { ok: false, error: `${spec.name} rotation must be a finite number.`, field: 'rotation' };
  }
  if (raw.rotation < -180 || raw.rotation > 180) {
    return {
      ok: false,
      error: `${spec.name} rotation must be between -180 and 180 degrees.`,
      field: 'rotation',
    };
  }
  if (typeof raw.visible !== 'boolean') {
    return { ok: false, error: `${spec.name} visibility must be a boolean.`, field: 'visible' };
  }

  const xRange = getAllowedRange(elementId, 'x', raw.rotation);
  if (raw.x < xRange.min - 1e-6 || raw.x > xRange.max + 1e-6) {
    return {
      ok: false,
      error: `${spec.name} X must stay between ${formatMeters(xRange.min)} and ${formatMeters(xRange.max)} m inside the room.`,
      field: 'x',
      range: xRange,
    };
  }

  const zRange = getAllowedRange(elementId, 'z', raw.rotation);
  if (raw.z < zRange.min - 1e-6 || raw.z > zRange.max + 1e-6) {
    return {
      ok: false,
      error: `${spec.name} Z must stay between ${formatMeters(zRange.min)} and ${formatMeters(zRange.max)} m inside the room.`,
      field: 'z',
      range: zRange,
    };
  }

  return {
    ok: true,
    state: {
      x: raw.x,
      z: raw.z,
      rotation: raw.rotation,
      visible: raw.visible,
    },
  };
}

export function validateCandidate(elementId, state, patch) {
  const current = state[elementId];
  if (!current) {
    return { ok: false, error: `Unknown element "${elementId}".` };
  }
  const candidate = { ...current, ...patch };
  return validateElementState(elementId, candidate);
}

export function validateState(rawState) {
  if (!isPlainObject(rawState)) {
    return { ok: false, error: 'The layout state must be an object.' };
  }
  const keys = Object.keys(rawState);
  if (keys.length !== ELEMENT_ORDER.length) {
    return { ok: false, error: 'The layout state must contain exactly the two layout elements.' };
  }
  const normalized = {};
  for (const id of ELEMENT_ORDER) {
    if (!Object.prototype.hasOwnProperty.call(rawState, id)) {
      return { ok: false, error: `The layout state is missing "${id}".` };
    }
    const result = validateElementState(id, rawState[id]);
    if (!result.ok) {
      return result;
    }
    normalized[id] = result.state;
  }
  return { ok: true, state: normalized };
}

function validateHierarchy(node, expected, path) {
  if (!isPlainObject(node)) {
    return `${path} must be an object.`;
  }
  if (typeof node.id !== 'string' || node.id.length === 0) {
    return `${path}.id must be a non-empty string.`;
  }
  if (node.id !== expected.id) {
    return `${path}.id must be "${expected.id}".`;
  }
  if (typeof node.type !== 'string' || node.type.length === 0) {
    return `${path}.type must be a non-empty string.`;
  }
  if (node.type !== expected.type) {
    return `${path}.type must be "${expected.type}" for "${expected.id}".`;
  }
  if (!Array.isArray(node.children)) {
    return `${path}.children must be an array.`;
  }
  if (node.children.length !== expected.children.length) {
    return `${path}.children must contain exactly ${expected.children.length} node${expected.children.length === 1 ? '' : 's'}.`;
  }

  const byId = new Map();
  for (let index = 0; index < node.children.length; index += 1) {
    const child = node.children[index];
    if (!isPlainObject(child) || typeof child.id !== 'string') {
      return `${path}.children[${index}] must be an object with a string id.`;
    }
    if (byId.has(child.id)) {
      return `${path}.children contains duplicate id "${child.id}".`;
    }
    byId.set(child.id, child);
  }

  const expectedIds = new Set(expected.children.map((child) => child.id));
  for (const childId of byId.keys()) {
    if (!expectedIds.has(childId)) {
      return `${path}.children contains unexpected node "${childId}".`;
    }
  }

  for (const expectedChild of expected.children) {
    if (!byId.has(expectedChild.id)) {
      return `${path}.children is missing required node "${expectedChild.id}".`;
    }
    const childError = validateHierarchy(
      byId.get(expectedChild.id),
      expectedChild,
      `${path}.children.${expectedChild.id}`,
    );
    if (childError) {
      return childError;
    }
  }
  return null;
}

function validateRoom(room) {
  if (!isPlainObject(room)) {
    return 'room must be an object.';
  }
  if (!isPlainObject(room.bounds)) {
    return 'room.bounds must be an object.';
  }
  for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
    if (!isFiniteNumber(room.bounds[key])) {
      return `room.bounds.${key} must be a finite number.`;
    }
    if (Math.abs(room.bounds[key] - ROOM.bounds[key]) > 1e-9) {
      return `room.bounds.${key} must match the studio room bounds (${ROOM.bounds[key]}).`;
    }
  }
  const hierarchyError = validateHierarchy(room, ROOM_HIERARCHY, 'room');
  if (hierarchyError) {
    return hierarchyError;
  }
  return null;
}

export function validateLayoutDocument(document) {
  if (!isPlainObject(document)) {
    return { ok: false, error: 'The imported JSON must be an object.' };
  }
  if (document.schema !== SCHEMA) {
    return { ok: false, error: `Unsupported layout schema. Expected "${SCHEMA}".` };
  }

  const roomError = validateRoom(document.room);
  if (roomError) {
    return { ok: false, error: roomError };
  }

  if (!Array.isArray(document.elements)) {
    return { ok: false, error: 'elements must be an array.' };
  }
  if (document.elements.length !== ELEMENT_ORDER.length) {
    return { ok: false, error: 'elements must contain exactly the two top-level layout objects.' };
  }

  const byId = new Map();
  for (let index = 0; index < document.elements.length; index += 1) {
    const element = document.elements[index];
    if (!isPlainObject(element)) {
      return { ok: false, error: `elements[${index}] must be an object.` };
    }
    if (typeof element.id !== 'string' || element.id.length === 0) {
      return { ok: false, error: `elements[${index}].id must be a non-empty string.` };
    }
    if (!Object.prototype.hasOwnProperty.call(ELEMENT_SPECS, element.id)) {
      return { ok: false, error: `Unexpected top-level element "${element.id}".` };
    }
    if (byId.has(element.id)) {
      return { ok: false, error: `Duplicate top-level element "${element.id}".` };
    }
    byId.set(element.id, element);
  }

  const state = {};
  for (const id of ELEMENT_ORDER) {
    const spec = ELEMENT_SPECS[id];
    const element = byId.get(id);
    if (!element) {
      return { ok: false, error: `Missing required top-level element "${id}".` };
    }
    if (typeof element.name !== 'string' || element.name.trim().length === 0) {
      return { ok: false, error: `Element "${id}" must have a non-empty string name.` };
    }
    if (typeof element.type !== 'string' || element.type !== spec.type) {
      return { ok: false, error: `Element "${id}" must have type "${spec.type}".` };
    }
    if (!Array.isArray(element.children)) {
      return { ok: false, error: `Element "${id}".children must be an array.` };
    }

    if (isPlainObject(element.footprint)) {
      if (!isFiniteNumber(element.footprint.halfX) || !isFiniteNumber(element.footprint.halfZ)) {
        return { ok: false, error: `Element "${id}".footprint must contain numeric halfX and halfZ values.` };
      }
      if (
        Math.abs(element.footprint.halfX - spec.footprint.halfX) > 1e-9 ||
        Math.abs(element.footprint.halfZ - spec.footprint.halfZ) > 1e-9
      ) {
        return { ok: false, error: `Element "${id}".footprint does not match the studio geometry.` };
      }
    } else if (element.footprint !== undefined) {
      return { ok: false, error: `Element "${id}".footprint must be an object when provided.` };
    }

    const elementStateResult = validateElementState(id, element);
    if (!elementStateResult.ok) {
      return elementStateResult;
    }

    const expectedChildren = ELEMENT_HIERARCHY[id];
    const childrenContainer = { id, type: spec.type, children: element.children };
    const hierarchyError = validateHierarchy(
      childrenContainer,
      { id, type: spec.type, children: expectedChildren },
      `elements.${id}`,
    );
    if (hierarchyError) {
      return { ok: false, error: hierarchyError };
    }

    state[id] = elementStateResult.state;
  }

  return { ok: true, state };
}

export function parseAndValidateImport(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return { ok: false, error: 'The selected file is empty.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return { ok: false, error: 'The selected file is not valid JSON.' };
  }
  return validateLayoutDocument(parsed);
}

export function createExportDocument(state, date = new Date()) {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return {
    schema: SCHEMA,
    version: 1,
    exportedAt: safeDate.toISOString(),
    units: 'meters',
    room: {
      id: ROOM_HIERARCHY.id,
      type: ROOM_HIERARCHY.type,
      dimensions: {
        width: ROOM.width,
        depth: ROOM.depth,
        height: ROOM.height,
      },
      bounds: { ...ROOM.bounds },
      children: ROOM_HIERARCHY.children.map(cloneHierarchy),
    },
    elements: ELEMENT_ORDER.map((id) => {
      const spec = ELEMENT_SPECS[id];
      const item = state[id];
      return {
        id,
        name: spec.name,
        type: spec.type,
        x: roundValue(item.x),
        z: roundValue(item.z),
        rotation: roundValue(item.rotation),
        visible: item.visible,
        footprint: { ...spec.footprint },
        children: ELEMENT_HIERARCHY[id].map(cloneHierarchy),
      };
    }),
  };
}

export function serializeExportDocument(state, date) {
  return JSON.stringify(createExportDocument(state, date), null, 2);
}

function normalizeStoredRevision(raw) {
  if (!isPlainObject(raw)) {
    return null;
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0) {
    return null;
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return null;
  }
  const stateResult = validateState(raw.state);
  if (!stateResult.ok) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name.trim().slice(0, 32),
    savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : new Date(0).toISOString(),
    state: stateResult.state,
  };
}

function resolveStorage(storage) {
  try {
    return storage ?? globalThis.localStorage ?? null;
  } catch (error) {
    return null;
  }
}

export function readStoredRevisions(storage) {
  const target = resolveStorage(storage);
  if (!target) {
    return [];
  }
  try {
    const raw = target.getItem(REVISIONS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map(normalizeStoredRevision)
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } catch (error) {
    return [];
  }
}

export function writeStoredRevisions(revisions, storage) {
  const target = resolveStorage(storage);
  if (!target) {
    return { ok: false, error: 'Local storage is unavailable in this browser.' };
  }
  try {
    target.setItem(REVISIONS_STORAGE_KEY, JSON.stringify(revisions));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: 'Local storage is full or unavailable.' };
  }
}
