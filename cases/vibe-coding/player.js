function mountVibePlayer(host, signal) {
  const scroller = host.closest('.detail-view');
  const pad = n => String(n).padStart(2, '0');
  host.className = 'vibe';
  host.innerHTML = `
    <dialog class="vc-dialog" aria-labelledby="vc-title">
      <header><h2 id="vc-title"></h2><button class="vc-close" aria-label="关闭提示词" autofocus>×</button></header>
      <div class="vc-text" tabindex="0"></div>
      <footer><button class="vc-copy" aria-live="polite">复制完整提示词</button></footer>
    </dialog>`;
  const dialog = host.querySelector('dialog');
  const text = dialog.querySelector('.vc-text');
  const copy = dialog.querySelector('.vc-copy');
  let active = null, resume = false, resetTimer, prompt;

  function openPrompt(clip) {
    prompt = clip.body;
    resume = active && !active.paused;
    active?.pause();
    dialog.querySelector('h2').textContent = clip.name + '　/　提示词';
    text.replaceChildren();
    for (const chunk of prompt.split(/\n+/)) {
      const heading = chunk.startsWith('【');
      const line = document.createElement(heading ? 'h3' : 'p');
      line.textContent = heading ? chunk.slice(1, -1) : chunk;
      text.append(line);
    }
    copy.textContent = '复制完整提示词';
    if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
    text.scrollTop = 0;
  }

  dialog.querySelector('.vc-close').onclick = () => dialog.close?dialog.close():dialog.removeAttribute('open');
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close?dialog.close():dialog.removeAttribute('open');
  };
  dialog.addEventListener('close', () => {
    if (resume && active && !signal.aborted && !document.hidden) active.play().catch(() => {});
  });
  copy.onclick = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(prompt);
      ok = true;
    } catch {
      const field = document.createElement('textarea');
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      field.value = prompt;
      dialog.append(field);
      field.select();
      try { ok = document.execCommand('copy'); } catch {}
      field.remove();
      copy.focus({preventScroll:true});
    }
    if (signal.aborted) return;
    copy.textContent = ok ? '已复制 ✓' : '请手动选择复制';
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => copy.textContent = '复制完整提示词', 1700);
  };

  const videos = vibeClips.map((clip, i) => {
    const section = document.createElement('section');
    section.className = 'vc-stage';
    section.innerHTML = `
      <div class="vc-frame">
        <header class="vc-heading">
          <span class="vc-count">${pad(i + 1)} / ${pad(vibeClips.length)}</span>
          <h2></h2><span class="vc-cn"></span>
          <button class="vc-prompt" aria-haspopup="dialog">查看提示词 ↗</button>
        </header>
        <video controls muted loop playsinline preload="none"></video>
        <div class="vc-caption">
          <button class="vc-retry" hidden>重新加载</button>
          <span>${i === vibeClips.length - 1 ? '切换作品 ↓' : '向下滚动 ↓'}</span>
        </div>
      </div>`;
    section.querySelector('h2').textContent = clip.name;
    section.querySelector('.vc-cn').textContent = clip.cn;
    section.querySelector('.vc-prompt').onclick = () => openPrompt(clip);
    const video = section.querySelector('video');
    video.setAttribute('aria-label', clip.cn + '演示视频');
    video.poster='delivery/'+clip.key+'.webp';
    const retry=section.querySelector('.vc-retry');
    let timer,position=0;
    function loadClip(play){
      clearTimeout(timer);
      position=video.currentTime||position;
      retry.hidden=true;
      video.src='cases/vibe-coding/'+clip.key+'.mp4';
      if(play)video.play().catch(()=>{});
    }
    function stalled(){
      clearTimeout(timer);
      if(active===video)timer=setTimeout(()=>{if(active===video&&video.readyState<3)retry.hidden=false},10000);
    }
    video.addEventListener('loadedmetadata',()=>{if(position>0){video.currentTime=position;position=0}});
    video.addEventListener('waiting',stalled);
    video.addEventListener('loadstart',stalled);
    video.addEventListener('error',()=>{if(!signal.aborted)retry.hidden=false});
    video.addEventListener('canplay',()=>{clearTimeout(timer);retry.hidden=true});
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    retry.onclick=()=>loadClip(true);
    window.addEventListener('online',()=>{if(!signal.aborted && active===video && !retry.hidden)loadClip(true)},{signal});
    loadClip(false);
    video.addEventListener('play', () => {
      if (video.paused || signal.aborted) return;
      if (dialog.open || document.hidden) {
        video.pause();
        return;
      }
      if (active !== video) {
        active?.pause();
        active = video;
      }
    });
    host.append(section);
    return video;
  });

  // Small wheel deltas can snap straight back to the current full-height section.
  // Group trackpad inertia into the same gesture and leave touch scrolling native.
  let lastWheel = -Infinity, direction = 0, travel = 0, moved = false;
  scroller.addEventListener('wheel', event => {
    if (event.ctrlKey || dialog.open || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        || getComputedStyle(scroller).scrollSnapType !== 'y mandatory') return;
    event.preventDefault();
    const sign = Math.sign(event.deltaY);
    if (sign !== direction || event.timeStamp - lastWheel > 170) {
      moved = false;
      travel = 0;
    }
    lastWheel = event.timeStamp;
    direction = sign;
    travel += Math.abs(event.deltaY) * (event.deltaMode ? 16 : 1);
    if (moved || travel < 8) return;
    moved = true;
    // Include the shared navigation as the final stop, even when shorter than a video.
    const end = scroller.scrollHeight - scroller.clientHeight;
    const stops = videos.map(video => video.closest('.vc-stage').getBoundingClientRect().top
      - scroller.getBoundingClientRect().top + scroller.scrollTop
      - scroller.querySelector('.toolbar-space').offsetHeight);
    stops.push(end);
    const top = sign > 0 ? stops.find(y => y > scroller.scrollTop + 2)
                         : stops.reverse().find(y => y < scroller.scrollTop - 2);
    if (top !== undefined) {
      scroller.scrollTo({
        top:Math.max(0, top),
        behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
      });
    }
  }, {passive:false, signal});

  // Only the video nearest the center plays.
  let frame = 0;
  function update() {
    frame = 0;
    if (dialog.open || document.hidden) return;
    const rect = scroller.getBoundingClientRect();
    const toolbar = scroller.querySelector('.toolbar-space').offsetHeight;
    const center = rect.top + (rect.height + toolbar) / 2;
    let distance = Infinity, next;
    for (const video of videos) {
      const box = video.getBoundingClientRect();
      const delta = Math.abs(box.top + box.height / 2 - center);
      if (delta < distance) {
        next = video;
        distance = delta;
      }
    }
    if (scroller.scrollTop <= 1) next = videos[0];
    else if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) next = videos[videos.length-1];
    if (next === active) return;
    active?.pause();
    active = next;
    active.play().catch(() => {});
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  scroller.addEventListener('scroll', schedule, {passive:true, signal});
  window.addEventListener('resize', schedule, {signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active && !active.paused) {
      active.pause();
      active = null;
    } else schedule();
  }, {signal});
  signal.addEventListener('abort', () => {
    clearTimeout(resetTimer);
    cancelAnimationFrame(frame);
    dialog.close?dialog.close():dialog.removeAttribute('open');
    for (const video of videos) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }, {once:true});
  schedule();
}
