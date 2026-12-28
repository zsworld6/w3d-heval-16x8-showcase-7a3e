import * as THREE from 'three';
import { createGalleryScene, isObjectVisibleInHierarchy, CAMERA_BOOKMARKS } from './gallery-scene.js';
import {
  ROOM_BOUNDS,
  ROTATION_DEG_LIMITS,
  REVISIONS_STORAGE_KEY,
  LAYOUT_TREE_SPEC,
  getSpecById,
  getSpecEntry,
  getPositionLimitsForSpec,
  parseStrictNumber,
  isWithin,
  serializeLayout,
  validateLayoutSnapshot,
  applyLayoutPlan,
  readRevisionsFromStorage,
  writeRevisionsToStorage,
} from './layout-spec.js';

const viewportEl = document.getElementById('viewport');
const studio = createGalleryScene(viewportEl);
const { scene, camera, renderer, controls, layoutRoot, objectMap } = studio;

const defaultSnapshot = serializeLayout(objectMap, camera, controls);

// DOM references.
const elementSelect = document.getElementById('element-select');
const selectedTypeBadge = document.getElementById('selected-type-badge');
const selectedInfo = document.getElementById('selected-info');
const posXInput = document.getElementById('pos-x');
const posZInput = document.getElementById('pos-z');
const rotYInput = document.getElementById('rot-y');
const visibilityInput = document.getElementById('visibility');
const boundsHint = document.getElementById('bounds-hint');
const applyBtn = document.getElementById('apply-transform');
const transformError = document.getElementById('transform-error');

const overviewBtn = document.getElementById('camera-overview');
const personBtn = document.getElementById('camera-person');
const hudSelection = document.getElementById('hud-selection');
const viewportToast = document.getElementById('viewport-toast');

const revisionNameInput = document.getElementById('revision-name');
const saveRevisionBtn = document.getElementById('save-revision');
const loadRevisionBtn = document.getElementById('load-revision');
const deleteRevisionBtn = document.getElementById('delete-revision');
const resetLayoutBtn = document.getElementById('reset-layout');
const revisionSelect = document.getElementById('revision-select');
const revisionMeta = document.getElementById('revision-meta');

const snapshotJsonTextarea = document.getElementById('snapshot-json');
const exportJsonBtn = document.getElementById('export-json');
const importJsonBtn = document.getElementById('import-json');
const downloadJsonLink = document.getElementById('download-json');
const importFileInput = document.getElementById('import-file');
const ioFeedback = document.getElementById('io-feedback');
const ioErrors = document.getElementById('io-errors');

const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');

let selectedId = 'plinth-panel-group';
let toastTimer = null;
let revisions = readRevisionsFromStorage();

function formatNumber(value, decimals = 3) {
  const rounded = Number(value.toFixed(decimals));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function setStatus(message, kind = 'ok') {
  statusText.textContent = message;
  statusDot.classList.toggle('error', kind === 'error');
  statusDot.classList.toggle('ok', kind !== 'error');
}

function showToast(message, kind = 'ok', duration = 3400) {
  viewportToast.textContent = message;
  viewportToast.classList.remove('error', 'success');
  viewportToast.classList.add('visible', kind === 'error' ? 'error' : 'success');
  viewportToast.setAttribute('aria-hidden', 'false');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    viewportToast.classList.remove('visible');
    viewportToast.setAttribute('aria-hidden', 'true');
  }, duration);
}

function clearTransformError() {
  transformError.hidden = true;
  transformError.textContent = '';
  for (const input of [posXInput, posZInput, rotYInput]) {
    input.removeAttribute('aria-invalid');
  }
}

function showTransformError(errors) {
  const message = `${errors.join(' ')} Value rejected — object left unchanged (no clamping).`;
  transformError.textContent = message;
  transformError.hidden = false;
}

