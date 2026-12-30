import {scopedKeyV61C} from '../auth/session-v61c.js';
import {isGeometry,geometryParams} from './primitives.js';
import {validateMesh} from './boolean.js';
export const LIBRARY_LIMIT=100;
export function newLibraryId(){return 'custom-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}
export function validateLibraryModel(a){
 if(!a||typeof a.id!=='string'||!/^custom-[a-f0-9]{32}$/.test(a.id)||typeof a.name!=='string'||!a.name.trim()||a.name.trim().length>80||typeof a.description!=='string'||a.description.length>300||!isGeometry(a.type))throw Error('Mẫu linh kiện không hợp lệ.');
 return {id:a.id,name:a.name.trim(),description:a.description.trim(),type:a.type,geometry:geometryParams(a.type,a.geometry),...(a.booleanMesh!==undefined?{booleanMesh:validateMesh(a.booleanMesh).slice()}:{})};
}
let dbPromise;
function db(){return dbPromise??=new Promise((resolve,reject)=>{
 const req=indexedDB.open(scopedKeyV61C('robolab-custom-library-v1'),1);
 req.onupgradeneeded=()=>req.result.createObjectStore('models',{keyPath:'id'});
 req.onsuccess=()=>{const d=req.result;d.onversionchange=()=>{d.close();dbPromise=null};resolve(d)};
 req.onerror=()=>{dbPromise=null;reject(req.error)};
 req.onblocked=()=>{dbPromise=null;reject(Error('Thư viện đang bị khóa bởi tab khác.'))};
});}
export async function loadLibrary(){const d=await db();return new Promise((resolve,reject)=>{const req=d.transaction('models').objectStore('models').getAll();req.onsuccess=()=>{try{resolve(req.result.map(validateLibraryModel))}catch(e){reject(e)}};req.onerror=()=>reject(req.error)})}
export async function writeLibrary(models,remove=[]){
 const clean=models.map(validateLibraryModel),d=await db();
 return new Promise((resolve,reject)=>{const tx=d.transaction('models','readwrite'),s=tx.objectStore('models');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Không lưu được thư viện.'));tx.onerror=()=>reject(tx.error);for(const id of remove)s.delete(id);for(const a of clean)s.put(a);});
}
export function parseLibrary(raw){if(!raw||raw.format!=='robolab-custom-library-v1'||!Array.isArray(raw.models)||raw.models.length>LIBRARY_LIMIT)throw Error('File thư viện không hợp lệ.');const models=raw.models.map(validateLibraryModel);if(new Set(models.map(a=>a.id)).size!==models.length)throw Error('Trùng ID mẫu.');return models;}
