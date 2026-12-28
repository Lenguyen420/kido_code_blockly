// Transmission configuration, separate from transient simulation poses.
export function validateDrives(raw,parts,joints){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>499)throw Error('Danh sách truyền động không hợp lệ.');
 const seen=new Set(),out=[];
 for(const d of raw){
  const j=joints.find(j=>j.id===d?.joint),p=parts.find(p=>p.id===d?.device);
  if(!j||seen.has(j.id)||!['motor','servo'].includes(d.kind)||p?.type!==d.kind||p.id!==j.b||j.kind!=='revolute'||![1,-1].includes(d.direction)||!Number.isFinite(d.rate)||d.rate<1||d.rate>720||!Number.isFinite(d.offset)||Math.abs(d.offset)>3600)throw Error('Cấu hình truyền động không hợp lệ.');
  seen.add(j.id);out.push({joint:j.id,device:p.id,kind:d.kind,direction:d.direction,rate:d.rate,offset:d.offset});
 }
 return out;
}
export function driveTarget(d,j,device,dt){
 if(!device)return j.value;
 let value=j.value;
 if(d.kind==='motor')value+= (device.speed||0)*d.direction*d.rate*dt;
 else if(Number.isFinite(device.angle))value=d.offset+d.direction*device.angle;
 return Math.max(j.min,Math.min(j.max,value));
}
export function jointCommand(j,value){
 if(!j||!Number.isFinite(value)||value<j.min||value>j.max)throw Error('Giá trị vượt giới hạn khớp hoặc không tìm thấy khớp.');
 return value;
}
