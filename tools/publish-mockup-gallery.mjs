// Publish the SELECTED mockups to the public site.
//
// WHY THIS EXISTS
//   The mockup library lives on OneDrive as 36 PNGs (43 MB). Astro can only
//   serve images from public/, and Astro copies public/ verbatim into dist/,
//   so committing the raw library would ship 43 MB on every deploy.
//
//   The local dev gallery (tools/stage-mockup-gallery.mjs -> public/images/
//   mockups/) exists to REVIEW the whole library. It is gitignored and must
//   never reach production - tools/verify-no-dev-in-build.mjs fails the
//   production build if it does.
//
//   THIS TOOL is the deliberate publishing path: it takes ONLY the files
//   Daron selected in tools/mockup-selection.json, converts them to
//   webp, and writes them to public/images/gallery/ where they are
//   committed to git and therefore ship.
//
//   The selection file is the ONLY thing that decides what is public. The
//   audit result (work/audit/audit9-src.json) supplies the mark
//   classification for the page labels.
//
// USAGE
//   node tools/publish-mockup-gallery.mjs            write the published set
//   node tools/publish-mockup-gallery.mjs --check    verify only, write nothing
//   node tools/publish-mockup-gallery.mjs --archive  move the unselected
//                                                    files to the archive dir
//
// The archive step MOVES files, it never deletes them. It is a separate
// flag so it can never happen by accident.

import sharp from 'sharp';
import fs from 'fs';
import path from 'node:path';
import { fileURLToPath } from 'url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELECTION = path.join(SITE, 'tools/mockup-selection.json');
const AUDIT_JSON = path.join(SITE, 'work/audit/audit9-src.json');
const OUT = path.join(SITE, 'public/images/gallery');
const OUT_FULL = path.join(OUT, 'full');
const OUT_HEAD = path.join(OUT, 'head');

const checkOnly = process.argv.includes('--check');
const doArchive = process.argv.includes('--archive');

const sel = JSON.parse(fs.readFileSync(SELECTION, 'utf8'));
const LIB = sel.libraryDir;
const ARCHIVE = sel.archiveDir;

// The measured audit, used for the mark label on each published image.
let AUDIT = new Map();
try {
  for (const r of JSON.parse(fs.readFileSync(AUDIT_JSON, 'utf8'))) {
    if (r.num === null || r.num === undefined) continue;
    AUDIT.set(String(r.num).padStart(2, '0'), r);
  }
} catch {
  console.warn('  (no measured audit at ' + AUDIT_JSON + ' - the page will label nothing)');
}

function classify(r) {
  if (!r) return 'unknown';
  if (r.verdict === 'USABLE') return 'clean';
  if (r.verdict === 'NO-MARK') return 'none';
  if (r.detector === 'wordmark') return 'wordmark';
  if (r.arc !== undefined && r.arc >= 4) return 'arc';
  if (r.capGold > 0) return 'gold';
  return 'unknown';
}

