/**
 * Asser's Daily Report → Telegram.
 * A separate Apps Script project (NOT the InstantDM one, NOT the export one). Deployed as a web app that runs as the owner.
 * Every night at 11:55 PM Cairo the Sales Desk database posts the day's numbers here (see sql/update-29.sql).
 * This script adds today's InstantDM sheet counts, writes the report in the usual layout and sends it on Telegram.
 * If Telegram fails, it emails the report to the script owner instead.
 *
 * Script properties (Project Settings → Script properties):
 *   TG_TOKEN  – the Telegram bot token from @BotFather (paste it yourself; never share it)
 *   TG_CHAT   – filled in by linkTelegram() after you send /start to the bot
 */

const SHEET_ID = '11yf4NSUX4TvwxsLZap4mNIlOK4X8rM4fFN7D7YqrRCY'; // InstantDM sheet (read only)
const TZ = 'Africa/Cairo';

// Sales team in report order: system name → report name, leads-list name.
const TEAM = [
  { sys: 'Omnia Nasser',   name: 'Omneya',    lead: 'Omnia' },
  { sys: 'Abdullah Alaa',  name: 'Abdullah',  lead: 'Abdullah' },
  { sys: 'Kholoud',        name: 'Khloud',    lead: 'Khloud' },
  { sys: 'Mayada Mohamed', name: 'Mayada',    lead: 'Mayada' },
  { sys: 'Omar Zein',      name: 'Omar zein', lead: 'Omar' },
  { sys: 'Omar Azzam',     name: 'Azzam',     lead: 'Azzam' },
  { sys: 'Zeina Hesham',   name: 'Zeina',     lead: 'Zeina' },
  { sys: 'Nada Mostafa',   name: 'Nada',      lead: 'Nada' },
  { sys: 'Alaa Mahmoud',   name: 'Alaa',      lead: 'Alaa' },
  { sys: 'Marwa Sabaai',   name: 'Marwa',     lead: 'Marwa' },
];
const LEADS_ORDER = ['Abdullah', 'Omnia', 'Mayada', 'Nada', 'Marwa', 'Omar', 'Azzam', 'Zeina', 'Khloud', 'Alaa'];

const COURSE = { 'Marketing Course': 'Marketing', 'Graphic Empire': 'Graphics', 'Video Editing Course': 'Editing', 'PR Course': 'PR' };
const SHORT = { Marketing: 'mr', Graphics: 'gr', Editing: 'ed', PR: 'pr' };
const TABS = [
  ['Digital Marketing', 'Marketing : %n leads'],
  ['Graphic & Editing', 'Graphics & Editing : %n leads'],
  ['PR & Events', 'PR : %n leads'],
  ['مش محدد الكورس', 'مش محدد الكورس %n leads'],
];