function buildElementSelector() {
  elementSelect.innerHTML = '';
  const topGroup = document.createElement('optgroup');
  topGroup.label = 'Top-level objects';
  const nestedGroup = document.createElement('optgroup');
  nestedGroup.label = 'Nested components';

  for (const spec of LAYOUT_TREE_SPEC) {
    const option = document.createElement('option');
    option.value = spec.id;
    option.textContent = spec.name;
    option.dataset.topLevel = 'true';
    topGroup.appendChild(option);

    for (const child of spec.children) {
      const childOption = document.createElement('option');
      childOption.value = child.id;
      childOption.textContent = child.name;
      childOption.dataset.topLevel = 'false';
      nestedGroup.appendChild(childOption);
    }
  }

  elementSelect.appendChild(topGroup);
  elementSelect.appendChild(nestedGroup);
  elementSelect.value = selectedId;
}

function refreshTransformMeta() {
  const obj = objectMap[selectedId];
  const spec = getSpecById(selectedId);
  if (!obj || !spec) return;
  selectedTypeBadge.textContent = obj.type;
  const levelText = spec.topLevel ? 'Top-level' : 'Nested';
  selectedInfo.textContent = `${levelText} ${obj.type} · Actual X ${formatNumber(obj.position.x)} m, Z ${formatNumber(obj.position.z)} m`;
  hudSelection.textContent = `Selected: ${obj.name}`;
  studio.updateSelectionHighlight(obj);
}

function syncTransformInputs() {
  const obj = objectMap[selectedId];
  const spec = getSpecById(selectedId);
  if (!obj || !spec) return;

  posXInput.value = formatNumber(obj.position.x);
  posZInput.value = formatNumber(obj.position.z);
  rotYInput.value = formatNumber(THREE.MathUtils.radToDeg(obj.rotation.y), 2);
  visibilityInput.checked = Boolean(obj.visible);

  const limits = getPositionLimitsForSpec(spec);
  const boundsLabel = spec.topLevel ? 'Room bounds' : 'Parent-local bounds';
  boundsHint.textContent = `${boundsLabel} X: [${limits.minX}, ${limits.maxX}] m · Z: [${limits.minZ}, ${limits.maxZ}] m · Rotation: [-180°, 180°]`;

  posXInput.title = `Allowed X range [${limits.minX}, ${limits.maxX}] m`;
  posZInput.title = `Allowed Z range [${limits.minZ}, ${limits.maxZ}] m`;
  rotYInput.title = 'Allowed rotation range [-180°, 180°]';
  refreshTransformMeta();
}

function selectElement(id) {
  if (!objectMap[id] || !getSpecById(id)) {
    return false;
  }
  selectedId = id;
  elementSelect.value = id;
  clearTransformError();
  syncTransformInputs();
  return true;
}

function validateFieldValue(fieldKey, rawValue, spec) {
  const limits = getPositionLimitsForSpec(spec);
  if (fieldKey === 'x') {
    const p = parseStrictNumber(rawValue);
    if (!p.ok) return { ok: false, error: `Invalid X position "${rawValue}": enter a numeric value.` };
    if (!isWithin(p.value, limits.minX, limits.maxX)) {
      return {
        ok: false,
        error: `Out of range: X position ${formatNumber(p.value, 4)} is outside [${limits.minX}, ${limits.maxX}] m (${spec.topLevel ? 'room bounds' : 'local bounds'}).`,
      };
    }
    return { ok: true, value: p.value };
  }
  if (fieldKey === 'z') {
    const p = parseStrictNumber(rawValue);
    if (!p.ok) return { ok: false, error: `Invalid Z position "${rawValue}": enter a numeric value.` };
    if (!isWithin(p.value, limits.minZ, limits.maxZ)) {
      return {
        ok: false,
        error: `Out of range: Z position ${formatNumber(p.value, 4)} is outside [${limits.minZ}, ${limits.maxZ}] m (${spec.topLevel ? 'room bounds' : 'local bounds'}).`,
      };
    }
    return { ok: true, value: p.value };
  }
  const p = parseStrictNumber(rawValue);
  if (!p.ok) return { ok: false, error: `Invalid rotation "${rawValue}": enter a numeric value in degrees.` };
  if (!isWithin(p.value, ROTATION_DEG_LIMITS.min, ROTATION_DEG_LIMITS.max)) {
    return { ok: false, error: `Out of range: rotation ${formatNumber(p.value, 4)}° is outside [${ROTATION_DEG_LIMITS.min}, ${ROTATION_DEG_LIMITS.max}]°.` };
  }
  return { ok: true, value: p.value };
}

