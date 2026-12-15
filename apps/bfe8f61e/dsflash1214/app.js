import {
  ELEMENT_ORDER,
  ELEMENT_SPECS,
  REVISIONS_STORAGE_KEY,
  cloneState,
  createDefaultState,
  formatDegrees,
  formatMeters,
  getAllowedRange,
  isDefaultState,
  parseAndValidateImport,
  readStoredRevisions,
  serializeExportDocument,
  validateCandidate,
  validateState,
  writeStoredRevisions,
} from './layoutStore.js';
import { CAMERA_BOOKMARKS, GalleryScene } from './galleryScene.js';

const ICON_PLINTH = `
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="8" y="2.7" width="8" height="9.4" rx=".9" stroke="currentColor" stroke-width="1.4" />
    <path d="M10.1 6.4h3.8M10.1 9.1h3.8" stroke="currentColor" stroke-width="1.2" opacity=".65" />
    <rect x="4.8" y="13" width="14.4" height="3.1" rx=".8" stroke="currentColor" stroke-width="1.4" />
    <path d="M6.7 16.1v4.7h10.6v-4.7" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
  </svg>`;

const ICON_BENCH = `
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2.8" y="10.2" width="18.4" height="3.8" rx="1.2" fill="currentColor" fill-opacity=".14" stroke="currentColor" stroke-width="1.4" />
    <rect x="4.8" y="7.3" width="14.4" height="2.8" rx="1.1" stroke="currentColor" stroke-width="1.4" />
    <path d="M5.6 14v6M18.4 14v6M3.6 20h16.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
  </svg>`;

const ICON_EYE = `
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="M2.3 10s2.8-4.7 7.7-4.7 7.7 4.7 7.7 4.7-2.8 4.7-7.7 4.7S2.3 10 2.3 10Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
    <circle cx="10" cy="10" r="2.15" stroke="currentColor" stroke-width="1.35" />
  </svg>`;

const ICON_EYE_OFF = `
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="m3.2 3.2 13.6 13.6M8.1 5.5c.6-.13 1.25-.2 1.9-.2 4.9 0 7.7 4.7 7.7 4.7a13.9 13.9 0 0 1-2.5 2.85M11.7 11.7a2.4 2.4 0 0 1-3.4-3.4M5.4 6.7C3.65 7.85 2.3 10 2.3 10s2.8 4.7 7.7 4.7c.7 0 1.36-.09 2-.26" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;

const ICON_WARNING = `
  <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <path d="M9 2.5 15.4 14H2.6L9 2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
    <path d="M9 6.5v3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
    <circle cx="9" cy="12.2" r=".8" fill="currentColor" />
  </svg>`;

const ICON_CHECK = `
  <svg viewBox="0 0 18 18" fill="none" aria-hidden="true">
    <circle cx="9" cy="9" r="6.7" stroke="currentColor" stroke-width="1.35" />
    <path d="m6.1 9.2 1.9 1.9 3.9-4.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;

const dom = {
  canvas: document.getElementById('gallery-canvas'),
  stage: document.getElementById('stage'),
  stageLoader: document.getElementById('stage-loader'),
  toastStack: document.getElementById('toast-stack'),
  elementSelect: document.getElementById('element-select'),
  elementList: document.getElementById('element-list'),
  inspectorName: document.getElementById('inspector-name'),
  inspectorType: document.getElementById('inspector-type'),
  posX: document.getElementById('pos-x'),
  posZ: document.getElementById('pos-z'),
  rotation: document.getElementById('rotation'),
  xRangeHint: document.getElementById('x-range'),
  zRangeHint: document.getElementById('z-range'),
  rotationHint: document.getElementById('rotation-range'),
  planObject: document.getElementById('plan-object'),
  planRect: document.getElementById('plan-rect'),
  planReadout: document.getElementById('plan-readout'),
  planMap: document.querySelector('.plan-map'),
  inspectorError: document.getElementById('inspector-error'),
  visibilityToggle: document.getElementById('visibility-toggle'),
  visibilityHint: document.getElementById('visibility-hint'),
  resetLayoutButton: document.getElementById('reset-layout-button'),
  layoutStatus: document.getElementById('layout-status'),
  revisionForm: document.getElementById('revision-form'),
  revisionName: document.getElementById('revision-name'),
  revisionError: document.getElementById('revision-error'),
  revisionList: document.getElementById('revision-list'),
  revisionCount: document.getElementById('revision-count'),
  statusRevisions: document.getElementById('status-revisions'),
  importButton: document.getElementById('import-button'),
  importInput: document.getElementById('import-input'),
  exportButton: document.getElementById('export-button'),
  cameraViewLabel: document.getElementById('camera-view-label'),
  stageRecenter: document.getElementById('stage-recenter'),
  stageSelectedName: document.getElementById('stage-selected-name'),
  cameraButtons: Array.from(document.querySelectorAll('[data-camera-bookmark]')),
};

