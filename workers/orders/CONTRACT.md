# novrix-orders contract (v1)

Updated Dec 11, 2026 for main 9cb2645 (site bundle): the sample below is the real payload from the merged `backend-upgrades` checkout, with `referredBy` and `optIn`. The site also has its own 2-minute client-side duplicate guard; the Worker's 10-minute server-side block is separate and unchanged.

Worker: `novrix-orders` at **https://novrix-orders.novrixlabs.workers.dev** (workers.dev only, not on any novrixlabs.shop route).
Code: `/workspace/novrix-order-worker/src/worker.js` (+ `us.js`, `schema.sql`). Tests: `npm test` (local, 18 tests) and `node test/remote.test.mjs` (deployed, 13 checks).
It **never sends email**. FormSubmit / the order-mailer stay the source of truth while this runs as a dual-write copy.

## 1. Site → Worker: `POST /orders`

- `Content-Type: text/plain;charset=UTF-8` (the site uses this so the browser skips a CORS preflight; the Worker parses the body as JSON either way, `application/json` also works).
- Must come from an allowed `Origin`: `https://novrixlabs.shop`, `https://www.novrixlabs.shop`, `https://novrix-site-preview.novrixlabs.workers.dev`. Anything else (or no Origin) → `403 {"ok":false,"error":"origin_not_allowed"}` with no CORS headers.
- Body ≤ 64 KB. The body is **the exact `orderPayload` object the checkout already sends to the order-mailer** (same keys, same values; the text lines `Delivery:`, `Shipping:`, `Payment code:` etc. are untouched). The site does not add or change anything.

```json
{
  "kind": "order_notice",
  "subject": "New Novrix order – Test Buyer – $50 – KYQL",
  "text": "NOVRIX ORDER\n\nName: Test Buyer\nPhone: 5555550100\nEmail: qa-test@example.invalid\nDelivery: Standard (3–5 days)\nAddress: 1 Test St, Testville, FL 33101\nPayment: Zelle\nPayment code: KYQL\nResearch use only: confirmed by customer\n\nItems:\n- 2x KPV 10mg @ $25 = $50\n\nSubtotal: $50\nShipping: Free\nOrder total: $50\nAmount to send: $50\nFound us: Friend/referral\nReferred by: Maria Lopez\nMarketing opt-in: yes\nAcknowledged: Terms + lyophilized powder",
  "payCode": "KYQL",
  "vip": false,
  "kitLine": "",
  "lang": "en",
  "customer": {
    "name": "Test Buyer",
    "phone": "5555550100",
    "email": "qa-test@example.invalid",
    "delivery": "Standard (3–5 days)",
    "deliveryMode": "std",
    "pickup": "",
    "address": "1 Test St, Testville, FL 33101",
    "notes": "",
    "standingOrderDays": "",
    "foundUs": "Friend/referral",
    "referredBy": "Maria Lopez",
    "optIn": true,
    "ruoConfirmed": true
  },
  "payment": {
    "method": "Zelle",
    "methodKey": "zelle",
    "feePct": 0,
    "feeAmount": 0,
    "amountDue": 50,
    "cryptoTx": ""
  },
  "items": [
    {
      "name": "KPV 10mg",
      "qty": 2,
      "unitPrice": 25,
      "lineTotal": 50
    }
  ],
  "totals": {
    "subtotal": 50,
    "regularTotal": 50,
    "vipSavings": 0,
    "dealSavings": 0,
    "promoName": "",
    "promoPct": 0,
    "promoDiscount": 0,
    "referralCode": "",
    "referralDiscount": 0,
    "standingOrderPct": 0,
    "standingOrderCode": "",
    "standingOrderDiscount": 0,
    "codeName": "",
    "codePct": 0,
    "codeDiscount": 0,
    "shipping": 0,
    "firstOrderFreeShip": false,
    "credsCode": "",
    "credsDiscount": 0,
    "orderTotal": 50
  }
}
```

