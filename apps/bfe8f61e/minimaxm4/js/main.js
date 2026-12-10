import {
  ELEMENTS,
  ELEMENT_BY_ID,
  DEFAULT_LAYOUT,
  REVISION_NAME_LIMIT,
  cloneLayout,
  layoutsEqual,
  validatePatch,
  validateLayout,
  buildSnapshot,
  parseSnapshot,
  allowedRange,
  describeRange,
  formatNumber,
  roundTo,
} from './model.js';
import { createStage } from './scene.js';
import { createRevisionStore, STORAGE_KEY } from './storage.js';

const MAX_IMPORT_BYTES = 256 * 1024;
const CATEGORY_LABELS = Object.freeze({ format: 'Format', hierarchy: 'Hierarchy', type: 'Type', bounds: 'Bounds' });

const byId = (id) => document.getElementById(id);

const dom = {
  panel: byId('panel'),
  canvas: byId('stage'),
  banner: byId('stage-banner'),
  elementSelect: byId('element-select'),
  nested: byId('element-nested'),
  x: byId('input-x'),
  z: byId('input-z'),
  rotation: byId('input-rotation'),
  visible: byId('input-visible'),
  range: byId('element-range'),
  elementStatus: byId('element-status'),
  rotateLeft: byId('rotate-ccw'),
  rotateRight: byId('rotate-cw'),
  bookmarkOverview: byId('bookmark-overview'),
  bookmarkPerson: byId('bookmark-person'),
  revisionName: byId('revision-name'),
  revisionSave: byId('revision-save'),
  revisionList: byId('revision-list'),
  revisionLoad: byId('revision-load'),
  revisionDelete: byId('revision-delete'),
  revisionReset: byId('revision-reset'),
  revisionCount: byId('revision-count'),
  revisionMeta: byId('revision-meta'),
  revisionStatus: byId('revision-status'),
  jsonExport: byId('json-export'),
  jsonImport: byId('json-import'),
  jsonFileButton: byId('json-file-button'),
  jsonFile: byId('json-file'),
  jsonText: byId('json-text'),
  jsonStatus: byId('json-status'),
};

const FIELDS = {
  x: { input: dom.x, label: 'X', decimals: 4 },
  z: { input: dom.z, label: 'Z', decimals: 4 },
  rotation: { input: dom.rotation, label: 'Rotation', decimals: 2 },
};

const state = {
  layout: cloneLayout(DEFAULT_LAYOUT),
  selectedId: 'exhibit',
  bookmark: 'overview',
  revision: null,
};

const store = createRevisionStore();

function createFallbackStage() {
  const noop = () => {};
  return {
    setLayout: noop,
    readLayout: () => cloneLayout(state.layout),
    select: noop,
    goToBookmark: noop,
    flashBounds: noop,
    resize: noop,
    renderNow: noop,
    getState: () => ({ layout: cloneLayout(state.layout), selectedId: state.selectedId, bookmark: null, tweening: false, camera: null }),
    getRendererInfo: () => null,
    projectFitPoints: () => null,
  };
}

let stage;
try {
  stage = createStage(dom.canvas, {
    onPick(id) {
      if (id === state.selectedId) return;
      state.selectedId = id;
      stage.select(id);
      renderInspector();
      setStatus(dom.elementStatus, '', '');
    },
    onUserCamera() {
      state.bookmark = null;
      renderBookmarks();
    },
  });
} catch (error) {
  console.error(error);
  stage = createFallbackStage();
  dom.banner.hidden = false;
  dom.banner.textContent = 'The 3D view could not start because WebGL is unavailable. Layout controls, revisions and JSON snapshots still work.';
}

function setStatus(node, tone, message) {
  node.textContent = '';
  if (!message) {
    delete node.dataset.tone;
    return;
  }
  node.dataset.tone = tone;
  node.textContent = message;
}

function setInvalid(input, invalid) {
  input.setAttribute('aria-invalid', String(invalid));
}

function formatTimestamp(iso, compact = false) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    const options = compact
      ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { dateStyle: 'medium', timeStyle: 'short' };
    return new Intl.DateTimeFormat(undefined, options).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function applyLayout(layout, options = {}) {
  state.layout = cloneLayout(layout);
  stage.setLayout(state.layout);
  renderInspector(options);
  renderRevisions();
  if (!options.preserve) setStatus(dom.elementStatus, '', '');
}

