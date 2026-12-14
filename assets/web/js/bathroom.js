/* Lumen bathroom log: the Bristol stool scale, the urine color scale, and the photo helper.
   The photo helper works on one frame of pixels held in memory. Nothing here stores, uploads or
   keeps an image: it reads the pixels it is handed and returns a suggestion, which the person
   confirms with a tap. It is a rough guide, not a measurement: bowl water dilutes urine, and
   bathroom light tints everything. Plain JS, no DOM, so Node tests can feed it synthetic frames. */
(function (root) {
  'use strict';

  var BRISTOL = [
    { n: 1, word: 'Separate hard lumps', sub: 'Hard end of the scale' },
    { n: 2, word: 'Lumpy, sausage-shaped', sub: 'Hard end of the scale' },
    { n: 3, word: 'Sausage with surface cracks', sub: 'Typical range' },
    { n: 4, word: 'Smooth, soft sausage', sub: 'Typical range' },
    { n: 5, word: 'Soft blobs, clear edges', sub: 'Loose end of the scale' },
    { n: 6, word: 'Mushy, ragged edges', sub: 'Loose end of the scale' },
    { n: 7, word: 'Liquid, no solid pieces', sub: 'Loose end of the scale' }
  ];
  // 1 is almost clear, 8 is dark amber. Common hydration-chart colors.
  var URINE = [
    { n: 1, hex: '#F4F6E6', word: 'Almost clear' },
    { n: 2, hex: '#F6F1C4', word: 'Pale straw' },
    { n: 3, hex: '#F4E9A0', word: 'Pale yellow' },
    { n: 4, hex: '#F1DD78', word: 'Yellow' },
    { n: 5, hex: '#EBCB53', word: 'Darker yellow' },
    { n: 6, hex: '#E0B53B', word: 'Amber' },
    { n: 7, hex: '#CF9A2C', word: 'Dark amber' },
    { n: 8, hex: '#B07A28', word: 'Brownish amber' }
  ];
  var STOOL_FLAGS = ['Urgent', 'Strained', 'Not fully done', 'Saw blood'];
  var URINE_FLAGS = ['Urgent', 'Woke me up', 'Cloudy', 'Reddish or brown', 'Burning'];
  // Flags worth a word of advice when they keep happening. Lumen never diagnoses.
  var WATCH = ['Saw blood', 'Reddish or brown', 'Burning'];

  function bristolWord(n) { var b = BRISTOL[n - 1]; return b ? b.word : ''; }
  function urineWord(n) { var u = URINE[Math.round(n) - 1]; return u ? u.word : ''; }
  function bristolBand(n) { return n <= 2 ? 'on the hard side' : n <= 4 ? 'in the usual range' : 'on the loose side'; }
  function urineBand(n) { return n <= 3 ? 'well hydrated' : n <= 5 ? 'okay, could drink a bit more' : 'drink some water'; }

  /* ---------- photo helper ---------- */
  // px: RGBA bytes (Uint8ClampedArray or array), w x h. The guide box is the middle half of the frame:
  // what's inside it is the sample, the ring outside it is the bowl, used as the white reference.
  function regions(w, h) {
    var x0 = Math.floor(w * 0.25), x1 = Math.ceil(w * 0.75), y0 = Math.floor(h * 0.25), y1 = Math.ceil(h * 0.75);
    return { x0: x0, x1: x1, y0: y0, y1: y1 };
  }
  function lum(r, g, b) { return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

  // White balance from the bowl around the box: the brightest half of the outer pixels (porcelain, not shadow).
  function whiteRef(px, w, h, R) {
    var all = [];
    for (var y = 0; y < h; y += 2) for (var x = 0; x < w; x += 2) {
      if (x >= R.x0 && x < R.x1 && y >= R.y0 && y < R.y1) continue;
      var i = (y * w + x) * 4; all.push([px[i], px[i + 1], px[i + 2]]);
    }
    if (!all.length) return null;
    all.sort(function (a, b) { return lum(b[0], b[1], b[2]) - lum(a[0], a[1], a[2]); });
    var top = all.slice(0, Math.max(1, all.length >> 1)), s = [0, 0, 0];
    top.forEach(function (p) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; });
    var m = [s[0] / top.length, s[1] / top.length, s[2] / top.length];
    var mx = Math.max(m[0], m[1], m[2]), mn = Math.min(m[0], m[1], m[2]);
    return { rgb: m, bright: lum(m[0], m[1], m[2]), tint: mx ? (mx - mn) / mx : 1 };
  }
  // The frame's pixels in the box, corrected so the bowl reads as neutral white.
  function boxPixels(px, w, h, R, ref) {
    var out = [], k = ref ? [255 / Math.max(ref.rgb[0], 1), 255 / Math.max(ref.rgb[1], 1), 255 / Math.max(ref.rgb[2], 1)] : [1, 1, 1];
    for (var y = R.y0; y < R.y1; y++) for (var x = R.x0; x < R.x1; x++) {
      var i = (y * w + x) * 4;
      out.push([Math.min(255, px[i] * k[0]), Math.min(255, px[i + 1] * k[1]), Math.min(255, px[i + 2] * k[2])]);
    }
    return out;
  }
  function lightNote(ref) {
    if (!ref) return 'Could not see the bowl around the box.';
    if (ref.bright < 70) return 'The light looks dim, so this guess is shaky.';
    if (ref.tint > 0.35) return 'The bowl looks tinted (colored light or bowl), so this guess is shaky.';
    return '';
  }

  // Urine: how yellow the water in the box is once the bowl is white. Specular glints and shadows are skipped.
  // skip (optional): a mask over the box, 1 where something else (stool) sits, so only the water is read.
  function urine(px, w, h, skip) {
    var R = regions(w, h), ref = whiteRef(px, w, h, R), P = boxPixels(px, w, h, R, ref), ys = [], rs = [], ls = [];
    if (skip) P = P.filter(function (p, i) { return !skip[i]; });
    if (!P.length) return { kind: 'urine', suggest: null, notes: ['Too little water showing to read a shade.'] };
    P.forEach(function (p) {
      var L = lum(p[0], p[1], p[2]);
      if (Math.min(p[0], p[1], p[2]) >= 254.5) return;   // glare: clipped white
      if (L < 35) return;                                                                      // deep shadow
      var rg = (p[0] + p[1]) / 2;
      ys.push(rg > 0 ? 1 - p[2] / rg : 0); rs.push(p[1] > 0 ? p[0] / p[1] : 1); ls.push(L);
    });
    if (ys.length < P.length * 0.25) return { kind: 'urine', suggest: null, notes: ['Too much glare or shadow in the box. Try again, or pick by eye.'] };
    ys.sort(function (a, b) { return a - b; }); rs.sort(function (a, b) { return a - b; }); ls.sort(function (a, b) { return a - b; });
    var y = ys[ys.length >> 1], rr = rs[rs.length >> 1], L = ls[ls.length >> 1];
    var cuts = [0.05, 0.12, 0.2, 0.28, 0.37, 0.47, 0.58], n = 1;
    while (n <= cuts.length && y > cuts[n - 1]) n++;
    var notes = [], flags = [], ln = lightNote(ref);
    // Color is the whole reading, so with dim or tinted light Lumen gives no shade at all rather than a wrong one.
    if (ln) return { kind: 'urine', suggest: null, notes: [ln.replace(', so this guess is shaky.', '.') + ' Lumen can\'t judge the color like this, so pick by eye, or try again in plain light.'] };
    if (rr > 1.3 && y > 0.15) { flags.push('Reddish or brown'); notes.push('It looks reddish or brown. Beets, some foods and medicines do that, but if it keeps happening, ask a doctor.'); }
    if (L < 120 && y > 0.3 && rr > 1.15) n = Math.max(n, 7);
    notes.push('Bowl water makes urine look paler than it is, so this tends to read a step or two light.');
    return { kind: 'urine', suggest: n, flags: flags, notes: notes, shaky: !!ln, raw: { yellow: Math.round(y * 1000) / 1000, redOverGreen: Math.round(rr * 100) / 100 } };
  }

  // Otsu's threshold over a list of 0-255 values.
  function otsu(vals) {
    var hist = new Array(256).fill(0); vals.forEach(function (v) { hist[Math.max(0, Math.min(255, Math.round(v)))]++; });
    var tot = vals.length, sum = 0, sumB = 0, wB = 0, best = 0, t = 128;
    for (var i = 0; i < 256; i++) sum += i * hist[i];
    for (var j = 0; j < 256; j++) {
      wB += hist[j]; if (!wB) continue;
      var wF = tot - wB; if (!wF) break;
      sumB += j * hist[j];
      var mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; t = j; }
    }
    return t;
  }

  // Lumpiness along a shape's length: walk its long axis, follow both edges, and add up how sharply they bend
  // (second differences), over the middle 80% so the rounded ends don't count. Divided by the mean thickness.
  // About 0.05 or less is a smooth log; cracks and lumps push it up.
  function bumps(lab, bw, bh, id, mx, my, th) {
    var c = Math.cos(th), s = Math.sin(th), lo = {}, hi = {}, umin = Infinity, umax = -Infinity;
    for (var y = 0; y < bh; y++) for (var x = 0; x < bw; x++) {
      if (lab[y * bw + x] !== id) continue;
      var u = Math.round((x - mx) * c + (y - my) * s), v = -(x - mx) * s + (y - my) * c;
      if (!(u in lo) || v < lo[u]) lo[u] = v;
      if (!(u in hi) || v > hi[u]) hi[u] = v;
      if (u < umin) umin = u; if (u > umax) umax = u;
    }
    var len = umax - umin, a = umin + Math.floor(len * 0.1), b = umax - Math.floor(len * 0.1), e1 = 0, e2 = 0, n = 0, thick = 0;
    // A step of 3 pixels: one-pixel jaggies on a tilted edge cancel out, real lumps (several pixels wide) don't.
    for (var k = a + 3; k <= b - 3; k++) {
      if (!(k in lo) || !(k - 3 in lo) || !(k + 3 in lo)) continue;
      e1 += Math.abs(lo[k - 3] - 2 * lo[k] + lo[k + 3]); e2 += Math.abs(hi[k - 3] - 2 * hi[k] + hi[k + 3]);
      thick += hi[k] - lo[k] + 1; n++;
    }
    // both: how evenly the two edges share the bumps. Lumps show on both sides; cracks mostly on the top.
    return n < 4 ? { v: 0, both: 0 } : { v: (e1 + e2) / n / Math.max(1, thick / n), both: Math.min(e1, e2) / Math.max(e1, e2, 1e-9) };
  }

  // Stool: find the dark shapes in the box, then read their count, length and edges.
  // out (optional): receives the dark-shape mask over the box, so the urine reading can skip it.
  function stool(px, w, h, out) {
    var R = regions(w, h), ref = whiteRef(px, w, h, R), P = boxPixels(px, w, h, R, ref), bw = R.x1 - R.x0, bh = R.y1 - R.y0;
    var L = P.map(function (p) { return lum(p[0], p[1], p[2]); });
    var t = otsu(L), dark = [], light = [];
    L.forEach(function (v) { (v <= t ? dark : light).push(v); });
    var mean = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; };
    var contrast = (mean(light) - mean(dark)) / 255, notes = [], ln = lightNote(ref);
    if (ln) notes.push(ln);
    var mask = new Uint8Array(bw * bh), area = 0;
    if (contrast > 0.18) L.forEach(function (v, i) { if (v <= t) { mask[i] = 1; area++; } });
    // 0.38: only brown counts as stool. Shadows, the drain hole and the bowl's own curve are grey; urine is pale
    // yellow. Dark pixels that are not brown are dropped, and if what is left is small, there is no stool.
    var brownPx = 0;
    if (area) L.forEach(function (v, i) {
      if (!mask[i]) return;
      var p = P[i];
      if (p[0] > p[2] * 1.4 && p[0] >= p[1] && v < 160) brownPx++; else { mask[i] = 0; area--; }
    });
    var frac = area / (bw * bh);
    if (out) { out.mask = mask; out.frac = frac; }
    if (brownPx && frac < 0.02) {
      if (out) { out.mask = new Uint8Array(bw * bh); out.frac = 0; }
      return { kind: 'stool', suggest: null, none: true, notes: notes.concat(['Nothing in the box looks like stool. Dark spots that are grey, like shadows or the drain, are left out.']) };
    }
    // Nothing solid: brown-tinted water reads as watery, clear water as nothing there.
    if (frac < 0.01) {
      var c = [0, 0, 0]; P.forEach(function (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
      c = c.map(function (v) { return v / P.length; });
      // Clearly brown water only: urine is yellow (red and green close), stool-tinted water is brown (green well below red).
      var brown = c[0] > c[2] * 1.6 && c[1] < c[0] * 0.85 && lum(c[0], c[1], c[2]) < 170;
      if (brown) return { kind: 'stool', suggest: 7, notes: notes.concat(['No solid shapes, and the water looks brown.']), shaky: true };
      return { kind: 'stool', suggest: null, none: true, notes: notes.concat(['No stool in the box.']) };
    }
    // Connected shapes (4-neighbour). Specks under 0.4% of the box are noise.
    var lab = new Int32Array(bw * bh), comps = [], minA = Math.max(4, bw * bh * 0.004);
    for (var s = 0; s < mask.length; s++) {
      if (!mask[s] || lab[s]) continue;
      var id = comps.length + 1, stack = [s], cs = { a: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, per: 0 };
      lab[s] = id;
      while (stack.length) {
        var q = stack.pop(), qx = q % bw, qy = (q / bw) | 0;
        cs.a++; cs.sx += qx; cs.sy += qy; cs.sxx += qx * qx; cs.syy += qy * qy; cs.sxy += qx * qy;
        var nb = [qx > 0 ? q - 1 : -1, qx < bw - 1 ? q + 1 : -1, qy > 0 ? q - bw : -1, qy < bh - 1 ? q + bw : -1], edge = false;
        for (var k = 0; k < 4; k++) {
          var r = nb[k];
          if (r < 0 || !mask[r]) { edge = true; continue; }
          if (!lab[r]) { lab[r] = id; stack.push(r); }
        }
        if (edge) cs.per++;
      }
      cs.id = id; comps.push(cs);
    }
    var big = comps.filter(function (c) { return c.a >= minA; }).map(function (c) {
      var mx = c.sx / c.a, my = c.sy / c.a, vxx = c.sxx / c.a - mx * mx, vyy = c.syy / c.a - my * my, vxy = c.sxy / c.a - mx * my;
      var tr = vxx + vyy, det = vxx * vyy - vxy * vxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      var l1 = tr / 2 + disc, l2 = Math.max(0.25, tr / 2 - disc), elong = Math.sqrt(l1 / l2);
      // Edge smoothness: the boundary of an ellipse with the same area and stretch, over the boundary found.
      var a = Math.sqrt(c.a * elong / Math.PI), b = a / elong, hh = Math.pow(a - b, 2) / Math.pow(a + b, 2);
      var ellP = Math.PI * (a + b) * (1 + 3 * hh / (10 + Math.sqrt(4 - 3 * hh)));
      return { a: c.a, elong: elong, smooth: Math.min(1.2, ellP / Math.max(1, c.per)), bump: bumps(lab, bw, bh, c.id, mx, my, 0.5 * Math.atan2(2 * vxy, vxx - vyy)) };
    }).sort(function (x, y) { return y.a - x.a; });
    if (!big.length) return { kind: 'stool', suggest: null, none: true, notes: notes.concat(['Only specks in the box: no stool found.']) };
    var main = big[0], n = big.length, avgSmooth = big.reduce(function (x, c) { return x + c.smooth; }, 0) / n, small = main.a < bw * bh * 0.05, guess;
    if (contrast < 0.3 && avgSmooth < 0.75 || n >= 6 && contrast < 0.45) guess = 6;
    else if (n >= 4 && small) guess = 1;
    else if (main.elong >= 2.2) guess = main.bump.v <= 0.11 ? 4 : main.bump.both < 0.5 ? 3 : 2;
    else if (n >= 2) guess = avgSmooth >= 0.75 ? 5 : n >= 4 ? 1 : 6;
    else guess = main.smooth < 0.7 ? 2 : 5;
    notes.push('Shape from one photo is a rough guess. Check it against the pictures.');
    var flags = [], dk = [0, 0, 0], dn = 0;
    P.forEach(function (p, i) { if (mask[i]) { dk[0] += p[0]; dk[1] += p[1]; dk[2] += p[2]; dn++; } });
    if (dn) {
      dk = dk.map(function (v) { return v / dn; });
      if (dk[0] > dk[1] * 1.6 && dk[0] > 90) notes.push('Some red shows. Beets and red foods do that; if you see blood, ask a doctor.');
      else if (lum(dk[0], dk[1], dk[2]) < 28) notes.push('It looks very dark. Iron and some foods do that; black, tarry stool that keeps happening is worth asking a doctor about.');
    }
    return { kind: 'stool', suggest: guess, flags: flags, notes: notes, shaky: true,
      raw: { pieces: n, stretch: Math.round(main.elong * 10) / 10, bump: Math.round(main.bump.v * 1000) / 1000, both: Math.round(main.bump.both * 100) / 100, smooth: Math.round(avgSmooth * 100) / 100, contrast: Math.round(contrast * 100) / 100 } };
  }

  function analyze(kind, px, w, h) { return kind === 'urine' ? urine(px, w, h) : stool(px, w, h); }

  /* One photo, both readings: the stool shapes first, then the urine shade from the water around them.
     Each side only suggests when it found something: clear water gives no urination, an empty bowl no stool. */
  function analyzeBoth(px, w, h) {
    var out = {}, st = stool(px, w, h, out), ur;
    if (st.suggest === 7 && out.frac < 0.01) ur = { kind: 'urine', suggest: null, notes: ['The water looks brown, so the urine shade can\'t be read. Pick it by eye.'] };
    else if (out.frac > 0.6) ur = { kind: 'urine', suggest: null, notes: ['Too little clear water in the box to read a shade. Pick it by eye.'] };
    else {
      // Grow the mask by two pixels: the water right at a stool's edge is tinted by it.
      var m = out.mask, R = regions(w, h), bw = R.x1 - R.x0, bh = R.y1 - R.y0, grown = m ? new Uint8Array(m.length) : null;
      if (m) for (var y = 0; y < bh; y++) for (var x = 0; x < bw; x++) {
        if (!m[y * bw + x]) continue;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          var yy = y + dy, xx = x + dx; if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) grown[yy * bw + xx] = 1;
        }
      }
      ur = urine(px, w, h, grown);
      if (ur.suggest === 1) { ur.suggest = null; ur.clear = true; ur.notes = ['The water looks clear. If you urinated and it was very pale, pick shade 1 or 2 by eye.']; }
      else if (ur.suggest && out.frac >= 0.01) ur.notes = (ur.notes || []).filter(function (n) { return !/Bowl water/.test(n); }).concat(['Read from the water around the stool. Stool can tint it darker and bowl water dilutes it, so check it by eye.']);
    }
    if (st.suggest === null && !st.notes.some(function (n) { return /light|bowl/.test(n); })) st = { kind: 'stool', suggest: null, none: true, notes: ['No stool found in the box, so none is suggested.'] };
    return { stool: st, urine: ur };
  }

  /* ---------- day numbers for Trends and comparisons ---------- */
  // Entries of one day: average stool type, number of bowel movements, average urine color, number of urinations.
  function dayStats(entries) {
    var st = entries.filter(function (e) { return e.type === 'stool'; }), ur = entries.filter(function (e) { return e.type === 'urine'; });
    // Visits logged without a type or shade count as visits, never toward the average.
    var avg = function (a, k) { a = a.filter(function (e) { return e[k] > 0; }); return a.length ? Math.round(a.reduce(function (x, e) { return x + e[k]; }, 0) / a.length * 10) / 10 : null; };
    return { stool: avg(st, 'bristol'), bm: st.length || null, urine: avg(ur, 'color'), pee: ur.length || null };
  }
  // Urinations during the night that ends on `wake`: after bedtime the evening before, before getting up.
  // Without ring bed times: marked "Woke me up", or between midnight and 6 AM.
  function nightTrips(evening, morning, bedStart, bedEnd, wakeDay) {
    var n = 0, any = false;
    evening.concat(morning).forEach(function (e) {
      if (e.type !== 'urine') return;
      any = true;
      // Entries are grouped by configurable day start. Use calendar time for
      // the overnight window so a flagged visit cannot spill into the next night.
      const date = wakeDay || (bedEnd && bedEnd.slice(0, 10));
      const hour = e.at.slice(11, 13);
      const sameNight = date ? (e.at.slice(0,10) === date ? hour < '12' :
        e.at.slice(0,10) < date && hour >= '12') :
        (morning.includes(e) ? hour < '12' : hour >= '12');
      var night = sameNight && (e.flags || []).includes('Woke me up');
      if (!night && bedStart && bedEnd) night = e.at >= bedStart.slice(0, 16) && e.at <= bedEnd.slice(0, 16);
      else if (!night && !bedStart) night = sameNight && hour < '06';
      if (night) n++;
    });
    return any ? n : null;
  }

  var api = { BRISTOL: BRISTOL, URINE: URINE, STOOL_FLAGS: STOOL_FLAGS, URINE_FLAGS: URINE_FLAGS, WATCH: WATCH,
    bristolWord: bristolWord, urineWord: urineWord, bristolBand: bristolBand, urineBand: urineBand,
    analyze: analyze, analyzeBoth: analyzeBoth, dayStats: dayStats, nightTrips: nightTrips, _otsu: otsu };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenBathroom = api;
})(this);
