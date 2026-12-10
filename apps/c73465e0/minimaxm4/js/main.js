/**
 * Vibe Draw - offline 3D world.
 *
 * Wires the world, the sketch pad and the localStorage persistence layer to
 * the page. Saved worlds live under a single localStorage key and are restored
 * automatically on load; nothing here talks to a backend or the network.
 */
import * as THREE from 'three';
import { createWorld, PRIMITIVES, getObjectId, getObjectName, describeObjectType } from './world.js';
import { createSketch, SKETCH_COLORS, SKETCH_SIZES } from './sketch.js';
import * as persistence from './persistence.js';

const STORAGE_KEY = persistence.STORAGE_KEY;

const element = (id) => document.getElementById(id);

const els = {
  app: element('app'),
  tabButtons: Array.from(document.querySelectorAll('.tab[data-tab]')),
  viewSketch: element('view-sketch'),
  viewWorld: element('view-world'),
  stage: element('world-stage'),
  stageHint: element('stage-hint'),
  canvas: element('world-canvas'),
  webglFallback: element('webgl-fallback'),
  panel: element('world-panel'),
  storageCard: element('storage-card'),
  btnSave: element('btn-save-world'),
  btnLoad: element('btn-load-world'),
  btnClear: element('btn-clear-world'),
  status: element('world-status'),
  statusText: element('world-status-text'),
  meta: element('storage-meta'),
  palette: element('palette'),
  importInput: element('input-import-gltf'),
  objectList: element('object-list'),
  objectCount: element('object-count'),
  objectEmpty: element('object-empty'),
  inspector: element('inspector-body'),
  modeButtons: Array.from(document.querySelectorAll('#transform-modes .seg')),
  btnDelete: element('btn-delete-object'),
  btnExport: element('btn-export-scene'),
  sketchCanvas: element('sketch-canvas'),
  sketchColors: element('sketch-colors'),
  sketchSizes: element('sketch-sizes'),
  sketchStatus: element('sketch-status'),
  btnSketchImprove: element('btn-sketch-improve'),
  btnSketchAuto: element('btn-sketch-auto'),
  btnSketchClear: element('btn-sketch-clear'),
  btnSketchMake3d: element('btn-sketch-make3d'),
};

const world = createWorld({
  canvas: els.canvas,
  onWebglError: () => {
    els.webglFallback.hidden = false;
  },
});

const sketch = createSketch({ canvas: els.sketchCanvas });

/* ------------------------------------------------------------------ *
 * Status + storage metadata
 * ------------------------------------------------------------------ */

function setStatus(message, state = 'info') {
  els.status.dataset.state = state;
  els.statusText.textContent = message;
}

function setSketchStatus(message) {
  els.sketchStatus.textContent = message;
}

