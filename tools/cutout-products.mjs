// Rebuild the product cutouts using a MODELLED background.
//
// WHY THE EARLIER CUTOUTS WERE WRONG (found by measurement, 13:52):
//   The border-flood at tolerance 18 removed only 44.7% of the image and left
//   66.6% of the REMAINING opaque area still at backdrop brightness. The
//   backdrop is not flat: it is a soft studio gradient with shading that
//   exceeds a fixed tolerance, so the flood leaked and the cutout carried a
//   pale rectangle around the product. That is very likely a big part of why
//   the first gallery looked wrong.
//
//   Cross-check on the source: all-black-hat.jpg is only ~19% "strongly
//   different" pixels, but the old cutout left ~55% opaque. It was keeping
//   backdrop.
//
// THE FIX: model the backdrop instead of assuming it is flat.
//   1. Sample the image border ring.
//   2. Least-squares fit a bilinear surface
//        bg(x, y) = a + b*u + c*v + d*u*v        u = x/w, v = y/h
//      to those samples. A studio gradient is well described by this.
//   3. Distance of each pixel from the MODELLED backdrop.
//   4. Flood the backdrop inward from the border at that distance. The
//      garment stops the fill.
//   5. Clear enclosed pockets that are still backdrop-coloured.
//   6. Feather 2px.
//
// Why this is better than a histogram threshold: the earlier threshold
// version failed on exactly the hard cases. On the black hat it picked the
// wrong peak (244, the backdrop's own shoulder) and thresholded at 251, so it
// barely cut anything. Here the distance is measured against a per-pixel
// backdrop estimate, so shading does not matter.
//
// Verify per file:
//   - opaque share should land near the "strongly different" share of the
//     source, not wildly above it
//   - centre retention must be 100% (the garment was not eaten)
//   - for DARK garments, the opaque area must not be mostly backdrop-bright
//     (a white garment legitimately is, so that check is dark-only)

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'C:/Users/daron/.openclaw/workspace/projects/unda-a-hundy/site';
const PROD = path.join(SITE, 'public/images/products');
const SRC = path.join(process.env.USERPROFILE, 'OneDrive', 'Documents', 'UAH', 'Unda A Hundy Images', 'Product photos');

const FILES = [
  ['08 - All Black Hat.jpg', 'all-black-hat', 'dark'],
  ['13 - Black and white cap .jpg', 'black-white-cap', 'dark'],
  ['12 - Black Tee.jpg', 'black-tee', 'dark'],
  ['09 - Black Back Tee.jpg', 'black-tee-back', 'dark'],
  ['59 - White Tee Front.jpg', 'white-tee-front', 'light'],
  ['58 - White Back Tee.jpg', 'white-tee-back', 'light'],
  ['10 - Black Polo.jpg', 'black-polo', 'dark'],
  ['16 - Grey Polo.jpg', 'grey-polo', 'mid'],
  ['11 - Black Sweatshirt.jpg', 'black-sweatshirt', 'dark'],
  ['26 - White_Sweatshirt.jpg', 'white-sweatshirt', 'light'],
];

// --- backdrop model ---
//
// MEASURED 2026-12-07 (black-tee, mid scanline):
//   the backdrop ramps R 236 -> 218 going inward from the left edge, and the
//   bilinear model's residual climbs 17.6 -> 43.1. With TOL 18 the flood
//   stalls within a few pixels of the frame edge, so the entire interior
//   backdrop survives as opaque - that is the pale halo.
//
// Two changes fix it, both driven by measurement rather than taste:
//
// 1. DEGREE 2 instead of degree 1. The backdrop is a soft studio VIGNETTE
//    that a bilinear surface cannot follow. Measured interior-backdrop
//    coverage within tolerance: bilinear 4.9%, quadratic 40.9%. A quadratic
//    is enough; cubic and above were no better (40.9 / 39.4 / 44.5 / 50.1).
//
// 2. TOL 12 instead of 18. With the better model the tolerance can tighten.
//    TOL 12 keeps centre retention at 100%; TOL 24 drops it to 77%.
//
// 3. CAST_MIN. The studio backdrop is a near-white with a GREEN cast
//    (measured G-R = +8 on the border ring, +17 further in). Every garment
//    is NEUTRAL (G-R between -1 and +2 in the centre patch). A shadow cast
//    on the backdrop keeps the green even as its luminance drops, so the
//    cast recognises shadowed backdrop that the model residual cannot reach.
//
// Measured over all ten photos:
//   bilinear d1 tol18 (previous): centre 100%, dark-garment halo 35.7%
//   quadratic d2 tol12 | cast>=8:  centre 100%, dark-garment halo  3.3%
const DEG = 2;
const TOL = 12;
const CAST_MIN = 8;

