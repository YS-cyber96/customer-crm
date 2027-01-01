// Run: npm test   (uses Node's built-in test runner, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/Logic.js');

const S = L.defaultSettings();
const TODAY = '2026-12-15';

test('normalizePhone accepts common Malaysian formats', () => {
  assert.equal(L.normalizePhone('012-345 6789'), '60123456789');
  assert.equal(L.normalizePhone('+6012-345 6789'), '60123456789');
  assert.equal(L.normalizePhone('6012 3456789'), '60123456789');
  assert.equal(L.normalizePhone('0123456789'), '60123456789');
  assert.equal(L.normalizePhone('011-1234 5678'), '601112345678');
  assert.equal(L.normalizePhone('123456789'), '60123456789');
  assert.equal(L.normalizePhone('0060123456789'), '60123456789');
  assert.equal(L.normalizePhone('09-512 3456'), '6095123456');   // Kuantan landline
  assert.equal(L.normalizePhone('03-1234 5678'), '60312345678');
});

test('normalizePhone rejects bad input', () => {
  assert.equal(L.normalizePhone(''), '');
  assert.equal(L.normalizePhone('12345'), '');
  assert.equal(L.normalizePhone('9123 4567'), '');       // Singapore without +65
  assert.equal(L.normalizePhone('+65 1234 5678'), '');   // not a Singapore number
  assert.equal(L.normalizePhone('+65 9123 456'), '');    // too short
  assert.equal(L.normalizePhone('0123'), '');
});

test('formatPhone', () => {
  assert.equal(L.formatPhone('60123456789'), '+60 12-345 6789');
  assert.equal(L.formatPhone('601112345678'), '+60 11-1234 5678');
});

test('parseIC derives birthday with the century rule', () => {
  assert.deepEqual(L.parseIC('900312-06-5123', TODAY), { ok: true, ic: '900312-06-5123', birthday: '1990-03-12' });
  assert.equal(L.parseIC('010203065123', TODAY).birthday, '2001-02-03');
  assert.equal(L.parseIC('260101-06-5123', TODAY).birthday, '2026-01-01');  // YY == current -> 20YY
  assert.equal(L.parseIC('270101-06-5123', TODAY).birthday, '1927-01-01');  // YY > current -> 19YY
  assert.equal(L.parseIC('', TODAY).ok, true);
});

test('parseIC flags invalid IC and leaves birthday blank', () => {
  const bad = L.parseIC('901332-06-5123', TODAY);   // day 32
  assert.equal(bad.ok, false);
  assert.equal(bad.birthday, '');
  assert.equal(L.parseIC('12345', TODAY).ok, false);
  assert.equal(L.parseIC('010229-06-5123', TODAY).ok, false); // 2001 not a leap year
});

test('Quick Add: full example from the spec', () => {
  const p = L.parseQuickAdd('0123456789 / Tan Ah Kow / Ah Kow / FB / PL / wants to clear credit cards, salary 4k', S);
  assert.equal(p.phone, '60123456789');
  assert.equal(p.full_name, 'Tan Ah Kow');
  assert.equal(p.nickname, 'Ah Kow');
  assert.equal(p.platform, 'Facebook');
  assert.equal(p.lead_source, 'Normal Lead'); // platform alone implies Normal Lead
  assert.equal(p.product, 'PL');
  assert.equal(p.inquiry, 'wants to clear credit cards, salary 4k');
});

test('Quick Add: case-insensitive keywords, AKPK -> CCS, Ref:Name', () => {
  const p = L.parseQuickAdd('012-888 1234 / Lim / ref:Ah Kow / akpk / 3 cards maxed', S);
  assert.equal(p.lead_source, 'Normal Lead'); // referred, no source given
  assert.equal(p.platform, '');
  assert.equal(p.referrer_name, 'Ah Kow');
  assert.equal(p.product, 'CCS');
  assert.equal(p.full_name, 'Lim');
  assert.equal(p.nickname, '');
  assert.equal(p.inquiry, '3 cards maxed');
});

test('Quick Add: missing parts stay blank, long text goes to inquiry', () => {
  const p = L.parseQuickAdd('0123456789 / Tan Ah Kow / wants to clear his credit cards', S);
  assert.equal(p.full_name, 'Tan Ah Kow');
  assert.equal(p.nickname, '');
  assert.equal(p.lead_source, '');
  assert.equal(p.platform, '');
  assert.equal(p.product, '');
  assert.equal(p.inquiry, 'wants to clear his credit cards');
});

test('Quick Add: Chinese names and inquiry, full-width slash, combined tags', () => {
  const p = L.parseQuickAdd('0198765432／陈大明／阿明／XHS SME／想扩充生意需要周转资金', S);
  assert.equal(p.full_name, '陈大明');
  assert.equal(p.nickname, '阿明');
  assert.equal(p.platform, 'XHS');
  assert.equal(p.product, 'SME');
  assert.equal(p.inquiry, '想扩充生意需要周转资金');
});

test('Quick Add: inquiry containing "/" is kept together', () => {
  const p = L.parseQuickAdd('0123456789 / Ali / TT / COP / salary 8k/month', S);
  assert.equal(p.platform, 'TikTok');
  assert.equal(p.product, 'COP');
  assert.equal(p.inquiry, 'salary 8k / month');
});

