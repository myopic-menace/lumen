/* Lumen: the clock on the wall where a reading was taken (0.137). A day belongs to the time zone it was lived in, so
   after a flight the days before it keep their own hours: the 12:05 walk stays at 12:05 and last night's bedtime stays
   where it was. Before this, every sync read the last day or two again in the phone's new zone, which logged the same
   walk twice and moved bedtimes by hours.

   The list is S.zones: [{ at: unix seconds from when, tz: 'America/Denver' }], oldest first, one entry each time the
   phone was seen in another zone. Without a change in it, everything here is the phone's own clock.
   Plain JS, no DOM. */
(function (root) {
  'use strict';
  var KEEP = 21 * 86400; // the ring keeps two weeks of readings on the phone, so older changes can go
  var list = [], fmt = {}, offs = {};

  function here() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } }
  // One place under two names, such as Asia/Calcutta on the phone and Asia/Kolkata here.
  function same(a, b) { try { return a === b || new Intl.DateTimeFormat('en-US', { timeZone: a }).resolvedOptions().timeZone === new Intl.DateTimeFormat('en-US', { timeZone: b }).resolvedOptions().timeZone; } catch (e) { return false; } }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Add the phone's zone when it differs from the newest one on the list. seen: { tz, at } from the phone, which hears
     about the change the moment it happens; without it, the change counts from now. Returns true when it was added. */
  function note(zones, nowSec, seen) {
    var tz = here(), last = zones[zones.length - 1];
    while (zones.length > 1 && zones[1].at < nowSec - KEEP) zones.shift();
    if (!tz || last && last.tz === tz) return false;
    var at = !last ? 0 : seen && same(seen.tz, tz) && seen.at > last.at && seen.at <= nowSec ? seen.at : nowSec;
    zones.push({ at: Math.round(at), tz: tz });
    return zones.length > 1;
  }
  function use(zones) { list = Array.isArray(zones) ? zones.filter(function (z) { return z && z.tz && z.at >= 0; }) : []; }
  function moved() { return list.length > 1; }

  // The zone at a moment, or '' for the phone's own.
  function zoneAt(unix) {
    if (list.length < 2) return '';
    var z = list[0];
    for (var i = 1; i < list.length; i++) if (list[i].at <= unix) z = list[i];
    return z.tz === here() ? '' : z.tz;
  }
  // Seconds east of UTC in a named zone. The answer holds for its quarter hour: clocks change on one.
  function offset(tz, unix) {
    var q = Math.floor(unix / 900), k = tz + q;
    if (offs[k] !== undefined) return offs[k];
    try {
      var f = fmt[tz] = fmt[tz] || new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }), p = {};
      f.formatToParts(new Date(q * 900000)).forEach(function (x) { p[x.type] = +x.value; });
      return offs[k] = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) / 1000 - q * 900;
    } catch (e) { return offs[k] = -new Date(unix * 1000).getTimezoneOffset() * 60; } // a zone this phone doesn't know
  }

  // { y, m (1 to 12), d, h, mi, s, off (minutes east of UTC) } on the wall clock at that moment.
  function at(unix) {
    var tz = zoneAt(unix), t;
    if (!tz) { t = new Date(unix * 1000); return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate(), h: t.getHours(), mi: t.getMinutes(), s: t.getSeconds(), off: -t.getTimezoneOffset() }; }
    var off = offset(tz, unix); t = new Date((unix + off) * 1000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds(), off: off / 60 };
  }
  function day(unix) { var t = at(unix); return t.y + '-' + pad(t.m) + '-' + pad(t.d); }
  function hour(unix) { return at(unix).h; }
  function minute(unix) { var t = at(unix); return t.h * 60 + t.mi; }
  function wall(unix) { var t = at(unix); return day(unix) + 'T' + pad(t.h) + ':' + pad(t.mi); }
  function iso(unix) {
    unix = Math.round(unix);
    var t = at(unix), o = Math.abs(t.off);
    return wall(unix) + ':' + pad(t.s) + (t.off >= 0 ? '+' : '-') + pad(Math.floor(o / 60)) + ':' + pad(o % 60);
  }
  // Minutes east of UTC on the clock he was on at 6 PM of a day.
  function evening(d) {
    var p = d.split('-'), u = Date.UTC(+p[0], +p[1] - 1, +p[2], 18) / 1000, off = at(u).off;
    return at(u - off * 60).off;
  }
  // Midnight at the start of the day before the one this moment is in.
  function dayBefore(unix) {
    var t = at(unix);
    if (!zoneAt(unix)) return new Date(t.y, t.m - 1, t.d - 1).getTime() / 1000;
    var noon = unix - t.h * 3600 - t.mi * 60 - t.s - 43200, n = at(noon); // around noon the day before, whatever the clocks did
    var r = Math.floor(noon) - n.h * 3600 - n.mi * 60 - n.s, b = at(r), off = (b.h > 12 ? b.h - 24 : b.h) * 3600 + b.mi * 60, c = at(r - off);
    return off && c.h === 0 && c.mi === 0 ? r - off : r; // the clocks changed that morning: midnight itself, not an hour beside it
  }

  var api = { note: note, use: use, moved: moved, day: day, hour: hour, minute: minute, wall: wall, iso: iso, dayBefore: dayBefore, evening: evening, here: here };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LumenPlace = api;
})(this);
