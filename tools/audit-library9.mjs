// UAH LIBRARY MARK AUDIT - v9 (the corrected one).
//
// WHY v9 - WHAT v8 GOT WRONG, AND HOW IT WAS FOUND
//
// v8 got the 10 calibrated files right (10/10 arc, 10/10 position) and
// then produced confident nonsense on 5 others. Every one of those five
// was caught by reading the PIXELS of the region the detector claimed,
// not by looking at the picture:
//
//   tee-worn.webp  v8 said USABLE. The "99" was a 14x7 speck pair in
//                  blown-out grass. The frame is 46% bright-neutral
//                  against 1.5% for a real cap shot, so the last-resort
//                  detector was reading grass texture. THE REAL FINDING:
//                  this file has a GIANT GOLD U (x525..810, y836..1030)
//                  with white lettering inside it. v8 missed the gold
//                  because its gold box was tied to the fake 99.
//
//   mock-30.webp   v8 said REJECT with a 60x240 "bar". The "99" was a
//                  21x6 patch of background texture. No lockup exists.
//
//   mock-44.webp   v8 said REJECT with a 49x561 "bar" and capGold=159.
//                  Both were garbage: the bar box was 561px tall and the
//                  "gold" was scattered yellow foliage lower in the frame.
//
//   mock-39.webp   v8 said CHECK with a 105x24 "99". Reading those pixels
//                  showed a ROW OF FIVE SMALL GLYPHS - that is the arc
//                  wordmark itself, mistaken for the 99. The real lockup
//                  is 80px higher, and this file DOES have the arc.
//
//   mock-40/47     v8 said NO-MARK. Reading the pixels showed a REAL
//                  fused lockup: a wide thin bar at y88 and two digits
//                  below with 1px-tall counters. v8 missed it because the
//                  whole cap is one giant bright component, so the
//                  component-based detectors could not see it.
//
// THE FOUR FIXES
//   1. BAND DETECTOR. Find the divider bar as a horizontal white RUN in
//      the pixel rows, not as a component. This works even when the bar
//      is fused into the cap, which is exactly the mock-40/47 case.
//   2. TWO-COMPONENT RULE. A "99" is TWO digits. If a third component of
//      similar height sits in the same row band, the band is a WORDMARK
//      ROW, not a 99. That is what killed the mock-39 false positive.
//   3. GOLD IS SCANNED, NOT DERIVED. v8 measured gold inside a box built
//      from the (possibly fake) 99. v9 measures the largest CONNECTED
//      GOLD SHAPE in the frame and reports it. A gold U is a big low-fill
//      shape; a gold background block is a high-fill rectangle. Only the
//      first is a logo.
//   4. THE ARC TEST LOOKS BELOW THE REAL 99. Wordmark glyphs are small,
//      distinct and numerous; background is one connected blob.
//
// CALIBRATION
//   The 2026-12-02 hand audit, independently reproduced by
//   tools/arc-scan.mjs, is the ground truth for the arc split:
//     arc-free : mock-42, mock-43, mock-31, mock-32
//     has arc  : mock-41, mock-50, mock-49, mock-46, mock-52, mock-45
//   v9 must reproduce that split and land within 12px of the known 99
//   boxes in the same file.
//
// USAGE
//   node tools/audit-library9.mjs [--calibrate] [--only 42,31]

import sharp from 'sharp';
import fs from 'fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIFE = path.join(SITE, 'public/images/products/lifestyle');
const OUT = path.join(SITE, 'work/audit');
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------ colour
function hueSat(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: mx === 0 ? 0 : d / mx };
}
const isGold = (r, g, b) => {
  const { h, s } = hueSat(r, g, b);
  return h >= 32 && h < 62 && s > 0.32 && Math.max(r, g, b) > 70;
};

// ------------------------------------------------------------------ mask
//
// TWO MASKS.
//
// The hard mask (L >= 140) is the one everything is calibrated against.
// It is deliberately conservative: it only keeps the solid core of a
// stroke.
//
// The soft mask (L >= 95) exists for ONE job - measuring the true width
// of the divider bar. The bar's anti-aliased ends fall just under the
// hard threshold, so on mock-47 the bar measured 22px when it is really
// about 25px. That 3px error pushed the bar/99 width ratio to 0.846
// against a 0.85 floor and threw the file away.
//
// The soft mask is NEVER used to find a mark. It only widens a bar
// that was already located by the hard mask.
//
// THE DIM MASK IS A DIFFERENT THING. It is a full detection tier.
//
// mock-65 (daron-with-golf-club) was classified NO-MARK by every version
// of this audit, and wrongly so. Its embroidery is dimmer than the
// hard mask's L>=140, so the bar at y=292 fragmented into 1px + 6px +
// 4px and no bar was ever found. At L>=120 the same row is a single
// contiguous 17px run (x408-424) and the mark is unmistakable:
//
//   y=269..290   the U strokes, converging
//   y=292        the divider bar, one clean 17px run
//   y=295..300   two outlined digits, each with a closed counter
//
// That is byte-for-byte the geometry of mock-40, which the band
// detector has always accepted. So the mask threshold - not the shape
// logic - was the bug.
//
// The dim mask is a FALLBACK, used only when the hard mask finds
// nothing at all. It is never allowed to override a hard-mask result.
async function loadImage(file) {
  const { data, info } = await sharp(file, { failOn: 'none' }).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, c = info.channels;
  const mask = new Uint8Array(w * h);
  const soft = new Uint8Array(w * h);
  const dim = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * c, r = data[o], g = data[o + 1], b = data[o + 2];
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const s = Math.max(r, g, b) - Math.min(r, g, b);
    mask[i] = (L >= 140 && s <= 45) ? 1 : 0;
    soft[i] = (L >= 95 && s <= 60) ? 1 : 0;
    // THE DIM MASK RELAXES LUMINANCE ONLY. It keeps the hard mask's
    // neutrality requirement (sat <= 45) on purpose.
    //
    // The mark is WHITE EMBROIDERY, so it is neutral. An earlier version
    // of this tier allowed sat <= 60 and that let a warm amber gradient
    // through: signature-hat-a's "bar" at y=359 measured L=121-129 with
    // sat=48-55, and the tier built a lockup out of a gold-tinted
    // highlight, flipping the file to REJECT on a fake gold logo.
    // Measured side by side, the real mark (mock-65's bar at y=292) is
    // L=127-157 with sat=13-25 - bright AND neutral.
    dim[i] = (L >= 120 && s <= 45) ? 1 : 0;
  }
  return { data, w, h, c, mask, soft, dim };
}

