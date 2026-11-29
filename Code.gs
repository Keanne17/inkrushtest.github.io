/**
 * InkRush Sublimation – order receiver
 * Saves every website order as a new row in this Google Sheet and emails the owner.
 * Paste this whole file into Extensions → Apps Script of your orders spreadsheet.
 * Setup steps are in SETUP.md.
 */

/* ================= SETTINGS: edit these ================= */
const CONFIG = {
  // Who gets the new-order email. Separate several with commas.
  // Leave blank ("") to use the Google account that owns this spreadsheet.
  OWNER_EMAILS: "",

  SHOP_NAME: "InkRush Sublimation",

  // true = attach the whole orders spreadsheet (.xlsx) to every email.
  ATTACH_SPREADSHEET: true,

  // true = if the customer typed an email address, send them a confirmation copy.
  SEND_CUSTOMER_COPY: true,

  SHEET_NAME: "Orders",
  TIME_ZONE: "Asia/Manila",

  // Google Drive folder where customers' uploaded design images are saved.
  DESIGN_FOLDER: "InkRush Order Designs"
};
/* ======================================================== */

const HEADERS = [
  "Order No.", "Date", "Status", "Payment", "Customer", "Mobile", "FB / Email",
  "Pickup / Delivery", "Address", "Needed by", "Product", "Fabric", "Team / Design",
  "Colors", "Design file", "Design notes", "Pieces", "Size breakdown",
  "Roster (name · no. · size · qty)", "Estimated total (₱)", "Downpayment 50% (₱)",
  "Design images (links)", "Design preview"
];
const STATUSES = ["New", "Layout / approval", "Printing", "Sewing", "Ready", "Released", "Cancelled"];
const PAYMENTS = ["Unpaid", "50% paid", "Fully paid"];

/** Receives orders from the website. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const o = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const order = clean_(o);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getSheet_(ss);

    order.images = [];
    try { order.images = saveDesigns_(order); } catch (err) { console.error("Saving design images failed: " + err); }

    sheet.appendRow([
      order.id, order.date, "New", "Unpaid", order.name, order.phone, order.contact,
      order.delivery, order.address, order.neededBy, order.product, order.fabric, order.team,
      order.colors, order.hasDesign, order.notes, order.pcs, order.sizeBreakdown,
      order.rosterText, order.total, Math.round(order.total / 2),
      order.images.map(im => im.url).join("\n")
    ].map(safeCell_));
    if (order.images.length) {
      const row = sheet.getLastRow();
      sheet.getRange(row, 23).setFormula('=IMAGE("https://drive.google.com/thumbnail?id=' + order.images[0].id + '&sz=w400")');
      sheet.setRowHeight(row, 110);
    }
    SpreadsheetApp.flush();

    try { emailOwner_(order, ss); } catch (err) { console.error("Owner email failed: " + err); }
    if (CONFIG.SEND_CUSTOMER_COPY) {
      try { emailCustomer_(order); } catch (err) { console.error("Customer email failed: " + err); }
    }
    return json_({ ok: true, id: order.id });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/** Opening the Web App URL in a browser shows this, so you can check it's live. */
function doGet() {
  return ContentService.createTextOutput(CONFIG.SHOP_NAME + " order system is running.");
}

/** Run this once from the editor to grant permissions (Sheets, Gmail, Drive export). */
function authorize() {
  getSheet_(SpreadsheetApp.getActiveSpreadsheet());
  DriveApp.getRootFolder();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch("https://www.google.com", { muteHttpExceptions: true });
  console.log("All set. Emails will go to: " + ownerEmails_());
}

/** Sends a fake order through the whole flow so you can see the row and the email. */
function sendTestOrder() {
  const fake = {
    id: "TEST-" + Utilities.formatDate(new Date(), CONFIG.TIME_ZONE, "HHmmss"),
    customer: { name: "Test Customer", phone: "0917 000 0000", contact: "" },
    delivery: "pickup", product: "Basketball jersey set", fabric: "Drifit",
    team: "Test Warriors", colors: "Navy, gold", hasDesign: "no", notes: "This is a test order.",
    roster: [{ name: "Santos", no: "7", size: "M", qty: 1 }, { name: "Reyes", no: "11", size: "L", qty: 1 }],
    pcs: 2, total: 1100
  };
  const res = doPost({ postData: { contents: JSON.stringify(fake) } });
  console.log(res.getContent());
}

/* ---------------- helpers ---------------- */

function getSheet_(ss) {
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME, 0);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight("bold").setBackground("#0F1B2D").setFontColor("#FFFFFF");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(16, 280);
    sheet.setColumnWidth(19, 320);
    sheet.getRange("C2:C").setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());
    sheet.getRange("D2:D").setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(PAYMENTS, true).setAllowInvalid(false).build());
    sheet.getRange("T2:U").setNumberFormat("₱#,##0");
  }
  // Sheets made by an older version: add any missing header columns.
  if (sheet.getLastColumn() < HEADERS.length) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      .setFontWeight("bold").setBackground("#0F1B2D").setFontColor("#FFFFFF");
  }
  sheet.setColumnWidth(23, 150);
  return sheet;
}

