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
  #tabbar button[data-view].active { color: #6b4a0c; }
  #tabbar button { position: relative; z-index: 1; transition: color .2s; }
  #pill { position: absolute; z-index: 0; left: 0; top: 5px; bottom: 5px; border-radius: 27px; background: rgba(31,29,26,.1); opacity: 0;
    transition: transform .38s cubic-bezier(.3,1.25,.5,1), width .38s cubic-bezier(.3,1.25,.5,1), opacity .2s; }
  /* while a page changes: the black header is drawn by #curtain, which slides to its new height */
  #curtain { position: fixed; left: 0; right: 0; z-index: 0; background: var(--black); border-radius: 0 0 22px 22px; pointer-events: none; }
  html.moving main, html.moving .page-head { position: relative; z-index: 1; }
  html.moving .dark-head { background: transparent; box-shadow: none; }
  html.moving .searchbar { background: transparent; }
  @media (min-width: 760px) { #curtain { border-radius: 0; } }
  @media (prefers-reduced-motion: reduce) { #pill, #tabbar #fab, #fab svg, #setBtn, #setBtn svg { transition: none; } }
  #tabbar button.active .ico { transform: none; }
  #tabbar .ico { position: relative; }
  #dueBadge { position: absolute; top: -5px; left: 14px; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: #c0392b; color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; }
  #tabbar #fab { position: static; flex: none; width: 52px; height: 52px; min-height: 0; margin: 0 5px; padding: 0; border: 0; background: var(--gold); color: #2a1f08; box-shadow: none; transition: none; }
  @media (max-width: 350px) { #tabbar { width: calc(100% - 12px); padding: 4px; } #tabbar button[data-view] { font-size: 10.5px; } #tabbar #fab { width: 48px; height: 48px; margin: 0 2px; } }
  body.bars-hidden #tabbar { transform: translateY(calc(100% + 16px + env(safe-area-inset-bottom))); }
  #tabbar #fab { transition: transform .15s, background-color .25s, color .25s; }
  #fab svg { transition: transform .42s cubic-bezier(.3,1.5,.5,1); }
  #tabbar #fab.open { background: var(--black); color: var(--gold); }
  #fab.open svg { transform: rotate(135deg); } /* + turns into x */
  #setBtn { transition: background-color .25s; }
  #setBtn svg { transition: transform .55s cubic-bezier(.3,1.3,.5,1); }
  #setBtn.active svg { transform: rotate(120deg); }
  #setBtn:active svg { transform: rotate(30deg) scale(.9); }
  #setBtn.active:active svg { transform: rotate(120deg) scale(.9); }
  #tabbar #fab:active { transform: scale(.9); }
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

const motion = `
  // The mark behind the current tab. It slides to the next one, or fades out on pages that are not a tab.
  var $pill = document.getElementById('pill');
  function placePill(view) {
    var b = $tabbar.querySelector('[data-view="' + view + '"]');
    if (!b || !b.offsetWidth) { $pill.style.opacity = 0; return; }
    var show = $pill.style.opacity !== '1';
    if (show) $pill.style.transition = 'opacity .2s'; // appears in place, does not fly in
    $pill.style.width = b.offsetWidth + 'px';
    $pill.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    $pill.style.opacity = 1;
    if (show) { void $pill.offsetWidth; $pill.style.transition = ''; }
  }
  window.addEventListener('resize', function () { placePill(S.view); });

  // Changing tab: the old page fades out a little to the side, the new one glides in from the side you are going to.
  // The black header does not blink: it slides to the height the new page needs.
  var OUT = 90, IN = 300, glideTo = null, glideEnd = null;
  var firstRows = Infinity, addRest = null; // a long customer list: 30 now, the rest once the page has stopped moving
  function pageParts() {
    var head = $app.querySelector('.dark-head'), list = head ? [].concat([].slice.call(head.children), [].slice.call(head.parentNode.children)) : [].slice.call($app.children);
    return ($pageHead.hidden ? [] : [$pageHead]).concat(list.filter(function (x) { return x !== head; }));
  }
  function headHeight() {
    var head = $app.querySelector('.dark-head'), top = document.getElementById('topbar').getBoundingClientRect().bottom;
    return head ? Math.min(Math.max(0, head.getBoundingClientRect().bottom - top), window.innerHeight) : 0;
  }
  // Which way the new page comes from: [x, y]. Add rises from below and sinks again; Settings comes from the right and goes back there.
  function wayTo(from, to) {
    if (to === 'add') return [0, 1];
    if (from === 'add') return [0, -1];
    if (to === 'settings') return [1, 0];
    var a = TOP_LEVEL.indexOf(from), b = TOP_LEVEL.indexOf(to);
    return [a === -1 || (b !== -1 && b < a) ? -1 : 1, 0];
  }
  function slide(way, px) { return 'translate3d(' + way[0] * px + 'px,' + way[1] * px + 'px,0)'; }
  // The bar and the gear answer the tap at once, before the page has changed.
  function markChrome(view) {
    placePill(view);
    Array.prototype.forEach.call($tabbar.querySelectorAll('[data-view]'), function (x) { x.classList.toggle('active', x.getAttribute('data-view') === view); });
    $setBtn.classList.toggle('active', SETTINGS_VIEWS.indexOf(view) !== -1);
    $fab.classList.toggle('open', view === 'add');
    $fab.setAttribute('aria-label', view === 'add' ? 'Close' : 'Add customer');
  }
  function still() { return !$app.animate || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  var glideAct = null;
  /** Goes to a page with the glide. act = how to get there, when it is not simply go(view). */
  function glide(view, act) {
    if (glideTo) { glideTo = view; glideAct = act; markChrome(view); return; } // tapped again while leaving: go to the last one
    var from = S.view;
    if (from === view || still() || document.querySelector('.modal') || (from === 'edit' && S.edits[S.params.id])) { if (act) act(); else go(view); return; }
    if (glideEnd) glideEnd();
    glideTo = view; glideAct = act;
    markChrome(view);
    var before = headHeight(), out = pageParts().map(function (x) {
      return x.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: slide(wayTo(from, view), -14) }], { duration: OUT, easing: 'ease-in', fill: 'forwards' });
    });
    setTimeout(function () {
      var to = glideTo, how = glideAct;
      glideTo = glideAct = null;
      out.forEach(function (x) { x.cancel(); });
      if (S.view !== from) return; // something else changed the page meanwhile (the phone's back button)
      if (to === from) { render(); return; }
      firstRows = 30;
      try { if (how) how(); else go(to); } finally { firstRows = Infinity; }
      if (S.view === to) glideIn(from, to, before);
    }, OUT);
  }
  function glideIn(from, to, before) {
    if (glideEnd) glideEnd();
    var after = headHeight(), tall = Math.max(before, after), curtain = document.createElement('div'), root = document.documentElement, way = wayTo(from, to);
    root.classList.add('moving');
    curtain.id = 'curtain';
    curtain.style.top = document.getElementById('topbar').getBoundingClientRect().bottom - 1 + 'px';
    curtain.style.height = tall + 1 + 'px';
    document.body.appendChild(curtain);
    var ease = 'cubic-bezier(.2,.8,.2,1)';
    var runs = [curtain.animate([{ transform: 'translateY(' + (before - tall) + 'px)' }, { transform: 'translateY(' + (after - tall) + 'px)' }], { duration: IN, easing: ease, fill: 'both' })];
    pageParts().forEach(function (x, i) {
      runs.push(x.animate([{ opacity: 0, transform: slide(way, way[1] > 0 ? 44 : 26) }, { opacity: 1, transform: 'none' }], { duration: IN, delay: Math.min(i, 6) * 16, easing: ease, fill: 'backwards' }));
    });
    var ico = $tabbar.querySelector('[data-view="' + to + '"] .ico');
    if (ico) ico.animate([{ transform: 'scale(.82)' }, { transform: 'scale(1.1)', offset: .55 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
    var timer = setTimeout(function () { glideEnd(); }, IN + 110);
    glideEnd = function () {
      clearTimeout(timer);
      glideEnd = null;
      runs.forEach(function (x) { x.cancel(); });
      root.classList.remove('moving');
      curtain.remove();
      if (addRest) addRest();
    };
  }
  /** Back out of Add or Settings the way it came. Other pages go back as before. */
  function glideBack() {
    if (S.view !== 'add' && S.view !== 'settings') { goBack(); return; }
    glide(NAV.length > 1 ? NAV[NAV.length - 2].view : parentOf(S.view, S.params || {}).view, goBack);
  }
`;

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
  app = once(app, "    ({ wizard: viewWizard,", "    placePill(v);\n    ({ wizard: viewWizard,");
  app = once(app, "    if (b) go(b.getAttribute('data-view'));\n  });", "    if (b) glide(b.getAttribute('data-view'));\n  });\n" + motion);
  app = once(app, "    function draw() {\n      var any = filteredCustomers(true)", "    function draw() {\n      addRest = null;\n      var any = filteredCustomers(true)");
  app = once(app, "(list.length ? list.map(customerCard).join('') :", "(list.length ? list.slice(0, firstRows).map(customerCard).join('') :");
  app = once(app, "      var a = document.getElementById('lAdd');\n", "      if (list.length > firstRows) {\n        var n = firstRows;\n        addRest = function () {\n          addRest = null;\n          if (results.isConnected) results.insertAdjacentHTML('beforeend', list.slice(n).map(customerCard).join(''));\n        };\n      }\n      var a = document.getElementById('lAdd');\n");
  app = once(app, "if (S.view !== 'add') go('add');", "if (S.view === 'add') glideBack(); else glide('add');");
  app = once(app, "if (S.view !== 'settings') go('settings');", "if (S.view !== 'settings') glide('settings');");
  app = once(app, "  $back.addEventListener('click', goBack);", "  $back.addEventListener('click', function () { glideBack(); });");
  // the phone's back button has already left the page, so only the way in is shown
  app = once(app, "      S.view = e.state.view;\n      S.params = e.state.params || {};\n      render();", "      var from = S.view, before = headHeight();\n      S.view = e.state.view;\n      S.params = e.state.params || {};\n      render();\n      if ((from === 'add' || from === 'settings') && S.view !== from && !still()) glideIn(from, S.view, before);");
  app = once(app, "    $fab.hidden = false;", "    $fab.hidden = false;\n    $fab.classList.toggle('open', v === 'add');\n    $fab.setAttribute('aria-label', v === 'add' ? 'Close' : 'Add customer');");
  const parts = { Styles: read('src', 'Styles.html').replace(/<\/style>\s*$/, () => css), Logo: read('src', 'Logo.html'), App: app, LogicClient: start + read('src', 'LogicClient.html') + '<script>\n' + mock + '\n</script>' };
  let page = read('src', 'Index.html').replace(/<\?!=\s*include_\('(\w+)'\)\s*\?>/g, (_, n) => parts[n]);
  page = once(page, '<base target="_top">', '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n  <title>LeadBook sample</title>\n  <meta name="robots" content="noindex">\n  <link rel="icon" href="icon-192.png">');
  page = once(page, '<span>LeadBook</span>', '<span>Sample</span>');
  page = once(page, '<button id="setBtn"', '<button id="lookBtn">Bar: Glass</button>\n    <button id="setBtn"');
  page = once(page, '<body>', '<body data-look="glass">');
  page = once(page, '  <button id="fab" aria-label="Add customer" hidden>+</button>\n', '');
  page = page.replace(/<nav id="tabbar" hidden>[\s\S]*?<\/nav>/, () => '<nav id="tabbar" hidden><span id="pill" aria-hidden="true"></span>' + tab('home', 'Home') + tab('list', 'Customers') + '<button id="fab" aria-label="Add customer">' + ICON.add + '</button>' + tab('stats', 'Stats') + tab('tools', 'Tools') + '</nav>');
  page = once(page, '</body>', guard + '\n</body>');
  if (/localStorage|serviceWorker|script\.google\.com|<\?/.test(page.replace(/<!--[\s\S]*?-->/g, ''))) console.log('CHECK: page mentions real storage or server:', page.match(/.{40}(localStorage|serviceWorker|script\.google\.com|<\?).{40}/g));
  fs.writeFileSync(path.join(root, 'docs', 'glass-test.html'), page);
  console.log('OK docs/glass-test.html', Math.round(page.length / 1024) + ' KB,', data.customers.length, 'customers,', data.deals.length, 'deals');
}).catch(e => { console.error(e); process.exit(1); });
