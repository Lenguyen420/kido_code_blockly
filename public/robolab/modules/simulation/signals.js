// Logic-level DC/PWM approximation, not an electrical circuit solver.
export const PWM_PINS=new Set([3,5,6,9,10,11]);
export function outputValue(pin,value,kind){
 if(!Number.isFinite(value))throw Error('Tín hiệu không hợp lệ.');
 const v=Math.max(0,Math.min(255,Math.trunc(value)));
 return kind==='analogWrite'&&!PWM_PINS.has(pin)?(v>=128?255:0):v;
}
export function resolveNets(c,parts,signals,pinName,pinModes){
 const high=new Set(),low=new Set(),levels=new Map(),pullups=new Set();
 function drive(key,value){const k=c.root(key);if(!k)return;(value>0?high:low).add(k);levels.set(k,Math.max(levels.get(k)||0,value));}
 for(const p of parts){
  if(p.type==='uno'){
   drive(p.id+':5V',255);drive(p.id+':3V3',255);drive(p.id+':GND',0);
   for(const [n,v] of Object.entries(signals))drive(p.id+':'+pinName(Number(n)),v);
   for(const [n,m] of pinModes)if(m===2){const k=c.root(p.id+':'+pinName(n));if(k)pullups.add(k);}
  }
  if(p.type==='battery'){drive(p.id+':+',255);drive(p.id+':-',0);}
 }
 const conflicts=new Set([...high].filter(k=>low.has(k)));
 return {high,low,levels,pullups,conflicts};
}
export function readNet(e,k){if(!k||e.conflicts.has(k)||e.low.has(k))return 0;if(e.high.has(k))return e.levels.get(k)||0;return e.pullups.has(k)?255:0;}
export function ledDuty(c,e,parts,p){
 if(e.conflicts.size)return 0;
 const a=c.root(p.id+':A'),k=c.root(p.id+':K');if(!a||!k||a===k)return 0;
 let duty=0;
 for(const r of parts){if(r.type!=='resistor')continue;const x=c.root(r.id+':1'),y=c.root(r.id+':2');if(!x||!y||x===y)continue;
  for(const [near,far] of [[x,y],[y,x]]){
   if(near===a&&e.low.has(k)&&e.high.has(far))duty=Math.max(duty,e.levels.get(far)||0);
   if(near===k&&e.low.has(far)&&e.high.has(a))duty=Math.max(duty,e.levels.get(a)||0);
  }
 }
 return duty/255;
}
