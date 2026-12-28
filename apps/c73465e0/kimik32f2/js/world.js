import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  STORAGE_KEY,
  SnapshotError,
  UnsupportedObjectError,
  createSnapshot,
  serializeObject3D,
  validateSnapshot,
  buildStagedObjects,
  disposeObject3D,
  countSnapshotObjects,
  makeUserDataJsonSafe,
} from './serialization.js';

function plural(n, word) {
  if (n === 1) return `1 ${word}`;
  if (word === 'mesh') return `${n} meshes`;
  return `${n} ${word}s`;
}

function safeCloneForExport(object) {
  const saved = [];
  object.traverse((node) => {
    saved.push([node, node.userData]);
    node.userData = makeUserDataJsonSafe(node.userData || {}) || {};
  });
  try {
    const cloned = object.clone(true);
    cloned.traverse((node) => {
      if (node.isMesh && node.material && !Array.isArray(node.material) && !node.material.color) {
        node.material = new THREE.MeshStandardMaterial({
          color: 0xcccccc,
          wireframe: node.material.wireframe === true,
          flatShading: node.material.flatShading === true,
        });
      }
    });
    return cloned;
  } finally {
    for (const [node, ud] of saved) node.userData = ud;
  }
}

export class WorldManager {
  constructor({ scene, camera, envObjects, onStatus, onObjectsChanged, onSelectionChanged }) {
    this.scene = scene;
    this.camera = camera;
    this.envObjects = envObjects || new Set();
    this.onStatus = onStatus || (() => {});
    this.onObjectsChanged = onObjectsChanged || (() => {});
    this.onSelectionChanged = onSelectionChanged || (() => {});
    this.selectedObject = null;
    this.transformControls = null;
    this.transformMode = 'translate';
    this.lastStatus = { state: 'idle', text: '' };
    this.addCounter = 0;
  }

  setStatus(state, text) {
    this.lastStatus = { state, text };
    this.onStatus(state, text);
  }

  getUserRoots() {
    return this.scene.children.filter((obj) => !this.envObjects.has(obj) && !obj.userData?.isEnvironment);
  }

  isDescendantOf(obj, ancestor) {
    let cur = obj;
    while (cur) {
      if (cur === ancestor) return true;
      cur = cur.parent;
    }
    return false;
  }

  isUserObjectInScene(obj) {
    if (!obj) return false;
    let cur = obj;
    while (cur && cur !== this.scene) cur = cur.parent;
    return cur === this.scene && !this.envObjects.has(obj);
  }

  sanitizeHierarchyUserData(root) {
    root.traverse((node) => {
      node.userData = makeUserDataJsonSafe(node.userData || {}) || {};
    });
  }

