/**
 * Entry point: builds the scene, connects the timeline controls and runs the
 * render loop. The scene starts paused at the start of the timeline.
 */

import { loadThree } from './three-loader.js';
import { createTimeline, TIMELINE } from './timeline.js';
import { createSolarSystem } from './scene.js';
import { createTimelineUI } from './ui.js';

const timeline = createTimeline();
const ui = createTimelineUI(timeline, document);

let THREE = null;
let OrbitControls = null;
let system = null;
try {
  ({ THREE, OrbitControls } = await loadThree());
  system = createSolarSystem({ THREE, OrbitControls, canvas: document.getElementById('scene') });
  // Every change of the simulation time updates the planets synchronously,
  // so a seek is reflected in the transforms before it returns.
  timeline.subscribe((state) => system.applyTime(state.time));
  system.applyTime(timeline.time);
  system.start((deltaSeconds) => timeline.advance(deltaSeconds));
} catch (error) {
  console.error(error);
  ui.showFatal('The 3D scene could not be started. The timeline controls still work.');
}

// Inspection handle for the console and for automated checks.
window.solarSystem = Object.freeze({
  THREE,
  timeline,
  system,
  constants: TIMELINE,
  get state() {
    return { time: timeline.time, playing: timeline.playing, speed: timeline.speed };
  },
  snapshot() {
    return system ? system.snapshot() : null;
  },
});
