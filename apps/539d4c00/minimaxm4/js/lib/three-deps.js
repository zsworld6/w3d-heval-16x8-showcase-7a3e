/**
 * three.js + addons loader.
 *
 * The page ships an import map that resolves the bare specifiers `three` and
 * `three/addons/` to the preinstalled copy in ./node_modules/three (three 0.160.1).
 * That is the primary source and the one used whenever it imports cleanly.
 *
 * A self-contained copy lives in ./vendor/three (identical files, with the bare
 * `three` specifier rewritten to a relative path). It is only imported when the
 * node_modules copy cannot be loaded, so a server that does not expose
 * node_modules can never leave the page blank.
 */

const VENDOR_ROOT = '../../vendor/three/';

const ADDON_FILES = {
  OrbitControls: 'controls/OrbitControls.js',
  TransformControls: 'controls/TransformControls.js',
  GLTFLoader: 'loaders/GLTFLoader.js',
  OBJLoader: 'loaders/OBJLoader.js',
  FBXLoader: 'loaders/FBXLoader.js',
  RGBELoader: 'loaders/RGBELoader.js',
};

const resolve = (path) => new URL(path, import.meta.url).href;

/** Imports without ever producing an unhandled rejection. */
async function tryImport(specifier) {
  try {
    return { ok: true, module: await import(specifier) };
  } catch (error) {
    return { ok: false, error };
  }
}

function collect(entries, source) {
  const failed = entries.find((entry) => !entry.ok);
  if (failed) throw failed.error;
  const deps = { source, THREE: entries[0].module };
  Object.keys(ADDON_FILES).forEach((name, index) => {
    deps[name] = entries[index + 1].module[name];
  });
  return deps;
}

async function importFromNodeModules() {
  const entries = await Promise.all([
    tryImport('three'),
    ...Object.values(ADDON_FILES).map((file) => tryImport(`three/addons/${file}`)),
  ]);
  return collect(entries, 'node_modules');
}

async function importFromVendor() {
  const entries = await Promise.all([
    tryImport(resolve(VENDOR_ROOT + 'three.module.js')),
    ...Object.values(ADDON_FILES).map((file) => tryImport(resolve(VENDOR_ROOT + 'addons/' + file))),
  ]);
  return collect(entries, 'vendor');
}

async function loadDependencies() {
  try {
    return await importFromNodeModules();
  } catch (error) {
    console.warn('[wre] three.js from node_modules is unavailable, using the vendored copy.', error);
  }

  try {
    return await importFromVendor();
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    throw new Error(`Unable to load three.js (node_modules and vendor copies both failed): ${detail}`);
  }
}

const deps = await loadDependencies();

export const THREE = deps.THREE;
export const OrbitControls = deps.OrbitControls;
export const TransformControls = deps.TransformControls;
export const GLTFLoader = deps.GLTFLoader;
export const OBJLoader = deps.OBJLoader;
export const FBXLoader = deps.FBXLoader;
export const RGBELoader = deps.RGBELoader;
export const threeSource = deps.source;

export default deps;
