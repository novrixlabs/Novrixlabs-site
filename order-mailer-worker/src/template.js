const EXCLUDED_SUBSTRINGS = [
  "testosterone", "nvleq", "anavar", "havoc", "trenbolone", "nandrolone",
  "boldenone", "oxandrolone", "masteron", "primobolan", "semaglutide",
  "cockbomb", "somatropin", "191aa", "nvl-h", "j2941", "hulk", "nightfall", "hgh"
];
const EXCLUDED_KEEP = ["testagen"];
const IU_DOSE_RE = /\b\d+(?:\.\d+)?\s*iu\b/i;

export function hasExcludedTerm(text = "") {
  let s = String(text || "").toLowerCase();
  for (const k of EXCLUDED_KEEP) s = s.split(k).join(" ");
  if (EXCLUDED_SUBSTRINGS.some((tok) => s.includes(tok))) return true;
  if (IU_DOSE_RE.test(s) && !s.includes("hcg")) return true;
  return false;
}

export function escHtml(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function cleanSingleLine(v, maxLen = 200) {
  return String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, maxLen);
}

export function usd(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "$0";
  const r = Math.round(num * 100) / 100;
  return Number.isInteger(r) ? `$${r}` : `$${r.toFixed(2)}`;
}

/**
 * Ensures the plain-text body preserves every exact field label required by
 * novrix-boh/app/boh/inbound.py (Name, Phone, Email, Delivery, Payment,
 * Payment code, Items, Subtotal, Shipping, Order total, Amount to send, etc.).
 */
export function buildOrderText(payload) {
  if (typeof payload.text === "string" && payload.text.trim()) {
    // Normalize CRLF and neutralize literal "message:" inside customer notes so
    // inbound.py's `body.split("message:", 1)[-1]` never truncates header fields.
    return payload.text
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/^(Notes:\s*.*?)\bmessage:/gim, "$1msg:");
  }
  const c = payload.customer || {};
  const p = payload.payment || {};
  const t = payload.totals || {};
  const items = Array.isArray(payload.items) ? payload.items : [];
  const lines = [
    "NOVRIX ORDER" + (payload.vip ? " (VIP code used)" : ""),
    "",
    "Name: " + cleanSingleLine(c.name, 120),
    "Phone: " + cleanSingleLine(c.phone, 40),
    "Email: " + cleanSingleLine(c.email || "-", 160),
    "Delivery: " + cleanSingleLine(c.delivery || "2-Day Air", 60),
    c.pickup ? "Pickup: " + cleanSingleLine(c.pickup, 120) : null,
    c.deliveryMode !== "pickup" && c.address ? "Address: " + cleanSingleLine(c.address, 240) : null,
    "Payment: " + cleanSingleLine(p.method || "-", 60),
    "Payment code: " + cleanSingleLine(payload.payCode, 16),
    "Research use only: confirmed by customer",
    p.cryptoTx ? "Crypto transaction: " + cleanSingleLine(p.cryptoTx, 120) : null,
    c.notes ? "Notes: " + cleanSingleLine(c.notes, 500).replace(/\bmessage:/gi, "msg:") : null,
    c.standingOrderDays ? "Standing order: every " + cleanSingleLine(c.standingOrderDays, 20) + " days" : null,
    "",
    payload.kitLine ? cleanSingleLine(payload.kitLine, 120) : null,
    "Items:",
    ...items.map((it) => `- ${Number(it.qty) || 1}x ${cleanSingleLine(it.name, 120)} @ ${usd(it.unitPrice)} = ${usd(it.lineTotal ?? (Number(it.qty) || 1) * (Number(it.unitPrice) || 0))}`),
    "",
    "Subtotal: " + usd(t.subtotal),
    t.vipSavings ? `VIP savings: -${usd(t.vipSavings)} (regular ${usd(t.regularTotal)})` : null,
    t.dealSavings ? `Deal of the Month savings: -${usd(t.dealSavings)} (regular ${usd(t.regularTotal)})` : null,
    t.promoPct ? `${cleanSingleLine(t.promoName, 60)} (${t.promoPct}% off): -${usd(t.promoDiscount)}` : null,
    t.referralCode ? `Referral ${cleanSingleLine(t.referralCode, 24)}: -${usd(t.referralDiscount || 0)}` : null,
    t.standingOrderDiscount ? `Standing order ${t.standingOrderPct}% (${cleanSingleLine(t.standingOrderCode, 24)}): -${usd(t.standingOrderDiscount)}` : null,
    "Shipping: " + (t.shipping ? usd(t.shipping) : t.firstOrderFreeShip ? "Free (first order)" : "Free"),
    t.firstOrderFreeShip ? "First order: free shipping" : null,
    t.credsDiscount ? `Nov Creds${t.credsCode ? ` (${cleanSingleLine(t.credsCode, 24)})` : ""}: -${usd(t.credsDiscount)}` : null,
    "Order total: " + usd(t.orderTotal),
    p.feePct ? `Payment fee (${p.feePct}%): ${usd(p.feeAmount)}` : null,
    "Amount to send: " + usd(p.amountDue ?? t.orderTotal)
  ].filter((x) => x !== null);
  return lines.join("\n") + (c.foundUs ? "\nFound us: " + cleanSingleLine(c.foundUs, 80) : "");
}

