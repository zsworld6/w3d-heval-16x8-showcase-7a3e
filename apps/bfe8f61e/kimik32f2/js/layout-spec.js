export const SNAPSHOT_FORMAT = 'exhibit-layout-snapshot';
export const SNAPSHOT_VERSION = 1;

export const ROOM_BOUNDS = Object.freeze({
  minX: -5,
  maxX: 5,
  minZ: -5,
  maxZ: 5,
  height: 4,
});

export const ROTATION_DEG_LIMITS = Object.freeze({ min: -180, max: 180 });
export const ROTATION_RAD_LIMIT = Math.PI;
export const VERTICAL_LIMITS = Object.freeze({ min: -0.5, max: 4 });

export const REVISIONS_STORAGE_KEY = 'exhibitLayoutSnapshotStudio.revisions.v1';

export const LAYOUT_TREE_SPEC = Object.freeze([
  Object.freeze({
    id: 'floor',
    name: 'Ground Floor',
    expectedType: 'Mesh',
    topLevel: true,
    children: Object.freeze([]),
  }),
  Object.freeze({
    id: 'rear-walls',
    name: 'Rear Walls',
    expectedType: 'Group',
    topLevel: true,
    children: Object.freeze([
      Object.freeze({ id: 'back-wall', name: 'Back Wall', expectedType: 'Mesh', topLevel: false, children: Object.freeze([]) }),
      Object.freeze({ id: 'left-wall', name: 'Left Wall', expectedType: 'Mesh', topLevel: false, children: Object.freeze([]) }),
    ]),
  }),
  Object.freeze({
    id: 'plinth-panel-group',
    name: 'Plinth & Panel Group',
    expectedType: 'Group',
    topLevel: true,
    children: Object.freeze([
      Object.freeze({ id: 'plinth', name: 'Plinth', expectedType: 'Mesh', topLevel: false, children: Object.freeze([]) }),
      Object.freeze({ id: 'panel', name: 'Panel', expectedType: 'Mesh', topLevel: false, children: Object.freeze([]) }),
    ]),
  }),
  Object.freeze({
    id: 'bench',
    name: 'Bench',
    expectedType: 'Group',
    topLevel: true,
    children: Object.freeze([]),
  }),
]);

const SPEC_INDEX = new Map();

function indexSpecs(specs, parentId = null) {
  for (const spec of specs) {
    SPEC_INDEX.set(spec.id, { spec, parentId });
    indexSpecs(spec.children, spec.id);
  }
}

indexSpecs(LAYOUT_TREE_SPEC);

export function getSpecById(id) {
  return SPEC_INDEX.get(id)?.spec || null;
}

export function getSpecEntry(id) {
  return SPEC_INDEX.get(id) || null;
}

export function getAllSpecs() {
  return Array.from(SPEC_INDEX.values()).map((entry) => entry.spec);
}

export function getPositionLimitsForSpec(spec) {
  return {
    minX: ROOM_BOUNDS.minX,
    maxX: ROOM_BOUNDS.maxX,
    minZ: ROOM_BOUNDS.minZ,
    maxZ: ROOM_BOUNDS.maxZ,
  };
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function round6(value) {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function parseStrictNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false };
  }
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: false };
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
    return { ok: false };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false };
  return { ok: true, value };
}

export function isWithin(value, min, max) {
  return value >= min - 1e-9 && value <= max + 1e-9;
}

