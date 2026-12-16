export const byId = id => document.getElementById(id);
export const axes = [
    { label: 'X', color: '#ff808b' },
    { label: 'Y', color: '#69ddad' },
    { label: 'Z', color: '#7faeff' }
];
const icons = {
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2 M12 17h.01',
    cube: 'M12 2 21 7v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
    expand: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
    minus: 'M5 12h14', plus: 'M5 12h14 M12 5v14', close: 'M6 6l12 12 M18 6 6 18',
    focus: 'M3 9V5q0-2 2-2h4 M15 3h4q2 0 2 2v4 M21 15v4q0 2-2 2h-4 M9 21H5q-2 0-2-2v-4 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    image: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2 M6 21l10-11 5 5 M10 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    sliders: 'M3 6h4m4 0h10 M3 12h10m4 0h4 M3 18h4m4 0h10 M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    reset: 'M3 4v6h6 M3 10a9 9 0 1 1 2 8',
    bookmark: 'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z',
    upload: 'M4 15v5h16v-5 M12 15V3 M7 8l5-5 5 5',
    download: 'M4 15v5h16v-5 M12 3v12 M7 10l5 5 5-5',
    trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(element => element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon)));
byId('help').onclick = () => byId('guide').showModal();
document.querySelectorAll('dialog [title="Close"], #cancel').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
});

const key = 'sketchsphere.pose-review.v1';
const baseline = { position: [0, -1, 0], rotationDeg: [-90, 0, 0], scale: 0.04 };
const limits = { position: 100, rotationDeg: 360, camera: 1000 };
const scaleBounds = { min: 0.001, max: 1 };

function exactFields(value, fields, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== fields.length || !fields.every(field => Object.hasOwn(value, field))) {
        throw new Error(`${label} must contain exactly: ${fields.join(', ')}.`);
    }
}

function validateVector(value, label, limit) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every(number => Number.isFinite(number) && Math.abs(number) <= limit)) {
        throw new Error(`${label} must be an array of three numbers from −${limit} to ${limit}.`);
    }
}

function validatePose(model) {
    exactFields(model, ['position', 'rotationDeg', 'scale'], 'Model');
    validateVector(model.position, 'Position', limits.position);
    validateVector(model.rotationDeg, 'Rotation', limits.rotationDeg);
    if (!Number.isFinite(model.scale) || model.scale < scaleBounds.min || model.scale > scaleBounds.max) {
        throw new Error(`Scale must be between ${scaleBounds.min} and ${scaleBounds.max}.`);
    }
}

function validate(bookmark) {
    exactFields(bookmark, ['version', 'name', 'model', 'camera'], 'Bookmark');
    const { version, name, model, camera } = bookmark;
    if (version !== 1) throw new Error('Expected bookmark version 1.');
    if (typeof name !== 'string' || !name.trim()) throw new Error('Enter a non-empty bookmark name.');
    validatePose(model);
    exactFields(camera, ['position', 'target'], 'Camera');
    validateVector(camera.position, 'Camera position', limits.camera);
    validateVector(camera.target, 'Camera target', limits.camera);
    const distance = Math.hypot(...camera.position.map((value, index) => value - camera.target[index]));
    if (distance < 0.01 || distance > 1000) throw new Error('Camera and target must be 0.01 to 1000 units apart.');
    return { version, name: name.trim(), model, camera };
}

function createPosePanel(applyModel) {
    const fields = byId('fields');
    const scale = byId('scale');
    const slider = byId('slider');
    const error = byId('pose-error');
    for (const [field, label] of [['position', 'Position'], ['rotationDeg', 'Rotation']]) {
        fields.insertAdjacentHTML('beforeend', `<div class="label">${label}${field === 'rotationDeg' ? ' <span>(°)</span>' : ''}</div>
            <div class="vector">${axes.map(axis => `<label class="axis" style="color:${axis.color}">${axis.label}
                <input type="number" step="any" min="-${limits[field]}" max="${limits[field]}" aria-label="${label} ${axis.label}" class="${field}"></label>`).join('')}</div>`);
    }
    Object.assign(scale, scaleBounds, { step: 'any' });
    Object.assign(slider, { min: scaleBounds.min, max: 0.12, step: 0.001 });
    const inputs = [...fields.querySelectorAll('input'), scale];
    function readPose() {
        const values = inputs.map(input => input.valueAsNumber);
        const model = { position: values.slice(0, 3), rotationDeg: values.slice(3, 6), scale: values[6] };
        validatePose(model);
        return model;
    }
    function update() {
        try {
            const model = readPose();
            error.textContent = '';
            slider.max = Math.max(0.12, model.scale);
            slider.value = model.scale;
            slider.style.setProperty('--fill', `${100 * (slider.value - slider.min) / (slider.max - slider.min)}%`);
            applyModel(model);
        } catch (problem) {
            error.textContent = problem.message;
        }
    }
    function setPose(model) {
        const values = [...model.position, ...model.rotationDeg, model.scale];
        inputs.forEach((input, index) => input.value = values[index]);
        update();
    }
    inputs.forEach(input => input.oninput = update);
    slider.oninput = () => {
        scale.value = slider.value;
        update();
    };
    byId('reset').onclick = () => setPose(baseline);
    setPose(baseline);
    return { readPose, setPose };
}

