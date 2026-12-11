// novrix-orders tests. Nothing leaves the box: D1 is node:sqlite in memory, the webhook is a local stub, no email code exists.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import worker, { validateOrder, hmacHex, forwardOne, DUP_WINDOW_MS } from "../src/worker.js";
import { fakeD1 } from "./fake-d1.mjs";

const FX = JSON.parse(fs.readFileSync(new URL("./fixtures.json", import.meta.url)));
const LIVE = "https://www.novrixlabs.shop", PREV = "https://novrix-site-preview.novrixlabs.workers.dev";
const ADMIN = "t".repeat(40);
const mkEnv = (extra = {}) => ({ DB: fakeD1(new URL("../src/schema.sql", import.meta.url)), IP_SALT: "salt", ADMIN_TOKEN: ADMIN, ...extra });
const ctx = () => { const w = []; return { waitUntil: (p) => w.push(p), done: () => Promise.all(w) }; };
const clone = (o) => JSON.parse(JSON.stringify(o));
let ipN = 0;
async function call(env, path, { method = "POST", origin = LIVE, body, ip, headers = {}, c = ctx() } = {}) {
  const h = { "CF-Connecting-IP": ip || "198.51.100." + (++ipN % 250), "Content-Type": "text/plain;charset=UTF-8", ...headers }; if (origin) h.Origin = origin;
  const r = await worker.fetch(new Request("https://novrix-orders.novrixlabs.workers.dev" + path, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env, c);
  await c.done(); const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
  return { status: r.status, j, h: r.headers };
}

test("valid shipped order is stored and returns {ok, ref}", async () => {
  const env = mkEnv(); const r = await call(env, "/orders", { body: FX.ship });
  assert.equal(r.status, 201); assert.equal(r.j.ok, true); assert.match(r.j.ref, /^NXW-[0-9A-Z]{8}$/); assert.equal(r.j.duplicate, false);
  assert.equal(r.h.get("access-control-allow-origin"), LIVE);
  const row = await env.DB.prepare("SELECT * FROM orders WHERE ref = ?1").bind(r.j.ref).first();
  assert.equal(row.pay_code, FX.ship.payCode); assert.equal(row.test, 0); assert.equal(row.fwd_status, "unset"); assert.equal(row.order_total, FX.ship.totals.orderTotal);
  assert.deepEqual(JSON.parse(row.payload), FX.ship); // stored byte-for-byte as sent
});
test("pickup order: phone only (no email) is accepted; email still required for shipped", async () => {
  const env = mkEnv(); const p = clone(FX.pickup); p.customer.email = "";
  assert.equal((await call(env, "/orders", { body: p })).status, 201);
  const s = clone(FX.ship); s.customer.email = "";
  const r = await call(env, "/orders", { body: s }); assert.equal(r.status, 400); assert.deepEqual(r.j.fields, ["customer.email"]);
});
test("invalid orders are rejected with field names only (no customer data echoed)", async () => {
  const env = mkEnv(); const cases = [
    [(o) => { o.customer.address = "10 Downing St, London, United Kingdom"; }, "customer.address"],
    [(o) => { o.customer.address = "1 Main St, Toronto, ON M5V 2T6"; }, "customer.address"],
    [(o) => { o.customer.name = "Cher"; }, "customer.name"],
    [(o) => { o.customer.phone = "555-0100"; }, "customer.phone"],
    [(o) => { o.customer.ruoConfirmed = false; }, "customer.ruoConfirmed"],
    [(o) => { o.payCode = "1O0I"; }, "payCode"],
    [(o) => { o.items = []; }, "items"],
    [(o) => { o.items[0].qty = 0; }, "items.0.qty"],
    [(o) => { o.items[0].name = "Anavar 10mg"; }, "items.0.excluded"],
    [(o) => { o.items[0].name = "HGH 10iu"; }, "items.0.excluded"],
    [(o) => { o.items[0].name = "Somatropin 191AA 10IU"; }, "items.0.excluded"],
    [(o) => { o.text = o.text.replace(/\nShipping: .*/, ""); }, "text.shipping"],
    [(o) => { o.text = o.text.replace(/\nDelivery: .*/, ""); }, "text.delivery"],
    [(o) => { o.orderNumber = "NVL-2026-1"; }, "orderNumber"],
    [(o) => { o.kind = "notice"; }, "kind"],
    [(o) => { o.totals.orderTotal = -1; }, "totals"],
    [(o) => { o.customer.deliveryMode = "drone"; }, "customer.deliveryMode"],
  ];
  for (const [f, field] of cases) { const o = clone(FX.ship); f(o); const r = await call(env, "/orders", { body: o }); assert.equal(r.status, 400, field); assert.ok(r.j.fields.includes(field), field + " in " + r.j.fields); assert.ok(!JSON.stringify(r.j).includes("Test Buyer")); }
  assert.equal((await call(env, "/orders", { body: "{not json" })).status, 400);
  assert.equal((await call(env, "/orders", { body: "x".repeat(70000) })).status, 413);
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM orders").first(); assert.equal(n.n, 0);
});
test("HCG IU dose and Testagen are allowed; NVL-26-NN order number accepted", async () => {
  const env = mkEnv(); const o = clone(FX.ship); o.items[0].name = "HCG 5000iu"; o.items[1].name = "Testagen 20mg"; o.orderNumber = "NVL-26-51";
  assert.deepEqual(validateOrder(o).errors, []); assert.equal((await call(env, "/orders", { body: o })).status, 201);
});
test("duplicate: same cart + same contact within 10 min returns the original ref", async () => {
  const env = mkEnv(); const a = await call(env, "/orders", { body: FX.ship });
  const o = clone(FX.ship); o.items.reverse(); o.payCode = "ZZZZ"; o.text = o.text.replace(FX.ship.payCode, "ZZZZ"); o.customer.email = o.customer.email.toUpperCase(); // re-tap with a new pay code, order of lines swapped
  const b = await call(env, "/orders", { body: o }); assert.equal(b.status, 200); assert.equal(b.j.ref, a.j.ref); assert.equal(b.j.duplicate, true);
  const n = await env.DB.prepare("SELECT COUNT(*) n, MAX(dup_hits) d FROM orders").first(); assert.equal(n.n, 1); assert.equal(n.d, 1);
  const q = clone(FX.ship); q.items[0].qty = 3; q.text = q.text; // different cart = new order
  const c = await call(env, "/orders", { body: q }); assert.equal(c.status, 201); assert.notEqual(c.j.ref, a.j.ref);
  const d2 = clone(FX.ship); d2.customer.phone = "5555550199"; assert.equal((await call(env, "/orders", { body: d2 })).status, 201); // different contact = new order
  // after the window the same cart is a new order
  await env.DB.prepare("UPDATE dedupe SET created_at = created_at - ?1").bind(DUP_WINDOW_MS + 1000).run();
  const e = await call(env, "/orders", { body: FX.ship }); assert.equal(e.status, 201); assert.notEqual(e.j.ref, a.j.ref);
});
test("rate limit per IP: 8 orders / 10 min, then 429 with Retry-After; other IPs unaffected", async () => {
  const env = mkEnv(); const codes = [];
  for (let i = 0; i < 10; i++) { const o = clone(FX.ship); o.items[0].qty = i + 1; codes.push((await call(env, "/orders", { body: o, ip: "203.0.113.9" })).status); }
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 201, 201, 201, 429, 429]);
  const r = await call(env, "/orders", { body: FX.ship, ip: "203.0.113.9" }); assert.ok(+r.h.get("retry-after") > 0);
  assert.equal((await call(env, "/orders", { body: FX.pickup, ip: "203.0.113.10" })).status, 201);
});
test("CORS: only novrixlabs.shop, www and the preview host", async () => {
  const env = mkEnv();
  for (const o of ["https://novrixlabs.shop", "https://www.novrixlabs.shop", PREV]) { const r = await call(env, "/orders", { method: "OPTIONS", origin: o }); assert.equal(r.status, 204); assert.equal(r.h.get("access-control-allow-origin"), o); }
  for (const o of ["https://evil.example", "http://novrixlabs.shop", "https://novrixlabs.shop.evil.example", "null", null]) {
    const r = await call(env, "/orders", { body: FX.ship, origin: o }); assert.equal(r.status, 403, String(o)); assert.equal(r.h.get("access-control-allow-origin"), null);
    assert.equal((await call(env, "/orders", { method: "OPTIONS", origin: o })).status, 403);
  }
  assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM orders").first()).n, 0);
});
test("preview-origin orders are stored as test and never forwarded", async () => {
  const env = mkEnv({ BOH_WEBHOOK_URL: "http://127.0.0.1:9/x", BOH_WEBHOOK_SECRET: "s".repeat(32) });
  const r = await call(env, "/orders", { body: FX.ship, origin: PREV }); assert.equal(r.status, 201);
  const row = await env.DB.prepare("SELECT test, fwd_status, fwd_attempts FROM orders").first(); assert.equal(row.test, 1); assert.equal(row.fwd_status, "skipped_test"); assert.equal(row.fwd_attempts, 0);
});

