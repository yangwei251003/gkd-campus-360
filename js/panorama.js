import {RAD,angle,clamp,inputSurface} from './geo.js';
import {halfExtent,fieldReport} from './lens.js';
// Top-down equirectangular pixels. Heading is clockwise from north in world space.
const vs='attribute vec2 xy;varying vec2 pos;void main(){pos=xy;gl_Position=vec4(xy,0.,1.);}';
const fs='precision highp float;varying vec2 pos;uniform sampler2D tex;uniform vec2 ext;uniform vec3 pose;'+
'uniform vec4 leftSpot,rightSpot;'+
'float fade(vec2 ray,vec4 point){return point.w*(1.-smoothstep(point.z*.62,max(.0001,point.z),distance(ray,point.xy)));}'+
'void main(){vec2 q=pos*ext;vec3 v=normalize(vec3(q.x,pose.y-q.y*pose.z,pose.z+q.y*pose.y));'+
'float u=fract(.5+pose.x+atan(v.x,v.y)*.159154943091895);float t=.5-asin(clamp(v.z,-1.,1.))*.31830988618379;'+
'vec2 uv=vec2(u,t);vec4 col=texture2D(tex,uv);'+
'if(v.z<-.54 && (leftSpot.w+rightSpot.w)>.0){'+
' vec2 ray=v.xy/(-v.z);float a=max(fade(ray,leftSpot),fade(ray,rightSpot));'+
' if(a>.001){'+
'  vec2 x=vec2(.0032/max(.28,length(v.xy)),0.),y=vec2(0.,.0064);'+
'  vec4 mid=texture2D(tex,uv+x)+texture2D(tex,uv-x)+texture2D(tex,uv+y)+texture2D(tex,uv-y);'+
'  vec4 edge=texture2D(tex,uv+x+y)+texture2D(tex,uv+x-y)+texture2D(tex,uv-x+y)+texture2D(tex,uv-x-y);'+
'  col=mix(col,(4.*col+2.*mid+edge)/16.,.90*a);'+
' }}gl_FragColor=col;}';

