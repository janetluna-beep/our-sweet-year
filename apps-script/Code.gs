/**
 * Our Sweet Year: Google Apps Script back end.
 * Script Properties to set: PASSCODE, EMAILS, SITE_URL (optional: NAMES, LOVE_NOTE).
 * Then run setup() once and deploy as a web app.
 */
const REMIND_ON = '2028-01-01';
const MAX_ITEMS = 200;
const MAX_TITLE = 60;
const MAX_GOAL = 500;
const MAX_PHOTO = 2000000; // data URL characters
const MAX_TRIES = 10;
const LOCK_MINUTES = 15;

function props_() {
  return PropertiesService.getScriptProperties();
}

function setup() {
  const p = props_();
  const code = p.getProperty('PASSCODE');
  if (!code || code.length < 6) throw new Error('Set PASSCODE (6+ characters) in Script Properties.');
  if (!emails_().length) throw new Error('Set EMAILS (comma separated) in Script Properties.');
  if (!p.getProperty('SITE_URL')) throw new Error('Set SITE_URL in Script Properties.');

  if (!p.getProperty('SHEET_ID')) {
    const ss = SpreadsheetApp.create('Our Sweet Year');
    ss.getSheets()[0].setName('Cake').appendRow(['id', 'title', 'fileId', 'created']);
    ss.insertSheet('Goal').appendRow(['text', 'updated']);
    p.setProperty('SHEET_ID', ss.getId());
  }
  if (!p.getProperty('FOLDER_ID')) {
    p.setProperty('FOLDER_ID', DriveApp.createFolder('Our Sweet Year photos').getId());
  }

  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'sendReminder')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendReminder').timeBased().everyDays(1).atHour(9).create();
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    checkCode_(req.code);
    const actions = { open: open_, add: add_, update: update_, delete: remove_, photo: photo_, setGoal: setGoal_ };
    if (!Object.prototype.hasOwnProperty.call(actions, req.action)) fail_('bad_request');
    const readOnly = req.action === 'open' || req.action === 'photo';
    const data = readOnly ? actions[req.action](req) : withLock_(() => actions[req.action](req));
    return json_(Object.assign({ ok: true }, data));
  } catch (err) {
    if (!err.code) console.error(err);
    return json_({ ok: false, error: err.code || 'server_error' });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code) {
  const err = new Error(code);
  err.code = code;
  throw err;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

// Locked so that parallel guesses cannot slip past the attempt limit.
function checkCode_(code) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache();
    const tries = Number(cache.get('tries') || 0);
    if (tries >= MAX_TRIES) fail_('locked');
    const real = props_().getProperty('PASSCODE');
    if (!real || code !== real) {
      cache.put('tries', String(tries + 1), LOCK_MINUTES * 60);
      fail_('bad_code');
    }
  } finally {
    lock.releaseLock();
  }
}

function sheet_(name) {
  return SpreadsheetApp.openById(props_().getProperty('SHEET_ID')).getSheetByName(name);
}

// The leading apostrophe keeps Sheets from reading text as a formula, date or number.
function text_(value) {
  return "'" + value;
}

function rows_() {
  return sheet_('Cake')
    .getDataRange()
    .getValues()
    .slice(1)
    .map((r, i) => ({ row: i + 2, id: String(r[0]), title: String(r[1]), fileId: String(r[2]), created: String(r[3]) }));
}

function find_(id) {
  return rows_().find((r) => r.id === id) || fail_('not_found');
}

function public_(r) {
  return { id: r.id, title: r.title, created: r.created };
}

function goal_() {
  const values = sheet_('Goal').getDataRange().getValues();
  return values.length > 1 ? { text: String(values[1][0]), updated: String(values[1][1]) } : null;
}

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function clean_(value, max) {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s || s.length > max) fail_('bad_request');
  return s;
}

function savePhoto_(dataUrl, id) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_PHOTO) fail_('bad_photo');
  const m = dataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/);
  if (!m) fail_('bad_photo');
  const blob = Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', id + '.jpg');
  return DriveApp.getFolderById(props_().getProperty('FOLDER_ID')).createFile(blob).getId();
}

function trash_(fileId) {
  DriveApp.getFileById(fileId).setTrashed(true);
}

function open_() {
  return {
    names: props_().getProperty('NAMES') || '',
    note: props_().getProperty('LOVE_NOTE') || '',
    items: rows_().map(public_),
    goal: goal_(),
    goalLocked: today_() >= REMIND_ON,
  };
}

function add_(req) {
  if (!/^[a-z0-9-]{8,40}$/i.test(req.id)) fail_('bad_request');
  const rows = rows_();
  // A retry after a dropped connection must not add the same memory twice.
  const existing = rows.find((r) => r.id === req.id);
  if (existing) return { item: public_(existing) };
  if (rows.length >= MAX_ITEMS) fail_('full');
  const title = clean_(req.title, MAX_TITLE);
  const created = new Date().toISOString();
  const fileId = savePhoto_(req.photo, req.id);
  sheet_('Cake').appendRow([text_(req.id), text_(title), text_(fileId), text_(created)]);
  return { item: { id: req.id, title: title, created: created } };
}

function update_(req) {
  const r = find_(req.id);
  const title = clean_(req.title, MAX_TITLE);
  const fileId = req.photo ? savePhoto_(req.photo, r.id) : r.fileId;
  sheet_('Cake').getRange(r.row, 2, 1, 2).setValues([[text_(title), text_(fileId)]]);
  if (fileId !== r.fileId) trash_(r.fileId);
  return { item: { id: r.id, title: title, created: r.created } };
}

function remove_(req) {
  const r = rows_().find((x) => x.id === req.id);
  if (r) {
    sheet_('Cake').deleteRow(r.row);
    trash_(r.fileId);
  }
  return {};
}

function photo_(req) {
  const blob = DriveApp.getFileById(find_(req.id).fileId).getBlob();
  return { photo: 'data:image/jpeg;base64,' + Utilities.base64Encode(blob.getBytes()) };
}

function setGoal_(req) {
  if (today_() >= REMIND_ON) fail_('goal_locked');
  const goal = { text: clean_(req.text, MAX_GOAL), updated: new Date().toISOString() };
  sheet_('Goal').getRange(2, 1, 1, 2).setValues([[text_(goal.text), text_(goal.updated)]]);
  return { goal: goal };
}

function emails_() {
  return (props_().getProperty('EMAILS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function mail_(subject, goalText) {
  MailApp.sendEmail({
    to: emails_().join(','),
    subject: subject,
    body:
      'Hi lovebirds! 🍓🐰\n\n' +
      'This is the goal you set together for 2027:\n\n' +
      '"' + goalText + '"\n\n' +
      'Did you do it? Come see your cake:\n' +
      props_().getProperty('SITE_URL') + '\n\nHappy New Year 💗',
  });
}

/** Runs daily; emails once, on or after REMIND_ON. */
function sendReminder() {
  withLock_(() => {
    if (today_() < REMIND_ON || props_().getProperty('REMINDER_SENT')) return;
    const goal = goal_();
    if (!goal) return;
    mail_('🎂 Happy New Year! Remember your 2027 goal?', goal.text);
    props_().setProperty('REMINDER_SENT', new Date().toISOString());
  });
}

/** Run by hand to check that both inboxes receive the email. */
function sendTestEmail() {
  const goal = goal_();
  mail_('🍓 Test: Our Sweet Year reminder', goal ? goal.text : '(your goal will appear here)');
}
