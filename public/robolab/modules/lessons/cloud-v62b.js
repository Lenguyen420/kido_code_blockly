const base='/api/robolab-lessons';
export async function request(path='',method='GET',body,revision){const r=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(120000),headers:{Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(revision!==undefined?{'If-Match':'"'+revision+'"'}:{})},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok){const p=await r.json().catch(()=>null);throw Error(p?.message||`API bài giảng: HTTP ${r.status}`);}return r.status===204?null:await r.json();}
export async function list(){const rows=[];for(let page=1;page<=10000;page++){const r=await request('?page='+page);if(!Array.isArray(r.data)||!Number.isInteger(r.total))throw Error('Danh sách server không hợp lệ.');rows.push(...r.data);if(rows.length>=r.total||!r.data.length)return rows;}throw Error('Danh sách quá lớn.');}
export const get=id=>request('/'+id+'/package');
export const create=async plan=>(await request('','POST',plan)).data;
export const update=async(id,plan,revision)=>(await request('/'+id,'PUT',plan,revision)).data;
export const publish=async(id,revision)=>(await request('/'+id+'/publish','POST',undefined,revision)).data;
export const archive=(id,revision)=>request('/'+id,'DELETE',undefined,revision);
export const rowFor=r=>({id:'cloud-'+r.id,title:r.title,parts:r.partCount,steps:r.stepCount,updated:Date.parse(r.updatedAt)||0});
