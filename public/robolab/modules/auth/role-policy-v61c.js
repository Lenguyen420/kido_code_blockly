// V6.1C: identity comes only from the authenticated same-origin API.
export function validateIdentity(raw){const u=raw?.data;if(!u||!['admin','student'].includes(u.role)||u.active!==true||u.mustChangePassword!==false||typeof u.id!=='string'||! /^[a-f0-9]{24}$/i.test(u.id))throw Error('Phiên RoboLab không hợp lệ.');return Object.freeze({id:u.id,role:u.role});}
export function scopedKeyFor(u,key){return u.role==='student'?`${key}:student:${u.id}`:key;}
export async function resolveIdentity(fetcher=fetch){const r=await fetcher('/api/robolab-auth/auth/me',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Không xác thực được phiên RoboLab.');return validateIdentity(await r.json());}
