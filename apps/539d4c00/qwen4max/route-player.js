export function validateRoute(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return { ok: false, error: 'Route must be a JSON object with a "keyframes" array.' };
    }

    if (!Array.isArray(value.keyframes)) {
        return { ok: false, error: 'Route must contain a "keyframes" array.' };
    }

    if (value.keyframes.length === 0) {
        return { ok: false, error: 'Add at least one keyframe.' };
    }

    const keyframes = [];

    for (let index = 0; index < value.keyframes.length; index += 1) {
        const keyframe = value.keyframes[index];
        const label = `Keyframe ${index + 1}`;

        if (typeof keyframe !== 'object' || keyframe === null || Array.isArray(keyframe)) {
            return { ok: false, error: `${label} must be an object.` };
        }

        if (typeof keyframe.time !== 'number' || !Number.isFinite(keyframe.time) || keyframe.time < 0) {
            return { ok: false, error: `${label} needs a finite time in seconds (0 or greater).` };
        }

        if (
            !Array.isArray(keyframe.position) ||
            keyframe.position.length !== 3 ||
            keyframe.position.some((component) => typeof component !== 'number' || !Number.isFinite(component))
        ) {
            return { ok: false, error: `${label} needs a position array [x, y, z] with finite numbers.` };
        }

        keyframes.push({ time: keyframe.time, position: [...keyframe.position] });
    }

    keyframes.sort((left, right) => left.time - right.time);

    for (let index = 1; index < keyframes.length; index += 1) {
        if (keyframes[index].time === keyframes[index - 1].time) {
            return { ok: false, error: 'Keyframe times must be unique.' };
        }
    }

    return {
        ok: true,
        route: { keyframes },
        duration: keyframes[keyframes.length - 1].time,
    };
}

export function sampleRoute(route, time) {
    const keyframes = route.keyframes;
    const first = keyframes[0];
    const last = keyframes[keyframes.length - 1];

    if (time <= first.time) return [...first.position];
    if (time >= last.time) return [...last.position];

    let lower = 0;
    let upper = keyframes.length - 1;

    while (upper - lower > 1) {
        const middle = Math.floor((lower + upper) / 2);
        if (keyframes[middle].time <= time) lower = middle;
        else upper = middle;
    }

    const start = keyframes[lower];
    const end = keyframes[upper];
    const span = end.time - start.time;
    const alpha = span === 0 ? 0 : (time - start.time) / span;

    return start.position.map((component, axis) => component + (end.position[axis] - component) * alpha);
}

export function createTimeline(duration) {
    return { time: 0, duration, playing: false };
}

export function advanceTimeline(timeline, delta) {
    if (!timeline.playing || delta <= 0) return timeline.time;

    timeline.time = Math.min(timeline.duration, timeline.time + delta);

    if (timeline.time >= timeline.duration) {
        timeline.time = timeline.duration;
        timeline.playing = false;
    }

    return timeline.time;
}

export function routeToJSON(route) {
    return JSON.stringify({ keyframes: route.keyframes }, null, 2);
}
