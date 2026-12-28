import { ARTWORKS, drawArtwork } from "./artworks.js";
import { startLoader } from "./loader.js";
import { createStudioWorld } from "./scenes.js";

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smoothstep = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  motionPaused: prefersReducedMotion,
  palette: 0,
  menuOpen: false,
  currentArtIndex: 0,
  activeStoryChapter: 0,
  activeSection: "hero",
  weights: { hero: 1, story: 0, archive: 0, contact: 0 },
  storyP: 0,
  archiveP: 0,
  chapterWeights: [1, 0, 0],
  smoothArchiveFloat: 0,
  targetArchiveFloat: 0
};

window.__norbTimings = { mainModuleStart: performance.now() };
startLoader({ onComplete: () => {} });
window.setTimeout(initializeWorld, 180);

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const body = document.body;
const header = $("#site-header");
const navLinks = $$('[data-nav]');
const storyElement = $("#story");
const archiveElement = $("#archive");
const contactElement = $("#contact");
const homeElement = $("#home");
const storyChapters = $$(".story-chapter");
const storyCounter = $("#story-current");
const storyBgWord = $("#story-bg-word");
const storyProgressBar = $("#story-progress-bar");
const artIndexEl = $("#art-index");
const artMediumEl = $("#art-medium");
const artTitleEl = $("#art-title");
const artDescEl = $("#art-desc");
const archiveDegEl = $("#archive-deg");
const helixRail = $("#helix-rail");
const tooltip = $("#shape-tooltip");
const tooltipTitle = $("#tooltip-title");
const tooltipSmall = tooltip.querySelector("small");
const cursorOrb = $("#cursor-orb");
const artDialog = $("#art-dialog");
const dialogCanvas = $("#dialog-art-canvas");
const motionToggle = $("#motion-toggle");
const menuToggle = $("#menu-toggle");
const mobileMenu = $("#mobile-menu");

let world = null;
let worldPrepared = false;
let hovered3D = null;
let modalIndex = 0;
let lastNavTime = 0;
let navTargetIndex = 0;
let metrics = null;
let fallbackArchiveFloat = 0;

const cursor = {
  x: window.innerWidth * 0.5,
  y: window.innerHeight * 0.5,
  tx: window.innerWidth * 0.5,
  ty: window.innerHeight * 0.5,
  scale: 1,
  targetScale: 1,
  overControl: false
};

const railButtons = ARTWORKS.map((artwork, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `View artwork ${index + 1}: ${artwork.title}`);
  const label = document.createElement("span");
  label.textContent = String(index + 1).padStart(2, "0");
  const line = document.createElement("i");
  line.setAttribute("aria-hidden", "true");
  button.append(label, line);
  button.addEventListener("click", () => goToArtwork(index));
  helixRail.appendChild(button);
  return button;
});

function measurePage() {
  const scrollY = window.scrollY;
  metrics = {
    vh: window.innerHeight,
    storyTop: storyElement.getBoundingClientRect().top + scrollY,
    storyHeight: storyElement.offsetHeight,
    archiveTop: archiveElement.getBoundingClientRect().top + scrollY,
    archiveHeight: archiveElement.offsetHeight,
    contactTop: contactElement.getBoundingClientRect().top + scrollY,
    contactHeight: contactElement.offsetHeight
  };
}

measurePage();
window.addEventListener("load", measurePage);
document.fonts?.ready.then(measurePage);
window.setTimeout(measurePage, 2700);
let resizeMeasureFrame = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(resizeMeasureFrame);
  resizeMeasureFrame = requestAnimationFrame(measurePage);
});

function updateMotionButton() {
  motionToggle.setAttribute("aria-pressed", String(state.motionPaused));
  motionToggle.setAttribute("aria-label", state.motionPaused ? "Resume ambient 3D motion" : "Pause ambient 3D motion");
  motionToggle.title = state.motionPaused ? "Resume ambient 3D motion" : "Pause ambient 3D motion";
  const label = motionToggle.querySelector(".motion-label");
  if (label) label.textContent = state.motionPaused ? "Motion off" : "Motion on";
}
updateMotionButton();
motionToggle.addEventListener("click", () => {
  state.motionPaused = !state.motionPaused;
  updateMotionButton();
});

