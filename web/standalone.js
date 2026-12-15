/*
 * standalone.js — lets the same UI (src/App.html) run outside Apps Script.
 *
 * It provides google.script.run and google.script.history on top of
 * fetch() and the browser history. Calls go to the owner's Apps Script
 * web app (doPost in src/Api.js) with the device's connection key.
 *
 * Stored on this device (localStorage):
 *   crm_conn  = { u: web app URL, k: connection key }
 *   crm_cache = last getBootstrap result, shown read-only when offline
 */
(function () {
  var LS_CONN = 'crm_conn', LS_CACHE = 'crm_cache';
  var FNS = ['ping', 'getBootstrap', 'runSetup', 'saveCustomer', 'deleteCustomer', 'logFollowUp', 'saveTemplate', 'deleteTemplate',
    'saveDeal', 'deleteDeal', 'saveSettings', 'importContacts', 'exportData', 'importData'];

  function readConn() {
    try { var c = JSON.parse(localStorage.getItem(LS_CONN) || 'null'); return c && c.u && c.k ? c : null; } catch (e) { return null; }
  }
  function decodeCode(code) {
    try {
      var s = decodeURIComponent(code).replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      var j = JSON.parse(atob(s));
      return j && j.u && j.k ? { u: j.u, k: j.k } : null;
    } catch (e) { return null; }
  }
  function validUrl(u) { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u); }

  // A link from the Sheet's Connect tab: <app>#connect=<code>. Read it, then remove it from the address bar.
  var m = location.hash.match(/connect=([^&]+)/);
  var fromLink = m ? decodeCode(m[1]) : null;
  if (m) history.replaceState(null, '', location.pathname + location.search);
  if (fromLink) { // a new link always wins (e.g. after "Reset connection key")
    var had = readConn();
    if (had && had.u !== fromLink.u) localStorage.removeItem(LS_CACHE);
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
          showConnect(function () { location.reload(); }, null, res.message);
          return new Promise(function () {}); // wait for reconnect + reload
        }
        if (res.apiError) throw new Error(res.message);
        if (fn === 'getBootstrap') { try { localStorage.setItem(LS_CACHE, JSON.stringify(res.result)); } catch (e) {} }
        setOffline(false);
        return res.result;
      }, function (err) {
        if (err.network && fn === 'getBootstrap') {
          var cached = null;
          try { cached = JSON.parse(localStorage.getItem(LS_CACHE) || 'null'); } catch (e) {}
          if (cached) { setOffline(true); return cached; }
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
      setChangeHandler: function (fn) { window.addEventListener('popstate', function (e) { fn({ state: e.state }); }); }
    }
  };

  // Used by Settings → "Disconnect this device".
  window.CRM_DEVICE = {
    disconnect: function () {
      localStorage.removeItem(LS_CONN);
      localStorage.removeItem(LS_CACHE);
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
      '<details' + (preset ? ' open' : '') + '><summary>Or enter it by hand</summary>' +
      '<label>Web app URL<input id="csUrl" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off"></label>' +
      '<label>Connection key<input id="csKey" autocomplete="off"></label></details>' +
      '<button id="csGo" class="btn primary block">Connect</button>' +
      '<div id="csOut" class="cs-err"></div>' +
      '<p class="cs-muted">Your data stays in your own Google Sheet. This device only keeps a copy to show when offline.</p></div>';
    document.body.appendChild(el);
    var $u = el.querySelector('#csUrl'), $k = el.querySelector('#csKey'), $out = el.querySelector('#csOut'), $go = el.querySelector('#csGo');
    if (preset) { $u.value = preset.u; $k.value = preset.k; }
    function tryConnect() {
      var c = { u: $u.value.trim(), k: $k.value.trim() };
      if (!validUrl(c.u) || !c.k) { $out.textContent = 'Open the link from the Connect tab, or enter the Web app URL (ends with /exec) and the key.'; el.querySelector('details').open = true; return; }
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
  }
})();
