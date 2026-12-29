// Reproduce the leaderboard portraits from the actual original PlayCanvas GT meshes.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile,unlink } from 'node:fs/promises';
const temp='reference/__portrait_preview.html';
const markup=`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#101f33}canvas{display:block}</style><canvas id="c" width="320" height="180"></canvas><script type="module">
import * as pc from '/node_modules/playcanvas/build/playcanvas.mjs';
import {buildRacerPreview} from './arena.mjs';
const canvas=document.querySelector('#c');const app=new pc.Application(canvas,{graphicsDeviceOptions:{alpha:false,antialias:true,preserveDrawingBuffer:true}});
app.setCanvasFillMode(pc.FILLMODE_NONE);app.setCanvasResolution(pc.RESOLUTION_FIXED,320,180);app.resizeCanvas(320,180);
const car=buildRacerPreview(app,Number(new URLSearchParams(location.search).get('car'))||0);
const cam=new pc.Entity('Portrait camera');cam.addComponent('camera',{clearColor:new pc.Color(.045,.085,.14),projection:pc.PROJECTION_ORTHOGRAPHIC,orthoHeight:1.42,nearClip:.1,farClip:30});
cam.setPosition(4.1,3.4,-5.8);cam.lookAt(0,.46,0);app.root.addChild(cam);
app.start();requestAnimationFrame(()=>requestAnimationFrame(()=>{app.render();document.body.dataset.ready='1';}));
</script>`;
await writeFile(temp,markup);
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:'4199'},stdio:['ignore','pipe','inherit']});
let browser;
try{
 await once(server.stdout,'data');browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const data=[];
 for(let i=0;i<4;i++){
  const p=await browser.newPage({viewport:{width:320,height:180}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:4199/'+temp+'?car='+i);await p.waitForFunction(()=>document.body.dataset.ready==='1',null,{timeout:25000});
  if(errors.length)throw Error(errors.join('; '));
  const png=await p.locator('#c').screenshot();data.push('data:image/png;base64,'+png.toString('base64'));
  await writeFile('assets/car-portrait-'+i+'.png',png);await p.close();
 }
 const source='// Original GT meshes captured in PlayCanvas WebGL, not drawn icons.\nexport const carPortraits = '+JSON.stringify(data)+';\n';
 for(const d of ['starter','reference'])await writeFile(d+'/car-portraits.mjs',source);
 console.log('PASS actual original 4 GT thumbnails rendered in PlayCanvas:',data.map(x=>x.length));
} finally {await browser?.close();server.kill();await unlink(temp);}
