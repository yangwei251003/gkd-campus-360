import * as T from '../vendor/three.module.min.js';
import {PathNet,attachObservations} from './paths.js';
import {angle,clamp,esc,levelName,RAD} from './geo.js';
import {icon} from './icons.js';
const $=s=>document.querySelector(s);
const units=m=>m<1000?Math.round(m)+' 米':(m/1000).toFixed(2)+' 公里';
const mark=f=>f==='R'?'天台':levelName(f||'');
const norm=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/栋|号|座|层|\s/g,'');
const readable=p=>p.name+(mark(p.floor)&&!p.name.includes(mark(p.floor))?' · '+mark(p.floor):'');
function stripe(plan,nav){
 const g=new T.BufferGeometry(),positions=[],sides=[],range=[],idx=[],levels=[];
 const samples=[];
 for(let i=0;i<plan.total;i+=.24)samples.push(i);
 if(plan.total-samples.at(-1)<.04)samples.pop();
 samples.push(plan.total);
 for(let i=0;i<samples.length;i++){
  const m=samples[i],p=plan.point(m),n=plan.point(m+.35),b=plan.point(m-.35);
  const a=Math.atan2(n.x-b.x,n.y-b.y);
  for(const s of [-1,1]){
   positions.push(p.x,p.z+.145,-p.y);
   sides.push(Math.cos(a)*s,Math.sin(a)*s,s);range.push(m)
   levels.push(({basement:1,lower:1,middle:2,upper:2,slope:3,track:4})[nav.layers[p.layer].kind]||0);
  }
  const j=2*i;
  if(i)idx.push(j-2,j-1,j,j,j-1,j+1)
 }
 for(const [name,values,n]of [['position',positions,3],['edge',sides,3],['offset',range,1],['floorCode',levels,1]])g.setAttribute(name,new T.Float32BufferAttribute(values,n));
 g.setIndex(idx);
 const mat=new T.ShaderMaterial({
  uniforms:{done:{value:0},radius:{value:.26},behind:{value:0},bird:{value:0},foot:{value:new T.Vector3}},
  side:T.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,
  vertexShader:'attribute vec3 edge;attribute float offset,floorCode; varying float d,side,zone;uniform float radius;varying vec2 ground; void main(){d=offset;zone=floorCode; side=edge.z; vec3 p=position;p.xz+=edge.xy*radius;ground=p.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
  fragmentShader:'varying float d,side,zone; uniform float done,radius,behind,bird; varying vec2 ground;uniform vec3 foot;void main(){if(distance(ground,foot.xy)<foot.z)discard;float seg=max(3.15,radius*7.7);float f=fract((d+radius*.8*abs(side))/seg);bool was=d<done-.28; bool rim=abs(side)>.80;bool tip=f>.5&&f<.59&&abs(side)<.61;if(behind>.5&&fract(d/seg)>.72)discard;vec3 route=bird<.5||zone<.5?vec3(.073,.88,.62):zone<1.5?vec3(.32,.50,1.):zone<2.5?vec3(1.,.53,.06):zone<3.5?vec3(1.,.92,.68):vec3(.073,.88,.62);vec3 color=was?vec3(.038,.08,.065):rim?vec3(.009,.06,.06):tip?vec3(1.):route;gl_FragColor=vec4(color,was?.35:.97-.09*behind);\n#include <colorspace_fragment>\n}'
 });
 const group=new T.Group(),line=new T.Mesh(g,mat);
 line.renderOrder=14;line.frustumCulled=false;group.add(line);
 const ghost=mat.clone();ghost.depthFunc=T.GreaterDepth;ghost.uniforms.behind.value=1;
 const hidden=new T.Mesh(g,ghost);
 hidden.renderOrder=13;hidden.frustumCulled=false;group.add(hidden);
 const aim=plan.point(plan.total),beacon=new T.Group;
 group.add(beacon);beacon.position.set(aim.x,aim.z+.25,-aim.y);
 function dot(r,h,y,color){
  const b=new T.Mesh(new T.CylinderGeometry(r,r,h,24),new T.MeshBasicMaterial({color,depthWrite:false,transparent:true}));
  b.renderOrder=16+y;b.position.y=y;beacon.add(b)
 }
 dot(.64,.19,0,0xfff9e8);dot(.45,.22,.1,0x147b63);dot(.04,1.6,.9,0xfff9e8);dot(.18,.37,1.76,0x12cb8d);
 return {group,update(w,s){
   const bird=w.mode==='bird',x=bird?clamp(w.range*.0047,.43,9.4):.27;
   for(const m of [mat,ghost]){
    m.uniforms.done.value=s;m.uniforms.radius.value=x;m.uniforms.bird.value=bird?1:0;m.uniforms.foot.value.set(w.p.x,-w.p.y,w.walker.root.visible?.69:0);
   }
   hidden.visible=bird;
   group.visible=w.detail.alpha<.7&&w.paint!=='points';
   beacon.scale.setScalar(bird?x*2.36:1);
   for(const c of beacon.children)c.material.depthTest=!bird;
   beacon.visible=bird||plan.total-s>1.08
  },dispose(){group.removeFromParent();group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}}
}
export class Destination{
 constructor(w){
  this.w=w;this.db=w.db;this.speed=1;this.sequence=0;this.path=null;this.moving=false;
  $('#walk-end').onclick=()=>this.clear();
  $('#walk-speed').onclick=()=>{this.speed=this.speed===1?2:this.speed===2?3:1;this.hud(true)};
  $('#walk-state').onclick=()=>this.describe()
 }
 async obtain(){
  if(this.net)return this.net;
  try{
   const net=await (this.loading??=PathNet.load());
   return this.net=attachObservations(net,this.w.nav,this.db.approaches||[])
  }catch(e){this.loading=null;throw e}
 }
 async choose(goal=null,launch=false){
  const w=this.w,db=this.db;
  if(w.flying){w.ui.say('降落后就能从当前位置规划步行路线。');return}
  const seq=++this.sequence;
  w.stop();w.target=null;
  let net;
  try{net=await this.obtain()}catch(e){w.ui.say('步行路径数据未能载入，可沿原拍摄路线前进');return}
  if(seq!==this.sequence||!w.live)return;
  const stops=[...db.stations,...(db.approaches||[])].filter(s=>net.stops[s.id]>=0);
  let origin=null,tree=net.from(w.p,w.nav),book=w.ui.menus;
  const target=db.bySlug.get(goal);
  if(target&&net.stops[target.id]<0){w.ui.say('该机位位于独立楼顶，请从地点目录打开');return}
  const row=s=>'<option value="'+esc(s.id)+'">'+esc(readable(s))+'</option>';
  const targetData=s=>(s.name+' '+s.tags+' '+mark(s.floor)+' '+db.byKey.get(s.k).title);
  const count=s=>net.distance(tree,s.id);
  const selectPlace=s=>{
   const path=net.plan(tree,s.id,w.nav);
   if(!path){w.ui.say('这里没有可连通的步行线');return}
   if(path.total<.82){w.ui.say('已经到达这个位置');return}
   book.close(true);
   if(origin)w.position(db.byKey.get(origin.k),origin.f,origin.az,w.mode);
   this.prepare(path,s,origin||w.station,launch)
  };
  if(target&&tree&&count(target)>.85&&Number.isFinite(count(target))){selectPlace(target);return}
  const hint=tree?'按模型中的行程排序。楼顶没有连续通道，请从地点目录打开。':'当前位置没有连通的步行线。请选择一个地面或室内起点。';
  book.panel('规划步行路线','<div id="walking"><p>'+hint+'</p><label for="walk-from">从哪里出发</label><select id="walk-from">'+(tree?'<option value="">当前位置 · '+esc(w.station.name)+'附近</option>':'<option value="">选择起点</option>')+stops.map(row).join('')+'</select><label for="walk-find">去哪里</label><input id="walk-find" type="search" autocomplete="off" placeholder="搜索建筑、场馆或楼层"><div id="walk-list"></div><small>仅供三维场景游览。距离与楼层以估算模型为准。</small></div>');
  const list=$('#walk-list'),input=$('#walk-find'),from=$('#walk-from');
  if(target)input.value=target.name;
  const filter=()=>{
   const find=norm(input.value);
   const rows=stops.filter(s=>norm(targetData(s)).includes(find)&&count(s)>.82&&Number.isFinite(count(s))).sort((a,b)=>count(a)-count(b));
   list.innerHTML=rows.map(s=>'<button class="row" data-destination="'+esc(s.id)+'"><span>'+esc(readable(s))+'</span><small>'+units(count(s))+'</small></button>').join('')||'<p>'+(tree?'没有其他匹配地点，试试换个名称。':'请先指定起点。')+'</p>';
   list.scrollTop=0
  };
  from.onchange=()=>{
   origin=db.bySlug.get(from.value);
   tree=origin?net.from(net.v[net.stops[origin.id]],w.nav,net.stops[origin.id]):net.from(w.p,w.nav);
   filter()
  };
  input.oninput=filter;
  input.onkeydown=e=>{if(e.key==='Enter')list.querySelector('button')?.click()};
  list.onclick=e=>{const key=e.target.closest('[data-destination]')?.dataset.destination;if(key)selectPlace(db.bySlug.get(key))};
  filter();
  if(!w.ui.mobile())(tree?input:from).focus({preventScroll:true})
 }
 prepare(path,target,origin,launch=false){
  this.clear();
  const w=this.w;w.target=null;w.stop();w.cut='';w.paint='mesh';w.held.clear();w.resetJoystick();
  this.path=path;this.target=target;this.origin=origin;
  this.s=0;this.speed=1;this.moving=false;
  this.track=stripe(path,w.nav);w.scene.add(this.track.group);
  const mini=new Path2D();
  path.chain.forEach(({x,y},i)=>mini[i?'lineTo':'moveTo'](x,-y));
  w.ui.map.tripRoute=mini;
  this.nextText=null;w.target=null;
  this.place(0);this.reframe();this.hud(true);w.syncDOM();w.request();
  if(launch)this.toggle()
 }
 clear(){
  this.sequence++;if(!this.path)return;
  this.moving=false;this.path=null;this.track?.dispose();this.track=null;
  this.w.ui.map.tripRoute=null;
  delete this.w.canvas.dataset.remaining;
  this.hud(true);this.w.syncDOM();this.w.request()
 }
 pause(){
  if(this.path&&this.moving){this.moving=false;this.hud(true);this.w.syncDOM();this.w.request()}
 }
 toggle(){
  const w=this.w;
  if(!this.path)return;
  if(this.moving){this.pause();return}
  if(w.autoSlice){w.cut='';w.autoSlice=false}
  this.moving=true;w.holdUntil=0;w.held.clear();w.resetJoystick();w.target=null;
  if(w.mode==='bird'){
   w.range=w.ui.mobile()?156:121;w.el=-49;w.aim=[w.p.x,w.p.y,w.p.z+2]
  }else w.az=this.path.direction(this.s);
  this.hud(true);w.syncDOM();w.request()
 }

