import { COLORS, RIBBON_COUNT, RibbonScene } from './scene.js';

const canvas = document.getElementById('scene');
const panel = document.getElementById('panel');
const selectionCard = document.getElementById('selection-card');
const emptyState = document.getElementById('empty-state');
const selName = document.getElementById('sel-name');
const selChip = document.getElementById('sel-chip');
const statId = document.getElementById('stat-id');
const statLength = document.getElementById('stat-length');
const statColor = document.getElementById('stat-color');
const statDot = document.getElementById('stat-dot');
const idInput = document.getElementById('id-input');
const idField = document.getElementById('id-field');
const idError = document.getElementById('id-error');
const inspectToggle = document.getElementById('inspect-toggle');
const inspectBadge = document.getElementById('inspect-badge');
const resetButton = document.getElementById('reset-camera');
const clearColorsButton = document.getElementById('clear-colors');
const recolorTarget = document.getElementById('recolor-target');
const swatches = [...document.querySelectorAll('.swatch')];
const tooltip = document.getElementById('tooltip');
const tooltipName = document.getElementById('tooltip-name');
const tooltipColor = document.getElementById('tooltip-color');
const tooltipDot = document.getElementById('tooltip-dot');
const toast = document.getElementById('toast');
const colorValue = name => `#${COLORS[name].toString(16).padStart(6, '0')}`;

let selectedId = null;
let toastTimer = null;

function ribbonById(id) {
  return scene.ribbons[id - 1];
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2200);
}

function setSelected(id, { syncInput = true, focusInput = false } = {}) {
  const nextId = Number.isInteger(id) && id >= 1 && id <= RIBBON_COUNT ? id : null;
  selectedId = nextId;
  scene.select(nextId);
  clearIdError();

  if (nextId === null) {
    selectionCard.hidden = true;
    emptyState.hidden = false;
    statId.textContent = '—';
    statLength.textContent = '—';
    statColor.textContent = 'none';
    panel.classList.remove('has-selection');
    recolorTarget.textContent = 'select a ribbon';
    inspectToggle.disabled = true;
    clearColorsButton.disabled = !scene.hasCustomColors();
    swatches.forEach(button => {
      button.disabled = true;
      button.setAttribute('aria-pressed', 'false');
    });
    if (scene.inspectMode) scene.exitInspect();
    if (syncInput) idInput.value = '';
  } else {
    const ribbon = ribbonById(nextId);
    const colorName = ribbon.mesh.userData.colorName;
    selectionCard.hidden = false;
    emptyState.hidden = true;
    panel.classList.add('has-selection');
    selName.textContent = `Ribbon ${nextId.toString().padStart(2, '0')}`;
    selChip.style.background = colorValue(colorName);
    statId.textContent = String(nextId).padStart(2, '0');
    statLength.textContent = `${ribbon.mesh.userData.length.toFixed(2)} u`;
    statColor.textContent = colorName;
    statDot.style.background = colorValue(colorName);
    recolorTarget.textContent = `ribbon ${nextId.toString().padStart(2, '0')}`;
    inspectToggle.disabled = false;
    clearColorsButton.disabled = false;
    swatches.forEach(button => {
      button.disabled = false;
      button.setAttribute('aria-pressed', button.dataset.color === colorName ? 'true' : 'false');
    });
    if (syncInput) idInput.value = String(nextId);
    if (focusInput) {
      idInput.focus();
      idInput.select();
    }
  }

  inspectToggle.setAttribute('aria-pressed', String(scene.inspectMode));
  inspectBadge.hidden = !scene.inspectMode;
  document.body.classList.toggle('inspect-mode', scene.inspectMode);
}

function clearIdError() {
  idError.textContent = '';
  idField.classList.remove('invalid');
  idInput.removeAttribute('aria-invalid');
}

function showIdError(message) {
  idError.textContent = message;
  idField.classList.add('invalid');
  idInput.setAttribute('aria-invalid', 'true');
}

