// Sample page to try the glass bottom bar on a phone: node dev/glass-sample.js  ->  docs/glass-test.html
// The real screens with made-up customers. It never touches the real app's data: web/standalone.js (connection, saved copy)
// is left out, and the fake Sheet lives in memory only, so a reload starts fresh.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const mock = read('dev', 'mock-gas.js').split('localStorage').join('SAMPLE_STORE');

function once(text, from, to) {
  if (text.split(from).length !== 2) throw new Error('Not found exactly once: ' + from);
  return text.replace(from, () => to);
}
const line = d => '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
const ICON = {
  home: line('M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z'),
  list: line('M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.9c2.1.7 3.5 2.6 3.5 5.1'),
  stats: line('M5 20v-7M12 20V4M19 20v-11'),
  tools: line('M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 6.5h7v3h-7zM8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01'),
  add: line('M12 5v14M5 12h14')
};
const tab = (v, name) => '<button data-view="' + v + '"><span class="ico">' + ICON[v] + (v === 'home' ? '<span id="dueBadge" hidden></span>' : '') + '</span>' + name + '</button>';

const css = `
  /* ===== glass bottom bar (sample) ===== */
  body { padding-bottom: calc(112px + env(safe-area-inset-bottom)); }
  #tabbar { left: 0; right: 0; bottom: max(14px, env(safe-area-inset-bottom)); width: calc(100% - 24px); max-width: 440px; margin: 0 auto; height: 66px; padding: 5px; align-items: center;
    border: 1px solid rgba(255,255,255,.85); border-radius: 33px; background: rgba(255,253,248,.95); box-shadow: 0 0 0 .5px rgba(31,29,26,.18), 0 6px 20px rgba(31,29,26,.16); }
  @supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
    [data-look="glass"] #tabbar { background: rgba(255,253,248,.62); -webkit-backdrop-filter: blur(14px) saturate(1.7); backdrop-filter: blur(14px) saturate(1.7); }
    [data-look="clear"] #tabbar { background: rgba(255,253,248,.4); -webkit-backdrop-filter: blur(9px) saturate(1.7); backdrop-filter: blur(9px) saturate(1.7); }
  }
  #tabbar button[data-view] { min-width: 0; height: 54px; min-height: 0; border-radius: 27px; color: #4a443a; font-size: 11.5px; font-weight: 600; letter-spacing: 0; }
  #tabbar button[data-view].active { color: #6b4a0c; background: rgba(31,29,26,.1); }
  #tabbar button.active .ico { transform: none; }
  #tabbar .ico { position: relative; }
  #dueBadge { position: absolute; top: -5px; left: 14px; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: #c0392b; color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; }
  #tabbar #fab { position: static; flex: none; width: 52px; height: 52px; min-height: 0; margin: 0 5px; padding: 0; border: 0; background: var(--gold); color: #2a1f08; box-shadow: none; transition: none; }
  @media (max-width: 350px) { #tabbar { width: calc(100% - 12px); padding: 4px; } #tabbar button[data-view] { font-size: 10.5px; } #tabbar #fab { width: 48px; height: 48px; margin: 0 2px; } }
  body.bars-hidden #tabbar { transform: translateY(calc(100% + 16px + env(safe-area-inset-bottom))); }
  body.bars-hidden #fab { transform: none; opacity: 1; pointer-events: auto; }
  body:not(.bars-hidden) .sticky-save, body:not(.bars-hidden) .pick-bar { bottom: calc(88px + env(safe-area-inset-bottom)); }
  body:not(.bars-hidden) #toast { bottom: calc(94px + env(safe-area-inset-bottom)); }
  #lookBtn { margin-left: auto; min-height: 40px; padding: 0 12px; border: 1px solid #5b5140; border-radius: 20px; background: none; color: var(--gold); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  #lookBtn + .top-right { margin-left: 0; }
</style>`;

const guard = `<script>
  // Sample only: nothing here may call or message a real number.
  (function () {
    function no() { alert('Sample only. WhatsApp and calls are switched off here.'); }
    window.open = function () { no(); return null; };
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (a && a.getAttribute('href') !== '#') { e.preventDefault(); e.stopPropagation(); no(); }
    }, true);
    var looks = [['glass', 'Glass'], ['clear', 'Clearer'], ['solid', 'Solid']], i = 0, b = document.getElementById('lookBtn');
    b.onclick = function () { i = (i + 1) % looks.length; document.body.setAttribute('data-look', looks[i][0]); b.textContent = 'Bar: ' + looks[i][1]; };
  })();
</script>`;

