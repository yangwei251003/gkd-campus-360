import {icon,install} from './icons.js';
import {earlyAssets,RAD,clamp,angle,formatTime,bearing,dist,closest,lowerBound,dataset,levelName,esc,thumbPath,streetDetail} from './geo.js';
import {Panorama} from './panorama.js';
import {WalkPlayer} from './player.js';
import {Atlas} from './atlas.js';
import {Menus} from './menus.js';
import {matchLens} from './lens.js';
import {albums,enterAngle,angleHeading,openAlbum,byStation} from './album.js';
import {readLookout,aim,roofHeading,skyAction} from './lookout.js';
import {Revisits,readRevisits} from './revisits.js';
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const ct=(q,t)=>{const e=$(q);if(e.textContent!==String(t))e.textContent=t};
const control=name=>$('[data-a="'+name+'"]');
function pict(e,name){if(e.dataset.glyph!==name){e.innerHTML=icon(name);e.dataset.glyph=name}}
const floorAt=(clip,frame)=>{
 const seq=clip.seq,i=closest(clip.stationFrames,frame);
 return seq[i]?.floor||'';
};
function gapText(c){
 let gap=c.gap||0;
 if(gap<1)return '';
 const x=gap>=3600?Math.floor(gap/3600)+' 小时 '+Math.round(gap/60%60)+' 分钟':gap>60?Math.floor(gap/60)+' 分 '+Math.floor(gap%60)+' 秒':Math.round(gap)+' 秒';
 return '换段 · 拍摄间隔约 '+x+(c.level?' · 高处机位':'');
}
class Explorer{
 constructor(db){
  this.db=db;this.mode='view';this.world=null;this.point=null;this.scrubbing=false;
  this.landing=streetDetail&&!db.tour.static?db.stations[0]:db.bySlug.get(db.tour.landing||'library')||db.stations[0];
  // Face down the route at the opening crossing. Keep the measured
  // facade angle on the named station and in the comparison tools.
  if(streetDetail&&this.landing.id==='dorm12'){
   const c=db.byKey.get(this.landing.k);
   this.landing={...this.landing,az:bearing(c.at(0),c.at(2000)),el:8.5}
  }
  this.home=this.landing;this.mobile=()=>innerWidth<960||innerHeight<550;
  document.title=db.tour.title+' · '+db.tour.school;
  ct('#brand-name',db.tour.brand||'广科大 · 校园漫游');
  ct('#campus-name',db.tour.school+'  /  '+db.tour.campus);
  ct('#credit',db.plan.attribute);
  this.pano=new Panorama($('#photo'),()=>this.sync(),s=>this.say(s));
  this.player=new WalkPlayer(db,this.pano,$('#tape'),{
   show:(...a)=>this.busy(...a),hide:()=>this.free(),say:t=>this.say(t),
   change:force=>this.sync(force),gap:c=>this.say(gapText(c),4000)
  });
  this.map=new Atlas(db,$('#map'),$('#locator'),p=>this.selectMap(p));
  this.menus=new Menus(this);
  if(db.revisits)this.visits=new Revisits(this);
  this.events();this.markMode();
 }
 busy(t,delay=0){
  clearTimeout(this.busyID);
  this.busyID=setTimeout(()=>{ct('#status-text',t);$('#status').hidden=false},delay);
 }
 free(){clearTimeout(this.busyID);$('#status').hidden=true}
 say(t,ms=2900){
  if(!t)return;
  clearTimeout(this.toastID);ct('#toast',t);$('#toast').hidden=false;
  this.toastID=setTimeout(()=>$('#toast').hidden=true,ms);
 }
 async init(){
  const epoch=this.addressID=(this.addressID||0)+1;
  // The incoming link owns its clean flag. Never rewrite it with the old view state.
  if(this.cleared)this.clearView(false,false);
  this.visits?.reset();
  this.duet?.close(false);this.duetID=(this.duetID||0)+1;
  this.menus.close(true);this.angle=null;this.above=null;this.returnRoof='';
  if(this.mode!=='view')await this.setMode('view',null,true);
  if(this.addressID!==epoch)return;
  const q=new URLSearchParams(location.hash.slice(1));
  const station=this.db.bySlug.get(q.get('place'))||this.landing;
  const clip=this.db.byKey.get(q.get('clip'));
  if(clip&&q.get('basis')==='raw'&&q.has('az')&&Number.isFinite(+q.get('az'))&&Number.isFinite(+q.get('t'))){
   const f=clamp(Math.round(+q.get('t')*100),0,clip.frames-1);
   q.set('az',angle(+q.get('az')+clip.yaw(f)).toFixed(5));q.delete('basis');
   history.replaceState(null,'',location.pathname+location.search+'#'+q);
  }
  const over=this.db.lookout?.byId.get(q.get('over'));
  const crossing=this.db.revisits?.get(q.get('cross'));
  if(crossing){
   await this.visits.open(crossing,q.get('pass')==='2'?1:0);
  }else if(over){
   const ok=await this.player.still(this.db.lookout.source,this.db.lookout.reference,{az:over.az,el:over.el,reset:true});
   if(this.addressID!==epoch)return;
   if(ok){this.above=over;aim(this,over)}
  }else if(this.db.albums?.angles.has(q.get('angle'))){
   if(this.db.lookout?.byId.get(q.get('fromRoof'))?.angle===q.get('angle'))this.returnRoof=q.get('fromRoof');
   await enterAngle(this,q.get('angle'));
  }
  else if(clip&&q.has('t')&&Number.isFinite(+q.get('t'))){
   const f=clamp(Math.round(+q.get('t')*100),0,clip.frames-1);
   await this.player.still(clip.id,f,{az:clip.at(f)[4],el:0,exact:true,decode:q.get('mode')!=='world',reset:true});
  }else{
   if(station.outlook)this.angle=this.db.albums?.angles.get(station.id)||null;
   await this.player.open(station);
  }
  if(this.addressID!==epoch)return;
  const quality=q.get('quality');
  if(['desktop','mobile','master'].includes(quality)&&this.player.clip.quality[quality])this.player.switchQuality(quality);
  if(q.has('az')&&Number.isFinite(+q.get('az'))){
   this.player.s.az=angle(+q.get('az'));this.player.s.el=clamp(+q.get('el')||0,-89,89);
   const hfov=+q.get('hfov');
   // The portrait viewer can show more than 95° vertically in a
   // stationary panorama. A registration change must retain the exact zoom.
   if(q.has('zoom')&&Number.isFinite(+q.get('zoom'))&&+q.get('zoom')>0){
    this.player.s.zoom=clamp(+q.get('zoom'),.48,4.25);
   }else if(hfov>=26&&hfov<=116){
    const [x,y]=this.pano.ext();
    const ar=x/Math.max(.001,y);
    const target=clamp(Math.atan(Math.tan(hfov*RAD*.5)/ar)/RAD,10.5,47.5);
    this.player.s.zoom=clamp(y*this.player.s.zoom/Math.tan(target*RAD),.48,4.25);
   }
   this.pano.request();this.sync(true);
  }
  if(['map','world'].includes(q.get('mode')))await this.setMode(q.get('mode'),q.get('eye'));
  if(this.addressID!==epoch)return;
  if(this.world?.loaded&&this.mode==='world'&&clip&&q.has('t')&&Number.isFinite(+q.get('t'))&&!q.has('angle')){
   const f=clamp(Math.round(+q.get('t')*100),0,clip.frames-1);
   if(f!==this.player.frame)this.world.position(clip,f,this.player.s.az,this.world.mode);
  }
  if(this.world?.loaded&&this.mode==='world'&&this.world.mode==='bird'&&this.db.roofs&&q.get('eye')==='bird'&&
    (q.has('place')||q.has('t'))&&!q.has('to')&&!q.has('sun')&&!['arena_b1','arena_courts','library','library_upper','points'].includes(q.get('layer'))){
   this.world.nearbyBird(this.player.s.az);
   this.world.syncDOM();this.world.report(true);
  }
  if(this.world?.loaded&&this.mode==='world'&&this.world.mode==='first'&&(q.has('angle')||q.has('az')||station.outlook&&!clip)){
   this.world.az=q.has('az')&&Number.isFinite(+q.get('az'))?angle(+q.get('az')):this.player.s.az;
   this.world.el=clamp(q.has('el')&&Number.isFinite(+q.get('el'))?+q.get('el'):this.player.s.el,matchLens?-89.4:-67,matchLens?89.4:67);
   if(clip&&['capture','optic','walk'].includes(q.get('eyeheight'))&&Number.isFinite(+q.get('t'))&&q.has('t')){
    const f=clamp(Math.round(+q.get('t')*100),0,clip.frames-1);
    this.world.matchExposure(clip,f,+q.get('hfov'),q.get('eyeheight')==='optic',q.get('eyeheight')==='walk',q.get('appearance')==='walk');
   }
   this.world.report(true);this.world.request();
  }
  if(this.world?.loaded&&!this.db.tour.static&&['mesh','white','photo','detail','blend','points','arena_b1','arena_courts','library','library_upper'].includes(q.get('layer'))){
   this.world.toggleLayer(q.get('layer'),q.has('place')||q.has('t'));
  }
  if(this.mode==='world'&&this.world?.loaded&&this.db.ready.solar&&q.has('sun')){
   await this.world.sunMode(q.get('sun'));
  }
  if(this.mode==='world'&&this.world?.loaded&&this.db.bySlug.has(q.get('to'))){
   await this.world.trip.choose(q.get('to'),q.get('walk')==='1');
  }
  if(this.mode==='world'&&this.world?.loaded&&this.world.mode!=='bird'&&!q.has('to')&&
     !this.world.flying&&+q.get('fly')>0&&Number.isFinite(+q.get('fly'))){
   if(q.has('az')&&Number.isFinite(+q.get('az')))this.world.az=angle(+q.get('az'));
   const pitch=q.has('el')&&Number.isFinite(+q.get('el'))?clamp(+q.get('el'),-86,38):-34;
   this.world.flight.toggle(clamp(+q.get('fly'),2,240),pitch);
  }
  if(q.has('album')&&this.db.albums){
   if(this.db.albums.groups.has(q.get('album'))||this.db.albums.fronts?.has(q.get('album')))openAlbum(this,q.get('album'));
   else this.menus.drawer('catalogue');
  }
  this.pins?.address();
  if(this.mode==='view'&&q.has('split')&&Number.isFinite(+q.get('split')))await this.toggleDuet(clamp(+q.get('split')/100,0,1),q.get('finish'));
  if(q.get('clean')==='1'&&!this.menus.modal()&&!this.visits?.opened&&this.addressID===epoch)this.clearView(true,false);
 }
 clearState(){
  if(!this.cleared)return;
  const b=$('#clear-tools [data-a=clear-play]'),world=this.mode==='world';
  const active=world?this.world?.guide||this.world?.trip?.moving:this.player.playing;
  pict(b,active?'pause':'play');
  b.title=active?'暂停':world?'跟随路线':'自动浏览全景';
  b.setAttribute('aria-label',b.title);
 }
 clearView(value,remember=true){
  if(value&&(this.mode==='map'||this.visits?.opened||this.mode==='world'&&!this.world?.loaded))return;
  this.menus.close(true);
  this.cleared=value;
  $('#clear-tools').hidden=!value;
  document.body.toggleAttribute('data-clean',value);
  if(remember){
   const q=new URLSearchParams(location.hash.slice(1));
   if(value)q.set('clean','1');else q.delete('clean');
   history.replaceState(null,'',location.pathname+location.search+(q.size?'#'+q:''));
  }
  this.clearState();
  $(this.mode==='world'?'#scene':'#photo').focus({preventScroll:true});
 }
 async prepareWorld(){
  if(this.world?.loaded)return;
  if(!this.loadingWorld)earlyAssets();
  if(!this.loadingWorld)this.loadingWorld=import('./world.js').then(async({World})=>{
   const instance=new World(this);
   this.world=instance;await instance.load();
  }).finally(()=>{this.loadingWorld=null});
  await this.loadingWorld;
 }
 async toggleDuet(r=.5,style='mesh'){
  if(this.mode!=='view'||!this.db.ready.model||this.db.tour.static)return;
  this.menus.close(true);
  if(this.duet?.active){this.duet.close(true);return}
  const stamp=this.duetID=(this.duetID||0)+1;
  this.busy('正在准备同机位对照',150);
  try{
   const [m]=await Promise.all([import('./sync-view.js'),this.prepareWorld()]);
   if(this.mode!=='view'||stamp!==this.duetID)return;
   (this.duet ||=new m.SyncView(this,this.world)).open(r,style);
  }catch(e){
   if(stamp!==this.duetID)return;
   console.warn(e);this.say('暂时无法打开三维对照，可以继续实景漫游');
  }finally{if(stamp===this.duetID)this.free()}
 }
 markMode(){
  document.body.dataset.mode=this.mode;
  for(const e of $$('.tabs button')){
   e.classList.toggle('active',e.dataset.mode===this.mode);
   e.setAttribute('aria-pressed',String(e.dataset.mode===this.mode));
  }
 }
 async setMode(mode,eye=null,keep=false){
  if(this.cleared&&this.mode!==mode)this.clearView(false);
  this.menus.close(true);
  if(this.mode===mode){if(mode==='map')this.pin();if(eye&&this.world)this.world.view(eye);return}
  if(mode==='world'&&!this.db.ready.model){this.say('三维校园正在构建，实景与地图可先浏览');return}
  const turn=this.switchID=(this.switchID||0)+1;
  const was=this.mode;
  if(was==='world')this.free();
  if(was==='view'){
   this.visits?.reset();
   this.duetID=(this.duetID||0)+1;
   this.duet?.close(true);this.player.pause();this.free();
  }
  if(was==='world'&&this.world){
   this.world.active(false);
   this.free();
   if(!keep&&this.world.loaded){
    const near=this.world.nearest();
    const bird=this.world.mode==='bird';
    if(near&&(!bird||near.k!==this.player.clip.id||near.f!==this.player.frame)){
     const az=bird?this.db.byKey.get(near.k).near(near.f).az:this.world.az;
     const zoom=this.world.returnZoom();
     if(zoom!=null)this.player.s.zoom=zoom;
     await this.player.still(near.k,near.f,{az,el:bird?0:this.world.mode==='first'?this.world.el:0,
      exact:zoom!=null&&near.distance<.02,decode:!!this.world.capture?.registered});
     if(this.switchID!==turn)return;
    }
   }
  }
  this.mode=mode;
  document.body.toggleAttribute('data-load',mode==='world'&&!this.world?.loaded);
  this.markMode();this.point=null;this.pano.visible(mode==='view');
  $('#map-card').hidden=true;
  this.map.show(mode==='map',mode==='map'&&!this.mobile()?390:0);
  if(mode==='map'){
   this.pin();
   const spot=this.angle?.card.observation;
   this.selectMap(spot&&spot.k===this.player.clip.id&&spot.f===this.player.frame?{slug:spot.id}:{k:this.player.clip.id,f:this.player.frame},false);
  }
  if(mode==='world'){
   this.busy('正在加载三维校园，可切回实景或地图',0);
   try{
    await this.prepareWorld();
    if(this.mode!=='world'||this.switchID!==turn)return;
    document.body.removeAttribute('data-load');
    this.world.active(true);
    this.world.position(this.player.clip,this.player.frame,this.player.s.az,eye||'bird');
    this.world.importView(this.player.s);
    this.free();
   }catch(e){
    if(this.switchID!==turn)return;
    console.error(e);this.world=null;this.free();this.say('三维资源未加载完成，请检查网络或图形加速后重试');
    await this.setMode('view');return;
   }
  }
  this.sync(true);
 }
 pin(){
  const big=!this.mobile();
  const l=$('#library');l.classList.toggle('pinned',big);
  if(big){this.menus.drawer('list',true)}
  else{l.hidden=true;this.map.show(true,0)}
  this.mapButton(!big);
 }
 mapButton(v){
  let e=$('#tagmap');
  if(!e){e=document.createElement('button');e.id='tagmap';e.className='frost';e.dataset.a='list';e.innerHTML=icon('list')+'地点目录';$('#atlas').append(e)}
  e.hidden=!v;
 }
 selectMap(obj,pan=false){
  const db=this.db,slug=obj.slug;
  const pt=slug?db.bySlug.get(slug):db.byKey.get(obj.k).near(obj.f);
  const c=db.byKey.get(pt.k),f=slug?pt.f:obj.f;
  this.point={pt,k:c.id,f,exact:f===pt.f,mark:f===pt.f?pt:
   {...pt,en:c.at(f),name:pt.name+'附近',target:{k:c.id,f}}};
  const exact=this.point.exact,lev=levelName(floorAt(c,f)),j=c.index,fr=formatTime(f/100);
  const box=$('#map-card');box.hidden=false;box.style.setProperty('--mx',this.map.side/2+'px');
  const peers=(db.tour.groups||[]).find(a=>a.includes(pt.id));
  const names=peers?peers.map(id=>db.bySlug.get(id)).filter(Boolean):[];
  const where=db.ready.levels?.[pt.id];
  const split=(where?'<button class="floor-link" data-a="cut-'+esc(where)+'">'+icon('layers')+'分层实景</button>':'')+
   (this.visits?.mapLink(c,f,pt)||'');
  const floors=names.length||split?'<div class="floors">'+split+names.map(s=>'<button data-mapgo="'+esc(s.id)+'" class="'+(s.id===pt.id?'on':'')+'">'+esc(s.short||levelName(s.floor)||s.name)+'</button>').join('')+'</div>':'';
  const relevant=byStation(this.db,pt.id);
  const picture='<img src="'+thumbPath(pt)+'" alt="">';
  const preview=relevant.length?'<button class="album-cover" data-a="album-'+relevant[0].id+'" aria-label="查看'+esc(relevant[0].name)+'相册">'+picture+'<span>看相册</span></button>':picture;
  box.innerHTML='<div class="card-info">'+preview+'<div><h3>'+esc(pt.name)+(exact?'':'附近')+'</h3><p>第 '+(j+1)+' 段 · '+fr+(lev?' · '+esc(lev):'')+'</p></div><button class="circle" data-a="unpick" aria-label="取消选择">'+icon('close')+'</button></div>'+floors+
  '<div class="actions"><button class="primary" data-a="map-view">'+icon('pano')+'进入实景</button><button data-a="map-world">'+icon('cube')+'三维查看</button>'+
  (db.ready.model&&!c.level?'<button data-a="map-plan" title="从当前机位步行至'+esc(pt.name)+'">'+icon('route')+'步行到站</button>':'')+'</div>';
  this.menus.markOnMap();
  if(pan)this.map.focus(this.point.mark.en,Math.max(this.map.scale,2.45));
  this.sync(true);
 }
 async choose(id,mode='view',fromHome=false){
  const s=this.db.bySlug.get(id);if(!s)return;
  this.angle=null;this.above=null;this.returnRoof='';
  this.menus.close(true);
  if(this.mode===mode&&mode==='map'){this.selectMap({slug:id},true);return}
  if(this.mode==='world'&&mode==='world'){
   if(!this.world?.loaded){this.say('三维画面正在载入');return}
   this.world.position(this.db.byKey.get(s.k),s.f,s.az,'first');return;
  }
  if(this.mode!=='view')await this.setMode('view',null,true);
  if(s.outlook)this.angle=this.db.albums?.angles.get(s.id)||null;
  await this.player.open(fromHome&&id===this.home.id?this.home:s);
  if(mode!=='view')await this.setMode(mode,'first',true);
 }
 async usePoint(mode){
  const d=this.point;if(!d)return;
  if(d.exact)await this.choose(d.pt.id,mode);
  else{
   const p=this.db.byKey.get(d.k).at(d.f);
   await this.setMode('view',null,true);
   await this.player.still(d.k,d.f,{az:p[4],el:0,reset:true});
   if(mode!=='view')await this.setMode(mode,'first',true);
  }
 }
 sync(force=false){
  if(!this.player)return;
  const p=this.player,c=p.clip,st=p.station;
  if(!st)return;
  if(this.mode==='world'){
   if(force&&this.world?.loaded)this.world.report(true);
   return;
  }
  const az=p.s.az,now=performance.now();
  if(this.mode==='view'){
   if(!this.scrubbing){
    $('#fill').style.width=(100*p.frame/(c.frames-1))+'%';
    $('#seek').value=p.frame;ct('#elapsed',formatTime(p.frame/100));
   }
   if(!force&&now-(this.syncAt||0)<50)return;
   this.syncAt=now;
   this.guide();
  }
  if(this.mode!=='world'){
   $('.dial').style.transform='rotate('+(-az)+'deg)';
   this.map.set(c,p.p,az,st,this.mode==='map'?this.point?.mark:null);
  }
  if(this.rendered!==st||force||this.angle&&(p.frame!==this.angle.v.f||p.playing)||this.above&&(p.playing||p.frame!==this.db.lookout.reference)||c.level&&this.playing!==p.playing){
   this.display(c,st);
   this.rendered=st;
  }
  if(this.lastId!==c.id||force){
   this.lastId=c.id;
   ct('#length',formatTime(c.frames/100));
   $('#seek').max=c.frames-1;$('#seek').value=p.frame;
   $('#ticks').innerHTML=c.seq.map(s=>'<b style="left:'+(s.f*100/(c.frames-1)).toFixed(3)+'%"></b>').join('');
  }
  if(force||this.playing!==p.playing){
   this.playing=p.playing;
   const btn=control('play');
   pict(btn,p.playing?'pause':'play');
   if(this.mode==='view')this.clearState();
   btn.setAttribute('aria-label',p.playing?'暂停':'自动浏览全景');
   btn.title=p.playing?'暂停（空格）':'自动浏览全景（空格）';
   const audio=control('audio');pict(audio,p.muted?'mute':'sound');
   audio.setAttribute('aria-pressed',String(!p.muted));
   ct('.speed',p.speed+'×');
   ct('#quality span',({master:'4K 100',desktop:'4K',mobile:'流畅'})[p.quality]||'全景');
   control('prev').disabled=st.number===0&&p.frame===0;
   control('next').disabled=st.number===this.db.stations.length-1;
  }
 }
 display(c,st){
  st=roofHeading(this,c,st,angleHeading(this,c,st))||st;
  if(this.visits)st=this.visits.heading(st);
  ct('#chapter-no',String(c.index+1).padStart(2,'0')+' / '+String(this.db.clips.length).padStart(2,'0'));
  const spot=st.name.endsWith(' · 观察点');
  const [label,detail]=spot?st.name.slice(0,-6).split(' · '):[st.name];
  ct('#chapter',c.title);ct('#level',spot?detail||'观察点':levelName(st.floor));
  ct('#title',label);ct('#caption',st.note);
  if(this.mode==='view'&&this.pins?.enabled&&!this.player.playing)this.pins.update();
 }
 guide(){
  const p=this.player,c=p.clip;
  this.visits?.paint();
  const f=p.frame,[a,b,t]=c.walk(f,1,5);
  const btn=$('#forward'),l=$('#marker');
  const strip=$('#street-steps');
  strip.hidden=!!(p.playing||this.visits?.opened||this.activeCompare);
  if(!strip.hidden){
   const ahead=strip.firstElementChild,back=strip.lastElementChild;
   const start=f<=c.snap[0],end=f>=c.snap.at(-1);
   back.disabled=start&&!c.index;
   ahead.disabled=end&&c.index===this.db.clips.length-1;
   const prev=start&&!back.disabled?'上段':'后退',next=end&&!ahead.disabled?'下段':'前进';
   if(back.firstElementChild.textContent!==prev)back.firstElementChild.textContent=prev;
   if(ahead.lastElementChild.textContent!==next)ahead.lastElementChild.textContent=next;
   back.setAttribute('aria-label',prev==='上段'?'转到上一段结尾':'退回一个实拍机位');
   ahead.setAttribute('aria-label',next==='下段'?'转到下一段开头':'前进一个实拍机位');
  }
  const can=!p.playing&&!c.level&&dist(a,b)>.65&&innerHeight>340;
  const q=can?this.pano.screen(bearing(a,b),-13):null;
  btn.hidden=!q||q[0]<.10||q[0]>.89||q[1]<.24||q[1]>(innerHeight<540?.66:.75);
  if(!btn.hidden){
   btn.style.left=(q[0]*100)+'%';btn.style.top=(clamp(q[1],.47,innerWidth<740?.59:.67)*100)+'%';
   if(innerWidth<740&&q[0]>.68&&q[1]>.55)btn.hidden=true;
   if(!strip.hidden&&q[0]*innerWidth<118&&q[1]<.62)btn.hidden=true;
  }
  this.pins?.update();
  if(this.pins?.enabled||this.visits?.opened){l.hidden=true;return}
  const target=c.seq[lowerBound(c.stationFrames,f+350)];
  if(!can||!target||target.f-f>4300){l.hidden=true;return}
  const m=dist(a,target.en);
  const projected=m>6&&m<48?this.pano.screen(bearing(a,target.en),clamp(Math.atan2(target.en[2]+2-a[3],m)/RAD+2.4,-4,15)):null;
  l.hidden=!projected||projected[0]<.16||projected[0]>.81||projected[1]<.26||projected[1]>.61;
  if(!l.hidden){
   l.style.left=(100*projected[0])+'%';l.style.top=(100*projected[1]-4)+'%';
   l.dataset.go=target.id;ct('#marker span',target.name+' · '+Math.round(m)+' m');
  }
 }
 nearStation(r){
  const p=this.player,z=p.station.number;
  return this.choose(this.db.stations[clamp(z+(r<0&&z===0?0:r),0,this.db.stations.length-1)].id);
 }
 async action(a,node){
  const p=this.player,world=this.mode==='world',map=this.mode==='map';
  if(a.startsWith('path-face-')){
   const id=a.slice(5);
   if(!this.db.bySlug.has(id))return;
   this.menus.close(true);
   if(!world)await this.setMode('world','bird');
   if(this.mode==='world'&&this.world?.loaded)await this.world.trip.choose(id);
   return;
  }
  if(a==='clear-back'||a==='clear-view')return this.clearView(a==='clear-view');
  if(a==='clear-play'){
   if(world)this.world.follow();else p.toggle();
   $(world?'#scene':'#photo').focus({preventScroll:true});return;
  }
  if(skyAction(this,a))return;
  if(a==='info'&&this.mode==='view'&&this.visits?.opened)return this.visits.detail();
  if(a.startsWith('revisit-'))return this.visits?.action(a,node);
  if(world&&!this.world?.loaded&&['plus','minus','center','orient','follow','modelLayers'].includes(a))return;
  if(['plus','minus'].includes(a)){
   const f=a==='plus'?1.24:1/1.24;
   if(map)this.map.zoom(f);else if(world)this.world.zoom(f);else this.pano.zoom(f);
   return;
  }
  switch(a){
   case 'home':return this.choose(this.home.id,'view',true);
    case 'split':return this.toggleDuet();
   case 'play':return p.toggle();
   case 'step-ahead':case 'step-back':
    if(this.mode==='view'&&!p.playing)return p.step(a==='step-ahead'?1:-1);
    return;
   case 'prev':return this.nearStation(-1);
   case 'next':return this.nearStation(1);
   case 'audio':p.sound();return this.say(p.muted?'已静音':'已启用拍摄原声',1250);
   case 'center':
    if(world)return this.world.recenter();
    if(this.above)return aim(this,this.above);
    this.pano.state.zoom=1;p.s.az=p.p[4];p.s.el=0;this.pano.request();this.sync(true);return;
   case 'orient':if(world)return this.world.north();p.s.az=0;this.pano.request();this.sync();return;
   case 'expand':try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else if(document.documentElement.webkitRequestFullscreen)document.documentElement.webkitRequestFullscreen();
    else this.say('浏览器不提供全屏模式');
   }catch(e){this.say('浏览器没有进入全屏')}return;
   case 'find':case 'list':return this.menus.drawer(a,map&&!this.mobile());
   case 'fit':this.map.fit();return;
   case 'here':this.map.focus(p.p,4);this.selectMap({k:p.clip.id,f:p.frame});return;
   case 'unpick':this.point=null;this.menus.markOnMap();$('#map-card').hidden=true;this.sync(true);return;
   case 'map-view':case 'map-world':return this.usePoint(a.slice(4));
   case 'map-plan':{
    const station=this.point?.pt;if(!station)return;
    await this.setMode('world','bird');
    if(this.mode==='world'&&this.world?.loaded)await this.world.trip.choose(station.id);return
   }
   case 'plan':return this.world?.trip?.choose();
   case 'real':return this.setMode('view');
   case 'follow':return this.world.follow();
   case 'ambient':return this.world?.sequence?.sound();
   case 'close':return this.menus.close();
  }
  return this.menus.action(a,node);
 }
 events(){
  window.addEventListener('hashchange',()=>this.init().catch(()=>this.say('这个链接暂时未能载入，请从地点目录选择。')));
  $('#forward').addEventListener('click',()=>this.player.step(1));
  document.addEventListener('click',e=>{
   const b=e.target.closest('button,a');
   if(e.target===$('#backdrop')){this.menus.close();return}
   if(!b)return;
   const d=b.dataset;
   if(d.mode)this.setMode(d.mode);
   else if(d.a)this.action(d.a,b);
   else if(d.eye){
    this.world?.view(d.eye);
    if(e.detail&&this.world?.live)this.world.canvas.focus({preventScroll:true});
   }
   else if(d.mapgo)this.selectMap({slug:d.mapgo},true);
   else if(d.go)this.choose(d.go,d.in||'view');
  });
  const seek=$('#seek'),scrub=$('#scrub');
  const preview=(f,x)=>{
   const c=this.player.clip;
   scrub.textContent=formatTime(f/100)+' · '+c.near(f).name;scrub.hidden=false;
   const w=$('#rail').clientWidth;
   scrub.style.left=clamp(x,Math.min(45,w/2),Math.max(w/2,w-45))+'px';
  };
  seek.addEventListener('pointermove',e=>{
   const r=seek.getBoundingClientRect(),x=clamp(e.clientX-r.left,0,r.width);preview(x/r.width*Number(seek.max),x);
  });
  seek.addEventListener('pointerleave',()=>scrub.hidden=true);
  seek.addEventListener('pointercancel',()=>{scrub.hidden=true;this.scrubbing=false;this.sync(true)});
  seek.addEventListener('input',()=>{
   const f=+seek.value;this.scrubbing=true;$('#fill').style.width=(100*f/Number(seek.max))+'%';
   ct('#elapsed',formatTime(f/100));preview(f,f*seek.clientWidth/Number(seek.max));
  });
  seek.addEventListener('change',()=>{
   const p=this.player;this.scrubbing=false;scrub.hidden=true;
   p.goTo(p.clip.id,+seek.value,p.playing);
  });
  window.addEventListener('resize',()=>{
   if(this.mode==='map'&&this.mobile()===!!this.map.side){this.pin();this.map.fit()}
   this.pano.request();this.sync();
  });
  document.addEventListener('keydown',e=>{
   if(e.altKey||e.metaKey||e.ctrlKey)return;
   const k=e.key.toLowerCase(),p=this.player;
   if(this.cleared&&['escape','m','v','k','j','b','?','p'].includes(k)){
    this.clearView(false);
    if(k==='escape'){e.preventDefault();return}
   }
   if(k==='escape'){
    if(!this.menus.modal()&&this.visits?.opened)this.visits.action('revisit-close');
    else this.menus.close();
    return;
   }
   if(e.target.matches('input,select,textarea')||this.menus.modal())return;
   if(k==='h'&&!e.repeat&&this.mode!=='map'){e.preventDefault();this.clearView(!this.cleared);return}
   if(k==='k'){e.preventDefault();this.action('find');return}
   if(k==='m')this.setMode(this.mode==='map'?'view':'map');
   if(k==='v')this.setMode(this.mode==='world'?'view':'world');
   if(k==='f')this.action('expand');
    if(k==='p'&&this.mode==='view')this.action('split');
   if(k==='?')this.menus.how();
   if(k==='r'&&this.mode!=='map')this.action('center');
   if(k==='+'||k==='=')this.action('plus');
   if(k==='-')this.action('minus');
   if(this.mode!=='view')return;
   if(k==='j'&&!e.repeat&&this.visits){e.preventDefault();this.visits.keypress();return}
   if(k==='b'&&!e.repeat&&this.pins){e.preventDefault();this.pins.toggle(!this.pins.enabled,true);return}
   if(k===' '&&!e.target.matches('button,a')){e.preventDefault();p.toggle()}
   if(k==='arrowleft'||k==='arrowright'){e.preventDefault();this.pano.turn(k==='arrowleft'?-7:7)}
   if(k==='arrowup'||k==='arrowdown'){
    e.preventDefault();
    if(e.shiftKey)this.pano.turn(0,k==='arrowup'?5:-5);
    else if(!e.repeat)p.step(k==='arrowup'?1:-1);
   }
  });
 }
}
install();
async function boot(){
 try{
  if(!window.DecompressionStream)throw Error('请使用新版浏览器');
  const db=await dataset();
  db.albums=await albums(db.tour,db.approaches);
  db.lookout=await readLookout(db);
  db.revisits=await readRevisits(db);
  const app=new Explorer(db);
  const onlyScripts=()=>{if(!navigator.connection?.saveData)import('./world.js').catch(()=>{})};
  if('requestIdleCallback'in window)requestIdleCallback(onlyScripts,{timeout:2500});
  else setTimeout(onlyScripts,1200);
  await app.init();app.free();
  if(new URLSearchParams(location.search).get('measure')==='route'&&app.mode==='world'&&!db.tour.static)
   import('./draw-check.js').then(({openCheck})=>openCheck(app)).catch(()=>app.say('测试工具未载入，请刷新后再试。'));
  if(!db.tour.static&&db.albums)import('./place-pins.js').then(({PlacePins})=>{app.pins=new PlacePins(app)}).catch(()=>{});
 }catch(e){
  console.error(e);
  $('#status').hidden=false;$('.spinner').hidden=true;
  ct('#status-text',location.protocol==='file:'?'请用项目目录里的「启动校园漫游」打开，浏览器直接打开文件无法读取全景数据。':!window.DecompressionStream?'请升级浏览器或系统后再打开漫游。':'校园数据未能打开，请刷新后重试。');
 }
}
boot();
