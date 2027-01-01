import {incline} from './ground-profile.js';
const c=.992546151641322,s=.121869343405147;
const lerp=(v,a,b)=>Math.min(1,Math.max(0,(v-a)/(b-a)));
const box=(x,y,a,b,l,h)=>x>=a&&x<=b&&y>=l&&y<=h;
const map=(x,y,arena)=>[c*x+s*y-(arena?176:386),-s*x+c*y+(arena?-161:103)];
export function rampAt(x,y){
 let best=1e6,height=0;
 for(let i=1;i<incline.length;i++){
  const [a,b,h]=incline[i-1],[u,v,z]=incline[i],dx=u-a,dy=v-b;
  const t=lerp(dx*(x-a)+dy*(y-b),0,dx*dx+dy*dy);
  const e=(x-a-dx*t)**2+(y-b-dy*t)**2;
  if(e<best){best=e;height=h+(z-h)*t}
 }
 return [Math.sqrt(best),height]
}
function adjust(layer,arena,x0,x1,y0,y1,fn){
 if(!layer)return;
 const a=map(x0,y1,arena),b=map(x1,y0,arena);
 const l=Math.max(0,Math.floor((a[0]-layer.x-(y1-y0)*s)*layer.s)),r=Math.min(layer.width-1,Math.ceil((b[0]-layer.x+(y1-y0)*s)*layer.s));
 const t=Math.max(0,Math.floor((layer.y-a[1])*layer.s)),bottom=Math.min(layer.height-1,Math.ceil((layer.y-b[1])*layer.s));
 for(let j=t;j<=bottom;j++)for(let i=l;i<=r;i++){
  const u=layer.x+i*layer.step+(arena?176:386),v=layer.y-j*layer.step-(arena?-161:103);
  const x=c*u-s*v,y=s*u+c*v;
  if(!box(x,y,x0,x1,y0,y1))continue;
  const idx=i+j*layer.width,old=layer.cells[idx];
  const value=fn(x,y,old?old*.01-32:null);
  layer.cells[idx]=value==null?0:Math.round((32+value)*100)
 }
}
export function patchLevels(layers){
 const select=id=>layers.find(l=>l.id===id);
 const yard=select('yard'),lane=select('link_east'),courts=select('arena_courts'),track=select('arena_track');
 if(!lane||!yard)return;
 adjust(lane,true,4,59,76,107,(x,y)=>{
  const [d,h]=rampAt(x,y);
  return d<2.26&&x>=6.08&&y>78.91?h:null
 });
 adjust(courts,true,3,40,75,105,(x,y,old)=>{
  if(x<10.8&&x>4.03&&y>=97.22&&y<101.45)return 4.223;
  if(x>10.8&&y>97.49&&rampAt(x,y)[1]<6.56)return null;
  if(box(x,y,11.23,27.24,87.47,88.35))return null;
  if(Math.abs(y-89.651)<.8&&[6.12,15.18,24.31,33.39].some(a=>Math.abs(x-a)<.78))return null;
  return old
 });
 for(const [a,b,v] of [[-29.1,-3.32,-67.45],[-29.1,-3.32,-50.08],[-20.5,32.1,80.43]]){
  adjust(courts,true,a,b,v-.38,v+.38,(x,y,old)=>{
   const centers=v>0?[-16.91,-7.84,1.29,10.38,19.46,28.52]:v< -60?[-16.05,-7.018]:[-25.1,-16.05,-7.018];
   return centers.some(q=>Math.abs(q-x)<3.57)?null:old
  })
 }
 adjust(track,true,48.02,56.1,76.87,90,(x,y,old)=>{
  if(x>50.32&&x<55.21&&y<83.98)return 11.55;
  if(y>83.95&&x>48.55)return null;
  return old
 });
 for(const [a,b,u,v] of [[446.10,-390,401.5,-392.5],[515.1,-355.9,466.1,-358.1]]){
  const L=Math.hypot(u-a,v-b),A=(u-a)/L,B=(v-b)/L;
  adjust(yard,false,u-4,a+3,b-14,b+3,(x,y,old)=>{
   const t=(x-a)*A+(y-b)*B,n=(y-b)*A-(x-a)*B;
   return t>-.12&&t<L-11.03&&n>-.41&&n<9.54?null:old
  })
 }
 adjust(yard,false,188.4,200.5,218.35,226.76,(x,y,old)=>{
  if(x<193.02||x>199.85||y<220.9)return old;
  if(Math.abs(y-224.46)<.85&&[193.65,198.58].some(k=>Math.abs(x-k)<.86))return null;
  return .89
 });
 adjust(yard,false,153,218,155,211,(x,y,old)=>{
  if(box(x,y,160,189.05,202.26,208.56)||box(x,y,179.6,196.33,177.04,204.16))return null;
  if(box(x,y,182.32,214.8,160.44,164.29)){
   for(const [u,v,l,h] of [[213.66,205.67,1.5,3.75],[205.67,199.68,3.75,5.67],[199.68,193.71,5.67,8.022]])
    if(x>=v&&x<=u)return l+(h-l)*lerp(x,u,v+1.52);
   return x<194?8.022:1.5
  }
  if(box(x,y,214.27,216.24,159.5,165.73))return 1.48;
  if(box(x,y,192.97,214,158.9,160.44))return null;
  return old
 });
 adjust(yard,false,218.5,244,130,164,(x,y,old)=>{
  if(x>236.85&&x<240.04&&y>137.57&&y<139.81)return 2.978;
  if(x<237.1){
   if(x>225.55&&x<236.08&&Math.abs(y-143.46)<3.48-(x-225.55)*.307)return null;
   if(y>149.07-.102*(x-219.13)&&y<153.73&&x<236.21)return null;
   if(x>226.56&&x<235.35&&y>131.87&&y<137.28)return null;
   if(y>=137.61&&y<=139.81&&x>=228.21)return 2+.978*lerp(x,228.26,230.94);
   if(y>154.31&&y<161.28&&x>=230.15)return 2+.978*lerp(x,230.04,232.72);
   if(x>225.07&&x<236.75&&y>137.21&&y<153.85)return 2;
  }
  if(x>236.97&&y>154.31&&y<161.28&&x<242.05)return 2.978+1.255*lerp(x,236.97,239.74);
  return old
 });
 adjust(yard,false,59,117,-8,47,(x,y,old)=>{
  if(box(x,y,60.82,65.17,-2.44,3.43))return null;
  if(box(x,y,61.18,64.48,3.47,10.57))return null;
  if(box(x,y,65.1,71.69,-1.88,5.63))return .22+.35*lerp(y,1.22,5.14);
  if(box(x,y,64.55,70.18,3.2,10.19))return .566;
  if(box(x,y,71.75,75.67,1.22,7.67))return .229;
  if(box(x,y,68.64,77.76,7.7,8.53))return null;
  if(box(x,y,64.57,67.38,10.18,17.38))return .581;
  if(box(x,y,70.14,72.06,3.36,9.1))return .57-.34*lerp(x,70.35,71.79);
  if(box(x,y,107.47,117.22,14,17.43)){
   if(y<14.84||x>116.35||y>16.83&&(Math.abs(x-107.7)<.72||Math.abs(x-112.5)<.72))return null;
   return .22
  }
  if(Math.abs(x-70.032)<.49&&Math.abs(y-3.13)<.5)return null;
  if(box(x,y,107.47,116.42,37.3,46.5)){
   if(y>45.4&&(Math.abs(x-107.82)<.7||Math.abs(x-112.41)<.7))return null;
   if(Math.abs(y-37.19)<.72&&(Math.abs(x-107.7)<.72||Math.abs(x-112.5)<.72))return null;
   return .23
  }
  if(box(x,y,91.99,115.61,17.43,37.3)){
   for(const u of [92.12,96.1,100.27,107.7,112.5])for(const v of [17.62,31.46,37.19]){
    if(v===37.19&&(u===96.1||u===100.27))continue;
    if(Math.abs(x-u)<.68&&Math.abs(y-v)<.68)return null
   }
   if(x<92.56||box(x,y,96.51,99.76,19.41,28.84)||box(x,y,106.42,110.2,23.12,29.53)||box(x,y,107.31,111.77,33.15,36.74))return null;
   return .228
  }
  return old
 })
}


