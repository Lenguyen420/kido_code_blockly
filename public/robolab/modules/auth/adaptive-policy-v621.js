export const levels=Object.freeze(['explore','basic','advanced']);
export function defaultLevel(role){return role==='admin'?'advanced':'explore';}
export function normalizeLevel(value,role){return levels.includes(value)?value:defaultLevel(role);}
export function levelKey(id){if(typeof id!=='string'||! /^[a-f0-9]{24}$/i.test(id))throw Error('Invalid identity');return 'robolab-interface-level-v621:'+id;}
export function tabAllowed(level,tab,guided=false){return guided||level==='advanced'||tab==='basic'||(level==='basic'&&tab==='assembly');}
