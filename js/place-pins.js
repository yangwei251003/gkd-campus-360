import {angle,closest,GET,routeRoot} from './geo.js';
import {icon} from './icons.js';
import {roofPins} from './lookout.js';
const $=s=>document.querySelector(s);
export class PlacePins{
 constructor(ui){
  this.ui=ui;this.enabled=false;
  this.groups=ui.db.albums.groups;
  this.btn=document.createElement('button');
  this.btn.id='pin-toggle';this.btn.type='button';this.btn.className='circle frost';
  this.btn.title='建筑方向（B）';this.btn.setAttribute('aria-label','看建筑方向和相册');
  this.btn.setAttribute('aria-pressed','false');this.btn.innerHTML=icon('pin');
  this.btn.onclick=()=>this.toggle(!this.enabled,true);
  $('#side').append(this.btn);
  this.layer=document.createElement('div');this.layer.id='place-pins';
  this.layer.setAttribute('role','group');this.layer.setAttribute('aria-label','附近的建筑与实拍角度');
  $('#scenery').append(this.layer);
  const css=document.createElement('link');css.rel='stylesheet';css.href='assets/places.css';css.onload=()=>this.update();
  document.head.append(css);
  this.buttons=[];this.active='';
  this.address();
 }
 address(){
  const q=new URLSearchParams(location.hash.slice(1));
  if(q.has('labels'))this.toggle(q.get('labels')==='1');
  else if(this.ui.above)this.toggle(true);
  else if(this.ui.returnRoof)this.toggle(false);
  else this.update();
 }
 async toggle(value,notify=false){
  this.enabled=!!value;
  this.btn.setAttribute('aria-pressed',String(this.enabled));
  this.layer.hidden=!this.enabled;
  if(this.enabled){
   if(this.ui.player.playing)this.ui.player.pause();
   if(!this.data){
    if(!this.loading)this.loading=GET(routeRoot+'places.json').then(doc=>{
     this.data={};
     for(const [k,rows] of Object.entries(doc.clips))this.data[k]={rows,frames:rows.map(r=>r[0])};
    }).finally(()=>{this.loading=null});
    try{await this.loading}
    catch(e){this.toggle(false);this.ui.say('建筑索引暂未载入。可在地点目录查看相册。');return}
   }
   if(!this.enabled)return;
   if(notify)this.ui.say('停下时可点标签查看相册。标「估计」的方向可能受遮挡。',4000);
  }
  this.update();
  if(this.ui.mode==='view')this.ui.guide();
 }
 bind(){
  const p=this.ui.player,k=p.clip.id,f=p.frame;
  const info=this.data[k],at=info.rows[closest(info.frames,f)];
  const wanted=this.ui.angle?.v?.id||'';
  const id=k+'-'+at[0]+'-'+f+'-'+wanted+'-'+(this.ui.above?.id||'');
  if(this.active===id)return;
  this.active=id;this.buttons=[];this.layer.replaceChildren();
  const exact=at[0]===f;
  const sky=roofPins(this.ui);
  const choices=sky||[];
  for(const [key,az,el,angleId]of (sky?[]:at[1])){
   const source=angleId?.startsWith('face-')?this.ui.db.albums.angles.get(angleId)?.card:null;
   const group=source||this.groups.get(key)||this.ui.db.albums.fronts.get('face-'+key);
   if(!group||angleId&&!exact)continue;
   choices.push({name:group.name,op:'album-'+group.id,az,el,kind:angleId?'photo':'estimate',key,current:!!angleId&&wanted===angleId});
  }
  const s=p.station;
  if(!sky&&s.f===f&&!choices.some(r=>r.kind==='photo'&&Math.abs(angle(r.az-s.az))<29)){
   choices.unshift({name:s.name,op:'info',az:s.az,el:s.el||0,kind:'place',key:s.id});
  }
  choices.sort((a,b)=>Number(!!b.current)-Number(!!a.current));
  for(const c of choices){
   const b=document.createElement('button');b.type='button';
   const caption={photo:'实拍',estimate:'估计',place:'本站',roof:c.current?'到地面':'远望'}[c.kind];
   b.className='anchor-tag '+c.kind;b.dataset.a=c.op;b.dataset.key=c.key;
   if(c.kind==='roof'&&c.current)b.classList.add('selected');
   const lead=document.createElement('span'),name=document.createElement('strong');
   lead.textContent=caption;name.textContent=c.name;
   b.append(lead,name);
   b.title=(c.kind==='estimate'?'根据三维模型估计的方向，实际可能被遮挡。':'')+(c.kind==='place'?'查看地点信息':'打开实拍相册');
   if(c.kind==='roof')b.title=c.current?'切换到地面实拍':'从楼顶定位这座地标，位置为估算';
   b.setAttribute('aria-label',caption+' · '+c.name+'，'+b.title);
   b.hidden=true;this.layer.append(b);
   this.buttons.push({...c,b});
  }
 }
 update(){
  const p=this.ui.player;
  if(!this.enabled||!this.data||this.ui.mode!=='view'||p.playing||this.ui.scrubbing){
   this.layer.hidden=true;return;
  }
  this.bind();
  const w=innerWidth,h=innerHeight,small=w<710,side=h<530;
  const top=side?69:small?117:94,base=side?h-117:h-(small?201:182);
  const taken=[],forward=$('#forward');
  for(const el of [$('#side'),$('#street-steps'),$('#minimap'),$('#lower .location'),$('#player'),$('#return-walk')]){
   if(!el||el.hidden)continue;
   const p=el.getBoundingClientRect();
   if(p.width&&p.height)taken.push(p)
  }
  this.layer.hidden=false;
  const max=small?2:side?2:4;
  if(this.buttons[0]?.kind==='roof'){
   const score=v=>v.current?-1:Math.hypot(angle(v.az-p.s.az),v.el-p.s.el);
   this.buttons.sort((a,b)=>score(a)-score(b));
  }
  let shown=0;
  for(const v of this.buttons){
   const pt=this.ui.pano.screen(v.az,v.el);
   const item=v.b;
   if(!pt||shown>=max){item.hidden=true;continue}
   const [x,y]=[pt[0]*w,pt[1]*h];
   if(x<5||x>w-5||y<top+44||y>base+23){item.hidden=true;continue}
   item.hidden=false;
   const half=item.offsetWidth*.5;
   const box={left:x-half,right:x+half,top:y-item.offsetHeight-20,bottom:y+5};
   const conflicts=q=>q.left<box.right+8&&q.right>box.left-8&&q.bottom>box.top-8&&q.top<box.bottom+8;
   if(box.left<10||box.right>w-10||box.top<top||taken.some(conflicts)){
    item.hidden=true;continue;
   }
   if(!forward.hidden){
    const arrow=forward.getBoundingClientRect();
    if(conflicts(arrow)){
     if(!v.current){item.hidden=true;continue}
     const center=box.bottom+12+arrow.height/2;
     if(center+arrow.height/2<base&&center<h*.69)forward.style.top=center+'px';
     else forward.hidden=true;
    }
   }
   item.style.left=x.toFixed(2)+'px';item.style.top=y.toFixed(2)+'px';
   taken.push(box);shown++;
  }
  this.layer.dataset.count=String(shown);
  this.layer.dataset.frame=p.clip.id+'-'+p.frame;
 }
}
