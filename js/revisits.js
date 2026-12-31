// Bidirectional links between two real camera exposures. No dissolve or synthetic motion.
import {routeRoot,RAD,GET,esc,angle,clamp,formatTime,shotPath} from './geo.js';
import {icon} from './icons.js';
const stamp=v=>v.k+' · '+formatTime(v.f/100)+'.'+String(v.f%100).padStart(2,'0');
const swapIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h16l-4-4M20 16H4l4 4"/></svg>';
export function rotateView(m,inverse,az,el){
 const a=RAD*az,e=RAD*el,p=[Math.sin(a)*Math.cos(e),Math.cos(a)*Math.cos(e),Math.sin(e)];
 const [x,y,z]=p.map((_,i)=>p.reduce((sum,v,j)=>sum+v*m[inverse?3*j+i:3*i+j],0));
 return {az:angle(Math.atan2(x,y)/RAD),el:clamp(Math.atan2(z,Math.hypot(x,y))/RAD,-89,89)};
}
export async function readRevisits(db){
 if(db.tour.static)return null;
 const packet=await GET(routeRoot+'revisits.json').catch(()=>null);
 if(!packet||packet.version!==1)return null;
 const rows=packet.rows.filter(s=>s.visits.length===2&&s.R.length===9&&s.visits.every(v=>db.byKey.get(v.k)?.snap.includes(v.f)));
 return rows.length?new Map(rows.map(row=>[row.id,row])):null;
}
export class Revisits{
 constructor(ui){
  this.ui=ui;
  this.rows=ui.db.revisits;
  this.node=document.createElement('div');
  this.node.id='return-walk';
  this.node.setAttribute('role','group');
  this.node.setAttribute('aria-label','同一地点的两次实拍');
  this.node.hidden=true;
  document.getElementById('scenery').append(this.node);
  this.key='';this.opened=null;this.token=0;
 }
 reset(){
  this.token++;this.opened=null;this.key='';this.node.hidden=true;
 }
 heading(st){
  if(!this.opened||this.node.hidden||this.ui.mode!=='view'||this.ui.player.playing)return st;
  const here=this.near();
  if(!here||here.s!==this.opened||here.d!==0)return st;
  return {name:here.s.name,note:here.s.note,floor:st.floor};
 }
 detail(){
  const s=this.opened;
  if(!s)return;
  const html='<p>'+esc(s.note)+'</p><p>两次实拍用远近景物共同对齐。点时间可以进入对应的全景。近物与行人会随站位和时间改变。</p>'+
   s.visits.map((v,i)=>'<button class="cross-item" data-a="revisit-select" data-visit="'+i+'"><span class="cross-text"><b>第 '+(i+1)+' 次　'+esc(v.title)+'</b><small class="code">'+stamp(v)+'　#'+v.f+'</small></span>'+icon('go')+'</button>').join('')+
   '<p class="muted">两幅球面画面中有 '+s.matches+' 处特征的方向相差不到 2°。这一数字只反映对齐结果，不代表测绘精度。</p>'+
   '<div class="actions"><button data-a="revisit-list">'+icon('route')+'所有路口</button><button data-a="revisit-go" class="primary">'+icon('play')+(s.visits[this.near()?.i||0].back?'回看抵达':'沿这段走')+'</button></div>';
  this.ui.menus.panel(s.name,html);
 }
 near(){
  const p=this.ui.player;
  let nearest=null,best=720;
  for(const s of this.rows.values())for(let i=0;i<2;i++){
   const v=s.visits[i],d=Math.abs(p.frame-v.f);
   if(p.clip.id===v.k&&d<best){nearest={s,i,d};best=d}
  }
  return nearest;
 }
 mapLink(c,f,pt){
  const adjacent={
   gym:['gym'],fence:['fence'],westcross:['sportgate','westcross'],
   track:['standstairs','northbend'],stone:['stone','returning'],
   t3:['t3','glasshall'],health:['health','back'],depot:['depot']
  };
  let best=730,chosen;
  for(const s of this.rows.values())for(let i=0;i<2;i++){
   const v=s.visits[i];
   if(c.id!==v.k)continue;
   const delta=Math.abs(f-v.f),station=pt.f===f&&adjacent[s.id]?.includes(pt.id);
   if(delta<best||!chosen&&station){
    chosen={s,i};best=delta;
   }
  }
  if(!chosen)return '';
  const {s,i}=chosen;
  return '<button class="floor-link" data-a="revisit-map" data-which="'+esc(s.id)+'" data-visit="'+i+'" title="查看两次经过此处的实景">'+swapIcon+'换向 · '+esc(s.name)+'</button>';
 }
 async fromMap(b){
  const row=this.rows.get(b.dataset.which),n=+b.dataset.visit;
  if(!row||this.ui.mode!=='map')return;
  await this.ui.setMode('view',null,true);
  if(this.ui.mode==='view')return this.open(row,n);
 }
 menu(){
  const ui=this.ui,p=ui.player;
  if(p.playing)p.pause();
  const active=this.near()?.s;
  const rows=[...this.rows.values()];
  if(active)rows.unshift(...rows.splice(rows.indexOf(active),1));
  let html='<p>同一处地方，两次经过。选择一个路口，拖动画面后点另一次实拍，视线会跟着你转。再按播放按钮，沿所选路线走。</p>';
  html+='<div class="cross-list">'+rows.map(s=>{
   const visits=s.visits;
   return '<button class="cross-item" data-a="revisit-open" data-which="'+esc(s.id)+'">'+
    '<span class="cross-text"><b>'+esc(s.name)+(active===s?'<i>附近</i>':'')+'</b><small>'+esc(visits[0].title)+'　/　'+esc(visits[1].title)+'</small></span>'+icon('go')+'</button>';
  }).join('')+'</div><p class="muted">画面按共同景物对齐，两次站位有距离。换路会跳到另一个时刻，保留各段原有的行进方向与声音。</p>';
  ui.menus.panel('路口换向',html);
 }
 paint(){
  const ui=this.ui,p=ui.player,b=this.node;
  if(!p||ui.mode!=='view'||ui.duet?.active||p.playing||ui.scrubbing||ui.angle||ui.above){
   b.hidden=true;
   if(p?.playing||ui.mode!=='view')this.opened=null;
   return;
  }
  const here=this.near();
  if(!here){b.hidden=true;this.opened=null;return}
  const {s,i,d}=here;
  const selected=this.opened===s&&d===0;
  if(!selected)this.opened=null;
  const code=s.id+(selected?'-'+i:'-near');
  b.hidden=false;
  if(code===this.key)return;
  this.key=code;
  b.dataset.walk=s.id;
  b.className='frost '+(selected?'choose':'quick');
  if(!selected){
   delete b.dataset.pass;
   b.innerHTML='<button data-a="revisit-here" title="同一地点的两次实拍 · J">'+swapIcon+'路口换向</button>';
   return;
  }
  const v=s.visits[i];
  b.dataset.pass=String(i+1);
  b.innerHTML='<div class="cross-title"><button data-a="revisit-list" title="所有路口">'+swapIcon+'<b>'+esc(s.name)+'</b></button>'+
    '<span class="code" aria-live="polite">'+stamp(v)+'</span>'+
    '<button data-a="revisit-close" aria-label="收起路口换向">'+icon('close')+'</button></div>'+
    '<div class="cross-options">'+s.visits.map((item,id)=>'<button data-a="revisit-swap" data-visit="'+id+'" aria-pressed="'+(i===id)+'" title="'+stamp(item)+'">'+
    '<span>'+(id+1)+'</span>'+esc(item.title)+'</button>').join('')+'</div>'+
    '<div class="cross-detail"><span>'+(s.gap?'两次拍摄之间有停录':'同一段中的两个时刻')+'</span>'+
    '<button data-a="revisit-go">'+icon('play')+(v.back?'回看抵达':'沿这段走')+'</button></div>';
 }
 async open(s,i=0,follow=false){
  if(!s||!Number.isInteger(i)||i<0||i>1)return;
  const ui=this.ui,p=ui.player,serial=++this.token;
  ui.menus.close(true);
  if(ui.mode!=='view')return;
  if(p.playing)p.pause();
  if(ui.duet?.active){ui.duet.close(false);ui.duetID=(ui.duetID||0)+1}
  ui.angle=null;ui.returnRoof='';ui.above=null;
  const now=this.near(),v=s.visits[i];
  if(follow&&now?.s===s&&now.i===i&&now.d===0&&this.opened===s)return;
  const serialAtRequest=p.serial;
  // Preload before changing coordinates, so a failed or stale request keeps the old view.
  try{await p.image(v.k,v.f,shotPath(v.k,v.f))}
  catch{
   if(this.token===serial&&serialAtRequest===p.serial)ui.say('这个机位暂时未能读取，已保留当前位置');
   return;
  }
  if(this.token!==serial||p.serial!==serialAtRequest||p.playing||ui.mode!=='view')return;
  const change=follow&&now?.s===s&&now.i!==i;
  const pose=change?rotateView(s.R,i===0,p.s.az,p.s.el):
   follow&&now?.s===s?{az:p.s.az,el:p.s.el}:{az:v.az,el:v.el,reset:true};
  this.opened=s;
  const ok=await p.still(v.k,v.f,{...pose,exact:true,decode:false});
  if(serial!==this.token||!ok)return;
  this.paint();
  // The persistent label and time provide the feedback without covering the panorama.
  ui.sync(true);
 }
 start(){
  const here=this.near(),p=this.ui.player;
  if(!here||here.s!==this.opened||here.d!==0)return;
  this.ui.menus.close(true);
  const v=here.s.visits[here.i];
  this.reset();
  p.startVideo(p.clip,v.start,true,{az:v.heading,el:0,stopAt:v.back?v.f:null});
 }
 action(action,b){
  const now=this.near();
  switch(action){
   case 'revisit-list':return this.menu();
   case 'revisit-map':return this.fromMap(b);
   case 'revisit-open':return this.open(this.rows.get(b.dataset.which));
   case 'revisit-close':this.reset();return this.ui.sync(true);
   case 'revisit-here':return now?this.open(now.s,now.i,true):this.menu();
   case 'revisit-swap':return this.open(this.opened,+b.dataset.visit,true);
   case 'revisit-select':return this.open(this.opened,+b.dataset.visit,true);
   case 'revisit-go':return this.start();
  }
 }
 keypress(){
  const now=this.near();
  if(!now||this.ui.player.playing||this.ui.duet?.active)return this.menu();
  return this.open(now.s,this.opened===now.s?1-now.i:now.i,true);
 }
}
