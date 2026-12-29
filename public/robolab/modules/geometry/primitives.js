import * as T from 'three';
export const SHAPES={
 'geo-box':{name:'Khối hộp',size:{x:3,y:2,z:3}},
 'geo-cylinder':{name:'Khối trụ',size:{x:2,y:3,z:2}},
 'geo-sphere':{name:'Khối cầu',size:{x:3,y:3,z:3}},
 'geo-cone':{name:'Khối nón',size:{x:3,y:3,z:3}}
};
export function isGeometry(type){return Object.hasOwn(SHAPES,type)}
export function geometryParams(type,raw){
 const d=SHAPES[type];if(!d)throw new Error('Loại khối không hợp lệ.');
 if(raw===undefined)return {...d.size,color:'#aab8c3'};
 if(!raw||!['x','y','z'].every(k=>Number.isFinite(raw[k])&&raw[k]>=.1&&raw[k]<=100)||typeof raw.color!=='string'||!/^#[a-f0-9]{6}$/i.test(raw.color))throw new Error('Kích thước hoặc màu khối không hợp lệ.');
 return {x:raw.x,y:raw.y,z:raw.z,color:raw.color};
}
export function makeGeometryModel(type,raw){
 const p=geometryParams(type,raw);let geometry;
 if(type==='geo-box')geometry=new T.BoxGeometry(p.x,p.y,p.z);
 else if(type==='geo-sphere'){geometry=new T.SphereGeometry(.5,32,24);geometry.scale(p.x,p.y,p.z);}
 else {geometry=new T.CylinderGeometry(type==='geo-cone'?0:.5,.5,1,48);geometry.scale(p.x,p.y,p.z);}
 geometry.translate(0,p.y/2,0);
 const g=new T.Group(),mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color:p.color,roughness:.65,metalness:0}));
 mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);
 return {g,extras:{}};
}
