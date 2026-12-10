import { ArenaScene } from "./scene.js";
import {
  DEFAULT_SNAPSHOT,
  MAX_QUEUE_LENGTH,
  STEP_RULES,
  STORAGE_KEY,
  SnapshotError,
  cloneDefaultSnapshot,
  createDefaultStep,
  formatCoordinate,
  formatHeading,
  getStepTarget,
  isPoseInBounds,
  normalizeHeading,
  parseSnapshot,
  validateSnapshot,
} from "./program.js";

const byId = (id) => document.getElementById(id);
const elements = {
  viewport: byId("viewport"),
  canvas: byId("arena-canvas"),
  instructionList: byId("instruction-list"),
  emptyQueue: byId("empty-queue"),
  queueScroll: byId("queue-scroll"),
  queueCount: byId("queue-count"),
  queueTotal: byId("queue-total"),
  playButton: byId("play-button"),
  playIcon: byId("play-icon-use"),
  playLabel: byId("play-label"),
  playSubtitle: byId("play-subtitle"),
  transportOverline: byId("transport-overline"),
  resetButton: byId("reset-button"),
  progressTrack: byId("progress-track"),
  progressLabel: byId("progress-label"),
  runStatus: byId("run-status"),
  runStatusText: byId("run-status-text"),
  poseX: byId("pose-x"),
  poseZ: byId("pose-z"),
  poseHeading: byId("pose-heading"),
  errorBanner: byId("error-banner"),
  errorMessage: byId("error-message"),
  dismissError: byId("dismiss-error"),
  loadSampleButton: byId("load-sample-button"),
  loadJsonButton: byId("load-json-button"),
  fileInput: byId("json-file-input"),
  saveButton: byId("save-button"),
  gridButton: byId("grid-button"),
  cameraButton: byId("camera-button"),
  helpButton: byId("help-button"),
  guideDialog: byId("guide-dialog"),
  toast: byId("toast"),
  toastMessage: byId("toast-message"),
  toastIcon: byId("toast-icon-use"),
};

let snapshot = cloneDefaultSnapshot();
let pose = { ...snapshot.robot };
let displayPose = { ...pose };
let displayLift = 0;
let runState = "ready";
let nextIndex = 0;
let completedSteps = 0;
let activeAnimation = null;
let errorIndex = -1;
let selectedIndex = 0;
let loadingSource = null;
let toastTimer = null;
let gridVisible = true;
let restoredMessage = null;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const arena = new ArenaScene(elements.canvas, elements.viewport);

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    snapshot = parseSnapshot(saved);
    pose = { ...snapshot.robot };
    restoredMessage = "Restored your saved program.";
  }
} catch {
  restoredMessage = "A saved snapshot was invalid or unavailable; the starter program is unchanged.";
}

function instructionLabel(index) {
  return `Step ${index + 1} (queue index ${index})`;
}

function isProgramLocked() {
  return runState === "running" || runState === "paused";
}

function stepIcon(type) {
  return type === "move" ? "icon-move" : type === "turn" ? "icon-turn" : "icon-jump";
}

function showToast(message, type = "success", duration = 3200) {
  window.clearTimeout(toastTimer);
  elements.toastMessage.textContent = message;
  elements.toast.classList.toggle("is-error", type === "error");
  elements.toastIcon.setAttribute("href", type === "error" ? "#icon-info" : "#icon-check");
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => { elements.toast.hidden = true; }, duration);
}