Field notes
| field | rule (server-side) |
|---|---|
| `kind` | must be `"order_notice"` |
| `subject` | starts with `New Novrix order` |
| `text` | the plain-text order exactly as FormSubmit/the mailer get it (≤ 20 KB). Must contain the lines `NOVRIX ORDER`, `Name:`, `Phone:`, `Delivery:`, `Payment code: <payCode>`, `Items:`, `Shipping:`, `Order total:` |
| `payCode` | the 4-character pay code, `[A-HJ-NP-Z2-9]{4}`. Not the order number |
| `orderNumber` | optional. The site does **not** assign one (the back office assigns `NVL-26-NN`, highest + 1). If present it must match `NVL-\d\d-\d\d(\d)?`; stored as `order_number` |
| `customer.deliveryMode` | `ship` (2-Day Air) \| `std` (Standard) \| `pickup` |
| `customer.delivery` | the label as on the `Delivery:` line |
| `customer.name` | first + last (2+ words) |
| `customer.phone` | ≥ 10 digits |
| `customer.email` | **required and valid for shipped orders** (`ship`, `std`); optional for `pickup` (phone-only pickup is accepted) |
| `customer.address` | shipped orders only; must pass the same US check as the checkout (`usAddr`, copied byte-for-byte from index.html), US only |
| `customer.ruoConfirmed` | must be `true` |
| `customer.referredBy` | optional string ≤ 200. The site (bundle, live since 9cb2645) adds it only when "Friend/referral" is picked and a name was typed; the same name also appears in `text` as `Referred by: <name>` |
| `customer.optIn` | optional boolean. The site adds `optIn: true` only when the "Send me restock and sale notes" box is ticked (unchecked by default); otherwise the key is absent. `text` then has the line `Marketing opt-in: yes`. A non-boolean value is rejected (`customer.optIn`) |
| `items[]` | 1–60 lines; `name` ≤ 80, `qty` integer 1–500, `unitPrice`/`lineTotal` numbers ≥ 0. Optional extras pass through (`freeQty`, `freeValue`, `groupedQty`, `dayDealPct`, `dayDealUnitPrice`). Excluded products are rejected (`items.N.excluded`), incl. any IU dose except HCG |
| `totals` | object with numbers `subtotal`, `shipping`, `orderTotal` (others pass through: `regularTotal`, `vipSavings`, `dealSavings`, `promo*`, `calendar*`, `referralCode`, `referralDiscount`, `standingOrder*`, `code*`, `firstOrderFreeShip`, `credsCode`, `credsDiscount`) |
| `payment` | `method` string, `amountDue` number (also `methodKey`, `feePct`, `feeAmount`, `cryptoTx`) |
| `vip`, `crew`, `kitLine`, `lang` | pass through |

The Worker does not recompute prices; it stores what the checkout calculated (pricing rules stay in index.html only).

Responses
| status | body | meaning |
|---|---|---|
| 201 | `{"ok":true,"ref":"NXW-7K3P9Q2D","duplicate":false}` | stored |
| 200 | `{"ok":true,"ref":"<original ref>","duplicate":true}` | same cart + same contact within 10 min: nothing new is stored, `dup_hits` +1 on the original |
| 400 | `{"ok":false,"error":"invalid","fields":["customer.email", ...]}` | field names only, never customer data. Also `bad_json` |
| 403 | `origin_not_allowed` | CORS reject |
| 413 | `too_large` | body > 64 KB |
| 429 | `{"ok":false,"error":"rate_limited","retryAfter":N}` + `Retry-After` | more than 8 orders per IP per 10-min window |

`ref` (`NXW-` + 8 Crockford base32 chars) is the Worker's own reference. It is **not** the `NVL-26-NN` order number and **not** the 4-char pay code.

