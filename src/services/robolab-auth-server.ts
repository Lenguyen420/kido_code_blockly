// Server only: never forward other platform cookies or arbitrary upstream URLs.
export const cookieName = 'robolab_session';
export function sessionCookie(raw: string | null) {
  const values = (raw || '').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));
  return values.length===1 && /^robolab_session=[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : '';
}
export function backendOrigin() {
  const raw = process.env.ROBOLAB_BACKEND_URL || (process.env.NODE_ENV==='development'?'http://127.0.0.1:4001':'');
  const url = new URL(raw);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash) throw Error('ROBOLAB_BACKEND_URL phải là origin HTTP(S).');
  return url.origin;
}
export function allowedPath(method:string, parts:string[]) {
  const p=parts.join('/');
  if(parts.some(x=>! /^[a-zA-Z0-9-]+$/.test(x))) return false;
  return (method==='GET' && ['auth/me','admin/users'].includes(p)) || (method==='POST' && ['auth/login','auth/logout','auth/change-password','admin/users'].includes(p)) || (method==='PATCH' && /^admin\/users\/[a-f0-9]{24}$/i.test(p)) || (method==='POST' && /^admin\/users\/[a-f0-9]{24}\/reset-password$/i.test(p));
}
export function validOrigin(origin:string|null, requestUrl:string, site:string|null) {
  if(site==='cross-site') return false;
  try { const expected = new URL(process.env.ROBOLAB_PUBLIC_ORIGIN || requestUrl).origin; return origin === expected; } catch { return false; }
}
export async function upstream(path:string, cookie:string, method='GET', body?:string, origin?:string) {
  return fetch(backendOrigin()+'/api/v1/robolab/'+path,{method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/json','X-RoboLab-Request':'1',...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body});
}
export async function getUser(cookie:string) {
  if(!cookie)return null;
  const r=await upstream('auth/me',cookie); if(r.status===401)return null; if(!r.ok)throw Error('API xác thực chưa sẵn sàng.');
  const u=(await r.json()).data;
  if(!u||!u.active||!['admin','student'].includes(u.role)||typeof u.mustChangePassword!=='boolean')return null;
  return u as {role:'admin'|'student';mustChangePassword:boolean};
}
