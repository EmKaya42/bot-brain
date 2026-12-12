// Build step: draws the app icons as PNGs (no dependencies) so they don't have to be committed as binaries.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, pad) {
  const dots = ['#ff9f43', '#ff5d5d', '#a78bfa', '#3ddc97', '#ff9f43'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
  const raw = Buffer.alloc((size * 4 + 1) * size), bg = [20, 22, 27], s = size * (1 - 2 * pad), o = size * pad;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const u = (x - o) / s, v = (y - o) / s;
      let col = bg, a = 255;
      const r = 0.22, inside = u >= 0 && u <= 1 && v >= 0 && v <= 1 && !(
        (u < r && v < r && (u - r) ** 2 + (v - r) ** 2 > r * r) || (u > 1 - r && v < r && (u - 1 + r) ** 2 + (v - r) ** 2 > r * r) ||
        (u < r && v > 1 - r && (u - r) ** 2 + (v - 1 + r) ** 2 > r * r) || (u > 1 - r && v > 1 - r && (u - 1 + r) ** 2 + (v - 1 + r) ** 2 > r * r));
      if (!inside) a = pad ? 255 : 0;
      else {
        if (Math.abs(v - (0.7 - 0.45 * u)) < 0.018 && u > 0.18 && u < 0.82) col = [90, 169, 255];
        dots.forEach((c, i) => { if ((u - (0.19 + i * 0.155)) ** 2 + (v - 0.39) ** 2 < 0.058 ** 2) col = c; });
      }
      raw.set([...col, a], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(size, 0); ih.writeUInt32BE(size, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, 0));
writeFileSync('public/icons/icon-512.png', png(512, 0));
writeFileSync('public/icons/icon-maskable-512.png', png(512, 0.1));
writeFileSync('public/icons/apple-touch-icon.png', png(180, 0));
console.log('icons written');
