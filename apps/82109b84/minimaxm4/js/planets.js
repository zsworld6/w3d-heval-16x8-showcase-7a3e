/**
 * Planet definitions.
 *
 * Sphere sizes, orbit radii and orbital speeds come from the supplied scene.
 * Its speeds were radians-per-millisecond factors on Date.now(); they are
 * reused here as radians per simulation second, so the motion looks the same
 * at 1x as it did before.
 *
 * `phaseDeg` and `spinSpeed` are new. They give every planet a fixed starting
 * place and an axial spin rate, which makes each transform a pure function
 * of the simulation time. The phases were chosen so that the opening frame
 * shows all eight planets around the monolith.
 */

export const PLANETS = Object.freeze([
  {
    name: 'mercury',
    label: 'Mercury',
    size: 0.2,
    orbitRadius: 2,
    orbitSpeed: 4.3,
    phaseDeg: -60,
    spinSpeed: 0.25,
    texture: 'img/planets/mercurymap.jpg',
    fallbackColor: 0x8d8479,
  },
  {
    name: 'venus',
    label: 'Venus',
    size: 0.4,
    orbitRadius: 4,
    orbitSpeed: 0.8,
    phaseDeg: -110,
    spinSpeed: -0.15, // retrograde
    texture: 'img/planets/venusmap.jpg',
    fallbackColor: 0xd9b37c,
  },
  {
    name: 'earth',
    label: 'Earth',
    size: 0.5,
    orbitRadius: 6,
    orbitSpeed: 0.6,
    phaseDeg: -55,
    spinSpeed: 0.6,
    texture: 'img/planets/earthmap.jpg',
    fallbackColor: 0x3b6fb5,
  },
  {
    name: 'mars',
    label: 'Mars',
    size: 0.35,
    orbitRadius: 8,
    orbitSpeed: 0.3,
    phaseDeg: -25,
    spinSpeed: 0.58,
    texture: 'img/planets/marsmap1k.jpg',
    fallbackColor: 0xb5532f,
  },
  {
    name: 'jupiter',
    label: 'Jupiter',
    size: 1,
    orbitRadius: 12,
    orbitSpeed: 0.1,
    phaseDeg: -130,
    spinSpeed: 1.4,
    texture: 'img/planets/jupitermap.jpg',
    fallbackColor: 0xc9a27a,
  },
  {
    name: 'saturn',
    label: 'Saturn',
    size: 0.7,
    orbitRadius: 16,
    orbitSpeed: 0.09,
    phaseDeg: -110,
    spinSpeed: 1.3,
    texture: 'img/planets/saturnmap.jpg',
    fallbackColor: 0xd8c08a,
    ring: {
      inner: 0.9,
      outer: 1.3,
      segments: 30,
      texture: 'img/planets/saturnringcolor.jpg',
      fallbackColor: 0xb9a57c,
    },
  },
  {
    name: 'uranus',
    label: 'Uranus',
    size: 0.7,
    orbitRadius: 18,
    orbitSpeed: 0.07,
    phaseDeg: -135,
    spinSpeed: -0.8, // retrograde, about its tilted axis
    texture: 'img/planets/uranusmap.jpg',
    fallbackColor: 0x9fd6de,
    // The supplied scene tipped Uranus 90 degrees about Z. Spinning about its
    // own Y axis first and tilting afterwards keeps that tilt, and with it the
    // ring orientation, fixed while the planet turns.
    tilt: { order: 'ZYX', axis: 'z', angleDeg: 90 },
    ring: {
      inner: 1,
      outer: 1.1,
      segments: 31,
      texture: 'img/planets/uranusringcolour.jpg',
      fallbackColor: 0x8fb7c2,
    },
  },
  {
    name: 'neptune',
    label: 'Neptune',
    size: 0.7,
    orbitRadius: 20,
    orbitSpeed: 0.05,
    phaseDeg: -75,
    spinSpeed: 0.9,
    texture: 'img/planets/neptunemap.jpg',
    fallbackColor: 0x3f62c9,
  },
]);

const DEG = Math.PI / 180;

/** Orbital angle in radians at a simulation time. */
export function orbitAngle(planet, time) {
  return planet.phaseDeg * DEG + time * planet.orbitSpeed;
}

/** Axial spin angle in radians at a simulation time. */
export function spinAngle(planet, time) {
  return time * planet.spinSpeed;
}