// ---------- web app ----------
function doGet() { return out({ ok: true, ready: true }); }

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.action !== 'asser_report' || !body.data) return out({ ok: false, error: 'unknown action' });
    const text = buildReport(body.data);
    deliver(text);
    return out({ ok: true });
  } catch (err) {
    try { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "Asser's Report failed", String(err && err.stack || err)); } catch (_) {}
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ---------- report ----------
function buildReport(data) {
  const day = data.day; // YYYY-MM-DD (Cairo)
  const [Y, M, D] = day.split('-').map(Number);
  const dm = D + '/' + M;
  const res = data.res || [], leads = data.leads || [], reports = data.reports || [];
  const sysToTeam = {}; TEAM.forEach(t => sysToTeam[t.sys] = t);

  // reservations
  const perAg = {}, perCourse = { Marketing: 0, Graphics: 0, Editing: 0, PR: 0 }, perRound = {}, leadDays = {};
  let total = 0;
  res.forEach(r => {
    const n = Number(r.n) || 0, c = COURSE[r.course] || r.course;
    total += n;
    perAg[r.ag] = (perAg[r.ag] || 0) + n;
    perCourse[c] = (perCourse[c] || 0) + n;
    const rk = roundName(r.rnd, c);
    perRound[rk] = (perRound[rk] || 0) + n;
    if (!leadDays[c]) leadDays[c] = {};
    const ld = r.ld ? shortDay(r.ld) : 'no lead';
    leadDays[c][ld] = (leadDays[c][ld] || 0) + n;
  });

  const L = [];
  L.push("Asser's Report " + dm, '', 'Reservations ' + dm);
  TEAM.forEach(t => L.push(t.name + ' : ' + (perAg[t.sys] || 0)));
  Object.keys(perAg).filter(a => !sysToTeam[a]).forEach(a => L.push('Others (' + a.split(' ')[0] + ') : ' + perAg[a]));
  L.push('Total Reservation : ' + total);
  ['Marketing', 'Graphics', 'Editing', 'PR'].forEach(c => L.push((perCourse[c] || 0) + ' ' + c));
  Object.keys(perCourse).filter(c => ['Marketing', 'Graphics', 'Editing', 'PR'].indexOf(c) < 0 && perCourse[c]).forEach(c => L.push(perCourse[c] + ' ' + c));
  const rounds = Object.keys(perRound).sort(roundSort).map(k => perRound[k] + ' - ' + k);
  L.push('( ' + (rounds.length ? rounds.join(' / ') : '-') + ' )');
  L.push('————', '- ', '- ', '—————————');

  // daily reports
  const sent = TEAM.filter(t => reports.indexOf(t.sys) >= 0).map(t => t.name);
  const notSent = TEAM.filter(t => reports.indexOf(t.sys) < 0).map(t => t.name);
  L.push('Daily Reports', 'سلموا : ' + (sent.join(' , ') || '-'), 'مسلموش : ' + (notSent.join(' , ') || '-'), '—————————');

  L.push('MISSIONS CHECKLIST*',
    '• تاكيد من توزيعه الكولز ( )',
    '- 2 Stories ( )',
    '• اتاكدت انهم بداوا كولز ( )',
    '• مراجعه ال Reservations ( )',
    '• راجعت الحجوزات',
    '• شوفت Daily Reports Team ( )',
    '• بعت ال Daily Report بتاعي ( )',
    '• اتاكدت انهم عاملوا Follow Up ( )',
    '===============',
    'الحجوزات جاية من يوم ايه');

  const sortedDays = obj => Object.keys(obj || {}).sort((a, b) => dayKey(b, M) - dayKey(a, M));
  L.push('Marketing : ');
  sortedDays(leadDays.Marketing).forEach(k => L.push(k + ' : ' + leadDays.Marketing[k]));
  ['Graphics', 'Editing', 'PR'].forEach(c => {
    const ks = sortedDays(leadDays[c]);
    if (c === 'Editing' && !ks.length) return;
    L.push(c + ' : ' + (ks.length ? ks.map(k => k + ' : ' + leadDays[c][k]).join(' / ') : '-'));
  });

  // InstantDM sheet
  L.push('', '—————————', 'Total Leads Today : ( الشيت الجديد بس )');
  const counts = sheetCounts(Utilities.formatDate(new Date(Date.UTC(Y, M - 1, D, 12)), TZ, 'dd/MM/yyyy'));
  TABS.forEach(([tab, fmt]) => L.push(fmt.replace('%n', counts[tab] == null ? '?' : counts[tab])));

  // leads given out today
  L.push('—————————', 'Leads');
  const byLead = {};
  leads.forEach(x => {
    const t = sysToTeam[x.ag]; if (!t) return;
    (byLead[t.lead] = byLead[t.lead] || {})[COURSE[x.course] || x.course] = Number(x.n) || 0;
  });
  LEADS_ORDER.forEach(nm => L.push(nm + ' ' + leadText(byLead[nm])));
  return L.join('\n');
}

