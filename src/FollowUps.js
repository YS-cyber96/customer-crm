/**
 * FollowUps.js — log a follow-up (note + optional stage change + next date).
 */

/**
 * input: { customer_id, note, stage_after?, next_followup_date?, contact_again_date? }
 * - next date is required for active stages; if blank it becomes today + the stage's days (Logic.nextDays)
 *   (a weekend moves to Monday, also for a chosen date) and the reply has defaulted: true so the app can say so.
 * - a final stage clears the next date; it can have a contact_again_date instead (blank = no reminder).
 * Returns { ok, customer, followup, defaulted } or { ok: false, error }.
 */
function logFollowUp(input) {
  input = input || {};
  return withLock_(function () {
    var settings = readSettings_();
    var row = findRow_('Customers', input.customer_id);
    if (row === -1) return { ok: false, error: 'Customer not found. Reload the app.' };
    var c = readTable_('Customers').filter(function (x) { return x.id === String(input.customer_id); })[0];

    var today = todayIso_();
    var stageAfter = String(input.stage_after || '').trim() || c.stage;
    if (settings.stages.indexOf(stageAfter) === -1) return { ok: false, error: 'Unknown stage: ' + stageAfter };
    if (stageAfter === settings.closed_stage && c.stage !== stageAfter) return { ok: false, error: 'Use the Closed Deal form to close a deal.' };

    var next = String(input.next_followup_date || '').trim();
    var defaulted = false;
    if (Logic.isFinalStage(stageAfter, settings)) {
      next = '';
    } else if (!next) {
      next = Logic.followUpDate(today, Logic.nextDays(stageAfter, settings));
      defaulted = true;
    } else if (!Logic.isISODate(next)) {
      return { ok: false, error: 'Next follow-up date is invalid.' };
    } else if (next < today) {
      return { ok: false, error: 'Next follow-up date is in the past.' };
    } else {
      next = Logic.workday(next);
    }

    var again = '';
    if (Logic.canContactAgain(stageAfter, settings)) {
      again = 'contact_again_date' in input ? String(input.contact_again_date || '').trim() : c.contact_again_date;
      if (again && 'contact_again_date' in input) {
        if (!Logic.isISODate(again)) return { ok: false, error: '"Contact again" date is invalid.' };
        if (again < today) return { ok: false, error: '"Contact again" date is in the past.' };
      }
    }

    var fu = {
      id: newId_(),
      customer_id: c.id,
      date: nowStamp_(),
      note: String(input.note || '').trim(),
      stage_before: c.stage,
      stage_after: stageAfter,
      next_followup_date: next || again
    };
    appendRecord_('FollowUps', fu);

    c.stage = stageAfter;
    c.next_followup_date = next;
    c.contact_again_date = again;
    c.last_contact_date = today;
    c.updated_at = nowStamp_();
    writeRow_('Customers', row, c);
    return { ok: true, customer: c, followup: fu, defaulted: defaulted };
  });
}
