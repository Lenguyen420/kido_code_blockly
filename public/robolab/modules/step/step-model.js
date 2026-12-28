import * as T from 'three';
/* STEP coordinates are retained in centimeters. Z-up to Y-up, then ground the model. */
export const DEFAULT_STEP_COLOR='#aab8c3';
function materialColor(raw,override){
 if(override)return new T.Color(override);
 if(Array.isArray(raw)&&raw.length>=3&&raw.slice(0,3).every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
  // Some exporters return near-black placeholder colors. Use visible neutral metal for those.
  if(Math.max(...raw.slice(0,3))>.12)return new T.Color().setRGB(raw[0],raw[1],raw[2],T.SRGBColorSpace);
 }
 return new T.Color(DEFAULT_STEP_COLOR);
}
export function makeStepModel(asset,override){
 const g=new T.Group(),body=new T.Group();g.add(body);
 for(const m of asset.meshes){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(m.position),3));
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(m.index),1));
  if(m.normal&&m.normal.length===m.position.length)geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(m.normal),3));else geometry.computeVertexNormals();
  const color=materialColor(m.color,override);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.65,metalness:0,side:T.DoubleSide}));
  mesh.castShadow=true;mesh.receiveShadow=true;body.add(mesh);
 }
 body.rotation.x=-Math.PI/2;
 g.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(g);
 const center=box.getCenter(new T.Vector3());
 body.position.set(-center.x,-box.min.y,-center.z);
 g.updateMatrixWorld(true);
 return {g,extras:{},size:box.getSize(new T.Vector3())};
}
/* Render a real catalog preview using a dedicated canvas, not the workspace. */
let previewRenderer;
export function createStepThumbnail(asset){
 const scene=new T.Scene();
 scene.background=new T.Color('#26393e');
 scene.add(new T.HemisphereLight(0xffffff,0x8ba0b2,2.6));
 const key=new T.DirectionalLight(0xffffff,3);key.position.set(3,5,4);scene.add(key);
 const fill=new T.DirectionalLight(0xc3dfff,1.1);fill.position.set(-4,2,-3);scene.add(fill);
 const {g,size}=makeStepModel(asset);scene.add(g);
 try{
  if(!previewRenderer){previewRenderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});previewRenderer.setSize(240,160,false);previewRenderer.setPixelRatio(1);}
  const radius=Math.max(size.length()/2,.0001);
  const center=new T.Box3().setFromObject(g).getCenter(new T.Vector3());
  const aspect=1.5,half=radius*1.15;
  const camera=new T.OrthographicCamera(-half*aspect,half*aspect,half,-half,radius*.01,radius*12);
  camera.position.copy(center).add(new T.Vector3(1,.8,1.2).normalize().multiplyScalar(radius*4));camera.lookAt(center);
  previewRenderer.render(scene,camera);
  return previewRenderer.domElement.toDataURL('image/png');
 }finally{g.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});}
}