test('Quick Add: lead source and platform tags work together', () => {
  const p = L.parseQuickAdd('0123456789 / Ali / NL / TT / PL', S);
  assert.equal(p.lead_source, 'Normal Lead');
  assert.equal(p.platform, 'TikTok');
  const q = L.parseQuickAdd('0123456789 / Ali / Normal Lead / PL', S);
  assert.equal(q.lead_source, 'Normal Lead');
  assert.equal(q.platform, '');
  const r = L.parseQuickAdd('0123456789 / Ali / ref:Ah Kow / FB', S);
  assert.equal(r.lead_source, 'Normal Lead');
  assert.equal(r.platform, 'Facebook'); // a referred Normal Lead can have a platform too
  assert.equal(r.referrer_name, 'Ah Kow');
  const m = L.parseQuickAdd('0123456789 / Ali / ML / FB', S);
  assert.equal(m.lead_source, 'Marketing Lead');
  assert.equal(m.platform, '');
});

test('Quick Add: invalid phone is flagged, raw kept', () => {
  const p = L.parseQuickAdd('+44 7700 900123 / John', S);
  assert.equal(p.phone, '');
  assert.equal(p.phone_invalid, true);
  assert.equal(p.phone_raw, '+44 7700 900123');
  assert.equal(p.full_name, 'John');
});

test('missingInfo lists fields and unchecked docs', () => {
  const c = { ic_number: '', income_type: 'Salary', product: 'PL', lead_source: 'Normal Lead', referrer_id: '', referrer_name: '',
    docs_status: JSON.stringify({ 'Payslip 6 months': true }) };
  const m = L.missingInfo(c, S);
  assert.deepEqual(m.fields, ['IC']);
  assert.deepEqual(m.docs, ['Bank Statement 6 months', 'EPF 2 years', 'Latest CTOS Report']);
  assert.equal(m.count, 4); // a missing referrer is fine: it is optional
});

test('Singapore switch: another checklist for Salary, ticks stay', () => {
  const sg = { ic_number: '1', income_type: 'Salary', product: 'PL', stage: 'Pending Document',
    docs_status: JSON.stringify({ 'Payslip 6 months': true, 'EPF 2 years': true, [L.SG_KEY]: true }) };
  assert.equal(L.worksInSg(sg, S), true);
  assert.deepEqual(L.missingInfo(sg, S).docs, ['Bank Statement 6 months', 'Latest CTOS Report', 'NOA 2 years', 'Working Permit']);
  assert.equal(L.fillTemplate('{missing_docs}', sg, S).includes('- NOA 2 years'), true);
  // settings saved before this existed
  const old = Object.assign({}, S); delete old.sg_checklist;
  assert.equal(L.docChecklist(sg, old).length, 5);
  // other income types and an emptied list ignore the switch
  assert.deepEqual(L.docChecklist(Object.assign({}, sg, { income_type: 'Comm' }), S), S.doc_checklists.Comm);
  const off = Object.assign({}, S, { sg_checklist: [] });
  assert.equal(L.canWorkInSg(sg, off), false);
  assert.deepEqual(L.docChecklist(sg, off), S.doc_checklists.Salary);
});

test('short document names for the round icons', () => {
  const all = Object.values(S.doc_checklists).map(x => L.docLabels(x));
  assert.deepEqual(all[0], ['Payslip', 'Bank stmt', 'EPF', 'CTOS']);
  assert.deepEqual(all[2], ['SSM', 'Co. Bank stmt', 'Tax', 'CTOS']);
  assert.deepEqual(L.docLabels(S.sg_checklist), ['Payslip', 'Bank stmt', 'CTOS', 'NOA', 'Permit']);
  assert.deepEqual(L.docLabels(['Payslip 3 months', 'Payslip 6 months', '6 months', 'Offer letter']), ['Payslip 3 months', 'Payslip 6 months', '6 months', 'Offer letter']);
});

