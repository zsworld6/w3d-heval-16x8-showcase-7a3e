export const MAX_FRAME_DELTA = 0.25;

export function offsetAt(tube, elapsed) {
  return tube.initialOffset - tube.rate * elapsed;
}

export function beamOpacityAt(elapsed) {
  const phase = ((elapsed % 2) + 2) % 2;
  return phase < 1 ? 1 - phase : phase - 1;
}

export class FlowPlayback {
  constructor(data) {
    this.elapsed = 0;
    this.playing = false;
    this.direction = 1;
    this.speed = 1;
    this.setData(data);
    this.playing = data.playback.autoplay;
    this.direction = data.playback.direction;
    this.speed = data.playback.speed;
  }

  setData(data) {
    this.data = data;
    this.frameDuration = 1 / data.frameRate;
  }

  play() {
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  toggle() {
    this.playing = !this.playing;
  }

  step() {
    if (this.playing) return false;
    this.elapsed += this.direction * this.frameDuration;
    return true;
  }

  reset() {
    this.playing = false;
    this.elapsed = 0;
  }

  setDirection(direction) {
    this.direction = direction < 0 ? -1 : 1;
  }

  setSpeed(speed) {
    this.speed = speed;
  }

  advance(realDeltaSeconds) {
    if (!this.playing) return;
    const delta = Math.min(Math.max(realDeltaSeconds, 0), MAX_FRAME_DELTA);
    this.elapsed += delta * this.speed * this.direction;
  }

  get frame() {
    return Math.round(this.elapsed / this.frameDuration);
  }

  offsets() {
    return this.data.tubes.map((tube) => ({ id: tube.id, offset: offsetAt(tube, this.elapsed) }));
  }
}
