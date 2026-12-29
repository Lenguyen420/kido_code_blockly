import {compileSketch,createRuntime} from '../simulation/arduino.js';
import {outputValue} from '../simulation/signals.js';
const kinds=['digital','pwm','servo','serial','syntax'];
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const pin=n=>integer(n,0,19);
export const codePinName=n=>n>=14?'A'+(n-14):'D'+n;
export function validateCodeRule(r){
 if(r?.kind!=='code'||!Array.isArray(r.cases)||!r.cases.length||r.cases.length>8)throw Error('Cần 1–8 ca kiểm tra chương trình.');
 return {kind:'code',cases:r.cases.map((c,i)=>{
  const fail=()=>{throw Error('Ca '+(i+1)+': dữ liệu kiểm tra không hợp lệ.');};
  if(!c||!kinds.includes(c.kind)||!integer(c.ms,0,3000)||!Array.isArray(c.inputs)||c.inputs.length>20)fail();
  const seen=new Set(),inputs=c.inputs.map(a=>{if(!Array.isArray(a)||a.length!==2||!pin(a[0])||!integer(a[1],0,1023)||seen.has(a[0]))fail();seen.add(a[0]);return a.slice();});
  if(c.kind==='syntax')return {kind:c.kind,ms:0,inputs:[]};
  if(c.kind==='serial'){if(typeof c.expected!=='string'||!c.expected.length||c.expected.length>200)fail();return {kind:c.kind,ms:c.ms,inputs,expected:c.expected};}
  if(!pin(c.pin)||!integer(c.expected,0,c.kind==='digital'?1:c.kind==='servo'?180:255))fail();
  return {kind:c.kind,ms:c.ms,inputs,pin:c.pin,expected:c.expected};
 })};
}
export function describeCode(r){return r.cases.map((c,i)=>`${i+1}. ${c.kind==='syntax'?'Cú pháp hợp lệ':`${c.ms} ms · ${c.inputs.map(([n,v])=>codePinName(n)+'='+v).join(', ')||'Không đặt đầu vào'} · ${c.kind==='serial'?'Serial: '+c.expected:codePinName(c.pin)+' '+c.kind+' = '+c.expected}`}`).join('\n');}
export function runCodeRule(rule,source){
 try{rule=validateCodeRule(rule);const program=compileSketch(source);const deadline=performance.now()+150;
 for(let i=0;i<rule.cases.length;i++){
  const c=rule.cases[i];if(c.kind==='syntax')continue;
  const modes=new Map(),values=new Map(),inputs=new Map(c.inputs),servos=new Map();let serialMatch=false;
  const unsupported=()=>{throw Error('Ca kiểm tra code không mô phỏng cảm biến khoảng cách, khớp hoặc sân thử.');};
  const runtime=createRuntime(program,{
   mode(n,m){modes.set(n,m);if(m===1)values.set(n,0);else values.delete(n);},
   write(n,v,k){if(modes.get(n)!==1)throw Error(codePinName(n)+' chưa cấu hình OUTPUT.');values.set(n,outputValue(n,v,k));},
   read(n,analog){if(modes.get(n)===1){const v=values.get(n)||0;return analog?Math.round(v*1023/255):Number(v>0);}const v=inputs.get(n)??(modes.get(n)===2?1023:0);return analog?v:Number(v>511);},
   servo(s,a){if(a==='detach')servos.delete(s);else servos.set(s,{pin:s.pin,angle:s.angle});},
   print(s){if(s===c.expected)serialMatch=true;},jointWrite:unsupported,jointRead:unsupported,pulse:unsupported,robotX:unsupported,robotZ:unsupported,robotHeading:unsupported,robotStuck:unsupported,robotClearance:unsupported
  });
  let now=0,delta=0,steps=0;
  for(;;){if(++steps>6000||performance.now()>deadline)throw Error('Vượt giới hạn kiểm tra tự động. Giảm thời gian hoặc độ phức tạp của ca.');const next=runtime.next(delta);delta=next.delay;if(!Number.isFinite(delta)||delta<0)throw Error('Thời gian thực thi không hợp lệ.');if(now+delta>c.ms)break;now+=delta;}
  const v=c.kind==='serial'?serialMatch:c.kind==='servo'?[...servos.values()].filter(s=>s.pin===c.pin):modes.get(c.pin)===1?values.get(c.pin):undefined;
  const ok=c.kind==='serial'?v:c.kind==='servo'?v.length===1&&v[0].angle===c.expected:v!==undefined&&(c.kind==='digital'?Number(v>0):v)===c.expected;
  if(!ok)return {ok:false,message:'Ca '+(i+1)+'/'+rule.cases.length+': kết quả chương trình chưa đúng.'};
 }
 return {ok:true,message:'Đạt '+rule.cases.length+'/'+rule.cases.length+' ca kiểm tra chương trình.'};
 }catch(e){return {ok:false,message:'Kiểm tra code: '+e.message};}
}
// Cache only deterministic code/criteria results; not physical simulation state.
const cache=new Map();
export function checkCodeRule(rule,parts,ctx){if(parts.filter(p=>p.type==='uno').length!==1)return {ok:false,message:'Cần đúng một Arduino Uno để kiểm tra chương trình.'};if(typeof ctx?.code!=='string')return {ok:false,message:'Chưa có chương trình để kiểm tra.'};const key=JSON.stringify([rule,ctx.code]);if(cache.has(key))return cache.get(key);const result=runCodeRule(rule,ctx.code);if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(key,result);return result;}