test('dates', () => {
  assert.equal(L.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(L.daysBetween('2026-12-10', TODAY), 5);
  assert.equal(L.fmtDMY('2026-03-07'), '07/03/2026');
  assert.equal(L.isISODate('2026-02-30'), false);
  assert.equal(L.isFinalStage('Closed', S), true);
  assert.equal(L.isFinalStage('Approved', S), false);
});

test('birthdayOn, including 29 Feb in non-leap years', () => {
  assert.equal(L.birthdayOn('1990-12-15', '2026-12-15'), true);
  assert.equal(L.birthdayOn('1990-12-16', '2026-12-15'), false);
  assert.equal(L.birthdayOn('2000-02-29', '2027-02-28'), true);  // 2027 not leap
  assert.equal(L.birthdayOn('2000-02-29', '2028-02-28'), false); // 2028 leap: wait for 29th
  assert.equal(L.birthdayOn('2000-02-29', '2028-02-29'), true);
  assert.equal(L.birthdayOn('', '2026-12-15'), false);
});

test('dashboard buckets', () => {
  const cs = [
    { id: 'a', stage: 'Follow Up', next_followup_date: '2026-12-12', created_at: '2026-12-01 10:00:00', birthday: '' },
    { id: 'b', stage: 'New Lead', next_followup_date: '2026-12-15', created_at: '2026-11-30 10:00:00', birthday: '1990-12-16' },
    { id: 'c', stage: 'Follow Up', next_followup_date: '2026-12-16', created_at: '2026-12-14 10:00:00', birthday: '1985-12-15' },
    { id: 'd', stage: 'Rejected', next_followup_date: '', created_at: '2026-12-02 10:00:00', birthday: '' },
    { id: 'e', stage: 'Pending Document', next_followup_date: '', created_at: '2025-12-02 10:00:00', birthday: '' },
    { id: 'f', stage: 'Closed', next_followup_date: '2026-12-01', created_at: '', birthday: '' } // final: never due
  ];
  const deals = [
    { closed_date: '2026-12-03', commission_amount: '3800' },
    { closed_date: '2026-12-10', commission_amount: '13500.5' },
    { closed_date: '2026-11-28', commission_amount: '6000' }
  ];
  const d = L.dashboard(cs, deals, S, TODAY);
  assert.deepEqual(d.due.map(x => [x.customer.id, x.overdue]), [['a', 3], ['b', 0]]);
  assert.deepEqual(d.noDate.map(x => x.id), ['e']);
  assert.deepEqual(d.birthdaysToday.map(x => x.id), ['c']);
  assert.deepEqual(d.birthdaysTomorrow.map(x => x.id), ['b']);
  assert.deepEqual(d.month, { newLeads: 3, dealsClosed: 2, commission: 17300.5 });
});

test('follow-up dates: Saturday and Sunday move to Monday, other days stay', () => {
  assert.deepEqual(['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', ''].map(L.workday), ['2027-01-01', '2027-01-04', '2027-01-04', '2027-01-04', '']);
  assert.equal(L.followUpDate('2027-01-01', 1), '2027-01-04');
  assert.equal(L.followUpDate('2027-01-01', 7), '2027-01-08');
  assert.equal(L.followUpDate('2027-02-26', 1), '2027-03-01'); // over a month end
});

test('documents are not asked for in New Lead and Follow Up, but a message can still list them', () => {
  const c = stage => ({ stage, ic_number: '1', product: 'PL', income_type: 'Salary' });
  ['New Lead', 'Follow Up', 'follow-up'].forEach(x => { assert.equal(L.docsApply(c(x)), false); assert.equal(L.missingInfo(c(x), S).count, 0); });
  ['Pending Document', 'Approved', 'Closed'].forEach(x => { assert.equal(L.docsApply(c(x)), true); assert.equal(L.missingInfo(c(x), S).docs.length, 4); });
  assert.equal(L.fillTemplate('{missing_docs}', c('New Lead'), S).split('\n').length, 4);
});

test('fillTemplate fills variables and lists missing docs', () => {
  const s = Object.assign({}, S, { profile_name: 'Me', company: 'Co' });
  const c = { full_name: 'Tan Ah Kow', nickname: '', income_type: 'Salary', docs_status: JSON.stringify({ 'Payslip 6 months': true, 'EPF 2 years': true }) };
  const out = L.fillTemplate('Hi {nickname}, need:\n{missing_docs}\n{my_name}, {company} {unknown}', c, s);
  assert.equal(out, 'Hi Tan Ah Kow, need:\n- Bank Statement 6 months\n- Latest CTOS Report\nMe, Co {unknown}');
  assert.equal(L.waLink('60123456789', 'a b&c'), 'https://wa.me/60123456789?text=a%20b%26c');
});

test('phone field also takes a WhatsApp username', () => {
  assert.equal(L.normalizeContact('012-345 6789'), '60123456789');
  assert.equal(L.normalizeContact('@Ali.Tan_88'), 'ali.tan_88');
  assert.equal(L.normalizeContact('ali.tan'), 'ali.tan');
  assert.equal(L.normalizeContact('@ab'), '');          // too short
  assert.equal(L.normalizeContact('@ali tan'), '');     // space
  assert.equal(L.normalizeContact('@12345'), '');       // needs a letter
  assert.equal(L.normalizeContact(''), '');
  assert.equal(L.isUsername('ali.tan'), true);
  assert.equal(L.isUsername('60123456789'), false);
  assert.equal(L.formatPhone('ali.tan'), '@ali.tan');
  assert.equal(L.waLink('ali.tan'), 'https://wa.me/ali.tan');
  const p = L.parseQuickAdd('@ali.tan / Ali Tan / FB / PL', S);
  assert.equal(p.phone, 'ali.tan');
  assert.equal(p.full_name, 'Ali Tan');
});

test('Quick Add: any lead source can have a referrer', () => {
  let p = L.parseQuickAdd('0123456789 / Tan / ML / ref:Ah Kow / PL', S);
  assert.equal(p.lead_source, 'Marketing Lead');
  assert.equal(p.referrer_name, 'Ah Kow');
  p = L.parseQuickAdd('0123456789 / Tan / ref:Ah Kow / ML', S);
  assert.equal(p.lead_source, 'Marketing Lead');
  assert.equal(p.referrer_name, 'Ah Kow');
  p = L.parseQuickAdd('0123456789 / Tan / ref:Ah Kow', S);
  assert.equal(p.lead_source, 'Normal Lead');
  assert.equal(p.referrer_name, 'Ah Kow');
  p = L.parseQuickAdd('0123456789 / Tan / 介绍：阿明', S);
  assert.equal(p.referrer_name, '阿明');
  p = L.parseQuickAdd('0123456789 / Tan / ref', S);
  assert.deepEqual([p.full_name, p.nickname, p.lead_source, p.referrer_name], ['Tan', '', 'Normal Lead', '']);
});

test('upgrade: Referral stops being a lead source', () => {
  assert.equal(L.dropReferralSource(S), null); // new sheets: nothing to do
  const old = Object.assign(L.defaultSettings(), {
    profile_name: 'Me', referral_source: 'Referral', lead_sources: ['Normal Lead', 'Marketing Lead', 'Referral', 'Walk-in'],
    lead_source_keywords: { nl: 'Normal Lead', ml: 'Marketing Lead', ref: 'Referral' }
  });
  const up = L.dropReferralSource(old);
  assert.deepEqual([up.from, up.to], ['Referral', 'Normal Lead']);
  assert.deepEqual(up.settings.lead_sources, ['Normal Lead', 'Marketing Lead', 'Walk-in']);
  assert.deepEqual(up.settings.lead_source_keywords, { nl: 'Normal Lead', ml: 'Marketing Lead' });
  assert.equal('referral_source' in up.settings, false);
  assert.equal(old.lead_sources.length, 4); // input untouched
  assert.equal(L.dropReferralSource(up.settings), null); // runs once
  const r = L.normalizeSettings(old); // old backup, or an old app version saving settings
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.settings.lead_sources.indexOf('Referral'), -1);
  // renamed source, and "(none)"
  assert.equal(L.dropReferralSource({ referral_source: 'Intro', lead_sources: ['A', 'Intro'], platform_for: '' }).to, 'A');
  assert.deepEqual(L.dropReferralSource({ referral_source: '', lead_sources: ['A', 'Referral'] }).settings.lead_sources, ['A', 'Referral']);
});

