// ROBOLAB_CELEBRATION_V555
(()=>{
 const d=document.getElementById('guideCompleteV4'); if(!d)return;
 let frame=0,canvas=null,wasOpen=false;
 function clean(){cancelAnimationFrame(frame);frame=0;canvas?.remove();canvas=null;d.classList.remove('celebrate-v555');}
 function celebrate(){clean();d.classList.add('celebrate-v555');
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  canvas=document.createElement('canvas');canvas.className='confetti-v555';canvas.setAttribute('aria-hidden','true');d.append(canvas);
  const ctx=canvas.getContext('2d');if(!ctx){clean();return;}
  const w=d.clientWidth,h=d.clientHeight,scale=Math.min(devicePixelRatio||1,2);canvas.width=w*scale;canvas.height=h*scale;ctx.scale(scale,scale);
  const colors=['#0566a2','#ff9a59','#08734b','#f4c542','#a45bdd','#56c6e5'];
  const particles=Array.from({length:100},(_,i)=>({x:i%2?w*.9:w*.1,y:h*.38,vx:(i%2?-1:1)*(40+Math.random()*160),vy:-130-Math.random()*230,a:Math.random()*6.28,spin:(Math.random()-.5)*9,size:4+Math.random()*6,color:colors[i%colors.length]}));
  let start=performance.now(),last=start;
  function tick(now){if(!d.open||d.dataset.result!=='pass'||now-start>2200){clean();return;}const dt=Math.min(.04,(now-last)/1000);last=now;ctx.clearRect(0,0,w,h);ctx.globalAlpha=Math.min(1,(2200-(now-start))/500);for(const p of particles){p.vy+=320*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a+=p.spin*dt;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.fillStyle=p.color;ctx.fillRect(-p.size/2,-p.size/3,p.size,p.size*.65);ctx.restore();}frame=requestAnimationFrame(tick);}
  frame=requestAnimationFrame(tick);
 }
 function sync(){const open=d.open;if(open&&!wasOpen&&d.dataset.result==='pass')celebrate();else if(!open||d.dataset.result!=='pass')clean();wasOpen=open;}
 new MutationObserver(sync).observe(d,{attributes:true,attributeFilter:['open','data-result']});d.addEventListener('close',()=>{if(!d.open){wasOpen=false;clean();}});sync();
})();