-- novrix-orders D1 schema (idempotent)
CREATE TABLE IF NOT EXISTS orders (
  ref TEXT PRIMARY KEY,              -- NXW-XXXXXXXX (Worker reference; NOT the NVL-26-NN order number, NOT the pay code)
  created_at INTEGER NOT NULL,       -- unix ms
  dkey TEXT NOT NULL,                -- duplicate key: sha256(cart + contact + delivery mode)
  pay_code TEXT NOT NULL,
  order_number TEXT,                 -- NVL-26-NN when known (the site does not assign it; BOH does)
  delivery_mode TEXT NOT NULL,       -- ship | std | pickup
  name TEXT, phone TEXT, email TEXT,
  order_total REAL NOT NULL,
  item_count INTEGER NOT NULL,
  payload TEXT NOT NULL,             -- the validated JSON body as received
  origin TEXT, ip_hash TEXT,
  test INTEGER NOT NULL DEFAULT 0,   -- 1 = came from a preview/test origin; never forwarded
  dup_hits INTEGER NOT NULL DEFAULT 0,
  fwd_status TEXT NOT NULL,          -- unset | pending | ok | failed | skipped_test
  fwd_attempts INTEGER NOT NULL DEFAULT 0,
  fwd_next_at INTEGER,
  fwd_last TEXT,
  fwd_ok_at INTEGER
);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_fwd ON orders(fwd_status, fwd_next_at);
CREATE TABLE IF NOT EXISTS dedupe (dkey TEXT PRIMARY KEY, ref TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL, msg TEXT, src TEXT, line INTEGER, col INTEGER,
  stack TEXT, page TEXT, lang TEXT, vw INTEGER, ua TEXT, sr REAL, origin TEXT, ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS errors_at ON errors(at);
