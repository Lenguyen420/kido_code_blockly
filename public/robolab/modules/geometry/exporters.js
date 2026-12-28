import * as T from 'three';
const LIMIT=500000;
export function collectExport(root){
 root.updateMatrixWorld(true);
 const groups=[],bounds=new T.Box3(),warnings={degenerate:0};let triangles=0,vertices=0;
 root.traverse(o=>{
  if(!o.isMesh)return;
  const a=o.geometry?.getAttribute('position'),idx=o.geometry?.index;if(!a)return;
  const count=idx?idx.count:a.count;if(count%3)throw Error('Mesh không phải danh sách tam giác.');
  const materials=Array.isArray(o.material)?o.material:[o.material],ranges=o.geometry.groups.length?o.geometry.groups:[{start:0,count,materialIndex:0}];
  for(const range of ranges){
   const start=range.start,end=Math.min(count,start+range.count),m=materials[range.materialIndex]||materials[0];if(start%3||end%3)throw Error('Nhóm mặt không hợp lệ.');
   const positions=[],normals=[],color=m?.color?.toArray()||[.65,.7,.75],flip=o.matrixWorld.determinant()<0;
   for(let i=start;i<end;i+=3){
    const v=[0,flip?2:1,flip?1:2].map(j=>{const k=idx?idx.getX(i+j):i+j;if(k<0||k>=a.count)throw Error('Chỉ số đỉnh không hợp lệ.');return new T.Vector3().fromBufferAttribute(a,k).applyMatrix4(o.matrixWorld)});
    if(!v.every(p=>p.toArray().every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)))throw Error('Tọa độ không hợp lệ.');
    const n=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));if(n.lengthSq()<1e-20){warnings.degenerate++;continue;}n.normalize();
    if(++triangles>LIMIT)throw Error('Vượt giới hạn 500.000 tam giác khi xuất.');
    for(const p of v){bounds.expandByPoint(p);positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);}
   }
   if(positions.length){vertices+=positions.length/3;groups.push({positions,normals,color});}
  }
 });
 if(!triangles)throw Error('Không có hình học hợp lệ để xuất.');
 return {groups,bounds,triangles,vertices,warnings};
}
const scaleFor=u=>u==='mm'?10:u==='cm'?1:u==='m'?.01:(()=>{throw Error('Đơn vị không hợp lệ.')})();
export function exportSTL(data,unit){
 const s=scaleFor(unit),buf=new ArrayBuffer(84+50*data.triangles),dv=new DataView(buf);
 const label=new TextEncoder().encode('RoboLab Studio STL | '+unit+' | Z up');new Uint8Array(buf).set(label.slice(0,80));dv.setUint32(80,data.triangles,true);let off=84;
 const write=(x,y,z,k)=>{dv.setFloat32(off,x*k,true);dv.setFloat32(off+4,-z*k,true);dv.setFloat32(off+8,y*k,true);off+=12;};
 for(const g of data.groups)for(let i=0;i<g.positions.length;i+=9){write(...g.normals.slice(i,i+3),1);for(let j=0;j<9;j+=3)write(...g.positions.slice(i+j,i+j+3),s);dv.setUint16(off,0,true);off+=2;}
 return new Blob([buf],{type:'model/stl'});
}
export function exportOBJ(data,unit){
 const s=scaleFor(unit),out=['# RoboLab Studio | '+unit+' | Y up\n'];let base=1;
 for(const [i,g] of data.groups.entries()){out.push('g mesh_'+(i+1)+'\n');for(let j=0;j<g.positions.length;j+=3)out.push('v '+g.positions.slice(j,j+3).map(n=>n*s).join(' ')+'\n');for(let j=0;j<g.normals.length;j+=3)out.push('vn '+g.normals.slice(j,j+3).join(' ')+'\n');for(let j=0;j<g.positions.length/3;j+=3){const ids=[base+j,base+j+1,base+j+2];out.push('f '+ids.map(k=>k+'//'+k).join(' ')+'\n');}base+=g.positions.length/3;}
 return new Blob(out,{type:'text/plain'});
}
export function exportGLB(data){
 const doc={asset:{version:'2.0',generator:'RoboLab Studio'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[]}],materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}]};
 const chunks=[];let offset=0;
 function accessor(raw,position){const arr=Float32Array.from(raw,n=>position?n*.01:n),view=new Uint8Array(arr.length*4),dv=new DataView(view.buffer);for(let i=0;i<arr.length;i++)dv.setFloat32(i*4,arr[i],true);
 const bi=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:view.byteLength,target:34962});chunks.push(view);offset+=view.byteLength;
 const a={bufferView:bi,componentType:5126,count:arr.length/3,type:'VEC3'};
 if(position){a.min=[Infinity,Infinity,Infinity];a.max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<arr.length;i++){const k=i%3;a.min[k]=Math.min(a.min[k],arr[i]);a.max[k]=Math.max(a.max[k],arr[i]);}}
 doc.accessors.push(a);return doc.accessors.length-1;}
 for(const g of data.groups){const p=accessor(g.positions,true),n=accessor(g.normals,false),mat=doc.materials.length;doc.materials.push({pbrMetallicRoughness:{baseColorFactor:[...g.color.map(c=>Math.max(0,Math.min(1,c))),1],metallicFactor:0,roughnessFactor:.65},doubleSided:true});doc.meshes[0].primitives.push({attributes:{POSITION:p,NORMAL:n},material:mat,mode:4});}
 doc.buffers[0].byteLength=offset;
 const raw=new TextEncoder().encode(JSON.stringify(doc)),jlen=Math.ceil(raw.length/4)*4,json=new Uint8Array(jlen).fill(32);json.set(raw);
 const header=new ArrayBuffer(12),h=new DataView(header);h.setUint32(0,0x46546c67,true);h.setUint32(4,2,true);h.setUint32(8,12+8+jlen+8+offset,true);
 const chunkHeader=(len,type)=>{const b=new ArrayBuffer(8),d=new DataView(b);d.setUint32(0,len,true);d.setUint32(4,type,true);return b;};
 return new Blob([header,chunkHeader(jlen,0x4e4f534a),json,chunkHeader(offset,0x004e4942),...chunks],{type:'model/gltf-binary'});
}
