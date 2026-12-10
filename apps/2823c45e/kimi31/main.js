import { createMachineRoom } from "./scene.js";
import { fetchFlowData } from "./flow-data.js";
import { FlowPlayer } from "./playback.js";

const elements = {
  canvasFrame: document.querySelector("#canvas-frame"),
  sceneLoading: document.querySelector("#scene-loading"),
  sceneError: document.querySelector("#scene-error"),
  playToggle: document.querySelector("#play-toggle"),
  stepButton: document.querySelector("#step-button"),
  resetButton: document.querySelector("#reset-button"),
  forwardButton: document.querySelector("#direction-forward"),
  reverseButton: document.querySelector("#direction-reverse"),
  directionReadout: document.querySelector("#direction-readout"),
  speedControl: document.querySelector("#speed-control"),
  speedOutput: document.querySelector("#speed-output"),
  timeOutput: document.querySelector("#time-output"),
  playbackBadge: document.querySelector("#playback-badge"),
  reloadButton: document.querySelector("#reload-button"),
  dataStatus: document.querySelector("#data-status"),
  dataMessage: document.querySelector("#data-message"),
  routeList: document.querySelector("#route-list"),
  footerState: document.querySelector("#footer-state"),
};

let room;
let player;
let previousTimestamp = null;
let isReloading = false;

