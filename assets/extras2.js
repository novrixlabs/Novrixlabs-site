/* site-extras-2: holographic vial labels, power-on section reveals, 3D best-seller display case, chrome cursor.
   Visual only: reads the page but never changes prices, the cart, the order text or any data line.
   No network requests. Off or static under prefers-reduced-motion. EN + ES. */
(() => {
  "use strict";
  if (window.__NXX2) return;
  const NX = window.__NX; if (!NX) return;
  const D = document, H = D.documentElement, W = window;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => RM.matches;
  const es = () => (H.lang || "").toLowerCase().startsWith("es");
  const mk = (tag, cls, txt) => { const e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const API = W.__NXX2 = {};
  /* compliance guard (same list as the menu layer): never show these anywhere, HCG is never promoted */
  const BLOCK = /testosterone|nvleq|anavar|havoc|trenbolone|nandrolone|boldenone|oxandrolone|masteron|primobolan|semaglutide|cockbomb|\bhgh\b|somatropin|191aa|nvl-h|j2941|hulk|nightfall|\bhcg\b|\d\s*iu\b/i;
  const langCbs = []; new MutationObserver(() => langCbs.forEach((f) => { try { f(); } catch (e) {} })).observe(H, {attributes: true, attributeFilter: ["lang"]});

  const start = () => { for (const f of [holo, reveals, showcase, cursor]) try { f(); } catch (e) { console.warn("extras2", f.name, e); } };
  { const l = mk("link"); l.rel = "stylesheet"; l.href = "assets/extras2.css?v=2"; let go = false; const run = () => { if (go) return; go = true; start(); }; l.onload = run; l.onerror = () => {}; D.head.append(l); }

  /* ---------- 1. Holographic vial labels ----------
     A foil layer sits over the label of each vial photo / SVG vial (color-dodge, so the black panel and the white type stay put and only the
     iridescent shards catch the light). Desktop: follows the pointer. Android: device tilt (no permission needed). iOS and other touch: a slow idle shimmer.
     Only plates in view are touched; one rAF per input change. */
  function holo() {
    if (still() || !("IntersectionObserver" in W)) return;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const BOX = {vial: [.335, .665, .405, .725], lineup: [.2, .8, .43, .82]};
    const vis = new Set(); let raf = 0, px = .5, py = .38, tilt = false, dirty = true;
    const place = (pl) => {
      const o = pl.__x2h; if (!o) return; const pr = pl.getBoundingClientRect(); if (!pr.width) return;
      const img = pl.querySelector(":scope>img"), svg = pl.querySelector(":scope>svg.nxvial");
      let x, y, w, h;
      if (img) {
        const b = pl.classList.contains("nxsv-ph") ? BOX.lineup : BOX.vial;
        const nw = img.naturalWidth || +img.getAttribute("width") || 600, nh = img.naturalHeight || +img.getAttribute("height") || 750;
        const ir = {l: img.offsetLeft, t: img.offsetTop, w: img.offsetWidth, h: img.offsetHeight}; if (!ir.w) return;
        const s = Math.max(ir.w / nw, ir.h / nh), dw = nw * s, dh = nh * s, ox = ir.l + (ir.w - dw) / 2, oy = ir.t + (ir.h - dh) / 2;
        x = ox + b[0] * dw; y = oy + b[2] * dh; w = (b[1] - b[0]) * dw; h = (b[3] - b[2]) * dh;
      } else if (svg) {
        const r = svg.querySelector(".nxv-lab rect"); if (!r) return; const rr = r.getBoundingClientRect();
        x = rr.left - pr.left; y = rr.top - pr.top; w = rr.width; h = rr.height;
      } else return;
      o.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`;
      pl.__x2p = pr.width + "x" + pr.height;
    };
    const io = new IntersectionObserver((ents) => { for (const e of ents) { const pl = e.target;
      if (e.isIntersecting) { vis.add(pl); pl.classList.add("x2-hv"); if (pl.__x2p !== e.boundingClientRect.width + "x" + e.boundingClientRect.height) place(pl); }
      else { vis.delete(pl); pl.classList.remove("x2-hv"); } } kick(); }, {rootMargin: "60px 0px"});
    const add = (pl) => { if (pl.__x2h || BLOCK.test(pl.textContent + " " + ((pl.querySelector("img") || {}).alt || ""))) return;
      if (!pl.querySelector(":scope>img, :scope>svg.nxvial")) return;
      const o = mk("i", "x2-holo"); o.setAttribute("aria-hidden", "true"); o.append(mk("b"), mk("s")); pl.__x2h = o; pl.append(o);
      const im = pl.querySelector(":scope>img"); if (im && !im.complete) im.addEventListener("load", () => { pl.__x2p = ""; if (vis.has(pl)) place(pl); }, {once: true});
      io.observe(pl); };
    const scan = (root) => { for (const pl of (root || D).querySelectorAll("#nxgrid .nxc-plate, #nxshelf .nxsv-ph")) add(pl); };
    scan();
    const grid = D.getElementById("nxgrid"); if (grid) new MutationObserver(() => scan(grid)).observe(grid, {childList: true, subtree: true});
    let rt = 0; W.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { for (const pl of vis) { pl.__x2p = ""; place(pl); } kick(); }, 150); }, {passive: true});
    /* per frame: only transforms on the foil's two inner layers (compositor work, no repaint), and only for plates in view */
    function frame() {
      raf = 0; if (!dirty) return; dirty = false;
      const vw = innerWidth || 1, vh = innerHeight || 1, rs = [];
      for (const pl of vis) rs.push([pl, pl.getBoundingClientRect()]);
      for (const [pl, r] of rs) {
        const o = pl.__x2h; if (!o) continue;
        const cx = (r.left + r.width / 2) / vw, cy = (r.top + r.height / 2) / vh, dx = clamp((px - cx) * 1.6, -1, 1), dy = clamp((py - cy) * 1.6, -1, 1);
        o.firstChild.style.transform = `translate3d(${(dx * 24).toFixed(2)}%,${(dy * 12).toFixed(2)}%,0)`;
        o.lastChild.style.transform = `translate3d(${(-dx * 30).toFixed(2)}%,0,0)`;
      }
    }
    function kick() { dirty = true; if (!raf && (fine || tilt)) raf = requestAnimationFrame(frame); }
    if (fine) {
      W.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" && e.pointerType !== "pen") return; px = e.clientX / (innerWidth || 1); py = e.clientY / (innerHeight || 1); kick(); }, {passive: true});
    } else {
      H.classList.add("x2-idle");
      /* Android & co: tilt without asking. iOS needs a permission prompt for this, so it keeps the idle shimmer instead. */
      const DOE = W.DeviceOrientationEvent;
      if (DOE && typeof DOE.requestPermission !== "function") {
        W.addEventListener("deviceorientation", (e) => { if (e.gamma == null || e.beta == null) return;
          if (!tilt) { tilt = true; H.classList.remove("x2-idle"); }
          px = clamp(.5 + e.gamma / 60, 0, 1); py = clamp(.5 + (e.beta - 45) / 70, 0, 1); kick(); }, {passive: true});
        W.addEventListener("scroll", () => { if (tilt) kick(); }, {passive: true});
      }
    }
    API.holo = {vis, place, get mode() { return fine ? "pointer" : tilt ? "tilt" : "idle"; }};
  }

  /* ---------- 2. Power-on section reveals ----------
     Progressive: content is visible in the HTML. Only panels that start fully below the fold get the pre-state, and only after this script runs,
     so crawlers, no-JS users and anything above the fold never see an invisible frame. Titles flicker on once per section, the first time they scroll in. */
  function reveals() {
    if (still() || !("IntersectionObserver" in W)) return;
    const PANELS = ["#nxboard", "#nx-main > .nxrail", "#nxlatest", "#bulk", "#reviews"];
    const TITLES = ["#shop h2", "#nxlatest > h2, #nxlatest h2:first-of-type", "#bulk h2", "#reviews h2", "#nxboard .nxboard-h .nxey"];
    const seen = new Set(), vh = () => innerHeight || 800;
    const below = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top > vh() + 4; };
    const pend = new Set();
    const show = (el) => { if (!pend.delete(el)) return; pio.unobserve(el); el.classList.add("x2-rv-in"); const done = () => el.classList.remove("x2-rv", "x2-rv-in"); el.addEventListener("transitionend", done, {once: true}); setTimeout(done, 900); if (!pend.size) W.removeEventListener("scroll", onScroll); };
    const pio = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) show(e.target); }, {rootMargin: "0px 0px -6% 0px", threshold: 0});
    /* a fast fling can jump clean over a panel between two observer checks: anything scrolled past is revealed too */
    let sr = 0; const onScroll = () => { if (sr) return; sr = requestAnimationFrame(() => { sr = 0; for (const el of [...pend]) if (el.getBoundingClientRect().top < vh() * .94) show(el); }); };
    for (const s of PANELS) { const el = D.querySelector(s); if (el && below(el)) { el.classList.add("x2-rv"); pend.add(el); pio.observe(el); } }
    if (pend.size) W.addEventListener("scroll", onScroll, {passive: true});
    const flick = (h) => { h.classList.add("x2-pw"); const done = () => h.classList.remove("x2-pw"); h.addEventListener("animationend", done, {once: true}); setTimeout(done, 1200); };
    const tio = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) { tio.unobserve(e.target); flick(e.target); } }, {rootMargin: "0px 0px -12% 0px"});
    const watch = (h, key) => { if (!h || seen.has(key)) return; seen.add(key); if (!below(h)) return; tio.observe(h); };
    for (const s of TITLES) { const h = D.querySelector(s); if (h) watch(h, s); }
    /* group titles in the product grid: watched once per group id; re-renders from search/filters never replay */
    const grid = D.getElementById("nxgrid");
    const scanG = () => { if (!grid) return; for (const g of grid.querySelectorAll(":scope > section.nxgrp")) { const h = g.querySelector(".nxgrp-h h2"); if (h && !h.__x2w) { h.__x2w = 1; watch(h, "g:" + (g.id || h.textContent)); } } };
    scanG(); if (grid) new MutationObserver(scanG).observe(grid, {childList: true});
    API.reveals = {seen};
  }

  /* ---------- 3. 3D display case ----------
     The existing best-seller lineup (built by premium-pack from BESTSELLERS, compliance-filtered there) is arranged on a slowly turning chrome
     platter. Drag / swipe to spin; taps still open the product sheet through the existing buttons. Pauses on hover, touch, focus, off-screen.
     Reduced motion keeps the original static row. */
  function showcase() {
    const sec = D.getElementById("nxshelf"), row = D.getElementById("nxshelf-row"); if (!sec || !row || sec.hidden || still()) return;
    const stage = row.closest(".nxshelf-stage"); if (!stage) return;
    for (const li of [...row.children]) if (BLOCK.test(li.textContent + " " + (li.dataset.slug || ""))) li.remove();
    const items = [...row.querySelectorAll(":scope > .nxsv")].sort((a, b) => (+a.dataset.r || 9) - (+b.dataset.r || 9)); const n = items.length; if (n < 3) return;
    const step = 360 / n;
    items.forEach((li, i) => { const k = i + 1; li.__x2a = k === 1 ? 0 : (k % 2 === 0 ? -(k / 2) : (k - 1) / 2) * step; });
    const plat = mk("div", "x2-plat"); plat.setAttribute("aria-hidden", "true"); plat.append(mk("i")); stage.insertBefore(plat, row);
    { const hint = stage; if (hint) { const h2 = mk("span", "x2-hint2"); h2.setAttribute("aria-hidden", "true"); API.hint = h2; stage.addEventListener("pointerdown", () => setTimeout(() => h2.classList.add("x2-gone"), 1200), {once: true}); h2.setAttribute("data-noes", ""); const txt = () => { const touch = !matchMedia("(hover: hover)").matches; h2.textContent = es() ? (touch ? "Desliza para girar" : "Arrastra para girar") : (touch ? "Swipe to spin" : "Drag to spin"); }; txt(); langCbs.push(txt); hint.append(h2); } }
    sec.classList.add("x2-case", "x2-morph"); setTimeout(() => sec.classList.remove("x2-morph"), 650);
    let rot = 0, vel = 0, last = 0, raf = 0, hover = false, held = false, focus = false, onscreen = true, resumeAt = 0, drag = null, suppress = false;
    const SPEED = 9; /* deg per second */
    const geo = () => { const w = stage.clientWidth; const phone = w < 520; return {R: phone ? Math.min(w * .36, 150) : Math.min(w * .3, 290), iw: phone ? 96 : w < 860 ? 116 : 136, lift: phone ? 46 : 66}; };
    let G = geo(); new ResizeObserver(() => { G = geo(); paint(); }).observe(stage);
    function paint() {
      const {R, iw, lift} = G;
      for (const li of items) {
        const a = (li.__x2a + rot) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), d = (c + 1) / 2; /* depth 0 back .. 1 front */
        const sc = .58 + .5 * d, x = s * R, y = -(1 - d) * lift;
        li.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px),${y.toFixed(1)}px,0) scale(${sc.toFixed(3)})`;
        li.style.zIndex = String(10 + Math.round(d * 100));
        li.style.setProperty("--x2w", iw + "px"); li.style.setProperty("--x2b", (.42 + .62 * d).toFixed(3)); li.style.setProperty("--x2lo", clamp((d - .62) * 3.2, 0, 1).toFixed(2));
        li.classList.toggle("x2-front", d > .92);
      }
      plat.style.setProperty("--x2rot", (rot % 360).toFixed(2) + "deg");
    }
    const paused = () => hover || held || focus || !onscreen || D.hidden || performance.now() < resumeAt;
    function tick(t) {
      raf = 0; const dt = last ? Math.min(64, t - last) / 1000 : 0; last = t;
      if (drag) { /* position set by the pointer */ }
      else if (Math.abs(vel) > 2) { rot += vel * dt; vel *= Math.pow(.06, dt); }
      else if (!paused()) { vel = 0; rot += SPEED * dt; }
      else if (snapTo != null) { const dlt = ((snapTo - rot + 540) % 360) - 180; if (Math.abs(dlt) < .2) { rot += dlt; snapTo = null; } else rot += dlt * Math.min(1, dt * 7); }
      paint();
      if (drag || Math.abs(vel) > 2 || !paused() || snapTo != null) raf = requestAnimationFrame(tick); else last = 0;
    }
    let snapTo = null;
    const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
    API.case = {items, get rot() { return rot; }, get paused() { return paused(); }, run};
    stage.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { hover = true; } });
    stage.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { hover = false; resumeAt = performance.now() + 400; setTimeout(run, 420); } });
    stage.addEventListener("pointerdown", (e) => { if (e.button) return; held = true; snapTo = null; drag = {id: e.pointerId, x: e.clientX, y: e.clientY, r0: rot, on: false, t: performance.now(), lx: e.clientX}; suppress = false; vel = 0; });
    stage.addEventListener("pointermove", (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.2) { drag.on = true; suppress = true; stage.classList.add("x2-drag"); try { stage.setPointerCapture(e.pointerId); } catch (x) {} run(); } else if (Math.abs(dy) > 10) { drag = null; return; } else return; }
      const now = performance.now(), k = 360 / (Math.PI * 2 * G.R) * 1.1; rot = drag.r0 + dx * k;
      const dtm = Math.max(8, now - drag.t); vel = clamp((e.clientX - drag.lx) * k / dtm * 1000, -420, 420); drag.t = now; drag.lx = e.clientX; paint(); });
    const end = (e) => { if (drag && e.pointerId === drag.id) { if (!drag.on) vel = 0; if (performance.now() - drag.t > 90) vel = 0; drag = null; stage.classList.remove("x2-drag"); }
      held = false; resumeAt = performance.now() + (e.pointerType === "mouse" ? 300 : 2200); run(); setTimeout(run, e.pointerType === "mouse" ? 320 : 2250); };
    stage.addEventListener("pointerup", end); stage.addEventListener("pointercancel", end);
    stage.addEventListener("click", (e) => { if (suppress) { e.preventDefault(); e.stopPropagation(); suppress = false; } }, true);
    stage.addEventListener("dragstart", (e) => e.preventDefault());
    row.addEventListener("focusin", (e) => { const li = e.target.closest(".nxsv"); focus = true; if (li) { snapTo = -li.__x2a; run(); } });
    row.addEventListener("focusout", () => { focus = false; resumeAt = performance.now() + 1500; setTimeout(run, 1520); });
    new IntersectionObserver((ents) => { onscreen = ents[ents.length - 1].isIntersecting; if (onscreen) run(); }).observe(stage);
    D.addEventListener("visibilitychange", () => { if (!D.hidden) run(); });
    paint(); setTimeout(run, 700);
  }

  /* ---------- 4. Chrome cursor ----------
     Mouse / fine pointers only. The arrow is moved inside the pointermove handler itself (no easing), so it never trails the real pointer;
     only the faint purple trail eases behind it. Over text fields, links, buttons and other controls the native cursor comes back (I-beam, hand).
     Off on touch, reduced motion, forced colors, and the moment a touch or pen tap is seen. */
  function cursor() {
    const mq = matchMedia("(hover: hover) and (pointer: fine)"), fc = matchMedia("(forced-colors: active)");
    if (!mq.matches || still() || fc.matches) return;
    const NATIVE = 'a,button,input,textarea,select,label,summary,option,iframe,[role="button"],[role="tab"],[role="link"],[role="option"],[role="slider"],[contenteditable],[tabindex]:not([tabindex="-1"])';
    const cu = mk("div", "x2-cu"); cu.setAttribute("aria-hidden", "true");
    cu.innerHTML = '<svg viewBox="0 0 22 28"><defs><linearGradient id="x2c-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="#cfd2de"/><stop offset=".5" stop-color="#6e7184"/><stop offset=".7" stop-color="#eceef6"/><stop offset="1" stop-color="#8d90a4"/></linearGradient></defs><path d="M1.5 1.5v21.2l5.6-5.2 3.7 8.6 3.6-1.6-3.6-8.4 7.7-.3z" fill="url(#x2c-g)" stroke="#1a1626" stroke-width="1.3" stroke-linejoin="round"/><path d="M3.4 5.2v13" stroke="#fff" stroke-opacity=".8" stroke-width=".9" stroke-linecap="round"/><path d="M1.5 1.5v21.2l5.6-5.2" fill="none" stroke="#b58bff" stroke-opacity=".7" stroke-width=".6"/></svg>';
    const NT = 6, tr = []; for (let i = 0; i < NT; i++) { const t = mk("i", "x2-tr"); t.setAttribute("aria-hidden", "true"); t.style.setProperty("--o", (.42 * (1 - i / NT)).toFixed(2)); t.style.width = t.style.height = (8 - i * .8).toFixed(1) + "px"; tr.push({el: t, x: -100, y: -100}); }
    let x = -100, y = -100, raf = 0, on = false, live = true, overNative = false;
    const enable = () => { D.body.append(cu, ...tr.map((t) => t.el)); H.classList.add("x2-cur"); };
    const disable = () => { live = false; H.classList.remove("x2-cur"); cu.remove(); tr.forEach((t) => t.el.remove()); };
    const show = (v) => { if (v === on) return; on = v; cu.classList.toggle("on", v); for (const t of tr) t.el.classList.toggle("on", v); };
    const step = () => { raf = 0; let px = x, py = y, moving = false;
      for (let i = 0; i < NT; i++) { const t = tr[i], k = .42 - i * .03; t.x += (px - t.x) * k; t.y += (py - t.y) * k; if (Math.abs(px - t.x) + Math.abs(py - t.y) > .3) moving = true; t.el.style.transform = `translate3d(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px,0)`; px = t.x; py = t.y; }
      if (moving) raf = requestAnimationFrame(step); };
    D.addEventListener("pointermove", (e) => { if (!live) return; if (e.pointerType !== "mouse") { if (e.pointerType === "touch") disable(); return; }
      x = e.clientX; y = e.clientY; cu.style.transform = `translate3d(${x}px,${y}px,0)`;
      const tg = e.target, nat = !!(tg && tg.closest && tg.closest(NATIVE)); overNative = nat;
      if (!on && !nat) for (const t of tr) { t.x = x; t.y = y; }
      show(!nat); if (!raf) raf = requestAnimationFrame(step); }, {passive: true, capture: true});
    D.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.pointerType === "pen") disable(); }, {passive: true, capture: true});
    D.addEventListener("mouseout", (e) => { if (!e.relatedTarget) show(false); }, {passive: true});
    W.addEventListener("blur", () => show(false));
    const off = () => { if (!mq.matches || still() || fc.matches) disable(); };
    for (const m of [mq, RM, fc]) m.addEventListener ? m.addEventListener("change", off) : m.addListener(off);
    enable();
    API.cursor = {el: cu, get on() { return on; }, get live() { return live; }, get overNative() { return overNative; }};
  }
})();