function plural(count, word, pluralWord) {
  return `${count} ${count === 1 ? word : pluralWord || `${word}s`}`;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function describeCounts(objectCount, nodeCount) {
  if (!nodeCount || nodeCount === objectCount) return plural(objectCount, 'object');
  return `${plural(objectCount, 'top-level object')} (${nodeCount} total)`;
}

const storedSummary = { text: undefined, value: '' };

function summarizeStoredSnapshot(text) {
  if (storedSummary.text === text) return storedSummary.value;
  let value = 'saved world is corrupt';
  try {
    const parsed = JSON.parse(text);
    const count = Array.isArray(parsed && parsed.objects) ? parsed.objects.length : 0;
    const savedAt = formatTime(parsed && parsed.savedAt);
    value = `${plural(count, 'object')} saved${savedAt ? ` at ${savedAt}` : ''}`;
  } catch {
    /* keep the corrupt summary */
  }
  storedSummary.text = text;
  storedSummary.value = value;
  return value;
}

function refreshStorageMeta() {
  const stats = world.getStats();
  const read = persistence.readSnapshotText();
  let stored = 'nothing saved yet';
  if (!read.ok) stored = 'storage unavailable';
  else if (read.text !== null) stored = summarizeStoredSnapshot(read.text);
  els.meta.textContent = `Key "${STORAGE_KEY}" - ${stored}. Scene: ${plural(stats.roots, 'object')}, ${plural(stats.meshes, 'mesh', 'meshes')}.`;
}

/* ------------------------------------------------------------------ *
 * World persistence actions
 * ------------------------------------------------------------------ */

function handleSave() {
  const result = persistence.saveWorld(world.getWorldRoots());
  if (result.ok) {
    const { objectCount, nodeCount } = result.snapshot;
    setStatus(
      `World saved - ${describeCounts(objectCount, nodeCount)} written to browser storage at ${formatTime(result.snapshot.savedAt) || 'now'}.`,
      'success',
    );
  } else if (result.reason === 'unsupported') {
    setStatus(
      `Save aborted - ${plural(result.problems.length, 'unsupported object')}: ${persistence.describeProblems(result.problems)}. The previously saved world was left untouched.`,
      'error',
    );
  } else if (result.reason === 'storage-unavailable') {
    setStatus('Save failed - browser storage is unavailable, so nothing was written.', 'error');
  } else if (result.reason === 'write-failed') {
    setStatus(
      'Save failed - browser storage rejected the write (it may be full). The previously saved world was left untouched.',
      'error',
    );
  } else {
    setStatus(`Save failed - ${persistence.describeProblems(result.problems) || 'the world could not be serialized'}.`, 'error');
  }
  refreshStorageMeta();
  return result;
}

function applyLoadedWorld(result, { automatic }) {
  const prefix = automatic ? 'Saved world could not be restored' : 'Load rejected';
  if (!result.ok) {
    if (result.reason === 'missing') {
      setStatus(
        automatic
          ? 'No saved world found - starting with an empty world. Use Save World to keep your scene.'
          : 'No saved world found in browser storage - the current scene was left unchanged.',
        'info',
      );
      return result;
    }
    if (result.reason === 'storage-unavailable') {
      setStatus('Browser storage is unavailable, so worlds cannot be saved or restored in this session.', 'warning');
      return result;
    }
    setStatus(
      `${prefix} - the stored snapshot is corrupt: ${persistence.describeErrors(result.errors)} ` +
        (automatic
          ? 'Starting with an empty world; use Clear Saved World to discard the bad snapshot.'
          : 'The current scene was left unchanged.'),
      'error',
    );
    return result;
  }

  if (result.objects.length === 0) {
    setStatus(
      automatic
        ? 'The saved world is empty - starting with an empty world.'
        : 'The saved world is empty - the current scene was left unchanged.',
      'info',
    );
    result.objects.forEach((object) => persistence.disposeObjectTree(object));
    return result;
  }

  const applied = world.applyWorld(result.objects);
  if (!applied.ok) {
    setStatus(
      `${automatic ? 'Restore' : 'Load'} failed - the world could not be replaced (${applied.error}). The current scene was left unchanged.`,
      'error',
    );
    return { ...result, ok: false, reason: 'apply-failed' };
  }

  const { objectCount, nodeCount } = result.snapshot;
  const savedAt = formatTime(result.savedAt);
  setStatus(
    `${automatic ? 'Restored' : 'World loaded - restored'} ${describeCounts(objectCount, nodeCount)} from browser storage${savedAt ? ` (saved at ${savedAt})` : ''}.`,
    'success',
  );
  return result;
}

function handleLoad() {
  const result = persistence.loadWorld();
  const applied = applyLoadedWorld(result, { automatic: false });
  refreshStorageMeta();
  return applied;
}

function handleClear() {
  const read = persistence.readSnapshotText();
  if (!read.ok) {
    setStatus('Browser storage is unavailable, so there is nothing to clear.', 'warning');
    refreshStorageMeta();
    return { ok: false, reason: 'storage-unavailable' };
  }
  if (read.text === null) {
    setStatus('No saved world was stored - nothing to clear. The current scene is unchanged.', 'info');
    refreshStorageMeta();
    return { ok: false, reason: 'missing' };
  }
  const cleared = persistence.clearSnapshotText();
  if (!cleared.ok) {
    setStatus('Clear failed - browser storage could not be modified.', 'error');
  } else {
    setStatus('Saved world cleared from browser storage. The current scene is unchanged.', 'success');
  }
  refreshStorageMeta();
  return cleared;
}

function autoRestore() {
  const result = persistence.loadWorld();
  applyLoadedWorld(result, { automatic: true });
  refreshStorageMeta();
  return result;
}

/* ------------------------------------------------------------------ *
 * Object list + inspector
 * ------------------------------------------------------------------ */

function renderObjectList() {
  const roots = world.getWorldRoots();
  els.objectCount.textContent = String(roots.length);
  els.objectEmpty.hidden = roots.length > 0;
  els.stageHint.hidden = roots.length > 0;
  els.objectList.replaceChildren(
    ...roots.map((root) => {
      const row = document.createElement('li');
      row.className = 'object-row';
      row.dataset.id = getObjectId(root);
      row.dataset.selected = String(world.selected === root);

      const name = document.createElement('span');
      name.className = 'object-name';
      name.textContent = getObjectName(root) || 'Untitled object';
      name.title = 'Double-click to rename';

      const type = document.createElement('span');
      type.className = 'object-type';
      const children = root.children.length;
      type.textContent = children > 0 ? `${describeObjectType(root)} +${children}` : describeObjectType(root);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.textContent = '\u00d7';
      remove.title = 'Delete object';
      remove.setAttribute('aria-label', `Delete ${name.textContent}`);
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteObject(root);
      });

      row.addEventListener('click', () => world.select(root));
      name.addEventListener('dblclick', (event) => {
        event.stopPropagation();
        beginRename(row, root);
      });
      row.append(name, type, remove);
      return row;
    }),
  );
}