let state = createDefaultState();
let selectedId = 'plinthPanelGroup';
let revisions = readStoredRevisions();
let activeRevisionId = null;
let scene = null;

function formatNumericInput(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function formatSigned(value) {
  const rounded = Math.round(value * 100) / 100;
  return rounded < 0 ? `-${Math.abs(rounded).toFixed(2)}` : rounded.toFixed(2);
}

function setFieldError(container, message) {
  const icon = document.createElement('span');
  icon.className = 'field-error-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = ICON_WARNING;
  const text = document.createElement('span');
  text.textContent = message;
  container.replaceChildren(icon, text);
  container.hidden = false;
}

function clearFieldError(container) {
  container.replaceChildren();
  container.hidden = true;
}

function showToast(message, tone = 'success', duration = 3800) {
  const toast = document.createElement('div');
  toast.className = `toast${tone === 'error' ? ' is-error' : ''}`;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = tone === 'error' ? ICON_WARNING : ICON_CHECK;

  const text = document.createElement('span');
  text.textContent = message;
  toast.append(icon, text);

  while (dom.toastStack.children.length >= 3) {
    dom.toastStack.firstElementChild.remove();
  }
  dom.toastStack.append(toast);

  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 240);
  }, duration);
}

function populateElementSelect() {
  dom.elementSelect.replaceChildren();
  for (const id of ELEMENT_ORDER) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = ELEMENT_SPECS[id].name;
    dom.elementSelect.append(option);
  }
  dom.elementSelect.value = selectedId;
}

function renderElementList() {
  dom.elementList.replaceChildren();
  for (const id of ELEMENT_ORDER) {
    const spec = ELEMENT_SPECS[id];
    const item = state[id];
    const isSelected = id === selectedId;

    const card = document.createElement('div');
    card.className = `element-card${isSelected ? ' is-selected' : ''}`;
    card.dataset.elementId = id;

    const mainButton = document.createElement('button');
    mainButton.type = 'button';
    mainButton.className = 'element-main';
    mainButton.dataset.selectId = id;
    mainButton.setAttribute('aria-pressed', String(isSelected));

    const thumb = document.createElement('span');
    thumb.className = 'object-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = id === 'plinthPanelGroup' ? ICON_PLINTH : ICON_BENCH;

    const copy = document.createElement('span');
    copy.className = 'object-copy';
    const name = document.createElement('span');
    name.className = 'object-name';
    name.textContent = spec.name;
    const meta = document.createElement('span');
    meta.className = 'object-meta';
    meta.setAttribute('aria-hidden', 'true');
    if (!item.visible) {
      meta.textContent = 'Hidden from room';
    } else {
      meta.textContent = id === 'plinthPanelGroup'
        ? 'Nested group · plinth + panels'
        : 'Seating · oak + steel';
    }
    copy.append(name, meta);
    mainButton.append(thumb, copy);

    const eyeButton = document.createElement('button');
    eyeButton.type = 'button';
    eyeButton.className = `eye-button${item.visible ? '' : ' is-hidden'}`;
    eyeButton.dataset.toggleVisibility = id;
    eyeButton.setAttribute('aria-pressed', String(item.visible));
    eyeButton.setAttribute('aria-label', `${item.visible ? 'Hide' : 'Show'} ${spec.name}`);
    eyeButton.title = item.visible ? 'Hide element' : 'Show element';
    eyeButton.innerHTML = item.visible ? ICON_EYE : ICON_EYE_OFF;

    card.append(mainButton, eyeButton);
    dom.elementList.append(card);
  }
}

