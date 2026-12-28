export class RouteValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'RouteValidationError';
    }
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readPosition(keyframe, index) {
    const candidate =
        keyframe.position ?? keyframe.translation ?? keyframe.value ??
        (['x', 'y', 'z'].every((axis) => axis in keyframe) ? keyframe : undefined);

    let values;
    if (Array.isArray(candidate)) {
        if (candidate.length !== 3) {
            throw new RouteValidationError(
                `Keyframe ${index + 1} position must have exactly 3 numbers [x, y, z].`,
            );
        }
        values = candidate;
    } else if (isPlainObject(candidate)) {
        values = [candidate.x, candidate.y, candidate.z];
    } else {
        throw new RouteValidationError(
            `Keyframe ${index + 1} needs a position as [x, y, z] or { x, y, z }.`,
        );
    }

    if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
        throw new RouteValidationError(
            `Keyframe ${index + 1} position values must be finite numbers.`,
        );
    }

    return [...values];
}

export function validateRoute(value) {
    const list = Array.isArray(value)
        ? value
        : isPlainObject(value) && Array.isArray(value.keyframes)
          ? value.keyframes
          : isPlainObject(value) && Array.isArray(value.route)
            ? value.route
            : null;

    if (!list) {
        throw new RouteValidationError(
            'Route JSON must be an array of keyframes or an object with a keyframes array.',
        );
    }
    if (list.length < 2) {
        throw new RouteValidationError('A route requires at least 2 keyframes.');
    }

    const normalized = list.map((keyframe, index) => {
        if (!isPlainObject(keyframe)) {
            throw new RouteValidationError(`Keyframe ${index + 1} must be an object.`);
        }
        const time = keyframe.time ?? keyframe.t;
        if (typeof time !== 'number' || !Number.isFinite(time)) {
            throw new RouteValidationError(
                `Keyframe ${index + 1} time must be a finite number.`,
            );
        }
        if (time < 0) {
            throw new RouteValidationError(
                `Keyframe ${index + 1} time must be 0 or greater.`,
            );
        }
        return { time, position: readPosition(keyframe, index) };
    });

    for (let index = 1; index < normalized.length; index += 1) {
        if (normalized[index].time <= normalized[index - 1].time) {
            throw new RouteValidationError(
                `Keyframe times must be strictly increasing: keyframe ${index + 1} (${normalized[index].time}s) must be after keyframe ${index} (${normalized[index - 1].time}s).`,
            );
        }
    }

    return normalized;
}

export function parseRouteJson(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        throw new RouteValidationError(`Invalid JSON: ${error.message}`);
    }
    return validateRoute(parsed);
}

export function formatRoute(route) {
    return JSON.stringify(
        route.map((keyframe) => ({
            time: keyframe.time,
            position: [...keyframe.position],
        })),
        null,
        2,
    );
}

export function sampleRoutePosition(route, time) {
    const first = route[0];
    const last = route[route.length - 1];
    if (!first || !last) return [0, 0, 0];

    const safeTime = Number.isFinite(time) ? time : first.time;
    if (safeTime <= first.time) return [...first.position];
    if (safeTime >= last.time) return [...last.position];

    let low = 0;
    let high = route.length - 1;
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (route[middle].time <= safeTime) low = middle;
        else high = middle;
    }

    const start = route[low];
    const end = route[high];
    const span = end.time - start.time;
    const alpha = span > 0 ? (safeTime - start.time) / span : 0;
    return start.position.map((value, axis) => value + (end.position[axis] - value) * alpha);
}

export const DEMO_MODEL_SPECS = [
    {
        id: 'demo-cube',
        name: 'demo-cube',
        kind: 'cube',
        accent: '#ff7a59',
        route: [
            { time: 0, position: [-2.2, 0.62, 1.0] },
            { time: 1.5, position: [-0.5, 1.55, -1.35] },
            { time: 3, position: [2.0, 0.62, -1.4] },
            { time: 4.5, position: [1.1, 1.05, 1.65] },
            { time: 6, position: [-2.2, 0.62, 1.0] },
        ],
    },
    {
        id: 'demo-pyramid',
        name: 'demo-pyramid',
        kind: 'pyramid',
        accent: '#2dd4bf',
        route: [
            { time: 0, position: [1.8, 0.8, 1.55] },
            { time: 2, position: [2.55, 0.8, -1.5] },
            { time: 4, position: [0.2, 2.0, -2.35] },
            { time: 6, position: [-1.8, 0.8, -0.55] },
            { time: 8, position: [1.8, 0.8, 1.55] },
        ],
    },
];

export function createDefaultRoute(origin, variant = 0) {
    const [x, y, z] = origin;
    const direction = variant % 2 === 0 ? 1 : -1;
    const offsets = [
        [0, 0, 0],
        [1.65 * direction, 0.75, -1.4],
        [0.35 * direction, 0, -2.75],
        [-1.5 * direction, 0.5, -1.25],
        [0, 0, 0],
    ];
    return offsets.map(([dx, dy, dz], index) => ({
        time: index * 1.5,
        position: [x + dx, y + dy, z + dz].map((value) => Number(value.toFixed(3))),
    }));
}
