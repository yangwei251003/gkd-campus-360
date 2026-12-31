// The ground beside the west gate was observed twice. These masks are
// in local metres and use the same point of origin as the camera fit.
// No map image, screen-space feature or camera-facing billboard is used.
export const localWest=/* glsl */`
#if defined(ENTRY_GROUND) || defined(ENTRY_STRIPES) || defined(ENTRY_CREEK) || defined(ENTRY_WALL)
 vec2 westXY(vec3 position){
  vec2 en=vec2(position.x,-position.z)-vec2(-564.293005139,193.677708659);
  return mat2(.831367622,.555722841,-.555722841,.831367622)*en;
 }
#endif
`;
export const westJunction=/* glsl */`
 // A planting bed follows the south curb behind the crossing. In particular,
 // preserve both stems at (37.94,-21.58), (39.58,-25.33).
 float jet=smoothstep(-35.86,-30.097,q.y);
 float xEdge=mix(36.64,38.14,jet)+2.71*smoothstep(-31.03,-24.75,q.y)
             -1.581*smoothstep(-24.41,-20.85,q.y);
 vec2 root=vec2(xEdge-q.x,-20.691-q.y);
 float rim=min(root.x,root.y);
 rim-=.64*pow(clamp(1.-abs(root.x-root.y)/2.56,0.,1.),2.);
 float band=clamp(fwidth(rim),.011,.346);
 float end=smoothstep(-37.4,-36.43,q.y)*smoothstep(29.2,32.45,q.x);
 vec3 vergeCol=vec3(.243,.277,.082)*stain*(.89+.21*fleck);
 vec3 planted=mix(vec3(.495,.457,.376),vergeCol,smoothstep(.135-band,.135+band,rim));
 col=mix(col,planted,end*smoothstep(-band,band,rim));
 // Inbound crossing. Make the asphalt and its shoulder meet along a
 // common radius. No white stripe can run through the bicycle stand.
 float widthX=clamp(fwidth(q.x),.008,.32);
 float roundR=length(q-vec2(31.21,21.43))-6.439;
 float toe=smoothstep(-widthX,widthX,roundR)*smoothstep(31.22,32.05,q.x);
 toe*=1.-smoothstep(45.697,45.874,q.x);
 toe*=smoothstep(13.87,14.42,q.y)*(1.-smoothstep(17.65,18.045,q.y));
 vec3 asphalt=texture2D(tarmac,q/5.919).rgb*vec3(.1912,.1878,.1981);
 col=mix(col,asphalt,toe);
`;
export const bridgeColour=/* glsl */`
 #ifdef ENTRY_STRIPES
  vec2 walk=westXY(vWorld);
  if(walk.x>31.431&&walk.x<37.593&&walk.y>14.368&&walk.y<18.097&&
     length(walk-vec2(31.21,21.43))<6.519)discard;
 #endif
 #ifdef ENTRY_WALL
  vec2 wall=westXY(vWorld);
  float bankZ=vWorld.y-2.64;
  if(bankZ<.246&&wall.x>-9.8&&wall.x<10.){
   float arch=1.-smoothstep(.18,1.184,min(abs(wall.y-7.154),abs(wall.y+8.191)));
   float pipe=abs(fract((wall.x-.27)/3.73)-.5);
   float seam=smoothstep(.046,.067,pipe);
   float side=smoothstep(6.29,6.74,abs(wall.x-.365));
   float shadow=(1.-smoothstep(-.807,-.422,bankZ))*seam*arch*(1.-side);
   float highWater=1.-smoothstep(-1.142,-.49,bankZ);
   float row=floor(bankZ*3.94);
   float mortar=1.-smoothstep(.01,.053,min(abs(fract(wall.x+wall.y+.327*row)-.5),abs(fract(3.94*bankZ)-.5)));
   float grit=hash(floor(vWorld*vec3(21.,32.,22.)));
   float moss=1.-smoothstep(-1.48,-.845,bankZ);
   col*=vec3(.691,.684,.655)*(.94+.245*grit);
   col*=1.-.22*mortar*(1.-smoothstep(17.,38.,r));
   col*=mix(vec3(1.),vec3(.324,.544,.421),highWater+.143*moss);
   col*=1.-shadow*.821;
  }
 #endif
 #ifdef ENTRY_CREEK
  vec2 canal=westXY(vWorld);
  float toDeck=min(abs(canal.y-7.15),abs(canal.y+8.19));
  float toes=7.09-abs(canal.x-.365);
  float light=smoothstep(-.01,3.45,toDeck)*smoothstep(-.08,2.13,toes);
  float grain=hash(floor(vWorld*27.));
  float delta=sin(9.81*canal.x+sin(3.097*canal.y)+3.*canal.y);
  delta+=.354*cos(14.53*canal.y+7.63*canal.x);
  float wave=sin(38.87*canal.y+1.264*delta+5.26*canal.x)+.53*delta;
  float pitch=clamp(-V.y/max(.02,r),0.,1.);
  vec3 wash=mix(vec3(.053,.111,.087),vec3(.028,.054,.051),smoothstep(.14,.66,pitch));
  wash=mix(wash,vec3(.139,.116,.064),.79*(1.-smoothstep(.01,1.04,toes)));
  wash=mix(wash,vec3(.188,.239,.177),.153*(1.-smoothstep(.05,.846,pitch)));
  wash*=.26+.74*light;
  wash+=vec3(.0035,.0063,.0051)*(wave*.77+grain-.53)*(1.-smoothstep(10.,54.,r));
  col=mix(wash,col,(1.-smoothstep(.19,.38,col.g))*.078+.19*smoothstep(.22,.43,col.g));
 #endif
`;
// Orthorectified pavement at the seam with the horse roundabout.
// Measured in three 0278 views (56883, 57269 and 57525). Work on
// the receiving ground itself so that paint does not float over slopes.
export const westCourt=/* glsl */`
 #ifdef ENTRY_GROUND
 if(xy.x>126.85&&xy.x<151.4&&abs(xy.y)<17.4){
  float u=xy.x, v=xy.y;
  float aa=clamp(length(fwidth(xy))*.32,.009,.44);
  float t=max(0.,u-134.);
  float edge=6.73+.0296*t*t;
  float dist=edge-abs(v+.106);
  float under=smoothstep(126.86,129.69,u)*(1.-smoothstep(145.38,151.21,u));
  float pave=smoothstep(-3.66,-2.41,dist)*under;
  #ifdef PIAZZA
   // In the blend, the shoulder must stay outside the vehicle lane.
   // Otherwise the paving grid bleeds into the tarmac at half coverage.
   pave*=1.-smoothstep(-aa,aa,dist);
  #endif
  vec3 paving=texture2D(pavers,xy/4.72).rgb*vec3(.669,.582,.482);
  col=mix(col,paving,pave);
  float coverage=smoothstep(-aa,aa,dist);
  vec3 asphalt=texture2D(tarmac,xy/5.919).rgb*vec3(.1912,.1878,.1981);
  float patina=hash(floor(vWorld*9.78));
  asphalt*=.97+.073*patina;
  col=mix(col,asphalt,coverage*under);
  float stripe=max(abs(u-142.627)-2.458,abs(fract((v-.126)/1.008+.5)-.5)-.222);
  float bars=max(stripe,max(v-7.625,-v-9.319));
  float stop=max(abs(u-137.953-v*.031)-.164,abs(v+4.21)-4.291);
  float centre=max(abs(v+.049)-.068,u-137.859);
  float shoulder=abs(dist-.195)-.068;
  float lines=max(abs(v+3.388)-.081,u-137.989);
  float broken=max(abs(v-3.275)-.076,abs(fract((u-128.)/6.112+.5)-.5)*6.112-.982);
  broken=max(broken,u-138.073);
  float farSide=abs(v+3.381)-1.658;
  float arrowAxis=abs(farSide);
  float neck=max(abs(u-133.36)-.941,arrowAxis-.072);
  float wedge=max(abs(u-134.618)-.506,arrowAxis-.346*(135.122-u));
  float arrow=min(neck,wedge);
  float white=min(min(min(lines,broken),min(stop,shoulder)),min(bars,arrow));
  float paint=under*coverage;
  col=mix(col,vec3(.949,.615,.198),paint*(1.-smoothstep(-aa,aa,centre)));
  col=mix(col,vec3(.866,.819,.703)*(.94+.079*patina),paint*(1.-smoothstep(-aa,aa,white)));
 }
 #endif
`;
export function gateMaterial(item){
 switch(item.tag){
  case 'west/street-paint':return 'ENTRY_STRIPES';
  case 'west/water':return 'ENTRY_CREEK';
  case 'west/terrain':if(item.mat==='solid')return 'ENTRY_WALL';
 }
 return '';
}
