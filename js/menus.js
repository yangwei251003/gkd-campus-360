import {icon} from './icons.js';
import {listAlbums,openAlbum,enterAngle,coverLink} from './album.js';
import {sameEdition,formatTime,clamp,levelName,esc,thumbPath,visitorSite,districtPublished,districtComparisonReady,streetDetail,entrySite,entryReleased,angle,RAD} from './geo.js';
const $=s=>document.querySelector(s);
const cover=()=>$('#backdrop');
const close='<button class="circle" data-a="close" aria-label="关闭">'+icon('close')+'</button>';
const equal=(a,b)=>a===b?' class="on"':'';
const check=x=>x?icon('check'):'';
const norm=x=>x.toLowerCase().replace(/\s+/g,'').replace(/号|栋|座|区/g,'');
const md=v=>String(v).padStart(2,'0');
const row=(id,text,yes=false,glyph='')=>'<button class="row'+(yes?' on':'')+'" data-a="'+id+'">'+(glyph?icon(glyph):'')+'<span>'+text+'</span>'+check(yes)+'</button>';
const together=t=>t?formatTime(t/100):'00:00';
const tabNames=['路线','地点','精选','收藏'];
export class Menus{
 constructor(ui){
  this.ui=ui;this.db=ui.db;this.filter='路线';this.expanded=0;
  this.favorites=new Set;this.store='tour-'+ui.db.tour.title+'-saved';
  try{this.favorites=new Set(JSON.parse(localStorage.getItem(this.store)||'[]'))}catch(e){}
  const input=$('#search input');
  input.addEventListener('input',()=>this.book(true));
  input.addEventListener('keydown',e=>{
   if(e.key==='Enter')$('#book [data-go],#book [data-a^="pick-"],#book [data-a^="album-"]')?.click();
  });
  $('#panel').addEventListener('input',e=>{
   if(e.target.matches('#exportChap'))this.exportInfo();
   if(e.target.matches('#exportIndex'))this.exportAddr();
  });
  document.addEventListener('keydown',e=>{
   if(e.key!=='Tab'||!this.modal())return;
   const scope=[$('#panel'),$('#popover'),$('#library')].find(v=>!v.hidden&&!v.classList.contains('pinned'));
   if(!scope)return;
   const elements=[...scope.querySelectorAll('button:not([disabled]),input,a[href],select')];
   const a=elements[0],b=elements.at(-1);
   if(e.shiftKey&&(document.activeElement===a||!scope.contains(document.activeElement))){e.preventDefault();b.focus()}
   else if(!e.shiftKey&&(document.activeElement===b||!scope.contains(document.activeElement))){e.preventDefault();a.focus()}
  });
 }
 modal(){return !cover().hidden}
 close(all=false){
  const d=$('#library'),pin=d.classList.contains('pinned');
  const show=!$('#panel').hidden||!$('#popover').hidden;
  $('#panel').hidden=$('#popover').hidden=cover().hidden=true;
  if(!pin||all||!show){
   d.hidden=true;d.classList.remove('pinned');
   if(this.ui.mode==='map'&&pin){
    this.ui.map.show(true,0);this.ui.mapButton(true);
    $('#map-card').style.setProperty('--mx','0px');
   }
  }
  if(this.focused?.isConnected&&!all&&this.focused.closest('aside,section')?.hidden!==true)this.focused.focus({preventScroll:true});
  this.focused=null;
 }
 overlay(clear=false,all=false){
  this.focused=document.activeElement;
  $('#panel').hidden=$('#popover').hidden=true;
  if(all||!$('#library').classList.contains('pinned'))$('#library').hidden=true;
  cover().hidden=false;cover().classList.toggle('clear',clear);
 }
 panel(title,html){
  this.overlay();
  const m=$('#panel');m.innerHTML='<div class="drawer-top"><h2>'+esc(title)+'</h2>'+close+'</div>'+html;
  m.hidden=false;m.scrollTop=0;m.querySelector('button')?.focus({preventScroll:true});
 }
 popup(html,style='',near=null){
  this.overlay(true);const el=$('#popover');
  el.className='paper '+style;el.innerHTML=html;el.hidden=false;el.scrollTop=0;
  el.style.top='';el.style.bottom='';el.style.right='';
  if(near){
   const r=near.getBoundingClientRect();
   el.style.right=clamp(innerWidth-r.right,12,innerWidth-el.offsetWidth-12)+'px';
   if(r.top<innerHeight*.4){el.style.top=Math.max(8,Math.min(r.bottom+10,innerHeight-el.offsetHeight-10))+'px';el.style.bottom='auto'}
  }
  el.querySelector('button')?.focus({preventScroll:true});
 }
 drawer(what='list',pinned=false){
  const d=$('#library');
  if(!pinned)this.overlay();else {
   $('#panel').hidden=$('#popover').hidden=cover().hidden=true;
   d.classList.add('pinned');d.hidden=false;
   const side=Math.ceil(d.getBoundingClientRect().right);
   this.ui.mapButton(false);this.ui.map.show(true,side);
   $('#map-card').style.setProperty('--mx',this.ui.map.side/2+'px');
  }
  d.classList.toggle('pinned',pinned);d.hidden=false;
  this.filter=what==='find'?'地点':what==='catalogue'?'建筑':'路线';this.expanded=(this.ui.mode==='world'?this.ui.world?.clip:this.ui.player.clip)?.index||0;
  $('#search input').value='';
  $('#library h2').textContent=what==='find'?'查找地点':what==='catalogue'?'建筑相册':'游览路线';
  this.book(true);
  if(what==='find')$('#search input').focus({preventScroll:true});
  else if(!pinned)d.querySelector('.circle').focus({preventScroll:true});
 }
 markOnMap(){
  if(this.ui.mode!=='map')return;
  const current=this.ui.point?.pt||this.ui.player.station,index=this.db.byKey.get(current.k)?.index;
  for(const row of $('#book').querySelectorAll('[data-a^="pick-"],[data-a^="fold-"]')){
   const key=row.dataset.a;
   const on=key==='pick-'+current.id||key==='fold-'+index;
   row.classList.toggle('now',on);
   if(on)row.setAttribute('aria-current','location');else row.removeAttribute('aria-current');
  }
 }
 book(reset=false){
  const db=this.db,three=this.ui.mode==='world'&&this.ui.world?.loaded,p=three?this.ui.world:this.ui.player,wrap=$('#book'),map=this.ui.mode==='map';
  const q=norm($('#search input').value),tab=q&&this.filter!=='建筑'?'地点':this.filter,scroll=wrap.scrollTop;
  const thumb=s=>'<img src="'+thumbPath(s)+'" loading="lazy" alt="">';
  const classes=s=>' class="item'+(p.station.id===s.id?' now':'')+'" ';
  const attr=s=>map?'data-a="pick-'+s.id+'"':'data-go="'+s.id+'"'+(three?' data-in="world"':'');
  const selected=s=>'<button '+classes(s)+attr(s)+'>'+thumb(s)+'<span><b>'+esc(s.name)+'</b><small>'+md(db.byKey.get(s.k).index+1)+' · '+together(s.f)+' '+esc(levelName(s.floor))+'</small></span>'+icon(map?'target':'go')+'</button>';
  const tabs=db.albums?['路线','地点','建筑','精选','收藏']:tabNames;
  $('#filters').innerHTML=tabs.map(t=>'<button data-a="filter-'+t+'"'+equal(tab,t)+'>'+t+'</button>').join('');
  let body='';
  if(tab==='建筑'){
   body=listAlbums(db,q)||'<p class="empty">没有匹配的建筑<br>试试楼号、学院或场地名称</p>';
  }else if(tab==='路线'){
   const start=db.stations[0];
   body='<button class="jump" data-go="'+start.id+'"'+(three?' data-in="world"':'')+'>'+icon('flag')+'<span><b>从起点出发</b><small>'+esc(start.name)+' · '+formatTime(db.tour.frames/100)+' · 约 '+(db.tour.meters/1000).toFixed(2)+' km</small></span>'+icon('go')+'</button>';
   for(const c of db.clips){
    const open=c.index===this.expanded;
    body+='<button class="item'+(p.clip===c?' now':'')+'" data-a="fold-'+c.index+'" aria-expanded="'+open+'"><span class="tiny" style="flex:none">'+md(c.index+1)+'</span><span><b>'+esc(c.title)+'</b><small>'+esc(c.line)+'</small><small class="code">'+c.time+'　'+together(c.frames)+'</small></span>'+icon(open?'up':'down')+'</button>';
    if(open){
     body+='<div class="subroute-list"><button class="row" data-a="begin-'+c.id+'">'+icon('play')+'本段起点</button>';
     for(const s of c.seq)body+='<button class="subroute'+(p.station===s?' now':'')+'" '+attr(s)+'>'+esc(s.name)+'<span class="code">'+together(s.f)+'</span></button>';
     body+='</div>';
    }
   }
  }else{
   const matches=s=>norm([s.name,s.tags,s.note,s.k,levelName(s.floor),db.byKey.get(s.k).title].join(' ')).includes(q);
   const book=[...db.stations,...(db.approaches||[])].sort((a,b)=>a.k.localeCompare(b.k)||a.f-b.f);
   const list=tab==='收藏'?book.filter(x=>this.favorites.has(x.id)):tab==='精选'?(db.tour.picks||[]).map(id=>db.bySlug.get(id)).filter(Boolean):book.filter(matches);
   let prev=null;
   for(const s of list){
    const c=db.byKey.get(s.k);
    if(prev!==c){body+='<h3><b>'+md(c.index+1)+'</b>'+esc(c.title)+'</h3>';prev=c}
    body+=selected(s);
   }
   if(q)body+=listAlbums(db,q,true);
   if(!body)body='<p class="empty">'+(tab==='收藏'?'还没有收藏。打开地点详情，<br>点击「收藏地点」保存在这台设备上。':'没有找到这个地点<br>试试楼号、学院或场馆名称')+'</p>';
  }
  wrap.innerHTML=body;wrap.scrollTop=reset?0:scroll;
  if(map)this.markOnMap();
 }
 info(st=this.ui.player.station){
  const c=this.db.byKey.get(st.k),fav=this.favorites.has(st.id);
  let group=(this.db.tour.groups||[]).find(g=>g.includes(st.id))||[];
  const same=group.filter(id=>id!==st.id).map(id=>this.db.bySlug.get(id)).filter(Boolean);
  this.detail=st;
  const geo='<dt>位置估计</dt><dd>东 '+st.en[0].toFixed(0)+' m　北 '+st.en[1].toFixed(0)+' m</dd>';
  const html='<img class="hero" src="'+thumbPath(st)+'" alt=""><p>'+esc(st.note)+'</p><dl class="kv"><dt>路线</dt><dd>'+md(c.index+1)+'　'+esc(c.title)+'</dd><dt>段内时间</dt><dd class="code">'+together(st.f)+'　/　'+together(c.frames)+'</dd>'+(st.floor?'<dt>所在层</dt><dd>'+esc(levelName(st.floor))+'</dd>':'')+(this.db.tour.static?'':geo+'<dt>曝光序号</dt><dd class="code">'+c.id+'　#'+st.f+'</dd>')+'</dl>';
  const related=same.length?'<h3>附近视角</h3>'+same.map(s=>'<button class="row" data-go="'+s.id+'">'+icon('layers')+'<span>'+esc(s.name)+'　'+esc(levelName(s.floor))+'</span>'+icon('go')+'</button>').join(''):'';
  const levels=this.db.ready.levels?.[st.id];
  const split=levels?row('cut-'+levels,'分层实景 · 看这一层的拍摄路线',false,'layers'):'';
  this.panel(st.name,html+split+coverLink(this.db,st.id)+related+'<div class="actions"><button data-a="fav">'+icon('bookmark')+(fav?'取消收藏':'收藏地点')+'</button><button data-go="'+st.id+'" data-in="'+(this.ui.mode==='world'?'view':'world')+'" class="primary">'+icon(this.ui.mode==='world'?'pano':'cube')+(this.ui.mode==='world'?'打开实景':'三维查看')+'</button></div>');
 }
 how(){
  const db=this.db,p=db.tour,repeat=p.static;
  this.panel('游览说明','<p>'+esc(p.school)+' · '+esc(p.campus)+'</p><p>'+db.clips.length+' 段路线，共 '+db.stations.length+' 个命名地点，全程约 '+(p.meters/1000).toFixed(2)+' 公里。</p>'+
   '<div class="tour-entries"><b>从这里出发</b><div class="tour-stops"><button data-go="gate">学校正门</button><button data-go="t1gate">一教正门</button><button data-go="library">图书馆</button></div><p>点播放沿实拍路线连续前行，拖动画面可以转头。三维模式可自由行走。请以校内路牌为准。</p><div class="tour-links"><a href="https://github.com/yangwei251003/gkd-campus-360/releases/download/v1.0.0/fpv-share.mp4" target="_blank" rel="noopener">下载两分钟飞越短片 · 119 MB</a><a href="https://github.com/yangwei251003/gkd-campus-360" target="_blank" rel="noopener">项目与源码 ↗</a></div></div>'+
   '<h3>实景漫游</h3><p>拖动环顾，滚轮或双指缩放。点播放或按空格沿实拍路线走，点箭头或按 ↑ 前进一步，↓ 后退。拖动时间轴定位，左右键转身。上一地点和下一地点可直接换站。不同拍摄段之间会停下。点击地点标题可收藏、查看附近楼层。</p>'+
   (db.albums?'<h3>建筑相册</h3><p>在「查找地点」中选择「建筑」，也可以点击地图卡片上的「看相册」。从任一实拍角度进入全景，用标题下的箭头在同一组照片间切换。</p>':'')+
   (!repeat&&db.albums?'<h3>看建筑方向</h3><p>实景里按 B 或点右侧定位针，停下时转动环顾。白色标签指向已选相册角度或本站介绍。深色「估计」根据三维视线和邻近画面给出大致方向，可能有偏移或遮挡。点标签进入相册复核。</p>':'')+
   (!repeat&&db.albums?'<h3>第一人称近景</h3><p>电脑默认使用近景高斯，触屏或内存较小的设备优先显示近景视差。点“跟随路线”按原速前进，沿线的视频为三维画面连续取色。停步时，系统也会在附近查找实拍帧。点图层可关闭连续取色、检查深度依据或切换白模。远离拍摄路线时显示建筑网格。点跟随栏的扬声器可听同期原声。</p>':'')+
   '<h3>校园地图</h3><p>上方朝北。左键或按住滚轮拖动地图，滚动滚轮放大指向的位置。手机单指平移，双指平移或缩放。点建筑、地名或路线进入实景或三维。橙色线标出当前段，蓝绿色线为其他拍摄段。</p>'+
   '<h3>鸟瞰校园 · 3</h3><p>左键拖动旋转，按住滚轮拖动平移，也可按住 Shift 拖动。滚动滚轮缩放指向的位置。手机单指旋转，双指一起拖动平移，捏合或张开缩放。点建筑进入，按 R 回到全校。</p>'+
   '<h3>第一人称 · 1　第三人称 · 2</h3><p>WASD 或方向键移动，按住 Shift 快跑。左键拖动画面，按住右键朝想看的方向转头，或用 Q、E 左右转。滚轮可调视野或跟随距离。点附近路面可走过去，点「跟随路线」可沿实拍轨迹参观。</p><p>手机左手推摇杆，轻推慢走，推到外圈快跑。右手朝想看的方向滑动，双指缩放。切换人称会保留位置和朝向。</p>'+
   '<h3>自由飞行</h3><p>在开阔处点「起飞」，或双击空格、按 G。空中按住空格上升、Shift 下降，松开悬停。用 WASD 或摇杆水平移动，拖动环顾，按 T 或点「俯视」向下看。切换第一、第三人称可保留高度。高度以起飞点为零。</p><p>点「降落」、双击空格或按 G 会自动下降。下方有障碍时移到空旷路面再降落。按 R 可直接回到原地点。手机可长按右侧升降键。</p>'+
   (this.ui.visits?'<h3>路口换向</h3><p>经过同一处两次的地点，暂停后可点左上的「路口换向」。选另一次经过的画面，沿所选方向继续走。按 J 打开路口清单或在两次实拍间切换，按 Esc 收起。</p>':'')+
   '<p class="muted">快捷键　K 搜索　M 地图　V 三维　R 恢复视角　F 全屏　H 精简或恢复界面</p>'+
   (repeat?'<p class="muted">'+esc(p.description)+'</p>':'<h3>数据说明</h3><p>拍摄于 '+esc(p.date)+'，使用 4K 360° 双镜头影像与拍摄原声。各段之间有停录，切换时直接进入下一段。楼顶机位独立。主片为 100 帧，网页兼容版为 25 帧。</p><p>位置、路线和高度由画面与参考地图估计。建筑背面和未拍到的结构采用简化外形。模型供游览，不能用于测绘、施工或现场安全导航。</p>')+
   '<p class="muted">'+esc(db.plan.attribute)+' · Three.js · Noto Serif SC · IBM Plex Mono</p>'+
   '<div class="actions"><button class="primary" data-go="'+db.stations[0].id+'">'+icon('flag')+'从起点出发</button></div>');
 }
 // Preserve the viewing ray in the recorded panorama when switching
 // registrations. The target chapter supplies its own local north correction.
 revision(latest=false){
  if(!visitorSite||!districtPublished||this.db.tour.static)return;
  const ui=this.ui,p=ui.player,world=ui.mode==='world'?ui.world:null;
  const at=world?.loaded&&!world.guide&&!world.capture?world.nearest():null;
  const c=at?this.db.byKey.get(at.k):(world?.clip||p.clip);
  const f=clamp(Math.round(at?.f??(world?.clip?world.f:p.frame)),0,c.frames-1);
  const v=world?.loaded?world:p.s;
  const hfov=world?.loaded?2*Math.atan(Math.tan(world.fov*RAD/2)*world.canvas.clientWidth/Math.max(1,world.canvas.clientHeight))/RAD:
   2*Math.atan(ui.pano.ext()[0])/RAD;
  const q=new URLSearchParams({clip:c.id,t:(f/100).toFixed(2),az:angle(v.az-c.yaw(f)).toFixed(5),basis:'raw',
    el:v.el.toFixed(4),mode:ui.mode,quality:p.mode});
  if(hfov>=26&&hfov<=116)q.set('hfov',hfov.toFixed(4));
  if(!world?.loaded)q.set('zoom',p.s.zoom.toFixed(7));
  if(world?.loaded){
   q.set('eye',world.mode);q.set('layer',world.cut||world.paint);
   if(world.mode==='first'&&(world.capture||world.guide))q.set('eyeheight',world.capture&&!world.capture.registered&&!world.capture.delta&&streetDetail?'capture':'optic');
  }
  if(ui.duet?.active){
   q.set('split',(ui.duet.ratio*100).toFixed(2));q.set('finish',ui.duet.selected);
   q.set('eyeheight',ui.duet.optic?'optic':streetDetail?'capture':'walk');
  }
  const u=new URL(location.href);
  u.searchParams.set('edition','visit');u.searchParams.set('street',latest||!streetDetail?'1':'0');
  if(latest||entrySite)u.searchParams.set('entry','1');
  u.hash=q.toString();p.pause();location.assign(u.href);
 }
 more(anchor){
  const p=this.ui.player,ready=this.db.ready;
  this.popup(row('info','当前地点',false,'about')+row('fromstart','从起点出发',false,'flag')+row('nextAuto','自动衔接下一段',p.autoNext,'route')+row('lock','锁定观看方向',p.lockNorth,'target')+row('how','游览说明',false,'help')+
   (districtPublished&&visitorSite&&!this.db.tour.static?row('breaks','停录前后 · 7 处实拍',false,'clock'):'')+
   (!this.ui.visits?.opened?row('clear-view','精简界面 · H',false,'expand'):'')+
   (districtPublished&&visitorSite&&!this.db.tour.static?
      (entryReleased&&!entrySite&&(streetDetail||new URLSearchParams(location.search).get('entry')!=='1')?
        row('new-walk','回到全程漫游<small>沿用当前画面与视角</small>',false,'route'):'')+
      row('revision',streetDetail?'切到校准底模<small>当前为'+(entrySite?'全程漫游':'街口细部版')+'</small>':
        (new URLSearchParams(location.search).get('entry')==='1'?'回到全程漫游':'切到街口细部版')+'<small>当前为校准底模</small>',false,'cube')+
      row('street-cards','街口细部对照 · 181 个视角',false,'target'):'')+
   (this.db.albums?row('catalogue','建筑相册',false,'layers'):'')+
   (this.ui.visits?row('revisit-list','路口换向 · J',false,'route'):'')+
   (ready.profile?row('profile','地图与路线高差',false,'map'):'')+
   (ready.section?'<a class="row" href="'+esc(sameEdition('section'))+'">'+icon('layers')+'<span>校园剖面 · 两栋楼之间</span></a>':'')+
   (ready.levels?row('levels','体育场与图书馆 · 分层实景',false,'layers'):'')+
   (this.db.lookout?row('roster','从楼顶认路',false,'orbit'):'')+
   (ready.model&&!this.db.tour.static&&this.ui.mode==='view'?row('split','随行对照 · P',!!this.ui.duet?.active,'cube'):'')+
   (ready.compare?row('compare',streetDetail&&!districtComparisonReady?'实拍与校准底模对照':'实拍与模型对照',false,'target'):'')+
   (ready.compare&&!this.db.tour.static?row('position-cards','沿途对照 · 118 处',false,'layers'):'')+
   (this.db.approaches&&!this.db.tour.static?row('eaves','屋檐对照 · 从这里看',false,'layers'):'')+
   (!this.db.tour.static?row('joins','双镜头接缝 · 48 处对照',false,'layers'):'')+
   (ready.takes?'<a class="row" href="'+esc(sameEdition('takes?subject=library'))+'">'+icon('clock')+'<span>按建筑查实拍时段</span></a>':'')+
   (ready.coverage?'<a class="row" href="'+esc(sameEdition('coverage?b=library'))+'">'+icon('layers')+'<span>立面取景检查</span></a>':'')+
   (visitorSite&&ready.model&&!this.db.tour.static?'<a class="row" target="_blank" rel="noopener" href="'+esc(sameEdition('./?measure=route#place=dorm12&mode=world&eye=first'))+'">'+icon('speed')+'<span>游览流畅度 · 本机测试</span></a>':'')+
   (ready.handatlas?'<a class="row" download="校园全景随身地图.html" href="api/hand-atlas.html">'+icon('save')+'<span>保存离线全景地图<small>117 处静态实拍 · '+(ready.handatlas/1e6).toFixed(1)+' MB</small></span></a>':'')+
   (!this.db.tour.static&&(ready.local||ready.master)?'<hr>'+row('export','影片与原帧导出',false,'save'):''),
   '',anchor);
 }
 quality(anchor){
  const p=this.ui.player,q=p.nativeOnly?{fast:true}:p.clip.quality;
  const c={auto:'自动选择<small>先走起来，再根据网速选择画质</small>',fast:'流畅<small>1920 × 960 · 节省流量</small>',desktop:'高清 4K<small>3840 × 1920 · 25 fps · AVC</small>',mobile:'高清 HD<small>1920 × 960 · 本机高清码率</small>',master:'主片 4K<small>3840 × 1920 · 100 fps · HEVC 10 位</small>'};
  this.popup('<h3>播放画质</h3>'+Object.entries(c).map(([k,v])=>(k==='auto'||q[k])?row('q-'+k,v,p.mode===k):'').join('')+
   '<p class="notes">停在站点时会加载 4K 全景原图。'+(p.nativeOnly?'这台设备使用兼容播放，只支持流畅视频。':'网络慢时会暂时改用流畅画质。')+'连续播放不含现场原声。'+(q.master?'主片需要设备支持 HEVC Main 10 解码。':'')+'</p>'+
   (this.db.ready.local?'<hr>'+row('export','影片与原帧导出',false,'save'):''),'',anchor);
 }
 export(){
  const db=this.db,p=this.ui.player,c=p.clip;
  const html='<p class="muted">段号与原片编号一一对应，帧号从 0 开始。导出前请留出存储空间。</p><label for="exportChap">选择分段</label><select id="exportChap">'+db.clips.map(d=>'<option value="'+d.id+'" '+(d===c?'selected':'')+'>'+d.id+'　'+esc(d.title)+'</option>').join('')+'</select><div id="movies"></div>';
  const extract=db.ready.local?'<hr><label for="exportIndex" id="frameLabel">曝光序号</label><div class="frame-line"><button data-a="subFrame" aria-label="上一帧">'+icon('minus')+'</button><input id="exportIndex" type="number" min="0" step="1" value="'+p.frame+'"><button data-a="addFrame" aria-label="下一帧">'+icon('plus')+'</button></div><div id="frameLinks"></div>':'';
  this.panel('影片与原帧导出',html+extract);
  this.exportInfo(p.frame);
 }
 exportInfo(init=0){
  const k=$('#exportChap').value,db=this.db,c=db.byKey.get(k);
  $('#movies').innerHTML=(c.quality.master&&!c.quality.preview?'<a class="row" download href="media/master/'+k+'.mp4?save">'+icon('save')+'本段全景 · 4K100</a>':'')+(db.ready.master?'<a class="row" href="api/master.mp4" download>'+icon('save')+'完整全景 · 4K100</a>':'')+
   (['desktop','mobile'].filter(e=>c.quality[e]&&!c.quality.preview).map(e=>'<a class="row" download="'+k+'-'+e+'.mp4" href="media/'+e+'/'+k+'.mp4">'+icon('save')+(e==='desktop'?'本段高清 4K25':'本段流畅 HD25')+'</a>').join(''));
  if(!$('#exportIndex'))return;
  const source=c.quality.lenses||{};
  if(c.quality.audio)$('#movies').insertAdjacentHTML('beforeend','<a class="row" download href="api/audio/'+k+'.m4a">'+icon('save')+'本段原声 · AAC</a>');
  if(db.ready.editor)$('#movies').insertAdjacentHTML('beforeend','<a class="row" download href="api/stereo.wav">'+icon('save')+'分段直解原声 · WAV 1.63 GB</a><a class="row" download href="api/edit.mov?save">'+icon('save')+'4K100 剪辑版 · MOV '+(db.ready.editor/1e9).toFixed(2)+' GB</a><p class="notes">剪辑版使用同一画面和独立解码的 32 位浮点原声。请在下载前确认存储空间。本机可用根目录的剪辑版工具选择目标盘。</p>');
  if(source.A&&source.B){
   $('#movies').insertAdjacentHTML('beforeend','<h3>原始鱼眼视频</h3><p class="muted">保留两路 HEVC 和原声的原始数据包。文件按需读取，每路都需另存，拼接全景请选上方版本。</p>'+
    ['A','B'].map(id=>'<a class="row" download href="api/lens/'+k+'/'+id+'.mp4">'+icon('save')+'镜头 '+id+' · 100 fps · '+(source[id]/1e9).toFixed(2)+' GB</a>').join(''));
  }
  $('#exportIndex').max=c.frames-1;$('#exportIndex').value=init;
  $('#frameLabel').textContent='曝光序号　0 – '+(c.frames-1);this.exportAddr();
 }
 exportAddr(){
  const q=$('#exportIndex'),k=$('#exportChap').value,f=Number(q.value);
  if(!Number.isInteger(f)||f<0||f>+q.max||!q.value){
   $('#frameLinks').textContent='请输入范围内的整数';return;
  }
  $('#frameLinks').innerHTML='<p class="muted">第 '+(f+1)+' 帧 · 段内 '+(f/100).toFixed(2)+' 秒 · 逐帧从本机读取</p>'+
    (this.db.ready.inspect?'<a class="row" target="_blank" rel="noopener" href="inspect?clip='+k+'&amp;frame='+f+'">逐帧查看 · 对照双镜头与原声 ↗</a>':'')+
    Object.entries({jpg:'浏览图 · JPEG',rgb16:'全景图 · 16 位 PNG',projected:'编码前全景 · 10 位 YUV',native:'原始双镜头 · 10 位 YUV'}).map(([k2,label])=>'<a class="row" href="api/frame/'+k+'/'+f+'/'+k2+'" download>'+icon('save')+label+'</a>').join('')+
    '<p class="muted">YUV 以 NPZ 保存。投影数据为拼接后、视频压缩前的像素。提取需数秒，请逐项操作。</p>';
 }
 action(a,node){
  const ui=this.ui,p=ui.player;
  if(a.startsWith('fav-face-')){
   const id=a.slice(4);
   if(!this.db.albums?.fronts.has(id))return;
   const enable=!this.favorites.has(id);
   if(enable)this.favorites.add(id);else this.favorites.delete(id);
   try{localStorage.setItem(this.store,JSON.stringify([...this.favorites]))}catch(e){ui.say('仅在本次浏览中保存收藏')}
   node.setAttribute('aria-pressed',String(enable));
   node.querySelector('span').textContent=enable?'已收藏':'收藏机位';
   return;
  }
  if(a.startsWith('album-'))return openAlbum(ui,a.slice(6));
  if(a.startsWith('angle-'))return enterAngle(ui,a.slice(6));
  if(a.startsWith('angle3d-'))return enterAngle(ui,a.slice(8),true);
  if(a==='catalogue')return this.drawer('catalogue',ui.mode==='map'&&!ui.mobile());
  if(a==='revision')return this.revision();
  if(a==='new-walk'&&entryReleased)return this.revision(true);
  if(a==='street-cards'&&districtPublished){
   const src=ui.mode==='world'&&ui.world?.clip?ui.world:p,at=src===p?null:src.nearest();
   const q={clip:at?.k||src.clip.id,frame:Math.round(at?.f??(src===p?p.frame:src.f)),az:(src===p?p.s:src).az.toFixed(4),model:streetDetail?'detail':'base'};
   p.pause();location.assign('assets/streets/index.html#'+new URLSearchParams(q));return;
  }
  if((a==='joins'||(a==='breaks'&&districtPublished))&&!this.db.tour.static){
   const src=ui.mode==='world'&&ui.world?.clip?ui.world:p;
   const q={clip:src.clip.id,frame:Math.max(0,Math.min(src.clip.frames-1,Math.round(src===p?p.frame:src.f)))};
   p.pause();location.assign('assets/'+a+'/index.html?'+new URLSearchParams(q));return;
  }
  if(a==='profile'&&this.db.ready.profile){
   const q={clip:p.clip.id,t:(p.frame/100).toFixed(2),az:p.s.az.toFixed(2),el:p.s.el.toFixed(2),quality:p.mode};
   p.pause();location.assign(sameEdition('profile?'+new URLSearchParams(q)));return;
  }
  if((a==='levels'||a.startsWith('cut-'))&&this.db.ready.levels){
   const at=a.startsWith('cut-')?a.slice(4):p.station.id;
   const place=this.db.ready.levels[at]||this.db.ready.levels[p.clip.id==='0283'?'library':'arena'];
   location.assign(sameEdition('levels?'+new URLSearchParams({place})));return;
  }
  if(a==='compare'&&this.db.ready.compare){
   location.assign(sameEdition('compare?'+new URLSearchParams({clip:p.clip.id,frame:p.frame})));return;
  }
  if(a==='eaves'&&this.db.approaches){
   location.assign(sameEdition('assets/eaves/index.html?'+new URLSearchParams({clip:p.clip.id,frame:p.frame})));return;
  }
  if(a==='position-cards'&&this.db.ready.compare){
   location.assign((streetDetail&&districtPublished?'assets/streets-positions/index.html?':'assets/positions/index.html?')+new URLSearchParams({clip:p.clip.id,frame:p.frame}));return;
  }
  if(a==='info'&&ui.mode==='view'&&ui.angle)return openAlbum(ui,ui.angle.card.id);
  if(a.startsWith('fold-')){
   const id=+a.slice(5);this.expanded=id===this.expanded?-1:id;
   this.book();$('#book [data-a="fold-'+id+'"]')?.scrollIntoView({block:'nearest'});return;
  }
  if(a.startsWith('filter-')){this.filter=a.slice(7);$('#search input').value='';$('#library h2').textContent=({'建筑':'建筑相册','路线':'游览路线','精选':'沿途精选','收藏':'我的收藏'})[this.filter]||'查找地点';this.book(true);return}
  if(a.startsWith('pick-')){
   if(!$('#library').classList.contains('pinned'))this.close();
   ui.selectMap({slug:a.slice(5)},true);return
  }
  if(a.startsWith('begin-')){
   const c=this.db.byKey.get(a.slice(6));this.close(true);
   if(ui.mode==='world'){ui.world.position(c,0,c.at(0)[4],'first');return}
   ui.setMode('view',null,true).then(()=>p.goTo(c.id,0));return;
  }
  if(a.startsWith('q-')){p.switchQuality(a.slice(2));this.close();return}
  if(a.startsWith('speed-')){p.rate(Number(a.slice(6)));this.close();return}
  if(a.startsWith('layer-')){ui.world.toggleLayer(a.slice(6));this.close();return}
  switch(a){
   case 'speed':return this.popup([.5,.75,1,1.25,1.5,2].map(x=>row('speed-'+x,x+'×',x===p.speed)).join(''),'speeds',node);
   case 'quality':return this.quality(node);
   case 'more':return this.more(node);
   case 'how':return this.how();
   case 'info':return this.info(ui.mode==='world'&&ui.world?.loaded?ui.world.station:p.station);
   case 'fromstart':return ui.choose(this.db.stations[0].id,'view',true);
   case 'fav':{
    const id=this.detail.id;
    if(this.favorites.has(id))this.favorites.delete(id);else this.favorites.add(id);
    try{localStorage.setItem(this.store,JSON.stringify([...this.favorites]))}catch(e){ui.say('浏览器禁止持久保存，这次浏览仍可查看收藏')}
    return this.info(this.detail);
   }
   case 'lock':p.lockNorth=!p.lockNorth;this.close();ui.say(p.lockNorth?'连播、跳转与跨段时保持朝向':'播放时跟随步行方向');return;
   case 'nextAuto':p.autoNext=!p.autoNext;this.close();ui.say(p.autoNext?'将按时间接续下一段':'本段结束后停留');return;
   case 'walkStep':p.walkStep=!p.walkStep;this.close();ui.say(p.walkStep?'沿拍摄路线走到下一张全景':'直接切换到相邻全景');return;
   case 'export':p.pause();return this.export();
   case 'addFrame':case 'subFrame':{
    const i=$('#exportIndex');i.value=clamp(+i.value+(a==='addFrame'?1:-1),0,+i.max);this.exportAddr();return;
   }
   case 'modelLayers':return this.popup(ui.world.menu(row),'',node);
   case 'solarSelect':{
    this.close();
    const seq=this.solarRequest=(this.solarRequest||0)+1;
    import('./solar-light.js').then(m=>m.lightOptions(ui.world,row)).then(html=>{
     if(seq===this.solarRequest&&ui.mode==='world'&&!this.modal())this.panel('日照模拟',html);
    }).catch(()=>ui.say('此设备暂时使用常规光照。'));
    return;
   }
  }
 }
}
