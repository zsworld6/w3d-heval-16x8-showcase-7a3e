export const FRAME_DURATION = 1 / 60;

export class FlowPlayer {
  constructor(tubes) {
    this.tubes = tubes;
    this.elapsedTime = 0;
    this.playing = false;
    this.direction = "forward";
    this.speed = 1;
    this.configured = false;
  }

  configure(configurations) {
    const byId = new Map(configurations.map((configuration) => [configuration.id, configuration]));
    for (const tube of this.tubes) {
      const configuration = byId.get(tube.id);
      tube.rate = configuration.rate;
      tube.initialOffset = configuration.initialOffset;
      tube.label = configuration.label;
      if (tube.mesh) {
        tube.mesh.userData.rate = configuration.rate;
        tube.mesh.userData.initialOffset = configuration.initialOffset;
      }
    }
    this.configured = true;
    this.applyOffsets();
  }

  applyOffsets() {
    for (const tube of this.tubes) {
      const rate = tube.rate || 0;
      const initialOffset = tube.initialOffset || 0;
      tube.texture.offset.x = initialOffset - this.elapsedTime * rate;
    }
  }

  play() {
    if (!this.configured) return;
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  togglePlayback() {
    if (this.playing) this.pause();
    else this.play();
  }

  reset() {
    this.playing = false;
    this.elapsedTime = 0;
    this.applyOffsets();
  }

  step() {
    if (this.playing || !this.configured) return false;
    this.advanceTime(FRAME_DURATION);
    return true;
  }

  advance(deltaSeconds) {
    if (!this.playing || !this.configured) return false;
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError("deltaSeconds must be a finite, non-negative number.");
    }
    this.advanceTime(deltaSeconds);
    return true;
  }

  advanceTime(deltaSeconds) {
    const direction = this.direction === "reverse" ? -1 : 1;
    this.elapsedTime += deltaSeconds * this.speed * direction;
    this.applyOffsets();
  }

  setDirection(direction) {
    if (direction !== "forward" && direction !== "reverse") {
      throw new RangeError("Direction must be forward or reverse.");
    }
    this.direction = direction;
  }

  setSpeed(speed) {
    if (!Number.isFinite(speed) || speed < 0.25 || speed > 3) {
      throw new RangeError("Speed must be between 0.25 and 3.");
    }
    this.speed = speed;
  }

  getSnapshot() {
    return {
      playing: this.playing,
      elapsedTime: this.elapsedTime,
      direction: this.direction,
      speed: this.speed,
      tubes: this.tubes.map((tube) => ({
        id: tube.id,
        label: tube.label,
        rate: tube.rate,
        initialOffset: tube.initialOffset,
        offset: tube.texture.offset.x,
      })),
    };
  }
}
