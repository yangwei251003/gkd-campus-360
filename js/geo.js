import {readRooflines} from './rooflines.js';
export const RAD = Math.PI/180;
export const clamp = (x,a,b)=>Math.max(a,Math.min(b,x));
export const angle = x=>((x+540)%360+360)%360-180;
export const bearing = (p,q)=> Math.atan2(q[0]-p[0],q[1]-p[1])/RAD;
export const dist = (p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);
export const formatTime=(x,total=false)=>{
 const t=Math.max(0,Math.floor(x+.000001)),p=q=>String(Math.floor(q)).padStart(2,'0');
 return (t>=3600||total?p(t/3600)+':':'')+p((t%3600)/60)+':'+p(t%60);
};
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Queue independent versioned files as soon as 3D is selected, never on 2D-only visits.
const pending=new Map();
const modelURL=path=>path.startsWith('assets/teaching/draw.')?path+'?v=111':path;
export function earlyAssets(){
 for(const part of [modelRoot,surfaceRoot,entryRoot,walkRoot,'assets/teaching/']){
  for(const name of ['draw.json','draw.bin']){
   const path=modelURL(part+name);
   if(!pending.has(path))pending.set(path,fetch(path).catch(()=>null));
  }
 }
 for(const path of ['assets/maps.pack',walkRoot+'nav.json',walkRoot+'nav.bin']){
  if(!pending.has(path))pending.set(path,fetch(path).catch(()=>null));
 }
}
export async function requestAsset(path){
 path=modelURL(path);
 if(!pending.has(path))return fetch(path);
 const r=pending.get(path);pending.delete(path);return (await r)||fetch(path);
}
export const GET=async(path,type='json')=>{
 const res=await requestAsset(path);if(!res.ok)throw Error(path+' · '+res.status);if(type==='arrayBuffer'&&/\/(?:nav|paths)\.bin$/.test(path))
   return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 return res[type]();
};
// Choose the whole data set once. Survey instruments retain the geometry
// used for their measurements. A visit uses its own tracks, plan and mesh.
const edition=null;
export const calibratedSite=edition==='survey';
export const districtPublished=true;
export const districtComparisonReady=true;
const comparisonPage=['/compare','/compare.html'].includes(globalThis.location?.pathname);
const districtQuery=null;
const normalPage=true;
export const visitorSite=edition==='visit'||(!edition&&districtPublished&&normalPage);
export const registeredDepth=visitorSite;
export const registeredViews=visitorSite;
export const modelRoot=visitorSite?'model/visit/':'model/';
function streetPage(path){return ['/','/index.html','/levels','/levels.html','/takes','/takes.html','/section','/section.html','/coverage','/coverage.html','/profile','/profile.html',...(districtPublished?['/compare','/compare.html']:[])].includes(path)}
export const streetDetail=visitorSite&&normalPage&&(!comparisonPage||districtComparisonReady)&&(districtQuery==='1'||(!edition&&!districtQuery&&districtPublished));
export const surfaceRoot=streetDetail?modelRoot+'street/':modelRoot;
export const buildingGroups=[
 ['宿舍与饭堂',visitorSite?
  'd12 d11 d10a d10p d10g d10b d10d d10c d6 d9b d7 d3 d5 d4 dining6 dorm5 dorm4 dorm3 dining3 dorm2 dorm1 d13p d13w d13e faculty8':
  'd12 d11 d10a d10b d10c d6 d9b d7 d3 d5 d4 dining6 dorm5 dorm4 dorm3 dining3 dorm2 dorm1 d13p d13w d13e'],
 ['教学与实训','t1 t2 t3 t4 t5 t6 t7 t8 t9a t9b a11 lab'],
 ['场馆与校门','st library admin guard guard-west'+(visitorSite?' trackshop':'')]
];
const positions=visitorSite?modelRoot:'data/';
export const dataRoot=positions;
// The gate has its own surveyed path, collisions, mesh and distances.
// Historical comparison pages retain the model used for their measurements.
export const entryReleased=true;
const entryParam=null;
export const entrySite=streetDetail&&true&&
  (entryParam==='1'||(entryReleased&&entryParam!=='0'&&!edition&&districtQuery===null));
