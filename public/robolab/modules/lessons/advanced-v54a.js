const shapes=['geo-box','geo-cylinder','geo-sphere','geo-cone'];
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
export function validateAdvanced(raw,types){
 if(raw.kind==='geometry'){
  if(!Array.isArray(raw.items)||!raw.items.length||raw.items.length>100||!finite(raw.tolerance,.001,1))throw Error('Tiêu chí kích thước không hợp lệ.');
  return {kind:'geometry',tolerance:raw.tolerance,items:raw.items.map(p=>{if(!p||!shapes.includes(p.type)||!['x','y','z'].every(k=>finite(p[k],.1,100)))throw Error('Khối mẫu không hợp lệ.');return {type:p.type,x:p.x,y:p.y,z:p.z};})};
 }
 if(raw.kind==='assembly'){
  if(!Array.isArray(raw.roles)||raw.roles.length<2||raw.roles.length>24||!raw.roles.every(t=>types.includes(t))||!Array.isArray(raw.edges)||!raw.edges.length||raw.edges.length>64)throw Error('Mẫu lắp ráp cần 2–24 linh kiện và 1–64 liên kết.');
  const used=new Set(),seen=new Set();const edges=raw.edges.map(e=>{if(!Array.isArray(e)||e.length!==2||!e.every(i=>Number.isInteger(i)&&i>=0&&i<raw.roles.length)||e[0]===e[1])throw Error('Liên kết mẫu không hợp lệ.');const sorted=e.slice().sort((a,b)=>a-b),k=sorted.join(':');if(seen.has(k))throw Error('Liên kết mẫu trùng.');seen.add(k);sorted.forEach(i=>used.add(i));return sorted;});if(used.size!==raw.roles.length)throw Error('Có linh kiện mẫu không liên kết.');return {kind:'assembly',roles:raw.roles.slice(),edges};
 }throw Error('Nhóm tiêu chí chưa hỗ trợ.');
}
export function captureAdvanced(kind,parts,ctx,types){
 if(kind==='geometry'){const items=parts.filter(p=>shapes.includes(p.type));if(items.some(p=>p.booleanMesh))throw Error('Chưa hỗ trợ kiểm tra khối gia công Boolean.');return validateAdvanced({kind,tolerance:.1,items:items.map(p=>({type:p.type,x:p.geometry?.x,y:p.geometry?.y,z:p.geometry?.z}))},types);}
 const edges=ctx?.joints||[],byId=new Map(parts.map(p=>[p.id,p])),ids=[...new Set(edges.flatMap(j=>[j.a,j.b]))];return validateAdvanced({kind,roles:ids.map(id=>byId.get(id)?.type),edges:edges.map(j=>[ids.indexOf(j.a),ids.indexOf(j.b)])},types);
}
export function checkAdvanced(rule,parts,ctx={}){
 const geometry=rule.kind==='geometry';const roles=geometry?rule.items.map(p=>p.type):rule.roles;
 const candidates=roles.map((t,i)=>parts.filter(p=>p.type===t&&(!geometry||(!p.booleanMesh&&['x','y','z'].every(k=>Number.isFinite(p.geometry?.[k])&&Math.abs(p.geometry[k]-rule.items[i][k])<=rule.tolerance+1e-9)))));
 const links=new Map();for(const j of ctx.joints||[]){if(!links.has(j.a))links.set(j.a,new Set());if(!links.has(j.b))links.set(j.b,new Set());links.get(j.a).add(j.b);links.get(j.b).add(j.a);}
 const order=roles.map((_,i)=>i).sort((a,b)=>candidates[a].length-candidates[b].length),mapped=[],used=new Set();let budget=20000,exhausted=false;
 function search(depth){if(depth===order.length)return true;const i=order[depth];for(const p of candidates[i]){if(--budget<0){exhausted=true;return false;}if(used.has(p.id))continue;mapped[i]=p.id;used.add(p.id);const valid=geometry||rule.edges.every(([a,b])=>mapped[a]===undefined||mapped[b]===undefined||links.get(mapped[a])?.has(mapped[b]));if(valid&&search(depth+1))return true;used.delete(p.id);mapped[i]=undefined;if(exhausted)return false;}return false;}
 const ok=search(0);return {ok,message:ok?(geometry?'Kích thước các khối đạt yêu cầu.':'Các liên kết cố định mẫu đều khớp.'):exhausted?'Mẫu quá phức tạp để kiểm tra tự động.':geometry?'Thiếu khối hoặc sai kích thước (sai số ±'+rule.tolerance+' cm).':'Thiếu linh kiện hoặc liên kết cố định chưa đúng mẫu.'};
}
export function describeAdvanced(r,names){return r.kind==='geometry'?r.items.map(p=>(names[p.type]?.name||p.type)+' · '+p.x+' × '+p.y+' × '+p.z+' cm').join('\n')+'\nSai số ±'+r.tolerance+' cm':r.edges.map(([a,b])=>(names[r.roles[a]]?.name||r.roles[a])+' #'+(a+1)+' ↔ '+(names[r.roles[b]]?.name||r.roles[b])+' #'+(b+1)).join('\n');}
