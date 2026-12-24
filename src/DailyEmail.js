/**
 * DailyEmail.js — a morning email to the owner of this Sheet: who to follow up today.
 * Turned on and off from the Sheet menu. It is only ever sent to the Google account that turned it on.
 * It is not part of the JSON API: devices and the web app cannot send email.
 */

var DAILY_EMAIL_HOUR_ = 8; // Google sends it some time between 8 and 9 in the morning (Malaysia time)

function dailyEmailTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'sendDailyEmail'; });
}

function buildDailyEmail_() {
  if (!isSetupDone_()) return null;
  migrate_();
  return Logic.dailyDigest(readTable_('Customers'), readSettings_(), todayIso_(), APP_URL_);
}

/** Run by the daily trigger. No email on a day with nothing to do. */
function sendDailyEmail() {
  var m = buildDailyEmail_();
  if (m) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), m.subject, m.text, { htmlBody: m.html, name: 'LeadBook' });
}

function sendTestEmail_() {
  var to = Session.getEffectiveUser().getEmail();
  var m = buildDailyEmail_() || { subject: 'LeadBook: nothing due today', text: 'The daily email works. Nothing is due today.', html: '<p>The daily email works. Nothing is due today.</p>' };
  MailApp.sendEmail(to, m.subject, m.text, { htmlBody: m.html, name: 'LeadBook' });
  return to;
}

function sendDailyEmailNow() {
  var to = sendTestEmail_();
  SpreadsheetApp.getUi().alert('Sent to ' + to + '. If you do not see it, look in Spam.');
}

function turnOnDailyEmail() {
  var old = dailyEmailTriggers_();
  ScriptApp.newTrigger('sendDailyEmail').timeBased().everyDays(1).atHour(DAILY_EMAIL_HOUR_).inTimezone(TZ_).create();
  old.forEach(function (t) { ScriptApp.deleteTrigger(t); }); // never two emails a day
  var to = sendTestEmail_();
  SpreadsheetApp.getUi().alert('Daily email is on. You get it between 8 and 9 every morning, on days with something to do.\n\nOne was sent now to ' + to + '. If you do not see it, look in Spam.');
}

function turnOffDailyEmail() {
  dailyEmailTriggers_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  SpreadsheetApp.getUi().alert('Daily email is off.');
}
