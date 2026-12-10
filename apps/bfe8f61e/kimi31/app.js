import { GalleryScene } from "./scene.js";
import {
  LayoutValidationError,
  countDescendants,
  createDefaultLayout,
  getObjectLimits,
  getTopLevelObject,
  tryValidateStoredLayout,
  validateLayout,
} from "./layout.js";

const STORAGE_KEYS = {
  active: "stillspace.active-layout.v1",
  revisions: "stillspace.layout-revisions.v1",
};

const elements = {
  canvasContainer: document.querySelector("#canvas-container"),
  sceneLoading: document.querySelector("#scene-loading"),
  elementSelect: document.querySelector("#element-select"),
  positionX: document.querySelector("#position-x"),
  positionZ: document.querySelector("#position-z"),
  rotationY: document.querySelector("#rotation-y"),
  visibility: document.querySelector("#visibility-toggle"),
  selectedName: document.querySelector("#selected-name"),
  selectedSubtitle: document.querySelector("#selected-subtitle"),
  selectedSymbol: document.querySelector("#selected-symbol use"),
  selectIcon: document.querySelector("#select-icon-use"),
  inspectorIndex: document.querySelector("#inspector-index"),
  transformError: document.querySelector("#transform-error"),
  boundsRange: document.querySelector("#bounds-range"),
  hierarchyList: document.querySelector("#hierarchy-list"),
  hierarchyCount: document.querySelector("#hierarchy-count"),
  revisionList: document.querySelector("#revision-list"),
  revisionCount: document.querySelector("#revision-count"),
  draftLabel: document.querySelector("#draft-label"),
  workspaceStatus: document.querySelector("#workspace-status-text"),
  autosaveStatus: document.querySelector("#autosave-status"),
  saveDialog: document.querySelector("#save-dialog"),
  saveForm: document.querySelector("#save-form"),
  revisionName: document.querySelector("#revision-name"),
  confirmDialog: document.querySelector("#confirm-dialog"),
  confirmTitle: document.querySelector("#confirm-title"),
  confirmMessage: document.querySelector("#confirm-message"),
  confirmAction: document.querySelector("#confirm-action"),
  confirmIcon: document.querySelector("#confirm-icon-use"),
  messageDialog: document.querySelector("#message-dialog"),
  messageTitle: document.querySelector("#message-title"),
  messageBody: document.querySelector("#message-body"),
  messageDetail: document.querySelector("#message-detail"),
  messageEyebrow: document.querySelector("#message-eyebrow"),
  importFile: document.querySelector("#import-file"),
  viewport: document.querySelector("#viewport"),
  toastRegion: document.querySelector("#toast-region"),
};

let storageAvailable = true;
let galleryScene;
let confirmCallback = null;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    storageAvailable = false;
    return null;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
    storageAvailable = true;
    return true;
  } catch {
    storageAvailable = false;
    return false;
  }
}

function loadRevisions() {
  const raw = readStorage(STORAGE_KEYS.revisions);
  if (!raw) return [];
  try {
    const record = JSON.parse(raw);
    if (record?.version !== 1 || !Array.isArray(record.items)) return [];
    const seen = new Set();
    const revisions = [];
    record.items.forEach((item) => {
      if (!item || typeof item.id !== "string" || !item.id || seen.has(item.id)) return;
      if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 48) return;
      if (typeof item.savedAt !== "string" || !Number.isFinite(Date.parse(item.savedAt))) return;
      const layout = tryValidateStoredLayout(item.layout);
      if (!layout) return;
      seen.add(item.id);
      revisions.push({ id: item.id, name: item.name.trim(), savedAt: item.savedAt, layout });
    });
    return revisions;
  } catch {
    return [];
  }
}

function loadActiveRecord() {
  const raw = readStorage(STORAGE_KEYS.active);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    const layout = tryValidateStoredLayout(record?.layout);
    if (!layout) return null;
    return {
      layout,
      revisionId: typeof record.revisionId === "string" ? record.revisionId : null,
    };
  } catch {
    return null;
  }
}

