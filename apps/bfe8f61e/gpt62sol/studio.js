import { createGallery } from './gallery.js';
import { defaultLayout, elements, findElement, validateLayout } from './layout.js';

const byId = id => document.getElementById(id);
const selector = byId('element');
const fields = Object.fromEntries(['position-x', 'position-z', 'rotation'].map(id => [id, byId(id)]));
const visibility = byId('visibility');
const editStatus = byId('edit-status');
const revisionStatus = byId('revision-status');
const fileStatus = byId('file-status');
const revisionName = byId('revision-name');
const revisionList = byId('revision-list');
const importFile = byId('import-file');
const bookmarks = [...document.querySelectorAll('[data-view]')];
const storageKey = 'form-field.gallery-revisions.v1';
const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

let layout = validateLayout(defaultLayout());
let gallery;
let importSequence = 0;

try {
  gallery = createGallery(byId('stage'));
} catch (error) {
  console.warn('Could not initialize the 3D preview:', error);
  byId('stage').querySelector('canvas')?.remove();
  byId('render-error').hidden = false;
  bookmarks.forEach(button => { button.disabled = true; });
}

function status(output, message = '', error = false) {
  output.textContent = message;
  output.dataset.error = String(error);
  output.hidden = !message;
}

function refreshInspector() {
  const selected = findElement(layout.elements, selector.value);
  fields['position-x'].value = String(selected.position.x);
  fields['position-z'].value = String(selected.position.z);
  fields.rotation.value = String(selected.rotation);
  visibility.checked = selected.visible;
  byId('element-detail').textContent = elements[selected.id].detail;
  Object.values(fields).forEach(field => field.removeAttribute('aria-invalid'));
  status(editStatus);
}

function render() {
  gallery?.apply(layout, selector.value);
}

function setActive(nextLayout) {
  layout = nextLayout;
  refreshInspector();
  render();
}

function changeField(field) {
  try {
    const text = field.value.trim();
    const value = Number(text);
    if (!numberPattern.test(text) || !Number.isFinite(value)) throw new Error('Enter a finite number. No change was made.');
    const nextLayout = structuredClone(layout);
    const selected = findElement(nextLayout.elements, selector.value);
    if (field.id === 'rotation') selected.rotation = value;
    else selected.position[field.id === 'position-x' ? 'x' : 'z'] = value;
    setActive(validateLayout(nextLayout));
  } catch (error) {
    field.setAttribute('aria-invalid', 'true');
    status(editStatus, error.message, true);
  }
}

for (const field of Object.values(fields)) {
  field.addEventListener('change', () => changeField(field));
  field.addEventListener('keydown', event => {
    if (event.key === 'Enter') changeField(field);
    if (event.key === 'Escape') refreshInspector();
  });
}

visibility.addEventListener('change', () => {
  const nextLayout = structuredClone(layout);
  findElement(nextLayout.elements, selector.value).visible = visibility.checked;
  setActive(validateLayout(nextLayout));
});

selector.addEventListener('change', () => {
  refreshInspector();
  render();
});

function selectView(view) {
  gallery?.setView(view);
  bookmarks.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
}

bookmarks.forEach(button => button.addEventListener('click', () => selectView(button.dataset.view)));

function readRevisions() {
  const stored = localStorage.getItem(storageKey);
  if (stored === null) return [];
  const values = JSON.parse(stored);
  if (!Array.isArray(values)) throw new Error('Saved revisions could not be read.');
  const names = new Set();
  return values.map(entry => {
    if (typeof entry?.name !== 'string' || !entry.name.trim() || entry.name.length > 60 || names.has(entry.name)) throw new Error('A saved revision has an invalid name.');
    names.add(entry.name);
    return { name: entry.name, layout: validateLayout(entry.layout) };
  });
}

