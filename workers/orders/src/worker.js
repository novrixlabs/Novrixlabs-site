// novrix-orders: order intake + client error log for novrixlabs.shop (workers.dev only for now).
// It stores orders in D1, blocks duplicates, rate-limits per IP, and forwards new orders to the back office
// through a signed webhook when BOH_WEBHOOK_URL + BOH_WEBHOOK_SECRET are set. It never sends email.
import { usAddr, foreignAddr } from "./us.js";

export const VERSION = "1.0.0";
const ORDER_MAX_BYTES = 64 * 1024, ERR_MAX_BYTES = 8 * 1024;
export const DUP_WINDOW_MS = 10 * 60 * 1000;
const DEF_ORIGINS = "https://novrixlabs.shop,https://www.novrixlabs.shop,https://novrix-site-preview.novrixlabs.workers.dev";
const DEF_LIVE = "https://novrixlabs.shop,https://www.novrixlabs.shop";
const RL = { orders: [8, 600], errors: [40, 600], admin: [30, 600] }; // [requests, window seconds] per IP
export const RETRY_MIN = [1, 5, 15, 60, 180, 360, 720, 1440]; // forward retry delays (minutes) after attempt 1..8
const PAYCODE_RE = /^[A-HJ-NP-Z2-9]{4}$/, ORDERNO_RE = /^NVL-\d{2}-\d{2,3}$/, EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MODES = new Set(["ship", "std", "pickup"]);
// Excluded products (hard rule). Item names only. Testagen is fine. Any IU dose except HCG.
const EXCLUDED_RE = /testosterone|\btest\s?(cyp|enanthate|prop|e|c)\b|nvleq|anavar|havoc|trenbolone|\btren\b|nandrolone|boldenone|oxandrolone|masteron|primobolan|semaglutide|cockbomb|\bhgh\b|somatropin|191\s?aa|\bnvl-?h\b|j2941|\bhulk\b|nightfall/i;
const IU_RE = /\d\s*iu\b/i;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newRef = () => "NXW-" + [...crypto.getRandomValues(new Uint8Array(8))].map((x) => B32[x & 31]).join("");
const list = (s, d) => String(s || d).split(",").map((x) => x.trim().replace(/\/$/, "")).filter(Boolean);

function cors(origin, env) {
  if (!origin || !list(env.ALLOWED_ORIGINS, DEF_ORIGINS).includes(origin)) return null;
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra } });

async function ipHash(req, env) { const ip = req.headers.get("CF-Connecting-IP") || "0.0.0.0"; return (await sha256((env.IP_SALT || "novrix-orders") + "|" + ip)).slice(0, 24); }
async function limited(env, kind, ih, now) {
  const [lim, win] = RL[kind]; const w = Math.floor(now / 1000 / win);
  const r = await env.DB.prepare("INSERT INTO rl (k, n, exp) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n")
    .bind(kind + ":" + ih + ":" + w, (w + 1) * win * 1000).first();
  return r && r.n > lim ? (w + 1) * win - Math.floor(now / 1000) : 0;
}