function renderQueue() {
  elements.instructionList.innerHTML = snapshot.queue.map((step, index) => {
    const rule = STEP_RULES[step.type];
    const property = rule.property;
    const classes = [
      "instruction-card",
      index === selectedIndex ? "is-selected" : "",
      index === activeAnimation?.index ? "is-active" : "",
      index < completedSteps ? "is-complete" : "",
      index === errorIndex ? "is-error" : "",
    ].filter(Boolean).join(" ");
    return `
      <li class="${classes}" data-index="${index}">
        <span class="step-index">${String(index + 1).padStart(2, "0")}</span>
        <div class="step-content">
          <div class="step-header">
            <span class="step-type-icon"><svg><use href="#${stepIcon(step.type)}"></use></svg></span>
            <div class="type-select-wrap">
              <select data-field="type" data-index="${index}" aria-label="Step ${index + 1} instruction type">
                ${Object.keys(STEP_RULES).map((type) => `<option value="${type}" ${type === step.type ? "selected" : ""}>${type[0].toUpperCase() + type.slice(1)}</option>`).join("")}
              </select>
              <svg><use href="#icon-chevron"></use></svg>
            </div>
            <span class="step-tag">${rule.tag}</span>
          </div>
          <label class="step-value">
            <span>${rule.label}</span>
            <span class="step-input-wrap">
              <input type="number" inputmode="decimal" data-field="${property}" data-index="${index}" value="${step[property]}" min="${rule.min}" max="${rule.max}" step="${step.type === "turn" ? 90 : 1}" aria-label="Step ${index + 1} ${rule.label.toLowerCase()}" />
              <span class="step-unit">${rule.unit}</span>
            </span>
          </label>
        </div>
        <button class="remove-step" type="button" data-remove="${index}" aria-label="Remove step ${index + 1}" title="Remove step ${index + 1}"><svg><use href="#icon-trash"></use></svg></button>
      </li>`;
  }).join("");
  elements.emptyQueue.hidden = snapshot.queue.length !== 0;
  updateControlAvailability();
}

function renderProgress() {
  elements.progressTrack.innerHTML = snapshot.queue.map((_, index) => {
    const classes = [
      "progress-step",
      index < completedSteps ? "is-complete" : "",
      index === activeAnimation?.index ? "is-active" : "",
      index === errorIndex ? "is-error" : "",
    ].filter(Boolean).join(" ");
    return `<span class="${classes}" data-label="${String(index + 1).padStart(2, "0")}" title="Step ${index + 1}"></span>`;
  }).join("");
  elements.progressLabel.textContent = `${completedSteps} / ${snapshot.queue.length} complete`;
}

function updateControlAvailability() {
  const locked = isProgramLocked();
  elements.instructionList.querySelectorAll("input, select, button").forEach((control) => { control.disabled = locked; });
  document.querySelectorAll("[data-append]").forEach((button) => {
    button.disabled = locked || loadingSource !== null || snapshot.queue.length >= MAX_QUEUE_LENGTH;
  });
  elements.loadSampleButton.disabled = locked || loadingSource !== null;
  elements.loadJsonButton.disabled = locked || loadingSource !== null;
  elements.fileInput.disabled = locked || loadingSource !== null;
  elements.playButton.disabled = snapshot.queue.length === 0 && !activeAnimation;
}

function updateTransport() {
  const count = snapshot.queue.length;
  const statusClasses = ["run-status"];
  let icon = "icon-play";
  let label = "Play";
  let subtitle = `Run all ${count} instruction${count === 1 ? "" : "s"}`;
  let statusText = "Ready to run";
  let overline = "PROGRAM 01";
  if (runState === "running") {
    icon = "icon-pause";
    label = "Pause";
    subtitle = `Running step ${nextIndex + 1} of ${count}`;
    statusText = `Running step ${nextIndex + 1}`;
    overline = "PROGRAM RUNNING";
  } else if (runState === "paused") {
    label = "Resume";
    subtitle = `Paused at step ${nextIndex + 1} of ${count}`;
    statusText = `Paused at step ${nextIndex + 1}`;
    overline = "PROGRAM PAUSED";
  } else if (runState === "complete") {
    label = "Play again";
    subtitle = `${completedSteps} step${completedSteps === 1 ? "" : "s"} completed successfully`;
    statusText = "Program complete";
    overline = "PROGRAM COMPLETE";
  } else if (runState === "error") {
    subtitle = "Restart from the initial pose";
    statusText = `Stopped at step ${errorIndex + 1}`;
    overline = "BOUNDARY STOP";
  }
  statusClasses.push(`is-${runState}`);
  elements.runStatus.className = statusClasses.join(" ");
  elements.runStatusText.textContent = statusText;
  elements.playIcon.setAttribute("href", `#${icon}`);
  elements.playLabel.textContent = label;
  elements.playSubtitle.textContent = subtitle;
  elements.transportOverline.textContent = overline;
  elements.playButton.setAttribute("aria-label", `${label} instruction queue`);
  elements.errorBanner.hidden = runState !== "error";
  updateControlAvailability();
}