**Duplicate key** = SHA-256 of `{cart: sorted [lowercased name, qty], email (lowercased), phone (last 10 digits), deliveryMode}`. The pay code is deliberately not part of it (a re-tap can carry a new code). The claim is atomic (`INSERT … ON CONFLICT … WHERE created_at < now-10min RETURNING`), so two simultaneous taps still give one order.

**Test flag**: an order whose Origin is not novrixlabs.shop/www (e.g. the preview host), or with `"test": true`, is stored with `test = 1` and is **never forwarded**.

## 2. Worker → back office webhook (Omar's receiving end)

Sent only when both Worker settings exist: `BOH_WEBHOOK_URL` (plain var) and `BOH_WEBHOOK_SECRET` (secret). **Both set since Dec 11, 2026** (receiver: `https://novrix-boh-svc.novrixlabs.workers.dev/svc/order-webhook`, HMAC v1 as below, verified against the receiver source `cf/src/intake.js`). Orders stored while the settings were unset have `fwd_status = "unset"` and are not replayed (they reached the back office by email).

Before sending, the Worker mirrors the receiver's text parser: if the payload `items` differ from the `- Nx Name @ $price` rows in `text` (e.g. a promo that splits one cart line into several priced rows, including $0 free rows), the forwarded copy's `items` are rebuilt from those rows (the stored copy is untouched; `fwd_last` gets `items_from_text`). A `totals.orderTotal` / `payment.amountDue` that disagrees with the text is sent as is and noted as `mismatch:orderTotal` / `mismatch:amountDue` (the receiver holds it for the owner, no number).

The Worker runs with the `global_fetch_strictly_public` compatibility flag: without it a Worker-to-Worker `fetch()` to another workers.dev URL in the same account fails with Cloudflare error 1042 (the first ping hit exactly that).

`POST /admin/webhook-ping` (Bearer ADMIN_TOKEN) sends one synthetic signed ping with `source.test:true` and ref `NXW-TE5TP1NG`, stores nothing, and returns the receiver's status and a one-line summary.

`POST <BOH_WEBHOOK_URL>` with `Content-Type: application/json` and body:

```json
{
  "v": 1,
  "event": "order.created",
  "ref": "NXW-91R3EYTN",
  "idempotencyKey": "NXW-91R3EYTN",
  "createdAt": "2026-12-11T04:16:02.512Z",
  "attempt": 1,
  "source": {
    "origin": "https://www.novrixlabs.shop",
    "test": false,
    "worker": "novrix-orders@1.0.0"
  },
  "order": "<the order object above, exactly as the site sent it>"
}
```

Headers
| header | value |
|---|---|
| `X-Novrix-Event` | `order.created` |
| `Idempotency-Key` | the `ref` (same on every retry) |
| `X-Novrix-Delivery` | random UUID per attempt (for logs only) |
| `X-Novrix-Timestamp` | unix seconds when this attempt was signed |
| `X-Novrix-Signature` | `v1=` + lowercase hex **HMAC-SHA256**(key = `BOH_WEBHOOK_SECRET`, message = `<X-Novrix-Timestamp>` + `.` + `<raw request body bytes>`) |

Receiver must:
1. Recompute the HMAC over the **raw** body (before JSON parsing) and compare in constant time; reject on mismatch (401).
2. Reject if `|now − X-Novrix-Timestamp| > 300 s` (replay guard).
3. De-duplicate on `Idempotency-Key` / `ref`: if already seen, answer **200** (or 409) without creating a second order. Also expect the email copy of the same order (same `payCode`) while dual-write runs, so match on `payCode` + contact too.
4. Answer 2xx within 10 s. Assign the `NVL-26-NN` number on the back-office side as today (never reuse; NVL-26-17 retired; rolls to NVL-27-01 on Jan 1, 2027).

Python check (for the receiver):
```python
import hmac, hashlib, time
def verify(secret: bytes, ts: str, raw: bytes, sig: str) -> bool:
    if abs(time.time() - int(ts)) > 300: return False
    want = "v1=" + hmac.new(secret, ts.encode() + b"." + raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, sig)
```