const str = (v, max) => typeof v === "string" && v.length <= max;
const num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e6;
// Server-side validation. Returns { errors: [field...], clean } with no customer data in the error list.
export function validateOrder(o) {
  const e = [];
  if (!o || typeof o !== "object" || Array.isArray(o)) return { errors: ["body"] };
  if (o.kind !== "order_notice") e.push("kind");
  if (!str(o.subject, 300) || !/^New Novrix order/.test(o.subject)) e.push("subject");
  if (!str(o.text, 20000)) e.push("text");
  else { for (const k of ["NOVRIX ORDER", "\nName: ", "\nPhone: ", "\nDelivery: ", "\nPayment code: ", "\nItems:", "\nShipping: ", "\nOrder total: "]) if (!o.text.includes(k)) { e.push("text." + k.trim().replace(/:$/, "").toLowerCase().replace(/\s+/g, "_")); } }
  if (!str(o.payCode, 4) || !PAYCODE_RE.test(o.payCode)) e.push("payCode");
  else if (str(o.text, 20000) && !o.text.includes("\nPayment code: " + o.payCode)) e.push("payCode.text");
  if (o.orderNumber != null && (!str(o.orderNumber, 12) || !ORDERNO_RE.test(o.orderNumber))) e.push("orderNumber");
  const c = o.customer;
  if (!c || typeof c !== "object") e.push("customer");
  else {
    const mode = c.deliveryMode;
    if (!MODES.has(mode)) e.push("customer.deliveryMode");
    if (!str(c.delivery, 60) || !c.delivery) e.push("customer.delivery");
    if (!str(c.name, 120) || c.name.trim().split(/\s+/).filter(Boolean).length < 2) e.push("customer.name");
    if (!str(c.phone, 40) || c.phone.replace(/\D/g, "").length < 10) e.push("customer.phone");
    const em = typeof c.email === "string" ? c.email.trim() : "";
    if (mode === "pickup") { if (em && (em.length > 200 || !EMAIL_RE.test(em))) e.push("customer.email"); }
    else {
      if (!em || em.length > 200 || !EMAIL_RE.test(em)) e.push("customer.email"); // email required for shipped orders
      if (!str(c.address, 400) || !usAddr(c.address) || foreignAddr(c.address)) e.push("customer.address"); // US only
    }
    if (c.ruoConfirmed !== true) e.push("customer.ruoConfirmed");
    for (const k of ["notes", "foundUs", "referredBy", "pickup", "standingOrderDays"]) if (c[k] != null && !str(c[k], k === "notes" ? 2000 : 200)) e.push("customer." + k);
    if (c.optIn != null && typeof c.optIn !== "boolean") e.push("customer.optIn");
  }
  if (!Array.isArray(o.items) || !o.items.length || o.items.length > 60) e.push("items");
  else o.items.forEach((it, i) => {
    if (!it || !str(it.name, 80) || !it.name.trim()) return e.push("items." + i + ".name");
    if (EXCLUDED_RE.test(it.name) || (IU_RE.test(it.name) && !/\bhcg\b/i.test(it.name))) e.push("items." + i + ".excluded");
    if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 500) e.push("items." + i + ".qty");
    if (!num(it.unitPrice) || !num(it.lineTotal)) e.push("items." + i + ".price");
  });
  const t = o.totals;
  if (!t || typeof t !== "object" || !num(t.orderTotal) || !num(t.subtotal) || !num(t.shipping)) e.push("totals");
  const p = o.payment;
  if (!p || typeof p !== "object" || !str(p.method, 40) || !num(p.amountDue)) e.push("payment");
  return { errors: e };
}

export function dedupeMaterial(o) {
  const cart = o.items.map((it) => [String(it.name).trim().toLowerCase(), it.qty]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));
  const c = o.customer;
  return JSON.stringify({ cart, email: String(c.email || "").trim().toLowerCase(), phone: String(c.phone || "").replace(/\D/g, "").slice(-10), mode: c.deliveryMode });
}

async function readBody(req, max) {
  const len = +(req.headers.get("Content-Length") || 0); if (len > max) return { tooBig: true };
  const buf = await req.arrayBuffer(); if (buf.byteLength > max) return { tooBig: true };
  try { return { raw: new TextDecoder().decode(buf), obj: JSON.parse(new TextDecoder().decode(buf)) }; } catch (e) { return { bad: true }; }
}

async function handleOrder(req, env, ctx, ch, now) {
  const origin = req.headers.get("Origin"), ih = await ipHash(req, env);
  const wait = await limited(env, "orders", ih, now);
  if (wait) return json({ ok: false, error: "rate_limited", retryAfter: wait }, 429, { ...ch, "Retry-After": String(wait) });
  const b = await readBody(req, ORDER_MAX_BYTES);
  if (b.tooBig) return json({ ok: false, error: "too_large" }, 413, ch);
  if (b.bad) return json({ ok: false, error: "bad_json" }, 400, ch);
  const o = b.obj, v = validateOrder(o);
  if (v.errors.length) return json({ ok: false, error: "invalid", fields: v.errors.slice(0, 20) }, 400, ch);
  const dkey = await sha256(dedupeMaterial(o)), ref = newRef();
  // Atomic duplicate guard: claims the key unless a claim younger than 10 minutes exists.
  const claim = await env.DB.prepare("INSERT INTO dedupe (dkey, ref, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(dkey) DO UPDATE SET ref = excluded.ref, created_at = excluded.created_at WHERE dedupe.created_at < ?4 RETURNING ref")
    .bind(dkey, ref, now, now - DUP_WINDOW_MS).first();
  if (!claim || claim.ref !== ref) {
    const prev = await env.DB.prepare("SELECT ref, created_at FROM dedupe WHERE dkey = ?1").bind(dkey).first();
    if (prev) { await env.DB.prepare("UPDATE orders SET dup_hits = dup_hits + 1 WHERE ref = ?1").bind(prev.ref).run(); return json({ ok: true, ref: prev.ref, duplicate: true }, 200, ch); }
  }
  const test = !list(env.LIVE_ORIGINS, DEF_LIVE).includes(origin) || o.test === true;
  const hook = !!(env.BOH_WEBHOOK_URL && env.BOH_WEBHOOK_SECRET);
  const fwd = test ? "skipped_test" : hook ? "pending" : "unset";
  const c = o.customer;
  try { await env.DB.prepare("INSERT INTO orders (ref, created_at, dkey, pay_code, order_number, delivery_mode, name, phone, email, order_total, item_count, payload, origin, ip_hash, test, fwd_status, fwd_next_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)")
    .bind(ref, now, dkey, o.payCode, o.orderNumber || null, c.deliveryMode, c.name.trim(), c.phone.trim(), (c.email || "").trim(), o.totals.orderTotal, o.items.reduce((a, it) => a + it.qty, 0), b.raw, origin, ih, test ? 1 : 0, fwd, fwd === "pending" ? now : null).run(); }
  catch (err) { await env.DB.prepare("DELETE FROM dedupe WHERE dkey = ?1 AND ref = ?2").bind(dkey, ref).run().catch(() => {}); throw err; }
  if (fwd === "pending") ctx.waitUntil(forwardOne(env, ref, now).catch(() => {}));
  return json({ ok: true, ref, duplicate: false }, 201, ch);
}