function setPalette(index) {
  state.palette = index;
  const names = ["01 SOLAR", "02 ULTRAVIOLET", "03 ACID"];
  $("#palette-name").textContent = world ? world.setPalette(index) : names[index] || names[0];
  $$(".swatch").forEach((swatch) => {
    const active = Number(swatch.dataset.palette) === index;
    swatch.classList.toggle("is-active", active);
    swatch.setAttribute("aria-pressed", String(active));
  });
}
$$(".swatch").forEach((swatch) => {
  swatch.addEventListener("click", () => setPalette(Number(swatch.dataset.palette)));
});

function setMenu(open) {
  state.menuOpen = open;
  body.classList.toggle("menu-open", open);
  mobileMenu.classList.toggle("is-open", open);
  mobileMenu.setAttribute("aria-hidden", String(!open));
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  if (open) tooltip.classList.remove("is-visible");
}
menuToggle.addEventListener("click", () => setMenu(!state.menuOpen));
mobileMenu.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenu(false)));
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.menuOpen) setMenu(false);
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 900 && state.menuOpen) setMenu(false);
});

function positionTooltip() {
  const x = Math.min(cursor.tx + 22, window.innerWidth - 270);
  const y = Math.min(cursor.ty + 22, window.innerHeight - 60);
  tooltip.style.transform = `translate3d(${Math.max(8, x)}px, ${Math.max(8, y)}px, 0)`;
}

function handleWorldHover(info) {
  hovered3D = info;
  if (
    info &&
    body.classList.contains("is-loaded") &&
    !state.menuOpen &&
    !artDialog.open &&
    !cursor.overControl
  ) {
    tooltipTitle.textContent = info.label;
    tooltipSmall.textContent = info.sublabel;
    tooltip.classList.add("is-visible");
    positionTooltip();
  } else {
    tooltip.classList.remove("is-visible");
  }
}

window.addEventListener(
  "pointermove",
  (event) => {
    if (event.pointerType === "touch") return;
    cursor.tx = event.clientX;
    cursor.ty = event.clientY;
    const target = event.target instanceof Element ? event.target : null;
    cursor.overControl = Boolean(target?.closest("a, button, input, textarea, label, select, .contact-card"));
    cursor.targetScale = cursor.overControl ? 1.6 : hovered3D ? 1.85 : 1;
    if (cursor.overControl || !body.classList.contains("is-loaded") || state.menuOpen) {
      tooltip.classList.remove("is-visible");
    } else if (hovered3D) {
      tooltip.classList.add("is-visible");
      positionTooltip();
    }
  },
  { passive: true }
);
document.documentElement.addEventListener("mouseleave", () => {
  cursorOrb.style.opacity = "0";
  tooltip.classList.remove("is-visible");
});
document.documentElement.addEventListener("mouseenter", () => {
  cursorOrb.style.opacity = "1";
});

if (!prefersReducedMotion && window.matchMedia("(pointer: fine)").matches) {
  $$(".magnetic").forEach((element) => {
    element.addEventListener("pointermove", (event) => {
      const rect = element.getBoundingClientRect();
      const dx = (event.clientX - (rect.left + rect.width * 0.5)) * 0.16;
      const dy = (event.clientY - (rect.top + rect.height * 0.5)) * 0.2;
      element.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
    });
    element.addEventListener("pointerleave", () => {
      element.style.translate = "0px 0px";
    });
  });
}

let lastNarrativeSignature = "";
function updateNarrative(storyP) {
  const o0 = 1 - smoothstep((storyP - 0.2) / 0.11);
  const in1 = smoothstep((storyP - 0.21) / 0.11);
  const out1 = smoothstep((storyP - 0.59) / 0.11);
  const o1 = in1 * (1 - out1);
  const o2 = smoothstep((storyP - 0.6) / 0.11);
  const opacities = [o0, o1, o2];
  const offsets = [-(1 - o0) * 85, (1 - in1) * 85 - out1 * 85, (1 - o2) * 85];
  state.chapterWeights = opacities;
  const signature = `${storyP.toFixed(4)}|${opacities.map((value) => value.toFixed(3)).join(",")}`;
  if (signature === lastNarrativeSignature) return;
  lastNarrativeSignature = signature;
  storyChapters.forEach((chapter, index) => {
    const opacity = opacities[index];
    chapter.style.opacity = opacity.toFixed(3);
    chapter.style.visibility = opacity > 0.012 ? "visible" : "hidden";
    chapter.style.transform = `translate3d(0, ${offsets[index].toFixed(1)}px, 0) scale(${(
      0.96 +
      opacity * 0.04
    ).toFixed(3)})`;
    chapter.style.filter = opacity > 0.992 ? "none" : `blur(${((1 - opacity) * 7).toFixed(1)}px)`;
  });
  let active = 0;
  if (o1 > opacities[active]) active = 1;
  if (o2 > opacities[active]) active = 2;
  if (active !== state.activeStoryChapter) {
    state.activeStoryChapter = active;
    storyCounter.textContent = `0${active + 1}`;
    storyBgWord.textContent = ["ORIGIN", "MOTION", "IMPACT"][active];
    storyChapters.forEach((chapter, index) => chapter.classList.toggle("is-active", index === active));
  }
  storyProgressBar.style.transform = `scaleX(${Math.max(0.015, storyP).toFixed(4)})`;
}

