import {resolveIdentity,scopedKeyFor} from './role-policy-v61c.js';
let identity;
try{identity=await resolveIdentity();}catch(e){document.documentElement.dataset.robolabRole='denied';const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#f3f7fc;color:#16334e;display:grid;place-content:center;text-align:center;padding:24px';const p=document.createElement('p');p.textContent='Phiên RoboLab chưa sẵn sàng. Vui lòng đăng nhập lại.';const a=document.createElement('a');a.href='/robolab';a.target='_top';a.textContent='Về trang đăng nhập';host.append(p,a);document.body.append(host);throw e;}
document.documentElement.dataset.robolabRole=identity.role;
export const adaptiveIdentityV621=identity;
export const canAuthorV61C=identity.role==='admin';
export const scopedKeyV61C=key=>scopedKeyFor(identity,key);
export function assertAuthorV61C(){if(!canAuthorV61C)throw Error('Chỉ Admin được quản lý bài giảng.');}
