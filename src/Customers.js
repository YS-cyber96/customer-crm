/**
 * Customers.js — create / update customers.
 * All validation happens here too, so the Sheet stays clean even if the
 * browser sends something unexpected.
 */

var CUSTOMER_TEXT_FIELDS_ = [
  'full_name', 'nickname', 'phone', 'ic_number', 'lead_source', 'platform', 'referrer_id', 'referrer_name',
  'product', 'income_type', 'inquiry', 'notes', 'stage', 'next_followup_date', 'company_name', 'contact_again_date', 'lead_code'
];

/**
 * input: customer fields; include "id" to update, omit it to create.
 * Returns { ok: true, customer, warnings } or { ok: false, error, duplicateId? }.
 */
function saveCustomer(input) {
  input = input || {};
  return withLock_(function () {
    var settings = readSettings_();
    var all = readTable_('Customers');
    var isNew = !input.id;
    var existing = null;
    if (!isNew) {
      existing = all.filter(function (x) { return x.id === input.id; })[0];
      if (!existing) return { ok: false, error: 'Customer not found. Reload the app.' };
    }

    var c = {};
    SCHEMA_.Customers.forEach(function (h) { c[h] = existing ? existing[h] : ''; });
    CUSTOMER_TEXT_FIELDS_.forEach(function (k) {
      if (k in input) c[k] = String(input[k] == null ? '' : input[k]).trim();
    });
    if ('docs_status' in input) {
      var docs = Logic.parseJSON(input.docs_status, null);
      if (!docs || typeof docs !== 'object') return { ok: false, error: 'Invalid document checklist.' };
      c.docs_status = JSON.stringify(docs);
    }
    c.lead_code = Logic.normalizeLeadCode(c.lead_code);
    var warnings = [];

    // Name
    if (!c.full_name && !c.nickname) return { ok: false, error: 'Please enter a full name or nickname.' };

    // Phone: normalised and unique
    if (c.phone) {
      var phone = Logic.normalizeContact(c.phone);
      if (!phone) return { ok: false, error: 'Phone number or WhatsApp username looks invalid: ' + c.phone };
      c.phone = phone;
      var dup = all.filter(function (x) { return x.phone === phone && x.id !== c.id; })[0];
      if (dup) return { ok: false, error: 'Customer already exists', duplicateId: dup.id };
    } else {
      warnings.push('No phone number saved. WhatsApp will not work for this customer.');
    }

    // IC -> birthday
    var ic = Logic.parseIC(c.ic_number, todayIso_());
    c.ic_number = ic.ic;
    c.birthday = ic.birthday;
    if (!ic.ok) warnings.push('IC looks invalid (' + ic.error + ') Birthday left blank.');

    // Lead source + platform must be from the Settings lists (or blank)
    if (c.lead_source && settings.lead_sources.indexOf(c.lead_source) === -1) return { ok: false, error: 'Unknown lead source: ' + c.lead_source };
    if (c.platform && settings.platforms.indexOf(c.platform) === -1) return { ok: false, error: 'Unknown platform: ' + c.platform };
    c.platform = Logic.cleanPlatform(c, settings); // platform only for Normal Lead

    // Referred by: optional, for any lead source
    if (c.lead_source) {
      if (c.referrer_id) {
        if (c.referrer_id === c.id) return { ok: false, error: 'A customer cannot refer themself.' };
        var ref = all.filter(function (x) { return x.id === c.referrer_id; })[0];
        if (ref) c.referrer_name = ref.full_name || ref.nickname;
        else c.referrer_id = '';
      }
    } else {
      c.referrer_id = '';
      c.referrer_name = '';
    }

    // Stage + follow-up date
    if (isNew) c.stage = c.stage || settings.stages[0];
    if (settings.stages.indexOf(c.stage) === -1) return { ok: false, error: 'Unknown stage: ' + c.stage };
    if (c.stage === settings.closed_stage && (isNew || existing.stage !== c.stage)) {
      return { ok: false, error: 'Use the Closed Deal form to close a deal.' };
    }
    if (c.next_followup_date && !Logic.isISODate(c.next_followup_date)) {
      return { ok: false, error: 'Next follow-up date is invalid.' };
    }
    // a new date never lands on a weekend; a date that was already saved is left alone
    if (isNew || c.next_followup_date !== existing.next_followup_date) c.next_followup_date = Logic.workday(c.next_followup_date);
    if (Logic.isFinalStage(c.stage, settings)) c.next_followup_date = '';
    else if (!isNew && !c.next_followup_date && Logic.isFinalStage(existing.stage, settings)) {
      // re-opened from a final stage: give it a follow-up date so it shows up again
      c.next_followup_date = Logic.followUpDate(todayIso_(), Logic.nextDays(c.stage, settings));
      warnings.push('Next follow-up set to ' + Logic.fmtDMY(c.next_followup_date) + '.');
    }

    if (!Logic.canContactAgain(c.stage, settings)) c.contact_again_date = '';
    else if (c.contact_again_date && (isNew || c.contact_again_date !== existing.contact_again_date)) {
      if (!Logic.isISODate(c.contact_again_date)) return { ok: false, error: '"Contact again" date is invalid.' };
      if (c.contact_again_date < todayIso_()) return { ok: false, error: '"Contact again" date is in the past.' };
    }

    // Docs default
    if (!c.docs_status) c.docs_status = '{}';

    // Timestamps
    if (isNew) {
      c.id = newId_();
      c.created_at = nowStamp_();
    }
    c.updated_at = nowStamp_();

    // A new customer's notes become the first timeline note
    var note = null;
    if (isNew && String(c.notes || '').trim()) {
      note = noteRecord_(c, c.notes);
      c.notes = '';
    }

    upsertRecord_('Customers', c);
    if (note) appendRecord_('FollowUps', note);

    // Stage changes show up in the follow-up history
    var followup = null;
    if (!isNew && existing.stage !== c.stage) {
      followup = {
        id: newId_(), customer_id: c.id, date: nowStamp_(), note: '',
        stage_before: existing.stage, stage_after: c.stage, next_followup_date: c.next_followup_date || c.contact_again_date
      };
      appendRecord_('FollowUps', followup);
    }
    return { ok: true, customer: c, warnings: warnings, followup: followup, note: note };
  });
}

