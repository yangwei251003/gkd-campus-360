/* Local shadow depth. Rebuild only when a light-space cell changes. Use
   the full geometry behind the viewer, irrespective of the visible draw
   list. The solar analysis and registered photo renderer never use this. */
import * as T from '../vendor/three.module.min.js';
const vertex=/*glsl*/`
varying vec2 v;
void main(){
 v=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragment=/*glsl*/`
varying vec2 v;
#ifdef LEAF
 uniform sampler2D leaf;
#endif
void main(){
 #ifdef LEAF
 if(texture2D(leaf,v).a<.405)discard;
 #endif
 gl_FragColor=vec4(1.);
}`;
const styles={vertexShader:vertex,fragmentShader:fragment,side:T.DoubleSide,colorWrite:false,depthWrite:true,blending:T.NoBlending};
export function sunlightParams(){
 return {
  shadeDepth:{value:null},toSun:{value:new T.Matrix4},rays:{value:new T.Vector3},
  shadeTexel:{value:new T.Vector4()},localLight:{value:0}
 };
}
export const shadeAt=/*glsl*/`
uniform highp sampler2D shadeDepth;
uniform mat4 toSun;
uniform vec3 rays;
uniform float localLight;
uniform vec4 shadeTexel;
// xy is in uv units. Bias is expressed in metres in the light frustum.
float compareSun(vec2 p,float reverse){
 return step(textureLod(shadeDepth,p,0.).x,reverse);
}
float directShade(vec3 eyePt,vec3 eyeN){
 if(localLight<=.0001)return 0.;
 vec3 n=eyeN*vec3(1.,1.,-1.);
 float facing=dot(n,rays);
 if(facing<.058)return 0.;
 vec3 p=eyePt*vec3(1.,1.,-1.);
 float width=shadeTexel.z;
 vec3 q=(toSun*vec4(p+n*(.009+width*1.16),1.)).xyz*.5+.5;
 float edge=min(min(q.x,q.y),min(1.-q.x,1.-q.y));
 if(edge<=.001||q.z<=0.||q.z>=1.)return 0.;
 float z=q.z-(.013+width*.338)*shadeTexel.w;
 vec2 stepSize=shadeTexel.xy;
 vec2 t=q.xy/stepSize-.5;
 vec2 base=(floor(t)+.5)*stepSize,offset=fract(t);
 float a=compareSun(base,z),b=compareSun(base+vec2(stepSize.x,0.),z);
 float c=compareSun(base+vec2(0.,stepSize.y),z),d=compareSun(base+stepSize,z);
 float k=mix(mix(a,b,offset.x),mix(c,d,offset.x),offset.y);
 return localLight*k*smoothstep(.01,.178,edge)*smoothstep(.068,.496,facing);
}
`;
export class GroundShadow{
 constructor(renderer,world,mobile){
  this.size=Math.min(renderer.capabilities.maxTextureSize,mobile?1280:2560);
  const d=new T.DepthTexture(this.size,this.size,T.UnsignedIntType);
  this.target=new T.WebGLRenderTarget(this.size,this.size,{format:T.RedFormat,depthTexture:d,
   depthBuffer:true,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  this.scene=new T.Scene();
  this.camera=new T.OrthographicCamera(-60,60,60,-60,1,1501);
  this.pos=new T.Vector3();this.dir=new T.Vector3();this.clip=new T.Matrix4();
  this.plain=new T.ShaderMaterial(styles);
  this.leaf=new T.ShaderMaterial({...styles,defines:{LEAF:1},uniforms:{leaf:{value:world.grounds.pictures.get('branches')}}});
  const g=world.grounds;
  const west=g.pictures.get('branches-west');
  if(west)this.westLeaf=new T.ShaderMaterial({...styles,defines:{LEAF:1},uniforms:{leaf:{value:west}}});
  for(const src of [...g.objects,...(g.fittings?.children||[]),...(g.fringe?.children||[])]){
   const a=src.geometry,m=new T.BufferGeometry();
   m.setAttribute('position',a.attributes.position);
   if(a.attributes.uv)m.setAttribute('uv',a.attributes.uv);
   const blocks=src.userData.visibleBlocks;
   m.setIndex(blocks?new T.BufferAttribute(blocks.source,1):a.index);
   m.boundingSphere=a.boundingSphere;m.boundingBox=a.boundingBox;
   const leaf=this.westLeaf&&src.material.uniforms?.picture?.value===west?this.westLeaf:this.leaf;
   const actor=new T.Mesh(m,src.material.defines?.TWIGS?leaf:this.plain);
   actor.matrixAutoUpdate=false;
   actor.userData={gatePart:src.userData.gatePart,tree:src.userData.type==='foliage'||src.name.startsWith('foliage/'),extras:src.parent===g.fittings,old:src.name==='landmark/shuttle',outer:src.parent===g.fringe};
   this.scene.add(actor);
  }
  this.updates=0;
 }
 render(gl,world,u){
  u.localLight.value=0;
  if(!world.live||world.cut||world.referenceView)return;
  const cam=world.camera,p=this.pos;
  const bird=world.mode==='bird',whole=bird&&world.range>255;
  const span=whole?1320:bird?416:118;
  if(whole)p.set(-146,23,16);
  else if(bird)p.set(world.aim[0],world.aim[2],-world.aim[1]);
  else p.copy(cam.position);
  const a=this.dir;
  const timed=world.grounds.settings.walkTime?.value||0;
  if(timed>.1)a.copy(world.grounds.settings.skyAxis.value);
  else if(world.dusk)a.set(-.81,.24,.49);else a.copy(world.grounds.settings.daylightAxis.value);
  a.normalize();
  // Snap world space in multiples of a cell so the local fit can never
  // swim with small camera motions. Retain the tile through a turn.
  const details=!!world.grounds.fittings?.visible,fringe=!!world.grounds.fringe?.visible;
  const k=[span,world.dusk,a.x,world.grounds.showTrim,world.trees,details,fringe].join();
  if(k!==this.key||p.distanceToSquared(this.focus)>span*span*.031){
   this.key=k;
   this.focus=p.clone();
   const light=this.camera,r=span*.5;
   light.left=light.bottom=-r;light.right=light.top=r;
   light.position.copy(p).addScaledVector(a,750);
   light.lookAt(p);light.updateProjectionMatrix();light.updateMatrixWorld(true);
   const clip=this.clip.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
   // Round the light projection to the texel grid on tile replacement.
   const te=clip.elements,proj=light.projectionMatrix.elements;
   for(const j of [12,13])proj[j]+=Math.round(.5*this.size*te[j])*2/this.size-te[j];
   light.projectionMatrixInverse.copy(light.projectionMatrix).invert();
   clip.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
   const frustum=new T.Frustum().setFromProjectionMatrix(clip);
   for(const m of this.scene.children){
    const q=m.userData;
    m.visible=(!q.gatePart||world.grounds.showTrim===(q.gatePart===1))&&(!q.tree||world.trees)&&(!q.extras||details)&&(!q.old||!details)&&
     (!q.outer||fringe)&&frustum.intersectsBox(m.geometry.boundingBox);
   }
   gl.setRenderTarget(this.target);
   gl.render(this.scene,light);
   this.updates++;
   world.canvas.dataset.shade=[this.size,span,this.updates].join(',');
  }
  u.localLight.value=timed>.1?1.29-timed:world.dusk?.5:1;
  u.shadeDepth.value=this.target.depthTexture;
  u.toSun.value.multiplyMatrices(this.clip,cam.matrixWorld);
  u.rays.value.copy(a).transformDirection(cam.matrixWorldInverse);
  u.shadeTexel.value.set(1/this.size,1/this.size,span/this.size,1/1500);
 }
 release(){
  this.target.dispose();this.westLeaf?.dispose();this.leaf.dispose();this.plain.dispose();
  for(const o of this.scene.children)o.geometry.dispose();
  this.scene.clear();
 }
}
