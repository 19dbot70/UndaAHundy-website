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

const ctx = process.env.NETLIFY_CONTEXT || '(unset -> local dev)';
const isProduction = ctx === 'production';

console.log('=== DEV-PAGE BUILD GUARD ===');
console.log('NETLIFY_CONTEXT : ' + ctx);
console.log('mode            : ' + (isProduction ? 'STRICT (production)' : 'REPORT ONLY (dev/staging)'));
console.log('dist/ html files checked : ' + htmlFiles.length);
console.log('dev routes guarded       : ' + DEV_ROUTES.join(', '));
console.log('dev assets guarded       : ' + DEV_ASSET_PATHS.length + ' folders');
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
