const kinds=['transform','anchor','joint','drive'];
const xyz=['x','y','z'],angles=['rx','r','rz'];
const number=(v,lo=-100000,hi=100000)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const close=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t+1e-9;
const angleClose=(a,b)=>Number.isFinite(a)&&Math.abs(((a-b)%360+540)%360-180)<=1+1e-9;
const fail=()=>{throw Error('Tiêu chí cơ khí không hợp lệ hoặc vượt giới hạn.');};
const list=(v,min,max)=>Array.isArray(v)&&v.length>=min&&v.length<=max;
const coord=o=>{if(!o||!xyz.every(k=>number(o[k])))fail();return {x:o.x,y:o.y,z:o.z};};
export const mechanicalKinds=kinds;
export const mechanicalLabels={transform:'Vị trí và góc xoay',anchor:'Điểm gắn (Anchor)',joint:'Khớp quay / trượt',drive:'Truyền động Motor / Servo'};
export function validateMechanical(r,types){
 if(!r||!kinds.includes(r.kind)||!list(r.roles,1,24)||!r.roles.every(t=>types.includes(t)))fail();
 const out={kind:r.kind,roles:r.roles.slice()};const role=i=>Number.isInteger(i)&&i>=0&&i<out.roles.length;
 if(r.kind==='transform'){
  if(!list(r.poses,out.roles.length,out.roles.length))fail();
  out.poses=r.poses.map(p=>{if(!p||!angles.every(k=>number(p[k],-360000,360000)))fail();return {...coord(p),rx:p.rx,r:p.r,rz:p.rz};});return out;
 }
 if(!list(r.anchors,1,64))fail();
 out.anchors=r.anchors.map(a=>{if(!a||!role(a.role))fail();return {role:a.role,...coord(a)};});
 if(new Set(out.anchors.map(a=>a.role)).size!==out.roles.length)fail();
 if(r.kind==='anchor')return out;
 if(!list(r.joints,1,48))fail();
 const ai=i=>Number.isInteger(i)&&i>=0&&i<out.anchors.length;
 const used=new Set(),edges=new Set();
 out.joints=r.joints.map(j=>{if(!j||!ai(j.source)||!ai(j.target)||out.anchors[j.source].role===out.anchors[j.target].role||!['revolute','prismatic'].includes(j.kind)||!xyz.includes(j.axis))fail();const lim=j.kind==='revolute'?3600:1000;if(!number(j.min,-lim,0)||!number(j.max,0,lim)||j.min>=j.max)fail();const a=out.anchors[j.source].role,b=out.anchors[j.target].role,key=[a,b].sort((x,y)=>x-y).join(':');if(edges.has(key))fail();edges.add(key);used.add(j.source);used.add(j.target);return {source:j.source,target:j.target,kind:j.kind,axis:j.axis,min:j.min,max:j.max};});
 if(used.size!==out.anchors.length)fail();
 if(r.kind==='joint')return out;
 if(!list(r.drives,out.joints.length,out.joints.length))fail();const seen=new Set();
 out.drives=r.drives.map(d=>{if(!d||!Number.isInteger(d.joint)||d.joint<0||d.joint>=out.joints.length||seen.has(d.joint))fail();seen.add(d.joint);const j=out.joints[d.joint],t=out.roles[out.anchors[j.target].role];if(j.kind!=='revolute'||!['motor','servo'].includes(d.kind)||d.kind!==t||![1,-1].includes(d.direction)||!number(d.rate,1,720)||!number(d.offset,-3600,3600))fail();return {joint:d.joint,kind:d.kind,direction:d.direction,rate:d.rate,offset:d.offset};});return out;
}
export function captureMechanical(kind,parts,ctx={},types){
 const byId=new Map(parts.map(p=>[p.id,p]));
 if(kind==='transform')return validateMechanical({kind,roles:parts.map(p=>p.type),poses:parts.map(p=>({...coord(p),rx:p.rx??0,r:p.r??0,rz:p.rz??0}))},types);
 const anchors=ctx.anchors||[],jointList=ctx.motionJoints||[],driveList=ctx.drives||[];
 let js=kind==='joint'?jointList:kind==='drive'?jointList.filter(j=>driveList.some(d=>d.joint===j.id)):[];
 if(kind==='drive'&&driveList.length!==js.length)fail();
 const as=kind==='anchor'?anchors:anchors.filter(a=>js.some(j=>j.source===a.id||j.target===a.id));
 const ids=[...new Set(as.map(a=>a.partId))],aids=as.map(a=>a.id);
 const r={kind,roles:ids.map(id=>byId.get(id)?.type),anchors:as.map(a=>({role:ids.indexOf(a.partId),...coord(a)}))};
 if(kind!=='anchor')r.joints=js.map(j=>{if(as.find(a=>a.id===j.source)?.partId!==j.a||as.find(a=>a.id===j.target)?.partId!==j.b)fail();return {source:aids.indexOf(j.source),target:aids.indexOf(j.target),kind:j.kind,axis:j.axis,min:j.min,max:j.max};});
 if(kind==='drive')r.drives=driveList.map(d=>{const j=js.find(j=>j.id===d.joint);if(!j||d.device!==j.b)fail();return {joint:js.indexOf(j),kind:d.kind,direction:d.direction,rate:d.rate,offset:d.offset};});
 return validateMechanical(r,types);
}
export function checkMechanical(r,parts,ctx={}){
 const isPose=r.kind==='transform',as=ctx.anchors||[],js=ctx.motionJoints||[],ds=ctx.drives||[];
 const poseMatch=(p,i)=>xyz.every(k=>close(p[k],r.poses[i][k],.1))&&angles.every(k=>angleClose(p[k]??0,r.poses[i][k]));
 const pc=r.roles.map((t,i)=>parts.filter(p=>p.type===t&&(!isPose||poseMatch(p,i))));
 const ac=(r.anchors||[]).map(a=>as.filter(p=>xyz.every(k=>close(p[k],a[k],.1))));
 const pm=[],am=[],up=new Set(),ua=new Set();let budget=20000,exhausted=false;
 const spend=()=>{if(--budget>=0)return true;exhausted=true;return false;};
 const matchJoint=(j,k)=>js.some(q=>q.source===am[j.source]&&q.target===am[j.target]&&q.a===pm[r.anchors[j.source].role]&&q.b===pm[r.anchors[j.target].role]&&q.kind===j.kind&&q.axis===j.axis&&close(q.min,j.min,j.kind==='revolute'?1:.1)&&close(q.max,j.max,j.kind==='revolute'?1:.1)&&(r.kind!=='drive'||ds.some(d=>{const want=r.drives.find(d=>d.joint===k);return d.joint===q.id&&d.device===q.b&&d.kind===want.kind&&d.direction===want.direction&&close(d.rate,want.rate,1)&&close(d.offset,want.offset,1);}))); 
 const consistent=()=>!r.joints||r.joints.every((j,k)=>am[j.source]===undefined||am[j.target]===undefined||matchJoint(j,k));
 const ao=ac.map((_,i)=>i).sort((a,b)=>ac[a].length-ac[b].length),po=pc.map((_,i)=>i).sort((a,b)=>pc[a].length-pc[b].length);
 function anchorSearch(n){if(n===ao.length)return true;const i=ao[n];for(const a of ac[i]){if(!spend())return false;if(ua.has(a.id)||a.partId!==pm[r.anchors[i].role])continue;am[i]=a.id;ua.add(a.id);if(consistent()&&anchorSearch(n+1))return true;ua.delete(a.id);am[i]=undefined;if(exhausted)return false;}return false;}
 function partSearch(n){if(n===po.length)return isPose||anchorSearch(0);const i=po[n];for(const p of pc[i]){if(!spend())return false;if(up.has(p.id))continue;if(!isPose&&r.anchors.some((a,k)=>a.role===i&&!ac[k].some(q=>q.partId===p.id)))continue;pm[i]=p.id;up.add(p.id);if(partSearch(n+1))return true;up.delete(p.id);pm[i]=undefined;if(exhausted)return false;}return false;}
 const ok=partSearch(0);return {ok,message:ok?mechanicalLabels[r.kind]+' đạt mẫu.':exhausted?'Mẫu quá phức tạp để kiểm tra tự động.':mechanicalLabels[r.kind]+' chưa khớp mẫu hoặc còn thiếu linh kiện.'};
}
export function describeMechanical(r,defs){const name=i=>(defs[r.roles[i]]?.name||r.roles[i])+' #'+(i+1);const vec=a=>xyz.map(k=>a[k]).join(', ');if(r.kind==='transform')return r.poses.map((p,i)=>name(i)+' · XYZ ('+vec(p)+') cm · góc ('+[p.rx,p.r,p.rz].join(', ')+')°').join('\n')+'\nSai số ±0,1 cm / ±1° mỗi trục.';const a=i=>name(r.anchors[i].role)+' @ ('+vec(r.anchors[i])+') cm';if(r.kind==='anchor')return r.anchors.map((_,i)=>a(i)).join('\n');return r.joints.map((j,i)=>a(j.source)+' → '+a(j.target)+' · '+(j.kind==='revolute'?'Quay':'Trượt')+' '+j.axis.toUpperCase()+' ['+j.min+', '+j.max+'] '+(j.kind==='revolute'?'°':'cm')+(r.kind==='drive'?' · '+r.drives.filter(d=>d.joint===i).map(d=>d.kind+' / chiều '+d.direction+' / rate '+d.rate+' / offset '+d.offset).join(''):'')).join('\n');}