function formatTime(value) {
  const sign = value < 0 ? "−" : "";
  const absolute = Math.abs(value);
  const minutes = Math.floor(absolute / 60);
  const seconds = Math.floor(absolute % 60);
  const milliseconds = Math.floor((absolute % 1) * 1000);
  return `${sign}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function updateTimeOutput() {
  if (!player) return;
  const value = formatTime(player.elapsedTime);
  if (elements.timeOutput.textContent !== value) elements.timeOutput.textContent = value;
}

function renderRoutes() {
  if (!player) return;
  const fragment = document.createDocumentFragment();
  for (const tube of player.tubes) {
    const row = document.createElement("div");
    row.className = "route-row";
    row.dataset.tubeId = tube.id;
    row.dataset.zone = tube.zone;
    const name = document.createElement("span");
    name.className = "route-name";
    const nameText = document.createElement("span");
    nameText.textContent = tube.label;
    name.appendChild(nameText);
    const rate = document.createElement("span");
    rate.className = "route-rate";
    rate.textContent = tube.rate.toFixed(2);
    row.append(name, rate);
    fragment.appendChild(row);
  }
  elements.routeList.replaceChildren(fragment);
}

function renderControls() {
  if (!player) return;
  const enabled = player.configured;
  const state = !enabled ? "loading" : player.playing ? "playing" : "paused";
  elements.playToggle.disabled = !enabled;
  elements.stepButton.disabled = !enabled || player.playing;
  elements.resetButton.disabled = !enabled;
  elements.forwardButton.disabled = !enabled;
  elements.reverseButton.disabled = !enabled;
  elements.speedControl.disabled = !enabled;
  elements.playToggle.classList.toggle("is-playing", player.playing);
  elements.playToggle.querySelector("span").textContent = player.playing ? "Pause" : "Play";
  elements.playToggle.setAttribute("aria-label", player.playing ? "Pause playback" : "Play playback");
  elements.playbackBadge.dataset.state = state;
  elements.playbackBadge.textContent = state.toUpperCase();
  elements.forwardButton.setAttribute("aria-pressed", String(player.direction === "forward"));
  elements.reverseButton.setAttribute("aria-pressed", String(player.direction === "reverse"));
  elements.directionReadout.textContent = player.direction.toUpperCase();
  elements.speedOutput.textContent = `${player.speed.toFixed(2)}×`;
  elements.speedControl.value = String(player.speed);
  elements.footerState.textContent = !enabled
    ? "WAITING FOR FLOW DATA"
    : `${player.playing ? "PLAYING" : "PAUSED"} · ${player.direction.toUpperCase()} · ${player.speed.toFixed(2)}×`;
  updateTimeOutput();
}

function setDataStatus(status, message, isError = false) {
  elements.dataStatus.textContent = status;
  elements.dataStatus.classList.toggle("is-error", isError);
  elements.dataMessage.textContent = message;
  elements.dataMessage.classList.toggle("is-error", isError);
}

async function reloadData({ initial = false } = {}) {
  if (!room || !player || isReloading) return false;
  isReloading = true;
  elements.reloadButton.disabled = true;
  elements.reloadButton.classList.add("is-loading");
  elements.reloadButton.querySelector("span").textContent = "Loading…";
  setDataStatus("READING", "Validating flow configuration…");

  try {
    const data = await fetchFlowData(
      "./public/data/flow-rates.json",
      room.tubes.map((tube) => tube.id),
    );
    if (initial) player.reset();
    player.configure(data.tubes);
    if (initial) player.play();
    renderRoutes();
    renderControls();
    setDataStatus("VERIFIED", `${data.tubes.length} routes verified · schema v${data.version}`);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Flow data could not be loaded.";
    setDataStatus("REJECTED", initial ? message : `${message} Active configuration preserved.`, true);
    renderControls();
    return false;
  } finally {
    isReloading = false;
    elements.reloadButton.disabled = false;
    elements.reloadButton.classList.remove("is-loading");
    elements.reloadButton.querySelector("span").textContent = "Reload Data";
  }
}

function animate(timestamp) {
  if (previousTimestamp === null) {
    previousTimestamp = timestamp;
  } else {
    const deltaSeconds = Math.max(0, (timestamp - previousTimestamp) / 1000);
    previousTimestamp = timestamp;
    player.advance(deltaSeconds);
  }
  updateTimeOutput();
  room.render(player.elapsedTime);
  requestAnimationFrame(animate);
}

elements.playToggle.addEventListener("click", () => {
  if (!player) return;
  player.togglePlayback();
  renderControls();
});

elements.stepButton.addEventListener("click", () => {
  if (!player) return;
  player.step();
  renderControls();
});

elements.resetButton.addEventListener("click", () => {
  if (!player) return;
  player.reset();
  renderControls();
});

elements.forwardButton.addEventListener("click", () => {
  if (!player) return;
  player.setDirection("forward");
  renderControls();
});

elements.reverseButton.addEventListener("click", () => {
  if (!player) return;
  player.setDirection("reverse");
  renderControls();
});

elements.speedControl.addEventListener("input", () => {
  if (!player) return;
  player.setSpeed(Number(elements.speedControl.value));
  renderControls();
});

elements.reloadButton.addEventListener("click", () => {
  reloadData();
});

document.addEventListener("keydown", (event) => {
  if (!player?.configured || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|BUTTON|SELECT|TEXTAREA|A)$/.test(target.tagName))) return;
  if (event.code === "Space") {
    event.preventDefault();
    player.togglePlayback();
    renderControls();
  } else if (event.code === "ArrowRight" && !player.playing) {
    event.preventDefault();
    player.step();
    renderControls();
  } else if (event.key.toLowerCase() === "r") {
    player.reset();
    renderControls();
  }
});

document.addEventListener("visibilitychange", () => {
  previousTimestamp = null;
});

async function bootstrap() {
  elements.reloadButton.disabled = true;
  try {
    room = await createMachineRoom(elements.canvasFrame);
    player = new FlowPlayer(room.tubes);
    elements.sceneLoading.classList.add("is-hidden");
    elements.reloadButton.disabled = false;
    renderControls();
    requestAnimationFrame(animate);
    await reloadData({ initial: true });
    window.networkFlowPlayer = Object.freeze({
      getSnapshot: () => player.getSnapshot(),
      reloadData: () => reloadData(),
      getSceneInfo: () => ({
        tubeCount: room.tubes.length,
        zoneNames: room.scene.children.filter((child) => child.isGroup).map((child) => child.name),
        autoRotate: room.controls.autoRotate,
        cameraPosition: room.camera.position.toArray(),
      }),
    });
  } catch (error) {
    console.error("Machine-room initialization failed.", error);
    elements.sceneLoading.classList.add("is-hidden");
    elements.sceneError.hidden = false;
    elements.sceneError.textContent = "The 3D scene could not be initialized. Serve this directory over HTTP and reload the page.";
    setDataStatus("ERROR", "Scene initialization failed.", true);
    elements.footerState.textContent = "INITIALIZATION FAILED";
  }
}

bootstrap();
