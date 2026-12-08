/**
 * ZonoFit — "Suggest a gym" receiver (Google Apps Script web app). Zero cost.
 *
 * SETUP (5 minutes):
 *  1. Create a NEW Google Sheet (e.g. "ZonoFit Gym Suggestions"). Do NOT use the gym master sheet.
 *  2. Extensions → Apps Script → paste this whole file into Code.gs.
 *  3. Project Settings → Script properties → add  SHARED_SECRET = <long random string>
 *     (same value as APPS_SCRIPT_SECRET in your hosting env vars). Generate one with:
 *     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *  4. Deploy → New deployment → type "Web app" → Execute as: Me → Who has access: Anyone → Deploy.
 *  5. Copy the /exec URL → set it as APPS_SCRIPT_URL in Vercel/Netlify env vars.
 *
 * The website never calls this URL directly; only the serverless function does (with the secret).
 * Re-validates everything server-side here as a second layer and neutralises spreadsheet formulas.
 */
var SHEET_NAME = 'Suggestions';
var DAILY_CAP = 300;            // global safety cap per day
var MAX_LEN = { gymName: 80, area: 80, name: 60, contact: 40 };

function doPost(e) {
  try {
    if (!e || !e.postData || e.postData.length > 4096) return out_(false);
    var data = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SHARED_SECRET');
    if (!secret || typeof data.secret !== 'string' || data.secret !== secret) return out_(false);

    var row = {};
    for (var k in MAX_LEN) {
      var v = typeof data[k] === 'string' ? data[k].replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
      if (v.length > MAX_LEN[k]) return out_(false);
      row[k] = safe_(v);
    }
    if (row.gymName.length < 2 || row.area.length < 2) return out_(false);

    // global daily cap
    var cache = CacheService.getScriptCache();
    var key = 'n_' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyyMMdd');
    var n = Number(cache.get(key) || 0);
    if (n >= DAILY_CAP) return out_(false);
    cache.put(key, String(n + 1), 21600);

    var lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
      if (sh.getLastRow() === 0) sh.appendRow(['Received (IST)', 'Gym name', 'City / area', 'Suggested by', 'Phone / Instagram', 'Status']);
      sh.appendRow([Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm'), row.gymName, row.area, row.name, row.contact, 'New']);
    } finally { lock.releaseLock(); }
    return out_(true);
  } catch (err) {
    return out_(false);
  }
}

/** Formula-injection guard: anything starting with = + - @ tab CR | is stored as plain text. */
function safe_(s) { return /^[=+\-@\t\r|]/.test(s) ? "'" + s : s; }
function out_(ok) { return ContentService.createTextOutput(JSON.stringify({ ok: ok })).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return out_(false); }
