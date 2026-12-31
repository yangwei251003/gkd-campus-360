import {readFileSync as read} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {geometry,restoreDelta} from '../js/geometry.js';
import {reshapeTeaching} from '../js/teaching.js';
import {seatRearFence,rampLining} from '../js/sport-surface.js';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
export const json=f=>JSON.parse(read(f,'utf8'));
export function unpack(file){return new Uint8Array(gunzipSync(read(file))).buffer}
export function maps(){
 const bytes=read('assets/maps.pack'),head=bytes.readUInt32LE(),start=4+head;
 const manifest=JSON.parse(bytes.toString('utf8',4,start));
 return Object.entries(manifest).map(([path,[offset,length]])=>{
  if(!/^(assets|model)\/[a-z0-9_/-]+\.webp$/i.test(path)||start+offset+length>bytes.length||offset<0||length<12)throw Error(path);
  return [path,bytes.subarray(start+offset,start+offset+length)];
 });
}
export function *objects(){
 for(const folder of ['model/visit','model/visit/street','assets/entry','assets/portico','assets/teaching']){
  const doc=json(folder+'/draw.json'),bytes=unpack(folder+'/'+doc.buffer);
  if(bytes.byteLength!==doc.length)throw Error(folder);
  if(doc.delta)restoreDelta(doc,bytes);
  for(const m of doc.meshes){
   const g=geometry(m,bytes,true);
   if(m.mat==='solid'){seatRearFence(g,m.tag);if(m.tag==='circulation/gateways')rampLining(g)}
   reshapeTeaching(g,m.tag);
   if(g.index.count)yield {m,g};
  }
 }
}
