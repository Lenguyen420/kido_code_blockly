/* OCCT 0.0.23 runs outside the UI thread. */
importScripts('../../vendor/occt/occt-import-js.js');
let engine;
self.onmessage=async ({data})=>{
 try {
  engine ||= occtimportjs({locateFile:name=>new URL('../../vendor/occt/'+name,self.location.href).href});
  const occt=await engine;
  const result=occt.ReadStepFile(new Uint8Array(data.buffer),{linearUnit:'centimeter'});
  if(!result.success||!result.meshes?.length)throw new Error('Không đọc được hình học STEP.');
  const meshes=[];const transfers=[];let triangles=0;
  for(const mesh of result.meshes){
   const position=new Float32Array(mesh.attributes.position.array);
   const index=new Uint32Array(mesh.index.array);
   const normal=mesh.attributes.normal?new Float32Array(mesh.attributes.normal.array):null;
   triangles+=index.length/3;
   if(triangles>200000)throw new Error('Mô hình vượt giới hạn 200.000 tam giác của bản thử nghiệm.');
   if(!position.length||position.length%3||index.length%3||!position.every(Number.isFinite)||index.some(i=>i>=position.length/3))throw new Error('Dữ liệu hình học không hợp lệ.');
   meshes.push({position,index,normal,color:mesh.color||null});
   transfers.push(position.buffer,index.buffer);if(normal)transfers.push(normal.buffer);
  }
  self.postMessage({ok:true,meshes,triangles},transfers);
 }catch(e){self.postMessage({ok:false,error:e.message||String(e)});}
};