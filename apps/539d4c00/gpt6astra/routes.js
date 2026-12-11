export function validateRoute(value) {
  const frames = Array.isArray(value) ? value : value?.keyframes;
  if (!Array.isArray(frames) || frames.length < 2) throw new Error('Provide at least two keyframes.');
  let previous = -1;
  return frames.map((frame, i) => {
    if (!frame || typeof frame.time !== 'number' || !Number.isFinite(frame.time) || frame.time < 0 || frame.time <= previous) throw new Error(`Keyframe ${i + 1}: time must be finite, nonnegative, and strictly increasing.`);
    if (!Array.isArray(frame.position) || frame.position.length !== 3 || !frame.position.every(n => typeof n === 'number' && Number.isFinite(n))) throw new Error(`Keyframe ${i + 1}: position must contain three finite numbers.`);
    previous = frame.time;
    return { time: frame.time, position: [...frame.position] };
  });
}
export function sampleRoute(frames, time) {
  if (time <= frames[0].time) return [...frames[0].position];
  for (let i = 1; i < frames.length; i++) {
    if (time <= frames[i].time) {
      const a = frames[i - 1], b = frames[i], t = (time - a.time) / (b.time - a.time);
      return a.position.map((v, j) => v + (b.position[j] - v) * t);
    }
  }
  return [...frames.at(-1).position];
}
