import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for (const [name,port] of [['starter',4191],['reference',4192]]){
  const server=spawn(process.execPath,['server.mjs'],{cwd:name,env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});
  try{
   await once(server.stdout,'data');
   let page=await browser.newPage({viewport:{width:1100,height:720}});
   const errors=[],external=[],base='http://127.0.0.1:'+port;
   const checkURL=raw=>{const u=new URL(raw);if(['data:','blob:','about:'].includes(u.protocol))return;if(u.origin!==base)external.push(raw);};
   page.on('request',r=>checkURL(r.url()));page.on('websocket',w=>checkURL(w.url().replace(/^ws:/,'http:').replace(/^wss:/,'https:')));
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   await page.goto(base+'/');await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:25000});
   assert.equal(await page.evaluate(()=>typeof window.__RACE_TEST__),'undefined');
   const url=base+'/?test=1';await page.goto(url);
   await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:25000});
   const stats=await page.evaluate(()=>window.__RACE_TEST__.stats());assert.equal(stats.engine,'2.25.0');assert.equal(stats.renderer,'webgl2');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log(name+' independent root URL PASS (normal entry has no test interface, no external requests)',url,JSON.stringify(stats));
   await page.close();
  }finally{server.kill();}
 }
}finally{await browser.close();}
