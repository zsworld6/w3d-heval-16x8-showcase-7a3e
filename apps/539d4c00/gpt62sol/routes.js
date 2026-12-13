export const demoRoutes = {
  'demo-cube': [
    { time: 0, position: [-2.2, 0, 0.8] },
    { time: 2, position: [-3.6, 0, -0.6] },
    { time: 5, position: [-2, 0, -2.3] },
    { time: 8, position: [-0.6, 0, -0.9] },
  ],
  'demo-pyramid': [
    { time: 0, position: [2, 0, -0.4] },
    { time: 2, position: [3, 0, -2.3] },
    { time: 4, position: [4, 0, 0.2] },
    { time: 6, position: [2.2, 0, 1.8] },
  ],
};

export function parseRoute(text) {
  let document;
  try {
    document = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON. Check for missing quotes, brackets, or commas.');
  }
  const frames = Array.isArray(document) ? document : document?.keyframes;
  if (!Array.isArray(frames) || frames.length < 2) {
    throw new Error('A route needs an array of at least two keyframes.');
  }
  let previous = -Infinity;
  return frames.map((frame, index) => {
    const label = `Keyframe ${index + 1}`;
    const { time, position } = frame ?? {};
    if (!Number.isFinite(time) || time < 0 || time <= previous) {
      throw new Error(`${label}: time must be finite, non-negative, and strictly increasing.`);
    }
    if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) {
      throw new Error(`${label}: position must contain exactly three finite numbers.`);
    }
    previous = time;
    return { time, position: [...position] };
  });
}

export function formatRoute(frames) {
  if (!frames) return '';
  return `[\n${frames.map(({ time, position }) => `  {"time": ${time}, "position": [${position.join(', ')}]}`).join(',\n')}\n]`;
}

export function sampleRoute(frames, time, target) {
  if (time <= frames[0].time) return target.set(...frames[0].position);
  const last = frames.length - 1;
  if (time >= frames[last].time) return target.set(...frames[last].position);
  let start = 0;
  let end = last;
  while (end - start > 1) {
    const middle = Math.floor((start + end) / 2);
    if (frames[middle].time <= time) start = middle;
    else end = middle;
  }
  const from = frames[start];
  const to = frames[end];
  const fraction = (time - from.time) / (to.time - from.time);
  const interpolate = (axis) => from.position[axis] * (1 - fraction) + to.position[axis] * fraction;
  return target.set(interpolate(0), interpolate(1), interpolate(2));
}
