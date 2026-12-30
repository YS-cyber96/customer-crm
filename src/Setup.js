/**
 * Setup.js — first-run wizard and settings storage.
 * Nothing personal is hardcoded: name and company come from the wizard.
 */

function defaultTemplates_() {
  return [
    {
      name: 'Follow-up',
      body: 'Hi {nickname}, this is {my_name} from {company}. Just checking in on your financing enquiry. ' +
        'Any updates on your side? Happy to answer any questions.'
    },
    {
      name: 'Document request',
      body: 'Hi {nickname}, to move your application forward I still need these documents:\n' +
        '{missing_docs}\n\nYou can send clear photos or PDFs here. Thank you!\n{my_name}, {company}'
    },
    {
      name: 'Birthday greeting',
      body: 'Happy birthday, {nickname}! 🎂 Wishing you good health and a great year ahead. {my_name}'
    }
  ];
}

function isSetupDone_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('Settings');
  if (!sh) return false;
  var s = readSettingsRaw_();
  return s.setup_done === true;
}

/** Settings tab: one row per key, value stored as JSON. */
function readSettingsRaw_() {
  var out = {};
  readTable_('Settings').forEach(function (r) {
    out[r.key] = Logic.parseJSON(r.value, r.value);
  });
  return out;
}

function readSettings_() {
  var defaults = Logic.defaultSettings();
  var saved = readSettingsRaw_();
  Object.keys(saved).forEach(function (k) { defaults[k] = saved[k]; });
  return defaults;
}

function writeSettings_(obj) {
  var sh = getSheet_('Settings');
  var existing = {};
  readTable_('Settings').forEach(function (r, i) { existing[r.key] = i + 2; });
  Object.keys(obj).forEach(function (k) {
    var rec = { key: k, value: JSON.stringify(obj[k]) };
    if (existing[k]) writeRow_('Settings', existing[k], rec);
    else { appendRecord_('Settings', rec); existing[k] = sh.getLastRow(); }
  });
}

/** Adds any settings keys that a newer app version introduced. */
function ensureSettingsDefaults_() {
  var saved = readSettingsRaw_();
  var defaults = Logic.defaultSettings();
  var missing = {};
  Object.keys(defaults).forEach(function (k) { if (!(k in saved)) missing[k] = defaults[k]; });
  if (Object.keys(missing).length) withLock_(function () { writeSettings_(missing); });
  return readSettings_();
}

/**
 * One-off upgrades for sheets made by an older version. Safe to run every load.
 * v0.2: "source" column -> "lead_source" + "platform".
 *   Facebook/TikTok/XHS/Douyin -> Normal Lead + that platform; Referral stays Referral.
 * v0.3: platform belongs to Normal Lead. Fixes rows v0.2 marked "Marketing Lead + platform".
 * v2.4: Not Eligible, Went Missing etc. are grouped under "Unsuccessful" in the stage menus (settings only; customers are not touched).
 * v2.3: "Referral" is no longer a lead source; those customers become Normal Lead and keep their referrer.
 */
function migrate_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('Customers');
  if (!sh || sh.getLastColumn() < 1) return;
  var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var col = hdr.indexOf('source') + 1;
  if (col >= 1) migrateSourceColumn_(sh, col);
  migratePlatformOwner_(sh);
  migrateReferralSource_(sh);
  migrateUnsuccessful_();
  addMissingColumns_(sh, 'Customers');
  ['FollowUps', 'Deals'].forEach(function (name) {
    var tab = SpreadsheetApp.getActive().getSheetByName(name);
    if (tab && tab.getLastColumn() >= 1) addMissingColumns_(tab, name);
  });
}

