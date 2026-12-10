export function validateRoute(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Route must be an object with a "keyframes" array.');
    const keyframes = data.keyframes;
    if (!Array.isArray(keyframes) || keyframes.length < 1) throw new Error('"keyframes" must be a non-empty array.');
    const out = [];
    keyframes.forEach((kf, i) => {
        if (!kf || typeof kf !== 'object') throw new Error(`Keyframe ${i} must be an object.`);
        const t = kf.time;
        if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) throw new Error(`Keyframe ${i}: "time" must be a finite number >= 0.`);
        const p = kf.position;
        if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) {
            throw new Error(`Keyframe ${i}: "position" must be an array of 3 finite numbers.`);
        }
        if (i > 0 && t <= out[i - 1].time) throw new Error(`Keyframe ${i}: times must be strictly increasing.`);
        out.push({ time: t, position: [p[0], p[1], p[2]] });
    });
    return { keyframes: out };
}

export function routeDuration(route) {
    return route.keyframes[route.keyframes.length - 1].time;
}

export function sampleRoute(route, time) {
    const kfs = route.keyframes;
    if (time <= kfs[0].time) return kfs[0].position.slice();
    const last = kfs[kfs.length - 1];
    if (time >= last.time) return last.position.slice();
    for (let i = 0; i < kfs.length - 1; i++) {
        const a = kfs[i];
        const b = kfs[i + 1];
        if (time >= a.time && time <= b.time) {
            const f = (time - a.time) / (b.time - a.time);
            return [0, 1, 2].map((k) => a.position[k] + (b.position[k] - a.position[k]) * f);
        }
    }
    return last.position.slice();
}

export const DEMO_ROUTES = {
    'demo-cube': {
        keyframes: [
            { time: 0, position: [-2, 0.5, 0] },
            { time: 2, position: [2, 0.5, 0] },
            { time: 4, position: [2, 0.5, 2] },
            { time: 6, position: [-2, 0.5, 0] },
        ],
    },
    'demo-pyramid': {
        keyframes: [
            { time: 0, position: [0, 0.5, -2] },
            { time: 1.5, position: [0, 2, -2] },
            { time: 3, position: [1.5, 0.5, -1] },
        ],
    },
};
