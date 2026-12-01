// Final product cutouts: transparent WebP, feathered rim.
//
// WHY (all measured, see .tmp-analyze/.tmp-trial/.tmp-edge results):
//   Source backdrop is rgb(247,255,244) everywhere. The WHITE garments sit
//   only a few units away from it, so they are nearly invisible:
//     white-tee-back   90.1% of pixels within 30 of the backdrop
//     white-sweatshirt 87.6%
//     white-tee-front  70.7%
//   vs black-tee.jpg at 54.7%. That is the reported "hard to see" problem.
//
//   The cut is a flood fill of the backdrop INWARD FROM THE BORDER, not a
//   "replace white pixels" pass, because the latter would delete the shirt
//   with the background. Measured centre-region swallowing:
//     tol 18 -> 0.0% on every photo   <- used here
//     tol 24 -> 90.7% on white-tee-back (catastrophic)
//     tol 32 -> 51.7% on white-tee-front (catastrophic)
//
//   The rim is feathered over 2px. Pixels just inside the cut are within
//   19-45 of the backdrop colour; left hard-edged they read as a pale fringe
//   around the black garments on a grey card. Feathering removes that.
//
// OUTPUT: public/images/products/*.webp with alpha. The originals .jpg are
// superseded and removed so the bundle does not ship both.

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'C:/Users/daron/.openclaw/workspace/projects/unda-a-hundy/site/public/images/products';
const TOL = 18;
const FEATHER = 2;

for (const file of fs.readdirSync(DIR).filter(f => /\.jpg$/i.test(f)).sort()) {
  const src = path.join(DIR, file);
  const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const idx = (x, y) => (y * w + x) * c;

  // Backdrop reference = per-channel median of the border ring.
  const chan = [[], [], []];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) {
    const o = idx(x, y); chan[0].push(data[o]); chan[1].push(data[o + 1]); chan[2].push(data[o + 2]);
  }
  for (let y = 0; y < h; y++) for (const x of [0, 1, w - 2, w - 1]) {
    const o = idx(x, y); chan[0].push(data[o]); chan[1].push(data[o + 1]); chan[2].push(data[o + 2]);
  }
  const bg = chan.map(a => { a.sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; });

  const dist = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = idx(x, y);
    dist[y * w + x] = Math.min(255, Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]));
  }

  // Flood fill the backdrop inward from the border.
  const isBg = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (isBg[p] || dist[p] > TOL) return;
    isBg[p] = 1; stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, 1); push(x, h - 2); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(1, y); push(w - 2, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }

  // Distance from each surviving pixel to the nearest background pixel.
  const depth = new Int32Array(w * h).fill(-1);
  const q = [];
  for (let i = 0; i < w * h; i++) if (isBg[i]) { depth[i] = 0; q.push(i); }
  let head = 0;
  while (head < q.length) {
    const p = q[head++], x = p % w, y = (p / w) | 0;
    const nd = depth[p] + 1;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const np = ny * w + nx;
      if (depth[np] !== -1) continue;
      depth[np] = nd; q.push(np);
    }
  }

  // Alpha: feathered over the first FEATHER pixels inside the cut.
  const rgba = Buffer.alloc(w * h * 4);
  let opaque = 0, centreKept = 0, centreTotal = 0;
  for (let p = 0; p < w * h; p++) {
    const o = p * c, qq = p * 4;
    rgba[qq] = data[o]; rgba[qq + 1] = data[o + 1]; rgba[qq + 2] = data[o + 2];
    if (isBg[p]) { rgba[qq + 3] = 0; continue; }
    const dp = depth[p];
    const a = dp >= FEATHER ? 255 : Math.round(255 * (dp / FEATHER));
    rgba[qq + 3] = a;
    if (a === 255) opaque++;
  }
  for (let y = (h * 0.35) | 0; y < (h * 0.65) | 0; y += 2)
    for (let x = (w * 0.35) | 0; x < (w * 0.65) | 0; x += 2) {
      centreTotal++;
      if (!isBg[y * w + x]) centreKept++;
    }

  const outName = file.replace(/\.jpg$/i, '.webp');
  const outPath = path.join(DIR, outName);
  await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 88, alphaQuality: 95, effort: 5 })
    .toFile(outPath);

  console.log(`--- ${file}`);
  console.log(`   backdrop removed ${(100 * isBg.reduce((a, b) => a + b, 0) / (w * h)).toFixed(1)}%   fully-opaque garment ${(100 * opaque / (w * h)).toFixed(1)}%`);
  console.log(`   centre retained ${(100 * centreKept / centreTotal).toFixed(1)}%`);
  console.log(`   -> ${outName}  ${(fs.statSync(outPath).size / 1024).toFixed(0)}KB`);
}

console.log('\ndone');
