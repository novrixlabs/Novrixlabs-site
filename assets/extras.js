/* site-extras: bulk case meter, chrome N tilt, vial turn, add-to-cart pulse, conduit order tracker.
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
  let lastAt = 0;
  { const l = mk("link"); l.rel = "stylesheet"; l.href = "assets/extras.css?v=3"; D.head.append(l); }

  /* ---------- 1. Bulk case meter (cart drawer) ---------- */
  const S1 = {
    title: ["Bulk reactor", "Reactor"],
    items: (n) => es() ? n + (n === 1 ? " artículo" : " artículos") : n + (n === 1 ? " item" : " items"),
    applied: (p) => es() ? p + "% de descuento aplicado" : p + "% off applied",
    none: ["No item discount yet", "Aún sin descuento por cantidad"],
    unlock: (k, p) => es() ? "Agrega " + k + (k === 1 ? " artículo más" : " artículos más") + " para desbloquear " + p + "% de descuento" : "Add " + k + " more item" + (k === 1 ? "" : "s") + " to unlock " + p + "% off",
    reach: (k, c) => es() ? "Agrega " + k + (k === 1 ? " artículo más" : " artículos más") + " para llegar al descuento máximo del " + c + "%" : "Add " + k + " more item" + (k === 1 ? "" : "s") + " to reach the " + c + "% max discount",
    max: (c) => es() ? "Llegaste al descuento máximo del " + c + "%" : "You\u2019ve reached the " + c + "% max discount",
    off: ["OFF", "DESC."],
    chipN: (m) => es() ? m + "+ art." : m + "+ items",
    chipMax: (m) => es() ? m + "+ · MÁX." : m + "+ · MAX",
    flash: (p) => es() ? "Nivel desbloqueado · " + p + "%" : "Tier unlocked · " + p + "%",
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
    const off = (T.vip || 0) + (T.crew || 0) + (T.deal || 0) + (T.disc || 0) + (T.so || 0) + (T.wl || 0) + (T.ref || 0) - (T.lift || 0);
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
  /* Reactor gauge: chrome bezel, neon arc from 0 to the 25% cap, notches at each tier. */
  const NS = "http://www.w3.org/2000/svg", CX = 50, A0 = 135, SW = 270;
  const pt = (r, deg) => { const a = deg * Math.PI / 180; return [(CX + Math.cos(a) * r).toFixed(2), (CX + Math.sin(a) * r).toFixed(2)]; };
  const arcD = (r, d0, d1) => { const [x0, y0] = pt(r, d0), [x1, y1] = pt(r, d1); return `M${x0} ${y0}A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  function gauge(ticks, capPct, pct, P = "xc") {
    const svg = D.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "xc-g");
    let knurl = ""; for (let i = 0; i < 60; i++) { const d = i * 6; const [x0, y0] = pt(47.2, d), [x1, y1] = pt(i % 5 ? 45.6 : 44.6, d); knurl += `M${x0} ${y0}L${x1} ${y1}`; }
    let notch = ""; for (const [, pc, isMax] of ticks) { const d = A0 + SW * Math.min(pc, capPct) / capPct, [x0, y0] = pt(43.2, d), [x1, y1] = pt(34.6, d); notch += `<path class="xc-n${pc <= pct + 0.001 ? " on" : ""}${isMax ? " mx" : ""}" d="M${x0} ${y0}L${x1} ${y1}"/>`; }
    const full = arcD(39, A0, A0 + SW);
    svg.innerHTML = `<defs><linearGradient id="${P}-bz" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".28" stop-color="#77768c"/><stop offset=".52" stop-color="#191921"/><stop offset=".78" stop-color="#d4d3e0"/><stop offset="1" stop-color="#43425a"/></linearGradient>`
      + `<linearGradient id="${P}-ng" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#4f6bff"/><stop offset=".45" stop-color="#9b4dff"/><stop offset="1" stop-color="#f0c4ff"/></linearGradient>`
      + `<radialGradient id="${P}-fc" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#241640"/><stop offset=".7" stop-color="#0d0b16"/><stop offset="1" stop-color="#07070b"/></radialGradient>`
      + `<filter id="${P}-bl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>`
      + `<circle cx="50" cy="50" r="49.5" fill="url(#${P}-bz)"/><circle cx="50" cy="50" r="47.6" fill="#0b0b10"/><path class="xc-kn" d="${knurl}"/>`
      + `<circle cx="50" cy="50" r="44" fill="url(#${P}-bz)" opacity=".55"/><circle cx="50" cy="50" r="43.2" fill="url(#${P}-fc)"/>`
      + `<path class="xc-tr" d="${full}"/><path class="xc-glow" d="${full}" pathLength="100" filter="url(#${P}-bl)"/><path class="xc-arc" d="${full}" pathLength="100" style="stroke:url(#${P}-ng)"/><path class="xc-hot" d="${full}" pathLength="100"/>${notch}`
      + `<circle cx="50" cy="50" r="31.5" fill="none" stroke="rgba(255,255,255,.06)"/>`;
    return svg;
  }
  let lastF = 0, lastPct = null, flashUntil = 0, flashPct = 0;
  function paintCase() {
    const cart = D.getElementById("cart"); if (!cart) return;
    const old = D.getElementById("xc-case");
    const s = NX.CREWON ? null : caseState();
    if (!s) { if (old) old.remove(); lastPct = null; return; }
    const pct = s.T.pct || 0, f = clamp(pct / s.capPct, 0, 1), now = performance.now();
    const up = lastPct !== null && pct > lastPct + 0.001 && now - lastAt < 1600; lastPct = pct;
    if (up) { flashUntil = now + 1900; flashPct = pct; }
    const box = mk("div", "xc-case" + (s.atCap ? " cap" : "") + (pct ? "" : " zero")); box.id = "xc-case"; box.setAttribute("data-noes", ""); box.setAttribute("role", "group"); box.setAttribute("aria-label", t2(S1.aria));
    box.dataset.applied = String(pct); box.dataset.next = s.next ? s.next.k + ":" + s.next.pc + ":" + s.next.kind : (s.atCap ? "cap" : "");
    /* gauge */
    const dial = mk("div", "xc-dial"); dial.setAttribute("role", "meter"); dial.setAttribute("aria-valuemin", "0"); dial.setAttribute("aria-valuemax", String(s.capPct)); dial.setAttribute("aria-valuenow", String(pct)); dial.setAttribute("aria-valuetext", pct ? S1.applied(pct) : t2(S1.none));
    dial.append(gauge(s.ticks, s.capPct, pct));
    const spin = mk("i", "xc-spin"); spin.setAttribute("aria-hidden", "true"); spin.append(mk("b")); dial.append(spin);
    const num = mk("div", "xc-num"); const big = mk("b", String(pct).length > 2 ? "sm" : "", String(pct)); big.append(mk("sup", null, "%")); num.append(big, mk("small", null, t2(S1.off))); dial.append(num);
    dial.append(mk("i", "xc-wave"));
    /* right side */
    const side = mk("div", "xc-side");
    const top = mk("div", "xc-top"), ttl = mk("b", "xc-ttl", t2(S1.title)); top.append(ttl, mk("span", "xc-cnt", S1.items(s.count)));
    const flashing = flashUntil > now;
    if (flashing) { const fl = mk("b", "xc-flash", S1.flash(flashPct)); fl.setAttribute("role", "status"); top.prepend(fl); box.classList.add("flashing"); setTimeout(() => { const b2 = D.getElementById("xc-case"); if (b2 === box) box.classList.remove("flashing"); }, Math.max(0, flashUntil - now)); }
    side.append(top);
    const chips = mk("div", "xc-chips"); for (const [m, pc, isMax] of s.ticks.slice(-4)) { const on = pct >= pc - 0.001; const c = mk("span", "xc-chip" + (on ? " on" : "") + (isMax ? " mx" : "") + (up && pc === Math.max(...s.ticks.filter((t) => pct >= t[1] - 0.001).map((t) => t[1])) ? " pop" : ""));
      const nb = mk("b", null, String(pc)); nb.append(mk("sup", null, "%")); c.append(nb, mk("em", null, isMax ? S1.chipMax(m) : S1.chipN(m))); chips.append(c); }
    side.append(chips);
    const msg = s.atCap ? S1.max(s.capPct) : s.next ? (s.next.kind === "unlock" ? S1.unlock(s.next.k, s.next.pc) : S1.reach(s.next.k, s.capPct)) : "";
    if (msg) { const pe = mk("p", "xc-next"); msg.split(/(\d+(?:\.\d+)?%|\d+ (?:more items?|artículos? más))/).forEach((part, i) => { if (part) pe.append(i % 2 ? mk("em", null, part) : D.createTextNode(part)); }); side.append(pe); }
    if (s.stacked && s.totalPct > 0) side.append(mk("small", "xc-tot", S1.total(Math.min(s.totalPct, s.capPct), s.capPct)));
    box.append(dial, side);
    if (up && !still()) box.classList.add("up");
    box.style.setProperty("--f", String(still() ? f : lastF));
    if (old) old.replaceWith(box);
    const sum = cart.querySelector(".csum");
    if (!box.isConnected) { if (sum) sum.before(box); else cart.append(box); }
    if (sum) for (const p of sum.querySelectorAll("p.bigb.mb")) if (/%/.test(p.textContent) && !/\$/.test(p.textContent)) p.classList.add("xc-dup");
    lastF = f;
    if (!still()) requestAnimationFrame(() => requestAnimationFrame(() => box.style.setProperty("--f", String(f))));
  }
  API.caseState = caseState; API.paintCase = paintCase;

  /* ---------- 4. Add-to-cart pulse ---------- */
  const vis = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== "hidden" ? r : null; };
  let lastBtn = null, lastRect = null, prevN = (() => { try { return NX.totals().n; } catch (e) { return 0; } })();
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

  /* ---------- 5. Forge conduit order tracker (reads only what the existing TRACK lookup rendered) ---------- */
  const S5 = {ship: [["Ordered", "Pedido"], ["Paid", "Pagado"], ["Packed", "Empacado"], ["Shipped", "Enviado"], ["Delivered", "Entregado"]],
    pick: [["Ordered", "Pedido"], ["Paid", "Pagado"], ["Ready", "Listo"], ["Picked up", "Recogido"]],
    aria: ["Order progress", "Progreso del pedido"], eye: ["Current stage", "Etapa actual"], fin: ["Complete", "Completado"], stage: ["STAGE", "ETAPA"], next: ["Next", "Siguiente"]};
  /* the lookup's own lines that the site leaves in English when the page is Spanish (widget UI only, never the TRACK data) */
  const WDe = {Sun: "dom", Mon: "lun", Tue: "mar", Wed: "mié", Thu: "jue", Fri: "vie", Sat: "sáb"}, MOe = {Jan: "ene", Feb: "feb", Mar: "mar", Apr: "abr", May: "may", Jun: "jun", Jul: "jul", Aug: "ago", Sep: "sep", Oct: "oct", Nov: "nov", Dec: "dic"};
  const TRX = {"Delivered": "Entregado", "Thanks!": "¡Gracias!", "Released": "Liberado", "Ready for pickup": "Listo para recoger", "Picked up": "Recogido",
    "Usually about 2 days after shipping": "Normalmente unos 2 días después del envío", "Most orders ship same day once paid": "La mayoría de los pedidos salen el mismo día una vez pagados",
    "Preparing to ship · label created": "Preparando el envío · etiqueta creada", "Waiting on your payment. Use your payment code in the note.": "Esperando tu pago. Usa tu código de pago en la nota.",
    "Packed and waiting for you": "Empacado y esperándote", "This order was released because payment didn\u2019t come through. Message us if that\u2019s a mistake.": "Este pedido se liberó porque el pago no llegó. Escríbenos si fue un error."};
  const MON = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)", DT1 = new RegExp("\\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat), " + MON + " (\\d{1,2})\\b", "g"), DT2 = new RegExp("\\b" + MON + " (\\d{1,2}), (\\d{1,2}:\\d{2}[\\s\\u202f\\u00a0]?[AP]M)", "g");
  const trn = (s) => { if (!es()) return s; const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s); let k = m[2]; if (!k) return s;
    if (TRX[k]) k = TRX[k]; else k = k.replace(DT1, (_, w, mo, d) => WDe[w] + ", " + d + " " + MOe[mo]).replace(DT2, (_, mo, d, t) => d + " " + MOe[mo] + ", " + t).replace(/\bupdated /, "actualizado ").replace(/^Order (?=\S)/, "Pedido ").replace(/^Track package /, "Rastrear paquete ");
    return m[1] + k + m[3]; };
  function txES(trk) { if (!es()) return; const w = D.createTreeWalker(trk, NodeFilter.SHOW_TEXT), list = []; let n; while ((n = w.nextNode())) { if (n.parentElement && n.parentElement.closest(".xt-rx")) continue; list.push(n); } list.forEach((t) => { const v = trn(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; }); }
  function heroFor(trk, rows, animate) {
    const n = rows.length, labels = n === 4 ? S5.pick : S5.ship, L = (i) => labels[i][es() ? 1 : 0]; let last = -1; rows.forEach((r, i) => { if (r.classList.contains("ok")) last = i; });
    const k = Math.max(0, last), done = last === n - 1, f = (k + 1) / n, sub = rows[k].querySelector("small");
    const box = mk("div", "xc-case xt-rx" + (done ? " cap" : "")); box.setAttribute("data-noes", ""); box.setAttribute("role", "meter"); box.setAttribute("aria-label", t2(S5.aria));
    box.setAttribute("aria-valuemin", "0"); box.setAttribute("aria-valuemax", String(n - 1)); box.setAttribute("aria-valuenow", String(k)); box.setAttribute("aria-valuetext", L(k) + " (" + (k + 1) + "/" + n + ")");
    box.dataset.stage = String(last); box.dataset.frac = f.toFixed(3); box.style.setProperty("--f", "0");
    const dial = mk("div", "xc-dial"), ticks = labels.map((_, i) => [i, (i + 1) * 100 / n, i === n - 1]); dial.append(gauge(ticks, 100, f * 100, "xt"));
    const spin = mk("div", "xc-spin"); spin.append(mk("b")); const num = mk("div", "xc-num"), nb = mk("b", null, (k + 1) + "/" + n), ns = mk("small", null, t2(S5.stage)); num.append(nb, ns); dial.append(spin, num, mk("i", "xc-wave"));
    const side = mk("div", "xc-side"), top = mk("div", "xc-top"); top.append(mk("span", "xc-ttl", done ? t2(S5.fin) : t2(S5.eye)));
    side.append(top, mk("div", "xt-big", L(k)));
    const st = sub ? trn(sub.textContent) : ""; if (st) side.append(mk("p", "xt-st", st));
    if (!done) { const nx = mk("p", "xt-nx"); nx.append(t2(S5.next) + " \u00b7 ", mk("em", null, L(k + 1))); side.append(nx); }
    box.append(dial, side);
    if (animate && !still()) { requestAnimationFrame(() => requestAnimationFrame(() => box.style.setProperty("--f", f.toFixed(3)))); setTimeout(() => { box.classList.add("up"); setTimeout(() => box.classList.remove("up"), 700); }, 480); }
    else box.style.setProperty("--f", f.toFixed(3));
    return box;
  }
  function forgeTrk(trk) {
    txES(trk); if (trk.querySelector(".xt-rx")) return;
    const rows = [...trk.querySelectorAll(".trk-s")]; if (rows.length < 4) return; /* released / cancelled orders keep the plain list */
    const hero = heroFor(trk, rows, true), hd = trk.querySelector(":scope>.trk-h");
    const w = mk("div", "xt-cdw"), cd = mk("div", "xt-cd"); cd.style.setProperty("--xt-n", String(rows.length)); w.append(cd);
    if (hd) hd.after(hero); else trk.prepend(hero); hero.after(w); rows.forEach((r) => cd.append(r)); trk.classList.add("xt-on"); if (trk.parentElement && trk.parentElement.classList.contains("co-done")) trk.parentElement.classList.add("xt-host");
    /* the result lands below the form on phones: bring the reveal into view (user-driven only; instant under reduced motion) */
    if (D.readyState === "complete" || performance.now() > 1500) requestAnimationFrame(() => { const r = trk.getBoundingClientRect(); if (r.top > innerHeight * .45 && r.top < innerHeight * 3) { trk.style.scrollMarginTop = "92px"; trk.scrollIntoView({block: "start", behavior: still() ? "auto" : "smooth"}); } });
  }
  API.forgeTrk = API.dnaFor = forgeTrk;
  const scanTrk = (root) => { if (root.nodeType !== 1) return; if (root.classList.contains("trk")) forgeTrk(root); else if (root.firstElementChild && root.firstElementChild.classList && root.firstElementChild.classList.contains("trk")) forgeTrk(root.firstElementChild); };
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) scanTrk(n); }).observe(D.body, {childList: true, subtree: true});
  D.querySelectorAll(".trk").forEach(forgeTrk);

  /* language switch (EN -> ES happens without a reload): repaint our own text */
  new MutationObserver(() => { paintCase(); D.querySelectorAll(".trk").forEach((t) => { txES(t); const h = t.querySelector(":scope>.xt-rx"); if (h) h.replaceWith(heroFor(t, [...t.querySelectorAll(".trk-s")], false)); }); }).observe(H, {attributes: true, attributeFilter: ["lang"]});
})();
