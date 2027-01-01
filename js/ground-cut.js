// Volumes in the local 7-degree floor plans. Split crossing triangles at the
// doorway instead of hiding whole strips of glass, floor slabs or long beams.
const stadium=[
 [8.2,33,96.71,107,4.31,14.61],[33,47,96.26,107,4.31,14.61],
 [39.61,46.5,94.49,104,4.31,14.61],[44.76,61,91.49,108,4.31,15.41],
 [47.74,56.95,87.7,94,4.31,15.41],[48.28,56.95,83.34,89,4.31,15.41],
 [49.8,55.81,78.89,84,10.76,14.21]
];
const south=[[-20,30,75.51,86.98,4.277,6.14],[-29.2,-3.09,-75.5,-42.64,4.275,4.33],
 [-26.11,-23.68,-50.6,-46.91,4.276,9.192],[-4.34,-1.98,-50.6,-46.91,4.276,9.192]];
const pond=[ [60.95,74.75,2.91,10.74,-1.5,4.538],[61.15,67.69,9.8,13.62,-1.45,4.24],
 [61.17,75.1,-2.1,2.915,-1.19,4.806],[89.18,96.55,17.02,37.46,-1.62,4.039] ];
const boxes={
 'academic/t8':[[188.42,200.24,218.14,226.21,-1,4.424],[193.687,214.41,158.7,168.054,-1.3,9.55],[160.01,188.71,202.48,208.49,.4,14.81],[181.499,194.82,174.38,183.27,35.84,49.01]],
 'academic/9-entrance':[[242.32,242.72,140.31,153.4,4.26,5.73],[217.98,236.99,129,154.11,1.14,6.97],[236.7,240.14,153.5,163.84,1.44,4.39]],
 'academic/t1':pond,'academic/t1-east':pond,'academic/service-entrance':[...pond,[74.2,84.7,7.92,8.33,.14,4.97]],
 'academic/t5':[[107.45,117.22,13.95,47.11,-1.5,4.08]],
 'academic/service':[[90.89,101.24,16.21,38.33,-1.66,4.056]],
 'academic/connecting-gallery':[[91.36,113.36,17.08,37.73,.03,4.06]],
 'sport/track':stadium,'sport/east-corner':stadium,'sport/east-landing':stadium,'sport/north-return':stadium,
 'sport/courts':[...stadium,...south],'circulation/stadium':stadium,'circulation/gateways':stadium
};
const c=.992546151641322,s=.121869343405147;
export function reviseGround(g,tag){
 const areas=boxes[tag];if(!areas)return;
 const arena=/^(sport|circulation)\//.test(tag);
 const attrs=Object.values(g.attributes),pos=g.attributes.position,base=pos.count;
 const added=attrs.map(()=>[]),coords=new Float64Array(base*3),extra=[];
 for(let i=0;i<base;i++){
  const j=i*3,u=pos.array[j]+(arena?176:386),v=pos.array[j+2]+(arena?-161:103);
  coords[j]=c*u+s*v;coords[j+1]=s*u-c*v;coords[j+2]=pos.array[j+1];
 }
 function value(i,j){return i<base?coords[i*3+j]:extra[(i-base)*3+j]}
 function along(a,b,k,t){
  const id=base+extra.length/3;
  for(let j=0;j<3;j++)extra.push(value(a,j)*(1-t)+value(b,j)*t);
  for(let j=0;j<attrs.length;j++){
   const {itemSize:d,array:src}=attrs[j],out=added[j],u=a<base?src:out,v=b<base?src:out;
   const l=(a<base?a:a-base)*d,r=(b<base?b:b-base)*d;
   for(let n=0;n<d;n++)out.push(u[l+n]*(1-t)+v[r+n]*t)
  }
  return id
 }
 const out=[],end=[],previous=g.index.array;
 function carve(poly,i){
  if(poly.length<3)return;
  for(;i<areas.length;i++){
   const box=areas[i];
   let missed=false;
   for(let d=0;d<3;d++){
    let lo=Infinity,hi=-Infinity;
    for(let a of poly){const v=value(a,d);if(v<lo)lo=v;if(v>hi)hi=v}
    if(lo>=box[2*d+1]||hi<=box[2*d]){missed=true;break}
   }
   if(missed)continue;
   let pending=poly;
   for(let edge=0;edge<6&&pending.length>2;edge++){
    const d=edge>>1,limit=box[edge],sign=edge%2?-1:1,inside=[],outside=[];
    let a=pending[pending.length-1],va=(value(a,d)-limit)*sign;
    for(const b of pending){
     const vb=(value(b,d)-limit)*sign;
     if((va<0)!==(vb<0)){
      const id=along(a,b,d,va/(va-vb));
      outside.push(id);inside.push(id);
     }
     (vb<0?outside:inside).push(b);a=b;va=vb
    }
    if(outside.length>2)carve(outside,i+1);
    pending=inside
   }
   return
  }
  for(let k=2;k<poly.length;k++)out.push(poly[0],poly[k-1],poly[k])
 }
 let j=0;
 for(const hi of g.userData.levels){
  for(;j<hi;j+=3)carve([previous[j],previous[j+1],previous[j+2]],0);
  end.push(out.length)
 }
 for(let k=0;k<attrs.length;k++){
  const a=attrs[k],arr=new a.array.constructor(a.array.length+added[k].length);
  arr.set(a.array);arr.set(added[k],a.array.length);a.array=arr;a.count=arr.length/a.itemSize
 }
 g.index.array=pos.count>=65536?new Uint32Array(out):new Uint16Array(out);g.index.count=out.length;g.userData.levels=end
}