function applyFieldToObject(obj, fieldKey, value) {
  if (fieldKey === 'x') obj.position.x = value;
  else if (fieldKey === 'z') obj.position.z = value;
  else if (fieldKey === 'rotation') obj.rotation.y = THREE.MathUtils.degToRad(value);
}

function handleFieldInput(input, fieldKey) {
  const obj = objectMap[selectedId];
  const spec = getSpecById(selectedId);
  if (!obj || !spec) return;

  const res = validateFieldValue(fieldKey, input.value, spec);
  if (res.ok) {
    applyFieldToObject(obj, fieldKey, res.value);
    input.removeAttribute('aria-invalid');
    clearTransformError();
  } else {
    input.setAttribute('aria-invalid', 'true');
    showTransformError([res.error]);
  }
  refreshTransformMeta();
}

function commitTransform() {
  const obj = objectMap[selectedId];
  const spec = getSpecById(selectedId);
  if (!obj || !spec) {
    return { ok: false, errors: ['Select a valid element first.'] };
  }

  const fields = [
    { key: 'x', input: posXInput },
    { key: 'z', input: posZInput },
    { key: 'rotation', input: rotYInput },
  ];

  const errors = [];
  const invalidInputs = [];
  const validResults = [];

  for (const f of fields) {
    const res = validateFieldValue(f.key, f.input.value, spec);
    if (res.ok) {
      validResults.push({ key: f.key, value: res.value });
    } else {
      errors.push(res.error);
      invalidInputs.push(f.input);
    }
  }

  for (const r of validResults) {
    applyFieldToObject(obj, r.key, r.value);
  }
  obj.visible = Boolean(visibilityInput.checked);

  syncTransformInputs();
  clearTransformError();

  if (errors.length > 0) {
    for (const input of invalidInputs) input.setAttribute('aria-invalid', 'true');
    showTransformError(errors);
    const msg = `Transform rejected for ${obj.name}: ${errors[0]} Rejected value(s) not applied and not clamped.`;
    setStatus(msg, 'error');
    showToast('Value out of range — rejected without clamping.', 'error');
    return { ok: false, errors };
  }

  const msg = `Updated ${obj.name}: X = ${formatNumber(obj.position.x)} m, Z = ${formatNumber(obj.position.z)} m, rotation = ${formatNumber(THREE.MathUtils.radToDeg(obj.rotation.y), 2)}°.`;
  setStatus(msg, 'ok');
  showToast(`${obj.name} updated.`, 'ok', 2200);
  return { ok: true };
}

