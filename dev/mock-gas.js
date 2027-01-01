// Fake google.script.run for local preview. Mirrors the server rules loosely.
// Data lives in localStorage key "crm_mock" so it survives reloads.
(function () {
  var KEY = 'crm_mock';
  var db = JSON.parse(localStorage.getItem(KEY) || 'null') || { setupDone: false, settings: null, customers: [], templates: [] };
  db.followups = db.followups || []; db.deals = db.deals || [];
  function stamp() { return today() + ' ' + new Date().toTimeString().slice(0, 8); }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()); }
  function id() { return Math.random().toString(36).slice(2, 14); }

  var api = {
    getBootstrap: function () {
      if (!db.setupDone) return { setupDone: false };
      var up = Logic.dropReferralSource(db.settings);
      if (up) {
        db.settings = up.settings;
        db.customers.forEach(function (c) { if (up.from && c.lead_source === up.from) c.lead_source = up.to; });
        save();
      }
      Object.assign(db.settings, Logic.addUnsuccessfulGroup(db.settings) || {});
      db.settings = Object.assign(Logic.defaultSettings(), db.settings);
      if (!db.templates.length) db.templates = [
        { id: id(), name: 'Follow-up', body: 'Hi {nickname}, this is {my_name} from {company}. Just checking in on your financing enquiry.' },
        { id: id(), name: 'Document request', body: 'Hi {nickname}, to move your application forward I still need these documents:\n{missing_docs}\n\nThank you!\n{my_name}, {company}' },
        { id: id(), name: 'Birthday greeting', body: 'Happy birthday, {nickname}! 🎂 {my_name}' }];
      return { setupDone: true, today: today(), settings: db.settings, customers: db.customers, templates: db.templates, followups: db.followups, deals: db.deals,
        backup: { on: false, last: '', customers: 0, kept: 0, folder: '', sheet: 'https://docs.google.com/spreadsheets/' } };
    },
    runSetup: function (p) {
      db.settings = Object.assign(Logic.defaultSettings(), p);
      db.setupDone = true; save();
      return api.getBootstrap();
    },
    saveCustomer: function (input) {
      var s = db.settings, isNew = !input.id;
      var ex = db.customers.filter(function (x) { return x.id === input.id; })[0];
      var c = Object.assign({}, ex || {}, input), warnings = [], fu = null;
      if (c.phone) {
        var p = Logic.normalizeContact(c.phone);
        if (!p) return { ok: false, error: 'Phone number or WhatsApp username looks invalid: ' + c.phone };
        c.phone = p;
        var dup = db.customers.filter(function (x) { return x.phone === p && x.id !== c.id; })[0];
        if (dup) return { ok: false, error: 'Customer already exists', duplicateId: dup.id };
      }
      var ic = Logic.parseIC(c.ic_number, today());
      c.ic_number = ic.ic; c.birthday = ic.birthday;
      c.lead_code = Logic.normalizeLeadCode(c.lead_code);
      c.platform = Logic.cleanPlatform(c, s);
      if (!c.lead_source) { c.referrer_id = ''; c.referrer_name = ''; }
      if (isNew) { c.id = id(); c.created_at = today() + ' 00:00:00'; c.stage = s.stages[0]; c.docs_status = '{}'; c.last_contact_date = ''; }
      if (!ex || c.next_followup_date !== ex.next_followup_date) c.next_followup_date = Logic.workday(c.next_followup_date);
      if (Logic.isFinalStage(c.stage, s)) c.next_followup_date = '';
      else if (ex && !c.next_followup_date && Logic.isFinalStage(ex.stage, s)) { c.next_followup_date = Logic.followUpDate(today(), Logic.nextDays(c.stage, s)); warnings.push('Next follow-up set to ' + Logic.fmtDMY(c.next_followup_date) + '.'); }
      if (!Logic.canContactAgain(c.stage, s)) c.contact_again_date = '';
      else if (c.contact_again_date && c.contact_again_date !== (ex || {}).contact_again_date && c.contact_again_date < today()) return { ok: false, error: '"Contact again" date is in the past.' };
      if (ex && ex.stage !== c.stage) { fu = { id: id(), customer_id: c.id, date: stamp(), note: '', stage_before: ex.stage, stage_after: c.stage, next_followup_date: c.next_followup_date || c.contact_again_date || '' }; db.followups.push(fu); }
      c.updated_at = new Date().toISOString();
      if (ex) db.customers[db.customers.indexOf(ex)] = c; else db.customers.push(c);
      var note = null;
      if (isNew && String(c.notes || '').trim()) { note = { id: id(), customer_id: c.id, date: stamp(), note: c.notes.trim(), stage_before: c.stage, stage_after: c.stage, next_followup_date: '', kind: 'note' }; c.notes = ''; db.followups.push(note); }
      save();
      if (!ic.ok) warnings.push('IC looks invalid. Birthday left blank.');
      return { ok: true, customer: c, warnings: warnings, followup: fu, note: note };
    },
    saveTemplate: function (input) {
      var name = String(input.name || '').trim();
      if (!name) return { ok: false, error: 'Please enter a template name.' };
      if (!String(input.body || '').trim()) return { ok: false, error: 'The message is empty.' };
      if (db.templates.some(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== input.id; })) return { ok: false, error: 'A template with that name already exists.' };
      var tp = { id: input.id || id(), name: name, body: input.body };
      var i = db.templates.findIndex(function (x) { return x.id === tp.id; });
      if (i === -1) db.templates.push(tp); else db.templates[i] = tp;
      save(); return { ok: true, template: tp };
    },
    deleteTemplate: function (tid) {
      db.templates = db.templates.filter(function (x) { return x.id !== tid; });
      save(); return { ok: true, id: tid };
    },
    saveDeal: function (input) {
      var s = db.settings, c = db.customers.filter(function (x) { return x.id === input.customer_id; })[0];
      if (!c) return { ok: false, error: 'Customer not found.' };
      if (s.products.indexOf(input.product) === -1) return { ok: false, error: 'Please choose a product.' };
      var closed = input.closed_date || today();
      if (closed > today()) return { ok: false, error: 'Closed date cannot be in the future.' };
      var r = Logic.calcCommission(input.product, input, s);
      if (!r.ok) return { ok: false, error: r.error };
      var deal = { id: id(), customer_id: c.id, closed_date: closed, product: input.product, loan_amount: Logic.needsLoan(input.product, s) ? String(Logic.money(input.loan_amount)) : '', sales_amount: String(Logic.salesAmount(input.sales_amount) || ''),
        total_rate: r.total_rate == null ? '' : String(r.total_rate), base_rate: r.base_rate == null ? '' : String(r.base_rate),
        costing_rate: r.costing_rate == null ? '' : String(r.costing_rate), fee_amount: String(r.fee), commission_amount: String(r.commission),
        breakdown: JSON.stringify({ mode: r.mode, lines: r.breakdown.lines, warnings: r.warnings }) };
      db.deals.push(deal);
      var fu = { id: id(), customer_id: c.id, date: stamp(), note: 'Deal closed: ' + input.product + (deal.sales_amount ? ', sales ' + Logic.fmtRM(deal.sales_amount) : '') + (deal.loan_amount ? ', loan ' + Logic.fmtRM(deal.loan_amount) : '') + ', commission ' + Logic.fmtRM(deal.commission_amount),
        stage_before: c.stage, stage_after: s.closed_stage, next_followup_date: Logic.workday(input.contact_again_date || '') };
      db.followups.push(fu);
      c.stage = s.closed_stage; c.next_followup_date = ''; c.contact_again_date = Logic.workday(input.contact_again_date || ''); if (!c.product) c.product = input.product;
      save();
      return { ok: true, deal: deal, customer: c, followup: fu, result: r };
    },
    setDealSales: function (input) {
      var d = db.deals.filter(function (x) { return x.id === input.id; })[0], n = Logic.salesAmount(input.sales_amount);
      if (!d || n === null) return { ok: false, error: 'Please enter the sales amount.' };
      d.sales_amount = String(n); save();
      return { ok: true, id: d.id, sales_amount: d.sales_amount };
    },
    deleteDeal: function (did) { db.deals = db.deals.filter(function (x) { return x.id !== did; }); save(); return { ok: true, id: did }; },
    saveSettings: function (partial) {
      var merged = Object.assign({}, db.settings, partial);
      var r = Logic.normalizeSettings(merged);
      if (!r.ok) return { ok: false, error: r.errors.join('\n') };
      var gone = db.customers.map(function (c) { return c.stage; }).filter(function (st) { return st && r.settings.stages.indexOf(st) === -1; });
      if (gone.length) return { ok: false, error: 'Stage "' + gone[0] + '" is used by customers. Move them first.' };
      db.settings = r.settings; save();
      return { ok: true, settings: db.settings };
    },
    importContacts: function (items) {
      var have = {}; db.customers.forEach(function (c) { have[c.phone] = 1; });
      var added = [];
      items.forEach(function (it) {
        if (have[it.phone]) return; have[it.phone] = 1;
        var c = { id: id(), created_at: stamp(), updated_at: stamp(), full_name: it.full_name, nickname: it.nickname || '', phone: it.phone,
          ic_number: '', birthday: '', lead_source: '', platform: '', referrer_id: '', referrer_name: '', product: '', income_type: '', inquiry: '',
          notes: 'Imported from Google Contacts (needs info)', stage: 'Follow Up', next_followup_date: '', last_contact_date: '', docs_status: '{}' };
        db.customers.push(c); added.push(c);
      });
      save(); return { ok: true, customers: added, skipped: items.length - added.length };
    },
    exportData: function () {
      return { app: 'customer-crm', version: 'mock', exported_at: stamp(),
        tables: { Customers: db.customers, FollowUps: db.followups, Deals: db.deals, Templates: db.templates, Settings: Object.assign({ setup_done: true }, db.settings) } };
    },
    importData: function (p, opts) {
      if (!p || p.app !== 'customer-crm') return { ok: false, error: 'This is not a Customer CRM backup file.' };
      var r = Logic.normalizeSettings(Object.assign(Logic.defaultSettings(), p.tables.Settings));
      if (!r.ok) return { ok: false, error: r.errors.join('\n') };
      if (db.customers.length && !(opts && opts.replace)) return { ok: false, error: 'This sheet already has customers.', needsReplace: true };
      db.customers = p.tables.Customers || []; db.followups = p.tables.FollowUps || []; db.deals = p.tables.Deals || [];
      db.templates = p.tables.Templates || []; db.settings = r.settings; db.setupDone = true; save();
      return { ok: true, counts: { customers: db.customers.length, followups: db.followups.length, deals: db.deals.length, templates: db.templates.length } };
    },
    saveDocs: function (cid, docsJson) {
      if (window.__mockFailDocs) throw new Error('Could not reach your Google Sheet. Check the internet and try again.');
      var c = db.customers.filter(function (x) { return x.id === cid; })[0];
      if (!c) return { ok: false, error: 'Customer not found. Reload the app.' };
      var d = JSON.parse(docsJson), clean = {};
      Object.keys(d).forEach(function (k) { if (d[k] === true) clean[k] = true; });
      c.docs_status = JSON.stringify(clean); c.updated_at = new Date().toISOString(); save();
      return { ok: true, docs_status: c.docs_status, updated_at: c.updated_at };
    },
    deleteCustomer: function (cid, opts) {
      var mine = db.deals.filter(function (d) { return d.customer_id === cid; });
      if (mine.length && !(opts && opts.withDeals)) return { ok: false, needsDealConfirm: true, error: 'Has deals.' };
      var nf = db.followups.length;
      db.followups = db.followups.filter(function (x) { return x.customer_id !== cid; });
      db.deals = db.deals.filter(function (d) { return d.customer_id !== cid; });
      var referred = [];
      db.customers.forEach(function (c) { if (c.referrer_id === cid) { c.referrer_id = ''; referred.push(c); } });
      db.customers = db.customers.filter(function (c) { return c.id !== cid; });
      save();
      return { ok: true, followups: nf - db.followups.length, deals: mine.length, referred: referred };
    },
    addNote: function (cid, text) {
      var c = db.customers.filter(function (x) { return x.id === cid; })[0];
      if (!c) return { ok: false, error: 'Customer not found.' };
      if (!String(text || '').trim()) return { ok: false, error: 'Note is empty.' };
      var n = { id: id(), customer_id: cid, date: stamp(), note: String(text).trim(), stage_before: c.stage, stage_after: c.stage, next_followup_date: '', kind: 'note' };
      db.followups.push(n); save(); return { ok: true, note: n };
    },
    editNote: function (nid, text) {
      var n = db.followups.filter(function (x) { return x.id === nid && Logic.canChangeNote(x); })[0];
      if (!n) return { ok: false, error: 'Note not found.' };
      if (!String(text || '').trim()) return { ok: false, error: 'Note is empty.' };
      n.note = String(text).trim(); save(); return { ok: true, note: n };
    },
    deleteNote: function (nid) {
      var n = db.followups.filter(function (x) { return x.id === nid && Logic.canChangeNote(x); })[0];
      if (!n) return { ok: false, error: 'Note not found.' };
      var keepRow = n.stage_before !== n.stage_after;
      if (keepRow) n.note = ''; else db.followups = db.followups.filter(function (x) { return x !== n; });
      save(); return { ok: true, id: nid, note: keepRow ? n : null };
    },
    logFollowUp: function (input) {
      var s = db.settings, c = db.customers.filter(function (x) { return x.id === input.customer_id; })[0];
      if (!c) return { ok: false, error: 'Customer not found.' };
      var st = input.stage_after || c.stage, next = input.next_followup_date || '', defaulted = false;
      if (st === s.closed_stage && c.stage !== st) return { ok: false, error: 'Use the Closed Deal form to close a deal.' };
      if (Logic.isFinalStage(st, s)) next = '';
      else if (!next) { next = Logic.followUpDate(today(), Logic.nextDays(st, s)); defaulted = true; }
      else if (next < today()) return { ok: false, error: 'Next follow-up date is in the past.' };
      else next = Logic.workday(next);
      var again = Logic.canContactAgain(st, s) ? input.contact_again_date || '' : '';
      if (again && again < today()) return { ok: false, error: '"Contact again" date is in the past.' };
      var fu = { id: id(), customer_id: c.id, date: stamp(), note: input.note || '', stage_before: c.stage, stage_after: st, next_followup_date: next || again };
      c.contact_again_date = again;
      db.followups.push(fu);
      c.stage = st; c.next_followup_date = next; c.last_contact_date = today(); c.updated_at = new Date().toISOString();
      save();
      return { ok: true, customer: c, followup: fu, defaulted: defaulted };
    }
  };

  function runner(ok, fail) {
    var r = {
      withSuccessHandler: function (f) { return runner(f, fail); },
      withFailureHandler: function (f) { return runner(ok, f); }
    };
    Object.keys(api).forEach(function (name) {
      r[name] = function () {
        var args = arguments;
        setTimeout(function () {
          try { var res = api[name].apply(null, args); ok && ok(res === undefined ? res : JSON.parse(JSON.stringify(res))); } catch (e) { fail && fail(e); }
        }, 150);
      };
    });
    return r;
  }
  var history = {
    push: function (state) { window.history.pushState(state, ''); },
    replace: function (state) { window.history.replaceState(state, ''); },
    back: function () { window.history.back(); },
    setChangeHandler: function (fn) { window.addEventListener('popstate', function (e) { fn({ state: e.state }); }); }
  };
  window.google = { script: { run: runner(), history: history } };
})();
