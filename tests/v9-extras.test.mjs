import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {C,createRace,stepRace,replayControl,followTrack,raceProgress,rankRacers} from '../reference/model.mjs';
import {trackDistance,course,PERIMETER} from '../reference/track.mjs';
const advance=(s,inp,n)=>{for(let i=0;i<n;i++)stepRace(s,typeof inp==='function'?inp(s):inp);return s;};
const control=s=>({...followTrack(s,23),throttle:1,brake:0,burstEnabled:true});
test('V10 fresh live throttle starts tapered launch; cooldown does not disable regular throttle',()=>{
  const a=createRace(),b=createRace(),c=createRace();
  stepRace(a,{throttle:1,burstEnabled:true});
  stepRace(b,{throttle:1});
  stepRace(c,{throttle:1,burstEnabled:false,boost:true});
  assert.equal(a.boostIntensity,1);assert.equal(a.boostTime,C.boostDuration);
  assert.equal(b.boostTime,0);assert.deepEqual(b,c);
  let previous=a.boostIntensity;
  for(let i=0;i<30;i++){
    stepRace(a,{throttle:1,burstEnabled:true});
    stepRace(b,{throttle:1});
    assert.ok(a.boostIntensity<=previous);previous=a.boostIntensity;
  }
  assert.ok(a.speed>b.speed+4);
  assert.ok(a.boostTime>0 && a.boostTime<C.boostDuration);
  const copy=structuredClone(a);assert.deepEqual(a,copy,'no wall-clock mutation between steps');
  stepRace(a,{burstEnabled:true});
  assert.equal(a.boostTime,0);assert.equal(a.boostIntensity,0);assert.equal(a.boostCooldown,C.boostCooldown);
  assert.equal(a.boostHeld,false);
  const speed=a.speed;
  stepRace(a,{throttle:1,burstEnabled:true});
  assert.ok(a.speed>speed);assert.equal(a.boostTime,0);assert.ok(a.boostCooldown>0);
  // Continuous held throttle through cooldown must not start a second launch.
  for(let i=0;i<310;i++){stepRace(a,control(a));assert.equal(a.boostTime,0);}
  assert.equal(a.boostCooldown,0);
  assert.equal(a.boostHeld,true);
  stepRace(a,{burstEnabled:true});assert.equal(a.boostHeld,false);
  assert.equal(a.offTrack,false);
  stepRace(a,control(a));assert.equal(a.boostTime,C.boostDuration);
  const fresh=createRace();
  assert.deepEqual([fresh.boostTime,fresh.boostIntensity,fresh.boostCooldown,fresh.boostHeld,fresh.drifting],[0,0,0,false,false]);
  console.log('V10 launch duration',C.boostDuration,'cooldown',C.boostCooldown);
});
test('V10 held launch expires, physically caps at 28 and never retriggers while held',()=>{
  const s=createRace();Object.assign(s,{x:-24,speed:C.maxSpeed});
  let peak=0,ended=false;
  for(let i=0;i<500;i++){
    stepRace(s,control(s));peak=Math.max(peak,s.speed);
    if(s.boostCooldown>0)ended=true;
    if(ended)assert.equal(s.boostTime,0);
    assert.ok(s.speed<=C.boostMaxSpeed);
  }
  assert.equal(peak,C.boostMaxSpeed);assert.equal(s.boostCooldown,0);
  assert.ok(s.speed<=C.maxSpeed);assert.equal(s.boostIntensity,0);
  console.log('V10 peak launch speed',peak);
});
test('V10 launch disabled by brake or off-track; active exit cancels and maintains original off-road cap',()=>{
  const s=createRace();
  stepRace(s,{throttle:1,brake:1,burstEnabled:true});assert.equal(s.boostTime,0);
  stepRace(s,{burstEnabled:true});
  s.z=-C.radius-C.roadHalfWidth-0.5;s.speed=20;
  stepRace(s,{throttle:1,burstEnabled:true});
  assert.ok(s.offTrack&&s.speed<=C.offSpeed);assert.equal(s.boostTime,0);
  const b=createRace();advance(b,{throttle:1,burstEnabled:true},600);
  assert.ok(b.offTrack&&b.speed<=C.offSpeed);
  assert.ok(trackDistance(b.x,b.z)<=C.worldRadius+1e-8);
  const c=createRace();stepRace(c,{throttle:1,burstEnabled:true});
  stepRace(c,{throttle:1,brake:1,burstEnabled:true});assert.equal(c.boostTime,0);assert.equal(c.boostCooldown,C.boostCooldown);
});
test('V10 deliberate handbrake drift yields signed inertial slip and recovers normal grip',()=>{
  const right=createRace(),left=createRace(),normal=createRace();
  for(const s of [right,left,normal])advance(s,{throttle:1},60);
  advance(right,{throttle:1,steer:1,drift:true},8);
  advance(left,{throttle:1,steer:-1,drift:true},8);
  advance(normal,{throttle:1,steer:1},8);
  assert.ok(right.drifting&&left.drifting);
  assert.ok(right.driftSlip<-.05 && left.driftSlip>.05);
  assert.ok(right.lateralSpeed<0 && left.lateralSpeed>0);
  assert.ok(normal.driftSlip===0 && normal.lateralSpeed===0 && !normal.drifting);
  assert.ok(right.heading>normal.heading);
  assert.ok(right.speed<normal.speed);
  assert.ok(right.z<normal.z);
  const slip=right.driftSlip;
  advance(right,{},45);
  assert.equal(right.drifting,false);
  assert.ok(Math.abs(right.driftSlip)<Math.abs(slip)*.1);
  assert.equal(right.lateralSpeed,0);
  console.log('V10 right handbrake slip (rad)',slip,'then',right.driftSlip);
});
test('V10 easy/medium/hard replays are independent, legal, reproducible and mirrored byte-for-byte',()=>{
  const names=['ghost-easy-input.json','ghost-input.json','ghost-hard-input.json'],times=[];
  for(const name of names){
    const bytes=fs.readFileSync(new URL('../reference/'+name,import.meta.url));
    for(const dir of ['assets','starter'])assert.deepEqual(fs.readFileSync(new URL('../'+dir+'/'+name,import.meta.url)),bytes);
    const data=JSON.parse(bytes);
    assert.equal(data.stepHz,60);
    const replay=()=>{
      const s=createRace();
      for(const row of data.inputs){
        stepRace(s,replayControl(row));
        assert.equal(s.offTrack,false);
      }
      assert.ok(s.finished);
      assert.equal(s.splits.length,12);
      assert.equal(s.invalidCrossings,0);
      assert.equal(s.rejectedReverse,0);
      return s;
    };
    const a=replay(),b=replay();
    assert.deepEqual(a,b);times.push(a.elapsed);
  }
  assert.ok(times[0]>times[1]+1 && times[1]>times[2]+1);
  console.log('V10 ghost pace easy/medium/hard seconds:',times);
});
test('V10 burst replay can still complete three physical laps with valid sectors and freeze',()=>{
  const s=createRace();let peak=0,activations=0;
  for(let i=0;i<7200&&!s.finished;i++){
    const u=followTrack(s,23),wasActive=s.boostTime>0;
    // Fresh throttle on a straight when ready. Ordinary controls remain valid.
    const burstEnabled=Math.abs(s.x)<8&&Math.abs(s.z)>25;
    stepRace(s,{...u,burstEnabled});
    if(!wasActive&&s.boostTime>0)activations++;
    peak=Math.max(peak,s.speed);
  }
  assert.ok(s.finished);assert.ok(activations>0);assert.equal(s.splits.length,12);
  assert.equal(s.invalidCrossings,0);assert.equal(s.rejectedReverse,0);
  const frozen=structuredClone(s);
  advance(s,{throttle:1,burstEnabled:true,drift:true,steer:1},360);
  assert.deepEqual(s,frozen);
  console.log('V10 burst-finish time',s.elapsed,'peak',peak,'activations',activations);
});
test('V10 stadium projection is accurate; reverse/shortcut cannot leap a credited sector',()=>{
  const q=PERIMETER/4;
  for(let k=0;k<12;k++){
    for(const t of [.01,.3,.7,.99]){
      const wanted=(k+t)*q,p=course(wanted);
      const state=Object.assign(createRace(),p,{nextGate:k%4,lapTimes:Array(Math.floor(k/4)).fill(10)});
      assert.ok(Math.abs(raceProgress(state)-wanted)<1e-7);
    }
  }
  const start=createRace();
  Object.assign(start,course(-2));assert.equal(raceProgress(start),0,'reverse over start');
  Object.assign(start,course(PERIMETER*.51));assert.equal(raceProgress(start),0,'skipped gate');
  const off=Object.assign(createRace(),course(q*.8,36),{offTrack:true,rankProgress:10});
  assert.equal(raceProgress(off),10,'off-track freezes last legal progress');
  const after=Object.assign(createRace(),course(q*.9),{nextGate:1});
  assert.equal(raceProgress(after),q,'reverse from the completed gate clamps to its earned section');
});
test('V10 rank uses credited metres before finish and stable time ordering after finish',()=>{
  const states=[.4,.7,.2,.4].map(t=>Object.assign(createRace(),course(t*PERIMETER/4)));
  assert.deepEqual(rankRacers(states).map(r=>[r.index,r.rank]),[[1,1],[0,2],[3,3],[2,4]]);
  assert.ok(Math.abs(rankRacers(states)[0].meters-rankRacers(states)[1].meters-PERIMETER*.3/4)<1e-8);
  states[0].finished=true;states[0].elapsed=42;
  states[2].finished=true;states[2].elapsed=39;
  assert.deepEqual(rankRacers(states).map(r=>r.index),[2,0,1,3]);
  assert.equal(rankRacers(states)[0].meters,3*PERIMETER);
});
