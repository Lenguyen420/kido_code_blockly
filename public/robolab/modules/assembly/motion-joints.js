import * as T from 'three';
import {pose,writePose,component} from './fixed-joints.js';
export function validateMotion(raw,parts,anchors,fixed){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>499)throw new Error('Danh sách khớp động không hợp lệ.');
 const ids=new Set(parts.map(p=>p.id)),seen=new Set(),edges=[...fixed],out=[];
 for(const j of raw){
  if(!j||typeof j.id!=='string'||!/^j[a-f0-9]{32}$/.test(j.id)||seen.has(j.id)||!ids.has(j.a)||!ids.has(j.b)||component(edges,j.a).has(j.b)||!['revolute','prismatic'].includes(j.kind)||!['x','y','z'].includes(j.axis)||!anchors.some(a=>a.id===j.source&&a.partId===j.a)||!anchors.some(a=>a.id===j.target&&a.partId===j.b)||![j.min,j.max,j.value].every(Number.isFinite)||j.min>0||j.max<0||j.min>=j.max||j.value<j.min||j.value>j.max||Math.max(Math.abs(j.min),Math.abs(j.max))>(j.kind==='revolute'?3600:1000))throw new Error('Khớp động không hợp lệ hoặc tạo vòng.');
  seen.add(j.id);edges.push({a:j.a,b:j.b});out.push({id:j.id,a:j.a,b:j.b,source:j.source,target:j.target,kind:j.kind,axis:j.axis,min:j.min,max:j.max,value:j.value});
 }
 return out;
}
export function applyMotion(parts,anchors,edges,j,value){
 if(!Number.isFinite(value)||value<j.min||value>j.max)throw new Error('Vượt giới hạn khớp.');
 const base=parts.find(p=>p.id===j.b),target=anchors.find(a=>a.id===j.target);
 if(!base||!target)throw new Error('Thiếu điểm gắn khớp.');
 const frame=pose(base),pivot=new T.Vector3(target.x,target.y,target.z).applyMatrix4(frame);
 const axis=new T.Vector3(j.axis==='x'?1:0,j.axis==='y'?1:0,j.axis==='z'?1:0).transformDirection(frame);
 const d=value-j.value;
 let delta;
 if(j.kind==='revolute')delta=new T.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z).multiply(new T.Matrix4().makeRotationAxis(axis,d*Math.PI/180)).multiply(new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
 else delta=new T.Matrix4().makeTranslation(axis.x*d,axis.y*d,axis.z*d);
 const moving=component(edges.filter(e=>e!==j),j.a);
 if(moving.has(j.b))throw new Error('Không thể điều khiển khớp trong vòng kín.');
 for(const p of parts)if(moving.has(p.id))writePose(p,delta.clone().multiply(pose(p)));
 j.value=value;
}