const revisions = loadRevisions();
const activeRecord = loadActiveRecord();
const restoredRevisionExists = activeRecord?.revisionId === "baseline" || revisions.some((revision) => revision.id === activeRecord?.revisionId);
const state = {
  layout: activeRecord?.layout || createDefaultLayout(),
  selectedId: "display-group",
  currentRevisionId: restoredRevisionExists ? activeRecord.revisionId : null,
  camera: "overview",
  grid: true,
};

function createIcon(iconId) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#icon-${iconId}`);
  svg.appendChild(use);
  return svg;
}

function formatNumber(value) {
  return String(Math.round(value * 100) / 100);
}

function formatLimit(value) {
  return value.toFixed(1).replace("-", "−");
}

function selectedObject() {
  return getTopLevelObject(state.layout, state.selectedId);
}

function currentRevision() {
  return revisions.find((revision) => revision.id === state.currentRevisionId) || null;
}

function activeLayoutName() {
  if (state.currentRevisionId === "baseline") return "Original layout";
  return currentRevision()?.name || "Working draft";
}

function persistActive() {
  const didSave = writeStorage(STORAGE_KEYS.active, JSON.stringify({
    layout: state.layout,
    revisionId: state.currentRevisionId,
  }));
  elements.autosaveStatus.textContent = didSave ? "All changes saved locally" : "Session only · storage unavailable";
  return didSave;
}

function persistRevisions(nextRevisions) {
  const didSave = writeStorage(STORAGE_KEYS.revisions, JSON.stringify({ version: 1, items: nextRevisions }));
  if (!didSave) showToast("This browser could not store the revision.", true);
  return didSave;
}

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " error" : ""}`;
  toast.appendChild(createIcon(isError ? "info" : "check"));
  const text = document.createElement("span");
  text.textContent = message;
  toast.appendChild(text);
  elements.toastRegion.appendChild(toast);
  window.setTimeout(() => {
    toast.classList.add("leaving");
    window.setTimeout(() => toast.remove(), 220);
  }, isError ? 5200 : 3200);
}

function showMessage(title, body, detail = "") {
  elements.messageTitle.textContent = title;
  elements.messageBody.textContent = body;
  elements.messageDetail.textContent = detail;
  elements.messageEyebrow.textContent = "IMPORT NOT APPLIED";
  if (!elements.messageDialog.open) elements.messageDialog.showModal();
}

function clearTransformError() {
  elements.transformError.hidden = true;
  elements.transformError.textContent = "";
  [elements.positionX, elements.positionZ, elements.rotationY].forEach((input) => input.removeAttribute("aria-invalid"));
}

function showTransformError(input, message) {
  clearTransformError();
  input.setAttribute("aria-invalid", "true");
  elements.transformError.textContent = message;
  elements.transformError.hidden = false;
}

function iconForType(type) {
  if (type === "group") return "cube";
  if (type === "plinth") return "plinth";
  if (type === "artifact") return "artifact";
  if (type === "panel") return "panel";
  if (type === "bench") return "bench";
  return "cube";
}

function renderHierarchy() {
  const root = selectedObject();
  elements.hierarchyList.replaceChildren();
  const addRow = (node, depth) => {
    const row = document.createElement("div");
    row.className = `hierarchy-row depth-${depth}${depth === 0 ? " root-row" : ""}${node.visible ? "" : " child-hidden"}`;
    row.appendChild(createIcon(iconForType(node.type)));
    const name = document.createElement("span");
    name.textContent = node.name;
    const type = document.createElement("span");
    type.textContent = node.type.toUpperCase();
    row.append(name, type);
    elements.hierarchyList.appendChild(row);
    node.children.forEach((child) => addRow(child, depth + 1));
  };
  addRow(root, 0);
  elements.hierarchyCount.textContent = String(countDescendants(root)).padStart(2, "0");
}

function renderInspector() {
  const object = selectedObject();
  const index = state.layout.objects.findIndex((item) => item.id === object.id);
  elements.elementSelect.value = object.id;
  elements.selectedName.textContent = object.name;
  const descendants = countDescendants(object);
  elements.selectedSubtitle.textContent = object.type === "group"
    ? `Nested group · ${descendants} children`
    : "Freestanding element · 0 children";
  elements.selectedSymbol.setAttribute("href", `#icon-${iconForType(object.type)}`);
  elements.selectIcon.setAttribute("href", `#icon-${iconForType(object.type)}`);
  elements.inspectorIndex.textContent = `${String(index + 1).padStart(2, "0")} / ${String(state.layout.objects.length).padStart(2, "0")}`;
  elements.positionX.value = formatNumber(object.position.x);
  elements.positionZ.value = formatNumber(object.position.z);
  elements.rotationY.value = formatNumber(object.rotation);
  elements.visibility.checked = object.visible;
  clearTransformError();

  const limits = getObjectLimits(object);
  elements.boundsRange.textContent = `X ${formatLimit(limits.x.min)}…${formatLimit(limits.x.max)} m · Z ${formatLimit(limits.z.min)}…${formatLimit(limits.z.max)} m`;
  renderHierarchy();
}