function parseFieldRowsFromText(text) {
  const rows = [];
  const itemRows = [];
  const totalRows = [];
  let inItems = false;
  let afterItems = false;
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line || /^NOVRIX ORDER/i.test(line)) continue;
    if (/^Items:$/i.test(line)) { inItems = true; continue; }
    if (inItems) {
      const m = line.match(/^[-•*]?\s*(\d+)\s*[x×]\s*(.+?)\s*@\s*(\$[\d.,]+)(?:\s*=\s*(\$[\d.,]+))?$/i);
      if (m) {
        itemRows.push({ qty: m[1], name: m[2], unit: m[3], total: m[4] || m[3] });
        continue;
      }
      if (/^Subtotal:/i.test(line)) { inItems = false; afterItems = true; }
    }
    const colon = line.indexOf(":");
    if (colon > 0) {
      const label = line.slice(0, colon).trim();
      const value = line.slice(colon + 1).trim();
      if (afterItems && !/^Found us$/i.test(label)) totalRows.push({ label, value });
      else rows.push({ label, value });
    }
  }
  return { rows, itemRows, totalRows };
}

export function buildOrderNoticeHtml(payload, plainText) {
  const e = escHtml;
  const c = payload.customer || {};
  const p = payload.payment || {};
  const t = payload.totals || {};
  const parsed = parseFieldRowsFromText(plainText);

  const payCode = cleanSingleLine(payload.payCode || "", 16);
  const orderTotal = t.orderTotal != null ? usd(t.orderTotal) : (parsed.totalRows.find((r) => /^Order total$/i.test(r.label))?.value || "-");
  const amountDue = p.amountDue != null ? usd(p.amountDue) : (parsed.totalRows.find((r) => /^Amount to send$/i.test(r.label))?.value || orderTotal);
  const custName = cleanSingleLine(c.name || parsed.rows.find((r) => /^Name$/i.test(r.label))?.value || "Customer", 120);
  const delivery = cleanSingleLine(c.delivery || parsed.rows.find((r) => /^Delivery$/i.test(r.label))?.value || "-", 80);
  const payMethod = cleanSingleLine(p.method || parsed.rows.find((r) => /^Payment$/i.test(r.label))?.value || "-", 80);
  const isTest = Boolean(payload.test);
  const langTag = payload.lang === "es" ? "Checkout: ES" : "";

  const detailHtml = parsed.rows.map((r) => `
    <tr>
      <td style="padding:7px 0;border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#9b9aaf;width:138px;vertical-align:top;">${e(r.label)}</td>
      <td style="padding:7px 0;border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#ecebf5;font-weight:${/^(Name|Payment code|Delivery|Payment)$/i.test(r.label) ? "700" : "400"};vertical-align:top;">${e(r.value)}</td>
    </tr>`).join("");

  const itemsList = Array.isArray(payload.items) && payload.items.length
    ? payload.items.map((it) => ({
        qty: String(it.qty ?? 1),
        name: cleanSingleLine(it.name, 120),
        unit: usd(it.unitPrice),
        total: usd(it.lineTotal ?? (Number(it.qty) || 1) * (Number(it.unitPrice) || 0))
      }))
    : parsed.itemRows;

  const itemsHtml = itemsList.map((it) => `
    <tr>
      <td style="padding:9px 10px;border-bottom:1px solid #242438;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#cdbdff;font-weight:700;width:44px;text-align:center;">${e(it.qty)}x</td>
      <td style="padding:9px 8px;border-bottom:1px solid #242438;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#ffffff;">${e(it.name)}<br><span style="font-size:12px;color:#9b9aaf;">@ ${e(it.unit)} each</span></td>
      <td style="padding:9px 10px;border-bottom:1px solid #242438;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#ecebf5;font-weight:700;text-align:right;white-space:nowrap;">${e(it.total)}</td>
    </tr>`).join("");

  const totalsHtml = parsed.totalRows.map((r) => {
    const isBig = /^(Order total|Amount to send)$/i.test(r.label);
    const isSave = r.value.startsWith("-");
    const valColor = isBig ? "#ffffff" : isSave ? "#6fcf9f" : "#ecebf5";
    const bg = isBig ? "background:#1a182b;" : "";
    return `
      <tr>
        <td style="padding:${isBig ? "10px 12px" : "6px 12px"};${bg}border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:${isBig ? "14px" : "13px"};font-weight:${isBig ? "700" : "400"};color:${isBig ? "#cdbdff" : "#9b9aaf"};">${e(r.label)}</td>
        <td style="padding:${isBig ? "10px 12px" : "6px 12px"};${bg}border-bottom:1px solid #222235;font-family:Arial,Helvetica,sans-serif;font-size:${isBig ? "16px" : "13px"};font-weight:${isBig ? "700" : "600"};color:${valColor};text-align:right;white-space:nowrap;">${e(r.value)}</td>
      </tr>`;
  }).join("");

  const testBanner = isTest
    ? `<tr><td style="padding:10px 24px;background:#2a1b3d;border-bottom:1px solid #9a6bff;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#ffd877;text-align:center;">TEST SAMPLE NOTICE — FAKE DATA — NOT A REAL ORDER</td></tr>`
    : "";

  const badges = [
    payload.vip ? `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 9px;border-radius:999px;background:#2b2314;border:1px solid #b38b37;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;letter-spacing:.08em;color:#ffd877;">VIP CODE</span>` : "",
    langTag ? `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 9px;border-radius:999px;background:#1a192b;border:1px solid #3c3863;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.06em;color:#cdbdff;">${e(langTag)}</span>` : "",
    payload.kitLine ? `<span style="display:inline-block;margin:0 6px 6px 0;padding:3px 9px;border-radius:999px;background:#1d1633;border:1px solid #6b4cd9;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:700;color:#d9c8ff;">${e(payload.kitLine)}</span>` : ""
  ].filter(Boolean).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${e(cleanSingleLine(payload.subject || `New Novrix order – ${custName} – ${orderTotal} – ${payCode}`, 200))}</title>
</head>
<body style="margin:0;padding:0;background:#09090f;color:#ecebf5;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">
    New Novrix order from ${e(custName)} · ${e(amountDue)} · Code ${e(payCode)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;padding:0;background:#09090f;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:580px;background:#12121b;border:1px solid #26263a;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:4px;line-height:4px;font-size:0;background:#9a6bff;background-image:linear-gradient(100deg,#9b4dff 0%,#5d5dff 55%,#2f8cff 100%);">&nbsp;</td>
          </tr>
          ${testBanner}
          <tr>
            <td style="padding:22px 24px 16px;background:#141421;border-bottom:1px solid #252538;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding-right:12px;vertical-align:middle;">
                          <img src="https://novrixlabs.shop/logo.png" width="38" height="45" alt="Novrix Labs" style="display:block;border:0;outline:none;text-decoration:none;">
                        </td>
                        <td style="vertical-align:middle;">
                          <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#9a6bff;font-weight:700;">Novrix Labs · Owner Notice</div>
                          <div style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#ffffff;margin-top:3px;">New Website Order</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <div style="display:inline-block;padding:8px 12px;background:#1b1730;border:1px solid #7f5af0;border-radius:10px;text-align:center;">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#b9a6ff;">Pay Code</div>
                      <div style="font-family:'Courier New',Courier,monospace;font-size:18px;font-weight:700;letter-spacing:.14em;color:#ffffff;margin-top:2px;">${e(payCode)}</div>
                    </div>
                  </td>
                </tr>
              </table>
              ${badges ? `<div style="margin-top:14px;">${badges}</div>` : ""}
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#171724;border:1px solid #282840;border-radius:10px;">
                <tr>
                  <td style="padding:12px 14px;border-right:1px solid #26263a;width:34%;">
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#9b9aaf;">Amount Due</div>
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:#6fcf9f;margin-top:3px;">${e(amountDue)}</div>
                  </td>
                  <td style="padding:12px 14px;border-right:1px solid #26263a;width:33%;">
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#9b9aaf;">Method</div>
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ecebf5;margin-top:4px;">${e(payMethod)}</div>
                  </td>
                  <td style="padding:12px 14px;width:33%;">
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#9b9aaf;">Delivery</div>
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#ecebf5;margin-top:4px;">${e(delivery)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 24px 6px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#9a6bff;font-weight:700;margin-bottom:8px;">Customer &amp; Order Details</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${detailHtml}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:16px 24px 6px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#9a6bff;font-weight:700;margin-bottom:8px;">Items</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#161622;border:1px solid #26263a;border-radius:10px;overflow:hidden;">
                ${itemsHtml}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 24px 20px;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#9a6bff;font-weight:700;margin-bottom:8px;">Totals</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#161622;border:1px solid #26263a;border-radius:10px;overflow:hidden;">
                ${totalsHtml}
              </table>
              <p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#9b9aaf;">
                Note: Pay code <strong style="color:#ecebf5;">${e(payCode)}</strong> is for checkout payment matching; the BOH assigns the sequential <strong style="color:#ecebf5;">NVL-26-NN</strong> order number at import.
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:0;background:#0b0b12;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="height:3px;line-height:3px;font-size:0;background:#9a6bff;background-image:linear-gradient(100deg,#9b4dff 0%,#5d5dff 55%,#2f8cff 100%);">&nbsp;</td>
                </tr>
                <tr>
                  <td align="center" style="padding:20px 24px 8px;">
                    <img src="https://novrixlabs.shop/logo.png" width="42" height="49" alt="Novrix" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;">
                    <span style="display:block;margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:#ffffff;">NOVRIX LABS</span>
                    <span style="display:block;margin:0 0 8px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:13px;color:#cdbdff;">Small batch. Big standards.</span>
                    <a href="https://novrixlabs.shop" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#9a6bff;text-decoration:none;">novrixlabs.shop</a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:8px 24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#7e7d94;">
                    For research use only. Sold for laboratory research, not for human or animal use. 21+ and US only.
                  </td>
                </tr>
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