function updateRangeHints() {
  const item = state[selectedId];
  const allowedX = getAllowedRange(selectedId, 'x', item.rotation);
  const allowedZ = getAllowedRange(selectedId, 'z', item.rotation);
  dom.xRangeHint.textContent = `Allowed ${formatMeters(allowedX.min)} to ${formatMeters(allowedX.max)} m`;
  dom.zRangeHint.textContent = `Allowed ${formatMeters(allowedZ.min)} to ${formatMeters(allowedZ.max)} m`;
  dom.rotationHint.textContent = 'Allowed -180° to 180°';
}

function updatePlan() {
  const item = state[selectedId];
  const { footprint } = ELEMENT_SPECS[selectedId];
  const scale = 10;
  const centerX = 70;
  const centerY = 56;
  const width = footprint.halfX * 2 * scale;
  const height = footprint.halfZ * 2 * scale;
  const planX = centerX + item.x * scale;
  const planY = centerY + item.z * scale;

  dom.planObject.setAttribute('transform', `rotate(${-item.rotation} ${planX} ${planY})`);
  dom.planRect.setAttribute('x', (planX - width / 2).toFixed(2));
  dom.planRect.setAttribute('y', (planY - height / 2).toFixed(2));
  dom.planRect.setAttribute('width', width.toFixed(2));
  dom.planRect.setAttribute('height', height.toFixed(2));
  dom.planRect.style.opacity = item.visible ? '1' : '0.26';
  dom.planReadout.textContent = `X ${formatSigned(item.x)} · Z ${formatSigned(item.z)}`;
  dom.planMap.setAttribute(
    'aria-label',
    `Top-down plan of ${ELEMENT_SPECS[selectedId].name} at X ${formatSigned(item.x)}, Z ${formatSigned(item.z)} inside the room`,
  );
}

function updateStageSelection() {
  const spec = ELEMENT_SPECS[selectedId];
  const item = state[selectedId];
  dom.stageSelectedName.textContent = item.visible ? spec.name : `${spec.name} · Hidden`;
}

function updateLayoutStatus() {
  const activeRevision = revisions.find((revision) => revision.id === activeRevisionId);
  for (const item of dom.revisionList.querySelectorAll('.revision-item')) {
    item.classList.toggle('is-active', item.dataset.revisionId === activeRevisionId);
  }
  if (activeRevision) {
    dom.layoutStatus.textContent = `Revision: ${activeRevision.name}`;
    dom.layoutStatus.classList.remove('is-modified');
  } else if (isDefaultState(state)) {
    dom.layoutStatus.textContent = 'Default layout';
    dom.layoutStatus.classList.remove('is-modified');
  } else {
    dom.layoutStatus.textContent = 'Unsaved changes';
    dom.layoutStatus.classList.add('is-modified');
  }
}

function syncInspector() {
  const spec = ELEMENT_SPECS[selectedId];
  const item = state[selectedId];
  dom.inspectorName.textContent = spec.name;
  dom.inspectorType.textContent = spec.type === 'group' ? 'Group' : 'Bench';

  dom.posX.value = formatNumericInput(item.x);
  dom.posZ.value = formatNumericInput(item.z);
  dom.rotation.value = formatDegrees(item.rotation);
  dom.posX.setAttribute('aria-invalid', 'false');
  dom.posZ.setAttribute('aria-invalid', 'false');
  dom.rotation.setAttribute('aria-invalid', 'false');

  dom.visibilityToggle.checked = item.visible;
  dom.visibilityHint.textContent = item.visible ? 'Shown in the active layout' : 'Hidden from the room view';

  updateRangeHints();
  updatePlan();
  updateStageSelection();
  updateLayoutStatus();
}

