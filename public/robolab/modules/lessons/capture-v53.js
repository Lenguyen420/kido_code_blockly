import {validateSim,simResult} from './simulation-v57.js';
import {validateCodeRule,checkCodeRule} from './code-v56.js';
import {validateSmart,checkSmart,checkSmartStep,smartWarnings} from './smart-v55.js';
import {mechanicalKinds,validateMechanical,captureMechanical,checkMechanical} from './mechanical-v54b.js';
import {validateAdvanced,captureAdvanced,checkAdvanced} from './advanced-v54a.js';
export function validateCapture(raw,types){
 if(raw===null)return null;
 if(raw?.kind==='simulation')return validateSim(raw);
 if(raw?.kind==='code')return validateCodeRule(raw);
 if(raw?.kind==='smart')return validateSmart(raw,types);
 if(raw&&mechanicalKinds.includes(raw.kind))return validateMechanical(raw,types);
 if(raw&&['assembly','geometry'].includes(raw.kind))return validateAdvanced(raw,types);
 if(!raw||typeof raw!=='object'||!['manual','parts','nets'].includes(raw.kind))throw Error('Tiêu chí không hợp lệ.');
 if(raw.kind==='manual')return {kind:'manual'};
 if(raw.kind==='parts'){
  if(!raw.parts||typeof raw.parts!=='object'||Array.isArray(raw.parts))throw Error('Danh sách linh kiện không hợp lệ.');
  const parts={};for(const [k,v] of Object.entries(raw.parts)){if(!types.includes(k)||!Number.isInteger(v)||v<1||v>100)throw Error('Số lượng hoặc loại linh kiện không hợp lệ.');parts[k]=v;}
  if(!Object.keys(parts).length)throw Error('Không thể ghi nhận bàn trống.');return {kind:'parts',parts};
 }
 if(!Array.isArray(raw.roles)||raw.roles.length<2||raw.roles.length>24||!raw.roles.every(t=>types.includes(t)&&t!=='bread')||!Array.isArray(raw.nets)||!raw.nets.length||raw.nets.length>64)throw Error('Mạng mẫu cần 2–24 linh kiện và 1–64 mạng nối.');
 const used=new Set(),rolesUsed=new Set();let total=0;
 const nets=raw.nets.map(group=>{if(!Array.isArray(group)||group.length<2)throw Error('Mạng mẫu thiếu chân.');return group.map(e=>{if(!Array.isArray(e)||e.length!==2||!Number.isInteger(e[0])||e[0]<0||e[0]>=raw.roles.length||typeof e[1]!=='string'||!/^[-+\w.]{1,24}$/.test(e[1]))throw Error('Chân mẫu không hợp lệ.');const k=e.join(':');if(used.has(k)||++total>256)throw Error('Mạng mẫu trùng hoặc quá lớn.');used.add(k);rolesUsed.add(e[0]);return [e[0],e[1]];});});
 if(rolesUsed.size!==raw.roles.length)throw Error('Linh kiện mẫu không tham gia mạng.');return {kind:'nets',roles:raw.roles.slice(),nets};
}
export function validateCaptureSteps(raw,n,types){if(raw===undefined)return undefined;if(!Array.isArray(raw)||raw.length!==n)throw Error('Tiêu chí phải tương ứng từng bước.');const rules=raw.map(r=>validateCapture(r,types));const warnings=smartWarnings(rules);if(warnings.length)throw Error(warnings.join(' · '));return rules;}
export function captureFrom(kind,parts,root,pins,types,ctx){
 if(mechanicalKinds.includes(kind))return captureMechanical(kind,parts,ctx,types);
 if(['assembly','geometry'].includes(kind))return captureAdvanced(kind,parts,ctx,types);
 if(kind==='parts'){const counts={};for(const p of parts){if(!types.includes(p.type))throw Error('Capture chưa hỗ trợ loại linh kiện '+p.type);counts[p.type]=(counts[p.type]||0)+1;}return validateCapture({kind,parts:counts},types);}
 if(kind!=='nets')throw Error('Chọn nhóm dữ liệu cần ghi nhận.');
 if(parts.some(p=>p.type==='button'&&p.closed))throw Error('Thả nút nhấn trước khi ghi nhận mạch.');
 const byId=new Map(parts.map(p=>[p.id,p])),groups=new Map();
 for(const endpoint of pins){const [id,pin]=endpoint.split(':');const p=byId.get(id),r=root(endpoint);if(!p||p.type==='bread'||r==null)continue;if(!groups.has(r))groups.set(r,[]);groups.get(r).push([id,pin]);}
 // GND and GND2 are internally connected even on an empty board; normalize them.
 const meaningful=[...groups.values()].map(g=>[...new Map(g.map(([id,pin])=>{const normalized=byId.get(id).type==='uno'&&pin==='GND2'?'GND':pin;return [id+':'+normalized,[id,normalized]];})).values()]).filter(g=>g.length>=2&&new Set(g.map(e=>e[0])).size>=2);
 const ids=[...new Set(meaningful.flat().map(e=>e[0]))],roles=ids.map(id=>byId.get(id).type);
 return validateCapture({kind,roles,nets:meaningful.map(g=>g.map(([id,pin])=>[ids.indexOf(id),pin]))},types);
}
export function checkCapture(rule,parts,root,ctx){
 if(rule?.kind==='simulation')return simResult(rule,ctx?.simulation?.evidence,ctx?.simulation?.key);
 if(rule?.kind==='code')return checkCodeRule(rule,parts,ctx);
 if(rule?.kind==='smart')return checkSmart([rule],parts,root,ctx);
 if(rule&&mechanicalKinds.includes(rule.kind))return checkMechanical(rule,parts,ctx);
 if(rule&&['assembly','geometry'].includes(rule.kind))return checkAdvanced(rule,parts,ctx);
 if(!rule)return {ok:false,message:'Bước chưa có tiêu chí. Người soạn cần cấu hình.'};
 if(rule.kind==='manual')return {ok:false,message:'Bước quan sát/lý thuyết: tự xác nhận.'};
 if(rule.kind==='parts'){const missing=Object.entries(rule.parts).filter(([t,n])=>parts.filter(p=>p.type===t).length<n);return {ok:!missing.length,message:missing.length?'Còn thiếu: '+missing.map(([t,n])=>t+' '+parts.filter(p=>p.type===t).length+'/'+n).join(' · '):'Đủ linh kiện mẫu.'};}
 // A single consistent injective mapping across all captured nets, independent of IDs.
 const candidates=rule.roles.map(t=>parts.filter(p=>p.type===t));if(candidates.some(x=>!x.length))return {ok:false,message:'Thiếu loại linh kiện trong mạch mẫu.'};
 const order=rule.roles.map((_,i)=>i).sort((a,b)=>candidates[a].length-candidates[b].length),mapping=[],used=new Set();let budget=20000,exhausted=false;
 function consistent(){const seen=new Set();for(const group of rule.nets){let net=null;for(const [i,pin] of group){const m=mapping[i];if(!m)continue;const name=m.flip&&(pin==='1'||pin==='2')?(pin==='1'?'2':'1'):pin;const r=root(m.id+':'+name);if(r==null||(net!==null&&r!==net))return false;net=r;}if(net!==null){if(seen.has(net))return false;seen.add(net);}}return true;}
 function search(depth){if(--budget<0){exhausted=true;return false;}if(depth===order.length)return true;const i=order[depth];for(const p of candidates[i]){if(used.has(p.id))continue;used.add(p.id);for(const flip of p.type==='resistor'?[false,true]:[false]){mapping[i]={id:p.id,flip};if(consistent()&&search(depth+1))return true;if(exhausted)break;}mapping[i]=null;used.delete(p.id);if(exhausted)break;}return false;}
 const ok=search(0);return {ok,message:ok?'Các mạng nối mẫu đều khớp.':exhausted?'Mạch quá phức tạp để kiểm tra tự động trong giới hạn hiện tại.':'Mạng đấu dây chưa khớp mẫu hoặc các mạng bị nối tắt.'};
}
export function captureResult(lesson,i,parts,root,ctx){
 const rule=lesson.criteria[i];
 if(i===lesson.criteria.length-1&&Object.entries(lesson.parts||{}).some(([t,n])=>parts.filter(p=>p.type===t).length<n))return {ok:false,message:'Bước cuối: còn thiếu linh kiện bắt buộc của bài học.'};
 return rule?.kind==='smart'?checkSmartStep(lesson,i,parts,root,ctx):rule?.kind==='manual'?null:checkCapture(rule,parts,root,ctx);
}
export function captureProgress(lesson,s,parts,root,learning,ctx){
 if(!learning||!lesson.custom||!Array.isArray(lesson.criteria))return s;
 const rules=lesson.criteria,n=rules.length,results=rules.map((r,i)=>r?.kind==='smart'&&r.transient&&i<n-1&&s.done.includes(i)?{ok:true}:captureResult(lesson,i,parts,root,ctx));
 let done=s.done.slice(),step=s.step;const invalid=done.find(i=>results[i]!==null&&!results[i]?.ok);if(invalid!==undefined){done=done.filter(i=>i<invalid);step=Math.min(step,invalid);for(let i=invalid;i<n;i++)if(rules[i]?.kind==="smart"&&rules[i].transient&&s.done.includes(i))results[i]=captureResult(lesson,i,parts,root,ctx);}
 let frontier=0;while(frontier<n&&done.includes(frontier))frontier++;if(step>Math.min(frontier,n-1))step=Math.min(frontier,n-1);
 // Do not force a student reviewing completed steps to advance.
 if(step===frontier)while(step<n&&!done.includes(step)&&results[step]?.ok){done.push(step);if(step===n-1)break;step++;}
 return step===s.step&&done.length===s.done.length&&done.every((v,i)=>v===s.done[i])?s:{...s,step,done};
}
