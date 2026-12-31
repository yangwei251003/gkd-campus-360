import {RAD,clamp} from './geo.js';

// The overview fit solves for screen margins. Its optical centre can be
// many metres underground, especially in portrait. Slide the pivot along
// the exact viewing ray without changing the fitted camera position.
export function rebaseOrbit(view,height=12){
 const {aim,az,el,range}=view;
 const depth=(height-aim[2])/Math.max(.01,Math.sin(-el*RAD));
 const shift=Math.min(range-32,depth);
 if(shift<=0)return;
 const distance=shift*Math.cos(el*RAD);
 aim[0]-=Math.sin(az*RAD)*distance;
 aim[1]-=Math.cos(az*RAD)*distance;
 aim[2]-=Math.sin(el*RAD)*shift;
 view.range-=shift;
}

// A close orbit can put a high-rise between the camera and the ground
// even at maximum tilt. Keep the camera above that roof; ease back down
// after passing it. A deliberate floor section must remain accessible.
export function roofClearance(roofs,x,y,z){
 if(!roofs||z>108)return 0;
 const d=1.3;
 const h=Math.max(roofs.height(x,y),roofs.height(x-d,y),roofs.height(x+d,y),
                  roofs.height(x,y-d),roofs.height(x,y+d));
 return Math.max(0,h+4-z);
}

// Offsets in the east/north plane through the centre of the orbit.
// Clamp the ray near the horizon, where its intersection escapes to infinity.
export function birdOffset(view,x,y,range=view.range){
 const {clientWidth:w,clientHeight:h}=view.canvas;
 const scale=2*Math.tan(view.fov*RAD/2)/Math.max(1,h);
 const az=view.az*RAD,down=clamp(-view.el+(view.lift||0),1,84)*RAD;
 const u=(x-w*.5)*scale,v=(h*.5-y)*scale,s=Math.sin(down);
 const length=range/Math.max(.28,.56*s,s-v*Math.cos(down));
 const right=length*s*u,ahead=length*v;
 return [right*Math.cos(az)+ahead*Math.sin(az),ahead*Math.cos(az)-right*Math.sin(az)];
}

// A soft centre is important for a thumb at rest. Limit diagonal speed
// to the axial speed and keep the outermost 13% for running.
export function stickInput(x,y,width){
 const distance=Math.hypot(x,y),radius=distance/Math.max(1,width);
 const unit=clamp((radius-.055)/.255,0,1);
 const scale=unit*(.62+.38*unit)/Math.max(distance,1);
 return {stick:[x*scale,-y*scale],run:clamp((radius-.36)/.13,0,1)};
}

// Map and world surfaces keep the two old and new touch centroids together.
// One pointermove can translate and zoom the same anchor in a single update.
export function bindControls(canvas,actions,labels=null){
 const down=new Map;
 const local=e=>{
  const r=canvas.getBoundingClientRect();
  return [e.clientX-r.left,e.clientY-r.top];
 };
 const pair=()=>{
  const [a,b]=down.values();
  return [(a[0]+b[0])*.5,(a[1]+b[1])*.5,Math.hypot(b[0]-a[0],b[1]-a[1])];
 };
 let origin,button,label,dragging,tappable,device;
 const reset=()=>{
  const ids=[...down.keys()];
  down.clear();label=null;dragging=tappable=false;
  for(const id of ids)if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  canvas.style.cursor='';
 };
 const start=e=>{
  if(down.has(e.pointerId)||e.button<0||e.button>2||!actions.enabled())return;
  if(e.button===2&&!actions.look)return;
  if(e.button!==0)e.preventDefault();
  if(down.size&&(device!=='touch'||e.pointerType!=='touch'||down.size>=2))return;
  canvas.setPointerCapture(e.pointerId);
  const p=local(e);
  down.set(e.pointerId,p);
  if(down.size===2){
   tappable=false;label=null;
   return;
  }
  canvas.focus({preventScroll:true});
  button=e.button;origin=p;device=e.pointerType;
  label=labels?.contains(e.target)?e.target.closest('button'):null;
  tappable=button===0&&!e.shiftKey;
  dragging=false;
  canvas.style.cursor='grabbing';
 };
 const move=e=>{
  const old=down.get(e.pointerId);
  if(!old){if(!down.size&&actions.hover)actions.hover(...local(e));return}
  if(!actions.enabled()){reset();return}
  const p=local(e);
  if(down.size===2){
   const [ox,oy,d]=pair();
   down.set(e.pointerId,p);
   const [x,y,length]=pair();
   actions.transform(d>8&&length>8?length/d:1,x,y,x-ox,y-oy);
   return;
  }
  down.set(e.pointerId,p);
  const [x,y]=p,start=dragging?old:origin;
  if(!dragging&&Math.hypot(x-origin[0],y-origin[1])<(device==='touch'?6:3))return;
  tappable=false;dragging=true;
  const dx=x-start[0],dy=y-start[1];
  if(!actions.look||actions.orbit()&&(button===1||e.shiftKey))actions.transform(1,x,y,dx,dy);
  else actions.look(dx,dy,button!==0,e);
 };
 const end=e=>{
  if(!down.delete(e.pointerId))return;
  if(down.size){
   // Lifting one finger must not turn a pinch into a tap or an abrupt orbit.
   origin=down.values().next().value;
   dragging=tappable=false;
   return;
  }
  const [x,y]=local(e),target=label;
  const tap=tappable&&e.type==='pointerup'&&actions.enabled()&&
   Math.hypot(x-origin[0],y-origin[1])<(device==='touch'?6:3);
  reset();
  if(tap){
   if(!target)actions.tap(x,y);
   else if(!target.hidden&&target.isConnected)target.click();
  }
 };
 for(const node of [canvas,labels].filter(Boolean)){
  node.addEventListener('pointerdown',start);
  // Suppress native middle-button autoscroll even over a building label.
  for(const type of ['mousedown','auxclick'])node.addEventListener(type,e=>{
   if(e.button===1)e.preventDefault();
  });
  if(actions.look)node.addEventListener('contextmenu',e=>e.preventDefault());
  node.addEventListener('wheel',e=>{
   if(!actions.enabled())return;
   e.preventDefault();
   const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?canvas.clientHeight:1);
   actions.transform(Math.exp(-clamp(delta,-155,155)*.0019),...local(e),0,0);
  },{passive:false});
 }
 // Pointer capture transfers a label drag to the canvas. Only a stationary
 // primary release should open the label. Keep keyboard activation available.
 labels?.addEventListener('click',e=>{
  if(e.detail){e.preventDefault();e.stopImmediatePropagation()}
 },true);
 labels?.addEventListener('touchend',e=>{
  if(e.cancelable&&e.target.closest('button'))e.preventDefault();
 },{passive:false,capture:true});
 canvas.addEventListener('pointermove',move);
 for(const key of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(key,end);
 window.addEventListener('blur',reset);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
 return reset;
}