function selectElement(id) {
  if (!ELEMENT_SPECS[id]) {
    return;
  }
  if (id === selectedId) {
    clearFieldError(dom.inspectorError);
    dom.posX.setAttribute('aria-invalid', 'false');
    dom.posZ.setAttribute('aria-invalid', 'false');
    dom.rotation.setAttribute('aria-invalid', 'false');
    syncInspector();
    return;
  }
  selectedId = id;
  dom.elementSelect.value = id;
  scene?.setSelected(id);
  clearFieldError(dom.inspectorError);
  renderElementList();
  syncInspector();
}

function applyInspectorError(input, message) {
  input?.setAttribute('aria-invalid', 'true');
  setFieldError(dom.inspectorError, message);
}

function handlePositionInput(axis, input) {
  clearFieldError(dom.inspectorError);
  const label = axis === 'x' ? 'X position' : 'Z position';
  const raw = input.value.trim();
  if (raw === '') {
    applyInspectorError(input, `Enter a value for ${label.toLowerCase()}.`);
    return;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    applyInspectorError(input, `${label} must be a finite number.`);
    return;
  }

  const result = validateCandidate(selectedId, state, { [axis]: value });
  if (!result.ok) {
    applyInspectorError(input, result.error);
    return;
  }

  input.setAttribute('aria-invalid', 'false');
  state[selectedId][axis] = value;
  activeRevisionId = null;
  scene?.setElementState(selectedId, state[selectedId]);
  updatePlan();
  updateStageSelection();
  updateLayoutStatus();
}

function handleRotationInput() {
  clearFieldError(dom.inspectorError);
  const raw = dom.rotation.value.trim();
  if (raw === '') {
    applyInspectorError(dom.rotation, 'Enter a rotation value.');
    return;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    applyInspectorError(dom.rotation, 'Rotation must be a finite number.');
    return;
  }

  const result = validateCandidate(selectedId, state, { rotation: value });
  if (!result.ok) {
    applyInspectorError(dom.rotation, result.error);
    return;
  }

  dom.rotation.setAttribute('aria-invalid', 'false');
  state[selectedId].rotation = value;
  activeRevisionId = null;
  scene?.setElementState(selectedId, state[selectedId]);
  updateRangeHints();
  updatePlan();
  updateLayoutStatus();
}

function setVisibility(id, visible) {
  if (!ELEMENT_SPECS[id]) {
    return;
  }
  const result = validateCandidate(id, state, { visible });
  if (!result.ok) {
    showToast(result.error, 'error');
    return;
  }

  state[id].visible = visible;
  activeRevisionId = null;
  scene?.setElementState(id, state[id]);
  renderElementList();

  if (id === selectedId) {
    dom.visibilityToggle.checked = visible;
    dom.visibilityHint.textContent = visible ? 'Shown in the active layout' : 'Hidden from the room view';
    updateStageSelection();
    updatePlan();
  }
  updateLayoutStatus();
}

function resetLayout({ announce = true } = {}) {
  state = createDefaultState();
  activeRevisionId = null;
  clearFieldError(dom.inspectorError);
  scene?.setState(state);
  scene?.setSelected(selectedId);
  renderElementList();
  syncInspector();
  if (announce) {
    showToast('Layout reset to the default arrangement.', 'success');
  }
}

