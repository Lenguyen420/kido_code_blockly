import {adaptiveIdentityV621 as identity} from './modules/auth/session-v61c.js';
import {normalizeLevel,levelKey,tabAllowed} from './modules/auth/adaptive-policy-v621.js';
const root=document.documentElement, key=levelKey(identity.id);
let saved;try{saved=localStorage.getItem(key)}catch{}
let level=normalizeLevel(saved,identity.role);
root.dataset.robolabLevel=level;
const names={explore:'Khám phá',basic:'Cơ bản',advanced:'Nâng cao'};
const notes={explore:'Kéo linh kiện, học theo hướng dẫn và chạy thử.',basic:'Thiết kế hình khối, lắp ráp, đấu dây và lập trình.',advanced:'Hiện đầy đủ công cụ kỹ thuật.'};
export function adaptiveTabV621(tab,guided){return tabAllowed(level,tab,guided)?tab:'basic';}
export function adaptiveGuidedV621(value){const next=value?'yes':'no';if(root.dataset.robolabGuided!==next)root.dataset.robolabGuided=next;}
function mount(){if(document.getElementById('adaptiveLevelV621'))return;
 const host=document.createElement('div');host.className='adaptive-level-v621';host.id='adaptiveLevelV621';
 const label=document.createElement('label');label.htmlFor='adaptiveSelectV621';label.textContent='Cấp độ';
 const select=document.createElement('select');select.id='adaptiveSelectV621';select.setAttribute('aria-label','Cấp độ giao diện');
 for(const [v,t] of Object.entries(names)){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o)}select.value=level;
 const note=document.createElement('span');note.className='adaptive-note-v621';note.setAttribute('role','status');note.textContent=notes[level];
 host.append(label,select,note);
 // Keep the switch outside existing tool groups so neither lesson nor role CSS hides it.
 const header=document.querySelector('header.top');if(!header)return;header.after(host);
 select.addEventListener('change',()=>{level=normalizeLevel(select.value,identity.role);root.dataset.robolabLevel=level;note.textContent=notes[level];try{localStorage.setItem(key,level)}catch{}document.dispatchEvent(new Event('robolab-level-change-v621'));});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
