// Visible fixture runs in clip 0283 at the north library concourse.
// Work in the seven-degree building frame. The blue/green pool of light
// belongs to the tea tables. The warmer sources are in the recessed cafe.
// Lighting is a visual approximation; the solar simulation is independent.
export const wash=/* glsl */`
 #ifdef LIB_GALLERY
  if(walkGlow>.01 && vWorld.y<4.24){
   vec2 pt=vWorld.xz-vec2(-95.,-5.);
   vec2 local=mat2(.99254615,.12186934,.12186934,-.99254615)*pt;
   float level=vWorld.y;
   float cover=smoothstep(8.,14.7,local.y)*(1.-smoothstep(38.4,42.51,local.y));
   cover*=smoothstep(-3.1,6.47,local.x)*(1.-smoothstep(47.4,52.53,local.x));
   cover*=smoothstep(.32,.711,level)*(1.-smoothstep(3.79,4.14,level));
   vec2 a=(local-vec2(27.86,15.715))/vec2(8.46,3.75);
   vec2 b=(local-vec2(39.381,31.781))/vec2(6.333,3.29);
   vec2 c=(local-vec2(15.31,17.401))/vec2(6.822,6.748);
   float tea=exp2(-dot(a,a)*1.01);
   float counter=exp2(-dot(b,b)*1.17);
   float stair=exp2(-dot(c,c));
   vec2 aisle=abs(local-vec2(28.733,22.76));
   vec2 boxes=max(vec2(0.),aisle-vec2(12.11,8.97));
   float circulation=exp2(-.069*dot(boxes,boxes));
   float tile=1.-smoothstep(.718,.797,level);
   float top=smoothstep(3.38,3.63,level);
   float room=1.-smoothstep(.25,1.43,abs(local.y-15.)*.2+abs(local.x-34.14)*.74);
   vec3 temp=vec3(.60,.493,.382)*(.39+.49*stair+.184*circulation);
   temp+=tea*vec3(.92,1.37,1.197)+counter*vec3(.95,.614,.312);
   temp+=room*vec3(.476,.654,.452);
   temp+=vec3(.275,.249,.235)*smoothstep(32.12,37.4,local.y);
   float energy=1.+tile*.69+top*.34;
   float brightness=dot(col,vec3(.32,.56,.12));
   vec3 glow=col*temp*energy;
   vec3 diffuse=vec3(.105,.085,.066)*(.514+stair*.94+circulation*.482);
   diffuse+=tea*vec3(.164,.242,.237)+counter*vec3(.24,.14,.069);
   // Broad reflection produced by the strip fixture bank on the stone.
   vec2 mirror=local+(local-vec2(dot(vec2(.99254615,.12186934),cameraPosition.xz-vec2(-95.,-5.)),
     dot(vec2(.12186934,-.99254615),cameraPosition.xz-vec2(-95.,-5.))))*(2.83/max(.56,cameraPosition.y-.7));
   vec2 reflectance=(mirror-vec2(27.77,15.77))/vec2(7.79,5.44);
   vec3 spec=vec3(.084,.09,.085)*exp2(-dot(reflectance,reflectance));
   vec3 extra=glow+tile*(spec+diffuse*clamp(brightness*15.,.512,1.36));
   extra*=mix(vec3(1.07,.975,.84),vec3(1.18,.982,.67),tile);
   extra+=vec3(.044,.025,.012)*stair*tile;
   extra+=room*(1.-tile)*(1.-top)*(.38*col+vec3(.059,.086,.042));
   // Thin joints and the diffuse reflection along each row of fittings.
   // Fade out subpixel detail before the far side of the lobby.
   vec2 grid=local/vec2(.597,.597);
   vec2 footprint=clamp(fwidth(grid),vec2(.001),vec2(1.));
   vec2 gap=abs(fract(grid+.5)-.5);
   vec2 joints=(1.-smoothstep(vec2(.002),footprint+.004,gap))*(1.-smoothstep(.01,.247,footprint));
   float seam=max(joints.x,joints.y);
   extra+=tile*vec3(.047,.058,.055)*tea;
   col+=extra*cover*(1.-matte)*walkGlow*(1.-smoothstep(.42,.92,brightness));
   col*=1.-seam*tile*(1.-matte)*cover*.137;
  }
 #endif
`;