function roundName(rnd, course) {
  if (/alex/i.test(rnd)) return 'Alex';
  const m = String(rnd).match(/(\d+)\s*$/);
  if (!m) return rnd;
  if (course === 'Marketing') return 'r' + m[1];
  return course + ' r' + m[1]; // PR r9, Graphics r10 → shown as "Graphic r10" below
}
function roundSort(a, b) {
  const rank = k => /^r\d/.test(k) ? 0 : k === 'Alex' ? 1 : /^PR/.test(k) ? 2 : /^Graph/.test(k) ? 3 : /^Edit/.test(k) ? 4 : 5;
  return rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true });
}
function shortDay(ddmm) { const [d, m] = ddmm.split('/').map(Number); return d + '/' + m; }
function dayKey(dm, curMonth) {
  if (dm === 'no lead') return -1;
  const [d, m] = dm.split('/').map(Number);
  const y = m > curMonth ? 0 : 1; // a later month than now means last year
  return y * 10000 + m * 100 + d;
}
function leadText(c) {
  if (!c) return '0';
  const ks = Object.keys(c).filter(k => c[k]);
  const tot = ks.reduce((s, k) => s + c[k], 0);
  if (!ks.length) return '0';
  if (ks.length === 1) return ks[0] === 'Marketing' ? String(tot) : tot + ' ' + (SHORT[ks[0]] || ks[0]);
  return tot + ' (' + ks.map(k => c[k] + ' ' + (SHORT[k] || k)).join(' + ') + ')';
}

// Count rows in column A that start with today's date (dd/MM/yyyy), looking at the last 1500 rows of each tab.
function sheetCounts(today) {
  const res = {};
  let ss = null;
  try { ss = SpreadsheetApp.openById(SHEET_ID); } catch (e) { ss = null; }
  TABS.forEach(([tab]) => {
    try {
      const sh = ss.getSheetByName(tab);
      const last = sh.getLastRow(), start = Math.max(1, last - 1500);
      const vals = sh.getRange(start, 1, last - start + 1, 1).getDisplayValues();
      res[tab] = vals.filter(r => String(r[0]).trim().indexOf(today) === 0).length;
    } catch (e) { res[tab] = null; }
  });
  return res;
}

// ---------- delivery ----------
function deliver(text) {
  text = text.replace(/Graphics r(\d+)/g, 'Graphic r$1');
  const p = PropertiesService.getScriptProperties();
  const token = (p.getProperty('TG_TOKEN') || '').trim(), chat = p.getProperty('TG_CHAT');
  if (token && chat) {
    const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      payload: JSON.stringify({ chat_id: chat, text: text }),
    });
    if (r.getResponseCode() === 200) return;
  }
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "Asser's Report", text);
}

// Run once by hand to give the script every permission it needs (sheet, Telegram, email). Tick "Select all" on Google's screen.
function checkSetup() {
  const name = SpreadsheetApp.openById(SHEET_ID).getName();
  const quota = MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://api.telegram.org', { muteHttpExceptions: true });
  Logger.log('OK: sheet "' + name + '", email quota ' + quota);
}

// Run once by hand after you send /start to your bot: saves your chat id and sends a test message.
function linkTelegram() {
  const p = PropertiesService.getScriptProperties(), token = p.getProperty('TG_TOKEN');
  if (!token) throw new Error('Add TG_TOKEN in Project Settings → Script properties first');
  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token.trim() + '/getUpdates', { muteHttpExceptions: true });
  const u = JSON.parse(resp.getContentText());
  if (!u.ok) throw new Error('Telegram refused the token (' + resp.getResponseCode() + ' ' + (u.description || '') + '). Copy the token again from @BotFather into TG_TOKEN.');
  const msgs = (u.result || []).filter(x => x.message && x.message.chat);
  if (!msgs.length) throw new Error('Open your bot in Telegram, press Start (or send /start), then run this again');
  const chat = String(msgs[msgs.length - 1].message.chat.id);
  p.setProperty('TG_CHAT', chat);
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token.trim() + '/sendMessage', {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chat, text: 'تمام، تقرير اسر هيوصلك هنا كل يوم الساعة 11:55 بالليل' }),
  });
}
