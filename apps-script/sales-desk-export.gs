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
    if (body.action === 'reserve') return out(reserveToSheet(body));
    if (body.action === 'mark') return out(markRed(body));
    if (body.action === 'auto') return out(autoRun(body));
    if (body.action === 'scan') { checkAdmin(body.access_token); return out(scanLeads(body)); }
    if (body.action === 'color') { checkAdmin(body.access_token); return out(colorLeads(body)); }
    if (body.action === 'probe') { checkAdmin(body.access_token); return out(probe()); }
    if (body.action === 'move') { checkAdmin(body.access_token); return out(moveInSheet(body)); }
    if (body.action === 'tlreq') return out(tlRequest(body));
    if (body.action === 'refundlog') return out(refundLog(body));
    if (body.action === 'mirror') { checkAdmin(body.access_token); return out(mirrorTabs(body)); }
    if (body.action === 'syncteam') { checkAdmin(body.access_token); return out(syncFromTeam(body)); }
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


/* ================= Reservations → the round Google Sheets =================
   Marketing → "System New Round N" (no header; main round tab + the place tab after it),
   PR → "Reservations - PR R9", Graphic / Editing → "Reservations - Graphic R10 & Editing R4" (header row, Lists tab).
   A number that is already in the tab is never written twice. */
const SHEETS = {
  marketing: '10zaud_mBrQkD8cbfAiKd6ddH_auDrQBbQ3Nvaue2iRs',
  pr: '1rw6KtWNM8RouPUSFNjL2e3QfAQLV63ZWoXkJ7hLwUY8',
  graphic: '1TcW-pb7CyDy8KgcFM7sIIgut4lOaBfcK-rkZ8TxKQyk'
};
// how each sales agent is written in the Marketing round sheet (copied from the sheet itself)
const AGENT_AR = {
  'abdullah': 'عبدالله ‏‪01037984025‬‏', 'omar zein': 'عمر‏ ‪01107069891‬‏',
  'omnia': 'امنية ‏‪01050461433‬‏', 'mayada': 'ميادة ‏‪01035837489‬‏',
  'zeina': 'زينة ‏‪01020700134‬‏', 'ehsan': 'احسان ‏‪01035995416‬‏',
  'omar azzam': 'عمر عزام ‏‪01034969485‬‏', 'nada': 'ندى ‪01034795839‬‏',
  'alaa': 'الاء محمود 01080394006‬‏', 'asser': 'اسر 01096796826', 'marwa': 'مروة ‏‪01042706248‬‏',
  'kholoud': 'خلود ‏‪01013546298‬‏', 'yousef': 'يوسف صلاح ‏‪01034962688‬‏',
  'nour': 'نور ‏‪01080316147‬‏'
};
const LOC_EN = [[/مصر\s*الجديد/, 'Masr El Gedida'], [/المهندسين|mohand/i, 'Mohandseen'], [/الدق[يى]|dokki/i, 'Dokki'],
  [/التجمع|tagamo/i, 'Tagamoa'], [/مدين[ةه]\s*نصر|nasr/i, 'Nasr City'], [/[اأ]ونلاين|online/i, 'Online']];

function norm(s) { return String(s || '').replace(/[‎‏‪-‮]/g, '').replace(/[ىي]/g, 'ي').replace(/[ةه]/g, 'ه').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim().toLowerCase(); }
function enNum(s) { return String(s || '').replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x0660; }).replace(/[\u06F0-\u06F9]/g, function (c) { return c.charCodeAt(0) - 0x06F0; }); }
function digits10(s) { const d = enNum(s).replace(/\D/g, ''); return d.slice(-10); }
function agentKey(name) { const n = norm(name); if (/^omar\s+azzam/.test(n)) return 'omar azzam'; if (/^omar/.test(n)) return 'omar zein'; return n.split(' ')[0]; }

function whoAmI(tok) {
  if (!tok) throw new Error('Not signed in');
  const h = { apikey: SB_ANON, Authorization: 'Bearer ' + tok };
  const u = UrlFetchApp.fetch(SB_URL + '/auth/v1/user', { headers: h, muteHttpExceptions: true });
  if (u.getResponseCode() !== 200) throw new Error('Not signed in');
  const id = JSON.parse(u.getContentText()).id;
  const p = JSON.parse(UrlFetchApp.fetch(SB_URL + '/rest/v1/profiles?select=name,role,active&id=eq.' + encodeURIComponent(id), { headers: h, muteHttpExceptions: true }).getContentText() || '[]');
  if (!p.length || p[0].active === false) throw new Error('Not allowed');
  return { h: h, me: p[0] };
}

function probe() {
  const outp = {};
  Object.keys(SHEETS).forEach(function (k) {
    try { const ss = SpreadsheetApp.openById(SHEETS[k]); const f = DriveApp.getFileById(SHEETS[k]);
      const meMail = DriveApp.getRootFolder().getOwner().getEmail().toLowerCase();
      const owner = f.getOwner() ? f.getOwner().getEmail().toLowerCase() : '';
      const eds = f.getEditors().map(function (u) { return u.getEmail().toLowerCase(); });
      outp[k] = { title: ss.getName(), tabs: ss.getSheets().map(function (x) { return x.getName(); }), me: meMail, owner: owner, canEdit: owner === meMail || eds.indexOf(meMail) >= 0 };
    } catch (e) { outp[k] = { error: String(e.message || e) }; }
  });
  return { ok: true, sheets: outp };
}

// body: { access_token, reservation_id, row: { kind, round, location, agent, offer } }
function reserveToSheet(b) {
  const a = whoAmI(b.access_token);
  const rs = JSON.parse(UrlFetchApp.fetch(SB_URL + '/rest/v1/reservations?select=*&id=eq.' + encodeURIComponent(b.reservation_id), { headers: a.h, muteHttpExceptions: true }).getContentText() || '[]');
  if (!rs.length) throw new Error('Reservation not found');
  const r = rs[0], x = b.row || {};
  if (/refunded|cancelled/i.test(r.status || '')) throw new Error('This reservation is ' + r.status + ', so it is not added to the sheet');
  if (Date.now() - new Date(r.created_at).getTime() > 7 * 86400000 && a.me.role !== 'admin') throw new Error('Only admins can resend old reservations');
  const course = String(r.course || '');
  const kind = /edukido|young director|business/i.test(course) ? 'edukido' : /pr/i.test(course) ? 'pr' : /graphic/i.test(course) ? 'graphic' : /edit/i.test(course) ? 'editing' : 'marketing';
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const res = kind === 'edukido' ? writeEdukido(r, x) : kind === 'marketing' ? writeMarketing(r, x) : writeTable(kind, r, x);
    SpreadsheetApp.flush(); // a sheet rule (e.g. a dropdown) that rejects the row fails here, so the website gets the reason
    return res;
  } finally { lock.releaseLock(); }
}