function setActiveBookmarkButton(name) {
  const map = { overview: overviewBtn, person: personBtn };
  for (const [key, btn] of Object.entries(map)) {
    const active = key === name;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function setCameraBookmark(name) {
  if (!CAMERA_BOOKMARKS[name]) return false;
  studio.applyBookmark(name);
  setActiveBookmarkButton(name);
  const label = name === 'overview' ? 'Overview (architectural gallery view)' : 'Person (1.65 m eye-level view)';
  setStatus(`Camera bookmark applied: ${label}.`, 'ok');
  showToast(`Camera bookmark: ${name === 'overview' ? 'Overview' : 'Person (eye level)'}`, 'ok', 2400);
  return true;
}

// Revisions persistence.
function updateRevisionMeta() {
  const names = Object.keys(revisions);
  if (names.length === 0) {
    revisionMeta.textContent = 'Revisions persist in this browser via localStorage.';
    return;
  }
  const current = revisionSelect.value;
  const entry = current && revisions[current] ? revisions[current] : null;
  const timeText = entry && entry.updatedAt ? ` · Updated ${new Date(entry.updatedAt).toLocaleTimeString()}` : '';
  revisionMeta.textContent = `${names.length} saved revision${names.length === 1 ? '' : 's'}${current ? ` · Selected: ${current}` : ''}${timeText}`;
}

function refreshRevisionSelect(preferredValue = null) {
  const previousValue = preferredValue !== null ? preferredValue : revisionSelect.value;
  const names = Object.keys(revisions);
  revisionSelect.innerHTML = '';

  if (names.length === 0) {
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'No saved revisions yet';
    revisionSelect.appendChild(emptyOpt);
    updateRevisionMeta();
    return;
  }

  for (const name of names) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    revisionSelect.appendChild(option);
  }

  if (previousValue && Object.prototype.hasOwnProperty.call(revisions, previousValue)) {
    revisionSelect.value = previousValue;
  } else {
    revisionSelect.value = names[0];
  }
  updateRevisionMeta();
}

function persistCurrentRevisions(nextMap) {
  try {
    writeRevisionsToStorage(nextMap);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `Could not write to localStorage: ${err && err.message ? err.message : 'storage unavailable'}` };
  }
}

function saveRevision(nameOverride) {
  const name = (nameOverride !== undefined ? String(nameOverride) : revisionNameInput.value).trim();
  if (!name) {
    revisionNameInput.setAttribute('aria-invalid', 'true');
    const msg = 'Enter a revision name before saving.';
    setStatus(msg, 'error');
    showToast(msg, 'error');
    return false;
  }

  const now = new Date().toISOString();
  const existing = revisions[name];
  const nextMap = {
    ...revisions,
    [name]: {
      name,
      createdAt: existing ? existing.createdAt || now : now,
      updatedAt: now,
      snapshot: serializeLayout(objectMap, camera, controls),
    },
  };

  const persisted = persistCurrentRevisions(nextMap);
  if (!persisted.ok) {
    setStatus(persisted.error, 'error');
    showToast('Could not save revision to local storage.', 'error');
    return false;
  }

  revisions = nextMap;
  refreshRevisionSelect(name);
  revisionNameInput.value = name;
  revisionNameInput.removeAttribute('aria-invalid');

  const msg = `Saved revision "${name}" to local storage${existing ? ' (updated)' : ''}.`;
  setStatus(msg, 'ok');
  showToast(`Revision "${name}" saved locally.`, 'ok');
  return true;
}

function resolveRevisionName() {
  const typed = revisionNameInput.value.trim();
  return typed || revisionSelect.value || '';
}

function loadRevision(nameOverride) {
  const name = (nameOverride !== undefined ? String(nameOverride).trim() : resolveRevisionName()).trim();
  const entry = name ? revisions[name] : null;

  if (!entry) {
    const msg = name
      ? `Revision "${name}" was not found in local storage. Active layout unchanged.`
      : 'Select or enter a saved revision name to load.';
    setStatus(msg, 'error');
    showToast('Revision not found — layout unchanged.', 'error');
    return false;
  }

  const result = validateLayoutSnapshot(entry.snapshot, objectMap);
  if (!result.valid) {
    renderImportErrors(result.errors);
    setStatus(`Revision "${name}" failed validation — active layout unchanged.`, 'error');
    return false;
  }

  const rollback = serializeLayout(objectMap, camera, controls);
  try {
    applyLayoutPlan(result.plan, objectMap, camera, controls);
  } catch (err) {
    applyLayoutPlan(validateLayoutSnapshot(rollback, objectMap).plan, objectMap, camera, controls);
    setStatus(`Could not apply revision "${name}" — previous layout restored.`, 'error');
    return false;
  }

  refreshRevisionSelect(name);
  revisionNameInput.value = name;
  clearTransformError();
  syncTransformInputs();
  ioErrors.hidden = true;
  ioErrors.innerHTML = '';
  setIoFeedback('ok', `Loaded revision "${name}" — hierarchy, types, and bounds verified.`);

  setStatus(`Loaded revision "${name}" from local storage.`, 'ok');
  showToast(`Loaded revision "${name}".`, 'ok');
  return true;
}