function renderInspector(options = {}) {
  const element = ELEMENT_BY_ID[state.selectedId];
  const value = state.layout[state.selectedId];
  dom.elementSelect.value = state.selectedId;
  for (const [key, field] of Object.entries(FIELDS)) {
    field.input.disabled = element.fixed;
    if (field.input === options.preserve) continue;
    field.input.value = formatNumber(value[key], field.decimals);
    setInvalid(field.input, false);
  }
  dom.visible.checked = value.visible;
  dom.rotateLeft.disabled = element.fixed;
  dom.rotateRight.disabled = element.fixed;
  dom.nested.textContent = element.fixed
    ? `Fixed · nested: ${element.nested}`
    : `Nested: ${element.nested}`;
  dom.range.textContent = element.fixed
    ? 'Position and rotation are locked; visibility can be toggled.'
    : `Allowed at ${formatNumber(value.rotation)}°: ${describeRange(allowedRange(element, value.rotation))}`;
}

function rejectElement(message) {
  setStatus(dom.elementStatus, 'error', `Rejected: ${message} Nothing was changed.`);
  stage.flashBounds();
}

function readNumber(input) {
  if (input.validity && input.validity.badInput) return { kind: 'incomplete' };
  const raw = input.value.trim();
  if (raw === '') return { kind: 'empty' };
  if (/[.\-+eE]$/.test(raw)) return { kind: 'incomplete' };
  const value = Number(raw);
  return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'overflow' };
}

function restoreField(field, key) {
  field.input.value = formatNumber(state.layout[state.selectedId][key], field.decimals);
  setInvalid(field.input, false);
}

function commitField(key, final) {
  const field = FIELDS[key];
  const element = ELEMENT_BY_ID[state.selectedId];
  if (element.fixed) return;
  const current = state.layout[state.selectedId];
  const entered = readNumber(field.input);
  if (entered.kind !== 'number') {
    if (final || entered.kind === 'overflow') {
      restoreField(field, key);
      rejectElement(entered.kind === 'overflow' ? `${field.label} must be a finite number.` : `${field.label} needs a number.`);
    } else if (entered.kind === 'empty') {
      setInvalid(field.input, true);
      setStatus(dom.elementStatus, 'error', `Enter a number for ${field.label}.`);
    }
    return;
  }
  const result = validatePatch(element.id, state.layout, { [key]: roundTo(entered.value, field.decimals) });
  if (result.ok) {
    setInvalid(field.input, false);
    if (result.value[key] !== current[key]) {
      setStatus(dom.elementStatus, '', '');
      applyLayout({ ...state.layout, [element.id]: result.value }, { preserve: final ? null : field.input });
    } else if (!final) {
      setStatus(dom.elementStatus, '', '');
    } else {
      renderInspector();
    }
    return;
  }
  restoreField(field, key);
  rejectElement(result.issues[0].message);
}

function rotateBy(delta) {
  const element = ELEMENT_BY_ID[state.selectedId];
  if (element.fixed) return;
  let rotation = state.layout[state.selectedId].rotation + delta;
  if (rotation > 180) rotation -= 360;
  if (rotation < -180) rotation += 360;
  const result = validatePatch(element.id, state.layout, { rotation });
  if (!result.ok) {
    rejectElement(result.issues[0].message);
    return;
  }
  applyLayout({ ...state.layout, [element.id]: result.value });
  setStatus(dom.elementStatus, 'ok', `Rotated to ${formatNumber(rotation)}°.`);
}

function renderBookmarks() {
  dom.bookmarkOverview.setAttribute('aria-pressed', String(state.bookmark === 'overview'));
  dom.bookmarkPerson.setAttribute('aria-pressed', String(state.bookmark === 'person'));
}

function setBookmark(name, options) {
  state.bookmark = name;
  stage.goToBookmark(name, options);
  renderBookmarks();
}

function selectedRevision() {
  return store.list().find((entry) => entry.name === state.revision) || null;
}

function renderRevisions() {
  const entries = store.list();
  if (!entries.some((entry) => entry.name === state.revision)) {
    state.revision = entries.length > 0 ? entries[0].name : null;
  }
  dom.revisionList.textContent = '';
  if (entries.length === 0) {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'No saved revisions';
    placeholder.disabled = true;
    placeholder.selected = true;
    dom.revisionList.append(placeholder);
  } else {
    for (const entry of entries) {
      const option = document.createElement('option');
      option.value = entry.name;
      option.textContent = `${entry.name} — ${formatTimestamp(entry.savedAt)}`;
      dom.revisionList.append(option);
    }
    dom.revisionList.value = state.revision;
  }
  dom.revisionLoad.disabled = state.revision === null;
  dom.revisionDelete.disabled = state.revision === null;
  dom.revisionCount.textContent = entries.length === 1 ? '1 saved' : `${entries.length} saved`;
  const current = selectedRevision();
  if (!current) {
    dom.revisionMeta.textContent = store.isPersistent()
      ? 'Revisions are stored in this browser only.'
      : 'Local storage is unavailable, so revisions last for this session only.';
  } else {
    const status = layoutsEqual(state.layout, current.layout) ? 'matches scene' : 'modified';
    dom.revisionMeta.textContent = `${current.name} · ${formatTimestamp(current.savedAt, true)} · ${status}`;
  }
}

