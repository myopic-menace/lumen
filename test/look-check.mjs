// Opens every screen Lumen has by pressing every button it finds, and looks at each one the way a careful person would.
// Two small phones and two with larger text. Made-up data only. Run: TZ=America/Denver node test/look-check.mjs
//   AGAIN=file  look again only at the screens an earlier run's output names, about 20 seconds
//   ONLY=words  just the screens whose name matches     SHOTS=dir  a picture of each finding     MAX=n  stop after n presses
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), web = process.env.WEB || join(here, '../assets/web'), SEED = readFileSync(join(here, 'look.seed.js'), 'utf8');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const files = {}, server = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
  try { r.setHeader('content-type', MIME[extname(p)] || 'application/octet-stream'); r.end(files[p] || (files[p] = readFileSync(join(web, p)))); } catch { r.statusCode = 404; r.end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = 'http://127.0.0.1:' + server.address().port + '/', SHOTS = process.env.SHOTS, MAX = +process.env.MAX || 1e9, ONLY = process.env.ONLY && new RegExp(process.env.ONLY, 'i');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// The phone: a paired ring, permissions given, and nothing on the network.
const BRIDGE = `(() => {
  const st = window.__nat = { calls: 0 }, soon = (cb, o) => setTimeout(() => window.__lumenCb && window.__lumenCb(cb, o), 5);
  window.LumenNative = {
    call(tok, m, json) {
      const a = JSON.parse(json || '{}'); if (!/^(getState|saveState|.*Status|.*Get|takeActions|haptic|vibrate|set(Reminders|Widget.*))$/.test(m)) st.calls++;
      switch (m) {
        case 'getState': return JSON.stringify({ state: window.__seed || '' });
        case 'saveState': window.__saved = a.state; return '{"ok":true}';
        case 'ringStatus': return JSON.stringify({ paired: true, busy: false, lastSync: Date.now() - 6e5, battery: 78, name: 'Ring', model: 'Ring 4' });
        case 'ringSync': soon(a.cb, { ok: true, events: 0, battery: 78 }); return '{"pending":true}';
        case 'ringChecks': return JSON.stringify({ ok: true, bluetooth: true, nearby: true, notify: true });
        case 'githubGet': return JSON.stringify({ net: false, owner: '', repo: '', branch: 'main', dir: 'lumen', hasToken: false, folder: 'Documents/Lumen' });
        case 'hcStatus': return JSON.stringify({ available: true, sdk: 35, granted: ['READ_SLEEP', 'READ_STEPS'], missing: [], history: true });
        case 'hcRead': soon(a.cb, { ok: true, sleep: [], hrN: {}, steps: {}, ex: [] }); return '{"pending":true}';
        case 'foodGet': return JSON.stringify({ net: true, ownKey: false, fatsecret: false });
        case 'takeActions': return JSON.stringify({ ok: true, items: [], actions: [] });
        case 'bgStatus': return JSON.stringify({ ok: true, on: true, battery: true });
        case 'vaultStatus': return JSON.stringify({ ok: true, set: false });
        case 'notifyStatus': return JSON.stringify({ ok: true, on: true });
        default: return null;
      }
    },
    getState() { return window.__seed || ''; }, saveState(tok, s) { window.__saved = s; return '{"ok":true}'; }
  };
})();`;

// ---- In the page -----------------------------------------------------------------------------------------------
const TOOLS = () => {
  const T = window.__look = {}, $ = s => document.querySelector(s), clean = s => (s || '').replace(/\s+/g, ' ').trim();
  T.vis = e => { if (!e.checkVisibility()) return false; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > .05; };
  T.settle = () => document.getAnimations().forEach(a => { const t = a.effect && a.effect.getComputedTiming(); if (t && t.iterations !== Infinity) try { a.finish(); } catch { } });
  T.root = () => { const all = [...document.querySelectorAll('#toast.on button, body > *')].filter(e => e.id !== 'app' && e.id !== 'tabs' && e.matches('[role=dialog], .sheetwrap, .askwrap, .ask, .modal') && T.vis(e)); return all.pop() || $('#view'); };
  T.controls = () => { const root = T.root(); return [...new Set([...root.querySelectorAll('button, summary, a[href], [data-act], [data-ring], [role=button]')])].filter(e => T.vis(e) && !e.disabled); };
  T.id = e => { const d = e.dataset, i = d.id || d.ring || d.k || d.v || d.range || ''; return (d.act || (d.ring ? 'ring' : d.fold ? 'fold' : e.tagName.toLowerCase())) + ':' + (/^[a-z][a-z_:-]{0,22}$/i.test(i) ? i : i ? '#' : e.tagName === 'SUMMARY' || !d.act ? clean(e.textContent).replace(/\d+/g, '#').slice(0, 24) : ''); };
  T.name = () => { const r = T.root(), tab = ($('#tabs .on') || {}).dataset?.tab || '', h = [...r.querySelectorAll('h1, .shead h2, h2, .kicker, .chdr')].find(T.vis); return tab + ' / ' + clean(h && h.innerText).replace(/\d+/g, '#').replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/gi, 'Day').replace(/ . Back to today/i, '').slice(0, 40); };
  T.sig = () => { const r = T.root(); const s = [...new Set(T.controls().map(T.id))].sort().join(' ') + '|' + [...new Set([...r.querySelectorAll('[class]')].filter(e => !e.closest('svg')).map(e => String(e.className)))].sort().join(' ').replace(/\d+/g, '#'); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return T.name() + ' ' + h; };
  T.snap = top0 => [document.querySelector('#view').innerHTML, $('#toast').innerText + $('#toast').className, window.__nat.calls, document.body.className, document.body.children.length, document.activeElement && document.activeElement.id, top0 ? 0 : $('#view').scrollTop, T.opened || 0, [...document.querySelectorAll('details')].map(d => +d.open).join(''), [...document.querySelectorAll('input, select, textarea')].map(e => e.type === 'checkbox' ? e.checked : e.value).join('|')].join('\u0001');
  T.zoom = k => {
    document.querySelectorAll('[data-lz]').forEach(e => { e.style.removeProperty('font-size'); e.style.removeProperty('line-height'); e.removeAttribute('data-lz'); }); document.documentElement.style.setProperty('--tz', k); if (k === 1) return;
    // The phone's text zoom grows the letters and leaves paddings alone. A line height given in pixels stays as it is.
    const L = [...document.querySelectorAll('body *')].filter(e => !e.closest('svg') && ([...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName))).map(e => { const s = getComputedStyle(e); return [e, parseFloat(s.fontSize)]; });
    L.forEach(([e, f]) => { e.style.setProperty('font-size', f * k + 'px', 'important'); e.dataset.lz = 1; });
  };
  T.look = k => {
    const out = [], root = T.root(), W = document.documentElement.clientWidth, view = $('#view');
    const nm = e => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '') + ' “' + clean(e.textContent || e.getAttribute('aria-label')).slice(0, 44) + '”';
    const text = root.innerText || '', odd = text.match(/.{0,30}(undefined|NaN|\[object|Infinity|\bnull\b).{0,20}/); if (odd) out.push('ODD WORDS ' + odd[0]);
    if (document.documentElement.scrollWidth > W + 1 || view.scrollWidth > view.clientWidth + 1) out.push('SIDEWAYS page ' + Math.max(document.documentElement.scrollWidth, view.scrollWidth) + ' on ' + W);
    // A word of the app's own cut in two over two lines. Names people type may be as long as they like.
    { const w = document.createTreeWalker(root, 4); let n; while ((n = w.nextNode())) { const e = n.parentElement; if (!e || n.data.trim().length < 4 || e.closest('svg, .vh, [aria-hidden=true]') || !T.vis(e) || e.getBoundingClientRect().width < 3) continue;
      for (const m of n.data.matchAll(/[A-Za-z]{4,16}/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); const q = [...g.getClientRects()].filter(r => r.width > 1); if (q.length > 1 && q[q.length - 1].top - q[0].top > 6) out.push('CUT WORD ' + m[0] + ' in ' + nm(e)); } } }
    // 0.138.2: right after a turn or a fold, a switch's underline is still where the wider screen had it. That must not widen the page.
    const lines = [...document.querySelectorAll('#view .sk-ind')], were = lines.map(e => e.style.transform);
    lines.forEach(e => { e.style.transform = 'translate(' + (W + 40) + 'px, 41px)'; }); if (view.scrollWidth > view.clientWidth + 1) out.push('SIDEWAYS underline ' + view.scrollWidth + ' on ' + W); lines.forEach((e, i) => { e.style.transform = were[i]; });
    const els = [...root.querySelectorAll('*')].filter(e => !e.closest('svg, .vh, .setrow:not(.first) .field > span') && T.vis(e));
    const side = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1 && p !== view) return true; } return false; };
    // What scrolls inside its own window (the check-in's questions) counts only where it shows.
    const win = e => { for (let p = e.parentElement; p && p !== view && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p.getBoundingClientRect(); return null; };
    const inks = [];
    for (const e of els) {
      const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()); if (!own.length || e.tagName === 'DETAILS' && !e.open) continue;
      const s = getComputedStyle(e), g = document.createRange(), rs = [], pane = win(e); own.forEach(n => { g.selectNodeContents(n); rs.push(...g.getClientRects()); });
      // A Today row's list of supplements may end in … on its third line; the full list is one tap away.
      if (e.matches('.dnrow i') && e.scrollHeight > e.clientHeight + 3 && e.clientHeight > parseFloat(s.fontSize) * 3) continue;
      // Log is one line each (0.140, Everett's pick): a long name or note may end in …, and its line opens to the whole of it. It still has to show enough to know it by.
      if (e.matches('.ll-row b, .ll-row i, .ll-item i, .ll-later i') && s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth >= parseFloat(s.fontSize) * (e.matches('.ll-row b') ? 5 : 2.4)) continue;
      const R = rs.filter(r => r.width > 1 && r.height > 1 && !(pane && (r.bottom > pane.bottom || r.top < pane.top))); if (!R.length) continue; const fs = parseFloat(s.fontSize), sideways = side(e);
      // The ink itself: the line box less the air above and below the letters.
      R.forEach(r => { const air = Math.max(0, (r.height - fs * .8) / 2); inks.push({ e, l: r.left, r: r.right, t: r.top + air, b: r.bottom - air, sideways }); });
      if (e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(s.overflowX) && s.display !== 'inline') out.push('CUT ' + nm(e) + (s.textOverflow === 'ellipsis' ? ' (…)' : ''));
      if (/hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 3 && s.display !== 'inline') out.push('CUT below ' + nm(e));
      if (fs < 11) out.push('TINY ' + fs + 'px ' + nm(e));
      for (const r of R) {
        if (!sideways && (r.right > W + 1 || r.left < -1)) { out.push('OFF SCREEN ' + nm(e)); break; }
        // Against the nearest drawn box around it.
        let p = e; while (p && p !== root) { const q = getComputedStyle(p); if (/hidden|clip/.test(q.overflowX) && p !== e) { const k = p.getBoundingClientRect(); if (k.height > 1 && !sideways && (r.right > k.right + 1.5 || r.left < k.left - 1.5 || r.bottom - (r.height - fs) / 2 > k.bottom + 2)) { out.push('CLIPPED by ' + nm(p).split(' “')[0] + ': ' + nm(e)); break; } }
          const drawn = (parseFloat(q.borderLeftWidth) > 0 && !/, 0\)$|transparent/.test(q.borderLeftColor) && parseFloat(q.borderTopWidth) > 0) || q.backgroundImage !== 'none' || !/, 0\)$|transparent/.test(q.backgroundColor);
          if (drawn && q.display !== 'inline' && p.getBoundingClientRect().width > 40) { const k = p.getBoundingClientRect(), gap = Math.min(r.left - k.left, k.right - r.right), up = r.top + (r.height - fs) / 2 - k.top, dn = k.bottom - r.bottom + (r.height - fs) / 2;
            if (gap < -1) out.push('SPILLS out of ' + nm(p).split(' “')[0] + ': ' + nm(e)); else if (gap < 4.5) out.push('TIGHT ' + Math.round(gap) + 'px beside ' + nm(e)); if ((up < 1 || dn < 1) && !e.closest('.iconbtn')) out.push('TIGHT above or below ' + Math.round(Math.min(up, dn)) + 'px ' + nm(e)); break; }
          p = p.parentElement; }
      }
      const c = s.color.match(/[\d.]+/g).map(Number), lum = (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255 * (c[3] ?? 1); let o = 1; for (let p = e; p && p !== document.body; p = p.parentElement) o *= +getComputedStyle(p).opacity;
      let lit = false; for (let p = e, i = 0; p && p !== root && i < 5; p = p.parentElement, i++) { const q = getComputedStyle(p), m = (q.backgroundImage.match(/rgba?\([^)]+\)/) || [q.backgroundColor])[0].match(/[\d.]+/g).map(Number); if ((m[3] ?? 1) > .5 && m[0] + m[1] + m[2] > 380) lit = true; }
      if (o > .05 && lum * o < .36 && !lit && !e.closest('.on, [disabled], :disabled')) out.push('DIM ' + nm(e) + ' ' + s.color + (o < 1 ? ' at ' + o.toFixed(2) : ''));
    }
    // Side by side at the usual size stays side by side; only small phones and larger text stack a pair of buttons.
    if (k === 1 && W >= 393) for (const e of els) if (e.matches('.row2, .offb') && e.children.length === 2 && T.vis(e.children[1]) && e.children[1].getBoundingClientRect().top >= e.children[0].getBoundingClientRect().bottom) out.push('STACKED ' + nm(e));
    // What is in a field has to be readable too: dates, times, choices, and what a box asks for.
    const pen = document.createElement('canvas').getContext('2d');
    for (const e of els) { if (!/^(INPUT|SELECT)$/.test(e.tagName) || /range|checkbox|radio|file|hidden/.test(e.type)) continue; const s = getComputedStyle(e), pick = e.type === 'date' ? '12/28/2026' : e.type === 'time' ? '12:58 PM' : e.tagName === 'SELECT' ? (e.selectedOptions[0] || {}).text || '' : k > 1 || W < 393 ? '' : e.placeholder || '';
      pen.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; const w = pen.measureText(pick).width + 0, room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (e.tagName === 'SELECT' && !/none/.test(s.appearance) ? 16 : 0); if (pick && w > room + 1) out.push('CUT in a field “' + pick.slice(0, 40) + '” ' + Math.round(w) + ' in ' + Math.round(room) + ' ' + (e.id || '').replace(/\d+/g, '#')); }
    // Words printed over other words.
    const fixed = e => { for (let p = e; p && p !== document.body; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return p; return null; };
    inks.sort((a, b) => a.t - b.t);
    for (let i = 0; i < inks.length; i++) for (let j = i + 1; j < inks.length && inks[j].t < inks[i].b; j++) { const a = inks[i], b = inks[j]; if (a.e === b.e || a.e.contains(b.e) && !a.sideways && a.t === b.t || a.sideways || b.sideways || fixed(a.e) !== fixed(b.e)) continue; if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2) out.push('OVERLAP ' + nm(a.e) + ' and ' + nm(b.e)); }
    // Buttons over buttons, and the end of the page under the tab bar.
    const hit = els.filter(e => /^(BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(e.tagName) && e.type !== 'hidden' && !side(e) && !fixed(e)).map(e => [e, e.getBoundingClientRect(), win(e)]).filter(x => !(x[2] && (x[1].bottom > x[2].bottom || x[1].top < x[2].top))).filter(x => x[1].width > 8 && x[1].height > 8).sort((a, b) => a[1].top - b[1].top);
    for (let i = 0; i < hit.length; i++) for (let j = i + 1; j < hit.length && hit[j][1].top < hit[i][1].bottom - 3; j++) { const [a, r] = hit[i], [b, k] = hit[j]; if (a.contains(b) || b.contains(a)) continue; if (Math.min(r.right, k.right) - Math.max(r.left, k.left) > 4 && Math.min(r.bottom, k.bottom) - k.top > 4) out.push('OVERLAP buttons ' + nm(a) + ' and ' + nm(b)); }
    for (const e of els) if (/^(BUTTON|A)$/.test(e.tagName) && !clean(e.textContent) && !e.getAttribute('aria-label') && !e.title && !e.getAttribute('aria-labelledby')) out.push('NO NAME ' + nm(e) + ' ' + (e.dataset.act || ''));
    if (root === view && !document.querySelector('#review-scroll')) { const was = view.scrollTop; view.scrollTop = 1e6; const tabs = $('#tabs'), t = T.vis(tabs) ? tabs.getBoundingClientRect().top : innerHeight; const last = els.filter(e => !fixed(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).reduce((m, e) => { const b = e.getBoundingClientRect().bottom; return b > m[0] ? [b, e] : m; }, [0]); if (last[0] > t + 1) out.push('HIDDEN under the tab bar: ' + nm(last[1])); view.scrollTop = was; }
    return [...new Set(out)];
  };
};
const SIZES = [[320, 640, 1], [393, 852, 1], [360, 780, 1.3], [412, 900, 1.6]];
const TIMES = { morning: new Date(2026, 11, 21, 8, 15), evening: new Date(2026, 11, 21, 20, 40) };

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const seen = new Set(), tried = new Set(), found = new Map(), queue = [], times = {}, notes = { errors: [], dead: [], stuck: [], top: [] };
let presses = 0, screens = 0, busy = 0, shot = 0;
const say = (map, what, where) => { const k = what.replace(/\d+/g, '#'); if (!map.has(k)) map.set(k, { what, where: [] }); const w = map.get(k).where; if (!w.includes(where)) w.push(where); };

