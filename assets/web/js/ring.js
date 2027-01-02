/* Lumen: turns raw events read from a supported ring over Bluetooth into one record per day,
   in the same shape the export importer makes. Event layouts follow Th0rgal's open ring
   protocol project (MIT). Plain JS, no DOM, so Node tests can run it.

   Input is the text file the app keeps, one line per item:
     E <tag hex> <ring time in deciseconds> <body hex>   an event from the ring
     A <ring time in deciseconds> <unix seconds>          a clock anchor taken by the phone
     W <ring time in deciseconds>                         older events were dropped before this time */
(function (root) {
  'use strict';

  function bytes(hex) { var b = []; for (var i = 0; i + 1 < hex.length; i += 2) b.push(parseInt(hex.substr(i, 2), 16)); return b; }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }
  function i16(b, o) { var v = b[o] | (b[o + 1] << 8); return v >= 32768 ? v - 65536 : v; }
  function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function median(a) { if (!a.length) return null; var s = a.slice().sort(function (x, y) { return x - y; }); return s[s.length >> 1]; }

  /* ---------- decoders (reference project events.rs) ---------- */
  var STRONG = { 0x42: 1, 0x85: 1 };  // events that carry the ring's own date and time
  var PHASE = ['deep', 'light', 'rem', 'awake'];
  var decode = {
    0x42: function (b) { return b.length >= 4 ? { unix: u32(b, 0) } : null; },                  // time_sync
    0x85: function (b) { return b.length >= 10 ? { unix: u32(b, 0) } : null; },                 // rtc_beacon
    0x41: function () { return { boot: true }; },                                                // ring_start
    0x46: temps, 0x75: temps,                                                                    // temperatures
    0x5d: function (b) {                                                                         // hrv: (hr, rmssd) per 5 min
      if (!b.length || b.length % 2) return null;
      var hr = [], rm = []; for (var i = 0; i < b.length; i += 2) { hr.push(b[i]); rm.push(b[i + 1]); }
      return { hr: hr, rmssd: rm };
    },
    0x4b: phases, 0x4e: phases, 0x5a: phases,                                                    // hypnogram
    0x76: function (b) { return b.length >= 8 ? { start: u32(b, 0), end: u32(b, 4) } : null; },  // bedtime period
    0x6a: function (b) {                                                                         // sleep period info
      if (b.length < 10 || b[6] >= 120 || b[7] > 2) return null;
      return { hr: b[0] * 0.5, breath: b[4] / 8, motion: b[6], state: b[7] };
    },
    0x80: function (b) {                                                                         // green IBI + quality (Ring 5)
      if (b.length < 2 || b.length % 2) return null;
      var ibi = []; for (var i = 0; i < b.length; i += 2) { var v = (b[i + 1] & 7) | (b[i] << 3), q = (b[i + 1] >> 3) & 3; ibi.push(q === 1 && v >= 300 && v <= 2000 ? v : 0); }
      return { ibi: ibi };
    },
    0x60: function (b) {                                                                         // IBI and amplitude (older rings)
      if (b.length !== 14) return null;
      var v = [
        (b[6] & 1) | (b[0] << 3) | ((b[12] >> 5) & 6), (b[7] & 1) | (b[1] << 3) | ((b[12] >> 3) & 6), (b[8] & 1) | (b[2] << 3) | ((b[12] >> 1) & 6),
        (b[9] & 1) | (b[3] << 3) | ((b[12] & 3) << 1), (b[10] & 1) | (b[4] << 3) | ((b[13] >> 5) & 6), (b[11] & 1) | (b[5] << 3) | ((b[13] >> 3) & 6)];
      var up = b[13] & 15; // how far the pulse sizes were scaled down to fit
      return { ibi: v.map(function (x) { return x >= 300 && x <= 2000 ? x : 0; }), amp: [6, 7, 8, 9, 10, 11].map(function (i) { return (b[i] >> 1) << up; }), raw: true };
    },
    0x6f: function (b) {                                                                         // SpO2 % per second
      if (b.length < 2) return null;
      var end = b[b.length - 1] === 0xff ? b.length - 1 : b.length, v = [];
      for (var i = 1; i < end; i++) if (b[i] >= 50 && b[i] <= 100) v.push(b[i]);
      return v.length ? { spo2: v } : null;
    },
    0x8b: function (b) {                                                                         // SpO2 R-ratio + perfusion (Ring 5)
      if (b.length < 4 || (b.length - 1) % 3) return null;
      var v = [], q = [];
      for (var o = 1; o + 3 <= b.length; o += 3) {
        var r = ((b[o] << 8) | b[o + 1]) / 16384, pct = -13.4 * r * r - 5.1 * r + 105.2;  // the "SpO2 simple" curve, gen4 constants
        if (r > 0.2 && r < 2) { v.push(Math.max(85, Math.min(100, pct))); q.push(b[o + 2]); }
      }
      return v.length ? { spo2: v, sig: q, est: true } : null;
    },
    0x6b: function (b) {                                                                         // motion period: 2 bits per 30 seconds, 0 still to 3
      if (b.length < 2) return null;
      var v = []; for (var i = 1; i < b.length; i++) for (var s = 6; s >= 0; s -= 2) v.push((b[i] >> s) & 3);
      return { level: v };
    },
    0x72: function (b) {                                                                         // movement while quiet, strengths per 30 seconds
      if (b.length !== 12) return null;
      var v = []; for (var i = 0; i < 12; i += 2) v.push(b[i] | (b[i + 1] << 8));
      return { acm: v };
    },
    0x50: function (b) {                                                                         // activity: state + MET bins
      if (b.length < 2) return null;
      return { met: b.slice(1).map(function (x) { return x < 0x80 ? x * 0.1 : 12.8 + (x - 128) * 0.2; }) };
    },
    /* Walking rhythm, every 30 seconds of movement: three stretches of 10 seconds, 8 bytes each, running on from 0x7e into
       0x7f. Of each: how much the hand moved, its main rhythm a minute, and how clear that rhythm is. */
    0x7e: function (b) { return b.length === 14 ? { walk: [[b[0], b[1], b[2]], [b[8], b[9], b[10]]] } : null; },
    0x7f: function (b) { return b.length === 14 ? { walk: [[b[2], b[3], b[4]]] } : null; }
  };
  function temps(b) {
    if (!b.length || b.length % 2) return null;
    var t = []; for (var i = 0; i < b.length; i += 2) { var c = i16(b, i) / 100; if (c < -40 || c > 85) return null; t.push(c); }
    return { temps: t };
  }
  function phases(b) {
    if (b.length < 2) return null;
    var p = []; for (var i = 1; i < b.length; i++) for (var s = 6; s >= 0; s -= 2) p.push(PHASE[(b[i] >> s) & 3]);
    return { header: b[0], phases: p };
  }

  /* ---------- reading the file ----------
     since (unix seconds, optional): only events from then on are decoded; older lines are skipped after a quick look
     at their time. Clock anchors are always read, so every kept event still gets a date. */
  function parse(text, since) {
    var ev = [], anchors = [], boots = [], seen = {}, windowDs = 0, lines = String(text || '').split('\n'), later = [], clocks = [];
    var now = Date.now() / 1000 + 86400;
    function anchorOk(a) { return a.unix > 1577836800 && a.unix < now; }
    // Pass 1: anchors only (the 'A' lines and the ring's own clock events), so the cut can be put in ring time.
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.charCodeAt(0) === 65) { var a = line.trim().split(' '); if (a.length >= 3) anchors.push({ ds: +a[1], unix: +a[2], phone: true }); }
      else if (line.charCodeAt(0) === 87) { var w = line.trim().split(' '); if (w.length >= 2) windowDs = Math.max(windowDs, +w[1]); }
      else if (line.charCodeAt(0) === 69) {
        later.push(line);
        // "E 42 " and "E 85 ": the ring's own clock events, set aside here so finding the cut reads only these.
        if (since > 0 && line.charCodeAt(1) === 32 && line.charCodeAt(4) === 32 && (line.charCodeAt(2) === 52 && line.charCodeAt(3) === 50 || line.charCodeAt(2) === 56 && line.charCodeAt(3) === 53)) clocks.push(line);
      }
    }
    var cutDs = -Infinity;
    if (since > 0) {
      var good = anchors.filter(anchorOk);
      clocks.forEach(function (l) { var f = l.trim().split(' '), d = decode[parseInt(f[1], 16)](bytes(f[3] || '')); if (d && anchorOk({ unix: d.unix })) good.push({ ds: +f[2], unix: d.unix }); });
      good = onTime(good);
      if (good.length) {
        var best = good[0]; good.forEach(function (g) { if (Math.abs(g.unix - since) < Math.abs(best.unix - since)) best = g; });
        cutDs = best.ds + (since - best.unix) * 10;
        windowDs = Math.max(windowDs, Math.round(cutDs));
      }
    }
    var cutting = cutDs > -Infinity;
    later.forEach(function (line) {
      /* The cut first, read off the line as it is written ("E <kind> <time> <body>"). In an everyday sync most of the
         file is older than the cut, and taking every one of those lines apart to find that out was most of the time
         spent reading. A line written any other way goes through the full reading below, as before. */
      if (cutting) {
        var a = line.indexOf(' ', 2), b = a > 2 ? line.indexOf(' ', a + 1) : -1;
        if (b > a + 1 && +line.slice(a + 1, b) < cutDs) { var kind = parseInt(line.slice(2, a), 16); if (!STRONG[kind] && kind !== 0x41) return; }
      }
      var f = line.trim().split(' ');
      if (f.length < 3) return;
      var ts = +f[2], tag = parseInt(f[1], 16);
      if (ts < cutDs && !STRONG[tag] && tag !== 0x41) return;
      var key = f[1] + ' ' + f[2] + ' ' + (f[3] || '');
      if (seen[key]) return; seen[key] = 1;  // the same event can arrive twice after a dropped link
      var d = decode[tag] ? decode[tag](bytes(f[3] || '')) : null;
      if (d && d.boot) boots.push(ts);
      else if (d) { d.tag = tag; d.ts = ts; ev.push(d); }
    });
    ev.sort(function (a, b) { return a.ts - b.ts; });
    ev.forEach(function (e) { if (STRONG[e.tag] && e.unix > 1577836800 && e.unix < now) anchors.push({ ds: e.ts, unix: e.unix }); });
    anchors = onTime(anchors.filter(anchorOk), boots);
    return { events: ev, anchors: anchors, boots: boots.sort(function (a, b) { return a - b; }), windowDs: windowDs };
  }

  /* The phone's anchors that can be trusted, in ring order. A ring that lay off the finger has nothing new to give, so a
     sync then pairs "now" with a reading hours old. Left in, every reading near that one moved by those hours, last
     night included. The ring's counter never runs fast, so an anchor is late when a later one puts the clock over an
     hour earlier, or when the ring's own clock did before it with no restart in between. */
  function onTime(list, boots) {
    function off(a) { return a.unix - a.ds / 10; }
    var l = list.slice().sort(function (a, b) { return a.ds - b.ds; }), least = Infinity, own = null, k = 0, bs = (boots || []).slice().sort(function (a, b) { return a - b; });
    for (var i = l.length - 1; i >= 0; i--) { if (l[i].phone && off(l[i]) > least + 3600) l[i] = null; else least = Math.min(least, off(l[i])); }
    return l.filter(function (a) {
      if (!a) return false;
      while (k < bs.length && bs[k] <= a.ds) { own = null; k++; }
      if (!a.phone) { own = a; return true; }
      return !(boots && own && off(a) > off(own) + 3600);
    });
  }

  /* Ring time (deciseconds) to unix seconds, using the nearest clock anchor.
     - The phone's own anchor pairs "now" with the newest reading, which can be some minutes old, so every time from
       it can run late: hours late when a read stopped halfway through a backlog. It is only used where the ring
       restarted since its own nearest time event, and the two are over an hour apart.
     - The ring's counter stops while its battery is flat. When the clock moved on much further than the counter
       between two anchors, readings from before the restart follow the earlier anchor and later ones the later.
       Between several restarts nobody can tell: null, so the reading is left out and not given a wrong time. */
  function nearest(list, ds) {
    var best = list[0];
    for (var i = 1; i < list.length; i++) if (Math.abs(list[i].ds - ds) < Math.abs(best.ds - ds)) best = list[i];
    return best;
  }
  function clock(anchors, boots) {
    var own = anchors.filter(function (a) { return !a.phone; });
    var use = own.length ? anchors.filter(function (a) {
      if (!a.phone) return true;
      var n = nearest(own, a.ds); if (Math.abs(a.unix - (n.unix + (a.ds - n.ds) / 10)) <= 3600) return false;
      return (boots || []).some(function (b) { return b > Math.min(a.ds, n.ds) && b <= Math.max(a.ds, n.ds); });
    }) : anchors.slice();
    use.sort(function (a, b) { return a.ds - b.ds; });
    return function (ds) {
      if (!use.length) return null;
      // A look-up by halves: every beat of two weeks asks for its time here, and there are hundreds of anchors.
      var lo = 0, hi = use.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (use[mid].ds <= ds) lo = mid + 1; else hi = mid; }
      var prev = lo ? use[lo - 1] : null, next = lo < use.length ? use[lo] : null, best = next;
      if (prev && (!next || ds - prev.ds <= next.ds - ds)) { best = prev; for (var i = lo - 2; i >= 0 && use[i].ds === prev.ds; i--) best = use[i]; }
      if (prev && next) {
        var ran = (next.ds - prev.ds) / 10, wall = next.unix - prev.unix;
        if (wall - ran > Math.max(1800, ran * 0.02)) {
          var bs = (boots || []).filter(function (b) { return b > prev.ds && b <= next.ds; });
          if (bs.length) {
            if (ds < bs[0]) best = prev;
            else if (ds >= bs[bs.length - 1]) best = next;
            else return null;
          } else if (ds < next.ds) best = prev; // the restart itself was never read: the earlier clock held until it, the later one starts after it
        }
      }
      return best.unix + (ds - best.ds) / 10;
    };
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  // The wall clock where the reading was taken: after a flight, the days before it keep their own hours (place.js).
  var PL = root.LumenPlace || (typeof require === 'function' ? require('./place.js') : null);
  function localDay(unix) { return PL.day(unix); }
  function localIso(unix) { return PL.iso(unix); }

  /* ---------- nights ---------- */
  // 0.133.1: a night broken by a long spell awake is one night. Its parts are joined (joinParts) instead of keeping only
  // the longest, which showed 3 hours for a night of 6.
  function nights(ev, toUnix) {
    var sent = {}, parts = [], marks = sleepPoints(ev);
    function part(x, est) {
      var s = toUnix(x.start), en = toUnix(x.end);
      if (s !== null && en !== null && en > s) parts.push({ start: x.start, end: x.end, s: s, e: en, est: est });
    }
    function clash(x) { return parts.some(function (p) { return x.start < p.end && x.end > p.start; }); }
    ev.forEach(function (e) {
      if (e.tag !== 0x76 || !(e.end - e.start >= PART) || e.end - e.start > 20 * 36000) return;
      if (!sent[e.start] || sent[e.start].end < e.end) sent[e.start] = e;  // the ring can re-send a longer window
    });
    // 0.68: a window under 3 hours is a nap or a rest, never the night by itself (naps() picks it up). Everett's ring
    // sent a 1 h 16 m afternoon window that stood in for his night, with one heart block in it. As part of a night it
    // counts only when the ring's own sleep readings fill at least half of it.
    Object.keys(sent).map(function (k) { return sent[k]; }).sort(function (x, y) { return (y.end - y.start) - (x.end - x.start); }).forEach(function (w) {
      if (clash(w)) return;
      if (w.end - w.start < NIGHT) {
        var seen = {};
        marks.forEach(function (t) { if (t > w.start && t <= w.end) seen[Math.floor((t - w.start - 1) / 3000)] = 1; });
        if (Object.keys(seen).length < (w.end - w.start) / 6000) return;
      }
      part(w, false);
    });
    // A ring that leaves sleep analysis to the phone may send no bedtime period for a night. Its 5-minute HRV blocks
    // are written while it sees sleep, so a long run of them still marks the night well enough to date its heart rate,
    // HRV and temperature. Only where there is no bedtime period, and always flagged as estimated.
    /* The ring's own window starts and ends where the hand goes quiet; its heart blocks also come from a quiet evening
       on the sofa and the first while awake in the morning. So a run loses each end where the hand moves in over half of a half
       hour, and a part that stays that busy all through is no sleep. Beside a window the ring did send (`beside`) it stays as it is:
       lying awake between two parts of a night belongs to the night. */
    function beside(r) { return parts.some(function (p) { return !p.est && p.start - r.end < 5 * 36000 && r.start - p.end < 5 * 36000; }); }
    var hands = ev.filter(function (e) { return e.level; });
    function settle(r) {
      var near = hands.filter(function (e) { return e.ts > r.start - 3000 && e.ts < r.end + 3000; }), m = marks.filter(function (t) { return t > r.start && t <= r.end; }), a = 0, b = m.length - 1;
      while (a < b && restless(near, m[a] - 3000, m[a] + 15000) > 0.5) a++;
      while (b > a && restless(near, m[b] - 18000, m[b]) > 0.5) b--;
      if (m[b] - m[a] + 3000 < PART || restless(near, m[a] - 3000, m[b]) > 0.45) return false;
      r.start = m[a] - 3000; r.end = m[b]; return true;
    }
    sleepRuns(ev, PART).forEach(function (r) {
      if (!clash(r)) return (beside(r) || settle(r)) && part(r, true);
      /* Asleep again after the ring had closed its window: it sends a longer one once that sleep is over, often an hour
         after getting up. Until then the night goes on for as long as the hand stays still. */
      var end = parts.reduce(function (m, p) { return p.start < r.end && p.end > r.start ? Math.max(m, p.end) : m; }, 0), to = 0;
      var hand = end && r.end - end >= PART ? ev.filter(function (e) { return e.level && e.ts > end - 3000 && e.ts < r.end + 3000; }) : [];
      var calm = function (a, b, most) { var m = restless(hand, a, b); return m !== null && m <= most; };
      if (hand.length) marks.forEach(function (t) { if (t - end >= PART && t <= r.end && calm(end, t, 0.3) && calm(t - 9000, t, 0.5)) to = t; });
      if (to) part({ start: end, end: to }, true);
    });
    var best = {}, few = [];
    joinParts(parts, few).forEach(function (n) {
      wakeEnd(ev, n, toUnix);
      if (ringOff(ev, n)) n.cut = true;
      var day = localDay(n.e), b = best[day];
      if (!b || (b.est && !n.est) || (!b.est === !n.est && b.end - b.start < n.end - n.start)) best[day] = n;
    });
    few.forEach(function (n) { var day = localDay(n.e); if (!best[day] && upOtherwise(ev, n, toUnix)) best[day] = n; });
    return best;
  }
  /* Under 3 hours asleep, an hour at least, and sure to be all of it: he was up for the rest of the night, 11 PM to 6 AM and the
     hour after the sleep. Asleep, the ring leaves out about half of its minutes of activity and few of the rest reach 1.2; awake it
     sends nearly all, and most do. Without that the sleep may have been missed, and the night stays empty rather than short. */
  function upOtherwise(ev, n, toUnix) {
    var t = PL.hour(n.e) * 3600 + PL.minute(n.e) % 60 * 60, mid = n.e - t, from = mid - 3600, to = Math.max(mid + 6 * 3600, n.e + 3600), up = 0, seen = 0, all = 0, got = {}, parts = n.parts || [n];
    if (PL.hour(n.e) >= 12) return false;
    var out = function (u) { return !parts.some(function (p) { return u > p.s && u <= p.e; }); };
    ev.forEach(function (e) {
      if (e.tag !== 0x50 || !e.met || e.ts < n.start - 10 * 36000 || e.ts > n.end + 10 * 36000) return;
      var u = toUnix(e.ts); if (u === null) return;
      e.met.forEach(function (v, k) { got[Math.floor((u - (e.met.length - 1 - k) * 60) / 60)] = v; });
    });
    for (var u = Math.ceil(from / 60); u * 60 < to; u++) if (out(u * 60)) { all++; if (got[u] !== undefined) { seen++; if (got[u] >= 1.2) up++; } }
    return seen >= 0.75 * all && up >= 0.6 * seen;
  }
  /* Parts of sleep into nights. From the longest down, each takes in its neighbours while the spell awake between them
     is 3 hours at most, or 5 when sleep came back before 6 AM. A neighbour has to start between 9 PM and 9 AM (naps() has the rest of the day), and an earlier
     one has to last an hour, so dozing on the sofa before bed doesn't move the bedtime. A night has 3 hours of sleep in
     it at least, and 16 hours from end to end at most. */
  var NIGHT = 3 * 36000, PART = 18000;
  function joinParts(parts, few) {
    var left = parts.slice().sort(function (a, b) { return a.start - b.start; }), out = [];
    var len = function (p) { return p.end - p.start; };
    var near = function (a, b) { var h = PL.hour(b.s); return b.start - a.end <= (h >= 21 || h < 6 ? 5 * 36000 : NIGHT); };
    var dark = function (p) { var h = PL.hour(p.s); return h >= 21 || h < 9; };
    // An early bedtime: from 7 PM, an hour and a half or more, and awake 45 minutes at most before the rest.
    var early = function (a, b) { return PL.hour(a.s) >= 19 && len(a) >= 54000 && b.start - a.end <= 27000; };
    while (left.length) {
      var i = 0;
      left.forEach(function (p, k) { if (len(p) > len(left[i])) i = k; });
      var got = [left[i]], lo = i - 1, hi = i + 1;
      if (len(left[i]) >= NIGHT || dark(left[i])) {
        while (hi < left.length && dark(left[hi]) && near(got[got.length - 1], left[hi]) && left[hi].end - got[0].start <= 16 * 36000) got.push(left[hi++]);
        while (lo >= 0 && (dark(left[lo]) || early(left[lo], got[0])) && len(left[lo]) >= 36000 && near(left[lo], got[0]) && got[got.length - 1].end - left[lo].start <= 16 * 36000) got.unshift(left[lo--]);
      }
      left = left.filter(function (p) { return got.indexOf(p) < 0; });
      var a = got[0], z = got[got.length - 1], n = { start: a.start, end: z.end, s: a.s, e: z.e }, sum = got.reduce(function (s, p) { return s + len(p); }, 0);
      if (got.every(function (p) { return p.est; })) n.est = true;
      if (got.length > 1) n.parts = got;
      if (sum >= NIGHT) out.push(n); else if (few && sum >= 36000 && dark(got[0])) { n.few = true; few.push(n); }
    }
    return out;
  }
  // The ring's 5-minute heart readings between two moments, in order: [ring time, bpm].
  function heartBlocks(ev, from, to) {
    var out = [];
    ev.forEach(function (e) {
      if (e.tag !== 0x5d) return;
      for (var i = 0; i < e.hr.length; i++) { var t = e.ts - (e.hr.length - 1 - i) * 3000; if (t > from && t <= to && e.hr[i] >= 25 && e.hr[i] <= 150) out.push([t, e.hr[i]]); }
    });
    return out.sort(function (a, b) { return a[0] - b[0]; });
  }
  /* 0.147.1: a morning lying awake that the ring took for sleep. When the night's last half hour or more runs 12 beats or
     more over the middle of the night without coming back down, he was up by then: the night ends before it. Only after
     5 AM and 4 hours in, so a fever at 3 AM stays part of the night, and never on a night with the ring's own stages. */
  function wakeEnd(ev, n, toUnix) {
    var b = heartBlocks(ev, n.start, n.end), k = b.length;
    if (k < 24 || ev.some(function (e) { return e.phases && e.ts >= n.start && e.ts <= n.end + 6 * 36000; })) return;
    var base = median(b.map(function (x) { return x[1]; }));
    while (k >= 3 && median([b[k - 1][1], b[k - 2][1], b[k - 3][1]]) >= base + 9) k--;
    while (k < b.length && b[k][1] < base + 9) k++;
    while (k > 1 && k < b.length && b[k - 1][1] >= base + 9) k--;
    var tail = b.slice(k).map(function (x) { return x[1]; });
    if (tail.length < 6 || k < 1 || median(tail) < base + 12) return;
    var end = b[k - 1][0], e = toUnix(end), up = toUnix(b[k][0] - 3000);
    if (e === null || up === null || PL.hour(up) < 5 || PL.hour(up) >= 21 || end - n.start < 4 * 36000) return;
    n.end = end; n.e = e;
    if (!n.parts) return;
    n.parts = n.parts.filter(function (p) { return p.start < end; }).map(function (p) { return p.end <= end ? p : Object.assign({}, p, { end: end, e: e }); });
    if (n.parts.length < 2) delete n.parts;
  }
  /* 0.147.1: the ring came off or ran flat in the night. Nothing that takes a finger to measure (heart, warm skin, oxygen)
     for 2 hours from within 45 minutes of the last sleep, before 6 AM and with under 6 hours so far: how long the night
     really was is not known, and it is not scored as a short one. Only once later readings are in: until then the rest
     of the night may just not be read yet. */
  function ringOff(ev, n) {
    var h = PL.hour(n.e), last = n.end, next = null;
    if (n.end - n.start >= 6 * 36000 || h >= 6 && h < 21) return false;
    for (var i = 0; i < ev.length && next === null; i++) {
      var e = ev[i]; if (e.ts <= n.end) continue;
      if (!(e.hr > 0 || e.hr && e.hr.some && e.hr.some(function (v) { return v > 0; }) || e.ibi && e.ibi.some(function (v) { return v > 0; }) || e.spo2 || e.temps && e.temps[0] >= 30)) continue;
      if (e.ts - last >= 2 * 36000) next = e.ts; else last = e.ts;
      if (last - n.end > 27000) return false;
    }
    return next !== null;
  }
  /* The moments the ring itself marked as asleep, in ring time (deciseconds): the end of each 5-minute heart block
     (0x5d) with a reading in it, each sleep-period sample (0x6a) and each sleep temperature (0x75). The ring writes
     these only while it sees sleep. 0.67: the 0x6a and 0x75 samples count too, so a night whose heart blocks have
     gaps (a failed HRV reading writes zeros) is still found. */
  function sleepPoints(ev) {
    var pts = [];
    ev.forEach(function (e) {
      if (e.tag === 0x5d) { for (var i = 0; i < e.hr.length; i++) if (e.hr[i] > 0 || e.rmssd[i] > 0) pts.push(e.ts - (e.hr.length - 1 - i) * 3000); }
      else if (e.tag === 0x6a || e.tag === 0x75) pts.push(e.ts);
    });
    return pts.sort(function (a, b) { return a - b; });
  }
  /* Runs of those moments with no gap over 45 minutes (a spell awake in the night), 3 to 16 hours long, or
     from `least` for the parts of a broken night. */
  function sleepRuns(ev, least) {
    var runs = [], cur = null;
    sleepPoints(ev).forEach(function (t) {
      if (!cur || t - cur.end > 27000) { cur = { start: t - 3000, end: t }; runs.push(cur); } else cur.end = t;
    });
    return runs.filter(function (r) { var len = r.end - r.start; return len >= (least || NIGHT) && len <= 16 * 36000; });
  }

  /* The readings that can have anything to say about a night: from an hour before it to 12 hours after it (stages arrive
     hours later, and an event holds up to 127 readings counted back from its own time). ev is in time order, so this is
     two look-ups. Working a night out from these, not from the whole two weeks each time, gives the same night sooner. */
  function around(ev, n) {
    function from(t) { var lo = 0, hi = ev.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (ev[mid].ts < t) lo = mid + 1; else hi = mid; } return lo; }
    return ev.slice(from(n.start - 36000), from(n.end + 12 * 36000 + 1));
  }
  function night(ev, n) {
    var inWin = function (ts) { return ts > n.start && ts <= n.end; };
    var r = { timeInBed: Math.round(n.e - n.s), bedStart: localIso(n.s), bedEnd: localIso(n.e) };

    // Hypnogram: the ring sends it after the night, so look a little past the window.
    // Use the tag that carries the most phases, so the same night isn't counted twice.
    var byTag = {};
    ev.forEach(function (e) {
      if (!e.phases || e.ts < n.start - 36000 || e.ts > n.end + 6 * 36000) return;
      var arr = byTag[e.tag] || (byTag[e.tag] = []);
      Array.prototype.push.apply(arr, e.phases);
    });
    var ph = [];
    Object.keys(byTag).forEach(function (t) { if (byTag[t].length > ph.length) ph = byTag[t]; });
    var maxEpochs = Math.round(r.timeInBed / 30);
    if (ph.length > maxEpochs) ph = ph.slice(0, maxEpochs);  // the last byte is padded
    if (ph.length >= 20) {
      // The order of the stages, as runs of equal length pieces (a awake, l light, d deep, r REM): "a4l22d18...".
      r.hyp = ph.map(function (p) { return p[0]; }).join('').replace(/(.)\1*/g, function (x) { return x[0] + x.length; });
      var ep = r.timeInBed / ph.length, c = { deep: 0, light: 0, rem: 0, awake: 0 };
      ph.forEach(function (p) { c[p]++; });
      r.deep = Math.round(c.deep * ep); r.rem = Math.round(c.rem * ep); r.light = Math.round(c.light * ep); r.awake = Math.round(c.awake * ep);
      r.total = r.deep + r.rem + r.light;
      r.efficiency = Math.round(100 * r.total / r.timeInBed);
      var need = Math.max(1, Math.round(600 / ep)), onset = -1;  // first 10 minutes asleep in a row
      for (var i = 0; i + need <= ph.length; i++) {
        var ok = true; for (var j = i; j < i + need; j++) if (ph[j] === 'awake') { ok = false; break; }
        if (ok) { onset = i; break; }
      }
      if (onset < 0) { onset = 0; while (onset < ph.length && ph[onset] === 'awake') onset++; }
      r.latency = Math.round(onset * ep);
    } else {
      // No sleep stages came from the ring for this night (0.65: the usual case once the ring is paired with Lumen,
      // since the maker works stages out in its own app). How long you slept is still measured: see heartSleep.
      r.stagesMissing = true;
      if (n.est) r.windowEstimated = true;
      var hs = heartSleep(ev, n) || motionSleep(ev, n);
      if (hs) {
        r.total = hs.total; r.efficiency = Math.min(100, Math.round(100 * hs.total / r.timeInBed)); r.sleepFrom = hs.from;
        if (!n.est && hs.latency !== null) r.latency = hs.latency;
      } else { r.total = Math.round(n.parts ? n.parts.reduce(function (s, p) { return s + p.e - p.s; }, 0) : r.timeInBed); r.sleepEstimated = true; }
    }

    /* Lumen's own estimate of the stages and of lying awake (stages.js). Since 0.167 (Everett's yes, Jan 2 2027) the time
       asleep comes from it too: it also notices lying awake but still. The stages themselves stay apart, as an estimate. */
    if (r.stagesMissing && !n.cut) {
      var ST = root.LumenStages || (typeof require === 'function' ? require('./stages.js') : null), se = ST && ST.read(ev, n);
      if (se) { r.stageEst = se; var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null); if (SC) SC.stagesNight(r); }
    }

    // Less than the night: known to be at least this long, so it is an estimate and has no score.
    if (n.cut) { r.nightCut = true; r.sleepEstimated = true; }
    if (n.few) r.nightFew = true; // under 3 hours, and sure to be all of it
    r.wakes = wakeBouts(ev, n, ph.length >= 20 ? ph : null, r.latency);
    if (!r.wakes.length) delete r.wakes;

    var rm = [], half = [], hr = [], br = [], tc = [], curve = [], hr6 = [], curve6 = [], sent = { window: n.est ? 'estimated' : 'ring', heart: 0, samples: 0, stages: ph.length >= 20 };
    // One event can hold several readings, the last taken at the event's time and the ones before it 5 minutes (heart)
    // or 30 seconds (temperature) apart. Each is placed at its own time, so the first and last minutes of the night
    // are right and the lowest 5 minutes are not averaged away with their neighbours.
    var pos = function (ts) { return Math.round(1000 * (ts - n.start) / (n.end - n.start)); }, probe = [];
    ev.forEach(function (e) {
      if (e.tag === 0x5d) {
        var any = false;
        for (var i = 0; i < e.hr.length; i++) {
          var at = e.ts - (e.hr.length - 1 - i) * 3000, x = e.hr[i], v = e.rmssd[i];
          if (!inWin(at)) continue;
          any = true;
          if (v > 0 && v < 250) { rm.push(v); var hh = Math.floor((at - n.start - 1) / 18000); (half[hh] = half[hh] || []).push(v); }
          if (x >= 25 && x <= 150) { hr.push(x); curve.push([pos(at), x]); }
        }
        if (any) sent.heart++;
      } else if (e.tag === 0x75) {
        for (var k = 0; k < e.temps.length; k++) if (inWin(e.ts - (e.temps.length - 1 - k) * 300) && e.temps[k] >= 30 && e.temps[k] <= 40) tc.push(e.temps[k]);
      } else if (!inWin(e.ts)) return;
      else if (e.tag === 0x6a) {
        sent.samples++;
        if (e.breath >= 4 && e.breath <= 40) br.push(e.breath);
        // The sample's average heart rate: used only when no heart blocks came (0.67).
        if (e.hr >= 25 && e.hr <= 150) { hr6.push(e.hr); curve6.push([pos(e.ts), Math.round(e.hr)]); }
      }
      // 0x46 holds several sensors read at one moment, not a series: the first one stands for the skin.
      else if (e.tag === 0x46 && e.temps[0] >= 30 && e.temps[0] <= 40) probe.push(e.temps[0]);
    });
    if (!hr.length && hr6.length >= 6) { hr = hr6; curve = curve6; }
    r.ringSent = sent;
    if (r.total) r.sleepSource = 'ring';
    // An estimated window with no heart readings inside it is not a night.
    if (n.est && !rm.length && !hr.length) return null;
    // Nor is one with the hand moving half of the time: that was an evening in a chair.
    if (n.est && restless(ev, n.start, n.end) > 0.45) return null;
    if (rm.length) { r.hrvCount = rm.length; r.hrvSource = 'ring'; r.hrv = Math.round(mean(rm) * 10) / 10; r.hrvHalf = Array.from(half, function (h) { return h ? Math.round(mean(h) * 10) / 10 : 0; }); } // hrvHalf: each half hour's, for nights the ring stopped in (score.js, sameHours)
    // tenths: at 14 ms a whole one is 7%, half an ordinary night's wobble
    if (hr.length) { r.hrCount = hr.length; r.hrSource = "ring"; r.hrLow = Math.min.apply(null, hr); r.hrAvg = Math.round(mean(hr) * 10) / 10; }
    if (curve.length >= 6) r.hrNight = curve.sort(function (a, b) { return a[0] - b[0]; });
    var ox = oxygen(ev, n);
    if (ox) { r.spo2 = ox.spo2; r.spo2Source = 'ring'; if (ox.est) r.spo2Est = true; if (ox.dips !== null) r.ringDips = ox.dips; }
    if (!br.length) { var be = breaths(nightBeats(ev, n)); if (be.rate !== null) { br.push(be.rate); r.respHow = 'beats'; } }
    if (br.length) r.respSource="ring";
    if (br.length) r.resp = Math.round(median(br) * 10) / 10;  // the middle one: tossing and turning throws single samples off
    var tn = nightTemp(tc);
    if (tn !== null) { r.tempC = tn; r.tempHow = 'peak'; }
    else if (tc.length || probe.length) { r.tempC = Math.round(median(tc.length ? tc : probe) * 100) / 100; r.tempHow = tc.length ? 'sleep' : 'probe'; }
    return r;
  }

  /* Breathing rate from the heartbeats (0.159). The ring sends Lumen no sleep samples (0x6a); only its maker's app gets a
     breathing rate. But each breath leaves two marks on the beats, and the ring sends every beat of the night: the heart
     speeds up breathing in and slows breathing out, and the pulse in the finger swells and shrinks. For each 2 minutes the
     strongest rhythm from 8.4 to 30 a minute is found in both on their own. Where the two agree, that is taken as the
     breathing, and the night's rate is the middle of the stretches around the commonest one.
     Either mark alone is not enough: slow swings of the heart look like slow breathing, and on real nights the timing of
     the beats alone read about 1 a minute too low. Chance is checked too: the same two marks, paired with each other from
     different times of the night, have to agree clearly less often, unless they agree most of the night: breathing as steady as
     a clock agrees at any time. beats: [[seconds, ms between beats, pulse size]]. */
  var BR = { LO: 0.14, HI: 0.5, STEP: 0.0125, WIN: 120, HZ: 2, SAME: 1.2, NEAR: 2, LEAST: 50, PART: 0.15, CHANCE: 1.25, PLAIN: 0.6, HALVES: 1.5, SLOW: 11.5 };
  function breaths(beats) {
    var out = { rate: null, n: 0, tried: 0, chance: null, halves: null }, N = BR.WIN * BR.HZ, lo = 0, i, k, rows = [];
    if (beats.length < 1000) return out;
    var F = []; for (k = 0.1; k < BR.HI + 2.5 * BR.STEP; k += BR.STEP) F.push(k);
    var hann = []; for (i = 0; i < N; i++) hann.push(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
    var wave = F.map(function (f) { return [Math.cos, Math.sin].map(function (fn) { return hann.map(function (h, q) { return h * fn(2 * Math.PI * f * q / BR.HZ); }); }); });
    // A beat's value on an even grid, less the middle of the 8 seconds around it, then the strongest rhythm in it.
    function rhythm(w, v, t0) {
      var x = [], j = 0, q, g, sum = [0];
      for (q = 0; q < N; q++) {
        var t = t0 + q / BR.HZ;
        while (j < w.length - 2 && w[j + 1][0] < t) j++;
        var a = w[j], b = w[j + 1]; if (b[0] - a[0] > 5) return null;
        x.push(a[v] + (b[v] - a[v]) * Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))));
      }
      x.forEach(function (y) { sum.push(sum[sum.length - 1] + y); });
      x = x.map(function (y, c) { var p = Math.max(0, c - 8), z = Math.min(N, c + 9); return y - (sum[z] - sum[p]) / (z - p); });
      // times f: the slow swings are always the biggest
      var pw = F.map(function (f, c) { var re = 0, im = 0, C = wave[c][0], S = wave[c][1]; for (g = 0; g < N; g++) { re += x[g] * C[g]; im += x[g] * S[g]; } return (re * re + im * im) * f; }), best = -1;
      for (q = 1; q < F.length - 1; q++) if (F[q] >= BR.LO && F[q] <= BR.HI && (best < 0 || pw[q] > pw[best])) best = q;
      // A peak at the edge of the range is the tail of something slower, not breathing.
      if (pw[best] < pw[best - 1] || pw[best] < pw[best + 1]) return null;
      var d = pw[best - 1] - 2 * pw[best] + pw[best + 1];
      return 60 * (F[best] + (d ? 0.5 * (pw[best - 1] - pw[best + 1]) / d : 0) * BR.STEP);
    }
    // Each value against the middle of the nine around it, sorted in place: this runs for every beat of the night.
    function calm(w, v, far) {
      var near = [], keep = [];
      for (var c = 0; c < w.length; c++) {
        var m = 0;
        for (var g = Math.max(0, c - 4), z = Math.min(w.length, c + 5); g < z; g++) { var x = w[g][v], p = m++; while (p > 0 && near[p - 1] > x) { near[p] = near[p - 1]; p--; } near[p] = x; }
        if (far(w[c][v], near[m >> 1])) keep.push(w[c]);
      }
      return keep;
    }
    for (var t0 = beats[0][0]; t0 + BR.WIN <= beats[beats.length - 1][0]; t0 += BR.WIN / 2) {
      while (lo < beats.length && beats[lo][0] < t0 - 5) lo++;
      var w = []; for (i = lo; i < beats.length && beats[i][0] < t0 + BR.WIN + 5; i++) w.push(beats[i]);
      if (w.length < 60) continue;
      // A beat far off its neighbours is a missed or doubled one, and a pulse far off them is a moving finger.
      var beat = calm(w.filter(function (b) { return b[1] > 0; }), 1, function (x, m) { return Math.abs(x - m) <= 0.15 * m; });
      var size = calm(w.filter(function (b) { return b[2] > 0; }).map(function (b) { return [b[0], 0, Math.log(b[2])]; }), 2, function (x, m) { return Math.abs(x - m) < 1; });
      if (beat.length < 0.85 * w.length || size.length < 0.7 * w.length) continue;
      out.tried++; rows.push([rhythm(beat, 1, t0), rhythm(size, 2, t0)]);
    }
    function most(v) { // the commonest rate, counting neighbours
      var top = -1, at = null;
      for (var r = 8; r <= 31; r += 0.1) { var c = 0; v.forEach(function (x) { var z = (r - x) / 0.7; c += Math.exp(-0.5 * z * z); }); if (c > top) { top = c; at = r; } }
      return at;
    }
    function agree(shift) {
      var v = []; rows.forEach(function (r, q) { var a = r[0], b = rows[(q + shift) % rows.length][1]; if (a && b && Math.abs(a - b) < BR.SAME) v.push((a + b) / 2); });
      if (v.length < 20) return { v: v, near: [] };
      var m = most(v); return { v: v, near: v.filter(function (x) { return Math.abs(x - m) < BR.NEAR; }) };
    }
    if (rows.length < BR.LEAST) return out;
    var got = agree(0), luck = mean([0.2, 0.35, 0.5, 0.65, 0.8].map(function (s) { return agree(Math.round(s * rows.length)).near.length; }));
    out.n = got.near.length; out.chance = luck ? Math.round(100 * out.n / luck) / 100 : null;
    if (out.n < BR.LEAST || out.n < BR.PART * rows.length || luck && out.n < BR.CHANCE * luck && out.n < BR.PLAIN * rows.length) return out;
    var h = got.v.length >> 1; out.halves = Math.abs(most(got.v.slice(0, h)) - most(got.v.slice(h)));
    if (out.halves > BR.HALVES) return out;
    var rate = median(got.near);
    // Slow swings of the heart can show in both marks at once. A rate that low counts only when it is plain most of the night.
    if (rate >= BR.SLOW || out.n >= 0.5 * rows.length) out.rate = rate;
    return out;
  }
  /* The night's beats on one line, [seconds, ms, pulse size]. The ring's own times jump by up to 2 seconds from one event to
     the next, so the beats follow each other and only drift to its clock, unless they part by 4 seconds: then some are missing. */
  function nightBeats(ev, n) {
    var out = [], last = null;
    ev.forEach(function (e) {
      if (e.tag !== 0x60 || !e.ibi || !e.amp || e.ts <= n.start || e.ts > n.end) return;
      var len = 0; e.ibi.forEach(function (v) { len += (v || 800) / 1000; });
      var end = e.ts / 10, off = last === null ? 9 : end - last - len, t = end - len;
      if (off <= -4) return; // the same beats again
      if (off < 4) t = last + off * 0.05;
      e.ibi.forEach(function (v, i) { t += (v || 800) / 1000; if (!out.length || t > out[out.length - 1][0]) out.push([t, v, e.amp[i]]); });
      last = t;
    });
    return out;
  }
  /* Skin temperature for the night, the way the ring's maker does it: smooth over 7 samples, take the warmest point of
     each steady stretch of 30 (about 15 minutes), then the second warmest of those. A hand out of the covers or a ring
     still warming up then doesn't pull the night down. null with under 4 steady stretches. */
  function nightTemp(t) {
    var tops = [];
    for (var i = 0; i + 30 <= t.length; i += 30) {
      var w = [];
      for (var k = i; k < i + 30; k++) if (k >= 6) w.push(median(t.slice(k - 6, k + 1)));
      if (w.length && Math.max.apply(null, w) - Math.min.apply(null, w) < 2.5) tops.push(Math.max.apply(null, w));
    }
    if (tops.length < 4) return null;
    return Math.round(tops.sort(function (a, b) { return b - a; })[1] * 100) / 100;
  }

  /* Sleep without stages, from what the ring itself measured: it writes a 5-minute heart block (0x5d) only while it
     sees you asleep, and its activity bins (0x50) show when you moved. Each minute of the window is asleep when a
     heart block covers it and no movement of 1.5 MET or more was counted in it. The first blocks of a night, and some
     later ones, fail while every beat still comes in (0x60): a minute of beats with a hand that never moved (0x6b)
     counts like a block. And lying awake the hand keeps moving, mostly too little for 1.5 MET: where it moved in more
     than half of the half minutes in the 5 minutes around it, a minute is awake. Latency is the time to the first
     10 asleep minutes in a row. Under 3 hours asleep, or heart blocks over under a third of the window, is not
     enough to call it a night: null, and the night keeps its time in bed only. */
  function heartSleep(ev, n) {
    var mins = Math.round((n.end - n.start) / 600);
    if (!(mins > 0) || mins > 20 * 60) return null;
    var cov = new Uint8Array(mins), moved = new Uint8Array(mins), beat = new Float64Array(mins), hand = new Uint8Array(mins), stir = new Uint8Array(mins), at = function (ts) { return Math.floor((ts - n.start) / 600); };
    ev.forEach(function (e) {
      if (e.ts < n.start - 3000 || e.ts > n.end + 6000) return;
      if (e.tag === 0x60 && e.ibi) {
        var q = at(e.ts - 30); if (q >= 0 && q < mins) e.ibi.forEach(function (v) { beat[q] += v; });
      } else if (e.level) {
        e.level.forEach(function (v, j) { var h = at(e.ts - (e.level.length - 1 - j) * 300 - 150); if (h >= 0 && h < mins) { hand[h] = 1; if (v) stir[h]++; } });
      } else if (e.tag === 0x5d) {
        for (var i = 0; i < e.hr.length; i++) {
          if (!(e.hr[i] > 0 || e.rmssd[i] > 0)) continue;
          var end = e.ts - (e.hr.length - 1 - i) * 3000;
          for (var m = at(end - 3000); m < at(end); m++) if (m >= 0 && m < mins) cov[m] = 1;
        }
      } else if (e.tag === 0x50 && e.met) {
        for (var k = 0; k < e.met.length; k++) {
          if (e.met[k] < 1.5) continue;
          var t = at(e.ts - (e.met.length - k) * 600);
          if (t >= 0 && t < mins) moved[t] = 1;
        }
      }
    });
    var asleep = 0, covered = 0, run = 0, onset = -1;
    for (var x = 0; x < mins; x++) {
      if (beat[x] >= 30000 && hand[x] && !stir[x]) cov[x] = 1;
      if (cov[x]) covered++;
      var busy = 0; for (var y = Math.max(0, x - 2); y <= Math.min(mins - 1, x + 2); y++) busy += stir[y];
      if (cov[x] && !moved[x] && busy < 6) { asleep++; if (++run === 10 && onset < 0) onset = x - 9; } else run = 0;
    }
    if (asleep < (n.few ? 45 : 180) || covered < mins / 3) return null;
    return { total: asleep * 60, latency: onset < 0 ? null : onset * 60, from: 'heart' };
  }
  /* 0.67: when the heart blocks are too few to go on, the ring's activity bins alone (0x50, one per minute) still tell
     still minutes from moving ones, the way a wrist actigraph does. A minute is asleep when a bin covers it and
     shows under 1.5 MET; the bins must cover at least half the window and give 3 hours asleep. Rougher than
     heartSleep (lying still awake counts as asleep), so it is flagged 'motion' and only used as a fallback. */
  function motionSleep(ev, n) {
    var mins = Math.round((n.end - n.start) / 600);
    if (!(mins > 0) || mins > 20 * 60) return null;
    var seen = new Uint8Array(mins), moved = new Uint8Array(mins), at = function (ts) { return Math.floor((ts - n.start) / 600); };
    ev.forEach(function (e) {
      if (e.tag !== 0x50 || !e.met || e.ts < n.start || e.ts > n.end + 20 * 600) return;
      for (var k = 0; k < e.met.length; k++) {
        var t = at(e.ts - (e.met.length - k) * 600);
        if (t < 0 || t >= mins) continue;
        // Sitting still in the spell between two parts of a night is not sleep.
        var ts = n.start + t * 600 + 300;
        seen[t] = 1; if (e.met[k] >= 1.5 || (n.parts && !n.parts.some(function (p) { return ts > p.start && ts <= p.end; }))) moved[t] = 1;
      }
    });
    var asleep = 0, covered = 0, run = 0, onset = -1;
    for (var x = 0; x < mins; x++) {
      if (seen[x]) covered++;
      if (seen[x] && !moved[x]) { asleep++; if (++run === 10 && onset < 0) onset = x - 9; } else run = 0;
    }
    if (asleep < 180 || covered < mins / 2) return null;
    return { total: asleep * 60, latency: onset < 0 ? null : onset * 60, from: 'motion' };
  }

  /* Blood oxygen through the night: the ring's own percentages when it sends them, else the R-ratio curve. Read against
     your own usual: at altitude everyone's numbers sit lower, and a ring is a rough instrument. */
  var SIG = 130;
  function oxygen(ev, n) {
    var pct = [], est = [];
    ev.forEach(function (e) {
      if (!e.spo2 || e.ts < n.start || e.ts > n.end) return;
      var arr = e.est ? est : pct;
      for (var i = 0; i < e.spo2.length; i++) arr.push([e.ts - (e.spo2.length - 1 - i) * 10, e.spo2[i], e.sig ? e.sig[i] : 255]);
    });
    var s = pct.length >= 600 ? pct : est;
    if (s.length < 600) return null;  // under 10 minutes of readings
    s.sort(function (a, b) { return a[0] - b[0]; });
    /* A weak light signal reads several points higher than a strong one in the same night. So the night's level comes from the strong readings, when there are 20 minutes of them. */
    var strong = s.filter(function (x) { return x[2] >= SIG; });
    return { spo2: Math.round(mean((strong.length >= 1200 ? strong : s).map(function (x) { return x[1]; })) * 10) / 10, est: s === est, dips: s.length < 7200 ? null : s === est ? swings(s) : falls(s) };
  }
  // The readings on a line of whole seconds, holes filled straight across: { y, ok: 1 where there was a reading }.
  function seconds(s) {
    var t0 = s[0][0], N = Math.round((s[s.length - 1][0] - t0) / 10) + 1, y = new Float64Array(N), ok = new Uint8Array(N), last = -1;
    s.forEach(function (x) {
      var k = Math.round((x[0] - t0) / 10); if (ok[k]) return;
      y[k] = x[1]; ok[k] = 1;
      for (var q = last + 1; last >= 0 && q < k; q++) y[q] = y[last] + (x[1] - y[last]) * (q - last) / (k - last);
      last = k;
    });
    return { y: y, ok: ok };
  }
  /* Oxygen dips an hour from the light readings, which wobble by 2 points from one moment to the next: counting falls of 3
     points in them finds 30 an hour in anyone. But breathing that stops and starts makes oxygen swing once every 25 to 100
     seconds, and the wobble has a known shape: what it does over that time follows from what it does over 6 to 15 seconds
     (WOBBLE). What is left over that is the swing of the breathing. Turned into dips an hour on 25 sleep clinic nights with this
     ring's wobble added (docs/READINGS.md). It tells many from few; a mild case can read as few. */
  var WOBBLE = 1.55, DIPS = 1; // DIPS: raise it when the counting changes, and the nights still on the phone get it again
  function swings(s) {
    var l = seconds(s), N = l.y.length, all = new Float64Array(N + 1), got = new Float64Array(N + 1), i, n = 0, slow = 0, fast = 0;
    for (i = 0; i < N; i++) { all[i + 1] = all[i] + l.y[i]; got[i + 1] = got[i] + l.ok[i]; }
    function avg(c, i, w) { var h = w >> 1, a = Math.max(0, i - h), b = Math.min(N, i + w - h); return (c[b] - c[a]) / (b - a); }
    for (i = 0; i < N; i++) {
      if (avg(got, i, 45) <= 0.7) continue;
      var m = avg(all, i, 15), u = m - avg(all, i, 45), v = avg(all, i, 6) - m;
      slow += u * u; fast += v * v; n++;
    }
    return n < 7200 ? null : Math.round(35 * Math.sqrt(Math.max(0, (slow - WOBBLE * fast) / n - 0.02)));
  }
  /* The same from real percentages, counted the clinic's way: 3 points or more under the level of the 100 seconds before
     (the highest fifth of them, because breathing that keeps stopping pulls the average down with it), for 8 seconds. */
  function falls(s) {
    var l = seconds(s), N = l.y.length, y = new Float64Array(N), near = [], n = 0, have = 0, i, k;
    for (i = 0; i < N; i++) { y[i] = median(Array.from(l.y.subarray(Math.max(0, i - 2), i + 3))); have += l.ok[i]; }
    function spot(v) { var a = 0, b = near.length; while (a < b) { var m = (a + b) >> 1; if (near[m] < v) a = m + 1; else b = m; } return a; }
    var under = new Float64Array(N);
    for (i = 0; i < N; i++) {
      if (i >= 30) under[i] = near[Math.floor(0.8 * near.length)] - y[i];
      near.splice(spot(y[i]), 0, y[i]); if (near.length > 100) near.splice(spot(y[i - 100]), 1);
    }
    for (i = 0; i < N; i++) {
      if (!(under[i] >= 3)) continue;
      var a = i; while (a > 0 && under[a - 1] >= 1.5) a--;
      var ok = 0; for (k = a; k < N && under[k] >= 1.5; k++) ok += l.ok[k];
      if (k - a >= 8 && ok > 0.8 * (k - a)) n++;
      i = k;
    }
    return Math.round(10 * n / (have / 3600)) / 10;
  }

  /* Times awake in the night, for logging a bathroom trip the next morning: runs of 2 minutes or more awake after
     falling asleep and before the final wake-up, merged when under 3 minutes apart. moved: the ring's activity
     bins show movement (1.5 MET or more) around it. Without sleep stages, bursts of movement are used, and the whole of
     any 5 minutes or more without one heartbeat while the hand moves: the ring stops reading the heart when someone
     gets up, and 40 minutes up used to show as the 7 with the most walking in them.
     [{ at: local 'YYYY-MM-DDTHH:MM', min, moved }], at most 8. */
  function wakeBouts(ev, n, ph, latency) {
    var len = n.e - n.s, toU = function (ts) { return n.s + (ts - n.start) / 10; }, mv = [];
    ev.forEach(function (e) {
      if (e.tag !== 0x50 || !e.met || e.ts < n.start || e.ts > n.end + 3000) return;
      var u = toU(e.ts), bin = 60;
      e.met.forEach(function (m, k) { var t = u - (e.met.length - k) * bin; if (t >= n.s && t <= n.e && m >= 1.5) mv.push(t); });
    });
    var runs = [];
    if (ph) {
      var ep = len / ph.length, i = 0, last = ph.length - 1;
      while (i <= last && ph[i] === 'awake') i++;          // before falling asleep
      while (last >= i && ph[last] === 'awake') last--;    // the final wake-up
      for (var j = i; j <= last; j++) {
        if (ph[j] !== 'awake') continue;
        var k = j; while (k + 1 <= last && ph[k + 1] === 'awake') k++;
        runs.push([n.s + j * ep, n.s + (k + 1) * ep]); j = k;
      }
    } else {
      var from = n.s + Math.max(1200, latency || 0), beats = [];
      mv.forEach(function (t) { if (t > from && t < n.e - 600) runs.push([t - 60, t]); });
      ev.forEach(function (e) { if (e.tag === 0x60 && e.ibi && e.ts >= n.start && e.ts <= n.end && e.ibi.some(function (v) { return v > 0; })) beats.push(e.ts); });
      for (var b = 1; b < beats.length; b++) {
        var p0 = toU(beats[b - 1]), p1 = toU(beats[b]) - 5, up = p1 - p0 >= 300 && p0 > from && p1 < n.e - 600 ? restless(ev, beats[b - 1], beats[b]) : null;
        if (up > 0.3) runs.push([p0, p1]);
      }
      if (n.parts) for (var g = 1; g < n.parts.length; g++) runs.push([n.parts[g - 1].e, n.parts[g].s]);
      runs.sort(function (a, b) { return a[0] - b[0]; });
    }
    var out = [];
    runs.forEach(function (r) { var p = out[out.length - 1]; if (p && r[0] - p[1] < 180) p[1] = Math.max(p[1], r[1]); else out.push([r[0], r[1]]); });
    return out.filter(function (r) { return r[1] - r[0] >= 120; }).slice(0, 8).map(function (r) {
      return { at: localIso(r[0]).slice(0, 16), min: Math.round((r[1] - r[0]) / 60), moved: mv.some(function (t) { return t >= r[0] - 120 && t <= r[1] + 120; }) };
    });
  }

  /* The share of 30-second pieces in which the hand moved, or null with under 10 minutes of them. Asleep it is a
     small part; sitting quietly in a chair it is a good deal more. */
  function restless(ev, a, b) {
    var n = 0, m = 0;
    ev.forEach(function (e) { if (e.level) for (var i = 0; i < e.level.length; i++) { var t = e.ts - (e.level.length - 1 - i) * 300; if (t > a && t <= b) { n++; if (e.level[i]) m++; } } });
    return n >= 20 ? m / n : null;
  }

  /* ---------- naps ----------
     Sleep outside the main night: a bedtime period the ring reports during the day, or else a daytime run of its
     5-minute HRV blocks (it writes those only while it sees sleep), 20 minutes (10 up to 0.147.0) to 4 hours long, starting between
     9 AM and 9 PM and not inside the night. { day: [{ start, end, min }] } in local wall time. */
  // The ring also writes sleep readings while someone sits still with a book, so a shorter one says too little.
  var NAP = 1200;
  function naps(ev, toUnix, ns, firstUnix) {
    var cand = [], out = {}, moved = ev.filter(function (e) { return e.level; });
    ev.forEach(function (e) { if (e.tag === 0x76 && e.end > e.start) cand.push({ start: e.start, end: e.end, sent: true }); });
    // The ring also reports quiet spells on the sofa: a daytime window counts only with a sleep reading inside it.
    var marks = sleepPoints(ev), pts = [];
    ev.forEach(function (e) { if (e.tag !== 0x5d) return; for (var i = 0; i < e.hr.length; i++) if (e.hr[i] > 0 || e.rmssd[i] > 0) pts.push(e.ts - (e.hr.length - 1 - i) * 3000); });
    pts.sort(function (a, b) { return a - b; });
    var cur = null;
    pts.forEach(function (t) { if (!cur || t - cur.end > 6000) { cur = { start: t - 3000, end: t, hrv: true }; cand.push(cur); } else cur.end = t; });
    var nights = Object.keys(ns).map(function (d) { return [ns[d].s, ns[d].e]; });
    var seen = [];
    cand.forEach(function (c) {
      var s = toUnix(c.start), e = toUnix(c.end);
      if (s === null || e === null || s < firstUnix) return;
      if (c.sent && !marks.some(function (t) { return t > c.start && t <= c.end; })) return;
      var len = e - s;
      if (len < NAP || len > 4 * 3600) return;
      var busy = restless(moved, c.start, c.end);
      if (busy > 0.3 || busy === null && moved.some(function (x) { return Math.abs(x.ts - c.end) < 2 * 36000; })) return; // movement read around it but not during it: a hole in the readings
      if (nights.some(function (n) { return s < n[1] + 600 && e > n[0] - 600; })) return;
      var h = PL.hour(s);
      if (h < 9 || h >= 21) return;
      if (seen.some(function (x) { return s < x[1] && e > x[0]; })) return;
      seen.push([s, e]);
      var day = localDay(e);
      (out[day] = out[day] || []).push({ start: localIso(s).slice(0, 16), end: localIso(e).slice(0, 16), min: Math.round(len / 60) });
    });
    return out;
  }

  /* A quiet spell the ring took for a nap while the heart ran as fast as it does awake and still that day: falling asleep
     slows it, so that was the sofa. Needs 3 readings in the spell and enough of the day around it, else it stays. */
  function awakeNaps(nap, bins, DT) {
    function at(x) { return +x.slice(11, 13) * 60 + +x.slice(14, 16); }
    Object.keys(nap).forEach(function (d) {
      var day = bins[d] || [], inside = function (x) { return function (b) { return b[0] >= at(x.start) && b[0] + 5 <= at(x.end); }; };
      var up = DT.quiet(day.filter(function (b) { return !nap[d].some(function (x) { return inside(x)(b); }); }));
      if (up === null) return;
      nap[d] = nap[d].filter(function (x) {
        if (x.start.slice(0, 10) !== x.end.slice(0, 10)) return true;
        var hr = day.filter(inside(x)).map(function (b) { return b[1]; });
        return hr.length < 3 || median(hr) < up;
      });
    });
  }

  /* ---------- activity ---------- */
  // Active calories from MET levels: (MET - 1) x weight x hours, counting only time above 1.5 MET.
  function activity(ev, toUnix, kg, firstUnix) {
    var acts = ev.filter(function (e) { return e.tag === 0x50; }), out = {}, binSecs = [];
    for (var i = 0; i + 1 < acts.length; i++) {
      var gap = (acts[i + 1].ts - acts[i].ts) / 10, n = acts[i].met.length;
      if (n && gap > 0) { var s = gap / n; if (s >= 20 && s <= 300) binSecs.push(s); }
    }
    var bin = median(binSecs) || 60;
    acts.forEach(function (e) {
      var u = toUnix(e.ts); if (u === null) return;
      e.met.forEach(function (m, k) {
        var t = u - (e.met.length - k) * bin; if (t < firstUnix) return;
        var day = localDay(t);
        var o = out[day] = out[day] || { cal: 0, secs: 0, by: {} };
        o.secs += bin;
        if (m < 1.5) return;
        var c = (m - 1) * kg * bin / 3600, five = Math.floor(PL.minute(t) / 5) * 5;
        o.cal += c; o.by[five] = (o.by[five] || 0) + c;
      });
    });
    // The same calories by 5 minutes, [minute of the day, kcal], so a logged workout can be set against them.
    Object.keys(out).forEach(function (d) { var by = out[d].by; out[d].met = Object.keys(by).map(function (k) { return [+k, Math.round(by[k] * 10) / 10]; }); });
    return out;
  }

  /* Steps from the ring, an estimate: 10 seconds with a clear walking rhythm (70 to 135 a minute, to 200 when it is very
     clear: a run) count as that rhythm for 10 seconds. Found from the readings themselves, since nobody has published what these bytes mean. The one number that
     was fitted is how clear the rhythm must be; against days with the phone carried it comes within about a tenth, a
     fifth at worst. A hand on a pram, a rail or in a pocket has no rhythm, so those steps are missed.
     The activity event (0x50) carries an older count in its first byte. It adds up to about 40% more than the phone even on
     days the phone was carried, because it also counts a busy hand, and it stops at 255 in two minutes. It is not used. */
  var WALK = { move: 150, lo: 70, hi: 135, clear: 105, run: 200, sure: 150 };
  function paces(ev, toUnix, first) {
    var out = {};
    ev.forEach(function (e) {
      if (!e.walk) return;
      var u = toUnix(e.ts); if (u === null || u < first) return;
      var d = localDay(u); out[d] = out[d] || 0;
      e.walk.forEach(function (w) { if (w[0] >= WALK.move && w[1] >= WALK.lo && (w[1] <= WALK.hi && w[2] >= WALK.clear || w[1] <= WALK.run && w[2] >= WALK.sure)) out[d] += w[1] / 6; });
    });
    return out;
  }

  // Steps by the ring for every whole day in the file, and nothing else: to fill in days saved before Lumen kept them.
  function pastPaces(text) {
    var P = parse(String(text || '').split('\n').filter(function (l) { return /^(A|W|E (7e|7f|50|41|42|85)) /i.test(l); }).join('\n')), out = {};
    if (!P.anchors.length) return out;
    var toUnix = clock(P.anchors, P.boots), first = P.windowDs ? toUnix(P.windowDs) : 0, part = first ? localDay(first) : null, pace = paces(P.events, toUnix, first), act = activity(P.events, toUnix, 75, first);
    Object.keys(pace).forEach(function (d) { if (d !== part && act[d] && act[d].secs >= 4 * 3600) out[d] = Math.round(pace[d] / 10) * 10; });
    return out;
  }

  /* 0.68: what the ring sent, for the ring log Everett can share: per local hour over the last two days, how many
     readings of each kind, plus every sleep window and each night's heart block count with its median heart rate and
     HRV. Counts and windows only, no beat-by-beat contents. */
  var NAMES = { 0x5d: 'heart', 0x76: 'window', 0x6a: 'sleep', 0x75: 'sleepTemp', 0x46: 'temp', 0x50: 'activity', 0x7e: 'walking', 0x60: 'beats', 0x80: 'beats5', 0x6f: 'spo2', 0x8b: 'spo2r', 0x4b: 'stages', 0x4e: 'stages', 0x5a: 'stages', 0x42: 'clock', 0x85: 'clock' };
  function summary(text, hours) {
    var P = parse(text), toUnix = clock(P.anchors, P.boots), out = [];
    out.push('Ring readings summary · ' + P.events.length + ' readings · ' + P.anchors.length + ' clock anchors');
    if (!P.anchors.length) return out.join('\n') + '\nNo clock anchors: readings cannot be dated.';
    var last = toUnix(P.events.length ? P.events[P.events.length - 1].ts : P.anchors[P.anchors.length - 1].ds), from = last - (hours || 48) * 3600, by = {};
    P.events.forEach(function (e) {
      var u = toUnix(e.ts); if (u === null || u < from) return;
      var h = localIso(Math.floor(u / 3600) * 3600).slice(0, 13), k = NAMES[e.tag] || ('x' + e.tag.toString(16));
      var row = by[h] = by[h] || {}; row[k] = (row[k] || 0) + 1;
    });
    Object.keys(by).sort().forEach(function (h) { out.push(h.replace('T', ' ') + 'h  ' + Object.keys(by[h]).sort().map(function (k) { return k + ' ' + by[h][k]; }).join(', ')); });
    out.push('Sleep windows sent by the ring:');
    var any = false;
    P.events.forEach(function (e) {
      if (e.tag !== 0x76) return; any = true;
      var s = toUnix(e.start), en = toUnix(e.end), hr = [], rm = [];
      P.events.forEach(function (x) { if (x.tag === 0x5d && x.ts >= e.start && x.ts <= e.end) { x.hr.forEach(function (v) { if (v > 0) hr.push(v); }); x.rmssd.forEach(function (v) { if (v > 0) rm.push(v); }); } });
      out.push('  ' + (s === null ? '?' : localIso(s).slice(0, 16)) + ' to ' + (en === null ? '?' : localIso(en).slice(0, 16)) + ' (' + Math.round((e.end - e.start) / 600) + ' min) · heart blocks ' + hr.length + (hr.length ? ', median HR ' + median(hr) + ', median HRV ' + (median(rm) || '–') : ''));
    });
    if (!any) out.push('  none');
    var runs = sleepRuns(P.events);
    out.push('Overnight runs found from heart and sleep readings: ' + (runs.length ? runs.map(function (r) { var a = toUnix(r.start), b = toUnix(r.end); return (a === null ? '?' : localIso(a).slice(0, 16)) + ' to ' + (b === null ? '?' : localIso(b).slice(11, 16)); }).join('; ') : 'none'));
    // 0.147.1: every night still on the phone, so one that reads oddly can be told from the ones around it. The same night's
    // heart rate three ways: the 5-minute blocks Lumen uses, the sleep samples and the single beats.
    var ns = nights(P.events, toUnix), days = Object.keys(ns).sort();
    if (days.length) out.push('Nights, heart rate by blocks / samples / beats (readings):');
    days.forEach(function (d) {
      var n = ns[d], b = heartBlocks(P.events, n.start, n.end).map(function (x) { return x[1]; }), six = [], ibi = [];
      P.events.forEach(function (e) {
        if (e.ts <= n.start || e.ts > n.end) return;
        if (e.tag === 0x6a && e.hr >= 25 && e.hr <= 150) six.push(e.hr);
        if (e.ibi) e.ibi.forEach(function (v) { if (v > 0) ibi.push(v); });
      });
      var say = function (v, c) { return v === null ? '–' : Math.round(v) + ' (' + c + ')'; };
      out.push('  ' + d + '  ' + localIso(n.s).slice(11, 16) + ' to ' + localIso(n.e).slice(11, 16) + (n.est ? ', no window' : '') + (n.cut ? ', ring off after' : '') + (n.parts ? ', ' + n.parts.length + ' parts' : '') +
        '  ' + say(mean(b), b.length) + ' / ' + say(mean(six), six.length) + ' / ' + say(ibi.length ? 60000 / median(ibi) : null, ibi.length));
    });
    // Breathing comes from the beats (breaths), unless the ring sent sleep samples.
    out.push('Breathing from the beats (stretches where timing and pulse size agree, how much more often than by chance):');
    days.forEach(function (d) { var x = breaths(nightBeats(P.events, ns[d])); out.push('  ' + d + '  ' + (x.rate === null ? 'not clear enough' : x.rate.toFixed(1) + ' a minute') + ' (' + x.n + ' of ' + x.tried + ', ' + (x.chance === null ? '–' : x.chance + ' times') + ')'); });
    // How many sleep samples came, and why any were not readable.
    var raw = { n: 0, short: 0, moving: 0, state: 0, breath: 0 };
    String(text || '').split('\n').forEach(function (l) {
      var f = l.trim().split(' '); if (f[0] !== 'E' || parseInt(f[1], 16) !== 0x6a) return;
      var b = bytes(f[3] || ''); raw.n++;
      if (b.length < 10) raw.short++; else if (b[6] >= 120) raw.moving++; else if (b[7] > 2) raw.state++; else if (b[4] / 8 < 4 || b[4] / 8 > 40) raw.breath++;
    });
    out.push('Sleep samples in the file: ' + raw.n + (raw.n ? ' (too short ' + raw.short + ', moving ' + raw.moving + ', other state ' + raw.state + ', no breathing ' + raw.breath + ')' : ''));
    return out.join('\n');
  }

  /* Build day records from the events file. weightKg is for calorie estimates. since (unix seconds, optional, 0.65):
     the days before it were built and saved by an earlier sync, so only the readings from then on are read; Lumen
     passes the local midnight a day before the newest reading it saved last time. Without it the whole file is read. */
  function build(text, weightKg, since) {
    var P = parse(text, since), toUnix = clock(P.anchors, P.boots), res = {};
    if (!P.anchors.length) return { days: res, events: P.events.length, dated: false };
    var last = P.events.length ? toUnix(P.events[P.events.length - 1].ts) : null;
    // Days that started before the oldest kept event are already saved in full, so leave them be.
    var first = P.windowDs ? toUnix(P.windowDs) : 0;
    var ns = nights(P.events, toUnix);
    Object.keys(ns).forEach(function (d) {
      if (ns[d].s < first) return;
      var nt = night(around(P.events, ns[d]), ns[d]);
      if (nt) res[d] = nt;
    });
    var nap = naps(P.events, toUnix, ns, first), part = first ? localDay(first) : null;
    delete nap[part];
    // A day read again without a nap has none: a rest once taken for one comes back out.
    Object.keys(res).forEach(function (d) { if (d !== part && !nap[d]) nap[d] = []; });
    Object.keys(nap).forEach(function (d) { (res[d] = res[d] || {}).ringNaps = nap[d]; });
    // Daytime heart rate in 5-minute bins and workouts from movement (daytime.js). The day the kept readings start
    // in is partial, so it is left as it was saved.
    var DT = root.LumenDaytime || (typeof require === 'function' ? require('./daytime.js') : null);
    if (DT) {
      var asleep = Object.keys(ns).map(function (d) { return [ns[d].s, ns[d].e]; });
      if (Object.keys(nap).some(function (d) { return nap[d].length; })) awakeNaps(nap, DT.bins(P.events, toUnix, asleep, first), DT);
      Object.keys(nap).forEach(function (d) { res[d].ringNaps = nap[d]; });
      Object.keys(nap).forEach(function (d) { nap[d].forEach(function (x) { asleep.push([Date.parse(x.start) / 1000, Date.parse(x.end) / 1000]); }); });
      var bins = DT.bins(P.events, toUnix, asleep, first), mv = DT.moves(P.events, toUnix, first, weightKg || 75);
      Object.keys(bins).forEach(function (d) { if (d !== part) (res[d] = res[d] || {}).hrDay = bins[d]; });
      Object.keys(mv).forEach(function (d) { if (d !== part) (res[d] = res[d] || {}).moves = mv[d]; });
    }
    var act = activity(P.events, toUnix, weightKg || 75, first);
    Object.keys(act).forEach(function (d) {
      if (d === part || act[d].secs < 4 * 3600) return;  // too little of the day to count
      var a = res[d] = res[d] || {};
      a.activeCal = a.activeCalRing = Math.round(act[d].cal);  // burn.js adds logged workouts to activeCal
      if (act[d].met.length) a.burn5 = act[d].met;
      a.activityHours = Math.round(act[d].secs / 360) / 10;
      a.activeCalSource='ring';
      a.activityWeightKg = weightKg || 75;
    });
    var pace = paces(P.events, toUnix, first);
    Object.keys(pace).forEach(function (d) { if (d !== part && act[d] && act[d].secs >= 4 * 3600) res[d].stepsRing = Math.round(pace[d] / 10) * 10; });
    // The newest night and the newest moment of sleep, for openNight.
    var marks = sleepPoints(P.events), slept = marks.length ? toUnix(marks[marks.length - 1]) : null, late = Object.keys(ns).sort().pop(), moved = 0;
    if (late) P.events.forEach(function (e) { if (e.met) e.met.forEach(function (m, k) { if (m >= 1.5 && e.ts - (e.met.length - k) * 600 > marks[marks.length - 1]) moved++; }); });
    return { days: res, events: P.events.length, dated: true, newest: last, asleepTo: slept, lastNight: late ? { day: late, s: ns[late].s, e: ns[late].e, asleepTo: slept, moved: moved } : null };
  }

  // Every field of a day that belongs to its night.
  var NIGHT_KEYS = ['total','timeInBed','bedStart','bedEnd','unclassified','sleepEstimated','stagesMissing','windowEstimated','sleepFrom','sleepStill','ringSent','nightCut','nightFew','deep','rem','light','latency','efficiency','awake','hyp','stageEst','wakes','hrv','hrvCount','hrvSource','hrvHalf','hrAvg','hrLow','hrCount','hrSource','hrNight','spo2','spo2Source','spo2Est','bdi','bdiSource','bdiHow','ringDips','resp','respSource','respHow','tempC','tempHow','sleepSource'];
  /* A night that is still going (0.137). Lumen opened at 3 AM used to show the 3 hours so far as the whole night, with
     scores, and a morning read while someone slept in did the same. While a night is open its fields are taken out of
     the built days and handed back on their own, for app.js to keep until the night is over. The rest of the day stays.
     o.wake: the usual wake-up in minutes from midnight. o.shift: working shifts, so that says little. o.bg: read while
     Lumen is closed. o.done: the day someone said they were up for. o.have: that
     day already has its night, from a sync after getting up: more sleep since then just makes it longer.
     A night is open when
     - Lumen is closed, it is before 11:40 and the newest reading is itself sleep, or
     - the readings end over an hour before the usual wake-up, with under 7 hours asleep, the last sleep in them is
       3 hours old at most (a later part would still join it, see joinParts), and there were under 10 minutes of moving
       about since: a trip to the bathroom, not an early start. Sleep that
       began in the day, and any while working shifts: under 4 hours asleep, and asleep within the last half hour.
     until: when it is taken as it is if no sync comes: the next 11:40 AM, or 4 hours on for sleep by day. */
  function openNight(out, o) {
    var n = out.lastNight, r = n && out.days[n.day];
    if (!r || !(r.total > 0) || n.day === o.done || o.have) return null;
    var h = PL.hour(n.s), gap = out.newest - Math.max(n.e, n.asleepTo), open;
    if (o.bg && asleepNow(out)) open = true;
    else if (o.shift || h >= 6 && h < 18) open = r.total < 4 * 3600 && gap <= 1800 && !(n.moved >= 10);
    else {
      var ahead = (Math.round(o.wake) - PL.minute(n.s) + 1440) % 1440; // minutes from falling asleep to the usual wake-up
      open = out.newest < n.s + ahead * 60 - 3600 && r.total < 7 * 3600 && gap <= NIGHT / 10 && !(n.moved >= 10);
    }
    if (!open) return null;
    var rec = {}, left = {};
    Object.keys(r).forEach(function (k) { (NIGHT_KEYS.indexOf(k) >= 0 ? rec : left)[k] = r[k]; });
    if (Object.keys(left).length) out.days[n.day] = left; else delete out.days[n.day];
    return { day: n.day, to: localIso(Math.max(n.e, n.asleepTo)).slice(0, 16), read: Math.round(out.newest), rec: rec,
      until: Math.round(out.newest + (h >= 6 && h < 18 ? 4 * 3600 : ((700 - PL.minute(out.newest) + 1440) % 1440 || 1440) * 60)) };
  }
  // The newest reading is sleep, give or take the 10 minutes the ring gathers movement in, and the morning isn't over.
  function asleepNow(out) {
    return out.asleepTo > 0 && out.newest - out.asleepTo <= 900 && PL.minute(out.newest) < 700;
  }

  /* The skin temperature nights are compared with: the average of those within half a degree of their middle. A few
     nights of fever in the plain average made the next ones read a third of a degree too cool, so an illness seemed to
     fade while it went on, and a second one could hide. Nights over 45 days old are another season. */
  var TEMP_BACK = 45;
  function usualTemp(t) {
    var s = t.slice().sort(function (a, b) { return a - b; }), h = s.length >> 1, m = s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
    var near = t.filter(function (x) { return Math.abs(x - m) <= 0.5; });
    return near.length ? mean(near) : m;
  }

  /* Put ring days into the saved days. Ring values replace the same fields; temperature
     deviation is worked out against the last 14 nights the ring measured. */
  function merge(days, ringDays) {
    var n = 0;
    Object.keys(ringDays).sort().forEach(function (d) {
      var r = ringDays[d], rec = days[d] = days[d] || {};
      // 0.68: a later sync that only finds a shorter, rougher night for a day never replaces a fuller one already saved.
      // 0.133.1: nor does the end of a broken night, when a later sync no longer reads back to its first part.
      var tail = r.bedStart && rec.bedStart && r.total < rec.total && Date.parse(r.bedStart) - Date.parse(rec.bedStart) > 18e5 && Math.abs(Date.parse(r.bedEnd) - Date.parse(rec.bedEnd)) < 18e5;
      if (r.total !== undefined && rec.src === 'ring' && rec.timeInBed >= 3 * 3600 && (tail || !(r.timeInBed >= rec.timeInBed * 0.6)) && !(r.deep !== undefined && rec.deep === undefined)) {
        r = Object.assign({}, r);
        NIGHT_KEYS.forEach(function (k) { delete r[k]; });
      }
      if (r.total !== undefined) {
        ['unclassified','sleepEstimated','stagesMissing','windowEstimated','sleepFrom','sleepStill','ringSent','nightCut','nightFew','hrvHalf','deep','rem','light','latency','efficiency','awake','hyp','stageEst','wakes'].forEach(k => delete rec[k]);
      }
      if (r.spo2 !== undefined) { delete rec.spo2Est; delete rec.ringDips; if (rec.bdiSource === 'ring') ['bdi', 'bdiSource', 'bdiHow'].forEach(function (k) { delete rec[k]; }); }
      if (r.resp !== undefined) delete rec.respHow;
      if (rec.hrv !== undefined && !rec.hrvSource) rec.hrvSource = rec.src || 'legacy';
      if (rec.hrAvg !== undefined && !rec.hrSource) rec.hrSource = rec.src || 'legacy';
      Object.keys(r).forEach(function (k) { if (k !== 'ringNaps') rec[k] = r[k]; });
      if (r.ringNaps) { var PZ = root.LumenParse || (typeof require === 'function' ? require('./parse.js') : null); if (PZ) PZ.mergeNaps(rec, r.ringNaps, 'ring'); }
      if (Object.keys(r).some(function (k) { return ['ringNaps', 'hrDay', 'moves'].indexOf(k) < 0; })) rec.src = 'ring';
      if (r.tempC !== undefined) {
        var old = PL.day(Date.parse(d + 'T12:00:00Z') / 1000 - TEMP_BACK * 86400);
        var hist = Object.keys(days).filter(function (k) { return k < d && k >= old && days[k].tempC !== undefined && days[k].tempHow === r.tempHow; }).sort().slice(-14)
          .map(function (k) { return days[k].tempC; });
        // Only against nights read the same way, so a change of method never looks like a fever.
        if (hist.length >= 3) rec.tempDevSource='ring';
        if (hist.length >= 3) rec.tempDev = Math.round((r.tempC - usualTemp(hist)) * 100) / 100;
      }
      n++;
    });
    return n;
  }

  /* A re-read of nights already saved keeps what it replaces. keepOld: a copy of each day's night and naps. swapOld puts
     those back and returns what was there, so it can be swapped again. Nothing of the daytime is in it. */
  var OLD_KEYS = NIGHT_KEYS.concat(['tempDev', 'tempDevSource', 'naps', 'napMin']);
  function keepOld(days, list) {
    var out = {};
    list.forEach(function (d) { var r = days[d], o = {}; if (!r) return; OLD_KEYS.forEach(function (k) { if (r[k] !== undefined) o[k] = JSON.parse(JSON.stringify(r[k])); }); out[d] = o; });
    return out;
  }
  function swapOld(days, old) {
    var list = Object.keys(old).filter(function (d) { return days[d]; }), now = keepOld(days, list);
    list.forEach(function (d) { OLD_KEYS.forEach(function (k) { delete days[d][k]; if (old[d][k] !== undefined) days[d][k] = JSON.parse(JSON.stringify(old[d][k])); }); });
    return now;
  }

  /* Stage estimates for nights saved before Lumen could make them, and HRV by the half hour. Only these are added, to the
     same night (both ends within half an hour), and the time asleep that comes from the stages; nothing else changes. */
  function addStages(days, built) {
    var n = 0, near = function (a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) <= 18e5; };
    Object.keys(built).forEach(function (d) {
      var b = built[d], r = days[d]; if (!r || r.sleepSource !== 'ring' || !near(r.bedStart, b.bedStart) || !near(r.bedEnd, b.bedEnd)) return;
      if (typeof b.ringDips === 'number') r.ringDips = b.ringDips;
      if (b.hrvHalf && r.hrvSource === 'ring' && !r.hrvHalf) r.hrvHalf = b.hrvHalf;
      if (b.stageEst && r.stagesMissing) { r.stageEst = b.stageEst; n++; var SC = root.LumenScore || (typeof require === 'function' ? require('./score.js') : null); if (SC) SC.stagesNight(r); }
    });
    return n;
  }

  // Before `day`, keep the night and naps of each built day and drop what belongs to the daytime.
  function nightsOnly(days, day) {
    Object.keys(days).forEach(function (d) {
      if (d >= day) return;
      ['activeCal', 'activeCalRing', 'activeCalSource', 'burn5', 'activityHours', 'activityWeightKg', 'hrDay', 'moves', 'stepsRing'].forEach(function (k) { delete days[d][k]; });
      if (!Object.keys(days[d]).length) delete days[d];
    });
    return days;
  }

  var api = { breaths: breaths, nightBeats: nightBeats, openNight: openNight, keepOld: keepOld, addStages: addStages, DIPS: DIPS, swapOld: swapOld, asleepNow: asleepNow, nightsOnly: nightsOnly, pastPaces: pastPaces, nightTemp: nightTemp, usualTemp: usualTemp, summary: summary, naps: naps, parse: parse, clock: clock, build: build, merge: merge, decode: decode, localDay: localDay, localIso: localIso, _wakeBouts: wakeBouts, _heartSleep: heartSleep };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LumenRing = api;
})(this);
