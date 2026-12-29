import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';

const port = Number(process.env.TEST_PORT || 4187),
  base = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await once(server.stdout, 'data');
const executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  headless: true,
  args: [
    '--no-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
});
const err = [],
  network = { local: 0, external: [] };
function inspectURL(raw) {
  const u = new URL(raw);
  if (u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'about:') return;
  if (u.origin === base) {
    network.local++;
    return;
  }
  network.external.push(raw);
}
function seconds(text) {
  const [m, s] = text.split(':').map(Number);
  return m * 60 + s;
}
await mkdir('evidence', { recursive: true });
async function load(path, size = { width: 1280, height: 800 }, options = {}) {
  const p = await browser.newPage({ viewport: size, ...options });
  p.on('request', (r) => inspectURL(r.url()));
  p.on('websocket', (w) => inspectURL(w.url().replace(/^ws:/, 'http:').replace(/^wss:/, 'https:')));
  p.on('pageerror', (e) => {
    err.push(e.message);
    console.log('PAGE ERROR', e.message);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') {
      err.push(m.text());
      console.log('CONSOLE ERROR', m.text());
    }
  });
  await p.goto(base + path);
  await p.waitForFunction(() => document.body.dataset.ready === 'true', { timeout: 25000 });
  return p;
}
try {
  console.log('Node:', process.version, 'Chromium:', browser.version(), 'URL:', base);
  // Real keyboard input and live update clock (normal mode).
  let live = await load('/reference/');
  assert.equal(await live.evaluate(() => typeof window.__RACE_TEST__), 'undefined');
  assert.equal(await live.getByRole('button', { name: '音效开关' }).getAttribute('aria-pressed'), 'true');
  await live.screenshot({ path: 'evidence/01-ready.png' });
  await live.getByRole('button', { name: /开始竞速/ }).click();
  await live.keyboard.down('KeyW');
  await live.keyboard.down('ArrowUp');
  await live.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 22, null, {
    timeout: 20000,
  });
  const aliasBefore = Number(await live.locator('#speed').textContent());
  await live.keyboard.up('KeyW'); // ArrowUp remains held; it must keep accelerating.
  await live.waitForFunction(
    (v) => Number(document.querySelector('#speed').textContent) > v + 5,
    aliasBefore,
    { timeout: 10000 }
  );
  const aliasAfter = Number(await live.locator('#speed').textContent());
  await live.keyboard.up('ArrowUp');
  const speedBefore = Number(await live.locator('#speed').textContent());
  await live.keyboard.down('Space');
  await live.waitForFunction(
    (speed) => Number(document.querySelector('#speed').textContent) < speed - 5,
    speedBefore,
    { timeout: 10000 }
  );
  await live.keyboard.up('Space');
  console.log(
    'PASS R1 normal-mode actual keyboard dual alias and brake:',
    aliasBefore,
    '->',
    aliasAfter,
    'then',
    speedBefore,
    '->',
    await live.locator('#speed').textContent()
  );
  assert.ok((await live.locator('#banner').getAttribute('class')).includes('hidden'));
  // A restart clears a throttle key still held before R; a repeating keydown must not reinstate it.
  await live.keyboard.down('KeyW');
  await live.keyboard.press('KeyR');
  await live.keyboard.down('KeyW'); // Playwright sets repeat=true for an already-held code.
  await live.waitForFunction(
    () => {
      const [m, s] = document.querySelector('#time').textContent.split(':').map(Number);
      return m * 60 + s >= 0.4;
    },
    null,
    { timeout: 10000 }
  );
  assert.equal(Number(await live.locator('#speed').textContent()), 0);
  await live.keyboard.up('KeyW');
  await live.keyboard.down('KeyW');
  await live.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 5, null, {
    timeout: 10000,
  });
  await live.keyboard.up('KeyW');
  // Holding R must not repeatedly reset the timer.
  await live.keyboard.down('KeyR');
  await live.waitForFunction(
    () => {
      const [m, s] = document.querySelector('#time').textContent.split(':').map(Number);
      return m * 60 + s >= 0.35;
    },
    null,
    { timeout: 10000 }
  );
  const resetBefore = seconds(await live.locator('#time').textContent());
  await live.keyboard.down('KeyR');
  const resetAfter = seconds(await live.locator('#time').textContent());
  await live.keyboard.up('KeyR');
  assert.ok(resetAfter >= resetBefore);
  console.log(
    'PASS R7 normal-mode held throttle cleared, fresh key accepted, repeated R timer not reset:',
    resetBefore,
    '->',
    resetAfter
  );
  // Actual aggregate W/Up key state: fresh press activates; alias cannot retrigger.
  await live.keyboard.press('KeyR');
  await live.keyboard.down('KeyW');
  await live.waitForFunction(()=>document.querySelector('#game').dataset.boost==='active',null,{timeout:10000});
  await live.keyboard.down('ArrowUp');
  await live.keyboard.up('KeyW');
  assert.equal(await live.locator('#game').getAttribute('data-boost'),'active');
  await live.keyboard.up('ArrowUp');
  await live.waitForFunction(()=>document.querySelector('#game').dataset.boost==='cooldown',null,{timeout:10000});
  await live.keyboard.press('KeyP');
  const boostPaused=await live.locator('#boostState').textContent();
  await live.waitForTimeout(450);
  assert.equal(await live.locator('#boostState').textContent(),boostPaused);
  await live.locator('#resume').click();
  await live.keyboard.down('KeyW');
  await live.waitForFunction(()=>document.querySelector('#game').dataset.boost==='ready',null,{timeout:15000});
  await live.waitForTimeout(700);
  assert.equal(await live.locator('#game').getAttribute('data-boost'),'ready');
  await live.keyboard.up('KeyW');
  await live.keyboard.press('KeyR');
  assert.equal(await live.locator('#game').getAttribute('data-boost'),'ready');
  console.log('PASS V10 actual W pedal burst, W+Up aggregate alias, release cooldown, paused countdown, held throttle does not automatically reactivate, restart');
  await live.keyboard.press('KeyE');
  await live.waitForFunction(()=>document.querySelector('#game').dataset.respawn==='cooldown',null,{timeout:10000});
  await live.keyboard.press('KeyP');
  const resetPaused=await live.locator('#respawnState').textContent();
  await live.waitForTimeout(500);
  assert.equal(await live.locator('#respawnState').textContent(),resetPaused);
  await live.locator('#resume').click();await live.keyboard.press('KeyR');
  assert.equal(await live.locator('#game').getAttribute('data-respawn'),'ready');
  console.log('PASS V11 actual E key respawn/cooldown pause and whole-race reset');
  // Actual public-page keyboard collision; no test-only control interface.
  await live.keyboard.press('KeyR');
  await live.keyboard.down('KeyW');
  await live.waitForFunction(()=>document.querySelector('#event').dataset.alert==='impact',null,{timeout:30000});
  assert.match(await live.locator('#event').textContent(),/碰撞护栏/);
  await live.screenshot({path:'evidence/25-keyboard-wall-impact.png'});
  await live.keyboard.up('KeyW');
  console.log('PASS V12 normal keyboard W wall impact and visible HUD');
  console.log('PASS production mode test interface absent');
  await live.close();

  // Deterministic mode advances the exact production tick/input/physics;
  // clock/rendering and all UI update in the actual WebGL browser.
  let p = await load('/reference/?test=1');
  const stats = await p.evaluate(() => window.__RACE_TEST__.stats());
  assert.equal(stats.engine, '2.25.0');
  assert.equal(stats.renderer, 'webgl2');
  console.log('Engine scene', JSON.stringify(stats));
  await p.getByRole('button', { name: /开始竞速/ }).click();
  const boundary = await p.evaluate(async () => {
    const T=window.__RACE_TEST__, {railBounds}=await import('/reference/model.mjs');
    let contacts=0,minClear=Infinity,maxRadius=0,hit=null;
    for(let i=0;i<900;i++){
      const before=T.getState(); T.advance(1,{throttle:1,contactEnabled:true});
      const q=T.getState(), bounds=railBounds(q.x,q.z,q.heading), r=Math.hypot(Math.max(0,Math.abs(q.x)-26),q.z);
      minClear=Math.min(minClear,r-bounds.inner,bounds.outer-r); maxRadius=Math.max(maxRadius,r);
      if(q.contactCount>before.contactCount&&q.contactKind==='outer'){contacts++; if(!hit) hit={before,q,bounds,r};}
      if(hit) break;
    }
    return {contacts,minClear,maxRadius,hit};
  });
  assert.ok(boundary.contacts>0&&boundary.minClear>=-1e-6&&boundary.maxRadius<=29.4+1e-6,JSON.stringify(boundary));
  assert.ok(boundary.hit.q.speed<boundary.hit.before.speed&&boundary.hit.q.contactKind==='outer',JSON.stringify(boundary));
  assert.ok(Math.cos(boundary.hit.q.heading)*boundary.hit.bounds.nx+Math.sin(boundary.hit.q.heading)*boundary.hit.bounds.nz<=1e-6);
  assert.equal(boundary.hit.q.lapTimes.length,0);
  await p.screenshot({path:'evidence/02-off-track.png'});
  const recovered=await p.evaluate(async()=>{
    const T=window.__RACE_TEST__, {angleDiff,followTrack,railBounds}=await import('/reference/model.mjs');
    let s=T.getState(); const before=s.speed;
    const normal=railBounds(s.x,s.z,s.heading);
    const h=Math.atan2(-normal.nz,-normal.nx);
    T.advance(60,{brake:1,contactEnabled:true});s=T.getState();
    for(let i=0;i<600&&Math.abs(angleDiff(h,s.heading))>.025;i++){
      T.advance(1,{steer:Math.sign(angleDiff(h,s.heading)),contactEnabled:true});s=T.getState();
    }
    for(let i=0;i<150;i++){
      T.advance(1,{throttle:1,contactEnabled:true});s=T.getState();
      if(!s.offTrack&&s.speed>Math.max(8.5,before+1))return s;
    }
    return s;
  });
  assert.ok(!recovered.offTrack&&recovered.speed>8.5,JSON.stringify(recovered));
  console.log('PASS V13 R2 continuous physical road-edge wall: footprint bound, inward rebound, speed loss and steering recovery',JSON.stringify({boundary,recovered}));
  await p.getByRole('button', { name: /重开/ }).click();
  // Reverse along the full stadium course using input commands, not state injection.
  const rev = await p.evaluate(async () => {
    const T = window.__RACE_TEST__,
      { C, angleDiff } = await import('/reference/model.mjs');
    T.advance(Math.round(Math.PI / (C.steering * 0.36 * C.step)), { steer: -1 });
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const reverse = (s) => {
      const dx = s.x - clamp(s.x, -26, 26),
        theta = Math.atan2(s.z, dx),
        r = Math.hypot(dx, s.z),
        desired = theta - Math.PI / 2 - clamp((r - C.radius) * 0.16, -0.65, 0.65);
      const rate = C.steering * (0.36 + 0.64 * clamp(s.speed / 14, 0, 1));
      return {
        throttle: s.speed < 18 ? 1 : 0.13,
        brake: 0,
        steer: clamp(
          ((Math.abs(s.x) > 26 ? -s.speed / C.radius : 0) + angleDiff(desired, s.heading) * 4.5) / rate,
          -1,
          1
        ),
      };
    };
    T.advance(850, reverse);
    return T.getState();
  });
  assert.ok(rev.rejectedReverse > 0);
  assert.equal(rev.nextGate, 0);
  assert.equal(rev.lapTimes.length, 0);
  await p.screenshot({ path: 'evidence/03-reverse.png' });
  console.log(
    'PASS R3 inverse pilot:',
    JSON.stringify({ rejectedReverse: rev.rejectedReverse, gate: rev.nextGate, lapTimes: rev.lapTimes })
  );
  await p.getByRole('button', { name: /重开/ }).click();
  const first = await p.evaluate(async () => {
    const { followTrack } = await import('/reference/model.mjs');
    const T = window.__RACE_TEST__;
    T.advance(292, (s) => followTrack(s, 20));
    return T.getState();
  });
  assert.ok(first.nextGate >= 1);
  assert.equal(first.invalidCrossings, 0);
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  );
  await p.screenshot({ path: 'evidence/04-driving.png' });
  // The three cameras share exactly one player state and one clock.
  const frame = () =>
    p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    );
  for (const [mode, name] of [
    [1, '10-chase'],
    [2, '11-hood'],
    [0, null],
  ]) {
    await p.keyboard.press('KeyV');
    await frame();
    assert.equal(await p.evaluate(() => window.__RACE_TEST__.stats().mode), mode);
    assert.deepEqual(await p.evaluate(() => window.__RACE_TEST__.getState()), first);
    if (name) await p.screenshot({ path: 'evidence/' + name + '.png' });
  }
  await p.keyboard.press('KeyP');
  const paused = await p.evaluate(() => {
    const T = window.__RACE_TEST__;
    const ghost = T.getGhost();
    T.advance(180, { throttle: 1 });
    return [T.getState(), JSON.stringify(ghost) === JSON.stringify(T.getGhost())];
  });
  assert.deepEqual(paused, [first, true]);
  await p.locator('#resume').click();
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1280, 800],
  ]) {
    await p.setViewportSize({ width, height });
    await frame();
    const size = await p.evaluate(() => window.__RACE_TEST__.stats().canvas);
    assert.deepEqual(size, [width, height]);
    assert.deepEqual(await p.evaluate(() => window.__RACE_TEST__.getState()), first);
    if (width === 390) {
      const clear = await p.evaluate(
        () =>
          document.querySelector('.times').getBoundingClientRect().top >
          document.querySelector('.ghostbox').getBoundingClientRect().bottom
      );
      assert.ok(clear);
      const fits = await p.evaluate(() => {
        const T=window.__RACE_TEST__,cam=T.stats(),race=T.getState(),[w,h]=cam.cssSize;
        const carPx=3.14*h/(2*cam.orthoHeight), y=h/2+cam.lead*h/(2*cam.orthoHeight);
        return {ok:cam.portrait && carPx>43 && y-carPx/2>document.querySelector('.times').getBoundingClientRect().bottom &&
          y+carPx/2<document.querySelector('.touch').getBoundingClientRect().top &&
          Math.hypot(cam.cameraX-race.x,cam.cameraZ-race.z)<12,carPx,y};
      });
      assert.ok(fits.ok,JSON.stringify(fits));
      console.log('PASS portrait close follow camera and readable projected GT:',JSON.stringify(fits));
      await p.screenshot({ path: 'evidence/12-resized.png' });
    }
  }
  console.log(
    'PASS three views, pause freezes both vehicles, desktop -> portrait -> landscape -> desktop, no state changes'
  );
  const end = await p.evaluate(async () => {
    const { followTrack } = await import('/reference/model.mjs');
    const T = window.__RACE_TEST__;
    T.advance(3600, (s) => followTrack(s, [20, 21, 22][s.lapTimes.length] ?? 20));
    return { state: T.getState(), ghost: T.getGhost() };
  });
  assert.ok(end.state.finished);
  assert.equal(end.state.lapTimes.length, 3);
  assert.equal(end.state.bestLap, Math.min(...end.state.lapTimes));
  assert.equal(end.state.invalidCrossings, 0);
  assert.ok(end.ghost.elapsed > 0);
  assert.notEqual(end.state.elapsed, end.ghost.elapsed);
  assert.match(await p.locator('#banner h1').textContent(), /完赛/);
  assert.equal(end.state.splits.length, 12);
  const resultTimes = (await p.locator('.results b').allTextContents()).map(seconds);
  assert.equal(resultTimes.length, 3);
  assert.ok(resultTimes.every((t, i) => Math.abs(t - end.state.lapTimes[i]) < 0.001001));
  assert.ok(
    Math.abs(seconds(await p.locator('.total').textContent()) - resultTimes.reduce((a, b) => a + b, 0)) <
      1e-7
  );
  assert.equal(seconds(await p.locator('.fast b').textContent()), Math.min(...resultTimes));
  console.log('PASS posted lap list, best and final time match the 12 valid split samples');
  const frozen = await p.evaluate(() => {
    const T = window.__RACE_TEST__;
    T.advance(120, { throttle: 1 });
    return T.getState().elapsed;
  });
  assert.equal(frozen, end.state.elapsed);
  const standings=await p.locator('#finalRanks li').evaluateAll(rows=>rows.map(r=>({index:+r.dataset.finishRacer,rank:+r.dataset.finishRank,time:+r.dataset.finishTime,label:r.querySelector('.resultLabel small').textContent,portrait:r.querySelector('img').naturalWidth,winner:r.classList.contains('winner'),own:r.classList.contains('own')})));
  assert.equal(standings.length,4);
  const replayExpected=await p.evaluate(async()=>{
    const {createRace,stepRace,replayControl}=await import('/reference/model.mjs');
    return await Promise.all(['ghost-input.json','ghost-easy-input.json','ghost-hard-input.json'].map(async name=>{
      const t=(await (await fetch('/reference/'+name)).json()).inputs,s=createRace();
      t.forEach(row=>stepRace(s,replayControl(row)));return s.elapsed;
    }));
  });
  const expect=[end.state.elapsed,...replayExpected].map((time,index)=>({time,index})).sort((a,b)=>a.time-b.time||a.index-b.index);
  assert.deepEqual(standings.map(x=>x.index),expect.map(x=>x.index));
  standings.forEach((r,i)=>{assert.equal(r.rank,i+1);assert.ok(Math.abs(r.time-expect[i].time)<1e-9);assert.equal(r.portrait,320);assert.equal(r.winner,i===0);assert.equal(r.own,r.index===0);assert.equal(r.label,r.index===0?'本场实跑':'预录幽灵成绩');});
  await p.screenshot({ path: 'evidence/05-finish.png' });
  await p.setViewportSize({width:390,height:844});
  await frame();
  const mobileFinish=await p.evaluate(()=>{const r=document.querySelector('#finalRanks').getBoundingClientRect(),bb=document.querySelector('#again').getBoundingClientRect();return {rankBottom:r.bottom,buttonBottom:bb.bottom,h:innerHeight,portraitCount:document.querySelectorAll('#finalRanks img').length};});
  assert.ok(mobileFinish.portraitCount===4&&mobileFinish.rankBottom<mobileFinish.h&&mobileFinish.buttonBottom<=mobileFinish.h,JSON.stringify(mobileFinish));
  await p.screenshot({path:'evidence/26-mobile-finish.png'});
  await p.setViewportSize({width:1280,height:800});await frame();
  console.log('PASS V12 exact four-car complete replay time standings + mobile finish:',JSON.stringify({standings,replayExpected,mobileFinish}));
  console.log('PASS R4-R6 WebGL full race:', JSON.stringify(end));
  await p.getByRole('button', { name: /再跑一次/ }).click();
  let reset = await p.evaluate(() => window.__RACE_TEST__.getState());
  assert.equal(reset.elapsed, 0);
  assert.equal(reset.speed, 0);
  assert.equal(reset.nextGate, 0);
  assert.equal(reset.bestLap, null);
  assert.deepEqual(reset.lapTimes, []);
  assert.deepEqual(reset.splits, []);
  assert.equal(await p.locator('#delta').textContent(), '—');
  await p.screenshot({ path: 'evidence/06-restart.png' });
  console.log('PASS R7 results cleared after actual restart');
  await p.close();
  const extra=await load('/reference/?test=1');
  await extra.getByRole('button',{name:/开始竞速/}).click();
  const ex0=await extra.evaluate(()=>window.__RACE_TEST__.stats().visual);
  assert.deepEqual(ex0.rivals,[true,true,true]);
  const portraits=await extra.locator('#rankList img.carPortrait').evaluateAll(imgs=>imgs.map(im=>({w:im.naturalWidth,h:im.naturalHeight,src:im.src.startsWith('data:image/png')})));
  assert.equal(portraits.length,4);assert.ok(portraits.every(i=>i.w===320&&i.h===180&&i.src));
  const slow=await extra.evaluate(()=>{const T=window.__RACE_TEST__;return {stats:T.stats(),rank:T.getRanking()};});
  assert.ok(slow.stats.orthoHeight>=29 && slow.rank.length===4);
  await extra.screenshot({path:'evidence/17-slow-wide.png'});
  const exBoost=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;
    T.advance(16,{throttle:1,burstEnabled:true});
    return {state:T.getState(),ghosts:T.getGhosts(),visual:T.stats().visual,rank:T.getRanking()};
  });
  assert.ok(exBoost.state.boostTime>0 && exBoost.visual.exhaust>0 && exBoost.state.boostIntensity>0.5);
  assert.equal(exBoost.ghosts.length,3);
  await extra.screenshot({path:'evidence/15-boost.png'});
  const late=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;T.advance(42,{throttle:1,burstEnabled:true});
    return {state:T.getState(),stats:T.stats(),rank:T.getRanking()};
  });
  assert.ok(late.state.boostIntensity<exBoost.state.boostIntensity && late.state.speed>exBoost.state.speed);
  assert.ok(late.stats.orthoHeight<slow.stats.orthoHeight*.65);
  assert.ok(late.stats.visual.flameLength<exBoost.visual.flameLength, JSON.stringify({early:exBoost.visual,late:late.stats.visual}));
  assert.ok(exBoost.visual.boostCameraEnvelope>late.stats.visual.boostCameraEnvelope && exBoost.visual.cameraShake>=0,JSON.stringify({early:exBoost.visual,late:late.stats.visual}));
  await extra.screenshot({path:'evidence/18-burst-late.png'});
  const rankingDom=await extra.locator('#rankList li').evaluateAll(rows=>rows.map(e=>Number(e.dataset.racer)));
  assert.deepEqual(rankingDom,late.rank.map(r=>r.index));
  assert.equal(await extra.locator('#rankPosition').textContent(),'当前：第 '+(late.rank.findIndex(x=>x.index===0)+1)+' 名');
  const idx=late.rank.findIndex(x=>x.index===0),other=idx===0?late.rank[1]:late.rank[idx-1];
  assert.equal(await extra.locator('#rankDistance').textContent(),Math.abs(late.rank[idx].meters-other.meters).toFixed(1)+' m');
  const drift=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;
    T.advance(10,{throttle:1,steer:1,drift:true,burstEnabled:true});
    return {state:T.getState(),visual:T.stats().visual};
  });
  assert.ok(drift.state.drifting && Math.abs(drift.state.lateralSpeed)>.1 && drift.visual.sparks>0);
  assert.ok(drift.visual.smoke>0);
  await extra.screenshot({path:'evidence/16-drift.png'});
  const brakeFX=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;T.advance(2,{brake:1});return T.stats().visual;
  });
  assert.ok(brakeFX.sparks>0);
  const ghostsLater=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;
    T.advance(420,{});
    return {g:T.getGhosts(),v:T.stats().visual,s:T.getState()};
  });
  assert.deepEqual(ghostsLater.v.rivals,[true,true,true]);
  assert.ok(ghostsLater.g.every(s=>s.elapsed>6 && s.speed>0));
  assert.ok(ghostsLater.s.boostCooldown===0 && ghostsLater.s.boostTime===0);
  await extra.keyboard.press('KeyC');
  assert.equal(await extra.locator('#compareName').textContent(),'入门');
  await extra.keyboard.press('KeyR');
  assert.ok((await extra.evaluate(()=>window.__RACE_TEST__.getGhosts())).every(s=>s.elapsed===0));
  assert.equal(await extra.locator('#boostState').textContent(),'就绪');
  console.log('PASS V10 real WebGL wide/tight camera, tapered physical burst/flame, drift/sparks/brake, real live ranking, 3 rivals and reset',JSON.stringify({slow,exBoost,late,drift,brakeFX,ghostsLater}));
  // Actual production model contact with protective barrier, E respawn and rendered blink.
  const impact=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;T.start();
    for(let i=0;i<900;i++){T.advance(1,{throttle:1,contactEnabled:true});if(['inner','outer'].includes(T.getState().contactKind))break;}
    return {s:T.getState(),v:T.stats().visual};
  });
  assert.ok(impact.s.contactCount>0 && impact.s.contactKind==='outer' && impact.v.collision>0 && impact.v.sparks>0 && impact.v.wallSparkCount>=8 && impact.v.wallGlow,JSON.stringify(impact));
  await extra.screenshot({path:'evidence/21-wall-contact.png'});
  const resetImpact=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__,before=T.getState();
    T.advance(1,{respawn:true,contactEnabled:true});
    return {before,s:T.getState(),v:T.stats().visual};
  });
  assert.ok(resetImpact.s.respawnCooldown>4.9 && resetImpact.s.respawnFlash>.8 && !resetImpact.s.offTrack);
  assert.equal(resetImpact.s.nextGate,resetImpact.before.nextGate);
  assert.deepEqual(resetImpact.s.lapTimes,resetImpact.before.lapTimes);
  assert.deepEqual(resetImpact.s.splits,resetImpact.before.splits);
  assert.ok(resetImpact.s.elapsed>resetImpact.before.elapsed);
  let blinkOff=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;for(let i=0;i<60;i++){if(!T.stats().visual.playerVisible)break;T.advance(1,{contactEnabled:true});}
    return T.stats().visual;
  });
  assert.equal(blinkOff.playerVisible,false);
  await extra.screenshot({path:'evidence/22-respawn-hidden.png'});
  const blinkOn=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;for(let i=0;i<60;i++){if(T.stats().visual.playerVisible)break;T.advance(1,{contactEnabled:true});}
    return T.stats().visual;
  });
  assert.equal(blinkOn.playerVisible,true);assert.ok(blinkOn.flash>0);
  await extra.screenshot({path:'evidence/23-respawn-visible.png'});
  const ghostVisual=await extra.evaluate(()=>{
    const T=window.__RACE_TEST__;T.advance(85,{contactEnabled:true});return T.stats().visual;
  });
  assert.deepEqual(ghostVisual.rivals,[true,true,true]);assert.equal(ghostVisual.ghostFX.length,3);
  assert.ok(ghostVisual.ghostFX.every(x=>x.smoke===0));
  console.log('PASS V11 original model portraits, wall/contact sparks, legal E respawn no awarded gates, blink hidden/visible and actual recorded rival FX',JSON.stringify({portraits,impact,resetImpact,blinkOff,blinkOn,ghostVisual}));
  // Replay the actual six-channel inputs and capture genuine rival boost, drift and wall-contact frames.
  const actualRivals=await extra.evaluate(async()=>{
    const T=window.__RACE_TEST__,{followTrack,railBounds}=await import('/reference/model.mjs');
    T.start();const events={flame:null,wall:null,drift:null};
    for(let i=0;i<480;i++){
      T.advance(1,s=>({...followTrack(s,16),contactEnabled:true}));
      const ghost=T.getGhosts(),v=T.stats().visual;
      if(!events.flame&&v.ghostFX.some((x,j)=>x.exhaust>0&&ghost[j].boostIntensity>.5))events.flame={i,ghost,v};
      if(!events.wall&&v.ghostFX.some((x,j)=>x.wallSparkCount>=8&&ghost[j].contactCount>0&&['inner','outer'].includes(ghost[j].contactKind)))events.wall={i,ghost,v};
      if(!events.drift&&v.ghostFX.some((x,j)=>x.sparks>0&&ghost[j].drifting))events.drift={i,ghost,v};
      for(const r of ghost){const b=railBounds(r.x,r.z,r.heading),d=Math.hypot(Math.max(0,Math.abs(r.x)-26),r.z);if(d<b.inner-1e-6||d>b.outer+1e-6)throw Error('Rival hull crossed rail');}
      if(v.ghostFX.some(x=>x.smoke!==0))throw Error('Unexpected rival exhaust smoke');
      if(events.flame&&events.wall&&events.drift)break;
    }
    return events;
  });
  assert.ok(actualRivals.flame&&actualRivals.wall&&actualRivals.drift,JSON.stringify(actualRivals));
  for(const [event,name] of [['flame','28-rival-flames'],['wall','29-rival-wall'],['drift','30-rival-drift']]){
    await extra.evaluate(async i=>{
      const T=window.__RACE_TEST__,{followTrack}=await import('/reference/model.mjs');
      T.start();for(let j=0;j<=i;j++)T.advance(1,s=>({...followTrack(s,16),contactEnabled:true}));
    },actualRivals[event].i);
    await extra.screenshot({path:'evidence/'+name+'.png'});
  }
  console.log('PASS V13 actual recorded rival boosts/flames, drift sparks, wall impact and no smoke / no hull escape',JSON.stringify(actualRivals));
  await extra.close();
  let mobile = await load('/reference/', { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  assert.equal(await mobile.evaluate(() => typeof window.__RACE_TEST__), 'undefined');
  await mobile.getByRole('button', { name: /开始竞速/ }).tap();
  const pedal = await mobile.getByRole('button', { name: '油门', exact: true }).boundingBox();
  assert.ok(pedal);
  const cdp = await mobile.context().newCDPSession(mobile),
    finger = { x: pedal.x + pedal.width / 2, y: pedal.y + pedal.height / 2, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
  await mobile.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 16, null, {
    timeout: 15000,
  });
  await mobile.waitForFunction(()=>document.querySelector('#game').dataset.boost==='active',null,{timeout:15000});
  const touchBefore = Number(await mobile.locator('#speed').textContent());
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForFunction(()=>document.querySelector('#game').dataset.boost==='cooldown',null,{timeout:10000});
  await mobile.waitForFunction(
    (v) => Number(document.querySelector('#speed').textContent) < v - 2,
    touchBefore,
    { timeout: 12000 }
  );
  const touchAfter = Number(await mobile.locator('#speed').textContent());
  await mobile.screenshot({ path: 'evidence/07-mobile.png' });
  await mobile.getByRole('button',{name:'回正',exact:true}).tap();
  await mobile.waitForFunction(()=>document.querySelector('#game').dataset.respawn==='cooldown',null,{timeout:10000});
  await mobile.screenshot({path:'evidence/24-mobile-respawn.png'});
  console.log('PASS actual Chromium touch pedal burst, cooldown and finger release:', touchBefore, '->', touchAfter);
  await cdp.detach();
  await mobile.close();
  const laptop = await load('/reference/?test=1', { width: 1024, height: 600 });
  await laptop.getByRole('button', { name: /开始竞速/ }).click();
  const layout = await laptop.evaluate(() => {
    const T=window.__RACE_TEST__;for(let i=0;i<7;i++)T.advance(10,{throttle:1,burstEnabled:true});const s=T.stats(),r=T.getState(),[w,h]=s.cssSize;
    const carPx=3.14*h/(2*s.orthoHeight),y=h/2+s.lead*h/(2*s.orthoHeight);
    const box=sel=>document.querySelector(sel).getBoundingClientRect();
    return {carPx,y,fit:carPx>65 && y-carPx/2>box('.hud.top').bottom &&
      y+carPx/2<box('.hud.bottom').top && w/2>box('.hud.left').right &&
      w/2<box('.hud.right').left, distance:Math.hypot(s.cameraX-r.x,s.cameraZ-r.z)};
  });
  assert.ok(layout.fit && layout.distance<12,JSON.stringify(layout));
  await laptop.screenshot({ path: 'evidence/09-laptop-layout.png' });
  await laptop.close();
  console.log('PASS 1024x600 laptop close follow GT clear of HUD:', JSON.stringify(layout));
  let starter = await load('/starter/?test=1');
  await starter.getByRole('button', { name: /开始竞速/ }).click();
  const ss = await starter.evaluate(() => {
    let T = window.__RACE_TEST__;
    T.advance(60, { throttle: 1 });
    return { s: T.getState(), stats: T.stats() };
  });
  assert.ok(ss.s.speed > 0);
  assert.equal(ss.s.lapTimes.length, 0);
  assert.equal(ss.stats.engine, '2.25.0');
  await starter.screenshot({ path: 'evidence/08-starter.png' });
  console.log('PASS starter genuine WebGL scaffold with incomplete race logic:', JSON.stringify(ss));
  await starter.close();
  // Audio is silent before Start, then enabled by the explicit gameplay gesture.
  const ap = await load('/reference/?test=1');
  const getAudio = () => ap.evaluate(() => window.__RACE_TEST__.audioState());
  let audio = await getAudio();
  assert.equal(audio.enabled, false);
  assert.equal(audio.context, 'not-created');
  assert.equal(audio.peak, 0);
  await ap.getByRole('button', { name: /开始竞速/ }).click();
  // Start itself unlocks AudioContext; no separate sound click needed.
  await ap.waitForFunction(
    () => {
      const a = window.__RACE_TEST__.audioState();
      return a.enabled && a.engineRunning && a.peak > 0.01;
    },
    null,
    { timeout: 15000 }
  );
  const idle = await getAudio();
  assert.equal(idle.targetHz, 32);
  assert.ok(idle.peak < 0.95 && idle.rms > .005);
  const gate = await ap.evaluate(async () => {
    const { followTrack } = await import('/reference/model.mjs');
    const T = window.__RACE_TEST__;
    T.advance(292, (s) => followTrack(s, 20));
    return T.audioState();
  });
  assert.ok(gate.targetHz > idle.targetHz);
  assert.ok(gate.cueRunning);
  assert.equal(gate.engineRunning, true);
  const braking = await ap.evaluate(()=>{const T=window.__RACE_TEST__;T.advance(1,{brake:1,steer:1});return T.audioState();});
  assert.ok(braking.brakeActive && braking.roadLevel>.05);
  // Dispatch the page's blur/focus events, testing the exact production handlers.
  await ap.evaluate(() => window.dispatchEvent(new Event('blur')));
  await ap.waitForFunction(
    () => {
      const a = window.__RACE_TEST__.audioState();
      return !a.engineRunning && !a.cueRunning && a.masterGain === 0 && a.peak < 0.001;
    },
    null,
    { timeout: 10000 }
  );
  const blur = await getAudio();
  assert.equal(blur.engineRunning, false);
  assert.equal(blur.cueRunning, false);
  assert.equal(blur.masterGain, 0);
  await ap.evaluate(() => window.dispatchEvent(new Event('focus')));
  await ap.waitForFunction(() => window.__RACE_TEST__.audioState().engineRunning, null, {
    timeout: 10000,
  });
  const focused = await getAudio();
  assert.notEqual(focused.engineId, idle.engineId);
  await ap.getByRole('button', { name: /重开/ }).click();
  const audioReset = await getAudio();
  assert.notEqual(audioReset.engineId, focused.engineId);
  assert.equal(audioReset.targetHz, 32);
  assert.equal(audioReset.cueRunning, false);
  const audioEnd = await ap.evaluate(async () => {
    const { followTrack } = await import('/reference/model.mjs');
    const T = window.__RACE_TEST__;
    T.advance(3600, (s) => followTrack(s, 20));
    return T.audioState();
  });
  assert.equal(audioEnd.active, false);
  assert.equal(audioEnd.engineRunning, false);
  assert.equal(audioEnd.cueRunning, true);
  await ap.waitForFunction(
    () => {
      const a = window.__RACE_TEST__.audioState();
      return !a.cueRunning && a.masterGain === 0 && a.peak < 0.001;
    },
    null,
    { timeout: 10000 }
  );
  await ap.getByRole('button', { name: /再跑一次/ }).click();
  await ap.waitForFunction(() => window.__RACE_TEST__.audioState().engineRunning, null, {
    timeout: 10000,
  });
  await ap.getByRole('button', { name: '音效开关' }).click();
  await ap.waitForFunction(
    () => {
      const a = window.__RACE_TEST__.audioState();
      return !a.enabled && !a.engineRunning && !a.cueRunning && a.masterGain === 0 && a.peak === 0;
    },
    null,
    { timeout: 10000 }
  );
  const muted = await getAudio();
  assert.equal(await ap.getByRole('button', { name: '音效开关' }).getAttribute('aria-pressed'), 'false');
  console.log(
    'PASS optional WebAudio: initially no context; Start gesture auto enables; engine responds to speed, brake, gate/finish transient, blur/focus, reset, full mute:',
    JSON.stringify({ idle, gate, braking, blur, reset: audioReset, audioEnd, muted })
  );
  await ap.close();
  assert.deepEqual(network.external, []);
  assert.ok(network.local > 0);
  console.log(
    'PASS no external network requests or external WebSocket connections during all browser tests:',
    JSON.stringify(network)
  );
  assert.deepEqual(err, []);
  console.log('Browser test completed: 0 console/page errors.');
} finally {
  await browser.close();
  server.kill();
}
