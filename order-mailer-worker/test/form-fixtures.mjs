// TEST fixtures built with the SAME string expressions the site uses (index.html), fake data only.
const money = (n) => "$" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "");
const em = "test.researcher@example.com";
export const FIX = [];
{ const key = "KPV 10mg", v = em, nm = "TEST Alex";
  FIX.push({ kind: "restock", email: v, subject: "Restock alert \u2013 " + key, text: "Please email me when " + key + " is back in stock.\n\nName: " + nm + "\nEmail: " + v }); }
{ const o = "TEST", v = em;
  FIX.push({ kind: "order_status", email: v, subject: "Order status \u2013 " + o, text: "Please send me the status of my order.\n\nOrder: " + o + "\nEmail: " + v }); }
{ const stars = 5, n = "TEST Alex R.", v = em, prod = "BPC-157 10mg", t = "TEST review. Clean vial, fast shipping, report matched the batch.";
  FIX.push({ kind: "review", email: v, subject: "Review – " + stars + "★ – " + n, text: "Stars: " + stars + "\nName: " + n + "\nEmail: " + v + "\nProduct: " + (prod || "-") + "\n\nReview:\n" + t }); }
{ const name = "TEST Alex Rivera", phone = "555-010-0100", addr = "1 Test Street\nToronto, ON M5V 2T6\nCanada", picks = [["KPV 10mg", 2, 35], ["BPC-157 10mg", 1, 35]], grand = 105, ship = 0, REFCODE = "", VIPON = false;
  const body = ["INTERNATIONAL ORDER REQUEST (needs your approval; not an order yet)", "Do not import this as an order. Approve or decline it by replying to the customer.", "", "Name: " + name, "Phone: " + phone, "Email: " + em, "Address: " + addr.replace(/\n+/g, ", "), "Notes: TEST request, fake data" , "Research use only: confirmed by customer", "", "Items:", ...picks.map(([k, q, p]) => "- " + q + "x " + k + " @ " + money(p)), "", "Cart total before shipping: " + money(grand - (ship || 0)), REFCODE ? "Referral code entered: " + REFCODE : null, VIPON ? "VIP code used" : null].filter((x) => x !== null).join("\n");
  FIX.push({ kind: "intl_request", email: em, subject: "International order request \u2013 " + name + " \u2013 needs approval", text: body }); }
{ const PCODE = "TEST", meth = "Zelle", due = 104.5, from = "TEST Alex Rivera", name = "TEST Alex Rivera", pm = "zelle", TXV = "";
  FIX.push({ kind: "payment_sent", email: em, subject: "Payment sent \u2013 " + PCODE, text: "PAYMENT SENT\n\nPayment code: " + PCODE + "\nMethod: " + meth + "\nAmount: " + money(due) + "\nSent from: " + from + "\nName: " + name + "\nEmail: " + (em || "-") + (pm === "crypto" && TXV ? "\nCrypto transaction: " + TXV : "") }); }
{ const F = { round: 3 }, n = "Retatrutide (NVL-R3) 30mg sterility panel", v = em;
  FIX.push({ kind: "lab_vote", email: v, subject: "Lab vote – " + n, text: "LAB VOTE\nRound: " + (F.round || 1) + "\nVote: " + n + "\nEmail: " + v }); }
{ const F = { round: 3 }, tgt = "NVL-R3 30mg sterility panel", n = "TEST Alex Rivera", v = em, amt = 25, code = "TEST";
  FIX.push({ kind: "lab_fund", email: v, subject: "Lab fund – " + code, text: "LAB FUND PLEDGE\nRound: " + (F.round || 1) + "\nTest: " + (tgt || "") + "\nName: " + n + "\nEmail: " + v + "\nAmount: $" + amt + "\nPayment code: " + code }); }
{ const pr = "TEST Selank", mg = "5", vi = "3", nt = "TEST request, fake data";
  FIX.push({ kind: "product_request", email: em, subject: "Product request: " + pr.slice(0, 50) + " " + mg.slice(0, 12) + " × " + vi, text: "Product request\n\nProduct: " + pr + "\nVials: " + vi + "\nMilligrams per vial: " + mg + "\nEmail: " + em + (nt ? "\nNotes: " + nt : "") + "\n\nSent from novrixlabs.shop" }); }
