import worker from "../src/index.js";
import { FIX } from "./form-fixtures.mjs";
import { FORM_KINDS } from "../src/forms.js";
let pass = 0, fail = 0; const ok = (c, m, d) => { if (c) { pass++; console.log("PASS", m); } else { fail++; console.log("FAIL", m, d === undefined ? "" : JSON.stringify(d).slice(0, 400)); } };
const env = { RESEND_API_KEY: "re_stub_not_real", FROM_EMAIL: "Novrix Labs <notices@novrixlabs.shop>", OWNER_EMAIL: "novrixlabs@gmail.com", ALLOWED_ORIGINS: "https://novrixlabs.shop,https://www.novrixlabs.shop" };
const call = async (body, { origin = "https://novrixlabs.shop", e = env, path = "/notice", status = 200 } = {}) => { const sent = []; const fetchImpl = async (u, init) => { sent.push({ u, init, body: JSON.parse(init.body) }); return new Response(JSON.stringify(status === 200 ? { id: "stub-id" } : { error: "x" }), { status }); }; const r = await worker.fetch(new Request("https://novrix-order-mailer.novrixlabs.workers.dev" + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) }), e, {}, fetchImpl); return { status: r.status, j: await r.json().catch(() => null), sent }; };
const keys = new Set();
for (const f of FIX) {
  const r = await call(f);
  const s = r.sent[0];
  ok(r.status === 200 && r.j.ok && r.sent.length === 1, `${f.kind}: accepted, exactly one Resend call`, r);
  ok(s && s.body.text === f.text, `${f.kind}: plain-text part is byte-identical to the site's FormSubmit message (${f.text.length} chars)`);
  ok(s && s.body.subject === f.subject, `${f.kind}: subject unchanged`);
  ok(s && s.body.from === "Novrix Labs <notices@novrixlabs.shop>" && JSON.stringify(s.body.to) === '["novrixlabs@gmail.com"]', `${f.kind}: from notices@novrixlabs.shop to novrixlabs@gmail.com only`);
  ok(s && s.body.reply_to === f.email, `${f.kind}: reply-to is the customer`);
  ok(s && /^form\/[a-z_]+\/[0-9a-f]{32}$/.test(s.init.headers["Idempotency-Key"]), `${f.kind}: idempotency key`); keys.add(s && s.init.headers["Idempotency-Key"]);
  ok(s && /For research use only/.test(s.body.html) && !/TEST SAMPLE/.test(s.body.html), `${f.kind}: HTML has the RUO footer and no TEST banner for a normal send`);
  const again = await call(f); ok(again.sent[0].init.headers["Idempotency-Key"] === s.init.headers["Idempotency-Key"], `${f.kind}: same notice twice -> same idempotency key (no double email)`);
  ok((await call({ ...f, subject: "Hello" })).status === 400, `${f.kind}: wrong subject prefix -> 400, no send`);
  { const lab = FORM_KINDS[f.kind].need.at(-1); ok((await call({ ...f, text: f.text.split(lab).join("") })).sent.length === 0, `${f.kind}: missing "${lab}" -> no send`); }
  ok((await call(f, { e: { ...env, RESEND_API_KEY: "" } })).status === 503, `${f.kind}: no key -> 503 (site falls back to FormSubmit)`);
  ok((await call(f, { status: 500 })).status === 502, `${f.kind}: Resend error -> 502 (site falls back to FormSubmit)`);
}
ok(keys.size === FIX.length, "different notices get different idempotency keys");
ok((await call({ ...FIX[0], kind: "nope" })).j.error === "invalid_kind", "unknown kind -> 400");
ok((await call(FIX[0], { origin: "https://evil.example" })).status === 403, "bad origin -> 403");
ok((await call("not json")).status === 400, "bad JSON -> 400");
ok((await call({ ...FIX[7], text: FIX[7].text.replace("TEST Selank", "Semaglutide") })).j.error === "excluded_item", "product request naming an excluded product -> 400 (site falls back to FormSubmit as today)");
ok((await call({ ...FIX[0], text: FIX[0].text + "x".repeat(9000) })).j.error === "invalid_text", "oversize text -> 400");
const restockHcg = FIX.find((f) => f.kind === "restock"); ok((await call({ ...restockHcg, subject: "Restock alert – HCG 10,000 IU", text: restockHcg.text.replace(/KPV 10mg/g, "HCG 10,000 IU") })).status === 200, "HCG 10,000 IU restock is allowed (IU rule keeps HCG)");
console.log(`==== worker /notice ${pass}/${pass + fail} ====`); process.exit(fail ? 1 : 0);
