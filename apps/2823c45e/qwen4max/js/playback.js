export const FRAME_SECONDS = 1 / 60;

export class FlowPlayback {
  constructor(tubes) {
    this.tubes = tubes;
    this.config = new Map();
    this.playing = false;
    this.direction = 'forward';
    this.speed = 1;
    this.flowTime = 0;
    this.elapsed = 0;
  }

  configure(data) {
    this.config = new Map(data.tubes.map((tube) => [tube.id, tube]));
    this.flowTime = 0;
    this.elapsed = 0;
    this.applyOffsets();
  }

  get directionSign() {
    return this.direction === 'forward' ? 1 : -1;
  }

  advance(seconds) {
    const scaled = seconds * this.speed;
    this.elapsed += scaled;
    this.flowTime += this.directionSign * scaled;
    this.applyOffsets();
  }

  update(deltaSeconds) {
    if (this.playing) {
      this.advance(deltaSeconds);
    }
  }

  step() {
    if (!this.playing) {
      this.advance(FRAME_SECONDS);
    }
  }

  play() {
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  reset() {
    this.playing = false;
    this.flowTime = 0;
    this.elapsed = 0;
    this.applyOffsets();
  }

  setDirection(direction) {
    if (direction === 'forward' || direction === 'reverse') {
      this.direction = direction;
    }
  }

  setSpeed(speed) {
    if (Number.isFinite(speed) && speed > 0) {
      this.speed = speed;
    }
  }

  offsetFor(id) {
    const tube = this.config.get(id);
    if (!tube) {
      return 0;
    }
    return tube.initialOffset - tube.rate * this.flowTime;
  }

  applyOffsets() {
    for (const [id, texture] of this.tubes) {
      texture.offset.x = this.offsetFor(id);
    }
  }
}
