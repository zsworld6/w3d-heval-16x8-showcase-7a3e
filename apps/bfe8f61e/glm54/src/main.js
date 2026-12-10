import { createGallery } from './scene.js';
import { createUI } from './ui.js';
import { DEFAULT_LAYOUT, OBJECT_SPECS, cloneLayout, layoutsMatch } from './catalog.js';
import { LayoutHistory } from './history.js';
import { allowedCenterRange, checkBounds, describeTransformError, validateLayoutPayload, serializeLayout } from './layout.js';
import { createRevision, loadRevisions, saveRevisions } from './storage.js';

const canvas = document.getElementById('scene-canvas');
const gallery = createGallery(canvas);
window.__gallery = gallery;
const ui = createUI({
  onSelect: selectElement,
  onCommit: commitTransform,
  onVisibility: commitVisibility,
  onToggleBounds: toggleBounds,
  onUndo: undo,
  onRedo: redo,
  onView: setView,
  onFocus: focusSelected,
  onSaveRequest: () => openSaveModal(),
  onSaveConfirm: saveRevision,
  onExport: exportLayout,
  onImport: importLayout,
  onLoad: loadRevision,
  onDeleteRequest: requestDelete,
  onDeleteConfirm: confirmDelete,
  onRevisionsOpen: () => renderRevisions(),
  onRefresh: () => syncUI(),
  onReset: resetLayout,
});

let layout = cloneLayout(DEFAULT_LAYOUT);
let selectedId = 'plinth-assembly';
let boundsVisible = true;
let activeRevisionId = null;
let pendingDeleteId = null;
let saveTimer = 0;
let revisions = loadRevisions();

const history = new LayoutHistory(layout, ({ canUndo, canRedo }) => {
  ui.syncHistory(canUndo, canRedo);
});

gallery.applyLayout(layout);
gallery.start();
syncUI();
refreshRevisionList();
ui.setView('overview');
ui.setSaveState('Opening arrangement');
ui.elements.revisionNameError.textContent = '';

function parseNumeric(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace('−', '-');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function syncUI() {
  ui.syncSelection(selectedId, layout[selectedId]);
  ui.syncHistory(history.canUndo, history.canRedo);
  ui.setBounds(boundsVisible);
  ui.elements.select.value = selectedId;
  gallery.fitSelection(gallery.objects.get(selectedId));
}

function markDirty() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => ui.markDirty(true), 450);
  ui.setSaveState('Unsaved changes', true);
}

function applyLayout(nextLayout, { record = true, label = 'Transform edit', dirty = true } = {}) {
  layout = cloneLayout(nextLayout);
  gallery.applyLayout(layout);
  if (record) history.push(layout, label);
  syncUI();
  if (dirty) markDirty();
}

function selectElement(id) {
  if (!Object.hasOwn(OBJECT_SPECS, id)) return;
  selectedId = id;
  ui.setTransformError('');
  syncUI();
}

function commitTransform(property, rawValue) {
  const item = layout[selectedId];
  const parsed = parseNumeric(rawValue);
  if (parsed === null) {
    rejectInput(`${property === 'rotationY' ? 'Rotation' : property === 'x' ? 'X position' : 'Z position'} must be a number. The scene was not changed.`);
    return;
  }

  if (property === 'rotationY' && Math.abs(parsed) > 180) {
    rejectInput('Rotation must stay between −180° and 180°. The scene was not changed.');
    return;
  }

  const candidate = { ...item, [property]: parsed };
  const boundsError = checkBounds(OBJECT_SPECS[selectedId].footprint, candidate.x, candidate.z, candidate.rotationY);
  if (boundsError) {
    const range = allowedCenterRange(OBJECT_SPECS[selectedId].footprint, candidate.rotationY);
    rejectInput(describeTransformError(boundsError, range));
    return;
  }

  const next = cloneLayout(layout);
  next[selectedId] = candidate;
  applyLayout(next, { label: `${OBJECT_SPECS[selectedId].name} · ${property}` });
  ui.setTransformError('');
}

function rejectInput(message) {
  ui.setTransformError(message);
  ui.toast(message, 'error');
  syncUI();
}

function commitVisibility(visible) {
  if (layout[selectedId].visible === visible) return;
  const next = cloneLayout(layout);
  next[selectedId] = { ...next[selectedId], visible };
  applyLayout(next, { label: `${OBJECT_SPECS[selectedId].name} · visibility` });
}

function undo() {
  const previous = history.undo();
  if (!previous) return;
  layout = cloneLayout(previous);
  gallery.applyLayout(layout);
  syncUI();
  ui.setTransformError('');
  markDirty();
}

function redo() {
  const next = history.redo();
  if (!next) return;
  layout = cloneLayout(next);
  gallery.applyLayout(layout);
  syncUI();
  ui.setTransformError('');
  markDirty();
}

function toggleBounds() {
  boundsVisible = !boundsVisible;
  gallery.setBoundsVisible(boundsVisible);
  ui.setBounds(boundsVisible);
}

function setView(name) {
  if (name !== 'overview' && name !== 'person') return;
  gallery.goToView(name);
  ui.setView(name);
}

function focusSelected() {
  gallery.focusObject(gallery.objects.get(selectedId));
  ui.setView('custom');
}

function openSaveModal() {
  if (!hasUnsavedChanges() && activeRevisionId) {
    ui.toast('This layout is already saved. Save it again with a new name if you like.', 'info');
  }
  ui.openRevisionModal();
}

