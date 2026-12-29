import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRace, stepRace, replayControl, finalStandings } from '../reference/model.mjs';
import { finalStandings as starterStandings } from '../starter/model.mjs';
const fixtures=['ghost-input.json','ghost-easy-input.json','ghost-hard-input.json'];
function replayTotals(){
  return fixtures.map(file=>{
    const data=JSON.parse(fs.readFileSync(new URL('../reference/'+file,import.meta.url),'utf8'));
    const race=createRace();
    for(const row of data.inputs)stepRace(race,replayControl(row));
    assert.ok(race.finished);assert.equal(race.splits.length,12);
    assert.equal(race.invalidCrossings,0);assert.equal(race.rejectedReverse,0);
    return race.elapsed;
  });
}
test('V12 final standings rank actual finished standard/easy/hard recordings with hypothetical player victory/defeat',()=>{
  const times=replayTotals();
  const copy=times.slice();
  assert.ok(times[2]<times[0]&&times[0]<times[1]);
  const winner=finalStandings(times[2]-.001,times);
  assert.deepEqual(winner.map(r=>r.index),[0,3,1,2]);
  assert.deepEqual(winner.map(r=>r.rank),[1,2,3,4]);
  assert.equal(winner[0].recorded,false);assert.ok(winner.slice(1).every(r=>r.recorded));
  assert.deepEqual(winner.slice(1).map(r=>r.time),[times[2],times[0],times[1]]);
  const last=finalStandings(times[1]+.001,times);
  assert.deepEqual(last.map(r=>r.index),[3,1,2,0]);
  assert.equal(last[3].rank,4);
  assert.deepEqual(times,copy,'pure helper may not mutate incoming replay totals');
  console.log('V12 actual prerecorded finish times (standard/easy/hard)',times);
});
test('V12 ties are stable by racer index; unavailable totals remain null',()=>{
  assert.deepEqual(finalStandings(40,[40,50,40]).map(r=>[r.index,r.time,r.rank,r.recorded]),[
    [0,40,1,false],[1,40,2,true],[3,40,3,true],[2,50,4,true],
  ]);
  const mixed=finalStandings(0,[NaN,45,Infinity]);
  assert.deepEqual(mixed.map(r=>[r.index,r.time,r.rank,r.recorded]),[
    [2,45,1,true],[0,null,2,false],[1,null,3,false],[3,null,4,false],
  ]);
  assert.deepEqual(starterStandings(null,undefined),[
    {index:0,time:null,recorded:false,rank:1},{index:1,time:null,recorded:false,rank:2},
    {index:2,time:null,recorded:false,rank:3},{index:3,time:null,recorded:false,rank:4},
  ]);
  assert.deepEqual(finalStandings('42',[-1,42,null]),starterStandings('42',[-1,42,null]));
});