function noteRecord_(c, text) {
  return {
    id: newId_(), customer_id: c.id, date: nowStamp_(), note: String(text).trim().slice(0, 5000),
    stage_before: c.stage, stage_after: c.stage, next_followup_date: '', kind: 'note'
  };
}

/** Adds a note to the customer's timeline. Does not change stage, dates or "last contact". */
function addNote(customerId, text) {
  if (!String(text || '').trim()) return { ok: false, error: 'Note is empty.' };
  return withLock_(function () {
    var c = readTable_('Customers').filter(function (x) { return x.id === String(customerId); })[0];
    if (!c) return { ok: false, error: 'Customer not found. Reload the app.' };
    var note = noteRecord_(c, text);
    appendRecord_('FollowUps', note);
    return { ok: true, note: note };
  });
}

/** Notes can be edited or deleted for 24 hours after they are written. */
var NOTE_EDIT_HOURS_ = 24;
function noteLocked_(n) {
  var cutoff = Utilities.formatDate(new Date(Date.now() - NOTE_EDIT_HOURS_ * 3600000), TZ_, 'yyyy-MM-dd HH:mm:ss');
  return String(n.date) <= cutoff;
}

/** Changes the text of a note or a logged follow-up. Dates and stage stay the same. */
function editNote(id, text) {
  text = String(text || '').trim();
  if (!text) return { ok: false, error: 'Note is empty.' };
  return withLock_(function () {
    var fus = readTable_('FollowUps');
    var n = fus.filter(function (x) { return x.id === String(id) && Logic.canChangeNote(x); })[0];
    if (!n) return { ok: false, error: 'Note not found. Reload the app.' };
    if (noteLocked_(n)) return { ok: false, error: 'Notes can only be changed within 24 hours.' };
    n.note = text.slice(0, 5000);
    replaceRows_('FollowUps', fus);
    return { ok: true, note: n };
  });
}

