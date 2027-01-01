/**
 * Deals.js — Closed Deal form. Saving a deal is the ONLY way a customer becomes "Closed".
 */

/**
 * input: { customer_id, product, closed_date, sales_amount, loan_amount (PL and SME only), total_rate, base_rate, costing_rate, fee_amount, commission_amount }
 * Rates are decimals (0.08 = 8%). The commission is recalculated here, never trusted from the browser
 * (except manual-mode products, where it is typed in).
 * Returns { ok, deal, customer, followup, result } or { ok: false, error }.
 */
function saveDeal(input) {
  input = input || {};
  return withLock_(function () {
    var settings = readSettings_();
    var row = findRow_('Customers', input.customer_id);
    if (row === -1) return { ok: false, error: 'Customer not found. Reload the app.' };
    var c = readTable_('Customers').filter(function (x) { return x.id === String(input.customer_id); })[0];

    var product = String(input.product || '').trim();
    if (settings.products.indexOf(product) === -1) return { ok: false, error: 'Please choose a product.' };
    var closed = String(input.closed_date || '').trim() || todayIso_();
    if (!Logic.isISODate(closed)) return { ok: false, error: 'Closed date is invalid.' };
    if (closed > todayIso_()) return { ok: false, error: 'Closed date cannot be in the future.' };

    var again = String(input.contact_again_date || '').trim(); // check back on them later; blank = no reminder
    if (again && !Logic.isISODate(again)) return { ok: false, error: '"Check back" date is invalid.' };
    if (again && again < todayIso_()) return { ok: false, error: '"Check back" date is in the past.' };
    again = Logic.workday(again);

    var sales = Logic.salesAmount(input.sales_amount); // stays empty when an app that is not updated yet does not send it
    var r = Logic.calcCommission(product, input, settings);
    if (!r.ok) return { ok: false, error: r.error };

    var deal = {
      id: newId_(),
      customer_id: c.id,
      closed_date: closed,
      product: product,
      loan_amount: Logic.needsLoan(product, settings) ? String(Logic.money(input.loan_amount)) : '',
      total_rate: r.total_rate == null ? '' : String(r.total_rate),
      base_rate: r.base_rate == null ? '' : String(r.base_rate),
      costing_rate: r.costing_rate == null ? '' : String(r.costing_rate),
      fee_amount: String(r.fee),
      commission_amount: String(r.commission),
      breakdown: JSON.stringify({ mode: r.mode, lines: r.breakdown.lines, warnings: r.warnings }),
      sales_amount: sales === null ? '' : String(sales)
    };
    appendRecord_('Deals', deal);

    var fu = {
      id: newId_(), customer_id: c.id, date: nowStamp_(),
      note: 'Deal closed: ' + product + (deal.sales_amount ? ', sales ' + Logic.fmtRM(deal.sales_amount) : '') + (deal.loan_amount ? ', loan ' + Logic.fmtRM(deal.loan_amount) : '') + ', commission ' + Logic.fmtRM(deal.commission_amount),
      stage_before: c.stage, stage_after: settings.closed_stage, next_followup_date: again
    };
    appendRecord_('FollowUps', fu);

    c.stage = settings.closed_stage;
    c.next_followup_date = '';
    c.contact_again_date = again;
    if (!c.product) c.product = product;
    c.updated_at = nowStamp_();
    writeRow_('Customers', row, c);
    return { ok: true, deal: deal, customer: c, followup: fu, result: r };
  });
}

/** Adds or corrects the sales amount of a saved deal. input: { id, sales_amount } */
function setDealSales(input) {
  input = input || {};
  return withLock_(function () {
    var sales = Logic.salesAmount(input.sales_amount);
    if (sales === null) return { ok: false, error: 'Please enter the sales amount.' };
    var row = findRow_('Deals', input.id);
    if (row === -1) return { ok: false, error: 'Deal not found. Reload the app.' };
    getSheet_('Deals').getRange(row, SCHEMA_.Deals.indexOf('sales_amount') + 1).setNumberFormat('@').setValue(String(sales));
    return { ok: true, id: String(input.id), sales_amount: String(sales) };
  });
}

/** Removes a deal (e.g. typed wrongly). The customer's stage is not changed. */
function deleteDeal(id) {
  return withLock_(function () {
    var row = findRow_('Deals', id);
    if (row === -1) return { ok: false, error: 'Deal not found. Reload the app.' };
    getSheet_('Deals').deleteRow(row);
    return { ok: true, id: id };
  });
}
