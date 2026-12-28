// Educational Arduino subset. No eval, JS execution, or native compilation.
const TYPES=new Set(['int','long','unsigned','float','double','bool','byte','char','String','Servo']);
const CONST=Object.freeze({HIGH:1,LOW:0,INPUT:0,OUTPUT:1,INPUT_PULLUP:2,LED_BUILTIN:13,true:1,false:0,A0:14,A1:15,A2:16,A3:17,A4:18,A5:19});
const CALLS=new Set(['pinMode','digitalWrite','digitalRead','analogWrite','analogRead','delay','delayMicroseconds','pulseIn','jointWrite','jointRead','robotClearance','robotStuck','robotX','robotZ','robotHeading','millis','Serial.begin','Serial.print','Serial.println']);
export function compileSketch(source){
 if(typeof source!=='string'||source.length>50000)throw Error('Sketch vượt giới hạn 50.000 ký tự.');
 source=source.replace(/^\s*#include\s*[<"]Servo\.h[>"]\s*$/gm,m=>m.replace(/[^\n]/g,' '));
 let tokens=[],pos=0,line=1;
 const rx=/\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?|==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|[{}();,=+\-*/%<>!]/y;
 while(pos<source.length){rx.lastIndex=pos;const m=rx.exec(source);if(!m)throw Error('Dòng '+line+': ký tự không hỗ trợ.');const v=m[0];if(!/^\s|^\/[/*]/.test(v))tokens.push({v,line});line+=(v.match(/\n/g)||[]).length;pos=rx.lastIndex;if(tokens.length>12000)throw Error('Sketch quá phức tạp.');}
 tokens.push({v:'<EOF>',line});let i=0,depth=0;
 const peek=()=>tokens[i].v,err=m=>{throw Error('Dòng '+tokens[i].line+': '+m)},take=()=>tokens[i++].v,match=v=>peek()===v&&(i++,true),expect=v=>{if(!match(v))err('Cần "'+v+'", gặp "'+peek()+'".')};
 const name=()=>{const v=peek();if(!/^[A-Za-z_]\w*$/.test(v)||Object.hasOwn(CONST,v))err('Tên biến không hợp lệ.');return take();};
 const nested=fn=>{if(++depth>80)err('Lồng cú pháp quá sâu.');try{return fn()}finally{depth--}};
 const priority={'||':1,'&&':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
 function expr(min=1){return nested(()=>{let a;const v=take();if(v==='('){a=expr();expect(')');}else if(['!','-','+'].includes(v)){a={k:'un',op:v,a:expr(7)};}else if(/^\d/.test(v))a={k:'lit',v:Number(v)};else if(v.startsWith('"')){try{a={k:'lit',v:JSON.parse(v)}}catch{err('Chuỗi không hợp lệ.')}}else if(/^[A-Za-z_]/.test(v)){if(match('(')){if(!CALLS.has(v)&&!/^\w+\.(attach|write|read|detach)$/.test(v))err('Hàm không hỗ trợ: '+v);const args=[];if(peek()!==')'){do{args.push(expr())}while(match(','));}expect(')');a={k:'call',name:v,args};}else a={k:'var',name:v};}else err('Biểu thức không hợp lệ.');
 while((priority[peek()]||0)>=min){const op=take();a={k:'bin',op,a,b:expr(priority[op]+1)};}return a;});}
 function simple(){if(TYPES.has(peek())){let type=take();if(type==='unsigned'&&['int','long'].includes(peek()))type+=' '+take();const n=name();return {k:'decl',name:n,type,a:match('=')?expr():{k:'lit',v:0}};}
 const a=expr();if(['=','+=','-=','++','--'].includes(peek())){if(a.k!=='var'||Object.hasOwn(CONST,a.name))err('Cần biến có thể gán.');const op=take();return {k:'assign',name:a.name,op,a:op==='++'||op==='--'?{k:'lit',v:1}:expr()};}return {k:'expr',a};}
 function stmt(){return nested(()=>{const ln=tokens[i].line;let s;if(match('{')){const body=[];while(peek()!=='}'){if(peek()==='<EOF>')err('Thiếu dấu }.');body.push(stmt());}expect('}');s={k:'block',body};}
 else if(match('if')){expect('(');const a=expr();expect(')');s={k:'if',a,yes:stmt(),no:match('else')?stmt():null};}
 else if(match('while')){expect('(');const a=expr();expect(')');s={k:'while',a,body:stmt()};}
 else if(match('for')){expect('(');const init=peek()===';'?null:simple();expect(';');const a=peek()===';'?{k:'lit',v:1}:expr();expect(';');const next=peek()===')'?null:simple();expect(')');s={k:'for',init,a,next,body:stmt()};}
 else if(match(';'))s={k:'block',body:[]};else{s=simple();expect(';');}s.line=ln;return s;});}
 const globals=[],functions={};while(peek()!=='<EOF>'){if(match('void')){const n=take();if(!['setup','loop'].includes(n)||functions[n])err('Chỉ hỗ trợ setup() và loop() một lần.');expect('(');expect(')');if(peek()!=='{')err('Cần thân hàm.');functions[n]=stmt();}else{const s=simple();if(s.k!=='decl')err('Chỉ cho phép khai báo biến toàn cục.');expect(';');globals.push(s);}}
 if(!functions.setup||!functions.loop)err('Thiếu setup() hoặc loop().');return {globals,...functions};
}
export function createRuntime(program,io){
 const scopes=[new Map()];let operations=0,total=0,elapsed=0,serial='';
 const get=n=>{if(Object.hasOwn(CONST,n))return CONST[n];for(let i=scopes.length-1;i>=0;i--)if(scopes[i].has(n))return scopes[i].get(n).value;throw Error('Biến chưa khai báo: '+n);};
 function cast(type,v){if(type==='Servo')throw Error('Không thể gán đối tượng Servo.');if(type==='String')return String(v).slice(0,4096);const n=Number(v);if(!Number.isFinite(n))throw Error('Giá trị số không hợp lệ.');if(type==='bool')return Number(!!n);if(type==='float'||type==='double')return n;return Math.trunc(n);}
 const tick=()=>{if(++operations>20000)throw Error('Quá nhiều phép tính trong một bước.');if(++total>10000000)throw Error('Vượt giới hạn thực thi phiên mô phỏng.');};
 function evalExpr(e){tick();if(e.k==='lit')return e.v;if(e.k==='var')return get(e.name);
 if(e.k==='un'){const a=evalExpr(e.a);return e.op==='!'?Number(!a):e.op==='-'?-Number(a):Number(a);}
 if(e.k==='bin'){const a=evalExpr(e.a);if(e.op==='&&')return Number(!!a&&!!evalExpr(e.b));if(e.op==='||')return Number(!!a||!!evalExpr(e.b));const b=evalExpr(e.b);switch(e.op){case '+':return typeof a==='string'||typeof b==='string'?String(a+b).slice(0,4096):a+b;case '-':return a-b;case '*':return a*b;case '/':if(!b)throw Error('Chia cho 0.');return a/b;case '%':if(!b)throw Error('Chia cho 0.');return a%b;case '==':return Number(a===b);case '!=':return Number(a!==b);case '<':return Number(a<b);case '>':return Number(a>b);case '<=':return Number(a<=b);case '>=':return Number(a>=b);}}
 const a=e.args.map(evalExpr),n=e.name,arity=k=>{if(a.length!==k)throw Error(n+' cần '+k+' đối số.');},pin=()=>{const p=a[0];if(!Number.isInteger(p)||p<0||p>19)throw Error('Chân Arduino không hợp lệ: '+p);return p;};
 if(n==='jointWrite'||n==='jointRead'){arity(n==='jointWrite'?2:1);if(!Number.isInteger(a[0])||a[0]<1)throw Error('Số thứ tự khớp phải từ 1.');if(n==='jointRead')return io.jointRead(a[0]);io.jointWrite(a[0],a[1]);return 0;}
 if(['robotX','robotZ','robotHeading'].includes(n)){arity(0);if(!io[n])throw Error(n+' chỉ dùng trong RoboLab.');return io[n]();}
 if(n==='robotStuck'){arity(0);return io.robotStuck?.()??0;}
 if(n==='robotClearance'){arity(0);if(!io.robotClearance)throw Error('robotClearance chỉ dùng trong RoboLab.');return io.robotClearance();}
 if(n==='millis'){arity(0);return elapsed;}
 if(n==='delay'||n==='delayMicroseconds')throw Error(n+'() phải là câu lệnh riêng.');
 if(n==='pulseIn'){if(a.length<2||a.length>3||![0,1].includes(a[1]))throw Error('pulseIn cần chân, HIGH/LOW và timeout tùy chọn.');const t=a[2]??1000000;if(!Number.isFinite(t)||t<0||t>10000000)throw Error('Timeout không hợp lệ.');return io.pulse?.(pin(),a[1],t)??0;}
 if(/\.(attach|write|read|detach)$/.test(n)){const [obj,method]=n.split('.'),s=get(obj);if(!s||s.kind!=='Servo')throw Error('Không phải đối tượng Servo: '+obj);arity(method==='read'||method==='detach'?0:1);if(method==='attach'){s.pin=pin();io.servo?.(s,'attach');return 1;}if(method==='read')return s.angle;if(method==='detach'){io.servo?.(s,'detach');s.pin=null;return 0;}if(s.pin===null)throw Error('Servo chưa attach.');if(!Number.isFinite(a[0]))throw Error('Góc servo không hợp lệ.');s.angle=Math.max(0,Math.min(180,Math.trunc(a[0])));io.servo?.(s,'write');return 0;}
 if(n==='Serial.begin'){arity(1);return 0;}
 if(n==='Serial.print'||n==='Serial.println'){if(a.length>1)throw Error('Serial chỉ hỗ trợ một đối số.');serial=(serial+String(a[0]??'')).slice(0,4096);if(n.endsWith('println')){io.print(serial);serial='';}return 0;}
 if(n==='pinMode'){arity(2);const p=pin();if(![0,1,2].includes(a[1]))throw Error('pinMode không hợp lệ.');io.mode(p,a[1]);return 0;}
 if(n==='digitalWrite'||n==='analogWrite'){arity(2);const p=pin(),v=Number(a[1]);if(!Number.isFinite(v))throw Error('Tín hiệu không hợp lệ.');io.write(p,n==='digitalWrite'?(v?255:0):Math.max(0,Math.min(255,Math.trunc(v))),n);return 0;}
 if(n==='digitalRead'||n==='analogRead'){arity(1);return io.read(pin(),n==='analogRead');}throw Error('Hàm không hỗ trợ: '+n);
 }
 function* run(s){tick();try{switch(s.k){case 'block':scopes.push(new Map());try{for(const q of s.body)yield* run(q);}finally{scopes.pop()}break;
 case 'decl':{const m=scopes.at(-1);if(m.has(s.name))throw Error('Biến đã khai báo: '+s.name);m.set(s.name,{type:s.type,value:s.type==='Servo'?{kind:'Servo',pin:null,angle:90}:cast(s.type,evalExpr(s.a))});break;}
 case 'assign':{const m=[...scopes].reverse().find(m=>m.has(s.name));if(!m)throw Error('Biến chưa khai báo: '+s.name);const v=m.get(s.name),a=evalExpr(s.a);v.value=cast(v.type,s.op==='='?a:s.op==='++'||s.op==='+='?v.value+a:v.value-a);break;}
 case 'expr':if(s.a.k==='call'&&['delay','delayMicroseconds'].includes(s.a.name)){if(s.a.args.length!==1)throw Error('delay cần một đối số.');const d=Number(evalExpr(s.a.args[0]));if(!Number.isFinite(d)||d<0||d>600000)throw Error('delay ngoài giới hạn 0–600000 ms.');yield {delay:s.a.name==='delayMicroseconds'?d/1000:Math.trunc(d)};}else evalExpr(s.a);break;
 case 'if':if(evalExpr(s.a))yield* run(s.yes);else if(s.no)yield* run(s.no);break;
 case 'while':{let n=0;while(evalExpr(s.a)){if(++n>10000)throw Error('Vòng while vượt 10.000 lượt.');yield* run(s.body);yield {delay:0};}break;}
 case 'for':{scopes.push(new Map());try{if(s.init)yield* run(s.init);let n=0;while(evalExpr(s.a)){if(++n>10000)throw Error('Vòng for vượt 10.000 lượt.');yield* run(s.body);if(s.next)yield* run(s.next);yield {delay:0};}}finally{scopes.pop()}break;}
 }}catch(e){if(s.line&&!/^Dòng /.test(e.message))throw Error('Dòng '+s.line+': '+e.message);throw e;}}
 function* programRun(){for(const s of program.globals)yield* run(s);yield* run(program.setup);for(;;){yield* run(program.loop);yield {delay:1};}}
 const iterator=programRun();return {next(ms=0){elapsed+=ms;operations=0;return iterator.next().value||{delay:1}}};
}