function beginRename(row, object) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'object-rename';
  input.value = getObjectName(object);
  input.maxLength = 120;
  input.setAttribute('aria-label', 'Object name');
  let done = false;
  const commit = () => {
    if (done) return;
    done = true;
    const value = input.value.trim().slice(0, 120);
    if (value) {
      object.userData.name = value;
      object.name = value;
    } else {
      delete object.userData.name;
      object.name = '';
    }
    renderObjectList();
    renderInspector();
    refreshStorageMeta();
  };
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') input.blur();
    if (event.key === 'Escape') {
      done = true;
      renderObjectList();
    }
  });
  input.addEventListener('blur', commit);
  const nameCell = row.querySelector('.object-name');
  if (nameCell) row.replaceChild(input, nameCell);
  input.focus();
  input.select();
}

function formatVector(vector) {
  return `[${[vector.x, vector.y, vector.z].map((value) => value.toFixed(2)).join(', ')}]`;
}

function renderInspector() {
  const object = world.selected;
  els.inspector.replaceChildren();
  if (!object) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Nothing selected.';
    els.inspector.append(empty);
    return;
  }
  const rows = [
    ['Name', getObjectName(object) || 'Untitled object'],
    ['Type', describeObjectType(object)],
    ['Id', getObjectId(object)],
    ['Position', formatVector(object.position)],
    ['Rotation', formatVector(object.rotation)],
    ['Scale', formatVector(object.scale)],
  ];
  rows.forEach(([label, value]) => {
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    els.inspector.append(term, detail);
  });
}

function renderModeButtons() {
  els.modeButtons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === world.transformMode));
  });
}

function deleteObject(object) {
  if (!object) return;
  const name = getObjectName(object) || 'the selected object';
  if (world.removeObject(object)) setStatus(`Removed "${name}".`, 'info');
  refreshStorageMeta();
}

function deleteSelected() {
  if (!world.selected) {
    setStatus('Nothing is selected - click an object first.', 'info');
    return;
  }
  deleteObject(world.selected);
}

/* ------------------------------------------------------------------ *
 * Palette, import, export
 * ------------------------------------------------------------------ */

function hexFromNumber(value) {
  return `#${value.toString(16).padStart(6, '0')}`;
}

