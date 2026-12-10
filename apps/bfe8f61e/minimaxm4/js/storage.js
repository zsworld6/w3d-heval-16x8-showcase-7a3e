import { isPlainObject, validateLayout, cloneLayout } from './model.js';

export const STORAGE_KEY = 'exhibit-layout-studio.revisions.v1';
const STORE_VERSION = 1;

function openLocalStorage() {
  try {
    const storage = window.localStorage;
    const probe = `${STORAGE_KEY}.probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

function decode(raw) {
  if (typeof raw !== 'string') return [];
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(data) || !Array.isArray(data.revisions)) return null;
  const entries = [];
  for (const entry of data.revisions) {
    if (!isPlainObject(entry) || typeof entry.name !== 'string' || entry.name.trim() === '') continue;
    if (typeof entry.savedAt !== 'string') continue;
    const result = validateLayout(entry.layout);
    if (!result.ok) continue;
    entries.push({ name: entry.name.trim(), savedAt: entry.savedAt, layout: result.layout });
  }
  return entries;
}

export function createRevisionStore(storage = openLocalStorage()) {
  let entries = [];
  let persistent = storage !== null;
  let unreadable = false;

  function load() {
    unreadable = false;
    if (!storage) return entries;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      const decoded = decode(raw);
      if (decoded === null) {
        unreadable = raw !== null;
      } else {
        entries = decoded;
      }
    } catch {
      persistent = false;
    }
    return entries;
  }

  function persist() {
    if (!storage) return false;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORE_VERSION, revisions: entries }));
      persistent = true;
      return true;
    } catch {
      persistent = false;
      return false;
    }
  }

  load();

  return {
    list() {
      return entries.map((entry) => ({ name: entry.name, savedAt: entry.savedAt, layout: cloneLayout(entry.layout) }));
    },
    save(name, layout, savedAt) {
      const replaced = entries.some((entry) => entry.name === name);
      entries = entries.filter((entry) => entry.name !== name);
      entries.unshift({ name, savedAt, layout: cloneLayout(layout) });
      const stored = persist();
      return { replaced, stored };
    },
    remove(name) {
      const before = entries.length;
      entries = entries.filter((entry) => entry.name !== name);
      if (entries.length === before) return false;
      persist();
      return true;
    },
    reload: load,
    isPersistent: () => persistent,
    wasUnreadable: () => unreadable,
  };
}
