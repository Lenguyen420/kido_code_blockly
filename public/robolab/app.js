// ADAPTIVE_UI_V621
import {adaptiveTabV621,adaptiveGuidedV621} from './robolab-adaptive-v621.js';
import * as cloudV62B from './modules/lessons/cloud-v62b.js';
// ROLE_V61C
import {canAuthorV61C,scopedKeyV61C,assertAuthorV61C} from './modules/auth/session-v61c.js';
import {progress as progressAssemblyV59C,place as placeAssemblyV59C,rewind as rewindAssemblyV59C,projectFor as assemblyProjectV59C} from './modules/lessons/auto-assembly-v59c.js';
import {createPlan as createAssemblyV59B,validatePlan as validateAssemblyV59B,stagePlan as stageAssemblyV59B} from './modules/lessons/assembly-v59b.js';
import {MAX_BYTES as MASTER_MAX_V59A,validateMaster as validateMasterV59A,captureMaster as captureMasterV59A,projectPack as masterProjectPackV59A,readMaster as readMasterV59A,writeMaster as writeMasterV59A,deleteMaster as deleteMasterV59A} from './modules/lessons/master-v59a.js';
import {guidancePlan} from './modules/lessons/visual-v58.js';
import {simLabels,validateSim,describeSim,makeEvidence,observe} from './modules/lessons/simulation-v57.js';
import {validateCodeRule,runCodeRule,describeCode,codePinName} from './modules/lessons/code-v56.js';
import {labels as smartLabels,inventorySmart,makeSmart,describeSmart,smartWarnings,checkSmartStep} from './modules/lessons/smart-v55.js';
import {mechanicalKinds,mechanicalLabels,describeMechanical} from './modules/lessons/mechanical-v54b.js';
import {describeAdvanced} from './modules/lessons/advanced-v54a.js';
import {validateCapture,validateCaptureSteps,captureFrom,checkCapture,captureResult,captureProgress} from './modules/lessons/capture-v53.js?v=57';
import {wiringRequired,checkLedWiring,reconcileWiring,advanceWiring} from './modules/lessons/wiring-v52.js';
import {requiredAt as componentRequired,missingAt as componentMissing,reconcile as reconcileComponents} from './modules/lessons/validation-v51.js';
import {frontier as guideFrontier,allowed as guideAllowed,truncateDone as guideTruncate} from './modules/lessons/guided-v4.js';
import {createLessonWizard} from './modules/lessons/wizard.js?v=57';
import {LESSONS,LEVELS,EMPTY_SKETCH,getLesson,validateLesson,filterLessons,inventory,guideChange,lessonHint,allLessons,activeLesson,validateCustom,setCustomLessons,getCustomLessons,parseLessonPack,CUSTOM_TYPES,validateLessonProject,studentLessonPack,teacherLessonPack} from './modules/lessons/catalog.js?v=57';
import * as T from 'three';
import {defaultArena,validateArena,lineArena,trackPoints,irSurface,mazePlan,mazeCommand,validateRobot,integrateRobot,sweepRobot,footprintBlocked,forwardClearance,stuckTime} from './modules/simulation/robot.js';
import {validateDrives,driveTarget,jointCommand} from './modules/simulation/drives.js';
import {powered,motorChannels,motorState,servoState,echoDuration} from './modules/simulation/devices.js';
import {PWM_PINS,outputValue,resolveNets,readNet,ledDuty} from './modules/simulation/signals.js';
import {compileSketch,createRuntime} from './modules/simulation/arduino.js';
import {collectExport,exportSTL,exportOBJ,exportGLB} from './modules/geometry/exporters.js';
import {loadLibrary,writeLibrary,validateLibraryModel,newLibraryId,parseLibrary,LIBRARY_LIMIT} from './modules/geometry/library.js';
import {booleanMesh,validateMesh,meshModel} from './modules/geometry/boolean.js';
import {SHAPES,isGeometry,geometryParams,makeGeometryModel} from './modules/geometry/primitives.js';
import {validateMotion,applyMotion} from './modules/assembly/motion-joints.js';
import {pose,writePose,moveComponent,component,validateJoints} from './modules/assembly/fixed-joints.js';
import {importStep} from './modules/step/step-importer.js';
import {makeStepModel,createStepThumbnail,DEFAULT_STEP_COLOR} from './modules/step/step-model.js?v=3';
import {saveStepAsset,loadStepAssets,deleteStepAsset,saveStepAssets} from './modules/step/step-storage.js?v=4';
const stepAssets=new Map();
let stepBusy=false, managedAssetId=null;
const newStepId=()=> 'step-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function registerStep(asset){
 stepAssets.set(asset.id,asset);
 // Names are rendered in legacy innerHTML, so escape all markup.
 const safe=String(asset.name).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const d={id:asset.id,name:safe,short:asset.size.map(n=>Number(n.toFixed(2))).join(' × ')+' cm',cat:'Mô hình nhập',desc:'Mô hình CAD nhập từ máy, không có chân điện mặc định.',pins:[]};
 const prior=CATALOG.findIndex(x=>x.id===asset.id);if(prior>=0)CATALOG[prior]=d;else CATALOG.push(d);defs[asset.id]=d;
 // Small generic thumbnail; does not resize or disturb the live renderer.
 thumbs[asset.id]='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="150" height="100"><rect width="150" height="100" fill="#26393e"/><path d="M30 38L75 17L120 38L75 62Z M30 38V72L75 92V62 M75 92L120 72V38" fill="#90aab6" stroke="#d8e8ef"/><text x="75" y="54" text-anchor="middle" fill="#20353b" font-size="12">STEP</text></svg>');
}
function assetUsage(id){
 return state.parts.filter(p=>p.type===id).length;
}
function openAssetManager(id){
 const asset=stepAssets.get(id);if(!asset||stepBusy)return;
 managedAssetId=id;
 $('assetName').value=asset.name;
 $('assetDetails').textContent=asset.size.map(n=>Number(n.toFixed(3))).join(' × ')+' cm · '+asset.triangles.toLocaleString()+' tam giác · '+((asset.original?.size||0)/1024).toFixed(1)+' KB';
 $('assetUsage').textContent=assetUsage(id)?'Đang dùng trong '+assetUsage(id)+' linh kiện trên bàn. Xóa các linh kiện này trước.':'Không có linh kiện nào trên bàn sử dụng mô hình này.';
 $('assetDelete').disabled=assetUsage(id)>0;
 $('assetDownload').disabled=!(asset.original instanceof Blob);
 $('assetMessage').textContent='';
 $('assetDialog').showModal();
}
function downloadBlob(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function manageAsset(action){
 if(stepBusy)return;
 const asset=stepAssets.get(managedAssetId);if(!asset)return;
 const msg=$('assetMessage');
 if(action==='download'){if(asset.original instanceof Blob)downloadBlob(asset.original,asset.original.name||asset.name);return;}
 if(action==='rename'){
  const name=$('assetName').value.trim();if(!name||name.length>120){msg.textContent='Tên phải có từ 1 đến 120 ký tự.';return;}
  stepBusy=true;try{
   const updated={...asset,name};await saveStepAsset(updated);stepAssets.set(asset.id,updated);
   const safe=name.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
   defs[asset.id].name=safe;renderCatalog();updateUI();msg.textContent='Đã đổi tên mô hình.';notify('Đã đổi tên mô hình.');
  }catch(e){msg.textContent=e.message;}finally{stepBusy=false;}return;
 }
 if(action==='delete'){
  if(assetUsage(asset.id)){msg.textContent='Mô hình đang được sử dụng.';return;}
  if(!confirm('Xóa mô hình khỏi thư viện? Lịch sử Undo/Redo sẽ được đặt lại để tránh tham chiếu bị mất.'))return;
  stepBusy=true;try{
   await deleteStepAsset(asset.id);stepAssets.delete(asset.id);delete defs[asset.id];delete thumbs[asset.id];const i=CATALOG.findIndex(d=>d.id===asset.id);if(i>=0)CATALOG.splice(i,1);
   history=[];future=[];renderCatalog();updateUI();autoSave();$('assetDialog').close();notify('Đã xóa mô hình khỏi thư viện.');
  }catch(e){msg.textContent=e.message;}finally{stepBusy=false;}
 }
}
function refreshStepThumbnail(asset){
 try{thumbs[asset.id]=createStepThumbnail(asset);}catch(e){console.warn('STEP thumbnail:',e);}
}
async function handleStep(file){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');
 if(stepBusy)return;stepBusy=true;
 const btn=$('stepFile'),status=$('stepStatus');btn.disabled=true;$('importStep').classList.add('busy');status.textContent='Đang đọc '+file.name+'…';
 try{
  const result=await importStep(file);
  const asset={id:newStepId(),name:file.name,meshes:result.meshes,original:file,triangles:result.triangles};
  const preview=makeStepModel(asset);asset.size=preview.size.toArray();preview.g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
  await saveStepAsset(asset);registerStep(asset);refreshStepThumbnail(asset);if(mode!=='build')setMode('build');filter='Mô hình nhập';renderCategories();renderCatalog();addPart(asset.id,0,0);
  status.textContent='Đã nhập thành công: '+file.name;
 }catch(e){status.textContent='Lỗi: '+e.message;notify(e.message);console.error(e);}
 finally{stepBusy=false;btn.disabled=false;btn.value='';$('importStep').classList.remove('busy');}
}
import {OrbitControls} from './vendor/OrbitControls.js';
import {SoftwareRenderer} from './software.js';
const $=id=>document.getElementById(id);
const DEFAULT_CODE='// Arduino · LED nhấp nháy\nvoid setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(1000);\n  digitalWrite(13, LOW);\n  delay(1000);\n}';
const CATALOG=[
{id:'uno',name:'Arduino Uno',short:'Uno R3 · 5V',cat:'Vi điều khiển',desc:'Bo mạch học tập ATmega328P, chân GPIO số và nguồn 5 V.',pins:[]},
{id:'bread',name:'Breadboard',short:'Bản thử 14 cột',cat:'Mạch điện',desc:'Các nhóm 5 lỗ cùng cột được nối nội bộ; các thanh nguồn chạy dọc.',pins:[]},
{id:'led',name:'LED đỏ',short:'5 mm · 2 chân',cat:'Mạch điện',desc:'LED phân cực. Dùng điện trở hạn dòng nối tiếp với anode.',pins:['A','K']},
{id:'resistor',name:'Điện trở',short:'220 Ω',cat:'Mạch điện',desc:'Điện trở 220 Ω hạn dòng cho LED.',pins:['1','2']},
{id:'battery',name:'Hộp pin',short:'Nguồn 6 V',cat:'Mạch điện',desc:'Nguồn DC minh họa 6 V. Không nối trực tiếp vào chân 5 V của Arduino.',pins:['+','-']},
{id:'button',name:'Nút nhấn',short:'Momentary',cat:'Mạch điện',desc:'Công tắc nhấn, hai chân nối khi được bật trong bảng chi tiết.',pins:['1','2']},
{id:'ir',name:'IR dò đường 5 kênh',short:'Phản xạ · 5V',cat:'Cảm biến',desc:'Cảm biến phản xạ lý tưởng hướng xuống mặt sân, HIGH khi gặp vạch đen. VCC, GND và 5 ngõ ra số S1–S5.',pins:['VCC','GND','S1','S2','S3','S4','S5']},
{id:'sensor',name:'HC-SR04',short:'Siêu âm · 5V',cat:'Cảm biến',desc:'Cảm biến khoảng cách siêu âm. Hình học và chân được minh họa; chưa mô phỏng echo.',pins:['VCC','TRIG','ECHO','GND']},
{id:'servo',name:'Servo SG90',short:'180°',cat:'Động cơ',desc:'Servo 3 chân tín hiệu, nguồn và GND. Hành vi PWM chưa được hỗ trợ đầy đủ.',pins:['SIG','VCC','GND']},
{id:'motor',name:'Motor DC TT',short:'Motor giảm tốc',cat:'Động cơ',desc:'Motor DC 2 chân. Sử dụng driver thích hợp, không cấp trực tiếp từ GPIO.',pins:['+','-']},
{id:'driver',name:'L298N',short:'Driver 2 kênh',cat:'Động cơ',desc:'Mô hình driver 2 kênh. Bản thử nghiệm chưa thực thi đầy đủ logic driver.',pins:['VIN','GND','ENA','IN1','IN2','IN3','IN4','ENB','OUT1','OUT2','OUT3','OUT4']},
{id:'wheel',name:'Bánh xe',short:'65 mm',cat:'Cơ khí',desc:'Bánh xe minh họa dành cho mô hình xe 2WD.',pins:[]},
{id:'chassis',name:'Khung xe 2WD',short:'Acrylic',cat:'Cơ khí',desc:'Tấm khung minh họa để gắn linh kiện và thao tác lắp ráp.',pins:[]}
];
for(const [id,d] of Object.entries(SHAPES))CATALOG.push({id,name:d.name,short:'Khối tùy chỉnh · cm',cat:'Thiết kế 3D',desc:'Khối hình học có thể chỉnh kích thước và màu trực tiếp.',pins:[]});
const defs=Object.fromEntries(CATALOG.map(c=>[c.id,c]));
const palette=['#e75353','#2d4050','#eab650','#559fe5','#5bc894','#b783e3'];
let state={title:'Arduino · Đèn nhấp nháy',template:'blink',parts:[],wires:[],code:DEFAULT_CODE};let selected=null, pendingPin=null, wireColor=palette[0],mode='build',tool='select',filter='Tất cả',tab='serial',running=false, timer=null, signals={},history=[],future=[],nextId=1,changed=false,toastTimer,drag=null,hitStart=null,suppressClick=false,selectedView='iso',testObjects=[],trackObjects=[],pressed=new Set(),robotSpeed=0,robotAngle=0,robotPosition=new T.Vector3();
const modelMap=new Map(),pinMap=new Map(),thumbs={};
let renderer,scene,camera,controls,partsRoot,wiresRoot,assembly,selectionBox,ground,grid,raycaster=new T.Raycaster(),pointer=new T.Vector2(),clock=new T.Clock();
const mat=(color,roughness=.48,metalness=.02)=>new T.MeshStandardMaterial({color,roughness,metalness});
const M={pcb:mat('#176d98'),black:mat('#252c34'),dark:mat('#101a20'),silver:mat('#c0cbd0',.32,.7),gold:mat('#d4ae65',.35,.55),white:mat('#e2e3db'),red:mat('#bc3237'),yellow:mat('#f6bf43'),green:mat('#247e63'),acrylic:mat('#4d6673',.25,.15)};
const unitBox=new T.BoxGeometry(1,1,1);
function meshBox(g,w,h,d,x,y,z,m){const o=new T.Mesh(unitBox,m);o.scale.set(w,h,d);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o}
function cyl(g,rt,rb,h,x,y,z,m,segments=24){const o=new T.Mesh(new T.CylinderGeometry(rt,rb,h,segments),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o}
function ring(g,outer,inner,x,y,z,m){const o=new T.Mesh(new T.RingGeometry(inner,outer,28),m);o.rotation.x=-Math.PI/2;o.position.set(x,y,z);g.add(o);return o}
function textLabel(g,label,x,y,z,w,h,color='#edf2e5',bg=null){const cv=document.createElement('canvas');cv.width=512;cv.height=128;const c=cv.getContext('2d');if(bg){c.fillStyle=bg;c.fillRect(0,0,512,128)}c.font='bold 72px Arial';c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(label,256,64);const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));o.rotation.x=-Math.PI/2;o.position.set(x,y,z);g.add(o);return o}
function pin(g,n,x,y,z,color='#dbb96b'){const o=new T.Mesh(new T.SphereGeometry(.095,10,8),mat(color,.32,.4));o.position.set(x,y,z);o.userData.pinName=n;o.userData.baseColor=color;g.add(o);return o}
function makeModel(type,partData){if(isGeometry(type))return partData?.booleanMesh?meshModel(partData.booleanMesh,geometryParams(type,partData.geometry).color):makeGeometryModel(type,partData?.geometry);if(stepAssets.has(type))return makeStepModel(stepAssets.get(type),partData?.stepColor);const g=new T.Group();let extras={};
 if(type==='uno'){
  meshBox(g,6.75,.22,5.3,0,.12,0,M.pcb);for(const x of [-2.98,2.98])for(const z of [-2.25,2.25]){cyl(g,.17,.17,.03,x,.25,z,M.gold,20);cyl(g,.105,.105,.04,x,.28,z,M.dark,20)}
  meshBox(g,1.35,.82,1.25,-2.9,.64,-1.16,M.silver);meshBox(g,.06,.46,.84,-3.59,.64,-1.16,M.dark);meshBox(g,1.25,.8,.9,-2.87,.62,1.38,M.black);cyl(g,.26,.26,.72,-3.3,.62,1.38,M.dark).rotation.z=Math.PI/2;
  meshBox(g,2.25,.35,.91,.52,.43,.34,M.black);for(let i=0;i<14;i++){for(const z of [-.2,.9])meshBox(g,.09,.08,.25,-.42+i*.145,.32,z,M.silver)}textLabel(g,'ATMEGA',.52,.62,.34,1.2,.25,'#b1bfc5');
  meshBox(g,.82,.24,.85,-.64,.35,-.82,M.black);for(let i=0;i<10;i++)meshBox(g,.09,.05,.17,-1.04+i*.09,.3,-1.33,M.silver);
  meshBox(g,.52,.12,.85,-1.7,.32,.25,M.silver);cyl(g,.26,.26,.53,-1.5,.49,1.48,M.silver);cyl(g,.21,.21,.43,-.95,.45,1.44,M.silver);
  meshBox(g,5.75,.44,.42,0,.45,-2.28,M.black);for(let i=0;i<14;i++){const x=-2.58+i*.395;meshBox(g,.17,.035,.17,x,.69,-2.28,M.dark);pin(g,'D'+i,x,.76,-2.28)}
  meshBox(g,3.25,.43,.42,-.91,.45,2.28,M.black);['VIN','GND','5V','3V3','RESET','GND2'].forEach((n,i)=>pin(g,n,-2.12+i*.45,.76,2.28,n.includes('GND')?'#94acb7':'#e0bb66'));
  meshBox(g,2.25,.43,.42,1.82,.45,2.28,M.black);for(let i=0;i<6;i++)pin(g,'A'+i,.78+i*.39,.76,2.28);
  for(let j=0;j<4;j++)meshBox(g,.17,.08,.075,1.8+j*.3,.28,-.85,M.gold);meshBox(g,.46,.2,.45,-1.93,.37,-1.96,M.silver);meshBox(g,.28,.11,.26,-1.93,.51,-1.96,M.red);textLabel(g,'UNO',1.82,.245,-1.32,1.4,.37);textLabel(g,'ARDUINO',1.67,.245,-.62,1.9,.32);textLabel(g,'DIGITAL  PWM',.3,.25,-1.88,2.7,.24);textLabel(g,'POWER',-1.0,.25,1.91,1.5,.25);textLabel(g,'ANALOG',1.8,.25,1.91,1.6,.25);for(let i=0;i<7;i++){meshBox(g,.14,.08,.23,2.35+i*.11,.29,.72,M.black)}
 }else if(type==='bread'){
  meshBox(g,8.35,.34,4.9,0,.18,0, M.white);meshBox(g,8.05,.09,.13,0,.38,0,mat('#a3a6a3'));for(let i=0;i<14;i++){let x=-3.40+i*.52;for(let j=0;j<10;j++){const z=j<5?-.35-j*.31:.35+(j-5)*.31;meshBox(g,.12,.034,.12,x,.36,z,M.dark);pin(g,String.fromCharCode(97+j)+(i+1),x,.405,z,'#788b8d')}for(const [n,z] of [['P+',-2.03],['P-',-1.8],['N+',1.8],['N-',2.03]]){meshBox(g,.11,.03,.11,x,.36,z,M.dark);pin(g,n+(i+1),x,.405,z,n.includes('+')?'#c05b56':'#5387bb')}}
  meshBox(g,7.45,.007,.045,0,.358,-2.27,M.red);meshBox(g,7.45,.007,.045,0,.358,-1.61,M.pcb);meshBox(g,7.45,.007,.045,0,.358,1.61,M.red);meshBox(g,7.45,.007,.045,0,.358,2.27,M.pcb);textLabel(g,'+  –',-3.87,.365,2.0,.45,.24,'#66757b')
 }else if(type==='led'){
  const ledmat=new T.MeshStandardMaterial({color:'#af2537',roughness:.19,metalness:0,emissive:'#ff3322',emissiveIntensity:0});cyl(g,.33,.33,.12,0,.60,0,ledmat);cyl(g,.24,.27,.48,0,.89,0,ledmat);const cap=new T.Mesh(new T.SphereGeometry(.24,24,12,0,Math.PI*2,0,Math.PI/2),ledmat);cap.position.set(0,1.13,0);g.add(cap);for(const [n,x] of [['A',-.24],['K',.24]]){cyl(g,.043,.043,.48,x,.28,0,M.silver,12);pin(g,n,x,.045,0)}extras.ledmat=ledmat;
 }else if(type==='resistor'){
  const body=cyl(g,.19,.19,1.13,0,.25,0,mat('#d8c49a'));body.rotation.z=Math.PI/2;for(const [x,color] of [[-.38,'#bf4d37'],[-.16,'#b84529'],[.13,'#4e342d'],[.40,'#aa924d']]){cyl(g,.195,.195,.085,x,.25,0,mat(color)).rotation.z=Math.PI/2}
  for(const [n,x,dir] of [['1',-1.1,-1],['2',1.1,1]]){meshBox(g,.56,.065,.065,dir*.83,.25,0,M.silver);cyl(g,.034,.034,.19,x,.155,0,M.silver,12);pin(g,n,x,.04,0)}
 }else if(type==='battery'){
  meshBox(g,3.6,.68,2.65,0,.37,0,M.black);for(const z of [-.62,.62]){let bat=cyl(g,.52,.52,3.3,0,.91,z,mat('#5d907b'));bat.rotation.z=Math.PI/2;cyl(g,.33,.33,.14,1.67,.91,z,M.silver).rotation.z=Math.PI/2;textLabel(g,'3V',0,1.438,z,1.1,.28)}
  pin(g,'+',1.95,.5,-.55,'#ef7c64');pin(g,'-',1.95,.5,.55,'#8ba0ac');
 }else if(type==='button'){
  meshBox(g,1,.3,1,0,.16,0,M.silver);meshBox(g,.78,.22,.78,0,.4,0,M.black);extras.buttonCap=cyl(g,.24,.24,.28,0,partData?.closed ? .55 : .65,0,M.dark);for(const [n,x] of [['1',-.65],['2',.65]]){meshBox(g,.4,.055,.12,x,.08,0,M.silver);pin(g,n,x,.1,0)}
 }else if(type==='ir'){
 meshBox(g,6.7,.16,1.15,0,.1,0,M.green);for(let i=0;i<5;i++){const x=(i-2)*1.5;meshBox(g,.45,.18,.45,x,-.08,0,M.black);cyl(g,.12,.12,.12,x-.12,-.22,0,M.silver);cyl(g,.12,.12,.12,x+.12,-.22,0,M.dark);}
 ['VCC','GND','S1','S2','S3','S4','S5'].forEach((n,i)=>pin(g,n,-1.5+i*.5,.32,.4));textLabel(g,'IR 5CH',0,.19,-.26,1.6,.25);
 }else if(type==='sensor'){
  meshBox(g,4.2,.17,2.0,0,.12,0,M.pcb);for(const x of [-1.12,1.12]){cyl(g,.83,.83,.63,x,.51,-.13,M.silver);cyl(g,.66,.66,.045,x,.85,-.13,M.dark);cyl(g,.52,.52,.047,x,.88,-.13,mat('#616e72'));for(let i=0;i<6;i++)meshBox(g,.055,.017,.8,x-.29+i*.115,.914,-.13,M.dark)}
  meshBox(g,1.7,.18,.22,0,.22,.81,M.black);['VCC','TRIG','ECHO','GND'].forEach((n,i)=>pin(g,n,-.6+i*.4,.39,.81));textLabel(g,'HC-SR04',0,.217,.62,1.65,.3)
 }else if(type==='servo'){
  meshBox(g,2.34,1.85,1.24,0,.95,0,mat('#2860b5'));meshBox(g,3.25,.16,.62,0,.74,0,M.pcb);cyl(g,.49,.49,.17,-.49,1.94,0,M.silver);const pivot=new T.Group();pivot.position.set(-.49,2.1,0);g.add(pivot);meshBox(pivot,2.1,.14,.33,.65,0,0,M.white);extras.servoPivot=pivot;let arm=pivot;textLabel(g,'SG90',.25,1.9,0,1.2,.35);['SIG','VCC','GND'].forEach((n,i)=>pin(g,n,1.26,.4,-.3+i*.3));extras.arm=arm;
 }else if(type==='motor'){
  meshBox(g,3.17,1.66,1.86,0,.86,0,M.yellow);meshBox(g,1.2,1.6,1.79,-1.66,.86,0,M.black);cyl(g,.83,.83,1.4,-2.12,.9,0,M.silver).rotation.z=Math.PI/2;const shaft=cyl(g,.22,.22,.65,1.9,.85,0,M.white);shaft.rotation.z=Math.PI/2;pin(g,'+',-2.55,.8,-.5,'#e57a61');pin(g,'-',-2.55,.8,.5,'#8ca0ac');extras.shaft=shaft;const rotor=new T.Group();rotor.position.set(2.24,.85,0);g.add(rotor);meshBox(rotor,.08,.5,.07,0,0,0,M.dark);extras.rotor=rotor;
 }else if(type==='driver'){
  meshBox(g,4.15,.23,4.05,0,.14,0,M.red);meshBox(g,1.35,.61,1.7,.2,.53,-.2,M.black);for(let i=0;i<6;i++)meshBox(g,.13,.76,1.72,-.38+i*.23,.86,-.2,M.silver);for(const x of [-1.65,1.65])meshBox(g,.66,.66,3.2,x,.49,0,M.green);for(const [i,n] of ['OUT1','OUT2','OUT3','OUT4'].entries())pin(g,n,i<2?-1.65:1.65,.86,-.95+(i%2)*1.9);for(const [i,n] of ['VIN','GND','ENA','IN1','IN2','IN3','IN4','ENB'].entries())pin(g,n,-1.5+i*.43,.49,1.8);cyl(g,.32,.32,.75,.95,.61,-1.25,M.silver);cyl(g,.31,.31,.61,.25,.54,-1.3,M.silver);textLabel(g,'L298N',0,.26,1.25,1.7,.4);
 }else if(type==='wheel'){
  const wheel=new T.Group();const tire=cyl(wheel,1.62,1.62,.7,0,1.65,0,M.dark,40);tire.rotation.z=Math.PI/2;for(const x of [-.37,.37]){cyl(wheel,1.1,1.1,.08,x,1.65,0,M.yellow,36).rotation.z=Math.PI/2;cyl(wheel,.34,.34,.12,x>0?x+.07:x-.07,1.65,0,M.silver).rotation.z=Math.PI/2}
  for(let i=0;i<28;i++){let a=i*Math.PI*2/28;let tread=meshBox(wheel,.72,.1,.16,0,1.65+1.59*Math.cos(a),1.59*Math.sin(a),mat('#394247'));tread.rotation.x=a}g.add(wheel);extras.wheel=wheel;
 }else if(type==='chassis'){
  meshBox(g,9.15,.25,7.8,0,.2,0,M.acrylic);for(const x of [-3.7,3.7])for(const z of [-3.1,3.1]){ring(g,.22,.11,x,.335,z,M.silver);cyl(g,.10,.10,.02,x,.34,z,M.dark)}
  for(const x of [-3.05,3.05])for(const z of [-2.3,-1.8,-1.3,1.3,1.8,2.3])meshBox(g,.46,.02,.15,x,.34,z,M.dark);textLabel(g,'ROBO  /  2WD',0,.34,3.06,3.8,.48);
 }
 return {g,extras};
}
function init3D(){
 scene=new T.Scene();scene.background=new T.Color('#20353b');scene.fog=new T.Fog('#20353b',75,145);
 try{renderer=new T.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true})}catch{renderer=new SoftwareRenderer();$('footerMessage').textContent='Chế độ đồ họa tương thích'}renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.26;$('canvasHost').appendChild(renderer.domElement);
 camera=new T.PerspectiveCamera(43,1,.1,160);camera.position.set(15,20,22);controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.minDistance=7;controls.maxDistance=72;controls.maxPolarAngle=Math.PI/2.04;controls.target.set(0,.2,0);
 scene.add(new T.HemisphereLight('#e1f5ef','#4f6c70',2.3));const light=new T.DirectionalLight('#fff1ca',3.25);light.position.set(-9,19,7);light.castShadow=true;light.shadow.mapSize.set(1024,1024);Object.assign(light.shadow.camera,{left:-21,right:21,top:21,bottom:-21,near:.5,far:60});light.shadow.bias=-.0004;scene.add(light);
 const fill=new T.DirectionalLight('#6bc5cf',1.0);fill.position.set(12,8,-12);scene.add(fill);
 ground=new T.Mesh(new T.PlaneGeometry(180,180),mat('#344a50',.9));ground.rotation.x=-Math.PI/2;ground.position.y=-.045;ground.receiveShadow=true;scene.add(ground);
 grid=new T.GridHelper(70,70,'#80978c','#54706e');grid.position.y=-.037;grid.material.opacity=.55;grid.material.transparent=true;scene.add(grid);
 assembly=new T.Group();partsRoot=new T.Group();wiresRoot=new T.Group();assembly.add(partsRoot,wiresRoot);scene.add(assembly);
 generateThumbs();resize();new ResizeObserver(resize).observe($('canvasHost'));controls.update();renderer.domElement.addEventListener('pointerdown',onDown,true);renderer.domElement.addEventListener('pointermove',onMove,true);renderer.domElement.addEventListener('pointerup',onUp,true);renderer.domElement.addEventListener('pointercancel',()=>{drag=null;controls.enabled=true});renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());renderer.domElement.addEventListener('pointerleave',()=>{if(!drag)renderer.domElement.style.cursor='default'});
 $('canvasHost').addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'});$('canvasHost').addEventListener('drop',e=>{e.preventDefault();const type=e.dataTransfer.getData('text/plain');if(Object.hasOwn(defs,type)||customLibrary.has(type)){const p=planePoint(e,0);addPart(type,p?.x,p?.z)}});
 requestAnimationFrame(frame);
}
function generateThumbs(){const ts=new T.Scene();ts.background=new T.Color('#26393e');ts.add(new T.HemisphereLight('#f0f8ff','#57716b',3),new T.AmbientLight('#fff',.2));let l=new T.DirectionalLight('#fff6da',3);l.position.set(-4,8,6);ts.add(l);let c=new T.PerspectiveCamera(38,1.5,.01,100);renderer.setSize(150,100,false);for(const def of CATALOG){let {g}=makeModel(def.id);ts.add(g);const b=new T.Box3().setFromObject(g), ctr=b.getCenter(new T.Vector3()), s=b.getSize(new T.Vector3());const max=Math.max(s.x,s.y,s.z);c.position.copy(ctr).add(new T.Vector3(max*.87,max*.95,max*1.1));c.lookAt(ctr);renderer.render(ts,c);thumbs[def.id]=renderer.domElement.toDataURL('image/png');ts.remove(g);if(isGeometry(def.id))g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})}}
function resize(){const host=$('canvasHost');const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}
function pid(){return 'p'+nextId++}
function part(type,x,z,y=0,r=0){return{id:pid(),type,x,z,y,r,closed:false,...(isGeometry(type)?{geometry:geometryParams(type)}:{})}}
function template(name,lesson=null){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');stop(false);sensorDistances.clear();history=[];future=[];nextId=1;state={title:'',template:name,parts:[],wires:[],code:DEFAULT_CODE};robotPosition.set(0,0,0);robotAngle=0;
 if(name==='blink'){state.title='Arduino · Đèn nhấp nháy';const u=part('uno',-4.6,.2),b=part('bread',3.45,.2),r=part('resistor',2.0,-.85,.39),led=part('led',4.25,-.8,.39);state.parts=[u,b,r,led];state.wires=[{id:'w1',a:u.id+':D13',b:r.id+':1',color:'#e75353'},{id:'w2',a:r.id+':2',b:led.id+':A',color:'#eab650'},{id:'w3',a:led.id+':K',b:u.id+':GND',color:'#30404c'}];selected=u.id}
 else if(name==='robot'||name==='lineRobot'){
 state.title='Robot V5 · Xe tự tránh vật cản';
 const ch=part('chassis',0,0,.95),u=part('uno',-1,-.8,1.28),a=part('motor',-3.65,0,.8,180),b=part('motor',3.65,0,.8,0),w1=part('wheel',-5.89,0,0,0),w2=part('wheel',5.89,0,0,0),d=part('driver',1.8,-2.1,1.28),p=part('battery',0,2.25,1.28),s=part('sensor',0,4.1,2.15);s.rx=90;
 state.parts=[ch,u,a,b,w1,w2,d,p,s];state.joints=[u,a,b,d,p,s].map(q=>({a:q.id,b:ch.id}));state.anchors=[];state.motionJoints=[];state.drives=[];
 for(const [motor,wheel,sign] of [[a,w1,-1],[b,w2,1]]){
  const anchor=(partId,name,x,y,z)=>({id:'a'+newStepId().slice(5),partId,name,x,y,z});
  const from=anchor(wheel.id,'Wheel_Center',0,1.65,0),to=anchor(motor.id,'Motor_Shaft',2.24,.85,0),j={id:'j'+newStepId().slice(5),a:wheel.id,b:motor.id,source:from.id,target:to.id,kind:'revolute',axis:'x',min:-3600,max:3600,value:0};
  state.anchors.push(from,to);state.motionJoints.push(j);state.drives.push({joint:j.id,device:motor.id,kind:'motor',direction:sign,rate:180,offset:0});
 }
 const wire=(a,ap,b,bp,color='#e75353')=>state.wires.push({id:'w'+(state.wires.length+1),a:a.id+':'+ap,b:b.id+':'+bp,color});
 for(const [pin,target] of [['D5','ENA'],['D6','IN1'],['D7','IN2'],['D9','ENB'],['D10','IN3'],['D11','IN4']])wire(u,pin,d,target,'#eab650');
 wire(u,'GND',d,'GND','#30404c');wire(p,'+',d,'VIN');wire(p,'-',d,'GND','#30404c');
 wire(d,'OUT1',a,'+');wire(d,'OUT2',a,'-','#30404c');wire(d,'OUT3',b,'+');wire(d,'OUT4',b,'-','#30404c');
 wire(u,'5V',s,'VCC');wire(u,'GND',s,'GND','#30404c');wire(u,'D2',s,'TRIG','#eab650');wire(u,'D3',s,'ECHO','#559bd2');
 state.robot={chassis:ch.id,left:a.id,right:b.id,leftSign:1,rightSign:1,track:11.78,speed:6};
 state.code=`int turnSide = 0;
int attempts = 0;
void setup() {
 pinMode(5, OUTPUT); pinMode(6, OUTPUT); pinMode(7, OUTPUT);
 pinMode(9, OUTPUT); pinMode(10, OUTPUT); pinMode(11, OUTPUT);
 pinMode(2, OUTPUT); pinMode(3, INPUT); Serial.begin(9600);
}
void loop() {
 digitalWrite(2, LOW); delayMicroseconds(2);
 digitalWrite(2, HIGH); delayMicroseconds(10); digitalWrite(2, LOW);
 long duration = pulseIn(3, HIGH, 30000);
 float distance = duration * 0.0343 / 2;
 int stuck = robotStuck();
 float clearance = robotClearance();
 if (stuck || (duration > 0 && distance < 9) || clearance < 2) {
  if (stuck) Serial.println("Robot bi ket - thoat ket");
  else Serial.println("Vat can - lui va quet lai");
  analogWrite(5, 0); analogWrite(9, 0); delay(100);
  digitalWrite(6, LOW); digitalWrite(7, HIGH);
  digitalWrite(10, LOW); digitalWrite(11, HIGH);
  analogWrite(5, 150); analogWrite(9, 150); delay(1100);
  analogWrite(5, 0); analogWrite(9, 0); delay(100);
  attempts = attempts + 1;
  if (attempts % 2 == 0) turnSide = 1 - turnSide;
  int scans = 0;
  int found = 0;
  while (scans < 8 && found == 0) {
   if (turnSide == 0) {
    digitalWrite(6, LOW); digitalWrite(7, HIGH);
    digitalWrite(10, HIGH); digitalWrite(11, LOW);
   } else {
    digitalWrite(6, HIGH); digitalWrite(7, LOW);
    digitalWrite(10, LOW); digitalWrite(11, HIGH);
   }
   analogWrite(5, 180); analogWrite(9, 180); delay(650);
   int turnStuck = robotStuck();
   analogWrite(5, 0); analogWrite(9, 0); delay(100);
   digitalWrite(2, LOW); delayMicroseconds(2);
   digitalWrite(2, HIGH); delayMicroseconds(10); digitalWrite(2, LOW);
   duration = pulseIn(3, HIGH, 30000);
   distance = duration * 0.0343 / 2;
   if (robotClearance() > 3 && (duration == 0 || distance >= 9)) found = 1;
   if (turnStuck) turnSide = 1 - turnSide;
   scans = scans + 1;
  }
  if (found) Serial.println("Da tim duong trong");
  else Serial.println("Chua tim duong - thu lai");
 } else {
  digitalWrite(6, HIGH); digitalWrite(7, LOW);
  digitalWrite(10, HIGH); digitalWrite(11, LOW);
  analogWrite(5, 160); analogWrite(9, 160); delay(150);
 }
}`;selected=ch.id;
 if(name==='lineRobot'){
  state.title='Robot V5.3 · Xe dò đường IR';state.arena=lineArena();
  state.parts=state.parts.filter(q=>q!==s);state.joints=state.joints.filter(j=>j.a!==s.id&&j.b!==s.id);state.wires=state.wires.filter(w=>!w.a.startsWith(s.id+':')&&!w.b.startsWith(s.id+':'));
  const ir=part('ir',0,4,.8);state.parts.push(ir);state.joints.push({a:ir.id,b:ch.id});wire(u,'5V',ir,'VCC');wire(u,'GND',ir,'GND','#30404c');for(let i=0;i<5;i++)wire(u,'A'+i,ir,'S'+(i+1),'#559bd2');
  state.code=`float last = 0;
void setup() {
 pinMode(5, OUTPUT); pinMode(6, OUTPUT); pinMode(7, OUTPUT);
 pinMode(9, OUTPUT); pinMode(10, OUTPUT); pinMode(11, OUTPUT);
 pinMode(A0, INPUT); pinMode(A1, INPUT); pinMode(A2, INPUT);
 pinMode(A3, INPUT); pinMode(A4, INPUT);
 Serial.begin(9600);
}
void loop() {
 int s1 = digitalRead(A0);
 int s2 = digitalRead(A1);
 int s3 = digitalRead(A2);
 int s4 = digitalRead(A3);
 int s5 = digitalRead(A4);
 int total = s1+s2+s3+s4+s5;
 float error = last;
 float left = 0;
 float right = 0;
 if (total > 0) {
  error = (-2*s1-s2+s4+2*s5)*1.0/total;
  last = error;
  left = 95 + error*42;
  right = 95 - error*42;
 } else {
  if (last >= 0) { left=100; right=-100; }
  else { left=-100; right=100; }
 }
 if (left >= 0) { digitalWrite(6,HIGH); digitalWrite(7,LOW); }
 else { digitalWrite(6,LOW); digitalWrite(7,HIGH); left=-left; }
 if (right >= 0) { digitalWrite(10,HIGH); digitalWrite(11,LOW); }
 else { digitalWrite(10,LOW); digitalWrite(11,HIGH); right=-right; }
 analogWrite(5,left); analogWrite(9,right);
 delay(50);
}`;
 }
 }
 else{state.title='Dự án chưa đặt tên';selected=null}
 if(lesson){state.lesson=validateLesson({id:lesson.id,definition:lesson.custom?lesson:undefined});state.title=lesson.id+' · '+lesson.title;state.code=EMPTY_SKETCH;state.arena=lesson.arena==='line'?lineArena():lesson.arena==='obstacle'?defaultArena():{...defaultArena(),obstacles:[]};}
 $('code').value=state.code;pendingPin=null;setMode('build');rebuild();updateUI();autoSave();log('Đã mở '+state.title+'.','ok');resetCam('iso');
}
let collisionEnabled=false,gridStep=0,collisionHelpers=[];
function clearCollisionHelpers(){
 for(const h of collisionHelpers){h.removeFromParent();h.geometry.dispose();h.material.dispose();}
 collisionHelpers=[];
}
// Bounds from model meshes only, excluding temporary anchor markers.
function partBounds(id){
 const g=modelMap.get(id)?.g;if(!g)return null;
 g.updateWorldMatrix(true,true);const box=new T.Box3();
 g.traverse(o=>{if(!o.isMesh||anchorMarkers.includes(o)||!o.geometry)return;
  if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
  if(o.geometry.boundingBox)box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
 });
 return box.isEmpty()?null:box;
}
function refreshCollisions(){
 clearCollisionHelpers();
 const status=$('collisionStatus');if(!status)return;
 if(!collisionEnabled||mode==='test'){status.textContent='Kiểm tra chồng lấn đang tắt';status.classList.remove('collision-warning');return;}
 const boxes=state.parts.map(p=>({id:p.id,box:partBounds(p.id)})).filter(p=>p.box);
 const flagged=new Set();let count=0;
 for(let i=0;i<boxes.length;i++)for(let k=i+1;k<boxes.length;k++){
  const a=boxes[i],b=boxes[k],x=Math.min(a.box.max.x,b.box.max.x)-Math.max(a.box.min.x,b.box.min.x),y=Math.min(a.box.max.y,b.box.max.y)-Math.max(a.box.min.y,b.box.min.y),z=Math.min(a.box.max.z,b.box.max.z)-Math.max(a.box.min.z,b.box.min.z);
  if(x>0.001&&y>0.001&&z>0.001){count++;flagged.add(a.id);flagged.add(b.id);}
 }
 for(const p of boxes)if(flagged.has(p.id)){const h=new T.Box3Helper(p.box,0xff4545);h.material.depthTest=false;h.renderOrder=101;scene.add(h);collisionHelpers.push(h);}
 status.textContent=count?count+' cặp có hộp giới hạn chồng lấn':'Không phát hiện hộp giới hạn chồng lấn';
 status.classList.toggle('collision-warning',count>0);
}
function snapGrid(n){const s=gridStep||.1;return Math.round(n/s)*s}
function translateAssembly(p,delta){
 if(mode!=='build')return notify('Chuyển sang chế độ Lắp ráp.');
 if(delta.lengthSq()<1e-16)return notify('Đã ở vị trí yêu cầu.');
 stop(false);checkpoint();transformPart(p,q=>{q.x+=delta.x;q.y+=delta.y;q.z+=delta.z});rebuild();updateUI();autoSave();
}
function renderPrecision(section,p){
 const block=document.createElement('div');block.className='anchor-properties';
 const h=document.createElement('h3');h.textContent='Căn chỉnh & đo lường';block.append(h);
 const target=document.createElement('select');target.setAttribute('aria-label','Linh kiện đích căn chỉnh');
 const group=component(allJoints(),p.id);
 const option=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;target.append(o)};
 option('','-- Chọn linh kiện đích --');
 for(const q of state.parts)if(q.id!==p.id)option(q.id,q.id.toUpperCase()+' · '+(stepAssets.get(q.type)?.name||defs[q.type].name));
 block.append(target);
 const row=document.createElement('div');row.className='precision-axis';
 for(const k of ['x','y','z']){
  const b=document.createElement('button');b.textContent='Căn '+k.toUpperCase();b.disabled=mode!=='build';
  b.onclick=()=>{const q=state.parts.find(q=>q.id===target.value);if(!q||group.has(q.id))return notify('Chọn đích ngoài cụm hiện tại.');const delta=new T.Vector3();delta[k]=q[k]-p[k];translateAssembly(p,delta)};row.append(b);
 }
 block.append(row);
 const actions=document.createElement('div');actions.className='assembly-actions';
 const groundBtn=document.createElement('button');groundBtn.textContent='Đặt cụm xuống mặt bàn';groundBtn.disabled=mode!=='build';groundBtn.onclick=()=>{
  const bounds=[...group].map(partBounds).filter(Boolean);if(!bounds.length)return;
  const y=Math.min(...bounds.map(b=>b.min.y));translateAssembly(p,new T.Vector3(0,-y,0));
 };
 const measure=document.createElement('button');measure.textContent='Đo khoảng cách';measure.disabled=mode!=='build';
 const result=document.createElement('p');result.className='precision-result';result.setAttribute('role','status');
 measure.onclick=()=>{const q=state.parts.find(q=>q.id===target.value);if(!q)return notify('Chọn linh kiện đích.');
  const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z;result.textContent='Khoảng cách giữa gốc tọa độ: '+Math.hypot(dx,dy,dz).toFixed(3)+' cm · ΔX '+dx.toFixed(3)+' · ΔY '+dy.toFixed(3)+' · ΔZ '+dz.toFixed(3);
 };
 actions.append(groundBtn,measure);block.append(actions,result);section.append(block);
}
function anchors(){return state.anchors||(state.anchors=[])}
function validateAnchors(raw,ids){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>2000)throw new Error('Danh sách điểm gắn không hợp lệ.');
 const seen=new Set();
 return raw.map(a=>{
  if(!a||typeof a.id!=='string'||!/^a[a-f0-9]{32}$/.test(a.id)||seen.has(a.id)||!ids.has(a.partId)||typeof a.name!=='string'||!a.name.trim()||a.name.length>60||!['x','y','z'].every(k=>Number.isFinite(a[k])&&Math.abs(a[k])<=100000))throw new Error('Điểm gắn không hợp lệ.');
  seen.add(a.id);return {id:a.id,partId:a.partId,name:a.name,x:a.x,y:a.y,z:a.z};
 });
}
let anchorMarkers=[];
function clearAnchorMarkers(){
 for(const m of anchorMarkers){m.removeFromParent();m.geometry.dispose();m.material.dispose();}
 anchorMarkers=[];
}
function showAnchorMarkers(){
 clearAnchorMarkers();
 if(mode!=='build'||!selected)return;
 for(const a of anchors().filter(a=>a.partId===selected)){
  const g=modelMap.get(a.partId)?.g;if(!g)continue;
  const m=new T.Mesh(new T.SphereGeometry(.13,12,8),new T.MeshBasicMaterial({color:'#ffbe42',depthTest:false,depthWrite:false}));
  m.position.set(a.x,a.y,a.z);m.renderOrder=100;m.raycast=()=>{};g.add(m);anchorMarkers.push(m);
 }
}
function anchorWorld(a,p){return new T.Vector3(a.x,a.y,a.z).applyMatrix4(pose(p))}
function snapAnchors(aId,bId,attach){
 if(mode!=='build')return notify('Chuyển sang chế độ Lắp ráp.');
 const a=anchors().find(a=>a.id===aId),b=anchors().find(a=>a.id===bId);
 if(!a||!b||component(allJoints(),a.partId).has(b.partId))return notify('Cần hai điểm trên hai cụm khác nhau.');
 const p=state.parts.find(p=>p.id===a.partId),q=state.parts.find(p=>p.id===b.partId);
 if(!p||!q)return;
 const d=anchorWorld(b,q).sub(anchorWorld(a,p));
 stop(false);checkpoint();
 transformPart(p,t=>{t.x+=d.x;t.y+=d.y;t.z+=d.z});
 if(attach)joints().push({a:p.id,b:q.id});
 rebuild();updateUI();autoSave();notify(attach?'Đã khớp điểm và gắn cố định.':'Đã căn trùng hai điểm.');
}
function renderAnchorProperties(section,p){
 const block=document.createElement('div');block.className='anchor-properties';
 const title=document.createElement('h3');title.textContent='Điểm gắn (Anchor)';block.append(title);
 const note=document.createElement('p');note.textContent='Tọa độ cục bộ theo linh kiện, đơn vị cm. Điểm vàng hiển thị trên vật thể đang chọn.';block.append(note);
 const list=anchors().filter(a=>a.partId===p.id);
 const source=document.createElement('select');source.setAttribute('aria-label','Điểm gắn nguồn');
 const name=document.createElement('input');name.type='text';name.maxLength=60;name.placeholder='Tên điểm gắn';name.value='Điểm '+(list.length+1);
 const coords=document.createElement('div');coords.className='anchor-coords';
 const fields=['x','y','z'].map(k=>{const l=document.createElement('label');l.textContent=k.toUpperCase();const i=document.createElement('input');i.type='number';i.step='.1';i.value='0';l.append(i);coords.append(l);return i;});
 const opt=(select,value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
 const button=(label,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled||mode!=='build';b.onclick=fn;return b;};
 opt(source,'','-- Điểm mới --');for(const a of list)opt(source,a.id,a.name);
 source.onchange=()=>{const a=list.find(a=>a.id===source.value);name.value=a?.name||'Điểm '+(list.length+1);fields.forEach((i,n)=>i.value=a?String(a[['x','y','z'][n]]):'0');};
 block.append(source,name,coords);
 const actions=document.createElement('div');actions.className='assembly-actions';
 actions.append(button('Lưu điểm gắn',()=>{
  const label=name.value.trim(),xyz=fields.map(i=>i.value.trim()===''?NaN:Number(i.value));
  if(!label||!xyz.every(n=>Number.isFinite(n)&&Math.abs(n)<=100000))return notify('Tên hoặc tọa độ điểm không hợp lệ.');
  const existing=anchors().find(a=>a.id===source.value&&a.partId===p.id);
  if(!existing&&(list.length>=40||anchors().length>=2000))return notify('Đã đạt giới hạn điểm gắn.');
  if(existing&&anchorInUse(existing.id)&&['x','y','z'].some((k,i)=>existing[k]!==xyz[i]))return notify('Tháo khớp động trước khi sửa tọa độ điểm.');
  checkpoint();const data={name:label,x:xyz[0],y:xyz[1],z:xyz[2]};
  if(existing)Object.assign(existing,data);else anchors().push({id:'a'+newStepId().slice(5),partId:p.id,...data});
  showAnchorMarkers();updateUI();autoSave();notify('Đã lưu điểm gắn.');
 }),button('Xóa điểm đang chọn',()=>{
  if(!source.value)return notify('Chọn điểm cần xóa.');if(anchorInUse(source.value))return notify('Tháo khớp động trước khi xóa điểm.');
  checkpoint();state.anchors=anchors().filter(a=>a.id!==source.value);showAnchorMarkers();updateUI();autoSave();notify('Đã xóa điểm gắn.');
 }));
 block.append(actions);
 const from=document.createElement('select'),to=document.createElement('select');
 from.setAttribute('aria-label','Điểm nguồn để căn');to.setAttribute('aria-label','Điểm đích để căn');
 opt(from,'','-- Điểm nguồn --');for(const a of list)opt(from,a.id,a.name);
 opt(to,'','-- Điểm đích --');const group=component(allJoints(),p.id);
 for(const a of anchors().filter(a=>!group.has(a.partId))){
  const q=state.parts.find(q=>q.id===a.partId);if(q)opt(to,a.id,q.id.toUpperCase()+' · '+a.name);
 }
 block.append(from,to);
 const snap=document.createElement('div');snap.className='assembly-actions';
 snap.append(button('Căn trùng điểm',()=>snapAnchors(from.value,to.value,false),!list.length||to.options.length<2),button('Căn điểm + gắn cố định',()=>snapAnchors(from.value,to.value,true),!list.length||to.options.length<2));block.append(snap);
 section.append(block);
}
function joints(){return state.joints||(state.joints=[])}
let liveMechanics=null,mechanicalWireTime=0;
function drives(){return state.drives||(state.drives=[]);}
function pruneDrives(){state.drives=drives().filter(d=>motionJoints().some(j=>j.id===d.joint)&&state.parts.some(p=>p.id===d.device));try{state.robot=validateRobot(state.robot,state.parts,joints(),motionJoints(),drives());}catch{state.robot=null;}}
function beginMechanics(){
 liveMechanics={parts:state.parts.map(p=>({id:p.id,x:p.x,y:p.y,z:p.z,r:p.r,rx:p.rx||0,rz:p.rz||0})),joints:motionJoints().map(j=>({...j})),fixed:joints().map(j=>({...j})),anchors:anchors().map(a=>({...a})),bindings:validateDrives(drives(),state.parts,motionJoints())};
 mechanicalWireTime=0;
}
function syncMechanicalModels(){
 if(!liveMechanics)return;
 for(const p of liveMechanics.parts){const g=modelMap.get(p.id)?.g;if(!g)continue;g.position.set(p.x,p.y,p.z);g.rotation.set(p.rx*Math.PI/180,p.r*Math.PI/180,p.rz*Math.PI/180);}
 assembly.updateMatrixWorld(true);selectionBox?.update();
}
function redrawMechanicalWires(){
 // Wire geometries are rebuilt during motion; release old GPU buffers.
 drawWires();
}
function endMechanics(){
 if(!liveMechanics)return;liveMechanics=null;
 for(const p of state.parts){const g=modelMap.get(p.id)?.g;if(g){g.position.set(p.x,p.y,p.z);g.rotation.set((p.rx||0)*Math.PI/180,p.r*Math.PI/180,(p.rz||0)*Math.PI/180);}}
 if(partsRoot){assembly.updateMatrixWorld(true);redrawMechanicalWires();selectionBox?.update();}
}
function moveLiveJoint(j,value){
 if(!liveMechanics||Math.abs(value-j.value)<1e-7)return false;
 applyMotion(liveMechanics.parts,liveMechanics.anchors,[...liveMechanics.fixed,...liveMechanics.joints],j,value);return true;
}
function commandJoint(index,value){
 const j=liveMechanics?.joints[index-1];
 if(!j)throw Error('Không tìm thấy khớp J'+index);
 if(liveMechanics.bindings.some(d=>d.joint===j.id))throw Error('Khớp J'+index+' đang liên kết Motor/Servo; hãy điều khiển thiết bị hoặc tháo truyền động.');
 if(moveLiveJoint(j,jointCommand(j,value))){syncMechanicalModels();redrawMechanicalWires();}
}
function readJoint(index){const j=liveMechanics?.joints[index-1];if(!j)throw Error('Không tìm thấy khớp J'+index);return j.value;}
function advanceMechanics(dt){
 if(!liveMechanics)return;
 let changed=false;
 for(const d of liveMechanics.bindings){const j=liveMechanics.joints.find(k=>k.id===d.joint);if(j){let target=driveTarget(d,j,deviceStates.get(d.device),dt);if(mode==='test'&&activeRobot&&d.kind==='motor'&&[activeRobot.left,activeRobot.right].includes(d.device)&&j.min<=-360&&j.max>=360){const raw=j.value+(deviceStates.get(d.device)?.speed||0)*d.direction*d.rate*dt;target=((raw+180)%360+360)%360-180;}changed=moveLiveJoint(j,target)||changed;}}
 if(changed){syncMechanicalModels();mechanicalWireTime+=dt;if(mechanicalWireTime>=.05){mechanicalWireTime=0;redrawMechanicalWires();}}
}
function refreshJointMonitor(){
 const el=$('simJoints');if(!el)return;
 const js=liveMechanics?.joints||motionJoints();
 el.replaceChildren(...js.map((j,i)=>{const row=document.createElement('div');row.className='sim-device-row';const label=document.createElement('b');label.textContent='J'+(i+1)+' · '+j.a.toUpperCase()+' → '+j.b.toUpperCase();const val=document.createElement('span');val.className='sim-device-status';val.textContent=Number(j.value.toFixed(2))+(j.kind==='revolute'?'°':' cm');row.append(label,val);return row;}));
 if(!js.length)el.textContent='Chưa có khớp động.';
}
function renderDriveProperties(row,j){
 const box=document.createElement('div');box.className='drive-properties';
 const index=motionJoints().indexOf(j)+1;const title=document.createElement('strong');title.textContent='Truyền động · J'+index;box.append(title);
 const p=state.parts.find(p=>p.id===j.b),existing=drives().find(d=>d.joint===j.id);
 const note=document.createElement('p');note.textContent='Code: jointWrite('+index+', giá_trị); jointRead('+index+'); (khớp không liên kết thiết bị).';box.append(note);
 if(j.kind!=='revolute'||!p||!['motor','servo'].includes(p.type)){const msg=document.createElement('p');msg.textContent='Để gắn Motor/Servo, tạo khớp quay với thiết bị là phần đế (đích). Khớp này vẫn điều khiển trực tiếp bằng code.';box.append(msg);row.append(box);return;}
 const label=document.createElement('p');label.textContent='Thiết bị đế: '+defs[p.type].name+' · '+p.id.toUpperCase();box.append(label);
 const dir=document.createElement('select');dir.setAttribute('aria-label','Chiều truyền động');for(const [v,t] of [['1','Cùng chiều'],['-1','Đảo chiều']]){const o=document.createElement('option');o.value=v;o.textContent=t;dir.append(o);}dir.value=String(existing?.direction??1);
 const input=document.createElement('input');input.type='number';input.min=p.type==='motor'?'1':'-3600';input.max=p.type==='motor'?'720':'3600';input.step='1';input.value=p.type==='motor'?(existing?.rate??180):(existing?.offset??0);
 const field=document.createElement('label');field.textContent=p.type==='motor'?'Tốc độ tối đa (°/s)':'Góc bù servo (°)';field.append(input);
 const save=document.createElement('button');save.type='button';save.textContent=existing?'Cập nhật truyền động':'Gắn truyền động';save.disabled=running||mode!=='build';
 save.onclick=()=>{try{const v=input.value.trim()===''?NaN:Number(input.value);const d={joint:j.id,device:p.id,kind:p.type,direction:Number(dir.value),rate:p.type==='motor'?v:180,offset:p.type==='servo'?v:0};const next=validateDrives([...drives().filter(k=>k.joint!==j.id),d],state.parts,motionJoints());stop(false);checkpoint();state.drives=next;updateUI();autoSave();notify('Đã lưu truyền động J'+index);}catch(e){notify(e.message);}};
 const remove=document.createElement('button');remove.type='button';remove.textContent='Tháo truyền động';remove.disabled=!existing||running||mode!=='build';remove.onclick=()=>{stop(false);checkpoint();state.drives=drives().filter(d=>d.joint!==j.id);updateUI();autoSave();};
 const status=document.createElement('p');status.textContent=existing?'Đã liên kết '+p.type.toUpperCase():'Chưa liên kết';box.append(status,dir,field,save,remove);row.append(box);
}
function motionJoints(){return state.motionJoints||(state.motionJoints=[])}
function allJoints(){return [...joints(),...motionJoints()]}
function anchorInUse(id){return motionJoints().some(j=>j.source===id||j.target===id)}
function createMotionJoint(aId,bId,kind,axis,min,max){
 if(mode!=='build')return notify('Chuyển sang chế độ Lắp ráp.');
 const a=anchors().find(a=>a.id===aId),b=anchors().find(a=>a.id===bId);
 if(!a||!b)return notify('Chọn đủ điểm nguồn và đích.');
 const j={id:'j'+newStepId().slice(5),a:a.partId,b:b.partId,source:a.id,target:b.id,kind,axis,min,max,value:0};
 try{validateMotion([...motionJoints(),j],state.parts,anchors(),joints())}catch(e){return notify(e.message)}
 const p=state.parts.find(p=>p.id===j.a),q=state.parts.find(p=>p.id===j.b);
 const d=anchorWorld(b,q).sub(anchorWorld(a,p));
 stop(false);checkpoint();transformPart(p,t=>{t.x+=d.x;t.y+=d.y;t.z+=d.z});motionJoints().push(j);
 rebuild();updateUI();autoSave();notify('Đã tạo khớp động.');
}
function changeMotion(j,value){
 if(running)return notify('Dừng mô phỏng trước khi chỉnh khớp.');
 if(mode!=='build'||!Number.isFinite(value)||value<j.min||value>j.max)return notify('Giá trị vượt giới hạn khớp.');
 if(value===j.value)return;
 stop(false);checkpoint();applyMotion(state.parts,anchors(),allJoints(),j,value);rebuild();updateUI();autoSave();
}
function renderMotionProperties(section,p){
 const block=document.createElement('div');block.className='anchor-properties motion-properties';
 const h=document.createElement('h3');h.textContent='Khớp động (Joint)';block.append(h);
 const note=document.createElement('p');note.textContent='Nguồn là phần chuyển động; đích là phần đế. Trục X/Y/Z theo hệ tọa độ cục bộ của đế.';block.append(note);
 const opt=(s,v,label)=>{const o=document.createElement('option');o.value=v;o.textContent=label;s.append(o)};
 const select=(label)=>{const s=document.createElement('select');s.setAttribute('aria-label',label);return s};
 const from=select('Điểm nguồn khớp'),to=select('Điểm đích khớp'),kind=select('Loại khớp'),axis=select('Trục khớp');
 opt(from,'','-- Điểm nguồn --');opt(to,'','-- Điểm đích --');
 const group=component(allJoints(),p.id);
 for(const a of anchors()){
  if(a.partId===p.id)opt(from,a.id,a.name);
  else if(!group.has(a.partId))opt(to,a.id,a.partId.toUpperCase()+' · '+a.name);
 }
 opt(kind,'revolute','Khớp quay (°)');opt(kind,'prismatic','Khớp trượt (cm)');
 for(const k of ['x','y','z'])opt(axis,k,'Trục '+k.toUpperCase());axis.value='y';
 const limits=document.createElement('div');limits.className='motion-limits';
 const field=(label,v)=>{const l=document.createElement('label');l.textContent=label;const i=document.createElement('input');i.type='number';i.value=v;l.append(i);limits.append(l);return i};
 const min=field('Giới hạn dưới',-180),max=field('Giới hạn trên',180);
 kind.onchange=()=>{min.value=kind.value==='revolute'?-180:0;max.value=kind.value==='revolute'?180:5;};
 const create=document.createElement('button');create.type='button';create.textContent='Tạo khớp động';create.disabled=mode!=='build'||from.options.length<2||to.options.length<2;
 create.onclick=()=>createMotionJoint(from.value,to.value,kind.value,axis.value,min.value.trim()===''?NaN:Number(min.value),max.value.trim()===''?NaN:Number(max.value));
 const actions=document.createElement('div');actions.className='assembly-actions';actions.append(create);
 block.append(from,to,kind,axis,limits,actions);
 for(const j of motionJoints().filter(j=>j.a===p.id||j.b===p.id)){
  const row=document.createElement('div');row.className='motion-control';
  const label=document.createElement('strong');label.textContent=(j.kind==='revolute'?'Khớp quay':'Khớp trượt')+' '+j.axis.toUpperCase()+' · '+j.a.toUpperCase()+' → '+j.b.toUpperCase();
  const value=document.createElement('input');value.type='number';value.min=j.min;value.max=j.max;value.step=j.kind==='revolute'?1:.1;value.value=j.value;value.disabled=mode!=='build';value.setAttribute('aria-label','Giá trị khớp');
  const slider=document.createElement('input');slider.type='range';slider.min=j.min;slider.max=j.max;slider.step='any';slider.value=j.value;slider.disabled=mode!=='build';slider.setAttribute('aria-label','Điều khiển khớp');
  slider.oninput=()=>{value.value=slider.value};slider.onchange=()=>changeMotion(j,Number(slider.value));value.onchange=()=>{if(value.value.trim()===''){value.value=j.value;return;}const n=Number(value.value);if(!Number.isFinite(n)||n<j.min||n>j.max){value.value=j.value;return notify('Vượt giới hạn khớp.');}changeMotion(j,n)};
  const desc=document.createElement('p');desc.textContent=j.min+' đến '+j.max+(j.kind==='revolute'?' °':' cm');
  const btns=document.createElement('div');btns.className='assembly-actions';
  const reset=document.createElement('button');reset.textContent='Về 0';reset.disabled=mode!=='build';reset.onclick=()=>changeMotion(j,0);
  const detach=document.createElement('button');detach.textContent='Tháo khớp';detach.disabled=mode!=='build';detach.onclick=()=>{stop(false);checkpoint();state.motionJoints=motionJoints().filter(k=>k.id!==j.id);pruneDrives();rebuild();updateUI();autoSave();notify('Đã tháo khớp.');};
  btns.append(reset,detach);row.append(label,desc,slider,value,btns);renderDriveProperties(row,j);block.append(row);
 }
 section.append(block);
}
function transformPart(p,change,live=false){
 const before=pose(p);change(p);moveComponent(state.parts,allJoints(),p.id,before);
 if(live){
  for(const id of component(allJoints(),p.id)){
   const entry=modelMap.get(id);if(!entry)continue;
   const q=entry.p,g=entry.g;g.position.set(q.x,q.y,q.z);g.rotation.set((q.rx||0)*Math.PI/180,q.r*Math.PI/180,(q.rz||0)*Math.PI/180);
  }
  assembly.updateMatrixWorld(true);drawWires();selectionBox?.update();refreshCollisions();
 }
}
function addFixedJoint(a,b,snap){
 if(mode==='test')return notify('Thoát sân thử trước khi lắp ráp.');
 const p=state.parts.find(p=>p.id===a),target=state.parts.find(p=>p.id===b);
 if(!p||!target||component(allJoints(),a).has(b))return notify('Hai linh kiện đã thuộc cùng một cụm hoặc không hợp lệ.');
 stop(false);checkpoint();
 if(snap){
  clearAnchorMarkers();assembly.updateMatrixWorld(true);
  const boxA=new T.Box3().setFromObject(modelMap.get(a).g),boxB=new T.Box3().setFromObject(modelMap.get(b).g);
  const ca=boxA.getCenter(new T.Vector3()),cb=boxB.getCenter(new T.Vector3());
  const delta=new T.Vector3(cb.x-ca.x,boxB.max.y-boxA.min.y,cb.z-ca.z);
  transformPart(p,q=>{q.x+=delta.x;q.y+=delta.y;q.z+=delta.z});
 }
 joints().push({a,b});rebuild();updateUI();autoSave();notify('Đã tạo liên kết cố định.');
}
function removeFixedJoint(a,b){
 if(mode==='test')return notify('Thoát sân thử trước khi tháo liên kết.');
 stop(false);checkpoint();state.joints=joints().filter(j=>!((j.a===a&&j.b===b)||(j.a===b&&j.b===a)));rebuild();updateUI();autoSave();notify('Đã tháo liên kết.');
}
function renderAssemblyProperties(panel,p){
 const section=document.createElement('section');section.className='assembly-properties';
 const heading=document.createElement('h3');heading.textContent='Lắp ráp cơ khí';section.append(heading);
 const group=component(allJoints(),p.id);
 const hint=document.createElement('p');hint.textContent=group.size>1?'Cụm lắp ráp · '+group.size+' linh kiện':'Linh kiện độc lập';section.append(hint);
 const targets=state.parts.filter(q=>!group.has(q.id));
 const select=document.createElement('select');select.setAttribute('aria-label','Linh kiện đích');
 for(const q of targets){const o=document.createElement('option');o.value=q.id;o.textContent=q.id.toUpperCase()+' · '+(stepAssets.get(q.type)?.name||defs[q.type].name);select.append(o);}
 if(!targets.length){const o=document.createElement('option');o.textContent='Không có linh kiện đích';select.append(o);select.disabled=true;}
 section.append(select);
 const buttons=document.createElement('div');buttons.className='assembly-actions';
 for(const [title,snap] of [['Gắn cố định',false],['Đặt lên trên + gắn',true]]){
  const btn=document.createElement('button');btn.type='button';btn.textContent=title;btn.disabled=!targets.length||mode==='test';btn.onclick=()=>addFixedJoint(p.id,select.value,snap);buttons.append(btn);
 }
 section.append(buttons);
 for(const j of joints().filter(j=>j.a===p.id||j.b===p.id)){
  const id=j.a===p.id?j.b:j.a,other=state.parts.find(q=>q.id===id);if(!other)continue;
  const row=document.createElement('div');row.className='assembly-joint';
  const label=document.createElement('span');label.textContent='↔ '+id.toUpperCase()+' · '+(stepAssets.get(other.type)?.name||defs[other.type].name);
  const btn=document.createElement('button');btn.type='button';btn.textContent='Tháo';btn.disabled=mode==='test';btn.onclick=()=>removeFixedJoint(p.id,id);row.append(label,btn);section.append(row);
 }
 renderPrecision(section,p);renderAnchorProperties(section,p);renderMotionProperties(section,p);panel.append(section);
}
function snapshot(){let robot=null;try{robot=validateRobot(state.robot,state.parts,joints(),motionJoints(),drives());}catch{}return JSON.stringify({...state,robot,arena:validateArena(state.arena)});}
function checkpoint(){history.push(snapshot());if(history.length>35)history.shift();future=[]}
function restore(s){if(mode==='test')setMode('build');stop(false);state=JSON.parse(s);state.lesson=validateLesson(state.lesson);state.arena=validateArena(state.arena);sensorDistances.clear();nextId=Math.max(0,...state.parts.map(p=>Number(p.id.replace('p',''))||0))+1;selected=state.parts.some(p=>p.id===selected)?selected:state.parts[0]?.id||null;pendingPin=null;$('code').value=state.code;rebuild();updateUI();autoSave()}
function undo(){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');if(!history.length)return notify('Không có thao tác để hoàn tác.');future.push(snapshot());restore(history.pop())}
function redo(){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');if(!future.length)return notify('Không có thao tác để làm lại.');history.push(snapshot());restore(future.pop())}
function autoSave(){try{localStorage.setItem(scopedKeyV61C('robolab-project-v1'),snapshot());$('saveState').textContent='Đã lưu trên thiết bị'}catch{$('saveState').textContent='Không thể lưu cục bộ'}}
function addPart(type,x,z){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');if(mode==='test')setMode('build');const sample=customLibrary.get(type);if(sample)type=sample.type;if(!Object.hasOwn(defs,type))return;stop(false);checkpoint();if(!Number.isFinite(x)){x=(state.parts.length%4)*2.2-3;z=state.parts.length%2?3.7:-3.7}const p=part(type,Math.round(x*10)/10,Math.round(z*10)/10);if(sample){p.geometry={...sample.geometry};if(sample.booleanMesh)p.booleanMesh=sample.booleanMesh.slice();p.customName=sample.name;p.customDescription=sample.description;}state.parts.push(p);selected=p.id;rebuild();updateUI();autoSave();notify('Đã thêm '+customName(p))}
function removeSelected(){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');if(mode==='test')setMode('build');if(!selected)return notify('Chọn linh kiện cần xóa.');stop(false);checkpoint();state.joints=joints().filter(j=>j.a!==selected&&j.b!==selected);state.motionJoints=motionJoints().filter(j=>j.a!==selected&&j.b!==selected);state.anchors=anchors().filter(a=>a.partId!==selected);state.parts=state.parts.filter(p=>p.id!==selected);pruneDrives();state.wires=state.wires.filter(w=>!w.a.startsWith(selected+':')&&!w.b.startsWith(selected+':'));selected=null;pendingPin=null;rebuild();updateUI();autoSave()}
function clearGroup(g){
 const geometries=new Set(),materials=new Set(),textures=new Set(),shared=new Set(Object.values(M));
 for(const child of [...g.children]){child.traverse(o=>{if(!o.isMesh)return;if(o.geometry&&o.geometry!==unitBox)geometries.add(o.geometry);for(const m of [].concat(o.material||[]))if(!shared.has(m)){materials.add(m);if(m.map)textures.add(m.map);}});g.remove(child);}
 for(const x of geometries)x.dispose();for(const x of materials)x.dispose();for(const x of textures)x.dispose();
}
function rebuild(){clearMachiningPreview();clearCollisionHelpers();clearAnchorMarkers();clearGroup(partsRoot);clearGroup(wiresRoot);modelMap.clear();pinMap.clear();for(const p of state.parts){const {g,extras}=makeModel(p.type,p);g.position.set(p.x,p.y,p.z);g.rotation.set((p.rx||0)*Math.PI/180,p.r*Math.PI/180,(p.rz||0)*Math.PI/180);g.userData.partId=p.id;if(stepAssets.has(p.type))g.userData.stepType=p.type;if(isGeometry(p.type))g.userData.geometryType=p.type;modelMap.set(p.id,{g,extras,p});g.traverse(o=>{if(o.userData.pinName){o.userData.partId=p.id;const key=p.id+':'+o.userData.pinName;pinMap.set(key,o)}});partsRoot.add(g)}assembly.updateMatrixWorld(true);drawWires();highlightSelection();refreshCollisions();if(running)applySignals()}
function pinWorld(key){const o=pinMap.get(key);return o?o.getWorldPosition(new T.Vector3()):null}
function wireLocalPoint(p){return assembly.worldToLocal(p.clone())}
function drawWires(){clearGroup(wiresRoot);assembly.updateMatrixWorld(true);for(const w of state.wires){const p=pinWorld(w.a),q=pinWorld(w.b);if(!p||!q)continue;const a=wireLocalPoint(p),b=wireLocalPoint(q);const rise=Math.min(2.15,.35+a.distanceTo(b)*.11);let path=new T.CatmullRomCurve3([a,new T.Vector3(a.x,a.y+rise,a.z),new T.Vector3((a.x+b.x)/2,Math.max(a.y,b.y)+rise,(a.z+b.z)/2),new T.Vector3(b.x,b.y+rise,b.z),b]);const mesh=new T.Mesh(new T.TubeGeometry(path,24,.058,8,false),mat(w.color,.65,.07));mesh.castShadow=true;mesh.userData.wirePath=path;wiresRoot.add(mesh)}}
function highlightSelection(){clearAnchorMarkers();if(selectionBox){scene.remove(selectionBox);selectionBox.geometry.dispose();selectionBox.material.dispose();selectionBox=null}if(selected&&mode!=='test'&&modelMap.has(selected)){selectionBox=new T.BoxHelper(modelMap.get(selected).g,'#c5ed88');selectionBox.material.transparent=true;selectionBox.material.opacity=.85;scene.add(selectionBox)}showAnchorMarkers();for(const [key,p] of pinMap){p.scale.setScalar(tool==='wire'? (key===pendingPin?2.15:1.5):1);p.material.color.set(key===pendingPin?'#d5ff88':p.userData.baseColor);if(tool==='wire'){p.material.emissive.set(key===pendingPin?'#82ad24':'#334c2b');p.material.emissiveIntensity=.45}else{p.material.emissive.set('#000');p.material.emissiveIntensity=0}}}
function selectPart(id){selected=id;highlightSelection();renderInspector();renderOutliner()}
function pinClick(key){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');if(!pinMap.has(key))return;if(!pendingPin){pendingPin=key;selectPart(key.split(':')[0]);notify('Đã chọn '+displayPin(key)+'. Chọn chân thứ hai.');updateWirePrompt();return}if(key===pendingPin){pendingPin=null;highlightSelection();updateWirePrompt();return}if(state.wires.some(w=>w.a===key&&w.b===pendingPin||w.a===pendingPin&&w.b===key)){notify('Hai chân đã có kết nối.');pendingPin=null;highlightSelection();updateWirePrompt();return}stop(false);checkpoint();state.wires.push({id:'w'+Date.now()+'-'+Math.random().toString(36).slice(2,6),a:pendingPin,b:key,color:wireColor});log('Đã nối '+displayPin(pendingPin)+' → '+displayPin(key));pendingPin=null;drawWires();highlightSelection();updateUI();autoSave();updateWirePrompt()}
function displayPin(key){const [id,n]=key.split(':');return (defs[state.parts.find(p=>p.id===id)?.type]?.name||id)+' / '+n}
function pointerRay(e){const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera)}
function planePoint(e,y){pointerRay(e);return raycaster.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-y),new T.Vector3())}
function pick(e){pointerRay(e);if(tool==='wire'){const hits=raycaster.intersectObjects([...pinMap.values()],false);if(hits.length)return {pin:hits[0].object.userData.partId+':'+hits[0].object.userData.pinName,id:hits[0].object.userData.partId}}const hits=raycaster.intersectObjects(partsRoot.children,true);if(hits.length){let o=hits[0].object;while(o&&!o.userData.partId)o=o.parent;return {id:o?.userData.partId}}return {}}
function onDown(e){if(assemblyActiveV59C()){if(e.button===0&&!assemblyPendingV59C){const hit=pick(e);if(hit.id){selected=hit.id;highlightSelection();assemblyInspectorV59C();if(assemblyDemoAllowedV59D()&&running&&mode==='build'){const p=state.parts.find(p=>p.id===hit.id);if(p?.type==='button')togglePhysicalButton(p);}}}return;}if(e.button!==0||mode==='test')return;const hit=pick(e);if(running&&tool!=='wire'&&hit.id){const p=state.parts.find(p=>p.id===hit.id);if(p?.type==='button'){e.stopImmediatePropagation();selectPart(p.id);togglePhysicalButton(p);hitStart=null;return;}}hitStart={x:e.clientX,y:e.clientY,hit};if(tool==='wire'&&hit.pin){e.stopImmediatePropagation();controls.enabled=false;return}if(tool==='select'&&hit.id){if(running){selectPart(hit.id);return;}const p=state.parts.find(p=>p.id===hit.id);const point=planePoint(e,p.y);selectPart(p.id);if(point){controls.enabled=false;e.stopImmediatePropagation();drag={id:p.id,sx:p.x,sz:p.z,dx:p.x-point.x,dz:p.z-point.z,started:false};renderer.domElement.setPointerCapture(e.pointerId)}}}
function onMove(e){if(assemblyActiveV59C())return;if(!drag)return;const p=state.parts.find(p=>p.id===drag.id),pt=planePoint(e,p.y);if(!pt)return;if(!drag.started&&Math.hypot(e.clientX-hitStart.x,e.clientY-hitStart.y)>4){checkpoint();drag.started=true;stop(false)}if(drag.started){transformPart(p,q=>{q.x=snapGrid(pt.x+drag.dx);q.z=snapGrid(pt.z+drag.dz)},true);renderInspector();renderer.domElement.style.cursor='grabbing';e.stopImmediatePropagation()}}
function onUp(e){if(assemblyActiveV59C()){hitStart=null;drag=null;controls.enabled=true;return;}if(e.button!==0)return;if(drag){if(drag.started){autoSave();updateUI()}drag=null;renderer.domElement.style.cursor='default';controls.enabled=true;return}if(hitStart&&Math.hypot(e.clientX-hitStart.x,e.clientY-hitStart.y)<6){if(tool==='wire'&&hitStart.hit.pin)pinClick(hitStart.hit.pin);else if(tool!=='orbit'&&hitStart.hit.id)selectPart(hitStart.hit.id);else if(tool==='select')selectPart(null)}hitStart=null;controls.enabled=true}
function resetCam(view='iso'){selectedView=view;const t=mode==='test'?new T.Vector3(0,0,0):new T.Vector3(0,0,0);controls.target.copy(t);const aspect=camera.aspect;const scale=aspect<1.15?1.22:1;if(view==='top')camera.position.set(.01,(mode==='test'?Math.max(arenaLayout().width,arenaLayout().length)*1.25:29)*scale,.01);else if(view==='front')camera.position.set(0,5.8,31*scale);else camera.position.set(11.5*scale,15.2*scale,16.8*scale);controls.update();document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view))}
const customLibrary=new Map();let libraryBusy=false,libraryReady=false,libraryMode=null,libraryDraft=null,libraryRenderer=null;
let exportData=null,exportSample=null;
function exportScope(scope){
 if(scope==='library'){if(!exportSample)throw Error('Không tìm thấy mẫu.');return [{...exportSample,x:0,y:0,z:0,r:0,rx:0,rz:0}];}
 if(scope==='all')return state.parts;
 const p=state.parts.find(p=>p.id===selected);if(!p)throw Error('Hãy chọn linh kiện trên bàn.');
 if(scope==='selected')return [p];
 const ids=component(allJoints(),p.id);return state.parts.filter(q=>ids.has(q.id));
}
function rebuildExportData(){
 exportData=null;
 const status=$('modelExportStatus'),scope=$('modelExportScope').value;
 const root=new T.Group();
 try{
  const parts=exportScope(scope);
  if(!parts.length)throw Error('Không có linh kiện để xuất.');
  for(const p of parts){
   const {g}=makeModel(p.type,p);
   if(scope==='all'||scope==='assembly'){g.position.set(p.x,p.y,p.z);g.rotation.set((p.rx||0)*Math.PI/180,p.r*Math.PI/180,(p.rz||0)*Math.PI/180);}
   root.add(g);
  }
  exportData=collectExport(root);
  refreshExportStats();
 }catch(e){status.textContent=e.message;$('modelExportDownload').disabled=true;$('modelExportStats').textContent='';}
 finally{
  // Some built-in models use shared materials. Dispose only generated geometry
  // and materials belonging to imported or custom geometry models.
  for(const [i,g] of root.children.entries()){
   const p=(()=>{try{return exportScope(scope)[i]}catch{return null}})();
   if(p&&(isGeometry(p.type)||stepAssets.has(p.type)))g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});
   else g.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
  }
 }
}
function refreshExportStats(){
 const format=$('modelExportFormat').value,unit=$('modelExportUnit');unit.disabled=format==='glb';if(format==='glb')unit.value='m';else if(unit.value==='m')unit.value=format==='stl'?'mm':'cm';
 $('modelExportHint').textContent=format==='stl'?'STL không chứa đơn vị hoặc màu; nhập đúng đơn vị trong slicer. Trục Z hướng lên.':format==='obj'?'OBJ lưu hình học và pháp tuyến, không kèm màu. Trục Y hướng lên.':'GLB dùng mét theo chuẩn glTF, có màu vật liệu, trục Y hướng lên.';
 if(!exportData){$('modelExportDownload').disabled=true;return;}
 const s=unit.value==='mm'?10:unit.value==='m'?.01:1,d=exportData.bounds.getSize(new T.Vector3());
 const dimensions=(format==='stl'?[d.x,d.z,d.y]:[d.x,d.y,d.z]).map(v=>Number((v*s).toFixed(4))).join(' × ');
 $('modelExportStats').textContent=dimensions+' '+unit.value+' (X × Y × Z) · '+exportData.vertices.toLocaleString('vi-VN')+' đỉnh theo tam giác · '+exportData.triangles.toLocaleString('vi-VN')+' tam giác';
 $('modelExportStatus').textContent=(exportData.warnings.degenerate?'Đã bỏ '+exportData.warnings.degenerate+' tam giác suy biến. ':'')+'Đã kiểm tra tọa độ và chỉ số đỉnh; chưa kiểm tra kín nước hoặc khả năng in 3D.';
 $('modelExportDownload').disabled=false;
}
function openModelExport(sample=null){
 clearMachiningPreview();exportSample=sample;
 const scope=$('modelExportScope');scope.replaceChildren();
 const items=sample?[['library','Mẫu trong thư viện']]:[['selected','Linh kiện đang chọn'],['assembly','Cụm lắp ráp đang chọn'],['all','Toàn bộ linh kiện trong dự án']];
 for(const [value,label] of items){const o=document.createElement('option');o.value=value;o.textContent=label;scope.append(o);}
 if(!sample&&!state.parts.some(p=>p.id===selected))scope.value='all';
 $('modelExportName').value=sample?sample.name:(scope.value==='all'?state.title:customName(state.parts.find(p=>p.id===selected)));
 $('modelExportFormat').value='stl';$('modelExportUnit').value='mm';$('modelExportDialog').showModal();rebuildExportData();
}
function downloadModelExport(){
 if(!exportData)return;
 try{
  const format=$('modelExportFormat').value,unit=$('modelExportUnit').value;
  const name=$('modelExportName').value.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/\.+$/,'').slice(0,100)||'robolab-model';
  const blob=format==='stl'?exportSTL(exportData,unit):format==='obj'?exportOBJ(exportData,unit):exportGLB(exportData);
  downloadBlob(blob,name.replace(/\.(stl|obj|glb)$/i,'')+'.'+format);notify('Đã xuất mô hình '+format.toUpperCase()+'.');
 }catch(e){$('modelExportStatus').textContent=e.message;}
}
function customName(p){return typeof p.customName==='string'?p.customName:defs[p.type].name;}
function thumbnailFor(a){
 const {g}=makeModel(a.type,a);const scene=new T.Scene();scene.background=new T.Color('#26393e');scene.add(g,new T.HemisphereLight(0xffffff,0x8ba0b2,2.6));const light=new T.DirectionalLight(0xffffff,3);light.position.set(3,5,4);scene.add(light);
 try{if(!libraryRenderer){libraryRenderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});libraryRenderer.setSize(240,160,false);}
 const box=new T.Box3().setFromObject(g),center=box.getCenter(new T.Vector3()),r=Math.max(.001,box.getSize(new T.Vector3()).length()/2),half=r*1.15;
 const cam=new T.OrthographicCamera(-half*1.5,half*1.5,half,-half,r*.01,r*12);cam.position.copy(center).add(new T.Vector3(1,.8,1.2).normalize().multiplyScalar(r*4));cam.lookAt(center);libraryRenderer.render(scene,cam);return libraryRenderer.domElement.toDataURL('image/png');
 }catch(e){console.warn('Custom thumbnail',e);return thumbs[a.type];}finally{g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}})}
}
function registerCustom(a){const clean=validateLibraryModel(a);customLibrary.set(clean.id,clean);thumbs[clean.id]=thumbnailFor(clean);}
function libraryStatus(s){$('libraryStatus').textContent=s;}
function openLibraryDialog(p,id){
 if(!libraryReady||libraryBusy)return notify('Thư viện chưa sẵn sàng.');
 const a=id?customLibrary.get(id):p;if(!a)return;
 libraryMode=id?'edit':'new';libraryDraft=id?validateLibraryModel(a):validateLibraryModel({id:newLibraryId(),name:p.customName||defs[p.type].name,description:p.customDescription||'',type:p.type,geometry:p.geometry,...(p.booleanMesh?{booleanMesh:p.booleanMesh}:{})});
 $('customTitle').textContent=id?'Quản lý linh kiện':'Lưu linh kiện vào thư viện';$('customName').value=libraryDraft.name;$('customDescription').value=libraryDraft.description;$('customMessage').textContent='';$('customDuplicate').hidden=!id;$('customDelete').hidden=!id;$('customModelExport').hidden=!id;$('customDialog').showModal();
}
async function libraryAction(action){
 if(libraryBusy||!libraryDraft)return;
 libraryBusy=true;const dialog=$('customDialog'),msg=$('customMessage');
 try{
  if(action==='delete'){
   if(!confirm('Xóa mẫu khỏi thư viện? Các bản đã thêm vào dự án vẫn được giữ.'))return;
   await writeLibrary([],[libraryDraft.id]);customLibrary.delete(libraryDraft.id);delete thumbs[libraryDraft.id];notify('Đã xóa mẫu.');
  }else{
   const create=libraryMode==='new'||action==='duplicate';if(create&&customLibrary.size>=LIBRARY_LIMIT)throw Error('Thư viện tối đa 100 mẫu.');
   const name=$('customName').value.trim();const updated=validateLibraryModel({...libraryDraft,id:action==='duplicate'?newLibraryId():libraryDraft.id,name:action==='duplicate'?(name.slice(0,73)+' (bản)'):name,description:$('customDescription').value});
   await writeLibrary([updated]);registerCustom(updated);notify(action==='duplicate'?'Đã nhân bản mẫu.':'Đã lưu mẫu linh kiện.');
  }
  dialog.close();filter='Thư viện của tôi';renderCategories();renderCatalog();libraryStatus(customLibrary.size+' mẫu đã lưu');
 }catch(e){msg.textContent=e.message;}finally{libraryBusy=false;}
}
async function importCustomLibrary(file){
 if(libraryBusy||!libraryReady)return;libraryBusy=true;
 try{if(file.size>45*1024*1024)throw Error('File thư viện vượt 45 MB.');const models=parseLibrary(JSON.parse(await file.text()));if(customLibrary.size+models.length>LIBRARY_LIMIT)throw Error('Thư viện tối đa 100 mẫu.');
 const copies=models.map(a=>({...a,id:newLibraryId()}));await writeLibrary(copies);for(const a of copies)registerCustom(a);filter='Thư viện của tôi';renderCategories();renderCatalog();libraryStatus(customLibrary.size+' mẫu đã lưu');notify('Đã nhập '+copies.length+' mẫu.');
 }catch(e){libraryStatus(e.message);notify(e.message)}finally{libraryBusy=false;$('customImportFile').value='';}
}
function exportCustomLibrary(){
 if(!libraryReady||libraryBusy)return;
 const blob=new Blob([JSON.stringify({format:'robolab-custom-library-v1',models:[...customLibrary.values()]})],{type:'application/json'});
 if(blob.size>45*1024*1024)return notify('File thư viện vượt 45 MB. Hãy giảm số mẫu.');
 downloadBlob(blob,'robolab-custom-library.json');notify('Đã xuất thư viện.');
}
function customCard(a){
 const wrap=document.createElement('div');wrap.className='imported-card-wrap';const b=document.createElement('button');b.className='part-card imported-card';b.draggable=true;b.title=a.description||a.name;
 const plus=document.createElement('span');plus.className='plus';plus.textContent='+';
 const mini=document.createElement('div');mini.className='mini';const img=document.createElement('img');img.alt='';img.src=thumbs[a.id]||thumbs[a.type];mini.append(img);
 const name=document.createElement('strong');name.textContent=a.name;const desc=document.createElement('small');desc.textContent=a.description||'Linh kiện tự thiết kế';b.append(plus,mini,name,desc);
 b.onclick=()=>addPart(a.id);b.ondragstart=e=>{e.dataTransfer.setData('text/plain',a.id);e.dataTransfer.effectAllowed='copy'};
 const menu=document.createElement('button');menu.type='button';menu.className='asset-menu';menu.textContent='⋮';menu.title='Quản lý linh kiện';menu.setAttribute('aria-label','Quản lý '+a.name);menu.onclick=()=>openLibraryDialog(null,a.id);wrap.append(b,menu);return wrap;
}
function renderCatalog(){if(assemblyActiveV59C()){assemblyCatalogV59C();return;}const query=$('search').value.toLowerCase().trim();const list=CATALOG.filter(d=>(filter==='Tất cả'||d.cat===filter)&& (d.name+' '+d.short+' '+d.cat).toLowerCase().includes(query));const custom=[...customLibrary.values()].filter(a=>(filter==='Tất cả'||filter==='Thư viện của tôi')&&(a.name+' '+a.description+' Thư viện của tôi').toLowerCase().includes(query));$('catalogCount').textContent=list.length+custom.length;$('catalog').replaceChildren(...list.map(d=>{const b=document.createElement('button');b.className='part-card'+(stepAssets.has(d.id)?' imported-card':'');b.dataset.v58Type=d.id;b.draggable=true;b.title='Thêm '+d.name;b.innerHTML='<span class="plus">+</span><div class="mini"><img alt="" src="'+thumbs[d.id]+'"></div><strong>'+d.name+'</strong><small>'+d.short+'</small>';b.addEventListener('click',()=>addPart(d.id));b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',d.id);e.dataTransfer.effectAllowed='copy'});if(!stepAssets.has(d.id))return b;const wrap=document.createElement('div');wrap.className='imported-card-wrap';const menu=document.createElement('button');menu.type='button';menu.className='asset-menu';menu.textContent='⋮';menu.title='Quản lý mô hình';menu.setAttribute('aria-label','Quản lý mô hình '+stepAssets.get(d.id).name);menu.onclick=()=>openAssetManager(d.id);wrap.append(b,menu);return wrap}));$('catalog').append(...custom.map(customCard));if(!list.length&&!custom.length)$('catalog').textContent='Không tìm thấy linh kiện.';visualMarkCatalogV58();}
function renderCategories(){const categories=['Tất cả','Vi điều khiển','Mạch điện','Cảm biến','Động cơ','Cơ khí','Mô hình nhập','Thiết kế 3D','Thư viện của tôi'];const select=document.createElement('select');select.id='componentCategoryV51';select.setAttribute('aria-label','Danh mục linh kiện');for(const name of categories){const option=document.createElement('option');option.value=name;option.textContent=name;select.append(option);}select.value=filter;select.onchange=()=>{filter=select.value;renderCatalog();};$('filters').replaceChildren(select);}
let inspectorTab='basic',inspectorPart=null;
const inspectorChoices=new Map();
function setInspectorTab(tab){
 tab=adaptiveTabV621(tab,!!state.lesson&&!assemblyActiveV59C());
 if(tab!=='machine')clearMachiningPreview();inspectorTab=tab;
 const nav=$('inspectorTabs');if(!nav)return;
 for(const b of nav.querySelectorAll('[data-inspector-tab]')){
  const active=b.dataset.inspectorTab===tab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;
 }
 for(const p of $('selection').querySelectorAll('[data-inspector-pane]'))p.hidden=p.dataset.inspectorPane!==tab;
}
function rememberInspectorChoices(panel){
 for(const s of panel.querySelectorAll('select[data-remember]'))inspectorChoices.set(s.dataset.remember,s.value);
}
function finishInspector(panel,p){
 const basic=document.createElement('section');basic.dataset.inspectorPane='basic';basic.id='inspector-pane-basic';basic.setAttribute('role','tabpanel');basic.setAttribute('aria-labelledby','inspector-tab-basic');
 const assembly=panel.querySelector(':scope > .assembly-properties');
 for(const child of [...panel.children])if(child!==assembly)basic.append(child);
 panel.prepend(basic);
 if(assembly){
  const groups=[...assembly.querySelectorAll(':scope > .anchor-properties')];
  for(const [i,key] of ['precision','anchor','joint'].entries()){
   const pane=document.createElement('section');pane.dataset.inspectorPane=key;pane.id='inspector-pane-'+key;pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby','inspector-tab-'+key);
   if(groups[i])pane.append(groups[i]);panel.append(pane);
  }
  assembly.dataset.inspectorPane='assembly';assembly.id='inspector-pane-assembly';assembly.setAttribute('role','tabpanel');assembly.setAttribute('aria-labelledby','inspector-tab-assembly');
 }
 for(const pane of panel.querySelectorAll('[data-inspector-pane]')){
  const key=pane.dataset.inspectorPane;
  let n=0;for(const s of pane.querySelectorAll('select')){
   // Preserve target/axis/type choices across edits, but not the anchor edit selector,
   // whose dependent fields must be populated by its own change handler.
   if(s.getAttribute('aria-label')==='Điểm gắn nguồn')continue;
   s.dataset.remember=key+':'+n++;const v=inspectorChoices.get(s.dataset.remember);
   if(v!==undefined&&[...s.options].some(o=>o.value===v))s.value=v;
  }
  const kind=pane.querySelector('select[aria-label="Loại khớp"]');if(kind&&kind.value==='prismatic')kind.onchange();
 }
 renderMachining(panel,p);const nav=$('inspectorTabs');nav.hidden=false;setInspectorTab(inspectorTab);
}
let machiningPreview=null;
function clearMachiningPreview(){
 if(!machiningPreview)return;
 const {g,hidden}=machiningPreview;g.removeFromParent();g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
 for(const model of hidden)model.visible=true;
 machiningPreview=null;
}
function eligibleMachining(p){return p&&isGeometry(p.type)&&component(allJoints(),p.id).size===1&&!anchors().some(a=>a.partId===p.id)&&!state.wires.some(w=>[w.a,w.b].some(k=>k.startsWith(p.id+':')));}
function renderMachining(panel,p){
 const pane=document.createElement('section');pane.dataset.inspectorPane='machine';pane.id='inspector-pane-machine';pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby','inspector-tab-machine');
 const block=document.createElement('div');block.className='anchor-properties machining-properties';
 const h=document.createElement('h3');h.textContent='Gia công 3D (Boolean)';block.append(h);
 const note=document.createElement('p');note.textContent='Chọn hai khối thiết kế độc lập, chưa có điểm gắn hoặc liên kết. Kết quả giữ vị trí và màu khối chính; khối công cụ sẽ bị xóa khi áp dụng.';block.append(note);
 if(!isGeometry(p.type)){const msg=document.createElement('p');msg.textContent='Chọn khối trong danh mục Thiết kế 3D để gia công.';block.append(msg);pane.append(block);panel.append(pane);return;}
 const target=document.createElement('select'),op=document.createElement('select');target.setAttribute('aria-label','Khối công cụ');op.setAttribute('aria-label','Phép toán Boolean');
 const option=(s,v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;s.append(o)};
 option(target,'','-- Chọn khối công cụ --');
 for(const q of state.parts)if(q.id!==p.id&&eligibleMachining(q))option(target,q.id,q.id.toUpperCase()+' · '+defs[q.type].name+(q.booleanMesh?' (đã gia công)':''));
 option(op,'union','Hợp khối (Union)');option(op,'subtract','Trừ khối / khoan lỗ');option(op,'intersect','Giao khối (Intersect)');
 const status=document.createElement('p');status.className='machining-status';status.setAttribute('role','status');
 const row=document.createElement('div');row.className='assembly-actions';
 const button=(t,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=fn;row.append(b);return b};
 const calculate=(preview)=>{
  clearMachiningPreview();
  const q=state.parts.find(q=>q.id===target.value);
  if(mode!=='build'||!eligibleMachining(p)||!eligibleMachining(q)||p.id===q?.id){status.textContent='Chọn hai khối thiết kế độc lập trong chế độ Lắp ráp.';return;}
  try{
   const positions=booleanMesh(p,q,op.value);
   if(preview){
    const {g}=meshModel(positions,geometryParams(p.type,p.geometry).color);
    g.position.set(p.x,p.y,p.z);g.rotation.set((p.rx||0)*Math.PI/180,p.r*Math.PI/180,(p.rz||0)*Math.PI/180);
    const hidden=[modelMap.get(p.id).g,modelMap.get(q.id).g];for(const m of hidden)m.visible=false;
    assembly.add(g);machiningPreview={g,hidden};status.textContent='Xem trước: '+positions.length/9+' tam giác. Chưa thay đổi dự án.';return;
   }
   stop(false);checkpoint();p.booleanMesh=positions;state.parts=state.parts.filter(k=>k.id!==q.id);selected=p.id;rebuild();updateUI();autoSave();notify('Đã áp dụng phép toán Boolean.');
  }catch(e){status.textContent=e.message;notify(e.message);}
 };
 button('Xem trước',()=>calculate(true));button('Áp dụng phép toán',()=>calculate(false));button('Hủy xem trước',()=>{clearMachiningPreview();status.textContent='Đã hủy xem trước.'});
 target.onchange=op.onchange=()=>{clearMachiningPreview();status.textContent=''};
 const hollow=document.createElement('div');hollow.className='anchor-properties';
 const hh=document.createElement('h3');hh.textContent='Tạo hộp rỗng (mở phía trên)';hollow.append(hh);
 const thickness=document.createElement('input');thickness.type='number';thickness.min='.1';thickness.step='.1';thickness.value='.2';thickness.setAttribute('aria-label','Độ dày thành hộp (cm)');
 const hl=document.createElement('label');hl.textContent='Độ dày thành (cm)';hl.append(thickness);hollow.append(hl);
 const hb=document.createElement('button');hb.type='button';hb.className='geometry-apply';hb.textContent='Tạo hộp rỗng';
 hb.disabled=p.type!=='geo-box'||!!p.booleanMesh;
 hb.onclick=()=>{
  clearMachiningPreview();if(mode!=='build'||!eligibleMachining(p))return notify('Khối phải độc lập và chưa có điểm gắn.');
  try{const d=geometryParams(p.type,p.geometry),t=Number(thickness.value);if(!Number.isFinite(t)||t<.1||d.x-2*t<.1||d.z-2*t<.1||d.y-t<.1||d.y-t+.1>100)throw Error('Độ dày không phù hợp với kích thước hộp.');
   const m=pose(p).multiply(new T.Matrix4().makeTranslation(0,t,0)),q={type:'geo-box',geometry:{x:d.x-2*t,y:d.y-t+.1,z:d.z-2*t,color:d.color},x:0,y:0,z:0,r:0};
   writePose(q,m);const positions=booleanMesh(p,q,'subtract');stop(false);checkpoint();p.booleanMesh=positions;rebuild();updateUI();autoSave();notify('Đã tạo hộp rỗng.');
  }catch(e){status.textContent=e.message;notify(e.message)}
 };hollow.append(hb);
 block.append(target,op,row,status,hollow);pane.append(block);panel.append(pane);
}
function renderGeometryProperties(panel,p){
 const params=geometryParams(p.type,p.geometry),section=document.createElement('section');
 section.className='step-properties geometry-properties';
 const title=document.createElement('h3');title.textContent='Thiết kế khối 3D';section.append(title);
 const note=document.createElement('p');note.textContent='Kích thước toàn phần (cm). Khối trụ, cầu và nón có thể co giãn theo từng trục.';section.append(note);
 const row=document.createElement('div');row.className='geometry-dimensions';
 const fields=['x','y','z'].map(k=>{const l=document.createElement('label');l.textContent=k.toUpperCase();const input=document.createElement('input');input.type='number';input.min='.1';input.max='100';input.step='.1';input.value=params[k];l.append(input);row.append(l);return input});
 const color=document.createElement('input');color.type='color';color.value=params.color;color.setAttribute('aria-label','Màu khối thiết kế');
 const colorRow=document.createElement('label');colorRow.className='step-material-row';colorRow.textContent='Màu vật liệu';colorRow.append(color);
 const angles=document.createElement('div');angles.className='geometry-dimensions';
 for(const [label,k] of [['RX','rx'],['RY','r'],['RZ','rz']]){
  const l=document.createElement('label');l.textContent=label+' (°)';const i=document.createElement('input');i.type='number';i.step='15';i.value=Number((p[k]||0).toFixed(3));i.onchange=()=>{if(i.value.trim()===''||!Number.isFinite(Number(i.value)))return;stop(false);checkpoint();transformPart(p,q=>{q[k]=Number(i.value)%360});rebuild();updateUI();autoSave()};l.append(i);angles.append(l);
 }
 const apply=document.createElement('button');apply.type='button';apply.className='geometry-apply';apply.textContent='Áp dụng kích thước và màu';
 apply.onclick=()=>{
  try{
   const values=fields.map(i=>i.value.trim()===''?NaN:Number(i.value));const next=geometryParams(p.type,{x:values[0],y:values[1],z:values[2],color:color.value});
   stop(false);checkpoint();p.geometry=next;rebuild();updateUI();autoSave();notify('Đã cập nhật khối 3D.');
  }catch(e){notify(e.message)}
 };
 const reset=document.createElement('button');reset.type='button';reset.className='geometry-reset';reset.textContent='Kích thước và màu mặc định';reset.onclick=()=>{stop(false);checkpoint();p.geometry=geometryParams(p.type);rebuild();updateUI();autoSave()};
 if(p.booleanMesh){for(const f of fields)f.disabled=true;apply.textContent='Áp dụng màu';reset.disabled=true;note.textContent='Khối đã gia công: kích thước gốc bị khóa; có thể đổi màu và tiếp tục phép Boolean.';}const save=document.createElement('button');save.type='button';save.className='geometry-apply';save.textContent='Lưu vào thư viện của tôi';save.onclick=()=>openLibraryDialog(p);section.append(row,colorRow,apply,reset,angles,save);panel.append(section);
}
function renderInspector(){if(assemblyActiveV59C()){assemblyInspectorV59C();return;}clearMachiningPreview();const p=state.parts.find(p=>p.id===selected);let panel=$('selection');if(inspectorPart===p?.id)rememberInspectorChoices(panel);else{inspectorChoices.clear();inspectorPart=p?.id;inspectorTab='basic'}panel.replaceChildren();if(!p){$('inspectorTabs').hidden=true;panel.innerHTML='<p class="selected-description">Chọn linh kiện trên bàn để xem và chỉnh thuộc tính.</p>';return}const d=defs[p.type];panel.innerHTML='<div class="part-identity"><img src="'+thumbs[p.type]+'" alt=""><div><strong>'+d.name+'</strong><small>'+d.short+'</small></div></div><p class="selected-description">'+d.desc+'</p><div class="properties"><span class="prop-label">Vị trí lắp ráp (cm)</span><div class="inputs"><label class="input-wrap"><span>X</span><input id="propX" type="number" step=".1" value="'+p.x.toFixed(1)+'"></label><label class="input-wrap"><span>Y</span><input id="propY" type="number" step=".1" min="0" value="'+p.y.toFixed(1)+'"></label><label class="input-wrap"><span>Z</span><input id="propZ" type="number" step=".1" value="'+p.z.toFixed(1)+'"></label></div><label class="input-wrap inspector-yaw"><span>Y°</span><input id="propR" type="number" step="15" value="'+Number(p.r.toFixed(3))+'"></label><span class="prop-label">Xoay linh kiện</span><div class="rot-row"><button id="leftRot">↶ 90°</button><button id="rightRot">↷ 90°</button></div><span class="prop-label">Chân kết nối</span><div class="pin-list" id="pinList"></div><span class="prop-label">Màu dây</span><div class="wire-color-row" id="wireColors"></div></div>';if(isGeometry(p.type)&&p.customName){panel.querySelector('.part-identity strong').textContent=p.customName;panel.querySelector('.selected-description').textContent=p.customDescription||d.desc;}for(const [id,attr] of [['propX','x'],['propY','y'],['propZ','z'],['propR','r']])$(id).onchange=e=>{const v=Number(e.target.value);if(!Number.isFinite(v))return;stop(false);checkpoint();transformPart(p,q=>{q[attr]=attr==='y'?Math.max(0,v):v});rebuild();updateUI();autoSave()};$('leftRot').onclick=()=>rotatePart(-90);$('rightRot').onclick=()=>rotatePart(90);const ps=[...pinMap.keys()].filter(k=>k.startsWith(p.id+':'));$('pinList').replaceChildren(...ps.map(key=>{let b=document.createElement('button');b.textContent=key.split(':')[1];b.className=pendingPin===key?'active':'';b.onclick=()=>{if(tool!=='wire')setMode('wire');pinClick(key)};return b}));if(!ps.length)$('pinList').textContent='Không có chân điện';$('wireColors').replaceChildren(...palette.map(color=>{const b=document.createElement('button');b.className='wire-swatch'+(color===wireColor?' active':'');b.style.backgroundColor=color;b.title='Chọn màu dây '+color;b.setAttribute('aria-label',b.title);b.onclick=()=>{wireColor=color;renderInspector()};return b}));if(stepAssets.has(p.type)){
 const props=document.createElement('section');props.className='step-properties';
 props.innerHTML='<span class="prop-label">Góc xoay 3 trục (°)</span><div class="step-axis-grid"><label class="input-wrap"><span>X</span><input id="stepRX" type="number" step="15"></label><label class="input-wrap"><span>Y</span><input id="stepRY" type="number" step="15"></label><label class="input-wrap"><span>Z</span><input id="stepRZ" type="number" step="15"></label></div><div class="step-material-row"><label for="stepColor">Màu vật liệu</label><input id="stepColor" type="color"><button id="stepColorReset" type="button">Mặc định</button></div>';
 panel.append(props);
 for(const [id,k] of [['stepRX','rx'],['stepRY','r'],['stepRZ','rz']]){
  const el=$(id);el.value=Number((p[k]||0).toFixed(3));el.onchange=()=>{if(!el.value||!Number.isFinite(Number(el.value)))return;stop(false);checkpoint();transformPart(p,q=>{q[k]=Number(el.value)%360});rebuild();updateUI();autoSave()};
 }
 $('stepColor').value=p.stepColor||DEFAULT_STEP_COLOR;
 $('stepColor').onchange=e=>{stop(false);checkpoint();p.stepColor=e.target.value;rebuild();updateUI();autoSave()};
 $('stepColorReset').onclick=()=>{stop(false);checkpoint();delete p.stepColor;rebuild();updateUI();autoSave()};
 }
 if(isGeometry(p.type))renderGeometryProperties(panel,p);
 renderAssemblyProperties(panel,p);if(p.type==='button'){const t=document.createElement('button');t.className='check-button';t.textContent=p.closed?'Nhả nút':'Nhấn nút';t.onclick=()=>togglePhysicalButton(p);panel.append(t)}finishInspector(panel,p)}
function rotatePart(angle){const p=state.parts.find(p=>p.id===selected);if(!p)return;stop(false);checkpoint();transformPart(p,q=>{q.r=(q.r+angle+360)%360});rebuild();updateUI();autoSave()}
function renderOutliner(){$('outliner').replaceChildren(...state.parts.map(p=>{const b=document.createElement('button');b.className='outliner-row'+(selected===p.id?' active':'');b.innerHTML='<span class="layer-symbol">▧</span><span>'+defs[p.type].name+'</span><span>'+p.id.toUpperCase()+'</span>';if(isGeometry(p.type)&&p.customName)b.children[1].textContent=p.customName;b.onclick=()=>selectPart(p.id);return b}));$('partCount').textContent=state.parts.length}
function renderNets(){$('netPanel').replaceChildren(...state.wires.map(w=>{let row=document.createElement('div');row.className='net-row';const dot=document.createElement('span');dot.className='net-dot';dot.style.backgroundColor=w.color;const label=document.createElement('span');label.textContent=displayPin(w.a)+' ↔ '+displayPin(w.b);const b=document.createElement('button');b.textContent='Xóa';b.onclick=()=>{stop(false);checkpoint();state.wires=state.wires.filter(x=>x.id!==w.id);drawWires();updateUI();autoSave()};row.append(dot,label,b);return row}));if(!state.wires.length)$('netPanel').textContent='Chưa có kết nối.'}
function updateUI(){refreshLessonBadge();refreshSimulationPanel();$('projectTitle').textContent=robolabDisplayTitle(state.title);$('stats').textContent=state.parts.length+' linh kiện · '+state.wires.length+' dây · '+allJoints().length+' liên kết';renderInspector();renderOutliner();renderNets();showChecks(validateCircuit());$('undo').disabled=!history.length;$('redo').disabled=!future.length}
function setTool(t){if(assemblyActiveV59C())t='orbit';tool=t;pendingPin=null;document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));highlightSelection();updateWirePrompt();$('hint').textContent=t==='wire'?'Chọn hai chân linh kiện để tạo dây nối':t==='orbit'?'Kéo để xoay · Cuộn để thu phóng':'Kéo linh kiện để di chuyển · Kéo nền để xoay · Cuộn để zoom'}
function updateWirePrompt(){$('wirePrompt').hidden=tool!=='wire'||mode==='test';$('wirePrompt').textContent=pendingPin?'Chân đã chọn: '+displayPin(pendingPin)+' — chọn chân tiếp theo':'Chọn 2 chân trên bàn hoặc trong bảng Chi tiết';renderInspector()}
function showTab(t){$('simPanel').hidden=t!=='serial';tab=t;$('consoleBody').hidden=t!=='serial';$('codePanel').hidden=t!=='code';$('netPanel').hidden=t!=='net';['Serial','Code','Net'].forEach(x=>$('tab'+x).classList.toggle('active',t===x.toLowerCase()));$('clearConsole').hidden=t!=='serial'}
function setMode(m){if(assemblyActiveV59C()&&m!=='build'&&!(m==='test'&&assemblyDemoAllowedV59D()))return notify('Thoát bài lắp ráp trước khi chuyển chế độ.');if((m==='test')!==(mode==='test'))clearSimV57();if(running&&(m==='wire'||mode==='test'||m==='test'))stop(false);if(mode==='test')exitTest();mode=m;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===m));if(m==='wire'){setTool('wire');showTab('net')}else if(m==='code'){setTool('select');showTab('code')}else if(m==='test'){setTool('orbit');enterTest()}else{setTool('select');showTab('serial')}$('sceneLabel').textContent=m==='test'?'Sân thử robot':'Bàn thực hành 3D';refreshCollisions()}
function notify(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2500)}
function log(msg,kind=''){const row=document.createElement('div');row.className='log-line '+kind;const t=document.createElement('span');t.className='timestamp';t.textContent=new Date().toLocaleTimeString('vi-VN',{hour12:false});row.append(t,document.createTextNode(msg));$('consoleBody').append(row);while($('consoleBody').children.length>100)$('consoleBody').firstChild.remove();$('consoleBody').scrollTop=$('consoleBody').scrollHeight}
function circuit(includeSwitches=true){const parent=new Map([...pinMap.keys()].map(k=>[k,k]));function root(k){if(!parent.has(k))return null;let p=parent.get(k);if(k!==p){p=root(p);parent.set(k,p)}return p}function join(a,b){const x=root(a),y=root(b);if(x&&y&&x!==y)parent.set(x,y)}for(const w of state.wires)join(w.a,w.b);for(const p of state.parts){if(p.type==='uno')join(p.id+':GND',p.id+':GND2');if(p.type==='bread'){for(let i=1;i<=14;i++){for(const s of ['abcde','fghij'])for(const ch of s.slice(1))join(p.id+':'+s[0]+i,p.id+':'+ch+i)}for(const r of ['P+','P-','N+','N-'])for(let i=2;i<=14;i++)join(p.id+':'+r+'1',p.id+':'+r+i)}if(includeSwitches&&p.type==='button'&&p.closed)join(p.id+':1',p.id+':2')}return{root}}
function electrical(c){return resolveNets(c,state.parts,signals,pinName,pinModes);}
function resistPath(c,start,target){for(const r of state.parts.filter(p=>p.type==='resistor')){const a=c.root(r.id+':1'),b=c.root(r.id+':2');if((a===start&&target.has(b))||(b===start&&target.has(a)))return true}return false}
function validateCircuit(){const list=[];const c=circuit();const e=electrical(c);if([...e.high].some(k=>k&&e.low.has(k)))list.push({warn:true,msg:'Có ngắn mạch giữa nguồn/tín hiệu HIGH và GND/LOW.'});if(!state.parts.length)list.push({warn:true,msg:'Bàn trống, hãy thêm linh kiện.'});if(!state.parts.some(x=>x.type==='uno')&&!state.parts.some(x=>x.type==='battery'))list.push({warn:true,msg:'Chưa có nguồn điện hoặc Arduino.'});if(state.parts.length&&!state.wires.length)list.push({warn:true,msg:'Chưa có dây nối. Chọn chế độ Đấu dây.'});for(const p of state.parts.filter(p=>p.type==='led')){const a=c.root(p.id+':A'),k=c.root(p.id+':K');const hasResistor=state.parts.some(r=>r.type==='resistor'&&[c.root(r.id+':1'),c.root(r.id+':2')].some(s=>s===a||s===k));if(!hasResistor)list.push({warn:true,msg:'LED cần điện trở hạn dòng nối tiếp.'});if(!state.wires.some(w=>w.a===p.id+':A'||w.b===p.id+':A')||!state.wires.some(w=>w.a===p.id+':K'||w.b===p.id+':K'))list.push({warn:true,msg:'LED chưa nối đủ 2 chân (hoặc nối qua breadboard chưa được xác nhận).'});}for(const p of state.parts.filter(p=>p.type==='motor')){if(state.wires.some(w=>[w.a,w.b].some(k=>k.startsWith(p.id+':'))&&[w.a,w.b].some(k=>/^p\d+:D\d+$/.test(k))))list.push({warn:true,msg:'Motor nối trực tiếp GPIO: cần driver động cơ.'})}
 for(const w of state.wires){const keys=[w.a,w.b];if(keys.some(k=>k.endsWith(':+')&&state.parts.find(p=>p.id===k.split(':')[0])?.type==='battery')&&keys.some(k=>k.endsWith(':5V')||k.endsWith(':3V3')))list.push({warn:true,msg:'Nguồn pin 6 V không được nối trực tiếp vào chân nguồn 5 V/3,3 V.'})}
 if(!list.length)list.push({warn:false,msg:'Không phát hiện lỗi kết nối cơ bản.'});list.push({warn:false,msg:'Kiểm tra giới hạn: chưa phân tích dòng điện SPICE.'});return list}
