/**
 * WeeklyBackup.js — a copy of everything in the owner's own Google Drive, once a week.
 * Turned on and off from the Sheet menu. It is not part of the JSON API: devices and the web app cannot touch Drive,
 * they only see when the last backup was made (backupStatus_ in Data.js).
 *
 * Google's permission covers the whole Drive (there is no smaller one for this service). This file only ever creates its own
 * folder, writes backup files into it, and moves to the bin backup files it made itself (their ids are remembered).
 */

var BACKUPS_KEPT_ = 8;

function weeklyBackupTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'runWeeklyBackup'; });
}

function backupFolder_(id) {
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) { /* deleted: make a new one */ }
  }
  return DriveApp.createFolder('LeadBook backups');
}

/** Run by the weekly trigger. The file is the same as Settings → Backup → Download, so the app can restore it. */
function runWeeklyBackup() {
  if (!isSetupDone_()) return null;
  migrate_();
  var data = withLock_(exportData);
  var b = backupState_(), folder = backupFolder_(b.folder);
  var file = folder.createFile('LeadBook backup ' + todayIso_() + '.json', JSON.stringify(data, null, 1), 'application/json');
  var files = [file.getId()].concat(b.files || []), old = files.splice(BACKUPS_KEPT_);
  b.folder = folder.getId();
  b.files = files;
  b.last = nowStamp_();
  b.customers = data.tables.Customers.length;
  saveBackupState_(b);
  old.forEach(function (id) {
    try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* already deleted by hand */ }
  });
  return b;
}

function turnOnWeeklyBackup() {
  var ui = SpreadsheetApp.getUi();
  var b = runWeeklyBackup(); // the first one now, so a problem shows here and not next week
  if (!b) { ui.alert('Set up the app first, then turn on the weekly backup.'); return; }
  var old = weeklyBackupTriggers_();
  ScriptApp.newTrigger('runWeeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).inTimezone(TZ_).create();
  old.forEach(function (t) { ScriptApp.deleteTrigger(t); }); // never two a week
  b.on = true;
  saveBackupState_(b);
  ui.alert('Weekly backup is on.\n\nThe first one was saved now (' + b.customers + ' customers), in the folder "LeadBook backups" in your Google Drive. ' +
    'A new one is made every Sunday. The last ' + BACKUPS_KEPT_ + ' are kept.\n\nThese files hold all your customers\' details: do not share that folder.');
}

function turnOffWeeklyBackup() {
  weeklyBackupTriggers_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  var b = backupState_();
  b.on = false;
  saveBackupState_(b);
  SpreadsheetApp.getUi().alert('Weekly backup is off. The backups already made stay in your Google Drive.');
}
