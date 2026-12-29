import { course, PERIMETER, trackDistance, spineX, HALF, BEND } from '../reference/track.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  C,
  createRace,
  stepRace,
  replayControl,
  followTrack,
  onRoad,
  angleDiff,
  scoredLaps,
  formatTime,
} from '../reference/model.mjs';

const step = (s, inp, ticks) => {
  for (let i = 0; i < ticks; i++) stepRace(s, inp);
  return s;
};
function crossing(g, dir, expected, rad = C.radius) {
  const s = createRace(),
    a = (g * Math.PI) / 2;
  Object.assign(s, {
    x: Math.cos(a) * (rad + (g % 2 === 0 ? HALF : 0)) + Math.sin(a) * dir * 0.05,
    z: Math.sin(a) * rad - Math.cos(a) * dir * 0.05,
    heading: a + (dir * Math.PI) / 2,
    speed: 15,
    nextGate: expected,
  });
  return stepRace(s, { throttle: 1 });
}
test('R1 bounded acceleration and active braking', () => {
  const s = createRace();
  step(s, { throttle: 1 }, 60);
  assert.ok(s.speed > 8);
  let speed = s.speed;
  step(s, { brake: 1 }, 20);
  assert.ok(s.speed < speed - 5);
  assert.ok(s.speed >= 0);
  const a = createRace();
  let peak = 0;
  for (let i = 0; i < 10000 && !a.finished; i++) {
    stepRace(a, followTrack(a, 23));
    peak = Math.max(peak, a.speed);
    assert.ok(a.speed <= C.maxSpeed);
  }
  assert.ok(a.finished);
  assert.ok(peak >= 22.9);
  const t = createRace();
  const h = t.heading;
  step(t, { steer: 1 }, 10);
  assert.ok(t.heading > h);
});
test('R2 off-road reduces speed; road reentry can accelerate', () => {
  let s = createRace();
  s.z = -C.radius - C.roadHalfWidth - 2;
  s.speed = 20;
  s.heading = 0;
  step(s, { throttle: 1 }, 70);
  assert.ok(s.offTrack);
  assert.ok(s.speed <= C.offSpeed);
  // Actual uninterrupted straight driving from the start must never escape the arena.
  const escape = createRace();
  let maxRadius = 0;
  for (let i = 0; i < 900; i++) {
    stepRace(escape, { throttle: 1 });
    const r = trackDistance(escape.x, escape.z);
    maxRadius = Math.max(maxRadius, r);
    assert.ok(r <= 36 + 1e-8);
  }
  assert.equal(C.worldRadius, 36);
  assert.ok(maxRadius >= 35.99);
  assert.ok(escape.offTrack);
  assert.ok(escape.speed <= C.offSpeed);
  // Recover with brake, rotate inward, then drive back. No manual position/state reset.
  step(escape, { brake: 1 }, 60);
  assert.equal(escape.speed, 0);
  const heading = Math.atan2(-escape.z, spineX(escape.x) - escape.x);
  for (let i = 0; i < 600 && Math.abs(angleDiff(heading, escape.heading)) > 0.015; i++) {
    stepRace(escape, { steer: Math.sign(angleDiff(heading, escape.heading)) });
  }
  assert.ok(Math.abs(angleDiff(heading, escape.heading)) < 0.015);
  let recovered = false;
  for (let i = 0; i < 300; i++) {
    stepRace(escape, { throttle: 1 });
    if (!escape.offTrack && escape.speed > 8.5) {
      recovered = true;
      break;
    }
  }
  assert.ok(recovered);
  console.log('R2 boundary and actual input recovery: max radius', maxRadius, 'road speed', escape.speed);
});
test('R3 forward expected gate only; reverse and offroad rejected', () => {
  assert.equal(crossing(0, 1, 0).nextGate, 1);
  let rev = crossing(0, -1, 0);
  assert.equal(rev.nextGate, 0);
  assert.equal(rev.rejectedReverse, 1);
  let off = crossing(0, 1, 0, C.radius + C.roadHalfWidth + 1);
  assert.equal(off.nextGate, 0);
  assert.equal(off.invalidCrossings, 1);
  let wrong = crossing(1, 1, 0);
  assert.equal(wrong.nextGate, 0);
  assert.equal(wrong.invalidCrossings, 1);
});
test('R4 four ordered gates count one lap; a skipped gate cannot count', () => {
  let s = createRace();
  for (let i = 0; i < 4; i++) {
    s = crossing(i, 1, s.nextGate);
    if (i < 3) assert.equal(s.nextGate, i + 1);
  }
  assert.equal(s.lapTimes.length, 1);
  let g = crossing(3, 1, 0);
  assert.equal(g.lapTimes.length, 0);
});
test('R5 complete 3 real laps following physics; min lap and freeze clock', () => {
  const s = createRace();
  let ticks = 0,
    seen = [0];
  while (!s.finished && ticks < 7200) {
    stepRace(s, followTrack(s, 20));
    ticks++;
    if (seen.at(-1) !== s.nextGate) seen.push(s.nextGate);
  }
  assert.ok(s.finished);
  assert.equal(s.lapTimes.length, 3);
  assert.equal(s.bestLap, Math.min(...s.lapTimes));
  assert.ok(Math.abs(s.lapTimes.reduce((a, b) => a + b, 0) - s.elapsed) < 1e-7);
  const binary = createRace();
  let steering = 0,
    offTicks = 0;
  for (let i = 0; i < 7200 && !binary.finished; i++) {
    if (i % 15 === 0) {
      const u = followTrack(binary, 23);
      steering = u.steer > 0.5 ? 1 : u.steer < -0.5 ? -1 : 0;
    }
    stepRace(binary, { throttle: 1, steer: steering });
    if (binary.offTrack) offTicks++;
  }
  assert.ok(binary.finished);
  assert.equal(binary.lapTimes.length, 3);
  assert.equal(offTicks, 0);
  assert.equal(binary.rejectedReverse, 0);
  assert.equal(binary.invalidCrossings, 0);
  console.log(
    'R5 binary keyboard-style inputs (250ms update interval):',
    binary.lapTimes,
    'off-track ticks:',
    offTicks
  );
  assert.equal(s.rejectedReverse, 0);
  assert.equal(s.invalidCrossings, 0);
  const elapsed = s.elapsed;
  step(s, { throttle: 1 }, 180);
  assert.equal(s.elapsed, elapsed);
  assert.equal(s.speed, 0);
  console.log(
    'Actual replay laps:',
    s.lapTimes,
    'total:',
    s.elapsed,
    'ticks:',
    ticks,
    'gate sequence:',
    seen.join(',')
  );
});
test('R6 prerecorded inputs produce identical complete ghost traces', () => {
  const fixture = JSON.parse(fs.readFileSync(new URL('../reference/ghost-input.json', import.meta.url)));
  assert.equal(fixture.stepHz, 60);
  const replay = () => {
    let s = createRace();
    for (const row of fixture.inputs) stepRace(s, replayControl(row));
    return s;
  };
  let a = replay(),
    b = replay();
  assert.deepEqual(a, b);
  assert.ok(a.finished);
  assert.equal(a.lapTimes.length, 3);
  console.log('Ghost replay:', a.lapTimes);
});
test('R7 reset to starting line and clears all current results', () => {
  let s = createRace();
  for (let i = 0; i < 180; i++) stepRace(s, followTrack(s));
  let a = createRace();
  assert.equal(a.x, 0);
  assert.equal(a.z, -C.radius);
  assert.equal(a.speed, 0);
  assert.equal(a.elapsed, 0);
  assert.deepEqual(a.lapTimes, []);
  assert.equal(a.bestLap, null);
  assert.equal(a.nextGate, 0);
  assert.ok(!a.finished);
  assert.ok(onRoad(a.x, a.z));
  assert.notDeepEqual(s, a);
});

