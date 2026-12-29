// Verify the distributed HTML as a real file, without a server or network.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const br = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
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
try {
  const p = await br.newPage({ viewport: { width: 1280, height: 800 }, offline: true });
  const net = [],
    errors = [];
  p.on('request', (r) => {
    if (!/^file:|^data:|^blob:/.test(r.url())) net.push(r.url());
  });
  p.on('websocket', (r) => net.push(r.url()));
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // Observe actual audio nodes in the unmodified standalone page without injecting a game test API.
  await p.addInitScript(()=>{
    const proto=AudioContext.prototype, create=proto.createAnalyser;
    window.__offlineAudioProbe=[];
    proto.createAnalyser=function(...args){const a=create.apply(this,args);window.__offlineAudioProbe.push({a,ctx:this});return a;};
  });
  const signal=()=>p.evaluate(()=>{
    const probe=window.__offlineAudioProbe[0]; if(!probe)return {context:'not-created',peak:0,rms:0};
    const data=new Float32Array(probe.a.fftSize);probe.a.getFloatTimeDomainData(data);
    return {context:probe.ctx.state,peak:Math.max(...data.map(Math.abs)),rms:Math.sqrt(data.reduce((a,n)=>a+n*n,0)/data.length)};
  });
  await p.goto(new URL('../play.html', import.meta.url).href);
  await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 25000 });
  assert.equal(await p.evaluate(() => typeof window.__RACE_TEST__), 'undefined');
  assert.equal(
    await p.evaluate(() => document.getElementById('screen').getContext('webgl2') !== null),
    true
  );
  assert.equal((await signal()).context,'not-created');
  await p.getByRole('button', { name: /开始竞速/ }).click();
  await p.waitForFunction(()=>document.querySelector('#audio').textContent === '音效 开');
  await p.keyboard.down('KeyW');
  await p.waitForFunction(() => Number(document.getElementById('speed').textContent) > 12, null, {
    timeout: 20000,
  });
  await p.waitForFunction(()=>document.querySelector('#game').dataset.boost==='active',null,{timeout:10000});
  const engine = await signal(); assert.equal(engine.context,'running'); assert.ok(engine.peak>.01 && engine.rms>.005 && engine.peak<.95, JSON.stringify(engine));
  await p.screenshot({path:'evidence/14-offline-driving.png'});
  await p.keyboard.up('KeyW');
  // Screenshots can take longer than the entire 4.5s burst/cooldown on software renderers.
  // Start a fresh sequence for the actual release assertion.
  await p.keyboard.press('KeyR');
  await p.keyboard.down('KeyW');
  await p.waitForFunction(()=>document.querySelector('#game').dataset.boost==='active',null,{timeout:10000});
  await p.keyboard.up('KeyW');
  await p.waitForFunction(()=>document.querySelector('#game').dataset.boost==='cooldown',null,{timeout:10000});
  await p.getByRole('button',{name:'音效开关'}).click();
  await p.waitForFunction(()=>document.querySelector('#audio').textContent === '音效 关');
  const muted=await signal(); assert.equal(muted.context,'suspended');
  await p.getByRole('button',{name:'音效开关'}).click();
  await p.waitForFunction(()=>document.querySelector('#audio').textContent === '音效 开');
  console.log('PASS offline actual audio analyser after Start, mute/resume:',JSON.stringify({engine,muted}));
  await p.keyboard.press('KeyP');
  const elapsed = await p.locator('#time').innerText();
  assert.equal(await p.locator('#game').getAttribute('data-phase'), 'paused');
  await p.waitForTimeout(450);
  assert.equal(await p.locator('#time').innerText(), elapsed);
  await p.locator('#resume').click();
  for (const mode of ['1', '2', '0']) {
    await p.keyboard.press('KeyV');
    assert.equal(await p.locator('#game').getAttribute('data-view'), mode);
  }
  assert.equal(await p.locator('#rankList img.carPortrait').count(),4);
  await p.keyboard.press('KeyE');await p.waitForFunction(()=>document.querySelector('#game').dataset.respawn==='cooldown',null,{timeout:10000});
  await p.keyboard.press('KeyR');
  assert.equal(await p.locator('#game').getAttribute('data-respawn'),'ready');
  assert.equal(await p.locator('#game').getAttribute('data-boost'),'ready');
  assert.equal(await p.locator('#speed').textContent(), '0');
  await p.keyboard.down('KeyW');
  await p.waitForFunction(()=>document.querySelector('#event').dataset.alert==='impact',null,{timeout:30000});
  assert.match(await p.locator('#event').textContent(),/碰撞护栏/);
  await p.screenshot({path:'evidence/27-offline-wall-keyboard.png'});
  await p.keyboard.up('KeyW');
  assert.deepEqual(net, []);
  assert.deepEqual(errors, []);
  console.log(
    'PASS offline file:// play.html | Chromium ' +
      br.version() +
      ' WebGL2 | no server, no network | keyboard pedal burst and E respawn, pause at ' +
      elapsed +
      ', resume, 3 views, restart | 0 errors.'
  );
} finally {
  await br.close();
}
