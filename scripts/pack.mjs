// No build-chain dependencies. Keep markup, CSS, track and model identical to the reference.
import fs from 'node:fs';
const at=p=>new URL('../'+p,import.meta.url),read=p=>fs.readFileSync(at(p),'utf8');
const modules=['track','paint','arena','model','audio','car-portraits','game'];
const engine=read('node_modules/playcanvas/build/playcanvas.min.js');
const notice=[read('LICENSE'),read('licenses/PlayCanvas-MIT.txt')].join('\n');
const game=modules.map(name=>read('reference/'+name+'.mjs')
   .replace(/^import .*?;$/gm,'')
   .replace(/^export /gm,'')).join('\n')
   .replace("await (await fetch('./ghost-input.json')).json()",()=>read('reference/ghost-input.json').trim())
   .replace("await (await fetch('./ghost-easy-input.json')).json()",()=>read('reference/ghost-easy-input.json').trim())
   .replace("await (await fetch('./ghost-hard-input.json')).json()",()=>read('reference/ghost-hard-input.json').trim())
   .replace("new URLSearchParams(location.search).get('test') === '1'",'false');
if(game.includes('fetch(')||game.includes('import '))throw Error('Unresolved dependency');
const safe=source=>source.replace(/<\/script/gi,'<\\/script');
const html=read('reference/index.html')
 .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('reference/style.css')+'</style>')
 .replace('<script type="module" src="game.mjs"></script>',()=>'<script>/*\n'+notice+'\n*/\n'+safe(engine)+'</script>\n<script>\n(function(){"use strict";\n'+safe(game)+'\n})();\n</script>');
fs.writeFileSync(at('play.html'),html);
console.log('Created play.html ('+Buffer.byteLength(html)+' bytes)');
