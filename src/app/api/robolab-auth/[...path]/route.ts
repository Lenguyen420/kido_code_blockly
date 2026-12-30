import { allowedPath, sessionCookie, validOrigin, upstream } from '@/services/robolab-auth-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const problem=(status:number,message:string)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
async function handle(req:Request, context:{params:Promise<{path:string[]}>}) {
  const {path}=await context.params;
  if(!allowedPath(req.method,path))return problem(404,'Không tìm thấy API RoboLab.');
  const origin=req.headers.get('origin');
  if(req.method!=='GET'&&!validOrigin(origin,req.url,req.headers.get('sec-fetch-site')))return problem(403,'Nguồn yêu cầu không hợp lệ.');
  let body:string|undefined;
  if(req.method!=='GET') {
    if(Number(req.headers.get('content-length')||0)>16384)return problem(413,'Dữ liệu quá lớn.');
    // Bound streaming body even if Content-Length is absent.
    const reader=req.body?.getReader();const decoder=new TextDecoder();let bytes=0;body='';
    if(reader){while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16384){await reader.cancel();return problem(413,'Dữ liệu quá lớn.');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}
    if(!body)body='{}';
  }
  const query=path.join('/')==='admin/users'&&req.method==='GET'?new URL(req.url).searchParams.get('page'):null;
  if(query!==null&&!/^\d{1,5}$/.test(query))return problem(400,'Trang không hợp lệ.');
  try {
    const result=await upstream(path.join('/')+(query===null?'':'?page='+query),sessionCookie(req.headers.get('cookie')),req.method,body,origin||undefined);
    const headers=new Headers({'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'});
    for(const cookie of result.headers.getSetCookie())if(cookie.startsWith('robolab_session='))headers.append('Set-Cookie',cookie);
    const retry=result.headers.get('retry-after');if(retry)headers.set('Retry-After',retry);
    return new Response(result.status===204?null:await result.text(),{status:result.status,headers});
  }catch{return problem(503,'Không kết nối được Backend RoboLab. Kiểm tra cấu hình máy chủ.');}
}
export {handle as GET,handle as POST,handle as PATCH};
