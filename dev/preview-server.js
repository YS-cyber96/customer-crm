// Local preview of the UI WITHOUT Google (for development only).
// It stitches Index.html together and fakes google.script.run with
// in-memory data. Nothing here is pushed to Apps Script (only src/ is).
// Run: npm run preview  ->  http://localhost:5179
const http = require('http');
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');
const PORT = 5179;

function page() {
  let html = fs.readFileSync(path.join(src, 'Index.html'), 'utf8');
  html = html.replace(/<\?!=\s*include_\('(\w+)'\)\s*\?>/g, (_, name) =>
    name === 'LogicClient'
      ? fs.readFileSync(path.join(src, 'LogicClient.html'), 'utf8') + '<script>' + fs.readFileSync(path.join(__dirname, 'mock-gas.js'), 'utf8') + '</script>'
      : fs.readFileSync(path.join(src, name + '.html'), 'utf8'));
  // Apps Script adds this via doGet().addMetaTag(); without it phones render a 980px page.
  html = html.replace(/<head>/i, '<head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
  return html;
}

http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page());
}).listen(PORT, () => console.log('Preview: http://localhost:' + PORT));

