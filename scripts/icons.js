// Draws the app icons (no dependencies): docs/icon-192.png, docs/icon-512.png
// Dark green background, beige contact card, orange person + bar.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GREEN = [31, 77, 58], BEIGE = [244, 239, 230], ORANGE = [232, 130, 42], INK = [47, 52, 55];

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
// colour at a point in a 1x1 unit square
function shade(u, v) {
  // card (inside the maskable safe zone: centre 80%)
  if (inRoundRect(u, v, 0.2, 0.28, 0.8, 0.72, 0.06)) {
    if ((u - 0.35) ** 2 + (v - 0.44) ** 2 <= 0.075 ** 2) return ORANGE;            // head
    if (inRoundRect(u, v, 0.255, 0.53, 0.445, 0.64, 0.05) && v <= 0.64) return ORANGE; // shoulders
    if (inRoundRect(u, v, 0.5, 0.39, 0.73, 0.43, 0.02)) return INK;
    if (inRoundRect(u, v, 0.5, 0.47, 0.68, 0.505, 0.017)) return [120, 124, 126];
    if (inRoundRect(u, v, 0.5, 0.56, 0.73, 0.61, 0.025)) return ORANGE;             // orange bar
    return BEIGE;
  }
  return GREEN;
}

function png(size) {
  const SS = 4, raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = shade((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
        r += c[0]; g += c[1]; b += c[2];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4, n = SS * SS;
      raw[o] = Math.round(r / n); raw[o + 1] = Math.round(g / n); raw[o + 2] = Math.round(b / n); raw[o + 3] = 255;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = function writeIcons(outDir) {
  for (const s of [192, 512]) fs.writeFileSync(path.join(outDir, 'icon-' + s + '.png'), png(s));
};
if (require.main === module) module.exports(path.join(__dirname, '..', 'docs'));
