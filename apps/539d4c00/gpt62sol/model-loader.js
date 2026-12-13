import * as THREE from 'three';

const extensions = new Set(['obj', 'fbx', 'gltf', 'glb', 'splat']);
const extension = (name) => name.split('.').pop().toLowerCase();

export function localModels(files) {
  return files.filter(({ name }) => extensions.has(extension(name)));
}

export async function loadLocalModel(file, companions) {
  const manager = new THREE.LoadingManager();
  const urls = new Map();
  const byName = new Map(companions.map((part) => [part.name, part]));
  const getFile = (path) => {
    const name = decodeURIComponent(path.replaceAll('\\', '/').split(/[?#]/)[0].split('/').pop());
    return byName.get(name);
  };
  manager.setURLModifier((path) => {
    if (/^(data|blob):/i.test(path)) return path;
    const part = getFile(path);
    if (!part) return 'data:application/octet-stream;base64,';
    if (!urls.has(part)) urls.set(part, URL.createObjectURL(part));
    return urls.get(part);
  });

  let model;
  try {
    switch (extension(file.name)) {
      case 'obj': {
        const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
        const loader = new OBJLoader(manager);
        const text = await file.text();
        const library = /^\s*mtllib\s+([^\r\n]+)/m.exec(text);
        const materials = library && getFile(library[1].trim());
        if (materials) {
          const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js');
          loader.setMaterials(new MTLLoader(manager).parse(await materials.text(), ''));
        }
        model = loader.parse(text);
        break;
      }
      case 'fbx': {
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
        model = new FBXLoader(manager).parse(await file.arrayBuffer(), '');
        break;
      }
      case 'gltf':
      case 'glb': {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '');
        model = gltf.scene;
        break;
      }
      case 'splat': {
        const { readSplat } = await import('./splat.js');
        model = readSplat(await file.arrayBuffer());
        break;
      }
    }
  } finally {
    if (urls.size) {
      const release = () => urls.forEach((url) => URL.revokeObjectURL(url));
      manager.onLoad = release;
      setTimeout(release, 60000);
    }
  }
  if (!model || new THREE.Box3().setFromObject(model).isEmpty()) throw new Error('No geometry found.');
  return model;
}
