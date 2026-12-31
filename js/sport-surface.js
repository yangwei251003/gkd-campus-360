import * as T from '../vendor/three.module.min.js';
// A visual filter tied to the signed surface. Do not apply its bounds to an
// unrelated campus mesh. The solid posts and independent collision faces stay.
export const campusSurface='d2d15d6f44d8398e2bdb29711ad50889684dff8a95690be3492f8ad00b8abb56';
const inks=new Set([0xe9ccb3,0xe0bc92,0xe2c09c,0xdcb388,0xe2b78e,0xe5b393,
 0xe9c69c,0xdcaa7c,0xcea16d,0xede7c4,0xca9526]);
// The upper frame left over from the early rear entrance is on a
// different footprint. Omit just its 5 beams and 23 short rods. The
// lower wire panels form a closed, continuous line on the real kerb.
// Work on a copy, retaining the order of every LOD and every vertex.
export function seatRearFence(g,tag){
 const a=g.getAttribute('position'),v=a.array;
 if(tag==='sport/basement'&&a.count===81503){
  // The undivided foundation and the service core share a coplanar top
  // and return (opposite normals) at -0.970 m. Recess only the underside,
  // leaving the mapped floor and every upward-facing navigation hit intact.
  const normal=g.getAttribute('packedNormal').array;
  let n=0;
  for(let i=0;i<a.count;i++){
   if(normal[i*4+1]===-127&&Math.abs(v[3*i+1]+.970)<.00048){
    v[3*i+1]-=.016;n++;
   }
  }
  g.userData.recess=n;
 }
 if(tag==='circulation/gateways'&&a.count===35632){
  const ix=g.index.array,levels=g.userData.levels;
  const include=i=>v[3*i+2]>220&&v[3*i+1]>12;
  const dst=new ix.constructor(ix.length),cuts=[],kept=[];
  let n=0;
  for(let j=0;j<ix.length;j+=3){
   const one=include(ix[j]),two=include(ix[j+1]),three=include(ix[j+2]);
   if(one!==two||one!==three)return;
   if(!one){dst[n++]=ix[j];dst[n++]=ix[j+1];dst[n++]=ix[j+2]}
   if(j+3===levels[cuts.length]){cuts.push((j+3-n)/3);kept.push(n)}
  }
  if(cuts.join(',')!=='40,224,336')return;
  g.setIndex(new T.BufferAttribute(dst.slice(0,n),1));
  g.userData.levels=kept;g.userData.retired=cuts;
 }
 if(tag==='sport/track'&&a.count===37228){
  const colors=g.getAttribute('pigment').array;
  // Keep the mapped stadium footprint, deck and collision height.
  // The south-end net tapers down to the existing rails at both ends.
  for(let i=26580;i<=30207;i++){
   const c=pigment(colors,i);
   if((c!==0x415256&&c!==0x252f31)||v[3*i+2]<207)return;
  }
  for(let i=26580;i<=30207;i++){
   const j=i*3,x=v[j],d=v[j+2];
   const t=T.MathUtils.smoothstep(d,215,244)*T.MathUtils.smoothstep(x,-217,-178);
   v[j+1]+=t*.54*Math.max(v[j+1]-11.55,0);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
 }
}

// Refit the two lanes to the finished clear width. At the north end a
// concrete basement return obscured almost an entire arrow. Work in the
// renderer's X / height / south coordinates, without moving either wall.
export function rampLining(g){
 const old=g.getAttribute('position'),p=old.array;
 if(old.count!==35632||Math.abs(p[5280*3]+206.067)>.02)return;
 const colors=g.getAttribute('pigment').array,n=g.getAttribute('packedNormal').array;
 const raw=g.index.array,levels=g.userData.levels,newLevels=[],retained=[];
 const spans=[5280,5440,5600,5760,5920,6080,6240,6336];
 const strip=i=>i>=5304&&i<6336&&(i-5280)%160>=24&&(i-5280)%160<96||
   i>=6372&&i<6600&&(i-6360)%60>=12||i>=6600&&i<6614;
 for(let j=0;j<raw.length;j+=3){
  const a=raw[j],b=raw[j+1],c=raw[j+2];
  if(strip(a)!==strip(b)||strip(a)!==strip(c))return;
  if(!strip(a))retained.push(a,b,c);
  if(j+3===levels[newLevels.length])newLevels.push(retained.length);
 }
 const xyz=[],rgba=[],norm=[],indices=[];
 const vertex=i=>[p[i*3],p[i*3+1],p[i*3+2]];
 const toRGB=hex=>{
  const col=new T.Color(hex);
  return [col.r,col.g,col.b].map(v=>Math.round(255*v))
 };
 const face=(corners,tone,V=[0,127,0],ao=125,ex=18)=>{
  const first=old.count+xyz.length/3,values=toRGB(tone);
  for(let i=0;i<corners.length;i++){
   xyz.push(...corners[i]);norm.push(...V,Array.isArray(ao)?ao[i]:ao);
   rgba.push(...values,ex);
   if(i>=2)indices.push(first,first+i-1,first+i);
  }
 };
 const edges=[0,1].map(j=>[...spans.map(i=>vertex(i+j)),vertex(6339-j)]);
 function side(d,j){
  const row=edges[j];
  let k=1;while(k<row.length-1&&row[k][2]>d)k++;
  const [x,,a]=row[k-1],[u,,b]=row[k];
  return x+(u-x)*(d-a)/(b-a);
 }
 const concrete=d=>d>72.28?-198.46-(d-71.85)*.12267:-197.213-(d-64.219)*.12272;
 function wall(d,j){
  if(!j)return side(d,0);
  let x=side(d,1);
  if(d>64.2)x=Math.min(x,concrete(d));
  return x;
 }
 function road(d,j){
  const l=(wall(d-1.1,0)+2*wall(d,0)+wall(d+1.1,0))*.25;
  // Ease the stripe along the narrowest point rather than tracing
  // the rectangular column as a sharp kink.
  const r=Math.min(side(d,1),-198.46-(d-71.85)*.1227+
   .38*T.MathUtils.smoothstep(72.5-d,0.,5.)+.26*T.MathUtils.smoothstep(65-d,0,6.));
  return j===-1?l+.29:j===1?r-.32:(l+r)*.5;
 }
 // Use barycentric interpolation of the exported pavement, including its
 // crossfall. There are two triangles in each sloping slab.
 const deck=[];
 for(let j=0;j<raw.length;j+=3){
  if(!spans.some(i=>raw[j]>=i&&raw[j]<i+4))continue;
  deck.push([vertex(raw[j]),vertex(raw[j+1]),vertex(raw[j+2])]);
 }
 function grade(x,d){
  let best=-Infinity,h=0;
  for(const [[X,H,Z],[u,v,w],[a,b,c]]of deck){
   const det=(u-X)*(c-Z)-(a-X)*(w-Z);
   if(Math.abs(det)<.0001)continue;
   const q=((x-X)*(c-Z)-(a-X)*(d-Z))/det,r=((u-X)*(d-Z)-(x-X)*(w-Z))/det;
   const inside=Math.min(q,r,1-q-r);
   if(inside>best){h=H+(v-H)*q+(b-H)*r;best=inside;if(inside>=0)break}
  }
  return h;
 }
 if(deck.length!==16)return;
 const floorRGB=colors.slice();
 for(const i of spans)for(let j=0;j<4;j++)floorRGB.set([39,41,43,14],(i+j)*4);
 function paint(x,d,lift=.027){return [x,grade(x,d)+lift,d]}
 for(const j of [-1,0,1]){
  const w=j===0?.046:.044;
  let last;
  for(let i=0;i<=64;i++){
   const d=80.4-(80.4-60.16)*i/64,x=road(d,j),v=[paint(x-w,d),paint(x+w,d)];
   if(last)face([last[0],last[1],v[1],v[0]],j?0xf6b63e:0xf5c264);
   last=v;
  }
 }
 for(const [start,h]of [[78.85,1.37],[66.22,1.59]]){
  for(const j of [-1,1]){
   const centre=z=>(road(z,0)+road(z,j))*.5;
   const x=centre(start),s=(centre(start-h)-centre(start+h))/(2*h);
   function point(y,w){return paint(x+j*y*s+w,start-j*y+w*s,.037)}
   for(let i=0;i<6;i++){
    const a=-h+1.42*h*i/6,b=-h+1.42*h*(i+1)/6;
    face([point(a,-.083),point(a,.083),point(b,.083),point(b,-.083)],0xfffce7)
   }
   face([point(.373*h,-.301),point(.373*h,.301),point(h,0)],0xfffce7);
  }
 }
 // Narrow alternating stripes on the photographed rubber strip.
 for(let i=0;i<22;i++){
  const x=l=>road(77.19,-1)+(road(77.19,1)-road(77.19,-1))*l/22;
  face([paint(x(i),77.256,.048),paint(x(i+1),77.256,.048),paint(x(i+1),77.088,.048),paint(x(i),77.088,.048)],i%2?0xd69f45:0x282c2b);
 }
 for(let j=0;j<2;j++){
  const normal=j?[-125,0,-21]:[122,0,33];
  const limits=j?[78.08,72.37,72.25,64.25]:[78.18,77.01,73.31,69.82,66.63,64.57];
  function sidePoint(d,height,inset=.019){
   const x=wall(d,j);
   return [x+(j?-1:1)*inset,height,d];
  }
  function patch(a,b,h0,h1,colour,ao=115,depth=.019){
   const local=(y,d)=>typeof y==='number'?y:y(d);
   face([sidePoint(a,local(h0,a),depth),sidePoint(b,local(h0,b),depth),sidePoint(b,local(h1,b),depth),sidePoint(a,local(h1,a),depth)],colour,normal,ao,8);
  }
  const level=d=>grade(wall(d,j),d);
  for(let t=1;t<limits.length;t++){
   let a=limits[t-1],b=limits[t];if(j&&t===2)continue;
   const bottom=d=>level(d)+.344;
   patch(a,b,d=>level(d)-.022,bottom,0x999c98,[53,53,102,102],.041);
   const top=d=>j&&d<66.8?3.714:Math.min(4.46,level(d)+4.67);
   patch(a,b,bottom,top,0xf3f1e9,[99,99,122,122]);
   patch(a,b,d=>level(d)+.324,bottom,0x7d827e,117,.047);
  }
  for(const d of [75.49,70.84,67.73]){
   const height=level(d)+2.32;
   patch(d+.79,d-.79,height-.146,height+.146,0xf7f6ef,125,.037);
   patch(d+.678,d-.678,height-.088,height+.092,0x7d7c76,100,.052);
   patch(d+.59,d-.59,height-.063,height+.064,0xfffef1,127,.066);
   patch(d+.54,d-.54,height-.023,height+.024,0xffffff,127,.076);
  }
 }
 const attributes=[['position',p,xyz,3,false],['packedNormal',n,norm,4,true],['pigment',floorRGB,rgba,4,true]];
 if(p.length/3+xyz.length/3>=65536)return;
 for(const [name,base,extra,size,normal]of attributes){
  const joined=new base.constructor(base.length+extra.length);
  joined.set(base);joined.set(extra,base.length);g.setAttribute(name,new T.BufferAttribute(joined,size,normal));
 }
 g.userData.lining=[(raw.length-retained.length)/3,indices.length/3];
 g.setIndex(new T.BufferAttribute(new Uint16Array([...indices,...retained]),1));
 g.userData.levels=newLevels.map(x=>x+indices.length);
 g.computeBoundingBox();g.computeBoundingSphere();
}
function pigment(colors,i){
 const j=4*i;
 return (colors[j]<<16)|(colors[j+1]<<8)|colors[j+2];
}
export function raceCoverage(g,low){
 // Draw the original top-down triangles once. Matching winding fills
 // shared edges just once. The mip chain integrates subpixel paint.
 const pos=g.getAttribute('position').array,colors=g.getAttribute('pigment').array;
 const ix=g.index.array,c=document.createElement('canvas');
 c.width=low?1024:2048;c.height=low?1664:3328;
 const ctx=c.getContext('2d',{willReadFrequently:true,alpha:true});
 const a=new Path2D(),b=new Path2D();
 const mark=new Uint8Array(colors.length/4);
 let n=0;
 for(let j=0;j<ix.length;j+=3){
  const i=ix[j],z=pos[3*i+1],k=pigment(colors,i);
  if(z<11.565||z>11.591||!inks.has(k))continue;
  const u=ix[j+1],v=ix[j+2];
  if(Math.abs(z-pos[3*u+1])>.001||Math.abs(z-pos[3*v+1])>.001||pigment(colors,u)!==k||pigment(colors,v)!==k)continue;
  let x=pos[3*i],y=pos[3*i+2],X=pos[3*u],Y=pos[3*u+2],p=pos[3*v],q=pos[3*v+2];
  if((X-x)*(q-y)-(Y-y)*(p-x)<0){[X,p]=[p,X];[Y,q]=[q,Y]}
  const path=k===0xca9526?b:a;
  path.moveTo(x,y);path.lineTo(X,Y);path.lineTo(p,q);path.closePath();
  mark[i]=mark[u]=mark[v]=255;n++;
 }
 if(n<1700||n>9000)throw Error('跑道线面数量异常 '+n);
 g.setAttribute('thinMark',new T.BufferAttribute(mark,1,true));
 const scale=c.width/112;
 ctx.setTransform(scale,0,0,scale,234*scale,-68*scale);
 ctx.fillStyle='#ff0000';ctx.fill(a);
 ctx.fillStyle='#00ff00';ctx.fill(b);
 const w=c.width,h=c.height,d=ctx.getImageData(0,0,w,h).data;
 const out=new Uint8Array(w*h*2);
 for(let i=0,j=0;i<d.length;i+=4){
  out[j++]=d[i]*d[i+3]/255+.5;
  out[j++]=d[i+1]*d[i+3]/255+.5;
 }
 c.width=c.height=1;
 const t=new T.DataTexture(out,w,h,T.RGFormat,T.UnsignedByteType);
 t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
 t.anisotropy=low?3:8;t.generateMipmaps=true;t.needsUpdate=true;
 t.userData={faces:n,width:w,height:h};
 return t;
}
// Fit from the clipped southern ribbons of court 32 only. Reprojection of
// 17 recorded exposures gave median repeats 67.65 / 76.36 mm in the plane.
// See district_weave.py and district_pitch.py. Other fences retain their LOD.
export function courtWire(g,settings){
 const a=[-172.50449,239.36801],b=[-146.83889,243.00723],z=4.30294,H=7.648;
 const width=Math.hypot(a[0]-b[0],a[1]-b[1]);
 const pos=g.getAttribute('position').array,colors=g.getAttribute('pigment').array;
 const ix=g.index.array,strip=new Set();
 for(let j=0;j<colors.length/4;j++){
  const x=pos[j*3],y=pos[j*3+1],d=pos[j*3+2];
  if(pigment(colors,j)===0x102119&&x<=b[0]+.025&&x>=a[0]-.025&&y>=z-.002&&y<=H+.016&&
     Math.abs((b[0]-a[0])*(d-a[1])-(b[1]-a[1])*(x-a[0]))<width*.023)strip.add(j);
 }
 if(strip.size!==952)throw Error('32 号场围网版本异常 '+strip.size);
 // Zero-area indices keep LOD boundaries and vertex positions available to
 // visibility tests. Never write into the shared, packed source byte array.
 const order=ix.slice();
 let nf=0;
 for(let j=0;j<ix.length;j+=3)if(strip.has(ix[j])){
  if(!strip.has(ix[j+1])||!strip.has(ix[j+2]))throw Error('围网跨过结构柱');
  order[j+1]=order[j+2]=order[j];nf++;
 }
 if(nf!==476)throw Error('围网面数异常 '+nf);
 g.setIndex(new T.BufferAttribute(order,1));
 const panel=new T.BufferGeometry();
 panel.setAttribute('position',new T.Float32BufferAttribute([
  a[0],z,a[1],b[0],z,b[1],b[0],H,b[1],a[0],H,a[1]],3));
 panel.setAttribute('uv',new T.Float32BufferAttribute([0,0,width,0,width,H-z,0,H-z],2));
 panel.setIndex([0,1,2,0,2,3]);
 const material=new T.ShaderMaterial({
  uniforms:{matte:settings.matte,opacity:settings.opacity,dusk:settings.dusk},
  side:T.DoubleSide,depthTest:true,depthWrite:false,transparent:true,forceSinglePass:true,
  vertexShader:/* glsl */`
   varying vec2 q;
   void main(){
     q=uv/vec2(.06765,.07636);
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }
  `,
  fragmentShader:/* glsl */`
   varying vec2 q;
   uniform float matte,opacity,dusk;
   // Integrate the two independent wire directions over the screen footprint.
   float strand(float t){
    float h=.033,span=max(.0005,.51*fwidth(t));
    float d=abs(fract(t+.5)-.5);
    float mask=max(0.,min(d+span,h)-max(d-span,-h))/(2.*span);
    return mix(mask,2.*h,smoothstep(.185,.52,span));
   }
   void main(){
    float a=strand(q.x+q.y),b=strand(q.x-q.y);
    float alpha=(1.-(1.-a)*(1.-b))*opacity;
    if(alpha<.001)discard;
    vec3 wire=mix(vec3(.17,.151,.147),vec3(.52,.48,.42),matte)*(1.-.35*dusk);
    gl_FragColor=vec4(wire,alpha);
    #include <colorspace_fragment>
   }
  `
 });
 const mesh=new T.Mesh(panel,material);
 mesh.name='南侧围网';mesh.renderOrder=1;mesh.matrixAutoUpdate=false;
 mesh.raycast=()=>{};
 return mesh;
}
