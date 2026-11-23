// Owner notices for the site's non-order forms (moved off FormSubmit). The plain-text part is the site's exact
// FormSubmit "message" text, byte for byte, so the BOH importer reads it the same way it reads FormSubmit today.
import { escHtml, cleanSingleLine, hasExcludedTerm } from "./template.js";

// prefix = how the site builds the subject today; need = labels the text must contain (same labels the BOH reads).
export const FORM_KINDS = {
  payment_sent:    { prefix: "Payment sent \u2013 ",                 title: "Payment Sent",                need: ["PAYMENT SENT", "Payment code:", "Method:", "Amount:"], chip: ["Pay Code", "Payment code"] },
  intl_request:    { prefix: "International order request \u2013 ", title: "International Order Request", need: ["INTERNATIONAL ORDER REQUEST", "Name:", "Email:", "Items:"], chip: ["Status", null, "Needs approval"] },
  order_status:    { prefix: "Order status \u2013 ",                 title: "Order Status Request",        need: ["Order:", "Email:"], chip: ["Order", "Order"] },
  restock:         { prefix: "Restock alert \u2013 ",                title: "Restock Alert Request",       need: ["Email:"], chip: ["Alert", null, "Back in stock"] },
  review:          { prefix: "Review \u2013 ",                       title: "New Review",                  need: ["Stars:", "Name:", "Review:"], chip: ["Stars", "Stars"] },
  lab_vote:        { prefix: "Lab vote \u2013 ",                     title: "Lab Vote",                    need: ["LAB VOTE", "Vote:", "Email:"], chip: ["Round", "Round"] },
  lab_fund:        { prefix: "Lab fund \u2013 ",                     title: "Lab Fund Pledge",             need: ["LAB FUND PLEDGE", "Amount:", "Payment code:"], chip: ["Pay Code", "Payment code"] },
  product_request: { prefix: "Product request: ",                    title: "Product Request",             need: ["Product:", "Vials:", "Email:"], chip: ["Request", null, "New product"] }
};