function renderSceneTree() {
  document.querySelectorAll("[data-object-id]").forEach((button) => {
    const object = getTopLevelObject(state.layout, button.dataset.objectId);
    if (!object) return;
    const isSelected = object.id === state.selectedId;
    button.classList.toggle("selected", isSelected);
    button.classList.toggle("is-hidden", !object.visible);
    button.setAttribute("aria-pressed", String(isSelected));
  });
}

function formatRevisionDate(dateString) {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function createRevisionCard(revision, isBaseline = false) {
  const card = document.createElement("article");
  const id = isBaseline ? "baseline" : revision.id;
  const isActive = state.currentRevisionId === id;
  card.className = `revision-card${isBaseline ? " baseline-card" : ""}${isActive ? " active-revision" : ""}`;
  card.dataset.revisionId = id;

  const top = document.createElement("div");
  top.className = "revision-card-top";
  const icon = document.createElement("span");
  icon.className = "revision-icon";
  icon.appendChild(createIcon("folder"));
  const copy = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = isBaseline ? "Original layout" : revision.name;
  name.title = name.textContent;
  const detail = document.createElement("small");
  detail.textContent = isBaseline ? "Starting arrangement" : formatRevisionDate(revision.savedAt);
  copy.append(name, detail);
  top.append(icon, copy);

  if (isBaseline) {
    const badge = document.createElement("span");
    badge.className = "baseline-label";
    badge.textContent = "BASE";
    top.appendChild(badge);
  } else {
    const deleteButton = document.createElement("button");
    deleteButton.className = "revision-delete";
    deleteButton.type = "button";
    deleteButton.dataset.deleteRevision = id;
    deleteButton.setAttribute("aria-label", `Delete revision ${revision.name}`);
    deleteButton.title = "Delete revision";
    deleteButton.appendChild(createIcon("trash"));
    card.appendChild(deleteButton);
    if (isActive) {
      const activeDot = document.createElement("span");
      activeDot.className = "revision-active-dot";
      card.appendChild(activeDot);
    }
  }

  const load = document.createElement("button");
  load.className = "revision-load";
  load.type = "button";
  load.dataset.loadRevision = id;
  load.textContent = isBaseline ? "Load original" : "Load revision";
  card.append(top, load);
  return card;
}

function renderRevisions() {
  elements.revisionList.replaceChildren();
  elements.revisionList.appendChild(createRevisionCard(null, true));
  revisions.forEach((revision) => elements.revisionList.appendChild(createRevisionCard(revision)));
  elements.revisionCount.textContent = String(revisions.length + 1).padStart(2, "0");
}

function renderStatus() {
  const name = activeLayoutName();
  elements.draftLabel.textContent = name;
  elements.draftLabel.title = name;
  elements.workspaceStatus.textContent = name;
  if (!storageAvailable) elements.autosaveStatus.textContent = "Session only · storage unavailable";
}

function renderAll() {
  renderInspector();
  renderSceneTree();
  renderRevisions();
  renderStatus();
}

function applyLayout(nextLayout, options = {}) {
  const validated = validateLayout(nextLayout);
  if (galleryScene) galleryScene.applyLayout(validated);
  state.layout = validated;
  state.currentRevisionId = options.revisionId ?? null;
  if (options.selectedId) {
    state.selectedId = options.selectedId;
    galleryScene?.setSelected(options.selectedId);
  }
  persistActive();
  renderAll();
  return validated;
}

function selectObject(id) {
  if (!getTopLevelObject(state.layout, id)) return;
  state.selectedId = id;
  galleryScene?.setSelected(id);
  renderInspector();
  renderSceneTree();
}

function openSaveDialog() {
  elements.revisionName.value = `Layout ${String(revisions.length + 1).padStart(2, "0")}`;
  elements.saveDialog.showModal();
  requestAnimationFrame(() => {
    elements.revisionName.focus();
    elements.revisionName.select();
  });
}

function openConfirm({ title, message, actionLabel, icon = "reset", onConfirm }) {
  elements.confirmTitle.textContent = title;
  elements.confirmMessage.textContent = message;
  elements.confirmAction.textContent = actionLabel;
  elements.confirmIcon.setAttribute("href", `#icon-${icon}`);
  confirmCallback = onConfirm;
  elements.confirmDialog.showModal();
  requestAnimationFrame(() => elements.confirmAction.focus());
}

function loadRevision(id) {
  if (id === "baseline") {
    applyLayout(createDefaultLayout(), { revisionId: "baseline" });
    showToast("Original layout loaded.");
    return;
  }
  const revision = revisions.find((item) => item.id === id);
  if (!revision) {
    showToast("That revision is no longer available.", true);
    return;
  }
  applyLayout(revision.layout, { revisionId: id });
  showToast(`“${revision.name}” loaded.`);
}

function updateTransform(input, property) {
  const object = selectedObject();
  const value = input.valueAsNumber;
  if (!Number.isFinite(value) || input.value.trim() === "") {
    showTransformError(input, "Enter a finite numeric value. The active scene was not changed.");
    return;
  }

  const candidate = clone(state.layout);
  const candidateObject = getTopLevelObject(candidate, object.id);
  if (property === "rotation") candidateObject.rotation = value;
  else candidateObject.position[property] = value;

  try {
    const validated = validateLayout(candidate);
    applyLayout(validated);
  } catch (error) {
    if (!(error instanceof LayoutValidationError)) throw error;
    if (property === "rotation") {
      const message = value < -180 || value > 180
        ? "Rotation must be between −180° and 180°. The active scene was not changed."
        : "That rotation moves part of this element outside the room. The active scene was not changed.";
      showTransformError(input, message);
    } else if (error.message.includes("outside the room")) {
      const limits = getObjectLimits(candidateObject)[property];
      showTransformError(input, `${property.toUpperCase()} must be between ${formatLimit(limits.min)} and ${formatLimit(limits.max)} m at this rotation. ${formatNumber(value)} m was not applied.`);
    } else {
      showTransformError(input, `${error.message} The active scene was not changed.`);
    }
  }
}

function setCamera(mode, immediate = false) {
  state.camera = mode;
  galleryScene?.setCamera(mode, immediate);
  document.querySelectorAll("[data-camera]").forEach((button) => {
    const active = button.dataset.camera === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function exportLayout() {
  const exportData = {
    ...clone(state.layout),
    revisionName: state.currentRevisionId ? activeLayoutName() : null,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `stillspace-${activeLayoutName().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "layout"}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Layout exported as validated JSON.");
}

async function importLayoutFile(file) {
  if (!file) return;
  let imported;
  try {
    if (file.size > 2 * 1024 * 1024) {
      throw new LayoutValidationError("The selected file exceeds the 2 MB import limit.");
    }
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new LayoutValidationError(`Invalid JSON: ${error.message}`);
    }
    imported = validateLayout(parsed);
  } catch (error) {
    showMessage(
      "We couldn’t use that file",
      "The layout failed validation. Your active scene, camera, and saved revisions have not been changed.",
      error.message || "Unknown import error.",
    );
    showToast("Import rejected — active layout unchanged.", true);
    return;
  }

  applyLayout(imported);
  showToast("Layout imported and validated successfully.");
}

try {
  galleryScene = new GalleryScene(elements.canvasContainer, state.layout, { onSelect: selectObject });
  galleryScene.setSelected(state.selectedId);
  requestAnimationFrame(() => {
    elements.sceneLoading.classList.add("loaded");
    window.setTimeout(() => { elements.sceneLoading.hidden = true; }, 500);
  });
} catch (error) {
  elements.sceneLoading.querySelector("p").textContent = "WebGL is unavailable in this browser";
  elements.sceneLoading.querySelector("span").hidden = true;
  console.error("Gallery renderer could not start:", error);
}

renderAll();
persistActive();

document.querySelectorAll("[data-object-id]").forEach((button) => {
  button.addEventListener("click", () => selectObject(button.dataset.objectId));
});
elements.elementSelect.addEventListener("change", () => selectObject(elements.elementSelect.value));

[
  [elements.positionX, "x"],
  [elements.positionZ, "z"],
  [elements.rotationY, "rotation"],
].forEach(([input, property]) => {
  input.addEventListener("change", () => updateTransform(input, property));
  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    if (![elements.positionX, elements.positionZ, elements.rotationY].some((field) => field.getAttribute("aria-invalid") === "true")) {
      elements.transformError.hidden = true;
    }
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      renderInspector();
      input.blur();
    }
  });
});

document.querySelectorAll("[data-angle]").forEach((button) => {
  button.addEventListener("click", () => {
    elements.rotationY.value = button.dataset.angle;
    updateTransform(elements.rotationY, "rotation");
  });
});

elements.visibility.addEventListener("change", () => {
  const candidate = clone(state.layout);
  getTopLevelObject(candidate, state.selectedId).visible = elements.visibility.checked;
  applyLayout(candidate);
});

document.querySelector("#reset-element-button").addEventListener("click", () => {
  const candidate = clone(state.layout);
  const index = candidate.objects.findIndex((object) => object.id === state.selectedId);
  const original = getTopLevelObject(createDefaultLayout(), state.selectedId);
  candidate.objects[index] = original;
  applyLayout(candidate);
  showToast(`${original.name} restored to its original transform.`);
});

document.querySelector("#reset-layout-button").addEventListener("click", () => {
  openConfirm({
    title: "Reset this layout?",
    message: "This restores both movable elements to the original gallery arrangement. Your named revisions will remain saved.",
    actionLabel: "Reset layout",
    onConfirm: () => {
      applyLayout(createDefaultLayout(), { revisionId: "baseline", selectedId: "display-group" });
      setCamera("overview");
      showToast("Original gallery arrangement restored.");
    },
  });
});

[document.querySelector("#save-button"), document.querySelector("#save-current-button")].forEach((button) => {
  button.addEventListener("click", openSaveDialog);
});

elements.saveForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = elements.revisionName.value.trim();
  if (!name) {
    elements.revisionName.setCustomValidity("Enter a revision name.");
    elements.revisionName.reportValidity();
    return;
  }
  elements.revisionName.setCustomValidity("");
  const revision = {
    id: window.crypto?.randomUUID?.() || `revision-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name,
    savedAt: new Date().toISOString(),
    layout: clone(state.layout),
  };
  const nextRevisions = [revision, ...revisions];
  if (!persistRevisions(nextRevisions)) return;
  revisions.splice(0, revisions.length, ...nextRevisions);
  state.currentRevisionId = revision.id;
  persistActive();
  elements.saveDialog.close();
  renderRevisions();
  renderStatus();
  showToast(`“${name}” saved in this browser.`);
});

elements.revisionName.addEventListener("input", () => elements.revisionName.setCustomValidity(""));

elements.revisionList.addEventListener("click", (event) => {
  const loadButton = event.target.closest("[data-load-revision]");
  if (loadButton) {
    loadRevision(loadButton.dataset.loadRevision);
    return;
  }
  const deleteButton = event.target.closest("[data-delete-revision]");
  if (!deleteButton) return;
  const id = deleteButton.dataset.deleteRevision;
  const revision = revisions.find((item) => item.id === id);
  if (!revision) return;
  openConfirm({
    title: "Delete this revision?",
    message: `“${revision.name}” will be removed from this browser. The active scene will not be changed.`,
    actionLabel: "Delete revision",
    icon: "trash",
    onConfirm: () => {
      const nextRevisions = revisions.filter((item) => item.id !== id);
      if (!persistRevisions(nextRevisions)) return;
      revisions.splice(0, revisions.length, ...nextRevisions);
      if (state.currentRevisionId === id) {
        state.currentRevisionId = null;
        persistActive();
      }
      renderRevisions();
      renderStatus();
      showToast("Revision deleted. Active layout unchanged.");
    },
  });
});

elements.confirmAction.addEventListener("click", () => {
  const callback = confirmCallback;
  confirmCallback = null;
  elements.confirmDialog.close();
  callback?.();
});

document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });
});