function updatePose(displayPose = pose) {
  elements.poseX.textContent = formatCoordinate(displayPose.x);
  elements.poseZ.textContent = formatCoordinate(displayPose.z);
  elements.poseHeading.textContent = formatHeading(displayPose.heading);
}

function refreshDerived() {
  const count = snapshot.queue.length;
  elements.queueCount.textContent = String(count).padStart(2, "0");
  elements.queueTotal.textContent = `${count} step${count === 1 ? "" : "s"}`;
  renderProgress();
  updateTransport();
  updatePose(activeAnimation ? displayPose : pose);
  arena.setRobotPose(activeAnimation ? displayPose : pose, activeAnimation ? displayLift : 0);
  arena.updateRoute(snapshot.queue, snapshot.robot, {
    completed: completedSteps,
    active: activeAnimation?.index ?? -1,
    error: errorIndex,
  });
}

function refreshAll() {
  if (selectedIndex >= snapshot.queue.length) selectedIndex = Math.max(0, snapshot.queue.length - 1);
  renderQueue();
  refreshDerived();
}

function resetRuntime() {
  pose = { ...snapshot.robot };
  displayPose = { ...pose };
  displayLift = 0;
  runState = "ready";
  nextIndex = 0;
  completedSteps = 0;
  activeAnimation = null;
  errorIndex = -1;
  elements.errorMessage.textContent = "";
}

function prepareForEdit() {
  const needsRender = runState !== "ready" || completedSteps !== 0 || activeAnimation !== null;
  resetRuntime();
  if (needsRender) renderQueue();
}

function selectCard(index) {
  selectedIndex = index;
  elements.instructionList.querySelectorAll(".instruction-card").forEach((card) => {
    card.classList.toggle("is-selected", Number(card.dataset.index) === index);
  });
}

function applyStepValue(index, input, notifyOnError = false) {
  const step = snapshot.queue[index];
  if (!step) return false;
  const property = input.dataset.field;
  const candidate = { ...step, [property]: input.valueAsNumber };
  try {
    const candidateQueue = snapshot.queue.map((item, itemIndex) => itemIndex === index ? candidate : item);
    validateSnapshot({ version: 1, queue: candidateQueue, robot: snapshot.robot });
    input.removeAttribute("aria-invalid");
    prepareForEdit();
    snapshot.queue[index] = candidate;
    refreshDerived();
    return true;
  } catch (error) {
    input.setAttribute("aria-invalid", "true");
    if (notifyOnError) {
      showToast(error.message, "error", 4400);
      renderQueue();
    }
    return false;
  }
}

function appendStep(type) {
  if (snapshot.queue.length >= MAX_QUEUE_LENGTH || isProgramLocked()) return;
  prepareForEdit();
  snapshot.queue.push(createDefaultStep(type));
  selectedIndex = snapshot.queue.length - 1;
  refreshAll();
  requestAnimationFrame(() => {
    elements.queueScroll.scrollTo({ top: elements.queueScroll.scrollHeight, behavior: reducedMotion ? "auto" : "smooth" });
  });
}

function removeStep(index) {
  if (isProgramLocked() || !snapshot.queue[index]) return;
  prepareForEdit();
  snapshot.queue.splice(index, 1);
  selectedIndex = Math.min(index, snapshot.queue.length - 1);
  refreshAll();
}

function resetArena(notify = true) {
  resetRuntime();
  refreshAll();
  if (notify) showToast("Arena reset. Robot returned to its starting pose.");
}

function togglePlayback() {
  if (runState === "running") {
    runState = "paused";
    refreshAll();
    return;
  }
  if (runState === "paused") {
    runState = "running";
    refreshAll();
    return;
  }
  if (snapshot.queue.length === 0) return;
  if (runState === "complete" || runState === "error" || nextIndex >= snapshot.queue.length) resetRuntime();
  runState = "running";
  errorIndex = -1;
  refreshAll();
}

