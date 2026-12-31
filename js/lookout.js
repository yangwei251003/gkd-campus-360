import {routeRoot,GET,esc,RAD,clamp,angle} from './geo.js';
import {icon} from './icons.js';
const $=s=>document.querySelector(s);
export async function readLookout(db){
 if(!db.albums||db.tour.static)return null;
 const d=await GET(routeRoot+'lookout.json').catch(()=>null);
 if(!d||!d.marks.every(row=>db.albums.angles.has(row.angle)))return null;
 d.byId=new Map(d.marks.map(v=>[v.id,v]));
 return d;
}
export function aim(ui,m){
 const p=ui.pano.state;
 const [x]=ui.pano.ext();
 const f=m.distance>250?40:61;
 p.zoom=clamp(x*p.zoom/Math.tan(f*RAD/2),1,3.05);
 p.az=m.az;p.el=m.el;
 ui.pano.request();ui.sync(true);
}
export function roofPins(ui){
 const d=ui.db.lookout,p=ui.player;
 if(!d||p.clip.id!==d.source||ui.angle)return null;
 const row=d.tracking[p.frame];
 if(!row)return null;
 return row.map(([id,az,el])=>{
  const data=d.byId.get(id);
  const current=id===ui.above?.id;
  return {name:data.name,op:(current?'street-':'roof-')+id,az,el,kind:'roof',key:id,current};
 });
}
const nav=(id,dir,text)=>'<button data-a="roof-'+id+'" aria-label="'+text+'" title="'+text+'">'+icon(dir)+'</button>';
const info=()=>'<button data-a="roster" title="从楼顶认路">'+icon('orbit')+'楼顶认路</button>';
export function roofHeading(ui,c,st,angleLabel){
 const d=ui.db.lookout;
 if(!d)return angleLabel;
 const p=ui.player,bar=$('#angle-nav'),m=ui.above;
 const roof=c.id===d.source;
 if(!roof||p.frame!==d.reference||p.playing)ui.above=null;
 if(ui.mode!=='view'||p.playing)return angleLabel;
 if(angleLabel){
  const key=ui.angle.card.id;
  if(ui.returnRoof===key&&!bar.querySelector('.back-to-sky')){
   bar.insertAdjacentHTML('beforeend','<button class="back-to-sky" title="回到楼顶" aria-label="回到楼顶" data-a="roof-'+key+'">'+icon('up')+'楼顶</button>');
  }else if(ui.returnRoof!==key)bar.querySelector('.back-to-sky')?.remove();
  return angleLabel;
 }
 if(!roof)return null;
 if(!ui.above){
  bar.dataset.current='roof';
  bar.innerHTML=info();bar.hidden=false;
  return null;
 }
 const j=d.marks.indexOf(m),n=d.marks.length;
 const dest=v=>d.marks[(j+v+n)%n].id;
 if(bar.dataset.current!=='above-'+m.id){
  bar.dataset.current='above-'+m.id;
  bar.innerHTML=nav(dest(-1),'prev','上一处')+'<button data-a="roster" class="over-index" title="选择地点">'+(j+1)+' / '+n+'</button>'+nav(dest(1),'next','下一处')+'<button class="drop-in" data-a="street-'+m.id+'" aria-label="切换到地面实景">去实景'+icon('go')+'</button>';
 }
 bar.hidden=false;
 return {name:m.name,note:m.note,floor:'天台远望'};
}
export function roofChoices(ui){
 const d=ui.db.lookout,here=ui.above?.id;
 const items=d.marks.map(v=>{
  const n=Math.round(v.distance/10)*10;
  return '<button class="row skyline-choice" data-a="roof-'+v.id+'" aria-pressed="'+(v.id===here)+'"><img loading="lazy" alt="" src="media/thumbs/angle-'+esc(v.angle)+'.jpg"><span><b>'+esc(v.name)+'</b><small>'+Math.round(v.az)+'°　视线约 '+n+' m</small></span>'+icon('go')+'</button>';
 });
 ui.menus.panel('从楼顶认路','<p>从东南面宿舍转向操场，再看水边的教学区。选一个地点对准楼顶实拍，点橙色标签跳到地面全景。</p><p class="muted">画面取自第六段第 24 秒。地名由影像与模型位置推断。角度从北顺时针计，距离是到模型表面的估计斜距。楼顶和地面分开拍摄。</p><div class="skyline-list">'+items.join('')+'</div>');
}
export function skyAction(ui,a){
 const d=ui.db.lookout;if(!d)return false;
 if(a==='roster'||a==='info'&&ui.above&&ui.mode==='view'){roofChoices(ui);return true}
 const m=a.match(/^(roof|street)-(.+)$/);
 if(!m||!d.byId.has(m[2]))return false;
 const data=d.byId.get(m[2]);
 const hash=m[1]==='roof'?'#over='+data.id:'#angle='+data.angle+'&fromRoof='+data.id;
 if(location.hash===hash)ui.init();else location.hash=hash;
 return true;
}