test('Singapore numbers (+65) are accepted, WhatsApp only', () => {
  ['+65 9123 4567', '6591234567', '0065 9123-4567'].forEach((x) => assert.equal(L.normalizeContact(x), '6591234567'));
  assert.equal(L.formatPhone('6591234567'), '+65 9123 4567');
  assert.equal(L.waLink('6591234567'), 'https://wa.me/6591234567');
  assert.equal(L.canCall('6591234567'), false);
  assert.equal(L.canCall('60123456789'), true);
  assert.equal(L.canCall('ali.tan'), false);
  assert.equal(L.canCall(''), false);
  // a Malaysian number that happens to contain 65 stays Malaysian
  assert.equal(L.normalizePhone('016-512 3456'), '60165123456');
  assert.equal(L.parseQuickAdd('+65 9123 4567 / Lim / FB / PL', S).phone, '6591234567');
});

test('loan arrears checker: the YS Studio example', () => {
  const q = { loan: 100000, years: 5, pay: null, rate: 10, type: 'flat', moratorium: 0, start: '2023-10-02', report: '2026-11-06', ccris: 106336 };
  const x = L.calcArrears(q);
  assert.equal(x.ok, true);
  assert.deepEqual([x.payment, x.due, x.n].map(Math.round), [2500, 37, 60]);
  assert.equal(x.behind.toFixed(1), '23.1');
  assert.equal(x.effective.toFixed(2), '17.27');
  assert.deepEqual([x.expected, x.diff, x.interest].map(Math.round), [48656, 57680, 50000]);
  assert.deepEqual(x.yearly.map((y) => [y.interest, y.principal, y.balance].map(Math.round)),
    [[16216, 13784, 86216], [13637, 16363, 69854], [10576, 19424, 50430], [6942, 23058, 27372], [2628, 27372, 0]]);
  assert.deepEqual(x.yearly.map((y) => y.current), [false, false, false, true, false]);
  assert.deepEqual([x.yearly[0].from, x.yearly[4].to], [{ y: 2023, m: 10 }, { y: 2028, m: 9 }]);
});

test('loan arrears checker: bad input gives a message', () => {
  const q = { loan: 100000, years: 5, pay: null, rate: 10, type: 'flat', moratorium: 0, start: '2023-10-02', report: '2026-11-06', ccris: 1 };
  [{ loan: null }, { years: 0 }, { rate: null }, { pay: 100 }, { moratorium: 1.5 }, { start: '' }, { report: '2020-01-01' }, { ccris: null }]
    .forEach((bad) => { const r = L.calcArrears(Object.assign({}, q, bad)); assert.equal(r.ok, false); assert.ok(r.error); });
  assert.equal(L.monthsBetween('2026-01-31', '2026-02-28'), 1);
  assert.equal(L.monthsBetween('2026-01-31', '2026-02-27'), 0);
});