/**
 * Deletes a note or a logged follow-up, within 24 hours. The customer's stage and dates are not changed.
 * If the follow-up also changed the stage, only its text goes: the stage change stays as a record (returned as note).
 */
function deleteNote(id) {
  return withLock_(function () {
    var fus = readTable_('FollowUps');
    var n = fus.filter(function (x) { return x.id === String(id) && Logic.canChangeNote(x); })[0];
    if (!n) return { ok: false, error: 'Note not found. Reload the app.' };
    if (noteLocked_(n)) return { ok: false, error: 'Notes can only be deleted within 24 hours.' };
    var keepRow = n.stage_before !== n.stage_after;
    if (keepRow) n.note = '';
    replaceRows_('FollowUps', keepRow ? fus : fus.filter(function (x) { return x !== n; }));
    return { ok: true, id: n.id, note: keepRow ? n : null };
  });
}

/**
 * Deletes a customer and their follow-ups.
 * If they have deals, opts.withDeals must be true (the deals are deleted too, so Stats change).
 * Customers they referred keep the referrer's name as text; only the link is removed.
 * Returns { ok, followups, deals, referred: [updated customers] } or { ok: false, error, needsDealConfirm? }.
 */
function deleteCustomer(id, opts) {
  opts = opts || {};
  return withLock_(function () {
    var row = findRow_('Customers', id);
    if (row === -1) return { ok: false, error: 'Customer not found. Reload the app.' };
    var deals = readTable_('Deals');
    var mine = deals.filter(function (d) { return d.customer_id === id; });
    if (mine.length && !opts.withDeals) {
      return { ok: false, needsDealConfirm: true, error: 'This customer has ' + mine.length + ' deal(s). Confirm to delete them too.' };
    }
    var fus = readTable_('FollowUps');
    var keepFu = fus.filter(function (f) { return f.customer_id !== id; });
    if (keepFu.length !== fus.length) replaceRows_('FollowUps', keepFu);
    if (mine.length) replaceRows_('Deals', deals.filter(function (d) { return d.customer_id !== id; }));

    var all = readTable_('Customers'), referred = [];
    all.forEach(function (c, i) {
      if (c.referrer_id !== id) return;
      c.referrer_id = '';            // referrer_name (a snapshot) stays
      c.updated_at = nowStamp_();
      writeRow_('Customers', i + 2, c);
      referred.push(c);
    });
    getSheet_('Customers').deleteRow(row);
    return { ok: true, followups: fus.length - keepFu.length, deals: mine.length, referred: referred };
  });
}

/**
 * Fast path for the document checklist: writes only docs_status + updated_at
 * of one row (no full-table read). docsJson: {"Payslip 6 months": true, ...}
 */
function saveDocs(id, docsJson) {
  var docs = Logic.parseJSON(docsJson, null);
  if (!docs || typeof docs !== 'object' || Array.isArray(docs)) return { ok: false, error: 'Invalid document checklist.' };
  var clean = {};
  Object.keys(docs).forEach(function (k) { if (docs[k] === true) clean[String(k).slice(0, 200)] = true; });
  var value = JSON.stringify(clean), stamp = nowStamp_();
  return withLock_(function () {
    var row = findRow_('Customers', id);
    if (row === -1) return { ok: false, error: 'Customer not found. Reload the app.' };
    var sh = getSheet_('Customers');
    [['docs_status', value], ['updated_at', stamp]].forEach(function (p) {
      sh.getRange(row, SCHEMA_.Customers.indexOf(p[0]) + 1).setNumberFormat('@').setValue(safeCell_(p[1]));
    });
    return { ok: true, docs_status: value, updated_at: stamp };
  });
}
