import { buildOrderNoticeHtml, buildOrderText, cleanSingleLine, hasExcludedTerm } from "./template.js";
import { validateForm, buildFormNoticeHtml, formIdempotencyKey } from "./forms.js";

const DEFAULT_ORIGINS = [
  "https://novrixlabs.shop",
  "https://www.novrixlabs.shop",
  "https://novrixlabs.github.io",
  "https://novrix-site-preview.novrixlabs.workers.dev"
];

const EMAIL_RE = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;
const PAYCODE_RE = /^[A-HJ-NP-Z0-9]{4,12}$/i;

function allowedOrigins(env) {
  const raw = String(env.ALLOWED_ORIGINS || "").trim();
  const list = raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS;
  return new Set(list);
}

function corsHeaders(origin, allow) {
  const h = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  };
  if (origin && allow.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

export default {
  async fetch(request, env, ctx, fetchImpl = fetch) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allow = allowedOrigins(env);
    const cors = corsHeaders(origin, allow);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({ ok: true, service: "novrix-order-mailer" }, 200, cors);
    }

    if (request.method === "OPTIONS") {
      if (origin && !allow.has(origin)) return new Response(null, { status: 403, headers: cors });
      return new Response(null, { status: 204, headers: cors });
    }

    if (request.method !== "POST" || (url.pathname !== "/" && url.pathname !== "/order-notice" && url.pathname !== "/notice")) {
      return json({ ok: false, error: "not_found" }, 404, cors);
    }

    if (!origin || !allow.has(origin)) {
      return json({ ok: false, error: "forbidden_origin" }, 403, cors);
    }

    const rawBody = await request.text();
    if (!rawBody || rawBody.length > 65536) {
      return json({ ok: false, error: "invalid_payload_size" }, 400, cors);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ ok: false, error: "invalid_json" }, 400, cors);
    }

    if (!payload || typeof payload !== "object") {
      return json({ ok: false, error: "invalid_payload" }, 400, cors);
    }

    if (url.pathname === "/notice") return sendFormNotice(payload, env, cors, fetchImpl);

    const payCode = cleanSingleLine(payload.payCode || "", 16).toUpperCase();
    if (!PAYCODE_RE.test(payCode)) {
      return json({ ok: false, error: "invalid_pay_code" }, 400, cors);
    }

    const subject = cleanSingleLine(payload.subject || "", 200);
    if (!subject.startsWith("New Novrix order")) {
      return json({ ok: false, error: "invalid_subject" }, 400, cors);
    }

    const text = buildOrderText(payload);
    if (!text.includes("Payment code:") || !text.includes("Order total:")) {
      return json({ ok: false, error: "missing_order_fields" }, 400, cors);
    }

    const itemNames = Array.isArray(payload.items) ? payload.items.map((i) => String(i?.name || "")).join("\n") : "";
    if (hasExcludedTerm(subject) || hasExcludedTerm(text) || hasExcludedTerm(itemNames)) {
      return json({ ok: false, error: "excluded_item" }, 400, cors);
    }

    const apiKey = String(env.RESEND_API_KEY || "").trim();
    if (!apiKey) {
      return json({ ok: false, error: "mailer_not_configured" }, 503, cors);
    }

    const custEmail = cleanSingleLine(payload.customer?.email || "", 160);
    const replyTo = EMAIL_RE.test(custEmail) ? custEmail : undefined;
    const html = buildOrderNoticeHtml(payload, text);

    const resendBody = {
      from: env.FROM_EMAIL || "Novrix Labs <notices@novrixlabs.shop>",
      to: [env.OWNER_EMAIL || "novrixlabs@gmail.com"],
      subject,
      html,
      text,
      tags: [
        { name: "kind", value: "order_notice" },
        { name: "pay_code", value: payCode }
      ]
    };
    if (replyTo) resendBody.reply_to = replyTo;

    try {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `order-notice/${payCode}`
        },
        body: JSON.stringify(resendBody)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.id) {
        return json({ ok: false, error: "resend_error", status: res.status }, 502, cors);
      }
      return json({ ok: true, id: data.id, payCode }, 200, cors);
    } catch {
      return json({ ok: false, error: "resend_unreachable" }, 502, cors);
    }
  }
};

// Non-order site forms (payment sent, international request, order status, restock, review, lab vote, lab fund,
// product request). The text is sent unchanged so the BOH reads it exactly like the FormSubmit message.
async function sendFormNotice(payload, env, cors, fetchImpl) {
  const bad = validateForm(payload);
  if (bad) return json({ ok: false, error: bad }, 400, cors);
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  if (!apiKey) return json({ ok: false, error: "mailer_not_configured" }, 503, cors);
  const subject = cleanSingleLine(payload.subject, 200);
  const text = String(payload.text);
  const email = cleanSingleLine(payload.email || "", 160);
  const body = {
    from: env.FROM_EMAIL || "Novrix Labs <notices@novrixlabs.shop>",
    to: [env.OWNER_EMAIL || "novrixlabs@gmail.com"],
    subject,
    html: buildFormNoticeHtml({ ...payload, subject, text }),
    text,
    tags: [{ name: "kind", value: payload.kind }]
  };
  if (EMAIL_RE.test(email)) body.reply_to = email;
  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": await formIdempotencyKey(payload.kind, subject, text) },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) return json({ ok: false, error: "resend_error", status: res.status }, 502, cors);
    return json({ ok: true, id: data.id, kind: payload.kind }, 200, cors);
  } catch {
    return json({ ok: false, error: "resend_unreachable" }, 502, cors);
  }
}
