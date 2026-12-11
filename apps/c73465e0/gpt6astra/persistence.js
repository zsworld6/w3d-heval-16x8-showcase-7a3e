import * as THREE from 'three';

export const STORAGE_KEY = 'vibe-draw.world.v1';
const geometries = {
  BoxGeometry: ['width', 'height', 'depth', 'widthSegments', 'heightSegments', 'depthSegments'],
  SphereGeometry: ['radius', 'widthSegments', 'heightSegments', 'phiStart', 'phiLength', 'thetaStart', 'thetaLength'],
  CylinderGeometry: ['radiusTop', 'radiusBottom', 'height', 'radialSegments', 'heightSegments', 'openEnded', 'thetaStart', 'thetaLength'],
  ConeGeometry: ['radius', 'height', 'radialSegments', 'heightSegments', 'openEnded', 'thetaStart', 'thetaLength'],
  TorusGeometry: ['radius', 'tube', 'radialSegments', 'tubularSegments', 'arc'],
  TorusKnotGeometry: ['radius', 'tube', 'tubularSegments', 'radialSegments', 'p', 'q'],
  PlaneGeometry: ['width', 'height', 'widthSegments', 'heightSegments'],
  CircleGeometry: ['radius', 'segments', 'thetaStart', 'thetaLength'],
  RingGeometry: ['innerRadius', 'outerRadius', 'thetaSegments', 'phiSegments', 'thetaStart', 'thetaLength'],
  DodecahedronGeometry: ['radius', 'detail'], IcosahedronGeometry: ['radius', 'detail'],
  OctahedronGeometry: ['radius', 'detail'], TetrahedronGeometry: ['radius', 'detail'],
  CapsuleGeometry: ['radius', 'length', 'capSegments', 'radialSegments'],
};
const materialTypes = new Set(['MeshStandardMaterial', 'MeshBasicMaterial', 'MeshPhongMaterial', 'MeshLambertMaterial', 'MeshNormalMaterial', 'MeshPhysicalMaterial']);
const materialFields = ['color', 'emissive', 'specular', 'attenuationColor', 'sheenColor', 'specularColor', 'opacity', 'transparent', 'alphaTest', 'side', 'shadowSide', 'visible', 'depthTest', 'depthWrite', 'colorWrite', 'flatShading', 'wireframe', 'wireframeLinewidth', 'roughness', 'metalness', 'emissiveIntensity', 'shininess', 'reflectivity', 'refractionRatio', 'fog', 'toneMapped', 'vertexColors', 'blending', 'blendSrc', 'blendDst', 'blendEquation', 'premultipliedAlpha', 'dithering', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'clearcoat', 'clearcoatRoughness', 'ior', 'transmission', 'thickness', 'attenuationDistance', 'sheen', 'sheenRoughness', 'specularIntensity', 'iridescence', 'iridescenceIOR', 'anisotropy', 'anisotropyRotation'];
materialFields.push('envMapIntensity', 'lightMapIntensity', 'aoMapIntensity', 'alphaHash', 'alphaToCoverage', 'forceSinglePass', 'blendColor', 'blendAlpha', 'depthFunc');
const fail = message => { throw new Error(message); };
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const number = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e6;
function jsonSafe(value, seen = new Set(), depth = 0) {
  if (depth > 40) fail('User data is too deeply nested.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  if ((!plain(value) && !Array.isArray(value)) || seen.has(value)) fail('User data must be JSON-safe (no cycles or references).');
  seen.add(value);
  const result = Array.isArray(value) ? value.map(v => jsonSafe(v, seen, depth + 1)) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonSafe(v, seen, depth + 1)]));
  seen.delete(value);
  return result;
}
function vector(v, length) { if (!Array.isArray(v) || v.length !== length || !v.every(number)) fail('Invalid transform or color.'); return v; }
function identity(v) { if (typeof v !== 'string' || !v.length || v.length > 200) fail('Invalid object ID.'); return v; }
function makeGeometry(data) {
  if (!plain(data) || !Object.hasOwn(geometries, data.type) || !plain(data.parameters)) fail('Unsupported geometry.');
  const keys = geometries[data.type];
  if (Object.keys(data.parameters).length !== keys.length) fail('Invalid geometry parameters.');
  const args = keys.map(key => {
    const value = data.parameters[key];
    if (key === 'openEnded') { if (typeof value !== 'boolean') fail('Invalid geometry flag.'); }
    else {
      if (!number(value)) fail('Invalid geometry parameter: ' + key);
      if (/Segments|segments/.test(key) && (!Number.isInteger(value) || value < 1 || value > 128)) fail('Geometry segments must be between 1 and 128.');
      if (key === 'detail' && (!Number.isInteger(value) || value < 0 || value > 4)) fail('Unsupported geometry detail.');
    }
    return value;
  });
  return new THREE[data.type](...args);
}
function materialData(mat) {
  if (!materialTypes.has(mat.type) || mat.constructor !== THREE[mat.type]) fail('Unsupported material: ' + mat.type);
  if (Object.values(mat).some(v => v?.isTexture) || mat.clippingPlanes?.length || mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) fail('Textures and custom shaders cannot be saved offline.');
  const defaults = new THREE[mat.type]();
  const metadata = new Set(['id', 'uuid', 'name', 'userData', 'version', '_listeners']);
  // Reject customized properties outside the supported schema instead of silently dropping them.
  try {
    for (const key of Object.keys(mat)) {
      if (metadata.has(key) || materialFields.includes(key) || Object.is(mat[key], defaults[key])) continue;
      if (typeof mat[key] === 'function' || JSON.stringify(mat[key]) !== JSON.stringify(defaults[key])) fail('Unsupported material property: ' + key);
    }
  } finally { defaults.dispose(); }
  const properties = {};
  for (const key of materialFields) if (key in mat) {
    const v = mat[key];
    properties[key] = v?.isColor ? v.toArray() : v === Infinity ? 'Infinity' : v;
  }
  return { type: mat.type, id: mat.uuid, name: mat.name, userData: jsonSafe(mat.userData), properties };
}
function makeMaterial(data) {
  if (!plain(data) || !materialTypes.has(data.type) || !plain(data.properties) || typeof data.name !== 'string' || !plain(data.userData)) fail('Invalid material.');
  const mat = new THREE[data.type]();
  try {
    const expected = materialFields.filter(key => key in mat);
    if (expected.length !== Object.keys(data.properties).length || expected.some(key => !Object.hasOwn(data.properties, key))) fail('Incomplete material properties.');
    mat.uuid = identity(data.id); mat.name = data.name; mat.userData = jsonSafe(data.userData);
    for (const [key, v] of Object.entries(data.properties)) {
      if (!materialFields.includes(key) || !(key in mat)) fail('Unsupported material property.');
      if (mat[key]?.isColor) mat[key].fromArray(vector(v, 3));
      else if (key === 'attenuationDistance' && v === 'Infinity') mat[key] = Infinity;
      else if ((typeof mat[key] === 'boolean' && typeof v === 'boolean') || (typeof mat[key] === 'number' && number(v)) || (mat[key] === null && (v === null || [0, 1, 2].includes(v)))) mat[key] = v;
      else fail('Invalid material property: ' + key);
    }
    return mat;
  } catch (error) { mat.dispose(); throw error; }
}
export function disposeObjects(objects) {
  for (const object of objects) object.traverse(child => {
    child.geometry?.dispose();
    if (child.material) for (const material of [].concat(child.material)) material.dispose();
  });
}
export function serializeWorld(objects) {
  const ids = new Set(); let count = 0;
  function encode(o, depth = 0) {
    if (++count > 1000 || depth > 30) fail('World is too complex to save.');
    if (!['Mesh', 'Group', 'Object3D'].includes(o.type) || o.constructor !== THREE[o.type] || o.animations.length) fail('Unsupported object: ' + (o.name || o.type));
    if (ids.has(o.uuid)) fail('Duplicate object IDs.'); ids.add(o.uuid);
    if (!o.matrixAutoUpdate) fail('Manual object matrices are unsupported.');
    const data = { id: o.uuid, type: o.type, name: o.name, userData: jsonSafe(o.userData), position: o.position.toArray(), rotation: o.rotation.toArray(), scale: o.scale.toArray(), visible: o.visible, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder, children: o.children.map(c => encode(c, depth + 1)) };
    if (o.isMesh) {
      data.geometry = { type: o.geometry.type, parameters: jsonSafe(o.geometry.parameters) };
      const rebuilt = makeGeometry(data.geometry);
      try {
        // Parameters are only lossless for unmodified primitive geometry.
        for (const key of new Set([...Object.keys(rebuilt.attributes), ...Object.keys(o.geometry.attributes)])) {
          const a = rebuilt.attributes[key]?.array, b = o.geometry.attributes[key]?.array;
          if (!a || !b || a.length !== b.length || a.some((v, i) => v !== b[i])) fail('Modified geometry cannot be saved: ' + o.name);
        }
        const a = rebuilt.index?.array, b = o.geometry.index?.array;
        if (!!a !== !!b || (a && (a.length !== b.length || a.some((v, i) => v !== b[i]))) || Object.keys(o.geometry.morphAttributes).length) fail('Unsupported mesh geometry.');
        if (JSON.stringify(rebuilt.groups) !== JSON.stringify(o.geometry.groups) || o.geometry.drawRange.start !== 0 || o.geometry.drawRange.count !== Infinity) fail('Customized geometry groups or draw ranges cannot be saved.');
      } finally { rebuilt.dispose(); }
      data.material = Array.isArray(o.material) ? o.material.map(materialData) : materialData(o.material);
    }
    return data;
  }
  const snapshot = { format: 'vibe-draw-world', version: 1, savedAt: new Date().toISOString(), objects: objects.map(o => encode(o)) };
  const text = JSON.stringify(snapshot);
  const checked = deserializeWorld(text); disposeObjects(checked.objects);
  return text;
}
export function deserializeWorld(text) {
  if (typeof text !== 'string' || text.length > 5000000) fail('Snapshot is missing or too large.');
  let snapshot; try { snapshot = JSON.parse(text); } catch { fail('Saved world contains invalid JSON.'); }
  if (!plain(snapshot) || snapshot.format !== 'vibe-draw-world' || snapshot.version !== 1 || !Array.isArray(snapshot.objects) || typeof snapshot.savedAt !== 'string' || !Number.isFinite(Date.parse(snapshot.savedAt))) fail('Invalid or unsupported world snapshot.');
  const ids = new Set(), created = []; let count = 0;
  function decode(d, depth = 0) {
    if (++count > 1000 || depth > 30 || !plain(d) || !['Mesh', 'Group', 'Object3D'].includes(d.type)) fail('Invalid or unsupported object.');
    identity(d.id); if (ids.has(d.id)) fail('Duplicate object IDs.'); ids.add(d.id);
    if (typeof d.name !== 'string' || !plain(d.userData) || !Array.isArray(d.children)) fail('Invalid object metadata.');
    vector(d.position, 3); vector(d.scale, 3);
    if (!Array.isArray(d.rotation) || d.rotation.length !== 4 || !['XYZ', 'YXZ', 'ZXY', 'ZYX', 'YZX', 'XZY'].includes(d.rotation[3])) fail('Invalid rotation.');
    vector(d.rotation.slice(0, 3), 3);
    for (const key of ['visible', 'castShadow', 'receiveShadow']) if (typeof d[key] !== 'boolean') fail('Invalid object flags.');
    if (!number(d.renderOrder)) fail('Invalid render order.');
    let o;
    if (d.type === 'Mesh') {
      const geometry = makeGeometry(d.geometry); const mats = [];
      try {
        const entries = Array.isArray(d.material) ? d.material : [d.material];
        if (!entries.length || entries.length > 32) fail('Invalid material array.');
        for (const entry of entries) mats.push(makeMaterial(entry));
        o = new THREE.Mesh(geometry, Array.isArray(d.material) ? mats : mats[0]);
      } catch (error) { geometry.dispose(); mats.forEach(m => m.dispose()); throw error; }
    } else o = new THREE[d.type]();
    created.push(o);
    o.uuid = d.id; o.name = d.name; o.userData = jsonSafe(d.userData);
    o.position.fromArray(d.position); o.rotation.fromArray(d.rotation); o.scale.fromArray(d.scale);
    for (const key of ['visible', 'castShadow', 'receiveShadow', 'renderOrder']) o[key] = d[key];
    for (const child of d.children) o.add(decode(child, depth + 1));
    return o;
  }
  try { return { objects: snapshot.objects.map(o => decode(o)), savedAt: snapshot.savedAt }; }
  catch (error) { disposeObjects(created.filter(o => !o.parent)); throw error; }
}
export function saveWorld(storage, objects) {
  const text = serializeWorld(objects);
  if (text.length > 5000000) fail('World exceeds the local snapshot size limit.');
  storage.setItem(STORAGE_KEY, text);
  return JSON.parse(text).savedAt;
}
export function loadWorld(storage) {
  const text = storage.getItem(STORAGE_KEY);
  return text === null ? null : deserializeWorld(text);
}
