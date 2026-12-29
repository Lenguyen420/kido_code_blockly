import {validateCaptureSteps} from './capture-v53.js?v=57';
// Lesson catalog: stable IDs and explicit component requirements.
export const LESSONS=Object.freeze([
 {id:'L01',title:'LED nhấp nháy',level:'basic',minutes:20,goal:'Lắp mạch LED có điện trở và lập trình bật/tắt theo chu kỳ.',parts:{uno:1,led:1,resistor:1},concepts:['GPIO OUTPUT','Điện trở hạn dòng','delay()'],steps:['Thêm Arduino, LED và điện trở.','Nối D13 qua điện trở tới anode LED, cathode về GND.','Viết setup và loop để LED bật/tắt mỗi 500 ms.','Chạy mô phỏng và quan sát ít nhất ba chu kỳ.'],outcome:'LED bật/tắt liên tục, có điện trở nối tiếp.'},
 {id:'L02',title:'Điều khiển LED bằng nút nhấn',level:'basic',minutes:25,goal:'Đọc trạng thái nút nhấn và điều khiển LED.',parts:{uno:1,led:1,resistor:1,button:1},concepts:['INPUT_PULLUP','digitalRead()','if/else'],steps:['Lắp LED và điện trở.','Nối nút nhấn giữa D2 và GND.','Cấu hình D2 INPUT_PULLUP, điều khiển LED từ trạng thái nút.','Thử nhấn và nhả nút trên mô hình.'],outcome:'LED đổi trạng thái đúng khi nhấn và nhả.'},
 {id:'L03',title:'Điều khiển động cơ DC',level:'intermediate',minutes:30,goal:'Điều khiển chiều quay và tốc độ Motor qua L298N.',parts:{uno:1,motor:1,driver:1,battery:1},concepts:['PWM','Driver động cơ','Nguồn riêng'],steps:['Thêm Arduino, L298N, Motor và hộp pin.','Nối nguồn driver, GND chung và Motor vào OUT1/OUT2.','Nối ENA, IN1, IN2 với D5, D6, D7.','Lập trình quay thuận, nghịch và dừng ở hai mức tốc độ.'],outcome:'Motor quay thuận/nghịch, đổi tốc độ và dừng.'},
 {id:'L04',title:'Điều khiển Servo',level:'intermediate',minutes:25,goal:'Điều khiển góc Servo SG90 bằng Arduino.',parts:{uno:1,servo:1},concepts:['Servo.h','attach()','write()'],steps:['Thêm Arduino và Servo.','Nối SIG với D9, VCC với 5V và GND với GND.','Viết chương trình đặt lần lượt góc 0, 90, 180 độ.','Chạy và quan sát góc Servo.'],outcome:'Servo tới ba góc theo chương trình.'},
 {id:'L05',title:'Robot tự tránh vật cản',level:'advanced',minutes:60,goal:'Lắp xe hai bánh, đọc HC-SR04 và tự tránh vật cản.',parts:{uno:1,chassis:1,motor:2,wheel:2,driver:1,battery:1,sensor:1},concepts:['Khớp quay','PWM hai Motor','pulseIn()'],arena:'obstacle',steps:['Lắp khung xe, hai Motor, hai bánh và các linh kiện.','Tạo khớp quay trục X và liên kết truyền động cho hai bánh; cấu hình xe.','Đấu driver và cảm biến HC-SR04 với Arduino.','Viết chương trình tiến, phát hiện vật cản, lùi hoặc đổi hướng.','Chạy trên sân thử; không dùng Maze Solver.'],outcome:'Robot phản ứng với vật cản bằng chương trình Arduino.'},
 {id:'L06',title:'Robot dò đường IR',level:'advanced',minutes:60,goal:'Dùng năm kênh IR để điều chỉnh tốc độ hai bánh bám vạch.',parts:{uno:1,chassis:1,motor:2,wheel:2,driver:1,battery:1,ir:1},concepts:['Cảm biến phản xạ','digitalRead()','Điều chỉnh sai lệch'],arena:'line',steps:['Lắp xe hai bánh và cảm biến IR hướng xuống sân, phía trước xe.','Tạo khớp quay, truyền động và cấu hình xe.','Nối S1–S5 với A0–A4, VCC 5V và GND.','Viết thuật toán đọc năm kênh và điều chỉnh PWM hai Motor.','Chạy trên sân vạch đen và quan sát xe hoàn thành vòng.'],outcome:'Robot tự bám vạch bằng tín hiệu IR và Arduino.'}
]);
export const LEVELS={basic:'Cơ bản',intermediate:'Trung bình',advanced:'Nâng cao'};
export const EMPTY_SKETCH='void setup() {\n  // Viết cấu hình tại đây\n}\n\nvoid loop() {\n  // Viết chương trình tại đây\n}\n';
export const CUSTOM_TYPES=Object.freeze(['uno','bread','led','resistor','battery','button','sensor','ir','servo','motor','driver','wheel','chassis','box','cylinder','sphere','cone','geo-box','geo-cylinder','geo-sphere','geo-cone']);
let customLessons=[];
export function allLessons(){return [...LESSONS,...customLessons];}
export function getLesson(id){return allLessons().find(l=>l.id===id)||null;}
export function validateLesson(raw){if(raw==null)return null;if(typeof raw!=='object')return null;let l=getLesson(raw.id);if(raw.definition&&typeof raw.id==='string'&&raw.id.startsWith('C-')){try{const d=validateCustom(raw.definition);if(d.id===raw.id)l=d;}catch{}}if(!l)return null;const n=l.steps.length;const definition=l.custom?{...l}:null;if(definition)delete definition.starter;return {id:raw.id,...(definition?{definition}:{}),step:Number.isInteger(raw.step)?Math.max(0,Math.min(n-1,raw.step)):0,done:Array.isArray(raw.done)?[...new Set(raw.done.filter(i=>Number.isInteger(i)&&i>=0&&i<n))].sort((a,b)=>a-b):[],collapsed:raw.collapsed===true};}
export function filterLessons(query='',level='all',source='all'){const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase();const q=fold(query.trim());return allLessons().filter(l=>(source==='all'||(source==='custom')===!!l.custom)&&(level==='all'||l.level===level)&&fold(l.id+' '+l.title+' '+l.goal).includes(q));}
export function inventory(lesson,parts=[]){return Object.entries(lesson.parts).map(([type,required])=>{const actual=parts.filter(p=>p.type===type).length;return {type,required,actual,ready:actual>=required};});}

