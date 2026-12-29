import {readNet} from './signals.js';
export function powered(c,e,p,positive='VCC',negative='GND'){
 const a=c.root(p.id+':'+positive),b=c.root(p.id+':'+negative);
 return !!(a&&b&&a!==b&&e.high.has(a)&&e.low.has(b)&&!e.conflicts.size);
}
export function motorChannels(c,e,parts){
 const result=new Map();
 for(const p of parts.filter(p=>p.type==='driver')){
  const on=powered(c,e,p,'VIN','GND');
  const value=k=>readNet(e,c.root(p.id+':'+k));
  for(const [channel,enable,in1,in2,out1,out2] of [['A','ENA','IN1','IN2','OUT1','OUT2'],['B','ENB','IN3','IN4','OUT3','OUT4']]){
   const a=c.root(p.id+':'+out1),b=c.root(p.id+':'+out2),direction=Number(value(in1)>=128)-Number(value(in2)>=128),speed=on?direction*value(enable)/255:0;
   result.set(p.id+':'+channel,{driver:p.id,channel,a,b,speed,powered:on});
  }
 }
 return result;
}
export function motorState(c,channels,p){
 const a=c.root(p.id+':+'),b=c.root(p.id+':-');if(!a||!b||a===b)return 0;
 const matches=[...channels.values()].filter(k=>k.a!==k.b&&((a===k.a&&b===k.b)||(a===k.b&&b===k.a)));
 if(matches.length!==1)return 0;
 const k=matches[0];return a===k.a?k.speed:-k.speed;
}
export function servoState(c,e,p,uno,servos,pinName){
 if(!uno||!powered(c,e,p))return null;
 const sig=c.root(p.id+':SIG');if(!sig)return null;
 const matches=[...servos.values()].filter(s=>sig===c.root(uno.id+':'+pinName(s.pin)));
 return matches.length===1?matches[0].angle:null;
}
export function echoDuration(distance,timeout=1000000){if(!Number.isFinite(distance)||distance<2||distance>400)return 0;const us=Math.round(distance*2/.0343);return us<=timeout?us:0;}
