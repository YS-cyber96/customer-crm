// Local test of the STANDALONE app (docs/) without Google.
// Serves docs/ like GitHub Pages. With ?mock in the URL it also swaps fetch()
// for a fake Apps Script server (dev/mock-gas.js) whose key is "testkey".
// Run: npm run build && node dev/standalone-server.js -> http://localhost:5180/?mock
const http = require('http');
const fs = require('fs');
const path = require('path');

const docs = path.join(__dirname, '..', 'docs');
const PORT = 5180;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function fakeFetch() {
  const mock = fs.readFileSync(path.join(__dirname, 'mock-gas.js'), 'utf8');
  return `<script>
(function () {
  var realFetch = window.fetch, run = null;
  function mockRun() {
    if (!run) { var fake = {}; new Function('window', ${JSON.stringify(mock)})(fake); run = fake.google.script.run; }
    return run;
  }
  window.__mockOffline = localStorage.getItem('mock_offline') === '1';
  window.fetch = function (url, opts) {
    if (!/^https:\\/\\/script\\.google\\.com\\//.test(String(url))) return realFetch.apply(this, arguments);
    if (window.__mockOffline) return Promise.reject(new TypeError('Failed to fetch'));
    var req = JSON.parse(opts.body);
    function reply(o) { return new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
    if (req.key !== 'testkey') return Promise.resolve(reply({ apiError: 'auth', message: 'This device is not connected, or the key was reset.' }));
    if (req.fn === 'ping') return Promise.resolve(reply({ result: { ok: true } }));
    return new Promise(function (resolve) {
      var r = mockRun().withSuccessHandler(function (v) { resolve(reply({ result: v })); })
        .withFailureHandler(function (e) { resolve(reply({ apiError: 'server', message: e.message })); });
      r[req.fn].apply(r, req.args);
    });
  };
})();
</script>`;
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let file = path.join(docs, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
  if (!file.startsWith(docs) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  let body = fs.readFileSync(file);
  if (file.endsWith('index.html') && u.searchParams.has('mock')) body = body.toString().replace('<head>', '<head>' + fakeFetch());
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(body);
}).listen(PORT, () => console.log('Standalone app: http://localhost:' + PORT + '/?mock'));