  addUserObject(obj, { select = true, position = null } = {}) {
    if (!(obj instanceof THREE.Object3D)) {
      throw new SnapshotError('Only THREE.Object3D instances can be added to the world.');
    }
    this.sanitizeHierarchyUserData(obj);
    obj.userData.isUserCreated = true;
    if (!obj.userData.id) obj.userData.id = obj.uuid;
    if (!obj.name) obj.name = typeof obj.userData.name === 'string' && obj.userData.name ? obj.userData.name : `Object ${++this.addCounter}`;
    if (!obj.userData.name) obj.userData.name = obj.name;

    obj.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });

    if (position && Array.isArray(position) && position.length === 3) {
      obj.position.set(position[0], position[1], position[2]);
    }

    this.scene.add(obj);
    if (select) this.setSelectedObject(obj);
    this.onObjectsChanged();
    return obj;
  }

  removeUserObject(obj) {
    if (!obj) return false;
    let root = obj;
    while (root.parent && root.parent !== this.scene) root = root.parent;
    if (root.parent !== this.scene || this.envObjects.has(root)) return false;

    if (this.selectedObject && this.isDescendantOf(this.selectedObject, root)) {
      this.setSelectedObject(null);
    }
    this.scene.remove(root);
    disposeObject3D(root);
    this.onObjectsChanged();
    return true;
  }

  clearUserObjects() {
    const roots = this.getUserRoots();
    this.setSelectedObject(null);
    for (const root of roots) {
      this.scene.remove(root);
      disposeObject3D(root);
    }
    this.onObjectsChanged();
    return roots.length;
  }

  setSelectedObject(obj) {
    if (obj && (!this.isUserObjectInScene(obj) || this.envObjects.has(obj))) obj = null;
    this.selectedObject = obj;
    if (this.transformControls) {
      if (obj) {
        try {
          this.transformControls.attach(obj);
        } catch (_) {
          // Ignore attachment errors for unsupported helper internals
        }
      } else {
        this.transformControls.detach();
      }
    }
    this.onSelectionChanged(obj);
  }

  setTransformMode(mode) {
    if (!['translate', 'rotate', 'scale'].includes(mode)) return;
    this.transformMode = mode;
    if (this.transformControls) this.transformControls.setMode(mode);
    this.onSelectionChanged(this.selectedObject);
  }

  cycleTransformMode() {
    const modes = ['translate', 'rotate', 'scale'];
    const next = modes[(modes.indexOf(this.transformMode) + 1) % modes.length];
    this.setTransformMode(next);
    return next;
  }

  saveWorld() {
    const roots = this.getUserRoots();
    let snapshot;
    let json;
    try {
      snapshot = createSnapshot(roots);
      const check = validateSnapshot(snapshot);
      if (!check.valid) {
        throw new SnapshotError(check.errors[0] || 'Snapshot validation failed');
      }
      json = JSON.stringify(snapshot);
    } catch (err) {
      const msg = err instanceof SnapshotError
        ? err.message
        : `Serialization failed: ${err.message}`;
      const full = `Save aborted: ${msg}. Existing saved world was not overwritten.`;
      console.warn('[Vibe Draw] Save World aborted:', msg);
      this.setStatus('error', full);
      return { ok: false, code: err.code || 'SERIALIZATION_ERROR', message: full, error: msg };
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, json);
    } catch (err) {
      const msg = `Save failed: localStorage is unavailable (${err.message}). Nothing was overwritten.`;
      console.warn('[Vibe Draw]', msg);
      this.setStatus('error', msg);
      return { ok: false, code: 'STORAGE_ERROR', message: msg, error: err.message };
    }

    const stats = countSnapshotObjects(roots);
    const message = `World saved to localStorage (${plural(roots.length, 'top-level object')}, ${plural(stats.meshes, 'mesh')}).`;
    this.setStatus('success', message);
    this.onObjectsChanged();
    return { ok: true, message, snapshot };
  }

  loadWorld({ autoRestore = false } = {}) {
    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      const message = `Load failed: cannot read localStorage (${err.message}). Current scene was not modified.`;
      console.warn('[Vibe Draw]', message);
      this.setStatus('error', message);
      return { ok: false, code: 'STORAGE_READ_ERROR', message };
    }

    if (raw === null || raw === undefined) {
      if (autoRestore) {
        this.setStatus('idle', 'Ready — no saved world in localStorage. Add objects and click Save World to persist offline.');
        return { ok: true, empty: true, message: 'No saved world present.' };
      }
      const message = 'No saved world found in localStorage. Click Save World to store one first.';
      this.setStatus('warning', message);
      return { ok: false, code: 'NO_SAVED_WORLD', message };
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const message = autoRestore
        ? 'Auto-restore rejected corrupt saved world: localStorage snapshot is not valid JSON. Scene left unchanged.'
        : 'Load World rejected corrupt snapshot: invalid JSON. Current scene was not modified.';
      console.warn('[Vibe Draw]', message, err.message);
      this.setStatus('error', message);
      return { ok: false, code: 'CORRUPT_JSON', message };
    }

    const validation = validateSnapshot(parsed);
    if (!validation.valid) {
      const reason = validation.errors.slice(0, 2).join('; ');
      const message = autoRestore
        ? `Auto-restore rejected invalid saved world (${reason}). Scene left unchanged.`
        : `Load World rejected invalid snapshot (${reason}). Current scene was not modified.`;
      console.warn('[Vibe Draw]', message);
      this.setStatus('error', message);
      return { ok: false, code: 'INVALID_SNAPSHOT', message, errors: validation.errors };
    }

    let stagedRoots;
    try {
      stagedRoots = buildStagedObjects(parsed);
    } catch (err) {
      const reason = err.message || 'construction failed';
      const message = autoRestore
        ? `Auto-restore failed while building objects (${reason}). Scene left unchanged.`
        : `Load World failed while building objects (${reason}). Current scene was not modified.`;
      console.warn('[Vibe Draw]', message);
      this.setStatus('error', message);
      return { ok: false, code: err.code || 'BUILD_ERROR', message };
    }

    // Atomic commit: only now mutate the live scene.
    this.setSelectedObject(null);
    const previousRoots = this.getUserRoots();
    for (const prev of previousRoots) {
      this.scene.remove(prev);
      disposeObject3D(prev);
    }
    for (const root of stagedRoots) {
      this.scene.add(root);
    }

    const stats = countSnapshotObjects(stagedRoots);
    const message = autoRestore
      ? `Auto-restored saved world from localStorage (${plural(stagedRoots.length, 'top-level object')}, ${plural(stats.nodes, 'node')}).`
      : `World loaded from localStorage (${plural(stagedRoots.length, 'top-level object')}).`;

    this.setStatus('success', message);
    this.onObjectsChanged();
    return { ok: true, message, count: stagedRoots.length, objects: stagedRoots };
  }

  clearSavedWorld() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      const message = `Could not clear saved world: localStorage error (${err.message}).`;
      this.setStatus('error', message);
      return { ok: false, message };
    }
    const message = 'Saved world cleared from localStorage. Current scene objects were kept.';
    this.setStatus('success', message);
    return { ok: true, message };
  }

  getStoredObjects() {
    return this.getUserRoots().map((root) => serializeObject3D(root));
  }

  addObjectFromCode(code) {
    try {
      if (typeof code !== 'string' || !code.trim()) return null;
      const factory = new Function('THREE', code);
      const object = factory(THREE);
      if (!(object instanceof THREE.Object3D)) {
        console.warn('[Vibe Draw] Code must return a THREE.Object3D, THREE.Mesh, or THREE.Group.');
        this.setStatus('warning', 'Code did not return a THREE.Object3D. Nothing was added.');
        return null;
      }
      return this.addUserObject(object, { select: true });
    } catch (err) {
      console.warn('[Vibe Draw] Error executing object code:', err.message);
      this.setStatus('error', `Code error: ${err.message}`);
      return null;
    }
  }

  exportScene({ download = true } = {}) {
    return new Promise((resolve, reject) => {
      const exportScene = new THREE.Scene();
      const candidates = [];
      this.scene.traverse((object) => {
        if (object !== this.scene && object.userData && object.userData.isUserCreated === true && !this.envObjects.has(object)) {
          let parent = object.parent;
          let hasUserAncestor = false;
          while (parent && parent !== this.scene) {
            if (parent.userData && parent.userData.isUserCreated === true) {
              hasUserAncestor = true;
              break;
            }
            parent = parent.parent;
          }
          if (!hasUserAncestor) candidates.push(object);
        }
      });

      for (const root of candidates) {
        exportScene.add(safeCloneForExport(root));
      }

      if (exportScene.children.length === 0) {
        console.warn('No user-created objects found to export');
        if (typeof window.alert === 'function') {
          window.alert('No user-created objects found to export. Try creating some objects first.');
        }
        resolve(null);
        return;
      }

      const exporter = new GLTFExporter();
      exporter.parse(
        exportScene,
        (gltf) => {
          if (download) {
            try {
              const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'scene.gltf';
              link.style.display = 'none';
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              setTimeout(() => URL.revokeObjectURL(url), 10000);
            } catch (err) {
              console.warn('[Vibe Draw] Could not trigger download:', err.message);
            }
          }
          resolve(gltf);
        },
        (error) => {
          const message = (error && error.message) || String(error);
          console.error('An error happened during export:', error);
          if (typeof window.alert === 'function') {
            window.alert('Failed to export scene: ' + message);
          }
          reject(new Error(message));
        },
        { binary: false }
      );
    });
  }
}
