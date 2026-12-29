// V13: record three deterministic drivers' INPUTS from the actual physics.
// A slower driver makes a brief initial steering error, the standard driver
// deliberately slides in one bend, and the expert follows tighter corrections.
import { writeFileSync } from 'node:fs';
import { createRace, followTrack, stepRace, raceProgress, replayControl } from '../reference/model.mjs';
const profiles=[
  {name:'standard', file:'ghost-input.json', pace:18.4, correction:0.035, period:7},
  {name:'easy', file:'ghost-easy-input.json', pace:14.9, correction:0.065, period:9},
  {name:'hard', file:'ghost-hard-input.json', pace:22.1, correction:0.017, period:5},
];
for (const profile of profiles) {
  const race=createRace(), inputs=[];
  let steer=0, throttle=0, brake=0, mistakeDone=false;
  let peakBoost=0, peakSlip=0, peakAcceleration=0, peakDeceleration=0, impacts=0, recovered=false;
  for(let i=0; !race.finished && i<7200; i++){
    const meters=raceProgress(race);
    const earlyMistake=profile.name==='easy' && !mistakeDone && race.contactCount===0 && i<125;
    if (!earlyMistake && profile.name==='easy' && race.contactCount>0) mistakeDone=true;
    const drifting=profile.name==='standard' && meters>39 && meters<46 && race.elapsed<5 && race.speed>8;
    const target=profile.pace+0.48*Math.sin(i*.017)+0.32*Math.sin(i*.003+profile.period);
    // Driver samples and holds steering briefly, with slight deterministic
    // over/under-corrections instead of locking to the centreline.
    if (i%profile.period===0 || earlyMistake || drifting || (race.contactKind && race.contactTime>.40)) {
      const desired=followTrack(race,target).steer+profile.correction*Math.sin(i*.082);
      steer=Math.max(-1,Math.min(1,Math.round(desired*40)/40));
    }
    if (earlyMistake) steer=-0.48;
    if (race.speed<target-.25) throttle=1;
    else if(race.speed>target+.55) throttle=0;
    brake=race.speed>target+1.6 ? .35 : 0;
    if (earlyMistake) {throttle=1;brake=0;}
    if (drifting) {throttle=.6;brake=0;}
    const key=[throttle,brake,+steer.toFixed(5),1,drifting?1:0,1];
    inputs.push(key);
    stepRace(race,replayControl(key));
    peakBoost=Math.max(peakBoost,race.boostIntensity);
    peakSlip=Math.max(peakSlip,Math.abs(race.driftSlip));
    peakAcceleration=Math.max(peakAcceleration,race.acceleration);
    peakDeceleration=Math.min(peakDeceleration,race.acceleration);
    impacts=race.contactCount;
    if (impacts>0 && race.speed>10 && race.contactTime===0) recovered=true;
    if (race.offTrack||race.invalidCrossings||race.rejectedReverse||race.respawnCount) throw Error('Illegal '+profile.name+' route at '+i+' '+JSON.stringify(race));
  }
  if(!race.finished||race.splits.length!==12) throw Error('Incomplete '+profile.name+' replay '+JSON.stringify(race));
  if(profile.name==='easy' && (!impacts||!recovered)) throw Error('Beginner needs genuine wall contact and recovery');
  if(profile.name==='standard' && peakSlip<.06) throw Error('Standard driver needs genuine drift');
  if(peakBoost<.9)throw Error('Missing true boost in '+profile.name);
  for(const dir of ['reference','starter','assets']){
    writeFileSync(new URL('../'+dir+'/'+profile.file,import.meta.url),
      JSON.stringify({stepHz:60,inputs})+'\n');
  }
  console.log(profile.name, 'samples',inputs.length, 'laps',race.lapTimes,'total',race.elapsed,
    'true telemetry',{peakBoost,peakSlip,peakAcceleration,peakDeceleration,impacts,recovered});
}
