// Decode directly into one interleaved texture. Keep the browser's main
// thread available for touch events and camera motion while the file streams.
self.onmessage=async({data:{lite,master}})=>{
 try{
  const root=new URL('../assets/walk-light/',self.location.href);
  const manifest=await fetch(new URL('field.json',root),{cache:'no-cache'});
  if(!manifest.ok)throw Error('无法读取光照参数');
  const proof=await manifest.json();
  const size=lite?2048:4096,name=lite?'lite.bin':'near.bin',m=lite?proof.lite:proof.full;
  if(proof.schema!==1||proof.master!==master||m.size!==size||m.file!==name)throw Error('光照数据的几何版本不符');
  const url=new URL(name,root);
  url.searchParams.set('v',m.sha.slice(0,12));
  const packet=await fetch(url);
  if(!packet.ok||!packet.body)throw Error('光照数据未找到');
  const raw=packet.body.pipeThrough(new DecompressionStream('gzip')).getReader();
  const plane=size*size,out=new Uint8Array(plane*4),col=size-1;
  let offset=0,prev=0;
  while(true){
   const {value,done}=await raw.read();
   if(done)break;
   if(offset+value.length>out.length)throw Error('光照贴图的长度超出范围');
   for(let i=0;i<value.length;i++,offset++){
    prev=((offset&col)!==0?prev+value[i]:value[i])&255;
    out[((offset&(plane-1))<<2)+(offset>=2*plane?(offset>=3*plane?3:2):(offset>=plane?1:0))]=prev;
   }
  }
  if(offset!==out.length)throw Error('光照贴图未读完');
  self.postMessage({size,pixels:out.buffer,version:master},[out.buffer]);
 }catch(e){
  self.postMessage({error:String(e.message||e)});
 }
};
