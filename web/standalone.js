/*
 * standalone.js — lets the same UI (src/App.html) run outside Apps Script.
 *
 * It provides google.script.run and google.script.history on top of
 * fetch() and the browser history. Calls go to the owner's Apps Script
 * web app (doPost in src/Api.js) with the device's connection key.
 *
 * Stored on this device (localStorage):
 *   crm_conn  = { u: web app URL, k: connection key }
 *   crm_cache = last copy of the data: shown at once when the app opens (then
 *               checked against the Sheet), and read-only when offline
 *   crm_drafts = typing that is not saved yet
 */
(function () {
  var LS_CONN = 'crm_conn', LS_CACHE = 'crm_cache', LS_DRAFTS = 'crm_drafts';
  var FNS = ['ping', 'getBootstrap', 'runSetup', 'saveCustomer', 'saveDocs', 'addNote', 'editNote', 'deleteNote', 'deleteCustomer', 'logFollowUp', 'saveTemplate', 'deleteTemplate',
    'saveDeal', 'setDealSales', 'deleteDeal', 'saveSettings', 'importContacts', 'exportData', 'importData'];

  function readConn() {
    try { var c = JSON.parse(localStorage.getItem(LS_CONN) || 'null'); return c && c.u && c.k ? c : null; } catch (e) { return null; }
  }
  function decodeCode(code) {
    try {
      code = String(code || '').replace(/\s+/g, ''); // copied cells may contain line breaks
      var inLink = code.match(/connect=([^&#\s]+)/);   // a whole pasted link works too
      if (inLink) code = inLink[1];
      var s = decodeURIComponent(code).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      var j = JSON.parse(atob(s));
      return j && j.u && j.k ? { u: j.u, k: j.k } : null;
    } catch (e) { return null; }
  }
  function writeCopy(data) {
    try { localStorage.setItem(LS_CACHE, JSON.stringify(data)); }
    catch (e) { localStorage.removeItem(LS_CACHE); } // too big for this device: no copy is better than an old one
  }
  function validUrl(u) { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u); }

  // A link from the Sheet's Connect tab: <app>?connect=<code> (older: #connect=). Read it, then remove it from the address bar.
  var m = location.search.match(/[?&]connect=([^&]+)/) || location.hash.match(/connect=([^&]+)/);
  var fromLink = m ? decodeCode(m[1]) : null;
  if (m) history.replaceState(null, '', location.pathname);
  if (fromLink) { // a new link always wins (e.g. after "Reset connection key")
    var had = readConn();
    if (had && had.u !== fromLink.u) { localStorage.removeItem(LS_CACHE); localStorage.removeItem(LS_DRAFTS); }
    localStorage.removeItem(LS_CONN);
  }

  function post(conn, fn, args) {
    return fetch(conn.u, { method: 'POST', body: JSON.stringify({ key: conn.k, fn: fn, args: args || [] }) })
      .then(function (r) {
        if (!r.ok) throw new Error('Server error ' + r.status);
        return r.json();
      }, function () {
        var e = new Error(navigator.onLine === false ? 'No internet. Nothing was saved.' : 'Could not reach your Google Sheet. Check the internet and try again.');
        e.network = true;
        throw e;
      });
  }

  var pending = null; // resolves once this device is connected
  function ready() {
    if (readConn()) return Promise.resolve(readConn());
    if (!pending) pending = new Promise(function (resolve) { showConnect(resolve, fromLink); });
    return pending;
  }

  function invoke(fn, args) {
    return ready().then(function (conn) {
      return post(conn, fn, args).then(function (res) {
        if (res.apiError === 'auth') {
          localStorage.removeItem(LS_CONN);
          localStorage.removeItem(LS_CACHE); // key was reset (e.g. lost phone): the copy goes too
          localStorage.removeItem(LS_DRAFTS);
          showConnect(function () { location.reload(); }, null, res.message);
          return new Promise(function () {}); // wait for reconnect + reload
        }
        if (res.apiError) throw new Error(res.message);
        if (fn === 'getBootstrap') writeCopy(res.result);
        setOffline(false);
        return res.result;
      }, function (err) {
        if (err.network && fn === 'getBootstrap') {
          var cached = null;
          try { cached = JSON.parse(localStorage.getItem(LS_CACHE) || 'null'); } catch (e) {}
          if (cached) { setOffline(true); cached.offline = true; return cached; }
        }
        throw err;
      });
    });
  }

  function runner(ok, fail) {
    var r = {
      withSuccessHandler: function (f) { return runner(f, fail); },
      withFailureHandler: function (f) { return runner(ok, f); }
    };
    FNS.forEach(function (fn) {
      r[fn] = function () {
        invoke(fn, Array.prototype.slice.call(arguments)).then(
          function (v) { if (ok) ok(v); },
          function (e) { if (fail) fail(e); });
      };
    });
    return r;
  }

  window.google = window.google || {};
  google.script = {
    run: runner(null, null),
    history: {
      push: function (state) { history.pushState(state, ''); },
      replace: function (state) { history.replaceState(state, ''); },
      back: function () { history.back(); },
      setChangeHandler: function (fn) { window.addEventListener('popstate', function (e) { fn({ state: e.state, visual: e.hasUAVisualTransition }); }); }
    }
  };

  window.CRM_DEVICE = {
    /** The copy on this device, or null when not connected or not set up. */
    readCopy: function () {
      var c = readConn() ? JSON.parse(localStorage.getItem(LS_CACHE) || 'null') : null;
      return c && c.setupDone && c.settings && Array.isArray(c.customers) ? c : null;
    },
    saveCopy: function (data) { if (readConn()) writeCopy(data); },
    readDrafts: function () { return readConn() ? JSON.parse(localStorage.getItem(LS_DRAFTS) || 'null') : null; },
    saveDrafts: function (d) {
      if (!readConn()) return;
      try { localStorage.setItem(LS_DRAFTS, JSON.stringify(d)); } catch (e) { /* no room: still kept while the app is open */ }
    },
    /** Settings → "Disconnect this device" */
    disconnect: function () {
      localStorage.removeItem(LS_CONN);
      localStorage.removeItem(LS_CACHE);
      localStorage.removeItem(LS_DRAFTS);
      location.reload();
    }
  };

  function setOffline(on) {
    var b = document.getElementById('offlineBar');
    if (!b) {
      if (!on) return;
      b = document.createElement('div');
      b.id = 'offlineBar';
      b.textContent = 'Offline: showing the last saved copy. Changes can\'t be saved until you are back online.';
      document.body.insertBefore(b, document.getElementById('app'));
    }
    b.hidden = !on;
  }

  // ------------------------------------------------------------ connect screen
  function showConnect(done, preset, msg) {
    var old = document.getElementById('connectScreen');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'connectScreen';
    el.innerHTML =
      '<div class="cs-inner">' +
      '<h2>Connect to your Google Sheet</h2>' +
      (msg ? '<div class="cs-err">' + msg + '</div>' : '') +
      '<p><b>Easiest:</b> open your Customer CRM Google Sheet on this device, go to the <b>Connect</b> tab and tap the link.</p>' +
      '<p class="cs-muted">On a phone, use the Google Sheets app. No Connect tab yet? On a computer, open the Sheet → menu <b>Customer CRM → Connect the app</b>.</p>' +
      '<label class="f"><span>Connect code</span><textarea id="csCode" rows="3" placeholder="Paste the code (or the whole link) from the Connect tab" autocomplete="off" spellcheck="false"></textarea></label>' +
      '<details' + (preset ? ' open' : '') + '><summary>Or enter URL and key by hand</summary>' +
      '<label class="f"><span>Web app URL</span><input type="text" id="csUrl" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>' +
      '<label class="f"><span>Connection key</span><input type="text" id="csKey" placeholder=" " autocomplete="off"></label></details>' +
      '<button id="csGo" class="btn primary block">Connect</button>' +
      '<div id="csOut" class="cs-err"></div>' +
      '<p class="cs-muted">Your data stays in your own Google Sheet. This device only keeps a copy to show when offline.</p></div>';
    document.body.appendChild(el);
    var $u = el.querySelector('#csUrl'), $k = el.querySelector('#csKey'), $out = el.querySelector('#csOut'), $go = el.querySelector('#csGo');
    if (preset) { $u.value = preset.u; $k.value = preset.k; }
    var $code = el.querySelector('#csCode');
    $code.addEventListener('input', function () {
      var d = decodeCode($code.value);
      if (d) { $u.value = d.u; $k.value = d.k; }
    });
    function tryConnect() {
      if ($code.value.trim() && !decodeCode($code.value)) { $out.textContent = 'That code is not complete. Copy the whole code from the Connect tab and paste it again.'; return; }
      var c = { u: $u.value.trim(), k: $k.value.trim() };
      if (!validUrl(c.u) || !c.k) { $out.textContent = 'Paste the connect code from your Sheet\'s Connect tab first.'; return; }
      $go.disabled = true; $go.textContent = 'Connecting…'; $out.textContent = '';
      post(c, 'ping').then(function (res) {
        if (res.apiError) throw new Error(res.apiError === 'auth' ? 'Wrong or old key. Use the latest link from the Connect tab.' : res.message);
        localStorage.setItem(LS_CONN, JSON.stringify(c));
        el.remove();
        done(c);
      }).catch(function (e) {
        $go.disabled = false; $go.textContent = 'Connect';
        $out.textContent = e.message;
      });
    }
    $go.onclick = tryConnect;
    if (preset) tryConnect();
  }

  // ------------------------------------------------------------ offline app shell
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    // The app opens from the saved screens, so a new version is ready only after it has started. Let the user switch when it suits.
    var hadOld = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadOld) { hadOld = true; return; }
      if (document.getElementById('newVersion')) return;
      var b = document.createElement('button');
      b.id = 'newVersion';
      b.textContent = 'New version ready. Tap to update';
      b.onclick = function () { location.reload(); };
      document.body.appendChild(b);
    });
  }
})();
