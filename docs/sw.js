// Service worker: lets the app open without internet (the screens only).
// Customer data is never cached here; it goes straight to the Google Sheet.
var CACHE = 'crm-shell-202612280958';
var SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { 
    // 'reload': skip the browser's own cache, which could still hold the previous version
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function fromNetwork(req, key) {
  // "no-cache": always ask GitHub if there is a newer version (cheap 304 when not)
  return fetch(req, { cache: 'no-cache' }).then(function (res) {
    if (!res.ok) return res;
    var copy = res.clone();
    return caches.open(CACHE).then(function (c) { return c.put(key, copy); }).then(function () { return res; }, function () { return res; });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // The app page: saved copy first (opens at once), newer one fetched for next time.
  // Always kept under one name, so a ?connect= link (it holds the key) is never stored.
  if (req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname)) {
    var net = fromNetwork('index.html', 'index.html');
    e.waitUntil(net.catch(function () {}));
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match('index.html'); }).then(function (hit) { return hit || net; }));
    return;
  }

  // Icons and manifest: network first, saved copy when offline.
  e.respondWith(fromNetwork(req, req).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || Response.error(); });
  }));
});
