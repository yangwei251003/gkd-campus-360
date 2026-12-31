import {paintInfo,paintBytes} from './lane-ink.js';
// The checked survey mesh and nav graph stay in the same local coordinates.
// Replace only the old horizontal painted bands in the stadium's top slab.
export function replaceLanes(meta,xyz,normal,colour,indices){
 const d=paintInfo,k=d.vertices,n=meta.count;
 if(n!==42350||meta.levels[2]!==59778||n+k>=65536||indices.length!==59778)throw Error('场地标线版本不一致');
 const data=Uint8Array.from(atob(paintBytes),c=>c.charCodeAt(0));
 if(data.length!==d.bytes||data.length!==k*14+2*d.count.reduce((x,y)=>x+y,0))throw Error('标线数据不完整');
 const pos=new Float32Array((n+k)*3),nor=new Int8Array((n+k)*4),rgba=new Uint8Array((n+k)*4);
 pos.set(xyz);nor.set(normal);rgba.set(colour);
 const q=new Uint16Array(data.buffer,0,k*3);
 for(let j=0;j<k*3;j++)pos[n*3+j]=q[j]*meta.step[j%3]+meta.lo[j%3];
 nor.set(new Int8Array(data.buffer,k*6,k*4),n*4);
 rgba.set(new Uint8Array(data.buffer,k*10,k*4),n*4);
 const fresh=new Uint16Array(data.buffer,k*14),result=new Uint16Array(d.expected[2]);
 const near=(p,h)=>Math.abs(xyz[indices[p]*3+1]-h)<.00032;
 let a=0,b=0,t=0,skipped=0;
 for(let it=0;it<3;it++){
  for(;a<meta.levels[it];a+=3){
   if((near(a,10.326)&&near(a+1,10.326)&&near(a+2,10.326))||
      (near(a,10.328)&&near(a+1,10.328)&&near(a+2,10.328))){skipped++;continue}
   result[t++]=indices[a];result[t++]=indices[a+1];result[t++]=indices[a+2];
  }
  const stop=b+d.count[it];
  for(;b<stop;b++)result[t++]=fresh[b]+n;
  if(t!==d.expected[it])throw Error('标线简化级别不匹配');
 }
 if(skipped!==2720||b!==fresh.length)throw Error('场地标线未能全部装配');
 return {pos,nor,rgba,ix:result,levels:d.expected};
}
