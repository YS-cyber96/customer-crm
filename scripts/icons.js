// App icons -> docs/icon-192.png, docs/icon-512.png
// Source: web/logo-source.png (square). Android crops icons to a circle or
// rounded square, so the logo's own border and rounded corners are replaced by
// stretching the background colour from just inside the tile to the edges
// (the artwork itself does not move). Then it is shrunk to each size.
const fs = require('fs');
const path = require('path');
const P = require('./png');

const SRC = path.join(__dirname, '..', 'web', 'logo-source.png');

function fullBleed(img) {
  const { w, h, px } = img;
  const lum = (x, y) => { const i = (y * w + x) * 4; return px[i] + px[i + 1] + px[i + 2]; };
  const cx = w >> 1, cy = h >> 1, dark = 30;
  // the tile's straight edges (first non-black pixel from each side, through the middle)
  let l = 0; while (l < cx && lum(l, cy) < dark) l++;
  let r = w - 1; while (r > cx && lum(r, cy) < dark) r--;
  let t = 0; while (t < cy && lum(cx, t) < dark) t++;
  let b = h - 1; while (b > cy && lum(cx, b) < dark) b--;
  // how far the rounded corner reaches in along the diagonal
  let d = 0; while (d < cx && lum(l + d, t + d) < dark) d++;
  const inset = Math.round(d * 1.15) + 4; // a little extra to skip the edge shading
  const x0 = l + inset, x1 = r - inset, y0 = t + inset, y1 = b - inset;
  const out = Buffer.from(px);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue;
    const sx = Math.min(Math.max(x, x0), x1), sy = Math.min(Math.max(y, y0), y1);
    px.copy(out, (y * w + x) * 4, (sy * w + sx) * 4, (sy * w + sx) * 4 + 4);
    out[(y * w + x) * 4 + 3] = 255;
  }
  return { w, h, px: out, box: [x0, y0, x1, y1] };
}

module.exports = function writeIcons(outDir) {
  const img = fullBleed(P.decode(fs.readFileSync(SRC)));
  for (const s of [192, 512]) fs.writeFileSync(path.join(outDir, 'icon-' + s + '.png'), P.encode(P.resize(img, s)));
  return img.box;
};
if (require.main === module) console.log('kept box', module.exports(path.join(__dirname, '..', 'docs')));
