/* Local-only STEP import. One worker per file, with a timeout. */
export async function importStep(file){
 if(!file||!/\.(step|stp)$/i.test(file.name))throw new Error('Chỉ hỗ trợ file STEP hoặc STP.');
 if(!file.size||file.size>20*1024*1024)throw new Error('File phải có dung lượng từ 1 byte đến 20 MB.');
 const buffer=await file.arrayBuffer();
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./step-worker.js',import.meta.url));
  let timer;
  const finish=(error,result)=>{clearTimeout(timer);worker.terminate();error?reject(error):resolve(result);};
  timer=setTimeout(()=>finish(new Error('Quá thời gian xử lý STEP (60 giây).')),60000);
  worker.onmessage=({data})=>data.ok?finish(null,data):finish(new Error(data.error));
  worker.onerror=()=>finish(new Error('Không khởi tạo được OCCT Worker. Kiểm tra thư mục vendor/occt và Console.'));
  worker.onmessageerror=()=>finish(new Error('Không nhận được dữ liệu hình học.'));
  worker.postMessage({buffer},[buffer]);
 });
}