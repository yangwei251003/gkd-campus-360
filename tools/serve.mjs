import http from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=await realpath(fileURLToPath(new URL('../',import.meta.url)));
const mime={'.js':'text/javascript','.wasm':'application/wasm','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.jpg':'image/jpeg'};
http.createServer(async(req,res)=>{
 try{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(name.includes('\\')||name.split('/').some(d=>d.startsWith('.')||d==='node_modules'))throw Error();
  const file=await realpath(resolve(root,name==='/'?'index.html':name.slice(1)));
  if(!file.startsWith(root+sep))throw Error();
  const data=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(data);
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(Number(process.env.PORT||8080),'127.0.0.1',function(){console.log('http://127.0.0.1:'+this.address().port+'/')})