function deleteRevision(nameOverride) {
  const name = (nameOverride !== undefined ? String(nameOverride).trim() : resolveRevisionName()).trim();
  if (!name || !Object.prototype.hasOwnProperty.call(revisions, name)) {
    const msg = name
      ? `Cannot delete revision "${name}" — it does not exist in local storage.`
      : 'There is no saved revision selected to delete.';
    setStatus(msg, 'error');
    showToast(msg, 'error');
    return false;
  }

  const nextMap = { ...revisions };
  delete nextMap[name];
  const persisted = persistCurrentRevisions(nextMap);
  if (!persisted.ok) {
    setStatus(persisted.error, 'error');
    showToast('Could not update local storage.', 'error');
    return false;
  }

  revisions = nextMap;
  refreshRevisionSelect(null);
  const selectedName = revisionSelect.value || '';
  revisionNameInput.value = selectedName;

  setStatus(`Deleted revision "${name}" from local storage. Active layout unchanged.`, 'ok');
  showToast(`Revision "${name}" deleted.`, 'ok');
  return true;
}

function resetLayout() {
  const result = validateLayoutSnapshot(defaultSnapshot, objectMap);
  if (!result.valid) {
    setStatus('Default layout failed validation.', 'error');
    return false;
  }
  applyLayoutPlan(result.plan, objectMap, null, null);
  clearTransformError();
  syncTransformInputs();
  setStatus('Layout reset to default positions, rotations, and visibility. Saved revisions were kept.', 'ok');
  showToast('Layout reset to gallery defaults.', 'ok');
  return true;
}

// JSON export / import.
function setIoFeedback(kind, text) {
  ioFeedback.classList.remove('ok', 'error');
  if (kind) ioFeedback.classList.add(kind);
  ioFeedback.textContent = text;
}

function renderImportErrors(errors) {
  ioErrors.innerHTML = '';
  for (const error of errors) {
    const li = document.createElement('li');
    li.textContent = error;
    ioErrors.appendChild(li);
  }
  ioErrors.hidden = errors.length === 0;
  setIoFeedback('error', `Import rejected — ${errors.length} validation issue${errors.length === 1 ? '' : 's'}. Active scene was not modified.`);
}

function exportJSON() {
  const snapshot = serializeLayout(objectMap, camera, controls);
  const text = JSON.stringify(snapshot, null, 2);
  snapshotJsonTextarea.value = text;
  ioErrors.hidden = true;
  ioErrors.innerHTML = '';
  setIoFeedback('ok', `Exported current layout snapshot (${snapshot.objects.length} top-level objects, ${text.length} characters).`);
  setStatus('Exported layout JSON. Validate and import anytime.', 'ok');
  return text;
}

function importJSON(input) {
  const source = input !== undefined ? input : snapshotJsonTextarea.value;
  const result = validateLayoutSnapshot(source, objectMap);

  if (!result.valid) {
    renderImportErrors(result.errors);
    setStatus('JSON import rejected — active scene unchanged (atomic validation).', 'error');
    showToast(`JSON import rejected (${result.errors.length} issue${result.errors.length === 1 ? '' : 's'}) — scene unchanged.`, 'error', 4200);
    api.lastImportResult = { ok: false, errors: result.errors };
    return false;
  }

  const rollback = serializeLayout(objectMap, camera, controls);
  try {
    applyLayoutPlan(result.plan, objectMap, camera, controls);
  } catch (err) {
    applyLayoutPlan(validateLayoutSnapshot(rollback, objectMap).plan, objectMap, camera, controls);
    const errors = [`Failed to apply layout atomically: ${err && err.message ? err.message : 'unknown error'}`];
    renderImportErrors(errors);
    api.lastImportResult = { ok: false, errors };
    return false;
  }

  ioErrors.hidden = true;
  ioErrors.innerHTML = '';
  clearTransformError();
  syncTransformInputs();
  setActiveBookmarkButton(null);
  setIoFeedback('ok', 'Import successful — hierarchy, object types, and room bounds validated for all 8 nodes.');
  setStatus('Imported layout JSON atomically — scene updated.', 'ok');
  showToast('Layout JSON imported successfully.', 'ok');
  api.lastImportResult = { ok: true, errors: [] };
  return true;
}

