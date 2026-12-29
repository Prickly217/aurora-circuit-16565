/* Original procedural engine and road feedback. No recordings, music or network. */
export function createRaceAudio() {
  let ctx=null,master=null,analyser=null,noise=null,engine=null,cue=null,impact=null;
  let requested=true,enabled=false,focused=true,active=false,targetHz=32,serial=0;
  let gear=1,shiftUntil=0,brakeActive=false,roadLevel=0,epoch=0;
  let boostActive=false,boostIntensity=0,driftActive=false,boostUntil=0;
  let lastCollisionAt=-Infinity,collisionIntensity=0;
  const allowed=()=>Boolean(requested&&enabled&&focused&&ctx&&ctx.state==='running');
  const now=()=>ctx.currentTime,clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  function silence(){
    if(!master)return;
    master.gain.cancelScheduledValues(now());master.gain.value=0;
  }
  function gainOn(){
    if(!master)return;
    master.gain.cancelScheduledValues(now());
    master.gain.setTargetAtTime(.72,now(),.025);
  }
  function stopEngine(){
    if(!engine)return;
    const old=engine;engine=null;
    for(const n of old.sources){try{n.stop();}catch{}try{n.disconnect();}catch{}}
    for(const n of old.filters){try{n.disconnect();}catch{}}
  }
  function stopCue(){
    if(!cue)return;
    const old=cue;cue=null;try{old.source.stop();}catch{}try{old.source.disconnect();}catch{}
    try{old.filter.disconnect();old.env.disconnect();}catch{}
  }
  function stopImpact(){
    if(!impact)return;
    const old=impact;impact=null;
    try{old.source.stop();}catch{}
    try{old.source.disconnect();}catch{}
    for(const n of old.nodes){try{n.disconnect();}catch{}}
  }
  function cut(){silence();stopEngine();stopCue();stopImpact();}
  function initialize(){
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Audio)return false;
    ctx=new Audio();
    master=ctx.createGain();master.gain.value=0;
    // Gentle limiting prevents clipping when engine, tyres and cue overlap.
    const compressor=ctx.createDynamicsCompressor();
    compressor.threshold.value=-12;compressor.knee.value=12;compressor.ratio.value=4;
    compressor.attack.value=.004;compressor.release.value=.15;
    analyser=ctx.createAnalyser();analyser.fftSize=1024;
    master.connect(compressor);compressor.connect(analyser);analyser.connect(ctx.destination);
    noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);
    const d=noise.getChannelData(0);let seed=0x2174ab;
    for(let i=0;i<d.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      d[i]=(seed/4294967296)*2-1;
    }
    return true;
  }
  const param=(p,v,delay=.07)=>p.setTargetAtTime(v,now(),delay);
  function startEngine(){
    if(!allowed()||!active||engine)return;
    gainOn();
    const combustion=ctx.createOscillator(),exhaust=ctx.createOscillator();
    // A short, uneven multi-cylinder pulse spectrum: substantial low-mid
    // harmonics keep the motor audible on small speakers without a whistle.
    combustion.setPeriodicWave(ctx.createPeriodicWave(
      new Float32Array([0,0,.26,.08,.63,-.13,.21,.1,.2,.04,.11,.02,.07]),
      new Float32Array([0,.36,-.08,.19,.11,.09,-.04,.07,.02,.045,-.02,.03,.01])
    ));
    combustion.frequency.value=targetHz;
    exhaust.type='triangle';exhaust.frequency.value=targetHz;
    const body=ctx.createBiquadFilter(),exhaustFilter=ctx.createBiquadFilter(),
      rasp=ctx.createBiquadFilter(),tyreFilter=ctx.createBiquadFilter(),tyreCut=ctx.createBiquadFilter(),
      boostFilter=ctx.createBiquadFilter();
    body.type='lowpass';body.frequency.value=680;body.Q.value=.62;
    exhaustFilter.type='lowpass';exhaustFilter.frequency.value=360;
    rasp.type='bandpass';rasp.frequency.value=480;rasp.Q.value=.72;
    tyreFilter.type='highpass';tyreFilter.frequency.value=740;
    tyreCut.type='lowpass';tyreCut.frequency.value=2800;
    boostFilter.type='bandpass';boostFilter.frequency.value=820;boostFilter.Q.value=.68;
    const air=ctx.createBufferSource(),tyres=ctx.createBufferSource();
    air.buffer=noise;air.loop=true;tyres.buffer=noise;tyres.loop=true;
    const motorGain=ctx.createGain(),exhaustGain=ctx.createGain(),raspGain=ctx.createGain(),
      tyreGain=ctx.createGain(),boostGain=ctx.createGain(),mix=ctx.createGain();
    motorGain.gain.value=.36;exhaustGain.gain.value=.15;raspGain.gain.value=.11;
    tyreGain.gain.value=0;boostGain.gain.value=0;mix.gain.value=0;param(mix.gain,.55,.055);
    combustion.connect(body);body.connect(motorGain);motorGain.connect(mix);
    exhaust.connect(exhaustFilter);exhaustFilter.connect(exhaustGain);exhaustGain.connect(mix);
    air.connect(rasp);rasp.connect(raspGain);raspGain.connect(mix);
    air.connect(boostFilter);boostFilter.connect(boostGain);boostGain.connect(master);
    tyres.connect(tyreFilter);tyreFilter.connect(tyreCut);tyreCut.connect(tyreGain);tyreGain.connect(master);
    mix.connect(master);
    combustion.start();exhaust.start();air.start();tyres.start(0,1.25);
    engine={sources:[combustion,exhaust,air,tyres],
      filters:[body,exhaustFilter,rasp,tyreFilter,tyreCut,boostFilter,motorGain,exhaustGain,raspGain,tyreGain,boostGain,mix],
      combustion,exhaust,body,exhaustFilter,rasp,raspGain,tyreFilter,tyreCut,tyreGain,boostFilter,boostGain,mix,id:++serial};
  }
  function update(speed,throttle=0,brake=0,steer=0,offTrack=false,boost=false,drift=false){
    speed=clamp(Number(speed)||0,0,28);
    throttle=clamp(throttle,0,1);brake=clamp(brake,0,1);
    const next=speed>21?4:speed>14?3:speed>7.5?2:1;
    // Hysteresis stops rapid repeated shifts near a threshold.
    if(next>gear || (next<gear && speed<([0,7.5,14,21][gear-1]-1.1))){
      gear=next;if(engine)shiftUntil=now()+.15;
    }
    // Numeric boost intensity comes from the same decaying gameplay envelope.
    // Boolean callers remain compatible: true = full, false = no boost.
    boostIntensity=clamp(Number(boost)||0,0,1);
    const nextBoost=boostIntensity>.001,nextDrift=Boolean(drift)&&speed>6;
    if(nextBoost&&!boostActive&&engine&&allowed())boostUntil=now()+.30;
    if(!nextBoost)boostUntil=0;
    boostActive=nextBoost;driftActive=nextDrift;
    targetHz=32+speed*5.4-(gear-1)*12+throttle*5+15*boostIntensity+(driftActive?4:0);
    brakeActive=brake>.05&&speed>1.2;
    const skid=clamp(Math.abs(steer)*(speed-10)/13,0,1);
    roadLevel=clamp(speed/23*.045+brake*speed/23*.19+skid*.10+(offTrack?speed/23*.14:0)+(driftActive?speed/23*.28:0),0,.45);
    if(!engine||!allowed())return;
    const shift=now()<shiftUntil;
    // Revs briefly unload between gears, then rise under load.
    param(engine.combustion.frequency,targetHz,shift?.10:.07);
    param(engine.exhaust.frequency,targetHz,.085);
    param(engine.body.frequency,550+speed*31+throttle*460+480*boostIntensity,.085);
    param(engine.exhaustFilter.frequency,255+speed*11+throttle*90,.10);
    param(engine.rasp.frequency,390+speed*18+throttle*130,.12);
    param(engine.raspGain.gain,.075+throttle*.15+.075*boostIntensity,.10);
    param(engine.mix.gain,(.49+throttle*.31+speed/23*.09+.10*boostIntensity)*(shift?.52:1),.065);
    param(engine.tyreFilter.frequency,offTrack?380:driftActive?920:brakeActive?1000:720,.10);
    param(engine.tyreCut.frequency,driftActive?4300:2800,.08);
    // Continuous load-linked exhaust hiss: a brief engagement shove,
    // then smooth decay rather than an unchanging turbo or musical tone.
    const burst=clamp((boostUntil-now())/.30,0,1)*boostIntensity;
    param(engine.boostFilter.frequency,670+(160+speed*21)*boostIntensity,.075);
    param(engine.boostGain.gain,.08*Math.sqrt(boostIntensity)+.19*boostIntensity+.10*burst,.06);
    param(engine.tyreGain.gain,roadLevel,.06);
  }
  function pulse(finish=false){
    if(!allowed())return;
    stopCue();gainOn();
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain(),t=now();
    source.buffer=noise;filter.type='bandpass';filter.frequency.value=finish?155:250;filter.Q.value=.85;
    const duration=finish?.24:.095;
    env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(finish?.30:.16,t+.009);
    env.gain.exponentialRampToValueAtTime(.0001,t+duration);
    source.connect(filter);filter.connect(env);env.connect(master);
    const record={source,filter,env};cue=record;
    source.onended=()=>{if(cue===record){cue=null;try{source.disconnect();filter.disconnect();env.disconnect();}catch{}if(!active)silence();}};
    source.start(t,finish?.55:.17,duration);
  }
  // Layer a low, dull compression hit with a short upper-metallic scrape.
  // Both layers are filtered deterministic noise. No pitched cue or recording.
  // A cooldown avoids a pile-up of sources if contact events arrive in bursts.
  function impactCue(kind,intensity=1){
    if(!allowed()||!active)return false;
    intensity=clamp(Number(intensity)||0,0,1);
    if(intensity<=0)return false;
    const t=now(),hit=kind==='collision';
    if(hit&&t-lastCollisionAt<.10)return false;
    if(hit)lastCollisionAt=t;
    stopImpact();gainOn();
    const source=ctx.createBufferSource(),low=ctx.createBiquadFilter(),high=ctx.createBiquadFilter(),
      lowEnv=ctx.createGain(),highEnv=ctx.createGain();
    source.buffer=noise;
    low.type='bandpass';low.frequency.value=hit?155+85*intensity:295;low.Q.value=hit?.70:.82;
    high.type='bandpass';high.frequency.value=hit?1950:1100;high.Q.value=hit?.72:1.0;
    if(hit)high.frequency.exponentialRampToValueAtTime(750,t+.15+intensity*.07);
    const duration=hit?.13+intensity*.15:.085;
    const setEnv=(env,level,attack,end)=>{
      env.gain.setValueAtTime(.0001,t);
      env.gain.linearRampToValueAtTime(level,t+attack);
      env.gain.exponentialRampToValueAtTime(.0001,t+end);
    };
    setEnv(lowEnv,hit?.27+.85*intensity:.14,hit?.008:.006,hit?duration*.68:duration);
    setEnv(highEnv,hit?.15+.65*intensity:.095,hit?.012:.004,duration);
    source.connect(low);low.connect(lowEnv);lowEnv.connect(master);
    source.connect(high);high.connect(highEnv);highEnv.connect(master);
    const record={source,nodes:[low,high,lowEnv,highEnv],kind};impact=record;
    source.onended=()=>{if(impact===record){impact=null;try{source.disconnect();}catch{}
      for(const n of record.nodes){try{n.disconnect();}catch{}}}};
    source.start(t,hit?.83:1.7,duration);
    return true;
  }
  function collision(intensity=1){
    const ok=impactCue('collision',intensity);
    if(ok)collisionIntensity=clamp(Number(intensity)||0,0,1);
    return ok;
  }
  function respawn(){
    collisionIntensity=0;lastCollisionAt=-Infinity;
    return impactCue('respawn',1);
  }
  // This function is invoked within the Start/button/keyboard gesture itself.
  // Call resume before yielding, including on iOS; guard stale asynchronous
  // results when the user mutes, returns home or starts another race meanwhile.
  async function activate(){
    if(!requested||!active)return false;
    const token=++epoch;
    try{
      if(!ctx&&!initialize())return false;
      if(ctx.state!=='running')await ctx.resume();
      if(token!==epoch||!requested||!active)return false;
      enabled=ctx.state==='running';startEngine();return enabled;
    }catch{if(token===epoch){enabled=false;cut();}return false;}
  }
  async function toggle(){
    requested=!requested;
    if(!requested){
      ++epoch;enabled=false;cut();
      if(ctx?.state==='running'){try{await ctx.suspend();}catch{}}
      return false;
    }
    // Turning the preference on at the title screen never plays sound.
    if(!active)return true;
    return activate();
  }
  function start(){
    ++epoch;cut();targetHz=32;gear=1;shiftUntil=0;brakeActive=false;roadLevel=0;
    active=true;boostActive=false;boostIntensity=0;driftActive=false;boostUntil=0;
    lastCollisionAt=-Infinity;collisionIntensity=0;
    if(!requested){enabled=false;return Promise.resolve(false);}
    return activate();
  }
  function home(){++epoch;active=false;brakeActive=false;roadLevel=0;boostActive=false;boostIntensity=0;driftActive=false;boostUntil=0;lastCollisionAt=-Infinity;collisionIntensity=0;cut();}
  function gate(){if(active)pulse(false);}
  function finish(){
    ++epoch;stopEngine();stopCue();stopImpact();active=false;lastCollisionAt=-Infinity;collisionIntensity=0;brakeActive=false;roadLevel=0;boostActive=false;boostIntensity=0;driftActive=false;boostUntil=0;
    if(allowed())pulse(true);else silence();
  }
  function setFocused(value){
    focused=Boolean(value);if(!focused)cut();else if(active)startEngine();
  }
  function state(){
    let peak=0,rms=0;
    if(analyser&&ctx.state==='running'){
      const samples=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);
      for(const v of samples){peak=Math.max(peak,Math.abs(v));rms+=v*v;}
      rms=Math.sqrt(rms/samples.length);
    }
    return {requested,enabled,active,focused,context:ctx?.state||'not-created',
      engineRunning:Boolean(engine),engineId:engine?.id||null,cueRunning:Boolean(cue),
      impactRunning:Boolean(impact),impactKind:impact?.kind||null,collisionIntensity,
      targetHz,gear,brakeActive,roadLevel,boostActive,boostIntensity,driftActive,masterGain:master?.gain.value||0,peak,rms};
  }
  return {toggle,start,home,gate,finish,update,setFocused,state,collision,respawn};
}