const HINTS={
 L01:['LED có hai chân A (anode) và K (cathode).','Điện trở phải nằm nối tiếp, không nối tắt qua dây.','pinMode, digitalWrite và delay là các lệnh cần dùng.','Quan sát trạng thái LED trong ít nhất ba chu kỳ.'],
 L02:['Dùng điện trở hạn dòng cho LED.','INPUT_PULLUP cho HIGH khi thả và LOW khi nhấn.','Dùng if/else để đổi trạng thái đầu ra.','Thử cả hai trạng thái nút, không chỉ một trạng thái.'],
 L03:['Không cấp Motor trực tiếp từ GPIO.','GND Arduino và driver phải chung; pin 6V không nối vào 5V Arduino.','ENA điều chỉnh PWM, IN1/IN2 quyết định chiều.','Quan sát tốc độ, chiều và trạng thái dừng.'],
 L04:['Chân SIG nhận tín hiệu điều khiển.','Kiểm tra VCC và GND trước khi chạy.','Dùng Servo.h, attach và write.','Đợi đủ thời gian giữa các góc.'],
 L05:['Gắn cảm biến hướng về phía trước.','Hai bánh cần khớp quay và truyền động tương ứng.','TRIG phát xung, ECHO trả thời gian; nhớ GND chung.','Dùng khoảng cách để quyết định tiến, lùi và xoay.','Quan sát phản ứng với vật cản, không dùng A*.'],
 L06:['Mắt IR hướng xuống mặt sân và đặt phía trước trục bánh.','Kiểm tra cả hai bánh quay được.','S1 bên trái tới S5 bên phải; HIGH là vạch đen trong mô phỏng.','So sánh tín hiệu trái/phải để điều chỉnh PWM.','Quan sát robot qua góc cua và hết một vòng.']
};
export function lessonHint(id,step){return getLesson(id)?.hints?.[step]||HINTS[id]?.[step]||'';}
export function guideChange(raw,action){const s=validateLesson(raw);if(!s)return null;const n=(s.definition||getLesson(s.id)).steps.length;
 if(action==='next')s.step=Math.min(n-1,s.step+1);
 if(action==='prev')s.step=Math.max(0,s.step-1);
 if(action==='toggle')s.done=s.done.includes(s.step)?s.done.filter(i=>i!==s.step):[...s.done,s.step].sort((a,b)=>a-b);
 if(action==='collapse')s.collapsed=!s.collapsed;
 if(action==='reset'){s.step=0;s.done=[];}
 if(Number.isInteger(action)&&action>=0&&action<n)s.step=action;
 return s;
}