// Two small feathered patches in a tangent plane beneath the camera.
// Used only where a camera operator turns toward the lens. No global lower band.
function downSpots(stamp,yaw){
 const rows=stamp?.clip?.quality?.down,f=stamp?.frame||0;
 if(!rows)return [];
 const k=Math.floor(f/20)*20,step=(f-k)/20;
 const left=rows[k]||[],right=[...(rows[k+20]||[])];
 const c=Math.cos(yaw),s=Math.sin(yaw),out=[];
 function emit(x,y,r,a){if(a>0)out.push([(c*x-s*y)/1000,(c*y+s*x)/1000,r/1000,a/1000])}
 for(const [x,y,r,a] of left){
  let key=-1,d=360;
  for(const [j,[u,v]] of right.entries()){
   const gap=Math.hypot(x-u,y-v);
   if(gap<d){d=gap;key=j}
  }
  if(key<0)emit(x,y,r,a*(1-step));
  else{
   const [u,v,w,b]=right.splice(key,1)[0];
   emit(x+step*(u-x),y+step*(v-y),r+step*(w-r),a+step*(b-a))
  }
 }
 for(const [x,y,r,a] of right)emit(x,y,r,a*step);
 return out.sort((a,b)=>b[3]-a[3]).slice(0,2)
}
const none=[0,0,0,0];
const maxDpr=()=>window.innerWidth<768?1.8:1.6;
export class Panorama{
 constructor(node,onmove,fail){
  this.node=node;
  this.onmove=onmove;
  this.fail=fail;
  this.state={az:0,el:0,base:0,zoom:1};
  this.source=null;
  this.on=true;
  this.activeTouches=false;
  const opts={alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:true};
  this.g=node.getContext('webgl2',opts)||node.getContext('webgl',opts);
  if(this.g)this.setup();
  else this.flat=node.getContext('2d',{alpha:false});
  node.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;this.fail('图形设备重置，正在恢复画面')});
  node.addEventListener('webglcontextrestored',()=>{this.lost=false;this.setup();this.request(true)});
  inputSurface(node,{
   start:()=>{this.activeTouches=true},
   end:()=>{this.activeTouches=false},
   drag:(dx,dy)=>{
    const [,v]=this.ext();
    const factor=2*v/Math.max(1,node.clientHeight)/RAD;
    this.turn(-dx*factor*clamp(1/Math.cos(this.state.el*RAD),1,1.8),dy*factor)
   },
   zoom:r=>this.zoom(r)
  },node.closest('#scenery'));
  node.addEventListener('dblclick',()=>this.zoom(this.state.zoom>1.65?1/this.state.zoom:1.85));
  this.ro=new ResizeObserver(()=>this.request());this.ro.observe(node);
 }
 setup(){
  const g=this.g,prog=g.createProgram();
  for(const [type,code] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
   const shader=g.createShader(type);
   g.shaderSource(shader,code);g.compileShader(shader);
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
   g.attachShader(prog,shader);g.deleteShader(shader);
  }
  g.linkProgram(prog);
  if(!g.getProgramParameter(prog,g.LINK_STATUS))throw Error(g.getProgramInfoLog(prog));
  g.useProgram(prog);
  const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);
  g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);
  const xy=g.getAttribLocation(prog,'xy');g.enableVertexAttribArray(xy);g.vertexAttribPointer(xy,2,g.FLOAT,false,0,0);
  this.u=['ext','pose','tex','leftSpot','rightSpot'].map(n=>g.getUniformLocation(prog,n));
  const tex=g.createTexture();g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,tex);g.uniform1i(this.u[2],0);
  for(const x of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,x,g.LINEAR);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.texSubImage3D?g.REPEAT:g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
  this.max=g.getParameter(g.MAX_TEXTURE_SIZE);
  this.gltex=tex;this.dirty=true;
 }
 ext(){
  // Keep vertical field natural in landscape and enough lateral view in portrait.
  const ar=this.node.clientWidth/Math.max(1,this.node.clientHeight);
  const y=halfExtent(ar)/this.state.zoom;
  return [y*ar,y];
 }
 turn(delta,pitch=0){
  const p=this.state;
  p.az+=delta;p.el=clamp(p.el+pitch,-89.4,89.4);
  this.onmove(p);this.request();
 }
 zoom(f){
  this.state.zoom=clamp(this.state.zoom*f,Math.min(this.state.zoom,.69),4.25);this.onmove(this.state);this.request();
 }
 bind(src,base,az,el){
  const p=this.state;
  p.base=base;
  if(az!==undefined)p.az=az;
  if(el!==undefined)p.el=el;
  this.source=src;this.request(true);
 }
 screen(bearing,elevation=0){
  const s=this.state,[u,v]=this.ext(),a=angle(bearing-s.az)*RAD,p=s.el*RAD,h=elevation*RAD;
  const w=Math.cos(a)*Math.cos(h),x=Math.sin(a)*Math.cos(h),z=Math.sin(h);
  const front=w*Math.cos(p)+z*Math.sin(p);
  if(front<.01)return null;
  return [.5+.5*x/(u*front),.5-.5*(z*Math.cos(p)-w*Math.sin(p))/(v*front)];
 }
 request(upload=false){
  this.dirty ||=upload;
  if(!this.on||!this.source||this.ticket||this.lost)return;
  this.ticket=requestAnimationFrame(()=>{this.ticket=0;this.paint()});
 }
 visible(enabled){
  this.on=enabled;
  if(enabled)this.request(true);
 }
 paint(){
  const n=this.node,s=this.state,source=this.source;
  if(!this.on||this.lost||!n.clientHeight||!source)return;
  if(source.tagName==='VIDEO'&&source.readyState<2)return;
  const ratio=Math.min(maxDpr(),window.devicePixelRatio||1,Math.sqrt(3800000/(n.clientWidth*n.clientHeight)));
  const w=Math.max(1,Math.round(n.clientWidth*ratio)),h=Math.max(1,Math.round(n.clientHeight*ratio));
  if(n.width!==w||n.height!==h){n.width=w;n.height=h}
  const [a,b]=this.ext(),p=s.el*RAD;
  fieldReport(n,s.az,s.el,2*Math.atan(b)/RAD);
  const spots=downSpots(this.stamp,(s.az-s.base)*RAD);
  if(!this.g){this.software(source,w,h,a,b,p,spots);this.afterPaint?.();return}
  const g=this.g;
  if(this.dirty){
   let src=source;const w=source.videoWidth||source.naturalWidth||source.width;
   if(w>this.max){
    const c=this.downsample||=document.createElement('canvas');
    if(c.width!==this.max){c.width=this.max;c.height=this.max>>1}
    c.getContext('2d').drawImage(src,0,0,c.width,c.height);src=c;
   }
   try{
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,src);
    this.dirty=false;
   }catch(e){this.fail('当前浏览器无法显示这个视频，请切换流畅版');return}
  }
  g.viewport(0,0,w,h);g.uniform2f(this.u[0],a,b);g.uniform3f(this.u[1],angle(s.az-s.base)/360,Math.cos(p),Math.sin(p));
  g.uniform4fv(this.u[3],spots[0]||none);g.uniform4fv(this.u[4],spots[1]||none);
  g.drawArrays(g.TRIANGLES,0,3);
  this.afterPaint?.();
 }
 software(source,w,h,a,b,p,spots){
  // Low-resolution CPU fallback for machines where WebGL is unavailable.
  const img=this.fallback||=document.createElement('canvas');
  const src=this.buffer||=document.createElement('canvas');
  const X=img.width=Math.min(700,w),Y=img.height=Math.max(1,Math.round(h/w*X));
  const ctx=img.getContext('2d'),ctx2=src.getContext('2d',{willReadFrequently:true});
  if(this.dirty){
   src.width=1536;src.height=768;ctx2.drawImage(source,0,0,1536,768);
   this.raw=ctx2.getImageData(0,0,1536,768).data;
   this.dirty=false;
  }
  if(!this.raw)return;
  const out=ctx.createImageData(X,Y),cp=Math.cos(p),sp=Math.sin(p),base=angle(this.state.az-this.state.base)/360;
  const origin=new Uint32Array(this.raw.buffer),dest=new Uint32Array(out.data.buffer);
  for(let j=0;j<Y;j++){
   const v=(1-2*j/Y)*b,y=cp-v*sp,z=sp+v*cp;
   for(let i=0;i<X;i++){
    const x=(2*i/X-1)*a;
    const u=(2.5+base+Math.atan2(x,y)/6.283185307)%1;
    const t=.5-Math.asin(z/Math.sqrt(1+x*x+v*v))/Math.PI;
    const pixel=Math.min(767,Math.floor(t*768))*1536+Math.floor(u*1536);
    dest[j*X+i]=origin[pixel];
    if(z<-.54&&spots.length){
     for(const [cx,cy,r,strength] of spots){
      const weight=clamp((1-Math.hypot(x/-z-cx,y/-z-cy)/r)*2.5,0,1)*strength*.72;
      if(!weight)continue;
      for(let ch=0;ch<3;ch++){
       const idx=pixel*4+ch,k=(j*X+i)*4+ch;
       const avg=(this.raw[idx-24]+this.raw[idx+24]+this.raw[idx-24576]+(this.raw[idx+24576]??this.raw[idx]))/4;
       out.data[k]+=(avg-out.data[k])*weight
      }
     }
    }
   }
  }
  ctx.putImageData(out,0,0);this.flat.drawImage(img,0,0,w,h);
 }
}