function createRevisionId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `rev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatRevisionDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Saved locally';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function renderRevisions() {
  revisions.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  dom.revisionCount.textContent = `${revisions.length} saved`;
  dom.statusRevisions.textContent = `${revisions.length} local revision${revisions.length === 1 ? '' : 's'}`;
  dom.revisionList.replaceChildren();

  if (revisions.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'revision-empty';
    empty.textContent = 'No saved layouts yet. Name this view and press Save to keep it in this browser.';
    dom.revisionList.append(empty);
    return;
  }

  for (const revision of revisions) {
    const item = document.createElement('div');
    item.className = `revision-item${revision.id === activeRevisionId ? ' is-active' : ''}`;
    item.dataset.revisionId = revision.id;

    const main = document.createElement('div');
    main.className = 'revision-main';
    const name = document.createElement('span');
    name.className = 'revision-name';
    name.textContent = revision.name;
    const meta = document.createElement('span');
    meta.className = 'revision-meta';
    meta.textContent = formatRevisionDate(revision.savedAt);
    main.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'revision-actions';

    const loadButton = document.createElement('button');
    loadButton.type = 'button';
    loadButton.className = 'revision-btn';
    loadButton.dataset.action = 'load';
    loadButton.textContent = 'Load';
    loadButton.title = `Load revision ${revision.name}`;

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'revision-btn delete';
    deleteButton.dataset.action = 'delete';
    deleteButton.textContent = 'Delete';
    deleteButton.title = `Delete revision ${revision.name}`;

    actions.append(loadButton, deleteButton);
    item.append(main, actions);
    dom.revisionList.append(item);
  }
}

function saveCurrentRevision() {
  clearFieldError(dom.revisionError);
  dom.revisionName.setAttribute('aria-invalid', 'false');

  const cleanedName = dom.revisionName.value.trim().replace(/\s+/g, ' ');
  if (!cleanedName) {
    dom.revisionName.setAttribute('aria-invalid', 'true');
    setFieldError(dom.revisionError, 'Enter a name for this revision.');
    dom.revisionName.focus();
    return;
  }

  const existing = revisions.find(
    (revision) => revision.name.toLowerCase() === cleanedName.toLowerCase(),
  );
  const savedAt = new Date().toISOString();
  const revisionId = existing ? existing.id : createRevisionId();
  const revision = {
    id: revisionId,
    name: cleanedName.slice(0, 32),
    savedAt,
    state: cloneState(state),
  };

  const nextRevisions = existing
    ? revisions.map((item) => (item.id === existing.id ? revision : item))
    : [revision, ...revisions];
  nextRevisions.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));

  const persisted = writeStoredRevisions(nextRevisions);
  if (!persisted.ok) {
    showToast(`Could not save revision: ${persisted.error}`, 'error');
    return;
  }

  revisions = nextRevisions;
  activeRevisionId = revisionId;
  dom.revisionName.value = '';
  renderRevisions();
  updateLayoutStatus();
  showToast(
    existing
      ? `Revision “${revision.name}” updated.`
      : `Revision “${revision.name}” saved locally.`,
    'success',
  );
}

function loadRevision(revisionId) {
  const revision = revisions.find((item) => item.id === revisionId);
  if (!revision) {
    return;
  }
  const result = validateState(revision.state);
  if (!result.ok) {
    showToast(`Could not load “${revision.name}”: ${result.error}`, 'error');
    return;
  }

  state = cloneState(result.state);
  activeRevisionId = revision.id;
  clearFieldError(dom.inspectorError);
  scene?.setState(state);
  scene?.setSelected(selectedId);
  renderElementList();
  syncInspector();
  renderRevisions();
  showToast(`Loaded revision “${revision.name}”.`, 'success');
}

function deleteRevision(revisionId) {
  const revision = revisions.find((item) => item.id === revisionId);
  if (!revision) {
    return;
  }
  const nextRevisions = revisions.filter((item) => item.id !== revisionId);
  const persisted = writeStoredRevisions(nextRevisions);
  if (!persisted.ok) {
    showToast(`Could not delete revision: ${persisted.error}`, 'error');
    return;
  }

  revisions = nextRevisions;
  if (activeRevisionId === revisionId) {
    activeRevisionId = null;
  }
  renderRevisions();
  updateLayoutStatus();
  showToast(`Deleted revision “${revision.name}”.`, 'success');
}

function exportLayout() {
  const validation = validateState(state);
  if (!validation.ok) {
    showToast(`Could not export: ${validation.error}`, 'error');
    return;
  }

  const json = serializeExportDocument(validation.state);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `gallery-layout-${dateStamp}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('Layout exported as JSON.', 'success');
}

async function importLayoutFile(file) {
  let text;
  try {
    text = await file.text();
  } catch (error) {
    showToast('The selected file could not be read.', 'error');
    return;
  }

  const result = parseAndValidateImport(text);
  if (!result.ok) {
    showToast(`Import rejected: ${result.error}`, 'error', 6500);
    return;
  }

  state = cloneState(result.state);
  activeRevisionId = null;
  clearFieldError(dom.inspectorError);
  scene?.setState(state);
  scene?.setSelected(selectedId);
  renderElementList();
  syncInspector();
  renderRevisions();
  showToast(`Imported “${file.name}” successfully.`, 'success');
}