function updateArchiveUI(smoothFloat) {
  const index = clamp(Math.round(smoothFloat), 0, ARTWORKS.length - 1);
  if (index !== state.currentArtIndex || artTitleEl.dataset.initialized !== "true") {
    state.currentArtIndex = index;
    artTitleEl.dataset.initialized = "true";
    const art = ARTWORKS[index];
    artIndexEl.textContent = String(index + 1).padStart(2, "0");
    artMediumEl.textContent = art.medium;
    artTitleEl.textContent = art.title;
    artDescEl.textContent = art.desc;
    railButtons.forEach((button, buttonIndex) => {
      const active = buttonIndex === index;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
  }
  const degrees = Math.round(Math.abs(smoothFloat) * 0.58 * (180 / Math.PI)) % 360;
  const degreeText = `${String(degrees).padStart(3, "0")}°`;
  if (archiveDegEl.textContent !== degreeText) archiveDegEl.textContent = degreeText;
}

function goToArtwork(index) {
  const targetIndex = clamp(index, 0, ARTWORKS.length - 1);
  measurePage();
  const range = Math.max(1, metrics.archiveHeight - metrics.vh);
  const targetY = metrics.archiveTop + (targetIndex / (ARTWORKS.length - 1)) * range;
  navTargetIndex = targetIndex;
  lastNavTime = performance.now();
  window.scrollTo({ top: targetY, behavior: prefersReducedMotion ? "auto" : "smooth" });
}

$("#archive-prev").addEventListener("click", () => {
  const base = performance.now() - lastNavTime < 700 ? navTargetIndex : state.currentArtIndex;
  goToArtwork(base - 1);
});
$("#archive-next").addEventListener("click", () => {
  const base = performance.now() - lastNavTime < 700 ? navTargetIndex : state.currentArtIndex;
  goToArtwork(base + 1);
});

function renderDialogArtwork(index) {
  modalIndex = ((index % ARTWORKS.length) + ARTWORKS.length) % ARTWORKS.length;
  const art = ARTWORKS[modalIndex];
  drawArtwork(dialogCanvas, modalIndex);
  $("#dialog-edition").textContent = `EDITION ${String(modalIndex + 1).padStart(2, "0")} / ${ARTWORKS.length}`;
  $("#dialog-art-medium").textContent = art.medium;
  $("#dialog-art-title").textContent = art.title;
  $("#dialog-art-desc").textContent = art.longDesc;
  $("#dialog-art-type").textContent = art.type;
  $("#dialog-art-year").textContent = art.year;
}

function openArtDialog(index) {
  renderDialogArtwork(index);
  if (!artDialog.open) artDialog.showModal();
  tooltip.classList.remove("is-visible");
}

$("#inspect-art").addEventListener("click", () => openArtDialog(state.currentArtIndex));
$("#dialog-close").addEventListener("click", () => artDialog.close());
$("#dialog-prev").addEventListener("click", () => renderDialogArtwork(modalIndex - 1));
$("#dialog-next").addEventListener("click", () => renderDialogArtwork(modalIndex + 1));
$("#dialog-inquire").addEventListener("click", () => artDialog.close());
artDialog.addEventListener("click", (event) => {
  if (event.target === artDialog) artDialog.close();
});

// Tactile contact form
const formStage = $("#form-stage");
const contactCard = $("#contact-form");
const nameInput = $("#f-name");
const emailInput = $("#f-email");
const messageInput = $("#f-message");
const budgetInput = $("#budget");
const budgetOutput = $("#budget-output");
const charCount = $("#char-count");
const formError = $("#form-error");
const budgetLabels = ["$5k – $15k", "$25k – $50k", "$50k – $100k", "$100k – $200k", "$200k+"];

formStage.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" || prefersReducedMotion) return;
  if (event.target instanceof Element && event.target.closest(".field-3d")) return;
  const rect = formStage.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width - 0.5;
  const py = (event.clientY - rect.top) / rect.height - 0.5;
  const mobile = window.innerWidth <= 640;
  const baseRX = mobile ? 3 : 7;
  const baseRY = mobile ? -3 : -10;
  contactCard.style.setProperty("--rx", `${(baseRX - py * (mobile ? 8 : 13)).toFixed(2)}deg`);
  contactCard.style.setProperty("--ry", `${(baseRY + px * (mobile ? 8 : 15)).toFixed(2)}deg`);
});
formStage.addEventListener("pointerleave", () => {
  const mobile = window.innerWidth <= 640;
  contactCard.style.setProperty("--rx", `${mobile ? 3 : 7}deg`);
  contactCard.style.setProperty("--ry", `${mobile ? -3 : -10}deg`);
});

