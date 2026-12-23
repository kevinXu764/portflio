(() => {
  // branch3-lightbox.652y2o/updated/media.js
  var escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  var previewPath = (src) => src.includes("assets/showcase-pages/") ? src.replace("assets/showcase-pages/","delivery/thumb/") : src.replace(/\/([^/]+)\.[^.]+$/, "/previews/$1.webp");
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
  var previewPath = (src) => src.includes("assets/showcase-pages/") ? src.replace("assets/showcase-pages/","delivery/thumb/") : src.replace(/\/([^/]+)\.[^.]+$/, "/previews/$1.webp");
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
    [
      "01",
      "作品概览",
      "-",
      "bottom"
    ],
    [
      "role",
      "我的角色与设计职责",
      "-",
      "bottom"
    ],
    [
      "extra-1",
      "角色与跨端陪伴",
      "",
      "bottom"
    ],
    [
      "02",
      "发现角色",
      "fffaee",
      "bottom"
    ],
    [
      "extra-2",
      "八位角色的形象设计",
      "",
      "bottom"
    ],
    [
      "03",
      "创建角色",
      "f0ebff",
      "bottom"
    ],
    [
      "04",
      "手机端聊天与收藏",
      "efe7fa",
      "bottom"
    ],
    [
      "05",
      "平板视频通话",
      "29233a",
      "bottom"
    ],
    [
      "06",
      "手机视频通话",
      "eee9fa",
      "bottom"
    ],
    [
      "extra-3",
      "约定进度与亲密度",
      "",
      "bottom"
    ],
    [
      "07",
      "桌宠模式",
      "ede9e6",
      "bottom"
    ],
    [
      "extra-4",
      "桌宠的三种形态",
      "",
      "bottom"
    ],
    [
      "08",
      "双人剧场",
      "201f34",
      "bottom"
    ],
    [
      "09",
      "共同记忆",
      "fffaee",
      "bottom"
    ],
    [
      "extra-5",
      "色彩与互动组件",
      "",
      "bottom"
    ],
    [
      "10",
      "Web 界面总览",
      "efedf7",
      "bottom"
    ],
    [
      "11",
      "移动端界面总览",
      "ece8f2",
      "bottom"
    ]
  ],
  "yunong": [
    [
      "01",
      "雨浓陪诊",
      "e9f7f0",
      "left"
    ],
    [
      "role",
      "我的角色与设计职责",
      "-",
      "bottom"
    ],
    [
      "extra-1",
      "四个角色的服务需求",
      "",
      "bottom"
    ],
    [
      "02",
      "三方服务旅程",
      "ffffff",
      "bottom"
    ],
    [
      "03",
      "预约与需求",
      "f3fbf6",
      "bottom"
    ],
    [
      "04",
      "自动匹配",
      "ffffff",
      "bottom"
    ],
    [
      "extra-2",
      "家属订单与沟通",
      "",
      "bottom"
    ],
    [
      "05",
      "人工分派",
      "ffffff",
      "bottom"
    ],
    [
      "extra-3",
      "异常调度与改派",
      "",
      "bottom"
    ],
    [
      "06",
      "接单与任务",
      "f3fbf6",
      "bottom"
    ],
    [
      "extra-4",
      "陪诊员的现场任务",
      "",
      "bottom"
    ],
    [
      "07",
      "家属服务进度",
      "ffffff",
      "bottom"
    ],
    [
      "08",
      "从记录到轨迹",
      "f3fbf6",
      "bottom"
    ],
    [
      "09",
      "费用结算",
      "ffffff",
      "bottom"
    ],
    [
      "extra-5",
      "运营工作台",
      "",
      "bottom"
    ],
    [
      "extra-6",
      "人员管理与城市供给",
      "",
      "bottom"
    ],
    [
      "extra-7",
      "服务评价与售后处理",
      "",
      "bottom"
    ],
    [
      "10",
      "页面展示",
      "ffffff",
      "top"
    ]
  ],
  "yanshuju": [
    [
      "01",
      "研数据 · 帮考研学生选学校、比专业",
      "102e66",
      "bottom"
    ],
    [
      "role",
      "我的角色与设计职责",
      "-",
      "bottom"
    ],
    [
      "02",
      "半数受访考生曾多次考虑更换报考目标",
      "f9f9f9",
      "bottom"
    ],
    [
      "extra-1",
      "用户画像与决策因素",
      "",
      "bottom"
    ],
    [
      "03",
      "择校的三个任务：明确报考条件、比较专业、了解学位类型",
      "f9f9f9",
      "bottom"
    ],
    [
      "extra-2",
      "兴趣探索与条件核对",
      "",
      "bottom"
    ],
    [
      "04",
      "从城市、预算或兴趣开始择校",
      "edf3fc",
      "bottom"
    ],
    [
      "05",
      "以「想去上海」为例，理清城市和专业哪个更重要",
      "f9f9f9",
      "bottom"
    ],
    [
      "06",
      "预览 6 万元学费上限会筛掉哪些专业",
      "f9f9f9",
      "bottom"
    ],
    [
      "07",
      "按院校和院系查找专业，加入对比清单",
      "edf3fc",
      "bottom"
    ],
    [
      "extra-3",
      "六种图表的选择依据",
      "",
      "bottom"
    ],
    [
      "08",
      "对比三校设计专业的学费、学制和历年复试线",
      "f9f9f9",
      "bottom"
    ],
    [
      "09",
      "查看学费出处，核实费用包含哪些项目",
      "f9f9f9",
      "bottom"
    ],
    [
      "10",
      "用关系图了解学术学位与专业学位的培养差异",
      "102e66",
      "bottom"
    ],
    [
      "extra-4",
      "从知识图谱到备考任务",
      "",
      "bottom"
    ],
    [
      "11",
      "在手机上查院校、看备考经验、管理备考日程",
      "f9f9f9",
      "bottom"
    ],
    [
      "12",
      "页面展示",
      "f8f9fd",
      "top"
    ]
  ],
  "data-visualization": [
    "数据可视化作品集",
    "洛杉矶犯罪数据：关联",
    "洛杉矶犯罪数据：空间与时间",
    "南京历史人文：历史人物",
    "南京历史人文：事件与古籍",
    "国考数据：信息长图",
    "广彩瓷：纹样与工艺",
    "广彩瓷：器形与起稿",
    "考研择校：院校与学科",
    "考研择校：筛选与对比"
  ],
  "game-ui": [
    "游戏界面设计作品集",
    "都市角色培养：整屏设计",
    "都市角色培养：布局与组件",
    "都市角色培养：技能图标",
    "赛博废土装备：整屏设计",
    "赛博废土装备：配置与属性",
    "赛博废土装备：道具图标"
  ]
};
  function displayPages(host, project) {
    host.classList.add("showcase-pages");
    host.innerHTML = showcasePages[project.slug].map((item, index, list) => {
      const number = String(index + 1).padStart(2, "0");
      const [file,title,paper,place] = Array.isArray(item) ? item : [number,item,"-"];
      const src = "assets/showcase-pages/" + project.slug + "/" + file + ".webp";
      const dark = ["102e66","29233a","201f34"].includes(paper) ||
        (project.slug==="zhuozai-ai" && file==="extra-3") ||
        (project.slug==="yanshuju" && file==="extra-2");
      const folio = paper==="-" ? "" : `<span class="folio ${place}" aria-hidden="true" style="background:${paper ? "#"+paper : "transparent"};color:${dark?"#fff":"#24343c"}">${number} / ${list.length}</span>`;
      return `<div class="media-image" data-image-state="waiting">
        <img data-src="${src}" alt="${escape(project.title + " · " + title)}"
             width="1200" height="900" decoding="async" loading="${index ? "lazy" : "eager"}">
        ${folio}<button class="retry-page" type="button" hidden>重新加载</button><span class="media-status"><span class="media-spinner" aria-hidden="true"></span><span class="media-label">图片加载中</span></span>
      </div>`;
    }).join("");
    const images = [...host.querySelectorAll("img")];
    const pending=new Map();
    function load(image) {
      const frame=image.parentElement;
      const full=image.dataset.src || image.dataset.original;
      if(!full)return;
      image.dataset.original=full;
      delete image.dataset.src;
      const compact=full.replace('assets/showcase-pages/','delivery/screen/');
      const thumb=full.replace('assets/showcase-pages/','delivery/thumb/');
      const status=frame.querySelector('.media-label');
      const retry=frame.querySelector('.retry-page');
      const token={};
      pending.set(image,token);
      let attempt=0;
      const valid=()=>!dead&&pending.get(image)===token;
      frame.dataset.imageState='loading';
      frame.setAttribute('aria-busy','true');
      retry.hidden=true;
      status.textContent='图片加载中';
      image.loading='eager';
      retry.onclick=()=>load(image);
      function failed(){
        if(!valid())return;
        if(attempt<2 && navigator.onLine!==false){
          attempt++;
          setTimeout(()=>request(attempt===1?compact:full),attempt*850);
          return;
        }
        frame.dataset.imageState=image.naturalWidth?'preview':'error';
        frame.removeAttribute('aria-busy');
        status.textContent='图片未能完整载入';
        retry.hidden=false;
      }
      function request(url){
        if(!valid())return;
        const file=new Image();
        file.fetchPriority=frame.getBoundingClientRect().top<innerHeight?'high':'low';
        let settled=false;
        const timer=setTimeout(()=>{if(valid()&&!settled)retry.hidden=false},12000);
        file.onerror=()=>{settled=true;clearTimeout(timer);failed()};
        file.onload=()=>{
          settled=true; clearTimeout(timer);
          if(!valid())return;
          image.src=file.src;
          frame.dataset.imageState='ready';
          frame.removeAttribute('aria-busy');
          retry.hidden=true;
          pending.delete(image);
        };
        file.src=url;
      }
      if(!image.naturalWidth)image.src=thumb;
      const desired=frame.clientWidth*(window.devicePixelRatio||1);
      request(desired<=1200?compact:full);
    }
    window.addEventListener('online',()=>{
      images.forEach(image=>{
        if(['error','preview','loading'].includes(image.parentElement.dataset.imageState))load(image);
      });
    },{signal:life.signal});
    const list = showcasePages[project.slug];
    if (Array.isArray(list[0])) {
      const slot = page.querySelector("#detail-count");
      const menu = document.createElement("select");
      menu.setAttribute("aria-label","跳转到作品页");
      list.forEach(([,title],i) => menu.add(new Option(String(i+1).padStart(2,"0")+"　"+title,i)));
      const label = document.createElement("span");
      slot.classList.add("page-picker");
      slot.replaceChildren(label,menu);
      function indicate(i) {
        menu.selectedIndex=i;
        label.textContent=String(i+1).padStart(2,"0")+" / "+list.length+" ▾";
      }
      indicate(0);
      menu.onchange=()=>{
        const i=menu.selectedIndex;
        const target=images[i];
        if(target.dataset.src) load(target);
        const gap=page.querySelector(".detail-toolbar").offsetHeight+12;
        scroller.scrollTop+=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top-gap;
        indicate(i);
      };
      const syncPage=()=>{
        const mid=scroller.getBoundingClientRect().top+Math.min(scroller.clientHeight*.5, page.querySelector(".detail-toolbar").offsetHeight+images[0].parentElement.clientHeight*.5);
        const current=images.findIndex(img=>img.parentElement.getBoundingClientRect().bottom>=mid);
        indicate(current<0 ? images.length-1 : current);
      };
      scroller.addEventListener("scroll",syncPage,{signal:life.signal,passive:true});
      resizeWatch(syncPage).observe(host);
    }
    host.addEventListener('click',event=>{
      const img=event.target;
      if(img.dataset.original && img.naturalWidth){
        if(!window.portfolioViewer?.open(img.dataset.original,img.alt,img))window.open(img.dataset.original,'_blank','noopener');
      }
    },{signal:life.signal});
    load(images[0]);
    if (!("IntersectionObserver" in window)) {
      images.slice(1).forEach(load);
      return;
    }
    const observer = intersectionWatch(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if(entry.target.dataset.src) load(entry.target);
        observer.unobserve(entry.target);
      }
    }, {root: scroller, rootMargin: "160px 0px"});
    images.slice(1).forEach(image => observer.observe(image));
  }

  const cases = works.filter(work => showcasePages[work.slug] || work.slug === "vibe-coding");
  const index = cases.findIndex(project => project.slug === slug);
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
    const project = cases[index];
    const back = "index.html#disk-" + project.slug;
    page.querySelectorAll('a[href="index.html#works"]').forEach((a) => {
      a.href = back;
      a.target = "_top";
    });
    const host = page.querySelector("#case-content");
    host.id = "showcase-pages";
    document.title = project.title + " \xB7 Design Showcase";
    page.querySelector("#detail-name").textContent = project.title;
    page.querySelector("#detail-count").textContent = String(index + 1).padStart(2, "0") + " / " + String(cases.length).padStart(2, "0");
    page.querySelector("#project").hidden = false;
    scroller.classList.add("is-" + project.slug);
    if (project.slug === "vibe-coding") {
      mountVibePlayer(host, life.signal);
    } else {
      displayPages(host, project);
    }
    const previous = cases[(index + cases.length - 1) % cases.length];
    const next = cases[(index + 1) % cases.length];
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
