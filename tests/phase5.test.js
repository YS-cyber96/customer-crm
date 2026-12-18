// Phase 5: CSV import from Google Contacts + settings validation.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/Logic.js');

const S = L.defaultSettings();

test('parseCSV handles quotes, commas, new lines, BOM and CRLF', () => {
  const rows = L.parseCSV('﻿a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n1,,3\r\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['x, y', 'he said "hi"', 'line1\nline2'], ['1', '', '3']]);
});

// New Google Contacts export format
const NEW_CSV = [
  'First Name,Middle Name,Last Name,Nickname,Phone 1 - Label,Phone 1 - Value,Phone 2 - Label,Phone 2 - Value',
  'CustSBH Tan,,Ah Kow,Ah Kow,Mobile,012-345 6789,,',
  'custsbh - 陈大明,,,,Work,03-1234 5678 ::: 019-888 7777,Mobile,019-888 7777',
  'CustSBH Lim,,,,Mobile,+44 7700 900123,,',          // not Malaysian or Singapore
  'CustSBH Goh,,,,Mobile,+65 9123 4567,,',            // Singapore
  'CustSBH Dup,,,,Mobile,0123456789,,',               // duplicate of row 1 in file
  'Mum,,,,Mobile,0111111111,,',                       // no prefix
  'CustSBH Old,,,,Mobile,017-222 3333,,'              // already in the CRM
].join('\n');

test('contactsFromCSV: prefix filter, prefix stripped, phones normalised, duplicates skipped', () => {
  const r = L.contactsFromCSV(NEW_CSV, 'CustSBH', ['60172223333']);
  assert.equal(r.total, 7);
  assert.equal(r.noPrefix, 1);
  assert.deepEqual(r.items.map(x => [x.full_name, x.nickname, x.phone]), [
    ['Tan Ah Kow', 'Ah Kow', '60123456789'],
    ['陈大明', '', '60198887777'], // mobile number preferred
    ['Goh', '', '6591234567']
  ]);
  assert.deepEqual(r.skipped.map(x => [x.name, x.reason]), [
    ['Lim', 'No valid Malaysian or Singapore phone'],
    ['Dup', 'Duplicate in this file'],
    ['Old', 'Already in your CRM']
  ]);
});

test('contactsFromCSV: old export format ("Name", "Given Name", "Phone 1 - Type")', () => {
  const csv = 'Name,Given Name,Family Name,Nickname,Phone 1 - Type,Phone 1 - Value\n"CustSBH Wong Mei",Wong,Mei,Mei,Mobile,0137778888\n';
  const r = L.contactsFromCSV(csv, 'CustSBH', []);
  assert.deepEqual(r.items.map(x => [x.full_name, x.nickname, x.phone]), [['Wong Mei', 'Mei', '60137778888']]);
});

test('contactsFromCSV: empty prefix imports everyone; unreadable file is an error', () => {
  assert.equal(L.contactsFromCSV(NEW_CSV, '', []).items.length, 5);
  assert.equal(L.contactsFromCSV('hello,world\n1,2', 'x', []).error.length > 0, true);
});

test('normalizeSettings: defaults are valid', () => {
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me' });
  const r = L.normalizeSettings(s);
  assert.equal(r.ok, true, r.errors.join('; '));
});

test('normalizeSettings: cleans lists and catches broken references', () => {
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me' });
  s.products = [' BCS ', 'PL', 'PL', '', 'NEW'];
  s.product_keywords = { ' AKPK ': 'CCS' }; // CCS no longer a product
  const r = L.normalizeSettings(s);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => /akpk/i.test(e)));

  s.product_keywords = { AKPK: 'BCS' };
  const r2 = L.normalizeSettings(s);
  assert.equal(r2.ok, true, r2.errors.join('; '));
  assert.deepEqual(r2.settings.products, ['BCS', 'PL', 'NEW']);
  assert.deepEqual(r2.settings.product_keywords, { akpk: 'BCS' });
  assert.deepEqual(r2.settings.commission.NEW, { mode: 'manual' }); // new product gets a rule
});

test('normalizeSettings: stages, final stages, numbers, commission rules', () => {
  const s = Object.assign(L.defaultSettings(), { profile_name: 'Me' });
  s.final_stages = ['Rejected', 'Nope'];
  assert.ok(L.normalizeSettings(s).errors.some(e => /Nope/.test(e)));

  const s2 = Object.assign(L.defaultSettings(), { profile_name: 'Me', default_next_days: 0 });
  assert.ok(L.normalizeSettings(s2).errors.some(e => /days/i.test(e)));

  const s3 = Object.assign(L.defaultSettings(), { profile_name: 'Me' });
  s3.commission.PL.tiers = [{ width: null, payout: 0.25 }, { width: 0.05, payout: 0.3 }]; // open tier must be last
  assert.ok(L.normalizeSettings(s3).errors.some(e => /PL/.test(e)));

  const s4 = Object.assign(L.defaultSettings(), { profile_name: 'Me' });
  s4.closed_stage = 'Approved'; // closed stage is always made final
  assert.ok(L.normalizeSettings(s4).settings.final_stages.includes('Approved'));
});

test('company name: only for business income types, counted as missing, settings checked', () => {
  const S = L.defaultSettings();
  const sme = { income_type: 'SME Sdn Bhd', ic_number: '1', product: 'SME', lead_source: 'Normal Lead', docs_status: '{}' };
  assert.equal(L.hasCompany(sme, S), true);
  assert.equal(L.hasCompany({ income_type: 'Salary' }, S), false);
  assert.ok(L.missingInfo(sme, S).fields.includes('Company name'));
  assert.ok(!L.missingInfo(Object.assign({}, sme, { company_name: 'ABC Sdn Bhd' }), S).fields.includes('Company name'));
  assert.ok(!L.missingInfo({ income_type: 'Salary', ic_number: '1', product: 'PL' }, S).fields.includes('Company name'));
  const bad = L.normalizeSettings(Object.assign({}, S, { company_income_types: ['SME Bhd'] }));
  assert.equal(bad.ok, false);
  assert.match(bad.errors.join(' '), /SME Bhd/);
  assert.equal(L.normalizeSettings(Object.assign({}, S, { profile_name: 'A', company_income_types: [] })).ok, true);
});