test('R2 first off-road frame and inclusive road edges', () => {
  const s = createRace();
  assert.ok(onRoad(0, 21.6) && onRoad(0, 30.4));
  assert.ok(!onRoad(0, 21.59999) && !onRoad(0, 30.40001));
  for (let i = 0; i < 240 && !s.offTrack; i++) stepRace(s, { throttle: 1 });
  assert.equal(s.offTrack, true);
  assert.equal(s.speed, C.offSpeed);
  console.log('First off-road sample:', s.speed, 'units/s');
});
test('R3 exact segment intersections, edge cases and duplicate protection', () => {
  // At the midpoint of a diagonal sweep, the car crosses the gate while entering/leaving the lane.
  for (const [r, valid] of [
    [21.5999, false],
    [21.6, true],
    [30.4, true],
    [30.4001, false],
  ]) {
    const s = createRace();
    Object.assign(s, { x: HALF + r - 0.06, z: -0.06, heading: Math.PI / 4, speed: 18 });
    stepRace(s, { throttle: 1 });
    assert.equal(s.nextGate, Number(valid));
  }
  const s = createRace();
  Object.assign(s, { x: HALF + 26, z: -0.2, heading: Math.PI / 2, speed: 12 });
  stepRace(s, { throttle: C.drag / C.accel });
  assert.equal(s.nextGate, 1);
  stepRace(s, { throttle: 1 });
  assert.equal(s.splits.length, 1);
  assert.equal(s.invalidCrossings, 0);
  for (let i = 0; i < 4; i++) {
    assert.equal(crossing(i, -1, i).rejectedReverse, 1);
    assert.equal(crossing(i, 1, (i + 1) % 4).invalidCrossings, 1);
  }
});
test('R4/R5 twelve increasing clock splits; lap end equals fourth sector; finish remains immutable', () => {
  const s = createRace();
  for (let k = 0; k < 5000 && !s.finished; k++) stepRace(s, followTrack(s, 21));
  assert.equal(s.splits.length, 12);
  for (let i = 0; i < 12; i++) assert.ok(s.splits[i] > (s.splits[i - 1] || 0));
  for (let i = 1; i <= 3; i++)
    assert.ok(Math.abs(s.lapTimes.slice(0, i).reduce((a, b) => a + b, 0) - s.splits[4 * i - 1]) < 1e-8);
  const frozen = structuredClone(s);
  step(s, { throttle: 1, steer: -1 }, 360);
  assert.deepEqual(s, frozen);
  assert.deepEqual(createRace().splits, []);
});
test('R5 printed splits add up in milliseconds without touching the original race', () => {
  const cases = [
    [8.86176413, 7.78096154, 7.7808948],
    [8.000025, 8.00002, 8.000095],
    [9.9999996, 8.1125006, 7.1290033],
  ];
  for (const laps of cases) {
    const original = laps.slice(),
      shown = scoredLaps(laps);
    assert.deepEqual(laps, original);
    assert.ok(shown.every((v, i) => Math.abs(v - laps[i]) < 0.001001));
    assert.equal(formatTime(shown.reduce((a, b) => a + b, 0)), formatTime(laps.reduce((a, b) => a + b, 0)));
    assert.equal(Math.min(...shown), shown[laps.indexOf(Math.min(...laps))]);
  }
});
test('Stadium: tangent joins, exact lane width, envelope and equal quarter gates', () => {
  assert.equal(HALF, 26);
  assert.equal(BEND, 26);
  assert.deepEqual(
    [0, 1, 2, 3].map((k) => {
      const p = course((k * PERIMETER) / 4);
      return [p.x, p.z].map((x) => Math.round(x + 1e-12));
    }),
    [
      [0, -26],
      [52, 0],
      [0, 26],
      [-52, 0],
    ]
  );
  for (const gate of [HALF, PERIMETER / 2 - HALF, PERIMETER / 2 + HALF, PERIMETER - HALF]) {
    const a = course(gate - 0.001),
      b = course(gate + 0.001);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.00201);
    assert.ok(Math.abs(angleDiff(a.normal, b.normal)) < 0.00005);
  }
  for (let i = 0; i < 1000; i++) {
    const distance = (i * PERIMETER) / 1000;
    for (let r of [21.59, 21.6, 26, 30.4, 30.41, 36]) {
      const p = course(distance, r);
      assert.ok(Math.abs(trackDistance(p.x, p.z) - r) < 1e-8);
      assert.equal(onRoad(p.x, p.z), r >= 21.6 && r <= 30.4);
    }
  }
  for (let x = -26; x <= 26; x += 0.25) assert.equal(course(x).z, -26);
});