function stubHook(plan) { // local HTTP stub that verifies the HMAC exactly like the receiver should
  const got = []; const srv = http.createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { got.push({ h: req.headers, b }); const st = plan.shift() ?? 200; res.writeHead(st, { "Content-Type": "application/json" }); res.end('{"ok":true}'); }); });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: "http://127.0.0.1:" + srv.address().port + "/hooks/website-order", got, close: () => srv.close() })));
}
test("forwarding stub: signed webhook, HMAC verifies, idempotency key = ref, retries then succeeds", async () => {
  const SECRET = "whsec_" + "k".repeat(40); const hook = await stubHook([503, 500]);
  const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: SECRET });
  const r = await call(env, "/orders", { body: FX.ship }); assert.equal(r.status, 201);
  let row = await env.DB.prepare("SELECT * FROM orders").first(); assert.equal(row.fwd_status, "pending"); assert.equal(row.fwd_attempts, 1); assert.equal(row.fwd_last, "http 503");
  assert.ok(row.fwd_next_at - row.created_at >= 59000);
  // cron before the retry time: nothing; at the retry time: attempt 2 (500), then attempt 3 (200)
  await worker.scheduled({}, env, ctx()); assert.equal(hook.got.length, 1);
  await env.DB.prepare("UPDATE orders SET fwd_next_at = 0").run(); await worker.scheduled({}, env, ctx()); assert.equal(hook.got.length, 2);
  await env.DB.prepare("UPDATE orders SET fwd_next_at = 0").run(); await worker.scheduled({}, env, ctx()); assert.equal(hook.got.length, 3);
  row = await env.DB.prepare("SELECT * FROM orders").first(); assert.equal(row.fwd_status, "ok"); assert.equal(row.fwd_attempts, 3);
  await worker.scheduled({}, env, ctx()); assert.equal(hook.got.length, 3); // no resend after ok
  for (const g of hook.got) {
    const ts = g.h["x-novrix-timestamp"]; assert.equal(g.h["x-novrix-signature"], "v1=" + (await hmacHex(SECRET, ts + "." + g.b)));
    assert.equal(g.h["idempotency-key"], r.j.ref); assert.equal(g.h["x-novrix-event"], "order.created");
    const body = JSON.parse(g.b); assert.equal(body.ref, r.j.ref); assert.equal(body.idempotencyKey, r.j.ref); assert.deepEqual(body.order, FX.ship);
  }
  assert.deepEqual(hook.got.map((g) => JSON.parse(g.b).attempt), [1, 2, 3]);
  assert.notEqual(hook.got[0].h["x-novrix-delivery"], hook.got[1].h["x-novrix-delivery"]);
  hook.close();
});
test("forwarding: 4xx is permanent (failed), 409 counts as delivered, no webhook = unset", async () => {
  const hook = await stubHook([400, 409]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  await call(env, "/orders", { body: FX.ship }); await call(env, "/orders", { body: FX.pickup });
  const rows = (await env.DB.prepare("SELECT fwd_status FROM orders ORDER BY created_at, rowid").all()).results.map((x) => x.fwd_status); assert.deepEqual(rows.sort(), ["failed", "ok"]);
  hook.close(); const e2 = mkEnv(); await call(e2, "/orders", { body: FX.ship });
  assert.equal((await e2.DB.prepare("SELECT fwd_status FROM orders").first()).fwd_status, "unset");
  const h = await call(e2, "/health", { method: "GET", origin: null }); assert.equal(h.j.webhook, false); assert.equal(h.j.sendsEmail, false);
});
test("errors: stored PII-free, rate-limited, summary needs the secret", async () => {
  const env = mkEnv();
  const r = await call(env, "/errors", { body: { type: "error", msg: "boom for jane.doe@example.com call 561-555-0199", src: "https://www.novrixlabs.shop/index.html?ref=NVL-26-50#x", line: 3323, col: 45, stack: "at x (https://www.novrixlabs.shop/index.html?q=1:3323:45)", page: "/?utm=a", lang: "en", vw: 390, sr: 0.25 }, headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1" } });
  assert.equal(r.status, 202);
  const row = await env.DB.prepare("SELECT * FROM errors").first();
  assert.ok(!/jane|561|555-0199/.test(JSON.stringify(row)), JSON.stringify(row)); assert.equal(row.src, "https://www.novrixlabs.shop/index.html"); assert.equal(row.page, "/"); assert.equal(row.ua, "ios/safari"); assert.equal(row.line, 3323);
  assert.equal((await call(env, "/errors", { body: { type: "whatever" } })).status, 400);
  assert.equal((await call(env, "/errors", { body: { type: "error" }, origin: "https://evil.example" })).status, 403);
  const codes = []; for (let i = 0; i < 42; i++) codes.push((await call(env, "/errors", { body: { type: "checkout_send_fail", msg: "x" }, ip: "192.0.2.7" })).status);
  assert.equal(codes.filter((c) => c === 202).length, 40); assert.equal(codes.at(-1), 429);
  assert.equal((await call(env, "/errors/summary", { method: "GET", origin: null })).status, 401);
  assert.equal((await call(env, "/errors/summary", { method: "GET", origin: null, headers: { Authorization: "Bearer wrong" } })).status, 401);
  const s = await call(env, "/errors/summary", { method: "GET", origin: null, headers: { Authorization: "Bearer " + ADMIN } });
  assert.equal(s.status, 200); const t = Object.fromEntries(s.j.byType.map((x) => [x.type, x.n])); assert.equal(t.error, 1); assert.equal(t.checkout_send_fail, 40);
  assert.equal(s.j.byType.find((x) => x.type === "error").est, 4); // sampled 1-in-4 -> estimated 4
  const os = await call(env, "/orders/summary", { method: "GET", origin: null, headers: { Authorization: "Bearer " + ADMIN } }); assert.equal(os.status, 200);
});
test("cron cleans rate-limit and old rows", async () => {
  const env = mkEnv(); await call(env, "/orders", { body: FX.ship });
  await env.DB.prepare("UPDATE rl SET exp = 0").run(); await env.DB.prepare("UPDATE dedupe SET created_at = 0").run();
  await worker.scheduled({}, env, ctx());
  assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM rl").first()).n, 0); assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM dedupe").first()).n, 0);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM orders").first()).n, 1);
});
test("bundle payload: referredBy + optIn stored byte-for-byte; pickup with empty email accepted", async () => {
  const B = JSON.parse(fs.readFileSync(new URL("./fixtures-bundle.json", import.meta.url))); const env = mkEnv();
  assert.equal(B.ship.customer.referredBy, "Maria Lopez"); assert.equal(B.ship.customer.optIn, true);
  for (const o of [B.ship, B.pickup]) { const r = await call(env, "/orders", { body: o }); assert.equal(r.status, 201, JSON.stringify(r.j));
    const row = await env.DB.prepare("SELECT payload FROM orders WHERE ref = ?1").bind(r.j.ref).first(); assert.deepEqual(JSON.parse(row.payload), o); }
  const bad = clone(B.ship); bad.customer.optIn = "yes"; const r = await call(env, "/orders", { body: bad }); assert.equal(r.status, 400); assert.ok(r.j.fields.includes("customer.optIn"));
});