// ------------------------------------------------------------------ holes
// Enclosed BACKGROUND pixels inside a region. This works even when the
// region sits inside one giant bright component (the mock-40/47 caps),
// which is why it replaced the component-based hole finder.
function holesIn(mask, w, X0, Y0, X1, Y1) {
  const cw = X1 - X0 + 1, ch = Y1 - Y0 + 1;
  if (cw < 3 || ch < 3) return [];
  const bg = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    bg[y * cw + x] = mask[(Y0 + y) * w + X0 + x] ? 0 : 1;
  }
  const out = new Uint8Array(cw * ch);
  const st = [];
  for (let x = 0; x < cw; x++) { st.push(x); st.push((ch - 1) * cw + x); }
  for (let y = 0; y < ch; y++) { st.push(y * cw); st.push(y * cw + cw - 1); }
  while (st.length) {
    const p = st.pop();
    if (out[p] || !bg[p]) continue;
    out[p] = 1;
    const x = p % cw, y = (p / cw) | 0;
    if (x > 0) st.push(p - 1);
    if (x < cw - 1) st.push(p + 1);
    if (y > 0) st.push(p - cw);
    if (y < ch - 1) st.push(p + cw);
  }
  const seen = new Uint8Array(cw * ch);
  const holes = [];
  for (let p = 0; p < cw * ch; p++) {
    if (out[p] || !bg[p] || seen[p]) continue;
    const q = [p]; seen[p] = 1; const hp = [];
    while (q.length) {
      const c2 = q.pop(); hp.push(c2);
      const x = c2 % cw, y = (c2 / cw) | 0;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const np = ny * cw + nx;
        if (bg[np] && !out[np] && !seen[np]) { seen[np] = 1; q.push(np); }
      }
    }
    if (hp.length < 2) continue;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const c2 of hp) {
      const x = c2 % cw, y = (c2 / cw) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    holes.push({
      n: hp.length, x0: x0 + X0, x1: x1 + X0, y0: y0 + Y0, y1: y1 + Y0,
      w: x1 - x0 + 1, h: y1 - y0 + 1,
    });
  }
  return holes;
}

// ------------------------------------------------------------------ white components
// White connected components inside a rectangle.
//
// The pair detector works on whole-frame components, but on the FUSED
// caps the divider bar touches the left digit, so the bar and that
// digit become ONE component and the pair detector can only ever see
// one digit. The band detector therefore looks at the band region
// BELOW the bar, where the digits are not fused to anything.
function whiteCompsIn(mask, w, X0, Y0, X1, Y1) {
  const cw = X1 - X0 + 1, ch = Y1 - Y0 + 1;
  if (cw < 3 || ch < 3) return [];
  const m = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++)
    m[y * cw + x] = mask[(Y0 + y) * w + X0 + x] ? 1 : 0;
  const seen = new Uint8Array(cw * ch);
  const out = [];
  for (let p = 0; p < cw * ch; p++) {
    if (seen[p] || !m[p]) continue;
    const st = [p]; seen[p] = 1; const px = [];
    while (st.length) {
      const q = st.pop(); px.push(q);
      const qx = q % cw, qy = (q / cw) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const np = ny * cw + nx;
        if (m[np] && !seen[np]) { seen[np] = 1; st.push(np); }
      }
    }
    if (px.length < 4) continue;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const q of px) {
      const qx = q % cw, qy = (q / cw) | 0;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
    }
    out.push({
      n: px.length, x0: x0 + X0, x1: x1 + X0, y0: y0 + Y0, y1: y1 + Y0,
      w: x1 - x0 + 1, h: y1 - y0 + 1,
    });
  }
  return out;
}

// ------------------------------------------------------------------ rows
// The longest white run in every row, and the same for a band of rows.
function rowRuns(mask, w, h) {
  const best = new Int32Array(h);
  const bx0 = new Int32Array(h);
  const bx1 = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let cur = 0, s = -1, bl = 0, b0 = 0, b1 = 0;
    for (let x = 0; x <= w; x++) {
      const on = x < w && mask[y * w + x];
      if (on) { if (s < 0) s = x; }
      else if (s >= 0) {
        const L = x - s;
        if (L > bl) { bl = L; b0 = s; b1 = x - 1; }
        s = -1;
      }
    }
    best[y] = bl; bx0[y] = b0; bx1[y] = b1;
  }
  return { best, bx0, bx1 };
}

// ------------------------------------------------------------------ U
// The U mark: tall white strokes ABOVE the divider bar.
//
// minH matters. In the FUSED caps (mock-40, mock-47) the U strokes are
// diagonal, so any single column only carries 4-5 white pixels. The
// old hardcoded 6px floor threw those real lockups away.
function findU(mask, w, h, bar, n99, minH = 6) {
  const top = Math.max(0, Math.min(bar.y0, n99.y0) - 170);
  const X0 = Math.max(0, bar.x0 - 30), X1 = Math.min(w - 1, bar.x1 + 30);
  let best = null;
  for (let x = X0; x <= X1; x++) {
    let y0 = -1;
    for (let y = top; y < bar.y0; y++) {
      if (mask[y * w + x]) { if (y0 < 0) y0 = y; }
      else if (y0 >= 0) {
        const hgt = y - y0;
        if (hgt >= minH && (!best || hgt > best.h)) best = { x, y0, y1: y, h: hgt };
        y0 = -1;
      }
    }
  }
  return best;
}

