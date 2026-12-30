import {scopedKeyV61C} from '../auth/session-v61c.js';
const DB='robolab-step-v1',STORE='assets';
function open(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(scopedKeyV61C(DB),1);
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
export async function saveStepAsset(asset){
 const db=await open();
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(asset);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Lưu STEP thất bại.'));
 });}finally{db.close();}
}
export async function loadStepAssets(){
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const req=db.transaction(STORE,'readonly').objectStore(STORE).getAll();
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });}finally{db.close();}
}
export async function deleteStepAsset(id){
 const db=await open();
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Xóa STEP thất bại.'));
 });}finally{db.close();}
}
export async function saveStepAssets(assets){
 const db=await open();
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,'readwrite');for(const asset of assets)tx.objectStore(STORE).put(asset);
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Lưu dự án thất bại.'));
 });}finally{db.close();}
}