function animationDuration(step) {
  let duration;
  if (step.type === "turn") duration = 480 + Math.abs(step.degrees) / 360 * 650;
  else if (step.type === "jump") duration = 780 + step.distance * 150;
  else duration = 430 + step.distance * 210;
  return reducedMotion ? Math.max(180, duration * 0.25) : duration;
}

function beginNextStep() {
  if (nextIndex >= snapshot.queue.length) {
    runState = "complete";
    activeAnimation = null;
    refreshAll();
    showToast(`Program complete · ${completedSteps} valid step${completedSteps === 1 ? "" : "s"} executed.`);
    return;
  }
  const step = snapshot.queue[nextIndex];
  const target = getStepTarget(step, pose);
  if (!isPoseInBounds(target)) {
    errorIndex = nextIndex;
    runState = "error";
    activeAnimation = null;
    elements.errorMessage.textContent = `${instructionLabel(nextIndex)} would exit at X ${target.x.toFixed(2)}, Z ${target.z.toFixed(2)}. Execution stopped at the last valid pose.`;
    refreshAll();
    showToast(`${instructionLabel(nextIndex)} would exit the arena. Last valid pose preserved.`, "error", 4800);
    return;
  }
  activeAnimation = {
    index: nextIndex,
    step,
    from: { ...pose },
    target,
    elapsed: 0,
    duration: animationDuration(step),
  };
  refreshAll();
}

function advancePlayback(delta) {
  if (!activeAnimation) {
    beginNextStep();
    return;
  }
  const animation = activeAnimation;
  animation.elapsed += delta;
  const progress = Math.min(1, animation.elapsed / animation.duration);
  const eased = progress * progress * (3 - 2 * progress);
  const visualPose = {
    x: animation.from.x + (animation.target.x - animation.from.x) * eased,
    z: animation.from.z + (animation.target.z - animation.from.z) * eased,
    heading: animation.step.type === "turn"
      ? animation.from.heading + animation.step.degrees * eased
      : animation.from.heading,
  };
  const lift = animation.step.type === "jump"
    ? Math.sin(progress * Math.PI) * (0.85 + animation.step.distance * 0.22)
    : 0;
  displayPose = visualPose;
  displayLift = lift;
  arena.setRobotPose(visualPose, lift);
  updatePose(visualPose);
  if (progress >= 1) {
    pose = { ...animation.target, heading: normalizeHeading(animation.target.heading) };
    displayPose = { ...pose };
    displayLift = 0;
    completedSteps = animation.index + 1;
    nextIndex = completedSteps;
    activeAnimation = null;
    arena.setRobotPose(pose);
    if (nextIndex >= snapshot.queue.length) {
      runState = "complete";
      showToast(`Program complete · ${completedSteps} valid step${completedSteps === 1 ? "" : "s"} executed.`);
    }
    refreshAll();
  }
}

function applySnapshot(candidate, message) {
  snapshot = candidate;
  selectedIndex = 0;
  resetRuntime();
  refreshAll();
  showToast(message);
}

