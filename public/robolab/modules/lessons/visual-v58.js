// Advisory plan only. Never supplies evidence to validation or mutates the project.
const empty=()=>({mode:null,missing:[],parts:[],pins:[],links:[],anchors:[],ghosts:[],notes:[]});
const uniq=a=>[...new Set(a)];
const xyz=['x','y','z'];
const near=(a,b,t=.1)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=t+1e-9;
const angle=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(((a-b)%360+540)%360-180)<=1+1e-9;
const robotKinds=new Set(['distance','goal','collision','ir']);
export function guidancePlan(lesson,step,parts,root,ctx={}){
 const out=empty(),r=lesson?.criteria?.[step];if(!r||r.kind==='manual')return out;
 const name=t=>ctx.names?.[t]?.name||t;
 function counts(roles){const count=new Map();for(const t of roles)count.set(t,(count.get(t)||0)+1);for(const [type,n] of count){const actual=parts.filter(p=>p.type===type).length;if(actual<n)out.missing.push({type,count:n-actual});}}
 function finish(){out.parts=uniq(out.parts);out.pins=uniq(out.pins);out.notes=uniq(out.notes);if(out.missing.length){out.mode='build';out.notes.unshift('Cần thêm '+out.missing.map(m=>name(m.type)+' × '+m.count).join(' · '));}return out;}
 if(r.kind==='code'){out.mode='code';out.notes.push('Viết chương trình Arduino theo yêu cầu của bước.');return out;}
 if(r.kind==='simulation'){out.mode=r.cases?.some(c=>robotKinds.has(c.kind))?'test':null;out.notes.push('Chạy mô phỏng để kiểm tra hành vi.');return out;}
 if(r.kind==='parts'){counts(Object.entries(r.parts).flatMap(([t,n])=>Array(n).fill(t)));return finish();}
 let roles=[],items=[],priorItems=[];
 if(r.kind==='smart'){
  const roleMap=new Map();for(let i=0;i<=step;i++){const v=lesson.criteria[i];if(v?.kind==='smart'&&(!v.transient||i===step))for(const p of v.roles)roleMap.set(p.id,p.type);}
  roles=[...roleMap].map(([id,type])=>({id,type}));items=r.items;priorItems=lesson.criteria.slice(0,step).filter(v=>v?.kind==='smart'&&!v.transient).flatMap(v=>v.items);
 }else if(r.kind==='geometry'){
  roles=r.items.map((p,i)=>({id:String(i),type:p.type}));items=r.items.map((p,i)=>({kind:'geometry',part:String(i),x:p.x,y:p.y,z:p.z}));
 }else if(Array.isArray(r.roles)){
  roles=r.roles.map((type,i)=>({id:String(i),type}));const a=i=>({id:'a'+i,part:String(r.anchors[i].role),x:r.anchors[i].x,y:r.anchors[i].y,z:r.anchors[i].z});
  const j=q=>({source:a(q.source),target:a(q.target),kind:q.kind,axis:q.axis,min:q.min,max:q.max});
  if(r.kind==='nets')items=r.nets.map(g=>({kind:'nets',pins:g.map(([i,p])=>String(i)+':'+p)}));
  if(r.kind==='assembly')items=r.edges.map(([a,b])=>({kind:'assembly',a:String(a),b:String(b)}));
  if(r.kind==='transform')items=r.poses.map((p,i)=>({kind:'transform',part:String(i),...p}));
  if(r.kind==='anchor')items=r.anchors.map((_,i)=>({kind:'anchor',anchor:a(i)}));
  if(r.kind==='joint'||r.kind==='drive')items=r.joints.map((q,i)=>({... (r.kind==='drive'?r.drives.find(d=>d.joint===i):{}),kind:r.kind,joint:j(q)}));
 }
 if(!roles.length)return out;
 counts(roles.map(p=>p.type));
 const mapped=new Map(),roleTypes=new Map(roles.map(p=>[p.id,p.type]));
 // Do not guess among duplicate roles or multiple candidate parts. IDs are not equivalent across projects.
 for(const p of roles){const same=roles.filter(q=>q.type===p.type),candidates=parts.filter(q=>q.type===p.type);if(same.length===1&&candidates.length===1)mapped.set(p.id,candidates[0]);}
 function get(id){const p=mapped.get(id);if(!p&&parts.some(q=>q.type===roleTypes.get(id)))out.notes.push('Có nhiều vai trò hoặc linh kiện loại '+name(roleTypes.get(id))+': chọn đúng linh kiện theo yêu cầu bài học.');return p;}
 function mark(p){if(p)out.parts.push(p.id);}
 function anchor(a){const p=get(a.part);if(!p)return null;mark(p);return {part:p.id,x:a.x,y:a.y,z:a.z};}
 function sameRoot(a,b){const x=root(a),y=root(b);return x!=null&&x===y;}
 function endpoint(e){const at=e.indexOf(':'),id=e.slice(0,at),pin=e.slice(at+1),p=get(id);return p?{id,p,pin,key:p.id+':'+pin}:null;}
 // Interchangeable resistor orientation: prefer the orientation supported by existing connections.
 const netItems=[...priorItems,...items].filter(i=>i.pins),flips=new Map();for(const p of roles){if(p.type!=='resistor'||!mapped.has(p.id))continue;const actual=mapped.get(p.id);const score=f=>netItems.reduce((n,i)=>{const here=i.pins.filter(e=>e.startsWith(p.id+':'));const others=i.pins.filter(e=>!e.startsWith(p.id+':')).map(endpoint).filter(Boolean);return n+here.reduce((v,e)=>{let pin=e.split(':')[1];if(f&&['1','2'].includes(pin))pin=pin==='1'?'2':'1';return v+others.filter(q=>sameRoot(actual.id+':'+pin,q.key)).length;},0);},0);flips.set(p.id,score(true)>score(false));}
 function resolved(e){const q=endpoint(e);if(!q)return null;if(flips.get(q.id)&&['1','2'].includes(q.pin))q.pin=q.pin==='1'?'2':'1';q.key=q.p.id+':'+q.pin;return q;}
 const seenRoots=new Map();let shorted=false;for(const [n,item] of netItems.entries()){const net=item.net??'legacy-'+n;for(const e of item.pins){const q=resolved(e);if(!q)continue;const rt=root(q.key);if(rt==null)continue;if(seenRoots.has(rt)&&seenRoots.get(rt)!==net)shorted=true;seenRoots.set(rt,net);}}
 for(const i of items){
  if(i.kind==='parts')continue;
  if(i.pins){if(shorted){out.mode='wire';out.notes.push('Hai mạng điện riêng đang nối chung. Kiểm tra và tháo dây sai trước khi nối tiếp.');continue;}const q=i.pins.map(resolved);if(q.some(p=>!p)){out.notes.push('Thêm hoặc xác định linh kiện trước khi nối dây.');continue;}const first=q[0];for(const other of q.slice(1)){if(sameRoot(first.key,other.key))continue;mark(first.p);mark(other.p);out.pins.push(first.key,other.key);out.links.push({a:first.key,b:other.key,kind:'wire'});out.notes.push('Nối '+name(first.p.type)+' '+first.pin+' ↔ '+name(other.p.type)+' '+other.pin);}if(out.links.some(l=>l.kind==='wire'))out.mode='wire';continue;}
  if(i.kind==='transform'||i.kind==='geometry'){const p=get(i.part);if(!p)continue;const ok=i.kind==='geometry'?xyz.every(k=>near(p.geometry?.[k],i[k],r.tolerance??.1))&&!p.booleanMesh:xyz.every(k=>near(p[k],i[k]))&&['rx','r','rz'].every(k=>angle(p[k]??0,i[k]));if(ok)continue;mark(p);out.mode=out.mode||'build';if(i.kind==='transform'){out.ghosts.push({part:p.id,x:i.x,y:i.y,z:i.z,rx:i.rx,r:i.r,rz:i.rz});out.notes.push('Đặt '+name(p.type)+' tại XYZ ('+[i.x,i.y,i.z].join(', ')+') cm, góc ('+[i.rx,i.r,i.rz].join(', ')+')°.' );}else out.notes.push('Chỉnh '+name(p.type)+' thành '+xyz.map(k=>i[k]).join(' × ')+' cm.');continue;}
  if(i.kind==='assembly'){const a=get(i.a),b=get(i.b);if(!a||!b)continue;if((ctx.joints||[]).some(j=>j.a===a.id&&j.b===b.id||j.a===b.id&&j.b===a.id))continue;mark(a);mark(b);out.links.push({a:a.id,b:b.id,kind:'assembly'});out.mode=out.mode||'build';out.notes.push('Gắn cố định '+name(a.type)+' ↔ '+name(b.type)+'.');continue;}
  if(i.kind==='anchor'){const p=get(i.anchor.part);if(!p)continue;if((ctx.anchors||[]).some(a=>a.partId===p.id&&xyz.every(k=>near(a[k],i.anchor[k]))))continue;const a=anchor(i.anchor);if(a){out.anchors.push(a);out.mode=out.mode||'build';out.notes.push('Tạo điểm gắn trên '+name(p.type)+' tại ('+xyz.map(k=>a[k]).join(', ')+') cm cục bộ.');}continue;}
  if(i.joint){const j=i.joint,a=anchor(j.source),b=anchor(j.target);if(!a||!b)continue;const as=ctx.anchors||[],source=as.filter(q=>q.partId===a.part&&xyz.every(k=>near(q[k],a[k]))),target=as.filter(q=>q.partId===b.part&&xyz.every(k=>near(q[k],b[k])));const existing=(ctx.motionJoints||[]).find(q=>source.some(s=>s.id===q.source)&&target.some(t=>t.id===q.target)&&q.a===a.part&&q.b===b.part&&q.kind===j.kind&&q.axis===j.axis&&near(q.min,j.min,j.kind==='revolute'?1:.1)&&near(q.max,j.max,j.kind==='revolute'?1:.1));if(existing&&(i.kind!=='drive'||(ctx.drives||[]).some(d=>d.joint===existing.id&&d.device===b.part&&d.kind===roleTypes.get(j.target.part)&&d.direction===i.direction&&near(d.rate,i.rate,1)&&near(d.offset,i.offset,1))))continue;out.anchors.push(a,b);out.links.push({a,b,kind:'joint'});out.mode=out.mode||'build';out.notes.push((i.kind==='drive'?'Cấu hình truyền động cho ':'Tạo khớp '+(j.kind==='revolute'?'quay':'trượt')+' ')+name(roleTypes.get(j.source.part))+' → '+name(roleTypes.get(j.target.part))+' · trục '+j.axis.toUpperCase()+' ['+j.min+', '+j.max+']'+(i.kind==='drive'?' · chiều '+i.direction+' / rate '+i.rate+' / offset '+i.offset:''));}
 }
 // Highlight at most one unfinished wire at a time; other instructions are still listed.
 const wire=out.links.find(l=>l.kind==='wire');if(wire){out.links=out.links.filter(l=>l.kind!=='wire'||l===wire);out.pins=[wire.a,wire.b];}
 return finish();
}
