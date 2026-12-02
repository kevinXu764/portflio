// The gallery stays mounted under the reader, including its camera and scroll position.
const readerLayer=document.getElementById('reader-layer');
let readerFrame=null, reading='', closingTimer=0, returnSlug='';
const findWork=slug=>works.find(work=>work.slug===slug);

function placeDisk(slug){
  const card=document.getElementById('disk-'+slug);
  if(!card)return;
  glide=null;
  reel.classList.remove('controlled');
  reel.scrollTop=card.offsetTop;
  if(frame)cancelAnimationFrame(frame);
  paint(performance.now());
}
function showReader(work){
  clearTimeout(closingTimer);
  readerLayer.classList.remove('leaving');
  placeDisk(work.slug);
  reel.inert=true;
  readerLayer.hidden=false;
  if(reading===work.slug && readerFrame)return;
  reading=work.slug;
  const iframe=document.createElement('iframe');
  iframe.title=work.title+'作品详情';
  iframe.src='reader.html?work='+encodeURIComponent(work.slug);
  readerLayer.replaceChildren(iframe);
  readerFrame=iframe;
  iframe.focus({preventScroll:true});
  document.title=work.title+' · MY WORK';
}
function hideReader(slug){
  placeDisk(slug);
  if(!readerFrame)return;
  reading='';
  readerLayer.classList.add('leaving');
  clearTimeout(closingTimer);
  closingTimer=setTimeout(()=>{
    readerLayer.hidden=true;
    readerLayer.replaceChildren();
    readerLayer.classList.remove('leaving');
    readerFrame=null;
    reel.inert=false;
    document.title='MY WORK';
    document.querySelector('#disk-'+slug+' .read-work')?.focus({preventScroll:true});
  },reduceMotion.matches?0:165);
}
function syncRoute(){
  const hash=location.hash;
  const work=findWork(hash.replace(/^#work-/,''));
  if(work){showReader(work);return;}
  const slug=returnSlug || hash.replace(/^#disk-/,'') || reading;
  returnSlug='';
  if(findWork(slug)){
    if(hash!=='#disk-'+slug)history.replaceState(null,'','#disk-'+slug);
    hideReader(slug);
  }
}
function openWork(slug){
  const work=findWork(slug);
  if(!work)return;
  if(!reading){
    history.replaceState(null,'','#disk-'+slug);
    history.pushState({fromGallery:true},'','#work-'+slug);
  }else history.replaceState(history.state,'','#work-'+slug);
  showReader(work);
}
reel.addEventListener('click',event=>{
  const link=event.target.closest('.read-work,.disk-hit');
  if(!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
  event.preventDefault();
  openWork(link.closest('.card').id.slice(5));
});
window.addEventListener('message',event=>{
  const data=event.data;
  if(!readerFrame || event.source!==readerFrame.contentWindow || data?.channel!=='portfolio-reader' || !findWork(data.slug))return;
  if(data.action==='open')openWork(data.slug);
  if(data.action==='return' && data.slug===reading){
    returnSlug=reading;
    if(history.state?.fromGallery)history.back();
    else{history.replaceState(null,'','#disk-'+reading);syncRoute();}
  }
});
window.addEventListener('hashchange',syncRoute);
syncRoute();
