// Move the dev-only pages and assets in or out of the build.
//
// WHY THIS EXISTS
//   The scratch/decision pages (style-options, u99-options, option-c-proof,
//   mockups) and the mockup gallery images must NEVER appear in a
//   production build. They are internal review pages: they are not linked
//   from the nav, they reference internal comparison assets, and shipping
//   them publishes internal proofs on a public site.
//
//   A .gitignore entry does NOT protect a tracked file, and the three
//   original dev pages were already tracked. So the protection has to be
//   structural, not advisory.
//
// THE MODEL
//   dev/pages/*.astro   the SOURCE OF TRUTH, always in git
//   dev/assets/**       the SOURCE OF TRUTH for dev-only public assets
//
//   Before a build they are copied into the build path so they work. After
//   the build they are removed again. The production build never copies
//   them in, and PROVES they are absent from the output.
//
// CONTEXT
//   Netlify sets NETLIFY_CONTEXT to "production" for the production branch
//   (main) and "branch-deploy" for staging. Verified live on 2026-12-04
//   from the deploy list: the 26 main deploys all carry context=production
//   and the 14 staging deploys all carry context=branch-deploy.
//
//   Locally there is no NETLIFY_CONTEXT, which is treated as a dev build.
//
// USAGE
//   node tools/sync-dev-pages.mjs --prepare   set up for a build
//   node tools/sync-dev-pages.mjs --clean     remove from the build path
//   node tools/sync-dev-pages.mjs --status    report the current state
//
// The import paths are rewritten on the way in and out, because the dev
// pages live one directory deeper than the pages they are copied to.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV_PAGES = path.join(SITE, 'dev/pages');
const SRC_PAGES = path.join(SITE, 'src/pages');
const DEV_ASSETS = path.join(SITE, 'dev/assets');

const mode = process.argv[2] || '--status';

// The dev pages, always in git under dev/pages/.
const DEV_PAGES_LIST = ['style-options.astro', 'u99-options.astro', 'option-c-proof.astro', 'mockups.astro'];

// Each entry is [source dir under dev/assets, destination relative to public/].
//
// The mockups gallery is a special case: it is GENERATED from the OneDrive
// library by tools/stage-mockup-gallery.mjs, so there is no dev/assets
// source for it. It is still gitignored, but it still must not ship.
const DEV_ASSET_DIRS = [
  ['preview', path.join('images/products/lifestyle', 'preview')],
  ['proof', path.join('images/products/lifestyle', 'proof')],
  ['mockups', path.join('images/mockups')],
];

// A dev page imports from '../layouts/...' and '../data/...'. In dev/pages/
// that is one level too shallow, so the dev copy uses '../../src/...'.
const REWRITE_TO_SRC = s => s.replace(/from '(\.\.\/)+/g, "from '../../src/");
const REWRITE_FROM_SRC = s => s.replace(/from '(\.\.\/)+src\//g, "from '../");

function isProduction() {
  return (process.env.NETLIFY_CONTEXT || '') === 'production';
}

function copyPages(destDir) {
  const copied = [];
  for (const f of DEV_PAGES_LIST) {
    const src = path.join(DEV_PAGES, f);
    if (!fs.existsSync(src)) continue;
    let body = fs.readFileSync(src, 'utf8');
    body = destDir === SRC_PAGES ? REWRITE_FROM_SRC(body) : REWRITE_TO_SRC(body);
    fs.writeFileSync(path.join(destDir, f), body, 'utf8');
    copied.push(f);
  }
  return copied;
}

function removePages() {
  const removed = [];
  for (const f of DEV_PAGES_LIST) {
    const p = path.join(SRC_PAGES, f);
    if (fs.existsSync(p)) { fs.unlinkSync(p); removed.push(f); }
  }
  return removed;
}

function copyAssets() {
  const copied = [];
  for (const [srcName, destRel] of DEV_ASSET_DIRS) {
    const src = path.join(DEV_ASSETS, srcName);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(SITE, 'public', destRel);
    fs.mkdirSync(dest, { recursive: true });
    for (const f of fs.readdirSync(src)) {
      fs.copyFileSync(path.join(src, f), path.join(dest, f));
    }
    copied.push('dev/assets/' + srcName + ' -> public/' + destRel);
  }
  return copied;
}

function removeAssets() {
  const removed = [];
  for (const [srcName, destRel] of DEV_ASSET_DIRS) {
    const dest = path.join(SITE, 'public', destRel);
    if (!fs.existsSync(dest)) continue;
    fs.rmSync(dest, { recursive: true, force: true });
    removed.push('public/' + destRel);
  }
  return removed;
}

if (mode === '--status') {
  console.log('NETLIFY_CONTEXT : ' + (process.env.NETLIFY_CONTEXT || '(unset -> local dev)'));
  console.log('build is        : ' + (isProduction() ? 'PRODUCTION' : 'dev / staging'));
  console.log('');
  console.log('dev pages present in src/pages:');
  for (const f of DEV_PAGES_LIST) {
    console.log('   ' + f.padEnd(26) + (fs.existsSync(path.join(SRC_PAGES, f)) ? 'PRESENT' : 'absent'));
  }
  console.log('');
  console.log('dev assets present in public/:');
  for (const [srcName, destRel] of DEV_ASSET_DIRS) {
    const p = path.join(SITE, 'public', destRel);
    console.log('   ' + destRel.padEnd(40) + (fs.existsSync(p) ? 'PRESENT' : 'absent'));
  }
} else if (mode === '--prepare') {
  if (isProduction()) {
    const rp = removePages();
    const ra = removeAssets();
    console.log('PRODUCTION build - dev pages and assets are OUT of the build path.');
    console.log('  pages removed : ' + (rp.length ? rp.join(', ') : 'none were present'));
    console.log('  assets removed: ' + (ra.length ? ra.join(', ') : 'none were present'));
  } else {
    const cp = copyPages(SRC_PAGES);
    const ca = copyAssets();
    console.log('DEV build - dev pages and assets are IN the build path.');
    console.log('  pages copied  : ' + (cp.length ? cp.join(', ') : 'none'));
    console.log('  assets copied : ' + (ca.length ? ca.join(', ') : 'none'));
  }
} else if (mode === '--clean') {
  const rp = removePages();
  const ra = removeAssets();
  console.log('cleaned dev pages  : ' + (rp.length ? rp.join(', ') : 'nothing to remove'));
  console.log('cleaned dev assets : ' + (ra.length ? ra.join(', ') : 'nothing to remove'));
} else {
  console.error('unknown mode: ' + mode + ' (use --prepare, --clean, or --status)');
  process.exit(1);
}
