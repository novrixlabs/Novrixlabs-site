# novrix-order-mailer (Cloudflare Worker — Draft / Not Deployed)

Replaces the FormSubmit order-notice path for `novrixlabs.shop` checkout orders so owner order notices (`New Novrix order – ...`) send from `Novrix Labs <notices@novrixlabs.shop>` via Resend to `novrixlabs@gmail.com`, eliminating Gmail Spam classification on FormSubmit mail.

## Scope
- **Owner order notice only** (customer confirmation emails continue to be handled hourly by BOH from `orders@novrixlabs.shop`).
- **Website fallback preserved**: `index.html` posts to this Worker first, and automatically falls back to `formsubmit.co` (and `mailto:` if needed) on any error, timeout, or non-2xx response.

## BOH Importer Compatibility Notes (Read-Only Checklist for Omar)
The plain-text part (`text`) preserves the exact `fullOrder()` field format (`NOVRIX ORDER`, `Name:`, `Phone:`, `Email:`, `Delivery:`, `Payment:`, `Payment code:`, `Items:`, `Subtotal:`, `Shipping:`, `Order total:`, `Amount to send:`, `Referral ...:`, `Nov Creds ...:`, `Kit: ...`).
Before switching live traffic off FormSubmit, update `/workspace/novrix-boh/` (two places):
1. `app/boh/inbound.py` line 59: allow `"novrixlabs.shop" in fr` (or `"notices@novrixlabs.shop" in fr`) alongside `"formsubmit" in fr` when `subj.startswith("New Novrix order")`.
2. The hourly Gmail search query (see `RUNBOOK.md` line 55): add `OR from:notices@novrixlabs.shop` inside the sender filter parentheses.

## Site form notices: `POST /notice` (branch forms-to-worker, not deployed)

The site sends the other owner notices through this Worker too, from notices@novrixlabs.shop to the owner inbox: payment sent, international order request, order status, restock alert, review, lab vote, lab fund and product request. The body is `{kind, subject, text, email}`.

- The plain-text part is the site's FormSubmit `message`, byte for byte. The HTML part is a branded card.
- Reply-To is set to the customer's email.
- The Idempotency-Key is `form/<kind>/<hash>`, so a retried notice never sends twice.
- Bad input or an excluded term returns 400. A missing key returns 503. A Resend error returns 502.
- On any failure the site falls back to FormSubmit. If that also fails, it opens mailto, or for reviews and product requests it shows the error, just as it does today.
- Tests: `node test/forms.test.mjs` (103 checks; Resend is stubbed and nothing is sent).

## Deploying (Owner Action)
1. Create a **sending-only** Resend API key restricted to `novrixlabs.shop`.
2. Deploy this Worker (`npx wrangler deploy` from `order-mailer-worker/`).
3. Set the secret: `npx wrangler secret put RESEND_API_KEY`.
4. Confirm `https://novrix-order-mailer.novrixlabs.workers.dev/health` returns `{"ok":true}`.