function renderPalette() {
  const entries = Object.entries(PRIMITIVES).map(([kind, definition]) => ({
    label: definition.label,
    swatch: hexFromNumber(definition.color),
    title: `Add a ${definition.label.toLowerCase()}`,
    action: () => addPrimitive(kind),
  }));
  entries.push(
    { label: 'Group', swatch: '#818cf8', title: 'Add a group of three meshes', action: () => addGroup() },
    { label: 'Object3D', swatch: '#f59e0b', title: 'Add a plain Object3D hierarchy', action: () => addObject3D() },
  );
  els.palette.replaceChildren(
    ...entries.map((entry) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.title = entry.title;
      button.dataset.add = entry.label;
      button.style.setProperty('--swatch', entry.swatch);
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      const label = document.createElement('span');
      label.textContent = entry.label;
      button.append(swatch, label);
      button.addEventListener('click', entry.action);
      return button;
    }),
  );
}

function addPrimitive(kind) {
  const object = world.addPrimitive(kind);
  setStatus(`Added "${getObjectName(object)}". Save the world to keep it across reloads.`, 'info');
  return object;
}

function addGroup() {
  const object = world.addGroup();
  setStatus(`Added "${getObjectName(object)}" with three child meshes.`, 'info');
  return object;
}

function addObject3D() {
  const object = world.addObject3D();
  setStatus(`Added "${getObjectName(object)}", a plain Object3D hierarchy.`, 'info');
  return object;
}

async function handleImport(file) {
  if (!file) return null;
  try {
    const buffer = await file.arrayBuffer();
    const object = await world.importGltf(buffer, file.name);
    setStatus(
      `Imported "${getObjectName(object)}". Imported models use custom geometry or textures, so Save World will abort until they are removed.`,
      'warning',
    );
    return object;
  } catch (error) {
    setStatus(`Import failed - ${error.message || 'the file could not be read'}.`, 'error');
    return null;
  }
}

async function handleExport() {
  try {
    const result = await world.exportGltf();
    world.downloadGltf(result.json, 'scene.gltf');
    setStatus(`Exported ${plural(result.objectCount, 'object')} to scene.gltf.`, 'success');
    return result;
  } catch (error) {
    setStatus(`Export failed - ${error.message || 'the scene could not be exported'}.`, 'error');
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * Tabs, layout and keyboard
 * ------------------------------------------------------------------ */

function setTab(tab) {
  const isWorld = tab !== 'sketch';
  els.app.dataset.tab = isWorld ? 'world' : 'sketch';
  els.tabButtons.forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.tab === (isWorld ? 'world' : 'sketch')));
  });
  els.viewWorld.hidden = !isWorld;
  els.viewSketch.hidden = isWorld;
  if (isWorld) {
    world.setVisible(true);
    updateInsets();
  } else {
    world.setVisible(false);
    sketch.resize();
  }
}

function isCompactLayout() {
  return window.matchMedia('(max-width: 760px)').matches;
}

function updateInsets() {
  if (els.app.dataset.tab !== 'world') return;
  const stageRect = els.stage.getBoundingClientRect();
  const panelRect = els.panel.getBoundingClientRect();
  if (panelRect.width === 0 || panelRect.height === 0) {
    world.setInsets({});
    return;
  }
  if (isCompactLayout()) {
    world.setInsets({ bottom: Math.max(0, Math.round(stageRect.bottom - panelRect.top)) });
  } else {
    world.setInsets({ left: Math.max(0, Math.round(panelRect.right - stageRect.left)) });
  }
}

function renderSketchControls() {
  els.sketchColors.replaceChildren(
    ...SKETCH_COLORS.map((color) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.style.setProperty('--swatch', color);
      button.setAttribute('aria-label', `Brush colour ${color}`);
      button.setAttribute('aria-pressed', String(sketch.color === color));
      button.addEventListener('click', () => {
        sketch.setColor(color);
        renderSketchControls();
      });
      return button;
    }),
  );
  els.sketchSizes.replaceChildren(
    ...SKETCH_SIZES.map((size) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'size-btn';
      button.textContent = size.label;
      button.setAttribute('aria-label', `Brush size ${size.label}`);
      button.setAttribute('aria-pressed', String(sketch.size === size.value));
      button.addEventListener('click', () => {
        sketch.setSize(size.value);
        renderSketchControls();
      });
      return button;
    }),
  );
}