// Back-office webhook. Body = the envelope below; headers carry the HMAC. See CONTRACT.md.
export async function forwardOne(env, ref, now = Date.now()) {
  const row = await env.DB.prepare("SELECT * FROM orders WHERE ref = ?1").bind(ref).first();
  if (!row || row.fwd_status !== "pending") return row && row.fwd_status;
  if (!env.BOH_WEBHOOK_URL || !env.BOH_WEBHOOK_SECRET) return "pending";
  const body = JSON.stringify({ v: 1, event: "order.created", ref: row.ref, idempotencyKey: row.ref, createdAt: new Date(row.created_at).toISOString(), attempt: row.fwd_attempts + 1, source: { origin: row.origin, test: !!row.test, worker: "novrix-orders@" + VERSION }, order: JSON.parse(row.payload) });
  const ts = String(Math.floor(Date.now() / 1000)), sig = await hmacHex(env.BOH_WEBHOOK_SECRET, ts + "." + body);
  let status = 0, note = "";
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
    const r = await (env.__fetch || fetch)(env.BOH_WEBHOOK_URL, { method: "POST", body, signal: ctl.signal, headers: { "Content-Type": "application/json", "User-Agent": "novrix-orders/" + VERSION, "Idempotency-Key": row.ref, "X-Novrix-Event": "order.created", "X-Novrix-Delivery": crypto.randomUUID(), "X-Novrix-Timestamp": ts, "X-Novrix-Signature": "v1=" + sig } });
    clearTimeout(t); status = r.status; note = "http " + r.status;
  } catch (e) { note = (e && e.name) || "fetch_error"; }
  const n = row.fwd_attempts + 1, okd = (status >= 200 && status < 300) || status === 409;
  const permanent = !okd && status >= 400 && status < 500 && ![408, 425, 429].includes(status);
  const st = okd ? "ok" : permanent || n > RETRY_MIN.length ? "failed" : "pending";
  await env.DB.prepare("UPDATE orders SET fwd_status = ?2, fwd_attempts = ?3, fwd_next_at = ?4, fwd_last = ?5, fwd_ok_at = ?6 WHERE ref = ?1")
    .bind(ref, st, n, st === "pending" ? now + RETRY_MIN[n - 1] * 60000 : null, note, okd ? now : null).run();
  return st;
}

