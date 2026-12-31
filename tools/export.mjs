// Export the same compact static meshes seen in the web edition, one named node per material.
import {writeFileSync as write,readFileSync as read,mkdirSync} from 'node:fs';
import {dirname,basename} from 'node:path';
import {objects,maps} from './scene.mjs';
const op=process.argv[2],files=maps();
if(op==='unpack'){
 for(const [path,b]of files){mkdirSync(dirname('editable/'+path),{recursive:true});write('editable/'+path,b)}
 console.log('Editable WebP files:',files.length);process.exit(0);
}
if(op==='pack'){
 const refs={},blocks=[];let length=0;
 for(const [path]of files){
  const b=read('editable/'+path);if(b.toString('ascii',8,12)!=='WEBP')throw Error(path);
  refs[path]=[length,b.length];blocks.push(b);length+=b.length;
 }
 const header=Buffer.from(JSON.stringify(refs)),size=Buffer.alloc(4);size.writeUInt32LE(header.length);
 write('assets/maps.pack',Buffer.concat([size,header,...blocks]));console.log('Packed',length);process.exit(0);
}
const doc={asset:{version:'2.0',generator:'GKD Campus 360'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],buffers:[{}],bufferViews:[],accessors:[],materials:[],textures:[],images:[],extensionsUsed:['EXT_texture_webp'],extensionsRequired:['EXT_texture_webp']};
const blocks=[],images=new Map(),materials=new Map();
let len=0;
function add(bytes,target){
 const b=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const pad=(-b.length)&3;blocks.push(b,Buffer.alloc(pad));const i=doc.bufferViews.push({buffer:0,byteLength:b.length,byteOffset:len,target})-1;len+=b.length+pad;return i;
}
function accessor(a,componentType,count,type,opt={}){
 return doc.accessors.push({bufferView:add(a,type==='SCALAR'?34963:34962),componentType,count,type,...opt})-1;
}
for(const [path,b] of files){
 const name=basename(path,'.webp'),i=doc.images.push({name,mimeType:'image/webp',bufferView:add(b)})-1;
 images.set(name,doc.textures.push({extensions:{EXT_texture_webp:{source:i}}})-1);
}
for(const {m,g} of objects()){
 const a=g.attributes,n=a.position.count,box=g.boundingBox;
 const attr={POSITION:accessor(a.position.array,5126,n,'VEC3',{min:box.min.toArray(),max:box.max.toArray()})};
 const normals=new Float32Array(3*n),color=new Uint8Array(n*4),q=a.packedNormal.array;
 for(let i=0;i<n;i++){
  const j=4*i,x=q[j],y=q[j+1],z=q[j+2],r=Math.hypot(x,y,z)||1;
  normals[3*i]=x/r;normals[3*i+1]=(x||y||z)?y/r:1;normals[3*i+2]=z/r;
  for(let k=0;k<3;k++)color[j+k]=a.pigment.array[j+k];color[j+3]=255;
 }
 attr.NORMAL=accessor(normals,5126,n,'VEC3');
 attr.COLOR_0=accessor(color,5121,n,'VEC4',{normalized:true});
 if(a.uv)attr.TEXCOORD_0=accessor(a.uv.array,a.uv.normalized?5123:5126,n,'VEC2',{normalized:a.uv.normalized});
 const ix=g.index.array.subarray(0,g.index.count),indices=accessor(ix,ix.BYTES_PER_ELEMENT===2?5123:5125,ix.length,'SCALAR');
 const key=m.mat+!!a.uv;
 if(!materials.has(key)){
  const pbrMetallicRoughness={metallicFactor:0,roughnessFactor:.87};
  if(a.uv&&images.has(m.mat))pbrMetallicRoughness.baseColorTexture={index:images.get(m.mat)};
  materials.set(key,doc.materials.push({name:m.mat,pbrMetallicRoughness,doubleSided:true,alphaMode:m.mat.startsWith('branches')?'MASK':'OPAQUE'})-1);
 }
 const mesh=doc.meshes.push({name:m.tag,primitives:[{attributes:attr,indices,material:materials.get(key)}]})-1;
 doc.scenes[0].nodes.push(doc.nodes.push({name:m.tag,mesh})-1);
}
doc.buffers[0].byteLength=len;
const str=Buffer.from(JSON.stringify(doc)),header=Buffer.alloc(20),binary=Buffer.alloc(8),pad=Buffer.alloc((-str.length)&3,32);
header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+str.length+pad.length+len,8);
header.writeUInt32LE(str.length+pad.length,12);header.write('JSON',16);binary.writeUInt32LE(len);binary.write('BIN',4);
mkdirSync('editable',{recursive:true});
write('editable/campus.glb',Buffer.concat([header,str,pad,binary,...blocks]));console.log(doc.nodes.length,'nodes, saved editable/campus.glb')
