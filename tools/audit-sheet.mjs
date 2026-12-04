// RENDER the audit result as a contact sheet, so every classification can be
// checked by eye against the pixels it was derived from.
//
// Each tile is a ZOOMED CROP of the lockup region (not the whole photo),
// with the detections drawn over it:
//   green  = the divider bar
//   cyan   = the "99" pair
//   red    = the arc glyphs found below the 99
//   magenta= the cap logo box that was checked for gold
// The verdict is printed under the tile.
//
// ZOOMED CROPS MATTER: a whole 1024px photo scaled into a 300px tile
// renders the 49x22 lockup as 14x6 pixels - unreadable and unverifiable.
// The crop shows the lockup at 4-6x, which is the whole point.
//
// Usage: node tools/audit-sheet.mjs [--json FILE] [--out FILE]

import sharp from 'sharp';
import fs from 'fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIFE = path.join(SITE, 'public/images/products/lifestyle');

// --src audits a different folder so the contact sheet can be rendered
// for the GALLERY set (native source images) as well as the lifestyle
// set (the re-encoded images that ship on the site).
const srcArg = process.argv.indexOf('--src');
const SRC_DIR = srcArg > -1 ? path.resolve(process.argv[srcArg + 1]) : LIFE;
const OUT = path.join(SITE, 'work/audit');
fs.mkdirSync(OUT, { recursive: true });

const outArg = process.argv.indexOf('--out');
const OUTFILE = outArg > -1 ? process.argv[outArg + 1] : path.join(OUT, 'audit-sheet.png');
const jsonArg = process.argv.indexOf('--json');
const JSONF = jsonArg > -1 ? process.argv[jsonArg + 1] : path.join(OUT, 'audit9.json');

const results = JSON.parse(fs.readFileSync(JSONF, 'utf8'));

const CW = 300, CH = 300, COLS = 6, LBL = 30, PAD = 34;

const comps = [];
const rows = Math.ceil(results.length / COLS);
const totalW = COLS * CW, totalH = rows * (CH + LBL);

for (let i = 0; i < results.length; i++) {
  const r = results[i];
  const src = path.join(SRC_DIR, r.file);
  if (!fs.existsSync(src)) continue;

  const meta = await sharp(src).metadata();
  const sw = meta.width, sh = meta.height;

  // the region of interest: the bar + 99 + the arc band below, padded
  let rx0, ry0, rx1, ry1;
  if (r.n99) {
    const n = r.n99, b = r.bar;
    rx0 = Math.max(0, (b ? Math.min(b[0], n[0]) : n[0]) - 30);
    rx1 = Math.min(sw - 1, (b ? Math.max(b[2], n[2]) : n[2]) + 30);
    ry0 = Math.max(0, (b ? b[1] : n[1]) - 34);
    ry1 = Math.min(sh - 1, n[3] + 46);
  } else if (r.arcBox) {
    // a WORDMARK ROW: there is no 99, only the row of letters
    const a = r.arcBox;
    rx0 = Math.max(0, a[0] - 30);
    rx1 = Math.min(sw - 1, a[2] + 30);
    ry0 = Math.max(0, a[1] - 40);
    ry1 = Math.min(sh - 1, a[3] + 30);
  } else {
    rx0 = 0; ry0 = 0; rx1 = sw - 1; ry1 = sh - 1;
  }
  const cw = rx1 - rx0 + 1, ch = ry1 - ry0 + 1;

  // draw the boxes in SOURCE pixel coordinates, then scale with the crop
  const svg = [];
  const box = (x0, y0, x1, y1, color, label) => {
    if (!x0 && x0 !== 0) return;
    const lw = Math.max(2, Math.round(cw / 90));
    svg.push(`<rect x="${x0 - rx0}" y="${y0 - ry0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${color}" stroke-width="${lw}"/>`);
    if (label) {
      const fs2 = Math.max(11, Math.round(cw / 16));
      svg.push(`<text x="${x0 - rx0}" y="${Math.max(fs2 + 2, y0 - ry0 - 3)}" font-family="monospace" font-size="${fs2}" fill="${color}" stroke="#000" stroke-width="1" paint-order="stroke">${label}</text>`);
    }
  };
  if (r.bar) box(r.bar[0], r.bar[1], r.bar[2], r.bar[3], '#39FF6B', 'bar');
  if (r.n99) box(r.n99[0], r.n99[1], r.n99[2], r.n99[3], '#31D9FF', '99');
  if (r.arcBox) box(r.arcBox[0], r.arcBox[1], r.arcBox[2], r.arcBox[3], '#FF3B3B', 'arc');
  if (r.goldBox) box(r.goldBox[0], r.goldBox[1], r.goldBox[2], r.goldBox[3], '#FF44E0', 'gold');

  // crop, then draw the overlay ON TOP at the SAME scale
  const cropped = await sharp(src).extract({ left: rx0, top: ry0, width: cw, height: ch })
    .resize(CW, CH, { fit: 'fill', kernel: 'nearest' }).png().toBuffer();

  const overlaySvg = svg.length
    ? await sharp(Buffer.from(`<svg width="${cw}" height="${ch}">${svg.join('')}</svg>`),
        { density: 72 }).resize(CW, CH, { fit: 'fill', kernel: 'nearest' }).png().toBuffer()
    : null;

  const cellBuf = overlaySvg
    ? await sharp(cropped).composite([{ input: overlaySvg, left: 0, top: 0 }]).png().toBuffer()
    : cropped;

  const cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * (CH + LBL);
  comps.push({ input: cellBuf, left: cx, top: cy });

  const label = r.file.replace('.webp', '') + ' ' + r.verdict
    + (r.detector ? ' [' + r.detector + ']' : '')
    + (r.arc !== undefined ? ' arc=' + r.arc : '')
    + (r.capGold !== undefined ? ' gold=' + r.capGold : '');
  const color = r.verdict === 'USABLE' ? '#39FF6B' : r.verdict === 'REJECT' ? '#FF6060' : '#FFD24A';
  const esc = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  comps.push({
    input: Buffer.from(`<svg width="${CW}" height="${LBL}"><rect width="100%" height="100%" fill="#111"/>
      <text x="4" y="20" font-family="monospace" font-size="14" fill="${color}">${esc}</text></svg>`),
    left: cx, top: cy + CH,
  });
}

await sharp({ create: { width: totalW, height: totalH, channels: 3, background: '#000' } })
  .composite(comps).png().toFile(OUTFILE);

console.log('wrote ' + OUTFILE);
console.log('  tiles: ' + results.length + '   ' + totalW + 'x' + totalH);
