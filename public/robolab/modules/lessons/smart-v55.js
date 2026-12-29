export const labels={parts:'Linh kiện',nets:'Mạng điện',wire:'Kết nối từng dây (tương đương mạng)',assembly:'Liên kết cố định',geometry:'Hình dạng và kích thước',transform:'Vị trí và góc xoay',anchor:'Điểm gắn',joint:'Khớp động',drive:'Truyền động'};
const xyz=['x','y','z'], angles=['rx','r','rz'];
const fail=m=>{throw Error(m||'Tiêu chí chọn lọc không hợp lệ.');};
const num=(v,min=-100000,max=100000)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const id=v=>typeof v==='string'&&/^[\w-]{1,80}$/.test(v);
const vec=(p,keys=xyz,min=-100000,max=100000)=>{if(!p||!keys.every(k=>num(p[k],min,max)))fail();return Object.fromEntries(keys.map(k=>[k,p[k]]));};
const near=(a,b,t=.1)=>Number.isFinite(a)&&Math.abs(a-b)<=t+1e-9;
const ang=(a,b)=>Number.isFinite(a)&&Math.abs(((a-b)%360+540)%360-180)<=1+1e-9;
const shape=t=>['geo-box','geo-cylinder','geo-sphere','geo-cone'].includes(t);
const endpoint=e=>{if(typeof e!=='string'||!/^p\d{1,9}:[\w+.-]{1,24}$/.test(e))fail();return e.split(':');};
export function validateSmart(r,types){
 if(!r||r.kind!=='smart'||typeof r.transient!=='boolean'||!Array.isArray(r.roles)||r.roles.length<1||r.roles.length>24||!Array.isArray(r.items)||r.items.length<1||r.items.length>128)fail('Chọn 1–128 tiêu chí, tối đa 24 linh kiện mỗi bước.');
 const roles=new Map();for(const p of r.roles){if(!p||!id(p.id)||!types.includes(p.type)||roles.has(p.id))fail();roles.set(p.id,p.type);}
 const role=v=>{if(!roles.has(v))fail();return v;};
 const anchor=a=>{if(!a||!id(a.id))fail();return {id:a.id,part:role(a.part),...vec(a)};};
 const joint=j=>{if(!j||!id(j.id)||!['revolute','prismatic'].includes(j.kind)||!xyz.includes(j.axis))fail();const lim=j.kind==='revolute'?3600:1000;if(!num(j.min,-lim,0)||!num(j.max,0,lim)||j.min>=j.max)fail();const source=anchor(j.source),target=anchor(j.target);if(source.part===target.part||source.id===target.id)fail();return {id:j.id,source,target,kind:j.kind,axis:j.axis,min:j.min,max:j.max};};
 const seen=new Set();const items=r.items.map(i=>{if(!i||!Object.hasOwn(labels,i.kind)||!id(i.key)||seen.has(i.key))fail();seen.add(i.key);const base={kind:i.kind,key:i.key};switch(i.kind){
 case 'parts':return {...base,part:role(i.part)};
 case 'geometry':if(!shape(roles.get(role(i.part))))fail();return {...base,part:i.part,...vec(i,xyz,.1,100)};
 case 'transform':return {...base,part:role(i.part),...vec(i),...vec(i,angles,-360000,360000)};
 case 'assembly':if(role(i.a)===role(i.b))fail();return {...base,a:i.a,b:i.b};
 case 'anchor':return {...base,anchor:anchor(i.anchor)};
 case 'joint':return {...base,joint:joint(i.joint)};
 case 'drive':{const j=joint(i.joint);if(j.kind!=='revolute'||!['motor','servo'].includes(i.device)||roles.get(j.target.part)!==i.device||![1,-1].includes(i.direction)||!num(i.rate,1,720)||!num(i.offset,-3600,3600))fail();return {...base,joint:j,device:i.device,direction:i.direction,rate:i.rate,offset:i.offset};}
 case 'nets':case 'wire':{if(!Array.isArray(i.pins)||i.pins.length<2||i.pins.length>128||new Set(i.pins).size!==i.pins.length||!id(i.net))fail();for(const e of i.pins)role(endpoint(e)[0]);return {...base,pins:i.pins.slice(),net:i.net};}
 }});return {kind:'smart',transient:r.transient,roles:[...roles].map(([id,type])=>({id,type})),items};
}
// Derive static net connectivity from saved project, without loading it into the scene.
export function sourceNets(model){const parent=new Map();const add=x=>{if(!parent.has(x))parent.set(x,x);};function root(x){if(!parent.has(x))return null;let r=x;while(parent.get(r)!==r)r=parent.get(r);while(parent.get(x)!==x){const n=parent.get(x);parent.set(x,r);x=n;}return r;}function join(a,b){add(a);add(b);parent.set(root(a),root(b));}
 for(const p of model.parts){if(p.type==='uno')join(p.id+':GND',p.id+':GND2');if(p.type==='bread'){for(let n=1;n<=14;n++)for(const s of ['abcde','fghij'])for(const c of s.slice(1))join(p.id+':'+s[0]+n,p.id+':'+c+n);for(const r of ['P+','P-','N+','N-'])for(let n=2;n<=14;n++)join(p.id+':'+r+'1',p.id+':'+r+n);}}
 for(const w of model.wires||[])join(w.a,w.b);return {root,pins:[...parent.keys()]};}