// a new row copies the format of the row above, but never its withdrawn / refunded red or moved grey
function clearMarkColors(rg) {
  const bg = rg.getBackgrounds()[0];
  const out = bg.map(function (c) { c = String(c || '').toLowerCase(); return (c === '#ff0000' || c === '#d9d9d9') ? '#ffffff' : c; });
  rg.setBackgrounds([out]);
}

function roundNum(s) { const m = String(s || '').match(/(\d+)/); return m ? m[1] : null; }

function findInsertRow(ws, firstDataRow) {
  // first empty row (no name, no phone) from the top: keeps any section that sits under a gap (withdrawn people, black bar)
  const last = Math.max(ws.getLastRow(), firstDataRow);
  const v = ws.getRange(firstDataRow, 3, last - firstDataRow + 1, 2).getDisplayValues();
  for (let i = 0; i < v.length; i++) if (!String(v[i][0]).trim() && !String(v[i][1]).trim()) return { row: firstDataRow + i, below: i < v.length - 1 };
  return { row: last + 1, below: false };
}
function hasEmail(ws, firstDataRow, em) {
  em = String(em || '').trim().toLowerCase(); const last = ws.getLastRow(); if (!em || em.indexOf('@') < 1 || last < firstDataRow) return 0;
  const v = ws.getRange(firstDataRow, 11, last - firstDataRow + 1, 1).getDisplayValues();
  for (let i = 0; i < v.length; i++) if (String(v[i][0]).toLowerCase().indexOf(em) >= 0) return firstDataRow + i;
  return 0;
}
function hasPhone(ws, col, firstDataRow, ph) {
  const last = ws.getLastRow(); if (last < firstDataRow || !ph) return 0;
  const v = ws.getRange(firstDataRow, col, last - firstDataRow + 1, 1).getDisplayValues();
  for (let i = 0; i < v.length; i++) { const parts = String(v[i][0]).split(/[\/,&]/); for (let j = 0; j < parts.length; j++) if (digits10(parts[j]) === ph && ph.length === 10) return firstDataRow + i; }
  return 0;
}

function writeMarketing(r, x) {
  const ss = SpreadsheetApp.openById(SHEETS.marketing);
  const tabs = ss.getSheets(); const names = tabs.map(function (t) { return t.getName(); });
  const rname = String(x.round || r.round_name || ''); const n = roundNum(rname); const alex = /alex|اسكندر/i.test(rname);
  const isRoundTab = function (nm) { return /round\s*\d+|alex\s*\d+|r\s*\d+/i.test(nm); };
  let ri = -1;
  for (let i = 0; i < names.length; i++) { const nm = names[i]; if (n && roundNum(nm) === n && (alex ? /alex/i.test(nm) : /round/i.test(nm))) { ri = i; break; } }
  if (ri < 0) throw new Error('No tab for "' + rname + '" in ' + ss.getName());
  const ph = digits10(r.phone);
  const loc = String(x.location || '').trim();
  // place tab: one of the tabs right after the round tab (before the next round tab) whose name starts with the place
  let li = -1;
  const lw = norm(loc).split(' ').slice(0, /^(مصر|مدينه|وسط)$/.test(norm(loc).split(' ')[0]) ? 2 : 1).join(' ');
  if (lw) for (let i = ri + 1; i < names.length && !isRoundTab(names[i]); i++) { if (norm(names[i]).indexOf(lw) === 0) { li = i; break; } }
  const locText = li >= 0 ? names[li].trim() : (loc || (/online/i.test(r.attendance || '') ? 'اونلاين' : ''));
  const rd = r.res_date ? String(r.res_date).slice(0, 10).split('-') : null;
  const dm = rd ? (Number(rd[2]) + '/' + Number(rd[1])) : Utilities.formatDate(new Date(), 'Africa/Cairo', 'd/M');
  const paidTo = String(r.paid_to || '').replace(/\D/g, '');
  const recv = /insta/i.test(r.method || '') ? 'IP/ ادهم' : /vodafone|vc/i.test(r.method || '') ? ('VC ' + (paidTo ? paidTo.replace(/^0/, '') : '')).trim() : String((r.method || '') + ' ' + (r.paid_to || '')).trim();
  const agent = AGENT_AR[agentKey(x.agent)] || x.agent || '';
  const plan = [r.plan || '', r.price != null ? r.price : ''].join(' ').trim();
  const notes = [x.offer || '', r.notes && !/السيستم القديم/.test(r.notes) ? r.notes : ''].filter(String).join(' / ');
  const phoneVal = ph.length === 10 && /^1/.test(ph) ? Number(ph) : (r.phone || '');
  const done = [];
  [ri, li].forEach(function (ti) {
    if (ti < 0) return;
    const ws = tabs[ti];
    const dup = hasPhone(ws, 4, 1, ph) || hasEmail(ws, 1, r.email);
    if (dup) {
      // already there: only fill the place if it is still empty (the day & time was picked later)
      if (ti === ri && locText && !String(ws.getRange(dup, 8).getDisplayValue()).trim()) { ws.getRange(dup, 8).setValue(locText); done.push({ tab: names[ti], row: dup, skipped: 'already there', place: locText }); return; }
      done.push({ tab: names[ti], row: dup, skipped: 'already there' }); return; }
    const pos = findInsertRow(ws, 1);
    if (pos.below) ws.insertRowBefore(pos.row);
    // the date shows once per day, on the first booking of that day
    let lastDate = '';
    if (pos.row > 1) { const av = ws.getRange(1, 1, pos.row - 1, 1).getDisplayValues(); for (let i = av.length - 1; i >= 0; i--) if (String(av[i][0]).trim()) { lastDate = String(av[i][0]).trim(); break; } }
    const row = [lastDate === dm ? '' : dm, '', (r.client_name || 'Unknown'), phoneVal, Number(r.amount) || '', recv, agent, locText, plan, notes, r.email || ''];
    if (pos.row > 1) { ws.getRange(pos.row - 1, 1, 1, 11).copyTo(ws.getRange(pos.row, 1, 1, 11), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); clearMarkColors(ws.getRange(pos.row, 1, 1, 11)); }
    ws.getRange(pos.row, 1, 1, 11).setValues([row]);
    done.push({ tab: names[ti], row: pos.row });
  });
  return { ok: true, sheet: ss.getName(), done: done };
}

