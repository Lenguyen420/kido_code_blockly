export function frontier(done,n){let i=0;while(i<n&&done.includes(i))i++;return Math.min(i,n-1);}
export function allowed(done,n,index){return Number.isInteger(index)&&index>=0&&index<n&&index<=frontier(done,n);}
export function truncateDone(done,index){return done.filter(i=>i<index);}