async function loadSample() {
  if (isProgramLocked() || loadingSource) return;
  loadingSource = "sample";
  updateControlAvailability();
  try {
    const response = await fetch("./fixtures/iq-sample.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Sample request failed (${response.status}).`);
    const candidate = parseSnapshot(await response.text());
    applySnapshot(candidate, "Sample loaded · 4 instructions ready to play.");
  } catch (error) {
    const message = error instanceof SnapshotError ? error.message : "Couldn’t load ./fixtures/iq-sample.json. Your program is unchanged.";
    showToast(message, "error", 4800);
  } finally {
    loadingSource = null;
    updateControlAvailability();
  }
}

async function loadJsonFile(file) {
  if (!file || isProgramLocked()) return;
  loadingSource = "json";
  updateControlAvailability();
  try {
    if (file.size > 1_000_000) throw new SnapshotError("JSON snapshots must be smaller than 1 MB.");
    const candidate = parseSnapshot(await file.text());
    applySnapshot(candidate, `Loaded ${file.name}. Your previous program was replaced.`);
  } catch (error) {
    const message = error instanceof SnapshotError ? `${error.message} Current state was not changed.` : "Couldn’t read that JSON file. Current state was not changed.";
    showToast(message, "error", 5200);
  } finally {
    loadingSource = null;
    elements.fileInput.value = "";
    updateControlAvailability();
  }
}

function saveSnapshot() {
  let serialized;
  try {
    serialized = JSON.stringify(validateSnapshot(snapshot), null, 2);
  } catch (error) {
    showToast(error.message, "error");
    return;
  }
  let stored = true;
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    stored = false;
  }
  const blob = new Blob([serialized], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "robot-queue.json";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(stored ? "Saved locally and downloaded robot-queue.json." : "JSON downloaded, but local storage is unavailable.", stored ? "success" : "error", 4200);
}

elements.instructionList.addEventListener("focusin", (event) => {
  const card = event.target.closest(".instruction-card");
  if (card) selectCard(Number(card.dataset.index));
});

elements.instructionList.addEventListener("click", (event) => {
  const removeButton = event.target.closest("[data-remove]");
  const card = event.target.closest(".instruction-card");
  if (card) selectCard(Number(card.dataset.index));
  if (removeButton) removeStep(Number(removeButton.dataset.remove));
});

elements.instructionList.addEventListener("input", (event) => {
  if (event.target.matches('input[type="number"]')) applyStepValue(Number(event.target.dataset.index), event.target);
});

elements.instructionList.addEventListener("change", (event) => {
  const index = Number(event.target.dataset.index);
  if (event.target.matches('input[type="number"]')) {
    applyStepValue(index, event.target, true);
  } else if (event.target.matches('select[data-field="type"]')) {
    if (!snapshot.queue[index] || isProgramLocked()) return;
    prepareForEdit();
    snapshot.queue[index] = createDefaultStep(event.target.value);
    selectedIndex = index;
    refreshAll();
  }
});

document.querySelectorAll("[data-append]").forEach((button) => {
  button.addEventListener("click", () => appendStep(button.dataset.append));
});
elements.playButton.addEventListener("click", togglePlayback);
elements.resetButton.addEventListener("click", () => resetArena());
elements.loadSampleButton.addEventListener("click", loadSample);
elements.loadJsonButton.addEventListener("click", () => {
  elements.fileInput.value = "";
  elements.fileInput.click();
});
elements.fileInput.addEventListener("change", () => loadJsonFile(elements.fileInput.files[0]));
elements.saveButton.addEventListener("click", saveSnapshot);
elements.dismissError.addEventListener("click", () => { elements.errorBanner.hidden = true; });
elements.gridButton.addEventListener("click", () => {
  gridVisible = !gridVisible;
  arena.setGridVisible(gridVisible);
  elements.gridButton.classList.toggle("is-active", gridVisible);
  elements.gridButton.setAttribute("aria-pressed", String(gridVisible));
});
elements.cameraButton.addEventListener("click", () => {
  arena.resetCamera();
  showToast("Camera returned to the studio view.");
});
elements.helpButton.addEventListener("click", () => elements.guideDialog.showModal());
elements.guideDialog.addEventListener("click", (event) => {
  if (event.target === elements.guideDialog) elements.guideDialog.close();
});
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || elements.guideDialog.open || event.target.closest("input, select, button, a, textarea")) return;
  event.preventDefault();
  togglePlayback();
});

let previousFrame = performance.now();
function frame(time) {
  const delta = Math.min(50, Math.max(0, time - previousFrame));
  previousFrame = time;
  if (runState === "running") advancePlayback(delta);
  arena.render(time);
  requestAnimationFrame(frame);
}

refreshAll();
arena.setRobotPose(pose);
requestAnimationFrame(frame);
if (restoredMessage) showToast(restoredMessage, restoredMessage.startsWith("A saved") ? "error" : "success");

window.RobotQueueStudio = Object.freeze({
  getSnapshot: () => JSON.parse(JSON.stringify(snapshot)),
  getPose: () => ({ ...pose }),
  getRunState: () => runState,
  validateSnapshot: (candidate) => validateSnapshot(candidate),
  defaultSnapshot: JSON.parse(JSON.stringify(DEFAULT_SNAPSHOT)),
});