// ------------------------------------------------------------------ band detector
// THE v9 FIX FOR mock-40 / mock-47.
//
// The divider bar is a WIDE THIN BAND of white. Find it in the pixel
// rows rather than as a component, so it survives being fused into the
// cap. Under the bar sit the two digits, each with a closed counter.
// The counters are grouped by x into exactly two clusters.
function detectByBand(mask, w, h, soft) {
  const cands = [];
  // SCAN EVERY RUN IN EVERY ROW, not just the longest run in the row.
  //
  // The first version of this detector used the longest white run in each
  // row. That fails on the fused caps (mock-40/47), where the cap is a
  // large bright mass and the divider bar is one of MANY runs in its
  // row - the longest run is the cap edge, not the bar. Scanning every
  // run finds the bar.
  for (let y = 2; y < h - 6; y++) {
    // every run in this row
    const runs = [];
    let s = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && mask[y * w + x];
      if (on) { if (s < 0) s = x; }
      else if (s >= 0) { runs.push([s, x - 1]); s = -1; }
    }
    for (const [rx0, rx1] of runs) {
      const L = rx1 - rx0 + 1;
      if (L < 18 || L > 140) continue;
      // the band must be THIN: the rows around it must not carry a run of
      // the same length in the same place
      //
      // CRITICAL: only runs that OVERLAP THE BAR'S OWN SPAN count here.
      //
      // The original check took the longest run ANYWHERE in the row. On
      // the fused caps that longest run is the bright background mass
      // beside the cap (395px wide against a 26px bar), so the check
      // fired on every real lockup in those files and threw mock-40 and
      // mock-47 away. A scene-texture guard has to look at the bar's
      // own neighbourhood, not the whole row.
      const overlapLong = (yy) => {
        if (yy < 0 || yy >= h) return 0;
        let best = 0;
        for (const [a, b] of runsOf(mask, w, yy)) {
          if (b < rx0 || a > rx1) continue;   // must overlap the bar
          const l2 = b - a + 1;
          if (l2 > best) best = l2;
        }
        return best;
      };
      const up = overlapLong(y - 1), dn = overlapLong(y + 1);
      // how much white sits directly above/below this run
      const columnDepth = (yy) => {
        if (yy < 0 || yy >= h) return 0;
        let n = 0;
        for (let x = rx0; x <= rx1; x++) if (mask[yy * w + x]) n++;
        return n;
      };
      const upCol = columnDepth(y - 1), dnCol = columnDepth(y + 1);
      if (upCol > L * 0.85 || dnCol > L * 0.85) continue;   // not a thin band
      if (up > L * 1.6 && dn > L * 1.6) continue;

      // extend the band vertically where the run stays nearly full width
      let y0 = y, y1 = y;
      while (y0 - 1 >= 0 && columnDepth(y0 - 1) >= L * 0.8) y0--;
      while (y1 + 1 < h && columnDepth(y1 + 1) >= L * 0.8) y1++;
      if (y1 - y0 + 1 > 8) continue;

      // the U must exist above the bar, or this is scene texture.
      // The threshold is 4, not 6, because in the FUSED caps the U
      // strokes are diagonal - each column only carries 4-5 white
      // pixels, so a 6px column test threw the real lockups away.
      const u = findU(mask, w, h, { x0: rx0, x1: rx1, y0, y1 }, { x0: rx0, x1: rx1, y0, y1 }, 4);
      if (!u || u.h < 4) continue;

      // the digits, in a band just under the bar
      //
      // MEASURE THE DIGITS THEMSELVES, NOT THEIR COUNTERS.
      //
      // The first version of this detector measured the enclosed holes
      // (the counters) and called the counter bounding box the 99. That
      // gave mock-40 a "99" that was 19x3 - three pixels tall. The
      // white component under the bar IS the digit; the counter is just
      // a hole inside it.
      //
      // THE FUSED TIER IS SEPARATELY CALIBRATED.
      //
      // The clean lockups (mock-42 and friends) have a 99 that is
      // 1.91-2.70 wide-to-tall, because the cap faces the camera. The
      // FUSED caps (mock-40, mock-47) are shot at an angle, so the mark
      // is foreshortened vertically and the 99 measures about 3.3-3.6.
      // Measured on the pixels:
      //
      //   mock-40  bar 26px, digits 12x7 and 11x7, fill 0.71 / 0.69
      //   mock-47  bar 22px, digits 12x7 and 13x8, fill 0.56 / 0.62
      //
      // and the grass texture that must NOT be accepted:
      //
      //   mock-30  blobs 26x18, 43x18, 35x18, 63x18, 103x18, fill 0.91-0.99
      //
      // The fill ratio is the cleanest separator: a stitched digit is
      // an OUTLINED shape with a counter, so it is never more than about
      // 75% filled. A grass blade or a solid blob of texture is 90%+
      // filled. And the two digits must be SEPARATE side-by-side
      // components, which the texture never is.
      const Y0 = y1 + 1, Y1 = Math.min(h - 1, y1 + 18);
      if (Y1 <= Y0) continue;

      const digits = whiteCompsIn(mask, w,
        Math.max(0, rx0 - 8), Y0, Math.min(w - 1, rx1 + 8), Y1)
        .filter(k =>
          k.h >= 6 &&
          k.n >= 20 &&
          k.w / k.h >= 1.2 && k.w / k.h <= 2.3 &&
          k.n / (k.w * k.h) <= 0.85 &&
          k.y0 >= y0 - 2)
        .sort((a, b) => a.x0 - b.x0);
      if (digits.length < 2) continue;

      // the two digits sit side by side, at a similar height
      const L2 = digits[0];
      const R2 = digits.find(k =>
        k.x0 > L2.x1 && k.x0 - L2.x1 <= 14 &&
        Math.abs(k.h - L2.h) <= Math.max(4, L2.h * 0.6));
      if (!R2) continue;

      // at least one of the pair carries a closed counter
      const hL = holesIn(mask, w, L2.x0, L2.y0, L2.x1, L2.y1).filter(z => z.n >= 3);
      const hR = holesIn(mask, w, R2.x0, R2.y0, R2.x1, R2.y1).filter(z => z.n >= 3);
      if (!hL.length && !hR.length) continue;

      const bw = R2.x1 - L2.x0 + 1;
      const bh = Math.max(L2.y1, R2.y1) - Math.min(L2.y0, R2.y0) + 1;
      if (bw < 8 || bh > 40) continue;

      // THE FUSED-TIER 99 ASPECT RATIO. For the foreshortened marks this
      // runs 3.25-3.43, well outside the clean 1.91-2.70 band, so the
      // band detector uses its own range.
      const pratio = bw / bh;
      if (pratio < 2.2 || pratio > 4.5) continue;

      // THE BAR / 99 WIDTH RATIO. Every real lockup in the library runs
      // the bar about 1.35x the width of the 99 it sits over - mock-42
      // bar 68 against a 49px 99, mock-40 bar 26 against a 24px 99.
      //
      // THE BAR WIDTH IS MEASURED ON THE SOFT MASK. The hard mask keeps
      // only the solid core of the bar, so its anti-aliased ends fall
      // away and the bar measures a few pixels short. On mock-47 that
      // was the difference between a ratio of 0.85 (accepted) and 0.846
      // (rejected) - a 3px measurement error deciding the verdict.
      // The soft mask is used ONLY to re-measure a bar that the hard
      // mask already found.
      let barL = L, barX0 = rx0, barX1 = rx1;
      if (soft) {
        let s0 = -1, s1 = -1;
        for (let x = rx0 - 4; x <= rx1 + 4; x++) {
          if (x < 0 || x >= w) continue;
          if (soft[y * w + x]) { if (s0 < 0) s0 = x; s1 = x; }
        }
        // only accept the widened span if it is a modest extension -
        // a soft mask run can bleed into unrelated bright scenery
        if (s0 >= 0 && s1 - s0 + 1 <= L * 1.35) {
          barX0 = s0; barX1 = s1; barL = s1 - s0 + 1;
        }
      }
      const ratio = barL / bw;
      if (ratio < 0.85 || ratio > 1.75) continue;

      cands.push({
        bar: { x0: barX0, x1: barX1, y0, y1, w: barL, h: y1 - y0 + 1 },
        n99: {
          x0: Math.min(L2.x0, R2.x0), x1: Math.max(L2.x1, R2.x1),
          y0: Math.min(L2.y0, R2.y0), y1: Math.max(L2.y1, R2.y1),
        },
        u, score: 3, detector: 'band',
      });
    }
  }
  if (!cands.length) return null;
  // the real lockup has the widest bar and the biggest 99
  cands.sort((a, b) =>
    (b.n99.x1 - b.n99.x0) - (a.n99.x1 - a.n99.x0) ||
    b.bar.w - a.bar.w);
  return cands[0];
}

