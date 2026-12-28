/* RoboLab panel V1.3: one visible scroll region, existing engine controls. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id), q=s=>document.querySelector(s);
 const panel=q('.inspector'), guide=$('lessonGuide'), tools=panel?.querySelector('.ui-inspector-tools'), intro=panel?.querySelector('.ui-guide-intro'), selection=$('selection'), tabs=$('inspectorTabs'), modes=$('modes'), outliner=$('outliner');
 if(!panel||!guide||!tools||!intro||!selection||!tabs||!modes||!outliner||panel.classList.contains('rp13'))return;
 const summary=tools.querySelector(':scope > summary');
 const bar=document.createElement('div');bar.className='rp13-tabs';bar.setAttribute('role','group');bar.setAttribute('aria-label','Bảng bên phải');
 const buttons={};
 for(const [key,label] of [['lesson','Bài học'],['tools','Công cụ']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',()=>show(key));buttons[key]=b;bar.append(b);}
 panel.querySelector('.inspect-head').after(bar);
 const lessonScroll=document.createElement('div');lessonScroll.className='rp13-lesson-scroll';bar.after(lessonScroll);lessonScroll.append(intro,guide);
 const empty=document.createElement('div');empty.className='rp13-empty';const choose=document.createElement('button');choose.type='button';choose.className='primary';choose.textContent='Chọn bài học';choose.addEventListener('click',()=>$('lessonOpen').click());empty.append(choose);lessonScroll.append(empty);
 const scroll=document.createElement('div');scroll.className='rp13-tools-scroll';for(const n of [...tools.children])if(n!==summary&&n!==tabs)scroll.append(n);tools.append(scroll);
 const reminder=document.createElement('button');reminder.type='button';reminder.className='rp13-reminder';reminder.addEventListener('click',()=>show('lesson'));const step=document.createElement('strong'), instruction=document.createElement('span');reminder.append(step,instruction);tools.prepend(reminder);
 const shortcut=document.createElement('button');shortcut.type='button';shortcut.className='rp13-shortcut';shortcut.textContent='Mở công cụ thao tác →';shortcut.addEventListener('click',()=>show('tools'));$('guideInstruction').after(shortcut);
 panel.classList.add('rp13');
 if(summary)summary.hidden=true;
 const inventory=$('guideMissing')?.closest('details');if(inventory)inventory.open=false;
 let active='tools', scheduled=false, requested=null, assemblyPending=false;
 const mode=()=>modes.querySelector('[data-mode].active')?.dataset.mode||'build';
 const stepKey=()=>guide.hidden?'':$('guideTitle').textContent+'\u0000'+$('guidePosition').textContent;
 const selectedKey=()=>outliner.querySelector('.outliner-row.active')?.textContent||'';
 let lastStep=stepKey(),lastSelected=selectedKey(),lastMode=mode();
 function show(key){active=key;panel.dataset.rp13Tab=key;lessonScroll.hidden=key!=='lesson';tools.hidden=key!=='tools';tools.open=true;for(const [k,b] of Object.entries(buttons))b.setAttribute('aria-pressed',String(k===key));if(key==='lesson'&&!guide.hidden&&$('guideBody').hidden)$('guideCollapse').click();if(key==='lesson')lessonScroll.scrollTop=0;else scroll.scrollTop=0;}
 function selectTab(name){const b=tabs.querySelector(`[data-inspector-tab="${name}"]`);if(!tabs.hidden&&b&&selection.querySelector(`[data-inspector-pane="${name}"]`)){if(b.getAttribute('aria-selected')!=='true')b.click();return true;}return false;}
 function markPins(){for(const [id,cls] of [['pinList','rp13-pins'],['wireColors','rp13-colors']]){const el=$(id);if(el){el.classList.add(cls);if(el.previousElementSibling?.classList.contains('prop-label'))el.previousElementSibling.classList.add(cls+'-label');}}}
 function sync(){scheduled=false;const m=mode(),k=stepKey(),p=selectedKey();const stepChanged=k!==lastStep,partChanged=p!==lastSelected,modeChanged=m!==lastMode||requested!==null;requested=null;panel.dataset.rp13Mode=m;reminder.hidden=!k;empty.hidden=!guide.hidden||!intro.hidden;step.textContent=$('guidePosition').textContent||'Hướng dẫn';instruction.textContent=$('guideInstruction').textContent||'';reminder.title=instruction.textContent;
 if(modeChanged){assemblyPending=m==='build';if(m==='wire')selectTab('basic');}
 if(partChanged&&p&&m==='wire')selectTab('basic');
 if(assemblyPending&&selectTab('assembly'))assemblyPending=false;
 markPins();
 if(stepChanged&&k)show('lesson');else if(modeChanged&&(m==='wire'||m==='build'))show('tools');else if(partChanged&&p)show('tools');else if(stepChanged&&!k)show('tools');
 if(!tools.open)tools.open=true;
 lastStep=k;lastSelected=p;lastMode=m;
 }
 function queue(){if(!scheduled){scheduled=true;queueMicrotask(sync);}}
 modes.addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b){requested=b.dataset.mode;queue();}});
 tabs.addEventListener('click',()=>{assemblyPending=false;});
 new MutationObserver(queue).observe(modes,{subtree:true,attributes:true,attributeFilter:['class']});
 new MutationObserver(queue).observe(selection,{childList:true});
 new MutationObserver(queue).observe(outliner,{childList:true});
 for(const id of ['guideTitle','guidePosition','guideInstruction'])new MutationObserver(queue).observe($(id),{childList:true,characterData:true,subtree:true});
 new MutationObserver(queue).observe(guide,{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(queue).observe(document.body,{attributes:true,attributeFilter:['data-ui-mode']});
 show(lastStep?'lesson':'tools');sync();
})();