function updateCameraUI(bookmarkName) {
  for (const button of dom.cameraButtons) {
    const isActive = button.dataset.cameraBookmark === bookmarkName;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  }
  const bookmark = bookmarkName ? CAMERA_BOOKMARKS[bookmarkName] : null;
  dom.cameraViewLabel.textContent = bookmark ? bookmark.label : 'Free orbit';
}

function initializeScene() {
  try {
    scene = new GalleryScene(dom.canvas, {
      onSelect: (id) => selectElement(id),
      onCameraChange: (name) => updateCameraUI(name),
    });
    scene.setState(state);
    scene.setSelected(selectedId);
    dom.stageLoader.classList.add('is-hidden');
    window.requestAnimationFrame(() => {
      dom.stageLoader.hidden = true;
    });
  } catch (error) {
    console.error('Unable to start the 3D gallery scene.', error);
    dom.stageLoader.classList.add('is-error');
    dom.stageLoader.replaceChildren();
    const message = document.createElement('span');
    message.textContent = '3D preview unavailable. WebGL could not start in this browser.';
    dom.stageLoader.append(message);
  }
}

function bindEvents() {
  dom.elementSelect.addEventListener('change', () => selectElement(dom.elementSelect.value));

  dom.elementList.addEventListener('click', (event) => {
    const visibilityButton = event.target.closest('button[data-toggle-visibility]');
    if (visibilityButton) {
      const id = visibilityButton.dataset.toggleVisibility;
      setVisibility(id, !state[id].visible);
      return;
    }
    const selectButton = event.target.closest('button[data-select-id]');
    if (selectButton) {
      selectElement(selectButton.dataset.selectId);
    }
  });

  dom.posX.addEventListener('input', () => handlePositionInput('x', dom.posX));
  dom.posX.addEventListener('change', () => handlePositionInput('x', dom.posX));
  dom.posZ.addEventListener('input', () => handlePositionInput('z', dom.posZ));
  dom.posZ.addEventListener('change', () => handlePositionInput('z', dom.posZ));
  dom.rotation.addEventListener('input', handleRotationInput);
  dom.rotation.addEventListener('change', handleRotationInput);

  dom.visibilityToggle.addEventListener('change', () => {
    setVisibility(selectedId, dom.visibilityToggle.checked);
  });

  dom.resetLayoutButton.addEventListener('click', () => resetLayout());

  dom.revisionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveCurrentRevision();
  });

  dom.revisionName.addEventListener('input', () => {
    dom.revisionName.setAttribute('aria-invalid', 'false');
    clearFieldError(dom.revisionError);
  });

  dom.revisionList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) {
      return;
    }
    const item = button.closest('.revision-item');
    if (!item) {
      return;
    }
    if (button.dataset.action === 'load') {
      loadRevision(item.dataset.revisionId);
    } else if (button.dataset.action === 'delete') {
      deleteRevision(item.dataset.revisionId);
    }
  });

  dom.exportButton.addEventListener('click', exportLayout);
  dom.importButton.addEventListener('click', () => {
    dom.importInput.value = '';
    dom.importInput.click();
  });
  dom.importInput.addEventListener('change', async () => {
    const file = dom.importInput.files?.[0];
    if (!file) {
      return;
    }
    await importLayoutFile(file);
    dom.importInput.value = '';
  });

  for (const button of dom.cameraButtons) {
    button.addEventListener('click', () => {
      const name = button.dataset.cameraBookmark;
      if (scene) {
        scene.applyCameraBookmark(name, true);
      } else {
        updateCameraUI(name);
      }
    });
  }

  dom.stageRecenter.addEventListener('click', () => {
    scene?.applyCameraBookmark('overview', true);
  });

  window.addEventListener('storage', (event) => {
    if (event.key === REVISIONS_STORAGE_KEY) {
      revisions = readStoredRevisions();
      renderRevisions();
      updateLayoutStatus();
    }
  });
}

populateElementSelect();
renderElementList();
renderRevisions();
syncInspector();
bindEvents();
initializeScene();
