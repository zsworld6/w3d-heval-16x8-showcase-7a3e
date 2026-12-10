/**
 * Loads three.js and OrbitControls.
 *
 * The import map in index.html resolves the bare `three` and `three/addons/`
 * specifiers to the preinstalled package in ./node_modules. The copy under
 * /vendor is a fallback for hosts that do not serve node_modules, so the
 * scene still renders without any network access. Both paths load the same
 * three.js 0.160.1, and each path keeps OrbitControls and the app on a single
 * module instance.
 */
export async function loadThree() {
  try {
    const [THREE, controls] = await Promise.all([
      import('three'),
      import('three/addons/controls/OrbitControls.js'),
    ]);
    return { THREE, OrbitControls: controls.OrbitControls };
  } catch {
    const [THREE, controls] = await Promise.all([
      import('../vendor/three/three.module.min.js'),
      import('../vendor/three/OrbitControls.js'),
    ]);
    return { THREE, OrbitControls: controls.OrbitControls };
  }
}
