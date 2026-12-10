import {
  STORAGE_KEY,
  WorldSerializationError,
  countNodes,
  deserializeWorld,
  serializeWorld,
  validateSnapshot,
} from './world-serialization.js';

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return window.localStorage;
  } catch {
    throw new WorldSerializationError(
      'Local storage is unavailable in this browser. Your scene was not changed.',
      'STORAGE_UNAVAILABLE'
    );
  }
}

function storageError(error, action) {
  if (error instanceof WorldSerializationError) return error;
  const quota = error && (error.name === 'QuotaExceededError' || error.code === 22);
  if (quota) {
    return new WorldSerializationError(
      'Not enough local storage space to save this world. The previous saved world was kept.',
      'QUOTA_EXCEEDED'
    );
  }
  return new WorldSerializationError(
    `Local storage ${action} failed. Your scene was not changed.`,
    'STORAGE_UNAVAILABLE'
  );
}

export function createWorldPersistence({ storage, key = STORAGE_KEY, now = () => new Date() } = {}) {
  function saveWorld(objects) {
    const target = resolveStorage(storage);
    const snapshot = serializeWorld(objects, { savedAt: now().toISOString() });
    const raw = JSON.stringify(snapshot);
    try {
      target.setItem(key, raw);
    } catch (error) {
      throw storageError(error, 'save');
    }
    return { snapshot, raw, objectCount: countNodes(snapshot.objects) };
  }

  function loadWorld() {
    const target = resolveStorage(storage);
    let raw;
    try {
      raw = target.getItem(key);
    } catch (error) {
      throw storageError(error, 'read');
    }
    if (raw === null || raw === undefined) return null;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new WorldSerializationError(
        'Saved world is corrupt and could not be parsed. Your current scene was not changed.',
        'INVALID_SNAPSHOT'
      );
    }
    try {
      const result = deserializeWorld(parsed);
      return { ...result, raw };
    } catch (error) {
      if (error instanceof WorldSerializationError) {
        throw new WorldSerializationError(
          `Saved world is corrupt or unsupported: ${error.message} Your current scene was not changed.`,
          'INVALID_SNAPSHOT',
          error.details
        );
      }
      throw error;
    }
  }

  function clearSavedWorld() {
    const target = resolveStorage(storage);
    try {
      target.removeItem(key);
    } catch (error) {
      throw storageError(error, 'clear');
    }
  }

  function inspectSavedWorld() {
    const target = resolveStorage(storage);
    let raw;
    try {
      raw = target.getItem(key);
    } catch (error) {
      throw storageError(error, 'read');
    }
    if (raw === null || raw === undefined) return null;
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new WorldSerializationError('Saved world is corrupt.', 'INVALID_SNAPSHOT');
    }
    const snapshot = validateSnapshot(parsed);
    return { snapshot, raw, objectCount: countNodes(snapshot.objects) };
  }

  return { key, saveWorld, loadWorld, clearSavedWorld, inspectSavedWorld };
}