/** Saves the customer's uploaded images to Google Drive. Returns [{id, url, name, blob}]. */
function saveDesigns_(order) {
  if (!order.designFiles.length) return [];
  const it = DriveApp.getFoldersByName(CONFIG.DESIGN_FOLDER);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.DESIGN_FOLDER);
  return order.designFiles.map((f, i) => {
    const blob = Utilities.newBlob(Utilities.base64Decode(f.data), "image/jpeg", order.id + "-design-" + (i + 1) + ".jpg");
    const file = folder.createFile(blob);
    file.setDescription("Order " + order.id + " – " + order.name + " – original name: " + f.name);
    // "Anyone with the link can view" lets the preview show inside the sheet.
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (err) { console.warn("Couldn't share image: " + err); }
    return { id: file.getId(), url: file.getUrl(), name: f.name, blob: blob };
  });
}

function clean_(o) {
  const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max || 500);
  const c = o.customer || {};
  const name = str(c.name, 120), phone = str(c.phone, 40);
  if (!name || !phone) throw new Error("Missing customer name or mobile number.");
  const roster = (Array.isArray(o.roster) ? o.roster : []).slice(0, 500).map(r => ({
    name: str(r.name, 60), no: str(r.no, 5), size: str(r.size, 10),
    qty: Math.max(1, Math.min(999, parseInt(r.qty, 10) || 1))
  }));
  if (!roster.length) throw new Error("The order has no pieces.");
  const bySize = {};
  roster.forEach(r => { bySize[r.size] = (bySize[r.size] || 0) + r.qty; });
  const pcs = roster.reduce((a, r) => a + r.qty, 0);
  const designFiles = (Array.isArray(o.designFiles) ? o.designFiles : []).slice(0, 3)
    .filter(f => f && typeof f.data === "string" && f.data.length < 8000000 && /^[A-Za-z0-9+/=]+$/.test(f.data))
    .map(f => ({ name: str(f.name, 80).replace(/[\\/:*?"<>|]/g, "_") || "design.jpg", data: f.data }));
  return {
    id: str(o.id, 40) || ("IR-" + Date.now()),
    date: Utilities.formatDate(new Date(), CONFIG.TIME_ZONE, "yyyy-MM-dd HH:mm"),
    name: name, phone: phone, contact: str(c.contact, 120),
    delivery: o.delivery === "delivery" ? "Delivery" : "Pickup",
    address: str(o.address, 300), neededBy: str(o.neededBy, 20),
    product: str(o.product, 80), fabric: str(o.fabric, 40), team: str(o.team, 120),
    colors: str(o.colors, 120), hasDesign: o.hasDesign === "yes" ? "Customer will send" : "Needs layout",
    notes: str(o.notes, 2000), roster: roster, pcs: pcs,
    sizeBreakdown: Object.keys(bySize).map(s => s + " ×" + bySize[s]).join(", "),
    rosterText: roster.map((r, i) => (i + 1) + ". " + (r.name || "-") + " · #" + (r.no || "-") + " · " + r.size + " · x" + r.qty).join("\n"),
    total: Math.max(0, Math.round(Number(o.total) || 0)),
    designFiles: designFiles
  };
}

// Stops text like "=HYPERLINK(...)" from running as a formula in the sheet.
function safeCell_(v) {
  return (typeof v === "string" && /^[=+\-@]/.test(v)) ? "'" + v : v;
}

function ownerEmails_() {
  return CONFIG.OWNER_EMAILS.trim() || Session.getEffectiveUser().getEmail();
}

function peso_(n) { return "₱" + Math.round(n).toLocaleString("en-US"); }

function esc_(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function isEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }

function orderTable_(o, forCustomer) {
  const rows = [
    ["Customer", o.name], ["Mobile", o.phone], ["FB / Email", o.contact],
    ["Pickup / Delivery", o.delivery + (o.address ? " – " + o.address : "")], ["Needed by", o.neededBy],
    ["Product", o.product], ["Fabric", o.fabric], ["Team / Design", o.team], ["Colors", o.colors],
    ["Design file", o.hasDesign], ["Design notes", o.notes], ["Sizes", o.sizeBreakdown]
  ].filter(r => r[1]);
  const td = "padding:6px 10px;border-bottom:1px solid #E3E8F0;vertical-align:top;";
  let html = '<table style="border-collapse:collapse;font-size:14px;width:100%;max-width:560px">';
  rows.forEach(r => {
    html += '<tr><td style="' + td + 'color:#5A6678;white-space:nowrap">' + esc_(r[0]) +
      '</td><td style="' + td + '">' + esc_(r[1]).replace(/\n/g, "<br>") + '</td></tr>';
  });
  html += '</table><h3 style="font-size:15px;margin:18px 0 6px">Pieces (' + o.pcs + ')</h3>' +
    '<table style="border-collapse:collapse;font-size:14px;width:100%;max-width:560px">' +
    '<tr style="background:#F3F5F9"><th style="' + td + 'text-align:left">#</th><th style="' + td + 'text-align:left">Name</th>' +
    '<th style="' + td + 'text-align:left">No.</th><th style="' + td + 'text-align:left">Size</th><th style="' + td + 'text-align:left">Qty</th></tr>';
  o.roster.forEach((r, i) => {
    html += '<tr><td style="' + td + '">' + (i + 1) + '</td><td style="' + td + '">' + esc_(r.name || "-") +
      '</td><td style="' + td + '">' + esc_(r.no || "-") + '</td><td style="' + td + '">' + esc_(r.size) +
      '</td><td style="' + td + '">' + r.qty + '</td></tr>';
  });
  html += '</table><p style="font-size:16px;margin:18px 0 4px"><b>Estimated total: ' + peso_(o.total) + '</b></p>' +
    '<p style="margin:0;color:#5A6678">50% downpayment: ' + peso_(o.total / 2) + '</p>';
  if (o.images && o.images.length) {
    html += '<h3 style="font-size:15px;margin:22px 0 8px">Design images (' + o.images.length + ')</h3>';
    o.images.forEach((im, i) => {
      html += '<p style="margin:0 0 14px"><img src="cid:design' + i + '" alt="Design ' + (i + 1) + '" style="max-width:100%;width:380px;border:1px solid #E3E8F0;border-radius:6px"><br>' +
        (forCustomer ? '<span style="font-size:12px;color:#5A6678">' + esc_(im.name) + '</span>'
                     : '<a href="' + im.url + '" style="font-size:12px;color:#5A6678">' + esc_(im.name) + ' – open full size in Google Drive</a>') + '</p>';
    });
  }
  return html;
}

function inlineImages_(o) {
  const m = {};
  (o.images || []).forEach((im, i) => { m["design" + i] = im.blob; });
  return m;
}

function emailOwner_(o, ss) {
  const subject = "New order " + o.id + " – " + o.name + " – " + o.pcs + " pcs " + o.product + " – " + peso_(o.total);
  const html =
    '<div style="font-family:Arial,sans-serif;color:#0F1B2D">' +
    '<p style="font-size:12px;letter-spacing:2px;color:#E0218A;font-weight:bold;margin:0">NEW WEBSITE ORDER</p>' +
    '<h2 style="margin:4px 0 2px">' + esc_(o.id) + '</h2><p style="margin:0 0 14px;color:#5A6678">' + esc_(o.date) + '</p>' +
    orderTable_(o) +
    '<p style="margin:22px 0"><a href="' + ss.getUrl() + '" style="background:#E0218A;color:#fff;padding:10px 18px;border-radius:20px;text-decoration:none;font-weight:bold">Open orders spreadsheet</a></p>' +
    '</div>';
  const mail = {
    to: ownerEmails_(), subject: subject, htmlBody: html, name: CONFIG.SHOP_NAME + " Orders",
    body: subject + "\n\n" + o.rosterText + "\n\nSpreadsheet: " + ss.getUrl()
  };
  if (isEmail_(o.contact)) mail.replyTo = o.contact;
  if (o.images && o.images.length) {
    mail.inlineImages = inlineImages_(o);
    mail.attachments = o.images.map(im => im.blob);
  }
  if (CONFIG.ATTACH_SPREADSHEET) {
    try {
      const url = "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export?format=xlsx";
      const blob = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() } })
        .getBlob().setName(CONFIG.SHOP_NAME + " orders " + o.date.slice(0, 10) + ".xlsx");
      mail.attachments = (mail.attachments || []).concat([blob]);
    } catch (err) {
      console.error("Couldn't attach spreadsheet: " + err);
    }
  }
  MailApp.sendEmail(mail);
}

function emailCustomer_(o) {
  if (!isEmail_(o.contact)) return;
  const html =
    '<div style="font-family:Arial,sans-serif;color:#0F1B2D">' +
    '<h2 style="margin:0 0 6px">Thank you, ' + esc_(o.name.split(" ")[0]) + '!</h2>' +
    '<p>We received your order <b>' + esc_(o.id) + '</b>. We\'ll message you within 1–2 days with your mockup and payment details.</p>' +
    orderTable_(o, true) +
    '<p style="color:#5A6678;font-size:13px;margin-top:20px">The total is an estimate. We confirm the final price after your layout is approved.</p></div>';
  MailApp.sendEmail({
    to: o.contact, subject: "We received your order " + o.id + " – " + CONFIG.SHOP_NAME,
    htmlBody: html, name: CONFIG.SHOP_NAME, replyTo: ownerEmails_().split(",")[0].trim(),
    inlineImages: inlineImages_(o)
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
