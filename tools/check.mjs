import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {json,unpack,objects,maps} from './scene.mjs';
import {Navigation} from '../js/movement.js';
import {PathNet,attachObservations} from '../js/paths.js';
import {gunzipSync} from 'node:zlib';
const {tour,plan}=json('data/guide.json'),stops=new Set();
for(const c of tour.chapters){
 const bytes=gunzipSync(Buffer.from(c.track,'base64'));assert.equal(bytes.length,Math.ceil(c.frames/20)*20);
 assert.equal(c.shots.length,c.north.length);
}
for(const s of tour.stations){
 assert(!stops.has(s.id));stops.add(s.id);
 assert(tour.chapters.find(c=>c.id===s.k).shots.includes(s.f));
 for(const file of ['media/thumbs/'+s.id+'.webp','media/views/'+s.k+'/'+String(s.f).padStart(6,'0')+'.webp'])assert.equal(read(file).toString('ascii',8,12),'WEBP',file);
}
let triangles=0,meshes=0;
for(const {g,m} of objects()){
 const a=g.attributes.position;
 for(const x of a.array)assert(Number.isFinite(x),m.tag);
 for(const i of g.index.array)assert(i<a.count,m.tag);
 assert.equal(g.index.count%3,0);triangles+=g.index.count/3;meshes++;
}
const root='assets/portico/';
const nav=new Navigation(json(root+'nav.json'),unpack(root+'nav.bin'));
const net=attachObservations(new PathNet(json(root+'paths.json'),unpack(root+'paths.bin')),nav,[]);
const id=net.stops.dorm12,tree=net.from(net.v[id],nav,id);
const reached=tour.stations.filter(s=>Number.isFinite(net.distance(tree,s.id)));
const textures=maps();for(const [path,buf]of textures)assert.equal(buf.toString('ascii',8,12),'WEBP',path);
console.log({places:stops.size,walkable:reached.length,buildings:plan.buildings.length,triangles,meshes,textures:textures.length});
assert.equal(reached.length,114);assert.equal(stops.size,117);
