export const SNAPSHOT_FORMAT = 'exhibit-layout-snapshot';
export const SNAPSHOT_VERSION = 1;
export const SCENE_ID = 'gallery-room';
export const ROOM = Object.freeze({ minX: -5, maxX: 5, minZ: -4, maxZ: 4 });
export const ROTATION_RANGE = Object.freeze({ min: -180, max: 180 });
export const BOUNDS_EPSILON = 1e-6;
export const FIXED_TOLERANCE = 1e-9;
export const REVISION_NAME_LIMIT = 48;

const mesh = (id, geometry) => ({ id, type: 'mesh', geometry });
const group = (id, children) => ({ id, type: 'group', children });

export const ELEMENTS = Object.freeze([
  Object.freeze({
    id: 'floor',
    label: 'Floor',
    fixed: true,
    nested: 'Floor slab, ground',
    footprint: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -4.2, maxZ: 4.2 }),
    ...group('floor', [mesh('floorSlab', 'box'), mesh('ground', 'circle')]),
  }),
  Object.freeze({
    id: 'rearWalls',
    label: 'Rear walls',
    fixed: true,
    nested: 'Back, left, right walls; 5 artworks',
    footprint: Object.freeze({ minX: -5.2, maxX: 5.2, minZ: -4.2, maxZ: -0.6 }),
    ...group('rearWalls', [
      mesh('backWall', 'box'),
      mesh('leftWall', 'box'),
      mesh('rightWall', 'box'),
      mesh('artBackLeft', 'box'),
      mesh('artBackCenter', 'box'),
      mesh('artBackRight', 'box'),
      mesh('artSideLeft', 'box'),
      mesh('artSideRight', 'box'),
    ]),
  }),
  Object.freeze({
    id: 'exhibit',
    label: 'Plinth / panel group',
    fixed: false,
    nested: 'Plinth · panel → board, foot',
    footprint: Object.freeze({ minX: -0.85, maxX: 0.85, minZ: -0.5, maxZ: 0.5 }),
    ...group('exhibit', [
      mesh('plinth', 'box'),
      group('panel', [mesh('panelBoard', 'box'), mesh('panelFoot', 'box')]),
    ]),
  }),
  Object.freeze({
    id: 'bench',
    label: 'Bench',
    fixed: false,
    nested: 'Seat · left leg · right leg',
    footprint: Object.freeze({ minX: -1.2, maxX: 1.2, minZ: -0.33, maxZ: 0.33 }),
    ...group('bench', [
      mesh('benchSeat', 'box'),
      mesh('benchLegLeft', 'box'),
      mesh('benchLegRight', 'box'),
    ]),
  }),
]);

export const ELEMENT_BY_ID = Object.freeze(
  Object.fromEntries(ELEMENTS.map((element) => [element.id, element])),
);

export const DEFAULT_LAYOUT = Object.freeze({
  floor: Object.freeze({ x: 0, z: 0, rotation: 0, visible: true }),
  rearWalls: Object.freeze({ x: 0, z: 0, rotation: 0, visible: true }),
  exhibit: Object.freeze({ x: -2.1, z: -1.6, rotation: 0, visible: true }),
  bench: Object.freeze({ x: 1.2, z: 0.2, rotation: 0, visible: true }),
});

const LAYOUT_KEYS = Object.freeze(['x', 'z', 'rotation', 'visible']);
const TRANSFORM_KEYS = Object.freeze(['x', 'z', 'rotationY']);
const ROOM_KEYS = Object.freeze(['minX', 'maxX', 'minZ', 'maxZ']);
const SNAPSHOT_KEYS = Object.freeze(['format', 'version', 'name', 'exportedAt', 'units', 'room', 'scene']);
const SCENE_KEYS = Object.freeze(['id', 'type', 'children']);

export function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function describeValue(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  switch (typeof value) {
    case 'string': {
      const shown = value.length > 24 ? `${value.slice(0, 24)}…` : value;
      return `a string (${JSON.stringify(shown)})`;
    }
    case 'number':
      return Number.isFinite(value) ? `the number ${value}` : `the non-finite number ${String(value)}`;
    case 'boolean':
      return `the boolean ${value}`;
    case 'undefined':
      return 'nothing';
    default:
      return `a ${typeof value}`;
  }
}

