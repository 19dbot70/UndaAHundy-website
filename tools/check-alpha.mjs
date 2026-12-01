// Check whether the lifestyle PNGs have MEANINGFUL transparency, and whether
// the WebP export preserved it.
//
// Why this matters: if the alpha channel carried real transparent pixels and
// the WebP flattened them, the mockups would render as black squares in the
// browser. If the alpha channel was present but fully opaque, dropping it is
// harmless and the smaller file is a win.
//
// The PNGs were reported as alpha=true for tee-front, tee-back,
// black-cap-shot and daron-golf, but the exported WebP files report
// alpha=false. That needs explaining before the page goes live.

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'C:/Users/daron/.openclaw/workspace/projects/unda-a-hundy/site/public/images/products/lifestyle';

async function alphaStats(file) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  let transparent = 0, partial = 0, opaque = 0, total = 0;
  let minA = 255, maxA = 0;
  for (let p = 0; p < w * h; p++) {
    const a = data[p * c + 3];
    total++;
    if (a === 0) transparent++;
    else if (a === 255) opaque++;
    else partial++;
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
  }
  return { total, transparent, partial, opaque, minA, maxA };
}

console.log('=== alpha content of the PNG sources ===');
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.png')).sort()) {
  const a = await alphaStats(path.join(DIR, f));
  const real = a.transparent + a.partial;
  console.log(
    `  ${f.padEnd(26)} transparent ${(100 * a.transparent / a.total).toFixed(1)}%  partial ${(100 * a.partial / a.total).toFixed(1)}%  opaque ${(100 * a.opaque / a.total).toFixed(1)}%  alphaRange ${a.minA}-${a.maxA}` +
    (real > 0 ? '   <-- REAL TRANSPARENCY' : '   (alpha channel present but fully opaque)')
  );
}

console.log('\n=== alpha in the exported WebP ===');
for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.webp')).sort()) {
  const m = await sharp(path.join(DIR, f)).metadata();
  const a = await alphaStats(path.join(DIR, f));
  console.log(
    `  ${f.padEnd(26)} ch=${m.channels} hasAlpha=${m.hasAlpha}  transparent ${(100 * a.transparent / a.total).toFixed(1)}%  partial ${(100 * a.partial / a.total).toFixed(1)}%`
  );
}
