import * as T from 'three';
import {pose} from '../assembly/fixed-joints.js';
import {makeGeometryModel} from './primitives.js';
const EPS=1e-6, MAX=12000;
let budget=0;
function tick(n=1){budget+=n;if(budget>2000000)throw Error('Phép toán quá phức tạp. Hãy giảm số mặt.');}
class Polygon{
 constructor(v){this.v=v;const a=v[1].clone().sub(v[0]),b=v[2].clone().sub(v[0]);this.n=a.cross(b).normalize();this.w=this.n.dot(v[0]);}
 flip(){this.v.reverse();this.n.negate();this.w=-this.w;}
}
function poly(v){const clean=[];for(const p of v)if(!clean.length||p.distanceToSquared(clean.at(-1))>EPS*EPS)clean.push(p);if(clean.length>2&&clean[0].distanceToSquared(clean.at(-1))<EPS*EPS)clean.pop();if(clean.length<3)return null;
 for(let i=0;i<clean.length&&clean.length>=3;){const a=clean[(i+clean.length-1)%clean.length],b=clean[i],c=clean[(i+1)%clean.length];if(b.clone().sub(a).cross(c.clone().sub(b)).lengthSq()<EPS**4){clean.splice(i,1);i=0;}else i++;}
 return clean.length>=3?new Polygon(clean):null;}
class Node{
 constructor(p=[],depth=0){this.p=[];this.f=null;this.b=null;this.plane=null;if(p.length)this.build(p,depth);}
 split(p,cf,cb,f,b){tick();const {n,w}=this.plane;const types=p.v.map(v=>{const d=n.dot(v)-w;return d>EPS?1:d< -EPS?2:0});const type=types.reduce((a,b)=>a|b,0);
 if(type===0)(n.dot(p.n)>0?cf:cb).push(p);else if(type===1)f.push(p);else if(type===2)b.push(p);else{const fv=[],bv=[];for(let i=0;i<p.v.length;i++){const j=(i+1)%p.v.length,a=p.v[i],z=p.v[j],ti=types[i],tj=types[j];if(ti!==2)fv.push(a);if(ti!==1)bv.push(a.clone());if((ti|tj)===3){const d=z.clone().sub(a),v=a.clone().addScaledVector(d,(w-n.dot(a))/n.dot(d));fv.push(v);bv.push(v.clone());}}const fp=poly(fv),bp=poly(bv);if(fp)f.push(fp);if(bp)b.push(bp);}}
 build(p,depth=0){if(!p.length)return;if(depth>1800)throw Error('Hình học quá phức tạp.');if(!this.plane){const q=p[Math.floor(p.length/2)];this.plane={n:q.n.clone(),w:q.w};}const f=[],b=[];for(const q of p)this.split(q,this.p,this.p,f,b);if(f.length){this.f??=new Node();this.f.build(f,depth+1);}if(b.length){this.b??=new Node();this.b.build(b,depth+1);}}
 invert(){for(const p of this.p)p.flip();if(this.plane){this.plane.n.negate();this.plane.w=-this.plane.w;}this.f?.invert();this.b?.invert();[this.f,this.b]=[this.b,this.f];}
 clip(p){if(!this.plane)return p.slice();let f=[],b=[];for(const q of p)this.split(q,f,b,f,b);if(this.f)f=this.f.clip(f);b=this.b?this.b.clip(b):[];return f.concat(b);}
 clipTo(n){this.p=n.clip(this.p);this.f?.clipTo(n);this.b?.clipTo(n);}
 all(){return this.p.concat(this.f?.all()||[],this.b?.all()||[]);}
}
function polygons(p,transform){const {g}=p.booleanMesh?meshModel(p.booleanMesh,p.geometry?.color||'#aab8c3'):makeGeometryModel(p.type,p.geometry);const geo=g.children[0].geometry,attr=geo.getAttribute('position'),idx=geo.index,arr=[];try{for(let i=0;i<(idx?.count||attr.count);i+=3){const v=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(attr,idx?idx.getX(i+j):i+j).applyMatrix4(transform));const q=poly(v);if(q)arr.push(q);}return arr;}finally{geo.dispose();g.children[0].material.dispose();}}
export function booleanMesh(a,b,op){
 budget=0;const A=new Node(polygons(a,new T.Matrix4())),B=new Node(polygons(b,pose(a).invert().multiply(pose(b))));
 if(op==='union'){A.clipTo(B);B.clipTo(A);B.invert();B.clipTo(A);B.invert();A.build(B.all());}
 else if(op==='subtract'){A.invert();A.clipTo(B);B.clipTo(A);B.invert();B.clipTo(A);B.invert();A.build(B.all());A.invert();}
 else if(op==='intersect'){A.invert();B.clipTo(A);B.invert();A.clipTo(B);B.clipTo(A);A.build(B.all());A.invert();}
 else throw Error('Phép toán không hợp lệ.');
 const positions=[];for(const p of A.all())for(let i=2;i<p.v.length;i++){for(const v of [p.v[0],p.v[i-1],p.v[i]])positions.push(...v.toArray());if(positions.length>MAX*9)throw Error('Kết quả vượt 12.000 tam giác.');}
 if(!positions.length)throw Error('Kết quả rỗng, không tạo khối.');
 return positions;
}
export function validateMesh(raw){if(!Array.isArray(raw)||!raw.length||raw.length%9||raw.length>MAX*9||!raw.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000000))throw Error('Mesh gia công không hợp lệ.');return raw;}
export function meshModel(raw,color){const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(validateMesh(raw),3));geometry.computeVertexNormals();const g=new T.Group(),m=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.65}));m.castShadow=true;m.receiveShadow=true;g.add(m);return {g,extras:{}};}
