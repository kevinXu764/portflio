const stage = document.querySelector('.stage');
const reel = document.querySelector('.reel');
const cover = document.querySelector('.cover');
let fallbackDisk=null;
const hint = document.querySelector('.hint');
const stops = [...document.querySelectorAll('.stop')];
const disks = [...document.querySelectorAll('.disk')];
const captions = [...document.querySelectorAll('.caption')];
const diskHits = [...document.querySelectorAll('.disk-hit')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let motion = null;
let fallbackLens=null;
// Keep input and static covers available while the renderer loads.
let graphicsReady=true;
function resource(url){
  return new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    tag.src=url;tag.fetchPriority='auto';
    tag.onload=resolve;tag.onerror=reject;document.head.appendChild(tag);
  });
}
function diskImage(i){
  const img=disks[i]?.firstElementChild;
  if(!img || img.getAttribute('src'))return;
  img.onerror=()=>{img.onerror=null;img.src='disks/cobalt/'+(i+1)+'.webp'};
  img.src=img.dataset.disk;
}
let starting=false;
async function startScene(){
  if(motion||starting)return;
  starting=true;
  try{
    if(!window.WebGLRenderingContext&&!window.WebGL2RenderingContext)return useStatic();
    if(typeof THREE==='undefined') await resource('three.min.js');
    if(typeof hardware4!=='function') await resource('hardware.js?v=cobalt2');
    await prepareLabels();
    motion=createDiskMotion(stage);
    motion.renderer.domElement.addEventListener('webglcontextlost',e=>{
      e.preventDefault(); useStatic();
    });
    schedulePaint();
  }catch(err){useStatic()}finally{starting=false}
}
function useStatic(){
  stage.classList.remove('live');
  stage.classList.add('static-mode');
  if(!fallbackDisk){
    fallbackDisk=new Image();
    fallbackDisk.className='loaded-box';
    fallbackDisk.alt='';
    fallbackDisk.src='delivery/disk0.webp';
    cover.appendChild(fallbackDisk);
  }
  if(motion)motion.renderer.domElement.remove();
  motion=null;diskImage(0);schedulePaint();
}
window.addEventListener('online',()=>{
  disks.forEach((d,i)=>{const img=d.firstElementChild;if(img.complete&&!img.naturalWidth){img.removeAttribute('src');diskImage(i)}});
  startScene();
});
function scrollProgress(height = reel.getBoundingClientRect().height) {
  const progress = reel.scrollTop / height;
  const stop = Math.round(progress);
  return Math.abs(reel.scrollTop - stop*height) <= .75 ? stop : progress;
}
let frame=0;
let glide = null;
let drag = null;
let suppressClick = false;