function handleKeyDown(event) {
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
  }
  if (els.app.dataset.tab !== 'world') return;

  if (event.metaKey || event.ctrlKey) {
    if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      handleSave();
    }
    return;
  }
  if (event.altKey) return;

  switch (event.key) {
    case 'q':
    case 'Q':
      world.cycleTransformMode();
      renderModeButtons();
      break;
    case '1':
      world.setTransformMode('translate');
      renderModeButtons();
      break;
    case '2':
      world.setTransformMode('rotate');
      renderModeButtons();
      break;
    case '3':
      world.setTransformMode('scale');
      renderModeButtons();
      break;
    case 'Delete':
    case 'Backspace':
      if (world.selected) {
        event.preventDefault();
        deleteSelected();
      }
      break;
    case 'Escape':
      world.select(null);
      break;
    case 'f':
    case 'F':
      if (world.selected) world.focusObject(world.selected);
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function bindEvents() {
  els.tabButtons.forEach((button) => {
    button.addEventListener('click', () => setTab(button.dataset.tab));
  });

  els.btnSave.addEventListener('click', handleSave);
  els.btnLoad.addEventListener('click', handleLoad);
  els.btnClear.addEventListener('click', handleClear);
  els.btnDelete.addEventListener('click', deleteSelected);
  els.btnExport.addEventListener('click', handleExport);

  els.modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      world.setTransformMode(button.dataset.mode);
      renderModeButtons();
    });
  });

  els.importInput.addEventListener('change', async () => {
    const file = els.importInput.files && els.importInput.files[0];
    await handleImport(file);
    els.importInput.value = '';
  });

  els.btnSketchImprove.addEventListener('click', () => {
    const count = sketch.improve();
    setSketchStatus(
      count > 0
        ? `Improved ${plural(count, 'stroke')} - lines smoothed locally.`
        : 'Draw something first, then Improve Drawing can smooth it.',
    );
  });
  els.btnSketchAuto.addEventListener('click', () => {
    sketch.autoDraw();
    setSketchStatus('Auto drew a sample shape. Sketch over it, or press Make 3D.');
  });
  els.btnSketchClear.addEventListener('click', () => {
    sketch.clear();
    setSketchStatus('Canvas cleared.');
  });
  els.btnSketchMake3d.addEventListener('click', () => {
    const spec = sketch.analyze();
    if (!spec) {
      setSketchStatus('Sketch a shape first - a closed loop becomes a sphere, a tall shape a cylinder.');
      return;
    }
    const object = world.addSketchObject(spec);
    setTab('world');
    setStatus(`Created "${getObjectName(object)}" (${spec.shape}) from your sketch.`, 'success');
  });

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('resize', () => {
    world.resize();
    sketch.resize();
    updateInsets();
  });
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => updateInsets());
    observer.observe(els.panel);
    observer.observe(els.stage);
  }
}

function boot() {
  renderPalette();
  renderSketchControls();
  renderModeButtons();
  renderObjectList();
  renderInspector();
  bindEvents();

  world.on('change', () => {
    renderObjectList();
    renderInspector();
    refreshStorageMeta();
  });
  world.on('selection', () => {
    renderObjectList();
    renderInspector();
  });
  world.on('transform', () => renderInspector());

  autoRestore();
  world.start();
  updateInsets();
  window.__vibeDrawBooted = true;
}

/**
 * Small automation surface for tests and console debugging. Serialization and
 * restoration never read from it - they only use the scene graph.
 */
window.vibeDraw = {
  THREE,
  world,
  sketch,
  persistence,
  storageKey: STORAGE_KEY,
  get scene() { return world.scene; },
  getWorldObjects: () => world.getWorldRoots(),
  addObject: (object, options) => world.addObject(object, options),
  saveWorld: handleSave,
  loadWorld: handleLoad,
  clearSavedWorld: handleClear,
  serializeWorld: () => persistence.serializeWorld(world.getWorldRoots()),
  validateSnapshot: persistence.validateSnapshot,
  readSnapshot: () => persistence.readSnapshotText(),
  exportGltf: () => world.exportGltf(),
  setStatus,
};

boot();