 reframe(){
  const w=this.w;
  if(!this.path)return;
  w.fitted=false;w.holdUntil=0;w.nearCache=null;
  const h=this.path.direction(this.s);
  if(w.mode!=='bird'){
   w.az=h;w.el=w.mode==='third'?-11:-4;w.walker.reset(w.p,w.az);return;
  }
  w.resumeHeading=h;
  if(this.moving){w.range=w.ui.mobile()?156:121;w.el=-49;w.aim=[w.p.x,w.p.y,w.p.z+2];return}
  const aspect=innerWidth/innerHeight,portrait=aspect<.94;
  const extent=this.path.chain;
  const first=extent[0],end=extent.at(-1);
  const az=angle(Math.atan2(end.x-first.x,end.y-first.y)/RAD-(portrait?0:78));
  w.az=az;w.el=-60;
  const x=Math.cos(az*RAD),y=Math.sin(az*RAD),a=Math.cos(w.el*RAD),b=Math.sin(w.el*RAD);
  const ax=Math.tan(w.fov*RAD*.5)*aspect*(portrait?.72:.79),ay=Math.tan(w.fov*RAD*.5)*(innerHeight<520?.47:portrait?.42:.56);
  let l=Infinity,r=-Infinity,t=-Infinity,o=Infinity;
  for(const {x:e,y:n,z:f} of extent){
   const u=x*e-y*n,v=y*e+x*n,vv=a*f-b*v,d=a*v+b*f;
   r=Math.max(r,u-ax*d);l=Math.min(l,u+ax*d);
   t=Math.max(t,vv-ay*d);o=Math.min(o,vv+ay*d)
  }
  const U=(l+r)*.5,V=(t+o)*.5;
  const mid=this.path.point(this.path.total/2),W=a*(y*mid.x+x*mid.y)+b*mid.z;
  w.aim=[x*U+y*(a*W-b*V),-y*U+x*(a*W-b*V),b*W+a*V];
  w.range=clamp(Math.max(W+(r-l)/(2*ax),W+(t-o)/(2*ay))+20,78,2080)
 }
 place(m){
  const w=this.w,q=this.path.point(m);
  w.p={x:q.x,y:q.y,z:q.z,layer:q.layer};w.nearCache=null;this.s=m
 }
 tick(dt,now){
  const w=this.w,path=this.path;
  const end=path.total;
  const m=Math.min(end,this.s+dt*1.64*this.speed);
  this.place(m);
  if(w.mode==='bird')w.aim=[w.p.x,w.p.y,w.p.z+2];
  else if(now>w.holdUntil){
   const desired=path.direction(m);
   w.az=angle(w.az+clamp(angle(desired-w.az),-140*dt,140*dt)*Math.min(1,.86*this.speed))
  }
  if(m>=end-.001){
   const target=this.target,clip=this.db.byKey.get(target.k);
   this.clear();
   w.anchor=[clip,target.f,target.az];w.clip=clip;w.station=target;w.f=target.f;
   w.nearCache={k:clip.id,f:target.f,distance:0};
   if(w.mode!=='bird'){w.az=target.az;w.el=w.mode==='third'?-11:clamp(target.el||0,-27,27)}
   else w.resumeHeading=target.az;
   w.report(true);w.ui.say('已到达'+target.name+'，可进入实景环顾',3200)
  }
 }
 hud(force=false){
  const w=this.w;
  const el=$('#walk-state');
  if(force){
   document.body.classList.toggle('directions',!!this.path);
   el.hidden=!this.path;
   if(!this.path){delete w.canvas.dataset.to;return}
   $('#walk-speed').textContent=this.speed+'×';
   $('#walk-goal').textContent=this.target.name;
   $('#walk-origin').textContent=this.origin?.name||'当前位置';
   w.canvas.dataset.to=this.target.id
  }
  if(!this.path){delete w.canvas.dataset.to;return}
  const remaining=Math.max(0,this.path.total-this.s);
  const m=Math.round(remaining);
  if(this.nextText!==m||force){
   this.nextText=m;
   $('#walk-meters').textContent=(this.moving?'还剩 ':this.s>0?'已暂停 · ':'全程 ')+units(m);
   w.canvas.dataset.remaining=remaining.toFixed(2)
  }
  const az=this.path.direction(this.s);
  const theta=angle(az-w.az);
  $('#walk-arrow').style.transform='rotate('+theta.toFixed(2)+'deg)';
  $('#walk-progress').style.transform='scaleX('+(this.s/this.path.total).toFixed(4)+')';
  this.track.update(w,this.s)
 }
 describe(){
  if(!this.path)return;
  this.pause();
  const path=this.path,w=this.w,layerNames={exterior:'地面',lower:'下层',upper:'上层',middle:'中层球场',track:'跑道层',basement:'负一层',slope:'楼梯或坡道'};
  const levels=path.layers.map(i=>layerNames[w.nav.layers[i].kind]||'地面').filter((x,i,a)=>x!==a[i-1]);
  const lengths=path.coords.map(x=>x.z);
  const top=Math.max(...lengths),bottom=Math.min(...lengths);
  const dots=[];
  for(let i=0;i<=200;i++){
   const z=path.point(path.total*i/200).z;
   dots.push((12+i*1.78).toFixed(1)+','+(88-(z-bottom)/Math.max(2,top-bottom)*67).toFixed(2))
  }
  const svg='<svg role="img" aria-label="沿途相对高程" viewBox="0 0 380 104" class="walk-chart"><path d="M12,91L'+dots.join(' ')+' L368,91Z" fill="#e0eadd"/><polyline points="'+dots.join(' ')+'" fill="none" stroke="#166853" stroke-width="2.3"/><path d="M'+(12+this.s/path.total*356)+' 11v84" stroke="#e86536" stroke-width="2.5"/></svg>';
  const kv='<div class="walk-kv"><b>'+units(path.total)+'</b><span>最高与最低相差 '+(top-bottom).toFixed(1)+' 米</span></div>';
  const more='<p>'+esc(levels.join('　→　'))+'</p><p class="note">鸟瞰图中，绿色表示地面与顶层，蓝色表示下层，橙色表示中层或上层通道，浅黄色表示楼梯或坡道。虚线段被建筑或树木遮挡。</p><p class="note">高程图中橙线标出当前位置。路线沿模型中的行走面连接，不对应连续拍摄。高度和距离为估算值，仅供虚拟游览。</p>';
  w.ui.menus.panel('步行路线','<h3>'+esc(this.origin.name)+'　→　'+esc(this.target.name)+'</h3>'+kv+svg+more+'<div class="actions"><button id="route-go" class="primary">'+icon('play')+(this.s>0?'继续':'出发')+'</button><button id="route-swap">换目的地</button><button id="route-stop">结束</button></div>');
  for(const [id,run]of [['go',()=>this.toggle()],['swap',()=>this.choose()],['stop',()=>this.clear()]]){
   $('#route-'+id).onclick=()=>{w.ui.menus.close();run()}
  }
 }
}
