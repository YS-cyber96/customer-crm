/**
 * @OnlyCurrentDoc
 * The annotation above limits spreadsheet access to THIS spreadsheet only.
 * The web app (what phones and computers talk to) has no Drive access. Only the optional weekly backup, run from the Sheet itself,
 * asks for Google Drive (see WeeklyBackup.js).
 *
 * Code.js — web app entry point.
 * Functions ending with "_" are private (not callable from the browser).
 */

var TZ_ = 'Asia/Kuala_Lumpur';
var APP_VERSION_ = '2.0.0';

/**
 * The screens now live in the standalone app (see Api.js, APP_URL_).
 * This URL is public ("Access: anyone"), so it must never show customer data.
 * Only doPost with the right key can read or write.
 */
function doGet() {
  return HtmlService.createHtmlOutput(
    '<div style="font:16px sans-serif;padding:24px;max-width:480px">' +
    '<h2>Customer CRM data server</h2>' +
    '<p>The app has moved to <a href="' + APP_URL_ + '" target="_top">' + APP_URL_ + '</a>.</p>' +
    '<p>To connect a device, open your Google Sheet → <b>Connect</b> tab (or menu <b>Customer CRM → Connect the app</b>).</p></div>')
    .setTitle('Customer CRM')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Used inside Index.html: <?!= include_('Styles') ?> */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function todayIso_() {
  return Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), TZ_, 'yyyy-MM-dd HH:mm:ss');
}

function newId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

/** First call from the browser. Returns everything the app needs. */
function getBootstrap() {
  if (!isSetupDone_()) return { setupDone: false, version: APP_VERSION_ };
  migrate_();
  var settings = ensureSettingsDefaults_();
  return {
    setupDone: true,
    version: APP_VERSION_,
    today: todayIso_(),
    settings: settings,
    customers: readTable_('Customers'),
    templates: readTable_('Templates'),
    followups: readTable_('FollowUps'),
    deals: readTable_('Deals'),
    backup: backupStatus_()
  };
}
