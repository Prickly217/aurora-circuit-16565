import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {C, createRace, stepRace, railBounds, replayControl, onRoad, raceProgress} from '../reference/model.mjs';
import {trackDistance, course, PERIMETER} from '../reference/track.mjs';
// Verify the rectangle corners, not merely the radial centre of the car.
function hullWithinRails(s){
  const cos=Math.cos(s.heading),sin=Math.sin(s.heading);
  for(const dx of [-C.hullHalfLength,C.hullHalfLength]){
    for(const dz of [-C.hullHalfWidth,C.hullHalfWidth]){
      const r=trackDistance(s.x+cos*dx-sin*dz,s.z+sin*dx+cos*dz);
      assert.ok(r>=C.innerRail-1e-7&&r<=C.outerRail+1e-7,JSON.stringify({r,s}));
    }
  }
}
test('V13 orientation-aware body clearance across straight/bend joins and actual rail contact',()=>{
  for(let i=0;i<80;i++){
    const along=PERIMETER*i/80;
    for(const delta of [0,.25,.75,Math.PI/2,Math.PI]){
      const middle=course(along), heading=middle.normal+Math.PI/2+delta;
      const bounds=railBounds(middle.x,middle.z,heading);
      for(const radius of [bounds.inner,bounds.outer]){
        hullWithinRails({...course(along,radius),heading});
      }
    }
  }
  const s=createRace();
  for(let i=0;i<900;i++){
    const before=s.speed;stepRace(s,{throttle:1,contactEnabled:true});
    assert.equal(s.offTrack,false);assert.ok(onRoad(s.x,s.z));
    hullWithinRails(s);
    assert.ok(Math.abs(s.acceleration-(s.speed-before)/C.step)<1e-9);
  }
  assert.ok(s.contactCount>0);
  console.log('V13 full-throttle barrier stress impacts:',s.contactCount);
});
test('V13 wall reflection uses the actual inward radial normal; injected off-road recovery cannot award a gate',()=>{
  for(const [kind,along,delta] of [['outer',43,-Math.PI/2],['inner',90,Math.PI/2]]){
    const p=course(along), heading=p.normal+Math.PI/2+delta;
    const b=railBounds(p.x,p.z,heading);
    const radius=kind==='outer'?b.outer-.01:b.inner+.01;
    const start=course(along,radius),s=Object.assign(createRace(),start,{heading,speed:12});
    stepRace(s,{throttle:1,contactEnabled:true});
    assert.equal(s.contactKind,kind);assert.ok(s.speed<8);
    assert.ok(s.acceleration<0);hullWithinRails(s);
    const n=railBounds(s.x,s.z,s.heading),vx=Math.cos(s.heading),vz=Math.sin(s.heading);
    assert.ok((kind==='outer'?-1:1)*(vx*n.nx+vz*n.nz)>0,'outgoing velocity points into road');
  }
  const q=PERIMETER/4;
  const injected=Object.assign(createRace(),course(q-.01,33),{speed:20,heading:Math.PI/2,offTrack:true,rankProgress:q-1});
  stepRace(injected,{throttle:1,contactEnabled:true});
  assert.ok(onRoad(injected.x,injected.z)&&injected.speed<=C.offSpeed);
  assert.equal(injected.nextGate,0);assert.deepEqual(injected.splits,[]);
  hullWithinRails(injected);
});
test('V13 all three prerecorded tapes replay real controls, telemetry, beginner rail impact/recovery and standard slip',()=>{
  const files=['ghost-input.json','ghost-easy-input.json','ghost-hard-input.json'];
  const totals=[];
  for(const file of files){
    const fixture=JSON.parse(fs.readFileSync(new URL('../reference/'+file,import.meta.url),'utf8'));
    const s=createRace();let peakBoost=0,slip=0,impact=false,recovered=false,steers=new Set();
    for(const row of fixture.inputs){
      assert.equal(row.length,6);assert.equal(row[5],1);
      const u=replayControl(row),before=s.speed;steers.add(u.steer);
      assert.equal(u.contactEnabled,true);assert.ok(!Object.hasOwn(u,'x')&&!Object.hasOwn(u,'z'));
      stepRace(s,u);
      peakBoost=Math.max(peakBoost,s.boostIntensity);
      slip=Math.max(slip,Math.abs(s.driftSlip));
      if(s.contactKind==='inner'||s.contactKind==='outer')impact=true;
      if(impact&&s.contactTime===0&&s.speed>10)recovered=true;
      if(!s.finished)assert.ok(Math.abs(s.acceleration-(s.speed-before)/C.step)<1e-9);
      hullWithinRails(s);
      assert.ok(!s.offTrack&&!s.respawnCount);
    }
    assert.ok(s.finished&&s.lapTimes.length===3);assert.equal(s.splits.length,12);
    assert.equal(s.invalidCrossings,0);assert.equal(s.rejectedReverse,0);
    assert.ok(peakBoost>=.9&&steers.size>10);
    if(file==='ghost-easy-input.json')assert.ok(impact&&recovered);
    if(file==='ghost-input.json')assert.ok(slip>.06);
    totals.push(s.elapsed);
    console.log('V13 actual tape',file,s.elapsed,{peakBoost,slip,impact,recovered,steeringValues:steers.size});
  }
  assert.ok(totals[2]<totals[0]&&totals[0]<totals[1]);
});
