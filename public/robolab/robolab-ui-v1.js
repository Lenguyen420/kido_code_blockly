
(()=>{
 'use strict';
 const $=id=>document.getElementById(id), q=s=>document.querySelector(s);
 const body=document.body, workspace=q('.workspace'), top=q('.top'), consolePanel=q('.console');
 const library=q('.library'), inspector=q('.inspector');
 if(!workspace||!top||!consolePanel||!library||!inspector)return;
 function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;}
 function details(label,cls){const d=document.createElement('details');d.className=cls;const s=document.createElement('summary');s.textContent=label;d.append(s);return d;}
 const controls=document.createElement('nav');controls.className='ui-controls';controls.setAttribute('aria-label','Chế độ và bố cục RoboLab');top.after(controls);
 let mode='learn';try{if(localStorage.getItem('robolab-ui-mode-v1')==='create')mode='create';}catch{}
 const learn=button('Học tập',()=>setMode('learn')), create=button('Sáng tạo / soạn bài',()=>setMode('create'));
 const lib=button('Linh kiện',()=>togglePanel('library')), ins=button('Hướng dẫn / Chi tiết',()=>togglePanel('inspector'));
 const log=button('Nhật ký / Code',()=>setConsole(consolePanel.classList.contains('ui-console-closed')));
 const note=document.createElement('span');note.className='ui-note';controls.append(learn,create,lib,ins,log,note);
 const extra=details('Nhập STEP · Thư viện riêng','ui-extra');const step=q('.step-import-panel'), custom=q('.custom-library-tools');step.before(extra);extra.append(step,custom);
 const menu=details('Tệp dự án ▾','ui-project-menu'), menuItems=document.createElement('div');menu.append(menuItems);$('save').before(menu);for(const id of ['openProject','export','openModelExport'])menuItems.append($(id));
 menuItems.addEventListener('click',e=>{if(e.target.closest('button'))menu.open=false;});
 const intro=document.createElement('div');intro.className='ui-guide-intro';const h=document.createElement('h3');h.textContent='Bắt đầu thực hành';const p=document.createElement('p');p.textContent='Chọn bài học, chuẩn bị linh kiện rồi làm theo hướng dẫn từng bước.';const start=button('Chọn bài học',()=>$('lessonOpen').click());start.className='primary';intro.append(h,p,start);$('lessonGuide').before(intro);
 const tools=details('Công cụ chi tiết','ui-inspector-tools');$('lessonGuide').after(tools);
 // Keep original nodes and event handlers. Do not re-create the engine's inputs.
 for(let el=tools.nextElementSibling;el;){const next=el.nextElementSibling;tools.append(el);el=next;}
 function setConsole(open){consolePanel.classList.toggle('ui-console-closed',!open);log.setAttribute('aria-pressed',String(open));}
 function syncPanels(){lib.setAttribute('aria-pressed',String(!workspace.classList.contains('ui-no-library')));ins.setAttribute('aria-pressed',String(!workspace.classList.contains('ui-no-inspector')));}
 function togglePanel(name){const cls='ui-no-'+name;const opening=workspace.classList.contains(cls);workspace.classList.toggle(cls);if(opening&&innerWidth<=650)workspace.classList.add('ui-no-'+(name==='library'?'inspector':'library'));syncPanels();}
 function syncGuide(){intro.hidden=mode!=='learn'||!$('lessonGuide').hidden;}
 function setMode(next){mode=next;body.dataset.uiMode=mode;learn.setAttribute('aria-pressed',String(mode==='learn'));create.setAttribute('aria-pressed',String(mode==='create'));note.textContent=mode==='learn'?'Chọn bài học và làm theo từng bước.':'Toàn bộ công cụ thiết kế và soạn bài.';tools.open=mode==='create';extra.open=mode==='create';syncGuide();try{localStorage.setItem('robolab-ui-mode-v1',mode);}catch{}}
 for(const id of ['tabSerial','tabCode','tabNet','expandConsole'])$(id).addEventListener('click',()=>setConsole(true));
 // Programmatic tab changes (e.g. engine enters wire/code mode) also reveal relevant panel.
 new MutationObserver(()=>{if(!$('codePanel').hidden||!$('netPanel').hidden)setConsole(true);}).observe($('codePanel'),{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(()=>{if(!$('netPanel').hidden)setConsole(true);}).observe($('netPanel'),{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(()=>{syncGuide();if(!$('lessonGuide').hidden&&mode==='learn'){workspace.classList.remove('ui-no-inspector');if(innerWidth<=650)workspace.classList.add('ui-no-library');syncPanels();}}).observe($('lessonGuide'),{attributes:true,attributeFilter:['hidden']});
 if(innerWidth<=650)workspace.classList.add('ui-no-library','ui-no-inspector');
 body.classList.add('ui-ready');setMode(mode);setConsole(false);syncPanels();
})();
