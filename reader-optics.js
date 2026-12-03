const portfolioLens={radial:.056,zoom:1.047};
// Use the same inverse radial sampling as the gallery at full gallery strength.
// The existing detail bundle sets feDisplacementMap.scale to round(width * .16).
(() => {
  const glass=document.querySelector('.reader-glass'), image=document.querySelector('#reader-lens feImage');
  let last='';
  function update(){
    const w=glass.clientWidth,h=glass.clientHeight,key=w+':'+h;if(!w||!h||key===last)return;last=key;
    const scale=Math.max(1,Math.round(w*.16));
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=192;
    const ctx=canvas.getContext('2d'),map=ctx.createImageData(192,192);
    for(let y=0;y<192;y++)for(let x=0;x<192;x++){
      const dx=((x+.5)/192-.5)*w,dy=((y+.5)/192-.5)*h;
      const r2=4*(dx*dx+dy*dy)/(w*w+h*h);
      const k=(1+portfolioLens.radial*r2)/portfolioLens.zoom-1;
      const off=(y*192+x)*4;
      map.data[off]=255*(.5+Math.max(-w/2+.5-dx,Math.min(w/2-.5-dx,dx*k))/scale);
      map.data[off+1]=255*(.5+Math.max(-h/2+.5-dy,Math.min(h/2-.5-dy,dy*k))/scale);
      map.data[off+3]=255;
    }
    ctx.putImageData(map,0,0);image.setAttribute('href',canvas.toDataURL());
  }
  new ResizeObserver(update).observe(glass);update();
})();

// Exit links stay operational independently of case-specific click handlers.
window.addEventListener("click",event=>{
  if(event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)return;
  if(!event.target.closest?.("#back-to-gallery,.detail-footer a"))return;
  const slug=new URLSearchParams(location.search).get("work");
  if(!slug || window.parent===window)return;
  event.preventDefault();event.stopPropagation();
  window.parent.postMessage({channel:"portfolio-reader",action:"return",slug},"*");
},true);

// Let the gallery host the modal without resizing or navigating this reader.
if (window.parent !== window && typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype.showModal) {
  let opener;
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-image-preview]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const url = new URL(link.href), base = new URL('cases/', document.baseURI);
    if (url.protocol !== base.protocol || url.host !== base.host || !url.pathname.startsWith(base.pathname) || !/\.(?:png|webp|jpe?g|avif|gif)$/i.test(url.pathname)) return;
    opener = link; event.preventDefault(); event.stopPropagation();
    window.parent.postMessage({channel:'portfolio-lightbox', src:url.href, alt:link.querySelector('img')?.alt || ''}, location.origin === 'null' ? '*' : location.origin);
  }, true);
  window.addEventListener('message', e => {
    if (e.source === window.parent && e.origin === location.origin && e.data?.channel === 'portfolio-lightbox-closed') {opener?.focus({preventScroll:true}); opener = null;}
  });
}