const encodeKey=s=>s.replace(/[^a-zA-Z0-9]/g,c=>'_'+c.charCodeAt(0).toString(16)+'_');
export function inventorySmart(model,types,defs={}){const by=new Map(model.parts.map(p=>[p.id,p])),out=[];const name=x=>(defs[by.get(x)?.type]?.name||by.get(x)?.type||x)+' ['+x+']';const add=(item,label)=>out.push({item,label});const supported=x=>types.includes(by.get(x)?.type);const aMap=new Map((model.anchors||[]).map(a=>[a.id,a]));const aData=a=>({id:a.id,part:a.partId,...vec(a)});const jData=j=>({id:j.id,source:aData(aMap.get(j.source)),target:aData(aMap.get(j.target)),kind:j.kind,axis:j.axis,min:j.min,max:j.max});
 for(const p of model.parts.filter(p=>supported(p.id))){add({kind:'parts',key:'p-'+p.id,part:p.id},name(p.id));if(shape(p.type)&&!p.booleanMesh&&p.geometry)add({kind:'geometry',key:'g-'+p.id,part:p.id,...vec(p.geometry)},name(p.id)+' · '+xyz.map(k=>p.geometry[k]).join(' × ')+' cm');add({kind:'transform',key:'t-'+p.id,part:p.id,...vec(p),rx:p.rx??0,r:p.r??0,rz:p.rz??0},name(p.id)+' · XYZ '+xyz.map(k=>p[k]).join(', ')+' · góc '+[p.rx??0,p.r??0,p.rz??0].join(', '));}
 for(const [i,j] of (model.joints||[]).entries())if(supported(j.a)&&supported(j.b))add({kind:'assembly',key:'f-'+[j.a,j.b].sort().join('-'),a:j.a,b:j.b},name(j.a)+' ↔ '+name(j.b));
 for(const a of aMap.values())if(supported(a.partId))add({kind:'anchor',key:'a-'+a.id,anchor:aData(a)},name(a.partId)+' · '+a.name+' ('+xyz.map(k=>a[k]).join(', ')+')');
 const js=new Map();for(const j of model.motionJoints||[])if(supported(j.a)&&supported(j.b)&&aMap.has(j.source)&&aMap.has(j.target)){const data=jData(j);js.set(j.id,data);add({kind:'joint',key:'j-'+j.id,joint:data},name(j.a)+' → '+name(j.b)+' · '+j.kind+' '+j.axis.toUpperCase()+' ['+j.min+', '+j.max+']');}
 for(const d of model.drives||[])if(js.has(d.joint))add({kind:'drive',key:'d-'+d.joint,joint:js.get(d.joint),device:d.kind,direction:d.direction,rate:d.rate,offset:d.offset},name(js.get(d.joint).target.part)+' · chiều '+d.direction+' · rate '+d.rate+' · offset '+d.offset);
 const {root,pins}=sourceNets(model),groups=new Map();const normalize=e=>e.endsWith(':GND2')&&by.get(e.split(':')[0])?.type==='uno'?e.replace(/GND2$/,'GND'):e;
 for(const p of pins){const [part]=endpoint(p);if(!supported(part)||by.get(part).type==='bread')continue;const r=root(p);if(!groups.has(r))groups.set(r,new Set());groups.get(r).add(normalize(p));}
 const netKeys=new Map();for(const [r,g] of groups){const pins=[...g].sort();if(new Set(pins.map(p=>endpoint(p)[0])).size<2)continue;const net='n-'+encodeKey(pins[0]);netKeys.set(r,net);add({kind:'nets',key:net,net,pins},pins.map(p=>name(endpoint(p)[0])+':'+endpoint(p)[1]).join(' ↔ '));}
 for(const w of model.wires||[]){if(![w.a,w.b].every(p=>supported(endpoint(p)[0])))continue;const pins=[...new Set([normalize(w.a),normalize(w.b)])];if(pins.length!==2)continue;const net=netKeys.get(root(w.a))||('n-'+encodeKey(root(w.a)));add({kind:'wire',key:'w-'+w.id,net,pins},pins.map(p=>name(endpoint(p)[0])+':'+endpoint(p)[1]).join(' ↔ '));}
 return out;
}
function refs(i){switch(i.kind){case 'parts':case 'geometry':case 'transform':return [i.part];case 'assembly':return [i.a,i.b];case 'anchor':return [i.anchor.part];case 'joint':case 'drive':return [i.joint.source.part,i.joint.target.part];default:return i.pins.map(p=>endpoint(p)[0]);}}
export function makeSmart(model,items,transient,types){const ids=new Set(items.flatMap(refs));return validateSmart({kind:'smart',transient,roles:model.parts.filter(p=>ids.has(p.id)).map(p=>({id:p.id,type:p.type})),items},types);}
export function describeSmart(r,defs={}){
 const name=id=>{const p=r.roles.find(p=>p.id===id);return (defs[p?.type]?.name||p?.type||id)+' ['+id+']';};const v=o=>xyz.map(k=>o[k]).join(', ');const a=o=>name(o.part)+' @ ('+v(o)+') cm';
 return (r.transient?'Tạm thời':'Duy trì đến cuối bài')+' · '+r.items.length+' tiêu chí\n'+r.items.map(i=>{let text;switch(i.kind){case 'geometry':text=name(i.part)+' · '+xyz.map(k=>i[k]).join(' × ')+' cm';break;case 'transform':text=name(i.part)+' · XYZ ('+v(i)+') cm · góc '+angles.map(k=>i[k]).join(', ')+'°';break;case 'anchor':text=a(i.anchor);break;case 'joint':case 'drive':{const j=i.joint;text=a(j.source)+' → '+a(j.target)+' · '+j.kind+' '+j.axis.toUpperCase()+' ['+j.min+', '+j.max+']'+(j.kind==='revolute'?'°':' cm');if(i.kind==='drive')text+=' · '+i.device+' / chiều '+i.direction+' / rate '+i.rate+' / offset '+i.offset;break;}case 'nets':case 'wire':text=i.pins.map(p=>{const [id,pin]=endpoint(p);return name(id)+':'+pin;}).join(' ↔ ');break;default:text=refs(i).map(name).join(' ↔ ');}return labels[i.kind]+': '+text;}).join('\n');
}
export function checkSmart(rules,parts,root,ctx={}){
 const roles=new Map(),items=[],seenItems=new Set();for(const r of rules){for(const p of r.roles){if(roles.has(p.id)&&roles.get(p.id)!==p.type)return {ok:false,message:'Xung đột vai trò mẫu.'};roles.set(p.id,p.type);}for(const i of r.items){const key=JSON.stringify(i);if(!seenItems.has(key)){seenItems.add(key);items.push(i);if(items.length>512)return {ok:false,message:'Mẫu tổng hợp vượt giới hạn 512 tiêu chí.'};}}}
 if(roles.size>48||items.length>512)return {ok:false,message:'Mẫu tổng hợp vượt giới hạn 48 linh kiện / 512 tiêu chí.'};
 const as=ctx.anchors||[],js=ctx.motionJoints||[],ds=ctx.drives||[],fixed=ctx.joints||[];
 const anchorRefs=new Map();for(const i of items){const aa=i.kind==='anchor'?[i.anchor]:i.joint?[i.joint.source,i.joint.target]:[];for(const a of aa){const old=anchorRefs.get(a.id);if(old&&(old.part!==a.part||!xyz.every(k=>near(old[k],a[k],.000001))))return {ok:false,message:'Xung đột điểm gắn mẫu.'};anchorRefs.set(a.id,a);}}
 const pm=new Map(),am=new Map(),flip=new Map(),up=new Set(),ua=new Set();let budget=40000,exhausted=false;const spend=()=>{if(--budget>=0)return true;exhausted=true;return false;};
 const pose=(p,i)=>xyz.every(k=>near(p[k],i[k]))&&angles.every(k=>ang(p[k]??0,i[k]));const geom=(p,i)=>!p.booleanMesh&&xyz.every(k=>near(p.geometry?.[k],i[k]));
 const pc=[...roles].map(([id,t])=>({id,candidates:parts.filter(p=>p.type===t&&items.every(i=>i.part!==id||(i.kind!=='geometry'||geom(p,i))&&(i.kind!=='transform'||pose(p,i))))})).sort((a,b)=>a.candidates.length-b.candidates.length);
 const ac=[...anchorRefs.values()].map(a=>({a,candidates:as.filter(q=>xyz.every(k=>near(q[k],a[k])))})).sort((a,b)=>a.candidates.length-b.candidates.length);
 const matchJoint=(j,i)=>js.some(q=>q.source===am.get(j.source.id)&&q.target===am.get(j.target.id)&&q.a===pm.get(j.source.part)&&q.b===pm.get(j.target.part)&&q.kind===j.kind&&q.axis===j.axis&&near(q.min,j.min,j.kind==='revolute'?1:.1)&&near(q.max,j.max,j.kind==='revolute'?1:.1)&&(i.kind!=='drive'||ds.some(d=>d.joint===q.id&&d.device===q.b&&d.kind===i.device&&d.direction===i.direction&&near(d.rate,i.rate,1)&&near(d.offset,i.offset,1))));
 function consistent(){const netRoots=new Map(),rootNets=new Map();for(const i of items){if(i.kind==='assembly'&&pm.has(i.a)&&pm.has(i.b)&&!fixed.some(j=>j.a===pm.get(i.a)&&j.b===pm.get(i.b)||j.b===pm.get(i.a)&&j.a===pm.get(i.b)))return false;
 if(i.joint&&am.has(i.joint.source.id)&&am.has(i.joint.target.id)&&!matchJoint(i.joint,i))return false;
 if(i.pins){let n=null;for(const e of i.pins){const [id,p]=endpoint(e);if(!pm.has(id))continue;const pin=flip.get(id)&&(p==='1'||p==='2')?(p==='1'?'2':'1'):p;const rt=root(pm.get(id)+':'+pin);if(rt==null||n!==null&&n!==rt)return false;n=rt;}if(n!==null){if(netRoots.has(i.net)&&netRoots.get(i.net)!==n||rootNets.has(n)&&rootNets.get(n)!==i.net)return false;netRoots.set(i.net,n);rootNets.set(n,i.net);}}
 }return true;}
 function anchorSearch(n){if(n===ac.length)return true;const {a,candidates}=ac[n];for(const q of candidates){if(!spend())return false;if(ua.has(q.id)||q.partId!==pm.get(a.part))continue;am.set(a.id,q.id);ua.add(q.id);if(consistent()&&anchorSearch(n+1))return true;ua.delete(q.id);am.delete(a.id);if(exhausted)return false;}return false;}
 function search(n){if(n===pc.length)return anchorSearch(0);const {id,candidates}=pc[n];for(const p of candidates){if(!spend())return false;if(up.has(p.id))continue;pm.set(id,p.id);up.add(p.id);for(const f of p.type==='resistor'?[false,true]:[false]){flip.set(id,f);if(consistent()&&search(n+1))return true;if(exhausted)break;}pm.delete(id);up.delete(p.id);flip.delete(id);if(exhausted)return false;}return false;}
 const ok=search(0);return {ok,message:ok?'Đạt các tiêu chí chọn lọc trên cùng linh kiện.':exhausted?'Mẫu quá phức tạp để kiểm tra tự động.':'Thiếu hoặc sai tiêu chí chọn lọc (linh kiện, mạng điện, cơ khí hoặc kích thước).'};
}
export function checkSmartStep(lesson,i,parts,root,ctx,final=false,done=[]){const r=lesson.criteria[i];const rules=lesson.criteria.slice(0,i+1).filter((v,j)=>v?.kind==='smart'&&(!v.transient||j===i));if(final&&r.transient&&i!==lesson.criteria.length-1){return {ok:done.includes(i),message:'Bước tạm thời chưa từng đạt.'};}return checkSmart(rules,parts,root,ctx);}
export function smartWarnings(criteria){
 const seen=new Map(),types=new Map(),anchors=new Map(),joints=new Map(),out=[];let count=0;
 function record(map,key,value,step,label){const json=JSON.stringify(value),old=map.get(key);if(old!==undefined&&old!==json)out.push('Bước '+(step+1)+': '+label+' '+key+' mâu thuẫn với bước trước.');map.set(key,json);}
 for(const [step,r] of criteria.entries()){if(r?.kind!=='smart'||r.transient)continue;for(const p of r.roles){if(types.has(p.id)&&types.get(p.id)!==p.type)out.push('Bước '+(step+1)+': trùng ID mẫu khác loại '+p.id);types.set(p.id,p.type);}for(const i of r.items){if(!seen.has(i.key))count++;record(seen,i.key,i,step,'tiêu chí');if(i.kind==='anchor')record(anchors,i.anchor.id,i.anchor,step,'điểm gắn');if(i.joint){record(joints,i.joint.id,i.joint,step,'khớp');for(const a of [i.joint.source,i.joint.target])record(anchors,a.id,a,step,'điểm gắn');}}}
 if(types.size>48||count>512)out.push('Tiêu chí duy trì vượt giới hạn 48 linh kiện / 512 tiêu chí.');return [...new Set(out)];
}
