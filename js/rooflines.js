/* Campus surface projections are referenced to the same metre grid as
   the full mesh. A roof carries no information about the floor on which
   someone stands, so the index is never used for picking or navigation. */
const RAD=Math.PI/180;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=x=>((x%360+540)%360)-180;
export function readRooflines(field){
 const info=field?.skyline;
 if(!info)return null;
 const {v,master,x,y,step,w,h,runs}=info;
 if(v!==1||master!==field.master||!(step>.1&&step<5)||![x,y].every(Number.isFinite)||
    ![w,h].every(r=>Number.isInteger(r)&&r>0&&r<=4096)||typeof runs!=='string'||runs.length>4000000)return null;
 try{
  const bytes=atob(runs),z=new Uint8Array(w*h);
  if(bytes.length%3)return null;
  let index=0;
  for(let j=0;j<bytes.length;j+=3){
   const length=bytes.charCodeAt(j)+(bytes.charCodeAt(j+1)<<8);
   if(length<1||index+length>z.length)return null;
   z.fill(bytes.charCodeAt(j+2),index,index+length);
   index+=length;
  }
  return index===z.length?new Rooflines(x,y,w,h,step,z,info.sight):null;
 }catch{return null}
}
export class Rooflines{
 constructor(x,y,w,h,step,z,sight){
  this.open=sight?.angles===36&&sight?.elevations?.length===6?sight:null;
  this.x=x;this.y=y;this.w=w;this.h=h;this.step=step;this.scale=1/step;this.z=z;
 }
 height(x,y){
  const i=Math.floor((x-this.x)*this.scale),j=Math.floor((this.y-y)*this.scale);
  return i>=0&&j>=0&&i<this.w&&j<this.h?this.z[i+j*this.w]*.5:-32;
 }
 level(p){
  // A rail or lamp has no large horizontal footprint. Require a
  // neighbourhood, not a single cell, before lifting an indoor marker.
  let h=this.height(p.x,p.y);
  const base=p.z+.76;
  if(h<base+1.24)return base;
  const a=this.height(p.x+.79,p.y),b=this.height(p.x-.79,p.y);
  const c=this.height(p.x,p.y+.79),d=this.height(p.x,p.y-.79);
  if((a>base+1)+(b>base+1)+(c>base+1)+(d>base+1)<2)return base;
  return Math.max(base,h+.65);
 }
 rise(x,y,z,az,max=138,side=0){
  const s=Math.sin(az*RAD),c=Math.cos(az*RAD);
  const x0=x+side*c,y0=y-side*s;
  let slope=0;
  // Travelling backwards from a foot point avoids tracing each candidate
  // through the whole campus. A tower beyond this bound cannot obscure it.
  const end=Math.min(max,Math.max(4,(100-z)*1.49));
  for(let d=.54;d<end;d+=d>45?.85:.46){
   const height=this.height(x0-s*d,y0-c*d);
   if(height>z){
    slope=Math.max(slope,(height-z+1.02)/d);
    if(slope>7)return 83;
   }
  }
  return Math.atan(slope)/RAD;
 }
 viewpoint(p,desired,range,base,z){
  if(!this.open||z>p.z+1.6)return null;
  const {stations,elevations,angles}=this.open;
  let ref=null,bound=1.48;
  for(const row of stations){
   const d=Math.hypot(p.x-row[0],p.y-row[1],p.z-row[2]);
   if(d<bound&&Math.abs(p.z-row[2])<.86){bound=d;ref=row}
  }
  if(!ref)return null;
  const mask=atob(ref[3]);
  if(mask.length!==elevations.length*angles)return null;
  let best=Infinity,answer=null;
  for(let i=0;i<angles;i++){
   const yaw=wrap(i*360/angles);
   const delta=Math.abs(wrap(yaw-desired));
   const turn=delta*.18;
   if(turn>best)continue;
   const limit=range*.81;
   let required=null,side=null;
   for(let j=0;j<elevations.length;j++){
    const pitch=elevations[j];
    const score=mask.charCodeAt(i*elevations.length+j);
    if(pitch<base||score<32||score>40)continue;
    const cost=turn+(pitch-base)*.78+(40-score)*3.18;
    if(cost>=best)continue;
    required??=this.rise(p.x,p.y,z,yaw,limit);
    if(required>=pitch-1.56)continue;
    side??=Math.max(this.rise(p.x,p.y,z+.16,yaw,limit,-1.09),this.rise(p.x,p.y,z+.16,yaw,limit,1.09));
    const criterion=cost+Math.max(0,side-pitch+1.2)*.39;
    if(criterion<best){
     best=criterion;answer={yaw,pitch,required,side,z,above:false,clear:score-32};
    }
   }
  }
  return answer;
 }
 suggest(p,desired,range,base=39){
  const z=this.level(p);
  const clear=this.viewpoint(p,desired,range,base,z);
  if(clear)return clear;
  const limit=range*.81;
  let best=Number.POSITIVE_INFINITY,result;
  for(let i=0;i<=30;i++){
   const diff=i===0?0:(i%2?1:-1)*12*Math.ceil(i*.5);
   const yaw=wrap(desired+diff);
   const required=this.rise(p.x,p.y,z,yaw,limit);
   const left=this.rise(p.x,p.y,z+.21,yaw,limit,-1.23);
   const right=this.rise(p.x,p.y,z+.21,yaw,limit,1.23);
   const side=Math.max(left,right);
   const pitch=clip(Math.max(base,required+3,Math.min(side+2,required+8)),base,73);
   const cost=Math.abs(diff)*.18+(pitch-base)*.851+Math.max(0,side-pitch)*.47+
     Math.max(0,required+1.1-pitch)*11+Math.max(0,required-base+4)*.081;
   if(cost<best){
    result={yaw,pitch,required,side,z,above:z>p.z+2};
    best=cost;
   }
   if(Math.abs(diff)*.18>best+3)break;
  }
  return result;
 }
 // While the visitor drags the view we leave the chosen azimuth alone.
 // Only keep the eye itself out of solid structures. The extra samples
 // around it prevent a sub-pixel step into a neighbouring tower.
 clearEye(t,az,beta,range){
  let pitch=beta;
  const s=Math.sin(az*RAD),c=Math.cos(az*RAD);
  if(t[2]+Math.sin(pitch*RAD)*range>101)return pitch;
  for(let n=0;n<14;n++){
   const d=range*Math.cos(pitch*RAD),e=t[0]-s*d,f=t[1]-c*d;
   const top=Math.max(this.height(e,f),this.height(e+.8,f),this.height(e-.8,f),
      this.height(e,f+.8),this.height(e,f-.8));
   if(t[2]+Math.sin(pitch*RAD)*range>top+1.8)return pitch;
   const needed=Math.asin(clip((top+2.3-t[2])/range,0,1))/RAD;
   pitch+=clip(needed-pitch,.75,5.);
   if(pitch>=84)return 84;
  }
  return pitch;
 }
}
export function aerialAt(w,desired,base=39){
 const p=w.p,r=w.ui.mobile()?235:171,grid=w.db.roofs;
 const pose=grid?.suggest(p,desired,r,base);
 w.fitted=false;w.range=r;w.fov=53;
 w.az=pose?.yaw??wrap(desired);
 w.el=-(pose?.pitch??base);
 w.aim=[p.x,p.y,Math.max(p.z+5.5,(pose?.z??p.z)+3.24)];
 w.canvas.dataset.orbit=[w.az.toFixed(2),w.el.toFixed(2),pose?.above?'indoor':'ground',
    pose?.required.toFixed(2)??''].join(',');
}
