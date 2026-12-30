/**
 * Data.js — Settings save, Google Contacts import, JSON backup export / restore.
 */

/** partial: any settings keys to change. Everything is re-checked by Logic.normalizeSettings. */
function saveSettings(partial) {
  partial = partial || {};
  return withLock_(function () {
    var current = readSettings_();
    var merged = {};
    Object.keys(current).forEach(function (k) { merged[k] = current[k]; });
    Object.keys(partial).forEach(function (k) { if (k !== 'setup_done') merged[k] = partial[k]; });
    var r = Logic.normalizeSettings(merged);
    if (!r.ok) return { ok: false, error: r.errors.join('\n') };

    // A stage that customers are still in cannot be removed.
    var inUse = {};
    readTable_('Customers').forEach(function (c) { inUse[c.stage] = (inUse[c.stage] || 0) + 1; });
    var gone = Object.keys(inUse).filter(function (st) { return st && r.settings.stages.indexOf(st) === -1; });
    if (gone.length) {
      return { ok: false, error: gone.map(function (st) { return 'Stage "' + st + '" is used by ' + inUse[st] + ' customer(s). Move them first.'; }).join('\n') };
    }
    r.settings.setup_done = true;
    writeSettings_(r.settings);
    return { ok: true, settings: readSettings_() };
  });
}

/** items: [{ full_name, nickname, phone }] from Logic.contactsFromCSV (checked again here). */
function importContacts(items) {
  return withLock_(function () {
    var settings = readSettings_();
    var existing = {};
    readTable_('Customers').forEach(function (c) { if (c.phone) existing[c.phone] = 1; });
    var stage = settings.stages.indexOf('Follow Up') !== -1 ? 'Follow Up' : settings.stages[0];
    var now = nowStamp_(), added = [], skipped = 0;
    (items || []).forEach(function (it) {
      var phone = Logic.normalizePhone(it.phone);
      var name = String(it.full_name || '').trim();
      if (!phone || !name || existing[phone]) { skipped++; return; }
      existing[phone] = 1;
      var c = {};
      SCHEMA_.Customers.forEach(function (h) { c[h] = ''; });
      c.id = newId_(); c.created_at = now; c.updated_at = now;
      c.full_name = name; c.nickname = String(it.nickname || '').trim(); c.phone = phone;
      c.stage = stage; c.docs_status = '{}';
      c.notes = 'Imported from Google Contacts (needs info)';
      added.push(c);
    });
    appendRows_('Customers', added);
    return { ok: true, customers: added, skipped: skipped };
  });
}

/** Everything in one object, for a JSON backup file. */
function exportData() {
  var tables = {};
  ['Customers', 'FollowUps', 'Deals', 'Templates'].forEach(function (n) { tables[n] = readTable_(n); });
  tables.Settings = readSettingsRaw_();
  return { app: 'customer-crm', version: APP_VERSION_, exported_at: nowStamp_(), tables: tables };
}

/** What is remembered about the weekly backup (WeeklyBackup.js): { on, last, customers, folder, files } */
function backupState_() {
  return Logic.parseJSON(PropertiesService.getScriptProperties().getProperty('WEEKLY_BACKUP'), {}) || {};
}
function saveBackupState_(b) {
  PropertiesService.getScriptProperties().setProperty('WEEKLY_BACKUP', JSON.stringify(b));
}
/** For the Backup page. Needs no Drive permission. Never stops the app from opening. */
function backupStatus_() {
  try {
    var b = backupState_();
    return {
      on: !!b.on, last: b.last || '', customers: b.customers || 0, kept: (b.files || []).length,
      folder: b.folder ? 'https://drive.google.com/drive/folders/' + b.folder : '',
      sheet: SpreadsheetApp.getActive().getUrl()
    };
  } catch (e) { return null; }
}

/**
 * Restores a backup made by exportData (also into a brand-new copy that has not run setup).
 * opts.replace must be true when the sheet already holds customers: all current data is replaced.
 */