// A short human label for each published image.
//
// IMPORTANT: the label is derived ONLY from what the source filename itself
// states. The image(N).png family carries no descriptive information, so
// those get a neutral "Mockup NN" label rather than a description that
// would be a guess.
//
// This matters: an earlier draft of this tool labelled mock-43 as
// "Arced wordmark on the cap" while the MEASURED audit classified the very
// same file as clean. A guessed caption would have contradicted the badge
// right next to it. The badge comes from pixels; the caption comes from the
// filename; neither is allowed to impersonate the other.
function labelFor(file, num) {
  const base = file.replace(/\.(png|jpg|jpeg)$/i, '').replace(/^\d{2}\s*-\s*/, '');
  if (/^image(\b|[(_])/.test(base)) return 'Mockup ' + num;
  const named = {
    'all-black-trucker-cap-lifestyle-shot': 'Black trucker cap, lifestyle shot',
    'all-black-trucker-cap-on-multi-racial-man': 'Black trucker cap, man',
    'all-black-trucker-cap-on-multi-racial-man_800x800': 'Black trucker cap, man',
    'white-and-black-trucker-cap-on-multi-racial-woman': 'Black and white trucker cap, woman',
    'white-and-black-trucker-cap-on-multi-racial-woman_800x800': 'Black and white trucker cap, woman',
    'man-black-hoodie-black-white-cap': 'Black hoodie, black and white cap, man',
    'woman-black-hoodie-black-white-cap': 'Black hoodie, black and white cap, woman',
    'unda-a-hundy-signature-hat-diverse-lifestyle-mockup': 'Signature hat, lifestyle mockup',
    'unda-a-hundy-signature-hat-diverse-lifestyle-mockup_800x800': 'Signature hat, lifestyle mockup',
    'still-chasin-99-tee-front-no-white-line-': "Still Chasin' 99 tee, front",
    'still-chasin-99-tee-back': "Still Chasin' 99 tee, back",
    'Smiling Portrait in U99 Golf Tee': 'Portrait in the U99 golf tee',
    'daron-with-golf-club': 'Daron with a golf club',
  };
  return named[base] || base.replace(/[-_]+/g, ' ');
}

// ---------------------------------------------------------------------------
// CHECK: every selected file must exist in the library, and every library
// file must be accounted for by exactly one selection entry.
//
// An archive-listed file may have ALREADY been moved to the archive folder
// by a previous --archive run. That is a valid state, not an error, so the
// check looks in the library first and then in the archive.
// ---------------------------------------------------------------------------
const problems = [];
const keepFiles = new Set(sel.keep.map((k) => k.file));
const archiveFiles = new Set(sel.archive.map((k) => k.file));
for (const k of sel.keep) {
  if (!fs.existsSync(path.join(LIB, k.file))) problems.push('selected file missing from library: ' + k.file);
}
for (const a of sel.archive) {
  const inLib = fs.existsSync(path.join(LIB, a.file));
  const inArc = fs.existsSync(path.join(ARCHIVE, a.file));
  if (!inLib && !inArc) problems.push('archive-listed file missing from library AND archive: ' + a.file);
}
if (keepFiles.size !== sel.keep.length) problems.push('duplicate entries in keep[]');
if (archiveFiles.size !== sel.archive.length) problems.push('duplicate entries in archive[]');
for (const f of keepFiles) if (archiveFiles.has(f)) problems.push('file is in both keep and archive: ' + f);

const libFiles = fs.readdirSync(LIB).filter((f) => /\.(png|jpg|jpeg)$/i.test(f));
for (const f of libFiles) {
  if (!keepFiles.has(f) && !archiveFiles.has(f)) problems.push('library file is in NEITHER list: ' + f);
}
for (const f of [...keepFiles, ...archiveFiles]) {
  const inLib = libFiles.includes(f);
  const inArc = fs.existsSync(path.join(ARCHIVE, f));
  if (!inLib && !inArc) problems.push('selection names a file that is in neither the library nor the archive: ' + f);
}

if (problems.length) {
  console.log('SELECTION CHECK FAILED:');
  for (const p of problems) console.log('  - ' + p);
  process.exit(1);
}
console.log('selection check: ' + sel.keep.length + ' keep, ' + sel.archive.length + ' archive, ' + libFiles.length + ' library files, all accounted for');

// ---------------------------------------------------------------------------
// ARCHIVE: move the unselected files out of the library into the archive
// folder. This MOVES, it never deletes.
// ---------------------------------------------------------------------------
if (doArchive) {
  fs.mkdirSync(ARCHIVE, { recursive: true });
  let moved = 0, skipped = 0;
  for (const a of sel.archive) {
    const from = path.join(LIB, a.file);
    const to = path.join(ARCHIVE, a.file);
    if (!fs.existsSync(from)) {
      if (fs.existsSync(to)) { skipped++; continue; }
      console.log('  MISSING: ' + a.file);
      continue;
    }
    if (fs.existsSync(to)) {
      // Never overwrite an archived file. The library copy is the newer one.
      console.log('  ALREADY ARCHIVED (kept library copy): ' + a.file);
      skipped++;
      continue;
    }
    fs.renameSync(from, to);
    moved++;
  }
  console.log('archived ' + moved + ' file(s) to ' + ARCHIVE + (skipped ? ', ' + skipped + ' skipped' : ''));
  console.log('the library still holds ' + fs.readdirSync(LIB).filter((f) => /\.(png|jpg|jpeg)$/i.test(f)).length + ' file(s)');
  if (!checkOnly) process.exit(0);
}

if (checkOnly) {
  console.log('--check only: nothing written');
  process.exit(0);
}

// ---------------------------------------------------------------------------
// PUBLISH: convert the selected files and write the published manifest.
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT_FULL, { recursive: true });
fs.mkdirSync(OUT_HEAD, { recursive: true });

