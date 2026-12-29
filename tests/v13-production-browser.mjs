// Full real WebGL2 race with the optional production contact + burst flags
// turned ON, matching keyboard/touch entry. The driver uses only controls.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const port=4194,base='http://127.0.0.1:'+port;
const srv=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
await once(srv.stdout,'data');
const br=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const p=await br.newPage({viewport:{width:1280,height:800}}), external=[],errors=[];
 p.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('data:')&&!r.url().startsWith('blob:'))external.push(r.url())});
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
 await p.goto(base+'/reference/?test=1');
 await p.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:25000});
 await p.getByRole('button',{name:/开始竞速/}).click();
 const result=await p.evaluate(async()=>{
  const T=window.__RACE_TEST__,{followTrack,railBounds}=await import('/reference/model.mjs');
  let minClear=Infinity,peakBoost=0,contacts=0;
  T.advance(7200,s=>{
   const r=Math.hypot(Math.max(0,Math.abs(s.x)-26),s.z),q=railBounds(s.x,s.z,s.heading);
   minClear=Math.min(minClear,r-q.inner,q.outer-r);peakBoost=Math.max(peakBoost,s.boostIntensity);contacts=s.contactCount;
   return {...followTrack(s,18.8),contactEnabled:true,burstEnabled:true};
  });
  return {s:T.getState(),g:T.getGhosts(),stats:T.stats(),minClear,peakBoost,contacts};
 });
 assert.equal(result.stats.renderer,'webgl2');assert.ok(result.s.finished&&result.s.splits.length===12,JSON.stringify(result.s));assert.ok(result.minClear>=-1e-6&&result.peakBoost>.9,JSON.stringify(result));
 assert.equal(result.s.invalidCrossings,0);assert.equal(result.s.rejectedReverse,0);assert.equal(result.s.offTrack,false);
 assert.equal(await p.locator('#finalRanks li').count(),4);
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log('V13 PASS complete actual WebGL production-flags race, 12 gates, three laps, four rankings, no rail escape or external requests/errors:',JSON.stringify(result));
 await p.screenshot({path:'evidence/31-production-flags-finish.png'});
}finally{await br.close();srv.kill();}
