/**
 * Shared constants for the machine-room network-flow player.
 * This module is dependency free so the playback and validation logic can be
 * exercised outside a browser.
 */

export const ASSETS = Object.freeze({
  earth: './public/3d/earth.png',
  machine: './public/3d/move.png',
  electronics: './public/3d/electronics.png',
  beamGradient: './public/3d/gradient.png',
  tubeLead: './public/3d/2.png',
  tubeBody: './public/3d/1.png',
  computer: './public/com/computer.gltf',
  font: './public/fontFamily/simhei.ttf',
});

export const DATA_URL = './public/data/flow-rates.json';

export const SCENE = Object.freeze({
  background: 'rgb(25, 35, 39)',
  bloomLayer: 1,
  camera: Object.freeze({
    fov: 75,
    near: 0.1,
    far: 1000,
    position: Object.freeze([-20, 40, 90]),
    target: Object.freeze([0, 0, 0]),
  }),
});

export const PLAYBACK = Object.freeze({
  stepSeconds: 1 / 60,
  maxFrameSeconds: 0.5,
  speed: Object.freeze({ min: 0.1, max: 4, step: 0.1, initial: 1 }),
});

export const TUBE_IDS = Object.freeze([
  'zone1-tube1',
  'zone1-tube2',
  'zone1-tube3',
  'zone1-tube4',
  'zone1-tube5',
  'zone2-tube1',
  'zone2-tube2',
]);

/** Built-in fallback used until (or instead of) a valid flow-rates.json. */
export const DEFAULT_TUBES = Object.freeze([
  Object.freeze({ id: 'zone1-tube1', label: 'Z1 cross-link', rate: 1.32, offset: 0.0 }),
  Object.freeze({ id: 'zone1-tube2', label: 'Z1 front link', rate: 1.2, offset: 0.2 }),
  Object.freeze({ id: 'zone1-tube3', label: 'Z1 back link', rate: 1.14, offset: 0.4 }),
  Object.freeze({ id: 'zone1-tube4', label: 'Z1 uplink A', rate: 1.32, offset: 0.6 }),
  Object.freeze({ id: 'zone1-tube5', label: 'Z1 uplink B', rate: 1.2, offset: 0.8 }),
  Object.freeze({ id: 'zone2-tube1', label: 'Z2 uplink A', rate: 1.32, offset: 0.1 }),
  Object.freeze({ id: 'zone2-tube2', label: 'Z2 uplink B', rate: 1.2, offset: 0.3 }),
]);
