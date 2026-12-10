export const DEFAULT_ROUTE_DURATION = 8;

export function cloneRoute(route) {
  return route.map((frame) => ({ time: frame.time, position: [...frame.position] }));
}

export function createStaticRoute(position = [0, 0, 0], duration = DEFAULT_ROUTE_DURATION) {
  return [
    { time: 0, position: [...position] },
    { time: duration, position: [...position] },
  ];
}

export function createDemoRoutes() {
  return {
    'demo-cube': [
      { time: 0, position: [-2.5, 0.72, 0.5] },
      { time: 2, position: [-0.8, 1.65, -1.3] },
      { time: 5, position: [1.2, 0.72, 0.9] },
      { time: 8, position: [-2.5, 0.72, 0.5] },
    ],
    'demo-pyramid': [
      { time: 0, position: [2.4, 0.86, -0.4] },
      { time: 3, position: [0.7, 2.05, 1.25] },
      { time: 6, position: [-0.9, 0.86, -1.1] },
      { time: 8, position: [2.4, 0.86, -0.4] },
    ],
  };
}

function readPosition(value, index) {
  let position = value;
  if (!Array.isArray(position) && position !== null && typeof position === 'object') {
    position = [position.x, position.y, position.z];
  }
  if (!Array.isArray(position) || position.length !== 3) {
    throw new Error(`Keyframe ${index + 1}: position must be an [x, y, z] array.`);
  }
  position.forEach((component) => {
    if (typeof component !== 'number' || !Number.isFinite(component)) {
      throw new Error(`Keyframe ${index + 1}: position values must be finite numbers.`);
    }
  });
  return [...position];
}

export function validateRoute(data) {
  const route = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray(data.keyframes)
      ? data.keyframes
      : null;
  if (!route) {
    throw new Error('Route JSON must be an array or an object with a keyframes array.');
  }
  if (route.length < 2) {
    throw new Error('A route needs at least two keyframes.');
  }
  let previousTime = -Infinity;
  return route.map((frame, index) => {
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
      throw new Error(`Keyframe ${index + 1} must be an object.`);
    }
    if (typeof frame.time !== 'number' || !Number.isFinite(frame.time)) {
      throw new Error(`Keyframe ${index + 1}: time must be a finite number.`);
    }
    if (frame.time < 0) {
      throw new Error(`Keyframe ${index + 1}: time cannot be negative.`);
    }
    if (frame.time <= previousTime) {
      throw new Error(`Keyframe ${index + 1}: times must be in strictly ascending order.`);
    }
    const positionSource = frame.position ?? frame.translation;
    if (positionSource === undefined) {
      throw new Error(`Keyframe ${index + 1}: add a position or translation value.`);
    }
    previousTime = frame.time;
    return { time: frame.time, position: readPosition(positionSource, index) };
  });
}

export function parseRouteJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Invalid JSON. Check quotes, commas, and brackets, then try again.');
  }
  return validateRoute(data);
}

export function interpolateRoute(route, time) {
  if (!route.length) return [0, 0, 0];
  const first = route[0];
  const last = route[route.length - 1];
  if (time <= first.time) return [...first.position];
  if (time >= last.time) return [...last.position];
  let low = 0;
  let high = route.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (route[middle].time <= time) low = middle;
    else high = middle;
  }
  const start = route[low];
  const end = route[high];
  const amount = (time - start.time) / (end.time - start.time);
  return start.position.map((component, axis) => component + (end.position[axis] - component) * amount);
}

export function formatRoute(route) {
  return JSON.stringify(route, null, 2);
}
