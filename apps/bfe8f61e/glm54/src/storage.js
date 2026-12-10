const STORAGE_KEY = 'atelier-index.revisions.v1';
const MAX_REVISIONS = 30;

export function loadRevisions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => (
      entry &&
      typeof entry.id === 'string' &&
      typeof entry.name === 'string' &&
      typeof entry.layout === 'object' &&
      entry.layout !== null
    ));
  } catch {
    return [];
  }
}

export function saveRevisions(revisions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(revisions.slice(0, MAX_REVISIONS)));
    return true;
  } catch {
    return false;
  }
}

export function createRevision(name, layout) {
  const now = new Date();
  return {
    id: `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim().slice(0, 42),
    layout: JSON.parse(JSON.stringify(layout)),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function formatRevisionDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
