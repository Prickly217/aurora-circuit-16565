import test from 'node:test';
import assert from 'node:assert/strict';
import { C, createRace, stepRace, followTrack, raceProgress, onRoad, angleDiff, railBounds } from '../reference/model.mjs';
import { course, PERIMETER, trackDistance } from '../reference/track.mjs';
const run=(s,u,n)=>{for(let i=0;i<n;i++)stepRace(s,typeof u==='function'?u(s):u);return s;};
test('V11 recovery uses a validated legal position, aligns forward, and never advances score',()=>{
  const s=createRace();
  run(s,{throttle:1,contactEnabled:true},60);
  const checkpoint=s.safeProgress;
  assert.ok(checkpoint>0);
  // Driver turns around, reduces his projected progress, then asks to recover.
  s.heading=Math.PI;s.speed=8;
  run(s,{contactEnabled:true},12);
  const before=raceProgress(s), elapsed=s.elapsed;
  const score=[s.nextGate,[...s.splits],[...s.lapTimes],s.bestLap];
  assert.ok(before<checkpoint);
  stepRace(s,{respawn:true,contactEnabled:true});
  assert.ok(onRoad(s.x,s.z));assert.equal(s.speed,0);
  assert.ok(Math.abs(angleDiff(s.heading,0))<1e-8);
  assert.ok(raceProgress(s)<=before+1e-8);
  assert.deepEqual([s.nextGate,s.splits,s.lapTimes,s.bestLap],score);
  assert.equal(s.elapsed,elapsed+C.step);
  assert.equal(s.respawnCooldown,C.respawnCooldown);
  assert.equal(s.respawnFlash,C.respawnFlash);
  assert.equal(s.spawnGrace,C.spawnGrace);
  assert.equal(s.respawnCount,1);
  // Held recovery cannot repeat after its cooldown; a fresh press can.
  run(s,{respawn:true,contactEnabled:true},360);
  assert.equal(s.respawnCount,1);assert.equal(s.respawnCooldown,0);
  stepRace(s,{contactEnabled:true});stepRace(s,{respawn:true,contactEnabled:true});
  assert.equal(s.respawnCount,2);assert.equal(s.respawnCooldown,5);
  console.log('V11 reverse recovery before/after',before,raceProgress(s),'cooldown',s.respawnCooldown);
});
test('V11 off-track recovery rolls back to last valid progress without awarding a gate',()=>{
  const q=PERIMETER/4,s=createRace();
  Object.assign(s,course(q+5),{nextGate:1,splits:[5],elapsed:6,rankProgress:q+5,safeProgress:q+4});
  const wrong=course(q+20,35);Object.assign(s,wrong,{offTrack:true,speed:8});
  assert.equal(raceProgress(s),q+5);
  stepRace(s,{respawn:true,contactEnabled:true});
  assert.ok(onRoad(s.x,s.z));assert.ok(Math.abs(raceProgress(s)-(q+4))<1e-8);
  const point=course(q+4);assert.ok(Math.abs(angleDiff(s.heading,point.normal+Math.PI/2))<1e-8);
  assert.equal(s.nextGate,1);assert.deepEqual(s.splits,[5]);assert.deepEqual(s.lapTimes,[]);
  assert.equal(s.elapsed,6+C.step);
  assert.ok(s.spawnGrace>0);
});
test('V11 live inner/outer walls reflect and reduce speed with visible contact state; ghost baseline unchanged',()=>{
  for(const [kind,heading] of [['inner',Math.PI/2],['outer',-Math.PI/2]]){
    const initial=railBounds(0,-26,heading);
    const z=-(kind==='inner'?initial.inner+.01:initial.outer-.01);
    const s=createRace();Object.assign(s,{z,heading,speed:8,elapsed:2,spawnGrace:0});
    stepRace(s,{contactEnabled:true,throttle:1});
    const bounds=railBounds(s.x,s.z,s.heading);
    assert.ok(Math.abs(trackDistance(s.x,s.z)-bounds[kind])<1e-8);
    assert.equal(s.contactKind,kind);assert.equal(s.contactCount,1);assert.ok(s.contactTime>0);
    assert.ok(s.contactIntensity>=0.2&&s.contactIntensity<=1);assert.ok(s.speed<4);
    assert.ok(Math.abs(angleDiff(s.heading,heading))>3);
    run(s,{contactEnabled:true},30);
    assert.equal(s.contactTime,0);assert.equal(s.contactKind,'');assert.equal(s.contactCount,1);
    console.log('V11 rail',kind,'reflected bearing',s.heading,'count',s.contactCount);
  }
  const ghost=createRace();Object.assign(ghost,{z:-railBounds(0,-26,Math.PI/2).inner-0.01,heading:Math.PI/2,speed:8});
  stepRace(ghost,{throttle:1});
  assert.ok(trackDistance(ghost.x,ghost.z)<railBounds(ghost.x,ghost.z,ghost.heading).inner);
  assert.equal(ghost.contactCount,0);
});
test('V11 rival bump only when a live player enters a new overlap, never alters prerecorded rival',()=>{
  const rival={x:4,z:-26,heading:0,speed:1},snapshot=structuredClone(rival);
  const s=createRace();
  Object.assign(s,{x:1.5,z:-26,speed:16,elapsed:2,spawnGrace:0});
  stepRace(s,{throttle:1,contactEnabled:true,rivals:[rival]});
  assert.equal(s.contactKind,'rival');assert.equal(s.contactCount,1);
  assert.ok(s.speed<16);assert.deepEqual(rival,snapshot);
  run(s,{contactEnabled:true,rivals:[rival]},40);
  assert.equal(s.contactCount,1);assert.deepEqual(rival,snapshot);
  const ghost=createRace();Object.assign(ghost,{x:1.5,z:-26,speed:16,elapsed:2,spawnGrace:0});
  stepRace(ghost,{throttle:1,rivals:[rival]});
  assert.equal(ghost.contactCount,0);assert.ok(ghost.speed>16);
  const launch=createRace();Object.assign(launch,{x:1.5,z:-26,speed:16});
  stepRace(launch,{throttle:1,contactEnabled:true,rivals:[rival]});
  assert.equal(launch.contactCount,0);
  // A rival already inside the collision radius at the time of reset is ignored.
  const overlap=createRace();Object.assign(overlap,{x:2,z:-26,speed:12,spawnGrace:0});
  stepRace(overlap,{throttle:1,contactEnabled:true,rivals:[rival]});
  assert.equal(overlap.contactCount,0);
});
test('V11 baseline three laps preserve scored sequence and a finished race is immutable including recovery/contact',()=>{
  const s=createRace();
  for(let i=0;i<6000&&!s.finished;i++)stepRace(s,{...followTrack(s,22),contactEnabled:true});
  assert.ok(s.finished);assert.equal(s.splits.length,12);assert.equal(s.contactCount,0);
  const frozen=structuredClone(s);
  run(s,{respawn:true,contactEnabled:true,rivals:[{x:s.x+0.5,z:s.z}]},200);
  assert.deepEqual(s,frozen);
});