export function activeLesson(raw){const s=validateLesson(raw);return s?(s.definition||getLesson(s.id)):null;}
export function validateCustom(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.id!=='string'||!/^C-[a-f0-9]{16,32}$/.test(raw.id))throw Error('Mã bài giảng không hợp lệ.');
 const str=(v,max,required=true)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Nội dung bài giảng thiếu hoặc vượt giới hạn.');return v.trim();};
 if(!Object.hasOwn(LEVELS,raw.level)||!Number.isInteger(raw.minutes)||raw.minutes<1||raw.minutes>480)throw Error('Mức độ hoặc thời lượng không hợp lệ.');
 if(!raw.parts||typeof raw.parts!=='object'||Array.isArray(raw.parts))throw Error('Danh sách linh kiện không hợp lệ.');
 const parts={};for(const [k,v] of Object.entries(raw.parts)){if(!CUSTOM_TYPES.includes(k)||!Number.isInteger(v)||v<1||v>100)throw Error('Loại hoặc số lượng linh kiện không hợp lệ.');parts[k]=v;}
 if(!Array.isArray(raw.steps)||raw.steps.length<1||raw.steps.length>30)throw Error('Cần từ 1 đến 30 bước thực hành.');
 const steps=raw.steps.map(v=>str(v,2000));const hints=raw.hints===undefined?steps.map(()=> ''):raw.hints;
 if(!Array.isArray(hints)||hints.length!==steps.length)throw Error('Gợi ý phải tương ứng với từng bước.');
 if(!Array.isArray(raw.concepts)||raw.concepts.length>20)throw Error('Danh sách kiến thức không hợp lệ.');
 if(!['empty','obstacle','line'].includes(raw.arena))throw Error('Mẫu sân không hợp lệ.');
 return {id:raw.id,custom:true,title:str(raw.title,120),goal:str(raw.goal,3000),level:raw.level,minutes:raw.minutes,parts,concepts:raw.concepts.map(v=>str(v,200)),steps,hints:hints.map(v=>str(v,2000,false)),outcome:str(raw.outcome,3000),arena:raw.arena,...(raw.criteria!==undefined?{criteria:validateCaptureSteps(raw.criteria,steps.length,CUSTOM_TYPES)}:{}),...(raw.starter!=null?{starter:validateLessonProject(raw.starter)}:{})};
}
export function setCustomLessons(items){if(!Array.isArray(items)||items.length>100)throw Error('Tối đa 100 bài giảng tự tạo.');const next=items.map(validateCustom);if(new Set(next.map(l=>l.id)).size!==next.length)throw Error('Trùng mã bài giảng.');customLessons=next;return next;}
export function getCustomLessons(){return customLessons.slice();}
export function parseLessonPack(raw){if(raw?.format!=='robolab-lessons-v1'||!Array.isArray(raw.lessons)||raw.lessons.length<1||raw.lessons.length>100)throw Error('File bài giảng không hợp lệ.');return raw.lessons.map(validateCustom);}

export function validateLessonProject(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Array.isArray(raw.parts)||raw.parts.length>500||!Array.isArray(raw.wires)||raw.wires.length>2000||typeof raw.code!=='string'||raw.code.length>100000||typeof raw.title!=='string'||raw.title.length>200)throw Error('Cấu trúc mô hình bài giảng không hợp lệ.');
 const ids=new Set(),types=new Map();
 for(const p of raw.parts){if(!p||typeof p.id!=='string'||!/^p\d{1,9}$/.test(p.id)||ids.has(p.id)||!CUSTOM_TYPES.includes(p.type)||!['x','y','z','r'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=100000)||!['rx','rz'].every(k=>p[k]===undefined||Number.isFinite(p[k])&&Math.abs(p[k])<=360000))throw Error('Mô hình bài giảng chỉ hỗ trợ linh kiện có sẵn và khối hình học cơ bản.');ids.add(p.id);types.set(p.id,p.type);}
 const wires=new Set();for(const w of raw.wires){if(!w||typeof w.id!=='string'||!/^w[\w-]+$/.test(w.id)||wires.has(w.id)||![w.a,w.b].every(k=>typeof k==='string'&&/^p\d{1,9}:[\w+.-]+$/.test(k)&&ids.has(k.split(':')[0]))||!/^#[a-f0-9]{6}$/i.test(w.color))throw Error('Dây nối mô hình không hợp lệ.');wires.add(w.id);}
 const out={title:raw.title,template:'blank',parts:raw.parts,wires:raw.wires,code:raw.code,joints:raw.joints||[],anchors:raw.anchors||[],motionJoints:raw.motionJoints||[],drives:raw.drives||[],robot:raw.robot||null,arena:raw.arena};
 const json=JSON.stringify(out);if(json.length>500000)throw Error('Mỗi mô hình bài giảng tối đa 500.000 ký tự JSON.');
 return JSON.parse(json);
}
export function studentLessonPack(l){return {format:'robolab-lessons-v1',lessons:[validateCustom(l)]};}
export function teacherLessonPack(l,solution){return {format:'robolab-lessons-teacher-v1',lessons:[validateCustom(l)],solutions:solution?{[l.id]:validateLessonProject(solution)}:{}};}