// Keep the last cover pose through the first frames of the scroll transition.
let idleStart=0, idleLift=0, idleTick=0;
const easeIdle=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedulePaint()});
function paint(now){
  clearTimeout(idleTick);
  frame=0;
  const height=reel.getBoundingClientRect().height;
  let precise=null;
  if (glide) {
    const t = reduceMotion.matches ? 1 : Math.max(0, Math.min(1, (now - glide.start) / glide.duration));
    // Hermite interpolation carries release velocity into the glide and ends at rest.
    const eased = t*t*(3-2*t) + glide.slope*t*(1-t)*(1-t);
    precise=glide.from+(glide.to-glide.from)*eased;
    reel.scrollTop=precise*height;
    if (t === 1) {
      glide = null;
      reel.classList.remove('controlled');
    }
  }
  const target=precise ?? scrollProgress(height);
  const progress=Math.max(0,target);
  const exit=Math.min(1,progress);
  const layout=layout4(stage.clientWidth,stage.clientHeight);
  stage.classList.toggle('gallery-desktop',layout.desktop);
  if(layout.desktop) stage.style.setProperty('--gallery-caption-left', (layout.captionLeft*100)+'%');
  hint.style.opacity=Math.max(0,1-exit*7);
  hint.inert=exit>.17;
  stage.style.setProperty('--wall-grain',motion? .7+exit*.3 : exit);
  document.getElementById('counter').textContent=(progress<.5?'D':String(Math.round(progress)).padStart(2,'0'))+' / '+String(disks.length).padStart(2,'0');
  if(!motion && progress>0){
    const index=Math.max(0,Math.round(progress)-1);
    for(let n=index;n<index+3;n++)diskImage(n);
  }
  if(motion){
    const resting=progress===0 && !document.hidden && !reel.inert && !glide && !drag;
    if(resting && !reduceMotion.matches){
      if(!idleStart)idleStart=now;
      const phase=((now-idleStart)%5000)/5000;
      idleLift=easeIdle((phase-.13)/.24)*(1-easeIdle((phase-.48)/.30));
      idleTick=setTimeout(schedulePaint,40);
    }else if(progress>=.32){idleStart=0;idleLift=0;}
    try{motion.draw(progress,idleLift,layout)}catch(err){useStatic();return}
    if(!stage.classList.contains('live')){
      stage.classList.remove('static-mode');
      stage.classList.add('live');
    }
  }else{
    stage.classList.toggle('fallback-moving',exit>0);
    cover.style.opacity=1;
    cover.style.visibility=exit>=1?'hidden':'visible';
    cover.style.transform='translateY('+exit*105+'%)';
    if(fallbackDisk)fallbackDisk.style.opacity=exit>0?Math.max(0,1-exit*4):'';
  }
  disks.forEach((disk,i)=>{
    const distance=i+1-progress;
    const nearestSlot=i+1-Math.round(progress);
    function setRect(el,r,offset){el.style.left=(r[0]*100)+'%';el.style.top=((r[1]-offset)*100)+'%';el.style.width=(r[2]*100)+'%';el.style.height=(r[2]*stage.clientWidth*1.02)+'px';}
    if(nearestSlot>=0&&nearestSlot<3)setRect(diskHits[i],layout.slots[nearestSlot],nearestSlot);
    if(!motion){const rel=i+1-progress;setRect(disk,rackSlot(layout,rel),rel);disk.style.opacity=Math.min(1,exit*2);disk.style.visibility=(rel<-.8||rel>2.7)?'hidden':'visible';}
    // Only settled, visible disk faces are tap targets. Positions mirror the three
    // gallery slots, expressed relative to this disk's own scroll section.
    const nearest=Math.round(progress);
    const slot=i+1-nearest;
    const hit=diskHits[i];
    const hittable=nearest>0 && Math.abs(progress-nearest)<.035 && slot>=0 && slot<=2;
    hit.hidden=!hittable;
    if(hittable) hit.dataset.slot=slot;
    captions[i].style.opacity=Math.max(0,1-2*Math.abs(distance));
    captions[i].classList.toggle('in-view',Math.abs(distance)<.12);
    captions[i].inert=Math.abs(distance)>=.5;
  });
  if(graphicsReady && !motion && exit>0 && location.protocol!=='file:'){
    fallbackLens ||= createFallbackLens(stage,disks);
    fallbackLens?.draw(progress);
  }
  const ticket=document.querySelector('.contact-ticket'),open=easeIdle((progress-disks.length+.68)/.68);ticket.style.setProperty('--open',open);ticket.inert=open<.996;ticket.setAttribute('aria-hidden',String(open<.996));
  if(glide)schedulePaint();
}
function schedulePaint(){
  if(!frame)frame=requestAnimationFrame(paint);
}
function goToStop(index, releaseVelocity = null){
  const to = Math.max(0, Math.min(index, stops.length - 1));
  const from = scrollProgress();
  const distance = Math.abs(to - from);
  if (reduceMotion.matches || distance < .001) {
    glide = null;
    reel.scrollTop = stops[to].offsetTop;
    reel.classList.remove('controlled');
  } else {
    reel.classList.add('controlled');
    const duration = releaseVelocity === null
      ? 850 + 180 * Math.min(1, distance)
      : 320 + 330 * Math.min(1, distance);
    const slope = releaseVelocity === null ? 0
      : Math.min(2.8, Math.max(0, releaseVelocity * duration / (to-from)));
    glide = {from, to, slope, start:performance.now(), duration};
  }
  schedulePaint();
}