function showChecks(list){const warn=list.some(x=>x.warn);$('checkPill').textContent=warn?'Cần xem lại':'Cơ bản OK';$('checkPill').classList.toggle('warn',warn);const wrap=document.createElement('div');wrap.className='check-list';for(const x of list){const div=document.createElement('div');div.className='check-item'+(x.warn?' warn':'');const mark=document.createElement('span');mark.textContent=x.warn?'!':'✓';div.append(mark,document.createTextNode(x.msg));wrap.append(div)}$('checks').replaceChildren(wrap)}
function applySignals(){
 const c=circuit(),e=electrical(c);
 for(const p of state.parts){
  const model=modelMap.get(p.id);
  if(p.type==='led'){const duty=running?ledDuty(c,e,state.parts,p):0,lm=model?.extras.ledmat;if(lm){lm.emissiveIntensity=4.5*duty;lm.color.set('#af2537').lerp(new T.Color('#ff3d22'),duty);}}
  if(p.type==='button'&&model?.extras.buttonCap)model.extras.buttonCap.position.y=p.closed?.55:.65;
 }
 updateDevices(c,e);
}
function updateDevices(c,e){
 if(running&&mazeRoute)return;
 const uno=state.parts.find(p=>p.type==='uno'),channels=motorChannels(c,e,state.parts);deviceStates=new Map();
 for(const p of state.parts){
  if(p.type==='driver'){const a=channels.get(p.id+':A'),b=channels.get(p.id+':B');deviceStates.set(p.id,{label:'L298N',text:running&&a.powered?'A '+Math.round(a.speed*100)+'% · B '+Math.round(b.speed*100)+'%':'Không cấp nguồn / dừng'});}
  if(p.type==='motor'){const speed=running?motorState(c,channels,p):0;deviceStates.set(p.id,{label:'DC Motor',speed,text:speed?Math.round(Math.abs(speed)*100)+'% · '+(speed>0?'Thuận':'Nghịch'):'Dừng'});}
  if(p.type==='servo'){const angle=running?servoState(c,e,p,uno,servoCommands,pinName):null;const pivot=modelMap.get(p.id)?.extras.servoPivot;if(pivot)pivot.rotation.y=(angle??90)*Math.PI/180;deviceStates.set(p.id,{label:'SG90',angle,text:angle===null?'Chưa cấp nguồn / tín hiệu':angle+'°'});}
  if(p.type==='ir'){const on=running&&powered(c,e,p);deviceStates.set(p.id,{label:'IR 5CH',text:on?(mode==='test'?irValues(p).map(v=>v===null?'–':v).join(' · '):'Đặt trên sân thử'):'Dừng / thiếu nguồn'});}
  if(p.type==='sensor'){const on=running&&powered(c,e,p);deviceStates.set(p.id,{label:'HC-SR04',text:(mode==='test'&&activeRobot?'Tự đo trên sân thử':(sensorDistances.get(p.id)??50)+' cm')+' · '+(on?'Có nguồn':'Dừng / thiếu nguồn')});}
 }
}
function trackTrigger(n,previous,value){
 if(previous===value)return;const uno=state.parts.find(p=>p.type==='uno');if(!uno)return;
 const c=circuit(),e=electrical(c),root=c.root(uno.id+':'+pinName(n));if(!root)return;
 for(const p of state.parts.filter(p=>p.type==='sensor')){
  if(c.root(p.id+':TRIG')!==root||!powered(c,e,p))continue;
  if(value===255)sensorTriggers.set(p.id,{at:simElapsed,ready:false});
  else if(value===0){const t=sensorTriggers.get(p.id);if(t)t.ready=simElapsed-t.at>=.00999;}
 }
}
function readEcho(n,level,timeout){
 if(level!==1||pinModes.get(n)===1)return 0;
 const uno=state.parts.find(p=>p.type==='uno'),c=circuit(),e=electrical(c),root=uno?c.root(uno.id+':'+pinName(n)):null;if(!root)return 0;
 const matches=state.parts.filter(p=>p.type==='sensor'&&c.root(p.id+':ECHO')===root&&powered(c,e,p)&&sensorTriggers.get(p.id)?.ready);
 if(matches.length!==1)return 0;const p=matches[0];sensorTriggers.delete(p.id);return echoDuration(robotSensorDistance(p),timeout);
}
function refreshDevicePanel(){
 const panel=$('simDevices');if(!panel)return;
 const rows=state.parts.filter(p=>['motor','servo','sensor','driver','ir'].includes(p.type));
 const key=mode+'|'+Boolean(activeRobot)+'|'+rows.map(p=>p.id+':'+p.type).join('|');
 if(panel.dataset.key!==key){
  panel.dataset.key=key;panel.replaceChildren();
  for(const p of rows){const row=document.createElement('div');row.className='sim-device-row';row.dataset.device=p.id;const name=document.createElement('b');name.textContent=defs[p.type].name+' · '+p.id.toUpperCase();const status=document.createElement('span');status.className='sim-device-status';row.append(name,status);
   if(p.type==='sensor'&&!(mode==='test'&&activeRobot)){const label=document.createElement('label');label.textContent='Khoảng cách (cm) ';const input=document.createElement('input');input.type='number';input.min='2';input.max='400';input.step='1';input.value=sensorDistances.get(p.id)??50;input.onchange=()=>{const v=Number(input.value);if(!Number.isFinite(v)||v<2||v>400){input.value=sensorDistances.get(p.id)??50;return notify('Khoảng cách từ 2 đến 400 cm.');}clearSimV57();sensorDistances.set(p.id,v);applySignals();refreshDevicePanel();};label.append(input);row.append(label);}
   panel.append(row);
  }
 }
 for(const row of panel.children)row.querySelector('.sim-device-status').textContent=deviceStates.get(row.dataset.device)?.text||'Chưa chạy';
}
function assertSignalSafety(){const e=electrical(circuit());if(e.conflicts.size)throw Error('Phát hiện ngắn mạch trong mô phỏng.');}
function togglePhysicalButton(p){
 if(!p||p.type!=='button')return;
 if(!running)checkpoint();
 p.closed=!p.closed;applySignals();autoSave();
 if(running){log('Nút '+p.id.toUpperCase()+': '+(p.closed?'đóng':'mở'));try{assertSignalSafety()}catch(e){log(e.message,'err');stop(false);notify(e.message);}}
 renderInspector();refreshSimulationPanel();showChecks(validateCircuit());
}
let runtime=null,paused=false,remaining=0,due=0,scheduledDelay=0,simElapsed=0;
const pinModes=new Map(),virtualInputs=new Map(),servoCommands=new Map(),sensorDistances=new Map(),sensorTriggers=new Map();let deviceStates=new Map();
function pinName(n){return n>=14?'A'+(n-14):'D'+n;}
function refreshSimulationPanel(){if(assemblyActiveV59C())assemblyDemoStatusV59D();refreshJointMonitor();refreshRobotMonitor();
 const panel=$('simPins');if(!panel)return;
 $('simStatus').textContent=running?(paused?'Tạm dừng':'Đang chạy'):'Đã dừng';
 $('simTime').textContent=Number(simElapsed.toFixed(3))+' ms';
 $('simPause').disabled=!running||(!runtime&&!mazeRoute);$('simPause').textContent=paused?'Tiếp tục':'Tạm dừng';
 const c=circuit(),e=electrical(c);updateDevices(c,e);refreshDevicePanel();$('simPower').textContent=running?(e.conflicts.size?'Xung đột tín hiệu':'Nguồn logic đang hoạt động'):'Nguồn mô phỏng tắt';for(const row of panel.children){const n=Number(row.dataset.pin),m=pinModes.get(n),v=signals[n];row.querySelector('.sim-pin-mode').textContent=m===1?(PWM_PINS.has(n)?'OUT/PWM':'OUT'):m===2?'PULLUP':'IN';row.querySelector('.sim-pin-value').textContent=m===1?(v===undefined?'0':String(v))+(PWM_PINS.has(n)?' · '+Math.round((v||0)/255*100)+'%':''):String(readSimPin(n,n>=14));} $('simInputState').textContent=virtualInputs.has(Number($('simInputPin').value))?'Đang ghi đè đầu vào':'Đọc từ mạch nối';
}
function irValues(p){const g=modelMap.get(p.id)?.g;if(!g||mode!=='test')return Array(5).fill(null);assembly.updateMatrixWorld(true);const dir=new T.Vector3(0,-1,0).transformDirection(g.matrixWorld);return Array.from({length:5},(_,i)=>irSurface(arenaLayout(),g.localToWorld(new T.Vector3((i-2)*1.5,-.28,0)),dir));}
function readSimPin(n,analog=false){
 if(pinModes.get(n)===1)return analog?Math.round((signals[n]||0)*1023/255):Number((signals[n]||0)>0);
 if(virtualInputs.has(n)){const v=virtualInputs.get(n);return analog?v:Number(v>511);}
 const uno=state.parts.find(p=>p.type==='uno'),c=circuit(),k=uno?c.root(uno.id+':'+pinName(n)):null,{high,low}=electrical(c);
 const e=electrical(c);if(k&&running&&mode==='test'){const matches=[];for(const p of state.parts.filter(p=>p.type==='ir'&&powered(c,e,p))){for(let i=0;i<5;i++)if(c.root(p.id+':S'+(i+1))===k)matches.push(irValues(p)[i]);}if(matches.length===1&&matches[0]!==null)return analog?matches[0]*1023:matches[0];}
 const value=readNet(e,k);
 return analog?Math.round(value*1023/255):Number(value>=128);
}
function buildSimulationPanel(){
 const panel=$('simPins');panel.replaceChildren();
 for(let n=0;n<20;n++){const row=document.createElement('div');row.className='sim-pin-row';row.dataset.pin=n;const name=document.createElement('b');name.textContent=pinName(n)+(PWM_PINS.has(n)?' ~':'');const mode=document.createElement('span');mode.className='sim-pin-mode';const value=document.createElement('span');value.className='sim-pin-value';row.append(name,mode,value);panel.append(row);}
 const input=$('simInputPin');for(let n=0;n<20;n++){const o=document.createElement('option');o.value=n;o.textContent=pinName(n);input.append(o);}
 $('simInputSet').onclick=()=>{const n=Number(input.value),v=Number($('simInputValue').value);if(!Number.isInteger(v)||v<0||v>1023)return notify('Nhập giá trị từ 0 đến 1023.');clearSimV57();virtualInputs.set(n,v);refreshSimulationPanel();};
 $('simInputClear').onclick=()=>{clearSimV57();virtualInputs.delete(Number(input.value));refreshSimulationPanel();};
 input.onchange=()=>{if(virtualInputs.has(Number(input.value)))$('simInputValue').value=virtualInputs.get(Number(input.value));refreshSimulationPanel()};$('simPause').onclick=toggleSimulationPause;refreshSimulationPanel();
}
function scheduleRuntime(delay,wait=delay){
 scheduledDelay=delay;remaining=wait;due=performance.now()+wait;
 timer=setTimeout(()=>{timer=null;if(!running||paused||!runtime)return;simElapsed+=scheduledDelay;advanceRuntime(scheduledDelay);},Math.max(1,wait));
}
function advanceRuntime(ms=0){
 if(!running||paused||!runtime)return;
 try{const step=runtime.next(ms);refreshSimulationPanel();scheduleRuntime(step.delay);}
 catch(e){log('Lỗi thực thi: '+e.message,'err');stop(false);notify(e.message);}
}
function toggleSimulationPause(){
 if(running&&mazeRoute){paused=!paused;refreshSimulationPanel();return;}
 if(!running||!runtime)return;
 if(!paused){remaining=Math.max(0,due-performance.now());clearTimeout(timer);timer=null;paused=true;log('Tạm dừng mô phỏng.');}
 else{paused=false;log('Tiếp tục mô phỏng.');scheduleRuntime(scheduledDelay,remaining);}
 refreshSimulationPanel();
}
function start(){if(assemblyActiveV59C()&&!assemblyDemoAllowedV59D())return notify('Lắp đủ mô hình và dùng nút Chạy thử mô hình.');
 if(running)return stop();
 clearSimV57();
 if(mode==='test'&&mazeStatus){endMechanics();resetRobotPose();}
 if(mode==='test'&&!activeRobot)return notify('Cấu hình xe hai bánh hoặc mở dự án mẫu V5 trước.');
 if(mode==='test'&&footprintBlocked({x:robotPosition.x,z:robotPosition.z,angle:robotAngle},robotFootprint,arenaLayout().obstacles,arenaLimits()))return notify('Vị trí xuất phát chồng lên vật cản hoặc thành sân. Hãy chỉnh sân.');
 state.code=$('code').value;autoSave();signals={};pinModes.clear();servoCommands.clear();sensorTriggers.clear();simElapsed=0;
 const checks=validateCircuit();showChecks(checks);
 if(checks.some(x=>x.warn&&(/ngắn mạch|trực tiếp GPIO|6 V không/.test(x.msg)))){log('Không chạy: kiểm tra kết nối điện trước.','err');showTab('serial');return notify('Mạch có lỗi cần xử lý trước.');}
 const unos=state.parts.filter(p=>p.type==='uno'),hasUno=unos.length>0,hasBattery=state.parts.some(p=>p.type==='battery');
 if(unos.length>1)return notify('V1 chỉ hỗ trợ một Arduino Uno trong dự án.');
 if(!hasUno&&!hasBattery)return notify('Thêm Arduino hoặc nguồn pin trước khi chạy.');
 try{runtime=hasUno?createRuntime(compileSketch(state.code),{
 mode(n,m){pinModes.set(n,m);if(m===1)signals[n]=0;else delete signals[n];applySignals();assertSignalSafety();},
 write(n,v,kind){if(pinModes.get(n)!==1)throw Error('Chân '+pinName(n)+' chưa được cấu hình OUTPUT.');const previous=signals[n]||0;signals[n]=outputValue(n,v,kind);trackTrigger(n,previous,signals[n]);applySignals();assertSignalSafety();},
 read:readSimPin,jointWrite:commandJoint,jointRead:readJoint,robotX(){return robotPosition.x;},robotZ(){return robotPosition.z;},robotHeading(){return ((robotAngle*180/Math.PI+180)%360+360)%360-180;},robotStuck(){return robotStall>=1.5?1:0;},robotClearance(){if(mode!=='test'||!activeRobot)throw Error('robotClearance cần xe trên sân thử.');return forwardClearance({x:robotPosition.x,z:robotPosition.z,angle:robotAngle},robotFootprint,20,arenaLayout().obstacles,arenaLimits());},servo(s,action){if(action==='detach'){servoCommands.delete(s);}else{servoCommands.set(s,{pin:s.pin,angle:s.angle});}applySignals();},pulse:readEcho,print(s){log(s,'ok')}
 }):null;}catch(e){log('Lỗi sketch: '+e.message,'err');showTab('serial');notify(e.message);return;}
 try{beginMechanics();}catch(e){runtime=null;return notify(e.message);}running=true;paused=false;beginSimV57();if(mode==='test')$('testPrompt').hidden=true;$('run').classList.add('running');$('run').innerHTML='■ &nbsp; Dừng mô phỏng';$('footerMessage').textContent='Đang mô phỏng logic';log('Bắt đầu mô phỏng Arduino V5.','ok');showTab('serial');applySignals();refreshSimulationPanel();if(runtime)advanceRuntime();
}
function stop(show=true){if(!show)clearSimV57();if(timer)clearTimeout(timer);timer=null;const was=running;running=false;paused=false;endMechanics();if(mode==='test')resetRobotPose();runtime=null;signals={};pinModes.clear();servoCommands.clear();sensorTriggers.clear();simElapsed=0;if($('run')){$('run').classList.remove('running');$('run').innerHTML='<span>▶</span> Chạy mô phỏng';$('footerMessage').textContent='Bàn thực hành sẵn sàng'}if(partsRoot)applySignals();refreshSimulationPanel();if(was&&show)log('Đã dừng mô phỏng.');if(simEvidenceV57||was)scheduleCodeGuideV56();}
let activeRobot=null,robotFootprint={cx:0,cz:0,hx:6,hz:5},robotHit=false,robotStall=0,robotDistance=0,robotBeam=null,robotMonitorAt=0;
let mazeRoute=null,mazeIndex=0,mazeLine=null,mazeGoalMesh=null,mazeRetries=0,mazeStatus='';
function configureRobot(){
 const motors=state.parts.filter(p=>p.type==='motor'),chassis=state.parts.filter(p=>p.type==='chassis');
 if(chassis.length!==1||motors.length!==2)return notify('Cần đúng một khung xe và hai Motor.');
 const left=motors.slice().sort((a,b)=>a.x-b.x)[0],right=motors.find(p=>p!==left);
 try{const cfg=validateRobot({chassis:chassis[0].id,left:left.id,right:right.id,leftSign:1,rightSign:1,track:Math.max(2,Math.abs(left.x-right.x)+4.48),speed:6},state.parts,joints(),motionJoints(),drives());stop(false);checkpoint();state.robot=cfg;autoSave();updateUI();notify('Đã cấu hình xe hai bánh theo vị trí X trái/phải.');}catch(e){notify(e.message);}
}
function resetRobotPose(){clearMazeRoute();const s=mode==='test'?arenaLayout().spawn:{x:0,z:0,angle:0};robotPosition.set(s.x,0,s.z);robotAngle=s.angle*Math.PI/180;robotSpeed=0;robotHit=false;robotStall=0;robotDistance=0;robotMonitorAt=0;if(assembly){assembly.position.copy(robotPosition);assembly.rotation.y=robotAngle;assembly.updateMatrixWorld(true);}if(robotBeam)robotBeam.visible=false;}
function robotSensorDistance(p){
 if(mode!=='test'||!activeRobot)return sensorDistances.get(p.id)??50;
 const g=modelMap.get(p.id)?.g;if(!g)return null;
 assembly.updateMatrixWorld(true);
 const origin=g.localToWorld(new T.Vector3(0,.94,-.13)),dir=new T.Vector3(0,1,0).transformDirection(g.matrixWorld);
 let nearest=Infinity;const pos=robotBeam?.geometry.attributes.position;for(const o of testObjects)o.updateWorldMatrix(true,false);
 const axis=new T.Vector3(0,0,1).transformDirection(g.matrixWorld);
 for(let i=0;i<7;i++){const rayDir=dir.clone().applyAxisAngle(axis,(i-3)*5*Math.PI/180);const ray=new T.Raycaster(origin,rayDir,0,400);const hit=ray.intersectObjects(testObjects,false)[0];if(hit)nearest=Math.min(nearest,hit.distance);if(pos){const end=origin.clone().addScaledVector(rayDir,hit?.distance??40);pos.setXYZ(i*2,origin.x,origin.y,origin.z);pos.setXYZ(i*2+1,end.x,end.y,end.z);}}
 if(pos){pos.needsUpdate=true;robotBeam.visible=false;}
 return Number.isFinite(nearest)?Math.max(2,nearest):null;
}
function refreshRobotMonitor(){
 const el=$('robotMonitor');if(!el)return;
 const cfg=activeRobot||state.robot;
 const name=id=>id?id.toUpperCase():'—';
 $('robotConfigStatus').textContent=cfg?'Trái '+name(cfg.left)+' · Phải '+name(cfg.right)+' · '+cfg.speed+' cm/s':'Chưa cấu hình xe';
 $('robotConfigure').disabled=running||mode!=='build';
 $('robotPositionInfo').textContent='X '+robotPosition.x.toFixed(1)+' · Z '+robotPosition.z.toFixed(1)+' cm · '+Math.round(robotAngle*180/Math.PI)+'°';
 $('robotDriveInfo').textContent=mazeStatus?mazeStatus:robotStall>=1.5?'Bị kẹt ≥ 1.5 giây':robotHit?'Va chạm – chặn chuyển động':running&&activeRobot?(paused?'Tạm dừng':'Đã đi '+robotDistance.toFixed(1)+' cm'):'Dừng';
 $('robotDriveInfo').classList.toggle('robot-hit',robotHit);
}
function advanceRobot(dt){
 if(!activeRobot)return;
 if(mazeRoute){advanceMaze(dt);return;}
 const cfg=activeRobot,l=(deviceStates.get(cfg.left)?.speed||0)*cfg.leftSign*cfg.speed,r=(deviceStates.get(cfg.right)?.speed||0)*cfg.rightSign*cfg.speed;
 const p={x:robotPosition.x,z:robotPosition.z,angle:robotAngle},motion=sweepRobot(p,l,r,cfg.track,dt,robotFootprint,arenaLayout().obstacles,arenaLimits()),next=motion.pose;
 const hit=motion.hit;
 if(hit){if(!robotHit)log('Sân thử: va chạm, chặn di chuyển.','err');robotHit=true;}
 else robotHit=false;
 robotDistance+=Math.hypot(next.x-p.x,next.z-p.z);robotPosition.set(next.x,0,next.z);robotAngle=next.angle;
 const oldStall=robotStall;robotStall=stuckTime(robotStall,dt,l,r,p,{x:robotPosition.x,z:robotPosition.z,angle:robotAngle},cfg.track);if(oldStall<1.5&&robotStall>=1.5)log('Robot bị kẹt trên 1.5 giây.','err');
 assembly.position.copy(robotPosition);assembly.rotation.y=robotAngle;assembly.updateMatrixWorld(true);
 if(performance.now()-robotMonitorAt>150){robotMonitorAt=performance.now();refreshRobotMonitor();const s=state.parts.find(p=>p.type==='sensor');if(!s||!powered(circuit(),electrical(circuit()),s)){if(robotBeam)robotBeam.visible=false;}}
}


