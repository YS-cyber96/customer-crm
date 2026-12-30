/**
 * Api.js — JSON API for the standalone app (GitHub Pages / installed PWA).
 *
 * The web app is deployed as "Execute as: me, Access: anyone", so every
 * request must carry the connection key. The key lives in Script Properties
 * and is shown only inside the owner's Google Sheet (menu: Customer CRM).
 *
 * Request  (POST body, text/plain JSON): { key, fn, args: [] }
 * Response (JSON): { result } or { apiError: 'auth' | 'fn' | 'server', message }
 */

/** Public URL of the standalone app (the same app works for every consultant's own Sheet). */
var APP_URL_ = 'https://ys-cyber96.github.io/customer-crm/';

function apiFunctions_() {
  return {
    ping: ping,
    getBootstrap: getBootstrap,
    runSetup: runSetup,
    saveCustomer: saveCustomer,
    deleteCustomer: deleteCustomer,
    saveDocs: saveDocs,
    addNote: addNote,
    editNote: editNote,
    deleteNote: deleteNote,
    logFollowUp: logFollowUp,
    saveTemplate: saveTemplate,
    deleteTemplate: deleteTemplate,
    saveDeal: saveDeal,
    setDealSales: setDealSales,
    deleteDeal: deleteDeal,
    saveSettings: saveSettings,
    importContacts: importContacts,
    exportData: exportData,
    importData: importData
  };
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var key = PropertiesService.getScriptProperties().getProperty('API_KEY');
    var fns = apiFunctions_();
    if (!key || typeof req.key !== 'string' || req.key !== key) {
      out = { apiError: 'auth', message: 'This device is not connected, or the key was reset. Connect again from your Google Sheet (Connect tab).' };
    } else if (!Object.prototype.hasOwnProperty.call(fns, req.fn)) {
      out = { apiError: 'fn', message: 'Unknown action: ' + req.fn };
    } else {
      out = { result: fns[req.fn].apply(null, Array.isArray(req.args) ? req.args : []) };
    }
  } catch (err) {
    out = { apiError: 'server', message: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Used by the app's Connect screen to test URL + key. */
function ping() {
  return { ok: true, version: APP_VERSION_, setupDone: isSetupDone_() };
}

// ------------------------------------------------------------ Sheet menu

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Customer CRM')
    .addItem('Connect the app (phone / computer)', 'showConnect')
    .addSeparator()
    .addItem('Daily email: turn on', 'turnOnDailyEmail')
    .addItem('Daily email: send me one now', 'sendDailyEmailNow')
    .addItem('Daily email: turn off', 'turnOffDailyEmail')
    .addSeparator()
    .addItem('Weekly backup: turn on', 'turnOnWeeklyBackup')
    .addItem('Weekly backup: turn off', 'turnOffWeeklyBackup')
    .addSeparator()
    .addItem('Reset connection key (disconnect all devices)', 'resetConnectKey')
    .addToUi();
}

function getOrCreateKey_() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('API_KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('API_KEY', key);
  }
  return key;
}

function showConnect() {
  var props = PropertiesService.getScriptProperties();
  getOrCreateKey_();
  var url = props.getProperty('API_URL') || '';
  if (url) writeConnectSheet_(connectLink_(url)); // refresh the tab (older versions wrote a different link)
  var t = HtmlService.createTemplateFromFile('Connect');
  t.apiUrl = url;
  t.link = url ? connectLink_(url) : '';
  SpreadsheetApp.getUi().showModalDialog(t.evaluate().setWidth(460).setHeight(420), 'Connect the Customer CRM app');
}

/** Called from the Connect dialog after the owner pastes the web app URL. */
function saveApiUrl(url) {
  url = String(url || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
    return { ok: false, error: 'Paste the Web app URL that ends with /exec (Deploy → Manage deployments).' };
  }
  PropertiesService.getScriptProperties().setProperty('API_URL', url);
  var link = connectLink_(url);
  writeConnectSheet_(link);
  return { ok: true, link: link };
}

function resetConnectKey() {
  var ui = SpreadsheetApp.getUi();
  var ans = ui.alert('Reset connection key?', 'Every phone and computer will be disconnected. You will need to connect them again from the Connect tab.', ui.ButtonSet.OK_CANCEL);
  if (ans !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().deleteProperty('API_KEY');
  getOrCreateKey_();
  var url = PropertiesService.getScriptProperties().getProperty('API_URL');
  if (url) writeConnectSheet_(connectLink_(url));
  ui.alert('Done. All devices are disconnected. Use the Connect tab to connect them again.');
}

function connectCode_(url) {
  return Utilities.base64EncodeWebSafe(JSON.stringify({ u: url, k: getOrCreateKey_() })).replace(/=+$/, '');
}
/** Uses ?connect= (not #): the Google Sheets phone app opens links through a redirect that drops the # part. */
function connectLink_(url) {
  return APP_URL_ + '?connect=' + connectCode_(url);
}

/** A "Connect" tab, so the phone's Google Sheets app can open the link with one tap. */
function writeConnectSheet_(link) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName('Connect') || ss.insertSheet('Connect');
  sh.clear();
  sh.getRange('A1').setValue('Open this link on each phone or computer you want to use. It connects that device to this Sheet.');
  sh.getRange('A3').setFormula('=HYPERLINK("' + link.replace(/"/g, '""') + '", "▶ Open Customer CRM on this device")');
  sh.getRange('A5').setValue('Link not working? Copy the connect code below (tap the cell → Copy), open ' + APP_URL_ + ' and paste it into "Connect code".');
  sh.getRange('A6').setValue(link.split('?connect=')[1]).setWrap(true).setFontFamily('Roboto Mono');
  sh.getRange('A8').setValue('Keep this tab private: the link and the code work like a password. Lost a phone? Menu Customer CRM → Reset connection key.');
  sh.getRange('A3').setFontSize(14).setFontWeight('bold');
  sh.setColumnWidth(1, 640);
}