test('upgrade: Unsuccessful group', () => {
  assert.equal(L.addUnsuccessfulGroup(S), null); // new sheets already have it
  const old = { closed_stage: 'Closed', stages: ['New Lead', 'Not eligible', 'Just Referral', 'Customer Handling Themself', 'Approved', 'Went Missing', 'Rejected', 'Closed'],
    final_stages: ['Not eligible', 'Rejected', 'Closed'] };
  const up = L.addUnsuccessfulGroup(old);
  assert.deepEqual(up.unsuccessful_stages, ['Not eligible', 'Customer Handling Themself', 'Went Missing', 'No Need Already']); // keeps the user's spelling
  assert.deepEqual(up.stages, ['New Lead', 'Not eligible', 'Just Referral', 'Customer Handling Themself', 'Approved', 'Went Missing', 'No Need Already', 'Rejected', 'Closed']);
  assert.deepEqual(up.final_stages, ['Not eligible', 'Rejected', 'Closed', 'No Need Already']); // only the added one becomes final
  assert.equal(old.stages.length, 8); // input untouched
  const r = L.normalizeSettings(Object.assign(L.defaultSettings(), { profile_name: 'Me', unsuccessful_stages: ['Went Missing', 'Gone', 'Closed', 'New Lead'] }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.settings.unsuccessful_stages, ['Went Missing']);
  assert.equal(L.isUnsuccessful('Went Missing', S), true);
  assert.equal(L.isUnsuccessful('Rejected', S), false);
});

test('addMonths', () => {
  assert.equal(L.addMonths('2026-12-24', 3), '2027-03-24');
  assert.equal(L.addMonths('2026-12-24', 12), '2027-12-24');
  assert.equal(L.addMonths('2026-11-30', 3), '2027-02-28');
  assert.equal(L.addMonths('2027-11-30', 3), '2028-02-29');
  assert.equal(L.addMonths('2026-08-31', 6), '2027-02-28');
});

test('contact again: inactive customers come back on their date', () => {
  const c = (id, stage, x) => Object.assign({ id, stage, next_followup_date: '', contact_again_date: '', created_at: '', birthday: '' }, x);
  const d = L.dashboard([
    c('a', 'Not Eligible', { contact_again_date: TODAY }),
    c('b', 'Rejected', { contact_again_date: L.addDays(TODAY, -2) }),
    c('c', 'Went Missing', { contact_again_date: L.addDays(TODAY, 1) }), // not yet
    c('d', 'Closed', { contact_again_date: L.addDays(TODAY, -1) }),      // closed: check back
    c('g', 'Closed', { next_followup_date: TODAY }),                     // closed without a check-back date: never
    c('e', 'Not Eligible', { next_followup_date: '2026-01-01' }),       // old leftover date: never
    c('f', 'Follow Up', { next_followup_date: TODAY, contact_again_date: '2026-01-01' })
  ], [], S, TODAY);
  assert.deepEqual(d.due.map(x => [x.customer.id, x.overdue, !!x.again]), [['b', 2, true], ['d', 1, true], ['a', 0, true], ['f', 0, false]]);
  assert.deepEqual(d.noDate, []);
});

test('check back after a deal: 6 months later, never on a weekend', () => {
  assert.equal(L.checkBackDate('2027-01-04'), '2027-07-05'); // 4 July 2027 is a Sunday
  assert.equal(L.checkBackDate('2026-08-31'), '2027-03-01'); // 28 February 2027 is a Sunday
  assert.ok(L.canContactAgain('Closed', S) && !L.canContactAgain('Follow Up', S));
});

test('daily email', () => {
  const c = (id, name, stage, x) => Object.assign({ id, full_name: name, nickname: '', phone: '60128880001', ic_number: '900101015555', stage, next_followup_date: '', contact_again_date: '', created_at: '', birthday: '' }, x);
  assert.equal(L.dailyDigest([c('a', 'A', 'Follow Up', { next_followup_date: L.addDays(TODAY, 1) })], S, TODAY, 'https://x'), null);
  const m = L.dailyDigest([
    c('a', '<b>Ali</b>', 'Follow Up', { next_followup_date: L.addDays(TODAY, -1) }),
    c('b', 'Bala', 'Not Eligible', { contact_again_date: TODAY }),
    c('c', 'Chong', 'New Lead', { birthday: '1990' + TODAY.slice(4) })
  ], S, TODAY, 'https://x');
  assert.equal(m.subject, 'LeadBook: 2 to follow up today');
  assert.match(m.text, /- <b>Ali<\/b> - Follow Up, 1 day overdue\n- Bala - Not Eligible, contact again\n/);
  assert.match(m.text, /Birthdays today\n- Chong/);
  assert.match(m.text, /1 active customer has no reminder/);
  assert.ok(m.html.includes('&lt;b&gt;Ali&lt;/b&gt;') && !m.html.includes('<b>Ali'));
  assert.ok(!/60128880001|900101015555/.test(m.text + m.html)); // no phone or IC in email
  const many = L.dailyDigest(Array.from({ length: 35 }, (_, i) => c('n' + i, 'N' + i, 'Follow Up', { next_followup_date: TODAY })), S, TODAY, 'https://x');
  assert.match(many.text, /and 5 more/);
});

test('canChangeNote: notes and follow-ups yes; deals and bare stage changes no', () => {
  const f = (note, a, b, kind) => L.canChangeNote({ note, stage_before: a, stage_after: b, kind });
  assert.equal(f('x', 'A', 'A', 'note'), true);
  assert.equal(f('called', 'A', 'A'), true);
  assert.equal(f('', 'A', 'A'), true);
  assert.equal(f('called', 'A', 'B'), true);
  assert.equal(f('', 'A', 'B'), false);
  assert.equal(f('Deal closed: BCS, loan RM1', 'A', 'Closed'), false);
});

test('nextDays: Processing 30, Checking 7, others the general default; Settings wins', () => {
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me', default_next_days: 5 });
  assert.deepEqual(['Processing', 'Pending Checking', 'Follow Up'].map(x => L.nextDays(x, s)), [30, 7, 5]);
  s.stages.splice(1, 0, 'Processing');
  s.stage_next_days = { Processing: 14, 'Pending Checking': 0, Removed: 9 };
  const r = L.normalizeSettings(s);
  assert.ok(r.ok);
  assert.deepEqual(r.settings.stage_next_days, { Processing: 14, 'Pending Checking': 0 });
  assert.deepEqual(['Processing', 'Pending Checking'].map(x => L.nextDays(x, r.settings)), [14, 5]);
  delete s.stage_next_days; // a copy saved before this setting existed
  assert.equal(L.nextDays('Processing', s), 30);
});

test('ageText: from the IC, counts up on the birthday itself', () => {
  assert.equal(L.ageText('900615-01-1234', '2026-06-14'), 'age 35');
  assert.equal(L.ageText('900615011234', '2026-06-15'), 'age 36');
  assert.equal(L.ageText('000101-01-1234', '2026-12-28'), 'age 26');
  assert.equal(L.ageText('250101-01-1234', '2026-12-28'), 'age 1');
  ['', '123', '901399-01-1234', '261231-01-1234'].forEach(x => assert.equal(L.ageText(x, '2026-12-28'), ''));
});

test('summaryText: normal and SME layouts', () => {
  const s = L.defaultSettings();
  const c = { full_name: 'Tan Ah Kow', nickname: 'Ah Kow', phone: '60121111111', ic_number: '900615-01-1234', income_type: 'Salary', lead_source: 'Normal Lead', company_name: 'Old Co' };
  assert.equal(L.summaryText(c, s), 'NAME : Tan Ah Kow\nPHONE NUMBER : 0121111111\nIC : 900615-01-1234\nSOURCE : Normal Lead\nREMARKS : ');
  const sme = Object.assign({}, c, { income_type: 'SME Sdn Bhd', company_name: 'ABC Trading', lead_source: 'Marketing Lead', referrer_name: 'Lim' });
  assert.equal(L.summaryText(sme, s), '*ABC Trading*\nNAME : Tan Ah Kow\nPHONE NUMBER : 0121111111\nSOURCE : Marketing Lead\nREMARKS : ');
  assert.match(L.summaryText(Object.assign({}, c, { referrer_name: 'Lim' }), s), /SOURCE : Referral\n/);
  assert.equal(L.summaryText({ nickname: 'Bob', phone: 'bob.tan', income_type: 'SME Enterprise' }, s), 'NAME : Bob\nPHONE NUMBER : @bob.tan\nSOURCE : \nREMARKS : ');
  assert.match(L.summaryText({ phone: '6581234567' }, s), /NUMBER : \+65 8123 4567/);
});

test('summary groups: links cleaned and checked, SME and others go to their own group', () => {
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me', summary_group_sme: ' https://chat.whatsapp.com/SmeSmeSmeSmeSmeSme1234?s=sh&p=a ', summary_group_other: 'chat.whatsapp.com/OtherOtherOther123456' });
  const r = L.normalizeSettings(s);
  assert.ok(r.ok);
  assert.equal(L.summaryGroup({ income_type: 'SME Enterprise' }, r.settings), 'https://chat.whatsapp.com/SmeSmeSmeSmeSmeSme1234');
  assert.equal(L.summaryGroup({ income_type: 'Salary' }, r.settings), 'https://chat.whatsapp.com/OtherOtherOther123456');
  assert.equal(L.summaryGroup({ income_type: '' }, r.settings), 'https://chat.whatsapp.com/OtherOtherOther123456');
  assert.equal(L.summaryGroup({}, L.defaultSettings()), '');
  for (const bad of ['https://evil.example/chat.whatsapp.com/abcdefghijkl', 'javascript:alert(1)', 'https://wa.me/60121111111'])
    assert.ok(!L.normalizeSettings(Object.assign({}, s, { summary_group_sme: bad })).ok, bad);
});

test('weekPlan: today holds overdue, later days by date, final stages only by contact again', () => {
  const s = L.defaultSettings(), T = '2026-12-29', c = (id, stage, next, again) => ({ id, stage, next_followup_date: next || '', contact_again_date: again || '' });
  const w = L.weekPlan([c('late', 'Follow Up', '2026-12-26'), c('now', 'New Lead', T), c('ny', 'New Lead', '2027-01-01'), c('far', 'New Lead', '2027-01-05'), c('none', 'New Lead'),
    c('again', 'Went Missing', '', '2026-12-30'), c('closed', 'Closed', '2026-12-30'), c('back', 'Closed', '', '2026-12-31')], s, T);
  assert.deepEqual(w.map(d => d.date.slice(5)), ['12-29', '12-30', '12-31', '01-01', '01-02', '01-03', '01-04']);
  assert.deepEqual(w.map(d => d.items.map(x => x.customer.id).join()), ['late,now', 'again', 'back', 'ny', '', '', '']);
  assert.equal(w[0].items[0].overdue, 3);
  assert.equal(w[1].items[0].again, true);
});

test('leadValue: commission per lead of customers added in the period, whenever they closed', () => {
  const s = Object.assign(L.defaultSettings(), { platform_for: 'Marketing Lead' });
  const c = (id, lead_source, created, platform) => ({ id, lead_source, platform, created_at: created + ' 09:00:00' });
  const d = (customer_id, commission_amount, closed_date) => ({ customer_id, commission_amount, closed_date });
  const r = L.leadValue([c('a', 'Normal Lead', '2026-01-01'), c('b', 'Normal Lead', '2026-12-31'), c('x', 'Marketing Lead', '2026-05-05', 'Facebook'),
    c('y', 'Marketing Lead', '2026-05-06', 'Facebook'), c('z', 'Marketing Lead', '2026-05-07', 'Facebook'), c('old', 'Normal Lead', '2025-12-31'), c('new', 'Normal Lead', '2027-01-01'), c('n', '', '2026-03-03')],
  [d('a', '1000', '2027-02-01'), d('a', 500.5, '2026-02-01'), d('x', 1000, '2026-06-01'), d('old', 9999, '2026-02-02'), d('gone', 9999, '2026-02-02')], s, '2026-01', '2026-12');
  assert.deepEqual(r, [{ key: 'Normal Lead', leads: 2, closed: 1, commission: 1500.5, perLead: 750.25 },
    { key: 'Marketing Lead · Facebook', leads: 3, closed: 1, commission: 1000, perLead: 333.33 }, { key: 'Unknown', leads: 1, closed: 0, commission: 0, perLead: 0 }]);
  assert.deepEqual(L.leadValue([], [], s, '2026-01', '2026-12'), []);
});

test('referrers: people introduced in the period, closed ones and their sales, by customer or by name', () => {
  const c = (id, created, o) => Object.assign({ id, full_name: 'N' + id, created_at: created + ' 09:00:00' }, o);
  const r = L.referrers([c('alan', '2024-01-01', { full_name: 'Alan', referrer_id: '' }), c('1', '2026-01-01', { referrer_id: 'alan', referrer_name: 'old name' }), c('2', '2026-12-31', { referrer_id: 'alan' }),
    c('3', '2025-12-31', { referrer_id: 'alan' }), c('4', '2026-05-01', { referrer_name: 'Ms  Tan' }), c('5', '2026-06-01', { referrer_name: 'ms tan ' }), c('6', '2026-06-01', {}), c('7', '2026-07-01', { referrer_id: 'deleted', referrer_name: 'Lily' })],
  [{ customer_id: '2', sales_amount: '1000.5' }, { customer_id: '2', sales_amount: 500 }, { customer_id: '3', sales_amount: 9999 }, { customer_id: '5', sales_amount: '' }, { customer_id: '6', sales_amount: 5 }], '2026-01', '2026-12');
  assert.deepEqual(r.map((x) => [x.name, x.id, x.closed, x.sales, x.people.map((p) => p.id + (p.closed ? '+' : '') + (p.unfilled ? '?' : '')).join()]),
    [['Alan', 'alan', 1, 1500.5, '2+,1'], ['Ms  Tan', '', 1, 0, '5+?,4'], ['Lily', '', 0, 0, '7']]);
  assert.deepEqual(L.referrers([], [], '2026-01', '2026-12'), []);
});

test('monthTotals: last n months, oldest first, over the new year', () => {
  const d = (closed_date, commission_amount) => ({ closed_date, commission_amount });
  assert.deepEqual(L.monthTotals([d('2026-12-31', 100.1), d('2026-12-01', '200.2'), d('2027-01-31', 50), d('2026-10-31', 9)], '2027-01-31', 3),
    [{ month: '2026-11', sales: 0, commission: 0 }, { month: '2026-12', sales: 0, commission: 300.3 }, { month: '2027-01', sales: 0, commission: 50 }]);
});

test('followedUp: customers per day; notes and bare stage changes do not count', () => {
  const x = (customer_id, date, note, a = 'A', b = 'A', kind) => ({ customer_id, date: date + ' 10:00:00', note, stage_before: a, stage_after: b, kind });
  const r = L.followedUp([{ id: '1' }, { id: '2' }, { id: '3', last_contact_date: '2027-01-02' }], [
    x('1', '2027-01-01', 'called'), x('1', '2027-01-01', 'again'), x('2', '2027-01-01', ''), x('1', '2027-01-02', 'memo', 'A', 'A', 'note'),
    x('2', '2027-01-02', '', 'A', 'B'), x('gone', '2027-01-02', 'called'), x('1', '2026-12-30', 'too old')], '2027-01-02', 3, ['2']);
  assert.deepEqual(r, [{ date: '2026-12-31', ids: [] }, { date: '2027-01-01', ids: ['1', '2'] }, { date: '2027-01-02', ids: ['3', '2'] }]);
});

test('stuckDays: 14 days in a stage, longer for stages with a longer wait, never for finished customers', () => {
  const s = Object.assign(L.defaultSettings(), { stages: ['New Lead', 'Processing', 'Approved', 'Closed'], final_stages: ['Closed'] });
  const c = (id, stage, created) => ({ id, stage, created_at: created + ' 09:00:00' });
  const r = L.stuckDays([c('a', 'New Lead', '2027-01-01'), c('b', 'New Lead', '2027-01-02'), c('c', 'Processing', '2026-12-25'), c('d', 'Processing', '2026-12-16'),
    c('e', 'Closed', '2026-01-01'), c('f', 'Approved', '2026-01-01')], [{ customer_id: 'f', date: '2027-01-10 08:00:00', stage_before: 'Processing', stage_after: 'Approved' },
    { customer_id: 'a', date: '2027-01-14 08:00:00', note: 'talked', stage_before: 'New Lead', stage_after: 'New Lead' }], s, '2027-01-15');
  assert.deepEqual(r, { a: 14, d: 30 });
});

test('worthACall: close first, then stuck, then no date; leaves out recent, planned, no phone and finished', () => {
  const s = L.defaultSettings(), t = '2027-01-15'; // a Friday
  const c = (id, stage, o) => Object.assign({ id, stage, phone: '1', created_at: '2026-11-01 09:00:00', last_contact_date: '2027-01-01', next_followup_date: '2027-01-25' }, o);
  const moved = { created_at: '2027-01-05 09:00:00' };
  const all = [c('nodate', 'Follow Up', { ...moved, next_followup_date: '' }), c('stuck', 'Pending Document'), c('close', 'Approved'), c('older', 'Pending Submission', { last_contact_date: '2026-12-20' }),
    c('recent', 'Approved', { last_contact_date: '2027-01-10' }), c('monday', 'Approved', { next_followup_date: '2027-01-18' }), c('nophone', 'Approved', { phone: '' }),
    c('closed', 'Closed', { next_followup_date: '' }), c('fine', 'Follow Up', moved)];
  assert.deepEqual(L.worthACall(all, [], s, t, 9).map(x => x.customer.id + ':' + x.why), ['older:close', 'close:close', 'stuck:stuck', 'nodate:nodate']);
  assert.equal(L.worthACall(all, [], s, t, 3).length, 3);
  assert.deepEqual(L.nextPlanned(all, s, t), { date: '2027-01-18', count: 1 });
  assert.equal(L.nextPlanned([], s, t), null);
  assert.equal(L.isClose('Second', { stages: ['First', 'Second', 'Closed'], final_stages: ['Closed'] }), true);
});

test('short amounts for charts', () => {
  assert.deepEqual([0, 950, 999.6, 1000, 6000, 12500.5, 27500, 999949, 999950, 1234567, -2500].map(L.fmtShort),
    ['RM0', 'RM950', 'RM1k', 'RM1k', 'RM6k', 'RM12.5k', 'RM27.5k', 'RM999.9k', 'RM1M', 'RM1.23M', '-RM2.5k']);
});

test('A lead message copied from a Telegram bot', () => {
  const md = '🆕 New lead — [#L-12](https://t.me/some_bot?start=r_L-12)\nAgent: ME · Consultant: -\n\n🏢 Branch lead · Town\nName: tester\nPhone: +60120000001 · [open](https://wa.me/60120000001)\nChannel: WhatsApp\nPost: Loan2 — Loan\n\n✅ [#L-12](https://t.me/some_bot?start=r_L-12) — accepted.';
  const want = { phone: '60120000001', phone_raw: '+60120000001', phone_invalid: false, full_name: '', nickname: 'tester', lead_source: 'Marketing Lead',
    platform: '', referrer_name: '', product: '', inquiry: 'Loan2 — Loan', lead_code: '#L-12', bot: 'https://t.me/some_bot?start=r_{code}', more: false };
  assert.deepEqual(L.parseLeadMessage(md, S), want);
  // the same message copied without the link addresses, and with Windows line ends
  const plain = md.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  want.bot = ''; // no link in it
  assert.deepEqual(L.parseLeadMessage(plain, S), want);
  assert.deepEqual(L.parseLeadMessage(plain.replace(/\n/g, '\r\n'), S), want);
  // usernames, blanks, bad numbers
  assert.equal(L.parseLeadMessage('Name: A\nWhatsApp ID: @Ali.Tan', S).phone, 'ali.tan');
  assert.equal(L.parseLeadMessage('Name: A\nPhone: ali_tan · open', S).phone, 'ali_tan');
  assert.equal(L.parseLeadMessage('Name: A\nPhone: -\nWhatsApp ID: ali_tan', S).phone, 'ali_tan');
  let p = L.parseLeadMessage('#L-9\nName: A\nPhone: -\nPost: -', S);
  assert.deepEqual([p.phone, p.phone_invalid, p.inquiry, p.lead_code], ['', false, '', '#L-9']);
  assert.equal(L.parseLeadMessage('Name: A\nPhone: 12345', S).phone_invalid, true);
  // two leads at once: the first one only
  p = L.parseLeadMessage(plain + '\n' + plain.replace(/L-12/g, 'L-13').replace('tester', 'second'), S);
  assert.deepEqual([p.nickname, p.lead_code, p.more], ['tester', '#L-12', true]);
  // not a lead message
  ['', '0123456789 / Tan / NL / FB / PL', '0123456789 / Tan / asked about #L-12', 'Hello, my name is Tan'].forEach(x => assert.equal(L.parseLeadMessage(x, S), null));
  // the list has no marketing source: left blank
  assert.equal(L.parseLeadMessage(md, Object.assign({}, S, { lead_sources: ['Walk-in'] })).lead_source, '');
});

test('Telegram code is tidied up', () => {
  assert.deepEqual(['12', '#12', 'l-12', '#l-12', ' L12 ', 'L 12', 'ab-7', 'abc x', '', null].map(L.normalizeLeadCode), ['#L-12', '#L-12', '#L-12', '#L-12', '#L-12', '#L-12', '#AB-7', 'abc x', '', '']);
});

test('Telegram bot: name or link, and the address that opens the app', () => {
  ['@SomeBot', 'SomeBot', 't.me/SomeBot', 'https://t.me/SomeBot/', 'https://web.telegram.org/k/#@SomeBot', 'https://web.telegram.org/a/#@SomeBot'].forEach(x => assert.equal(L.botLink(x), 'https://t.me/SomeBot', x));
  const lead = 'https://t.me/SomeBot?start=r_{code}';
  assert.equal(L.botLink('https://t.me/SomeBot?start=r_L-12'), lead);
  assert.equal(L.botLink(lead), lead);
  assert.equal(L.botLink(' '), '');
  ['https://example.com/SomeBot', 'some bot', '@ab', 'javascript:alert(1)', 'https://t.me/+AbCdEf123'].forEach(x => assert.equal(L.botLink(x), null, x));
  assert.equal(L.botUrl('#L-12', { lead_bot: lead }), 'tg://resolve?domain=SomeBot&start=r_L-12');
  assert.equal(L.botUrl('odd code', { lead_bot: lead }), 'tg://resolve?domain=SomeBot');
  assert.equal(L.botUrl('#L-12', { lead_bot: '@SomeBot' }), 'tg://resolve?domain=SomeBot');
  assert.equal(L.botUrl('#L-12', {}), '');
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me', lead_bot: '@SomeBot' });
  assert.equal(L.normalizeSettings(s).settings.lead_bot, 'https://t.me/SomeBot');
  assert.ok(!L.normalizeSettings(Object.assign(s, { lead_bot: 'x y' })).ok);
});
