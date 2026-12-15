export const FRAME_SECONDS = 1 / 60;

export class FlowPlayer {
  constructor({ tubes, config, playing = true, direction = 'forward', speed = 1 }) {
    this.tubes = tubes;
    this.config = config;
    this.playing = playing;
    this.direction = direction === 'reverse' ? 'reverse' : 'forward';
    this.speed = Number.isFinite(speed) && speed > 0 ? speed : 1;
    this.elapsedSeconds = 0;
    this.flowTravel = 0;
    this.applyOffsets();
  }

  get directionSign() {
    return this.direction === 'reverse' ? 1 : -1;
  }

  applyOffsets() {
    this.tubes.forEach((tube) => {
      const entry = this.config.byId.get(tube.id);
      if (!entry) return;
      tube.texture.offset.x = entry.initialOffset + entry.rate * this.flowTravel;
    });
  }

  advance(deltaSeconds) {
    if (!this.playing || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return false;
    const timelineDelta = deltaSeconds * this.speed;
    this.elapsedSeconds += timelineDelta;
    this.flowTravel += timelineDelta * this.directionSign;
    this.applyOffsets();
    return true;
  }

  play() {
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  toggle() {
    this.playing = !this.playing;
    return this.playing;
  }

  step() {
    this.playing = false;
    this.elapsedSeconds += FRAME_SECONDS;
    this.flowTravel += FRAME_SECONDS * this.directionSign;
    this.applyOffsets();
  }

  reset() {
    this.playing = false;
    this.elapsedSeconds = 0;
    this.flowTravel = 0;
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

  reloadConfig(config) {
    this.config = config;
    this.applyOffsets();
  }

  getOffsets() {
    const offsets = {};
    this.tubes.forEach((tube) => {
      offsets[tube.id] = tube.texture.offset.x;
    });
    return offsets;
  }

  getState() {
    return {
      playing: this.playing,
      direction: this.direction,
      speed: this.speed,
      elapsedSeconds: this.elapsedSeconds,
      flowTravel: this.flowTravel,
      frameSeconds: FRAME_SECONDS,
      offsets: this.getOffsets(),
    };
  }
}
