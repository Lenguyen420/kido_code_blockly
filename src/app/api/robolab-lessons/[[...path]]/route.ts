import { backendOrigin, sessionCookie, validOrigin } from '@/services/robolab-auth-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const MAX=50*1024*1024;
const problem=(status:number,message:string)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
async function handle(req:Request,ctx:{params:Promise<{path?:string[]}>}){
 const {path=[]}=await ctx.params;const suffix=path.join('/');const method=req.method;
 const id=/^[a-f0-9]{24}$/i;
 if(!((!suffix&&['GET','POST'].includes(method))||(path.length===1&&id.test(path[0])&&['GET','PUT','DELETE'].includes(method))||(path.length===2&&id.test(path[0])&&((path[1]==='package'&&method==='GET')||(path[1]==='publish'&&method==='POST')))))return problem(404,'Không tìm thấy API bài giảng.');
 const cookie=sessionCookie(req.headers.get('cookie'));if(!cookie)return problem(401,'Vui lòng đăng nhập.');
 const origin=req.headers.get('origin');if(method!=='GET'&&!validOrigin(origin,req.url,req.headers.get('sec-fetch-site')))return problem(403,'Nguồn yêu cầu không hợp lệ.');
 const page=new URL(req.url).searchParams.get('page');if(page!==null&&(!/^\d{1,5}$/.test(page)||suffix||method!=='GET'))return problem(400,'Trang không hợp lệ.');
 const revision=req.headers.get('if-match');if(revision&&!/^"[1-9][0-9]{0,14}"$/.test(revision))return problem(400,'Revision không hợp lệ.');
 try{
 let body:Uint8Array<ArrayBuffer>|undefined;
 if(method==='PUT'||(method==='POST'&&!suffix)){
 if(Number(req.headers.get('content-length')||0)>MAX)return problem(413,'Gói vượt 50 MiB.');
 const reader=req.body?.getReader();const chunks:Uint8Array[]=[];let n=0;
 if(reader)while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX){await reader.cancel();return problem(413,'Gói vượt 50 MiB.');}chunks.push(value);}
 body=new Uint8Array(n);let offset=0;for(const c of chunks){body.set(c,offset);offset+=c.length;}
 }
 const r=await fetch(backendOrigin()+'/api/v1/robolab/lessons'+(suffix?'/'+suffix:'')+(page!==null?'?page='+page:''),{method,body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(120000),headers:{Cookie:cookie,Accept:'application/json','X-RoboLab-Request':'1',...(origin?{Origin:origin}:{}),...(revision?{'If-Match':revision}:{}),...(body?{'Content-Type':'application/json'}:{})}});
 const headers=new Headers({'Cache-Control':'private, no-store','Content-Type':'application/json; charset=utf-8'});for(const k of ['etag','retry-after']){const v=r.headers.get(k);if(v)headers.set(k,v);}
 return new Response(r.status===204?null:r.body,{status:r.status,headers});
 }catch{return problem(503,'Không kết nối được server bài giảng.');}
}
export {handle as GET,handle as POST,handle as PUT,handle as DELETE};
