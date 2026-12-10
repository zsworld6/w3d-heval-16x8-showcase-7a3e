import test from "node:test";
import assert from "node:assert/strict";
import { FlowPlayer, FRAME_DURATION } from "../playback.js";

function createPlayer() {
  const tubes = [
    { id: "one", texture: { offset: { x: 0 } } },
    { id: "two", texture: { offset: { x: 0 } } },
  ];
  const player = new FlowPlayer(tubes);
  player.configure([
    { id: "one", label: "One", rate: 1.2, initialOffset: 0.25 },
    { id: "two", label: "Two", rate: 0.6, initialOffset: 0.75 },
  ]);
  return player;
}

test("configuration applies initial offsets while paused", () => {
  const player = createPlayer();
  assert.equal(player.playing, false);
  assert.equal(player.tubes[0].texture.offset.x, 0.25);
  assert.equal(player.tubes[1].texture.offset.x, 0.75);
});

test("pause freezes time and offsets", () => {
  const player = createPlayer();
  player.play();
  player.advance(0.5);
  player.pause();
  const snapshot = player.getSnapshot();
  assert.equal(player.advance(1), false);
  assert.deepEqual(player.getSnapshot(), snapshot);
});

test("step does not advance while playing", () => {
  const player = createPlayer();
  player.play();
  const snapshot = player.getSnapshot();
  assert.equal(player.step(), false);
  assert.deepEqual(player.getSnapshot(), snapshot);
});

test("step advances exactly one deterministic frame while paused", () => {
  const player = createPlayer();
  assert.equal(player.step(), true);
  assert.equal(player.elapsedTime, FRAME_DURATION);
  assert.ok(Math.abs(player.tubes[0].texture.offset.x - (0.25 - 1.2 / 60)) < 1e-12);
  assert.ok(Math.abs(player.tubes[1].texture.offset.x - (0.75 - 0.6 / 60)) < 1e-12);
});

test("speed scales playback time without changing offsets immediately", () => {
  const player = createPlayer();
  player.setSpeed(2);
  assert.equal(player.tubes[0].texture.offset.x, 0.25);
  player.step();
  assert.equal(player.elapsedTime, 2 / 60);
  assert.ok(Math.abs(player.tubes[0].texture.offset.x - (0.25 - 2.4 / 60)) < 1e-12);
});

test("direction reversal continues from the current offset", () => {
  const player = createPlayer();
  player.step();
  const before = player.tubes[0].texture.offset.x;
  player.setDirection("reverse");
  assert.equal(player.tubes[0].texture.offset.x, before);
  player.step();
  assert.equal(player.elapsedTime, 0);
  assert.ok(Math.abs(player.tubes[0].texture.offset.x - 0.25) < 1e-12);
});

test("reset pauses and restores initial offsets without resetting controls", () => {
  const player = createPlayer();
  player.setSpeed(1.5);
  player.setDirection("reverse");
  player.play();
  player.advance(3);
  player.reset();
  assert.equal(player.playing, false);
  assert.equal(player.elapsedTime, 0);
  assert.equal(player.speed, 1.5);
  assert.equal(player.direction, "reverse");
  assert.equal(player.tubes[0].texture.offset.x, 0.25);
  assert.equal(player.tubes[1].texture.offset.x, 0.75);
});

test("valid reload changes configuration without changing transport state", () => {
  const player = createPlayer();
  player.play();
  player.advance(1);
  player.pause();
  player.setDirection("reverse");
  player.setSpeed(2);
  const elapsedTime = player.elapsedTime;
  player.configure([
    { id: "one", label: "New", rate: 2, initialOffset: 0.5 },
    { id: "two", label: "Two", rate: 0.6, initialOffset: 0.75 },
  ]);
  assert.equal(player.elapsedTime, elapsedTime);
  assert.equal(player.direction, "reverse");
  assert.equal(player.speed, 2);
  assert.equal(player.playing, false);
  assert.equal(player.tubes[0].texture.offset.x, 0.5 - elapsedTime * 2);
});
