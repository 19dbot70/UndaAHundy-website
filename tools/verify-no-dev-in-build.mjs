// PROVE that the production build contains no dev-only pages or assets.
//
// This runs after `npm run build` in the Netlify build command. It is the
// last line of defence: if anything ever puts a dev page or a dev asset
// back into the build path, this FAILS THE BUILD instead of quietly
// publishing an internal proof page to undaahundy.com.
//
// What it checks:
//   1. No dev page produced a route in dist/.
//   2. No dev-only asset directory exists in dist/.
//   3. No dev page is referenced by any other built HTML.
//
// It also confirms the guard is in the right mode: on a production build it
// must find NOTHING, and it reports the context it ran under.
//
// Usage: node tools/verify-no-dev-in-build.mjs

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(SITE, 'dist');

// The dev pages and the routes they would create.
const DEV_ROUTES = [
  'style-options',
  'u99-options',
  'option-c-proof',
  'mockups',
];

// Dev-only asset paths, relative to public/.
const DEV_ASSET_PATHS = [
  'images/products/lifestyle/preview',
  'images/products/lifestyle/proof',
  'images/mockups',
];

const problems = [];
const notes = [];

// 1. dev routes must not exist as directories or html files
for (const r of DEV_ROUTES) {
  const candidates = [
    path.join(DIST, r),
    path.join(DIST, r + '.html'),
    path.join(DIST, r, 'index.html'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      problems.push('dev route present in dist/: ' + path.relative(DIST, c));
    }
  }
}

// 2. dev asset dirs must not exist
for (const a of DEV_ASSET_PATHS) {
  const p = path.join(DIST, a);
  if (fs.existsSync(p)) {
    problems.push('dev asset folder present in dist/: ' + a);
  }
}

// 3. no built HTML may reference a dev route or dev asset
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const htmlFiles = walk(DIST);
for (const f of htmlFiles) {
  const body = fs.readFileSync(f, 'utf8');
  for (const r of DEV_ROUTES) {
    if (body.includes('/' + r)) {
      problems.push('built page references dev route "/' + r + '": ' + path.relative(DIST, f));
    }
  }
  for (const a of DEV_ASSET_PATHS) {
    if (body.includes('/' + a)) {
      problems.push('built page references dev asset "' + a + '": ' + path.relative(DIST, f));
    }
  }
}

// 4. the sitemap must not list any dev route
const sitemapPath = path.join(DIST, 'sitemap-0.xml');
if (fs.existsSync(sitemapPath)) {
  const sm = fs.readFileSync(sitemapPath, 'utf8');
  for (const r of DEV_ROUTES) {
    if (sm.includes('/' + r)) problems.push('sitemap lists dev route "/' + r + '"');
  }
} else {
  notes.push('no sitemap-0.xml found (sitemap may be disabled)');
}

// 5. the PUBLISHED gallery must contain exactly the selected mockups.
//
// The published gallery is public by design (Daron curated it on
// 2026-12-06), so the guard cannot simply forbid it. What it CAN do is
// prove that the published set matches tools/mockup-selection.json exactly,
// so a file that was archived can never reappear in a deploy and a
// selected file can never go missing.
const SELECTION = path.join(SITE, 'tools/mockup-selection.json');
if (fs.existsSync(SELECTION)) {
  const sel = JSON.parse(fs.readFileSync(SELECTION, 'utf8'));
  const wantNums = sel.keep.map((k) => 'mock-' + k.num);
  const wantFiles = new Set(sel.keep.map((k) => k.file));

  const galleryDist = path.join(DIST, 'images/gallery');
  if (!fs.existsSync(galleryDist)) {
    if (wantNums.length) {
      problems.push('published gallery folder is missing from dist/ (expected ' + wantNums.length + ' images)');
    }
  } else {
    const gotFull = fs.readdirSync(path.join(galleryDist, 'full')).filter((f) => f.endsWith('.webp'));
    const gotNums = gotFull.map((f) => f.replace(/\.webp$/, '')).sort();

    for (const n of gotNums) {
      if (!wantNums.includes(n)) {
        problems.push('published gallery contains a file that is NOT in the selection: ' + n);
      }
    }
    for (const n of wantNums) {
      if (!gotNums.includes(n)) {
        problems.push('published gallery is missing a selected file: ' + n);
      }
    }

    // The manifest must agree with the selection too.
    const manPath = path.join(galleryDist, 'manifest.json');
    if (!fs.existsSync(manPath)) {
      problems.push('published gallery has no manifest.json');
    } else {
      const man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
      for (const e of man) {
        if (!wantFiles.has(e.file)) {
          problems.push('published gallery manifest lists an unselected file: ' + e.file);
        }
      }
      if (man.length !== wantNums.length) {
        problems.push('published gallery manifest has ' + man.length + ' entries, selection has ' + wantNums.length);
      }
    }
  }
} else {
  problems.push('tools/mockup-selection.json is missing - cannot verify the published gallery');
}

// 6. no ARCHIVED mockup may appear anywhere in the build.
//
// The archived files were moved out of the library on 2026-12-06. Their
// bytes are gone from public/, but this check catches the case where an
// archived image was copied back in under a different name.
const ARCHIVE_DIR = 'C:/Users/daron/OneDrive/Documents/UAH/Unda A Hundy Images/Archive - mockups not published';
if (fs.existsSync(ARCHIVE_DIR)) {
  const archivedNames = new Set(
    fs.readdirSync(ARCHIVE_DIR).filter((f) => /\.(png|jpg|jpeg)$/i.test(f)).map((f) => f.toLowerCase())
  );
  if (archivedNames.size) {
    const galleryFiles = [];
    const walkFiles = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walkFiles(p);
        else if (/\.(png|jpg|jpeg)$/i.test(e.name)) galleryFiles.push(p);
      }
    };
    walkFiles(path.join(DIST, 'images'));
    for (const f of galleryFiles) {
      if (archivedNames.has(path.basename(f).toLowerCase())) {
        problems.push('an ARCHIVED mockup is present in the build: ' + path.relative(DIST, f));
      }
    }
  }
}

const ctx = process.env.NETLIFY_CONTEXT || '(unset -> local dev)';
const isProduction = ctx === 'production';

console.log('=== DEV-PAGE BUILD GUARD ===');
console.log('NETLIFY_CONTEXT : ' + ctx);
console.log('mode            : ' + (isProduction ? 'STRICT (production)' : 'REPORT ONLY (dev/staging)'));
console.log('dist/ html files checked : ' + htmlFiles.length);
console.log('dev routes guarded       : ' + DEV_ROUTES.join(', '));
console.log('dev assets guarded       : ' + DEV_ASSET_PATHS.length + ' folders');
console.log('published gallery        : checked against tools/mockup-selection.json');
console.log('');

if (notes.length) {
  for (const n of notes) console.log('note: ' + n);
  console.log('');
}

if (problems.length) {
  if (isProduction) {
    console.log('FAIL - ' + problems.length + ' dev artefact(s) reached the PRODUCTION build output:');
    for (const p of problems) console.log('   - ' + p);
    console.log('');
    console.log('This build will be rejected. The production output must not contain');
    console.log('internal review pages. See tools/sync-dev-pages.mjs.');
    process.exit(1);
  }
  console.log('REPORT - ' + problems.length + ' dev artefact(s) present, which is EXPECTED on a dev build:');
  for (const p of problems) console.log('   - ' + p);
  console.log('');
  console.log('Not a failure: dev and staging builds are supposed to contain these.');
  process.exit(0);
}

console.log('PASS - no dev pages, no dev assets, no dev references, no dev sitemap entries.');