const scrub = (s, max) => String(s == null ? "" : s).replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]").replace(/\+?\d[\d\s().-]{6,}\d/g, "[num]").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, max);
const uaFamily = (ua) => { ua = ua || ""; const os = /iPhone|iPad/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : /Mac OS X/.test(ua) ? "mac" : /Windows/.test(ua) ? "win" : "other"; const br = /Edg\//.test(ua) ? "edge" : /CriOS|Chrome\//.test(ua) ? "chrome" : /FxiOS|Firefox\//.test(ua) ? "firefox" : /Safari\//.test(ua) ? "safari" : "other"; return os + "/" + br; };
const ERR_TYPES = new Set(["error", "unhandledrejection", "checkout_send_fail", "orders_worker_fail", "orders_worker_reject", "csp"]);
async function handleError(req, env, ch, now) {
  const ih = await ipHash(req, env);
  if (await limited(env, "errors", ih, now)) return json({ ok: false, error: "rate_limited" }, 429, ch);
  const b = await readBody(req, ERR_MAX_BYTES);
  if (b.tooBig) return json({ ok: false, error: "too_large" }, 413, ch);
  if (b.bad || !b.obj || typeof b.obj !== "object") return json({ ok: false, error: "bad_json" }, 400, ch);
  const x = b.obj; if (!ERR_TYPES.has(x.type)) return json({ ok: false, error: "invalid", fields: ["type"] }, 400, ch);
  const page = scrub(String(x.page || "").replace(/[?#].*$/, ""), 120), src = scrub(String(x.src || "").replace(/[?#].*$/, ""), 200);
  await env.DB.prepare("INSERT INTO errors (at, type, msg, src, line, col, stack, page, lang, vw, ua, sr, origin, ip_hash) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)")
    .bind(now, x.type, scrub(x.msg, 300), src, x.line | 0, x.col | 0, scrub(String(x.stack || "").replace(/\?[^\s:)]*/g, ""), 800), page, scrub(x.lang, 5), x.vw | 0, uaFamily(req.headers.get("User-Agent")), Math.min(1, Math.max(0, +x.sr || 1)), req.headers.get("Origin"), ih).run();
  return json({ ok: true }, 202, ch);
}

function authed(req, env) {
  const want = env.ADMIN_TOKEN || ""; const got = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (want.length < 24 || got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ got.charCodeAt(i); return d === 0;
}
async function errorSummary(env, url, now) {
  const days = Math.min(30, Math.max(1, +url.searchParams.get("days") || 7)), since = now - days * 864e5;
  const tot = await env.DB.prepare("SELECT type, COUNT(*) n, SUM(1.0 / sr) est FROM errors WHERE at >= ?1 GROUP BY type ORDER BY n DESC").bind(since).all();
  const top = await env.DB.prepare("SELECT type, msg, src, line, COUNT(*) n, MAX(at) last, GROUP_CONCAT(DISTINCT ua) uas, GROUP_CONCAT(DISTINCT page) pages FROM errors WHERE at >= ?1 GROUP BY type, msg, src, line ORDER BY n DESC LIMIT 25").bind(since).all();
  const byDay = await env.DB.prepare("SELECT date(at / 1000, 'unixepoch', '-5 hours') day, COUNT(*) n FROM errors WHERE at >= ?1 GROUP BY day ORDER BY day").bind(since).all();
  return { ok: true, days, since: new Date(since).toISOString(), byType: tot.results, top: top.results.map((r) => ({ ...r, last: new Date(r.last).toISOString() })), byDayET: byDay.results };
}
async function orderSummary(env, url) {
  const lim = Math.min(100, Math.max(1, +url.searchParams.get("limit") || 20)); // no names/emails/addresses here
  const r = await env.DB.prepare("SELECT ref, created_at, pay_code, delivery_mode, order_total, item_count, test, dup_hits, fwd_status, fwd_attempts, fwd_last FROM orders ORDER BY created_at DESC LIMIT ?1").bind(lim).all();
  const c = await env.DB.prepare("SELECT fwd_status, test, COUNT(*) n FROM orders GROUP BY fwd_status, test").all();
  return { ok: true, counts: c.results, recent: r.results.map((x) => ({ ...x, created_at: new Date(x.created_at).toISOString() })) };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), now = Date.now(), origin = req.headers.get("Origin"), ch = cors(origin, env);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (req.method === "OPTIONS") return ch ? new Response(null, { status: 204, headers: ch }) : json({ ok: false, error: "origin_not_allowed" }, 403);
      if (req.method === "GET" && (path === "/" || path === "/health")) return json({ ok: true, service: "novrix-orders", version: VERSION, storage: "d1", webhook: !!(env.BOH_WEBHOOK_URL && env.BOH_WEBHOOK_SECRET), sendsEmail: false });
      if (req.method === "POST" && (path === "/orders" || path === "/errors")) {
        if (!ch) return json({ ok: false, error: "origin_not_allowed" }, 403);
        return path === "/orders" ? await handleOrder(req, env, ctx, ch, now) : await handleError(req, env, ch, now);
      }
      if (req.method === "GET" && (path === "/errors/summary" || path === "/orders/summary")) {
        if (await limited(env, "admin", await ipHash(req, env), now)) return json({ ok: false, error: "rate_limited" }, 429);
        if (!authed(req, env)) return json({ ok: false, error: "unauthorized" }, 401, { "WWW-Authenticate": "Bearer" });
        return json(path === "/errors/summary" ? await errorSummary(env, url, now) : await orderSummary(env, url));
      }
      return json({ ok: false, error: "not_found" }, 404, ch || {});
    } catch (e) {
      return json({ ok: false, error: "server_error" }, 500, ch || {});
    }
  },
  // Cron (every 5 min): retry pending webhook forwards, then clean up rate-limit, dedupe and old error rows.
  async scheduled(event, env, ctx) {
    const now = Date.now();
    if (env.BOH_WEBHOOK_URL && env.BOH_WEBHOOK_SECRET) {
      const due = await env.DB.prepare("SELECT ref FROM orders WHERE fwd_status = 'pending' AND fwd_next_at <= ?1 ORDER BY fwd_next_at LIMIT 25").bind(now).all();
      for (const r of due.results) await forwardOne(env, r.ref, now).catch(() => {});
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM rl WHERE exp < ?1").bind(now),
      env.DB.prepare("DELETE FROM dedupe WHERE created_at < ?1").bind(now - 864e5),
      env.DB.prepare("DELETE FROM errors WHERE at < ?1").bind(now - 30 * 864e5),
    ]);
  },
};