function setElementTransform(id, values = {}) {
  const obj = objectMap[id];
  const spec = getSpecById(id);
  if (!obj || !spec || !values || typeof values !== 'object') return false;

  const limits = getPositionLimitsForSpec(spec);
  const nextX = values.x !== undefined ? Number(values.x) : obj.position.x;
  const nextZ = values.z !== undefined ? Number(values.z) : obj.position.z;
  const nextRot = values.rotationDeg !== undefined ? Number(values.rotationDeg) : THREE.MathUtils.radToDeg(obj.rotation.y);

  if (
    !Number.isFinite(nextX) || !isWithin(nextX, limits.minX, limits.maxX) ||
    !Number.isFinite(nextZ) || !isWithin(nextZ, limits.minZ, limits.maxZ) ||
    !Number.isFinite(nextRot) || !isWithin(nextRot, ROTATION_DEG_LIMITS.min, ROTATION_DEG_LIMITS.max)
  ) {
    setStatus(`Out-of-range transform for "${id}" rejected without clamping.`, 'error');
    return false;
  }

  obj.position.x = nextX;
  obj.position.z = nextZ;
  obj.rotation.y = THREE.MathUtils.degToRad(nextRot);
  if (values.visible !== undefined) obj.visible = Boolean(values.visible);
  if (selectedId === id) syncTransformInputs();
  return true;
}

// Wire UI events.
buildElementSelector();
elementSelect.value = selectedId;
syncTransformInputs();
refreshRevisionSelect(null);
if (revisionSelect.value) revisionNameInput.value = revisionSelect.value;

elementSelect.addEventListener('change', () => {
  selectElement(elementSelect.value);
});

applyBtn.addEventListener('mousedown', (e) => {
  e.preventDefault();
});
applyBtn.addEventListener('click', (e) => {
  e.preventDefault();
  commitTransform();
});

for (const [input, fieldKey] of [[posXInput, 'x'], [posZInput, 'z'], [rotYInput, 'rotation']]) {
  input.addEventListener('change', () => {
    commitTransform();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitTransform();
    }
  });
  input.addEventListener('input', () => {
    handleFieldInput(input, fieldKey);
  });
}

visibilityInput.addEventListener('change', () => {
  const obj = objectMap[selectedId];
  obj.visible = Boolean(visibilityInput.checked);
  syncTransformInputs();
  const msg = `${obj.name} visibility set to ${obj.visible ? 'visible' : 'hidden'}.`;
  setStatus(msg, 'ok');
  showToast(msg, 'ok', 1800);
});

overviewBtn.addEventListener('click', () => setCameraBookmark('overview'));
personBtn.addEventListener('click', () => setCameraBookmark('person'));

controls.addEventListener('start', () => {
  setActiveBookmarkButton(null);
});

revisionNameInput.addEventListener('input', () => {
  revisionNameInput.removeAttribute('aria-invalid');
});

revisionNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveRevision();
  }
});

revisionSelect.addEventListener('change', () => {
  revisionNameInput.value = revisionSelect.value;
  updateRevisionMeta();
});

saveRevisionBtn.addEventListener('click', () => saveRevision());
loadRevisionBtn.addEventListener('click', () => loadRevision());
deleteRevisionBtn.addEventListener('click', () => deleteRevision());
resetLayoutBtn.addEventListener('click', () => resetLayout());

exportJsonBtn.addEventListener('click', () => exportJSON());
importJsonBtn.addEventListener('click', () => importJSON());

downloadJsonLink.addEventListener('click', (e) => {
  e.preventDefault();
  const snapshot = serializeLayout(objectMap, camera, controls);
  const text = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'exhibit-layout-snapshot.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('Downloaded JSON layout snapshot file.', 'ok');
  showToast('Snapshot JSON downloaded.', 'ok');
});

