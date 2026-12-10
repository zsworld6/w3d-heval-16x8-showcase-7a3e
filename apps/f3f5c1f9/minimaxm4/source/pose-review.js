// SketchSphere pose-review data model.
//
// Pure helpers (no DOM, no three.js) for the pose panel, the named bookmarks
// kept in localStorage and the JSON import/export format. Keeping the rules
// here means the same bounds and validation apply to typed input, to imports
// and to anything read back from storage.

export const STORAGE_KEY = 'sketchsphere.pose-review.v1';
export const FORMAT_VERSION = 1;

export const LIMITS = Object.freeze({
    position: Object.freeze({ min: -100, max: 100 }),
    rotationDeg: Object.freeze({ min: -360, max: 360 }),
    scale: Object.freeze({ min: 0.001, max: 10 }),
    cameraCoordinate: Object.freeze({ min: -1000, max: 1000 }),
    cameraDistance: Object.freeze({ min: 0.1, max: 200 }),
    nameLength: 64
});

// Startup pose of the original viewer: the STL model scaled, turned upright
// and dropped below the origin.
export const BASELINE_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: -1, z: 0 }),
    rotationDeg: Object.freeze({ x: -90, y: 0, z: 0 }),
    scale: 0.04
});

export const BASELINE_CAMERA = Object.freeze({
    position: Object.freeze({ x: 0, y: 0, z: 5 }),
    target: Object.freeze({ x: 0, y: 0, z: 0 })
});

const TOP_LEVEL_KEYS = Object.freeze(['version', 'name', 'model', 'camera']);
const MODEL_KEYS = Object.freeze(['position', 'rotationDeg', 'scale']);
const CAMERA_KEYS = Object.freeze(['position', 'target']);
const VECTOR_KEYS = Object.freeze(['x', 'y', 'z']);
const COINCIDENCE_EPSILON = 1e-9;

function fail(error) {
    return { ok: false, error };
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
}

export function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}

function describeValue(value) {
    if (value === undefined) return 'undefined';
    let text;
    try {
        text = JSON.stringify(value);
    } catch {
        text = String(value);
    }
    if (typeof text !== 'string') return String(value);
    return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}

// Exact round-trip text for an input field, so re-reading a restored value
// never drifts away from the stored number.
export function toInputValue(value) {
    return Object.is(value, -0) ? '0' : String(value);
}

// Short display text (readouts, messages). Full precision stays in the data.
export function formatNumber(value) {
    if (!isFiniteNumber(value)) return String(value);
    if (value !== 0 && Math.abs(value) < 1e-9) return '0';
    const rounded = Number(value.toFixed(6));
    return Object.is(rounded, -0) ? '0' : String(rounded);
}

export function formatVector(vector) {
    return VECTOR_KEYS.map((axis) => formatNumber(vector[axis])).join(', ');
}

function cloneVector(vector) {
    return { x: vector.x, y: vector.y, z: vector.z };
}

export function clonePose(pose) {
    return {
        position: cloneVector(pose.position),
        rotationDeg: cloneVector(pose.rotationDeg),
        scale: pose.scale
    };
}

export function cloneCamera(camera) {
    return {
        position: cloneVector(camera.position),
        target: cloneVector(camera.target)
    };
}

export function cloneBookmark(bookmark) {
    return {
        version: bookmark.version,
        name: bookmark.name,
        model: clonePose(bookmark.model),
        camera: cloneCamera(bookmark.camera)
    };
}

export function describePoseField(group, axis) {
    if (group === 'scale') return 'Scale';
    const label = group === 'position' ? 'Position' : 'Rotation';
    return axis ? `${label} ${String(axis).toUpperCase()}` : label;
}

export function readPoseValue(pose, group, axis) {
    return axis ? pose[group][axis] : pose[group];
}

export function withPoseValue(pose, group, axis, value) {
    const next = clonePose(pose);
    if (axis) {
        next[group][axis] = value;
    } else {
        next[group] = value;
    }
    return next;
}

export function vectorDistance(a, b) {
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}

// Trimmed, non-empty, bounded length. Returns null when the name is unusable.
export function normalizeName(raw) {
    if (typeof raw !== 'string') return null;
    const name = raw.trim();
    if (name.length === 0 || name.length > LIMITS.nameLength) return null;
    return name;
}