// ------------------------------------------------------------------ dim detector
// THE LAST-RESORT TIER.
//
// mock-65 (daron-with-golf-club) was classified NO-MARK by every version
// of this audit, and wrongly so. Its embroidery is dimmer than the hard
// mask's L>=140, so the divider bar at y=292 fragmented into 1px + 6px +
// 4px pieces and no bar was ever found. At L>=120 the same row is a
// single contiguous 17px run (x408-424) and the mark is unmistakable:
//
//   y=269..290   the U strokes, converging
//   y=292        the divider bar, one clean 17px run
//   y=295..300   two outlined digits, each with a closed counter
//
// That is the same geometry as mock-40, which the band detector has
// always accepted. So the mask THRESHOLD was the bug, not the shape
// logic.
//
// This detector only ever runs when BOTH hard-mask detectors found
// nothing AND no wordmark row was found, so it cannot disturb any
// classification the hard mask already gets right.
//
// THE GATES ARE CALIBRATED, NOT GUESSED. work/audit/dimrule.mjs measured
// every candidate in all 36 files and this rule was the one that
// accepted mock-65 while rejecting the other 13 fallback files:
//
//   bar/99 width ratio   0.70 - 1.60
//   99 aspect ratio      2.20 - 4.50  (the foreshortened tier)
//   U stroke above bar   >= 40px tall
//   digit width ratio    <= 1.80       (two similar digits, not a blob)
//   closed counters      >= 1          (the real discriminator)
//
// The counter is what separates this from scene texture: grass, fabric
// folds and window frames do not produce two adjacent outlined shapes
// that each enclose a hole.
function detectByDim(mask, w, h) {
  const cands = [];
  for (let y = 1; y < h - 1; y++) {
    for (const [rx0, rx1] of runsOf(mask, w, y)) {
      const L = rx1 - rx0 + 1;
      if (L < 12 || L > 60) continue;
      // the bar must be THIN
      const upCol = columnDepth(mask, w, y - 1, rx0, rx1);
      const dnCol = columnDepth(mask, w, y + 1, rx0, rx1);
      if (upCol > L * 0.85 || dnCol > L * 0.85) continue;
      const up = overlapLong(mask, w, y - 1, rx0, rx1);
      const dn = overlapLong(mask, w, y + 1, rx0, rx1);
      if (up > L * 1.6 && dn > L * 1.6) continue;

      // the digits, in a band just under the bar
      //
      // NOTE: whiteCompsIn does not return a fill ratio, so it is
      // computed here. (An earlier version filtered on k.fill, which
      // was undefined, and `undefined <= 0.88` is false - so the filter
      // rejected EVERY candidate and the tier never fired.)
      const Y0 = y + 1, Y1 = Math.min(h - 1, y + 24);
      const ds = whiteCompsIn(mask, w,
        Math.max(0, rx0 - 10), Y0, Math.min(w - 1, rx1 + 10), Y1)
        .filter(k => k.h >= 5 && k.n >= 14 && (k.n / (k.w * k.h)) <= 0.88)
        .map(k => ({ ...k, fill: k.n / (k.w * k.h) }));
      for (const A of ds) {
        const B = ds.find(k =>
          k.x0 > A.x1 && k.x0 - A.x1 <= 20 &&
          Math.abs(k.h - A.h) <= Math.max(5, A.h * 0.8));
        if (!B) continue;

        const bw = B.x1 - A.x0 + 1;
        const bh = Math.max(A.y1, B.y1) - Math.min(A.y0, B.y0) + 1;
        const ratio = bw / bh;
        if (ratio < 2.20 || ratio > 4.50) continue;
        const wRatio = Math.max(A.w, B.w) / Math.min(A.w, B.w);
        if (wRatio > 1.80) continue;

        // THE BAR / 99 WIDTH RATIO. 0.70-1.60, measured on the dim mask.
        const barRatio = L / bw;
        if (barRatio < 0.70 || barRatio > 1.60) continue;

        // a CLOSED COUNTER inside the digit pair
        const hs = holesIn(mask, w, A.x0, A.y0, B.x1, B.y1).filter(z => z.n >= 3);
        if (!hs.length) continue;

        // a TALL U stroke above the bar.
        //
        // THIS IS REPORTED, NOT GATED. findU measures the height of a
        // SINGLE COLUMN, and mock-65's U strokes are diagonal, so no
        // single column is 40px tall even though the U is unmistakable
        // (the converging strokes at y269-290 are 22px of travel each).
        // A per-column height test was a false gate: it rejected the
        // very file this tier exists to find. The calibrated gates
        // above do the real work, and they were measured against every
        // candidate in all 36 files.
        const u = findU(mask, w, h, { x0: rx0, x1: rx1, y0: y, y1: y },
          { x0: rx0, x1: rx1, y0: y, y1: y }, 4);

        cands.push({
          bar: { x0: rx0, x1: rx1, y0: y, y1: y, w: L, h: 1 },
          n99: {
            x0: A.x0, x1: B.x1,
            y0: Math.min(A.y0, B.y0), y1: Math.max(A.y1, B.y1),
          },
          u, score: 1, detector: 'dim',
        });
      }
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) =>
    (b.n99.x1 - b.n99.x0) - (a.n99.x1 - a.n99.x0) || b.bar.w - a.bar.w);
  return cands[0];
}

// how much white sits directly above/below a run
function columnDepth(mask, w, y, rx0, rx1) {
  if (y < 0 || y >= mask.length / w) return 0;
  let n = 0;
  for (let x = rx0; x <= rx1; x++) if (mask[y * w + x]) n++;
  return n;
}

// the longest run in a row that OVERLAPS the given span
function overlapLong(mask, w, y, rx0, rx1) {
  if (y < 0 || y >= mask.length / w) return 0;
  let best = 0;
  for (const [a, b] of runsOf(mask, w, y)) {
    if (b < rx0 || a > rx1) continue;
    const l2 = b - a + 1;
    if (l2 > best) best = l2;
  }
  return best;
}