const entries = [];
let totalBytes = 0;

for (const k of sel.keep) {
  const src = path.join(LIB, k.file);
  if (!fs.existsSync(src)) {
    console.error('  MISSING, skipped: ' + k.file);
    continue;
  }
  const meta = await sharp(src).metadata();
  const slug = 'mock-' + k.num;

  // Full frame for the gallery grid.
  const fullOut = path.join(OUT_FULL, slug + '.webp');
  await sharp(src).resize(1000, 1000, { fit: 'inside' }).webp({ quality: 80 }).toFile(fullOut);

  // Head/cap band for judging the embroidery - this is the crop that shows
  // whether the mark is clean, arced, gold or missing.
  const top = Math.round(meta.height * 0.04);
  const hh = Math.round(meta.height * 0.42);
  const headOut = path.join(OUT_HEAD, slug + '.webp');
  await sharp(src)
    .extract({ left: 0, top, width: meta.width, height: hh })
    .resize(560, 560, { fit: 'inside' })
    .webp({ quality: 86 })
    .toFile(headOut);

  const audit = AUDIT.get(k.num);
  entries.push({
    num: k.num,
    slug,
    file: k.file,
    label: labelFor(k.file, k.num),
    why: k.why,
    mark: classify(audit),
    src: '/images/gallery/full/' + slug + '.webp',
    head: '/images/gallery/head/' + slug + '.webp',
    w: meta.width,
    h: meta.height,
    kb: Math.round(fs.statSync(src).size / 1024),
  });
  totalBytes += fs.statSync(fullOut).size + fs.statSync(headOut).size;
}

// Flag byte-identical files so the page can say so instead of looking broken.
const byHash = new Map();
for (const e of entries) {
  const p = path.join(OUT_FULL, e.slug + '.webp');
  const h = fs.readFileSync(p).length + ':' + fs.statSync(p).mtimeMs;
  // hash by content
  const crypto = await import('node:crypto');
  const hash = crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
  if (!byHash.has(hash)) byHash.set(hash, []);
  byHash.get(hash).push(e.num);
}
for (const [, nums] of byHash) {
  if (nums.length > 1) {
    for (const n of nums) {
      const e = entries.find((x) => x.num === n);
      if (e) e.duplicateOf = nums.filter((x) => x !== n);
    }
  }
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(entries, null, 2), 'utf8');

console.log('published ' + entries.length + ' mockup(s) to public/images/gallery/');
console.log('  payload: ' + (totalBytes / 1048576).toFixed(2) + ' MB');
const counts = {};
for (const e of entries) counts[e.mark] = (counts[e.mark] || 0) + 1;
console.log('  marks: ' + Object.entries(counts).map(([k, v]) => k + '=' + v).join(', '));
for (const e of entries) {
  console.log('  mock-' + e.num + '  ' + e.mark.padEnd(9) + e.why.padEnd(7) + ' ' + e.label + (e.duplicateOf ? '  (same image as mock-' + e.duplicateOf.join(', mock-') + ')' : ''));
}