$$(".field-3d").forEach((field) => {
  field.addEventListener("pointerenter", () => world?.pulseContact());
  field.addEventListener("focusin", () => world?.pulseContact());
});

messageInput.addEventListener("input", () => {
  charCount.textContent = `${messageInput.value.length} / 500`;
});
budgetInput.addEventListener("input", () => {
  const value = Number(budgetInput.value);
  budgetOutput.textContent = budgetLabels[value] || budgetLabels[1];
  budgetInput.style.setProperty("--range-pct", `${(value / 4) * 100}%`);
});
budgetInput.dispatchEvent(new Event("input"));

function markField(input, invalid) {
  input.setAttribute("aria-invalid", String(invalid));
  const wrapper = input.closest(".field-3d");
  if (!wrapper) return;
  wrapper.classList.remove("is-invalid");
  if (invalid) {
    void wrapper.offsetWidth;
    wrapper.classList.add("is-invalid");
  }
}

[nameInput, emailInput, messageInput].forEach((input) => {
  input.addEventListener("input", () => {
    if (input.getAttribute("aria-invalid") === "true") markField(input, false);
    if (formError.textContent) formError.textContent = "";
  });
});

contactCard.addEventListener("submit", (event) => {
  event.preventDefault();
  if (contactCard.classList.contains("is-sent")) return;
  const name = nameInput.value.trim();
  const email = emailInput.value.trim();
  const message = messageInput.value.trim();
  const nameValid = name.length >= 2;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const messageValid = message.length >= 10;
  markField(nameInput, !nameValid);
  markField(emailInput, !emailValid);
  markField(messageInput, !messageValid);
  if (!nameValid || !emailValid || !messageValid) {
    formError.textContent = !nameValid
      ? "Please tell us your name (at least 2 characters)."
      : !emailValid
        ? "Please enter a valid email address so we can reply."
        : "Give us a little more to orbit — at least 10 characters.";
    const firstInvalid = !nameValid ? nameInput : !emailValid ? emailInput : messageInput;
    firstInvalid.focus({ preventScroll: true });
    return;
  }
  formError.textContent = "";
  $("#success-name").textContent = name.split(/\s+/)[0];
  contactCard.classList.add("is-sent");
  world?.celebrateContact();
  window.setTimeout(() => $("#send-another").focus({ preventScroll: true }), 450);
});

$("#send-another").addEventListener("click", () => {
  contactCard.classList.remove("is-sent");
  contactCard.reset();
  [nameInput, emailInput, messageInput].forEach((input) => {
    input.setAttribute("aria-invalid", "false");
    input.closest(".field-3d")?.classList.remove("is-invalid");
  });
  formError.textContent = "";
  messageInput.dispatchEvent(new Event("input"));
  budgetInput.dispatchEvent(new Event("input"));
  nameInput.focus({ preventScroll: true });
});

async function copyEmail() {
  const email = "hello@norb.studio";
  let copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(email);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    const area = document.createElement("textarea");
    area.value = email;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
  }
  const button = $("#copy-email");
  button.textContent = copied ? "Copied ✓" : "Select email";
  window.setTimeout(() => {
    button.textContent = "Copy";
  }, 1800);
}
$("#copy-email").addEventListener("click", copyEmail);

const updateClock = () => {
  const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
  $("#local-time").textContent = `LOCAL TIME ${time}`;
};
updateClock();
window.setInterval(updateClock, 1000);

