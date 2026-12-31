// Foot position and camera frame serve different purposes. Do not move the
// visitor or select a different video timestamp to update a place name.
function distanceTo(r,x,y){
 let inside=false,d=Infinity;
 for(let i=0,k=r.length-1;i<r.length;k=i++){
  const [u,v]=r[k],[a,b]=r[i],dx=a-u,dy=b-v;
  if((v>y)!==(b>y)&&x<u+(y-v)*dx/dy)inside=!inside;
  const t=Math.min(1,Math.max(0,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));
  d=Math.min(d,(x-u-dx*t)**2+(y-v-dy*t)**2);
 }
 return inside?-Math.sqrt(d):Math.sqrt(d);
}
function bounds(r){
 const x=r.map(p=>p[0]),y=r.map(p=>p[1]);
 return [Math.min(...x)-5,Math.min(...y)-5,Math.max(...x)+5,Math.max(...y)+5];
}
export function localPlaces(db){
 const items=[];
 function add(a,field){
  const s=db.bySlug.get(a.go);
  if(!s||!a.r?.length||!a.name)return;
  const name=a.name.trim();
  items.push({field,r:a.r,box:bounds(a.r),voids:a.void||[],s,
   place:{...s,name,note:field?'选择实景可回到球场边的拍摄路线。':'沿外墙可查看建筑。切换实景会回到附近的拍摄路线。',floor:''}});
 }
 for(const a of db.plan.areas)if(a.go&&a.kind==='court')add(a,true);
 for(const a of db.plan.buildings)if(!['st','library'].includes(a.id))add(a,false);
 return (p,layer,near,film,prev)=>{
  if(layer?.kind!=='exterior'||film.outlook)return film;
  const {x,y,z}=p;
  if(Math.hypot(x-film.en[0],y-film.en[1])<1.3&&Math.abs(z-film.en[2])<1)return film;
  let best=Infinity,pick=film;
  for(const q of items){
   const [l,b,r,t]=q.box;
   if(x<l||y<b||x>r||y>t)continue;
   // Close to the walk, preserve named entrances and junctions. Avoid
   // naming upper levels of multi-storey structures by their footprints.
   if(!q.field&&(near.distance<4.8||q.s.id===film.id&&near.distance<8.5))continue;
   if(q.field&&Math.abs(q.s.en[2]-z)>2.5)continue;
   let d=distanceTo(q.r,x,y);
   for(const h of q.voids)d=Math.max(d,-distanceTo(h,x,y));
   if(prev===q.place)d-=.68;
   if(d>(q.field ? .28 : 3.35))continue;
   const rank=Math.max(-1,d)-(q.field?7:0);
   if(rank<best){best=rank;pick=q.place}
  }
  return pick;
 };
}
