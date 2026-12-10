import { fetchFlowText, parseFlowData } from './data.js';

const DEFAULT_RATES = [1.32, 1.2, 1.14, 1.32, 1.2, 1.32, 1.2];
const DIRECTION_SIGN = { forward: -1, reverse: 1 };
const MIN_SPEED = 0.05;
const MAX_SPEED = 20;

export class FlowPlayer {
  constructor(tubes) {
    this.tubes = tubes;
    this.frameRate = 60;
    this.config = tubes.map((tube, index) => ({
      id: tube.id,
      zone: tube.zone,
      label: tube.label,
      rate: DEFAULT_RATES[index] ?? 1.2,
      initialOffset: 0,
    }));
    this.playing = false;
    this.direction = 'forward';
    this.speed = 1;
    this.elapsed = 0;
    this.playbackTime = 0;
    this.frames = 0;
    this.status = { kind: 'info', message: 'Loading flow-rates.json…' };
    this.anchor = null;
    this.setAnchor();
    this.applyOffsets();
  }

  get sign() {
    return DIRECTION_SIGN[this.direction];
  }

  get frameDuration() {
    return 1 / this.frameRate;
  }

  applyOffsets() {
    this.config.forEach((entry, index) => {
      this.tubes[index].texture.offset.x = entry.initialOffset + entry.rate * this.playbackTime;
    });
  }

  setStatus(kind, message) {
    this.status = { kind, message };
  }

  setAnchor(now = performance.now()) {
    this.anchor = {
      time: now,
      elapsed: this.elapsed,
      playbackTime: this.playbackTime,
      speed: this.speed,
      sign: this.sign,
    };
  }

  advance(now = performance.now()) {
    if (!this.playing) return;
    const delta = Math.max(0, (now - this.anchor.time) / 1000);
    this.elapsed = this.anchor.elapsed + delta * this.anchor.speed;
    this.playbackTime = this.anchor.playbackTime + delta * this.anchor.speed * this.anchor.sign;
    this.setAnchor(now);
    this.applyOffsets();
  }

  play() {
    this.setAnchor();
    this.playing = true;
    this.setStatus('ok', 'Playing');
  }

  pause() {
    this.advance();
    this.playing = false;
    this.setAnchor();
    this.setStatus('ok', 'Paused — offsets frozen');
  }

  togglePlay() {
    if (this.playing) this.pause();
    else this.play();
  }

  step() {
    this.advance();
    this.playing = false;
    const frame = this.frameDuration * this.speed;
    this.elapsed += frame;
    this.playbackTime += frame * this.sign;
    this.frames += 1;
    this.setAnchor();
    this.applyOffsets();
    this.setStatus('ok', `Stepped one frame (${(this.frameDuration * 1000).toFixed(1)} ms)`);
  }

  reset() {
    this.playing = false;
    this.elapsed = 0;
    this.playbackTime = 0;
    this.frames = 0;
    this.setAnchor();
    this.applyOffsets();
    this.setStatus('ok', 'Reset — initial offsets restored, paused');
  }

  setDirection(value) {
    const direction = String(value).toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(DIRECTION_SIGN, direction)) return false;
    this.advance();
    this.direction = direction;
    this.setAnchor();
    this.setStatus('ok', `Direction: ${direction}`);
    return true;
  }

  setSpeed(value) {
    const speed = Number(value);
    if (!Number.isFinite(speed) || speed <= 0) return false;
    this.advance();
    this.speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
    this.setAnchor();
    this.setStatus('ok', `Speed: ${this.speed.toFixed(2)}×`);
    return true;
  }

  async loadData({ startup = false } = {}) {
    let text;
    let parsed;
    try {
      text = await fetchFlowText();
      parsed = parseFlowData(text, this.tubes.map((tube) => tube.id), this.frameRate);
    } catch (error) {
      this.setStatus('error', `${startup ? 'Startup data rejected' : 'Reload rejected'}: ${error.message}`);
      return { ok: false, error: error.message };
    }

    this.frameRate = parsed.frameRate;
    this.config = parsed.tubes.map((entry, index) => ({
      ...entry,
      label: this.tubes[index].label,
      zone: this.tubes[index].zone,
    }));
    this.elapsed = 0;
    this.playbackTime = 0;
    this.frames = 0;
    this.setAnchor();
    this.applyOffsets();
    this.setStatus('ok', startup
      ? `Loaded ${this.config.length} tube rates from public/data/flow-rates.json`
      : `Reloaded ${this.config.length} tube rates`);
    return { ok: true, config: this.config };
  }

  getOffsets() {
    return this.tubes.map((tube) => tube.texture.offset.x);
  }

  getState() {
    return {
      playing: this.playing,
      paused: !this.playing,
      direction: this.direction,
      speed: this.speed,
      elapsed: this.elapsed,
      playbackTime: this.playbackTime,
      frames: this.frames,
      frameRate: this.frameRate,
      status: { ...this.status },
      offsets: this.getOffsets(),
      config: this.config.map((entry) => ({ ...entry })),
    };
  }
}
