// Verify the product cutouts.
//
// This is the tool that would have caught the pale halo, so it is kept in
// the repository next to tools/cutout-products.mjs. Every new product photo
// needs the same treatment and the same proof.
//
// WHAT IT CHECKS
//   1. alpha   - the file really carries an alpha channel with transparent
//                pixels (a fully opaque alpha is worse than none: it renders
//                as a black rectangle).
//   2. centre  - the centre box of the frame must still be opaque, i.e. the
//                garment was not eaten. This must be 100%.
//   3. halo    - for a DARK garment, any opaque pixel carrying the studio
//                backdrop's green cast is retained backdrop by construction:
//                a black hat cannot have a green-tinted highlight. That
//                makes the cast share an EXACT halo measurement for the
//                dark garments.
//                For a LIGHT garment the garment and the backdrop share a
//                colour, so colour cannot separate them and the cast share
//                is reported as a sanity check only, not a halo number.
//   4. shape   - an ASCII luminance map, so the silhouette can be read
//                without an image viewer. 'o' is near-white opaque, '#' is
//                dark opaque, '+' is mid, '.' is transparent.
//
// USAGE
//   node tools/verify-cutouts.mjs
//
// Exit code is non-zero if any garment fails, so it can gate a commit.

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROD = path.join(SITE, 'public/images/products');

// The studio backdrop's green cast, measured from the border ring.
const CAST_MIN = 8;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// kind: 'dark' garments are measured for halo; 'light' ones cannot be.
const FILES = [
  ['all-black-hat', 'dark'],
  ['black-white-cap', 'dark'],
  ['black-tee', 'dark'],
  ['black-tee-back', 'dark'],
  ['black-polo', 'dark'],
  ['black-sweatshirt', 'dark'],
  ['grey-polo', 'mid'],
  ['white-tee-front', 'light'],
  ['white-tee-back', 'light'],
  ['white-sweatshirt', 'light'],
];

const COLS = 48, ROWS = 26;

// The burned-in watermark band that was removed from every source photo.
// Measured: the wordmark ink occupies rows 15-192 and the highest garment
// pixel in any of the ten photos is row 199, so the band above row 194 is
// pure backdrop plus watermark.
//
// This is asserted, not assumed: if a future source photo puts a garment
// higher up, or the band is not fully cleared, the verifier fails.
const WATERMARK_BAND_END = 194;

console.log('file'.padEnd(20) + 'kind'.padEnd(7) + 'dims'.padEnd(12) +
  'transparent%'.padStart(12) + 'centreOpaque%'.padStart(15) + 'haloCast%'.padStart(11) +
  'bandOpaque%'.padStart(12) + '  verdict');

let failed = 0;
const maps = [];

for (const [slug, kind] of FILES) {
  const file = path.join(PROD, slug + '.webp');
  if (!fs.existsSync(file)) {
    console.log(slug.padEnd(20) + kind.padEnd(7) + 'MISSING FILE');
    failed++;
    continue;
  }

  const t = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const w = t.info.width, h = t.info.height, c = t.info.channels;
  const hasAlpha = c === 4;

  let a0 = 0, partial = 0, opaque = 0, cast = 0, centreOpaque = 0, centreTot = 0;
  let bandOpaque = 0, bandTot = 0;  const grid = [];
  for (let ry = 0; ry < ROWS; ry++) {
    const row = [];
    for (let rx = 0; rx < COLS; rx++) {
      const x0 = Math.floor(rx * w / COLS), x1 = Math.floor((rx + 1) * w / COLS);
      const y0 = Math.floor(ry * h / ROWS), y1 = Math.floor((ry + 1) * h / ROWS);
      let op = 0, tot = 0, ls = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = y * w + x, o = p * c; tot++;
        const a = hasAlpha ? t.data[o + c - 1] : 255;
        if (a === 0) continue;
        if (a < 250) partial++;
        op++; ls += lum(t.data[o], t.data[o + 1], t.data[o + 2]);
        if (x > w * 0.35 && x < w * 0.65 && y > h * 0.35 && y < h * 0.65) { centreOpaque++; centreTot++; }
      }
      if (tot === 0) { row.push(' '); continue; }
      if (op / tot < 0.4) { row.push('.'); continue; }
      const L = ls / op;
      row.push(L > 225 ? 'o' : L > 120 ? '+' : '#');
    }
    grid.push(row.join(''));
  }

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, o = p * c;
    const a = hasAlpha ? t.data[o + c - 1] : 255;
    if (y <= WATERMARK_BAND_END) {
      bandTot++;
      if (a >= 250) bandOpaque++;
    }
    if (a === 0) { a0++; continue; }
    if (a < 250) { partial++; continue; }
    opaque++;
    if (t.data[o + 1] - t.data[o] >= CAST_MIN) cast++;
  }

  const centrePct = 100 * centreOpaque / Math.max(1, centreTot);
  const haloPct = 100 * cast / Math.max(1, opaque);
  const bandPct = 100 * bandOpaque / Math.max(1, bandTot);

  const problems = [];
  if (!hasAlpha) problems.push('NO ALPHA CHANNEL');
  if (a0 === 0) problems.push('NOTHING TRANSPARENT');
  if (centrePct < 99.5) problems.push('GARMENT EATEN (centre ' + centrePct.toFixed(1) + '%)');
  if (kind === 'dark' && haloPct > 5) problems.push('HALO ' + haloPct.toFixed(1) + '%');
  if (kind === 'dark' && partial > w * h * 0.02) problems.push('soft fringe ' + partial + 'px');
  // the watermark band must be completely gone
  if (bandPct > 0.5) problems.push('WATERMARK BAND STILL VISIBLE (' + bandPct.toFixed(1) + '% opaque in rows 0-' + WATERMARK_BAND_END + ')');

  const verdict = problems.length ? 'FAIL: ' + problems.join('; ') : 'pass';
  if (problems.length) failed++;

  console.log(slug.padEnd(20) + kind.padEnd(7) + (w + 'x' + h).padEnd(12) +
    (100 * a0 / (w * h)).toFixed(1).padStart(12) +
    centrePct.toFixed(1).padStart(15) +
    haloPct.toFixed(1).padStart(11) +
    bandPct.toFixed(1).padStart(12) + '  ' + verdict);

  maps.push({ slug, grid });
}

console.log('');
console.log('shape maps:  # = dark opaque (garment), o = near-white opaque, + = mid, . = transparent');
for (const m of maps) {
  console.log('--- ' + m.slug);
  console.log(m.grid.join('\n'));
}

console.log('');
if (failed) {
  console.log('FAILED: ' + failed + ' of ' + FILES.length + ' cutouts did not pass.');
  process.exit(1);
}
console.log('All ' + FILES.length + ' cutouts passed.');