function refreshRevisions(revisions, selected = '') {
  revisionList.replaceChildren();
  if (revisions.length) {
    for (const { name } of revisions) revisionList.add(new Option(name, name));
    if (revisions.some(entry => entry.name === selected)) revisionList.value = selected;
  } else revisionList.add(new Option('No saved revisions', ''));
  revisionList.disabled = !revisions.length;
  byId('load').disabled = !revisions.length;
  byId('delete').disabled = !revisions.length;
}

function saveRevision() {
  try {
    const name = revisionName.value.trim();
    if (!name || name.length > 60) throw new Error('Enter a revision name from 1 to 60 characters.');
    const existing = readRevisions();
    const revisions = [{ name, layout }, ...existing.filter(entry => entry.name !== name)];
    localStorage.setItem(storageKey, JSON.stringify(revisions));
    refreshRevisions(revisions, name);
    revisionName.value = name;
    status(revisionStatus, `${existing.length === revisions.length ? 'Updated' : 'Saved'} “${name}”.`);
  } catch (error) {
    status(revisionStatus, `Could not save. ${error.message}`, true);
  }
}

byId('save').addEventListener('click', saveRevision);
revisionName.addEventListener('keydown', event => { if (event.key === 'Enter') saveRevision(); });

byId('load').addEventListener('click', () => {
  const name = revisionList.value;
  try {
    const entry = readRevisions().find(revision => revision.name === name);
    if (!entry) throw new Error('This revision is no longer available.');
    setActive(entry.layout);
    revisionName.value = name;
    status(revisionStatus, `Loaded “${name}”.`);
  } catch (error) {
    status(revisionStatus, `Could not load. ${error.message}`, true);
  }
});

byId('delete').addEventListener('click', () => {
  const name = revisionList.value;
  try {
    const existing = readRevisions();
    const revisions = existing.filter(entry => entry.name !== name);
    if (revisions.length === existing.length) throw new Error('This revision is no longer available.');
    localStorage.setItem(storageKey, JSON.stringify(revisions));
    refreshRevisions(revisions);
    if (revisionName.value === name) revisionName.value = '';
    status(revisionStatus, `Deleted “${name}”. The active layout is unchanged.`);
  } catch (error) {
    status(revisionStatus, `Could not delete. ${error.message}`, true);
  }
});

byId('reset').addEventListener('click', () => {
  selector.value = 'display';
  setActive(defaultLayout());
  selectView('overview');
  status(fileStatus);
  status(revisionStatus, 'Default layout restored. Saved revisions are unchanged.');
});

byId('export-button').addEventListener('click', () => {
  const file = new Blob([`${JSON.stringify(layout, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const download = document.createElement('a');
  download.href = url;
  download.download = 'gallery-layout.json';
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(fileStatus, 'Layout exported as gallery-layout.json.');
});

byId('import-button').addEventListener('click', () => importFile.click());
importFile.addEventListener('change', async () => {
  const [file] = importFile.files;
  importFile.value = '';
  if (!file) return;
  const sequence = ++importSequence;
  try {
    if (file.size > 128 * 1024) throw new Error('The layout file is too large.');
    let contents;
    try { contents = JSON.parse(await file.text()); }
    catch { throw new Error('The file could not be read as JSON.'); }
    const nextLayout = validateLayout(contents);
    if (sequence !== importSequence) return;
    setActive(nextLayout);
    status(fileStatus, `Imported “${file.name}”.`);
  } catch (error) {
    if (sequence === importSequence) status(fileStatus, `Import rejected. ${error.message} The active layout is unchanged.`, true);
  }
});

window.addEventListener('storage', event => {
  if (event.key !== null && event.key !== storageKey) return;
  try { refreshRevisions(readRevisions(), revisionList.value); }
  catch (error) { status(revisionStatus, `Could not read revisions. ${error.message}`, true); }
});

setActive(layout);
try { refreshRevisions(readRevisions()); }
catch (error) { status(revisionStatus, `Could not read revisions. ${error.message}`, true); }
