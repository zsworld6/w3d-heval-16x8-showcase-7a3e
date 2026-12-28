import { planConfigAssignments } from './flowData.js';

export const DEFAULT_STEP_SECONDS = 1 / 60;

export class FlowPlayer {
  constructor({ tubes, stepSeconds = DEFAULT_STEP_SECONDS, initialPlaying = true, onChange = null }) {
    this.tubes = tubes;
    this.tubes.forEach((tube, index) => {
      tube.rate = typeof tube.rate === 'number' ? tube.rate : 0;
      tube.initialOffset = typeof tube.texture?.offset?.x === 'number' ? tube.texture.offset.x : 0;
      tube.offsetY = typeof tube.texture?.offset?.y === 'number' ? tube.texture.offset.y : 0;
      tube.index = index;
    });
    this.stepSeconds = stepSeconds;
    this.playing = Boolean(initialPlaying);
    this.direction = 'forward';
    this.speed = 1;
    this.signedFlowTime = 0;
    this.elapsedPlaybackTime = 0;
    this.revision = 0;
    this.onChange = onChange;
  }

  _emit(reason) {
    this.revision += 1;
    if (typeof this.onChange === 'function') {
      this.onChange(reason, this);
    }
  }

  applyOffsets() {
    for (const tube of this.tubes) {
      if (!tube.texture || !tube.texture.offset) continue;
      tube.texture.offset.x = tube.initialOffset - this.signedFlowTime * tube.rate;
      tube.texture.offset.y = tube.offsetY;
      if (tube.mesh && tube.mesh.userData) {
        tube.mesh.userData.flowRate = tube.rate;
        tube.mesh.userData.initialOffset = tube.initialOffset;
        tube.mesh.userData.flowOffset = tube.texture.offset.x;
      }
    }
  }

  applyConfig(rawConfig) {
    const assignments = planConfigAssignments(rawConfig, this.tubes);
    for (const assignment of assignments) {
      const tube = this.tubes[assignment.index];
      tube.rate = assignment.rate;
      tube.initialOffset = assignment.offset;
    }
    this.signedFlowTime = 0;
    this.elapsedPlaybackTime = 0;
    this.applyOffsets();
    this._emit('config');
    return true;
  }

  tick(deltaSeconds) {
    if (!this.playing || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
      return false;
    }
    const delta = deltaSeconds * this.speed;
    const sign = this.direction === 'forward' ? 1 : -1;
    this.signedFlowTime += sign * delta;
    this.elapsedPlaybackTime += delta;
    this.applyOffsets();
    return true;
  }

  play() {
    if (!this.playing) {
      this.playing = true;
      this._emit('play');
    }
    return this.playing;
  }

  pause() {
    if (this.playing) {
      this.playing = false;
      this._emit('pause');
    }
    return this.playing;
  }

  togglePlay() {
    return this.playing ? this.pause() : this.play();
  }

  step() {
    this.playing = false;
    const sign = this.direction === 'forward' ? 1 : -1;
    this.signedFlowTime += sign * this.stepSeconds;
    this.elapsedPlaybackTime += this.stepSeconds;
    this.applyOffsets();
    this._emit('step');
    return this.getState();
  }

  reset() {
    this.signedFlowTime = 0;
    this.elapsedPlaybackTime = 0;
    this.playing = false;
    this.applyOffsets();
    this._emit('reset');
    return this.getState();
  }

  setDirection(direction) {
    let normalized = null;
    if (direction === 1) normalized = 'forward';
    else if (direction === -1) normalized = 'reverse';
    else if (typeof direction === 'string') {
      const value = direction.trim().toLowerCase();
      if (value === 'forward' || value === 'fwd') normalized = 'forward';
      else if (value === 'reverse' || value === 'rev' || value === 'backward') normalized = 'reverse';
    }
    if (!normalized) {
      return false;
    }
    if (this.direction !== normalized) {
      this.direction = normalized;
      this._emit('direction');
    }
    return true;
  }

  setSpeed(value) {
    if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
      return false;
    }
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric) || numeric < 0) {
      return false;
    }
    if (this.speed !== numeric) {
      this.speed = numeric;
      this._emit('speed');
    }
    return true;
  }

  getState() {
    return {
      playing: this.playing,
      direction: this.direction,
      speed: this.speed,
      elapsedTime: this.elapsedPlaybackTime,
      signedFlowTime: this.signedFlowTime,
      stepSeconds: this.stepSeconds,
      offsets: this.tubes.map((tube) => tube.texture.offset.x),
      rates: this.tubes.map((tube) => tube.rate),
      initialOffsets: this.tubes.map((tube) => tube.initialOffset),
      tubeIds: this.tubes.map((tube) => tube.id),
      revision: this.revision,
    };
  }
}
