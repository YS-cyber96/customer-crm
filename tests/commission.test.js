// Commission engine — the spec's test cases (section 7) must all pass.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/Logic.js');

const S = L.defaultSettings();
const calc = (product, input) => L.calcCommission(product, input, S);

test('SME: L=750,000, total 8%, base 4%, costing 0 -> fee 60,000, commission 13,500', () => {
  const r = calc('SME', { loan_amount: 750000, total_rate: 0.08, base_rate: 0.04, costing_rate: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.fee, 60000);
  assert.equal(r.commission, 13500);
});

test('PL: L=80,000, total 20%, costing 0 -> fee 16,000, commission 3,800', () => {
  const r = calc('PL', { loan_amount: 80000, total_rate: 0.20, costing_rate: 0 });
  assert.equal(r.ok, true);
  assert.equal(r.fee, 16000);
  assert.equal(r.commission, 3800);
});

test('PL: L=80,000, total 20%, costing 2% -> commission 3,320', () => {
  assert.equal(calc('PL', { loan_amount: 80000, total_rate: 0.20, costing_rate: 0.02 }).commission, 3320);
});

test('PL: L=80,000, total 17%, costing 3% -> commission 2,400', () => {
  assert.equal(calc('PL', { loan_amount: 80000, total_rate: 0.17, costing_rate: 0.03 }).commission, 2400);
});

test('PL: L=80,000, total 12%, costing 0 -> commission 2,000', () => {
  assert.equal(calc('PL', { loan_amount: 80000, total_rate: 0.12, costing_rate: 0 }).commission, 2000);
});

test('COP: any amount -> commission 6,000 (fee still recorded)', () => {
  const r = calc('COP', { loan_amount: 500000, total_rate: 0.03 });
  assert.equal(r.commission, 6000);
  assert.equal(r.fee, 15000);
  assert.equal(calc('COP', { loan_amount: 1 }).commission, 6000);
});

test('PL: total above 20% is an error', () => {
  const r = calc('PL', { loan_amount: 80000, total_rate: 0.21 });
  assert.equal(r.ok, false);
  assert.match(r.error, /20%/);
});

test('PL: base rate is fixed at 10% even if another is sent', () => {
  assert.equal(calc('PL', { loan_amount: 80000, total_rate: 0.20, base_rate: 0.05 }).commission, 3800);
});

test('PL: costing bigger than the whole markup warns and floors at base commission', () => {
  const r = calc('PL', { loan_amount: 80000, total_rate: 0.12, costing_rate: 0.05 });
  assert.equal(r.commission, 1600);
  assert.ok(r.warnings.some(w => /costing/i.test(w)));
});

test('SME: markup never goes below 0', () => {
  const r = calc('SME', { loan_amount: 100000, total_rate: 0.04, base_rate: 0.04, costing_rate: 0.01 });
  assert.equal(r.commission, 800); // 100,000 x 4% x 20%
});

test('Manual mode (BCS/CCS) uses the amounts typed in', () => {
  const r = calc('BCS', { loan_amount: 50000, fee_amount: 2500, commission_amount: 700 });
  assert.equal(r.ok, true);
  assert.equal(r.fee, 2500);
  assert.equal(r.commission, 700);
  assert.equal(calc('CCS', { loan_amount: 50000, fee_amount: 2500 }).ok, false); // commission missing
});

test('Loan amount is required and must be positive', () => {
  assert.equal(calc('SME', { loan_amount: 0, total_rate: 0.08 }).ok, false);
  assert.equal(calc('SME', { total_rate: 0.08 }).ok, false);
});

test('Breakdown lines add up to the commission', () => {
  const r = calc('PL', { loan_amount: 80000, total_rate: 0.20, costing_rate: 0.02 });
  const sum = r.breakdown.lines.reduce((a, l) => a + l.commission, 0);
  assert.equal(Math.round(sum * 100) / 100, r.commission);
});

test('stats: totals, by product, by lead source, period filter', () => {
  const customers = [
    { id: 'a', lead_source: 'Normal Lead', platform: 'Facebook', created_at: '2026-12-01 10:00:00' },
    { id: 'b', lead_source: 'Marketing Lead', platform: '', created_at: '2026-12-05 10:00:00' },
    { id: 'c', lead_source: 'Normal Lead', platform: 'TikTok', created_at: '2026-11-05 10:00:00' }
  ];
  const deals = [
    { id: 'd1', customer_id: 'a', closed_date: '2026-12-03', product: 'PL', loan_amount: '80000', fee_amount: '16000', commission_amount: '3800' },
    { id: 'd2', customer_id: 'b', closed_date: '2026-12-10', product: 'SME', loan_amount: '750000', fee_amount: '60000', commission_amount: '13500' },
    { id: 'd3', customer_id: 'c', closed_date: '2026-11-20', product: 'PL', loan_amount: '50000', fee_amount: '5000', commission_amount: '1000' }
  ];
  const m = L.stats(deals, customers, S, { type: 'month', value: '2026-12' });
  assert.deepEqual(m.totals, { deals: 2, noSales: 2, sales: 0, loan: 830000, fee: 76000, commission: 17300 });
  assert.deepEqual(m.byProduct.map(x => [x.key, x.deals]), [['SME', 1], ['PL', 1]]); // sorted by commission
  assert.deepEqual(m.bySource.map(x => [x.key, x.deals, x.leads]), [['Marketing Lead', 1, 1], ['Normal Lead · Facebook', 1, 1]]);
  assert.deepEqual(m.list.map(x => x.id), ['d2', 'd1']); // newest first

  const y = L.stats(deals, customers, S, { type: 'year', value: '2026' });
  assert.equal(y.totals.deals, 3);
  assert.equal(y.totals.commission, 18300);
});

test('Only PL and SME need the loan amount', () => {
  assert.equal(L.needsLoan('PL', S), true);
  assert.equal(L.needsLoan('SME', S), true);
  ['BCS', 'CCS', 'COP'].forEach((p) => assert.equal(L.needsLoan(p, S), false, p));
  assert.equal(L.needsLoan('PL', { commission: { PL: { mode: 'manual' } } }), true); // whatever the commission rule
  assert.equal(calc('PL', { loan_amount: '', total_rate: 0.15 }).ok, false);
  assert.equal(calc('BCS', { loan_amount: '', fee_amount: 2500, commission_amount: 700 }).commission, 700);
  const cop = calc('COP', { loan_amount: '', fee_amount: 9000 });
  assert.equal(cop.fee, 9000);
  assert.equal(cop.commission, 6000);
  assert.equal(calc('COP', { loan_amount: '' }).fee, 0);
});

test('Sales amount: above 0, and never mixed into the commission', () => {
  assert.equal(L.salesAmount('1234.567'), 1234.57);
  ['', null, undefined, 0, -5, 'abc'].forEach((x) => assert.equal(L.salesAmount(x), null));
  assert.equal(calc('PL', { loan_amount: 80000, total_rate: 0.20, costing_rate: 0, sales_amount: 999 }).commission, 3800);
});

test('Stats: sales totals, most sales first, old deals without an amount are counted', () => {
  const d = (id, product, sales, com) => ({ id, customer_id: 'z', closed_date: '2026-12-05', product, sales_amount: sales, loan_amount: '', fee_amount: '0', commission_amount: String(com) });
  const r = L.stats([d('1', 'PL', '100.10', 900), d('2', 'BCS', '5000', 10), { ...d('3', 'BCS', '', 20), sales_amount: undefined }], [], S, { type: 'month', value: '2026-12' });
  assert.equal(r.totals.sales, 5100.1);
  assert.equal(r.totals.noSales, 1);
  assert.equal(r.totals.commission, 930);
  assert.deepEqual(r.byProduct.map((x) => [x.key, x.sales, x.deals]), [['BCS', 5000, 2], ['PL', 100.1, 1]]);
  assert.deepEqual(L.monthTotals([d('1', 'PL', '7', 1)], '2026-12-31', 1), [{ month: '2026-12', sales: 7, commission: 1 }]);
});
