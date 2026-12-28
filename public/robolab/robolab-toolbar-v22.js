/* Compact RoboLab toolbar: moves existing controls, never replaces handlers. */
(()=>{
 'use strict';
 const q=s=>document.querySelector(s), $=id=>document.getElementById(id);
 const top=q('.top'), nav=q('.ui-controls'), file=q('.ui-project-menu'), status=q('.v2-connection');
 if(!top||!nav||!file||!status||document.body.classList.contains('rt22'))return;
 const buttons=[...nav.querySelectorAll(':scope > button')];
 const [learn,create,lib,ins,log,check]=buttons;
 const rename=$('renameProject'), save=$('save'), run=$('run'), lesson=$('lessonOpen'), menu=file.querySelector(':scope > div');
 if(buttons.length!==6||!rename||!save||!run||!lesson||!menu||!check.textContent.includes('Kiểm tra kết nối'))return;
 const mk=(tag,cls)=>{const e=document.createElement(tag);e.className=cls;return e;};
 const group=(cls,label)=>{const e=mk('div',cls);e.setAttribute('role','group');e.setAttribute('aria-label',label);return e;};
 function dropdown(label,cls){const d=mk('details','rt22-menu '+cls),s=mk('summary','rt22-trigger'),p=mk('div','rt22-pop');s.textContent=label;d.append(s,p);return {d,s,p};}
 const modes=group('rt22-modes','Chế độ làm việc');nav.prepend(modes);modes.append(learn,create);
 create.textContent='Sáng tạo';create.title='Sáng tạo / soạn bài';
 const view=dropdown('Hiển thị ▾','rt22-view');modes.after(view.d);view.p.append(lib,ins,log);
 lib.textContent='Thư viện linh kiện';ins.textContent='Bài học / Công cụ';log.textContent='Nhật ký / Code';
 const connection=dropdown('Kết nối','rt22-connection');nav.append(connection.d);connection.p.append(status,check);
 connection.s.setAttribute('aria-label','Trạng thái kết nối và kiểm tra Backend');
 const refresh=()=>{const state=status.dataset.state;connection.s.textContent=check.disabled?'Đang kiểm tra…':state==='ok'?'● Kết nối':state==='offline'?'● Ngoại tuyến':'● Kết nối';connection.d.dataset.state=check.disabled?'busy':state||'busy';};
 new MutationObserver(refresh).observe(status,{attributes:true,childList:true,subtree:true,characterData:true});new MutationObserver(refresh).observe(check,{attributes:true,attributeFilter:['disabled']});refresh();
 file.classList.add('rt22-menu');file.querySelector('summary').textContent='Tệp ▾';menu.classList.add('rt22-pop');
 menu.prepend(rename);rename.textContent='Đổi tên dự án';rename.classList.add('secondary');
 $('openProject').textContent='Mở tệp JSON';$('export').textContent='Xuất dự án JSON';$('openModelExport').textContent='Xuất mô hình 3D';
 save.title='Lưu dự án trên thiết bị';
 const note=q('.ui-note');if(note)note.classList.add('rt22-note');
 const menus=[file,view.d,connection.d];
 for(const d of menus){d.addEventListener('toggle',()=>{if(d.open)for(const other of menus)if(other!==d)other.open=false;});}
 document.addEventListener('pointerdown',e=>{for(const d of menus)if(d.open&&!d.contains(e.target))d.open=false;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){for(const d of menus)if(d.open){d.open=false;d.querySelector('summary')?.focus();}}});
 document.body.classList.add('rt22');
})();