function clearMazeRoute(){mazeRoute=null;mazeIndex=0;mazeRetries=0;mazeStatus='';if(mazeLine){scene.remove(mazeLine);mazeLine.geometry.dispose();mazeLine.material.dispose();mazeLine=null;}}
function mazePose(){return {x:robotPosition.x,z:robotPosition.z,angle:robotAngle};}
function planMaze(){
 mazeRoute=mazePlan(arenaLayout(),robotFootprint,mazePose(),arenaLayout().goal);mazeIndex=0;
 if(mazeLine){scene.remove(mazeLine);mazeLine.geometry.dispose();mazeLine.material.dispose();}
 const pts=[mazePose(),...mazeRoute].map(p=>new T.Vector3(p.x,.08,p.z));
 mazeLine=new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:0x91f0a5}));scene.add(mazeLine);
}
function startMaze(){
 if(running)return notify('Dừng mô phỏng trước khi tìm đường.');clearSimV57();
 if(mode!=='test')setMode('test');
 if(!activeRobot)return notify('Cần cấu hình robot hai bánh.');
 if(!arenaLayout().goal)return notify('Hãy đặt điểm đích trong Thiết kế sân.');
 try{endMechanics();resetRobotPose();planMaze();beginMechanics();}catch(e){clearMazeRoute();return notify(e.message);}
 running=true;paused=false;runtime=null;simElapsed=0;mazeMotor(0,0);mazeStatus='Maze Solver đang chạy';$('run').classList.add('running');$('run').innerHTML='■ &nbsp; Dừng mô phỏng';$('testPrompt').hidden=true;
 log('Maze Solver: '+mazeRoute.length+' bước, điều khiển theo tọa độ.','ok');showTab('serial');refreshSimulationPanel();
}
function mazeMotor(l,r){
 const cfg=activeRobot;
 for(const [id,v,sign] of [[cfg.left,l,cfg.leftSign],[cfg.right,r,cfg.rightSign]])deviceStates.set(id,{label:'DC Motor',speed:v/cfg.speed*sign,text:Math.round(Math.abs(v/cfg.speed)*100)+'%'});
}
function finishMaze(ok,message){
 mazeMotor(0,0);running=false;paused=false;mazeRoute=null;mazeStatus=message;$('run').classList.remove('running');$('run').innerHTML='<span>▶</span> Chạy mô phỏng';log(message,ok?'ok':'err');refreshSimulationPanel();
}
function advanceMaze(dt){
 const cfg=activeRobot,p=mazePose();if(dt<=0)return;simElapsed+=dt*1000;
 while(mazeIndex<mazeRoute.length){
  const target=mazeRoute[mazeIndex],m=mazeCommand(p,target,cfg.track,cfg.speed,dt);
  if(m.done){mazeIndex++;continue;}
  const motion=sweepRobot(p,m.left,m.right,cfg.track,dt,robotFootprint,arenaLayout().obstacles,arenaLimits()),next=motion.pose;
  if(motion.hit){
   mazeMotor(0,0);if(++mazeRetries>3){finishMaze(false,'Maze Solver: đường bị chắn.');return;}
   try{planMaze();log('Maze Solver: tính lại đường.');}catch(e){finishMaze(false,e.message);}return;
  }
  mazeMotor(m.left,m.right);robotDistance+=Math.hypot(next.x-p.x,next.z-p.z);robotPosition.set(next.x,0,next.z);robotAngle=next.angle;assembly.position.copy(robotPosition);assembly.rotation.y=robotAngle;assembly.updateMatrixWorld(true);
  if(performance.now()-robotMonitorAt>150){robotMonitorAt=performance.now();refreshRobotMonitor();}return;
 }
 finishMaze(true,'Maze Solver: đã đến đích.');
}
let arenaDraft=null,arenaSelected=-1,arenaGoalMode=false;
function openArenaEditor(){
 if(running)return notify('Dừng mô phỏng trước khi sửa sân.');
 arenaDraft=validateArena(arenaLayout());arenaSelected=-1;arenaGoalMode=false;$('arenaError').textContent='';$('arenaPreset').value='custom';
 $('arenaDialog').showModal();renderArenaEditor();
}
function renderArenaEditor(){
 const a=arenaDraft;if(!a)return;
 for(const [id,v] of [['arenaWidth',a.width],['arenaLength',a.length],['arenaSpawnX',a.spawn.x],['arenaSpawnZ',a.spawn.z],['arenaSpawnAngle',a.spawn.angle]])$(id).value=v;
 $('arenaGoalEnabled').checked=!!a.goal;$('arenaGoalX').value=a.goal?.x??0;$('arenaGoalZ').value=a.goal?.z??0;$('arenaGoalX').disabled=$('arenaGoalZ').disabled=!a.goal;
 const list=$('arenaObstacleList');list.replaceChildren();
 a.obstacles.forEach((o,i)=>{const opt=document.createElement('option');opt.value=i;opt.textContent=(i+1)+'. '+(o.kind==='box'?'Hộp':'Trụ');list.append(opt);});
 list.value=String(arenaSelected);$('arenaObstacleFields').hidden=arenaSelected<0;
 $('arenaTrackEnabled').checked=!!a.track;$('arenaTrackWidth').value=a.track?.width??2;$('arenaTrackWidth').disabled=!a.track;
 const o=a.obstacles[arenaSelected];if(o)for(const [id,v] of [['arenaKind',o.kind],['arenaX',o.x],['arenaZ',o.z],['arenaW',o.hx*2],['arenaD',o.hz*2],['arenaH',o.height],['arenaRotation',o.rotation]])$(id).value=v;
 $('arenaD').disabled=o?.kind==='cylinder';$('arenaDelete').disabled=!o;drawArenaPreview();
}
function drawArenaPreview(){
 let a;try{a=validateArena(arenaDraft);}catch{return;}const cv=$('arenaPreview'),ctx=cv.getContext('2d');const scale=Math.min((cv.width-30)/a.width,(cv.height-30)/a.length);if(!Number.isFinite(scale)||scale<=0)return;
 ctx.clearRect(0,0,cv.width,cv.height);ctx.save();ctx.translate(cv.width/2,cv.height/2);ctx.scale(scale,scale);
 ctx.fillStyle='#405d59';ctx.fillRect(-a.width/2,-a.length/2,a.width,a.length);ctx.strokeStyle='#c1a564';ctx.lineWidth=2/scale;ctx.strokeRect(-a.width/2,-a.length/2,a.width,a.length);
 if(a.track){const points=trackPoints(a);ctx.strokeStyle='#151b1c';ctx.lineWidth=a.track.width;ctx.lineJoin='round';ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.z):ctx.moveTo(p.x,p.z));ctx.closePath();ctx.stroke();}
 a.obstacles.forEach((o,i)=>{ctx.save();ctx.translate(o.x,o.z);ctx.rotate(-o.rotation*Math.PI/180);ctx.fillStyle=i===arenaSelected?'#c5ed88':'#c7774d';if(o.kind==='cylinder'){ctx.beginPath();ctx.arc(0,0,o.hx,0,Math.PI*2);ctx.fill();}else ctx.fillRect(-o.hx,-o.hz,o.hx*2,o.hz*2);ctx.restore();});
 if(a.goal){ctx.fillStyle='#80e59c';ctx.beginPath();ctx.arc(a.goal.x,a.goal.z,2,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1/scale;ctx.stroke();}
 ctx.save();ctx.translate(a.spawn.x,a.spawn.z);ctx.rotate(-a.spawn.angle*Math.PI/180);ctx.fillStyle='#e3edf1';ctx.fillRect(-3,-3,6,6);ctx.strokeStyle='#173b4c';ctx.lineWidth=1/scale;ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(0,5);ctx.lineTo(-1.5,3);ctx.moveTo(0,5);ctx.lineTo(1.5,3);ctx.stroke();ctx.restore();ctx.restore();
}
function bindArenaEditor(){
 const number=id=>$(id).value.trim()===''?NaN:Number($(id).value);
 function read(){const a=arenaDraft;a.width=number('arenaWidth');a.length=number('arenaLength');if($('arenaTrackEnabled').checked)a.track={width:number('arenaTrackWidth')};else delete a.track;if($('arenaGoalEnabled').checked)a.goal={x:number('arenaGoalX'),z:number('arenaGoalZ')};else delete a.goal;a.spawn={x:number('arenaSpawnX'),z:number('arenaSpawnZ'),angle:number('arenaSpawnAngle')};const o=a.obstacles[arenaSelected];if(o)Object.assign(o,{kind:$('arenaKind').value,x:number('arenaX'),z:number('arenaZ'),hx:number('arenaW')/2,hz:($('arenaKind').value==='cylinder'?number('arenaW'):number('arenaD'))/2,height:number('arenaH'),rotation:number('arenaRotation')});}
 const ids=['arenaGoalEnabled','arenaGoalX','arenaGoalZ','arenaTrackEnabled','arenaTrackWidth','arenaWidth','arenaLength','arenaSpawnX','arenaSpawnZ','arenaSpawnAngle','arenaKind','arenaX','arenaZ','arenaW','arenaD','arenaH','arenaRotation'];
 for(const id of ids)$(id).onchange=()=>{read();$('arenaGoalX').disabled=$('arenaGoalZ').disabled=!arenaDraft.goal;$('arenaTrackWidth').disabled=!arenaDraft.track;$('arenaD').disabled=$('arenaKind').value==='cylinder';try{validateArena(arenaDraft);$('arenaError').textContent='';drawArenaPreview();}catch(e){$('arenaError').textContent=e.message;}};
 $('arenaObstacleList').onchange=()=>{read();arenaGoalMode=false;arenaSelected=Number($('arenaObstacleList').value);renderArenaEditor();};
 $('arenaAdd').onclick=()=>{read();if(arenaDraft.obstacles.length>=40)return;arenaDraft.obstacles.push({kind:'box',x:0,z:Math.min(8,arenaDraft.length/2-2),hx:1,hz:1,height:3,rotation:0});arenaGoalMode=false;arenaSelected=arenaDraft.obstacles.length-1;renderArenaEditor();};
 $('arenaPickGoal').onclick=()=>{read();arenaGoalMode=true;arenaSelected=-1;if(!arenaDraft.goal)arenaDraft.goal={x:0,z:0};renderArenaEditor();};
 $('arenaDeselect').onclick=()=>{read();arenaGoalMode=false;arenaSelected=-1;renderArenaEditor();};
 $('arenaDelete').onclick=()=>{read();if(arenaSelected<0)return;arenaDraft.obstacles.splice(arenaSelected,1);arenaSelected=-1;renderArenaEditor();};
 $('arenaPreset').onchange=()=>{const v=$('arenaPreset').value;if(v==='custom')return;arenaDraft=v==='line'?lineArena():defaultArena();if(v==='empty')arenaDraft.obstacles=[];if(v==='maze'){arenaDraft.width=100;arenaDraft.length=80;arenaDraft.spawn={x:-38,z:-20,angle:0};arenaDraft.goal={x:40,z:20};arenaDraft.obstacles=[{x:-15,z:-8,hx:1,hz:22},{x:8,z:8,hx:1,hz:22},{x:30,z:-8,hx:1,hz:22}].map(o=>({...o,kind:'box',height:3,rotation:0}));}arenaGoalMode=false;arenaSelected=-1;renderArenaEditor();$('arenaPreset').value='custom';};
 const cv=$('arenaPreview');let dragging=false;
 function movePreview(e){
  const r=cv.getBoundingClientRect(),a=arenaDraft;
  const scale=Math.min((cv.width-30)/a.width,(cv.height-30)/a.length);
  if(!Number.isFinite(scale)||scale<=0)return;
  const x=((e.clientX-r.left)*cv.width/r.width-cv.width/2)/scale,z=((e.clientY-r.top)*cv.height/r.height-cv.height/2)/scale;
  const target=arenaGoalMode?(a.goal??(a.goal={x:0,z:0})):arenaSelected>=0?a.obstacles[arenaSelected]:a.spawn;
  target.x=Math.round(Math.max(-a.width/2,Math.min(a.width/2,x))*10)/10;
  target.z=Math.round(Math.max(-a.length/2,Math.min(a.length/2,z))*10)/10;
  renderArenaEditor();try{validateArena(a);$('arenaError').textContent='';}catch(err){$('arenaError').textContent=err.message;}
 }
 cv.onpointerdown=e=>{if(e.button!==0)return;read();dragging=true;cv.setPointerCapture(e.pointerId);movePreview(e);};
 cv.onpointermove=e=>{if(dragging)movePreview(e);};
 cv.onpointerup=cv.onpointercancel=cv.onlostpointercapture=()=>{dragging=false;};

 $('arenaSave').onclick=()=>{try{read();const next=validateArena(arenaDraft);checkpoint();state.arena=next;$('arenaDialog').close();if(mode==='test'){exitTest();enterTest();}updateUI();autoSave();notify('Đã lưu sân thử.');}catch(e){$('arenaError').textContent=e.message;}};
}
function arenaLayout(){return state.arena||defaultArena();}
function arenaLimits(){const a=arenaLayout();return {x:a.width/2,z:a.length/2};}
function enterTest(){
 clearCollisionHelpers();clearAnchorMarkers();resetRobotPose();$('testPrompt').hidden=false;
 try{activeRobot=validateRobot(state.robot,state.parts,joints(),motionJoints(),drives());}catch(e){activeRobot=null;notify(e.message);}
 // Arena and sonar share the same geometry data.
 const wall=mat('#c1a564'),obstacle=mat('#c7774d'),ARENA=arenaLimits();
 for(const x of [-ARENA.x-.5,ARENA.x+.5])testObjects.push(meshBox(scene,1,3,2*ARENA.z+2,x,1.5,0,wall));
 for(const z of [-ARENA.z-.5,ARENA.z+.5])testObjects.push(meshBox(scene,2*ARENA.x+2,3,1,0,1.5,z,wall));
 for(const o of arenaLayout().obstacles){const mesh=o.kind==='cylinder'?cyl(scene,o.hx,o.hx,o.height,o.x,o.height/2,o.z,obstacle):meshBox(scene,o.hx*2,o.height,o.hz*2,o.x,o.height/2,o.z,obstacle);mesh.rotation.y=o.rotation*Math.PI/180;testObjects.push(mesh);}
 const layout=arenaLayout();
 if(layout.goal){mazeGoalMesh=new T.Mesh(new T.CircleGeometry(1.8,32),new T.MeshBasicMaterial({color:0x80e59c,side:T.DoubleSide}));mazeGoalMesh.rotation.x=-Math.PI/2;mazeGoalMesh.position.set(layout.goal.x,.04,layout.goal.z);scene.add(mazeGoalMesh);}
 if(layout.track){
  const material=new T.MeshBasicMaterial({color:0x101516}),pts=trackPoints(layout),w=layout.track.width;
  const vertices=[];
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz)||1,nx=-dz/len*w/2,nz=dx/len*w/2;
   vertices.push(p.x+nx,.025,p.z+nz,p.x-nx,.025,p.z-nz,q.x+nx,.025,q.z+nz,q.x+nx,.025,q.z+nz,p.x-nx,.025,p.z-nz,q.x-nx,.025,q.z-nz);
   for(let k=0;k<12;k++){const t=k*Math.PI/6,u=(k+1)*Math.PI/6;vertices.push(p.x,.025,p.z,p.x+Math.cos(t)*w/2,.025,p.z+Math.sin(t)*w/2,p.x+Math.cos(u)*w/2,.025,p.z+Math.sin(u)*w/2);}
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));material.side=T.DoubleSide;const mesh=new T.Mesh(geometry,material);scene.add(mesh);trackObjects.push(mesh);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(42),3));robotBeam=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xc5ed88}));robotBeam.frustumCulled=false;robotBeam.visible=false;scene.add(robotBeam);
 robotFootprint={cx:0,cz:0,hx:6,hz:5};if(activeRobot){const bounds=new T.Box3();assembly.updateMatrixWorld(true);const inverse=assembly.matrixWorld.clone().invert();partsRoot.traverse(o=>{if(o.isMesh){if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();if(o.geometry.boundingBox)bounds.union(o.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld)));}});if(!bounds.isEmpty())robotFootprint={cx:(bounds.min.x+bounds.max.x)/2,cz:(bounds.min.z+bounds.max.z)/2,hx:(bounds.max.x-bounds.min.x)/2+.05,hz:(bounds.max.z-bounds.min.z)/2+.05};}
 $('testPromptText').textContent=activeRobot?'Xe V5: bấm Chạy mô phỏng để chạy bằng Arduino.':'Chưa cấu hình xe. Mở mẫu Robot 2 bánh V5 hoặc cấu hình trong Lắp ráp.';
 grid.visible=false;resetCam('top');controls.target.set(0,0,0);controls.update();showTab('serial');refreshRobotMonitor();log('Sân thử V5: chuyển động theo PWM, cảm biến tia 3D theo hướng mắt.');
}
function exitTest(){if(mazeGoalMesh){scene.remove(mazeGoalMesh);mazeGoalMesh.geometry.dispose();mazeGoalMesh.material.dispose();mazeGoalMesh=null;}for(const o of trackObjects){scene.remove(o);o.geometry.dispose();o.material.dispose();}trackObjects=[];if(robotBeam){scene.remove(robotBeam);robotBeam.geometry.dispose();robotBeam.material.dispose();robotBeam=null;}activeRobot=null;resetRobotPose();const materials=new Set();for(const o of testObjects){scene.remove(o);if(o.geometry!==unitBox)o.geometry.dispose();materials.add(o.material);}for(const m of materials)m.dispose();testObjects=[];robotPosition.set(0,0,0);robotAngle=0;assembly.position.set(0,0,0);assembly.rotation.set(0,0,0);grid.visible=true;$('testPrompt').hidden=true;pressed.clear();resetCam('iso')}
// ROBOLAB_PERFORMANCE_V601
const perfV601 = (() => {
 const presets={original:{cap:Infinity,dpr:1.75},balanced:{cap:60,dpr:1.25},economy:{cap:30,dpr:1}};
 let mode='original';try{const saved=localStorage.getItem('robolab-performance-v601');if(Object.hasOwn(presets,saved))mode=saved;}catch{}
 let last=-Infinity,begin=null,frames=0,ticks=0,renderMs=0,panel=null,stats=null,select=null;
 function ratio(){return Math.min(window.devicePixelRatio||1,presets[mode].dpr);}
 function apply(){if(!renderer||renderer.isSoftware)return;renderer.setPixelRatio(ratio());resize();last=-Infinity;}
 function mount(){if(panel)return;const host=document.getElementById('stage');if(!host)return;
  panel=document.createElement('details');panel.className='perf-v601';const summary=document.createElement('summary');summary.textContent='Hiệu năng 3D';panel.append(summary);
  const label=document.createElement('label');label.textContent='Chất lượng đồ họa';select=document.createElement('select');select.setAttribute('aria-label','Chất lượng đồ họa');for(const [v,t] of [['original','Gốc (đối chiếu)'],['balanced','Cân bằng · 60 FPS'],['economy','Tiết kiệm · 30 FPS']]){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o);}select.value=mode;label.append(select);panel.append(label);
  stats=document.createElement('output');stats.textContent='Đang đo…';panel.append(stats);const note=document.createElement('small');note.textContent='FPS hiển thị, không phải tốc độ Arduino. Chế độ tương thích có giới hạn riêng.';panel.append(note);
  select.addEventListener('change',()=>{if(!Object.hasOwn(presets,select.value))return;mode=select.value;try{localStorage.setItem('robolab-performance-v601',mode);}catch{}apply();});host.append(panel);
  if(!renderer.isSoftware&&mode!=='original')apply();
 }
 function tick(now){if(!panel)mount();if(begin===null)begin=now;ticks++;const elapsed=now-begin;if(elapsed>=1000){if(panel?.open){const info=renderer.info;const fps=Math.round(frames*1000/elapsed);const callback=Math.round(ticks*1000/elapsed);stats.textContent=`Render: ${fps} FPS · Vòng cập nhật: ${callback}/s\nCPU gửi lệnh render: ${frames?(renderMs/frames).toFixed(2):'0'} ms/frame`+(info?.render?`\nDraw calls: ${info.render.calls} · Tam giác: ${info.render.triangles}`:'')+(info?.memory?`\nGeometry: ${info.memory.geometries} · Texture: ${info.memory.textures}`:'');}begin=now;frames=0;ticks=0;renderMs=0;}}
 function allow(now){const cap=presets[mode].cap;return cap===Infinity||now-last>=1000/cap-0.8;}
 function rendered(now,ms){last=now;frames++;renderMs+=ms;}
 return {tick,allow,rendered};
})();

