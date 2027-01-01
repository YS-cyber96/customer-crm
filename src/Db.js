/**
 * Db.js — the Google Sheet is the database.
 * Every tab has a fixed header row. All cells are stored as plain text
 * so phone numbers, IC numbers and dates are never auto-converted by Sheets.
 */

var SCHEMA_ = {
  Customers: [
    'id', 'created_at', 'full_name', 'nickname', 'phone', 'ic_number', 'birthday',
    'lead_source', 'platform', 'referrer_id', 'referrer_name', 'product', 'income_type', 'inquiry', 'notes',
    'stage', 'next_followup_date', 'last_contact_date', 'docs_status', 'updated_at',
    'company_name', // v2.1, new columns go at the end so older sheets only need a new header
    'contact_again_date', // v2.5: for final stages (Closed: check back): when to contact this customer again
    'lead_code' // v2.10: the code of the lead in Telegram, e.g. #L-12
  ],
  FollowUps: ['id', 'customer_id', 'date', 'note', 'stage_before', 'stage_after', 'next_followup_date',
    'kind' // v2.2: '' = follow-up / stage change / deal, 'note' = a plain note (does not count as contact)
  ],
  Deals: [
    'id', 'customer_id', 'closed_date', 'product', 'loan_amount', 'total_rate', 'base_rate',
    'costing_rate', 'fee_amount', 'commission_amount', 'breakdown',
    'sales_amount' // v2.9: typed in for every deal; empty on deals closed before that
  ],
  Templates: ['id', 'name', 'body'],
  Settings: ['key', 'value']
};

function getSheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('Missing tab "' + name + '". Reload the app to run setup again.');
  return sh;
}

/** Runs fn while holding a lock so two writes never overlap. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The sheet is busy. Please try again in a few seconds.');
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** Reads a tab into an array of plain objects (all values as strings). */
function readTable_(name) {
  var sh = getSheet_(name);
  var headers = SCHEMA_[name];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  var out = [];
  for (var r = 0; r < values.length; r++) {
    if (String(values[r][0]) === '') continue; // skip blank rows
    var o = {};
    for (var i = 0; i < headers.length; i++) {
      var v = values[r][i];
      if (v instanceof Date) v = Utilities.formatDate(v, TZ_, 'yyyy-MM-dd'); // hand-edited cells
      o[headers[i]] = v === null || v === undefined ? '' : String(v);
    }
    out.push(o);
  }
  return out;
}

/** Stops Sheets from treating text like "=..." or "-..." as a formula. */
function safeCell_(v) {
  var s = v === null || v === undefined ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function rowValues_(name, obj) {
  return SCHEMA_[name].map(function (h) { return safeCell_(obj[h]); });
}

/** Row number (1-based) of the record with this id, or -1. */
function findRow_(name, id) {
  var sh = getSheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function writeRow_(name, rowNum, obj) {
  var sh = getSheet_(name);
  var range = sh.getRange(rowNum, 1, 1, SCHEMA_[name].length);
  range.setNumberFormat('@');
  range.setValues([rowValues_(name, obj)]);
}

function appendRecord_(name, obj) {
  writeRow_(name, getSheet_(name).getLastRow() + 1, obj);
}

/** Insert or update by id. Must be called inside withLock_. */
function upsertRecord_(name, obj) {
  var row = findRow_(name, obj.id);
  if (row === -1) appendRecord_(name, obj);
  else writeRow_(name, row, obj);
}
