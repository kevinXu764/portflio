// Distance is measured in gallery stops, using the visible model position.
function diskShade(progress, index) {
  const smooth = value => {
    const t = Math.min(1, Math.max(0, value));
    return t*t*(3-2*t);
  };
  const distance = Math.abs(index - Math.max(0, progress-1));
  return smooth(progress) * smooth(distance);
}
// Same inverse lens, vignette profile and scan period as the original 1080 × 1920 cover.
function createAnalogLens(renderer) {
  const T=THREE;
  const hdr=renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const frame=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,
    samples:renderer.capabilities.isWebGL2 ? Math.min(2,renderer.capabilities.maxSamples) : 0
  });
  const size=new T.Vector2();
  const material=new T.ShaderMaterial({
    uniforms:{frame:{value:frame.texture},size:{value:size}},
    depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`uniform sampler2D frame;
      uniform vec2 size;
      varying vec2 coord;
      void main(){
        vec2 centered=coord-.5;
        vec2 radius=centered*size;
        float r2=4.*dot(radius,radius)/dot(size,size);
        vec2 sampleAt=.5+centered*((1.+.16*r2)/1.13);
        vec3 linearColor=texture2D(frame,clamp(sampleAt,0.,1.)).rgb;
        gl_FragColor=vec4(linearColor,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float phase=(1.-coord.y)*260.*6.2831853;
        float line=.5+.5*cos(phase);
        float gain=(1.-.077*line*line)*(1.-.145*r2*r2);
        gl_FragColor.rgb*=gain;
      }`
  });
  const screen=new T.Scene();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;screen.add(quad);
  const screenCamera=new T.Camera();
  return {
    resize(){renderer.getDrawingBufferSize(size);frame.setSize(size.x,size.y);},
    render(scene,camera){
      renderer.setRenderTarget(frame);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.render(screen,screenCamera);
    }
  };
}

// Canvas fallback for devices without a working WebGL context. Cache the lens lookup
// on resize; scroll frames only composite the visible disks and sample the cached map.
function createFallbackLens(stage,disks){
  const surface=document.createElement('canvas');
  surface.className='world fallback-wall';surface.setAttribute('aria-hidden','true');
  const output=surface.getContext('2d');
  if(!output)return null;
  const raw=document.createElement('canvas'),ctx=raw.getContext('2d',{willReadFrequently:true});
  if(!ctx)return null;
  stage.prepend(surface);
  const sprite=document.createElement('canvas');
  const ink=sprite.getContext('2d');
  let frame,source,gain;
  function resize(w,h){
    surface.width=raw.width=w;surface.height=raw.height=h;
    frame=output.createImageData(w,h);source=new Uint32Array(w*h);gain=new Float32Array(w*h);
    const cx=(w-1)/2,cy=(h-1)/2,denom=cx*cx+cy*cy;
    for(let y=0;y<h;y++){
      const line=.5+.5*Math.cos((y+.5)/h*260*2*Math.PI);
      for(let x=0;x<w;x++){
        const dx=x-cx,dy=y-cy,r=(dx*dx+dy*dy)/denom,k=y*w+x;
        const scale=(1+.16*r)/1.13;
        const sx=Math.min(w-1,Math.max(0,Math.round(cx+dx*scale)));
        const sy=Math.min(h-1,Math.max(0,Math.round(cy+dy*scale)));
        source[k]=4*(sy*w+sx);gain[k]=(1-.077*line*line)*(1-.145*r*r);
      }
    }
  }
  function draw(progress){
    const bounds=stage.getBoundingClientRect(),w=Math.min(432,Math.round(bounds.width*devicePixelRatio));
    if(w<1)return;
    const h=Math.round(w*16/9),ratio=w/bounds.width;
    if(raw.width!==w||raw.height!==h||!frame)resize(w,h);
    ctx.fillStyle='#efede9';ctx.fillRect(0,0,w,h);
    for(const [i,disk] of disks.entries()){
      const img=disk.firstElementChild,b=disk.getBoundingClientRect();
      if(!img.naturalWidth||b.bottom<=bounds.top||b.top>=bounds.bottom)continue;
      ctx.save();ctx.shadowColor='rgba(38,36,46,.36)';ctx.shadowBlur=w*.022;
      ctx.shadowOffsetX=-w*.03;ctx.shadowOffsetY=w*.05;
      ctx.globalAlpha=Number(disk.style.opacity||1);
      let image=img;
      const shade=diskShade(progress,i)*.38;
      if(shade>0){
        sprite.width=Math.max(1,Math.ceil(b.width*ratio));
        sprite.height=Math.max(1,Math.ceil(b.height*ratio));
        ink.drawImage(img,0,0,sprite.width,sprite.height);
        ink.globalCompositeOperation='source-atop';
        ink.fillStyle='rgba(16,18,26,'+shade+')';
        ink.fillRect(0,0,sprite.width,sprite.height);
        image=sprite;
      }
      ctx.drawImage(image,(b.left-bounds.left)*ratio,(b.top-bounds.top)*ratio,b.width*ratio,b.height*ratio);
      ctx.restore();
    }
    const pixels=ctx.getImageData(0,0,w,h).data,out=frame.data;
    for(let i=0;i<source.length;i++){
      const src=source[i],k=i*4,g=gain[i];
      out[k]=pixels[src]*g;out[k+1]=pixels[src+1]*g;out[k+2]=pixels[src+2]*g;out[k+3]=255;
    }
    output.putImageData(frame,0,0);
  }
  stage.classList.add('canvas-fallback');
  return {draw};
}