// --- the burned-in watermark band ---
//
// Every source photo carries a "Citizens of the Internet" wordmark burned
// into the backdrop at the top of the frame.
//
// It is INK, not backdrop, so the border flood cannot remove it: the flood
// stops at the wordmark's edge and the wordmark survives as an opaque band
// floating above the garment. That band is what was visible in the cutouts.
//
// Measured across the ten sources:
//   - the wordmark's ink occupies rows 15-192
//   - the highest GARMENT pixel in any of the ten photos is row 199
// So rows 0-194 are backdrop plus watermark in every photo, and replacing
// them with the modelled backdrop turns the band into ordinary backdrop
// that the flood removes like anything else.
//
// The band stops 5 rows ABOVE the highest garment pixel, so no garment is
// touched. tools/verify-cutouts.mjs asserts that the band comes out fully
// transparent and that no garment is clipped.
const WATERMARK_BAND_END = 194;

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// --- least squares fit of a degree-DEG polynomial surface ---
//
// The coefficient count and the right-hand-side array length MUST match.
// A degree-1 fit of a + b*u + c*v + d*u*v has FOUR unknowns, so it needs
// FOUR right-hand-side slots.
//
// This was a 3-slot array. `B[3] += row[3] * val` then computed
// `undefined + number` = NaN, the Gaussian elimination propagated NaN into
// every coefficient, `dist` became NaN across the whole frame, the
// Uint8Array stored 0 for every pixel, and the border flood consumed the
// entire image. The script reported "opaque 0.0% / centre kept 0.0%" for
// EVERY garment and wrote 3KB empty files.
//
// NOTE: the RHS length is now derived from the basis size, so the two can
// never drift apart again.
function fitPoly(samples, deg) {
  const n = (deg + 1) * (deg + 1);
  const A = Array.from({ length: n }, () => new Float64Array(n));
  const B = new Float64Array(n);
  for (const { u, v, val } of samples) {
    const row = [];
    for (let i = 0; i <= deg; i++) for (let j = 0; j <= deg; j++) row.push(Math.pow(u, i) * Math.pow(v, j));
    for (let i = 0; i < n; i++) {
      B[i] += row[i] * val;
      for (let j = 0; j < n; j++) A[i][j] += row[i] * row[j];
    }
  }
  // Gaussian elimination with partial pivoting.
  const M = Array.from({ length: n }, (_, i) => {
    const r = new Float64Array(n + 1);
    for (let j = 0; j < n; j++) r[j] = A[i][j];
    r[n] = B[i];
    return r;
  });
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[piv][i])) piv = k;
    [M[i], M[piv]] = [M[piv], M[i]];
    const pv = M[i][i];
    if (Math.abs(pv) < 1e-12) return null;
    for (let j = i; j <= n; j++) M[i][j] /= pv;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = M[k][i];
      if (!f) continue;
      for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
    }
  }
  return M.map(r => r[n]);
}

function evalPoly(coef, u, v, deg) {
  if (!coef) return 0;
  let k = 0, s = 0;
  for (let i = 0; i <= deg; i++) for (let j = 0; j <= deg; j++) s += coef[k++] * Math.pow(u, i) * Math.pow(v, j);
  return s;
}