function writeTable(kind, r, x) {
  const ss = SpreadsheetApp.openById(kind === 'pr' ? SHEETS.pr : SHEETS.graphic);
  const tabs = ss.getSheets(); const rname = String(x.round || r.round_name || ''); const n = roundNum(rname);
  const want = kind === 'pr' ? /pr/i : kind === 'editing' ? /edit/i : /graphic/i;
  let ws = null;
  tabs.forEach(function (t) { const nm = t.getName(); if (!ws && want.test(nm) && (!n || roundNum(nm) === n)) ws = t; });
  if (!ws) tabs.forEach(function (t) { if (!ws && want.test(t.getName())) ws = t; });
  if (!ws) throw new Error('No ' + kind + ' tab in ' + ss.getName());
  const ph = digits10(r.phone);
  const dup = hasPhone(ws, 4, 2, ph) || hasEmail(ws, 2, r.email);
  // the dropdown lists of this sheet
  const lists = ss.getSheetByName('Lists'); const L = lists ? lists.getRange(2, 1, 59, 5).getDisplayValues() : [];
  const col = function (c) { return L.map(function (row) { return String(row[c]).trim(); }).filter(String); };
  const pick = function (list, v) { const nv = norm(v); for (let i = 0; i < list.length; i++) if (norm(list[i]) === nv) return list[i]; for (let i = 0; i < list.length; i++) if (nv && norm(list[i]).split(' ')[0] === nv.split(' ')[0]) return list[i]; return ''; };
  const agents = col(0), methods = col(1), types = col(2), places = col(3);
  const k = agentKey(x.agent); let agent = pick(agents, k) || pick(agents, x.agent);
  const method = /insta/i.test(r.method || '') ? pick(methods, 'Instapay') : /vodafone|vc/i.test(r.method || '') ? pick(methods, 'Vodafone Cash') : '';
  const type = /قسط|inst/i.test(r.plan || '') ? pick(types, 'Installments') : /كاش|cash/i.test(r.plan || '') ? pick(types, 'Cash') : '';
  let place = ''; const loc = String(x.location || ''); for (let i = 0; i < LOC_EN.length; i++) if (LOC_EN[i][0].test(loc)) { place = pick(places, LOC_EN[i][1]); break; }
  if (!place && loc) place = pick(places, loc);
  if (!place) place = /online/i.test(r.attendance || '') ? pick(places, 'Online') : pick(places, 'Not decided');
  const paidTo = String(r.paid_to || '').trim();
  const comment = [x.offer || '', method === 'Vodafone Cash' && paidTo ? 'VC ' + paidTo : '', !agent && x.agent ? 'Sales: ' + x.agent : '', loc && !place ? loc : '', r.notes && !/السيستم القديم/.test(r.notes) ? r.notes : ''].filter(String).join(' - ');
  if (dup) {
    // already there: only set the place when the day & time was picked later and the cell is empty or "Not decided"
    const cur = String(ws.getRange(dup, 10).getDisplayValue()).trim();
    if (place && place !== pick(places, 'Not decided') && (!cur || /not decided/i.test(cur))) { ws.getRange(dup, 10).setValue(place); return { ok: true, sheet: ss.getName(), done: [{ tab: ws.getName(), row: dup, skipped: 'already there', place: place }] }; }
    return { ok: true, sheet: ss.getName(), done: [{ tab: ws.getName(), row: dup, skipped: 'already there' }] };
  }
  const pos = findInsertRow(ws, 2);
  const today = new Date((r.res_date ? String(r.res_date).slice(0, 10) : Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd')) + 'T12:00:00');
  const phoneTxt = ph.length === 10 ? '0' + ph : String(r.phone || '');
  ws.getRange(pos.row, 2, 1, 12).setValues([[today, (r.client_name || 'Unknown'), phoneTxt, agent, method, Number(r.amount) || '', r.price != null ? Number(r.price) : '', type, place, r.email || '', '', comment]]);
  return { ok: true, sheet: ss.getName(), done: [{ tab: ws.getName(), row: pos.row }] };
}


/* ================= refund / withdrawal → the client's row turns red in every round sheet =================
   body: { access_token, reservation_id } (anyone who can see that reservation) or { access_token, phone, email } (admins only); why: 'refund' | 'withdraw' */
function markRed(b) {
  const a = whoAmI(b.access_token);
  let phone = b.phone, email = b.email;
  if (b.reservation_id) {
    const rs = JSON.parse(UrlFetchApp.fetch(SB_URL + '/rest/v1/reservations?select=phone,email&id=eq.' + encodeURIComponent(b.reservation_id), { headers: a.h, muteHttpExceptions: true }).getContentText() || '[]');
    if (!rs.length) throw new Error('Reservation not found');
    phone = rs[0].phone; email = rs[0].email;
  } else if (a.me.role !== 'admin') throw new Error('Not allowed');
  const ph = digits10(phone); const em = String(email || '').trim().toLowerCase();
  if (ph.length !== 10 && em.indexOf('@') < 1) throw new Error('No phone or email to look for');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  const hits = [];
  try {
    Object.keys(SHEETS).forEach(function (k) {
      const ss = SpreadsheetApp.openById(SHEETS[k]);
      ss.getSheets().forEach(function (ws) {
        const nm = ws.getName(); if (/^(summary|lists)$/i.test(nm)) return;
        const table = k !== 'marketing'; const first = table ? 2 : 1; const last = ws.getLastRow(); if (last < first) return;
        const width = table ? 13 : 11;
        const v = ws.getRange(first, 1, last - first + 1, Math.max(width, 11)).getDisplayValues();
        for (let i = 0; i < v.length; i++) {
          const phs = String(v[i][3]).split(/[\/,&]/).map(digits10);
          const hit = (ph.length === 10 && phs.indexOf(ph) >= 0) || (em.indexOf('@') > 0 && String(v[i][10]).toLowerCase().indexOf(em) >= 0);
          if (!hit) continue;
          const row = first + i;
          ws.getRange(row, 1, 1, width).setBackground('#ff0000');
          if (table) {
            const lists = ss.getSheetByName('Lists'); const st = lists ? lists.getRange(2, 5, 59, 1).getDisplayValues().map(function (x) { return String(x[0]).trim(); }) : [];
            const want = b.why === 'withdraw' ? 'Cancelled' : 'Refund';
            if (st.indexOf(want) >= 0) ws.getRange(row, 12).setValue(want);
          }
          hits.push(ss.getName() + ' / ' + nm + ' row ' + row);
        }
      });
    });
  } finally { lock.releaseLock(); }
  return { ok: true, hits: hits };
}


/* ================= InstantDM sheet: numbers not distributed yet (read only) + colour the distributed ones =================
   A row counts as distributed when it has a fill colour. scan returns every row with a number that comes after the
   last coloured row of the tab. Two layouts: InstantDM tabs (A date, C name, D number, E course) and the hand-written
   "missed" tabs (A name, B number, with day headings such as "Sat.14/11"). */
const INSTANTDM = '11yf4NSUX4TvwxsLZap4mNIlOK4X8rM4fFN7D7YqrRCY';
function isFilled(c) { c = String(c || '').toLowerCase(); return c && c !== '#ffffff' && c !== 'white' && c !== '#fff'; }
function scanLeads(b) {
  const ss = SpreadsheetApp.openById(INSTANTDM); const outp = {};
  (b.tabs || []).forEach(function (t) {
    const ws = ss.getSheetByName(t); if (!ws) { outp[t] = { error: 'no tab' }; return; }
    const last = ws.getLastRow(); if (last < 1) { outp[t] = { rows: [] }; return; }
    const head = ws.getRange(1, 1, 1, 5).getDisplayValues()[0];
    const dm = /رقم/.test(String(head[3])) || /تاريخ/.test(String(head[0]));
    const vals = ws.getRange(1, 1, last, 5).getDisplayValues();
    const bgs = ws.getRange(1, 1, last, 4).getBackgrounds();
    let lastColored = 0;
    for (let i = last - 1; i >= 0; i--) { const pd = String((dm ? vals[i][3] : vals[i][1]) || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/\D/g, ''); if (bgs[i].some(isFilled) && pd.length >= 9) { lastColored = i + 1; break; } }
    const rows = []; let heading = '';
    for (let i = 0; i < last; i++) {
      const v = vals[i]; const ph = dm ? v[3] : v[1]; const digits = String(ph || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/\D/g, '');
      if (!dm && !digits && String(v[0]).trim()) heading = String(v[0]).trim();
      if (i + 1 <= lastColored || i === 0 && dm) continue;
      if (digits.length < 9) continue;
      if (bgs[i].some(isFilled)) continue;
      rows.push(dm ? [i + 1, v[0], v[2], v[3], v[4]] : [i + 1, heading, v[0], v[1], '']);
    }
    outp[t] = { layout: dm ? 'instantdm' : 'manual', last: last, lastColored: lastColored, rows: rows };
  });
  return { ok: true, tabs: outp };
}
// body: { tab, rows: [rowNumbers], color: '#fce5cd' } — colours the filled columns of those rows only
function colorLeads(b) {
  const ss = SpreadsheetApp.openById(INSTANTDM); const ws = ss.getSheetByName(b.tab); if (!ws) throw new Error('no tab ' + b.tab);
  const head = ws.getRange(1, 1, 1, 5).getDisplayValues()[0]; const dm = /رقم/.test(String(head[3])) || /تاريخ/.test(String(head[0]));
  const width = dm ? 8 : 2; let n = 0;
  (b.rows || []).forEach(function (r) { r = Number(r); if (r > 1 || !dm) { ws.getRange(r, 1, 1, width).setBackground(b.color || '#fce5cd'); n++; } });
  return { ok: true, colored: n };
}

/* ================= deferral / group change approved by an admin → move the student in the round sheet =================
   body: { kind: 'defer'|'transfer', phone, email, course, from_round, to_round, to_place }
   Marketing: the round tab keeps the student; a group change rewrites the place and moves the row between place tabs;
   a deferral copies the row to the new round tab (and its place tab), notes it on both rows and greys the old one.
   Graphic / Editing / PR: one tab per round; a group change rewrites Location, a deferral copies the row to the new
   round's tab and marks the old one "Moved round". */
function moveInSheet(b) {
  const course = String(b.course || '');
  const kind = /pr/i.test(course) ? 'pr' : /graphic/i.test(course) ? 'graphic' : /edit/i.test(course) ? 'editing' : 'marketing';
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return kind === 'marketing' ? moveMarketing(b) : moveTable(kind, b); } finally { lock.releaseLock(); }
}
function moveMarketing(b) {
  const ss = SpreadsheetApp.openById(SHEETS.marketing); const tabs = ss.getSheets(); const names = tabs.map(function (t) { return t.getName(); });
  const isRoundTab = function (nm) { return /round\s*\d+|alex\s*\d+|r\s*\d+/i.test(nm); };
  const findRound = function (rname) { const n = roundNum(rname); const alex = /alex|اسكندر/i.test(rname || ''); if (!n) return -1;
    for (let i = 0; i < names.length; i++) if (roundNum(names[i]) === n && (alex ? /alex/i.test(names[i]) : /round/i.test(names[i]))) return i; return -1; };
  const placeTabs = function (ri) { const o = []; for (let i = ri + 1; i < names.length && !isRoundTab(names[i]); i++) o.push(i); return o; };
  const findPlace = function (ri, loc) { const w = norm(loc).replace(/[·•\-–،,]/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
    const lw = w.slice(0, /^(مصر|مدينه|وسط)$/.test(w[0]) ? 2 : 1).join(' '); if (!lw) return -1;
    const pt = placeTabs(ri); for (let j = 0; j < pt.length; j++) if (norm(names[pt[j]]).indexOf(lw) === 0) return pt[j]; return -1; };
  const ph = digits10(b.phone);
  let si = findRound(b.from_round); let srow = si >= 0 ? (hasPhone(tabs[si], 4, 1, ph) || hasEmail(tabs[si], 1, b.email)) : 0;
  if (!srow) for (let i = 0; i < names.length; i++) if (isRoundTab(names[i])) { const r = hasPhone(tabs[i], 4, 1, ph); if (r) { si = i; srow = r; break; } }
  if (!srow) throw new Error('The student is not in ' + ss.getName());
  const sws = tabs[si]; const row = sws.getRange(srow, 1, 1, 11).getValues()[0]; const done = [];
  const addTo = function (t, vals) { const ws = tabs[t]; if (hasPhone(ws, 4, 1, ph)) { done.push('already in ' + names[t]); return; }
    const pos = findInsertRow(ws, 1); if (pos.below) ws.insertRowBefore(pos.row);
    if (pos.row > 1) { ws.getRange(pos.row - 1, 1, 1, 11).copyTo(ws.getRange(pos.row, 1, 1, 11), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); clearMarkColors(ws.getRange(pos.row, 1, 1, 11)); }
    ws.getRange(pos.row, 1, 1, 11).setValues([vals]); done.push(names[t].trim() + ' row ' + pos.row); };
  // out of the old place tab
  placeTabs(si).forEach(function (i) { const r = hasPhone(tabs[i], 4, 1, ph); if (r) { tabs[i].deleteRow(r); done.push('removed from ' + names[i].trim()); } });
  if (b.kind === 'transfer') {
    const pi = findPlace(si, b.to_place); const place = pi >= 0 ? names[pi].trim() : String(b.to_place || '').trim();
    sws.getRange(srow, 8).setValue(place); done.push(names[si].trim() + ' row ' + srow + ' → ' + place);
    if (pi >= 0) { const v = row.slice(); v[7] = place; addTo(pi, v); }
  } else {
    const ti = findRound(b.to_round); if (ti < 0) throw new Error('No tab for "' + b.to_round + '" in ' + ss.getName());
    const pi = b.to_place ? findPlace(ti, b.to_place) : -1; const place = pi >= 0 ? names[pi].trim() : String(b.to_place || '').trim();
    const v = row.slice(); v[7] = place; v[9] = [String(row[9] || '').trim(), 'تأجيل من ' + names[si].trim()].filter(String).join(' / ');
    addTo(ti, v); if (pi >= 0) addTo(pi, v);
    sws.getRange(srow, 10).setValue([String(row[9] || '').trim(), 'اتأجل لـ ' + names[ti].trim()].filter(String).join(' / '));
    sws.getRange(srow, 1, 1, 11).setBackground('#d9d9d9'); done.push(names[si].trim() + ' row ' + srow + ' greyed');
  }
  return { ok: true, sheet: ss.getName(), done: done };
}
function moveTable(kind, b) {
  const ss = SpreadsheetApp.openById(kind === 'pr' ? SHEETS.pr : SHEETS.graphic); const tabs = ss.getSheets();
  const want = kind === 'pr' ? /pr/i : kind === 'editing' ? /edit/i : /graphic/i; const ph = digits10(b.phone);
  let ws = null, srow = 0;
  tabs.forEach(function (t) { if (!srow && want.test(t.getName())) { const r = hasPhone(t, 4, 2, ph) || hasEmail(t, 2, b.email); if (r) { ws = t; srow = r; } } });
  if (!srow) throw new Error('The student is not in ' + ss.getName());
  const lists = ss.getSheetByName('Lists'); const L = lists ? lists.getRange(2, 1, 59, 5).getDisplayValues() : [];
  const col = function (c) { return L.map(function (row) { return String(row[c]).trim(); }).filter(String); };
  const pick = function (list, v) { const nv = norm(v); for (let i = 0; i < list.length; i++) if (norm(list[i]) === nv) return list[i]; for (let i = 0; i < list.length; i++) if (nv && norm(list[i]).split(' ')[0] === nv.split(' ')[0]) return list[i]; return ''; };
  const places = col(3), statuses = col(4);
  let place = ''; const loc = String(b.to_place || ''); for (let i = 0; i < LOC_EN.length; i++) if (LOC_EN[i][0].test(loc)) { place = pick(places, LOC_EN[i][1]); break; }
  if (!place && loc) place = pick(places, loc) || loc;
  const done = [];
  if (b.kind === 'transfer') { if (place) ws.getRange(srow, 10).setValue(place); done.push(ws.getName() + ' row ' + srow + ' → ' + (place || '—')); return { ok: true, sheet: ss.getName(), done: done }; }
  const n = roundNum(b.to_round); let tw = null;
  tabs.forEach(function (t) { if (!tw && want.test(t.getName()) && n && roundNum(t.getName()) === n) tw = t; });
  if (!tw) throw new Error('No tab for "' + b.to_round + '" in ' + ss.getName());
  const row = ws.getRange(srow, 2, 1, 12).getValues()[0];
  if (!hasPhone(tw, 4, 2, ph)) { const v = row.slice(); if (place) v[8] = place; v[10] = ''; v[11] = [String(row[11] || '').trim(), 'تأجيل من ' + ws.getName()].filter(String).join(' / ');
    const pos = findInsertRow(tw, 2); tw.getRange(pos.row, 2, 1, 12).setValues([v]); done.push(tw.getName() + ' row ' + pos.row); } else done.push('already in ' + tw.getName());
  const st = pick(statuses, 'Moved round'); if (st) ws.getRange(srow, 12).setValue(st);
  ws.getRange(srow, 13).setValue([String(row[11] || '').trim(), 'اتأجل لـ ' + tw.getName()].filter(String).join(' / '));
  done.push(ws.getName() + ' row ' + srow + ' marked moved');
  return { ok: true, sheet: ss.getName(), done: done };
}

/* ================= mirror the team's round sheet into the system round sheet (admin) =================
   body: { src, dst, tabs: [names], keep: { tabName: [[A..K], ...] } }
   Each tab of dst becomes the same as src (values, backgrounds, font colours, columns A:K); the rows in keep
   (bookings made on the system that the team has not copied yet) are added after the last row. */
function mirrorTabs(b) {
  const S = SpreadsheetApp.openById(b.src), D = SpreadsheetApp.openById(b.dst); const done = []; const nc = 11;
  (b.tabs || []).forEach(function (name) {
    const s = S.getSheetByName(name), d = D.getSheetByName(name);
    if (!s || !d) { done.push(name + ': missing'); return; }
    const nr = Math.max(s.getLastRow(), 1); const keep = (b.keep && b.keep[name]) || [];
    const rg = s.getRange(1, 1, nr, nc); const v = rg.getValues(), bg = rg.getBackgrounds(), fc = rg.getFontColors();
    const need = nr + keep.length + 5; if (d.getMaxRows() < need) d.insertRowsAfter(d.getMaxRows(), need - d.getMaxRows());
    const dl = d.getLastRow(); if (dl > 0) d.getRange(1, 1, dl, nc).clearContent().setBackground(null);
    d.getRange(1, 1, nr, nc).setValues(v).setBackgrounds(bg).setFontColors(fc);
    if (keep.length) d.getRange(nr + 1, 1, keep.length, nc).setValues(keep.map(function (r) { r = r.slice(0, nc); while (r.length < nc) r.push(''); return r; }));
    done.push(name + ': ' + nr + ' rows' + (keep.length ? ' + ' + keep.length + ' from the system' : ''));
  });
  return { ok: true, done: done };
}


/* ================= team leader requests from request.html → their own sheet, one tab per kind =================
   No login on that page: the link code is checked against the Sales Desk (same check the page itself uses). */
const TL_SHEET = '1WiOJTITm1EVOVuZq6MehmbUcJdb64gnrvPuQVyMRav0';
const TL_TABS = { defer: 'Deferral', transfer: 'Group Change', withdraw: 'Withdraw & Refund', remove: 'Left - No Refund', hold: 'Hold' };
function tlRequest(b) {
  const code = String(b.code || '');
  const chk = UrlFetchApp.fetch(SB_URL + '/rest/v1/rpc/rr_targets', { method: 'post', contentType: 'application/json',
    headers: { apikey: SB_ANON, Authorization: 'Bearer ' + SB_ANON }, payload: JSON.stringify({ p_code: code }), muteHttpExceptions: true });
  if (!code || chk.getResponseCode() !== 200) throw new Error('bad link');
  const p = b.p || {}; const tab = TL_TABS[p.kind]; if (!tab) throw new Error('unknown request');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ws = SpreadsheetApp.openById(TL_SHEET).getSheetByName(tab); if (!ws) throw new Error('no tab ' + tab);
    const head = ws.getRange(1, 1, 1, ws.getLastColumn()).getDisplayValues()[0];
    const v = {
      'Date': Utilities.formatDate(new Date(), 'Africa/Cairo', 'dd/MM/yyyy HH:mm'), 'Team Leader': p.sent_by, 'Student Name': p.student_name,
      'Student Phone': p.phone ? "'" + p.phone : '', 'Round': p.from_round, 'Group': p.from_group,
      'New Round': p.to_round, 'New Group': p.to_group || (p.kind === 'defer' ? 'Not decided yet' : ''),
      'Extra Due': p.extra_due, 'Refund To': p.refund_method, 'Wallet / InstaPay': p.refund_number ? "'" + p.refund_number : '',
      'Account Name': p.refund_name, 'Reason': p.reason, 'Last Session': p.session_reached, 'Notes': p.notes };
    const row = head.map(function (h) { const x = v[String(h).trim()]; return x == null ? '' : String(x); });
    ws.appendRow(row);
    return { ok: true, tab: tab, row: ws.getLastRow() };
  } finally { lock.releaseLock(); }
}


/* ================= automatic distribution (every day at the hour set in the Sales Desk, default 2 PM) =================
   The Sales Desk database calls this with its own key; nothing here stores the key. Same steps as by hand:
   read the new numbers (Digital Marketing from where we stopped, the other tabs = rows not coloured yet),
   send them to the Sales Desk, which skips repeated / booked / recently called numbers and shares the rest by the
   distribution rules (daily cap, courses, nobody who is off today), then colour the rows that went out.
   Edukido numbers go out as course Edukido (Zeina in the distribution rules). */
const AUTO_TABS = [['Graphic & Editing', 'Graphic Empire'], ['PR & Events', 'PR Course'], ['مش محدد الكورس', 'Marketing Course'],
  ['جرافيك/ايديتنج', 'Graphic Empire'], ['DM missed', 'Marketing Course'], ['Pr missed', 'PR Course'], ['Edukido', 'Edukido']];
function sbRpc(fn, args) {
  const r = UrlFetchApp.fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json',
    headers: { apikey: SB_ANON, Authorization: 'Bearer ' + SB_ANON }, payload: JSON.stringify(args), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error(fn + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText() || 'null');
}
function autoPhone(raw) {
  const t = String(raw || '').trim(); let d = t.replace(/[٠-٩]/g, function (x) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(x); }).replace(/\D/g, '');
  if (!d) return null;
  if (/^01\d{9}$/.test(d)) return '+2' + d;
  if (/^1\d{9}$/.test(d)) return '+20' + d;
  if (/^201\d{9}$/.test(d)) return '+' + d;
  if (t.charAt(0) === '+' || d.indexOf('00') === 0 || /^(966|971|965|974|973|968|249|970|962|961|212|218|216|213|44|1)\d{6,}$/.test(d)) { d = d.replace(/^00/, ''); return d.length >= 8 && d.length <= 15 ? '+' + d : null; }
  return null;
}
function autoCourse(c, def) { return /edu ?kido|ايدو/i.test(c) || def === 'Edukido' ? 'Edukido' : /PR/i.test(c) ? 'PR Course' : /Graphic|Edit/i.test(c) ? 'Graphic Empire' : c ? 'Marketing Course' : def; }
function autoRun(b) {
  const key = String(b.key || '');
  const prog = sbRpc('auto_dist_progress', { p_key: key });     // null when the key is wrong
  if (!prog) throw new Error('bad key');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.openById(INSTANTDM); const recs = []; const bad = [];
    // Digital Marketing: every row after the one we stopped at
    const dmws = ss.getSheetByName('Digital Marketing'); const dmLast = dmws.getLastRow(); const from = Number(prog['Digital Marketing'] || 0) + 1;
    if (dmLast >= from) {
      const v = dmws.getRange(from, 1, dmLast - from + 1, 9).getDisplayValues();
      v.forEach(function (r, i) { const n = from + i; if (!String(r[3]).trim()) return; const ph = autoPhone(r[3]); if (!ph) { bad.push('Digital Marketing ' + n + ': ' + r[3]); return; }
        recs.push({ tab: 'Digital Marketing', row_no: n, name: '', phone: ph, raw: String(r[3]), course: 'Marketing Course', platform: r[8] || 'Instagram', note: /واتساب/.test(r[7]) ? 'واتساب بس 💬' : '', sheet_date: String(r[0]).slice(0, 10) }); });
    }
    // the other tabs: rows with a number that are not coloured yet
    const sc = scanLeads({ tabs: AUTO_TABS.map(function (x) { return x[0]; }) }).tabs;
    AUTO_TABS.forEach(function (x) { const t = sc[x[0]]; if (!t || !t.rows) return;
      t.rows.forEach(function (r) { const raw = String(r[3]).split(/[\/,&]| او /)[0]; const ph = autoPhone(raw); if (!ph) { bad.push(x[0] + ' ' + r[0] + ': ' + r[3]); return; }
        recs.push({ tab: x[0], row_no: r[0], name: r[2] || '', phone: ph, raw: String(r[3]), course: t.layout === 'manual' ? x[1] : autoCourse(r[4], x[1]), platform: '', note: String(r[3]) !== raw ? String(r[3]) : '', sheet_date: r[1] || '' }); });
    });
    const progress = {}; if (dmLast >= from) progress['Digital Marketing'] = dmLast;
    // load the rows; the Sales Desk shares them out in its minute job (no time limit there), then we colour what went out
    const ld = sbRpc('auto_dist_load', { p_key: key, p_rows: recs, p_progress: progress });
    let st = null; for (let i = 0; i < 20; i++) { Utilities.sleep(15000); st = sbRpc('auto_dist_status', { p_key: key }); if (st && st.stage === 'done') break; }
    if (!st || st.stage !== 'done') return { ok: false, error: 'the distribution did not finish in 5 minutes', read: recs.length, added: ld.added, bad: bad };
    const by = {}; (st.rows || []).forEach(function (r) { (by[r.tab] = by[r.tab] || []).push(r.row_no); });
    const colored = {}; Object.keys(by).forEach(function (t) { colored[t] = colorLeads({ tab: t, rows: by[t] }).colored; });
    sbRpc('auto_dist_colored', { p_key: key });
    return { ok: true, read: recs.length, bad: bad, added: ld.added, skipped: st.skipped, result: st.result, colored: colored };
  } finally { lock.releaseLock(); }
}