export function roundTo(value, decimals) {
  return Number(value.toFixed(decimals));
}

export function formatNumber(value, decimals = 2) {
  return String(Number(value.toFixed(decimals)));
}

function floorTo(value, decimals) {
  const scale = 10 ** decimals;
  return Math.floor(value * scale + 1e-9) / scale;
}

function ceilTo(value, decimals) {
  const scale = 10 ** decimals;
  return Math.ceil(value * scale - 1e-9) / scale;
}

export function cloneLayout(layout) {
  const copy = {};
  for (const element of ELEMENTS) copy[element.id] = { ...layout[element.id] };
  return copy;
}

export function layoutsEqual(a, b) {
  return ELEMENTS.every((element) =>
    LAYOUT_KEYS.every((key) => a[element.id]?.[key] === b[element.id]?.[key]),
  );
}

export function footprintAt(element, x, z, rotation) {
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const { minX, maxX, minZ, maxZ } = element.footprint;
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  const halfX = (maxX - minX) / 2;
  const halfZ = (maxZ - minZ) / 2;
  const worldCentreX = x + centreX * cos + centreZ * sin;
  const worldCentreZ = z - centreX * sin + centreZ * cos;
  const extentX = Math.abs(cos) * halfX + Math.abs(sin) * halfZ;
  const extentZ = Math.abs(sin) * halfX + Math.abs(cos) * halfZ;
  return {
    minX: worldCentreX - extentX,
    maxX: worldCentreX + extentX,
    minZ: worldCentreZ - extentZ,
    maxZ: worldCentreZ + extentZ,
  };
}

export function allowedRange(element, rotation) {
  const at = footprintAt(element, 0, 0, rotation);
  return {
    minX: ROOM.minX - at.minX,
    maxX: ROOM.maxX - at.maxX,
    minZ: ROOM.minZ - at.minZ,
    maxZ: ROOM.maxZ - at.maxZ,
  };
}

export function describeRange(range) {
  return `x ${formatNumber(ceilTo(range.minX, 2))} … ${formatNumber(floorTo(range.maxX, 2))} m and z ${formatNumber(ceilTo(range.minZ, 2))} … ${formatNumber(floorTo(range.maxZ, 2))} m`;
}

