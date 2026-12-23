// The reader is a component in the gallery document, never a second browsing context.
const readerLayer=document.getElementById('reader-layer'), readerRoot=readerLayer.attachShadow({mode:'open'});
const readerCSS=document.createElement('link');readerCSS.rel='stylesheet';readerCSS.href='reader-component.css?v=load3';readerCSS.onerror=window.openBasic;readerRoot.append(readerCSS);
const vibeCSS=document.createElement('link');
vibeCSS.rel='stylesheet';
vibeCSS.href='cases/vibe-coding/player.css?v=simple6';
vibeCSS.onerror=window.openBasic;readerRoot.append(vibeCSS);
const readerBody=document.createElement('div');readerBody.className='reader-page';readerRoot.append(readerBody);
const findWork=slug=>works.find(w=>w.slug===slug);let reading='',disposeReader=null,closingTimer=0,requestedReturn='';
function placeDisk(slug){const card=document.getElementById('disk-'+slug);if(!card)return;glide=null;reel.classList.remove('controlled');reel.scrollTop=card.offsetTop;if(frame)cancelAnimationFrame(frame);paint(performance.now())}
function showReader(work){clearTimeout(closingTimer);readerLayer.classList.remove('leaving');if(reading===work.slug&&!readerLayer.hidden)return;disposeReader?.();reading=work.slug;placeDisk(reading);reel.inert=true;readerLayer.hidden=false;readerBody.replaceChildren(document.getElementById('reader-template').content.cloneNode(true));try{disposeReader=mountPortfolioReader(readerBody,work.slug,{open:openWork,back:returnToDisk,preview:(link)=>portfolioViewer?.open(link.href,link.querySelector('img')?.alt||'',link)});}catch(err){window.openBasic();return}document.title=work.title+' · MY WORK';readerBody.querySelector('#back-to-gallery').focus({preventScroll:true});}
function hideReader(slug){if(slug)placeDisk(slug);if(!reading)return;reading='';readerLayer.classList.add('leaving');clearTimeout(closingTimer);closingTimer=setTimeout(()=>{disposeReader?.();disposeReader=null;readerBody.replaceChildren();readerLayer.hidden=true;readerLayer.classList.remove('leaving');reel.inert=false;document.title='MY WORK';document.querySelector('#disk-'+slug+' .read-work')?.focus({preventScroll:true})},reduceMotion.matches?0:165)}
function openWork(slug){if(!findWork(slug))return;if(!reading){history.replaceState(null,'','#disk-'+slug);history.pushState({portfolioEntry:true},'','#work-'+slug)}else{history.replaceState(history.state,'','#work-'+slug)}showReader(findWork(slug))}
function returnToDisk(){if(!reading)return;const slug=reading;if(history.state?.portfolioEntry){requestedReturn=slug;history.back()}else{history.replaceState(null,'','#disk-'+slug);hideReader(slug)}}
function syncRoute(){let hash=location.hash;if(requestedReturn){const dest=requestedReturn;requestedReturn='';history.replaceState(null,'','#disk-'+dest);hash=location.hash}if(hash.startsWith('#work-')){const work=findWork(hash.slice(6));if(work){showReader(work);return}}const dest=hash.startsWith('#disk-')&&findWork(hash.slice(6))?hash.slice(6):reading;hideReader(dest)}
reel.addEventListener('click',e=>{const a=e.target.closest('.read-work,.disk-hit');if(!a||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();openWork(a.closest('.card').id.slice(5))});window.addEventListener('hashchange',syncRoute);window.addEventListener('popstate',syncRoute);syncRoute();

if(!window.galleryReady||!window.ResizeObserver||!window.IntersectionObserver||
   !window.AbortController||!Element.prototype.replaceChildren||
   (window.CSS&&!CSS.supports('container-type','size')))window.openBasic();
else window.readerReady=true;