function importData(payload, opts) {
  opts = opts || {};
  if (!payload || payload.app !== 'customer-crm' || !payload.tables) return { ok: false, error: 'This is not a Customer CRM backup file.' };
  var T = payload.tables;

  // Settings: backup values on top of today's defaults, then checked.
  var merged = Logic.defaultSettings();
  var saved = T.Settings || {};
  if (saved.sources && !saved.lead_sources) { delete saved.sources; delete saved.source_keywords; } // backup from v0.1
  delete saved.platform_lead_source;
  Object.keys(saved).forEach(function (k) { merged[k] = saved[k]; });
  if (saved.stages && !saved.unsuccessful_stages) { // backup from before v2.4
    delete merged.unsuccessful_stages;
    var grp = Logic.addUnsuccessfulGroup(merged);
    Object.keys(grp).forEach(function (k) { merged[k] = grp[k]; });
  }
  var oldRef = Logic.dropReferralSource(merged); // backup from before v2.3
  // A shortcut word for something no longer in the lists must not stop a whole backup from being restored.
  [['product_keywords', 'products'], ['lead_source_keywords', 'lead_sources'], ['platform_keywords', 'platforms']].forEach(function (x) {
    var words = merged[x[0]] || {}, list = merged[x[1]] || [], kept = {};
    Object.keys(words).forEach(function (k) { if (list.indexOf(words[k]) !== -1) kept[k] = words[k]; });
    merged[x[0]] = kept;
  });
  var r = Logic.normalizeSettings(merged);
  if (!r.ok) return { ok: false, error: 'The settings in this backup are not valid:\n' + r.errors.join('\n') };

  // Customers from v0.1 used one "source" column.
  var customers = (T.Customers || []).map(function (c) {
    if (c.source !== undefined && c.lead_source === undefined) {
      var v = String(c.source || '');
      c.lead_source = !v ? '' : v === 'Referral' ? 'Referral' : 'Normal Lead';
      c.platform = !v || v === 'Referral' ? '' : v;
    }
    if (oldRef && oldRef.from && c.lead_source === oldRef.from) c.lead_source = oldRef.to;
    return c;
  });

  return withLock_(function () {
    createSheets_();
    var hasData = getSheet_('Customers').getLastRow() > 1;
    if (hasData && !opts.replace) return { ok: false, error: 'This sheet already has customers.', needsReplace: true };
    replaceRows_('Customers', customers);
    replaceRows_('FollowUps', T.FollowUps || []);
    replaceRows_('Deals', T.Deals || []);
    replaceRows_('Templates', T.Templates || []);
    getSheet_('Settings').getRange(2, 1, Math.max(getSheet_('Settings').getLastRow() - 1, 1), 2).clearContent();
    r.settings.setup_done = true;
    writeSettings_(r.settings);
    return {
      ok: true,
      counts: { customers: customers.length, followups: (T.FollowUps || []).length, deals: (T.Deals || []).length, templates: (T.Templates || []).length }
    };
  });
}

/** Appends many records in one write. Must be called inside withLock_. */
function appendRows_(name, objs) {
  if (!objs.length) return;
  var sh = getSheet_(name), cols = SCHEMA_[name].length;
  var rng = sh.getRange(sh.getLastRow() + 1, 1, objs.length, cols);
  rng.setNumberFormat('@');
  rng.setValues(objs.map(function (o) { return rowValues_(name, o); }));
}

/** Deletes every data row of a tab and writes these records instead. Must be called inside withLock_. */
function replaceRows_(name, objs) {
  var sh = getSheet_(name), last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, sh.getMaxColumns()).clearContent();
  var clean = objs.filter(function (o) { return o && o.id; });
  if (!clean.length) return;
  var rng = sh.getRange(2, 1, clean.length, SCHEMA_[name].length);
  rng.setNumberFormat('@');
  rng.setValues(clean.map(function (o) { return rowValues_(name, o); }));
}
