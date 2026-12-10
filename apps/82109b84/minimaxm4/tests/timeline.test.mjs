// Run with: node --test tests/timeline.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { TIMELINE, createTimeline, formatTime, isUnfinishedNumber, parseTimeInput, quantizeTime } from '../js/timeline.js';
import { PLANETS, orbitAngle, spinAngle } from '../js/planets.js';

test('starts paused at the start of the timeline', () => {
  const timeline = createTimeline();
  assert.deepEqual([timeline.time, timeline.playing, timeline.speed], [TIMELINE.start, false, TIMELINE.defaultSpeed]);
});

test('accepts numeric times inside the timeline and rejects everything else', () => {
  assert.deepEqual(parseTimeInput('42'), { ok: true, value: 42 });
  assert.deepEqual(parseTimeInput(' 42.5 '), { ok: true, value: 42.5 });
  assert.deepEqual(parseTimeInput(String(TIMELINE.end)), { ok: true, value: TIMELINE.end });
  assert.equal(parseTimeInput('').reason, 'blank');
  assert.equal(parseTimeInput('   ').reason, 'blank');
  assert.equal(parseTimeInput('abc').reason, 'not-a-number');
  assert.equal(parseTimeInput('12abc').reason, 'not-a-number');
  assert.equal(parseTimeInput('NaN').reason, 'not-a-number');
  assert.equal(parseTimeInput('-1').reason, 'out-of-range');
  assert.equal(parseTimeInput(String(TIMELINE.end + 0.5)).reason, 'out-of-range');
});

test('recognises numbers that are still being typed', () => {
  for (const text of ['-', '+', '.', '-.', '1e', '1e-', '1.5e-']) assert.equal(isUnfinishedNumber(text), true, text);
  for (const text of ['', '5', '5.', '.5', '1e5', 'abc', '1.2.3', '.e', 'e', '0x1']) assert.equal(isUnfinishedNumber(text), false, text);
});

test('times snap to the grid and round-trip through their formatted text', () => {
  for (const time of [0, 0.001, 37.412, 61.25, TIMELINE.end]) {
    assert.equal(parseFloat(formatTime(quantizeTime(time))), quantizeTime(time));
  }
  assert.equal(quantizeTime(-5), TIMELINE.start);
  assert.equal(quantizeTime(1e9), TIMELINE.end);
});

test('seeking clamps to the timeline and leaves playback state alone', () => {
  const timeline = createTimeline();
  timeline.seek(50);
  timeline.play();
  timeline.seek(1e9);
  assert.equal(timeline.time, TIMELINE.end);
  assert.equal(timeline.playing, true);
});

test('stepping pauses, moves by a fixed increment and clamps at both ends', () => {
  const timeline = createTimeline();
  timeline.seek(10);
  timeline.step(1);
  assert.equal(timeline.time, 10 + TIMELINE.step);
  timeline.step(-1);
  timeline.step(-1);
  assert.equal(timeline.time, 10 - TIMELINE.step);

  timeline.seek(TIMELINE.start);
  timeline.step(-1);
  assert.equal(timeline.time, TIMELINE.start);

  timeline.seek(TIMELINE.end);
  timeline.step(1);
  assert.equal(timeline.time, TIMELINE.end);
});

test('playing advances by the selected speed and stops at the end', () => {
  const timeline = createTimeline();
  timeline.setSpeed(4);
  timeline.play();
  timeline.advance(0.5);
  assert.equal(timeline.time, 2);
  assert.equal(timeline.playing, true);

  timeline.advance(1000);
  assert.equal(timeline.time, TIMELINE.end);
  assert.equal(timeline.playing, false);
  assert.equal(timeline.play(), false, 'play at the end must not restart');
});

test('reset pauses and restores the start time and default speed', () => {
  const timeline = createTimeline();
  timeline.setSpeed(8);
  timeline.seek(77);
  timeline.play();
  timeline.advance(1);
  timeline.reset();
  assert.deepEqual([timeline.time, timeline.playing, timeline.speed], [TIMELINE.start, false, TIMELINE.defaultSpeed]);
});

test('the same time always yields the same planet transforms', () => {
  const transformsAt = (time) =>
    PLANETS.map((planet) => {
      const angle = orbitAngle(planet, time);
      return [Math.cos(angle) * planet.orbitRadius, Math.sin(angle) * planet.orbitRadius, spinAngle(planet, time)];
    });

  const direct = transformsAt(61.25);

  const timeline = createTimeline();
  timeline.seek(61.25);
  timeline.play();
  timeline.advance(3.7);
  timeline.step(-1);
  timeline.seek(61.25);
  assert.deepEqual(transformsAt(timeline.time), direct);
});