test("forwarding: 422 (excluded item) is never retried and is logged; 429 and network errors are retried with backoff", async () => {
  const hook = await stubHook([422, 429]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  await call(env, "/orders", { body: FX.ship });
  let row = await env.DB.prepare("SELECT * FROM orders").first(); assert.equal(row.fwd_status, "failed"); assert.equal(row.fwd_attempts, 1); assert.equal(row.fwd_next_at, null); assert.match(row.fwd_last, /http 422 excluded_item/);
  await env.DB.prepare("UPDATE orders SET fwd_next_at = 0").run(); await worker.scheduled({}, env, ctx()); assert.equal(hook.got.length, 1); // failed rows are never picked up
  const e2 = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  await call(e2, "/orders", { body: FX.pickup }); row = await e2.DB.prepare("SELECT * FROM orders").first(); assert.equal(row.fwd_status, "pending"); assert.equal(row.fwd_last, "http 429"); assert.ok(row.fwd_next_at > Date.now());
  hook.close();
  const e3 = mkEnv({ BOH_WEBHOOK_URL: "http://127.0.0.1:9/none", BOH_WEBHOOK_SECRET: "x".repeat(32), __fetch: async () => { throw Object.assign(new Error("net"), { name: "TypeError" }); } });
  await call(e3, "/orders", { body: FX.ship }); row = await e3.DB.prepare("SELECT * FROM orders").first(); assert.equal(row.fwd_status, "pending"); assert.equal(row.fwd_last, "TypeError");
  assert.ok(row.fwd_next_at - Date.now() > 50000 && row.fwd_next_at - Date.now() < 70000); // 1 minute backoff
});

test("forwarding: simultaneous attempts (first send + cron) send exactly once", async () => {
  const hook = await stubHook([200, 200, 200]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  const c = ctx(); const r = await call(env, "/orders", { body: FX.ship, c });
  await env.DB.prepare("UPDATE orders SET fwd_status = 'pending', fwd_attempts = 0, fwd_next_at = 0").run(); hook.got.length = 0;
  await Promise.all([forwardOne(env, r.j.ref), forwardOne(env, r.j.ref), forwardOne(env, r.j.ref)]);
  assert.equal(hook.got.length, 1); hook.close();
});

test("forwarding: items are rebuilt from the text rows when a promo splits a cart line; totals disagreements are noted", async () => {
  const hook = await stubHook([200, 200]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  const o = clone(FX.ship); o.text = o.text.replace(/^- .*$/m, "- 2x KPV 10mg @ $25 = $50\n- 1x KPV 10mg @ $0 = $0"); o.items[0].qty = 3; o.items[0].lineTotal = 50;
  const r = await call(env, "/orders", { body: o }); assert.equal(r.status, 201);
  let b = JSON.parse(hook.got[0].b); assert.deepEqual(b.order.items.map((i) => [i.qty, i.unitPrice]).sort(), [[1, 0], [1, 22.5], [2, 25]]);
  let row = await env.DB.prepare("SELECT fwd_last FROM orders").first(); assert.match(row.fwd_last, /items_from_text/);
  assert.equal(JSON.parse((await env.DB.prepare("SELECT payload FROM orders").first()).payload).items[0].qty, 3); // stored copy is untouched
  const env2 = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) }); const o2 = clone(FX.pickup); o2.payment.amountDue += 5;
  await call(env2, "/orders", { body: o2 }); row = await env2.DB.prepare("SELECT fwd_last FROM orders").first(); assert.match(row.fwd_last, /mismatch:amountDue/);
  hook.close();
});

