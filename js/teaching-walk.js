import {patchLevels,reconcile} from './ground-walk.js';
/* ENU in metres. Navigation follows a smooth envelope through the stone
 * tread centres. Do not alter the filmed hallway north of the staircase. */
const c=.99254615164,s=.121869343405;
const between=(v,a,b)=>v>=a&&v<=b;
const outerBase=(y)=>.435-.14*Math.max(0,Math.min(1,(y-29)/9));
function stair(x,y,old){
 if(x< -16.38||y<4.33||y>39.28)return old;
 if(x<-14.204){
  const base=outerBase(y),spread=.285*Math.max(0,5-(x+16.32)/.353);
  if(!between(y,5.5-spread,37.5+spread))return old;
  return base+(1.389-base)*Math.min(1,(x+16.32+.1765)/2.118);
 }
 if(!between(y,5.36,37.64))return old;
 if(x<-10.39){
  if(x>-14.16&&(y<7.78||y>34.88))return null;
  return 1.389;
 }
 if(y<7.78||y>34.88)return null;
 if(x< -5.18){
  if(between(y,16.48,26.02))return null;
  return Math.min(2.331,1.389+.157*(x+10.39+.1775)/.355);
 }
 return x< -1.39?Math.min(3.611,2.331+.16*(x+5.18+.1745)/.349):null;
}
export const teachingGarden=[
 [-41.5,66.2,.675,2.23,1.66],[-32.37,64.82,.483,1.73,1.19],[-26.3,76.5,.407,2.44,1.47],
 [-38.2,79.66,.571,1.95,1.31],[-16,68.18,.436,1.86,1.29],[-15.37,86.42,.294,1.66,1.15],[-29.55,89.24,.292,1.44,.96]
];
function west(x,y,old){
 if(x< -2&&y>60){
  for(const [u,v,,r] of teachingGarden)if((u-x)**2+(v-y)**2<(r+.38)**2)return null;
  for(const [u,v] of [[-45.85,74.21],[-20.53,81.34],[-35.07,70.41]])if(Math.abs(x-u)<1.91&&Math.abs(y-v)<.687)return null;
  return old;
 }
 if(y<39.45&&x> -1.365)return null;
 if(y<39.45&&x<.12)return stair(x,y,old);
 if(x>-1.41&&y>44.13&&y<53.24)return null;
 if(y>64.09&&y<105&&x>-.87)return null;
 if(y>64&&y<105&&x> -1.775&&Math.abs(y-65.079-Math.round((y-65.079)/4.697)*4.697)<.642)return null;
 if(Math.abs(x+17)<.82&&between(y,44,54)){
  for(const t of [45.11,49.09,53.07])if((x+17)**2+(y-t)**2<.558)return null;
 }
 return old;
}
function east(x,y,old){
 if(between(x,105.2,117.71)&&between(y,51.17,69.96)){
  if(!between(y,51.95,68.96)||x>117.24)return null;
  if(Math.abs(x-115.052)<.66){
   for(const t of [54.712,58.511,64.839,68.336])if(Math.abs(t-y)<.59)return null;
  }
  if((x-114.187)**2+Math.min((y-55.811)**2,(y-65.684)**2)<1.13)return null;
  return .343;
 }
 if(between(x,87.24,96.67)&&between(y,49.74,50.68))return null;
 if(between(x,92.04,95.87)&&between(y,72.97,75.74))return null;
 if(between(x,85.16,96.51)&&between(y,77.846,78.67))return null;
 if((Math.abs(x-98.039)<.763||Math.abs(x-105.981)<.763)&&(Math.abs(y-45.787)<.75||Math.abs(y-48.667)<.77))return null;
 if(old==null)return null;
 if((between(x,86.19,105.68)&&between(y,52.37,68.61))||
    (between(x,94.17,105.68)&&between(y,44.11,52.37))||
    (between(x,95.35,105.57)&&between(y,68.61,93.42))||
    (between(x,84.73,95.35)&&between(y,68.61,78.13))||
    (between(x,76.31,86.19)&&between(y,54.44,64.36)))return Math.max(.343,old);
 return old;
}
export function patchTeachingWalk(layers){
 const g=layers[0];
 if(g?.id!=='yard'||g.step!==.5)return;
 const edit=(westEdge,eastEdge,southEdge,northEdge,fn)=>{
  const from=Math.max(0,Math.floor((westEdge-g.x)*g.s));
  const end=Math.min(g.width-1,Math.ceil((eastEdge-g.x)*g.s));
  const top=Math.max(0,Math.floor((g.y-northEdge)*g.s));
  const bottom=Math.min(g.height-1,Math.ceil((g.y-southEdge)*g.s));
  for(let j=top;j<=bottom;j++)for(let i=from;i<=end;i++){
   const u=g.x+i*g.step+386,v=g.y-j*g.step-103;
   const x=c*u-s*v,y=s*u+c*v;
   const k=j*g.width+i,old=g.cells[k];
   if(fn===west&&(!between(x,-48.6,.16)||!between(y,.04,105.2)))continue;
   const z=fn(x,y,old?old*.01-32:null);
   g.cells[k]=z==null?0:Math.round(3200+100*z);
  }
 };
 edit(-429,-371,101,211,west);
 edit(-309,-255,130,190,east);
 patchLevels(layers);
}

export function connectTeaching(net,nav,sweep){
 if(net.hasTeaching)return;
 net.hasTeaching=true;
 // The new doors lie outside the old graph. A reversible, swept branch
 // at the base, each landing and the doors allows navigation back out.
 const link=(a,b)=>{
  const p=net.v[a],q=net.v[b];
  if(!sweep(nav,p,q)||!sweep(nav,q,p))return false;
  const r=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z),w=Math.ceil(1300*r);
  net.next[a].push([b,w,r,3]);net.next[b].push([a,w,r,3]);return true;
 };
 const point=(x,y,z)=>{
  const p=nav.ground(c*x+s*y-386,-s*x+c*y+103,z,.56);
  if(!p)return -1;
  const i=net.v.length;net.v.push({...p,kind:3});net.next.push([]);
  return i;
 };
 const nearest=(i)=>{
  if(i<0)return;
  const p=net.v[i],options=[];
  for(let j=0;j<net.m.vertices;j++){
   const q=net.v[j],d=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
   if(d<15)options.push([d,j]);
  }
  let count=0;
  for(const [,j]of options.sort((a,b)=>a[0]-b[0]))if(link(i,j)&&++count===3)break;
 };
 for(const y of [11.89,29.93]){
  let prev=-1;
  for(const [x,z]of [[-18.01,.41],[-16.47,.43],[-14.12,1.389],[-10.49,1.389],[-8.21,2.331],[-5.21,2.331],[-2.34,3.611],[-1.86,3.611]]){
   const i=point(x,y,z);
   if(i<0)break;
   if(prev<0)nearest(i);else link(prev,i);
   prev=i;
  }
 }
 nearest(point(111.48,61.24,.343));
 reconcile(net,nav,sweep,point,nearest,link);
}
