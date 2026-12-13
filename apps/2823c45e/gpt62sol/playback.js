export const STEP_SECONDS = 1 / 60;

export function validateFlowData(payload, linkIds) {
  const entries = payload?.tubes;
  if (!Array.isArray(entries) || entries.length !== linkIds.length) {
    throw new Error(`Expected ${linkIds.length} tube records`);
  }

  const tubes = new Map();
  for (const entry of entries) {
    const { id, rate, initialOffset } = entry ?? {};
    if (!linkIds.includes(id) || tubes.has(id)) throw new Error('Unknown or duplicate tube ID');
    if (!Number.isFinite(rate) || rate < 0 || rate > 1000 || !Number.isFinite(initialOffset)) {
      throw new Error(`Invalid rate or offset for ${id}`);
    }
    tubes.set(id, { rate, initialOffset });
  }
  return tubes;
}

export class Playback {
  playing = false;
  direction = 1;
  speed = 1;
  elapsed = 0;
  flowTime = 0;
  anchor = 0;

  sample(now) {
    const delta = this.playing ? Math.max(0, now - this.anchor) * this.speed / 1000 : 0;
    return { elapsed: this.elapsed + delta, flowTime: this.flowTime + delta * this.direction };
  }

  commit(now) {
    Object.assign(this, this.sample(now));
    this.anchor = now;
  }

  toggle(now) {
    this.commit(now);
    this.playing = !this.playing;
  }

  step() {
    if (this.playing) return;
    const delta = STEP_SECONDS * this.speed;
    this.elapsed += delta;
    this.flowTime += delta * this.direction;
  }

  setDirection(direction, now) {
    this.commit(now);
    this.direction = direction;
  }

  setSpeed(speed, now) {
    this.commit(now);
    this.speed = speed;
  }

  restart(now, playing = false) {
    this.elapsed = 0;
    this.flowTime = 0;
    this.anchor = now;
    this.playing = playing;
  }
}
