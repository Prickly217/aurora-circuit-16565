// Read-only verification of an unpacked delivery. No network or npm install needed.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
function read(name){
 const abs=resolve(root,name);
 if(!abs.startsWith(root))throw Error('Unexpected path');
 return readFileSync(abs);
}
const manifest=JSON.parse(read('assets_manifest.json'));
const files=new Set();
for(const file of manifest.files){
 assert.ok(!files.has(file.path),'Duplicate entry: '+file.path);
 files.add(file.path);
 assert.equal(createHash('sha256').update(read(file.path)).digest('hex'),file.sha256,file.path);
}
for(const path of ['starter/model.mjs','reference/model.mjs','brief.md','play.html','tests/browser.mjs','README.md','rubric.json','agent_playtest.md','evidence/offline-tests.txt','SOURCE_LICENSES.md','LICENSE'])assert.ok(files.has(path),path);
const rubric=JSON.parse(read('rubric.json'));
assert.equal(rubric.rules.reduce((n,r)=>n+r.points,0),100);
for(const item of rubric.rules){
 assert.ok(read('brief.md').toString().includes(item.id));
 for(const file of item.evidence)assert.ok(files.has(file),file);
}
for(const dir of ['starter','reference']){
 assert.equal(JSON.parse(read(dir+'/package-lock.json')).packages['node_modules/playcanvas'].version,'2.25.0');
 assert.ok(read(dir+'/ghost-input.json').equals(read('assets/ghost-input.json')));
 for(const difficulty of ['easy','hard'])assert.ok(read(dir+'/ghost-'+difficulty+'-input.json').equals(read('assets/ghost-'+difficulty+'-input.json')));
}
const details=read('reference/car-portraits.mjs').toString();
const thumbs=JSON.parse(details.slice(details.indexOf('['),details.lastIndexOf(']')+1));
assert.equal(thumbs.length,4);
assert.ok(read('reference/car-portraits.mjs').equals(read('starter/car-portraits.mjs')));
thumbs.forEach((url,i)=>assert.ok(Buffer.from(url.split(',')[1],'base64').equals(read('assets/car-portrait-'+i+'.png'))));
console.log('PASS '+files.size+' SHA-256 entries, rubric references and total, pinned engine, identical input fixtures.');