function handleSelectionFromScene(id) {
  setSelected(id);
}

function handleHover(id, x, y) {
  if (id === null || selectedId === id) {
    tooltip.hidden = true;
    return;
  }
  const ribbon = ribbonById(id);
  const colorName = ribbon.mesh.userData.colorName;
  tooltipName.textContent = `Ribbon ${String(id).padStart(2, '0')}`;
  tooltipColor.textContent = colorName;
  tooltipDot.style.background = colorValue(colorName);
  tooltip.hidden = false;
  if (typeof x === 'number' && typeof y === 'number') {
    const tooltipWidth = tooltip.offsetWidth || 128;
    const tooltipHeight = tooltip.offsetHeight || 30;
    const left = Math.min(window.innerWidth - tooltipWidth - 12, Math.max(12, x + 16));
    const top = Math.min(window.innerHeight - tooltipHeight - 12, Math.max(12, y - tooltipHeight - 14));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }
}

let scene;
try {
  scene = new RibbonScene(canvas, {
    onSelect: handleSelectionFromScene,
    onHover: handleHover,
  });
} catch (error) {
  const fallback = document.createElement('div');
  fallback.className = 'noscript';
  fallback.innerHTML = '<div><strong>WebGL is unavailable.</strong><br /><span style="color:#8d9aad;font-size:12px">This inspector needs a browser with WebGL enabled.</span></div>';
  document.body.append(fallback);
  throw error;
}

idInput.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const raw = idInput.value.trim();
  clearIdError();
  if (raw === '') {
    showIdError('Enter a ribbon ID.');
    return;
  }
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    showIdError('IDs are whole numbers only.');
    return;
  }
  if (value < 1 || value > RIBBON_COUNT) {
    showIdError(`Choose an ID from 1 to ${RIBBON_COUNT}.`);
    return;
  }
  setSelected(value, { syncInput: false });
  showToast(`Selected ribbon ${String(value).padStart(2, '0')}`);
});

idInput.addEventListener('input', () => {
  clearIdError();
});

swatches.forEach(button => {
  button.addEventListener('click', () => {
    if (selectedId === null) return;
    const colorName = button.dataset.color;
    scene.setColor(selectedId, colorName);
    setSelected(selectedId, { syncInput: true });
    showToast(`Ribbon ${String(selectedId).padStart(2, '0')} recolored ${colorName}`);
  });
});

clearColorsButton.addEventListener('click', () => {
  scene.resetColors();
  if (selectedId !== null) setSelected(selectedId, { syncInput: true });
  else clearColorsButton.disabled = true;
  showToast('Default palette restored');
});

inspectToggle.addEventListener('click', () => {
  if (selectedId === null) return;
  const wasInspecting = scene.inspectMode;
  scene.toggleInspect();
  inspectToggle.setAttribute('aria-pressed', String(!wasInspecting));
  inspectBadge.hidden = wasInspecting;
  document.body.classList.toggle('inspect-mode', !wasInspecting);
});

resetButton.addEventListener('click', () => {
  scene.resetCamera();
  inspectToggle.setAttribute('aria-pressed', 'false');
  inspectBadge.hidden = true;
  document.body.classList.remove('inspect-mode');
  showToast('Camera reset to default oblique view');
});

window.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 'i' || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const typing = target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
  if (typing) return;
  if (selectedId === null) return;
  event.preventDefault();
  const wasInspecting = scene.inspectMode;
  scene.toggleInspect();
  inspectToggle.setAttribute('aria-pressed', String(!wasInspecting));
  inspectBadge.hidden = wasInspecting;
  document.body.classList.toggle('inspect-mode', !wasInspecting);
});

window.addEventListener('resize', () => {
  tooltip.hidden = true;
});

canvas.addEventListener('pointerleave', () => {
  tooltip.hidden = true;
});

setSelected(null);
