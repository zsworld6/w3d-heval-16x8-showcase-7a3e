export class RouteValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'RouteValidationError';
    }
}

export const DEMO_CUBE_ROUTE = {
    duration: 6,
    keyframes: [
        { time: 0, position: [-2.05, 0.67, 0.1] },
        { time: 1.5, position: [-2.05, 1.55, 1.35] },
        { time: 3.2, position: [-0.75, 0.67, 1.7] },
        { time: 4.6, position: [-0.55, 0.67, 0.35] },
        { time: 6, position: [-2.05, 0.67, 0.1] },
    ],
};

export const DEMO_PYRAMID_ROUTE = {
    duration: 8,
    keyframes: [
        { time: 0, position: [2.05, 0.71, 0.1] },
        { time: 2, position: [2.05, 0.71, -1.35] },
        { time: 4, position: [2.05, 1.8, -1.35] },
        { time: 6, position: [0.8, 0.71, -1.5] },
        { time: 8, position: [2.05, 0.71, 0.1] },
    ],
};

export function createDefaultRoute(start = [0, 0, 0]) {
    const [x, y, z] = start;
    return {
        duration: 5,
        keyframes: [
            { time: 0, position: [x, y, z] },
            { time: 1.5, position: [x + 0.9, y, z + 0.55] },
            { time: 3, position: [x + 1.45, y + 0.72, z - 0.4] },
            { time: 5, position: [x, y, z] },
        ],
    };
}

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readTime(raw, index) {
    const value = raw.time !== undefined ? raw.time : raw.t !== undefined ? raw.t : raw.at;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new RouteValidationError(`Keyframe ${index} time must be a finite number.`);
    }
    if (value < 0) {
        throw new RouteValidationError(`Keyframe ${index} time cannot be negative.`);
    }
    return value;
}

function readPosition(raw, index) {
    let source;
    if (raw.position !== undefined) source = raw.position;
    else if (raw.translation !== undefined) source = raw.translation;
    else if (raw.pos !== undefined) source = raw.pos;
    else if (raw.x !== undefined || raw.y !== undefined || raw.z !== undefined) {
        source = [raw.x, raw.y, raw.z];
    }

    if (source === undefined) {
        throw new RouteValidationError(
            `Keyframe ${index} must include a position as [x, y, z] or { x, y, z }.`,
        );
    }

    let values;
    if (Array.isArray(source)) {
        if (source.length !== 3) {
            throw new RouteValidationError(
                `Keyframe ${index} position must contain exactly 3 numbers.`,
            );
        }
        values = source;
    } else if (isObject(source)) {
        values = [source.x, source.y, source.z];
    } else {
        throw new RouteValidationError(
            `Keyframe ${index} position must be [x, y, z] or { x, y, z }.`,
        );
    }

    if (values.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
        throw new RouteValidationError(
            `Keyframe ${index} position must contain 3 finite numbers.`,
        );
    }

    return [values[0], values[1], values[2]];
}

export function validateAndNormalizeRoute(input) {
    let rawKeyframes;
    let rawDuration;

    if (Array.isArray(input)) {
        rawKeyframes = input;
    } else if (isObject(input)) {
        rawKeyframes = input.keyframes;
        rawDuration = input.duration;
    } else {
        throw new RouteValidationError(
            'Route JSON must be an object with a "keyframes" array or an array of keyframes.',
        );
    }

    if (!Array.isArray(rawKeyframes)) {
        throw new RouteValidationError('Route must include a "keyframes" array.');
    }
    if (rawKeyframes.length < 2) {
        throw new RouteValidationError('Route must contain at least two keyframes.');
    }

    const keyframes = rawKeyframes.map((raw, loopIndex) => {
        const index = loopIndex + 1;
        if (!isObject(raw)) {
            throw new RouteValidationError(`Keyframe ${index} must be an object.`);
        }
        return {
            time: readTime(raw, index),
            position: readPosition(raw, index),
        };
    });

    for (let loopIndex = 1; loopIndex < keyframes.length; loopIndex += 1) {
        const previous = keyframes[loopIndex - 1];
        const current = keyframes[loopIndex];
        if (current.time <= previous.time) {
            throw new RouteValidationError(
                `Keyframe ${loopIndex + 1} time (${current.time}) must be greater than keyframe ${loopIndex} time (${previous.time}).`,
            );
        }
    }

    const lastTime = keyframes[keyframes.length - 1].time;
    let duration;

    if (rawDuration === undefined) {
        duration = lastTime;
    } else {
        if (typeof rawDuration !== 'number' || !Number.isFinite(rawDuration)) {
            throw new RouteValidationError('Route "duration" must be a finite number.');
        }
        if (rawDuration <= 0) {
            throw new RouteValidationError('Route duration must be greater than 0.');
        }
        if (rawDuration < lastTime) {
            throw new RouteValidationError(
                `Route duration (${rawDuration}) cannot be less than the last keyframe time (${lastTime}).`,
            );
        }
        duration = rawDuration;
    }

    return { duration, keyframes };
}

export function parseRouteText(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        throw new RouteValidationError(`Invalid JSON: ${error.message}`);
    }
    return validateAndNormalizeRoute(parsed);
}

export function cloneRoute(route) {
    return {
        duration: route.duration,
        keyframes: route.keyframes.map((keyframe) => ({
            time: keyframe.time,
            position: [...keyframe.position],
        })),
    };
}

export function formatRoute(route) {
    return JSON.stringify(route, null, 2);
}

export function sampleRoutePosition(route, time) {
    const keyframes = route.keyframes;
    const clampedTime = Number.isFinite(time)
        ? Math.min(Math.max(time, 0), route.duration)
        : 0;

    if (clampedTime <= keyframes[0].time) {
        return [...keyframes[0].position];
    }

    for (let index = 0; index < keyframes.length - 1; index += 1) {
        const from = keyframes[index];
        const to = keyframes[index + 1];
        if (clampedTime <= to.time) {
            const span = to.time - from.time;
            const alpha = span > 0 ? (clampedTime - from.time) / span : 0;
            return [
                from.position[0] + (to.position[0] - from.position[0]) * alpha,
                from.position[1] + (to.position[1] - from.position[1]) * alpha,
                from.position[2] + (to.position[2] - from.position[2]) * alpha,
            ];
        }
    }

    return [...keyframes[keyframes.length - 1].position];
}
