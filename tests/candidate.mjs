// Standalone model checks for a learner's project. No reference solution imports.
// Usage: node tests/candidate.mjs ./starter  (then run against the completed work).
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const folder = resolve(process.argv[2] || 'reference');
const { C, createRace, stepRace, replayControl, railBounds } = await import(pathToFileURL(join(folder, 'model.mjs')));
const tape = JSON.parse(readFileSync(new URL('../assets/ghost-input.json', import.meta.url), 'utf8'));
const drive = (s, n, i) => {
  for (let j = 0; j < n; j++) stepRace(s, i, 1 / 60);
  return s;
};
function run() {
  const s = createRace(),
    order = [];
  for (const row of tape.inputs) {
    const before = s.nextGate;
    stepRace(s, replayControl(row), 1 / 60);
    if (s.nextGate !== before) order.push(s.nextGate);
  }
  return { s, order };
}
const checks = [
  [
    'R1',
    'acceleration, steering, braking, drag',
    () => {
      const s = drive(createRace(), 45, { throttle: 1 });
      assert.ok(s.speed > 0 && s.speed <= 23);
      const speed = s.speed,
        h = s.heading;
      drive(s, 5, { steer: 1 });
      assert.ok(s.heading > h && s.speed < speed);
      drive(s, 30, { brake: 1 });
      assert.equal(s.speed, 0);
    },
  ],
  [
    'R2',
    'physical rail clearance/bounce and legacy off-road recovery',
    () => {
      const live=createRace();
      let impacted=false;
      for(let j=0;j<900;j++){
        drive(live,1,{throttle:1,contactEnabled:true});
        const bounds=railBounds(live.x,live.z,live.heading),r=Math.hypot(Math.max(0,Math.abs(live.x)-26),live.z);
        assert.ok(r>=bounds.inner-1e-8&&r<=bounds.outer+1e-8);
        if(live.contactCount>0)impacted=true;
      }
      assert.ok(impacted);
      const invalid=createRace();Object.assign(invalid,{z:-35,speed:20});
      drive(invalid,1,{throttle:1,contactEnabled:true});
      assert.ok(Math.abs(invalid.z)<=C.outerBarrier+1e-8 && invalid.speed<=C.offSpeed);
      assert.equal(invalid.nextGate,0);
      const s = createRace();
      let left = false;
      for (let j = 0; j < 900; j++) {
        drive(s, 1, { throttle: 1 });
        const r = Math.hypot(Math.max(0, Math.abs(s.x) - 26), s.z);
        assert.ok(r <= 36 + 1e-8);
        if (Math.abs(r - 26) > 4.4 + 1e-9) {
          left = true;
          assert.ok(s.offTrack && s.speed <= 8);
        }
      }
      assert.ok(left);
    },
  ],
  [
    'R3',
    'expected forward, reverse, wrong gate, off road',
    () => {
      function at(direction, r, next) {
        const s = createRace();
        Object.assign(s, {
          x: 26 + r,
          z: -direction * 0.05,
          heading: (direction * Math.PI) / 2,
          speed: 7,
          nextGate: next,
        });
        return drive(s, 1, { throttle: 1 }).nextGate;
      }
      assert.deepEqual([at(1, 26, 0), at(-1, 26, 0), at(1, 26, 1), at(1, 32, 0)], [1, 0, 1, 0]);
    },
  ],
  [
    'R4',
    '12 ordered crossings, exactly three laps',
    () => {
      const { s, order } = run();
      assert.deepEqual(order, [1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0]);
      assert.ok(s.finished && s.lapTimes.length === 3);
    },
  ],
  [
    'R5',
    'lap totals, best time, finish freeze',
    () => {
      const { s } = run();
      assert.equal(s.lapTimes.length, 3);
      assert.ok(s.lapTimes.every((t) => t > 0));
      assert.equal(s.bestLap, Math.min(...s.lapTimes));
      assert.ok(Math.abs(s.lapTimes.reduce((a, b) => a + b, 0) - s.elapsed) < 1e-6);
      const copy = structuredClone(s);
      drive(s, 90, { throttle: 1 });
      assert.deepEqual(s, copy);
      assert.equal(s.speed, 0);
    },
  ],
  [
    'R6',
    'deterministic 60Hz recording, separate state',
    () => {
      const a = run(),
        b = run();
      assert.equal(tape.stepHz, 60);
      assert.ok(a.s.finished);
      assert.deepEqual(a, b);
      assert.notEqual(a.s, b.s);
      assert.notEqual(a.s.lapTimes, b.s.lapTimes);
    },
  ],
  [
    'R7',
    'fresh state after a race',
    () => {
      const old = run().s,
        s = createRace();
      assert.notDeepEqual(old, s);
      assert.deepEqual(
        [s.x, s.z, s.speed, s.elapsed, s.nextGate, s.lapTimes, s.bestLap, s.finished],
        [0, -26, 0, 0, 0, [], null, false]
      );
    },
  ],
];
let count = 0;
for (const [id, title, fn] of checks) {
  try {
    fn();
    count++;
    console.log('PASS', id, title);
  } catch (err) {
    console.log('FAIL', id, title, '-', err.message.split('\n')[0]);
  }
}
console.log(
  'Model checks: ' +
    count +
    '/' +
    checks.length +
    '. UI, independent loading, audio and real input require separate inspection.'
);
if (count !== checks.length) process.exitCode = 1;