test("live-origin order flagged test:true is stored as test and never forwarded", async () => {
  const hook = await stubHook([200]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: "x".repeat(32) });
  const o = clone(FX.ship); o.test = true; await call(env, "/orders", { body: o });
  const row = await env.DB.prepare("SELECT test, fwd_status FROM orders").first(); assert.equal(row.test, 1); assert.equal(row.fwd_status, "skipped_test"); assert.equal(hook.got.length, 0); hook.close();
});

test("admin webhook ping: needs the admin token, sends one signed source.test:true ping, stores nothing", async () => {
  const SECRET = "p".repeat(64); const hook = await stubHook([200]); const env = mkEnv({ BOH_WEBHOOK_URL: hook.url, BOH_WEBHOOK_SECRET: SECRET });
  assert.equal((await call(env, "/admin/webhook-ping", { origin: null })).status, 401); assert.equal(hook.got.length, 0);
  const r = await call(env, "/admin/webhook-ping", { origin: null, headers: { Authorization: "Bearer " + ADMIN } });
  assert.equal(r.status, 200); assert.equal(r.j.status, 200); assert.equal(r.j.ok, true); assert.equal(hook.got.length, 1);
  const g = hook.got[0], b = JSON.parse(g.b), ts = g.h["x-novrix-timestamp"];
  assert.equal(g.h["x-novrix-signature"], "v1=" + (await hmacHex(SECRET, ts + "." + g.b))); assert.equal(g.h["idempotency-key"], b.ref); assert.equal(b.idempotencyKey, b.ref);
  assert.equal(b.source.test, true); assert.match(b.ref, /^NXW-[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal(validateOrder(b.order).errors.length, 0); assert.ok(b.order.text.includes("\nPayment code: " + b.order.payCode)); assert.equal(b.order.customer.ruoConfirmed, true);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) n FROM orders").first()).n, 0);
  hook.close(); const e2 = mkEnv(); const r2 = await call(e2, "/admin/webhook-ping", { origin: null, headers: { Authorization: "Bearer " + ADMIN } }); assert.equal(r2.j.sent, false);
});
