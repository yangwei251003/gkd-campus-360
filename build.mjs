// Run "npm ci && npm run build" for the GitHub Pages edition. Local dev always reads js/ directly.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,copyFileSync,readdirSync,unlinkSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const result=await build({entryPoints:['js/app.js'],outdir:'dist',splitting:true,bundle:true,minify:true,format:'esm',target:'es2022',metafile:true,legalComments:'inline',chunkNames:'part-[hash]'});
for (const f of readdirSync('dist'))if(/^part-[A-Z0-9]+\.js$/.test(f)&&!result.metafile.outputs['dist/'+f])unlinkSync('dist/'+f);
copyFileSync('js/scene.wasm','dist/scene.wasm');
const hash=createHash('sha256').update(readFileSync('dist/app.js')).digest('hex').slice(0,12);
const imports=Object.entries(result.metafile.outputs).filter(([name,info])=>name.endsWith('.js')&&(info.bytes<12000&&!info.entryPoint||name==='dist/app.js')).map(([name])=>name==='dist/app.js'?name+'?v='+hash:name);
const preload='<!-- fast-start -->\n'+
 '<link rel="preload" as="fetch" crossorigin href="data/guide.json">\n'+
 '<link rel="preload" as="image" href="media/views/0276/000000.webp">\n'+
 '<script>if(location.hostname.endsWith(".github.io")||location.search.includes("packed=1"))for(const href of '+JSON.stringify(imports)+'){const l=document.createElement("link");l.rel="modulepreload";l.href=href;document.head.append(l)}</script>\n<!-- /fast-start -->\n';
const html=readFileSync('index.html','utf8').replace(/<!-- fast-start -->.*?<!-- \/fast-start -->\s*/s,'').replace('<link rel="stylesheet"',preload+'<link rel="stylesheet"').replace(/<script[^>]*type="module"[^>]*>.*?<\/script>/s,
  `<script type="module">import(location.hostname.endsWith('.github.io')||location.search.includes('packed=1')?'./dist/app.js?v=${hash}':'./js/app.js')</script>`);
writeFileSync('index.html',html);
console.log("Built",hash)
