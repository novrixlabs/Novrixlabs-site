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

## Deploying (Owner Action)
1. Create a **sending-only** Resend API key restricted to `novrixlabs.shop`.
2. Deploy this Worker (`npx wrangler deploy` from `order-mailer-worker/`).
3. Set the secret: `npx wrangler secret put RESEND_API_KEY`.
4. Confirm `https://novrix-order-mailer.novrixlabs.workers.dev/health` returns `{"ok":true}`.