document.querySelector("#export-button").addEventListener("click", exportLayout);
document.querySelector("#import-button").addEventListener("click", () => elements.importFile.click());
elements.importFile.addEventListener("change", async () => {
  const file = elements.importFile.files?.[0];
  await importLayoutFile(file);
  elements.importFile.value = "";
});

document.querySelectorAll("[data-camera]").forEach((button) => {
  button.addEventListener("click", () => setCamera(button.dataset.camera));
});
document.querySelector("#reset-camera-button").addEventListener("click", () => setCamera(state.camera));

document.querySelector("#grid-button").addEventListener("click", (event) => {
  state.grid = !state.grid;
  galleryScene?.setGrid(state.grid);
  event.currentTarget.classList.toggle("active", state.grid);
  event.currentTarget.setAttribute("aria-pressed", String(state.grid));
});

document.querySelector("#fullscreen-button").addEventListener("click", (event) => {
  const expanded = elements.viewport.classList.toggle("is-expanded");
  event.currentTarget.setAttribute("aria-label", expanded ? "Exit expanded viewport" : "Expand viewport");
  event.currentTarget.title = expanded ? "Exit expanded viewport" : "Expand viewport";
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && elements.viewport.classList.contains("is-expanded")) {
    elements.viewport.classList.remove("is-expanded");
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || document.querySelector("dialog[open]")) return;
  if (event.key === "1") setCamera("overview");
  if (event.key === "2") setCamera("person");
  if (event.key.toLowerCase() === "g") document.querySelector("#grid-button").click();
});

window.addEventListener("beforeunload", persistActive);

window.exhibitStudio = Object.freeze({
  getLayout: () => clone(state.layout),
  getRevisions: () => clone(revisions),
  getSelectedId: () => state.selectedId,
  validateLayout: (layout) => validateLayout(layout),
  importLayout: (layout) => {
    const validated = validateLayout(layout);
    applyLayout(validated);
    return clone(validated);
  },
  selectObject,
  setCamera,
});
