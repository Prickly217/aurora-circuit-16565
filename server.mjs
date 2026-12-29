import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stat,readFile} from 'node:fs/promises';
const root=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.md':'text/markdown; charset=utf-8'};
const port=Number(process.env.PORT||4173);
http.createServer(async(req,res)=>{
 try {
 let pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 let p=path.resolve(root,'.'+pathname);
 if(p!==root&&!p.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 if((await stat(p)).isDirectory()){
   try{await stat(path.join(p,'index.html'));p=path.join(p,'index.html');}
   catch{if(p===root){res.writeHead(302,{Location:'/reference/'}).end();return;}throw Error('Not found')}
 }
 res.writeHead(200,{'Content-Type':types[path.extname(p)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(await readFile(p));
 }catch{res.writeHead(404).end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log(`Aurora Circuit serving at http://127.0.0.1:${port}`));