async function seed() {
  const store = {}, ctx = { SAMPLE_STORE: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, Intl, Date, Math, JSON, Object, Array, String, Number, setTimeout: f => setTimeout(f, 0), console, Promise };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read('src', 'Logic.js') + ';window.Logic=Logic;', ctx);
  vm.runInContext(mock, ctx);
  const L = ctx.Logic, run = (fn, ...a) => new Promise((ok, no) => ctx.google.script.run.withSuccessHandler(ok).withFailureHandler(no)[fn](...a));
  const must = r => { if (r && r.ok === false) throw new Error(JSON.stringify(r)); return r; };
  must(await run('runSetup', { profile_name: 'Sample', company: 'Sample' }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()), day = n => L.addDays(today, n);
  const names = ['Lim Mei', 'Ahmad Rizal', 'Siti Chong', 'Bala Kumar', 'Nurul Ain', 'Raj Kumar', 'Wong Li', 'Tan Wei', 'Devi S', 'Goh Jia', 'Farid Z', 'Lee Hui', 'Chan Yi', 'Ong Kai', 'Aina R', 'Muthu P', 'Low Kah', 'Hafiz M', 'Teo Bee', 'Yap Sin', 'Kamal A', 'Chong Wen', 'Priya N', 'Ng Soon'];
  const stages = ['Pending Document', 'Follow Up', 'New Lead', 'Pending Checking', 'Approved', 'Follow Up'], products = ['BCS', 'PL', 'SME'];
  const asks = ['Combine credit cards into one loan', 'Needs cash for renovation', 'Working capital for the shop', 'Lower the monthly payment'];
  for (let i = 0; i < names.length; i++) {
    const c = must(await run('saveCustomer', { nickname: names[i], phone: '01000000' + String(i + 10), product: products[i % 3], inquiry: asks[i % 4], income_type: 'Salary', lead_source: i % 3 ? 'Normal Lead' : 'Marketing Lead' })).customer;
    must(await run('saveCustomer', { id: c.id, stage: stages[i % 6], next_followup_date: day(i < 5 ? 0 : i - 3), created_at: day(-10 - i * 9) + ' 09:00:00' }));
    if (i > 17) must(await run('saveDeal', { customer_id: c.id, product: 'PL', loan_amount: 40000 + i * 7000, closed_date: day(-(i - 18) * 27), total_rate: 0.1, base_rate: 0.05 }));
  }
  const data = JSON.parse(store[Object.keys(store)[0]]);
  data.deals.forEach(d => { // closed on the deal date, not all today
    data.followups.forEach(f => { if (f.customer_id === d.customer_id) f.date = d.closed_date + " 10:00:00"; });
    data.customers.forEach(c => { if (c.id === d.customer_id) c.last_contact_date = d.closed_date; });
  });
  return { data, key: Object.keys(store)[0], today };
}

seed().then(({ data, key, today }) => {
  // Dates move along, so "today" in the sample is always today.
  const start = `<script>
  var SAMPLE_STORE = (function () {
    var now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()), move = Math.round((Date.parse(now) - Date.parse('${today}')) / 864e5);
    var box = {};
    box['${key}'] = JSON.stringify(${JSON.stringify(data).replace(/</g, '\\u003c')}).replace(/\\b20\\d\\d-\\d\\d-\\d\\d/g, function (d) { return new Date(Date.parse(d) + move * 864e5).toISOString().slice(0, 10); });
    return { getItem: function (k) { return k in box ? box[k] : null; }, setItem: function (k, v) { box[k] = String(v); } };
  })();
</script>`;
  let app = read('src', 'App.html');
  app = once(app, "    $fab.hidden = TOP_LEVEL.indexOf(v) === -1 || (v === 'list' && !!S.picking);", "    $fab.hidden = false;\n    if (S.settings && S.customers) dueBadge(L.dashboard(S.customers, S.deals, S.settings, today()).due.length);");
  app = once(app, '  function updateChrome() {', "  function dueBadge(n) {\n    var b = document.getElementById('dueBadge');\n    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;\n  }\n  function updateChrome() {");
  app = once(app, "$fab.addEventListener('click', function () { go('add'); });", "$fab.addEventListener('click', function () { if (S.view !== 'add') go('add'); });");
  app = once(app, "    var week = L.weekPlan(S.customers, S.settings, t);", "    dueBadge(d.due.length);\n    var week = L.weekPlan(S.customers, S.settings, t);");
  const parts = { Styles: read('src', 'Styles.html').replace(/<\/style>\s*$/, () => css), Logo: read('src', 'Logo.html'), App: app, LogicClient: start + read('src', 'LogicClient.html') + '<script>\n' + mock + '\n</script>' };
  let page = read('src', 'Index.html').replace(/<\?!=\s*include_\('(\w+)'\)\s*\?>/g, (_, n) => parts[n]);
  page = once(page, '<base target="_top">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n  <title>LeadBook sample</title>\n  <meta name="robots" content="noindex">\n  <link rel="icon" href="icon-192.png">');
  page = once(page, '<span>LeadBook</span>', '<span>Sample</span>');
  page = once(page, '<button id="setBtn"', '<button id="lookBtn">Bar: Glass</button>\n    <button id="setBtn"');
  page = once(page, '<body>', '<body data-look="glass">');
  page = once(page, '  <button id="fab" aria-label="Add customer" hidden>+</button>\n', '');
  page = page.replace(/<nav id="tabbar" hidden>[\s\S]*?<\/nav>/, () => '<nav id="tabbar" hidden>' + tab('home', 'Home') + tab('list', 'Customers') + '<button id="fab" aria-label="Add customer">' + ICON.add + '</button>' + tab('stats', 'Stats') + tab('tools', 'Tools') + '</nav>');
  page = once(page, '</body>', guard + '\n</body>');
  if (/localStorage|serviceWorker|script\.google\.com|<\?/.test(page.replace(/<!--[\s\S]*?-->/g, ''))) console.log('CHECK: page mentions real storage or server:', page.match(/.{40}(localStorage|serviceWorker|script\.google\.com|<\?).{40}/g));
  fs.writeFileSync(path.join(root, 'docs', 'glass-test.html'), page);
  console.log('OK docs/glass-test.html', Math.round(page.length / 1024) + ' KB,', data.customers.length, 'customers,', data.deals.length, 'deals');
}).catch(e => { console.error(e); process.exit(1); });