reel.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || drag) return;
  suppressClick = false;
  reel.classList.add('controlled');
  const height = reel.getBoundingClientRect().height;
  const start = scrollProgress(height);
  drag = {id:event.pointerId, y:event.clientY, lastY:event.clientY, time:event.timeStamp,
    velocity:0, height, start, moved:false, interrupted:!!glide};
  glide = null;
});
window.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id) return;
  if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
    releaseDrag(event);
    return;
  }
  const delta = drag.y - event.clientY;
  if (!drag.moved) {
    if (Math.abs(delta) < 3) return;
    drag.moved = true;
    reel.setPointerCapture(event.pointerId);
    reel.classList.add('dragging');
  }
  const elapsed = Math.max(1, event.timeStamp - drag.time);
  const sample = (drag.lastY - event.clientY) / elapsed;
  const weight = 1 - Math.exp(-elapsed / 32);
  drag.velocity += (sample - drag.velocity) * weight;
  drag.lastY = event.clientY;
  drag.time = event.timeStamp;
  reel.scrollTop = drag.start * drag.height + delta;
  schedulePaint();
});
function releaseDrag(event) {
  if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
  const {id, start, moved, interrupted, height, velocity, time} = drag;
  drag = null;
  schedulePaint();
  reel.classList.remove('dragging');
  if (reel.hasPointerCapture(id)) reel.releasePointerCapture(id);
  const current = scrollProgress();
  const travel = current - start;
  const coast = velocity * Math.exp(-Math.max(0,event.timeStamp-time)/85);
  const flick = Math.abs(travel)*height >= 10 && Math.abs(coast) >= .17;
  let stop = Math.round(current);
  if (moved && event.type === 'pointerup' && (flick || Math.abs(travel)*height >= Math.min(36,.07*height))) {
    const direction = flick ? coast : travel;
    stop = direction > 0 ? Math.ceil(current - .001) : Math.floor(current + .001);
  }
  suppressClick = moved;
  if (moved || interrupted) goToStop(stop, coast/height);
  else reel.classList.remove('controlled');
}
window.addEventListener('pointerup', releaseDrag);
window.addEventListener('pointercancel', releaseDrag);
window.addEventListener('blur', releaseDrag);
reel.addEventListener('lostpointercapture', event => {
  if (drag?.moved && !event.buttons && !reel.hasPointerCapture(event.pointerId)) releaseDrag(event);
});
reel.addEventListener('click', event => {
  if (!suppressClick || event.detail === 0) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  suppressClick = false;
}, true);
reel.addEventListener('dragstart', event => event.preventDefault());
// Mouse wheels and high-resolution trackpads often send a long burst, including
// an inertial tail. Commit once per gesture and use the same glide as a finger release.
let wheelTime=-Infinity, wheelDistance=0, wheelDirection=0, wheelCommitted=false;
reel.addEventListener('wheel', event => {
  if(event.ctrlKey || Math.abs(event.deltaX)>Math.abs(event.deltaY) || !event.deltaY)return;
  event.preventDefault();
  if(drag)return;
  const now=event.timeStamp, direction=Math.sign(event.deltaY);
  if(now-wheelTime>190 || direction!==wheelDirection){
    wheelDistance=0; wheelCommitted=false;
  }
  wheelTime=now; wheelDirection=direction;
  const height=reel.getBoundingClientRect().height;
  const unit=event.deltaMode===1 ? 16 : event.deltaMode===2 ? height : 1;
  wheelDistance+=Math.abs(event.deltaY)*unit;
  if(wheelCommitted || wheelDistance<10)return;
  wheelCommitted=true;
  const current=scrollProgress();
  if(glide && direction===Math.sign(glide.to-current))return;
  const next=direction>0 ? Math.floor(current+.001)+1 : Math.ceil(current-.001)-1;
  goToStop(next, direction*.65/height);
},{passive:false});

hint.addEventListener('click', () => goToStop(1));
document.addEventListener('keydown', event => {
  if (reel.inert || event.altKey || event.ctrlKey || event.metaKey) return;
  if (document.activeElement?.tagName === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')) return;
  const current = Math.round(reel.scrollTop / reel.clientHeight);
  const targets = {ArrowDown:current+1, PageDown:current+1, ArrowUp:current-1, PageUp:current-1, Home:0, End:stops.length-1};
  if (!(event.key in targets)) return;
  event.preventDefault();
  goToStop(targets[event.key]);
});
reel.addEventListener('scroll', schedulePaint, {passive:true});
for (const disk of disks) {
  disk.firstElementChild.addEventListener('load', () => { if (!motion) schedulePaint(); });
}
window.addEventListener('resize', schedulePaint);
for(const mq of [desktopGallery,reduceMotion]){
  if(mq.addEventListener)mq.addEventListener('change',schedulePaint);
  else mq.addListener(schedulePaint);
}
diskImage(0);
window.galleryReady=true;
startScene();
schedulePaint();
