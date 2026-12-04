(() => {
  // branch3-lightbox.652y2o/updated/media.js
  var escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  var previewPath = (src) => src.replace(/\/([^/]+)\.[^.]+$/, "/previews/$1.webp");
  var tracked = /* @__PURE__ */ new WeakMap();
  var queued = /* @__PURE__ */ new WeakSet();
  var jobs = [];
  var active = 0;
  var idlePending = false;
  var nearObserver;
  function nearby(img) {
    const box = img.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > -320 && box.top < innerHeight + 320;
  }
  function schedule() {
    if (idlePending || active >= 2 || !jobs.length) return;
    idlePending = true;
    const run = () => {
      idlePending = false;
      while (active < 2 && jobs.length) {
        const img = jobs.shift();
        queued.delete(img);
        if (!nearby(img)) continue;
        active++;
        upgrade(img).finally(() => {
          active--;
          schedule();
        });
      }
    };
    if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 1200 });
    else setTimeout(run, 180);
  }
  function enqueue(img) {
    if (!img.dataset.fullSrc || img.dataset.imageResolution === "full" || queued.has(img) || !nearby(img)) return;
    queued.add(img);
    jobs.push(img);
    schedule();
  }
  async function upgrade(img, priority = "low") {
    const state = tracked.get(img);
    if (!state || state.upgrading || img.dataset.imageResolution === "full") return;
    state.upgrading = true;
    const full = new Image();
    full.decoding = "async";
    full.fetchPriority = priority;
    let timer;
    try {
      const loaded = new Promise((resolve, reject) => {
        full.onload = resolve;
        full.onerror = reject;
        full.src = img.dataset.fullSrc;
      });
      await Promise.race([loaded, new Promise((_, reject) => {
        timer = setTimeout(reject, 15e3);
      })]);
      if (full.decode) await full.decode();
      img.src = img.dataset.fullSrc;
      img.dataset.imageResolution = "full";
      state.finish("ready");
      nearObserver?.unobserve(img);
    } catch {
      if (!img.naturalWidth) state.finish("error");
    } finally {
      clearTimeout(timer);
      full.onload = full.onerror = null;
      state.upgrading = false;
    }
  }
  function track(img) {
    if (tracked.has(img)) return tracked.get(img).ready;
    const link = img.closest(".media-image");
    let resolveReady, settled = false;
    const ready = new Promise((resolve) => {
      resolveReady = resolve;
    });
    const finish = (status) => {
      if (link) {
        link.dataset.imageState = status;
        link.removeAttribute("aria-busy");
        if (status === "error") link.querySelector(".media-label").textContent = "\u56FE\u7247\u672A\u80FD\u8F7D\u5165";
      }
      if (!settled) {
        settled = true;
        resolveReady(status);
      }
    };
    const state = { ready, finish, upgrading: false };
    tracked.set(img, state);
    const loaded = async () => {
      if (!img.naturalWidth) return failed();
      if (img.decode) await img.decode().catch(() => {
      });
      finish("ready");
      enqueue(img);
    };
    const failed = () => {
      if (img.dataset.imageResolution === "full" || !img.dataset.fullSrc) return finish("error");
      upgrade(img, "high");
    };
    img.addEventListener("load", loaded);
    img.addEventListener("error", failed);
    if (img.complete) img.naturalWidth ? loaded() : failed();
    if ("IntersectionObserver" in window) {
      nearObserver || (nearObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (entry.isIntersecting && entry.target.complete && entry.target.naturalWidth) enqueue(entry.target);
      }), { rootMargin: "320px" }));
      nearObserver.observe(img);
    }
    return ready;
  }
  function watchMedia(root) {
    const scan = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches("img[data-full-src]")) track(node);
      node.querySelectorAll("img[data-full-src]").forEach(track);
    };
    scan(root);
    new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach(scan))).observe(root, { childList: true, subtree: true });
  }
  function setupImagePreview(root) {
    const dialog = document.createElement("dialog");
    dialog.className = "image-preview";
    dialog.setAttribute("aria-label", "\u56FE\u7247\u9884\u89C8");
    dialog.setAttribute("aria-description", "\u53CC\u51FB\u6216\u53CC\u6307\u7F29\u653E\u56FE\u7247\uFF0C\u653E\u5927\u540E\u62D6\u52A8\u67E5\u770B\u3002\u4E5F\u53EF\u4F7F\u7528\u52A0\u51CF\u952E\u7F29\u653E\u3001\u65B9\u5411\u952E\u79FB\u52A8\u30010 \u952E\u590D\u4F4D\uFF0CEscape \u5173\u95ED\u3002");
    dialog.innerHTML = '<button class="image-preview-close" type="button" aria-label="\u5173\u95ED\u56FE\u7247\u9884\u89C8">\xD7</button><div class="image-preview-content"></div>';
    document.body.append(dialog);
    watchMedia(dialog);
    const content = dialog.querySelector(".image-preview-content");
    const pointers = /* @__PURE__ */ new Map();
    let trigger, image, scale = 1, offsetX = 0, offsetY = 0, gesture;
    let ignoreClickUntil = 0, lastTap, touchZoomAt = 0;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const point = (event) => ({ x: event.clientX, y: event.clientY });
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const center = () => {
      const box = content.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    };
    const render = () => {
      if (!image) return;
      const box = content.getBoundingClientRect();
      const fit = image.naturalWidth ? Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight) : 0;
      const maxX = Math.max(0, (image.naturalWidth * fit * scale - box.width) / 2);
      const maxY = Math.max(0, (image.naturalHeight * fit * scale - box.height) / 2);
      offsetX = clamp(offsetX, -maxX, maxX);
      offsetY = clamp(offsetY, -maxY, maxY);
      image.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
      dialog.classList.toggle("is-zoomed", scale > 1);
    };
    const reset = () => {
      pointers.clear();
      gesture = lastTap = void 0;
      ignoreClickUntil = touchZoomAt = 0;
      scale = 1;
      offsetX = offsetY = 0;
      render();
      dialog.classList.remove("is-dragging");
    };
    const clearPreview = () => {
      reset();
      content.replaceChildren();
      image = void 0;
    };
    const close = () => {
      if (!dialog.open) return;
      clearPreview();
      dialog.close();
      trigger?.focus({ preventScroll: true });
    };
    const zoom = (next, at = center()) => {
      const previous = scale, origin = center();
      scale = clamp(next, 1, 8);
      offsetX = at.x - origin.x - (at.x - origin.x - offsetX) * scale / previous;
      offsetY = at.y - origin.y - (at.y - origin.y - offsetY) * scale / previous;
      render();
    };
    const beginGesture = () => {
      const points = [...pointers.values()];
      if (!points.length) {
        gesture = void 0;
        return;
      }
      const mid = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0];
      gesture = { mid, distance: points.length > 1 ? distance(points[0], points[1]) : 0, scale, x: offsetX, y: offsetY, moved: points.length > 1 };
    };
    const open = (src, alt = "", opener) => {
      if (typeof dialog.showModal !== "function" || dialog.open) return false;
      trigger = opener;
      content.innerHTML = `<div class="image-preview-figure media-image" data-image-state="loading" aria-busy="true"><img src="${escape(previewPath(src))}" data-full-src="${escape(src)}" data-image-resolution="preview" alt="${escape(alt)}" draggable="false"><span class="media-status" aria-hidden="true"><span class="media-spinner"></span><span class="media-label">\u56FE\u7247\u52A0\u8F7D\u4E2D</span></span></div>`;
      image = content.querySelector("img");
      ignoreClickUntil = touchZoomAt = 0;
      reset();
      dialog.showModal();
      render();
      image.addEventListener("load", render);
      track(image);
      upgrade(image, "high");
      return true;
    };
    root?.addEventListener("click", (event) => {
      const link = event.target.closest("[data-image-preview]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (open(link.href, link.querySelector("img")?.alt, link)) event.preventDefault();
    });
    dialog.addEventListener("wheel", (event) => {
      if (!dialog.open || event.target.closest("button")) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? content.clientHeight : 1);
      zoom(scale * Math.exp(-delta * 2e-3), point(event));
    }, { passive: false });
    content.addEventListener("pointerdown", (event) => {
      if (!image || event.button !== 0) return;
      if (!pointers.size) ignoreClickUntil = 0;
      pointers.set(event.pointerId, point(event));
      event.target.setPointerCapture(event.pointerId);
      beginGesture();
      if (scale > 1) dialog.classList.add("is-dragging");
    });
    content.addEventListener("pointermove", (event) => {
      if (!gesture || !pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, point(event));
      const points = [...pointers.values()], origin = center();
      const mid = points.length > 1 ? { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 } : points[0];
      if (points.length > 1 && gesture.distance) {
        scale = clamp(gesture.scale * distance(points[0], points[1]) / gesture.distance, 1, 8);
        offsetX = mid.x - origin.x - (gesture.mid.x - origin.x - gesture.x) * scale / gesture.scale;
        offsetY = mid.y - origin.y - (gesture.mid.y - origin.y - gesture.y) * scale / gesture.scale;
      } else if (scale > 1) {
        offsetX = gesture.x + mid.x - gesture.mid.x;
        offsetY = gesture.y + mid.y - gesture.mid.y;
      }
      gesture.moved || (gesture.moved = distance(mid, gesture.mid) > 5);
      if (gesture.moved) ignoreClickUntil = performance.now() + 500;
      render();
    });
    const endGesture = (event) => {
      if (!pointers.has(event.pointerId)) return;
      const moved = gesture?.moved;
      pointers.delete(event.pointerId);
      if (moved || event.type !== "pointerup") {
        ignoreClickUntil = performance.now() + 500;
        lastTap = void 0;
      } else if (event.pointerType === "touch" && !pointers.size) {
        const now = performance.now(), at = point(event);
        if (lastTap && now - lastTap.time < 320 && distance(at, lastTap.at) < 24) {
          zoom(scale > 1 ? 1 : 2.5, at);
          touchZoomAt = now;
          ignoreClickUntil = now + 500;
          lastTap = void 0;
        } else lastTap = { time: now, at };
      }
      beginGesture();
      if (!pointers.size) dialog.classList.remove("is-dragging");
    };
    content.addEventListener("pointerup", endGesture);
    content.addEventListener("pointercancel", endGesture);
    content.addEventListener("lostpointercapture", endGesture);
    content.addEventListener("dblclick", (event) => {
      event.preventDefault();
      if (touchZoomAt && performance.now() - touchZoomAt < 500) return;
      zoom(scale > 1 ? 1 : 2.5, point(event));
    });
    dialog.addEventListener("pointerdown", (event) => {
      if (!content.contains(event.target)) ignoreClickUntil = 0;
    }, true);
    dialog.querySelector("button").addEventListener("click", close);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      close();
    });
    dialog.addEventListener("click", (event) => {
      if (performance.now() < ignoreClickUntil && !event.target.closest("button")) {
        event.preventDefault();
        return;
      }
      if (event.target === dialog || event.target.classList.contains("image-preview-content") || event.target.classList.contains("image-preview-figure")) close();
      if (event.target instanceof HTMLImageElement && event.target.naturalWidth) {
        const img = event.target, box = img.getBoundingClientRect();
        const fit = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
        const left = box.left + (box.width - img.naturalWidth * fit) / 2;
        const top = box.top + (box.height - img.naturalHeight * fit) / 2;
        if (event.clientX < left || event.clientX > left + img.naturalWidth * fit || event.clientY < top || event.clientY > top + img.naturalHeight * fit) close();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (!dialog.open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === "+" || event.key === "=") {
          event.preventDefault();
          zoom(scale * 1.5);
        } else if (event.key === "-") {
          event.preventDefault();
          zoom(scale / 1.5);
        } else if (event.key === "0") {
          event.preventDefault();
          reset();
        } else if (scale > 1 && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
          event.preventDefault();
          offsetX += event.key === "ArrowLeft" ? 60 : event.key === "ArrowRight" ? -60 : 0;
          offsetY += event.key === "ArrowUp" ? 60 : event.key === "ArrowDown" ? -60 : 0;
          render();
        }
      }
    }, true);
    dialog.addEventListener("close", () => {
      if (!dialog.open) {
        clearPreview();
        trigger?.focus({ preventScroll: true });
      }
    });
    window.addEventListener("resize", () => {
      if (dialog.open) {
        reset();
        render();
      }
    });
    window.addEventListener("hashchange", close);
    return { open, close, dialog };
  }

  window.portfolioViewer=typeof HTMLDialogElement!=='undefined'&&HTMLDialogElement.prototype.showModal?setupImagePreview(null):null;
})();
function mountPortfolioReader(page,slug,actions){
 const life=new AbortController(),observers=[],frames=new Set();let dead=false;
 function watch(Type,cb,opts){const ob=new Type((...args)=>{if(!dead)cb(...args)},opts);observers.push(ob);return ob}
 const resizeWatch=(cb)=>watch(ResizeObserver,cb),mutationWatch=(cb)=>watch(MutationObserver,cb),intersectionWatch=(cb,opts)=>watch(IntersectionObserver,cb,opts);
 function nextFrame(fn){const id=requestAnimationFrame(t=>{frames.delete(id);if(!dead)fn(t)});frames.add(id);return id}
  // deployments/my-work/releases/v12/media.js
  var escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  var previewPath = (src) => src.replace(/\/([^/]+)\.[^.]+$/, "/previews/$1.webp");
  var tracked = /* @__PURE__ */ new WeakMap();
  var queued = /* @__PURE__ */ new WeakSet();
  var jobs = [];
  var active = 0;
  var idlePending = false;
  var nearObserver;
  function imageLink({ src, displaySrc = src, alt, width, height, className, eager = false }) {
    return `<a class="${className} media-image" href="${escape(src)}" data-image-preview aria-haspopup="dialog" data-image-state="loading" aria-busy="true" aria-label="\u67E5\u770B\u5927\u56FE\uFF1A${escape(alt)}"><img src="${escape(previewPath(displaySrc))}" data-full-src="${escape(displaySrc)}" data-image-resolution="preview" width="${width}" height="${height}" alt="${escape(alt)}" loading="${eager ? "eager" : "lazy"}" decoding="async"><span class="media-status" aria-hidden="true"><span class="media-spinner"></span><span class="media-label">\u56FE\u7247\u52A0\u8F7D\u4E2D</span></span></a>`;
  }
  function nearby(img) {
    const box = img.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.bottom > -320 && box.top < innerHeight + 320;
  }
  function schedule() {
    if (dead || idlePending || active >= 2 || !jobs.length) return;
    idlePending = true;
    const run = () => {
      idlePending = false;
      while (active < 2 && jobs.length) {
        const img = jobs.shift();
        queued.delete(img);
        if (!nearby(img)) continue;
        active++;
        upgrade(img).finally(() => {
          active--;
          schedule();
        });
      }
    };
    if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 1200 });
    else setTimeout(run, 180);
  }
  function enqueue(img) {
    if (dead || !img.dataset.fullSrc || img.dataset.imageResolution === "full" || queued.has(img) || !nearby(img)) return;
    queued.add(img);
    jobs.push(img);
    schedule();
  }
  async function upgrade(img, priority = "low") {
    const state = tracked.get(img);
    if (!state || state.upgrading || img.dataset.imageResolution === "full") return;
    state.upgrading = true;
    const full = new Image();
    full.decoding = "async";
    full.fetchPriority = priority;
    let timer;
    try {
      const loaded = new Promise((resolve, reject) => {
        full.onload = resolve;
        full.onerror = reject;
        full.src = img.dataset.fullSrc;
      });
      await Promise.race([loaded, new Promise((_, reject) => {
        timer = setTimeout(reject, 15e3);
      })]);
      if (full.decode) await full.decode();
      img.src = img.dataset.fullSrc;
      img.dataset.imageResolution = "full";
      state.finish("ready");
      nearObserver?.unobserve(img);
    } catch {
      if (!img.naturalWidth) state.finish("error");
    } finally {
      clearTimeout(timer);
      full.onload = full.onerror = null;
      state.upgrading = false;
    }
  }
  function track(img) {
    if (dead) return;
    if (tracked.has(img)) return tracked.get(img).ready;
    const link = img.closest(".media-image");
    let resolveReady, settled = false;
    const ready = new Promise((resolve) => {
      resolveReady = resolve;
    });
    const finish = (status) => {
      if (link) {
        link.dataset.imageState = status;
        link.removeAttribute("aria-busy");
        if (status === "error") link.querySelector(".media-label").textContent = "\u56FE\u7247\u672A\u80FD\u8F7D\u5165";
      }
      if (!settled) {
        settled = true;
        resolveReady(status);
      }
    };
    const state = { ready, finish, upgrading: false };
    tracked.set(img, state);
    const loaded = async () => {
      if (!img.naturalWidth) return failed();
      if (img.decode) await img.decode().catch(() => {
      });
      finish("ready");
      enqueue(img);
    };
    const failed = () => {
      if (img.dataset.imageResolution === "full" || !img.dataset.fullSrc) return finish("error");
      upgrade(img, "high");
    };
    img.addEventListener("load", loaded);
    img.addEventListener("error", failed);
    if (img.complete) img.naturalWidth ? loaded() : failed();
    if ("IntersectionObserver" in window) {
      nearObserver || (nearObserver = intersectionWatch((entries) => entries.forEach((entry) => {
        if (entry.isIntersecting && entry.target.complete && entry.target.naturalWidth) enqueue(entry.target);
      }), { rootMargin: "320px" }));
      nearObserver.observe(img);
    }
    return ready;
  }
  function watchMedia(root) {
    const scan = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches("img[data-full-src]")) track(node);
      node.querySelectorAll("img[data-full-src]").forEach(track);
    };
    scan(root);
    mutationWatch((records) => records.forEach((record) => record.addedNodes.forEach(scan))).observe(root, { childList: true, subtree: true });
  }
  const showcasePages = {
    "zhuozai-ai": [
        "作品概览",
        "发现角色",
        "创建角色",
        "手机端聊天与收藏",
        "平板视频通话",
        "手机视频通话",
        "桌宠模式",
        "双人剧场",
        "共同记忆",
        "页面展示",
        "页面展示"
    ],
    "yunong": [
        "01 雨浓陪诊",
        "02 三方服务旅程",
        "03 预约与需求",
        "04 自动匹配",
        "05 人工分派",
        "06 接单与任务",
        "07 家属服务进度",
        "08 从记录到轨迹",
        "09 费用结算",
        "10 页面展示"
    ],
    "yanshuju": [
        "01 研数据 · 帮考研学生选学校、比专业",
        "02 半数受访考生曾多次考虑更换报考目标",
        "03 择校的三个任务：明确报考条件、比较专业、了解学位类型",
        "04 从城市、预算或兴趣开始择校",
        "05 以「想去上海」为例，理清城市和专业哪个更重要",
        "06 预览 6 万元学费上限会筛掉哪些专业",
        "07 按院校和院系查找专业，加入对比清单",
        "08 对比三校设计专业的学费、学制和历年复试线",
        "09 查看学费出处，核实费用包含哪些项目",
        "10 用关系图了解学术学位与专业学位的培养差异",
        "11 在手机上查院校、看备考经验、管理备考日程",
        "12 页面展示"
    ]
};
  function displayPages(host, project) {
    host.classList.add("showcase-pages");
    host.innerHTML = showcasePages[project.slug].map((title, index) => {
      const number = String(index + 1).padStart(2, "0");
      const src = "assets/showcase-pages/" + project.slug + "/" + number + ".webp";
      return `<div class="media-image" data-image-state="waiting">
        <img data-src="${src}" alt="${escape(project.title + " · " + title)}"
             width="1200" height="900" decoding="async" loading="${index ? "lazy" : "eager"}">
        <span class="media-status"><span class="media-spinner" aria-hidden="true"></span><span class="media-label">图片加载中</span></span>
      </div>`;
    }).join("");
    const images = [...host.querySelectorAll("img")];
    function load(image) {
      const frame = image.parentElement;
      frame.dataset.imageState = "loading";
      frame.setAttribute("aria-busy", "true");
      image.src = image.dataset.src;
      delete image.dataset.src;
      track(image);
    }
    load(images[0]);
    if (!("IntersectionObserver" in window)) {
      images.slice(1).forEach(load);
      return;
    }
    const observer = intersectionWatch(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        load(entry.target);
        observer.unobserve(entry.target);
      }
    }, {root: scroller, rootMargin: "480px 0px"});
    images.slice(1).forEach(image => observer.observe(image));
  }

  // deployments/my-work/releases/v12/cases/dataviz/case.js
  var datavizProject = {
    number: "04",
    slug: "data-visualization",
    title: "\u6570\u636E\u53EF\u89C6\u5316",
    description: "\u5357\u4EAC\u5386\u53F2\u4EBA\u6587\u3001\u56FD\u8003\u6570\u636E\u3001\u5E7F\u5F69\u74F7\u5668\u3001\u6D1B\u6749\u77F6\u72AF\u7F6A\u4E0E\u8003\u7814\u62E9\u6821\u4E94\u7EC4\u53EF\u89C6\u5316\u4F5C\u54C1\u3002"
  };
  var base4 = "cases/dataviz/media/";
  var sizes = {
    "nanjing-people": [1245, 627],
    "nanjing-events": [1242, 625],
    "nanjing-books": [865, 435],
    "nanjing-relation-detail": [274, 301],
    "civil-full": [3137, 4096],
    "civil-overview": [3010, 1770],
    "civil-trends": [3010, 973],
    "civil-hotspots": [3010, 820],
    "ceramics-overview": [1018, 1138],
    "ceramics-colors": [1836, 1960],
    "ceramics-patterns": [1023, 1703],
    "ceramics-craft": [1830, 855],
    "crime-relations": [1827, 881],
    "crime-map": [1837, 880],
    "crime-demographics": [1832, 821],
    "study-overview": [1074, 630],
    "study-filter": [949, 637],
    "study-compare": [885, 616],
    "study-workflow": [508, 1256]
  };
  var sections = [
    ["nanjing", "01", "\u5357\u4EAC\u5386\u53F2\u4EBA\u6587"],
    ["civil", "02", "\u56FD\u8003\u6570\u636E"],
    ["ceramics", "03", "\u5E7F\u5F69\u74F7\u5668"],
    ["crime", "04", "\u6D1B\u6749\u77F6\u72AF\u7F6A"],
    ["study", "05", "\u8003\u7814\u62E9\u6821"]
  ];
  var picture = (name, alt, caption, className = "", eager = false) => {
    const [width, height] = sizes[name];
    return `<figure class="dv-figure ${className}">${imageLink({
      src: base4 + name + (name === "study-workflow" ? ".svg" : ".webp"),
      alt,
      width,
      height,
      className: "dv-image",
      eager
    })}<figcaption>${caption}</figcaption></figure>`;
  };
  var head3 = (number, label2, title, description, tags) => `
  <header class="dv-section-head"><div class="dv-section-title"><span class="dv-number">${number}</span><div><p class="dv-kicker">${label2}</p><h2>${title}</h2></div></div>
  <div class="dv-section-description"><p>${description}</p><ul class="dv-tags" aria-label="\u56FE\u8868\u4E0E\u5185\u5BB9\u7C7B\u578B">${tags.map((t) => `<li>${t}</li>`).join("")}</ul></div></header>`;
  function renderDatavizCase() {
    return `<div class="dv-case">
    <header class="dv-cover" id="dv-top">
      <div class="dv-cover-copy"><p class="dv-kicker">\u4F5C\u54C1\u9526\u96C6 / DATA VISUALIZATION</p><h1>\u6570\u636E\u53EF\u89C6\u5316</h1>
      <p class="dv-lead">\u6536\u5F55\u5386\u53F2\u4EBA\u6587\u3001\u516C\u5171\u8003\u8BD5\u3001\u4F20\u7EDF\u5DE5\u827A\u4E0E\u57CE\u5E02\u72AF\u7F6A\u7B49\u4E3B\u9898\uFF0C\u5C55\u793A\u5173\u7CFB\u7F51\u7EDC\u3001\u65F6\u95F4\u5E8F\u5217\u3001\u5730\u7406\u5206\u5E03\u4E0E\u591A\u7EF4\u6570\u636E\u6BD4\u8F83\u7684\u8BBE\u8BA1\u3002</p>
      <div class="dv-cover-meta"><span>\u7F51\u9875\u8BBE\u8BA1\u4E0E\u5F00\u53D1</span><span>\u4FE1\u606F\u56FE\u8BBE\u8BA1</span><span>5 \u7EC4\u4F5C\u54C1</span></div>
      <a class="dv-cover-link" href="#dv-nanjing" data-dv-jump="dv-nanjing">\u6D4F\u89C8\u4F5C\u54C1 <span aria-hidden="true">\u2193</span></a></div>
      <div class="dv-cover-art" aria-hidden="true">
        <div class="dv-art-main"><img src="${base4}previews/nanjing-people.webp" width="1245" height="627" alt=""><span>\u5357\u4EAC\u5386\u53F2\u4EBA\u6587 \xB7 \u4EBA\u7269\u5173\u7CFB</span></div>
        <div class="dv-art-bottom"><div class="dv-art-ceramics"><img src="${base4}previews/ceramics-patterns.webp" width="1023" height="1703" alt=""><span>\u5E7F\u5F69\u74F7\u5668 \xB7 \u7EB9\u6837\u5206\u7C7B</span></div><div class="dv-art-civil"><img src="${base4}previews/civil-overview.webp" width="3010" height="1770" alt=""><span>\u56FD\u8003\u6570\u636E \xB7 \u5730\u533A\u5206\u5E03</span></div></div>
      </div>
    </header>

    <nav class="dv-toc" aria-label="\u53EF\u89C6\u5316\u4F5C\u54C1\u76EE\u5F55"><span class="dv-toc-label">\u4F5C\u54C1\u76EE\u5F55</span><div class="dv-toc-links">${sections.map(([id, n, title]) => `<a href="#dv-${id}" data-dv-jump="dv-${id}"><span>${n}</span>${title}</a>`).join("")}</div></nav>

    <section class="dv-section dv-nanjing" id="dv-nanjing" aria-labelledby="dv-nanjing-title">
      ${head3("01", "\u5386\u53F2\u4EBA\u6587 / \u7F51\u9875\u8BBE\u8BA1\u4E0E\u5F00\u53D1", "\u5357\u4EAC\u5386\u53F2\u4EBA\u6587\u53EF\u89C6\u5316", "\u57FA\u4E8E\u5357\u4EAC\u5386\u53F2\u4EBA\u6587\u6570\u636E\uFF0C\u4ECE\u5386\u53F2\u4EBA\u7269\u3001\u5386\u53F2\u4E8B\u4EF6\u4E0E\u5386\u53F2\u53E4\u7C4D\u4E09\u4E2A\u7EF4\u5EA6\u7EC4\u7EC7\u5185\u5BB9\uFF0C\u5E76\u4EE5\u661F\u7A7A\u3001\u5C71\u6C34\u4E0E\u82B1\u6735\u4F5C\u4E3A\u5BF9\u5E94\u7684\u89C6\u89C9\u8868\u8FBE\u3002", ["\u5173\u7CFB\u7F51\u7EDC", "\u65F6\u95F4\u5206\u5E03", "\u7B26\u53F7\u7F16\u7801"])}
      <div class="dv-nanjing-main">${picture("nanjing-people", "\u7E41\u661F\u4E4B\u666F\uFF1A\u5357\u4EAC\u5386\u53F2\u4EBA\u7269\u5173\u7CFB\u53EF\u89C6\u5316\u754C\u9762", "\u7E41\u661F\u4E4B\u666F \xB7 \u91D1\u9675\u5386\u53F2\u4EBA\u7269", "", true)}</div>
      <div class="dv-reading"><div><h3>\u4EBA\u7269\u4E4B\u95F4\u7684\u5173\u7CFB</h3><p>\u4EE5\u661F\u7A7A\u7EC4\u7EC7\u4EBA\u7269\u8282\u70B9\uFF0C\u5C06\u4E0D\u540C\u4EBA\u7269\u7684\u5173\u8054\u5448\u73B0\u5728\u540C\u4E00\u753B\u9762\u4E2D\uFF1B\u56FE\u4F8B\u4E0E\u5C40\u90E8\u653E\u5927\u89C6\u56FE\u8865\u5145\u5173\u7CFB\u7684\u9605\u8BFB\u65B9\u5F0F\u3002</p></div>${picture("nanjing-relation-detail", "\u4EBA\u7269\u8282\u70B9\u4E0E\u8FDE\u63A5\u5173\u7CFB\u7684\u5C40\u90E8\u7EC6\u8282", "\u5173\u7CFB\u7F51\u7EDC\u5C40\u90E8", "dv-detail-figure")}</div>
      <div class="dv-grid dv-grid-two">
        <div>${picture("nanjing-events", "\u5C71\u6C34\u4E4B\u666F\uFF1A\u4EE5\u4E0D\u540C\u5C71\u5F62\u8868\u73B0\u5357\u4EAC\u5386\u53F2\u4E8B\u4EF6\u7684\u65F6\u95F4\u5206\u5E03", "\u5C71\u6C34\u4E4B\u666F \xB7 \u91D1\u9675\u5386\u53F2\u4E8B\u4EF6")}<div class="dv-caption-copy"><h3>\u4E8B\u4EF6\u7684\u65F6\u95F4\u5206\u5E03</h3><p>\u5C06\u4E0D\u540C\u5386\u53F2\u4E8B\u4EF6\u8F6C\u5316\u4E3A\u5C71\u5F62\uFF0C\u6CBF\u65F6\u95F4\u987A\u5E8F\u5C55\u5F00\uFF0C\u5448\u73B0\u4E8B\u4EF6\u5728\u4E0D\u540C\u65F6\u671F\u7684\u5206\u5E03\u3002</p></div></div>
        <div>${picture("nanjing-books", "\u767E\u82B1\u4E4B\u666F\uFF1A\u4EE5\u82B1\u6735\u7B26\u53F7\u8868\u73B0\u5357\u4EAC\u5386\u53F2\u53E4\u7C4D", "\u767E\u82B1\u4E4B\u666F \xB7 \u91D1\u9675\u5386\u53F2\u53E4\u7C4D")}<div class="dv-caption-copy"><h3>\u53E4\u7C4D\u7684\u6570\u91CF\u4E0E\u6D41\u4F20</h3><p>\u4F7F\u7528\u4E0D\u540C\u5F62\u6001\u7684\u82B1\u6735\u7F16\u7801\u53E4\u7C4D\u4FE1\u606F\uFF0C\u901A\u8FC7\u7B26\u53F7\u4E0E\u65F6\u95F4\u4F4D\u7F6E\u5171\u540C\u5448\u73B0\u53E4\u7C4D\u7684\u6570\u91CF\u548C\u6D41\u4F20\u60C5\u51B5\u3002</p></div></div>
      </div>
    </section>

    <section class="dv-section dv-civil" id="dv-civil" aria-labelledby="dv-civil-title">
      ${head3("02", "\u516C\u5171\u8003\u8BD5 / \u4FE1\u606F\u56FE\u8BBE\u8BA1", "\u56FD\u8003\u6570\u636E\u53EF\u89C6\u5316", "\u57FA\u4E8E\u8003\u8BD5\u6570\u636E\u4E0E\u7F51\u7EDC\u4FE1\u606F\u6574\u7406 2024 \u5E74\u56FD\u8003\u76F8\u5173\u5185\u5BB9\uFF0C\u5206\u4E3A\u62A5\u8003\u60C5\u51B5\u3001\u5386\u53F2\u8D8B\u52BF\u548C\u70ED\u70B9\u6307\u6570\u4E09\u4E2A\u677F\u5757\uFF0C\u7ED3\u5408\u5730\u56FE\u3001\u56FE\u8868\u4E0E\u8BCD\u4E91\u8FDB\u884C\u5C55\u793A\u3002", ["\u5730\u7406\u5206\u5E03", "\u8D8B\u52BF\u6BD4\u8F83", "\u70ED\u70B9\u8BCD\u4E91"])}
      <div class="dv-feature-label"><span>01 / \u62A5\u8003\u60C5\u51B5</span><h3>\u5730\u533A\u3001\u5C97\u4F4D\u4E0E\u62A5\u8003\u6570\u91CF</h3><p>\u5730\u56FE\u4E0E\u73AF\u5F62\u67F1\u72B6\u56FE\u7EC4\u5408\u5448\u73B0\u5730\u533A\u5206\u5E03\uFF0C\u914D\u5408\u7ADE\u4E89\u6BD4\u4F8B\u3001\u70ED\u95E8\u5C97\u4F4D\u548C\u5206\u6570\u5206\u5E03\u8FDB\u884C\u6BD4\u8F83\u3002</p></div>
      ${picture("civil-overview", "2024\u5E74\u56FD\u8003\u62A5\u8003\u60C5\u51B5\uFF1A\u5730\u533A\u7ADE\u4E89\u6BD4\u4F8B\u3001\u5C97\u4F4D\u4E0E\u62A5\u8003\u6570\u91CF\u3001\u70ED\u95E8\u5730\u533A\u5C97\u4F4D\u548C\u6210\u7EE9\u5206\u5E03", "2024 \u5E74\u56FD\u8003\u62A5\u8003\u60C5\u51B5\u4E00\u89C8")}
      <div class="dv-feature-label"><span>02 / \u5386\u53F2\u8D8B\u52BF</span><h3>\u62DB\u8003\u89C4\u6A21\u4E0E\u7ED3\u6784\u53D8\u5316</h3><p>\u4EE5\u67F1\u72B6\u56FE\u3001\u6298\u7EBF\u56FE\u548C\u591A\u5E74\u4EFD\u6BD4\u8F83\uFF0C\u5C55\u793A\u62DB\u8003\u4EBA\u6570\u3001\u5B66\u5386\u8981\u6C42\u548C\u4E13\u4E1A\u7ADE\u4E89\u60C5\u51B5\u3002</p></div>
      ${picture("civil-trends", "\u56FD\u8003\u5386\u53F2\u8D8B\u52BF\uFF1A\u62DB\u8003\u5C97\u4F4D\u548C\u4EBA\u6570\u53D8\u5316\u3001\u5B66\u5386\u53D8\u5316\u53CA\u4E13\u4E1A\u7ADE\u4E89\u529B\u6BD4\u8F83", "\u56FD\u8003\u5386\u53F2\u8D8B\u52BF\u53D8\u5316")}
      <div class="dv-feature-label"><span>03 / \u70ED\u70B9\u6307\u6570</span><h3>\u5173\u6CE8\u5EA6\u968F\u65F6\u95F4\u7684\u53D8\u5316</h3><p>\u5C06\u5173\u952E\u8BCD\u641C\u7D22\u6307\u6570\u4E0E\u70ED\u70B9\u8BCD\u4E91\u5E76\u7F6E\uFF0C\u5C55\u793A\u56FD\u8003\u76F8\u5173\u8BDD\u9898\u7684\u70ED\u5EA6\u5206\u5E03\u3002</p></div>
      ${picture("civil-hotspots", "\u56FD\u8003\u70ED\u70B9\u6307\u6570\uFF1A\u5173\u952E\u8BCD\u641C\u7D22\u8D8B\u52BF\u4E0E\u70ED\u70B9\u8BCD\u4E91", "\u56FD\u8003\u70ED\u70B9\u6307\u6570")}
      <details class="dv-original"><summary>\u67E5\u770B\u5B8C\u6574\u4FE1\u606F\u56FE <span aria-hidden="true">\uFF0B</span></summary>${picture("civil-full", "\u56FD\u5BB6\u516C\u52A1\u5458\u8003\u8BD5\u6570\u636E\u53EF\u89C6\u5316\u5B8C\u6574\u4FE1\u606F\u56FE", "\u5B8C\u6574\u4FE1\u606F\u56FE \xB7 \u70B9\u51FB\u53EF\u653E\u5927", "dv-poster")}</details>
    </section>

    <section class="dv-section dv-ceramics" id="dv-ceramics" aria-labelledby="dv-ceramics-title">
      ${head3("03", "\u4F20\u7EDF\u5DE5\u827A / \u7F51\u9875\u8BBE\u8BA1\u4E0E\u5F00\u53D1", "\u5E7F\u5F69\u74F7\u5668\u53EF\u89C6\u5316", "\u57FA\u4E8E\u5E7F\u5DDE\u5F69\u74F7\u76F8\u5173\u6570\u636E\uFF0C\u5BF9\u5668\u5F62\u3001\u56FE\u6848\u7EB9\u6837\u3001\u5236\u4F5C\u6D41\u7A0B\u4E0E\u8272\u5F69\u8FDB\u884C\u53EF\u89C6\u5316\u5C55\u793A\uFF0C\u7EC4\u7EC7\u5E7F\u5F69\u7684\u77E5\u8BC6\u80CC\u666F\u4E0E\u5DE5\u827A\u5185\u5BB9\u3002", ["\u5668\u5F62\u5206\u7C7B", "\u7EB9\u6837\u5C42\u7EA7", "\u8272\u5F69\u6D41\u5411"])}
      <div class="dv-grid dv-ceramics-grid">
        <div class="dv-ceramics-left">${picture("ceramics-overview", "\u5E7F\u5F69\u74F7\u5668\u5668\u5F62\u5206\u7C7B\u3001\u5386\u53F2\u65F6\u95F4\u7EBF\u4E0E\u4F20\u627F\u4EBA\u4FE1\u606F", "\u5668\u5F62\u4E0E\u5386\u53F2 \xB7 \u5206\u7C7B\u3001\u65F6\u95F4\u7EBF\u4E0E\u4EBA\u7269")}${picture("ceramics-colors", "\u5E7F\u5F69\u74F7\u5668\u5236\u4F5C\u5DE5\u5177\u3001\u4F20\u7EDF\u8272\u677F\u53CA\u8272\u5F69\u4F7F\u7528\u6D41\u5411\u56FE", "\u5DE5\u5177\u4E0E\u8272\u5F69 \xB7 \u8272\u677F\u53CA\u8272\u5F69\u4F7F\u7528\u6D41\u5411")}</div>
        <div class="dv-ceramics-right">${picture("ceramics-patterns", "\u5E7F\u5F69\u74F7\u5668\u7EB9\u9970\u7ED3\u6784\u3001\u82B1\u5349\u7EB9\u6837\u53CA\u65ED\u65E5\u56FE\u5206\u7C7B", "\u56FE\u6848\u4E0E\u7EB9\u6837 \xB7 \u7ED3\u6784\u5206\u89E3\u53CA\u5C42\u7EA7\u5206\u7C7B")}<div class="dv-ceramics-note"><h3>\u7EB9\u6837\u7ED3\u6784\u4E0E\u5206\u7C7B</h3><p>\u5C06\u8FB9\u6846\u3001\u82B1\u5349\u4E0E\u4E3B\u9898\u7EB9\u9970\u9010\u5C42\u5C55\u5F00\uFF0C\u4EE5\u65ED\u65E5\u56FE\u8868\u8FBE\u5206\u7C7B\u5C42\u7EA7\uFF0C\u5E76\u7528\u6BD4\u4F8B\u56FE\u8865\u5145\u7EB9\u6837\u4E4B\u95F4\u7684\u5173\u7CFB\u3002</p></div></div>
      </div>
      <div class="dv-craft"><div><p class="dv-kicker">\u5236\u4F5C\u6D41\u7A0B</p><h3>\u5DE5\u827A\u6B65\u9AA4\u7684\u56FE\u89E3</h3><p>\u5236\u4F5C\u8FC7\u7A0B\u4EE5\u63D2\u753B\u4E0E\u6587\u5B57\u914D\u5408\u5448\u73B0\uFF0C\u8BA9\u5DE5\u5177\u3001\u64CD\u4F5C\u4E0E\u5DE5\u5E8F\u80FD\u591F\u5BF9\u5E94\u9605\u8BFB\u3002</p></div>${picture("ceramics-craft", "\u5E7F\u5F69\u74F7\u5668\u5236\u4F5C\u5DE5\u5E8F\u63D2\u753B\uFF1A\u624B\u6301\u753B\u7B14\u8FDB\u884C\u8D77\u7A3F", "\u5DE5\u827A\u5C55\u793A \xB7 \u8D77\u7A3F\u6B65\u9AA4")}</div>
    </section>

    <section class="dv-section dv-crime" id="dv-crime" aria-labelledby="dv-crime-title">
      ${head3("04", "\u57CE\u5E02\u6570\u636E / \u7F51\u9875\u8BBE\u8BA1\u4E0E\u5F00\u53D1", "\u6D1B\u6749\u77F6\u72AF\u7F6A\u6570\u636E\u53EF\u89C6\u5316", "\u57FA\u4E8E\u6D1B\u6749\u77F6\u8B66\u65B9\u516C\u5E03\u7684\u72AF\u7F6A\u4E0E\u902E\u6355\u6570\u636E\uFF0C\u4ECE\u72AF\u7F6A\u4E0E\u6B66\u5668\u7684\u5173\u8054\u3001\u72AF\u7F6A\u5730\u70B9\u5206\u5E03\u53CA\u4EBA\u53E3\u5206\u5E03\u4E09\u4E2A\u65B9\u9762\u5C55\u5F00\uFF0C\u5448\u73B0\u4E0D\u540C\u7EF4\u5EA6\u4E0B\u7684\u6570\u636E\u5173\u7CFB\u3002", ["\u6851\u57FA\u56FE", "\u5730\u7406\u70ED\u529B", "\u4EBA\u53E3\u5206\u5E03"])}
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>01</span><div><h3>\u72AF\u7F6A\u7C7B\u578B\u4E0E\u6B66\u5668\u5173\u8054</h3><p>\u901A\u8FC7\u6392\u884C\u4E0E\u6851\u57FA\u56FE\u5E76\u7F6E\uFF0C\u8FDE\u63A5\u72AF\u7F6A\u7C7B\u578B\u548C\u6B66\u5668\u4F7F\u7528\u7C7B\u522B\u3002</p></div></div>${picture("crime-relations", "\u6D1B\u6749\u77F6\u72AF\u7F6A\u7C7B\u578B\u6392\u884C\u3001\u72AF\u7F6A\u4E0E\u6B66\u5668\u5173\u8054\u6851\u57FA\u56FE\u53CA\u6B66\u5668\u7C7B\u578B\u6392\u884C", "\u72AF\u7F6A\u7C7B\u578B\u4E0E\u6B66\u5668\u5173\u8054")}</div>
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>02</span><div><h3>\u72AF\u7F6A\u5730\u70B9\u4E0E\u902E\u6355\u5206\u5E03</h3><p>\u5BF9\u7167\u5404\u533A\u57DF\u7684\u72AF\u7F6A\u4E0E\u902E\u6355\u6BD4\u4F8B\uFF0C\u5E76\u5728\u5730\u7406\u7A7A\u95F4\u4E2D\u67E5\u770B\u5206\u5E03\u3002</p></div></div>${picture("crime-map", "\u6D1B\u6749\u77F6\u5404\u5730\u533A\u72AF\u7F6A\u4E0E\u902E\u6355\u6BD4\u4F8B\u73AF\u5F62\u56FE\u53CA\u5730\u7406\u5206\u5E03\u56FE", "\u533A\u57DF\u6BD4\u4F8B\u4E0E\u5730\u7406\u5206\u5E03")}</div>
      <div class="dv-crime-block"><div class="dv-inline-caption"><span>03</span><div><h3>\u4EBA\u53E3\u4E0E\u65F6\u95F4\u7EF4\u5EA6</h3><p>\u7ED3\u5408\u5E74\u9F84\u5206\u5E03\u3001\u7C7B\u522B\u5206\u5E03\u4E0E\u65F6\u95F4\u70ED\u529B\u77E9\u9635\uFF0C\u4ECE\u4EBA\u53E3\u548C\u65F6\u95F4\u7EF4\u5EA6\u8865\u5145\u89C2\u5BDF\u3002</p></div></div>${picture("crime-demographics", "\u6D1B\u6749\u77F6\u72AF\u7F6A\u6570\u636E\u4E2D\u7684\u5E74\u9F84\u5206\u5E03\u53CA\u661F\u671F\u4E0E\u5C0F\u65F6\u70ED\u529B\u77E9\u9635", "\u4EBA\u53E3\u5206\u5E03\u4E0E\u65F6\u95F4\u70ED\u529B")}</div>
    </section>

    <section class="dv-section dv-study" id="dv-study" aria-labelledby="dv-study-title">
      ${head3("05", "\u5347\u5B66\u4FE1\u606F / \u53EF\u89C6\u5316\u754C\u9762\u8BBE\u8BA1", "\u8003\u7814\u62E9\u6821\u53EF\u89C6\u5316", "\u57FA\u4E8E\u5386\u5E74\u9662\u6821\u62DB\u5F55\u6570\u636E\uFF0C\u4ECE\u9662\u6821\u5C42\u6B21\u3001\u5B66\u79D1\u6C34\u5E73\u4E0E\u62DB\u5F55\u60C5\u51B5\u7B49\u65B9\u9762\u7EC4\u7EC7\u4FE1\u606F\uFF0C\u901A\u8FC7\u504F\u597D\u7B5B\u9009\u3001\u591A\u89C6\u56FE\u8054\u52A8\u4E0E\u6BD4\u8F83\u5206\u6790\u8F85\u52A9\u62E9\u6821\u3002", ["\u504F\u597D\u7B5B\u9009", "\u591A\u89C6\u56FE\u8054\u52A8", "\u9662\u6821\u6BD4\u8F83"])}
      <div class="dv-study-layout"><div class="dv-study-main">
        ${picture("study-overview", "\u8003\u7814\u9662\u6821\u5B66\u79D1\u6C34\u5E73\u4E0E\u62DB\u5F55\u4EBA\u6570\u7684\u4E3B\u89C6\u56FE\u53CA\u89C6\u89C9\u7F16\u7801\u8BF4\u660E", "\u4E3B\u89C6\u56FE \xB7 \u9662\u6821\u5B66\u79D1\u6C34\u5E73\u4E0E\u62DB\u5F55\u4EBA\u6570")}
        ${picture("study-filter", "\u8003\u7814\u62E9\u6821\u504F\u597D\u8BBE\u7F6E\u3001\u9662\u6821\u6392\u5E8F\u4E0E\u4E3B\u89C6\u56FE\u4E4B\u95F4\u7684\u8054\u52A8\u5173\u7CFB", "\u504F\u597D\u8BBE\u7F6E \xB7 \u7B5B\u9009\u3001\u6392\u5E8F\u4E0E\u89C6\u56FE\u8054\u52A8")}
        ${picture("study-compare", "\u8003\u7814\u4E13\u4E1A\u62DB\u5F55\u60C5\u51B5\u3001\u5BF9\u6BD4\u5206\u6790\u89C6\u56FE\u4E0E\u9662\u6821\u4FE1\u606F", "\u4E13\u4E1A\u62DB\u5F55 \xB7 \u5206\u5E03\u6BD4\u8F83\u4E0E\u9662\u6821\u4FE1\u606F")}
      </div><aside class="dv-study-flow"><h3>\u62E9\u6821\u5206\u6790\u8DEF\u5F84</h3><ol><li><span>01</span>\u6839\u636E\u62A5\u8003\u610F\u5411\u7B5B\u9009\u6570\u636E</li><li><span>02</span>\u6D4F\u89C8\u7B5B\u9009\u7ED3\u679C\u5E76\u805A\u7126</li><li><span>03</span>\u6BD4\u8F83\u9662\u6821\u6C34\u5E73\u4E0E\u62DB\u5F55\u60C5\u51B5</li><li><span>04</span>\u5206\u6790\u62A5\u8003\u96BE\u5EA6</li><li><span>05</span>\u7EFC\u5408\u8BC4\u4F30\u591A\u4E2A\u62A5\u8003\u76EE\u6807</li></ol>${picture("study-workflow", "\u8003\u7814\u62E9\u6821\u539F\u59CB\u4EA4\u4E92\u6D41\u7A0B\u56FE", "\u539F\u65B9\u6848\u4EA4\u4E92\u6D41\u7A0B", "dv-flow-original")}</aside></div>
    </section>
    <div class="dv-case-end"><span>\u6570\u636E\u53EF\u89C6\u5316 \xB7 5 \u7EC4\u4F5C\u54C1</span><a href="#dv-top" data-dv-jump="dv-top">\u8FD4\u56DE\u9876\u90E8 \u2191</a></div>
  </div>`;
  }
  function bindDatavizCase(root) {
    root.querySelectorAll(".dv-section").forEach((section) => {
      section.querySelector("h2").id = section.id + "-title";
    });
    const scroller2 = root.closest(".detail-view");
    const toc = root.querySelector(".dv-toc");
    const links = [...toc.querySelectorAll("[data-dv-jump]")];
    const targets = links.map((link) => root.querySelector("#" + link.dataset.dvJump));
    let pending = false, current = "";
    const inset = () => page.querySelector(".detail-toolbar").offsetHeight + toc.offsetHeight + 18;
    const update = () => {
      pending = false;
      const edge = scroller2.getBoundingClientRect().top + inset() + 24;
      let index2 = 0;
      targets.forEach((target, i) => {
        if (target.getBoundingClientRect().top <= edge) index2 = i;
      });
      const selected = links[index2];
      if (selected.dataset.dvJump === current) return;
      current = selected.dataset.dvJump;
      links.forEach((link) => {
        if (link === selected) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
      const strip = selected.parentElement;
      strip.scrollTo({ left: selected.offsetLeft - strip.clientWidth / 2 + selected.offsetWidth / 2, behavior: "instant" });
    };
    const jump = (id, replaceHash = true) => {
      const target = root.querySelector("#" + id);
      if (!target) return;
      const top = id === "dv-top" ? 0 : scroller2.scrollTop + target.getBoundingClientRect().top - scroller2.getBoundingClientRect().top - inset();
      scroller2.scrollTo({ top, behavior: "instant" });
      if (replaceHash) {
        try {
          /* Chapter navigation must not overwrite the gallery route. */
        } catch {
        }
      }
      update();
    };
    root.addEventListener("click", (event) => {
      const link = event.target.closest("[data-dv-jump]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      jump(link.dataset.dvJump);
    });
    scroller2.addEventListener("scroll", () => {
      if (!pending) {
        pending = true;
        nextFrame(update);
      }
    }, { passive: true });
    resizeWatch(update).observe(toc);
    update();
    const initial = location.hash.slice(1);
    if (["dv-top", ...targets.map((target) => target.id)].includes(initial)) nextFrame(() => jump(initial, false));
  }

  // deployments/my-work/releases/v12/cases/gameui/sources.json
  var sources_default = {
    "urban-mood-city": {
      width: 360,
      height: 341,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image0_72_346",
      originalSha256: "794bd5a9dec369c38841c2dbc4a010395987e209bd73f342f46b4927e44db27a",
      kind: "embedded-image"
    },
    "urban-mood-desk": {
      width: 665,
      height: 665,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image1_72_346",
      originalSha256: "c2fad738a88d249754d5901a4e144ba16e0ffe7895ddcd7c022211582499fbe2",
      kind: "embedded-image"
    },
    "urban-mood-graphic": {
      width: 494,
      height: 484,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image2_72_346",
      originalSha256: "5ab602927d0b2a04d661e92b4adafca3c957da0f532a22d44837031cc6588080",
      kind: "embedded-image"
    },
    "urban-layout": {
      width: 869,
      height: 484,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image3_72_346",
      originalSha256: "6db5604e89c93b951f28795c3581d777fdd720ddfb2ae309b712ec875811eb45",
      kind: "embedded-image"
    },
    "urban-components": {
      width: 2688,
      height: 1620,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image4_72_346",
      originalSha256: "167aaed4b3496c94f3305db3c7b4eae9de9305ca680266b3a6a20d5bae933be3",
      kind: "embedded-image"
    },
    "urban-interface": {
      width: 2880,
      height: 1620,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image13_72_346",
      originalSha256: "429c7355188b48c378093839f15ee0d120d4d719ae6a5c1a736a2de9c1539683",
      kind: "embedded-image"
    },
    "urban-process": {
      width: 1056,
      height: 744,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image14_72_346",
      originalSha256: "c16b844adde87784f5238a31b0a10d0885d450ac9766f86aea41df116a3730a0",
      kind: "embedded-image"
    },
    "urban-wheel-1": {
      width: 460,
      height: 455,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image5_72_346",
      originalSha256: "b6be303e34ee46994f88ee87baf9612d02ce2cae80c5aa074bbeeb7057037b27",
      kind: "embedded-image"
    },
    "urban-wheel-2": {
      width: 275,
      height: 270,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image6_72_346",
      originalSha256: "9d64678df8429b245bb4363f7fc389b49b08aa713bc0ca8c6e73d3304d8560d2",
      kind: "embedded-image"
    },
    "urban-wheel-3": {
      width: 562,
      height: 566,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image7_72_346",
      originalSha256: "2c685007b47ea93eff42f9e9b5d82d5ab5de810fcbbda8f698b7f0fe74d0c839",
      kind: "embedded-image"
    },
    "urban-wheel-4": {
      width: 800,
      height: 800,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image8_72_346",
      originalSha256: "3edbc9a1d2f706d83505d0b743ba0db1fece255830b0c34219f751ca48ca8d3e",
      kind: "embedded-image"
    },
    "urban-blade-1": {
      width: 604,
      height: 594,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image9_72_346",
      originalSha256: "95ce65ad3c2eb63a15b5ba8dee84e9a70e2281e0dfe36b61742ec8ac907155b6",
      kind: "embedded-image"
    },
    "urban-blade-2": {
      width: 737,
      height: 721,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image10_72_346",
      originalSha256: "39393c131f550149424e2800718469140da6bb16094b5374a5e10609d6626770",
      kind: "embedded-image"
    },
    "urban-blade-3": {
      width: 519,
      height: 517,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image11_72_346",
      originalSha256: "2a805b820dce434eb3d4ca96f49012c8e59a4c976aa10bee04011ce1cecc1965",
      kind: "embedded-image"
    },
    "urban-blade-4": {
      width: 691,
      height: 670,
      format: "webp",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      imageId: "image12_72_346",
      originalSha256: "9723b0dcc3e50e43402fc3bb6c523f8fd7eda97c41450124f80a14c0b17ae03c",
      kind: "embedded-image"
    },
    "wasteland-icon-model": {
      width: 830,
      height: 770,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image0_57_100",
      originalSha256: "b128f3779f9aaf765b124370bae785713aa478d2543f19d6815138e946105024",
      kind: "embedded-image"
    },
    "wasteland-icon-color": {
      width: 777,
      height: 731,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image1_57_100",
      originalSha256: "d45d15983048cea13fb1ff34bdc0e3182bfa0f301bd764c88ad2486c13ce837b",
      kind: "embedded-image"
    },
    "wasteland-icon-refined": {
      width: 1440,
      height: 1440,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image2_57_100",
      originalSha256: "0217e50925cf70932772bd32b9ca8f0cf9f101bc28cd792453f753e8d712a7ff",
      kind: "embedded-image"
    },
    "wasteland-interface": {
      width: 2772,
      height: 1280,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image3_57_100",
      originalSha256: "72cf76908c4890b17403419dd34b5497e261ea9b93fd6fbf6bc94cd4a245cb6c",
      kind: "embedded-image"
    },
    "wasteland-mindmap": {
      width: 1557,
      height: 677,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image4_57_100",
      originalSha256: "bb1523ad126f1e2745f095d776760e1279ea6d62495d53607079b7336b1105d0",
      kind: "embedded-image"
    },
    "wasteland-scene": {
      width: 1232,
      height: 928,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image6_57_100",
      originalSha256: "82b628d75071b6521e665a0b9bac42ba1d3d403108bc108c583bdbfd9f70c9ed",
      kind: "embedded-image"
    },
    "wasteland-avatar": {
      width: 367,
      height: 357,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image7_57_100",
      originalSha256: "a52cfbd86f1ccdc708dc3f3cb16e1489237b046fe0e069cbbe8e7284ae6b15c5",
      kind: "embedded-image"
    },
    "wasteland-character": {
      width: 433,
      height: 576,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      imageId: "image8_57_100",
      originalSha256: "293fe6f1b6f69469d0d8fd4c48ec4e7654fff74e07c07dca39c867d904c729a7",
      kind: "embedded-image"
    },
    "urban-typography": {
      width: 1850,
      height: 510,
      format: "svg",
      source: "\u8BBE\u8BA1\u8BF4\u660E.svg",
      viewBox: [
        100,
        2480,
        925,
        255
      ],
      kind: "vector-extract"
    },
    "wasteland-icon-sketch": {
      width: 420,
      height: 380,
      format: "svg",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      viewBox: [
        280,
        2110,
        210,
        190
      ],
      kind: "vector-extract"
    },
    "wasteland-annotations": {
      width: 3420,
      height: 1510,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      viewBox: [
        80,
        1250,
        1710,
        755
      ],
      kind: "svg-region-render"
    },
    "wasteland-icon-application": {
      width: 708,
      height: 756,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      viewBox: [
        254,
        2376,
        354,
        378
      ],
      kind: "svg-region-render"
    },
    "wasteland-process": {
      width: 2304,
      height: 1660,
      format: "webp",
      source: "\u8D5B\u535A\u670B\u514B\u6E38\u620FUI.svg",
      kind: "editorial-diagram",
      basedOn: [
        "wasteland-mindmap",
        "wasteland-interface"
      ],
      sourceImageIds: [
        "image4_57_100",
        "image3_57_100"
      ]
    }
  };

  // deployments/my-work/releases/v12/cases/gameui/case.js
  var gameuiProject = {
    number: "05",
    slug: "game-ui",
    title: "\u6E38\u620F UI",
    description: "\u90FD\u5E02\u4E8C\u6B21\u5143\u4E0E\u8D5B\u535A\u5E9F\u571F\u4E24\u7EC4\u89D2\u8272\u754C\u9762\u65B9\u6848\uFF0C\u5305\u542B\u5E03\u5C40\u3001\u7EC4\u4EF6\u3001\u56FE\u6807\u5236\u4F5C\u548C\u8BBE\u8BA1\u8FC7\u7A0B\u3002"
  };
  var base5 = "cases/gameui/media/";
  var chapters3 = [["urban", "01", "\u90FD\u5E02\u4E8C\u6B21\u5143"], ["system", "02", "\u5E03\u5C40\u4E0E\u7EC4\u4EF6"], ["wasteland", "03", "\u8D5B\u535A\u5E9F\u571F"], ["icons", "04", "\u56FE\u6807\u5236\u4F5C"], ["process", "05", "\u5E9F\u571F\u8BBE\u8BA1\u8FC7\u7A0B"]];
  var picture2 = (name, alt, caption, extra = "", eager = false) => {
    const item = sources_default[name];
    return `<figure class="gu-figure ${extra}">${imageLink({ src: base5 + name + "." + item.format, alt, width: item.width, height: item.height, className: "gu-image", eager })}<figcaption>${caption}</figcaption></figure>`;
  };
  var heading = (id, number, label2, title, text) => `<header class="gu-section-head"><div class="gu-heading"><span class="gu-number">${number}</span><div><p class="gu-eyebrow">${label2}</p><h2 id="gu-${id}-title">${title}</h2></div></div><p class="gu-section-intro">${text}</p></header>`;
  var iconSequence = (prefix, label2) => `<div class="gu-icon-row"><h4>${label2}</h4><div class="gu-icon-grid">${["\u4F4E\u6A21\u7ED3\u6784", "\u57FA\u7840\u914D\u8272", "\u89C6\u89C9\u5904\u7406", "AI \u7EC6\u5316"].map((stage, i) => picture2(prefix + "-" + (i + 1), label2 + "\uFF1A" + stage, String(i + 1).padStart(2, "0") + " / " + stage, "gu-icon-figure")).join("")}</div></div>`;
  function renderGameuiCase() {
    return `<div class="gu-case">
    <header class="gu-cover" id="gu-top"><div class="gu-cover-copy"><p class="gu-eyebrow">\u6E38\u620F\u754C\u9762\u8BBE\u8BA1 / GAME UI</p><h1>\u6E38\u620F UI</h1><p class="gu-cover-description">\u4E24\u7EC4\u89D2\u8272\u754C\u9762\u65B9\u6848\uFF0C\u5C55\u793A\u4ECE\u89C6\u89C9\u65B9\u5411\u3001\u4FE1\u606F\u5E03\u5C40\u5230\u7EC4\u4EF6\u4E0E\u56FE\u6807\u7684\u8BBE\u8BA1\u8FC7\u7A0B\u3002</p><div class="gu-cover-meta"><span>\u89D2\u8272\u754C\u9762</span><span>\u7EC4\u4EF6\u4E0E\u56FE\u6807</span><span>2 \u7EC4\u65B9\u6848</span></div><a class="gu-cover-link" href="#gu-urban" data-gu-jump="gu-urban">\u6D4F\u89C8\u754C\u9762 <span aria-hidden="true">\u2193</span></a></div>
      <div class="gu-cover-art" aria-hidden="true"><div class="gu-cover-main"><img src="${base5}previews/urban-interface.webp" alt="" width="2880" height="1620"><span>01 / \u90FD\u5E02\u4E8C\u6B21\u5143 \xB7 \u89D2\u8272\u57F9\u517B</span></div><div class="gu-cover-secondary"><img src="${base5}previews/wasteland-interface.webp" alt="" width="2772" height="1280"><span>02 / \u8D5B\u535A\u5E9F\u571F \xB7 \u89D2\u8272\u88C5\u5907</span></div></div>
    </header>
    <nav class="gu-toc" aria-label="\u6E38\u620F UI \u6848\u4F8B\u76EE\u5F55"><span class="gu-toc-label">\u6848\u4F8B\u76EE\u5F55</span><div class="gu-toc-links">${chapters3.map(([id, n, title]) => `<a href="#gu-${id}" data-gu-jump="gu-${id}"><span>${n}</span>${title}</a>`).join("")}</div></nav>

    <section class="gu-section gu-urban" id="gu-urban" aria-labelledby="gu-urban-title">
      ${heading("urban", "01", "\u65B9\u6848\u4E00 / \u90FD\u5E02 \xB7 \u4E8C\u6B21\u5143 \xB7 \u6F6E\u9177", "\u90FD\u5E02\u4E8C\u6B21\u5143\u89D2\u8272\u754C\u9762", "\u5C06\u57CE\u5E02\u3001\u73B0\u4EE3\u751F\u6D3B\u7269\u4EF6\u4E0E\u4E8C\u6B21\u5143\u89D2\u8272\u7ED3\u5408\uFF0C\u4EE5\u9AD8\u9971\u548C\u8272\u5F69\u3001\u56FE\u5F62\u5316\u7EC4\u4EF6\u548C\u503E\u659C\u6784\u56FE\u7EC4\u7EC7\u89D2\u8272\u57F9\u517B\u754C\u9762\u3002")}
      ${picture2("urban-interface", "\u90FD\u5E02\u4E8C\u6B21\u5143\u89D2\u8272\u57F9\u517B\u754C\u9762\uFF1A\u4E2D\u592E\u4EBA\u7269\u4E0E\u6469\u6258\u8F66\u3001\u5DE6\u4FA7\u89D2\u8272\u5C5E\u6027\u548C\u6280\u80FD\u3001\u53F3\u4FA7\u624B\u673A\u5F62\u6001\u7684\u961F\u53CB\u5217\u8868", "\u89D2\u8272\u57F9\u517B\u754C\u9762 \xB7 \u6210\u54C1\u5C55\u793A", "gu-final", true)}
      <p class="gu-source-note">\u539F\u8BBE\u8BA1\u8BF4\u660E\uFF1A\u89D2\u8272\u4E0E\u80CC\u666F\u56FE\u7247\u91C7\u7528 AIGC \u751F\u6210\u3002</p>
      <div class="gu-subhead"><div><p class="gu-eyebrow">\u89C6\u89C9\u65B9\u5411</p><h3>\u60C5\u7EEA\u677F\u4E0E\u8272\u5F69</h3></div><p>\u4EE5\u90FD\u5E02\u8857\u666F\u3001\u6F6E\u6D41\u56FE\u5F62\u4E0E\u73B0\u4EE3\u7269\u4EF6\u4F5C\u4E3A\u53C2\u8003\uFF0C\u4F7F\u7528\u8367\u5149\u7EFF\u4E0E\u6DF1\u7070\u5EFA\u7ACB\u4E3B\u8981\u5BF9\u6BD4\u3002</p></div>
      <div class="gu-mood-grid">${picture2("urban-mood-city", "\u60C5\u7EEA\u677F\u4E2D\u7684\u90FD\u5E02\u5EFA\u7B51\u4E0E\u4EA4\u901A\u573A\u666F", "\u90FD\u5E02\u8857\u666F")}${picture2("urban-mood-graphic", "\u60C5\u7EEA\u677F\u4E2D\u7684\u8367\u5149\u7EFF\u3001\u7F51\u683C\u4E0E\u6F6E\u6D41\u5E73\u9762\u56FE\u5F62", "\u6F6E\u6D41\u56FE\u5F62")}${picture2("urban-mood-desk", "\u60C5\u7EEA\u677F\u4E2D\u7684\u624B\u673A\u3001\u8033\u673A\u4E0E\u684C\u9762\u7269\u4EF6", "\u73B0\u4EE3\u751F\u6D3B\u7269\u4EF6")}</div>
      <div class="gu-palette"><div class="gu-swatch gu-swatch-lime"><span>\u4E3B\u8981\u5F3A\u8C03\u8272</span><strong>#BFFF00</strong></div><div class="gu-swatch gu-swatch-charcoal"><span>\u4E3B\u8981\u6DF1\u8272</span><strong>#333333</strong></div><p>\u6D45\u8272\u754C\u9762\u5E95\u3001\u84DD\u8272\u4E0E\u7C89\u8272\u4F5C\u4E3A\u8F85\u52A9\uFF0C\u4E0E\u573A\u666F\u548C\u89D2\u8272\u7684\u8272\u5F69\u914D\u5408\u3002</p></div>
    </section>

    <section class="gu-section gu-system" id="gu-system" aria-labelledby="gu-system-title">
      ${heading("system", "02", "\u65B9\u6848\u4E00 / \u4FE1\u606F\u5E03\u5C40\u4E0E\u89C6\u89C9\u7EC4\u4EF6", "\u5E03\u5C40\u4E0E\u7EC4\u4EF6\u8BBE\u8BA1", "\u5C06\u5E38\u7528\u529F\u80FD\u3001\u89D2\u8272\u4FE1\u606F\u4E0E\u961F\u53CB\u5217\u8868\u5206\u533A\uFF0C\u4FDD\u6301\u4E2D\u592E\u4EBA\u7269\u7684\u5C55\u793A\u7A7A\u95F4\uFF1B\u901A\u8FC7\u7EDF\u4E00\u7684\u5B57\u4F53\u5C42\u7EA7\u3001\u5361\u7247\u548C\u56FE\u6807\u7EC4\u7EC7\u754C\u9762\u5185\u5BB9\u3002")}
      <div class="gu-layout-grid">${picture2("urban-layout", "\u90FD\u5E02\u4E8C\u6B21\u5143\u754C\u9762\u7684\u5E03\u5C40\u8349\u56FE\uFF1A\u5DE6\u4FA7\u529F\u80FD\u548C\u89D2\u8272\u4FE1\u606F\u3001\u4E2D\u95F4\u89D2\u8272\u4E3B\u4F53\u3001\u53F3\u4FA7\u624B\u673A\u4E0E\u64CD\u4F5C\u533A", "\u89D2\u8272\u4FE1\u606F\u4E0E\u64CD\u4F5C\u533A\u57DF\u7684\u5E03\u5C40\u8349\u56FE")}<ol class="gu-layout-notes"><li><span>01</span><div><h3>\u5DE6\u4FA7\u529F\u80FD\u4E0E\u89D2\u8272\u4FE1\u606F</h3><p>\u96C6\u4E2D\u653E\u7F6E\u529F\u80FD\u5165\u53E3\u3001\u5C5E\u6027\u4FE1\u606F\u4E0E\u6280\u80FD\u6A21\u5757\u3002</p></div></li><li><span>02</span><div><h3>\u4E2D\u592E\u89D2\u8272\u4E3B\u4F53</h3><p>\u4E3A\u4EBA\u7269\u5F62\u8C61\u4FDD\u7559\u5C55\u793A\u7A7A\u95F4\uFF0C\u5E95\u90E8\u8865\u5145\u6218\u529B\u4FE1\u606F\u3002</p></div></li><li><span>03</span><div><h3>\u53F3\u4FA7\u5217\u8868\u4E0E\u64CD\u4F5C\u533A</h3><p>\u4EE5\u624B\u673A\u5F62\u6001\u7EC4\u7EC7\u89D2\u8272\u5217\u8868\uFF0C\u914D\u5408\u4E24\u4FA7\u7684\u6B21\u7EA7\u64CD\u4F5C\u3002</p></div></li></ol></div>
      <div class="gu-subhead"><div><p class="gu-eyebrow">\u7EC4\u4EF6\u62C6\u89E3</p><h3>\u4FE1\u606F\u5361\u7247\u4E0E\u62DF\u7269\u5143\u7D20</h3></div><p>\u89D2\u8272\u5C5E\u6027\u3001\u6280\u80FD\u3001\u961F\u53CB\u5217\u8868\u548C\u529F\u80FD\u5165\u53E3\u4F7F\u7528\u7EDF\u4E00\u7684\u9ED1\u7EFF\u914D\u8272\uFF0C\u624B\u673A\u4E0E\u7EBF\u7F06\u5143\u7D20\u8865\u5145\u73B0\u4EE3\u751F\u6D3B\u7684\u89C6\u89C9\u7EBF\u7D22\u3002</p></div>
      ${picture2("urban-components", "\u89D2\u8272\u5C5E\u6027\u9762\u677F\u3001\u6280\u80FD\u5361\u7247\u3001\u529F\u80FD\u6309\u94AE\u3001\u961F\u53CB\u624B\u673A\u5217\u8868\u4E0E\u7AD6\u5411\u88C5\u9970\u6587\u5B57\u7684\u7EC4\u4EF6\u96C6\u5408", "\u90FD\u5E02\u4E8C\u6B21\u5143\u65B9\u6848 \xB7 \u7EC4\u4EF6\u96C6\u5408")}
      <div class="gu-typography"><div><h3>\u6587\u5B57\u5C42\u7EA7</h3><p>\u6807\u9898\u3001\u8BF4\u660E\u4E0E\u88C5\u9970\u6587\u5B57\u5206\u522B\u627F\u62C5\u4FE1\u606F\u5F3A\u8C03\u3001\u5185\u5BB9\u9605\u8BFB\u548C\u754C\u9762\u6C1B\u56F4\u7684\u4F5C\u7528\u3002</p></div>${picture2("urban-typography", "\u539F\u8BBE\u8BA1\u8BF4\u660E\u4E2D\u7684 UI \u5B57\u4F53\uFF1A\u6807\u9898\u6587\u672C\u3001\u63CF\u8FF0\u6587\u672C\u548C\u88C5\u9970\u6587\u672C", "\u539F\u65B9\u6848\u6587\u5B57\u5C42\u7EA7 \xB7 SVG \u77E2\u91CF\u5143\u7D20")}</div>
      <div class="gu-subhead"><div><p class="gu-eyebrow">\u6280\u80FD\u56FE\u6807</p><h3>\u4ECE\u4F4E\u6A21\u5230\u89C6\u89C9\u7EC6\u5316</h3></div><p>\u539F\u65B9\u6848\u901A\u8FC7\u4F4E\u6A21\u786E\u5B9A\u56FE\u6807\u7ED3\u6784\uFF0C\u518D\u7ED3\u5408\u914D\u8272\u3001\u56FE\u5F62\u5904\u7406\u4E0E AI \u7ED8\u5236\u8865\u5145\u7EC6\u8282\u3002</p></div>
      ${iconSequence("urban-wheel", "\u8F6E\u80CE\u56FE\u6807")}${iconSequence("urban-blade", "\u5200\u5203\u56FE\u6807")}
      <div class="gu-subhead"><div><h3>\u5E03\u5C40\u3001\u7EC4\u4EF6\u4E0E\u6548\u679C\u6F14\u8FDB</h3></div><p>\u5C06\u5E03\u5C40\u8349\u56FE\u3001\u89D2\u8272\u4E0E\u573A\u666F\u3001\u7EC4\u4EF6\u5E93\u548C\u6700\u7EC8\u754C\u9762\u653E\u5728\u4E00\u8D77\uFF0C\u5C55\u793A\u90FD\u5E02\u4E8C\u6B21\u5143\u65B9\u6848\u7684\u6574\u5408\u8FC7\u7A0B\u3002</p></div>
      ${picture2("urban-process", "\u90FD\u5E02\u4E8C\u6B21\u5143\u89D2\u8272\u754C\u9762\u7684\u5E03\u5C40\u8349\u56FE\u3001\u89D2\u8272\u573A\u666F\u3001\u7EC4\u4EF6\u5E93\u3001\u56FE\u6807\u4E0E\u6700\u7EC8\u754C\u9762", "\u90FD\u5E02\u4E8C\u6B21\u5143 \xB7 \u539F\u8BBE\u8BA1\u8FC7\u7A0B\u6587\u4EF6", "gu-process-board")}
    </section>

    <section class="gu-section gu-wasteland" id="gu-wasteland" aria-labelledby="gu-wasteland-title">
      ${heading("wasteland", "03", "\u65B9\u6848\u4E8C / \u8D5B\u535A\u5E9F\u571F\u98CE", "\u8D5B\u535A\u5E9F\u571F\u89D2\u8272\u754C\u9762", "\u4EE5\u672A\u6765\u79D1\u6280\u4E0E\u5E9F\u571F\u573A\u666F\u4E3A\u80CC\u666F\uFF0C\u91C7\u7528\u9713\u8679\u3001\u7F51\u683C\u3001\u7535\u8DEF\u548C\u673A\u68B0\u7ED3\u6784\u7B49\u5143\u7D20\uFF0C\u5C06\u88C5\u5907\u914D\u7F6E\u3001\u89D2\u8272\u5F62\u8C61\u4E0E\u5C5E\u6027\u4FE1\u606F\u5B89\u6392\u5728\u4E09\u4E2A\u533A\u57DF\u3002")}
      ${picture2("wasteland-interface", "\u8D5B\u535A\u5E9F\u571F\u89D2\u8272\u754C\u9762\uFF1A\u5DE6\u4FA7\u88C5\u5907\u4E0E\u7B26\u6587\u3001\u4E2D\u95F4\u4EBA\u7269\u5F62\u8C61\u548C\u6218\u529B\u3001\u53F3\u4FA7\u89D2\u8272\u5C5E\u6027", "\u89D2\u8272\u88C5\u5907\u754C\u9762 \xB7 \u6210\u54C1\u5C55\u793A", "gu-final")}
      <p class="gu-source-note">\u539F\u8BBE\u8BA1\u8BF4\u660E\uFF1A\u754C\u9762\u80CC\u666F\u4E0E\u4EBA\u7269\u56FE\u7247\u91C7\u7528 Midjourney \u751F\u6210\u3002</p>
      <div class="gu-wasteland-notes"><div><span>01 / \u88C5\u5907\u914D\u7F6E</span><h3>\u88C5\u5907\u3001\u7B26\u6587\u4E0E\u5957\u88C5</h3><p>\u5DE6\u4FA7\u4EE5\u83F1\u5F62\u548C\u7F51\u683C\u533A\u5206\u88C5\u5907\u69FD\u4F4D\uFF0C\u5E76\u5448\u73B0\u5957\u88C5\u5207\u6362\u4F4D\u7F6E\u3002</p></div><div><span>02 / \u89D2\u8272\u5C55\u793A</span><h3>\u4EBA\u7269\u3001\u6218\u529B\u4E0E\u79F0\u53F7</h3><p>\u4E2D\u592E\u4FDD\u7559\u4EBA\u7269\u7684\u5B8C\u6574\u5C55\u793A\u7A7A\u95F4\uFF0C\u6218\u529B\u4E0E\u79F0\u53F7\u4F4D\u4E8E\u89D2\u8272\u4E0B\u65B9\u3002</p></div><div><span>03 / \u5C5E\u6027\u4FE1\u606F</span><h3>\u57FA\u7840\u5C5E\u6027\u4E0E\u6218\u6597\u5C5E\u6027</h3><p>\u53F3\u4FA7\u5C06\u4FE1\u606F\u5206\u7EC4\uFF0C\u4EE5\u989C\u8272\u548C\u56FE\u5F62\u533A\u5206\u5C5E\u6027\u9879\u76EE\u4E0E\u6570\u503C\u3002</p></div></div>
      <details class="gu-annotations"><summary>\u67E5\u770B\u754C\u9762\u5206\u533A\u6807\u6CE8 <span aria-hidden="true">\uFF0B</span></summary>${picture2("wasteland-annotations", "\u8D5B\u535A\u5E9F\u571F\u754C\u9762\u7684\u539F\u59CB\u6807\u6CE8\uFF1A\u88C5\u5907\u680F\u3001\u526F\u88C5\u5907\u4E0E\u7B26\u6587\u3001\u5957\u88C5\u5207\u6362\u3001\u6218\u529B\u79F0\u53F7\u3001\u4FE1\u606F\u4E0E\u80CC\u5305", "\u539F\u65B9\u6848\u7684\u754C\u9762\u5206\u533A\u4E0E\u64CD\u4F5C\u6807\u6CE8")}</details>
      <div class="gu-subhead"><div><p class="gu-eyebrow">\u573A\u666F\u4E0E\u4EBA\u7269</p><h3>\u754C\u9762\u4E2D\u7684\u56FE\u50CF\u7D20\u6750</h3></div><p>\u4EE5\u57CE\u5E02\u80CC\u666F\u3001\u4EBA\u7269\u7ACB\u7ED8\u4E0E\u5934\u50CF\u5171\u540C\u6784\u6210\u89D2\u8272\u754C\u9762\u7684\u89C6\u89C9\u5185\u5BB9\u3002</p></div>
      <div class="gu-material-grid">${picture2("wasteland-scene", "\u8D5B\u535A\u5E9F\u571F\u754C\u9762\u4F7F\u7528\u7684\u672A\u6765\u57CE\u5E02\u573A\u666F\u80CC\u666F", "\u80CC\u666F\u573A\u666F", "gu-material")}${picture2("wasteland-character", "\u8D5B\u535A\u5E9F\u571F\u754C\u9762\u4F7F\u7528\u7684\u9EC4\u62AB\u98CE\u4EBA\u7269\u7ACB\u7ED8", "\u4EBA\u7269\u7ACB\u7ED8", "gu-material")}${picture2("wasteland-avatar", "\u8D5B\u535A\u5E9F\u571F\u89D2\u8272\u5934\u50CF\u7684\u5C40\u90E8\u56FE\u50CF", "\u89D2\u8272\u5934\u50CF", "gu-material")}</div>
    </section>

    <section class="gu-section gu-icons" id="gu-icons" aria-labelledby="gu-icons-title">
      ${heading("icons", "04", "\u65B9\u6848\u4E8C / \u56FE\u6807\u8BBE\u8BA1", "\u6B66\u5668\u56FE\u6807\u5236\u4F5C\u8FC7\u7A0B", "\u4ECE\u8349\u56FE\u786E\u5B9A\u7ED3\u6784\uFF0C\u518D\u7ECF\u8FC7\u4F4E\u6A21\u3001\u4E0A\u8272\u3001AI \u56FE\u751F\u56FE\u4E0E\u5E94\u7528\u6548\u679C\u6574\u7406\uFF0C\u5C55\u793A\u540C\u4E00\u56FE\u6807\u5728\u4E0D\u540C\u9636\u6BB5\u7684\u53D8\u5316\u3002")}
      <div class="gu-weapon-grid">${[
      ["wasteland-icon-sketch", "\u8349\u56FE\u65B9\u6848", "\u6B66\u5668\u56FE\u6807\u7684\u7EBF\u7A3F\u7ED3\u6784\u8349\u56FE"],
      ["wasteland-icon-model", "\u5EFA\u7ACB\u4F4E\u6A21", "\u6B66\u5668\u56FE\u6807\u7684\u7070\u8272\u4F4E\u6A21\u7ED3\u6784"],
      ["wasteland-icon-color", "\u4E0A\u8272", "\u5B8C\u6210\u6A59\u9ED1\u914D\u8272\u7684\u6B66\u5668\u4F4E\u6A21"],
      ["wasteland-icon-refined", "AI \u56FE\u751F\u56FE\u4E0E\u7EC6\u8282", "\u7ECF\u8FC7 AI \u56FE\u751F\u56FE\u7EC6\u5316\u7684\u6A59\u9ED1\u8272\u6B66\u5668\u56FE\u6807"],
      ["wasteland-icon-application", "\u56FE\u6807\u5E94\u7528\u6548\u679C", "\u539F\u65B9\u6848\u4E2D\u7684\u56FE\u6807\u5E94\u7528\u6548\u679C\u4E0E 200px \u5C3A\u5BF8\u6807\u6CE8"]
    ].map(([name, label2, alt], i) => picture2(name, alt, `<span>${String(i + 1).padStart(2, "0")}</span>${label2}`, "gu-weapon")).join("")}</div>
      <div class="gu-tools"><h3>\u539F\u6D41\u7A0B\u4E2D\u7684\u5DE5\u5177</h3><dl><div><dt>\u5EFA\u6A21</dt><dd>Spline</dd></div><div><dt>\u56FE\u751F\u56FE</dt><dd>LIBLIB</dd></div><div><dt>\u5E94\u7528\u793A\u4F8B</dt><dd>200 \xD7 200 px</dd></div></dl><p>\u5DE5\u5177\u4E0E\u5C3A\u5BF8\u636E\u539F\u8BBE\u8BA1\u8BF4\u660E\u6574\u7406\uFF0C\u4FDD\u7559\u8349\u56FE\u3001\u4F4E\u6A21\u3001\u4E0A\u8272\u4E0E\u7EC6\u5316\u7ED3\u679C\u7684\u5BF9\u5E94\u5173\u7CFB\u3002</p></div>
    </section>

    <section class="gu-section gu-process" id="gu-process" aria-labelledby="gu-process-title">
      ${heading("process", "05", "\u65B9\u6848\u4E8C / \u8D5B\u535A\u5E9F\u571F", "\u8BBE\u8BA1\u8FC7\u7A0B\u4E0E\u6587\u4EF6\u6574\u7406", "\u539F\u65B9\u6848\u4ECE\u672A\u6765\u79D1\u6280\u3001\u5E9F\u571F\u548C\u8D5B\u535A\u670B\u514B\u63D0\u53D6\u7EBF\u7D22\u3002\u7535\u8DEF\u4E0E\u7F51\u683C\u7528\u4F5C\u5E95\u7EB9\uFF0C\u9752\u8272\u7EC4\u7EC7\u4FE1\u606F\uFF0C\u6A59\u8272\u6807\u8BB0\u9009\u4E2D\u6001\u4E0E\u6218\u529B\u79F0\u53F7\u3002")}
      ${picture2("wasteland-process", "\u8D5B\u535A\u5E9F\u571F\u8BBE\u8BA1\u56FE\u4F8B\u3002\u672A\u6765\u79D1\u6280\u3001\u5E9F\u571F\u548C\u8D5B\u535A\u670B\u514B\u5BF9\u5E94\u7535\u8DEF\u7F51\u683C\u3001\u51E0\u4F55\u8FB9\u6846\u548C\u6A59\u9752\u5BF9\u6BD4\u3002\u6210\u54C1\u4ECE\u5DE6\u81F3\u53F3\u5206\u4E3A\u88C5\u5907\u4E0E\u7B26\u6587\u3001\u4EBA\u7269\u4E0E\u6218\u529B\u3001\u89D2\u8272\u5C5E\u6027\u3002", "\u8D5B\u535A\u5E9F\u571F \xB7 \u6839\u636E\u539F\u65B9\u6848\u8111\u56FE\u4E0E\u6210\u54C1\u754C\u9762\u6574\u7406", "gu-process-board")}
    </section>
    <div class="gu-case-end"><span>\u6E38\u620F UI \xB7 \u4E24\u7EC4\u89D2\u8272\u754C\u9762\u65B9\u6848</span><a href="#gu-top" data-gu-jump="gu-top">\u8FD4\u56DE\u9876\u90E8 \u2191</a></div>
  </div>`;
  }
  function bindGameuiCase(root) {
    const scroller2 = root.closest(".detail-view"), toc = root.querySelector(".gu-toc");
    const links = [...toc.querySelectorAll("[data-gu-jump]")];
    const targets = links.map((a) => root.querySelector("#" + a.dataset.guJump));
    let current = "", pending = false;
    const inset = () => page.querySelector(".detail-toolbar").offsetHeight + toc.offsetHeight + 18;
    const update = () => {
      pending = false;
      let selected = 0;
      const edge = scroller2.getBoundingClientRect().top + inset() + 24;
      targets.forEach((el, i) => {
        if (el.getBoundingClientRect().top <= edge) selected = i;
      });
      if (current === links[selected].dataset.guJump) return;
      current = links[selected].dataset.guJump;
      links.forEach((a2, i) => {
        if (i === selected) a2.setAttribute("aria-current", "location");
        else a2.removeAttribute("aria-current");
      });
      const strip = links[selected].parentElement, a = links[selected];
      strip.scrollTo({ left: a.offsetLeft - strip.clientWidth / 2 + a.offsetWidth / 2, behavior: "instant" });
    };
    const jump = (id, replace = true) => {
      const target = root.querySelector("#" + id);
      if (!target) return;
      const top = id === "gu-top" ? 0 : scroller2.scrollTop + target.getBoundingClientRect().top - scroller2.getBoundingClientRect().top - inset();
      scroller2.scrollTo({ top, behavior: "instant" });
      if (replace) {
        try {
          /* Chapter navigation must not overwrite the gallery route. */
        } catch {
        }
      }
      update();
    };
    root.addEventListener("click", (event) => {
      const a = event.target.closest("[data-gu-jump]");
      if (!a || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      jump(a.dataset.guJump);
    });
    scroller2.addEventListener("scroll", () => {
      if (!pending) {
        pending = true;
        nextFrame(update);
      }
    }, { passive: true });
    resizeWatch(update).observe(toc);
    update();
    const initial = location.hash.slice(1);
    if (["gu-top", ...targets.map((el) => el.id)].includes(initial)) nextFrame(() => jump(initial, false));
  }

  // deployments/my-work/releases/v12/detail.js
  var cases = [
    ...works.filter(work => showcasePages[work.slug]).map(project => ({ project, id: project.slug })),
    { project: datavizProject, render: renderDatavizCase, bind: bindDatavizCase, id: "dataviz" },
    { project: gameuiProject, render: renderGameuiCase, bind: bindGameuiCase, id: "gameui" }
  ];
  var index = cases.findIndex((item) => item.project.slug === slug);
  var scroller = page.querySelector(".detail-view");
  var url = (project) => "detail.html?work=" + encodeURIComponent(project.slug);
  var filter = page.getRootNode().getElementById("reader-lens");
  var glass = page.querySelector(".reader-glass");
  function sizeLens() {
    const { clientWidth: w, clientHeight: h } = glass;
    for (const node of [filter, filter.querySelector("feImage")]) {
      node.setAttribute("width", w);
      node.setAttribute("height", h);
    }
    filter.querySelector("feDisplacementMap").setAttribute("scale", Math.round(w * 0.16));
  }
  sizeLens();
  resizeWatch(sizeLens).observe(glass);
  function requestView(action,project){if(action==='return')actions.back();else actions.open(project.slug)}
  if (index < 0) {
    page.querySelector("#not-found").hidden = false;
    document.title = "\u4F5C\u54C1\u6682\u672A\u63D0\u4F9B \xB7 Design Showcase";
  } else {
    const item = cases[index], project = item.project;
    const back = "index.html#disk-" + project.slug;
    page.querySelectorAll('a[href="index.html#works"]').forEach((a) => {
      a.href = back;
      a.target = "_top";
    });
    const host = page.querySelector("#case-content");
    host.id = showcasePages[project.slug] ? "showcase-pages" : item.id + "-case";
    document.title = project.title + " \xB7 Design Showcase";
    page.querySelector("#detail-name").textContent = project.title;
    page.querySelector("#detail-count").textContent = String(index + 1).padStart(2, "0") + " / " + String(cases.length).padStart(2, "0");
    page.querySelector("#project").hidden = false;
    scroller.classList.add("is-" + item.id);
    if (showcasePages[project.slug]) {
      displayPages(host, project);
    } else {
      host.innerHTML = item.render();
      watchMedia(host);
      host.addEventListener('click',e=>{const a=e.target.closest('a[data-image-preview]');if(a&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&actions.preview(a))e.preventDefault()});
      item.bind(host);
    }
    const previous = cases[(index + cases.length - 1) % cases.length].project;
    const next = cases[(index + 1) % cases.length].project;
    for (const [id, data] of [["previous-project", previous], ["next-project", next]]) {
      const link = page.getRootNode().getElementById(id);
      link.target = "_top";
      link.href = url(data);
      link.querySelector("strong").textContent = data.title;
    }
    page.addEventListener("click", (event) => {
      const a = event.target.closest("a");
      if (!a || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (a.getAttribute("href") === back) {
        event.preventDefault();
        requestView("return", project);
      } else if (a.id === "previous-project" || a.id === "next-project") {
        event.preventDefault();
        requestView("open", a.id === "next-project" ? next : previous);
      }
    }, {signal:life.signal});
    const toolbar = page.querySelector(".detail-toolbar");
    const syncToolbar = () => scroller.style.setProperty("--detail-toolbar-height", toolbar.offsetHeight + "px");
    resizeWatch(syncToolbar).observe(toolbar);
    syncToolbar();
  }
const portfolioLens={radial:.056,zoom:1.047};
// Use the same inverse radial sampling as the gallery at full gallery strength.
// The existing detail bundle sets feDisplacementMap.scale to round(width * .16).
(() => {
  const glass=page.querySelector('.reader-glass'), image=page.querySelector('#reader-lens feImage');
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
  resizeWatch(update).observe(glass);update();
})();

return ()=>{dead=true;life.abort();for(const id of frames)cancelAnimationFrame(id);observers.forEach(o=>o.disconnect());jobs.length=0;page.querySelectorAll('video').forEach(v=>v.pause())};}