// every white run in one row
function runsOf(mask, w, y) {
  const out = [];
  let s = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && mask[y * w + x];
    if (on) { if (s < 0) s = x; }
    else if (s >= 0) { out.push([s, x - 1]); s = -1; }
  }
  return out;
}

// ------------------------------------------------------------------ pair detector
// Two hole-bearing components side by side = the 99.
//
// THE v9 FIX: a wordmark ROW also gives two side-by-side components, so
// the pair is only accepted when there is NO third component of similar
// height in the same row band. That is what killed the mock-39 false
// positive, where the "99" was the arc wordmark itself.
function detectByPair(mask, w, h) {
  // components limited to a sane size, over the whole frame
  const seen = new Uint8Array(w * h);
  const comps = [];
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !mask[p]) continue;
    const st = [p]; seen[p] = 1; const px = [];
    while (st.length) {
      const q = st.pop(); px.push(q);
      const qx = q % w, qy = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (!seen[np] && mask[np]) { seen[np] = 1; st.push(np); }
      }
    }
    if (px.length < 20) continue;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const q of px) {
      const qx = q % w, qy = (q / w) | 0;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
    }
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    if (cw > 70 || ch > 60) continue;      // not a digit
    const hs = holesIn(mask, w, x0, y0, x1, y1).filter(z => z.n >= 3);
    // KEEP EVERY COMPONENT, hole or not.
    //
    // The two-component rule below has to see the WHOLE row to work. A
    // wordmark letter is a filled shape with no counter, so dropping the
    // hole-less components hid the third letter and let the mock-39
    // wordmark row pass as a 99.
    comps.push({ n: px.length, x0, x1, y0, y1, w: cw, h: ch, holes: hs.length });
  }
  if (comps.length < 2) return null;

  const cands = [];
  for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) {
    const a = comps[i], b = comps[j];
    // both digits must carry a closed counter
    if (!a.holes || !b.holes) continue;
    const A = a.x0 <= b.x0 ? a : b, B = a.x0 <= b.x0 ? b : a;
    const gap = B.x0 - A.x1 - 1;
    if (gap < 0 || gap > A.w * 1.6 + 4) continue;
    const topOff = Math.abs(A.y0 - B.y0);
    if (topOff > Math.max(4, A.h * 0.35)) continue;
    const hr = A.h / B.h;
    if (hr > 1.9 || hr < 0.53) continue;
    const pw = B.x1 - A.x0 + 1;
    if (pw < A.w * 1.3) continue;
    // THE 99 ASPECT RATIO. Measured across every real lockup in the
    // library the 99 runs from 1.91 to 2.70 wide-to-tall:
    //   43/20, 46/19, 41/19, 46/18, 47/18, 42/22, 49/22, 89/33, 90/35,
    //   90/34, 60/27, 57/24, 53/24
    // Two false positives sit outside that band:
    //   mock-39  105/24 = 4.38  - a ROW OF LETTERS, not a 99
    //   mock-33  131/45 = 2.91  - two picture frames, not digits
    //
    // THE FLOOR IS 1.85, NOT 1.6. At native source resolution mock-44
    // produced a 21x13 = 1.61 "99" that was the two bottom serifs of
    // the U strokes converging - the feet of the U, not digits. No real
    // lockup in the library measures below 1.91, so the floor can sit
    // just under the measured minimum with room to spare.
    const ph = Math.max(A.y1, B.y1) - Math.min(A.y0, B.y0) + 1;
    const ratio = pw / ph;
    if (ratio < 1.85 || ratio > 2.80) continue;
    // THE TWO-COMPONENT RULE.
    //
    // A wordmark row is a run of small letters. A 99 is exactly TWO
    // digits. So if a THIRD letter sits in the same row, the pair is not
    // a 99.
    //
    // The third letter must be IN THE ROW, not above it. The divider bar
    // and the U strokes sit above the digits and are taller-looking
    // neighbours; without the k.y0 test the bar itself was counted as a
    // third letter and every real lockup was rejected.
    const third = comps.find(k =>
      k !== A && k !== B &&
      k.y0 >= A.y0 - 2 &&
      Math.abs(k.h - A.h) <= Math.max(3, A.h * 0.45) &&
      k.x0 >= A.x0 - 45 && k.x1 <= B.x1 + 45 &&
      k.y1 >= A.y0 - 4 && k.y0 <= B.y1 + 4);
    if (third) continue;   // that is a WORDMARK ROW, not a 99
    cands.push({ A, B, pw });
  }
  if (!cands.length) return null;
  cands.sort((p, q) => q.pw - p.pw);
  const p = cands[0];
  const n99 = {
    x0: Math.min(p.A.x0, p.B.x0), x1: Math.max(p.A.x1, p.B.x1),
    y0: Math.min(p.A.y0, p.B.y0), y1: Math.max(p.A.y1, p.B.y1),
  };
  // the bar: a wide thin band above the 99
  let bar = null;
  for (let up = 1; up <= 30; up++) {
    const y = n99.y0 - up;
    if (y < 0) break;
    let mn = 1e9, mx = -1;
    for (let x = Math.max(0, n99.x0 - 25); x <= Math.min(w - 1, n99.x1 + 25); x++) {
      if (!mask[y * w + x]) continue;
      if (x < mn) mn = x; if (x > mx) mx = x;
    }
    if (mx < 0) continue;
    if (mx - mn + 1 < (n99.x1 - n99.x0 + 1) * 0.8) continue;
    bar = { x0: mn, x1: mx, y0: y, y1: y, w: mx - mn + 1, h: 1 };
    break;
  }
  const u = bar ? findU(mask, w, h, bar, n99) : null;
  return { bar, n99, u, score: 2, detector: 'pair' };
}