async function rebuild(srcName, outBase, kind) {
  const src = path.join(SRC, srcName);
  const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;

  // --- fit the backdrop per channel ---
  const models = [];
  for (let ch = 0; ch < 3; ch++) {
    const samples = [];
    const edge = 2;
    // The TOP border ring carries the watermark, so it must not be used to
    // fit the backdrop - it would drag the model down over the wordmark and
    // the wordmark would then survive as a difference from the model.
    //
    // Fit from the BOTTOM ring and the side columns BELOW the watermark band
    // instead. Those are pure backdrop, and the quadratic surface is fitted
    // over the whole frame anyway, so the top of the frame is still
    // extrapolated smoothly.
    const topClean = WATERMARK_BAND_END + 6;
    for (let x = 0; x < w; x += 2) {
      for (const y of [h - 1 - edge, h - 2, h - 1]) {
        const o = (y * w + x) * c;
        samples.push({ u: x / w, v: y / h, val: data[o + ch] });
      }
    }
    for (let y = topClean; y < h; y += 2) {
      for (const x of [0, 1, edge, w - 1 - edge, w - 2, w - 1]) {
        const o = (y * w + x) * c;
        samples.push({ u: x / w, v: y / h, val: data[o + ch] });
      }
    }
    models.push(fitPoly(samples, DEG));
  }

  // --- erase the burned-in watermark band ---
  //
  // See WATERMARK_BAND_END above for the measurement behind this.
  const pix = Buffer.from(data);
  for (let y = 0; y <= WATERMARK_BAND_END && y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w, o = (y * w + x) * c;
      for (let ch = 0; ch < 3; ch++) {
        const m = evalPoly(models[ch], u, v, DEG);
        pix[o + ch] = m < 0 ? 0 : m > 255 ? 255 : Math.round(m);
      }
    }
  }

  const dist = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      let d = 0;
      for (let ch = 0; ch < 3; ch++) {
        const bg = evalPoly(models[ch], u, v, DEG);
        const o = (y * w + x) * c;
        d += Math.abs(pix[o + ch] - bg);
      }
      dist[y * w + x] = Math.min(255, Math.round(d));
    }
  }

  // --- flood the backdrop inward from the border ---
  //
  // A pixel counts as backdrop if EITHER the model residual is small OR it
  // carries the studio backdrop's green cast. The cast term is what lets the
  // flood cross SHADOWED backdrop: a shadow drops the luminance but keeps
  // the green, so the residual grows past TOL while the cast stays high.
  //
  // The flood is connectivity-constrained from the frame edge, so a greenish
  // highlight on a garment is only removed if it is actually joined to the
  // backdrop by a chain of backdrop pixels.
  const isBackdrop = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, o = p * c;
      const cast = pix[o + 1] - pix[o];
      isBackdrop[p] = (dist[p] <= TOL || cast >= CAST_MIN) ? 1 : 0;
    }
  }

  const keep = new Uint8Array(w * h).fill(1);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (!keep[p] || !isBackdrop[p]) return;
    keep[p] = 0; stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, 1); push(x, h - 2); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(1, y); push(w - 2, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }

  // --- clear enclosed pockets of backdrop colour ---
  const seen = new Uint8Array(w * h);
  let pockets = 0, pocketPx = 0;
  for (let i = 0; i < w * h; i++) {
    if (!keep[i] || seen[i]) continue;
    const st = [i]; seen[i] = 1;
    const comp = [];
    while (st.length) {
      const p = st.pop(); comp.push(p);
      const x = p % w, y = (p / w) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (keep[np] && !seen[np]) { seen[np] = 1; st.push(np); }
      }
    }
    if (comp.length / (w * h) > 0.22) continue;
    let close = 0;
    for (const p of comp) if (dist[p] <= 45 || isBackdrop[p]) close++;
    if (close / comp.length >= 0.85) {
      for (const p of comp) keep[p] = 0;
      pockets++; pocketPx += comp.length;
    }
  }

  // --- feathered alpha ---
  const depth = new Int32Array(w * h).fill(-1);
  const q = [];
  for (let i = 0; i < w * h; i++) if (!keep[i]) { depth[i] = 0; q.push(i); }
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

  const rgba = Buffer.alloc(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const o = p * c, qq = p * 4;
    rgba[qq] = pix[o]; rgba[qq + 1] = pix[o + 1]; rgba[qq + 2] = pix[o + 2];
    rgba[qq + 3] = keep[p] ? (depth[p] >= 2 ? 255 : Math.round(255 * Math.max(0, depth[p]) / 2)) : 0;
  }

  const out = path.join(PROD, outBase + '.webp');
  await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 95, effort: 5 }).toFile(out);

  // --- verify ---
  //
  // HALO METRIC: for a DARK garment, any opaque pixel that carries the
  // studio backdrop's green cast (G-R >= CAST_MIN) is retained backdrop by
  // construction - a black hat cannot have a green-tinted highlight. That
  // makes the cast share an exact halo measurement for the dark garments.
  //
  // The old "backdrop-bright" check (luminance > 235) is meaningless for the
  // light garments, because a white garment IS bright. So it is only
  // reported for the dark ones, and there the cast metric is used instead.
  let opaque = 0, strongSrc = 0, castOpaque = 0, bright = 0;
  for (let p = 0; p < w * h; p++) {
    const o = p * c;
    if (dist[p] > 60) strongSrc++;
    const a = rgba[p * 4 + 3];
    if (a === 255) {
      opaque++;
      const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
      if (g - r >= CAST_MIN) castOpaque++;
      if (lum(r, g, b) > 235) bright++;
    }
  }
  let kept = 0, tot = 0;
  for (let y = (h * 0.35) | 0; y < (h * 0.65) | 0; y += 2)
    for (let x = (w * 0.35) | 0; x < (w * 0.65) | 0; x += 2) { tot++; if (keep[y * w + x]) kept++; }

  console.log(`--- ${outBase}  [${kind}]`);
  console.log(`   pockets cleared ${pockets} (${pocketPx}px)`);
  console.log(`   opaque ${(100 * opaque / (w * h)).toFixed(1)}%   vs source "strongly different" ${(100 * strongSrc / (w * h)).toFixed(1)}%`);
  console.log(`   centre kept ${(100 * kept / tot).toFixed(1)}%${kind === 'light' ? '   <-- must be 100' : ''}`);
  console.log(`   opaque carrying the backdrop cast: ${(100 * castOpaque / Math.max(1, opaque)).toFixed(1)}%${kind === 'dark' ? '   <-- HALO, must be low' : ''}`);
  console.log(`   opaque that is backdrop-bright: ${(100 * bright / Math.max(1, opaque)).toFixed(1)}%${kind === 'dark' ? '   <-- must be low' : '   (n/a for a light garment)'}`);
  console.log(`   ${(fs.statSync(out).size / 1024).toFixed(0)}KB`);
}

console.log('=== REBUILDING CUTOUTS (modelled background) ===\n');
for (const [s, o, k] of FILES) await rebuild(s, o, k);
console.log('\ndone');
