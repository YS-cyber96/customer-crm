/**
 * Logic.js — pure business rules.
 * Shared by: the Apps Script server, the browser (via LogicClient.html), and Node unit tests.
 * Rule: NO Apps Script APIs and NO DOM APIs in this file.
 * Dates are ISO strings "YYYY-MM-DD" (timezone-free). Display uses DD/MM/YYYY.
 */
var Logic = (function () {
  'use strict';
  var SG_KEY = 'Works in Singapore';
  var SG_CHECKLIST = ['Payslip 6 months', 'Bank Statement 6 months', 'Latest CTOS Report', 'NOA 2 years', 'Working Permit'];

  // ---------------------------------------------------------------- defaults
  function defaultSettings() {
    return {
      profile_name: '',
      company: '',
      products: ['BCS', 'PL', 'SME', 'COP', 'CCS'],
      // keyword -> product (product names themselves always match too)
      product_keywords: { akpk: 'CCS' },
      // Lead source = what kind of lead. Platform = where they found you.
      lead_sources: ['Normal Lead', 'Marketing Lead'],
      // keyword -> lead source (names themselves always match too)
      lead_source_keywords: { normal: 'Normal Lead', nl: 'Normal Lead', marketing: 'Marketing Lead', ml: 'Marketing Lead' },
      platforms: ['Facebook', 'TikTok', 'XHS', 'Douyin'],
      platform_keywords: { fb: 'Facebook', tt: 'TikTok', dy: 'Douyin' },
      // Platform only applies to this lead source (hidden and cleared for the others)
      platform_for: 'Normal Lead',
      income_types: ['Salary', 'Comm', 'SME Enterprise', 'SME Sdn Bhd'],
      company_income_types: ['SME Enterprise', 'SME Sdn Bhd'], // these show a Company name field
      stages: [
        'New Lead', 'Follow Up', 'Pending Document', 'Pending Checking', 'Pending Submission', 'Approved',
        'Not Eligible', 'Customer Handling Themself', 'Went Missing', 'No Need Already', 'Rejected', 'Closed'
      ],
      final_stages: ['Not Eligible', 'Customer Handling Themself', 'Went Missing', 'No Need Already', 'Rejected', 'Closed'],
      // shown as one "Unsuccessful" choice in the stage menus; picking it asks for the reason (the stage that is saved)
      unsuccessful_stages: ['Not Eligible', 'Customer Handling Themself', 'Went Missing', 'No Need Already'],
      closed_stage: 'Closed',
      doc_checklists: {
        'Salary': ['Payslip 6 months', 'Bank Statement 6 months', 'EPF 2 years', 'Latest CTOS Report'],
        'Comm': ['Payslip 6 months', 'Bank Statement 6 months', 'Income Tax 2 years', 'Latest CTOS Report'],
        'SME Enterprise': ['SSM Full Set', 'Company Bank Statement 6 months', 'Income Tax 2 years', 'Latest CTOS Report'],
        'SME Sdn Bhd': ['SSM Full Set', 'Bank Statement 6 months', 'Audit Report 2 years', 'Director CTOS Report']
      },
      sg_checklist: SG_CHECKLIST.slice(), // Salary customers who work in Singapore; empty = no flag on the customer page
      first_followup_days: 3,
      default_next_days: 7,
      stage_next_days: {}, // stage -> days, 0 = use default_next_days. Stages not listed: see stageDays()
      // WhatsApp group invite links that "Copy summary" opens (whoever has the link can join: never put one in the code)
      summary_group_sme: '',
      summary_group_other: '',
      // Telegram bot that sends the leads: "https://t.me/SomeBot?start=r_{code}" or "https://t.me/SomeBot"
      lead_bot: '',
      csv_prefix: '', // each consultant sets their own in Settings
      // Used from Phase 4. Rates are decimals (0.04 = 4%).
      commission: {
        SME: {
          mode: 'tiered', base_rate: 0.04, base_rate_editable: true, base_payout: 0.20, max_total_rate: null,
          tiers: [{ width: null, payout: 0.25 }], costing_order: 'highest_tier_first'
        },
        PL: {
          mode: 'tiered', base_rate: 0.10, base_rate_editable: false, base_payout: 0.20, max_total_rate: 0.20,
          tiers: [{ width: 0.05, payout: 0.25 }, { width: 0.05, payout: 0.30 }], costing_order: 'highest_tier_first'
        },
        COP: { mode: 'fixed', amount: 6000 },
        BCS: { mode: 'manual' },
        CCS: { mode: 'manual' }
      }
    };
  }

  // ---------------------------------------------------------------- helpers
  function trim(s) { return String(s == null ? '' : s).trim(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function parseJSON(s, fallback) {
    if (s && typeof s === 'object') return s;
    try { var v = JSON.parse(s); return v == null ? fallback : v; } catch (e) { return fallback; }
  }

  // ---------------------------------------------------------------- dates
  function isoFromParts(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function isValidDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function isISODate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
    var p = s.split('-');
    return isValidDate(+p[0], +p[1], +p[2]);
  }
  function utc(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(iso, n) {
    var dt = new Date(utc(iso) + n * 86400000);
    return isoFromParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  /** Saturday and Sunday become the Monday after; other days (and a blank) stay. */
  function workday(iso) {
    if (!isISODate(iso)) return iso;
    var d = new Date(utc(iso)).getUTCDay();
    return d === 6 ? addDays(iso, 2) : d === 0 ? addDays(iso, 1) : iso;
  }
  /** Follow-up date n days after iso, never on a weekend. */
  function followUpDate(iso, n) { return workday(addDays(iso, n)); }
  /** Same day n months later; the 31st becomes the last day of a shorter month. */
  function addMonths(iso, n) {
    var p = iso.split('-'), m = +p[1] - 1 + n, y = +p[0] + Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return isoFromParts(y, m + 1, Math.min(+p[2], new Date(Date.UTC(y, m + 1, 0)).getUTCDate()));
  }
  function daysBetween(fromIso, toIso) { return Math.round((utc(toIso) - utc(fromIso)) / 86400000); }
  function fmtDMY(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '';
    return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
  }

  // ---------------------------------------------------------------- phone
  /**
   * Returns "60XXXXXXXXX" (Malaysia), "65XXXXXXXX" (Singapore) or "" if it is neither.
   * Singapore numbers need the country code (+65 / 65 / 0065).
   */
  function normalizePhone(input) {
    var d = String(input == null ? '' : input).replace(/\D/g, '');
    if (!d) return '';
    if (d.slice(0, 2) === '00') d = d.slice(2);           // 0060...
    if (/^65[3689]\d{7}$/.test(d)) return d;               // Singapore: 65 + 8 digits
    if (d.slice(0, 2) !== '60') {
      if (d.charAt(0) === '0') d = '6' + d;               // 012... -> 6012...
      else if (d.charAt(0) === '1') d = '60' + d;         // 12...  -> 6012...
      else return '';
    }
    // mobile 601X + 7-8 digits, landline 60[3-9] + 7-8 digits
    return /^60(1\d{8,9}|[3-9]\d{7,8})$/.test(d) ? d : '';
  }
  /**
   * WhatsApp username (for people who give no number). Stored lowercase, without "@", in the phone column.
   * Letters, digits, "." and "_", 3-35 characters, at least one letter. Returns "" if invalid.
   */
  function normalizeUsername(input) {
    var s = String(input == null ? '' : input).trim().replace(/^@/, '').toLowerCase();
    return /^[a-z0-9._]{3,35}$/.test(s) && /[a-z]/.test(s) ? s : '';
  }
  /** A stored phone value is a username when it has a letter (numbers are digits only). */
  function isUsername(v) { return /[a-z]/i.test(String(v == null ? '' : v)); }
  /** Only Malaysian numbers can be called from the app; Singapore numbers and usernames are WhatsApp only. */
  function canCall(v) { return /^60\d+$/.test(String(v == null ? '' : v)); }
  /** Phone number or WhatsApp username: "60XXXXXXXXX", "65XXXXXXXX", "username", or "" if neither is valid. */
  function normalizeContact(input) {
    var s = String(input == null ? '' : input).trim();
    if (!s) return '';
    return /[a-z@_]/i.test(s) ? normalizeUsername(s) : normalizePhone(s);
  }
  /** "60123456789" -> "+60 12-345 6789"; "ali.tan" -> "@ali.tan" */
  function formatPhone(p) {
    if (isUsername(p)) return '@' + p;
    if (/^65\d{8}$/.test(String(p))) return '+65 ' + p.slice(2, 6) + ' ' + p.slice(6);
    if (!/^60\d+$/.test(String(p))) return p || '';
    var r = p.slice(2);
    if (r.charAt(0) === '1') return '+60 ' + r.slice(0, 2) + '-' + r.slice(2, r.length - 4) + ' ' + r.slice(-4);
    return '+60 ' + r.slice(0, 1) + '-' + r.slice(1, r.length - 4) + ' ' + r.slice(-4);
  }

  // ---------------------------------------------------------------- IC
  /**
   * Malaysian IC: YYMMDD-PB-####. Birthday from the first 6 digits.
   * YY > current two-digit year -> 19YY, else 20YY.
   * Returns { ok, ic, birthday, error }. Empty input is ok (blank).
   */
  function parseIC(input, todayIso) {
    var raw = trim(input);
    if (!raw) return { ok: true, ic: '', birthday: '' };
    var d = raw.replace(/\D/g, '');
    if (d.length !== 12) return { ok: false, ic: raw, birthday: '', error: 'IC should have 12 digits (YYMMDD-PB-####).' };
    var formatted = d.slice(0, 6) + '-' + d.slice(6, 8) + '-' + d.slice(8);
    var yy = +d.slice(0, 2), mm = +d.slice(2, 4), dd = +d.slice(4, 6);
    var curYY = +String(todayIso).slice(2, 4);
    var year = yy > curYY ? 1900 + yy : 2000 + yy;
    if (!isValidDate(year, mm, dd)) {
      return { ok: false, ic: formatted, birthday: '', error: 'First 6 digits of the IC are not a valid date.' };
    }
    return { ok: true, ic: formatted, birthday: isoFromParts(year, mm, dd) };
  }

  /** "age 36" from an IC, or '' when the IC is blank or not valid. */
  function ageText(ic, todayIso) {
    var b = parseIC(ic, todayIso).birthday;
    if (!b || b > todayIso) return '';
    var n = +todayIso.slice(0, 4) - +b.slice(0, 4) - (todayIso.slice(5) < b.slice(5) ? 1 : 0);
    return 'age ' + n;
  }

  // ---------------------------------------------------------------- quick add
  function keywordMap(names, keywords) {
    var map = {};
    (names || []).forEach(function (v) { map[String(v).toLowerCase()] = v; });
    Object.keys(keywords || {}).forEach(function (k) { map[k.toLowerCase().trim()] = keywords[k]; });
    return map;
  }
  function looksLikeName(p) {
    if (/\d/.test(p)) return false;
    if (p.length > 30 || p.split(/\s+/).length > 4) return false;
    if (/[㐀-鿿]/.test(p) && p.replace(/\s/g, '').length > 5) return false;
    return true;
  }

  /**
   * "phone / full name / nickname / lead source / platform / product / inquiry & notes"
   * Parts are recognised by content, so missing or swapped parts still work.
   */
  function parseQuickAdd(line, settings) {
    var out = {
      phone: '', phone_raw: '', phone_invalid: false, full_name: '', nickname: '',
      lead_source: '', platform: '', referrer_name: '', product: '', inquiry: ''
    };
    var srcMap = keywordMap(settings.lead_sources, settings.lead_source_keywords);
    var platMap = keywordMap(settings.platforms, settings.platform_keywords);
    var prodMap = keywordMap(settings.products, settings.product_keywords);
    var refWords = ['ref', 'referral', 'referrer', 'referred by', '介绍', '介绍人'], referred = false;
    var parts = String(line || '').split(/[\/／]/).map(trim).filter(Boolean);
    var names = [], rest = [], namesClosed = false;

    parts.forEach(function (p) {
      var lower = p.toLowerCase();

      // WhatsApp username, written as "@name"
      if (!out.phone_raw && /^@\S+$/.test(p)) {
        out.phone_raw = p;
        out.phone = normalizeUsername(p);
        out.phone_invalid = !out.phone;
        return;
      }

      // phone
      if (!out.phone_raw && /^\+?[\d\s\-().]+$/.test(p) && p.replace(/\D/g, '').length >= 8) {
        out.phone_raw = p;
        out.phone = normalizePhone(p);
        out.phone_invalid = !out.phone;
        return;
      }

      // "Ref:Name" = who referred them. Goes with any lead source.
      var m = p.match(/^([^:：]+)[:：]\s*(.+)$/);
      if (m && !out.referrer_name && refWords.indexOf(m[1].trim().toLowerCase()) !== -1) {
        out.referrer_name = m[2].trim();
        referred = namesClosed = true;
        return;
      }
      if (!srcMap[lower] && refWords.indexOf(lower) !== -1) { referred = namesClosed = true; return; } // "ref" without a name

      // whole part is a lead source, platform or product keyword
      if (!out.lead_source && srcMap[lower]) { out.lead_source = srcMap[lower]; namesClosed = true; return; }
      if (!out.platform && platMap[lower]) { out.platform = platMap[lower]; namesClosed = true; return; }
      if (!out.product && prodMap[lower]) { out.product = prodMap[lower]; namesClosed = true; return; }

      // part made only of keywords, e.g. "FB PL"
      var words = lower.split(/\s+/), s = '', pl = '', pr = '';
      var allTags = words.length > 1 && words.every(function (w) {
        if (!s && !out.lead_source && srcMap[w]) { s = srcMap[w]; return true; }
        if (!pl && !out.platform && platMap[w]) { pl = platMap[w]; return true; }
        if (!pr && !out.product && prodMap[w]) { pr = prodMap[w]; return true; }
        return false;
      });
      if (allTags) {
        if (s) out.lead_source = s;
        if (pl) out.platform = pl;
        if (pr) out.product = pr;
        namesClosed = true;
        return;
      }

      // names come before any tag; anything long or with digits is inquiry
      if (!namesClosed && names.length < 2 && looksLikeName(p)) { names.push(p); return; }
      namesClosed = true;
      rest.push(p);
    });

    out.full_name = names[0] || '';
    out.nickname = names[1] || '';
    out.inquiry = rest.join(' / ');
    if (referred && !out.lead_source) out.lead_source = normalSource(settings); // referred, no source given
    out.platform = cleanPlatform(out, settings);
    return out;
  }

  /** "12", "l12", "#L-12" -> "#L-12"; other letters keep their form ("ab12" -> "#AB12"); anything else is kept as typed. */
  function normalizeLeadCode(v) {
    var s = trim(v), n = s.match(/^#?\s*(?:l\s*-?\s*)?(\d+)$/i), m = s.match(/^#?\s*([a-z]{1,6}-?\d+)$/i);
    if (n) return '#L-' + n[1];
    return m ? '#' + m[1].toUpperCase() : s;
  }
  /**
   * The Telegram bot, from what people have at hand: @SomeBot, t.me/SomeBot, web.telegram.org/k/#@SomeBot, or the link of one lead
   * (t.me/SomeBot?start=r_L-12, then every code opens its own lead). '' when blank, null when it is something else.
   */
  function botLink(v) {
    v = trim(v);
    if (!v) return '';
    var m = v.match(/^(?:@|(?:https?:\/\/)?(?:t\.me|telegram\.me)\/|(?:https?:\/\/)?web\.telegram\.org\/[a-z]*\/?#@)?([a-z]\w{4,31})\/?(?:\?(\S*))?$/i);
    if (!m) return null;
    var st = (m[2] || '').match(/(?:^|&)start=([\w-]*?)(?:[a-z]{1,6}-?\d+|\{code\})(?:&|$)/i);
    return 'https://t.me/' + m[1] + (st ? '?start=' + st[1] + '{code}' : '');
  }
  /** Address that opens the Telegram app at the bot (at this lead when the bot's lead links are known), or ''. */
  function botUrl(code, settings) {
    var link = botLink(settings.lead_bot), c = normalizeLeadCode(code).replace(/^#/, '');
    if (!link) return '';
    var p = link.replace('https://t.me/', '').split('?start=');
    return 'tg://resolve?domain=' + p[0] + (p[1] && /^[A-Z]+-?\d+$/.test(c) ? '&start=' + p[1].replace('{code}', c) : '');
  }
  /** The lead source for ads ("Marketing Lead"), or '' if there is none in the list. */
  function marketingSource(settings) {
    var all = settings.lead_sources || [], kw = settings.lead_source_keywords || {};
    if (kw.ml && all.indexOf(kw.ml) !== -1) return kw.ml;
    return all.filter(function (x) { return /marketing/i.test(x); })[0] || '';
  }
  /**
   * A lead message copied from a Telegram bot: one "Label: value" per line (Name, Phone or WhatsApp ID, Post) and a code like #L-12.
   * Everything else in it is ignored. Returns null when the text is not such a message, else the same shape as parseQuickAdd
   * plus more = true when the text holds more than one lead (only the first is read).
   */
  function parseLeadMessage(text, settings) {
    var plain = String(text || '')
      .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1') // copied links: [text](address) -> text
      .replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\*\*|__|`/g, '');
    var got = {}, phones = 0, bot = (String(text || '').match(/https?:\/\/t\.me\/\w+\?start=[\w-]+/i) || [''])[0];
    plain.split(/\r?\n/).forEach(function (row) {
      var m = row.match(/^[^a-z]*(name|phone|phone number|whatsapp|whatsapp id|whatsapp username|username|post)\s*[:：]\s*(.*)$/i);
      if (!m) return;
      var label = m[1].toLowerCase(), key = label === 'name' || label === 'post' ? label : 'phone';
      var v = trim(m[2]);
      if (/^[-–—]*$/.test(v)) v = '';
      if (key === 'phone') {
        v = trim(v.split(/\s*[·|]\s*/)[0]).replace(/\s+open$/i, '');
        if (label.indexOf('phone') === 0) phones++;
      }
      if (!got[key]) got[key] = v;
    });
    var codes = [];
    (plain.match(/#[a-z]{1,6}-?\d+/gi) || []).forEach(function (x) { x = x.toUpperCase(); if (codes.indexOf(x) === -1) codes.push(x); });
    // a name and a phone line, or one of them with a code
    if ((got.name === undefined) + (got.phone === undefined) + (codes.length ? 0 : 1) > 1) return null;
    var phone = normalizeContact(got.phone);
    return {
      phone: phone, phone_raw: got.phone || '', phone_invalid: !!got.phone && !phone, full_name: '', nickname: got.name || '',
      lead_source: marketingSource(settings), platform: '', referrer_name: '', product: '', inquiry: got.post || '',
      lead_code: codes[0] || '', bot: codes.length && /\{code\}$/.test(botLink(bot) || '') ? botLink(bot) : '', more: codes.length > 1 || phones > 1
    };
  }

  /**
   * Platform belongs to one lead source only (settings.platform_for).
   * A platform tag with no lead source sets that lead source; any other lead source clears it.
   * Mutates c.lead_source when blank; returns the platform to keep.
   */
  function cleanPlatform(c, settings) {
    var forSrc = settings.platform_for || '';
    if (!c.platform || !forSrc) return forSrc ? '' : (c.platform || '');
    if (!c.lead_source) c.lead_source = forSrc;
    return c.lead_source === forSrc ? c.platform : '';
  }


  // ---------------------------------------------------------------- stages & missing info
  function isFinalStage(stage, settings) {
    return (settings.final_stages || []).indexOf(stage) !== -1;
  }

  /**
   * A stage's own number of days until the next follow-up, or null when it uses the general default.
   * Until it is set in Settings, Processing stages wait 30 days and Checking stages 7.
   */
  function stageDays(stage, settings) {
    var own = (settings.stage_next_days || {})[stage];
    if (own != null) return Number(own) || null;
    return /processing/i.test(stage) ? 30 : /checking/i.test(stage) ? 7 : null;
  }
  /** Days until the next follow-up when no date is chosen. */
  function nextDays(stage, settings) { return stageDays(stage, settings) || Number(settings.default_next_days) || 7; }

  /** Timeline entries whose text can be changed: notes and logged follow-ups. Not deals, and not stage changes without a note. */
  function canChangeNote(x) {
    if (x.kind === 'note') return true;
    if (/^Deal closed: /.test(x.note)) return false;
    return !!x.note || x.stage_before === x.stage_after;
  }

  /** Final stages can have a "contact again" date: not eligible now, try again in 6 months; closed, check back on them. */
  function canContactAgain(stage, settings) { return isFinalStage(stage, settings); }
  /** When to check back on a customer after a deal, unless another date is chosen: 6 months. */
  function checkBackDate(todayIso) { return workday(addMonths(todayIso, 6)); }

  function isUnsuccessful(stage, settings) { return (settings.unsuccessful_stages || []).indexOf(stage) !== -1; }

  /**
   * Upgrade from before v2.4: puts the four "didn't work out" stages in the Unsuccessful group.
   * A stage that is missing from the list is added (as final). Existing stages keep their name, place and final setting.
   * Returns { stages, final_stages, unsuccessful_stages }, or null if the group is already there.
   */
  function addUnsuccessfulGroup(settings) {
    if (!settings || Array.isArray(settings.unsuccessful_stages)) return null;
    var stages = (settings.stages || []).slice(), finals = (settings.final_stages || []).slice(), group = [];
    var reserved = [settings.closed_stage, stages[0]];
    ['Not Eligible', 'Customer Handling Themself', 'Went Missing', 'No Need Already'].forEach(function (name) {
      var have = stages.filter(function (x) { return trim(x).toLowerCase() === name.toLowerCase(); })[0];
      if (!have) {
        var after = group.length ? stages.indexOf(group[group.length - 1]) + 1 : stages.indexOf(settings.closed_stage);
        stages.splice(after > 0 ? after : stages.length, 0, name);
        finals.push(name);
        have = name;
      }
      if (reserved.indexOf(have) === -1) group.push(have);
    });
    return { stages: stages, final_stages: finals, unsuccessful_stages: group };
  }

  /** What is still missing for this customer: fields + unchecked documents. */
  /** Does this customer's income type use a company name (SME etc.)? */
  function hasCompany(c, settings) {
    return !!c && (settings.company_income_types || []).indexOf(c.income_type) !== -1;
  }

  /** Documents are not collected yet in the first two stages, so their checklist stays hidden there. */
  function docsApply(c) { return !/^(new lead|follow[ -]?up)$/i.test(trim(c.stage)); }
  /** The Singapore list. Settings saved before this existed do not have it yet: use the standard one. */
  function sgChecklist(settings) { return Array.isArray(settings.sg_checklist) ? settings.sg_checklist : SG_CHECKLIST; }
  /** Only Salary customers can be switched to Singapore. */
  function canWorkInSg(c, settings) { return /^salary$/i.test(trim(c.income_type)) && sgChecklist(settings).length > 0; }
  /** Kept together with the document ticks, so it saves the same way and needs no column of its own. */
  function worksInSg(c, settings) { return canWorkInSg(c, settings) && parseJSON(c.docs_status, {})[SG_KEY] === true; }
  function docChecklist(c, settings) {
    return worksInSg(c, settings) ? sgChecklist(settings) : (settings.doc_checklists || {})[c.income_type] || [];
  }
  /**
   * Short names for the small round icons: "Bank Statement 6 months" -> "Bank stmt".
   * Two documents that would look the same keep their full names. Messages always use the full name.
   */
  function docLabels(list) {
    var short = list.map(function (d) {
      var x = trim(d.replace(/\(?\b\d+\s*-?\s*(months?|mths?|mth|years?|yrs?|yr)\b\)?/ig, ' ').replace(/^latest\s+/i, '').replace(/\s+/g, ' '));
      x = x.replace(/\bbank statements?\b/i, 'Bank stmt').replace(/\bcompany\b/i, 'Co.').replace(/\b(ctos|audit) report\b/i, '$1')
        .replace(/\bssm full set\b/i, 'SSM').replace(/\bwork(ing)? permit\b/i, 'Permit').replace(/\bincome tax\b/i, 'Tax');
      return trim(x) || d;
    });
    return short.map(function (x, i) { return short.filter(function (y) { return y.toLowerCase() === x.toLowerCase(); }).length > 1 ? list[i] : x; });
  }
  function missingDocs(c, settings) {
    var done = parseJSON(c.docs_status, {});
    return docChecklist(c, settings).filter(function (d) { return !done[d]; });
  }

  function missingInfo(c, settings) {
    var fields = [];
    if (!trim(c.ic_number)) fields.push('IC');
    if (!trim(c.income_type)) fields.push('Income type');
    if (!trim(c.product)) fields.push('Product');
    if (hasCompany(c, settings) && !trim(c.company_name)) fields.push('Company name');
    var docs = docsApply(c) ? missingDocs(c, settings) : [];
    return { fields: fields, docs: docs, count: fields.length + docs.length };
  }

  // ---------------------------------------------------------------- dashboard
  /** Follow-ups of today and the next 6 days: [{ date, items: [{ customer, overdue, again }] }]. Today also holds everything overdue. */
  function weekPlan(customers, settings, todayIso) {
    var days = [];
    for (var i = 0; i < 7; i++) days.push({ date: addDays(todayIso, i), items: [] });
    days[0].items = dashboard(customers, [], settings, todayIso).due;
    (customers || []).forEach(function (c) {
      var again = canContactAgain(c.stage, settings);
      var date = again ? c.contact_again_date : isFinalStage(c.stage, settings) ? '' : c.next_followup_date;
      if (!date || date <= todayIso) return;
      days.forEach(function (d) { if (d.date === date) d.items.push({ customer: c, overdue: 0, again: again }); });
    });
    return days;
  }
  /**
   * Customers followed up on each of the last n days, oldest first: [{ date, ids }].
   * Notes and stage changes without a note are not follow-ups. alsoToday = ids still being saved.
   */
  function followedUp(customers, followups, todayIso, n, alsoToday) {
    var days = [], byDate = {};
    for (var i = n - 1; i >= 0; i--) { var d = { date: addDays(todayIso, -i), ids: [] }; days.push(d); byDate[d.date] = d.ids; }
    function add(date, id) { var l = byDate[String(date || '').slice(0, 10)]; if (l && l.indexOf(id) === -1) l.push(id); }
    var there = {};
    (customers || []).forEach(function (c) { there[c.id] = true; if (c.last_contact_date === todayIso) add(todayIso, c.id); });
    (followups || []).forEach(function (x) {
      if (there[x.customer_id] && x.kind !== 'note' && (trim(x.note) || x.stage_before === x.stage_after)) add(x.date, x.customer_id);
    });
    (alsoToday || []).forEach(function (id) { add(todayIso, id); });
    return days;
  }

  var STUCK_DAYS = 14, REST_DAYS = 7;
  /** Is this stage close to a deal? Approved and Submission stages; if there are none, the last working stage. */
  function isClose(stage, settings) {
    var work = settings.stages.filter(function (x) { return !isFinalStage(x, settings); });
    var near = work.filter(function (x) { return /approved|submission/i.test(x); });
    return (near.length ? near : work.slice(-1)).indexOf(stage) !== -1;
  }
  /** { customer id: days in the same stage } for customers who are stuck: 14 days, or longer in a stage with its own longer wait. */
  function stuckDays(customers, followups, settings, todayIso) {
    var since = {}, out = {};
    (followups || []).forEach(function (x) {
      var d = String(x.date || '').slice(0, 10);
      if (x.stage_before !== x.stage_after && d > (since[x.customer_id] || '')) since[x.customer_id] = d;
    });
    (customers || []).forEach(function (c) {
      var from = since[c.id] || String(c.created_at || '').slice(0, 10);
      if (isFinalStage(c.stage, settings) || !isISODate(from)) return;
      var n = daysBetween(from, todayIso);
      if (n >= Math.max(STUCK_DAYS, stageDays(c.stage, settings) || 0)) out[c.id] = n;
    });
    return out;
  }
  /**
   * Up to max customers worth a call when nobody is due: close to a deal first, then stuck, then without a date.
   * Left out: no phone, contacted in the last 7 days, or already planned for today or the next working day.
   * Returns [{ customer, why: 'close' | 'stuck' | 'nodate', days }].
   */
  function worthACall(customers, followups, settings, todayIso, max) {
    var stuck = stuckDays(customers, followups, settings, todayIso), soon = followUpDate(todayIso, 1);
    var order = { close: 0, stuck: 1, nodate: 2 }, out = [];
    function lastSeen(c) { return c.last_contact_date || String(c.created_at || '').slice(0, 10); }
    (customers || []).forEach(function (c) {
      if (!c.phone || isFinalStage(c.stage, settings)) return;
      if (c.next_followup_date && c.next_followup_date <= soon) return;
      if (isISODate(lastSeen(c)) && daysBetween(lastSeen(c), todayIso) < REST_DAYS) return;
      var why = isClose(c.stage, settings) ? 'close' : stuck[c.id] ? 'stuck' : c.next_followup_date ? '' : 'nodate';
      if (why) out.push({ customer: c, why: why, days: stuck[c.id] || 0 });
    });
    out.sort(function (a, b) { return order[a.why] - order[b.why] || (lastSeen(a.customer) < lastSeen(b.customer) ? -1 : 1); });
    return out.slice(0, max);
  }
  /** The next day after today with follow-ups: { date, count }, or null. */
  function nextPlanned(customers, settings, todayIso) {
    var best = null;
    (customers || []).forEach(function (c) {
      var d = canContactAgain(c.stage, settings) ? c.contact_again_date : isFinalStage(c.stage, settings) ? '' : c.next_followup_date;
      if (!d || d <= todayIso) return;
      if (!best || d < best.date) best = { date: d, count: 1 };
      else if (d === best.date) best.count++;
    });
    return best;
  }
  /** Is this ISO birthday on the given ISO day? 29 Feb birthdays count on 28 Feb in non-leap years. */
  function birthdayOn(birthday, dayIso) {
    if (!isISODate(birthday) || !isISODate(dayIso)) return false;
    var md = birthday.slice(5), dmd = dayIso.slice(5);
    if (md === dmd) return true;
    if (md === '02-29' && dmd === '02-28') {
      var y = +dayIso.slice(0, 4);
      var leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      return !leap;
    }
    return false;
  }

  /**
   * Everything the Home screen shows.
   * due: active customers with next_followup_date <= today, most overdue first (overdue = days late),
   *      plus inactive customers whose contact_again_date has come (again: true).
   * noDate: active customers with no next follow-up date (they would otherwise be forgotten).
   * birthdaysToday / birthdaysTomorrow: any stage.
   * month: this calendar month's new leads, deals closed, total commission.
   */
  function dashboard(customers, deals, settings, todayIso) {
    var tomorrow = addDays(todayIso, 1), ym = todayIso.slice(0, 7);
    var due = [], noDate = [], bToday = [], bTomorrow = [], newLeads = 0;
    (customers || []).forEach(function (c) {
      var active = !isFinalStage(c.stage, settings);
      if (active) {
        if (!c.next_followup_date) noDate.push(c);
        else if (c.next_followup_date <= todayIso) due.push({ customer: c, overdue: daysBetween(c.next_followup_date, todayIso) });
      } else if (c.contact_again_date && c.contact_again_date <= todayIso && canContactAgain(c.stage, settings)) {
        due.push({ customer: c, overdue: daysBetween(c.contact_again_date, todayIso), again: true });
      }
      if (birthdayOn(c.birthday, todayIso)) bToday.push(c);
      else if (birthdayOn(c.birthday, tomorrow)) bTomorrow.push(c);
      if (String(c.created_at || '').slice(0, 7) === ym) newLeads++;
    });
    due.sort(function (a, b) { return b.overdue - a.overdue; });
    var dealsClosed = 0, commission = 0;
    (deals || []).forEach(function (d) {
      if (String(d.closed_date || '').slice(0, 7) !== ym) return;
      dealsClosed++;
      commission += Number(d.commission_amount) || 0;
    });
    return {
      due: due, noDate: noDate, birthdaysToday: bToday, birthdaysTomorrow: bTomorrow,
      month: { newLeads: newLeads, dealsClosed: dealsClosed, commission: Math.round(commission * 100) / 100 }
    };
  }

  /**
   * The morning email: who to follow up today, whose birthday it is, how many have no date.
   * Names, stage and lateness only: no phone or IC numbers. Returns { subject, text, html }, or null if there is nothing to say.
   */
  function dailyDigest(customers, settings, todayIso, appUrl) {
    var d = dashboard(customers, [], settings, todayIso), MAX = 30;
    if (!d.due.length && !d.birthdaysToday.length && !d.noDate.length) return null;
    function h(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function name(c) { var a = trim(c.nickname), b = trim(c.full_name); return a && b && a !== b ? a + ' (' + b + ')' : a || b; }
    var parts = [];
    function section(title, rows) {
      if (rows.length) parts.push({ title: title, rows: rows.slice(0, MAX).concat(rows.length > MAX ? ['and ' + (rows.length - MAX) + ' more'] : []) });
    }
    section('Follow up today (' + d.due.length + ')', d.due.map(function (x) {
      return name(x.customer) + ' - ' + x.customer.stage + (x.again ? ', contact again' : '') +
        (x.overdue > 0 ? ', ' + x.overdue + ' day' + (x.overdue > 1 ? 's' : '') + ' overdue' : '');
    }));
    section('Birthdays today', d.birthdaysToday.map(name));
    if (d.noDate.length) section('No follow-up date', [d.noDate.length + ' active customer' + (d.noDate.length > 1 ? 's have' : ' has') + ' no reminder. Open the app to set one.']);
    return {
      subject: 'LeadBook: ' + (d.due.length ? d.due.length + ' to follow up today' : d.birthdaysToday.length ? 'birthday today' : 'customers without a reminder'),
      text: parts.map(function (p) { return p.title + '\n' + p.rows.map(function (r) { return '- ' + r; }).join('\n'); }).join('\n\n') + '\n\nOpen LeadBook: ' + appUrl,
      html: '<div style="font:16px/1.5 Arial,sans-serif;color:#222;max-width:520px">' + parts.map(function (p) {
        return '<h3 style="margin:18px 0 6px;color:#7a5716">' + h(p.title) + '</h3><ul style="margin:0;padding-left:20px">' +
          p.rows.map(function (r) { return '<li>' + h(r) + '</li>'; }).join('') + '</ul>';
      }).join('') + '<p style="margin-top:22px"><a href="' + h(appUrl) + '" style="background:#111;color:#e0b968;padding:11px 18px;border-radius:8px;text-decoration:none">Open LeadBook</a></p></div>'
    };
  }

  // ---------------------------------------------------------------- templates
  /** Fills {nickname} {full_name} {missing_docs} {my_name} {company}. Unknown {tags} are left as typed. */
  function fillTemplate(body, c, settings) {
    c = c || {};
    var vars = {
      nickname: trim(c.nickname) || trim(c.full_name),
      full_name: trim(c.full_name) || trim(c.nickname),
      missing_docs: missingDocs(c, settings).map(function (d) { return '- ' + d; }).join('\n'),
      my_name: settings.profile_name || '',
      company: settings.company || ''
    };
    return String(body || '').replace(/\{(\w+)\}/g, function (m, k) { return k in vars ? vars[k] : m; });
  }

  /** The everyday lead source ("Normal Lead"): the one platforms belong to, else the first in the list. */
  function normalSource(settings) {
    var all = settings.lead_sources || [];
    return all.indexOf(settings.platform_for) !== -1 ? settings.platform_for : (all[0] || 'Normal Lead');
  }

  /**
   * Upgrade from before v2.3, when "Referral" was a lead source of its own (settings.referral_source).
   * Now any lead source can have a referrer. Returns null when there is nothing to upgrade, else
   * { settings: upgraded copy, from: old source name ('' if none was set), to: source those customers move to }.
   */
  function dropReferralSource(settings) {
    if (!settings || !('referral_source' in settings)) return null;
    var s = parseJSON(JSON.stringify(settings), {});
    var from = trim(s.referral_source);
    delete s.referral_source;
    if (!from) return { settings: s, from: '', to: '' };
    if (s.platform_for === from) s.platform_for = '';
    s.lead_sources = (s.lead_sources || []).filter(function (x) { return x !== from; });
    if (!s.lead_sources.length) s.lead_sources = ['Normal Lead'];
    Object.keys(s.lead_source_keywords || {}).forEach(function (k) {
      if (s.lead_source_keywords[k] === from) delete s.lead_source_keywords[k];
    });
    return { settings: s, from: from, to: normalSource(s) };
  }

  /**
   * Text for "Copy summary". Business income types start with the *company name* and leave out the IC.
   * Source: a Normal Lead that somebody referred is shown as Referral. Remarks is left empty to fill in.
   */
  function summaryText(c, settings) {
    var sme = hasCompany(c, settings), out = [], company = trim(c.company_name), phone = String(c.phone || '');
    var referred = !!(trim(c.referrer_id) || trim(c.referrer_name));
    if (sme && company) out.push('*' + company + '*');
    out.push('NAME : ' + (trim(c.full_name) || trim(c.nickname)));
    out.push('PHONE NUMBER : ' + (/^60\d+$/.test(phone) ? '0' + phone.slice(2) : formatPhone(phone)));
    if (!sme) out.push('IC : ' + trim(c.ic_number));
    out.push('SOURCE : ' + (referred && (!c.lead_source || c.lead_source === normalSource(settings)) ? 'Referral' : c.lead_source || ''));
    out.push('REMARKS : ');
    return out.join('\n');
  }

  /** Clean WhatsApp group invite link; '' when blank, null when it is something else. */
  function groupLink(v) {
    v = trim(v);
    if (!v) return '';
    var m = v.match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,40})\/?(?:[?#]\S*)?$/i);
    return m ? 'https://chat.whatsapp.com/' + m[1] : null;
  }
  /** The group this customer's summary goes to, or ''. */
  function summaryGroup(c, settings) {
    return groupLink(hasCompany(c, settings) ? settings.summary_group_sme : settings.summary_group_other) || '';
  }

  /** wa.me link. phone must already be 60XXXXXXXXX / 65XXXXXXXX, or a username (wa.me/username). */
  function waLink(phone, text) {
    return 'https://wa.me/' + phone + (text ? '?text=' + encodeURIComponent(text) : '');
  }

  /** RM1,234 or RM1,234.50 (no toLocaleString: it differs between browsers and Apps Script). */
  function fmtRM(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100, neg = v < 0;
    v = Math.abs(v);
    var whole = Math.floor(v), cents = Math.round((v - whole) * 100);
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + 'RM' + s + (cents ? '.' + (cents < 10 ? '0' : '') + cents : '');
  }

  /** Short amount for charts: RM950, RM27.5k, RM1.2M. */
  function fmtShort(n) {
    var v = Number(n) || 0, a = Math.abs(v), s;
    if (a < 999.5) s = String(Math.round(a));
    else if (a < 999950) s = String(Math.round(a / 100) / 10) + 'k';
    else s = String(Math.round(a / 10000) / 100) + 'M';
    return (v < 0 && s !== '0' ? '-' : '') + 'RM' + s;
  }

  // ---------------------------------------------------------------- commission
  function money(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function rate(n) { return Math.round((Number(n) || 0) * 1e10) / 1e10; } // kills float noise like 0.07000000000000002
  function pct(r) { return (Math.round(r * 10000) / 100) + '%'; }
  function num(v) { return v === '' || v == null || isNaN(Number(v)) ? null : Number(v); }

  /** Only Personal Loan and SME deals (and any product paid in tiers) need the loan amount. */
  function needsLoan(product, settings) {
    var cfg = ((settings && settings.commission) || {})[product] || {};
    return cfg.mode === 'tiered' || product === 'PL' || product === 'SME';
  }
  /** The sales amount typed in for a deal: a number above 0, or null. */
  function salesAmount(v) { var n = num(v); return n > 0 ? money(n) : null; }

  /**
   * Commission for one closed deal.
   * input: { loan_amount, total_rate, base_rate, costing_rate, fee_amount, commission_amount } (rates as decimals, 0.08 = 8%)
   * Modes (settings.commission[product].mode):
   *   tiered — commission = L x base x base_payout + sum over tiers of L x tier x payout.
   *            Markup above base fills tiers in order (width null = no limit).
   *            Costing is taken from the tiers in costing_order (highest_tier_first | lowest_tier_first).
   *   fixed  — commission = amount; fee typed in (or L x total_rate).
   *   manual — fee and commission typed in.
   * Returns { ok, error?, warnings, mode, fee, commission, total_rate, base_rate, costing_rate, breakdown: { lines } }.
   */
  function calcCommission(product, input, settings) {
    input = input || {};
    var cfg = ((settings && settings.commission) || {})[product];
    var warnings = [];
    function bad(msg) { return { ok: false, error: msg, warnings: warnings }; }
    if (!product) return bad('Please choose a product.');
    if (!cfg) return bad('No commission rule for product "' + product + '". Add one in Settings.');
    var Lamt = num(input.loan_amount);
    if (needsLoan(product, settings) && !(Lamt > 0)) return bad('Please enter the loan amount.');
    var total = num(input.total_rate);

    if (cfg.mode === 'manual') {
      var fee = num(input.fee_amount), com = num(input.commission_amount);
      if (fee === null || fee < 0) return bad('Please enter the fee amount.');
      if (com === null || com < 0) return bad('Please enter your commission amount.');
      return {
        ok: true, mode: 'manual', warnings: warnings, fee: money(fee), commission: money(com),
        total_rate: total, base_rate: null, costing_rate: null,
        breakdown: { mode: 'manual', lines: [{ label: 'Entered manually', commission: money(com) }] }
      };
    }

    if (cfg.mode === 'fixed') {
      if (total !== null && total < 0) return bad('Total rate cannot be negative.');
      var amt = money(cfg.amount), feeIn = num(input.fee_amount);
      if (feeIn !== null && feeIn < 0) return bad('Fee cannot be negative.');
      return {
        ok: true, mode: 'fixed', warnings: warnings, fee: feeIn || (total === null ? 0 : money(Lamt * total)), commission: amt,
        total_rate: total, base_rate: null, costing_rate: null,
        breakdown: { mode: 'fixed', lines: [{ label: 'Fixed commission for ' + product, commission: amt }] }
      };
    }

    if (cfg.mode !== 'tiered') return bad('Unknown commission mode "' + cfg.mode + '" for ' + product + '.');
    if (total === null) return bad('Please enter the total rate.');
    if (total < 0) return bad('Total rate cannot be negative.');
    if (cfg.max_total_rate != null && rate(total) > rate(cfg.max_total_rate)) {
      return bad('Total rate for ' + product + ' cannot be above ' + pct(cfg.max_total_rate) + '.');
    }
    var base = cfg.base_rate_editable && num(input.base_rate) !== null ? num(input.base_rate) : Number(cfg.base_rate) || 0;
    var costing = num(input.costing_rate) || 0;
    if (base < 0 || costing < 0) return bad('Rates cannot be negative.');

    // 1. fill the tiers with the markup above base
    var markup = Math.max(rate(total - base), 0), left = markup;
    var tiers = (cfg.tiers || []).map(function (tr) {
      var w = tr.width == null ? Infinity : Number(tr.width);
      var take = rate(Math.min(left, w));
      left = rate(left - take);
      return { raw: take, rate: take, payout: Number(tr.payout) || 0 };
    });
    // 2. take costing out of the tiers
    var order = tiers.map(function (x, i) { return i; });
    if (cfg.costing_order !== 'lowest_tier_first') order.reverse();
    var c = costing;
    order.forEach(function (i) {
      var cut = Math.min(c, tiers[i].rate);
      tiers[i].rate = rate(tiers[i].rate - cut);
      c = rate(c - cut);
    });
    if (c > 0) warnings.push('Costing (' + pct(costing) + ') is more than the markup (' + pct(markup) + '). Only the base commission is paid.');

    var lines = [{
      label: 'Base ' + pct(base) + ' x ' + pct(cfg.base_payout),
      amount: money(Lamt * base), commission: money(Lamt * base * cfg.base_payout)
    }];
    tiers.forEach(function (tr, i) {
      if (!tr.raw && !tr.rate) return;
      lines.push({
        label: (tiers.length > 1 ? 'Tier ' + (i + 1) + ' markup ' : 'Markup ') + pct(tr.rate) +
          (tr.rate !== tr.raw ? ' (' + pct(tr.raw) + ' less costing)' : '') + ' x ' + pct(tr.payout),
        amount: money(Lamt * tr.rate), commission: money(Lamt * tr.rate * tr.payout)
      });
    });
    var commission = money(lines.reduce(function (a, l) { return a + l.commission; }, 0));
    return {
      ok: true, mode: 'tiered', warnings: warnings, fee: money(Lamt * total), commission: commission,
      total_rate: total, base_rate: base, costing_rate: costing,
      breakdown: { mode: 'tiered', markup: markup, lines: lines }
    };
  }

  // ---------------------------------------------------------------- stats
  /** Label used to group by where the customer came from. */
  function sourceKey(c, settings) {
    if (!c || !c.lead_source) return 'Unknown';
    return c.lead_source === settings.platform_for && c.platform ? c.lead_source + ' · ' + c.platform : c.lead_source;
  }

  /**
   * What each lead source earns per lead. Looks at the customers added from month fromYm to toYm (both 'YYYY-MM', included)
   * and at every deal those same customers closed, whenever that was: leads often close months later.
   * Returns [{ key, leads, closed, commission, perLead }], best first.
   */
  function leadValue(customers, deals, settings, fromYm, toYm) {
    var map = {}, src = {}, won = {};
    (customers || []).forEach(function (c) {
      var ym = String(c.created_at || '').slice(0, 7);
      if (ym.length !== 7 || ym < fromYm || ym > toYm) return;
      var k = src[c.id] = sourceKey(c, settings);
      (map[k] || (map[k] = { key: k, leads: 0, closed: 0, commission: 0, perLead: 0 })).leads++;
    });
    (deals || []).forEach(function (d) {
      var b = map[src[d.customer_id]];
      if (!b) return;
      if (!won[d.customer_id]) { won[d.customer_id] = true; b.closed++; }
      b.commission += Number(d.commission_amount) || 0;
    });
    return Object.keys(map).map(function (k) {
      var b = map[k];
      b.commission = money(b.commission);
      b.perLead = money(b.commission / b.leads);
      return b;
    }).sort(function (a, b) { return b.perLead - a.perLead || b.leads - a.leads; });
  }

  /**
   * Who sends you customers. Same people as leadValue: customers added from month fromYm to toYm, and every deal they closed since.
   * A referrer is a customer (referrer_id) or just a name. Customers without a referrer are left out.
   * Returns [{ key, id, name, closed, sales, people: [{ id, closed, sales, unfilled }] }], most sales first; people: closed first.
   * unfilled = a closed deal without a sales amount, so the total is too low.
   */
  function referrers(customers, deals, fromYm, toYm) {
    var map = {}, byId = {}, won = {};
    (customers || []).forEach(function (c) { byId[c.id] = c; });
    (deals || []).forEach(function (d) {
      var w = won[d.customer_id] || (won[d.customer_id] = { sales: 0, unfilled: false }), n = salesAmount(d.sales_amount);
      if (n === null) w.unfilled = true; else w.sales += n;
    });
    (customers || []).forEach(function (c) {
      var ym = String(c.created_at || '').slice(0, 7), ref = byId[c.referrer_id], name = ref ? trim(ref.full_name) || trim(ref.nickname) : trim(c.referrer_name);
      if (!name || ym.length !== 7 || ym < fromYm || ym > toYm) return;
      var k = ref ? 'id:' + ref.id : 'name:' + name.toLowerCase().replace(/\s+/g, ' '), w = won[c.id];
      var r = map[k] || (map[k] = { key: k, id: ref ? ref.id : '', name: name, closed: 0, sales: 0, people: [] });
      r.people.push({ id: c.id, closed: !!w, sales: w ? money(w.sales) : 0, unfilled: !!w && w.unfilled });
      if (w) { r.closed++; r.sales = money(r.sales + w.sales); }
    });
    return Object.keys(map).map(function (k) {
      map[k].people.sort(function (a, b) { return b.closed - a.closed || b.sales - a.sales; });
      return map[k];
    }).sort(function (a, b) { return b.sales - a.sales || b.closed - a.closed || b.people.length - a.people.length || (a.name < b.name ? -1 : 1); });
  }

  /** The last n months, oldest first: [{ month: 'YYYY-MM', sales, commission }] */
  function monthTotals(deals, todayIso, n) {
    var out = [], first = todayIso.slice(0, 8) + '01';
    for (var i = n - 1; i >= 0; i--) out.push({ month: addMonths(first, -i).slice(0, 7), sales: 0, commission: 0 });
    (deals || []).forEach(function (d) {
      out.forEach(function (m) {
        if (String(d.closed_date || '').slice(0, 7) !== m.month) return;
        m.sales += Number(d.sales_amount) || 0;
        m.commission += Number(d.commission_amount) || 0;
      });
    });
    out.forEach(function (m) { m.sales = money(m.sales); m.commission = money(m.commission); });
    return out;
  }
  /**
   * period: { type: 'month', value: 'YYYY-MM' } | { type: 'year', value: 'YYYY' }
   * Returns totals, byProduct, bySource (deals + new leads per source; most sales first), list (newest first).
   * noSales = deals without a sales amount (closed before it was asked for).
   */
  function stats(deals, customers, settings, period) {
    var prefix = String(period && period.value || '');
    var inPeriod = function (d) { return String(d || '').slice(0, prefix.length) === prefix; };
    var byCust = {};
    (customers || []).forEach(function (c) { byCust[c.id] = c; });
    var list = (deals || []).filter(function (d) { return inPeriod(d.closed_date); })
      .sort(function (a, b) { return a.closed_date < b.closed_date ? 1 : a.closed_date > b.closed_date ? -1 : 0; });

    var totals = { deals: 0, noSales: 0, sales: 0, loan: 0, fee: 0, commission: 0 }, prod = {}, src = {};
    function bucket(map, key) { return map[key] || (map[key] = { key: key, deals: 0, sales: 0, loan: 0, fee: 0, commission: 0, leads: 0 }); }
    list.forEach(function (d) {
      if (salesAmount(d.sales_amount) === null) totals.noSales++;
      var amt = { sales: Number(d.sales_amount) || 0, loan: Number(d.loan_amount) || 0, fee: Number(d.fee_amount) || 0, commission: Number(d.commission_amount) || 0 };
      [totals, bucket(prod, d.product || 'Unknown'), bucket(src, sourceKey(byCust[d.customer_id], settings))].forEach(function (b) {
        b.deals++; b.sales += amt.sales; b.loan += amt.loan; b.fee += amt.fee; b.commission += amt.commission;
      });
    });
    (customers || []).forEach(function (c) { if (inPeriod(c.created_at)) bucket(src, sourceKey(c, settings)).leads++; });

    function finish(map) {
      return Object.keys(map).map(function (k) {
        var b = map[k];
        b.sales = money(b.sales); b.loan = money(b.loan); b.fee = money(b.fee); b.commission = money(b.commission);
        return b;
      }).sort(function (a, b) { return b.sales - a.sales || b.commission - a.commission || b.deals - a.deals || b.leads - a.leads; });
    }
    totals.sales = money(totals.sales); totals.loan = money(totals.loan); totals.fee = money(totals.fee); totals.commission = money(totals.commission);
    return { totals: totals, byProduct: finish(prod), bySource: finish(src), list: list };
  }

  // ---------------------------------------------------------------- CSV import (Google Contacts)
  /** RFC 4180 CSV -> array of rows. Handles quotes, "" escapes, commas/new lines inside quotes, BOM, CRLF. */
  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x !== ''; }); });
  }

  /**
   * Reads a Google Contacts CSV (old or new export format).
   * Keeps contacts whose name starts with prefix (case-insensitive; '' = everyone) and strips it.
   * existingPhones: phones (60...) already in the CRM.
   * Returns { items: [{ full_name, nickname, phone }], skipped: [{ name, reason }], total, noPrefix, error? }
   */
  function contactsFromCSV(text, prefix, existingPhones) {
    var rows = parseCSV(text);
    var out = { items: [], skipped: [], total: 0, noPrefix: 0 };
    if (rows.length < 2) { out.error = 'The file is empty.'; return out; }
    var h = rows[0].map(function (x) { return trim(x).toLowerCase(); });
    function col(names) { for (var i = 0; i < names.length; i++) { var k = h.indexOf(names[i]); if (k !== -1) return k; } return -1; }
    var cName = col(['name']), cFirst = col(['first name', 'given name']), cMid = col(['middle name', 'additional name']),
      cLast = col(['last name', 'family name']), cNick = col(['nickname']), cFile = col(['file as']);
    var phoneCols = [];
    h.forEach(function (x, i) {
      var m = x.match(/^phone (\d+) - value$/);
      if (m) phoneCols.push({ value: i, label: col(['phone ' + m[1] + ' - label', 'phone ' + m[1] + ' - type']) });
    });
    if ((cName === -1 && cFirst === -1 && cLast === -1) || !phoneCols.length) {
      out.error = 'This does not look like a Google Contacts CSV (no name or phone columns).';
      return out;
    }
    var pre = trim(prefix).toLowerCase(), seen = {};
    (existingPhones || []).forEach(function (p) { seen[p] = 'crm'; });

    rows.slice(1).forEach(function (r) {
      var get = function (i) { return i === -1 ? '' : trim(r[i]); };
      var name = get(cName) || [get(cFirst), get(cMid), get(cLast)].filter(Boolean).join(' ') || get(cFile);
      if (!name) return;
      out.total++;
      if (pre && name.toLowerCase().indexOf(pre) !== 0) { out.noPrefix++; return; }
      var clean = trim(name.slice(pre.length).replace(/^[\s\-_:.|,]+/, ''));
      if (!clean) { out.skipped.push({ name: name, reason: 'No name after the prefix' }); return; }

      // mobile numbers first, then the rest; a cell can hold several numbers separated by ":::"
      var nums = [];
      phoneCols.forEach(function (pc) {
        var isMobile = /mobile|cell|hp/i.test(get(pc.label));
        get(pc.value).split(':::').forEach(function (v) {
          var p = normalizePhone(v);
          if (p) nums.push({ p: p, rank: isMobile || /^601/.test(p) ? 0 : 1 });
        });
      });
      nums.sort(function (a, b) { return a.rank - b.rank; });
      if (!nums.length) { out.skipped.push({ name: clean, reason: 'No valid Malaysian or Singapore phone' }); return; }
      var phone = nums[0].p;
      if (seen[phone]) {
        out.skipped.push({ name: clean, reason: seen[phone] === 'crm' ? 'Already in your CRM' : 'Duplicate in this file' });
        return;
      }
      seen[phone] = 'file';
      out.items.push({ full_name: clean, nickname: get(cNick), phone: phone });
    });
    return out;
  }

  // ---------------------------------------------------------------- tools: loan arrears checker
  // Same maths as YS Studio's loan-arrears.js. Change both together.
  function ymd(iso) { return { y: +iso.slice(0, 4), m: +iso.slice(5, 7) - 1, d: +iso.slice(8, 10) }; }
  /** Full months from a to b. A 31st start counts as reached on the last day of a shorter month. */
  function monthsBetween(fromIso, toIso) {
    var a = ymd(fromIso), b = ymd(toIso);
    var n = (b.y - a.y) * 12 + b.m - a.m, last = new Date(Date.UTC(b.y, b.m + 1, 0)).getUTCDate();
    return b.d < Math.min(a.d, last) ? n - 1 : n;
  }
  function instalment(loan, r, n) { return r ? (loan * r) / (1 - Math.pow(1 + r, -n)) : loan / n; }
  /** Monthly effective rate that gives this instalment. */
  function solveRate(loan, pay, n) {
    var lo = 0, hi = 1;
    for (var i = 0; i < 100; i++) { var mid = (lo + hi) / 2; if (instalment(loan, mid, n) > pay) hi = mid; else lo = mid; }
    return (lo + hi) / 2;
  }
  /**
   * Compares the CCRIS balance with the balance if every instalment had been paid on time.
   * in: { loan, years, pay (or null), rate (% a year, or null), type 'flat'|'reducing', moratorium (months), start, report (ISO), ccris }
   * Returns { ok: false, error } or { ok: true, ... }. behind = instalments behind (negative = ahead).
   */
  function calcArrears(q) {
    function fail(m) { return { ok: false, error: m }; }
    var loan = q.loan, n = Math.round(q.years * 12), mor = q.moratorium || 0, flat = q.type !== 'reducing';
    var hasPay = q.pay != null, hasRate = q.rate != null;
    if (!(loan > 0)) return fail('Enter the loan amount.');
    if (!(n > 0 && n <= 600)) return fail('Enter the tenure (50 years at most).');
    if (!hasPay && !hasRate) return fail('Enter the monthly payment or the interest rate.');
    if (hasPay && !(q.pay > 0)) return fail('The monthly payment must be more than 0.');
    if (hasRate && !(q.rate >= 0 && q.rate <= 100)) return fail('The interest rate must be from 0 to 100.');
    if (!(mor >= 0) || mor !== Math.floor(mor)) return fail('Moratorium must be a whole number of months.');
    if (!isISODate(q.start)) return fail('Enter the loan start date.');
    if (!isISODate(q.report)) return fail('Enter the CCRIS report date.');
    if (q.ccris == null || !(q.ccris >= 0)) return fail('Enter the CCRIS balance.');
    var elapsed = monthsBetween(q.start, q.report);
    if (elapsed < 0) return fail('The CCRIS report date cannot be before the loan start date.');

    var byRate = !hasRate ? null : flat ? (loan * (1 + (q.rate / 100) * (n / 12))) / n : instalment(loan, q.rate / 1200, n);
    var p = hasPay ? q.pay : byRate;
    if (p * n < loan - n * 0.01) return fail('The monthly payment is too low: the full tenure would not even repay the loan amount.');
    // reducing with a rate: use it. Otherwise work it out from the instalment.
    var r = !flat && hasRate ? q.rate / 1200 : solveRate(loan, p, n);

    var rows = [], bal = loan, total = 0, i;
    for (i = 0; i < n; i++) {
      var interest = bal * r, paid = Math.min(p, bal + interest);
      bal = Math.max(0, bal + interest - paid);
      total += paid;
      rows.push({ paid: paid, interest: interest, principal: paid - interest, balance: bal });
    }
    var due = Math.min(n, Math.max(0, elapsed - mor));
    var expected = due ? rows[due - 1].balance : loan, diff = q.ccris - expected;
    var s = ymd(q.start);
    function month(k) { return { y: s.y + Math.floor((s.m + k) / 12), m: (s.m + k) % 12 }; }
    var yearly = [];
    for (i = 0; i < n; i += 12) {
      var part = rows.slice(i, i + 12), y = { paid: 0, interest: 0, principal: 0 };
      part.forEach(function (x) { y.paid += x.paid; y.interest += x.interest; y.principal += x.principal; });
      y.year = i / 12 + 1;
      y.from = month(mor + i + 1);
      y.to = month(mor + i + part.length);
      y.balance = part[part.length - 1].balance;
      y.current = due < n && due >= i && due < i + 12;
      yearly.push(y);
    }
    var left = rows[n - 1].balance;
    return {
      ok: true, n: n, due: due, expected: expected, diff: diff, yearly: yearly, payment: p, behind: diff / p,
      effective: r * 1200, flat: ((p * n - loan) / loan / (n / 12)) * 100, interest: total - loan,
      behindGross: (q.ccris - (n - due) * p) / p,        // if the CCRIS balance already includes future interest
      mismatch: hasPay && byRate != null && Math.abs(p - byRate) / byRate > 0.01 ? byRate : null,
      unpaid: left > p * 0.05 ? left : 0
    };
  }

  // ---------------------------------------------------------------- settings validation
  /**
   * Cleans and checks a full settings object before it is saved.
   * Returns { ok, errors: [...], settings } (settings is the cleaned copy).
   */
  function normalizeSettings(input) {
    var s = parseJSON(JSON.stringify(input || {}), {});
    var old = dropReferralSource(s);
    if (old) s = old.settings;
    var errors = [];
    function list(key, label, required) {
      var seen = {}, outL = [];
      (Array.isArray(s[key]) ? s[key] : []).forEach(function (v) {
        v = trim(v);
        if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = 1; outL.push(v); }
      });
      if (required && !outL.length) errors.push(label + ': add at least one.');
      s[key] = outL;
      return outL;
    }
    function keywords(key, label, values) {
      var outK = {};
      Object.keys(s[key] || {}).forEach(function (k) {
        var kk = trim(k).toLowerCase(), v = trim(s[key][k]);
        if (!kk) return;
        if (values.indexOf(v) === -1) errors.push(label + ' keyword "' + kk + '" points to "' + v + '", which is not in the list.');
        else outK[kk] = v;
      });
      s[key] = outK;
    }
    function intIn(key, label, lo, hi) {
      var n = Number(s[key]);
      if (!(n === Math.floor(n) && n >= lo && n <= hi)) errors.push(label + ' must be a whole number of days from ' + lo + ' to ' + hi + '.');
      else s[key] = n;
    }
    function frac(v) { return typeof v === 'number' && v >= 0 && v <= 1; }

    s.profile_name = trim(s.profile_name);
    s.company = trim(s.company);
    if (!s.profile_name) errors.push('Your name is required.');

    var products = list('products', 'Products', true);
    keywords('product_keywords', 'Product', products);
    var leadSources = list('lead_sources', 'Lead sources', true);
    keywords('lead_source_keywords', 'Lead source', leadSources);
    var platforms = list('platforms', 'Platforms', false);
    keywords('platform_keywords', 'Platform', platforms);
    s.platform_for = trim(s.platform_for);
    if (s.platform_for && leadSources.indexOf(s.platform_for) === -1) errors.push('"Platform is for" must be one of the lead sources.');
    var incomes = list('income_types', 'Income types', true);
    s.company_income_types = (Array.isArray(s.company_income_types) ? s.company_income_types : []).map(trim).filter(Boolean);
    s.company_income_types.forEach(function (x) {
      if (incomes.indexOf(x) === -1) errors.push('"' + x + '" (has company name) is not in the income type list.');
    });
    var stages = list('stages', 'Stages', true);

    s.final_stages = (Array.isArray(s.final_stages) ? s.final_stages : []).map(trim).filter(Boolean);
    s.final_stages.forEach(function (x) { if (stages.indexOf(x) === -1) errors.push('Final stage "' + x + '" is not in the stage list.'); });
    s.closed_stage = trim(s.closed_stage);
    if (stages.indexOf(s.closed_stage) === -1) errors.push('Closed stage "' + s.closed_stage + '" is not in the stage list.');
    else if (s.final_stages.indexOf(s.closed_stage) === -1) s.final_stages.push(s.closed_stage);
    if (stages.length && s.final_stages.length >= stages.length) errors.push('At least one stage must not be final.');
    s.final_stages = stages.filter(function (x) { return s.final_stages.indexOf(x) !== -1; }); // keep stage order
    // the Unsuccessful group: any stage except the first and Closed; renamed or removed stages drop out
    var unsucc = Array.isArray(s.unsuccessful_stages) ? s.unsuccessful_stages.map(trim) : [];
    s.unsuccessful_stages = stages.filter(function (x, i) { return i > 0 && x !== s.closed_stage && unsucc.indexOf(x) !== -1; });

    var docs = {};
    incomes.forEach(function (it) {
      var l = (s.doc_checklists || {})[it];
      docs[it] = (Array.isArray(l) ? l : []).map(trim).filter(Boolean);
    });
    s.doc_checklists = docs;
    s.sg_checklist = sgChecklist(s).map(trim).filter(Boolean);

    intIn('first_followup_days', 'First follow-up', 0, 365);
    intIn('default_next_days', 'Default next follow-up', 1, 365);
    var ownDays = {};
    stages.forEach(function (x) { // renamed or removed stages drop out
      var v = (s.stage_next_days || {})[x], n = Number(v);
      if (v == null) return;
      if (!(n === Math.floor(n) && n >= 0 && n <= 365)) errors.push('Next follow-up for "' + x + '" must be a whole number of days from 1 to 365, or empty.');
      else ownDays[x] = n;
    });
    s.stage_next_days = ownDays;
    [['summary_group_sme', 'SME group'], ['summary_group_other', 'Other customers group']].forEach(function (x) {
      var link = groupLink(s[x[0]]);
      if (link == null) errors.push(x[1] + ': paste a WhatsApp group invite link (https://chat.whatsapp.com/...).');
      else s[x[0]] = link;
    });
    var bot = botLink(s.lead_bot);
    if (bot == null) errors.push('Telegram bot: use its name (@SomeBot) or a link to it.');
    else s.lead_bot = bot;
    s.csv_prefix = trim(s.csv_prefix);

    var com = {};
    products.forEach(function (p) {
      var c = (s.commission || {})[p] || { mode: 'manual' };
      var bad = function (msg) { errors.push('Commission ' + p + ': ' + msg); };
      if (c.mode === 'manual') com[p] = { mode: 'manual' };
      else if (c.mode === 'fixed') {
        if (!(typeof c.amount === 'number' && c.amount >= 0)) bad('enter the fixed amount.');
        com[p] = { mode: 'fixed', amount: c.amount };
      } else if (c.mode === 'tiered') {
        if (!frac(c.base_rate)) bad('base rate must be 0-100%.');
        if (!frac(c.base_payout)) bad('base payout must be 0-100%.');
        if (c.max_total_rate != null && !frac(c.max_total_rate)) bad('max total rate must be 0-100% or empty.');
        var tiers = Array.isArray(c.tiers) ? c.tiers : [];
        if (!tiers.length) bad('add at least one tier.');
        tiers.forEach(function (tr, i) {
          if (tr.width == null && i !== tiers.length - 1) bad('only the last tier can have no limit.');
          if (tr.width != null && !(typeof tr.width === 'number' && tr.width > 0 && tr.width <= 1)) bad('tier ' + (i + 1) + ' width must be above 0%.');
          if (!frac(tr.payout)) bad('tier ' + (i + 1) + ' payout must be 0-100%.');
        });
        com[p] = {
          mode: 'tiered', base_rate: c.base_rate, base_rate_editable: !!c.base_rate_editable, base_payout: c.base_payout,
          max_total_rate: c.max_total_rate == null ? null : c.max_total_rate,
          tiers: tiers.map(function (tr) { return { width: tr.width == null ? null : tr.width, payout: tr.payout }; }),
          costing_order: c.costing_order === 'lowest_tier_first' ? 'lowest_tier_first' : 'highest_tier_first'
        };
      } else bad('unknown mode "' + c.mode + '".');
    });
    s.commission = com;
    return { ok: !errors.length, errors: errors, settings: s };
  }

  return {
    defaultSettings: defaultSettings,
    parseCSV: parseCSV,
    contactsFromCSV: contactsFromCSV,
    normalizeSettings: normalizeSettings,
    needsLoan: needsLoan, salesAmount: salesAmount, calcCommission: calcCommission,
    sourceKey: sourceKey,
    stats: stats,
    money: money,
    birthdayOn: birthdayOn,
    dashboard: dashboard,
    weekPlan: weekPlan,
    followedUp: followedUp,
    isClose: isClose,
    stuckDays: stuckDays,
    worthACall: worthACall,
    nextPlanned: nextPlanned,
    monthTotals: monthTotals,
    leadValue: leadValue,
    referrers: referrers,
    fillTemplate: fillTemplate,
    waLink: waLink,
    fmtRM: fmtRM,
    fmtShort: fmtShort,
    cleanPlatform: cleanPlatform,
    parseJSON: parseJSON,
    isISODate: isISODate,
    addDays: addDays,
    workday: workday,
    followUpDate: followUpDate,
    daysBetween: daysBetween,
    fmtDMY: fmtDMY,
    monthsBetween: monthsBetween,
    calcArrears: calcArrears,
    normalSource: normalSource,
    dropReferralSource: dropReferralSource,
    normalizePhone: normalizePhone,
    normalizeUsername: normalizeUsername,
    normalizeContact: normalizeContact,
    isUsername: isUsername,
    canCall: canCall,
    formatPhone: formatPhone,
    parseIC: parseIC,
    ageText: ageText,
    summaryText: summaryText,
    groupLink: groupLink,
    summaryGroup: summaryGroup,
    parseQuickAdd: parseQuickAdd,
    isFinalStage: isFinalStage,
    isUnsuccessful: isUnsuccessful,
    canContactAgain: canContactAgain,
    checkBackDate: checkBackDate,
    canChangeNote: canChangeNote,
    stageDays: stageDays,
    nextDays: nextDays,
    addMonths: addMonths,
    dailyDigest: dailyDigest,
    addUnsuccessfulGroup: addUnsuccessfulGroup,
    missingInfo: missingInfo,
    normalizeLeadCode: normalizeLeadCode,
    marketingSource: marketingSource,
    botLink: botLink,
    botUrl: botUrl,
    parseLeadMessage: parseLeadMessage,
    docsApply: docsApply,
    SG_KEY: SG_KEY,
    sgChecklist: sgChecklist,
    canWorkInSg: canWorkInSg,
    worksInSg: worksInSg,
    docChecklist: docChecklist,
    docLabels: docLabels,
    hasCompany: hasCompany
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
