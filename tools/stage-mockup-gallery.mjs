// Stage the full UAH mockup library for the local dev gallery.
//
// The library lives on OneDrive and Astro can only serve from public/.
// Rather than copy 43 MB of PNGs into the repo (which would then ship in
// every deploy, since Astro copies public/ verbatim), this script:
//
//   1. converts each library file to a display-sized WebP
//   2. writes a head/cap-band crop for embroidery judgement
//   3. writes a manifest JSON the gallery page reads
//
// The output folder is gitignored (see .gitignore), so none of this can
// reach a deploy by accident.
//
// Usage: node tools/stage-mockup-gallery.mjs

import sharp from 'sharp';
import fs from 'fs';
import path from 'node:path';

const SITE = 'C:/Users/daron/.openclaw/workspace/projects/unda-a-hundy/site';
const SRC = 'C:/Users/daron/OneDrive/Documents/UAH/Unda A Hundy Images/Lifestyle and mockups';
const OUT = path.join(SITE, 'public/images/mockups');
const OUT_FULL = path.join(OUT, 'full');
const OUT_HEAD = path.join(OUT, 'head');

fs.mkdirSync(OUT_FULL, { recursive: true });
fs.mkdirSync(OUT_HEAD, { recursive: true });

// The library file names carry the mock-NN number that maps to the site's
// mock-NN.webp copies. Pull it out so the gallery can label them and so
// we can mark which ones were used for the installed lifestyle caps.
//
//   "42 - image(5).png"                  -> 42
//   "31 - image(10).png"                 -> 31
//   "27 - all-black-trucker-cap-...png"  -> 27
//   "00 - Smiling Portrait in U99 ...png" -> 00
//   "image.png" / "image(1).png"         -> number comes from the image(
//
// The authoritative mapping is the one proven byte-identical on 2026-12-04:
//   30 -> 30 - image(1).png
//   31 -> 31 - image(10).png
//   32 -> 32 - image(11).png
//   ... 39 -> 39 - image(2).png, 40 -> 40 - image(3).png, 41 -> 41 - image(4).png,
//   42 -> 42 - image(5).png, 43 -> 43 - image(6).png, 44 -> 44 - image(7).png,
//   45 -> 45 - image(8).png, 46 -> 46 - image(9).png, 47 -> 47 - image.png,
//   48..52 -> their uuid files.
// A leading "NN - " prefix is present for the image(N).png family, so the
// prefix is the number. The named files keep their own prefix.

const files = fs.readdirSync(SRC).filter(f => /\.(png|jpg|jpeg)$/i.test(f)).sort();

function mockNumber(fname) {
  const m = fname.match(/^(\d{2})\s*-\s*/);
  if (m) return m[1];
  // no numeric prefix: these are the named lifestyle shots
  return null;
}

// Which library files were installed as the three lifestyle caps on
// 2026-12-02 (commit ed623fc). Verified 2026-12-04 by pixel difference.
const INSTALLED = {
  '42': { out: 'black-cap-man.webp',  note: 'installed - black cap, man' },
  '32': { out: 'black-cap-shot.webp', note: 'installed - black & white cap, man' },
  '31': { out: 'bw-cap-woman.webp',   note: 'installed - black & white cap, woman' },
};

// The 2026-12-02 audit classified these as ARC-FREE, i.e. already carrying
// the clean U99 mark with nothing arced under the 99.
const ARC_FREE = new Set(['42', '43', '31', '32']);
// The audit classified these as HAVING the arc wordmark under the 99.
const HAS_ARC = new Set(['41', '50', '49', '46', '52', '45']);

const manifest = [];

for (const f of files) {
  const src = path.join(SRC, f);
  const base = f.replace(/\.(png|jpg|jpeg)$/i, '');
  const num = mockNumber(f);
  const slug = (num ? 'mock-' + num : base)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const fullOut = path.join(OUT_FULL, slug + '.webp');
  const headOut = path.join(OUT_HEAD, slug + '.webp');

  const meta = await sharp(src).metadata();

  // Display copy: fit inside 900x900, webp q82. Keeps the embroidery
  // legible while cutting the payload a long way down.
  await sharp(src)
    .resize(900, 900, { fit: 'inside' })
    .webp({ quality: 82 })
    .toFile(fullOut);

  // Head/cap band: top 42% of the frame, which is where the hat embroidery
  // and the face live.
  const top = Math.round(meta.height * 0.04);
  const hh = Math.round(meta.height * 0.42);
  await sharp(src)
    .extract({ left: 0, top, width: meta.width, height: hh })
    .resize(900, 900, { fit: 'inside' })
    .webp({ quality: 88 })
    .toFile(headOut);

  manifest.push({
    file: f,
    slug,
    num,
    src: '/images/mockups/full/' + slug + '.webp',
    head: '/images/mockups/head/' + slug + '.webp',
    w: meta.width,
    h: meta.height,
    kb: Math.round(fs.statSync(src).size / 1024),
    arc: num ? (ARC_FREE.has(num) ? 'clean' : HAS_ARC.has(num) ? 'arc' : 'unknown') : 'n/a',
    installed: INSTALLED[num] ? INSTALLED[num].out : null,
    installedNote: INSTALLED[num] ? INSTALLED[num].note : null,
  });
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

const totalFull = fs.readdirSync(OUT_FULL).reduce((s, f) => s + fs.statSync(path.join(OUT_FULL, f)).size, 0);
const totalHead = fs.readdirSync(OUT_HEAD).reduce((s, f) => s + fs.statSync(path.join(OUT_HEAD, f)).size, 0);

console.log('staged ' + manifest.length + ' library files');
console.log('  full : ' + (totalFull / 1048576).toFixed(1) + ' MB');
console.log('  head : ' + (totalHead / 1048576).toFixed(1) + ' MB');
console.log('  manifest: ' + path.join(OUT, 'manifest.json'));
console.log('');
console.log('arc classification:');
for (const m of manifest) {
  const flag = m.installed ? '  <== INSTALLED' : '';
  console.log('  ' + (m.num || '  -').padEnd(3) + m.arc.padEnd(8) + ' ' + m.file + flag);
}
