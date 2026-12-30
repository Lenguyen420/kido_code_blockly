// Pure guided-assembly state machine. Model IDs are stable across student sessions.
const copy=x=>structuredClone(x);
export function progress(plan,placed,step=0){
 const all=plan.steps.flatMap(s=>s.partIds), valid=new Set(all);
 if(!Array.isArray(placed)||new Set(placed).size!==placed.length||placed.some(id=>!valid.has(id)))throw Error('Tiến độ lắp ráp không hợp lệ.');
 const set=new Set(placed),frontier=plan.steps.findIndex(s=>!s.partIds.every(id=>set.has(id)));
 const max=frontier<0?plan.steps.length-1:frontier;
 if(plan.steps.slice(max+1).some(s=>s.partIds.some(id=>set.has(id))))throw Error('Tiến độ vượt bước chưa hoàn thành.');
 if(!Number.isInteger(step)||step<0||step>max)throw Error('Bước chưa mở khóa.');
 return {step,frontier,complete:frontier<0,done:plan.steps.map(s=>s.partIds.every(id=>set.has(id))),max,placed:[...set]};
}
export function place(plan,placed,step,id){const p=progress(plan,placed,step);if(p.complete||p.frontier!==step||!plan.steps[step].partIds.includes(id)||p.placed.includes(id))throw Error('Linh kiện không thuộc bước cần lắp hoặc đã được lắp.');return [...p.placed,id];}
export function rewind(plan,placed,step){progress(plan,placed,step);const keep=new Set(plan.steps.slice(0,step).flatMap(s=>s.partIds));return placed.filter(id=>keep.has(id));}
export function projectFor(plan,placed,step,mapping={},emptyCode=''){const status=progress(plan,placed,step),set=new Set(placed),p=plan.master.project;const parts=p.parts.filter(q=>set.has(q.id)).map(q=>({...copy(q),type:Object.hasOwn(mapping,q.type)?mapping[q.type]:q.type}));const anchors=p.anchors.filter(a=>set.has(a.partId)),aid=new Set(anchors.map(a=>a.id));const motionJoints=p.motionJoints.filter(j=>set.has(j.a)&&set.has(j.b)&&aid.has(j.source)&&aid.has(j.target)),jid=new Set(motionJoints.map(j=>j.id));return {title:plan.title,template:'blank',parts,joints:copy(p.joints.filter(j=>set.has(j.a)&&set.has(j.b))),anchors:copy(anchors),motionJoints:copy(motionJoints),drives:copy(p.drives.filter(d=>jid.has(d.joint)&&set.has(d.device))),wires:copy(p.wires.filter(w=>[w.a,w.b].every(e=>set.has(e.split(':')[0])))),robot:status.complete?copy(p.robot):null,arena:copy(p.arena),code:status.complete?p.code:emptyCode,lesson:null};}
