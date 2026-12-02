// A fixed perspective camera keeps the case centered; every disk travels in world space.
function createDiskMotion(stage) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true, powerPreference:'high-performance'});
  renderer.setClearColor(0,0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.domElement.className = 'world';
  renderer.domElement.setAttribute('aria-hidden','true');
  stage.prepend(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0xedeae5).multiplyScalar(1.65);
  const model = createModel(renderer,scene);
  model.light.shadow.mapSize.set(512,512);
  model.light.shadow.radius=5;
  model.light.shadow.blurSamples=6;
  const aspect = 9/16, depthHome = 36, widthHome = 9.25;
  const tanHalf = widthHome/(2*depthHome*aspect);
  const camera = new T.PerspectiveCamera(2*Math.atan(tanHalf)*180/Math.PI,aspect,.2,150);
  const target = new T.Vector3(0,1.48,0);
  camera.position.copy(new T.Vector3(-1,1,1).normalize().multiplyScalar(depthHome)).add(target);
  camera.lookAt(target);
  camera.translateY(widthHome/aspect*.238);
  camera.updateMatrixWorld();
  const homeProjection = new T.OrthographicCamera(-widthHome/2,widthHome/2,
    widthHome/aspect/2,-widthHome/aspect/2,camera.near,camera.far).projectionMatrix;
  // Normalize homogeneous W to one at the box before blending projection matrices.
  const galleryProjection = camera.projectionMatrix.clone().multiplyScalar(1/depthHome);
  const lens = createAnalogLens(renderer);
  const homes = model.disks.map(g=>g.position.clone());
  const storedRotations=[-.035,-.061,-.09,-.045,-.07].map(angle=>
    new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),angle));
  // The source cover tilts disks about the shell bottom. Compensate for the
  // centered pivot used for rotating each disk towards the visitor.
  const pivot = new T.Vector3(0,1.73,0);
  homes.forEach((home,i)=>home.sub(pivot).add(pivot.clone().applyQuaternion(storedRotations[i])));
  const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
  function smooth(a,b,x){return T.MathUtils.smoothstep(x,a,b);}
  function worldAt(x,y,depth,result) {
    return result.set((x-.5)*2*tanHalf*aspect*depth,(.5-y)*2*tanHalf*depth,-depth)
      .applyMatrix4(camera.matrixWorld);
  }

  // Contact silhouettes lie on a single wall parallel to the display plane.
  const canvas = document.createElement('canvas');
  canvas.width=canvas.height=256;
  const brush=canvas.getContext('2d');
  brush.filter='blur(9px)';brush.fillStyle='#292635';
  brush.beginPath();brush.roundRect(28,28,200,200,8);brush.fill();
  const shadowTexture=new T.CanvasTexture(canvas);
  const shadows=model.disks.map(()=>{
    const mesh=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
      map:shadowTexture,transparent:true,depthWrite:false,toneMapped:false
    }));
    mesh.quaternion.copy(camera.quaternion);scene.add(mesh);return mesh;
  });
  const slots=[
    {x:.21, y:.315, width:.73},
    {x:.445,y:.745, width:.51},
    {x:.475,y:1.065,width:.407}
  ];
  function slot(i){
    if(i<0)return {x:.16,y:.315+i*.69,width:.77};
    if(i>2)return {x:.475,y:1.065+(i-2)*.44,width:.40};
    return slots[i];
  }
  const floorMaterials=[model.ground.material,model.shadowCatcher.material,model.contact.material];
  // Integrate the floor shadow over a small disk to match the area light of the cover.
  const shadowFilter = uniform => {
    const source = T.ShaderChunk.shadowmap_pars_fragment;
    const signature = 'float getShadow(';
    const start = source.indexOf(signature);
    const end = source.indexOf('return shadow;', start);
    const close = source.indexOf('}',end) + 1;
    const wrapper = source.slice(start,source.indexOf('{',start)) + `{
      float sum = 0.;
      for (int i=0; i<16; i++){
        float j=float(i)+.5;
        float angle=j*2.39996323;
        vec4 sampleAt=shadowCoord;
        sampleAt.xy+=vec2(cos(angle),sin(angle))*sqrt(j/16.)*.026*shadowCoord.w;
        sum+=sampleFloorShadow(shadowMap,shadowMapSize,shadowBias,shadowRadius,sampleAt);
      }
      return sum/16.;
    }`;
    uniform.fragmentShader=uniform.fragmentShader.replace('#include <shadowmap_pars_fragment>',
      source.slice(0,start)+source.slice(start,close).replace(signature,'float sampleFloorShadow(')+wrapper+source.slice(close));
  };
  model.ground.material.onBeforeCompile=shadowFilter;
  model.shadowCatcher.material.onBeforeCompile=shadowFilter;
  const floorOpacity=floorMaterials.map(m=>m.opacity);
  for(const m of floorMaterials)m.transparent=true;
  const destination=new T.Vector3(), projected=new T.Vector3();
  // Match the loading poster's raster exactly and let CSS fit the 9:16 stage.
  renderer.setPixelRatio(1);
  renderer.setSize(576,1024,false);
  lens.resize();
  function draw(progress){
    const reveal=clamp(progress,0,1);
    const perspective = smooth(.06,.88,reveal);
    for(let k=0;k<16;k++){
      camera.projectionMatrix.elements[k]=mix(homeProjection.elements[k],galleryProjection.elements[k],perspective);
    }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const drop=smooth(.11,.96,reveal);
    model.box.position.y=-13*drop;
    model.box.visible=reveal<.96;
    model.contact.visible=reveal<.89;
    const floorFade=1-smooth(.25,.89,reveal);
    model.ground.visible=model.shadowCatcher.visible=floorFade>0;
    floorMaterials.forEach((m,i)=>{m.opacity=floorOpacity[i]*floorFade;});
    model.light.position.copy(new T.Vector3(2.65,8,2.55)).lerp(
      new T.Vector3(4,6,8).applyQuaternion(camera.quaternion),smooth(.24,.92,reveal));
    const gallery=Math.max(0,progress-1);
    const page=Math.floor(gallery);
    const fraction=gallery-page;
    model.disks.forEach((g,i)=>{
      const from=slot(i-page), to=slot(i-page-1);
      const x=mix(from.x,to.x,fraction), y=mix(from.y,to.y,fraction);
      const fractionWidth=mix(from.width,to.width,fraction);
      // Constant shell size: the perspective enlargement comes from its camera distance.
      const depth=3.5/(2*tanHalf*aspect*fractionWidth);
      const dx=x-.5,dy=y-.5;
      const radial=(dx*dx*aspect*aspect+dy*dy)*4/(1+aspect*aspect);
      const framing=(1+.16*radial)/1.13;
      worldAt(.5+dx*framing,.5+dy*framing,depth/framing,destination);
      const lift=smooth(.005+i*.025,.41+i*.024,reveal);
      const travel=smooth(.19+i*.026,.97+i*.005,reveal);
      g.position.copy(homes[i]);
      g.position.y+=lift*(3.15-i*.09);
      g.position.lerp(destination,travel);
      g.quaternion.copy(storedRotations[i]).slerp(camera.quaternion,smooth(.20+i*.024,.83+i*.016,reveal));
      g.visible=reveal<1 || (y>-.30 && y<1.33);
      const mask = g.userData.mask;
      mask.material.opacity = .70 * diskShade(progress,i);
      mask.visible = mask.material.opacity > .0001;
      const shadow=shadows[i];
      shadow.visible=g.visible && reveal>.34;
      if(shadow.visible){
        projected.copy(g.position).project(camera);
        const sx=projected.x*.5+.5, sy=.5-projected.y*.5;
        const wallDepth=43;
        const size=2*tanHalf*aspect*wallDepth*fractionWidth*1.28;
        shadow.scale.set(size,size,1);
        worldAt(sx-.029,sy+.029,wallDepth,shadow.position);
        shadow.material.opacity=.32*travel;
      }
    });
    lens.render(scene,camera);
  }
  return {draw,disks:model.disks,camera,renderer};
}
