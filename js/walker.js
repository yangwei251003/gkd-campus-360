import * as T from '../vendor/three.module.min.js';
import {RAD,angle,clamp} from './geo.js';
const TAU=Math.PI*2,navy=0x2b3541,ink=0x223335,cream=0xf8efe1,coat=0x56857b,knit=0x335e5a,skin=0xc58963;
const V=(x,y,z)=>new T.Vector3(x,y,z);
const group=p=>{const g=new T.Group();p.add(g);return g};
/** Build a single vertex-coloured mesh per articulated segment to limit small draw calls. */
function section(parent,material){
 const holder=group(parent),pos=[],norm=[],col=[];
 function add(geometry,x,y,z,color,rx=0,ry=0,rz=0){
  if(geometry.index)geometry=geometry.toNonIndexed();
  geometry.rotateX(rx);geometry.rotateY(ry);geometry.rotateZ(rz);geometry.translate(x,y,z);
  const p=geometry.attributes.position,n=geometry.attributes.normal,c=new T.Color(color);
  for(let i=0;i<p.count;i++){
   pos.push(p.getX(i),p.getY(i),p.getZ(i));norm.push(n.getX(i),n.getY(i),n.getZ(i));col.push(c.r,c.g,c.b);
  }
  geometry.dispose();
 }
 function oval(x,y,z,a,b,c,color,rx=0,rz=0){
  add(new T.SphereGeometry(1,12,9).scale(a,b,c),x,y,z,color,rx,0,rz);
 }
 function tube(y,h,r1,r2,color,s=1,x=0,z=0){
  add(new T.CylinderGeometry(r1,r2,h,13).scale(1,1,s),x,y,z,color);
 }
 function cuboid(x,y,z,w,h,d,c,rx=0,rz=0){add(new T.BoxGeometry(w,h,d),x,y,z,c,rx,0,rz)}
 function finish(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  g.setAttribute('color',new T.Float32BufferAttribute(col,3));
  holder.add(new T.Mesh(g,material));return holder;
 }
 return {oval,tube,cuboid,finish};
}
export class Walker{
 constructor(scene){
  this.root=group(scene);this.root.visible=false;
  const mat=this.mat=new T.MeshLambertMaterial({vertexColors:true});
  const body=section(this.root,mat);
  body.oval(0,.009,0,.18,.125,.135,navy);
  body.tube(.242,.466,.197,.176,coat,.722);
  body.tube(.063,.066,.182,.178,knit,.764);
  body.oval(0,.441,-.008,.212,.098,.14,coat);
  body.oval(0,.494,.068,.183,.077,.105,knit);
  body.tube(.535,.159,.066,.07,skin);
  body.oval(0,.667,-.026,.109,.142,.119,skin);
  body.oval(0,.729,-.008,.119,.112,.13,0x28272b);
  body.oval(0,.687,.053,.111,.102,.079,0x312e31);
  body.oval(0,.763,-.087,.122,.039,.13,0x203c3b,.08);
  body.oval(0,.783,-.011,.12,.083,.136,0x365351);
  body.oval(0,.647,-.135,.021,.026,.029,skin);
  for(const j of [-1,1]){
   body.oval(j*.106,.653,-.009,.021,.03,.02,skin);
   body.oval(j*.042,.675,-.136,.008,.008,.005,ink);
   body.cuboid(j*.14,.357,-.092,.043,.323,.033,0x23383a,.19,j*-.087);
   body.oval(j*.142,.473,.011,.04,.065,.127,0x263837,.11);
  }
  body.oval(0,.258,.157,.157,.217,.092,0x323936);
  body.cuboid(0,.262,.18,.29,.305,.121,0x75614b,-.07);
  body.oval(0,.347,.197,.145,.062,.073,0xa27d54);
  body.oval(0,.183,.234,.141,.084,.036,0x896b49);
  body.cuboid(0,.263,.256,.072,.029,.016,0xe8cd9c);
  for(const j of [-1,1])body.cuboid(j*.093,.344,.246,.018,.097,.019,0x5e4f3b,.03);
  this.body=body.finish();
  this.sides=[-1,1].map(j=>{
   const up=section(this.root,mat),low=section(this.root,mat),shoe=section(this.root,mat);
   up.tube(-.216,.442,.094,.073,navy,.97);
   up.oval(0,-.423,0,.073,.074,.076,navy);
   low.tube(-.206,.432,.074,.056,0x303946,.96);
   low.tube(-.39,.062,.059,.058,0x222c36);
   low.tube(-.439,.053,.046,.044,cream);
   shoe.oval(0,-.036,-.052,.069,.064,.137,cream);
   shoe.oval(0,-.058,-.069,.073,.039,.147,0xfdf8ed);
   shoe.cuboid(0,-.066,-.045,.134,.031,.239,0xc2beb0);
   shoe.oval(0,-.009,.003,.067,.055,.073,0x426f67);
   const shoulder=section(this.body,mat);
   shoulder.oval(0,-.01,0,.077,.084,.088,coat);
   shoulder.tube(-.137,.277,.076,.059,coat);
   shoulder.oval(0,-.273,0,.06,.059,.061,coat);
   const arm=shoulder.finish();
   arm.position.set(j*.191,.433,0);
   const wrist=section(arm,mat);
   wrist.tube(-.117,.24,.061,.05,coat);
   wrist.tube(-.233,.052,.053,.048,knit);
   wrist.oval(0,-.297,-.009,.041,.068,.038,skin);
   const hand=wrist.finish();hand.position.y=-.274;
   return {j,arm,hand,up:up.finish(),low:low.finish(),shoe:shoe.finish()};
  });
  const shadow=new T.ShaderMaterial({
   transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
   vertexShader:'varying vec2 v; void main(){v=(uv-.5)*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 v;void main(){float r=dot(v,v);gl_FragColor=vec4(.028,.052,.051,.48*max(0.,1.-r)*(1.-r));}'
  });
  this.shadow=new T.Mesh(new T.PlaneGeometry(.85,1.22),shadow);this.shadow.rotation.x=-Math.PI*.5;
  this.shadow.position.set(.025,.047,.026);this.root.add(this.shadow);
  this.phase=.18;this.amount=0;this.yaw=0;this.last=null;
 }
 reset(p,yaw){
  this.last={...p};this.amount=0;this.yaw=yaw;this.phase=.18;
 }
 pose(p,look,dt,nav,flying=false){
  const offX=p.x-this.last.x,offY=p.y-this.last.y,d=Math.hypot(offX,offY);
  const speed=d/Math.max(.005,dt),target=clamp(speed/(flying?9:1.44),0,1);
  this.amount+=(target-this.amount)*(1.-Math.exp(-dt*15));
  const m=this.amount,fast=clamp((speed-2.2)/2.3,0,1);
  // Running has a longer swing and a shorter support phase. Keep the
  // supporting shoe fixed relative to the ground as the stride lengthens.
  const stride=clamp(1.36+(speed-1.9)*.415,1.36,3.72);
  if(!flying)this.phase=(this.phase+d/stride)%1;
  const goal=d>.001?Math.atan2(offX,offY)/RAD:look;
  this.yaw=angle(this.yaw+angle(goal-this.yaw)*(1.-Math.exp(-dt*(d>.001?13:2.1))));
  this.last={...p};
  this.root.position.set(p.x,p.z,-p.y);this.root.rotation.y=-this.yaw*RAD;
  this.shadow.visible=!flying;
  if(flying){
   // Suspend the feet and lean into horizontal motion. No running cycle or
   // contact shadow follows the character through the air.
   const hip=.92;
   this.body.position.set(0,hip,0);this.body.rotation.set(-.055-.33*m,0,0);
   for(const {j,up,low,shoe,arm,hand} of this.sides){
    const a=.08+.16*j-.23*m,b=a-.39-.19*m;
    up.position.set(.098*j,hip,0);up.rotation.set(a,0,.05*j);up.scale.y=1;
    low.position.set(.12*j,hip-.43*Math.cos(a),-.43*Math.sin(a));
    low.rotation.x=b;low.scale.y=1;
    shoe.position.set(.12*j,low.position.y-.43*Math.cos(b),low.position.z-.43*Math.sin(b));
    shoe.rotation.set(b*.57,-.1*j,0);
    arm.rotation.set(-.22-.46*m,0,j*(.26+.48*m));hand.rotation.x=.25+.1*m;
   }
   return;
  }
  const a=TAU*this.phase;
  const sway=.028*Math.sin(a)*m;
  const hip=.932-m*(.038+.018*Math.cos(2*a)+fast*.047);
  this.body.position.set(sway,hip,0);
  this.body.rotation.set(-(.053+.084*fast)*m,Math.sin(a)*.12*m,.047*m*Math.cos(a));
  const sin=Math.sin(this.yaw*RAD),cos=Math.cos(this.yaw*RAD);
  for(const side of this.sides){
   const {j,up,low,shoe,arm,hand}=side;
   const t=(this.phase+(j+1)*.25)%1;
   const stance=Math.min(.53,.75/stride),step=t<stance?t/stance:(t-stance)/(1-stance);
   // Stationary contact relative to the ground, then a forward swing with toe lift.
   const T=t<stance?(.5-step):(-.5+step*step*(3.-2.*step));
   const forward=m*T*stride*stance+.015;
   const lift=t<stance?0:Math.sin(Math.PI*step)*(.146+.091*fast)*m;
   const fx=.114*j;
   const floor=nav.ground(p.x+sin*forward+cos*fx,p.y+cos*forward-sin*fx,p.z,.29,p.layer);
   const dz=clamp((floor?.z??p.z)-p.z,-.097,.143);
   const ankle=.097+lift+dz;
   const ay=hip-ankle;
   const maxleg=.844,stretch=Math.min(maxleg,Math.max(.12,Math.hypot(ay,forward)));
   const aim=Math.atan2(forward,ay),bend=Math.acos(stretch/maxleg);
   const thigh=aim+bend,shin=aim-bend;
   const gap=stretch/Math.max(Math.hypot(ay,forward),.02)*(.868/maxleg);
   up.position.set(sway+.098*j,hip,0);up.rotation.set(thigh,0,.015*j);up.scale.y=1/gap;
   low.position.set(.108*j+sway*.4,hip-.434*Math.cos(thigh)/gap,-.434*Math.sin(thigh)/gap);
   low.rotation.x=shin;low.scale.y=1/gap;
   shoe.position.set(fx,ankle,-forward);shoe.rotation.set(t<stance?0:-.41*m*Math.sin(TAU*step),-.09*j,0);
   arm.rotation.x=-.39*Math.cos(TAU*t)*m-.09;arm.rotation.z=.107*j;
   hand.rotation.x=.29+.19*m+.54*fast+.14*Math.sin(TAU*t)*m;
  }
 }
}