function issue(category, path, message) {
  return { category, path, message };
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function checkElementTypes(element, value, path) {
  const issues = [];
  if (!isPlainObject(value)) {
    issues.push(issue('hierarchy', path, `${element.label} is missing or is not an object.`));
    return issues;
  }
  for (const key of Object.keys(value)) {
    if (!LAYOUT_KEYS.includes(key)) {
      issues.push(issue('hierarchy', `${path}.${key}`, `Unexpected property "${key}" on ${element.label}.`));
    }
  }
  for (const key of LAYOUT_KEYS) {
    if (!(key in value)) {
      issues.push(issue('hierarchy', `${path}.${key}`, `${element.label} is missing "${key}".`));
    }
  }
  for (const key of ['x', 'z', 'rotation']) {
    if (key in value && !isFiniteNumber(value[key])) {
      issues.push(
        issue('type', `${path}.${key}`, `${element.label} "${key}" must be a finite number, not ${describeValue(value[key])}.`),
      );
    }
  }
  if ('visible' in value && typeof value.visible !== 'boolean') {
    issues.push(
      issue('type', `${path}.visible`, `${element.label} "visible" must be true or false, not ${describeValue(value.visible)}.`),
    );
  }
  return issues;
}

export function checkElementBounds(element, value, path) {
  const issues = [];
  const { x, z, rotation } = value;
  if (rotation < ROTATION_RANGE.min || rotation > ROTATION_RANGE.max) {
    issues.push(
      issue(
        'bounds',
        `${path}.rotation`,
        `${element.label} rotation ${formatNumber(rotation)}° is outside the ${ROTATION_RANGE.min}° … ${ROTATION_RANGE.max}° range.`,
      ),
    );
    return issues;
  }
  if (element.fixed) {
    const base = DEFAULT_LAYOUT[element.id];
    if (
      Math.abs(x - base.x) > FIXED_TOLERANCE ||
      Math.abs(z - base.z) > FIXED_TOLERANCE ||
      Math.abs(rotation - base.rotation) > FIXED_TOLERANCE
    ) {
      issues.push(
        issue(
          'bounds',
          path,
          `${element.label} is part of the fixed room shell and must stay at x ${formatNumber(base.x)} m, z ${formatNumber(base.z)} m, rotation ${formatNumber(base.rotation)}°.`,
        ),
      );
    }
    return issues;
  }
  const extent = footprintAt(element, x, z, rotation);
  const outside =
    extent.minX < ROOM.minX - BOUNDS_EPSILON ||
    extent.maxX > ROOM.maxX + BOUNDS_EPSILON ||
    extent.minZ < ROOM.minZ - BOUNDS_EPSILON ||
    extent.maxZ > ROOM.maxZ + BOUNDS_EPSILON;
  if (outside) {
    issues.push(
      issue(
        'bounds',
        path,
        `${element.label} at x ${formatNumber(x)} m, z ${formatNumber(z)} m, ${formatNumber(rotation)}° would leave the room. At this rotation it fits within ${describeRange(allowedRange(element, rotation))}.`,
      ),
    );
  }
  return issues;
}

export function validateElement(element, value, path = `layout.${element.id}`) {
  const typeIssues = checkElementTypes(element, value, path);
  if (typeIssues.length > 0) return typeIssues;
  return checkElementBounds(element, value, path);
}

export function validateLayout(layout, options = {}) {
  const issues = [];
  const pathFor = options.pathFor || ((id) => `layout.${id}`);
  if (!isPlainObject(layout)) {
    issues.push(issue('hierarchy', 'layout', `The layout must be an object, not ${describeValue(layout)}.`));
    return { ok: false, issues, layout: null };
  }
  for (const key of Object.keys(layout)) {
    if (!Object.prototype.hasOwnProperty.call(ELEMENT_BY_ID, key)) {
      issues.push(issue('hierarchy', `layout.${key}`, `Unknown element "${key}".`));
    }
  }
  for (const element of ELEMENTS) {
    issues.push(...validateElement(element, layout[element.id], pathFor(element.id)));
  }
  return {
    ok: issues.length === 0,
    issues,
    layout: issues.length === 0 ? cloneLayout(layout) : null,
  };
}

export function validatePatch(elementId, layout, patch) {
  const element = ELEMENT_BY_ID[elementId];
  const candidate = { ...layout[elementId], ...patch };
  const issues = validateElement(element, candidate);
  return { ok: issues.length === 0, issues, value: issues.length === 0 ? candidate : null };
}

function describeNode(spec, isTop) {
  const node = { id: spec.id };
  if (isTop) node.label = spec.label;
  node.type = spec.type;
  if (spec.type === 'mesh') node.geometry = spec.geometry;
  if (isTop) {
    node.visible = true;
    node.transform = { x: 0, z: 0, rotationY: 0 };
  }
  if (spec.type === 'group') node.children = spec.children.map((child) => describeNode(child, false));
  return node;
}

export function buildSnapshot(layout, meta = {}) {
  const snapshot = { format: SNAPSHOT_FORMAT, version: SNAPSHOT_VERSION };
  if (typeof meta.name === 'string' && meta.name.trim() !== '') snapshot.name = meta.name.trim();
  snapshot.exportedAt = typeof meta.exportedAt === 'string' ? meta.exportedAt : new Date().toISOString();
  snapshot.units = { length: 'm', angle: 'deg' };
  snapshot.room = { ...ROOM };
  snapshot.scene = {
    id: SCENE_ID,
    type: 'scene',
    children: ELEMENTS.map((element) => {
      const node = describeNode(element, true);
      const value = layout[element.id];
      node.visible = value.visible;
      node.transform = { x: value.x, z: value.z, rotationY: value.rotation };
      return node;
    }),
  };
  return snapshot;
}

function findOwner(nodeId) {
  for (const element of ELEMENTS) {
    const stack = [...(element.children || [])];
    while (stack.length > 0) {
      const node = stack.pop();
      if (node.id === nodeId) return element;
      if (node.children) stack.push(...node.children);
    }
  }
  return null;
}

function rejectUnexpectedKeys(issues, node, allowed, path) {
  for (const key of Object.keys(node)) {
    if (!allowed.includes(key)) {
      issues.push(issue('hierarchy', `${path}.${key}`, `Unexpected property "${key}".`));
    }
  }
}

export function parseSnapshot(text) {
  const issues = [];
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: [issue('format', '$', `Not valid JSON: ${error.message}`)],
      layout: null,
      name: '',
    };
  }
  if (!isPlainObject(data)) {
    return {
      ok: false,
      issues: [issue('format', '$', `The snapshot must be a JSON object, not ${describeValue(data)}.`)],
      layout: null,
      name: '',
    };
  }
  rejectUnexpectedKeys(issues, data, SNAPSHOT_KEYS, '$');

  if (data.format !== SNAPSHOT_FORMAT) {
    issues.push(issue('format', '$.format', `Expected "format": "${SNAPSHOT_FORMAT}", received ${describeValue(data.format)}.`));
  }
  if (!Number.isInteger(data.version)) {
    issues.push(issue('type', '$.version', `"version" must be the integer ${SNAPSHOT_VERSION}, not ${describeValue(data.version)}.`));
  } else if (data.version !== SNAPSHOT_VERSION) {
    issues.push(issue('format', '$.version', `Unsupported snapshot version ${data.version}; this studio reads version ${SNAPSHOT_VERSION}.`));
  }
  if ('name' in data && typeof data.name !== 'string') {
    issues.push(issue('type', '$.name', `"name" must be a string, not ${describeValue(data.name)}.`));
  }
  if ('exportedAt' in data && typeof data.exportedAt !== 'string') {
    issues.push(issue('type', '$.exportedAt', `"exportedAt" must be a string, not ${describeValue(data.exportedAt)}.`));
  }
  if ('units' in data) {
    const units = data.units;
    if (!isPlainObject(units) || units.length !== 'm' || units.angle !== 'deg') {
      issues.push(issue('format', '$.units', 'Units must be metres ("m") and degrees ("deg").'));
    }
  }

  const room = data.room;
  if (!isPlainObject(room)) {
    issues.push(issue('type', '$.room', `"room" must be an object, not ${describeValue(room)}.`));
  } else {
    rejectUnexpectedKeys(issues, room, ROOM_KEYS, '$.room');
    let numeric = true;
    for (const key of ROOM_KEYS) {
      if (!isFiniteNumber(room[key])) {
        issues.push(issue('type', `$.room.${key}`, `"room.${key}" must be a finite number, not ${describeValue(room[key])}.`));
        numeric = false;
      }
    }
    if (numeric && ROOM_KEYS.some((key) => room[key] !== ROOM[key])) {
      issues.push(issue('bounds', '$.room', 'Room bounds do not match this studio\'s 10 × 8 m room.'));
    }
  }

  const layout = {};
  const paths = {};
  const scene = data.scene;
  if (!isPlainObject(scene)) {
    issues.push(issue('type', '$.scene', `"scene" must be an object, not ${describeValue(scene)}.`));
  } else {
    rejectUnexpectedKeys(issues, scene, SCENE_KEYS, '$.scene');
    if (scene.id !== SCENE_ID) {
      issues.push(issue('hierarchy', '$.scene.id', `Scene id must be "${SCENE_ID}", received ${describeValue(scene.id)}.`));
    }
    if (scene.type !== 'scene') {
      issues.push(issue('type', '$.scene.type', `Scene type must be "scene", received ${describeValue(scene.type)}.`));
    }
    if (!Array.isArray(scene.children)) {
      issues.push(issue('hierarchy', '$.scene.children', `"scene.children" must be an array, not ${describeValue(scene.children)}.`));
    } else {
      walkChildren(ELEMENTS, scene.children, '$.scene', 'the scene', true);
    }
  }

  function walkChildren(expected, actualChildren, parentPath, parentLabel, isTop) {
    const found = new Map();
    actualChildren.forEach((node, index) => {
      const path = `${parentPath}.children[${index}]`;
      if (!isPlainObject(node)) {
        issues.push(issue('hierarchy', path, `Every node must be an object, not ${describeValue(node)}.`));
        return;
      }
      if (typeof node.id !== 'string') {
        issues.push(issue('type', `${path}.id`, `Node id must be a string, not ${describeValue(node.id)}.`));
        return;
      }
      if (found.has(node.id)) {
        issues.push(issue('hierarchy', path, `Duplicate node "${node.id}" under ${parentLabel}.`));
        return;
      }
      found.set(node.id, { node, path });
    });
    for (const [id, entry] of found) {
      if (!expected.some((spec) => spec.id === id)) {
        const owner = findOwner(id);
        issues.push(
          issue(
            'hierarchy',
            entry.path,
            owner
              ? `Node "${id}" belongs under ${owner.label} but was found under ${parentLabel}.`
              : `Unknown node "${id}" under ${parentLabel}.`,
          ),
        );
      }
    }
    for (const spec of expected) {
      const entry = found.get(spec.id);
      if (!entry) {
        issues.push(issue('hierarchy', parentPath, `Missing node "${spec.id}" under ${parentLabel}.`));
        continue;
      }
      checkNode(spec, entry.node, entry.path, isTop);
    }
  }

  function checkNode(spec, node, path, isTop) {
    const allowed = ['id', 'type'];
    if (spec.type === 'mesh') allowed.push('geometry');
    if (spec.type === 'group') allowed.push('children');
    if (isTop) allowed.push('label', 'visible', 'transform');
    for (const key of Object.keys(node)) {
      if (!allowed.includes(key)) {
        issues.push(
          issue(
            'hierarchy',
            `${path}.${key}`,
            isTop
              ? `Unexpected property "${key}" on node "${spec.id}".`
              : `Unexpected property "${key}" on nested node "${spec.id}"; nested nodes cannot set their own transform or visibility.`,
          ),
        );
      }
    }
    if (node.type !== spec.type) {
      issues.push(issue('type', `${path}.type`, `Node "${spec.id}" must be type "${spec.type}", not ${describeValue(node.type)}.`));
    }
    if (spec.type === 'mesh' && node.geometry !== spec.geometry) {
      issues.push(
        issue('type', `${path}.geometry`, `Node "${spec.id}" must use geometry "${spec.geometry}", not ${describeValue(node.geometry)}.`),
      );
    }
    if (spec.type === 'group') {
      if (!Array.isArray(node.children)) {
        issues.push(issue('hierarchy', `${path}.children`, `Group "${spec.id}" must have a "children" array, not ${describeValue(node.children)}.`));
      } else {
        walkChildren(spec.children, node.children, path, `"${spec.id}"`, false);
      }
    } else if (node.children !== undefined) {
      issues.push(issue('hierarchy', `${path}.children`, `Mesh "${spec.id}" cannot have children.`));
    }
    if (!isTop) return;

    if ('label' in node && typeof node.label !== 'string') {
      issues.push(issue('type', `${path}.label`, `"${spec.id}.label" must be a string, not ${describeValue(node.label)}.`));
    }
    const visible = node.visible;
    let complete = typeof visible === 'boolean';
    if (!complete) {
      issues.push(issue('type', `${path}.visible`, `"${spec.id}.visible" must be true or false, not ${describeValue(visible)}.`));
    }
    const transform = node.transform;
    if (!isPlainObject(transform)) {
      issues.push(
        issue('type', `${path}.transform`, `"${spec.id}.transform" must be an object with x, z and rotationY, not ${describeValue(transform)}.`),
      );
      return;
    }
    rejectUnexpectedKeys(issues, transform, TRANSFORM_KEYS, `${path}.transform`);
    for (const key of TRANSFORM_KEYS) {
      if (!isFiniteNumber(transform[key])) {
        issues.push(
          issue('type', `${path}.transform.${key}`, `"${spec.id}.transform.${key}" must be a finite number, not ${describeValue(transform[key])}.`),
        );
        complete = false;
      }
    }
    if (!complete) return;
    layout[spec.id] = { x: transform.x, z: transform.z, rotation: transform.rotationY, visible };
    paths[spec.id] = `${path}.transform`;
  }

  for (const element of ELEMENTS) {
    if (layout[element.id]) issues.push(...checkElementBounds(element, layout[element.id], paths[element.id]));
  }

  return {
    ok: issues.length === 0,
    issues,
    layout: issues.length === 0 ? layout : null,
    name: typeof data.name === 'string' ? data.name : '',
  };
}