function frame(){perfV601.tick(performance.now());requestAnimationFrame(frame);const dt=Math.min(clock.getDelta(),.05);if(running&&!paused){try{advanceMechanics(dt);}catch(e){log(e.message,'err');stop(false);notify(e.message);}}if(running&&!paused)for(const [id,d] of deviceStates){const rotor=modelMap.get(id)?.extras.rotor;if(rotor&&d.speed)rotor.rotation.x=(rotor.rotation.x+d.speed*dt*15)%(Math.PI*2);}if(mode==='test'&&running&&!paused&&activeRobot){try{advanceRobot(dt);}catch(e){log(e.message,'err');stop(false);notify(e.message);}}
 if(running&&!paused)sampleSimV57(dt);
 controls.update();selectionBox?.update();try{paintVisualV58();}catch(e){console.warn('Visual guidance V5.8:',e);visualEnabledV58=false;clearVisualV58();}if((!renderer.isSoftware||performance.now()-renderer.lastRender>45)&&perfV601.allow(performance.now())){const nowV601=performance.now();renderer.lastRender=nowV601;renderer.render(scene,camera);perfV601.rendered(nowV601,performance.now()-nowV601);}}
function projectFilename(name){
 let s=String(name||'').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/\s+/g,' ').trim().replace(/\.json$/i,'').replace(/[. ]+$/g,'').slice(0,120).replace(/[. ]+$/g,'');
 if(!s||s==='Dự án chưa đặt tên')s='robolab-project';
 if(/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))s='robolab-'+s;
 return s+'.json';
}
function openProjectName(action='rename'){
 const dlg=$('projectNameDialog');dlg.dataset.action=action;
 $('projectNameHeading').textContent=action==='export'?'Đặt tên và xuất dự án':'Đổi tên dự án';
 $('projectNameConfirm').textContent=action==='export'?'Lưu tên và xuất JSON':'Lưu tên';
 $('projectNameInput').value=state.title==='Dự án chưa đặt tên'?'':state.title||'';
 $('projectNameError').textContent='';refreshProjectFilename();dlg.showModal();$('projectNameInput').focus();$('projectNameInput').select();
}
function refreshProjectFilename(){$('projectFilenamePreview').textContent=projectFilename($('projectNameInput').value);}
function commitProjectName(){
 const input=$('projectNameInput'),name=input.value.trim().replace(/\s+/g,' ');
 if(!name||name.length>120){$('projectNameError').textContent='Nhập tên dự án từ 1 đến 120 ký tự.';input.focus();return;}
 const action=$('projectNameDialog').dataset.action;
 if(name!==state.title){checkpoint();state.title=name;autoSave();$('projectTitle').textContent=robolabDisplayTitle(name);$('undo').disabled=!history.length;$('redo').disabled=!future.length;}
 $('projectNameDialog').close();if(action==='export')exportProject();else notify('Đã lưu tên dự án.');
}
async function exportProject(){
 if(stepBusy)return;stepBusy=true;
 try{
  const project=JSON.parse(snapshot()),assets=[];
  let total=0;
  for(const id of new Set(project.parts.map(p=>p.type))){
   const a=stepAssets.get(id);if(!a)continue;
   if(!(a.original instanceof Blob))throw new Error('Thiếu file STEP gốc: '+a.name);
   total+=a.original.size;if(total>30*1024*1024)throw new Error('Tổng file STEP vượt 30 MB.');
   const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(a.original)});
   assets.push({id,name:a.name,filename:a.original.name||'model.step',data});
  }
  downloadBlob(new Blob([JSON.stringify({format:'robolab-project-v2',project,assets})],{type:'application/json'}),projectFilename(project.title));notify('Đã xuất '+projectFilename(project.title));
 }catch(e){notify(e.message);console.error(e)}finally{stepBusy=false;}
}
async function importProject(file){if(assemblyActiveV59C())return notify('Dùng các bước lắp ráp hoặc thoát bài trước.');
 if(stepBusy)return;stepBusy=true;
 const input=$('projectFile');input.disabled=true;
 try{
  if(file.size>45*1024*1024)throw new Error('Dự án vượt 45 MB.');
  const doc=JSON.parse(await file.text());
  const project=doc.format==='robolab-project-v2'?doc.project:doc.format===scopedKeyV61C('robolab-project-v1')?doc:null;
  const entries=doc.format==='robolab-project-v2'?doc.assets:[];
  if(!project||!Array.isArray(entries)||entries.length>100||!Array.isArray(project.parts)||project.parts.length>500||!Array.isArray(project.wires)||project.wires.length>2000||typeof project.title!=='string'||typeof project.code!=='string'||project.code.length>1000000)throw new Error('Cấu trúc dự án không hợp lệ.');
  const mapping=new Map(),staged=[],ids=new Set();
  for(const a of entries){
   if(!a||typeof a.id!=='string'||!/^step-[a-f0-9]+$/.test(a.id)||mapping.has(a.id)||typeof a.name!=='string'||!a.name.trim()||a.name.length>255||typeof a.filename!=='string'||!/\.(step|stp)$/i.test(a.filename)||typeof a.data!=='string'||a.data.length>28000000)throw new Error('Dữ liệu STEP không hợp lệ.');
   mapping.set(a.id,newStepId());
  }
  for(const p of project.parts){
   if(!p||typeof p.id!=='string'||!/^p\d{1,9}$/.test(p.id)||ids.has(p.id)||typeof p.type!=='string'||(!mapping.has(p.type)&&!Object.hasOwn(defs,p.type))||!['x','y','z','r'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=100000)||!['rx','rz'].every(k=>p[k]===undefined||Number.isFinite(p[k])&&Math.abs(p[k])<=360000)|| (p.stepColor!==undefined&&!/^#[a-f0-9]{6}$/i.test(p.stepColor)))throw new Error('Linh kiện dự án không hợp lệ hoặc thiếu mô hình.');
   if(isGeometry(p.type)){geometryParams(p.type,p.geometry);if(p.booleanMesh!==undefined)validateMesh(p.booleanMesh);if(p.customName!==undefined&&(typeof p.customName!=='string'||!p.customName.trim()||p.customName.length>80))throw Error('Tên linh kiện không hợp lệ.');if(p.customDescription!==undefined&&(typeof p.customDescription!=='string'||p.customDescription.length>300))throw Error('Mô tả linh kiện không hợp lệ.');}else if(p.booleanMesh!==undefined)throw Error('Mesh gia công sai loại.');
   ids.add(p.id);
  }
  const importedJoints=validateJoints(project.joints,ids),importedAnchors=validateAnchors(project.anchors,ids),importedMotion=validateMotion(project.motionJoints,project.parts,importedAnchors,importedJoints);
  for(const w of project.wires){if(!w||typeof w.id!=='string'||!/^w[\w-]+$/.test(w.id)||![w.a,w.b].every(k=>typeof k==='string'&&/^p\d{1,9}:[\w+.-]+$/.test(k)&&ids.has(k.split(':')[0]))||typeof w.color!=='string'||!/^#[a-f0-9]{6}$/i.test(w.color))throw new Error('Dây nối không hợp lệ.');}
  if(!confirm('Mở dự án này sẽ thay thế bàn thực hành hiện tại. Tiếp tục?'))return;
  $('stepStatus').textContent='Đang mở dự án…';
  let total=0;
  for(const a of entries){
   const raw=atob(a.data);total+=raw.length;if(total>30*1024*1024)throw new Error('Tổng STEP vượt 30 MB.');
   const original=new File([Uint8Array.from(raw,ch=>ch.charCodeAt(0))],a.filename);
   const result=await importStep(original);
   const asset={id:mapping.get(a.id),name:a.name,original,meshes:result.meshes,triangles:result.triangles};
   const preview=makeStepModel(asset);asset.size=preview.size.toArray();preview.g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
   staged.push(asset);
  }
  await saveStepAssets(staged);
  for(const asset of staged){registerStep(asset);refreshStepThumbnail(asset);}
  const clean={title:project.title.slice(0,200),template:['blink','robot','lineRobot','blank'].includes(project.template)?project.template:'blank',code:project.code,parts:project.parts.map(p=>({id:p.id,type:mapping.get(p.type)||p.type,x:p.x,y:p.y,z:p.z,r:p.r,rx:p.rx||0,rz:p.rz||0,closed:!!p.closed,...(p.stepColor?{stepColor:p.stepColor}:{}),...(isGeometry(p.type)?{geometry:geometryParams(p.type,p.geometry),...(p.booleanMesh?{booleanMesh:validateMesh(p.booleanMesh)}:{}),...(p.customName?{customName:p.customName,customDescription:p.customDescription||''}:{})}:{})})),wires:project.wires.map(w=>({id:w.id,a:w.a,b:w.b,color:w.color})),joints:importedJoints,anchors:importedAnchors,motionJoints:importedMotion,drives:validateDrives(project.drives,project.parts,importedMotion)};clean.robot=validateRobot(project.robot,clean.parts,clean.joints,clean.motionJoints,clean.drives);clean.arena=validateArena(project.arena);clean.lesson=validateLesson(project.lesson);
  if(mode!=='build')setMode('build');history=[];future=[];selected=null;restore(JSON.stringify(clean));renderCatalog();resetCam('iso');$('stepStatus').textContent='Đã mở dự án.';notify('Đã mở dự án.');
 }catch(e){$('stepStatus').textContent='Lỗi mở dự án: '+e.message;notify(e.message);console.error(e)}
 finally{stepBusy=false;input.disabled=false;input.value='';}
}

let selectedLessonId='L01';
function lessonElement(tag,content,cls){const e=document.createElement(tag);if(content!==undefined)e.textContent=content;if(cls)e.className=cls;return e;}
function refreshLessonBadge(){if(assemblyActiveV59C()){const b=$('lessonActive');b.hidden=false;b.textContent=assemblySessionV59C.plan.title;renderGuide();return;}const l=activeLesson(state.lesson);$('lessonActive').hidden=!l;$('lessonActive').textContent=l?l.title:'';renderGuide();}
// MASTER_SOLUTION_V59A — separate teacher-only master storage.
function masterOptionsV59A(){return {
 types:CUSTOM_TYPES,
 pinValid:lessonPinValid,
 validateGeometry:p=>({geometry:geometryParams(p.type,p.geometry),...(p.booleanMesh!==undefined?{booleanMesh:validateMesh(p.booleanMesh)}:{})}),
 validateRelations:p=>{const ids=new Set(p.parts.map(q=>q.id));const j=validateJoints(p.joints,ids),a=validateAnchors(p.anchors,ids),m=validateMotion(p.motionJoints,p.parts,a,j),d=validateDrives(p.drives,p.parts,m);return {joints:j,anchors:a,motionJoints:m,drives:d,robot:validateRobot(p.robot,p.parts,j,m,d),arena:validateArena(p.arena)};}
};}
let masterRefreshV59A=0,masterBusyV59A=false;
function refreshMasterV59A(l){if(!canAuthorV61C)return;
 const host=$('lessonModels');if(!host)return;
 let panel=$('masterPanelV59A');if(!panel){panel=lessonElement('section',undefined,'master-v59a');panel.id='masterPanelV59A';host.append(panel);}
 const epoch=++masterRefreshV59A;panel.replaceChildren();panel.hidden=!l?.custom||!getLesson(l.id);if(panel.hidden)return;
 panel.append(lessonElement('h4','Mô hình robot mẫu · V5.9A'),lessonElement('p','Dành cho người soạn bài. Lưu riêng mô hình hoàn chỉnh, kể cả STEP và khối Boolean. Đây chưa phải bài lắp ráp tự động.'));
 const status=lessonElement('p','Đang đọc kho mô hình…','master-v59a-status');status.setAttribute('role','status');panel.append(status);
 const actions=lessonElement('div',undefined,'master-v59a-actions');panel.append(actions);
 const file=lessonElement('input');file.type='file';file.accept='.json,application/json';file.hidden=true;panel.append(file);
 let master=null;const buttons=[];
 const valid=()=>epoch===masterRefreshV59A&&getLesson(l.id)?.custom&&selectedLessonId===l.id&&!guidedLearning();
 function button(label,fn,needs=false){const b=lessonElement('button',label);b.type='button';b.disabled=true;b.onclick=()=>run(fn);actions.append(b);buttons.push({b,needs});return b;}
 function enable(){for(const {b,needs} of buttons)b.disabled=masterBusyV59A||(needs&&!master);}
 async function run(fn){if(!valid()||masterBusyV59A)return;masterBusyV59A=true;enable();try{await fn();}catch(e){notify(e.message);if(epoch===masterRefreshV59A)status.textContent='Lỗi: '+e.message;}finally{masterBusyV59A=false;if(epoch===masterRefreshV59A)enable();else if($('lessonDialog').open)refreshMasterV59A(getLesson(selectedLessonId));}}
 async function store(data){if(!valid())throw Error('Bài giảng đã thay đổi.');await writeMasterV59A(l.id,data);master=data;if(epoch===masterRefreshV59A)describe();}
 function describe(){status.textContent=master?`${master.project.parts.length} linh kiện · ${master.assets.length} STEP · ${master.project.parts.filter(p=>p.booleanMesh).length} khối Boolean · ${master.project.joints.length} liên kết cố định · ${master.project.motionJoints.length} khớp động · ${master.project.wires.length} dây`:'Chưa có mô hình robot mẫu.';}
 button('Lưu bàn hiện tại làm mẫu',async()=>{if(running||stepBusy)throw Error('Dừng mô phỏng và chờ xử lý STEP trước khi lưu.');if(mode==='test')throw Error('Chuyển về Lắp ráp trước khi lưu mẫu.');if(!state.parts.length)throw Error('Bàn thực hành chưa có linh kiện.');if(master&&!confirm('Thay thế mô hình mẫu đã lưu?'))return;status.textContent='Đang đóng gói mô hình…';const data=await captureMasterV59A(JSON.parse(snapshot()),id=>stepAssets.get(id),masterOptionsV59A());await store(data);notify('Đã lưu mô hình robot mẫu.');});
 button('Mở bản sao mô hình',async()=>{if(running||stepBusy)throw Error('Dừng mô phỏng và chờ xử lý STEP.');const data=validateMasterV59A(master,masterOptionsV59A());const pack=masterProjectPackV59A(data);$('lessonDialog').close();await importProject(new File([JSON.stringify(pack)],'master-preview.json',{type:'application/json'}));},true);
 button('Xuất gói mô hình mẫu',async()=>{const data=validateMasterV59A(master,masterOptionsV59A());downloadBlob(new Blob([JSON.stringify(data)],{type:'application/json'}),projectFilename(l.title+' - mo hinh mau'));},true);
 // File picker is triggered synchronously from a user gesture.
 const imp=button('Nhập gói mô hình mẫu',()=>{});imp.onclick=()=>{if(valid()&&!masterBusyV59A)file.click();};
 file.onchange=()=>{const f=file.files?.[0];file.value='';if(!f)return;run(async()=>{if(f.size>MASTER_MAX_V59A)throw Error('Gói mô hình mẫu vượt 45 MB.');if(master&&!confirm('Thay thế mô hình mẫu đã lưu bằng file nhập?'))return;const data=validateMasterV59A(JSON.parse(await f.text()),masterOptionsV59A());await store(data);notify('Đã nhập mô hình robot mẫu.');});};
 button('Xóa mô hình mẫu',async()=>{if(!confirm('Xóa mô hình robot mẫu của bài giảng này?'))return;await deleteMasterV59A(l.id);master=null;describe();},true);
 readMasterV59A(l.id).then(data=>{if(epoch!==masterRefreshV59A)return;master=data?validateMasterV59A(data,masterOptionsV59A()):null;describe();enable();}).catch(e=>{if(epoch===masterRefreshV59A)status.textContent='Không đọc được kho mô hình: '+e.message;});
}

// ASSEMBLY_BUILDER_V59B: independent authoring workflow; no student mutation.
// ASSEMBLY_SAVE_V59B2
let assemblySavedIdV59B2=null;
function assemblyDBV59B2(){return new Promise((resolve,reject)=>{const r=indexedDB.open('robolab-assembly-library-v59b2',1);r.onupgradeneeded=()=>{r.result.createObjectStore('plans',{keyPath:'id'});r.result.createObjectStore('index',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function assemblyTxV59B2(mode,fn){const db=await assemblyDBV59B2();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(['plans','index'],mode);let req;tx.oncomplete=()=>resolve(req?.result);tx.onabort=()=>reject(tx.error||Error('Không thể lưu bài giảng.'));tx.onerror=()=>reject(tx.error||Error('Lỗi kho bài giảng.'));try{req=fn(tx);}catch(e){tx.abort();reject(e);}});}finally{db.close();}}
function assemblyListV59B2(){if(!canAuthorV61C)return cloudStudentListV62B();return assemblyTxV59B2('readonly',tx=>tx.objectStore('index').getAll());}
function assemblyReadV59B2(id){if(String(id).startsWith("cloud-"))return cloudReadV62B(id);if(!canAuthorV61C)throw Error("Chỉ đọc bài đã xuất bản trên server.");return assemblyTxV59B2('readonly',tx=>tx.objectStore('plans').get(id));}
function assemblyWriteV59B2(id,plan){assertAuthorV61C();return assemblyTxV59B2('readwrite',tx=>{tx.objectStore('plans').put({id,plan});return tx.objectStore('index').put({id,title:plan.title,parts:plan.master.project.parts.length,steps:plan.steps.length,updated:Date.now()});});}
function assemblyDeleteV59B2(id){assertAuthorV61C();return assemblyTxV59B2('readwrite',tx=>{tx.objectStore('plans').delete(id);return tx.objectStore('index').delete(id);});}
async function assemblySaveV59B2(status){assertAuthorV61C();const clean=validateAssemblyV59B(assemblyDraftV59B,assemblyValidateV59B,{complete:true});if(assemblySavedIdV59B2&&!confirm('Cập nhật bài giảng đã lưu?'))return;assemblyBusyV59B=true;try{const id=assemblySavedIdV59B2||crypto.randomUUID();await assemblyWriteV59B2(id,clean);assemblySavedIdV59B2=id;status.textContent='Đã lưu bài giảng vào thư viện lắp ráp.';notify('Đã lưu bài giảng robot.');try{await writeMasterV59A(assemblyDraftKeyV59B,{...clean,libraryId:id});}catch(e){status.textContent+=' Không cập nhật được bản nháp.';}try{const cloud=await cloudSaveV62B(id);status.textContent='Đã lưu cục bộ và lưu bản nháp V'+cloud.version+' trên server. Mở thư viện để xuất bản.';}catch(e){status.textContent='Đã lưu cục bộ; chưa đồng bộ server: '+e.message;}}finally{assemblyBusyV59B=false;}}
function assemblyLibraryV59B2(host,status){if(!canAuthorV61C)return;const section=lessonElement('section',undefined,'assembly-part');section.append(lessonElement('h3','Bài giảng lắp ráp đã lưu'));const list=lessonElement('div');section.append(list);host.append(section);list.textContent='Đang đọc thư viện…';assemblyListV59B2().then(rows=>{if(!list.isConnected)return;list.replaceChildren();if(!rows.length)list.append(lessonElement('p','Chưa có bài giảng đã lưu.'));for(const row of rows.sort((a,b)=>b.updated-a.updated)){const rowLocalIdV62B=row.id;const item=lessonElement('div',undefined,'assembly-library-row');item.append(lessonElement('strong',row.title),lessonElement('p',row.parts+' linh kiện · '+row.steps+' bước'));item.append(assemblyButtonV59B('Mở / chỉnh sửa',async()=>{if(assemblyDraftV59B&&!confirm('Mở bài giảng sẽ thay bản nháp đang soạn. Tiếp tục?'))return;const record=await assemblyReadV59B2(row.id);if(!record)throw Error('Bài giảng không tồn tại.');assemblyDraftV59B=validateAssemblyV59B(record.plan,assemblyValidateV59B,{complete:true});assemblySavedIdV59B2=row.id;await openAssemblyV59B();$('assemblyLibraryDialogV59B3')?.close();}),assemblyButtonV59B('Xuất JSON',async()=>{const record=await assemblyReadV59B2(row.id);if(!record)throw Error('Bài giảng không tồn tại.');const clean=validateAssemblyV59B(record.plan,assemblyValidateV59B,{complete:true});downloadBlob(new Blob([JSON.stringify(clean)],{type:'application/json'}),projectFilename(clean.title+' - lap rap'));}),assemblyButtonV59B('Xóa',async()=>{if(!confirm('Xóa bài giảng đã lưu?'))return;await assemblyDeleteV59B2(row.id);if(assemblySavedIdV59B2===row.id)assemblySavedIdV59B2=null;host.replaceChildren();assemblyLibraryV59B2(host,status);}));const publishButton=assemblyButtonV59B('Lưu & xuất bản',async()=>{assemblyBusyV59B=true;publishButton.disabled=true;try{status.textContent='Đang lưu và xuất bản…';const row=await cloudSavePublishV62B1(rowLocalIdV62B);status.textContent='Đã xuất bản V'+row.version+' · '+row.title;const scroll=host.scrollTop;host.replaceChildren();assemblyLibraryV59B2(host,status);requestAnimationFrame(()=>{host.scrollTop=scroll;});}finally{assemblyBusyV59B=false;publishButton.disabled=false;}});publishButton.classList.add('cloud-publish-v62b1');item.append(publishButton);list.append(item);}}).catch(e=>{list.textContent=e.message;});cloudPanelV62B(host,status);}

let assemblyDraftV59B=null,assemblyPageV59B=0,assemblyBusyV59B=false;
const assemblyDraftKeyV59B='guided-assembly-draft-v59b';
function assemblyValidateV59B(m){return validateMasterV59A(m,masterOptionsV59A());}
function assemblyButtonV59B(label,fn){const b=lessonElement('button',label);b.type='button';b.onclick=()=>{if(assemblyBusyV59B)return;Promise.resolve().then(fn).catch(e=>{const s=$('assemblyWizardV59B')?.open?$('assemblyStatusV59B'):$('assemblyLibraryDialogV59B3')?.open?$('assemblyLibraryStatusV59B3'):null;if(s)s.textContent=e.message;else notify(e.message);});};return b;}
// ASSEMBLY_LIBRARY_UI_V59B3
function openAssemblyLibraryV59B3(){if(!canAuthorV61C)return;
 if(guidedLearning())return;
 let d=$('assemblyLibraryDialogV59B3');if(!d){d=lessonElement('dialog');d.id='assemblyLibraryDialogV59B3';d.setAttribute('aria-labelledby','assemblyLibraryHeadingV59B3');document.body.append(d);}
 d.replaceChildren();const head=lessonElement('header',undefined,'assembly-library-head');const title=lessonElement('h2','Thư viện bài lắp ráp robot');title.id='assemblyLibraryHeadingV59B3';head.append(title,assemblyButtonV59B('Đóng',()=>d.close()));
 const toolbar=lessonElement('div',undefined,'assembly-library-toolbar');const search=lessonElement('input');search.type='search';search.placeholder='Tìm tên bài giảng…';search.setAttribute('aria-label','Tìm bài lắp ráp');toolbar.append(search,assemblyButtonV59B('＋ Tạo bài mới',async()=>{if(assemblyDraftV59B&&!confirm('Tạo bài mới sẽ thay nội dung đang soạn. Đã lưu nháp hoặc xuất JSON chưa?'))return;await openAssemblyV59B(true);d.close();}));
 const host=lessonElement('div',undefined,'assembly-library-body'),status=lessonElement('p','','assembly-library-status');status.id='assemblyLibraryStatusV59B3';status.setAttribute('role','status');d.append(head,toolbar,host,status);assemblyLibraryV59B2(host,status);
 const filter=()=>{const q=search.value.trim().toLocaleLowerCase('vi');for(const row of host.querySelectorAll('.assembly-library-row'))row.hidden=!row.querySelector('strong').textContent.toLocaleLowerCase('vi').includes(q);};search.oninput=filter;const obs=new MutationObserver(filter);obs.observe(host,{childList:true,subtree:true});d.addEventListener('close',()=>obs.disconnect(),{once:true});if(!d.open)d.showModal();
}
function assemblyEntryV59B(l){if(!canAuthorV61C)return;let b=$('assemblyEntryV59B');if(!b){b=assemblyButtonV59B('Soạn bài lắp ráp robot',()=>openAssemblyV59B());b.id='assemblyEntryV59B';$('lessonCreate').after(b); /* ASSEMBLY_UI_V59B1 */}b.hidden=guidedLearning();let lib=$('assemblyLibraryEntryV59B3');if(!lib){lib=assemblyButtonV59B('Thư viện bài lắp ráp',openAssemblyLibraryV59B3);lib.id='assemblyLibraryEntryV59B3';b.after(lib);}lib.hidden=guidedLearning();}
async function openAssemblyV59B(fresh=false){if(!canAuthorV61C)return;if(guidedLearning())return;let d=$('assemblyWizardV59B');if(!d){d=lessonElement('dialog');d.id='assemblyWizardV59B';d.className='assembly-v59b';document.body.append(d);}if(fresh){assemblyDraftV59B=null;assemblySavedIdV59B2=null;}if(!fresh&&!assemblyDraftV59B){const old=await readMasterV59A(assemblyDraftKeyV59B);if(old){assemblyDraftV59B=validateAssemblyV59B(old,assemblyValidateV59B);if(typeof old.libraryId==='string'&&await assemblyReadV59B2(old.libraryId))assemblySavedIdV59B2=old.libraryId;}}assemblyPageV59B=0;renderAssemblyV59B();if(!d.open)d.showModal();}
function renderAssemblyV59B(keepScroll=false){if(!canAuthorV61C)return;const d=$('assemblyWizardV59B');const scroll=keepScroll?(d.querySelector('.assembly-body')?.scrollTop||0):0;d.replaceChildren();const header=lessonElement('div',undefined,'assembly-head');header.append(lessonElement('h2','Soạn bài lắp ráp robot'),assemblyButtonV59B('Đóng',()=>{d.close();}));d.append(header);const pages=['Thông tin','Mô hình robot mẫu','Thông tin linh kiện','Thứ tự lắp ráp','Xem trước & xuất'];const nav=lessonElement('div',undefined,'assembly-nav');pages.forEach((x,i)=>{const b=assemblyButtonV59B((i+1)+'. '+x,()=>{if(i>1&& !assemblyDraftV59B)throw Error('Hãy lưu mô hình mẫu trước.');assemblyPageV59B=i;renderAssemblyV59B();});b.disabled=i===assemblyPageV59B;b.setAttribute('aria-current',i===assemblyPageV59B?'step':'false');nav.append(b);});d.append(nav);const body=lessonElement('div',undefined,'assembly-body');d.append(body);const p=assemblyDraftV59B;const status=lessonElement('p','','assembly-status');status.id='assemblyStatusV59B';const input=(host,label,value,set,max=2000,multi=false)=>{const wrap=lessonElement('label',undefined,'assembly-field');wrap.append(lessonElement('span',label));const el=lessonElement(multi?'textarea':'input');el.maxLength=max;el.value=value;el.oninput=()=>set(el.value);wrap.append(el);host.append(wrap);};
 async function capture(source){if(p&&!confirm('Thay mô hình sẽ đặt lại thông tin và các bước. Tiếp tục?'))return;assemblyBusyV59B=true;try{const m=source?assemblyValidateV59B(source):await captureMasterV59A(JSON.parse(snapshot()),id=>stepAssets.get(id),masterOptionsV59A());assemblyDraftV59B=createAssemblyV59B(m,m.project.title.slice(0,120),defs);assemblySavedIdV59B2=null;assemblyPageV59B=0;renderAssemblyV59B();}finally{assemblyBusyV59B=false;}}

 if(assemblyPageV59B===1){body.append(lessonElement('p','Thiết kế và gia công robot trên bàn trước. Mô hình mẫu lưu độc lập, không thay đổi khi sửa bàn.'));body.append(assemblyButtonV59B('Ghi nhận bàn hiện tại làm mẫu',()=>{if(running||stepBusy||mode==='test')throw Error('Dừng mô phỏng và trở về Lắp ráp.');return capture();}),assemblyButtonV59B('Dùng mẫu V5.9A của bài đang chọn',async()=>{const m=await readMasterV59A(selectedLessonId);if(!m)throw Error('Bài đang chọn chưa có mô hình mẫu.');return capture(m);}));if(p)body.append(lessonElement('p',p.master.project.parts.length+' linh kiện · '+p.master.assets.length+' STEP'));}
 if(assemblyPageV59B===0){if(!p)body.append(lessonElement('p','Chọn mô hình ở giai đoạn 2 trước, sau đó quay lại để nhập thông tin.'));if(p){input(body,'Tên bài giảng',p.title,v=>p.title=v,120);input(body,'Mục tiêu',p.goal,v=>p.goal=v,3000,true);input(body,'Kết quả mong đợi',p.outcome,v=>p.outcome=v,3000,true);body.append(lessonElement('p',p.master.project.parts.length+' linh kiện · '+p.master.assets.length+' STEP'));}}
 if(p&&assemblyPageV59B===2){for(const q of p.master.project.parts){const item=lessonElement('details',undefined,'assembly-part');item.append(lessonElement('summary',p.info[q.id].name+' · '+q.id));for(const [k,label] of [['name','Tên hiển thị'],['purpose','Chức năng'],['principle','Nguyên lý hoạt động'],['placement','Giải thích vị trí cơ khí'],['notes','Lưu ý kỹ thuật']])input(item,label,p.info[q.id][k],v=>p.info[q.id][k]=v,k==='name'?120:2000,k!=='name');item.append(lessonElement('p',`XYZ: ${q.x}, ${q.y}, ${q.z} cm · Góc: ${q.rx}, ${q.r}, ${q.rz}°`));body.append(item);}}
 if(p&&assemblyPageV59B===3){const used=new Set(p.steps.flatMap(s=>s.partIds));const count=lessonElement('p',`${used.size}/${p.master.project.parts.length} linh kiện đã phân bước. Mỗi linh kiện chỉ thuộc một bước.`);body.append(count);p.steps.forEach((s,i)=>{const item=lessonElement('section',undefined,'assembly-part');item.append(lessonElement('h3','Bước '+(i+1)));input(item,'Tên bước',s.title,v=>s.title=v,120);input(item,'Giải thích thao tác',s.description,v=>s.description=v,2000,true);for(const q of p.master.project.parts){const label=lessonElement('label',undefined,'assembly-choice'),c=lessonElement('input');c.type='checkbox';c.checked=s.partIds.includes(q.id);c.disabled=used.has(q.id)&&!c.checked;c.dataset.assemblyPart=q.id;c.onchange=()=>{const taken=new Set(p.steps.filter(x=>x!==s).flatMap(x=>x.partIds));if(c.checked&&taken.has(q.id)){c.checked=false;return;}s.partIds=c.checked?[...new Set([...s.partIds,q.id])]:s.partIds.filter(id=>id!==q.id);const all=new Set(p.steps.flatMap(x=>x.partIds));for(const checkbox of body.querySelectorAll('input[data-assembly-part]'))checkbox.disabled=all.has(checkbox.dataset.assemblyPart)&&!checkbox.checked;count.textContent=`${all.size}/${p.master.project.parts.length} linh kiện đã phân bước. Mỗi linh kiện chỉ thuộc một bước.`;};label.append(c,document.createTextNode(p.info[q.id].name+' · '+q.id+' · XYZ '+[q.x,q.y,q.z].join(', ')));label.title=[p.info[q.id].purpose,p.info[q.id].principle,p.info[q.id].placement].filter(Boolean).join('\n');item.append(label);}for(const [label,delta] of [['↑',-1],['↓',1]])item.append(assemblyButtonV59B(label,()=>{const j=i+delta;if(j>=0&&j<p.steps.length){[p.steps[i],p.steps[j]]=[p.steps[j],p.steps[i]];renderAssemblyV59B(true);}}));item.append(assemblyButtonV59B('Xóa bước',()=>{if(p.steps.length===1)throw Error('Cần ít nhất một bước.');p.steps.splice(i,1);renderAssemblyV59B(true);}));body.append(item);});body.append(assemblyButtonV59B('Thêm bước',()=>{if(p.steps.length>=100)throw Error('Tối đa 100 bước.');p.steps.push({title:'Bước '+(p.steps.length+1),description:'',partIds:[]});renderAssemblyV59B(true);const area=$('assemblyWizardV59B').querySelector('.assembly-body');area.scrollTop=area.scrollHeight;}));}
 if(p&&assemblyPageV59B===4){body.append(lessonElement('h3',p.title),lessonElement('p',p.goal));p.steps.forEach((s,i)=>{const preview=stageAssemblyV59B(p,i);const section=lessonElement('section',undefined,'assembly-part');section.append(lessonElement('h3',(i+1)+'. '+s.title),lessonElement('p',s.description),lessonElement('p',`${preview.parts.length} linh kiện tích lũy · ${preview.joints.length} liên kết · ${preview.motionJoints.length} khớp · ${preview.wires.length} dây`));for(const id of s.partIds){const x=p.info[id],det=lessonElement('details');det.append(lessonElement('summary',x.name));for(const k of ['purpose','principle','placement','notes'])det.append(lessonElement('p',x[k]));section.append(det);}body.append(section);});body.append(lessonElement('p',p.outcome));body.append(assemblyButtonV59B('Kiểm tra & xuất bài lắp ráp',()=>{const clean=validateAssemblyV59B(p,assemblyValidateV59B,{complete:true});downloadBlob(new Blob([JSON.stringify(clean)],{type:'application/json'}),projectFilename(clean.title+' - lap rap'));status.textContent='Đã kiểm tra cấu trúc và xuất gói bài lắp ráp.';}));}
 const foot=lessonElement('div',undefined,'assembly-foot');foot.append(assemblyButtonV59B('Lưu nháp',async()=>{if(!assemblyDraftV59B)throw Error('Chưa có mô hình mẫu.');const clean=validateAssemblyV59B(assemblyDraftV59B,assemblyValidateV59B);await writeMasterV59A(assemblyDraftKeyV59B,{...clean,libraryId:assemblySavedIdV59B2});status.textContent='Đã lưu nháp trên thiết bị.';}));const file=lessonElement('input');file.type='file';file.accept='.json';file.hidden=true;const imp=assemblyButtonV59B('Nhập gói bài lắp ráp',()=>{});imp.onclick=()=>file.click();file.onchange=async()=>{try{const f=file.files[0];if(!f)return;if(f.size>50*1024*1024)throw Error('File vượt 50 MB.');const next=validateAssemblyV59B(JSON.parse(await f.text()),assemblyValidateV59B);if(assemblyDraftV59B&&!confirm('Thay bản nháp hiện tại?'))return;assemblyDraftV59B=next;assemblySavedIdV59B2=null;assemblyPageV59B=0;renderAssemblyV59B();}catch(e){status.textContent=e.message;}};foot.append(imp,file,assemblyButtonV59B('Trước',()=>{assemblyPageV59B=Math.max(0,assemblyPageV59B-1);renderAssemblyV59B();}),assemblyButtonV59B(assemblyPageV59B===4?'Lưu bài giảng robot':'Tiếp theo',()=>{if(!assemblyDraftV59B&&assemblyPageV59B!==0)throw Error('Chưa có mô hình mẫu.');if(assemblyPageV59B===4)return assemblySaveV59B2(status);assemblyPageV59B=Math.min(4,assemblyPageV59B+1);renderAssemblyV59B();}));foot.querySelector('button:last-child')?.classList.add('assembly-primary');d.append(status,foot);if(keepScroll)body.scrollTop=scroll;}

// AUTO_ASSEMBLY_V59C — uses published V59B2 records; never changes teacher plans.
const assemblySessionKeyV59C=scopedKeyV61C('guided-assembly-session-v59c');
let assemblySessionV59C=null,assemblyPendingV59C=false,assemblyListEpochV59C=0,assemblyDetailEpochV59C=0,assemblySelectionV59C=null,assemblySelectedPlanV59C=null,assemblyHoverAtV59C=0;
const assemblyMIMEV59C='application/x-robolab-assembly-part';
function assemblyActiveV59C(){return !!assemblySessionV59C;}
function assemblyProgressV59C(){const s=assemblySessionV59C;return progressAssemblyV59C(s.plan,s.placed,s.step);}
function assemblyStudentButtonV59C(label,fn){const b=lessonElement('button',label);b.type='button';b.onclick=()=>{if(assemblyPendingV59C)return;Promise.resolve().then(fn).catch(e=>{console.error(e);notify(e.message);});};return b;}
// ASSEMBLY_DEMO_V59D
let assemblyDemoV59D=false;
function assemblyCanDemoV59D(){return assemblyActiveV59C()&&!assemblyPendingV59C&&assemblyProgressV59C().complete;}
function assemblyDemoAllowedV59D(){return assemblyDemoV59D&&assemblyActiveV59C()&&assemblyProgressV59C().complete;}
function assemblyDemoStatusV59D(){const el=$('assemblyDemoStatusV59D'),b=$('assemblyDemoRunV59D');if(!el||!b)return;el.textContent=running?(paused?'Đang tạm dừng':'Đang mô phỏng · '+Math.floor(simElapsed)+' ms'):'Sẵn sàng chạy thử';b.textContent=running?'■ Dừng mô phỏng':'▶ Chạy thử mô hình';}
function assemblyEndDemoV59D(){if(!assemblyDemoV59D)return;stop(false);if(mode==='test')setMode('build');assemblyDemoV59D=false;document.body.classList.remove('assembly-demo-v59d');$('assemblyTooltipV59C')?.setAttribute('hidden','');}
function assemblyRunDemoV59D(){if(!assemblyCanDemoV59D())return notify('Lắp đủ linh kiện trước khi chạy thử.');if(running){stop();assemblyDemoStatusV59D();return;}const s=assemblySessionV59C,project=assemblySessionModelV59C(s);if(!project.parts.some(p=>p.type==='uno'||p.type==='battery'))return notify('Mẫu này không có Arduino hoặc nguồn pin để mô phỏng.');if(!assemblyDemoV59D){assemblyDemoV59D=true;document.body.classList.add('assembly-demo-v59d');}try{state.code=project.code;$('code').value=project.code;virtualInputs.clear();sensorDistances.clear();if(project.robot){if(mode!=='test')setMode('test');if(!activeRobot)throw Error('Cấu hình robot mẫu chưa hợp lệ.');}else if(mode!=='build')setMode('build');showTab('serial');start();renderGuide();assemblyDemoStatusV59D();}catch(e){assemblyEndDemoV59D();notify(e.message);renderGuide();}}
function assemblyDemoCardV59D(host,s){const card=lessonElement('section',undefined,'assembly-demo-card-v59d');card.append(lessonElement('small','GIAI ĐOẠN 2 · VẬN HÀNH'),lessonElement('h3','Khám phá mô hình hoạt động'),lessonElement('p',s.plan.master.project.robot?'Quan sát robot di chuyển trên sân thử bằng chương trình mẫu.':'Quan sát các linh kiện và cơ cấu hoạt động theo chương trình mẫu.'));const result=lessonElement('div',s.plan.outcome,'assembly-result-v59d');card.append(result);const status=lessonElement('p','','assembly-demo-status-v59d');status.id='assemblyDemoStatusV59D';const run=assemblyStudentButtonV59C('▶ Chạy thử mô hình',assemblyRunDemoV59D);run.id='assemblyDemoRunV59D';run.className='assembly-demo-run-v59d';run.disabled=assemblyPendingV59C||!s.plan.master.project.parts.some(p=>p.type==='uno'||p.type==='battery');card.append(status,run);if(run.disabled&&!assemblyPendingV59C)card.append(lessonElement('p','Mẫu cơ khí chưa có nguồn hoặc bộ điều khiển được hỗ trợ.'));if(assemblyDemoV59D){card.append(assemblyStudentButtonV59C('Trở về bàn lắp ráp',()=>{assemblyEndDemoV59D();renderGuide();}));}host.append(card);assemblyDemoStatusV59D();}

function assemblyStudentInfoV59C(host,info){if(!info)return;const card=lessonElement('section',undefined,'assembly-info-v59d'),head=lessonElement('header',undefined,'assembly-info-head-v59d');head.append(lessonElement('small','KIẾN THỨC LINH KIỆN'),lessonElement('strong',info.name));card.append(head);for(const [k,label] of [['purpose','01 · Chức năng'],['principle','02 · Nguyên lý hoạt động'],['placement','03 · Vị trí cơ khí'],['notes','04 · Lưu ý kỹ thuật']])if(info[k]){const row=lessonElement('section',undefined,'assembly-info-field-v59d');row.append(lessonElement('h4',label),lessonElement('p',info[k]));card.append(row);}host.append(card);}
function assemblySelectPracticeV59C(){assemblySelectionV59C=null;assemblySelectedPlanV59C=null;++assemblyDetailEpochV59C;}
function assemblySourceV59C(){const select=$('lessonSource');if(!select.querySelector('option[value="assembly"]')){const o=lessonElement('option','Lắp ráp robot');o.value='assembly';select.append(o);}}
async function assemblyListStudentV59C(){const epoch=++assemblyListEpochV59C, source=$('lessonSource').value, query=$('lessonSearch').value.trim().toLocaleLowerCase('vi'),level=$('lessonLevel').value;try{const rows=await assemblyListV59B2();if(epoch!==assemblyListEpochV59C)return;const all=rows.filter(r=>r&&typeof r.id==='string'&&typeof r.title==='string');const visible=(source==='builtin'||level!=='all')?[]:all.filter(r=>r.title.toLocaleLowerCase('vi').includes(query));const list=$('lessonList'),cards=[];for(const row of visible.sort((a,b)=>b.updated-a.updated)){const b=lessonElement('button',undefined,'lesson-card assembly-lesson-card-v59c');b.type='button';b.dataset.assemblyId=row.id;b.setAttribute('aria-pressed','false');b.append(lessonElement('span','Lắp ráp theo mẫu'),lessonElement('strong',row.title),lessonElement('small',row.parts+' linh kiện · '+row.steps+' bước'));b.onclick=()=>assemblyDetailV59C(row.id);cards.push(b);}list.prepend(...cards);const n=list.querySelectorAll('button.lesson-card').length;$('lessonCount').textContent=n+' / '+(allLessons().length+all.length)+' bài học';if(assemblySelectionV59C&&visible.some(r=>r.id===assemblySelectionV59C))await assemblyDetailV59C(assemblySelectionV59C);else if(source==='assembly'&&visible.length)await assemblyDetailV59C(visible[0].id);else {const had=!!assemblySelectionV59C;assemblySelectPracticeV59C();if(source==='assembly')$('lessonDetail').textContent='Không có bài lắp ráp phù hợp.';else if(had)showLessonDetail();}}catch(e){if(epoch===assemblyListEpochV59C)notify('Không đọc được bài lắp ráp: '+e.message);}}
async function assemblyDetailV59C(id){const epoch=++assemblyDetailEpochV59C;assemblySelectionV59C=id;assemblySelectedPlanV59C=null;const panel=$('lessonDetail');panel.textContent='Đang đọc bài lắp ráp…';for(const b of $('lessonList').querySelectorAll('.lesson-card'))b.setAttribute('aria-pressed',String(b.dataset.assemblyId===id));for(const k of ['lessonEdit','lessonDuplicate','lessonShare','lessonDelete','lessonBegin'])$(k).disabled=true;$('lessonModels').hidden=true;try{const record=await assemblyReadV59B2(id);if(epoch!==assemblyDetailEpochV59C)return;if(!record)throw Error('Bài lắp ráp không tồn tại.');const p=validateAssemblyV59B(record.plan,assemblyValidateV59B,{complete:true});assemblySelectedPlanV59C=p;panel.replaceChildren(lessonElement('span','Lắp ráp theo mẫu · '+p.master.project.parts.length+' linh kiện · '+p.steps.length+' bước','lesson-meta'),lessonElement('h3',p.title),lessonElement('p',p.goal),lessonElement('h4','Thứ tự lắp ráp'));const ol=lessonElement('ol');for(const s of p.steps)ol.append(lessonElement('li',s.title+' ('+s.partIds.length+' linh kiện)'));panel.append(ol,lessonElement('h4','Kết quả mong đợi'),lessonElement('p',p.outcome));$('lessonBegin').disabled=false;$('lessonBegin').textContent=assemblySessionV59C?.id===id?'Tiếp tục lắp ráp':'Bắt đầu lắp ráp';}catch(e){if(epoch===assemblyDetailEpochV59C)panel.textContent=e.message;}}
async function assemblyAssetsV59C(plan,old={}){const mapping={},staged=[];for(const a of plan.master.assets){const prior=old[a.id];if(prior&&/^step-[a-f0-9]+$/.test(prior)&&stepAssets.has(prior)){mapping[a.id]=prior;continue;}const raw=atob(a.data),original=new File([Uint8Array.from(raw,c=>c.charCodeAt(0))],a.filename);const result=await importStep(original),id=newStepId(),asset={id,name:a.name,original,meshes:result.meshes,triangles:result.triangles};const preview=makeStepModel(asset);asset.size=preview.size.toArray();preview.g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});mapping[a.id]=id;staged.push(asset);}if(staged.length){await saveStepAssets(staged);for(const a of staged){registerStep(a);refreshStepThumbnail(a);}}return mapping;}
function assemblySessionModelV59C(s){return assemblyProjectV59C(s.plan,s.placed,s.step,s.mapping,EMPTY_SKETCH);}
async function assemblyPersistV59C(s){await writeMasterV59A(assemblySessionKeyV59C,s);}
function assemblyApplyV59C(s,first=false){const project=assemblySessionModelV59C(s);assemblySessionV59C=s;document.body.classList.add('assembly-learning-v59c');history=[];future=[];selected=null;restore(JSON.stringify(project));setTool('orbit');renderCatalog();renderGuide();if(first){resetCam('iso');const workspace=document.querySelector('.workspace');workspace?.classList.remove('ui-no-library','ui-no-inspector');resize();} $('code').readOnly=true;$('hint').textContent='Kéo linh kiện của bước hiện tại vào bàn · Kéo nền để xoay';}
async function assemblyBeginV59C(){if(assemblyPendingV59C||!assemblySelectionV59C||!assemblySelectedPlanV59C)return;if(assemblySessionV59C?.id===assemblySelectionV59C){$('lessonDialog').close();return;}if(assemblyActiveV59C())return notify('Thoát bài lắp ráp hiện tại trước khi bắt đầu bài khác.');if(running||stepBusy)return notify('Dừng mô phỏng và chờ xử lý STEP.');if(!guidedLearning())return notify('Chuyển sang chế độ Học tập trước khi bắt đầu lắp ráp.');if((state.parts.length||state.lesson)&&!confirm('Bắt đầu lắp ráp sẽ thay bàn hiện tại. Xuất dự án trước nếu cần giữ lại. Tiếp tục?'))return;const id=assemblySelectionV59C,plan=assemblySelectedPlanV59C;assemblyPendingV59C=true;stepBusy=true;$('lessonBegin').disabled=true;try{const mapping=await assemblyAssetsV59C(plan);const s={id,plan,mapping,placed:[],step:0};await assemblyPersistV59C(s);if(mode!=='build')setMode('build');$('lessonDialog').close();assemblyApplyV59C(s,true);notify('Đã mở bài lắp ráp.');}catch(e){notify(e.message);}finally{assemblyPendingV59C=false;stepBusy=false;$('lessonBegin').disabled=false;if(assemblyActiveV59C()){renderCatalog();renderGuide();}}}
async function assemblyResumeV59C(){assemblyPendingV59C=true;try{const raw=await readMasterV59A(assemblySessionKeyV59C);if(!raw)return;const plan=validateAssemblyV59B(raw.plan,assemblyValidateV59B,{complete:true});progressAssemblyV59C(plan,raw.placed,raw.step);const mapping=await assemblyAssetsV59C(plan,raw.mapping||{});const s={id:raw.id,plan,mapping,placed:raw.placed,step:raw.step};await assemblyPersistV59C(s);if(mode!=='build')setMode('build');assemblyApplyV59C(s,true);notify('Đã khôi phục tiến độ lắp ráp.');}catch(e){console.warn('Assembly resume:',e);notify('Không khôi phục được bài lắp ráp: '+e.message);}finally{assemblyPendingV59C=false;if(assemblyActiveV59C()){renderCatalog();renderGuide();}}}
async function assemblyExitV59C(){if(!assemblyActiveV59C()||assemblyPendingV59C)return;if(!confirm('Thoát bài lắp ráp? Mô hình trên bàn được giữ lại, tiến độ bài lắp ráp này sẽ kết thúc.'))return;assemblyEndDemoV59D();assemblyPendingV59C=true;try{await deleteMasterV59A(assemblySessionKeyV59C);assemblySessionV59C=null;document.body.classList.remove('assembly-learning-v59c');$('assemblyStudentGuideV59C')?.remove();$('assemblyTooltipV59C')?.remove();$('code').readOnly=false;setTool('select');updateUI();renderCatalog();autoSave();notify('Đã thoát bài lắp ráp.');if($('lessonDialog').open)renderLessonList();}finally{assemblyPendingV59C=false;}}
async function assemblyMoveStepV59C(i,reset=false){if(!assemblyActiveV59C()||assemblyPendingV59C)return;const s=assemblySessionV59C;progressAssemblyV59C(s.plan,s.placed,i);if(reset&&!confirm('Lắp lại bước này? Các linh kiện từ bước này trở đi sẽ được tháo.'))return;assemblyEndDemoV59D();const next={...s,step:i,placed:reset?rewindAssemblyV59C(s.plan,s.placed,i):s.placed};assemblyPendingV59C=true;try{await assemblyPersistV59C(next);if(reset)assemblyApplyV59C(next);else{assemblySessionV59C=next;renderGuide();renderCatalog();}}finally{assemblyPendingV59C=false;renderCatalog();renderGuide();}}
async function assemblyAnimateV59C(id,from){const g=modelMap.get(id)?.g;if(!g)return;const target=g.position.clone(),end=g.quaternion.clone(),start=from?assembly.worldToLocal(from.clone()):target.clone().add(new T.Vector3(0,2.5,0));if(![start.x,start.y,start.z].every(Number.isFinite)||start.distanceTo(target)>45)start.copy(target).add(new T.Vector3(0,2.5,0));const begin=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-.25).multiply(end);const wasVisible=wiresRoot.visible;wiresRoot.visible=false;const t0=performance.now();try{await new Promise(resolve=>{function tick(t){const k=Math.min(1,(t-t0)/360),v=1-Math.pow(1-k,3);g.position.lerpVectors(start,target,v);g.quaternion.copy(begin).slerp(end,v);if(k<1)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});}finally{g.position.copy(target);g.quaternion.copy(end);wiresRoot.visible=wasVisible;drawWires();}}
async function assemblyPlaceV59C(id,from=null){if(!assemblyActiveV59C()||assemblyPendingV59C)return;const s=assemblySessionV59C;const next={...s,placed:placeAssemblyV59C(s.plan,s.placed,s.step,id)};assemblyPendingV59C=true;try{await assemblyPersistV59C(next);assemblyApplyV59C(next);await assemblyAnimateV59C(id,from);notify('Đã gắn '+s.plan.info[id].name+' vào vị trí mẫu.');}finally{assemblyPendingV59C=false;renderGuide();renderCatalog();}}
function assemblyCatalogV59C(){const s=assemblySessionV59C,p=assemblyProgressV59C(),host=$('catalog');host.replaceChildren();const step=s.plan.steps[s.step],missing=step.partIds.filter(id=>!p.placed.includes(id));$('catalogCount').textContent=missing.length;host.append(lessonElement('p','Linh kiện bước '+(s.step+1),'assembly-catalog-title-v59c'));for(const id of step.partIds){const q=s.plan.master.project.parts.find(q=>q.id===id),info=s.plan.info[id],done=p.placed.includes(id);const b=assemblyStudentButtonV59C('',()=>assemblyPlaceV59C(id));b.className='part-card assembly-student-card-v59c';b.disabled=done||p.frontier!==s.step||assemblyPendingV59C;b.draggable=!b.disabled;b.title=[info.name,info.purpose,info.principle,info.placement,info.notes].filter(Boolean).join('\n');const mini=lessonElement('div',undefined,'mini'),img=lessonElement('img');img.alt='';img.src=thumbs[s.mapping[q.type]||q.type]||'';mini.append(img);b.append(mini,lessonElement('strong',info.name),lessonElement('small',done?'✓ Đã lắp':'Kéo vào bàn 3D hoặc bấm để gắn'));b.addEventListener('dragstart',e=>{if(b.disabled){e.preventDefault();return;}e.dataTransfer.setData(assemblyMIMEV59C,id);e.dataTransfer.setData('text/plain','robolab-guided:'+id);e.dataTransfer.effectAllowed='copy';});host.append(b);}if(!missing.length)host.append(lessonElement('p',p.complete?'Đã lắp đủ robot.':'Đã lắp đủ linh kiện. Bấm bước tiếp theo.'));}
function assemblyGuideV59C(){const s=assemblySessionV59C,p=assemblyProgressV59C(),step=s.plan.steps[s.step];clearVisualV58();const guide=$('lessonGuide');guide.hidden=false;document.body.classList.add('guided-v4-active');$('guideTitle').textContent=s.plan.title;$('guideProgress').max=s.plan.steps.length;$('guideProgress').value=p.done.filter(Boolean).length;$('guideCount').textContent=p.done.filter(Boolean).length+'/'+s.plan.steps.length+' bước · '+p.placed.length+'/'+s.plan.master.project.parts.length+' linh kiện';$('guidePosition').textContent='Bước '+(s.step+1)+'/'+s.plan.steps.length;$('guideInstruction').textContent=step.description;$('guideGoalV4').textContent=s.plan.goal;$('guideBody').hidden=false;const steps=$('guideSteps');steps.replaceChildren();s.plan.steps.forEach((x,i)=>{const b=assemblyStudentButtonV59C((p.done[i]?'✓ ':'')+(i+1),()=>assemblyMoveStepV59C(i));b.title=x.title;b.disabled=i>p.max||assemblyPendingV59C;b.dataset.done=String(p.done[i]);b.setAttribute('aria-current',i===s.step?'step':'false');steps.append(b);});let host=$('assemblyStudentGuideV59C');if(!host){host=lessonElement('div');host.id='assemblyStudentGuideV59C';$('guideBody').append(host);}host.replaceChildren(lessonElement('h3',step.title),lessonElement('p',p.complete?'Đã hoàn thành robot mẫu.':p.done[s.step]?'Đã hoàn thành bước này.':'Kéo linh kiện từ thư viện vào bàn để tự động lắp.'));for(const id of step.partIds){const d=lessonElement('details');d.append(lessonElement('summary',(p.placed.includes(id)?'✓ ':'')+s.plan.info[id].name));const info=lessonElement('div');assemblyStudentInfoV59C(info,s.plan.info[id]);d.append(info);host.append(d);}const buttons=lessonElement('div',undefined,'assembly-step-actions-v59c');const prev=assemblyStudentButtonV59C('← Trước',()=>assemblyMoveStepV59C(s.step-1)),next=assemblyStudentButtonV59C('Tiếp theo →',()=>assemblyMoveStepV59C(s.step+1));prev.disabled=s.step===0||assemblyPendingV59C;next.disabled=s.step===s.plan.steps.length-1||!p.done[s.step]||assemblyPendingV59C;buttons.append(prev,next);host.append(buttons);if(p.complete)assemblyDemoCardV59D(host,s);const reset=assemblyStudentButtonV59C('Lắp lại từ bước này',()=>assemblyMoveStepV59C(s.step,true));reset.disabled=assemblyPendingV59C;host.append(reset,assemblyStudentButtonV59C('Thoát bài lắp ráp',assemblyExitV59C));}
function assemblyInspectorV59C(){clearMachiningPreview();$('inspectorTabs').hidden=true;const host=$('selection');host.replaceChildren();const s=assemblySessionV59C;if(selected&&s.plan.info[selected])assemblyStudentInfoV59C(host,s.plan.info[selected]);else host.append(lessonElement('p','Chạm hoặc trỏ chuột vào linh kiện để xem thông tin.'));}
function assemblyHoverV59C(e){if(!assemblyActiveV59C()||assemblyPendingV59C||e.buttons){const tip=$('assemblyTooltipV59C');if(tip)tip.hidden=true;return;}const now=performance.now();if(now-assemblyHoverAtV59C<60)return;assemblyHoverAtV59C=now;const id=pick(e).id,info=assemblySessionV59C.plan.info[id];let tip=$('assemblyTooltipV59C');if(!tip){tip=lessonElement('div');tip.id='assemblyTooltipV59C';tip.hidden=true;$('canvasHost').append(tip);}if(!info){tip.hidden=true;return;}if(tip.dataset.part!==id){tip.dataset.part=id;tip.replaceChildren();assemblyStudentInfoV59C(tip,info);}tip.hidden=false;const r=$('canvasHost').getBoundingClientRect();tip.style.left=Math.max(4,Math.min(e.clientX-r.left+14,r.width-tip.offsetWidth-4))+'px';tip.style.top=Math.max(4,Math.min(e.clientY-r.top+14,r.height-tip.offsetHeight-4))+'px';}
function bindAssemblyStudentV59C(){assemblySourceV59C();renderer.domElement.addEventListener('pointermove',assemblyHoverV59C);renderer.domElement.addEventListener('pointerleave',()=>{const tip=$('assemblyTooltipV59C');if(tip)tip.hidden=true;});$('canvasHost').addEventListener('drop',e=>{if(!assemblyActiveV59C())return;e.preventDefault();e.stopImmediatePropagation();const id=e.dataTransfer.getData(assemblyMIMEV59C);if(!id)return notify('Chỉ kéo linh kiện của bước hiện tại.');let from=null;try{from=planePoint(e,0);}catch{}assemblyPlaceV59C(id,from).catch(x=>notify(x.message));},true);document.addEventListener('click',e=>{if(!assemblyActiveV59C())return;const bad=e.target.closest('#templates,#renameProject,#openProject,#run,#resetCode,#arenaOpen,#mazeStart,#robotConfigure,#undo,#redo,#deletePart,[data-mode],[data-tool],#guideCollapse,#guideConfirmV4,#guideCompleteOpenV41,#guideReset,#guideHintToggle,#guidePrev,#guideNext,#netPanel button,#importStep,#customImport,#customExport,#assetDelete');if(bad){e.preventDefault();e.stopImmediatePropagation();notify('Dùng các bước lắp ráp để thao tác.');}},true);}

function showLessonDetail(){
 const l=getLesson(selectedLessonId)|| (state.lesson?.id===selectedLessonId?activeLesson(state.lesson):null),panel=$('lessonDetail');panel.replaceChildren();refreshLessonModels(l);refreshMasterV59A(l);assemblyEntryV59B(l);$('lessonEdit').disabled=!l?.custom;$('lessonDelete').disabled=!l?.custom;$('lessonDuplicate').disabled=!l;$('lessonShare').disabled=!l;if(!l){panel.append(lessonElement('p','Không có bài học phù hợp.'));$('lessonBegin').disabled=true;return;}
 const active=state.lesson?.id===l.id;$('lessonBegin').disabled=false;$('lessonBegin').textContent=active?'Tiếp tục bài học':l.starter?'Bắt đầu từ mô hình khởi đầu':'Bắt đầu từ bàn trống';
 panel.append(lessonElement('span',(l.custom?'Tự tạo':'Mặc định')+' · '+LEVELS[l.level]+' · '+l.minutes+' phút','lesson-meta'),lessonElement('h3',l.title),lessonElement('p',l.goal),lessonElement('h4','Kiến thức'),lessonElement('p',l.concepts.join(' · ')),lessonElement('h4','Linh kiện cần có'));
 const parts=lessonElement('div',undefined,'lesson-inventory');for(const r of inventory(l,active?state.parts:[])){const row=lessonElement('div');row.append(lessonElement('span',defs[r.type]?.name||r.type),lessonElement('strong',active?r.actual+'/'+r.required:'× '+r.required,active&&r.ready?'lesson-ready':''));parts.append(row);}panel.append(parts,lessonElement('h4','Hướng dẫn thực hành'));
 const steps=lessonElement('ol');for(const step of l.steps)steps.append(lessonElement('li',step));panel.append(steps,lessonElement('h4','Kết quả mong đợi'),lessonElement('p',l.outcome));
 if(active){const s=validateLesson(state.lesson);panel.append(lessonElement('p','Tiến độ hướng dẫn: '+s.done.length+'/'+l.steps.length+' bước tự xác nhận. Bước hiện tại: '+(s.step+1)+'.','lesson-meta'));}if(active)panel.append(lessonElement('p','Đang thực hành. Số linh kiện chỉ là thông tin tham khảo, chưa phải kết quả chấm bài.','lesson-meta'));
}
function renderLessonList(){
 ++assemblyDetailEpochV59C;assemblySelectedPlanV59C=null;if($('lessonSource').value==='assembly')$('lessonLevel').value='all';
 const list=$('lessonList'),items=$('lessonSource').value==='assembly'?[]:filterLessons($('lessonSearch').value,$('lessonLevel').value,$('lessonSource').value);list.replaceChildren();if(!items.some(l=>l.id===selectedLessonId))selectedLessonId=items[0]?.id||null;
 for(const l of items){const b=lessonElement('button',undefined,'lesson-card');b.type='button';b.setAttribute('aria-pressed',String(l.id===selectedLessonId));b.append(lessonElement('span',(l.custom?'Tự tạo':l.id)+' · '+LEVELS[l.level]),lessonElement('strong',l.title),lessonElement('small',state.lesson?.id===l.id?'Đang thực hành':l.minutes+' phút'));b.onclick=()=>{assemblySelectPracticeV59C();selectedLessonId=l.id;renderLessonList();};list.append(b);}
 $('lessonCount').textContent=items.length+' / '+allLessons().length+' bài học';showLessonDetail();if(assemblySelectionV59C)$('lessonBegin').disabled=true;assemblyListStudentV59C();
}
function openLessons(){assemblySelectPracticeV59C();if(assemblyActiveV59C())assemblySelectionV59C=assemblySessionV59C.id;selectedLessonId=state.lesson?.id||'L01';$('lessonSearch').value='';$('lessonLevel').value='all';$('lessonSource').value='all';renderLessonList();$('lessonDialog').showModal();}
let hintShown=false,guideKey='';
// GUIDED_LEARNING_V4
function guidedLearning(){return document.body.dataset.uiMode==='learn';}
// AUTO_STEP_V511
function autoPreparation(lesson,s,missing,learning){
 if(!learning||lesson.custom||s.step!==0||lesson.steps.length<2||s.done.includes(0)||missing.length)return s;
 return {...s,done:[...new Set([...s.done,0])].sort((a,b)=>a-b),step:1};
}
// WIRING_VALIDATION_V52
function lessonWiringResult(lesson){if(!wiringRequired(lesson,1))return {ok:true,message:''};const net=circuit();return checkLedWiring(state.parts,net.root,pinMap.keys());}
let codeGuideTimerV56;
function scheduleCodeGuideV56(){clearTimeout(codeGuideTimerV56);codeGuideTimerV56=setTimeout(()=>{if(state.lesson)renderGuide();},350);}
// VISUAL_GUIDANCE_V58: a read-only projected overlay, outside raycastable scene objects.
let visualPlanV58=null,visualStepV58='',visualModeV58=null,visualPendingModeV58=null,visualPaintAtV58=0,visualSvgV58=null,visualPanelV58=null;
let visualEnabledV58=true,visualAutoV58=true;
try{visualEnabledV58=localStorage.getItem('robolab-visual-v58')!=='off';visualAutoV58=localStorage.getItem('robolab-visual-auto-v58')!=='off';}catch{}
const visualBoundsV58=new WeakMap();
function visualSaveV58(k,v){try{localStorage.setItem(k,v?'on':'off');}catch{}}
function visualControlsV58(){
 if(visualPanelV58)return;
 const panel=lessonElement('div',undefined,'visual-v58-panel');panel.id='visualGuideV58';
 const title=lessonElement('strong','Hướng dẫn trực quan');const options=lessonElement('div',undefined,'visual-v58-options');
 function toggle(label,checked,fn){const l=lessonElement('label'),input=lessonElement('input');input.type='checkbox';input.checked=checked;input.onchange=()=>fn(input.checked);l.append(input,document.createTextNode(' '+label));return l;}
 options.append(toggle('Hiện gợi ý 3D',visualEnabledV58,v=>{visualEnabledV58=v;visualSaveV58('robolab-visual-v58',v);visualStepV58='';renderGuide();}),toggle('Tự chuyển chế độ',visualAutoV58,v=>{visualAutoV58=v;visualSaveV58('robolab-visual-auto-v58',v);visualStepV58='';renderGuide();}));
 const note=lessonElement('p');note.id='visualNoteV58';note.setAttribute('role','status');
 const action=lessonElement('button','Hiện linh kiện cần thêm');action.id='visualLibraryV58';action.type='button';action.onclick=()=>{if(!visualPlanV58?.missing.length)return;const t=visualPlanV58.missing[0].type;filter='Tất cả';$('search').value=defs[t]?.name||t;const category=$('componentCategoryV51');if(category)category.value=filter;renderCatalog();visualMarkCatalogV58();$('catalog').querySelector('.visual-v58-needed')?.scrollIntoView({block:'nearest'});};
 panel.append(title,options,note,action);$('guideInstruction').after(panel);visualPanelV58=panel;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='visualOverlayV58';svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');$('stage').append(svg);visualSvgV58=svg;
}
function visualMarkCatalogV58(){const missing=new Set(visualEnabledV58?(visualPlanV58?.missing||[]).map(p=>p.type):[]);for(const b of $('catalog')?.querySelectorAll('[data-v58-type]')||[])b.classList.toggle('visual-v58-needed',missing.has(b.dataset.v58Type));}
function clearVisualV58(){visualPlanV58=null;visualStepV58='';visualModeV58=null;visualPendingModeV58=null;if(visualPanelV58)visualPanelV58.hidden=true;if(visualSvgV58)visualSvgV58.replaceChildren();visualMarkCatalogV58();}
function updateVisualV58(l,s){
 if(!guidedLearning()){clearVisualV58();return;}
 visualControlsV58();visualPanelV58.hidden=false;
 const rule=l.criteria?.[s.step],key=s.id+':'+s.step;let plan=null;
 if(visualEnabledV58&&!s.done.includes(s.step)){
  let lesson=l;
  if(!rule&&!l.custom){const required=componentRequired(l,s.step);if(Object.keys(required).length)lesson={criteria:{[s.step]:{kind:'parts',parts:required}}};}
  plan=guidancePlan(lesson,s.step,state.parts,circuit(false).root,{names:defs,joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives()});
 }
 visualPlanV58=plan;const note=$('visualNoteV58');note.textContent=!visualEnabledV58?'Đã tắt gợi ý trực quan.':s.done.includes(s.step)?'':plan?.notes.slice(0,3).join('\n')||'Thực hiện yêu cầu của bước.';note.hidden=!note.textContent;
 $('visualLibraryV58').hidden=!plan?.missing.length;visualMarkCatalogV58();
 if(!plan||!visualEnabledV58){visualSvgV58.replaceChildren();visualPendingModeV58=null;}
 if(key!==visualStepV58||visualModeV58!==plan?.mode){visualStepV58=key;visualModeV58=plan?.mode;visualPendingModeV58=visualAutoV58&&plan?.mode?{key,mode:plan.mode}:null;}
 // Do not interrupt a running simulation, a drag, or a student's explicit choice after entry.
}
function visualLocalBoundsV58(g){
 if(visualBoundsV58.has(g))return visualBoundsV58.get(g);
 g.updateWorldMatrix(true,true);const inv=g.matrixWorld.clone().invert(),box=new T.Box3();g.traverse(o=>{if(!o.isMesh||!o.geometry)return;if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();if(o.geometry.boundingBox)box.union(o.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld)));});if(box.isEmpty())box.set(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));visualBoundsV58.set(g,box);return box;
}
function paintVisualV58(){
 if(!visualSvgV58)return;
 if(visualPendingModeV58&&!running&&!drag){const p=visualPendingModeV58;visualPendingModeV58=null;if(p.key===visualStepV58&&guidedLearning()&&visualAutoV58&&p.mode!==mode){setMode(p.mode);}}
 if(!visualEnabledV58||!visualPlanV58||!guidedLearning()||![visualPlanV58.parts,visualPlanV58.links,visualPlanV58.anchors,visualPlanV58.ghosts].some(a=>a.length)){if(visualSvgV58.childNodes.length)visualSvgV58.replaceChildren();return;}
 const now=performance.now();if(now-visualPaintAtV58<66)return;visualPaintAtV58=now;
 const w=visualSvgV58.clientWidth,h=visualSvgV58.clientHeight;if(!w||!h)return;visualSvgV58.setAttribute('viewBox',`0 0 ${w} ${h}`);camera.updateMatrixWorld();
 const nodes=[],ns='http://www.w3.org/2000/svg';
 const add=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;nodes.push(e);};
 const project=v=>{if(!v)return null;const q=v.clone().project(camera);return Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.z>=-1&&q.z<=1?{x:(q.x+1)*w/2,y:(1-q.y)*h/2}:null;};
 const center=id=>{const g=modelMap.get(id)?.g;return g?g.localToWorld(visualLocalBoundsV58(g).getCenter(new T.Vector3())):null;};
 const anchor=a=>{const g=modelMap.get(a.part)?.g;return g?g.localToWorld(new T.Vector3(a.x,a.y,a.z)):null;};
 const line=(a,b,cls)=>{if(a&&b)add('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:cls});};
 const ring=(p,label,cls)=>{if(!p)return;add('circle',{cx:p.x,cy:p.y,r:9,class:cls});add('circle',{cx:p.x,cy:p.y,r:3,class:'visual-v58-dot'});if(label)add('text',{x:p.x+12,y:p.y-10,class:'visual-v58-label'},label);};
 const box=(bounds,matrix,cls)=>{const vs=[];for(let n=0;n<8;n++)vs.push(project(new T.Vector3(n&1?bounds.max.x:bounds.min.x,n&2?bounds.max.y:bounds.min.y,n&4?bounds.max.z:bounds.min.z).applyMatrix4(matrix)));for(let n=0;n<8;n++)for(const bit of [1,2,4])if(!(n&bit))line(vs[n],vs[n|bit],cls);};
 const p=visualPlanV58;
 for(const id of p.parts.slice(0,12)){const g=modelMap.get(id)?.g;if(g){g.updateWorldMatrix(true,false);box(visualLocalBoundsV58(g),g.matrixWorld,'visual-v58-outline');}}
 for(const t of p.ghosts.slice(0,6)){const g=modelMap.get(t.part)?.g;if(!g)continue;assembly.updateWorldMatrix(true,false);const q=new T.Quaternion().setFromEuler(new T.Euler(t.rx*Math.PI/180,t.r*Math.PI/180,t.rz*Math.PI/180));const m=new T.Matrix4().compose(new T.Vector3(t.x,t.y,t.z),q,new T.Vector3(1,1,1)).premultiply(assembly.matrixWorld);const b=visualLocalBoundsV58(g);box(b,m,'visual-v58-ghost');const v=project(b.getCenter(new T.Vector3()).applyMatrix4(m));if(v)add('text',{x:v.x,y:v.y-12,class:'visual-v58-label'},'Vị trí mẫu');}
 for(const l of p.links.slice(0,12)){
  const a=project(l.kind==='wire'?pinWorld(l.a):l.kind==='joint'?anchor(l.a):center(l.a)),b=project(l.kind==='wire'?pinWorld(l.b):l.kind==='joint'?anchor(l.b):center(l.b));
  if(!a||!b)continue;if(l.kind==='wire'){add('path',{d:`M ${a.x} ${a.y} Q ${(a.x+b.x)/2} ${Math.min(a.y,b.y)-35} ${b.x} ${b.y}`,class:'visual-v58-wire'});ring(a,l.a.split(':')[1],'visual-v58-ring');ring(b,l.b.split(':')[1],'visual-v58-ring');}else line(a,b,'visual-v58-mech');
 }
 for(const a of p.anchors.slice(0,12))ring(project(anchor(a)),'Anchor','visual-v58-anchor');
 visualSvgV58.replaceChildren(...nodes);
}

function renderGuide(){
 adaptiveGuidedV621(!!state.lesson&&!assemblyActiveV59C());if(assemblyActiveV59C()){assemblyGuideV59C();return;}
 let s=validateLesson(state.lesson);const panel=$('lessonGuide');panel.hidden=!s;
 document.body.classList.toggle('guided-v4-active',!!s);
 if(!s){clearVisualV58();guideKey='';hintShown=false;$('guideCompleteOpenV41').hidden=true;if($('guideCompleteV4').open)$('guideCompleteV4').close();return;}
 // COMPONENT_VALIDATION_V51
 const definition=activeLesson(s),total=definition.steps.length;
 const reconciled=reconcileComponents(definition,s,state.parts);
 if(reconciled!==s){s=reconciled;state.lesson=s;autoSave();$('guideValidationV51').textContent='Tiến độ đã được cập nhật vì thiếu linh kiện bắt buộc.';}
 if(guidedLearning()&&!guideAllowed(s.done,total,s.step)){s={...s,step:guideFrontier(s.done,total)};state.lesson=s;autoSave();}
 const l=activeLesson(s);
 const advanced=autoPreparation(l,s,componentMissing(l,s.step,state.parts),guidedLearning()&&Object.keys(componentRequired(l,s.step)).length>0);
 if(advanced!==s){s=advanced;state.lesson=s;autoSave();notify('Đủ linh kiện! Tự động chuyển sang bước 2.');}
 const wiringResult=lessonWiringResult(l);
 const wiringReconciled=reconcileWiring(l,s,wiringResult);
 if(wiringReconciled!==s){s=wiringReconciled;state.lesson=s;autoSave();notify('Mạch LED không còn đạt yêu cầu.');}
 const wiringAdvanced=advanceWiring(l,s,wiringResult,guidedLearning());
 if(wiringAdvanced!==s){s=wiringAdvanced;state.lesson=s;autoSave();notify('Đấu dây đúng! Tự động chuyển sang bước 3.');}
 const beforeCapture=s;const captured=Array.isArray(l.criteria)&&l.custom;
 const captureNet=captured?circuit(false):null;
 if(captured){s=captureProgress(l,s,state.parts,captureNet.root,guidedLearning(),{joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives(),code:state.code,simulation:simContextV57()});if(s!==beforeCapture){state.lesson=s;autoSave();}}
 const key=s.id+':'+s.step;if(key!==guideKey){guideKey=key;hintShown=false;}
 $('guideTitle').textContent=l.title;
 $('guideCollapse').textContent=s.collapsed?'Mở rộng':'Thu gọn';$('guideCollapse').setAttribute('aria-expanded',String(!s.collapsed));$('guideBody').hidden=s.collapsed;
 $('guideProgress').max=l.steps.length;$('guideProgress').value=s.done.length;
 $('guideCount').textContent=s.done.length+'/'+l.steps.length+(captured?' bước đạt tiêu chí / xác nhận':' bước tự xác nhận');
 $('guidePosition').textContent='Bước '+(s.step+1)+'/'+l.steps.length;
 $('guideInstruction').textContent=l.steps[s.step];
 $('guidePrev').disabled=s.step===0;$('guideNext').disabled=s.step===l.steps.length-1||(guidedLearning()&&!guideAllowed(s.done,l.steps.length,s.step+1));
 $('guideNext').title=$('guideNext').disabled&&s.step<l.steps.length-1?'Xác nhận hoàn thành bước hiện tại trước.':'';
 const hasCriteria=Object.keys(componentRequired(l,s.step)).length>0;
 const missingParts=componentMissing(l,s.step,state.parts);
 const autoWire=guidedLearning()&&wiringRequired(l,s.step);
 const captureRule=captured?l.criteria[s.step]:null;
 const captureAutomatic=captured&&captureRule?.kind!=='manual';
 const automatic=captureAutomatic||autoWire||(guidedLearning()&&!l.custom&&s.step===0&&l.steps.length>1&&hasCriteria);
 $('guideConfirmV4').hidden=automatic;
 panel.classList.toggle('capture-auto-v531',captureAutomatic);
 $('guideNext').hidden=automatic&&!s.done.includes(s.step);
 $('guideConfirmV4').textContent=s.done.includes(s.step)?'Bỏ xác nhận bước này':hasCriteria?'Kiểm tra linh kiện':'Tự xác nhận bước này';
 $('guideValidationV51').dataset.state=hasCriteria?(missingParts.length?'missing':'ready'):'manual';
 $('guideValidationV51').textContent=hasCriteria?(missingParts.length?(automatic?'Tự động chuyển bước khi đủ linh kiện. Còn thiếu: ':'Còn thiếu: ')+missingParts.map(r=>(defs[r.type]?.name||r.type)+' '+r.actual+'/'+r.required).join(' · '):(automatic?'Đã đủ linh kiện bắt buộc.':'Đủ linh kiện bắt buộc. Bấm kiểm tra để xác nhận bước.')):'Bước này chưa có tiêu chí tự động; cần tự xác nhận.';
 if(autoWire){$('guideValidationV51').dataset.state=wiringResult.ok?'ready':'missing';$('guideValidationV51').textContent=wiringResult.message+' Tự động chuyển bước khi đạt.';}
 if(captured){const result=captureResult(l,s.step,state.parts,captureNet.root,{joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives(),code:state.code,simulation:simContextV57()})||{ok:false,message:'Bước quan sát/lý thuyết: tự xác nhận.'};$('guideValidationV51').dataset.state=captureRule?.kind==='manual'?'manual':result.ok?'ready':'missing';$('guideValidationV51').textContent=result.message+(captureAutomatic&&captureRule?' Tự động chuyển bước khi đạt.':'');}
 // ROBOLAB_GUIDE_PROGRESS_V554: compact validation feedback; preserve all grading logic.
 const validationBadge=$('guideValidationV51');
 validationBadge.hidden=false;
 if(automatic&&validationBadge.dataset.state==='ready'){
  validationBadge.textContent='✓ Đã hoàn thành';
 }else if(automatic){
  validationBadge.textContent=validationBadge.textContent.replace(/\s*Tự động chuyển bước khi đạt\.\s*$/u,'').trim();
 }
 $('guideConfirmV4').setAttribute('aria-pressed',String(s.done.includes(s.step)));
 $('guideGoalV4').textContent=l.goal;
 // GUIDED_MODAL_V41
 const complete=s.done.length===l.steps.length;
 $('guideCompleteOpenV41').hidden=s.step!==l.steps.length-1;
 $('guideCompleteOpenV41').textContent='Hoàn thành bài tập';
 if(!complete&&$('guideCompleteV4').open)$('guideCompleteV4').close();
 $('guideCompleteTitleV41').textContent=l.title;
 $('guideCompleteCountV41').textContent=s.done.length+'/'+l.steps.length+' bước';
 
 $('guideOutcomeV4').textContent=l.outcome;
 $('guideDone').checked=s.done.includes(s.step);
 $('guideHint').hidden=!hintShown;$('guideHint').textContent=l.custom?(l.hints[s.step]||'Chưa có gợi ý cho bước này.'):lessonHint(s.id,s.step);$('guideHintToggle').textContent=hintShown?'Ẩn gợi ý':'Xem gợi ý';$('guideHintToggle').setAttribute('aria-expanded',String(hintShown));
 const list=$('guideSteps');list.replaceChildren();for(let i=0;i<l.steps.length;i++){const b=lessonElement('button', (s.done.includes(i)?'✓ ':'')+(i+1));b.type='button';b.title=l.steps[i];b.setAttribute('aria-label','Bước '+(i+1)+(s.done.includes(i)?', đã hoàn thành':''));b.setAttribute('aria-current',i===s.step?'step':'false');b.disabled=guidedLearning()&&!guideAllowed(s.done,l.steps.length,i);if(b.disabled){b.textContent='🔒 '+(i+1);b.title='Hoàn thành các bước trước để mở khóa';b.setAttribute('aria-label','Bước '+(i+1)+', chưa mở khóa');}b.dataset.done=String(s.done.includes(i));b.onclick=()=>changeGuide(i);list.append(b);}
 const inv=$('guideInventory');inv.replaceChildren();let missing=0;for(const r of inventory(l,state.parts)){const row=lessonElement('div');row.append(lessonElement('span',defs[r.type]?.name||r.type),lessonElement('strong',r.actual+'/'+r.required,r.ready?'lesson-ready':'guide-missing'));inv.append(row);missing+=Math.max(0,r.required-r.actual);}
 $('guideMissing').textContent=missing?'Còn thiếu '+missing+' linh kiện':'Đủ số lượng linh kiện yêu cầu';
 $('guideSummary').textContent=captured?'Tiến độ gồm kiểm tra dữ liệu mẫu và xác nhận lý thuyết; chưa kiểm tra hành vi mô phỏng.':s.done.length===l.steps.length?'Đã tự xác nhận tất cả bước. Chưa có kết quả chấm tự động.':'Tiến độ tự xác nhận, chưa phải kết quả chấm bài.';
 updateVisualV58(l,s);
}
function changeGuide(action){
 let current=validateLesson(state.lesson);if(!current)return;
 const lesson=activeLesson(current),checked=reconcileComponents(lesson,current,state.parts);
 if(checked!==current){state.lesson=checked;renderGuide();autoSave();return;}
 if(lesson.custom&&Array.isArray(lesson.criteria)&&action==='toggle'&&lesson.criteria[current.step]?.kind!=='manual'){renderGuide();return;}
 const wiringChecked=reconcileWiring(lesson,current,lessonWiringResult(lesson));
 if(wiringChecked!==current){state.lesson=wiringChecked;renderGuide();autoSave();return;}
 if(action==='toggle'&&wiringRequired(lesson,current.step)&&guidedLearning()){renderGuide();return;}
 if(action==='toggle'&&!current.done.includes(current.step)){
  const missing=componentMissing(lesson,current.step,state.parts);
  if(missing.length){renderGuide();$('guideValidationV51').textContent='Chưa đạt: '+missing.map(r=>(defs[r.type]?.name||r.type)+' '+r.actual+'/'+r.required).join(' · ');notify('Chưa đủ linh kiện bắt buộc.');return;}
 }
 const n=activeLesson(current).steps.length;
 const target=action==='next'?current.step+1:action==='prev'?current.step-1:action;
 if(guidedLearning()&&Number.isInteger(target)&&!guideAllowed(current.done,n,target))return;
 let next=guideChange(current,action);
 if(next&&guidedLearning()&&action==='toggle'&&current.done.includes(current.step))next.done=guideTruncate(current.done,current.step);
 if(!next||JSON.stringify(next)===JSON.stringify(state.lesson))return;
 // Navigation is not a geometry edit; do not interrupt running simulation or push undo entries.
 state.lesson=next;renderGuide();autoSave();
 
}

const LESSON_STORAGE='robolab-lessons-v1';
let authorId=null,authorStarter=null,teacherSolutions={};
let authorSolution=null,authorSolutionDirty=false,authorDraftKey=null,lessonWizard;
const SOLUTION_STORAGE='robolab-lesson-solutions-v1';
function newLessonId(){return 'C-'+newStepId().slice(5);}
function loadAuthorLessons(){try{const raw=JSON.parse(localStorage.getItem(SOLUTION_STORAGE)||'{}');if(raw&&typeof raw==='object'&&!Array.isArray(raw))for(const [id,p] of Object.entries(raw)){try{teacherSolutions[id]=validateLessonProject(p);}catch(e){console.warn(e);}}}catch(e){console.warn(e);}try{const raw=localStorage.getItem(LESSON_STORAGE);if(raw)setCustomLessons(JSON.parse(raw));}catch(e){console.warn(e);notify('Không đọc được thư viện bài giảng tự tạo.');}}
function saveAuthorLessons(next){assertAuthorV61C();
 const old=getCustomLessons();setCustomLessons(next);
 try{localStorage.setItem(LESSON_STORAGE,JSON.stringify(getCustomLessons()));}catch(e){setCustomLessons(old);throw Error('Không lưu được bài giảng. Bộ nhớ trình duyệt có thể đã đầy.');}
}
function authorStep(text='',hint='',criterion=null){
 const row=lessonElement('div',undefined,'author-step'),head=lessonElement('div',undefined,'author-step-head'),label=lessonElement('strong');
 const make=(t,fn)=>{const b=lessonElement('button',t);b.type='button';b.onclick=fn;return b;};
 head.append(label,make('↑',()=>{if(row.previousElementSibling)row.parentNode.insertBefore(row,row.previousElementSibling);numberAuthorSteps();}),make('↓',()=>{if(row.nextElementSibling)row.parentNode.insertBefore(row.nextElementSibling,row);numberAuthorSteps();}),make('Xóa',()=>{if($('authorSteps').children.length>1){row.remove();numberAuthorSteps();}}));
 const input=lessonElement('textarea');input.className='author-instruction';input.placeholder='Yêu cầu thực hành';input.maxLength=2000;input.rows=2;input.value=text;input.required=true;input.setAttribute('aria-label','Nội dung bước');
 const h=lessonElement('textarea');h.className='author-hint';h.placeholder='Gợi ý (không bắt buộc)';h.maxLength=2000;h.rows=2;h.value=hint;h.setAttribute('aria-label','Gợi ý bước');
 row.append(head,input,h);bindCaptureRow(row,criterion);$('authorSteps').append(row);numberAuthorSteps();
}
// CAPTURE_V53
function bindSmartCapture(row,details,set){
 const wrap=lessonElement('details');wrap.className='smart-v55';wrap.append(lessonElement('summary','Chọn tiêu chí từ mô hình hoàn chỉnh'));
 const source=lessonElement('select');source.setAttribute('aria-label','Nguồn dữ liệu mẫu');for(const [v,t] of [['board','Bàn thực hành hiện tại'],['solution','Mô hình lời giải đã lưu']]){const o=lessonElement('option',t);o.value=v;source.append(o);}
 const filter=lessonElement('input');filter.type='search';filter.placeholder='Tìm linh kiện, tiêu chí…';filter.setAttribute('aria-label','Tìm tiêu chí');
 const info=lessonElement('p','1. Chọn nguồn dữ liệu mẫu. 2. Bấm Phân tích mô hình. 3. Tích chọn tiêu chí cần kiểm tra. 4. Bấm Áp dụng tiêu chí đã chọn. Nên dùng cùng mô hình lời giải cho mọi bước. Dây điện, điểm gắn, khớp và truyền động tự bao gồm linh kiện liên quan.');const list=lessonElement('div');list.className='smart-v55-list';const count=lessonElement('p');const actions=lessonElement('div');actions.className='capture-v53-actions';
 const transient=lessonElement('input');transient.type='checkbox';const tl=lessonElement('label');tl.append(transient,document.createTextNode(' Chỉ kiểm tra tại bước này (không bắt buộc giữ nguyên đến cuối bài)'));
 const button=(t,fn)=>{const b=lessonElement('button',t);b.type='button';b.onclick=fn;return b;};
 let model=null,entries=[],picked=new Set();const error=e=>{$('authorError').textContent=e.message;};
 function render(){list.replaceChildren();const q=filter.value.trim().toLowerCase();for(const [kind,title] of Object.entries(smartLabels)){const items=entries.filter(e=>e.item.kind===kind&&(!q||(e.label+' '+title).toLowerCase().includes(q)));if(!items.length)continue;const group=lessonElement('details');group.open=!!q||kind==='parts';const summary=lessonElement('summary',title+' ('+items.length+')');group.append(summary);group.append(button('Chọn nhóm',()=>{items.forEach(e=>picked.add(e.item.key));render();}));group.append(button('Bỏ nhóm',()=>{items.forEach(e=>picked.delete(e.item.key));render();}));for(const e of items){const label=lessonElement('label');const c=lessonElement('input');c.type='checkbox';c.checked=picked.has(e.item.key);c.onchange=()=>{if(c.checked)picked.add(e.item.key);else picked.delete(e.item.key);count.textContent=picked.size+' tiêu chí đã chọn';};label.append(c,document.createTextNode(e.label));group.append(label);}list.append(group);}count.textContent=picked.size+' tiêu chí đã chọn';}
 function load(){if(running)throw Error('Dừng mô phỏng trước khi phân tích.');const raw=source.value==='solution'?authorSolution:JSON.parse(snapshot());if(!raw)throw Error('Chưa lưu mô hình lời giải.');model=JSON.parse(JSON.stringify(raw));entries=inventorySmart(model,CUSTOM_TYPES,defs);if(!entries.length)throw Error('Không có dữ liệu mẫu được hỗ trợ.');const previous=row.captureCriterion;const old=previous?.kind==='smart'?new Map(previous.items.map(i=>[i.key,JSON.stringify(i)])):new Map();picked=new Set(entries.filter(e=>old.get(e.item.key)===JSON.stringify(e.item)).map(e=>e.item.key));transient.checked=previous?.kind==='smart'&&previous.transient;render();$('authorError').textContent='';}
 source.onchange=()=>{model=null;entries=[];picked.clear();render();};filter.oninput=render;
 actions.append(button('Phân tích mô hình',()=>{try{load();}catch(e){error(e);}}),button('Bỏ chọn tất cả',()=>{picked.clear();render();}),button('Áp dụng tiêu chí đã chọn',()=>{try{if(!model)throw Error('Phân tích mô hình trước.');const rule=makeSmart(model,entries.filter(e=>picked.has(e.item.key)).map(e=>e.item),transient.checked,CUSTOM_TYPES);const rows=[...$('authorSteps').children],criteria=rows.map(r=>r===row?rule:r.captureCriterion);const warnings=smartWarnings(criteria);if(warnings.length)throw Error(warnings.join(' · '));set(rule);$('authorError').textContent='';}catch(e){error(e);}}));
 wrap.append(info,lessonElement('p','Nguồn dữ liệu mẫu'),source,filter,actions,count,list,tl);details.append(wrap);
}

function bindCodeCaptureV56(row,details,set){
 const wrap=lessonElement('details');wrap.className='code-v56';wrap.append(lessonElement('summary','Kiểm tra chương trình Arduino'));
 const info=lessonElement('p','Tạo ca kiểm tra độc lập. Mỗi ca chạy lại từ đầu với đầu vào cố định. Thời điểm tính từ setup(); chưa kiểm tra mạch hoặc chuyển động vật lý.');
 const rows=lessonElement('div'),result=lessonElement('p');result.setAttribute('role','status');
 const btn=(t,fn)=>{const b=lessonElement('button',t);b.type='button';b.onclick=fn;return b;};
 const field=(parent,label,input)=>{const l=lessonElement('label',label);l.append(input);parent.append(l);return input;};
 const input=(type,value)=>{const e=lessonElement('input');e.type=type;e.value=value;return e;};
 const select=(options,value)=>{const e=lessonElement('select');for(const [v,t] of options){const o=lessonElement('option',t);o.value=v;e.append(o);}e.value=value;return e;};
 const add=(c={kind:'digital',ms:100,inputs:[],pin:13,expected:1})=>{
  if(rows.children.length>=8){result.textContent='Tối đa 8 ca.';return;}
  const card=lessonElement('div');card.className='code-v56-case';
  const kind=field(card,'Loại kiểm tra',select([['digital','Digital HIGH / LOW'],['pwm','PWM 0–255'],['servo','Góc lệnh Servo'],['serial','Dòng Serial chính xác'],['syntax','Chỉ kiểm tra cú pháp']],c.kind));
  const ms=field(card,'Thời điểm kiểm tra (ms)',input('number',c.ms));ms.min=0;ms.max=3000;ms.step=1;
  const ins=field(card,'Đầu vào giả lập (ví dụ D2=1023, A0=500)',input('text',c.inputs.map(([n,v])=>codePinName(n)+'='+v).join(', ')));ins.maxLength=300;
  const p=field(card,'Chân kiểm tra',select(Array.from({length:20},(_,n)=>[String(n),codePinName(n)]),String(c.pin??13)));
  const want=field(card,'Kết quả mong đợi',input('text',c.expected??1));want.maxLength=200;
  const update=()=>{ms.parentElement.hidden=ins.parentElement.hidden=want.parentElement.hidden=kind.value==='syntax';p.parentElement.hidden=['syntax','serial'].includes(kind.value);};kind.onchange=update;update();
  card.read=()=>{const inputs=ins.value.trim()?ins.value.split(',').map(t=>{const m=/^\s*(D(?:[0-9]|1[0-3])|A[0-5])\s*=\s*(\d+)\s*$/i.exec(t);if(!m)throw Error('Đầu vào cần dạng D2=1023, A0=500.');return [m[1].toUpperCase()[0]==='A'?14+Number(m[1].slice(1)):Number(m[1].slice(1)),Number(m[2])];}):[];if(kind.value==='syntax')return {kind:'syntax',ms:0,inputs:[]};if(!ms.value.trim()||!want.value.trim())throw Error('Nhập thời điểm và kết quả mong đợi.');return {kind:kind.value,ms:Number(ms.value),inputs,pin:Number(p.value),expected:kind.value==='serial'?want.value:Number(want.value)};};
  card.append(btn('Xóa ca',()=>card.remove()));rows.append(card);
 };
 const read=()=>validateCodeRule({kind:'code',cases:[...rows.children].map(n=>n.read())});
 const source=select([['board','Code trên bàn hiện tại'],['solution','Code mô hình lời giải đã lưu']],'board');source.setAttribute('aria-label','Nguồn code mẫu');
 const actions=lessonElement('div',undefined,'capture-v53-actions');actions.append(btn('Thêm ca kiểm tra',()=>add()),btn('Chạy thử code mẫu',()=>{try{const code=source.value==='solution'?authorSolution?.code:state.code;if(typeof code!=='string')throw Error('Chưa lưu mô hình lời giải.');result.textContent=runCodeRule(read(),code).message;}catch(e){result.textContent=e.message;}}),btn('Áp dụng kiểm tra chương trình',()=>{try{const rule=read();if(row.captureCriterion&&row.captureCriterion.kind!=='code'&&!confirm('Thay tiêu chí hiện tại bằng kiểm tra chương trình?'))return;set(rule);result.textContent='Đã áp dụng '+rule.cases.length+' ca kiểm tra.';}catch(e){result.textContent=e.message;}}));
 wrap.append(info,rows,source,actions,result);details.append(wrap);if(row.captureCriterion?.kind==='code'){wrap.open=true;row.captureCriterion.cases.forEach(add);}else add();
}

let simEvidenceV57=null,simRenderAtV57=0;
function simRulesV57(){return (state.lesson?activeLesson(state.lesson):null)?.criteria?.filter(r=>r?.kind==='simulation')||[];}
function simKeyV57(){return JSON.stringify([state.lesson?.id,state.parts,state.wires,state.code,state.joints,state.anchors,state.motionJoints,state.drives,state.robot,state.arena,mode==='test',Array.from(virtualInputs),Array.from(sensorDistances)]);}
function simContextV57(){return {evidence:simEvidenceV57,key:simEvidenceV57?simKeyV57():null};}
function beginSimV57(){const rules=simRulesV57();simEvidenceV57=rules.length?makeEvidence(rules,simKeyV57()):null;simRenderAtV57=0;if(rules.length)renderGuide();}
function clearSimV57(){if(simEvidenceV57){simEvidenceV57=null;scheduleCodeGuideV56();}}
function sampleSimV57(dt){if(!simEvidenceV57||!running||paused||mazeRoute)return;const ev=simEvidenceV57;if([...ev.entries.values()].every(x=>x.checks.every(c=>c.done)))return;if(ev.key!==simKeyV57()){clearSimV57();return;}const c=circuit(),e=electrical(c);if(e.conflicts.size){clearSimV57();return;}
 const of=t=>state.parts.filter(p=>p.type===t),robot=mode==='test'&&!!activeRobot;
 observe(ev,dt*1000,{led:of('led').map(p=>ledDuty(c,e,state.parts,p)*100),motor:of('motor').map(p=>{const v=deviceStates.get(p.id)?.speed;return Number.isFinite(v)?v*100:null;}),servo:of('servo').map(p=>deviceStates.get(p.id)?.angle??null),joints:liveMechanics?.joints||[],robot,distance:robotDistance,x:robotPosition.x,z:robotPosition.z,hit:robot&&robotHit,ir:of('ir').map(p=>robot&&powered(c,e,p)?irValues(p):null)});
 if([...ev.entries.values()].every(x=>x.checks.every(c=>c.done))||performance.now()-simRenderAtV57>200){simRenderAtV57=performance.now();renderGuide();}
}
function bindSimCaptureV57(row,details,set){
 const wrap=lessonElement('details',undefined,'code-v56');wrap.append(lessonElement('summary','Kiểm tra hành vi mô phỏng'));
 const info=lessonElement('p','Mỗi ca đo tại thời gian chạy tích lũy (100–10000 ms). LED/Motor/Servo/IR: thứ tự trong dự án theo loại; khớp: số J. Robot cần chạy trên Sân thử. Dừng rồi chạy lại để kiểm tra lần mới.');const rows=lessonElement('div'),status=lessonElement('p');status.setAttribute('role','status');
 const btn=(t,f)=>{const b=lessonElement('button',t);b.type='button';b.onclick=f;return b;};
 function add(c={kind:'led',ms:1000,index:1,expected:100,tolerance:5}){if(rows.children.length>=8){status.textContent='Tối đa 8 ca.';return;}const card=lessonElement('div',undefined,'code-v56-case');const fields={};function field(k,label,v,options){const l=lessonElement('label',label),n=lessonElement(options?'select':'input');if(options){for(const [a,b] of options){const o=lessonElement('option',b);o.value=a;n.append(o);}}else{n.type='number';n.step='any';}n.value=String(v??0);l.append(n);card.append(l);fields[k]=n;return n;}
 const kind=field('kind','Loại kiểm tra',c.kind,Object.entries(simLabels));field('ms','Thời gian (ms)',c.ms);field('index','Số thứ tự thiết bị / J',c.index??1);field('expected','Kết quả mong đợi',c.expected??0);field('tolerance','Sai số cho phép',c.tolerance??5);field('channel','Kênh IR (1–5)',c.channel??1);field('x','Đích X (cm)',c.x??0);field('z','Đích Z (cm)',c.z??0);field('radius','Bán kính đích (cm)',c.radius??3);
 const update=()=>{const k=kind.value;for(const [name,n] of Object.entries(fields)){n.parentElement.hidden=name==='index'?!['led','blink','motor','servo','revolute','prismatic','ir'].includes(k):name==='expected'?['goal','collision'].includes(k):name==='tolerance'?['goal','collision','blink','distance','ir'].includes(k):name==='channel'?k!=='ir':['x','z','radius'].includes(name)?k!=='goal':false;}};kind.onchange=update;update();card.read=()=>{const o={kind:kind.value};for(const [k,n] of Object.entries(fields))if(k!=='kind'&&!n.parentElement.hidden){if(n.value.trim()==='')throw Error('Nhập đầy đủ thông số.');o[k]=Number(n.value);}return o;};card.append(btn('Xóa ca',()=>card.remove()));rows.append(card);}
 const actions=lessonElement('div',undefined,'capture-v53-actions');actions.append(btn('Thêm ca mô phỏng',()=>add()),btn('Áp dụng kiểm tra mô phỏng',()=>{try{const r=validateSim({kind:'simulation',cases:[...rows.children].map(n=>n.read())});if(row.captureCriterion&&row.captureCriterion.kind!=='simulation'&&!confirm('Thay tiêu chí hiện tại?'))return;set(r);status.textContent='Đã áp dụng '+r.cases.length+' ca.';}catch(e){status.textContent=e.message;}}));wrap.append(info,rows,actions,status);details.append(wrap);if(row.captureCriterion?.kind==='simulation'){wrap.open=true;row.captureCriterion.cases.forEach(add);}else add();
}

function bindCaptureRow(row,criterion){
 row.captureCriterion=validateCapture(criterion,CUSTOM_TYPES);
 const details=lessonElement('details',undefined,'capture-v53-editor');details.open=true;details.append(lessonElement('summary','Tiêu chí kiểm tra tự động'));
 const status=lessonElement('p'),select=lessonElement('select');select.setAttribute('aria-label','Nhóm dữ liệu ghi nhận');for(const [v,t] of [['parts','Số lượng linh kiện'],['nets','Mạng đấu dây'],['assembly','Liên kết cố định'],['geometry','Hình dạng và kích thước'],...Object.entries(mechanicalLabels)]){const o=lessonElement('option',t);o.value=v;select.append(o);}
 const preview=lessonElement('pre');function refresh(){const r=row.captureCriterion;status.textContent=!r?'Chưa cấu hình — không tự mở khóa.':r.kind==='manual'?'Tự xác nhận (lý thuyết/quan sát).':r.kind==='simulation'?'Đã thiết lập '+r.cases.length+' ca mô phỏng.':r.kind==='code'?'Đã thiết lập '+r.cases.length+' ca kiểm tra.':r.kind==='smart'?'Đã chọn '+r.items.length+' tiêu chí.':'Đã ghi nhận '+(r.kind==='parts'?'linh kiện.':r.kind==='assembly'?'liên kết cố định.':r.kind==='geometry'?'kích thước.':mechanicalLabels[r.kind]||'mạng đấu dây.');preview.textContent=!r||r.kind==='manual'?'':r.kind==='parts'?Object.entries(r.parts).map(([t,n])=>(defs[t]?.name||t)+' × '+n).join('\n'):r.kind==='simulation'?describeSim(r):r.kind==='code'?describeCode(r):r.kind==='smart'?describeSmart(r,defs):mechanicalKinds.includes(r.kind)?describeMechanical(r,defs):['assembly','geometry'].includes(r.kind)?describeAdvanced(r,defs):r.nets.map(g=>g.map(([i,p])=>(defs[r.roles[i]]?.name||r.roles[i])+' #'+(i+1)+':'+p).join(' ↔ ')).join('\n');}
 function set(r){row.captureCriterion=r;refresh();row.dispatchEvent(new Event('input',{bubbles:true}));}
 const button=(label,fn)=>{const b=lessonElement('button',label);b.type='button';b.onclick=fn;return b;};
 const actions=lessonElement('div',undefined,'capture-v53-actions');actions.append(button('Ghi nhận cả nhóm trên bàn',()=>{try{if(running)throw Error('Dừng mô phỏng trước khi Capture.');if(row.captureCriterion&&!confirm('Thay tiêu chí bước này?'))return;const net=circuit(false);set(captureFrom(select.value,state.parts,net.root,pinMap.keys(),CUSTOM_TYPES,{joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives()}));$('authorError').textContent='';}catch(e){$('authorError').textContent=e.message;}}),button('Bước lý thuyết / quan sát',()=>set({kind:'manual'})),button('Bỏ tiêu chí',()=>set(null)));
 details.append(lessonElement('p','Có hai cách: ghi nhận cả nhóm dữ liệu trên bàn hiện tại, hoặc chọn từng tiêu chí từ mô hình hoàn chỉnh ở bên dưới.'),select,actions,status,preview);bindSmartCapture(row,details,set);bindCodeCaptureV56(row,details,set);bindSimCaptureV57(row,details,set);row.append(details);if(['parts','nets','assembly','geometry',...mechanicalKinds].includes(row.captureCriterion?.kind))select.value=row.captureCriterion.kind;refresh();
}
function numberAuthorSteps(){[...$('authorSteps').children].forEach((r,i)=>r.querySelector('strong').textContent='Bước '+(i+1));}
function openAuthor(source=null,duplicate=false,draft=null){if(!canAuthorV61C)return;
 authorId=source?.custom&&!duplicate?source.id:null;authorStarter=source?.starter||null;
 authorSolution=authorId?teacherSolutions[authorId]||null:null;authorSolutionDirty=false;authorDraftKey=newLessonId();
 if(draft){authorDraftKey=draft.draftKey;authorSolution=draft.solution;authorSolutionDirty=draft.solutionDirty===true;}
 $('authorHeading').textContent=authorId?'Chỉnh sửa bài giảng':duplicate?'Nhân bản bài giảng':'Tạo bài giảng';
 $('authorTitle').value=source?(source.title+(duplicate?' - bản sao':'' )).slice(0,120):'';
 $('authorGoal').value=source?.goal||'';$('authorLevel').value=source?.level||'basic';$('authorMinutes').value=source?.minutes||30;$('authorConcepts').value=source?.concepts.join('\n')||'';$('authorOutcome').value=source?.outcome||'';$('authorArena').value=source?.arena||'empty';
 const list=$('authorParts');list.replaceChildren();for(const type of CUSTOM_TYPES.filter(t=>Object.hasOwn(defs,t))){const label=lessonElement('label'),input=lessonElement('input');input.type='number';input.min=0;input.max=100;input.step=1;input.required=true;input.value=source?.parts[type]||0;input.dataset.type=type;label.append(lessonElement('span',defs[type].name),input);list.append(label);}
 $('authorSteps').replaceChildren();(source?.steps||['']).forEach((t,i)=>authorStep(t,source?.hints?.[i]|| (source&&!source.custom?lessonHint(source.id,i):''),source?.criteria?.[i]??null));
 $('authorError').textContent='';lessonWizard.open(draft?.page||0);$('lessonAuthor').showModal();
}
function commitAuthor(){if(!canAuthorV61C)return;
 try{const parts={};for(const input of $('authorParts').querySelectorAll('input')){const n=Number(input.value);if(!Number.isInteger(n)||n<0||n>100)throw Error('Số lượng linh kiện từ 0 đến 100.');if(n)parts[input.dataset.type]=n;}
 const rows=[...$('authorSteps').children];const l=validateCustom({id:authorId||newLessonId(),title:$('authorTitle').value,goal:$('authorGoal').value,level:$('authorLevel').value,minutes:Number($('authorMinutes').value),parts,concepts:$('authorConcepts').value.split('\n').map(t=>t.trim()).filter(Boolean),steps:rows.map(r=>r.querySelector('.author-instruction').value),hints:rows.map(r=>r.querySelector('.author-hint').value),criteria:rows.map(r=>r.captureCriterion??null),outcome:$('authorOutcome').value,arena:$('authorArena').value,starter:authorStarter});
 const oldLessons=getCustomLessons();saveAuthorLessons([...oldLessons.filter(x=>x.id!==l.id),l]);
 if(authorSolutionDirty){try{const next={...teacherSolutions};if(authorSolution)next[l.id]=cleanLessonModel(authorSolution);else delete next[l.id];saveSolutions(next);}catch(e){try{saveAuthorLessons(oldLessons);}catch(rollback){throw Error('Lỗi lưu lời giải và khôi phục bài giảng. Kiểm tra thư viện trước khi thử lại.');}throw e;}}
 lessonWizard.saved();selectedLessonId=l.id;$('lessonSource').value='custom';$('lessonSearch').value='';$('lessonLevel').value='all';$('lessonAuthor').close();renderLessonList();notify('Đã lưu bài giảng.');
 }catch(e){$('authorError').textContent=e.message;}
}
function shareLesson(){if(!canAuthorV61C)return;const l=getLesson(selectedLessonId);if(!l)return;const copy=l.custom?l:validateCustom({...l,id:newLessonId(),arena:l.arena||'empty',hints:l.steps.map((_,i)=>lessonHint(l.id,i))});downloadBlob(new Blob([JSON.stringify(studentLessonPack(copy),null,2)],{type:'application/json'}),projectFilename(l.title));}
async function importAuthor(file){if(!canAuthorV61C)return;try{if(file.size>4*1024*1024)throw Error('File bài giảng vượt 4 MB.');const raw=JSON.parse(await file.text()),teacher=raw?.format==='robolab-lessons-teacher-v1';const source=parseLessonPack(teacher?{...raw,format:'robolab-lessons-v1'}:raw);const items=source.map(l=>({...l,id:newLessonId()}));const nextSolutions={...teacherSolutions};for(let i=0;i<items.length;i++){if(items[i].starter)items[i].starter=cleanLessonModel(items[i].starter);if(teacher&&raw.solutions&&Object.hasOwn(raw.solutions,source[i].id))nextSolutions[items[i].id]=cleanLessonModel(raw.solutions[source[i].id]);}const old=getCustomLessons();saveAuthorLessons([...old,...items]);try{if(teacher)saveSolutions(nextSolutions);}catch(e){saveAuthorLessons(old);throw e;}selectedLessonId=items[0].id;$('lessonSource').value='custom';$('lessonLevel').value='all';$('lessonSearch').value='';renderLessonList();notify('Đã nhập '+items.length+' bài giảng.');}catch(e){notify(e.message);}finally{$('lessonImportFile').value='';}}

function lessonPinValid(type,pin){
 if(type==='uno')return /^(D(?:[0-9]|1[0-3])|A[0-5]|VIN|GND|GND2|5V|3V3|RESET)$/.test(pin);
 if(type==='bread')return /^(?:[a-j]|[PN][+-])(?:[1-9]|1[0-4])$/.test(pin);
 return defs[type].pins.includes(pin);
}
function cleanLessonModel(raw){
 const p=validateLessonProject(raw),ids=new Set(p.parts.map(x=>x.id));
 for(const part of p.parts){if(!Object.hasOwn(defs,part.type))throw Error('Linh kiện không tồn tại.');if(isGeometry(part.type)){part.geometry=geometryParams(part.type,part.geometry);if(part.booleanMesh!==undefined)part.booleanMesh=validateMesh(part.booleanMesh);if(part.customName!==undefined&&(typeof part.customName!=='string'||part.customName.length>80))throw Error('Tên khối không hợp lệ.');if(part.customDescription!==undefined&&(typeof part.customDescription!=='string'||part.customDescription.length>300))throw Error('Mô tả khối không hợp lệ.');}else if(part.booleanMesh!==undefined)throw Error('Mesh sai loại.');}
 const byId=new Map(p.parts.map(x=>[x.id,x]));for(const w of p.wires)for(const endpoint of [w.a,w.b]){const [id,pin]=endpoint.split(':');if(!lessonPinValid(byId.get(id).type,pin))throw Error('Chân dây nối không tồn tại: '+endpoint);}
 p.joints=validateJoints(p.joints,ids);p.anchors=validateAnchors(p.anchors,ids);p.motionJoints=validateMotion(p.motionJoints,p.parts,p.anchors,p.joints);p.drives=validateDrives(p.drives,p.parts,p.motionJoints);p.robot=validateRobot(p.robot,p.parts,p.joints,p.motionJoints,p.drives);p.arena=validateArena(p.arena);return p;
}
function saveSolutions(next){assertAuthorV61C();localStorage.setItem(SOLUTION_STORAGE,JSON.stringify(next));teacherSolutions=next;}
function openLessonModel(p){if(mode!=='build')setMode('build');history=[];future=[];selected=null;restore(JSON.stringify(p));resetCam('iso');}
function refreshLessonModels(l){if(!canAuthorV61C){$('lessonModels').hidden=true;return;}
 const custom=!!l?.custom&&!!getLesson(l.id);$('lessonModels').hidden=!custom;if(!custom)return;
 const sol=teacherSolutions[l.id];$('starterStatus').textContent=l.starter?l.starter.parts.length+' linh kiện · '+l.starter.wires.length+' dây':'Chưa có mô hình khởi đầu';$('solutionStatus').textContent=sol?sol.parts.length+' linh kiện · '+sol.wires.length+' dây':'Chưa có lời giải';
 for(const [id,enabled] of [['starterPreview',l.starter],['starterRemove',l.starter],['solutionPreview',sol],['solutionRemove',sol]])$(id).disabled=!enabled;
}
function captureLessonModel(kind){if(!canAuthorV61C)return;
 const l=getLesson(selectedLessonId);if(!l?.custom)return;
 if(running)return notify('Dừng mô phỏng trước khi lưu mô hình.');
 if(!confirm('Lưu bàn thực hành hiện tại làm '+(kind==='starter'?'mô hình khởi đầu':'lời giải')+'? Bản cũ (nếu có) sẽ được thay thế.'))return;
 try{const p=cleanLessonModel(JSON.parse(snapshot()));if(kind==='starter')saveAuthorLessons(getCustomLessons().map(x=>x.id===l.id?{...x,starter:p}:x));else saveSolutions({...teacherSolutions,[l.id]:p});renderLessonList();notify('Đã lưu mô hình bài giảng.');}catch(e){notify(e.message);}
}
function previewLessonModel(kind){if(!canAuthorV61C)return;
 const l=getLesson(selectedLessonId);if(!l?.custom)return;const source=kind==='starter'?l.starter:teacherSolutions[l.id];if(!source)return;
 if(!confirm('Mở bản sao mô hình sẽ thay thế bàn hiện tại. Xuất dự án trước nếu cần giữ lại. Tiếp tục?'))return;
 try{const p=cleanLessonModel(source);p.title=l.title+(kind==='starter'?' · Khởi đầu':' · Lời giải');$('lessonDialog').close();openLessonModel(p);notify('Đã mở bản sao. Bản mẫu không thay đổi.');}catch(e){notify(e.message);}
}
function removeLessonModel(kind){if(!canAuthorV61C)return;
 const l=getLesson(selectedLessonId);if(!l?.custom||!confirm('Xóa mô hình đã lưu?'))return;
 try{if(kind==='starter')saveAuthorLessons(getCustomLessons().map(x=>x.id===l.id?{...x,starter:undefined}:x));else{const next={...teacherSolutions};delete next[l.id];saveSolutions(next);}renderLessonList();}catch(e){notify(e.message);}
}
function bindLessonModels(){
 for(const kind of ['starter','solution']){ $(kind+'Capture').onclick=()=>captureLessonModel(kind);$(kind+'Preview').onclick=()=>previewLessonModel(kind);$(kind+'Remove').onclick=()=>removeLessonModel(kind);}
 $('lessonTeacherShare').onclick=()=>{const l=getLesson(selectedLessonId);if(!l?.custom)return;if(!confirm('Gói giáo viên có thể chứa lời giải. Không gửi gói này cho học sinh. Tiếp tục?'))return;try{downloadBlob(new Blob([JSON.stringify(teacherLessonPack(l,teacherSolutions[l.id]),null,2)],{type:'application/json'}),projectFilename(l.title+' - giao vien'));}catch(e){notify(e.message);}};
}

function readWizardDraft(){
 const parts={};for(const n of $('authorParts').querySelectorAll('input'))parts[n.dataset.type]=n.value;
 const rows=[...$('authorSteps').children];
 return {draftKey:authorDraftKey,source:{id:authorId,custom:!!authorId,title:$('authorTitle').value,goal:$('authorGoal').value,level:$('authorLevel').value,minutes:$('authorMinutes').value,parts,concepts:$('authorConcepts').value.split('\n'),steps:rows.map(r=>r.querySelector('.author-instruction').value),hints:rows.map(r=>r.querySelector('.author-hint').value),criteria:rows.map(r=>r.captureCriterion??null),outcome:$('authorOutcome').value,arena:$('authorArena').value,starter:authorStarter},solution:authorSolution,solutionDirty:authorSolutionDirty};
}
function resumeWizardDraft(d){if(!canAuthorV61C)return;
 const s=d.source;const text=(v,n)=>typeof v==='string'&&v.length<=n;
 if(!s||!/^C-[a-f0-9]{16,32}$/.test(d.draftKey)||!Number.isInteger(d.page)||d.page<0||d.page>7||!text(s.title,120)||!text(s.goal,3000)||!text(s.outcome,3000)||!['basic','intermediate','advanced'].includes(s.level)||!['empty','obstacle','line'].includes(s.arena)||!text(s.minutes,32)||!s.parts||typeof s.parts!=='object'||!Object.entries(s.parts).every(([k,v])=>CUSTOM_TYPES.includes(k)&&text(v,32))||!Array.isArray(s.concepts)||!s.concepts.every(v=>text(v,4200))||s.concepts.join('\n').length>4200||!Array.isArray(s.steps)||s.steps.length<1||s.steps.length>30||!s.steps.every(v=>text(v,2000))||!Array.isArray(s.hints)||s.hints.length!==s.steps.length||!s.hints.every(v=>text(v,2000)))throw Error('Bản nháp không hợp lệ.');
 if(s.id&&!getLesson(s.id)?.custom)throw Error('Bài giảng gốc không còn tồn tại.');
 validateCaptureSteps(s.criteria,s.steps.length,CUSTOM_TYPES);
 const source={...s,custom:!!s.id,starter:s.starter?cleanLessonModel(s.starter):null};
 openAuthor(source,false,{...d,solution:d.solution?cleanLessonModel(d.solution):null});
}
function bindWizard(){lessonWizard=createLessonWizard({
 models:()=>({starter:authorStarter,solution:authorSolution}),
 capture:kind=>{if(running)throw Error('Dừng mô phỏng trước khi chụp mô hình.');const p=cleanLessonModel(JSON.parse(snapshot()));if(kind==='starter')authorStarter=p;else{authorSolution=p;authorSolutionDirty=true;}},
 remove:kind=>{if(kind==='starter')authorStarter=null;else{authorSolution=null;authorSolutionDirty=true;}},
 readDraft:readWizardDraft,resume:resumeWizardDraft
 });}

function bindAuthor(){if(!canAuthorV61C)return;bindLessonModels();bindWizard();
 $('lessonCreate').onclick=()=>openAuthor();$('lessonEdit').onclick=()=>{const l=getLesson(selectedLessonId);if(l?.custom)openAuthor(l);};$('lessonDuplicate').onclick=()=>{const l=getLesson(selectedLessonId);if(l)openAuthor(l,true);};
 $('lessonDelete').onclick=()=>{const l=getLesson(selectedLessonId);if(!l?.custom)return;if(!confirm('Xóa bài giảng khỏi thư viện? Dự án đã bắt đầu vẫn giữ bản nội dung riêng.'))return;try{saveAuthorLessons(getCustomLessons().filter(x=>x.id!==l.id));const next={...teacherSolutions};delete next[l.id];try{saveSolutions(next);}catch(e){console.warn(e);}renderLessonList();notify('Đã xóa bài giảng.');}catch(e){notify(e.message);}};
 $('lessonShare').onclick=shareLesson;$('lessonImport').onclick=()=>$('lessonImportFile').click();$('lessonImportFile').onchange=e=>{if(e.target.files[0])importAuthor(e.target.files[0]);};
 $('authorAddStep').onclick=()=>{if($('authorSteps').children.length<30)authorStep();else $('authorError').textContent='Tối đa 30 bước.';};$('authorForm').onsubmit=e=>{e.preventDefault();commitAuthor();};
}

// FINAL_ASSESSMENT_V531
function finalAssessment(lesson,progress,parts,checkStep){
 const failures=[],manual=[];
 for(let i=0;i<lesson.steps.length;i++){
  const r=checkStep(i);
  if(r===null){manual.push(i);if(!progress.done.includes(i))failures.push(`Bước ${i+1}: chưa xác nhận nội dung thủ công.`);}
  else if(!r?.ok)failures.push(`Bước ${i+1}: ${r?.message||'Chưa có tiêu chí kiểm tra.'}`);
 }
 for(const [type,n] of Object.entries(lesson.parts||{})){const count=parts.filter(p=>p.type===type).length;if(count<n)failures.push(`Thiếu linh kiện ${type}: ${count}/${n}.`);}
 return {ok:failures.length===0,failures,manual};
}
function finishLessonV531(){
 const s=validateLesson(state.lesson),l=activeLesson(s);if(!s||!l||s.step!==l.steps.length-1)return;
 const captured=l.custom&&Array.isArray(l.criteria),net=captured?circuit(false):null;
 const result=finalAssessment(l,s,state.parts,i=>{
  if(captured){const rule=l.criteria[i];if(rule?.kind==='manual')return null;if(rule?.kind==='smart')return checkSmartStep(l,i,state.parts,net.root,{joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives(),code:state.code,simulation:simContextV57()},true,s.done);return captureResult(l,i,state.parts,net.root,{joints:joints(),anchors:anchors(),motionJoints:motionJoints(),drives:drives(),code:state.code,simulation:simContextV57()});}
  const missing=componentMissing(l,i,state.parts);if(missing.length)return {ok:false,message:'Còn thiếu linh kiện bắt buộc.'};
  if(wiringRequired(l,i))return lessonWiringResult(l);
  if(!l.custom&&i===0&&Object.keys(componentRequired(l,i)).length)return {ok:true};
  return null;
 });
 if(result.ok){state.lesson={...s,done:l.steps.map((_,i)=>i)};renderGuide();autoSave();}
 const d=$('guideCompleteV4');d.dataset.result=result.ok?'pass':'fail';$('guideCompleteHeadingV41').textContent=result.ok?'Hoàn thành bài tập!':'Chưa đủ điều kiện hoàn thành bài tập';
 d.querySelector('.guided-modal-icon').textContent=result.ok?'✓':'!';$('guideCompleteTitleV41').textContent=l.title;
 $('guideCompleteCountV41').textContent=result.ok?l.steps.length+'/'+l.steps.length+' bước':'Cần bổ sung / sửa lại';
 $('guideFinalMessageV531').textContent=result.ok?(result.manual.length?'Đạt các tiêu chí đã cấu hình; '+result.manual.length+' bước xác nhận thủ công.':'Đạt tất cả tiêu chí đã cấu hình. Chưa phải điểm thi chính thức.') : result.failures.join('\n');
 $('guideReviewV4').hidden=!result.ok;d.querySelector('.guided-modal-outcome').hidden=!result.ok;
 if(!d.open)d.showModal();
}
function bindLessons(){
 $('guideConfirmV4').onclick=()=>changeGuide('toggle');
 $('guideReviewV4').onclick=()=>{$('guideCompleteV4').close();changeGuide(0);};
 $('guideCompleteOpenV41').onclick=finishLessonV531;
 $('guideCloseV41').onclick=()=>$('guideCompleteV4').close();
 new MutationObserver(()=>renderGuide()).observe(document.body,{attributes:true,attributeFilter:['data-ui-mode']});
 $('guideCollapse').onclick=()=>changeGuide('collapse');$('guidePrev').onclick=()=>changeGuide('prev');$('guideNext').onclick=()=>changeGuide('next');$('guideDone').onchange=()=>changeGuide('toggle');$('guideHintToggle').onclick=()=>{hintShown=!hintShown;renderGuide();};
 $('guideReset').onclick=()=>{if(confirm('Đặt lại tiến độ hướng dẫn? Mô hình và code được giữ nguyên.'))changeGuide('reset');};

 $('lessonOpen').onclick=openLessons;$('lessonActive').onclick=()=>{if(!$('lessonGuide').getClientRects().length){openLessons();return;}if(state.lesson?.collapsed)changeGuide('collapse');$('lessonGuide').scrollIntoView({block:'nearest'});};$('lessonSearch').oninput=renderLessonList;$('lessonLevel').onchange=renderLessonList;$('lessonSource').onchange=renderLessonList;bindAuthor();
 $('lessonBegin').onclick=()=>{if(assemblySelectionV59C){assemblyBeginV59C().catch(e=>notify(e.message));return;}if(assemblyActiveV59C())return notify('Thoát bài lắp ráp trước khi mở bài khác.');const l=getLesson(selectedLessonId);if(!l)return;if(state.lesson?.id===l.id){$('lessonDialog').close();return;}
 if((state.parts.length||state.lesson||state.code!==DEFAULT_CODE)&&!confirm('Bắt đầu bài học sẽ thay thế dự án đang mở. Hãy xuất JSON trước nếu cần giữ lại. Tiếp tục?'))return;
 try{if(l.starter){const p=cleanLessonModel(l.starter);p.title=l.title;p.lesson=validateLesson({id:l.id,definition:l});openLessonModel(p);}else{template('blank',l);} $('lessonDialog').close();notify('Đã bắt đầu '+l.title);}catch(e){notify(e.message);}};
 $('lessonLeave').onclick=()=>{if(assemblyActiveV59C()){assemblyExitV59C().catch(e=>notify(e.message));return;}if(!state.lesson)return notify('Chưa có bài học đang thực hành.');if(!confirm('Thoát chế độ bài học, giữ nguyên mô hình và code?'))return;stop(false);checkpoint();state.lesson=null;updateUI();autoSave();renderLessonList();};
}

function bind(){document.addEventListener('robolab-level-change-v621',()=>{if(!assemblyActiveV59C())setInspectorTab(adaptiveTabV621(inspectorTab,!!state.lesson));});bindLessons();bindAssemblyStudentV59C();bindArenaEditor();$('mazeStart').onclick=startMaze;$('arenaOpen').onclick=openArenaEditor;$('dismissTestPrompt').onclick=()=>{$('testPrompt').hidden=true;};$('robotConfigure').onclick=configureRobot;$('robotReset').onclick=()=>{if(running)stop(false);resetRobotPose();refreshRobotMonitor();};$('expandConsole').onclick=()=>{const b=$('expandConsole'),panel=b.closest('.console'),expanded=panel.classList.toggle('console-expanded');b.setAttribute('aria-expanded',String(expanded));b.textContent=expanded?'↙ Thu nhỏ':'⤢ Mở rộng';b.title=expanded?'Thu nhỏ nhật ký':'Mở rộng nhật ký';};buildSimulationPanel();$('openModelExport').onclick=()=>openModelExport();$('modelExportScope').onchange=()=>{const scope=$('modelExportScope').value;if(scope==='all')$('modelExportName').value=state.title;else if(selected){const p=state.parts.find(p=>p.id===selected);if(p)$('modelExportName').value=customName(p)+(scope==='assembly'?' - cum':'');}rebuildExportData()};$('modelExportFormat').onchange=()=>{$('modelExportUnit').value=$('modelExportFormat').value==='stl'?'mm':$('modelExportFormat').value==='obj'?'cm':'m';refreshExportStats()};$('modelExportUnit').onchange=refreshExportStats;$('modelExportDownload').onclick=downloadModelExport;$('modelExportDialog').addEventListener('close',()=>{exportData=null;exportSample=null});$('customModelExport').onclick=()=>{const a=libraryDraft&&customLibrary.get(libraryDraft.id);if(a){$('customDialog').close();openModelExport(a)}};$('customSave').onclick=()=>libraryAction('save');$('customDuplicate').onclick=()=>libraryAction('duplicate');$('customDelete').onclick=()=>libraryAction('delete');$('customExport').onclick=exportCustomLibrary;$('customImport').onclick=()=>{if(libraryReady&&!libraryBusy)$('customImportFile').click()};$('customImportFile').onchange=e=>{if(e.target.files[0])importCustomLibrary(e.target.files[0])};const nav=$('inspectorTabs');nav.addEventListener('click',e=>{const b=e.target.closest('[data-inspector-tab]');if(b)setInspectorTab(b.dataset.inspectorTab)});nav.addEventListener('keydown',e=>{const buttons=[...nav.querySelectorAll('[data-inspector-tab]')].filter(b=>b.getClientRects().length),i=buttons.indexOf(document.activeElement);if(i<0)return;let j;if(e.key==='ArrowRight')j=(i+1)%buttons.length;else if(e.key==='ArrowLeft')j=(i+buttons.length-1)%buttons.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=buttons.length-1;else return;e.preventDefault();setInspectorTab(buttons[j].dataset.inspectorTab);buttons[j].focus()});$('collisionToggle').onchange=e=>{collisionEnabled=e.target.checked;refreshCollisions()};$('gridStep').onchange=e=>{gridStep=Number(e.target.value)||0};$('assetRename').onclick=()=>manageAsset('rename');$('assetDelete').onclick=()=>manageAsset('delete');$('assetDownload').onclick=()=>manageAsset('download');$('openProject').onclick=()=>{if(!stepBusy)$('projectFile').click()};$('projectFile').onchange=e=>{if(e.target.files[0])importProject(e.target.files[0])};$('stepFile').onchange=e=>{if(e.target.files[0])handleStep(e.target.files[0])};$('stepFile').oncancel=()=>{$('stepStatus').textContent='Chưa chọn file. Hỗ trợ STEP/STP · tối đa 20 MB';};document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{if(mode==='test')setMode('build');if(b.dataset.tool==='wire')setMode('wire');else setTool(b.dataset.tool)});document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>resetCam(b.dataset.view));$('resetCamera').onclick=()=>resetCam('iso');$('search').oninput=renderCatalog;$('templates').onclick=()=>$('templateDialog').showModal();document.querySelectorAll('[data-template]').forEach(b=>b.onclick=()=>{if((state.parts.length||state.lesson)&&!confirm('Mở dự án mẫu sẽ thay thế dự án đang mở. Bạn có thể xuất JSON trước. Tiếp tục?'))return;$('templateDialog').close();template(b.dataset.template)});$('help').onclick=()=>$('helpDialog').showModal();$('save').onclick=()=>{autoSave();notify('Đã lưu dự án trên trình duyệt.')};$('renameProject').onclick=()=>openProjectName();$('projectNameInput').oninput=refreshProjectFilename;$('projectNameForm').onsubmit=e=>{e.preventDefault();commitProjectName();};$('export').onclick=()=>openProjectName('export');$('run').onclick=start;$('undo').onclick=undo;$('redo').onclick=redo;$('deletePart').onclick=removeSelected;$('collapseInspector').onclick=()=>selectPart(null);$('validate').onclick=()=>{const list=validateCircuit();showChecks(list);notify(list.some(x=>x.warn)?'Có vấn đề cần xem lại.':'Kiểm tra kết nối cơ bản hoàn tất.');log('Đã kiểm tra kết nối.',list.some(x=>x.warn)?'err':'ok')};$('tabSerial').onclick=()=>showTab('serial');$('tabCode').onclick=()=>showTab('code');$('tabNet').onclick=()=>showTab('net');$('clearConsole').onclick=()=>$('consoleBody').replaceChildren();$('code').oninput=e=>{clearSimV57();state.code=e.target.value;autoSave();scheduleCodeGuideV56()};$('resetCode').onclick=()=>{clearSimV57();checkpoint();$('code').value=state.code=state.lesson?EMPTY_SKETCH:DEFAULT_CODE;autoSave();scheduleCodeGuideV56();notify('Đã đặt lại sketch.')};window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;const k=e.key.toLowerCase();if(mode==='test'&&['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();pressed.add(k)}if(k==='escape'){pendingPin=null;highlightSelection();updateWirePrompt()}if(k==='delete')removeSelected();if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();e.shiftKey?redo():undo()}});window.addEventListener('keyup',e=>pressed.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>pressed.clear())}
try{init3D();loadAuthorLessons();bind();try{for(const asset of await loadStepAssets()){registerStep(asset);refreshStepThumbnail(asset)}}catch(e){console.error('STEP storage:',e);$('stepStatus').textContent='Không đọc được bộ nhớ mô hình STEP.'}try{for(const a of await loadLibrary())registerCustom(a);libraryReady=true;libraryStatus(customLibrary.size+' mẫu đã lưu');}catch(e){console.error('Custom library:',e);libraryStatus('Không đọc được thư viện.');}renderCategories();renderCatalog();let stored=null;try{stored=JSON.parse(localStorage.getItem(scopedKeyV61C('robolab-project-v1')))}catch{}if(stored?.parts&&stored?.wires&&typeof stored.code==='string'&&stored.parts.every(p=>{if(!Object.hasOwn(defs,p.type))return false;try{if(isGeometry(p.type)){geometryParams(p.type,p.geometry);if(p.booleanMesh!==undefined)validateMesh(p.booleanMesh);}return true}catch{return false}})){state=stored;state.lesson=validateLesson(state.lesson);try{state.arena=validateArena(state.arena)}catch(e){console.warn(e);state.arena=defaultArena()}try{state.joints=validateJoints(state.joints,new Set(state.parts.map(p=>p.id)))}catch(e){console.warn(e);state.joints=[]}try{state.anchors=validateAnchors(state.anchors,new Set(state.parts.map(p=>p.id)))}catch(e){console.warn(e);state.anchors=[]}try{state.motionJoints=validateMotion(state.motionJoints,state.parts,state.anchors,state.joints)}catch(e){console.warn(e);state.motionJoints=[]}try{state.drives=validateDrives(state.drives,state.parts,state.motionJoints)}catch(e){console.warn(e);state.drives=[]}try{state.robot=validateRobot(state.robot,state.parts,state.joints,state.motionJoints,state.drives)}catch(e){console.warn(e);state.robot=null}nextId=Math.max(0,...state.parts.map(p=>Number(p.id.replace('p',''))||0))+1;selected=state.parts[0]?.id||null;$('code').value=state.code;rebuild();updateUI();resetCam('iso');log('Đã khôi phục dự án cục bộ.','ok')}else{template('blink')}await assemblyResumeV59C();log('Sẵn sàng. Chọn Chạy mô phỏng để xem LED nhấp nháy.','ok')}catch(e){console.error(e);$('canvasHost').innerHTML='<div style="padding:80px 25px;color:#fff">Không thể khởi tạo mô hình 3D. Vui lòng sử dụng trình duyệt hỗ trợ WebGL và tải lại.</div>';log('Lỗi khởi tạo WebGL: '+e.message,'err')}

// ROBOLAB_PROJECT_DISPLAY_TITLE_V1
function robolabDisplayTitle(title){return String(title??'').replace(/^C-[a-f0-9]{16,32}\s*[·–—:-]\s*/i,'');}

// LESSON_CLOUD_V62B
async function cloudStudentListV62B(){return (await cloudV62B.list()).map(cloudV62B.rowFor);}
async function cloudReadV62B(id){return {id,plan:await cloudV62B.get(id.slice(6))};}
function cloudLinkV62B(id){try{return JSON.parse(localStorage.getItem('robolab-cloud-link-v62b:'+id)||'null');}catch{return null;}}
function cloudRememberV62B(id,row){if(!/^[a-f0-9]{24}$/i.test(row?.id)||!Number.isSafeInteger(row?.revision))throw Error('Server trả thông tin bài giảng không hợp lệ.');localStorage.setItem('robolab-cloud-link-v62b:'+id,JSON.stringify({id:row.id,revision:row.revision}));}
async function cloudSaveV62B(id){assertAuthorV61C();const record=await assemblyReadV59B2(id);if(!record)throw Error('Không tìm thấy bài cục bộ.');const plan=validateAssemblyV59B(record.plan,assemblyValidateV59B,{complete:true});const link=cloudLinkV62B(id);const row=link?await cloudV62B.update(link.id,plan,link.revision):await cloudV62B.create(plan);cloudRememberV62B(id,row);return row;}
function cloudPanelV62B(host,status){if(!canAuthorV61C)return;const section=lessonElement('section',undefined,'assembly-part');section.append(lessonElement('h3','Bài giảng trên server'));host.append(section);const refresh=async()=>{section.replaceChildren(lessonElement('h3','Bài giảng trên server'));const rows=await cloudV62B.list();if(!section.isConnected)return;if(!rows.length)section.append(lessonElement('p','Chưa có bài trên server.'));for(const row of rows){const item=lessonElement('div',undefined,'assembly-library-row');item.append(lessonElement('strong',row.title),lessonElement('p',`Phiên bản ${row.version} · ${row.status==='published'?'Đã xuất bản':'Bản nháp'}${row.publishedVersion?' · Đang phát hành V'+row.publishedVersion:''}`));item.append(assemblyButtonV59B('Mở / chỉnh sửa',async()=>{if(!confirm('Tải bản nháp server về để chỉnh sửa? Bản nháp cục bộ chưa lưu có thể bị thay thế.'))return;assemblyBusyV59B=true;try{const plan=validateAssemblyV59B(await cloudV62B.get(row.id),assemblyValidateV59B);const latest=(await cloudV62B.request('/'+row.id)).data;if(latest.revision!==row.revision)throw Error('Bài đã thay đổi. Mở lại thư viện.');const locals=await assemblyListV59B2();const local=locals.find(x=>cloudLinkV62B(x.id)?.id===row.id);const id=local?.id||crypto.randomUUID();await assemblyWriteV59B2(id,plan);cloudRememberV62B(id,row);assemblyDraftV59B=plan;assemblySavedIdV59B2=id;await openAssemblyV59B();$('assemblyLibraryDialogV59B3')?.close();}finally{assemblyBusyV59B=false;}}),cloudServerPublishButtonV62B1(row,async()=>{assemblyBusyV59B=true;try{const next=await cloudV62B.publish(row.id,row.revision);for(const local of await assemblyListV59B2()){const link=cloudLinkV62B(local.id);if(link?.id===row.id&&link.revision===row.revision)cloudRememberV62B(local.id,next);}status.textContent='Đã xuất bản '+row.title;await refresh();}finally{assemblyBusyV59B=false;}}),assemblyButtonV59B('Tải bản sao JSON',async()=>{const plan=await cloudV62B.get(row.id);downloadBlob(new Blob([JSON.stringify(plan)],{type:'application/json'}),projectFilename(row.title+' - server'));}),assemblyButtonV59B('Thu hồi / lưu trữ',async()=>{if(!confirm('Ẩn bài khỏi danh sách học sinh?'))return;assemblyBusyV59B=true;try{await cloudV62B.archive(row.id,row.revision);for(const local of await assemblyListV59B2()){if(cloudLinkV62B(local.id)?.id===row.id)localStorage.removeItem('robolab-cloud-link-v62b:'+local.id);}status.textContent='Đã lưu trữ bài giảng. Bản cục bộ được giữ nguyên.';await refresh();}finally{assemblyBusyV59B=false;}}));section.append(item);}};refresh().catch(e=>section.append(lessonElement('p',e.message)));}


// CLOUD_PUBLISH_V62B1
async function cloudSavePublishV62B1(id){
 assertAuthorV61C();
 const record=await assemblyReadV59B2(id);if(!record)throw Error('Không tìm thấy bài cục bộ.');
 const plan=validateAssemblyV59B(record.plan,assemblyValidateV59B,{complete:true});
 const link=cloudLinkV62B(id);let row;
 if(link){
  const remote=(await cloudV62B.request('/'+link.id)).data;
  if(remote.revision!==link.revision)throw Error('Bài trên server đã thay đổi. Mở bản server để kiểm tra trước khi lưu.');
  const saved=await cloudV62B.get(link.id);
  const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  row=canonical(plan)===canonical(saved)?remote:await cloudV62B.update(link.id,plan,link.revision);
 }else row=await cloudV62B.create(plan);
 cloudRememberV62B(id,row);
 if(row.publishedVersion===row.version&&row.status==='published')return row;
 try{const next=await cloudV62B.publish(row.id,row.revision);cloudRememberV62B(id,next);return next;}
 catch(e){throw Error('Đã lưu bản nháp V'+row.version+'; chưa xác nhận xuất bản: '+e.message+'. Kiểm tra trạng thái server trước khi thử lại.');}
}
function cloudServerPublishButtonV62B1(row,fn){const done=row.status==='published'&&row.publishedVersion===row.version;const b=assemblyButtonV59B(done?'Đã xuất bản':'Xuất bản bản nháp',fn);b.disabled=done;if(!done)b.classList.add('cloud-publish-v62b1');return b;}