export const entryRoot='assets/entry/';
export const navRoot=entrySite?entryRoot:surfaceRoot;
export const routeRoot=streetDetail?navRoot:positions;
// The covered passages share the surveyed video cameras, but their
// street furniture needs its own collision fields and dual-swept graph.
export const porticoReleased=true;
const detailParam=null;
export const porticoSite=entrySite&&(detailParam==='1'||(porticoReleased&&detailParam!=='0'));
export const walkRoot=porticoSite?'assets/portico/':navRoot;
export const trimRoot=porticoSite?walkRoot:'assets/gatework/';
export function sameEdition(link){
 const p=new URLSearchParams(globalThis.location?.search||'');
 if(!edition&&districtQuery===null&&entryParam===null&&detailParam===null)return link;
 const u=new URL(link,globalThis.location.href);
 for(const k of ['edition','spots','depth','points'])if(p.has(k))u.searchParams.set(k,p.get(k));
 if(streetPage(u.pathname)&&!u.searchParams.has('street')&&p.has('street'))u.searchParams.set('street',p.get('street'));
 if(streetPage(u.pathname)&&!u.searchParams.has('entry')&&(entryParam==='1'||entryParam==='0'))u.searchParams.set('entry',entryParam);
 if(streetPage(u.pathname)&&!u.searchParams.has('portico')&&/^[01]$/.test(detailParam))u.searchParams.set('portico',detailParam);
 return u.pathname+u.search+u.hash;
}
let exterior;
export function outsideRevision(){
 if(calibratedSite||visitorSite)return Promise.resolve(null);
 return exterior??=GET('model/edge.json').then(r=>{
  if(r.version!==1||r.meshes.length!==3||r.meshes.some(m=>m.tag!=='residence/dorm2')||r.plan.id!=='dorm2')throw Error('宿舍轮廓版本不一致');
  return r;
 });
}
export function lowerBound(values,x){
 let i=0,j=values.length;
 while(i<j){const m=(i+j)>>>1;if(values[m]<x)i=m+1;else j=m}
 return i;
}
export function closest(values,x){
 const i=lowerBound(values,x);
 return !i||i<values.length&&values[i]-x<x-values[i-1]?i:i-1;
}
const visitPhotos=new Set(),districtPhotos=new Set();
export const shotPath=(k,v)=>(streetDetail&&districtPhotos.has(k+'-'+v)?surfaceRoot+'views/':registeredViews&&visitPhotos.has(k+'-'+v)?modelRoot+'views/':'media/views/')+k+'/'+String(v).padStart(6,'0')+'.webp?v=110';
export const thumbPath=s=>(s.outlook?modelRoot+'fronts/':'media/thumbs/')+s.id+'.webp?v=110';
export const levelName=f=>({M:'中层',B1:'负一层',T:'顶层',R:'天台','1':'一层','2':'二层'}[f]||f);
export async function dataset(){
 const {tour,ready,plan,field}=await GET('data/guide.json?v=111');
 const extra=null,compass=null,ledger=null;
 const byKey=new Map,bySlug=new Map;
 tour.stations.forEach((s,i)=>{s.number=i;bySlug.set(s.id,s)});
 const clips=await Promise.all(tour.chapters.map(async (c,index)=>{
  const dir=entrySite&&c.id!=='0278'&&c.id!=='0279'?surfaceRoot:routeRoot;
  const encoded=Uint8Array.from(atob(c.track),x=>x.charCodeAt(0)),north=c.north;
  const raw=await new Response(new Blob([encoded]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(raw.byteLength!==Math.ceil(c.frames/20)*20)throw Error('轨迹长度不符 · '+c.id);
  const a=new Int32Array(raw),n=a.length/5;
  const quality=ready.chapters[c.id], seq=tour.stations.filter(s=>s.k===c.id);
  const frames=seq.map(s=>s.f);
  const az=new Map(c.shots.map((v,i)=>[v,north[i]]));
  for(const q of Object.values(extra?.shots||{}))if(q.k===c.id)az.set(q.f,q.az);
  const snap=quality.shots.filter(v=>az.has(v));
  const exposures=ledger?.frames?.[c.id]||{};
  const fixed=new Set(quality.shots);
  function preciseURL(f,decode=true){
   if(az.has(f)&&fixed.has(f))return shotPath(c.id,f);
   if(exposures[f])return 'assets/compare/'+exposures[f]+'-360.jpg';
   if(decode&&ready.local&&ready.inspect)return 'api/frame/'+c.id+'/'+f+'/jpg';
   return '';
  }
  // Horizontal hand-held offsets never move the collision capsule.
  // Controls use 5 Hz row indices. Hold the last sample up to the
  // exposure at the end of a partial step, with no segment wrap.
  const aim=c.yawControl,rod=c.lensOffset;
  for(const [control,scale,dim]of [[aim,100,1],[rod,1000,2]]){
   if(!control)continue;
   const {step,start,samples}=control;
   if(!streetDetail||step!==20||!Number.isInteger(start)||start<0||control.scale!==scale||
      !samples.length||start+samples.length>n||
      !samples.every(x=>(dim===1?Number.isSafeInteger(x)&&Math.abs(x)<=2000:
       x.length===2&&x.every(y=>Number.isSafeInteger(y)&&Math.abs(y)<=3100))))
      throw Error('相机偏移量异常 · '+c.id);
  }
  function yaw(f){
   if(!aim)return 0;
   const d=aim.samples,r=clamp(f/aim.step-aim.start,0,d.length-1),j=Math.floor(r);
   return (d[j]+(r-j)*(d[Math.ceil(r)]-d[j]))/aim.scale;
  }
  function lens(f){
   if(!rod)return null;
   const d=rod.samples,r=clamp(f/rod.step-rod.start,0,d.length-1),i=Math.floor(r);
   const a=d[i],b=d[Math.ceil(r)],v=r-i;
   return [(a[0]+v*(b[0]-a[0]))/rod.scale,(a[1]+v*(b[1]-a[1]))/rod.scale];
  }
  function optical(f){
   const p=at(f),shift=lens(f);
   if(shift){p[0]+=shift[0];p[1]+=shift[1]}
   return p;
  }
  function at(f){
   f=clamp(f,0,c.frames-1);
   const b=f/20,i=Math.min(n-1,Math.floor(b)),ratio=b-i;
   const j=Math.min(n-1,i+1);
   const v=m=>(a[5*i+m]*(1-ratio)+a[5*j+m]*ratio)/100;
   let course=az.has(f)?az.get(f):v(4);
   if(compass){
    const a=Math.floor(f),i=c.offset+a,j=i+(a<c.frames-1?1:0);
    course=compass[i]+(f-a)*angle(compass[j]-compass[i]);
   }
   return [v(0),v(1),v(2),v(3),course+yaw(f)];
  }
  function walk(f,r=1,d=4){
   const p=at(f);
   let q,t=f;
   do{t=clamp(t+40*r,0,c.frames-1);q=at(t)}
   while(t>0&&t<c.frames-1&&Math.abs(t-f)<1300&&dist(p,q)<d);
   return [p,q,t];
  }
  const item=Object.assign(c,{index,a,n,quality,snap,at,lens,yaw,optical,preciseURL,walk,seq,stationFrames:frames,near:f=>seq[closest(frames,f)]});
  byKey.set(c.id,item);return item;
 }));
 const approaches=[];
 let roofs=null;
 if(field){

  if(porticoSite&&field.overhead){
   const q=field.overhead;
   const valid=(r,n=2)=>Array.isArray(r)&&r.length>=n&&r.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
   if(q.v!==1||q.surface!==plan.surface||q.master!==field.master||
      ![q.roads,q.lanes,q.areas,q.buildings].every(Array.isArray)||
      !q.buildings.every(b=>valid(b.r,3)&&plan.buildings.some(p=>p.id===b.id))||
      !q.roads.every(d=>Number.isInteger(d.i)&&plan.roads[d.i])||
      !q.roads.concat(q.lanes).every(d=>valid(d.r)&&d.w>0&&d.w<25)||
      !q.areas.every(d=>valid(d.r,3)&&(!d.pitches||Array.isArray(d.pitches)&&d.pitches.every(r=>valid(r,4)&&r.length===4))&&
        (d.replaces==null||Number.isInteger(d.replaces)&&plan.areas[d.replaces]?.kind===d.kind)))throw Error('地图轮廓与已加载的三维版本不符');
   for(const {id,r,basis,observed} of q.buildings)Object.assign(plan.buildings.find(b=>b.id===id),{r,basis,observed});
   for(const {i,r,w} of q.roads)Object.assign(plan.roads[i],{r,w});
   for(const a of q.areas)if(a.replaces!=null)plan.areas[a.replaces].kind='plaza';
   plan.roads.push(...q.lanes);plan.areas.push(...q.areas);
  }
  if(porticoSite&&field.skyline&&new URLSearchParams(location.search).get('aerial')!=='0'){
   try{roofs=readRooflines(field)}
   catch{console.warn('鸟瞰视线数据未加载，沿用默认取景')}
  }
  // The stair and the lower service lane share a horizontal survey with
  // the earlier edition. Adjust only these two height channels in memory.
  if(porticoSite&&field.grading){
   const {k,start,step,scale,samples}=field.grading,clip=byKey.get(k);
   if(k!=='0284'||!clip||step!==20||scale!==100||!Array.isArray(samples)||!samples.length||
     !Number.isSafeInteger(start)||start<289||start+samples.length>415||start+samples.length>clip.n||
     !samples.every(row=>Array.isArray(row)&&row.length===2&&row.every(z=>Number.isSafeInteger(z)&&Math.abs(z)<159)))
    throw Error('13 栋入口的高度数据与路线不符');
   for(let j=0;j<samples.length;j++){
    const i=(start+j)*5;
    clip.a[i+2]+=samples[j][0];clip.a[i+3]+=samples[j][1];
   }
  }
  tour.surface??=extra.geometry;
  if(streetDetail&&(field.model!==plan.surface||tour.surface!==field.model))throw Error('详细路线与平面图版本不一致');

 }
 return {tour,ready,plan,roofs,clips,byKey,bySlug,stations:tour.stations,approaches,meshOnly:!!extra?.meshOnly,detailSites:extra?.shots||{},depthModel:extra?.geometry};
}
export function inputSurface(canvas,actions,overlay=null){
 const down=new Map;
 // The panorama contains in-scene labels created after it loads. Delegate
 // to their common parent once so a drag on a label rotates the image.
 const within=overlay?.contains(canvas);
 const listeners=within?[overlay]:[canvas,overlay].filter(Boolean);
 let lastLen=0,moved=0,button=null;
 const length=()=>{const [a,b]=[...down.values()];return Math.hypot(b[0]-a[0],b[1]-a[1])};
 function point(e){
  const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
 }
 function begin(e){
  if(e.button>0||down.has(e.pointerId))return;
  if(within&&e.target!==canvas&&!e.target.closest('#forward,#marker,#place-pins button'))return;
  canvas.setPointerCapture(e.pointerId);down.set(e.pointerId,point(e));
  if(down.size===1){
   moved=0;button=overlay?.contains(e.target)?e.target.closest('button'):null;
   actions.start?.(e)
  }
  if(down.size>=2){moved=80;lastLen=length()}
 }
 for(const el of listeners)el.addEventListener('pointerdown',begin);
 // A pointerup on a label may open a sheet under the finger. Mobile
 // browsers then dispatch a compatibility click to the new element.
 // Cancel only that redundant event, leaving the panorama, toolbar,
 // keyboard activation, double-tap zoom and normal links untouched.
 overlay?.addEventListener('touchend',e=>{
  const label=within?'#forward,#marker,#place-pins button':'button';
  if(e.cancelable&&e.target.closest(label))e.preventDefault();
 },{passive:false,capture:true});

 // The canvas captures drags that start on labels. Only stationary releases
 // activate them. Native keyboard clicks (detail zero) remain available.
 overlay?.addEventListener('click',e=>{
  if(e.detail&&(!within||e.target.closest('#forward,#marker,#place-pins button'))){
   e.stopImmediatePropagation();e.preventDefault();
  }
 },true);
 canvas.addEventListener('pointermove',e=>{
  const a=down.get(e.pointerId),p=point(e);
  if(!a){actions.hover?.(...p);return}
  down.set(e.pointerId,p);
  const dx=p[0]-a[0],dy=p[1]-a[1];
  moved+=Math.abs(dx)+Math.abs(dy);
  if(down.size===1){if(!button||moved>=6)actions.drag?.(dx,dy,e)}
  else if(down.size===2){
   const [a,b]=[...down.values()],l=length();
   if(lastLen>1&&l>1)actions.zoom?.(l/lastLen,(a[0]+b[0])/2,(a[1]+b[1])/2);
   lastLen=l;
  }
 });
 function end(e){
  if(!down.has(e.pointerId))return;
  const last=down.get(e.pointerId),release=point(e);
  moved+=Math.hypot(last[0]-release[0],last[1]-release[1]);
  down.delete(e.pointerId);
  if(!down.size){
   const tap=button;button=null;
   if(moved<6&&e.type==='pointerup'){
    if(tap){if(!tap.hidden&&tap.isConnected)tap.click()}
    else actions.tap?.(...point(e))
   }
   actions.end?.();
  }
 }
 for(const t of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(t,end);
 for(const el of listeners)el.addEventListener('wheel',e=>{
  e.preventDefault();actions.zoom?.(Math.exp(-clamp(e.deltaY*(e.deltaMode?20:1),-155,155)*.0019),...point(e))
 },{passive:false});
}