// Nothing happened, or the page only jumped to its top, which is what a button that leads nowhere does. Choosing what is chosen already is fine.
const same = (p, a) => p.evaluate(a => !__look.chosen && (a[0] === __look.snap() || a[1] === __look.snap(true) && !document.querySelector('#view').scrollTop), a);

async function worker() {
  const pages = {}, errs = [];
  const OPEN = { timeout: 30000 }; // opening the page is not what is tested, and a busy machine can take its time
  const get = async when => { if (pages[when]) return pages[when]; const c = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(8000);
    await p.clock.setFixedTime(TIMES[when]); p.on('pageerror', e => errs.push(e.message)); await p.route('**/ring/events', r => r.fulfill({ status: 200, body: '' }));
    await p.goto(url, OPEN); const seed = await p.evaluate(SEED); await p.addInitScript(s => { window.__seed = s; const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (window.__look) window.__look.opened = (window.__look.opened || 0) + 1; if (this.type !== 'file') c.call(this); }; addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[target=_blank][href^="https:"]'); if (a && !e.defaultPrevented) { e.preventDefault(); if (window.__look) window.__look.opened = (window.__look.opened || 0) + 1; } }); }, seed); await p.addInitScript(BRIDGE); return pages[when] = p; };
  const start = async (when, path) => { const p = await get(when); await p.setViewportSize({ width: 393, height: 852 }); await p.goto(url, OPEN); await p.evaluate(TOOLS); await p.evaluate(() => { window.__lumenBoot('T'); if (window.Lumen.insets) Lumen.insets(28, 16); __look.settle(); });
    for (const s of path) if (!await press(p, s)) return null; return p; };
  const press = async (p, s) => { const ok = await p.evaluate(s => { const L = s.tab ? [document.querySelector('#tabs [data-tab="' + s.tab + '"]')] : __look.controls().filter(e => __look.id(e) === s.id); const e = L[s.n || 0]; if (!e) return false; __look.chosen = e.matches('.on, [aria-pressed="true"], [aria-current], [aria-checked="true"]'); e.scrollIntoView({ block: 'center' }); e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return true; }, s); if (ok) { await p.waitForTimeout(25); await p.evaluate(() => __look.settle()); } return ok; };
  const visit = async (p, when, path) => {
    const sig = await p.evaluate(() => __look.sig()); if (seen.has(sig)) return; seen.add(sig); screens++; const name = await p.evaluate(() => __look.name()), where = when + ' ' + name + '  [' + path.map(s => s.tab || s.id).join(' > ') + ']';
    if (!ONLY || ONLY.test(where)) for (const [w, h, k] of SIZES) { await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)))); const out = await p.evaluate(k => { __look.zoom(k); return __look.look(k); }, k); out.forEach(o => say(found, o, w + (k > 1 ? ' at ' + k * 100 + '%' : '') + ' ' + where)); if (SHOTS && out.length) await p.screenshot({ path: join(SHOTS, ++shot + '-' + w + '-' + name.replace(/\W+/g, '-') + '.jpg'), type: 'jpeg', quality: 70 }); await p.evaluate(() => __look.zoom(1)); }
    await p.setViewportSize({ width: 393, height: 852 });
    const ids = await p.evaluate(() => __look.controls().map(__look.id)), n = {}; if (path.length < 7 && !process.env.AGAIN) ids.forEach(id => { const i = n[id] = (n[id] ?? -1) + 1; if (i > 0) return; const key = when + name + id; if (tried.has(key) || when === 'evening' && tried.has('morning' + name + id)) return; tried.add(key);
      // The same button on many screens: a handful of them is enough.
      const often = id.replace(/^summary:.*/, 'summary'); times[often] = (times[often] || 0) + 1; if (times[often] > (often === 'summary' ? 60 : 4)) return; queue.push({ when, path: path.concat({ id }), name }); });
    // The way back: from here, Back reaches Today in a few presses.
    const left = await p.evaluate(async () => { let i = 0; while (i < 14 && Lumen.back()) { i++; await new Promise(r => setTimeout(r, 15)); } return i; }); if (left >= 14) notes.stuck.push(where);
  };
  for (;;) {
    const job = presses < MAX && queue.shift(); if (!job) { if (!busy || presses >= MAX) break; await new Promise(r => setTimeout(r, 40)); continue; }
    busy++; presses++; errs.length = 0;
    try {
      const last = job.path.at(-1), p = await start(job.when, job.path.slice(0, -1)); if (!p) continue;
      const a = last && await p.evaluate(() => [__look.snap(), __look.snap(true)]); if (last && !await press(p, last)) continue;
      if (last && !last.tab && await same(p, a)) { await p.waitForTimeout(350); if (!/^(lpinup|xscan):/.test(last.id) && await same(p, a)) notes.dead.push(job.name + '  ' + last.id + '  [' + job.path.map(s => s.tab || s.id).join(' > ') + ']'); }
      await visit(p, job.when, job.path);
    } catch (e) { notes.errors.push('FAILED ' + e.message.split('\n')[0] + ' at ' + JSON.stringify(job.path)); }
    finally { errs.forEach(e => notes.errors.push(e + '  [' + job.path.map(s => s.tab || s.id).join(' > ') + ']')); busy--; }
  }
}
for (const when of Object.keys(TIMES)) { queue.push({ when, path: [] }); for (const tab of ['log', 'trends']) queue.push({ when, path: [{ tab }] }); }
const AGAIN = process.env.AGAIN;
if (AGAIN) { queue.length = 0; const had = new Set(); for (const m of readFileSync(AGAIN, 'utf8').matchAll(/(morning|evening)?[^\n]*  \[(.*)\]$/gm)) { const when = m[1] || 'morning', k = when + m[2]; if (had.has(k)) continue; had.add(k); queue.push({ when, name: '', path: m[2] ? m[2].split(' > ').map(id => id.includes(':') ? { id } : { tab: id }) : [] }); } }
const t0 = Date.now(); await Promise.all(Array.from({ length: +process.env.JOBS || 4 }, worker));
const list = [...found.values()].sort((a, b) => a.what < b.what ? -1 : 1); list.forEach(f => console.log(f.what + '\n      ' + f.where.slice(0, 2).join('\n      ') + (f.where.length > 2 ? '\n      and ' + (f.where.length - 2) + ' more' : '')));
for (const [k, v] of Object.entries(notes)) [...new Set(v)].forEach(x => console.log(k.toUpperCase() + ' ' + x));
const bad = list.length + Object.values(notes).reduce((n, v) => n + v.length, 0);
console.log(screens + ' screens, ' + presses + ' presses, ' + bad + ' findings, ' + Math.round((Date.now() - t0) / 1000) + ' s'); process.exit(bad ? 1 : 0);
