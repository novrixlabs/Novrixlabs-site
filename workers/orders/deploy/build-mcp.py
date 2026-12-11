#!/usr/bin/env python3
"""Writes private/deploy.js for the Cloudflare MCP `execute` tool: applies the D1 schema, PUTs the novrix-orders Worker
(modules worker.js + us.js, D1 binding, vars, secrets), sets the */5 cron and enables workers.dev. Secrets are read from
private/secrets.json and never printed. The output file is 0600; delete it after the run."""
import json, os
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D1 = "ad31a03a-97c5-4495-b5d4-9f8a1f3c72a1"; NAME = "novrix-orders"
sec = json.load(open(H + "/private/secrets.json"))
vars_ = {"ALLOWED_ORIGINS": "https://novrixlabs.shop,https://www.novrixlabs.shop,https://novrix-site-preview.novrixlabs.workers.dev",
         "LIVE_ORIGINS": "https://novrixlabs.shop,https://www.novrixlabs.shop"}
bindings = [{"type": "d1", "name": "DB", "id": D1}] + [{"type": "plain_text", "name": k, "text": v} for k, v in vars_.items()] + \
           [{"type": "secret_text", "name": k, "text": v} for k, v in sec.items()]
# BOH_WEBHOOK_URL / BOH_WEBHOOK_SECRET intentionally NOT set (Omar's receiver is not built yet).
meta = {"main_module": "worker.js", "compatibility_date": "2026-11-01", "bindings": bindings}
js = """async () => {
  const schema = %s;
  const q = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/d1/database/%s/query`, body:{sql: schema}});
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(%s)], {type:"application/json"}));
  form.append("worker.js", new Blob([%s], {type:"application/javascript+module"}), "worker.js");
  form.append("us.js", new Blob([%s], {type:"application/javascript+module"}), "us.js");
  const r = await cloudflare.request({method:"PUT", path:`/accounts/${accountId}/workers/scripts/%s`, body: form});
  const c = await cloudflare.request({method:"PUT", path:`/accounts/${accountId}/workers/scripts/%s/schedules`, body:[{cron:"*/5 * * * *"}]});
  const s = await cloudflare.request({method:"POST", path:`/accounts/${accountId}/workers/scripts/%s/subdomain`, body:{enabled:true, previews_enabled:false}});
  return {schema: q.success, put: r.success, etag: r.result && r.result.etag, cron: c.result, workers_dev: s.result};
}""" % (json.dumps(open(H + "/src/schema.sql").read()), D1, json.dumps(meta), json.dumps(open(H + "/src/worker.js").read()), json.dumps(open(H + "/src/us.js").read()), NAME, NAME, NAME)
out = H + "/private/deploy.js"; open(out, "w").write(js); os.chmod(out, 0o600); print("wrote", out, len(js), "bytes")
