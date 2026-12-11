export const KEY = 'sketchsphere.pose-review.v1';
export const baseline = { position: [0, -1, 0], rotationDeg: [-90, 0, 0], scale: 0.04 };
function fields(v, keys, label) {
 if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join() !== keys.sort().join()) throw Error(`${label} must contain exactly: ${keys.join(', ')}.`);
}
function vector(v, bound, label) {
 if (!Array.isArray(v) || v.length !== 3 || !v.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= bound)) throw Error(`${label} requires three finite numbers between -${bound} and ${bound}.`);
}
export function validateBookmark(v) {
 fields(v, ['version','name','model','camera'], 'Bookmark');
 if (v.version !== 1) throw Error('Bookmark version must be 1.');
 if (typeof v.name !== 'string' || !v.name.trim() || v.name.trim().length > 80) throw Error('Enter a bookmark name of 1 to 80 characters.');
 fields(v.model, ['position','rotationDeg','scale'], 'Model');
 fields(v.camera, ['position','target'], 'Camera');
 vector(v.model.position, 1000, 'Model position'); vector(v.model.rotationDeg, 360, 'Rotation');
 if (typeof v.model.scale !== 'number' || !Number.isFinite(v.model.scale) || v.model.scale < 0.001 || v.model.scale > 10) throw Error('Scale must be between 0.001 and 10.');
 vector(v.camera.position, 1000, 'Camera position'); vector(v.camera.target, 1000, 'Camera target');
 if (Math.hypot(...v.camera.position.map((n,i) => n-v.camera.target[i])) < 0.000001) throw Error('Camera position and target must be distinct.');
 return {...structuredClone(v), name:v.name.trim()};
}