/* ================= Edukido reservations → "Edukido Reservations" sheet, tab Reservations =================
   # | Reservation date | Child name | Child mobile | Mother name | Mother mobile | Father name | Location | Course | Payment type | Notes */
const EDUKIDO_SHEET = '1odgOc1zQbGmythdmW39E7DCJZ2FVOE1mDIvW-Qh3gkc';
function writeEdukido(r, x) {
  const ss = SpreadsheetApp.openById(EDUKIDO_SHEET); const ws = ss.getSheetByName('Reservations'); if (!ws) throw new Error('No Reservations tab in ' + ss.getName());
  const ph = digits10(r.phone);
  const last = Math.max(ws.getLastRow(), 1);
  const v = last > 1 ? ws.getRange(2, 1, last - 1, 11).getDisplayValues() : [];
  for (let i = 0; i < v.length; i++) if (ph.length === 10 && digits10(v[i][3]) === ph && norm(v[i][8]) === norm(r.course)) return { ok: true, sheet: ss.getName(), done: [{ tab: 'Reservations', row: i + 2, skipped: 'already there' }] };
  let row = 2; for (let i = v.length - 1; i >= 0; i--) if (String(v[i][2]).trim() || String(v[i][3]).trim()) { row = i + 3; break; }
  let num = 0; for (let i = 0; i < v.length; i++) { const n = Number(v[i][0]); if (n > num && (String(v[i][2]).trim() || String(v[i][3]).trim())) num = n; }
  const lists = ss.getSheetByName('Lists'); const L = lists ? lists.getRange(2, 1, 39, 3).getDisplayValues() : [];
  // keep the list value exactly as typed ("Tagmo3 " has a trailing space) so the sheet's dropdown accepts it
  const col = function (c) { return L.map(function (q) { return String(q[c]); }).filter(function (q) { return q.trim(); }); };
  const pick = function (list, val) { const nv = norm(val); if (!nv) return ''; for (let i = 0; i < list.length; i++) if (norm(list[i]) === nv) return list[i]; for (let i = 0; i < list.length; i++) if (norm(list[i]).indexOf(nv) >= 0 || nv.indexOf(norm(list[i])) >= 0) return list[i]; return ''; };
  const locRaw = String(x.location || (String(r.notes || '').match(/Location:\s*(.+)/) || [])[1] || (/online/i.test(r.attendance || '') ? 'Online' : '')).trim();
  const loc = pick(col(0), locRaw);
  const course = pick(col(1), r.course) || String(r.course || '');
  const type = /قسط|inst/i.test(r.plan || '') ? (pick(col(2), 'Installments') || 'Installments') : /كاش|cash/i.test(r.plan || '') ? (pick(col(2), 'Cash') || 'Cash') : '';
  const date = new Date((r.res_date ? String(r.res_date).slice(0, 10) : Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd')) + 'T12:00:00');
  const phoneTxt = ph.length === 10 ? '0' + ph : String(r.phone || '');
  const mp = digits10(r.mother_phone || ''); const mpTxt = mp.length === 10 ? '0' + mp : String(r.mother_phone || '');
  const notes = ['Sales: ' + (x.agent || ''), 'Paid ' + (Number(r.amount) || 0) + (r.price != null ? ' of ' + Number(r.price) : ''), r.method || '', r.code || '', locRaw && !loc ? 'Location: ' + locRaw : '', r.email || ''].filter(function (q) { return String(q).trim() && q !== 'Sales: '; }).join(' · ');
  if (row > 2) ws.getRange(row - 1, 1, 1, 11).copyTo(ws.getRange(row, 1, 1, 11), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  ws.getRange(row, 1, 1, 11).setValues([[num + 1, date, r.client_name || 'Unknown', "'" + phoneTxt, r.mother_name || '', mpTxt ? "'" + mpTxt : '', r.father_name || '', loc, course, type, notes]]);
  return { ok: true, sheet: ss.getName(), done: [{ tab: 'Reservations', row: row }] };
}

/* ===== refund reviews → the finance refunds Google Sheet (tab "الحجوزات والاستردادات") =====
   Called by the website after an admin / team leader reviews a request, and again when it is marked paid.
   One row per request, found again by its contract code in the notes column, so a later step updates the same row. */
const REFUND_SHEET = '18EEX9VcI0KtQ4yxFyaiEIAYIzMsBruiovHKTxA2MbxY';
const REFUND_TAB = 'الحجوزات والاستردادات';
function refundLog(b) {
  const a = whoAmI(b.access_token);
  if (['admin', 'tl', 'finance'].indexOf(a.me.role) < 0) throw new Error('Not allowed');
  const get = function (path) { return JSON.parse(UrlFetchApp.fetch(SB_URL + '/rest/v1/' + path, { headers: a.h, muteHttpExceptions: true }).getContentText() || '[]'); };
  const q = get('refund_requests?select=*&id=eq.' + encodeURIComponent(b.id))[0];
  if (!q || !q.id) throw new Error('Refund request not found');
  if (q.status === 'Cancelled' || q.status === 'Requested') return { ok: true, skipped: q.status };
  const r = q.reservation_id ? (get('reservations?select=round_name,course&id=eq.' + q.reservation_id)[0] || {}) : {};
  const ST = { Approved: 'قيد المراجعة', Paid: 'تم الاسترداد', Rejected: 'مرفوض', Deferred: 'مرفوض' };
  const status = ST[q.status] || q.status;
  const phone0 = function (x) { const d = String(x || '').replace(/\D/g, ''); const k = d.slice(-10); return k.length === 10 && k.charAt(0) === '1' ? '0' + k : String(x || ''); };
  const day = function (x) { const d = x ? new Date(x) : new Date(); return new Date(Utilities.formatDate(d, 'Africa/Cairo', 'yyyy/MM/dd')); };
  const rm = String(r.round_name || '').match(/(\d+)/);
  const group = rm ? 'R' + rm[1] : (r.course || q.course || '');
  const code = q.res_code || ('REQ-' + q.id);
  const note = [q.status === 'Deferred' ? 'Deferred instead of refund' : '', q.review_note || '', q.why ? 'Why: ' + q.why : '', code].filter(String).join(' · ');
  const reviewer = String(a.me.name || '').split(' ')[0];
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ws = SpreadsheetApp.openById(REFUND_SHEET).getSheetByName(REFUND_TAB);
    if (!ws) throw new Error('No tab ' + REFUND_TAB);
    const first = 4, last = Math.max(ws.getLastRow(), first);
    const v = ws.getRange(first, 1, last - first + 1, 13).getDisplayValues();
    let row = 0, lastData = first - 1;
    for (let i = 0; i < v.length; i++) {
      if (String(v[i][3]).trim() !== '') lastData = first + i;
      if (!row && String(v[i][12]).indexOf(code) >= 0) row = first + i;
    }
    /* a row someone typed by hand for this client (same mobile, request date within 30 days) counts as this request's row */
    if (!row) {
      const k = String(q.client_phone || '').replace(/\D/g, '').slice(-10), t0 = new Date(q.requested_at).getTime();
      for (let i = v.length - 1; i >= 0 && k.length === 10; i--) {
        if (String(v[i][4]).replace(/\D/g, '').slice(-10) !== k) continue;
        const m = String(v[i][6]).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (!m) continue;
        if (Math.abs(new Date(+m[3], +m[2] - 1, +m[1]).getTime() - t0) <= 30 * 86400000) { row = first + i; break; }
      }
    }
    const isNew = !row; if (isNew) row = lastData + 1;
    if (isNew) {
      ws.getRange(row, 5).setNumberFormat('@'); ws.getRange(row, 10).setNumberFormat('@');
      ws.getRange(row, 1, 1, 13).setValues([[day(q.reviewed_at), reviewer, group, q.client_name || '', phone0(q.client_phone), +q.paid_snapshot || 0,
        day(q.requested_at), q.amount != null ? +q.amount : +q.requested_amount || 0, q.wallet_name || '', phone0(q.wallet_phone), q.paid_method || q.method || '', status, note]]);
      ws.getRange(row, 1).setNumberFormat('dd/MM/yyyy'); ws.getRange(row, 7).setNumberFormat('dd/MM/yyyy');
    } else {
      const cur = String(ws.getRange(row, 12).getDisplayValue()).trim();
      if (!(cur === 'تم الاسترداد' && status !== 'تم الاسترداد')) ws.getRange(row, 12).setValue(status);
      if (q.amount != null) ws.getRange(row, 8).setValue(+q.amount);
      if (q.paid_method) ws.getRange(row, 11).setValue(q.paid_method);
    }
    return { ok: true, row: row, added: isNew, status: status };
  } finally { lock.releaseLock(); }
}

/* ===== make "System New Round 42" look like the team's "New Round 42" =====
   Every team tab is copied over (values, colours, bold), tab by tab, by name. A tab the system sheet does not have is created.
   Rows that are only in the system sheet (bookings the system wrote that the team never typed) are kept, added under the team rows. */
const TEAM_SHEET = '1h1p5cJJyZh_vWfsO5RtSgM-zo6q9a5VcbAeNsya06dU';
function syncFromTeam(b) {
  const T = SpreadsheetApp.openById(b.src || TEAM_SHEET), D = SpreadsheetApp.openById(b.dst || SHEETS.marketing); const done = [];
  const key = function (r) { return String(r[3] || '').replace(/\D/g, '').slice(-10); };
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  try {
    /* every number anywhere in the team sheet: a system row whose client the team moved to another tab is not kept twice */
    const inTeam = {};
    T.getSheets().forEach(function (s) { const n = s.getLastRow(); if (n < 1) return;
      s.getRange(1, 4, n, 1).getValues().forEach(function (r) { String(r[0]).split(/[\/,&]/).forEach(function (x) { const k = x.replace(/\D/g, '').slice(-10); if (k.length === 10) inTeam[k] = 1; }); }); });
    T.getSheets().forEach(function (s, idx) {
      const name = s.getName(); let d = D.getSheetByName(name);
      const nc = Math.max(s.getLastColumn(), 11), nr = Math.max(s.getLastRow(), 1);
      const rg = s.getRange(1, 1, nr, nc); const v = rg.getValues(), bg = rg.getBackgrounds(), fc = rg.getFontColors(), fw = rg.getFontWeights();
      let keep = [];
      if (!d) { d = D.insertSheet(name, Math.min(idx, D.getSheets().length)); }
      else {
        const dl = d.getLastRow(), dc = Math.max(d.getLastColumn(), 11);
        if (dl > 0) {
          const have = {}; v.forEach(function (r) { const k = key(r); if (k.length === 10) have[k] = 1; });
          const dv = d.getRange(1, 1, dl, Math.max(dc, nc)).getValues();
          keep = dv.filter(function (r) { const k = key(r); return k.length === 10 && !have[k] && !inTeam[k] && String(r[2]).trim(); })
                   .map(function (r) { r = r.slice(0, nc); while (r.length < nc) r.push(''); return r; });
          d.getRange(1, 1, dl, Math.max(dc, nc)).clearContent().setBackground(null).setFontColor(null).setFontWeight(null);
        }
      }
      const need = nr + keep.length + 5; if (d.getMaxRows() < need) d.insertRowsAfter(d.getMaxRows(), need - d.getMaxRows());
      if (d.getMaxColumns() < nc) d.insertColumnsAfter(d.getMaxColumns(), nc - d.getMaxColumns());
      d.getRange(1, 1, nr, nc).setValues(v).setBackgrounds(bg).setFontColors(fc).setFontWeights(fw);
      if (keep.length) d.getRange(nr + 1, 1, keep.length, nc).setValues(keep);
      for (let c = 1; c <= nc; c++) { try { d.setColumnWidth(c, s.getColumnWidth(c)); } catch (e) {} }
      d.setRightToLeft(s.isRightToLeft());
      done.push(name + ': ' + nr + ' rows' + (keep.length ? ' + ' + keep.length + ' kept from the system' : ''));
    });
    const extra = D.getSheets().map(function (x) { return x.getName(); }).filter(function (n) { return !T.getSheetByName(n); });
    return { ok: true, done: done, only_in_system: extra };
  } finally { lock.releaseLock(); }
}