// The original graph includes shortcuts through the new turf, walls and nets.
// Validate only changed districts so other routes stay cheap to initialise.
export function reconcile(net,nav,sweep,point,nearest,link){
 const blocked=new Set(),changed=new Set();
 for(const [i,p] of net.v.entries()){
  const arena=p.y<0&&p.x<0,u=p.x+(arena?176:386),v=p.y+(arena?161:-103);
  const x=c*u-s*v,y=s*u+c*v;
  if(arena?!(p.z>3.73&&(box(x,y,-33,63,72,108)||box(x,y,-33,36,-83,-40))):
    !(box(x,y,56,121,-10,49)||box(x,y,152,248,126,231)||box(x,y,394,520,-413,-346)))continue;
  changed.add(i);
  const q=nav.ground(p.x,p.y,p.z,.44,p.layer);
  if(!q){blocked.add(i);continue}
  p.z=q.z;p.layer=q.layer;
 }
 const trimmed=new Set(changed);
 for(const i of changed){
  const p=net.v[i];
  for(const [j] of net.next[i]){
   trimmed.add(j);
   if(j<i&&changed.has(j))continue;
   const t=net.v[j];
   if(!sweep(nav,p,t)||!sweep(nav,t,p))blocked.add(i+':'+j)
  }
 }
 for(const [i,edges]of net.next.entries()){
  if(!trimmed.has(i))continue;
  if(blocked.has(i)){net.next[i]=[];continue}
  net.next[i]=edges.filter(([j])=>!blocked.has(j)&&!blocked.has(i+':'+j)&&!blocked.has(j+':'+i))
 }
 for(const [y,steps]of [
  [162.1,[[215.29,1.49],[213.66,1.5],[207.19,3.75],[205.67,3.75],[201.2,5.67],[199.68,5.67],[195.23,8.022],[193.71,8.022],[187.23,8.022]]],
  [157.19,[[226.43,2],[230.21,2],[232.88,2.98],[237.07,2.98],[239.97,4.23],[241.3,4.23]]],
  [138.62,[[225.25,2],[228.46,2],[231.13,2.98],[236.2,2.98]]],
  [5.33,[[78.86,.22],[73.24,.22],[71.74,.23],[70.31,.57],[65.87,.57]]]
 ]){
  let prev=-1;
  for(const [x,z] of steps){
   const i=point(x,y,z);
   if(i<0)break;
   if(prev<0)nearest(i);else link(prev,i);
   prev=i
  }
  if(y===5.33&&prev>=0)nearest(prev);
 }
}
