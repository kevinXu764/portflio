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
  // deployments/my-work/releases/v12/cases/zhuozai/captures.js
  var captures = {
    "discover": {
      "width": 1232,
      "height": 1294,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "community-home": {
      "width": 1208,
      "height": 494,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "community-replay": {
      "width": 910,
      "height": 930,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "role-detail": {
      "width": 550,
      "height": 536,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "create-look": {
      "width": 1208,
      "height": 935,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "create-validation": {
      "width": 667,
      "height": 807,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "create-personality": {
      "width": 1208,
      "height": 807,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "create-confirm": {
      "width": 1208,
      "height": 672,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "create-first-chat": {
      "width": 876,
      "height": 718,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "chat-focus": {
      "width": 1208,
      "height": 718,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "chat-draft": {
      "width": 874,
      "height": 192,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "chat-waiting-detail": {
      "width": 874,
      "height": 192,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "chat-cancel": {
      "width": 874,
      "height": 676,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-from-chat": {
      "width": 550,
      "height": 683,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "call-connecting": {
      "width": 348,
      "height": 741,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "call-event": {
      "width": 1276,
      "height": 741,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "event-start-current": {
      "width": 286,
      "height": 413,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "event-progress-current": {
      "width": 286,
      "height": 413,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "event-success-current": {
      "width": 286,
      "height": 392,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "event-paused": {
      "width": 286,
      "height": 374,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "call-ended": {
      "width": 348,
      "height": 741,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-collection": {
      "width": 1232,
      "height": 1099,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-types": {
      "width": 1203,
      "height": 275,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-edit": {
      "width": 550,
      "height": 629,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-filter-controls": {
      "width": 312,
      "height": 50,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "memory-delete": {
      "width": 550,
      "height": 312,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-overview": {
      "width": 1208,
      "height": 685,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-full": {
      "width": 282,
      "height": 559,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-avatar": {
      "width": 282,
      "height": 392,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-small": {
      "width": 282,
      "height": 442,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-reply": {
      "width": 282,
      "height": 579,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-paused": {
      "width": 1208,
      "height": 685,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-hidden": {
      "width": 1208,
      "height": 685,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-character": {
      "width": 282,
      "height": 559,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "pet-collapsed": {
      "width": 93,
      "height": 93,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-setup-panel": {
      "width": 324,
      "height": 830,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-playing": {
      "width": 1208,
      "height": 830,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-play-controls": {
      "width": 875,
      "height": 82,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-transcript-detail": {
      "width": 877,
      "height": 195,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-finished": {
      "width": 885,
      "height": 1025,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-save": {
      "width": 550,
      "height": 307,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    },
    "theater-collection": {
      "width": 1232,
      "height": 976,
      "density": 2,
      "pins": [],
      "sourceViewport": 1440
    }
  };

  // deployments/my-work/releases/v12/cases/zhuozai/case.js
  var zhuozaiProject = { number: "01", slug: "zhuozai-ai", title: "\u684C\u5D3D AI", cnTitle: "AI \u966A\u4F34\u4EA7\u54C1\u8BBE\u8BA1", category: "AI \u966A\u4F34 \xB7 \u4EA7\u54C1\u4E0E\u4EA4\u4E92", year: "2026", role: "\u4EA7\u54C1\u4E0E\u4EA4\u4E92\u590D\u76D8", duration: "\u6301\u7EED\u8FED\u4EE3", description: "AI \u89D2\u8272\u4E92\u52A8\u65B9\u6848\uFF0C\u5305\u542B\u6587\u5B57\u4E0E\u89C6\u9891\u4EA4\u6D41\u3001\u5173\u7CFB\u4E8B\u4EF6\u3001\u8BB0\u5FC6\u6536\u85CF\u3001\u684C\u9762\u966A\u4F34\u548C\u53CC\u4EBA\u5267\u573A\u3002", challenge: "\u6587\u5B57\u3001\u89C6\u9891\u548C\u684C\u9762\u573A\u666F\u5207\u6362\u65F6\uFF0C\u5982\u4F55\u4FDD\u7559\u4EA4\u6D41\u5185\u5BB9\uFF0C\u5E76\u63D0\u4F9B\u4E2D\u65AD\u4E0E\u9000\u51FA\u64CD\u4F5C\uFF1F", approach: "\u6309\u89D2\u8272\u53D1\u73B0\u3001\u4EA4\u6D41\u3001\u8BB0\u5FC6\u4E0E\u684C\u9762\u63A7\u5236\u7EC4\u7EC7\u754C\u9762\uFF0C\u5C55\u793A\u5173\u952E\u64CD\u4F5C\u53CA\u5176\u524D\u540E\u72B6\u6001\u3002", outcomes: ["\u6587\u5B57\u4E0E\u89C6\u9891\u5171\u7528\u6D88\u606F\u548C\u8F93\u5165", "\u539F\u53E5\u6536\u85CF\u4E0E\u8BB0\u5FC6\u6574\u7406", "\u684C\u9762\u5F62\u6001\u4E0E\u6682\u505C\u6062\u590D"], tone: "#ffe344", coverStyle: "companion", mark: "Z\u201401" };
  var base = "cases/zhuozai/media/";
  function shot(name, alt, cls = "", caption = "") {
    const m = captures[name];
    if (!m) throw Error("Missing capture: " + name);
    const src = base + "flows/" + name + ".webp";
    const focus = captures[name + "-focus"], display = focus ? base + "flows/" + name + "-focus.webp" : src, dm = focus || m;
    return `<figure class="zz-shot ${cls}" style="--capture-width:${dm.width}px"><div class="zz-media-viewport">${imageLink({ src, displaySrc: display, alt, width: dm.width, height: dm.height, className: "zz-image" })}</div>${caption ? `<figcaption>${caption}</figcaption>` : ""}</figure>`;
  }
  var chapter = (title, lead) => `<header class="zz-chapter-head"><h2>${title}</h2><p>${lead}</p></header>`;
  var note = (title, text) => `<p class="zz-note"><strong>${title}\u3002</strong>${text}</p>`;
  var label = (n, title) => `<div class="zz-panel-label"><span aria-hidden="true">${n}</span><h3>${title}</h3></div>`;
  var nav = [["context", "\u4EA7\u54C1\u5B9A\u4F4D"], ["meet", "\u89D2\u8272\u53D1\u73B0"], ["chat", "\u6587\u5B57\u5BF9\u8BDD"], ["call", "\u89C6\u9891\u4E0E\u4E8B\u4EF6"], ["memory", "\u5171\u540C\u8BB0\u5FC6"], ["pet", "\u684C\u9762\u966A\u4F34"], ["theater", "\u53CC\u4EBA\u5267\u573A"]];
  function renderZhuozaiCase() {
    return `<div class="zz-case">
<header class="zz-cover" id="zz-top">
 <div class="zz-cover-title"><div><h1 id="zz-title">\u684C\u5D3D <span>AI</span></h1></div><div class="zz-cover-intro"><p>\u89D2\u8272\u4EA4\u6D41\u4E0E\u65E5\u5E38\u966A\u4F34</p><span>\u5305\u542B\u6587\u5B57\u4E0E\u89C6\u9891\u4EA4\u6D41\u3001\u5173\u7CFB\u4E8B\u4EF6\u3001\u8BB0\u5FC6\u6536\u85CF\u3001\u684C\u9762\u966A\u4F34\u4E0E\u53CC\u4EBA\u5267\u573A\u3002</span><button type="button" data-case-jump="zz-call">\u67E5\u770B\u89C6\u9891\u4E0E\u4E8B\u4EF6 <span aria-hidden="true">\u2197</span></button></div></div>
 <div class="zz-cover-stage">${shot("call-event", "\u684C\u5D3D\u89C6\u9891\u901A\u8BDD\uFF1A\u89D2\u8272\u3001\u6D88\u606F\u4E0E\u72EC\u7ACB\u4E8B\u4EF6\u7A97\u53E3", "zz-cover-ui")}</div>
 <p class="zz-cover-caption">\u4EA7\u54C1\u4E0E\u4EA4\u4E92\u8BBE\u8BA1<span>\u70B9\u51FB\u754C\u9762\u53EF\u67E5\u770B\u539F\u56FE</span></p>
</header>
<figure class="zz-ui-collection" aria-label="\u684C\u5D3D AI \u754C\u9762\u9526\u96C6">${imageLink({ src: base + "ui-collection.png", displaySrc: base + "ui-collection.webp", alt: "\u684C\u5D3D AI \u754C\u9762\u9526\u96C6\uFF1A\u57FA\u4E8E branch3 v0.4 \u7684 1440 \u5BBD Web \u754C\u9762\uFF0C\u5305\u542B\u89D2\u8272\u53D1\u73B0\u3001\u521B\u5EFA\u3001\u6587\u5B57\u4EA4\u6D41\u3001\u72EC\u7ACB\u901A\u8BDD\u6D6E\u5C42\u3001\u684C\u9762\u966A\u4F34\u4E0E\u53CC\u4EBA\u5267\u573A", width: 2400, height: 1440, className: "zz-collection-image" })}</figure>
<nav class="zz-toc" aria-label="\u684C\u5D3D\u6848\u4F8B\u7AE0\u8282">${nav.map(([id, t]) => `<button type="button" data-case-jump="zz-${id}">${t}</button>`).join("")}</nav>
<section id="zz-context" class="zz-section zz-context">
${chapter("\u4EA7\u54C1\u5B9A\u4F4D", "\u9762\u5411\u89D2\u8272\u4E92\u52A8\u573A\u666F\uFF0C\u63D0\u4F9B\u89D2\u8272\u53D1\u73B0\u3001\u6587\u5B57\u4E0E\u89C6\u9891\u4EA4\u6D41\u3001\u8BB0\u5FC6\u6536\u85CF\u548C\u684C\u9762\u966A\u4F34\u3002")}
<dl class="zz-context-decisions"><div><dt>\u4EA4\u6D41\u8854\u63A5</dt><dd>\u6587\u5B57\u4E0E\u89C6\u9891\u5171\u7528\u6D88\u606F\u548C\u8F93\u5165\uFF1B\u89D2\u8272\u56DE\u590D\u53EF\u6536\u85CF\u4E3A\u5171\u540C\u8BB0\u5FC6\uFF0C\u4F9B\u540E\u7EED\u6574\u7406\u4E0E\u67E5\u627E\u3002</dd></div><div><dt>\u64CD\u4F5C\u63A7\u5236</dt><dd>\u7B49\u5F85\u56DE\u5E94\u65F6\u53EF\u4E2D\u65AD\uFF0C\u5173\u7CFB\u4E8B\u4EF6\u53EF\u9000\u51FA\uFF0C\u684C\u9762\u89D2\u8272\u53EF\u6682\u505C\u3001\u9690\u85CF\u6216\u6536\u8D77\u3002</dd></div></dl>
<div class="zz-journey">${[["\u8BA4\u8BC6\u89D2\u8272", "\u63A8\u8350\u6216\u521B\u5EFA", "meet"], ["\u5F00\u59CB\u4EA4\u6D41", "\u6587\u5B57\u4E0E\u89C6\u9891", "chat"], ["\u7ECF\u5386\u4E8B\u4EF6", "\u56DE\u5E94\u4E0E\u9000\u51FA", "call"], ["\u7559\u4E0B\u8BB0\u5FC6", "\u6536\u85CF\u4E0E\u6574\u7406", "memory"], ["\u65E5\u5E38\u966A\u4F34", "\u5F62\u6001\u4E0E\u63A7\u5236", "pet"]].map(([t, d, id]) => `<button data-case-jump="zz-${id}"><strong>${t}</strong><small>${d}</small><span aria-hidden="true">\u2197</span></button>`).join("")}</div>
</section>
<section id="zz-meet" class="zz-section zz-meet">
${chapter("\u89D2\u8272\u53D1\u73B0\u4E0E\u521B\u5EFA", "\u9009\u62E9\u5DF2\u6709\u89D2\u8272\uFF0C\u6216\u5206\u6B65\u521B\u5EFA\u81EA\u5DF1\u7684\u89D2\u8272\uFF0C\u968F\u540E\u8FDB\u5165\u540C\u4E00\u5957\u4EA4\u6D41\u4F53\u9A8C\u3002")}
<div class="zz-discover-layout"><div class="zz-discover-display">${shot("discover", "\u53D1\u73B0\u9996\u9875\uFF1A\u7834\u5F62\u4E3B\u89C6\u89C9\u3001\u516B\u4F4D\u5706\u5F62\u89D2\u8272\u3001\u5206\u7C7B\u641C\u7D22\u4E0E\u53CC\u89D2\u8272\u4F5C\u54C1\u793E\u533A")}</div><div class="zz-discover-notes"><h3>\u89D2\u8272\u4FE1\u606F\u4E0E\u4EA4\u6D41\u5165\u53E3</h3>${note("\u63A8\u8350\u4E0E\u7B5B\u9009", "\u516B\u4F4D\u89D2\u8272\u4EE5\u5706\u5F62\u5934\u50CF\u6392\u5217\uFF0C\u53EF\u6309\u5206\u7C7B\u6D4F\u89C8\u6216\u641C\u7D22\uFF1B\u8BE6\u60C5\u9875\u5C55\u793A\u89D2\u8272\u8BBE\u5B9A\u3002")}${shot("role-detail", "\u89D2\u8272\u8BE6\u60C5\uFF1A\u67E5\u770B\u8BBE\u5B9A\u3001\u5F00\u59CB\u804A\u5929\u3001\u9080\u8BF7\u5230\u684C\u9762", "zz-role-detail")}${note("\u804A\u5929\u4E0E\u684C\u9762\u5165\u53E3", "\u67E5\u770B\u8BBE\u5B9A\u540E\uFF0C\u53EF\u4EE5\u5F00\u59CB\u804A\u5929\uFF0C\u4E5F\u53EF\u4EE5\u9080\u8BF7\u89D2\u8272\u5230\u684C\u9762\u3002")}</div></div>
<div class="zz-subtitle"><h3>\u5206\u6B65\u521B\u5EFA\u89D2\u8272</h3><p>\u5F62\u8C61\u3001\u6027\u683C\u4E0E\u786E\u8BA4\u5206\u5F00\u5904\u7406\uFF0C\u6BCF\u4E00\u6B65\u4FDD\u7559\u9884\u89C8\u3002</p></div>
<div class="zz-creation-story">${[["create-look", "1", "\u9009\u62E9\u5F62\u8C61", "\u9009\u62E9\u9884\u7F6E\u5F62\u8C61\uFF0C\u6216\u4F7F\u7528\u81EA\u5DF1\u7684\u56FE\u7247\u3002"], ["create-personality", "2", "\u8865\u5145\u6027\u683C", "\u586B\u5199\u540D\u5B57\u4E0E\u80CC\u666F\uFF0C\u8FD4\u56DE\u4E0A\u4E00\u6B65\u4ECD\u53EF\u7EE7\u7EED\u4FEE\u6539\u3002"], ["create-confirm", "3", "\u786E\u8BA4\u521B\u5EFA", "\u96C6\u4E2D\u590D\u6838\u8BBE\u5B9A\uFF0C\u63D0\u524D\u8BF4\u660E\u62DF\u5B9A\u6D88\u8017\u4E0E\u9996\u6B21\u5BF9\u8BDD\u53BB\u5411\u3002"]].map(([im, n, t, d]) => `<article>${label(n, t)}${shot(im, t + "\u7684\u5B9E\u9645\u754C\u9762")}<p>${d}</p></article>`).join("")}</div>
<details class="zz-support" open><summary>\u8349\u7A3F\u3001\u6821\u9A8C\u4E0E\u9996\u6B21\u5BF9\u8BDD <span>\uFF0B</span></summary><div class="zz-support-grid">${shot("create-validation", "\u5FC5\u586B\u5185\u5BB9\u7F3A\u5931\u65F6\uFF0C\u8868\u5355\u5185\u63D0\u793A\u5E76\u805A\u7126\u5F85\u8865\u5B57\u6BB5", "", "\u5FC5\u586B\u5185\u5BB9\u5C31\u5730\u63D0\u793A\uFF0C\u4FDD\u7559\u5DF2\u586B\u5199\u5185\u5BB9\u3002")}${shot("create-first-chat", "\u89D2\u8272\u521B\u5EFA\u6D41\u7A0B\u8854\u63A5\u9884\u7F6E\u5C0F\u82BD\u7684\u9996\u6B21\u5BF9\u8BDD", "", "\u786E\u8BA4\u540E\u8FDB\u5165\u9996\u6B21\u5BF9\u8BDD\uFF0C\u7531\u89D2\u8272\u95EE\u5019\u627F\u63A5\u3002")}</div><p>\u7EE7\u7EED\u8349\u7A3F\u5C55\u793A\u9884\u7F6E\u8BBE\u5B9A\uFF1B\u5F53\u524D\u521B\u5EFA\u8868\u5355\u53EF\u8FD4\u56DE\u4FEE\u6539\u3002</p></details>
</section>
<section id="zz-chat" class="zz-section zz-chat">
${chapter("\u6587\u5B57\u5BF9\u8BDD", "\u8BDD\u9898\u5EFA\u8BAE\u5148\u8FDB\u5165\u8349\u7A3F\uFF0C\u7B49\u5F85\u56DE\u5E94\u65F6\u53EF\u4E2D\u65AD\uFF1B\u6587\u5B57\u4E0E\u89C6\u9891\u5207\u6362\u4FDD\u7559\u5F53\u524D\u8F93\u5165\u3002")}
<div class="zz-chat-layout"><div class="zz-chat-art">${shot("chat-focus", "\u6587\u5B57\u804A\u5929\u4E3B\u754C\u9762\uFF1A\u6D88\u606F\u3001\u6536\u85CF\u5165\u53E3\u548C\u8BDD\u9898\u5EFA\u8BAE")}</div><div class="zz-chat-notes">${note("\u8BDD\u9898\u5EFA\u8BAE", "\u8BDD\u9898\u5148\u8FDB\u5165\u53EF\u7F16\u8F91\u8F93\u5165\u6846\uFF0C\u786E\u8BA4\u540E\u518D\u53D1\u9001\uFF1B\u5207\u6362\u6587\u5B57\u4E0E\u89C6\u9891\u65F6\u4FDD\u7559\u5F53\u524D\u8F93\u5165\u3002")}${note("\u56DE\u5E94\u4E2D\u65AD", "\u56DE\u5E94\u4E2D\u63D0\u4F9B\u201C\u505C\u6B62\u56DE\u5E94\u201D\uFF0C\u4E2D\u6B62\u540E\u6062\u590D\u8F93\u5165\uFF0C\u5E76\u8BF4\u660E\u672A\u5B8C\u6210\u56DE\u5E94\u7684\u9000\u56DE\u89C4\u5219\u3002")}${shot("chat-waiting-detail", "\u7B49\u5F85\u56DE\u590D\u65F6\u8F93\u5165\u533A\u57DF\u51FA\u73B0\u505C\u6B62\u56DE\u5E94\u5165\u53E3", "zz-detail-strip")}${note("\u6D88\u606F\u6536\u85CF", "\u4ECE\u89D2\u8272\u56DE\u590D\u8FDB\u5165\u6536\u85CF\u8868\u5355\uFF0C\u81EA\u52A8\u5E26\u5165\u539F\u53E5\u4E0E\u89D2\u8272\uFF0C\u51CF\u5C11\u91CD\u590D\u8F93\u5165\u3002")}<div class="zz-draft-proof">${shot("chat-draft", "\u672A\u53D1\u9001\u8349\u7A3F\u7684\u53EF\u7F16\u8F91\u8F93\u5165\u72B6\u6001")}</div></div></div>
<p class="zz-inline-rule"><strong>\u8F93\u5165\u786E\u8BA4\u3002</strong>\u8BED\u97F3\u8F6C\u5199\u6837\u4F8B\u5148\u8FDB\u5165\u8349\u7A3F\uFF0C\u7531\u7528\u6237\u786E\u8BA4\u53D1\u9001\uFF1B\u8F93\u5165\u6CD5\u7EC4\u5408\u6001\u4E0D\u4F1A\u88AB Enter \u8BEF\u63D0\u4EA4\u3002</p>
</section>
<section id="zz-call" class="zz-section zz-call">
${chapter("\u89C6\u9891\u901A\u8BDD\u4E0E\u5173\u7CFB\u4E8B\u4EF6", "\u89D2\u8272\u753B\u9762\u3001\u6D88\u606F\u8F93\u5165\u548C\u4E8B\u4EF6\u8FDB\u5EA6\u5206\u533A\u5C55\u793A\uFF0C\u4E8B\u4EF6\u72B6\u6001\u53D8\u5316\u65F6\u4FDD\u6301\u901A\u8BDD\u5E03\u5C40\u3002")}
<div class="zz-call-regions"><span>\u89D2\u8272\u753B\u9762</span><span>\u6D88\u606F\u4E0E\u8F93\u5165</span><span>\u4E8B\u4EF6\u8D77\u56E0\u4E0E\u8FDB\u5EA6</span></div>
${shot("call-event", "\u89C6\u9891\u901A\u8BDD\u5E03\u5C40\uFF1A\u72EC\u7ACB iPhone \u5F0F\u624B\u673A\u6D6E\u7A97\u3001\u8FDE\u7EED\u6D88\u606F\u548C\u4E8B\u4EF6\u5361\u7247", "zz-call-main")}
<p class="zz-call-explanation">iPhone \u5F0F\u624B\u673A\u6846\u60AC\u6D6E\u5728\u9875\u9762\u4E0A\u65B9\uFF0C\u4E0E\u6D88\u606F\u5361\u3001\u4E8B\u4EF6\u5361\u5E76\u5217\u3002\u4E8B\u4EF6\u5F00\u59CB\u3001\u63A8\u8FDB\u548C\u7ED3\u675F\u65F6\uFF0C\u624B\u673A\u5C3A\u5BF8\u4E0E\u6BD4\u4F8B\u4FDD\u6301\u4E0D\u53D8\uFF1B\u6587\u5B57\u4E0E\u89C6\u9891\u5171\u4EAB\u6D88\u606F\u548C\u540C\u4E00\u4E2A\u8F93\u5165\u6846\u3002</p>
<div class="zz-subtitle"><h3>\u4E8B\u4EF6\u7684\u4E09\u4E2A\u72B6\u6001</h3><p>\u8D77\u56E0\u6301\u7EED\u53EF\u89C1\uFF0C\u56DE\u5E94\u66F4\u65B0\u8FDB\u5EA6\uFF0C\u5B8C\u6210\u540E\u56DE\u5230\u65E5\u5E38\u4EA4\u6D41\u3002</p></div>
<div class="zz-event-story">${[["event-start-current", "1", "\u8BF4\u660E\u8D77\u56E0"], ["event-progress-current", "2", "\u53CD\u9988\u56DE\u5E94"], ["event-success-current", "3", "\u5B8C\u6210\u4E8B\u4EF6"]].map(([im, n, t]) => `<article>${label(n, t)}${shot(im, t + "\u7684\u4E8B\u4EF6\u5361\u7247")}</article>`).join("")}</div>
<div class="zz-event-policy"><div><h3>\u4E8B\u4EF6\u7ED3\u679C\u4E0E\u9000\u51FA</h3><p>\u4E8B\u4EF6\u8FDB\u884C\u4E2D\u53EF\u4EE5\u9000\u51FA\uFF0C\u6682\u65F6\u6401\u7F6E\u65F6\u4ECD\u53EF\u7EE7\u7EED\u804A\u5929\u3002\u7ED3\u679C\u53CD\u9988\u533A\u5206\u522B\u8BF4\u660E\u6210\u529F\u4E0E\u672A\u5B8C\u6210\u65F6\u7684\u4EB2\u5BC6\u5EA6\u53D8\u5316\u3002</p><p class="zz-small">\u793A\u4F8B\u7ED3\u679C\uFF1A\u6210\u529F\u589E\u52A0 6 \u70B9\u4EB2\u5BC6\u5EA6\uFF0C\u6682\u65F6\u6401\u7F6E\u4FDD\u6301\u4E0D\u53D8\u3002</p></div>${shot("event-paused", "\u4E8B\u4EF6\u6682\u65F6\u6401\u7F6E\uFF0C\u4EB2\u5BC6\u5EA6\u4E0D\u53D8\uFF0C\u53EF\u4EE5\u7EE7\u7EED\u65E5\u5E38\u804A\u5929")}</div>
<details class="zz-support" open><summary>\u8FDE\u63A5\u3001\u7ED3\u675F\u4E0E\u8FD4\u56DE\u804A\u5929 <span>\uFF0B</span></summary><div class="zz-support-grid">${shot("call-connecting", "\u6B63\u5728\u8FDE\u63A5\uFF1A\u72B6\u6001\u53EF\u89C1\uFF0C\u63A5\u901A\u524D\u6682\u4E0D\u8F93\u5165", "", "\u8FDE\u63A5\u53EF\u53D6\u6D88\uFF0C\u63A5\u901A\u540E\u6062\u590D\u8F93\u5165\u3002")}${shot("call-ended", "\u7ED3\u675F\u901A\u8BDD\uFF1A\u56DE\u5230\u804A\u5929\u6216\u518D\u6B21\u62E8\u6253", "", "\u6302\u65AD\u540E\u53EF\u4EE5\u8FD4\u56DE\u804A\u5929\uFF0C\u6216\u518D\u6B21\u62E8\u6253\u3002")}</div></details>
</section>
<section id="zz-memory" class="zz-section zz-memory">
${chapter("\u5171\u540C\u8BB0\u5FC6", "\u4ECE\u89D2\u8272\u56DE\u590D\u8FDB\u5165\u6536\u85CF\u8868\u5355\uFF0C\u4FDD\u5B58\u539F\u53E5\u4E0E\u6765\u6E90\uFF0C\u5E76\u6309\u89D2\u8272\u3001\u7C7B\u522B\u548C\u5173\u952E\u8BCD\u67E5\u627E\u3002")}
<div class="zz-memory-flow"><span>\u6536\u85CF\u539F\u53E5</span><i aria-hidden="true">\u2192</i><span>\u7F16\u8F91\u8BB0\u5FC6</span><i aria-hidden="true">\u2192</i><span>\u5206\u7C7B\u67E5\u627E</span></div>
<div class="zz-memory-cards">${shot("memory-collection", "\u5171\u540C\u8BB0\u5FC6\u603B\u89C8\uFF1A\u65E5\u5E38\u788E\u7247\u3001\u5171\u540C\u7EA6\u5B9A\u3001\u5FC3\u52A8\u65F6\u523B\u4E0E\u660E\u4FE1\u7247\u5361\u7247")}</div>
<div class="zz-memory-edit"><div>${shot("memory-edit", "\u7F16\u8F91\u5171\u540C\u8BB0\u5FC6\uFF1A\u6807\u9898\u3001\u89D2\u8272\u3001\u5206\u7C7B\u4E0E\u539F\u53E5\u5185\u5BB9")}</div><div><h3>\u8BB0\u5FC6\u7F16\u8F91\u4E0E\u7B5B\u9009</h3><p>\u6536\u85CF\u8868\u5355\u5E26\u5165\u89D2\u8272\u3001\u539F\u53E5\u4E0E\u65F6\u95F4\uFF0C\u6807\u9898\u548C\u5185\u5BB9\u4ECD\u53EF\u7F16\u8F91\uFF1B\u56DE\u770B\u65F6\uFF0C\u89D2\u8272\u3001\u7C7B\u522B\u4E0E\u5173\u952E\u8BCD\u53EF\u4EE5\u7EC4\u5408\u7B5B\u9009\u3002</p><div class="zz-memory-search">${shot("memory-filter-controls", "\u5171\u540C\u8BB0\u5FC6\u7B5B\u9009\uFF1A\u89D2\u8272\u6F84\u590F\u4E0E\u5173\u952E\u8BCD\u65E5\u843D")}</div></div></div>
<details class="zz-support" open><summary>\u539F\u53E5\u6765\u6E90\u4E0E\u5220\u9664\u786E\u8BA4 <span>\uFF0B</span></summary><div class="zz-support-grid">${shot("memory-from-chat", "\u4ECE\u804A\u5929\u8FDB\u5165\u6536\u85CF\u8868\u5355\uFF0C\u5E26\u5165\u89D2\u8272\u3001\u539F\u53E5\u548C\u6765\u6E90\u65F6\u95F4", "", "\u539F\u53E5\u4E0E\u6765\u6E90\u4E00\u8D77\u5E26\u5165\uFF0C\u4ECD\u53EF\u8865\u5145\u7F16\u8F91\u3002")}${shot("memory-delete", "\u5220\u9664\u5171\u540C\u8BB0\u5FC6\u524D\uFF0C\u786E\u8BA4\u53BB\u7559\u5E76\u63D0\u4F9B\u53D6\u6D88\u5165\u53E3", "zz-compact-shot", "\u5220\u9664\u524D\u660E\u786E\u786E\u8BA4\uFF0C\u63D0\u4F9B\u53D6\u6D88\u5165\u53E3\u3002")}</div></details>
</section>
<section id="zz-pet" class="zz-section zz-pet">
${chapter("\u684C\u9762\u966A\u4F34", "\u63D0\u4F9B\u5168\u8EAB\u3001\u5934\u50CF\u4E0E\u8F7B\u5DE7\u4E09\u79CD\u663E\u793A\u6A21\u5F0F\uFF0C\u652F\u6301\u62D6\u52A8\u3001\u5FEB\u6377\u4EA4\u6D41\u3001\u6682\u505C\u548C\u6536\u8D77\u3002")}
<div class="zz-pet-scene">${shot("pet-overview", "\u684C\u9762\u966A\u4F34\u573A\u666F\uFF1A\u53EF\u79FB\u52A8\u89D2\u8272\u3001\u56DE\u590D\u6C14\u6CE1\u548C\u966A\u4F34\u63A7\u5236\u5668")}</div>
<div class="zz-subtitle"><h3>\u663E\u793A\u6A21\u5F0F\u4E0E\u5171\u7528\u64CD\u4F5C</h3><p>\u5F62\u6001\u6539\u53D8\u663E\u793A\u9762\u79EF\uFF0C\u8F93\u5165\u3001\u89D2\u8272\u9009\u62E9\u548C\u6682\u505C\u64CD\u4F5C\u4FDD\u6301\u4E00\u81F4\u3002</p></div>
<div class="zz-pet-modes">${[["pet-full", "\u5168\u8EAB\u6A21\u5F0F", "\u5B8C\u6574\u5C55\u793A\u89D2\u8272\u7ACB\u7ED8\u4E0E\u63A7\u5236\u5668\u3002"], ["pet-avatar", "\u5934\u50CF\u6A21\u5F0F", "\u4EE5\u5934\u50CF\u663E\u793A\u89D2\u8272\uFF0C\u51CF\u5C11\u7EB5\u5411\u5360\u7528\u3002"], ["pet-small", "\u8F7B\u5DE7\u6A21\u5F0F", "\u7F29\u5C0F\u5F62\u8C61\uFF0C\u4FDD\u7559\u6C14\u6CE1\u4E0E\u5FEB\u6377\u4EA4\u6D41\u3002"]].map(([im, t, d]) => `<article><h3>${t}</h3><div class="zz-pet-device">${shot(im, t + "\u7684\u89D2\u8272\u5F62\u8C61\u4E0E\u63A7\u5236\u5668")}</div><p>${d}</p></article>`).join("")}</div>
<div class="zz-pet-control"><div><h3>\u6682\u505C\u3001\u9690\u85CF\u4E0E\u6536\u8D77</h3><div class="zz-control-list"><p><strong>\u6682\u505C</strong><span>\u6682\u505C\u52A8\u4F5C\uFF0C\u4FDD\u7559\u8F93\u5165\u4E0E\u63A7\u5236\u3002</span></p><p><strong>\u9690\u85CF\u63A7\u5236\u5668</strong><span>\u9690\u85CF\u63A7\u5236\u5668\uFF0C\u4FDD\u7559\u89D2\u8272\u4E0E\u6062\u590D\u5165\u53E3\u3002</span></p><p><strong>\u6536\u8D77</strong><span>\u7F29\u6210\u5C0F\u89D2\u8272\uFF0C\u5C55\u5F00\u540E\u6062\u590D\u539F\u6A21\u5F0F\u3002</span></p><p><strong>\u79FB\u52A8\u4E0E\u4EA4\u6D41</strong><span>\u62D6\u52A8\u8C03\u6574\u4F4D\u7F6E\uFF0C\u5FEB\u6377\u8F93\u5165\u6216\u8FDB\u5165\u5B8C\u6574\u804A\u5929\u3002</span></p></div></div><div class="zz-collapse-evidence">${shot("pet-collapsed", "\u684C\u9762\u89D2\u8272\u6536\u8D77\u540E\u7684\u5B9E\u9645\u72B6\u6001")}<p>\u6536\u8D77\u540E\uFF0C\u4FDD\u7559\u5C55\u5F00\u5165\u53E3\u3002</p></div></div>
<details class="zz-support" open><summary>\u5FEB\u6377\u56DE\u5E94\u3001\u6682\u505C\u4E0E\u9690\u85CF\u6062\u590D <span>\uFF0B</span></summary><div class="zz-support-grid">${shot("pet-reply", "\u684C\u9762\u5FEB\u6377\u4EA4\u6D41\u540E\u7684\u6C14\u6CE1\u56DE\u5E94", "zz-compact-shot")}${shot("pet-paused", "\u6682\u505C\u52A8\u4F5C\u540E\u7684\u9876\u90E8\u72B6\u6001\u4E0E\u7EE7\u7EED\u966A\u4F34\u5165\u53E3")}${shot("pet-hidden", "\u9690\u85CF\u7C89\u8272\u63A7\u5236\u5668\u540E\uFF0C\u573A\u666F\u5185\u4FDD\u7559\u663E\u793A\u63A7\u5236\u5668\u5165\u53E3")}${shot("pet-character", "\u5207\u6362\u89D2\u8272\u540E\u7684\u5F62\u8C61\u3001\u95EE\u5019\u4E0E\u804A\u5929\u5165\u53E3", "zz-compact-shot")}</div><p>\u652F\u6301\u62D6\u52A8\u548C\u65B9\u5411\u952E\u5FAE\u8C03\u3002</p></details>
</section>
<section id="zz-theater" class="zz-section zz-theater">
${chapter("\u53CC\u4EBA\u5267\u573A", "\u9009\u62E9\u4E24\u4F4D\u89D2\u8272\u3001\u573A\u666F\u4E0E\u5F00\u573A\u60C5\u8282\uFF0C\u64AD\u653E\u5BF9\u767D\uFF1B\u6F14\u51FA\u5B8C\u6210\u540E\u547D\u540D\u5E76\u6536\u85CF\u3002")}
<div class="zz-theater-stage">${shot("theater-playing", "\u53CC\u4EBA\u5267\u573A\uFF1A\u53CC\u89D2\u8272\u3001\u573A\u666F\u3001\u5F53\u524D\u53F0\u8BCD\u3001\u9EC4\u8272\u8BBE\u7F6E\u533A\u4E0E\u7D2B\u8272\u64AD\u653E\u63A7\u5236")}<p class="zz-stage-caption">\u6A21\u7CCA\u80CC\u666F\u8425\u9020\u573A\u666F\uFF0C\u5F53\u524D\u8BF4\u8BDD\u8005\u4E0E\u53F0\u8BCD\u4FDD\u6301\u5BF9\u5E94\u3002</p></div>
<div class="zz-theater-story"><article>${label("1", "\u8BBE\u5B9A\u6545\u4E8B")}<div class="zz-setup-evidence">${shot("theater-setup-panel", "\u9009\u62E9\u573A\u666F\u3001\u7F16\u8F91\u5F00\u573A\u5E76\u9080\u8BF7\u4E24\u4F4D\u4E0D\u540C\u89D2\u8272")}</div><p>\u9884\u7F6E\u573A\u666F\u63D0\u4F9B\u8D77\u70B9\uFF0C\u5F00\u573A\u4E0E\u89D2\u8272\u7531\u7528\u6237\u51B3\u5B9A\u3002</p></article><article>${label("2", "\u63A7\u5236\u6F14\u51FA")}<div class="zz-play-evidence">${shot("theater-play-controls", "\u5267\u573A\u7684\u6682\u505C\u3001\u524D\u540E\u53E5\u3001\u901F\u5EA6\u4E0E\u53F0\u8BCD\u63A7\u5236")}${shot("theater-transcript-detail", "\u5C55\u5F00\u5DF2\u53D1\u751F\u7684\u4E09\u53E5\u53F0\u8BCD\uFF0C\u56DE\u770B\u89D2\u8272\u4E0E\u4E0A\u4E0B\u6587")}</div><p>\u6682\u505C\u3001\u56DE\u770B\u4E0E\u8C03\u901F\uFF0C\u53F0\u8BCD\u8BB0\u5F55\u4FDD\u7559\u4E0A\u4E0B\u6587\u3002</p></article><article>${label("3", "\u547D\u540D\u5E76\u6536\u85CF")}${shot("theater-save", "\u6F14\u51FA\u7ED3\u675F\u540E\uFF0C\u4E3A\u6545\u4E8B\u547D\u540D\u5E76\u786E\u8BA4\u6536\u85CF")}<p>\u6F14\u51FA\u5B8C\u6210\u540E\u5F00\u653E\u547D\u540D\u4E0E\u6536\u85CF\u5165\u53E3\uFF0C\u518D\u5230\u672C\u5730\u4F5C\u54C1\u67E5\u770B\u56DE\u653E\u3002</p></article></div>
<div class="zz-support-grid">${shot("theater-finished", "\u7B2C\u516D\u53E5\u7ED3\u675F\u540E\u663E\u793A\u6F14\u51FA\u5B8C\u6210\uFF0C\u6536\u85CF\u5165\u53E3\u53EF\u7528", "", "\u6F14\u51FA\u524D\u4E0E\u8FDB\u884C\u4E2D\u4E0D\u53EF\u6536\u85CF\uFF0C\u5B8C\u6210\u540E\u518D\u547D\u540D\u3002")}${shot("theater-collection", "\u672C\u5730\u4F5C\u54C1\u4E2D\u7684\u53CC\u89D2\u8272\u6545\u4E8B\u4E0E\u56DE\u653E\u5165\u53E3", "", "\u672C\u5730\u4F5C\u54C1\u4FDD\u7559\u89D2\u8272\u3001\u573A\u666F\u4E0E\u56DE\u653E\u5165\u53E3\u3002")}</div><div class="zz-subtitle"><h3>\u793E\u533A\u4F5C\u54C1\u6D4F\u89C8</h3><p>\u9996\u9875\u5C55\u793A\u56DB\u4E2A\u53CC\u89D2\u8272\u793A\u4F8B\u4F5C\u54C1\uFF0C\u53EF\u6309\u7CBE\u9009\u3001\u6700\u8FD1\u4E0A\u65B0\u4E0E\u6CBB\u6108\u5206\u7C7B\u7B5B\u9009\uFF0C\u5E76\u8FDB\u5165\u72EC\u7ACB\u56DE\u653E\u3002</p></div>${shot("community-home", "\u9996\u9875\u4F5C\u54C1\u793E\u533A\uFF1A\u56DB\u4E2A\u53CC\u89D2\u8272\u6545\u4E8B\u3001\u4F5C\u8005\u3001\u5206\u7C7B\u7B5B\u9009\u4E0E\u64AD\u653E\u5165\u53E3")}<div class="zz-subtitle"><h3>\u4F5C\u54C1\u56DE\u653E\u4E0E\u521B\u4F5C\u5165\u53E3</h3><p>\u56DE\u653E\u9875\u5C55\u793A\u89D2\u8272\u3001\u573A\u666F\u548C\u5B8C\u6574\u53F0\u8BCD\uFF0C\u63D0\u4F9B\u64AD\u653E\u63A7\u5236\u4E0E\u53CC\u4EBA\u5267\u573A\u521B\u4F5C\u5165\u53E3\u3002</p></div>${shot("community-replay", "\u793E\u533A\u4F5C\u54C1\u72EC\u7ACB\u56DE\u653E\uFF1A\u53CC\u89D2\u8272\u3001\u64AD\u653E\u63A7\u5236\u3001\u5B8C\u6574\u516D\u53E5\u53F0\u8BCD\u4E0E\u521B\u4F5C\u5165\u53E3")}
</section>
<footer class="zz-end"><p>\u684C\u5D3D AI</p><div><button data-case-jump="zz-top">\u8FD4\u56DE\u5F00\u5934 \u2191</button><button data-case-next>\u4E0B\u4E00\u4E2A\u4F5C\u54C1 \u2197</button></div></footer>

</div>`;
  }
  function bindZhuozaiCase(host) {
    const scroller2 = host.closest(".detail-view"), toc = host.querySelector(".zz-toc");
    const links = [...toc.querySelectorAll("[data-case-jump]")];
    const indicator = document.createElement("span");
    indicator.className = "zz-toc-indicator";
    indicator.setAttribute("aria-hidden", "true");
    toc.append(indicator);
    const sections2 = links.map((link) => host.querySelector("#" + link.dataset.caseJump));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, active2 = null, recenter = false;
    function trackChapter() {
      frame = 0;
      if (host.hidden || scroller2.hidden) return;
      const toolbar = scroller2.querySelector(".detail-toolbar");
      const readingLine = scroller2.getBoundingClientRect().top + toolbar.offsetHeight + toc.offsetHeight + 24;
      let current = sections2[0];
      for (const section of sections2) {
        if (section.getBoundingClientRect().top <= readingLine) current = section;
        else break;
      }
      if (scroller2.scrollHeight - scroller2.clientHeight - scroller2.scrollTop <= 3) current = sections2[sections2.length - 1];
      const changed = current !== active2;
      if (changed) {
        active2 = current;
        links.forEach((link) => {
          const on = link.dataset.caseJump === current.id;
          link.classList.toggle("is-active", on);
          if (on) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      }
      if (changed || recenter) {
        const link = links.find((link2) => link2.dataset.caseJump === current.id), box = link.getBoundingClientRect(), navBox = toc.getBoundingClientRect();
        indicator.style.width = `${link.offsetWidth}px`;
        indicator.style.top = `${link.offsetTop + link.offsetHeight - 3}px`;
        indicator.style.transform = `translateX(${link.offsetLeft}px)`;
        if (!indicator.classList.contains("is-ready")) {
          indicator.getBoundingClientRect();
          indicator.classList.add("is-ready");
        }
        if (toc.scrollWidth > toc.clientWidth && (changed || box.left < navBox.left + 12 || box.right > navBox.right - 12)) {
          const left = toc.scrollLeft + box.left - navBox.left - (toc.clientWidth - box.width) / 2;
          toc.scrollTo({ left: Math.max(0, Math.min(toc.scrollWidth - toc.clientWidth, left)), behavior: reduced.matches ? "auto" : "smooth" });
        }
        recenter = false;
      }
    }
    function scheduleTrack() {
      if (!frame) frame = nextFrame(trackChapter);
    }
    scroller2.addEventListener("scroll", scheduleTrack, { passive: true });
    host.addEventListener("toggle", scheduleTrack, true);
    host.addEventListener("load", scheduleTrack, true);
    const resize = resizeWatch(() => {
      recenter = true;
      scheduleTrack();
    });
    resize.observe(host);
    resize.observe(toc);
    resize.observe(scroller2);
    mutationWatch(() => {
      recenter = true;
      scheduleTrack();
    }).observe(scroller2, { attributes: true, attributeFilter: ["hidden", "class"] });
    scheduleTrack();
  }

  // deployments/my-work/releases/v12/cases/yanshuju/captures.js
  var captures2 = {
    "budget-impact": {
      "width": 826,
      "height": 706,
      "density": 2
    },
    "budget-input": {
      "width": 826,
      "height": 264,
      "density": 2
    },
    "budget-revision": {
      "width": 826,
      "height": 707,
      "density": 2
    },
    "budget-slider": {
      "width": 826,
      "height": 152,
      "density": 2
    },
    "candidate-excluded": {
      "width": 791,
      "height": 349,
      "density": 2
    },
    "candidate-order": {
      "width": 620,
      "height": 378,
      "density": 2
    },
    "candidate-reason": {
      "width": 416,
      "height": 463,
      "density": 2
    },
    "candidate-saved": {
      "width": 791,
      "height": 349,
      "density": 2
    },
    "chat-compare": {
      "width": 826,
      "height": 570,
      "density": 2
    },
    "compare-cost-main": {
      "width": 942,
      "height": 897,
      "density": 2
    },
    "compare-matrix": {
      "width": 1280,
      "height": 1057,
      "density": 2
    },
    "compare-requirements-main": {
      "width": 942,
      "height": 981,
      "density": 2
    },
    "compare-retest-main": {
      "width": 942,
      "height": 913,
      "density": 2
    },
    "compare-seats-main": {
      "width": 942,
      "height": 930,
      "density": 2
    },
    "compare-trend-main": {
      "width": 942,
      "height": 886,
      "density": 2
    },
    "cost-discuss": {
      "width": 826,
      "height": 203,
      "density": 2
    },
    "discussion": {
      "width": 928,
      "height": 1401,
      "density": 2
    },
    "document-evidence": {
      "width": 597,
      "height": 115,
      "density": 2
    },
    "evidence-result": {
      "width": 519,
      "height": 73,
      "density": 2
    },
    "graph-definition": {
      "width": 340,
      "height": 457,
      "density": 2
    },
    "graph-focus": {
      "width": 938,
      "height": 621,
      "density": 2
    },
    "graph-overview": {
      "width": 1280,
      "height": 737,
      "density": 2
    },
    "graph-search": {
      "width": 470,
      "height": 391,
      "density": 2
    },
    "graph-selected": {
      "width": 1280,
      "height": 739,
      "density": 2
    },
    "home": {
      "width": 1440,
      "height": 1180,
      "density": 2
    },
    "interest-choices": {
      "width": 826,
      "height": 202,
      "density": 2
    },
    "ip": {
      "width": 1254,
      "height": 1254
    },
    "mechanism-chart": {
      "width": 942,
      "height": 303,
      "density": 2
    },
    "prep-confirm": {
      "width": 520,
      "height": 456,
      "density": 2
    },
    "prep-item": {
      "width": 370,
      "height": 241,
      "density": 2
    },
    "program-expanded": {
      "width": 698,
      "height": 405,
      "density": 2
    },
    "ratings": {
      "width": 826,
      "height": 545,
      "density": 2
    },
    "training-evidence": {
      "width": 826,
      "height": 273,
      "density": 2
    },
    "tree-overview": {
      "width": 1038,
      "height": 540,
      "density": 2
    },
    "tree-search": {
      "width": 1078,
      "height": 446,
      "density": 2
    },
    "tree-selected": {
      "width": 651,
      "height": 109,
      "density": 2
    },
    "tree-trend": {
      "width": 1038,
      "height": 540,
      "density": 2
    },
    "tree-tuition": {
      "width": 1038,
      "height": 540,
      "density": 2
    }
  };

  // deployments/my-work/releases/v12/cases/yanshuju/mechanism.js
  function renderMechanism(shot4) {
    return `
<section id="yd-mechanism" class="yd-section yd-mechanism">
 <header class="yd-heading"><h2>AI \u5206\u6790\u673A\u5236</h2><p>AI \u9009\u62E9\u7EC4\u4EF6\uFF0C\u7CFB\u7EDF\u6821\u9A8C\u5E76\u7ED1\u5B9A\u6570\u636E\uFF0C\u518D\u628A\u7ED3\u8BBA\u3001\u56FE\u8868\u4E0E\u8FFD\u95EE\u653E\u56DE\u5BF9\u8BDD\u3002</p></header>
 <figure class="yd-generation-flow" aria-label="\u4ECE\u7528\u6237\u63D0\u95EE\u5230\u56FE\u8868\u56DE\u590D\u7684\u751F\u6210\u94FE\u8DEF">
  <div><strong>\u7528\u6237\u63D0\u95EE</strong><p>\u660E\u786E\u5BF9\u8C61\u3001\u95EE\u9898\u4E0E\u6761\u4EF6</p></div><div><strong>AI \u9009\u62E9\u7EC4\u4EF6</strong><p>\u8F93\u51FA\u7C7B\u578B\u4E0E\u7ED3\u6784\u5316\u53C2\u6570</p></div><div><strong>\u7CFB\u7EDF\u6821\u9A8C\u53D6\u6570</strong><p>\u6838\u5BF9\u5B57\u6BB5\u3001\u5E74\u4EFD\u4E0E\u53E3\u5F84</p></div><div><strong>\u5BF9\u8BDD\u5185\u5448\u73B0</strong><p>\u7ED3\u8BBA\u3001\u56FE\u8868\u3001\u4F9D\u636E\u4E0E\u8FFD\u95EE</p></div>
 </figure>
 <p class="yd-mechanism-question">\u4EE5\u201C\u6BD4\u8F83\u4E09\u4E2A\u4E13\u4E1A\u7684\u5B66\u8D39\uFF0C\u9884\u7B97\u6700\u591A 6 \u4E07\u5143\u201D\u4E3A\u4F8B\uFF1A</p>
 <div class="yd-generation-board">
  <div class="yd-generation-spec">
   <div class="yd-component-instruction"><h3>\u7EC4\u4EF6\u6307\u4EE4</h3>
   <dl class="yd-component-spec"><div><dt>\u7EC4\u4EF6\u7C7B\u578B</dt><dd>\u5B66\u8D39\u4E0E\u5B66\u5236 \xB7 cost</dd></div><div><dt>\u6BD4\u8F83\u5BF9\u8C61</dt><dd>\u540C\u6D4E\u8BBE\u8BA1\u3001\u6C5F\u5357\u8BBE\u8BA1\u3001\u82CF\u5927\u8BBE\u8BA1</dd></div><div><dt>\u8D44\u6599\u5E74\u4EFD</dt><dd>2026 \u5E74</dd></div><div><dt>\u9884\u7B97\u53C2\u6570</dt><dd>60,000 \u5143 \xB7 \u9884\u89C8</dd></div><div><dt>\u7ED1\u5B9A\u5B57\u6BB5</dt><dd>\u5168\u7A0B\u5B66\u8D39\u3001\u5B66\u5236\u3001\u8D44\u6599\u6765\u6E90</dd></div></dl></div>
   <div class="yd-component-map"><h3>\u95EE\u9898\u4E0E\u7EC4\u4EF6\u5BF9\u5E94</h3><dl><div><dt>\u6295\u5165\u5BF9\u6BD4</dt><dd>\u8D39\u7528\u6761\u5F62\u56FE\u4E0E\u5B66\u5236</dd></div><div><dt>\u5386\u5E74\u53D8\u5316</dt><dd>\u5206\u6570\u7EBF\u6298\u7EBF\u3001\u4EBA\u6570\u67F1\u72B6\u56FE</dd></div><div><dt>\u51C6\u5907\u8981\u6C42</dt><dd>\u79D1\u76EE\u4E0E\u6750\u6599\u5BF9\u7167\u8868</dd></div><div><dt>\u504F\u597D\u8868\u8FBE</dt><dd>\u91CD\u8981\u7A0B\u5EA6\u91CF\u8868</dd></div><div><dt>\u6761\u4EF6\u8C03\u6574</dt><dd>\u5019\u9009\u53D8\u5316\u9884\u89C8</dd></div></dl></div>
  </div>
  <figure class="yd-reply-anatomy" aria-label="\u4E00\u6761\u5305\u542B\u5206\u6790\u7EC4\u4EF6\u7684 AI \u56DE\u590D\u7ED3\u6784">
   <div class="yd-reply-heading">\u5C0F\u7814 <span>AI \u56DE\u590D</span></div>
   <div class="yd-reply-part"><strong>\u7ED3\u8BBA</strong><p>\u6309\u5168\u7A0B\u5B66\u8D39\u6BD4\u8F83\uFF0C\u6C5F\u5357\u548C\u82CF\u5927\u5728 6 \u4E07\u5143\u9884\u7B97\u5185\uFF0C\u540C\u6D4E\u9AD8\u4E8E\u9884\u7B97\u3002</p></div>
   <div class="yd-reply-part yd-reply-chart"><strong>\u56FE\u8868</strong>${shot4("mechanism-chart", "\u6570\u636E\u5C42\u63D0\u4F9B\u6570\u503C\uFF0C\u7EC4\u4EF6\u6309\u7EDF\u4E00\u523B\u5EA6\u7ED8\u5236")}<p class="yd-reply-source">\u4F9D\u636E\uFF1A2026 \u5E74\u4E13\u4E1A\u8D44\u6599 \xB7 \u5168\u7A0B\u5B66\u8D39\u4E0E\u5B66\u5236</p></div>
   <div class="yd-reply-part"><strong>\u8FFD\u95EE</strong><p>\u4FDD\u7559 6 \u4E07\u5143\u9884\u7B97\uFF0C\u8FD8\u662F\u7EE7\u7EED\u4E86\u89E3\u540C\u6D4E\u7684\u57F9\u517B\u5185\u5BB9\uFF1F</p></div>
  </figure>
 </div>
 <div class="yd-rule-design">
  <header><h3>\u8F93\u51FA\u7EA6\u675F</h3><p>\u4EA7\u54C1\u89C4\u5219\u4F18\u5148\uFF0C\u4EFB\u52A1\u4E0E\u56DE\u590D\u5728\u65E2\u5B9A\u6743\u9650\u5185\u6267\u884C\u3002</p></header>
  <ol class="yd-rule-stack"><li><strong>\u4EA7\u54C1\u89C4\u5219</strong><p>\u53EA\u4F7F\u7528\u9884\u8BBE\u7EC4\u4EF6\u4E0E\u6570\u636E\u5B57\u6BB5\uFF1B\u4E0D\u8865\u9020\u6570\u5B57\uFF0C\u4E0D\u63A8\u65AD\u5F55\u53D6\u6982\u7387\u3002</p></li><li><strong>\u672C\u8F6E\u4EFB\u52A1</strong><p>\u6CBF\u7528\u6240\u9009\u4E13\u4E1A\u3001\u5E74\u4EFD\u4E0E\u53E3\u5F84\uFF1B\u5BF9\u8C61\u4E0D\u660E\u5148\u8FFD\u95EE\uFF0C\u53E3\u5F84\u4E0D\u9F50\u5148\u6838\u5BF9\u3002</p></li><li><strong>\u5355\u6B21\u56DE\u590D</strong><p>\u7ED3\u8BBA\u3001\u56FE\u8868\u4E0E\u4F9D\u636E\u4E00\u8D77\u5448\u73B0\uFF0C\u518D\u63D0\u51FA\u8FFD\u95EE\uFF1B\u5EFA\u8BAE\u5148\u9884\u89C8\uFF0C\u6761\u4EF6\u53D8\u66F4\u7531\u7528\u6237\u786E\u8BA4\u3002</p></li></ol>
 </div>
 <div class="yd-mechanism-states">
  <h3>\u9047\u5230\u4E0D\u786E\u5B9A\u65F6</h3>
  <dl class="yd-exception-list"><div><dt>\u5BF9\u8C61\u4E0D\u660E</dt><dd>\u201C\u8BBE\u8BA1\u4E13\u4E1A\u54EA\u4E2A\u66F4\u597D\uFF1F\u201D\u5148\u786E\u8BA4\u4EA4\u4E92\u8BBE\u8BA1\u3001\u89C6\u89C9\u4F20\u8FBE\u6216\u4EA7\u54C1\u8BBE\u8BA1\u65B9\u5411\u3002</dd></div><div><dt>\u53E3\u5F84\u4E0D\u9F50</dt><dd>\u6309\u5B66\u5E74\u4E0E\u6309\u5168\u7A0B\u6536\u8D39\u65F6\uFF0C\u5148\u6838\u5BF9\u5B66\u5236\uFF0C\u518D\u6BD4\u8F83\u5168\u7A0B\u6295\u5165\u3002</dd></div><div><dt>\u6761\u4EF6\u6539\u53D8</dt><dd>\u9884\u7B97 6 \u4E07\u5143\u6539\u4E3A 9 \u4E07\u5143\uFF0C\u5019\u9009\u4ECE 19 \u589E\u81F3 21 \u4E2A\u4E13\u4E1A\uFF1B\u5C55\u793A\u5F71\u54CD\uFF0C\u7B49\u5F85\u7528\u6237\u786E\u8BA4\u3002</dd></div></dl>
 </div>
</section>`;
  }

  // deployments/my-work/releases/v12/cases/yanshuju/case.js
  var yanshujuProject = {
    number: "03",
    slug: "yanshuju",
    title: "\u7814\u6570\u636E",
    cnTitle: "\u8003\u7814\u4FE1\u606F\u63A2\u7D22\u4E0E\u62E9\u6821\u8F85\u52A9",
    // taste-skill-ignore: Existing portfolio project index, retained for route metadata.
    category: "\u6570\u636E\u53EF\u89C6\u5316 \xB7 AI \u51B3\u7B56\u8F85\u52A9",
    year: "\u4E2A\u4EBA\u6BD5\u4E1A\u8BBE\u8BA1",
    role: "\u4E2A\u4EBA\u9879\u76EE",
    duration: "\u6BD5\u4E1A\u8BBE\u8BA1\u4E0E\u540E\u7EED\u8FED\u4EE3",
    description: "\u9762\u5411\u8003\u7814\u5B66\u751F\uFF0C\u63D0\u4F9B\u504F\u597D\u91CF\u8868\u3001\u77E5\u8BC6\u56FE\u8C31\u3001\u9662\u6821\u4E13\u4E1A\u6D4F\u89C8\u548C\u540C\u53E3\u5F84\u6570\u636E\u6BD4\u8F83\u3002",
    challenge: "\u8003\u7814\u4FE1\u606F\u5206\u6563\uFF0C\u8D39\u7528\u3001\u5B66\u5236\u548C\u57F9\u517B\u8981\u6C42\u96BE\u4EE5\u5728\u540C\u4E00\u5904\u6838\u5BF9\u3002",
    approach: "\u4EE5\u91CF\u8868\u6536\u96C6\u504F\u597D\uFF0C\u5C06\u56FE\u8868\u4E0E\u8FFD\u95EE\u653E\u5165\u5BF9\u8BDD\uFF0C\u5E76\u63D0\u4F9B\u4E13\u4E1A\u6811\u3001\u6BD4\u8F83\u89C6\u56FE\u548C\u5019\u9009\u6E05\u5355\u3002",
    outcomes: ["\u8FDE\u7EED\u5BF9\u8BDD\u4E2D\u7684\u5206\u6790\u4E0E\u786E\u8BA4", "\u6811\u72B6\u4E13\u4E1A\u6D4F\u89C8\u4E0E\u540C\u53E3\u5F84\u6BD4\u8F83", "\u4ECE\u6982\u5FF5\u63A2\u7D22\u5230\u51C6\u5907\u4E8B\u9879"],
    tone: "#145af2",
    coverStyle: "research",
    mark: "\u7814"
  };
  var base2 = "cases/yanshuju/media/";
  var chapters = [["overview", "\u9879\u76EE\u6982\u89C8"], ["preferences", "\u504F\u597D\u8868\u8FBE"], ["conversation", "\u5BF9\u8BDD\u5206\u6790"], ["mechanism", "AI \u5206\u6790\u673A\u5236"], ["knowledge", "\u77E5\u8BC6\u63A2\u7D22"], ["schools", "\u9662\u6821\u4E0E\u4E13\u4E1A"], ["compare", "\u4E13\u4E1A\u6BD4\u8F83"], ["decision", "\u8D44\u6599\u4E0E\u6E05\u5355"]];
  var sets = {
    budget: [["budget-impact", "\u786E\u8BA4\u4E0A\u9650", "6 \u4E07\u5143\u8BBE\u4E3A\u5FC5\u987B\u6761\u4EF6\uFF0C\u9884\u89C8\u5019\u9009\u8303\u56F4\u3002"], ["budget-revision", "\u8C03\u6574\u9884\u7B97", "\u6539\u4E3A 9 \u4E07\u5143\u540E\uFF0C\u518D\u6B21\u786E\u8BA4\u6761\u4EF6\u53D8\u5316\u3002"]],
    graph: [["graph-overview", "\u5B8C\u6574\u7F51\u7EDC", "\u4ECE\u4E3B\u9898\u8FDB\u5165\u6982\u5FF5\u3002"], ["graph-selected", "\u9009\u4E2D\u6982\u5FF5", "\u540C\u65F6\u67E5\u770B\u5173\u8054\u4E0E\u89E3\u91CA\u3002"], ["graph-focus", "\u805A\u7126\u5173\u7CFB", "\u6536\u8D77\u65E0\u5173\u8282\u70B9\uFF0C\u6CBF\u8FDE\u63A5\u7EE7\u7EED\u63A2\u7D22\u3002"], ["knowledge-demo", "\u4EA4\u4E92\u5F55\u5C4F", "\u7F29\u653E\u753B\u5E03\uFF0C\u5207\u6362\u5F53\u524D\u6982\u5FF5\u3002", "video"]],
    tree: [["tree-overview", "\u62DB\u751F\u4EBA\u6570", "\u9662\u6821\u3001\u9662\u7CFB\u4E0E\u4E13\u4E1A\u4FDD\u6301\u4E09\u7EA7\u5F52\u5C5E\u3002"], ["tree-tuition", "\u5168\u7A0B\u5B66\u8D39", "\u540C\u4E00\u4F4D\u7F6E\u3001\u540C\u4E00\u523B\u5EA6\u6BD4\u8F83\u8D39\u7528\u3002"], ["tree-trend", "\u62DB\u751F\u8D8B\u52BF", "\u5728\u5217\u8868\u5185\u67E5\u770B\u5386\u5E74\u53D8\u5316\u3002"]],
    compare: [["compare-cost-main", "\u5B66\u8D39\u4E0E\u5B66\u5236", "\u5206\u522B\u6BD4\u8F83\u91D1\u94B1\u4E0E\u65F6\u95F4\u6295\u5165\u3002"], ["compare-trend-main", "\u590D\u8BD5\u5206\u6570\u7EBF", "\u67E5\u770B\u76F8\u540C\u53E3\u5F84\u7684\u5386\u5E74\u53D8\u5316\u3002"], ["compare-seats-main", "\u62DB\u751F\u4EBA\u6570", "\u6BD4\u8F83\u540C\u4E13\u4E1A\u5404\u5E74\u7684\u62DB\u751F\u8BA1\u5212\u3002"], ["compare-requirements-main", "\u521D\u8BD5\u79D1\u76EE", "\u770B\u5171\u540C\u51C6\u5907\u548C\u5404\u81EA\u8981\u6C42\u3002"], ["compare-retest-main", "\u590D\u8BD5\u51C6\u5907", "\u5BF9\u7167\u4F5C\u54C1\u96C6\u3001\u9762\u8BD5\u4E0E\u6750\u6599\u3002"]],
    candidate: [["candidate-saved", "\u4FDD\u7559\u5019\u9009", "\u8BB0\u5F55\u81EA\u5DF1\u7684\u7406\u7531\u3002"], ["candidate-excluded", "\u6682\u65F6\u6392\u9664", "\u4FDD\u7559\u539F\u7406\u7531\uFF0C\u4E5F\u53EF\u4EE5\u6062\u590D\u8003\u8651\u3002"]]
  };
  function shot2(id, label2, { eager = false, cls = "" } = {}) {
    const m = captures2[id];
    if (!m) throw Error("Missing capture " + id);
    return `<figure class="yd-shot ${cls}"><div class="yd-media-viewport">${imageLink({ src: base2 + id + ".webp", alt: label2, width: m.width, height: m.height, className: "yd-image", eager })}</div><figcaption>${label2}</figcaption></figure>`;
  }
  function panel(entry) {
    const [id, title, copy, type] = entry;
    return type === "video" ? `<figure class="yd-shot"><video controls playsinline muted preload="none" poster="${base2}graph-overview.webp" aria-label="\u77E5\u8BC6\u56FE\u8C31\u7F29\u653E\u4E0E\u9009\u4E2D\u5F55\u5C4F"><source src="${base2}knowledge-demo.mp4" type="video/mp4"></video><figcaption><span>${copy}</span></figcaption></figure>` : shot2(id, copy);
  }
  function gallery(key, label2) {
    return `<div class="yd-gallery" data-yd-gallery="${key}"><div class="yd-switch" role="group" aria-label="${label2}">${sets[key].map((e, i) => `<button type="button" data-yd-state="${i}" aria-pressed="${i === 0}">${e[1]}</button>`).join("")}</div><div class="yd-gallery-panel">${panel(sets[key][0])}</div></div>`;
  }
  var head = (title, copy) => `<header class="yd-heading"><h2>${title}</h2><p>${copy}</p></header>`;
  function renderYanshujuCase() {
    return `<div class="yd-case">
<header class="yd-cover" id="yd-top"><div class="yd-cover-copy"><div><h1>\u7814\u6570\u636E</h1><p>\u8003\u7814\u4FE1\u606F\u63A2\u7D22\u4E0E\u62E9\u6821\u8F85\u52A9</p></div><div class="yd-cover-intro"><p>\u5305\u542B\u504F\u597D\u91CF\u8868\u3001\u77E5\u8BC6\u56FE\u8C31\u3001\u9662\u6821\u4E13\u4E1A\u6D4F\u89C8\u3001\u6570\u636E\u6BD4\u8F83\u4E0E AI \u5BF9\u8BDD\u3002</p></div></div>${shot2("home", "\u62E9\u6821\u63A2\u7D22\u9996\u9875", { eager: true, cls: "yd-cover-shot" })}<div class="yd-cover-meta"><span>\u4E2A\u4EBA\u6BD5\u4E1A\u8BBE\u8BA1</span><span>Web \u4EA7\u54C1\u8BBE\u8BA1</span><span>\u6570\u636E\u53EF\u89C6\u5316 \xB7 AI \u4EA4\u4E92</span></div></header>
<figure class="yd-ui-collection" aria-label="\u7814\u6570\u636E\u754C\u9762\u9526\u96C6">${imageLink({ src: base2 + "ui-collection.png", displaySrc: base2 + "ui-collection.webp", alt: "\u7814\u6570\u636E Web \u754C\u9762\u9526\u96C6\uFF1A\u62E9\u6821\u63A2\u7D22\u3001\u77E5\u8BC6\u56FE\u8C31\u3001\u9662\u6821\u4E13\u4E1A\u3001\u6570\u636E\u5206\u6790\u4E0E\u4E13\u4E1A\u6BD4\u8F83", width: 2400, height: 1440, className: "yd-collection-image" })}</figure>
<nav class="yd-toc" aria-label="\u7814\u6570\u636E\u6848\u4F8B\u7AE0\u8282">${chapters.map(([id, t]) => `<button type="button" data-yd-jump="yd-${id}">${t}</button>`).join("")}</nav>
<section id="yd-overview" class="yd-section yd-overview">${head("\u9879\u76EE\u6982\u89C8", "\u9762\u5411\u63A2\u7D22\u9662\u6821\u4E0E\u4E13\u4E1A\u65B9\u5411\u7684\u8003\u7814\u5B66\u751F\uFF0C\u6574\u5408\u504F\u597D\u8868\u8FBE\u3001\u4E13\u4E1A\u4FE1\u606F\u4E0E\u6BD4\u8F83\u5DE5\u5177\u3002")}<div class="yd-overview-content"><p>\u4EE5\u53CC\u7CFB\u7EDF\u7406\u8BBA\u4E3A\u8BBE\u8BA1\u53C2\u8003\uFF0C\u5C06\u6D3B\u52A8\u5174\u8DA3\u4F5C\u4E3A\u8D77\u70B9\uFF0C\u518D\u7528\u5B66\u8D39\u3001\u5B66\u5236\u3001\u62DB\u751F\u4E0E\u51C6\u5907\u8981\u6C42\u6838\u5BF9\u5177\u4F53\u9009\u62E9\u3002</p><ol class="yd-route" aria-label="\u6838\u5FC3\u4EA7\u54C1\u8DEF\u5F84"><li>\u8868\u8FBE\u504F\u597D</li><li>\u63A2\u7D22\u4FE1\u606F</li><li>\u6BD4\u8F83\u9009\u62E9</li></ol></div></section>
<section id="yd-preferences" class="yd-section">${head("\u504F\u597D\u8868\u8FBE", "\u901A\u8FC7\u6D3B\u52A8\u9009\u62E9\u4E86\u89E3\u57F9\u517B\u65B9\u5411\uFF0C\u518D\u7528\u91CF\u8868\u8BB0\u5F55\u5404\u9879\u6761\u4EF6\u7684\u91CD\u89C6\u7A0B\u5EA6\u3002")}<div class="yd-pair yd-interest-run">${shot2("interest-choices", "\u9009\u62E9\u611F\u5174\u8DA3\u7684\u6D3B\u52A8")}${shot2("training-evidence", "\u5C55\u5F00\u5BF9\u5E94\u7684\u57F9\u517B\u65B9\u5411")}</div><div class="yd-preference-main">${shot2("ratings", "\u7528 1\u20145 \u5206\u8868\u8FBE\u91CD\u89C6\u7A0B\u5EA6\uFF0C\u5141\u8BB8\u6682\u4E0D\u786E\u5B9A")}<div class="yd-preference-notes"><h3>\u504F\u597D\u4E0E\u786C\u6027\u6761\u4EF6</h3><p>\u91CF\u8868\u4E2D\u7684\u91CD\u8981\u7A0B\u5EA6\u7528\u4E8E\u8BA8\u8BBA\u53D6\u820D\u3002\u5FC5\u987B\u6EE1\u8DB3\u7684\u6761\u4EF6\uFF08\u5982\u9884\u7B97\u4E0A\u9650\uFF09\u5728\u5BF9\u8BDD\u4E2D\u5355\u72EC\u786E\u8BA4\uFF0C\u8C03\u6574\u524D\u5148\u9884\u89C8\u5019\u9009\u53D8\u5316\u3002</p></div></div></section>
<section id="yd-conversation" class="yd-section yd-blue-tint">${head("\u5BF9\u8BDD\u5206\u6790\u4E0E\u6761\u4EF6\u8C03\u6574", "AI \u56DE\u590D\u5305\u542B\u5206\u6790\u8BF4\u660E\u3001\u6570\u636E\u56FE\u8868\u548C\u8FFD\u95EE\uFF1B\u9884\u7B97\u4FEE\u6539\u5148\u9884\u89C8\uFF0C\u786E\u8BA4\u540E\u518D\u66F4\u65B0\u6761\u4EF6\u3002")}<div class="yd-conversation-board"><div class="yd-conversation-main">${shot2("discussion", "\u67E5\u770B\u6295\u5165\u5DEE\u5F02\uFF0C\u518D\u56DE\u5E94 AI \u7684\u8FFD\u95EE")}</div><div class="yd-conversation-states">${shot2("budget-input", "\u5148\u533A\u5206\u53EF\u8BA8\u8BBA\u7684\u504F\u597D\u4E0E\u5FC5\u987B\u6EE1\u8DB3\u7684\u4E0A\u9650")}${gallery("budget", "\u9884\u7B97\u8C03\u6574\u72B6\u6001")}${shot2("budget-slider", "\u62D6\u52A8\u9884\u7B97\u53EA\u66F4\u65B0\u9884\u89C8\uFF0C\u786E\u8BA4\u540E\u518D\u6539\u53D8\u6761\u4EF6")}</div></div><div class="yd-response-run">${shot2("cost-discuss", "\u4FDD\u7559\u9884\u7B97\u3001\u67E5\u770B\u5185\u5BB9\u6216\u7EE7\u7EED\u8C03\u6574")}${shot2("chat-compare", "\u5728\u540C\u4E00\u6BB5\u5BF9\u8BDD\u91CC\uFF0C\u7EE7\u7EED\u6BD4\u8F83\u4E24\u6761\u8DEF\u5F84")}</div></section>
${renderMechanism(shot2)}
<section id="yd-knowledge" class="yd-section yd-dark">${head("\u77E5\u8BC6\u63A2\u7D22", "\u56FE\u8C31\u652F\u6301\u641C\u7D22\u3001\u9009\u4E2D\u4E0E\u805A\u7126\u6982\u5FF5\uFF0C\u6982\u5FF5\u8BE6\u60C5\u53EF\u52A0\u5165\u51C6\u5907\u6E05\u5355\u5E76\u66F4\u65B0\u8FDB\u5EA6\u3002")}${gallery("graph", "\u77E5\u8BC6\u56FE\u8C31\u72B6\u6001")}<div class="yd-detail-run"><div>${shot2("graph-search", "\u641C\u7D22\u6982\u5FF5\uFF0C\u5B9A\u4F4D\u76F8\u5173\u5185\u5BB9")}${shot2("graph-definition", "\u9605\u8BFB\u6982\u5FF5\u89E3\u91CA\u4E0E\u5B66\u4E60\u6807\u8BB0")}</div><div>${shot2("prep-confirm", "\u786E\u8BA4\u9002\u7528\u8303\u56F4\u540E\uFF0C\u52A0\u5165\u51C6\u5907\u4E8B\u9879")}${shot2("prep-item", "\u51C6\u5907\u4E8B\u9879\u8FDB\u5165\u6E05\u5355\uFF0C\u53EF\u66F4\u65B0\u8FDB\u5EA6")}</div></div></section>
<section id="yd-schools" class="yd-section">${head("\u9662\u6821\u4E0E\u4E13\u4E1A", "\u6309\u9662\u6821\u3001\u9662\u7CFB\u4E0E\u4E13\u4E1A\u5206\u5C42\u6D4F\u89C8\uFF0C\u53EF\u5207\u6362\u62DB\u751F\u4EBA\u6570\u3001\u5168\u7A0B\u5B66\u8D39\u548C\u5386\u5E74\u8D8B\u52BF\u3002")}${gallery("tree", "\u4E13\u4E1A\u6811\u6307\u6807")}<div class="yd-pair yd-school-details">${shot2("tree-search", "\u641C\u7D22\u540E\u4FDD\u7559\u547D\u4E2D\u7684\u9662\u6821\u4E0E\u9662\u7CFB")}${shot2("program-expanded", "\u539F\u4F4D\u5C55\u5F00\u57F9\u517B\u5185\u5BB9\u4E0E\u62A5\u8003\u8981\u6C42")}</div>${shot2("tree-selected", "\u52FE\u9009\u5177\u4F53\u4E13\u4E1A\uFF0C\u52A0\u5165\u5BF9\u6BD4", { cls: "yd-dock-shot" })}</section>
<section id="yd-compare" class="yd-section yd-blue-tint">${head("\u591A\u4E13\u4E1A\u6BD4\u8F83", "\u5BF9\u6240\u9009\u4E13\u4E1A\u6BD4\u8F83\u5B66\u8D39\u3001\u5B66\u5236\u3001\u5206\u6570\u7EBF\u3001\u62DB\u751F\u4EBA\u6570\u4E0E\u51C6\u5907\u8981\u6C42\uFF0C\u5E76\u9010\u9879\u67E5\u770B\u5DEE\u5F02\u3002")}${gallery("compare", "\u4E13\u4E1A\u6BD4\u8F83\u89C6\u56FE")}<div class="yd-comparison-details">${shot2("compare-matrix", "\u53EA\u770B\u5DEE\u5F02\uFF0C\u9010\u9879\u6838\u5BF9\u6761\u4EF6")}${shot2("candidate-reason", "\u7ED3\u5408\u6570\u636E\uFF0C\u5199\u4E0B\u81EA\u5DF1\u7684\u53D6\u820D")}</div></section>
<section id="yd-decision" class="yd-section yd-decision-tone">${head("\u8D44\u6599\u4E0E\u5019\u9009\u6E05\u5355", "\u4ECE\u6570\u636E\u5B57\u6BB5\u67E5\u770B\u5BF9\u5E94\u8D44\u6599\uFF0C\u4E3A\u5019\u9009\u4E13\u4E1A\u8BB0\u5F55\u53D6\u820D\u7406\u7531\uFF0C\u5E76\u8C03\u6574\u8C03\u67E5\u987A\u5E8F\u3002")}<div class="yd-decision-board"><div class="yd-evidence-run">${shot2("document-evidence", "\u4ECE\u5B66\u8D39\u5B57\u6BB5\u5B9A\u4F4D\u5230\u5BF9\u5E94\u8D44\u6599")}${shot2("evidence-result", "\u9605\u8BFB\u540E\u786E\u8BA4\u8FD9\u4E00\u9879\u4F9D\u636E")}${shot2("candidate-order", "\u8C03\u6574\u8C03\u67E5\u987A\u5E8F\uFF0C\u4FDD\u7559\u539F\u6709\u7406\u7531")}</div>${gallery("candidate", "\u5019\u9009\u72B6\u6001")}</div></section>

</div>`;
  }
  function bindYanshujuCase(host) {
    const scroller2 = host.closest(".detail-view") || document.scrollingElement, toc = host.querySelector(".yd-toc"), links = [...toc.querySelectorAll("[data-yd-jump]")], sections2 = links.map((b) => host.querySelector("#" + b.dataset.ydJump));
    let frame = 0, active2 = -1, recenter = true;
    const indicator = document.createElement("span");
    indicator.className = "yd-toc-indicator";
    indicator.setAttribute("aria-hidden", "true");
    toc.append(indicator);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pause = () => host.querySelectorAll("video").forEach((v) => v.pause());
    function track2() {
      frame = 0;
      if (host.hidden || scroller2.hidden) return;
      const origin = scroller2 === document.scrollingElement ? 0 : scroller2.getBoundingClientRect().top;
      const toolbar = (scroller2.querySelector?.(".detail-toolbar") || page.querySelector(".detail-toolbar"))?.offsetHeight || 0;
      toc.style.setProperty("--yd-toolbar-height", toolbar + "px");
      const line = origin + toolbar + toc.offsetHeight + 25;
      let i = 0;
      sections2.forEach((s, n) => {
        if (s.getBoundingClientRect().top <= line) i = n;
      });
      if (scroller2.scrollHeight - scroller2.clientHeight - scroller2.scrollTop < 4) i = sections2.length - 1;
      const changed = i !== active2;
      if (changed) {
        active2 = i;
        links.forEach((b, n) => {
          b.classList.toggle("is-active", i === n);
          if (i === n) b.setAttribute("aria-current", "location");
          else b.removeAttribute("aria-current");
        });
      }
      if (changed || recenter) {
        const link = links[i], box = link.getBoundingClientRect(), navBox = toc.getBoundingClientRect();
        indicator.style.width = link.offsetWidth + "px";
        indicator.style.top = link.offsetTop + link.offsetHeight - 3 + "px";
        indicator.style.transform = "translateX(" + link.offsetLeft + "px)";
        if (!indicator.classList.contains("is-ready")) {
          indicator.getBoundingClientRect();
          indicator.classList.add("is-ready");
        }
        if (toc.scrollWidth > toc.clientWidth && (changed || box.left < navBox.left + 12 || box.right > navBox.right - 12)) {
          const left = toc.scrollLeft + box.left - navBox.left - (toc.clientWidth - box.width) / 2;
          toc.scrollTo({ left: Math.max(0, Math.min(toc.scrollWidth - toc.clientWidth, left)), behavior: reduced.matches ? "auto" : "smooth" });
        }
        recenter = false;
      }
    }
    const schedule2 = () => {
      if (!frame) frame = nextFrame(track2);
    };
    const jump = (id) => {
      const target = host.querySelector("#" + id);
      if (!target) return;
      const root = scroller2 === document.scrollingElement;
      const origin = root ? 0 : scroller2.getBoundingClientRect().top;
      const inset = id === "yd-top" ? 0 : (scroller2.querySelector?.(".detail-toolbar")?.offsetHeight || 0) + toc.offsetHeight + 12;
      const top = scroller2.scrollTop + target.getBoundingClientRect().top - origin - inset;
      (root ? window : scroller2).scrollTo({ top, behavior: "instant" });
      schedule2();
    };
    (scroller2 === document.scrollingElement ? window : scroller2).addEventListener("scroll", schedule2, { passive: true });
    const resize = resizeWatch(() => {
      recenter = true;
      schedule2();
    });
    resize.observe(host);
    resize.observe(toc);
    if (scroller2 !== document.scrollingElement) resize.observe(scroller2);
    host.addEventListener("load", schedule2, true);
    host.addEventListener("click", (e) => {
      const j = e.target.closest("[data-yd-jump]");
      if (j) jump(j.dataset.ydJump);
      const state = e.target.closest("[data-yd-state]");
      if (state) {
        const group = state.closest("[data-yd-gallery]");
        group.querySelectorAll("video").forEach((v) => v.pause());
        group.querySelectorAll("[data-yd-state]").forEach((b) => b.setAttribute("aria-pressed", String(b === state)));
        group.querySelector(".yd-gallery-panel").innerHTML = panel(sets[group.dataset.ydGallery][Number(state.dataset.ydState)]);
        schedule2();
      }
    });
    const visibility = mutationWatch(() => {
      if (host.hidden || scroller2.hidden) {
        pause();
      } else {
        recenter = true;
        schedule2();
      }
    });
    visibility.observe(host, { attributes: true, attributeFilter: ["hidden"] });
    if (scroller2 !== document.scrollingElement) visibility.observe(scroller2, { attributes: true, attributeFilter: ["hidden"] });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
    }, {signal: life.signal});
    schedule2();
  }

  // deployments/my-work/releases/v12/cases/yunong/captures.js
  var captures3 = {
    "app-home": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-service": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "booking-plan": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "booking-needs": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "booking-confirm": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "checkout": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "matching": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "arranged": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-orders": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-order": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-progress": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-chat": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-completion": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "app-profile": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "provider-invited": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "provider-hall": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "provider-order": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "provider-record": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "web-dashboard": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-orders": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-matching": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-providers": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-audit": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-map": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-users": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-benefits": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-reviews": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-aftersales": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "web-services": {
      "width": 1440,
      "height": 1e3,
      "dpr": 2
    },
    "app-progress-record": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "web-manual": {
      "width": 1440,
      "height": 1300,
      "dpr": 2
    },
    "web-trajectory": {
      "width": 1440,
      "height": 1880,
      "dpr": 2
    },
    "provider-record-photo": {
      "width": 390,
      "height": 844,
      "dpr": 2
    },
    "provider-tasks": {
      "width": 390,
      "height": 844,
      "dpr": 2
    }
  };

  // deployments/my-work/releases/v12/cases/yunong/case.js
  var yunongProject = {
    number: "02",
    slug: "yunong",
    title: "\u96E8\u6D53\u966A\u8BCA",
    cnTitle: "\u533B\u7597\u966A\u8BCA\u670D\u52A1\u4E0E\u4E09\u7AEF\u534F\u4F5C",
    category: "\u670D\u52A1\u8BBE\u8BA1 \xB7 \u4E09\u7AEF\u534F\u4F5C",
    year: "2026",
    role: "\u4EA7\u54C1\u4E0E\u4F53\u9A8C\u65B9\u6848",
    duration: "App + Web",
    description: "\u533B\u7597\u966A\u8BCA\u4E09\u7AEF\u65B9\u6848\uFF0C\u5305\u542B\u5BB6\u5C5E\u9884\u7EA6\u3001\u966A\u8BCA\u5458\u63A5\u5355\u3001\u670D\u52A1\u8282\u70B9\u8BB0\u5F55\u4E0E\u8FD0\u8425\u7BA1\u7406\u3002",
    challenge: "\u5BB6\u5C5E\u5F02\u5730\u9884\u7EA6\u65F6\uFF0C\u9700\u8981\u786E\u8BA4\u4EBA\u5458\u5B89\u6392\u3001\u8DDF\u8E2A\u73B0\u573A\u8FDB\u5EA6\uFF0C\u5E76\u6838\u5BF9\u670D\u52A1\u65F6\u957F\u4E0E\u8D39\u7528\u3002",
    approach: "\u81EA\u52A8\u5339\u914D\u5408\u9002\u4EBA\u5458\uFF0C\u7528\u670D\u52A1\u8282\u70B9\u540C\u6B65\u73B0\u573A\uFF0C\u4EE5\u7EDF\u4E00\u7684\u8BA2\u5355\u4E32\u8054\u8FD0\u8425\u652F\u6301\u3002",
    outcomes: ["\u81EA\u52A8\u5339\u914D\u4F18\u5148\uFF0C\u652F\u6301\u4EBA\u5DE5\u5206\u6D3E", "\u670D\u52A1\u8282\u70B9\u6709\u65F6\u95F4\u3001\u5730\u70B9\u4E0E\u7167\u7247", "\u5BB6\u5C5E\u3001\u966A\u8BCA\u5458\u4E0E\u8FD0\u8425\u56F4\u7ED5\u8BA2\u5355\u534F\u4F5C"],
    tone: "#246bfd",
    coverStyle: "care",
    mark: "\u96E8"
  };
  var base3 = "cases/yunong/media/";
  var chapters2 = [["overview", "\u9879\u76EE\u6982\u89C8"], ["booking", "\u9884\u7EA6\u4E0E\u8D39\u7528"], ["matching", "\u4EBA\u5458\u5339\u914D"], ["visibility", "\u670D\u52A1\u8282\u70B9\u4E0E\u8BB0\u5F55"], ["operations", "\u8FD0\u8425\u7BA1\u7406"]];
  function shot3(id, title, copy = "", { eager = false, cls = "" } = {}) {
    const m = captures3[id];
    if (!m) throw Error("Missing Yunong capture: " + id);
    return `<figure class="yn-shot ${id.startsWith("web-") ? "yn-web" : "yn-phone"} ${cls}">${imageLink({ src: base3 + id + ".webp", alt: title + (copy ? "\uFF1A" + copy : ""), width: m.width, height: m.height, className: "yn-image", eager })}<figcaption><strong>${title}</strong>${copy ? `<span>${copy}</span>` : ""}</figcaption></figure>`;
  }
  var head2 = (title, copy) => `<header class="yn-heading"><h2>${title}</h2><p>${copy}</p></header>`;
  var sub = (title, copy) => `<div class="yn-subheading"><h3>${title}</h3><p>${copy}</p></div>`;
  var phones = (...items) => `<div class="yn-phones ${items.length === 3 ? "yn-phones-three" : "yn-phones-two"}">${items.join("")}</div>`;
  function renderYunongCase() {
    return `<div class="yn-case">
<header class="yn-cover" id="yn-top">
 <div class="yn-cover-layout"><div class="yn-cover-copy"><p class="yn-cover-label"><span class="yn-brand-symbol" aria-hidden="true">\uFF0B</span> \u533B\u7597\u966A\u8BCA\u670D\u52A1\u8BBE\u8BA1</p><h1>\u96E8\u6D53\u966A\u8BCA</h1><p class="yn-cover-intro">\u9762\u5411\u5BB6\u5C5E\u3001\u966A\u8BCA\u5458\u4E0E\u8FD0\u8425\u7684\u4E09\u7AEF\u65B9\u6848\uFF0C\u8986\u76D6\u9884\u7EA6\u3001\u4EBA\u5458\u5339\u914D\u3001\u670D\u52A1\u8282\u70B9\u8BB0\u5F55\u4E0E\u8D39\u7528\u6838\u5BF9\u3002</p></div>
 <div class="yn-cover-screens">${shot3("app-home", "\u5BB6\u5C5E\u7AEF", "\u67E5\u770B\u5F53\u524D\u670D\u52A1\u8FDB\u5EA6", { eager: true })}${shot3("provider-tasks", "\u966A\u8BCA\u5458\u7AEF", "\u6309\u5468\u5386\u67E5\u770B\u4EFB\u52A1\u5B89\u6392", { eager: true })}</div></div>
 <div class="yn-cover-meta"><span>\u4EA7\u54C1\u4E0E\u4F53\u9A8C\u8BBE\u8BA1</span><span>\u5BB6\u5C5E App \xB7 \u966A\u8BCA\u5458 App \xB7 \u8FD0\u8425 Web</span><span>\u9884\u7EA6 \u2192 \u670D\u52A1 \u2192 \u7ED3\u7B97</span></div>
</header>
<figure class="yn-collection">${imageLink({ src: base3 + "ui-collection.webp", alt: "\u96E8\u6D53\u966A\u8BCA\u4E09\u7AEF\u754C\u9762\u9526\u96C6\uFF1A\u670D\u52A1\u8FDB\u5EA6\u3001\u9884\u7EA6\u3001\u4EBA\u5458\u5339\u914D\u3001\u4EFB\u52A1\u5468\u5386\u3001\u8BA2\u5355\u7BA1\u7406\u4E0E\u4EBA\u5458\u5730\u56FE", width: 2400, height: 1440, className: "yn-collection-image" })}</figure>
<nav class="yn-toc" aria-label="\u96E8\u6D53\u966A\u8BCA\u6848\u4F8B\u7AE0\u8282">${chapters2.map(([id, title]) => `<button type="button" data-yn-jump="yn-${id}">${title}</button>`).join("")}</nav>

<section class="yn-section yn-overview" id="yn-overview">
 ${head2("\u9879\u76EE\u6982\u89C8", "\u4EE5\u5BB6\u5C5E\u4E3A\u5F02\u5730\u7236\u4EB2\u9884\u7EA6\u95E8\u8BCA\u966A\u8BCA\u4E3A\u573A\u666F\u3002\u4E09\u7AEF\u5171\u7528\u8BA2\u5355\u4FE1\u606F\uFF0C\u5206\u522B\u5448\u73B0\u9884\u7EA6\u3001\u73B0\u573A\u6267\u884C\u4E0E\u8FD0\u8425\u7BA1\u7406\u6240\u9700\u7684\u5185\u5BB9\u3002")}
 <dl class="yn-roles"><div><dt>\u5BB6\u5C5E</dt><dd>\u786E\u8BA4\u966A\u8BCA\u5458\u3001\u67E5\u770B\u8FDB\u5EA6\u5E76\u6838\u5BF9\u8D39\u7528\u3002</dd></div><div><dt>\u966A\u8BCA\u5458</dt><dd>\u786E\u8BA4\u4EFB\u52A1\u65F6\u6BB5\u4E0E\u9700\u6C42\uFF0C\u6309\u8282\u70B9\u8BB0\u5F55\u670D\u52A1\u3002</dd></div><div><dt>\u8FD0\u8425</dt><dd>\u5206\u6D3E\u4E0E\u6539\u6D3E\u4EBA\u5458\uFF0C\u67E5\u770B\u8BA2\u5355\u548C\u670D\u52A1\u8BB0\u5F55\u3002</dd></div></dl>
</section>

<section class="yn-section" id="yn-booking">
 ${head2("\u9884\u7EA6\u4E0E\u8D39\u7528", "\u9884\u7EA6\u5206\u4E3A\u5C31\u8BCA\u5B89\u6392\u3001\u670D\u52A1\u9700\u6C42\u548C\u4FE1\u606F\u6838\u5BF9\u4E09\u6B65\u3002\u786E\u8BA4\u5C31\u8BCA\u65F6\u95F4\u3001\u5730\u70B9\u53CA\u5E2E\u52A9\u4E8B\u9879\u540E\uFF0C\u6C47\u603B\u4E3A\u8BA2\u5355\u6458\u8981\u4F9B\u966A\u8BCA\u5458\u67E5\u770B\u3002")}
 ${phones(shot3("booking-plan", "\u5C31\u8BCA\u5B89\u6392"), shot3("booking-needs", "\u670D\u52A1\u9700\u6C42"), shot3("booking-confirm", "\u4FE1\u606F\u6838\u5BF9"))}
 <div class="yn-editorial"><div class="yn-editorial-copy"><h3>\u57FA\u7840\u8D39\u7528\u4E0E\u8D85\u65F6\u7ED3\u7B97</h3><p>\u652F\u4ED8\u524D\u5C55\u793A\u57FA\u7840\u65F6\u957F\u3001\u4EF7\u683C\u4E0E\u8D85\u65F6\u5355\u4EF7\uFF1B\u670D\u52A1\u7ED3\u675F\u540E\u5217\u51FA\u5B9E\u9645\u65F6\u957F\u548C\u8D39\u7528\u660E\u7EC6\uFF0C\u4FBF\u4E8E\u6838\u5BF9\u8D85\u65F6\u91D1\u989D\u3002</p><dl class="yn-fee"><div><dt>\u9884\u7EA6\u65F6</dt><dd>2\u5C0F\u65F6 / \xA5190</dd></div><div><dt>\u793A\u4F8B\u7ED3\u7B97</dt><dd>3\u5C0F\u65F6 / \xA5280</dd></div></dl><p class="yn-note">\u8D85\u65F61\u5C0F\u65F6\uFF0C\u6309 \xA590 / \u5C0F\u65F6\u8BA1\u8D39\u3002</p></div>${phones(shot3("checkout", "\u652F\u4ED8\u524D", "\u786E\u8BA4\u8D39\u7528\u4E0E\u89C4\u5219"), shot3("app-completion", "\u670D\u52A1\u540E", "\u6838\u5BF9\u65F6\u957F\u4E0E\u660E\u7EC6"))}</div>
</section>

<section class="yn-section yn-tint" id="yn-matching">
 ${head2("\u4EBA\u5458\u5339\u914D", "\u4E0B\u5355\u540E\u81EA\u52A8\u53D1\u8D77\u5339\u914D\uFF0C\u5206\u522B\u5C55\u793A\u9080\u7EA6\u4E2D\u4E0E\u5DF2\u786E\u8BA4\u63A5\u5355\u72B6\u6001\u3002\u966A\u8BCA\u5458\u54CD\u5E94\u540E\uFF0C\u5BB6\u5C5E\u7AEF\u518D\u663E\u793A\u786E\u5B9A\u7684\u4EBA\u5458\u5B89\u6392\u3002")}
 <ol class="yn-rules"><li><strong>\u8D44\u683C\u7B5B\u9009</strong><span>\u5148\u68C0\u67E5\u8D44\u8D28\u3001\u57CE\u5E02\u548C\u65F6\u6BB5\u51B2\u7A81\uFF0C\u9884\u755930\u5206\u949F\u8854\u63A5\u3002</span></li><li><strong>\u9002\u914D\u6392\u5E8F</strong><span>\u518D\u7ED3\u5408\u533B\u9662\u719F\u6089\u5EA6\u3001\u5E2E\u52A9\u9700\u6C42\u3001\u8BC4\u4EF7\u4E0E\u4EFB\u52A1\u91CF\u53D1\u51FA\u9080\u7EA6\u3002</span></li><li><strong>\u54CD\u5E94\u786E\u8BA4</strong><span>\u672A\u786E\u8BA4\u65F6\u7EE7\u7EED\u9080\u7EA6\uFF0C\u6216\u5F00\u653E\u7B26\u5408\u6761\u4EF6\u7684\u63A5\u5355\u4E0E\u4EBA\u5DE5\u5206\u6D3E\u3002</span></li></ol>
 <div class="yn-paired-groups"><div>${sub("\u5BB6\u5C5E\u7AEF\u7684\u5339\u914D\u72B6\u6001", "\u7B49\u5F85\u9080\u7EA6\u54CD\u5E94\u65F6\u663E\u793A\u5339\u914D\u8FDB\u5EA6\uFF0C\u786E\u8BA4\u63A5\u5355\u540E\u663E\u793A\u966A\u8BCA\u5458\u4FE1\u606F\u3002")}${phones(shot3("matching", "\u6B63\u5728\u5339\u914D"), shot3("arranged", "\u4EBA\u5458\u5DF2\u5B89\u6392"))}</div><div>${sub("\u966A\u8BCA\u5458\u7AEF\u7684\u63A5\u5355\u65B9\u5F0F", "\u7CFB\u7EDF\u9080\u7EA6\u4E0E\u516C\u5F00\u8BA2\u5355\u5206\u5F00\u5448\u73B0\uFF0C\u53EF\u67E5\u770B\u4EFB\u52A1\u4FE1\u606F\u540E\u786E\u8BA4\u63A5\u5355\u3002")}${phones(shot3("provider-invited", "\u7CFB\u7EDF\u9080\u7EA6"), shot3("provider-hall", "\u516C\u5F00\u63A5\u5355"))}</div></div>
 ${sub("\u4EBA\u5DE5\u5206\u6D3E\u4E0E\u6539\u6D3E", "\u5C55\u793A\u5019\u9009\u8D44\u683C\u4E0E\u4E0D\u53EF\u5206\u6D3E\u539F\u56E0\uFF1B\u6539\u6D3E\u65F6\u8BB0\u5F55\u539F\u56E0\uFF0C\u4F9B\u8FD0\u8425\u540E\u7EED\u67E5\u8BE2\u3002")}
 ${shot3("web-manual", "\u4EBA\u5DE5\u5206\u6D3E", "\u5728\u8BA2\u5355\u5185\u6BD4\u8F83\u5019\u9009\u4EBA\u5458\uFF0C\u4FDD\u7559\u81EA\u52A8\u5339\u914D\u4E4B\u5916\u7684\u5904\u7406\u65B9\u5F0F\u3002")}
</section>

<section class="yn-section yn-visibility" id="yn-visibility">
 ${head2("\u670D\u52A1\u8282\u70B9\u4E0E\u8BB0\u5F55", "\u966A\u8BCA\u5458\u6309\u8282\u70B9\u4E0A\u4F20\u7167\u7247\u4E0E\u8BF4\u660E\uFF0C\u5BB6\u5C5E\u7AEF\u4F18\u5148\u5C55\u793A\u5F53\u524D\u9636\u6BB5\u548C\u4E0B\u4E00\u6B65\uFF0C\u8FD0\u8425\u7AEF\u5728\u8BA2\u5355\u5185\u67E5\u770B\u5B8C\u6574\u8BB0\u5F55\u3002")}
 <ol class="yn-service-chain" aria-label="\u670D\u52A1\u8BB0\u5F55\u7684\u4E09\u7AEF\u6D41\u8F6C"><li><span>\u966A\u8BCA\u5458</span><strong>\u73B0\u573A\u8BB0\u5F55</strong></li><li><span>\u5BB6\u5C5E</span><strong>\u8FDB\u5EA6\u53EF\u89C1</strong></li><li><span>\u8FD0\u8425</span><strong>\u8BA2\u5355\u8FFD\u6EAF</strong></li></ol>
 ${phones(shot3("provider-record-photo", "\u73B0\u573A\u8282\u70B9\u8BB0\u5F55", "\u7167\u7247\u4E0E\u8BF4\u660E\u5F52\u5165\u5BF9\u5E94\u8282\u70B9\u3002"), shot3("app-progress", "\u5BB6\u5C5E\u7AEF\u670D\u52A1\u8FDB\u5EA6", "\u5F53\u524D\u9636\u6BB5\u4E0E\u4E0B\u4E00\u6B65\u4F18\u5148\u5448\u73B0\u3002"))}
 <div class="yn-web-feature"><div class="yn-feature-copy"><h3>\u8BA2\u5355\u5185\u7684\u670D\u52A1\u8F68\u8FF9</h3><p>\u670D\u52A1\u8282\u70B9\u6309\u65F6\u95F4\u7EB5\u5411\u6392\u5217\uFF0C\u6BCF\u9879\u5305\u542B\u4E0A\u4F20\u4EBA\u5458\u3001\u5730\u70B9\u3001\u7167\u7247\u4E0E\u8BF4\u660E\uFF0C\u53EF\u6309\u987A\u5E8F\u56DE\u770B\u3002</p><p>\u5165\u53E3\u7559\u5728\u8BA2\u5355\u5217\u8868\u7684\u6BCF\u884C\u64CD\u4F5C\u4E2D\uFF0C\u67E5\u770B\u65F6\u4FDD\u7559\u5BF9\u5E94\u8BA2\u5355\u7684\u4E0A\u4E0B\u6587\u3002</p></div>${shot3("web-trajectory", "\u8BA2\u5355\u5185\u7684\u670D\u52A1\u8F68\u8FF9", "\u5B8C\u6574\u4FDD\u7559\u5404\u8282\u70B9\u7684\u65F6\u95F4\u3001\u5730\u70B9\u4E0E\u73B0\u573A\u7167\u7247\u3002")}</div>
</section>

<section class="yn-section yn-operations" id="yn-operations">
 ${head2("\u8FD0\u8425\u7BA1\u7406", "\u8FD0\u8425\u7AEF\u96C6\u4E2D\u5904\u7406\u8BA2\u5355\u72B6\u6001\u3001\u966A\u8BCA\u5458\u8D44\u8D28\u4E0E\u57CE\u5E02\u4EBA\u5458\u4F9B\u7ED9\uFF0C\u5E76\u63D0\u4F9B\u8BC4\u4EF7\u3001\u552E\u540E\u53CA\u8D39\u7528\u89C4\u5219\u7BA1\u7406\u3002")}
 ${shot3("web-orders", "\u8BA2\u5355\u7BA1\u7406", "\u5206\u914D\u3001\u670D\u52A1\u4E0E\u8D39\u7528\u72B6\u6001\u540C\u5C4F\u5448\u73B0\uFF0C\u6BCF\u7B14\u8BA2\u5355\u90FD\u6709\u670D\u52A1\u8F68\u8FF9\u5165\u53E3\u3002")}
 ${sub("\u966A\u8BCA\u5458\u7BA1\u7406\u4E0E\u5165\u9A7B\u5BA1\u6838", "\u201C\u5728\u5C97\u4EBA\u5458 / \u5165\u9A7B\u5BA1\u6838\u201D\u653E\u5728\u966A\u8BCA\u5458\u7BA1\u7406\u5185\uFF0C\u5404\u81EA\u4FDD\u7559\u7B5B\u9009\u4E0E\u5F85\u5904\u7406\u72B6\u6001\uFF0C\u51CF\u5C11\u4EBA\u5458\u6863\u6848\u548C\u8D44\u8D28\u6750\u6599\u7684\u5206\u6563\u3002")}
 ${shot3("web-audit", "\u966A\u8BCA\u5458\u7BA1\u7406 \xB7 \u5165\u9A7B\u5BA1\u6838")}
 ${sub("\u57CE\u5E02\u4F9B\u7ED9\u4E0E\u4EBA\u5458\u8BE6\u60C5", "\u5730\u56FE\u8868\u8FBE\u966A\u8BCA\u5458\u7684\u670D\u52A1\u57CE\u5E02\u5206\u5E03\uFF1B\u9009\u4E2D\u4EBA\u5458\u540E\u5C55\u793A\u7ECF\u9A8C\u3001\u719F\u6089\u533B\u9662\u4E0E\u8054\u7CFB\u65B9\u5F0F\uFF0C\u8F85\u52A9\u8FD0\u8425\u8C03\u914D\u3002")}
 ${shot3("web-map", "\u4EBA\u5458\u5730\u56FE", "\u70B9\u4F4D\u4E3A\u793A\u4F8B\u670D\u52A1\u57CE\u5E02\uFF0C\u975E\u5B9E\u65F6\u5B9A\u4F4D\u3002")}
 ${sub("\u9884\u7EA6\u4E0E\u552E\u540E\u652F\u6301", "\u7528\u6237\u4E0E\u6743\u76CA\u652F\u6301\u9884\u7EA6\uFF0C\u8BC4\u4EF7\u4E0E\u552E\u540E\u627F\u63A5\u53CD\u9988\uFF0C\u670D\u52A1\u914D\u7F6E\u7EDF\u4E00\u8303\u56F4\u548C\u8D39\u7528\u89C4\u5219\u3002")}
 <figure class="yn-support">${imageLink({ src: base3 + "operations-collection.webp", alt: "\u8FD0\u8425\u652F\u6491\u80FD\u529B\u6982\u89C8\uFF1A\u7528\u6237\u7BA1\u7406\u3001\u6743\u76CA\u7BA1\u7406\u3001\u8BC4\u4EF7\u7BA1\u7406\u3001\u552E\u540E\u7BA1\u7406\u4E0E\u670D\u52A1\u914D\u7F6E\uFF0C\u4E94\u5F20\u5B8C\u6574\u540E\u53F0\u9875\u9762", width: 2400, height: 1480, className: "yn-collection-image" })}<figcaption>\u7528\u6237\u4E0E\u6743\u76CA \xB7 \u8BC4\u4EF7\u4E0E\u552E\u540E \xB7 \u670D\u52A1\u914D\u7F6E</figcaption></figure>
 <footer class="yn-closing"><p class="yn-note">\u754C\u9762\u4E0E\u4E1A\u52A1\u6570\u636E\u4E3A\u8BBE\u8BA1\u65B9\u6848\u793A\u4F8B\uFF1B\u7167\u7247\u4E3A AI \u751F\u6210\u7684\u573A\u666F\u793A\u610F\u3002</p></footer>
</section>
</div>`;
  }
  function bindYunongCase(host) {
    const scroller2 = host.closest(".detail-view"), toc = host.querySelector(".yn-toc");
    const links = [...toc.querySelectorAll("[data-yn-jump]")], sections2 = links.map((b) => host.querySelector("#" + b.dataset.ynJump));
    const indicator = document.createElement("span");
    indicator.className = "yn-toc-indicator";
    indicator.setAttribute("aria-hidden", "true");
    toc.append(indicator);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, active2 = -1, recenter = true;
    function track2() {
      frame = 0;
      if (host.hidden || scroller2.hidden) return;
      const toolbar = scroller2.querySelector(".detail-toolbar").offsetHeight;
      toc.style.setProperty("--yn-toolbar-height", toolbar + "px");
      const line = scroller2.getBoundingClientRect().top + toolbar + toc.offsetHeight + 24;
      let index2 = 0;
      sections2.forEach((s, n) => {
        if (s.getBoundingClientRect().top <= line) index2 = n;
      });
      if (scroller2.scrollHeight - scroller2.clientHeight - scroller2.scrollTop < 4) index2 = sections2.length - 1;
      const changed = index2 !== active2;
      active2 = index2;
      links.forEach((link2, n) => {
        link2.classList.toggle("is-active", n === index2);
        if (n === index2) link2.setAttribute("aria-current", "location");
        else link2.removeAttribute("aria-current");
      });
      const link = links[index2];
      indicator.style.width = link.offsetWidth + "px";
      indicator.style.transform = `translateX(${link.offsetLeft}px)`;
      indicator.style.top = link.offsetTop + link.offsetHeight - 3 + "px";
      indicator.classList.add("is-ready");
      if (changed || recenter) {
        const a = link.getBoundingClientRect(), b = toc.getBoundingClientRect();
        if (a.left < b.left + 12 || a.right > b.right - 12) toc.scrollTo({ left: Math.max(0, Math.min(toc.scrollWidth - toc.clientWidth, toc.scrollLeft + a.left - b.left - (toc.clientWidth - a.width) / 2)), behavior: reduced.matches ? "instant" : "smooth" });
        recenter = false;
      }
    }
    const schedule2 = () => {
      if (!frame) frame = nextFrame(track2);
    };
    scroller2.addEventListener("scroll", schedule2, { passive: true });
    host.addEventListener("click", (e) => {
      const link = e.target.closest("[data-yn-jump]");
      if (!link) return;
      const target = host.querySelector("#" + link.dataset.ynJump);
      const inset = scroller2.querySelector(".detail-toolbar").offsetHeight + toc.offsetHeight + 12;
      scroller2.scrollTo({ top: scroller2.scrollTop + target.getBoundingClientRect().top - scroller2.getBoundingClientRect().top - inset, behavior: "instant" });
      schedule2();
    });
    const resize = resizeWatch(() => {
      recenter = true;
      schedule2();
    });
    resize.observe(host);
    resize.observe(toc);
    resize.observe(scroller2);
    host.addEventListener("load", schedule2, true);
    const visibility = mutationWatch(() => {
      recenter = true;
      schedule2();
    });
    visibility.observe(host, { attributes: true, attributeFilter: ["hidden"] });
    visibility.observe(scroller2, { attributes: true, attributeFilter: ["hidden"] });
    schedule2();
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
    { project: zhuozaiProject, render: renderZhuozaiCase, bind: bindZhuozaiCase, id: "zhuozai" },
    { project: yunongProject, render: renderYunongCase, bind: bindYunongCase, id: "yunong" },
    { project: yanshujuProject, render: renderYanshujuCase, bind: bindYanshujuCase, id: "yanshuju" },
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
    host.id = item.id + "-case";
    document.title = project.title + " \xB7 Design Showcase";
    page.querySelector("#detail-name").textContent = project.title;
    page.querySelector("#detail-count").textContent = String(index + 1).padStart(2, "0") + " / " + String(cases.length).padStart(2, "0");
    page.querySelector("#project").hidden = false;
    scroller.classList.add("is-" + item.id);
    host.innerHTML = item.render();
    watchMedia(host);
    host.addEventListener('click',e=>{const a=e.target.closest('a[data-image-preview]');if(a&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&actions.preview(a))e.preventDefault()});
    item.bind(host);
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
    host.addEventListener("click", (event) => {
      const nextButton = event.target.closest("[data-case-next]");
      if (nextButton) {
        requestView("open", next);
        return;
      }
      const jump = event.target.closest("[data-case-jump]");
      if (!jump) return;
      const target = host.querySelector("#" + jump.dataset.caseJump);
      if (!target) return;
      const top = jump.dataset.caseJump === "zz-top" ? 0 : scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - page.querySelector(".detail-toolbar").offsetHeight - host.querySelector(".zz-toc").offsetHeight - 12;
      scroller.scrollTo({ top, behavior: "instant" });
    });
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
