/**
 * Sales Desk · InstantDM sheet → daily automatic distribution
 *
 * Every day between 1:15 and 1:45 PM (Cairo) this sends the new numbers at the end of each course tab
 * to the Sales Desk waiting list. At 2:00 PM the system gives them out to the agents
 * (Import Leads → Automatic distribution). A number that is already in the system goes back
 * to the agent who has it, as a new call.
 *
 * "New numbers" = the rows added after the last row this script sent from that tab. After sending,
 * the rows are coloured light purple so everyone can see they were given out. (Colour alone is not used
 * to find new rows, because Google Sheets copies the colour of the row above onto new rows.)
 *
 * One-time setup (Extensions → Apps Script in the InstantDM sheet):
 *   1. Paste this file.
 *   2. Project Settings (gear) → Script properties → add INBOX_TOKEN = the token from Supabase
 *      (table app_secrets, key inbox_token).
 *   3. Choose the function "setup" at the top and press Run once; allow the permissions.
 */

const SUPABASE_URL = 'https://iullsdhjaifrqhoymwkf.supabase.co';
// public key (the same one the website uses); the token above is what lets this script add numbers
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml1bGxzZGhqYWlmcnFob3ltd2tmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNDUxNDgsImV4cCI6MjExMDYyMTE0OH0.vxGtFm45QlANu3wZxwPXL0k51w9AYBMmGoQ9M6tzDsg';

// tab → course in the system ('graphic' = Graphic Empire or Video Editing, from the course column)
const TABS = {
  'Digital Marketing': 'Marketing Course',
  'مش محدد الكورس': 'Marketing Course',
  'PR & Events': 'PR Course',
  'Graphic & Editing': 'graphic',
};
// first run only: the last row already in the system on 7 Dec 2026 (everything after it is sent)
const START = {
  'Digital Marketing': 4338,
  'PR & Events': 597,
  'Graphic & Editing': 1048,
  'مش محدد الكورس': 1678,
};
const COLS = 9;                 // A:I  التاريخ | يوزر | الاسم | الرقم | الكورس | CRM | بيانات خام | طريقة التواصل | المنصة
const DONE_COLOR = '#d9d2e9';   // light purple = sent to the system

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sales Desk')
    .addItem('ابعت الأرقام الجديدة للسيستم دلوقتي', 'sendNewNumbers')
    .addToUi();
}

/** Run once: creates the daily 1 PM trigger (Cairo time). */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendNewNumbers')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendNewNumbers').timeBased().everyDays(1).atHour(13).nearMinute(30)
    .inTimezone('Africa/Cairo').create();
  const token = PropertiesService.getScriptProperties().getProperty('INBOX_TOKEN');
  return token ? 'Ready: runs every day 1:15–1:45 PM Cairo time.' : 'Trigger made. Add INBOX_TOKEN in Script properties.';
}

function sendNewNumbers() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('INBOX_TOKEN');
  if (!token) throw new Error('Add INBOX_TOKEN in Project Settings → Script properties');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActive();
    const report = [];
    for (const tab of Object.keys(TABS)) {
      const sh = ss.getSheetByName(tab);
      if (!sh) { report.push(tab + ': tab not found'); continue; }
      const last = sh.getLastRow();
      const saved = props.getProperty('last_' + tab);
      const from = Number(saved != null ? saved : (START[tab] != null ? START[tab] : last));
      if (last <= from) { report.push(tab + ': 0'); continue; }
      const n = last - from;
      const vals = sh.getRange(from + 1, 1, n, COLS).getDisplayValues();
      const rows = [];
      vals.forEach((v, i) => {
        const rowNo = from + 1 + i;
        const raw = String(v[3] || '').trim();
        if (!raw) return;
        const phone = normPhone(raw) || normPhone(v[6]);
        let course = TABS[tab];
        if (course === 'graphic') course = /edit|ايديت|إيديت|مونتاج|video|فيديو/i.test(v[4]) ? 'Video Editing Course' : 'Graphic Empire';
        rows.push({
          key: tab + ':' + rowNo + ':' + (phone || raw),
          tab: tab, row: rowNo, name: v[2] || '', phone: phone || '', raw: raw,
          course: course, platform: v[8] || 'Instagram', note: v[7] || '', date: v[0] || '',
        });
      });
      if (rows.length) pushRows(token, rows);
      sh.getRange(from + 1, 1, n, COLS).setBackground(DONE_COLOR);
      props.setProperty('last_' + tab, String(last));
      report.push(tab + ': ' + rows.length);
    }
    console.log(report.join(' | '));
    return report.join(' | ');
  } finally {
    lock.releaseLock();
  }
}

function pushRows(token, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/inbox_push', {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
      payload: JSON.stringify({ p_token: token, p_rows: rows.slice(i, i + 200) }),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() >= 300) throw new Error('Sales Desk refused the numbers: ' + res.getContentText());
  }
}

/** Egyptian mobile → +20XXXXXXXXXX (same rule as the website); anything else → '' */
function normPhone(raw) {
  let s = String(raw || '')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/\D/g, '');
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('20') && s.length === 12) s = s.slice(2);
  else if (s.startsWith('0') && s.length === 11) s = s.slice(1);
  return /^1[0125]\d{8}$/.test(s) ? '+20' + s : '';
}
