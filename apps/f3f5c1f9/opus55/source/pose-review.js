export const STORAGE_KEY = 'sketchsphere.pose-review.v1';
export const BASELINE_POSE = Object.freeze({
    position: Object.freeze([0, -1, 0]),
    rotationDeg: Object.freeze([-90, 0, 0]),
    scale: 0.04
});
export const LIMITS = Object.freeze({
    position: 100,
    rotationDeg: 360,
    scaleMin: 0.001,
    scaleMax: 10,
    camera: 500,
    nameMax: 64,
    minCameraTargetDistance: 1e-4
});

const DEG2RAD = Math.PI / 180;

class ValidationError extends Error {}

function fail(message) {
    throw new ValidationError(message);
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkKeys(obj, expected, label) {
    if (!isPlainObject(obj)) fail(`${label} must be an object.`);
    const keys = Object.keys(obj);
    for (const key of expected) {
        if (!Object.prototype.hasOwnProperty.call(obj, key)) fail(`${label} is missing field "${key}".`);
    }
    for (const key of keys) {
        if (!expected.includes(key)) fail(`${label} has unexpected field "${key}".`);
    }
}

function checkNumber(value, label, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} must be a finite number.`);
    if (value < min || value > max) fail(`${label} must be between ${min} and ${max}.`);
    return value;
}

function checkVec3(value, label, min, max) {
    if (!Array.isArray(value) || value.length !== 3) fail(`${label} must be an array of 3 numbers.`);
    return value.map((n, i) => checkNumber(n, `${label}[${'xyz'[i]}]`, min, max));
}

export function normalizeName(name) {
    if (typeof name !== 'string') fail('Bookmark name must be a string.');
    const trimmed = name.trim();
    if (!trimmed) fail('Bookmark name must not be empty.');
    if (trimmed.length > LIMITS.nameMax) fail(`Bookmark name must be at most ${LIMITS.nameMax} characters.`);
    return trimmed;
}

export function validatePose(pose, label = 'model') {
    checkKeys(pose, ['position', 'rotationDeg', 'scale'], label);
    return {
        position: checkVec3(pose.position, `${label}.position`, -LIMITS.position, LIMITS.position),
        rotationDeg: checkVec3(pose.rotationDeg, `${label}.rotationDeg`, -LIMITS.rotationDeg, LIMITS.rotationDeg),
        scale: checkNumber(pose.scale, `${label}.scale`, LIMITS.scaleMin, LIMITS.scaleMax)
    };
}

export function validateCamera(cam, label = 'camera') {
    checkKeys(cam, ['position', 'target'], label);
    const position = checkVec3(cam.position, `${label}.position`, -LIMITS.camera, LIMITS.camera);
    const target = checkVec3(cam.target, `${label}.target`, -LIMITS.camera, LIMITS.camera);
    const distance = Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]);
    if (!(distance >= LIMITS.minCameraTargetDistance)) fail(`${label}.position and ${label}.target must not coincide.`);
    return { position, target };
}

export function validateBookmark(data) {
    checkKeys(data, ['version', 'name', 'model', 'camera'], 'Bookmark');
    if (data.version !== 1) fail('Bookmark "version" must be 1.');
    return {
        version: 1,
        name: normalizeName(data.name),
        model: validatePose(data.model),
        camera: validateCamera(data.camera)
    };
}

export function parseBookmarkJSON(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        fail(`Malformed JSON: ${e.message}`);
    }
    return validateBookmark(data);
}

export { ValidationError };

const BASELINE_FOV = 75;

function clonePose(pose) {
    return { position: [...pose.position], rotationDeg: [...pose.rotationDeg], scale: pose.scale };
}

export function readStore(storage = window.localStorage) {
    let raw;
    try {
        raw = storage.getItem(STORAGE_KEY);
    } catch {
        return { version: 1, bookmarks: [] };
    }
    if (!raw) return { version: 1, bookmarks: [] };
    try {
        const data = JSON.parse(raw);
        if (!isPlainObject(data) || !Array.isArray(data.bookmarks)) return { version: 1, bookmarks: [] };
        const bookmarks = [];
        const seen = new Set();
        for (const entry of data.bookmarks) {
            try {
                const bookmark = validateBookmark(entry);
                if (!seen.has(bookmark.name)) {
                    seen.add(bookmark.name);
                    bookmarks.push(bookmark);
                }
            } catch {
                // skip corrupt entries
            }
        }
        return { version: 1, bookmarks };
    } catch {
        return { version: 1, bookmarks: [] };
    }
}

function writeStore(store, storage = window.localStorage) {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, bookmarks: store.bookmarks }));
}

export function createPoseReview({ camera, controls, container = document.body, storage = window.localStorage, confirmFn = (msg) => window.confirm(msg) }) {
    let mesh = null;
    let currentPose = clonePose(BASELINE_POSE);
    let store = readStore(storage);
    let selectedName = null;

    function applyPoseToMesh() {
        if (!mesh) return;
        const [px, py, pz] = currentPose.position;
        const [rx, ry, rz] = currentPose.rotationDeg;
        mesh.position.set(px, py, pz);
        mesh.rotation.set(rx * DEG2RAD, ry * DEG2RAD, rz * DEG2RAD, 'XYZ');
        mesh.scale.set(currentPose.scale, currentPose.scale, currentPose.scale);
        mesh.updateMatrix();
        mesh.updateMatrixWorld(true);
    }

    function setPose(pose) {
        currentPose = clonePose(validatePose(pose));
        applyPoseToMesh();
        syncPoseInputs();
    }

    function getCameraState() {
        const pivot = controls._gizmos ? controls._gizmos.position : controls.target;
        return {
            position: camera.position.toArray(),
            target: pivot.toArray()
        };
    }

    function setCameraState(cam) {
        const { position, target } = validateCamera(cam);
        camera.up.set(0, 1, 0);
        camera.zoom = 1;
        camera.fov = BASELINE_FOV;
        camera.position.set(position[0], position[1], position[2]);
        controls.target.set(target[0], target[1], target[2]);
        camera.lookAt(controls.target);
        camera.updateMatrix();
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        controls.setCamera(camera);
        if (controls._currentTarget) controls._currentTarget.copy(controls.target);
        controls.dispatchEvent({ type: 'change' });
    }

    function findBookmark(name) {
        return store.bookmarks.find((b) => b.name === name) || null;
    }

    function applyBookmark(bookmark) {
        setPose(bookmark.model);
        setCameraState(bookmark.camera);
    }

    function commitStore(nextBookmarks) {
        writeStore({ bookmarks: nextBookmarks }, storage);
        store = { version: 1, bookmarks: nextBookmarks };
    }

    function upsertBookmark(bookmark) {
        const exists = findBookmark(bookmark.name);
        if (exists && !confirmFn(`A bookmark named "${bookmark.name}" already exists. Overwrite it?`)) {
            return false;
        }
        const next = exists
            ? store.bookmarks.map((b) => (b.name === bookmark.name ? bookmark : b))
            : [...store.bookmarks, bookmark];
        commitStore(next);
        return true;
    }

    const ui = buildUI(container);

    function setStatus(message, kind = 'info') {
        ui.status.textContent = message;
        ui.status.dataset.kind = kind;
        ui.status.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    }

    function syncPoseInputs() {
        ui.pose.px.value = String(currentPose.position[0]);
        ui.pose.py.value = String(currentPose.position[1]);
        ui.pose.pz.value = String(currentPose.position[2]);
        ui.pose.rx.value = String(currentPose.rotationDeg[0]);
        ui.pose.ry.value = String(currentPose.rotationDeg[1]);
        ui.pose.rz.value = String(currentPose.rotationDeg[2]);
        ui.pose.scale.value = String(currentPose.scale);
        for (const input of Object.values(ui.pose)) input.removeAttribute('aria-invalid');
    }

    function renderBookmarkList() {
        const select = ui.bookmarkSelect;
        select.textContent = '';
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = store.bookmarks.length ? '— select a bookmark —' : '— no bookmarks —';
        select.appendChild(placeholder);
        for (const bookmark of store.bookmarks) {
            const option = document.createElement('option');
            option.value = bookmark.name;
            option.textContent = bookmark.name;
            select.appendChild(option);
        }
        if (selectedName && !findBookmark(selectedName)) selectedName = null;
        select.value = selectedName || '';
        const hasSelection = Boolean(selectedName);
        ui.applyBtn.disabled = !hasSelection;
        ui.deleteBtn.disabled = !hasSelection;
        ui.exportBtn.disabled = !hasSelection;
    }

    function readPoseInputs() {
        const raw = {
            px: ui.pose.px, py: ui.pose.py, pz: ui.pose.pz,
            rx: ui.pose.rx, ry: ui.pose.ry, rz: ui.pose.rz,
            scale: ui.pose.scale
        };
        const values = {};
        for (const [key, input] of Object.entries(raw)) {
            const text = input.value.trim();
            const num = text === '' ? NaN : Number(text);
            values[key] = num;
        }
        return {
            position: [values.px, values.py, values.pz],
            rotationDeg: [values.rx, values.ry, values.rz],
            scale: values.scale
        };
    }

    function onPoseInput(event) {
        const input = event.target;
        try {
            const pose = validatePose(readPoseInputs());
            currentPose = clonePose(pose);
            applyPoseToMesh();
            for (const el of Object.values(ui.pose)) el.removeAttribute('aria-invalid');
            setStatus('Pose updated.');
        } catch (e) {
            if (!(e instanceof ValidationError)) throw e;
            input.setAttribute('aria-invalid', 'true');
            setStatus(e.message, 'error');
        }
    }

    function onPoseCommit() {
        syncPoseInputs();
    }

    for (const input of Object.values(ui.pose)) {
        input.addEventListener('input', onPoseInput);
        input.addEventListener('change', onPoseCommit);
    }

    ui.resetBtn.addEventListener('click', () => {
        setPose(BASELINE_POSE);
        setStatus('Pose reset to baseline.');
    });

    ui.saveBtn.addEventListener('click', () => {
        let name;
        try {
            name = normalizeName(ui.nameInput.value);
        } catch (e) {
            if (!(e instanceof ValidationError)) throw e;
            setStatus(e.message, 'error');
            return;
        }
        let bookmark;
        try {
            bookmark = validateBookmark({
                version: 1,
                name,
                model: clonePose(currentPose),
                camera: getCameraState()
            });
        } catch (e) {
            if (!(e instanceof ValidationError)) throw e;
            setStatus(`Cannot save: ${e.message}`, 'error');
            return;
        }
        try {
            if (!upsertBookmark(bookmark)) {
                setStatus(`Kept existing bookmark "${name}".`);
                return;
            }
        } catch (e) {
            setStatus(`Could not write to storage: ${e.message}`, 'error');
            return;
        }
        selectedName = name;
        ui.nameInput.value = name;
        renderBookmarkList();
        setStatus(`Saved bookmark "${name}".`);
    });

    function applySelected() {
        const bookmark = selectedName && findBookmark(selectedName);
        if (!bookmark) return;
        applyBookmark(bookmark);
        setStatus(`Restored bookmark "${bookmark.name}".`);
    }

    ui.bookmarkSelect.addEventListener('change', () => {
        selectedName = ui.bookmarkSelect.value || null;
        renderBookmarkList();
        if (selectedName) {
            ui.nameInput.value = selectedName;
            applySelected();
        }
    });

    ui.applyBtn.addEventListener('click', applySelected);

    ui.deleteBtn.addEventListener('click', () => {
        if (!selectedName) return;
        const name = selectedName;
        if (!confirmFn(`Delete bookmark "${name}"?`)) {
            setStatus('Delete cancelled.');
            return;
        }
        try {
            commitStore(store.bookmarks.filter((b) => b.name !== name));
        } catch (e) {
            setStatus(`Could not write to storage: ${e.message}`, 'error');
            return;
        }
        selectedName = null;
        renderBookmarkList();
        setStatus(`Deleted bookmark "${name}".`);
    });

    ui.exportBtn.addEventListener('click', () => {
        const bookmark = selectedName && findBookmark(selectedName);
        if (!bookmark) {
            setStatus('Select a bookmark to export.', 'error');
            return;
        }
        ui.jsonArea.value = JSON.stringify(bookmark, null, 2);
        ui.jsonArea.focus();
        ui.jsonArea.select();
        setStatus(`Exported "${bookmark.name}" as JSON.`);
    });

    ui.importBtn.addEventListener('click', () => {
        let bookmark;
        try {
            bookmark = parseBookmarkJSON(ui.jsonArea.value);
        } catch (e) {
            if (!(e instanceof ValidationError)) throw e;
            setStatus(`Import failed: ${e.message}`, 'error');
            return;
        }
        try {
            if (!upsertBookmark(bookmark)) {
                setStatus(`Import cancelled; kept existing "${bookmark.name}".`);
                return;
            }
        } catch (e) {
            setStatus(`Could not write to storage: ${e.message}`, 'error');
            return;
        }
        selectedName = bookmark.name;
        ui.nameInput.value = bookmark.name;
        renderBookmarkList();
        applyBookmark(bookmark);
        setStatus(`Imported and restored "${bookmark.name}".`);
    });

    ui.toggleBtn.addEventListener('click', () => {
        const collapsed = ui.root.classList.toggle('collapsed');
        ui.toggleBtn.setAttribute('aria-expanded', String(!collapsed));
        ui.toggleBtn.textContent = collapsed ? 'Show' : 'Hide';
    });

    syncPoseInputs();
    renderBookmarkList();

    const api = {
        attachMesh(newMesh) {
            mesh = newMesh;
            applyPoseToMesh();
        },
        getPose: () => clonePose(currentPose),
        setPose,
        resetPose: () => setPose(BASELINE_POSE),
        getCameraState,
        setCameraState,
        getBookmarks: () => store.bookmarks.map((b) => JSON.parse(JSON.stringify(b))),
        getSelectedName: () => selectedName,
        applyBookmarkByName(name) {
            const bookmark = findBookmark(name);
            if (!bookmark) return false;
            selectedName = name;
            renderBookmarkList();
            applyBookmark(bookmark);
            return true;
        },
        get mesh() { return mesh; }
    };
    window.sketchSpherePoseReview = api;
    return api;
}

function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (key === 'text') node.textContent = value;
        else node.setAttribute(key, value);
    }
    for (const child of children) node.appendChild(child);
    return node;
}

function numberField(id, label, { min, max, step }) {
    const input = el('input', { id, type: 'number', inputmode: 'decimal', min: String(min), max: String(max), step: String(step) });
    const wrap = el('label', { class: 'pr-field', for: id }, [el('span', { text: label }), input]);
    return { wrap, input };
}

function buildUI(container) {
    const root = el('aside', { id: 'pose-panel', class: 'pose-panel', 'aria-label': 'Pose review' });
    const header = el('div', { class: 'pr-header' }, [el('h2', { text: 'Pose' })]);
    const toggleBtn = el('button', { type: 'button', class: 'pr-toggle', 'aria-expanded': 'true', 'aria-controls': 'pose-panel-body', text: 'Hide' });
    header.appendChild(toggleBtn);
    const body = el('div', { id: 'pose-panel-body', class: 'pr-body' });

    const p = LIMITS.position;
    const r = LIMITS.rotationDeg;
    const px = numberField('pose-pos-x', 'Pos X', { min: -p, max: p, step: 0.1 });
    const py = numberField('pose-pos-y', 'Pos Y', { min: -p, max: p, step: 0.1 });
    const pz = numberField('pose-pos-z', 'Pos Z', { min: -p, max: p, step: 0.1 });
    const rx = numberField('pose-rot-x', 'Rot X°', { min: -r, max: r, step: 1 });
    const ry = numberField('pose-rot-y', 'Rot Y°', { min: -r, max: r, step: 1 });
    const rz = numberField('pose-rot-z', 'Rot Z°', { min: -r, max: r, step: 1 });
    const scale = numberField('pose-scale', 'Scale', { min: LIMITS.scaleMin, max: LIMITS.scaleMax, step: 0.005 });

    const grid = el('fieldset', { class: 'pr-grid' }, [
        el('legend', { text: 'Model transform' }),
        px.wrap, py.wrap, pz.wrap, rx.wrap, ry.wrap, rz.wrap, scale.wrap
    ]);
    const resetBtn = el('button', { type: 'button', id: 'pose-reset', text: 'Reset Pose' });
    grid.appendChild(resetBtn);

    const nameInput = el('input', { id: 'bookmark-name', type: 'text', maxlength: String(LIMITS.nameMax), placeholder: 'Bookmark name', autocomplete: 'off' });
    const saveBtn = el('button', { type: 'button', id: 'bookmark-save', text: 'Save' });
    const bookmarkSelect = el('select', { id: 'bookmark-select', 'aria-label': 'Saved bookmarks' });
    const applyBtn = el('button', { type: 'button', id: 'bookmark-apply', text: 'Apply' });
    const deleteBtn = el('button', { type: 'button', id: 'bookmark-delete', class: 'pr-danger', text: 'Delete' });
    const exportBtn = el('button', { type: 'button', id: 'bookmark-export', text: 'Export' });
    const importBtn = el('button', { type: 'button', id: 'bookmark-import', text: 'Import' });
    const jsonArea = el('textarea', { id: 'bookmark-json', rows: '4', spellcheck: 'false', 'aria-label': 'Bookmark JSON', placeholder: 'Paste bookmark JSON here, then Import' });

    const bookmarks = el('fieldset', { class: 'pr-bookmarks' }, [
        el('legend', { text: 'Bookmarks' }),
        el('div', { class: 'pr-row' }, [nameInput, saveBtn]),
        el('div', { class: 'pr-row' }, [bookmarkSelect, applyBtn, deleteBtn]),
        jsonArea,
        el('div', { class: 'pr-row' }, [exportBtn, importBtn])
    ]);

    const status = el('p', { id: 'pose-status', class: 'pr-status', role: 'status', 'aria-live': 'polite' });

    body.append(grid, bookmarks, status);
    root.append(header, body);
    container.appendChild(root);

    return {
        root, toggleBtn, resetBtn, nameInput, saveBtn, bookmarkSelect, applyBtn, deleteBtn, exportBtn, importBtn, jsonArea, status,
        pose: { px: px.input, py: py.input, pz: pz.input, rx: rx.input, ry: ry.input, rz: rz.input, scale: scale.input }
    };
}