function updateScrollState(dt, shouldRenderWorld = true, worldDt = dt) {
  if (!metrics) measurePage();
  const vh = window.innerHeight;
  const scrollY = window.scrollY;
  const enterStory = smoothstep((vh - (metrics.storyTop - scrollY)) / (vh * 0.72));
  const enterArchive = smoothstep((vh - (metrics.archiveTop - scrollY)) / (vh * 0.72));
  const enterContact = smoothstep((vh - (metrics.contactTop - scrollY)) / (vh * 0.8));
  state.weights = {
    hero: 1 - enterStory,
    story: enterStory * (1 - enterArchive),
    archive: enterArchive * (1 - enterContact),
    contact: enterContact
  };
  state.storyP = clamp((scrollY - metrics.storyTop) / Math.max(1, metrics.storyHeight - vh));
  state.archiveP = clamp((scrollY - metrics.archiveTop) / Math.max(1, metrics.archiveHeight - vh));
  state.targetArchiveFloat = state.archiveP * (ARTWORKS.length - 1);

  const nextSection =
    enterContact >= 0.5
      ? "contact"
      : enterArchive >= 0.5
        ? "archive"
        : enterStory >= 0.5
          ? "story"
          : "hero";
  if (nextSection !== state.activeSection) {
    state.activeSection = nextSection;
    body.dataset.section = nextSection;
    navLinks.forEach((link) => link.classList.toggle("is-current", link.dataset.nav === nextSection));
  }
  header.classList.toggle("is-scrolled", scrollY > 24);
  updateNarrative(state.storyP);

  if (world) {
    if (shouldRenderWorld) {
      state.smoothArchiveFloat = world.renderFrame(worldDt, {
        weights: state.weights,
        storyP: state.storyP,
        archiveFloatTarget: state.targetArchiveFloat,
        chapterWeights: state.chapterWeights
      });
    }
  } else {
    state.smoothArchiveFloat += (state.targetArchiveFloat - state.smoothArchiveFloat) * (1 - Math.exp(-dt * 9));
  }
  updateArchiveUI(state.smoothArchiveFloat);
}

updateNarrative(0);
updateArchiveUI(0);

function initializeWorld() {
  if (world || body.classList.contains("no-webgl")) return;
  try {
    window.__norbTimings.worldStart = performance.now();
    world = createStudioWorld($("#webgl"), {
      isMotionPaused: () => state.motionPaused,
      isInteractionBlocked: () =>
        !body.classList.contains("is-loaded") || state.menuOpen || artDialog.open,
      onHover: handleWorldHover,
      onOpenArtwork: openArtDialog
    });
    world.setPalette(state.palette);
    window.__norbTimings.worldEnd = performance.now();
    updateScrollState(0.016, true, 0.016);
    lastWorldRenderAt = performance.now();
  } catch (error) {
    console.error("3D experience fallback enabled:", error);
    body.classList.add("no-webgl");
  }
}

let lastFrame = performance.now();
let lastWorldRenderAt = 0;
let worldAccumulator = 0;
let animationFrame = 0;
function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  worldAccumulator += dt;
  const renderInterval = world?.isSoftware ? 1000 / 30 : 0;
  const shouldRenderWorld =
    Boolean(world) && (renderInterval === 0 || now - lastWorldRenderAt >= renderInterval - 1.5);
  const worldDt = Math.min(worldAccumulator, 0.12);
  if (shouldRenderWorld) {
    worldAccumulator = 0;
    lastWorldRenderAt = now;
  }
  updateScrollState(dt, shouldRenderWorld, worldDt);
  cursor.x += (cursor.tx - cursor.x) * (1 - Math.exp(-dt * 22));
  cursor.y += (cursor.ty - cursor.y) * (1 - Math.exp(-dt * 22));
  cursor.scale += (cursor.targetScale - cursor.scale) * (1 - Math.exp(-dt * 14));
  cursorOrb.style.transform = `translate3d(${cursor.x.toFixed(1)}px, ${cursor.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${cursor.scale.toFixed(2)})`;
  animationFrame = requestAnimationFrame(tick);
}
animationFrame = requestAnimationFrame(tick);
document.addEventListener("visibilitychange", () => {
  lastFrame = performance.now();
});

window.__norb = {
  getState() {
    return {
      loaded: body.classList.contains("is-loaded"),
      loaderComplete: $("#loader").classList.contains("is-complete"),
      section: state.activeSection,
      weights: { ...state.weights },
      storyChapter: state.activeStoryChapter,
      artIndex: state.currentArtIndex,
      worldReady: Boolean(world),
      stats: world?.getStats() || null,
      landmarks: world?.getLandmarks() || null,
      metrics
    };
  },
  goToArtwork,
  measurePage
};
