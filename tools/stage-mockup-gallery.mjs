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
// The review gallery shows ALL 36 files, published or not. On 2026-12-06
// Daron curated the library: 17 files were kept and published, 19 were
// moved to an archive folder. So this script reads from BOTH the library
// and the archive, otherwise archiving would silently shrink the review
// gallery and the unselected files would become unreviewable.
//
// Usage: node tools/stage-mockup-gallery.mjs

import sharp from 'sharp';
import fs from 'fs';
import path from 'node:path';

const SITE = 'C:/Users/daron/.openclaw/workspace/projects/unda-a-hundy/site';
const SRC = 'C:/Users/daron/OneDrive/Documents/UAH/Unda A Hundy Images/Lifestyle and mockups';
const ARCHIVE_SRC = 'C:/Users/daron/OneDrive/Documents/UAH/Unda A Hundy Images/Archive - mockups not published';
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

// The review gallery covers the whole library: the files still in the
// library folder PLUS the ones Daron moved to the archive on 2026-12-06.
// The archive copy wins if a file somehow exists in both places, because
// the archive is where the newest state lives after a move.
const files = [];
for (const dir of [SRC, ARCHIVE_SRC]) {
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(png|jpg|jpeg)$/i.test(f)) continue;
    const idx = files.findIndex((x) => x.name === f);
    if (idx >= 0) files[idx] = { name: f, dir };
    else files.push({ name: f, dir });
  }
}
files.sort((a, b) => a.name.localeCompare(b.name));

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

// THE MEASURED AUDIT.
//
// The hardcoded sets above only ever covered the 10 files in the
// 2026-12-02 hand audit. The v9 pixel audit (tools/audit-library9.mjs)
// measured ALL 36 gallery sources at native resolution, so the
// classification now comes from that file instead of a hand-kept list.
//
//   work/audit/audit9-src.json  is produced by:
//     node tools/audit-library9.mjs --dir work/audit/srcwebp \
//          --out work/audit/audit9-src.json
//
// If it is missing the gallery falls back to the old sets, so the page
// still renders.
const AUDIT_JSON = path.join(SITE, 'work/audit/audit9-src.json');
let AUDIT = null;
try {
  AUDIT = JSON.parse(fs.readFileSync(AUDIT_JSON, 'utf8'));
} catch {
  console.warn('  (no measured audit at ' + AUDIT_JSON + ' - falling back to the hand-audit sets)');
}

// Turn one audit row into the mark classification the gallery shows.
//
//   clean     the U99 mark, nothing arced under it - the usable ones
//   arc       an arced wordmark under the 99
//   gold      a GOLD logo instead of the white mark
//   wordmark  a wordmark row where the mark should be
//   none      no cap mark at all in the frame
function classify(r) {
  if (!r) return { mark: 'unknown', arc: 'unknown' };
  if (r.verdict === 'USABLE') return { mark: 'clean', arc: 'clean' };
  if (r.verdict === 'NO-MARK') return { mark: 'none', arc: 'none' };
  // REJECT
  if (r.detector === 'wordmark') return { mark: 'wordmark', arc: 'arc' };
  if (r.arc !== undefined && r.arc >= 4) return { mark: 'arc', arc: 'arc' };
  if (r.capGold > 0) return { mark: 'gold', arc: 'none' };
  return { mark: 'reject', arc: 'unknown' };
}
const AUDIT_BY_NUM = new Map();
if (AUDIT) for (const r of AUDIT) {
  if (r.num === null || r.num === undefined) continue;
  AUDIT_BY_NUM.set(String(r.num).padStart(2, '0'), r);
}

const manifest = [];

for (const f of files) {
  const fname = f.name;
  const src = path.join(f.dir, fname);
  const base = fname.replace(/\.(png|jpg|jpeg)$/i, '');
  const num = mockNumber(fname);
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

  const audited = AUDIT_BY_NUM.get(String(num).padStart(2, '0'));
  const cls = audited
    ? classify(audited)
    : { mark: 'unknown', arc: num ? (ARC_FREE.has(num) ? 'clean' : HAS_ARC.has(num) ? 'arc' : 'unknown') : 'n/a' };

  manifest.push({
    file: fname,
    archived: f.dir !== SRC,
    slug,
    num,
    src: '/images/mockups/full/' + slug + '.webp',
    head: '/images/mockups/head/' + slug + '.webp',
    w: meta.width,
    h: meta.height,
    kb: Math.round(fs.statSync(src).size / 1024),
    arc: cls.arc,
    mark: cls.mark,
    audited: !!audited,
    detector: audited ? audited.detector : null,
    n99: audited && audited.n99 ? audited.n99W + 'x' + audited.n99H : null,
    arcGlyphs: audited && audited.arc !== undefined ? audited.arc : null,
    capGold: audited && audited.capGold !== undefined ? audited.capGold : null,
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
  console.log('  ' + (m.num || '  -').padEnd(3) + String(m.mark).padEnd(9) + String(m.arc).padEnd(8) + ' ' + m.file + flag);
}
