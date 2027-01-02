/* Lumen: sleep stages and lying awake, estimated from the ring's heartbeats and movement (Jan 2027).

   The ring sends no stages to Lumen, so two small networks read each half minute of the night: how fast the heart beats
   against the night's own usual, how much it varies, how regular the breathing in it is, and how strongly the hand
   moved. They were taught on nights from sleep labs where experts marked every half minute (docs/SLEEP-STAGES.md says
   which, how well they agree with them, and how to teach them again). Weights: stagesnet.js. No DOM, so Node can run it. */
(function (root) {
  'use strict';
  var F = 11, HZ = 2, EP = 30, HANN = {};
  function med(a) { if (!a.length) return NaN; var s = Float64Array.from(a).sort(), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function features(beats, n) {
    var b = [], i, j, k;
    for (i = 0; i < beats.length; i++) {          // a beat far from its neighbours is a missed or extra one
      var w = []; for (j = Math.max(0, i - 5); j < Math.min(beats.length, i + 6); j++) { var bv = beats[j][1]; for (k = w.length; k > 0 && w[k - 1] > bv; k--) w[k] = w[k - 1]; w[k] = bv; }
      var m = w.length % 2 ? w[w.length >> 1] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2; if (beats[i][1] >= 300 && beats[i][1] <= 2000 && Math.abs(beats[i][1] - m) < 0.25 * m) b.push(beats[i]);
    }
    var N = n * 30 * HZ, hr = new Float64Array(N).fill(NaN);
    for (i = 1; i < b.length; i++) {
      var a = b[i - 1], c = b[i]; if (c[0] - a[0] > 5 || c[0] <= a[0]) continue;
      for (k = Math.max(0, Math.ceil(a[0] * HZ)); k < N && k <= c[0] * HZ; k++) { var f = (k / HZ - a[0]) / (c[0] - a[0]); hr[k] = 60000 / (a[1] + f * (c[1] - a[1])); }
    }
    var ds = [], dt = [];
    for (i = 1; i < b.length; i++) if (Math.abs(b[i][0] - b[i - 1][0] - b[i][1] / 1000) < 0.15) { dt.push(b[i][0]); ds.push(b[i][1] - b[i - 1][1]); }
    // smoothed heart rate (5 s) for short rises
    var sm = new Float64Array(N).fill(NaN);
    for (i = 0; i < N; i++) { var s = 0, q = 0; for (j = Math.max(0, i - 5); j < Math.min(N, i + 6); j++) if (hr[j] === hr[j]) { s += hr[j]; q++; } if (q > 5) sm[i] = s / q; }
    function slice(from, to, src) { var o = []; for (var z = Math.max(0, from); z < Math.min(N, to); z++) if (src[z] === src[z]) o.push(src[z]); return o; }
    function avg(v) { var t = 0; for (var z = 0; z < v.length; z++) t += v[z]; return v.length ? t / v.length : NaN; }
    function sd(v) { var m = avg(v), t = 0; for (var z = 0; z < v.length; z++) t += (v[z] - m) * (v[z] - m); return v.length > 1 ? Math.sqrt(t / v.length) : NaN; }
    // power between two frequencies in a window, straight line taken out, Hann window; gaps filled with the line
    function power(from, len, B) {
      var x = new Float64Array(len), have = 0, z, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (z = 0; z < len; z++) { var v = from + z >= 0 && from + z < N ? hr[from + z] : NaN; x[z] = v; if (v === v) { have++; sx += z; sy += v; sxx += z * z; sxy += z * v; } }
      if (have < len * 0.6) return null;
      var sl = (have * sxy - sx * sy) / (have * sxx - sx * sx), ic = (sy - sl * sx) / have, mean = sy / have, hann = HANN[len] || (HANN[len] = x.map(function (_, z) { return 0.5 - 0.5 * Math.cos(2 * Math.PI * z / (len - 1)); })), out = [];
      for (z = 0; z < len; z++) x[z] = x[z] === x[z] ? (x[z] - ic - sl * z) / mean * hann[z] : 0;
      for (var q = 0; q < B.length; q += 3) { // three frequencies a pass over the window
        var A = B[q], C = q + 1 < B.length ? B[q + 1] : 0, D = q + 2 < B.length ? B[q + 2] : 0, a1 = 0, a2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0;
        for (z = 0; z < len; z++) { var xz = x[z], a0 = xz + A * a1 - a2, c0z = xz + C * c1 - c2, d0 = xz + D * d1 - d2; a2 = a1; a1 = a0; c2 = c1; c1 = c0z; d2 = d1; d1 = d0; }
        out.push((a1 * a1 + a2 * a2 - A * a1 * a2) / (len * have));
        if (q + 1 < B.length) out.push((c1 * c1 + c2 * c2 - C * c1 * c2) / (len * have));
        if (q + 2 < B.length) out.push((d1 * d1 + d2 * d2 - D * d1 * d2) / (len * have));
      }
      return out;
    }
    var HF = [], LF = [], VL = []; for (f = 0.14; f <= 0.4001; f += 0.01) HF.push(f); for (f = 0.04; f < 0.1399; f += 0.01) LF.push(f); for (f = 0.006; f < 0.0399; f += 0.004) VL.push(f);
    var cosOf = function (f) { return 2 * Math.cos(2 * Math.PI * f / HZ); }, cHF = HF.map(cosOf), cLF = LF.map(cosOf), cVL = VL.map(cosOf);
    var out = [], p0 = 0;
    for (var e = 0; e < n; e++) {
      var t0 = e * 30, c0 = (t0 + 15) * HZ, r = new Array(F).fill(NaN), in30 = slice(t0 * HZ, (t0 + 30) * HZ, hr);
      if (in30.length >= 20) { r[0] = Math.log(avg(in30)); r[1] = Math.log(sd(slice(c0 - 60, c0 + 60, hr)) / avg(in30) + 1e-3); }
      while (p0 < dt.length && dt[p0] < t0 - 45) p0++;
      var q2 = 0, qn = 0; for (k = p0; k < dt.length && dt[k] < t0 + 75; k++) { q2 += ds[k] * ds[k]; qn++; }
      if (qn >= 30) r[2] = 0.5 * Math.log(q2 / qn + 4);
      var v5 = slice(c0 - 300, c0 + 300, hr); if (v5.length > 300) r[3] = Math.log(sd(v5) / avg(v5) + 1e-3);
      var h = power(c0 - 120, 240, cHF), l = power(c0 - 120, 240, cLF), v = power(c0 - 300, 600, cVL);
      if (h && l) {
        var sh = 0, sl2 = 0, top = 0; h.forEach(function (x, z) { sh += x; if (x > h[top]) top = z; }); l.forEach(function (x) { sl2 += x; });
        var near = 0; h.forEach(function (x, z) { if (Math.abs(z - top) <= 3) near += x; });
        r[4] = Math.log(sh + 1e-7); r[5] = Math.log(sl2 + 1e-7); r[7] = near / (sh + 1e-12); r[8] = HF[top];
      }
      if (v) r[6] = Math.log(v.reduce(function (x, y) { return x + y; }, 0) + 1e-7);
      var s30 = slice(t0 * HZ, (t0 + 30) * HZ, sm), s3 = slice(c0 - 180, c0 + 180, sm);
      if (s30.length >= 20 && s3.length >= 180) { var base = med(s3); r[9] = Math.log(Math.max.apply(null, s30) / base); }
      r[10] = in30.length / (30 * HZ);
      out.push(r);
    }
    return out;
  }

  /* ---------- the readings of one night ---------- */
  /* Beats on one line of time. The ring stamps its groups of six up to a few seconds off, while the intervals inside
     follow on without a gap: so a group goes on from the last beat when its own time is within 5 seconds of that, and is
     pulled slowly to its own time. ev: the night's events; n.start in ring time (tenths of a second). [[seconds, ms]] */
  function beatLine(ev, n) {
    var out = [], at = null;
    ev.forEach(function (e) {
      if (e.tag !== 0x60 || !e.ibi || e.ts <= n.start - 1800 || e.ts > n.end + 1800) return;
      var end = (e.ts - n.start) / 10, len = 0; e.ibi.forEach(function (v) { len += (v || 800) / 1000; });
      var t = end - len; if (at !== null && Math.abs(t - at) < 5) t = at + (t - at) * 0.03; else if (at !== null && t < at) return;
      e.ibi.forEach(function (v) { t += (v || 800) / 1000; if (v > 0) out.push([t, v]); });
      at = t;
    });
    return out;
  }
  /* How strongly the hand moved in each half minute, as logs over the night's own quiet: 0 when still, 2.5 at most.
     From the ring's motion numbers (0x72, acm: the second is the strongest) where they came, else its four movement
     levels (0x6b, level), else its activity minutes (0x50): what those usually go with was read off real nights. */
  var LEVEL = [0, 4.2, 6, 6.1];
  function moving(ev, n, k) {
    var acm = new Float64Array(k).fill(NaN), lev = new Float64Array(k).fill(NaN), met = new Float64Array(k).fill(NaN), i, t;
    var ep = function (ts) { return Math.floor((ts - n.start) / (EP * 10)); };
    ev.forEach(function (e) {
      if (e.tag === 0x72 && e.acm) { i = ep(e.ts - 150); if (i >= 0 && i < k) acm[i] = e.acm[1]; }
      else if (e.tag === 0x6b && e.level) e.level.forEach(function (v, j) { i = ep(e.ts - (e.level.length - 1 - j) * 300 - 150); if (i >= 0 && i < k) lev[i] = LEVEL[v]; });
      else if (e.tag === 0x50 && e.met) e.met.forEach(function (v, j) { t = e.ts - (e.met.length - j) * 600; var x = v < 0.95 ? 0 : v < 1.05 ? 4.3 : v < 1.35 ? 5.3 : 6.2; for (i = ep(t + 1); i <= ep(t + 599); i++) if (i >= 0 && i < k) met[i] = x; });
    });
    var have = Array.from(acm).filter(function (v) { return v === v; }).sort(function (a, b) { return a - b; }), low = have.length ? have[Math.floor(have.length * 0.2)] + 1 : 1, any = false, out = [];
    for (i = 0; i < k; i++) {
      var v = have.length >= k / 4 && acm[i] === acm[i] ? Math.log((acm[i] + 1) / low) : lev[i] === lev[i] ? lev[i] : met[i];
      if (v === v) any = true;
      out.push(v === v ? Math.min(2.5, Math.max(0, (v - 1) / 2)) : 0);
    }
    return any ? out : null;
  }

  /* ---------- the networks ---------- */
  var NET = null;
  function net() {
    if (NET) return NET;
    var N = root.LumenStagesNet || (typeof require === 'function' ? require('./stagesnet.js') : null);
    NET = { scale: N.scale, lean: N.lean, nets: N.nets.map(function (M) {
      var s = typeof atob === 'function' ? atob(M.w) : Buffer.from(M.w, 'base64').toString('binary'), at = 0;
      return M.layers.map(function (L) {
        var w = new Float64Array(L.out * L.in * L.k);
        for (var i = 0; i < w.length; i++) { var v = s.charCodeAt(at++); w[i] = Math.fround((v > 127 ? v - 256 : v) * L.s[Math.floor(i / (L.in * L.k))]); }
        return { out: L.out, in: L.in, k: L.k, d: L.d, w: w, b: Float32Array.from(L.b) };
      });
    }) };
    return NET;
  }
  /* One layer. The night gets quiet room on both sides, so no step has to ask whether it is still inside it, and six
     terms are added a pass: fetching and storing the sum for each was most of the work. */
  function conv(x, n, L) {
    var K = L.k, D = L.d, T = L.in * K, pad = (K - 1) / 2 * D, M = n + 2 * pad, X = new Float64Array(L.in * M), y = new Float64Array(L.out * n), W = L.w, t, i;
    for (i = 0; i < L.in; i++) X.set(x.subarray(i * n, i * n + n), i * M + pad);
    for (var o = 0; o < L.out; o++) {
      var s = y.subarray(o * n, o * n + n), at = o * T, m = 0; s.fill(L.b[o]);
      var from = function (m) { return (m / K | 0) * M + m % K * D; };
      for (; m + 6 <= T; m += 6) {
        var w0 = W[at + m], w1 = W[at + m + 1], w2 = W[at + m + 2], w3 = W[at + m + 3], w4 = W[at + m + 4], w5 = W[at + m + 5];
        var p0 = from(m), p1 = from(m + 1), p2 = from(m + 2), p3 = from(m + 3), p4 = from(m + 4), p5 = from(m + 5);
        for (t = 0; t < n; t++) s[t] += w0 * X[p0 + t] + w1 * X[p1 + t] + w2 * X[p2 + t] + w3 * X[p3 + t] + w4 * X[p4 + t] + w5 * X[p5 + t];
      }
      for (; m < T; m++) { w0 = W[at + m]; p0 = from(m); for (t = 0; t < n; t++) s[t] += w0 * X[p0 + t]; }
    }
    return y;
  }
  // Rows of raw numbers to what the network reads: each against the night's own middle.
  var REL = [0, 1, 2, 3, 4, 5, 6, 8];
  function inputs(rows, move) {
    var n = rows.length, sc = net().scale, col = function (c) { return rows.map(function (r) { return r[c]; }).filter(function (v) { return v === v; }); }, mid = {};
    REL.forEach(function (c) { mid[c] = med(col(c)); });
    var hr = col(0).sort(function (a, b) { return a - b; }), q = (hr.length - 1) * 0.1, lo = hr[Math.floor(q)] + (q % 1) * ((hr[Math.ceil(q)] || 0) - hr[Math.floor(q)]);
    var x = new Float32Array(15 * n), put = function (c, i, v) { x[c * n + i] = v === v ? Math.max(-5, Math.min(5, v)) : 0; };
    rows.forEach(function (r, i) {
      for (var c = 0; c < F; c++) put(c, i, (r[c] - (mid[c] !== undefined ? mid[c] : c === 7 ? 0.5 : c === 10 ? 1 : 0)) / sc[c]);
      put(11, i, (r[0] - lo) / sc[0]);
      if (move) { x[12 * n + i] = move[i]; x[13 * n + i] = 1; }
      x[14 * n + i] = i / 960;
    });
    return x;
  }
  // [awake, light, deep, REM] chances for each half minute: networks taught apart, averaged, miss less than one.
  function chances(rows, move) {
    var N = net(), n = rows.length, x0 = inputs(rows, move), out = rows.map(function () { return [0, 0, 0, 0]; }), i, c;
    N.nets.forEach(function (L) {
      var x = conv(x0, n, L[0]);
      for (i = 1; i < L.length - 1; i++) { var y = conv(x, n, L[i]); for (c = 0; c < x.length; c++) if (y[c] > 0) x[c] += y[c]; }
      var z = conv(x, n, L[L.length - 1]);
      for (i = 0; i < n; i++) { var s = 0, p = []; for (c = 0; c < 4; c++) { p.push(Math.exp(z[c * n + i] + N.lean[c])); s += p[c]; } for (c = 0; c < 4; c++) out[i][c] += p[c] / s / N.nets.length; }
    });
    return out;
  }

  /* ---------- one night ---------- */
  var NAME = ['a', 'l', 'd', 'r'], HOW = 2;
  /* The night from the ring's events (ring.js night()): n.start, n.end in ring time. null without beats over most of it.
     { how, hyp: "a4l22d18...", awake, light, deep, rem (seconds), latency }. hyp has one letter a half minute. */
  var KEPT = {};  // every sync reads the last nights again: the same readings give the same answer
  function read(ev, n) {
    var k = Math.round((n.end - n.start) / (EP * 10)), key = [n.start, n.end, ev.length, ev.length && ev[ev.length - 1].ts, n.parts ? n.parts.length : 0].join();
    if (KEPT[key] !== undefined) return KEPT[key] && Object.assign({}, KEPT[key]);
    if (k < 180 * 60 / EP || k > 2400) return null;
    var beats = beatLine(ev, n), got = 0; beats.forEach(function (b) { if (b[0] >= 0 && b[0] <= k * EP) got += b[1] / 1000; });
    if (got < 0.5 * k * EP) return null;
    if (Object.keys(KEPT).length > 30) KEPT = {};
    var st = path(features(beats, k), moving(ev, n, k));
    // The spell awake between two parts of a broken night was already known to be one.
    if (n.parts) st = st.map(function (s, i) { var t = n.start + (i + 0.5) * EP * 10; return n.parts.some(function (p) { return t > p.start && t <= p.end; }) ? s : 0; });
    KEPT[key] = sum(st, (n.end - n.start) / 10 / k);
    return Object.assign({}, KEPT[key]);
  }
  function path(rows, move) {
    var st = chances(rows, move).map(function (p) { return p.indexOf(Math.max.apply(null, p)); }), i;
    // Three minutes and more without a beat while the hand moves: the ring had stopped watching for sleep.
    runs(st.map(function (_, k) { return rows[k][10] > 0.2; })).forEach(function (r) {
      if (r.v || r.n < 6 || !move) return;
      var s = 0; for (i = r.at; i < r.at + r.n; i++) s += move[i]; if (s / r.n > 0.5) for (i = r.at; i < r.at + r.n; i++) st[i] = 0;
    });
    // A short doze alone in a long spell awake is a quiet hand: 6 minutes between two times 10, or 10 between two times 20 (Webster 1982).
    [[12, 20], [20, 40]].forEach(function (w) {
      runs(st.map(function (s) { return s > 0; })).forEach(function (r, k, all) {
        if (!r.v || r.n > w[0] || k && all[k - 1].n < w[1] || k < all.length - 1 && all[k + 1].n < w[1] || all.length < 2) return;
        for (i = r.at; i < r.at + r.n; i++) st[i] = 0;
      });
    });
    return st;
  }
  function runs(a) { var out = []; a.forEach(function (v, i) { var l = out[out.length - 1]; if (l && l.v === v) l.n++; else out.push({ v: v, at: i, n: 1 }); }); return out; }
  function sum(st, ep) {
    var c = [0, 0, 0, 0], on = -1, run = 0;
    st.forEach(function (s, i) { c[s]++; run = s ? run + 1 : 0; if (on < 0 && run === 20) on = i - 19; });  // ten minutes asleep in a row
    return { how: HOW, hyp: st.map(function (s) { return NAME[s]; }).join('').replace(/(.)\1*/g, function (x) { return x[0] + x.length; }),
      awake: Math.round(c[0] * ep), light: Math.round(c[1] * ep), deep: Math.round(c[2] * ep), rem: Math.round(c[3] * ep), latency: on < 0 ? null : Math.round(on * ep) };
  }

  var api = { read: read, features: features, chances: chances, path: path, sum: sum, beatLine: beatLine, moving: moving, HOW: HOW };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenStages = api;
})(this);
