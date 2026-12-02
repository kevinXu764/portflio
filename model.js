// The box and all five disks share this scene throughout the visit.
function createModel(renderer, scene) {
const T = THREE;
function mat(color,roughness=.5,metalness=0){return new T.MeshStandardMaterial({color,roughness,metalness});}
function mesh(parent,geometry,material,x=0,y=0,z=0){
 const obj=new T.Mesh(geometry,material);
 obj.position.set(x,y,z);obj.castShadow=true;obj.receiveShadow=true;parent.add(obj);return obj;
}
function rounded(x,y,w,h,r){
 const s=new T.Shape();
 s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
 s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
 s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);
 s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;
}
function extrude(s,d,b){ return new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelSegments:4,curveSegments:12});}
function plate(parent,w,h,d,r,material,x,y,z,b=.006){
 return mesh(parent,extrude(rounded(-w/2,-h/2,w,h,r),d,b),material,x,y,z);
}
function canvasTexture(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
 const m=new T.CanvasTexture(c);m.colorSpace=T.SRGBColorSpace;m.anisotropy=8;return m;
}
function decal(parent,w,h,texture,x,y,z){
 const m=mat(0xffffff,.82);m.map=texture;
 const obj=mesh(parent,new T.PlaneGeometry(w,h),m,x,y,z);obj.castShadow=false;return obj;
}
// Linear HDR studio panorama. Broad studio lights provide soft fill.
function studioEnvironment(){
 const width=512,height=256,pixels=new Float32Array(width*height*4);
 const panel=(u,v,x,y,w,h)=>{
  const dx=Math.min(Math.abs(u-x),1-Math.abs(u-x))/w,dy=(v-y)/h;
  return Math.exp(-Math.pow(dx,6)-Math.pow(dy,6));
 };
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const u=i/width,v=j/height, base=.11+.22*v;
  const strip=panel(u,v,.622,.354,.031,.18)*4.4;
  const warm=panel(u,v,.36,.73,.125,.19)*3.3;
  const fill=panel(u,v,.83,.63,.064,.23)*2.1;
  const k=(j*width+i)*4;
  pixels.set([base+strip+warm+fill*.84,base+strip+warm*.95+fill*.93,base+strip*1.04+warm*.86+fill,1],k);
 }
 const map=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.FloatType);
 map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true;
 const filter=new T.PMREMGenerator(renderer);const result=filter.fromEquirectangular(map);
 filter.dispose();map.dispose();return result.texture;
}
scene.environment=studioEnvironment();
function resinGrain(){
 const size=256, field=new Float32Array(size*size);
 let state=5321;const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
 // A tile of shallow overlapping pebbles with extra high-frequency mold grain.
 for(let i=0;i<8500;i++){
  const x=random()*size,y=random()*size,r=1.2+random()*2.4,amp=.3+random()*.7;
  for(let iy=Math.floor(y-r);iy<=Math.ceil(y+r);iy++)for(let ix=Math.floor(x-r);ix<=Math.ceil(x+r);ix++){
   const falloff=Math.max(0,1-((ix-x)**2+(iy-y)**2)/(r*r));
   field[(iy&255)*size+(ix&255)]+=falloff*falloff*amp;
  }
 }
 const color=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4);
 const at=(x,y)=>field[(y&255)*size+(x&255)];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const k=(y*size+x)*4;
  const val=Math.min(255,228+at(x,y)*6+random()*5);
  color.set([val,val,val,255],k);
  const dx=(at(x-1,y)-at(x+1,y))*.64,dy=(at(x,y-1)-at(x,y+1))*.64;
  const len=Math.hypot(dx,dy,1);normal.set([127.5*(1+dx/len),127.5*(1+dy/len),127.5*(1+1/len),255],k);
 }
 const wrap=data=>{
  const map=new T.DataTexture(data,size,size);map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(1.27,1.27);map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=8;map.needsUpdate=true;return map;
 };
 return {tone:wrap(color),normal:wrap(normal)};
}
const grain=resinGrain();
function plastic(color,roughness=.56){
 const m=mat(color,roughness);m.map=grain.tone;m.normalMap=grain.normal;m.normalScale.set(.23,.23);
 m.roughnessMap=grain.tone;return m;
}
const ground=mesh(scene,new T.PlaneGeometry(180,180),mat(0xeeeae4,.94));ground.rotation.x=-Math.PI/2;ground.castShadow=false;
const contactTexture=canvasTexture(512,512,(ctx)=>{
 ctx.fillStyle='white';ctx.fillRect(0,0,512,512);
 // Soft cast footprint extends from the base in the direction opposite the key light.
 const footprint=(x,y,w,h,r,blur,ink)=>{
  ctx.filter='blur('+blur+'px)';ctx.fillStyle=ink;
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
 };
 
 footprint(149,157,214,198,18,5,'#b8b5b6');
 footprint(151,159,210,194,16,2,'#999799');
});
const contact=new T.Mesh(new T.PlaneGeometry(9.6,9.6),new T.MeshBasicMaterial({
 map:contactTexture,blending:T.MultiplyBlending,transparent:true,depthWrite:false,toneMapped:false
}));
scene.add(contact);contact.rotation.x=-Math.PI/2;contact.position.y=.003;
const shadowCatcher=new T.Mesh(new T.PlaneGeometry(60,60),new T.ShadowMaterial({color:0x262339,opacity:.74,depthWrite:false}));
shadowCatcher.rotation.x=-Math.PI/2;shadowCatcher.position.y=.005;shadowCatcher.receiveShadow=true;
shadowCatcher.renderOrder=1;scene.add(shadowCatcher);
scene.add(new T.HemisphereLight(0xfff8e6,0xbec7cb,.58));
const light=new T.DirectionalLight(0xfff5e7,2.85);scene.add(light);light.castShadow=true;
Object.assign(light.shadow.camera,{left:-5.8,right:5.8,top:5.8,bottom:-5.8,near:.1,far:30});
light.shadow.mapSize.set(1024,1024);light.shadow.bias=-.00011;light.shadow.normalBias=.009;
const caseMat=plastic(0xc6c5bd,.67),rimMat=plastic(0xdfdfd8,.61),baseMat=plastic(0xa5a59f,.65),inner=plastic(0xa4a49c,.72);
// A single continuous wall folds over the rounded lip and down into the box.
// Sample straight edges too so the thumb scoop follows a smooth profile.
const originalRounded=rounded;
function boxRing(w,d,r){
 const pts=originalRounded(-w/2,-d/2,w,d,r).getPoints(12),out=[];
 for(let i=1;i<pts.length;i++){
 const a=pts[i-1],b=pts[i],steps=Math.max(1,Math.ceil(a.distanceTo(b)/.055));
 for(let j=0;j<steps;j++)out.push(a.clone().lerp(b,j/steps));
 }return out;
}
function ring(levels,m){
 const pts=boxRing(4.15,3.82,.26),pos=[],idx=[],uv=[],n=pts.length;
 const lengths=[0];for(let i=1;i<=n;i++)lengths.push(lengths[i-1]+pts[i%n].distanceTo(pts[i-1]));
 const stride=n+1;
 for(const [j,[w,d,h,dip]] of levels.entries()){
  for(let i=0;i<=n;i++){const p=pts[i%n];const t=Math.max(0,Math.min(1,(Math.abs(p.x)-.6)/.88));const cut=p.y>1.90?dip*(1-t*t*(3-2*t)):0;pos.push(p.x*w/4.15,h-cut,p.y*d/3.82);uv.push(lengths[i],h-cut);}
  if(j)for(let i=0;i<n;i++){let a=(j-1)*stride+i,b=a+1,c=j*stride+i,e=c+1;idx.push(a,c,b,b,c,e);}
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();m.side=T.DoubleSide;return mesh(scene,geo,m);
}
function slab(w,d,y,h,m,r){
 const s=plate(scene,w,d,h,r,m,0,y,0,.025);s.rotation.x=-Math.PI/2;return s;
}
slab(3.92,3.60,.035,.14,baseMat,.24);slab(3.96,3.65,.15,.2,inner,.21);
ring([[3.91,3.6,.15,0],[3.99,3.68,.18,0],[4.02,3.71,.24,0],[4.15,3.82,1.65,.46],[4.15,3.82,1.69,.46],[4.10,3.77,1.72,.46],[3.96,3.63,1.72,.46],[3.91,3.58,1.68,.46],[3.85,3.51,.33,0]],caseMat);
ring([[4.15,3.82,1.625,.46],[4.17,3.84,1.65,.46],[4.17,3.84,1.69,.46],[4.13,3.80,1.72,.46],[4.09,3.76,1.725,.46]],rimMat);
// Molded flutes follow the taper of the right wall.
for(let i=0;i<17;i++){
 let rib=plate(scene,.046,.68,.028,.021,caseMat,-2.039,.64,-1.16+i*.145,.01);
 rib.rotation.order='ZXY';rib.rotation.y=-Math.PI/2;rib.rotation.z=.046;
}
const plaque=plate(scene,1.64,.4,.035,.046,baseMat,0,.67,1.882,.016);
const plaqueMap=canvasTexture(640,142,(c,w,h)=>{
 c.fillStyle='#f8f8f2';c.fillRect(0,0,w,h);c.fillStyle='#232327';c.font='bold 64px monospace';c.fillText('MF2-HD',27,92);
 c.fillRect(331,22,2,98);c.font='bold 29px monospace';c.fillText('3.5 INCH',360,62);c.font='25px monospace';c.fillText('1.44 MB',362,99);
});
decal(scene,1.52,.326,plaqueMap,0,.67,1.938);
const shutter=plastic(0xf2f1e9,.72);

const diskColors=[0x0639ed,0x181922,0x00c4cd,0xee283a,0xa372f0];
const labels=works.map(work=>work.title);
function disk(i){
 const g=new T.Group();scene.add(g);
 g.position.set([-.045,.02,-.01,.055,-.045][i],.34,1.32-i*.645);
 g.rotation.set(0,0,0);
 const body=plastic(diskColors[i],.76);const s=new T.Shape();
 s.moveTo(-1.69,.04);s.lineTo(1.69,.04);s.quadraticCurveTo(1.74,.04,1.74,.1);
 s.lineTo(1.74,3.22);s.lineTo(1.53,3.44);s.lineTo(-1.66,3.44);
 s.quadraticCurveTo(-1.74,3.44,-1.74,3.36);s.lineTo(-1.74,.12);s.quadraticCurveTo(-1.74,.04,-1.69,.04);
 mesh(g,extrude(s,.09,.021),body,0,0,-.054);
 plate(g,2.23,1.06,.009,.034,body,-.08,2.90,.059);
 const outline=rounded(-1.08,-.51,2.16,1.02,.042);
 outline.holes.push(rounded(.43,-.394,.41,.795,.019));
 mesh(g,extrude(outline,.021,.012),shutter,-.08,2.923,.075);
 plate(g,2.14,.051,.11,.019,shutter,-.08,3.44,-.039,.004);
 const idPlate=canvasTexture(384,220,(c,w,h)=>{
  c.fillStyle='#f2f1e9';c.fillRect(0,0,w,h);
  c.fillStyle='#18191b';c.fillRect(7,7,170,36);c.fillStyle='white';c.font='bold 24px Arial';c.fillText('MEDIA   /   0'+(i+1),14,33);
  c.fillStyle='#18191b';c.font='bold 36px Arial';c.fillText('MF2-HD',7,124);
  c.font='26px Arial';c.fillText('3.5″  Floppy Disk',7,161);
 });
 decal(g,1.32,.73,idPlate,-.38,2.939,.111);
 // Small molded directional triangle and grip lines on the disk shell.
 const glyph=mat(new T.Color(diskColors[i]).multiplyScalar(.64),.55);
 const tri=new T.Shape();tri.moveTo(0,.1);tri.lineTo(-.072,-.01);tri.lineTo(.072,-.01);tri.closePath();
 mesh(g,extrude(tri,.006,.003),glyph,-1.45,3.09,.058);
 for(let j=0;j<4;j++)plate(g,.232,.014,.009,.006,glyph,1.36,2.49+j*.07,.058,.002);
 plate(g,2.95,1.97,.009,.055,glyph,0,1.20,.058);
 const label=new T.Texture(labelImages[i]);
 label.colorSpace=T.SRGBColorSpace;
 label.anisotropy=8;
 label.needsUpdate=true;
 decal(g,2.84,1.88,label,0,1.20,.078);
 // The mask follows the molded shell outline, including the clipped corner.
 const maskMaterial = new T.MeshBasicMaterial({
   color:0x10121a, transparent:true, opacity:0, depthWrite:false
 });
 const mask = new T.Mesh(new T.ShapeGeometry(s), maskMaterial);
 mask.position.z = .135;
 mask.renderOrder = 2;
 g.add(mask);
 g.userData.mask = mask;
 return g;
}

const box = new T.Group();
for(const obj of [...scene.children]) if(obj.isMesh) box.add(obj);
scene.add(box);
const disks=labels.map((label,i)=>{
 const g=disk(i);
 g.name=label;
 // Rotate around the center of the shell rather than its bottom edge.
 for (const child of g.children) child.position.y -= 1.73;
 g.position.y += 1.73;
 return g;
});
return {box,disks,light,ground,shadowCatcher,contact};
}