importFileInput.addEventListener('change', () => {
  const file = importFileInput.files && importFileInput.files[0];
  importFileInput.value = '';
  if (!file) return;
  file.text().then(
    (text) => {
      snapshotJsonTextarea.value = text;
      importJSON(text);
    },
    () => {
      renderImportErrors(['Could not read the selected file.']);
      setStatus('File read failed — active scene unchanged.', 'error');
    }
  );
});

snapshotJsonTextarea.addEventListener('dragover', (e) => {
  e.preventDefault();
});

snapshotJsonTextarea.addEventListener('drop', (e) => {
  e.preventDefault();
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) {
    file.text().then((text) => {
      snapshotJsonTextarea.value = text;
      importJSON(text);
    });
  } else if (e.dataTransfer) {
    const text = e.dataTransfer.getData('text/plain');
    if (text) {
      snapshotJsonTextarea.value = text;
      importJSON(text);
    }
  }
});

// Click-to-select objects in 3D viewport.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownInfo = null;

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownInfo = { x: e.clientX, y: e.clientY, time: performance.now() };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!pointerDownInfo) return;
  const dx = e.clientX - pointerDownInfo.x;
  const dy = e.clientY - pointerDownInfo.y;
  const dt = performance.now() - pointerDownInfo.time;
  pointerDownInfo = null;
  if (Math.hypot(dx, dy) > 5 || dt > 600 || e.button !== 0) return;

  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(layoutRoot.children, true);
  for (const hit of hits) {
    if (!isObjectVisibleInHierarchy(hit.object)) continue;
    let current = hit.object;
    while (current && !current.userData.layoutId) {
      current = current.parent;
    }
    if (current && current.userData.layoutId) {
      selectElement(current.userData.layoutId);
      setStatus(`Selected ${current.name} via viewport click.`, 'ok');
      break;
    }
  }
});

// Responsive sizing and render loop.
const resizeObserver = new ResizeObserver(() => {
  studio.resize();
});
resizeObserver.observe(viewportEl);
window.addEventListener('resize', () => studio.resize());

renderer.setAnimationLoop(() => {
  controls.update();
  const selectedObj = objectMap[selectedId];
  studio.selectionBox.visible = Boolean(selectedObj && isObjectVisibleInHierarchy(selectedObj));
  if (studio.selectionBox.visible) {
    studio.selectionBox.update();
  }
  renderer.render(scene, camera);
});

// Public API for inspection and programmatic control.
const api = {
  scene,
  camera,
  renderer,
  controls,
  layoutRoot,
  objects: objectMap,
  THREE,
  ROOM_BOUNDS,
  STORAGE_KEY: REVISIONS_STORAGE_KEY,
  CAMERA_BOOKMARKS,
  defaultSnapshot: structuredClone(defaultSnapshot),
  lastImportResult: { ok: true, errors: [] },
  getSelectedElementId: () => selectedId,
  selectElement,
  getElement: (id) => objectMap[id] || null,
  setElementTransform,
  setCameraBookmark,
  applyBookmark: setCameraBookmark,
  exportJSON,
  exportLayoutJSON: exportJSON,
  importJSON,
  importLayoutJSON: importJSON,
  validateJSON: (input) => {
    const result = validateLayoutSnapshot(input, objectMap);
    return { valid: result.valid, errors: result.errors };
  },
  saveRevision,
  loadRevision,
  deleteRevision,
  resetLayout,
  listRevisions: () => Object.keys(revisions),
  getRevisions: () => structuredClone(revisions),
  getState: () => serializeLayout(objectMap, camera, controls),
};

window.THREE = THREE;
window.scene = scene;
window.camera = camera;
window.renderer = renderer;
window.controls = controls;
window.studio = api;
window.__studio = api;
window.app = api;

window.dispatchEvent(new CustomEvent('studio-ready', { detail: { studio: api } }));
