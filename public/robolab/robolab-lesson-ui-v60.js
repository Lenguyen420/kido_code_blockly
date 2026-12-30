(()=>{'use strict';
const $=id=>document.getElementById(id), make=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
function mount(){const d=$('lessonDialog');if(!d||d.classList.contains('lesson-ui-v60'))return;const h=$('lessonHeading'),layout=d.querySelector('.lesson-layout'),filters=d.querySelector('.lesson-filters'),footer=d.querySelector('.lesson-actions'),tools=[...d.querySelectorAll(':scope > .lesson-author-tools')];if(!h||!layout||!filters||!footer||tools.length!==2)return;
const head=make('header','lu60-head'),copy=make('div','lu60-copy'),actions=make('div','lu60-head-actions'),close=d.querySelector(':scope > form[method="dialog"]'),desc=h.nextElementSibling;d.prepend(head);head.append(copy,actions);copy.append(h);if(desc?.tagName==='P')copy.append(desc);if(close)actions.append(close);
const top=tools[0],manage=tools[1];top.classList.add('lu60-toolbar');manage.classList.add('lu60-manage');const main=make('div','lu60-main-actions'),extra=make('details','lu60-more'),summary=make('summary','lu60-more-label'),menu=make('div','lu60-more-menu');summary.textContent='Khác ▾';extra.append(summary,menu);top.append(main,extra);
function organize(){for(const b of [...top.children]){if(b===main||b===extra)continue;if(b.tagName==='BUTTON'&&(/^(Xóa nháp|Nhập bài giảng JSON)$/u.test(b.textContent.trim())||b.id==='lessonImport'))menu.append(b);else main.append(b);} // existing handlers and hidden attributes remain intact
const g=d.querySelector('.glossary-lesson-tools-v59e');if(g){const b=g.querySelector('button');if(b)actions.prepend(b);g.remove();}const models=$('lessonModels');if(models&&models.parentElement!==manage)manage.append(models);
const ordered=['lessonCreate','assemblyEntryV59B','assemblyLibraryEntryV59B3'].map($).filter(b=>b?.parentElement===main);const rest=[...main.children].filter(b=>!ordered.includes(b));const desired=[...ordered,...rest];if(desired.some((b,i)=>main.children[i]!==b))main.append(...desired);
const visible=[...menu.querySelectorAll('button')].some(b=>!b.hidden);if(extra.hidden===visible)extra.hidden=!visible;}
// Dynamic assembly entries are inserted after lessonCreate, including after it has moved.
function arrangeDynamic(){for(const b of [...main.children])if(b.tagName==='BUTTON'&&(/^(Xóa nháp|Nhập bài giảng JSON)$/u.test(b.textContent.trim())||b.id==='lessonImport'))menu.append(b);organize();}
d.classList.add('lesson-ui-v60');organize();let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;arrangeDynamic();});}).observe(d,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
menu.addEventListener('click',e=>{if(e.target.closest('button'))extra.open=false;});d.addEventListener('click',e=>{if(extra.open&&!extra.contains(e.target))extra.open=false;});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
