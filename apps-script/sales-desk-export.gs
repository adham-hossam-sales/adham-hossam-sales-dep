/**
 * Sales Desk → Google Sheets export.
 * A separate Apps Script project (NOT the InstantDM one). Deployed as a web app that runs as the owner,
 * so every export is a new Google Sheet in the owner's Drive, inside the folder "Sales Desk Exports".
 * Only a signed-in, active admin of the Sales Desk can use it: the script checks the person's Supabase login.
 */
const SB_URL = 'https://iullsdhjaifrqhoymwkf.supabase.co';
const SB_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml1bGxzZGhqYWlmcnFob3ltd2tmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNDUxNDgsImV4cCI6MjExMDYyMTE0OH0.vxGtFm45QlANu3wZxwPXL0k51w9AYBMmGoQ9M6tzDsg'; // public key, same as the website
const FOLDER = 'Sales Desk Exports';

function doGet() { return out({ ok: true, ready: true }); }

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const who = checkAdmin(body.access_token);
    const ss = makeBook(body, who);
    return out({ ok: true, url: ss.getUrl(), id: ss.getId() });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function checkAdmin(tok) {
  if (!tok) throw new Error('Not signed in');
  const h = { apikey: SB_ANON, Authorization: 'Bearer ' + tok };
  const u = UrlFetchApp.fetch(SB_URL + '/auth/v1/user', { headers: h, muteHttpExceptions: true });
  if (u.getResponseCode() !== 200) throw new Error('Not signed in');
  const id = JSON.parse(u.getContentText()).id;
  const p = UrlFetchApp.fetch(SB_URL + '/rest/v1/profiles?select=name,role,active&id=eq.' + encodeURIComponent(id), { headers: h, muteHttpExceptions: true });
  const rows = JSON.parse(p.getContentText() || '[]');
  if (!rows.length || rows[0].role !== 'admin' || rows[0].active === false) throw new Error('Only admins can export');
  return rows[0];
}

function folder() {
  const it = DriveApp.getFoldersByName(FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER);
}

function makeBook(b, who) {
  const ss = SpreadsheetApp.create(String(b.title || 'Sales Desk export').slice(0, 200));
  DriveApp.getFileById(ss.getId()).moveTo(folder());
  const first = ss.getSheets()[0];
  (b.sheets || []).forEach(function (sh, i) {
    const name = String(sh.name || ('Sheet ' + (i + 1))).slice(0, 99);
    const ws = i === 0 ? first.setName(name) : ss.insertSheet(name);
    const vals = sh.values && sh.values.length ? sh.values : [['Nothing here']];
    const nr = vals.length, nc = Math.max.apply(null, vals.map(function (r) { return r.length; }).concat([1]));
    const grid = vals.map(function (r) { const x = r.slice(); while (x.length < nc) x.push(''); return x; });
    if (ws.getMaxColumns() < nc) ws.insertColumnsAfter(ws.getMaxColumns(), nc - ws.getMaxColumns());
    if (ws.getMaxRows() < nr) ws.insertRowsAfter(ws.getMaxRows(), nr - ws.getMaxRows());
    const rg = ws.getRange(1, 1, nr, nc);
    // formats first, so text such as +2010… or 0101… stays text
    const fmt = pad(sh.fmt, nr, nc, function (r, c) { return typeof grid[r][c] === 'number' ? 'General' : '@'; });
    rg.setNumberFormats(fmt.map(function (r, ri) { return r.map(function (f, ci) { return (typeof grid[ri][ci] === 'string' && grid[ri][ci].indexOf('=HYPERLINK(') === 0) ? 'General' : (f || (typeof grid[ri][ci] === 'number' ? 'General' : '@')); }); }));
    rg.setValues(grid);
    if (sh.bg) rg.setBackgrounds(pad(sh.bg, nr, nc, function () { return null; }));
    if (sh.fc) rg.setFontColors(pad(sh.fc, nr, nc, function () { return null; }));
    if (sh.bold) rg.setFontWeights(pad(sh.bold, nr, nc, function () { return 'normal'; }).map(function (r) { return r.map(function (v) { return v === true || v === 'bold' ? 'bold' : 'normal'; }); }));
    if (sh.underline) rg.setFontLines(pad(sh.underline, nr, nc, function () { return 'none'; }).map(function (r) { return r.map(function (v) { return v ? 'underline' : 'none'; }); }));
    (sh.merges || []).forEach(function (m) { try { ws.getRange(m.r + 1, m.c + 1, m.rs, m.cs).merge(); } catch (e) {} });
    // same look as the Round sheets (New Round 41 / 42): Arial 12, everything centred
    rg.setFontFamily('Arial').setFontSize(12).setHorizontalAlignment('center').setVerticalAlignment('middle');
    if (sh.header !== false) {
      ws.getRange(1, 1, 1, nc).setFontWeight('bold').setBackground('#d9d9d9').setWrap(true);
      ws.setRowHeight(1, 28);
      ws.setFrozenRows(1);
      if (nr > 1 && !(sh.merges && sh.merges.length)) { try { rg.createFilter(); } catch (e) {} }
    } else if (sh.frozen) ws.setFrozenRows(sh.frozen);
    // column widths: the ones sent by the Sales Desk (one call per run of equal widths), otherwise Sheets' auto-fit
    const W = sh.widths || [];
    if (W.some(function (w) { return w; })) {
      let c = 0;
      while (c < nc) { const w = Math.min(420, Math.max(60, W[c] || 100)); let e = c; while (e + 1 < nc && Math.min(420, Math.max(60, W[e + 1] || 100)) === w) e++; ws.setColumnWidths(c + 1, e - c + 1, w); c = e + 1; }
    } else ws.autoResizeColumns(1, nc);
  });
  return ss;
}

function pad(m, nr, nc, dflt) {
  const outm = [];
  for (let r = 0; r < nr; r++) {
    const row = [];
    for (let c = 0; c < nc; c++) { const v = m && m[r] ? m[r][c] : undefined; row.push(v === undefined || v === null || v === '' ? dflt(r, c) : v); }
    outm.push(row);
  }
  return outm;
}