const FIELD_RE = /^\s*([A-Za-z][A-Za-z /#()%0-9-]{0,30}):\s*(.*)$/;

export function validateForm(payload) {
  if (!payload || typeof payload !== "object") return "invalid_payload";
  const kind = String(payload.kind || "");
  const K = FORM_KINDS[kind];
  if (!K) return "invalid_kind";
  const subject = cleanSingleLine(payload.subject || "", 200);
  if (!subject.startsWith(K.prefix) || subject.length <= K.prefix.length) return "invalid_subject";
  if (typeof payload.text !== "string" || !payload.text.trim() || payload.text.length > 8000) return "invalid_text";
  for (const label of K.need) if (!payload.text.includes(label)) return "missing_fields";
  if (hasExcludedTerm(subject) || hasExcludedTerm(payload.text)) return "excluded_item";
  return "";
}

// Text -> rows ("Label: value"), sections ("Review:" / "Items:" followed by lines) and plain paragraphs.
export function parseFormText(text) {
  const out = [];
  let sec = null;
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { sec = null; continue; }
    const m = line.match(FIELD_RE);
    if (sec && !(m && m[2] && !/^[-•*]/.test(line.trim()))) { sec.lines.push(line.trim()); continue; }
    if (m && !m[2]) { sec = { type: "section", label: m[1], lines: [] }; out.push(sec); continue; }
    if (m) { out.push({ type: "row", label: m[1], value: m[2] }); continue; }
    out.push({ type: "para", text: line.trim() });
  }
  return out;
}

export function formFieldValue(text, label) {
  const r = parseFormText(text).find((x) => x.type === "row" && x.label.toLowerCase() === String(label).toLowerCase());
  return r ? r.value : "";
}

export function buildFormNoticeHtml(payload) {
  const e = escHtml;
  const K = FORM_KINDS[payload.kind];
  const subject = cleanSingleLine(payload.subject || "", 200);
  const text = String(payload.text || "");
  const parts = parseFormText(text);
  const [chipLabel, chipField, chipFixed] = K.chip;
  let chipValue = chipFixed || (chipField ? formFieldValue(text, chipField) : "") || "-";
  if (payload.kind === "review") { const n = Math.max(0, Math.min(5, parseInt(chipValue, 10) || 0)); chipValue = "\u2605".repeat(n) + "\u2606".repeat(5 - n); }
  const isTest = Boolean(payload.test);
  const row = (label, value, strong) => `
                <tr>
                  <td style="padding:7px 0;border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#9b9aaf;width:150px;vertical-align:top;">${e(label)}</td>
                  <td style="padding:7px 0;border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#ecebf5;font-weight:${strong ? "700" : "400"};vertical-align:top;word-break:break-word;">${e(value)}</td>
                </tr>`;
  const body = parts.map((p) => {
    if (p.type === "row") return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${row(p.label, p.value, /^(Name|Payment code|Order|Vote|Amount|Product|Stars)$/i.test(p.label))}</table>`;
    if (p.type === "section") return `
              <div style="margin:14px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#9a6bff;font-weight:700;">${e(p.label)}</div>
              <div style="padding:12px 14px;background:#161622;border:1px solid #26263a;border-radius:10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#ecebf5;">${p.lines.map((l) => e(l)).join("<br>") || "-"}</div>`;
    return `<p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#cdbdff;">${e(p.text)}</p>`;
  }).join("");
  const testBanner = isTest ? `<tr><td style="padding:10px 24px;background:#2a1b3d;border-bottom:1px solid #9a6bff;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#ffd877;text-align:center;">TEST SAMPLE NOTICE \u2014 FAKE DATA \u2014 NOT REAL</td></tr>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${e(subject)}</title>
<style>@media only screen and (max-width:480px){.nx-hdcell{display:block!important;width:auto!important}.nx-chipcell{display:block!important;width:auto!important;text-align:left!important;padding-top:12px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#09090f;color:#ecebf5;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${e(K.title)} \u00b7 ${e(subject)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;padding:0;background:#09090f;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px;background:#12121b;border:1px solid #26263a;border-radius:14px;overflow:hidden;">
          <tr><td style="height:4px;line-height:4px;font-size:0;background:#9a6bff;background-image:linear-gradient(100deg,#9b4dff 0%,#5d5dff 55%,#2f8cff 100%);">&nbsp;</td></tr>
          ${testBanner}
          <tr>
            <td style="padding:22px 24px 16px;background:#141421;border-bottom:1px solid #252538;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td class="nx-hdcell" style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                      <td style="padding-right:12px;vertical-align:middle;"><img src="https://novrixlabs.shop/logo.png" width="38" height="45" alt="Novrix Labs" style="display:block;border:0;outline:none;text-decoration:none;"></td>
                      <td style="vertical-align:middle;">
                        <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#9a6bff;font-weight:700;">Novrix Labs \u00b7 Owner Notice</div>
                        <div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#ffffff;margin-top:3px;">${e(K.title)}</div>
                      </td>
                    </tr></table>
                  </td>
                  <td class="nx-chipcell" align="right" style="vertical-align:middle;">
                    <div style="display:inline-block;padding:8px 12px;background:#1b1730;border:1px solid #7f5af0;border-radius:10px;text-align:center;">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#b9a6ff;">${e(chipLabel)}</div>
                      <div style="font-family:${chipField === "Payment code" ? "'Courier New',Courier,monospace;letter-spacing:.14em" : "Arial,Helvetica,sans-serif"};font-size:16px;font-weight:700;color:${payload.kind === "review" ? "#ffd877" : "#ffffff"};margin-top:2px;white-space:nowrap;">${e(chipValue)}</div>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px 18px;">
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:0;background:#0b0b12;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr><td style="height:3px;line-height:3px;font-size:0;background:#9a6bff;background-image:linear-gradient(100deg,#9b4dff 0%,#5d5dff 55%,#2f8cff 100%);">&nbsp;</td></tr>
                <tr>
                  <td align="center" style="padding:20px 24px 8px;">
                    <img src="https://novrixlabs.shop/logo.png" width="42" height="49" alt="Novrix" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;">
                    <span style="display:block;margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:#ffffff;">NOVRIX LABS</span>
                    <span style="display:block;margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:13px;color:#cdbdff;">Small batch. Big standards.</span>
                    <a href="https://novrixlabs.shop" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#9a6bff;text-decoration:none;">novrixlabs.shop</a>
                  </td>
                </tr>
                <tr><td align="center" style="padding:8px 24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#7e7d94;">For research use only. Sold for laboratory research, not for human or animal use. 21+ and US only.</td></tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function formIdempotencyKey(kind, subject, text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(kind + "\n" + subject + "\n" + text));
  return "form/" + kind + "/" + [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
