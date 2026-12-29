import {mechanicalLabels} from './mechanical-v54b.js';
// Lesson Wizard V3 — authoring UI, no changes to simulation or lesson pack format.
export function createLessonWizard({models,capture,remove,readDraft,resume}) {
 const $=id=>document.getElementById(id), dialog=$('lessonAuthor'), form=$('authorForm');
 const key='robolab-lesson-wizard-draft-v3';
 const names=['Thông tin','Mục tiêu','Linh kiện','Mô hình khởi đầu','Mô hình lời giải','Các bước thực hành','Kết quả','Xem trước'];
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
 const error=$('authorError'), save=form.querySelector('button[type=submit]');
 const sections=names.map((name,i)=>{const s=el('section',undefined,'lw-pane');s.append(el('h3',`${String(i+1).padStart(2,'0')} · ${name}`));return s;});
 const nav=el('nav',undefined,'lw-nav');nav.setAttribute('aria-label','Tiến trình soạn bài');
 const pane=el('div',undefined,'lw-content'), layout=el('div',undefined,'lw-layout'), footer=el('div',undefined,'lw-footer');
 const progress=el('p',undefined,'lw-progress'), preview=el('div',undefined,'lw-preview');
 let page=0, dirty=false, active=false;
 const navButtons=names.map((name,i)=>button(`${String(i+1).padStart(2,'0')} · ${name}`,()=>go(i)));
 nav.append(...navButtons);pane.append(...sections);layout.append(nav,pane);
 function move(i,id){const n=$(id);sections[i].append(n.closest('label')||n);}
 // The paired difficulty/duration fields must stay together.
 const pair=$('authorLevel').closest('.author-pair');
 move(0,'authorTitle');sections[0].append(pair);
 move(1,'authorGoal');move(1,'authorConcepts');
 sections[2].append(el('p','Nhập số lượng linh kiện. Để 0 nếu không cần.'),$('authorParts'));
 const modelStatus={};
 for(const [i,kind,label] of [[3,'starter','mô hình khởi đầu'],[4,'solution','mô hình lời giải']]){
  const s=sections[i];s.append(el('p',`Lưu bản sao bàn thực hành hiện tại làm ${label}. Mục 04 là bàn học sinh bắt đầu; mục 05 là đáp án mẫu để chọn tiêu chí ở mục 06.`));
  const status=el('p',undefined,'lw-model-status');modelStatus[kind]=status;
  const actions=el('div',undefined,'lw-actions');actions.append(button(kind==='starter'?'Lưu mô hình khởi đầu':'Lưu mô hình lời giải',()=>{try{capture(kind);dirty=true;refreshModels();error.textContent='';}catch(e){error.textContent=e.message;}}),button('Bỏ mô hình',()=>{remove(kind);dirty=true;refreshModels();error.textContent='';}));s.append(status,actions);
 }
 sections[5].append(el('p','Nhập yêu cầu từng bước, mở Chọn tiêu chí từ mô hình hoàn chỉnh, chọn nguồn mẫu, phân tích mô hình, tích chọn rồi áp dụng. Không cần tháo mô hình mẫu.'),$('authorSteps'),$('authorAddStep'));
 move(6,'authorArena');move(6,'authorOutcome');sections[6].append(el('small','Kết quả mong đợi là tiêu chí mô tả; chưa phải kiểm tra tự động.'));
 sections[7].append(preview);
 const prev=button('← Trước',()=>go(page-1)), next=button('Tiếp theo →',()=>go(page+1));
 const draftBtn=button('Lưu nháp',saveDraft);footer.append(draftBtn,prev,next,save);
 form.replaceChildren(progress,layout,error,footer);form.noValidate=true;
 dialog.classList.add('lw-dialog');
 const subtitle=dialog.querySelector(':scope > p');if(subtitle)subtitle.textContent='Soạn bài thực hành theo từng giai đoạn. Dữ liệu lưu trên trình duyệt.';
 function refreshModels(){const m=models();for(const k of ['starter','solution'])modelStatus[k].textContent=m[k]?`${m[k].parts.length} linh kiện · ${m[k].wires.length} dây · Đã chọn`:(k==='starter'?'Chưa chọn — bắt đầu từ bàn trống.':'Chưa chọn — không bắt buộc.');}
 function check(i){for(const input of sections[i].querySelectorAll('input,textarea,select')){if(!input.checkValidity()||(input.required&&typeof input.value==='string'&&!input.value.trim())){show(i);input.reportValidity();input.focus();error.textContent='Vui lòng hoàn thành các trường hợp lệ ở bước này.';return false;}}
  if(i===1){const c=$('authorConcepts').value.split('\n').map(t=>t.trim()).filter(Boolean);if(c.length>20||c.some(t=>t.length>200)){show(i);error.textContent='Tối đa 20 kiến thức, mỗi mục tối đa 200 ký tự.';return false;}}
  if(i===5&&(!$('authorSteps').children.length||$('authorSteps').children.length>30)){show(i);error.textContent='Cần từ 1 đến 30 bước.';return false;}return true;
 }
 function renderPreview(){const d=readDraft(),s=d.source;preview.replaceChildren();const add=(label,value)=>{const p=el('p');p.append(el('strong',label+': '),document.createTextNode(value));preview.append(p);};
  add('Tên',s.title);add('Mức độ / thời lượng',$('authorLevel').selectedOptions[0].textContent+' · '+s.minutes+' phút');add('Mục tiêu',s.goal);add('Kiến thức',s.concepts.join(' · ')||'Không');
  add('Linh kiện',[...$('authorParts').querySelectorAll('input')].filter(n=>Number(n.value)>0).map(n=>n.parentElement.querySelector('span').textContent+' × '+n.value).join(' · ')||'Không yêu cầu');
  add('Mô hình khởi đầu',modelStatus.starter.textContent);add('Mô hình lời giải',modelStatus.solution.textContent);add('Sân thử',$('authorArena').selectedOptions[0].textContent);add('Kết quả',s.outcome);
  const list=el('ol');s.steps.forEach((t,i)=>{const li=el('li',t);if(s.hints[i])li.append(el('small','Gợi ý: '+s.hints[i]));const r=s.criteria?.[i];li.append(el('small','Tiêu chí: '+(!r?'Chưa cấu hình':r.kind==='simulation'?'Kiểm tra mô phỏng ('+r.cases.length+' ca)':r.kind==='code'?'Kiểm tra chương trình ('+r.cases.length+' ca)':r.kind==='manual'?'Tự xác nhận':r.kind==='smart'?r.items.length+' tiêu chí chọn lọc'+(r.transient?' (tạm thời)':''):r.kind==='parts'?'Linh kiện mẫu':r.kind==='geometry'?'Kích thước mẫu':r.kind==='assembly'?'Liên kết cố định mẫu':mechanicalLabels[r.kind]||'Mạng đấu dây mẫu')));list.append(li);});preview.append(el('h4','Trình tự thực hành'),list);
 }
 function show(i){page=Math.max(0,Math.min(7,i));sections.forEach((s,j)=>s.hidden=j!==page);navButtons.forEach((b,j)=>{b.classList.toggle('active',j===page);if(j===page)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});progress.textContent=`Giai đoạn ${page+1}/8 · ${names[page]}`;prev.disabled=page===0;next.hidden=page===7;save.hidden=page!==7;refreshModels();if(page===7)renderPreview();pane.scrollTop=0;}
 function go(i){if(i<0||i>7)return;error.textContent='';if(i>page){for(let j=0;j<i;j++)if(!check(j))return;}show(i);}
 function saveDraft(){try{const d=readDraft(),old=JSON.parse(localStorage.getItem(key)||'null');if(old&&old.draftKey!==d.draftKey&&!confirm('Thay thế bản nháp khác đang lưu?'))return;localStorage.setItem(key,JSON.stringify({version:3,page,...d}));dirty=false;error.textContent='Đã lưu nháp trên thiết bị.';refreshDraftButtons();}catch(e){error.textContent='Không lưu được nháp: '+e.message;}}
 function refreshResume(){let exists=false;try{exists=!!localStorage.getItem(key);}catch{}resumeBtn.hidden=!exists;}
 const resumeBtn=button('Tiếp tục bản nháp',()=>{try{const d=JSON.parse(localStorage.getItem(key)||'null');if(!d||d.version!==3)throw Error('Bản nháp không hợp lệ.');resume(d);}catch(e){alert(e.message);}});
 const discardBtn=button('Xóa nháp',()=>{if(confirm('Xóa bản nháp đang lưu?')){try{localStorage.removeItem(key);refreshDraftButtons();}catch(e){alert(e.message);}}});
 // Keep discard adjacent to resume and only display it when a draft exists.
 $('lessonCreate').after(resumeBtn,discardBtn);
 const refreshOriginal=refreshResume;function refreshDraftButtons(){refreshOriginal();discardBtn.hidden=resumeBtn.hidden;}
 form.addEventListener('input',()=>{if(active)dirty=true;});form.addEventListener('click',e=>{if(active&&(e.target.closest('#authorAddStep')||e.target.closest('.author-step-head button')))dirty=true;});
 form.addEventListener('submit',e=>{if(!active)return;if(page!==7){e.preventDefault();e.stopImmediatePropagation();go(page+1);return;}for(let i=0;i<7;i++)if(!check(i)){e.preventDefault();e.stopImmediatePropagation();return;}},true);
 const confirmClose=e=>{if(active&&dirty&&!confirm('Thoát khi chưa lưu thay đổi? Có thể chọn Lưu nháp trước.')){e.preventDefault();e.stopPropagation();}};
 dialog.addEventListener('cancel',confirmClose);dialog.querySelector(':scope > form[method=dialog]').addEventListener('submit',confirmClose);
 dialog.addEventListener('close',()=>{active=false;refreshDraftButtons();});
 refreshDraftButtons();
 return {open(i=0){active=true;dirty=false;error.textContent='';show(i);refreshDraftButtons();},saved(){dirty=false;try{const d=JSON.parse(localStorage.getItem(key)||'null');if(d&&d.draftKey===readDraft().draftKey)localStorage.removeItem(key);}catch{}refreshDraftButtons();}};
}