export function setupReview(applyModel, captureCamera, restoreCamera) {
    const { readPose, setPose } = createPosePanel(applyModel);
    const message = byId('message');
    const name = byId('name');
    const list = byId('list');
    const cameraUps = new WeakMap();
    let bookmarks = [];
    let selected = null;

    function refresh() {
        message.textContent = '';
        byId('count').value = bookmarks.length;
        byId('empty').hidden = bookmarks.length !== 0;
        byId('export').disabled = !selected;
        list.replaceChildren();
        for (const item of bookmarks) {
            const row = document.createElement('div');
            row.className = item === selected ? 'row selected' : 'row';
            row.innerHTML = `<button aria-pressed="${item === selected}">${icon('bookmark')}</button><button title="Delete bookmark">${icon('trash')}</button>`;
            row.firstChild.append(item.name);
            row.firstChild.onclick = () => commit(bookmarks, item, true);
            row.lastChild.onclick = () => {
                if (!confirm(`Delete “${item.name}”?`)) return;
                commit(bookmarks.filter(entry => entry !== item), selected === item ? null : selected);
            };
            list.append(row);
        }
    }

    function restore(item) {
        setPose(item.model);
        restoreCamera(item.camera, cameraUps.get(item));
    }

    function commit(items, current, apply = false) {
        try {
            localStorage.setItem(key, JSON.stringify({
                bookmarks: items, selected: current?.name ?? null,
                cameraUps: items.map(item => cameraUps.get(item))
            }));
        } catch {
            message.textContent = 'Could not save to browser storage.';
            return false;
        }
        bookmarks = items;
        selected = current;
        if (apply) restore(current);
        refresh();
        return true;
    }

    function save(item, apply) {
        const existing = bookmarks.find(entry => entry.name === item.name);
        if (existing && !confirm(`Overwrite “${item.name}”?`)) return false;
        const items = existing ? bookmarks.map(entry => entry === existing ? item : entry) : [...bookmarks, item];
        return commit(items, item, apply);
    }

    byId('save').onsubmit = event => {
        event.preventDefault();
        try {
            const { up, ...camera } = captureCamera();
            const item = validate({ version: 1, name: name.value, model: readPose(), camera });
            cameraUps.set(item, up);
            if (save(item, false)) name.value = '';
        } catch (error) {
            message.textContent = error.message;
        }
    };
    name.oninput = () => message.textContent = '';

    const dialog = byId('transfer');
    const json = byId('json');
    const error = byId('error');
    function openTransfer(exporting) {
        byId('title').textContent = exporting ? 'Export JSON' : 'Import JSON';
        byId('submit').textContent = exporting ? 'Download JSON' : 'Import';
        error.textContent = '';
        json.readOnly = exporting;
        json.value = exporting ? JSON.stringify(selected, null, 2) : '';
        dialog.showModal();
        json.select();
    }
    byId('import').onclick = () => openTransfer(false);
    byId('export').onclick = () => openTransfer(true);
    byId('submit').onclick = () => {
        if (json.readOnly) {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([json.value], { type: 'application/json' }));
            link.download = `${selected.name}.json`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            dialog.close();
            return;
        }
        try {
            error.textContent = '';
            const item = validate(JSON.parse(json.value));
            if (save(item, true)) dialog.close();
            else error.textContent = message.textContent;
        } catch (problem) {
            error.textContent = problem instanceof SyntaxError ? 'Invalid JSON. Check the syntax and try again.' : problem.message;
        }
    };

    try {
        const data = JSON.parse(localStorage.getItem(key));
        if (data) {
            bookmarks = data.bookmarks.map(validate);
            bookmarks.forEach((item, index) => {
                const up = data.cameraUps?.[index];
                if (Array.isArray(up) && up.length === 3 && up.every(Number.isFinite) && Math.abs(Math.hypot(...up) - 1) < 1e-6) {
                    cameraUps.set(item, up);
                }
            });
            selected = bookmarks.find(item => item.name === data.selected) ?? null;
            if (selected) restore(selected);
        }
        refresh();
    } catch {
        message.textContent = 'Could not read saved bookmarks.';
    }
}
