import {json,unpack,objects} from './scene.mjs';
import {Navigation} from '../js/movement.js';
import {PathNet,attachObservations,sweep} from '../js/paths.js';
import {incline} from '../js/ground-profile.js';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
const base='assets/portico/';
const nav=new Navigation(json(base+'nav.json'),unpack(base+'nav.bin'));
const net=attachObservations(new PathNet(json(base+'paths.json'),unpack(base+'paths.bin')),nav,[]);
const c=Math.cos(Math.PI*7/180),s=Math.sin(Math.PI*7/180),out=console.log;
function map([x,y,z],ar=false){return [c*x+s*y-(ar?176:386),-s*x+c*y+(ar?-161:103),z]}
function local(p,ar=false){const u=p.x+(ar?176:386),v=p.y+(ar?161:-103);return [c*u-s*v,s*u+c*v,p.z].map(k=>+k.toFixed(2))}

const tests=[];
function check(name,pts,arena=false){
 const route=pts.map(t=>map(t,arena));
 for(const reverse of [false,true]){
  const nodes=reverse?route.slice().reverse():route;
  let p=nav.ground(...nodes[0],.5),total=0,ok=!!p,issue='start';
  assert(p,name+' starting point');
  const trail=[[p.x,p.y,p.z]];
  for(const [a,b,z] of nodes.slice(1)){
   const [x,y]=[p.x,p.y],n=Math.ceil(Math.hypot(a-x,b-y)/.062);
   for(let j=1;j<=n;j++){
    const u=x+(a-x)*j/n,v=y+(b-y)*j/n;
    const q=nav.advance(p,u-p.x,v-p.y,false);
    if(!q||Math.hypot(q.x-u,q.y-v)>.003){issue=local(p,arena);ok=false;break}
    total++;p=q;trail.push([p.x,p.y,p.z]);
   }
   if(!ok)break;
  }
  if(ok&&Math.abs(p.z-nodes.at(-1)[2])>.26){issue=local(p,arena);ok=false}
  assert(ok,name+' '+(reverse?'return':'outward')+' blocked '+issue);
  if(!reverse)tests.push([name,trail]);
 }

}
for(const offset of [-1.62,0,1.62]){
 const pts=incline.map(([x,y,z],j)=>{const [a,b]=incline[Math.max(0,j-1)],[u,v]=incline[Math.min(incline.length-1,j+1)],l=Math.hypot(u-a,v-b);return [x-offset*(v-b)/l,y+offset*(u-a)/l,z]});
 check('incline'+offset,[...pts,[53.12+offset,77.36,11.55]],true)
}
check('garden',[[78.83,4.72,.21],[68.25,4.81,.55],[65.66,4.88,.56],[65.64,15.3,.58],[65.7,21.37,.58]]);
check('pond-turn',[[65.65,14.1,.58],[65.53,10.88,.59],[66.02,7.95,.59],[66.88,4.93,.53],[68.36,2.58,.39],[71.11,1.48,.26],[73.95,1.31,.2],[76.24,1.4,.2],[80.17,2.06,.21]]);
check('service',[[102.44,18,.21],[102.38,42.25,.21]]);
check('east-passage',[[93,30.03,.22],[114.3,30.03,.22]]);
check('8',[[215.29,162.1,1.49],[205.66,162.1,3.75],[199.68,162.1,5.67],[193.71,162.1,8.02],[187.23,162.1,8.02]]);
check('9right',[[224.5,138.62,2],[231.2,138.62,2.98],[234.78,138.62,2.98]]);
check('9left',[[225.27,157.19,2],[233.12,157.19,2.98],[241.3,157.19,4.23]]);
let reached=0;
const st=net.stops.dorm12,tree=net.from(net.v[st],nav,st);
for(const key of Object.keys(net.stops)){
 const path=net.chain(tree,key);if(!path)continue;reached++;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i];
  assert(sweep(nav,a,b)&&sweep(nav,b,a),key+' disconnected '+a.node+'-'+b.node);
 }
}
assert.equal(reached,114);
out('Round trips to stops',reached);
// Cast from the actual (nonlinear) walking surface. Skip meshes whose bounds
// miss the whole route before doing the more expensive triangle checks.
const ray=new T.Raycaster(),mesh=[],a=new T.Vector3(),b=a.clone();
for(const {g,m} of objects()){
 if(!/^(sport|circulation|academic|residence|porch)\//.test(m.tag))continue;
 const obj=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));obj.name=m.tag;mesh.push(obj)
}
for(const [name,line] of tests){
 const hits=[],box=new T.Box3();
 for(const [x,y,z]of line)box.expandByPoint(new T.Vector3(x,z,-y));
 box.expandByScalar(1.81);
 const candidates=mesh.filter(m=>m.geometry.boundingBox.intersectsBox(box));
 for(let j=1;j<line.length;j+=5)for(let h of [.36,1.05,1.72]){
  const [x,y,z]=line[j-1],[u,v,w]=line[Math.min(j+4,line.length-1)];
  a.set(x,z+h,-y);b.set(u,w+h,-v);
  ray.far=a.distanceTo(b);ray.set(a,b.sub(a).normalize());
  for(const r of ray.intersectObjects(candidates,false)){
   const v=r.point;
   hits.push([r.object.name,h,local({x:v.x,y:-v.z,z:v.y},name.startsWith('incline'))])
  }
 }
 out(name,line.length-1,'steps each way',hits.length,'intersections',hits.slice(0,3));
 if(hits.length)process.exitCode=1;
}