export function serializeLayout(objectMap, camera = null, controls = null) {
  function serializeNode(spec) {
    const obj = objectMap[spec.id];
    if (!obj) {
      throw new Error(`Missing layout object: ${spec.id}`);
    }
    const node = {
      id: spec.id,
      name: obj.name || spec.name,
      type: obj.type,
      position: [round6(obj.position.x), round6(obj.position.y), round6(obj.position.z)],
      rotation: [round6(obj.rotation.x), round6(obj.rotation.y), round6(obj.rotation.z)],
      visible: Boolean(obj.visible),
      children: spec.children.map((child) => serializeNode(child)),
    };
    if (obj.isMesh && obj.geometry) {
      node.geometry = obj.geometry.type;
      node.type = 'Mesh';
    } else if (obj.isGroup) {
      node.type = 'Group';
    }
    return node;
  }

  const snapshot = {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    units: 'meters',
    rotationUnit: 'radians',
    roomBounds: { ...ROOM_BOUNDS },
    objects: LAYOUT_TREE_SPEC.map((spec) => serializeNode(spec)),
  };

  if (camera) {
    const target = controls ? controls.target : { x: 0, y: 1, z: 0 };
    snapshot.camera = {
      position: [round6(camera.position.x), round6(camera.position.y), round6(camera.position.z)],
      target: [round6(target.x), round6(target.y), round6(target.z)],
    };
  }

  return snapshot;
}

function validateVec3Array(value, label, errors) {
  if (!Array.isArray(value) || value.length !== 3) {
    errors.push(`${label} must be an array of 3 numbers [x, y, z].`);
    return false;
  }
  let ok = true;
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNumber(value[i])) {
      errors.push(`${label}[${i}] must be a finite number (received ${String(value[i])}).`);
      ok = false;
    }
  }
  return ok;
}