function saveRevision(name) {
  const existing = revisions.find((revision) => revision.name.toLowerCase() === name.toLowerCase());
  const now = new Date().toISOString();
  if (existing) {
    existing.layout = cloneLayout(layout);
    existing.updatedAt = now;
    activeRevisionId = existing.id;
  } else {
    const revision = createRevision(name, layout);
    revision.createdAt = now;
    revisions.unshift(revision);
    activeRevisionId = revision.id;
  }
  const persisted = saveRevisions(revisions);
  ui.closeModals();
  if (!persisted) {
    ui.toast('The revision could not be stored because local storage is unavailable.', 'error', 4600);
    return;
  }
  refreshRevisionList();
  ui.setSaveState(`Saved · ${name}`);
  ui.toast(`Revision "${name}" saved on this device.`, 'success');
}

function hasUnsavedChanges() {
  if (!activeRevisionId) return true;
  const revision = revisions.find((entry) => entry.id === activeRevisionId);
  return !revision || !layoutsMatch(revision.layout, layout);
}

function refreshRevisionList() {
  ui.renderRevisions(revisions, activeRevisionId);
}

function renderRevisions() {
  refreshRevisionList();
  ui.showTab('revisions');
}

function loadRevision(id) {
  const revision = revisions.find((entry) => entry.id === id);
  if (!revision) return;
  const validation = validateLayoutPayload(serializeLayout(revision.layout, OBJECT_SPECS, revision.name), {
    footprints: Object.fromEntries(Object.entries(OBJECT_SPECS).map(([key, spec]) => [key, spec.footprint])),
    hierarchy: OBJECT_SPECS,
  });
  if (!validation.ok) {
    ui.toast('This revision is no longer valid for the current room and was not loaded.', 'error', 4600);
    return;
  }
  activeRevisionId = id;
  applyLayout(validation.layout, { label: `Load revision · ${revision.name}` });
  ui.setSaveState(`Loaded · ${revision.name}`);
  refreshRevisionList();
  ui.toast(`Loaded "${revision.name}".`, 'success');
}

function requestDelete(id) {
  pendingDeleteId = id;
  const revision = revisions.find((entry) => entry.id === id);
  if (revision) ui.openConfirmModal(revision.name);
}

function confirmDelete() {
  if (!pendingDeleteId) return;
  const revision = revisions.find((entry) => entry.id === pendingDeleteId);
  revisions = revisions.filter((entry) => entry.id !== pendingDeleteId);
  const persisted = saveRevisions(revisions);
  if (activeRevisionId === pendingDeleteId) activeRevisionId = null;
  pendingDeleteId = null;
  ui.closeModals();
  if (!persisted) {
    ui.toast('The revision list could not be updated.', 'error');
    return;
  }
  refreshRevisionList();
  if (revision) ui.toast(`Deleted "${revision.name}". The active layout is unchanged.`, 'success');
}

function resetLayout() {
  if (layoutsMatch(layout, DEFAULT_LAYOUT)) {
    ui.toast('The opening arrangement is already active.', 'info');
    return;
  }
  activeRevisionId = null;
  applyLayout(DEFAULT_LAYOUT, { label: 'Reset to opening arrangement' });
  ui.setSaveState('Reset to opening arrangement');
  refreshRevisionList();
  ui.toast('Opening arrangement restored. You can still undo this reset.', 'success');
}

function footprints() {
  return Object.fromEntries(Object.entries(OBJECT_SPECS).map(([id, spec]) => [id, spec.footprint]));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportLayout() {
  const name = revisions.find((revision) => revision.id === activeRevisionId)?.name || 'Gallery 03 arrangement';
  const payload = serializeLayout(layout, OBJECT_SPECS, name);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const date = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `atelier-gallery-03-${date}.json`);
  ui.toast('Layout exported as validated Atelier JSON.', 'success');
}

async function importLayout(file) {
  if (file.size > 1024 * 1024) {
    ui.toast('That JSON file is larger than 1 MB and was not imported.', 'error');
    return;
  }

  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    ui.toast('That file is not valid JSON. The active layout was not changed.', 'error');
    return;
  }

  const validation = validateLayoutPayload(payload, { footprints: footprints(), hierarchy: OBJECT_SPECS });
  if (!validation.ok) {
    ui.toast(`Import rejected: ${validation.errors[0]} The active scene is unchanged.`, 'error', 5200);
    return;
  }

  activeRevisionId = null;
  applyLayout(validation.layout, { label: `Import layout · ${payload.name}` });
  ui.setSaveState(`Imported · ${payload.name}`);
  refreshRevisionList();
  ui.toast(`Imported "${payload.name}" after validating the full hierarchy and bounds.`, 'success', 4200);
}

function onKeyDown(event) {
  const tag = event.target.tagName;
  const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    openSaveModal();
  } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !editing) {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (event.key === 'Escape' && !ui.elements.modalBackdrop.hidden) {
    ui.closeModals();
  } else if (event.key === 'Escape' && editing) {
    syncUI();
  }
}

document.addEventListener('keydown', onKeyDown);
window.addEventListener('beforeunload', (event) => {
  if (!hasUnsavedChanges()) return;
  event.preventDefault();
  event.returnValue = '';
});

gallery.controls.addEventListener('start', () => {
  ui.setView('custom');
});

window.addEventListener('pagehide', () => gallery.dispose(), { once: true });