function saveRevision() {
  const name = dom.revisionName.value.trim();
  if (name === '') {
    setInvalid(dom.revisionName, true);
    setStatus(dom.revisionStatus, 'error', 'Enter a name before saving.');
    dom.revisionName.focus();
    return;
  }
  if (name.length > REVISION_NAME_LIMIT) {
    setInvalid(dom.revisionName, true);
    setStatus(dom.revisionStatus, 'error', `Names are limited to ${REVISION_NAME_LIMIT} characters.`);
    return;
  }
  setInvalid(dom.revisionName, false);
  const result = store.save(name, state.layout, new Date().toISOString());
  state.revision = name;
  renderRevisions();
  const action = result.replaced ? `Updated “${name}”.` : `Saved “${name}”.`;
  setStatus(
    dom.revisionStatus,
    result.stored ? 'ok' : 'warn',
    result.stored ? action : `${action} Local storage is unavailable, so it lasts for this session only.`,
  );
}

function loadRevision() {
  const entry = selectedRevision();
  if (!entry) {
    setStatus(dom.revisionStatus, 'error', 'Choose a revision to load.');
    return;
  }
  const result = validateLayout(entry.layout);
  if (!result.ok) {
    setStatus(dom.revisionStatus, 'error', `“${entry.name}” could not be loaded: ${result.issues[0].message} The scene was not changed.`);
    return;
  }
  applyLayout(result.layout);
  dom.revisionName.value = entry.name;
  setStatus(dom.revisionStatus, 'ok', `Loaded “${entry.name}”.`);
}

function deleteRevision() {
  const entry = selectedRevision();
  if (!entry) {
    setStatus(dom.revisionStatus, 'error', 'Choose a revision to delete.');
    return;
  }
  store.remove(entry.name);
  state.revision = null;
  renderRevisions();
  setStatus(dom.revisionStatus, 'ok', `Deleted “${entry.name}”. The scene was not changed.`);
}

function resetLayout() {
  applyLayout(cloneLayout(DEFAULT_LAYOUT));
  setStatus(dom.revisionStatus, 'ok', 'Reset to the default layout. Saved revisions were kept.');
}

function showJsonIssues(issues, source) {
  const node = dom.jsonStatus;
  node.textContent = '';
  node.dataset.tone = 'error';
  const heading = document.createElement('p');
  heading.className = 'status__heading';
  heading.textContent = `Import rejected${source ? ` (${source})` : ''}: the scene was not changed.`;
  node.append(heading);
  const list = document.createElement('ul');
  list.className = 'issue-list';
  for (const issue of issues.slice(0, 8)) {
    const item = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = `tag tag--${issue.category}`;
    tag.textContent = CATEGORY_LABELS[issue.category] || issue.category;
    const text = document.createElement('span');
    text.textContent = issue.message;
    const path = document.createElement('code');
    path.textContent = issue.path;
    item.append(tag, text, path);
    list.append(item);
  }
  node.append(list);
  if (issues.length > 8) {
    const more = document.createElement('p');
    more.textContent = `…and ${issues.length - 8} more problems.`;
    node.append(more);
  }
}

function exportJson() {
  const name = dom.revisionName.value.trim() || state.revision || '';
  const text = JSON.stringify(buildSnapshot(state.layout, { name, exportedAt: new Date().toISOString() }), null, 2);
  dom.jsonText.value = text;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'exhibit-layout.json';
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  setStatus(dom.jsonStatus, 'ok', `Exported ${ELEMENTS.length} elements as exhibit-layout.json.`);
}

function importJsonText(text, source = '') {
  if (text.length > MAX_IMPORT_BYTES) {
    showJsonIssues([{ category: 'format', path: '$', message: `The snapshot is larger than ${MAX_IMPORT_BYTES / 1024} KB.` }], source);
    return false;
  }
  const result = parseSnapshot(text);
  if (!result.ok) {
    showJsonIssues(result.issues, source);
    return false;
  }
  applyLayout(result.layout);
  setStatus(
    dom.jsonStatus,
    'ok',
    `Imported ${ELEMENTS.length} elements${result.name ? ` from “${result.name}”` : ''}. Hierarchy, types and bounds all passed.`,
  );
  return true;
}