export function validateLayoutSnapshot(input, objectMap) {
  const errors = [];
  const MAX_ERRORS = 40;
  const pushError = (message) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  let data = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      return { valid: false, errors: ['JSON input is empty.'], plan: null };
    }
    try {
      data = JSON.parse(trimmed);
    } catch (err) {
      return {
        valid: false,
        errors: [`Invalid JSON syntax: ${err && err.message ? err.message : 'could not parse JSON'}.`],
        plan: null,
      };
    }
  }

  if (!isPlainObject(data)) {
    return { valid: false, errors: ['Snapshot root must be a JSON object.'], plan: null };
  }

  if (data.format !== SNAPSHOT_FORMAT) {
    pushError(`Invalid snapshot format: expected "${SNAPSHOT_FORMAT}", received ${JSON.stringify(data.format ?? null)}.`);
  }
  if (data.version !== SNAPSHOT_VERSION) {
    pushError(`Unsupported snapshot version: expected ${SNAPSHOT_VERSION}, received ${JSON.stringify(data.version ?? null)}.`);
  }

  if (data.roomBounds !== undefined) {
    if (!isPlainObject(data.roomBounds)) {
      pushError('roomBounds must be an object with numeric minX, maxX, minZ, maxZ values.');
    } else {
      const rb = data.roomBounds;
      for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
        if (!isFiniteNumber(rb[key])) {
          pushError(`roomBounds.${key} must be a finite number.`);
        }
      }
      if (isFiniteNumber(rb.minX) && isFiniteNumber(rb.maxX) && rb.minX >= rb.maxX) {
        pushError('roomBounds.minX must be smaller than roomBounds.maxX.');
      }
      if (isFiniteNumber(rb.minZ) && isFiniteNumber(rb.maxZ) && rb.minZ >= rb.maxZ) {
        pushError('roomBounds.minZ must be smaller than roomBounds.maxZ.');
      }
      if (
        isFiniteNumber(rb.minX) && isFiniteNumber(rb.maxX) && isFiniteNumber(rb.minZ) && isFiniteNumber(rb.maxZ) &&
        (rb.minX < ROOM_BOUNDS.minX || rb.maxX > ROOM_BOUNDS.maxX || rb.minZ < ROOM_BOUNDS.minZ || rb.maxZ > ROOM_BOUNDS.maxZ)
      ) {
        pushError(`roomBounds may not exceed the gallery room bounds [${ROOM_BOUNDS.minX}, ${ROOM_BOUNDS.maxX}] × [${ROOM_BOUNDS.minZ}, ${ROOM_BOUNDS.maxZ}].`);
      }
    }
  }

  let cameraPlan = null;
  if (data.camera !== undefined) {
    const cam = data.camera;
    if (!isPlainObject(cam)) {
      pushError('camera must be an object with position and target arrays.');
    } else {
      const posOk = validateVec3Array(cam.position, 'camera.position', errors);
      const tgtOk = validateVec3Array(cam.target, 'camera.target', errors);
      if (posOk) {
        for (let i = 0; i < 3; i += 1) {
          if (!isWithin(cam.position[i], -60, 60)) {
            pushError(`camera.position[${i}] out of range (${cam.position[i]}): allowed [-60, 60] m.`);
          }
        }
        if (cam.position[1] < -0.5 || cam.position[1] > 45) {
          pushError(`camera.position.y out of range (${cam.position[1]}): allowed [-0.5, 45] m.`);
        }
      }
      if (tgtOk) {
        for (let i = 0; i < 3; i += 1) {
          if (!isWithin(cam.target[i], -40, 40)) {
            pushError(`camera.target[${i}] out of range (${cam.target[i]}): allowed [-40, 40] m.`);
          }
        }
      }
      if (posOk && tgtOk) {
        cameraPlan = { position: [...cam.position], target: [...cam.target] };
      }
    }
  }

  const nodeJsonById = new Map();
  const rawIdCounts = new Map();
  let rawNodeCount = 0;

  (function countRawNodes(list) {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!isPlainObject(item)) continue;
      rawNodeCount += 1;
      if (typeof item.id === 'string') {
        rawIdCounts.set(item.id, (rawIdCounts.get(item.id) || 0) + 1);
      }
      if (Array.isArray(item.children)) countRawNodes(item.children);
    }
  })(Array.isArray(data.objects) ? data.objects : []);

  for (const [id, count] of rawIdCounts.entries()) {
    if (count > 1) {
      pushError(`Hierarchy error: node id "${id}" appears ${count} times in the layout tree.`);
    }
  }
  const canonicalNodeCount = getAllSpecs().length;
  if (rawNodeCount !== canonicalNodeCount) {
    pushError(`Hierarchy mismatch: expected ${canonicalNodeCount} nodes in the layout tree, found ${rawNodeCount}.`);
  }

  function validateChildrenArray(childrenJson, expectedSpecs, parentLabel, topLevelList) {
    if (!Array.isArray(childrenJson)) {
      pushError(`Hierarchy error at ${parentLabel}: "children" must be an array.`);
      return;
    }

    const expectedIds = expectedSpecs.map((s) => s.id);
    const foundIds = [];
    const localCounts = new Map();

    childrenJson.forEach((child, index) => {
      if (!isPlainObject(child)) {
        pushError(`Hierarchy error at ${parentLabel}.children[${index}]: child node must be an object.`);
        return;
      }
      if (typeof child.id !== 'string' || !child.id) {
        pushError(`Hierarchy error at ${parentLabel}.children[${index}]: child node requires a string "id".`);
        return;
      }
      foundIds.push(child.id);
      localCounts.set(child.id, (localCounts.get(child.id) || 0) + 1);
    });

    const missing = expectedIds.filter((id) => !localCounts.has(id));
    const unexpected = foundIds.filter((id) => !expectedIds.includes(id));

    if (missing.length > 0) {
      pushError(`Hierarchy mismatch at ${parentLabel}: missing required child node(s) [${missing.join(', ')}].`);
    }
    if (unexpected.length > 0) {
      pushError(`Hierarchy mismatch at ${parentLabel}: unexpected child node(s) [${unexpected.join(', ')}].`);
    }

    for (const spec of expectedSpecs) {
      const matches = childrenJson.filter((c) => isPlainObject(c) && c.id === spec.id);
      if (matches.length === 1) {
        validateNode(matches[0], spec, `${parentLabel} › ${spec.id}`);
      }
    }
  }

  function validateNode(nodeJson, spec, path) {
    nodeJsonById.set(spec.id, nodeJson);

    if (nodeJson.id !== spec.id) {
      pushError(`Hierarchy mismatch at ${path}: expected id "${spec.id}", received "${String(nodeJson.id)}".`);
    }
    if (nodeJson.name !== undefined && typeof nodeJson.name !== 'string') {
      pushError(`Invalid name for node "${spec.id}": name must be a string.`);
    }

    if (nodeJson.type !== spec.expectedType) {
      pushError(`Type mismatch for node "${spec.id}" (${path}): expected type "${spec.expectedType}", received ${JSON.stringify(nodeJson.type ?? null)}.`);
    }

    const liveObj = objectMap[spec.id];
    if (spec.expectedType === 'Mesh') {
      if (nodeJson.geometry !== undefined && nodeJson.geometry !== liveObj?.geometry?.type) {
        pushError(`Geometry type mismatch for node "${spec.id}": expected "${liveObj?.geometry?.type}", received ${JSON.stringify(nodeJson.geometry)}.`);
      }
    }

    const posOk = validateVec3Array(nodeJson.position, `position of "${spec.id}"`, errors);
    if (posOk) {
      const limits = getPositionLimitsForSpec(spec);
      const [x, y, z] = nodeJson.position;
      const scopeLabel = spec.topLevel ? 'room bounds' : 'local bounds';
      if (!isWithin(x, limits.minX, limits.maxX)) {
        pushError(`Out-of-bounds X position for "${spec.id}": ${x} is outside ${scopeLabel} [${limits.minX}, ${limits.maxX}] m.`);
      }
      if (!isWithin(z, limits.minZ, limits.maxZ)) {
        pushError(`Out-of-bounds Z position for "${spec.id}": ${z} is outside ${scopeLabel} [${limits.minZ}, ${limits.maxZ}] m.`);
      }
      if (!isWithin(y, VERTICAL_LIMITS.min, VERTICAL_LIMITS.max)) {
        pushError(`Out-of-bounds Y position for "${spec.id}": ${y} is outside vertical bounds [${VERTICAL_LIMITS.min}, ${VERTICAL_LIMITS.max}] m.`);
      }
    }

    const rotOk = validateVec3Array(nodeJson.rotation, `rotation of "${spec.id}"`, errors);
    if (rotOk) {
      for (let i = 0; i < 3; i += 1) {
        if (Math.abs(nodeJson.rotation[i]) > ROTATION_RAD_LIMIT + 1e-6) {
          pushError(`Out-of-range rotation for "${spec.id}": rotation[${i}] = ${nodeJson.rotation[i]} rad is outside [${(-Math.PI).toFixed(4)}, ${Math.PI.toFixed(4)}] rad (-180° to 180°).`);
        }
      }
    }

    if (typeof nodeJson.visible !== 'boolean') {
      pushError(`Invalid visible flag for node "${spec.id}": expected boolean true/false, received ${JSON.stringify(nodeJson.visible ?? null)}.`);
    }

    validateChildrenArray(nodeJson.children, spec.children, path, false);
  }

  if (!Array.isArray(data.objects)) {
    pushError('Hierarchy error: root "objects" must be an array of top-level layout nodes.');
  } else {
    const expectedRootIds = LAYOUT_TREE_SPEC.map((s) => s.id);
    const rootIds = [];
    data.objects.forEach((node, index) => {
      if (!isPlainObject(node)) {
        pushError(`Hierarchy error: objects[${index}] must be a node object.`);
      } else if (typeof node.id !== 'string' || !node.id) {
        pushError(`Hierarchy error: objects[${index}] is missing a string "id".`);
      } else {
        rootIds.push(node.id);
      }
    });

    const counts = new Map();
    for (const id of rootIds) counts.set(id, (counts.get(id) || 0) + 1);
    for (const [id, count] of counts.entries()) {
      if (count > 1) pushError(`Hierarchy error: top-level node "${id}" appears ${count} times.`);
    }

    const missingRoots = expectedRootIds.filter((id) => !counts.has(id));
    const extraRoots = rootIds.filter((id) => !expectedRootIds.includes(id));
    if (missingRoots.length > 0) {
      pushError(`Hierarchy mismatch at root "objects": missing top-level node(s) [${missingRoots.join(', ')}].`);
    }
    if (extraRoots.length > 0) {
      pushError(`Hierarchy mismatch at root "objects": unexpected top-level node(s) [${extraRoots.join(', ')}].`);
    }
    if (data.objects.length !== expectedRootIds.length) {
      pushError(`Hierarchy mismatch at root "objects": expected ${expectedRootIds.length} top-level nodes, found ${data.objects.length}.`);
    }

    for (const spec of LAYOUT_TREE_SPEC) {
      const matches = data.objects.filter((n) => isPlainObject(n) && n.id === spec.id);
      if (matches.length === 1) {
        validateNode(matches[0], spec, spec.id);
      }
    }
  }

  if (errors.length > 0 || nodeJsonById.size !== getAllSpecs().length) {
    if (nodeJsonById.size !== getAllSpecs().length && errors.length === 0) {
      errors.push('Hierarchy mismatch: layout node set does not match the canonical gallery hierarchy.');
    }
    if (errors.length >= MAX_ERRORS) {
      errors.push('Additional validation errors omitted.');
    }
    return { valid: false, errors, plan: null };
  }

  const nodePlans = [];
  for (const spec of getAllSpecs()) {
    const nodeJson = nodeJsonById.get(spec.id);
    if (!nodeJson) {
      return { valid: false, errors: [`Missing node "${spec.id}" in layout.`], plan: null };
    }
    nodePlans.push({
      id: spec.id,
      position: [...nodeJson.position],
      rotation: [...nodeJson.rotation],
      visible: nodeJson.visible,
    });
  }

  return {
    valid: true,
    errors: [],
    plan: {
      nodes: nodePlans,
      camera: cameraPlan,
    },
  };
}

