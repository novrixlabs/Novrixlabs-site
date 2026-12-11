// Minimal D1 stand-in on node:sqlite (real SQLite semantics: ON CONFLICT ... RETURNING, ?N params).
import { DatabaseSync } from "node:sqlite";
import fs from "fs";
export function fakeD1(schemaPath) {
  const db = new DatabaseSync(":memory:"); db.exec(fs.readFileSync(schemaPath, "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { const r = db.prepare(sql).all(...args); return r[0] ?? null; },
    all: async () => ({ results: db.prepare(sql).all(...args), success: true }),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; }, _db: db };
}
