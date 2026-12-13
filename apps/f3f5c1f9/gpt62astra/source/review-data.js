export const baseline = { position: [0, -1, 0], rotationDeg: [-90, 0, 0], scale: 0.04 };
export const bounds = { position: [-1000, 1000], rotationDeg: [-360, 360], scale: [0.001, 100] };
export const storageKey = 'sketchsphere.pose-review.v1';

function fields(value, expected, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== expected.length || !expected.every(key => Object.hasOwn(value, key))) {
        throw new Error(`${label} must contain exactly: ${expected.join(', ')}.`);
    }
}

function number(value, [min, max], label) {
    if (!Number.isFinite(value) || value < min || value > max) {
        throw new Error(`${label} must be a finite number between ${min} and ${max}.`);
    }
}

function vector(value, range, label) {
    if (!Array.isArray(value) || value.length !== 3) throw new Error(`${label} must be an array of three numbers.`);
    value.forEach(component => number(component, range, label));
}

export function validate(record) {
    fields(record, ['version', 'name', 'model', 'camera'], 'Bookmark');
    if (record.version !== 1) throw new Error('Unsupported bookmark version. Expected version 1.');
    if (typeof record.name !== 'string' || !record.name.trim()) throw new Error('Enter a non-empty bookmark name.');
    fields(record.model, ['position', 'rotationDeg', 'scale'], 'Model');
    fields(record.camera, ['position', 'target'], 'Camera');
    vector(record.model.position, bounds.position, 'Model position');
    vector(record.model.rotationDeg, bounds.rotationDeg, 'Rotation');
    number(record.model.scale, bounds.scale, 'Uniform scale');
    vector(record.camera.position, bounds.position, 'Camera position');
    vector(record.camera.target, bounds.position, 'Camera target');
    if (Math.hypot(...record.camera.position.map((value, index) => value - record.camera.target[index])) < 0.000001) {
        throw new Error('Camera position must be separate from its target.');
    }
    return { ...record, name: record.name.trim() };
}
