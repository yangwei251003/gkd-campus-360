import * as T from '../vendor/three.module.min.js';

// Heights in campus metres. Keep the ceiling face and the underside of the
// next floor above the cut. Differentiate the two decks in the library.
export const decks={
 arena_b1:{name:'体育场 · 负一层',short:'负一层',family:'arena',top:1.78,x:-236,y:-45,w:137,h:195,
    levels:['arena_b1','link_pit','link_escape']},
 arena_courts:{name:'体育场 · 中层球场',short:'中层球场',family:'arena',top:8.65,
    levels:['arena_courts','link_pit','link_south','link_stair','link_east','link_west']},
 library:{name:'图书馆 · 下层',short:'下层',family:'library',top:3.24,x:-161,y:62,w:141,h:102,
    levels:['library_lower','library_ground','link_garden','link_east-stair','link_west-stair']},
 library_upper:{name:'图书馆 · 上层连廊',short:'上层连廊',family:'library',top:7.61,x:-161,y:62,w:141,h:102,
    levels:['library_bridge','link_east-stair','link_west-stair']}
};
export function floorAt(id,h){
 if(id==='link_escape'&&h<.62||id==='arena_b1')return 'arena_b1';
 if(id==='link_pit')return h<1.48?'arena_b1':'arena_courts';
 if(id==='arena_courts'||(id==='link_west'||id==='link_east')&&h<8.19)return 'arena_courts';
 if(id==='link_east-stair'||id==='link_west-stair'||id==='library_bridge')return 'library_upper';
 if(['library_lower','library_ground','link_garden'].includes(id))return 'library';
 return '';
}

export function footprint(nav,floor){
 const d=decks[floor];
 if(!d.w)return null;
 const width=d.w*4,height=d.h*4;
 const pos=new Uint8Array(width*height);
 const tex=new T.DataTexture(pos,width,height,T.RedFormat);
 for(const layer of nav.layers){
  if(!d.levels.includes(layer.id))continue;
  for(let j=0;j<layer.height;j++){
   const y=Math.round((d.y-layer.y+j*layer.step)*4);
   if(y<0||y>=height)continue;
   for(let i=0;i<layer.width;i++){
    const a=layer.cells[j*layer.width+i];
    if(!a||a*.01-32>d.top)continue;
    const x=Math.round((layer.x-d.x+i*layer.step)*4);
    if(x>=0&&x<width)pos[y*width+x]=255;
   }
  }
 }
 // Dilate by the pedestrian clearance to avoid a false closed stripe
 // around every column. This display-only mask is never used to walk.
 const tmp=new Uint8Array(pos.length);
 for(let k=width*2+2;k<pos.length-width*2-2;k++){
  tmp[k]=Math.max(pos[k-2],pos[k-1],pos[k],pos[k+1],pos[k+2]);
 }
 for(let k=width*2;k<pos.length-width*2;k++){
  pos[k]=Math.max(tmp[k-width*2],tmp[k-width],tmp[k],tmp[k+width],tmp[k+width*2]);
 }
 tex.magFilter=T.LinearFilter;
 tex.minFilter=T.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.needsUpdate=true;
 return {tex,coord:new T.Vector4(d.x,-d.y,1/d.w,1/d.h)};
}

export const sectionInk=/* glsl */`
#ifdef SECTION_FLOOR
 if(sliceHeight<9.&&sectionUV.z>0.){
  vec2 uv=(vWorld.xz-sectionUV.xy+vec2(.125))*sectionUV.zw;
  float closed=1.-smoothstep(.14,.83,texture2D(sectionGrid,uv).r);
  float key=abs(vWorld.y+.97);
  if(sliceHeight>2.)key=sliceHeight>5.?min(abs(vWorld.y-4.18),abs(vWorld.y-4.30)):min(abs(vWorld.y),abs(vWorld.y-.7));
  float s=dot(vWorld.xz,vec2(.721,.693))*.595;
  float dw=max(fwidth(s),.0005);
  float edge=(1.-smoothstep(.036-dw*.56,.036+dw*.56,abs(fract(s)-.5)))*(1.-smoothstep(.22,.51,dw));
  vec3 ink=mix(vec3(.148,.224,.226),vec3(.305,.392,.383),edge*.69);
  if(key<.021)col=mix(col,ink,closed*.63);
 }
#endif
`;