// Validate one pose panel field. `rawText` is the raw text of the input.
export function validatePoseInput(group, axis, rawText) {
    const label = describePoseField(group, axis);
    const limits = LIMITS[group];
    if (!limits) return fail(`${label} is not an editable pose field.`);
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (text === '') return fail(`${label} needs a number.`);
    const value = Number(text);
    if (!Number.isFinite(value)) return fail(`${label} must be a finite number.`);
    if (value < limits.min || value > limits.max) {
        return fail(`${label} must be between ${limits.min} and ${limits.max} (received ${text}).`);
    }
    return { ok: true, value };
}

function checkKeys(value, expected, path) {
    const missing = expected.filter((key) => !hasOwn(value, key));
    if (missing.length > 0) {
        return `${path} is missing ${missing.map((key) => `"${key}"`).join(', ')}.`;
    }
    const extra = Object.keys(value).filter((key) => !expected.includes(key));
    if (extra.length > 0) {
        const plural = extra.length > 1 ? 's' : '';
        return `${path} has unexpected field${plural} ${extra.map((key) => `"${key}"`).join(', ')}.`;
    }
    return null;
}

function checkRange(value, limits, path) {
    if (value < limits.min || value > limits.max) {
        return `${path} must be between ${limits.min} and ${limits.max} (received ${value}).`;
    }
    return null;
}

// Accepts {x, y, z} or [x, y, z]; anything else is rejected.
function readVector(value, path) {
    if (Array.isArray(value)) {
        if (value.length !== VECTOR_KEYS.length) {
            return { error: `${path} must hold exactly 3 numbers (x, y, z).` };
        }
        for (let index = 0; index < VECTOR_KEYS.length; index += 1) {
            if (!isFiniteNumber(value[index])) {
                return { error: `${path}.${VECTOR_KEYS[index]} must be a finite number.` };
            }
        }
        return { value: { x: value[0], y: value[1], z: value[2] } };
    }
    if (!isPlainObject(value)) {
        return { error: `${path} must be an object with x, y, z or an array of 3 numbers.` };
    }
    const shapeError = checkKeys(value, VECTOR_KEYS, path);
    if (shapeError) return { error: shapeError };
    for (const axis of VECTOR_KEYS) {
        if (!isFiniteNumber(value[axis])) {
            return { error: `${path}.${axis} must be a finite number.` };
        }
    }
    return { value: { x: value.x, y: value.y, z: value.z } };
}

