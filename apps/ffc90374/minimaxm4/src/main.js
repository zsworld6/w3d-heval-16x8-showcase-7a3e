import { TETRAHEDRA, computeModel, formatNumber, incidentTetrahedra } from './geometry.js';
import { applyPointEdit, createState, formatExport, resetState, snapshotExport } from './state.js';
import { createWorkbenchScene } from './scene.js';

const MODE_TEXT = {
  periodic: {
    badge: 'PERIODIC',
    note: 'minimum image',
    description: "Minimum-image wrapping from each tetrahedron's first vertex; links cross cell faces.",
  },
  direct: {
    badge: 'NON-PERIODIC',
    note: 'direct Euclidean',
    description: 'Direct Euclidean barycenters and links inside the cell.',
  },
};

const byId = (id) => document.getElementById(id);

const elements = {
  viewport: byId('viewport'),
  canvas: byId('scene'),
  labelLayer: byId('labels'),
  fallback: byId('fallback'),
  modeBadge: byId('mode-badge'),
  modeBadgeNote: byId('mode-badge-note'),
  periodic: byId('periodic-toggle'),
  modeHint: byId('mode-hint'),
  modeDescription: byId('mode-desc'),
  visPoints: byId('vis-points'),
  visTetrahedra: byId('vis-tetrahedra'),
  visLinks: byId('vis-links'),
  pointForm: byId('point-form'),
  pointSelect: byId('point-select'),
  pointInfo: byId('point-info'),
  coordX: byId('coord-x'),
  coordY: byId('coord-y'),
  coordZ: byId('coord-z'),
  coordError: byId('coord-error'),
  editStatus: byId('edit-status'),
  exportButton: byId('export-btn'),
  resetButton: byId('reset-btn'),
  dataStatus: byId('data-status'),
  exportPreview: byId('export-preview'),
  countPoints: byId('count-points'),
  countTetrahedra: byId('count-tetrahedra'),
  countBarycenters: byId('count-barycenters'),
  countLinks: byId('count-links'),
  countCrossing: byId('count-crossing'),
};

const coordinateFields = { x: elements.coordX, y: elements.coordY, z: elements.coordZ };

const state = createState();
let model = computeModel(state.points, TETRAHEDRA, state.periodic);
let view = null;

try {
  view = createWorkbenchScene({
    canvas: elements.canvas,
    container: elements.viewport,
    labelLayer: elements.labelLayer,
    tetrahedra: TETRAHEDRA,
    pointCount: state.points.length,
    onSelect: selectPoint,
  });
} catch (error) {
  console.info('The 3D view could not be created.', error);
  elements.fallback.hidden = false;
}

function renderModel() {
  model = computeModel(state.points, TETRAHEDRA, state.periodic);
  if (view) view.update(model, state);
  elements.countPoints.textContent = String(state.points.length);
  elements.countTetrahedra.textContent = String(TETRAHEDRA.length);
  elements.countBarycenters.textContent = String(model.barycenters.length);
  elements.countLinks.textContent = String(model.links.length);
  elements.countCrossing.textContent = String(model.links.filter((link) => link.crossesBoundary).length);
}

function syncMode() {
  const text = state.periodic ? MODE_TEXT.periodic : MODE_TEXT.direct;
  elements.periodic.checked = state.periodic;
  elements.modeBadge.textContent = text.badge;
  elements.modeBadge.dataset.mode = state.periodic ? 'periodic' : 'direct';
  elements.modeBadgeNote.textContent = text.note;
  elements.modeHint.textContent = text.note;
  elements.modeDescription.textContent = text.description;
}

function syncVisibility() {
  elements.visPoints.checked = state.visibility.points;
  elements.visTetrahedra.checked = state.visibility.tetrahedra;
  elements.visLinks.checked = state.visibility.links;
}

function clearCoordinateErrors() {
  Object.values(coordinateFields).forEach((field) => {
    field.removeAttribute('aria-invalid');
    field.classList.remove('is-invalid');
  });
  elements.coordError.textContent = '';
  elements.coordError.hidden = true;
}

function showCoordinateErrors(result) {
  Object.entries(coordinateFields).forEach(([axis, field]) => {
    const invalid = Boolean(result.errors[axis]);
    if (invalid) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    field.classList.toggle('is-invalid', invalid);
  });
  elements.coordError.textContent = result.message;
  elements.coordError.hidden = false;
  elements.editStatus.textContent = '';
}

function syncPointEditor() {
  const index = state.selected;
  const point = state.points[index];
  elements.pointSelect.value = String(index);
  elements.coordX.value = String(point[0]);
  elements.coordY.value = String(point[1]);
  elements.coordZ.value = String(point[2]);
  const incident = incidentTetrahedra(TETRAHEDRA, index);
  const anchors = incident.filter((tetra) => TETRAHEDRA[tetra][0] === index).length;
  const names = incident.map((tetra) => `T${tetra}`).join(', ');
  const anchorNote = anchors === incident.length ? ' · first vertex of each' : '';
  elements.pointInfo.textContent = `Used by ${names}${anchorNote}`;
  clearCoordinateErrors();
}

function selectPoint(index) {
  state.selected = index;
  syncPointEditor();
  if (view) view.setSelected(index);
}

function applyCoordinates() {
  const raw = [elements.coordX.value, elements.coordY.value, elements.coordZ.value];
  const result = applyPointEdit(state, state.selected, raw);
  if (!result.ok) {
    showCoordinateErrors(result);
    return;
  }
  clearCoordinateErrors();
  renderModel();
  const point = state.points[state.selected];
  const formatted = point.map((value) => formatNumber(value)).join(', ');
  elements.editStatus.textContent = `P${state.selected} moved to (${formatted}).`;
}

function exportJson() {
  const data = snapshotExport(state);
  const json = formatExport(data);
  elements.exportPreview.textContent = json;
  elements.exportPreview.hidden = false;
  elements.exportPreview.scrollIntoView({ block: 'nearest' });
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'centroid-cell.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  elements.dataStatus.textContent = `Saved centroid-cell.json (${(json.length / 1024).toFixed(1)} kB).`;
}

function resetAll() {
  resetState(state);
  syncMode();
  syncVisibility();
  syncPointEditor();
  renderModel();
  elements.exportPreview.textContent = '';
  elements.exportPreview.hidden = true;
  elements.editStatus.textContent = '';
  elements.dataStatus.textContent = 'Defaults restored. The camera was left where it was.';
}

elements.periodic.addEventListener('change', () => {
  state.periodic = elements.periodic.checked;
  syncMode();
  renderModel();
});

[
  [elements.visPoints, 'points'],
  [elements.visTetrahedra, 'tetrahedra'],
  [elements.visLinks, 'links'],
].forEach(([checkbox, key]) => {
  checkbox.addEventListener('change', () => {
    state.visibility[key] = checkbox.checked;
    renderModel();
  });
});

elements.pointSelect.addEventListener('change', () => {
  selectPoint(Number(elements.pointSelect.value));
});

elements.pointForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyCoordinates();
});

elements.exportButton.addEventListener('click', exportJson);
elements.resetButton.addEventListener('click', resetAll);

syncMode();
syncVisibility();
syncPointEditor();
renderModel();

window.__WORKBENCH__ = {
  state,
  get model() {
    return model;
  },
  exportData: () => snapshotExport(state),
  view,
};

document.documentElement.dataset.ready = 'true';
