import * as T from 'three';
/* A CPU painter for classroom devices without WebGL. Geometry, camera and picking
   still use the same Three.js scene. It is intentionally a simplified renderer. */
export class SoftwareRenderer {
 constructor(){this.domElement=document.createElement('canvas');this.ctx=this.domElement.getContext('2d');if(!this.ctx)throw new Error('Canvas 2D unavailable');this.shadowMap={};this.ratio=1;this.w=1;this.h=1;this.lastRender=0;this.isSoftware=true;}
 setPixelRatio(r){this.ratio=Math.min(r,1.4)}
 setSize(w,h,style=true){this.w=w;this.h=h;this.domElement.width=Math.round(w*this.ratio);this.domElement.height=Math.round(h*this.ratio);if(style){this.domElement.style.width=w+'px';this.domElement.style.height=h+'px';}}
 render(scene,camera){
  let ctx=this.ctx,w=this.w,h=this.h;ctx.setTransform(this.ratio,0,0,this.ratio,0,0);scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  ctx.fillStyle=scene.background?.isColor?'#'+scene.background.getHexString():'#26393e';ctx.fillRect(0,0,w,h);
  const pv=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),light=new T.Vector3(-.4,.9,.55).normalize(),items=[];
  const screen=v=>{const p=v.clone().applyMatrix4(pv);return {x:(p.x+1)*w/2,y:(1-p.y)*h/2,z:p.z}};
  function points(o,coords){return coords.map(c=>new T.Vector3(...c).applyMatrix4(o.matrixWorld))}
  const color=(m,s)=>{let c=m.color.clone();if(m.emissive&&m.emissiveIntensity>0)c.add(m.emissive.clone().multiplyScalar(Math.min(1.5,m.emissiveIntensity*.55)));c.multiplyScalar(s);return '#'+c.getHexString(T.SRGBColorSpace)};
  const face=(o,world,material,normal)=>{let p=world.map(screen);if(p.every(a=>a.z>1)||p.every(a=>a.z< -1))return;const n=normal||new T.Vector3().subVectors(world[1],world[0]).cross(new T.Vector3().subVectors(world[2],world[0])).normalize();let view=camera.position.clone().sub(world[0]);if(n.dot(view)<0&&material.side!==T.DoubleSide)return;let shade=.53+.47*Math.max(0,n.dot(light));items.push({z:p.reduce((a,b)=>a+b.z,0)/p.length,draw:()=>{ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(const t of p.slice(1))ctx.lineTo(t.x,t.y);ctx.closePath();ctx.fillStyle=color(material,shade);ctx.fill();ctx.strokeStyle=color(material,shade*.92);ctx.lineWidth=.45;ctx.stroke()}})};
  const line=(a,b,stroke,width=1)=>{const p=screen(a),q=screen(b);if(p.z>1&&q.z>1)return;items.push({z:(p.z+q.z)/2,draw:()=>{ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}})};
  scene.traverseVisible(o=>{
   if(o.type==='GridHelper'){for(let i=-30;i<=30;i++){let a=screen(new T.Vector3(i,-.038,-30)),b=screen(new T.Vector3(i,-.038,30)),c=screen(new T.Vector3(-30,-.038,i)),d=screen(new T.Vector3(30,-.038,i));ctx.strokeStyle=i===0?'#77948d':'#4b6266';ctx.lineWidth=i===0?1:.7;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.moveTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.stroke()}return;}
   if(o.isLineSegments&&o.type!=='GridHelper'){const pos=o.geometry.attributes.position;for(let i=0;i+1<pos.count;i+=2){line(new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld),new T.Vector3().fromBufferAttribute(pos,i+1).applyMatrix4(o.matrixWorld),'#d0ef9a',1.1)}return}
   if(!o.isMesh||!o.geometry||!o.material?.color)return;let geom=o.geometry, m=o.material;const type=geom.type;
   if(type==='PlaneGeometry'){if(!m.map)return;const img=m.map.image;if(!img)return;const p=geom.parameters, v=points(o,[[-p.width/2,p.height/2,0],[p.width/2,p.height/2,0],[-p.width/2,-p.height/2,0]]).map(screen);items.push({z:(v[0].z+v[1].z+v[2].z)/3-.00001,draw:()=>{ctx.save();ctx.transform((v[1].x-v[0].x)/img.width,(v[1].y-v[0].y)/img.width,(v[2].x-v[0].x)/img.height,(v[2].y-v[0].y)/img.height,v[0].x,v[0].y);ctx.drawImage(img,0,0);ctx.restore()}});return}
   if(type==='BoxGeometry'){const p=geom.parameters,x=p.width/2,y=p.height/2,z=p.depth/2;const v=points(o,[[-x,-y,-z],[x,-y,-z],[x,y,-z],[-x,y,-z],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]]);for(const f of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]])face(o,f.map(i=>v[i]),m);return}
   if(type==='SphereGeometry'){const p=geom.parameters,ctr=o.getWorldPosition(new T.Vector3()),sc=o.getWorldScale(new T.Vector3());const a=screen(ctr),b=screen(ctr.clone().add(new T.Vector3(p.radius*sc.x,0,0))),d=screen(ctr.clone().add(new T.Vector3(0,p.radius*sc.y,0)));let radius=Math.max(1,Math.hypot(b.x-a.x,b.y-a.y),Math.hypot(d.x-a.x,d.y-a.y));items.push({z:a.z,draw:()=>{let grad=ctx.createRadialGradient(a.x-radius*.27,a.y-radius*.35,0,a.x,a.y,radius);grad.addColorStop(0,color(m,1.35));grad.addColorStop(1,color(m,.48));if(m.emissiveIntensity>1){ctx.shadowColor='#ff6a35';ctx.shadowBlur=18}ctx.fillStyle=grad;ctx.beginPath();ctx.arc(a.x,a.y,radius,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0}});return}
   if(type==='CylinderGeometry'){const p=geom.parameters,n=Math.min(16,p.radialSegments);const top=[],bottom=[];for(let i=0;i<n;i++){let a=i*Math.PI*2/n;top.push([p.radiusTop*Math.sin(a),p.height/2,p.radiusTop*Math.cos(a)]);bottom.push([p.radiusBottom*Math.sin(a),-p.height/2,p.radiusBottom*Math.cos(a)])}const A=points(o,top),B=points(o,bottom);face(o,[...A],m);face(o,[...B].reverse(),m);for(let i=0;i<n;i++){let j=(i+1)%n;face(o,[B[i],B[j],A[j],A[i]],m)}return}
   if(type==='TubeGeometry'&&o.userData.wirePath){const pts=o.userData.wirePath.getPoints(28).map(p=>p.applyMatrix4(o.matrixWorld));let thick=Math.max(2.5,w/330);for(let i=1;i<pts.length;i++)line(pts[i-1],pts[i],color(m,1.1),thick);return}
   if(type==='RingGeometry'){const p=geom.parameters,pts=[];for(let i=0;i<20;i++){const a=2*Math.PI*i/20;pts.push([p.outerRadius*Math.cos(a),p.outerRadius*Math.sin(a),0])}face(o,points(o,pts),m);return}
  });
  items.sort((a,b)=>b.z-a.z);ctx.lineCap='round';for(const item of items)item.draw();
 }
}
