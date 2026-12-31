import * as T from '../vendor/three.module.min.js';
import {decks} from './floor-cuts.js';
import {RAD,dist,clamp} from './geo.js';
export function along(clip,f){
 const lo=clip.at(Math.max(0,f-94)),hi=clip.at(Math.min(clip.frames-1,f+135));
 if(dist(lo,hi)<.4)return null;
 return Math.atan2(hi[0]-lo[0],hi[1]-lo[1])/RAD;
}
function ribbon(clip,nav){
 const pts=[],f=[],length=[],edge=[];
 const push=(j,p,q,s)=>{
  const x=q[0]-p[0],y=q[1]-p[1],l=Math.hypot(x,y);
  if(l<.22)return 0;
  const w=.28,dx=-w*y/l,dy=w*x/l;
  const ip=pts.length/3;
  for(const [a,b] of [[p,s],[q,s+l]]){
   const foot=nav.ground(a[0],a[1],a[2],.58);
   const z=(foot?.z??a[2])+.079;
   pts.push(a[0]+dx,z,-a[1]-dy,a[0]-dx,z,-a[1]+dy);length.push(b,b);edge.push(-1,1);
  }
  f.push(ip,ip+1,ip+3,ip,ip+3,ip+2);
  return l;
 };
 let last=clip.at(0),s=0;
 for(let i=20;i<clip.frames+20;i+=20){
  const p=clip.at(i);
  if(dist(last,p)<.54&&i<clip.frames)continue;
  const a=push(i,last,p,s);
  if(a){last=p;s+=a}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
 g.setAttribute('offset',new T.Float32BufferAttribute(length,1));g.setIndex(f);
 g.setAttribute('edge',new T.Float32BufferAttribute(edge,1));
 const m=new T.ShaderMaterial({
  side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  uniforms:{tint:{value:new T.Color(0xfc8145)},alpha:{value:.92},wide:{value:0},ceiling:{value:10000},foot:{value:new T.Vector3}},
  vertexShader:'attribute float offset,edge; varying float d,side,z;varying vec2 ground;void main(){z=position.y;d=offset;side=edge;ground=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform vec3 tint,foot;uniform float alpha,wide,ceiling;
  varying float d,side,z;varying vec2 ground;
  void main(){
   if(z>ceiling)discard;
   float coverage=1.;
   if(wide<.5){
    float r=abs(side);
    float x=d+.235*r;
    float dx=clamp(fwidth(x),.012,.34);
    float dy=clamp(fwidth(side),.035,.3);
    float arrow=abs(mod(x+1.15,2.3)-1.15);
    coverage=(1.-smoothstep(.70-dy,.70+dy,r))*(1.-smoothstep(.077-dx,.077+dx,arrow));
    coverage*=smoothstep(foot.z,foot.z+.46,distance(foot.xy,ground));
    if(coverage<.005)discard;
   }
   gl_FragColor=vec4(tint,coverage*alpha);
   #include <colorspace_fragment>
  }`
 });
 const o=new T.Mesh(g,m);o.renderOrder=10;
 return o;
}
export class Trails{
 constructor(scene,db,nav){
  this.db=db;
  this.trails=db.clips.map(c=>{
   if(c.level)return null;
   const o=ribbon(c,nav);scene.add(o);return o;
  });
  // Draw the active pin in screen space. It stays readable at all
  // zooms without being composited through the ground shadow pass.
  this.anchor=new T.Vector3;
  this.all=new Map;
  const base=document.getElementById('labels');base.replaceChildren();
  this.pin=document.createElement('span');this.pin.className='route-position';
  this.pin.hidden=true;this.pin.setAttribute('aria-hidden','true');base.append(this.pin);
  const roof=new Map;
  for(const b of db.plan.buildings)roof.set(b.go,Math.max(roof.get(b.go)||0,b.base+b.height));
  this.labels=db.plan.labels.map(([x,y,name,id,rank])=>{
   const st=db.bySlug.get(id);
   if(!st)return;
   const node=document.createElement('button');
   node.type='button';node.hidden=true;node.textContent=name;
   node.title='前往'+st.name;node.dataset.go=id;node.dataset.in='world';base.append(node);
   const point=new T.Vector3(x,Math.max(roof.get(id)||0,st.en[2]+3)+4,-y);
   this.all.set(id,node);
   return {id,point,rank,node,name};
  }).filter(Boolean);
  this.slices=[];
  if(!db.tour.static){
   const groups={arena_b1:['dance','pingpong','archery','fencing','boxing','taekwondo','yoga','exit','gkd'],
    arena_courts:['undercroft','fence','descent','up','backgate'],library:['libgarden','libunder','libnorth','libout','libeast'],
    library_upper:['libcourt','libdesk','libstairs','libeast','steps']};
   for(const [zone,ids]of Object.entries(groups))for(const id of ids){
    const s=db.bySlug.get(id);
    if(!s)continue;
    const node=document.createElement('button');
    node.type='button';node.textContent=s.name;node.title='进入'+s.name;node.dataset.go=id;node.dataset.in='world';node.hidden=true;
    base.append(node);this.slices.push({node,zone,id,rank:0,name:s.name,point:new T.Vector3(s.en[0],s.en[2]+1.55,-s.en[1])});
   }
  }
 }
 selectFloor(w,x,y){
  let nearest=null,r=16;
  for(const row of this.slices)if(row.zone===w.cut){
   const d=Math.hypot(x-row.point.x,y+row.point.z);
   if(d<r){r=d;nearest=row}
  }
  if(!nearest)return false;
  w.ui.choose(nearest.id,'world');
  return true;
 }
 show(w){
  const bird=w.mode==='bird',heavy=w.range>300,guide=w.guide;
  for(const [i,o] of this.trails.entries()){
   if(!o)continue;
   o.visible=!w.trip?.path&&w.trail&&(bird||i===w.clip.index)&&w.paint!=='points'&&w.detail.alpha<.87;
   const u=o.material.uniforms;
   u.ceiling.value=decks[w.cut]?.top??10000;
   u.tint.value.setHex(i===w.clip.index?0xff7136:0x1b7978);
   u.alpha.value=bird?(i===w.clip.index?1:.68):.79;u.wide.value=bird?1:0;u.foot.value.set(w.p.x,-w.p.y,w.walker.root.visible?.69:0);
  }
  const usePin=bird&&w.paint!=='points';
  
  this.pin.hidden=!usePin;
  if(bird){
   const z=w.cut||!w.db.roofs?w.p.z+.5:w.db.roofs.level(w.p);
   this.anchor.set(w.p.x,z,-w.p.y);
   const type=w.cut||((z>w.p.z+2)?'indoor':'ground');
   if(w.canvas.dataset.pinLevel!==type)w.canvas.dataset.pinLevel=type;
   
  }
  const boxes=[],width=w.canvas.clientWidth,height=w.canvas.clientHeight;
  let marker=null;
  if(usePin){
   const center=this.anchor.clone().project(w.camera);
   const x=(center.x+1)*width*.5,y=(1-center.y)*height*.5;
   this.pin.hidden=!(x>=0&&x<=width&&y>=0&&y<=height&&center.z>0&&center.z<1);
   if(!this.pin.hidden){
    this.pin.style.transform='translate3d('+x.toFixed(2)+'px,'+y.toFixed(2)+'px,0)';
    this.pin.classList.toggle('inside',w.canvas.dataset.pinLevel==='indoor'&&!heavy);
    marker=[x,y];
   }
  }
  const top=height<560?103:width<780?183:153;
  const bottom=height-(height<560?84:width<780?185:182);
  const order=this.labels.concat(this.slices).sort((a,b)=>Number(b.id===w.station.id)-Number(a.id===w.station.id)||a.rank-b.rank);
  for(const item of order){
   const node=item.node,current=w.station.id===item.id;
   let visible=w.tags&&bird&&(w.cut?w.cut===item.zone:!item.zone)&&(current||!heavy||item.rank<(width>720?2:1));
   if(w.trip?.path)visible=visible&&(item.id===w.trip.target.id||item.id===w.trip.origin.id);
   if(visible){
    const d=item.point.clone().project(w.camera),x=(d.x+1)*width*.5;
    let y=(1-d.y)*height*.5;
    const r=(item.name.length*13.1+27)*.5;
    // Labels extend upwards from their anchor and point down at the place.
    if(marker&&Math.abs(x-marker[0])<r+18&&y>=marker[1]-19&&y<marker[1]+49){
     if(current||Math.abs(y-marker[1])<11)y=marker[1]-20;
     else visible=false;
    }
    if(x<r+9||x>width-r-11||y<top||y>bottom||d.z>1||d.z<0||
       boxes.some(([cx,cy,b])=>Math.abs(x-cx)<r+b+11&&Math.abs(y-cy)<40))visible=false;
    else {
     if(x>width-88-r&&y>height*.29&&y<height*.7)visible=false;
     if(visible){
      node.style.left=x.toFixed(1)+'px';node.style.top=y.toFixed(1)+'px';
      node.classList.toggle('current',current);
      boxes.push([x,y,r]);
     }
    }
   }
   node.hidden=!visible;
  }
 }
}
