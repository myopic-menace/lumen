/* Lumen app: screens, storage and import. Everything stays on the phone. */
(function () {
  'use strict';
  var P = window.LumenParse, SC = window.LumenScore, SM = window.LumenSample, RG = window.LumenRing, LS = window.LumenStore, HB = window.LumenHabits, QZ = window.LumenQuiz, HC = window.LumenHC, PR = window.LumenProgress, IN = window.LumenInsights, VO = window.LumenVoice, LB = window.LumenLookback;
  var L = window.Lumen = { version: '0.12.0' };
  var S = blank(), tab = 'today', cur = null, ringSel = 'readiness', range = 30, monSel = null, cache = {};
  var nativeTok = null, cbs = {}, cbN = 0;
  var ringInfo = null, ringMsg = '', ringError = '', ringBusy = false, gh = null;
  var logDay = null, logType = null, logEdit = null, repeatTime = null, written = {}, exportTimer = null, exportBusy = false, exportAgain = false;
  var $view = document.getElementById('view');

  function blank() { return LS.migrate({ days: {}, imports: [], sample: false, goals: { steps: 8000, cal: 400 } }); }
  // Leaving sample mode drops the made-up ring days but keeps everything logged by hand.
  function dropSample() {
    if (!S.sample) return;
    // The sample flag only owns sample health days, not the user's setup or manual log.
    S.days = {}; S.imports = []; S.sample = false; cache = {};
  }

  /* ---------- native bridge (Android) or browser fallback ---------- */
  function hasNative() { return !!(nativeTok && window.LumenNative); }
  function call(method, args) {
    var r = window.LumenNative.call(nativeTok, method, JSON.stringify(args || {}));
    return r ? JSON.parse(r) : null;
  }
  function callAsync(method, args) {
    return new Promise(function (res) { var id = ++cbN; cbs[id] = res; args = args || {}; args.cb = id; call(method, args); });
  }
  window.__lumenCb = function (id, o) { var f = cbs[id]; delete cbs[id]; if (f) f(o); };
  window.__lumenBoot = function (tok) { nativeTok = tok; load(); refreshNative(); takeActions(); render(); autoSync(); autoGitHub(); hcAuto(); };
  L.insets = function (t, b) {
    document.documentElement.style.setProperty('--st', t + 'px');
    document.documentElement.style.setProperty('--sb', b + 'px');
  };
  L.back = function () {
    if (breath && breath.running) { endBreath(false); return true; }
    if (quiz && quiz.step) { keepQuiz(); quiz.step--; render(true); return true; }
    if (overlay()) { closeOverlays(); render(true); return true; }
    if (tab === 'log' && repeatTime) { repeatTime = null; render(); return true; }
    if (tab === 'log' && (logType || logEdit)) { logType = null; logEdit = null; render(); return true; }
    if (tab === 'log' && flow) { if (sPick) sPick = null; else flowReset(); render(); return true; }
    if (tab === 'log' && wHide && S.workout) { wHide = false; render(); return true; }
    if (tab === 'habits' && (habEdit || todoEdit)) { resetForms(); render(); return true; }
    if (tab === 'data' && setSub) { setSub = null; render(true); return true; }
    if (tab === 'today' && sheet) { sheet = null; render(); return true; }
    if (tab === 'trends' && tv) { tv = null; tvPick = null; render(true); return true; }
    if (tab !== 'today') { go('today'); return true; }
    return false;
  };
  L.afterImport = function (o) { finishImport(o); };
  L.ringProgress = function (m) {
    ringMsg = m;
    var el = document.getElementById('ringmsg'); if (el) el.textContent = m;
  };

  function load() {
    var raw = null;
    try { raw = hasNative() ? (call('getState') || {}).state : localStorage.getItem('lumen.state'); } catch (e) { raw = null; }
    if (raw) { try { var o = JSON.parse(raw); if (o && o.days) S = LS.migrate(Object.assign(blank(), o)); } catch (e) { } }
    cache = {};
  }
  function save() {
    var t = JSON.stringify(S);
    try {
      if (hasNative()) {
        var saved = call('saveState', { state: t });
        if (!saved || !saved.ok) throw new Error(saved && saved.error || 'Phone storage did not confirm the save');
      } else localStorage.setItem('lumen.state', t);
    } catch (e) { toast('Could not save: ' + e.message); return false; }
    cache = {};
    scheduleExport();
    syncPhone();
    return true;
  }
  // Hand the phone what it needs while Lumen is closed: upcoming reminders and the widget's rows.
  function syncPhone() {
    if (!hasNative()) return;
    try {
      call('setReminders', { items: HB.reminders(S, Date.now(), 7).concat(QZ.reminders(S, Date.now(), 7)).sort(function (a, b) { return a.at - b.at; }) });
      var wd = HB.widgetData(S, Date.now()), nx = null;
      try { nx = nextAction(); } catch (e) { nx = null; }
      if (nx) wd.next = { day: HB.today(S), text: nx.text, sub: nx.sub, act: nx.act, id: nx.id, btn: nx.btn };
      call('setWidget', { data: wd });
    } catch (e) { }
  }
  function takeActions() {
    if (!hasNative()) return;
    var r = null; try { r = call('takeActions'); } catch (e) { r = null; }
    if (r && r.items && r.items.length && HB.applyActions(S, r.items)) save(); else syncPhone();
  }
  L.resume = function () { takeActions(); render(); hcAuto(); };
  // The widget's Next box opens Lumen at a step. Only these steps, and a food opens ready to log, not logged.
  L.runAction = function (a, id) {
    a = String(a || ''); id = String(id || '');
    try {
      closeOverlays();
      if (a === 'qstart' && /^(setup|morning|evening)$/.test(id)) { tab = 'today'; qAct('qstart', id); }
      else if (a === 'qfloor') { tab = 'today'; go('today'); }
      else if (a === 'nacheck') naAct('nacheck', '');
      else if (a === 'nafood') { logDay = HB.today(S); openSavedFood(id); tab = 'log'; go('log'); }
      else if (a === 'voice') { tab = 'log'; logDay = HB.today(S); go('log'); voiceStart(); }
      else if (a === 'breathe') { tab = 'today'; go('today'); qAct('qbreathe', '4-7-8'); }
      else go('today');
    } catch (e) { go('today'); }
  };

  /* ---------- helpers ---------- */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayList() { return Object.keys(S.days).filter(function (k) { return /^\d{4}-\d\d-\d\d$/.test(k); }).sort(); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function nice(d, short) {
    var t = new Date(d + 'T12:00:00Z');
    if (short) return MON[t.getUTCMonth()] + ' ' + t.getUTCDate();
    if (d === today()) return 'Today';
    if (d === SC.addDays(today(), -1)) return 'Yesterday';
    return WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate();
  }
  function scores(d) { if (!cache[d]) cache[d] = SC.day(S.days, d, S.goals); return cache[d]; }
  function toast(msg) {
    var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2800);
  }
  function haptic() { if (hasNative()) try { call('haptic', {}); } catch (e) { } }
  function colorFor(s) { return s === null ? 'url(#gMute)' : s >= 70 ? 'url(#gGood)' : s >= 60 ? 'url(#gFair)' : 'url(#gLow)'; }
  var DEFS = '<defs><linearGradient id="gGood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#86DCCB"/><stop offset="1" stop-color="#A8E4F2"/></linearGradient>' +
    '<linearGradient id="gFair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#BFD2FF"/><stop offset="1" stop-color="#B3A4E8"/></linearGradient>' +
    '<linearGradient id="gLow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EFA8C8"/><stop offset="1" stop-color="#C4BBE8"/></linearGradient>' +
    '<linearGradient id="gMute" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C3CEDF"/><stop offset="1" stop-color="#C3CEDF"/></linearGradient></defs>';
  var ICON = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>',
    mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
  };

  /* ---------- rendering ---------- */
  function go(t) {
    closeOverlays();
    tab = t; setSub = null; repeatTime = null; sheet = null; sheetIn = false; tv = null; tvPick = null; flowReset(); haptic();
    [].forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    render(true);
  }
  function render(anim) {
    var days = dayList();
    if (!cur || !S.days[cur]) cur = days[days.length - 1] || null;
    if (tab !== 'today' || overlay() || !days.length) sheet = null;
    var h = quiz ? viewQuiz() : breath ? viewBreath() : scan ? viewScan() : tab === 'data' ? viewData(days) : tab === 'log' ? viewLog() : tab === 'habits' ? viewHabits() : !days.length ? viewEmpty() : tab === 'trends' ? viewTrends(days) : viewToday(days);
    // The entrance animation belongs to arriving on a screen only. Left on, it replays on every in-place render (a tap on a
    // score tile, the day arrows, a sync finishing) and the whole page jumps.
    $view.classList.remove('enter');
    var was = anim ? {} : dialsNow();
    paint(h, !anim && tab === 'today' && !quiz && !breath && !scan);
    if (anim) { void $view.offsetWidth; $view.classList.add('enter'); $view.scrollTop = 0; }
    // Dials sweep in from empty on arrival. On an in-place render they start where they were, so a tile tap leaves them
    // still and a new day moves each one from its old score to the new one.
    var fresh = [].filter.call($view.querySelectorAll('.rg'), function (c) { return !c._set; });
    fresh.forEach(function (c) { var k = dialKey(c); if (was[k] !== undefined) c.style.strokeDashoffset = was[k]; c._set = true; });
    if (fresh.length && window.getComputedStyle) getComputedStyle(fresh[0]).strokeDashoffset; // the transitions start from here
    requestAnimationFrame(function () { fresh.forEach(function (c) { c.style.strokeDashoffset = c.getAttribute('data-off'); }); });
    if (S.workout && !wTimer) wTimer = setInterval(wTick, 500);
    // The sheet floats over the tab bar, and slides up only when it first opens.
    var app = document.getElementById('app'), sw = sheet && $view.querySelector ? $view.querySelector('.sheetwrap') : null;
    if (app) app.classList.toggle('over', !!sheet);
    if (sw && sheetIn) sw.classList.add('in');
    sheetIn = false;
  }
  function dialKey(c) { var b = c.closest ? c.closest('[data-ring]') : null; return b ? b.getAttribute('data-ring') : ''; }
  function dialsNow() {
    var o = {};
    [].forEach.call($view.querySelectorAll('.rg'), function (c) { var k = dialKey(c); if (k && c.style.strokeDashoffset) o[k] = c.style.strokeDashoffset; });
    return o;
  }
  // Put a screen's HTML in the view. With keep, cards whose HTML did not change stay as they are, so a small change on
  // Today rebuilds only the card it touched: no flash, no lost scroll, no re-laid-out glass.
  function paint(h, keep) {
    var tpl = document.createElement('template');
    if (!tpl.content) { $view.innerHTML = h; return; }
    tpl.innerHTML = h;
    var nu = [].slice.call(tpl.content.children), old = [].slice.call($view.children);
    nu.forEach(function (n) { n._src = n.outerHTML; });
    if (!keep || nu.length !== old.length || tpl.content.childNodes.length !== nu.length) { $view.textContent = ''; $view.appendChild(tpl.content); return; }
    nu.forEach(function (n, i) { if (old[i]._src !== n._src) $view.replaceChild(n, old[i]); });
  }

  function viewEmpty() {
    return '<div class="hdr"><h1>Lumen</h1>' + gearBtn() + '</div>' + (nextUp() ? '<div class="glass card solo">' + nextUp() + '</div>' : '') + quickStarts() +
      '<div class="glass card empty"><svg viewBox="0 0 96 96">' + DEFS + '<circle cx="48" cy="48" r="36" fill="none" stroke="rgba(211,239,247,.14)" stroke-width="8"/>' +
      '<circle cx="48" cy="48" r="36" fill="none" stroke="url(#gGood)" stroke-width="8" stroke-linecap="round" stroke-dasharray="226" stroke-dashoffset="80" transform="rotate(-90 48 48)"/></svg>' +
      '<h2>Bring in your ring data</h2><p class="muted">Lumen works out your sleep, readiness and activity scores on this phone from the ring maker\'s data export. Nothing leaves the phone.</p>' +
      '<button class="btn" data-act="import">Import ring export</button>' +
      '<button class="btn ghost" data-act="sample">Try it with sample data</button>' +
      '<button class="btn ghost" data-act="howto">How to get the export</button></div>';
  }

  function gearBtn() { return '<button class="iconbtn gear" data-act="settings" aria-label="Settings">' + ICON.gear + '</button>'; }
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  function bandCls(sc) { return sc === null || sc === undefined ? 'none' : sc >= 70 ? 'good' : sc >= 60 ? 'fair' : 'low'; }
  // One score dial. big: the readiness hero (136 px, caption inside). Otherwise a 46 px dial for a tile.
  function dial(sc, big, cap) {
    var S0 = big ? 136 : 46, R = big ? 56 : 19, W = big ? 11 : 5, c = S0 / 2, C = 2 * Math.PI * R, off = sc === null ? C : C * (1 - sc / 100);
    return '<svg class="dial" viewBox="0 0 ' + S0 + ' ' + S0 + '" aria-hidden="true">' + DEFS +
      '<circle class="trk" cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke-width="' + W + '"/>' +
      '<circle class="rg" cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="' + colorFor(sc) + '" stroke-width="' + W + '" stroke-linecap="round" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '" data-off="' + off.toFixed(1) + '" transform="rotate(-90 ' + c + ' ' + c + ')"/>' +
      '<text class="num" x="' + c + '" y="' + (big ? 76 : 28) + '">' + (sc === null ? '–' : sc) + '</text>' +
      (big ? '<text class="cap" x="' + c + '" y="95">' + esc(cap.toUpperCase()) + '</text>' : '') + '</svg>';
  }
  function ring(k, label, s, extra, big) {
    var sc = s.score, bd = (big ? [SC.band(sc), extra].filter(Boolean).join(' · ') : extra || SC.band(sc)) || 'No data';
    var open = '<button class="ring ' + (big ? 'big' : 'tile') + (ringSel === k ? ' on' : '') + '" data-ring="' + k + '" aria-label="' + esc(label + ' ' + (sc === null ? 'no score' : sc) + ', ' + bd) + '">';
    if (big) return open + dial(sc, true, label) + '<span class="bd ' + bandCls(sc) + '">' + esc(bd) + '</span></button>';
    return open + dial(sc, false) + '<span class="tx"><span class="lbl">' + label + '</span><span class="bd ' + bandCls(sc) + '">' + esc(bd) + '</span></span>' + CHEV + '</button>';
  }
  function agoShort(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return 'just now'; if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60); if (h < 36) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }
  // The ring's battery, top right of Today: the glyph's fill follows the charge and turns rose under 20%.
  function battPill() {
    if (S.sample) return '<span class="pill">Sample data</span>';
    var r = ringInfo; if (!r || !r.paired) return '';
    var b = r.battery !== undefined && r.battery >= 0 ? Math.min(100, r.battery) : null, low = b !== null && b < 20;
    var line = ringBusy ? 'Syncing…' : ringError ? 'Check ring' : low ? 'Charge soon' : r.lastSync ? 'Synced ' + agoShort(r.lastSync) : 'Not synced yet';
    var c1 = low ? '#EFA8C8' : '#86DCCB', c2 = low ? '#EFA8C8' : '#A8E4F2';
    var svg = b === null ? '' : '<svg viewBox="0 0 40 22" aria-hidden="true"><defs><linearGradient id="gBatt" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient></defs>' +
      '<rect x="1" y="2" width="33" height="18" rx="6.5" fill="rgba(255,255,255,.05)" stroke="rgba(211,239,247,.6)" stroke-width="1.3"/><rect x="36" y="7.5" width="3" height="7" rx="1.5" fill="rgba(211,239,247,.6)"/>' +
      '<rect x="4" y="5" width="' + Math.max(4, 26 * b / 100).toFixed(1) + '" height="12" rx="3.8" fill="url(#gBatt)"/></svg>';
    return '<button class="batt' + (low ? ' low' : '') + '" data-act="ringcard" aria-label="Ring' + (b === null ? '' : ' battery ' + b + ' percent') + ', ' + esc(line) + '">' + svg + '<span><b>' + (b === null ? 'Ring' : b + '%') + '</b><i>' + esc(line) + '</i></span></button>';
  }
  // How a number compares with the average of the 14 days before it (needs at least 5 of them).
  function usual(d, get) {
    var vs = [];
    for (var i = 1; i <= 14; i++) { var p = S.days[SC.addDays(d, -i)], v = p ? get(p) : null; if (v !== null && v !== undefined && isFinite(v)) vs.push(v); }
    return vs.length >= 5 ? vs.reduce(function (a, b) { return a + b; }, 0) / vs.length : null;
  }
  function versus(v, base, step, unit, upGood) {
    if (base === null) return ['', ''];
    var diff = Math.round((v - base) / step) * step;
    if (!diff) return ['Usual for you', ''];
    return [(step < 1 ? Math.abs(diff).toFixed(1) : Math.abs(diff)) + (unit ? ' ' + unit : '') + (diff > 0 ? ' above usual' : ' below usual'), (diff > 0) === upGood ? 'up' : 'dn'];
  }

  /* ---------- Today: "the brief". One read, one next thing, a row of quick starts; the detail is one tap down. ---------- */
  // What is open in the sheet over Today: 'score' (the dial in ringSel), 'body', 'floor' or 'train'.
  var sheet = null, sheetIn = false;
  var UP = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14l5-5 5 5"/></svg>';
  function dayNotes(sc) {
    var notes = [];
    ['readiness', 'sleep', 'activity'].forEach(function (k) { sc[k].notes.forEach(function (n) { if (notes.indexOf(n) < 0) notes.push(n); }); });
    return notes;
  }
  // The headline says where the day stands in plain words. It describes; it does not prescribe training.
  function readHead(s, isToday) {
    if (s === null) return isToday ? 'No ring data yet today' : 'No ring data that day';
    return s >= 85 ? 'Fully recharged' : s >= 70 ? 'In good shape' : s >= 60 ? 'A steady day' : 'Running low';
  }
  function vitals(r, d) {
    var vit = [], low = SC.val(r, 'hrLow');
    if (r.hrv !== undefined) vit.push(['HRV', Math.round(r.hrv), 'ms', versus(r.hrv, usual(d, function (p) { return p.hrv; }), 1, '', true)]);
    if (low !== null) vit.push(['Lowest heart rate', Math.round(low), 'bpm', versus(low, usual(d, function (p) { return SC.val(p, 'hrLow'); }), 1, '', false)]);
    if (r.tempDev !== undefined) vit.push(['Temperature', (r.tempDev > 0 ? '+' : r.tempDev < 0 ? '−' : '') + Math.abs(r.tempDev).toFixed(1), '°C', [Math.abs(r.tempDev) < 0.3 ? 'Normal' : r.tempDev > 0 ? 'Warmer than usual' : 'Cooler than usual', Math.abs(r.tempDev) < 0.3 ? '' : 'dn']]);
    if (r.resp !== undefined) vit.push(['Breathing', r.resp.toFixed(1), 'a minute', versus(r.resp, usual(d, function (p) { return p.resp; }), 0.5, '', false)]);
    return vit;
  }
  function floorState() {
    if (S.sample || !QZ.setupDone(S)) return null;
    var d = HB.today(S), hab = HB.habitsFor(S, d).some(function (x) { return x.done && x.value; }), F = QZ.floor(S, d, hab);
    return F.length ? { F: F, left: F.filter(function (x) { return !x.done; }), gear: QZ.gear(S, d) } : null;
  }
  function trainingNext() {
    var list = PR.overview(S, logDay || today(), HB.settings(S).steps || {});
    if (!list.length) return null;
    var p = list[0].plan;
    return { name: p.sets ? p.exercise + (p.variant ? ' (' + p.variant + ')' : '') : p.activity, word: ACTION_WORD[list[0].action], plan: planText(p), n: list.length };
  }
  function moreLine(act, id, icon, color, title, sub) {
    return '<button class="line" data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : '') + '>' + badge(icon, color, true) + '<span class="k"><b>' + esc(title) + '</b><i>' + esc(sub) + '</i></span>' + CHEV + '</button>';
  }
  // The one next thing: something late, a quiz that is due, a fast log, a habit, a check-in, else the next workout.
  function nextUp() {
    var n = nextAction(), tn = n ? null : trainingNext();
    if (!n && tn) n = { text: tn.name, sub: tn.word + ' · ' + tn.plan, act: 'bquick', id: 'move', btn: 'Start' };
    return !n ? '' : '<div class="nextup"><span class="k"><span class="kicker">Next up</span><b>' + esc(n.text) + '</b><i>' + esc(n.sub) + '</i></span>' +
      '<button class="btn" data-act="' + n.act + '" data-id="' + esc(n.id) + '">' + esc(n.btn) + '</button></div>';
  }
  function quickStarts() {
    var w = S.workout, su = LS.summary(S, today());
    var q = [['breathe', 'wind', 'Breathe', '3 min', ' hot'], ['move', 'lift', 'Workout', w ? 'In progress' : 'Pick one', ''], ['checkin', 'face', 'Check-in', su.checkedIn ? 'Done today' : 'Two sliders', ''], ['food', 'food', 'Food', 'Usuals', '']];
    return '<div class="glass card quick">' + q.map(function (x) { return '<button class="qs' + x[4] + '" data-act="bquick" data-id="' + x[0] + '"><span class="qsb">' + ic(x[1]) + '</span><b>' + x[2] + '</b><i>' + x[3] + '</i></button>'; }).join('') + '</div>';
  }
  function viewToday(days) {
    var r = S.days[cur], sc = scores(cur), i = days.indexOf(cur), isToday = cur === today();
    var t = new Date(cur + 'T12:00:00Z'), hr = new Date().getHours();
    var title = isToday ? (hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') : cur === SC.addDays(today(), -1) ? 'Yesterday' : WD[t.getUTCDay()];
    var h = '<div class="hdr"><h1><span class="sub">' + WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate() + '</span>' + title + '</h1>' + battPill() + gearBtn() + '</div>';
    if (isToday) logDay = logDay || today();

    // The read: readiness as one dial, one sentence, and the one next thing.
    var rd = sc.readiness.score, prev = S.days[days[i - 1]] ? scores(days[i - 1]).readiness.score : null, notes = dayNotes(sc);
    var delta = rd !== null && prev !== null && rd !== prev ? (rd > prev ? 'up ' : 'down ') + Math.abs(rd - prev) + ' on the day before' : '';
    var sub = notes[0] || (rd === null ? 'Sync the ring or import a day to see the read.' : [SC.band(rd) + ' readiness', delta].filter(Boolean).join(', ') + '.');
    h += '<div class="glass card brief"><div class="herotop"><span class="kicker">' + (isToday ? 'Lumen\'s read' : 'That day\'s read') + '</span><span class="step">' +
      '<button class="iconbtn sm" data-act="prev" aria-label="Day before"' + (i <= 0 ? ' disabled' : '') + '>' + ICON.prev + '</button>' +
      '<button class="iconbtn sm" data-act="next" aria-label="Day after"' + (i >= days.length - 1 ? ' disabled' : '') + '>' + ICON.next + '</button></span></div>' +
      '<div class="briefbody"><button class="ring big" data-ring="readiness" aria-label="Readiness ' + (rd === null ? 'no score' : rd) + ', open the detail">' + dial(rd, true, 'Ready') + '</button>' +
      '<div class="brieftx"><b>' + esc(readHead(rd, isToday)) + '</b><i>' + esc(sub) + '</i>' +
      (notes.length > 1 ? '<button class="linkbtn" data-ring="readiness">' + (notes.length - 1) + ' more ' + (notes.length === 2 ? 'note' : 'notes') + '</button>' : '') + '</div></div>';
    if (isToday) h += nextUp();
    h += '</div>';

    // The other scores, small. Each opens its detail in a sheet.
    var vit = vitals(r, cur), minis = '';
    function mini(k, label, extra) { return '<button class="ring mini" data-ring="' + k + '" aria-label="' + esc(label + ' ' + (sc[k].score === null ? 'no score' : sc[k].score)) + '">' + dial(sc[k].score, false) + '<span class="tx"><b>' + label + '</b><i>' + esc(extra || SC.band(sc[k].score) || 'No data') + '</i></span></button>'; }
    minis += mini('sleep', 'Sleep', r.total !== undefined ? SC.hm(r.total) : '');
    minis += mini('activity', 'Activity', r.steps !== undefined ? Math.round(r.steps).toLocaleString('en-US') : r.activeCal !== undefined ? Math.round(r.activeCal) + ' kcal' : '');
    if (vit.length) minis += '<button class="mini" data-act="bsheet" data-id="body" aria-label="Body signals">' + badge('pulse', 'teal', true) + '<span class="tx"><b>Body</b><i>' + esc(vit[0][0] === 'HRV' ? 'HRV ' + vit[0][1] : vit[0][1] + ' ' + vit[0][2]) + '</i></span></button>';
    h += '<div class="minis">' + minis + '</div>';

    // Quick starts: the things worth one tap from here.
    if (isToday) h += quickStarts();

    // Everything else is a row that opens.
    var rows = '';
    if (isToday) {
      var fs = floorState(), tr = trainingNext();
      if (fs) rows += moreLine('bsheet', 'floor', 'check', 'aqua', fs.gear === 'mvd' ? 'Minimum viable day' : fs.gear === 'focus' ? 'Focus day' : 'Daily floor',
        fs.left.length ? fs.left.length + ' of ' + fs.F.length + ' left: ' + fs.left.slice(0, 2).map(function (x) { return x.label.toLowerCase(); }).join(', ') : 'Floor done. That\'s a win.');
      if (tr) rows += moreLine('bsheet', 'train', 'lift', 'violet', 'Next session', tr.name + ' · ' + tr.word + (tr.n > 1 ? ', and ' + (tr.n - 1) + ' more' : ''));
    }
    var es = LS.forDay(S, cur).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo'; }), ls = LS.summary(S, cur);
    rows += moreLine('tolog', '', 'pen', 'peri', isToday ? 'Today\'s log' : 'Log for this day',
      es.length ? es.length + (es.length === 1 ? ' entry' : ' entries') + (ls.kcal !== null ? ' · ' + Math.round(ls.kcal).toLocaleString('en-US') + ' kcal' : '') : 'Nothing logged yet');
    h += '<div class="glass card lines">' + rows + '</div>';
    if (sheet) h += sheetHtml(r, sc, isToday);
    return h;
  }
  function sheetHtml(r, sc, isToday) {
    var names = { readiness: 'Readiness', sleep: 'Sleep', activity: 'Activity' }, h = '', head = '', trend = null;
    if (sheet === 'score') {
      var sel = sc[ringSel], s = sel.score, maker = { readiness: r.makerReadiness, sleep: r.makerSleep, activity: r.makerActivity }[ringSel];
      var extra = ringSel === 'sleep' && r.total !== undefined ? SC.hm(r.total) + ' asleep' : ringSel === 'activity' && r.steps !== undefined ? Math.round(r.steps).toLocaleString('en-US') + ' steps' : '';
      head = '<span class="ring mini flat">' + dial(s, false) + '</span><span class="k"><b>' + names[ringSel] + '</b><i>' + esc([SC.band(s) || 'No data', extra].filter(Boolean).join(' · ')) + '</i></span>';
      (ringSel === 'readiness' ? dayNotes(sc) : sel.notes).slice(0, 4).forEach(function (n) { h += '<div class="note">' + esc(n) + '</div>'; });
      if (ringSel === 'sleep' && r.total !== undefined && (r.deep !== undefined || r.rem !== undefined)) {
        var awake = r.timeInBed !== undefined ? Math.max(0, r.timeInBed - r.total) : 0;
        var light = r.light !== undefined ? r.light : Math.max(0, r.total - (r.deep || 0) - (r.rem || 0));
        var st = [['Deep', r.deep || 0, 'var(--violet)'], ['REM', r.rem || 0, 'var(--peri)'], ['Light', light, 'var(--aqua)'], ['Awake', awake, 'var(--rose)']];
        h += '<div class="stages" role="img" aria-label="Sleep stages">' + st.map(function (x) { return x[1] > 0 ? '<i style="flex:' + Math.round(x[1] / 60) + ';background:' + x[2] + '"></i>' : ''; }).join('') + '</div>' +
          '<div class="stagekey">' + st.map(function (x) { return '<div><b style="color:' + x[2] + '">' + SC.hm(x[1]) + '</b><span>' + x[0] + '</span></div>'; }).join('') + '</div>';
      }
      h += '<div class="parts">';
      sel.parts.forEach(function (p) {
        var w = p.score === null ? 0 : Math.round(p.score);
        h += '<div class="row"><span class="k">' + esc(p.k) + '</span><span class="v">' + esc(p.v) + '</span><span class="bar' + (p.score !== null && p.score < 60 ? ' low' : '') + '"><i style="width:' + w + '%"></i></span></div>';
      });
      h += '</div>';
      if (maker !== undefined && maker !== null) h += '<div class="makerscore">The ring maker\'s own score for this day: ' + esc(Math.round(maker)) + '</div>';
      trend = ringSel === 'readiness' ? ['recovery', 'readiness', 'Readiness trends'] : ringSel === 'sleep' ? ['sleep', 'sleep', 'Sleep trends'] : ['activity', 'steps', 'Activity trends'];
    } else if (sheet === 'body') {
      head = badge('pulse', 'teal') + '<span class="k"><b>Body signals</b><i>' + (isToday ? 'Last night' : 'That night') + ', against your last two weeks</i></span>';
      h += '<div class="stats">' + vitals(r, cur).map(function (v) { return '<div class="stat well"><div class="l">' + esc(v[0]) + '</div><div class="n">' + esc(v[1]) + (v[2] ? ' <small>' + esc(v[2]) + '</small>' : '') + '</div><div class="d ' + v[3][1] + '">' + esc(v[3][0]) + '</div></div>'; }).join('') + '</div>';
      trend = ['recovery', 'hrv', 'Recovery trends'];
    } else if (sheet === 'floor') {
      var fs = floorState();
      if (!fs) return '';
      head = badge('check', 'aqua') + '<span class="k"><b>' + (fs.gear === 'mvd' ? 'Minimum viable day' : fs.gear === 'focus' ? 'Focus day' : 'Daily floor') + '</b><i>' + (fs.left.length ? fs.left.length + ' of ' + fs.F.length + ' left' : 'Floor done. That\'s a win.') + '</i></span>';
      h += '<div class="floor">' + fs.F.map(function (x) { return '<button class="chip' + (x.done ? ' on' : '') + '" data-act="qfloor" data-id="' + x.k + '">' + esc(x.label) + '</button>'; }).join('') + '</div>' +
        '<p class="small muted" style="margin-top:12px">Tap one to do it now.</p>';
    } else if (sheet === 'train') {
      head = badge('lift', 'violet') + '<span class="k"><b>Next session</b><i>One suggestion for each exercise you did lately</i></span>';
      h += trainingCard() + '<button class="btn" data-act="bquick" data-id="move">Start a workout</button>';
    } else return '';
    if (trend) h += '<div class="row2"><button class="btn ghost" data-act="vopen" data-id="' + trend[0] + ':' + trend[1] + '">' + trend[2] + '</button></div>';
    return '<div class="sheetwrap"><button class="dim" data-act="bclose" aria-label="Close"></button><div class="sheet" role="dialog"><div class="grab"></div>' +
      '<div class="shead">' + head + '<button class="iconbtn sm" data-act="bclose" aria-label="Close">' + ic('close') + '</button></div>' + h + '</div></div>';
  }
  function briefAct(a, id) {
    if (a === 'bsheet') { sheet = id; sheetIn = true; haptic(); render(); return true; }
    if (a === 'bclose') { sheet = null; render(); return true; }
    if (a === 'bquick') {
      sheet = null;
      if (id === 'breathe') return qAct('qbreathe', 'slow');
      logDay = today(); logType = logEdit = null; wHide = false; go('log');
      return flowAct('fopen', id === 'food' ? 'food' : id === 'checkin' ? 'checkin' : 'move');
    }
    return false;
  }

  function segRange() {
    return '<div class="seg">' + [7, 30, 90].map(function (n) { return '<button data-range="' + n + '"' + (n === range ? ' class="on"' : '') + '>' + n + ' days</button>'; }).join('') +
      '<button data-range="month"' + (range === 'month' ? ' class="on"' : '') + '>Month</button></div>';
  }
  // The monthly look-back: one month against the one before, plain numbers, no advice.
  function viewMonth() {
    var t = today(), mon = monSel || LB.defaultMonth(t);
    var R = LB.month(S, mon, t, { sleep: function (d) { return scores(d).sleep.score; }, readiness: function (d) { return scores(d).readiness.score; } });
    var h = '<div class="hdr"><h1><span class="sub">' + (S.sample ? 'Sample data · ' : '') + esc(R.name + (R.soFar ? ' so far' : '') + ' against ' + R.prevName) + '</span>' + esc(R.name) + ' look-back</h1></div>';
    h += segRange();
    h += '<div class="row2 monnav"><button class="btn ghost" data-act="xmon" data-id="-1">' + esc(LB.name(LB.shift(mon, -1))) + '</button>' +
      (mon < t.slice(0, 7) ? '<button class="btn ghost" data-act="xmon" data-id="1">' + esc(LB.name(LB.shift(mon, 1))) + '</button>' : '') + '</div>';
    if (!R.rows.length) return h + '<div class="glass card"><p class="muted">Not enough data in ' + esc(R.name) + ' yet. Each number needs at least ' + LB.MIN_DAYS + ' days.</p></div>';
    h += '<div class="glass card"><h2>What changed</h2>' + (R.lines.length ? '<ul class="monlines">' + R.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '<p class="muted">Much like ' + esc(R.prevName) + '.</p>') +
      (R.best ? '<p class="small muted">Best night: ' + esc(nice(R.best.d, true)) + ', sleep score ' + Math.round(R.best.v) + '.</p>' : '') + '</div>';
    h += '<div class="glass card">';
    R.rows.forEach(function (r) {
      h += '<div class="row monrow"><span class="k">' + esc(r.label) + (r.change ? '<i class="mch ' + r.tone + '">' + esc(r.change) + '</i>' : '') + '</span><span class="v"><b>' + esc(r.now) + '</b>' +
        (r.before !== null ? '<i>' + esc(R.prevName.slice(0, 3)) + ' ' + esc(r.before) + '</i>' : '<i>' + esc(R.prevName.slice(0, 3)) + ' –</i>') + '</span></div>';
    });
    h += '</div><p class="small muted" style="margin:4px 4px 0">Ring data on ' + R.ringDays + ' of ' + R.days + ' days. Workouts and drinks are per week, so a short month compares fairly. Numbers only, not medical advice.</p>';
    return h;
  }
  /* ---------- Trends: a summary first, then one area, then one measure at a time ---------- */
  // tv: null (overview), { area, m } (one area, one measure charted) or { moves: true }. tvPick: the day picked on the chart.
  var tv = null, tvPick = null, tvFind = null, sumC = {}, habC = {};
  function sumOf(d) { return sumC[d] || (sumC[d] = LS.summary(S, d)); }
  function ringV(k, scale) { return function (d) { var r = S.days[d]; return r && r[k] !== undefined && r[k] !== null ? r[k] / (scale || 1) : null; }; }
  function bedMins(d) {
    var m = /T(\d\d):(\d\d)/.exec((S.days[d] || {}).bedStart || ''); if (!m) return null;
    var t = +m[1] * 60 + +m[2]; return t < 720 ? t + 1440 : t; // after midnight counts as late, not early
  }
  function clockMin(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return clock(pad(Math.floor(m / 60)) + ':' + pad(m % 60)); }
  function habitPct(d) {
    if (habC[d] !== undefined) return habC[d];
    return (habC[d] = habitPct0(d));
  }
  function habitPct0(d) {
    try {
      var L = HB.habitsFor(S, d).filter(function (x) { return x.scheduled && !x.excused && !x.skipped && !x.h.avoid; });
      return L.length ? 100 * L.filter(function (x) { return x.done; }).length / L.length : null;
    } catch (e) { return null; }
  }
  function hrs(v) { return SC.hm(v * 3600); }
  function minDiff(x) { return Math.round(Math.abs(x) * 60) + ' min'; }
  function rnd(v) { return String(Math.round(v)); }
  function thousands(v) { return Math.round(v).toLocaleString('en-US'); }
  /* One measure: how to read a day (null when there is nothing), how to show it, which way is better (1 up, -1 down,
     0 neither), and when a change is too small to call. say: how it reads in a sentence; pl: it takes "are". */
  var TM = {
    total: { name: 'Time asleep', say: 'time asleep', unit: 'a night', get: ringV('total', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 10) / 10 + ' h'; }, better: 1, diff: minDiff, small: 0.08, bar: true, hi: 'Longest', lo: 'Shortest' },
    sleep: { name: 'Sleep score', say: 'sleep score', unit: 'score', get: function (d) { return S.days[d] ? scores(d).sleep.score : null; }, fmt: rnd, better: 1, pts: true, small: 1.5 },
    deep: { name: 'Deep sleep', say: 'deep sleep', unit: 'a night', get: ringV('deep', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 60) + ' m'; }, better: 1, diff: minDiff, small: 0.05, bar: true, hi: 'Most', lo: 'Least' },
    rem: { name: 'REM sleep', say: 'REM sleep', unit: 'a night', get: ringV('rem', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 60) + ' m'; }, better: 1, diff: minDiff, small: 0.05, bar: true, hi: 'Most', lo: 'Least' },
    bed: { name: 'Bedtime', say: 'bedtime', unit: 'usual', get: bedMins, fmt: clockMin, better: 0, median: true, diff: function (x) { return Math.round(Math.abs(x)) + ' min ' + (x > 0 ? 'later' : 'earlier'); }, small: 10, hi: 'Latest', lo: 'Earliest' },
    hrv: { name: 'HRV', say: 'HRV', unit: 'ms', tu: 'ms HRV', get: ringV('hrv'), fmt: rnd, better: 1, pts: true, ptsUnit: ' ms', small: 1.5, band: true },
    readiness: { name: 'Readiness', say: 'readiness', unit: 'score', get: function (d) { return S.days[d] ? scores(d).readiness.score : null; }, fmt: rnd, better: 1, pts: true, small: 1.5 },
    hrLow: { name: 'Lowest heart rate', say: 'lowest heart rate', unit: 'bpm', get: function (d) { return S.days[d] ? SC.val(S.days[d], 'hrLow') : null; }, fmt: rnd, better: -1, pts: true, ptsUnit: ' bpm', small: 1, band: true },
    steps: { name: 'Steps', say: 'steps', pl: true, unit: 'a day', tu: 'steps', get: ringV('steps'), fmt: thousands, ax: function (v) { return v >= 1000 ? Math.round(v / 100) / 10 + 'k' : rnd(v); }, better: 1, bar: true, hi: 'Most', lo: 'Fewest' },
    activeCal: { name: 'Active calories', say: 'active calories', pl: true, unit: 'kcal a day', tu: 'kcal', get: ringV('activeCal'), fmt: thousands, better: 1, bar: true, hi: 'Most', lo: 'Fewest' },
    exMin: { name: 'Workout minutes', say: 'workout minutes', pl: true, unit: 'min on workout days', tu: 'min', get: function (d) { return sumOf(d).workoutMin || null; }, fmt: rnd, better: 1, bar: true, hi: 'Longest', lo: 'Shortest' },
    tempDev: { name: 'Temperature', say: 'temperature', unit: '°C from usual', tu: '°C', get: ringV('tempDev'), fmt: function (v) { return (v > 0.04 ? '+' : v < -0.04 ? '−' : '') + Math.abs(v).toFixed(1); }, better: 0, pts: true, dec: 1, ptsUnit: ' °C', small: 0.15, zero: true, hi: 'Warmest', lo: 'Coolest' },
    resp: { name: 'Breathing', say: 'breathing rate', unit: 'a minute', get: ringV('resp'), fmt: function (v) { return v.toFixed(1); }, better: 0, pts: true, dec: 1, small: 0.3, band: true },
    weight: { name: 'Weight', say: 'weight', unit: '', get: function (d) { return sumOf(d).weightKg; }, fmt: function (v) { return toShow({ unit: 'kg' }, v) + ' ' + LS.shownUnit('kg', S.units); }, better: 0, small: 0.3, pts: true, dec: 1, ptsUnit: ' kg' },
    habits: { name: 'Habits done', say: 'habits done', pl: true, unit: 'of those due', tu: 'done', get: habitPct, fmt: function (v) { return Math.round(v) + '%'; }, better: 1, pts: true, ptsUnit: ' points', small: 3, bar: true, hi: 'Best', lo: 'Lowest' },
    energy: { name: 'Energy', say: 'energy at check-in', unit: 'of 5', tu: 'of 5 energy', get: function (d) { return sumOf(d).energy; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 1, pts: true, dec: 1, small: 0.25 },
    stress: { name: 'Stress', say: 'stress at check-in', unit: 'of 5', get: function (d) { return sumOf(d).stress; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: -1, pts: true, dec: 1, small: 0.25 },
    kcal: { name: 'Calories', say: 'calories eaten', pl: true, unit: 'kcal on logged days', tu: 'kcal', get: function (d) { return sumOf(d).foods ? sumOf(d).kcal : null; }, fmt: thousands, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    protein: { name: 'Protein', say: 'protein', unit: 'g on logged days', tu: 'g protein', get: function (d) { return sumOf(d).foods && sumOf(d).protein !== null ? sumOf(d).protein : null; }, fmt: rnd, better: 1, bar: true, hi: 'Most', lo: 'Least' },
    water: { name: 'Water', say: 'water', unit: '', get: function (d) { return sumOf(d).waterMl || null; }, fmt: function (v) { return toShow({ unit: 'ml' }, v) + ' ' + LS.shownUnit('ml', S.units); }, better: 1, bar: true, hi: 'Most', lo: 'Least' },
    caffeine: { name: 'Caffeine', say: 'caffeine', unit: 'mg on days with any', tu: 'mg', get: function (d) { return sumOf(d).caffeineMg || null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' }
  };
  var AREAS = [
    ['sleep', 'Sleep', 'moon', 'peri', ['total', 'sleep', 'deep', 'rem', 'bed']],
    ['recovery', 'Recovery', 'heart', 'teal', ['hrv', 'readiness', 'hrLow']],
    ['activity', 'Activity', 'walk', 'violet', ['steps', 'activeCal', 'exMin']],
    ['body', 'Body', 'temp', 'rose', ['tempDev', 'resp', 'weight']],
    ['habits', 'Habits and mood', 'check', 'aqua', ['habits', 'energy', 'stress']],
    ['food', 'Food', 'food', 'teal', ['kcal', 'protein', 'water', 'caffeine']]
  ];
  var MIN_T = 3; // a measure needs this many days in a period before it is shown or compared
  function areaOf(k) { for (var i = 0; i < AREAS.length; i++) if (AREAS[i][0] === k) return AREAS[i]; return null; }
  function spanDays(end, n) { var out = []; for (var i = n - 1; i >= 0; i--) out.push(SC.addDays(end, -i)); return out; }
  function medianOf(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  // One measure over a list of days: the days that have it, and their average (the median for bedtime).
  function tstat(k, list) {
    var m = TM[k], pts = [];
    list.forEach(function (d, i) { var v = m.get(d); if (v !== null && v !== undefined && isFinite(v)) pts.push({ d: d, i: i, v: +v }); });
    var vals = pts.map(function (p) { return p.v; });
    return { k: k, pts: pts, n: pts.length, avg: !pts.length ? null : m.median ? medianOf(vals) : vals.reduce(function (a, b) { return a + b; }, 0) / vals.length };
  }
  // This period against the one before: null when either is too thin to say.
  function tchange(k, a, b) {
    var m = TM[k];
    if (a.n < MIN_T || b.n < MIN_T) return null;
    var x = a.avg - b.avg, rel = b.avg ? Math.abs(x / b.avg) : 0;
    if (m.small !== undefined ? Math.abs(x) < m.small : rel < 0.03) return { steady: true, tone: 'flat', text: 'Steady', size: 0 };
    var text = m.diff ? m.diff(x) : m.pts ? (m.dec ? Math.abs(x).toFixed(m.dec) : Math.round(Math.abs(x))) + (m.ptsUnit || '') : Math.round(rel * 100) + '%';
    return { up: x > 0, tone: !m.better ? 'flat' : (x > 0) === (m.better > 0) ? 'up' : 'dn', text: text, size: m.small !== undefined ? Math.abs(x) / m.small / 10 : rel };
  }
  function deltaChip(c) {
    if (!c) return '';
    return '<span class="delta ' + c.tone + '">' + (c.steady ? '' : ic(c.up ? 'arrowup' : 'arrowdn')) + esc(c.text) + '</span>';
  }
  function sparkline(pts, n, color) {
    if (pts.length < 2) return '';
    // Smoothed over five days and thinned, so the shape reads at thumbnail size.
    var sm = pts.map(function (p, i) { var a = pts.slice(Math.max(0, i - 2), i + 3); return { i: p.i, v: a.reduce(function (x, y) { return x + y.v; }, 0) / a.length }; });
    if (sm.length > 24) sm = sm.filter(function (p, i) { return i % Math.ceil(sm.length / 24) === 0 || i === sm.length - 1; });
    var lo = Math.min.apply(null, sm.map(function (p) { return p.v; })), hi = Math.max.apply(null, sm.map(function (p) { return p.v; })), W = 64, H = 24;
    function x(i) { return 3 + (W - 6) * i / Math.max(n - 1, 1); }
    function y(v) { return hi - lo < 1e-9 ? H / 2 : 3 + (H - 6) * (1 - (v - lo) / (hi - lo)); }
    var last = sm[sm.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><path d="' + sm.map(function (p, j) { return (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1); }).join('') +
      '" fill="none" stroke="var(--' + color + ')" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + x(last.i).toFixed(1) + '" cy="' + y(last.v).toFixed(1) + '" r="2.6" fill="var(--' + color + ')"/></svg>';
  }
  function seg3() { return '<div class="seg">' + [7, 30, 90].map(function (n) { return '<button data-range="' + n + '"' + (n === range ? ' class="on"' : '') + '>' + n + ' days</button>'; }).join('') + '</div>'; }
  function insightsRead() {
    if (S.sample) return [];
    return IN.compare(S, {
      sleep: function (d) { return S.days[d] ? scores(d).sleep.score : null; },
      hrv: function (d) { return S.days[d] && S.days[d].hrv !== undefined ? S.days[d].hrv : null; } }, today(), 90);
  }
  function clock12(t) { return String(t).replace(/\b(\d\d:\d\d)\b/g, function (x) { return clock(x); }); }
  function findParts(r) { var p = r.question.split(': '); return { title: p[0], sub: p[1] ? cap(p[1]) : '' }; }
  function findDiff(r) {
    var base = Math.abs(r.groups[1].mean) || 1, flat = Math.abs(r.diff) / base < 0.02;
    return { flat: flat, text: flat ? 'About the same' : (r.diff > 0 ? '+' : '−') + (Math.round(Math.abs(r.diff) * 10) / 10) + r.unit, cls: flat ? 'muted' : r.diff > 0 ? 'ok' : 'bad' };
  }

  function viewTrends(days) {
    if (range === 'month' && !tv) return viewMonth();
    if (range === 'month') range = 30;
    sumC = {}; habC = {};
    var end = days[days.length - 1], list = spanDays(end, range), before = spanDays(SC.addDays(end, -range), range);
    if (tv && tv.moves) return viewMoves();
    if (tv && tv.area) return viewArea(list, before);
    var h = '<div class="hdr"><h1><span class="sub">' + (S.sample ? 'Sample data · ' : '') + esc(nice(list[0], true)) + ' to ' + esc(nice(end, true)) + '</span>Trends</h1></div>';
    h += segRange();
    // Each area leads with its first measure that has enough days.
    var tiles = '', moved = [];
    AREAS.forEach(function (A) {
      var lead = null;
      A[4].forEach(function (k) {
        var a = tstat(k, list); if (a.n < MIN_T) return;
        var c = tchange(k, a, tstat(k, before));
        if (!lead) lead = { k: k, a: a, c: c };
        if (c && !c.steady && c.tone !== 'flat') moved.push({ k: k, c: c });
      });
      if (!lead) return;
      var m = TM[lead.k];
      tiles += '<button class="area" data-act="vopen" data-id="' + A[0] + ':' + lead.k + '"><span class="atop">' + badge(A[2], A[3], true) + '<b>' + (A[0] === 'habits' ? (lead.k === 'habits' ? 'Habits' : 'Mood') : A[1]) + '</b>' + CHEV + '</span>' +
        '<span class="aval">' + esc(m.fmt(lead.a.avg)) + (m.tu || m.unit ? ' <small>' + esc(m.tu || m.unit) + '</small>' : '') + '</span>' +
        '<span class="abot">' + (deltaChip(lead.c) || '<span class="delta flat">' + lead.a.n + (lead.a.n === 1 ? ' day' : ' days') + '</span>') + sparkline(lead.a.pts, list.length, A[3]) + '</span></button>';
    });
    // The short version: the clearest gains and the clearest slip, against the same number of days before.
    var ups = moved.filter(function (x) { return x.c.tone === 'up'; }).sort(function (a, b) { return b.c.size - a.c.size; }).slice(0, 2);
    var dns = moved.filter(function (x) { return x.c.tone === 'dn'; }).sort(function (a, b) { return b.c.size - a.c.size; }).slice(0, 1);
    function say(x, first) { var m = TM[x.k], w = first ? cap(m.say) : m.say; return w + ' ' + (m.pl ? 'are' : 'is') + ' <b class="' + (x.c.tone === 'up' ? 'ok' : 'bad') + '">' + (x.c.up ? 'up ' : 'down ') + esc(x.c.text) + '</b>'; }
    var txt;
    if (!tiles) txt = 'Nothing to chart in these ' + range + ' days yet.';
    else if (!moved.length && !before.some(function (d) { return S.days[d]; })) txt = 'These are your averages for the last ' + range + ' days. Once there are ' + range + ' days before them too, Lumen says here what changed.';
    else if (!ups.length && !dns.length) txt = 'Much like the ' + range + ' days before. Nothing moved more than a little.';
    else txt = 'Against the ' + range + ' days before: ' + (ups.length ? ups.map(function (x, j) { return say(x, false); }).join(' and ') + '. ' : '') + (dns.length ? say(dns[0], true) + '.' : '');
    h += '<div class="glass card short"><div class="kicker aq">' + ic('spark') + 'The short version</div><p>' + txt + '</p></div>';
    if (tiles) h += '<div class="areas">' + tiles + '</div>';
    var R = insightsRead();
    if (R.length) {
      var clear = R.filter(function (r) { return !r.suppressed; }), top = clear.filter(function (r) { return !findDiff(r).flat; })[0];
      h += '<button class="glass card moves" data-act="vmoves"><span class="k"><span class="kicker">What moves your numbers</span>' +
        (top ? '<b>' + esc(findParts(top).title) + ': <span class="' + findDiff(top).cls + '">' + esc(findDiff(top).text) + '</span></b>' : '<b>' + (clear.length ? clear.length + ' compared so far' : 'Still gathering days') + '</b>') +
        '</span><i>' + (clear.length > 1 ? (clear.length - 1) + ' more' : R.length - clear.length ? (R.length - clear.length) + ' gathering' : '') + '</i>' + CHEV + '</button>';
    }
    return h;
  }

  // One measure drawn large: bars for amounts, a line for levels, the usual range as a band, and a day you can pick.
  function tchart(k, a, list, color) {
    var m = TM[k], vals = a.pts.map(function (p) { return p.v; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), ax = m.ax || m.fmt;
    if (m.zero) { lo = Math.min(lo, -0.5); hi = Math.max(hi, 0.5); }
    if (m.bar) lo = Math.min(lo, hi * 0.5);
    if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    var pad0 = (hi - lo) * 0.12; hi += pad0; if (!m.bar) lo -= pad0;
    var W = 328, H = 170, PW = W - 44, n = Math.max(list.length - 1, 1), bw = Math.max(2, PW / list.length - (list.length > 40 ? 1 : 2.4));
    function x(i) { return m.bar ? PW * (i + 0.5) / list.length : 5 + (PW - 10) * i / n; }
    function y(v) { return 8 + (H - 34) * (1 - (v - lo) / (hi - lo)); }
    var svg = '<svg class="tchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.name) + ' over ' + list.length + ' days">' + DEFS;
    [0.1, 0.5, 0.9].forEach(function (f) { var g = lo + (hi - lo) * f; svg += '<line x1="0" x2="' + PW + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="rgba(211,239,247,.09)"/><text class="ax" x="' + W + '" y="' + (y(g) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(ax(g)) + '</text>'; });
    if (m.band && a.n >= 7) {
      var sd = Math.sqrt(vals.reduce(function (s, v) { return s + (v - a.avg) * (v - a.avg); }, 0) / (a.n - 1));
      svg += '<rect x="0" y="' + y(a.avg + sd).toFixed(1) + '" width="' + PW + '" height="' + Math.max(1, y(a.avg - sd) - y(a.avg + sd)).toFixed(1) + '" fill="rgba(134,220,203,.12)" rx="5"/>';
    }
    if (m.zero) svg += '<line x1="0" x2="' + PW + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="rgba(211,239,247,.22)" stroke-dasharray="3 4"/>';
    var pk = null; a.pts.forEach(function (p) { if (p.d === tvPick) pk = p; });
    if (pk) svg += '<line x1="' + x(pk.i).toFixed(1) + '" x2="' + x(pk.i).toFixed(1) + '" y1="4" y2="' + (H - 24) + '" stroke="rgba(211,239,247,.45)" stroke-dasharray="2 4"/>';
    if (m.bar) a.pts.forEach(function (p) { svg += '<rect x="' + (x(p.i) - bw / 2).toFixed(1) + '" y="' + y(p.v).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, y(lo) - y(p.v)).toFixed(1) + '" rx="' + Math.min(3, bw / 2).toFixed(1) + '" fill="' + (p === pk ? 'var(--aqua)' : 'var(--' + color + ')') + '" opacity="' + (p === pk || !pk ? '.9' : '.5') + '"/>'; });
    else {
      svg += '<path d="' + a.pts.map(function (p, j) { return (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1); }).join('') + '" fill="none" stroke="url(#gGood)" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>';
      if (list.length <= 31) a.pts.forEach(function (p) { if (p !== pk) svg += '<circle cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="2.2" fill="#D3EFF7"/>'; });
      if (pk) svg += '<circle cx="' + x(pk.i).toFixed(1) + '" cy="' + y(pk.v).toFixed(1) + '" r="9" fill="rgba(168,228,242,.22)"/><circle cx="' + x(pk.i).toFixed(1) + '" cy="' + y(pk.v).toFixed(1) + '" r="5" fill="#A8E4F2" stroke="#0F1626" stroke-width="2"/>';
    }
    svg += '<text class="ax" x="0" y="' + (H - 4) + '">' + esc(nice(list[0], true)) + '</text><text class="ax" x="' + PW + '" y="' + (H - 4) + '" text-anchor="end">' + esc(nice(list[list.length - 1], true)) + '</text>';
    if (pk && pk.i > list.length * 0.18 && pk.i < list.length * 0.8) svg += '<text class="ax on" x="' + x(pk.i).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(nice(pk.d, true)) + '</text>';
    // One invisible column per day takes the touch.
    var cw = PW / list.length;
    a.pts.forEach(function (p) { svg += '<rect class="hit" data-act="vpick" data-id="' + p.d + '" x="' + (m.bar ? cw * p.i : x(p.i) - cw / 2).toFixed(1) + '" y="0" width="' + cw.toFixed(1) + '" height="' + (H - 20) + '" fill="transparent"/>'; });
    return svg + '</svg>';
  }
  var WDN = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  function byWeekday(a) {
    var g = [[], [], [], [], [], [], []];
    a.pts.forEach(function (p) { g[new Date(p.d + 'T12:00:00Z').getUTCDay()].push(p.v); });
    return g.map(function (v, i) { return { i: i, n: v.length, avg: v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : null }; });
  }
  function viewArea(list, before) {
    var A = areaOf(tv.area) || AREAS[0], have = A[4].filter(function (k) { return tstat(k, list).n >= MIN_T; });
    var h = '<div class="fhdr"><button class="iconbtn" data-act="vback" aria-label="Back to Trends">' + ic('back') + '</button><h2>' + A[1] + '</h2></div>' + seg3();
    if (!have.length) return h + '<div class="glass card"><p class="muted">Not enough days in this range yet. Each measure needs at least ' + MIN_T + '.</p></div>';
    var k = have.indexOf(tv.m) >= 0 ? tv.m : have[0], m = TM[k], a = tstat(k, list), c = tchange(k, a, tstat(k, before));
    h += '<div class="thead"><div class="tbig">' + esc(m.fmt(a.avg)) + (m.unit ? ' <small>' + esc(m.unit) + '</small>' : '') + '</div>' +
      '<div class="tsub">' + (c ? deltaChip(c) + '<span>against the ' + range + ' days before</span>' : '<span>' + a.n + ' of ' + list.length + ' days have this. Not enough before them to compare yet.</span>') + '</div></div>';
    if (have.length > 1) h += '<div class="chips mchips">' + have.map(function (x) { return '<button class="chip' + (x === k ? ' on' : '') + '" data-act="vmeasure" data-id="' + x + '">' + esc(TM[x].name) + '</button>'; }).join('') + '</div>';
    var sd = a.n >= 7 ? Math.sqrt(a.pts.reduce(function (s, p) { return s + (p.v - a.avg) * (p.v - a.avg); }, 0) / (a.n - 1)) : null;
    h += '<div class="glass card tcard">' + tchart(k, a, list, A[3]) + '<p class="small muted">' + (m.band && sd !== null ? 'The band is your usual range for these days, ' + esc(m.fmt(a.avg - sd)) + ' to ' + esc(m.fmt(a.avg + sd)) + (m.unit && m.unit.length < 4 ? ' ' + m.unit : '') + '. ' : '') + 'Touch the chart to pick a day.</p></div>';

    // The picked day: its number, what was logged, and a way into that day.
    var pk = null; a.pts.forEach(function (p) { if (p.d === tvPick) pk = p; });
    if (pk) {
      var off = sd !== null && m.band ? (pk.v > a.avg + sd ? 'above your usual range' : pk.v < a.avg - sd ? 'below your usual range' : 'in your usual range') : pk.v > a.avg ? 'above this period\'s average' : pk.v < a.avg ? 'below this period\'s average' : 'right on the average';
      var es = LS.forDay(S, pk.d).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo'; }), t = new Date(pk.d + 'T12:00:00Z');
      h += '<div class="glass card pick"><div class="between"><span class="k"><span class="kicker">' + WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate() + '</span><b class="pv">' + esc(m.fmt(pk.v)) + (m.unit && m.unit.length < 4 ? ' <small>' + esc(m.unit) + '</small>' : '') + '</b><i>' + esc(cap(off)) + '</i></span>' +
        '<button class="chip aq" data-act="vday" data-id="' + pk.d + '">Open day' + ic('chev') + '</button></div>' +
        (es.length ? '<div class="small muted" style="margin:12px 0 8px">Logged that day</div><div class="chips">' + es.slice(0, 5).map(function (e) { return '<span class="chip still">' + esc(fmtEntry(e).name) + ' <i>' + esc(clock(e.at.slice(11))) + '</i></span>'; }).join('') + (es.length > 5 ? '<span class="chip still">' + (es.length - 5) + ' more</span>' : '') + '</div>'
          : '<p class="small muted" style="margin-top:10px">Nothing was logged that day.</p>') + '</div>';
    }

    // Worth a look: the ends of the range and any weekday pattern. Each line picks its day on the chart.
    var top = a.pts.slice().sort(function (p, q) { return q.v - p.v; }), W = byWeekday(a), full = W.filter(function (w) { return w.n >= 2; });
    var looks = '<button class="line" data-act="vpick" data-id="' + top[0].d + '"><span class="ldot ok"></span><span class="k"><b>' + (m.hi || 'Highest') + ': ' + esc(m.fmt(top[0].v)) + '</b><i>' + esc(nice(top[0].d)) + '</i></span>' + CHEV + '</button>';
    if (a.n > 1) looks += '<button class="line" data-act="vpick" data-id="' + top[top.length - 1].d + '"><span class="ldot bad"></span><span class="k"><b>' + (m.lo || 'Lowest') + ': ' + esc(m.fmt(top[top.length - 1].v)) + '</b><i>' + esc(nice(top[top.length - 1].d)) + '</i></span>' + CHEV + '</button>';
    if (m.band && sd !== null) { var inb = a.pts.filter(function (p) { return Math.abs(p.v - a.avg) <= sd; }).length; looks += '<div class="line"><span class="ldot"></span><span class="k"><b>' + inb + ' of ' + a.n + ' days in your usual range</b><i>The range is the middle of this period</i></span></div>'; }
    if (a.n >= 14 && full.length >= 5) {
      var ws = full.slice().sort(function (p, q) { return q.avg - p.avg; }), gap = ws[0].avg - ws[ws.length - 1].avg;
      if (m.small !== undefined ? gap > m.small * 2 : gap / (Math.abs(a.avg) || 1) > 0.08)
        looks += '<div class="line"><span class="ldot peri"></span><span class="k"><b>' + (m.hi || 'Highest') + ' on ' + WDN[ws[0].i] + ', ' + (m.lo || 'lowest').toLowerCase() + ' on ' + WDN[ws[ws.length - 1].i] + '</b><i>' + esc(m.fmt(ws[0].avg)) + ' against ' + esc(m.fmt(ws[ws.length - 1].avg)) + '</i></span></div>';
    }
    h += '<div class="glass card lines"><div class="kicker" style="margin:0 0 6px">Worth a look</div>' + looks + '</div>';
    if (a.n >= 7 && full.length >= 4) {
      var wl = Math.min.apply(null, full.map(function (w) { return w.avg; })), wh = Math.max.apply(null, full.map(function (w) { return w.avg; }));
      h += '<div class="glass card"><details class="more wk"><summary>By day of the week</summary><div class="wkbars">' + [1, 2, 3, 4, 5, 6, 0].map(function (i) {
        var w = W[i], f = w.avg === null ? 0 : wh - wl < 1e-9 ? 0.7 : 0.25 + 0.75 * (w.avg - wl) / (wh - wl);
        return '<div><span class="wv">' + (w.avg === null ? '–' : esc((m.ax || m.fmt)(w.avg))) + '</span><i style="height:' + Math.round(f * 56) + 'px;background:var(--' + A[3] + ')"></i><span>' + WDN[i].slice(0, 3) + '</span></div>'; }).join('') + '</div></details></div>';
    }
    return h;
  }

  // What moves your numbers: one line a finding, opened to see the two sides. The wording stays careful on purpose.
  function viewMoves() {
    var R = insightsRead(), clear = R.filter(function (r) { return !r.suppressed; }), thin = R.filter(function (r) { return r.suppressed; });
    var h = '<div class="fhdr"><button class="iconbtn" data-act="vback" aria-label="Back to Trends">' + ic('back') + '</button><h2>What moves your numbers</h2></div>' +
      '<p class="small muted" style="margin:0 4px 12px">Last 90 days. Only days where both things were logged count; a day with nothing logged is left out, not counted as "no". A difference here is a pattern to test, not proof.</p>';
    if (!R.length) return h + '<div class="glass card"><p class="muted">Nothing to compare yet. Log meals, caffeine or check-ins for a few weeks and Lumen lines them up against your nights.</p></div>';
    function dots(r) { var n = Math.min(r.groups[0].n, r.groups[1].n), f = n >= IN.MIN_N * 3 ? 3 : n >= IN.MIN_N * 2 ? 2 : 1; return '<span class="conf" aria-label="' + f + ' of 3 for how many days this rests on">' + [1, 2, 3].map(function (i) { return '<i' + (i <= f ? ' class="f"' : '') + '></i>'; }).join('') + '</span>'; }
    if (clear.length) {
      h += '<div class="glass card lines"><div class="between"><span class="kicker" style="margin:0">Compared so far</span><span class="small muted confkey"><span class="conf"><i class="f"></i><i class="f"></i><i class="f"></i></span> more days behind it</span></div>';
      clear.forEach(function (r) {
        var p = findParts(r), d = findDiff(r), open = tvFind === r.id, mx = Math.max(Math.abs(r.groups[0].mean), Math.abs(r.groups[1].mean)) || 1;
        h += '<button class="line find" data-act="vfind" data-id="' + r.id + '"><span class="k"><b>' + esc(p.title) + '</b><i>' + esc(p.sub) + '</i></span><span class="eff"><b class="' + d.cls + '">' + esc(d.text) + '</b>' + dots(r) + '</span>' + (open ? UP : ic('down', 'chevd')) + '</button>';
        if (open) h += '<div class="findbody">' + r.groups.map(function (g, i) {
          return '<div class="cmp"><div class="between"><span>' + esc(clock12(g.label)) + ' <i class="muted">· ' + g.n + ' days</i></span><b>' + esc(Math.round(g.mean * 10) / 10 + r.unit) + '</b></div><div class="cbar"><i style="width:' + Math.max(4, Math.round(100 * Math.abs(g.mean) / mx)) + '%;background:' + (i ? 'rgba(191,210,255,.55)' : 'var(--teal)') + '"></i></div></div>'; }).join('') +
          '<p class="small muted">' + esc(r.used + ' of ' + r.logged + ' logged days had a result to compare. ' + r.note) + '</p></div>';
      });
      h += '</div>';
    }
    if (thin.length) {
      h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Still gathering</div>';
      thin.forEach(function (r) {
        var n = Math.min(r.groups[0].n, r.groups[1].n), p = findParts(r);
        h += '<div class="gather"><div class="between"><b>' + esc(p.title) + '</b><span class="small muted">' + n + ' of ' + IN.MIN_N + ' days on the thinner side</span></div><div class="cbar thin"><i style="width:' + Math.round(100 * n / IN.MIN_N) + '%"></i></div><i>' + esc(p.sub) + '</i></div>';
      });
      h += '</div>';
    }
    return h;
  }
  function trendAct(a, id) {
    if (a === 'vopen') { var p = String(id).split(':'); sheet = null; if (tab !== 'trends') go('trends'); if (range === 'month') range = 30; tv = { area: p[0], m: p[1] }; tvPick = null; haptic(); render(true); return true; }
    if (a === 'vmoves') { tv = { moves: true }; tvFind = null; haptic(); render(true); return true; }
    if (a === 'vback') { tv = null; tvPick = null; haptic(); render(true); return true; }
    if (a === 'vmeasure') { tv.m = id; tvPick = null; haptic(); render(); return true; }
    if (a === 'vpick') { tvPick = tvPick === id ? null : id; haptic(); render(); return true; }
    if (a === 'vfind') { tvFind = tvFind === id ? null : id; haptic(); render(); return true; }
    if (a === 'vday') { if (S.days[id]) { cur = id; go('today'); } else openLogDay(id); return true; }
    return false;
  }

  // The wind-down nudge: times from the person's own nights.
  function windCard() {
    var w = QZ.windDown(S, today()), W = QZ.profile(S).wind || {}, on = W.on !== false;
    var h = '<div class="glass card" id="wind"><h2>Wind-down nudge</h2>';
    h += toggle('xwind', on, 'A nudge each evening to start winding down', 'Tapping it opens a 4-7-8 breathing session.');
    if (!w.fromRing && !QZ.setupDone(S)) return h + '<p class="small muted">Lumen times it from your nights once it has 5 nights of ring data, or from the bedtime you give in setup.</p></div>';
    if (on) {
      h += '<p class="small">At <b>' + esc(QZ.clock12(w.at)) + '</b>, for bed by ' + esc(QZ.clock12(w.target)) + '.</p>';
      h += '<details class="more"><summary>How it\'s timed</summary><p class="small muted">' + (w.fromRing ? 'From your last ' + w.nights + ' nights: you usually fall asleep around ' + QZ.clock12(w.bed) + ' and wake around ' + QZ.clock12(w.wake) + '. Your good nights run about ' + QZ.hmLen(w.need) + '.'
        : 'From the times in setup, until Lumen has 5 nights of ring data.') + (w.short ? ' That is more than your usual bedtime allows, so Lumen aims a little earlier, an hour at most.' : '') + '</p></details>';
      h += '<div class="field"><span>How long before bed</span><div class="chips">' + [30, 45, 60, 90].map(function (n) {
        return '<button class="chip' + (w.lead === n ? ' on' : '') + '" data-act="xwindlead" data-id="' + n + '">' + n + ' min</button>'; }).join('') + '</div></div>';
    }
    return h + '</div>';
  }
  // Settings: a short list of rows, each opening its own page, so only one thing shows at a time.
  // Reached from the gear on Today; the tab keeps its old name 'data'. setSub is the open page.
  var setSub = null;
  function kick(t) { return '<div class="kicker setkick">' + esc(t) + '</div>'; }
  function srow(k, title, status) {
    return '<button class="srow" data-act="xset" data-id="' + k + '"><span><b>' + esc(title) + '</b>' + (status ? '<i>' + esc(status) + '</i>' : '') + '</span>' + ICON.next + '</button>';
  }
  var SETPAGES = { you: 'Goals and units', wind: 'Wind-down nudge', ring: 'Ring', hc: 'Health Connect', food: 'Food', habits: 'Habits app', export: 'Export and backup', about: 'How scores work' };
  function viewData(days) {
    if (setSub && SETPAGES[setSub]) return viewSetPage(setSub, days);
    setSub = null;
    var h = '<div class="hdr"><button class="iconbtn" data-act="setback" aria-label="Back to Today">' + ICON.prev + '</button><h1 style="text-align:center">Settings</h1><span style="width:40px"></span></div>';
    var P = QZ.profile(S), w = QZ.windDown(S, today()), wOn = (P.wind || {}).on !== false;
    h += kick('You');
    h += '<div class="glass card slist">' +
      srow('you', 'Goals and units', (QZ.setupDone(S) ? 'Set ' + nice(P.setupAt.slice(0, 10), true) : 'Not set up yet') + ' · ' + (S.units === 'us' ? 'US units' : 'Metric')) +
      srow('wind', 'Wind-down nudge', !wOn ? 'Off' : (w.fromRing || QZ.setupDone(S)) ? 'On, at ' + QZ.clock12(w.at) : 'On, once Lumen knows your sleep times') + '</div>';

    h += kick('Data');
    var r = ringInfo, st = hcStatus(), cs = LS.combos(S);
    var ringS = S.sample ? 'Sample data' : r && r.paired ? 'Paired' + (r.lastSync ? ', synced ' + ago(r.lastSync) : '') : days.length ? days.length + ' days from an export' : 'Not set up yet';
    var hcS = !st ? '' : !st.available ? 'Needs Android 14' : !st.granted.length ? 'Not allowed yet' : (S.hcLast ? 'Imported ' + nice(S.hcLast.at.slice(0, 10), true) : 'Allowed') + (S.hcAuto !== false ? ' · logs workouts and steps' : '');
    if (hasNative() && foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    var foodS = (hasNative() ? (foodNet ? 'Online search on' : 'Offline only') + ' · ' : '') + cs.length + ' one-tap meal' + (cs.length === 1 ? '' : 's');
    var exS = [gh && gh.folder ? (S.exportAuto ? 'Folder kept up to date' : 'Folder chosen') : '', gh && gh.net ? 'GitHub on' : ''].filter(Boolean).join(' · ') || 'Save a backup or export';
    h += '<div class="glass card slist">' + srow('ring', 'Ring', ringS) + (st ? srow('hc', 'Health Connect', hcS) : '') + srow('food', 'Food', foodS) +
      srow('habits', 'Habits app', S.habitsImported ? 'Brought over' : 'Not brought over') + srow('export', 'Export and backup', exS) + '</div>';

    h += kick('About');
    h += '<div class="glass card slist">' + srow('about', 'How scores work', 'Methods and sources') + '</div>';
    h += '<p class="small muted setfoot">Lumen ' + esc(L.version) + ' · ' + ((gh && gh.net) || foodNet ? 'internet on only for ' + [gh && gh.net ? 'GitHub export' : '', foodNet ? 'food search' : ''].filter(Boolean).join(' and ') : 'internet off') + ' · data stays on this phone</p>';
    return h;
  }
  function viewSetPage(k, days) {
    var h = '<div class="hdr"><button class="iconbtn" data-act="setback" aria-label="Back to Settings">' + ICON.prev + '</button><h1 style="text-align:center">' + esc(SETPAGES[k]) + '</h1><span style="width:40px"></span></div>';
    if (k === 'you') {
      h += '<div class="glass card"><p class="muted small">' + (QZ.setupDone(S) ? 'Set ' + esc(nice(QZ.profile(S).setupAt.slice(0, 10), true)) + '. Run setup again to change your goals, daily floor, sleep times or quiz reminders.' : 'Not set up yet. It takes about a minute.') + '</p><button class="btn ghost" data-act="qstart" data-id="setup">' + (QZ.setupDone(S) ? 'Run setup again' : 'Set up') + '</button>';
      h += toggle('units', S.units === 'us', 'US units', 'Pounds, inches and fluid ounces.');
      var qd = S.quickDays || 30;
      h += '<details class="more"><summary>More options</summary><div class="field"><span>One-tap foods and meals drop off after</span><div class="chips">' + [14, 30, 60, 90].map(function (n) {
        return '<button class="chip' + (qd === n ? ' on' : '') + '" data-act="xquickdays" data-id="' + n + '">' + n + ' days</button>'; }).join('') +
        '</div><p class="small muted">A food you have not logged in that long leaves the one-tap list. It stays in search.</p></div><p class="small muted">Lumen saves metric either way, so switching units changes nothing you logged.</p></details></div>';
    } else if (k === 'wind') h += windCard();
    else if (k === 'ring') {
      h += ringCard();
      h += '<div class="glass card"><h2>Ring data export ' + (S.sample ? '<span class="pill">Sample</span>' : days.length ? '<span class="pill ok">On this phone</span>' : '') + '</h2>';
      if (days.length) h += '<p class="muted small">' + days.length + ' days, ' + esc(nice(days[0], true)) + ' ' + days[0].slice(0, 4) + ' to ' + esc(nice(days[days.length - 1], true)) + ' ' + days[days.length - 1].slice(0, 4) + '.' +
        (S.imports.length ? ' Last import ' + esc(S.imports[S.imports.length - 1].at.slice(0, 10)) + '.' : '') + '</p>';
      else h += '<p class="muted small">Nothing yet.</p>';
      h += '<button class="btn ghost" data-act="import">Import ring export</button>';
      if (!days.length) h += '<button class="btn ghost" data-act="sample">Try it with sample data</button>';
      h += '<details id="howto" class="more"><summary>How to get the export</summary><ol class="steps">' +
        '<li>In a browser, sign in to the ring maker\'s membership website.</li><li>Choose Export data, then Request.</li>' +
        '<li>They email a download link. It can take a few days.</li><li>Download the ZIP and open it with Lumen, or tap Import above.</li></ol>' +
        '<p class="small muted" style="margin-top:10px">The maker lets every owner download their data, with or without a membership. Import again any time. Newer data replaces older data for the same days.</p></details></div>';
    } else if (k === 'hc') h += hcCard();
    else if (k === 'food') {
      h += foodCard();
      var cs = LS.combos(S);
      h += '<div class="glass card"><h2>One-tap meals</h2>' + (cs.length ? cs.map(function (c) {
        return '<div class="row"><span class="k entry"><b>' + esc(c.name) + '</b><i>' + c.foods.length + ' foods' + (c.uses ? ', logged ' + c.uses + (c.uses === 1 ? ' time' : ' times') : '') + '</i></span><button class="x" data-act="xcombodel" data-id="' + esc(c.id) + '" aria-label="Remove">×</button></div>';
      }).join('') : '<p class="muted small">None yet. On the Log, a meal with two foods or more can be saved, and then one tap logs it all.</p>') + '</div>';
    } else if (k === 'habits') h += habitsCard();
    else if (k === 'export') {
      h += '<div class="glass card"><h2>Backup</h2><p class="muted small">Everything in one file, to keep or to bring back.</p>' +
        '<div class="row2"><button class="btn ghost" data-act="backup">Save backup</button><button class="btn ghost" data-act="restore">Restore</button></div>' +
        (days.length || S.log.length ? '<details class="more"><summary>Delete all data</summary><p class="small muted">Removes everything Lumen has on this phone. Save a backup first.</p><button class="btn danger" data-act="wipe">Delete all data</button></details>' : '') + '</div>';
      h += exportCard();
    } else if (k === 'about') {
      h += '<div class="glass card"><p class="small muted">Lumen\'s scores follow published sleep and recovery research. They are close to the ring maker\'s idea but not the same numbers. They are for your own tracking, not medical advice.</p>';
      SC.METHODS.forEach(function (m) { h += '<div class="method"><b>' + esc(m.k) + ' · ' + esc(m.w) + '</b>' + esc(m.t) + '<i>' + esc(m.src) + '</i></div>'; });
      h += '</div>';
    }
    return h;
  }

  /* ---------- log ---------- */
  // Four big tiles, each with its own short screen. Breathing is never typed in: the breathing exercise logs it.
  var MORE = ['water', 'caffeine', 'weight', 'alcohol', 'measure', 'note', 'metric'];
  var LOG_ORDER = ['mood', 'food', 'supplement', 'water', 'caffeine', 'alcohol', 'strength', 'cardio', 'weight', 'measure', 'note', 'metric'];
  function shown(f) { return LS.shownUnit(f.unit, S.units); }
  function toShow(f, v) { if (v === undefined || v === null) return ''; var x = S.units === 'us' ? LS.toUS(v, f.unit) : v; return Math.round(x * 10) / 10; }
  function nowAt(day) { var d = new Date(); return day === today() ? LS.localStamp(d) : day + 'T12:00'; }
  // Every log form ends with a plain date and time, set to today and now; change them to log something earlier.
  function whenField(at) {
    return '<div class="when"><label class="field"><span>Date</span><input id="lf-day" type="date" max="' + today() + '" value="' + esc(at.slice(0, 10)) + '"></label>' +
      '<label class="field"><span>Time</span><input id="lf-at" type="time" value="' + esc(at.slice(11)) + '"></label></div>';
  }
  function readWhen(e) {
    var d = val('lf-day'), t = val('lf-at'), base = e ? e.at : nowAt(logDay || today());
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > today()) d = base.slice(0, 10);
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) t = base.slice(11);
    return d + 'T' + t;
  }
  function loggedText(e) { return fmtEntry(e).name + ' logged ' + (e.day === today() ? 'at ' : 'for ' + nice(e.day, true) + ', ') + clock(e.at.slice(11)); }
  function fmtEntry(e) {
    var T = LS.TYPES[e.type], bits = [];
    T.fields.forEach(function (f) {
      var v = e[f.k];
      if (v === undefined || f.k === T.title || f.hide || f.k === 'item' || f.kind === 'j' || f.k === 'variant' || f.k === 'mode') return;
      if (f.kind === 'n') bits.push(f.unit === 'g' || f.unit === 'mg' && e.type === 'food' ? f.label.toLowerCase() + ' ' + v + ' ' + f.unit
        : e.type === 'mood' && (f.k === 'energy' || f.k === 'stress') && CHECKIN[f.k].steps[v - 1] ? (f.k === 'energy' ? 'energy: ' : 'stress: ') + CHECKIN[f.k].steps[v - 1].toLowerCase()
        : e.type === 'mood' && f.k === 'sore' && CHECKIN.sore[v - 1] ? 'soreness: ' + CHECKIN.sore[v - 1].toLowerCase()
        : toShow(f, v) + (shown(f) ? ' ' + shown(f) : f.k === 'score' || f.k === 'energy' || f.k === 'stress' ? '/5 ' + f.k : ''));
      else if (f.kind === 'l') bits.push(v.join(', '));
      else if (f.k !== 'note' && f.k !== 'text') bits.push(String(v));
    });
    if (e.type === 'strength') bits.unshift(setsText(e));
    var name = T.title ? e[T.title] + (e.variant ? ' (' + e.variant + ')' : '') : e.type === 'note' ? (e.text || '').slice(0, 80) : T.label;
    return { name: name || T.label, detail: bits.join(' · ') };
  }
  function viewLog() {
    if (!logDay) logDay = today();
    var d = logDay, hdr = '<div class="hdr"><h1>Log</h1></div>';
    if (repeatTime && repeatTime.day === d) return hdr + repeatTimeForm();
    if (logType === 'strength' || logEdit && (LS.find(S, logEdit) || {}).type === 'strength') return hdr + strengthForm();
    if (logType || logEdit) return hdr + logForm();
    if (S.workout && !wHide) return viewWorkout();
    if (flow === 'food') return viewFood();
    if (flow === 'supp') return viewSupp();
    if (flow === 'checkin') return viewCheckin();
    if (flow === 'move') return S.workout ? viewWorkout() : viewMove();
    return logHome(d, LS.summary(S, d));
  }
  function logForm() {
    if (pickedMode()) return pickedForm();
    var e = logEdit ? LS.find(S, logEdit) : null, type = e ? e.type : logType, T = LS.TYPES[type], pre = logForm.pre || {};
    var h = '<div class="glass card" id="logform"><h2>' + (e ? 'Edit ' : '') + esc(T.label) + '</h2>';
    if (type === 'food' && !e) h += foodSearchBox(pre);
    var more = '';
    T.fields.forEach(function (f) {
      if (f.hide) return;
      var keep = h; if (f.more) h = '';
      var v = e ? e[f.k] : pre[f.k] !== undefined ? pre[f.k] : type === 'food' && f.k === 'meal' ? LS.mealFor(new Date().getHours()) : undefined, id = 'lf-' + f.k, lab = esc(f.label) + (shown(f) ? ' (' + esc(shown(f)) + ')' : '') + (f.req ? '' : ' <i>optional</i>');
      if (f.kind === 'n' && v !== undefined && f.unit) v = toShow(f, v);
      if (f.kind === 'o') h += '<label class="field"><span>' + lab + '</span><select id="' + id + '">' + (f.req ? '' : '<option value=""></option>') + f.opts.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
      else if (f.kind === 'x') h += '<label class="field"><span>' + lab + '</span><textarea id="' + id + '" rows="4">' + esc(v || '') + '</textarea></label>';
      else h += '<label class="field"><span>' + lab + '</span><input id="' + id + '"' + (f.kind === 'n' ? ' type="number" inputmode="decimal" step="any"' : ' autocomplete="off"') + ' value="' + esc(Array.isArray(v) ? v.join(', ') : v === undefined ? '' : v) + '"></label>';
      if (f.more) { more += h; h = keep; }
    });
    if (more) h += '<details class="more"' + (logForm.moreOpen ? ' open' : '') + '><summary>More nutrients</summary>' + more + '</details>';
    if (type === 'food' && (e ? e.db : pre.db)) h += '<p class="small muted">Nutrition from ' + esc(e ? e.db : pre.db) + (logForm.base ? '. Change the amount and Lumen scales the numbers you left alone.' : '') + '</p>';
    h += whenField(e ? e.at : nowAt(logDay));
    if (type === 'food' && e) { var fi = savedFood(e.name); if (fi) h += toggle('lfav', !!fi.fav, 'Favorite', 'Keep ' + e.name + ' first in the one-tap list.'); }
    if (type === 'food' && !e) h += toggle('lnfav', !!logForm.fav, 'Keep it first in my one-tap foods', 'Every food you log is saved for one tap next time. This keeps it at the front.');
    h += '<button class="btn" data-act="lsave">Save</button><button class="btn ghost" data-act="lcancel">Cancel</button>' + (e ? '<button class="btn danger" data-act="ldel" data-id="' + esc(e.id) + '">Delete</button>' : '') + '</div>';
    return h;
  }
  /* ---------- food search: your foods first, then USDA and Open Food Facts ---------- */
  var NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD'];
  var fsearch = null;
  function foodSearchBox(pre) {
    return '<div class="logsearch"><input id="lf-q" type="search" autocomplete="off" placeholder="Search foods, e.g. Huel or a Big Mac" value="' + esc((fsearch && fsearch.q) || '') + '">' +
      '<button class="iconbtn sm" data-act="xfsearch" aria-label="Search">' + ICON.search + '</button><button class="iconbtn sm" data-act="xscan" aria-label="Scan a barcode">' + ICON.scan + '</button></div>' +
      (pre.barcode ? '<p class="small muted">Barcode ' + esc(pre.barcode) + '</p>' : '<p class="small muted" style="margin:-6px 2px 10px">Search, Scan a barcode, or type it in below.</p>') + (fsearch ? searchResults() : '');
  }
  function searchResults() {
    var f = fsearch, h = '<div class="fsearch glass card">';
    if (f.types && f.types.length) h += '<div class="chips" style="margin-bottom:6px">' + f.types.map(function (t) { return '<button class="chip" data-act="ladd" data-id="' + t + '">Log ' + esc(LS.TYPES[t].label.toLowerCase()) + '</button>'; }).join('') + '</div>';
    if (f.mine && f.mine.length) h += '<div class="kicker">Your foods</div>' + f.mine.map(function (x) { return fsRow('m' + x.id, x.name, x.unit ? (x.qty || 1) + ' ' + x.unit : '', x.kcal); }).join('');
    if (f.busy) h += '<p class="small muted">Searching food databases…</p>';
    if (f.results && f.results.length) h += '<div class="kicker">Food databases</div>' + f.results.map(function (x, i) { return fsRow('r' + i, x.name, x.serving || (x.qty + ' ' + x.unit), x.kcal, x.db); }).join('');
    if (f.done && !f.busy && !(f.results || []).length && !(f.mine || []).length && !(f.types || []).length) h += '<p class="small muted">Nothing found. Try fewer words, or type it in and Lumen remembers it.</p>';
    (f.notes || []).forEach(function (n) { h += '<p class="small muted">' + esc(n) + '</p>'; });
    h += '<button class="chip" data-act="xfmanual">Type it in myself</button><button class="chip" data-act="xfclear">Clear</button>';
    return h + '</div>';
  }
  function fsRow(id, name, serving, kcal, db) {
    return '<button class="fsrow" data-act="xfpick" data-id="' + esc(id) + '"><b>' + esc(name) + '</b><i>' + esc([serving, kcal !== undefined ? kcal + ' kcal' : '', db].filter(Boolean).join(' · ')) + '</i></button>';
  }
  function foodSearch(q) {
    q = String(q || '').trim();
    if (q.length < 2) { toast('Type at least two letters'); return; }
    searchOnline(q, true);
  }
  function searchOnline(q, voiceFirst) {
    var heard = voiceFirst ? VO.parse(q, S) : { items: [], unknown: [] }, parts = voiceFirst ? VO.pieces(q, []).length : 1;
    if (voiceFirst && heard.items.length >= 2 || heard.items.length && (heard.unknown.length || heard.items[0].type !== 'food') || parts >= 2 && heard.items.length) { voiceShow(q, heard); return; }
    var words = q.toLowerCase().split(/\s+/);
    var mine = LS.items(S, 'food').filter(function (x) { var n = String(x.name).toLowerCase(); return words.every(function (w) { return n.indexOf(w) >= 0; }); }).slice(0, 6);
    var types = LOG_ORDER.filter(function (t) { var l = LS.TYPES[t].label.toLowerCase(); return words.some(function (w) { return w.length > 2 && l.indexOf(w) === 0; }); });
    fsearch = { q: q, mine: mine, types: types, results: [], notes: [], busy: false, done: true };
    if (foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    if (!hasNative()) { keepInputs(); return; }
    if (!foodNet) { fsearch.notes = ['Online food search is off. You can turn it on in Settings.']; keepInputs(); return; }
    fsearch.busy = true; keepInputs();
    callAsync('foodSearch', { q: q }).then(function (o) {
      if (!fsearch || fsearch.q !== q) return;
      fsearch.busy = false;
      if (o && o.ok) { fsearch.results = o.results || []; fsearch.notes = o.notes || []; }
      else fsearch.notes = [(o && o.error) || 'Search failed'];
      keepInputs();
    });
  }
  /* ---------- voice and quick text: say or type several things, check them, log them ---------- */
  var voiceRes = null;
  function voiceStart() {
    if (!hasNative()) { toast('Type what you had in the box, or use your keyboard\'s mic, then tap Search.'); return; }
    callAsync('voiceListen', {}).then(function (r) {
      if (r && r.ok && r.text) voiceShow(r.text);
      else if (r && r.cancelled) return;
      else if (r && r.error) toast(r.error === 'none' ? 'No voice input app on this phone. Tap the box and use your keyboard\'s mic instead.' : r.error);
    });
  }
  function voiceShow(text, parsed) {
    var r = parsed || VO.parse(text, S);
    fsearch = null;
    voiceRes = { text: text, items: r.items.map(function (x) { x.on = !x.needs; return x; }), unknown: r.unknown, meal: r.meal };
    if (!logDay) logDay = today();
    logType = logEdit = null;
    if (tab !== 'log') go('log'); else render();
  }
  function voiceCard() {
    var v = voiceRes, n = v.items.filter(function (x) { return x.on; }).length;
    var h = '<div class="glass card voicecard"><div class="kicker" style="margin:0 0 6px">Lumen heard</div><p class="heard">“' + esc(v.text) + '”</p>';
    v.items.forEach(function (x, i) {
      h += '<button class="vrow' + (x.on ? ' on' : '') + '" data-act="lvtog" data-id="' + i + '"><em>' + (x.on ? '✓' : '') + '</em><span><b>' + esc(x.label) + '</b><i>' + esc(x.detail + (x.guess ? '' : '')) + '</i></span></button>';
      if (x.needs) h += '<button class="chip" data-act="lvopen" data-id="' + i + '">Add the minutes for ' + esc(x.fields.activity.toLowerCase()) + '</button>';
    });
    if (v.unknown.length) {
      h += '<p class="small muted" style="margin:10px 2px 6px">Not in your foods yet:</p><div class="chips">';
      v.unknown.forEach(function (u, i) {
        h += '<button class="chip" data-act="lvfind" data-id="' + i + '">Look up ' + esc(u.phrase) + '</button><button class="chip" data-act="lvname" data-id="' + i + '">Just the name</button>';
      });
      h += '</div>';
    }
    if (v.items.some(function (x) { return x.guess; })) h += '<p class="small muted">Caffeine is a typical amount for that drink. Tap the entry after logging to change it.</p>';
    h += n ? '<button class="btn" data-act="lvsave">Log ' + (n === 1 ? 'it' : 'all ' + n) + '</button>' : '';
    h += '<div class="row2"><button class="btn ghost" data-act="lvagain">Say it again</button><button class="btn ghost" data-act="lvcancel">Cancel</button></div></div>';
    return h;
  }
  function voiceAct(a, id) {
    var v = voiceRes, i = +id;
    if (!v) return true;
    if (a === 'lvtog') { v.items[i].on = !v.items[i].on; render(); }
    else if (a === 'lvcancel') { voiceRes = null; render(); }
    else if (a === 'lvagain') { voiceRes = null; render(); voiceStart(); }
    else if (a === 'lvname') { var u = v.unknown.splice(i, 1)[0]; v.items.push({ type: 'food', fields: { name: u.phrase.charAt(0).toUpperCase() + u.phrase.slice(1), meal: v.meal }, label: u.phrase.charAt(0).toUpperCase() + u.phrase.slice(1), detail: 'name only, no calories', on: true }); render(); }
    else if (a === 'lvfind') { var f = v.unknown.splice(i, 1)[0]; render(); searchOnline(f.phrase); }
    else if (a === 'lvopen') { var x = v.items.splice(i, 1)[0]; logType = x.type; logEdit = null; logForm.pre = x.fields; logForm.base = null; render(); }
    else if (a === 'lvsave') {
      var at = nowAt(logDay || today()), done = [], bad = [];
      v.items.filter(function (x) { return x.on; }).forEach(function (x) { try { done.push(LS.add(S, x.type, x.fields, { at: at })); } catch (e) { bad.push(x.label); } });
      v.items = v.items.filter(function (x) { return !x.on; });
      if (!v.items.length && !v.unknown.length) voiceRes = null;
      save(); haptic(); render();
      if (bad.length) toast('Could not log ' + bad.join(', '));
      else if (done.length) toastUndo(done.length + (done.length === 1 ? ' entry' : ' entries') + ' logged', function () { done.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
    }
    return true;
  }
  function foodPick(id) {
    var x = null;
    if (id.charAt(0) === 'm') LS.items(S, 'food').forEach(function (it) { if ('m' + it.id === id) x = it; });
    else x = fsearch && fsearch.results[+id.slice(1)];
    if (!x) return;
    var p = { name: x.name, meal: (logForm.pre || {}).meal, qty: x.qty, unit: x.serving ? 'serving (' + x.serving + ')' : x.unit };
    NUTR.forEach(function (k) { if (x[k] !== undefined) p[k] = x[k]; });
    if (x.barcode) p.barcode = x.barcode;
    if (x.db) p.db = x.db;
    if (!(p.qty > 0)) { p.qty = 1; p.unit = p.unit || 'serving'; }
    logForm.pre = p; logForm.base = Object.assign({}, p); logForm.qty = p.qty; logForm.editNums = false; logForm.fav = false;
    logForm.meal = LS.mealFor(new Date().getHours());
    logType = 'food'; logEdit = null; logForm.sets = null; logForm.mode = null;
    fsearch = null;
  }
  // The picked-food screen: amount with - and +, the numbers scaled to it, meal, time, Log.
  function pickedMode() { return logType === 'food' && !logEdit && logForm.base && !logForm.editNums; }
  function scaledFood(b, q) {
    var o = { name: b.name, qty: q, unit: b.unit }, f = q / (+b.qty || 1);
    NUTR.forEach(function (k) { if (b[k] !== undefined) { var v = b[k] * f; o[k] = ['kcal', 'sodium', 'chol', 'potassium', 'calcium'].indexOf(k) >= 0 ? Math.round(v) : Math.round(v * 10) / 10; } });
    if (b.barcode) o.barcode = b.barcode; if (b.db) o.db = b.db;
    return o;
  }
  function qtyStep(bq) { return bq >= 20 ? Math.round(bq / 2) : bq >= 1 ? 1 : 0.5; }
  // + adds one step; - takes one off, and below one step it halves, so half a serving is two taps away.
  function nextQty(q, bq, up) { var st = qtyStep(bq); if (up) return Math.round((q + st) * 100) / 100; return q > st ? Math.round((q - st) * 100) / 100 : Math.max(0.25, Math.round(q / 2 * 100) / 100); }
  function pickedForm() {
    var b = logForm.base;
    if (!(logForm.qty > 0)) logForm.qty = +b.qty || 1;
    if (!logForm.meal) logForm.meal = b.meal || LS.mealFor(new Date().getHours());
    var q = logForm.qty, o = scaledFood(b, q), unit = String(b.unit || 'serving');
    var h = '<div class="glass card" id="logform"><div class="kicker">' + esc(b.db ? 'From ' + b.db : 'Your food') + '</div><h2 style="margin-top:2px">' + esc(b.name) + '</h2>';
    h += '<div class="stepper"><button class="iconbtn" data-act="lqty" data-id="-" aria-label="Less">−</button><div><b>' + esc(+q.toFixed(2)) + '</b><span>' + esc(unit) + '</span></div><button class="iconbtn" data-act="lqty" data-id="+" aria-label="More">+</button></div>';
    h += '<div class="macros">' + [['kcal', 'kcal', ''], ['protein', 'protein', ' g'], ['carbs', 'carbs', ' g'], ['fat', 'fat', ' g']].map(function (m) {
      return '<div class="m ' + m[0] + '"><b>' + (o[m[0]] === undefined ? '–' : esc(o[m[0]]) + m[2]) + '</b><span>' + m[1] + '</span></div>'; }).join('') + '</div>';
    var more = LS.TYPES.food.fields.filter(function (f) { return f.unit && ['kcal', 'protein', 'carbs', 'fat'].indexOf(f.k) < 0 && o[f.k] !== undefined; });
    if (more.length) h += '<details class="more"><summary>More nutrients</summary><p class="small">' + more.map(function (f) { return esc(f.label) + ' ' + esc(o[f.k]) + ' ' + esc(f.unit); }).join(' · ') + '</p></details>';
    h += '<div class="chips mealpick">' + ['breakfast', 'lunch', 'dinner', 'snack'].map(function (m) { return '<button class="chip' + (logForm.meal === m ? ' on' : '') + '" data-act="lmeal" data-id="' + m + '">' + m.charAt(0).toUpperCase() + m.slice(1) + '</button>'; }).join('') + '</div>';
    h += whenField(nowAt(logDay));
    h += toggle('lnfav', !!logForm.fav, 'Keep it first in my one-tap foods', '');
    h += '<button class="btn" data-act="lsave">Log ' + esc(+q.toFixed(2)) + ' ' + esc(unit.replace(/ \(.*\)$/, '')) + '</button><div class="row2"><button class="btn ghost" data-act="lnums">Edit numbers</button><button class="btn ghost" data-act="lcancel">Cancel</button></div></div>';
    return h;
  }
  function readPicked() {
    var f = scaledFood(logForm.base, logForm.qty); f.meal = logForm.meal;
    return { fields: f, at: readWhen(null) };
  }
  // Amount changed after a pick: scale every nutrient the person didn't edit.
  function scaleFood(o, b) {
    if (!b) return;
    var q = parseFloat(String(o.qty).replace(',', '.')), bq = +b.qty;
    if (!(q > 0 && bq > 0) || q === bq) return;
    NUTR.forEach(function (k) {
      if (b[k] === undefined || o[k] === '' || parseFloat(o[k]) !== +b[k]) return;
      var v = b[k] * q / bq;
      o[k] = String(['kcal', 'sodium', 'chol', 'potassium', 'calcium'].indexOf(k) >= 0 ? Math.round(v) : Math.round(v * 10) / 10);
    });
  }
  L._scaleFood = scaleFood;
  // Trends opens the Log on the day being looked at; the Log itself has no day arrows.
  function openLogDay(d) { logDay = d > today() ? today() : d; wHide = !!S.workout; logType = logEdit = null; repeatTime = null; voiceRes = null; fsearch = null; go('log'); }
  L._openLogDay = openLogDay;
  function savedFood(name) { var k = String(name).toLowerCase(), f = null; LS.items(S, 'food').forEach(function (x) { if (String(x.name).toLowerCase() === k) f = x; }); return f; }
  function readForm() {
    var e = logEdit ? LS.find(S, logEdit) : null, T = LS.TYPES[e ? e.type : logType], o = {};
    T.fields.forEach(function (f) {
      if (f.hide) return;
      var v = val('lf-' + f.k);
      if (f.kind === 'n' && v !== '' && f.unit && S.units === 'us') { var n = parseFloat(v.replace(',', '.')); if (isFinite(n)) v = LS.fromUS(n, f.unit); }
      o[f.k] = v;
    });
    if (!e && logType === 'food' && logForm.pre) {
      if (logForm.pre.barcode) o.barcode = logForm.pre.barcode;
      if (logForm.pre.db) o.db = logForm.pre.db;
      scaleFood(o, logForm.base);
    }
    return { fields: o, at: readWhen(e) };
  }
  function logAct(a, id) {
    try {
      if (a === 'ltoday') { repeatTime = null; logDay = today(); logType = logEdit = null; }
      else if (a === 'ladd' && id === 'movement') { flowReset(); flow = 'move'; logType = logEdit = null; }
      else if (a === 'ladd') { logType = id; logEdit = null; logForm.pre = {}; logForm.base = null; logForm.fav = false; logForm.editNums = false; fsearch = null; logForm.sets = null; logForm.mode = null; }
      else if (a === 'lrepeatno') { repeatTime = null; }
      else if (a === 'lrepeatsave') {
        var r0 = repeatTime, tm = val('lr-time');
        if (!r0 || r0.day !== logDay) return true;
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(tm)) { toast('Choose when you had it'); return true; }
        var stamp = r0.day + 'T' + tm;
        repeatTime = null;
        if (r0.combo) quickCombo(r0.id, stamp); else quickFood(r0.id, stamp);
        return true;
      }
      else if (a === 'lfood') { quickFood(id); return true; }
      else if (a === 'lcancel') { logForm.base = null; logForm.fav = false; logForm.editNums = false; logForm.qty = logForm.meal = null; fsearch = null; logType = logEdit = null; logForm.sets = null; logForm.mode = null; }
      else if (a === 'ledit') { logEdit = id; logType = null; logForm.sets = null; var le = LS.find(S, id); logForm.mode = le && le.mode || null; }
      else if (a === 'lfav') { var ef = LS.find(S, logEdit), fi = ef && savedFood(ef.name); if (fi) { LS.saveItem(S, 'food', { id: fi.id, fav: !fi.fav }); save(); } keepInputs(); return true; }
      else if (/^lv/.test(a)) return voiceAct(a, id);
      else if (a === 'lqty') { logForm.qty = nextQty(logForm.qty, +logForm.base.qty || 1, id === '+'); keepInputs(); return true; }
      else if (a === 'lmeal') { logForm.meal = id; keepInputs(); return true; }
      else if (a === 'lnfav') { logForm.fav = !logForm.fav; keepInputs(); return true; }
      else if (a === 'lnums') { var sf = scaledFood(logForm.base, logForm.qty); sf.meal = logForm.meal; logForm.pre = sf; logForm.base = Object.assign({}, sf); logForm.editNums = true; }
      else if (a === 'lcombo') { quickCombo(id); return true; }
      else if (a === 'lsavecombo') { saveMealCombo(id); return true; }
      else if (a === 'lmode') { keepSets(); logForm.mode = id; keepInputs(); return true; }
      else if (a === 'lsetadd') { keepSets(); var ls = logForm.sets[logForm.sets.length - 1] || {}; logForm.sets.push({ reps: ls.reps, kg: ls.kg, side: ls.side }); keepInputs(); return true; }
      else if (a === 'lsetdel') { keepSets(); if (logForm.sets.length > 1) logForm.sets.pop(); keepInputs(); return true; }
      else if (a === 'lplan') {
        var pi = id.split(':'), sg = trainingCard.list && trainingCard.list[+pi[0]], pl = sg && sg.options[pi[1]];
        if (!pl) return true;
        logEdit = null;
        if (pl.sets) { logType = 'strength'; logForm.pre = { exercise: pl.exercise, variant: pl.variant, mode: pl.mode, sets: pl.sets }; logForm.sets = null; logForm.mode = pl.mode; }
        else { logType = 'cardio'; logForm.pre = { activity: pl.activity, min: pl.min, km: pl.km }; }
        if (tab !== 'log') { logDay = today(); go('log'); return true; }
      }
      else if (a === 'lstep') {
        var sg2 = trainingCard.list && trainingCard.list[+id], steps = HB.settings(S).steps = HB.settings(S).steps || {}, raw = parseFloat(val('lstep' + id));
        if (!sg2) return true;
        var cur2 = steps[sg2.key] || {};
        if (sg2.plan.sets) cur2.loadStepKg = raw > 0 ? (S.units === 'us' ? LS.fromUS(raw, 'kg') : raw) : undefined; else cur2.cardioStepMin = raw > 0 ? raw : undefined;
        steps[sg2.key] = cur2; save(); toast('Step saved');
      }
      else if (a === 'lsave') {
        var isStr = logType === 'strength' || logEdit && (LS.find(S, logEdit) || {}).type === 'strength';
        var r = isStr ? readStrength() : pickedMode() ? readPicked() : readForm(), added = null;
        if (logEdit) { r.fields.at = r.at; LS.update(S, logEdit, r.fields); toast('Saved'); }
        else {
          added = LS.add(S, logType, r.fields, { at: r.at });
          if (added.type === 'food' && logForm.fav) { var fv = savedFood(added.name); if (fv) LS.saveItem(S, 'food', { id: fv.id, fav: true }); }
        }
        logForm.base = null; logForm.fav = false; logForm.editNums = false; logForm.qty = logForm.meal = null; fsearch = null; logType = logEdit = null; logForm.sets = null; logForm.mode = null; save();
        if (added && flow === 'food' && added.type === 'food') { foodAdded.push(added.id); haptic(); render(); return true; }
        if (added) { haptic(); render(); toastUndo(loggedText(added), function () { LS.remove(S, added.id); save(); render(); toast('Taken back'); }); return true; }
      }
      else if (a === 'ldel') { if (LS.remove(S, id)) { save(); toast('Deleted'); } if (logEdit === id) logEdit = null; }
      else if (a === 'lsupp') {
        var it = null; LS.items(S, 'supplement').forEach(function (x) { if (x.id === id) it = x; });
        if (it) { LS.add(S, 'supplement', { name: it.name, dose: it.dose, unit: it.unit }, { at: nowAt(logDay) }); save(); toast(it.name + ' logged'); }
      }
      else if (a === 'lhabit') {
        var on = LS.forDay(S, logDay).some(function (e) { return e.type === 'habit' && e.item === id; });
        LS.checkHabit(S, id, logDay, !on, { at: nowAt(logDay) }); save();
      }
      else if (a === 'laddhabit') { var hn = val('lnewhabit'); if (!hn) { toast('Name the habit first'); return; } LS.saveItem(S, 'habit', { name: hn }); save(); }
      else if (a === 'laddtodo') { var tn = val('lnewtodo'); if (!tn) { toast('Write the to-do first'); return; } LS.saveItem(S, 'todo', { name: tn, due: val('lnewdue') }); save(); }
      else if (a === 'ltodo') { var td = null; LS.items(S, 'todo').forEach(function (x) { if (x.id === id) td = x; }); if (td) { LS.finishTodo(S, id, !td.done, { at: nowAt(logDay) }); save(); } }
      else if (a === 'ldroptodo') { if (confirm('Delete this to-do?')) { LS.dropItem(S, 'todo', id); save(); } }
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(); return true;
  }

  /* ---------- strength form, next-session suggestions, one-tap food, next action ---------- */
  function setsText(e) {
    var sets = e.sets || [], same = sets.length && sets.every(function (x) { return x.reps === sets[0].reps && x.kg === sets[0].kg && !x.side; });
    var load = function (x) { return x.kg === undefined ? '' : ' @ ' + toShow({ unit: 'kg' }, x.kg) + ' ' + LS.shownUnit('kg', S.units) + (e.mode === 'perHand' ? ' each hand' : ''); };
    if (same) return sets.length + ' × ' + sets[0].reps + load(sets[0]);
    return sets.map(function (x) { return (x.side ? x.side + ' ' : '') + x.reps + load(x); }).join(', ');
  }
  function strengthForm() {
    var e = logEdit ? LS.find(S, logEdit) : null, pre = e || logForm.pre || {};
    if (!logForm.sets) logForm.sets = (pre.sets && pre.sets.length ? pre.sets : [{ reps: '' }]).map(function (x) { return { reps: x.reps, kg: x.kg, side: x.side || '' }; });
    var mode = logForm.mode || pre.mode || 'total', unit = LS.shownUnit('kg', S.units);
    var names = {}; LS.ofType(S, 'strength').forEach(function (x) { names[x.exercise] = 1; });
    var h = '<div class="glass card" id="logform"><h2>' + (e ? 'Edit strength' : 'Strength') + '</h2>';
    h += fld('Exercise', inp('lf-exercise', pre.exercise, ' list="lf-exlist"')) + '<datalist id="lf-exlist">' + Object.keys(names).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    h += fld('Variant <i>optional</i>', inp('lf-variant', pre.variant));
    h += '<div class="field"><span>Load counted</span><div class="chips">' + [['total', 'Total weight'], ['perHand', 'Per hand'], ['bodyweight', 'Bodyweight']].map(function (m) {
      return '<button class="chip' + (mode === m[0] ? ' on' : '') + '" data-act="lmode" data-id="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div></div>';
    logForm.sets.forEach(function (x, i) {
      h += '<div class="row"><span class="t">Set ' + (i + 1) + '</span>' +
        '<input id="lf-r' + i + '" type="number" inputmode="numeric" placeholder="reps" value="' + esc(x.reps === undefined ? '' : x.reps) + '" style="width:72px">' +
        (mode === 'bodyweight' ? '' : '<input id="lf-k' + i + '" type="number" inputmode="decimal" step="any" placeholder="' + unit + '" value="' + esc(x.kg === undefined || x.kg === '' ? '' : toShow({ unit: 'kg' }, x.kg)) + '" style="width:84px">') +
        sel('lf-s' + i, [['', 'both'], ['L', 'left'], ['R', 'right']], x.side || '') + '</div>';
    });
    h += '<div class="chips" style="margin-top:8px"><button class="chip" data-act="lsetadd">+ Set (copy last)</button>' + (logForm.sets.length > 1 ? '<button class="chip" data-act="lsetdel">− Set</button>' : '') + '</div>';
    h += fld('Effort <i>1 easy to 10 nothing left; helps suggestions</i>', inp('lf-effort', pre.effort, ' type="number" inputmode="numeric"'));
    h += fld('Note <i>optional</i>', inp('lf-note', pre.note));
    h += whenField(e ? e.at : nowAt(logDay));
    h += '<button class="btn" data-act="lsave">Save</button><button class="btn ghost" data-act="lcancel">Cancel</button>' + (e ? '<button class="btn danger" data-act="ldel" data-id="' + esc(e.id) + '">Delete</button>' : '') + '</div>';
    return h;
  }
  function readSets() {
    var mode = logForm.mode || 'total';
    return logForm.sets.map(function (x, i) {
      var r = val('lf-r' + i), k = val('lf-k' + i), o = { reps: r === '' ? 0 : +r, side: val('lf-s' + i) };
      if (mode !== 'bodyweight' && k !== '') { var n = parseFloat(k.replace(',', '.')); if (isFinite(n)) o.kg = S.units === 'us' ? LS.fromUS(n, 'kg') : n; }
      return o;
    });
  }
  function readStrength() {
    var e = logEdit ? LS.find(S, logEdit) : null;
    return { fields: { exercise: val('lf-exercise'), variant: val('lf-variant'), mode: logForm.mode || 'total', sets: readSets(), effort: val('lf-effort'), note: val('lf-note') }, at: readWhen(e) };
  }
  function keepSets() { if (logForm.sets) logForm.sets = readSets().map(function (x, i) { return { reps: x.reps || '', kg: x.kg, side: x.side }; }); }

  var ACTION_WORD = { repeat: 'Repeat', progress: 'Progress', ease: 'Ease back', hold: 'Hold steady' };
  function planText(p) { return p.sets ? setsText(p) : p.min + ' min' + (p.km ? ' · ' + toShow({ unit: 'km' }, p.km) + ' ' + LS.shownUnit('km', S.units) : ''); }
  function trainingCard() {
    var steps = (HB.settings(S).steps = HB.settings(S).steps || {}), list = PR.overview(S, logDay, steps);
    if (!list.length) return '';
    var h = '<div class="glass card"><h2>Next session</h2><p class="small muted">Lumen suggests one thing for each exercise you did lately. You choose; nothing changes by itself.</p>';
    list.forEach(function (s, i) {
      var p = s.plan, name = p.sets ? p.exercise + (p.variant ? ' (' + p.variant + ')' : '') : p.activity, st = steps[s.key] || {};
      h += '<div class="row" style="flex-wrap:wrap"><span class="k entry"><b>' + esc(name) + ' · ' + esc(ACTION_WORD[s.action]) + '</b><i>' + esc(planText(p)) + '</i><i>' + esc(s.why[0]) + ' Based on ' + s.basedOn + ' session' + (s.basedOn > 1 ? 's' : '') + ' in 6 weeks.</i></span></div>';
      h += '<div class="chips" style="margin:4px 0 10px">' + ['repeat', 'progress', 'ease'].filter(function (k) { return s.options[k]; }).map(function (k) {
        return '<button class="chip' + ((s.action === k || s.action === 'hold' && k === 'repeat') ? ' on' : '') + '" data-act="lplan" data-id="' + i + ':' + k + '">' + ACTION_WORD[k] + '</button>'; }).join('') + '</div>';
      h += '<details class="small"><summary class="muted">Step for ' + esc(name) + '</summary>' + (p.sets ? (p.mode === 'bodyweight' ? '<p class="muted">Bodyweight: progress adds one rep.</p>' :
        fld('Smallest load jump you can make (' + LS.shownUnit('kg', S.units) + ')', inp('lstep' + i, st.loadStepKg ? toShow({ unit: 'kg' }, st.loadStepKg) : '', ' type="number" inputmode="decimal" step="any" placeholder="none: add a rep instead"'))) :
        fld('Minutes to add when progressing', inp('lstep' + i, st.cardioStepMin || '', ' type="number" inputmode="numeric" placeholder="none: no progress suggestions"'))) +
        '<button class="btn ghost" data-act="lstep" data-id="' + i + '">Save step</button></details>';
    });
    trainingCard.list = list;
    return h + '<p class="small muted" style="margin-top:8px">How this works and its limits: docs/PROGRESSION.md in the source.</p></div>';
  }

  function toastUndo(msg, undo) {
    var t = document.getElementById('toast');
    t.innerHTML = esc(msg) + ' <button class="undo" data-undo="1">Undo</button>';
    t.classList.add('on', 'act');
    t.onclick = function (ev) { if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-undo')) { t.classList.remove('on', 'act'); undo(); } };
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on', 'act'); t.onclick = null; }, 6000);
  }
  function chooseRepeatTime(id, combo) {
    var saved = (combo ? LS.combos(S) : LS.items(S, 'food')).find(function (x) { return x.id === id; });
    if (!saved) return;
    repeatTime = { id: id, combo: combo, day: logDay, name: saved.name };
    render();
    var field = document.getElementById('lr-time');
    if (field && field.focus) field.focus();
  }
  function repeatTimeForm() {
    return '<div class="glass card"><h2>' + esc(repeatTime.name) + '</h2><p class="muted small">Add to ' + esc(nice(repeatTime.day)) + '. Lumen won’t guess a time.</p>' +
      '<label class="field"><span>Time you ate</span><input type="time" id="lr-time" required></label>' +
      '<div class="row2"><button class="btn" data-act="lrepeatsave">Log entry</button><button class="btn ghost" data-act="lrepeatno">Cancel</button></div></div>';
  }
  function quickCombo(id, at) {
    if (!at && flow === 'food' && flowAt) at = flowAt;
    if (!at && logDay && logDay < today()) { chooseRepeatTime(id, true); return; }
    var es = LS.logCombo(S, id, { at: at || nowAt(logDay || today()) });
    save();
    if (flow === 'food' && tab === 'log') { es.forEach(function (e) { foodAdded.push(e.id); }); haptic(); render(); return; }
    render();
    toastUndo(es.length + ' foods logged at ' + es[0].at.slice(11), function () { es.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
  }
  // Save one meal of the day as a combo: its foods, by their saved entries, logged together next time.
  function saveMealCombo(meal) {
    var es = LS.forDay(S, logDay).filter(function (e) { return e.type === 'food' && e.meal === meal; }), ids = [], names = [];
    es.forEach(function (e) { var it = savedFood(e.name); if (it && ids.indexOf(it.id) < 0) { ids.push(it.id); names.push(e.name); } });
    var name = 'My usual ' + meal + ': ' + names.join(' + ');
    LS.saveCombo(S, name.length > 80 ? name.slice(0, 77) + '…' : name, ids); save(); render(); toast('Saved. One tap logs the whole ' + meal + ' next time.');
  }
  function comboChips() {
    var cut = SC.addDays(today(), -(S.quickDays || 30));
    return LS.combos(S).filter(function (c) { return String(c.lastUsed || new Date(c.mod).toISOString()).slice(0, 10) >= cut; })
      .sort(function (a, b) { return String(b.lastUsed || '').localeCompare(String(a.lastUsed || '')); }).slice(0, 4);
  }
  // Open a saved food on the short food screen, ready to log.
  function openSavedFood(id) {
    var it = null; LS.items(S, 'food').forEach(function (x) { if (x.id === id) it = x; });
    if (!it) return;
    var p = Object.assign({}, it); delete p.id; delete p.fav; delete p.uses; delete p.lastUsed; delete p.mod; delete p.portions; delete p.meal;
    if (!(p.qty > 0)) { p.qty = 1; p.unit = p.unit || 'serving'; }
    logType = 'food'; logEdit = null; fsearch = null; logForm.sets = null; logForm.mode = null; logForm.fav = false; logForm.editNums = false;
    logForm.pre = p; logForm.base = Object.assign({}, p); logForm.qty = p.qty; logForm.meal = LS.mealFor(new Date().getHours());
  }
  function quickFood(id, at) {
    if (!at && flow === 'food' && flowAt) at = flowAt;
    if (!at && logDay && logDay < today()) { chooseRepeatTime(id, false); return; }
    var e = LS.logSaved(S, 'food', id, { at: at || nowAt(logDay || today()), meal: flow === 'food' && foodMeal || undefined });
    save();
    if (flow === 'food' && tab === 'log') { foodAdded.push(e.id); haptic(); render(); return; }
    render();
    toastUndo(e.name + ' logged at ' + e.at.slice(11), function () { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
  }

  // One clear next action for Today: something late, then a fast log, then a habit, then a check-in.
  function nextAction() {
    var d = HB.today(S), hr = new Date().getHours(), T = HB.todosFor(S, d);
    var late = T.overdue.concat(T.today.filter(function (t) { return t.time >= 0 && t.time <= hr * 60 + new Date().getMinutes(); }))[0];
    if (late) return { text: late.name, sub: late.due < d ? 'To-do, late' : 'To-do, due now', act: 'natodo', id: late.id, btn: 'Done' };
    var qd = S.sample ? null : QZ.due(S, d);
    if (qd === 'setup') return { text: 'Set up Lumen', sub: 'One minute: your goals, daily floor and sleep times', act: 'qstart', id: 'setup', btn: 'Start' };
    if (qd === 'morning') return { text: 'Morning quiz', sub: 'How you slept, three good things, today\'s gear', act: 'qstart', id: 'morning', btn: 'Start' };
    if (qd === 'evening') return { text: 'Evening quiz', sub: 'Anything not logged, who you were with, one line', act: 'qstart', id: 'evening', btn: 'Start' };
    if (QZ.gear(S, d) === 'mvd') {
      var fl = QZ.floor(S, d, HB.habitsFor(S, d).some(function (x) { return x.done && x.value; })).filter(function (x) { return !x.done; })[0];
      if (fl) return { text: fl.label, sub: 'Daily floor · minimum viable day', act: 'qfloor', id: fl.k, btn: 'Go' };
    }
    var s = LS.summary(S, d), fav = LS.quick(S, 'food', 1)[0];
    if (fav && s.foods === 0 && hr >= 6 && hr < 11) return { text: 'Log ' + fav.name, sub: 'One tap, at the time you tap', act: 'nafood', id: fav.id, btn: 'Log it' };
    var hab = HB.habitsFor(S, d).filter(function (x) { return x.scheduled && !x.excused && !x.skipped && !x.done && !x.h.avoid && (x.week === null || x.week < 1); })[0];
    if (hab) return { text: hab.h.name, sub: 'Habit' + (hab.streak > 1 ? ' · ' + hab.streak + '-day streak' : ''), act: 'nahabit', id: hab.h.id, btn: hab.h.kind === 'check' ? 'Tick' : '+' + (hab.h.step || 1) };
    if (!s.checkedIn) return { text: 'How do you feel?', sub: 'Quick check-in: feel, energy, soreness', act: 'nacheck', id: '', btn: 'Check in' };
    return null;
  }
  function naAct(a, id) {
    try {
      var d = HB.today(S);
      if (a === 'natodo') { HB.finish(S, id, { day: d }); save(); toast('Done'); }
      else if (a === 'nafood') { logDay = d; quickFood(id); return true; }
      else if (a === 'nahabit') { HB.tap(S, id, d); save(); }
      else if (a === 'nacheck') { logDay = d; logType = logEdit = null; go('log'); flow = 'checkin'; render(); return true; }
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(); return true;
  }

  /* ---------- lighter logging: food usuals, supplements, check-in, workouts with a live timer ---------- */
  // Each big tile opens one short screen made for that thing. The plain forms stay for editing an entry, for the
  // things under More, and for adding a workout after the fact.
  var flow = null, flowAt = null, flowWhen = false, foodMeal = null, foodAdded = [], suppEdit = false, ci = null, mvOther = false, mvPast = false, sPick = null, moreOpen = false, wHide = false, wTimer = null;
  function flowReset() { flow = null; flowAt = null; flowWhen = false; foodMeal = null; foodAdded = []; suppEdit = false; ci = null; mvOther = false; mvPast = false; sPick = null; }
  var SVG = {
    food: '<path d="M4 11h16a8 8 0 0 1-16 0zM9.5 7.5c0-1.6 1.2-1.6 1.2-3.2M14 7.5c0-1.6 1.2-1.6 1.2-3.2"/>',
    pill: '<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M9.2 9.2l5.6 5.6"/>',
    face: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c1.2 1.7 5.8 1.7 7 0M9 9.5v.5M15 9.5v.5"/>',
    pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    walk: '<circle cx="13" cy="4.5" r="1.7"/><path d="M12.5 8.5l-1.5 5 3 3 .8 4.5M11 13.5l-1 3.5-2.5 3.5M12.5 8.5L9 10.5l-.8 3M12.8 9l2 2.8 2.7.9"/>',
    run: '<circle cx="15" cy="4.5" r="1.7"/><path d="M13.5 8l-3 4.5 4 2.5-1 5.5M10.5 12.5l-1.5 4H5M13.5 8L9.5 7.5 7.5 10M13.8 8.6l2.2 2.9h3"/>',
    stairs: '<path d="M4 20h4v-4h4v-4h4V8h4"/>',
    bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l3 7M9 6.5h2.5M15 9l-1-3h2"/>',
    hike: '<path d="M3 19l6-10 4 6 2-3 6 7z"/>',
    row: '<path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M6 12l12-6M15.5 5l3.5 2.5"/>',
    ell: '<ellipse cx="12" cy="13" rx="8" ry="4.5"/><path d="M12 8.5V4M9.5 4h5"/>',
    swim: '<circle cx="16" cy="7" r="1.7"/><path d="M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 18.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M7 11.5l4-3 3 2.5"/>',
    lift: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
    plus: '<path d="M12 6v12M6 12h12"/>',
    check: '<path d="M5.5 12.5l4.5 4.5 8.5-10"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    down: '<path d="M7 10l5 5 5-5"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.5v13l10.5-6.500z"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
    drop: '<path d="M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500z"/>',
    dotc: '<circle cx="12" cy="12" r="4"/>',
    chev: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    wind: '<path d="M3 9h10.5a2.8 2.8 0 1 0-2.8-2.8M3 14.5h15a2.8 2.8 0 1 1-2.8 2.8M3 11.75h5.5"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    temp: '<path d="M12 4a2 2 0 0 0-2 2v8.5a4 4 0 1 0 4 0V6a2 2 0 0 0-2-2z"/>',
    spark: '<path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6-5.6-1.9 5.6-1.9z"/>',
    pen: '<path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5 4 20zM14.5 6l3 3"/>',
    arrowup: '<path d="M12 18V6M7 11l5-5 5 5"/>',
    arrowdn: '<path d="M12 6v12M7 13l5 5 5-5"/>'
  };
  function ic(n, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + SVG[n] + '</svg>'; }
  function badge(icon, color, sm) { return '<span class="badge c-' + color + (sm ? ' sm' : '') + '">' + ic(icon) + '</span>'; }
  var CARDIO = [['Walk', 'walk', 'teal'], ['Run', 'run', 'rose'], ['Stair climber', 'stairs', 'peri'], ['Cycle', 'bike', 'aqua'], ['Hike', 'hike', 'teal'], ['Row', 'row', 'aqua'], ['Elliptical', 'ell', 'peri'], ['Swim', 'swim', 'aqua']];
  function cardioIcon(name) {
    var k = String(name || '').toLowerCase(), hit = null;
    CARDIO.forEach(function (c) { if (!hit && (k === c[0].toLowerCase() || k.indexOf(c[0].toLowerCase().split(' ')[0]) === 0)) hit = c; });
    if (!hit && /stair/.test(k)) hit = CARDIO[2];
    if (!hit && /bike|ride|cycl|spin/.test(k)) hit = CARDIO[3];
    if (!hit && /jog|treadmill/.test(k)) hit = CARDIO[1];
    return hit ? [hit[1], hit[2]] : ['pulse', 'rose'];
  }
  function entryBadge(e) {
    var m = { food: ['food', 'teal'], supplement: ['pill', 'peri'], mood: ['face', 'violet'], strength: ['lift', 'violet'], workout: ['pulse', 'rose'], water: ['drop', 'aqua'], caffeine: ['drop', 'peri'] }[e.type] || (e.type === 'cardio' ? cardioIcon(e.activity) : ['dotc', 'aqua']);
    return badge(m[0], m[1], true);
  }
  // 14:05 -> 2:05 PM
  function clock(t) { var h = +String(t).slice(0, 2), m = String(t).slice(3, 5); return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); }
  function whenLabel(at) { return (at.slice(0, 10) === today() ? '' : nice(at.slice(0, 10), true) + ', ') + clock(at.slice(11)); }
  function stampOf(ms) { return LS.localStamp(new Date(ms)); }
  function flowStamp() { return flowAt || nowAt(logDay || today()); }
  function mmss(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); }
  function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }

  // Top of a short screen: back, its name, and the time the entry will carry (now unless changed).
  function flowHead(title, whenText) {
    var h = '<div class="fhdr"><button class="iconbtn" data-act="fback" aria-label="Back">' + ic('back') + '</button><h2>' + esc(title) + '</h2>' +
      (whenText ? '<button class="chip whenchip' + (flowAt ? ' on' : '') + '" data-act="fwhen">' + ic('clock') + esc(whenText) + ic('down') + '</button>' : '') + '</div>';
    if (flowWhen) {
      h += '<div class="glass card">' + whenField(flowStamp());
      if (flow === 'food') h += '<div class="chips mealpick" style="margin-top:4px">' + ['breakfast', 'lunch', 'dinner', 'snack'].map(function (m) { return '<button class="chip' + (mealNow() === m ? ' on' : '') + '" data-act="ffmeal" data-id="' + m + '">' + cap(m) + '</button>'; }).join('') + '</div>';
      h += '<div class="row2"><button class="btn" data-act="fwhenok">Use this time</button><button class="btn ghost" data-act="fwhennow">Back to now</button></div></div>';
    }
    return h;
  }
  function whenText() { return flowAt ? whenLabel(flowAt) : (logDay || today()) === today() ? 'Now' : nice(logDay, true); }

  /* ----- log home ----- */
  function logHome(d, s) {
    var sup = LS.items(S, 'supplement'), taken = sup.filter(function (x) { return s.supplements.indexOf(x.name) >= 0; }).length, w = S.workout;
    var h = '<div class="hdr"><h1>Log</h1></div>';
    if (w) h += '<button class="glass card wbanner" data-act="fwshow">' + badge(w.kind === 'strength' ? 'lift' : cardioIcon(w.activity)[0], w.kind === 'strength' ? 'violet' : cardioIcon(w.activity)[1], true) +
      '<span class="k"><b>' + esc(w.kind === 'strength' ? 'Strength' : w.activity) + (w.endAt ? ' finished, not saved yet' : ' in progress') + '</b><i id="wtime">' + mmss(wElapsed(w, Date.now())) + '</i></span><em>Open</em></button>';
    h += '<div class="logsearch"><input id="lf-q" type="search" autocomplete="off" placeholder="Search, or say what you had" value="' + esc((fsearch && fsearch.q) || '') + '">' +
      '<button class="iconbtn sm" data-act="xvoice" aria-label="Say it">' + ICON.mic + '</button><button class="iconbtn sm" data-act="xscan" aria-label="Scan a barcode">' + ICON.scan + '</button></div>';
    if (voiceRes) h += voiceCard();
    if (fsearch) h += searchResults();
    var tiles = [['food', 'food', 'teal', 'Food', 'Usuals or scan'], ['supp', 'pill', 'peri', 'Supplement', sup.length ? taken + ' of ' + sup.length + ' taken' : 'Tap when taken'],
      ['checkin', 'face', 'violet', 'Check-in', s.checkedIn ? 'Done today' : 'Energy and stress'], ['move', 'pulse', 'rose', 'Movement', w ? 'In progress' : 'Start a workout']];
    h += '<div class="tiles">' + tiles.map(function (t) { return '<button class="tile" data-act="fopen" data-id="' + t[0] + '">' + badge(t[1], t[2]) + '<span><b>' + t[3] + '</b><i>' + esc(t[4]) + '</i></span></button>'; }).join('') + '</div>';
    h += '<div class="chips morerow">' + MORE.slice(0, 3).map(function (t) { return '<button class="chip" data-act="ladd" data-id="' + t + '">' + esc(LS.TYPES[t].label) + '</button>'; }).join('') +
      '<button class="chip aq' + (moreOpen ? ' on' : '') + '" data-act="fmore">More' + ic('down') + '</button></div>';
    if (moreOpen) h += '<div class="chips morerow">' + MORE.slice(3).map(function (t) { return '<button class="chip" data-act="ladd" data-id="' + t + '">' + esc(LS.TYPES[t].label) + '</button>'; }).join('') + '</div>';

    var es = LS.forDay(S, d).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo'; });
    h += '<div class="glass card"><div class="between"><h2>' + (d === today() ? 'Today so far' : esc(nice(d))) + '</h2>' + (es.length ? '<span class="small muted">' + es.length + (es.length === 1 ? ' entry' : ' entries') + '</span>' : '') + '</div>';
    if (d !== today()) h += '<p class="small muted" style="margin-top:-4px">Opened from another screen. <button class="linkbtn" data-act="ltoday">Back to today</button></p>';
    if (!es.length) h += '<p class="muted small">' + (d === today() ? 'Nothing logged yet today.' : 'Nothing logged that day.') + '</p>';
    es.forEach(function (e) {
      var f = fmtEntry(e);
      if (e.type === 'food') f.detail = foodSub(e);
      if (e.type === 'supplement') f.detail = e.dose !== undefined ? e.dose + ' ' + (e.unit || '') : '';
      h += '<button class="erow" data-act="ledit" data-id="' + esc(e.id) + '">' + entryBadge(e) + '<span class="k"><b>' + esc(f.name) + '</b>' + (f.detail ? '<i>' + esc(f.detail) + '</i>' : '') + '</span><span class="t">' + esc(clock(e.at.slice(11))) + '</span></button>';
    });
    // A meal with two foods or more can be saved as a combo, so the whole meal logs with one tap.
    ['breakfast', 'lunch', 'dinner', 'snack'].forEach(function (m) {
      var names = []; es.forEach(function (e) { if (e.type === 'food' && e.meal === m && !e.combo && savedFood(e.name) && names.indexOf(e.name) < 0) names.push(e.name); });
      if (names.length >= 2 && !LS.combos(S).some(function (c) { return c.name.indexOf(': ' + names.join(' + ')) > 0; }))
        h += '<button class="chip" style="margin-top:10px" data-act="lsavecombo" data-id="' + m + '">Save this ' + m + ' as a one-tap meal</button>';
    });
    return h + '</div>';
  }

  /* ----- food: your usuals for this meal, one tap each ----- */
  function mealNow() { return foodMeal || LS.mealFor(+flowStamp().slice(11, 13)); }
  function usualFoods(meal) {
    var cut = SC.addDays(today(), -60), cnt = {}, low = function (x) { return String(x.name).toLowerCase(); };
    S.log.forEach(function (e) { if (e.type === 'food' && !e.del && e.meal === meal && e.day >= cut && e.name) cnt[low(e)] = (cnt[low(e)] || 0) + 1; });
    var q = LS.quick(S, 'food', 40);
    var top = q.filter(function (x) { return cnt[low(x)]; }).sort(function (a, b) { return (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || cnt[low(b)] - cnt[low(a)]; }).slice(0, 6), forMeal = top.length > 0;
    q.forEach(function (x) { if (top.length < 5 && top.indexOf(x) < 0) top.push(x); });
    return { top: top, rest: q.filter(function (x) { return top.indexOf(x) < 0; }).slice(0, 10), forMeal: forMeal };
  }
  function foodSub(x) { return [x.kcal !== undefined ? Math.round(x.kcal) + ' kcal' : '', x.protein !== undefined ? Math.round(x.protein) + ' g protein' : ''].filter(Boolean).join(' · ') || (x.unit ? (x.qty || 1) + ' ' + x.unit : 'No numbers saved'); }
  function viewFood() {
    var meal = mealNow(), u = usualFoods(meal), cmb = comboChips();
    foodAdded = foodAdded.filter(function (id) { var e = LS.find(S, id); return e && !e.del; });
    var added = foodAdded.map(function (id) { return LS.find(S, id); }), n = {}, kcal = 0;
    added.forEach(function (e) { var k = String(e.name).toLowerCase(); n[k] = (n[k] || 0) + 1; kcal += e.kcal || 0; });
    var h = flowHead('Food', cap(meal) + ' · ' + (flowAt ? whenLabel(flowAt) : (logDay || today()) === today() ? 'now' : nice(logDay, true)));
    h += '<div class="logsearch"><input id="lf-q" type="search" autocomplete="off" placeholder="Search, or say what you had" value="' + esc((fsearch && fsearch.q) || '') + '">' +
      '<button class="iconbtn sm" data-act="xvoice" aria-label="Say it">' + ICON.mic + '</button><button class="iconbtn sm" data-act="xscan" aria-label="Scan a barcode">' + ICON.scan + '</button></div>';
    if (voiceRes) h += voiceCard();
    if (fsearch) h += searchResults();
    if (u.top.length || cmb.length) {
      h += '<div class="kicker">' + (u.forMeal ? 'Your usual ' + { breakfast: 'breakfasts', lunch: 'lunches', dinner: 'dinners', snack: 'snacks' }[meal] : 'Your usuals') + '</div><div class="glass card lines">';
      cmb.forEach(function (c) {
        h += '<div class="line"><span class="k"><b>' + esc(c.name) + '</b><i>' + c.foods.length + ' foods, one tap</i></span><button class="addb" data-act="lcombo" data-id="' + esc(c.id) + '" aria-label="Add ' + esc(c.name) + '">' + ic('plus') + '</button></div>';
      });
      u.top.forEach(function (x) {
        var c = n[String(x.name).toLowerCase()];
        h += '<div class="line"><button class="k" data-act="ffopen" data-id="' + esc(x.id) + '"><b>' + (x.fav ? '★ ' : '') + esc(x.name) + '</b><i>' + esc(foodSub(x)) + (c > 1 ? ' · added ' + c + ' times' : '') + '</i></button>' +
          '<button class="addb' + (c ? ' done' : '') + '" data-act="lfood" data-id="' + esc(x.id) + '" aria-label="Add ' + esc(x.name) + '">' + ic(c ? 'check' : 'plus') + '</button></div>';
      });
      h += '</div>';
      if (u.rest.length) h += '<div class="kicker">Recent</div><div class="chips" style="margin-bottom:12px">' + u.rest.map(function (x) { return '<button class="chip" data-act="lfood" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>';
      h += '<p class="small muted">' + (!flowAt && (logDay || today()) < today() ? 'Adding to ' + esc(nice(logDay)) + '. Lumen asks for the time of each one, or set one time at the top.' : 'The plus adds it at your usual amount. Tap the name to change the amount first.') + '</p>';
    } else h += '<div class="glass card"><p class="small muted">Nothing saved yet. Search, scan a barcode or type a food in once, and it shows here for one tap next time.</p><button class="btn ghost" data-act="xfmanual">Type a food in</button></div>';
    if (added.length) h += '<div class="sbar"><span class="k"><b>' + added.length + ' added' + (kcal ? ' · ' + Math.round(kcal) + ' kcal' : '') + '</b><button class="linkbtn" data-act="ffundo">Undo last</button></span><button class="btn" data-act="fback">Done</button></div>';
    return h;
  }

  /* ----- supplements: tap each one, or take a whole group ----- */
  function suppGroup(x) {
    var hrs = []; S.log.forEach(function (e) { if (e.type === 'supplement' && !e.del && String(e.name).toLowerCase() === String(x.name).toLowerCase()) hrs.push(+e.at.slice(11, 13)); });
    if (!hrs.length) return 'Any time';
    hrs.sort(function (a, b) { return a - b; });
    var md = hrs[Math.floor(hrs.length / 2)];
    return md < 12 ? 'Morning' : md < 17 ? 'Afternoon' : 'Evening';
  }
  function suppTaken(d) { var m = {}; LS.forDay(S, d).forEach(function (e) { if (e.type === 'supplement') m[String(e.name).toLowerCase()] = e; }); return m; }
  function viewSupp() {
    var d = flowStamp().slice(0, 10), sup = LS.items(S, 'supplement'), tk = suppTaken(d), h = flowHead('Supplements', whenText());
    if (!sup.length) return h + '<div class="glass card"><p class="small muted">No supplements yet. Add one and it stays here, ready for one tap each day.</p><button class="btn" data-act="ladd" data-id="supplement">Add a supplement</button></div>';
    ['Morning', 'Afternoon', 'Evening', 'Any time'].forEach(function (g) {
      var list = sup.filter(function (x) { return suppGroup(x) === g; }), left = list.filter(function (x) { return !tk[String(x.name).toLowerCase()]; });
      if (!list.length) return;
      h += '<div class="glass card lines"><div class="between"><span class="kicker" style="margin:0">' + g + '</span>' + (suppEdit ? '' : !left.length ? '<span class="small ok">All taken</span>' : left.length > 1 ? '<button class="chip aq" data-act="fsuppall" data-id="' + g + '">Take all</button>' : '') + '</div>';
      list.forEach(function (x) {
        var e = tk[String(x.name).toLowerCase()];
        h += '<button class="line" data-act="' + (suppEdit ? 'fsuppdrop' : 'fsupp') + '" data-id="' + esc(x.id) + '"><span class="tick' + (e ? ' done' : '') + '">' + (e ? ic('check') : '') + '</span><span class="k"><b>' + esc(x.name) + '</b>' +
          (x.dose !== undefined ? '<i>' + esc(x.dose + ' ' + (x.unit || '')) + '</i>' : '') + '</span><span class="t' + (suppEdit ? ' bad' : ' ok') + '">' + (suppEdit ? 'Remove' : e ? esc(clock(e.at.slice(11))) : '') + '</span></button>';
      });
      h += '</div>';
    });
    h += '<div class="chips"><button class="chip" data-act="ladd" data-id="supplement">' + ic('plus') + 'Something else</button><button class="chip' + (suppEdit ? ' on' : '') + '" data-act="fsuppedit">' + (suppEdit ? 'Done editing' : 'Edit my list') + '</button></div>';
    h += '<p class="small muted" style="margin-top:12px">' + (suppEdit ? 'Removing one takes it off this list. What you already logged stays.' : 'One tap marks it taken' + (flowAt ? ' at the time above' : ' right now') + '. Tap again to take it back. Groups follow the time of day you usually take each one.') + '</p>';
    return h;
  }

  /* ----- check-in: energy and stress on two sliders, plain words underneath ----- */
  // The wording lives here so it can change without touching anything else. Sliders save 1 to 5; phrases save as tags.
  var CHECKIN = {
    energy: { label: 'Energy', ends: ['Drained', 'Wired'], steps: ['Drained', 'Low', 'Steady', 'Energized', 'Wired'] },
    stress: { label: 'Stress', ends: ['Calm', 'Overwhelmed'], steps: ['Calm', 'Mostly calm', 'Some stress', 'Stressed', 'Overwhelmed'] },
    phrases: ['Calm and steady', 'Focused', 'Content', 'Restless', 'On edge', 'Overwhelmed', 'Flat', 'Worn out'],
    sore: ['None', 'A little', 'Some', 'Sore', 'Very'],
    off: [['Headache'], ['Slept badly'], ['Getting sick', 'illness'], ['Stomach'], ['Pain', 'pain'], ['Injury', 'injury']]
  };
  function moodWord(e, s) {
    if (!e && !s) return 'Move a slider to place yourself';
    if (!e) return CHECKIN.stress.steps[s - 1];
    if (!s) return CHECKIN.energy.steps[e - 1];
    var en = e <= 2 ? 'Tired' : e >= 4 ? (e === 5 ? 'Wired' : 'Energized') : 'Steady', stt = s <= 2 ? 'calm' : s >= 4 ? (s === 5 ? 'overwhelmed' : 'stressed') : 'a little tense';
    return en + (e <= 2 && s <= 2 ? ' but ' : e >= 4 && s >= 4 ? ' and ' : ', ') + stt;
  }
  L._moodWord = moodWord;
  function slider(k) {
    var c = CHECKIN[k], v = ci[k];
    return '<div class="sld"><div class="between"><span class="kicker" style="margin:0">' + c.label + '</span><b id="ci-' + k + '-l">' + (v ? c.steps[v - 1] : 'Not set') + '</b></div>' +
      '<input type="range" id="ci-' + k + '" min="1" max="5" step="1" value="' + (v || 3) + '"' + (v ? '' : ' class="unset"') + ' aria-label="' + c.label + '">' +
      '<div class="between small muted"><span>' + c.ends[0] + '</span><span>' + c.ends[1] + '</span></div></div>';
  }
  function mapDot() { return ci.energy && ci.stress ? 'left:' + ((ci.stress - 1) * 25) + '%;bottom:' + ((ci.energy - 1) * 25) + '%' : 'display:none'; }
  function viewCheckin() {
    if (!ci) ci = { tags: [] };
    var h = flowHead('Check-in', whenText());
    h += '<div class="glass card">' + slider('energy') + slider('stress') +
      '<div class="moodmap"><div class="mapbox" aria-hidden="true"><i id="ci-dot" style="' + mapDot() + '"></i></div><div><span class="kicker" style="margin:0">Right now</span><b id="ci-word">' + esc(moodWord(ci.energy, ci.stress)) + '</b>' +
      '<i class="small muted">Up is more energy, right is more stress.</i></div></div></div>';
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Words that fit <i>pick any, or none</i></div><div class="chips">' + CHECKIN.phrases.map(function (p) {
      return '<button class="chip' + (has(ci.tags, p) ? ' on' : '') + '" data-act="fcitag" data-id="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div></div>';
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Soreness <i>optional</i></div><div class="scale5">' + CHECKIN.sore.map(function (w, i) {
      return '<button class="' + (ci.sore === i + 1 ? 'on' : '') + '" data-act="fcisore" data-id="' + (i + 1) + '">' + w + '</button>'; }).join('') + '</div>' +
      '<div class="kicker" style="margin:16px 0 10px">Anything off? <i>optional</i></div><div class="chips">' + CHECKIN.off.map(function (o) {
        return '<button class="chip' + (has(ci.tags, o[0]) ? ' on' : '') + '" data-act="fcitag" data-id="' + esc(o[0]) + '">' + esc(o[0]) + '</button>'; }).join('') +
      '<button class="chip' + (ci.noteOpen ? ' on' : '') + '" data-act="fcinote">' + ic('plus') + 'A note</button></div>' +
      (ci.noteOpen ? '<label class="field" style="margin-top:12px"><span>Note</span><textarea id="ci-note" rows="3">' + esc(ci.note || '') + '</textarea></label>' : '') + '</div>';
    return h + '<button class="btn" data-act="fcisave">Save check-in</button>';
  }
  // Moving a slider updates its word and the map in place: no re-render, so the thumb never jumps mid-drag.
  function ciInput(el) {
    var k = el.id === 'ci-energy' ? 'energy' : el.id === 'ci-stress' ? 'stress' : null;
    if (!k || !ci) return;
    ci[k] = Math.min(5, Math.max(1, Math.round(+el.value) || 3));
    if (el.classList) el.classList.remove('unset');
    var l = document.getElementById('ci-' + k + '-l'), w = document.getElementById('ci-word'), dot = document.getElementById('ci-dot');
    if (l) l.textContent = CHECKIN[k].steps[ci[k] - 1];
    if (w) w.textContent = moodWord(ci.energy, ci.stress);
    if (dot) dot.setAttribute('style', mapDot());
  }

  /* ----- movement: pick a type and the timer starts ----- */
  function lastCardio(name) { var hit = null; LS.ofType(S, 'cardio').forEach(function (e) { if (String(e.activity).toLowerCase() === name.toLowerCase()) hit = e; }); return hit; }
  function strengthDays() {
    var cut = SC.addDays(today(), -60), by = {}, seen = {}, out = [];
    LS.ofType(S, 'strength').forEach(function (e) { if (e.day >= cut) (by[e.day] = by[e.day] || []).push(e); });
    Object.keys(by).sort().reverse().forEach(function (d) {
      var keys = [], list = [];
      by[d].forEach(function (e) { var k = PR.keyOf(e); if (keys.indexOf(k) < 0) { keys.push(k); list.push(e); } });
      var sig = keys.slice().sort().join('||');
      if (!seen[sig]) { seen[sig] = 1; out.push({ day: d, list: list }); }
    });
    return out.reverse().slice(0, 4);   // the one done longest ago comes first: it is most likely next
  }
  function knownExercises() {
    var seen = {}, out = [];
    LS.ofType(S, 'strength').slice().reverse().forEach(function (e) { var k = PR.keyOf(e); if (!seen[k] && out.length < 16) { seen[k] = 1; out.push(e); } });
    return out;
  }
  function exName(x) { return x.exercise + (x.variant ? ' (' + x.variant + ')' : ''); }
  function viewMove() {
    var h = '<div class="fhdr"><button class="iconbtn" data-act="fback" aria-label="Close">' + ic(sPick ? 'back' : 'close') + '</button><h2>Movement</h2></div>';
    if (sPick) return h + strengthPick();
    h += '<h1 class="ftitle">Start a workout</h1><div class="tiles">' + CARDIO.map(function (c) {
      var l = lastCardio(c[0]);
      return '<button class="tile" data-act="fmstart" data-id="' + c[0] + '">' + badge(c[1], c[2]) + '<span><b>' + c[0] + '</b>' + (l ? '<i>Last: ' + Math.round(l.min) + ' min</i>' : '') + '</span></button>'; }).join('') + '</div>';
    var sd = strengthDays()[0];
    h += '<button class="tile wide" data-act="fstr">' + badge('lift', 'violet') + '<span><b>Strength</b><i>' + (sd ? 'Next up: ' + esc(sd.list.slice(0, 2).map(exName).join(', ')) + (sd.list.length > 2 ? ' and ' + (sd.list.length - 2) + ' more' : '') : 'Sets and reps, one tap per set') + '</i></span>' + CHEV + '</button>';
    h += '<div class="chips" style="margin-top:12px"><button class="chip' + (mvOther ? ' on' : '') + '" data-act="fmother">' + ic('plus') + 'Other type</button><button class="chip aq' + (mvPast ? ' on' : '') + '" data-act="fmpast">' + ic('clock') + 'Add one I already did</button></div>';
    if (mvOther) h += '<div class="glass card" style="margin-top:12px">' + fld('What are you doing?', inp('mv-name', '', ' placeholder="Pickleball, yoga, yard work"')) + '<button class="btn" data-act="fmgo">Start</button></div>';
    if (mvPast) h += '<div class="glass card" style="margin-top:12px"><p class="small muted">Type in a workout that is already done, with its own date and time.</p><div class="row2"><button class="btn ghost" data-act="ladd" data-id="cardio">Cardio</button><button class="btn ghost" data-act="ladd" data-id="strength">Strength</button></div></div>';
    return h + '<p class="small muted" style="margin-top:12px">Tap a type and the timer starts after a 3 second countdown.</p>';
  }
  function strengthPick() {
    var days = strengthDays(), known = sPick.known, h = '<h1 class="ftitle">Strength</h1>';
    sPick.days = days;
    if (days.length) {
      h += '<div class="kicker">Repeat a session</div><div class="glass card lines">';
      days.forEach(function (s, i) {
        h += '<button class="line" data-act="fsstart" data-id="' + i + '"><span class="k"><b>' + esc(s.list.slice(0, 3).map(exName).join(', ')) + (s.list.length > 3 ? ' +' + (s.list.length - 3) : '') + '</b><i>' + s.list.length + (s.list.length === 1 ? ' exercise' : ' exercises') + ' · last ' + esc(nice(s.day, true)) + '</i></span>' + CHEV + '</button>';
      });
      h += '</div>';
    }
    h += '<div class="kicker">' + (days.length ? 'Or pick exercises' : 'Pick exercises') + '</div><div class="glass card">';
    if (known.length) h += '<div class="chips" style="margin-bottom:12px">' + known.map(function (x, i) { return '<button class="chip' + (sPick.sel.indexOf(i) >= 0 ? ' on' : '') + '" data-act="fsx" data-id="' + i + '">' + esc(exName(x)) + '</button>'; }).join('') + '</div>';
    h += '<div class="logsearch" style="margin:0"><input id="sx-name" autocomplete="off" placeholder="New exercise, e.g. Bench press"><button class="iconbtn sm" data-act="fsadd" aria-label="Add exercise">' + ic('plus') + '</button></div>';
    h += '<button class="btn" data-act="fsgo"' + (sPick.sel.length ? '' : ' disabled') + '>Start' + (sPick.sel.length ? ' with ' + sPick.sel.length + (sPick.sel.length === 1 ? ' exercise' : ' exercises') : '') + '</button></div>';
    return h + '<p class="small muted">Each set is filled in from last time. You tap Set done, and change the numbers only when they changed.</p>';
  }

  /* ----- a workout in progress: kept in the saved state, so it survives the screen turning off or Lumen closing ----- */
  function wElapsed(w, now) { return Math.max(0, (w.endAt || w.pauseAt || now) - w.t0 - (w.paused || 0)); }
  function wStop(w, key, now) { if (w.pauseAt) { w.paused = (w.paused || 0) + now - w.pauseAt; w.pauseAt = null; } w[key] = now; }
  function startCardio(name) {
    name = String(name || '').trim().slice(0, 60);
    if (!name) { toast('Name the workout first'); return; }
    if (S.workout) { toast('Finish the workout in progress first'); return; }
    S.workout = { kind: 'cardio', activity: cap(name), t0: Date.now() + 3000 };
    flowReset(); wHide = false; save();
  }
  function planFor(x) {
    var last = null, key = PR.keyOf({ type: 'strength', exercise: x.exercise, variant: x.variant, mode: x.mode || 'total' });
    LS.ofType(S, 'strength').forEach(function (e) { if (PR.keyOf(e) === key) last = e; });
    var target = last ? last.sets.map(function (st) { var o = { reps: st.reps }; if (st.kg !== undefined) o.kg = st.kg; if (st.side) o.side = st.side; return o; }) : [{ reps: 8 }, { reps: 8 }, { reps: 8 }];
    return { exercise: x.exercise, variant: x.variant || '', mode: x.mode || 'total', target: target, fresh: !last, done: [], cur: { reps: target[0].reps, kg: target[0].kg } };
  }
  function startStrength(list) {
    if (S.workout) { toast('Finish the workout in progress first'); return; }
    if (!list.length) { toast('Pick at least one exercise'); return; }
    S.workout = { kind: 'strength', t0: Date.now(), i: 0, ex: list.map(planFor) };
    flowReset(); wHide = false; save();
  }
  function kgStep(x) {
    var st = (HB.settings(S).steps || {})[PR.keyOf({ type: 'strength', exercise: x.exercise, variant: x.variant, mode: x.mode })];
    return st && st.loadStepKg > 0 ? st.loadStepKg : S.units === 'us' ? LS.fromUS(5, 'kg') : 2.5;
  }
  function loadUnit(x) { return LS.shownUnit('kg', S.units) + (x.mode === 'perHand' ? ' per hand' : ''); }
  function curSet(x) { var t = x.target[x.done.length] || x.done[x.done.length - 1] || x.target[x.target.length - 1]; return { reps: t.reps, kg: t.kg }; }
  function nextOpen(w) { for (var k = 1; k <= w.ex.length; k++) { var j = (w.i + k) % w.ex.length; if (w.ex[j].done.length < w.ex[j].target.length) return j; } return -1; }
  function effortChips(w) {
    return '<div class="glass card"><div class="kicker" style="margin:0 0 10px">How hard was it? <i>optional</i></div><div class="scale5 three">' + [['easy', 'Easy'], ['mod', 'Moderate'], ['hard', 'Hard']].map(function (o) {
      return '<button class="' + (w.effort === o[0] ? 'on' : '') + '" data-act="fweffort" data-id="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
  }
  function finishTail(w, label) {
    var h = effortChips(w) + '<div class="chips"><button class="chip' + (w.noteOpen ? ' on' : '') + '" data-act="fwnote">' + ic('plus') + 'Add a note</button>' +
      (w.kind === 'cardio' ? '<button class="chip' + (w.retype ? ' on' : '') + '" data-act="fwretype">Change type</button>' : '') + '<button class="chip" data-act="fwresume">Keep going</button></div>';
    if (w.retype) h += '<div class="chips" style="margin-top:10px">' + CARDIO.map(function (c) { return '<button class="chip' + (w.activity === c[0] ? ' on' : '') + '" data-act="fwtype" data-id="' + c[0] + '">' + c[0] + '</button>'; }).join('') + '</div>';
    if (w.noteOpen) h += '<label class="field" style="margin-top:12px"><span>Note</span><textarea id="wf-note" rows="2">' + esc(w.note || '') + '</textarea></label>';
    return h + '<button class="btn" data-act="fwsave">' + label + '</button><button class="btn danger" data-act="fwdrop">Discard</button>';
  }
  function viewWorkout() {
    var w = S.workout, now = Date.now(), el = wElapsed(w, now), cio = w.kind === 'strength' ? ['lift', 'violet'] : cardioIcon(w.activity), name = w.kind === 'strength' ? 'Strength' : w.activity;
    if (now < w.t0) return '<div class="wlive"><div class="whead">' + badge(cio[0], cio[1]) + '<span class="k"><b>' + esc(name) + '</b><i>Get ready</i></span></div><div class="bigtime count" id="wcount">' + Math.ceil((w.t0 - now) / 1000) + '</div>' +
      '<button class="btn ghost" data-act="fwcancel">Cancel</button></div>';
    var start = stampOf(w.t0), range = (start.slice(0, 10) === today() ? 'Today' : nice(start.slice(0, 10), true)) + ', ' + clock(start.slice(11)) + ' to ' + clock(stampOf(w.endAt || now).slice(11));
    if (w.kind === 'cardio') {
      if (w.endAt) {
        return '<div class="fhdr"><h2>' + esc(name) + ' finished</h2></div><div class="glass card wdone">' + badge(cio[0], cio[1]) + '<div class="bigtime sm">' + mmss(el) + '</div>' +
          '<details class="more"><summary>' + esc(range) + '</summary>' + whenField(start) + fld('Minutes', inp('wf-min', Math.max(1, Math.round(el / 60000)), ' type="number" inputmode="numeric"')) + '</details></div>' +
          finishTail(w, 'Save workout');
      }
      return '<div class="wlive"><div class="whead">' + badge(cio[0], cio[1]) + '<span class="k"><b>' + esc(name) + '</b><i>Started ' + esc(clock(start.slice(11))) + '</i></span><span class="chip rec' + (w.pauseAt ? ' off' : '') + '"><i></i>' + (w.pauseAt ? 'Paused' : 'Recording') + '</span></div>' +
        '<div class="bigtime" id="wtime">' + mmss(el) + '</div><p class="small muted" style="text-align:center">elapsed</p>' +
        '<div class="wbtns"><button data-act="' + (w.pauseAt ? 'fwgo' : 'fwpause') + '"><span class="rbtn aq">' + ic(w.pauseAt ? 'play' : 'pause') + '</span>' + (w.pauseAt ? 'Resume' : 'Pause') + '</button>' +
        '<button data-act="fwend"><span class="rbtn rose">' + ic('stop') + '</span>End</button></div>' +
        '<p class="small muted" style="text-align:center">The timer keeps counting with the screen off or Lumen closed.</p>' +
        '<div class="chips" style="justify-content:center;margin-top:14px"><button class="chip" data-act="fwhide">Log something else</button></div></div>';
    }
    // strength
    if (w.endAt) {
      var rows = w.ex.filter(function (x) { return x.done.length; }), h0 = '<div class="fhdr"><h2>Workout finished</h2></div><div class="glass card wdone">' + badge('lift', 'violet') + '<div class="bigtime sm">' + mmss(el) + '</div><p class="small muted">' + esc(range) + '</p></div>';
      h0 += '<div class="glass card lines">' + (rows.length ? rows.map(function (x) { return '<div class="line"><span class="k"><b>' + esc(exName(x)) + '</b><i>' + esc(setsText({ sets: x.done, mode: x.mode })) + '</i></span></div>'; }).join('') : '<p class="small muted">No sets done, so there is nothing to save yet.</p>') + '</div>';
      return h0 + finishTail(w, 'Save workout');
    }
    var x = w.ex[w.i], c = x.cur, n = x.done.length, full = n >= x.target.length, t = x.target[n], same = t && t.reps === c.reps && t.kg === c.kg, nx = nextOpen(w);
    var h = '<div class="whead">' + badge('lift', 'violet') + '<span class="k"><b>Strength</b><i><span id="wtime">' + mmss(el) + '</span> · exercise ' + (w.i + 1) + ' of ' + w.ex.length + '</i></span><button class="chip bad" data-act="fwend">End</button></div>';
    h += '<div class="glass card"><div class="between"><h2 style="margin:0">' + esc(exName(x)) + '</h2>' + (w.lastSet ? '<span class="chip restchip">Rest <b id="wrest">' + mmss(now - w.lastSet) + '</b></span>' : '') + '</div>' +
      '<p class="small muted" style="margin:4px 0 8px">' + (x.fresh ? 'First time logging this. Set the numbers once and Lumen remembers them.' : 'Last time: ' + esc(setsText({ sets: x.target, mode: x.mode }))) + '</p>';
    x.done.forEach(function (st, i) {
      h += '<button class="line setrow" data-act="fsundo" data-id="' + i + '" aria-label="Take back set ' + (i + 1) + '"><span class="t">Set ' + (i + 1) + '</span><span class="k"><b>' + (st.kg !== undefined ? toShow({ unit: 'kg' }, st.kg) + ' ' + LS.shownUnit('kg', S.units) + ' × ' : '') + st.reps + '</b></span><span class="tick done">' + ic('check') + '</span></button>';
    });
    if (full && n) h += '<button class="btn" data-act="' + (nx >= 0 ? 'fsnext' : 'fwend') + '">' + (nx >= 0 ? 'Next: ' + esc(exName(w.ex[nx])) : 'Finish workout') + '</button>';
    h += '<div class="setbox"><div class="between"><span class="kicker" style="margin:0;color:var(--aqua)">' + (full && n ? 'Extra set' : 'Set ' + (n + 1)) + '</span><span class="small muted">' + (same && !x.fresh ? 'same as last time' : x.mode === 'perHand' ? 'each hand' : '') + '</span></div><div class="stp2">' +
      (x.mode === 'bodyweight' ? '' : '<div class="stp"><button data-act="fskg" data-id="-" aria-label="Less weight">−</button><span><b>' + (c.kg !== undefined ? toShow({ unit: 'kg' }, c.kg) : '–') + '</b><i>' + esc(LS.shownUnit('kg', S.units)) + '</i></span><button data-act="fskg" data-id="+" aria-label="More weight">+</button></div>') +
      '<div class="stp"><button data-act="fsreps" data-id="-" aria-label="Fewer reps">−</button><span><b>' + c.reps + '</b><i>reps</i></span><button data-act="fsreps" data-id="+" aria-label="More reps">+</button></div></div>' +
      '<button class="btn' + (full && n ? ' ghost' : '') + '" data-act="fsdone">' + ic('check') + 'Set done</button></div></div>';
    if (w.ex.length > 1) {
      h += '<div class="glass card lines"><div class="kicker" style="margin:0 0 6px">Up next</div>';
      w.ex.forEach(function (o, j) {
        if (j === w.i) return;
        h += '<button class="line" data-act="fsjump" data-id="' + j + '"><span class="k"><b>' + esc(exName(o)) + '</b><i>' + (o.done.length ? o.done.length + ' of ' + Math.max(o.target.length, o.done.length) + ' sets done' : o.fresh ? 'New' : esc(setsText({ sets: o.target, mode: o.mode }))) + '</i></span>' + (o.done.length >= o.target.length ? '<span class="tick done">' + ic('check') + '</span>' : CHEV) + '</button>';
      });
      h += '</div>';
    }
    h += '<div class="chips"><button class="chip' + (w.addOpen ? ' on' : '') + '" data-act="fsaddopen">' + ic('plus') + 'Add exercise</button>' + (nx >= 0 && !full ? '<button class="chip" data-act="fsnext">Skip this one</button>' : '') +
      (x.mode !== 'bodyweight' ? '<button class="chip" data-act="fsmode">' + (x.mode === 'perHand' ? 'Counting per hand' : 'Counting total weight') + '</button>' : '') + '<button class="chip" data-act="fwhide">Log something else</button></div>';
    if (w.addOpen) h += '<div class="logsearch" style="margin-top:12px"><input id="sx-name" autocomplete="off" placeholder="Exercise name"><button class="iconbtn sm" data-act="fsaddlive" aria-label="Add exercise">' + ic('plus') + '</button></div>';
    return h;
  }
  function wTick() {
    var w = S.workout;
    if (!w) { clearInterval(wTimer); wTimer = null; return; }
    var now = Date.now(), c = document.getElementById('wcount'), t = document.getElementById('wtime'), r = document.getElementById('wrest');
    if (c) { if (now >= w.t0) { haptic(); render(); } else c.textContent = Math.ceil((w.t0 - now) / 1000); return; }
    if (t) t.textContent = mmss(wElapsed(w, now));
    if (r && w.lastSet) r.textContent = mmss(now - w.lastSet);
  }
  var EFFORT = { cardio: { easy: 3, mod: 6, hard: 9 }, strength: { easy: 6, mod: 8, hard: 9 } };
  function saveWorkout() {
    var w = S.workout, start = stampOf(w.t0), done = [], eff = w.effort ? EFFORT[w.kind][w.effort] : undefined;
    if (w.kind === 'cardio') {
      var at = document.getElementById('lf-at') ? readWhen({ at: start }) : start, mins = parseFloat(val('wf-min'));
      done.push(LS.add(S, 'cardio', { activity: w.activity, min: mins >= 1 ? mins : Math.max(1, Math.round(wElapsed(w, Date.now()) / 60000)), effort: eff, note: w.note, source: 'manual' }, { at: at }));
    } else {
      var rows = w.ex.filter(function (x) { return x.done.length; });
      if (!rows.length) { toast('No sets done yet. Keep going, or discard it.'); return; }
      rows.forEach(function (x) { done.push(LS.add(S, 'strength', { exercise: x.exercise, variant: x.variant, mode: x.mode, sets: x.done, effort: eff, note: w.note }, { at: start })); });
    }
    S.workout = null; wHide = false; save(); haptic(); render();
    toastUndo((w.kind === 'cardio' ? w.activity : done.length + (done.length === 1 ? ' exercise' : ' exercises')) + ' saved', function () { done.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
  }

  function flowAct(a, id) {
    try {
      var w = S.workout, now = Date.now(), nt = document.getElementById('ci-note'), wn = document.getElementById('wf-note');
      if (nt && ci) ci.note = nt.value;
      if (wn && w) w.note = wn.value;
      if (a === 'fopen') { flowReset(); logType = logEdit = null; fsearch = null; voiceRes = null; flow = id; if (id === 'move' && w) wHide = false; }
      else if (a === 'fback') { if (sPick) sPick = null; else flowReset(); }
      else if (a === 'fmore') moreOpen = !moreOpen;
      else if (a === 'fwhen') flowWhen = !flowWhen;
      else if (a === 'fwhenok') { flowAt = readWhen(null); flowWhen = false; }
      else if (a === 'fwhennow') { flowAt = null; foodMeal = null; flowWhen = false; }
      else if (a === 'ffmeal') { foodMeal = id; keepInputs(); return true; }
      else if (a === 'ffopen') openSavedFood(id);
      else if (a === 'ffundo') { var last = foodAdded.pop(); if (last) { LS.remove(S, last); save(); } }
      else if (a === 'fsupp' || a === 'fsuppdrop' || a === 'fsuppall') {
        var at = flowStamp(), tk = suppTaken(at.slice(0, 10)), sup = LS.items(S, 'supplement');
        if (a === 'fsuppall') {
          var got = [];
          sup.forEach(function (x) { if (suppGroup(x) === id && !tk[String(x.name).toLowerCase()]) got.push(LS.add(S, 'supplement', { name: x.name, dose: x.dose, unit: x.unit }, { at: at })); });
          save(); haptic(); render();
          if (got.length) toastUndo(got.length + ' taken', function () { got.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
          return true;
        }
        var it = sup.filter(function (x) { return x.id === id; })[0];
        if (!it) return true;
        if (a === 'fsuppdrop') { LS.dropItem(S, 'supplement', id); save(); }
        else { var was = tk[String(it.name).toLowerCase()]; if (was) LS.remove(S, was.id); else LS.add(S, 'supplement', { name: it.name, dose: it.dose, unit: it.unit }, { at: at }); save(); }
      }
      else if (a === 'fsuppedit') suppEdit = !suppEdit;
      else if (a === 'fcitag') { var ti = ci.tags.indexOf(id); if (ti >= 0) ci.tags.splice(ti, 1); else ci.tags.push(id); }
      else if (a === 'fcisore') ci.sore = ci.sore === +id ? undefined : +id;
      else if (a === 'fcinote') ci.noteOpen = !ci.noteOpen;
      else if (a === 'fcisave') {
        if (!ci.energy && !ci.stress && !ci.tags.length) { toast('Move a slider or pick a word first'); return true; }
        var issue; CHECKIN.off.forEach(function (o) { if (o[1] && has(ci.tags, o[0]) && (!issue || o[1] === 'injury' || o[1] === 'illness' && issue === 'pain')) issue = o[1]; });
        var me = LS.add(S, 'mood', { energy: ci.energy, stress: ci.stress, sore: ci.sore, tags: ci.tags, issue: issue, note: ci.note }, { at: flowStamp() });
        flowReset(); save(); haptic(); render();
        toastUndo(loggedText(me), function () { LS.remove(S, me.id); save(); render(); toast('Taken back'); });
        return true;
      }
      else if (a === 'fmstart') startCardio(id);
      else if (a === 'fmother') { mvOther = !mvOther; mvPast = false; }
      else if (a === 'fmpast') { mvPast = !mvPast; mvOther = false; }
      else if (a === 'fmgo') startCardio(val('mv-name'));
      else if (a === 'fstr') sPick = { known: knownExercises(), sel: [] };
      else if (a === 'fsstart') { var sd = sPick && sPick.days && sPick.days[+id]; if (sd) startStrength(sd.list); }
      else if (a === 'fsx') { var si = sPick.sel.indexOf(+id); if (si >= 0) sPick.sel.splice(si, 1); else sPick.sel.push(+id); }
      else if (a === 'fsadd') { var nm = val('sx-name'); if (!nm) { toast('Type the exercise name first'); return true; } sPick.known.push({ exercise: cap(nm).slice(0, 80), mode: 'total' }); sPick.sel.push(sPick.known.length - 1); }
      else if (a === 'fsgo') startStrength(sPick.sel.map(function (i) { return sPick.known[i]; }));
      else if (a === 'fwshow') { wHide = false; flowReset(); logType = logEdit = null; }
      else if (a === 'fwhide') wHide = true;
      else if (!w) return false;
      else if (a === 'fwcancel' || a === 'fwdrop') {
        if (a === 'fwdrop' && !confirm('Discard this workout? Nothing from it is saved.')) return true;
        S.workout = null; save();
      }
      else if (a === 'fwpause') { w.pauseAt = now; save(); }
      else if (a === 'fwgo') { wStop(w, 'pauseAt', now); w.pauseAt = null; save(); }
      else if (a === 'fwend') { wStop(w, 'endAt', now); save(); }
      else if (a === 'fwresume') { w.paused = (w.paused || 0) + now - w.endAt; w.endAt = null; w.retype = false; save(); }
      else if (a === 'fweffort') { w.effort = w.effort === id ? undefined : id; keepInputs(); return true; }
      else if (a === 'fwnote') { w.noteOpen = !w.noteOpen; keepInputs(); return true; }
      else if (a === 'fwretype') { w.retype = !w.retype; keepInputs(); return true; }
      else if (a === 'fwtype') { w.activity = id; w.retype = false; save(); keepInputs(); return true; }
      else if (a === 'fwsave') { saveWorkout(); return true; }
      else if (w.kind !== 'strength') return false;
      else {
        var x = w.ex[w.i];
        if (a === 'fskg') { var st = kgStep(x), kg = (x.cur.kg || 0) + (id === '+' ? st : -st); x.cur.kg = kg > 0.01 ? Math.round(kg * 1000) / 1000 : undefined; }
        else if (a === 'fsreps') x.cur.reps = Math.max(1, Math.min(200, x.cur.reps + (id === '+' ? 1 : -1)));
        else if (a === 'fsdone') { var o = { reps: x.cur.reps }; if (x.mode !== 'bodyweight' && x.cur.kg !== undefined) o.kg = x.cur.kg; x.done.push(o); w.lastSet = now; if (x.done.length < x.target.length) { var tp = x.target[x.done.length - 1], nc = curSet(x); if (tp && o.kg !== undefined && o.kg !== tp.kg) nc.kg = o.kg; x.cur = nc; } }
        else if (a === 'fsundo') { x.done.splice(+id, 1); }
        else if (a === 'fsnext') { var nx = nextOpen(w); if (nx >= 0) w.i = nx; }
        else if (a === 'fsjump') { if (w.ex[+id]) w.i = +id; }
        else if (a === 'fsmode') x.mode = x.mode === 'perHand' ? 'total' : 'perHand';
        else if (a === 'fsaddopen') w.addOpen = !w.addOpen;
        else if (a === 'fsaddlive') { var en = val('sx-name'); if (!en) { toast('Type the exercise name first'); return true; } w.ex.push(planFor({ exercise: cap(en).slice(0, 80) })); w.addOpen = false; if (x.done.length >= x.target.length || !x.done.length && w.ex.length === 2 && false) w.i = w.ex.length - 1; }
        else return false;
        save();
      }
    } catch (err) { toast(err.message); return true; }
    haptic(); render(); return true;
  }
  L._wShift = function (ms) { if (S.workout) S.workout.t0 -= ms; };

  /* ---------- habits and to-dos (tab "Habits") ---------- */
  var habDay = null, habEdit = null, todoEdit = null, todoList = '';
  var WDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function hm2(min) { return (min < 600 ? '0' : '') + Math.floor(min / 60) + ':' + (min % 60 < 10 ? '0' : '') + (min % 60); }
  function parseTimes(s) { return String(s || '').split(/[,\s]+/).map(function (x) { var m = x.match(/^(\d{1,2}):(\d\d)$/); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; }).filter(function (x) { return x !== null; }); }
  function dayChips(prefix, mask) { return '<div class="chips">' + WDAYS.map(function (w, i) { return '<button class="chip' + (mask & (1 << i) ? ' on' : '') + '" data-act="hwday" data-id="' + prefix + i + '">' + w + '</button>'; }).join('') + '</div>'; }
  function sel(id, opts, cur) { return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function fld(label, inner) { return '<label class="field"><span>' + label + '</span>' + inner + '</label>'; }
  function inp(id, v, extra) { return '<input id="' + id + '" autocomplete="off" value="' + esc(v === undefined || v === null ? '' : v) + '"' + (extra || '') + '>'; }

  function viewHabits() {
    var d = habDay || (habDay = HB.today(S)), td = HB.today(S);
    if (habEdit) return habitForm();
    if (todoEdit) return todoForm();
    var h = '<div class="hdr"><button class="iconbtn" data-act="hprev">' + ICON.prev + '</button>' +
      '<h1 style="text-align:center">' + esc(nice(d)) + '<span class="sub">Habits and to-dos</span></h1>' +
      '<button class="iconbtn" data-act="hnext"' + (d >= td ? ' disabled' : '') + '>' + ICON.next + '</button></div>';
    var list = HB.habitsFor(S, d);
    h += '<div class="glass card"><h2>Habits</h2>';
    if (!list.length) h += '<p class="muted small">No habits yet. Add one below, or bring yours over from the Habits app in Data.</p>';
    var tod = null;
    list.forEach(function (x) {
      var H = x.h;
      if (H.tod !== tod && list.some(function (y) { return y.h.tod !== 'anytime'; })) { tod = H.tod; h += '<div class="kicker" style="margin:12px 2px 4px">' + esc(H.tod[0].toUpperCase() + H.tod.slice(1)) + '</div>'; }
      var state = H.avoid ? (x.value ? x.value + ' slip' + (x.value > 1 ? 's' : '') : 'clean') : x.skipped ? 'skipped' : !x.scheduled ? 'rest day' :
        H.kind === 'check' ? (x.target > 1 ? x.value + '/' + x.target : x.done ? 'done' : '') : (Math.round(x.value * 10) / 10) + ' / ' + H.goal + ' ' + (H.unit || '');
      var sub = [];
      if (x.week !== null) sub.push(H.sched === 'weekTotal' ? Math.round(x.week * 100) + '% of the week' : Math.round(x.week * H.perWeek) + ' of ' + H.perWeek + ' this week');
      if (x.streak > 1) sub.push(x.streak + (x.week !== null ? ' weeks' : H.avoid ? ' days clean' : '-day streak'));
      h += '<div class="row"><button class="check' + (x.done && !H.avoid && x.value ? ' on' : '') + '" data-act="htap" data-id="' + esc(H.id) + '" aria-label="Tap"></button>' +
        '<button class="k entry" data-act="hedit" data-id="' + esc(H.id) + '"><b>' + esc((H.emoji ? H.emoji + ' ' : '') + H.name) + '</b>' + (sub.length ? '<i>' + esc(sub.join(' · ')) + '</i>' : '') + '</button>' +
        '<span class="v">' + esc(state) + '</span></div>';
    });
    h += '<button class="btn ghost" data-act="hnew" style="margin-top:12px">New habit</button></div>';

    var T = HB.todosFor(S, d), lists = LS.items(S, 'list');
    function inList(t) { return !todoList || (t.list || '') === todoList; }
    h += '<div class="glass card"><h2>To-dos</h2>';
    if (lists.length) h += '<div class="chips" style="margin-bottom:8px"><button class="chip' + (!todoList ? ' on' : '') + '" data-act="tlist" data-id="">All</button>' + lists.map(function (l) { return '<button class="chip' + (todoList === l.id ? ' on' : '') + '" data-act="tlist" data-id="' + esc(l.id) + '">' + esc(l.name) + '</button>'; }).join('') + '</div>';
    [['overdue', 'Late'], ['today', 'Today'], ['upcoming', 'Coming up'], ['anytime', 'Anytime'], ['done', 'Done']].forEach(function (sec) {
      var items = T[sec[0]].filter(inList);
      if (sec[0] === 'upcoming') items = items.filter(function (t) { return t.due <= HB.addDays(d, 14); });
      if (!items.length) return;
      h += '<div class="kicker" style="margin:12px 2px 4px">' + sec[1] + '</div>';
      items.forEach(function (t) {
        var bits = [];
        if (t.due && sec[0] !== 'today') bits.push(nice(t.due, true));
        if (t.time >= 0) bits.push(hm2(t.time));
        if (t.repeat && t.repeat !== 'none') bits.push('repeats');
        if (t.quest) bits.push('side quest' + (t.lastDone === d && t.todayCount ? ' · ' + t.todayCount + '× today' : ''));
        if (t.subtasks && t.subtasks.length) bits.push(t.subtasks.filter(function (s) { return s.done; }).length + '/' + t.subtasks.length);
        if (!todoList && t.list) { var L = HB.findItem(S, 'list', t.list); if (L) bits.push(L.name); }
        h += '<div class="row"><button class="check' + (t.done ? ' on' : '') + '" data-act="tdone" data-id="' + esc(t.id) + '" aria-label="Done"></button>' +
          '<button class="k entry" data-act="tedit" data-id="' + esc(t.id) + '"><b>' + (t.flagged ? '⚑ ' : '') + esc(t.name) + '</b>' + (bits.length ? '<i>' + esc(bits.join(' · ')) + '</i>' : '') + '</button>' +
          (t.quest && t.lastDone === d && t.todayCount ? '<button class="x" data-act="tundo" data-id="' + esc(t.id) + '" aria-label="Undo">↺</button>' : '') + '</div>';
      });
    });
    h += fld('Quick add', inp('tquick', '', ' placeholder="New to-do"')) + '<button class="btn ghost" data-act="tquick">Add</button><button class="btn ghost" data-act="tnew">New to-do with details</button>';
    h += '<details style="margin-top:10px"><summary class="small muted">Lists</summary>' + fld('New list', inp('tnewlist', '')) +
      '<button class="btn ghost" data-act="tnewlist">Add list</button><button class="btn ghost" data-act="tnewcheck">Add checklist (shopping style)</button></details></div>';
    return h;
  }

  function habitForm() {
    var H = habEdit === 'new' ? HB.habit({ name: '' }) : HB.habit(HB.findItem(S, 'habit', habEdit) || {});
    var mask = habitForm.mask === undefined ? H.days : habitForm.mask;
    var h = '<div class="glass card"><h2>' + (habEdit === 'new' ? 'New habit' : 'Edit habit') + '</h2>';
    h += fld('Name', inp('hf-name', H.name)) + fld('Emoji <i>optional</i>', inp('hf-emoji', H.emoji));
    h += fld('Type', sel('hf-kind', [['check', 'Tick it off'], ['amount', 'Count toward a goal'], ['timer', 'Minutes toward a goal']], H.kind));
    h += fld('Goal (for count and minutes)', inp('hf-goal', H.goal, ' type="number" inputmode="decimal" step="any"')) + fld('Unit <i>optional</i>', inp('hf-unit', H.unit)) +
      fld('Each tap adds', inp('hf-step', H.step, ' type="number" inputmode="decimal" step="any"')) + fld('Times a day (tick habits)', inp('hf-perday', H.perDay, ' type="number" inputmode="numeric"'));
    h += fld('When', sel('hf-sched', [['daily', 'Every day'], ['days', 'On some weekdays'], ['perWeek', 'Some days a week'], ['weekTotal', 'Weekly total']], H.sched));
    h += '<div class="field"><span>Weekdays (for "On some weekdays")</span>' + dayChips('h', mask) + '</div>';
    h += fld('Days a week (for "Some days a week")', inp('hf-perweek', H.perWeek, ' type="number" inputmode="numeric"'));
    h += fld('Time of day', sel('hf-tod', [['anytime', 'Anytime'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']], H.tod));
    h += fld('Reminders <i>times like 08:00, 20:30</i>', inp('hf-remind', (H.remind || []).map(hm2).join(', ')));
    h += toggle('hfavoid', habitForm.avoid === undefined ? H.avoid : habitForm.avoid, 'A habit to avoid', 'Tap when you slip. A clean day keeps the streak.');
    h += fld('Slips a day that still count as fine', inp('hf-limit', H.limit, ' type="number" inputmode="numeric"'));
    h += toggle('hfess', habitForm.ess === undefined ? H.essential : habitForm.ess, 'Essential', 'Still counts on gentle days.');
    h += '<button class="btn" data-act="hsave">Save</button><button class="btn ghost" data-act="hcancel">Cancel</button>';
    if (habEdit !== 'new') {
      var sk = (H.skips || []).indexOf(habDay) >= 0;
      h += '<button class="btn ghost" data-act="hskip">' + (sk ? 'Unskip ' : 'Skip ') + esc(nice(habDay).toLowerCase() === 'today' ? 'today' : nice(habDay, true)) + '</button>';
      h += '<button class="btn ghost" data-act="harchive">' + (H.archived ? 'Bring back' : 'Archive') + '</button><button class="btn danger" data-act="hdelete">Delete habit</button>';
    }
    return h + '</div>';
  }
  function readHabitForm() {
    function num(id) { var v = val(id); return v === '' ? undefined : v; }
    var H = HB.findItem(S, 'habit', habEdit) || {};
    return { id: habEdit === 'new' ? undefined : habEdit, name: val('hf-name'), emoji: val('hf-emoji'), kind: val('hf-kind') || 'check', goal: num('hf-goal'), unit: val('hf-unit'),
      step: num('hf-step'), perDay: num('hf-perday'), sched: val('hf-sched') || 'daily', days: habitForm.mask === undefined ? (H.days || 127) : habitForm.mask || 127,
      perWeek: num('hf-perweek'), tod: val('hf-tod') || 'anytime', remind: parseTimes(val('hf-remind')),
      avoid: habitForm.avoid === undefined ? !!H.avoid : habitForm.avoid, limit: num('hf-limit'), essential: habitForm.ess === undefined ? !!H.essential : habitForm.ess,
      created: H.created || HB.today(S) };
  }

  function todoForm() {
    var t = todoEdit === 'new' ? { name: '', repeat: 'none', every: 1, days: 127, time: -1 } : HB.findItem(S, 'todo', todoEdit) || {};
    var mask = todoForm.mask === undefined ? (t.days || 127) : todoForm.mask, lists = LS.items(S, 'list');
    var flags = todoForm.flags || (todoForm.flags = { remind: !!t.remind, fromCompletion: !!t.fromCompletion, quest: !!t.quest, flagged: !!t.flagged });
    var h = '<div class="glass card"><h2>' + (todoEdit === 'new' ? 'New to-do' : 'Edit to-do') + '</h2>';
    h += fld('To-do', inp('tf-name', t.name)) + fld('Notes <i>optional</i>', '<textarea id="tf-notes" rows="3">' + esc(t.notes || '') + '</textarea>');
    if (lists.length) h += fld('List', sel('tf-list', [['', 'To-do']].concat(lists.map(function (l) { return [l.id, l.name]; })), t.list || todoList || ''));
    h += fld('Due <i>optional</i>', inp('tf-due', t.due, ' type="date"')) + fld('Time <i>optional</i>', inp('tf-time', t.time >= 0 ? hm2(t.time) : '', ' type="time"'));
    h += toggle('tfremind', flags.remind, 'Remind me at that time', '');
    h += fld('Repeat', sel('tf-repeat', [['none', 'No'], ['days', 'Every N days'], ['weeks', 'Every N weeks'], ['months', 'Every N months'], ['years', 'Every N years'],
      ['weekdays', 'On weekdays'], ['monthDays', 'On days of the month'], ['quarter', 'Each quarter'], ['year', 'Each year']], t.repeat || 'none'));
    h += fld('N (for "Every N")', inp('tf-every', t.every || 1, ' type="number" inputmode="numeric"'));
    h += '<div class="field"><span>Weekdays (for "On weekdays")</span>' + dayChips('t', mask) + '</div>';
    h += fld('Days of the month <i>like 1, 15, last</i>', inp('tf-mdays', (t.monthDays || []).map(function (x) { return x === 0 ? 'last' : x; }).join(', ')));
    h += toggle('tffrom', flags.fromCompletion, 'Count from when I finish it', 'Otherwise it keeps to its schedule.');
    h += toggle('tfquest', flags.quest, 'Side quest', 'No due date, stays available after you do it, can be done many times a day.');
    h += toggle('tfflag', flags.flagged, 'Flag it', '');
    h += fld('Steps <i>one per line</i>', '<textarea id="tf-subs" rows="3">' + esc((t.subtasks || []).map(function (s) { return s.text; }).join('\n')) + '</textarea>');
    h += '<button class="btn" data-act="tsave">Save</button><button class="btn ghost" data-act="tcancel">Cancel</button>';
    if (todoEdit !== 'new') h += (t.done ? '' : '<button class="btn ghost" data-act="tsnooze">Later today (3 hours)</button>') + '<button class="btn danger" data-act="tdelete">Delete to-do</button>';
    return h + '</div>';
  }
  function readTodoForm() {
    var t = HB.findItem(S, 'todo', todoEdit) || {}, F = todoForm.flags || {}, tm = parseTimes(val('tf-time'));
    var old = {}; (t.subtasks || []).forEach(function (s) { old[s.text] = s.done; });
    return { id: todoEdit === 'new' ? undefined : todoEdit, name: val('tf-name'), notes: val('tf-notes'), list: val('tf-list') || (todoEdit === 'new' ? todoList : t.list || ''),
      due: val('tf-due'), time: tm.length ? tm[0] : -1, remind: !!F.remind && tm.length > 0, repeat: val('tf-repeat') || 'none', every: val('tf-every') || 1,
      days: todoForm.mask === undefined ? (t.days || 127) : todoForm.mask || 127,
      monthDays: val('tf-mdays').split(/[,\s]+/).map(function (x) { return /^last$/i.test(x) ? 0 : parseInt(x, 10); }).filter(function (x) { return x >= 0 && x <= 31; }),
      fromCompletion: !!F.fromCompletion, quest: !!F.quest, flagged: !!F.flagged,
      subtasks: val('tf-subs').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return { text: x.slice(0, 300), done: !!old[x] }; }) };
  }
  function askNotify() { if (hasNative()) try { var st = call('notifyStatus'); if (st && !st.granted) call('notifyAsk'); } catch (e) { } }
  function resetForms() { habEdit = todoEdit = null; habitForm.mask = habitForm.avoid = habitForm.ess = undefined; todoForm.mask = undefined; todoForm.flags = null; }

  function habAct(a, id) {
    var d = habDay || HB.today(S);
    try {
      if (a === 'hprev') habDay = HB.addDays(d, -1);
      else if (a === 'hnext') { if (d < HB.today(S)) habDay = HB.addDays(d, 1); }
      else if (a === 'htap') { HB.tap(S, id, d); save(); }
      else if (a === 'hnew') { resetForms(); habEdit = 'new'; }
      else if (a === 'hedit') { resetForms(); habEdit = id; }
      else if (a === 'hcancel' || a === 'tcancel') resetForms();
      else if (a === 'hwday') {
        var bitn = 1 << +id.slice(1);
        if (id[0] === 'h') { var hm = habitForm.mask === undefined ? HB.habit(HB.findItem(S, 'habit', habEdit) || {}).days : habitForm.mask; habitForm.mask = hm ^ bitn; }
        else { var tm = todoForm.mask === undefined ? ((HB.findItem(S, 'todo', todoEdit) || {}).days || 127) : todoForm.mask; todoForm.mask = tm ^ bitn; }
        keepInputs(); return true;
      }
      else if (a === 'hfavoid' || a === 'hfess') {
        var H0 = HB.findItem(S, 'habit', habEdit) || {}, k = a === 'hfavoid' ? 'avoid' : 'ess';
        habitForm[k] = !(habitForm[k] === undefined ? !!(k === 'avoid' ? H0.avoid : H0.essential) : habitForm[k]);
        keepInputs(); return true;
      }
      else if (a === 'hsave') {
        var f = readHabitForm(); if (!f.name) { toast('Name the habit first'); return true; }
        if (!f.id) delete f.id;
        LS.saveItem(S, 'habit', f); resetForms(); save(); toast('Habit saved');
        if (f.remind.length) askNotify();
      }
      else if (a === 'hskip') { var Hs = HB.habit(HB.findItem(S, 'habit', habEdit)); HB.skip(S, habEdit, d, (Hs.skips || []).indexOf(d) < 0); resetForms(); save(); }
      else if (a === 'harchive') { var Ha = HB.findItem(S, 'habit', habEdit); LS.saveItem(S, 'habit', { id: habEdit, archived: !Ha.archived }); resetForms(); save(); }
      else if (a === 'hdelete') { if (!confirm('Delete this habit? Its history stays in the log and the export.')) return true; LS.dropItem(S, 'habit', habEdit); resetForms(); save(); }
      else if (a === 'tlist') todoList = id || '';
      else if (a === 'tdone') { var t = HB.findItem(S, 'todo', id); if (t.done) HB.unfinish(S, id); else HB.finish(S, id, { day: d }); save(); }
      else if (a === 'tundo') { HB.unfinish(S, id); save(); }
      else if (a === 'tnew') { resetForms(); todoEdit = 'new'; }
      else if (a === 'tedit') { resetForms(); todoEdit = id; }
      else if (a === 'tquick') { var q = val('tquick'); if (!q) { toast('Write the to-do first'); return true; } LS.saveItem(S, 'todo', { name: q, list: todoList }); save(); }
      else if (a === 'tnewlist' || a === 'tnewcheck') { var ln = val('tnewlist'); if (!ln) { toast('Name the list first'); return true; } todoList = LS.saveItem(S, 'list', { name: ln, type: a === 'tnewcheck' ? 'checklist' : 'tasks' }).id; save(); }
      else if (a === 'tfremind' || a === 'tffrom' || a === 'tfquest' || a === 'tfflag') {
        var key = { tfremind: 'remind', tffrom: 'fromCompletion', tfquest: 'quest', tfflag: 'flagged' }[a];
        todoForm.flags[key] = !todoForm.flags[key]; keepInputs(); return true;
      }
      else if (a === 'tsave') {
        var tf = readTodoForm(); if (!tf.name) { toast('Write the to-do first'); return true; }
        if (!tf.id) delete tf.id;
        if (tf.quest) tf.due = '';
        if (tf.repeat !== 'none' && !tf.due && !tf.quest) tf.due = HB.today(S);
        LS.saveItem(S, 'todo', tf); resetForms(); save(); toast('To-do saved');
        if (tf.remind) askNotify();
      }
      else if (a === 'tsnooze') { LS.saveItem(S, 'todo', { id: todoEdit, snooze: LS.localStamp(new Date(Date.now() + 3 * 3600e3)) }); resetForms(); save(); toast('Back in 3 hours'); }
      else if (a === 'tdelete') { if (!confirm('Delete this to-do?')) return true; LS.dropItem(S, 'todo', todoEdit); resetForms(); save(); }
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(); return true;
  }
  // Re-render a form without losing what was typed.
  function keepInputs() {
    var keep = {};
    [].forEach.call(document.querySelectorAll('#view input, #view select, #view textarea'), function (el) { if (el.id) keep[el.id] = el.value; });
    haptic(); render();
    Object.keys(keep).forEach(function (k) { var el = document.getElementById(k); if (el) el.value = keep[k]; });
  }

  /* ---------- ring ---------- */
  function refreshNative() {
    if (!hasNative()) return;
    try { ringInfo = call('ringStatus'); } catch (e) { ringInfo = null; }
    try { gh = call('githubGet'); } catch (e) { gh = null; }
  }
  function weightLb() { return S.goals.weightLb || 165; }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return 'just now'; if (m < 60) return m + ' minutes ago';
    var h = Math.round(m / 60); if (h < 36) return h + (h === 1 ? ' hour ago' : ' hours ago');
    return Math.round(h / 24) + ' days ago';
  }
  function ringCard() {
    var r = ringInfo, h = '<div class="glass card" id="ring"><h2>Ring ';
    if (!hasNative()) return h + '<span class="pill">App only</span></h2><p class="muted small">Ring sync works in the Lumen app on your phone.</p></div>';
    var status = '<p class="small" id="ringmsg" role="status">' + esc(ringBusy ? ringMsg : ringError || ringMsg) + '</p>';
    if (r && r.paired) {
      h += '<span class="pill ok">Paired</span></h2>';
      h += '<p class="muted small">' + (r.lastSync ? 'Last sync ' + esc(ago(r.lastSync)) : 'Not synced yet') + (r.battery >= 0 && r.battery !== undefined ? ' · battery ' + r.battery + '%' : '') + '</p>';
      h += status;
      h += '<button class="btn" data-act="ringsync"' + (ringBusy ? ' disabled' : '') + '>' + (ringBusy ? 'Syncing…' : 'Sync now') + '</button>';
      if (!r.keySaved) h += '<div class="glass card" style="margin:10px 0"><b>Save the ring\'s key</b><p class="small muted">The ring only answers to a key that lives inside Lumen. If Lumen is uninstalled or its data is cleared, that key is gone and the ring is locked until it is factory reset. Save the key to a file now and keep it somewhere private. It is never part of an export or backup.</p>' +
        '<button class="btn" data-act="ringkeysave">Save ring key</button></div>';
      h += '<details class="more"><summary>More options</summary><label class="field"><span>Your weight for calorie estimates (lb)</span><input id="wlb" type="number" inputmode="decimal" min="60" max="500" value="' + esc(weightLb()) + '"></label>';
      h += '<p class="muted small">Lumen syncs when you open it. Open it at least every few days so the ring\'s memory doesn\'t fill up. Steps aren\'t available from the ring yet, so activity uses active calories.</p>';
      if (r.keySaved) h += '<p class="muted small">The ring\'s key is saved to a file. Keep that file private; it lets Lumen back into the ring after a reinstall.</p><button class="btn ghost" data-act="ringkeysave">Save ring key again</button>';
      h += '<button class="btn danger" data-act="ringforget"' + (ringBusy ? ' disabled' : '') + '>Forget this ring</button></details></div>';
      return h;
    }
    if (r && r.pendingPair) {
      return h + '<span class="pill">Setup interrupted</span></h2><p class="muted small">Lumen saved the setup for this ring, but pairing was not confirmed. Put the same ring near the phone and resume. Do not reset or forget it just to retry.</p>' + status +
        '<button class="btn" data-act="ringresume"' + (ringBusy ? ' disabled' : '') + '>' + (ringBusy ? 'Pairing…' : 'Resume pairing') + '</button>' +
        '<details class="more"><summary>More options</summary><p class="muted small">If resuming keeps failing with the ring on its charger next to the phone, you can start setup over. Lumen then deletes the key it saved for this ring. A ring that already took that key will need another factory reset before it can pair again.</p>' +
        '<button class="btn danger" data-act="ringrestart"' + (ringBusy ? ' disabled' : '') + '>Start setup over</button></details></div>';
    }
    h += '<span class="pill">Not paired</span></h2>';
    h += '<p class="muted small">Lumen can read the ring directly over Bluetooth, with no maker account. The ring has to be factory reset first, and then it works with Lumen instead of the maker\'s app.</p>';
    h += '<ol class="steps"><li>Sync the ring in the maker\'s app one last time, and request your data export.</li>' +
      '<li>Factory reset the ring from the maker\'s app. Don\'t set it up in the maker\'s app again.</li>' +
      '<li>Close the maker\'s app (Force stop in its App info), so it can\'t take the ring\'s connection.</li>' +
      '<li>In the phone\'s Bluetooth settings, forget the ring if it is listed there.</li>' +
      '<li>Put the ring on its charger next to this phone.</li><li>Tap Pair below, allow Nearby devices, and tap Pair when the phone asks.</li></ol>';
    h += status;
    h += '<button class="btn" data-act="ringpair"' + (ringBusy ? ' disabled' : '') + '>' + (ringBusy ? 'Pairing…' : 'Pair a reset ring') + '</button>';
    h += '<details class="more"><summary>Already paired this ring with Lumen before?</summary><p class="muted small">If you saved the ring\'s key to a file, restore it here. The ring does not need a reset. Put it on its charger next to the phone first.</p>' +
      '<button class="btn ghost" data-act="ringkeyrestore"' + (ringBusy ? ' disabled' : '') + '>Restore ring key</button></details></div>';
    return h;
  }
  // The bridge can reject immediately, before it has registered a completion callback.
  function ringRequest(method) {
    return new Promise(function (resolve) {
      var id = ++cbN; cbs[id] = resolve;
      try {
        var ack = call(method, { cb: id });
        if (!(ack && ack.pending)) { delete cbs[id]; resolve(ack); }
      } catch (e) { delete cbs[id]; resolve({ ok: false, error: e.message }); }
    });
  }
  function ringFailure(message, quiet) {
    ringBusy = false; ringMsg = ''; ringError = message || 'The ring did not answer. Try again.';
    refreshNative(); if (!quiet) toast(ringError); render();
  }
  function startPair() {
    if (!hasNative() || ringBusy) return;
    ringBusy = true; ringError = ''; ringMsg = 'Checking Bluetooth and Nearby devices'; render();
    ringRequest('ringPair').then(function (o) {
      if (!o || !o.ok) { ringFailure(o && o.error, false); return; }
      ringBusy = false;
      toast('Ring paired' + (o.battery >= 0 ? ', battery ' + o.battery + '%' : '') + '. Syncing now. Save the ring key when it is done.');
      refreshNative(); ringSync(false);
    });
  }
  function ringSync(quiet) {
    if (!hasNative() || ringBusy) return;
    ringBusy = true; ringError = ''; ringMsg = 'Starting sync'; if (!quiet) render();
    ringRequest('ringSync').then(function (o) {
      if (!o || !o.ok) { ringFailure(o && o.error, quiet); return; }
      ringMsg = 'Saving ring readings on this phone'; render();
      fetch(o.eventsUrl || '/ring/events').then(function (r) {
        if (r.ok === false) throw new Error('Reading file is unavailable. Tap Sync now to retry.');
        return r.text();
      }).then(function (t) {
        var out = RG.build(t, weightLb() * 0.4536), n = 0;
        if (o.events > 0 && !out.dated) throw new Error('Readings arrived but could not yet be matched to dates. Try syncing again.');
        if (out.dated && Object.keys(out.days).length) {
          var original = S;
          S = Object.assign({}, S, { days: JSON.parse(JSON.stringify(S.days)) });
          dropSample();
          n = RG.merge(S.days, out.days);
          S.ringSyncs = (S.ringSyncs || 0) + 1;
          if (!save()) { S = original; cache = {}; throw new Error('Reading data is still on the phone, but Lumen could not save it. Tap Sync now to retry.'); }
          // Cleanup is best effort; persistence has already been confirmed.
          try { call('ringSaved'); } catch (e) { }
          cur = null;
        }
        ringBusy = false;
        ringMsg = n ? 'Ring synced: ' + n + (n === 1 ? ' day' : ' days') + ' updated' : o.events ? 'Ring synced. A night shows once the ring has analysed it.' : 'Ring synced. Nothing new yet.';
        refreshNative(); if (!quiet) toast(ringMsg); render();
      }).catch(function (e) { ringFailure('Could not finish sync: ' + e.message, quiet); });
    });
  }
  function autoSync() {
    if (ringInfo && ringInfo.paired && !ringInfo.busy && (!ringInfo.lastSync || Date.now() - ringInfo.lastSync > 30 * 60000)) ringSync(true);
  }

  /* ---------- export ---------- */
  var COLS = [
    ['date', function (d) { return d; }],
    ['readiness', function (d) { return S.days[d] ? scores(d).readiness && scores(d).readiness.score : undefined; }],
    ['sleep_score', function (d) { return S.days[d] ? scores(d).sleep && scores(d).sleep.score : undefined; }],
    ['activity_score', function (d) { return S.days[d] ? scores(d).activity && scores(d).activity.score : undefined; }],
    ['total_sleep_min', min('total')], ['deep_min', min('deep')], ['rem_min', min('rem')], ['light_min', min('light')],
    ['time_in_bed_min', min('timeInBed')], ['efficiency_pct', f('efficiency')], ['latency_min', min('latency')],
    ['bed_start', f('bedStart')], ['bed_end', f('bedEnd')], ['hrv_ms', f('hrv')], ['lowest_hr', function (d) { return S.days[d] ? SC.val(S.days[d], 'hrLow') : undefined; }],
    ['avg_hr', f('hrAvg')], ['breathing_rate', f('resp')], ['temp_deviation_c', f('tempDev')], ['steps', f('steps')],
    ['active_calories', f('activeCal')], ['source', function (d) { return S.days[d] ? S.days[d].src || 'export' : ''; }]
  ];
  function f(k) { return function (d) { return (S.days[d] || {})[k]; }; }
  function min(k) { return function (d) { var v = (S.days[d] || {})[k]; return v === undefined ? undefined : Math.round(v / 60); }; }
  function csvCell(v) { if (v === null || v === undefined) return ''; v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  /* One row per day: the ring's numbers and scores, then the day's log totals (LS.DAY_COLS).
     The rest (food, body, habits, journal, the full data file) comes from the log store. The text
     only changes when the data does, so the automatic folder write can skip unchanged files. */
  function exportFiles() {
    var seen = {};
    dayList().forEach(function (d) { seen[d] = 1; });
    if (!S.sample) LS.days(S).forEach(function (d) { seen[d] = 1; });
    var days = Object.keys(seen).sort();
    var head = COLS.map(function (c) { return c[0]; }).concat(LS.DAY_COLS);
    var rows = days.map(function (d) { return COLS.map(function (c) { return c[1](d); }).concat(LS.dayCols(S, d)); });
    var csv = head.join(',') + '\n' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n') + '\n';
    var json = JSON.stringify({ app: 'Lumen', version: L.version, days: rows.map(function (r) {
      var o = {}; head.forEach(function (k, i) { var v = r[i]; if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v; }); return o;
    }) }, null, 1);
    return [{ name: 'lumen-days.csv', mime: 'text/csv', text: csv }, { name: 'lumen-days.json', mime: 'application/json', text: json }]
      .concat(LS.files(S, { version: L.version }));
  }
  function csvCell(v) { if (Array.isArray(v)) v = v.join('; '); if (v === null || v === undefined) return ''; v = String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

  /* ---------- automatic copies: the phone folder after each change, GitHub once a day ---------- */
  function scheduleExport() {
    if (!hasNative() || !S.exportAuto || S.sample || !(gh && gh.folder)) return;
    clearTimeout(exportTimer);
    exportTimer = setTimeout(function () { writeFolder(true); }, 8000);
  }
  function writeFolder(auto) {
    clearTimeout(exportTimer); exportTimer = null;
    if (!hasNative()) return Promise.resolve(null);
    if (exportBusy) { exportAgain = true; return Promise.resolve(null); } // write again once this one is done
    var all = exportFiles(), changed = all.filter(function (f) { return written[f.name] !== f.text; });
    if (auto && !changed.length) return Promise.resolve({ ok: true, files: 0 });
    exportBusy = true;
    return callAsync('exportFolder', { files: auto ? changed : all, auto: !!auto }).then(function (o) {
      exportBusy = false;
      if (exportAgain) { exportAgain = false; setTimeout(function () { writeFolder(true); }, 0); }
      if (o && o.ok) (auto ? changed : all).forEach(function (f) { written[f.name] = f.text; });
      else if (auto && o && o.error) { S.exportError = o.error; }
      return o;
    });
  }
  document.addEventListener && document.addEventListener('visibilitychange', function () { if (document.hidden && exportTimer) writeFolder(true); });
  function autoGitHub() {
    if (!hasNative() || !S.ghAuto || S.sample || !(gh && gh.net && gh.hasToken) || S.ghLast === today()) return;
    callAsync('githubPush', { files: exportFiles(), message: 'Lumen export ' + today() }).then(function (o) {
      if (o && o.ok) { S.ghLast = today(); S.ghError = ''; } else S.ghError = (o && o.error) || 'GitHub push failed';
      save();
    });
  }

  /* ---------- the Habits app's backup folder ---------- */
  function habitsRefresh(quiet) {
    if (!hasNative() || !(gh && gh.habitsFolder)) return;
    callAsync('habitsRead').then(function (o) { habitsGot(o, quiet); });
  }
  var hbPending = null; // { data, name, p }: a backup read but not yet brought over
  function habitsGot(o, quiet) {
    if (!o || o.cancelled) return;
    if (!o.ok) { if (!quiet || !o.noFolder) toast(o.error || 'Could not read the Habits backup'); refreshNative(); render(); return; }
    var data = null;
    try { data = JSON.parse(o.text); if (!LS.isHabitsBackup(data)) throw new Error('not a Habits backup'); } catch (e) { toast(o.name + ': ' + e.message); return; }
    habitsPreview(data, o.name);
    refreshNative();
  }
  function habitsPreview(data, name) {
    var p = HB.previewHabits(S, data, { fresh: HB.today(S) });
    if (!p.changed) { hbPending = null; toast('Lumen already has everything in ' + name); render(); return; }
    hbPending = { data: data, name: name, p: p };
    openSet('habits');
    var el = document.getElementById('habitsapp'); if (el && el.scrollIntoView) el.scrollIntoView();
  }
  function habitsCommit() {
    if (!hbPending) return;
    var r = HB.importHabits(S, hbPending.data, { file: hbPending.name, fresh: HB.today(S) }), name = hbPending.name;
    hbPending = null;
    if (r.changed) save();
    toast(r.changed ? 'Brought over ' + name + ': ' + r.habits + ' habits, ' + r.todos + ' to-dos, ' + r.entries + ' days of history' : 'Lumen already has everything in ' + name);
    render();
  }
  function previewBox() {
    var p = hbPending.p, n = function (k, w) { return p[k] + ' new ' + w + (p[k] === 1 ? '' : 's'); };
    return '<div class="glass card" style="margin:10px 0"><b>Ready to bring over ' + esc(hbPending.name) + '</b>' +
      '<p class="small muted">' + [n('newHabits', 'habit'), n('newTodos', 'to-do'), n('newLists', 'list'), n('newEntries', 'history entry').replace('entrys', 'entries')].join(', ') +
      (p.first ? ', history from ' + esc(p.first) : '') + '.</p>' +
      '<p class="small"><b>Fresh start.</b> Habits start new streaks today, and the old ticks stay as history. Chores keep their done count and last-done day' +
      (p.moved ? '; ' + p.moved + ' repeating chore' + (p.moved === 1 ? '' : 's') + ' that were past due move to their next date instead of showing as late' : '') + '.</p><p class="small muted">Nothing is written until you confirm. Changes you made in Lumen are kept, and running it again never makes duplicates.</p>' +
      '<button class="btn" data-act="hbok">Bring it over</button><button class="btn ghost" data-act="hbno">Cancel</button></div>';
  }
  L.exportFiles = exportFiles;
  function exportCard() {
    var h = '<div class="glass card" id="export"><h2>Export</h2><p class="muted small">Everything as spreadsheets (CSV), a Markdown journal and one full data file.</p>';
    if (!hasNative()) return h + '<button class="btn ghost" data-act="dlcsv">Download CSV</button></div>';
    h += '<button class="btn ghost" data-act="exfolder">' + (gh && gh.folder ? 'Save to ' + esc(gh.folder) + ' now' : 'Choose a folder on this phone') + '</button>';
    if (gh && gh.folder) {
      h += '<button class="btn ghost" data-act="exfolderpick">Choose another folder</button>';
      h += toggle('exauto', S.exportAuto, 'Keep the folder up to date', 'Rewrites the files after each change.');
      if (S.exportError) h += '<p class="small" style="color:var(--rose)">Last automatic save failed: ' + esc(S.exportError) + '</p>';
    }
    var on = gh && gh.net;
    h += '</div><div class="glass card"><details class="more"' + (on ? ' open' : '') + '><summary>GitHub <span class="pill' + (on ? ' ok">On' : '">Off') + '</span></summary>';
    h += '<p class="muted small">Pushes the same two files to a private repository you choose. This is the only time Lumen uses the internet, and only while this is on.</p>';
    h += '<label class="field"><span>Owner</span><input id="gho" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.owner : '') + '" placeholder="your GitHub name"></label>';
    h += '<label class="field"><span>Private repository</span><input id="ghr" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.repo : '') + '" placeholder="health-data"></label>';
    h += '<label class="field"><span>Branch</span><input id="ghb" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.branch : 'main') + '"></label>';
    h += '<label class="field"><span>Folder in the repository</span><input id="ghd" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.dir : 'lumen') + '"></label>';
    h += '<label class="field"><span>Token' + (gh && gh.hasToken ? ' (saved, type a new one to replace it)' : '') + '</span><input id="ght" type="password" autocomplete="off" spellcheck="false" placeholder="' + (gh && gh.hasToken ? '••••••••' : 'github_pat_…') + '"></label>';
    h += '<button class="btn ghost" data-act="ghsave">Save GitHub settings</button>';
    h += '<button class="btn ghost" data-act="ghnet">' + (on ? 'Turn internet off' : 'Turn internet on for GitHub') + '</button>';
    if (on) {
      h += '<button class="btn" data-act="ghpush">Push to GitHub now</button>';
      h += toggle('ghauto', S.ghAuto, 'Push once a day', 'When you open Lumen and it has not pushed yet today. All files go in as one commit.' + (S.ghLast ? ' Last push ' + S.ghLast + '.' : ''));
      if (S.ghError) h += '<p class="small" style="color:var(--rose)">Last daily push failed: ' + esc(S.ghError) + '</p>';
    }
    h += '<details><summary>How to make the token</summary><ol class="steps small"><li>On github.com, create a private repository.</li>' +
      '<li>Settings, Developer settings, Fine-grained tokens, Generate new token.</li>' +
      '<li>Repository access: Only select repositories, and pick that one.</li>' +
      '<li>Permissions: Contents, Read and write. Nothing else.</li><li>Paste the token above and save.</li></ol>' +
      '<p class="small muted">The token is stored encrypted on this phone and is only sent to GitHub.</p></details></details></div>';
    return h;
  }
  function toggle(act, on, label, help) {
    return '<button class="tgl' + (on ? ' on' : '') + '" data-act="' + act + '"><span><b>' + esc(label) + '</b>' + (help ? '<i>' + esc(help) + '</i>' : '') + '</span><em></em></button>';
  }
  function habitsCard() {
    var I = S.habitsImported, h = '<div class="glass card" id="habitsapp"><h2>Bring over the Habits app ' + (I ? '<span class="pill ok">Done</span>' : '') + '</h2>';
    h += '<p class="muted small">Copies your habits and their history, to-dos, moods and journal into Lumen. You see a preview first.</p>';
    if (hbPending) h += previewBox();
    if (I) h += '<p class="small muted">Last: ' + esc(I.file || 'backup') + ', ' + I.habits + ' habits, ' + I.todos + ' to-dos, ' + I.entries + ' history entries.</p>';
    if (hasNative()) {
      if (gh && gh.habitsFolder) h += '<button class="btn ghost" data-act="hbread">Bring over the newest backup in ' + esc(gh.habitsFolder) + '</button><details class="more"><summary>More options</summary><button class="btn ghost" data-act="hbpick">Choose another folder</button><button class="btn danger" data-act="hbforget">Forget the folder</button></details>';
      else h += '<button class="btn ghost" data-act="hbpick">Choose the Habits backup folder</button><p class="small muted" style="margin-top:8px">In Habits: Settings, Auto-backup, pick a folder. Then pick the same folder here. Or use Import with a habits-backup file.</p>';
    } else h += '<p class="small muted">Use Import on the Ring page with a habits-backup file.</p>';
    return h + '<details class="more"><summary>How it works</summary><p class="small muted">Run it again any time: it only adds what is new and never undoes changes made in Lumen. The Habits app is not changed, so it stays as a fallback, but keep logging in one app only.</p></details></div>';
  }
  function ghSave(extra) {
    var o = { owner: val('gho'), repo: val('ghr'), branch: val('ghb') || 'main', dir: val('ghd') };
    var t = val('ght'); if (t) o.token = t;
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    var r = call('githubSet', o);
    if (r && r.ok === false) { toast(r.error || 'Could not save'); return false; }
    refreshNative(); return true;
  }
  function val(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; }

  /* ---------- import ---------- */
  function importFiles(files) { // [{name, text}]
    var res = { files: 0, rows: 0, days: 0, errors: [] };
    var habits = null;
    files = files.filter(function (f) {
      if (!/\.json$/i.test(f.name) || !/"todos"\s*:/.test(f.text)) return true;
      try { var o = JSON.parse(f.text); if (LS.isHabitsBackup(o)) { habits = { data: o, name: f.name }; return false; } } catch (e) { }
      return true;
    });
    if (habits) res.habits = habits;
    if (files.length) dropSample();
    files.forEach(function (f) {
      var r = P.ingestFile(S.days, f.name, f.text);
      if (r.error) res.errors.push(f.name + ': ' + r.error);
      if (r.rows) { res.files++; res.rows += r.rows; res.days = Math.max(res.days, r.days); }
    });
    if (res.rows) {
      S.imports.push({ at: new Date().toISOString(), files: res.files, rows: res.rows });
      if (S.imports.length > 20) S.imports = S.imports.slice(-20);
      save(); cur = null;
    }
    return res;
  }
  function report(res) {
    if (res.habits) habitsPreview(res.habits.data, res.habits.name);
    if (!res.rows && res.habits) return;
    if (!res.rows) { toast(res.errors.length ? 'Could not read that file' : 'No ring data found in that file'); return; }
    toast('Imported ' + res.rows.toLocaleString('en-US') + ' rows covering ' + dayList().length + ' days');
    if (!hbPending) go('today');
  }
  function finishImport(o) {
    if (!o || o.cancelled) return;
    if (!o.ok) { toast(o.error || 'Could not open the file'); return; }
    var list = o.files || [];
    if (!list.length) { toast('No CSV or JSON files found'); return; }
    Promise.all(list.map(function (f) {
      return fetch(f.url).then(function (r) { return r.text(); }).then(function (t) { return { name: f.name, text: t }; });
    })).then(function (files) { report(importFiles(files)); if (hasNative()) call('clearImport'); })
      .catch(function (e) { toast('Import failed: ' + e.message); });
  }
  function startImport() {
    if (hasNative()) { callAsync('pickImport').then(finishImport); return; }
    var inp = document.getElementById('filein'); inp.value = ''; inp.click();
  }
  document.getElementById('filein').addEventListener('change', function (e) {
    var fs = [].slice.call(e.target.files || []);
    if (!fs.length) return;
    if (fs.some(function (f) { return /\.zip$/i.test(f.name); })) toast('In a browser, unzip the export first and pick the files inside');
    Promise.all(fs.filter(function (f) { return !/\.zip$/i.test(f.name); }).map(function (f) {
      return f.text().then(function (t) { return { name: f.name, text: t }; });
    })).then(function (files) { if (files.length) report(importFiles(files)); });
  });

  function backup() {
    var t = JSON.stringify({ lumenBackup: 1, at: new Date().toISOString(), state: S });
    var name = 'lumen-backup-' + today() + '.json';
    if (hasNative()) { callAsync('saveBackup', { text: t, name: name }).then(function (o) { if (o && o.ok) toast('Backup saved'); else if (o && !o.cancelled) toast(o.error || 'Could not save'); }); return; }
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.download = name; a.click();
  }
  function restoreText(t) {
    try {
      var o = JSON.parse(t); if (!o || !o.lumenBackup || !o.state || !o.state.days) throw new Error('not a Lumen backup');
      S = LS.migrate(Object.assign(blank(), o.state)); save(); cur = null; toast('Backup restored'); go('today');
    } catch (e) { toast('That file is ' + (e.message === 'not a Lumen backup' ? 'not a Lumen backup' : 'not readable')); }
  }
  function restore() {
    if (hasNative()) { callAsync('openBackup').then(function (o) { if (o && o.ok) restoreText(o.text); else if (o && !o.cancelled) toast(o.error || 'Could not open'); }); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () { if (inp.files[0]) inp.files[0].text().then(restoreText); }; inp.click();
  }

  /* ---------- 0.6: quizzes, the daily floor, breathing, barcode scanning, Health Connect ---------- */
  var quiz = null, breath = null, scan = null, hcPending = null, hcBusy = false, hcMsg = '', foodNet = null;
  var QSTEPS = { setup: 4, morning: 4, evening: 5 };
  var QTITLE = { setup: 'Set up Lumen', morning: 'Morning quiz', evening: 'Evening quiz' };
  function overlay() { return quiz || breath || scan; }
  function closeOverlays() {
    quiz = null;
    if (breath && breath.timer) clearInterval(breath.timer);
    breath = null;
    stopScan();
  }
  function qChip(field, v, label, on, sub) {
    return '<button class="chip' + (on ? ' on' : '') + '" data-act="qset" data-id="' + esc(field + ':' + v) + '">' + (sub ? '<span><b>' + esc(label) + '</b><i>' + esc(sub) + '</i></span>' : esc(label)) + '</button>';
  }
  function has(list, v) { return (list || []).indexOf(v) >= 0; }
  var FEEL = ['Awful', 'Poor', 'OK', 'Good', 'Great'];
  function scale(field, cur) { return '<div class="chips">' + FEEL.map(function (w, i) { return qChip(field, i + 1, (i + 1) + ' ' + w, cur === i + 1); }).join('') + '</div>'; }

  function viewQuiz() {
    var q = quiz, a = q.a, n = QSTEPS[q.kind], d = HB.today(S), h = '';
    h += '<div class="hdr"><h1><span class="sub">' + esc(QTITLE[q.kind]) + ' · ' + (q.step + 1) + ' of ' + n + '</span>';
    var body = '';
    if (q.kind === 'setup') {
      if (q.step === 0) { h += 'What do you want most?'; body = '<p class="small muted">Pick any. Lumen leans its suggestions this way.</p><div class="chips">' + QZ.GOALS.map(function (g) { return qChip('goals', g[0], g[1], has(a.goals, g[0])); }).join('') + '</div>'; }
      else if (q.step === 1) { h += 'Your daily floor'; body = '<p class="small muted">The few things that make even a hard day count. Two to four is plenty. On a minimum viable day, these are all Lumen asks for.</p><div class="chips">' + QZ.FLOOR.map(function (g) { return qChip('floor', g[0], g[1], has(a.floor, g[0])); }).join('') + '</div>'; }
      else if (q.step === 2) { h += 'Your sleep times'; body = '<p class="small muted">Lumen times the morning and evening quizzes around these.</p>' + fld('Usual wake-up', '<input id="q-wake" type="time" value="' + esc(a.wake || '07:00') + '">') + fld('Usual bedtime', '<input id="q-bed" type="time" value="' + esc(a.bed || '22:30') + '">'); }
      else { h += 'Reminders'; body = '<p class="small muted">A notification when each quiz is ready. You can change this later in Data.</p>' + toggle('qtog', !!a.remindMorning, 'Morning quiz', 'Half an hour after you wake up.').replace('data-act="qtog"', 'data-act="qtog" data-id="remindMorning"') + toggle('qtog', !!a.remindEvening, 'Evening quiz', 'An hour before bed.').replace('data-act="qtog"', 'data-act="qtog" data-id="remindEvening"'); }
    } else if (q.kind === 'morning') {
      if (q.step === 0) {
        h += 'How did you sleep?';
        var r = S.days[d], sc = r && !S.sample ? scores(d) : null;
        body = (r && r.total !== undefined && sc ? '<p class="small muted">The ring says ' + esc(SC.hm(r.total)) + ' asleep' + (sc.sleep.score !== null ? ', sleep score ' + sc.sleep.score : '') + '. How did it feel?</p>' : '<p class="small muted">How it felt, whatever the ring says.</p>') + scale('slept', a.slept);
      } else if (q.step === 1) { h += 'How do you feel?'; body = '<div class="kicker">Mood</div>' + scale('mood', a.mood) + '<div class="kicker" style="margin-top:14px">Energy</div>' + scale('energy', a.energy); }
      else if (q.step === 2) { h += 'Three good things'; body = '<p class="small muted">Small is fine: coffee, a kind word, the sun.</p>' + [0, 1, 2].map(function (i) { return fld((i + 1) + '.', inp('q-g' + i, (a.good || [])[i])); }).join(''); }
      else {
        h += 'Today\'s gear';
        var rd = r2(d), tip = rd !== null && rd < 60 ? 'Readiness is ' + rd + ' today, so a minimum viable day may fit.' : rd !== null && rd >= 75 ? 'Readiness is ' + rd + ': a good day to push.' : '';
        body = (tip ? '<p class="small muted">' + esc(tip) + '</p>' : '') + '<div class="qbig">' + qChip('gear', 'focus', 'Focus', a.gear === 'focus', 'Full plan: training, habits, deep work.') + qChip('gear', 'mvd', 'Minimum viable day', a.gear === 'mvd', 'Just the daily floor. Still a win.') + '</div>';
      }
    } else {
      var T = HB.todosFor(S, d), s = LS.summary(S, d);
      if (q.step === 0) {
        h += 'Anything you ate that isn\'t logged?';
        var foods = LS.quick(S, 'food', 16), logged = LS.forDay(S, d).filter(function (e) { return e.type === 'food'; }).map(function (e) { return e.name; });
        body = '<p class="small muted">' + (logged.length ? 'Logged today: ' + esc(logged.join(', ')) + '.' : 'Nothing logged today yet.') + ' One tap logs a food now.</p>' +
          (foods.length ? '<div class="chips">' + foods.map(function (x) { return '<button class="chip" data-act="qfood" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '') +
          fld('Something else <i>name only, add numbers later in Log</i>', inp('q-food', '')) + '<button class="btn ghost" data-act="qfoodadd">Add it</button>';
      } else if (q.step === 1) {
        h += 'Who did you spend time with?';
        var known = QZ.profile(S).people || [];
        body = (known.length ? '<div class="chips">' + known.map(function (p) { return qChip('people', p, p, has(a.people, p)); }).join('') + '</div>' : '') +
          fld('Others <i>names, separated by commas</i>', inp('q-people', a.peopleNew || ''));
      } else if (q.step === 2) {
        h += 'Habits and chores not logged';
        var hab = HB.habitsFor(S, d).filter(function (x) { return x.scheduled && !x.excused && !x.skipped && !x.done && !x.h.avoid; });
        var todo = T.overdue.concat(T.today);
        var sup = LS.items(S, 'supplement').filter(function (x) { return s.supplements.indexOf(x.name) < 0; });
        body = (hab.length ? '<div class="kicker">Habits · tap what you did</div><div class="chips">' + hab.map(function (x) { return '<button class="chip" data-act="qhab" data-id="' + esc(x.h.id) + '">' + esc(x.h.name) + '</button>'; }).join('') + '</div>' : '') +
          (todo.length ? '<div class="kicker" style="margin-top:12px">Chores and to-dos · tap what you did</div><div class="chips">' + todo.map(function (t) { return '<button class="chip" data-act="qtodo" data-id="' + esc(t.id) + '">' + esc(t.name) + '</button>'; }).join('') + '</div>' : '') +
          (sup.length ? '<div class="kicker" style="margin-top:12px">Supplements · tap what you took</div><div class="chips">' + sup.map(function (x) { return '<button class="chip" data-act="qsupp" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '') +
          (!hab.length && !todo.length && !sup.length ? '<p class="muted">All caught up.</p>' : '');
      } else if (q.step === 3) { h += 'Anything that may affect sleep?'; body = '<div class="chips">' + QZ.FACTORS.map(function (f) { return qChip('tags', f, f, has(a.tags, f)); }).join('') + '</div>'; }
      else { h += 'One line about today'; body = fld('Optional', '<textarea id="q-line" rows="3">' + esc(a.line || '') + '</textarea>'); }
    }
    h += '</h1></div><div class="glass card">' + body + '</div>';
    var last = q.step === n - 1;
    h += '<div class="qnav">' + (q.step ? '<button class="btn ghost" data-act="qback">Back</button>' : '<button class="btn ghost" data-act="qclose">Not now</button>') +
      '<button class="btn" data-act="qnext">' + (last ? 'Done' : 'Next') + '</button></div>';
    return h;
  }
  function r2(d) { return S.days[d] && !S.sample ? scores(d).readiness.score : null; }
  function keepQuiz() {
    var a = quiz.a;
    if (quiz.kind === 'setup' && quiz.step === 2) { a.wake = val('q-wake') || a.wake; a.bed = val('q-bed') || a.bed; }
    if (quiz.kind === 'morning' && quiz.step === 2) a.good = [val('q-g0'), val('q-g1'), val('q-g2')];
    if (quiz.kind === 'evening' && quiz.step === 1) a.peopleNew = val('q-people');
    if (quiz.kind === 'evening' && quiz.step === 4) a.line = val('q-line');
  }
  function startQuiz(kind) {
    closeOverlays();
    var P = QZ.profile(S), a = {};
    if (kind === 'setup') a = { goals: (P.goals || []).slice(), floor: (P.floor || ['meal', 'walk', 'gratitude']).slice(), wake: P.wake, bed: P.bed, remindMorning: P.remind ? P.remind.morning : true, remindEvening: P.remind ? P.remind.evening : true };
    quiz = { kind: kind, step: 0, a: a };
    haptic(); render(true);
  }
  function finishQuiz() {
    var q = quiz, d = HB.today(S), a = q.a;
    if (q.kind === 'setup') { QZ.saveSetup(S, a); if (a.remindMorning || a.remindEvening) askNotify(); toast('Lumen is set up'); }
    else if (q.kind === 'morning') { QZ.saveMorning(S, a, d, nowAt(d)); toast(a.gear === 'mvd' ? 'Minimum viable day. The floor is all that counts.' : 'Saved. Have a good day.'); }
    else {
      var people = (a.people || []).concat(String(a.peopleNew || '').split(','));
      QZ.saveEvening(S, { people: people, tags: a.tags, line: a.line }, d, nowAt(d)); toast('Saved. Sleep well.');
    }
    quiz = null; save(); tab = 'today'; go('today');
  }
  function qAct(a, id) {
    try {
      var d = HB.today(S);
      if (a === 'qstart') { startQuiz(id); return true; }
      if (a === 'qbreathe') { closeOverlays(); breath = { k: id || 'slow', min: 3 }; haptic(); render(true); return true; }
      if (a === 'qfloor') return floorAct(id);
      if (/^qb/.test(a)) return breathAct(a, id);
      if (!quiz) return false;
      if (a === 'qclose') { quiz = null; go(tab); return true; }
      keepQuiz();
      if (a === 'qnext') { if (quiz.step >= QSTEPS[quiz.kind] - 1) { finishQuiz(); return true; } quiz.step++; haptic(); render(true); return true; }
      if (a === 'qback') { quiz.step = Math.max(0, quiz.step - 1); haptic(); render(true); return true; }
      if (a === 'qset') {
        var i = id.indexOf(':'), f = id.slice(0, i), v = id.slice(i + 1), A = quiz.a;
        if (f === 'goals' || f === 'floor' || f === 'tags' || f === 'people') { A[f] = A[f] || []; var k = A[f].indexOf(v); if (k >= 0) A[f].splice(k, 1); else A[f].push(v); }
        else if (f === 'gear') A.gear = v;
        else A[f] = A[f] === +v ? undefined : +v;
      }
      else if (a === 'qtog') quiz.a[id] = !quiz.a[id];
      else if (a === 'qfood') { var e = LS.logSaved(S, 'food', id, { at: nowAt(d) }); save(); toastUndo(e.name + ' logged', function () { LS.remove(S, e.id); save(); render(); }); }
      else if (a === 'qfoodadd') { var fn = val('q-food'); if (!fn) { toast('Type the food first'); return true; } LS.add(S, 'food', { name: fn }, { at: nowAt(d) }); save(); toast(fn + ' logged'); }
      else if (a === 'qhab') { HB.tap(S, id, d); save(); toast('Ticked'); }
      else if (a === 'qtodo') { HB.finish(S, id, { day: d }); save(); toast('Done'); }
      else if (a === 'qsupp') { var it = null; LS.items(S, 'supplement').forEach(function (x) { if (x.id === id) it = x; }); if (it) { LS.add(S, 'supplement', { name: it.name, dose: it.dose, unit: it.unit }, { at: nowAt(d) }); save(); toast(it.name + ' logged'); } }
      else return false;
    } catch (err) { toast(err.message); return true; }
    keepInputs(); return true;
  }

  /* The daily floor on Today, with the gear chosen in the morning quiz. */
  function floorAct(k) {
    var d = HB.today(S);
    logDay = d; logEdit = null; logForm.pre = {}; logForm.sets = null; logForm.mode = null;
    if (k === 'meal') { logType = 'food'; go('log'); }
    else if (k === 'supps') { logType = 'supplement'; go('log'); }
    else if (k === 'walk') { logType = 'cardio'; logForm.pre = { activity: 'Walk', min: 10 }; go('log'); }
    else if (k === 'habit') go('habits');
    else if (k === 'gratitude') { logType = 'note'; logForm.pre = { kind: 'gratitude' }; go('log'); }
    else if (k === 'breathe') { closeOverlays(); breath = { k: 'slow', min: 3 }; render(true); }
    else if (k === 'checkin') { go('log'); flow = 'checkin'; render(); }
    return true;
  }

  /* ---------- breathing ---------- */
  function viewBreath() {
    var b = breath, p = QZ.pattern(b.k), h = '<div class="hdr"><h1><span class="sub">Breathing</span>' + esc(p.name) + '</h1></div>';
    if (b.running || b.done) {
      var total = b.min * 60;
      h += '<div class="glass card"><div class="bwrap"><div class="bcirc" id="bcirc"></div><div class="blabel"><b id="blabel">' + (b.done ? 'Done' : '') + '</b><i id="bleft"></i></div></div>' +
        '<p class="small muted" style="text-align:center" id="btime">' + (b.done ? esc(b.doneText || '') : Math.round(total / 60) + ' min') + '</p></div>';
      h += b.done ? '<div class="qnav"><button class="btn ghost" data-act="qbagain">Again</button><button class="btn" data-act="qbclose">Close</button></div>' : '<button class="btn ghost" data-act="qbstop">Stop</button>';
      return h;
    }
    h += '<div class="glass card"><div class="qbig">' + QZ.PATTERNS.map(function (x) {
      return '<button class="chip' + (x.k === b.k ? ' on' : '') + '" data-act="qbpat" data-id="' + x.k + '"><span><b>' + esc(x.name) + '</b><i>' + esc(x.sub) + '</i></span></button>'; }).join('') + '</div>';
    h += '<div class="kicker" style="margin-top:14px">Minutes</div><div class="chips">' + [1, 3, 5, 10].map(function (m) { return '<button class="chip' + (b.min === m ? ' on' : '') + '" data-act="qbmin" data-id="' + m + '">' + m + '</button>'; }).join('') + '</div></div>';
    h += '<div class="qnav"><button class="btn ghost" data-act="qbclose">Close</button><button class="btn" data-act="qbgo">Start</button></div>';
    return h;
  }
  function breathTick() {
    var b = breath; if (!b || !b.running) return;
    var t = (Date.now() - b.t0) / 1000, total = b.min * 60;
    if (t >= total) { endBreath(true); return; }
    var ph = QZ.phaseAt(b.k, t), c = document.getElementById('bcirc'), l = document.getElementById('blabel'), r = document.getElementById('bleft'), tm = document.getElementById('btime');
    if (c) c.style.transform = 'scale(' + ph.size.toFixed(3) + ')';
    if (l && l.textContent !== ph.label) { l.textContent = ph.label; if (b.lastI !== undefined) haptic(); }
    b.lastI = ph.i;
    if (r) r.textContent = ph.left;
    if (tm) { var left = Math.ceil(total - t); tm.textContent = Math.floor(left / 60) + ':' + pad(left % 60) + ' left'; }
  }
  function endBreath(full) {
    var b = breath; if (!b) return;
    clearInterval(b.timer); b.timer = null; b.running = false;
    var min = Math.round((Date.now() - b.t0) / 6000) / 10;
    if (full) min = b.min;
    if (min >= 0.5) { LS.add(S, 'breath', { pattern: b.k, min: min }, { at: nowAt(HB.today(S)) }); save(); b.doneText = min + ' min of ' + QZ.pattern(b.k).name.toLowerCase() + ' logged.'; }
    else b.doneText = 'Under half a minute, so nothing was logged.';
    b.done = true; haptic(); render();
  }
  function breathAct(a, id) {
    var b = breath; if (!b) return true;
    if (a === 'qbpat') b.k = id;
    else if (a === 'qbmin') b.min = +id;
    else if (a === 'qbclose') { closeOverlays(); render(true); return true; }
    else if (a === 'qbagain') { b.done = false; b.lastI = undefined; }
    else if (a === 'qbstop') { endBreath(false); return true; }
    else if (a === 'qbgo') { b.running = true; b.done = false; b.t0 = Date.now(); b.lastI = undefined; render(); b.timer = setInterval(breathTick, 80); breathTick(); haptic(); return true; }
    haptic(); render(); return true;
  }

  /* ---------- barcode scanning ---------- */
  function loadZXing() {
    return new Promise(function (ok, no) {
      if (window.ZXing) { ok(window.ZXing); return; }
      var s = document.createElement('script'); s.src = 'js/zxing.min.js';
      s.onload = function () { window.ZXing ? ok(window.ZXing) : no(new Error('Scanner did not load')); };
      s.onerror = function () { no(new Error('Scanner did not load')); };
      document.body.appendChild(s);
    });
  }
  function viewScan() {
    return '<div class="hdr"><h1><span class="sub">Food</span>Scan a barcode</h1></div><div class="glass card"><div class="scanbox"><video id="scanv" muted playsinline autoplay></video></div>' +
      '<p class="small muted" id="scanmsg">' + esc(scan.msg || 'Hold the barcode inside the box.') + '</p></div><button class="btn ghost" data-act="xscanno">Cancel</button>';
  }
  function startScan() {
    closeOverlays();
    scan = { msg: 'Starting the camera…' }; render(true);
    loadZXing().then(function (Z) {
      if (!scan) return;
      var hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
      var reader = new Z.BrowserMultiFormatReader(hints);
      scan.reader = reader;
      var m = document.getElementById('scanmsg'); if (m) m.textContent = 'Hold the barcode inside the box.';
      reader.decodeFromVideoDevice(undefined, 'scanv', function (res) {
        if (res && scan && !scan.got) { scan.got = true; var code = res.getText(); stopScan(); scanned(code); }
      }).catch(function (e) { if (scan) { scan.msg = 'The camera did not start: ' + (e && e.message || e) + '. You can type the food in instead.'; render(); } });
    }).catch(function (e) { if (scan) { scan.msg = e.message; render(); } });
  }
  function stopScan() {
    if (scan && scan.reader) try { scan.reader.reset(); } catch (e) { }
    scan = null;
  }
  // A scanned code: a food Lumen already knows, else the food database if lookup is on, else a blank form.
  function scanned(code) {
    haptic();
    var known = null; LS.items(S, 'food').forEach(function (x) { if (x.barcode === code) known = x; });
    logDay = logDay || HB.today(S); logEdit = null; logType = 'food'; tab = 'log'; logForm.sets = null; logForm.mode = null;
    logForm.base = null; logForm.qty = logForm.meal = null; logForm.editNums = false; logForm.fav = false; fsearch = null;
    if (known) { logForm.pre = Object.assign({}, known); delete logForm.pre.id; logForm.base = Object.assign({}, logForm.pre); toast('Found ' + known.name + ' in your foods'); go('log'); return; }
    logForm.pre = { barcode: code };
    if (!(foodNet && hasNative())) { toast('New barcode. Type it in once and Lumen remembers it.'); go('log'); return; }
    toast('Looking up the barcode…');
    callAsync('foodLookup', { code: code }).then(function (o) {
      if (o && o.ok && o.found) {
        ['name', 'qty', 'unit'].concat(NUTR).forEach(function (k) { if (o[k] !== undefined) logForm.pre[k] = o[k]; });
        if (o.serving && o.unit === 'serving') logForm.pre.unit = 'serving (' + o.serving + ')';
        logForm.pre.db = 'Open Food Facts'; logForm.base = Object.assign({}, logForm.pre); toast('Found ' + o.name + (o.serving ? ', per serving (' + o.serving + ')' : ', per 100 g') + '. Check the numbers.'); }
      else toast(o && o.ok ? 'Not in the food database. Type it in once and Lumen remembers it.' : (o && o.error) || 'Lookup failed');
      go('log');
    });
  }
  function foodCard() {
    if (!hasNative()) return '';
    if (foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    return '<div class="glass card"><h2>Food search</h2>' + toggle('xfoodnet', foodNet, 'Search food databases online', 'Sends only what you type or the barcode number.') + '<details class="more"><summary>About food data</summary><p class="small muted">Search and new barcodes look in USDA FoodData Central and Open Food Facts, two free databases, with no name or account. Foods you log stay on this phone and work offline. With search off, you type a new food in once and Lumen remembers it.</p><p class="small muted">Nutrition data: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central; and Open Food Facts contributors (ODbL).</p></details></div>';
  }

  /* ---------- Health Connect ---------- */
  function hcStatus() { try { return hasNative() ? call('hcStatus') : null; } catch (e) { return null; } }
  function hcCard() {
    var st = hcStatus();
    if (!st) return '';
    var h = '<div class="glass card" id="hc"><h2>Health Connect ' + (S.hcLast ? '<span class="pill ok">Imported</span>' : '') + '</h2>';
    if (!st.available) return h + '<p class="muted small">Health Connect needs Android 14 or later.</p></div>';
    h += '<p class="muted small">Brings in history other apps saved, like sleep, heart rate, steps and workouts. Read only.</p><details class="more"><summary>What it brings in</summary><p class="muted small">The ring maker\'s app above all: sleep, heart rate, HRV, breathing, blood oxygen, temperature, steps, calories and workouts. Read only, and it stays on this phone. Data from the ring itself or an export always wins; Health Connect only fills gaps.</p></details>';
    if (hcPending) {
      var p = hcPending.p;
      h += '<div class="glass card" style="margin:10px 0"><b>Ready to bring in ' + p.days + ' days</b><p class="small muted">' + esc((p.first || '') + ' to ' + (p.last || '')) + ', from ' + esc(p.apps.join(', ') || 'no app') + '. ' +
        p.nights + ' nights of sleep, ' + p.hrDays + ' days of heart rate, ' + p.hrvDays + ' of HRV, ' + p.stepDays + ' of steps, ' + p.tempDays + ' of temperature, ' + p.workouts + ' workouts. ' +
        p.newDays + ' new days, ' + p.filledDays + ' days filled in. Nothing is written until you confirm.</p>' +
        (p.changed ? '<button class="btn" data-act="xhcok">Bring it in</button>' : '<p class="small">Lumen already has all of this.</p>') + '<button class="btn ghost" data-act="xhcno">Cancel</button></div>';
    }
    if (hcBusy) h += '<p class="small" id="hcmsg">' + esc(hcMsg || 'Reading…') + '</p>';
    else if (st.missing.length && !st.granted.length) h += '<button class="btn" data-act="xhcask">Allow reading Health Connect</button>';
    else {
      h += '<button class="btn' + (hcPending ? ' ghost' : '') + '" data-act="xhcread">Read Health Connect now</button>';
      if (st.missing.length) h += '<p class="small muted">Not allowed yet: ' + esc(st.missing.map(function (x) { return x.replace(/^READ_/, '').toLowerCase().replace(/_/g, ' '); }).join(', ')) + '.</p><button class="btn ghost" data-act="xhcask">Allow the rest</button>';
    }
    if (st.granted.length) h += toggle('xhcauto', S.hcAuto !== false, 'Log new workouts and steps by itself', 'Checks the last 7 days when Lumen opens.');
    h += '<details class="more"><summary>More options</summary>';
    if (S.hcLast) h += '<p class="small muted">Last read ' + esc(S.hcLast.at.slice(0, 10)) + ', ' + S.hcLast.days + ' days.</p>';
    if (st.granted.length) h += '<p class="small muted">Each workout is logged once. One you already logged near the same time is skipped, and one you delete stays gone.</p>';
    if (st.granted.length && !st.history && st.sdk >= 35) h += '<p class="small muted">Without "past data" access, Health Connect only shares the last 30 days.</p>';
    h += '<button class="btn ghost" data-act="xhcopen">Health Connect permissions</button></details>';
    return h + '</div>';
  }
  L.hcProgress = function (m) { hcMsg = m; var el = document.getElementById('hcmsg'); if (el) el.textContent = m; };
  // The quiet check on open: new workouts and steps from the last week log themselves.
  var hcAutoAt = 0;
  function hcAuto(force) {
    if (!hasNative() || S.hcAuto === false || hcBusy) return;
    if (!force && Date.now() - hcAutoAt < 15 * 60e3) return;
    var st = hcStatus();
    if (!st || !st.available || !st.granted || (st.granted.indexOf('READ_EXERCISE') < 0 && st.granted.indexOf('READ_STEPS') < 0)) return;
    hcAutoAt = Date.now();
    callAsync('hcRead', { days: 7 }).then(function (o) {
      if (!o || !o.ok) return;
      var plan = HC.auto(o, S), sd = Object.keys(plan.steps);
      if (!plan.entries.length && !sd.length) { if (force) toast('Nothing new in Health Connect'); return; }
      if (S.sample) dropSample();
      var added = [];
      plan.entries.forEach(function (e) {
        try { added.push(LS.add(S, e.type, e.fields, { id: e.id, at: e.at, src: 'hc' })); } catch (x) { }
      });
      sd.forEach(function (d) { var h = S.days[d] = S.days[d] || { src: 'hc' }; h.steps = plan.steps[d]; h.stepsSrc = 'hc'; });
      save(); render();
      if (added.length === 1) toast('Logged from Health Connect: ' + (added[0].activity || added[0].name) + ', ' + added[0].min + ' min');
      else if (added.length) toast('Logged ' + added.length + ' workouts from Health Connect');
      else if (force) toast('Steps updated');
    });
  }
  function hcRead() {
    hcBusy = true; hcMsg = 'Reading…'; render();
    callAsync('hcRead', { years: 10 }).then(function (o) {
      hcBusy = false;
      if (!o || !o.ok) { toast((o && o.error) || 'Could not read Health Connect'); render(); return; }
      var built = HC.build(o), p = HC.preview(S.days, built);
      hcPending = { built: built, p: p };
      if (!p.days) { hcPending = null; toast('Health Connect has no history Lumen can use yet'); }
      render();
      var el = document.getElementById('hc'); if (el && el.scrollIntoView) el.scrollIntoView();
    });
  }
  function openSet(k) { go('data'); setSub = SETPAGES[k] ? k : null; render(true); }
  function xAct(a, id) {
    try {
      if (a === 'xset') { openSet(id); return true; }
      if (a === 'xscan') { startScan(); return true; }
      if (a === 'xscanno') { stopScan(); render(true); return true; }
      if (a === 'xfsearch') { foodSearch(val('lf-q')); return true; }
      if (a === 'xfmanual') { var q = fsearch && fsearch.q; fsearch = null; logType = 'food'; logEdit = null; logForm.pre = q ? { name: q } : {}; logForm.base = null; logForm.fav = false; logForm.editNums = false; render(); return true; }
      if (a === 'xfclear') { fsearch = null; render(); return true; }
      if (a === 'xvoice') { voiceStart(); return true; }
      if (a === 'xwind') { var P0 = QZ.profile(S), W0 = P0.wind = P0.wind || {}; W0.on = W0.on === false; save(); render(); toast(W0.on ? 'Wind-down nudge on' : 'Wind-down nudge off'); if (W0.on) askNotify(); return true; }
      if (a === 'xwindlead') { var P1 = QZ.profile(S); P1.wind = P1.wind || {}; P1.wind.lead = +id || 45; save(); render(); toast('Nudge ' + P1.wind.lead + ' minutes before bed'); return true; }
      if (a === 'xmonth') { range = 'month'; monSel = null; go('trends'); return true; }
      if (a === 'xmon') { var m0 = monSel || LB.defaultMonth(today()), m1 = LB.shift(m0, +id || 0); if (m1 <= today().slice(0, 7)) monSel = m1; haptic(); render(true); return true; }
      if (a === 'xquickdays') { S.quickDays = +id || 30; save(); render(); toast('One-tap list keeps ' + S.quickDays + ' days'); return true; }
      if (a === 'xcombodel') { if (LS.dropCombo(S, id)) { save(); render(); toast('Meal removed'); } return true; }
      if (a === 'xfpick') { foodPick(id); haptic(); render(); var lf = document.getElementById('logform'); if (lf && lf.scrollIntoView) lf.scrollIntoView(); return true; }
      if (a === 'xfoodnet') {
        if (!foodNet && !confirm('Search food databases online?\n\nLumen sends only your search words or the barcode number to USDA and Open Food Facts.')) return true;
        call('foodSet', { net: !foodNet }); foodNet = !foodNet; render(); return true;
      }
      if (a === 'xhcask') { callAsync('hcAsk').then(function (o) { if (o && o.granted && o.granted.length) hcRead(); else { toast('Nothing allowed. You can allow it in Health Connect permissions.'); render(); } }); return true; }
      if (a === 'xhcread') { hcRead(); return true; }
      if (a === 'xhcauto') { S.hcAuto = S.hcAuto === false; save(); render(); toast(S.hcAuto ? 'Workouts and steps will log themselves' : 'Automatic logging off'); if (S.hcAuto) hcAuto(true); return true; }
      if (a === 'xhcopen') { call('hcOpen'); return true; }
      if (a === 'xhcno') { hcPending = null; render(); return true; }
      if (a === 'xhcok') {
        if (!hcPending) return true;
        dropSample();
        var n = HC.merge(S.days, hcPending.built);
        S.hcLast = { at: new Date().toISOString(), days: n };
        hcPending = null; cur = null; save();
        toast('Brought in ' + n + ' days from Health Connect'); go('today'); return true;
      }
    } catch (err) { toast(err.message); return true; }
    return false;
  }

  /* ---------- events ---------- */
  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.getAttribute('data-tab') === 'log') { logDay = today(); logType = logEdit = null; wHide = false; }
    if (b.getAttribute('data-tab') === 'today') cur = null; // the Today tab always means the newest day, even after opening an older one from Trends
    go(b.getAttribute('data-tab'));
  });
  $view.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'lf-q') { e.preventDefault(); foodSearch(e.target.value); }
  });
  $view.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act],[data-ring],[data-range]'); if (!b) return;
    if (b.hasAttribute('data-act') && /^b[a-z]+$/.test(b.getAttribute('data-act')) && briefAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^v[a-z]+$/.test(b.getAttribute('data-act')) && trendAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^l[a-z]+$/.test(b.getAttribute('data-act')) && logAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^f[a-z]+$/.test(b.getAttribute('data-act')) && flowAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^[ht][a-z]+$/.test(b.getAttribute('data-act')) && habAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^na[a-z]+$/.test(b.getAttribute('data-act')) && naAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^q[a-z]+$/.test(b.getAttribute('data-act')) && qAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^x[a-z]+$/.test(b.getAttribute('data-act')) && xAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-ring')) { ringSel = b.getAttribute('data-ring'); sheet = 'score'; sheetIn = true; haptic(); render(); return; }
    if (b.hasAttribute('data-range')) { var rg = b.getAttribute('data-range'); range = rg === 'month' ? 'month' : +rg; tvPick = null; haptic(); render(); return; }
    var a = b.getAttribute('data-act'), days = dayList(), i = days.indexOf(cur);
    if (a === 'ringcard') openSet('ring');
    else if (a === 'tolog') openLogDay(cur || today());
    else if (a === 'prev' && i > 0) { cur = days[i - 1]; haptic(); render(); }
    else if (a === 'next' && i < days.length - 1) { cur = days[i + 1]; haptic(); render(); }
    else if (a === 'import') startImport();
    else if (a === 'sample') {
      var kept = S; S = blank(); ['log', 'items', 'habitsApp', 'units', 'exportAuto', 'combos', 'quickDays'].forEach(function (k) { S[k] = kept[k]; }); S.sample = true; P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(today(), 90))); save(); cur = null;
      toast('Sample data loaded. Import your own export to replace it.'); go('today');
    }
    else if (a === 'settings') go('data');
    else if (a === 'setback') { if (tab === 'data' && setSub) { setSub = null; haptic(); render(true); } else go('today'); }
    else if (a === 'howto') { openSet('ring'); setTimeout(function () { var el = document.getElementById('howto'); if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth' }); } }, 60); }
    else if (a === 'backup') backup();
    else if (a === 'ringpair') {
      if (confirm('Pair a factory-reset ring with Lumen?\n\nAfter this, the ring works with Lumen instead of the maker\'s app. The maker\'s app and your account with the maker won\'t get new data from it, Health Connect gets nothing, and the ring maker\'s terms don\'t allow this, so it may affect the warranty.\n\nThe ring must already be reset and on its charger next to this phone.')) {
        startPair();
      }
    }
    else if (a === 'ringresume') startPair();
    else if (a === 'ringrestart') {
      if (confirm('Start ring setup over?\n\nLumen deletes the key it saved for this ring. If the ring already took that key, nothing can sign in to it any more and it will need another factory reset. Only do this when Resume pairing keeps failing.')) {
        var rr = call('ringForget'); if (rr && rr.ok === false) toast(rr.error || 'Could not start over'); else { ringMsg = ''; ringError = ''; toast('Setup cleared. You can pair again.'); }
        refreshNative(); render();
      }
    }
    else if (a === 'ringkeysave') ringRequest('ringKeySave').then(function (o) {
      if (o && o.ok) toast('Ring key saved. Keep that file private.'); else if (!(o && o.cancelled)) toast(o && o.error || 'Could not save the ring key');
      refreshNative(); render();
    });
    else if (a === 'ringkeyrestore') ringRequest('ringKeyRestore').then(function (o) {
      if (!(o && o.ok)) { if (!(o && o.cancelled)) toast(o && o.error || 'Could not restore the ring key'); return; }
      refreshNative(); toast('Key restored. Checking it with the ring.'); startPair();
    });
    else if (a === 'ringsync') ringSync(false);
    else if (a === 'ringforget') {
      if (confirm('Forget this ring?\n\nLumen deletes its key for the ring. Your saved days stay. To use the ring again, it has to be factory reset and paired again.')) {
        var fr = call('ringForget'); if (fr && fr.ok === false) toast(fr.error || 'Could not forget the ring'); else { ringMsg = ''; ringError = ''; toast('Ring forgotten'); }
        refreshNative(); render();
      }
    }
    else if (a === 'exfolder' || a === 'exfolderpick') {
      if (S.sample || (!days.length && !LS.days(S).length)) { toast('Bring in your own data first'); return; }
      var all = exportFiles();
      callAsync('exportFolder', { files: all, pick: a === 'exfolderpick' }).then(function (o) {
        if (o && o.ok) { all.forEach(function (x) { written[x.name] = x.text; }); S.exportError = ''; refreshNative(); toast('Saved ' + o.files + ' files to ' + o.folder); render(); } else if (o && !o.cancelled) toast(o.error || 'Could not save');
      });
    }
    else if (a === 'dlcsv') {
      var fl = exportFiles()[0], ln = document.createElement('a');
      ln.href = URL.createObjectURL(new Blob([fl.text], { type: 'text/csv' })); ln.download = fl.name; ln.click();
    }
    else if (a === 'ghsave') { if (ghSave()) { toast('GitHub settings saved'); render(); } }
    else if (a === 'ghnet') {
      var turnOn = !(gh && gh.net);
      if (turnOn && !confirm('Turn on internet for the GitHub export?\n\nLumen will only connect to GitHub, and only when you tap Push. You can turn it off again here.')) return;
      if (ghSave({ net: turnOn })) { toast(turnOn ? 'Internet on for GitHub export' : 'Internet off'); render(); }
    }
    else if (a === 'ghpush') {
      if (S.sample || (!days.length && !LS.days(S).length)) { toast('Bring in your own data first'); return; }
      if (!ghSave()) return;
      toast('Pushing to GitHub…');
      callAsync('githubPush', { files: exportFiles(), message: 'Lumen export ' + today() }).then(function (o) {
        if (o && o.ok) { S.ghLast = today(); S.ghError = ''; save(); toast(o.unchanged ? 'GitHub already has this data' : 'Pushed ' + o.files + ' files to ' + o.repo); } else toast((o && o.error) || 'GitHub push failed');
      });
    }
    else if (a === 'exauto') { S.exportAuto = !S.exportAuto; S.exportError = ''; save(); if (S.exportAuto) writeFolder(true); render(); }
    else if (a === 'ghauto') { S.ghAuto = !S.ghAuto; save(); render(); if (S.ghAuto) autoGitHub(); }
    else if (a === 'units') { S.units = S.units === 'us' ? 'metric' : 'us'; save(); render(); }
    else if (a === 'hbpick') callAsync('habitsPick').then(function (o) { refreshNative(); habitsGot(o, false); });
    else if (a === 'hbread') habitsRefresh(false);
    else if (a === 'hbok') habitsCommit();
    else if (a === 'hbno') { hbPending = null; render(); }
    else if (a === 'hbforget') {
      if (confirm('Forget the Habits backup folder? What Lumen already brought over stays.')) { call('habitsForget'); refreshNative(); render(); }
    }
    else if (a === 'restore') restore();
    else if (a === 'wipe') {
      if (confirm('Delete all Lumen data on this phone? A backup file you saved is not affected.')) { S = blank(); save(); cur = null; toast('All data deleted'); render(true); }
    }
  });

  $view.addEventListener('input', function (e) { if (e.target && /^ci-(energy|stress)$/.test(e.target.id || '')) ciInput(e.target); });
  $view.addEventListener('change', function (e) {
    if (e.target && /^ci-(energy|stress)$/.test(e.target.id || '')) ciInput(e.target);
    if (e.target.id === 'wlb') {
      var v = parseFloat(e.target.value);
      if (v >= 60 && v <= 500) { S.goals.weightLb = v; save(); toast('Weight saved. It applies from the next sync.'); }
    }
  });

  window.addEventListener('error', function (e) { if (hasNative()) try { call('logError', { msg: e.message + ' @' + e.lineno }); } catch (x) { } });

  // In a browser there is no boot call: start now. In the app, MainActivity calls __lumenBoot.
  if (!window.LumenNative) { load(); render(true); }
})();
