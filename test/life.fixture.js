/* Weeks of made-up life through the real page: a made-up ring that writes the events a real one would, and a phone that
   syncs it, counts steps and keeps the reminders. Used by weeks.smoke.js. Run with TZ=America/Denver. */
'use strict';
const app = require('./page.fixture.js'), LS = global.LumenStore;
const pad = n => (n < 10 ? '0' : '') + n;
const hx = a => a.map(x => { x = Math.round(x) & 255; return (x < 16 ? '0' : '') + x.toString(16); }).join('');
const le32 = v => hx([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
// local time: day string + minutes from midnight (may be over 1440 or negative)
const at = (day, min) => { const p = day.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 0, min).getTime(); };
const addDay = (day, n) => { const p = day.split('-'); return iso(new Date(+p[0], +p[1] - 1, +p[2] + n, 12).getTime()); };

// sleep({ s, e, hr, rm, temp, br }) writes one stretch asleep. minutes() writes the activity, beats() the daytime pulse. off: [[s, e]] while the ring is not worn.
class Ring {
  constructor(U0, seed) { this.U0 = U0; this.ev = []; this.R = rng(seed || 7); this.off = []; }
  ds(t) { return Math.round(1e6 + (t - this.U0) / 100); }
  push(t, tag, h) { if (this.off.some(o => t > o[0] && t <= o[1])) return; this.ev.push([t, 'E ' + tag.toString(16) + ' ' + this.ds(t) + ' ' + h]); }
  sleep(x) {
    const r = this.R, len = x.e - x.s, fall = (x.fall === undefined ? 12 : x.fall) * 6e4;
    let blocks = []; const M5 = 3e5;
    for (let t = x.s + fall + M5; t <= x.e; t += M5) {
      const p = (t - x.s) / len; blocks.push([Math.round(x.hr + 5 * Math.cos(p * 5) + (r() - .5) * 4), Math.max(8, Math.round(x.rm + (r() - .5) * 16))]);
      if (blocks.length === 6 || t + M5 > x.e) { this.push(t, 0x5d, hx([].concat(...blocks))); blocks = []; }
      this.push(t - 1000, 0x6a, hx([(x.hr) * 2, 0, 0, 0, Math.round(((x.br || 14.5) + (r() - .5)) * 8), 0, 3, 1, 0, 0]));
    }
    for (let t = x.s + 6e4; t + 21e4 <= x.e; t += 21e4) { const v = []; for (let k = 0; k < 7; k++) { const c = Math.round((x.temp || 34.6) * 100 + (r() - .5) * 10); v.push(c & 255, c >> 8); } this.push(t + 21e4, 0x75, hx(v)); }
    for (let t = x.s + 36e5, i = 0; i < 90 && t < x.e; i++, t += 1e4) { const v = [0]; for (let k = 0; k < 10; k++) { const q = Math.round((x.ox || .6) * 16384); v.push(q >> 8, q & 255, 9); } this.push(t, 0x8b, hx(v)); }
    if (!x.noWindow) this.push(x.e + 12e5, 0x76, le32(this.ds(x.s)) + le32(this.ds(x.e)));
  }
  // minute METs over [from,to): asleep and act lists already known
  minutes(from, to, met) { for (let t = from; t < to; t += 6e5) { const b = [1]; for (let k = 0; k < 10; k++) { const m = met(t + k * 6e4); b.push(m >= 12.8 ? 128 + Math.round((m - 12.8) / .2) : Math.round(m * 10)); } this.push(t + 6e5, 0x50, hx(b)); } }
  beats(t, hr, rm) { // about 60 beats, green IBI events of 7
    for (let e = 0; e < 8; e++) { const b = []; let s = 1; for (let k = 0; k < 7; k++) { const v = Math.round(60000 / hr + (s = -s) * rm / 2 * (0.6 + this.R() * .8)); b.push(v >> 3, (v & 7) | 8); } this.push(t + e * 7 * 60000 / hr, 0x80, hx(b)); }
  }
  clock(t) { this.push(t, 0x42, le32(Math.round(t / 1000)) + '0000000000'); }
  text(now) { const from = now - 14 * 864e5; if (this.sorted !== this.ev.length) { this.ev.sort((a, b) => a[0] - b[0]); this.sorted = this.ev.length; } const bs = t => { let a = 0, b = this.ev.length; while (a < b) { const m = (a + b) >> 1; if (this.ev[m][0] < t) a = m + 1; else b = m; } return a; }; const l = this.ev.slice(bs(from), bs(now + 1)); return { n: l.length, last: l.length ? l[l.length - 1][0] : 0, text: 'W ' + this.ds(Math.max(from, this.U0)) + '\nA ' + this.ds(l.length ? l[l.length - 1][0] : now) + ' ' + Math.round(now / 1000) + '\n' + l.map(e => e[1]).join('\n') + '\n' }; }
}

class Phone {
  constructor(state, clock, ring, steps) {
    this.clock = clock; this.ringd = ring; this.steps = steps || (() => null); this.state = state; this.ringNear = true; this.saved = 0;
    this.rs = ring ? { paired: true, battery: 80, lastSync: 0 } : {}; this.rem = []; this.open();
  }
  open() {
    const self = this, o = { native: true, clock: this.clock, ring: this.rs, hc: true };
    o.answer = (m, a) => {
      if (m === 'ringSync') { self.cb = a.cb; return { pending: true }; }
      if (m === 'ringSaved') { delete self.rs.pendingTransfer; self.rs.lastSync = self.clock.now; return { ok: true }; }
      if (m === 'setReminders') { self.rem = a.items; return { ok: true }; }
      if (m === 'setWidget') { self.widget = a.data; return { ok: true }; }
      if (m === 'bgSet') { self.bg = a.cfg; return { ok: true }; }
      if (m === 'takeActions') { const items = self.actions || []; self.actions = []; return { items }; }
      if (m === 'hcRead') { self.hcCb = a.cb; self.hcDays = a.days || 60; return { pending: true }; }
      if (m === 'liveStart') return { state: 'off', bpm: 0, n: 0, samples: [] };
      if (m === 'liveTake') return { state: 'off', bpm: 0, n: 0, samples: [] };
      if (m === 'logError') { console.log('LOGERROR', a.msg); }
    };
    const A = this.A = app(this.state, o);
    A.ctx.fetch = () => Promise.resolve({ ok: true, text: () => Promise.resolve(self.blob) });
    return this.settle();
  }
  async tick() { await new Promise(r => setImmediate(() => setImmediate(() => setImmediate(() => setImmediate(r))))); this.A.flush(); }
  hcData() {
    const now = this.clock.now, d0 = iso(now), steps = {};
    for (let i = 0; i <= this.hcDays; i++) { const d = addDay(d0, -i), v = this.steps(d, now); if (v) steps[d] = { android: v }; }
    return { ok: true, from: at(addDay(d0, -this.hcDays), 0), sleep: [], ex: [], steps, counts: {}, status: {} };
  }
  async settle() { // answer what the page asked the phone for
    for (let i = 0; i < 6; i++) {
      if (this.hcCb) { const c = this.hcCb; this.hcCb = null; await this.A.cb(c, this.hcData()); await this.tick(); }
      if (this.cb) {
        const c = this.cb; this.cb = null;
        if (!this.ringNear) { await this.A.cb(c, { ok: false, error: 'Ring not found' }); await this.tick(); continue; }
        const t = this.ringd.text(this.clock.now); this.blob = t.text; this.rs.pendingTransfer = 't' + this.clock.now;
        const n = this.ringd.ev.filter(e => e[0] > this.saved && e[0] <= this.clock.now).length; this.saved = this.clock.now;
        await this.A.cb(c, { ok: true, events: n }); await this.tick();
      }
      await this.tick();
    }
  }
  // Lumen comes to the front at a time; fresh: the phone had closed it.
  async at(t, fresh) { this.clock.now = t; if (fresh) { this.state = this.A.st(); await this.open(); } else { this.A.ctx.Lumen.resume(); } await this.settle(); this.A.tab('today'); this.A.flush(); await this.settle(); }
  st() { return this.A.st(); }
  has(act, id) { const h = this.A.html(); return h.indexOf('data-act="' + act + '"' + (id === undefined ? '' : ' data-id="' + id + '"')) >= 0; }
  click(a, i) { this.A.click(a, i); }
}
module.exports = { Ring, Phone, LS, iso, hm, at, addDay, rng };
