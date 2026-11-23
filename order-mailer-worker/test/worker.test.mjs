import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { buildOrderNoticeHtml, buildOrderText, hasExcludedTerm } from "../src/template.js";

const ENV = {
  RESEND_API_KEY: "re_stub_key_never_real",
  FROM_EMAIL: "Novrix Labs <notices@novrixlabs.shop>",
  OWNER_EMAIL: "novrixlabs@gmail.com",
  ALLOWED_ORIGINS: "https://novrixlabs.shop,https://www.novrixlabs.shop"
};

const SAMPLE_PAYLOAD = {
  kind: "order_notice",
  test: true,
  subject: "New Novrix order – Jordan Vance – $190 – TEST77",
  payCode: "TEST77",
  vip: false,
  lang: "en",
  customer: {
    name: "Jordan Vance",
    phone: "555-019-2834",
    email: "jordan.vance@example.invalid",
    delivery: "2-Day Air",
    deliveryMode: "ship",
    address: "742 Evergreen Terrace, Miami, FL 33101",
    notes: "Please test message: edge case",
    standingOrderDays: "",
    foundUs: "X/Twitter",
    ruoConfirmed: true
  },
  payment: {
    method: "Zelle",
    methodKey: "zelle",
    feePct: 0,
    feeAmount: 0,
    amountDue: 190
  },
  items: [
    { name: "NVL-T2 10mg", qty: 1, unitPrice: 100, lineTotal: 100 },
    { name: "BPC-157 10mg", qty: 2, unitPrice: 42.5, lineTotal: 85 }
  ],
  totals: {
    subtotal: 185,
    regularTotal: 185,
    vipSavings: 0,
    dealSavings: 0,
    promoName: "",
    promoPct: 0,
    promoDiscount: 0,
    referralCode: "JSMITH27",
    referralDiscount: 10,
    standingOrderPct: 0,
    standingOrderCode: "",
    standingOrderDiscount: 0,
    shipping: 15,
    firstOrderFreeShip: false,
    credsCode: "",
    credsDiscount: 0,
    orderTotal: 190
  },
  text: [
    "NOVRIX ORDER",
    "",
    "Name: Jordan Vance",
    "Phone: 555-019-2834",
    "Email: jordan.vance@example.invalid",
    "Delivery: 2-Day Air",
    "Address: 742 Evergreen Terrace, Miami, FL 33101",
    "Payment: Zelle",
    "Payment code: TEST77",
    "Research use only: confirmed by customer",
    "Notes: Please test message: edge case",
    "",
    "Items:",
    "- 1x NVL-T2 10mg @ $100 = $100",
    "- 2x BPC-157 10mg @ $42.50 = $85",
    "",
    "Subtotal: $185",
    "Referral JSMITH27: -$10",
    "Shipping: $15",
    "Order total: $190",
    "Amount to send: $190",
    "Found us: X/Twitter"
  ].join("\n")
};

test("health endpoint returns ok", async () => {
  const res = await worker.fetch(new Request("https://novrix-order-mailer.novrixlabs.workers.dev/health"), ENV, {});
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
});

test("rejects disallowed origin with 403", async () => {
  const req = new Request("https://novrix-order-mailer.novrixlabs.workers.dev/order-notice", {
    method: "POST",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify(SAMPLE_PAYLOAD)
  });
  const res = await worker.fetch(req, ENV, {}, () => { throw new Error("should not fetch"); });
  assert.equal(res.status, 403);
});

test("blocks excluded compounds server-side", () => {
  assert.equal(hasExcludedTerm("Testosterone Cypionate 200mg"), true);
  assert.equal(hasExcludedTerm("Somatropin 191aa 10IU"), true);
  assert.equal(hasExcludedTerm("Testagen 20mg"), false);
  assert.equal(hasExcludedTerm("HCG 5000IU"), false);
  assert.equal(hasExcludedTerm("BPC-157 10mg"), false);
});

test("rejects order containing excluded item without calling Resend", async () => {
  const bad = structuredClone(SAMPLE_PAYLOAD);
  bad.items.push({ name: "Semaglutide 5mg", qty: 1, unitPrice: 50, lineTotal: 50 });
  const req = new Request("https://novrix-order-mailer.novrixlabs.workers.dev/order-notice", {
    method: "POST",
    headers: { Origin: "https://novrixlabs.shop", "Content-Type": "application/json" },
    body: JSON.stringify(bad)
  });
  const res = await worker.fetch(req, ENV, {}, () => { throw new Error("should not call Resend"); });
  assert.equal(res.status, 400);
  const j = await res.json();
  assert.equal(j.error, "excluded_item");
});

test("calls stubbed Resend API with verified sender, idempotency key, plain text, and branded HTML", async () => {
  const calls = [];
  const stubFetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ id: "re_stub_123" }), { status: 200 });
  };
  const req = new Request("https://novrix-order-mailer.novrixlabs.workers.dev/order-notice", {
    method: "POST",
    headers: { Origin: "https://novrixlabs.shop", "Content-Type": "application/json" },
    body: JSON.stringify(SAMPLE_PAYLOAD)
  });
  const res = await worker.fetch(req, ENV, {}, stubFetch);
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.id, "re_stub_123");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "order-notice/TEST77");
  assert.equal(calls[0].body.from, "Novrix Labs <notices@novrixlabs.shop>");
  assert.deepEqual(calls[0].body.to, ["novrixlabs@gmail.com"]);
  assert.equal(calls[0].body.reply_to, "jordan.vance@example.invalid");
  assert.ok(calls[0].body.text.includes("Name: Jordan Vance"));
  assert.ok(calls[0].body.text.includes("Notes: Please test msg: edge case"));
  assert.ok(calls[0].body.html.includes("TEST77"));
  assert.ok(calls[0].body.html.includes("https://novrixlabs.shop/logo.png"));
  assert.ok(calls[0].body.html.includes("For research use only"));
});

test("escapes HTML in customer-supplied fields", () => {
  const xss = structuredClone(SAMPLE_PAYLOAD);
  xss.customer.name = '<script>alert("xss")</script>';
  xss.subject = 'New Novrix order – <script> – $190 – TEST77';
  const html = buildOrderNoticeHtml(xss, buildOrderText(xss));
  assert.equal(html.includes("<script>alert"), false);
  assert.ok(html.includes("&lt;script&gt;"));
});

test("returns 502 on Resend failure so client triggers FormSubmit fallback", async () => {
  const stubFetch = async () => new Response(JSON.stringify({ message: "rate limit" }), { status: 429 });
  const req = new Request("https://novrix-order-mailer.novrixlabs.workers.dev/order-notice", {
    method: "POST",
    headers: { Origin: "https://novrixlabs.shop", "Content-Type": "application/json" },
    body: JSON.stringify(SAMPLE_PAYLOAD)
  });
  const res = await worker.fetch(req, ENV, {}, stubFetch);
  assert.equal(res.status, 502);
  const j = await res.json();
  assert.equal(j.ok, false);
});