/** v2.1+: new columns are added at the end of a tab; write any missing header. */
function addMissingColumns_(sh, name) {
  var cols = SCHEMA_[name];
  var hdr = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), cols.length)).getValues()[0].map(String);
  cols.forEach(function (h, i) {
    if (hdr.indexOf(h) !== -1 || (hdr[i] && hdr[i] !== '')) return;
    withLock_(function () {
      sh.getRange(1, i + 1).setValue(h).setFontWeight('bold');
      sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
  });
}

function migrateSourceColumn_(sh, col) {
  withLock_(function () {
    sh.insertColumnAfter(col);
    sh.getRange(1, col, 1, 2).setValues([['lead_source', 'platform']]).setFontWeight('bold');
    sh.getRange(1, col + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    var last = sh.getLastRow();
    if (last >= 2) {
      var rng = sh.getRange(2, col, last - 1, 2);
      rng.setValues(rng.getValues().map(function (r) {
        var v = String(r[0]);
        if (!v || v === 'Referral') return [v, ''];
        return ['Normal Lead', v];
      }));
    }
    // drop the old settings keys
    var st = SpreadsheetApp.getActive().getSheetByName('Settings');
    if (st && st.getLastRow() >= 2) {
      var keys = st.getRange(2, 1, st.getLastRow() - 1, 1).getValues();
      for (var i = keys.length - 1; i >= 0; i--) {
        if (keys[i][0] === 'sources' || keys[i][0] === 'source_keywords') st.deleteRow(i + 2);
      }
    }
  });
}

/** v0.3: the old "platform_lead_source" setting marks sheets that v0.2 migrated. */
function migratePlatformOwner_(sh) {
  var st = SpreadsheetApp.getActive().getSheetByName('Settings');
  if (!st || st.getLastRow() < 2) return;
  var keys = st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); });
  var k = keys.indexOf('platform_lead_source');
  if (k === -1) return;
  withLock_(function () {
    var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var ls = hdr.indexOf('lead_source'), pf = hdr.indexOf('platform');
    var last = sh.getLastRow();
    if (ls !== -1 && pf === ls + 1 && last >= 2) {
      var rng = sh.getRange(2, ls + 1, last - 1, 2);
      rng.setValues(rng.getValues().map(function (r) {
        var src = String(r[0]), plat = String(r[1]);
        if (!plat) return [src, plat];
        if (src === 'Marketing Lead' || src === '') return ['Normal Lead', plat];
        if (src !== 'Normal Lead') return [src, '']; // e.g. Referral: platform does not apply
        return [src, plat];
      }));
    }
    st.deleteRow(k + 2);
  });
}

/** v2.3: the old "referral_source" setting marks sheets that still have Referral as a lead source. */
function migrateReferralSource_(sh) {
  if (!('referral_source' in readSettingsRaw_())) return;
  withLock_(function () {
    var up = Logic.dropReferralSource(readSettings_());
    if (!up) return; // another device just did it
    if (up.from) {
      var hdr = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
      var ls = hdr.indexOf('lead_source') + 1, last = sh.getLastRow();
      if (ls >= 1 && last >= 2) {
        var rng = sh.getRange(2, ls, last - 1, 1);
        rng.setValues(rng.getValues().map(function (r) { return [String(r[0]) === up.from ? up.to : r[0]]; }));
      }
      writeSettings_({
        lead_sources: up.settings.lead_sources,
        lead_source_keywords: up.settings.lead_source_keywords,
        platform_for: up.settings.platform_for
      });
    }
    // last: without this row the upgrade does not run again
    var st = getSheet_('Settings');
    var keys = st.getRange(2, 1, st.getLastRow() - 1, 1).getValues();
    for (var i = keys.length - 1; i >= 0; i--) if (String(keys[i][0]) === 'referral_source') st.deleteRow(i + 2);
  });
}

function migrateUnsuccessful_() {
  if ('unsuccessful_stages' in readSettingsRaw_()) return;
  withLock_(function () {
    var raw = readSettingsRaw_();
    if (!raw.stages) return; // never saved: today's defaults apply
    var up = Logic.addUnsuccessfulGroup(raw);
    if (up) writeSettings_(up);
  });
}

/** Creates every tab + header (never deletes existing data). */
function createSheets_() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(SCHEMA_).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = SCHEMA_[name];
    if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.getRange(1, 1, sh.getMaxRows(), headers.length).setNumberFormat('@');
    sh.setFrozenRows(1);
  });
  // Remove the empty default tab of a brand-new spreadsheet.
  ['Sheet1', 'Sheet 1', 'Helaian1'].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** Called by the setup wizard. profile = { profile_name, company } */
function runSetup(profile) {
  var name = String((profile && profile.profile_name) || '').trim();
  var company = String((profile && profile.company) || '').trim();
  if (!name) throw new Error('Please enter your name.');

  withLock_(function () {
    createSheets_();
    var saved = readSettingsRaw_();
    var defaults = Logic.defaultSettings();
    var toWrite = {};
    Object.keys(defaults).forEach(function (k) { if (!(k in saved)) toWrite[k] = defaults[k]; });
    toWrite.profile_name = name;
    toWrite.company = company;
    toWrite.setup_done = true;
    writeSettings_(toWrite);

    if (readTable_('Templates').length === 0) {
      defaultTemplates_().forEach(function (t) {
        appendRecord_('Templates', { id: newId_(), name: t.name, body: t.body });
      });
    }
  });
  return getBootstrap();
}
