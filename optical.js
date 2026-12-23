// All poses depend on a single continuous scroll coordinate, including Z, scale and visibility.
const reduced4=matchMedia('(prefers-reduced-motion: reduce)');
const desktopGallery=matchMedia('(min-width: 1024px) and (min-height: 481px) and (hover: hover) and (pointer: fine)');
const diskShade=(p,i)=>Math.max(0,Math.min(.65,(i+1-p)*.19));const createFallbackLens=()=>null;
const labelImages=[];
async function prepareLabels(){
  const local=location.protocol==='file:';
  if(local && typeof localCovers==='undefined')await resource('file-covers.js');
  await Promise.all(works.map((work,i)=>new Promise((resolve,reject)=>{
    const img=labelImages[i]=new Image();
    img.fetchPriority='low';
    img.onload=resolve;img.onerror=reject;
    img.src=local?localCovers[i]:work.cover;
  })));
  if(document.fonts)await document.fonts.load('24px DiskPixel').catch(()=>{});
  if(local){
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.drawImage(labelImages[0],0,0,1,1);ctx.getImageData(0,0,1,1);
  }
}
const radial4=.061,zoom4=1.093;
function layout4(w,h){
  const aspect=w/h, wide=aspect>1.09, desktop=wide&&desktopGallery.matches;
  const size=wide?Math.min(.69,.77/aspect):.735;
  const home=wide?[.68,.51,Math.min(.50,.73/aspect)]:[.50,.57,Math.min(.84,.55/aspect)];
  if(!wide) return {desktop,home,slots:[[.203,.345,size],[.425,.77,.455],[.66,1.045,.36]]};

  const nextSize=Math.min(.26,.32/aspect), lastSize=Math.min(.20,.23/aspect);
  if(!desktop) return {desktop,home,slots:[[size*.44,.42,size],[.50,.88,nextSize],[.76,.965,lastSize]]};

  const mainSize=Math.min(size,.49), gap=.02;
  // The caption and the queued disks keep their shared anchor when the main disk moves.
  const rightSideAnchor=.42+mainSize/2;
  const nextLeft=rightSideAnchor+gap;
  const fit=Math.min(1,(1-gap-nextLeft-gap)/(nextSize+lastSize));
  const nextWidth=nextSize*fit, lastWidth=lastSize*fit;
  return {desktop,home,captionLeft:rightSideAnchor+20/w,slots:[
    [.30,.42,mainSize],
    [nextLeft+nextWidth/2,.88,nextWidth],
    [nextLeft+nextWidth+gap+lastWidth/2,.965,lastWidth]
  ]};
}
function rackSlot(L,t){const pick=k=>k<0?[L.slots[0][0],L.slots[0][1]+k*1.34,L.slots[0][2]]:k>2?[L.slots[2][0],L.slots[2][1]+(k-2)*.63,L.slots[2][2]]:L.slots[k];const k=Math.floor(t),f=t-k,a=pick(k),b=pick(k+1);return a.map((n,j)=>n+(b[j]-n)*f)}
function createDiskMotion(stage){
 const T=THREE,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),lerp=T.MathUtils.lerp,smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.domElement.className='world';renderer.domElement.setAttribute('aria-hidden','true');renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,125);const {box:holder,disks,ground}=hardware4(T,scene);scene.background=new T.Color(0xdce6f4);
 const surface=new T.Group();scene.add(surface);surface.add(ground);ground.castShadow=false;ground.receiveShadow=true;const grid=new T.GridHelper(100,80,0x8295ae,0x8295ae);surface.add(grid);grid.position.y=.002;grid.material.transparent=true;grid.material.opacity=.078;grid.material.depthWrite=false;
 scene.add(new T.HemisphereLight(0xffffff,0xcedfff,1.62));const sun=new T.DirectionalLight(0xfffdf9,1.89);scene.add(sun,sun.target);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00025;sun.shadow.normalBias=.012;const rim=new T.DirectionalLight(0xc6ddff,1.22);rim.position.set(5,4,-4);scene.add(rim);
 const homes=disks.map(d=>d.position.clone()),qs=disks.map(d=>d.quaternion.clone()),origin=V(0,1.47,0),homeAim=V(6.4,5.73,9).normalize(),front=V(0,0,1),direction=V(),dest=V(),axisX=V(),axisY=V(),identity=new T.Quaternion();
 const rt=new T.WebGLRenderTarget(8,8,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});const postScene=new T.Scene(),quadCam=new T.Camera();const post=new T.ShaderMaterial({uniforms:{frame:{value:rt.texture},texel:{value:new T.Vector2()},pitch:{value:3.},radial:{value:radial4},zoom:{value:zoom4}},vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,fragmentShader:`uniform sampler2D frame;uniform vec2 texel;uniform float pitch,radial,zoom;varying vec2 v;void main(){vec2 p=2.*v-1.;float r=dot(p,p);vec2 uv=clamp(.5+.5*p*(1.+radial*r)/zoom,texel*.5,1.-texel*.5);vec3 c=texture2D(frame,uv).rgb;float fringe=.075*smoothstep(.3,1.7,r);c.r=mix(c.r,texture2D(frame,uv+vec2(texel.x,0.)).r,fringe);c.b=mix(c.b,texture2D(frame,uv-vec2(texel.x,0.)).b,fringe);gl_FragColor=vec4(mix(c,vec3(.016,.032,.066),.038*(1.-smoothstep(.0,.46,dot(c,vec3(.2126,.7152,.0722)))))*(1.-.042*r),1.);
#include <colorspace_fragment>
 gl_FragColor.rgb*=.989+.011*cos(6.283185*gl_FragCoord.y/pitch);}`});postScene.add(new T.Mesh(new T.PlaneGeometry(2,2),post));let last='';
 function draw(p,idle,L){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;const home=L.home,span=4.7/home[2],H=span*h/w,pr=Math.min(1,p),turn=smooth(.14,.94,pr); const density = Math.min(devicePixelRatio || 1, 2, 2560 / Math.max(w, h), Math.sqrt(4000000 / (w * h)));
 const width = Math.max(1, Math.round(w * density)), height = Math.max(1, Math.round(h * density));
 const sizeKey = [w, h, width, height].join(',');
 if(last !== sizeKey){last=sizeKey;renderer.setSize(width,height,false);rt.setSize(width,height);post.uniforms.texel.value.set(1/rt.width,1/rt.height);post.uniforms.pitch.value=Math.max(3,renderer.domElement.height/305);const reach=Math.max(span,H)*.84+4;Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:.1,far:65});sun.shadow.camera.updateProjectionMatrix();}
 direction.copy(homeAim).lerp(front,turn).normalize();cam.position.copy(origin).addScaledVector(direction,38);cam.lookAt(origin);cam.updateMatrixWorld();axisX.set(1,0,0).applyQuaternion(cam.quaternion);axisY.set(0,1,0).applyQuaternion(cam.quaternion);const cx=lerp(home[0],.5,turn),cy=lerp(home[1],.5,turn);cam.left=-cx*span;cam.right=(1-cx)*span;cam.top=cy*H;cam.bottom=-(1-cy)*H;cam.updateProjectionMatrix();
 // Same physical floor and grid, translated away first and hinged upright (+Y becomes +Z).
 surface.rotation.x=turn*Math.PI/2;surface.position.set(0,lerp(0,1.47,turn)-Math.sin(turn*Math.PI)*2.5,-2*smooth(.03,.67,pr));sun.position.set(lerp(-5,-6,turn),lerp(8,9,turn),lerp(5,12,turn));sun.target.position.set(0,lerp(0,1.47,turn),-2*turn);holder.position.y=-8*smooth(.10,.86,pr);holder.visible=pr<.87;
 disks.forEach((d,i)=>{const rel=i-Math.max(0,p-1),[x,y,width]=rackSlot(L,rel),tr=smooth(.17+i*.024,.93+i*.014,pr),dx=x-.5,dy=y-.5,f=(1+radial4*4*(dx*dx+dy*dy))/zoom4;dest.copy(origin).addScaledVector(axisX,(.5+dx*f-cx)*span).addScaledVector(axisY,(cy-.5-dy*f)*H).addScaledVector(direction,-1.18-.16*Math.min(2,Math.max(0,rel)));d.position.copy(homes[i]);d.position.y+=smooth(.01+i*.018,.36+i*.023,pr)*(2.45-i*.10)+(i===0&&!reduced4.matches?idle*.22*(1-smooth(0,.32,pr)):0);d.position.lerp(dest,tr);d.quaternion.copy(qs[i]).slerp(identity,tr);d.scale.setScalar(lerp(1,width*span/2.56*f,tr));d.visible=true;});
 renderer.setRenderTarget(rt);renderer.render(scene,cam);renderer.setRenderTarget(null);renderer.render(postScene,quadCam);}
 stage.prepend(renderer.domElement);return {draw,renderer,scene,disks,surface,cam};}
