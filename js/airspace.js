import {ChaseRig} from './chase.js';
import {clamp} from './geo.js';

// Coordinates are east, north, up in campus metres. Use the actual triangles,
// including the undersides of bridges, and reserve the navigation grid for
// touchdown. A roof in the overview is not necessarily a walkable deck.
export class Airspace{
 constructor(world){
  this.world=world;
  this.rig=world.chase||new ChaseRig(world.grounds);
  this.border=world.db.plan.areas?.find(a=>a.kind==='boundary')?.r;
  this.extent=world.db.plan.extent;
  this.ceiling=240;
 }
 inside(x,y){
  const r=this.border;
  if(!r?.length){
   const [l,b,u,t]=this.extent;
   return x>=l&&x<=u&&y>=b&&y<=t;
  }
  let ok=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){
   const a=r[i],b=r[j];
   if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))ok=!ok;
  }
  return ok;
 }
 floor(p){
  const nav=this.world.nav;
  let foot=null;
  for(const layer of nav.layers){
   if(layer.min>p.z+.18||foot&&layer.max<foot.z)continue;
   const z=nav.sample(layer,p.x,p.y);
   if(Number.isFinite(z)&&z<=p.z+.18&&(!foot||z>foot.z))
    foot={x:p.x,y:p.y,z,layer:layer.k};
  }
  return foot;
 }
 prepare(p,reach){
  const w=this.world;
  this.rig.prepare(p.x,p.y,p.z+1,Math.max(3.2,reach,w.mode==='third'?w.back+.5:0),w.trees);
 }
 // Try a short, unobstructed correction over things like a parked bicycle.
 // Validate the whole sideways sweep and then the vertical column. Never
 // transfer the player through a roof to a navigation cell underneath.
 landingPad(p){
  this.prepare(p,7);
  for(let r=.48;r<4.4;r+=.48){
   for(let i=0;i<16;i++){
    const a=i*Math.PI/8,dx=r*Math.cos(a),dy=r*Math.sin(a);
    const pos={x:p.x+dx,y:p.y+dy,z:p.z};
    const foot=this.floor(pos);
    if(!foot||p.z-foot.z>4||!this.inside(pos.x,pos.y))continue;
    const end=this.horizontal(p,dx,dy);
    if(Math.hypot(end.x-pos.x,end.y-pos.y)>.0001)continue;
    const d=p.z+1-foot.z;
    if(this.rig.sweep(pos,p.z+1,0,1,-90,d,.24,.24)<d-.13)continue;
    return pos;
   }
  }
  return null;
 }
 vertical(p,dz){
  const up=dz>0,head=1.93,length=Math.abs(dz);
  this.prepare(p,length+1.2);
  // Begin above the feet to avoid catching the starting ground on ascent.
  const pad=up?head-1:1.085;
  const limit=this.rig.sweep(p,p.z+1,0,1,up?90:-90,length+pad,.23,.23);
  const move=clamp(limit-pad,0,length);
  const z=clamp(p.z+(up?move:-move),-2,this.ceiling);
  if(!up){
   const q=this.floor(p);
   // Nav and visual surfaces can differ slightly at stairs. Never accept
   // an interior floor beneath a solid roof or go through a railing.
   if(q&&z-q.z<.29&&q.z>=p.z-length-.31)return {foot:q,landed:true};
  }
  return {foot:{...p,z},blocked:Math.abs(z-p.z)+.0001<length};
 }
 horizontal(p,dx,dy){
  const d=Math.hypot(dx,dy);
  if(d<1e-7)return p;
  const s=dx/d,c=dy/d,pad=.32;
  this.prepare(p,d+1.2);
  // Sweep a full body, not just a sight line. Even in a slow frame this
  // can't skip a thin wall. The follow camera performs its own wider sweep.
  let distance=clamp(this.rig.sweep(p,p.z+1,-s,-c,0,d+pad,.277,.903)-pad,0,d);
  let x=p.x+s*distance,y=p.y+c*distance;
  if(!this.inside(x,y)){
   let lo=0,hi=distance;
   for(let i=0;i<8;i++){
    const m=(lo+hi)*.5;
    if(this.inside(p.x+s*m,p.y+c*m))lo=m;else hi=m;
   }
   distance=lo;x=p.x+s*lo;y=p.y+c*lo;
  }
  return distance>.0001?{...p,x,y}:p;
 }
 move(p,dx,dy){
  const q=this.horizontal(p,dx,dy);
  if(q!==p||Math.abs(dx)<.001||Math.abs(dy)<.001)return q;
  // Slide along a wall without adding speed.
  const wide=Math.abs(dx)>Math.abs(dy);
  const a=this.horizontal(p,wide?dx:0,wide?0:dy);
  return a===p?this.horizontal(p,wide?0:dx,wide?dy:0):a;
 }
}