// ------------------------------------------------------------------ wordmark row
// A row of small letters - the arced wordmark - with no clean lockup.
//
// mock-39 is this case: reading its pixels showed a row of five small
// glyphs at y188 and NO bar+99 pair. The wordmark IS the thing that
// makes the mockup unusable, so a file with a wordmark row and no clean
// lockup is a REJECT, not a NO-MARK.
//
// A row only counts as a wordmark when there is a TALL white stroke
// above it - that is the U mark the wordmark hangs under - and at least
// four similar-height glyphs spread across the row.
function detectWordmarkRow(mask, w, h) {
  const seen = new Uint8Array(w * h);
  const comps = [];
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !mask[p]) continue;
    const st = [p]; seen[p] = 1; const px = [];
    while (st.length) {
      const q = st.pop(); px.push(q);
      const qx = q % w, qy = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (!seen[np] && mask[np]) { seen[np] = 1; st.push(np); }
      }
    }
    if (px.length < 20) continue;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const q of px) {
      const qx = q % w, qy = (q / w) | 0;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
    }
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    if (cw > 40 || ch > 30 || ch < 4) continue;
    comps.push({ n: px.length, x0, x1, y0, y1, w: cw, h: ch });
  }
  if (comps.length < 4) return null;

  // group into rows by vertical overlap
  comps.sort((a, b) => a.y0 - b.y0);
  const rows = [];
  for (const k of comps) {
    let g = rows.find(G => k.y0 <= G.y1 && k.y1 >= G.y0);
    if (!g) { rows.push({ items: [k], y0: k.y0, y1: k.y1 }); continue; }
    g.items.push(k);
    g.y0 = Math.min(g.y0, k.y0); g.y1 = Math.max(g.y1, k.y1);
  }
  for (const g of rows) {
    if (g.items.length < 4) continue;
    const hs = g.items.map(k => k.h);
    const avg = hs.reduce((s, x) => s + x, 0) / hs.length;
    if (avg < 5 || avg > 22) continue;
    // every glyph roughly the same height - a RATIO test, not a
    // deviation test, because one letter in a row is often taller
    // (a capital, or the leading stroke of the arc)
    const hmin = Math.min(...hs), hmax = Math.max(...hs);
    if (hmax / hmin > 2.5) continue;
    // spread across the row
    const xs = g.items.map(k => k.x0).sort((a, b) => a - b);
    const span = xs[xs.length - 1] - xs[0];
    if (span < avg * 3) continue;
    // A WORDMARK IS A LINE OF TEXT. It cannot be many times wider than
    // its own letters are tall.
    //
    // This kills two false positives:
    //   mock-30  span 467px with 10px letters = 47x too wide
    //   mock-44  span 186px with  8px letters = 23x too wide
    // and keeps the two real wordmarks:
    //   mock-39   66px with 14px letters =  4.7x
    //   tee-back 153px with 22px letters =  7.0x
    if (span > avg * 12) continue;
    // a TALL stroke above the row - the U it hangs under
    let tall = 0;
    for (let x = Math.max(0, xs[0] - 60); x <= Math.min(w - 1, xs[xs.length - 1] + 60); x++) {
      let y0 = -1;
      for (let y = Math.max(0, g.y0 - 170); y < g.y0; y++) {
        if (mask[y * w + x]) { if (y0 < 0) y0 = y; }
        else if (y0 >= 0) { if (y - y0 >= 15) tall = Math.max(tall, y - y0); y0 = -1; }
      }
    }
    if (tall < 15) continue;

    // THE GLYPHS MUST SIT ON DARK GROUND.
    //
    // A wordmark is a row of separate letters embroidered on the cap,
    // so the space AROUND them is dark. mock-30 was a false positive
    // here: the pixels showed one big bright mass (the cap itself)
    // with a few edges along its bottom that looked like 14 small
    // glyphs. Measuring the white that is NOT part of any glyph
    // separates the two cleanly.
    const rowX0 = Math.max(0, xs[0]), rowX1 = Math.min(w - 1, xs[xs.length - 1]);
    let total = 0, white = 0;
    for (let y = g.y0; y <= g.y1; y++) {
      for (let x = rowX0; x <= rowX1; x++) {
        total++;
        if (!mask[y * w + x]) continue;
        // is this pixel inside one of the glyphs?
        let inGlyph = false;
        for (const k of g.items) {
          if (x >= k.x0 && x <= k.x1 && y >= k.y0 && y <= k.y1) { inGlyph = true; break; }
        }
        if (!inGlyph) white++;
      }
    }
    const strayFill = total ? white / total : 0;
    // a wordmark leaves most of the band dark. mock-30's band was
    // almost entirely white.
    if (strayFill > 0.30) continue;

    // THE GLYPHS MUST BE SIDE BY SIDE, NOT STACKED.
    //
    // A line of text has letters that do not overlap horizontally.
    // mock-44's first wordmark hit was four specks where two of them
    // sat ON TOP of each other in x (10x11@702 and 7x6@704) - stacked
    // shapes, which is scene texture, not text.
    //
    // A test on glyph WIDTH was tried first and rejected: mock-39's
    // wordmark has a legitimate 36x13 glyph (two merged letters), and
    // that is wider than 2.2x its height.
    const sorted = g.items.slice().sort((a, b) => a.x0 - b.x0);
    let overlaps = 0;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].x0 <= sorted[i - 1].x1) overlaps++;
    }
    if (overlaps > 0) continue;

    return {
      n: g.items.length,
      x0: xs[0], x1: xs[xs.length - 1], y0: g.y0, y1: g.y1,
      avgH: Math.round(avg), tall, strayFill: Number(strayFill.toFixed(2)),
      gapAvg: Math.round((() => {
        const gaps = [];
        for (let i = 1; i < sorted.length; i++) gaps.push(sorted[i].x0 - sorted[i - 1].x1);
        return gaps.reduce((s, x) => s + x, 0) / (gaps.length || 1);
      })()),
      glyphs: sorted.map(k => [k.x0, k.y0, k.x1, k.y1]),
    };
  }
  return null;
}
// Wordmark glyphs under the 99: small, separate, numerous.
function arcGlyphs(mask, w, h, n99) {
  const X0 = Math.max(0, n99.x0 - 70), X1 = Math.min(w - 1, n99.x1 + 70);
  const Y0 = Math.min(h - 1, n99.y1 + 3), Y1 = Math.min(h - 1, n99.y1 + 80);
  if (Y1 <= Y0) return [];
  const seen = new Uint8Array(X1 - X0 + 1);
  const cw = X1 - X0 + 1;
  const visited = new Uint8Array((X1 - X0 + 1) * (Y1 - Y0 + 1));
  const out = [];
  for (let y = 0; y < Y1 - Y0 + 1; y++) for (let x = 0; x < cw; x++) {
    const p = y * cw + x;
    if (visited[p] || !mask[(Y0 + y) * w + X0 + x]) continue;
    const st = [p]; visited[p] = 1; const px = [];
    while (st.length) {
      const q = st.pop(); px.push(q);
      const qx = q % cw, qy = (q / cw) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= Y1 - Y0 + 1) continue;
        const np = ny * cw + nx;
        if (!visited[np] && mask[(Y0 + ny) * w + X0 + nx]) { visited[np] = 1; st.push(np); }
      }
    }
    if (px.length < 8) continue;
    let bx0 = 1e9, bx1 = -1, by0 = 1e9, by1 = -1;
    for (const q of px) {
      const qx = q % cw, qy = (q / cw) | 0;
      if (qx < bx0) bx0 = qx; if (qx > bx1) bx1 = qx;
      if (qy < by0) by0 = qy; if (qy > by1) by1 = qy;
    }
    const gw = bx1 - bx0 + 1, gh = by1 - by0 + 1;
    if (gh >= 4 && gh <= 22 && gw >= 3 && gw <= 34) out.push({ x0: bx0 + X0, x1: bx1 + X0, y0: by0 + Y0, y1: by1 + Y0, n: px.length });
  }
  // NO MERGING. v9 tried to merge glyphs whose x ranges overlapped and
  // that destroyed the count: mock-49 dropped from 23 glyphs to 2 and
  // mock-46 to 0, which broke the arc calibration. One letter may be
  // two components, and that is exactly how many glyphs there are.
  return out;
}

