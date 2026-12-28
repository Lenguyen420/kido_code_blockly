import * as T from 'three';
const rad=Math.PI/180,deg=180/Math.PI;
export function pose(part){
 return new T.Matrix4().compose(new T.Vector3(part.x,part.y,part.z),new T.Quaternion().setFromEuler(new T.Euler((part.rx||0)*rad,part.r*rad,(part.rz||0)*rad)),new T.Vector3(1,1,1));
}
export function writePose(part,m){
 const v=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3();
 m.decompose(v,q,s);const e=new T.Euler().setFromQuaternion(q,'XYZ');
 Object.assign(part,{x:v.x,y:v.y,z:v.z,rx:e.x*deg,r:e.y*deg,rz:e.z*deg});
}
export function component(joints,id){
 const ids=new Set([id]),queue=[id];
 for(let i=0;i<queue.length;i++)for(const j of joints){
  const other=j.a===queue[i]?j.b:j.b===queue[i]?j.a:null;
  if(other&&!ids.has(other)){ids.add(other);queue.push(other);}
 }
 return ids;
}
// All stored poses are world coordinates in the assembly's local frame.
export function moveComponent(parts,joints,id,before){
 const active=parts.find(p=>p.id===id);if(!active)return;
 const delta=pose(active).multiply(before.clone().invert());
 const ids=component(joints,id);
 for(const p of parts)if(p.id!==id&&ids.has(p.id))writePose(p,delta.clone().multiply(pose(p)));
}
export function validateJoints(raw,ids){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>499)throw new Error('Danh sách liên kết không hợp lệ.');
 const result=[];
 for(const j of raw){
  if(!j||!ids.has(j.a)||!ids.has(j.b)||j.a===j.b||component(result,j.a).has(j.b))throw new Error('Liên kết lắp ráp không hợp lệ hoặc tạo vòng.');
  result.push({a:j.a,b:j.b});
 }
 return result;
}
