export function wiringRequired(lesson,index){return lesson?.id==='L01'&&!lesson.custom&&index===1;}
export function checkLedWiring(parts,root,pins){
 const fail=message=>({ok:false,message});
 const u=parts.filter(p=>p.type==='uno'),r=parts.filter(p=>p.type==='resistor'),l=parts.filter(p=>p.type==='led');
 if(!u.length||!r.length||!l.length)return fail('Thiếu Arduino, LED hoặc điện trở.');
 // V5.2 supports the single-LED training circuit only. Never silently accept a different circuit.
 if(u.length!==1||r.length!==1||l.length!==1)return fail('Bài này cần đúng một Arduino, một LED và một điện trở.');
 const U=u[0].id,R=r[0].id,L=l[0].id;
 const d=root(U+':D13'),g=root(U+':GND'),g2=root(U+':GND2'),a=root(L+':A'),k=root(L+':K'),r1=root(R+':1'),r2=root(R+':2');
 if([d,g,a,k,r1,r2].some(v=>v==null))return fail('Chưa xác định được mạng chân linh kiện.');
 if(d===g||d===g2||d===a||a===g||a===g2||r1===r2||a===k)return fail('Có nối tắt hoặc sai mạng điện. Kiểm tra lại dây nối.');
 if(k!==g&&k!==g2)return fail('Nối cathode LED (K) về GND Arduino.');
 if(!((r1===d&&r2===a)||(r2===d&&r1===a)))return fail('Nối D13 qua điện trở tới anode LED (A).');
 const ground=k;
 const allowed=new Set([U+':D13',U+':GND',U+':GND2',R+':1',R+':2',L+':A',L+':K']);
 const bread=new Set(parts.filter(p=>p.type==='bread').map(p=>p.id));
 for(const pin of pins){if(!allowed.has(pin)&&!bread.has(pin.split(':')[0])&&[d,a,ground].includes(root(pin)))return fail('Mạng LED có chân hoặc linh kiện nối thêm không thuộc mạch yêu cầu: '+pin);}
 return {ok:true,message:'Mạch LED nối đúng D13 qua điện trở tới A, K về GND.'};
}
export function reconcileWiring(lesson,s,result){if(!wiringRequired(lesson,1)||result.ok||!s.done.includes(1))return s;return {...s,done:s.done.filter(i=>i<1),step:Math.min(s.step,1)};}
export function advanceWiring(lesson,s,result,learning){if(!learning||!wiringRequired(lesson,s.step)||s.done.includes(1)||!s.done.includes(0)||!result.ok)return s;return {...s,done:[...new Set([...s.done,1])].sort((a,b)=>a-b),step:2};}
