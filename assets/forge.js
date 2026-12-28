/* THE FORGE — lazy tab. Builds a kit as a local draft; the kit only enters the cart once it is sealed (a multiple of 5 vials).
   Reads live cart math (N.totals) for every price shown; never changes totals(), tiers, caps, fees, shipping, order text or data lines. */
(() => {
  if (window.__FG && window.__FG.booted) return;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const root = $("#forge");
  if (!root) return;

  const N = window.__NX;
  const SIZES = [5, 10, 15, 20];
  const STEP = 5;
  const NAMES = { 5: "Core Kit", 10: "Elite Kit", 15: "Titan Kit", 20: "Apex Kit" };
  const EXCL = /testosterone|\bnvleq\b|anavar|havoc|trenbolone|nandrolone|boldenone|oxandrolone|masteron|primobolan|semaglutide|cockbomb|somatropin|191aa|\bnvl-h\b|j2941|\bhulk\b|nightfall|\bhgh\b/i;
  /* Names shown from POPULAR or typed for a kit card: neutral only, no outcome, health or use words. */
  const BADNAME = /\b(heal\w*|recover\w*|repair\w*|regen\w*|burn\w*|fat\w*|weight\w*|loss|lose|lean\w*|shred\w*|cut|cutting|bulk\w*|muscle\w*|gain\w*|strength|strong\w*|energy|sleep\w*|libido|sex\w*|anti.?ag\w*|aging|ageless|youth\w*|longevity|skin|glow\w*|tan|tanning|hair|immun\w*|focus\w*|cogni\w*|brain\w*|mood|stress|anxi\w*|pain\w*|injur\w*|inflam\w*|joint\w*|gut|health\w*|cure\w*|treat\w*|therap\w*|dose|doses|dosing|dosage|cycle\w*|stack\w*|perform\w*|boost\w*|enhanc\w*|slim\w*|diet\w*|metabol\w*|hormon\w*|testo\w*|fertil\w*|tissue|recomp|fitness|gym|wellness|vital\w*|results?|shred|ripped|jacked|potent\w*|benefit\w*|wound\w*|fix\w*)\b/i;
  const SS = (k) => /^SS-31\b/i.test(k);
  const etYmd = (d) => { try { return new Date(d == null ? Date.now() : d).toLocaleDateString("en-CA", {timeZone: "America/New_York"}); } catch (e) { const n = new Date(d == null ? Date.now() : d); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0"); } };
  /* Display-only: the Dec 1 SS-31 kit-exclusion note. Live totals() are unchanged. */
  const ssNoteOn = (t) => etYmd(t) >= "2026-12-01";
  const reduce = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const es = () => (document.documentElement.lang || "").toLowerCase().startsWith("es");
  const T2 = (en, sp) => es() ? sp : en;
  /* Display-only. Same cents rule as the cart (drop .00), plus a thousands separator so $1,044 sits next to $436.50. */
  const money = (n) => {
    const v = Math.round(Number(n) * 100) / 100;
    const whole = Math.abs(v % 1) < 1e-9;
    return "$" + v.toLocaleString("en-US", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  };
  const keyOf = (it, d) => it.name + " " + d.dose;
  /* Display-only familiar names. Do not change DATA / product names. Same in ES. */
  const ALSO = { "NVL-R3": "Reta", "NVL-T2": "Tirz" };
  const alsoOf = (name) => ALSO[name] || "";
  const buzz = (pat) => { try { if (!navigator.vibrate) return; const ua = navigator.userActivation; if (ua && !ua.isActive && !ua.hasBeenActive) return; navigator.vibrate(pat); } catch (e) {} };
  const MENU = "https://novrixlabs.shop/";
  const DKEY = "novrix-forge-draft", AKEY = "novrix-forge-added", LKEY = "novrix-forge-last", NKEY = "novrix-forge-name";
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };

  let booted = false, target = 5, pinned = 0, lastN = 0, lastSealed = 0, rafOd, embers, search = "", cat = "All", flash = "", sugOpen = false;
  const od = { total: 0, save: 0, shownT: 0, shownS: 0 };

  /* ---------- catalog + draft ---------- */
  let CAT = null;
  function catalog() {
    if (CAT) return CAT;
    const main = [], other = [], byKey = new Map(), byId = new Map();
    if (!N || !N.DATA) return { main, other, byKey, byId };
    for (const g of N.DATA) {
      for (const it of (g.items || [])) {
        if (EXCL.test(it.name)) continue;
        if (/\bIU\b/i.test(it.name) && !/^HCG\b/i.test(it.name)) continue;
        if ((N.isLrsItem && N.isLrsItem(it)) || /reconstitution|laboratory reagent/i.test(it.name) || (it.doses || []).some((d) => (d.ids || []).includes("reconstitution-solution-10ml"))) continue; /* Owner, Nov 30: Laboratory Reagent Solution (water based) is not offered in the Forge (still sold in the shop). */
        const row = { it, group: g.group };
        if (/^HCG\b/i.test(it.name)) other.push(row); else main.push(row);
        for (const d of it.doses || []) {
          const k = keyOf(it, d);
          if (EXCL.test(k) || (/\bIU\b/i.test(k) && !/^HCG\b/i.test(k))) continue;
          byKey.set(k, { it, d });
          for (const id of (d.ids || [])) byId.set(String(id), k);
        }
      }
    }
    CAT = { main, other, byKey, byId };
    return CAT;
  }
  const allowed = (k) => catalog().byKey.has(k);
  const stOf = (k) => (N.STATUS && N.STATUS[k]);
  const okStock = (k) => allowed(k) && N.avail(stOf(k));
  const cap = (k) => N.capQ(k);

  let draft = new Map();
  /* Re-validates any list of [key, qty]: unknown, excluded or unavailable vials drop out; quantities clamp to capQ. */
  function clean(list) {
    const m = new Map(); const dropped = [];
    if (!Array.isArray(list)) return { m, dropped };
    for (const row of list) {
      if (!Array.isArray(row)) continue;
      const k = String(row[0] || ""); const q = Math.floor(Number(row[1]));
      if (!k || !(q > 0)) continue;
      if (!okStock(k)) { if (allowed(k)) dropped.push(k); continue; }
      const before = (m.get(k) || 0) + Math.min(q, 999);
      const c = Math.min(before, cap(k));
      if (c < before && !dropped.includes(k)) dropped.push(k);
      m.set(k, c);
    }
    return { m, dropped };
  }
  function loadDraft() { let a = []; try { a = JSON.parse(lsGet(DKEY) || "[]"); } catch (e) { a = []; } draft = clean(a).m; saveDraft(); }
  function saveDraft() { lsSet(DKEY, draft.size ? JSON.stringify([...draft]) : null); }
  const dq = (k) => draft.get(k) || 0;

  /* Items that count toward the kit size. Mirrors the counter live totals() uses:
     sale tiers count every item (including Laboratory Reagent Solution (water based)); MULTI skips that reagent.
     SS-31 always counts toward the kit size (BOH Dec 1 rules); from Dec 1 it just gets no tier % itself (totals() NOTIER). */
  function countsForKit(k) {
    if (N && N.saleOn && N.SALE) return true;
    if (N && N.isLrsKey && N.isLrsKey(k)) return false;
    if (N && N.MULTI && N.MULTI.skip && N.MULTI.skip.test(k)) return false;
    if (/laboratory reagent/i.test(k)) return false;
    return true;
  }
  function countOf(m) { let n = 0; for (const [k, q] of m) if (countsForKit(k)) n += q; return n; }
  function kitKeys() { const out = []; for (const [k, q] of draft) { if (!countsForKit(k)) continue; for (let i = 0; i < q; i++) out.push(k); } return out; }
  function kitN() { return countOf(draft); }
  const needOf = (n) => n < STEP ? STEP - n : (STEP - (n % STEP)) % STEP;
  const isSealed = (n) => n >= STEP && n % STEP === 0;
  const stepOf = (n) => n + needOf(n);
  const nameOf = (n) => NAMES[n] || (n > 20 ? "Apex Kit" : "Core Kit");
  const dispName = (n) => { const en = nameOf(n); return es() ? en.replace(/^(\w+) Kit$/, "Kit $1") : en; };
  const aAn = (w) => /^[AEIOUaeiou]/.test(w) ? "an" : "a";
  /* Tier tap: `pinned` is the size the customer picked. While the kit is below it, the kit stays locked toward that size.
     At or above it, the usual stepOf logic applies (vials are never dropped). */
  const goalOf = (n) => { const st = stepOf(n) || STEP; return pinned > n ? Math.max(pinned, st) : st; };
  const needTo = (n) => goalOf(n) - n;
  const sealedUI = (n) => isSealed(n) && !(pinned > n);
  const aimed = (n) => pinned > n;
  const tierWord = (n) => n >= 20 ? "Apex" : ({ 5: "Core", 10: "Elite", 15: "Titan" }[n] || "Core");
  function ssInDraft() { let n = 0; for (const [k, q] of draft) if (SS(k)) n += q; return n; }

  /* Exact live math for a set of vials: swap them into the live cart for one synchronous totals() call, then restore. Nothing is saved or drawn. */
  function totalsFor(m) {
    const P = N.picks, Q = N.QTY;
    const sp = [...P.entries()], sq = Object.assign({}, Q);
    let T;
    try {
      P.clear(); for (const k of Object.keys(Q)) delete Q[k];
      for (const [k, q] of m) { P.set(k, stOf(k)); Q[k] = q; }
      T = N.totals();
    } finally {
      P.clear(); for (const [k, v] of sp) P.set(k, v);
      for (const k of Object.keys(Q)) delete Q[k]; Object.assign(Q, sq);
    }
    return T;
  }
  const kitTotals = () => totalsFor(draft);

  /* Live tier % for a vial count — mirrors totals() display, does not change it. */
  function pctAt(n, sub) {
    if (!N) return 0;
    const SALE = N.SALE, saleOn = N.saleOn;
    const t = saleOn && SALE && (!SALE.minSub || sub >= SALE.minSub) ? (SALE.tiers || []).find((x) => n >= x[0]) : null;
    let pct = t ? t[1] : 0;
    const mt = (N.MULTI && N.MULTI.tiers || []).find((x) => n >= x[0]);
    if (mt && mt[1] > pct) pct = mt[1];
    return pct || 0;
  }
  const off = (p) => !p ? "" : (es() ? " (" + p + "% de descuento)" : " (" + p + "% off)");

  /* Marketing copy (EN/ES). Brand names Core, Elite, Titan, Apex and Forge stay in English. */
  function sealLine(n) {
    if (n >= 20) return T2("Apex kit sealed. Gold finish.", "Kit Apex sellado. Acabado dorado.");
    const b = { 5: "Core", 10: "Elite", 15: "Titan" }[n] || "Core";
    return T2(b + " kit sealed. " + n + " vials forged.", "Kit " + b + " sellado. " + n + " viales forjados.");
  }
  function progressCopy(n) {
    const sp = es();
    if (aimed(n)) {
      const need = needTo(n), t = tierWord(goalOf(n));
      return sp ? ("Agrega " + (need === 1 ? "1 vial más" : need + " viales más") + " para sellar tu kit " + t)
                : ("Add " + need + " more vial" + (need === 1 ? "" : "s") + " to seal your " + t + " kit");
    }
    if (!n) return sp ? "Agrega 5 viales para sellar tu kit" : "Add 5 vials to seal your kit";
    const need = needOf(n);
    if (need) {
      return sp ? ("Agrega " + (need === 1 ? "1 vial más" : need + " viales más") + " para sellar tu kit")
                : ("Add " + need + " more vial" + (need === 1 ? "" : "s") + " to seal your kit");
    }
    return sealLine(n);
  }
  /* "N more vials unlocks Y%": the next multiple of 5 whose live tier % beats the current one. */
  function unlockCopy(n) {
    const T = kitTotals(), sub = T.sub || 1, cur = Math.max(T.pct || 0, pctAt(n, sub));
    if (aimed(n)) {
      const g = goalOf(n), p = pctAt(g, sub), more = g - n;
      if (p > cur) return es() ? ("Con " + (more === 1 ? "1 vial más" : more + " viales más") + ": " + p + "% de descuento") : (more === 1 ? "1 more vial unlocks " + p + "% off" : more + " more vials unlock " + p + "% off");
    }
    for (let m = stepOf(n) === n ? n + STEP : stepOf(n); m <= Math.max(20, n + STEP); m += STEP) {
      const p = pctAt(m, sub);
      if (p > cur) { const more = m - n; return es() ? ("Con " + (more === 1 ? "1 vial más" : more + " viales más") + ": " + p + "% de descuento") : (more === 1 ? "1 more vial unlocks " + p + "% off" : more + " more vials unlock " + p + "% off"); }
    }
    return n >= 20 ? T2("Top kit tier reached", "Nivel máximo de kit alcanzado") : "";
  }

  /* ---------- suggestions: only available vials, within capQ, nothing excluded ---------- */
  const suggestable = (k) => okStock(k) && countsForKit(k) && !(N.isLrsKey && N.isLrsKey(k)) && !/reconstitution|laboratory reagent/i.test(k) && !/^HCG\b/i.test(k) && !(ssNoteOn() && SS(k)); /* from Dec 1 SS-31 gets no kit discount, so "Complete my kit" never fills a kit with it */
  function purityOf(d) { const v = (N.coaList ? N.coaList(d) : []).map((c) => parseFloat(c.purity)).filter((x) => x > 0); return v.length ? Math.max(...v) : 0; }
  function suggestOrder() {
    const out = [];
    for (const [k, { d }] of catalog().byKey) if (suggestable(k)) out.push({ k, d, best: d.badge ? 1 : 0, low: stOf(k) === "low" ? 1 : 0, pur: purityOf(d) });
    out.sort((a, b) => (a.low - b.low) || (b.best - a.best) || (b.pur - a.pur) || a.k.localeCompare(b.k));
    return out;
  }
  /* Round-robin fill: one vial per key per pass, never past capQ. Returns adds or null when stock can't reach the target. */
  function rr(keys, base, need, adds) {
    let left = need, moved = true;
    while (left > 0 && moved) {
      moved = false;
      for (const k of keys) {
        if (!left) break;
        const room = cap(k) - (base.get(k) || 0) - (adds.get(k) || 0);
        if (room > 0) { adds.set(k, (adds.get(k) || 0) + 1); left--; moved = true; }
      }
    }
    return left;
  }
  function completePlan() {
    const n = kitN(), need = needTo(n);
    if (!need) return { need: 0, adds: new Map(), ok: true };
    const adds = new Map();
    const mine = [...draft.keys()].filter(suggestable);
    let left = rr(mine, draft, need, adds);
    if (left > 0) left = rr(suggestOrder().map((x) => x.k).filter((k) => !draft.has(k)), draft, left, adds);
    if (left > 0) return { need, adds: null, ok: false, short: left, back: n >= STEP ? n % STEP : 0, down: n - (n % STEP) };
    return { need, adds, ok: true };
  }
  /* Starter kits: names, taglines and vials from the team's starter_kits.md review draft. Neutral names only.
     A starter shows only when every vial is in stock within capQ (otherwise it's skipped). */
  const STARTERS = [
    { id: "bestsellers", name: "Bestsellers", tag: ["A one-tap Core kit of shop favorites.", "Un kit Core en un solo toque con los favoritos de la tienda."], v: ["BPC-157 10mg", "MOTS-c 40mg", "Semax 10mg", "KLOW 80mg", "Tri-Heal 30mg"] },
    { id: "lab-staples", name: "Lab staples", tag: ["Everyday catalog stock, sealed as a Core kit.", "Básicos del catálogo, sellados como kit Core."], v: ["Wolverine 20mg", "Tri-Heal 30mg", "KLOW 80mg", "BPC-157 10mg", "MOTS-c 40mg"] },
    { id: "catalog-five", name: "Catalog five", tag: ["A one-tap Core kit drawn from live stock.", "Un kit Core en un solo toque con inventario disponible ahora."], v: ["Wolverine 20mg", "BPC-157 10mg", "MOTS-c 40mg", "Semax 10mg", "Tri-Heal 30mg"] },
    { id: "bench-set", name: "Bench set", tag: ["Five catalog vials, ready to forge.", "Cinco viales del catálogo, listos para forjar."], v: ["Wolverine 20mg", "KLOW 80mg", "MOTS-c 40mg", "Semax 10mg", "Tri-Heal 30mg"] },
    { id: "house-blends", name: "House blends", tag: ["Three house blends and two singles, all in stock.", "Tres mezclas de la casa y dos péptidos individuales, todo disponible."], v: ["Wolverine 20mg", "Tri-Heal 30mg", "KLOW 80mg", "BPC-157 10mg", "GHK-Cu 100mg"] },
    { id: "shop-favorites", name: "Shop favorites", tag: ["A straightforward five-vial starter from the current shelf.", "Un kit inicial sencillo de cinco viales del inventario actual."], v: ["BPC-157 10mg", "Wolverine 20mg", "Semax 10mg", "KLOW 80mg", "MOTS-c 40mg"] }
  ];
  const short = (k) => { const e = catalog().byKey.get(k); return e ? (e.it.name.replace(/\s+blend$/i, "") + " " + String(e.d.dose).replace(/\s*vial$/i, "")).toLowerCase() : ""; };
  function presets() {
    const out = [];
    const idx = new Map(); for (const k of catalog().byKey.keys()) idx.set(short(k), k);
    for (const st of STARTERS) {
      if (!nameOk(st.name) || BADNAME.test(st.tag[0])) continue;
      const m = new Map(); let ok = true;
      for (const v of st.v) { const k = idx.get(v.toLowerCase()); if (!k || !suggestable(k)) { ok = false; break; } m.set(k, (m.get(k) || 0) + 1); if (m.get(k) > cap(k)) { ok = false; break; } }
      if (ok && isSealed(countOf(m))) out.push({ id: st.id, name: st.name, sub: es() ? st.tag[1] : st.tag[0], m });
    }
    return out;
  }
  const cleanName = (v) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f<>{}\[\]\\`"]/g, "").replace(/\s+/g, " ").trim().slice(0, 24).trim();
  const nameOk = (v) => !!v && !BADNAME.test(v) && !EXCL.test(v);
  function popular() {
    const P = N.POPULAR, out = [];
    if (!P || typeof P !== "object" || !Array.isArray(P.kits)) return out;
    for (const kit of P.kits.slice(0, 12)) {
      if (!kit || typeof kit !== "object" || !Array.isArray(kit.ids) || !kit.ids.length || kit.ids.length > 60) continue;
      if (typeof kit.name !== "string" || /[<>{}\[\]\\`"]/.test(kit.name) || !nameOk(kit.name.replace(/\s+/g, " "))) continue;
      const name = cleanName(kit.name);
      if (!nameOk(name)) continue;
      const m = new Map(); let bad = false;
      for (const id of kit.ids) {
        const k = catalog().byId.get(String(id));
        if (!k || !okStock(k)) { bad = true; break; }
        m.set(k, (m.get(k) || 0) + 1);
        if (m.get(k) > cap(k)) { bad = true; break; }
      }
      if (bad || !isSealed(countOf(m))) continue;
      out.push({ id: "pop-" + out.length, name, m });
      if (out.length >= 4) break;
    }
    return out;
  }
  function lastKit() {
    let r = null; try { r = JSON.parse(lsGet(LKEY) || "null"); } catch (e) {}
    if (!r || !Array.isArray(r.items)) return null;
    const c = clean(r.items);
    if (!c.m.size) return null;
    return { m: c.m, dropped: c.dropped };
  }

  function enc() { return [...draft].map(([k, q]) => encodeURIComponent(k) + "~" + q).join("|"); }
  /* The customer's own referral code (novrix-mycode), if they have one. Never someone else's code. */
  function myCode() { const v = (lsGet("novrix-mycode") || "").trim(); return /^[A-Za-z0-9-]{3,24}$/.test(v) ? v : ""; }
  function shareURL() { const ref = myCode(); return MENU + (ref ? "?ref=" + encodeURIComponent(ref) : "") + "#forge=" + enc(); }
  function miniVial() {
    return `<span class="fg-vial fg-vial-fb" aria-hidden="true"><svg viewBox="0 0 80 150" aria-hidden="true"><rect x="18" y="6" width="44" height="20" rx="4" fill="#c9c6d4"/><rect x="21" y="26" width="38" height="9" fill="#8d90a0"/><path d="M24 35h32v6c6 2 10 5 10 11v84a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8V52c0-6 4-9 10-11z" fill="#0d0d16" fill-opacity=".7" stroke="rgba(255,255,255,.35)"/><path d="M16 118h48v18a6 6 0 0 1-6 6H22a6 6 0 0 1-6-6z" fill="#f2efe9" fill-opacity=".92"/></svg></span>`;
  }
  function slotVial(k) {
    const e = catalog().byKey.get(k);
    const P = N.nxPP;
    if (e && P && P.VIMG && P.vkey && N.slug) {
      const f = N.slug(e.it.name) + "-" + P.vkey(e.d);
      if (P.VIMG.has(f)) {
        const src = N.mediaVer ? N.mediaVer("assets/vials/" + f + ".webp") : ("assets/vials/" + f + ".webp");
        return `<span class="fg-vial"><img src="${esc(src)}" width="80" height="100" alt="" decoding="async" loading="lazy"></span>`;
      }
    }
    return miniVial();
  }
  function fitLabs(box) {
    const bs = box.querySelectorAll(".fg-slot-lab b");
    if (!bs.length) return;
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;pointer-events:none";
    document.body.append(probe);
    for (const b of bs) {
      b.style.fontSize = "";
      const cs = getComputedStyle(b);
      probe.style.font = cs.font;
      probe.style.letterSpacing = cs.letterSpacing;
      probe.style.textTransform = cs.textTransform;
      const max = b.clientWidth;
      if (!(max > 0)) continue;
      let px = parseFloat(cs.fontSize);
      const words = String(b.textContent || "").split(/\s+/).filter(Boolean);
      const widest = () => Math.max(0, ...words.map((w) => { probe.textContent = w; return probe.getBoundingClientRect().width; }));
      while (widest() > max + 0.5 && px > 9) {
        px -= 0.4;
        probe.style.fontSize = px + "px";
        b.style.fontSize = px + "px";
      }
    }
    probe.remove();
  }
  function slotLab(k) {
    const v = vialParts(k);
    return `<span class="fg-slot-lab"><b>${esc(v.nm)}</b><i>${esc(v.dose)}</i></span>`;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  /* ---------- markup ---------- */
  const NIMG = (w, h, cls) => `<img class="${cls || ""}" src="assets/forge-n.webp" width="${w}" height="${h}" alt="" decoding="async">`;
  function shell() {
    root.innerHTML = `
      <div class="fg-hero" id="fg-hero">
        <canvas class="fg-embers" id="fg-embers" aria-hidden="true"></canvas>
        <div class="fg-hero-in">
          <div class="fg-stamp">${NIMG(92, 108)}</div>
          <p class="fg-ey">Research · US only · 21+</p>
          <h2 class="fg-name" id="fg-h">THE FORGE</h2>
          <p class="fg-tag">Build a Kit</p>
          <p class="fg-lede" id="fg-lede"></p>
          <button type="button" class="fg-how-link" id="fg-how-link"></button>
          <p class="fg-ruo">For research use only. Not for human or animal consumption.</p>
        </div>
      </div>
      <div class="fg-tiers" id="fg-tiers" role="group" aria-label="Kit sizes"></div>
      <div class="fg-stat">
        <div class="fg-meter"><span id="fg-total-l">Kit total</span><b id="fg-total">$0</b></div>
        <div class="fg-meter fg-save"><span id="fg-save-l">You save</span><b id="fg-save">$0</b><small id="fg-save-s"></small></div>
      </div>
      <div class="fg-prog">
        <p class="fg-prog-l" id="fg-prog" aria-live="polite"></p>
        <div class="fg-molten" id="fg-molten" role="progressbar" aria-valuemin="0" aria-valuemax="20" aria-valuenow="0"><i id="fg-molten-i"></i><span class="fg-ticks" aria-hidden="true"><em></em><em></em><em></em></span></div>
        <p class="fg-unl" id="fg-unl"></p>
      </div>
      <div class="fg-case" id="fg-case" hidden></div>
      <div class="fg-start" id="fg-start" hidden></div>
      <div class="fg-tray-wrap" id="fg-tray-wrap">
        <div class="fg-tray-h"><b id="fg-tray-name">Core Kit</b><span id="fg-tray-count">0 / 5</span></div>
        <div class="fg-spin is-empty" id="fg-spin" aria-hidden="true"><i class="fg-spin-glow"></i><span class="fg-spin-n" id="fg-spin-n" data-noes></span><span class="fg-spin-hint" id="fg-spin-hint" data-noes></span><div class="fg-spin-plat"><i></i></div><div class="fg-spin-ring" id="fg-spin-ring"></div><p class="fg-spin-cap" id="fg-spin-cap" data-noes></p></div>
        <div class="fg-plate" id="fg-plate" hidden></div>
        <div class="fg-tray" id="fg-tray" role="list" aria-label="Kit tray"></div>
        <p class="fg-more-n" id="fg-more-n" hidden></p>
        <p class="fg-ss-note" id="fg-ss-note" hidden>SS-31 50mg counts toward your kit size but gets no kit discount.</p>
      </div>
      <div class="fg-menu" id="fg-menu">
        <div class="fg-pick-h">
          <h3 id="fg-pick-t">Available vials</h3>
          <p class="fg-hint" id="fg-hint"></p>
        </div>
        <input class="fg-search" id="fg-search" type="search" placeholder="Search vials" aria-label="Search vials" autocomplete="off" spellcheck="false">
        <div class="fg-cats" id="fg-cats" role="group" aria-label="Filter vials"></div>
        <div class="fg-grid" id="fg-grid"></div>
      </div>
      <div class="fg-act">
        <button type="button" class="fg-go" id="fg-add"></button>
        <button type="button" id="fg-share">Share my kit</button>
        <button type="button" id="fg-clear">Clear kit</button>
      </div>
      <p class="fg-foot">For research use only. Not for human or animal consumption. US only, 21+.</p>
      <div class="fg-dock" id="fg-dock" hidden><div class="fg-dock-in"><div class="fg-dock-t"><b id="fg-dock-n"></b><span id="fg-dock-p"></span></div><i class="fg-dock-bar"><i id="fg-dock-i"></i></i><button type="button" class="fg-go" id="fg-dock-go"></button></div></div>
      <div class="fg-pop-scrim" id="fg-pop-scrim" hidden></div>
      <div class="fg-pop" id="fg-pop" hidden role="dialog" aria-modal="true" aria-labelledby="fg-pop-t">
        <button type="button" class="fg-pop-x" id="fg-pop-x" aria-label="Close"></button>
        <div class="fg-pop-in" id="fg-pop-in"></div>
      </div>`;
    if (!document.getElementById("fg-how")) {
      const scrim = document.createElement("div");
      scrim.className = "fg-how-scrim"; scrim.id = "fg-how-scrim"; scrim.hidden = true;
      const how = document.createElement("div");
      how.className = "fg-how"; how.id = "fg-how"; how.hidden = true;
      how.setAttribute("role", "dialog");
      how.setAttribute("aria-modal", "true");
      how.setAttribute("aria-labelledby", "fg-how-t");
      how.setAttribute("aria-describedby", "fg-how-steps");
      how.innerHTML = '<button type="button" class="fg-how-x" id="fg-how-x" aria-label="Close"></button><div class="fg-how-in" id="fg-how-in"></div>';
      document.body.append(scrim, how);
    }
  }

  function drawStatic() {
    $("#fg-lede").textContent = T2("Mix and match in-stock vials in steps of 5: Core 5, Elite 10, Titan 15 or Apex 20. A kit goes to the cart once it is sealed.", "Combina viales en stock en grupos de 5: Core 5, Elite 10, Titan 15 o Apex 20. El kit pasa al carrito cuando está sellado.");
    $("#fg-hint").textContent = T2("Tap a product to choose a size. It goes into your kit, and the kit goes to the cart once it is sealed.", "Toca un producto para elegir un tamaño. Entra en tu kit, y el kit pasa al carrito cuando está sellado.");
    $("#fg-save-l").textContent = T2("You save", "Ahorras");
    $("#fg-total-l").textContent = T2("Kit total", "Total del kit");
    $("#fg-pick-t").textContent = T2("Available vials", "Viales disponibles");
    $("#fg-share").textContent = T2("Share my kit", "Compartir mi kit");
    $("#fg-clear").textContent = T2("Clear kit", "Vaciar kit");
    $("#fg-search").placeholder = T2("Search vials", "Buscar viales");
    const howL = $("#fg-how-link");
    if (howL) howL.textContent = T2("How it works", "¿Cómo funciona?");
    const howX = $("#fg-how-x");
    if (howX) howX.setAttribute("aria-label", T2("Close", "Cerrar"));
    if (howOpen()) drawHow();
  }

  function drawTiers() {
    const box = $("#fg-tiers"); if (!box) return;
    const n = kitN(), T = kitTotals();
    box.replaceChildren();
    for (const s of SIZES) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "fg-tier" + (s === 20 ? " fg-tier-apex" : "");
      b.setAttribute("aria-pressed", String(Math.min(20, goalOf(n)) === s));
      if (n >= s) b.classList.add("is-on");
      if (n === s) b.classList.add("is-here");
      if (n < s) b.classList.add("is-locked");
      const p = pctAt(s, T.sub || 1);
      const vial = es() ? " viales" : " vials";
      const pct = p ? "<span class=\"fg-pct\">" + p + (es() ? "% desc." : "% off") + "</span>" : "";
      b.innerHTML = "<b>" + NAMES[s] + "</b><small>" + s + vial + "</small>" + pct;
      b.setAttribute("aria-label", NAMES[s] + ", " + s + vial + (p ? ", " + p + (es() ? "% de descuento" : "% off") : "") + (n >= s ? (es() ? ", alcanzado" : ", reached") : ""));
      b.addEventListener("click", () => tapTier(s));
      box.append(b);
    }
  }

  function drawTray() {
    const box = $("#fg-tray"); if (!box) return;
    const keys = kitKeys(), n = keys.length;
    const sealed = sealedUI(n);
    const size = Math.min(20, goalOf(n));
    target = size;
    $("#fg-tray-name").textContent = dispName(size);
    $("#fg-tray-count").textContent = Math.min(n, size) + " / " + size;
    const wrap = $("#fg-tray-wrap");
    wrap.classList.toggle("is-sealed", sealed);
    wrap.classList.toggle("fg-apex", sealed && n >= 20);
    wrap.classList.toggle("fg-apex-pre", !sealed && size >= 20);
    box.dataset.size = String(size);
    const plate = $("#fg-plate");
    if (plate) {
      plate.hidden = !sealed;
      if (sealed) { const word = tierWord(n); const txt = es() ? word + " SELLADO" : word.toUpperCase() + " SEALED"; plate.innerHTML = NIMG(16, 19, "fg-plate-n") + "<b>" + [...(es() ? word.toUpperCase() + " SELLADO" : txt)].map((ch, j) => "<span style=\"--j:" + j + "\">" + (ch === " " ? "&nbsp;" : esc(ch)) + "</span>").join("") + "</b>"; plate.setAttribute("aria-label", es() ? "Kit " + word + " sellado" : word + " kit sealed"); plate.setAttribute("role", "img"); }
    }
    box.replaceChildren();
    for (let i = 0; i < size; i++) {
      const slot = document.createElement("div");
      slot.className = "fg-slot" + (keys[i] ? " is-filled" : "") + (i % STEP === STEP - 1 ? " is-edge" : "") + (sealed && keys[i] ? " is-locked-in" : "");
      slot.style.setProperty("--r", String(Math.floor(i / STEP)));
      slot.setAttribute("role", "listitem");
      slot.dataset.i = String(i);
      slot.innerHTML = "<span class=\"fg-slot-n\">" + (i + 1) + "</span>" +
        (keys[i] ? slotVial(keys[i]) + slotLab(keys[i]) : "") +
        "<button type=\"button\" aria-label=\"" + esc(keys[i] ? (es() ? "Quitar " + keys[i] + " del kit" : "Remove " + keys[i] + " from kit") : (es() ? "Espacio vacío " + (i + 1) + " de " + size : "Empty slot " + (i + 1) + " of " + size)) + "\"></button>";
      if (sealed && keys[i]) { const ok = document.createElement("i"); ok.className = "fg-slot-ok"; ok.setAttribute("aria-hidden", "true"); slot.append(ok); }
      const btn = slot.querySelector("button");
      if (keys[i]) btn.addEventListener("click", () => remOne(keys[i]));
      else btn.addEventListener("click", () => { const g = $("#fg-search"); if (g) g.scrollIntoView({ block: "start", behavior: reduce() ? "auto" : "smooth" }); });
      slot.addEventListener("dragover", (e) => { e.preventDefault(); slot.classList.add("is-over"); });
      slot.addEventListener("dragleave", () => slot.classList.remove("is-over"));
      slot.addEventListener("drop", (e) => { e.preventDefault(); slot.classList.remove("is-over"); const k = e.dataTransfer.getData("text/plain"); if (k) addKey(k, slot); });
      box.append(slot);
    }
    fitLabs(box);
    const more = $("#fg-more-n");
    if (more) { more.hidden = n <= size; more.textContent = n > size ? (es() ? "+" + (n - size) + " viales más en este kit · " + n + " en total" : "+" + (n - size) + " more vials in this kit · " + n + " total") : ""; }
    const note = $("#fg-ss-note");
    if (note) {
      note.textContent = ssInDraft()
        ? T2("SS-31 50mg is in your kit. It counts toward the kit size but gets no kit discount.", "SS-31 50mg está en tu kit. Cuenta para el tamaño del kit, pero no recibe descuento de kit.")
        : T2("SS-31 50mg counts toward your kit size but gets no kit discount.", "SS-31 50mg cuenta para el tamaño de tu kit, pero no recibe descuento de kit.");
      note.hidden = !ssNoteOn();
    }
  }

  function recOf(row) {
    const P = N && N.nxPP;
    if (!P || !P.BY || !N.slug || !row || !row.it) return null;
    return P.BY.get(N.slug(row.it.name)) || null;
  }
  /* Same shop rule: regular, sale/deal and VIP prices via priceOf. Never invent or raise a price. */
  function priceOfKey(it, d) {
    const P = N && N.nxPP;
    if (P && P.priceOf) return P.priceOf(it, d);
    const k = keyOf(it, d), now = (N.PRICE && N.PRICE[k]) != null ? N.PRICE[k] : d.p, was = (N.NPRICE && N.NPRICE[k]) != null ? N.NPRICE[k] : now;
    if (N.DEALP && N.DEALP[k] && now <= N.DEALP[k] && !(N.VIPON && now < N.DEALP[k])) return { now, was, tag: "dealp" };
    if (N.VIPON && now < was) return { now, was, tag: "vipp" };
    return { now, was: 0 };
  }
  function rangeOf(row) {
    const rec = recOf(row) || { it: row.it, doses: (row.it && row.it.doses) || [] };
    const P = N && N.nxPP;
    if (P && P.priceSpan && recOf(row)) return P.priceSpan(recOf(row));
    const doses = rec.doses || [];
    const ps = doses.map((d) => priceOfKey(rec.it, d)).filter((p) => p.now != null);
    const fmt = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
    const el = document.createElement("span");
    el.className = "nxpr nxc-price fg-price";
    if (!ps.length) { el.append(document.createElement("b")).textContent = "–"; return el; }
    if (doses.length < 2) {
      const p = ps[0], b = document.createElement("b");
      if (p.was && p.was > p.now) {
        const s = document.createElement("s"); s.textContent = fmt(p.was); el.append(s, " ");
        if (p.tag) b.className = p.tag;
      }
      b.textContent = fmt(p.now); el.append(b); return el;
    }
    const lo = Math.min(...ps.map((p) => p.now)), hi = Math.max(...ps.map((p) => p.now));
    const b = document.createElement("b");
    if (ps.some((p) => p.was > p.now)) { const t = (ps.find((p) => p.tag) || {}).tag; if (t) b.className = t; }
    b.textContent = lo === hi ? fmt(lo) : fmt(lo) + " \u2013 " + fmt(hi);
    el.append(b);
    return el;
  }
  function rangeText(row) {
    const rec = recOf(row) || { it: row.it, doses: (row.it && row.it.doses) || [] };
    const ps = (rec.doses || []).map((d) => priceOfKey(rec.it, d)).filter((p) => p.now != null);
    const fmt = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
    if (!ps.length) return "";
    const lo = Math.min(...ps.map((p) => p.now)), hi = Math.max(...ps.map((p) => p.now));
    return lo === hi ? fmt(lo) : fmt(lo) + " \u2013 " + fmt(hi);
  }
  function stockOf(row) {
    const rec = recOf(row);
    const doses = (rec && rec.doses) || (row.it && row.it.doses) || [];
    let best = "out";
    for (const d of doses) {
      const k = keyOf(row.it, d);
      if (!allowed(k)) continue;
      const st = stOf(k) || d.s;
      if (st === "in") return "in";
      if (st === "low" && best !== "low") best = "low";
      else if (st === "soon" && best === "out") best = "soon";
    }
    if (rec && rec.s) return rec.s;
    return best;
  }
  function catOf(row) {
    const c = (row && row.cat) || (N.GUIDE && N.GUIDE[N.norm ? N.norm(row.it.name) : ""] || {}).c || (row && row.group) || "";
    return { key: c, label: (c && N.SHORT && N.SHORT[c]) || c };
  }
  function isBac(row) {
    const rec = recOf(row);
    if (rec && N.nxPP && N.nxPP.isBacLiq) return N.nxPP.isBacLiq(rec);
    return !!(row && row.it && ((N.isLrsItem && N.isLrsItem(row.it)) || /reconstitution|laboratory reagent/i.test(row.it.name) || (row.it.doses || []).some((d) => (d.ids || []).includes("reconstitution-solution-10ml"))));
  }
  function priceEl(it, d) {
    const p = priceOfKey(it, d);
    const fmt = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
    const el = document.createElement("span");
    el.className = "fg-sz-p";
    if (p.now == null) { el.textContent = "–"; return el; }
    if (p.was && p.was > p.now) {
      const s = document.createElement("s"); s.textContent = fmt(p.was); el.append(s, " ");
    }
    const b = document.createElement("b");
    if (p.tag) b.className = p.tag;
    b.textContent = fmt(p.now);
    el.append(b);
    return el;
  }
  let popRow = null, popDose = null, popAdd = 1, popOpener = null, popTimer = 0, popFlash = "";
  const popOpen = () => !!(popRow && $("#fg-pop") && !$("#fg-pop").hidden);
  function popEls() { return { scrim: $("#fg-pop-scrim"), pop: $("#fg-pop"), box: $("#fg-pop-in"), x: $("#fg-pop-x") }; }
  function popFocusables() {
    const { pop } = popEls();
    if (!pop || pop.hidden) return [];
    return $$("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex=\"-1\"])", pop).filter((el) => el.getClientRects().length);
  }
  function openProd(row, from, dose) {
    if (howOpen()) return;
    if (!row || !row.it) return;
    const doses = (row.it.doses || []).filter((d) => allowed(keyOf(row.it, d)));
    if (!doses.length) return;
    popRow = row;
    popOpener = (from && from.isConnected) ? from : document.activeElement;
    const ok = doses.filter((d) => okStock(keyOf(row.it, d)));
    popDose = dose && doses.includes(dose) ? dose : (ok[0] || doses[0]);
    popAdd = 1;
    popFlash = "";
    drawPop();
    const { scrim, pop, x } = popEls();
    if (!pop) return;
    if (popTimer) { clearTimeout(popTimer); popTimer = 0; }
    scrim.hidden = false; pop.hidden = false;
    document.body.classList.add("fg-pop-on");
    const show = () => { scrim.classList.add("on"); pop.classList.add("on"); };
    void pop.offsetWidth; show(); /* reflow first so the open transition always runs */
    const sel = pop.querySelector(".fg-sz.on") || x;
    setTimeout(() => { try { (sel || x).focus({ preventScroll: true }); } catch (e) {} }, 40);
  }
  function closePop(instant) {
    const { scrim, pop } = popEls();
    if (!pop || (pop.hidden && !popRow)) return;
    const opener = popOpener;
    const finish = () => {
      pop.hidden = true; if (scrim) scrim.hidden = true;
      pop.classList.remove("on"); if (scrim) scrim.classList.remove("on");
      document.body.classList.remove("fg-pop-on");
      popRow = null; popDose = null; popOpener = null; popFlash = ""; popAdd = 1;
      if (opener && opener.isConnected) try { opener.focus({ preventScroll: true }); } catch (e) {}
    };
    pop.classList.remove("on"); if (scrim) scrim.classList.remove("on");
    if (instant || reduce()) { if (popTimer) { clearTimeout(popTimer); popTimer = 0; } finish(); return; }
    if (popTimer) clearTimeout(popTimer);
    popTimer = setTimeout(finish, 260);
  }
  function drawPop() {
    const { pop, box, x } = popEls();
    if (!pop || !box || !popRow) return;
    const row = popRow;
    const doses = (row.it.doses || []).filter((d) => allowed(keyOf(row.it, d)));
    if (!doses.length) { closePop(true); return; }
    if (!popDose || !doses.some((d) => d === popDose || keyOf(row.it, d) === keyOf(row.it, popDose))) {
      const ok = doses.filter((d) => okStock(keyOf(row.it, d)));
      popDose = ok[0] || doses[0];
    }
    const d = popDose;
    const k = keyOf(row.it, d);
    const cat = catOf(row);
    const stMap = { in: T2("In stock", "En stock"), low: T2("Low stock", "Pocas unidades"), soon: T2("Restocking", "Reabasteciendo"), out: T2("Out of stock", "Agotado") };
    box.replaceChildren();
    if (x) x.setAttribute("aria-label", T2("Close", "Cerrar"));
    const t = document.createElement("h3"); t.id = "fg-pop-t"; t.className = "fg-pop-t"; t.textContent = row.it.name;
    const aka = alsoOf(row.it.name);
    let akaEl = null;
    if (aka) { akaEl = document.createElement("p"); akaEl.className = "fg-pop-aka"; akaEl.textContent = aka; }
    const catP = document.createElement("p"); catP.className = "fg-pop-cat";
    const catK = document.createElement("b"); catK.textContent = T2("Category of study", "Categoría de estudio");
    const catV = document.createElement("span"); catV.textContent = cat.label || T2("Research", "Investigación");
    catP.append(catK, catV);
    box.append(t); if (akaEl) box.append(akaEl); box.append(catP);
    if (!isBac(row)) {
      const n = document.createElement("p"); n.className = "fg-pop-lyo";
      const em = (s) => { const e = document.createElement("strong"); e.className = "lyo-em"; e.textContent = s; return e; };
      n.append("Arrives as ", em("dry powder"), ", ", em("not liquid"));
      box.append(n);
    }
    const ssEx = ssNoteOn() && doses.some((x) => SS(keyOf(row.it, x)));
    if (ssEx) {
      const bd = document.createElement("p"); bd.className = "fg-pop-ss";
      bd.textContent = T2("SS-31 50mg counts toward your kit size but gets no kit discount.", "SS-31 50mg cuenta para el tamaño de tu kit, pero no recibe descuento de kit.");
      box.append(bd);
    }
    const list = document.createElement("div"); list.className = "fg-sizes"; list.setAttribute("role", "list"); list.setAttribute("aria-label", T2("Sizes", "Tamaños"));
    for (const x of doses) {
      const xk = keyOf(row.it, x);
      const st = stOf(xk) || x.s;
      const ok = N.avail(st), soon = st === "soon", have = dq(xk), full = ok && have >= cap(xk);
      const rowEl = document.createElement("div");
      rowEl.className = "fg-sz" + (x === d ? " on" : "") + (ok ? "" : " na");
      rowEl.setAttribute("role", "listitem");
      const info = document.createElement("button"); info.type = "button"; info.className = "fg-sz-i";
      const dz = document.createElement("b"); dz.textContent = x.dose;
      const meta = document.createElement("span"); meta.className = "fg-sz-m";
      meta.append(priceEl(row.it, x));
      const stock = document.createElement("i"); stock.textContent = stMap[st] || st;
      meta.append(stock);
      if (have) {
        const ik = document.createElement("i"); ik.className = "in";
        ik.textContent = es() ? (have + " en el kit") : (have + " in kit");
        meta.append(ik);
      }
      info.append(dz, meta);
      info.setAttribute("aria-pressed", String(x === d));
      const px = priceOfKey(row.it, x);
      const pf = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
      info.setAttribute("aria-label", x.dose + (px.now != null ? ", " + pf(px.now) : "") + ", " + (stMap[st] || st));
      if (soon && N.openNotify) {
        info.addEventListener("click", () => { popDose = x; popAdd = 1; N.openNotify(xk, row.it.name + " " + x.dose); drawPop(); });
      } else if (!ok) {
        info.disabled = true;
      } else {
        info.addEventListener("click", () => { popDose = x; popAdd = 1; popFlash = ""; drawPop(); });
      }
      rowEl.append(info);
      const cl = N.coaList ? N.coaList(x) : [];
      if (cl.length && N.openCoa) {
        const best = cl.find((c) => c.purity);
        const lb = document.createElement("button");
        lb.type = "button"; lb.className = "fg-pop-lab";
        lb.innerHTML = SHIELD + "<span>" + T2("Lab-tested", "Probado en laboratorio") + (best && best.purity ? " · " + String(best.purity) : "") + "</span>";
        lb.setAttribute("aria-label", T2("View lab report for ", "Ver informe de laboratorio de ") + xk + (best && best.purity ? ", " + best.purity : ""));
        lb.addEventListener("click", (e) => { e.stopPropagation(); N.openCoa(row.it.name.replace(/\s+blend$/i, ""), cl.map((c) => ({ ...c, dz: String(x.dose).replace(/\s*vial$/i, "") })), 0); });
        rowEl.append(lb);
      }
      list.append(rowEl);
    }
    box.append(list);
    const on = N.avail(stOf(k) || d.s);
    const have = dq(k), room = Math.max(0, cap(k) - have);
    popAdd = Math.max(1, Math.min(popAdd || 1, room || 1));
    const bar = document.createElement("div"); bar.className = "fg-pop-buy";
    const st = document.createElement("div"); st.className = "fg-pop-q"; st.setAttribute("role", "group"); st.setAttribute("aria-label", T2("Quantity", "Cantidad"));
    const m = document.createElement("button"); m.type = "button"; m.className = "fg-pop-qm"; m.textContent = "\u2212";
    const qn = document.createElement("span"); qn.className = "fg-pop-qn"; qn.textContent = String(popAdd);
    const pb = document.createElement("button"); pb.type = "button"; pb.className = "fg-pop-qp"; pb.textContent = "+";
    m.setAttribute("aria-label", T2("One less", "Uno menos"));
    pb.setAttribute("aria-label", T2("One more", "Uno más"));
    m.disabled = !on || popAdd <= 1;
    pb.disabled = !on || popAdd >= (room || 1);
    m.addEventListener("click", () => { if (popAdd > 1) { popAdd--; drawPop(); } });
    pb.addEventListener("click", () => { if (popAdd >= room) { if (N.capMsg) N.capMsg(k); return; } popAdd++; drawPop(); });
    st.append(m, qn, pb);
    const go = document.createElement("button"); go.type = "button"; go.className = "fg-pop-go";
    const p = priceOfKey(row.it, d);
    const fmt = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
    const gl = document.createElement("span"); gl.className = "fg-pop-go-l";
    gl.textContent = on ? T2("Add to kit", "Agregar al kit") : (d.s === "soon" || stOf(k) === "soon" ? T2("Restocking", "Reabasteciendo") : T2("Sold out", "Agotado"));
    const gp = document.createElement("span"); gp.className = "fg-pop-go-p";
    gp.textContent = on && p.now != null ? fmt(p.now * popAdd) : "";
    go.append(gl, gp);
    go.disabled = !on || room <= 0;
    go.setAttribute("aria-label", on ? (T2("Add to kit", "Agregar al kit") + (p.now != null ? " " + fmt(p.now * popAdd) : "") + ", " + popAdd + " \u00d7 " + k) : gl.textContent + ": " + k);
    go.addEventListener("click", () => {
      if (!on || room <= 0) return;
      const h = dq(k);
      if (h >= cap(k)) { if (N.capMsg) N.capMsg(k); return; }
      const q = popAdd; popAdd = 1;
      const n = addKeys(k, q);
      if (n) popFlash = h ? T2("Kit updated", "Kit actualizado") : T2("Added to your kit", "Agregado a tu kit");
      drawPop();
    });
    bar.append(st, go); box.append(bar);
    if (popFlash) {
      const msg = document.createElement("p"); msg.className = "fg-pop-msg"; msg.setAttribute("aria-live", "polite"); msg.textContent = popFlash;
      box.append(msg);
    }
  }
  function addKeys(k, q) {
    q = Math.floor(Number(q));
    if (!N || !k || !okStock(k) || !(q > 0)) return 0;
    const had = dq(k);
    let n = 0;
    for (let i = 0; i < q; i++) {
      if (dq(k) >= cap(k)) { if (!n && N.capMsg) N.capMsg(k); break; }
      draft.set(k, dq(k) + 1); n++;
    }
    if (!n) return 0;
    saveDraft(); lsSet(AKEY, null);
    if (!reduce()) buzz(10);
    paint({ dropped: countsForKit(k), fromN: lastN, skipGrid: popOpen() });
    return n;
  }
  function setDraftQty(k, q) {
    if (!allowed(k)) return;
    q = Math.floor(Number(q));
    if (q <= 0) draft.delete(k);
    else {
      if (!okStock(k) && !draft.has(k)) return;
      draft.set(k, Math.min(q, cap(k)));
    }
    saveDraft(); lsSet(AKEY, null);
    paint({ skipGrid: true, fromN: lastN });
  }
  function syncForgeCards() {
    const grid = $("#fg-grid"); if (!grid) return;
    for (const a of $$(".fg-chip", grid)) {
      const name = a.dataset.name;
      if (!name) continue;
      const row = catalog().main.concat(catalog().other).find((r) => r.it.name === name);
      if (!row) continue;
      let n = 0, full = true, anyOk = false;
      for (const d of row.it.doses || []) {
        const k = keyOf(row.it, d);
        if (!allowed(k)) continue;
        const have = dq(k), ok = okStock(k);
        n += have;
        if (ok) { anyOk = true; if (have < cap(k)) full = false; }
      }
      a.classList.toggle("is-in", n > 0);
      a.classList.toggle("is-full", anyOk && full);
      let badge = a.querySelector(".fg-inkit");
      if (n) {
        if (!badge) { badge = document.createElement("span"); badge.className = "fg-inkit"; a.append(badge); }
        badge.textContent = es() ? (n + " en el kit") : (n + " in kit");
      } else if (badge) badge.remove();
    }
    if (popOpen()) drawPop();
  }
  function priceHTML(k, d) {
    const p = priceOfKey((catalog().byKey.get(k) || {}).it || { name: k }, d);
    const fmt = (n) => (N.moneyUI ? N.moneyUI(n) : money(n));
    if (p.was && p.was > p.now) return "<s>" + fmt(p.was) + "</s> <b class=\"" + (p.tag || "") + "\">" + fmt(p.now) + "</b>";
    return "<span>" + fmt(p.now) + "</span>";
  }
  const SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.6 4-1.3 7-5.2 7-9.6V6z"/><path d="m9 12 2 2 4-4"/></svg>';

  function drawGrid() {
    const grid = $("#fg-grid"); if (!grid) return;
    const q = search.trim().toLowerCase();
    const { main, other } = catalog();
    const cats = ["All"];
    for (const row of main) {
      const c = (N.GUIDE && N.GUIDE[N.norm ? N.norm(row.it.name) : ""] || {}).c || row.group;
      row.cat = c;
      if (c && !cats.includes(c)) cats.push(c);
    }
    const catBox = $("#fg-cats");
    if (catBox) {
      catBox.replaceChildren();
      for (const c of cats) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "fg-cat"; b.textContent = c === "All" ? T2("All", "Todo") : ((N.SHORT && N.SHORT[c]) || c);
        b.setAttribute("aria-pressed", String(cat === c));
        b.addEventListener("click", () => { cat = c; drawGrid(); });
        catBox.append(b);
      }
    }
    const match = (row) => {
      if (cat !== "All" && row.cat !== cat) return false;
      if (!q) return true;
      const bits = (row.it.name + " " + alsoOf(row.it.name) + " " + (row.it.doses || []).map((d) => d.dose).join(" ") + " " + (catOf(row).label || "")).toLowerCase();
      return bits.includes(q);
    };
    grid.replaceChildren();
    const paintRow = (row, host) => {
      const doses = (row.it.doses || []).filter((d) => allowed(keyOf(row.it, d)));
      if (!doses.length) return;
      const st = stockOf(row);
      const okDoses = doses.filter((d) => okStock(keyOf(row.it, d)));
      const keys = doses.map((d) => keyOf(row.it, d));
      const haveN = keys.reduce((s, k) => s + dq(k), 0);
      const ssEx = ssNoteOn() && keys.some((k) => SS(k));
      const full = okDoses.length && okDoses.every((d) => dq(keyOf(row.it, d)) >= cap(keyOf(row.it, d)));
      const soon = st === "soon", oos = st === "out";
      const el = document.createElement("button");
      el.type = "button";
      el.className = "fg-chip" + (oos ? " is-oos" : "") + (soon ? " is-soon" : "") + (ssEx ? " is-ss" : "") + (haveN ? " is-in" : "") + (full ? " is-full" : "");
      el.dataset.name = row.it.name;
      const rec = recOf(row);
      if (rec && rec.slug) el.dataset.slug = rec.slug;
      const range = rangeText(row);
      const top = document.createElement("div"); top.className = "fg-chip-t";
      const col = document.createElement("div"); col.className = "fg-chip-n";
      const nm = document.createElement("b"); nm.textContent = row.it.name;
      col.append(nm);
      const aka = alsoOf(row.it.name);
      if (aka) {
        const sub = document.createElement("span"); sub.className = "fg-aka"; sub.textContent = aka;
        col.append(sub);
        el.dataset.aka = aka;
      }
      top.append(col, rangeOf(row));
      el.append(top);
      if (haveN) {
        const ik = document.createElement("span"); ik.className = "fg-inkit";
        ik.textContent = es() ? (haveN + " en el kit") : (haveN + " in kit");
        el.append(ik);
      }
      if (ssEx) {
        const bd = document.createElement("span"); bd.className = "fg-badge";
        bd.textContent = T2("No kit discount on this vial", "Sin descuento de kit en este vial");
        el.append(bd);
      } else if (soon) {
        const bd = document.createElement("span"); bd.className = "fg-badge fg-soon";
        bd.textContent = T2("Back soon", "Vuelve pronto");
        el.append(bd);
      } else if (oos) {
        const bd = document.createElement("span"); bd.className = "fg-badge";
        bd.textContent = T2("Out of stock", "Agotado");
        el.append(bd);
      } else if (st === "low") {
        const bd = document.createElement("span"); bd.className = "fg-badge fg-low";
        bd.textContent = T2("Low stock", "Pocas unidades");
        el.append(bd);
      }
      el.setAttribute("aria-label", T2("Choose a size of ", "Elige un tamaño de ") + row.it.name + (aka ? " (" + aka + ")" : "") + (range ? ", " + range : ""));
      el.addEventListener("click", () => openProd(row, el));
      host.append(el);
    };
    for (const row of main) if (match(row)) paintRow(row, grid);
    if (other.length) {
      const det = document.createElement("details");
      det.className = "fg-more";
      det.innerHTML = "<summary>" + T2("Other compounds", "Otros compuestos") + "</summary><div class=\"fg-grid\" id=\"fg-other\"></div>";
      const og = det.querySelector(".fg-grid");
      let n = 0;
      for (const row of other) if (match(row) || (cat === "All" && !q)) { paintRow(row, og); n++; }
      if (n) grid.append(det);
    }
  }

  /* Quick start, reforge and popular builds: shown only while the kit is empty. */
  function drawStart() {
    const box = $("#fg-start"); if (!box) return;
    const show = !draft.size;
    box.hidden = !show;
    if (!show) { box.replaceChildren(); return; }
    box.replaceChildren();
    const panel = document.createElement("div"); panel.id = "fg-sug-panel"; panel.className = "fg-sug-panel" + (sugOpen ? " is-open" : "");
    const inner = document.createElement("div"); inner.className = "fg-sug-in";
    const sec = (title, list, cls) => {
      if (!list.length) return;
      const w = document.createElement("div"); w.className = "fg-qs " + (cls || "");
      const h = document.createElement("h3"); h.textContent = title; w.append(h);
      const row = document.createElement("div"); row.className = "fg-qs-row";
      for (const p of list) {
        const b = document.createElement("button"); b.type = "button"; b.className = "fg-qs-b"; b.dataset.id = p.id;
        const n = countOf(p.m), kinds = p.m.size;
        const t = document.createElement("b"); t.textContent = p.name;
        const s = document.createElement("small"); s.textContent = (p.sub || "") || (n + T2(" vials · ", " viales · ") + kinds + (es() ? (kinds === 1 ? " compuesto" : " compuestos") : (kinds === 1 ? " compound" : " compounds")));
        const v = document.createElement("span"); v.className = "fg-qs-v"; v.textContent = [...p.m.keys()].map((k) => k.replace(/\s+blend\b/i, "")).join(" · ");
        b.append(t, s, v);
        b.setAttribute("aria-label", p.name + ", " + s.textContent + ": " + [...p.m].map(([k, q]) => q + "× " + k).join(", "));
        b.addEventListener("click", () => loadSet(p.m, p.note));
        row.append(b);
      }
      w.append(row); inner.append(w);
    };
    const quick = presets();
    const lk = lastKit();
    if (lk) { const n = countOf(lk.m); quick.unshift({ id: "reforge", name: T2("Forge it again", "Forjar de nuevo"), sub: n + T2(" vials, rechecked against stock", " viales, revisados con el stock"), m: lk.m, note: lk.dropped }); }
    sec(T2("Quick start", "Inicio rápido"), quick, "fg-qs-quick");
    sec(T2("Popular builds", "Kits populares"), popular(), "fg-qs-pop");
    if (!inner.childNodes.length) { box.hidden = true; return; }
    panel.append(inner);
    panel.setAttribute("aria-hidden", String(!sugOpen));
    if (!sugOpen) panel.setAttribute("inert", "");
    const tog = document.createElement("button");
    tog.type = "button"; tog.className = "fg-sug-tog"; tog.id = "fg-sug-tog";
    tog.setAttribute("aria-controls", "fg-sug-panel");
    tog.setAttribute("aria-expanded", String(!!sugOpen));
    tog.innerHTML = "<span>" + T2("Need suggestions?", "¿Necesitas sugerencias?") + "</span><i aria-hidden=\"true\"></i>";
    tog.addEventListener("click", () => {
      sugOpen = !sugOpen;
      tog.setAttribute("aria-expanded", String(!!sugOpen));
      panel.classList.toggle("is-open", sugOpen);
      panel.setAttribute("aria-hidden", String(!sugOpen));
      if (sugOpen) panel.removeAttribute("inert"); else panel.setAttribute("inert", "");
    });
    box.append(tog, panel);
    box.hidden = false;
  }
  function loadSet(m, dropped) {
    const c = clean([...m]);
    draft = c.m; saveDraft(); lsSet(AKEY, null); pinned = 0;
    const gone = [...new Set([...(dropped || []), ...c.dropped])];
    flash = gone.length ? T2("Changed with stock: ", "Cambió por el stock: ") + gone.join(", ") : "";
    paint({ fromN: 0 });
  }

  /* ---------- case card: locked / sealed / added ---------- */
  function caseBtn(row, id, label, cls, fn) { const b = document.createElement("button"); b.type = "button"; b.id = id; if (cls) b.className = cls; b.textContent = label; b.addEventListener("click", fn); row.append(b); return b; }
  function drawCase(opts) {
    const box = $("#fg-case"); if (!box) return;
    const n = kitN(), need = needTo(n), added = lsGet(AKEY);
    box.className = "fg-case";
    box.replaceChildren();
    if (!draft.size && !added && !pinned) { box.hidden = true; return; }
    box.hidden = false;
    if (!draft.size && added && !pinned) {
      let a = null; try { a = JSON.parse(added); } catch (e) {}
      box.classList.add("is-added");
      const h = document.createElement("h3"); h.className = "fg-case-h"; h.textContent = T2(((a && a.tier) || "Your kit") + " is in your cart", ((a && a.tier) || "Tu kit") + " está en tu carrito");
      const p = document.createElement("p"); p.textContent = T2("Check out when you're ready, or forge another kit.", "Paga cuando quieras o forja otro kit.");
      const row = document.createElement("div"); row.className = "fg-case-a";
      caseBtn(row, "fg-case-go", T2("Checkout", "Pagar"), "fg-go", checkout);
      caseBtn(row, "fg-case-new", T2("Build another", "Armar otro"), "", () => { lsSet(AKEY, null); paint(); });
      box.append(h, p, row);
      return;
    }
    if (need || !n) {
      box.classList.add("is-locked");
      if (goalOf(n) >= 20) box.classList.add("fg-apex-pre");
      const top = document.createElement("div"); top.className = "fg-lock-t";
      top.innerHTML = '<svg class="fg-lock-i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>';
      const h = document.createElement("h3"); h.className = "fg-case-h"; h.id = "fg-lock-h"; h.textContent = progressCopy(n); top.append(h);
      const pips = document.createElement("div"); pips.className = "fg-pips"; pips.setAttribute("aria-hidden", "true");
      const inStep = n % STEP;
      if (aimed(n)) {
        const groups = Math.min(20, goalOf(n)) / STEP;
        pips.style.gridTemplateColumns = "repeat(" + groups + ",1fr)";
        for (let i = 0; i < groups; i++) { const e = document.createElement("i"); const f = Math.max(0, Math.min(STEP, n - i * STEP)); if (f === STEP) e.className = "on"; else if (f > 0) { e.className = "part"; e.style.setProperty("--fg-part", (f / STEP * 100) + "%"); } pips.append(e); }
      } else
      for (let i = 0; i < STEP; i++) { const e = document.createElement("i"); if (i < inStep) e.className = "on"; pips.append(e); }
      const p = document.createElement("p");
      p.id = "fg-lock-p";
      const G = goalOf(n);
      p.textContent = aimed(n) && isSealed(n)
        ? T2("Your " + tierWord(n) + " kit has " + n + " vials. Keep going to " + G + " for " + aAn(tierWord(G)) + " " + tierWord(G) + " kit, or seal it now.", "Tu kit " + tierWord(n) + " tiene " + n + " viales. Sigue hasta " + G + " para un kit " + tierWord(G) + ", o séllalo ahora.")
        : aimed(n) && n >= STEP
        ? T2("Your " + tierWord(G) + " kit has " + n + " of " + G + " vials. Add " + (G - n) + " more to seal it, or remove " + inStep + " to seal " + aAn(tierWord(n - inStep)) + " " + tierWord(n - inStep) + " kit of " + (n - inStep) + ".", "Tu kit " + tierWord(G) + " tiene " + n + " de " + G + " viales. Agrega " + (G - n) + " más para sellarlo, o quita " + inStep + " para sellar un kit " + tierWord(n - inStep) + " de " + (n - inStep) + ".")
        : n < STEP
        ? T2("Kits seal at 5, 10, 15 or 20 vials. Until then the kit stays here and can't go to the cart.", "Los kits se sellan con 5, 10, 15 o 20 viales. Mientras tanto el kit se queda aquí y no pasa al carrito.")
        : T2("Your kit has " + n + " vials. Add " + (stepOf(n) - n) + " more to seal " + aAn(tierWord(stepOf(n))) + " " + tierWord(stepOf(n)) + " kit of " + stepOf(n) + ", or remove " + inStep + " to seal " + aAn(tierWord(n - inStep)) + " " + tierWord(n - inStep) + " kit of " + (n - inStep) + ".", "Tu kit tiene " + n + " viales. Agrega " + (stepOf(n) - n) + " más para sellar un kit " + tierWord(stepOf(n)) + " de " + stepOf(n) + ", o quita " + inStep + " para sellar un kit " + tierWord(n - inStep) + " de " + (n - inStep) + ".");
      const row = document.createElement("div"); row.className = "fg-case-a";
      const sealNow = () => { if (aimed(n) && isSealed(n)) caseBtn(row, "fg-seal-now", T2("Seal at " + n, "Sellar con " + n), "", () => { pinned = 0; paint({ skipGrid: true, fromN: -1 }); }); };
      if (n || pinned) {
        const plan = completePlan();
        if (plan.ok) {
          const adds = [...plan.adds].map(([k, q]) => q + "× " + k).join(", ");
          const b = caseBtn(row, "fg-complete", T2("Complete my kit", "Completar mi kit"), "fg-go", () => applyComplete());
          b.title = adds;
          sealNow();
          const s = document.createElement("small"); s.className = "fg-plan"; s.id = "fg-plan";
          { const list = [...plan.adds].map(([k, q]) => q + "× " + k); const tot = [...plan.adds.values()].reduce((x, y) => x + y, 0);
            s.textContent = list.length <= 4 ? T2("To reach " + G + ", this adds ", "Para llegar a " + G + ", esto agrega ") + adds : T2("To reach " + G + ", this adds " + tot + " vials: ", "Para llegar a " + G + ", esto agrega " + tot + " viales: ") + list.slice(0, 3).join(", ") + T2(" and " + (list.length - 3) + " more", " y " + (list.length - 3) + " más"); } box.append(top, pips, p, row, s);
        } else {
          const s = document.createElement("p"); s.className = "fg-plan is-short"; s.id = "fg-plan";
          sealNow();
          s.textContent = T2("Not enough stock to reach " + G + " vials right now.", "Ahora mismo no hay stock suficiente para llegar a " + G + " viales.") + (aimed(n) && isSealed(n) ? T2(" You can seal it at " + n + ".", " Puedes sellarlo con " + n + ".") : plan.back ? T2(" Remove " + plan.back + " to seal at " + plan.down + ".", " Quita " + plan.back + " para sellar con " + plan.down + ".") : "");
          box.append(top, pips, p, s, row);
        }
      } else box.append(top, pips, p, row);
      if (flash) { const f = document.createElement("small"); f.className = "fg-flashmsg"; f.textContent = flash; box.append(f); }
      return;
    }
    /* sealed */
    const T = kitTotals();
    const pct = T.pct || pctAt(n, T.sub);
    box.classList.add("is-sealed");
    if (n >= 20) box.classList.add("fg-apex");
    const seal = document.createElement("div"); seal.className = "fg-seal" + (opts && opts.stamp && !reduce() ? " is-stamp" : ""); seal.innerHTML = NIMG(64, 75) + "<i class=\"fg-seal-ring\"></i>";
    const tx = document.createElement("div"); tx.className = "fg-seal-t";
    const sm = document.createElement("small"); sm.textContent = T2("Kit sealed", "Kit sellado");
    const h = document.createElement("h3"); h.className = "fg-case-h"; h.id = "fg-case-h"; h.textContent = dispName(n) + (n > 20 ? " · " + n : "");
    const p = document.createElement("p"); p.id = "fg-seal-line"; p.textContent = sealLine(n) + (pct ? (es() ? " " + pct + "% de descuento." : " " + pct + "% off.") : "");
    tx.append(sm, h, p);
    const top = document.createElement("div"); top.className = "fg-seal-row"; top.append(seal, tx);
    const row = document.createElement("div"); row.className = "fg-case-a";
    caseBtn(row, "fg-case-add", T2("Add kit to cart", "Agregar kit al carrito"), "fg-go", () => addKitToCart());
    caseBtn(row, "fg-case-share", T2("Share my kit", "Compartir mi kit"), "", share);
    caseBtn(row, "fg-case-card", T2("Name your kit", "Nombra tu kit"), "", () => openCard());
    const msg = document.createElement("p"); msg.className = "fg-case-msg"; msg.id = "fg-case-msg"; msg.setAttribute("role", "status");
    if (flash) msg.textContent = flash;
    box.append(top, row, msg);
  }

  function tween(from, to, el, ms) {
    cancelAnimationFrame(el.__raf || 0);
    if (reduce() || Math.abs(to - from) < 0.005) { el.textContent = money(to); return; }
    const t0 = performance.now(), d = ms || 420;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / d);
      const e = 1 - Math.pow(1 - t, 3);
      el.textContent = money(from + (to - from) * e);
      if (t < 1) el.__raf = requestAnimationFrame(step);
    };
    el.__raf = requestAnimationFrame(step);
  }

  function paintMeters() {
    const T = kitTotals();
    const totEl = $("#fg-total"), savEl = $("#fg-save");
    const save = Math.round((T.vip + T.deal + T.disc + T.ref + T.so + (T.wl || 0)) * 100) / 100;
    tween(od.shownT, T.after, totEl);
    tween(od.shownS, save, savEl);
    od.shownT = T.after; od.shownS = save;
    const ss = $("#fg-save-s"); if (ss) ss.textContent = T2("vs regular prices", "vs. precio regular");
    totEl.setAttribute("aria-label", T2("Kit total ", "Total del kit ") + money(T.after));
    savEl.setAttribute("aria-label", T2("You save ", "Ahorras ") + money(save) + T2(" vs regular prices", " vs. precio regular"));
    const n = kitN();
    const pct = Math.max(0, Math.min(100, (Math.min(n, 20) / 20) * 100));
    const bar = $("#fg-molten-i"), wrap = $("#fg-molten"), lab = $("#fg-prog"), unl = $("#fg-unl");
    if (bar) bar.style.width = pct + "%";
    if (wrap) { wrap.classList.toggle("is-sealed", sealedUI(n)); wrap.classList.toggle("fg-apex", sealedUI(n) && n >= 20); wrap.setAttribute("aria-valuenow", String(Math.min(n, 20))); wrap.setAttribute("aria-valuetext", n + T2(" vials. ", " viales. ") + progressCopy(n)); wrap.setAttribute("aria-label", T2("Kit progress", "Progreso del kit")); }
    if (lab) lab.textContent = aimed(n) || sealedUI(n) || !n ? progressCopy(n) : (es() ? n + " de " + stepOf(n) + " viales · " + dispName(Math.min(stepOf(n), 20)) : n + " of " + stepOf(n) + " vials · " + dispName(Math.min(stepOf(n), 20)));
    if (unl) unl.textContent = n || pinned ? unlockCopy(n) : (pctAt(5, T.sub || 1) ? T2("5 vials unlock " + pctAt(5, T.sub || 1) + "% off", "Con 5 viales: " + pctAt(5, T.sub || 1) + "% de descuento") : "");
    const need = needTo(n), sealed = sealedUI(n), added = !draft.size && !!lsGet(AKEY) && !pinned;
    const share = $("#fg-share"), add = $("#fg-add"), clr = $("#fg-clear");
    if (share) share.disabled = !draft.size;
    if (clr) clr.disabled = !draft.size;
    if (add) {
      add.textContent = sealed ? T2("Add kit to cart", "Agregar kit al carrito") : (n || pinned ? T2("Add " + need + " more to seal", "Agrega " + need + " más para sellar") : T2("Add 5 vials to seal", "Agrega 5 viales para sellar"));
      add.classList.toggle("is-locked", !sealed);
      add.setAttribute("aria-disabled", String(!sealed));
    }
    /* sticky summary (phones) */
    const dock = $("#fg-dock");
    if (dock) {
      const on = !!draft.size || added || !!pinned;
      dock.hidden = !on;
      document.body.classList.toggle("fg-dock-on", on && document.body.dataset.nxv === "forge");
      if (on) {
        const size = added ? 0 : goalOf(n);
        $("#fg-dock-n").textContent = added ? T2("Kit in cart", "Kit en el carrito") : (n + " / " + size + " · " + dispName(Math.min(size, 20)));
        $("#fg-dock-p").textContent = added ? "" : money(T.after) + (save ? T2(" · save ", " · ahorras ") + money(save) : "");
        $("#fg-dock-i").style.transform = "scaleX(" + (added ? 1 : (sealed ? 1 : aimed(n) ? n / size : (n % STEP) / STEP)) + ")";
        dock.classList.toggle("is-sealed", sealed || added);
        dock.classList.toggle("fg-apex", sealed && n >= 20);
        dock.classList.toggle("fg-apex-pre", !sealed && !added && size >= 20);
        const go = $("#fg-dock-go");
        go.textContent = added ? T2("Checkout", "Pagar") : sealed ? T2("Add kit to cart", "Agregar kit al carrito") : T2("Add " + need + " more", "Agrega " + need + " más");
        go.classList.toggle("is-locked", !sealed && !added);
      }
    }
  }

  /* Seal animation (user action only): molten seam + lid around the tray edge, sparks from the seam, slots flip neon green row by row,
     the chrome N slams onto the tray centre (overshoot, shockwave, tray-only shake, shine), then the plate etches in. Apex: gold.
     Transform/opacity only, absolute overlay inside the tray wrap, pointer-events none, removed after ~1.75 s. Reduced motion: static sealed state. */
  let sealFx = null;
  function sealMoment(n) {
    const w = $("#fg-tray-wrap"), apex = n >= 20, LAND = 860;
    if (sealFx) { sealFx.stop(); sealFx = null; }
    if (!w) return;
    const hdr = document.querySelector(".nxh"), hb = hdr ? Math.max(0, hdr.getBoundingClientRect().bottom) : 0;
    const r = w.getBoundingClientRect(), vTop = Math.max(r.top, hb), vBot = Math.min(r.bottom, innerHeight - 70);
    const inView = vBot - vTop >= Math.min(150, r.height * .6) && document.body.dataset.nxv !== "shop";
    if (reduce()) { buzz(apex ? [16, 40, 28] : [16]); return; }
    if (!inView) {
      const d = $("#fg-dock");
      if (d && !d.hidden) { d.classList.remove("is-flash"); void d.offsetWidth; d.classList.add("is-flash"); setTimeout(() => d.classList.remove("is-flash"), 1300); }
      buzz(apex ? [16, 40, 28] : [16]);
      return;
    }
    const fx = document.createElement("div");
    fx.className = "fg-sealfx" + (apex ? " is-apex" : "");
    fx.setAttribute("aria-hidden", "true");
    fx.style.setProperty("--fy", Math.round(((vTop + vBot) / 2 - r.top) / r.height * 100) + "%");
    fx.innerHTML = '<div class="fg-sfx-lid"></div><div class="fg-sfx-ring"><i class="fg-sfx-spin"></i></div><canvas class="fg-sfx-sparks"></canvas>' +
      '<i class="fg-sfx-flash"></i><i class="fg-sfx-wave"></i><div class="fg-sfx-n"><img src="assets/forge-n.webp" width="137" height="160" alt="" decoding="async"><i class="fg-sfx-shine"></i></div>';
    w.append(fx);
    w.classList.remove("is-sealing"); void w.offsetWidth; w.classList.add("is-sealing");
    const timers = [], st = { raf: 0, on: true };
    timers.push(setTimeout(() => runSparks($(".fg-sfx-sparks", fx), 720, { state: st, alive: () => st.on, edge: true, gold: apex }), 140));
    timers.push(setTimeout(() => buzz(apex ? [16, 40, 28] : [16]), LAND));
    const stop = () => { st.on = false; if (st.raf) cancelAnimationFrame(st.raf); timers.forEach(clearTimeout); fx.remove(); w.classList.remove("is-sealing"); };
    timers.push(setTimeout(() => { stop(); if (sealFx && sealFx.fx === fx) sealFx = null; }, 1750));
    sealFx = { fx, stop };
  }

  function paint(opts) {
    CAT = null;
    if (!N || !booted) return;
    const n = kitN();
    const sealedNow = sealedUI(n) && n !== lastSealed && typeof opts?.fromN === "number" && opts.fromN !== n;
    drawStatic();
    drawTiers();
    drawTray();
    drawSpin();
    drawStart();
    drawCase({ stamp: sealedNow });
    if (!opts || !opts.skipGrid) drawGrid(); else syncForgeCards();
    if (popOpen()) drawPop();
    paintMeters();
    if (opts && opts.dropped) {
      const slots = $$(".fg-slot.is-filled", root);
      const slot = opts.slotEl && opts.slotEl.isConnected ? opts.slotEl : slots[slots.length - 1];
      if (slot && !reduce()) { slot.classList.add("is-ignite", "is-drop"); setTimeout(() => slot.classList.remove("is-ignite", "is-drop"), 600); }
    }
    if (sealedNow) sealMoment(n);
    lastSealed = sealedUI(n) ? n : 0;
    lastN = n;
    flash = opts && opts.keepFlash ? flash : "";
  }

  /* ---------- display case: the picks on a slowly turning chrome platter ----------
     Same look and motion as the best-seller display case (extras2): chrome platter, purple neon, depth-scaled vials, ~8°/s.
     One vial per product + size (a ×2 badge for doubles), newest pick turns to the front, caption names the front vial.
     Drag / swipe to spin, tap a vial to turn it to the front. Pauses on mouse hover, while held, off-screen, hidden tab or another tab.
     Reduced motion: still ring, no spin, no drop animation. Visual only: reads the draft; a desktop drop calls addKey() like the tray slots. */
  const SPIN_SPEED = 8;
  const sp = { els: new Map(), keys: [], rot: 0, vel: 0, raf: 0, last: 0, hover: false, held: false, onscreen: true, resumeAt: 0, drag: null, snapTo: null, G: null, bound: false, front: "", n: 0, sup: false, mt: 0 };
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  function spinSrc(k) {
    const e = catalog().byKey.get(k), P = N.nxPP;
    if (!e || !P || !P.VIMG || !P.vkey || !N.slug) return null;
    const f = N.slug(e.it.name) + "-" + P.vkey(e.d);
    if (!P.VIMG.has(f)) return null;
    const mv = (s) => N.mediaVer ? N.mediaVer(s) : s;
    /* assets/lineup = the same vial photos pre-cropped to the bottle (best-seller case); HCG/IU only has the menu photo */
    const full = mv("assets/vials/" + f + ".webp");
    return /\biu\b/i.test(String(e.d.dose)) || /^hcg\b/i.test(e.it.name) ? { src: full, full, w: 600, h: 750, crop: true } : { src: mv("assets/lineup/" + f + ".webp"), full, w: 300, h: 544 };
  }
  function spinGeo(n) {
    const st = $("#fg-spin"), w = st ? st.clientWidth : 360, phone = w < 520;
    const hi = phone ? 86 : 134, lo = phone ? 58 : 88;
    const iw = Math.round(hi - (hi - lo) * clampN((n - 3) / 11, 0, 1));
    const Rmax = phone ? Math.min(w * .38, 156) : Math.min(w * .35, 320);
    const R = n <= 1 ? 0 : n === 2 ? iw * .95 : Math.min(Rmax, Rmax * (.42 + n * .06));
    return { R, iw, lift: (phone ? 28 : 42) + clampN(n - 5, 0, 15) * (phone ? 1.6 : 2) };
  }
  function spinPaint() {
    const ring = $("#fg-spin-ring"); if (!ring) return;
    const n = sp.keys.length, step = n ? 360 / n : 0, G = sp.G || (sp.G = spinGeo(n));
    let best = null, bestD = 1e9;
    sp.keys.forEach((k, i) => {
      const el = sp.els.get(k); if (!el) return;
      const deg = n === 1 ? 0 : i * step + sp.rot, a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), d = (c + 1) / 2;
      const sc = .6 + .46 * d, x = s * G.R, y = -(1 - d) * G.lift;
      el.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px),${y.toFixed(1)}px,0) scale(${sc.toFixed(3)})`;
      el.style.zIndex = String(10 + Math.round(d * 100));
      el.style.setProperty("--b", (.4 + .62 * d).toFixed(3));
      const off = Math.abs(((deg % 360) + 540) % 360 - 180);
      if (off < bestD) { bestD = off; best = k; }
    });
    ring.style.setProperty("--iw", G.iw + "px");
    const st = $("#fg-spin"); if (st) st.style.setProperty("--rot", (sp.rot % 360).toFixed(2) + "deg");
    /* caption: the vial nearest the front, faded by how far it is from dead centre */
    const cap = $("#fg-spin-cap");
    if (cap && n) {
      const lim = n === 1 ? 1 : Math.min(step, 72) * .5;
      cap.style.opacity = String(clampN(2 - bestD / lim, .78, 1).toFixed(2));
      if (best !== sp.front) { sp.front = best; spinCap(); }
    }
  }
  function spinCap() {
    const cap = $("#fg-spin-cap"); if (!cap) return;
    if (!sp.keys.length) { cap.innerHTML = "<span>" + esc(T2("Tap a vial below and it drops into the case.", "Toca un vial abajo y cae en el estuche.")) + "</span>"; cap.style.opacity = "1"; return; }
    const k = sp.front || sp.keys[0], v = vialParts(k), q = dq(k);
    cap.innerHTML = "<b>" + esc(v.nm) + "</b><i>" + esc(v.dose) + (q > 1 ? " · ×" + q : "") + "</i>";
  }
  const spinPaused = () => sp.hover || sp.held || !sp.onscreen || document.hidden || document.body.dataset.nxv !== "forge" || performance.now() < sp.resumeAt || reduce();
  function spinTick(t) {
    sp.raf = 0;
    const dt = sp.last ? Math.min(64, t - sp.last) / 1000 : 0; sp.last = t;
    const n = sp.keys.length;
    if (sp.drag) { /* rot follows the pointer */ }
    else if (Math.abs(sp.vel) > 2 && !reduce()) { sp.rot += sp.vel * dt; sp.vel *= Math.pow(.06, dt); }
    else if (sp.snapTo != null) { const dl = ((sp.snapTo - sp.rot) % 360 + 540) % 360 - 180; if (Math.abs(dl) < .2 || reduce()) { sp.rot += dl; sp.snapTo = null; } else sp.rot += dl * Math.min(1, dt * 6); }
    else if (!spinPaused() && n) { sp.vel = 0; sp.rot += SPIN_SPEED * dt; }
    spinPaint();
    if (sp.drag || (Math.abs(sp.vel) > 2 && !reduce()) || sp.snapTo != null || (!spinPaused() && n)) sp.raf = requestAnimationFrame(spinTick);
    else sp.last = 0;
  }
  function spinRun() { if (!sp.raf) { sp.last = 0; sp.raf = requestAnimationFrame(spinTick); } }
  const spinFront = (k) => { const i = sp.keys.indexOf(k); return i < 0 || sp.keys.length < 2 ? null : -i * (360 / sp.keys.length); };
  function spinBind(st) {
    if (sp.bound) return; sp.bound = true;
    let rw = 0; new ResizeObserver(() => { const w = st.clientWidth; if (w === rw) return; rw = w; requestAnimationFrame(() => { sp.G = spinGeo(sp.keys.length); spinPaint(); }); }).observe(st);
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { sp.onscreen = es[es.length - 1].isIntersecting; if (sp.onscreen) spinRun(); }).observe(st);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) spinRun(); });
    st.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") sp.hover = true; });
    st.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { sp.hover = false; sp.resumeAt = performance.now() + 400; setTimeout(spinRun, 420); } });
    st.addEventListener("pointerdown", (e) => { if (e.button || sp.keys.length < 2) return; sp.held = true; sp.snapTo = null; sp.vel = 0; sp.sup = false; sp.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, r0: sp.rot, on: false, t: performance.now(), lx: e.clientX }; });
    st.addEventListener("pointermove", (e) => {
      const g = sp.drag; if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.on) { if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.2) { g.on = true; sp.sup = true; st.classList.add("is-drag"); try { st.setPointerCapture(e.pointerId); } catch (x) {} spinRun(); } else if (Math.abs(dy) > 10) { sp.drag = null; sp.held = false; return; } else return; }
      const now = performance.now(), kk = 360 / (Math.PI * 2 * Math.max(60, sp.G.R)) * 1.1;
      sp.rot = g.r0 + dx * kk;
      sp.vel = clampN((e.clientX - g.lx) * kk / Math.max(8, now - g.t) * 1000, -420, 420); g.t = now; g.lx = e.clientX;
      spinPaint();
    });
    const end = (e) => {
      const g = sp.drag;
      if (g && e.pointerId === g.id) {
        if (!g.on) { sp.vel = 0; const v = e.target.closest && e.target.closest(".fg-spin-v"); if (v && e.type === "pointerup") { const to = spinFront(v.dataset.k); if (to != null) sp.snapTo = to; } }
        if (performance.now() - g.t > 90) sp.vel = 0;
        sp.drag = null; st.classList.remove("is-drag");
      }
      sp.held = false; sp.resumeAt = performance.now() + (e.pointerType === "mouse" ? 300 : 2200); spinRun(); setTimeout(spinRun, e.pointerType === "mouse" ? 320 : 2250);
    };
    st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
    st.addEventListener("dragstart", (e) => { if (!e.target.closest || !e.target.closest(".fg-chip,[draggable=true]")) e.preventDefault(); });
    /* desktop: a vial dragged from the grid can be dropped straight into the case */
    st.addEventListener("dragover", (e) => { e.preventDefault(); st.classList.add("is-over"); });
    st.addEventListener("dragleave", () => st.classList.remove("is-over"));
    st.addEventListener("drop", (e) => { e.preventDefault(); st.classList.remove("is-over"); const k = e.dataTransfer && e.dataTransfer.getData("text/plain"); if (k) addKey(k); });
  }
  function drawSpin() {
    const st = $("#fg-spin"), ring = $("#fg-spin-ring"); if (!st || !ring) return;
    spinBind(st);
    /* one vial per product + size, in pick order */
    const keys = []; for (const [k, q] of draft) if (q > 0 && allowed(k)) keys.push(k);
    const prev = sp.keys, added = keys.filter((k) => !prev.includes(k)), gone = prev.filter((k) => !keys.includes(k));
    const bumped = keys.find((k) => prev.includes(k) && dq(k) > (sp.q && sp.q[k] || 0));
    const changed = added.length || gone.length || keys.join("|") !== prev.join("|");
    for (const k of gone) { const el = sp.els.get(k); if (el) el.remove(); sp.els.delete(k); }
    for (const k of added) {
      const el = document.createElement("div"); el.className = "fg-spin-v"; el.dataset.k = k;
      const im = spinSrc(k);
      el.innerHTML = '<span class="fg-spin-ph' + (im && im.crop ? " is-crop" : "") + '">' + (im ? `<img src="${esc(im.src)}" width="${im.w}" height="${im.h}" alt="" decoding="async" draggable="false">` : miniVial()) + '</span><em class="fg-spin-q" hidden></em>';
      const img = el.querySelector("img"); if (img && im && im.src !== im.full) img.addEventListener("error", () => { if (img.getAttribute("src") !== im.full) { img.src = im.full; img.width = 600; img.height = 750; el.firstChild.classList.add("is-crop"); } }, { once: true });
      if (prev.length || sp.n) { el.classList.add("is-new"); setTimeout(() => el.classList.remove("is-new"), 900); }
      ring.append(el); sp.els.set(k, el);
    }
    sp.keys = keys;
    sp.q = {}; for (const k of keys) sp.q[k] = dq(k);
    for (const k of keys) { const b = sp.els.get(k).querySelector(".fg-spin-q"), q = dq(k); b.hidden = q < 2; b.textContent = "×" + q; }
    const n = kitN(), units = keys.reduce((a, k) => a + dq(k), 0);
    st.classList.toggle("is-empty", !keys.length);
    st.classList.toggle("is-one", keys.length === 1);
    const cnt = $("#fg-spin-n");
    if (cnt) cnt.textContent = !units ? T2("Display case", "Estuche") : (es() ? units + (units === 1 ? " vial" : " viales") + (keys.length < units ? " · " + keys.length + (keys.length === 1 ? " tipo" : " tipos") : "") : units + (units === 1 ? " vial" : " vials") + (keys.length < units ? " · " + keys.length + (keys.length === 1 ? " kind" : " kinds") : ""));
    const hint = $("#fg-spin-hint");
    if (hint) { const touch = !(window.matchMedia && matchMedia("(hover: hover)").matches); hint.textContent = keys.length < 2 ? "" : (es() ? (touch ? "Desliza para girar" : "Arrastra para girar") : (touch ? "Swipe to spin" : "Drag to spin")); }
    if (changed) {
      sp.G = spinGeo(keys.length);
      const hot = added[added.length - 1] || bumped;
      if (hot && keys.length > 1) { const to = spinFront(hot); if (reduce()) { sp.rot = to; } else { sp.snapTo = to; sp.resumeAt = performance.now() + 1800; setTimeout(spinRun, 1820); } }
      if (!reduce() && prev.length) { clearTimeout(sp.mt); st.classList.add("is-morph"); sp.mt = setTimeout(() => st.classList.remove("is-morph"), 600); }
      sp.front = ""; 
    } else if (bumped && keys.length > 1) {
      const to = spinFront(bumped); if (reduce()) sp.rot = to; else { sp.snapTo = to; sp.resumeAt = performance.now() + 1800; setTimeout(spinRun, 1820); }
      const b = sp.els.get(bumped).querySelector(".fg-spin-q"); if (b && !reduce()) { b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop"); }
    }
    sp.n = n;
    spinPaint(); spinCap();
    spinRun();
  }

  /* ---------- actions ---------- */
  function addKey(k, slotEl) {
    if (!N || !k || !okStock(k)) return false;
    const have = dq(k);
    if (have >= cap(k)) { if (N.capMsg) N.capMsg(k); return false; }
    draft.set(k, have + 1); saveDraft(); lsSet(AKEY, null);
    if (!reduce()) buzz(10);
    paint({ dropped: countsForKit(k), slotEl, fromN: lastN });
    return true;
  }
  function remOne(k) {
    if (!draft.has(k)) return;
    const q = dq(k);
    if (q <= 1) draft.delete(k); else draft.set(k, q - 1);
    saveDraft(); paint({ fromN: lastN });
  }
  function clearKit() { draft.clear(); saveDraft(); lastSealed = 0; pinned = 0; paint(); }
  /* Tier card tap: pick the size, show the (locked) kit toward it, bring the case into view, pulse, short buzz. */
  function tapTier(s) {
    if (!SIZES.includes(s)) return;
    const n = kitN();
    pinned = s;
    if (n > s) flash = T2("This kit already has " + n + " vials, so it seals at " + stepOf(n) + ". Remove vials in the case to make it " + aAn(tierWord(s)) + " " + tierWord(s) + " kit.", "Este kit ya tiene " + n + " viales, así que se sella con " + stepOf(n) + ". Quita viales del estuche para que sea un kit " + tierWord(s) + ".");
    if (lsGet(AKEY) && !draft.size) lsSet(AKEY, null);
    paint({ skipGrid: true, keepFlash: true, fromN: n === s ? -1 : n });
    reveal();
    buzz(s >= 20 ? [14, 30, 14] : [12]);
  }
  function reveal() {
    const c = $("#fg-case"), w = $("#fg-tray-wrap");
    const el = c && !c.hidden ? c : w; if (!el) return;
    const hdr = document.querySelector(".nxh"); const hb = hdr ? Math.max(0, hdr.getBoundingClientRect().bottom) : 0;
    const dock = $("#fg-dock"); const db = dock && !dock.hidden ? dock.getBoundingClientRect().height : 0;
    const bn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nx-bn")) || 0;
    const r = el.getBoundingClientRect();
    const visible = r.top >= hb + 4 && r.top <= innerHeight * 0.45 && r.bottom <= innerHeight - db - bn;
    if (!visible) { const top = Math.max(0, r.top + scrollY - hb - 12); try { window.scrollTo({ top, behavior: reduce() ? "instant" : "smooth" }); } catch (e) { window.scrollTo(0, top); } }
    for (const x of [c && !c.hidden ? c : null, w]) { if (!x) continue; x.classList.remove("is-pulse"); void x.offsetWidth; x.classList.add("is-pulse"); setTimeout(() => x.classList.remove("is-pulse"), 900); }
  }
  function applyComplete() {
    const plan = completePlan();
    if (!plan.ok || !plan.need) return false;
    for (const [k, q] of plan.adds) draft.set(k, dq(k) + q);
    saveDraft(); lsSet(AKEY, null);
    paint({ fromN: lastN, dropped: true });
    return true;
  }
  function pulseLock() {
    const c = $("#fg-case"); if (!c) return;
    if (!reduce()) { c.classList.remove("is-nudge"); void c.offsetWidth; c.classList.add("is-nudge"); }
    try { c.scrollIntoView({ block: "center", behavior: reduce() ? "auto" : "smooth" }); } catch (e) {}
  }
  /* The only way a Forge kit reaches the cart. Sealed kits only; re-checks stock and caps against what is already in the cart. */
  function addKitToCart() {
    loadDraft();
    const n = kitN();
    if (!sealedUI(n)) { paint({ skipGrid: true }); pulseLock(); return false; }
    for (const [k, q] of draft) {
      if (!okStock(k)) { flash = T2(k + " is no longer in stock.", k + " ya no está en stock."); paint({ keepFlash: true }); return false; }
      const cur = N.picks.has(k) ? N.qty(k) : 0;
      if (cur + q > cap(k)) { flash = T2("Your cart already has " + cur + "× " + k + ". With this kit it would pass the limit of " + cap(k) + ". Adjust the cart or the kit first.", "Tu carrito ya tiene " + cur + "× " + k + ". Con este kit superaría el límite de " + cap(k) + ". Ajusta el carrito o el kit primero."); paint({ skipGrid: true, keepFlash: true }); return false; }
    }
    let rec = null; try { rec = JSON.parse(lsGet(N.fgk ? N.fgk.KEY : "novrix-forge-cart") || "null"); } catch (e) {}
    const items = rec && rec.items && typeof rec.items === "object" && !Array.isArray(rec.items) ? rec.items : {};
    for (const [k, q] of draft) {
      const cur = N.picks.has(k) ? N.qty(k) : 0;
      N.picks.set(k, stOf(k)); N.QTY[k] = cur + q;
      items[k] = (Math.floor(Number(items[k])) || 0) + q;
    }
    lsSet("novrix-forge-cart", JSON.stringify({ items, at: new Date().toISOString().slice(0, 10) }));
    lsSet(LKEY, JSON.stringify({ items: [...draft], n }));
    lsSet(AKEY, JSON.stringify({ tier: nameOf(n), n }));
    draft.clear(); saveDraft(); pinned = 0;
    N.savePicks(); if (N.draw) N.draw(); N.tray();
    lastSealed = 0; paint();
    const c = $("#fg-case"); if (c) { try { c.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    return true;
  }

  async function share(e) {
    if (!draft.size) return;
    const url = shareURL();
    const title = "THE FORGE · Novrix Labs";
    const text = T2("Build a Kit at Novrix Labs. Research use only.", "Arma tu kit en Novrix Labs. Solo para investigación.");
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
    } catch (x) { if (x && x.name === "AbortError") return; }
    const b = e && e.currentTarget ? e.currentTarget : $("#fg-share");
    try {
      await navigator.clipboard.writeText(url);
      if (b) { const t = b.textContent; b.textContent = T2("Link copied", "Enlace copiado"); setTimeout(() => { if (b.isConnected) b.textContent = t; }, 1800); }
    } catch (x) {
      prompt(T2("Copy this kit link:", "Copia este enlace del kit:"), url);
    }
  }
  function checkout() {
    const btn = document.getElementById("tray-order");
    if (btn) btn.click();
  }

  /* ---------- kit card (PNG, built on demand; no prices) ---------- */
  let card = null;
  function openCard() {
    const n = kitN();
    if (!isSealed(n)) { pulseLock(); return; }
    if (card) card.remove();
    card = document.createElement("div");
    card.className = "fg-card-ov"; card.id = "fg-card";
    card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.setAttribute("aria-labelledby", "fg-card-h");
    card.innerHTML = '<div class="fg-card"><div class="fg-card-top"><h3 id="fg-card-h"></h3><button type="button" class="fg-card-x" id="fg-card-x"></button></div>' +
      '<label class="fg-card-l" for="fg-card-name"></label><input id="fg-card-name" class="fg-card-in" type="text" maxlength="24" autocomplete="off" spellcheck="false">' +
      '<p class="fg-card-e" id="fg-card-e" role="status"></p><div class="fg-card-pv"><img id="fg-card-img" alt="" width="1080" height="1350"></div>' +
      '<p class="fg-card-n" id="fg-card-n"></p><div class="fg-card-a"><button type="button" class="fg-go" id="fg-card-share"></button><button type="button" id="fg-card-dl"></button></div></div>';
    document.body.append(card);
    $("#fg-card-h", card).textContent = T2("Name your kit", "Nombra tu kit");
    $("#fg-card-x", card).textContent = "×"; $("#fg-card-x", card).setAttribute("aria-label", T2("Close", "Cerrar"));
    $(".fg-card-l", card).textContent = T2("Kit name (optional, up to 24 characters)", "Nombre del kit (opcional, hasta 24 caracteres)");
    $("#fg-card-n", card).textContent = T2("No prices on the card. The name stays on this device and is never added to your order.", "La tarjeta no muestra precios. El nombre se queda en este dispositivo y nunca se agrega a tu pedido.");
    $("#fg-card-share", card).textContent = T2("Share card", "Compartir tarjeta");
    $("#fg-card-dl", card).textContent = T2("Download PNG", "Descargar PNG");
    const inp = $("#fg-card-name", card);
    inp.placeholder = dispName(n);
    inp.value = cleanName(lsGet(NKEY) || "");
    let t = 0;
    const redraw = () => { clearTimeout(t); t = setTimeout(() => renderCard(), 160); };
    inp.addEventListener("input", redraw);
    const close = () => { if (card) { card.remove(); card = null; } document.removeEventListener("keydown", onKey); const b = $("#fg-case-card"); if (b) b.focus(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    $("#fg-card-x", card).addEventListener("click", close);
    card.addEventListener("click", (e) => { if (e.target === card) close(); });
    $("#fg-card-share", card).addEventListener("click", () => shareCard(false));
    $("#fg-card-dl", card).addEventListener("click", () => shareCard(true));
    renderCard();
    setTimeout(() => inp.focus({ preventScroll: true }), 30);
  }
  function cardName() {
    const inp = card && $("#fg-card-name", card);
    const v = cleanName(inp ? inp.value : "");
    const err = card && $("#fg-card-e", card);
    if (v && !nameOk(v)) { if (err) err.textContent = T2("Please use a neutral name, like a nickname or a date.", "Usa un nombre neutral, como un apodo o una fecha."); return { name: "", bad: true }; }
    if (err) err.textContent = "";
    lsSet(NKEY, v || null);
    return { name: v, bad: false };
  }
  function cardLink() { const c = myCode(); return c ? "novrixlabs.shop/?ref=" + c : "novrixlabs.shop/#forge"; }
  let cardImg = null;
  const loadN = () => cardImg || (cardImg = new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = "assets/forge-n.webp"; }));
  /* Card fonts (subset woff2, ~48 KB total) load only when the card is opened. */
  let cardFonts = null;
  function loadCardFonts() {
    if (cardFonts) return cardFonts;
    const F = [["NxCardNeon", "card-monoton.woff2"], ["NxCardScript", "card-kaushan.woff2"], ["NxCardMono", "card-spacemono-b.woff2"]];
    cardFonts = Promise.all(F.map(([fam, file]) => { try { const f = new FontFace(fam, "url(assets/fonts/" + file + ")"); return f.load().then((x) => { document.fonts.add(x); }).catch(() => {}); } catch (e) { return Promise.resolve(); } }));
    return cardFonts;
  }
  const vialParts = (k) => { const e = catalog().byKey.get(k); const nm = e ? e.it.name.replace(/\s+blend$/i, "") : k.replace(/\s+\S+$/, ""); const dose = e ? String(e.d.dose).replace(/\s*vial$/i, "") : k.split(" ").pop(); return { nm, dose, lab: !!(e && N.coaList && N.coaList(e.d).length) }; };
  function rr2(x, X, Y, w, h, r) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); }
  function chamfer(x, X, Y, w, h, c) { x.beginPath(); x.moveTo(X + c, Y); x.lineTo(X + w - c, Y); x.lineTo(X + w, Y + c); x.lineTo(X + w, Y + h - c); x.lineTo(X + w - c, Y + h); x.lineTo(X + c, Y + h); x.lineTo(X, Y + h - c); x.lineTo(X, Y + c); x.closePath(); }
  function fitFont(x, text, fam, max, min, w) { let s = max; x.font = fam.replace("%", s); while (x.measureText(text).width > w && s > min) { s -= 2; x.font = fam.replace("%", s); } return s; }
  function clip(x, t, w) { if (x.measureText(t).width <= w) return t; while (t.length > 2 && x.measureText(t + "…").width > w) t = t.slice(0, -1); return t + "…"; }
  /* Kit spec card, after marketing's mockups: chrome NOVRIX wordmark, neon-framed panel, FORGE in neon, script kit name, chrome N, tier badge,
     sealed vials (rows) or the slot case (grid), share link, footer. Purple neon fill instead of a helix. No prices. Apex = gold. */
  async function drawCard() {
    const n = kitN(), gold = n >= 20, { name } = cardName();
    const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    try { await Promise.race([Promise.all([loadCardFonts(), document.fonts && document.fonts.ready]), new Promise((r) => setTimeout(r, 1500))]); } catch (e) {}
    const A = gold ? "#e6bc60" : "#c482ff", PK = gold ? "#ffecb4" : "#ee7dff", WH = "#f4f2fa", GR = gold ? "#c8b882" : "#beb8d2", DIM = "#968caf";
    const GLOW = gold ? "rgba(214,160,40,.9)" : "rgba(170,80,255,.9)";
    const MONO = '700 %px NxCardMono, ui-monospace, Menlo, Consolas, monospace', BODY = '650 %px Inter, Arial, sans-serif';
    const glowText = (t, X, Y, font, color, blur) => { x.save(); x.font = font; x.shadowColor = GLOW; x.shadowBlur = blur; x.fillStyle = color; x.fillText(t, X, Y); x.shadowBlur = blur / 2; x.fillText(t, X, Y); x.restore(); x.font = font; x.fillStyle = color; x.fillText(t, X, Y); };
    // background: deep black + purple (or gold) neon fill
    x.fillStyle = "#050308"; x.fillRect(0, 0, W, H);
    const blob = (X, Y, R, col) => { const g = x.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W, H); };
    const tint = gold ? [214, 160, 40] : [155, 70, 255];
    const rgba = (a) => "rgba(" + tint.join(",") + "," + a + ")";
    blob(W * 0.5, 110, 560, rgba(0.30)); blob(W + 40, H * 0.42, 520, rgba(0.42)); blob(-60, H * 0.62, 420, rgba(0.30)); blob(W * 0.5, H + 80, 640, rgba(0.32));
    x.save(); x.globalCompositeOperation = "lighter"; x.lineCap = "round";
    for (let i = 0; i < 9; i++) { const y0 = 230 + i * 120; x.strokeStyle = rgba(0.05 + (i % 3) * 0.02); x.lineWidth = 2 + (i % 2) * 2; x.beginPath(); x.moveTo(W - 230 + (i % 4) * 30, y0); x.quadraticCurveTo(W - 40, y0 + 60, W + 20, y0 + 150); x.stroke(); x.beginPath(); x.moveTo(20, y0 + 40); x.quadraticCurveTo(-30, y0 + 90, 70 - (i % 3) * 20, y0 + 180); x.stroke(); }
    x.restore();
    // chrome NOVRIX wordmark
    x.textAlign = "center"; x.textBaseline = "alphabetic";
    const ws = fitFont(x, "NOVRIX", "400 %px Michroma, Arial, sans-serif", 150, 80, 900);
    let g = x.createLinearGradient(0, 70, 0, 70 + ws); g.addColorStop(0, "#ffffff"); g.addColorStop(0.45, "#c9cad6"); g.addColorStop(0.55, "#7d7f90"); g.addColorStop(1, "#e6e7ee");
    x.save(); x.shadowColor = GLOW; x.shadowBlur = 34; x.fillStyle = g; x.fillText("NOVRIX", W / 2, 80 + ws * 0.86); x.restore();
    x.fillStyle = g; x.fillText("NOVRIX", W / 2, 80 + ws * 0.86);
    // neon-framed panel
    const PX = 62, PY = 262, PW = W - 124, PH = 913;
    x.save(); chamfer(x, PX, PY, PW, PH, 26); x.fillStyle = gold ? "rgba(12,8,2,.80)" : "rgba(6,3,12,.80)"; x.fill();
    x.shadowColor = GLOW; x.shadowBlur = 26; x.strokeStyle = A; x.lineWidth = 3; x.stroke(); x.shadowBlur = 0; x.strokeStyle = gold ? "rgba(255,236,180,.55)" : "rgba(238,200,255,.5)"; x.lineWidth = 1; x.stroke(); x.restore();
    const x0 = 106, xr = W - 106;
    x.textAlign = "left";
    x.font = MONO.replace("%", 22); x.fillStyle = A; x.fillText(es() ? "THE FORGE  ·  FICHA DEL KIT" : "THE FORGE  ·  KIT SPEC", x0, 312);
    glowText("FORGE", x0, 408, '400 84px NxCardNeon, Michroma, Arial, sans-serif', gold ? "#fff6dc" : "#fceeff", 22);
    // chrome N
    const img = await loadN();
    if (img) { x.save(); x.shadowColor = GLOW; x.shadowBlur = 38; x.drawImage(img, xr - 150, 300, 146, 170); x.restore(); }
    // kit name in script
    const title = name || dispName(n);
    const ts = fitFont(x, title, '400 %px NxCardScript, "Exo 2", Georgia, serif', 78, 40, xr - 190 - x0);
    glowText(title, x0, 500 + ts * 0.25, '400 ' + ts + 'px NxCardScript, "Exo 2", Georgia, serif', WH, 14);
    // tier badge + sealed count
    const tier = (n >= 20 ? "APEX" : ({ 5: "CORE", 10: "ELITE", 15: "TITAN" }[n] || "CORE"));
    x.font = MONO.replace("%", 22); const bw = x.measureText(tier).width + 36;
    rr2(x, x0, 556, bw, 44, 12); x.fillStyle = gold ? "#322208" : "#280a37"; x.fill(); x.strokeStyle = PK; x.lineWidth = 2; x.stroke();
    x.fillStyle = gold ? PK : WH; x.textBaseline = "middle"; x.fillText(tier, x0 + 18, 579);
    x.font = BODY.replace("%", 28); x.fillStyle = WH; x.fillText(es() ? n + " VIALES SELLADOS" : n + " VIALS SEALED", x0 + bw + 20, 579);
    x.textBaseline = "alphabetic";
    // vials
    const rows = [...draft].filter(([k]) => countsForKit(k) || true);
    let y = 650;
    if (rows.length <= 5) {
      x.font = MONO.replace("%", 18); x.fillStyle = A; x.fillText(es() ? "VIALES SELLADOS" : "SEALED VIALS", x0, y); y += 18;
      for (const [k, q] of rows) {
        const v = vialParts(k);
        rr2(x, x0, y, xr - x0, 58, 12); x.fillStyle = gold ? "rgba(40,28,6,.75)" : "rgba(36,12,52,.72)"; x.fill(); x.strokeStyle = gold ? "rgba(230,188,96,.45)" : "rgba(196,130,255,.42)"; x.lineWidth = 1.5; x.stroke();
        x.textBaseline = "middle";
        let labW = 0;
        if (v.lab) { x.font = MONO.replace("%", 15); const lt = es() ? "PROBADO EN LABORATORIO" : "LAB-TESTED"; labW = x.measureText(lt).width + 24; rr2(x, xr - 16 - labW, y + 15, labW, 28, 7); x.strokeStyle = PK; x.lineWidth = 1.5; x.stroke(); x.fillStyle = PK; x.fillText(lt, xr - 16 - labW + 12, y + 30); }
        const room = xr - x0 - 36 - (labW ? labW + 20 : 0);
        x.font = BODY.replace("%", 28); const qt = q > 1 ? q + "×  " : ""; const nm = clip(x, qt + v.nm, room * 0.7); x.fillStyle = WH; x.fillText(nm, x0 + 18, y + 30);
        const nw = x.measureText(nm).width; x.font = MONO.replace("%", 20); x.fillStyle = GR; x.fillText(clip(x, v.dose, room - nw - 16), x0 + 18 + nw + 16, y + 31);
        x.textBaseline = "alphabetic";
        y += 68;
      }
    } else {
      const keys = kitKeys(), show = keys.slice(0, 20), size = Math.min(20, Math.max(5, Math.ceil(keys.length / 5) * 5));
      x.font = MONO.replace("%", 18); x.fillStyle = A; x.fillText(es() ? size + " ESPACIOS" : size + " SLOTS", x0, y); y += 18;
      const cols = 5, gap = 10, sw = (xr - x0 - gap * (cols - 1)) / cols, sh = 72;
      for (let i = 0; i < size; i++) {
        const cx = x0 + (i % cols) * (sw + gap), cy = y + Math.floor(i / cols) * (sh + gap);
        rr2(x, cx, cy, sw, sh, 10); x.fillStyle = gold ? "rgba(40,28,6,.8)" : "rgba(36,12,52,.75)"; x.fill(); x.strokeStyle = gold ? "rgba(230,188,96,.55)" : "rgba(196,130,255,.5)"; x.lineWidth = 1.5; x.stroke();
        x.textAlign = "center";
        if (i === 19 && keys.length > 20) { x.font = BODY.replace("%", 24); x.fillStyle = gold ? PK : WH; x.fillText("+" + (keys.length - 19), cx + sw / 2, cy + 44); }
        else if (show[i]) { const v = vialParts(show[i]); x.font = BODY.replace("%", 20); x.fillStyle = gold ? PK : WH; x.fillText(clip(x, v.nm, sw - 14), cx + sw / 2, cy + 32); x.font = MONO.replace("%", 15); x.fillStyle = gold ? A : GR; x.fillText(clip(x, v.dose, sw - 14), cx + sw / 2, cy + 56); }
        x.textAlign = "left";
      }
      y += Math.ceil(size / cols) * (sh + gap) + 6;
    }
    // share link
    y = Math.max(y + 28, 1000);
    x.font = MONO.replace("%", 18); x.fillStyle = A; x.fillText(es() ? "COMPARTE ESTE KIT" : "SHARE THIS KIT", x0, y); y += 16;
    rr2(x, x0, y, xr - x0, 74, 14); x.fillStyle = gold ? "rgba(50,34,8,.85)" : "rgba(40,10,55,.85)"; x.fill(); x.strokeStyle = PK; x.lineWidth = 2; x.stroke();
    x.textAlign = "center"; x.textBaseline = "middle"; x.font = MONO.replace("%", 30); x.fillStyle = gold ? PK : WH; x.fillText(clip(x, cardLink(), xr - x0 - 40), W / 2, y + 38);
    x.textAlign = "left"; x.textBaseline = "alphabetic";
    x.font = MONO.replace("%", 15); x.fillStyle = DIM; x.fillText(es() ? "Esta tarjeta no muestra precios" : "No prices on this card", x0, y + 100);
    // footer bar
    rr2(x, 42, 1198, W - 84, 124, 14); x.fillStyle = "rgba(5,3,10,.92)"; x.fill(); x.strokeStyle = gold ? "rgba(230,188,96,.25)" : "rgba(196,130,255,.22)"; x.lineWidth = 1; x.stroke();
    x.font = "400 30px Michroma, Arial, sans-serif"; x.fillStyle = WH; x.fillText("NOVRIX LABS", 80, 1250);
    x.font = MONO.replace("%", 20); x.fillStyle = A; x.fillText("novrixlabs.shop", 82, 1290);
    x.textAlign = "right"; x.font = "500 22px Inter, Arial, sans-serif"; x.fillStyle = GR;
    x.fillText(es() ? "Novrix Labs · Solo investigación · 21+, EE. UU." : "Novrix Labs · Research use only · 21+, US", 1000, 1268);
    x.textAlign = "left";
    return c;
  }
  let lastBlob = null;
  async function renderCard() {
    if (!card) return;
    const c = await drawCard();
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    if (!card || !blob) return;
    lastBlob = blob;
    const im = $("#fg-card-img", card);
    if (im) { if (im.dataset.url) URL.revokeObjectURL(im.dataset.url); const u = URL.createObjectURL(blob); im.dataset.url = u; im.src = u; im.alt = T2("Kit card preview", "Vista previa de la tarjeta del kit"); }
  }
  async function shareCard(download) {
    if (!card) return;
    if (cardName().bad) return;
    await renderCard();
    const blob = lastBlob; if (!blob) return;
    const fname = "novrix-forge-kit.png";
    if (!download) {
      try {
        const file = new File([blob], fname, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) { await navigator.share({ files: [file], title: "THE FORGE · Novrix Labs", text: "https://" + cardLink() }); return; }
      } catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a"); const u = URL.createObjectURL(blob);
    a.href = u; a.download = fname; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  /* Lightweight ember canvas — runs only while the tab is visible. */
  function startEmbers() {
    const c = $("#fg-embers"); if (!c || reduce() || embers) return;
    const ctx = c.getContext("2d", { alpha: true });
    let w = 0, h = 0, dpr = 1, parts = [], raf, on = false;
    const resize = () => {
      const r = c.getBoundingClientRect();
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      w = Math.max(1, Math.floor(r.width * dpr));
      h = Math.max(1, Math.floor(r.height * dpr));
      c.width = w; c.height = h;
    };
    const spawn = (n, burst) => {
      for (let i = 0; i < n; i++) {
        parts.push({
          x: Math.random() * w, y: burst ? h * (0.4 + Math.random() * 0.3) : h + Math.random() * 20,
          vx: (Math.random() - 0.5) * (burst ? 1.6 : 0.25) * dpr,
          vy: -(0.25 + Math.random() * (burst ? 2.2 : 0.7)) * dpr,
          life: burst ? 40 + Math.random() * 30 : 80 + Math.random() * 80,
          age: 0, s: (0.7 + Math.random() * 1.6) * dpr,
          c: Math.random() < 0.25 ? "255,180,90" : "180,140,255"
        });
      }
      if (parts.length > 80) parts.splice(0, parts.length - 80);
    };
    const tick = () => {
      if (!on) return;
      ctx.clearRect(0, 0, w, h);
      if (parts.length < 36 && Math.random() < 0.35) spawn(1, false);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.age++; p.x += p.vx; p.y += p.vy; p.vy -= 0.004 * dpr;
        const a = Math.max(0, 1 - p.age / p.life);
        if (a <= 0 || p.y < -10) { parts.splice(i, 1); continue; }
        ctx.beginPath(); ctx.fillStyle = "rgba(" + p.c + "," + (a * 0.7) + ")";
        ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => { if (on) return; resize(); on = true; if (!parts.length) spawn(24, false); tick(); };
    const stop = () => { on = false; cancelAnimationFrame(raf); };
    const burst = () => { resize(); spawn(28, true); if (!on) start(); };
    addEventListener("resize", () => { if (on) resize(); }, { passive: true });
    embers = { start, stop, burst };
  }


  /* ---------- How the Forge works (first-open guide) ---------- */
  const HKEY = "novrix-forge-howto";
  let howOpener = null, howTimer = 0, gateWatch = null;
  const howSeen = () => lsGet(HKEY) === "1";
  const markHow = () => lsSet(HKEY, "1");
  const howEls = () => ({ scrim: $("#fg-how-scrim"), how: $("#fg-how"), box: $("#fg-how-in"), x: $("#fg-how-x") });
  const howOpen = () => { const el = $("#fg-how"); return !!(el && !el.hidden); };
  function howFocusables() {
    const { how } = howEls();
    if (!how || how.hidden) return [];
    return $$("button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex=\"-1\"])", how).filter((el) => el.getClientRects().length);
  }
  function kitLadder() {
    const sub = Math.max(1, (kitTotals() && kitTotals().sub) || 1);
    return SIZES.map((s) => ({ n: s, name: tierWord(s), pct: pctAt(s, sub) }));
  }
  const ico = (k) => {
    const svgs = {
      tap: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10 3.4h4v2.2h-4z" fill="currentColor" opacity=".85"/><circle cx="17.5" cy="16.5" r="3.1" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M17.5 15v3M16 16.5h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
      mix: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="6" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="9.5" y="7" width="6" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="16" y="4" width="5.5" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
      total: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 12h7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="16.5" cy="12" r="1.6" fill="currentColor"/></svg>',
      seal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8h10v11H7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9.5 14l2 2 3.5-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };
    return svgs[k] || "";
  };
  function drawHow() {
    const { how, box, x } = howEls();
    if (!how || !box) return;
    if (x) x.setAttribute("aria-label", T2("Close", "Cerrar"));
    const ladder = kitLadder();
    const steps = [
      { ico: "tap", en: "Tap a product, pick a size, and add it to your kit.", es: "Toca un producto, elige un tamaño y agrégalo a tu kit." },
      { ico: "mix", en: "Mix any vials. More vials means a bigger discount.", es: "Combina los viales que quieras. Más viales, mayor descuento." },
      { ico: "total", en: "Watch your kit total at the bottom. It shows how many more vials unlock the next tier.", es: "Mira el total de tu kit en la parte de abajo. Ahí verás cuántos viales más desbloquean el siguiente nivel." },
      { ico: "seal", en: "Seal your kit to send it to the cart, then check out as usual.", es: "Sella tu kit para enviarlo al carrito y paga como siempre." }
    ];
    box.replaceChildren();
    const h = document.createElement("h3"); h.id = "fg-how-t"; h.className = "fg-how-t";
    h.textContent = T2("How the Forge works", "Cómo funciona The Forge");
    const ol = document.createElement("ol"); ol.id = "fg-how-steps"; ol.className = "fg-how-steps";
    steps.forEach((s, i) => {
      const li = document.createElement("li");
      const ic = document.createElement("span"); ic.className = "fg-how-ico";
      const num = document.createElement("b"); num.setAttribute("aria-hidden", "true"); num.textContent = String(i + 1);
      ic.innerHTML = ico(s.ico); ic.prepend(num);
      const body = document.createElement("div");
      const p = document.createElement("p"); p.textContent = T2(s.en, s.es);
      body.append(p);
      if (i === 1) {
        const ul = document.createElement("ul"); ul.className = "fg-how-tiers"; ul.setAttribute("aria-label", T2("Kit discount tiers", "Niveles de descuento del kit"));
        for (const t of ladder) {
          const row = document.createElement("li");
          const name = document.createElement("b"); name.textContent = t.name;
          const vials = document.createElement("span"); vials.textContent = t.n + T2(" vials", " viales");
          const pct = document.createElement("em"); pct.textContent = t.pct ? (t.pct + T2("% off", "% desc.")) : T2("—", "—");
          row.append(name, vials, pct); ul.append(row);
        }
        body.append(ul);
      }
      li.append(ic, body); ol.append(li);
    });
    const notes = document.createElement("div"); notes.className = "fg-how-notes";
    if (ssNoteOn()) {
      const ss = document.createElement("p");
      ss.textContent = T2("SS-31 50mg counts toward your kit size but gets no kit discount.", "SS-31 50mg cuenta para el tamaño de tu kit, pero no recibe descuento de kit.");
      notes.append(ss);
      const vip = document.createElement("p");
      vip.textContent = T2("VIPs also get 5% off regular prices.", "Los VIP también obtienen 5% de descuento sobre los precios regulares.");
      notes.append(vip);
    }
    const go = document.createElement("button"); go.type = "button"; go.className = "fg-go fg-how-go"; go.id = "fg-how-go";
    go.textContent = T2("Got it, start building", "Entendido, empezar");
    go.addEventListener("click", () => closeHow());
    box.append(h, ol, notes, go);
  }
  function openHow(opts) {
    if (gateUp()) return false;
    if (intro.state.playing || (intro.state.el && !intro.state.done)) return false;
    if (document.body.dataset.nxv !== "forge") return false;
    closePop(true);
    drawHow();
    const { scrim, how, x } = howEls();
    if (!how) return false;
    if (howTimer) { clearTimeout(howTimer); howTimer = 0; }
    howOpener = (opts && opts.from && opts.from.isConnected) ? opts.from : document.activeElement;
    scrim.hidden = false; how.hidden = false;
    document.body.classList.add("fg-how-on");
    void how.offsetWidth;
    scrim.classList.add("on"); how.classList.add("on");
    const go = $("#fg-how-go", how);
    setTimeout(() => { try { (go || x).focus({ preventScroll: true }); } catch (e) {} }, 40);
    return true;
  }
  function closeHow(instant, opts) {
    const { scrim, how } = howEls();
    if (!how || (how.hidden && !document.body.classList.contains("fg-how-on"))) return;
    if (!opts || opts.remember !== false) markHow();
    const opener = howOpener;
    const finish = () => {
      how.hidden = true; if (scrim) scrim.hidden = true;
      how.classList.remove("on"); if (scrim) scrim.classList.remove("on");
      document.body.classList.remove("fg-how-on");
      howOpener = null;
      if (opener && opener.isConnected) try { opener.focus({ preventScroll: true }); } catch (e) {}
    };
    how.classList.remove("on"); if (scrim) scrim.classList.remove("on");
    if (instant || reduce()) { if (howTimer) { clearTimeout(howTimer); howTimer = 0; } finish(); return; }
    if (howTimer) clearTimeout(howTimer);
    howTimer = setTimeout(finish, 220);
  }
  function skipAutoHow() { return !!(window.__FG_SKIP_INTRO || window.__FG_SKIP_HOWTO); }
  function watchGateForHow() {
    const g = document.getElementById("gate");
    if (!g || gateWatch) return;
    gateWatch = new MutationObserver(() => {
      if (gateUp()) return;
      if (gateWatch) { gateWatch.disconnect(); gateWatch = null; }
      queueHowto();
    });
    gateWatch.observe(g, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
  }
  function queueHowto() {
    if (skipAutoHow() || howSeen() || howOpen()) return;
    if (gateUp()) { watchGateForHow(); return; }
    if (intro.state.playing || (intro.state.el && !intro.state.done)) return;
    if (document.body.dataset.nxv !== "forge") return;
    const go = () => { if (!skipAutoHow() && !howSeen() && !howOpen() && !gateUp() && document.body.dataset.nxv === "forge") openHow({ auto: true }); };
    if (reduce()) requestAnimationFrame(go);
    else setTimeout(go, 120);
  }

  function bind() {
    $("#fg-search").addEventListener("input", (e) => { search = e.target.value; drawGrid(); });
    $("#fg-share").addEventListener("click", share);
    $("#fg-add").addEventListener("click", () => addKitToCart());
    $("#fg-clear").addEventListener("click", clearKit);
    $("#fg-dock-go").addEventListener("click", () => {
      const n = kitN();
      if (!draft.size && lsGet(AKEY)) return checkout();
      if (sealedUI(n)) return addKitToCart();
      if (aimed(n) || !n) { pulseLock(); return; }
      const g = $("#fg-search"); if (g) g.scrollIntoView({ block: "start", behavior: reduce() ? "auto" : "smooth" });
    });
    $("#fg-tray-wrap").addEventListener("dragover", (e) => e.preventDefault());
    $("#fg-tray-wrap").addEventListener("drop", (e) => { e.preventDefault(); const k = e.dataTransfer.getData("text/plain"); if (k) addKey(k); });
    const { scrim, pop, x } = popEls();
    if (x) x.addEventListener("click", () => closePop());
    if (scrim) scrim.addEventListener("click", () => closePop());
    const howL = $("#fg-how-link");
    if (howL) howL.addEventListener("click", () => openHow({ from: howL }));
    const hs = howEls();
    if (hs.x) hs.x.addEventListener("click", () => closeHow());
    if (hs.scrim) hs.scrim.addEventListener("click", () => closeHow());
    document.addEventListener("keydown", (e) => {
      if (howOpen()) {
        if (e.key === "Escape") { e.preventDefault(); closeHow(); return; }
        if (e.key === "Tab") {
          const f = howFocusables(); if (!f.length) return;
          const a = f[0], z = f[f.length - 1];
          if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
          else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        }
        return;
      }
      if (popOpen()) {
        if (e.key === "Escape") { e.preventDefault(); closePop(); return; }
        if (e.key === "Tab") {
          const f = popFocusables(); if (!f.length) return;
          const a = f[0], z = f[f.length - 1];
          if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
          else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
        }
        return;
      }
      if (e.key === "Escape" && intro.state.playing) skipIntro();
    });
    if (N.hookTray) N.hookTray(() => { if (document.body.dataset.nxv === "forge") paint({ skipGrid: true }); });
    /* Back/forward cache, other tabs, or edits to storage: always re-read and re-validate the draft. */
    addEventListener("pageshow", (e) => { if (e.persisted) { loadDraft(); paint(); } });
    addEventListener("storage", (e) => { if (!e.key || e.key === DKEY || e.key === AKEY || e.key === "novrix-qty" || e.key === "novrix-picks") { loadDraft(); paint(); } });
  }

  function vis(on) {
    if (on) { if (embers) embers.start(); }
    if (on && booted) spinRun();
    else { if (embers) embers.stop(); closePop(true); if (howOpen()) closeHow(true, { remember: false }); }
    document.body.classList.toggle("fg-dock-on", !!(on && booted && (draft.size || lsGet(AKEY))));
  }

  /* THE FORGE opening. Plays every time the tab opens: the full cinematic once per session (~2.3s), a short version
     after (~0.9s), and a still frame that fades with prefers-reduced-motion. Overlay only: the builder is painted
     underneath, nothing moves or locks scroll. Tap, click, Esc or Skip ends it at once. */
  const INTRO_KEY = "novrix-forge-intro";
  const INTRO_MS = { full: 2320, short: 900, reduced: 640 };
  const intro = { state: { playing: false, done: true, timers: [], raf: 0, el: null } };
  const introSeen = () => { try { return sessionStorage.getItem(INTRO_KEY) === "1"; } catch (e) { return false; } };
  const markIntroSeen = () => { try { sessionStorage.setItem(INTRO_KEY, "1"); } catch (e) {} };
  const dropPre = () => { const p = document.getElementById("fg-pre"); if (p && p.parentNode) p.parentNode.removeChild(p); };
  const gateUp = () => { const g = document.getElementById("gate"); if (!g || g.hidden) return false; const r = g.getBoundingClientRect(); return r.height > 0 && getComputedStyle(g).display !== "none"; };
  function clearIntroTimers() {
    intro.state.timers.forEach((id) => clearTimeout(id));
    intro.state.timers = [];
    if (intro.state.raf) { cancelAnimationFrame(intro.state.raf); intro.state.raf = 0; }
  }
  function rise() { root.classList.remove("fg-await-intro"); root.classList.add("fg-rise"); }
  function endIntro(instant) {
    clearIntroTimers();
    intro.state.playing = false;
    intro.state.done = true;
    markIntroSeen();
    dropPre();
    const el = intro.state.el;
    const finish = () => {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      if (intro.state.el === el) intro.state.el = null;
      rise();
      document.body.classList.remove("fg-intro-on");
      queueHowto();
    };
    if (!el || !instant || reduce()) { finish(); return; }
    rise();
    el.classList.add("is-out");
    intro.state.timers.push(setTimeout(finish, 170));
  }
  function skipIntro() { if (intro.state.playing || (intro.state.el && !intro.state.done)) endIntro(true); }
  /* Molten sparks for the opening: streaks with gravity, additive glow, hot white -> orange -> purple as they cool. */
  function introSparks(canvas, bursts, ms) {
    if (!canvas || reduce() || !canvas.getContext) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    const w = canvas.width = Math.max(1, Math.floor(r.width * dpr));
    const h = canvas.height = Math.max(1, Math.floor(r.height * dpr));
    const u = Math.min(w, h) / 420;
    const parts = [];
    const emit = (b) => {
      for (let i = 0; i < b.n; i++) {
        let x, y, vx, vy;
        if (b.kind === "point") {
          const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 7) * u;
          x = w / 2; y = h * b.y; vx = Math.cos(a) * sp; vy = Math.sin(a) * sp - 1.5 * u;
        } else {
          const up = Math.random() < 0.55 ? -1 : 1, sp = b.slow ? (0.4 + Math.random() * 1.6) : (2 + Math.random() * 9);
          x = w * (0.04 + Math.random() * 0.92); y = h / 2 + (Math.random() - 0.5) * 4 * dpr;
          vx = (Math.random() - 0.5) * (b.slow ? 1.4 : 7) * u; vy = up * sp * u;
        }
        parts.push({ x, y, vx, vy, age: 0, life: (b.slow ? 40 : 22) + Math.random() * 30, s: (0.8 + Math.random() * 1.9) * dpr });
      }
    };
    const plan = bursts.slice().sort((a, b) => a.at - b.at);
    let bi = 0;
    const t0 = performance.now();
    let last = t0;
    const tick = (now) => {
      if (!intro.state.playing) { ctx.clearRect(0, 0, w, h); return; }
      const t = now - t0;
      while (bi < plan.length && plan[bi].at <= t) emit(plan[bi++]);
      const dt = Math.min(3, Math.max(0.5, (now - last) / 16.7));
      last = now;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1 || p.y > h + 20) { parts.splice(i, 1); continue; }
        const px = p.x, py = p.y;
        p.vy += 0.16 * u * dt; p.vx *= Math.pow(0.985, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        const a = 1 - k;
        const c = k < 0.25 ? "255,244,214" : k < 0.6 ? "255,166,72" : "176,124,255";
        ctx.strokeStyle = "rgba(" + c + "," + (a * 0.95).toFixed(3) + ")";
        ctx.lineWidth = p.s;
        ctx.beginPath(); ctx.moveTo(px - p.vx * 1.1, py - p.vy * 1.1); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      if (t < ms || parts.length) intro.state.raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    };
    intro.state.raf = requestAnimationFrame(tick);
  }
  function helixSVG() {
    let a = "", b = "", g = "";
    for (let i = 0; i <= 72; i++) {
      const x = (i * 1000 / 72).toFixed(1), ph = (i / 72) * Math.PI * 7;
      const y1 = (50 + 34 * Math.sin(ph)).toFixed(1), y2 = (50 - 34 * Math.sin(ph)).toFixed(1);
      a += (i ? "L" : "M") + x + " " + y1; b += (i ? "L" : "M") + x + " " + y2;
      if (i % 3 === 0) g += "M" + x + " " + y1 + "L" + x + " " + y2;
    }
    return '<svg class="fg-in-helix" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
      '<path class="hr" pathLength="1" d="' + g + '"/><path class="h1" pathLength="1" d="' + a + '"/><path class="h2" pathLength="1" d="' + b + '"/></svg>';
  }
  function playIntro() {
    if (intro.state.el) endIntro(true);
    if (window.__FG_SKIP_INTRO || gateUp()) {
      dropPre(); rise(); intro.state.done = true;
      if (gateUp()) watchGateForHow();
      else queueHowto();
      return;
    }
    let hash = "";
    try { hash = decodeURIComponent((location.hash || "").slice(1)); } catch (e) { hash = (location.hash || "").slice(1); }
    const mode = reduce() ? "reduced" : (introSeen() || hash.startsWith("forge=")) ? "short" : "full";
    const title = es() ? "LA FORJA" : "THE FORGE";
    const tag = es() ? "Arma tu kit" : "Build a kit";
    const letters = [...title].map((ch, i) => '<span style="--i:' + i + '">' + (ch === " " ? "&nbsp;" : esc(ch)) + "</span>").join("");
    const tiers = [["Core", 5], ["Elite", 10], ["Titan", 15], ["Apex", 20]].map(([n, v]) => "<li>" + n + "<b>" + v + "</b></li>").join("");
    const el = document.createElement("div");
    el.id = "fg-intro";
    el.className = "fg-intro is-" + mode;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", title);
    el.innerHTML = '<div class="fg-in-bg"></div><div class="fg-in-rig">' +
      '<div class="fg-in-plate fg-in-plate-t"><i class="fg-in-edge"></i></div><div class="fg-in-plate fg-in-plate-b"><i class="fg-in-edge"></i></div>' +
      '<div class="fg-in-seam"></div>' + helixSVG() + '<div class="fg-in-flash"></div>' +
      '<div class="fg-in-stage"><div class="fg-in-mark"><i class="fg-in-halo"></i><i class="fg-in-shock"></i>' +
      '<img src="assets/n-chrome.webp" width="320" height="420" alt="" decoding="async"><i class="fg-in-sweep"></i></div>' +
      '<div class="fg-in-title" aria-hidden="true">' + letters + '</div><p class="fg-in-tag">' + esc(tag) + '</p>' +
      '<ul class="fg-in-tiers" aria-hidden="true">' + tiers + '</ul></div></div>' +
      '<canvas class="fg-in-sparks" aria-hidden="true"></canvas>' +
      '<button type="button" class="fg-in-skip" id="fg-in-skip">' + (es() ? "Saltar" : "Skip") + '</button>';
    document.body.append(el);
    dropPre();
    document.body.classList.add("fg-intro-on");
    intro.state.el = el;
    intro.state.playing = true;
    intro.state.done = false;
    const onSkip = (e) => { if (e.cancelable) e.preventDefault(); endIntro(true); };
    el.addEventListener("click", onSkip);
    el.addEventListener("touchstart", onSkip, { passive: false });
    el.addEventListener("wheel", (e) => e.preventDefault(), { passive: false });
    $("#fg-in-skip", el).addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); endIntro(true); });
    root.classList.remove("fg-rise");
    root.classList.add("fg-await-intro");
    if (mode === "reduced") {
      rise();
      requestAnimationFrame(() => el.classList.add("is-go"));
      intro.state.timers.push(setTimeout(() => endIntro(false), INTRO_MS.reduced));
      return;
    }
    const full = mode === "full";
    introSparks($(".fg-in-sparks", el), full
      ? [{ at: 40, n: 36, kind: "seam", slow: true }, { at: 470, n: 120, kind: "seam" }, { at: 930, n: 70, kind: "point", y: 0.5 }, { at: 1810, n: 90, kind: "seam" }]
      : [{ at: 200, n: 40, kind: "point", y: 0.5 }, { at: 470, n: 60, kind: "seam" }], full ? 1900 : 560);
    if (full) {
      intro.state.timers.push(setTimeout(() => buzz([22, 30, 14]), 470));
      intro.state.timers.push(setTimeout(() => buzz([14]), 930));
    } else buzz([10]);
    intro.state.timers.push(setTimeout(rise, full ? 1840 : 500));
    intro.state.timers.push(setTimeout(() => endIntro(false), INTRO_MS[mode]));
  }

  function runSparks(canvas, ms, o) {
    if (!canvas || reduce()) return;
    const S = (o && o.state) || intro.state, alive = (o && o.alive) || (() => intro.state.playing), edge = !!(o && o.edge), gold = !!(o && o.gold);
    const ctx = canvas.getContext("2d", { alpha: true });
    const fit = () => {
      const dpr = Math.min(1.25, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(r.width * dpr));
      canvas.height = Math.max(1, Math.floor(r.height * dpr));
      return dpr;
    };
    const dpr = fit();
    const w = canvas.width, h = canvas.height, cy = h / 2;
    const parts = [];
    for (let i = 0; i < 64; i++) {
      const up = Math.random() < 0.5 ? -1 : 1;
      const top = Math.random() < 0.5;
      parts.push({
        x: w * (0.08 + Math.random() * 0.84),
        y: edge ? (top ? 2 * dpr : h - 2 * dpr) : cy + (Math.random() - 0.5) * 6 * dpr,
        vx: (Math.random() - 0.5) * 1.8 * dpr,
        vy: (edge ? (top ? 1 : -1) : up) * (0.8 + Math.random() * 3.4) * dpr,
        life: 18 + Math.random() * 22,
        age: 0,
        s: (0.6 + Math.random() * 1.8) * dpr,
        c: gold ? (Math.random() < 0.5 ? "255,214,120" : "255,236,180") : (Math.random() < 0.4 ? "255,180,90" : "200,160,255")
      });
    }
    const t0 = performance.now();
    const tick = (now) => {
      if (!alive()) return;
      ctx.clearRect(0, 0, w, h);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]; p.age++; p.x += p.vx; p.y += p.vy; p.vy += 0.03 * dpr;
        const a = Math.max(0, 1 - p.age / p.life);
        if (a <= 0) { parts.splice(i, 1); continue; }
        ctx.beginPath(); ctx.fillStyle = "rgba(" + p.c + "," + (a * 0.85) + ")";
        ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2); ctx.fill();
      }
      if (now - t0 < ms && parts.length) S.raf = requestAnimationFrame(tick); else ctx.clearRect(0, 0, w, h);
    };
    S.raf = requestAnimationFrame(tick);
  }
  function boot() {
    if (booted) { loadDraft(); paint(); vis(document.body.dataset.nxv === "forge"); return; }
    if (!N) return;
    loadDraft();
    shell();
    bind();
    booted = true;
    lastN = kitN();
    lastSealed = isSealed(lastN) ? lastN : 0;
    target = Math.min(20, stepOf(lastN) || STEP);
    paint();
    startEmbers();
    vis(document.body.dataset.nxv === "forge");
    window.__FG.booted = true;
    playIntro();
    const refit = () => { const box = $("#fg-tray"); if (box) fitLabs(box); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit).catch(() => {});
    addEventListener("resize", refit, { passive: true });
  }

  window.__FG = {
    booted: false,
    ready: () => { boot(); return true; },
    kitN, progressText: () => progressCopy(kitN()), unlockText: () => unlockCopy(kitN()),
    sizes: SIZES, names: NAMES, money,
    pctAt, shareURL, addKey, remOne, clearKit, paint, boot,
    draft: () => [...draft], kitTotals, needOf, isSealed, addKitToCart, completePlan, applyComplete,
    presets: () => presets().map((p) => ({ id: p.id, name: p.name, items: [...p.m] })),
    popular: () => popular().map((p) => ({ id: p.id, name: p.name, items: [...p.m] })),
    lastKit: () => { const l = lastKit(); return l ? { items: [...l.m], dropped: l.dropped } : null; },
    openCard, nameOk, cleanName, drawCard, openProd, closePop, popOpen, rangeText, rangeOf, recOf, qtyOf: (k) => dq(k), addKeys, setDraftQty,
    isExcluded: (k) => ssNoteOn() && SS(k),
    ssNoteOn, etYmd, countsForKit,
    targetOf: () => target,
    setTarget: (s) => { if (SIZES.includes(s)) { pinned = s; paint(); } },
    tapTier, pinnedOf: () => pinned, goalOf: () => goalOf(kitN()),
    spin: () => ({ keys: [...sp.keys], rot: sp.rot, paused: spinPaused(), front: sp.front, running: !!sp.raf }),
    introPlaying: () => intro.state.playing,
    introDone: () => intro.state.done && !intro.state.el,
    skipIntro,
    openHowto: (from) => openHow({ from }),
    closeHowto: (instant, opts) => closeHow(instant, opts),
    howtoOpen: howOpen,
    howtoSeen: howSeen,
    sugOpen: () => sugOpen,
    setSugOpen: (v) => { sugOpen = !!v; drawStart(); }
  };

  /* Replay the opening each time the tab is opened again (short after the first one this session). */
  let wasOn = document.body.dataset.nxv === "forge";
  const mo = new MutationObserver(() => {
    const on = document.body.dataset.nxv === "forge";
    if (on) { const again = booted && !wasOn; boot(); if (again) playIntro(); }
    else if (intro.state.el) endIntro(true);
    wasOn = on;
    vis(on);
  });
  mo.observe(document.body, { attributes: true, attributeFilter: ["data-nxv"] });
  if (document.body.dataset.nxv === "forge") boot();

  document.addEventListener("visibilitychange", () => {
    vis(document.visibilityState === "visible" && document.body.dataset.nxv === "forge");
  });
  new MutationObserver(() => { if (booted) paint(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
})();