Retry behaviour
- Attempt 1 is right after the order is stored (in the background; the site's response does not wait for it).
- One sender at a time: an attempt first claims the row with a 2-minute lease (atomic UPDATE), so the first background attempt and the cron can never both send.
- 2xx or 409 → `ok`, never sent again.
- 408, 425, 429, 5xx, timeout (10 s) or network error → retried by the Worker's cron (`*/5 * * * *`) after 1, 5, 15, 60, 180, 360, 720, 1440 minutes (9 attempts over ~1.9 days, 5-min granularity), then `failed`.
- Any other 4xx → `failed` at once (permanent; fix the receiver, then replay by hand). **422 = the receiver found an excluded item**: `failed`, never retried, `fwd_last` = `http 422 excluded_item` (visible in `/orders/summary`).
- Each attempt has the same body except `attempt`, a new timestamp/signature and a new `X-Novrix-Delivery`.

## 3. Client errors: `POST /errors`

Same Origin rule and content type. Body ≤ 8 KB:
```json
{"v":1,"type":"error","msg":"Cannot read properties of null (reading 'x')","src":"https://www.novrixlabs.shop/","line":3323,"col":45,"stack":"…","page":"/","lang":"en","vw":390,"sr":0.25}
```
- `type`: `error` | `unhandledrejection` | `checkout_send_fail` (mailer and FormSubmit both failed, mailto shown) | `orders_worker_fail` | `orders_worker_reject` | `csp`.
- Site side: `error`/`unhandledrejection` sampled at 25 %, checkout and Worker failures at 100 %; max 5 events per page view; emails and long digit runs masked; query strings dropped; `Script error.` and ResizeObserver noise skipped.
- Server side: masks again, stores only a browser family (`ios/safari`), a salted IP hash, no raw IP. Rate limit 40 per IP per 10 min. Kept 30 days.
- `202 {"ok":true}`.

## 4. Admin reads (secret)

`Authorization: Bearer <ADMIN_TOKEN>` (Worker secret; copy in `/workspace/novrix-order-worker/private/secrets.json`, 0600, never printed). Wrong/missing → 401. 30 requests per IP per 10 min.
- `GET /errors/summary?days=7` → counts by type (with sample-weighted estimate), top 25 messages, per-day counts (ET).
- `GET /orders/summary?limit=20` → recent refs with pay code, mode, total, item count, test, dup hits, forward status. No names, emails or addresses.
- `GET /health` (public) → `{"ok":true,"service":"novrix-orders","storage":"d1","webhook":false,"sendsEmail":false}`.

## 5. Storage

Cloudflare **D1** database `novrix-orders` (`ad31a03a-97c5-4495-b5d4-9f8a1f3c72a1`), tables `orders`, `dedupe`, `rl`, `errors` (`src/schema.sql`). D1 rather than KV because duplicate blocking and per-IP counters need atomic read-modify-write (KV is eventually consistent and allows 1 write/s per key), and summaries need SQL `GROUP BY`. Orders keep the full validated JSON (`payload`) plus indexed columns. Cron also deletes expired rate-limit rows, dedupe rows > 1 day and error rows > 30 days. Orders are kept until the owner sets a retention rule.

## 6. Settings

| name | type | value today |
|---|---|---|
| `DB` | D1 binding | novrix-orders |
| `ALLOWED_ORIGINS` | var | novrixlabs.shop, www, novrix-site-preview.novrixlabs.workers.dev |
| `LIVE_ORIGINS` | var | novrixlabs.shop, www (only these are non-test) |
| `ADMIN_TOKEN` | secret | set |
| `IP_SALT` | secret | set |
| `BOH_WEBHOOK_URL` | var | set (Omar's receiver) |
| `BOH_WEBHOOK_SECRET` | secret | set (64 hex, shared only with the receiver) |
