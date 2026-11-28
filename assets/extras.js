/* site-extras: bulk case meter, chrome N tilt, vial turn, add-to-cart pulse, DNA order tracker.
   Visual only. Reads the site's own pricing (window.__NX.totals / MULTI / SALE / DCAP) and never changes prices, the cart or the order text.
   No network requests. Everything respects prefers-reduced-motion. EN + ES (same lang check as the Forge kit guard). */
(() => {
  "use strict";
  if (window.__NXX) return;
  const NX = window.__NX; if (!NX) return;
  const D = document, H = D.documentElement;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const still = () => RM.matches;
  const es = () => (H.lang || "").toLowerCase().startsWith("es");
  const mk = (tag, cls, txt) => { const e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const API = window.__NXX = {};
  { const l = mk("link"); l.rel = "stylesheet"; l.href = "assets/extras.css?v=1"; D.head.append(l); }

  /* ---------- 1. Bulk case meter (cart drawer) ---------- */
  const S1 = {
    title: ["Bulk case", "Caja por volumen"],
    items: (n) => es() ? n + (n === 1 ? " artículo" : " artículos") : n + (n === 1 ? " item" : " items"),
    applied: (p) => es() ? p + "% de descuento aplicado" : p + "% off applied",
    none: ["No item discount yet", "Aún sin descuento por cantidad"],
    unlock: (k, p) => es() ? "Agrega " + k + (k === 1 ? " artículo más" : " artículos más") + " para desbloquear " + p + "% de descuento" : "Add " + k + " more item" + (k === 1 ? "" : "s") + " to unlock " + p + "% off",
    reach: (k, c) => es() ? "Agrega " + k + (k === 1 ? " artículo más" : " artículos más") + " para llegar al descuento máximo del " + c + "%" : "Add " + k + " more item" + (k === 1 ? "" : "s") + " to reach the " + c + "% max discount",
    max: (c) => es() ? "Llegaste al descuento máximo del " + c + "%" : "You\u2019ve reached the " + c + "% max discount",
    tmax: (c) => es() ? c + "% máx." : c + "% max",
    total: (s, c) => es() ? "Ahorro total en este pedido: " + s + "% (máx. " + c + "%)" : "Total savings this order: " + s + "% (max " + c + "%)",
    aria: ["Item discount progress", "Progreso del descuento por cantidad"]
  };
  const t2 = (a) => a[es() ? 1 : 0];
  const r2 = (x) => Math.round(x * 100) / 100;
  /* Same rules as the site's checkout (totals) and its own "Add N more" nudge; nothing here feeds back into pricing. */
  function caseState() {
    const T = NX.totals(); if (!T || !T.n) return null;
    const saleT = NX.saleOn && NX.SALE && Array.isArray(NX.SALE.tiers) && (!NX.SALE.minSub || T.sub >= NX.SALE.minSub) ? NX.SALE.tiers : [];
    const cap = NX.DCAP, capPct = Math.round(cap * 100);
    const off = (T.vip || 0) + (T.crew || 0) + (T.deal || 0) + (T.disc || 0) + (T.so || 0) + (T.ref || 0) - (T.lift || 0);
    const base = T.reg || T.sub;
    const atCap = T.capped || off >= base * cap - 0.004;
    const cands = []; for (const [m, pc] of NX.MULTI.tiers) if (T.mn < m && pc > T.pct) cands.push([m - T.mn, pc]);
    for (const [m, pc] of saleT) if (T.n < m && pc > T.pct) cands.push([m - T.n, pc]);
    cands.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let next = null;
    if (!atCap && T.mn > 0 && cands[0]) {
      const [k, pc] = cands[0];
      /* most an item-count discount can still be today, after VIP / deal pricing already used part of the 25% cap */
      const room = r2(base * cap - (T.vip || 0) - (T.deal || 0) - (T.crew || 0));
      const most = T.sub > 0 ? Math.floor(room / T.sub * 1000) / 10 : 0;
      next = pc <= most + 0.001 ? {k, pc, kind: "unlock"} : {k, pc: Math.min(pc, Math.max(0, most)), kind: "reach"};
    }
    const lad = new Map(); for (const [m, pc] of NX.MULTI.tiers) lad.set(m, Math.max(lad.get(m) || 0, pc)); for (const [m, pc] of saleT) lad.set(m, Math.max(lad.get(m) || 0, pc));
    const ticks = []; let best = 0; for (const [m, pc] of [...lad].sort((a, b) => a[0] - b[0])) if (pc > best) { best = pc; ticks.push([m, Math.min(pc, capPct), pc >= capPct]); }
    const count = saleT.length ? T.n : T.mn, span = ticks.length ? ticks[ticks.length - 1][0] : 20;
    return {T, count, span, ticks, atCap, next, capPct, totalPct: base > 0 ? Math.round(off / base * 1000) / 10 : 0, stacked: (T.vip || 0) + (T.deal || 0) + (T.so || 0) + (T.ref || 0) > 0};
  }
  function paintCase() {
    const cart = D.getElementById("cart"); if (!cart) return;
    let box = D.getElementById("xc-case");
    const s = NX.CREWON ? null : caseState();
    if (!s) { if (box) box.remove(); return; }
    const prevF = box ? box.style.getPropertyValue("--f") : "0";
    box = mk("div", "xc-case"); box.id = "xc-case"; box.setAttribute("data-noes", ""); box.setAttribute("role", "group"); box.setAttribute("aria-label", t2(S1.aria));
    box.dataset.applied = String(s.T.pct || 0); box.dataset.next = s.next ? s.next.k + ":" + s.next.pc + ":" + s.next.kind : (s.atCap ? "cap" : "");
    const top = mk("div", "xc-top"); top.append(mk("b", null, t2(S1.title)), mk("span", null, S1.items(s.count) + " · " + (s.T.pct ? S1.applied(s.T.pct) : t2(S1.none)))); box.append(top);
    const meter = mk("div", "xc-meter"); meter.setAttribute("role", "meter"); meter.setAttribute("aria-valuemin", "0"); meter.setAttribute("aria-valuemax", String(s.capPct)); meter.setAttribute("aria-valuenow", String(s.T.pct || 0)); meter.setAttribute("aria-valuetext", s.T.pct ? S1.applied(s.T.pct) : t2(S1.none));
    const slots = mk("div", "xc-slots"); const nS = clamp(s.span, 1, 24);
    for (let i = 1; i <= nS; i++) { const sl = mk("i", i <= s.count ? "on" : ""); if (s.ticks.some((t) => t[0] === i)) sl.classList.add("tier"); slots.append(sl); }
    const f = clamp(s.count / nS, 0, 1); box.style.setProperty("--f", prevF || "0");
    meter.append(slots);
    const tk = mk("div", "xc-ticks"); for (const [m, pc, isMax] of s.ticks) { const t = mk("span", (s.count >= m ? "on" : "") + (isMax ? " mx" : "")); t.style.setProperty("--p", String(clamp((m - .5) / nS, 0, 1))); t.append(mk("em", null, m + "+"), mk("b", null, isMax ? S1.tmax(pc) : pc + "%")); tk.append(t); }
    meter.append(tk); box.append(meter);
    const msg = s.atCap ? S1.max(s.capPct) : s.next ? (s.next.kind === "unlock" ? S1.unlock(s.next.k, s.next.pc) : S1.reach(s.next.k, s.capPct)) : "";
    if (msg) box.append(mk("p", "xc-next" + (s.atCap ? " cap" : ""), msg));
    if (s.stacked && s.totalPct > 0) box.append(mk("small", "xc-tot", S1.total(Math.min(s.totalPct, s.capPct), s.capPct)));
    const sum = cart.querySelector(".csum");
    if (sum) { sum.before(box); for (const p of sum.querySelectorAll("p.bigb.mb")) if (/%/.test(p.textContent) && !/\$/.test(p.textContent)) p.classList.add("xc-dup"); } else cart.append(box);
    requestAnimationFrame(() => box.style.setProperty("--f", String(f)));
  }
  API.caseState = caseState; API.paintCase = paintCase;

  /* ---------- 4. Add-to-cart pulse ---------- */
  const vis = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== "hidden" ? r : null; };
  let lastBtn = null, lastRect = null, lastAt = 0, prevN = (() => { try { return NX.totals().n; } catch (e) { return 0; } })();
  const note = (e) => { const b = e.target.closest && e.target.closest("button,[role=button],a"); if (b) { lastBtn = b; lastRect = vis(b); lastAt = performance.now(); } };
  D.addEventListener("pointerdown", note, true); D.addEventListener("click", note, true);
  function bump() { const bd = D.getElementById("nx-cart-n"), cb = D.getElementById("nx-cart"); for (const el of [bd, cb]) { if (!el) continue; el.classList.remove("xa-bump"); void el.offsetWidth; el.classList.add("xa-bump"); setTimeout(() => el.classList.remove("xa-bump"), 700); } }
  function fly(from) {
    /* the header cart; while a product sheet is open the header slides away, so aim at the spot where it lives (top right) */
    const cb = D.getElementById("nx-cart"); let to = vis(cb) || vis(D.getElementById("tray-toggle"));
    if (!to && cb) { const r = cb.getBoundingClientRect(); if (r.width > 0) to = {left: r.left, width: r.width, top: 6, height: r.height}; }
    if (still() || !from || !to || !D.body.animate) { bump(); return; }
    const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2, x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
    const dot = mk("i", "xa-dot"); dot.setAttribute("aria-hidden", "true"); dot.style.left = x0 + "px"; dot.style.top = y0 + "px"; D.body.append(dot);
    const dx = x1 - x0, dy = y1 - y0, lift = Math.min(160, Math.abs(dx) * .35 + 60);
    const a = dot.animate([
      {transform: "translate(-50%,-50%) scale(.6)", opacity: 0},
      {transform: `translate(calc(-50% + ${dx * .12}px),calc(-50% + ${dy * .12 - lift * .55}px)) scale(1.15)`, opacity: 1, offset: .18},
      {transform: `translate(calc(-50% + ${dx * .55}px),calc(-50% + ${dy * .55 - lift}px)) scale(1)`, opacity: 1, offset: .55},
      {transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.45)`, opacity: .9}
    ], {duration: 620, easing: "cubic-bezier(.4,.1,.3,1)"});
    a.onfinish = a.oncancel = () => { dot.remove(); bump(); };
  }
  function onTray() {
    let n = 0; try { n = NX.totals().n; } catch (e) { return; }
    const grew = n > prevN; prevN = n;
    if (grew && performance.now() - lastAt < 1600) {
      const from = (lastBtn && D.contains(lastBtn) && vis(lastBtn)) || lastRect;
      fly(from);
      try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) {}
    }
  }
  API.onTray = onTray;
  NX.hookTray(() => { paintCase(); onTray(); });
  paintCase();

  /* ---------- 2. Chrome N tilt (pointer on desktop, motion sensor where no permission is needed; iOS keeps its idle float) ---------- */
  (() => {
    const r3d = D.querySelector("#nx-reactor .nx-r3d"), host = D.getElementById("nx-reactor"); if (!r3d || !host) return;
    const gl = mk("span", "xn-glint"); gl.setAttribute("aria-hidden", "true"); r3d.append(gl);
    if (still() || !(window.CSS && CSS.supports("rotate", "1 1 0 4deg"))) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, inView = true, base = null;
    const MAX = 11;
    const loop = () => { raf = 0; cx += (tx - cx) * .12; cy += (ty - cy) * .12; const mag = Math.min(1, Math.hypot(cx, cy));
      if (mag < .002 && Math.hypot(tx, ty) < .002) { r3d.style.removeProperty("rotate"); host.style.removeProperty("--xn-gx"); host.style.removeProperty("--xn-gy"); host.classList.remove("xn-live"); return; }
      r3d.style.rotate = `${(-cy / (mag || 1)).toFixed(4)} ${(cx / (mag || 1)).toFixed(4)} 0 ${(mag * MAX).toFixed(2)}deg`;
      host.style.setProperty("--xn-gx", (50 + cx * 38).toFixed(1) + "%"); host.style.setProperty("--xn-gy", (42 + cy * 30).toFixed(1) + "%");
      raf = requestAnimationFrame(loop); };
    const kick = () => { host.classList.add("xn-live"); if (!raf) raf = requestAnimationFrame(loop); };
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { inView = es[0].isIntersecting; if (!inView) { tx = ty = 0; kick(); } }).observe(host);
    if (matchMedia("(hover:hover) and (pointer:fine)").matches) {
      addEventListener("pointermove", (e) => { if (!inView || e.pointerType !== "mouse") return; const r = host.getBoundingClientRect(); if (!r.width) return;
        const nx = (e.clientX - (r.left + r.width / 2)) / (Math.max(r.width, 360) * 1.1), ny = (e.clientY - (r.top + r.height / 2)) / (Math.max(r.height, 360) * 1.1);
        tx = clamp(nx, -1, 1); ty = clamp(ny, -1, 1); kick(); }, {passive: true});
      D.addEventListener("mouseleave", () => { tx = ty = 0; kick(); });
    } else if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission !== "function") {
      /* Android and similar: sensor data with no prompt. iOS needs a permission tap, so it is never asked; the idle float stays. */
      addEventListener("deviceorientation", (e) => { if (!inView || e.beta == null || e.gamma == null) return; if (!base) base = {b: e.beta, g: e.gamma};
        tx = clamp((e.gamma - base.g) / 25, -1, 1); ty = clamp((e.beta - base.b) / 25, -1, 1); kick(); }, {passive: true});
    }
    API.tiltTo = (x, y) => { tx = clamp(x, -1, 1); ty = clamp(y, -1, 1); kick(); };
  })();

  /* ---------- 3. Vial turn (drag sideways on a card photo or the product sheet photo) ---------- */
  (() => {
    const MAXA = 32;
    let g = null, eatClick = 0;
    const plateAt = (e) => {
      const t = e.target; if (!t.closest) return null;
      const sh = t.closest("#nx-sheet .nxsh-top .nxc-plate"); if (sh) return sh;
      const card = t.closest(".nxcards article.nxc"); if (!card) return null;
      const pl = card.querySelector(".nxc-plate"); if (!pl) return null; const r = pl.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? pl : null;
    };
    const glintOf = (pl) => pl.querySelector(":scope>.xv-glint") || (() => { const s = mk("i", "xv-glint"); s.setAttribute("aria-hidden", "true"); pl.append(s); return s; })();
    const set = (pl, a) => { const img = pl.querySelector(":scope>img"); if (!img) return; const rad = Math.abs(a) * Math.PI / 180;
      img.style.transform = a ? `rotateY(${a.toFixed(2)}deg) scale(${(1 + (1 / Math.cos(rad) - 1) * .9).toFixed(4)})` : "";
      pl.style.setProperty("--xv-a", (a / MAXA).toFixed(3)); };
    const settle = (pl, a0, v0) => { const img = pl.querySelector(":scope>img"); let a = a0, v = v0 || 0, last = performance.now();
      const step = (now) => { const dt = Math.min(32, now - last) / 16.7; last = now; v += (-a * .085) * dt; v *= Math.pow(.84, dt); a += v * dt;
        if (Math.abs(a) < .15 && Math.abs(v) < .15) { set(pl, 0); pl.classList.remove("xv-on"); if (img) img.style.transform = ""; return; } set(pl, clamp(a, -MAXA * 1.15, MAXA * 1.15)); requestAnimationFrame(step); };
      requestAnimationFrame(step); };
    D.addEventListener("pointerdown", (e) => { if (still() || (e.pointerType === "mouse" && e.button !== 0)) return; const pl = plateAt(e); if (!pl || !pl.querySelector(":scope>img")) return;
      g = {pl, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, a: 0, v: 0, lx: e.clientX, lt: performance.now(), tgt: e.target}; }, true);
    D.addEventListener("pointermove", (e) => { if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.on) { if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return; if (Math.abs(dx) < Math.abs(dy) * 1.25) { g = null; return; }
        g.on = true; g.pl.classList.add("xv-on"); glintOf(g.pl); try { g.tgt.setPointerCapture(e.pointerId); } catch (x) {} }
      const raw = dx * .55, a = Math.sign(raw) * MAXA * (1 - Math.exp(-Math.abs(raw) / MAXA)) * 1.15; const now = performance.now();
      g.v = (a - g.a) / Math.max(1, (now - g.lt) / 16.7); g.a = a; g.lt = now; set(g.pl, a); if (e.cancelable) e.preventDefault(); }, {capture: true, passive: false});
    const end = (e) => { if (!g || e.pointerId !== g.id) return; const was = g; g = null; if (!was.on) return; eatClick = performance.now(); settle(was.pl, was.a, clamp(was.v, -6, 6)); };
    D.addEventListener("dragstart", (e) => { if (e.target.closest && e.target.closest(".nxc-plate")) e.preventDefault(); }, true);
    D.addEventListener("pointerup", end, true); D.addEventListener("pointercancel", end, true);
    D.addEventListener("click", (e) => { if (eatClick && performance.now() - eatClick < 450) { eatClick = 0; e.stopPropagation(); e.preventDefault(); } }, true);
    /* one small turn when a product sheet opens, so people see the photo can move */
    const sheet = D.getElementById("nx-sheet");
    if (sheet && "MutationObserver" in window) { let was = sheet.classList.contains("on"); new MutationObserver(() => { const on = sheet.classList.contains("on"); if (on && !was && !still()) setTimeout(() => { const pl = sheet.querySelector(".nxsh-top .nxc-plate"); if (pl && pl.querySelector(":scope>img") && !g) { pl.classList.add("xv-on"); glintOf(pl); settle(pl, 0, 3.2); } }, 420); was = on; }).observe(sheet, {attributes: true, attributeFilter: ["class"]}); }
    API.vialSet = set; API.vialSettle = settle;
  })();

  /* ---------- 5. DNA progress bar on the order tracker (reads only what the existing TRACK lookup rendered) ---------- */
  const S5 = {ship: [["Ordered", "Pedido"], ["Paid", "Pagado"], ["Packed", "Empacado"], ["Shipped", "Enviado"], ["Delivered", "Entregado"]],
    pick: [["Ordered", "Pedido"], ["Paid", "Pagado"], ["Ready", "Listo"], ["Picked up", "Recogido"]], aria: ["Order progress", "Progreso del pedido"]};
  function helix(w, h) { const NS = "http://www.w3.org/2000/svg", svg = D.createElementNS(NS, "svg"); svg.setAttribute("viewBox", `0 0 ${w} ${h}`); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
    const mid = h / 2, amp = h * .34, per = 44; let a = "", b = "", rungs = "";
    for (let x = 0; x <= w; x += 2) { const s = Math.sin(x / per * Math.PI * 2); a += (x ? "L" : "M") + x + " " + (mid + s * amp).toFixed(2); b += (x ? "L" : "M") + x + " " + (mid - s * amp).toFixed(2); }
    for (let x = per / 8; x < w; x += per / 4) { const s = Math.sin(x / per * Math.PI * 2); if (Math.abs(s) > .2) rungs += `M${x.toFixed(1)} ${(mid + s * amp).toFixed(2)}V${(mid - s * amp).toFixed(2)}`; }
    svg.innerHTML = `<defs><linearGradient id="xt-g" x1="0" x2="1"><stop offset="0" stop-color="#c08bff"/><stop offset=".55" stop-color="#9b4dff"/><stop offset="1" stop-color="#5d7dff"/></linearGradient><clipPath id="xt-c"><rect class="xt-clip" x="0" y="0" width="0" height="${h}"/></clipPath></defs>
      <g class="xt-base"><path d="${rungs}"/><path d="${a}"/><path d="${b}"/></g><g class="xt-lit" clip-path="url(#xt-c)"><path class="r" d="${rungs}"/><path d="${a}"/><path d="${b}"/></g>`;
    return svg; }
  function dnaFor(trk) {
    if (trk.querySelector(":scope>.xt-dna")) return;
    const rows = [...trk.querySelectorAll(":scope>.trk-s")]; if (rows.length < 4) return; /* released / cancelled orders keep the plain list */
    const labels = rows.length === 4 ? S5.pick : S5.ship; let last = -1; rows.forEach((r, i) => { if (r.classList.contains("ok")) last = i; });
    const frac = last <= 0 ? 0 : last / (rows.length - 1);
    const box = mk("div", "xt-dna"); box.setAttribute("data-noes", ""); box.setAttribute("role", "progressbar"); box.setAttribute("aria-valuemin", "0"); box.setAttribute("aria-valuemax", String(rows.length - 1)); box.setAttribute("aria-valuenow", String(Math.max(0, last)));
    const W = 300, Hh = 34; const bar = mk("div", "xt-bar"); const svg = helix(W, Hh); bar.append(svg);
    const dots = mk("div", "xt-dots"); const lab = mk("div", "xt-lab");
    const nL = labels.length; box.style.setProperty("--xt-n", String(nL));
    labels.forEach((L, i) => { const p = (i + .5) / nL; const d = mk("i", i <= last ? "ok" : i === last + 1 ? "now" : ""); d.style.setProperty("--p", String(p)); dots.append(d); const s = mk("span", i <= last ? "ok" : i === last + 1 ? "now" : "", L[es() ? 1 : 0]); s.style.setProperty("--p", String(p)); lab.append(s); });
    bar.append(dots); box.append(bar, lab);
    box.setAttribute("aria-label", t2(S5.aria)); box.setAttribute("aria-valuetext", last >= 0 ? labels[last][es() ? 1 : 0] : "");
    box.dataset.stage = String(last); box.dataset.frac = frac.toFixed(3);
    const hd = trk.querySelector(":scope>.trk-h"); if (hd) hd.after(box); else trk.prepend(box);
    const clip = svg.querySelector(".xt-clip"), target = last < 0 ? 0 : W * (last + .5) / nL;
    if (still() || !target) { clip.setAttribute("width", String(target)); box.style.setProperty("--xt-f", String(frac)); }
    else { const t0 = performance.now(), dur = 900 + 500 * frac; const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); clip.setAttribute("width", (target * e).toFixed(1)); box.style.setProperty("--xt-f", (frac * e).toFixed(3)); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(() => requestAnimationFrame(step)); }
  }
  API.dnaFor = dnaFor;
  const scanTrk = (root) => { if (root.nodeType !== 1) return; if (root.classList.contains("trk")) dnaFor(root); else if (root.firstElementChild && root.firstElementChild.classList && root.firstElementChild.classList.contains("trk")) dnaFor(root.firstElementChild); };
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) scanTrk(n); }).observe(D.body, {childList: true, subtree: true});
  D.querySelectorAll(".trk").forEach(dnaFor);

  /* language switch (EN -> ES happens without a reload): repaint our own text */
  new MutationObserver(() => { paintCase(); D.querySelectorAll(".xt-dna").forEach((b) => { const t = b.parentElement; b.remove(); if (t) dnaFor(t); }); }).observe(H, {attributes: true, attributeFilter: ["lang"]});
})();
