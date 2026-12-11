// Tests against the deployed workers.dev Worker. All requests use the PREVIEW origin, so every stored row is test=1 and never forwarded.
// usage: node test/remote.test.mjs   (ADMIN_TOKEN read from private/secrets.json, never printed)
import fs from "fs";
const U = "https://novrix-orders.novrixlabs.workers.dev", PREV = "https://novrix-site-preview.novrixlabs.workers.dev";
const FX = JSON.parse(fs.readFileSync(new URL("./fixtures.json", import.meta.url))); const ADMIN = JSON.parse(fs.readFileSync(new URL("../private/secrets.json", import.meta.url))).ADMIN_TOKEN;
const clone = (o) => JSON.parse(JSON.stringify(o)); let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m + " " + JSON.stringify(d)); } };
const post = async (path, body, origin = PREV) => { const r = await fetch(U + path, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8", ...(origin ? { Origin: origin } : {}) }, body: typeof body === "string" ? body : JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null), h: r.headers }; };
const tag = Date.now().toString(36).slice(-4).toUpperCase().replace(/[01IO]/g, "Z");
const o = clone(FX.ship); o.customer.name = "QA Remote " + tag; o.customer.phone = "555555" + String(Date.now()).slice(-4);
let r = await post("/orders", o); ok(r.s === 201 && /^NXW-/.test(r.j.ref) && r.j.duplicate === false, "valid order -> 201 {ok, ref}", r.j); const ref = r.j && r.j.ref;
ok(r.h.get("access-control-allow-origin") === PREV, "CORS echo for preview origin");
r = await post("/orders", o); ok(r.s === 200 && r.j.ref === ref && r.j.duplicate === true, "duplicate within 10 min -> original ref", r.j);
const bad = clone(o); bad.customer.address = "1 Main St, Toronto, ON M5V 2T6"; r = await post("/orders", bad); ok(r.s === 400 && r.j.fields.includes("customer.address"), "non-US address -> 400", r.j);
const bad2 = clone(o); bad2.items[0].name = "Anavar 10mg"; r = await post("/orders", bad2); ok(r.s === 400 && r.j.fields.includes("items.0.excluded"), "excluded product -> 400", r.j);
r = await post("/orders", "{nope"); ok(r.s === 400, "bad json -> 400");
r = await post("/orders", o, "https://evil.example"); ok(r.s === 403 && !r.h.get("access-control-allow-origin"), "CORS reject foreign origin -> 403", r.s);
r = await post("/orders", o, null); ok(r.s === 403, "no Origin -> 403");
r = await post("/errors", { type: "error", msg: "remote test for a@b.co 5615550199", src: PREV + "/index.html?x=1", line: 1, col: 2, page: "/", lang: "en", vw: 390, sr: 1 }); ok(r.s === 202, "error event stored -> 202", r.j);
let s = await fetch(U + "/errors/summary", { headers: { Authorization: "Bearer wrong-token-wrong-token-wrong" } }); ok(s.status === 401, "summary without the secret -> 401");
s = await fetch(U + "/errors/summary?days=1", { headers: { Authorization: "Bearer " + ADMIN } }); const sj = await s.json(); ok(s.status === 200 && sj.byType.some((x) => x.type === "error") && !JSON.stringify(sj).includes("a@b.co") && !JSON.stringify(sj).includes("5615550199"), "summary with the secret -> 200, PII scrubbed", sj.top && sj.top[0]);
s = await fetch(U + "/orders/summary?limit=5", { headers: { Authorization: "Bearer " + ADMIN } }); const oj = await s.json(); const row = oj.recent.find((x) => x.ref === ref);
ok(row && row.test === 1 && row.fwd_status === "skipped_test" && row.dup_hits === 1, "stored in D1 as test, not forwarded, dup counted", row);
// rate limit: 8 orders per 10 min per IP (this uses up the box IP's window)
const codes = []; for (let i = 0; i < 20; i++) { const x = clone(o); x.items[0].qty = 10 + i; codes.push((await post("/orders", x)).s); }
ok(codes.includes(429) && codes.filter((c) => c === 201).length <= 16, "rate limit -> 429 after 8/10 min per IP (box egress uses 2 IPs, so up to 16 pass)", codes);
console.log(`\nremote: ${pass} pass, ${fail} fail (ref ${ref})`); process.exit(fail ? 1 : 0);
