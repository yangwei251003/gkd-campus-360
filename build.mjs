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
const html=readFileSync('index.html','utf8').replace(/<script[^>]*type="module"[^>]*>.*?<\/script>/s,
  `<script type="module">import(location.hostname.endsWith('.github.io')||location.search.includes('packed=1')?'./dist/app.js?v=${hash}':'./js/app.js')</script>`);
writeFileSync('index.html',html);
console.log("Built",hash)
