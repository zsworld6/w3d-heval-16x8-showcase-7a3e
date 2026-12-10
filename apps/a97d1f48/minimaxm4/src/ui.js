import { PALETTE } from './palette.js';

const $ = (id) => document.getElementById(id);

// Thin wrapper around the static markup in index.html. It owns no
// application state: main.js pushes the current state into these setters.
export function createUI(count) {
  const el = {
    viewport: $('viewport'),
    canvas: $('scene'),
    titleBlock: $('title-block'),
    subtitle: $('subtitle'),
    panel: $('panel'),
    hoverChip: $('hover-chip'),
    hoverChipId: $('hover-chip-id'),
    hoverReadout: $('hover-readout'),
    hoverReadoutId: $('hover-readout-id'),
    selectedId: $('selected-id'),
    selectedLength: $('selected-length'),
    selectedColor: $('selected-color'),
    selectedSwatch: $('selected-swatch'),
    selectionMeta: $('selection-meta'),
    selectionMetaText: $('selection-meta-text'),
    defaultSwatch: $('default-swatch'),
    idForm: $('id-form'),
    idInput: $('ribbon-id'),
    idHint: $('id-hint'),
    idError: $('id-error'),
    palette: $('palette'),
    clearColors: $('clear-colors'),
    ribbonList: $('ribbon-list'),
    ribbonsCount: $('ribbons-count'),
    inspectToggle: $('inspect-toggle'),
    status: $('status'),
    resetCamera: $('reset-camera'),
    viewHint: $('view-hint'),
    inspectBadge: $('inspect-badge'),
    scaleBar: $('scale-bar'),
    scaleLine: $('scale-line'),
    scaleLabel: $('scale-label'),
    fallback: $('webgl-fallback'),
  };

  const swatchButtons = new Map();
  for (const color of PALETTE) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch-btn';
    button.dataset.color = color.name;
    button.setAttribute('aria-pressed', 'false');
    button.dataset.inactive = 'true';
    button.style.setProperty('--swatch', color.hex);
    button.style.setProperty('--swatch-soft', color.soft);
    const dot = document.createElement('i');
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = color.name;
    button.append(dot, label);
    el.palette.append(button);
    swatchButtons.set(color.name, button);
  }

  const chips = [];
  for (let id = 1; id <= count; id++) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ribbon-chip';
    chip.dataset.ribbonId = String(id);
    chip.setAttribute('aria-pressed', 'false');
    chip.setAttribute('aria-label', `Ribbon ${id}`);
    const dot = document.createElement('i');
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = String(id);
    chip.append(dot, label);
    el.ribbonList.append(chip);
    chips.push(chip);
  }
  el.ribbonsCount.textContent = String(count);

  let baseStatus = '';
  let flashTimer = 0;

  function setFieldInfo(count, seedHex) {
    el.subtitle.innerHTML =
      `<span class="wide-only">${count} procedural polyline ribbons · deterministic seed ${seedHex}</span>` +
      `<span class="narrow-only">${count} ribbons · seed ${seedHex}</span>`;
    el.idHint.textContent = `Whole numbers 1–${count} · press Enter to select.`;
    el.idInput.placeholder = `1–${count}`;
  }

  // `defaultColor` is the ribbon's color from the default palette. When the
  // ribbon has been recolored it is shown as a small swatch rather than by
  // name, so the palette names only ever appear on the palette buttons.
  function setSelection(ribbon, color, defaultColor) {
    if (!ribbon) {
      el.selectedId.textContent = '—';
      el.selectedLength.textContent = '—';
      el.selectedColor.textContent = '—';
      el.selectedSwatch.style.visibility = 'hidden';
      el.selectionMetaText.textContent = 'No ribbon selected. Click a ribbon or enter an ID.';
      el.defaultSwatch.hidden = true;
      return;
    }
    el.selectedId.textContent = `#${ribbon.id}`;
    el.selectedLength.textContent = `${ribbon.length.toFixed(2)} u`;
    el.selectedColor.textContent = color.name;
    el.selectedSwatch.style.background = color.hex;
    el.selectedSwatch.style.visibility = 'visible';
    const custom = color.name !== defaultColor.name;
    const segments = ribbon.points.length - 1;
    el.selectionMetaText.textContent =
      `${ribbon.points.length} points · ${segments} segments · ` +
      (custom ? 'recolored, default' : 'default palette');
    el.defaultSwatch.hidden = !custom;
    el.defaultSwatch.style.background = defaultColor.hex;
    el.defaultSwatch.title = `Default color: ${defaultColor.name}`;
  }

  // `showChip` is false when the hover comes from the ribbon list in the
  // panel rather than from the pointer over the 3D view.
  function setHover(id, showChip = true) {
    const active = id != null;
    el.hoverChip.hidden = !active || !showChip;
    el.hoverReadout.classList.toggle('active', active);
    el.hoverReadoutId.textContent = active ? `#${id}` : '—';
    if (active) el.hoverChipId.textContent = `#${id}`;
  }

  // `bounds` is the part of the viewport that is not covered by the panel.
  // The chip sits below-right of the pointer and flips to the other side
  // when that would push it out of the bounds.
  function moveHoverChip(clientX, clientY, bounds) {
    const rect = el.viewport.getBoundingClientRect();
    const width = el.hoverChip.offsetWidth;
    const height = el.hoverChip.offsetHeight;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let x = px + 16;
    let y = py + 18;
    if (x + width > bounds.right - 4) x = px - 16 - width;
    if (y + height > bounds.bottom - 4) y = py - 18 - height;
    x = Math.min(Math.max(bounds.left + 4, x), Math.max(bounds.left + 4, bounds.right - width - 4));
    y = Math.min(Math.max(bounds.top + 4, y), Math.max(bounds.top + 4, bounds.bottom - height - 4));
    el.hoverChip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function setRibbonList(ribbons, selectedId) {
    ribbons.forEach((ribbon, index) => {
      const chip = chips[index];
      chip.setAttribute('aria-pressed', String(ribbon.id === selectedId));
      chip.style.setProperty('--swatch', PALETTE[ribbon.colorIdx].hex);
    });
  }

  function setPalette(activeName, enabled) {
    for (const [name, button] of swatchButtons) {
      button.setAttribute('aria-pressed', String(name === activeName));
      button.dataset.inactive = String(!enabled);
    }
  }

  function setIdValue(value) {
    if (el.idInput.value !== value) el.idInput.value = value;
  }

  function setIdError(message) {
    const hasError = Boolean(message);
    el.idError.textContent = hasError ? message : '';
    el.idInput.setAttribute('aria-invalid', String(hasError));
  }

  function setInspect(on, enabled, ribbonId, orbitHint, lockedHint) {
    el.inspectToggle.setAttribute('aria-checked', String(on));
    // Kept clickable on purpose: a click without a selection explains why
    // nothing happened instead of silently doing nothing.
    el.inspectToggle.dataset.inactive = String(!enabled);
    el.inspectBadge.hidden = !on;
    el.scaleBar.hidden = !on;
    el.viewHint.textContent = on ? lockedHint : orbitHint;
    if (on) {
      setStatus(`Ribbon #${ribbonId} isolated · orbit locked · I to exit`);
    } else if (enabled) {
      setStatus('Isolates the selection in a side orthographic view.');
    } else {
      setStatus('Select a ribbon first to inspect it.');
    }
  }

  function setStatus(text) {
    baseStatus = text;
    el.status.title = text;
    if (!flashTimer) el.status.textContent = text;
  }

  function flashStatus(message) {
    el.status.textContent = message;
    el.status.title = message;
    el.status.classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashTimer = 0;
      el.status.textContent = baseStatus;
      el.status.title = baseStatus;
      el.status.classList.remove('flash');
    }, 3600);
  }

  function setBadgeTop(px) {
    el.inspectBadge.style.top = `${Math.round(px)}px`;
  }

  function setScaleBar(px, label) {
    el.scaleLine.style.width = `${Math.round(px)}px`;
    el.scaleLabel.textContent = label;
  }

  function showFallback() {
    el.fallback.hidden = false;
  }

  return {
    el,
    setFieldInfo,
    setSelection,
    setHover,
    moveHoverChip,
    setRibbonList,
    setPalette,
    setIdValue,
    setIdError,
    setInspect,
    flashStatus,
    setBadgeTop,
    setScaleBar,
    showFallback,
  };
}
