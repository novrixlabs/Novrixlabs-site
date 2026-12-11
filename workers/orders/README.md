# novrix-orders (order intake + client error log)

Test-only Worker at https://novrix-orders.novrixlabs.workers.dev. Not attached to novrixlabs.shop. Sends no email.
Full spec: [CONTRACT.md](CONTRACT.md).

- `src/worker.js` routes: `POST /orders`, `POST /errors`, `GET /health`, `GET /errors/summary` + `GET /orders/summary` (Bearer ADMIN_TOKEN), cron `*/5` for webhook retries and cleanup.
- `src/us.js` US-address check copied byte-for-byte from index.html (re-copy if the checkout's check changes).
- Storage: D1 `novrix-orders` (`src/schema.sql`).
- Tests: `npm test` (node:sqlite stands in for D1, webhook is a local stub) and `node test/remote.test.mjs` (deployed Worker, preview Origin, so rows are `test=1`, never forwarded).
- Deploy (box): `python3 deploy/build-mcp.py` → Cloudflare MCP `execute` with `code=$file:/workspace/novrix-order-worker/private/deploy.js` → `rm private/deploy.js`. Secrets live in `private/` (0600, not in git).

Forwarding is on (Dec 11, 2026): `python3 deploy/build-mcp.py` adds `BOH_WEBHOOK_URL` (var) and `BOH_WEBHOOK_SECRET` (secret, read from the receiver's secret file, newline stripped); `GET /health` shows `"webhook": true`. Ping: `POST /admin/webhook-ping` with the admin token.
