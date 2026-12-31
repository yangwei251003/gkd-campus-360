import {clamp,dist,RAD,closest,visitorSite,surfaceRoot} from './geo.js';
import {bindControls} from './controls.js';
function fitCanvas(node,scaleMax=2){
 const w=node.clientWidth,h=node.clientHeight;
 if(!w||!h)return;
 const d=Math.min(scaleMax,window.devicePixelRatio||1);
 if(node.width!==Math.round(w*d))node.width=Math.round(w*d);
 if(node.height!==Math.round(h*d))node.height=Math.round(h*d);
 const g=node.getContext('2d',{alpha:false});
 g.setTransform(d,0,0,d,0,0);
 return {g,w,h};
}
const line=(a,close=true)=>{
 const p=new Path2D();
 for(let j=0;j<a.length;j++)p[j?'lineTo':'moveTo'](a[j][0],-a[j][1]);
 if(close)p.closePath();return p;
};
const inks={boundary:'#e9ebdd',lake:'#91c9d5',plaza:'#e6dfce',track:'#c97e61',field:'#9acc96',court:'#86b7b0',grove:'#b6d5ad',yard:'#d5d3c5',uav:'#c9d8b7',grass:'#b5d79b'};
function dot(g,x,y,r,fill,stroke,lw=1){
 g.beginPath();g.arc(x,y,r,0,Math.PI*2);
 if(fill){g.fillStyle=fill;g.fill()}
 if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke()}
}
function drawBasketball(g,p,s){
 const [[x,y],[a,b],,[c,d]]=p;
 g.save();
 g.transform((a-x)/28,(y-b)/28,(c-x)/15,(y-d)/15,x,-y);
 g.strokeStyle='#fffef1';g.lineWidth=Math.max(.095,Math.min(.52,1/s));
 g.strokeRect(0,0,28,15);g.beginPath();g.moveTo(14,0);g.lineTo(14,15);g.stroke();
 if(s>1.7){
  dot(g,14,7.5,1.8,null,g.strokeStyle,g.lineWidth);
  for(let i=0;i<2;i++){
   g.strokeRect(0,5.05,5.8,4.9);
   if(s>3.5){
    g.beginPath();g.arc(5.8,7.5,1.8,-Math.PI/2,Math.PI/2);g.stroke();
    g.beginPath();g.moveTo(0,.9);g.arc(1.575,7.5,6.746,-1.357,1.357);g.lineTo(0,14.1);g.stroke();
   }
   g.translate(28,15);g.rotate(Math.PI);
  }
 }
 g.restore();
}
function racePrint(d){
 const turf=line(d.turf),base=line(d.outline),bands=[];
 for(const [id,sections]of Object.entries(d.bands)){
  const shape=new Path2D();
  for(const contours of sections)for(const part of contours)shape.addPath(line(part));
  bands.push({id,shape});
 }
 return (g,s)=>{
  g.save();
  g.fillStyle='#c98166';g.fill(base);
  g.fillStyle='#99c88e';g.fill(turf);
  g.lineJoin='round';
  for(const {id,shape}of bands){
   if((id==='sprint'&&s<2.3)||(id==='coach'&&s<1.8)||(id==='lanes'&&s<1.18))continue;
   g.fillStyle=g.strokeStyle=id==='coach'?'#f0c070':'#fff4dc';
   g.fill(shape,'evenodd');
   if(s<8){
    g.lineWidth=Math.min(.8,(id==='lanes'?.38:.65)/s);
    g.stroke(shape);
   }
  }
  g.restore();
 };
}
function miniTrack(g,p){
 const m=p.r;
 // Use the feature's own centre and approximate north-south axis.
 const xs=m.map(q=>q[0]),ys=m.map(q=>q[1]),x=(Math.min(...xs)+Math.max(...xs))/2,y=-(Math.min(...ys)+Math.max(...ys))/2;
 const w=Math.max(12,(Math.max(...xs)-Math.min(...xs))*.79),h=(Math.max(...ys)-Math.min(...ys))*.92;
 g.save();g.translate(x,y);g.rotate(7*RAD);
 for(let i=0;i<4;i++){
  g.strokeStyle='#ffeed2';g.lineWidth=.6;g.beginPath();g.roundRect(-w*.5+2*i,-h*.5+2*i,w-4*i,h-4*i,w*.44-2*i);g.stroke();
 }
 g.fillStyle='#94c589';g.beginPath();g.roundRect(-w*.5+8,-h*.5+8,w-16,h-16,w*.34);g.fill();
 g.strokeStyle='#fffdde';g.lineWidth=1;g.strokeRect(-.31*w,-.29*h,.62*w,.58*h);
 g.beginPath();g.moveTo(-.31*w,0);g.lineTo(.31*w,0);g.stroke();
 dot(g,0,0,8,null,'#fffdde');g.restore();
}
export class Atlas{
 constructor(app,map,mini,select){
  this.app=app;this.map=map;this.mini=mini;this.select=select;
  this.data=app.plan;this.open=false;this.scale=1;this.side=0;
  this.context=(this.data.context||[]).map(f=>({...f,path:line(f.r,false)}));
  this.areas=this.data.areas.map(f=>({...f,path:line(f.r)}));
  this.roads=this.data.roads.map(f=>({...f,path:line(f.r,false)}));
  this.struct=this.data.buildings.map(f=>{
   const path=line(f.r);for(const h of f.void||[])path.addPath(line(h));
   for(const face of f.parts||[]){
    path.addPath(line(face.r));for(const h of face.void||[])path.addPath(line(h));
   }
   return {...f,path};
  });
  this.paths=app.clips.filter(c=>!c.level).map(c=>{
   const q=new Path2D();
   for(let i=0;i<c.n;i+=3)q[i?'lineTo':'moveTo'](c.a[5*i]/100,-c.a[5*i+1]/100);
   return {c,path:q};
  });
  this.labels=[...this.data.labels].sort((a,b)=>a[4]-b[4]);
  this.labelsHit=[];
  this.state=null;this.fit();
  if(visitorSite)fetch(surfaceRoot+'racing.json').then(r=>r.ok?r.json():null).then(d=>{
   if(!d)return;
   this.racing=racePrint(d);this.miniCache=null;
   this.map.dataset.racing=d.mesh;this.draw();
  }).catch(()=>{});
  this.inspectControls=new URLSearchParams(location.search).get('study')==='lens';
  this.resetControls=bindControls(map,{
   enabled:()=>this.open,
   transform:(...args)=>this.zoom(...args),tap:(x,y)=>this.pick(x,y),hover:(x,y)=>this.hover(x,y)
  });
  this.ro=new ResizeObserver(()=>{
   this.miniCache=null;
   if(this.open&&this.fitted)this.fit();else this.draw();
  });
  this.ro.observe(map);this.ro.observe(mini);
 }
 rect(){
  const {clientWidth:w,clientHeight:h}=this.map;
  const l=this.side,t=w<740?123:86,b=w<740?172:120;
  return {w,h,l,t,b,mid:[.5*(l+w),(h+t-b)/2]};
 }
 fit(){
  const [a,b,c,d]=this.data.extent,{w,h,l,t,b:bottom}=this.rect();
  this.center=[(a+c)*.5,(d+b)*.5];
  const scale=Math.min((w-l-28)/(c-a),(h-t-bottom)/(d-b));
  this.min=Math.max(.14,scale*.72);this.scale=Math.max(.22,scale);
  this.fitted=true;this.draw();
 }
 show(on,side=0){
  if(!on)this.resetControls();
  this.open=on;this.side=side;
  if(on&&!this.used){this.fit();this.used=true}
  if(on&&this.fitted)this.fit();
  this.draw();
 }
 limit(){
  this.fitted=false;
  const [x,y,z,w]=this.data.extent;
  this.center=[clamp(this.center[0],x,z),clamp(this.center[1],y,w)];
 }
 zoom(m,x,y,dx=0,dy=0){
  const mid=this.rect().mid;const f=clamp(this.scale*m,this.min,22);
  if(x==null)[x,y]=mid;
  this.center[0]+=(x-dx-mid[0])/this.scale-(x-mid[0])/f;
  this.center[1]-=(y-dy-mid[1])/this.scale-(y-mid[1])/f;
  this.scale=f;this.limit();this.draw();
 }
 focus(pos,scale){
  this.center=pos.slice(0,2);
  this.scale=clamp(scale||Math.max(this.scale,3.2),this.min,22);this.limit();this.draw();
 }
 set(clip,p,az,station,marked=null){
  this.state={clip,p,az,station,marked};
  this.draw();
 }
 draw(){
  if(!this.pending)this.pending=requestAnimationFrame(()=>{
   this.pending=0;
   if(this.state)this.render(!this.open);
  });
 }
 bg(g,w,h,s,cx,cy,mini){
  g.fillStyle='#dbe6d5';g.fillRect(0,0,w,h);
  g.save();g.translate(cx,cy);g.scale(s,s);g.lineJoin='round';g.lineCap='round';
  if(!mini){
   const tile=s>.8?100:200;
   g.beginPath();
   for(let i=Math.ceil(-cx/s/tile);i<=(w-cx)/s/tile;i++){g.moveTo(i*tile,-cy/s);g.lineTo(i*tile,(h-cy)/s)}
   for(let i=Math.ceil(-cy/s/tile);i<=(h-cy)/s/tile;i++){g.moveTo(-cx/s,i*tile);g.lineTo((w-cx)/s,i*tile)}
   g.strokeStyle='#91a98c3b';g.lineWidth=.75/s;g.stroke();
  }
  for(const pass of [0,1])for(const q of this.context){
   g.strokeStyle=({rail:pass?'#e4e1ce':'#adab9e',stream:pass?'#91c6d0':'#7bb4c1'})[q.kind]||(pass?'#fdfcf5':'#cfd2bf');
   g.lineWidth=({rail:2.2,stream:8,trunk:12,tertiary:9,street:6})[q.kind]+(pass?0:2);g.stroke(q.path);
  }
  for(const a of [...this.areas].sort((a,b)=>(a.kind==='lake'?1:0)-(b.kind==='lake'?1:0))){
   g.fillStyle=inks[a.kind]||'#d4dccb';g.fill(a.path);
   if(a.kind==='boundary'||a.kind==='lake'){
    g.strokeStyle=a.kind==='lake'?'#73b5be':'#acbda6';g.lineWidth=1.1/s;g.stroke(a.path);
   }
   if(a.kind==='grove'&&!mini){
    g.save();g.clip(a.path);let seed=517;
    const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
    const xs=a.r.map(v=>v[0]),ys=a.r.map(v=>v[1]),x=Math.min(...xs),y=Math.min(...ys),sx=Math.max(...xs)-x,sy=Math.max(...ys)-y;
    for(let i=0;i<Math.min(500,.02*sx*sy);i++)dot(g,x+rand()*sx,-y-rand()*sy,rand()*4+2,i%2?'#95c2934f':'#d2e5bb84');
    g.restore();
   }
   if(a.kind==='court'&&!a.pitches){
    g.save();g.clip(a.path);
    const x=Math.min(...a.r.map(v=>v[0])),y=-Math.max(...a.r.map(v=>v[1]));
    g.translate(x+8,y);g.rotate(.16);g.strokeStyle='#f6faf0c0';g.lineWidth=.53;
    for(let a=-1;a<6;a++)for(let b=-1;b<5;b++){
     g.strokeRect(a*19+1,b*31+2,16,27);g.strokeRect(a*19+1,b*31+2,16,13.5);
    }g.restore();
   }
  }
  for(let i=0;i<2;i++)for(const r of this.roads){
   g.strokeStyle=i===0?'#d8d7c8':r.kind==='path'?'#f8f3e4':'#fffdf5';
   g.lineWidth=r.w+(i?0:1.5);g.stroke(r.path);
  }
  for(const a of this.areas)if(a.pitches){
   g.fillStyle=inks.court;g.fill(a.path);
   for(const p of a.pitches)drawBasketball(g,p,s);
  }
  for(const q of this.struct){
   if(q.skin==='stadium')continue;
   g.save();g.translate(1.3,2);g.fillStyle='#a4a7958c';g.fill(q.path,'evenodd');g.restore();
   g.fillStyle=q.skin==='lib'?'#dfb694':q.skin==='glass'?'#bac8bc':q.skin==='yellow'||q.skin==='cafe'?'#e6bf91':'#d4cbbb';
   g.strokeStyle=mini?'#b5ad9c':'#aca28f';g.lineWidth=Math.min(1.1,1.1/s);
   g.fill(q.path,'evenodd');g.stroke(q.path);
  }
  if(this.racing)this.racing(g,s);
  else if(!visitorSite)for(const p of this.areas)if(p.kind==='track')miniTrack(g,p);
  g.restore();
 }
 render(mini){
  const params=fitCanvas(mini?this.mini:this.map);if(!params)return;
  const {g,w,h}=params,{p,az,clip,marked}=this.state;
  const s=mini?Math.min(w/245,1.5):this.scale;
  const mid=mini?[w/2,h/2]:this.rect().mid;
  const center=mini?p:this.center,cx=mid[0]-center[0]*s,cy=mid[1]+center[1]*s;
  if(this.inspectControls&&!mini)this.map.dataset.focus=[...center,s].map(v=>v.toFixed(4)).join(',');
  const xy=pos=>[cx+s*pos[0],cy-s*pos[1]];
  // Miniature base is cached over a larger extent, so camera yaw only repaints the marker.
  if(mini){
   const c=this.miniCache;
   if(!c||c.w!==w||c.h!==h||dist(c.p,p)*s>Math.min(w,h)*.38){
    const canvas=document.createElement('canvas');canvas.width=4*w;canvas.height=4*h;
    const q=canvas.getContext('2d');q.scale(2,2);
    this.bg(q,2*w,2*h,s,w-p[0]*s,h+p[1]*s,true);
    this.miniCache={canvas,p:p.slice(),w,h};
   }
   const u=this.miniCache;
   g.drawImage(u.canvas,-w*.5+(u.p[0]-p[0])*s,-h*.5+(p[1]-u.p[1])*s,2*w,2*h);
  }else this.bg(g,w,h,s,cx,cy,false);
  g.save();g.translate(cx,cy);g.scale(s,s);g.lineJoin=g.lineCap='round';
  if(mini&&this.tripRoute){
   g.lineWidth=5.6/s;g.strokeStyle='#234b3c';g.stroke(this.tripRoute);
   g.lineWidth=3.2/s;g.strokeStyle='#50efb9';g.stroke(this.tripRoute);
  }else for(const active of [false,true]){
   for(const c of this.paths){
    if((clip.id===c.c.id)!==active)continue;
    g.lineWidth=(mini?3.9:active?6.3:4.5)/s;g.strokeStyle='#fffcf1d9';g.stroke(c.path);
    g.lineWidth=(mini?2.2:active?3.5:2.3)/s;
    g.strokeStyle=active?'#e5653d':mini?'#36786fcc':'#2d7164d9';g.stroke(c.path);
   }
  }
  g.restore();
  if(!mini){
   if(s>3.25){
    for(const c of this.app.clips.filter(v=>!v.level)){
     let prev=null;
     for(const f of c.snap){
      const a=xy(c.at(f));
      if(a[0]<this.side||a[0]>w||a[1]<0||a[1]>h||prev&&dist(prev,a)<12)continue;
      dot(g,...a,2.6,'#fffbf3',c===clip?'#d8532b':'#216655',1.4);prev=a;
     }
    }
   }
   for(const pt of this.app.stations){
    if(pt.floor==='R'&&pt!==marked&&s<1.9)continue;
    const pos=xy(pt.en);
    dot(g,...pos,clamp(2+s,2.4,4.5),pt.k===clip.id?'#d35b34':'#2a6c5c','#fffef8',1.45);
   }
   this.drawText(g,w,h,s,xy,marked);
   const tick=[1,2,5,10,20,25,50,100,200,500].filter(n=>n*s<112).pop()||1;
   const el=document.querySelector('#scale');el.textContent=tick+' m';el.style.width=tick*s+'px';
  }
  if(!mini&&marked){
   const [px,py]=xy(marked.en);
   dot(g,px,py,11,'#e664403d','#ed643b',2);dot(g,px,py,5,'#f0643e','white',2);
  }
  const [x,y]=xy(p);
  g.save();g.translate(x,y);g.rotate(az*RAD);
  const r=mini?30:42,gr=g.createRadialGradient(0,0,3,0,0,r);
  gr.addColorStop(0,'#ff6337e6');gr.addColorStop(1,'#fd6b2c00');g.fillStyle=gr;
  g.beginPath();g.moveTo(0,0);g.arc(0,0,r,-2.21,-.93);g.closePath();g.fill();
  g.shadowColor='#21493655';g.shadowBlur=5;
  dot(g,0,0,mini?7.5:9,'#fffef7','#fff',1);
  g.shadowBlur=0;g.fillStyle='#ef5d33';g.beginPath();g.moveTo(0,-12);g.lineTo(6,5);g.lineTo(0,2.5);g.lineTo(-6,5);g.closePath();g.fill();g.restore();
 }
 drawText(g,w,h,s,xy,selected){
  this.labelsHit=[];
  const entries=[...this.labels];
  if(s>2.1){
   for(const pt of this.app.stations)entries.push([...pt.en.slice(0,2),pt.name,pt.id,3]);
  }
  const chosen=new Set;
  if(selected)entries.unshift([...selected.en.slice(0,2),selected.name,selected.id,-1]);
  for(const [x0,y0,text,slug,importance] of entries){
   if((selected?.id===slug&&importance>=0)||(chosen.has(slug)&&importance>1)||(!selected&&importance===3&&s<3.2))continue;
   let [x,y]=xy([x0,y0]);
   const active=importance<0;
   if(active||importance===3)y-=25;
   const size=active?14:importance===0?14:importance===1?13:12;
   g.font=(active||importance<2?'600 ':'500 ')+size+'px "Microsoft YaHei",system-ui,sans-serif';
   const L=g.measureText(text).width*.5+(active?12:4),H=active?14:11;
   if(x-L<this.side+2||x+L>w-(this.labelRight??5)||y-H<(this.labelTop??(w<740?104:79))||y+H>h-25)continue;
   if(this.labelsHit.some(a=>Math.abs(x-a.x)<a.L+L+5&&Math.abs(y-a.y)<a.H+H+3))continue;
   if(active){
    g.beginPath();g.roundRect(x-L,y-H,L*2,H*2,10);g.fillStyle='#173f36';g.fill();
   }
   g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
   if(!active){g.lineWidth=3.6;g.strokeStyle='#fffdf3e8';g.strokeText(text,x,y)}
   g.fillStyle=active?'#fffdf7':importance>=2?'#435e51':'#163d32';g.fillText(text,x,y);
   this.labelsHit.push({x,y,L,H,slug});chosen.add(slug);
  }
 }
 labelAt(x,y){return this.labelsHit.find(a=>Math.abs(a.x-x)<a.L+4&&Math.abs(a.y-y)<a.H+3)}
 hover(x,y){this.map.style.cursor=this.labelAt(x,y)?'pointer':'grab'}
 pick(x,y){
  const label=this.labelAt(x,y);
  const marked=this.state?.marked,mid=this.rect().mid;
  // A selected pin remains selectable even beside an overlaid building label or a different floor.
  if(marked&&Math.hypot(x-mid[0]-(marked.en[0]-this.center[0])*this.scale,y-mid[1]+(marked.en[1]-this.center[1])*this.scale)<=13){
   this.select(marked.target||{slug:marked.id});return;
  }
  if(label){this.select(marked?.id===label.slug&&marked.target||{slug:label.slug});return}
  const [mx,my]=this.rect().mid,s=this.scale;
  const p=[this.center[0]+(x-mx)/s,this.center[1]+(my-y)/s];
  let best=Infinity,shot=null;
  for(const c of this.app.clips)for(const v of c.snap){
   const d=dist(c.at(v),p);
   if(d<best){best=d;shot={k:c.id,f:v}}
  }
  const stop=this.app.stations.filter(t=>t.floor!=='R'||t===marked||s>=1.9).reduce((a,b)=>dist(a.en,p)<dist(b.en,p)?a:b);
  if(dist(stop.en,p)*s<=Math.min(12,Math.max(7,s*1.5))){this.select({slug:stop.id});return}
  if(best*s<11&&shot){this.select(shot);return}
  const g=this.map.getContext('2d');g.save();g.resetTransform();
  const b=this.struct.find(a=>g.isPointInPath(a.path,p[0],-p[1],'evenodd'))||
   this.areas.find(a=>a.go&&g.isPointInPath(a.path,p[0],-p[1]));g.restore();
  if(b)this.select({slug:b.go});
  else if(best*s<42&&shot)this.select(shot);
  else this.focus(p,s*1.55);
 }
}