// Strict validation of one bookmark object (the exported JSON shape).
// Returns {ok: true, bookmark} with a normalised copy, or {ok: false, error}.
export function validateBookmark(candidate) {
    if (!isPlainObject(candidate)) {
        return fail('The bookmark must be a JSON object.');
    }
    const topError = checkKeys(candidate, TOP_LEVEL_KEYS, 'The bookmark');
    if (topError) return fail(topError);

    if (candidate.version !== FORMAT_VERSION) {
        return fail(`Unsupported "version" ${describeValue(candidate.version)} - expected ${FORMAT_VERSION}.`);
    }

    if (typeof candidate.name !== 'string') {
        return fail('"name" must be a string.');
    }
    const name = normalizeName(candidate.name);
    if (name === null) {
        return fail(`"name" must hold between 1 and ${LIMITS.nameLength} non-blank characters.`);
    }

    if (!isPlainObject(candidate.model)) return fail('"model" must be an object.');
    const modelError = checkKeys(candidate.model, MODEL_KEYS, '"model"');
    if (modelError) return fail(modelError);

    if (!isPlainObject(candidate.camera)) return fail('"camera" must be an object.');
    const cameraError = checkKeys(candidate.camera, CAMERA_KEYS, '"camera"');
    if (cameraError) return fail(cameraError);

    const position = readVector(candidate.model.position, 'model.position');
    if (position.error) return fail(position.error);
    const rotation = readVector(candidate.model.rotationDeg, 'model.rotationDeg');
    if (rotation.error) return fail(rotation.error);
    const cameraPosition = readVector(candidate.camera.position, 'camera.position');
    if (cameraPosition.error) return fail(cameraPosition.error);
    const cameraTarget = readVector(candidate.camera.target, 'camera.target');
    if (cameraTarget.error) return fail(cameraTarget.error);

    const scale = candidate.model.scale;
    if (!isFiniteNumber(scale)) {
        return fail('model.scale must be a finite number.');
    }

    for (const axis of VECTOR_KEYS) {
        const positionError = checkRange(position.value[axis], LIMITS.position, `model.position.${axis}`);
        if (positionError) return fail(positionError);
    }
    for (const axis of VECTOR_KEYS) {
        const rotationError = checkRange(rotation.value[axis], LIMITS.rotationDeg, `model.rotationDeg.${axis}`);
        if (rotationError) return fail(rotationError);
    }
    const scaleError = checkRange(scale, LIMITS.scale, 'model.scale');
    if (scaleError) return fail(scaleError);

    for (const axis of VECTOR_KEYS) {
        const cameraPositionError = checkRange(cameraPosition.value[axis], LIMITS.cameraCoordinate, `camera.position.${axis}`);
        if (cameraPositionError) return fail(cameraPositionError);
        const cameraTargetError = checkRange(cameraTarget.value[axis], LIMITS.cameraCoordinate, `camera.target.${axis}`);
        if (cameraTargetError) return fail(cameraTargetError);
    }

    const distance = vectorDistance(cameraPosition.value, cameraTarget.value);
    if (!(distance > COINCIDENCE_EPSILON)) {
        return fail('camera.position and camera.target coincide - the camera needs a non-zero distance from its target.');
    }
    const distanceError = checkRange(distance, LIMITS.cameraDistance, 'The camera distance');
    if (distanceError) return fail(distanceError);

    return {
        ok: true,
        bookmark: {
            version: FORMAT_VERSION,
            name,
            model: {
                position: position.value,
                rotationDeg: rotation.value,
                scale
            },
            camera: {
                position: cameraPosition.value,
                target: cameraTarget.value
            }
        }
    };
}

// Parse and validate pasted JSON. Nothing is mutated by this function.
export function parseBookmarkJSON(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (error) {
        return fail(`Malformed JSON: ${error.message}`);
    }
    return validateBookmark(data);
}

export function bookmarkToJSON(bookmark) {
    return JSON.stringify(cloneBookmark(bookmark), null, 2);
}

export function findBookmark(bookmarks, name) {
    if (typeof name !== 'string') return null;
    return bookmarks.find((bookmark) => bookmark.name === name) || null;
}

// Replaces a bookmark with the same name in place, otherwise appends.
export function upsertBookmark(bookmarks, bookmark) {
    const next = bookmarks.slice();
    const index = next.findIndex((entry) => entry.name === bookmark.name);
    if (index >= 0) {
        next[index] = bookmark;
    } else {
        next.push(bookmark);
    }
    return next;
}

export function removeBookmark(bookmarks, name) {
    return bookmarks.filter((bookmark) => bookmark.name !== name);
}

export function serializeStoredState(state) {
    return JSON.stringify({
        version: FORMAT_VERSION,
        selected: state.selected || null,
        bookmarks: state.bookmarks
    }, null, 2);
}

// Tolerant reader for whatever is already in localStorage: unusable entries
// are dropped instead of breaking startup.
export function parseStoredState(text) {
    const empty = { bookmarks: [], selected: null, dropped: 0 };
    if (typeof text !== 'string' || text.trim() === '') return empty;

    let data;
    try {
        data = JSON.parse(text);
    } catch {
        return { bookmarks: [], selected: null, dropped: 1 };
    }

    const entries = Array.isArray(data) ? data : (isPlainObject(data) && Array.isArray(data.bookmarks) ? data.bookmarks : null);
    if (!entries) return { bookmarks: [], selected: null, dropped: 1 };

    const bookmarks = [];
    let dropped = 0;
    for (const entry of entries) {
        const result = validateBookmark(entry);
        if (result.ok && !findBookmark(bookmarks, result.bookmark.name)) {
            bookmarks.push(result.bookmark);
        } else {
            dropped += 1;
        }
    }

    const requested = isPlainObject(data) ? data.selected : null;
    const selected = typeof requested === 'string' && findBookmark(bookmarks, requested) ? requested : null;
    return { bookmarks, selected, dropped };
}