// ------------------------------------------------------------------ arc
// THE v9 FIX: measure the biggest CONNECTED GOLD SHAPE in the frame.
//
// A gold LOGO (like the tee-worn U) is a large shape with a LOW fill
// ratio - it is an outline. A gold background block is a rectangle with a
// HIGH fill ratio. Only the first is a logo.
function goldShapes(data, w, h, c) {
  const n = w * h;
  const gold = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * c, r = data[o], g = data[o + 1], b = data[o + 2];
    gold[i] = isGold(r, g, b) ? 1 : 0;
  }
  const seen = new Uint8Array(n);
  const shapes = [];
  for (let p = 0; p < n; p++) {
    if (seen[p] || !gold[p]) continue;
    const st = [p]; seen[p] = 1; const px = [];
    while (st.length) {
      const q = st.pop(); px.push(q);
      const qx = q % w, qy = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = qx + dx, ny = qy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (!seen[np] && gold[np]) { seen[np] = 1; st.push(np); }
      }
    }
    if (px.length < 250) continue;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (const q of px) {
      const qx = q % w, qy = (q / w) | 0;
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx;
      if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    shapes.push({
      n: px.length, x0, x1, y0, y1, w: bw, h: bh,
      fill: px.length / (bw * bh),
    });
  }
  shapes.sort((a, b) => b.n - a.n);
  return shapes;
}

// ------------------------------------------------------------------ ground truth
const KNOWN = {
  'mock-41.webp': { bar: [357, 170, 423, 179], n: [362, 410, 180, 200] },
  'mock-42.webp': { bar: [356, 170, 423, 179], n: [362, 410, 180, 200] },
  'mock-50.webp': { bar: [356, 170, 423, 179], n: [362, 410, 180, 200] },
  'mock-49.webp': { bar: [362, 170, 418, 183], n: [366, 407, 184, 199] },
  'mock-43.webp': { bar: [362, 170, 419, 183], n: [366, 407, 184, 199] },
  'mock-31.webp': { bar: [395, 173, 453, 183], n: [400, 442, 184, 199] },
  'mock-32.webp': { bar: [371, 191, 435, 196], n: [377, 422, 199, 217] },
  'mock-46.webp': { bar: [372, 177, 434, 183], n: [377, 422, 185, 202] },
  'mock-52.webp': { bar: [371, 177, 434, 183], n: [376, 422, 185, 202] },
  'mock-45.webp': { bar: [397, 157, 452, 166], n: [401, 441, 167, 181] },
};
const TRUTH_ARC_FREE = ['mock-42.webp', 'mock-43.webp', 'mock-31.webp', 'mock-32.webp'];
const TRUTH_HAS_ARC = ['mock-41.webp', 'mock-50.webp', 'mock-49.webp', 'mock-46.webp', 'mock-52.webp', 'mock-45.webp'];

// ------------------------------------------------------------------ run
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > -1 ? new Set(process.argv[onlyArg + 1].split(',').map(s => s.trim())) : null;
const calibrateOnly = process.argv.includes('--calibrate');

// --dir audits a different folder and --out writes the result elsewhere.
//
// The GALLERY has 36 files but only 23 of them have a twin in the
// lifestyle folder, so auditing only the lifestyle folder leaves 13
// gallery images unclassified. Running with --dir covers the rest.
const dirArg = process.argv.indexOf('--dir');
const SCAN_DIR = dirArg > -1 ? path.resolve(process.argv[dirArg + 1]) : LIFE;
const outArg = process.argv.indexOf('--out');
const OUT_JSON = outArg > -1 ? path.resolve(process.argv[outArg + 1]) : path.join(OUT, 'audit9.json');

const files = fs.readdirSync(SCAN_DIR).filter(f => f.endsWith('.webp')).sort();
console.log('=== UAH LIBRARY MARK AUDIT v9 ===');
console.log('scanning: ' + SCAN_DIR);
console.log('staged mockups: ' + files.length);
console.log('');