async function importJsonFile(file) {
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    showJsonIssues([{ category: 'format', path: '$', message: `The file is larger than ${MAX_IMPORT_BYTES / 1024} KB.` }], file.name);
    return;
  }
  let text;
  try {
    text = await file.text();
  } catch {
    showJsonIssues([{ category: 'format', path: '$', message: 'The file could not be read.' }], file.name);
    return;
  }
  dom.jsonText.value = text;
  importJsonText(text, file.name);
}

function layoutViewport() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const rect = dom.panel.getBoundingClientRect();
  const sheet = rect.width > width * 0.8;
  const safe = sheet
    ? { left: 14, right: width - 14, top: 62, bottom: rect.top - 60 }
    : { left: rect.right + 26, right: width - 26, top: 26, bottom: height - 50 };
  stage.resize(width, height, safe);
}

for (const element of ELEMENTS) {
  const option = document.createElement('option');
  option.value = element.id;
  option.textContent = element.fixed ? `${element.label} (fixed)` : element.label;
  dom.elementSelect.append(option);
}

dom.elementSelect.addEventListener('change', () => {
  if (!ELEMENT_BY_ID[dom.elementSelect.value]) return;
  state.selectedId = dom.elementSelect.value;
  stage.select(state.selectedId);
  renderInspector();
  setStatus(dom.elementStatus, '', '');
});

const editBase = new Map();

for (const [key, field] of Object.entries(FIELDS)) {
  field.input.addEventListener('focus', () => {
    editBase.set(key, state.layout[state.selectedId][key]);
  });
  field.input.addEventListener('blur', () => editBase.delete(key));
  field.input.addEventListener('input', () => commitField(key, false));
  field.input.addEventListener('change', () => commitField(key, true));
  field.input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !editBase.has(key)) return;
    const base = editBase.get(key);
    const id = state.selectedId;
    if (state.layout[id][key] !== base) {
      applyLayout({ ...state.layout, [id]: { ...state.layout[id], [key]: base } });
    } else {
      renderInspector();
    }
    setStatus(dom.elementStatus, '', '');
  });
}

dom.visible.addEventListener('change', () => {
  const id = state.selectedId;
  applyLayout({ ...state.layout, [id]: { ...state.layout[id], visible: dom.visible.checked } });
  setStatus(dom.elementStatus, '', '');
});

dom.rotateLeft.addEventListener('click', () => rotateBy(-90));
dom.rotateRight.addEventListener('click', () => rotateBy(90));

dom.bookmarkOverview.addEventListener('click', () => setBookmark('overview'));
dom.bookmarkPerson.addEventListener('click', () => setBookmark('person'));

dom.revisionSave.addEventListener('click', saveRevision);
dom.revisionLoad.addEventListener('click', loadRevision);
dom.revisionDelete.addEventListener('click', deleteRevision);
dom.revisionReset.addEventListener('click', resetLayout);
dom.revisionName.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') saveRevision();
});
dom.revisionName.addEventListener('input', () => setInvalid(dom.revisionName, false));
dom.revisionList.addEventListener('change', () => {
  state.revision = dom.revisionList.value || null;
  if (state.revision) dom.revisionName.value = state.revision;
  renderRevisions();
});

dom.jsonExport.addEventListener('click', exportJson);
dom.jsonImport.addEventListener('click', () => {
  const text = dom.jsonText.value.trim();
  if (text === '') {
    showJsonIssues([{ category: 'format', path: '$', message: 'There is no JSON to import. Export the layout first or paste a snapshot.' }], '');
    return;
  }
  importJsonText(text, 'pasted text');
});
dom.jsonFileButton.addEventListener('click', () => dom.jsonFile.click());
dom.jsonFile.addEventListener('change', () => {
  const file = dom.jsonFile.files && dom.jsonFile.files[0];
  dom.jsonFile.value = '';
  importJsonFile(file);
});

const tabs = [...document.querySelectorAll('.tabs__tab')];
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    dom.panel.dataset.tab = tab.dataset.tab;
    for (const other of tabs) other.setAttribute('aria-selected', String(other === tab));
  });
}

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  store.reload();
  renderRevisions();
});
window.addEventListener('resize', layoutViewport);
if (typeof ResizeObserver === 'function') new ResizeObserver(layoutViewport).observe(dom.panel);

stage.setLayout(state.layout);
stage.select(state.selectedId);
layoutViewport();
stage.goToBookmark('overview', { instant: true });
renderInspector();
renderBookmarks();
renderRevisions();
if (store.wasUnreadable()) {
  setStatus(dom.revisionStatus, 'warn', 'Saved revisions could not be read and were skipped.');
}

window.__exhibitStudio = {
  get layout() {
    return cloneLayout(state.layout);
  },
  get selectedId() {
    return state.selectedId;
  },
  get bookmark() {
    return state.bookmark;
  },
  stage,
  store,
  ELEMENTS,
  parseSnapshot,
};