export function applyLayoutPlan(plan, objectMap, camera = null, controls = null) {
  for (const entry of plan.nodes) {
    const obj = objectMap[entry.id];
    if (!obj) {
      throw new Error(`Cannot apply layout: scene object "${entry.id}" is missing.`);
    }
  }

  for (const entry of plan.nodes) {
    const obj = objectMap[entry.id];
    obj.position.set(entry.position[0], entry.position[1], entry.position[2]);
    obj.rotation.set(entry.rotation[0], entry.rotation[1], entry.rotation[2]);
    obj.visible = entry.visible;
  }

  if (plan.camera && camera) {
    if (controls) {
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      camera.position.set(plan.camera.position[0], plan.camera.position[1], plan.camera.position[2]);
      controls.target.set(plan.camera.target[0], plan.camera.target[1], plan.camera.target[2]);
      controls.update();
      controls.enableDamping = prevDamping;
    } else {
      camera.position.set(plan.camera.position[0], plan.camera.position[1], plan.camera.position[2]);
      camera.lookAt(plan.camera.target[0], plan.camera.target[1], plan.camera.target[2]);
    }
  }
}

export function readRevisionsFromStorage(storage = window.localStorage) {
  try {
    const raw = storage.getItem(REVISIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) return {};
    const clean = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!isPlainObject(value) || !isPlainObject(value.snapshot)) continue;
      const name = typeof value.name === 'string' && value.name.trim() ? value.name : key;
      clean[key] = {
        name,
        createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '',
        snapshot: value.snapshot,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeRevisionsToStorage(map, storage = window.localStorage) {
  storage.setItem(REVISIONS_STORAGE_KEY, JSON.stringify(map));
}
