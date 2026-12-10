export const FLOW_STEP_SECONDS = 1 / 60;

export class FlowPlayer {
  constructor({ onUpdate } = {}) {
    this.onUpdate = onUpdate;
    this.elapsed = 0;
    this.speed = 1;
    this.direction = 1;
    this.playing = false;
    this.lastTimestamp = null;
    this.tubes = [];
  }

  setTubes(tubes) {
    this.tubes = tubes.map((tube) => ({ ...tube }));
  }

  subscribe(listener) {
    this.onUpdate = listener;
  }

  get signedTime() {
    return this.elapsed * this.direction;
  }

  getOffset(tube) {
    const phase = tube.initialOffset + this.signedTime * tube.rate;
    return ((phase % 1) + 1) % 1;
  }

  emit() {
    if (this.onUpdate) this.onUpdate(this);
  }

  apply() {
    for (const tube of this.tubes) {
      if (tube.texture) tube.texture.offset.x = this.getOffset(tube);
    }
    this.emit();
  }

  setPlaying(playing) {
    this.playing = playing;
    this.lastTimestamp = null;
    if (!this.playing) this.apply();
  }

  toggle() {
    this.setPlaying(!this.playing);
  }

  advance(deltaSeconds) {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds === 0) return;
    this.elapsed = Math.max(0, this.elapsed + deltaSeconds);
    this.apply();
  }

  step() {
    if (this.playing) return;
    this.advance(FLOW_STEP_SECONDS * this.speed);
  }

  reset() {
    this.playing = false;
    this.lastTimestamp = null;
    this.elapsed = 0;
    this.apply();
  }

  setSpeed(speed) {
    this.speed = speed;
    this.emit();
  }

  setDirection(direction) {
    this.direction = direction;
    this.apply();
  }

  update(timestamp) {
    if (!this.playing) {
      this.lastTimestamp = null;
      return;
    }
    if (this.lastTimestamp === null) this.lastTimestamp = timestamp;
    const deltaSeconds = Math.min(Math.max((timestamp - this.lastTimestamp) / 1000, 0), 0.1);
    this.lastTimestamp = timestamp;
    if (deltaSeconds > 0) this.advance(deltaSeconds * this.speed);
  }

  dispose() {
    this.onUpdate = null;
  }
}