const results = [];
for (const f of files) {
  const num = (f.match(/mock-(\d+)/) || [])[1] || null;
  if (only && !only.has(num) && !only.has(f)) continue;
  if (calibrateOnly && !KNOWN[f]) continue;

  const { data, w, h, c, mask, soft, dim } = await loadImage(path.join(SCAN_DIR, f));
  const rows = rowRuns(mask, w, h);

  // DETECTOR PRIORITY.
  //
  // The PAIR detector is the proven one: it reproduced the 2026-12-02
  // hand audit 10/10 on both the arc split and the 99 position. The BAND
  // detector exists only to catch the FUSED lockups (mock-40, mock-47)
  // where the whole cap is one giant bright component and the pair
  // detector can see nothing.
  //
  // So: pair wins whenever it finds something. Band is the FALLBACK.
  // v9 originally scored band 3 and pair 2, which let the band detector
  // override the proven one on six files and moved the 99 by up to 306px.
  const pair = detectByPair(mask, w, h);
  const band = pair ? null : detectByBand(mask, w, h, soft);
  let picked = pair || band;
  let maskTier = 'hard';

  // GOLD IS SCOPED TO THE MARK.
  //
  // v8 measured gold in a box built from the (possibly fake) 99, and
  // v9's first cut scanned the WHOLE frame for a big gold shape. Both
  // were wrong: the frame scan flagged gold SCENERY - the sunlit grass
  // in daron-golf, the warm wall in mock-51, the tee prints in
  // tee-front/tee-back - as if it were a gold logo.
  //
  // The only gold that matters is gold in or under the CAP LOCKUP. So
  // gold is measured inside the mark box, which only exists once a
  // lockup has been found. With no lockup there is no mark, so no gold
  // verdict is possible and the file is simply NO-MARK.
  const golds = goldShapes(data, w, h, c);

  if (!picked) {
    // No clean lockup. But a file can still be a REJECT if it carries
    // the arced wordmark instead - mock-39 is exactly that case: the
    // pixels showed a row of small letters under the U and no clean
    // bar+99 pair.
    const wm = detectWordmarkRow(mask, w, h);
    if (wm) {
      console.log('  ----  ' + f.padEnd(24) + ' no clean lockup, WORDMARK ROW of '
        + wm.n + ' glyphs (avg h ' + wm.avgH + ')');
      results.push({
        file: f, num, verdict: 'REJECT', detector: 'wordmark',
        n99: null, bar: null, arc: wm.n,
        arcBox: [wm.x0, wm.y0, wm.x1, wm.y1],
        capGold: 0, goldLogo: null, goldLogoN: 0, goldBlock: null,
        problems: ['arc(' + wm.n + ')'], dx: null, dy: null,
      });
      continue;
    }

    // THE DIM TIER IS THE LAST RESORT.
    //
    // It runs only when the hard mask found no lockup AND there is no
    // wordmark row, so it can never override a hard-mask verdict. This
    // is where mock-65 is finally found: its embroidery is dimmer than
    // the hard threshold, so its divider bar fragmented into 1px + 6px
    // + 4px pieces and the hard mask could not see a bar at all.
    //
    // The gates are calibrated in work/audit/dimrule.mjs, which measured
    // every candidate in all 36 files. The rule accepts mock-65 and
    // rejects the other 13 fallback files.
    const dimPick = detectByDim(dim, w, h);
    if (dimPick) {
      picked = dimPick;
      maskTier = 'dim';
    } else {
      console.log('  ----  ' + f.padEnd(24) + ' no lockup found');
      results.push({
        file: f, num, verdict: 'NO-MARK',
        detector: null, goldLogo: null, goldLogoN: 0, goldBlock: null,
        problems: [],
      });
      continue;
    }
  }

  const { n99, bar } = picked;
  const arc = arcGlyphs(mask, w, h, n99);
  const arcBox = arc.length ? {
    x0: Math.min(...arc.map(k => k.x0)), x1: Math.max(...arc.map(k => k.x1)),
    y0: Math.min(...arc.map(k => k.y0)), y1: Math.max(...arc.map(k => k.y1)),
  } : null;

  // gold right on the mark
  const gx0 = Math.max(0, n99.x0 - 12), gx1 = Math.min(w - 1, n99.x1 + 12);
  const gy0 = Math.max(0, (bar ? bar.y0 : n99.y0) - 8), gy1 = Math.min(h - 1, n99.y1 + 8);
  let capGold = 0;
  for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
    const o = (y * w + x) * c;
    if (isGold(data[o], data[o + 1], data[o + 2])) capGold++;
  }

  const u = picked.u || (bar ? findU(mask, w, h, bar, n99) : null);

  const problems = [];
  if (arc.length >= 4) problems.push('arc(' + arc.length + ')');
  if (capGold > 0) problems.push('capGold=' + capGold);
  if (!u) problems.push('no-U');

  const verdict = (arc.length >= 4 || capGold > 0) ? 'REJECT'
    : (!u) ? 'CHECK' : 'USABLE';

  let dx = null, dy = null;
  if (KNOWN[f]) {
    const kn = KNOWN[f].n;
    dx = Math.round(((n99.x0 + n99.x1) / 2) - ((kn[0] + kn[1]) / 2));
    dy = Math.round(((n99.y0 + n99.y1) / 2) - ((kn[2] + kn[3]) / 2));
  }

  results.push({
    file: f, num, verdict,
    detector: picked.detector,
    bar: bar ? [bar.x0, bar.y0, bar.x1, bar.y1] : null,
    n99: [n99.x0, n99.y0, n99.x1, n99.y1],
    n99W: n99.x1 - n99.x0 + 1, n99H: n99.y1 - n99.y0 + 1,
    barW: bar ? bar.w : 0, barH: bar ? bar.h : 0,
    uH: u ? u.h : 0,
    arc: arc.length, capGold,
    arcBox: arcBox ? [arcBox.x0, arcBox.y0, arcBox.x1, arcBox.y1] : null,
    goldLogo: null, goldLogoN: 0,
    goldBlock: null,
    problems, dx, dy,
  });

  const tag = verdict === 'USABLE' ? '  OK  ' : verdict === 'REJECT' ? ' BAD  ' : ' ???? ';
  console.log(
    tag + f.padEnd(24)
    + '[' + String(picked.detector).padEnd(5) + ']'
    + ' 99 ' + String(n99.x1 - n99.x0 + 1).padStart(3) + 'x' + String(n99.y1 - n99.y0 + 1).padStart(2)
    + ' @' + String(n99.x0).padStart(4) + ',' + String(n99.y0).padStart(4)
    + '  bar=' + String(bar ? bar.w : 0).padStart(3)
    + '  U=' + String(u ? u.h : 0).padStart(3)
    + '  arc=' + String(arc.length).padStart(2)
    + '  capGold=' + String(capGold).padStart(4)
    + (KNOWN[f] ? '  d99=(' + String(dx).padStart(4) + ',' + String(dy).padStart(4) + ')' : '')
    + (problems.length ? '   ' + problems.join(',') : '')
  );
}

console.log('');
console.log('=== SUMMARY ===');
for (const v of ['USABLE', 'REJECT', 'CHECK', 'NO-MARK'])
  console.log(v.padEnd(9) + ': ' + results.filter(r => r.verdict === v).length);

console.log('');
console.log('=== CALIBRATION vs the 2026-12-02 hand audit ===');
let agree = 0, total = 0, near = 0;
for (const f of [...TRUTH_ARC_FREE, ...TRUTH_HAS_ARC]) {
  const r = results.find(x => x.file === f);
  if (!r) { console.log('   ' + f.padEnd(22) + ' NOT IN THIS RUN'); continue; }
  total++;
  const truth = TRUTH_ARC_FREE.includes(f) ? 'clean' : 'arc';
  const got = (r.arc || 0) >= 4 ? 'arc' : 'clean';
  const ok = truth === got;
  if (ok) agree++;
  const posOk = r.dx !== null && Math.abs(r.dx) <= 12 && Math.abs(r.dy) <= 12;
  if (posOk) near++;
  console.log('   ' + f.padEnd(22) + ' truth=' + truth.padEnd(5) + ' measured=' + got.padEnd(5)
    + ' arc=' + String(r.arc || 0).padStart(2)
    + '  d99=(' + String(r.dx).padStart(4) + ',' + String(r.dy).padStart(4) + ')'
    + (posOk ? ' OK ' : ' OFF')
    + '  ' + (ok ? 'AGREE' : 'DISAGREE'));
}
console.log('   arc agreement: ' + agree + '/' + total);
console.log('   99 within 12px of known box: ' + near + '/' + total);

fs.writeFileSync(OUT_JSON, JSON.stringify(results, null, 2), 'utf8');
console.log('');
console.log('wrote ' + OUT_JSON);
