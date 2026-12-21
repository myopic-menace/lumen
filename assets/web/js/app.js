/* Lumen app: screens, storage and import. Everything stays on the phone. */
(function () {
  'use strict';
  var AH = window.LumenAutoHabit, ZN = window.LumenZones, HW = window.LumenHCWrite, OP = window.LumenOptimize, P = window.LumenParse, SC = window.LumenScore, SM = window.LumenSample, RG = window.LumenRing, LS = window.LumenStore, HB = window.LumenHabits, QZ = window.LumenQuiz, HC = window.LumenHC, PR = window.LumenProgress, IN = window.LumenInsights, VO = window.LumenVoice, LB = window.LumenLookback, BR = window.LumenBathroom, SX = window.LumenSexual, CL = window.LumenClear, CR = window.LumenCare, NT = window.LumenNotice, PE = window.LumenPersonal, IG = window.LumenIngredients, FD = window.LumenFoods, SR = window.LumenSources, CY = window.LumenCycle, GL = window.LumenGLP, AL = window.LumenAltitude, OX = window.LumenOura, DT = window.LumenDaytime, MN = window.LumenMeno, FY = window.LumenFoodDay;
  var L = window.Lumen = { version: '0.43.0' };
  // The maker's app (through Health Connect), its export and Lumen's direct read are one ring for baselines (score.js).
  SC.sameRing(HC.RING_APP);
  // Thousands separators as toLocaleString('en-US') writes them, without building a formatter on every call (score.js).
  var fmtNum = SC.fmtNum;
  var S = blank(), tab = 'today', cur = null, ringSel = 'readiness', range = 30, monSel = null, cache = {};
  var nativeTok = null, cbs = {}, cbN = 0;
  var ringInfo = null, ringMsg = '', ringError = '', ringBusy = false, ringEnd = null, gh = null;
  var logDay = null, logType = null, logEdit = null, repeatTime = null, written = {}, exportTimer = null, exportBusy = false, exportAgain = false;
  var $view = document.getElementById('view');
  // 0.89.2: the scroll listener that set html.scrolled is gone. The veil it switched on was retired in 0.88, and changing a
  // class on the page root at the start and end of every scroll restyled the whole page for nothing.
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
  /* The saved records, read from the phone. Newer builds hand the file over as it is (0.74): wrapped in a JSON reply it
     was escaped on the way out and parsed twice on the way in, a couple of megabytes each time Lumen opens. An empty
     string means there is no file yet (a saved file is never empty); null is a failed read, as before. */
  function readNative() {
    var N = window.LumenNative;
    if (!N.getState) return call('getState');
    var t = N.getState(nativeTok);
    if (t === '') return { missing: true };
    return typeof t === 'string' ? { state: t } : null;
  }
  // Run once the screen has been drawn. A hidden page gets no frames, so a short timer backs it up.
  function afterPaint(f) {
    var ran = false, go = function () { if (!ran) { ran = true; f(); } };
    if (window.requestAnimationFrame) requestAnimationFrame(function () { setTimeout(go, 0); });
    setTimeout(go, 400);
  }
  function callAsync(method, args) {
    return new Promise(function (res) { var id = ++cbN; cbs[id] = res; args = args || {}; args.cb = id; var reply=call(method,args); if (reply && reply.ok===false && !reply.pending) { delete cbs[id]; res(reply); } });
  }
  window.__lumenCb = function (id, o) { var f = cbs[id]; delete cbs[id]; if (f) f(o); };
  window.__lumenBoot = function (tok) { nativeTok = tok; boot(); };
  /* 0.37 morning summary: the phone runs this page once without a screen after the morning ring read. It saves any
     waiting ring readings the same way Sync now does, then hands back one line for a notification. Nothing is drawn. */
  var bgOnly = false;
  window.__lumenBg = function (tok) {
    nativeTok = tok; bgOnly = true;
    function done(o) { try { call('summaryDone', o || { skip: false }); } catch (e) { } }
    try {
      var reply = readNative();
      if (!reply || !reply.state) return done(null);
      var o = JSON.parse(reply.state); validateShape(o);
      S = LS.migrate(Object.assign(blank(), o)); cache = {};
      if (S.sample) return done({ skip: true });
      var ri = call('ringStatus') || {}, tr = ri.pendingTransfer;
      ringInfo = ri;
      (tr ? applyTransfer({ ok: true }, ri, tr).catch(function (e) { try { call('logError', { msg: 'summary transfer: ' + e.message }); } catch (x) { } }) : Promise.resolve())
        .then(function () { done(morningSummary()); }, function () { done(null); });
    } catch (e) { try { call('logError', { msg: 'summary: ' + e.message }); } catch (x) { } done(null); }
  };
  // The calendar day Lumen last drew for. When it changes (left open overnight, or opened again the next morning),
  // Today and the Log move to the new day instead of quietly staying on yesterday.
  var dayNow = null;
  function newDay() { var t = today(); if (t === dayNow) return; if (dayNow) { cur = null; logDay = t; } dayNow = t; }
  L.insets = function (t, b) {
    document.documentElement.style.setProperty('--st', t + 'px');
    document.documentElement.style.setProperty('--sb', b + 'px');
  };
  /* 0.89.2: the keyboard's height, from the phone (MainActivity). The page ends at the top of the keyboard, the tab bar
     steps out of the way, and the field being typed in is brought into view. If the phone already made the page
     shorter for the keyboard, only the part it did not cover is taken off, so the room is never made twice. */
  var kbFull = window.innerHeight;
  L.kb = function (px) {
    var r = document.documentElement;
    if (!(px > 0)) { kbFull = window.innerHeight; r.classList.remove('kb-up'); r.style.removeProperty('--kb'); return; }
    var need = Math.max(0, Math.round(px - Math.max(0, kbFull - window.innerHeight)));
    r.style.setProperty('--kb', need + 'px');
    r.classList.add('kb-up');
    var a = document.activeElement;
    if (a && a !== document.body && $view.contains && $view.contains(a) && a.scrollIntoView) setTimeout(function () { try { a.scrollIntoView({ block: 'nearest' }); } catch (e) { } }, 30);
  };
  L.back = function () {
    if (askNow) { askNow.close('cancel'); return true; }
    if (support) { support = null; render(true); return true; }
    if(panel) { auroraAction('close'); return true; }
    if (breath && breath.running) { endBreath(false); return true; }
    if (quiz?.kind==='evening' && quiz.page>0) return qAct('qprevpage');
    if (quiz && quiz.step) { keepQuiz(); quiz.step--; render(true); return true; }
    if (overlay()) { closeOverlays(); render(true); return true; }
    if (tab==='log' && weekOpen) { weekOpen=false; render(); return true; }
    if (tab === 'log' && repeatTime) { repeatTime = null; render(); return true; }
    if (tab === 'log' && bundle) { bundle = null; render(); return true; }
    if (tab === 'log' && bulk) { bulk = null; render(); return true; }
    if (tab === 'log' && (logType || logEdit)) { logType = null; logEdit = null; render(); return true; }
    if (tab === 'log' && (voiceRes || fsearch)) { voiceRes = null; fsearch = null; render(); return true; }
    if (tab === 'log' && rcp) return flowAct('fback');
    if (tab === 'log' && !flow && logPane === 'food') return logAct('lpane', 'all');
    if (tab === 'log' && (flow === 'cycle' || flow === 'glp')) { flowAct('fback'); render(true); return true; }
    if (tab === 'log' && flow) { if (sPick) sPick = null; else flowReset(); render(true); return true; }
    if (tab === 'log' && wHide && S.workout) { wHide = false; render(); return true; }
    if (tab === 'habits' && dice) { dice = null; render(); return true; }
    if (tab === 'habits' && press) { press = null; render(); return true; }
    if (tab === 'habits' && (habEdit === 'new' || todoEdit === 'new')) { resetForms(); render(); return true; }
    if (tab === 'habits' && (habOpen || todoOpen)) { habOpen = todoOpen = null; resetForms(); render(true); return true; }
    if (tab === 'data' && setSub) { setSub = null; render(true); return true; }
    if (tab === 'data') { leaveSettings(); return true; }
    if (tab === 'today' && sheet) { sheet = null; render(); return true; }
    if (tab === 'today' && met) { metBack(); return true; }
    if (tab === 'trends' && tCmp && tv?.area) return trendAct('vcmpset', '');
    if (tab === 'trends' && tv) return trendAct('vback');
    if (tab === 'trends' && tTab === 'metrics' && tSearch && range !== 'month') return trendAct('vsearch');
    if (tab === 'trends' && tTab !== 'overview' && range !== 'month') return trendAct('vtab','overview');
    if (tab !== 'today') { go('today'); return true; }
    return false;
  };
  L.afterImport = function (o) { if (!blocked) finishImport(o); };
  L.ringProgress = function (m) {
    ringMsg = m;
    var st = ringStageOf(m), el = document.getElementById('ringmsg');
    // The pairing screen ticks its steps off as the phone reports them; within a step only the line of text changes.
    if (st !== ringStage && ringBusy && tab === 'data' && setSub === 'ring') { ringStage = st; render(); return; }
    ringStage = st;
    if (el) el.textContent = m;
    if (PTR.busy && PTR.ring) pullSay(m);
  };

  var blocked = false, recovering = false;
  function boot() {
    try {
      var raw;
      if (hasNative()) {
        var reply = readNative();
        if (!reply || reply.ok === false || (reply.missing !== true && !reply.state)) throw Error();
        raw = reply.missing === true && reply.state === undefined ? null : reply.state;
      } else raw = localStorage.getItem('lumen.state');
      if (raw !== null) {
        if (typeof raw !== 'string' || !raw) throw Error();
        var o = JSON.parse(raw);
        validateShape(o);
        S = LS.migrate(Object.assign(blank(), o));
      } else if (blocked) throw Error(); // do not quietly reset after a failed read
      else S = blank();
    } catch (_) {
      blocked = true;
      document.getElementById('tabs').style.display = 'none';
      $view.innerHTML = '<div class="glass card" role="alert"><h2>Couldn’t open your records</h2>' +
        '<p>Saving and sync are paused. Check free space or update Lumen, then retry.</p>' +
        '<button class="btn" data-act="retry-load">Retry</button>' +
        '<button class="btn ghost" data-act="recover-backup">Restore a backup</button>' +
        '<p class="small muted">Lumen will keep a local copy of the original file before replacing it.</p></div>';
      return;
    }
    blocked = false;
    document.getElementById('tabs').style.display = '';
    cache = {}; rmC = null;
    readReviewDrafts();
    var logDraftVals = readLogDraft();
    // Opening: taps made on the widget come in first so the first screen is right. The reminder list and the widgets
    // are then handed to the phone after that screen is drawn, not before it (0.74): they are file writes and widget
    // redraws, and nothing on the screen waits for them.
    var phoneLater = false;
    if (hasNative()) { refreshNative(); bgSeen = ringInfo && +ringInfo.bgSaved || 0; if (retryWrite || pullActions()) saveNow(); else phoneLater = true; }
    render(!hasNative());
    if (phoneLater) afterPaint(syncPhone);
    if (logDraftVals) fillLogDraft(logDraftVals);
    if (hasNative()) { autoSync(); hcAuto(); autoGitHub(); }
  }
  function validateShape(o) {
    const obj = x => x && typeof x === 'object' && !Array.isArray(x);
    if (!obj(o) || !obj(o.days) || Object.values(o.days).some(x => !obj(x)) ||
        (o.v !== undefined && (!Number.isInteger(o.v) || o.v < 0 || o.v > LS.SCHEMA)) ||
        (o.log !== undefined && (!Array.isArray(o.log) || o.log.some(e => !obj(e)))) ||
        (o.items !== undefined && (!obj(o.items) || Object.keys(LS.blankLog().items).some(k =>
          k in o.items && (!Array.isArray(o.items[k]) || o.items[k].some(i => !obj(i)))))) ||
        (o.combos !== undefined && !Array.isArray(o.combos))) throw Error('Invalid state');
  }
  function recoverState(candidate) {
    if (!blocked || recovering) return;
    recovering = true;
    try {
      candidate.exportAuto = candidate.ghAuto = false;
      const raw = JSON.stringify(candidate);
      if (hasNative()) {
        if (!call('preserveState')?.ok || !call('saveState', {state:raw})?.ok) throw Error();
      } else {
        const original = localStorage.getItem('lumen.state');
        if (original === null) throw Error();
        localStorage.setItem('lumen.recovery.' + Date.now(), original);
        localStorage.setItem('lumen.state', raw);
      }
    } catch (_) {
      toast('Could not safely replace the file. Check storage and retry.');
      return;
    } finally { recovering = false; }
    clearReviewDrafts();
    boot();
    if (!blocked) toast('Backup restored. Automatic exports paused.');
  }
  /* Saving writes the whole state to the phone and recomputes the reminders and the widget, which takes a moment once
     there are years of history. So a change is drawn first and written right after that frame, not before it: the tap
     answers at once. Leaving Lumen writes straight away, and saveNow() is for the few places that must know it worked. */
  // A failed write still needs a lifecycle retry. Keep it separate from the
  // scheduled frame so the next edit can schedule normally without a busy loop.
  var saveDue = false, saveT = null, retryWrite = false;
  function needsWrite() { return saveDue || retryWrite; }
  function save() {
    if (blocked) return false;
    cache = {}; rmC = null;
    supportScan();
    if (saveDue) return true;
    saveDue = true;
    var flush = function () { if (saveDue) saveNow(); };
    if (window.requestAnimationFrame) requestAnimationFrame(function () { setTimeout(flush, 0); });
    saveT = setTimeout(flush, 400); // a hidden page gets no frames
    return true;
  }
  function saveNow(restoring) {
    if (blocked) return false;
    rmC = null;
    saveDue = false; clearTimeout(saveT); saveT = null;
    // Widget taps made since Lumen last looked go in first, so the rows written for the widget below keep them.
    if (!restoring) pullActions();
    try {
      var t = JSON.stringify(S);
      if (hasNative()) {
        var N = window.LumenNative, saved = N.saveState ? JSON.parse(N.saveState(nativeTok, t) || 'null') : call('saveState', { state: t });
        if (!saved || !saved.ok) throw new Error(saved && saved.error || 'Phone storage did not confirm the save');
      } else localStorage.setItem('lumen.state', t);
    } catch (e) {
      // Replacement snapshots are rolled back by the caller and must never be retried.
      if (!restoring) {
        retryWrite = true;
        var banner = document.getElementById('unsaved'); if (banner) banner.hidden = false;
      }
      toast('Could not save: ' + e.message);
      return false;
    }
    retryWrite = false;
    var warning = document.getElementById('unsaved'); if (warning) warning.hidden = true;
    cache = {};
    if (!restoring && hasNative() && S.widgetApplied && S.widgetApplied.length) {
      try {
        var ack = call('ackActions', { ids: S.widgetApplied });
        if (ack && ack.ok) S.widgetApplied = [];
      } catch (e) { /* the saved IDs suppress replay until acknowledgement succeeds */ }
    }
    revision++; scheduleExport();
    syncPhone();
    return true;
  }
  function pullActions() {
    if (!hasNative()) return 0;
    var r = null; try { r = call('takeActions'); } catch (e) { r = null; }
    if (r && Array.isArray(r.items) && r.items.length) phoneFresh();
    var n = r && Array.isArray(r.items) && r.items.length ? applyPhoneLogs(r.items) + HB.applyActions(S, r.items) : 0;
    if (n) cache = {};
    // A replay may have no new changes but still needs a durable save and acknowledgement.
    return n || (r && Array.isArray(r.items) ? r.items.length : 0);
  }
  // Taps that log something, made while Lumen was closed: a supplement's Taken button, the widget's water button.
  // Applied once each (the receipts in widgetApplied are written by HB.applyActions right after this).
  function applyPhoneLogs(items) {
    var n = 0, seen = new Set(S.widgetApplied || []);
    items.forEach(function (a) {
      if (!a || (a.actionId && seen.has(a.actionId)) || !/^\d{4}-\d\d-\d\d$/.test(a.day || '')) return;
      if (a.actionId) seen.add(a.actionId);
      try {
        var stamp = LS.localStamp(new Date(a.ts || Date.now()));
        if (a.type === 'water' && a.ml > 0) { LS.add(S, 'water', { ml: +a.ml }, { at: stamp }); n++; }
        else if (a.type === 'foodTake') n += fdTake(a, stamp);
        else if (a.type === 'suppTake') {
          var x = LS.items(S, 'supplement').filter(function (i) { return i.id === a.id; })[0];
          if (!x || x.med) return;
          var sl = suppSlots(x).indexOf(a.slot) >= 0 ? a.slot : suppSlots(x)[0];
          if (suppState(a.day)[x.id + '|' + sl]) return;
          LS.add(S, 'supplement', suppEntry(x, sl), { at: LS.dayOf(S, stamp) === a.day ? stamp : a.day + 'T' + (todOf(sl)[2] || '12:00') });
          n++;
        }
      } catch (e) { /* the item was removed meanwhile */ }
    });
    return n;
  }
  // The usual glass: the amount logged most often lately, else 250 ml.
  function usualWater(entries) {
    var c = {}, best = 250, top = 0;
    (entries || S.log.slice(-400)).forEach(function (e) { if (!e.del && e.type === 'water' && e.ml > 0) { c[e.ml] = (c[e.ml] || 0) + 1; if (c[e.ml] > top) { top = c[e.ml]; best = e.ml; } } });
    return Math.round(best);
  }
  // The health widget: readiness, sleep, HRV and resting heart rate from the newest ring day, said with that day.
  function healthCells() {
    var l = dayList(), d = l[l.length - 1];
    if (!d || S.sample) return { cells: [], asof: 'No ring data yet' };
    var r = S.days[d] || {}, sc = scores(d), hrv = SC.signal(r, 'hrv'), rest = restHR(r);
    return { cells: [
      { v: sc.readiness.score === null ? '–' : String(sc.readiness.score), l: 'Readiness' },
      { v: r.total ? SC.hm(r.total) : '–', l: 'Sleep' },
      { v: hrv != null ? Math.round(hrv) + ' ms' : '–', l: 'HRV' },
      { v: rest != null ? Math.round(rest) + ' bpm' : '–', l: r.hrRest !== undefined ? 'Resting HR' : 'Lowest HR' }],
      asof: d === today() ? 'Last night' + (ringInfo && ringInfo.lastSync ? ' · synced ' + clock(LS.localStamp(new Date(ringInfo.lastSync)).slice(11)) : '') : 'Newest day: ' + nice(d, true),
      // The widget is drawn again while Lumen is closed: once the day has moved on, "Last night" would be wrong.
      day: today(), later: 'From ' + nice(d, true) + ' · open Lumen for newer' };
  }
  /* 0.51 widgets. "Today's scores": readiness, sleep and movement with a word each. "Activity": the movement score
     and today's steps, active calories and cardio this week, each against its target. Read-only, like Health. */
  function scoreCells() {
    var d = today(), r = S.days[d] || {}, sc = liveScores(d), word = function (s) { return s === null ? '' : SC.band(s); };
    if (S.sample) return { cells: [], asof: 'No ring data yet' };
    return { cells: ['readiness', 'sleep', 'activity'].map(function (k) {
      var s = sc[k].score;
      return { v: s === null ? '–' : String(s), l: k === 'activity' ? 'Movement' : k === 'sleep' ? 'Sleep' : 'Readiness', w: k === 'sleep' && r.total ? SC.hm(SC.slept(r) || r.total) : word(s) };
    }), day: d, asof: ringInfo && ringInfo.lastSync ? 'Synced ' + clock(LS.localStamp(new Date(ringInfo.lastSync)).slice(11)) : 'Today' };
  }
  function activityCells() {
    var d = today(), g = OP.plan(S, d), r = S.days[d] || {}, sc = liveScores(d).activity.score, cal = calNow(r, d), wb = weekBudget();
    var n = function (v) { return fmtNum(Math.round(v)); }, pct = function (v, goal) { return v != null && goal > 0 ? Math.min(100, Math.round(v / goal * 100)) : 0; };
    var rest = g.mode === 'rest', rows = [];
    if (!rest) {
      if (r.steps != null || !noSteps()) rows.push({ l: 'Steps', v: r.steps != null ? n(r.steps) + ' of ' + n(g.steps) : 'of ' + n(g.steps), p: pct(r.steps, g.steps) });
      rows.push({ l: 'Active', v: cal != null ? n(cal) + ' of ' + n(g.cal) + ' kcal' : 'of ' + n(g.cal) + ' kcal', p: pct(cal, g.cal) });
    }
    rows.push({ l: 'Cardio', v: n(wb.done || 0) + ' of ' + n(wb.goal) + ' min/wk', p: pct(wb.done || 0, wb.goal) });
    var mv = (r.moves || []).length;
    return { day: d, score: sc === null ? '–' : String(sc), word: rest ? 'Rest day' : sc === null ? 'Movement' : 'Movement · ' + SC.band(sc), rows: rows,
      asof: mv ? mv + ' workout' + (mv > 1 ? 's' : '') + ' noticed today' : ringInfo && ringInfo.lastSync ? 'Synced ' + clock(LS.localStamp(new Date(ringInfo.lastSync)).slice(11)) : 'Today' };
  }
  var REMIND_DAYS = 28;
  // Hand the phone what it needs while Lumen is closed: upcoming reminders and the widget's rows.
  function syncPhone() {
    if (blocked || bgOnly) return false;
    if (!hasNative()) return;
    try {
      try { bedNow(); } catch (e) { }
      var nudge = S.diceNudgeAt > Date.now() ? [{ at: S.diceNudgeAt, key: 'd:' + S.diceNudgeAt, act: 'dice', title: 'Time to roll the dice', text: 'Pick one thing, then back to your break.' }] : [];
      var srem = []; try { srem = suppReminders(Date.now()); } catch (e) { srem = []; }
      try { srem = srem.concat(FY.reminders(S, Date.now(), REMIND_DAYS, function (d) { return LS.forDay(S, d); }, today())); } catch (e) { }
      try { srem = srem.concat(CR.reminders(S, Date.now(), REMIND_DAYS, function (d) { return LS.forDay(S, d); })); } catch (e) { }
      // Four weeks ahead, so reminders keep coming even if Lumen isn't opened for a while.
      try { hcSexSync(); } catch (e) { }
      try { hcAllSync(); } catch (e) { }
      phoneOnce('setReminders', { bundle: bgS().bundle, items: HB.reminders(S, Date.now(), REMIND_DAYS).concat(QZ.reminders(S, Date.now(), REMIND_DAYS), nudge, srem).sort(function (a, b) { return a.at - b.at; }).slice(0, 1200) });
      try { phoneOnce('bgSet', { cfg: bgConfig() }); } catch (e) { }
      var wd = HB.widgetData(S, Date.now()), nx = null;
      try { nx = nextAction(); } catch (e) { nx = null; }
      if (nx) wd.next = { day: HB.today(S), text: nx.text, sub: nx.sub, act: nx.act, id: nx.id, btn: nx.btn };
      var wday = HB.today(S); wd.water = { ml: usualWater(), us: S.units === 'us', day: wday, total: LS.summary(S, wday).waterMl || 0 };
      try { wd.health = healthCells(); } catch (e) { }
      try { wd.scores = scoreCells(); } catch (e) { }
      try { wd.activity = activityCells(); } catch (e) { }
      phoneOnce('setWidget', { data: wd }, JSON.stringify(Object.assign({}, wd, { made: 0 }))); // made is only the time this was built
    } catch (e) { }
  }
  /* 0.74: every save used to hand the phone the reminder list, the background settings and the widget rows again, and
     the phone wrote each to its own file and redrew every widget, even when nothing in them had changed (logging a
     meal changes none of the three). Now a list goes over only when it differs from the one the phone last took.
     Anything the phone may have changed on its side starts this over: a tap on a widget or a reminder's Done button
     (phoneFresh, from pullActions and on coming back to Lumen), and ten minutes passing. */
  var phoneSent = {};
  function phoneFresh() { phoneSent = {}; }
  function phoneOnce(method, args, same) {
    var t = same || JSON.stringify(args), was = phoneSent[method], now = Date.now();
    if (was && was.t === t && now - was.at >= 0 && now - was.at < 600000) return;
    delete phoneSent[method];
    var r = call(method, args);
    // "held" is the phone declining the list because a widget tap is waiting; it must be offered again.
    if (r && r.ok && !r.held) phoneSent[method] = { t: t, at: now };
  }
  function takeActions() {
    if (blocked) return false;
    if (!hasNative()) return;
    if (retryWrite || pullActions()) saveNow(); else syncPhone();
  }
  // Coming back to Lumen: widget taps come in, the ring syncs if it has been a while, and anything half typed stays.
  L.resume = function () { if (blocked) return; phoneFresh(); updateSky(); refreshNative(); if (bgNewer()) reloadState(); takeActions(); keepInputs(true); autoSync(); hcAuto(); autoGitHub(); };
  /* 0.52: the morning summary runs Lumen's page a second time in the background and saves what it read from the ring.
     When this page was only hidden (not closed) at the time, what it holds is older than the saved file, and its next
     save would put last night back out of the records. So coming back, it reads the file again first. */
  var bgSeen = 0;
  function bgNewer() { var t = ringInfo && +ringInfo.bgSaved || 0; return t > bgSeen && !needsWrite(); }
  function reloadState() {
    bgSeen = ringInfo && +ringInfo.bgSaved || 0;
    try {
      var reply = readNative();
      if (!reply || !reply.state) return false;
      var o = JSON.parse(reply.state); validateShape(o);
      S = LS.migrate(Object.assign(blank(), o));
      cache = {}; rmC = null; bedC = null;
      render();
      return true;
    } catch (e) { try { call('logError', { msg: 'reload after summary: ' + e.message }); } catch (x) { } return false; }
  }
  // The widget's Next box opens Lumen at a step. Only these steps, and a food opens ready to log, not logged.
  L.runAction = function (a, id) {
    if (blocked) return;
    a = String(a || ''); id = String(id || '');
    try {
      closeOverlays();
      if (a==='morning' || a==='evening') {
        if (QZ.due(S,HB.today(S))===a) { tab='today'; startQuiz(a); }
        else go('today');
      }
      else if (a === 'qstart' && /^(setup|morning|evening)$/.test(id)) { tab = 'today'; qAct('qstart', id); }
      else if (a === 'qfloor') { tab = 'today'; go('today'); }
      else if (a === 'nacheck') naAct('nacheck', '');
      else if (a === 'nafood') { openLogDay(today()); openSavedFood(id); render(); }
      else if (a === 'voice') { tab = 'log'; logDay = HB.today(S); go('log'); voiceStart(); }
      else if (a === 'breathe') { tab = 'today'; go('today'); qAct('qbreathe', /^(slow|box|4-7-8|sigh)$/.test(id) ? id : '4-7-8'); }
      else if (a === 'dice') { resetForms(); go('habits'); diceOpen(); dice.spin = true; render(); }
      // Long-press shortcuts on Lumen's icon: open a Log tile's screen on today. Nothing is logged by the tap.
      else if (a === 'flow' && /^(food|supp|checkin|move|cycle|glp)$/.test(id)) { openLogDay(today()); wHide = false; flowAct('fopen', id); render(); }
      // A care routine reminder opens that routine's page, ready to log.
      else if (a === 'careoral' || a === 'caream' || a === 'carepm') { openLogDay(today()); wHide = false; flowAct('fopen', 'care'); care = a === 'careoral' ? { page: 'oral' } : { page: 'skin', when: a === 'caream' ? 'morning' : 'evening' }; render(); }
      else go('today');
    } catch (e) { go('today'); }
  };

  /* ---------- helpers ---------- */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // The Lumen day: it starts at 3 AM (Settings → day start), the same for Today, Log, Habits and every count.
  function calToday() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return typeof S === 'object' && S && window.LumenHabits ? window.LumenHabits.today(S) : calToday(); }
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
  // A day can exist with no night in it (steps from Health Connect, a day not worn). Every score is then an empty
  // one, never null, so no screen has to check before reading it.
  function scores(d) {
    if (!cache[d]) {
      var s = SC.day(S.days, d, Object.assign(OP.plan(S,d), { drank: drankBefore(d), us: S.units === 'us' })), none = function () { return { score: null, parts: [], notes: [] }; };
      cache[d] = { sleep: s.sleep || none(), readiness: s.readiness || none(), activity: s.activity || none() };
    }
    return cache[d];
  }
  /* 0.58: Today's scores while today is still going. Movement counts the last 24 hours (SC.activityLive): yesterday's
     steps and active calories fade out across the day, so the morning doesn't start at zero. Every other day, and
     Trends, history, exports and the day's stored score, use scores(d) as before. */
  function dayFrac(d) {
    var p = d.split('-'), start = new Date(+p[0], +p[1] - 1, +p[2]).getTime();
    return Math.max(0, Math.min(1, (Date.now() - start) / 864e5));
  }
  /* 0.90: a day's sleep score alone, for the ideal bedtime, which reads it for 60 nights. Taking it from scores(d) worked
     out readiness and movement too, each with its own 60-day baselines, for every one of those nights: most of what
     opening Lumen did. It is the same number (readiness's other parts never feed the sleep score), and a day whose
     scores are already worked out is read from them. */
  function sleepScoreOf(d) {
    if (cache[d]) return cache[d].sleep.score;
    var k = 'sleep:' + d;
    if (!(k in cache)) { var s = SC.sleepScore(S.days, d, OP.plan(S, d)); cache[k] = s ? s.score : null; }
    return cache[k];
  }
  function liveScores(d) {
    var sc = scores(d);
    if (d !== today() || S.sample) return sc;
    var a = SC.activityLive(S.days, d, OP.plan(S, d), dayFrac(d));
    return a ? { sleep: sc.sleep, readiness: sc.readiness, activity: a } : sc;
  }
  // The days Today can step through: every ring day, and today itself even before the ring has anything for it.
  function navDays() { var l = dayList(), t = today(); if (l.indexOf(t) < 0) { l.push(t); l.sort(); } return l; }
  function toast(msg, own) {
    // While the support page is up nothing else in the app talks over it: only its own messages (own) show.
    if (support && !own) return;
    var t = document.getElementById('toast'); t.textContent = msg;
    // A plain message replacing one with an Undo button: drop the button's tap area too, or it stays over the page unseen.
    t.classList.remove('act'); t.onclick = null; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on', 'act'); }, 2800);
  }
  function haptic() { if (hasNative()) try { call('haptic', {}); } catch (e) { } }
  /* 0.91 Duskfall: consequential and destructive choices ask in a centred dialog over a dim, blurred page, in place of the
     WebView's plain confirm box. Cancel is always there; Back, Escape and a tap outside cancel; the background is inert
     and focus returns to the control that asked. Without a real page (the test harness) it falls back to confirm(). */
  var askNow = null;
  function ask(title, msg, ok, fn, danger) {
    if (typeof HTMLDialogElement !== 'function' || !document.body || !document.body.appendChild) { if (confirm(title + (msg ? '\n\n' + msg : ''))) fn(); return; }
    if (askNow) askNow.close('cancel');
    var opener = document.activeElement, d = document.createElement('dialog');
    d.className = 'df-ask'; d.setAttribute('aria-labelledby', 'df-ask-t');
    d.innerHTML = '<h2 id="df-ask-t">' + esc(title) + '</h2>' + (msg ? '<p>' + esc(msg) + '</p>' : '') +
      '<div class="df-row"><button type="button" class="sk-close" value="cancel">Cancel</button><button type="button" class="btn' + (danger ? ' danger' : '') + '" value="ok">' + esc(ok) + '</button></div>';
    d.addEventListener('click', function (e) {
      if (e.target === d) { d.close('cancel'); return; }
      var b = e.target.closest && e.target.closest('button[value]'); if (b) d.close(b.value);
    });
    d.addEventListener('close', function () {
      askNow = null; var v = d.returnValue; d.remove();
      if (opener && opener.focus && document.contains(opener)) try { opener.focus({ preventScroll: true }); } catch (e) { }
      if (v === 'ok') fn();
    });
    document.body.appendChild(d); askNow = d; d.returnValue = ''; d.showModal();
    var first = d.querySelector(danger ? '.sk-close' : '.btn'); if (first) first.focus();
  }
  // 0.85 Skyglass: every score ring is the one aurora (#skRing in index.html). The label says which score it is.
  function colorFor(s) { return s === null ? 'url(#gMute)' : 'url(#skRing)'; }
  // Aurora (0.46): a good score's ring is the thick teal-blue-violet arc; fair is blue to violet, low stays rose.
  var DEFS = '<defs><linearGradient id="gGood" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--sk-a1)"/><stop offset=".5" stop-color="var(--sk-a2)"/><stop offset="1" stop-color="var(--sk-a3)"/></linearGradient>' +
    '<linearGradient id="gFair" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="var(--sk-a2)"/><stop offset="1" stop-color="var(--sk-a3)"/></linearGradient>' +
    '<linearGradient id="gLow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--sk-low)"/><stop offset="1" stop-color="var(--sk-a3)"/></linearGradient>' +
    '<linearGradient id="gMute" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--sk-muted)"/><stop offset="1" stop-color="var(--sk-muted)"/></linearGradient></defs>';
  var ICON = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    scan: '<svg viewBox="0 0 24 24"><path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 8v8M11 8v8M14 8v8M17 8v8"/></svg>',
    mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
  };

  /* ---------- rendering ---------- */
  function go(t, trendView=null, page=null) {
    panel='';
    support = null;
    closeOverlays();
    weekOpen=false; logAll = false; bulk = null; bundle = null; entMenu = null; tab = t; met = page; setSub = null; awayDraft = null; repeatTime = null; sheet = null; sheetIn = false; tv = trendView; tvPick = null; dice = null; habOpen = todoOpen = null; press = null; resetForms(); flowReset(); haptic();
    [].forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    render(true);
  }
  function render(anim) {
    if (blocked) return false;
    var days = dayList();
    newDay();
    // Today means today. Before the ring has synced it says so and still offers the next thing;
    // it used to fall back to the newest ring day, which showed yesterday under the Today tab with nothing to tap.
    if (!cur || (!S.days[cur] && cur !== today())) cur = today();
    if (tab !== 'today' || overlay() || !days.length) sheet = null;
    if (tab !== 'habits' || overlay() || habEdit || todoEdit) dice = null;
    if (autoHabits()) save();
    stepAutoSync();
    updateSky();
    skPal();
    var h = support ? viewSupport() : panel ? showPanel() : quiz ? viewQuiz() : breath ? viewBreath() : scan ? viewScan() : tab === 'data' ? viewData(days) : tab === 'log' ? viewLog() : tab === 'habits' ? viewHabits() : tab === 'trends' ? viewTrends(days) : !days.length && !met ? viewEmpty() : viewToday(navDays());
    // The entrance animation belongs to arriving on a screen only. Left on, it replays on every in-place render (a tap on a
    // score tile, the day arrows, a sync finishing) and the whole page jumps.
    // 0.89.2: an in-place render while the cards are still rising leaves them rising (paint marks the redrawn ones), where
    // dropping the class made every card snap 34 px mid-rise. The class goes once the arrival is over (skSettle).
    if (anim) $view.classList.remove('enter');
    var was = anim ? {} : dialsNow();
    const reviewing=quiz?.kind==='evening';
    const reviewTop=reviewing && !anim ? document.getElementById('review-scroll')?.scrollTop : 0;
    $view.classList.toggle('review-open', !!reviewing);
    $view.classList.toggle('today-home', tab === 'today' && !support && !met && !quiz && !breath && !scan && cur === today());
    const keepPatterns = !anim && tab === 'trends' && document.getElementById('more-patterns')?.open;
    paint(h, !anim && !support && !quiz && !breath && !scan);
    if (keepPatterns) {
      const more = document.getElementById('more-patterns');
      if (more) more.open = true;
    }
    if (reviewTop) document.getElementById('review-scroll').scrollTop=reviewTop;
    if (flow === 'tag' && tagDraft && tagDraft.typed && tab === 'log') tagFilter(tagDraft.name);
    if (anim) { void $view.offsetWidth; $view.classList.add('enter'); $view.scrollTop = 0; skSettle(); }
    // Dials sweep in from empty on arrival. On an in-place render they start where they were, so a tile tap leaves them
    // still and a new day moves each one from its old score to the new one.
    var fresh = [].filter.call($view.querySelectorAll('.rg'), function (c) { return !c._set; });
    fresh.forEach(function (c) { var k = dialKey(c); if (was[k] !== undefined) c.style.strokeDashoffset = was[k]; c._set = true; });
    if (fresh.length && window.getComputedStyle) getComputedStyle(fresh[0]).strokeDashoffset; // the transitions start from here
    requestAnimationFrame(function () { fresh.forEach(function (c) { c.style.strokeDashoffset = c.getAttribute('data-off'); }); });
    skSlide();
    skSpark();
    skFill();
    if (S.workout && !wTimer) wTimer = setInterval(wTick, 500);
    if ((S.htimer || (dice && dice.t0) || tagRuns().length) && !hTimer) hTimer = setInterval(hTick, 1000);
    // The sheet floats over the tab bar, and slides up only when it first opens.
    var app = document.getElementById('app'), sw = (sheet || dice) && $view.querySelector ? $view.querySelector('.sheetwrap') : null;
    if (app) app.classList.toggle('over', !!(sheet || dice || (tCmp && tab === 'trends' && tv && tv.area)));
    if (sw && sheetIn) sw.classList.add('in');
    sheetIn = false;
  }
  // The arrival (Duskfall Glide: a 900 ms rise after up to 325 ms of stagger) is over after 1.3 s: the cards are at rest.
  var skEnter = null;
  function skSettle() {
    clearTimeout(skEnter);
    skEnter = setTimeout(function () { try { $view.classList.remove('enter'); [].forEach.call($view.children || [], function (c) { c.classList.remove('sk-in'); }); } catch (e) { /* decoration only */ } }, 1300);
  }
  /* 0.85 Skyglass: choices slide, they never jump. The tab bar's aurora underline and each switch's highlight move to the
     new choice with a small spring. A switch that was redrawn starts its highlight from where it was before. */
  var skPrev = {};
  function skPlace(g, on, key, isTabs) {
    var ind = null;
    for (var c = g.firstElementChild; c; c = c.nextElementSibling) if (c.classList.contains('sk-ind')) { ind = c; break; }
    if (!ind) { ind = document.createElement('span'); ind.className = 'sk-ind'; ind.setAttribute('aria-hidden', 'true'); g.insertBefore(ind, g.firstChild); }
    g.classList.add('sk-on');
    if (!on || !g.getClientRects().length) { ind.style.opacity = '0'; return; }
    ind.style.opacity = '';
    /* A 3px gradient underline. In the tab bar it is 20px wide and sits 10px under the icon (0.92: Ev found it too
       close at 5px above the button's foot); under a Day / Week / Month switch it is up to 42px wide at the foot.
       0.92: moving, it simply slides across to the new choice at its own length, with no stretch (Ev, Dec 21). A quick
       second tap retargets from wherever it is; with reduced motion it just appears there. */
    var w = isTabs ? 20 : Math.min(42, on.offsetWidth), x = on.offsetLeft + (on.offsetWidth - w) / 2;
    var y = isTabs ? on.offsetTop + Math.round(on.offsetHeight / 2) + 11 + 7 : on.offsetTop + on.offsetHeight - 3;
    var t = 'translate(' + x + 'px,' + y + 'px)', was = skPrev[key];
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (was && was.t !== t && !calm) {
      // A highlight that was just drawn again starts from where the old one was.
      if (!ind.classList.contains('sk-go')) { ind.style.transform = was.t; ind.style.width = was.w + 'px'; void ind.offsetWidth; ind.classList.add('sk-go'); }
      ind.style.transform = t; ind.style.width = w + 'px';
    } else { ind.classList.remove('sk-go'); ind.style.transform = t; ind.style.width = w + 'px'; }
    skPrev[key] = { t: t, w: w, x: x };
  }
  // Decoration only: where the page has no real layout (the test DOM), it does nothing, and it never stops a render.
  function skSlide() {
    var tabs = document.getElementById('tabs');
    if (!tabs || !tabs.querySelector || !tabs.getClientRects || !$view.querySelectorAll) return;
    try {
      skPlace(tabs, tabs.querySelector('button.on'), 'tabs', true);
      [].forEach.call($view.querySelectorAll('.seg'), function (g, i) { skPlace(g, g.querySelector('button.on'), tab + ':' + g.className.replace(/ ?sk-on/, '') + ':' + i, false); });
    } catch (e) { /* a highlight that cannot be placed stays where it was */ }
  }
  window.addEventListener('resize', function () { skPrev = {}; skSlide(); });
  /* Light feedback (0.91 Duskfall): the control just ticked swells once after the redraw (0.88 sent out a ring of light).
     Only that one: every other ticked box or chosen chip stays still, however often the page is drawn again. */
  var skTap = null;
  $view.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    skTap = b ? { act: b.getAttribute('data-act'), id: b.getAttribute('data-id'), t: Date.now() } : null;
  }, true);
  function skSpark() {
    if (!skTap || Date.now() - skTap.t > 1500 || !$view.querySelector) return;
    var t = skTap; skTap = null;
    try {
      var q = '[data-act="' + t.act + '"]' + (t.id !== null ? '[data-id="' + String(t.id).replace(/["\\]/g, '') + '"]' : '');
      var el = $view.querySelector(q);
      // Food by your own day: Had It, Now, At and Half tick the row's box, so that box is the one that sparks.
      if (/^lz(had|now|at|half)$/.test(t.act) && t.id !== null) el = $view.querySelector('.fd-ck.on[data-id="' + String(t.id).replace(/["\\]/g, '') + '"]');
      if (!el || !el.classList || !el.matches('.chip, .tick, .dnchk, .fd-ck, .tgl, .seg button, .hrow, .dnrow, .erow, .line')) return;
      if (el.matches('.fd-ck') && !el.matches('.on')) return;
      if (el.matches('.hrow, .dnrow, .erow, .line') && !el.querySelector('.tick.done, .tick.on, .dnchk.on')) return;
      if (el.matches('.chip') && !el.matches('.on, .aq')) return;
      if (el.matches('.tgl') && !el.matches('.on')) return;
      el.classList.add('sk-spark');
      setTimeout(function () { el.classList.remove('sk-spark'); }, 800);
    } catch (e) { /* decoration only */ }
  }
  // Sliders fill with the palette up to the thumb and stay empty to its right (sk-range).
  function skFill(el) {
    var list = el ? [el] : $view.querySelectorAll ? $view.querySelectorAll('input[type=range]') : [];
    [].forEach.call(list, function (r) { var lo = +r.min || 0, hi = r.max === '' || r.max === undefined ? 100 : +r.max; if (r.style && r.style.setProperty) r.style.setProperty('--sk-fill', (hi > lo ? (r.value - lo) / (hi - lo) * 100 : 0) + '%'); });
  }
  $view.addEventListener('input', function (e) { if (e.target && e.target.type === 'range') skFill(e.target); }, true);
  // 0.91 Duskfall has a single palette and no theme picker. A saved S.pal stays in the data (it rides in backups) but
  // no longer changes the look.
  function skPal() {
    var r = document.documentElement;
    if (r && r.removeAttribute && r.getAttribute && r.getAttribute('data-sk-pal')) r.removeAttribute('data-sk-pal');
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { skPrev = {}; skSlide(); });
  function dialKey(c) { var b = c.closest ? c.closest('[data-ring]') : null; return b ? b.getAttribute('data-ring') : ''; }
  function dialsNow() {
    var o = {};
    [].forEach.call($view.querySelectorAll('.rg'), function (c) { var k = dialKey(c); if (k && c.style.strokeDashoffset) o[k] = c.style.strokeDashoffset; });
    return o;
  }
  // Put a screen's HTML in the view. With keep, cards whose HTML did not change stay as they are, so a small change on
  // Today rebuilds only the card it touched: no flash, no lost scroll, no re-laid-out glass.
  /* 0.93: any other fold stays as the person left it too. Turning on a gentle day, or a switch under "More options",
     redrew the card around the tap and shut the fold it was in. Folds are matched by their heading (numbers aside, so
     "3 more" and "2 more" are the same one) and their place among folds with that heading. One the page itself opens or
     closes, because what it is drawn from changed, still does. */
  function foldKeys(root) {
    var seen = {};
    return [].map.call(root.querySelectorAll('details'), function (d) {
      var t = d.querySelector('summary'), k = (d.dataset.fold || '') + '|' + (t ? t.textContent : '').replace(/[\d.,]+/g, '#');
      seen[k] = (seen[k] || 0) + 1;
      return [k + '|' + seen[k], d];
    });
  }
  function pageName(root) { var t = root.querySelector('h1, h2'); return t ? t.textContent : ''; }
  function keepFolds(fresh, keep) {
    var was = {};
    if (keep && pageName(fresh) === pageName($view)) foldKeys($view).forEach(function (x) { was[x[0]] = x[1]; });
    foldKeys(fresh).forEach(function (x) {
      var d = x[1], o = was[x[0]], drawn = d.hasAttribute('open');
      if (o && o._drawn === drawn) d.open = o.open;
      d._drawn = drawn;
    });
  }
  function paint(h, keep) {
    var tpl = document.createElement('template');
    if (!tpl.content) { $view.innerHTML = h; return; }
    tpl.innerHTML = h;
    var nu = [].slice.call(tpl.content.children), old = [].slice.call($view.children);
    // A sync or a tap inside an expanded section should not close it. A different next step starts closed.
    nu.forEach(function (n) {
      n._src = n.outerHTML;
      if (keep && n.dataset.fold && old.some(o => o.open && o.dataset.fold === n.dataset.fold)) n.open = true;
    });
    keepFolds(tpl.content, keep);
    // 0.89.2: arriving while the cards still rise, a card drawn again holds still instead of rising on its own.
    var entering = $view.classList.contains && $view.classList.contains('enter');
    if (entering) nu.forEach(function (n) { n.classList.add('sk-in'); });
    if (!keep || tpl.content.childNodes.length !== nu.length) { $view.textContent = ''; $view.appendChild(tpl.content); return; }
    if (nu.length === old.length) { nu.forEach(function (n, i) { if (old[i]._src !== n._src) $view.replaceChild(n, old[i]); }); return; }
    /* 0.89.2: a card that comes or goes (a section opening, a pane with one more block, a row finished) used to rebuild
       the whole page, so the header, the switches and every card were drawn again and the switch highlight lost its
       place. Now every block whose HTML is the same stays, in order, and only the rest is added or removed. */
    var at = 0;
    nu.forEach(function (n) {
      var hit = -1;
      for (var j = at; j < old.length; j++) if (old[j]._src === n._src) { hit = j; break; }
      if (hit < 0) { $view.insertBefore(n, old[at] || null); return; }
      for (var k = at; k < hit; k++) $view.removeChild(old[k]);
      at = hit + 1;
    });
    for (var k = at; k < old.length; k++) $view.removeChild(old[k]);
  }

  function viewEmpty() {
    return consoleHead(esc(dateKick(today())), 'Today') + todayAction() + evening(today()) + tagTimerCard() + homeBoard(today(), true) +
      todayFold('day', 'Day details', dueCard() + movesCard() + dayRow()) + roadmapRow() +
      '<div class="glass card empty"><svg viewBox="0 0 96 96">' + DEFS + '<circle cx="48" cy="48" r="36" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="8"/>' +
      '<circle cx="48" cy="48" r="36" fill="none" stroke="url(#gGood)" stroke-width="8" stroke-linecap="round" stroke-dasharray="226" stroke-dashoffset="80" transform="rotate(-90 48 48)"/></svg>' +
      '<h2>Bring in your ring data</h2><p class="muted">Lumen works out your sleep, readiness and movement scores on this phone from the ring maker\'s data export. Nothing leaves the phone.</p>' +
      '<button class="btn" data-act="import">Import ring export</button>' +
      '<button class="btn ghost" data-act="sample">Try it with sample data</button>' +
      '<button class="btn ghost" data-act="howto">How to get the export</button></div>';
  }

  function gearBtn() { return '<button class="iconbtn gear" data-act="settings" aria-label="Settings">' + ICON.gear + '</button>'; }
  var CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  function bandCls(sc) { return sc === null || sc === undefined ? 'none' : sc >= 70 ? 'good' : sc >= 60 ? 'fair' : 'low'; }
  // One score dial. big: the readiness hero (136 px, caption inside). Otherwise a 46 px dial for a tile.
  function dial(sc, big, cap) {
    var S0 = big ? 136 : 46, R = big ? 56 : 19, W = big ? 11 : 6, c = S0 / 2, C = 2 * Math.PI * R, off = sc === null ? C : C * (1 - sc / 100);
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
    return [(step < 1 ? Math.abs(diff).toFixed(1) : Math.abs(diff)) + (unit ? ' ' + unit : '') + (diff > 0 ? ' above usual' : ' below usual'), ''];
  }

  // What is open in the sheet over Today: 'score' (the dial in ringSel), 'move', 'body', 'floor', 'train' or 'mode'.
  var sheet = null, sheetIn = false;
  var UP = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14l5-5 5 5"/></svg>';
  // The notes under a readiness score: its own, then the night's, because readiness is built on that night. Movement's
  // notes stay on the Movement sheet (0.78: "Counts the last 24 hours..." was showing under Readiness).
  function dayNotes(sc) {
    var notes = [];
    ['readiness', 'sleep'].forEach(function (k) { sc[k].notes.forEach(function (n) { if (notes.indexOf(n) < 0) notes.push(n); }); });
    return notes;
  }
  // What sleep debt is measured against on a day, in hours: the person's own usual sleep (SC.sleepNeed), not the
  // roadmap's weekly target.
  function sleepNeedH(d) { return SC.sleepNeed(S.days, d, OP.plan(S, d).sleep); }
  /* Sleep debt is brought up unasked (the Today row, the morning summary) from 3 hours. Against a need taken from the
     person's own nights, two ordinary weeks land a couple of hours either side of zero by chance, so anything smaller
     would come and go for no reason. It still counts in readiness and has its own chart. */
  var DEBT_SAY = 180;
  function vitals(r, d) {
    var vit = [], low = SC.val(r, 'hrLow');
    if (SC.signal(r,'hrv')!=null) vit.push(['HRV', Math.round(r.hrv), 'ms', versus(r.hrv, usual(d, function (p) { return SC.source(r,'hrv')===SC.source(p,'hrv') ? SC.signal(p,'hrv') : null; }), 1, '', true)]);
    if (SC.signal(r,'hrAvg')!=null) vit.push(['Overnight mean',Math.round(r.hrAvg),'bpm',versus(r.hrAvg,usual(d,p=>SC.source(r,'hrAvg')===SC.source(p,'hrAvg')?SC.signal(p,'hrAvg'):null),1,'',false)]);
    if (low !== null) vit.push(['Lowest heart rate', Math.round(low), 'bpm', ['Recorded minimum','']]);
    if (r.tempDev !== undefined) vit.push(['Temperature', tempText(r.tempDev), tempUnit(), [Math.abs(r.tempDev) < 0.3 ? 'Normal' : r.tempDev > 0 ? 'Warmer than usual' : 'Cooler than usual', Math.abs(r.tempDev) < 0.3 ? '' : 'dn']]);
    if (r.resp !== undefined) vit.push(['Breathing', r.resp.toFixed(1), 'a minute', versus(r.resp, usual(d, function (p) { return p.resp; }), 0.5, '', false)]);
    return vit;
  }
  function floorState() {
    if (S.sample || !QZ.setupDone(S)) return null;
    var d = HB.today(S), hab = HB.habitsFor(S, d, true).some(function (x) { return x.done && x.value; }), F = QZ.floor(S, d, hab);
    return F.length ? { F: F, left: F.filter(function (x) { return !x.done; }), gear: QZ.gear(S, d) } : null;
  }
  function trainingNext() {
    if (S.restDays?.[today()] || LS.checkin(S,today())?.issue) return null;
    var list = PR.overview(S, today(), HB.settings(S).steps || {});
    if (!list.length) return null;
    var p = list[0].plan;
    return { name: p.sets ? p.exercise + (p.variant ? ' (' + p.variant + ')' : '') : p.activity, word: ACTION_WORD[list[0].action], plan: planText(p), n: list.length };
  }
  function moreLine(act, id, icon, color, title, sub) {
    return '<button class="line" data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : '') + '>' + badge(icon, color, true) + '<span class="k"><b>' + esc(title) + '</b><i>' + esc(sub) + '</i></span>' + CHEV + '</button>';
  }
  // The one next thing: something late, a quiz that is due, a fast log, a habit, a check-in, else the next workout.
  function trainingDue() {
    if (S.workout || dayMode() === 'mvd' || S.quizDone?.evening === HB.today(S)) return null;
    var log = LS.summary(S, today());
    return log.workoutMin || log.strength.length ? null : trainingNext();
  }
  /* 0.37: Due now. Only what is due at this hour: supplement doses whose time has come, habits for this part of the
     day, and to-dos due today or late. One tap each, with Undo. Nothing due, no card. Never more than four rows. */
  var PART = { morning: 0, anytime: 0, afternoon: 720, evening: 1020 };
  // Minutes into Lumen's day: after midnight, until the day turns over, it keeps counting past 24 hours.
  function partNow() { var nowS = LS.localStamp(new Date()); return nowS.slice(0, 10) === today() ? +nowS.slice(11, 13) * 60 + +nowS.slice(14, 16) : 1440 + +nowS.slice(11, 13) * 60; }
  // Has this habit's part of the day come? An evening habit isn't the next thing to do in the morning.
  function partDue(h) { return (PART[h.tod] || 0) <= partNow(); }
  // Close to bed: from 90 minutes before the wind-down starts, and through the small hours. No time to start moving.
  function nearBed() { try { var now = new Date(), hr = now.getHours(); return hr < 4 || hr * 60 + now.getMinutes() >= QZ.windDown(S, today()).at - 90; } catch (e) { return false; } }
  function dueNow() {
    if (S.sample) return null;
    var d = today(), nm = partNow();
    var skip = nextShown ? nextShown.key : '', out = { supps: [], rows: [], more: 0 };
    // At night Today lists the evening habits under "Before bed", so they are not also counted here.
    var bed = sky() === 'night';
    var st = suppState(d), slots = {};
    suppActive().forEach(function (x) {
      suppSlots(x).forEach(function (sl) {
        var t = todOf(sl)[2], m = t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0;
        if (st[x.id + '|' + sl] || m > nm + 30 || skip === 'nasupp:' + x.id) return;
        (slots[sl] || (slots[sl] = [])).push(x);
      });
    });
    TOD.forEach(function (t) { if (slots[t[0]]) out.supps.push({ slot: t[0], label: t[1], items: slots[t[0]] }); });
    var list = HB.habitsFor(S, d, true).filter(function (x) {
      var h = x.h;
      return countsToday(x) && x.began && !x.done && !x.skipped && !h.auto && h.kind !== 'timer' && (PART[h.tod] || 0) <= nm && !(bed && h.tod === 'evening');
    }).map(function (x) {
      var h = x.h, sub = h.kind === 'amount' ? num1(x.value) + ' of ' + num1(x.target) + (h.unit ? ' ' + h.unit : '') : x.target > 1 ? num1(x.value) + ' of ' + x.target + ' times' : '';
      return { kind: 'h', id: h.id, name: (h.emoji ? h.emoji + ' ' : '') + h.name, sub: sub, amount: h.kind === 'amount' };
    });
    var T = HB.todosFor(S, d);
    var todos = T.overdue.concat(T.today).filter(function (t) { return skip !== 'natodo:' + t.id; }).map(function (t) {
      return { kind: 't', id: t.id, name: t.name, sub: t.due && t.due < d ? 'To-do, late' : 'To-do, today' };
    });
    var rows = todos.filter(function (r) { return /late/.test(r.sub); }).concat(list, todos.filter(function (r) { return !/late/.test(r.sub); }));
    var room = Math.max(1, 4 - Math.min(out.supps.length, 2));
    out.supps = out.supps.slice(0, 2);
    out.rows = rows.slice(0, room); out.more = rows.length - out.rows.length;
    return out.supps.length || out.rows.length ? out : null;
  }
  function dueCard() {
    var D = dueNow(); if (!D) return '';
    var n = D.supps.length + D.rows.length + D.more;
    var h = '<div class="glass card duenow"><div class="dnh"><span class="kicker">Due now</span>' + (n > 1 ? '<span class="small muted">' + n + ' things</span>' : '') + '</div>';
    D.supps.forEach(function (g) {
      var names = g.items.map(function (x) { return x.name; });
      h += '<div class="dnrow">' + badge('pill', 'peri', true) + '<span class="k"><b>' + esc(g.label === 'Any time' ? 'Supplements' : g.label + ' supplements') + '</b><i>' + esc(names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '')) + '</i></span>' +
        '<button class="chip dnall" data-act="bduesupp" data-id="' + g.slot + '">' + (g.items.length > 1 ? 'Take All' : 'Taken') + '</button></div>';
    });
    D.rows.forEach(function (r) {
      h += '<button class="dnrow dntap" data-act="' + (r.kind === 'h' ? 'bduehab' : 'bduetodo') + '" data-id="' + esc(r.id) + '" aria-label="' + esc((r.amount ? 'Add one to ' : 'Done: ') + r.name) + '">' +
        '<span class="dnchk' + (r.amount ? ' plus' : '') + '">' + ic(r.amount ? 'plus' : 'check') + '</span><span class="k"><b>' + esc(r.name) + '</b>' + (r.sub ? '<i>' + esc(r.sub) + '</i>' : '') + '</span></button>';
    });
    if (D.more) h += '<button class="linkbtn dnmore" data-act="bduemore">' + D.more + ' more in Habits</button>';
    return h + '</div>';
  }
  /* 0.51: workouts the ring noticed (DT.moves: 10+ minutes at brisk effort, day.moves). It doesn't guess the sport;
     one tap logs a "Workout" with its minutes and calories, the other dismisses it. Nothing shows when a workout or
     cardio entry already covers that time, or for the moves of a day before yesterday. */
  function movesPending() {
    var out = [], seen = S.moveSeen || {};
    [SC.addDays(today(), -1), today()].forEach(function (d) {
      var r = S.days[d]; if (!r || !r.moves) return;
      r.moves.forEach(function (m) {
        var id = 'ring-mv-' + m.start; if (seen[id] || LS.find(S, id)) return;
        var s = Date.parse(m.start + ':00Z'), e = Date.parse(m.end + ':00Z');
        var cover = S.log.some(function (x) {
          if (x.del || ['workout', 'cardio', 'strength'].indexOf(x.type) < 0 || !x.at) return false;
          var t = Date.parse(x.at + ':00Z'), span = Math.max(15, +x.min || 0) * 60000;
          return t - span <= e + 15 * 60000 && t + span >= s - 15 * 60000;
        });
        if (!cover) out.push({ id: id, day: d, m: m });
      });
    });
    return out;
  }
  function movesCard() {
    var L = movesPending(); if (!L.length) return '';
    var h = '<div class="glass card duenow"><div class="dnh"><span class="kicker">Workout noticed</span>' + (L.length > 1 ? '<span class="small muted">' + L.length + '</span>' : '') + '</div>';
    L.slice(0, 3).forEach(function (o) {
      h += '<div class="dnrow">' + badge('bolt', 'aqua', true) + '<span class="k"><b>' + esc((o.day === today() ? '' : 'Yesterday ') + clock(o.m.start.slice(11)) + ' · ' + o.m.min + ' min') + '</b><i>' + esc('Effort like a brisk workout' + (o.m.kcal ? ' · about ' + o.m.kcal + ' kcal' : '')) + '</i></span>' +
        '<button class="chip dnall" data-act="mv-log" data-id="' + esc(o.id) + '">Log it</button><button class="chip" data-act="mv-no" data-id="' + esc(o.id) + '" aria-label="Not a workout">Not one</button></div>';
    });
    return h + '</div>';
  }
  function movesAct(a, id) {
    var o = movesPending().filter(function (x) { return x.id === id; })[0];
    S.moveSeen = S.moveSeen || {};
    if (a === 'mv-log' && o) {
      var f = { name: 'Workout', min: o.m.min }; if (o.m.kcal > 0) f.kcal = o.m.kcal;
      try { LS.add(S, 'workout', f, { at: o.m.start, id: o.id, src: 'ring' }); toast('Logged a ' + o.m.min + ' min workout'); }
      catch (e) { toast(e.message); }
    } else if (a === 'mv-no') toast('Okay, not logged');
    S.moveSeen[id] = Date.now();
    var cut = Date.now() - 7 * 864e5; Object.keys(S.moveSeen).forEach(function (k) { if (S.moveSeen[k] < cut) delete S.moveSeen[k]; });
    save(); haptic(); render();
  }
  function dueAct(a, id) {
    var d = today();
    if (a === 'bduesupp') {
      var st = suppState(d), at = nowAt(d), got = [];
      suppActive().forEach(function (x) { if (suppSlots(x).indexOf(id) >= 0 && !st[x.id + '|' + id]) got.push(LS.add(S, 'supplement', suppEntry(x, id), { at: at })); });
      save(); haptic(); render();
      if (got.length) toastUndo(got.length === 1 ? got[0].name + ' taken' : got.length + ' taken', function () { got.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); });
      return true;
    }
    if (a === 'bduehab') {
      var hx = HB.findItem(S, 'habit', id); if (!hx) return true;
      var was = HB.values(S, id)[d] || 0; HB.tap(S, id, d); save(); haptic(); render();
      toastUndo(hx.name + (HB.habit(hx).kind === 'amount' ? ' +' + num1(HB.habit(hx).step || 1) : ' done'), function () { HB.setValue(S, id, d, was); save(); render(); });
      return true;
    }
    if (a === 'bduetodo') {
      var tx = HB.findItem(S, 'todo', id); if (!tx || tx.done) return true;
      HB.finish(S, id, { day: d }); save(); haptic(); render();
      toastUndo(tx.name + ' done', function () { HB.unfinish(S, id, { day: d }); save(); render(); });
      return true;
    }
    if (a === 'bduemore') { habSeg = null; go('habits'); return true; }
    return false;
  }
  // The morning summary's one line: sleep and readiness from last night, then the one next step. Null without a night.
  function morningSummary() {
    var d = today(), r = S.days[d];
    if (!r || !(r.total > 0)) return { title: 'Last night is not in yet', text: 'The ring read worked, but no night was found. Open Lumen to sync again.' };
    var sc = scores(d), rd = sc.readiness.score, sl = sc.sleep.score, bits = [];
    var title = [rd !== null ? 'Readiness ' + rd : '', sl !== null ? 'Sleep ' + sl : ''].filter(Boolean).join(' · ') || 'Last night';
    bits.push(nightText(r) + napTxt(r));
    var db = SC.debt(S.days, d, sleepNeedH(d));
    if (db && db.min >= DEBT_SAY) bits.push(SC.hm(db.min * 60) + ' sleep debt');
    var n = null; try { n = nextAction(); } catch (e) { n = null; }
    if (n && n.text) bits.push('Next: ' + n.text);
    return { title: title, text: bits.join(' · ') };
  }
  // Today's daytime stress line: minutes that looked like stress or recovery while still, and resilience. '' without data.
  function stressLine(d) {
    var r = S.days[d] || {}, bits = [];
    if (r.stressMin !== undefined) bits.push(r.stressMin + ' min stressed');
    if (r.restoreMin !== undefined) bits.push((r.restoreMin >= 60 ? SC.hm(r.restoreMin * 60) : r.restoreMin + ' min') + ' restorative');
    var rs = resilienceOf(d); if (rs) bits.push('resilience ' + rs.level);
    return bits.join(' · ');
  }
  function resilienceOf(d) { return DT ? DT.resilience(S.days, d, function (k) { return S.days[k] ? scores(k).readiness.score : null; }) : null; }
  // Naps on a day, added to the night: ' + 25m nap'. Naps count toward total sleep and sleep debt, not the sleep score.
  /* How long the night was, said the way it was measured: stages from the ring or an app, an estimate from the ring's
     heart readings and movement when no stages came (0.65), or only the time in bed. */
  function nightText(r) { var est = r.sleepFrom === 'heart' || r.sleepFrom === 'motion'; return r.stagesMissing && !est ? SC.hm(r.timeInBed) + ' in bed' : (r.sleepEstimated || est ? 'About ' : '') + SC.hm(r.total) + ' asleep'; }
  function napTxt(r) { return r && r.napMin > 0 ? ' + ' + (r.napMin >= 60 ? SC.hm(r.napMin * 60) : r.napMin + 'm') + ' nap' + (r.naps && r.naps.length > 1 ? 's' : '') : ''; }
  // Keep both reviews accessible for editing without repeating the primary action.
  function dayRow() {
    const day = HB.today(S);
    let rows = moreLine('bquick', 'breathe', 'wind', 'teal', 'Breathe', 'Guided breathing');
    if (S.sample) return rows;
    const morning = LS.forDay(S, day).find(e => e.type === 'mood' && e.src === 'morning');
    const evening = reviewDrafts[day] ? 'Resume where you left off' : S.quizDone?.evening === day ? 'Done · Edit' : 'Wrap up the day';
    for (const id of ['morning', 'evening']) {
      if (nextShown?.key === 'qstart:' + id) {
        rows += '<button class="linkbtn" data-act="naskip" data-id="qstart:' + id + '">Skip ' + (id === 'morning' ? 'morning check-in' : 'evening review') + ' today</button>';
      } else {
        rows += id === 'morning' ? moreLine('qstart', id, 'sun', 'teal', 'Morning check-in', morning ? 'Done ' + clock(morning.at.slice(11)) + ' · Edit' : 'Sleep, energy and stress in three taps')
          : moreLine('qstart', id, 'moon', 'violet', 'Evening review', evening);
      }
    }
    return rows;
  }
  // One night is useful immediately. Save the expensive matching for an explicit tap.
  function nightContext(d,r) {
    if (S.sample || !(r.total>0) || r.sleepEstimated) return '';
    const {bed,factors}=OP.timing(S,SC.addDays(d,-1));
    if (bed==null) return '';
    const events=Object.entries(OP.gapNames).filter(([key,label])=>factors[label]!=null &&
      !(key==='Last food' && factors.Dinner===factors[key])).sort(([a],[b])=>factors[a]-factors[b]);
    if (!events.length) return '';
    const source=p=>p.sleepSource||p.src||'legacy';
    const previous=usual(d,p=>!p.sleepEstimated && p.total>0 && source(p)===source(r)?p.total:null);
    const minutes=previous==null?null:Math.round((r.total-previous)/60);
    const comparison=minutes==null?'':minutes===0?' · same as usual':
      ' · '+Math.abs(minutes)+' min '+(minutes>0?'longer':'shorter')+' than usual';
    const rows=events.map(([key,label])=>{
      const gap=factors[label];
      return line(key+' · '+clockMin(factors[key]),(gap<60?gap+' min':SC.hm(gap*60))+' before bed');
    }).join('');
    return '<details class="more night-context"><summary>Last night in context</summary>'+
      rows+line('Bedtime · '+clockMin(bed),SC.hm(r.total)+' asleep'+comparison)+
      '<p class="small muted">Based on logged times.'+(minutes==null?'':' Usual sleep is your average from the same source over the prior 14 days.')+'</p>'+
      '<button class="btn ghost" data-act="vmoves">Compare across nights</button></details>';
  }
  /* ---------- 0.25: every number one tap away, the ideal bedtime, tonight's plan and the day's mode ---------- */
  // met: a page opened over Today. { k } is one measure; { page: 'all' | 'tonight' | 'supps' } the others.
  var met = null, bedC = null;
  var BD = window.LumenBed;
  // Which way is better for a measure, for the arrows on Today: 1 higher, -1 lower, 0 neither.
  var GOOD = { total: 1, deep: 1, rem: 1, eff: 1, sleep: 1, readiness: 1, hrv: 1, rhr: -1, hrAvg: -1, hrLow: -1, steps: 1, activeCal: 1, bed: 0, tempDev: 0, resp: 0, weight: 0 };
  var MCOLOR = { total: 'violet', deep: 'violet', rem: 'violet', eff: 'violet', sleep: 'violet', bed: 'violet', hrv: 'teal', readiness: 'teal', rhr: 'rose', hrAvg: 'rose', hrLow: 'rose', tempDev: 'peri', resp: 'aqua', spo2: 'aqua', vo2est: 'teal', steps: 'teal', activeCal: 'teal', weight: 'peri' };
  var MUNIT = { hrv: 'ms', rhr: 'bpm', hrAvg: 'bpm', hrLow: 'bpm', tempDev: '°C', resp: '/min', spo2: '%', vo2est: 'mL/kg/min', activeCal: 'kcal', eff: '%', protein: 'g' };
  /* 0.83: skin temperature in the unit the person reads. The ring and every import keep it in °C; with US units it is
     shown in °F, like weight in pounds and water in fluid ounces. It is a difference from the person's own usual, so
     it scales by 1.8 and never adds 32. tempText: "+0.4", "−0.2", "0.0". */
  function tempUnit() { return S.units === 'us' ? '°F' : '°C'; }
  function tempShown(c) { return S.units === 'us' ? c * 1.8 : c; }
  function tempText(c, dec) { var f = Math.pow(10, dec || 1), x = Math.round(tempShown(c) * f) / f; return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(dec || 1); }
  Object.defineProperty(MUNIT, 'tempDev', { get: tempUnit, enumerable: true });
  var MEAN = {
    total: 'Time actually asleep, not time in bed.',
    sleep24: 'The night plus any naps. Naps count toward this and toward sleep debt, but not toward the sleep score.',
    napMin: 'Sleep found outside your main night, from the ring or the maker\'s export.',
    debt: 'How far short of your sleep need the last 14 nights were, naps included, with recent nights counting most. Your need is your average night over the 8 weeks before, kept between 7 and 8 hours. A long night pays back at most 2 hours.',
    recIdx: 'How far into the night your heart rate reached its lowest. In the first half usually means your body settled early; late in the night often follows a late meal, alcohol or a hard evening workout.',
    stressMin: 'Daytime minutes when your heart rate was high and HRV low while you were sitting still. Movement is left out.',
    restoreMin: 'Daytime minutes when your heart rate was low and HRV high while you were still: rest, a calm walk, breathing.',
    resil: 'How well you bounce back from stress over the last two weeks: sleep recovery, daytime recovery and stress load together.',
    bdi: 'How many times an hour your blood oxygen dipped while you slept. It is read against your own usual, never a sea-level norm. Talk to a doctor about snoring, gasping or daytime sleepiness whatever this shows.',
    deep: 'Deep sleep is the most physically restorative stage. It varies a lot night to night, so the trend matters more than one night.',
    rem: 'REM sleep is the dreaming stage, linked with memory and mood.',
    eff: 'The share of time in bed spent asleep.',
    sleep: 'Lumen\'s own sleep score from how long you slept, how much of your time in bed was sleep, how fast you fell asleep and how regular the timing was.',
    readiness: 'Lumen\'s readiness estimate from sleep, HRV, heart rate and temperature against your own baseline.',
    hrv: 'Heart rate variability while asleep. Compare it only with your own usual: higher than usual for you is generally a sign of good recovery.',
    rhr: 'Your lowest settled heart rate overnight. Lower than usual for you tends to go with good recovery; a jump can follow alcohol, a late meal, illness or a hard day.',
    hrAvg: 'Your average heart rate across the night.',
    hrLow: 'The single lowest heart rate reading of the night.',
    tempDev: 'Skin temperature against your own baseline. A rise of half a degree or more can come before illness.',
    resp: 'Breaths a minute while asleep. It is usually very steady, so a change stands out.',
    bed: 'When you went to bed. A regular bedtime is one of the strongest levers on sleep quality.',
    steps: 'Steps for the day.', activeCal: 'Calories burned by movement, estimated.', weight: 'Your logged weight.',
    // 0.77: the rest of what Trends charts most, so each chart can say what its number is.
    exMin: 'Minutes of cardio and workouts, on the days you did any.',
    z2Min: 'Minutes of easy, steady effort (zone 2), the pace where you can still talk.',
    z45Min: 'Minutes of hard effort (zones 4 and 5), where talking is difficult.',
    vo2est: 'An estimate of how well your heart and lungs deliver oxygen (VO2 max). Higher is fitter, and it changes slowly.',
    actScore: 'Lumen\'s own score for how active the day was, from steps and active calories.',
    spo2: 'The oxygen level in your blood overnight, read against what is usual at your altitude, never a sea-level norm.',
    liftSets: 'Sets you logged, on the days you lifted.', liftVol: 'Reps times weight as logged, added up for each lifting day.',
    habits: 'The share of the habits due each day that you did.',
    energy: 'Your own rating at check-in, from 1 to 5.', stress: 'Your own rating at check-in, from 1 to 5. Lower is calmer.',
    kcal: 'Calories from the food you logged. A low day can simply be a day you logged less.',
    protein: 'Protein from the food you logged. A low day can simply be a day you logged less.'
  };
  // Half a degree Celsius is about one degree Fahrenheit.
  Object.defineProperty(MEAN, 'tempDev', { get: function () { return 'Skin temperature against your own baseline. A rise of ' + (S.units === 'us' ? 'about one degree' : 'half a degree') + ' or more can come before illness.'; }, enumerable: true });
  var MCHIPS = ['total', 'hrv', 'rhr', 'tempDev', 'resp', 'spo2', 'vo2est', 'deep', 'rem', 'eff', 'bed', 'readiness', 'sleep', 'steps', 'activeCal'];
  // Resting heart rate: a phone's resting value when there is one, else the lowest 5-minute average of the night, else the lowest reading.
  function restHR(r) {
    if (!r) return null;
    if (r.hrRest != null && isFinite(r.hrRest)) return r.hrRest;
    if (Array.isArray(r.hrNight) && r.hrNight.length >= 6) return Math.min.apply(null, r.hrNight.map(function (p) { return p[1]; }));
    return SC.val(r, 'hrLow');
  }
  // A measure's value shown with its unit, short enough for a tile.
  function mval(k, v) { return v === null || v === undefined ? '–' : TM[k].fmt(v); }
  // A number and its unit: a space before a word ("47 ms"), none before a percent sign ("92%"). withUnit is plain
  // text; unitTag is the same for HTML, with the unit set smaller.
  function withUnit(text, unit) { return unit ? text + (unit === '%' ? '' : ' ') + unit : text; }
  function unitTag(unit) { return unit ? (unit === '%' ? '' : ' ') + '<small>' + esc(unit) + '</small>' : ''; }
  // Its usual range: the 30 days before d (needs 5 of them).
  function usualOf(k, d) {
    var a = tstat(k, spanDays(SC.addDays(d, -1), 30));
    if (a.n < 5) return null;
    var vals = a.pts.map(function (p) { return p.v; }), mu = a.avg, sd = Math.sqrt(vals.reduce(function (s, v) { return s + (v - mu) * (v - mu); }, 0) / Math.max(1, a.n - 1));
    return { avg: mu, sd: sd, n: a.n, lo: mu - sd * 0.67, hi: mu + sd * 0.67 }; // the middle half of nights
  }
  // How one day compares with the usual: the chip on a tile.
  function cmpUsual(k, d, v) {
    var u = usualOf(k, d), m = TM[k];
    if (!u || v === null || v === undefined) return null;
    // Today's running total is not a finished day, so it is never called short of the usual.
    if (DAYK.indexOf(k) >= 0 && d === today()) return { steady: true, tone: 'flat', text: 'So far' };
    var x = v - u.avg, small = m.small !== undefined ? m.small : Math.abs(u.avg) * 0.03;
    if (Math.abs(x) < small) return { steady: true, tone: 'flat', text: 'Usual' };
    var g = GOOD[k] || 0, text;
    if (k === 'total' || k === 'deep' || k === 'rem') text = (x > 0 ? '+' : '−') + Math.round(Math.abs(x) * 60) + 'm';
    else if (k === 'bed') text = Math.round(Math.abs(x)) + 'm ' + (x > 0 ? 'later' : 'earlier');
    else if (!g) text = x > 0 ? 'Above usual' : 'Below usual';
    else text = (x > 0 ? '+' : '−') + (m.dec ? Math.abs(x).toFixed(m.dec) : Math.round(Math.abs(x)));
    return { up: x > 0, tone: !g ? 'flat' : (x > 0) === (g > 0) ? 'up' : 'dn', text: text };
  }
  function newestRing() { var l = dayList(); return l[l.length - 1] || null; }
  // Last night's other numbers in one line, for the row under Today's first screen. Each is a tap away on All metrics.
  var NIGHTLY = [['hrv', 'HRV'], ['rhr', 'resting HR'], ['tempDev', 'temp'], ['resp', 'breathing']];
  function lastNightLine(d) {
    return cap(NIGHTLY.map(function (t) { var v = TM[t[0]].get(d); return v === null || v === undefined || !isFinite(v) ? '' : t[1] + ' ' + mval(t[0], v) + (MUNIT[t[0]] ? ' ' + MUNIT[t[0]] : ''); }).filter(Boolean).join(' · '));
  }
  function metricHead(title) { return '<div class="fhdr"><button class="iconbtn" data-act="mback" aria-label="Back to ' + (met && met.back === 'trends' ? 'Health' : met && met.from === 'roadmap' ? 'This week' : 'Today') + '">' + ic('back') + '</button><h2>' + esc(title) + '</h2></div>'; }
  function viewMetric() {
    if (met.page === 'all') return viewAllMetrics();
    if (met.page === 'tonight') return viewTonight();
    if (met.page === 'supps') return viewSuppTiming();
    if (met.page === 'roadmap') return viewRoadmap();
    if (met.page === 'rmfull') return viewRoadmapFull();
    if (met.page === 'week') return viewWeek();
    if (met.page === 'coach') return viewCoach();
    if (met.page === 'cbti') return viewCbti();
    if (met.page === 'lastweek') return viewLastWeek();
    var k = met.k, m = TM[k], d = newestRing() || today(), n = met.range || 30, list = spanDays(d, n), a = tstat(k, list);
    var h = metricHead(m.name);
    var have = MCHIPS.filter(function (x) { return tstat(x, spanDays(d, 30)).n >= MIN_T; });
    h += '<div class="chips mchips">' + have.map(function (x) { return '<button class="chip' + (x === k ? ' on' : '') + '" data-act="mopen" data-id="' + x + '">' + esc(TM[x].name) + '</button>'; }).join('') + '</div>';
    var v = m.get(d), u = usualOf(k, d), c = cmpUsual(k, d, v), r = S.days[d] || {};
    var night = ['steps', 'activeCal'].indexOf(k) < 0, t = new Date(d + 'T12:00:00Z');
    h += '<div class="glass card mhero"><span class="kicker">' + (night ? (d === today() ? 'Last night' : 'Night ending ' + nice(d, true)) : nice(d)) + '</span>' +
      '<div class="mbig"><b>' + esc(mval(k, v)) + '</b>' + (MUNIT[k] ? '<small>' + MUNIT[k] + '</small>' : '') + (c ? deltaChip(c) : '') + '</div>' +
      '<p class="small muted">' + (u ? 'Your usual is ' + esc(withUnit(mval(k, u.lo) + '–' + mval(k, u.hi), MUNIT[k])) + ', the middle of your last ' + u.n + ' days. ' : 'Lumen needs 5 days of this to know your usual. ') + esc(MEAN[k] || '') + '</p>';
    if (k === 'rhr') {
      var curve = Array.isArray(r.hrNight) ? r.hrNight : null;
      h += '<div class="stats">' + [['Resting', restHR(r)], ['Lowest reading', SC.val(r, 'hrLow')], ['Night average', SC.signal(r, 'hrAvg')]].filter(function (x, i) { return x[1] != null && (i !== 1 || x[1] < restHR(r)); })
        .map(function (x) { return '<div class="stat well"><div class="l">' + x[0] + '</div><div class="n">' + Math.round(x[1]) + ' <small>bpm</small></div></div>'; }).join('') + '</div>';
      if (curve) h += hrCurve(r, curve);
    }
    if (k === 'spo2') {
      var ar = AL.spo2Range(S.altFt), rd = v != null ? AL.spo2Read(v, S.altFt) : null;
      h += '<p class="small" style="margin:10px 0 0">' + (S.altFt ? 'At your home altitude (' + fmtNum(Math.round(S.altFt)) + ' ft), ' : 'At sea level, ') + 'overnight readings around ' + ar.lo + '–' + ar.hi + '% are common' +
        (rd === 'low' ? '. Last night was well under that; if it keeps happening, or you wake short of breath, talk to a clinician.' : rd === 'below' ? '. Last night was a little under that.' : '.') +
        (S.altFt ? '' : ' Set your home altitude in Settings → Goals and units: higher up, healthy readings run lower.') + '</p>';
    }
    if (k === 'vo2est') {
      var drop = AL.vo2Drop(S.altFt);
      h += '<p class="small" style="margin:10px 0 0">Estimated from your max heart rate (' + (ZN.maxHr(S) || '–') + ' bpm) and your resting heart rate, a rough guide that follows the trend better than the number.' +
        (drop ? ' At ' + fmtNum(Math.round(S.altFt)) + ' ft, a treadmill test reads about ' + Math.round(drop * 100) + '% lower than it would at sea level, so compare with tests taken at the same altitude.' : '') + '</p>';
      if (!ZN.maxHr(S)) h += '<button class="btn ghost" data-act="xset" data-id="you">Set your max heart rate or age</button>';
    }
    if (k === 'total' && r.total && (r.deep !== undefined || r.rem !== undefined)) {
      var awake = r.timeInBed !== undefined ? Math.max(0, r.timeInBed - r.total) : 0, light = r.light !== undefined ? r.light : Math.max(0, r.total - (r.deep || 0) - (r.rem || 0));
      var st = [['Deep', r.deep || 0, 'var(--s-deep)'], ['REM', r.rem || 0, 'var(--s-rem)'], ['Light', light, 'var(--s-light)'], ['Awake', awake, 'var(--s-awake)']];
      h += '<div class="stages" role="img" aria-label="Sleep stages">' + st.map(function (x) { return x[1] > 0 ? '<i style="flex:' + Math.round(x[1] / 60) + ';background:' + x[2] + '"></i>' : ''; }).join('') + '</div>' +
        '<div class="stagekey">' + st.map(function (x) { return '<div><b style="color:' + x[2] + '">' + SC.hm(x[1]) + '</b><span>' + x[0] + '</span></div>'; }).join('') + '</div>' +
        '<button class="line" data-ring="sleep">' + badge('moon', 'violet', true) + '<span class="k"><b>Sleep score ' + (scores(d).sleep.score ?? '–') + '</b><i>What went into it</i></span>' + CHEV + '</button>';
    }
    h += '</div>';
    if (a.n >= 2) {
      tvPick = met.pick || null;
      h += '<div class="glass card tcard"><div class="between mseg"><div class="seg">' + [7, 30, 90].map(function (x) { return '<button data-act="mrange" data-id="' + x + '"' + (x === n ? ' class="on"' : '') + '>' + x + ' days</button>'; }).join('') + '</div></div>' +
        tchart(k, a, list, MCOLOR[k]) + '<p class="small muted">Touch the chart to see a day.' + (m.band && a.n >= 7 ? ' The band is your usual range.' : '') + '</p></div>';
      var pk = null; a.pts.forEach(function (p) { if (p.d === met.pick) pk = p; });
      if (pk) {
        var es = LS.forDay(S, pk.d).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo' && !isBath(e) && !CR.isCare(e); });
        h += '<div class="glass card pick"><div class="between"><span class="k"><span class="kicker">' + esc(nice(pk.d)) + '</span><b class="pv">' + esc(mval(k, pk.v)) + unitTag(MUNIT[k]) + '</b></span>' +
          '<button class="chip aq" data-act="vday" data-id="' + pk.d + '">Open day' + ic('chev') + '</button></div>' +
          (es.length ? '<div class="chips" style="margin-top:10px">' + es.slice(0, 6).map(function (e) { return '<span class="chip still">' + esc(fmtEntry(e).name) + ' <i>' + esc(clock(e.at.slice(11))) + '</i></span>'; }).join('') + '</div>' : '<p class="small muted" style="margin-top:8px">Nothing logged that day.</p>') + '</div>';
      }
      var last = a.pts.slice(-7).reverse(), lo = Math.min.apply(null, a.pts.map(function (p) { return p.v; })), hi = Math.max.apply(null, a.pts.map(function (p) { return p.v; }));
      h += '<div class="glass card"><h2>Last ' + last.length + ' ' + (night ? 'nights' : 'days') + '</h2>' + last.map(function (p) {
        var cc = cmpUsual(k, p.d, p.v), f = hi - lo < 1e-9 ? 0.6 : 0.15 + 0.85 * (p.v - lo) / (hi - lo), tw = new Date(p.d + 'T12:00:00Z');
        return '<button class="nrow" data-act="mpick" data-id="' + p.d + '"><span>' + WD[tw.getUTCDay()].slice(0, 3) + ' ' + tw.getUTCDate() + '</span><span class="nbar"><i class="' + (cc ? cc.tone : '') + '" style="width:' + Math.round(f * 100) + '%"></i></span><b>' + esc(mval(k, p.v)) + '</b></button>';
      }).join('') + '</div>';
    }
    h += '<button class="btn ghost" data-act="vmoves">What moves your numbers</button>';
    if (sheet) h += sheetHtml(S.days[d] || {}, d === today() ? liveScores(d) : scores(d), d === today());
    return h;
  }
  // Heart rate through the night, with the lowest point marked.
  function hrCurve(r, curve) {
    var W = 320, H = 110, vs = curve.map(function (p) { return p[1]; }), lo = Math.min.apply(null, vs) - 3, hi = Math.max.apply(null, vs) + 3, mi = 0;
    curve.forEach(function (p, i) { if (p[1] < curve[mi][1]) mi = i; });
    function x(p) { return 4 + (W - 8) * p / 1000; } function y(v) { return 6 + (H - 30) * (1 - (v - lo) / (hi - lo)); }
    var path = curve.map(function (p, i) { return (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1); }).join('');
    var bs = BD.clockMin(r.bedStart), be = BD.clockMin(r.bedEnd), at = bs !== null && be !== null ? bs + (((be < bs ? be + 1440 : be) - bs) * curve[mi][0] / 1000) : null;
    return '<div class="kicker" style="margin:14px 0 6px">Through the night' + (at !== null ? ' <i>· lowest ' + curve[mi][1] + ' bpm at ' + esc(clockMin(at)) + '</i>' : '') + '</div>' +
      '<svg class="tchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Heart rate through the night"><path d="' + path + 'L' + x(curve[curve.length - 1][0]) + ',' + (H - 24) + 'L' + x(curve[0][0]) + ',' + (H - 24) + 'Z" fill="color-mix(in srgb, var(--sk-low) 10%, transparent)"/>' +
      '<path d="' + path + '" fill="none" stroke="var(--rose)" stroke-width="2" stroke-linejoin="round"/><circle cx="' + x(curve[mi][0]).toFixed(1) + '" cy="' + y(curve[mi][1]).toFixed(1) + '" r="5" fill="var(--sk-a1)" stroke="var(--sk-sky)" stroke-width="2"/>' +
      (bs !== null ? '<text class="ax" x="0" y="' + (H - 4) + '">' + esc(clockMin(bs)) + '</text>' : '') + (be !== null ? '<text class="ax" x="' + W + '" y="' + (H - 4) + '" text-anchor="end">' + esc(clockMin(be)) + '</text>' : '') + '</svg>';
  }
  var ALLM = [['Sleep', ['total', 'deep', 'rem', 'eff', 'bed', 'sleep']], ['Heart', ['hrv', 'rhr', 'hrAvg', 'readiness']], ['Body', ['tempDev', 'resp', 'weight']], ['Movement', ['steps', 'activeCal']]];
  function viewAllMetrics() {
    var d = newestRing() || today(), h = metricHead('All metrics') + '<p class="small muted" style="margin:0 0 4px">Every number from the ring and your log, against your usual. Tap one for its history.</p>';
    ALLM.forEach(function (g) {
      var rows = g[1].map(function (k) {
        var dd = k === 'weight' ? (tstat(k, spanDays(today(), 30)).pts.slice(-1)[0] || {}).d : d, v = dd ? TM[k].get(dd) : null;
        if (v === null || v === undefined) return '';
        var u = usualOf(k, dd), sp = tstat(k, spanDays(DAYK.indexOf(k) >= 0 && dd === today() ? SC.addDays(dd, -1) : dd, 28));
        return '<button class="mrow" data-act="mopen" data-id="' + k + '"><span class="k"><b>' + esc(TM[k].name) + '</b><i>' + (u ? esc(withUnit(mval(k, u.avg), MUNIT[k])) + ' usual' : 'Building your usual') + '</i></span>' +
          sparkline(sp.pts, sp.n ? 28 : 28, MCOLOR[k]) + '<span class="mv"><b>' + esc(mval(k, v)) + unitTag(MUNIT[k]) + '</b>' + deltaChip(cmpUsual(k, dd, v)) + '</span></button>';
      }).join('');
      if (rows) h += '<div class="kicker">' + g[0] + '</div><div class="glass card lines">' + rows + '</div>';
    });
    // How last night's timing compared, kept with the night's numbers instead of on Today.
    if (d === today() && S.days[d]) h += nightContext(d, S.days[d]);
    return h;
  }
  // The ideal bedtime, worked out once per render and handed to the wind-down nudge through S.bedPlan.
  function bedNow() {
    if (bedC && bedC.day === today() && bedC.n === Object.keys(S.days).length) return bedC.b;
    var b = BD.ideal(S.days, today(), sleepScoreOf, QZ.windDown(S, today(), true));
    // During CBT-I the sleep window's start is tonight's bedtime: the plan, bedtime doses and the nudge all follow it.
    var cw = cbWindow();
    if (cw) b = Object.assign({}, b, { target: cw.start, start: cw.start, end: cw.start, cbti: true });
    bedC = { day: today(), n: Object.keys(S.days).length, b: b };
    S.bedPlan = { day: today(), target: b.target };
    return b;
  }
  function bedSupps() { return suppActive().filter(function (x) { return !x.med && suppSlots(x).indexOf('bedtime') >= 0; }); }
  function tonightRows() {
    var b = bedNow(), w = QZ.windDown(S, today());
    return BD.plan(b, bedSupps(), w.lead);
  }
  function viewTonight() {
    var b = bedNow(), w = QZ.windDown(S, today()), on = (QZ.profile(S).wind || {}).on !== false;
    var h = metricHead('Tonight'), cw = cbWindow();
    if (cw) h += '<div class="glass card brief bedhero"><span class="kicker">Sleep window · CBT-I</span><div class="bedbig">' + esc(shortClock(cw.start)) + '–' + esc(clockMin(cw.end)) + '</div>' +
      '<p class="small muted">In bed no earlier than ' + esc(clockMin(cw.start)) + ', and only once sleepy. Up at ' + esc(clockMin(cw.end)) + '.</p></div>';
    else h += '<div class="glass card brief bedhero"><span class="kicker">Ideal bedtime</span><div class="bedbig">' + esc(clockMin(b.start).replace(/ [AP]M$/, '')) + '–' + esc(clockMin(b.end)) + '</div>' +
      '<p class="small muted">In bed by ' + esc(clockMin(b.target)) + ' gives about ' + esc(SC.hm(b.asleep)) + ' asleep before ' + (anchorNow() !== null ? 'your ' + esc(clockMin(b.wake)) + ' wake anchor' : 'your usual ' + esc(clockMin(b.wake)) + ' wake') + '.</p></div>';
    if (!cw && b.from === 'nights') {
      var sc = b.buckets.filter(function (x) { return x.n >= 2; }), top = Math.max.apply(null, sc.map(function (x) { return x.score; })), bot = Math.min.apply(null, sc.map(function (x) { return x.score; }));
      h += '<div class="glass card"><h2>Why this window</h2><p class="small muted">Average sleep score by when you went to bed, last ' + b.nights + ' nights.</p><div class="bbars">' + sc.map(function (x) {
        var f = top - bot < 1 ? 0.7 : 0.25 + 0.75 * (x.score - bot) / (top - bot);
        return '<div class="' + (x === b.best ? 'on' : '') + '"><span class="bv">' + x.score + '</span><i style="height:' + Math.round(f * 90) + 'px"></i><span>' + esc(clockMin(x.t).replace(/ [AP]M$/, '')) + '</span><em>' + x.n + ' nights</em></div>';
      }).join('') + '</div><p class="small">Your best nights started between ' + esc(clockMin(b.start)) + ' and ' + esc(clockMin(b.end)) + '.' +
        (b.late ? ' Nights after ' + esc(clockMin(b.late.after)) + ' averaged ' + b.late.score + ' points lower' + (b.late.hrv > 0 ? ' and ' + b.late.hrv + ' ms less HRV' : '') + '.' : '') +
        ' The window stays within an hour of your usual bedtime, ' + esc(clockMin(b.usual)) + '.</p></div>';
    } else if (!cw) h += '<div class="glass card"><p class="small muted">' + (b.from === 'need' ? 'From your sleep need and usual wake time. ' : 'From the sleep times in setup. ') + 'After ' + Math.max(0, 10 - b.nights) + ' more nights with a sleep score, Lumen picks the window from the nights you slept best.</p></div>';
    h += '<div class="glass card lines">' + coachRow() + '</div>';
    h += drinkCards();
    var now = new Date(), nm = now.getHours() * 60 + now.getMinutes(); if (nm < 720) nm += 1440;
    var taken = suppState(today()), caf = LS.forDay(S, today()).filter(function (e) { return e.type === 'caffeine'; }).pop();
    h += '<div class="glass card"><div class="between"><h2>Tonight\'s plan</h2></div>' + tonightRows().map(function (x) {
      var done = x.kind === 'supp' ? !!taken[x.id + '|bedtime'] : x.kind === 'caffeine' ? (nm > x.at && !(caf && BD.clockMin(caf.at) > x.at)) : false;
      var late = x.kind === 'caffeine' && caf && BD.clockMin(caf.at) > x.at;
      return '<div class="tl2"><span class="tm' + (nm > x.at ? ' past' : '') + '">' + esc(clockMin(x.at)) + '</span><span class="k"><b>' + esc(x.text) + '</b>' + (x.sub ? '<i>' + esc(late ? 'Caffeine logged after this' : x.sub) + '</i>' : '') + '</span>' +
        (done ? '<span class="tick on">' + ic('check') + '</span>' : x.kind === 'supp' ? '<button class="chip" data-act="msupp" data-id="' + esc(x.id) + '">Taken</button>' : x.kind === 'wind' ? '<button class="chip aq" data-act="bquick" data-id="breathe">Breathe</button>' : '') + '</div>';
    }).join('') + toggle('xwind', on, 'Wind-down nudge', 'A notification at ' + clockMin(w.at) + ' that opens a breathing session.') + '</div>';
    h += '<button class="btn ghost" data-act="mopen" data-id="supps">When to take my supplements</button>';
    return h;
  }
  /* ---------- 0.40: the wake-anchor sleep coach and the CBT-I program ---------- */
  var SL = window.LumenCoach, cbScr = false;
  function anchorNow() { return S.wakeAnchor > 0 ? S.wakeAnchor : null; }
  function anchorSuggest() { var m = /^(\d\d):(\d\d)$/.exec(QZ.profile(S).wake || ''); return SL.suggest(S.days, today(), m ? +m[1] * 60 + +m[2] : null); }
  function cbOn() { return SL.active(S.cbti); }
  function cbWindow() { return cbOn() ? SL.windowOf(S.cbti, anchorNow()) : null; }
  function cbDiary() { S.cbti.diary ||= {}; return S.cbti.diary; }
  function minsTxt(m) { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '') : m + ' min'; }
  function shortClock(m) { return clockMin(m).replace(/ [AP]M$/, ''); }
  // The coach row for Tonight: what the anchor is, or an invitation to set one.
  function coachRow() {
    var an = anchorNow(), w = cbWindow();
    return '<button class="line" data-act="mopen" data-id="coach">' + badge('sun', 'aqua', true) + '<span class="k"><b>Sleep coach</b><i>' +
      esc(w ? 'CBT-I week ' + SL.week(S.cbti, today()) + ' of ' + SL.WEEKS_N + ' · up at ' + clockMin(an) : an !== null ? 'Up at ' + clockMin(an) + ' every day' : 'Pick one wake time to anchor your sleep') + '</i></span>' + CHEV + '</button>';
  }
  function viewCoach() {
    var an = anchorNow(), sug = anchorSuggest(), h = metricHead('Sleep coach');
    h += '<div class="glass card brief bedhero"><span class="kicker">Wake anchor</span><div class="bedbig">' + (an !== null ? esc(clockMin(an)) : 'Not set') + '</div>' +
      '<p class="small muted">' + (an !== null ? 'The same wake time every day, weekends too. Tonight\'s bedtime and the wind-down nudge plan back from it.' :
        'One wake time kept every day is the simplest strong lever on sleep: your body clock sets itself from it. Your usual weekday wake-up is ' + esc(clockMin(sug)) + '.') + '</p>' +
      fld('Wake at', '<input id="sc-anchor" type="time" value="' + hm2(an !== null ? an : sug) + '">') + '<button class="btn' + (an !== null ? ' ghost' : '') + '" data-act="mscsave">' + (an !== null ? 'Save time' : 'Set anchor') + '</button>' +
      (an !== null && !cbOn() ? '<button class="btn ghost" data-act="mscclear">Stop using an anchor</button>' : '') + '</div>';
    if (an !== null) {
      var st = SL.stats(S.days, today(), an), tp = SL.tip(st);
      h += '<div class="glass card"><h2>Last two weeks</h2>';
      if (st.n) {
        var N = SL.nights(S.days, today(), 14), dots = [];
        for (var i = 13; i >= 0; i--) {
          var d = SC.addDays(today(), -i), n = N.filter(function (x) { return x.d === d; })[0], off = n ? n.wake - an : null;
          dots.push('<i class="' + (n === undefined ? 'none' : Math.abs(off) <= SL.HIT ? 'ok' : 'miss') + '" title="' + esc(nice(d, true)) + '"></i>');
        }
        h += '<div class="adots" role="img" aria-label="' + st.hit + ' of ' + st.n + ' mornings within 30 minutes of the anchor">' + dots.join('') + '</div>' +
          '<div class="stats"><div class="stat well"><div class="l">Within 30 min</div><div class="n">' + st.hit + ' <small>of ' + st.n + '</small></div></div>' +
          '<div class="stat well"><div class="l">Usual wake</div><div class="n">' + (Math.abs(st.drift) < 5 ? 'On time' : Math.abs(st.drift) + ' <small>min ' + (st.drift > 0 ? 'late' : 'early') + '</small>') + '</div></div>' +
          (st.gap !== null ? '<div class="stat well"><div class="l">Weekends</div><div class="n">' + (Math.abs(st.gap) < 15 ? 'Same' : Math.abs(st.gap) + ' <small>min ' + (st.gap > 0 ? 'later' : 'earlier') + '</small>') + '</div></div>' : '') + '</div>';
      } else h += '<p class="small muted">No nights with a wake time yet. The ring fills this in.</p>';
      h += '<div class="line srow">' + badge('sun', 'aqua', true) + '<span class="k"><b>' + esc(tp.title) + '</b><i>' + esc(tp.text) + '</i></span></div></div>';
      h += regularityCard(st, an);
    }
    var C = S.cbti || {};
    if (cbOn()) {
      var dw = SL.due(C, S.days, cbDiary(), today());
      h += '<div class="glass card lines"><button class="line" data-act="mopen" data-id="cbti">' + badge('moon', 'violet', true) + '<span class="k"><b>CBT-I · week ' + SL.week(C, today()) + ' of ' + SL.WEEKS_N + '</b><i>' +
        esc(dw === 'set' ? 'Your sleep window is ready to set' : dw === 'review' ? 'This week\'s review is ready' : dw === 'finish' ? 'Six weeks done' : SL.WEEKS[Math.min(SL.WEEKS_N, SL.week(C, today())) - 1].t) + '</i></span>' + CHEV + '</button></div>';
    } else {
      h += '<div class="glass card"><h2>Trouble sleeping most nights?</h2><p class="small muted">CBT-I is the first recommended treatment for long-running insomnia, ahead of sleep pills. ' +
        'Six weeks, a few minutes a day: a morning diary, a sleep window that grows as sleep firms up, and short lessons.' + (C.done ? ' You finished it on ' + esc(nice(C.done, true)) + '.' : '') + '</p>' +
        '<button class="btn ghost" data-act="mopen" data-id="cbti">' + (C.done ? 'Look at it again' : 'See how it works') + '</button></div>';
    }
    return h;
  }
  /* Regularity over four weeks (sleepcoach.js): the Sleep Regularity Index, how much the middle of sleep moves, and
     lights-out for 7 hours asleep before the anchor. A trend, never a grade for one night. */
  function regularityCard(st, an) {
    var lo = SL.lightsOut(S.days, today(), an), h = '<div class="glass card"><h2>Regularity</h2>';
    if (st.sri !== null) {
      var word = st.sri >= SL.SRI_TOP ? 'Among the most regular sleepers' : st.sri >= SL.SRI_GOAL ? 'Regular' : 'Room to steady it';
      h += '<div class="stats"><div class="stat well"><div class="l">Regularity index</div><div class="n">' + st.sri + ' <small>of 100</small></div></div>' +
        (st.mid !== null ? '<div class="stat well"><div class="l">Sleep midpoint moves</div><div class="n">±' + st.mid + ' <small>min</small></div></div>' : '') + '</div>' +
        '<p class="small muted">' + esc(word + '. Over the last ' + st.sriDays + ' days with nights in a row. Aim for ' + SL.SRI_GOAL + ' or more; ' + SL.SRI_TOP + '+ matches the most regular fifth in the large UK Biobank studies, where regular sleep predicted longer life better than sleep length did.') + '</p>';
    } else h += '<p class="small muted">Needs about a week of nights in a row. Days without the ring are left out, never guessed.</p>';
    if (lo) h += '<div class="line srow">' + badge('moon', 'violet', true) + '<span class="k"><b>Lights out by ' + esc(clockMin(lo.target)) + '</b><i>' +
      esc('At the latest ' + clockMin(lo.latest) + ' for 7 hours asleep before ' + clockMin(an) + (lo.fromRing ? ', allowing your usual ' + lo.latency + ' min to fall asleep.' : '.') + ' Earlier is better.') + '</i></span></div>';
    return h + '</div>';
  }
  function chipRow(act, vals, cur, fmt) {
    return '<div class="chips">' + vals.map(function (v) { return '<button class="chip' + (cur === v ? ' on' : '') + '" data-act="' + act + '" data-id="' + v + '">' + esc(fmt(v)) + '</button>'; }).join('') + '</div>';
  }
  function lessonHtml(i, open) {
    var L = SL.WEEKS[i];
    return '<details class="more"' + (open ? ' open' : '') + '><summary>Week ' + (i + 1) + ': ' + esc(L.t) + '</summary>' + L.p.map(function (p) { return '<p class="small">' + esc(p) + '</p>'; }).join('') +
      '<ul class="cbtodo">' + L.todo.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></details>';
  }
  function viewCbti() {
    var C = S.cbti || {}, an = anchorNow(), h = metricHead('CBT-I');
    if (!cbOn()) {
      h += '<div class="glass card brief bedhero"><span class="kicker">Six weeks</span><div class="bedbig">Sleep, retrained</div><p class="small muted">Cognitive behavioural therapy for insomnia works on the habits and thoughts that keep poor sleep going. It takes effort for a couple of weeks; most people sleep better by the end, and it tends to last.</p></div>';
      h += '<div class="glass card"><h2>How it goes</h2><ul class="cbtodo"><li>Week 1: keep your routine and answer two questions each morning.</li><li>Week 2: a sleep window about as long as you actually sleep, ending at your wake anchor' + (an !== null ? ' (' + esc(clockMin(an)) + ')' : '') + '.</li>' +
        '<li>Every week: the window grows 15 minutes when you sleep through most of it.</li><li>A short lesson each week: bed is for sleep, quieting a busy mind, wind-down, keeping it.</li></ul></div>';
      h += '<div class="glass card"><h2>Check with a clinician first if</h2><ul class="cbtodo">' + SL.SCREEN.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
        toggle('mcbscr', cbScr, 'None of these apply, or a clinician said go ahead', 'This program is self-guided. It is not a diagnosis or a replacement for care.') +
        '<button class="btn" data-act="mcbgo"' + (cbScr ? '' : ' disabled') + '>Start week 1</button></div>';
      return h;
    }
    var wk = SL.week(C, today()), w = cbWindow(), dw = SL.due(C, S.days, cbDiary(), today()), q = cbDiary()[today()] || {};
    h += '<div class="glass card brief bedhero"><span class="kicker">Week ' + Math.min(wk, SL.WEEKS_N) + ' of ' + SL.WEEKS_N + '</span>' +
      (w ? '<div class="bedbig">' + esc(shortClock(w.start)) + '–' + esc(clockMin(w.end)) + '</div><p class="small muted">Your sleep window: ' + esc(minsTxt(w.len)) + '. In bed no earlier than ' + esc(clockMin(w.start)) + ', and up at ' + esc(clockMin(w.end)) + ' every day.</p>'
        : wk >= 2 ? '<div class="bedbig">Diary done</div><p class="small muted">Your sleep window is ready to set from your diary week, below.</p>'
      : '<div class="bedbig">Diary week</div><p class="small muted">Keep your usual routine and get up at ' + esc(clockMin(an)) + '. Your sleep window is set from this week\'s nights.</p>') + '</div>';
    // This morning's diary: two quick answers about the night that ended today.
    h += '<div class="glass card"><h2>Last night</h2><p class="small muted">Rough guesses are fine. Don\'t check the clock at night to answer these.</p>' +
      '<div class="kicker">How long to fall asleep</div>' + chipRow('mcbsol', [5, 15, 30, 45, 60, 90], q.sol, function (v) { return v === 5 ? 'Under 10 min' : v === 90 ? '90+ min' : v + ' min'; }) +
      '<div class="kicker" style="margin-top:10px">Awake in the night, in total</div>' + chipRow('mcbwaso', [0, 10, 20, 30, 60, 90], q.waso, function (v) { return v === 0 ? 'Hardly' : v === 90 ? '90+ min' : v + ' min'; }) + '</div>';
    if (dw === 'set') {
      var fw = SL.firstWindow(S.days, cbDiary(), C.start, today());
      h += '<div class="glass card"><h2>Set your sleep window</h2>' + (fw ? '<p class="small">Over ' + fw.n + ' nights you slept about ' + esc(minsTxt(fw.asleep)) + ' a night, ' + fw.eff + '% of your time in bed. Your window: ' + esc(minsTxt(fw.win)) +
        ', from ' + esc(clockMin(an + 1440 - fw.win)) + ' to ' + esc(clockMin(an)) + '.</p><button class="btn" data-act="mcbset">Start my sleep window</button>' : '<p class="small muted">Lumen needs 4 nights with a diary answer or ring sleep. Keep going a few more mornings.</p>') + '</div>';
    } else if (dw === 'review') {
      var rv = SL.review(C, S.days, cbDiary(), today());
      h += '<div class="glass card"><h2>This week\'s review</h2>' + (rv.ready ? '<p class="small">You slept ' + rv.eff + '% of your time in bed over ' + rv.n + ' nights. ' +
        (rv.change > 0 ? 'That\'s solid, so the window grows 15 minutes: bed at ' + esc(clockMin(an + 1440 - rv.win)) + '.' : rv.change < 0 ? 'Still quite a lot of time awake, so the window shrinks 15 minutes to build more sleep drive: bed at ' + esc(clockMin(an + 1440 - rv.win)) + '.' :
          rv.held ? 'The window stays as it is: it is at its shortest, or you said daytime sleepiness is a problem.' : 'Good progress. The window stays as it is for another week.') + '</p><button class="btn" data-act="mcbrev">' + (rv.change ? 'Use the new window' : 'Keep this window') + '</button>'
        : '<p class="small muted">' + rv.n + ' of 4 nights so far since the last change. Answer the diary each morning.</p>') + '</div>';
    } else if (dw === 'finish') {
      h += '<div class="glass card"><h2>Six weeks done</h2><p class="small">Keep your wake anchor. From here, go to bed when sleepy, no earlier than ' + (w ? esc(clockMin(w.start)) : 'your window') + '.</p>' +
        '<p class="small muted">If your nights are still rough after these six weeks, take that to a clinician or a supported CBT-I program. A self-guided one doesn\'t suit everyone.</p><button class="btn" data-act="mcbfin">Finish the program</button></div>';
    }
    h += '<div class="glass card"><h2>This week</h2>' + lessonHtml(Math.min(wk, SL.WEEKS_N) - 1, true) + '</div>';
    if (wk > 1) h += '<div class="glass card fold1"><details class="more"><summary>Earlier lessons</summary>' + SL.WEEKS.slice(0, Math.min(wk, SL.WEEKS_N) - 1).map(function (L, i) { return lessonHtml(i, false); }).join('') + '</details></div>';
    if (C.hist && C.hist.length) h += '<div class="glass card"><h2>Window so far</h2>' + C.hist.map(function (x) {
      return '<div class="line srow"><span class="k"><b>' + esc(minsTxt(x.win)) + '</b><i>' + esc(nice(x.day, true)) + (x.eff ? ' · slept ' + x.eff + '% of time in bed' : ' · first window') + '</i></span></div>';
    }).join('') + '</div>';
    h += '<div class="glass card">' + toggle('mcbsleepy', !!C.sleepy, 'Daytime sleepiness is a problem', 'The window then never shrinks. Don\'t drive drowsy, and talk to a clinician if it keeps up.') +
      '<p class="small muted">Stop the program and tell a clinician if your mood starts running unusually high, or you feel you hardly need sleep.</p></div>';
    h += '<button class="btn ghost" data-act="mcbstop">Stop the program</button>';
    return h;
  }
  function coachAct(a, id) {
    if (a === 'mscsave') {
      var v = /^(\d\d):(\d\d)$/.exec(val('sc-anchor') || ''); if (!v) { toast('Pick a time'); return true; }
      if (!(+v[1] * 60 + +v[2] >= 180 && +v[1] * 60 + +v[2] <= 720)) { toast('Pick a wake time between 3 AM and noon'); return true; }
      S.wakeAnchor = +v[1] * 60 + +v[2];
      bedC = null; save(); render(); toast('Up at ' + clockMin(S.wakeAnchor) + ' every day'); return true;
    }
    if (a === 'mscclear') { delete S.wakeAnchor; bedC = null; save(); render(); toast('Anchor cleared'); return true; }
    if (a === 'mcbscr') { cbScr = !cbScr; render(); return true; }
    if (a === 'mcbgo') {
      if (!cbScr) return true;
      if (anchorNow() === null) S.wakeAnchor = anchorSuggest();
      S.cbti = { start: today(), diary: (S.cbti && S.cbti.diary) || {}, hist: [] }; cbScr = false;
      save(); render(); toast('Week 1 started. Up at ' + clockMin(S.wakeAnchor) + ' every day.'); return true;
    }
    if (!cbOn()) return false;
    var C = S.cbti;
    if (a === 'mcbsol' || a === 'mcbwaso') {
      var q = cbDiary()[today()] = Object.assign({}, cbDiary()[today()]), k = a === 'mcbsol' ? 'sol' : 'waso';
      if (q[k] === +id) delete q[k]; else q[k] = +id;
      if (q.sol === undefined && q.waso === undefined) delete cbDiary()[today()];
      haptic(); save(); render(); return true;
    }
    if (a === 'mcbset') {
      var fw = SL.firstWindow(S.days, cbDiary(), C.start, today()); if (!fw) return true;
      C.win = fw.win; C.hist = [{ day: today(), win: fw.win }]; bedC = null; save(); render();
      toast('Window set: bed at ' + clockMin(anchorNow() + 1440 - fw.win)); return true;
    }
    if (a === 'mcbrev') {
      var rv = SL.review(C, S.days, cbDiary(), today()); if (!rv.ready) return true;
      C.win = rv.win; C.hist.push({ day: today(), win: rv.win, eff: rv.eff }); bedC = null; save(); render();
      toast(rv.change ? 'Bed at ' + clockMin(anchorNow() + 1440 - rv.win) + ' from tonight' : 'Same window for another week'); return true;
    }
    if (a === 'mcbsleepy') { C.sleepy = !C.sleepy; save(); render(); return true; }
    if (a === 'mcbfin') { C.done = today(); bedC = null; save(); render(); toast('Program finished. Your anchor stays.'); return true; }
    if (a === 'mcbstop') {
      var was = Object.assign({}, C); C.stopped = today(); bedC = null; save(); met = { page: 'coach' }; render(true);
      toastUndo('Program stopped', function () { S.cbti = was; save(); render(); }); return true;
    }
    return false;
  }
  /* ---------- 0.42: meal quality, the weekly review, the appointment summary, caffeine and alcohol cards ---------- */
  var MQ = window.LumenMeals, VS = window.LumenVisit;
  // Food for a day, layer by layer: energy, protein and fiber; each meal; then the other macros folded away.
  function mealCard(d) {
    var foods = LS.forDay(S, d).filter(function (e) { return e.type === 'food'; });
    if (!foods.length) return '';
    var g = OP.plan(S, d), late = d < today() || new Date().getHours() >= 18, Q = MQ.day(foods, { fiber: g.fiber, protein: g.protein }, !!(S.foodComplete && S.foodComplete[d]), late), T = Q.total;
    var n = function (v, u) { return v === null ? '–' : fmtNum(Math.round(v)) + (u ? ' ' + u : ''); };
    var h = '<div class="glass card mq"><div class="between"><h2>' + (d === today() ? 'Food today' : 'Food that day') + '</h2><span class="small muted">' + n(T.kcal, 'kcal') + '</span></div>' +
      '<div class="mqtop"><div><b>' + n(T.protein, 'g') + '</b><i>protein' + (Q.protein.target ? ' of ' + Q.protein.target + ' g' : '') + '</i></div><div class="' + (Q.fiber.low ? 'low' : '') + '"><b>' + n(T.fiber, 'g') + '</b><i>fiber of ' + Q.fiber.target + ' g</i>' +
      (Q.fiber.low ? '<span class="pill warn">Low fiber</span>' : '') + '</div></div>';
    if (Q.fiber.text && (Q.fiber.low || T.fiber === null)) h += '<p class="small' + (Q.fiber.low ? '' : ' muted') + '">' + esc(Q.fiber.text) + '.' + (Q.fiber.low ? ' ' + esc(MQ.FIBER_IDEAS) : '') + '</p>';
    h += '<div class="lines">' + Q.meals.map(function (m) {
      var bits = [n(m.kcal, 'kcal'), 'protein ' + n(m.protein, 'g'), 'fiber ' + n(m.fiber, 'g')].join(' · ');
      return '<div class="line mqmeal"><span class="k"><b>' + esc(cap(m.meal)) + '</b><i>' + esc(bits) + '</i>' + (m.notes.length ? '<span class="mqp">' + m.notes.map(function (x) { return '<span class="pill ' + x.tone + '">' + esc(x.text) + '</span>'; }).join('') + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
    h += '<details class="more"><summary>Carbs, fat, sugar and sodium</summary>' + Q.macros.map(function (m) {
      return '<div class="row monrow"><span class="k">' + esc(m.label) + (m.v === null && m.known ? '<i class="mch">' + m.known + ' of ' + m.of + ' foods have a value</i>' : '') + '</span><span class="v"><b>' + (m.v === null ? '–' : esc(n(m.v, m.unit))) + '</b></span></div>';
    }).join('') + '<p class="small muted">A number shows only when every food has it. Vitamins and minerals are under Nutrition on the Log.</p></details></div>';
    return h;
  }

  // The weekly review: last Monday to Sunday against the week before. Opened from Today early in the week.
  function lastWeek() { var end = LB.lastSunday(today()); return LB.week(S, end, { sleep: function (d) { return scores(d).sleep.score; }, readiness: function (d) { return scores(d).readiness.score; } }); }
  function weekRowDue() { var end = LB.lastSunday(today()), wd = new Date(today() + 'T12:00:00Z').getUTCDay(); return !S.sample && wd >= 1 && wd <= 3 && S.weekSeen !== end && Object.keys(S.days).length >= 10; }
  function viewLastWeek() {
    var W = lastWeek(), h = metricHead('Last week');
    S.weekSeen = W.end;
    h += '<div class="glass card"><span class="kicker" style="margin:0">' + esc(nice(W.start, true) + ' – ' + nice(W.end, true)) + '</span><h2 style="margin:6px 0 4px">What changed</h2>' +
      (W.lines.length ? '<ul class="monlines">' + W.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '<p class="muted">Much like the week before.</p>') +
      (W.best ? '<p class="small muted">Best night: ' + esc(nice(W.best.d, true)) + ', sleep score ' + Math.round(W.best.v) + '.</p>' : '') + '</div>';
    var C = W.changes, ch = [];
    if (C.started.length) ch.push(['Started', C.started.join(', ')]);
    if (C.stopped.length) ch.push(['Not taken this week', C.stopped.join(', ')]);
    if (C.fresh.length) ch.push(['New in your log', C.fresh.join(', ')]);
    if (C.top.length) ch.push(['Came up most', C.top.join(', ')]);
    var fib = [], fibOld = [];
    for (var i = 0; i < 7; i++) { var a = confirmedNutrient(SC.addDays(W.end, -i), 'fiber'), b = confirmedNutrient(SC.addDays(W.end, -7 - i), 'fiber'); if (Number.isFinite(a)) fib.push(a); if (Number.isFinite(b)) fibOld.push(b); }
    if (fib.length >= 3) { var fa = Math.round(fib.reduce(function (x, y) { return x + y; }, 0) / fib.length), ft = OP.plan(S, W.end).fiber || 30;
      ch.push(['Fiber', fa + ' g a day on ' + fib.length + ' complete days' + (fibOld.length >= 3 ? ' (week before ' + Math.round(fibOld.reduce(function (x, y) { return x + y; }, 0) / fibOld.length) + ' g)' : '') + (fa < ft * 0.5 ? ', low against ' + ft + ' g' : '')]); }
    var mins = []; for (var j = 6; j >= 0; j--) mins.push(OP.collect(S, SC.addDays(W.end, -j), scores).cardio.reduce(function (x, c) { return x + c.min; }, 0));
    var bb = MV.budget(mins, OP.plan(S, W.end).aerobic || 150);
    ch.push(['Cardio', bb.done + ' of ' + bb.goal + ' min' + (bb.status === 'met' ? ', target met' : '')]);
    h += '<div class="glass card lines">' + ch.map(function (x) { return '<div class="line observation"><span class="k"><b>' + esc(x[0]) + '</b><i>' + esc(x[1]) + '</i></span></div>'; }).join('') + '</div>';
    if (W.rows.length) {
      h += '<div class="glass card">' + W.rows.map(function (r) {
        return '<div class="row monrow"><span class="k">' + esc(r.label) + '<i class="mch">' + r.n + ' recorded days</i>' + (r.change ? '<i class="mch ' + r.tone + '">' + esc(r.change) + '</i>' : '') + '</span><span class="v"><b>' + esc(r.now) + '</b><i>' + (r.before !== null ? 'before ' + esc(r.before) : 'before –') + '</i></span></div>';
      }).join('') + '</div>';
    }
    return h + '<p class="small muted" style="margin:4px 4px 0">Ring data on ' + W.ringDays + ' of 7 days, something logged on ' + W.logDays + '. What changed, not why: a difference is something to look into, not a cause.</p>';
  }

  // Caffeine still active at bedtime and the person's own nights after a drink: shown on Tonight only when there is something to say.
  function drinkCards() {
    var d = today(), b = bedNow(), h = '', bedAt = d + 'T' + pad(Math.floor(b.target % 1440 / 60)) + ':' + pad(b.target % 60);
    if (b.target >= 1440) bedAt = SC.addDays(d, 1) + bedAt.slice(10);
    var caf = LS.forDay(S, d).filter(function (e) { return e.type === 'caffeine' && e.mg > 0; });
    if (caf.length) {
      var left = VS.caffeineLeft(caf.map(function (e) { return { at: e.at, mg: e.mg }; }), bedAt), nights = [];
      // Late caffeine: after 2 PM. Your own nights, last 90 days.
      for (var i = 1; i <= 90; i++) {
        var dd = SC.addDays(d, -i), r = S.days[SC.addDays(dd, 1)]; if (!r) continue;
        var cs = LS.forDay(S, dd).filter(function (e) { return e.type === 'caffeine'; }); if (!cs.length) continue;
        nights.push({ yes: cs.some(function (e) { return e.at.slice(11, 16) >= '14:00'; }), hrv: SC.signal(r, 'hrv') || null, rhr: restHR(r), sleep: scores(SC.addDays(dd, 1)).sleep.score });
      }
      var NA = VS.nightsAfter(nights, 3), sl = NA.rows.filter(function (x) { return x.k === 'sleep'; })[0];
      h += '<div class="glass card"><div class="line srow">' + badge('bolt', 'peri', true) + '<span class="k"><b>About ' + left.mg + ' mg of caffeine still active at ' + esc(clockMin(b.target)) + '</b><i>Of ' + left.of + ' mg today, at a typical 5-hour half-life (people range from about 3 to 7).' +
        (sl ? ' On your nights after caffeine past 2 PM, sleep score ran ' + (sl.diff === 0 ? 'about the same' : Math.abs(sl.diff) + ' points ' + (sl.diff < 0 ? 'lower' : 'higher')) + ' (' + sl.n + ' nights).' : '') + '</i></span></div></div>';
    }
    var drinks = LS.forDay(S, d).filter(function (e) { return e.type === 'alcohol' && e.drinks > 0; }).reduce(function (a, e) { return a + e.drinks; }, 0);
    if (drinks > 0) {
      var an = [];
      for (var k = 1; k <= 120; k++) {
        var ad = SC.addDays(d, -k), ar = S.days[SC.addDays(ad, 1)]; if (!ar) continue;
        var al = LS.forDay(S, ad).filter(function (e) { return e.type === 'alcohol'; }); if (!al.length && !LS.forDay(S, ad).length) continue;
        an.push({ yes: al.some(function (e) { return e.drinks > 0; }), hrv: SC.signal(ar, 'hrv') || null, rhr: restHR(ar), sleep: scores(SC.addDays(ad, 1)).sleep.score });
      }
      var AN = VS.nightsAfter(an, 2);
      h += '<div class="glass card"><div class="line srow">' + badge('drop', 'rose', true) + '<span class="k"><b>' + drinks + (drinks === 1 ? ' drink' : ' drinks') + ' today</b><i>' +
        (AN.rows.length ? 'Your nights after a drink: ' + AN.rows.map(function (x) { return x.label.toLowerCase() + ' ' + (x.diff > 0 ? '+' : x.diff < 0 ? '−' : '±') + Math.abs(x.diff) + x.unit; }).join(', ') + ' against your other nights (' + AN.yes + ' nights).'
          : 'Alcohol usually lowers HRV and raises resting heart rate that night.') + ' Water, and finishing 3 hours before bed, help.</i></span></div></div>';
    }
    return h;
  }

  // The appointment summary under Care: built fresh each time from the list, the log and the ring.
  function visitData() {
    var d = today(), since = SC.addDays(d, -29), items = suppActive().map(function (x) {
      var days = {}; LS.ofType(S, 'supplement').forEach(function (e) { if (e.day >= since && String(e.name).toLowerCase() === String(x.name).toLowerCase()) days[e.day] = 1; });
      var ings = Array.isArray(x.ings) && x.ings.length ? x.ings.map(function (g) { return g.n + ' ' + IG.fmtAmt(g.a) + (g.u ? ' ' + g.u : ''); }).join(', ') + ' per ' + (x.form || 'unit') : '';
      return { name: x.name + (x.brand ? ' (' + x.brand + ')' : ''), med: !!x.med, dose: doseText(x), times: suppSlots(x).map(function (s) { return s === 'bedtime' ? 'at bedtime' : todOf(s)[1].toLowerCase(); }).join(', '),
        taken: Object.keys(days).length, of: 30, ings: ings, doc: String(x.doc || '').trim() };
    });
    var sym = {};
    S.log.forEach(function (e) {
      if (e.del || e.day < since) return;
      var nm = e.type === 'symptom' ? e.name : e.type === 'dailyTag' && e.status === 'yes' && LS.tagLib(S).some(function (t) { return t.group === 'Symptoms' && t.name.toLowerCase() === LS.tagName(e.name).toLowerCase(); }) ? LS.tagName(e.name) : null;
      if (!nm) return; var k = nm.toLowerCase(); sym[k] = sym[k] || { name: nm, days: {}, last: '' }; sym[k].days[e.day] = 1; if (e.day > sym[k].last) sym[k].last = e.day;
    });
    var symptoms = Object.keys(sym).map(function (k) { return { name: sym[k].name, n: Object.keys(sym[k].days).length, last: nice(sym[k].last, true) }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 10);
    var numbers = [];
    [['total', 'Sleep a night'], ['rhr', 'Resting heart rate'], ['hrv', 'HRV'], ['spo2', 'Blood oxygen'], ['steps', 'Steps a day'], ['weight', 'Weight']].forEach(function (k) {
      var a = tstat(k[0], spanDays(d, 30)), b = tstat(k[0], spanDays(SC.addDays(d, -30), 30));
      if (a.n >= 5) numbers.push({ label: k[1], now: withUnit(mval(k[0], a.avg), MUNIT[k[0]]), before: b.n >= 5 ? withUnit(mval(k[0], b.avg), MUNIT[k[0]]) : '' });
    });
    var labs = CR.labs(S.log).slice(0, 8).map(function (g) { return { name: g.name, value: (g.latest.entered || String(g.latest.value)) + (g.latest.unit ? ' ' + g.latest.unit : ''), day: nice(g.latest.day, true) }; });
    var care = CR.history(S.log).slice(0, 4).map(function (e) { return { title: CR.title(e), day: nice(e.day, true) }; });
    return VS.build({ date: nice(d), items: items, note: (S.visit || {}).note, symptoms: symptoms, numbers: numbers, labs: labs, care: care });
  }
  function viewVisit() {
    var V = visitData(), h = flowHead('Appointment summary', null);
    if (supportNoteWas === null) supportNoteWas = String((S.visit || {}).note || ''); // what the notes said before this visit to the page (supportNote)
    h += '<div class="glass card"><p class="small muted" style="margin-top:0">For your next visit: what you take, your questions, symptoms and a few numbers, in plain text. Nothing is sent anywhere; you share or copy it.</p>' +
      fld('Questions and notes for the doctor <i>one a line</i>', '<textarea id="vs-note" rows="4" placeholder="Is it fine to keep taking magnesium with my other meds?">' + esc((S.visit || {}).note || '') + '</textarea>') +
      '<p class="small muted">Notes on a single supplement go in its own entry on your list, under For my doctor.</p><div class="row2"><button class="btn" data-act="fkvshare">Share</button><button class="btn ghost" data-act="fkvcopy">Copy</button></div></div>';
    h += V.sections.map(function (s) { return '<div class="glass card"><h2>' + esc(s.t) + '</h2><ul class="cbtodo">' + s.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul></div>'; }).join('');
    return h + '<p class="small muted carefoot">From your own logs and ring, not a medical record.</p>';
  }
  function viewSuppTiming() {
    var b = bedNow(), list = suppActive(), h = metricHead('When to take them');
    h += '<div class="glass card"><div class="line srow">' + badge('moon', 'violet', true) + '<span class="k"><b>Bedtime doses follow your ideal bedtime</b><i>Tonight that is ' + esc(clockMin(b.target)) + ', so their times move when your sleep does.</i></span></div></div>';
    if (!list.length) return h + '<div class="glass card"><p class="muted">Add supplements on the Log tab first, then come back for suggested times.</p></div>';
    var todo = 0;
    h += '<div class="glass card lines">' + list.map(function (x) {
      var s = BD.suggest(x), ok = s && BD.follows(x, s); if (s && !ok) todo++;
      var now = suppSlots(x).map(function (sl) { return sl === 'bedtime' ? (x.lead || 30) + ' min before bed' : todOf(sl)[1]; }).join(', ');
      return '<div class="line srow">' + badge('pill', s ? (s.tod === 'bedtime' ? 'violet' : s.tod === 'anytime' ? 'teal' : 'aqua') : 'peri', true) + '<span class="k"><b>' + esc(x.name) + '</b>' +
        '<i>' + (x.med ? 'Medication: keeps the time you set (' + esc(now) + ')' : s ? esc(s.why) : 'No common timing for this one. Now: ' + esc(now)) + '</i>' +
        (s ? '<span class="sact">' + (ok ? '<span class="slot ok">' + ic('check') + esc(s.label) + '</span>' : '<button class="chip aq" data-act="msuggest" data-id="' + esc(x.id) + '">Use ' + esc(s.label.toLowerCase()) + '</button><em>Now: ' + esc(now) + '</em>') + '</span>' : '') + '</span></div>';
    }).join('') + '</div>';
    if (todo > 1) h += '<button class="btn" data-act="msuggest" data-id="*">Use all ' + todo + ' suggested times</button>';
    h += '<p class="small muted" style="margin:4px">These are common timings, not medical advice. Medications are never changed. Ask your doctor or pharmacist if unsure.</p>';
    return h;
  }
  function applySuggest(id) {
    var n = 0;
    suppActive().forEach(function (x) {
      if (id !== '*' && x.id !== id) return;
      var s = BD.suggest(x); if (!s || BD.follows(x, s)) return;
      LS.saveItem(S, 'supplement', Object.assign({}, x, { tod: s.tod, doses: [s.tod], lead: s.tod === 'bedtime' ? s.lead : undefined }));
      n++;
    });
    return n;
  }
  // The movement sheet: the day's targets scaled by its mode, how far along the day and the week are, and the
  // way into the next session and the day's mode. A reading that is not there says so; it is never shown as zero.
  /* ---------- 0.41: adaptive steps, the weekly movement budget, the fitness trend and the minimum viable day offer ---------- */
  var MV = window.LumenMove, NS = window.LumenNextStep;
  function stepAutoOn() { return !(S.stepAuto && S.stepAuto.on === false); }
  // Once a render: move the adaptive step goal along when a week has passed. Never in the sample.
  function stepAutoSync() {
    if (S.sample || !stepAutoOn()) return;
    var A = S.stepAuto || {}, p = MV.stepGoal(function (d) { var r = S.days[d]; return r && r.steps != null && isFinite(r.steps) ? r.steps : null; }, today(), A.goal ? A : null, +S.hrAge || null);
    if (p.goal && (p.goal !== A.goal || p.at !== A.at)) { S.stepAuto = { on: true, goal: p.goal, at: p.at, why: p.why, was: A.goal || null, hits: p.hits, of: p.of }; cache = {}; save(); }
  }
  function stepAutoText() {
    var A = S.stepAuto || {};
    if (!stepAutoOn()) return 'Adaptive goal is off';
    if (S.roadmap && S.roadmap.on && S.roadmap.daily && S.roadmap.daily.steps) return 'Set by your roadmap, which raises it as you meet it';
    if (!A.goal) return 'Adapts once there are 7 days of steps';
    var cap = fmtNum(MV.stepCap(+S.hrAge || null));
    return A.why === 'up' ? 'Up from ' + fmtNum(A.was || 0) + ': met on ' + A.hits + ' of ' + A.of + ' days' : A.why === 'ease' ? 'Eased back to something reachable, then it climbs again'
      : A.why === 'cap' ? 'At ' + cap + ', where the benefit levels off' : 'Adapts weekly, up to ' + cap;
  }
  function weekBudget() {
    var d = today(), idx = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7, mins = [];
    for (var i = idx; i >= 0; i--) mins.push(OP.collect(S, SC.addDays(d, -i), scores).cardio.reduce(function (a, c) { return a + c.min; }, 0));
    return MV.budget(mins, OP.plan(S, d).aerobic || 150);
  }
  function budgetText(b) {
    if (b.status === 'met') return 'Weekly target met: ' + b.done + ' of ' + b.goal + ' min.';
    var days = b.daysLeft === 1 ? 'today' : 'a day for ' + b.daysLeft + ' days';
    return b.realistic ? 'About ' + b.perDay + ' min ' + days + ' gets you to ' + b.goal + ' by Sunday.' : b.left + ' min left. Any amount still counts; ' + Math.min(60, b.perDay) + ' min ' + days + ' gets you most of the way.';
  }
  function fitTrend() {
    var d = today(), list = spanDays(d, 100), out = [];
    [['vo2est', 1, 'Cardio fitness', function (x) { return (x > 0 ? '+' : '−') + Math.abs(x).toFixed(1) + ' mL/kg/min'; }], ['rhr', -1, 'Resting heart rate', function (x) { return (x > 0 ? '+' : '−') + Math.abs(Math.round(x)) + ' bpm'; }]].forEach(function (k) {
      var pts = list.map(function (x) { var v = TM[k[0]].get(x); return v === null || v === undefined || !isFinite(v) ? null : { d: x, v: v }; }).filter(Boolean), t = MV.trend(pts, d, k[1]);
      if (t) out.push({ k: k[0], name: k[2], t: t, text: t.dir === 'flat' ? 'Steady over two months' : k[3](t.change) + ' over two months, ' + (t.dir === 'better' ? 'a good sign' : 'worth a look') });
    });
    return out;
  }
  function mvdOffer() {
    var d = today(), g = OP.plan(S, d);
    if (S.sample || g.mode !== 'focus' || nextSkipped({ act: 'mmode', id: 'mvd' })) return null;
    var hr = new Date().getHours(); if (hr >= 14) return null;
    var r = S.days[d], morning = LS.forDay(S, HB.today(S)).filter(function (e) { return e.type === 'mood' && e.src === 'morning'; }).pop();
    return MV.mvdReason({ readiness: r ? scores(d).readiness.score : null, sleepSec: r && r.total > 0 && !r.sleepEstimated ? r.total : 0, illness: r ? SC.illness(S.days, d, { drank: drankBefore(d) }).flag : false, energy: morning ? morning.energy : null });
  }
  function moveDetail() {
    var d = today(), g = OP.plan(S, d), r = S.days[d] || {}, wk = historyRows(7), n = function (v) { return fmtNum(Math.round(v)); };
    var cardio = wk.reduce(function (a, x) { return a + x.cardio.reduce(function (b, c) { return b + c.min; }, 0); }, 0), lifts = wk.filter(function (x) { return x.lifts.length; }).length;
    var aer = g.aerobic || 150, str = g.strength || 2, tn = trainingNext(), rest = g.mode === 'rest', cal = calNow(r, d), sc = liveScores(d).activity.score;
    function bar(label, now, goal, unit) {
      var has = now !== null && now !== undefined && isFinite(now), f = has && goal > 0 ? Math.min(1, now / goal) : 0;
      return '<div class="mvrow"><span class="k"><b>' + esc(label) + '</b><i>' + esc((has ? n(now) + ' of ' : 'No reading yet · target ') + n(goal) + (unit ? ' ' + unit : '')) + '</i></span><span class="bar' + (f >= 1 ? ' done' : '') + (has ? '' : ' off') + '"><i style="width:' + Math.round(f * 100) + '%"></i></span></div>';
    }
    // Active calories lead, as on Today's bar; steps follow with their own goal.
    var energy = energyNow(d).E, walk = !rest && energy.known && energy.target !== null && !energy.met ? '<p class="small muted mvnote">About a ' + energy.walk + ' min walk to the calorie target.</p>' : '';
    var h = rest ? '<p class="small muted">Rest day: step and calorie targets are paused. A walk and a stretch still count.</p>' : bar('Active calories', cal, g.cal, 'kcal') + walk + (noSteps() ? '' : bar('Steps', r.steps, g.steps, '') + '<p class="small muted mvnote">Step goal: ' + esc(lcFirst(stepAutoText())) + '.</p>');
    var wb = weekBudget();
    h += bar('Cardio this week', wb.done, wb.goal, 'min') + '<p class="small muted mvnote">' + esc((wb.status === 'behind' ? 'A little behind for ' + WD[new Date(d + 'T12:00:00Z').getUTCDay()] + '. ' : '') + budgetText(wb)) + ' Counted Monday to Sunday.</p>' +
      bar('Strength days this week', lifts, str, '');
    var ft = fitTrend();
    if (ft.length) h += '<div class="kicker">Fitness trend</div>' + ft.map(function (x) { return '<button class="line" data-act="mopen" data-id="' + x.k + '">' + badge(x.k === 'rhr' ? 'heart' : 'pulse', x.t.dir === 'worse' ? 'rose' : 'teal', true) + '<span class="k"><b>' + esc(x.name) + '</b><i>' + esc(x.text) + '</i></span>' + CHEV + '</button>'; }).join('');
    h += '<div class="mvlines">';
    if (sc !== null) h += '<button class="line" data-ring="activity">' + badge('walk', 'violet', true) + '<span class="k"><b>Movement score ' + sc + '</b><i>What went into it</i></span>' + CHEV + '</button>';
    if (tn && !rest) h += '<button class="line" data-act="bsheet" data-id="train">' + badge('lift', 'violet', true) + '<span class="k"><b>' + esc((g.mode === 'push' ? 'Push session: ' : g.mode === 'mvd' ? 'Next session, optional: ' : 'Next session: ') + tn.name) + '</b><i>' + esc(tn.word + ' · ' + tn.plan) + '</i></span>' + CHEV + '</button>';
    return h + moreLine('bsheet', 'mode', MODES[g.mode][2], 'teal', 'Day mode: ' + MODES[g.mode][0], 'Change how hard today is') + '</div>';
  }
  // Day modes. 'focus' is the normal day (its stored name from before).
  var MODES = { push: ['Push', 'More than usual: a quarter more movement, the training session first.', 'bolt'], focus: ['Normal', 'The full plan: growth on every front.', 'target'], mvd: ['Minimum viable day', 'Just the daily floor and about 60% of the movement target. Still forward, never backward.', 'check'], rest: ['Rest day', 'Recovery: activity goals and training suggestions pause until tomorrow.', 'pause'] };
  function dayMode() { return OP.plan(S, today()).mode; }
  function setMode(m) {
    var d = today(); S.restDays ||= {};
    if (m === 'rest') S.restDays[d] = true; else { delete S.restDays[d]; QZ.setGear(S, HB.today(S), m); }
    cache = {}; save();
  }
  function modeHint() {
    var rd = S.days[today()] ? scores(today()).readiness.score : null;
    if (rd === null) return '';
    return rd >= 85 ? 'Readiness ' + rd + ': a good day to push if you feel like it.' : rd < 60 ? 'Readiness ' + rd + ': a minimum viable day or rest may fit better today.' : 'Readiness ' + rd + ': a normal day fits.';
  }
  function metBack() {
    if (met?.choosing) { met.choosing = false; render(true); return; }
    if (met?.back) { var mb = met.back; met = null; tvPick = null; go(mb); return; }
    met = met?.from ? {page:met.from} : null;
    tvPick = null; render(true);
  }
  function metAct(a, id) {
    if (rmAct(a, id)) return true;
    if (coachAct(a, id)) return true;
    if (a === 'mopen') {
      if (!S.sample && id==='roadmap') {
        const p = focusToday();
        const first = !S.weeklyGoals?.[p.start];
        const lighter = !p.paused && p.size==='small' && !p.plan.size?.[p.plan.key]?.[p.day];
        if (lighter) setGoalSize(p,'small');
        if (first || lighter) saveWeek(p.start,p.plan);
      }
      // A page opened from the Roadmap goes back to the Roadmap.
      var from = met && (met.page === 'roadmap' || met.from === 'roadmap') && id !== 'roadmap' ? 'roadmap' : null;
      if (met && met.page === 'tonight' && id === 'coach') from = 'tonight';
      if (met && met.page === 'coach' && id === 'cbti') from = 'coach';
      met = /^(all|tonight|supps|roadmap|rmfull|week|coach|cbti|lastweek)$/.test(id) ? { page: id, from: from } : TM[id] ? { k: id, range: met && met.range || 30, from: from } : null;
      tvPick = null; sheet = null; haptic(); render(true); return true;
    }
    if (a === 'mback') { haptic(); metBack(); return true; }
    if (a === 'mrange' && met) { met.range = +id; met.pick = null; haptic(); render(); return true; }
    if (a === 'mpick' && met) { met.pick = met.pick === id ? null : id; haptic(); render(); return true; }
    if (a === 'mmode') { setMode(id); sheet = null; render(); toast(MODES[id][0] + (id === 'push' ? ': let\'s go.' : id === 'mvd' ? ': the floor is all that counts.' : id === 'rest' ? ': recover well.' : ' day.')); return true; }
    if (a === 'msuggest') { var n = applySuggest(id); bedC = null; save(); render(); toast(n ? (n === 1 ? 'Time updated' : n + ' times updated') : 'Already set'); return true; }
    if (a === 'msupp') {
      var x = suppActive().filter(function (i) { return i.id === id; })[0];
      if (x && !suppState(today())['' + x.id + '|bedtime']) { var e = LS.add(S, 'supplement', suppEntry(x, 'bedtime'), { at: nowAt(today()) }); save(); render(); toastUndo(x.name + ' taken', function () { LS.remove(S, e.id); save(); render(); }); }
      return true;
    }
    return false;
  }
  /* ---------- 0.27: the roadmap to peak health, the coach line and the weekly review ---------- */
  var RM = window.LumenRoadmap, rmC = null;
  var VO2 = ['VO₂ max · measured', 'VO₂ max · estimated'];
  // The roadmap's numbers over the n days ending with end: averages, bedtime spread and logged weekly training.
  function rmVals(end, n) {
    var list = spanDays(end, n), v = {}, a;
    a = tstat('total', list); if (a.n >= 5) v.sleep = Math.round(a.avg * 10) / 10;
    var beds = list.map(bedMins).filter(function (x) { return x !== null; }).slice(-14); var sp = RM.spread(beds); if (sp !== null) v.reg = sp;
    a = tstat('rhr', list); if (a.n >= 5) v.rhr = Math.round(a.avg);
    a = tstat('hrv', list); if (a.n >= 5) v.hrv = Math.round(a.avg);
    a = tstat('steps', list.filter(function (d) { return d < today(); })); if (a.n >= 5) v.steps = Math.round(a.avg / 100) * 100;
    // 0.90: only each day's cardio and lifting entries are needed here. OP.collect gave them along with everything else it
    // works out for a day (both scores, food, timing), fourteen times over, on opening and again after every change.
    var rows = OP.days(end, n).map(function (d) { var es = LS.forDay(S, d); return { cardio: es.filter(function (e) { return e.type === 'cardio'; }), lifts: es.filter(function (e) { return e.type === 'strength'; }) }; }), wk = rows.length / 7;
    var cmin = rows.reduce(function (s, r) { return s + r.cardio.reduce(function (t, c) { return t + c.min; }, 0); }, 0), lifts = rows.filter(function (r) { return r.lifts.length; }).length;
    if (LS.ofType(S, 'cardio').length || LS.ofType(S, 'strength').length || cmin || lifts) { v.cardio = Math.round(cmin / wk); v.strength = Math.round(lifts / wk * 10) / 10; }
    ['protein','fiber'].forEach(function (k) {
      var values = list.map(d => confirmedNutrient(d, k)).filter(Number.isFinite);
      if (values.length >= 3) v[k] = Math.round(values.reduce((a,b) => a+b, 0) / values.length);
    });
    var vo = LS.ofType(S, 'metric').filter(e => VO2.includes(e.name) && e.unit === 'mL/kg/min' && e.day <= end).pop();
    if (vo) v.vo2 = +vo.value;
    return v;
  }
  function nightCount() { return Object.keys(S.days).filter(function (d) { return S.days[d].total > 3 * 3600; }).length; }
  // The newest result of each lab, only when it is in the unit the range is written in: a result in another unit is
  // shown as entered on Log > Care > Labs and never judged here.
  function rmLabs() { return CR.forRanges(S.log, RM.LABS, today()).labs; }
  function rmSkipped() {
    var sk = CR.forRanges(S.log, RM.LABS, today()).skipped, names = Object.keys(sk);
    return names.length ? '<p class="small muted">Not compared with these ranges: ' + esc(names.map(function (n) { return n + ' ' + sk[n].entered + ' (' + nice(sk[n].day, true) + ')'; }).join(', ')) + '. A result in another unit, or written as a limit, is kept as entered under Log, Care, Labs.</p>' : '';
  }
  // The roadmap: built the first time there are 14 nights (history from Health Connect counts), then followed.
  function confirmedNutrient(d, key) {
    if (!S.foodComplete?.[d]) return null;
    var s = sumOf(d), nutrient = s.nutrients.find(x => x.key === key);
    return s.foods && nutrient && nutrient.n === s.foods ? nutrient.total : null;
  }
  function weekSample(end, key) {
    return spanDays(end, 7).map(function (d) {
      if (key === 'reg') return bedMins(d);
      if (key === 'protein' || key === 'fiber') return confirmedNutrient(d, key);
      if (key === 'strength' || key === 'cardio') {
        var entries = LS.forDay(S, d).filter(e => e.type === key);
        if (!entries.length) return S.eveningReviews?.[d] ? 0 : null;
        return key === 'strength' ? 1 : entries.reduce((n, e) => n + e.min, 0);
      }
      if (key === 'vo2') {
        var last = LS.forDay(S, d).filter(e => e.type === 'metric' && VO2.includes(e.name) && e.unit === 'mL/kg/min').pop();
        return last ? last.value : null;
      }
      return TM[key === 'sleep' ? 'total' : key].get(d);
    });
  }
  function reviewValues(end) {
    var out = {};
    RM.METRICS.forEach(function (m) {
      var a = weekSample(end, m.k), r = RM.compareWeeks(a, a, m.k);
      if (m.k === 'cardio' || m.k === 'strength') {
        var total = a.reduce((s, v) => s + (v || 0), 0);
        if (total > 0) out[m.k] = total;
      } else if (r.now != null) out[m.k] = r.now;
    });
    return out;
  }
  function reviewInput() {
    var t = today(), days = Math.floor((Date.parse(t) - Date.parse(S.roadmap.start)) / 86400000);
    var end = SC.addDays(t, -1 - Math.max(0, days) % 7);
    return { recent: reviewValues(SC.addDays(t, -1)), closed: reviewValues(end),
      paused: !!(S.restDays?.[t] || dayMode() === 'mvd' || LS.checkin(S, t)?.issue ||
        spanDays(end, 7).some(d => LS.checkin(S, d)?.issue)) };
  }
  function roadmap() {
    if (S.sample) return null;
    if (rmC && rmC.day === today() && rmC.rev === S.log.length + ':' + Object.keys(S.days).length) return rmC.R;
    if (!S.roadmap && nightCount() >= 14) S.roadmap = { on: true, start: today(), base: rmVals(today(), 30), nights: nightCount() };
    if (!S.roadmap) return null;
    sumC = {}; habC = {};
    var w = QZ.windDown(S, today(), true), last = LS.ofType(S, 'weight').filter(function (e) { return e.day <= today(); }).pop();
    var R = RM.build(S.roadmap, rmVals(today(), 14), { today: today(), need: w.need / 3600, weightKg: last ? last.kg : null, labs: rmLabs(), review: S.roadmap.on ? reviewInput() : null });
    if (S.roadmap.on && JSON.stringify(S.roadmap.progress) !== JSON.stringify(R.progress)) {
      S.roadmap.progress = R.progress;
      save();
    }
    // The day's targets come from here. When they move (a new week, a rebuilt plan), scores worked out against the old ones go.
    if (S.roadmap.on) { var was = JSON.stringify(S.roadmap.daily || null); S.roadmap.daily = R.daily; if (was !== JSON.stringify(R.daily)) cache = {}; }
    rmC = { day: today(), rev: S.log.length + ':' + Object.keys(S.days).length, R: R };
    return R;
  }
  function rmFmt(m, v) {
    if (v === null || v === undefined) return '–';
    if (m.k === 'sleep') return SC.hm(v * 3600);
    if (m.k === 'reg') return '±' + Math.round(v) + ' min';
    // An average of strength days is rarely whole: 2.5 against a target of 3 must not read "3 of 3, behind".
    return (m.dec || m.k === 'strength' ? (Math.round(v * 10) / 10).toString() : fmtNum(Math.round(v))) + (m.unit && m.k !== 'steps' && m.k !== 'strength' ? ' ' + m.unit : '');
  }
  var RSTAT = { on: ['On track', 'up'], close: ['Close', 'flat'], behind: ['Behind', 'dn'] };
  // 'Dec 7–13', or 'Nov 28–Dec 4' when the two days are in different months.
  function dspan(a, b) {
    var x = new Date(a + 'T12:00:00Z'), y = new Date(b + 'T12:00:00Z');
    // A year's span ends in the month it began in: with the years, or it reads "Dec 20–19".
    if (y - x > 200 * 86400000) return MON[x.getUTCMonth()] + ' ' + x.getUTCDate() + ', ' + x.getUTCFullYear() + '–' + MON[y.getUTCMonth()] + ' ' + y.getUTCDate() + ', ' + y.getUTCFullYear();
    return MON[x.getUTCMonth()] + ' ' + x.getUTCDate() + '–' + (x.getUTCMonth() === y.getUTCMonth() ? '' : MON[y.getUTCMonth()] + ' ') + y.getUTCDate();
  }
  function wdName(d) { return WD[new Date(d + 'T12:00:00Z').getUTCDay()]; }
  function lcFirst(s) { s = String(s); return s.charAt(0).toLowerCase() + s.slice(1); }
  // The measure picked in the weekly review, while that week lasts.
  function focusKey() { return S.weekFocus && (S.weekFocus.week === RM.weekOf(today()) || S.weekFocus.week === weekKey()) ? S.weekFocus.k : null; }
  // A roadmap number without its unit, for the three columns (the unit sits in the card's heading).
  function rmNum(m, v) {
    if (v === null || v === undefined) return '–';
    if (m.k === 'sleep') return SC.hm(v * 3600);
    if (m.k === 'reg') return '±' + Math.round(v);
    return m.dec ? (Math.round(v * 10) / 10).toString() : fmtNum(Math.round(v));
  }
  // Store the week's choice separately from the existing targets and experiments.
  // Opening This week pins the suggestion. New readings won't move it midweek.
  function weekPlan(start = RM.weekOf(today())) {
    const saved = S.weeklyGoals?.[start];
    if (saved && Object.prototype.hasOwnProperty.call(RM.actions,saved.key)) return saved;
    const R = roadmap(), F = R && RM.focus(R,focusKey());
    const metric = F?.m.k;
    return { key:RM.actionFor(metric, activeNow()), metric, reason:F?.m.status };
  }
  // Already doing regular cardio (last 28 days)? Then the week's movement focus keeps it going instead of a starter walk.
  function activeNow() { return !S.sample && RM.isActive(spanDays(today(),28).flatMap(d=>LS.forDay(S,d))); }
  function saveWeek(start, plan) {
    (S.weeklyGoals ||= {})[start] = plan;
    save();
  }
  function setGoalSize({plan,day},size) {
    const sizes = (plan.size ||= {});
    (sizes[plan.key] ||= {})[day] = size;
  }
  function weeklyProgress(plan, start, end) {
    return RM.progress(plan,start,end,d=>LS.forDay(S,d));
  }
  function focusToday() {
    const day = today(), start = RM.weekOf(day), plan = weekPlan(start);
    const goal = RM.actions[plan.key], context = nsCtx();
    const paused = !!LS.summary(S,day).issue || context.mode === 'rest' ||
      (context.illness && ['walk','cardio','strength'].includes(plan.key));
    const size = RM.sizeFor(plan,day,context.low || context.mode === 'mvd');
    const progress = weeklyProgress(plan,start,day), current = progress.days[progress.days.length-1];
    const amount = goal[size], timed = typeof amount === 'number';
    const label = timed ? amount+' minute'+(amount===1?'':'s') : amount;
    const button = plan.key === 'walk' ? 'Start '+amount+'-minute walk' :
      plan.key === 'quiet' ? 'Start '+amount+'-minute break' :
      plan.key === 'cardio' ? 'Choose a '+amount+'-minute session' :
      plan.key === 'strength' ? 'Choose exercises' : 'Log breakfast';
    return {day,start,plan,goal,paused,size,progress,current,amount,label,button};
  }
  function goalWhy(plan) {
    if (plan.light) return 'You chose a lighter week. The small version is the default; a full day still counts.';
    if (plan.chosen) return 'You chose this focus.';
    const metric = RM.METRICS.find(m=>m.k===plan.metric);
    if (!metric || !plan.reason) return 'A simple place to start while Lumen learns your routine.';
    return metric.name+' was '+(plan.reason==='on'?'on track':'outside your target')+' when Lumen suggested this focus.';
  }
  function goalProgressText(p) {
    const count = p.progress.count, target = p.progress.target;
    return count+' of '+target+(p.plan.key==='walk'?' walks':p.plan.key==='cardio'?' sessions':' days')+' done';
  }
  function goalControls(p) {
    const {goal,current,progress,size,button,paused} = p;
    if (current.done || progress.count>=progress.target) {
      const message = progress.count>=progress.target ? 'Goal met for the week' : 'Done for today';
      return '<p class="goal-finished">'+ic('check')+message+'</p>'+
        (current.logged ? '<p class="muted small">Counted from your log.</p>' : current.manual ?
          '<button class="linkbtn" data-act="mgoalmark">Undo today’s checkmark</button>' : '');
    }
    if (paused) return '<p class="muted">Taking a break today. Your progress is saved.</p>';
    const small = size==='small', other = goal[small?'full':'small'];
    const toggle = typeof other === 'number' ? 'Make it '+other+' minute'+(other===1?'':'s')+' today' :
      small ? 'Use the full version' : 'Make it smaller today';
    return '<button class="btn" data-act="mgoalstart">'+(S.workout ? 'Return to workout' : button)+'</button>'+
      '<button class="linkbtn" data-act="mgoalsize" data-id="'+(small?'full':'small')+'">'+toggle+'</button>'+
      '<button class="linkbtn goal-mark" data-act="mgoalmark">I already did this</button>';
  }
  function weeklyHead(title) {
    return '<div class="trend-head"><button class="iconbtn" data-act="mback" aria-label="Back">'+ic('back')+
      '</button><h1>'+title+'</h1>'+gearBtn()+'</div>';
  }
  function focusChoices(start, current) {
    return '<div class="goal-choices"><h2>'+ (start > today() ? 'Choose next week\'s focus' : 'Choose a focus')+'</h2>'+
      Object.entries(RM.actions).map(([key,g])=>weekLink('mgoalchoose',key,g.title,
        (key===current?'Selected · ':'')+g.days+' days a week',badge(g.icon,'teal'))).join('')+
      '<button class="linkbtn" data-act="mgoalclose">Cancel</button></div>';
  }
  function viewRoadmap() {
    if (S.sample) return planHistory();
    const p = focusToday(), {plan,goal,day,start} = p;
    const head = weeklyHead('This week');
    if (met.choosing) return head+focusChoices(start,plan.key);
    const hint = p.size==='small' ? 'Small version today' : goal.days+' days this week';
    const dates = RM.reviewDates(day), upcoming = S.weeklyGoals?.[dates.next];
    const trial = S.weekFocus?.trial;
    return head+'<section class="one-goal"><div class="kicker">One focus</div>'+ic(goal.icon,'goal-icon')+
      '<h2 class="df-name">'+esc(goal.title)+'</h2><p>'+esc(p.label)+' · '+hint+'</p>'+
      '<p class="goal-progress">'+goalProgressText(p)+'</p>'+goalControls(p)+'</section>'+
      '<div class="goal-links">'+detail('Why this goal?', '<p>'+esc(goalWhy(plan))+' '+esc(goal.why)+'</p>'+
        '<p class="small muted">One checkmark per day. Smaller versions count, too.</p>')+
      (dates.due || S.weeklyGoals?.[dates.start] || trial || S.trials?.length ? weekLink('mopen','week','Weekly review',
        dates.next>day && upcoming?.chosen ? 'Next week · '+RM.actions[upcoming.key]?.title : dspan(dates.start,dates.end)) : '')+
      weekLink('mgoalchange','','Change focus')+weekLink('mopen','rmfull','Full plan')+
      (trial ? detail('Your experiment','<p>'+esc(trial.text)+'</p>'+didRow(trial)) : '')+'</div>';
  }

  // Compare Monday through Sunday with the preceding week and keep each
  // signal on a single source. Sparse data is shown as unknown.
  function weekSignals(end) {
    const recent = spanDays(end,7), before = spanDays(SC.addDays(end,-7),7);
    function change(k) {
      const {a,b} = CL.compare(tpoints(k,recent),tpoints(k,before));
      return tchange(k,a,b);
    }
    return { sleep:change('total'), hrv:change('hrv'), pulse:change('rhr') };
  }
  function weeklyChanges(end) {
    const {sleep,hrv,pulse} = weekSignals(end);
    const sleepText = !sleep ? 'More data needed' : sleep.steady ? 'Steady' : sleep.text+(sleep.up?' longer':' shorter');
    let recovery = 'More data needed';
    if (hrv && pulse) {
      const changes = [];
      if (!hrv.steady) changes.push(hrv.up?'HRV up':'HRV down');
      if (!pulse.steady) changes.push(pulse.up?'pulse up':'pulse down');
      recovery = changes.length ? cap(changes.join(', ')) : 'Steady';
    }
    return '<div class="glass card week-panel"><p class="between">Sleep<b>'+esc(sleepText)+'</b></p>'+
      '<p class="between">Recovery<b>'+recovery+'</b></p><small>Compared with the previous week</small></div>';
  }
  function viewWeek() {
    const {start,end,next} = RM.reviewDates(today());
    const plan = weekPlan(start), goal = RM.actions[plan.key], existing = S.weeklyGoals?.[next];
    const head = weeklyHead('Weekly review');
    if (met.choosing) return head+focusChoices(next,existing?.key || plan.key);
    const p = weeklyProgress(plan,start,end);
    const prev = SC.addDays(start,-7), old = S.weeklyGoals?.[prev];
    const prior = old?.key===plan.key ? weeklyProgress(old,prev,SC.addDays(start,-1)) : null;
    const hasGoal = !!S.weeklyGoals?.[start];
    const change = prior ? p.count-prior.count : null, unit = plan.key==='walk'?'walks':plan.key==='cardio'?'sessions':'days';
    const hit = p.count>=p.target;
    const title = !hasGoal ? 'Your week in review' :
      !p.count ? 'No checkmarks recorded' : p.count===p.target ? 'You did all '+p.target+' '+unit+'.' :
      p.count+' '+(p.count===1?unit.slice(0,-1):unit)+' recorded';
    const comparison = !hasGoal || !prior?.count || !p.count ?
      dspan(start,end) : change===0 ? 'Same count as the week before' : Math.abs(change)+(change>0?' more':' fewer')+' than the week before';
    const planned = existing?.chosen && (existing.reviewed === start || next < today()) && RM.actions[existing.key];
    // Adherence (the count above) and outcomes (sleep and recovery below) are kept apart. A dip is only named when
    // both HRV and resting pulse had enough readings, and it is offered as a reason to go lighter, not as a cause.
    const sig = weekSignals(end), dip = !!(sig.hrv && sig.pulse && !sig.hrv.steady && !sig.hrv.up && !sig.pulse.steady && sig.pulse.up);
    const recommendation = !hasGoal ? goal.title+'.' :
      hit && !dip ? 'Keep this routine for another week.' :
      dip ? 'HRV fell and resting pulse rose this week. A lighter week may fit better; it still counts.' :
      p.count ? 'Keep it, or make next week lighter so busy days still count.' : 'Keep this goal, go lighter, or choose a better fit.';
    return head+'<section class="one-goal review-goal"><div class="kicker">'+(hasGoal?esc(goal.title):'Weekly progress')+'</div>'+
      ic(hit && hasGoal?'check':'spark','goal-icon')+'<h2>'+esc(title)+'</h2><p>'+esc(comparison)+'</p></section>'+
      weeklyChanges(end)+'<div class="one-goal review-choice"><h3>'+(next>today()?'Next week':'This week')+'</h3>'+
      (planned ? '<p>'+esc(RM.actions[existing.key].title+(existing.light?' · lighter week':''))+'</p>' :
        '<p>'+esc(recommendation)+'</p>'+(dip && hasGoal ?
          '<button class="btn" data-act="mgoallight">Take a lighter week</button><button class="linkbtn" data-act="mgoalkeep">Keep the same goal</button>' :
          '<button class="btn" data-act="mgoalkeep">'+(hasGoal?'Keep the same goal':'Use this goal')+'</button>'+
          (hasGoal ? '<button class="linkbtn" data-act="mgoallight">Take a lighter week</button>' : '')))+
      '<button class="linkbtn" data-act="mgoalchange">Change focus</button></div>'+
      (roadmap()?detail('Targets and experiments',reviewDetails()):'');
  }
  function weeklyAct(a,id) {
    const reviewing = met?.page==='week', dates = RM.reviewDates(today());
    const start = reviewing ? dates.next : RM.weekOf(today());
    if (a==='mgoalchange' || a==='mgoalclose') {
      met.choosing = a==='mgoalchange'; haptic(); render(true); return true;
    }
    if (a==='mgoalkeep' || a==='mgoalchoose' || a==='mgoallight') {
      const key = a==='mgoalchoose' ? id : weekPlan(dates.start).key;
      if (!Object.prototype.hasOwnProperty.call(RM.actions,key)) return true;
      const plan = {...S.weeklyGoals?.[start], key, chosen:true};
      // Keep and Change set a normal week; only "Take a lighter week" makes the small version the default.
      if (a==='mgoallight') plan.light = true; else delete plan.light;
      if (reviewing) plan.reviewed = dates.start;
      saveWeek(start,plan);
      met.choosing = false; haptic(); render(true);
      toast(a==='mgoallight' ? (start>today()?'Lighter week saved for Monday':'Lighter week saved') : start>today()?'Saved for Monday':'Focus saved'); return true;
    }
    const p = focusToday(), {plan,day,current} = p;
    if (a==='mgoalmark') {
      if (current.logged || p.paused && !current.manual) return true;
      const marks = ((plan.done ||= {})[plan.key] ||= {});
      if (marks[day]) delete marks[day]; else marks[day] = true;
      saveWeek(p.start,plan); haptic(); render(); return true;
    }
    if (p.paused || current.done || p.progress.count>=p.progress.target) return true;
    if (a!=='mgoalstart' && a!=='mgoalsize') return false;
    setGoalSize(p,a==='mgoalsize' ? id : p.size);
    saveWeek(p.start,plan);
    if (a==='mgoalsize') { haptic(); render(); return true; }
    if (S.workout) { openLogDay(day); wHide = false; render(true); return true; }
    if (plan.key==='quiet') {
      closeOverlays(); breath = {k:'slow',min:p.amount};
      return breathAct('qbgo');
    }
    openLogDay(day);
    if (plan.key==='walk') {
      startCardio('Walk',p.amount); render(true); return true;
    }
    if (plan.key==='cardio') return flowAct('fopen','move');
    if (plan.key==='strength') {
      flowAct('fopen','move'); return flowAct('fstr');
    }
    logPane = 'food';
    return logAct('lmealadd','breakfast');
  }

  // The original phase projections and measurements live only in Full plan.
  function planHistory() {
    var R = roadmap(), st = hcStatus();
    var h = metricHead('Full plan');
    var hist = st && st.available && st.sdk >= 35 && !st.history ? '<div class="glass card"><p class="small">Allow Lumen to read past data in Health Connect so it can use your whole history, not only the last 30 days.</p><button class="btn ghost" data-act="xhcask">Allow past data</button></div>' : '';
    if (!R) return h + '<div class="glass card"><h2>Built from your own history</h2><p class="small muted">' + (S.sample ? 'The roadmap is built from your own nights, so it stays off while sample data is showing.' : 'Lumen builds your roadmap from 14 nights or more. It has ' + nightCount() + '. Health Connect already holds what the ring\'s app recorded, so bringing it in builds the roadmap right away.') + '</p>' +
      (S.sample ? '' : st && st.available ? '<button class="btn" data-act="xhcread">Bring in Health Connect history</button>' : '<p class="small muted">Sync the ring for a few more nights.</p>') + '</div>' + hist;
    var P = R.phases[R.phase], F = RM.focus(R, focusKey()), nextDay = SC.addDays(R.weekEnd, 1);
    h += '<div class="phpill"><b>' + esc(P.short) + '</b><i>Week ' + Math.min(R.week, R.weeks) + ' of ' + R.weeks + '</i></div>';
    if (F) {
      var m = F.m, w7 = reviewValues(SC.addDays(today(), -1))[m.k], meas = w7 !== undefined ? w7 : m.now, lab = w7 !== undefined ? 'Last 7 days' : 'Last 14 days';
      var has = meas !== undefined && meas !== null;
      var unit = m.k === 'sleep' || !m.unit ? '' : m.k === 'reg' ? ' · minutes' : ' · ' + m.unit;
      h += '<div class="glass card tri"><span class="kicker">' + esc(m.name + unit) + '</span><div class="tricols">' +
        '<div><span>' + lab + '</span><b>' + esc(has ? rmNum(m, meas) : '–') + '</b></div>' +
        '<div class="now"><span>This week</span><b>' + esc(rmNum(m, m.target)) + '</b></div>' +
        '<div><span>Next week</span><b>' + esc(rmNum(m, m.next)) + '</b></div></div>' +
        '<p class="cfoot">' + (has ? 'Average measured' : 'Nothing measured lately') + ' · targets planned · this week is ' + esc(dspan(R.weekStart, R.weekEnd)) + '</p></div>';
    }

    var ch = RM.changes(R);
    h += '<div class="glass card nextwk"><span class="kicker">What changes next</span>';
    if (R.done) h += '<b>Nothing: the plan is at its peak targets</b><i>Hold them. The full plan can be rebuilt from your latest numbers whenever you want a new one.</i>';
    else {
      h += '<b>' + (ch.length ? 'From ' + esc(wdName(nextDay)) + ', ' + esc(nice(nextDay, true)) : 'Every target holds next week') + '</b>' +
        ch.slice(0, 4).map(function (x) { return '<div class="chrow"><span>' + esc(x.name) + '</span><span><em>' + esc(rmFmt(x.m, x.from)) + '</em>' + ic('chev') + '<b>' + esc(rmFmt(x.m, x.to)) + '</b></span></div>'; }).join('') +
        (ch.length > 4 ? '<p class="small muted">And ' + (ch.length - 4) + ' more in the full plan.</p>' : '') +
        (R.nextPhase ? '<div class="chrow"><span>Next phase</span><span><b>' + esc(R.nextPhase.name) + '</b></span></div>' : '') +
        '<p class="cfoot">Planned targets, not predictions. Only completed weeks that meet the target can advance it.</p>';
    }
    h += '</div>';

    var sel = met && met.ph !== undefined && R.phases[met.ph] ? met.ph : R.phase, SP = R.phases[sel];
    h += '<div class="kicker">The four phases</div><div class="chips phchips">' + R.phases.map(function (p, i) { return '<button class="chip' + (i === sel ? ' on' : '') + '" data-act="mrmphase" data-id="' + i + '" aria-pressed="' + (i === sel) + '">' + esc(p.short) + '</button>'; }).join('') + '</div>' +
      '<div class="glass card phd"><span class="kicker">' + esc(SP.name) + ' · ' + (sel === R.phase ? 'now' : sel < R.phase ? 'done' : 'planned') + '</span><i>' + esc(dspan(SP.from, SP.to)) + '</i><ul class="rmfocus">' + SP.focus.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul></div>' +
      '<button class="morelink" data-act="mopen" data-id="week">Weekly review' + ic('chev') + '</button>';
    return h + hist;
  }
  // The whole plan: the Peak score, every target against its phase, labs, and the rebuild.
  function viewRoadmapFull() {
    var R = roadmap();
    if (!R) return planHistory();
    var h = planHistory(), P = R.phases[R.phase];
    h += '<div class="glass card brief rmhero"><div class="row">' + '<span class="ring big flat">' + dial(R.peak, true, 'Peak') + '</span><span class="k"><span class="kicker">Phase ' + (R.phase + 1) + ' of 4 · week ' + Math.min(R.week, R.weeks) + ' of ' + R.weeks + '</span><b>' + esc(P.name) + '</b><i>' + R.on + ' of ' + R.rated + ' targets on track. The Peak score is how close your numbers are to the peak targets, 0 to 100. It is not a biological age.</i></span></div></div>';
    ['Sleep', 'Heart', 'Fitness', 'Food'].forEach(function (pl) {
      var ms = R.metrics.filter(function (m) { return m.pillar === pl; }); if (!ms.length) return;
      h += '<div class="kicker">' + pl + '</div><div class="glass card lines">' + ms.map(function (m) {
        var s = RSTAT[m.status] || ['No recent data', 'flat'], tgt = Math.max(0, Math.min(100, Math.round(100 * (m.target - m.poor) / (m.ideal - m.poor))));
        return '<div class="rmrow"><div class="between"><span class="k"><b>' + esc(m.name) + '</b><i>Measured ' + esc(rmFmt(m, m.now)) + ' · this week ' + esc(rmFmt(m, m.target)) + ' · next week ' + esc(rmFmt(m, m.next)) + ' · peak ' + esc(rmFmt(m, m.ideal)) + '</i></span><span class="delta ' + s[1] + '">' + s[0] + '</span></div>' +
          '<div class="rmbar"><i style="width:' + (m.pct ?? 0) + '%"></i><em style="left:' + tgt + '%"></em></div><span class="rmfoot">Started at ' + esc(rmFmt(m, m.base)) + ' · end of this phase ' + esc(rmFmt(m, m.phaseEnd)) + '</span></div>';
      }).join('') + '</div>';
    });
    h += '<div class="kicker">Labs</div><div class="glass card lines">' + R.labs.map(function (l) {
      return '<div class="line observation"><span class="k"><b>' + esc(l.name) + (l.value !== null ? ' · ' + l.value + ' ' + l.unit : '') + '</b><i>Optimal ' + esc(l.note) + ' ' + l.unit + (l.day ? ' · ' + esc(nice(l.day, true)) : ' · not logged yet') + (l.due ? ' · due for a test' : '') + '</i></span>' +
        (l.ok === null ? '' : '<span class="delta ' + (l.ok ? 'up' : 'dn') + '">' + (l.ok ? 'Optimal' : 'Outside') + '</span>') + '</div>';
    }).join('') + rmSkipped() + '<button class="btn ghost" data-act="measure-open">Add a lab result</button><p class="small muted">Ranges commonly used in longevity care. Your doctor sets your own targets.</p></div>';
    h += '<div class="glass card"><p class="small muted">Built ' + esc(nice(S.roadmap.start, true)) + ' from your last 30 days' + (S.roadmap.nights ? ' (' + S.roadmap.nights + ' nights on the phone)' : '') + '. Each phase lasts six weeks and moves every number a quarter of the way to its peak, a small step each week. Your daily targets on Today come from the current phase, scaled by the day\'s mode.</p>' +
      '<button class="btn ghost" data-act="mrmrebuild">Rebuild my plan</button></div>';
    return h;
  }
  // The weekly review: last 7 days against the phase targets, and one focus for the week ahead.
  function weekKey() { var t = today(), wd = new Date(t + 'T12:00:00Z').getUTCDay(); return RM.weekOf(wd === 0 ? RM.addDays(t, 1) : t); }
  function trialFor(m, alternative) {
    var N = ['sleep','hrv'].includes(m.k) && notice(), tip = N && NT.suggestion(Object.assign({}, N.P, {
      held: N.P.held.filter(p => p.outcome === m.k && (p.factor !== 'active' || !S.restDays?.[today()]))
    }), S.noticeOff, neverTips());
    var fallback = { sleep:'Use the same wind-down reminder each night', reg:'Set a recurring bedtime reminder',
      hrv:'Keep a regular wind-down time', rhr:'Keep a consistent wake time', vo2:'Record the same fitness test under similar conditions',
      steps:'Take a short walk after lunch', strength:'Schedule the next session in advance', cardio:'Set aside a regular time for activity',
      fiber:'Include a familiar fiber source at breakfast', protein:'Plan a protein source for breakfast' };
    var text = tip ? tip.text.replace(' tonight.', '.') : fallback[m.k];
    if (alternative) text = alternative === fallback[m.k] ? 'Review ' + m.name.toLowerCase() + ' during the evening check-in' : fallback[m.k];
    return { k:m.k, text:text, evidence:!alternative && tip ? tip.sub : '', start:today(), base:{ from:SC.addDays(today(),-7), to:SC.addDays(today(),-1) }, review:SC.addDays(today(),7) };
  }
  /* 38.2 The last 7 days against the week before the experiment began, matched by weekday. The baseline week is fixed
     when the experiment starts (trial.base) and never overlaps the days being judged, however long it runs; a revision
     keeps the first baseline. Summary is null until a full week ran. */
  function wdOf(d) { return new Date(d + 'T12:00:00Z').getUTCDay(); }
  function trialBase(trial) {
    var to = trial.base && /^\d{4}-\d\d-\d\d$/.test(trial.base.to || '') && trial.base.to < trial.start ? trial.base.to : SC.addDays(trial.start, -1);
    return { from: SC.addDays(to, -6), to: to };
  }
  function trialResult(trial, m) {
    var end = SC.addDays(today(), -1), B = trialBase(trial), nowDays = spanDays(end, 7), at = {};
    spanDays(B.to, 7).forEach(function (d, i) { at[wdOf(d)] = i; });
    var a = weekSample(end, m.k), b0 = weekSample(B.to, m.k), b = nowDays.map(function (d) { return b0[at[wdOf(d)]]; });
    var full = trial.start <= SC.addDays(end, -6), r = RM.trialCompare(a, b, m.k, m.better), summary = null;
    var workout = ['strength','cardio'].includes(m.k);
    var fmt = v => workout ? Math.round(v * r.n) + (m.k === 'strength' ? ' days' : ' min') : rmFmt(m,v);
    if (full && r.now != null) summary = fmt(r.prior) + ' the week before you started → ' + fmt(r.now) + ' in the last 7 days';
    var did = trial.did || {}, ans = nowDays.filter(function (d) { return d >= trial.start && (did[d] === 0 || did[d] === 1); });
    return { n: r.n, summary: summary, full: full, verdict: !full ? 'early' : r.verdict, diff: r.diff, omitted: r.omitted, base: B, from: nowDays[0], to: end,
      size: full && r.verdict !== 'few' && r.diff != null ? (workout ? fmt(Math.abs(r.diff)) : m.k === 'sleep' ? NT.mins(Math.abs(r.diff)) : rmFmt(m, Math.abs(r.diff)).replace(/^±/, '')) : '',
      did: { yes: ans.filter(function (d) { return did[d] === 1; }).length, n: ans.length } };
  }
  // What the comparison can and can't say, in one sentence. Missing days are thin data, never a failed week.
  function trialVerdict(trial, m, r) {
    if (r.verdict === 'early') return 'A full week is needed before comparing. The first one ends ' + nice(SC.addDays(trial.start, 6), true) + '.';
    if (r.verdict === 'few') return 'Only ' + r.n + ' of 7 weekdays ' + (r.n === 1 ? 'has' : 'have') + ' a reading both before and now. That is too little to compare, not a failed week.';
    if (r.verdict === 'within') return 'The difference is inside your normal day-to-day spread, so these days show no clear change either way.';
    return 'Clearly ' + (r.verdict === 'better' ? 'better' : 'worse') + ' than the week before you started, by about ' + r.size + ' on matching weekdays. Other things changed too, so this is not proof it was the experiment.';
  }
  /* 38.4 Why it held, and one adjustment. Sustained and steady is a plateau; mostly not done says nothing about the
     idea; a target that has not moved for weeks is named as that. One suggestion at most, and none in the first week. */
  function trialAdvice(trial, m, r) {
    var weeks = Math.floor((Date.parse(today()) - Date.parse(trial.start)) / 6048e5), all = didCount(trial);
    if (r.verdict === 'early') return '';
    if (all.n >= 3 && all.yes * 2 < all.n) return 'You did it on ' + all.yes + ' of the ' + all.n + ' days you answered, so the numbers can\'t say much about it yet. One adjustment: make it smaller with Adjust, or Pause it for now.';
    if (r.verdict === 'few') return weeks >= 2 ? 'Readings have been sparse for ' + weeks + ' weeks. One adjustment: keep the experiment and fill the gap first (wear the ring at night, or log the days), before judging it.' : '';
    if (r.verdict === 'within' && weeks >= 2 && all.n >= 4 && all.yes * 10 >= all.n * 7) return 'You kept it up on ' + all.yes + ' of ' + all.n + ' answered days and the number has held steady for ' + weeks + ' weeks: a plateau for this change. One adjustment: Adjust to try a different action for the same goal.';
    if (m.held >= 3 && m.status === 'behind') return 'The weekly target has stayed at ' + rmFmt(m, m.target) + ' for ' + m.held + ' weeks because your average has not reached it. It may be set too far ahead for now: Rebuild the plan from your latest numbers (Full targets), or Keep going at this level.';
    if (r.verdict === 'worse') return 'One adjustment: Adjust to a different action, or Drop it. Nothing is lost either way.';
    return '';
  }
  /* 38.1 Experiment history. The current trial lives in S.weekFocus.trial; every trial that ends (dropped, adjusted
     into a new one, paused or replaced by another focus) is kept in S.trials with its dates, its last result and the
     reviews it had. Keep adds a review and goes on; Adjust links the new trial to the old (prev); nothing is deleted.
     A paused or dropped trial only comes back when it is resumed by hand. */
  function trialId(t) { if (t && !t.id) t.id = LS.uid ? LS.uid() : String(Date.now()); return t && t.id; }
  function trialEnd(t, status, m) {
    if (!t) return;
    trialId(t);
    var res = m ? trialResult(t, m) : { n: 0, summary: null };
    (S.trials = Array.isArray(S.trials) ? S.trials : []).push(Object.assign({}, t, { end: today(), status: status, result: res.summary, n: res.n }));
    if (S.trials.length > 200) S.trials = S.trials.slice(-200);
  }
  // 38.1 Did it happen? One optional answer a day for the current experiment. A day without an answer is unknown,
  // never counted as missed.
  function didCount(t) { var d = (t && t.did) || {}, k = Object.keys(d).filter(function (x) { return x >= t.start; }); return { yes: k.filter(function (x) { return d[x] === 1; }).length, n: k.length }; }
  function didRow(t) {
    var v = t.did && t.did[today()], c = didCount(t);
    return '<div class="between" style="margin:2px 0 8px"><span class="small muted">Did it today?' + (c.n ? ' · yes on ' + c.yes + ' of ' + c.n + ' days answered' : '') + '</span><span class="chips">' +
      '<button class="chip' + (v === 1 ? ' on' : '') + '" aria-pressed="' + (v === 1) + '" data-act="mtrialdid" data-id="yes">Yes</button>' +
      '<button class="chip' + (v === 0 ? ' on' : '') + '" aria-pressed="' + (v === 0) + '" data-act="mtrialdid" data-id="no">Not today</button></span></div>';
  }
  function trialReview(R) {
    var trial = S.weekFocus?.trial, m = trial && R.metrics.find(x => x.k === trial.k);
    var past = (Array.isArray(S.trials) ? S.trials : []).slice().reverse(), h = '';
    if (m) {
      var r = trialResult(trial, m);
      var adv = trialAdvice(trial, m, r);
      h += '<div class="glass card"><span class="kicker">' + esc(m.name) + (trial.prev ? ' · revised' : '') + '</span><h2 class="df-name">' + esc(trial.text) +
        '</h2><p>' + esc(r.summary || 'Collecting comparable days') + '</p><p class="small">' + esc(trialVerdict(trial, m, r)) + '</p>' +
        (didCount(trial).n ? '<p class="small">You did it on ' + didCount(trial).yes + ' of ' + didCount(trial).n + ' days you answered' + (r.full && r.did.n ? ' (' + r.did.yes + ' of ' + r.did.n + ' in the last 7 days)' : '') + '. Days with no answer are not counted.</p>' : '') +
        (adv ? '<p class="onething">' + ic('spark') + '<span>' + esc(adv) + '</span></p>' : '') +
        '<p class="small muted">' + r.n + (r.n === 1 ? ' matching weekday' : ' matching weekdays') + ' out of 7' + (r.omitted ? ', ' + r.omitted + ' left out for a missing reading' : '') + '. Before: ' + esc(span(r.base.from, r.base.to)) + ' · now: ' + esc(span(r.from, r.to)) + '. Started ' + esc(nice(trial.start, true)) + (trial.reviews && trial.reviews.length ? ' · kept ' + trial.reviews.length + (trial.reviews.length === 1 ? ' time' : ' times') : '') + '. The two weeks never overlap.</p>' +
        ['Keep','Adjust','Pause','Drop'].map(x => '<button class="btn ghost" data-act="mtrial" data-id="' + x + '">' + x + '</button>').join('') + '</div>';
    }
    if (past.length) h += '<div class="glass card">' + detail('Past experiments · ' + past.length, past.slice(0, 20).map(function (t, i) {
      var mm = R.metrics.find(x => x.k === t.k), word = { dropped: 'Dropped', adjusted: 'Adjusted', paused: 'Paused', replaced: 'Ended for another focus', resumed: 'Paused, then resumed' }[t.status] || 'Ended';
      var dc = didCount(t);
      return line((mm ? mm.name + ' · ' : '') + t.text, word + ' · ' + nice(t.start, true) + '–' + nice(t.end, true) + (t.result ? ' · ' + t.result : ' · no full week to compare') + (dc.n ? ' · done ' + dc.yes + ' of ' + dc.n + ' days answered' : '')) +
        (t.status === 'paused' && mm && !m ? '<button class="chip" data-act="mtrialresume" data-id="' + (past.length - 1 - i) + '">Resume</button>' : '');
    }).join('') + '<p class="small muted">Kept for reference; nothing here restarts on its own.</p>') + '</div>';
    return h;
  }
  function reviewDetails() {
    var R = roadmap(), h = '';
    if (!R) return '';
    h += trialReview(R);
    var wk = reviewValues(SC.addDays(today(), -1)), lst = reviewValues(SC.addDays(today(), -8));
    h += '<div class="glass card lines"><div class="kicker" style="margin:0 0 6px">Last 7 days against this week\'s targets</div>' + R.metrics.map(function (m) {
      var v = wk[m.k], p = lst[m.k]; if (v === undefined) return '';
      var hit = m.better > 0 ? v >= m.target : v <= m.target, ch = p === undefined ? '' : (v === p ? 'same as the week before' : (((v > p) === (m.better > 0)) ? 'better' : 'worse') + ' than the week before (' + rmFmt(m, p) + ')');
      return '<div class="line observation"><span class="k"><b>' + esc(m.name) + ' · ' + esc(rmFmt(m, v)) + '</b><i>Target ' + esc(rmFmt(m, m.target)) + (ch ? ' · ' + esc(ch) : '') + '</i></span><span class="delta ' + (hit ? 'up' : 'dn') + '">' + (hit ? 'Hit' : 'Missed') + '</span></div>';
    }).join('') + '</div>';
    var B = RM.behind(R), opts = (B.length ? B : R.metrics).slice(0, 4);
    h += '<div class="glass card"><h2>One focus for the week</h2><p class="small muted">Lumen keeps it in front of you every day. The first one is furthest behind.</p>' + opts.map(function (m, i) {
      var trial = trialFor(m);
      return '<button class="line modeopt' + (S.weekFocus && S.weekFocus.week === weekKey() && S.weekFocus.k === m.k ? ' on' : '') + '" data-act="mweekfocus" data-id="' + m.k + '">' + badge(i ? 'target' : 'flag', i ? 'teal' : 'aqua', true) + '<span class="k"><b>' + esc(m.name) + (i ? '' : ' · recommended') + '</b><i>' + esc((trial.evidence ? 'Observed pattern · ' : 'Experiment · ') + trial.text) + '</i></span></button>';
    }).join('') + '</div>';
    return h;
  }
  function focusTip(m) {
    var b = bedNow();
    return { sleep: 'In bed by ' + clockMin(b.target) + ' every night this week', reg: 'Lights out within 15 minutes of ' + clockMin(b.target) + ', weekends too', rhr: 'Zone 2 cardio, no alcohol, last meal 3 hours before bed',
      hrv: 'Same bedtime, easy days after hard ones, no alcohol', vo2: 'One interval session: 4 rounds of 4 hard minutes', steps: 'A 15-minute walk after each meal', cardio: m.target + ' minutes of easy cardio across the week',
      strength: Math.ceil(m.target) + ' strength sessions this week', protein: m.target + ' g of protein a day: protein first at each meal', fiber: m.target + ' g of fiber a day: beans, berries, vegetables' }[m.k] || 'Reach ' + rmFmt(m, m.target);
  }
  // One plain line for the next-step card when nothing is due. It changes through the day: the readiness read in
  // the morning, the steps still open after that, the wind-down in the evening, else the week's focus.
  function coachText() {
    var now = new Date(), hr = now.getHours(), nm = hr * 60 + now.getMinutes(), d = today(), g = OP.plan(S, d), r = S.days[d] || {};
    var n = function (v) { return fmtNum(Math.round(v)); };
    if (!S.sample) {
      var b = bedNow(), w = QZ.windDown(S, d);
      if (nm >= w.at - 90 || hr < 4) return { text: 'Start winding down at ' + clockMin(w.at) + '.', sub: 'Bed by ' + clockMin(b.target) + ' tonight.', why: noticeWhy('steady') };
    }
    if (g.mode === 'mvd' || g.mode === 'rest') return null;
    var chosen = focusKey(), active = chosen && S.roadmap?.on && roadmap();
    var focus = active && RM.focus(active, chosen);
    if (focus?.picked && S.weekFocus?.trial) {
      var trial = S.weekFocus.trial;
      return { text: trial.text, sub: (trial.evidence ? 'Observed pattern · ' : 'Experiment · ') + focus.m.name, why: trial.evidence };
    }
    if (focus && focus.picked && focus.m.status && focus.m.status !== 'on' && ['reg', 'sleep'].includes(chosen)) {
      return { text: focusTip(focus.m) + '.', sub: 'This week’s focus · ' + focus.m.name, why: noticeWhy('steady') };
    }
    if (hr < 11) {
      var rd = S.days[d] ? scores(d).readiness.score : null;
      if (rd !== null) return { text: rd >= 85 && g.mode !== 'push' ? 'There is room to push today.' : rd < 60 && g.mode === 'push' ? 'Push lightly today.' : rd < 60 ? 'Keep it easy and protect tonight\'s sleep.' : 'A full day fits.', sub: 'Readiness ' + rd + ' this morning.' };
    }
    // 0.85.1: this is the week's cardio and workout minutes, not the day's active calories on the Movement tile, so it says
    // cardio. When the calories are on track it says so too, because the two can disagree (Ev, Dec 20: tile 405 / 400 kcal,
    // "Movement is behind this week: 16 of 250 min").
    var wb = weekBudget(), E = energyNow(d).E;
    if (wb.status === 'behind' && g.mode !== 'rest') return { text: 'Cardio is behind this week: ' + wb.done + ' of ' + wb.goal + ' min.', sub: (E.known && E.met ? 'Today\'s active calories are on track. This counts cardio and workout minutes. ' : '') + budgetText(wb) };
    if (E.left > 0) return E.walk <= 25 ? { text: 'Take a short walk on your next break.', sub: 'About ' + E.walk + ' minutes of brisk walking covers the ' + n(E.left) + ' active kcal left.', why: noticeWhy('active') }
      : { text: 'Fit in a 20-minute walk.', sub: 'It takes about ' + n(E.left * 20 / E.walk) + ' off the ' + n(E.left) + ' active kcal left today.', why: noticeWhy('active') };
    var R = roadmap(); if (!R) return null;
    var F = RM.focus(R, focusKey());
    if (F) return { text: focusTip(F.m) + '.', sub: 'This week\'s focus: ' + lcFirst(F.title) + '.' };
    var P = R.phases[R.phase];
    return { text: P.focus[Math.floor(now.getDate() / 3) % P.focus.length] + '.', sub: P.name };
  }
  function rmAct(a, id) {
    if (a.startsWith('mgoal')) return weeklyAct(a,id);
    if (a === 'mrmrebuild') { ask('Rebuild the roadmap from your latest 30 days?', 'Phase 1 starts again today.', 'Rebuild', function () { S.roadmap = null; S.weekFocus = null; rmC = null; roadmap(); save(); render(); toast(S.roadmap ? 'Roadmap rebuilt' : 'Needs 14 nights first'); }); return true; }
    if (a === 'mweekfocus' || a === 'mtrial') {
      var old = S.weekFocus?.trial, k = a === 'mweekfocus' ? id : old?.k;
      var m = roadmap()?.metrics.find(x => x.k === k);
      if (!m) return true;
      var oldM = old && roadmap()?.metrics.find(x => x.k === old.k);
      if (id === 'Keep' && old) { var kr = trialResult(old, m); (old.reviews = old.reviews || []).push({ day: today(), result: kr.summary, n: kr.n }); trialId(old); }
      if (id === 'Drop' || id === 'Pause') trialEnd(old, id === 'Drop' ? 'dropped' : 'paused', oldM);
      var trial = id === 'Keep' ? old : id === 'Drop' || id === 'Pause' ? null : trialFor(m, id === 'Adjust' && old?.text);
      // Picking the focus that is already running keeps that experiment: its start day, its answers and its reviews.
      if (a === 'mweekfocus' && old && trial && trial.k === old.k && trial.text === old.text) trial = old;
      // A revision is still judged against the days before the experiment first began.
      if (id === 'Adjust' && old && old.base) trial.base = old.base;
      if (id === 'Adjust' && old) { trialEnd(old, 'adjusted', oldM); trial.prev = trialId(old); }
      if (a === 'mweekfocus' && old && (!trial || trial.text !== old.text || trial.k !== old.k)) trialEnd(old, 'replaced', oldM);
      if (trial) trialId(trial);
      S.weekFocus = { week: weekKey(), k: trial ? k : null, trial: trial };
      if (trial && a==='mweekfocus') {
        const start = RM.weekOf(today());
        (S.weeklyGoals ||= {})[start] = {...S.weeklyGoals[start],key:RM.actionFor(k, activeNow()),metric:k,chosen:true};
      }
      save(); metBack(); toast(trial ? 'Focus set for the week' : id === 'Pause' ? 'Experiment paused' : 'Experiment dropped'); return true;
    }
    if (a === 'mtrialdid') {
      var ct = S.weekFocus && S.weekFocus.trial; if (!ct) return true;
      ct.did = ct.did || {}; var dv = id === 'yes' ? 1 : 0;
      if (ct.did[today()] === dv) delete ct.did[today()]; else ct.did[today()] = dv;
      save(); haptic(); render(); return true;
    }
    if (a === 'mtrialresume') {
      var pt = (S.trials || [])[+id], pm = pt && roadmap()?.metrics.find(x => x.k === pt.k);
      if (!pt || !pm || S.weekFocus?.trial) return true;
      var nt = { k: pt.k, text: pt.text, evidence: pt.evidence || '', start: today(), prev: pt.id, base: pt.base || { from: SC.addDays(pt.start, -7), to: SC.addDays(pt.start, -1) }, review: SC.addDays(today(), 7) };
      trialId(nt); pt.status = 'resumed';
      S.weekFocus = { week: weekKey(), k: pt.k, trial: nt };
      save(); render(); toast('Experiment resumed'); return true;
    }
    if (a === 'mrmphase' && met) { met.ph = +id; haptic(); render(); return true; }
    return false;
  }
  /* ---------- Today: the Clear Console. Readiness and Sleep Score side by side, active calories against today's target, one
     next step, the roadmap, and how fresh the numbers are. Everything else is one tap down. ---------- */
  // The header of the three main screens: a small line above the title, and Settings as a gear at the right.
  function consoleHead(kick, title, extra) {
    return '<div class="hdr chdr"><h1><span class="sub ck">' + kick + '</span>' + esc(title) + '</h1>' + (extra || '') + findBtn() + gearBtn() + '</div>';
  }
  function dateKick(d) { var t = new Date(d + 'T12:00:00Z'); return WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate(); }
  function samplePill() { return S.sample ? '<span class="pill">Sample data</span>' : ''; }
  // The newest day before `before` that has a night in it.
  function lastNight(before) { var l = dayList(); for (var i = l.length - 1; i >= 0; i--) if (l[i] < before && S.days[l[i]].total > 0) return l[i]; return null; }
  /* Why a day has no night, said as exactly as Lumen knows it (0.65). Today with the ring paired: whether a sync has
     run since you woke (the night is read from the ring then), or the last one did not finish or found no night. */
  function waitText(isToday) {
    if (!isToday) return 'No night recorded';
    if (ringBusy) return 'Syncing now';
    var ri = ringInfo || {};
    if (ri.paired) {
      if (ringError) return 'Last sync didn\'t finish';
      var wake = wakeMs(today());
      return ri.lastSync > wake ? 'Ring sent no night yet' : 'Sync to bring in last night';
    }
    return hcWasOn() ? 'Not in Health Connect yet' : 'No night yet today';
  }
  // Today's usual wake-up as a time, from the wake time in the profile (6:30 when there is none).
  function wakeMs(d) {
    var m = /^(\d\d):(\d\d)$/.exec(QZ.profile(S).wake || ''), w = m ? [m[1], m[2]] : ['06', '30'], p = d.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2], +w[0] || 6, +w[1] || 0).getTime();
  }
  function readyWhy(rd) {
    if (rd.why === 'baseline') return 'Baseline ' + Math.min(rd.have, 6) + ' of 7 nights';
    if (rd.why === 'heart') return 'No heart readings';
    if (rd.why === 'sleep') return 'Not enough from the ring';
    return 'Building your baseline';
  }
  // One score, said honestly: the number when Lumen has one and a dash when it does not, and under it what the
  // number is (Lumen's own score, a partial estimate, sample data) or why there is none. Never a zero, never
  // an older day's number standing in for today's.
  function scoreTile(k, d, r, sc, isToday) {
    var s = sc[k].score, night = r.total > 0, sub, name = k === 'sleep' ? 'Sleep' : 'Readiness';
    if (k === 'activity') {
      name = 'Movement';
      var cal = calNow(r, d);
      sub = cal == null ? (OP.plan(S,d).rest ? 'Rest day' : s !== null && sc.activity.live ? 'From yesterday so far' : 'Awaiting data') : num(cal) + ' active kcal';
    } else if (k === 'readiness') sub = s !== null ? (S.sample ? 'Sample score' : sc.readiness.early ? (sc.readiness.why === 'heart' ? 'Estimate · no heart data' : 'Estimate · baseline ' + Math.min(sc.readiness.have, 6) + ' of 7') : sc.readiness.partial ? 'Partial estimate' : SC.band(s)) : night ? readyWhy(sc.readiness) : waitText(isToday);
    else {
      // A ring night with no stages: the time in bed is what the ring measured, so say that instead of a sleep total.
      var asleep = night ? nightText(r) + napTxt(r) : '';
      sub = s !== null ? asleep || SC.band(s) : night ? asleep + (r.stagesMissing && r.sleepEstimated ? ' · too little heart data to score' : (r.sleepEstimated ? ', estimated' : '') + ' · no score') : waitText(isToday);
    }
    const warn = k === 'readiness' && sc.readiness.partial || k === 'sleep' && (r.stagesMissing || r.sleepEstimated);
    return '<button class="glass card sc' + (k === 'sleep' ? ' sl' : k === 'activity' ? ' ac' : '') + (s === null ? ' none' : warn ? ' estimate' : '') + '" data-ring="' + k + '" style="--fill:'+(s??0)+'%" aria-label="' + esc(name + ' ' + (s === null ? 'not available' : s) + ', ' + sub + ', open the detail') + '">' +
      '<span class="kicker">' + name + '</span><b class="scv">' + (s === null ? '–' : s) + '</b><i>' + esc(sub) + '</i></button>';
  }
  // 0.85 Skyglass: the aurora ring for one score, swept in by render() like the other dials (class rg, data-off).
  function skRing(k, s, label) {
    var R = 41, C = 2 * Math.PI * R, off = s === null ? C : C * (1 - s / 100);
    return '<svg class="skr" viewBox="0 0 104 104" role="img" aria-label="' + esc(label + ' ' + (s === null ? 'no score' : s)) + '"><circle class="trk" cx="52" cy="52" r="' + R + '" fill="none" stroke-width="12"/>' +
      '<circle class="rg" cx="52" cy="52" r="' + R + '" fill="none" stroke="' + colorFor(s) + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '" data-off="' + off.toFixed(1) + '" transform="rotate(-90 52 52)"/>' +
      '<text x="52" y="62">' + (s === null ? '–' : s) + '</text></svg>';
  }
  // The Readiness hero: the glowing ring, and beside it the first note (or, with none, what the number is).
  function skHero(d, r, sc, isToday, notes) {
    var s = sc.readiness.score, night = r.total > 0;
    var why = s !== null ? (S.sample ? 'Sample score' : sc.readiness.early ? (sc.readiness.why === 'heart' ? 'Estimate · no heart data' : 'Estimate · baseline ' + Math.min(sc.readiness.have, 6) + ' of 7') : sc.readiness.partial ? 'Partial estimate' : SC.band(s)) : night ? readyWhy(sc.readiness) : waitText(isToday);
    // What the number is comes first when it is not a plain score (an estimate, sample data, a partial reading, none at all).
    var qual = s === null || S.sample || sc.readiness.early || sc.readiness.partial, say = qual || !notes.length ? why : notes[0], more = qual ? notes.length : notes.length - 1;
    return '<button class="glass card sk-hero' + (s !== null && sc.readiness.partial ? ' estimate' : '') + '" data-ring="readiness" aria-label="' + esc('Readiness ' + (s === null ? 'not available' : s) + ', ' + say + ', open the detail') + '">' + skRing('readiness', s, 'Readiness') +
      '<span class="sk-hx"><span class="kicker">Readiness</span><span class="sk-say">' + esc(say) + '</span>' + (more > 0 ? '<span class="sk-more">+' + more + ' More</span>' : '') + '</span></button>';
  }
  /* A Sleep or Movement tile: the score, a thin aurora bar and one short line. Sleep's bar is the score; Movement's bar is
     the day's active calories against its goal, and its line is "212 / 400 kcal" (Ev, Dec 19: one line, as little text
     as it takes). Without a goal or a reading it falls back to what the old tile said. */
  function skTile(k, d, r, sc, isToday) {
    var s = sc[k].score, name = k === 'sleep' ? 'Sleep' : 'Movement', sub, pct = s === null ? 0 : s;
    if (k === 'activity') {
      var g = OP.plan(S, d), cal = calNow(r, d), known = Number.isFinite(cal) && cal >= 0, goal = g.mode !== 'rest' && g.cal > 0;
      sub = known ? (g.mode === 'rest' ? 'Rest day · ' : '') + num(cal) + (goal ? ' / ' + num(g.cal) : '') + ' kcal' : g.mode === 'rest' ? 'Rest day' : isToday ? 'No active kcal yet' : 'Awaiting data';
      // The bar is calories, never the score: with no calorie count it stays an empty track, not a zero and not a guess.
      pct = known && goal ? Math.min(100, cal * 100 / g.cal) : 0;
      return '<button class="glass card sk-tile" data-ring="activity" aria-label="' + esc(name + ' ' + (s === null ? 'not available' : s) + ', ' + sub + ', open the detail') + '"><span class="kicker">' + name + '</span>' +
        '<b class="sk-num' + (s === null ? ' none' : '') + '">' + (s === null ? '–' : s) + '</b><span class="bar wide"><i style="width:' + pct + '%"></i></span><span class="sk-sub">' + esc(sub) + '</span></button>';
    }
    var night = r.total > 0, asleep = night ? nightText(r) + napTxt(r) : '';
    sub = s !== null ? asleep || SC.band(s) : night ? asleep + (r.stagesMissing && r.sleepEstimated ? ' · too little heart data to score' : (r.sleepEstimated ? ', estimated' : '') + ' · no score') : waitText(isToday);
    return '<button class="glass card sk-tile" data-ring="sleep" aria-label="' + esc(name + ' ' + (s === null ? 'not available' : s) + ', ' + sub + ', open the detail') + '"><span class="kicker">' + name + '</span>' +
      '<b class="sk-num' + (s === null ? ' none' : '') + '">' + (s === null ? '–' : s) + '</b><span class="bar wide"><i style="width:' + pct + '%"></i></span><span class="sk-sub">' + esc(sub) + '</span></button>';
  }
  // Today has no night yet: say which night is the newest one and offer it, instead of showing it as today's.
  function staleNote(d, r, isToday) {
    if (!isToday || S.sample || r.total > 0) return '';
    var newest = lastNight(d); if (!newest) return '';
    var sc = scores(newest), bits = [sc.readiness.score !== null ? 'readiness ' + sc.readiness.score : '', sc.sleep.score !== null ? 'sleep score ' + sc.sleep.score : ''].filter(Boolean).join(', ');
    return '<button class="cnote stale" data-act="vday" data-id="' + newest + '"><span>Last night is not on this phone yet. The newest night is ' + esc(nice(newest)) + (bits ? ': ' + bits : '') + '.</span>' + CHEV + '</button>';
  }
  // Active calories are the day's movement number: done and left against the day's own target (the roadmap's target,
  // scaled by the day's mode). Steps ride along as a side note. No reading yet is a dash, never zero.
  function num(v) { return fmtNum(Math.round(v)); }
  /* 0.82: nothing has given a step count in two weeks (a ring paired directly sends none, and no export or Health
     Connect read has filled one in). Then the step rows are left out, instead of saying "pending" every day. */
  function noSteps() {
    if (S.sample) return false;
    var d = today();
    for (var i = 0; i < 14; i++) { var r = S.days[SC.addDays(d, -i)]; if (r && r.steps !== null && r.steps !== undefined && isFinite(r.steps)) return false; }
    return true;
  }
  /* Active calories so far. A finished day needs most of it covered (SC.val leaves out a ring day worn under 16 hours),
     but today is still under way: what the ring has counted by now is the running total, not a missing reading.
     Without this, a ring day said "No active calories yet today" until late afternoon. The score still waits. */
  function calNow(r, d) { return d === today() && r && typeof r.activeCal === 'number' && isFinite(r.activeCal) ? r.activeCal : SC.val(r || {}, 'activeCal'); }
  function energyNow(d) {
    var g = OP.plan(S, d), r = S.days[d] || {}, w = tstat('weight', spanDays(d, 60)).pts.slice(-1)[0];
    return { g: g, r: r, E: CL.energy(calNow(r, d), g.cal, g.mode === 'rest', w ? w.v : (S.goals && S.goals.weightLb ? S.goals.weightLb / 2.2046 : null)) };
  }
  // Today's bar: active calories so far against the day's calorie target (Settings › Goals and units). Steps stay in
  // Day details and the movement sheet. No reading yet says so in words, with no bar.
  function calProgress(d, r) {
    const g = OP.plan(S, d), cal = calNow(r, d), known = Number.isFinite(cal) && cal >= 0;
    const target = g.mode !== 'rest' && g.cal > 0;
    const count = known ? num(cal) + (target ? ' / ' + num(g.cal) : '') + ' active kcal' : 'No active calories yet';
    // What is left is said in the goal's own unit. A rest day has no goal and nothing is ever "behind".
    const left = known && target ? Math.round(g.cal - cal) : null;
    const label = !target ? (g.mode === 'rest' ? 'Rest day · no goal' : '') : !known ? num(g.cal) + ' kcal goal' :
      left > 0 ? num(left) + ' left' : left < 0 ? 'Goal met · ' + num(-left) + ' over' : 'Goal met';
    const pct = known && target ? Math.min(100, cal * 100 / g.cal) : null;
    return '<button class="mvc cal-progress" data-act="bsheet" data-id="move" aria-label="' + esc(count + ', ' + label + ', open movement details') + '">' +
      '<span class="mvt"><b>' + esc(count) + '</b><em>' + esc(label) + '</em></span>' +
      (pct === null ? '' : '<span class="bar wide' + (pct >= 100 ? ' done' : '') + '"><i style="width:' + pct + '%"></i></span>') + '</button>';
  }
  function moveConsole(d, isToday) {
    var X = energyNow(d), E = X.E, g = X.g, r = X.r, steps = r.steps !== null && r.steps !== undefined && isFinite(r.steps) ? num(r.steps) + ' steps' : '';
    var lead = E.rest ? 'Rest day' : !E.known ? (isToday ? 'No active calories yet today' : 'No active calories that day')
      : E.target === null ? num(E.done) + ' kcal' : E.met ? 'Target met' : num(E.left) + (isToday ? ' kcal to go' : ' kcal short');
    var rest = E.rest ? 'no calorie target' : !E.known || E.target === null ? '' : E.met ? (E.over ? num(E.over) + ' kcal over' : '') : isToday ? '' : 'of that day\'s target';
    var mode = g.mode === 'push' || g.mode === 'mvd' ? MODES[g.mode][0] : '';
    var body = '<span class="mvt"><span><b>' + esc(lead) + '</b>' + (rest ? ' · ' + esc(rest) : '') + '</span><em>' + esc([mode, steps].filter(Boolean).join(' · ')) + '</em></span>' +
      '<span class="bar wide' + (E.met ? ' done' : '') + (E.pct === null ? ' off' : '') + '"><i style="width:' + (E.pct || 0) + '%"></i></span>';
    return isToday ? '<button class="glass card mvc" data-act="bsheet" data-id="move" aria-label="' + esc('Movement, ' + lead + (rest ? ', ' + rest : '') + (steps ? ', ' + steps : '') + ', open the detail') + '">' + body + '</button>'
      : '<div class="glass card mvc">' + body + '</div>';
  }
  /* 0.45: the focus habit's step (nextstep.js), sized full or small from the day: a miss last time, an illness
     flag, a minimum viable or rest day, or low readiness, sleep or energy (the same signals as the MVD offer). */
  function nsCtx() {
    var d = today(), r = S.days[d], g = OP.plan(S, d), morning = LS.forDay(S, HB.today(S)).filter(function (e) { return e.type === 'mood' && e.src === 'morning'; }).pop();
    var low = S.sample ? null : MV.mvdReason({ readiness: r ? scores(d).readiness.score : null, sleepSec: r && r.total > 0 && !r.sleepEstimated ? r.total : 0, illness: false, energy: morning ? morning.energy : null });
    return { illness: r && !S.sample ? SC.illness(S.days, d, { drank: drankBefore(d) }).flag : false, mode: g.mode, low: low ? low.text.replace(/\.?$/, '.') : null };
  }
  function focusStep() {
    var d = HB.today(S), st = NS.step(S, d, nsCtx());
    if (!st) return S.weeklyGoals?.[RM.weekOf(d)] ? '' : lightOffer();
    if (!st.scheduled || st.done || !partDue(st.h) || nextSkipped({ act: 'nafocus', id: st.h.id })) return '';
    var c = NS.consistency(S, st.h, d), small = st.size === 'small';
    var sub = small ? st.why : c.pct !== null && c.n >= 5 ? 'Done on ' + c.pct + '% of days lately' + (c.week ? ', ' + c.week + ' this week' : '') + '. Small days count.' : 'Most habits take about two months to stick. Small days count in full.';
    nextShown = { key: 'nafocus:' + st.h.id, text: st.h.name };
    return stepPanel(st.text, sub, '<button class="btn" data-act="nafocus" data-id="' + (small ? 'small' : 'full') + '">Done</button>' +
      '<button class="linkbtn" data-act="nafsize" data-id="' + (small ? 'full' : 'small') + '">' + (small ? 'Do the full version' : 'Small version today') + '</button>' +
      skipStep(), st.cue);
  }
  function skipStep() {
    return '<button class="linkbtn" data-act="naskip" data-id="' + esc(nextShown.key) + '">Not today</button>';
  }
  function lightOffer() {
    if (S.sample || anchorNow() === null || new Date().getHours() >= 12 || nextSkipped({ act: 'nalight', id: '' })) return '';
    if (LS.items(S, 'habit').some(function (h) { return !h.archived && /daylight|sunlight|outside/i.test(h.name || ''); })) return '';
    nextShown = { key: 'nalight:', text: 'Morning daylight' };
    return stepPanel('Daylight within 30 minutes of waking', 'Morning light sets your body clock to your ' + clockMin(anchorNow()) + ' anchor and makes falling asleep at night easier. Outside works even when it’s cloudy.',
      '<button class="btn" data-act="nalight">Make it my focus habit</button>' + skipStep());
  }
  function todayFold(key, label, body) {
    return body ? '<details class="today-fold" data-fold="' + key + '"><summary>' + label + ic('down') + '</summary>' + body + '</details>' : '';
  }
  // Expanding the suggestion never records a dose, habit or task without an explicit second tap.
  function stepPanel(title, sub, actions, cue) {
    return '<details class="nstep" data-fold="step:' + esc(nextShown?.key || title) + '"><summary class="today-action"><span><small>One next step</small><b>' + esc(title) + '</b></span>' + CHEV + '</summary>' +
      (cue ? '<span class="kicker">' + esc(cue) + '</span>' : '') + (sub ? '<i>' + esc(sub) + '</i>' : '') +
      (actions ? '<div class="stepact">' + actions + '</div>' : '') + '</details>';
  }
  function todayAction() {
    nextShown = null;
    const day = HB.today(S), issue = LS.summary(S, day).issue;
    const due = S.sample ? null : QZ.due(S, day);
    if ((due === 'morning' || due === 'evening') && !nextSkipped({ act: 'qstart', id: due })) {
      const title = due === 'morning' ? 'Morning check-in' : reviewDrafts[day] ? 'Resume evening review' : 'Evening review';
      nextShown = { key: 'qstart:' + due, text: title };
      return '<button class="today-action" data-act="qstart" data-id="' + due + '">' + ic(due === 'morning' ? 'sunrise' : 'moon') + esc(title) + '</button>';
    }
    if (issue) return stepPanel(cap(issue) + ' logged: progression is paused', '', '<button class="btn" data-act="tolog">Review check-in</button>');
    // After the evening review the day is finished: say so, and offer nothing more to do.
    if (S.quizDone?.evening === day) return '<div class="today-done" role="status">' + ic('check') + '<span><b>Done for today</b><small>Evening review saved. Nothing else is needed tonight.</small></span></div>';
    const quiet = S.restDays?.[day];
    if (!quiet) {
      const fc = focusStep();
      if (fc) return fc;
      const mo = mvdOffer();
      if (mo) {
        nextShown = { key: 'mmode:mvd', text: 'Minimum viable day' };
        return stepPanel(mo.text, mo.sub, '<button class="btn" data-act="mmode" data-id="mvd">Make it a minimum viable day</button>' + skipStep());
      }
    }
    let n = nextAction(true);
    if (!n && quiet) return '';
    const tn = n || nearBed() ? null : trainingDue();
    if (tn && !nextSkipped({ act: 'bquick', id: 'move' })) n = { text: tn.name, sub: tn.word + ' · ' + tn.plan, act: 'bquick', id: 'move', btn: 'Start' };
    if (n) {
      nextShown = { key: n.act + ':' + (n.id || ''), text: n.text };
      return stepPanel(n.text, n.sub, '<button class="btn" data-act="' + n.act + '" data-id="' + esc(n.id) + '">' + esc(n.btn) + '</button>' + skipStep());
    }
    const c = coachText();
    return c ? stepPanel(c.text, c.sub, c.why ? '<button class="linkbtn why" data-act="vmoves">' + esc(c.why) + '</button>' : '') : '';
  }
  // "Review ready" needs a week with something in it: a ring day, a log entry or a focus. A new phone has none.
  function reviewReady(dates) {
    if (!dates.due || S.weeklyGoals?.[dates.next]?.reviewed === dates.start) return false;
    const inWeek = d => d >= dates.start && d <= dates.end;
    return !!S.weeklyGoals?.[dates.start] || Object.keys(S.days).some(inWeek) || S.log.some(e => !e.del && inWeek(e.day));
  }
  function weekLine() {
    if (S.sample) return '';
    const dates = RM.reviewDates(today()), due = reviewReady(dates);
    let name = ''; try { const wp = weekPlan(), wg = RM.actions[wp.key]; name = wg ? wg.title : ''; } catch (e) { name = ''; }
    return '<button class="line week-entry" data-act="mopen" data-id="roadmap">' + badge('flag', 'aqua', true) + '<span class="k"><b>This week</b><i>' + esc(due ? 'Review ready' : name ? 'Focus · ' + name : 'Your one focus and the plan') + '</i></span>' + CHEV + '</button>';
  }
  /* One changing section: the morning check-in first and alone; after it the one next step with whatever else is
     due right now under it, one tap each. After the evening review the day is done and nothing more is asked. */
  /* 0.73: while the morning check-in is the one button, a single quiet line names what waits after it.
     It is text only, so the check-in stays the one thing to tap. */
  function thenLine() {
    var D = dueNow(); if (!D) return '';
    var names = [];
    D.supps.forEach(function (g) { g.items.forEach(function (x) { names.push(x.name); }); });
    D.rows.forEach(function (r) { names.push(r.name); });
    var n = names.length + D.more; if (!n) return '';
    return '<p class="today-then">Then <b>' + n + ' more</b> today · ' + esc(names.slice(0, 3).join(', ')) + (n > 3 ? ' +' + (n - 3) : '') + '</p>';
  }
  function todayNext() {
    var a = todayAction();
    if (!S.sample && nextShown?.key === 'qstart:morning') return a + thenLine();
    if (S.sample || S.quizDone?.evening === HB.today(S)) return a;
    var d = dueCard();
    return d ? '<div class="today-next">' + a + d + '</div>' : a;
  }
  function roadmapRow() {
    if (S.sample) return '';
    const due = reviewReady(RM.reviewDates(today()));
    return '<button class="week-entry" data-act="mopen" data-id="roadmap"><span>This week</span>'+
      (due ? '<small>Review ready</small>' : '')+CHEV+'</button>';
  }
  // When today's step count and active calories last changed, for the line under Today. Kept in the saved state.
  // was: { steps, cal } from movedNow() before the read.
  function movedNow() { var r = S.days[today()] || {}; return { steps: r.steps, cal: r.activeCal }; }
  function stepsSeen(was) {
    var r = S.days[today()] || {}, at = LS.localStamp(new Date());
    if (r.steps !== null && r.steps !== undefined && r.steps !== was.steps) S.stepsAt = at;
    if (r.activeCal !== null && r.activeCal !== undefined && r.activeCal !== was.cal) S.calAt = at;
  }
  function syncFoot(onlyStale) {
    var r = ringInfo || {}, d = today(), b = r.battery !== undefined && r.battery >= 0 ? Math.min(100, r.battery) : null;
    var X = CL.syncLine({ today: d, sample: S.sample, paired: !!r.paired, busy: ringBusy, pending: !!r.pendingTransfer, error: !!ringError, lastSync: r.lastSync || 0, battery: b,
      cal: calNow(S.days[d], d), calAt: S.calAt, newest: lastNight(SC.addDays(d, 1)), clock: clock, nice: function (x) { return nice(x, true); } });
    if (r.paired && b !== null && b >= 20) X.parts.splice(1, 0, 'battery ' + b + '%');
    if (onlyStale && !X.stale && !S.sample && !(r.paired && b !== null && b < 20)) return ''; // sample data and a low ring battery still show
    return '<button class="syncline' + (X.stale ? ' stale' : '') + '" data-act="' + (S.sample ? 'settings' : 'ringcard') + '">' + esc(X.parts.join(' · ')) + '</button>';
  }
  function dayNav(days, i, isToday) {
    return '<div class="daynav">' + (i > 0 ? '<button class="chip" data-act="prev" aria-label="Day before">' + ic('back') + esc(isToday && days[i - 1] === SC.addDays(today(), -1) ? 'Yesterday' : nice(days[i - 1], true)) + '</button>' : '') +
      (isToday ? '' : '<button class="chip aq" data-act="totoday">Back to today</button>') +
      (i < days.length - 1 ? '<button class="chip" data-act="next" aria-label="Day after">' + esc(nice(days[i + 1], true)) + ic('chev') + '</button>' : '') + '</div>';
  }
  // Secondary screens keep the originating tab and its date intact.
  let panel='', timelineDate='', recapPage=0, discoveryMetric='sleep', discoveryDays=90;
  const homeKeys=['total','hrv','rhr','steps','activeCal','deep','rem','sleep','readiness'];
  function homePins() {
    return [...new Set((Array.isArray(S.homePins)?S.homePins:['total','hrv']).filter(k=>homeKeys.includes(k) && TM[k] && areaFor(k)))];
  }
  function sky() {
    const hour=new Date().getHours(), start=S.nightHour??20;
    return hour>=start || hour<5 ? 'night' : hour<11 ? 'dawn' : 'day';
  }
  function updateSky() {
    const phase=sky();
    document.documentElement.classList.toggle('au-night',phase==='night');
    document.documentElement.classList.toggle('au-dawn',phase==='dawn');
  }
  function panelHead(title) {
    return '<div class="fhdr"><button class="iconbtn" data-act="au-close" aria-label="Back">'+ic('back')+'</button><h2>'+title+'</h2></div>';
  }
  function homeEditor() {
    const list=homePins();
    return panelHead('Customize Today')+'<p>Drag to reorder, or use the arrows.</p>'+
      list.map((k,i)=>'<div class="glass au-sort" data-home><span class="pin-grip" data-id="'+i+'">⠿</span><b>'+esc(TM[k].name)+'</b>'+
        ['up','down','remove'].map((act,j)=>'<button class="chip" aria-label="'+act+' '+esc(TM[k].name)+'" data-act="au-'+act+'" data-id="'+i+'" '+(j===0&&!i||j===1&&i===list.length-1?'disabled':'')+'>'+['↑','↓','×'][j]+'</button>').join('')+'</div>').join('')+
      '<div class="chips">'+homeKeys.filter(k=>TM[k]&&areaFor(k)&&!list.includes(k)).map(k=>'<button class="chip" data-act="au-add" data-id="'+k+'">+ '+esc(TM[k].name)+'</button>').join('')+'</div>'+
      '<h2>Night mode starts</h2><div class="chips">'+[18,19,20,21,22,23].map(n=>'<button class="chip '+((S.nightHour??20)===n?'on':'')+'" data-act="au-hour" data-id="'+n+'">'+clockMin(n*60)+'</button>').join('')+'</div><button class="btn" data-act="au-close">Done</button>';
  }
  function dayDelta(k,d) {
    const prev=SC.addDays(d,-1), a=TM[k].get(d), b=TM[k].get(prev);
    if (DAYK.includes(k)||!Number.isFinite(a)||!Number.isFinite(b)||srcOf(k,d)!==srcOf(k,prev)) return '';
    const diff=a-b, m=TM[k];
    return (diff?(diff>0?'+':'−')+(m.diff?m.diff(diff):withUnit(m.fmt(Math.abs(diff)),unitOf(k))):'Same')+' vs yesterday';
  }
  function homeBoard(d, tl) {
    return '<div class="between au-head"><h2>Pinned</h2><button class="chip" data-act="au-edit">Edit</button></div>'+
      '<div class="au-pins">'+homePins().map(k=>{
        // 0.85.1: every reading of the week is drawn; ones from another source than today's are fainter (as on Trends),
        // so a new ring does not shrink the line to its last few days.
        const m=TM[k], value=k==='activeCal'?calNow(S.days[d]||{},d):m.get(d), src=srcOf(k,d), pts=tstat(k,spanDays(d,7)).pts.map(p=>Object.assign({},p,{oth:srcOf(k,p.d)!==src}));
        return '<button class="glass au-pin" data-act="vopen" data-id="'+areaFor(k)[0]+':'+k+'"><span>'+esc(m.name)+'<b>'+
          (Number.isFinite(value)?esc(withUnit(m.fmt(value),unitOf(k))):'Awaiting data')+'</b><small>'+esc(dayDelta(k,d))+'</small></span>'+
          (pts.length>1?pinChart(pts,areaFor(k)[3],7):CHEV)+'</button>';
      }).join('')+'</div>'+(tl?'<button class="btn ghost" data-act="au-time">'+ic('clock')+'Daily timeline</button>':'');
  }
  function evening(d) {
    if (sky()!=='night'||S.sample) return '';
    const tasks=HB.habitsFor(S,d).filter(x=>countsToday(x)&&x.h.tod==='evening');
    const t=HB.todosFor(S,SC.addDays(d,1)).today.slice().sort((a,b)=>(a.time>=0?a.time:1440)-(b.time>=0?b.time:1440))[0];
    if(S.quizDone?.evening===d) return '<div class="au-goodnight">Good night'+(tasks.length?' · '+tasks.filter(x=>x.done).length+' of '+tasks.length+' evening habits complete':'')+'</div><button class="chip" data-act="qstart" data-id="evening">Edit evening review</button>';
    return (tasks.length?'<h2>Before bed</h2><div class="glass card hlist au-bed">'+tasks.map(x=>habitRow(x,d)).join('')+'</div>':'')+
      (t?'<h2>Tomorrow</h2><div class="glass card">'+(t.time>=0?clockMin(t.time)+' · ':'')+esc(t.name)+'</div>':'');
  }
  function timeline() {
    const d=timelineDate, night=S.days[d], wake=BD.clockMin(night?.bedEnd);
    const list=LS.forDay(S,d).filter(e=>LS.TYPES[e.type]&&!isBath(e)&&!SX.isSexual(e)&&!CR.isCare(e)&&e.type!=='cycle'&&e.type!=='glp')
      .map(e=>({...entryShown(e,false),at:e.at,icon:({workout:'walk',cardio:'walk',food:'food',habit:'check',todo:'check',water:'drop',dailyTag:'tag'})[e.type]||'clock'}));
    if(night?.total>0) list.push({name:'Sleep',detail:nightText(night),icon:'moon',at:wake==null?'':d+'T'+hm2(wake%1440)});
    list.sort((a,b)=>a.at.localeCompare(b.at));
    return panelHead('Daily timeline')+'<div class="between"><button class="chip" data-act="au-prev" aria-label="Previous day">←</button>'+nice(d,true)+
      '<button class="chip" data-act="au-next" aria-label="Next day" '+(d>=today()?'disabled':'')+'>→</button></div>'+
      '<div class="au-track">'+list.map(e=>'<div><time>'+(e.at?clock(e.at.slice(11,16)):'')+'</time><i>'+ic(SVG[e.icon]?e.icon:'clock')+'</i><span><b>'+esc(e.name)+'</b><small>'+esc(e.detail)+'</small></span></div>').join('')+'</div>'+
      (list.length?'':'<p>No timeline entries for this day.</p>')+'<button class="btn" data-act="au-log">'+ic('plus')+'Add event</button>';
  }
  function discoveries() {
    const sleep=discoveryMetric==='sleep', end=SC.addDays(today(),-1);
    const rows=IN.compare(S,{sleep:d=>S.days[d]?.total>0&&!S.days[d].sleepEstimated?S.days[d].total/60:null,hrv:d=>TM.hrv.get(d)},end,discoveryDays)
      .filter(q=>q.id.startsWith(sleep?'tagSleep:':'tagHrv:')).sort((a,b)=>Number(!!a.suppressed)-Number(!!b.suppressed)||b.used-a.used);
    const fmt=v=>sleep?SC.hm(v*60):Math.round(v)+' ms';
    return panelHead('Discoveries')+'<div class="seg">'+['sleep','hrv'].map(k=>'<button class="'+(discoveryMetric===k?'on':'')+'" data-act="au-metric" data-id="'+k+'">'+(k==='sleep'?'Time asleep':'Overnight HRV')+'</button>').join('')+'</div>'+
      '<div class="chips">'+[30,60,90].map(n=>'<button class="chip '+(discoveryDays===n?'on':'')+'" data-act="au-period" data-id="'+n+'">'+n+' days</button>').join('')+'</div>'+
      '<p class="small muted">Each tag is compared with the night that followed. A difference is a hint, not proof of cause.</p>'+
      (rows.length?rows.map(q=>{
        const title=q.question.slice(0,q.question.lastIndexOf(':'));
        const high=Math.max(1,...q.groups.map(g=>g.mean));
        return '<section class="glass card au-result"><h2>'+esc(title)+'</h2>'+
          (q.suppressed?'<p>Need '+IN.MIN_N+' measured nights on each side.</p>':'<strong>'+(q.diff>0?'+':q.diff<0?'−':'')+fmt(Math.abs(q.diff))+(sleep?' sleep':' HRV')+'</strong>')+
          q.groups.map(g=>'<div class="between">'+g.label+' · '+g.n+(g.n===1?' night':' nights')+'<b>'+(q.suppressed?Math.max(0,IN.MIN_N-g.n)+' needed':fmt(g.mean))+'</b></div>'+
            '<div class="bar wide"><i style="width:'+100*Math.min(1,q.suppressed?g.n/IN.MIN_N:g.mean/high)+'%"></i></div>').join('')+
          '<details class="more"><summary>How this was counted</summary>'+nice(q.period.from,true)+' – '+nice(end,true)+' · '+q.used+(q.used===1?' night':' nights')+', including '+q.assumed+' from tag defaults. Days with no answer and no default are left out.</details></section>';
      }).join(''):'<p>Nothing to compare yet. Log a tag on some days, such as alcohol, a late meal or a sauna, and Lumen will compare the nights that follow with the nights that don’t.</p>')+
      '<button class="btn ghost" data-act="au-tags">Manage tags</button>';
  }
  function sessions(d) {
    return LS.forDay(S,d).filter(e=>['cardio','workout','strength'].includes(e.type));
  }
  function movementHero(d,r,score) {
    const goal=OP.plan(S,d), cal=calNow(r,d), list=sessions(d), km=list.reduce((a,e)=>a+(e.km||0),0);
    const target=goal.mode!=='rest'&&goal.cal>0?goal.cal:null;
    return '<div class="au-gauge" style="--fill:'+(target&&cal>0?Math.min(100,cal*100/target):0)+'%"><b>'+(Number.isFinite(cal)?num(cal):'–')+'</b>'+
      (target?'/ '+num(target):'')+' kcal today</div>'+(r.steps==null&&noSteps()&&!km?'':'<div class="between">'+[r.steps==null?(noSteps()?'':'Steps pending'):num(r.steps)+' steps',
      km?toShow({unit:'km'},km)+' '+shown({unit:'km'})+' logged':''].filter(Boolean).join(' · ')+'</div>')+
      line('Movement score · last 24 hours',score==null?'Waiting for readings':score+' · includes yesterday’s weighted activity')+
      list.map(e=>line(e.activity||e.exercise||e.name,e.min?e.min+' min':'Logged')).join('')+
      '<button class="btn ghost" data-act="au-week">Workout recap</button>';
  }
  function recap() {
    const end=SC.addDays(LB.lastSunday(today()),-7*recapPage), dates=spanDays(end,56);
    const mins=new Map(), best=new Map(), records=new Map();
    for(const e of LS.ofType(S,'workout').concat(LS.ofType(S,'cardio'))) {
      if(e.day>end||!(e.min>0)) continue;
      mins.set(e.day,(mins.get(e.day)||0)+e.min);
      const name=e.activity||e.name, dest=e.day<dates[49]?best:records;
      dest.set(name,Math.max(dest.get(name)||0,e.min));
    }
    const values=dates.map(d=>mins.get(d)||0), week=values.slice(-7), peak=Math.max(1,...week);
    const sum=a=>a.reduce((x,y)=>x+y,0), total=sum(week), prev=sum(values.slice(-14,-7));
    return panelHead('Workout recap')+'<div class="between"><button class="chip" data-act="au-older" aria-label="Previous week">←</button>'+nice(dates[49],true)+' – '+nice(end,true)+
      '<button class="chip" data-act="au-newer" aria-label="Next week" '+(!recapPage?'disabled':'')+'>→</button></div>'+
      '<div class="glass card au-result"><strong>'+total+' min</strong> of cardio and workouts logged'+
      '<div class="au-bars">'+week.map((v,i)=>'<span'+(v?'':' class="none"')+'>'+(v||'')+'<i style="height:'+(v?75*v/peak:2)+'px"></i>'+'MTWTFSS'[i]+'</span>').join('')+'</div>'+
      (prev&&total?(total===prev?'The same as the week before':Math.abs(total-prev)+' min '+(total>prev?'more':'less')+' than the week before'):'Log timed workouts in both weeks to compare.')+
      [...records].filter(([name,v])=>best.has(name)&&v>best.get(name)).map(([name,v])=>line('Personal best · '+name,v+' min')).join('')+'</div>'+
      zonesCard(end,7)+'<div class="glass card"><h2>Activity history</h2><p class="small muted">The last 8 weeks. Each column is a week, the newest on the right. Each row is a day, Monday at the top. Brighter means more minutes.</p>'+
      '<div class="au-map">'+values.map((v,i)=>'<i aria-label="'+nice(dates[i],true)+' '+v+' min" style="opacity:'+(v ? .3+.7*v/Math.max(...values) : .09)+'"></i>').join('')+'</div></div>';
  }
  function quickPanel() {
    return '<section class="glass card au-quick">'+panelHead('Quick log')+pinStrip()+
      '<div class="au-options">'+[['food','food','Food'],['move','walk','Move'],['tag','flag','Tags'],['supp','pill','Meds']].map(([key,icon,title])=>
        '<button data-act="'+(key==='tag'?'ltag':'fopen')+'" data-id="'+(key==='tag'?'':key)+'">'+ic(icon)+title+'</button>').join('')+
      '</div><button class="btn ghost" data-act="au-browse">Browse all</button></section>';
  }
  function showPanel() {
    return ({edit:homeEditor,time:timeline,discover:discoveries,week:recap,quick:quickPanel,jump:jumpPanel})[panel]();
  }
  /* 0.73: one search from every tab. It finds things to log (the same rows as Log's own search), any screen or
     reading, and any Settings page. Picking a result goes where its usual row goes; the search itself keeps nothing. */
  let jumpQ='', jumpHits=[];
  function findBtn() { return '<button class="iconbtn find" data-act="au-jump" aria-label="Search Lumen">'+ic('search')+'</button>'; }
  function jumpPlaces() {
    const P=[], add=(g,t,sub,icon,tone,keys,run)=>P.push({g,t,sub,icon,tone,keys:keys||'',run});
    const score=k=>()=>{ go('today'); ringSel=k; sheet='score'; sheetIn=true; render(); };
    const trend=(a,id)=>()=>{ go('trends'); trendAct(a,id); };
    if (dayList().length) {
      add('Go to','Sleep score','Last night, on Today','moon','violet','night',score('sleep'));
      add('Go to','Readiness score','On Today','ringi','teal','recovery ready',score('readiness'));
      add('Go to','Movement score','On Today','walk','peri','activity active calories steps',score('activity'));
      add('Go to','Daily timeline','Your day, hour by hour','clock','aqua','day hours',()=>{ go('today'); auroraAction('time'); });
      add('Go to','Sleep this week','Last 7 days','moon','peri','trend',trend('vweek','total'));
      add('Go to','Recovery this week','HRV and resting heart rate','heart','teal','trend hrv pulse heart',trend('vweek','hrv'));
      add('Go to','Movement this week','Active calories','flame','peri','trend activity',trend('vweek','activeCal'));
      add('Go to','Discoveries','How your nights compare after each tag','spark','teal','patterns tags sleep hrv',()=>{ go('trends'); auroraAction('discover'); });
      add('Go to','Workout recap','Minutes each week and heart rate zones','walk','peri','week weekly zones workout',()=>{ go('trends'); auroraAction('week'); });
    }
    if (!S.sample) add('Go to','This week','Your one focus and the plan','flag','aqua','roadmap focus plan goal',()=>{ go('today'); metAct('mopen','roadmap'); });
    add('Go to','Habits','Today\'s habits','check','aqua','habit routine',()=>{ habSeg='habits'; go('habits'); });
    add('Go to','To-dos','Open tasks','check','peri','todo task list',()=>{ habSeg='todos'; go('habits'); });
    add('Go to','Targets','On Trends','flag','teal','goals',trend('vtab','targets'));
    add('Go to','Patterns','On Trends','spark','violet','correlations',trend('vtab','patterns'));
    add('Go to','All metrics','Pinned readings and charts','pulse','teal','charts readings',trend('vtab','metrics'));
    AREAS.filter(A=>A[0]!=='gut' && A[0]!=='sexual').forEach(A=>areaKeys(A).forEach(k=>{ if (TM[k]) add('Go to',TM[k].name,A[1]+' chart',A[2],A[3],TM[k].say||'',trend('vopen',A[0]+':'+k)); }));
    Object.keys(SETPAGES).forEach(k=>add('Settings',SETPAGES[k],'Settings','grid','peri','setting settings '+(SET_SYN[k]||''),()=>toSettings(k)));
    return P;
  }
  function jumpList() {
    const q=jumpQ.trim().toLowerCase(); jumpHits=[];
    if (!q) return '<p class="hint jump-hint">Find something to log, any screen or reading, or a setting. Try sleep, coffee or ring.</p>';
    let log=S.sample ? '' : eventOptions(today(),q);
    if (/No matching events/.test(log)) log='';
    log=log.replace('<div class="kicker">Browse</div>','<div class="kicker">Log</div>');
    const rank=p=>{ const t=p.t.toLowerCase(); return t.startsWith(q) ? 0 : t.includes(q) ? 1 : (p.keys+' '+p.sub).toLowerCase().includes(q) ? 2 : 9; };
    const hits=jumpPlaces().map(p=>({p,r:rank(p)})).filter(x=>x.r<9).sort((a,b)=>a.r-b.r).map(x=>x.p);
    const row=p=>{ jumpHits.push(p); return '<button class="simple-row" data-act="au-go" data-id="'+(jumpHits.length-1)+'">'+badge(p.icon,p.tone,true)+
      '<span><b>'+esc(p.t)+'</b><small>'+esc(p.sub)+'</small></span>'+CHEV+'</button>'; };
    const group=(g,n)=>{ const L=hits.filter(p=>p.g===g).slice(0,n); return L.length ? '<div class="kicker">'+g+'</div>'+L.map(row).join('') : ''; };
    const h=(log ? '<div class="jump-log">'+log+'</div>' : '')+group('Go to',7)+group('Settings',5);
    return h || '<p class="muted">Nothing called "'+esc(jumpQ.trim())+'". Try a shorter word.</p>';
  }
  function jumpPanel() {
    return '<div class="jump-top"><label class="logsearch jump-field">'+ic('search')+'<input id="jq" type="search" autocomplete="off" enterkeyhint="search" placeholder="Search Lumen" aria-label="Search Lumen" value="'+esc(jumpQ)+'"></label>'+
      '<button class="linkbtn" data-act="au-close">Cancel</button></div><div class="glass card jump-list" id="jlist">'+jumpList()+'</div>';
  }
  function sortHome(from,to) {
    const list=homePins();
    if(from<0||from>=list.length||to<0||to>=list.length) return;
    list.splice(to,0,list.splice(from,1)[0]); S.homePins=list; save(); haptic(); render();
  }
  function auroraAction(a,id) {
    const list=homePins();
    switch(a) {
      case 'close': panel=''; break;
      case 'edit': panel='edit'; break;
      case 'jump': jumpQ=''; panel='jump'; sheet=null; haptic(); render(true); document.getElementById('jq')?.focus?.(); return;
      case 'go': { const p=jumpHits[+id]; panel=''; jumpHits=[]; haptic(); if (p) p.run(); else render(true); return; }
      case 'hour': S.nightHour=+id; save(); break;
      case 'remove': list.splice(+id,1); S.homePins=list; save(); break;
      case 'add': if(homeKeys.includes(id)) { S.homePins=list.concat(id); save(); } break;
      case 'up': return sortHome(+id,+id-1);
      case 'down': return sortHome(+id,+id+1);
      case 'time': timelineDate=cur||today(); panel='time'; break;
      case 'prev': timelineDate=SC.addDays(timelineDate,-1); break;
      case 'next': if(timelineDate<today()) timelineDate=SC.addDays(timelineDate,1); break;
      case 'log': return openLogDay(timelineDate);
      case 'browse': return openLogDay(today());
      case 'discover': panel='discover'; break;
      case 'metric': discoveryMetric=id; break;
      case 'period': discoveryDays=+id; break;
      case 'tags': openLogDay(today()); return logAct('ltag','');
      case 'week': recapPage=0; panel='week'; break;
      case 'older': recapPage++; break;
      case 'newer': recapPage=Math.max(0,recapPage-1); break;
    }
    sheet=null; haptic(); render(!['add','remove','hour'].includes(a));
  }
  const dock=document.getElementById('tabs');
  // Some WebViews never send a context menu for a button.
  let longLog=false, holdTimer;
  function openQuickLog() {
    clearTimeout(holdTimer);
    if(blocked||overlay()||panel==='quick') return;
    longLog=true;
    openLogDay(today()); panel='quick'; render(true);
  }
  dock.addEventListener('pointerdown',e=>{
    longLog=false;
    if(e.target.closest('[data-tab="log"]')) holdTimer=setTimeout(openQuickLog,480);
  });
  for(const event of ['pointercancel','pointerup','pointerleave'])
    dock.addEventListener(event,()=>clearTimeout(holdTimer));
  dock.addEventListener('contextmenu',e=>{
    if(!e.target.closest('[data-tab="log"]')) return;
    e.preventDefault(); openQuickLog();
  });
  let swipeX, swipeY;
  $view.addEventListener('touchstart',e=>{swipeY=e.touches[0].clientY; swipeX=panel==='week'?e.touches[0].clientX:null;});
  $view.addEventListener('touchend',e=>{
    if(panel!=='week'||swipeX==null) return;
    const dx=e.changedTouches[0].clientX-swipeX;
    if(Math.abs(dx)>85 && Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-swipeY)) auroraAction(dx>0?'older':'newer');
    swipeX=null;
  });
  function viewToday(days) {
    if (met) return viewMetric();
    roadmap(); // first, so the day's targets are this week's before anything is measured against them
    var has = !!S.days[cur], r = S.days[cur] || {}, isToday = cur === today(), sc = isToday ? liveScores(cur) : scores(cur), i = days.indexOf(cur);
    var t = new Date(cur + 'T12:00:00Z');
    var greet = sky()==='dawn'?'Good Morning':sky()==='night'?'Good Evening':new Date().getHours()<12?'Good Morning':'Good Afternoon';
    var h = consoleHead(esc(dateKick(cur)), isToday ? greet : cur === SC.addDays(today(), -1) ? 'Yesterday' : WD[t.getUTCDay()], samplePill());
    if (isToday) logDay = logDay || today();

    // 0.79: crisis support comes before anything else on the page, for the rest of the day it was shown on.
    if (isToday) h += supportCard();
    // Use the actual activity score, including missing and rest states.
    // Sleep, Readiness, Movement: the order Everett asked for (Dec 16), the same order as the ring's own app.
    // 0.85 Skyglass, layout A (Ev's pick, Dec 19): Readiness leads in one glass card with its note beside the ring;
    // Sleep and Movement sit under it as two tiles, each with one line of text. The note is no longer a row of its own.
    var notes = sc.readiness.notes.concat(sc.sleep.notes).filter(function (n, j, a) { return a.indexOf(n) === j; }), stale = staleNote(cur, r, isToday);
    h += skHero(cur, r, sc, isToday, notes) + stale + (isToday && cycleOn() ? cycleTodayCard() : '') + '<div class="sk-tiles">' + skTile('sleep', cur, r, sc, isToday) + skTile('activity', cur, r, sc, isToday) + '</div>';
    if (!isToday) h += moveConsole(cur, false);
    if (isToday) h += statinCard() + foodNextCard() + todayNext() + evening(cur) + tagTimerCard() + syncFoot(true) + homeBoard(cur);
    var rows = '';
    // Today's lower half is one short list, in the same rows as Health. Each row is the only way to its page.
    // Last night's numbers open from the Sleep score; Last week lives on Health.
    if (has && !isToday) { var ln = lastNightLine(cur); if (ln) rows += moreLine('mopen', 'all', 'pulse', 'teal', 'That night\'s numbers', ln); }
    if (isToday) {
      // 0.73: the timeline is a place to go, so it sits with the other places instead of as a button of its own.
      rows += moreLine('au-time', '', 'clock', 'aqua', 'Daily timeline', 'Your day, hour by hour');
      // 0.87: the cycle has its own card under Readiness (Today B); the GLP-1 log keeps a row here.
      if (glpOn()) rows += moreLine('flow', 'glp', 'pill', 'violet', GL.settings(S).name, glpLine());
      if (QZ.setupDone(S) || bedNow().from !== 'setup') { var bn = bedNow(); rows += moreLine('mopen', 'tonight', 'moon', 'violet', 'Tonight', cbWindow() ? 'Sleep window ' + shortClock(cbWindow().start) + '–' + clockMin(cbWindow().end) : 'Ideal bedtime ' + clockMin(bn.start).replace(/ [AP]M$/, '') + '–' + clockMin(bn.end)); }
      var stl = stressLine(cur); if (stl) rows += moreLine('mopen', 'stressMin', 'pulse', 'violet', 'Stress and recovery', stl);
      var dbt = SC.debt(S.days, cur, sleepNeedH(cur)); if (dbt && dbt.min >= DEBT_SAY) rows += moreLine('mopen', 'debt', 'moon', 'peri', 'Sleep debt', SC.hm(dbt.min * 60) + ' short over two weeks · an earlier night or a nap pays it back');
      // A review put off with Later keeps one quiet way back while its draft waits.
      if (!S.sample && reviewDrafts[HB.today(S)] && nextShown?.key !== 'qstart:evening' && S.quizDone?.evening !== HB.today(S)) rows += moreLine('qstart', 'evening', 'moon', 'violet', 'Evening review', 'Resume where you left off');
      rows += weekLine();
    } else {
      var es = LS.forDay(S, cur).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo' && e.type !== 'cycle' && e.type !== 'glp' && !isBath(e) && !SX.isSexual(e) && !CR.isCare(e); }), ls = LS.summary(S, cur);
      rows += moreLine('tolog', '', 'pen', 'peri', 'Log for this day',
        es.length ? es.length + (es.length === 1 ? ' entry' : ' entries') + (ls.kcal !== null ? ' · ' + fmtNum(Math.round(ls.kcal)) + ' kcal logged' : '') : 'Nothing logged yet');
    }
    const details = (rows ? '<div class="glass card lines' + (isToday ? ' today-list' : '') + '">' + rows + '</div>' : '') + dayNav(days, i, isToday);
    if (isToday) h += movesCard() + details;
    else h += '<button class="btn ghost" data-act="au-time">Daily timeline</button>'+details;
    if (sheet) h += sheetHtml(r, sc, isToday);
    return h;
  }
  function sheetHtml(r, sc, isToday) {
    var names = { readiness: 'Readiness', sleep: 'Sleep', activity: 'Movement' }, h = '', head = '', trend = null;
    if (sheet === 'score') {
      if(ringSel==='sleep' && isToday && r.total) h+= '<p class="aq">'+esc(dayDelta('total',cur))+'</p>';
      var sel = sc[ringSel], s = sel.score, maker = { readiness: r.makerReadiness, sleep: r.makerSleep, activity: r.makerActivity }[ringSel];
      var extra = ringSel === 'sleep' && r.total !== undefined ? nightText(r) : ringSel === 'activity' && r.steps !== undefined ? fmtNum(Math.round(r.steps)) + ' steps' : '';
      head = '<span class="ring mini flat">' + dial(s, false) + '</span><span class="k"><b>' + names[ringSel] + '</b><i>' + esc([SC.band(s) || 'No data', extra].filter(Boolean).join(' · ')) + '</i></span>';
      // A night without stages gets the full explanation in the box below, so the score's short form of it is not said twice.
      (ringSel === 'readiness' ? dayNotes(sc) : ringSel === 'sleep' && r.stagesMissing ? sel.notes.filter(function (n) { return !/^Estimated from the ring's heart readings/.test(n); }) : sel.notes).slice(0, 4).forEach(function (n) { h += '<div class="note">' + esc(n) + '</div>'; });
      if(ringSel==='activity' && isToday) h+='<button class="btn ghost" data-act="bsheet" data-id="move">Movement and workouts</button>';
      if (ringSel === 'activity' && s === null && !sel.notes.length)
        h += '<div class="note">Movement needs both steps and active calories. Check sync for new readings.</div>';
      if (ringSel==='sleep' && r.unclassified) h+=line('Unclassified sleep',SC.hm(r.unclassified));
      if (ringSel === 'sleep' && r.stagesMissing) h += '<div class="note">The ring sent ' + (r.windowEstimated ? 'no sleep window or stages for this night, so the window is taken from its overnight heart readings' : 'the time in bed for this night but no sleep stages') + '. ' + (r.sleepFrom === 'heart' ? 'Time asleep is worked out from when the ring recorded sleeping heart readings and no movement.' : r.sleepFrom === 'motion' ? 'It sent too few overnight heart readings, so time asleep is worked out from the minutes you lay still.' : 'It sent too few overnight heart readings or movement readings to tell sleep from time in bed.') + ' Heart rate, HRV and temperature are measured.</div>';
      if (ringSel === 'sleep' && r.ringSent && r.ringSent.heart <= 3 && !r.ringSent.stages && r.sleepEstimated) h += '<div class="note">The ring sent almost no readings from this night (' + r.ringSent.heart + ' heart ' + (r.ringSent.heart === 1 ? 'block' : 'blocks') + '), so Lumen can\'t score it. Was the ring on and charged? If it was, share the ring log from Settings › Ring so the cause can be found.</div>';
      // 0.67: what the ring actually sent for this night, so a blank or rough score can be traced.
      if (ringSel === 'sleep' && r.ringSent) h += line('From the ring', (r.ringSent.window === 'ring' ? 'Sleep window' : 'No sleep window (taken from readings)') + ' · ' + r.ringSent.heart + ' heart blocks · ' + r.ringSent.samples + ' sleep samples · ' + (r.ringSent.stages ? 'stages' : 'no stages'));
      // 0.78: the goal and where the night came from are two lines, in words ("export" and "unknown samples" told nobody anything).
      if (ringSel==='sleep' && r.total) h+=line('Sleep goal',SC.hm(OP.plan(S,cur).sleep*3600)+(S.roadmap && S.roadmap.on && S.roadmap.daily && S.roadmap.daily.sleep && S.roadmap.start<=cur ? ' · this week\'s step on your roadmap' : ''))+line('Measured by',cap(srcName(r.sleepSource||r.src||'legacy')));
      if (ringSel==='readiness' && (r.hrv>0 || r.hrAvg>0 || r.hrLow>0)) h+=line('Heart readings',[r.hrv>0 ? 'HRV from '+readFrom(r.hrvSource||r.src,r.hrvCount) : 'No HRV for this night',r.hrAvg>0 || r.hrLow>0 ? 'Heart rate from '+readFrom(r.hrSource||r.src,r.hrCount) : 'No heart rate for this night'].join('. ')+'.');
      if (ringSel === 'sleep' && r.total !== undefined && (r.deep !== undefined || r.rem !== undefined)) {
        var awake = r.timeInBed !== undefined ? Math.max(0, r.timeInBed - r.total) : 0;
        var light = r.light !== undefined ? r.light : Math.max(0, r.total - (r.deep || 0) - (r.rem || 0));
        var st = [['Deep', r.deep || 0, 'var(--s-deep)'], ['REM', r.rem || 0, 'var(--s-rem)'], ['Light', light, 'var(--s-light)'], ['Awake', awake, 'var(--s-awake)']];
        h += '<div class="stages" role="img" aria-label="Sleep stages">' + st.map(function (x) { return x[1] > 0 ? '<i style="flex:' + Math.round(x[1] / 60) + ';background:' + x[2] + '"></i>' : ''; }).join('') + '</div>' +
          '<div class="stagekey">' + st.map(function (x) { return '<div><b style="color:' + x[2] + '">' + SC.hm(x[1]) + '</b><span>' + x[0] + '</span></div>'; }).join('') + '</div>';
      }
      h += '<div class="parts">';
      sel.parts.forEach(function (p) {
        if (ringSel === 'activity' && p.k === 'Steps' && p.score === null && noSteps()) return;
        var w = p.score === null ? 0 : Math.round(p.score);
        h += '<div class="row"><span class="k">' + esc(p.k) + '</span><span class="v">' + esc(p.v) + '</span><span class="bar' + (p.score !== null && p.score < 60 ? ' low' : '') + '"><i style="width:' + w + '%"></i></span></div>';
      });
      h += '</div>';
      if (maker !== undefined && maker !== null) h += '<div class="makerscore">The ring maker\'s own score for this day: ' + esc(Math.round(maker)) + '</div>';
      if (ringSel === 'sleep' && r.total > 0) h += '<div class="lines sheet-more">' + moreLine('mopen', 'all', 'pulse', 'teal', isToday ? 'Last night\'s numbers' : 'That night\'s numbers', lastNightLine(cur) || 'Every number from the night, and what came before bed') + '</div>';
      trend = ringSel === 'readiness' ? ['recovery', 'readiness', 'Readiness trends'] : ringSel === 'sleep' ? ['sleep', 'sleep', 'Sleep trends'] : ['activity', noSteps() ? 'activeCal' : 'steps', 'Movement trends'];
    } else if (sheet === 'body') {
      head = badge('pulse', 'teal') + '<span class="k"><b>Body signals</b><i>' + (isToday ? 'Last night' : 'That night') + ', against your last two weeks</i></span>';
      h += '<div class="stats">' + vitals(r, cur).map(function (v) { return '<div class="stat well"><div class="l">' + esc(v[0]) + '</div><div class="n">' + esc(v[1]) + (v[2] ? ' <small>' + esc(v[2]) + '</small>' : '') + '</div><div class="d ' + v[3][1] + '">' + esc(v[3][0]) + '</div></div>'; }).join('') + '</div>';
      trend = ['recovery', 'hrv', 'Recovery trends'];
    } else if (sheet === 'floor') {
      var fs = floorState();
      if (!fs) return '';
      head = badge('check', 'aqua') + '<span class="k"><b>' + (fs.gear === 'mvd' ? 'Minimum viable day' : 'Daily floor') + '</b><i>' + (fs.left.length ? fs.left.length + ' of ' + fs.F.length + ' left' : 'Floor done. That\'s a win.') + '</i></span>';
      h += '<div class="floor">' + fs.F.map(function (x) { return '<button class="chip' + (x.done ? ' on' : '') + '" data-act="qfloor" data-id="' + x.k + '">' + esc(x.label) + '</button>'; }).join('') + '</div>' +
        '<p class="small muted" style="margin-top:12px">Tap one to do it now.</p>';
    } else if (sheet === 'train') {
      head = badge('lift', 'violet') + '<span class="k"><b>Next session</b><i>One suggestion for each exercise you did lately</i></span>';
      h += trainingCard() + '<button class="btn" data-act="bquick" data-id="move">Start a workout</button>';
    } else if (sheet === 'move') {
      var g0 = OP.plan(S, today());
      head = badge('walk', 'violet') + '<span class="k"><b>Movement</b><i>' + esc(MODES[g0.mode][0] + (g0.mode === 'focus' ? ' day' : '') + (S.roadmap && S.roadmap.on ? ' · targets from this week of your roadmap' : ' · targets from your goals')) + '</i></span>';
      h += movementHero(today(),S.days[today()]||{},liveScores(today()).activity.score)+moveDetail();
      trend = ['activity', noSteps() ? 'activeCal' : 'steps', 'Movement trends'];
    } else if (sheet === 'mode') {
      var md = dayMode();
      head = badge(MODES[md][2], 'teal') + '<span class="k"><b>How hard today?</b><i>' + esc(modeHint() || 'Pick the day you are going for. You can change it any time.') + '</i></span>';
      h += ['push', 'focus', 'mvd', 'rest'].map(function (k) { return '<button class="line modeopt' + (k === md ? ' on' : '') + '" data-act="mmode" data-id="' + k + '">' + badge(MODES[k][2], k === 'push' ? 'rose' : k === 'mvd' ? 'aqua' : k === 'rest' ? 'peri' : 'teal', true) + '<span class="k"><b>' + esc(MODES[k][0]) + '</b><i>' + esc(MODES[k][1]) + '</i></span>' + (k === md ? '<span class="tick on">' + ic('check') + '</span>' : '') + '</button>'; }).join('');
    } else return '';
    if (trend) h += '<div class="row2"><button class="btn ghost" data-act="vopen" data-id="' + trend[0] + ':' + trend[1] + '">' + trend[2] + '</button></div>';
    return '<div class="sheetwrap"><button class="dim" data-act="bclose" aria-label="Close"></button><div class="sheet" role="dialog"><div class="grab"></div>' +
      '<div class="shead">' + head + '<button class="sk-close" data-act="bclose">Close</button></div>' + h + '</div></div>';
  }
  function briefAct(a, id) {
    if (/^bdue/.test(a)) return dueAct(a, id);
    if (a === 'bsheet') { sheet = id; sheetIn = true; haptic(); render(); return true; }
    if (a === 'bclose') { sheet = null; render(); return true; }
    if (a === 'bquick') {
      sheet = null;
      if (id === 'breathe') return qAct('qbreathe', 'slow');
      logDay = today(); logType = logEdit = null; wHide = false; go('log');
      if (id === 'tag') return logAct('ltag');
      if (/^(water|caffeine|weight|note)$/.test(id)) return logAct('ladd', id);
      return flowAct('fopen', /^(food|checkin|supp|bath|care)$/.test(id) ? id : 'move');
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
    var h = '<div class="hdr"><h1><span class="sub">' + (S.sample ? 'Sample data · ' : '') + esc(R.name + (R.soFar ? ' so far' : '') + ' against ' + R.prevName) + '</span>' + esc(R.name) + ' look-back</h1>' + gearBtn() + '</div>';
    h += segRange();
    h += '<div class="row2 monnav"><button class="btn ghost" data-act="xmon" data-id="-1">' + esc(LB.name(LB.shift(mon, -1))) + '</button>' +
      (mon < t.slice(0, 7) ? '<button class="btn ghost" data-act="xmon" data-id="1">' + esc(LB.name(LB.shift(mon, 1))) + '</button>' : '') + '</div>';
    if (!R.rows.length) return h + '<div class="glass card"><p class="muted">Not enough data in ' + esc(R.name) + ' yet. Each number needs at least ' + LB.MIN_DAYS + ' days.</p></div>';
    h += '<div class="glass card"><h2>What changed</h2>' + (R.lines.length ? '<ul class="monlines">' + R.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '<p class="muted">Much like ' + esc(R.prevName) + '.</p>') +
      (R.best ? '<p class="small muted">Best night: ' + esc(nice(R.best.d, true)) + ', sleep score ' + Math.round(R.best.v) + '.</p>' : '') + '</div>';
    h += '<div class="glass card">';
    R.rows.forEach(function (r) {
      h += '<div class="row monrow"><span class="k">' + esc(r.label) + '<i class="mch">'+r.n+' recorded days</i>' + (r.change ? '<i class="mch ' + r.tone + '">' + esc(r.change) + '</i>' : '') + '</span><span class="v"><b>' + esc(r.now) + '</b>' +
        (r.before !== null ? '<i>' + esc(R.prevName.slice(0, 3)) + ' ' + esc(r.before) + '</i>' : '<i>' + esc(R.prevName.slice(0, 3)) + ' –</i>') + '</span></div>';
    });
    h += '</div><p class="small muted" style="margin:4px 4px 0">Ring data on ' + R.ringDays + ' of ' + R.days + ' days. Workouts and drinks are per week, so a short month compares fairly. Numbers only, not medical advice.</p>';
    return h;
  }
  /* ---------- Trends: a summary first, then one area, then one measure at a time ---------- */
  // tv: null (overview), { area, m } (one area, one measure charted) or { moves: true }. tvPick: the day picked on the chart.
  var tv = null, tvPick = null, tvFind = null, sumC = {}, habC = {};
  function sumOf(d) { return sumC[d] || (sumC[d] = LS.summary(S, d)); }
  function vo2On(d) {
    var mx = ZN.maxHr(S); if (!mx) return null;
    var rs = []; for (var i = 0; i < 14; i++) { var v = restHR(S.days[SC.addDays(d, -i)]); if (v != null) rs.push(v); }
    return AL.vo2Estimate(mx, rs);
  }
  function ringV(k, scale) { return function (d) { var r = S.days[d]; if (r && ['hrv','activeCal'].includes(k)) return SC.val(r,k); return r && r[k] !== undefined && r[k] !== null ? r[k] / (scale || 1) : null; }; }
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
      var L = HB.habitsFor(S, d, true).filter(function (x) { return x.began && x.scheduled && !x.excused && !x.skipped && !x.h.avoid; });
      return L.length ? 100 * L.filter(function (x) { return x.done; }).length / L.length : null;
    } catch (e) { return null; }
  }
  function hrs(v) { return SC.hm(v * 3600); }
  // Hours for a measure that is often under one (sleep debt): "45 min", then "1h 20m".
  function hrsShort(v) { return SC.span(v * 3600); }
  function minDiff(x) { return Math.round(Math.abs(x) * 60) + ' min'; }
  function rnd(v) { return String(Math.round(v)); }
  function thousands(v) { return fmtNum(Math.round(v)); }
  /* One measure: how to read a day (null when there is nothing), how to show it, which way is better (1 up, -1 down,
     0 neither), and when a change is too small to call. say: how it reads in a sentence; pl: it takes "are". */
  var TM = {
    total: { name: 'Time asleep', say: 'time asleep', unit: 'a night', get: ringV('total', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 10) / 10 + ' h'; }, better: 0, diff: minDiff, small: 0.08, bar: true, hi: 'Longest', lo: 'Shortest' },
    sleep: { name: 'Sleep score', say: 'sleep score', unit: 'score', get: function (d) { return S.days[d] ? scores(d).sleep.score : null; }, fmt: rnd, better: 1, pts: true, ptsUnit: ' points', small: 1.5 },
    deep: { name: 'Deep sleep', say: 'deep sleep', unit: 'a night', get: ringV('deep', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 60) + ' m'; }, better: 1, diff: minDiff, small: 0.05, bar: true, hi: 'Most', lo: 'Least' },
    rem: { name: 'REM sleep', say: 'REM sleep', unit: 'a night', get: ringV('rem', 3600), fmt: hrs, ax: function (v) { return Math.round(v * 60) + ' m'; }, better: 1, diff: minDiff, small: 0.05, bar: true, hi: 'Most', lo: 'Least' },
    bed: { name: 'Bedtime', say: 'bedtime', unit: 'usual', get: bedMins, fmt: clockMin, better: 0, median: true, diff: function (x) { return Math.round(Math.abs(x)) + ' min ' + (x > 0 ? 'later' : 'earlier'); }, small: 10, hi: 'Latest', lo: 'Earliest' },
    hrv: { name: 'HRV', say: 'HRV', unit: 'ms', tu: 'ms HRV', get: ringV('hrv'), fmt: rnd, better: 0, pts: true, ptsUnit: ' ms', small: 1.5, band: true },
    readiness: { name: 'Readiness', say: 'readiness', unit: 'score', get: function (d) { return S.days[d] ? scores(d).readiness.score : null; }, fmt: rnd, better: 1, pts: true, ptsUnit: ' points', small: 1.5 },
    hrLow: { name: 'Lowest heart rate', say: 'lowest heart rate', unit: 'bpm', get: function (d) { return S.days[d] ? SC.val(S.days[d], 'hrLow') : null; }, fmt: rnd, better: 0, pts: true, ptsUnit: ' bpm', small: 1, band: true },
    steps: { name: 'Steps', say: 'steps', pl: true, unit: 'a day', tu: 'steps', get: ringV('steps'), fmt: thousands, ax: function (v) { return v >= 1000 ? Math.round(v / 100) / 10 + 'k' : rnd(v); }, better: 0, bar: true, hi: 'Most', lo: 'Fewest' },
    activeCal: { name: 'Active calories', say: 'active calories', pl: true, unit: 'kcal a day', tu: 'kcal', get: ringV('activeCal'), fmt: thousands, better: 0, bar: true, hi: 'Most', lo: 'Fewest' },
    z2Min: { name: 'Zone 2 minutes', say: 'zone 2 minutes', pl: true, unit: 'min on days with heart rate in a workout', tu: 'min', get: function (d) { var z = ZN.day(S, d); return z ? Math.round(z[2]) : null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    z45Min: { name: 'Zone 4–5 minutes', say: 'hard minutes', pl: true, unit: 'min on days with heart rate in a workout', tu: 'min', get: function (d) { var z = ZN.day(S, d); return z ? Math.round(z[4] + z[5]) : null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    exMin: { name: 'Workout minutes', say: 'workout minutes', pl: true, unit: 'min on workout days', tu: 'min', get: function (d) { return sumOf(d).workoutMin || null; }, fmt: rnd, better: 0, bar: true, hi: 'Longest', lo: 'Shortest' },
    // Kept in °C, read in °F with US units (tempText above): the number, the axis and a change all follow.
    tempDev: { name: 'Temperature', say: 'temperature', get unit() { return tempUnit() + ' from usual'; }, get tu() { return tempUnit(); }, get: ringV('tempDev'), fmt: function (v) { return tempText(v); }, ax: function (v) { return tempText(v); }, axScale: function () { return tempShown(1); },
      chg: function (x) { return Math.abs(tempShown(x)).toFixed(1) + ' ' + tempUnit(); }, better: 0, pts: true, dec: 1, small: 0.15, zero: true, hi: 'Warmest', lo: 'Coolest' },
    // Overnight blood oxygen, read against what is usual at your home altitude (altitude.js).
    spo2: { name: 'Blood oxygen', say: 'blood oxygen', unit: '% overnight', tu: '%', get: ringV('spo2'), fmt: function (v) { return v.toFixed(1); }, better: 1, pts: true, dec: 1, ptsUnit: '%', small: 0.5, band: true, hi: 'Highest', lo: 'Lowest' },
    // Cardio fitness, estimated from max heart rate and the median resting heart rate of the 14 nights to that day.
    vo2est: { name: 'Cardio fitness', say: 'cardio fitness estimate', unit: 'mL/kg/min, estimate', tu: 'mL/kg/min', get: vo2On, fmt: function (v) { return v.toFixed(1); }, better: 1, pts: true, dec: 1, small: 0.5 },
    resp: { name: 'Breathing', say: 'breathing rate', unit: 'a minute', get: ringV('resp'), fmt: function (v) { return v.toFixed(1); }, better: 0, pts: true, dec: 1, small: 0.3, band: true },
    weight: { name: 'Weight', say: 'weight', unit: '', get: function (d) { return sumOf(d).weightKg; }, fmt: function (v) { return toShow({ unit: 'kg' }, v) + ' ' + LS.shownUnit('kg', S.units); }, ax: function (v) { return String(toShow({ unit: 'kg' }, v)); }, axScale: function () { return LS.toUS(1, S.units === 'us' ? 'kg' : ''); },
      chg: function (x) { return toShow({ unit: 'kg' }, x) + ' ' + LS.shownUnit('kg', S.units); }, better: 0, small: 0.3, pts: true, dec: 1 },
    habits: { name: 'Habits done', say: 'habits done', pl: true, unit: 'of those due', tu: 'done', get: habitPct, fmt: function (v) { return Math.round(v) + '%'; }, better: 1, pts: true, ptsUnit: ' points', small: 3, bar: true, hi: 'Best', lo: 'Lowest' },
    energy: { name: 'Energy', say: 'energy at check-in', unit: 'of 5', tu: 'of 5 energy', get: function (d) { return sumOf(d).energy; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 1, pts: true, dec: 1, small: 0.25 },
    stress: { name: 'Stress', say: 'stress at check-in', unit: 'of 5', get: function (d) { return sumOf(d).stress; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: -1, pts: true, dec: 1, small: 0.25 },
    kcal: { name: 'Calories', say: 'calories eaten', pl: true, unit: 'kcal recorded · partial logs included', tu: 'kcal', get: function (d) { return sumOf(d).foods ? sumOf(d).kcal : null; }, fmt: thousands, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    protein: { name: 'Protein', say: 'protein', unit: 'g recorded · partial logs included', tu: 'g protein', get: function (d) { return sumOf(d).foods && sumOf(d).protein !== null ? sumOf(d).protein : null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    // Kept in millilitres, read in fluid ounces: like weight, the axis gets its lines at round numbers of the unit shown.
    water: { name: 'Water', say: 'water', unit: '', get: function (d) { return sumOf(d).waterMl || null; }, fmt: function (v) { return toShow({ unit: 'ml' }, v) + ' ' + LS.shownUnit('ml', S.units); }, ax: function (v) { return String(toShow({ unit: 'ml' }, v)); }, axScale: function () { return LS.toUS(1, S.units === 'us' ? 'ml' : ''); }, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    caffeine: { name: 'Caffeine', say: 'caffeine', unit: 'mg on days with any', tu: 'mg', get: function (d) { return sumOf(d).caffeineMg || null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    stool: { name: 'Stool type', say: 'stool type', unit: '1 hard to 7 watery · 3 to 4 is typical', tu: 'stool type', get: function (d) { return bathOf(d).stool; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, pts: true, dec: 1, small: 0.3 },
    bm: { name: 'Bowel movements', say: 'bowel movements', pl: true, unit: 'on days with any logged', tu: 'logged', get: function (d) { return bathOf(d).bm; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    urine: { name: 'Urine color', say: 'urine color', unit: '1 almost clear to 8 dark amber', tu: 'shade', get: function (d) { return bathOf(d).urine; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: -1, pts: true, dec: 1, small: 0.3 },
    pee: { name: 'Urinations', say: 'urinations', pl: true, unit: 'on days with any logged', tu: 'logged', get: function (d) { return bathOf(d).pee; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    sexN: { name: 'Sexual activity', say: 'sexual activity', unit: 'times on days with any logged', tu: 'times', get: function (d) { return sexOf(d).acts; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    libido: { name: 'Libido', say: 'libido', unit: '1 very low to 5 very high', tu: 'of 5', get: function (d) { return sexOf(d).libido; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, pts: true, dec: 1, small: 0.25 },
    liftSets: { name: 'Lifting sets', say: 'lifting sets', pl: true, unit: 'sets on lifting days', tu: 'sets', get: function (d) { return liftOf(d).sets; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.5 },
    liftVol: { name: 'Lifting volume', say: 'lifting volume', unit: 'reps × load as logged, on lifting days', tu: 'volume', get: function (d) { return liftOf(d).vol; }, fmt: function (v) { return fmtNum(Math.round(toShow({ unit: 'kg' }, v))) + ' ' + LS.shownUnit('kg', S.units); }, ax: function (v) { return fmtNum(Math.round(toShow({ unit: 'kg' }, v))); }, axScale: function () { return LS.toUS(1, S.units === 'us' ? 'kg' : ''); }, better: 0, bar: true, hi: 'Most', lo: 'Least' },
    careOral: { name: 'Oral care', say: 'oral care', unit: 'sessions on days with any logged', tu: 'sessions', get: function (d) { return careOf(d).oral; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    careEye: { name: 'Eye care', say: 'eye care', unit: 'times on days with any logged', tu: 'times', get: function (d) { return careOf(d).eye; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    careSkin: { name: 'Skincare routines', say: 'skincare routines', pl: true, unit: 'on days with any logged', tu: 'routines', get: function (d) { return careOf(d).skin; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    careSym: { name: 'Symptoms', say: 'symptoms', pl: true, unit: 'logged on days with any', tu: 'logged', get: function (d) { return careOf(d).symptom; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.3 },
    careSev: { name: 'Strongest symptom', say: 'strongest symptom', unit: '1 mild to 3 strong, on days with any', tu: 'of 3', get: function (d) { return careOf(d).sev; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, pts: true, dec: 1, small: 0.2 },
    erect: { name: 'Morning erection', say: 'morning erection', unit: '0 none, 1 partial, 2 full', tu: 'of 2', get: function (d) { return sexOf(d).erection; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, pts: true, dec: 1, small: 0.15 }
  };
  // 0.25: resting heart rate (see restHR), the night's average and sleep efficiency.
  TM.rhr = { name: 'Resting heart rate', say: 'resting heart rate', unit: 'bpm', get: function (d) { return S.days[d] ? restHR(S.days[d]) : null; }, fmt: rnd, better: 0, pts: true, ptsUnit: ' bpm', small: 1, band: true };
  TM.hrAvg = { name: 'Night average heart rate', say: 'night average heart rate', unit: 'bpm', get: function (d) { return S.days[d] ? SC.signal(S.days[d], 'hrAvg') : null; }, fmt: rnd, better: 0, pts: true, ptsUnit: ' bpm', small: 1, band: true };
  TM.eff = { name: 'Sleep efficiency', say: 'sleep efficiency', unit: '%', get: function (d) { var r = S.days[d]; return r && r.efficiency > 0 && r.efficiency <= 100 ? r.efficiency : null; }, fmt: rnd, better: 1, pts: true, ptsUnit: ' points', small: 1.5 };
  // 0.51: naps, sleep debt and the recovery index; daytime stress, restorative time and resilience; breathing regularity.
  TM.sleep24 = { name: 'Sleep with naps', say: 'sleep with naps', unit: 'a day', get: function (d) { var v = SC.slept(S.days[d]); return v === null ? null : v / 60; }, fmt: hrs, ax: function (v) { return Math.round(v * 10) / 10 + ' h'; }, better: 0, diff: minDiff, small: 0.08, bar: true, hi: 'Longest', lo: 'Shortest' };
  TM.napMin = { name: 'Naps', say: 'naps', pl: true, unit: 'min on days with a nap', tu: 'min', get: function (d) { var r = S.days[d]; return r && r.napMin > 0 ? r.napMin : null; }, fmt: rnd, better: 0, bar: true, hi: 'Longest', lo: 'Shortest', small: 3 };
  TM.debt = { name: 'Sleep debt', say: 'sleep debt', unit: 'over 14 nights', tu: 'h', get: function (d) { if (!S.days[d]) return null; var x = SC.debt(S.days, d, sleepNeedH(d)); return x ? x.min / 60 : null; }, fmt: hrsShort, ax: function (v) { return Math.round(v * 10) / 10 + ' h'; }, better: -1, diff: minDiff, small: 0.15 };
  TM.recIdx = { name: 'Recovery index', say: 'recovery index', unit: '% of the night before heart rate bottomed out', tu: '%', get: function (d) { var x = SC.recoveryIndex(S.days[d]); return x ? Math.round(x.at * 100) : null; }, fmt: rnd, better: -1, pts: true, ptsUnit: ' points', small: 3 };
  TM.stressMin = { name: 'Stressed time', say: 'stressed time', unit: 'min in the day', tu: 'min', get: function (d) { var r = S.days[d]; return r && r.stressMin !== undefined ? r.stressMin : null; }, fmt: rnd, better: -1, bar: true, hi: 'Most', lo: 'Least', small: 5 };
  TM.restoreMin = { name: 'Restorative time', say: 'restorative time', unit: 'min in the day', tu: 'min', get: function (d) { var r = S.days[d]; return r && r.restoreMin !== undefined ? r.restoreMin : null; }, fmt: rnd, better: 1, bar: true, hi: 'Most', lo: 'Least', small: 5 };
  var RES_LV = ['limited', 'adequate', 'solid', 'strong', 'exceptional'];
  TM.resil = { name: 'Resilience', say: 'resilience', unit: '1 limited to 5 exceptional', tu: 'of 5', get: function (d) { if (!S.days[d]) return null; var x = resilienceOf(d), i = x ? RES_LV.indexOf(x.level) : -1; return i < 0 ? null : i + 1; }, fmt: function (v) { return RES_LV[Math.max(0, Math.min(4, Math.round(v) - 1))]; }, better: 1, pts: true, small: 0.3 };
  TM.bdi = { name: 'Breathing regularity', say: 'breathing disturbances', unit: 'dips an hour asleep', tu: 'an hour', get: ringV('bdi'), fmt: function (v) { return v.toFixed(1); }, better: -1, pts: true, dec: 1, small: 0.5, band: true };
  TM.vo2maker = { name: 'Cardio capacity (imported)', say: 'imported cardio capacity', unit: 'mL/kg/min', tu: 'mL/kg/min', get: ringV('vo2maker'), fmt: function (v) { return v.toFixed(1); }, better: 1, pts: true, dec: 1, small: 0.5 };
  TM.cvAge = { name: 'Cardiovascular age (imported)', say: 'imported cardiovascular age', unit: 'years', tu: 'years', get: ringV('cvAge'), fmt: rnd, better: -1, pts: true, small: 1 };
  // 0.31: the rest of what a day holds, so every number has a place in Trends.
  TM.actScore = { name: 'Movement score', say: 'movement score', unit: 'score', get: function (d) { return S.days[d] ? scores(d).activity.score : null; }, fmt: rnd, better: 1, pts: true, ptsUnit: ' points', small: 1.5 };
  TM.fatPct = { name: 'Body fat', say: 'body fat', unit: '%', get: function (d) { return sumOf(d).fatPct; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, pts: true, dec: 1, ptsUnit: ' points', small: 0.3 };
  ['carbs', 'fat', 'fiber'].forEach(function (k) {
    TM[k] = { name: cap(k), say: k, unit: 'g recorded · partial logs included', tu: 'g', get: function (d) { var x = sumOf(d); return x.foods && x[k] !== null && x[k] !== undefined ? x[k] : null; }, fmt: rnd, better: 0, bar: true, hi: 'Most', lo: 'Least' };
  });
  TM.alcohol = { name: 'Alcohol', say: 'alcohol', unit: 'drinks on days it was logged', tu: 'drinks', get: function (d) { return LS.forDay(S, d).some(function (e) { return e.type === 'alcohol'; }) ? sumOf(d).alcohol || 0 : null; }, fmt: function (v) { return (Math.round(v * 10) / 10).toString(); }, better: 0, bar: true, hi: 'Most', lo: 'Fewest', small: 0.2 };
  /* Numbers you log by name (labs, tests, body measurements, any "other number") become measures too, one per name
     and unit. They are rebuilt from the log whenever Trends is drawn; a measure exists once it has one reading. */
  var XM = [], xmSig = null, xmLog = null;
  function xkey(name, unit) { return 'x_' + String(name).trim().toLowerCase() + '|' + String(unit || '').trim().toLowerCase(); }
  function xmeasures() {
    var sig = [LS.revision(), S.log.length, S.sample, S.units].join(':');
    if (xmLog === S.log && sig === xmSig) return XM;
    xmLog = S.log;
    var ms = S.sample ? [] : LS.ofType(S, 'metric').concat(LS.ofType(S, 'measure'));
    XM.forEach(function (k) { delete TM[k]; }); XM = []; xmSig = sig;
    var by = {};
    ms.forEach(function (e) {
      var body = e.type === 'measure', name = body ? cap(e.site) : String(e.name || '').trim(), unit = body ? 'cm' : String(e.unit || '').trim(), v = body ? +e.cm : +e.value;
      if (!name || !isFinite(v)) return;
      var k = xkey(name, unit); (by[k] = by[k] || { name: name, unit: unit, days: {} }).days[e.day] = v;
    });
    Object.keys(by).sort().forEach(function (k) {
      var o = by[k], dec = Object.keys(o.days).some(function (d) { return o.days[d] % 1; }) ? 1 : 0;
      TM[k] = { name: o.name, say: o.name, unit: o.unit, tu: o.unit, x: true, get: function (d) { return o.days[d] === undefined ? null : o.days[d]; },
        fmt: function (v) { return dec ? (Math.round(v * 10) / 10).toString() : rnd(v); }, better: 0, pts: true, dec: dec, ptsUnit: o.unit ? ' ' + o.unit : '', days: Object.keys(o.days).sort() };
      XM.push(k);
    });
    return XM;
  }
  // The sexual health log is private too: Log and Trends only.
  function sexOf(d) { return SX.dayStats(LS.forDay(S, d)); }
  // Lifting in Trends: sets and volume (reps x load as logged) on days with a strength entry; bodyweight work has no volume.
  function liftOf(d) {
    var es = LS.forDay(S, d).filter(function (e) { return e.type === 'strength'; }), v = null, n = 0;
    es.forEach(function (e) { n += (e.sets || []).length; var x = LS.volume(e); if (x !== null) v = (v || 0) + x; });
    return { sets: es.length ? n : null, vol: v };
  }
  // Care entries in Trends: counts on days with an entry; a day without one is unknown, not zero.
  function careOf(d) { return CR.dayStats(LS.forDay(S, d)); }
  // The bathroom log is private: it shows on Log and in Trends, never on Today.
  function bathOf(d) { return BR.dayStats(LS.forDay(S, d)); }
  function isBath(e) { return e.type === 'stool' || e.type === 'urine'; }
  var AREAS = [
    ['sleep', 'Sleep', 'moon', 'peri', ['total', 'sleep24', 'napMin', 'debt', 'sleep', 'deep', 'rem', 'bed', 'eff']],
    ['recovery', 'Recovery', 'heart', 'teal', ['hrv', 'rhr', 'readiness', 'recIdx', 'hrLow', 'hrAvg']],
    ['stress', 'Stress and resilience', 'pulse', 'violet', ['stressMin', 'restoreMin', 'resil']],
    ['activity', 'Movement', 'walk', 'violet', ['activeCal', 'steps', 'exMin', 'z2Min', 'z45Min', 'vo2est', 'vo2maker', 'actScore', 'liftSets', 'liftVol']],
    ['body', 'Body', 'temp', 'rose', ['tempDev', 'resp', 'spo2', 'bdi', 'cvAge', 'weight', 'fatPct']],
    ['habits', 'Habits and mood', 'check', 'aqua', ['habits', 'energy', 'stress']],
    ['food', 'Food', 'food', 'teal', ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'water', 'caffeine', 'alcohol']],
    ['gut', 'Bathroom', 'loo', 'peri', ['stool', 'bm', 'urine', 'pee']],
    ['sexual', 'Sexual health', 'heart', 'rose', ['libido', 'erect', 'sexN']],
    ['care', 'Care', 'care', 'aqua', ['careOral', 'careEye', 'careSkin', 'careSym', 'careSev']],
    ['labs', 'Labs and measurements', 'flask', 'aqua', []]
  ];
  var MIN_T = 3; // a measure needs this many days in a period before it is shown or compared
  function areaOf(k) { for (var i = 0; i < AREAS.length; i++) if (AREAS[i][0] === k) return AREAS[i]; return null; }
  function areaKeys(A) { return A[0] === 'labs' ? xmeasures() : A[4]; }
  function areaFor(k) { for (var i = 0; i < AREAS.length; i++) if (areaKeys(AREAS[i]).indexOf(k) >= 0) return AREAS[i]; return null; }
  // The newest reading of a measure, looking back up to two years: for numbers that are logged now and then.
  function latestOf(k, end) {
    var m = TM[k];
    if (m.days) { for (var j = m.days.length - 1; j >= 0; j--) if (m.days[j] <= end) return { d: m.days[j], v: m.get(m.days[j]) }; return null; }
    for (var i = 0; i < 730; i++) { var d = SC.addDays(end, -i), v = m.get(d); if (v !== null && v !== undefined && isFinite(v)) return { d: d, v: +v }; }
    return null;
  }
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
  /* How far apart two averages land by chance alone: twice the standard error of their difference, from how spread
     out the readings on both sides are. Null when they can't say (too few readings, or no spread at all). */
  function chanceGap(a, b) {
    if (a.n < 2 || b.n < 2 || a.n + b.n < 6) return null;
    var ss = 0;
    [a, b].forEach(function (s) { var mean = s.pts.reduce(function (t, p) { return t + p.v; }, 0) / s.n; s.pts.forEach(function (p) { ss += (p.v - mean) * (p.v - mean); }); });
    var sd = Math.sqrt(ss / (a.n + b.n - 2));
    return sd > 0 ? 2 * sd * Math.sqrt(1 / a.n + 1 / b.n) : null;
  }
  /* This period against the one before. 0.80: a difference smaller than chance alone produces is not called a change.
     It reads steady, with no arrow, colour, "better" or "worse", and keeps its size in `near` for the one place with
     room to say "2 ms lower, within your normal range" (the chart page). Before, 2 ms of HRV between two months got an
     arrow and the weekly review said "HRV fell". raw: skip that test (the week pages do their own against the usual). */
  function tchange(k, a, b, raw) {
    var m = TM[k];
    if (a.n < MIN_T || b.n < MIN_T) return null;
    var x = a.avg - b.avg, rel = b.avg ? Math.abs(x / b.avg) : 0;
    if (m.small !== undefined ? Math.abs(x) < m.small : rel < 0.03) return { steady: true, tone: 'flat', text: 'Steady', size: 0 };
    var text = m.diff ? m.diff(x) : m.pts ? ptsText(m, x) : Math.round(rel * 100) + '%';
    var gap = raw ? null : chanceGap(a, b);
    if (gap !== null && Math.abs(x) <= gap) return { steady: true, tone: 'flat', text: 'Steady', size: 0, near: { up: x > 0, x: x } };
    return { up: x > 0, tone: !m.better ? 'flat' : (x > 0) === (m.better > 0) ? 'up' : 'dn', text: text, size: m.small !== undefined ? Math.abs(x) / m.small / 10 : rel };
  }
  // A difference in a level's own units: "3 ms", "0.4 °C", "6 points", and weight in the units the person reads.
  function ptsText(m, x) { return m.chg ? m.chg(Math.abs(x)) : (m.dec ? Math.abs(x).toFixed(m.dec) : Math.round(Math.abs(x))) + (m.ptsUnit || ''); }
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
  /* The first view of Trends answers one question: what changed? One area at a time (Sleep, Recovery, Movement),
     one measure, this period against the one before it with both sets of dates named, and the chart under it.
     A night with no reading is a gap in the line and is left out of the average; it is never counted as zero.
     Both periods use readings from one source only, so a change of device does not read as a change in the person. */
  var tTab = 'overview', tOpen = {}, tQ = '', tCmp = false, tSearch = false, tAll = false;
  var NIGHTK = ['total', 'deep', 'rem', 'bed', 'eff', 'sleep', 'readiness', 'tempDev', 'resp', 'hrv', 'rhr', 'hrAvg', 'hrLow'];
  var DAYK = ['steps', 'activeCal', 'exMin']; // a day's running total: today is left out until the day is over
  // Logged totals that also grow through the day. Today is left out of these once there is an earlier day to show.
  var DAYLOG = ['kcal', 'protein', 'fiber', 'sugar', 'sodium', 'carbs', 'fat', 'satFat', 'water', 'caffeine', 'habits'];
  // Where a day's reading came from.
  function srcOf(k, d) {
    var r = S.days[d];
    if (!r || NIGHTK.concat(DAYK).indexOf(k) < 0 || k === 'exMin') return 'log';
    if (k === 'activeCal') return r.activeCalSource || r.src || 'legacy';
    if (k === 'steps') return r.stepsSource || r.stepsSrc || r.src || 'legacy';
    if (k === 'hrv') return SC.source(r, 'hrv');
    if (k === 'rhr' || k === 'hrAvg' || k === 'hrLow') return SC.source(r, 'hrAvg');
    return r.sleepSource || r.src || 'legacy';
  }
  function srcName(s) { return { ring: 'the ring', 'export': 'the ring export', hc: 'Health Connect', legacy: 'an earlier import', log: 'your log' }[s] || HC.appName(s); }
  // Readings a comparison left out because they came from another source: "the ring", or "other sources" for several.
  function restFrom(rest) {
    var by = {}; rest.forEach(function (p) { by[p.src] = 1; });
    var k = Object.keys(by); return k.length === 1 ? srcName(k[0]) : 'other sources';
  }
  // "the ring (212 readings)": where a night's heart readings came from and how many stand behind the number, when known.
  function readFrom(src, count) { return srcName(src || 'legacy') + (count > 0 ? ' (' + fmtNum(Math.round(count)) + (count === 1 ? ' reading' : ' readings') + ')' : ''); }
  function tpoints(k, list) { return tstat(k, list).pts.map(function (p) { return { d: p.d, i: p.i, v: p.v, src: srcOf(k, p.d) }; }); }
  function unitWord(k, n) { return (NIGHTK.indexOf(k) >= 0 ? 'night' : 'day') + (n === 1 ? '' : 's'); }
  // How big a change is, in the measure's own units ("22 min", "3 ms", "640 steps").
  function changeText(k, x) {
    var m = TM[k];
    return m.diff ? m.diff(x) : m.pts ? ptsText(m, x) : m.fmt(Math.abs(x)) + (m.tu ? ' ' + m.tu : '');
  }
  // "more" and "less" for amounts (time asleep, steps, calories); "higher" and "lower" for levels (HRV, heart rate, scores).
  function moreLess(k, up) { var m = TM[k]; return m.diff === minDiff || (m.bar && !m.pts) ? (up ? 'more' : 'less') : up ? 'higher' : 'lower'; }
  function beforeWords() { return range === 365 ? 'the year before' : 'the ' + range + ' days before'; }
  /* One measure, this period against the one before: the average, the change, the chart, and how to read the
     comparison. A day's running total (steps, calories) leaves today out until the day is over.
     Returns { html: the average card, chart: the chart card, cmp: the comparison card, a, list }. */
  function changeLead(k, end, A) {
    const { list, before, C, e2 } = metricPeriod(k, end), col = A[3];
    var kick = '<span class="kicker">' + (range === 365 ? 'Last year' : 'Last ' + range + ' days') + ' · ' + esc(dspan(list[0], list[list.length - 1])) + '</span>';
    if (C.a.n < (TM[k].x ? 1 : MIN_T)) {
      var lt = latestOf(k, e2), nn = C.a.n;
      return { a: CL.stat([]), list: list, chart: '', cmp: '', html: '<div class="glass card chg">' + kick + '<b class="chgv none">–</b><p class="chgline">' + (nn ? 'Only ' + nn + ' ' + unitWord(k, nn) + ' with ' + esc(TM[k].say) + ' recorded' : 'No ' + esc(TM[k].say) + ' recorded') + ' in these ' + range + ' days yet.' + (TM[k].x ? '' : ' A chart needs at least ' + MIN_T + '.') +
        (lt ? ' The newest is ' + esc(withUnit(TM[k].fmt(lt.v), unitOf(k))) + ' on ' + esc(nice(lt.d, true)) + '.' + (range < 365 ? ' Try a longer range.' : '') : '') + '</p></div>' };
    }
    var m = TM[k], a = C.a, b = C.b, rest = C.rest, U = unitWord(k, 2), ch = b.n >= MIN_T ? tchange(k, a, b) : null, line, tone = 'flat';
    if (!ch) line = b.n ? 'Only ' + b.n + ' ' + unitWord(k, b.n) + ' recorded in the previous ' + range + ' days: not enough to compare yet.' : 'Nothing recorded in the previous ' + range + ' days to compare with yet.';
    else if (ch.near) line = changeText(k, ch.near.x) + (m.diff && m.diff !== minDiff ? '' : ' ' + moreLess(k, ch.near.up)) + ' than ' + beforeWords() + ', within your normal range';
    else if (ch.steady) line = 'About the same as ' + beforeWords() + '.';
    else { line = (ch.up ? '↑ ' : '↓ ') + changeText(k, a.avg - b.avg) + (m.diff && m.diff !== minDiff ? '' : ' ' + moreLess(k, ch.up)) + ' than ' + beforeWords(); tone = ch.tone; }
    var unit = unitOf(k), val = function (v) { return withUnit(m.fmt(v), unit); };
    var h = '<div class="glass card chg">' + kick + '<b class="chgv">' + esc(m.fmt(a.avg)) + (unit === '%' ? '' : ' ') + '<small>' + esc((unit ? unit + ' ' : '') + (m.median ? 'typical' : 'average')) + '</small></b><p class="chgline ' + tone + '">' + esc(line) + '</p></div>';
    var ov = tv && tv.cmp && TM[tv.cmp] && tv.cmp !== k ? tstat(tv.cmp, list) : null; if (ov && ov.n < 2) ov = null;
    var chart = '<div class="glass card tcard tfirst"><span class="kicker">' + esc(m.name) + ', ' + (m.x ? 'each reading' : unitWord(k, 1) + ' by ' + unitWord(k, 1)) + '</span>' + tchart(k, a, list, col, { line: true, left: true, over: ov, area: true, rest: rest }) +
      (ov ? '<p class="cfoot ovkey"><span><i class="k1"></i>' + esc(m.name) + '</span><span><i class="k2"></i>' + esc(TM[tv.cmp].name) + ' · ' + esc(TM[tv.cmp].fmt(ov.avg)) + ' average, on its own scale</span></p>' : '') +
      '<p class="cfoot">' + (m.x ? a.n + (a.n === 1 ? ' reading' : ' readings') + ' in these ' + list.length + ' days' :
        /* After a change of device the newer readings are on the chart too, and the words say which ones the average uses. */
        rest.length ? a.n + ' of ' + list.length + ' ' + U + ' are from ' + esc(srcName(C.src)) + ', and the average uses those. The ' + (rest.length === 1 ? 'one' : rest.length) + ' from ' + esc(restFrom(rest)) + ' ' + (rest.length === 1 ? 'is' : 'are') + ' drawn fainter and left out, because a different source measures a little differently' + (a.n + rest.length < list.length ? '. A gap is a ' + unitWord(k, 1) + ' with no reading' : '') :
        a.n + ' of ' + list.length + ' ' + U + ' recorded' + (a.n < list.length ? ' · a gap is a ' + unitWord(k, 1) + ' with no reading' : '')) + '. Tap the chart to see one ' + (m.x ? 'reading' : unitWord(k, 1)) + '.' + (m.band && a.n >= 7 ? ' The shaded band is your usual range.' : '') + '</p></div>';
    var pspan = dspan(before[0], before[before.length - 1]), out = C.out.cur + C.out.prev, notes = [];
    var txt = b.n ? 'Previous ' + range + ' days (' + pspan + ') ' + (m.median ? 'were typically ' : 'averaged ') + val(b.avg) + ' over ' + b.n + ' ' + unitWord(k, b.n) + '.' : 'The previous ' + range + ' days (' + pspan + ') have no ' + U + ' recorded.';
    if (!S.sample && C.src && C.src !== 'log') notes.push('Both periods use only ' + U + ' from ' + srcName(C.src) + (out ? '; ' + out + ' from another source ' + (out === 1 ? 'is' : 'are') + ' left out' : '') + '.');
    notes.push(cap(U) + ' with no reading are left out, not counted as zero.');
    if (e2 !== end) notes.push('Today is left out until the day is over.');
    return { a: a, list: list, rest: rest, src: C.src, html: h, chart: chart, cmp: '<div class="glass card cmp"><span class="kicker">Read the comparison</span><p>' + esc(txt) + '</p><p class="small muted">' + esc(notes.join(' ')) + '</p></div>' };
  }
  function trendEnd(days) {
    // The range ends on the newest day with anything in it, a ring day or a logged one, so habits and food keep
    // charting when the ring has not synced for a while (or was never set up).
    var end = days[days.length - 1] || '', t0 = today(), logged = S.sample ? [] : LS.days(S);
    for (var li = logged.length - 1; li >= 0; li--) if (logged[li] <= t0) { if (logged[li] > end) end = logged[li]; break; }
    return end || t0;
  }
  var RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'Year']];
  function rangeSelect() {
    return '<select id="trange" aria-label="Range">' + RANGES.map(function (r) {
      return '<option value="' + r[0] + '"' + (r[0] === range ? ' selected' : '') + '>' + r[1] + '</option>';
    }).join('') + '</select>';
  }
  function pins() { return (Array.isArray(S.trendPins) ? S.trendPins : ['hrv', 'total', 'activeCal']).filter(function (k) { return TM[k] && areaFor(k); }).slice(0, 6); }
  function unitOf(k) { var m = TM[k]; return m.fmt === hrs || m.fmt === hrsShort ? '' : MUNIT[k] || (m.tu && m.tu.indexOf(' ') < 0 ? m.tu : ''); }
  // Use the chart's exact days and source for every list entry too. A partial day can skew movement totals.
  function metricPeriod(k, end) {
    const yday = SC.addDays(end, -1), e2 = end === today() && (DAYK.includes(k) || DAYLOG.includes(k) && tstat(k, spanDays(yday, range)).n > 0) ? yday : end;
    const list = spanDays(e2, range), before = spanDays(SC.addDays(e2, -range), range);
    const C = CL.compare(tpoints(k, list), tpoints(k, before), { median: !!TM[k].median });
    return { list, before, C, e2 };
  }
  function mstat(k, end) {
    const { C, e2 } = metricPeriod(k, end), ok = C.a.n >= (TM[k].x ? 1 : MIN_T);
    return { k, a: ok ? C.a : CL.stat([]), c: tchange(k, C.a, C.b), lt: ok ? null : latestOf(k, e2) };
  }
  function deltaText(c) { return !c ? '' : '<em class="dx ' + c.tone + '">' + (c.steady ? 'steady' : (c.up ? '↑ ' : '↓ ') + esc(c.text)) + '</em>'; }
  function metricRow(A, X) {
    var m = TM[X.k], u = unitOf(X.k), has = X.a.n > 0, val = has ? m.fmt(X.a.avg) : X.lt ? m.fmt(X.lt.v) : '–';
    var tail = has ? deltaText(X.c) : X.lt ? '<em class="dx">' + esc(nice(X.lt.d, true)) + '</em>' : '<em class="dx">no data</em>';
    var body = '<span class="tn">' + esc(m.name) + '</span>' + (has && X.a.n > 1 ? sparkline(X.a.pts, X.a.pts[X.a.pts.length - 1].i + 1, A[3]) : '<span class="spark"></span>') +
      '<b class="tvv">' + esc(val) + (val !== '–' ? unitTag(u) : '') + '</b>' + tail;
    return has || X.lt ? '<button class="trow" data-act="vopen" data-id="' + esc(A[0] + ':' + X.k) + '">' + body + '</button>' : '<div class="trow off">' + body + '</div>';
  }
  // Split a run of days where the source changes, sharing the day it changes on so the line stays joined. A piece is .oth
  // when its readings come from another source than today's.
  function bySource(run) {
    const out = []; let cur = null;
    run.forEach((p, i) => {
      const o = !!p.oth;
      if (!cur || cur.oth !== o) { const prev = cur && cur[cur.length - 1]; cur = prev ? [prev] : []; cur.oth = o; out.push(cur); }
      cur.push(p);
    });
    return out;
  }
  // Draw the actual readings at their positions in the period. Never bridge missing days.
  function pinChart(pts, color, width=range) {
    const vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs);
    const x = p => (4 + 152 * p.i / (width - 1)).toFixed(1);
    const y = p => hi === lo ? 24 : (42 - 36 * (p.v - lo) / (hi - lo)).toFixed(1);
    // 0.85 Skyglass trend line: aurora stroke (#skLine160 in index.html), a soft blue fill under it, a white dot at the end.
    const last = pts[pts.length - 1];
    return '<svg class="pin-chart" viewBox="0 0 160 48" aria-hidden="true">' +
      CL.segments(pts).map(seg => bySource(seg).map(run => {
        const dim = run.oth ? ' opacity=".38"' : '';
        return run.length === 1
        ? '<circle cx="' + x(run[0]) + '" cy="' + y(run[0]) + '" r="2.5" fill="var(--sk-a2)"' + dim + '/>'
        : '<path d="M' + run.map(p => x(p) + ' ' + y(p)).join(' L') + ' L' + x(run[run.length - 1]) + ' 48 L' + x(run[0]) + ' 48Z" fill="url(#skArea)"' + dim + '/>' +
          '<polyline points="' + run.map(p => x(p) + ',' + y(p)).join(' ') + '" fill="none" stroke="url(#skLine160)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"' + dim + '/>';
      }).join('')).join('') + '<circle cx="' + x(last) + '" cy="' + y(last) + '" r="3.5" fill="#fff"/></svg>';
  }
  function pinnedList(end) {
    const P = pins();
    if (!P.length) return '<p class="pin-empty">Open a metric below and tap its star to pin it here.</p>';
    return '<div class="pin-list">' + P.map(k => {
      const A = areaFor(k), m = TM[k], X = mstat(k, end), unit = unitOf(k);
      const value = X.a.n ? m.fmt(X.a.avg) : X.lt ? m.fmt(X.lt.v) : null;
      const note = X.lt ? 'Latest · ' + nice(X.lt.d, true) : !X.a.n ? 'No readings' : m.median ? 'Median' : X.a.n === 1 ? 'One reading' : '';
      return '<button class="ptile" data-act="vopen" data-id="' + esc(A[0] + ':' + k) + '"><span>' + esc(m.name) +
        '<b>' + (value === null ? '–' : esc(withUnit(value, unit))) + '</b>' +
        (note ? '<small>' + esc(note) + '</small>' : '') + (X.c?'<small>'+deltaText(X.c)+'</small>':'')+'</span>' +
        (X.a.n > 1 ? pinChart(X.a.pts, A[3]) : CHEV) + '</button>';
    }).join('') + '</div>';
  }
  function metricList(end) {
    const q = tQ.trim().toLowerCase();
    let h = '', hits = 0;
    if (!q) {
      h += pinnedList(end);
      h += '<button class="trend-fold" data-act="vall" aria-expanded="' + tAll + '" aria-controls="metric-groups">All metrics' + ic('down') + '</button>';
    }
    h += '<div id="metric-groups"' + (!q && !tAll ? ' hidden' : '') + '>';
    AREAS.forEach(function (A) {
      var keys = areaKeys(A).filter(function (k) { return !q || TM[k].name.toLowerCase().indexOf(q) >= 0 || A[1].toLowerCase().indexOf(q) >= 0; });
      if (!keys.length) { if (!q && A[0] === 'labs') h += '<button class="glass card mgrp" data-act="measure-open"><span class="mgh">' + badge(A[2], A[3], true) + '<b>' + A[1] + '</b><i>Log a lab result, a test or a body measurement and it shows here</i>' + CHEV + '</span></button>'; return; }
      hits += keys.length;
      if (q) {
        h += '<div class="glass card mgrp open"><h3 class="match-area">' + esc(A[1]) + '</h3>' +
          keys.map(k => metricRow(A, mstat(k, end))).join('') + '</div>';
        return;
      }
      var open = !!tOpen[A[0]];
      h += '<div class="glass card mgrp' + (open ? ' open' : '') + '"><button class="mgh" data-act="vgrp" data-id="' + A[0] + '" aria-expanded="' + open + '">' + badge(A[2], A[3], true) + '<b>' + A[1] + '</b><i>' + (open ? '' : esc(keys.slice(0, 3).map(function (k) { return TM[k].name; }).join(', ') + (keys.length > 3 ? '…' : ''))) + '</i><em>' + keys.length + '</em>' + ic(open ? 'down' : 'chev') + '</button>' +
        (open ? keys.map(function (k) { return metricRow(A, mstat(k, end)); }).join('') : '') + '</div>';
    });
    if (q && !hits) h += '<div class="glass card"><p class="muted">Nothing called "' + esc(tQ.trim()) + '". Try a shorter word, or log it as a number under Log and it will show here.</p></div>';
    if (!q) {
      var N = notice(), top = N && (N.P.held.filter(function (p) { return p.good; })[0] || N.P.held[0]);
      if (top) { var td = NT.describe(top); h += '<button class="glass card ntc" data-act="vmoves"><span class="k"><span class="kicker"><em class="tagk obs">Observed</em> a pattern that held up</span><b>' + esc(td.text) + '</b><i>' + esc(td.size) + (N.tip ? ' Worth repeating: ' + esc(lcFirst(N.tip.text)) : '') + '</i></span>' + CHEV + '</button>'; }
    }
    if (!q) h += '<button class="glass card rmr" data-range="month"><span class="k"><b>Month look-back</b><i>One month against the one before</i></span>' + CHEV + '</button>';
    return h + '</div>';
  }
  /* 0.77: the four parts of Trends sit in one row under the title on every screen, the overview included, so there is
     one way to each and you can always see where you are. */
  function trendHeader(chart) {
    const search = !chart && tTab === 'overview' ? findBtn() : chart || tTab === 'metrics' ? '<button class="iconbtn" data-act="vsearch" aria-label="' +
      (!chart && tSearch ? 'Close search' : 'Search metrics') + '">' + ic(!chart && tSearch ? 'close' : 'search') + '</button>' : '';
    return '<div class="trend-head">' + (chart ? '<button class="iconbtn" data-act="vback" aria-label="Back to Health">' + ic('back') + '</button>' :
      tv?.pattern ? '<button class="iconbtn" data-act="vback" aria-label="Back to weekly detail">'+ic('back')+'</button>' : '') +
      '<h1>Health</h1>' + samplePill() + search + (chart ? '' : gearBtn()) + '</div>' + trendTabs(chart ? 'metrics' : tTab);
  }
  function trendTabs(active) { return '<div class="seg ttabs">' + [['overview', 'Overview'], ['targets', 'Targets'], ['patterns', 'Patterns'], ['metrics', 'Metrics']].map(function (t) { return '<button data-act="vtab" data-id="' + t[0] + '"' + (t[0] === active ? ' class="on"' : '') + ' aria-pressed="' + (t[0] === active) + '">' + t[1] + '</button>'; }).join('') + '</div>'; }
  /* 0.77: the first two levels of Trends make one comparison and say it one way: the last 7 days against "your usual",
     the average of the 4 weeks before. The two periods never overlap, only readings from the same source are compared,
     and today's unfinished movement total is left out of both. Besides the numbers this returns the plain words:
     dir ('up', 'down', 'same', or 'none' while there is too little to compare), amount ("35 min"), verdict
     ("35 min less than your usual") and flag (it moved the way worth a look: less sleep or movement, lower HRV,
     a higher resting heart rate). */
  function weekReading(k) {
    const end = k === 'activeCal' ? SC.addDays(today(),-1) : today(), dates = spanDays(end,7);
    const C = CL.compare(tpoints(k,dates),tpoints(k,spanDays(SC.addDays(end,-7),28)));
    const unit = unitOf(k);
    const fmt = x => x.n >= MIN_T ? withUnit(TM[k].fmt(x.avg),unit) : '–';
    const change = tchange(k,C.a,C.b,true);
    const delta = !change ? 'Building history' : change.steady ? 'Steady' :
      change.text+' '+(k === 'total' ? change.up ? 'longer' : 'shorter' : change.up ? 'higher' : 'lower');
    const dir = !change ? 'none' : change.steady ? 'same' : change.up ? 'up' : 'down';
    const amount = dir === 'up' || dir === 'down' ? changeText(k,C.a.avg-C.b.avg) : '';
    const word = moreLess(k,dir === 'up');
    /* 0.78: a difference only counts as a change when it is outside the person's own ordinary week-to-week wobble.
       How far a 7-day average lands from the usual by chance follows from how spread out the usual readings are
       (their standard deviation, over the two sample sizes); the bar is twice that. A smaller difference is still
       said in words, in the neutral colour and as "within your normal range", and is never flagged: 2 ms of HRV
       was leading the page under "Worth a look". Fewer than 7 usual readings cannot say what normal is. */
    const usual = C.b.pts.map(p => p.v), mid = usual.length ? OP.mean(usual) : 0;
    const spread = usual.length >= 7 ? Math.sqrt(usual.reduce((t,v) => t+(v-mid)*(v-mid),0)/(usual.length-1)) : null;
    const moved = dir === 'up' || dir === 'down';
    const beyond = moved && spread !== null && Math.abs(C.a.avg-C.b.avg) > 2*spread*Math.sqrt(1/C.a.n+1/C.b.n);
    const verdict = dir === 'none' ? (C.a.n >= MIN_T ? 'Still learning your usual' : 'Not enough readings this week yet') :
      dir === 'same' ? 'About the same as your usual' : amount+' '+word+' than your usual'+(beyond ? '' : ', within your normal range');
    const flag = beyond && (k === 'rhr' ? dir === 'up' : dir === 'down');
    return { ...C, k, change, delta, now:fmt(C.a), before:fmt(C.b), dates, dir, amount, word, verdict, flag, beyond, tone:!beyond ? 'flat' : flag ? 'dn' : 'up' };
  }
  function verdictLine(x) {
    return '<p class="verdict '+x.tone+'">'+(x.dir === 'up' ? ic('arrowup') : x.dir === 'down' ? ic('arrowdn') : '')+esc(x.verdict)+'</p>';
  }
  function weekLink(act,id,title,sub,icon,flag) {
    return '<button class="simple-row" data-act="'+act+'" data-id="'+id+'">'+(icon || '')+
      '<span><b>'+esc(title)+(flag ? ' <em class="flagpill">'+esc(flag)+'</em>' : '')+'</b>'+(sub ? '<small>'+esc(sub)+'</small>' : '')+'</span>'+CHEV+'</button>';
  }
  function auroraArt(icon) {
    return '<div class="dawn-art" aria-hidden="true">'+ic(icon)+
      '<svg viewBox="0 0 320 68" preserveAspectRatio="none">'+Array.from({length:10},(_,i)=>
        '<path opacity="'+(0.15+i*.06)+'" d="M-5 '+(25+i*2)+' C95 '+(94-i*4)+' 142 '+(4+i*4)+' 226 35 S290 16 332 '+(8+i*2)+'"/>').join('')+'</svg></div>';
  }
  function completionMeter(n,total,label) {
    if (!total) return '';
    return '<div class="daily-meter"><b>'+n+' of '+total+' '+label+'</b><progress aria-label="'+label+'" value="'+n+'" max="'+total+'"></progress></div>';
  }
  /* Seven days as bars from zero, with the usual as a dashed line across them. Each day and its number sit under its
     bar, so nothing has to be read off an axis. Where a column is too narrow for "7h 05m" (a small phone, or a large
     font size) the number wraps onto two lines instead of running into its neighbour. A day with no reading is a gap
     and a dash, never a zero. A day whose reading came from another source than the week's average uses (the days
     after a change of device) keeps its bar and its number, drawn fainter: it was recorded, it is only not averaged. */
  /* 0.85: one area of the week as a card: its name and status, the week's average, a sentence, and the seven days as the
     aurora line (Ev liked Layout A's line graph and wanted it used in a couple of places). Tapping opens the week page. */
  /* 0.91 Duskfall topographic line: fading contour lines echo the data line below it (09 Data). They repeat the same
     path, shifted down and flattened a little each time; they never stand for another series. */
  function contours(d, step, n, cls) {
    var h = '<g class="df-contour' + (cls ? ' ' + cls : '') + '" aria-hidden="true">';
    for (var j = n; j >= 1; j--) h += '<path d="' + d + '" stroke-width="1" opacity="' + Math.max(.04, .42 - j * .038).toFixed(3) + '" transform="translate(0 ' + (j * step).toFixed(1) + ') scale(1 ' + (1 - j * .045).toFixed(3) + ')"/>';
    return h + '</g>';
  }
  function skLineCard(k, x, title, icon, st, sentence) {
    const vals = x.dates.map(d => { const p = x.a.pts.find(q => q.d === d) || (x.rest || []).find(q => q.d === d); return p ? p.v : null; });
    const have = vals.map((v, i) => v === null ? null : [i, v]).filter(Boolean);
    const parts = String(x.now).split(' '), numTxt = parts.shift(), unitTxt = parts.join(' ');
    let chart = '';
    if (have.length > 1) {
      const W = 300, H = 64, pad = 6, lo = Math.min(...have.map(p => p[1])), hi = Math.max(...have.map(p => p[1])), span = hi - lo || 1;
      const pt = p => [pad + p[0] * (W - 2 * pad) / 6, pad + (1 - (p[1] - lo) / span) * (H - 2 * pad - 8)];
      const P = have.map(pt);
      let d = 'M' + P[0][0].toFixed(1) + ' ' + P[0][1].toFixed(1);
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], e = P[i + 2] || c, t = .18;
        d += ' C' + (b[0] + (c[0] - a[0]) * t).toFixed(1) + ' ' + (b[1] + (c[1] - a[1]) * t).toFixed(1) + ' ' + (c[0] - (e[0] - b[0]) * t).toFixed(1) + ' ' + (c[1] - (e[1] - b[1]) * t).toFixed(1) + ' ' + c[0].toFixed(1) + ' ' + c[1].toFixed(1);
      }
      const L = P[P.length - 1];
      chart = '<svg class="sk-trend" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + contours(d, 2.6, 8) +
        '<path d="' + d + '" fill="none" stroke="url(#skLine300)" stroke-width="2.5" stroke-linecap="round"/><circle cx="' + L[0].toFixed(1) + '" cy="' + L[1].toFixed(1) + '" r="4.5" fill="#141F38" stroke="#fff" stroke-width="2.5"/></svg>';
    }
    return '<button class="glass card sk-line" data-act="vweek" data-id="' + k + '"><span class="sk-lh"><b>' + ic(icon) + esc(title) + '</b>' + (st ? '<span class="sk-status ' + st[0] + '">' + esc(st[1]) + '</span>' : '') + '</span>' +
      '<span class="sk-lv"><b>' + esc(numTxt) + (unitTxt ? '<small>' + esc(unitTxt) + '</small>' : '') + '</b>' + CHEV + '</span><small>' + esc(sentence) + '</small>' + chart + '</button>';
  }
  function weekBars(k,x,extra,low) {
    const m = TM[k], unit = unitOf(k), usual = x.b.n >= MIN_T ? x.b.avg : null, by = {}, oth = {}, H = 92;
    x.a.pts.forEach(p => { by[p.d] = p.v; });
    (x.rest || []).forEach(p => { by[p.d] = p.v; oth[p.d] = p.src; });
    const peak = Math.max(usual || 0, ...x.dates.map(d => by[d] || 0)) || 1;
    const name = d => WD[new Date(d+'T12:00:00Z').getUTCDay()];
    const full = v => withUnit(m.fmt(v),unit);
    // 0.85: the aurora runs across all seven bars, left to right (each bar shows its own slice of it); the short night
    // named in low is rose, because it is behind.
    const bars = x.dates.map((d, i) => by[d] === undefined ? '<span></span>' : '<i class="'+(oth[d] ? 'oth' : '')+(low != null && by[d] === low && !oth[d] ? ' sk-lo' : '')+'" style="height:'+Math.max(4,Math.round(by[d]/peak*H))+'px;background-size:700% 100%;background-position:'+(i/6*100).toFixed(1)+'% 0'+(oth[d] ? ';opacity:.38' : '')+'"></i>').join('');
    const foot = x.dates.map(d => '<span><b>'+name(d).slice(0,3)+'</b><small>'+(by[d] === undefined ? '–' : esc(m.fmt(by[d])))+'</small></span>').join('');
    const spoken = x.dates.map(d => name(d)+' '+(by[d] === undefined ? 'no reading' : full(by[d])+(oth[d] ? ' from '+srcName(oth[d]) : ''))).join(', ')+(usual === null ? '' : '. Your usual is '+full(usual));
    return '<div class="glass card wkb"><div role="img" aria-label="'+esc(spoken)+'"><div class="wkb-plot" style="height:'+(H+10)+'px">'+bars+
      (usual === null ? '' : '<em style="bottom:'+Math.round(usual/peak*H)+'px"></em>')+'</div><div class="wkb-foot">'+foot+'</div></div>'+
      '<p class="wkb-key">'+(usual === null ? 'Your usual shows as a line here once there are 3 readings from the 4 weeks before.' : '<i></i><span>Your usual, '+esc(full(usual))+(extra ? ' · '+esc(extra) : '')+'</span>')+'</p></div>';
  }
  // One number for the week: what it is, its average, how that compares with the usual, and the seven days.
  function weekBlock(k,x,label,per,extra) {
    return '<div class="kicker">'+esc(label)+'</div><strong class="week-value">'+esc(x.now)+(x.a.n >= MIN_T && per ? ' <small>'+esc(per)+'</small>' : '')+'</strong>'+
      verdictLine(x)+weekBars(k,x,extra);
  }
  // Where the numbers came from, in one sentence under the chart.
  function weekSource(x,nights) {
    const u = nights ? 'nights' : 'days', rest = x.rest || [];
    // Readings from another source this week are on the chart as fainter bars, and the sentence says why.
    if (rest.length) return '<p class="small muted wk-src">Your usual is your average over the 4 weeks before. '+x.a.n+' of 7 '+u+' this week and '+x.b.n+' of 28 before are from '+esc(srcName(x.src))+
      '. The '+(rest.length === 1 ? 'fainter bar is' : rest.length+' fainter bars are')+' from '+esc(restFrom(rest))+': a different source measures a little differently, so '+(rest.length === 1 ? 'it is' : 'they are')+' left out of the average.</p>';
    return '<p class="small muted wk-src">Your usual is your average over the 4 weeks before. '+x.a.n+' of 7 '+u+' recorded this week and '+x.b.n+' of 28 before'+
      (x.src && x.src !== 'log' && !S.sample ? ', all from '+esc(srcName(x.src)) : '')+'.</p>';
  }
  // The average clock time of going to bed or waking over a set of nights, or null when fewer than three have one.
  function nightClock(pts,wake) {
    const times = pts.map(p => {
      if (!wake) return bedMins(p.d);
      const t = BD.clockMin(S.days[p.d]?.bedEnd);
      return t == null ? null : t >= 1080 ? t-1440 : t;
    }).filter(Number.isFinite);
    return times.length >= MIN_T ? Math.round(OP.mean(times)) : null;
  }
  function weekOverview() {
    const sleep = weekReading('total'), hrv = weekReading('hrv'), pulse = weekReading('rhr'), move = weekReading('activeCal');
    // 0.78: "moved" means outside the person's normal week-to-week range (weekReading().beyond); less than that is "about the same".
    const ok = x => x.a.n >= MIN_T, moved = x => !!x.beyond, same = x => x.dir === 'same' || ((x.dir === 'up' || x.dir === 'down') && !x.beyond);
    // Sleep leads, as one sentence.
    const head = !ok(sleep) || sleep.dir === 'none' ? 'Sleep this week' : same(sleep) ? 'Your sleep is about the same as usual' :
      'You slept '+sleep.amount+' '+sleep.word+' than usual';
    const caption = !ok(sleep) ? (sleep.a.n ? sleep.a.n+(sleep.a.n === 1 ? ' night' : ' nights')+' recorded so far. An average needs 3.' : 'No nights recorded in the last 7 days.') :
      sleep.now+' a night. '+(sleep.dir === 'none' ? 'Still learning your usual.' : 'Your usual is '+sleep.before+'.');
    // Recovery: say the reading that moved in full, and the other one briefly.
    const said = (x,name) => name+' '+x.now+(moved(x) ? ', '+x.amount+' '+x.word+' than usual' : '');
    const recovery = !ok(hrv) && !ok(pulse) ? 'Waiting for readings' :
      ok(hrv) && ok(pulse) && same(hrv) && same(pulse) ? 'HRV '+hrv.now+' and resting heart rate '+pulse.now+', both about the same as usual' :
      [ok(hrv) ? said(hrv,'HRV') : '', ok(pulse) ? (moved(pulse) || !ok(hrv) ? said(pulse,'Resting heart rate') : same(pulse) ? 'resting heart rate steady' : '') : ''].filter(Boolean).join(' · ');
    const movement = !ok(move) ? 'Waiting for readings' : move.now.replace(' kcal',' active calories')+' a day'+
      (move.dir === 'none' ? '' : same(move) ? ', about the same as usual' : ', '+move.amount+' '+move.word+' than usual');
    /* 0.73: a reading that moved the wrong way against its usual (HRV or movement lower, resting heart rate higher)
       leads the list under "Worth a look". Steady, better or still-building readings keep their place. */
    const recFlag = hrv.flag ? 'HRV lower' : pulse.flag ? 'Heart rate higher' : '';
    const moveFlag = move.flag ? 'Less than usual' : '';
    const flagged=[], calm=[];
    /* 0.85 Skyglass, Ev's mix of layouts A and B (Dec 19): sleep as seven bars against the usual, Recovery and Movement as
       cards with their week drawn as a line, and the other areas as one list. Status words carry a coloured dot. */
    const state = (x, flag) => flag ? ['low', flag] : x.dir === 'same' || (x.a.n >= MIN_T && x.dir !== 'none' && !x.beyond) ? ['ok', 'As usual'] : x.beyond ? ['ok', cap(x.word) + ' than usual'] : null;
    const recX = ok(hrv) ? hrv : pulse;
    (recFlag?flagged:calm).push(skLineCard(recX.k === 'hrv' ? 'hrv' : 'rhr', recX, 'Recovery', 'heart', state(recX, recFlag), recovery));
    (moveFlag?flagged:calm).push(skLineCard('activeCal', move, 'Movement', 'flame', state(move, moveFlag), movement));
    const lowest = ok(sleep) && sleep.b.n >= MIN_T ? Math.min(...sleep.a.pts.map(p => p.v)) : null;
    return '<div class="week-view"><section class="glass card sk-sleep">'+
      '<span class="kicker">Sleep · Last 7 Days</span><strong>'+esc(head)+'</strong>'+
      (ok(sleep) ? '<div class="sk-big"><b>'+esc(sleep.now)+'<small>a night</small></b>'+(sleep.dir === 'none' ? '' : '<span>usual '+esc(sleep.before)+'</span>')+'</div>' : '<span class="small muted">'+esc(caption)+'</span>')+
      (sleep.a.n ? weekBars('total', sleep, '', lowest !== null && lowest < sleep.b.avg ? lowest : null) : '')+
      '<button class="btn ghost" data-act="vweek" data-id="total">View Sleep</button></section>'+
      (flagged.length ? '<div class="kicker">Worth a Look</div>'+flagged.join('')+'<div class="kicker">Also This Week</div>' : '<div class="kicker">This Week</div>')+
      calm.join('')+
      '<p class="small muted wk-src">Each of these compares your last 7 days with your usual: your average over the 4 weeks before.</p>'+
      healthAreas()+
      '<div class="kicker health-more">More</div><div class="glass sk-list">'+
      weekLink('au-week','','Workout recap','Minutes each week, heart rate zones and the last 8 weeks',badge('walk','peri'))+
      (Object.keys(S.days).length >= 10 && !S.sample ? weekLink('vlastweek','','Last week','What changed, Monday to Sunday',badge('repeat','violet')) : '')+'</div></div>';
  }
  /* 0.62 Health: the areas the ring scores don't cover, each with its latest reading, its direction where there are
     enough readings, and plainly "nothing yet" where there are none. No combined score, and a gap is never read as
     poor health. Each row opens the existing chart or list. */
  function newestPoint(k, n) { const p = tstat(k, spanDays(today(), n || 90)).pts; return p.length ? p[p.length-1] : null; }
  function healthAreas() {
    const rows = [], idle = [], t = today();
    const put = (empty, title, html) => (empty ? idle : rows).push(empty ? { title, html } : html);
    // Cardio fitness: the estimate moves slowly, so say the newest value and when it was, plus its direction if known.
    const vo = newestPoint('vo2est'), voX = weekReading('vo2est');
    put(!vo, 'Cardio fitness', weekLink('vopen','activity:vo2est','Cardio fitness', !vo ? (ZN.maxHr(S) ? 'No estimate yet · it needs resting heart rate readings' : 'Add your age or max heart rate to see it') :
      TM.vo2est.fmt(vo.v)+' mL/kg/min · '+(voX.change ? voX.delta : vo.d === t ? 'today' : 'last '+nice(vo.d,true)), badge('heart','rose')));
    // Strength: lifting days this week against the usual week (the previous four).
    const lift7 = tstat('liftSets', spanDays(t,7)).n, lift28 = tstat('liftSets', spanDays(SC.addDays(t,-7),28)).n, lastLift = newestPoint('liftSets');
    const usual = Math.round(lift28/4*10)/10;
    put(!lastLift, 'Strength', weekLink('vopen','activity:liftSets','Strength', !lastLift ? 'No lifting logged yet' :
      (lift7 ? lift7+' lifting day'+(lift7===1?'':'s')+' this week' : 'None this week · last '+nice(lastLift.d,true))+(lift28 ? ' · usually '+usual+' a week' : ''), badge('lift','teal')));
    // Nutrition: what the food log holds this week. Days without a log are unknown, not zero.
    const pr = tstat('protein', spanDays(t,7)), kc = tstat('kcal', spanDays(t,7));
    put(!kc.n, 'Nutrition', weekLink('vopen','food:'+(pr.n ? 'protein' : 'kcal'),'Nutrition', !kc.n ? 'No meals logged this week' :
      (pr.n ? 'Protein '+Math.round(pr.avg)+' g a day · ' : '')+kc.n+' of 7 days logged', badge('food','teal')));
    // Bloodwork and other lab results, newest first.
    const L = CR.labs(S.log), lk = L.length ? areaKeys(areaOf('labs')) : [];
    const newest = L.slice().sort((a,b)=>a.latest.at < b.latest.at ? 1 : -1)[0];
    const nk = newest && (lk.includes(xkey(newest.name, String(newest.latest.unit || '').trim())) ? xkey(newest.name, String(newest.latest.unit || '').trim()) : lk[0]);
    put(!nk, 'Bloodwork', nk ? weekLink('vopen','labs:'+nk,'Bloodwork', L.length+' result'+(L.length===1?'':'s')+' · newest '+newest.name+', '+nice(newest.latest.day,true), badge('flask','aqua')) :
      weekLink('measure-open','','Bloodwork','No lab results logged', badge('flask','aqua')));
    // 0.73: areas with nothing in them yet share one folded row, and each returns to the list once it has a reading.
    const fold = idle.length < 2 ? idle.map(x => x.html).join('') :
      '<details class="area-fold" data-fold="areas-idle"><summary class="simple-row"><span><b>Not started yet <i>· '+idle.length+'</i></b><small>'+
      esc(idle.map(x => x.title).join(', '))+'</small></span>'+ic('down')+'</summary>'+idle.map(x => x.html).join('')+'</details>';
    return '<div class="kicker health-more">Other Areas</div><div class="glass sk-list">'+rows.join('')+fold+'</div>';
  }
  /* One area for the week, the same page for all three: what is being compared, the number, how it compares with the
     usual in words, the seven days as bars with the usual drawn across them, a sentence on what the number is, and one
     way on to the long chart. */
  function weekDetail(k) {
    const x = weekReading(k), sleep = k === 'total', recovery = k === 'hrv';
    const title = sleep ? 'Sleep' : recovery ? 'Recovery' : 'Movement';
    const row = (name,val,note) => '<p class="between"><span>'+esc(name)+(note ? '<i>'+esc(note)+'</i>' : '')+'</span><b>'+esc(val)+'</b></p>';
    const longer = (id,what,unit) => weekLink('vopen',id,what+', longer view','30 days, 90 days or a year, '+unit+' by '+unit);
    let h = '<div class="fhdr"><button class="iconbtn" data-act="vback" aria-label="Back to Health">'+ic('back')+'</button><h2>'+title+'</h2></div><div class="week-view">'+
      '<p class="wk-frame">Your last 7 '+(sleep || recovery ? 'nights' : 'full days')+', compared with your usual.</p>';
    if (sleep) {
      const bed = nightClock(x.a.pts,false), was = nightClock(x.b.pts,false), wake = nightClock(x.a.pts,true), shift = bed != null && was != null ? bed-was : null;
      h += weekBlock(k,x,'Time asleep','a night')+
        '<div class="glass card week-panel">'+row('Your target',hrs(OP.plan(S,today()).sleep)+' a night')+
        row('Bedtime',bed == null ? '–' : clockMin(bed),shift == null ? '' : Math.abs(shift) < 10 ? 'About the same as usual' : Math.abs(shift)+' min '+(shift < 0 ? 'earlier' : 'later')+' than usual')+
        row('Wake time',wake == null ? '–' : clockMin(wake))+'</div>'+weekSource(x,true);
    } else if (recovery) {
      const pulse = weekReading('rhr');
      h += weekBlock(k,x,'HRV','average')+
        '<p class="wk-what">HRV (heart rate variability) is how much the time between your heartbeats varies while you sleep. Higher than your usual tends to mean you are well recovered. A hard day, a short night, alcohol or a cold coming on can lower it for a few nights.</p>'+
        weekBlock('rhr',pulse,'Resting heart rate','average')+
        '<p class="wk-what">Resting heart rate is how slowly your heart beats at full rest overnight. Lower than your usual tends to mean you are well recovered. The same things that lower HRV tend to raise it.</p>'+
        weekSource(x,true);
    } else {
      const goal = OP.plan(S,today());
      h += weekBlock(k,x,'Active calories','a day',goal.cal > 0 ? 'your goal is '+num(goal.cal) : '')+
        '<p class="wk-what">Active calories are what you burn by moving, on top of what your body uses at rest. Today is left out until the day is over.</p>'+weekSource(x,false);
    }
    const related = notice()?.P.held.find(p=>sleep ? p.outcome==='sleep' : recovery ? p.outcome==='hrv' : p.factor==='active');
    h += '<div class="kicker">Look closer</div>';
    if (related) h += weekLink('vpattern',related.k,NT.describe(related).text,'A pattern from your own nights');
    else if (!S.sample) h += weekLink('vtab','patterns','What goes with your '+(sleep ? 'sleep' : recovery ? 'recovery' : 'movement'),'Patterns from your own days and nights');
    if (sleep) h += longer('sleep:total','Time asleep','night');
    else if (recovery) h += longer('recovery:hrv','HRV','night')+longer('recovery:rhr','Resting heart rate','night');
    else h += longer('activity:activeCal','Active calories','day');
    return h+'</div>';
  }
  function viewTrends(days) {
    if (range === 'month' && !tv) return viewMonth();
    if (range === 'month') range = 30;
    sumC = {}; habC = {};
    xmeasures();
    var end = trendEnd(days);
    if (tv && tv.moves) return viewMoves();
    if (tv && tv.area) return viewArea(end);
    if (tv?.week) return weekDetail(tv.week);
    var h = trendHeader(false);
    if (tTab === 'overview') return h + weekOverview();
    if (tTab === 'targets') return h + viewTargets();
    if (tTab === 'patterns') return h + '<p class="pat-frame">What tends to go with your better and worse nights, found in your own records. A pattern is a hint, not proof of cause.</p>' + movesBody(true);
    const subtitle = (end !== today() ? 'Through ' + nice(end, true) + ' · ' : '') + (range === 365 ? 'Yearly' : range + '-day') + ' average, and the change from ' + beforeWords();
    h += '<div class="tfind">' + (tSearch
      ? '<label class="logsearch">' + ic('search') + '<input id="tq" type="search" autocomplete="off" enterkeyhint="search" placeholder="Find a metric" aria-label="Search any metric" value="' + esc(tQ) + '"></label>'
      : '<div><h2>Pinned</h2><span>' + esc(subtitle) + '</span></div>') + rangeSelect() + '</div>';
    return h + '<div id="tlist">' + metricList(end) + '</div>';
  }

  /* Targets: this week, Monday to today, against each target that is set. One line a target: where you are, what the
     target is, and a plain word for how it stands. It replaces the old "Optimization" card. */
  function weekDays() { var t = today(), wd = (new Date(t + 'T12:00:00Z').getUTCDay() + 6) % 7, out = []; for (var i = wd; i >= 0; i--) out.push(SC.addDays(t, -i)); return out; }
  function targetRows() {
    var wk = weekDays(), t = today(), g = OP.plan(S, t), rows = [], left = 7 - wk.length;
    function dayG(d) { return OP.plan(S, d); }
    function add(name, now, goal, o) {
      var st = CL.standing(now, goal, o);
      rows.push({ name: name, st: st, val: o.val, of: o.of, note: o.note || '', word: st.state === 'met' ? 'On target' : st.state === 'none' ? 'No data yet' : st.state === 'behind' ? 'Behind' : o.kind === 'avg' ? 'Close' : (o.left ? o.left(st.left) : 'On pace'), open: o.open });
    }
    // Sleep: the average of the nights recorded this week.
    var nights = tstat('total', wk);
    add('Sleep', nights.avg, g.sleep, { kind: 'avg', val: nights.n ? hrs(nights.avg) + ' a night' : '–', of: hrs(g.sleep), note: nights.n + ' of ' + wk.length + (wk.length === 1 ? ' night' : ' nights'), open: 'sleep:total' });
    // Active calories and steps: the week's total against the sum of each day's own target. Rest days ask for nothing.
    [['activeCal', 'cal', 'Active calories', 'kcal'], ['steps', 'steps', 'Steps', '']].forEach(function (x) {
      var done = 0, n = 0, goal = 0, pace = 0;
      wk.forEach(function (d) { var G = dayG(d), v = TM[x[0]].get(d), rest = G.mode === 'rest'; if (v !== null && v !== undefined && isFinite(v)) { done += v; n++; } if (!rest) { goal += G[x[1]]; if (d !== t) pace += G[x[1]]; } });
      for (var i = 1; i <= left; i++) {
        var future = dayG(SC.addDays(t, i));
        if (!future.rest) goal += future[x[1]];
      }
      if (!goal || (x[0] === 'steps' && !n && noSteps())) return;
      add(x[2], n ? done : null, goal, { pace: pace, val: n ? num(done) + (x[3] ? ' ' + x[3] : '') : '–', of: num(goal), note: n ? 'averaging ' + num(done / n) + ' a day' : '', left: function (l) { return num(l) + ' to go'; }, open: 'activity:' + x[0] });
    });
    if (!S.sample) {
      var rs = wk.map(function (d) { return OP.collect(S, d, scores); }), cardio = rs.reduce(function (a, r) { return a + r.cardio.reduce(function (b, c) { return b + c.min; }, 0); }, 0), lifts = rs.filter(function (r) { return r.lifts.length; }).length;
      var aer = g.aerobic || 150, str = g.strength || 2, frac = (wk.length - 1) / 7;
      add('Cardio', cardio, aer, { pace: aer * frac, val: cardio + ' min', of: aer + ' min', note: g.aerobic ? '' : 'general adult guide', left: function (l) { return Math.round(l) + ' min to go'; }, open: 'activity:exMin' });
      add('Strength days', lifts, str, { pace: str * frac, val: lifts + (lifts === 1 ? ' day' : ' days'), of: String(str), note: g.strength ? '' : 'general adult guide', left: function (l) { return Math.round(l) + ' to go'; } });
      [['protein', 'Protein'], ['fiber', 'Fiber']].forEach(function (x) {
        if (!g[x[0]]) return;
        var values = wk.map(d => confirmedNutrient(d, x[0])).filter(Number.isFinite);
        var a = {n:values.length, avg:values.length ? values.reduce((u,v) => u+v, 0)/values.length : null};
        add(x[1], a.avg, g[x[0]], { kind: 'avg', val: a.n ? Math.round(a.avg) + ' g a day' : '–', of: g[x[0]] + ' g', note: a.n + (a.n === 1 ? ' complete day' : ' complete days'), open: 'food:' + x[0] });
      });
    }
    return { wk: wk, rows: rows };
  }
  function viewTargets() {
    const {rows:goals} = targetRows();
    const main = ['Sleep','Active calories','Protein'].map(name=>goals.find(r=>r.name===name)).filter(Boolean);
    const rest = goals.filter(r=>!main.includes(r));
    const states = { met:'on target', pace:'on pace', behind:'behind', none:'waiting for data' };
    const lead = main.filter(r=>r.name!=='Protein').filter(r=>r.st.state!=='none').map(r=>
      (r.name==='Sleep'?'Sleep':'Movement')+' is '+(r.word==='Close'?'close':states[r.st.state])+'.');
    function goalRow(r) {
      const cls = {met:'ok',behind:'lo',none:'no',pace:'mid'}[r.st.state];
      const body = '<span class="tgh"><b>'+esc(r.name)+'</b><em class="tgp '+cls+'">'+esc(r.word)+'</em></span>'+
        '<span class="tgv"><span><b>'+esc(r.val)+'</b> of '+esc(r.of)+'</span><i>'+esc(r.note)+'</i></span>';
      return r.open ? '<button class="tgrow" data-act="vopen" data-id="'+r.open+'">'+body+'</button>' : '<div class="tgrow">'+body+'</div>';
    }
    let h = '<div class="week-view tgt"><div class="kicker">This week against your targets <i>Monday to today</i></div><h2 class="week-lead">'+
      (lead.join('<br>') || 'Waiting for readings')+'</h2>'+main.map(goalRow).join('')+
      detail('All targets',rest.map(goalRow).join('')+'<p class="small muted">Weekly totals use your plan for each day. Rest days add no movement target.</p>')+
      '<button class="linkbtn" data-act="plan-open">Change my targets</button></div>';
    let extra = '';
    // The last four weeks against the four before, for the numbers that matter most.
    var end = today(), list = spanDays(end, 28), before = spanDays(SC.addDays(end, -28), 28), rows = '';
    ['hrv', 'rhr', 'total', 'sleep', 'activeCal', 'steps', 'weight'].forEach(function (k) {
      // Like with like, as everywhere else on Trends: a change of device is not a change in the person.
      var C = CL.compare(tpoints(k, list), tpoints(k, before)), a = C.a, b = C.b; if (a.n < MIN_T) return;
      var c = b.n >= MIN_T ? tchange(k, a, b) : null, u = unitOf(k), A = areaFor(k);
      rows += '<button class="trow four" data-act="vopen" data-id="' + A[0] + ':' + k + '"><span class="tn">' + esc(TM[k].name) + '</span><span class="was">' + (b.n >= MIN_T ? esc(TM[k].fmt(b.avg)) + ' →' : '') + '</span><b class="tvv">' + esc(TM[k].fmt(a.avg)) + unitTag(u) + '</b>' +
        (c ? '<em class="dx ' + c.tone + '">' + (c.steady ? 'steady' : (c.up ? '↑ ' : '↓ ') + (c.tone === 'up' ? 'better' : c.tone === 'dn' ? 'worse' : esc(c.text))) + '</em>' : '<em class="dx">new</em>') + '</button>';
    });
    if (rows) extra += '<div class="glass card mgrp open"><div class="between tghd"><span class="kicker">Last 4 weeks, compared with the 4 before</span><button class="linkbtn" data-act="vtab" data-id="metrics">All metrics</button></div>' + rows + '</div>';
    return h + detail('Longer trends',extra + moreChecks());
  }

  // Round steps for the left-hand axis of the first chart (8h, 7h, 6h rather than 7.3 h).
  /* Round numbers down the side of a chart. A measure kept in one unit and read in another (weight: kilograms kept,
     pounds shown) gets its lines at round numbers of the unit on the labels, so the axis reads 178, 179, 180 lb and
     not 178.6, 179, 179.5. */
  function axisTicks(k, lo, hi) {
    var sc = TM[k].axScale ? TM[k].axScale() : 1; lo *= sc; hi *= sc;
    var span = hi - lo, cands = k === 'bed' ? [15, 30, 60, 120, 240] : ['total', 'deep', 'rem'].indexOf(k) >= 0 ? [0.25, 0.5, 1, 2, 4] : null, step, out = [];
    if (cands) step = cands.filter(function (c) { return span / c <= 4; })[0] || cands[cands.length - 1];
    else { var p = Math.pow(10, Math.floor(Math.log(span / 3) / Math.LN10)), f = span / 3 / p; step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
    var lines = function (st) { var o = []; for (var v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) o.push((Math.round(v * 1e6) / 1e6 + 0) / sc); return o; }; // + 0: never "-0"
    out = lines(step);
    /* One line says nothing about scale (a water chart from 40 to 95 fl oz got a single "50"). Go one round step
       finer, 10 to 5 to 2 to 1, until there are two, as long as the labels can still tell the lines apart. */
    for (var tries = 0; !cands && out.length < 2 && tries < 3; tries++) {
      var p10 = Math.pow(10, Math.floor(Math.log(step) / Math.LN10 + 1e-9)), f10 = Math.round(step / p10);
      step = f10 >= 10 ? 5 * p10 : f10 >= 5 ? 2 * p10 : f10 >= 2 ? p10 : p10 / 2;
      var finer = lines(step), names = axisLabels(k, finer);
      if (names.some(function (t, i) { return names.indexOf(t) !== i; })) break;
      out = finer;
    }
    return out;
  }
  // The labels for those lines. When one of them needs a decimal, they all carry it: "178.5, 179.0, 179.5".
  function axisLabels(k, ticks) {
    var t = ticks.map(function (g) { return axisText(k, g); });
    return t.some(function (x) { return /^-?\d+\.\d$/.test(x); }) ? t.map(function (x) { return /^-?\d+$/.test(x) ? x + '.0' : x; }) : t;
  }
  function axisText(k, v) {
    var m = TM[k];
    if (['total', 'deep', 'rem'].indexOf(k) >= 0) return v < 1 ? Math.round(v * 60) + 'm' : v % 1 ? SC.hm(v * 3600) : v + 'h';
    if (k === 'bed') return clockMin(v).replace(/ [AP]M$/, '');
    return m.ax ? m.ax(v) : m.dec ? v.toFixed(m.dec) : m.fmt(v);
  }
  // One measure drawn large: bars for amounts, a line for levels, the usual range as a band, and a day you can pick.
  // A line breaks where a day has no reading. o.line: always a line; o.left: round labels down the left side;
  // o.still: nothing to touch. o.rest: readings from another source than the average uses (CL.compare): drawn
  // fainter and never joined to the main line, so a change of device shows as what it is and hides no night.
  // 0.88 Moonglass: lines and bars draw in the palette (#skChart in index.html), whatever the metric; `color` is kept for callers.
  function tchart(k, a, list, color, o) {
    o = o || {};
    var m = TM[k], rest = o.rest || [], vals = a.pts.map(function (p) { return p.v; }), seen = vals.concat(rest.map(function (p) { return p.v; })), lo = Math.min.apply(null, seen), hi = Math.max.apply(null, seen), ax = m.ax || m.fmt, bars = m.bar && !o.line;
    if (m.zero) { lo = Math.min(lo, -0.5); hi = Math.max(hi, 0.5); }
    if (bars) lo = Math.min(lo, hi * 0.5);
    if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    var pad0 = (hi - lo) * 0.12; hi += pad0; if (!bars) lo -= pad0;
    if (!m.zero && lo < 0 && Math.min.apply(null, seen) >= 0) lo = 0; // only temperature goes below zero: no "-1 h" of sleep debt
    var W = 328, H = 170, X0 = o.left ? 40 : 0, X1 = o.left ? W - 2 : W - 44, PW = X1 - X0, n = Math.max(list.length - 1, 1), bw = Math.max(2, PW / list.length - (list.length > 40 ? 1 : 2.4));
    function x(i) { return X0 + (bars ? PW * (i + 0.5) / list.length : 5 + (PW - 10) * i / n); }
    function y(v) { return 8 + (H - 34) * (1 - (v - lo) / (hi - lo)); }
    var svg = '<svg class="tchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.name) + ' over ' + list.length + ' days, ' + (a.n + rest.length) + ' recorded">' + DEFS;
    if (o.area) svg += '<defs><linearGradient id="trend-fill" x2="0" y2="1"><stop stop-color="var(--sk-a2)" stop-opacity=".25"/><stop offset="1" stop-color="var(--sk-a2)" stop-opacity="0"/></linearGradient></defs>';
    if (o.left) { var ticks = axisTicks(k, lo, hi), tl = axisLabels(k, ticks); ticks.forEach(function (g, gi) { svg += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="rgba(255,255,255,.09)"/><text class="ax" x="0" y="' + (y(g) + 3.5).toFixed(1) + '">' + esc(tl[gi]) + '</text>'; }); }
    else [0.1, 0.5, 0.9].forEach(function (f) { var g = lo + (hi - lo) * f; svg += '<line x1="0" x2="' + PW + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '" stroke="rgba(255,255,255,.09)"/><text class="ax" x="' + W + '" y="' + (y(g) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(ax(g)) + '</text>'; });
    if (m.band && a.n >= 7) {
      var sd = Math.sqrt(vals.reduce(function (s, v) { return s + (v - a.avg) * (v - a.avg); }, 0) / (a.n - 1));
      svg += '<rect x="' + X0 + '" y="' + y(a.avg + sd).toFixed(1) + '" width="' + PW + '" height="' + Math.max(1, y(a.avg - sd) - y(a.avg + sd)).toFixed(1) + '" fill="color-mix(in srgb, var(--sk-a1) 12%, transparent)" rx="5"/>';
    }
    if (m.zero) svg += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="rgba(255,255,255,.22)" stroke-dasharray="3 4"/>';
    var pk = null; if (!o.still) a.pts.concat(rest).forEach(function (p) { if (p.d === tvPick) pk = p; });
    if (pk) svg += '<line x1="' + x(pk.i).toFixed(1) + '" x2="' + x(pk.i).toFixed(1) + '" y1="4" y2="' + (H - 24) + '" stroke="rgba(255,255,255,.45)" stroke-dasharray="2 4"/>';
    if (bars) a.pts.concat(rest).forEach(function (p) { var other = rest.indexOf(p) >= 0; svg += '<rect' + (other ? ' class="oth"' : '') + ' x="' + (x(p.i) - bw / 2).toFixed(1) + '" y="' + y(p.v).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, y(lo) - y(p.v)).toFixed(1) + '" rx="' + Math.min(3, bw / 2).toFixed(1) + '" fill="' + (p === pk ? 'var(--aqua)' : 'url(#skChart)') + '" opacity="' + (p === pk ? '.9' : other ? '.32' : !pk ? '.9' : '.5') + '"/>'; });
    else {
      CL.segments(rest).forEach(function (run) {
        if (run.length > 1) svg += '<path class="run oth" d="' + run.map(function (p, j) { return (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1); }).join('') + '" fill="none" stroke="var(--sk-muted)" stroke-opacity=".55" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>';
        run.forEach(function (p) { if (p !== pk && (list.length <= 31 || run.length === 1)) svg += '<circle class="oth" cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="2.3" fill="none" stroke="var(--sk-soft)" stroke-opacity=".7" stroke-width="1.2"/>'; });
      });
      // Each run of consecutive days is its own line, so a day with no reading shows as a gap.
      var runs = CL.segments(a.pts), dots = list.length <= 31 && !o.left;
      runs.forEach(function (run) {
        if (run.length > 1) {
          const path = run.map((p, j) => (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1)).join('');
          if (o.area) svg += contours(path, 3.4, 9);
          svg += '<path class="run" d="' + path + '" fill="none" stroke="' + (o.area ? 'url(#skChart)' : 'url(#gGood)') + '" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>';
        }
        run.forEach(function (p) { if (p !== pk && (dots || run.length === 1)) svg += '<circle cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="2.2" fill="var(--sk-soft)"/>'; });
      });
      if (o.left && a.pts.length) { var lp = a.pts[a.pts.length - 1]; svg += '<circle cx="' + x(lp.i).toFixed(1) + '" cy="' + y(lp.v).toFixed(1) + '" r="3.2" fill="var(--sk-a1)"/>'; }
      if (pk) svg += '<circle cx="' + x(pk.i).toFixed(1) + '" cy="' + y(pk.v).toFixed(1) + '" r="5" fill="#141F38" stroke="#fff" stroke-width="2.5"/>';
    }
    // A second measure laid over the first, dashed, on its own scale: only the shape is comparable.
    if (o.over && o.over.pts.length > 1) {
      var ov = o.over.pts.map(function (p) { return p.v; }), ol = Math.min.apply(null, ov), oh = Math.max.apply(null, ov);
      if (oh - ol < 1e-6) { oh += 1; ol -= 1; }
      CL.segments(o.over.pts).forEach(function (run) {
        if (run.length > 1) svg += '<path class="over" d="' + run.map(function (p, j) { return (j ? 'L' : 'M') + x(p.i).toFixed(1) + ',' + (14 + (H - 46) * (1 - (p.v - ol) / (oh - ol))).toFixed(1); }).join('') + '" fill="none" stroke="var(--peri)" stroke-width="1.6" stroke-dasharray="4 3" stroke-linejoin="round" opacity=".9"/>';
      });
    }
    svg += '<text class="ax" x="' + X0 + '" y="' + (H - 4) + '">' + esc(nice(list[0], true)) + '</text><text class="ax" x="' + X1 + '" y="' + (H - 4) + '" text-anchor="end">' + esc(nice(list[list.length - 1], true)) + '</text>';
    if (pk && pk.i > list.length * 0.18 && pk.i < list.length * 0.8) svg += '<text class="ax on" x="' + x(pk.i).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(nice(pk.d, true)) + '</text>';
    // One invisible column per day takes the touch.
    var cw = PW / list.length;
    if (!o.still) a.pts.concat(rest).forEach(function (p) { svg += '<rect class="hit" data-act="vpick" data-id="' + p.d + '" x="' + (bars ? X0 + cw * p.i : x(p.i) - cw / 2).toFixed(1) + '" y="0" width="' + cw.toFixed(1) + '" height="' + (H - 20) + '" fill="transparent"/>'; });
    return svg + '</svg>';
  }
  var WDN = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  function byWeekday(a) {
    var g = [[], [], [], [], [], [], []];
    a.pts.forEach(function (p) { g[new Date(p.d + 'T12:00:00Z').getUTCDay()].push(p.v); });
    return g.map(function (v, i) { return { i: i, n: v.length, avg: v.length ? v.reduce(function (x, y) { return x + y; }, 0) / v.length : null }; });
  }
  /* One metric, the same page for every one of them: the average and the change, the chart (touch a day, lay a second
     metric over it), how to read the comparison, the days worth a look, each recent reading and the weekdays. */
  // Heart rate zones for the period on the chart: minutes in each zone, from workouts that recorded heart rate.
  function zonesCard(end, period=range) {
    var max = ZN.maxHr(S);
    if (!max) return '<div class="glass card"><h2>Heart rate zones</h2><p class="small muted">Zones come from your max heart rate. Add your age or your measured max under Settings → Goals and units.</p><button class="btn ghost" data-act="xset" data-id="you">Set max heart rate</button></div>';
    var from = SC.addDays(end, -(period - 1)), sp = ZN.span(S, from, end), R = ZN.ranges(max), tot = sp.mins.slice(1).reduce(function (x, y) { return x + y; }, 0);
    var h = '<div class="glass card"><div class="between"><h2>Heart rate zones</h2><span class="small muted">Max ' + max + ' bpm</span></div>';
    if (!sp.sessions) return h + '<p class="small muted">No workouts with heart rate in this period. Zones need a workout recorded in Health Connect with heart rate during it; Lumen never estimates them from calories.</p></div>';
    h += '<div class="zbar" role="img" aria-label="' + ZN.NAMES.map(function (n, i) { return n + ' ' + Math.round(sp.mins[i + 1]) + ' minutes'; }).join(', ') + '">' + [1, 2, 3, 4, 5].map(function (i) { var w = tot ? sp.mins[i] / tot * 100 : 0; return w > 0 ? '<span class="z' + i + '" style="width:' + w.toFixed(1) + '%"></span>' : ''; }).join('') + '</div>';
    h += '<div class="zlist">' + [5, 4, 3, 2, 1].map(function (i) { var r = R[i - 1]; return '<div class="zrow"><span class="zdot z' + i + '"></span><span class="k"><b>' + ZN.NAMES[i - 1] + '</b><i>' + r[0] + (r[1] ? '–' + r[1] : '+') + ' bpm</i></span><b>' + Math.round(sp.mins[i]) + ' min</b></div>'; }).join('') + '</div>';
    return h + '<p class="small muted" style="margin-top:8px">' + sp.sessions + (sp.sessions === 1 ? ' workout' : ' workouts') + ' with heart rate, ' + esc(nice(from, true)) + ' to ' + esc(nice(end, true)) + '. Below zone 1: ' + Math.round(sp.mins[0]) + ' min.</p></div>';
  }
  function chartLinks() {
    const choices = pins();
    const links = choices.map(k => '<button class="line" data-act="vopen" data-id="' + esc(areaFor(k)[0] + ':' + k) + '">' +
      '<span class="k">' + esc(TM[k].name) + '</span>' + (tv.m === k ? ic('check') : CHEV) + '</button>').join('');
    return (links ? '<details class="trend-links pinned"><summary>Pinned metrics' + ic('down') + '</summary>' + links + '</details>' : '') +
      '<button class="trend-fold" data-act="vbrowse">All metrics' + CHEV + '</button>';
  }
  function viewArea(end) {
    var A = areaOf(tv.area) || AREAS[0], keys = areaKeys(A), k = TM[tv.m] ? tv.m : keys.filter(function (x) { return tstat(x, spanDays(end, range)).n >= MIN_T; })[0] || keys[0];
    if (!k) { tv = null; return viewTrends(dayList()); }
    tv.m = k;
    var m = TM[k], pinned = pins().indexOf(k) >= 0, L = changeLead(k, end, A), a = L.a, list = L.list;
    let h = trendHeader(true);
    h += '<div class="tfind metric-title"><h2>' + esc(m.name) + '</h2>' +
      '<button class="iconbtn star' + (pinned ? ' on' : '') + '" data-act="vstar" data-id="' + esc(k) + '" aria-pressed="' + pinned + '" aria-label="' + (pinned ? 'Unpin metric' : 'Pin metric') + '">' + ic('star') + '</button>' + rangeSelect() + '</div>';
    if (MEAN[k]) h += '<p class="mwhat">' + esc(MEAN[k]) + '</p>';
    h += L.html + L.chart;
    if (k === 'z2Min' || k === 'z45Min') h += zonesCard(end);
    if (!a.n) return h + chartLinks() + moreIn(A, k, end);
    var sd = a.n >= 7 ? Math.sqrt(a.pts.reduce(function (s, p) { return s + (p.v - a.avg) * (p.v - a.avg); }, 0) / (a.n - 1)) : null;
    h += '<div class="row2 onebtn"><button class="btn ghost" data-act="vcmp">' + (tv.cmp && TM[tv.cmp] ? 'vs ' + esc(TM[tv.cmp].name) : 'Compare with…') + '</button><button class="btn ghost" data-act="vmoves">What affects it</button></div>';

    // The picked day: its number, what was logged, and a way into that day.
    var rest = L.rest || [], pk = null; a.pts.concat(rest).forEach(function (p) { if (p.d === tvPick) pk = p; });
    if (pk) {
      var off = rest.indexOf(pk) >= 0 ? 'from ' + srcName(pk.src) + ', so not in the average' : sd !== null && m.band ? (pk.v > a.avg + sd ? 'above your usual range' : pk.v < a.avg - sd ? 'below your usual range' : 'in your usual range') : pk.v > a.avg ? 'above this period\'s average' : pk.v < a.avg ? 'below this period\'s average' : 'right on the average';
      var es = LS.forDay(S, pk.d).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo' && !CR.isHistory(e); }), t = new Date(pk.d + 'T12:00:00Z');
      h += '<div class="glass card pick"><div class="between"><span class="k"><span class="kicker">' + WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate() + '</span><b class="pv">' + esc(m.fmt(pk.v)) + unitTag(unitOf(k)) + '</b><i>' + esc(cap(off)) + '</i></span>' +
        '<button class="chip aq" data-act="vday" data-id="' + pk.d + '">Open day' + ic('chev') + '</button></div>' +
        (es.length ? '<div class="small muted" style="margin:12px 0 8px">Logged that day</div><div class="chips">' + es.slice(0, 5).map(function (e) { return '<span class="chip still">' + esc(fmtEntry(e).name) + ' <i>' + esc(clock(e.at.slice(11))) + '</i></span>'; }).join('') + (es.length > 5 ? '<span class="chip still">' + (es.length - 5) + ' more</span>' : '') + '</div>'
          : '<p class="small muted" style="margin-top:10px">Nothing was logged that day.</p>') + '</div>';
    }

    h += '<details class="trend-links readings"' + (tvPick ? ' open' : '') + '><summary>Highs, lows and each ' + (m.x ? 'reading' : unitWord(k, 1)) + ic('down') + '</summary>';
    // Worth a look: the ends of the range and any weekday pattern. Each line picks its day on the chart.
    var top = a.pts.slice().sort(function (p, q) { return q.v - p.v; }), W = byWeekday(a), full = W.filter(function (w) { return w.n >= 2; });
    var looks = '<button class="line" data-act="vpick" data-id="' + top[0].d + '"><span class="ldot ok"></span><span class="k"><b>' + (m.hi || 'Highest') + ': ' + esc(m.fmt(top[0].v)) + '</b><i>' + esc(nice(top[0].d)) + '</i></span>' + CHEV + '</button>';
    if (a.n > 1) looks += '<button class="line" data-act="vpick" data-id="' + top[top.length - 1].d + '"><span class="ldot bad"></span><span class="k"><b>' + (m.lo || 'Lowest') + ': ' + esc(m.fmt(top[top.length - 1].v)) + '</b><i>' + esc(nice(top[top.length - 1].d)) + '</i></span>' + CHEV + '</button>';
    if (m.band && sd !== null) { var inb = a.pts.filter(function (p) { return Math.abs(p.v - a.avg) <= sd; }).length; looks += '<div class="line"><span class="ldot"></span><span class="k"><b>' + inb + ' of ' + a.n + ' ' + unitWord(k, a.n) + ' in your usual range</b><i>The shaded band on the chart, the middle of this period</i></span></div>'; }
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
    // Each recent reading, newest first. A tap picks it on the chart.
    var last = a.pts.concat(rest).sort(function (p, q) { return p.i - q.i; }).slice(-7).reverse(), U1 = unitWord(k, 1);
    h += '<div class="glass card mgrp open"><div class="between tghd"><span class="kicker">' + (m.x ? 'Each reading' : 'Each ' + U1) + '</span><span class="small muted">Tap one to see what you logged</span></div>' + last.map(function (p) {
      // A reading from the other source is tagged with it, short enough for the narrowest phone: "ring", "ring export".
      var w = rest.indexOf(p) >= 0 ? [srcName(p.src).replace(/^(the|an) /, ''), ''] : sd !== null && m.band ? (p.v > a.avg + sd ? ['above usual', 'flat'] : p.v < a.avg - sd ? ['below usual', 'flat'] : ['in range', '']) : ['', ''], t = new Date(p.d + 'T12:00:00Z');
      return '<button class="trow day' + (p.d === tvPick ? ' on' : '') + '" data-act="vpick" data-id="' + p.d + '"><span class="tn">' + WD[t.getUTCDay()].slice(0, 3) + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate() + '</span><em class="dx ' + w[1] + '">' + esc(w[0]) + '</em><b class="tvv">' + esc(m.fmt(p.v)) + unitTag(unitOf(k)) + '</b></button>';
    }).join('') + '</div>';
    h += L.cmp + moreIn(A, k, end) + '</details>' + chartLinks();
    if (tCmp) h += cmpSheet(k, list);
    return h;
  }
  function moreIn(A, k, end) {
    var sib = areaKeys(A).filter(function (x) { return x !== k && latestOf(x, end); });
    return sib.length ? '<div class="kicker">More in ' + A[1] + '</div><div class="chips mchips">' + sib.map(function (x) { return '<button class="chip" data-act="vmeasure" data-id="' + esc(x) + '">' + esc(TM[x].name) + '</button>'; }).join('') + '</div>' : '';
  }
  // Pick a second metric to lay over the chart: any metric with at least two readings in these days.
  function cmpSheet(k, list) {
    var h = '';
    AREAS.forEach(function (A) {
      var ks = areaKeys(A).filter(function (x) { return x !== k && tstat(x, list).n >= 2; });
      if (ks.length) h += '<div class="kicker">' + A[1] + '</div><div class="chips">' + ks.map(function (x) { return '<button class="chip' + (tv.cmp === x ? ' on' : '') + '" data-act="vcmpset" data-id="' + esc(x) + '">' + esc(TM[x].name) + '</button>'; }).join('') + '</div>';
    });
    return '<div class="sheetwrap in"><button class="dim" data-act="vcmpset" data-id="" aria-label="Close"></button><div class="sheet" role="dialog"><div class="grab"></div>' +
      '<div class="shead"><span class="k"><b>Compare with…</b><i>The second line is dashed and uses its own scale</i></span><button class="sk-close" data-act="vcmpset" data-id="">Cancel</button></div>' +
      (tv.cmp ? '<button class="btn ghost" data-act="vcmpset" data-id="none">Stop comparing</button>' : '') + (h || '<p class="small muted">Nothing else has two readings in these days.</p>') + '</div></div>';
  }

  // What moves your numbers: one line a finding, opened to see the two sides. The wording stays careful on purpose.
  /* One row per day, kept until the next save (save() empties the cache): Patterns asks for 56, 91 and 120 days of the
     same rows in one draw, and building a row reads that day's whole log and its scores. Nothing changes a row once made. */
  function historyRows(n) {
    return OP.days(today(),n).map(d=>cache['row:'+d] || (cache['row:'+d]=OP.collect(S,d,scores)));
  }
  // The day-pair comparisons behind Patterns, worked out once per save and day (the slowest thing Trends draws).
  function patternItems() {
    const k='pat:'+today();
    if (!cache[k]) {
      cache[k]=OP.patterns(historyRows(91));
      // Temperature rows are worked out in °C; with US units their numbers are read in °F like everywhere else.
      if (S.units === 'us') cache[k].forEach(item => item.results.forEach(r => { if (r.unit === '°C') { ['a','b','diff','spread'].forEach(f => { if (Number.isFinite(r[f])) r[f]=Math.round(r[f]*180)/100; }); r.unit='°F'; } }));
    }
    return cache[k];
  }
  function detail(title, body) {
    return '<details class="more"><summary>'+esc(title)+'</summary>'+body+'</details>';
  }
  function line(title,text) {
    return '<div class="line observation"><span class="k"><b>'+esc(title)+'</b><i>'+esc(text)+'</i></span></div>';
  }
  function planCard() {
    const g=OP.plan(S,today());
    // Label and unit are one string in OP.goals ("Sleep · hours"); the unit is shown quieter beside the label.
    const field=k=>{ const [name,lo,hi]=OP.goals[k], p=name.split(' · ');
      return fld(esc(p[0].replace('Active calories','Active'))+(p[1]?' <i>'+esc(p[1])+'</i>':''),inp('goal-'+k,g[k],' type="number" inputmode="decimal" min="'+lo+'" max="'+hi+'" step="any"'+(OP.goals[k][3]?'':' placeholder="Off"'))); };
    const daily=['sleep','cal','steps'], rest=Object.keys(OP.goals).filter(k=>!daily.includes(k));
    const cw=calWeight();
    return kick('Daily targets')+'<div class="glass card"><div class="grid3">'+daily.map(field).join('')+'</div>'+
      toggle('xstepauto',stepAutoOn(),'Adaptive step goal',stepAutoOn() ? stepAutoText()+'. Typing your own step goal turns it off.' : 'Starts a little above your recent days and climbs 500 a week when you meet it, up to '+fmtNum(MV.stepCap(+S.hrAge||null))+'.')+'</div>'+
      kick('Optional targets')+'<div class="glass card"><p class="hint first">Leave one blank to keep it off.</p><div class="grid2">'+rest.map(field).join('')+'</div>'+
      '<button class="btn" data-act="plan-save">Save goals</button><p class="hint center">Changes apply from today.</p></div>'+
      kick('Body')+'<div class="glass card">'+line('Weight for ring calories',wShown(cw.kg)+' · '+(cw.from==='log' ? 'from your log, '+nice(cw.day,true) :
        cw.from==='typed' ? (cw.day ? 'typed in ring settings, '+nice(cw.day,true) : 'typed in ring settings') : 'a default until you log your weight'));
  }
  function planSave() {
    const g={};
    for (const [k,[name,lo,hi,def]] of Object.entries(OP.goals)) {
      const v=val('goal-'+k);
      if (!v && !def) continue;
      if (!v || !Number.isFinite(+v) || +v<lo || +v>hi || (['strength','steps'].includes(k) && !Number.isInteger(+v))) {
        toast('Check '+name+' ('+lo+'–'+hi+')'); return;
      }
      g[k]=+v;
    }
    (S.plans ||= {})[today()]=g;
    const fixed=stepAutoOn() && S.stepAuto?.goal && g.steps!==S.stepAuto.goal;
    if (fixed) S.stepAuto=Object.assign({},S.stepAuto,{on:false});
    const profile=QZ.profile(S);
    (profile.wind ||= {}).need=g.sleep*3600;
    cache={}; if (saveNow()) { render(); toast(fixed ? 'Goals saved. Your step goal is now fixed.' : 'Goals saved from today'); }
  }
  // Nutrients running short over the last four weeks of confirmed days. Shown once there is enough to say anything.
  function gapCard(d) {
    const G=OP.nutrientGaps(S,d,28);
    if (G.confirmed<3) return G.confirmed ? '<p class="small muted">Nutrient patterns show after 3 days marked "All food logged" in the last 4 weeks ('+G.confirmed+' so far).</p>' : '';
    const fmt=x=>(x>=100?fmtNum(Math.round(x)):x);
    const rows=G.items.map(x=>line((x.kind==='low'?'Low: ':'Over: ')+x.label,'avg '+fmt(x.avg)+' '+x.unit+' a day · '+x.pct+'% of '+x.refName+' ('+fmt(x.ref)+' '+x.unit+') · '+x.n+' days')).join('');
    const head=G.items.length ? G.items.slice(0,3).map(x=>(x.kind==='low'?'low ':'high ')+x.label.toLowerCase()).join(', ') : 'nothing short';
    return detail('Nutrients, last 4 weeks · '+head,(rows||'<p class="small">Nothing runs short or over on average across '+G.confirmed+' confirmed days.</p>')+
      '<p class="small muted">From '+G.confirmed+' days marked "All food logged". A nutrient counts only on days where every food had a value for it. Compared with your own target where set, else the FDA Daily Value. A food record can point to a gap; only a blood test shows a deficiency.</p>');
  }
  function foodCoverage(d,s) {
    if (!s.foods) return '';
    const done=!!S.foodComplete?.[d], g=OP.plan(S,d);
    const rows=s.nutrients.filter(n=>n.n || g[n.key] || n.supp).map(n=>{
      const complete=done && n.n===s.foods, sp=n.supp||0, all=Math.round((n.total+sp)*10)/10;
      // With a target, say what is left instead of making you subtract. On a partial log it is "so far".
      // Supplements count toward it, and say how much they gave.
      const t=g[n.key], rest=t && (n.n || sp) ? Math.round((t-all)*10)/10 : null;
      return line(n.label+' · '+(n.n || sp ? all+' '+n.unit:'unknown'),n.n+'/'+s.foods+' foods'+(sp?' · '+IG.fmtAmt(sp)+' '+n.unit+' from supplements':'')+
        (t?' · target '+t+' '+n.unit:'')+(rest===null?'':rest>0?' · '+rest+' '+n.unit+' to go':' · target met')+(!complete?' · partial'+(rest>0?', so far':''):''));
    });
    return detail('Nutrition · '+(done?'day confirmed':'partial log'),
      '<p class="small muted">Only confirmed days with values for every food count toward nutrient targets.</p>'+rows.join('')+
      '<button class="btn ghost" data-act="food-complete">'+(done?'Reopen food log':'All food logged for this day')+'</button>');
  }
  function peopleHistory(week) {
    const counts=new Map(), totals=[];
    for (const row of week) {
      const note=LS.forDay(S,row.d).find(e=>e.src==='review' && e.kind==='evening' && e.type==='note');
      if (!note) continue;
      if (Number.isFinite(note.socialMin)) totals.push(note.socialMin);
      for (const name of QZ.names(note.people)) {
        const key=name.toLowerCase();
        const p=counts.get(key)||{name,days:0};
        p.days++;
        counts.set(key,p);
      }
    }
    if (!counts.size && !totals.length) return '';
    const time=totals.length ? line('Time with others',totals.reduce((n,t)=>n+t,0)+' min across '+totals.length+' of 7 days with a duration') : '';
    const names=[...counts.values()].sort((a,b)=>b.days-a.days).map(p=>line(p.name,p.days+(p.days===1?' day logged':' days logged'))).join('');
    return detail('People · last 7 days',time+names);
  }
  // Under Targets: the slower checks, each named for the question it answers.
  function moreChecks() {
    if (S.sample) return '';
    const rows=historyRows(56), week=rows.slice(-7);
    const series=OP.benchmarks(rows,S.units==='us');
    const amt=p=>p.unit==='reps' ? p.amount+' reps' : mmss(p.amount*60000)+' '+p.unit; // a pace reads 4:13, not 4.22
    const details=series.map(x=>line(x.label,x.points.map(p=>nice(p.d,true)+' · '+amt(p)+(p.ratio?' · '+p.ratio+'× body weight':'')).join(' → '))).join('');
    const records=LS.ofType(S,'metric').filter(e=>e.day<=today()).reverse();
    const history=records.map(e=>line(e.name+' · '+e.value+' '+(e.unit||''),[nice(e.day,true)+(e.day.slice(0,4)===today().slice(0,4)?'':', '+e.day.slice(0,4)),e.method,e.reference && 'Reference '+e.reference,e.target && 'Personal target '+e.target].filter(Boolean).join(' · '))).join('');
    const f=OP.forecast(rows);
    return '<div class="glass card"><div class="kicker" style="margin:0 0 4px">More checks</div>'+
      peopleHistory(week)+
      detail('Is the same workout getting easier?',details||'<p class="small muted">Needs two separate days at the same effort and distance or lifting setup. Route and weather can still differ.</p>')+
      detail('Does readiness match my morning energy?',f?line('Average error on '+f.n+' days',f.model+' points with similar readiness vs '+f.base+' with your prior average. Lower error is better.'):'<p class="small muted">Needs 14 prior morning ratings with comparable readiness and 14 later checks. Estimates use only earlier days.</p>')+
      detail('Labs and tests, as logged',history+'<button class="btn ghost" data-act="measure-open">Log a measurement</button>')+'</div>';
  }
  /* ----- patterns that held up, one thing worth repeating, and tonight's forecast (notice.js, docs/PATTERNS.md) -----
     Three kinds of number are kept apart and labelled: Observed (measured), Forecast (an estimate with a range, shown
     only after it has beaten a plain average on nights it had not seen) and Planned target (what the plan asks for). */
  function notice() {
    if (S.sample) return null;
    var P = NT.patterns(S.days, today());
    return { P: P, tip: NT.suggestion(P, S.noticeOff, neverTips()) };
  }
  // One sentence for Today's next step, only when it is about the same thing as the one pattern worth repeating.
  function noticeWhy(factor) {
    var N = notice(), t = N && N.tip;
    if (!t || t.factor !== factor) return '';
    return t.sub.replace(/^You already did on [^.]+\. /, 'Seen in your own nights: ').replace('Seen in your own nights: On', 'Seen in your own nights: on').replace('Seen in your own nights: After', 'Seen in your own nights: after');
  }
  function patternCard(p) {
    var d = NT.describe(p);
    return '<div class="glass card ntp"><span class="kicker"><em class="tagk obs">Observed</em> ' + (p.late.on + p.late.off) + ' later nights</span><h2>' + esc(d.title) + '</h2><p>' + esc(d.text) + '</p>' +
      '<p class="ntsize">' + esc(d.size) + '</p><p class="small muted">' + esc(d.evidence + ' ' + d.caution) + '</p></div>';
  }
  function tipCard(t) {
    var wind = t.factor === 'steady' && (QZ.profile(S).wind || {}).on === false;
    return '<div class="glass card nttip"><span class="kicker">Worth repeating <i>optional</i></span><b>' + esc(t.text) + '</b><i>' + esc(t.sub) + '</i>' +
      '<div class="stepact">' + (wind ? '<button class="btn" data-act="vtipwind">Set a wind-down nudge</button>' : '') + '<button class="linkbtn" data-act="vtipoff">Not now</button></div>' +
      '<p class="small muted">Nothing to log and nothing to test. Lumen keeps checking this against the nights you already record, and drops it if it stops holding.</p></div>';
  }
  function forecastCard() {
    // In the small hours "tonight" is the night already under way, which ends today.
    var last = S.days[today()], under = !(last && last.total > 0) && new Date().getHours() < 4;
    var F = NT.forecast(S.days, today(), undefined, under ? today() : undefined), t = NT.forecastText(F), g = OP.plan(S, today());
    var h = '<div class="glass card ntf"><span class="kicker"><em class="tagk fc">Forecast</em> tonight</span><h2>' + esc(t.head) + '</h2>' + (t.range ? '<p class="ntsize">' + esc(t.range) + '</p>' : '') + '<p class="small muted">' + esc(t.text) + '</p>';
    h += '<div class="ntrows">' +
      '<div><em class="tagk obs">Observed</em><b>' + (last && last.total > 0 ? esc(NT.hm(last.total / 3600)) : '—') + '</b><i>' + (last && last.total > 0 ? 'last night, measured' : 'last night is not in yet') + '</i></div>' +
      (F.status === 'ok' ? '<div><em class="tagk fc">Forecast</em><b>' + esc(NT.hm(F.value)) + '</b><i>tonight, an estimate</i></div>' : '') +
      '<div><em class="tagk plan">Planned</em><b>' + esc(NT.hm(g.sleep)) + '</b><i>' + (S.roadmap && S.roadmap.on && S.roadmap.daily && S.roadmap.daily.sleep ? 'target, this week on your roadmap' : 'target, your sleep goal') + '</i></div></div>';
    return h + '</div>';
  }
  /* ---------- 0.35: personal ranges, best days and sleep shortfall (personal.js) ----------
     Observations from the person's own days, in Trends > Patterns. Nothing here goes on Today. */
  var pOut = 'energy';
  function span(a, b) { return a && b ? PE.niceDay(a) + '–' + PE.niceDay(b) : ''; }
  function outFmt(O, v) { return v === null || v === undefined ? '–' : PE.round(v, O.dec) + (O.unit ? (O.unit === '/5' ? '/5' : ' ' + O.unit) : ''); }
  function personalSection() {
    var rows = historyRows(120), O = PE.OUTCOMES.filter(function (o) { return o.k === pOut; })[0] || PE.OUTCOMES[0];
    var h = '<div class="kicker">Your ranges</div><div class="glass card"><div class="seg" style="margin:0 0 10px">' + PE.OUTCOMES.map(function (o) {
      return '<button class="' + (o.k === O.k ? 'on' : '') + '" aria-pressed="' + (o.k === O.k) + '" data-act="vpout" data-id="' + o.k + '">' + esc(o.name.replace('Overnight ', '').replace('Morning energy', 'Energy')) + '</button>'; }).join('') + '</div>';
    // Worked out once per save and day, like the rows they come from: the page redraws on every fold and outcome tap.
    var pk0 = 'pe:' + O.k + ':' + today(), R = cache[pk0] || (cache[pk0] = PE.ranges(rows, O.k));
    var found = R.filter(function (r) { return r.status === 'range' || r.status === 'plateau'; }), rest = R.filter(function (r) { return found.indexOf(r) < 0; });
    h += found.length ? found.map(function (r) {
      if (r.status === 'plateau') return line(r.exposure.name + ': ' + PE.plateauText(r) + ' or more', 'Below that, ' + O.say + ' averaged ' + outFmt(O, r.rest) + '; above it ' + outFmt(O, r.top) + ', and going further higher added nothing clear · ' + r.n + ' mornings · ' + span(r.from, r.to));
      return line(r.exposure.name + ': ' + PE.rangeText(r), O.name + ' averaged ' + outFmt(O, r.bins[r.best].mean) + ' vs ' + outFmt(O, r.rest) + ' otherwise · ' + r.bins[r.best].n + ' of ' + r.n + ' mornings · ' + span(r.from, r.to));
    }).join('') : '<p class="small">No range stands out for ' + esc(O.say) + ' yet.</p>';
    // 35.3 / 35.5 One thing that looks like it is holding this outcome back, with how it was chosen. Never a list.
    var hid = {}; neverKeys().forEach(function (k) { var m = /^limit:([a-z]+):([a-z]+)$/.exec(k); if (m && m[1] === O.k) hid[m[2]] = 1; });
    var BN = cache[pk0 + ':bn'] || (cache[pk0 + ':bn'] = PE.bottleneck(rows, O.k, { paused: !!((LS.checkin(S, today()) || {}).issue || (S.restDays || {})[today()]), never: hid }));
    if (BN.status === 'one' || BN.reason !== 'weak') h += '<div class="kicker" style="margin-top:14px">One thing to look at</div>';
    if (BN.status === 'one') {
      var bt = PE.bottleneckText(BN), pk = BN.pick, pct = function (v) { return Math.round(v * 100) + '%'; };
      h += '<p class="onething"><span><b>' + esc(bt.title) + '.</b> ' + esc(bt.text) + '</span></p>' +
        detail('Why this one', bt.why.map(function (x) { return '<p class="small muted">' + esc(x) + '</p>'; }).join('') +
          '<p class="small muted">How it was ranked: outside the range lately ' + pct(pk.room) + ', strength of the evidence ' + pct(pk.evidence) + ', how close a typical miss is ' + pct(pk.feasibility) + ', size against your normal spread ' + pct(pk.relevance) + '. An observation from your records, not a forecast, a goal or an experiment.</p>') +
        '<button class="linkbtn" data-act="vlimitoff" data-id="' + O.k + ':' + pk.range.exposure.k + '">Don’t suggest this one</button>';
    } else if (BN.reason !== 'weak') h += '<p class="small muted">' + ({ paused: 'Paused while a symptom is flagged or today is a rest day.',
      recent: 'Too few recent readings to say where you stand against your ranges.', inrange: 'Nothing stands out: most of your recent days already sit in the ranges above.',
      hidden: 'You hid the one that stood out. Settings, Hidden suggestions brings it back.' })[BN.reason] + '</p>';
    if (rest.length) h += detail('Not enough to say · ' + rest.length, rest.map(function (r) { return line(r.exposure.name, r.reason + (r.n ? ' ' + r.n + ' mornings' + (r.from ? ', ' + span(r.from, r.to) : '') + '.' : '')); }).join(''));
    var src = R.filter(function (r) { return r.source; })[0], excl = R.reduce(function (a, r) { return Math.max(a, r.excluded || 0); }, 0);
    h += detail('Why these', '<p class="small muted">Each range is the third of your own values that went with your best ' + esc(O.say) + ', named only when the same third came out best in both the earlier and later half of the last 120 days and stood clear of the others. ' +
      (src ? 'One source only (' + esc(String(src.source)) + ')' + (excl ? '; ' + excl + ' mornings from other sources left out' : '') + '. ' : '') +
      'Days with a symptom flagged are skipped. Other things can explain a link: weekends, travel, illness, a new device. This is what went together for you. It is not proof of what caused it, and not a medical target.</p>');
    h += '</div>';
    // Delayed associations describe explicit answers only.
    var D = PE.delayed(rows.map(r=>{
      if (!r.assumedTags?.length) return r;
      const factors={...r.factors};
      for (const key of r.assumedTags) delete factors[key];
      return {...r,factors};
    }), O.k);
    h += '<div class="kicker">A few days later</div><div class="glass card">';
    if (D.status !== 'ok') h += '<p class="small muted">Needs about 24 mornings with ' + esc(O.say) + ' and the day\'s steps, workouts, caffeine or alcohol.</p>';
    else {
      h += D.held.length ? D.held.map(function (c) {
        var I = c.input, L2 = c.late, when = c.lag === 1 ? 'the next morning' : c.lag + ' days later';
        var what = I.tag ? 'After a day you marked “' + I.tag + '” as happened' : I.factor ? 'After a day with ' + I.name.toLowerCase() : 'After a day with ' + I.name.toLowerCase() + ' above ' + PE.fmt(c.cut, I.fmt);
        return line(what + ', ' + when, O.name + ' ' + outFmt(O, L2.hi) + ' vs ' + outFmt(O, L2.lo) + ' in the later days it was checked on · ' + (L2.nHi + L2.nLo) + ' mornings · ' + span(c.from, c.to));
      }).join('') : '<p class="small">Nothing held up 1 to 3 days later.</p>';
      h += detail('How this is checked', '<p class="small muted">Lumen looked at ' + D.tried + ' combinations (steps, active calories, workout minutes, caffeine and alcohol' + (D.tags ? ', and your ' + D.tags + ' most-answered tag' + (D.tags === 1 ? '' : 's') + ' as happened against didn’t happen, unanswered days left out' : '') + ', each 1, 2 and 3 days before). It picked ' + D.candidates + ' from the earlier half of your days and kept only those the later half showed again by a clear margin. The rest are too close to call. A link is not proof of what caused it.</p>');
    }
    h += '</div>';
    var B = PE.bestDays(rows, 'energy');
    h += '<div class="kicker">Your best days</div><div class="glass card">';
    if (B.status !== 'ok') h += '<p class="small muted">' + esc(B.reason) + '</p>';
    else {
      var clear = B.inputs.filter(function (x) { return x.status === 'clear'; });
      h += '<p class="small">Your top ' + B.best + ' mornings by morning energy (rated ' + PE.round(B.cut, 1) + '/5' + (B.cut < 5 ? ' or higher' : '') + '), against ' + B.typical + ' typical mornings of the same kind · ' + span(B.from, B.to) + '.</p>';
      h += line('Weekends', B.weekendBest + ' of ' + B.best + ' best mornings · ' + B.weekendTypical + ' of ' + B.typical + ' typical. Each best day is compared with typical days that are also ' + 'weekdays or also weekends.');
      h += clear.length ? clear.map(function (x) { return line(x.name, PE.fmt(x.best, x.fmt) + ' on best days · ' + (x.diff > 0 ? 'more' : 'less') + ' than typical by ' + PE.fmt(Math.abs(x.diff), x.fmt === 'mid' ? 'min' : x.fmt) + ' · ' + x.n + ' best days'); }).join('')
        : '<p class="small">Nothing clearly sets your best days apart yet.</p>';
      var unclear = B.inputs.filter(function (x) { return x.status !== 'clear'; });
      if (unclear.length) h += detail('No clear difference · ' + unclear.length, unclear.map(function (x) { return line(x.name, x.status === 'few' ? 'Too few best days with it (' + x.n + ')' : 'Within the day-to-day spread · ' + x.n + ' best days'); }).join(''));
    }
    h += '</div>';
    var F = PE.shortfall(rows, 14);
    h += '<div class="kicker">Sleep against your plan · last 14 nights</div><div class="glass card">';
    if (F.status !== 'ok') h += '<p class="small muted">' + esc(F.reason) + '</p>';
    else {
      h += line(F.short ? PE.fmt(F.short, 'hm') + ' short' : 'No shortfall', F.nShort + ' of ' + F.measured + ' measured nights under your ' + PE.fmt(F.plan, 'hm') + ' plan · ' + span(F.from, F.to));
      h += line('Average', PE.fmt(F.avg, 'hm') + ' a measured night' + (F.earlier ? ' · first week ' + PE.fmt(F.earlier, 'hm') + ', second week ' + PE.fmt(F.later, 'hm') : ''));
      if (F.missing) h += '<p class="small muted">' + F.missing + (F.missing === 1 ? ' night has' : ' nights have') + ' no reading and ' + (F.missing === 1 ? 'is' : 'are') + ' not counted as short or long.</p>';
      h += '<p class="small muted">Longer nights are not subtracted from short ones. This is a measurement, not a medical judgment, and it does not change your training.</p>';
    }
    return h + '</div>';
  }
  function noticeSection(N) {
    var P = N.P, rest = P.list.filter(function (p) { return p.status !== 'held'; });
    var h = '<div class="kicker">Patterns that held up</div>';
    if (P.held.length) h += P.held.map(patternCard).join('');
    else h += '<div class="glass card ntp"><h2>None yet</h2><p class="small">Lumen checks ' + P.list.length + ' things about your nights, such as a steady bedtime or an active day. It reports one only after it shows up in your earlier nights and then again, clearly, in later ones. None has passed that test so far.</p>' +
      '<p class="small muted">There is nothing to do. It keeps checking as nights arrive.</p></div>';
    if (N.tip) h += tipCard(N.tip);
    h += forecastCard();
    if (rest.length) h += '<div class="glass card">' + detail('Checked, nothing to report · ' + rest.length, rest.map(function (p) { var d = NT.describe(p); return line(d.title, d.text + ' ' + d.evidence); }).join('') +
      '<p class="small muted">The list of things looked for is short and fixed, and the bar goes up with each one, so a chance result is less likely to get through.</p>') + '</div>';
    return h;
  }
  function linkedTiming(r) {
    if (!r.linked?.length) return '';
    const text=r.linked.map(x=>x.label+' was logged at least 30 minutes '+x.direction+
      ' in '+x.n+' of '+r.n+' pairs.').join(' ');
    return '<p class="small muted">'+esc(text)+' These comparisons can’t tell which change mattered.</p>';
  }
  function assumptionNote(item) {
    return item.assumed ? ' · '+item.assumed+' assumed, '+(item.count+item.other-item.assumed)+' logged' : '';
  }
  function patternSummary(items) {
    const best=OP.highlight(items,QZ.profile(S).goals);
    if (!best) {
      const recorded=items.filter(item=>['Dinner','Eating window','Last movement log','Last caffeine'].includes(item.name));
      if (!recorded.length) return '';
      const ready=items.some(item=>item.results.length);
      const progress=recorded.map(x=>x.name.toLowerCase()+' on '+(x.count+x.other)+(x.count+x.other===1?' day':' days')).join(', ');
      return '<div class="glass card"><h2>'+(ready?'No clear pattern yet':'Building your history')+'</h2>'+
        '<p class="small">Lumen compares similar days to see what goes with better sleep, energy and recovery. It reports a link once it has shown up 14 times, in both your older and your newer days.</p>'+
        '<p class="small muted">Recorded so far: '+esc(progress)+'. There is nothing for you to change. It keeps checking.</p></div>';
    }
    const {item,result:r}=best;
    const timed=!['Eating window','Movement minutes'].includes(item.name);
    const cut=timed?clockMin(Math.floor(item.cut)):OP.round(item.cut)+' min';
    const label=timed?'After '+cut:'Over '+cut;
    const value=v=>r.metric==='Sleep'?SC.hm(v*60):v+(r.unit==='/5'?'/5':' '+r.unit);
    const change=r.metric==='Sleep'?(r.diff>0?'longer':'shorter'):(r.diff>0?'higher':'lower');
    const metric=r.metric==='energy'?'Latest energy rating':r.metric;
    const amount=Math.abs(r.diff)+(r.unit==='/5' || r.unit==='points'?(Math.abs(r.diff)===1?' point':' points'):' '+r.unit);
    const when=['Sleep','HRV','Overnight heart rate'].includes(r.metric)?'overnight':'the next day';
    const what=lcFirst(item.name);
    return '<div class="glass card brief"><div class="kicker">One pattern that keeps showing up</div>'+
      '<h2 class="df-name">'+esc(item.name+' and '+(metric==='HRV'?metric:metric.toLowerCase()))+'</h2>'+
      '<p>'+esc(cap(metric)+' averaged '+amount+' '+change+' '+when+' when '+what+' was '+(timed?'after '+cut:'over '+cut)+'.')+'</p>'+
      line(label,value(r.a))+line((timed?'By ':'Up to ')+cut,value(r.b))+
      (linkedTiming(r)||'<p class="small muted">Seen in '+r.n+' pairs of similar days, in both your older and your newer days. Other differences between those days could still explain it.</p>')+'</div>';
  }
  function viewMoves() {
    let h='<div class="fhdr"><button class="iconbtn" data-act="vback" aria-label="Back to '+(tv?.fromToday?'Today':'Health')+'">'+ic('back')+'</button><h2>What affects your numbers</h2></div>'+
      '<p class="small muted">What your own nights and days show. Two things moving together is not proof of cause. There is nothing for you to test or change.</p>';
    return h+movesBody();
  }
  /* 0.82: the comparison list shows its numbers the way the rest of the app does: time as 8h 29m, the sleep
     midpoint as a clock time, whole steps, weight in the shown unit, one decimal elsewhere. Only the wording
     changes; the comparison is the same. */
  var PATNAME = { latency: 'Time to fall asleep', awake: 'Awake time', deep: 'Deep sleep', light: 'Light sleep', REM: 'REM sleep' };
  function patName(m) { return PATNAME[m] || cap(m); }
  function patUnit(u) { return u === '/5' ? ' of 5' : u === '/min' ? ' a minute' : u === '%' ? '%' : u ? ' ' + u : ''; }
  function patRound(v, unit) {
    var a = Math.abs(v);
    return unit === '°C' || unit === '°F' ? Math.round(a * 100) / 100 : unit === 'min' || unit === 'steps' || unit === 'kcal' || a >= 100 ? Math.round(a) : Math.round(a * 10) / 10;
  }
  // bare: without its unit, for the first of two values that share one ("47.7 against 46.4 ms").
  function patNum(v, unit, bare) {
    if (!Number.isFinite(v)) return '';
    if (unit === 'min after 18:00') return QZ.clock12(v + 1080);
    if (unit === 'min' && Math.abs(v) >= 60) return SC.hm(Math.round(v) * 60);
    if (unit === 'kg' || unit === 'cm') return toShow({ unit: unit }, v) + (bare ? '' : ' ' + LS.shownUnit(unit, S.units));
    var r = patRound(v, unit);
    return (v < 0 && r ? '−' : '') + fmtNum(r) + (bare ? '' : patUnit(unit));
  }
  function patAmount(d, unit) {
    if (unit === 'min after 18:00') return Math.round(Math.abs(d)) + ' min';
    if (unit === 'kg' || unit === 'cm') return (Math.round(Math.abs(S.units === 'us' ? LS.toUS(d, unit) : d) * 10) / 10) + ' ' + LS.shownUnit(unit, S.units);
    return fmtNum(patRound(d, unit)) + (unit === '/5' ? ' points' : patUnit(unit));
  }
  function patDiff(d, unit) {
    var t = patAmount(d, unit);
    if (!parseFloat(t.replace(/,/g, ''))) return 'no difference';
    return unit === 'min after 18:00' ? t + (d > 0 ? ' later' : ' earlier') : (d > 0 ? '+' : '−') + t;
  }
  function movesBody(tagsRow) {
    let h='';
    const tags = tagsRow ? '<div class="pat-links">'+weekLink('au-discover','','Discoveries','How your nights compare after each tag you log',badge('spark','teal'))+'</div>' : '';
    if (S.sample) return '<p>Personal comparisons stay off in sample mode.</p>'+tags;
    const N = notice();
    const primary = N.P.held.find(p=>p.k===tv?.pattern) || N.P.held[0];
    let hero = '';
    if (primary) {
      const desc = NT.describe(primary), late = primary.late;
      const sleep = primary.outcome === 'sleep', steady = primary.factor === 'steady';
      const value = v=>sleep ? hrs(v) : Math.round(v)+' ms';
      const amount = sleep ? minDiff(primary.diff) : Math.round(Math.abs(primary.diff))+' ms';
      const row = (label,n,avg)=>'<p class="between"><span>'+label+' · '+n+' nights</span><b>'+value(avg)+'</b></p>';
      hero = '<div class="glass card week-panel"><div class="kicker">'+(sleep?'Time asleep':'Overnight HRV')+
        '</div><strong class="week-value">'+(primary.diff>0?'+':'−')+amount+'</strong><h2 class="df-name">'+esc(desc.text)+'</h2>'+
        row(steady?'Steady bedtime':'Active days',late.on,late.onMean)+row('Other',late.off,late.offMean)+
        detail('See comparison','<p>'+esc(desc.size)+'</p><p>'+esc(desc.evidence)+'</p>')+'</div>'+
        '<p class="small muted">Other factors may play a role.</p>';
    }
    h+=noticeSection(N);
    h+=personalSection();
    h+='<div class="kicker">Everything Lumen compared</div>';
    const items=patternItems();
    const summary = patternSummary(items);
    if (!hero) hero = summary || '<h2>Building your history</h2><p class="muted">No consistent pattern yet.</p>';
    else h += summary;
    h+='<div class="glass card">'+detail('How comparisons work','<p class="small muted">Lumen pairs up similar days: no more than three weeks apart, both weekdays or both weekend days, the same travel situation and the same source for the result. In each pair one thing differs, such as a later dinner, and Lumen looks at the night or day that followed. A result needs at least seven pairs. It counts as held only when your older and your newer days agree and the gap is bigger than chance usually makes.</p>'+
      '<p class="small muted">Days with no answer and days you flagged with a symptom are left out. A tag you set as recurring or occasional is assumed on days you did not answer, and what you actually logged always wins. With this many comparisons some will still be flukes, so read each one as a hint.</p>')+'</div>';
    if (!items.length) h += '<p>Waiting for comparable days.</p>';
    const pending=items.filter(x=>!x.results.length);
    for (const item of items.filter(x=>x.results.length)) {
      const time=['Last food','First food','Last movement log','Dinner','Last caffeine','Breathing session'].includes(item.name);
      const cutText=patNum(item.cut,['Eating window','Time with others','Movement minutes','Previous sleep'].includes(item.name)?'min':'');
      const split=item.binary?'Yes, compared with no':item.gap?'More than '+Math.floor(item.cut)+' min before bed, compared with closer to bed':time?'After '+QZ.clock12(Math.floor(item.cut))+', compared with that time or earlier':'Above '+cutText+', compared with '+cutText+' or below';
      const lead=item.results.find(r=>r.repeated && ['Sleep','Morning energy','energy','Readiness','HRV'].includes(r.metric) && r.diff!==0);
      const takeaway=lead&&patDiff(lead.diff,lead.unit)!=='no difference'?'<p class="small">'+esc(patName(lead.metric)+' averaged '+patAmount(lead.diff,lead.unit)+(lead.diff>0?' higher':' lower')+
        (item.binary?' the day after a yes.':time?' after a later time.':item.gap?' with more time before bed.':' after a higher amount.'))+'</p>'+linkedTiming(lead):'';
      const body=item.results.map(r=>line(patName(r.metric)+' · '+patDiff(r.diff,r.unit),
        patNum(r.a,r.unit,!/^min/.test(r.unit))+' against '+patNum(r.b,r.unit)+' · '+r.n+' pairs of similar days · '+(r.repeated?'held in both your older and newer days':'too close to call'))).join('');
      const timingNote=item.gap?'<p class="small muted">The gap can change because bedtime moved, the log moved, or both. Times use the local clock.</p>':'';
      h+='<div class="glass card">'+detail(item.name+' · '+item.results.length+' comparisons',
        line(split,item.count+(item.count===1?' day':' days')+' against '+item.other+' · '+item.excluded+' left out'+assumptionNote(item))+timingNote+takeaway+body+(item.reason?'<p class="small muted">'+esc(item.reason)+'</p>':''))+'</div>';
    }
    if (pending.length) h+='<div class="glass card">'+detail('Still gathering · '+pending.length,pending.map(x=>line(x.name,x.reason+' '+x.count+(x.count===1?' day':' days')+' against '+x.other+'.'+assumptionNote(x))).join(''))+'</div>';
    // On the Patterns tab the tag comparisons are one row under the lead, so there is one way to them.
    return hero + tags + '<details class="more" id="more-patterns"><summary>More patterns</summary>'+h+'</details>';
  }
  function trendAct(a, id) {
    if (a === 'vweek') { tv = {week:id}; haptic(); render(true); return true; }
    if (a === 'vpattern') { tv = {pattern:id,parent:tv}; tTab = 'patterns'; haptic(); render(true); return true; }
    if (a === 'vsearch') {
      tSearch = !!tv || tTab !== 'metrics' || !tSearch;
      tv = tvPick = null; tTab = 'metrics'; tQ = '';
      haptic(); render(true);
      if (tSearch) document.getElementById('tq')?.focus?.();
      return true;
    }
    if (a === 'vall') {
      tAll = !tAll; haptic(); render();
      if (tAll) document.getElementById('metric-groups')?.scrollIntoView?.({block:'start'});
      return true;
    }
    if (a === 'vbrowse') {
      tv = tvPick = null; tTab = 'metrics'; tSearch = false; tQ = ''; tAll = true;
      haptic(); render(true);
      document.getElementById('metric-groups')?.scrollIntoView?.({block:'start'});
      return true;
    }
    if (a === 'vopen') {
      const ix = id.indexOf(':'), area = id.slice(0, ix), m = id.slice(ix + 1);
      sheet = null;
      if (tab !== 'trends') go('trends');
      if (range === 'month') range = 30;
      xmeasures();
      tv = { area, m, parent:tv?.week ? tv : tv?.parent }; tvPick = null; tCmp = false;
      // Keep the selected window, including for pinned measurements and labs.
      haptic(); render(true); return true;
    }
    if (a === 'vlastweek') { cur = today(); haptic(); go('today', null, { page: 'lastweek', back: 'trends' }); return true; }
    if (a === 'vtab') { tTab = id; tv = tvPick = null; tQ = ''; tSearch = tAll = false; haptic(); render(true); return true; }
    if (a === 'vgrp') { tOpen[id] = !tOpen[id]; haptic(); render(); return true; }
    if (a === 'vstar') { var P = pins(), at = P.indexOf(id); if (at >= 0) P.splice(at, 1); else P.unshift(id); S.trendPins = P.slice(0, 6); save(); haptic(); render(); toast(at >= 0 ? 'Removed from the top of Health' : 'Kept at the top of Health'); return true; }
    if (a === 'vcmp') { tCmp = true; haptic(); render(); return true; }
    if (a === 'vcmpset') { tCmp = false; if (id === 'none') delete tv.cmp; else if (id) tv.cmp = id; haptic(); render(); return true; }
    if (a === 'vlimitoff') {
      var lp = String(id).split(':'), lo = PE.OUTCOMES.filter(function (o) { return o.k === lp[0]; })[0], le = PE.EXPOSURES.filter(function (e) { return e.k === lp[1]; })[0];
      if (lo && le) neverHide('limit:' + id, le.name.replace(' the day before', '') + ' for ' + lo.say);
      return true;
    }
    if (a === 'vtipoff') {
      var nt = notice(), ntk = nt && nt.tip ? nt.tip.k : '', ntl = nt && nt.tip ? nt.tip.title : '';
      S.noticeOff = { k: ntk, until: SC.addDays(today(), 14) }; save(); haptic(); render();
      if (ntk) toastUndo('Hidden for two weeks', function () { neverHide('tip:' + ntk, ntl); }, 'Never suggest'); else toast('Hidden for two weeks');
      return true;
    }
    if (a === 'vtipwind') { openSet('wind'); return true; }
    if (a === 'vpout') { pOut = id; haptic(); render(); return true; }
    if (a==='vmoves' && tab==='today') { go('trends',{moves:true,fromToday:true,page:met && met.page==='all' ? {page:'all'} : null}); return true; }
    if (a === 'vmoves') { tv = null; tTab = 'patterns'; tvFind = null; haptic(); render(true); return true; }
    if (a==='vback' && tv?.fromToday) { go('today', null, tv.page || null); return true; }
    if (a === 'vback') {
      tv = tv?.parent || null;
      if (tv?.week) tTab = 'overview';
      tvPick = null; tCmp = false; haptic(); render(true); return true;
    }
    if (a === 'vmeasure') { tv.m = id; delete tv.cmp; tvPick = null; haptic(); render(true); return true; }
    if (a === 'vpick' && tab === 'today' && met) { met.pick = met.pick === id ? null : id; haptic(); render(); return true; }
    if (a === 'vpick') { tvPick = tvPick === id ? null : id; haptic(); render(); return true; }
    if (a === 'vfind') { tvFind = tvFind === id ? null : id; haptic(); render(); return true; }
    if (a === 'vday') { if (S.days[id]) { cur = id; go('today'); } else openLogDay(id); return true; }
    return false;
  }

  // The wind-down nudge: times from the person's own nights.
  function windCard() {
    var w = QZ.windDown(S, today()), W = QZ.profile(S).wind || {}, on = W.on !== false;
    var h = '<div class="glass card solo" id="wind">';
    h += toggle('xwind', on, 'Nudge me to start winding down', 'One notification each evening. Tapping it opens a 4-7-8 breathing session.');
    if (!w.fromRing && !QZ.setupDone(S)) return h + '<p class="hint">Lumen times it from your nights once it has 5 nights of ring data, or from the bedtime you give in setup.</p></div>';
    if (on) {
      h += '<div class="bigline"><b>' + esc(QZ.clock12(w.at)) + '</b><i>for bed by ' + esc(QZ.clock12(w.target)) + '</i></div>';
      h += '<div class="field"><span>How long before bed</span><div class="chips">' + [30, 45, 60, 90].map(function (n) {
        return '<button class="chip' + (w.lead === n ? ' on' : '') + '" data-act="xwindlead" data-id="' + n + '">' + n + ' min</button>'; }).join('') + '</div></div>';
      h += '<details class="more how"><summary>How it\'s timed</summary><p class="small muted">' + (w.fromRing ? 'From your last ' + w.nights + ' nights: you usually fall asleep around ' + QZ.clock12(w.bed) + ' and wake around ' + QZ.clock12(w.wake) + '. Your sleep plan is ' + QZ.hmLen(w.need) + '. Estimated sleep in this window is '+QZ.hmLen(w.expected)+'.'
        : 'From the times in setup, until Lumen has 5 nights of ring data.') + (w.short ? ' That is more than your usual bedtime allows, so Lumen aims a little earlier, an hour at most.' : '') + '</p></details>';
    }
    return h + '</div>';
  }
  // Settings: a short list of rows, each opening its own page, so only one thing shows at a time.
  // Reached from the gear on Today; the tab keeps its old name 'data'. setSub is the open page.
  var setSub = null, setFrom = null;
  // Settings opens from the gear on Today, Roadmap or Trends (or a row that leads to one of its pages) and goes back there.
  function toSettings(k) { if (tab !== 'data') setFrom = { tab: tab, met: met, tv: tv }; go('data'); if (k && SETPAGES[k]) { setSub = k; render(true); } }
  function leaveSettings() { var f = setFrom || { tab: 'today' }; setFrom = null; go(f.tab, f.tab === 'trends' ? f.tv : null, f.tab === 'today' ? f.met : null); }
  function kick(t) { return '<div class="kicker setkick">' + esc(t) + '</div>'; }
  function srow(k, title, status, icon, color) {
    return '<button class="srow" data-act="xset" data-id="' + k + '">' + (icon ? badge(icon, color, true) : '') + '<span><b>' + esc(title) + '</b>' + (status ? '<i>' + esc(status) + '</i>' : '') + '</span>' + CHEV + '</button>';
  }
  var SETPAGES = { you: 'Goals and units', mode: 'Day mode', floor: 'Daily floor', alerts: 'Reminders and nudges', wind: 'Wind-down nudge', dice: 'Pick one for me', away: 'Away', ring: 'Ring', hc: 'Health Connect', food: 'Food', export: 'Export and backup', hidden: 'Hidden suggestions', about: 'How scores work' };
  // The ring's state at the top of Settings: paired or not, battery, last sync, and the one thing worth doing next.
  function ringTop() {
    var r = ringInfo;
    if (!hasNative() || S.sample) return '';
    var b = r && r.battery !== undefined && r.battery >= 0 ? Math.min(100, r.battery) : null;
    if (r && r.paired) return '<div class="glass card rtop"><button class="rk" data-act="xset" data-id="ring">' + badge('ringi', 'aqua') + '<span><b>Ring</b><i>' +
      esc(ringBusy ? ringMsg || 'Syncing' : r.pendingTransfer ? 'Readings received · save pending' : ringError ? 'Last sync did not finish' : r.lastSync ? 'Synced ' + ago(r.lastSync) : 'Not synced yet') + '</i></span>' + tag('Paired', 'ok') + (b === null ? '' : '<span class="tag ' + (b < 20 ? 'rose' : 'mut') + ' bpct">' + b + '%</span>') + '</button>' +
      '<div class="row2"><button class="btn" data-act="ringsync"' + (ringBusy ? ' disabled' : '') + '>' + ic('sync') + (ringBusy ? 'Syncing…' : 'Sync now') + '</button>' +
      (r.keySaved ? '<button class="btn ghost" data-act="xset" data-id="ring">' + ic('key') + 'Key saved</button>' : '<button class="btn ghost warnb" data-act="ringkeysave">' + ic('key') + 'Save ring key</button>') + '</div></div>';
    var paused = r && r.pendingPair, st = S.ringSetup ? rsetup().step : 0;
    return '<div class="glass card rtop"><button class="rk" data-act="xset" data-id="ring">' + badge('ringi', 'aqua') + '<span><b>Ring</b><i>' +
      (paused ? 'Pick up at step 4, pairing' : st > 0 ? 'Setup is at step ' + Math.min(st, 4) + ' of 5' : 'Five short steps, about five minutes') + '</i></span>' + tag(paused ? 'Setup paused' : 'Not paired', paused ? 'peri' : 'mut') + '</button>' +
      '<button class="btn" data-act="xset" data-id="ring">' + (paused ? 'Resume setup' : st > 0 ? 'Continue setup' : 'Set up the ring') + '</button></div>';
  }
  function viewData(days) {
    if (setSub && SETPAGES[setSub]) return viewSetPage(setSub, days);
    setSub = null;
    var h = '<div class="hdr sethdr"><button class="iconbtn" data-act="setback" aria-label="Back">' + ICON.prev + '</button><h1>Settings</h1></div>';
    var P = QZ.profile(S), w = QZ.windDown(S, today()), wOn = (P.wind || {}).on !== false;
    if (undoRestore) h+='<button class="btn ghost" data-act="restore-undo">Undo restore</button>';
    h += ringTop();
    h += kick('Your day');
    var pool = HB.dicePool(S, HB.today(S)).length, nd = HB.settings(S).diceNudge;
    h += '<div class="glass card slist">' +
      srow('you', 'Goals and units', (QZ.setupDone(S) ? 'Set ' + nice(P.setupAt.slice(0, 10), true) : 'Not set up yet') + ' · ' + (S.units === 'us' ? 'US units' : 'Metric'), 'target', 'teal') +
      srow('mode', 'Day mode', MODES[dayMode()][0] + ' today', dayMode() === 'focus' ? 'sun' : MODES[dayMode()][2], dayMode() === 'push' ? 'rose' : dayMode() === 'mvd' ? 'aqua' : dayMode() === 'rest' ? 'peri' : 'teal') +
      (function () { var fs = floorState(); return fs ? srow('floor', 'Daily floor', fs.left.length ? fs.left.length + ' of ' + fs.F.length + ' left today' : 'Done today. That\'s a win.', 'check', 'aqua') : QZ.setupDone(S) ? '' : srow('floor', 'Daily floor', 'Not set up yet', 'check', 'aqua'); })() +
      srow('away', 'Away', awayText() || 'Off · for a trip or a drill weekend', 'flag', 'peri') + '</div>';
    h += kick('Reminders');
    h += '<div class="glass card slist">' +
      srow('alerts', 'Reminders and nudges', alertsText(), 'bell', 'aqua') +
      srow('wind', 'Wind-down nudge', !wOn ? 'Off' : (w.fromRing || QZ.setupDone(S)) ? 'On, at ' + QZ.clock12(w.at) : 'On, once Lumen knows your sleep times', 'moon', 'violet') +
      srow('dice', 'Pick one for me', pool + ' in the dice today · ' + (nd ? 'nudge after ' + (nd === 60 ? 'an hour' : nd + ' min') : 'no nudge'), 'dice', 'aqua') + '</div>';

    h += kick('Data');
    var r = ringInfo, st = hcStatus(), cs = LS.combos(S);
    var ringS = S.sample ? 'Sample data' : r && r.paired ? 'Paired' + (r.pendingTransfer ? ', save pending' : r.lastSync ? ', synced ' + ago(r.lastSync) : '') : r && r.pendingPair ? 'Setup paused' : days.length ? days.length + ' days from an export' : 'Not set up yet';
    var hcS = !st ? '' : !st.available ? 'Needs Android 14' : !st.granted.length ? (hcWasOn() ? 'Access turned off · tap to allow again' : 'Not allowed yet') : (S.hcLast ? 'Imported ' + nice(S.hcLast.at.slice(0, 10), true) : 'Allowed') + (S.hcAuto !== false ? ' · logs workouts and steps' : '');
    if (hasNative() && foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    var foodS = (hasNative() ? (foodNet ? 'Online search on' : 'Offline only') + ' · ' : '') + (function (n) { return n + (n === 1 ? ' usual' : ' usuals'); })(LS.quick(S, 'food', 500).length + cs.length);
    var exS = [gh && gh.folder ? (S.exportAuto ? 'Folder kept up to date' : 'Folder chosen') : '', gh && gh.net ? 'GitHub on' : ''].filter(Boolean).join(' · ') || 'Save a backup or export';
    // The ring card on top is the one door to the ring page; the row here only stands in when that card can't show.
    h += '<div class="glass card slist">' + (hasNative() && !S.sample ? '' : srow('ring', 'Ring', ringS, 'ringi', 'aqua')) + (st ? srow('hc', 'Health Connect', hcS, 'heart', 'rose') : '') + srow('food', 'Food', foodS, 'food', 'teal') +
      srow('export', 'Export and backup', exS, 'folder', 'peri') + '</div>';

    h += kick('About');
    var nh = neverKeys().length;
    h += '<div class="glass card slist">' + srow('hidden', 'Hidden suggestions', nh ? nh + ' hidden for good' : 'None hidden', 'ban', 'peri') + srow('about', 'How scores work', 'Methods and sources', 'info', 'aqua') + '</div>';
    h += '<p class="small muted setfoot">Lumen ' + esc(L.version) + ' · ' + ((gh && gh.net) || foodNet ? 'internet on only for ' + [gh && gh.net ? 'GitHub export' : '', foodNet ? 'food search' : ''].filter(Boolean).join(' and ') : 'internet off') + ' · data stays on this phone</p>';
    return h;
  }
  /* ----- Away: a date range with its own usual tags and quiet reminders. Changes suggestions only, never logs. ----- */
  function awayText() {
    var a = S.away, t = today();
    if (!a || !a.from || (a.to && a.to < t)) return '';
    return (a.from > t ? 'From ' + nice(a.from, true) : 'Away now') + (a.to ? ' until ' + nice(a.to, true) : ', until you say you are back');
  }
  var awayDraft = null;
  function awayPage() {
    var a = S.away || {}, t = today(), on = !!awayText(), f = awayDraft || { from: on ? a.from : t, to: on ? a.to || '' : '' };
    var h = '<div class="glass card solo"><p class="hint first">For a trip or a drill weekend. While it is on, the tag screen offers your away usuals and the reminders you pick below stay quiet. Nothing is logged for you.</p>';
    if (on) h += '<p class="awon">' + ic('flag') + '<b>' + esc(awayText()) + '</b></p>';
    h += '<div class="pairrow">' + fld('From', '<input id="aw-from" type="date" value="' + esc(f.from) + '">') + fld('Until <i>optional</i>', '<input id="aw-to" type="date" value="' + esc(f.to) + '">') + '</div>';
    h += '<button class="btn" data-act="awsave">' + (on ? 'Save dates' : 'Start away') + '</button>';
    if (on) h += '<button class="btn ghost" data-act="awback">I\'m back home</button>';
    h += '</div>';
    var tags = (a.tags || ['Away']), names = LS.tagNames(S).concat(tags).filter(function (n, i, l) { return l.map(function (x) { return x.toLowerCase(); }).indexOf(n.toLowerCase()) === i; });
    h += '<div class="hsec"><span class="kicker">Usual tags while away</span><span>Your home usuals: ' + esc(LS.usualTags(S).join(', ') || 'none yet') + '</span></div>';
    h += '<div class="glass card"><div class="chips">' + names.map(function (n, i) {
      var sel = tags.some(function (x) { return x.toLowerCase() === n.toLowerCase(); });
      return '<button class="chip' + (sel ? ' on' : '') + '" aria-pressed="' + sel + '" data-act="awtag" data-id="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>' +
      '<div class="inrow">' + '<input id="aw-tag" class="inbox" maxlength="40" autocomplete="off" placeholder="Another tag" aria-label="Another tag">' + '<button class="btn ghost" data-act="awtagadd">Add</button></div></div>';
    var mute = a.mute || [], rows = [];
    LS.items(S, 'habit').filter(function (x) { return !x.archived && (x.remind || []).length; }).forEach(function (x) { rows.push([x.id, (x.emoji ? x.emoji + ' ' : '') + x.name, 'Habit reminder', 'check']); });
    LS.items(S, 'supplement').filter(function (x) { return x.remind && !x.paused; }).forEach(function (x) { rows.push([x.id, x.name, x.med ? 'Medication reminder' : 'Supplement reminder', 'pill']); });
    h += '<div class="hsec"><span class="kicker">Quiet while away</span><span>' + (rows.length ? 'Switch one on and it stays quiet on away days' : '') + '</span></div>';
    h += rows.length ? '<div class="glass card slist">' + rows.map(function (r) { var q = mute.indexOf(r[0]) >= 0; return setTog(r[3], q ? 'peri' : 'aqua', r[1], q ? 'Quiet while away' : r[2] + ', as usual', 'awmute', r[0], q); }).join('') + '</div>'
      : '<div class="glass card"><p class="muted small">No habits or supplements have reminders yet.</p></div>';
    return h;
  }
  function awayAct(a, id) {
    var A = S.away = S.away || { tags: ['Away'], mute: [] };
    if (!A.tags) A.tags = ['Away']; if (!A.mute) A.mute = [];
    var fr = val('aw-from'), to = val('aw-to');
    if (document.getElementById('aw-from')) awayDraft = { from: fr, to: to };
    if (a === 'awsave') {
      if (!/^\d{4}-\d\d-\d\d$/.test(fr)) { toast('Pick the first day away'); return true; }
      if (to && (!/^\d{4}-\d\d-\d\d$/.test(to) || to < fr)) { toast('The last day comes after the first'); return true; }
      A.from = fr; A.to = to || ''; awayDraft = null; save(); toast(awayText() || 'Saved');
    } else if (a === 'awback') {
      var t = today(); if (A.from >= t) { A.from = ''; A.to = ''; } else A.to = SC.addDays(t, -1);
      awayDraft = null; save(); toast('Welcome back. Home usuals from today.');
    } else if (a === 'awtag') {
      var i = A.tags.map(function (x) { return x.toLowerCase(); }).indexOf(String(id).toLowerCase());
      if (i >= 0) A.tags.splice(i, 1); else A.tags.push(LS.tagName(id)); save();
    } else if (a === 'awtagadd') {
      var n = LS.tagName(val('aw-tag')); if (!n) { toast('Type a tag first'); return true; }
      if (A.tags.map(function (x) { return x.toLowerCase(); }).indexOf(n.toLowerCase()) < 0) A.tags.push(n); save();
    } else if (a === 'awmute') {
      var j = A.mute.indexOf(id); if (j >= 0) A.mute.splice(j, 1); else A.mute.push(id); save();
    } else return false;
    render(); return true;
  }
  /* ----- Reminders and nudges: bundling, move nudges, the morning ring read. Handed to the phone by bgConfig(). ----- */
  function bgS() {
    var B = S.bg = S.bg && typeof S.bg === 'object' ? S.bg : {};
    if (!B.move) B.move = { on: false, after: 60, from: 540, to: 1260, steps: 50 };
    if (!B.morning) B.morning = { on: false, at: 450, summary: false };
    if ([0, 5, 10, 15].indexOf(B.bundle) < 0) B.bundle = 5;
    // 0.51: a short ring read every 30 minutes in the day, for daytime stress and the heart-rate-at-rest nudge.
    if (!B.hr) B.hr = { on: true, from: 480, to: 1260 };
    return B;
  }
  function bgConfig() {
    var B = bgS(), busy = S.workout ? Date.now() + 4 * 3600e3 : 0;
    // Away with reminders muted keeps move nudges quiet too.
    var away = !!awayText() && S.away && (S.away.mute || []).length > 0 && S.away.from <= today();
    var bpm = null; try { bpm = hrAlertBpm(); } catch (e) { bpm = null; }
    return { move: { on: !!B.move.on && !away, after: B.move.after, from: B.move.from, to: B.move.to, steps: B.move.steps }, morning: { on: !!B.morning.on, at: B.morning.at, summary: !!B.morning.on && !!B.morning.summary }, busyUntil: busy,
      hr: { on: !!B.hr.on && !!(ringInfo && ringInfo.paired), from: B.hr.from, to: B.hr.to, bpm: bpm || 0, alert: !!B.hr.on && !!bpm && !away } };
  }
  // The heart rate at which sitting still for 15 minutes or more earns a nudge, from your own still daytime heart rate
  // (daytime.js). Null until the ring has given a few days of daytime readings.
  function hrAlertBpm() {
    var d = today(), rest = null, hs = [];
    for (var i = 0; i < 14; i++) { var r = S.days[SC.addDays(d, -i)]; var v = r ? restHR(r) : null; if (v) hs.push(v); }
    if (hs.length) rest = hs.sort(function (a, b) { return a - b; })[hs.length >> 1];
    return DT ? DT.alertBpm(S.days, d, rest) : null;
  }
  function alertsText() {
    var B = bgS(), p = [];
    p.push(B.bundle ? 'Bundled within ' + B.bundle + ' min' : 'Not bundled');
    if (B.move.on) p.push('move nudge after ' + (B.move.after === 60 ? 'an hour' : B.move.after + ' min'));
    if (B.morning.on) p.push('ring read at ' + QZ.clock12(B.morning.at));
    if (B.hr.on) p.push('heart rate at rest');
    return p.join(' · ');
  }
  function alertsPage() {
    var B = bgS(), st = {}; try { st = hasNative() ? call('bgStatus') || {} : {}; } catch (e) { st = {}; }
    function seg(act, opts, cur) { return '<div class="seg">' + opts.map(function (o) { return '<button data-act="' + act + '" data-id="' + o[0] + '"' + (cur === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>'; }
    function how(text) { return '<details class="more how"><summary>How it works</summary><p class="hint first">' + text + '</p></details>'; }
    var paired = !!(ringInfo && ringInfo.paired), needRing = '<p class="hint warn">' + ic('info') + 'Pair the ring first. Until then there is nothing to read.</p>';
    var h = kick('All reminders') + '<div class="glass card"><div class="field first"><span>Bundle reminders that are due close together</span>' +
      seg('xalbundle', [[0, 'Off'], [5, '5 min'], [10, '10 min'], [15, '15 min']], B.bundle) + '</div>' +
      '<p class="hint">' + (B.bundle ? 'Reminders due within ' + B.bundle + ' minutes of each other arrive as one notification with one sound. Each keeps its own Done or Taken button.' : 'Every reminder arrives on its own.') + '</p></div>';
    h += kick('Movement') + '<div class="glass card">' + toggle('xalmove', B.move.on, 'Nudge me after sitting still', 'One nudge when you have not moved for a while.');
    if (B.move.on) {
      h += '<div class="field"><span>After</span>' + seg('xalafter', [[45, '45 min'], [60, '1 hour'], [90, '90 min'], [120, '2 hours']], B.move.after) + '</div>';
      h += '<div class="pairrow">' + fld('From', '<input id="al-from" type="time" value="' + hm2(B.move.from) + '">') + fld('Until', '<input id="al-to" type="time" value="' + hm2(B.move.to) + '">') + '</div><button class="btn ghost slim" data-act="xalhours">Save hours</button>';
      if (hasNative() && st.stepSensor === false) h += '<p class="hint warn">' + ic('info') + 'This phone has no step counter, so nudges can\'t run.</p>';
      else if (hasNative() && !st.activityPerm) h += '<p class="hint warn">' + ic('info') + 'Needs Physical activity permission.</p><button class="btn ghost" data-act="xalmoveask">Allow</button>';
    }
    h += how('Uses the phone\'s own step counter, checked every 15 minutes in the hours you set. One nudge, then none for the same stretch again. Nothing is logged from it. Quiet during a workout you started in Lumen and while Away mutes reminders.') + '</div>';
    h += kick('Morning') + '<div class="glass card">' + toggle('xalmorning', B.morning.on, 'Read the ring each morning', 'Last night is waiting when you open Lumen.');
    if (B.morning.on) {
      h += '<div class="inrow">' + fld('After', '<input id="al-morning" type="time" value="' + hm2(B.morning.at) + '">') + '<button class="btn ghost" data-act="xalmtime" aria-label="Save time">Save</button></div>';
      if (st.lastMorning) h += '<p class="hint">Last morning read ' + esc(nice(LS.localStamp(new Date(+st.lastMorning)).slice(0, 10), true)) + ' at ' + esc(clock(LS.localStamp(new Date(+st.lastMorning)).slice(11))) + '.</p>';
      if (!paired) h += needRing;
    }
    // 0.37: one notification after the morning read with sleep, readiness and the next step. Off until switched on.
    h += toggle('xalsum', !!(B.morning.on && B.morning.summary), 'Morning summary notification', 'Sleep, readiness and your one next step, after the morning read.');
    h += how('The morning read is one short Bluetooth read a day, after the time you set. If the ring is out of reach it tries again every 20 minutes until noon. The summary is worked out on this phone the same way as Today. Turning the summary on also turns on the morning read.') + '</div>';
    h += kick('Heart rate') + '<div class="glass card">' + toggle('xalhr', !!B.hr.on, 'Heart rate up while sitting still', 'Offers two minutes of slow breathing when it stays high.');
    if (B.hr.on) {
      var thr = null; try { thr = hrAlertBpm(); } catch (e) { thr = null; }
      h += '<p class="hint">' + (thr ? 'Right now that means about ' + thr + ' bpm or more while still, from your own readings. It moves as your normal changes.' : 'Lumen needs a few days of daytime readings from the ring to learn your normal first. Until then there are no nudges.') + '</p>';
      h += '<div class="pairrow">' + fld('From', '<input id="al-hfrom" type="time" value="' + hm2(B.hr.from) + '">') + fld('Until', '<input id="al-hto" type="time" value="' + hm2(B.hr.to) + '">') + '</div><button class="btn ghost slim" data-act="xalhrhours">Save hours</button>';
      if (!paired) h += needRing;
    }
    h += how('A short ring read every 30 minutes between the hours you set. When your heart rate has stayed well above your own still normal for 15 minutes or more while you weren\'t moving, one notification offers two minutes of slow breathing. At most once every two hours. The same reads give daytime stress and restorative time.');
    return h + '</div>';
  }
  function alertsAct(a, id) {
    var B = bgS();
    function t(idv) { var m = /^(\d\d):(\d\d)$/.exec(val(idv)); return m ? +m[1] * 60 + +m[2] : null; }
    if (a === 'xalbundle') { B.bundle = [0, 5, 10, 15].indexOf(+id) >= 0 ? +id : 5; toast(B.bundle ? 'Reminders within ' + B.bundle + ' minutes come together' : 'Each reminder comes on its own'); }
    else if (a === 'xalmove') {
      B.move.on = !B.move.on;
      if (B.move.on && hasNative()) callAsync('moveAsk', {}).then(function (o) { if (o && !o.activityPerm) toast('Move nudges need Physical activity permission'); syncPhone(); render(); });
      toast(B.move.on ? 'Move nudges on' : 'Move nudges off');
    }
    else if (a === 'xalmoveask') { callAsync('moveAsk', {}).then(function () { syncPhone(); render(); }); return true; }
    else if (a === 'xalafter') B.move.after = [45, 60, 90, 120].indexOf(+id) >= 0 ? +id : 60;
    else if (a === 'xalhours') {
      var f = t('al-from'), to = t('al-to');
      if (f === null || to === null || f === to) { toast('Pick a start and an end'); return true; }
      B.move.from = f; B.move.to = to; toast('Nudges between ' + QZ.clock12(f) + ' and ' + QZ.clock12(to));
    }
    else if (a === 'xalhr') { B.hr.on = !B.hr.on; if (B.hr.on) askNotify(); toast(B.hr.on ? 'Heart rate nudges on' : 'Heart rate nudges off'); }
    else if (a === 'xalhrhours') {
      var hf = t('al-hfrom'), ht = t('al-hto');
      if (hf === null || ht === null || hf >= ht) { toast('Pick a start and a later end'); return true; }
      B.hr.from = hf; B.hr.to = ht; toast('Ring reads between ' + QZ.clock12(hf) + ' and ' + QZ.clock12(ht));
    }
    else if (a === 'xalmorning') { B.morning.on = !B.morning.on; toast(B.morning.on ? 'The ring will be read each morning' : 'Morning ring read off'); }
    else if (a === 'xalsum') {
      var on = !(B.morning.on && B.morning.summary);
      B.morning.summary = on; if (on) { B.morning.on = true; askNotify(); }
      toast(on ? 'Morning summary on, after the ring read at ' + QZ.clock12(B.morning.at) : 'Morning summary off');
    }
    else if (a === 'xalmtime') {
      var m = t('al-morning');
      if (m === null || m < 240 || m > 660) { toast('Pick a time between 4 and 11 AM'); return true; }
      B.morning.at = m; toast('Ring read after ' + QZ.clock12(m));
    }
    else return false;
    save(); syncPhone(); render(); return true;
  }
  function dicePage() {
    var d = HB.today(S), pool = HB.dicePool(S, d), nd = HB.settings(S).diceNudge, inPool = {};
    pool.forEach(function (p) { inPool[p.id] = 1; });
    var h = '<div class="glass card solo"><p class="hint first">Tap <b>Pick one</b> on the Habits tab and the dice land on one thing to do next: a to-do that is late, due today or has no date, or a habit still open today.</p>' +
      '<div class="field"><span>Nudge me to roll again</span><div class="seg">' + [[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '1 hour']].map(function (o) { return '<button data-act="hdnudge" data-id="' + o[0] + '"' + (nd === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div>' +
      '</div><p class="hint">' + (nd ? 'After “Back to my break”, Lumen sends one reminder ' + (nd === 60 ? 'an hour' : nd + ' minutes') + ' later.' : 'Off: Lumen never reminds you to roll.') + '</p></div>';
    var hs = LS.items(S, 'habit').filter(function (x) { return !x.archived && !x.avoid; }).map(function (x) { return HB.habit(x); });
    h += '<div class="hsec"><span class="kicker">Habits the dice may pick</span><span>' + pool.length + ' things in the dice today</span></div>';
    h += hs.length ? '<div class="glass card slist">' + hs.map(function (H) {
      var timed = H.kind === 'timer' || (H.remind || []).length > 0, on = HB.inDice(H, timed);
      return setTog(H.kind === 'timer' ? 'clock' : H.kind === 'amount' ? 'plus' : 'check', on ? 'aqua' : 'peri', (H.emoji ? H.emoji + ' ' : '') + H.name, on ? (inPool[H.id] ? 'In the dice today' : 'In, when it is open that day') : H.dice ? 'Kept out' : 'Out: it has a timer or a reminder', 'hdicex', H.id, on);
    }).join('') + '</div>' : '<div class="glass card"><p class="muted small">No habits yet.</p></div>';
    return h + '<p class="small muted setfoot">Each to-do has the same switch on its own page. To-dos with a set time and habits to stay away from start out of the dice.</p>';
  }
  function viewSetPage(k, days) {
    var h = '<div class="hdr sethdr"><button class="iconbtn" data-act="setback" aria-label="Back to Settings">' + ICON.prev + '</button><h1>' + esc(SETPAGES[k]) + '</h1></div>';
    if (k === 'floor') {
      var fs = floorState();
      h += '<div class="glass card"><p class="hint first">Your floor is the few things that make a hard day still count. Lumen ticks them off from what you log.</p>';
      if (fs) h += '<div class="subsec"><h2>' + (fs.left.length ? 'Today · ' + fs.left.length + ' of ' + fs.F.length + ' left' : 'Today · done') + '</h2><div class="floor">' + fs.F.map(function (x) { return '<button class="chip' + (x.done ? ' on' : '') + '" data-act="qfloor" data-id="' + x.k + '">' + esc(x.label) + '</button>'; }).join('') + '</div><p class="hint">Tap one to do it now.</p></div>';
      h += '<div class="subsec"><h2>What is in it</h2><p class="hint first">' + (QZ.setupDone(S) ? 'Chosen in setup. Run it again to change your floor.' : 'Setup picks your floor. It takes about a minute.') + '</p><button class="btn ghost" data-act="qstart" data-id="setup">' + (QZ.setupDone(S) ? 'Change my floor' : 'Set up') + '</button></div></div>';
      return h;
    }
    if (k === 'you') {
      // Daily targets, optional targets and the start of Body come from planCard(); Body carries on here.
      h += planCard();
      var mx = ZN.maxHr(S);
      h += '<div class="subsec"><h2>Home altitude</h2><p class="hint first">Blood oxygen and cardio fitness both read lower the higher you live, so Lumen reads them against your altitude.</p>' +
        '<div class="inrow">' + fld('Altitude <i>feet</i>', inp('alt-ft', S.altFt || '', ' type="number" inputmode="numeric" placeholder="e.g. 5,280"')) + '<button class="btn ghost" data-act="xalt">Save</button></div></div>';
      h += '<div class="subsec"><h2>Max heart rate</h2><p class="hint first">Sets your heart rate zones. Use a max you measured if you have one; otherwise your age gives an estimate (208 − 0.7 × age).</p>' +
        '<div class="inrow">' + fld('Measured <i>bpm</i>', inp('hr-max', S.hrMax || '', ' type="number" inputmode="numeric"')) + fld('Or your age', inp('hr-age', S.hrAge || '', ' type="number" inputmode="numeric"')) + '<button class="btn ghost" data-act="xhrmax">Save</button></div>' +
        '<p class="hint">' + (mx ? 'Zones use ' + mx + ' bpm' + (S.hrMax ? ', your measured max.' : ', from your age.') : 'Not set yet, so zones stay hidden.') + '</p></div></div>';
      h += kick('Units and cycle') + '<div class="glass card">' + toggle('units', S.units === 'us', 'US units', 'Pounds, inches and fluid ounces. Lumen saves metric either way, so switching changes nothing you logged.');
      h += toggle('xcycle', cycleOn(), 'Track a menstrual cycle', cycleOn() ? 'On: a Cycle row on Log, your cycle day on Today. Turning it off hides all of it; nothing logged is deleted.' : 'Off: nothing about cycles shows anywhere in Lumen.');
      h += toggle('xglp', glpOn(), 'Log a GLP-1 medication', glpOn() ? 'On: a page for doses and how you feel, on Log and Today. Lumen logs what you enter and never suggests a dose.' : 'Off: nothing about it shows anywhere in Lumen.');
      if (cycleOn()) h += '<div class="subsec"><h2>Stage</h2><p class="hint first">Perimenopause or after menopause adds menopause symptoms to Cycle and a Menopause insights section there. It changes nothing else.</p>' + careChips('xmstage', MN.STAGES, MN.stage(S)) + '</div>';
      h += '</div>';
      h += kick('Setup') + '<div class="glass card"><p class="hint first">' + (QZ.setupDone(S) ? 'Last run ' + esc(nice(QZ.profile(S).setupAt.slice(0, 10), true)) + '. Run it again to change your daily floor, sleep times or quiz reminders.' : 'Not set up yet. It takes about a minute.') + '</p><button class="btn ghost" data-act="qstart" data-id="setup">' + (QZ.setupDone(S) ? 'Run setup again' : 'Set up') + '</button>';
      var qd = S.quickDays || 30;
      h += '<details class="more"><summary>More options</summary><div class="field"><span>Usuals drop off after</span><div class="chips">' + [14, 30, 60, 90].map(function (n) {
        return '<button class="chip' + (qd === n ? ' on' : '') + '" data-act="xquickdays" data-id="' + n + '">' + n + ' days</button>'; }).join('') +
        '</div><p class="hint">A food you have not logged in that long leaves your usuals. It stays in search. Favorites always stay.</p></div></details></div>';
    } else if (k === 'wind') h += windCard();
    else if (k === 'dice') h += dicePage();
    else if (k === 'alerts') h += alertsPage();
    else if (k === 'mode') {
      var md = dayMode();
      h += '<div class="glass card lines"><p class="small muted" style="margin:4px 0 6px">' + esc(modeHint() || 'How hard today? It sets the movement target and what Lumen suggests. It goes back to Normal tomorrow.') + '</p>' +
        ['push', 'focus', 'mvd', 'rest'].map(function (m) { return '<button class="line modeopt' + (m === md ? ' on' : '') + '" data-act="mmode" data-id="' + m + '">' + badge(MODES[m][2], m === 'push' ? 'rose' : m === 'mvd' ? 'aqua' : m === 'rest' ? 'peri' : 'teal', true) + '<span class="k"><b>' + esc(MODES[m][0]) + '</b><i>' + esc(MODES[m][1]) + '</i></span>' + (m === md ? '<span class="tick on">' + ic('check') + '</span>' : '') + '</button>'; }).join('') + '</div>';
    }
    else if (k === 'away') h += awayPage();
    else if (k === 'ring') {
      h += ringCard();
      if (ringWizardOn() || ringBusy || (ringInfo && ringInfo.pendingPair)) return h;
      h += kick('Ring data from a file');
      h += '<div class="glass card"><h2>Ring data export ' + (S.sample ? '<span class="pill">Sample</span>' : days.length ? '<span class="pill ok">On this phone</span>' : '') + '</h2>';
      if (days.length) h += '<p class="muted small">' + days.length + ' days, ' + esc(nice(days[0], true)) + ' ' + days[0].slice(0, 4) + ' to ' + esc(nice(days[days.length - 1], true)) + ' ' + days[days.length - 1].slice(0, 4) + '.' +
        (S.imports.length ? ' Last import ' + esc(S.imports[S.imports.length - 1].at.slice(0, 10)) + '.' : '') + '</p>';
      else h += '<p class="muted small">Nothing yet.</p>';
      h += '<button class="btn ghost" data-act="import">Import ring export</button>';
      if (!days.length) h += '<button class="btn ghost" data-act="sample">Try it with sample data</button>';
      h += '<details id="howto" class="more"><summary>How to get the export</summary><ol class="steps">' +
        '<li>In a browser, sign in to the ring maker\'s membership website.</li><li>Choose Export data, then Request.</li>' +
        '<li>They email a download link. It can take a few days.</li><li>Download the ZIP and open it with Lumen, or tap Import above.</li></ol>' +
        '<p class="small muted" style="margin-top:10px">The maker lets every owner download their data, with or without a membership. Import again any time. Newer data replaces older data for the same days.</p></details>' +
        '<details class="more"><summary>From Gadgetbridge</summary><p class="small">In Gadgetbridge, open Data management from the menu and export the database (or the ZIP). Pick that file with Import above.</p>' +
        '<p class="small muted">Lumen reads nights in bed, heart rate, HRV, blood oxygen and steps from the last 180 days. Sleep stages differ by device, so nights count as time in bed. A night Lumen read from the ring itself is never replaced.</p></details></div>';
      h += sourcesCard();
    } else if (k === 'hc') h += hcCard();
    else if (k === 'food') {
      h += yourDayCard() + foodCard();
      var cs = LS.combos(S);
      h += kick('Usual meals') + '<div class="glass card">' + (cs.length ? cs.map(function (c) {
        return '<div class="row"><span class="k entry"><b>' + esc(c.name) + '</b><i>' + c.foods.length + ' foods' + (c.uses ? ', logged ' + c.uses + (c.uses === 1 ? ' time' : ' times') : '') + '</i></span><button class="x" data-act="xcombodel" data-id="' + esc(c.id) + '" aria-label="Remove">×</button></div>';
      }).join('') : '<p class="hint first">None yet. On the Log, a meal with two foods or more can be saved, and then one tap logs it all.</p>') + '</div>';
    } else if (k === 'export') {
      h += '<div class="glass card"><h2>Backup</h2><p class="muted small">Everything in one file, to keep or to bring back.</p>' +
        '<div class="row2"><button class="btn ghost" data-act="backup">Save backup</button><button class="btn ghost" data-act="restore">Restore</button></div>' +
        (days.length || S.log.length ? '<details class="more"><summary>Delete all data</summary><p class="small muted">Removes everything Lumen has on this phone. Save a backup first.</p><button class="btn danger" data-act="wipe">Delete all data</button></details>' : '') + '</div>';
      h += vaultCard();
      h += exportCard();
    } else if (k === 'hidden') {
      var nk = neverKeys();
      h += '<div class="glass card lines"><p class="small muted">Suggestions you chose never to see again. “Not today” and “Not now” hide one for a while; “Never suggest” in the message that follows puts it here. Your data is not changed either way.</p>';
      if (!nk.length) h += '<p class="muted">Nothing is hidden.</p>';
      nk.forEach(function (key) {
        var v = S.neverSuggest[key], where = key.indexOf('tip:') === 0 || key.indexOf('limit:') === 0 ? 'Health, Patterns' : 'Today, Next';
        h += '<div class="line"><span class="k"><b>' + esc(v.label) + '</b><i>' + where + ' · hidden ' + esc(nice(v.at, true)) + '</i></span><button class="chip" data-act="xunhide" data-id="' + esc(key) + '">Show again</button></div>';
      });
      h += '</div>';
    } else if (k === 'about') {
      h += '<div class="glass card"><p class="small muted">Lumen\'s scores follow published sleep and recovery research. They are close to the ring maker\'s idea but not the same numbers. They are for your own tracking, not medical advice.</p>';
      h += '<p class="small muted">Each part\'s share of its score is shown beside it. A part with no reading that night is left out, and the others share its weight.</p>';
      SC.METHODS.forEach(function (m) { h += '<div class="method"><b>' + esc(m.k) + ' · ' + esc(m.w) + '</b>' + esc(m.t) + '<i>' + esc(m.src) + '</i></div>'; });
      h += '</div>';
    }
    return h;
  }

  /* ---------- log ---------- */
  // Four big tiles, each with its own short screen. Breathing is never typed in: the breathing exercise logs it.
  // Log > Quick add: [type or 'tag', icon, color, short label]
  var QUICK = [['tag', 'flag', 'aqua', 'Tag'], ['water', 'drop', 'aqua', 'Water'], ['caffeine', 'bolt', 'peri', 'Caffeine'], ['alcohol', 'glass', 'rose', 'Alcohol'],
    ['weight', 'scale', 'teal', 'Weight'], ['measure', 'tape', 'violet', 'Body size'], ['note', 'pen', 'violet', 'Journal'], ['metric', 'flask', 'teal', 'Health number']];
  var LOG_ORDER = ['mood', 'food', 'supplement', 'water', 'caffeine', 'alcohol', 'strength', 'cardio', 'weight', 'measure', 'note', 'metric'];
  function shown(f) { return LS.shownUnit(f.unit, S.units); }
  function toShow(f, v) { if (v === undefined || v === null) return ''; var x = S.units === 'us' ? LS.toUS(v, f.unit) : v; return Math.round(x * 10) / 10; }
  // The time an entry made right now carries. After midnight the person's day (it starts at 3 AM unless changed) is
  // still yesterday on the calendar: that entry goes at the very end of that day, not at noon.
  function nowAt(day) { return day === today() ? LS.localStamp(new Date()) : day + 'T12:00'; }
  /* Fields with a short list of likely answers get a dropdown instead of a blank box. The list also holds what
     the person used before, and "Other…" turns it back into a text box for anything else. */
  var PICKS = {
    dose: ['mg', 'mcg', 'g', 'IU', 'mL', 'capsule', 'tablet', 'softgel', 'gummy', 'scoop', 'drop', 'spray', 'puff', 'patch'],
    serving: ['serving', 'g', 'oz', 'ml', 'cup', 'tbsp', 'tsp', 'piece', 'slice', 'bowl', 'can', 'bottle', 'bar', 'scoop'],
    caffeine: ['Coffee', 'Espresso', 'Cold brew', 'Black tea', 'Green tea', 'Matcha', 'Energy drink', 'Soda', 'Pre-workout', 'Caffeine pill'],
    alcohol: ['Beer', 'Wine', 'Spirits', 'Cocktail', 'Cider', 'Hard seltzer'],
    habitUnit: ['min', 'hours', 'times', 'glasses', 'pages', 'steps', 'reps', 'km', 'mi', 'ml', 'oz', 'g']
  };
  // Usual caffeine per drink, filled in when the amount is still empty.
  var CAF_MG = { 'coffee': 95, 'espresso': 64, 'cold brew': 155, 'black tea': 47, 'green tea': 28, 'matcha': 70, 'energy drink': 80, 'soda': 35, 'pre-workout': 200, 'caffeine pill': 200 };
  function pickList(k, type) {
    var base = k === 'cardio' ? CARDIO.map(function (c) { return c[0]; }) : (PICKS[k] || []).slice(), seen = {};
    base.forEach(function (o) { seen[o.toLowerCase()] = 1; });
    var fk = { dose: 'unit', serving: 'unit', caffeine: 'name', alcohol: 'name', cardio: 'activity' }[k];
    if (fk && type) S.log.forEach(function (e) { var v = e.type === type && !e.del && e[fk]; if (v && !seen[String(v).toLowerCase()]) { seen[String(v).toLowerCase()] = 1; base.push(String(v)); } });
    if (k === 'dose') LS.items(S, 'supplement').forEach(function (x) { if (x.unit && !seen[x.unit.toLowerCase()]) { seen[x.unit.toLowerCase()] = 1; base.push(x.unit); } });
    return base;
  }
  function pickSel(id, opts, cur, optional) {
    cur = cur === undefined || cur === null ? '' : String(cur);
    var list = opts.slice(); if (cur && !list.some(function (o) { return o.toLowerCase() === cur.toLowerCase(); })) list.push(cur);
    return '<select id="' + id + '" data-other="1">' + (optional || !cur ? '<option value="">' + (optional ? '—' : 'Choose…') + '</option>' : '') +
      list.map(function (o) { return '<option value="' + esc(o) + '"' + (o.toLowerCase() === cur.toLowerCase() ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') +
      '<option value="__other">Other…</option></select>';
  }
  // "Other…" swaps the dropdown for a text box with the same id, so the form reads it the same way.
  function pickOther(el) {
    var i = document.createElement('input'); i.id = el.id; i.autocomplete = 'off'; i.placeholder = 'Type it'; i.setAttribute('autocapitalize', 'sentences');
    el.parentNode.replaceChild(i, el); i.focus();
  }
  // Every log form ends with a plain date and time, set to today and now; change them to log something earlier.
  function whenField(at) {
    return '<div class="when"><label class="field"><span>Date</span><input id="lf-day" type="date" max="' + calToday() + '" value="' + esc(at.slice(0, 10)) + '"></label>' +
      '<label class="field"><span>Time</span><input id="lf-at" type="time" value="' + esc(at.slice(11)) + '"></label></div>';
  }
  function readWhen(e) {
    var d = val('lf-day'), t = val('lf-at'), base = e ? e.at : flow === 'food' && flowAt ? flowAt : nowAt(logDay || today());
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || d > calToday()) d = base.slice(0, 10);
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) t = base.slice(11);
    // Date and time are the clock's. Between midnight and the day start, a later time with the date left alone means
    // earlier in the day still running (7 AM typed at 1 AM is yesterday's 7 AM), never a time still to come.
    var nowS = LS.localStamp(new Date());
    if (d === nowS.slice(0, 10) && d === base.slice(0, 10) && d + 'T' + t > nowS && LS.dayOf(S, nowS) !== d) d = LS.dayOf(S, nowS);
    return d + 'T' + t;
  }
  function loggedText(e) { return fmtEntry(e).name + ' logged ' + (e.day === today() ? 'at ' : 'for ' + nice(e.day, true) + ', ') + clock(e.at.slice(11)); }
  function fmtEntry(e) {
    if (CR.isCare(e)) return { name: CR.title(e), detail: CR.detail(e) };
    var T = LS.TYPES[e.type], bits = [];
    T.fields.forEach(function (f) {
      var v = e[f.k];
      if (v === undefined || f.k === T.title || f.hide || f.k === 'item' || f.kind === 'j' || f.k === 'variant' || f.k === 'mode') return;
      if (f.kind === 'n') bits.push(f.unit === 'g' || f.unit === 'mg' && e.type === 'food' ? f.label.toLowerCase() + ' ' + v + ' ' + f.unit
        : e.type === 'mood' && (f.k === 'energy' || f.k === 'stress') && CHECKIN[f.k].steps[v - 1] ? CHECKIN[f.k].steps[v - 1]
        : e.type==='mood' && CHECKIN[f.k]?.steps?.[v-1] ? CHECKIN[f.k].label+': '+CHECKIN[f.k].steps[v-1].toLowerCase()
        : e.type === 'mood' && f.k === 'sore' && CHECKIN.sore[v - 1] ? 'soreness: ' + CHECKIN.sore[v - 1].toLowerCase()
        : toShow(f, v) + (shown(f) ? ' ' + shown(f) : f.k === 'score' || f.k === 'energy' || f.k === 'stress' ? '/5 ' + f.k : ''));
      else if (f.kind === 'l') bits.push(v.join(', '));
      else if (e.type === 'dailyTag' && f.k === 'status') bits.push(v === 'yes' ? 'happened' : 'didn’t happen');
      else if (f.k !== 'note' && f.k !== 'text') bits.push(String(v));
    });
    if (e.type === 'strength') bits.unshift(setsText(e));
    var name = T.title ? e[T.title] + (e.variant ? ' (' + e.variant + ')' : '') : e.type === 'note' ? cut(e.text, 80) : T.label;
    return { name: name || T.label, detail: bits.join(' · ') };
  }
  /* An entry's name and one line about it, as the Log and the Daily timeline show it: a food by its meal and calories
     (full: with protein), a dose in words, a rating as "4 of 5". fmtEntry alone lists every field one by one, which
     read "170 · g" on the timeline. */
  function entryShown(e, full) {
    var f = fmtEntry(e);
    if (e.type === 'food') f.detail = [e.meal && cap(e.meal), full ? foodSub(e) :
      Number.isFinite(e.kcal) ? num(e.kcal)+' kcal' : foodAmount(e)].filter(Boolean).join(' · ');
    if (e.type === 'supplement') f.detail = (e.skipped ? 'Skipped' : LS.doseWords(e.dose, e.unit)) + (e.slot ? ' · ' + todOf(e.slot)[1].toLowerCase() + ' dose' : '') + (!e.skipped && e.ings && e.ings.length ? ' · ' + e.ings.length + (e.ings.length === 1 ? ' ingredient' : ' ingredients') : '');
    if (isBath(e)) f.detail = bathDetail(e);
    if (SX.isSexual(e)) f.detail = SX.detail(e);
    if (e.type === 'cycle') f.detail = cycleDetail(e);
    if (e.type === 'glp') f = { name: e.dose ? GL.settings(S).name + ' dose' : GL.settings(S).name + ' symptoms', detail: e.dose ? [e.dose, GL.siteName(e.site)].filter(Boolean).join(' · ') : (e.symptoms || []).join(', ') };
    if (e.type === 'metric' && CR.isResult(e)) f = { name: e.name, detail: [CR.asEntered(e), e.method].filter(Boolean).join(' · ') };
    // A rating out of five reads "4 of 5", not "4 · /5".
    if (e.type === 'metric' && !CR.isResult(e) && /^\/\d+$/.test(e.unit || '') && e.value != null) f.detail = e.value + ' of ' + e.unit.slice(1);
    return f;
  }
  var weekOpen=false;
  function logWeek(d) {
    const days=reviewDays();
    // Before day start the calendar log also has a new date, separate from the active evening.
    if (today()!==days[0]) days.unshift(today());
    return '<div class="hdr sethdr"><button class="iconbtn" data-act="lweek" aria-label="Back to Log">' + ICON.prev + '</button><h1>Recent days</h1></div>'+
      '<div class="glass card"><p class="muted small">Choose a day to check your log or finish a review.</p>'+
      days.map(day=>{
        const s=LS.summary(S,day), entries=LS.forDay(S,day);
        const social=entries.find(e=>e.type==='note' && e.kind==='evening' && e.socialMin!=null);
        const details=[
          CHECKIN.energy.steps[s.morningEnergy-1]?'Morning · '+CHECKIN.energy.steps[s.morningEnergy-1]:CHECKIN.sleepFeel.steps[s.sleepFeel-1]||'',
          s.foods?(S.foodComplete?.[day]?'Food confirmed':s.foods+' food '+(s.foods===1?'entry':'entries')):'',
          social?'Together '+social.socialMin+' min':''
        ].filter(Boolean);
        const status=S.sample || day>HB.today(S)?'':reviewDrafts[day]?'Resume draft':reviewDone(day)?'Edit review':'Review';
        const label=day===today() || day===SC.addDays(today(),-1)?nice(day)+' · '+nice(day,true):nice(day);
        return '<div class="erow week-row"><button class="k" data-act="lday" data-id="'+day+'"'+(d===day?' aria-current="date"':'')+'>'+
          '<b>'+esc(label)+'</b><i>'+esc(details.join(' · ') || (entries.length?'Log available':'No entries'))+'</i></button>'+
          (status?'<button class="linkbtn" data-act="qreview" data-id="'+day+'" aria-label="'+status+' for '+esc(label)+'">'+status+'</button>':'')+'</div>';
      }).join('')+'</div>';
  }
  function viewLog() {
    if (!logDay) logDay = today();
    var d = logDay, hdr = '<div class="hdr"><h1>Log</h1></div>';
    if (flow==='pins') return pinEditor();
    if (weekOpen) return logWeek(d);
    if (repeatTime && repeatTime.day === d) return hdr + repeatTimeForm();
    if (bundle && bundle.to !== d) bundle = null;
    if (bundle) return bundleForm();
    // Forms are pages you went into: a back arrow, like every other page under Log.
    var fhd = '<div class="fhdr"><button class="iconbtn" data-act="lcancel" aria-label="Back to Log">' + ic('back') + '</button><h2>Log</h2></div>';
    if (logType === 'strength' || logEdit && (LS.find(S, logEdit) || {}).type === 'strength') return fhd + strengthForm();
    if (logType || logEdit) return fhd + logForm();
    if (flow === 'tag') return viewTag();
    if (S.workout && !wHide) return viewWorkout();
    if (flow === 'events' || flow === 'other') return eventPicker(d);
    if (flow === 'food') return rcp ? viewRecipe() : viewFood();
    if (flow === 'supp') return viewSupp();
    if (flow === 'checkin') return viewCheckin();
    if (flow === 'bath') return viewBath();
    if (flow === 'sex') return viewSex();
    if (flow === 'cycle') return cycleOn() ? viewCycle() : '';
    if (flow === 'glp') return glpOn() ? viewGlp() : '';
    if (flow === 'care') return viewCare();
    if (flow === 'move') return S.workout ? viewWorkout() : viewMove();
    return logHome(d, LS.summary(S, d));
  }
  var tagDraft = null;
  /* Add tag: search box on top (filters as you type; what you type can be saved as a new tag), your usuals and
     recent tags, then every tag A to Z or by group. Tags already answered today show ✓ or ✕. Happened / Didn't
     happen saves and stays here, so several tags go in one visit; Done goes back to Log. */
  var tagSort = 'az';
  function tagChip(name, d, key) {
    var low = name.toLowerCase(), got = LS.dayTag(S, d.day, low), on = (d.sel || []).some(function (n) { return n.toLowerCase() === low; });
    return '<button class="chip tchip' + (on ? ' on' : '') + (got ? (got.status === 'yes' ? ' yes' : ' no') : '') + '" aria-pressed="' + on + '" data-act="ltagpick" data-id="' + esc(name) +
      '" data-n="' + esc(low) + '">' + (got ? '<em aria-label="' + (got.status === 'yes' ? 'happened' : 'didn’t happen') + '">' + (got.status === 'yes' ? '✓' : '✕') + '</em>' : '') + esc(name) + '</button>';
  }
  /* Several at once: chips toggle into a picked set, and Happened, Didn't happen or Start timer answers all of them
     (plus a typed new tag). Timing: Any time (the default, a day answer) or At a time with an optional length. */
  function tagTargets() {
    var d = tagDraft, out = (d.sel || []).slice(), typed = LS.tagName(d.name);
    if (typed && !out.some(function (n) { return n.toLowerCase() === typed.toLowerCase(); })) out.push(typed);
    return out;
  }
  function tagRuns() { return Array.isArray(S.tagTimers) ? S.tagTimers.filter(function (t) { return t && t.name && LS.stampOk(t.start); }) : []; }
  function sinceMin(stamp) { return Math.max(0, Math.floor((Date.now() - new Date(stamp).getTime()) / 60000)); }
  function minText(m) { return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); }
  function tagTimeText(e, day) {
    if (!e || !e.timed) return '';
    return ', at ' + clock(e.at.slice(11, 16)) + (e.min ? ' for ' + minText(e.min) : '') + (e.day !== day ? '' : '');
  }
  function tagWhenBlock() {
    var d = tagDraft, t = d.when === 'time';
    var h = '<div class="tagwhen"><div class="chips seg2"><button class="chip' + (!t ? ' on' : '') + '" aria-pressed="' + !t + '" data-act="ltagwhen" data-id="day">Any time</button>' +
      '<button class="chip' + (t ? ' on' : '') + '" aria-pressed="' + t + '" data-act="ltagwhen" data-id="time">' + ic('clock') + 'At a time</button></div>';
    if (t) h += '<div class="when"><label class="field"><span>Started</span><input id="tag-at" type="time" value="' + esc(d.at || LS.localStamp(new Date()).slice(11, 16)) + '"></label>' +
      '<label class="field"><span>How long <i>optional</i></span><input id="tag-min" type="number" inputmode="numeric" min="1" max="1440" placeholder="min" value="' + esc(d.min == null ? '' : d.min) + '"></label></div>' +
      '<div class="chips tagmins">' + [15, 30, 45, 60].map(function (m) { return '<button class="chip sm' + (+d.min === m ? ' on' : '') + '" data-act="ltagmin" data-id="' + m + '">' + m + ' min</button>'; }).join('') + '</div>';
    return h + '</div>';
  }
  // Keep what was typed in the time and length boxes across a re-render.
  function tagReadTime() {
    var t = document.getElementById('tag-at'), m = document.getElementById('tag-min');
    if (t && /^\d\d:\d\d$/.test(t.value)) tagDraft.at = t.value;
    if (m) tagDraft.min = m.value === '' ? null : +m.value;
  }
  /* Stop saves the tag as happened, at the time the timer started, for as long as it ran (a whole minute at least;
     over a day is capped at 24 h). Undo puts the timer back. × discards it without logging anything. */
  function tagStop(a, id) {
    var runs = tagRuns(), pick = runs.filter(function (r) { return id === '*' || r.name === id; });
    if (!pick.length) { render(); return; }
    S.tagTimers = runs.filter(function (r) { return pick.indexOf(r) < 0; });
    if (a === 'ltagdrop') { save(); toastUndo(pick[0].name + ' timer discarded', function () { S.tagTimers = tagRuns().concat(pick); save(); render(); }); render(); return; }
    var made = [];
    try {
      pick.forEach(function (r) {
        var m = Math.min(1440, Math.max(1, sinceMin(r.start)));
        made.push(LS.setDayTag(S, r.name, 'yes', LS.dayOf(S, r.start), r.start, { timed: true, min: m }));
      });
    } catch (err) { S.tagTimers = runs; toast(err.message); return; }
    save(); haptic();
    toastUndo(pick.length > 1 ? pick.length + ' tags logged' : pick[0].name + ': ' + minText(made[0].min) + ' logged', function () {
      made.forEach(function (e) { if (e && LS.find(S, e.id)) LS.remove(S, e.id); });
      S.tagTimers = tagRuns().concat(pick); save(); render();
    });
    render();
  }
  function tagTimerCard() {
    var runs = tagRuns(); if (!runs.length) return '';
    return '<div class="glass card duenow tagrun"><div class="dnh"><span class="kicker">Timing</span>' + (runs.length > 1 ? '<button class="chip sm" data-act="ltagstop" data-id="*">Stop all</button>' : '') + '</div>' + runs.map(function (t) {
      return '<div class="dnrow">' + badge('clock', 'aqua', true) + '<span class="k"><b>' + esc(t.name) + '</b><i>Since ' + esc(clock(t.start.slice(11, 16))) + ' · <span data-since="' + esc(t.start) + '">' + minText(sinceMin(t.start)) + '</span></i></span>' +
        '<button class="chip aq" data-act="ltagstop" data-id="' + esc(t.name) + '">Stop</button><button class="x" data-act="ltagdrop" data-id="' + esc(t.name) + '" aria-label="' + esc('Discard the ' + t.name + ' timer') + '">×</button></div>';
    }).join('') + '</div>';
  }
  function tagPreference() {
    const names=tagTargets();
    if (names.length!==1 || tagDraft.edit) return '';
    const mode=LS.tagRules(S,today()).get(names[0].toLowerCase())?.mode || 'unspecified';
    return '<div class="rule-options"><b>When left blank</b><div class="chips">'+
      ['recurring','occasional','unspecified'].map(m=>'<button class="chip'+(m===mode?' on':'')+'" data-act="ltagrule" data-id="'+m+'" aria-pressed="'+(m===mode)+'">'+cap(m)+'</button>').join('')+
      '</div><small>Recurring assumes yes. Occasional assumes no. Unspecified stays unknown. Changes apply from today.</small></div>';
  }
  function ruleRows(day) {
    const rules=Array.from(LS.tagRules(S,day).values());
    if (!rules.length) return '<p class="small muted">Choose a tag to set how it repeats. Blank days stay unknown until you choose.</p>';
    return ['recurring','occasional'].map(mode=>{
      const rows=rules.filter(r=>r.mode===mode);
      if (!rows.length) return '';
      const usual=mode==='recurring';
      return '<section class="glass card"><h2>'+cap(mode)+'</h2>'+rows.map(r=>{
        const e=LS.dayTag(S,day,r.name.toLowerCase());
        const status=e ? (e.status==='yes'?'Logged'+tagTimeText(e,day):'Skipped') : usual?'Assumed yes':'Assumed no';
        const action=e ? (e.status==='no'?'Undo':'Details') : usual?'Skip':'Add';
        return '<div class="rule-row"><button data-act="ltagfocus" data-id="'+esc(r.name)+'"><b>'+esc(r.name)+'</b><small>'+esc(status)+'</small></button>'+
          '<button class="chip" data-act="'+(action==='Details'?'ltagfocus':'ltagexception')+'" data-id="'+esc(r.name)+'">'+action+'</button></div>';
      }).join('')+'</section>';
    }).join('');
  }
  function viewTag() {
    var d = tagDraft, targets = tagTargets(), one = targets.length === 1 ? targets[0] : '', key = one.toLowerCase();
    var current = key ? (d.edit ? LS.find(S, d.edit) : LS.dayTag(S, d.day, key)) : null, usual = LS.usualTags(S, d.day), away = LS.awayOn(S, d.day);
    var isUsual = usual.some(function (name) { return name.toLowerCase() === key; });
    var all = LS.allTags(S), recent = LS.tagNames(S).slice(0, 8), answered = LS.forDay(S, d.day).filter(function (e) { return e.type === 'dailyTag'; }).length;
    var h = '<div class="fhdr"><button class="iconbtn" data-act="ltagback" aria-label="Back to Log">' + ic('back') + '</button><h2>Add tags</h2>' +
      '<button class="chip aq tagdone" data-act="ltagback">Done</button></div>';
    h += tagTimerCard();
    h += '<div class="glass card tagpick"><p class="small muted">For ' + esc(nice(d.day)) + ' · night ending ' + esc(nice(SC.addDays(d.day, 1))) + (answered ? ' · ' + answered + ' answered' : '') + '</p>' +
      '<div class="logsearch tagsearch">' + ic('search') + '<input id="tag-name" aria-label="Search or create a tag" type="search" maxlength="40" autocomplete="off" value="' + esc(d.name) + '" placeholder="Search or type a new tag"></div>' +
      (targets.length ? '<div class="tagpicked"><div class="tphead"><span class="kicker">' + (d.edit ? 'Editing' : targets.length > 1 ? targets.length + ' picked' : 'Picked') + '</span>' +
        (targets.length > 1 && !d.edit ? '<button class="linkbtn" data-act="ltagunpick" data-id="*">Clear</button>' : '') + '</div><div class="chips">' + targets.map(function (n) {
          return '<button class="chip on tpk" data-act="ltagunpick" data-id="' + esc(n) + '" aria-label="' + esc('Unpick ' + n) + '"' + (d.edit ? ' disabled' : '') + '>' + esc(n) + (d.edit ? '' : '<span aria-hidden="true">×</span>') + '</button>';
        }).join('') + '</div>' + (current && !d.edit ? '<p class="small muted">Already answered: ' + (current.status === 'yes' ? 'happened' : 'didn’t happen') + tagTimeText(current, d.day) + '</p>' : '') + '</div>' : '') +
      '<div id="tag-controls"'+(targets.length?'':' hidden')+'><div id="tag-pref">'+tagPreference()+'</div>'+
      (targets.length ? tagWhenBlock() : '') +
      '<div class="row2"><button class="btn" data-act="ltagset" data-id="yes">' + (targets.length > 1 ? 'Happened · ' + targets.length : 'Happened') + '</button><button class="btn ghost" data-act="ltagset" data-id="no">Didn’t happen</button></div>' +
      '<div class="chips tagmore">' + (d.edit ? '' : '<button class="chip" data-act="ltagtimer">' + ic('clock') + 'Start a timer</button>') + (current ? '<button class="chip" data-act="ltagset" data-id="clear">' + (d.edit ? 'Delete this answer' : 'Clear answer') + '</button>' : '') +
        (key && !d.edit ? '<button class="chip" data-act="ltagroutine">' + (isUsual ? 'Unpin from usuals' : 'Pin as usual') + '</button>' : '') + '</div>' +
      '<p class="small muted tagnew" id="tag-new" hidden>Not in the list yet. Happened or Didn’t happen saves it as your own tag.</p></div></div>';
    if (!d.edit) h+='<div id="tag-groups"'+(d.typed && d.name?' hidden':'')+'>'+ruleRows(d.day)+'</div>';
    if (usual.length) h += '<details class="glass card more"><summary>Saved shortcuts</summary><div class="between"><h2>' + (away ? 'Usual while away' : 'Your usuals') + '</h2><button class="chip" data-act="ltagconfirm">Confirm the rest</button></div>' +
      '<p class="small muted">Confirm only if every remaining shortcut happened. This records an explicit answer for each one.</p>' +
      usual.map(function (name, i) {
        var found = LS.dayTag(S, d.day, name.toLowerCase());
        return '<div class="line"><button class="linkbtn" data-act="ltagusualpick" data-id="' + i + '">' + (found ? (found.status === 'yes' ? '✓ ' : '✕ ') : '') + esc(name) + '</button>' +
          '<button class="chip' + (found && found.status === 'no' ? ' on' : '') + '" aria-pressed="' + !!(found && found.status === 'no') +
          '" aria-label="' + esc(name + ' didn’t happen') + '" data-act="ltagabsent" data-id="' + i + '">Didn’t happen</button></div>';
      }).join('') + '</details>';
    h += '<div class="glass card taglist">';
    if (recent.length) h += '<div class="tgrp" data-g="recent"><div class="kicker">Recent</div><div class="chips">' + recent.map(function (n) { return tagChip(n, d, key); }).join('') + '</div></div>';
    // A–Z, by group, or one kind on its own: symptoms by body area, interventions by type of help.
    h += '<div class="tagsort"><div class="kicker">All tags</div><div class="chips tsort">' + [['az', 'A–Z'], ['groups', 'By group'], ['Symptoms', 'Symptoms'], ['Interventions', 'Interventions']].map(function (m) {
      return '<button class="chip' + (tagSort === m[0] ? ' on' : '') + '" aria-pressed="' + (tagSort === m[0]) + '" data-act="ltagsort" data-id="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div></div>';
    var groups = [], by = {}, kind = tagSort === 'Symptoms' || tagSort === 'Interventions';
    all.forEach(function (t) {
      if (kind && t.group !== tagSort) return;
      var g = tagSort === 'az' ? (/[a-z]/i.test(t.name.charAt(0)) ? t.name.charAt(0).toUpperCase() : '#') : kind ? t.sub : t.group;
      if (!by[g]) { by[g] = []; groups.push(g); } by[g].push(t.name);
    });
    if (tagSort === 'groups') groups.sort(function (a, b) { return a === 'Yours' ? -1 : b === 'Yours' ? 1 : a.localeCompare(b); });
    if (kind) { var subs = Object.keys(LS.TAG_LIB[tagSort]); groups.sort(function (a, b) { return subs.indexOf(a) - subs.indexOf(b); }); }
    h += groups.map(function (g) {
      return '<div class="tgrp"><div class="kicker tletter">' + esc(g) + '</div><div class="chips">' + by[g].map(function (n) { return tagChip(n, d, key); }).join('') + '</div></div>';
    }).join('');
    h += '<p class="small muted" id="tag-none" hidden>No tag matches. Happened or Didn’t happen above saves it as a new tag.</p>';
    return h + '<p class="small muted">An explicit answer always overrides your preference. Only logged answers appear in history.</p></div>';
  }
  // Live filter for the tag list as you type (no re-render, so the keyboard stays up).
  function tagFilter(q) {
    q = String(q || '').trim().toLowerCase();
    const groups=document.getElementById('tag-groups'); if (groups) groups.hidden=!!q;
    var list = document.querySelector('.taglist'); if (!list) return;
    var any = false, exact = false;
    [].forEach.call(list.querySelectorAll('.tgrp'), function (g) {
      var shown = 0;
      [].forEach.call(g.querySelectorAll('.tchip'), function (c) {
        var n = c.getAttribute('data-n') || '', ok = !q || n.indexOf(q) >= 0;
        if (n === q) exact = true;
        c.hidden = !ok; if (ok) shown++;
      });
      g.hidden = !shown; if (shown && g.getAttribute('data-g') !== 'recent') any = true;
    });
    var none = document.getElementById('tag-none'), nw = document.getElementById('tag-new');
    if (none) none.hidden = any;
    if (nw) nw.hidden = !q || any || exact;
  }
  /* Health number: one dropdown of common measurements, grouped, alphabetical inside each group; picking one fills
     the name and unit. Anything else is typed in. Fields past value and unit sit under More details. */
  function metricPicker() {
    var groups = {};
    OP.measures.forEach(function (m, i) { (groups[m[2] || 'Other'] = groups[m[2] || 'Other'] || []).push([m[0], m[1], i]); });
    var opts = Object.keys(groups).sort().map(function (g) {
      return '<optgroup label="' + esc(g) + '">' + groups[g].sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (m) {
        return '<option value="' + m[2] + '">' + esc(m[0] + ' (' + m[1] + ')') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    var recent = [], seen = {};
    LS.ofType(S, 'metric').reverse().forEach(function (x) { var k = String(x.name || '').toLowerCase(); if (k && !seen[k] && recent.length < 6) { seen[k] = 1; recent.push(x); } });
    return '<label class="field"><span>Common measurements</span><select id="lf-preset"><option value="">Choose one, or type your own below</option>' + opts + '</select></label>' +
      (recent.length ? '<div class="kicker">Recent</div><div class="chips">' + recent.map(function (x) { return '<button class="chip" data-act="measure-recent" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '');
  }
  // Common glass and bottle sizes (and your usual amount first) under the water amount: a tap fills it in.
  function waterPresets() {
    var us = S.units === 'us', base = us ? [8, 12, 16, 20, 32] : [250, 330, 500, 750, 1000], usual = toShow({ unit: 'ml' }, usualWater());
    var list = [usual].concat(base.filter(function (v) { return Math.abs(v - usual) > 0.5; }));
    return '<div class="chips" style="margin:2px 0 14px">' + list.map(function (v) {
      return '<button class="chip" data-act="lwset" data-id="' + v + '">' + v + ' ' + esc(LS.shownUnit('ml', S.units)) + '</button>';
    }).join('') + '</div>';
  }
  function logForm() {
    if (pickedMode()) return pickedForm();
    var e = logEdit ? LS.find(S, logEdit) : null, type = e ? e.type : logType, T = LS.TYPES[type], pre = logForm.pre || {};
    var h = '<div class="glass card" id="logform"><h2>' + (type === 'metric' ? (e ? 'Edit health number' : 'Add a health number') : (e ? 'Edit ' : '') + esc(T.label)) + '</h2>';
    if (type === 'metric' && !e) h += metricPicker();
    if (type === 'food' && !e) h += foodSearchBox(pre);
    var more = '';
    T.fields.forEach(function (f) {
      if (f.hide) return;
      var keep = h; if (f.more) h = '';
      var v = e ? e[f.k] : pre[f.k] !== undefined ? pre[f.k] : type === 'food' && f.k === 'meal' ? (flow === 'food' ? mealNow() : LS.mealFor(new Date().getHours())) : undefined, id = 'lf-' + f.k, lab = esc(f.label) + (shown(f) ? ' (' + esc(shown(f)) + ')' : '') + (f.req ? '' : ' <i>optional</i>');
      if (f.kind === 'n' && v !== undefined && f.unit) v = toShow(f, v);
      if (type==='mood' && CHECKIN[f.k]?.steps) {
        const c=CHECKIN[f.k];
        const options=c.steps.map((word,i)=>'<option value="'+(i+1)+'"'+(i+1===v?' selected':'')+'>'+word+'</option>').join('');
        const legacy=v!=null && !c.steps[v-1]?'<option selected value="'+esc(v)+'">'+esc(v)+'</option>':'';
        h+=fld(c.label,'<select id="'+id+'"><option value="">Not set</option>'+legacy+options+'</select>');
      } else if (f.pick) h += '<label class="field"><span>' + lab + '</span>' + pickSel(id, pickList(f.pick, type), v, !f.req) + '</label>';
      else if (f.kind === 'o') h += '<label class="field"><span>' + lab + '</span><select id="' + id + '">' + (f.req ? '' : '<option value=""></option>') + f.opts.map(function (o) { return '<option value="' + esc(o) + '"' + (o === v ? ' selected' : '') + '>' + esc(cap(o)) + '</option>'; }).join('') + '</select></label>';
      else if (f.kind === 'x') h += '<label class="field"><span>' + lab + '</span><textarea id="' + id + '" rows="4">' + esc(v || '') + '</textarea></label>';
      else if (type === 'metric' && f.k === 'value') h += '<label class="field"><span>' + lab + '</span><input id="' + id + '" inputmode="decimal" autocomplete="off" maxlength="40" placeholder="As written, such as 5.40 or &lt;0.3" value="' + esc(e ? e.entered || e.value : v === undefined ? '' : v) + '"></label>';
      else h += '<label class="field"><span>' + lab + '</span><input id="' + id + '"' + (f.kind === 'n' ? ' type="number" inputmode="decimal" step="any"' : ' autocomplete="off"') + ' value="' + esc(Array.isArray(v) ? v.join(', ') : v === undefined ? '' : v) + '"></label>';
      if (type === 'water' && f.k === 'ml') h += waterPresets();
      if (f.more) { more += h; h = keep; }
    });
    if (more) h += '<details class="more"' + (logForm.moreOpen ? ' open' : '') + '><summary>' + (type === 'food' ? 'More nutrients' : 'More details') + '</summary>' + more + '</details>';
    if (type === 'food' && (e ? e.db : pre.db)) h += '<p class="small muted">Nutrition from ' + esc(e ? e.db : pre.db) + (logForm.base ? '. Change the amount and Lumen scales the numbers you left alone.' : '') + '</p>';
    h += whenField(e ? e.at : flow === 'food' ? flowStamp() : nowAt(logDay));
    if (type === 'food' && e) { var fi = savedFood(e.name); if (fi) h += toggle('lfav', !!fi.fav, 'Favorite', 'Keep ' + e.name + ' first in your usuals.'); }
    if (type === 'food' && !e) h += toggle('lnfav', !!logForm.fav, 'Keep it first in my usuals', 'Every food you log becomes a usual, one tap next time. This keeps it at the front.');
    h += '<button class="btn" data-act="lsave">Save</button><button class="btn ghost" data-act="lcancel">Cancel</button>' + (e ? '<button class="btn danger" data-act="ldel" data-id="' + esc(e.id) + '">Delete</button>' : '') + '</div>';
    return h;
  }
  /* ---------- food search: your foods first, then USDA and Open Food Facts ---------- */
  var NUTR = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium', 'calcium', 'iron', 'vitC', 'vitD', 'caffeine'];
  var fsearch = null, foodCache = {};
  function foodSearchBox(pre) {
    return '<div class="logsearch"><input id="lf-q" aria-label="Search foods" type="search" autocomplete="off" placeholder="Search foods, e.g. Huel or a Big Mac" value="' + esc((fsearch && fsearch.q) || '') + '">' +
      '<button class="iconbtn sm" data-act="xfsearch" aria-label="Search">' + ICON.search + '</button><button class="iconbtn sm" data-act="xscan" aria-label="Scan a barcode">' + ICON.scan + '</button></div>' +
      (pre.barcode ? '<p class="small muted">Barcode ' + esc(pre.barcode) + '</p>' : '<p class="small muted" style="margin:-6px 2px 10px">Search, Scan a barcode, or type it in below.</p>') + (fsearch ? searchResults() : '');
  }
  /* 37.4 The Log search box also finds Settings pages and Trends metrics, by name or a few plain synonyms.
     Private areas (bathroom, sexual health) are never offered here. */
  var SET_SYN = { you: 'goals units metric imperial lb kg profile', wind: 'bedtime wind down sleep nudge reminder', dice: 'dice random pick',
    away: 'travel trip vacation holiday mute', ring: 'ring pair battery sync bluetooth', hc: 'health connect sync steps import', food: 'food lookup barcode online',
    export: 'export backup restore github folder csv', hidden: 'hidden suggestions dismissed never show again undo', about: 'scores methods how' };
  function searchJumps(words) {
    words = words.filter(function (w) { return w.length > 2; });
    if (!words.length) return [];
    var hit = function (text) { text = text.toLowerCase(); return words.every(function (w) { return text.indexOf(w) >= 0; }); }, out = [];
    Object.keys(SETPAGES).forEach(function (k) { if (hit(SETPAGES[k] + ' ' + (SET_SYN[k] || ''))) out.push({ act: 'xset', id: k, label: 'Settings · ' + SETPAGES[k] }); });
    AREAS.forEach(function (A) {
      if (A[0] === 'sexual' || A[0] === 'gut') return;
      areaKeys(A).forEach(function (k) { var m = TM[k]; if (m && hit(m.name + ' ' + (m.say || ''))) out.push({ act: 'vopen', id: A[0] + ':' + k, label: 'Health · ' + m.name }); });
    });
    // Exact names first, then the rest, at most six.
    var q = words.join(' ');
    return out.sort(function (a, b) { return (b.label.toLowerCase().endsWith(q) ? 1 : 0) - (a.label.toLowerCase().endsWith(q) ? 1 : 0); }).slice(0, 6);
  }
  function searchResults() {
    var f = fsearch, h = '<div class="fsearch glass card">';
    if (f.jump && f.jump.length) h += '<div class="kicker">Go to</div><div class="chips" style="margin-bottom:6px">' + f.jump.map(function (j) { return '<button class="chip" data-act="' + j.act + '" data-id="' + esc(j.id) + '">' + esc(j.label) + '</button>'; }).join('') + '</div>';
    if (f.types && f.types.length) h += '<div class="chips" style="margin-bottom:6px">' + f.types.map(function (t) { return '<button class="chip" data-act="ladd" data-id="' + t + '">Log ' + esc(LS.TYPES[t].label.toLowerCase()) + '</button>'; }).join('') + '</div>';
    if (f.mine && f.mine.length) h += '<div class="kicker">Your foods</div>' + f.mine.map(function (x) { return fsRow('m' + x.id, x.name, x.unit ? (x.qty || 1) + ' ' + unitFor(x.qty || 1, x.unit) : '', x.kcal); }).join('');
    if (f.basics && f.basics.length) h += '<div class="kicker">Common foods</div>' + f.basics.map(function (x) { return fsRow(x.id, x.name, x.qty + ' ' + unitFor(x.qty, x.unit), x.kcal, x.caffeine ? x.caffeine + ' mg caffeine' : ''); }).join('');
    if (f.live) {
      h += '<div class="chips"><button class="chip aq" data-act="xfsearch">' + ic('search') + 'Search food databases for “' + esc(f.q) + '”</button><button class="chip" data-act="xfmanual">Type it in myself</button></div>';
      return h + '</div>';
    }
    if (f.busy) h += '<p class="small muted">Searching food databases…</p>';
    if (f.results && f.results.length) h += '<div class="kicker">Food databases</div>' + f.results.map(function (x, i) { return fsRow('r' + i, x.name, x.serving || (x.qty + ' ' + unitFor(x.qty, x.unit)), x.kcal, x.db); }).join('');
    if (f.done && !f.busy && !(f.results || []).length && !(f.mine || []).length && !(f.basics || []).length && !(f.types || []).length && !(f.jump || []).length) h += '<p class="small muted">Nothing found. Try fewer words, or type it in and Lumen remembers it.</p>';
    (f.notes || []).forEach(function (n) { h += '<p class="small muted">' + esc(n) + '</p>'; });
    if (f.fs && (f.results || []).length) h += '<p class="small muted">Powered by fatsecret</p>';
    h += '<div class="chips"><button class="chip" data-act="xfmanual">Type it in myself</button><button class="chip" data-act="xfclear">Clear</button></div>';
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
    var words = q.toLowerCase().split(/\s+/), sug = FD.suggest(q, LS.items(S, 'food'), 6);
    var types = LOG_ORDER.filter(function (t) { var l = LS.TYPES[t].label.toLowerCase(); return words.some(function (w) { return w.length > 2 && l.indexOf(w) === 0; }); });
    fsearch = { q: q, mine: sug.mine, basics: sug.basics.slice(0, 3), types: types, jump: searchJumps(words), results: [], notes: [], busy: false, done: true };
    if (foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    if (!hasNative()) { keepInputs(); return; }
    if (!foodNet) { fsearch.notes = ['Online food search is off. You can turn it on in Settings.']; keepInputs(); return; }
    // The same words again within 30 minutes (going back and forth while logging) reuse the answer.
    var ck = q.toLowerCase(), hit = foodCache[ck];
    if (hit && Date.now() - hit.t < 30 * 60000) { fsearch.results = hit.results; fsearch.notes = hit.notes; fsearch.fs = hit.fs; keepInputs(); return; }
    fsearch.busy = true; keepInputs();
    callAsync('foodSearch', { q: q }).then(function (o) {
      if (!fsearch || fsearch.q !== q) return;
      fsearch.busy = false;
      if (o && o.ok) {
        fsearch.results = FD.rankOnline(q, o.results || []); fsearch.notes = o.notes || []; fsearch.fs = !!o.fatsecret;
        if (fsearch.results.length) {
          var ks = Object.keys(foodCache); if (ks.length >= 30) delete foodCache[ks[0]];
          foodCache[ck] = { t: Date.now(), results: fsearch.results, notes: fsearch.notes, fs: fsearch.fs };
        }
      }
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
    if (flow === 'events' || flow === 'other') flowReset();
    if (flow !== 'food') logPane = 'all';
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
      var at = flow === 'food' ? flowStamp() : nowAt(logDay || today()), done = [], bad = [];
      v.items.filter(x=>x.on).forEach(x=>{
        try {
          const fields = x.type === 'food' && flow === 'food' && foodMeal ? {...x.fields,meal:foodMeal} : x.fields;
          done.push(LS.add(S,x.type,fields,{at}));
        } catch (e) { bad.push(x.label); }
      });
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
    else if (id.charAt(0) === 'b') x = FD.BASICS[+id.slice(1)];
    else x = fsearch && fsearch.results[+id.slice(1)];
    if (!x) return;
    var p = { name: x.name, meal: (logForm.pre || {}).meal, qty: x.qty, unit: x.serving ? 'serving (' + x.serving + ')' : x.unit };
    NUTR.forEach(function (k) { if (x[k] !== undefined) p[k] = x[k]; });
    if (x.barcode) p.barcode = x.barcode;
    if (x.db) p.db = x.db;
    if (!(p.qty > 0)) { p.qty = 1; p.unit = p.unit || 'serving'; }
    if (id.charAt(0) !== 'm') cafFill(p);
    logForm.pre = p; logForm.base = Object.assign({}, p); logForm.qty = p.qty; logForm.editNums = false; logForm.fav = false;
    logForm.meal = flow === 'food' ? mealNow() : LS.mealFor(new Date().getHours());
    logType = 'food'; logEdit = null; logForm.sets = null; logForm.mode = null;
    fsearch = null;
    if (x.fsId && hasNative()) fsDetail(x, p);
  }
  // FatSecret's search gives calories and macros only; fetch fiber, sugar, sodium and the rest for the picked food
  // and fill them in if the form still shows it. Nothing the person typed is overwritten.
  function fsDetail(x, p) {
    callAsync('foodDetail', { id: String(x.fsId), serving: x.fsServing || '' }).then(function (d) {
      if (!d || !d.ok || logType !== 'food' || logForm.pre !== p) return;
      var changed = false;
      ['fiber', 'sugar', 'sodium', 'satFat', 'chol', 'potassium'].forEach(function (k) {
        if (d[k] !== undefined && p[k] === undefined) { p[k] = d[k]; logForm.base[k] = d[k]; changed = true; }
      });
      if (changed) keepInputs(true);
    });
  }
  // A drink whose label gives no caffeine but whose name says it has some (an energy drink, a latte): a typical
  // amount, marked as a guess. Only for one serving or one drink; per-100 g numbers can't take a per-can guess.
  function cafFill(p) {
    if (p.caffeine !== undefined || /^(g|ml|oz)$/i.test(String(p.unit || '')) || !(+p.qty > 0) || +p.qty > 3) return;
    var g = FD.cafGuess(p.name);
    if (g && g.mg > 0) { p.caffeine = Math.round(g.mg * +p.qty); p.cafGuess = true; }
  }
  // Suggestions while typing in the search box: your foods and the common foods list, no internet. The list is
  // swapped in place so the keyboard stays up; Search or Enter still looks online.
  var liveT = null;
  function liveSuggest(el) {
    clearTimeout(liveT);
    liveT = setTimeout(function () {
      var q = String(el.value || '').trim(), box = el.closest('.logsearch');
      if (!box || el.isConnected === false) return;
      if (fsearch && !fsearch.live && fsearch.q === q) return;
      var old = document.querySelector('#view .fsearch');
      if (q.length < 2) {
        if (old) old.remove();
        fsearch = null;
        if (flow === 'food' && !logType && !document.getElementById('food-lists')) keepInputs();
        return;
      }
      var sug = FD.suggest(q, LS.items(S, 'food'), 7), w = q.toLowerCase().split(/\s+/);
      fsearch = { q: q, mine: sug.mine, basics: sug.basics, types: [], jump: searchJumps(w).slice(0, 3), results: [], notes: [], live: true, done: true };
      var html = searchResults();
      if (old) old.outerHTML = html;
      else { var nx = box.nextElementSibling, at = nx && nx.matches('p.small') ? nx : box; at.insertAdjacentHTML('afterend', html); }
    }, 120);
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
    var q = logForm.qty, o = scaledFood(b, q), unit = unitFor(q, String(b.unit || 'serving'));
    var h = '<div class="glass card" id="logform"><div class="kicker">' + esc(b.db ? 'From ' + b.db : 'Your food') + '</div><h2 class="df-name" style="margin-top:2px">' + esc(b.name) + '</h2>';
    h += '<div class="stepper"><button class="iconbtn" data-act="lqty" data-id="-" aria-label="Less">−</button><div><b>' + esc(+q.toFixed(2)) + '</b><span>' + esc(unit) + '</span></div><button class="iconbtn" data-act="lqty" data-id="+" aria-label="More">+</button></div>';
    h += '<div class="macros">' + [['kcal', 'kcal', ''], ['protein', 'protein', ' g'], ['carbs', 'carbs', ' g'], ['fat', 'fat', ' g']].map(function (m) {
      return '<div class="m ' + m[0] + '"><b>' + (o[m[0]] === undefined ? '–' : esc(o[m[0]]) + m[2]) + '</b><span>' + m[1] + '</span></div>'; }).join('') + '</div>';
    if (o.caffeine > 0) h += '<p class="small cafline">' + ic('bolt') + 'Caffeine ' + esc(Math.round(o.caffeine)) + ' mg' + (b.cafGuess ? ', typical for this drink. Use Edit numbers if the label says otherwise.' : '.') + ' It counts as caffeine too.</p>';
    var more = LS.TYPES.food.fields.filter(function (f) { return f.unit && ['kcal', 'protein', 'carbs', 'fat', 'caffeine'].indexOf(f.k) < 0 && o[f.k] !== undefined; });
    if (more.length) h += '<details class="more"><summary>More nutrients</summary><p class="small">' + more.map(function (f) { return esc(f.label) + ' ' + esc(o[f.k]) + ' ' + esc(f.unit); }).join(' · ') + '</p></details>';
    h += '<div class="chips mealpick">' + ['breakfast', 'lunch', 'dinner', 'snack'].map(function (m) { return '<button class="chip' + (logForm.meal === m ? ' on' : '') + '" data-act="lmeal" data-id="' + m + '">' + m.charAt(0).toUpperCase() + m.slice(1) + '</button>'; }).join('') + '</div>';
    h += whenField(flow === 'food' ? flowStamp() : nowAt(logDay));
    h += toggle('lnfav', !!logForm.fav, 'Keep it first in my usuals', '');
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
  function openLogDay(d) { if (tab !== 'log') logPane = 'all'; logDay = d > today() ? today() : d; wHide = !!S.workout; logType = logEdit = null; repeatTime = null; bundle = null; voiceRes = null; fsearch = null; go('log'); }
  L._openLogDay = openLogDay;
  function savedFood(name) { var k = String(name).toLowerCase(), f = null; LS.items(S, 'food').forEach(function (x) { if (String(x.name).toLowerCase() === k) f = x; }); return f; }
  function readForm() {
    var e = logEdit ? LS.find(S, logEdit) : null, T = LS.TYPES[e ? e.type : logType], o = {};
    T.fields.forEach(function (f) {
      if (f.hide) return;
      var v = val('lf-' + f.k);
      if (f.kind === 'n' && v !== '' && f.unit && S.units === 'us') {
        var n = parseFloat(v.replace(',', '.'));
        // An unchanged number keeps its stored value, so saving an edit in lb or fl oz never drifts it by rounding.
        if (e && typeof e[f.k] === 'number' && String(toShow(f, e[f.k])) === String(n)) v = e[f.k];
        else if (isFinite(n)) v = LS.fromUS(n, f.unit);
      }
      o[f.k] = v;
    });
    // A result is stored as a number and, when the number alone would lose something, as the text that was typed.
    if ((e ? e.type : logType) === 'metric') { var rv = CR.readValue(o.value); if (rv) { o.value = rv.value; o.entered = rv.entered || ''; } }
    if (!e && logType === 'food' && logForm.pre) {
      if (logForm.pre.barcode) o.barcode = logForm.pre.barcode;
      if (logForm.pre.db) o.db = logForm.pre.db;
      scaleFood(o, logForm.base);
    }
    return { fields: o, at: readWhen(e) };
  }
  // Pins are explicit presets. Food references stay linked to the user's saved
  // food, while amounts are stored separately in canonical units.
  let pinDraft = [], pinOptions = [], pinQuery = '';
  function savedPins() {
    return Array.isArray(S.logPins) ? S.logPins.filter(p => p && typeof p.name === 'string' &&
      ['food','water','caffeine','cardio','tag'].includes(p.type)) : [];
  }
  function pinKey(p) { return p.type + ':' + (p.food || p.name.toLowerCase()); }
  function pinCatalog() {
    const list = [{type:'water',name:'Water',amount:S.units==='us' ? LS.fromUS(16,'ml') : 500}];
    for (const f of LS.items(S,'food')) list.push({type:'food',food:f.id,name:f.name,amount:f.qty || 1,unit:f.unit || 'serving'});
    for (const e of LS.ofType(S,'caffeine').slice().reverse()) {
      if (e.name && e.mg > 0 && !e.food) list.push({type:'caffeine',name:e.name,amount:e.mg});
    }
    const activities=new Map(['Treadmill','StairMaster',...CARDIO.map(c=>c[0])].map(name=>[name,20]));
    for (const e of LS.ofType(S,'cardio')) if (e.activity && e.min) activities.set(e.activity,e.min);
    for (const [name,amount] of activities) list.push({type:'cardio',name,amount});
    for (const t of LS.allTags(S)) list.push({type:'tag',name:t.name,amount:0});
    const seen = new Set();
    return list.filter(p=>{ const k=pinKey(p); if(seen.has(k)) return false; seen.add(k); return true; });
  }
  function pinUnit(p) {
    if (p.type==='water') return LS.shownUnit('ml',S.units);
    if (p.type==='food') return p.unit || 'serving';
    return p.type==='caffeine' ? 'mg' : 'min';
  }
  function pinValue(p) { return p.type==='water' ? toShow({unit:'ml'},p.amount) : p.amount; }
  function pinIcon(p) {
    return p.type==='cardio' ? cardioIcon(p.name)[0] :
      ({water:'drop',food:'food',tag:'flag',caffeine:'bolt'})[p.type];
  }
  function pinLabel(p) { return p.amount ? pinValue(p)+' '+(p.type==='food' ? unitFor(p.amount, pinUnit(p)) : pinUnit(p)) : 'Tag'; }
  function pinStrip() {
    const pins = savedPins();
    return '<div class="pin-head"><span class="kicker">Pinned</span><button class="chip" data-act="lpins">'+
      (pins.length ? 'Edit' : 'Choose Pins')+'</button></div>'+
      (pins.length ? '<div class="pin-strip">'+pins.map((p,i)=>
        '<button class="glass pin-tile" data-act="lpinlog" data-id="'+i+'"><span>'+ic(pinIcon(p))+ic('plus')+
        '</span><b>'+esc(p.name)+'</b><small>'+esc(pinLabel(p))+'</small></button>').join('')+'</div>' : '');
  }
  function availablePins() {
    const used = new Set(pinDraft.map(pinKey));
    return pinOptions.map((p,i)=>used.has(pinKey(p)) || !p.name.toLowerCase().includes(pinQuery.trim().toLowerCase()) ? '' :
      '<button class="simple-row" data-act="lpinadd" data-id="'+i+'">'+badge(pinIcon(p),'aqua',true)+
      '<span><b>'+esc(p.name)+'</b><small>'+esc(pinLabel(p))+'</small></span>'+ic('plus')+'</button>').join('') ||
      '<p class="muted">No matches. Save a food or log a new tag first.</p>';
  }
  function pinEditor() {
    return '<div class="trend-head"><h1>Edit pins</h1><button class="chip" data-act="fback">Cancel</button></div>'+
      '<p class="muted">'+(!pinDraft.length ? 'Tap a plus to keep something at the top of Log.' :
        (pinDraft.length>1 ? 'Drag to reorder. ' : '')+(pinDraft.some(p=>p.type==='tag') ? 'Use 0 minutes for an untimed tag.' : 'The amount is what one tap logs.'))+'</p>'+
      pinDraft.map((p,i)=>'<div class="pin-edit glass" data-pin="'+i+'">'+
        '<button class="pin-grip" data-act="lpinup" data-id="'+i+'" aria-label="Move '+esc(p.name)+' up, or drag to reorder">⠿</button>'+
        '<label><b>'+esc(p.name)+'</b><span><input type="number" inputmode="decimal" step="any" data-amount="'+i+'" value="'+esc(String(pinValue(p)))+'"> '+esc(pinUnit(p))+'</span></label>'+
        '<button class="iconbtn" data-act="lpinremove" data-id="'+i+'" aria-label="Remove '+esc(p.name)+'">'+ic('close')+'</button></div>').join('')+
      '<button class="btn" data-act="lpinsave">Save pins</button><div class="kicker">Add a pin</div>'+
      '<label class="logsearch">'+ic('search')+'<input id="pin-search" type="search" aria-label="Search events and foods" placeholder="Search events and foods" value="'+esc(pinQuery)+'"></label>'+
      '<div id="pin-results">'+availablePins()+'</div>';
  }
  function checkPin(p) {
    const n=p.amount, max={food:10000,water:10000,cardio:1440,tag:1440,caffeine:2000}[p.type];
    if (!Number.isFinite(n) || n>(max || 0) || (p.type==='tag' ? n<0 : n<=0) ||
        (['tag','cardio'].includes(p.type) && !Number.isInteger(n)) || (p.type==='water' && n<1))
      throw new Error('Check the amount for '+p.name);
  }
  function logPin(p) {
    if (!p) { render(); toast('That pin changed. Check your pins and tap again.'); return; }
    checkPin(p);
    if (logDay!==today()) { openLogDay(today()); toast('Check the date and tap again'); return; }
    let at=nowAt(logDay);
    // A pinned workout is one just finished. Cardio entries are stamped at their start (as a timed workout is), so
    // logging it "now" would put it in the future and read as a later workout than it was. Stay on the same day.
    if (p.type==='cardio') {
      const start=LS.localStamp(new Date(Date.now()-p.amount*60000));
      if (LS.dayOf(S,start)===logDay) at=start;
    }
    let e;
    if (p.type==='food') {
      const f=LS.items(S,'food').find(x=>x.id===p.food);
      if (!f || f.name!==p.name || (f.unit || 'serving')!==p.unit) throw new Error('Food changed. Remove and re-pin it.');
      const fields=scaledFood(f,p.amount);
      fields.meal=LS.mealFor(+at.slice(11,13));
      e=LS.add(S,'food',fields,{at});
    } else if (p.type==='tag') {
      if (LS.dayTag(S,logDay,p.name.toLowerCase())) { toast('Already recorded. Edit it in Today so far.'); return; }
      e=LS.setDayTag(S,p.name,'yes',logDay,at,{timed:p.amount>0,min:p.amount || undefined});
    } else if (p.type==='cardio') e=LS.add(S,'cardio',{activity:p.name,min:p.amount},{at});
    else if (p.type==='water') e=LS.add(S,'water',{ml:p.amount},{at});
    else e=LS.add(S,'caffeine',{name:p.name,mg:p.amount},{at});
    haptic(); save(); render();
    toastUndo(p.name+' logged',()=>{ LS.remove(S,e.id); save(); render(); });
  }
  function movePin(from,to) {
    if (from!==to && pinDraft[to]) pinDraft.splice(to,0,pinDraft.splice(from,1)[0]);
  }
  let pinDrag;
  $view.addEventListener('pointerdown',e=>{
    const grip=e.target.closest('.pin-grip');
    if (!grip) return;
    grip.setPointerCapture(e.pointerId);
    pinDrag={grip,from:+grip.dataset.id,y:e.clientY};
  });
  $view.addEventListener('pointermove',e=>{
    if (!pinDrag) return;
    const dy=e.clientY-pinDrag.y;
    if (Math.abs(dy)>5) {
      pinDrag.moved=true;
      pinDrag.grip.parentNode.style.transform='translateY('+dy+'px)';
    }
  });
  $view.addEventListener('pointercancel',()=>{ if(pinDrag) pinDrag.grip.parentNode.style.transform=''; pinDrag=null; });
  $view.addEventListener('pointerup',e=>{
    const drag=pinDrag; pinDrag=null;
    if (!drag || !drag.moved) return;
    if(panel==='edit') {
      drag.grip.parentNode.style.transform='';
      const rows=Array.from($view.querySelectorAll('[data-home]'));
      const i=rows.findIndex(row=>row.getBoundingClientRect().bottom>=e.clientY);
      return sortHome(drag.from,i<0?rows.length-1:i);
    }
    if(flow!=='pins') return;
    drag.grip.parentNode.style.transform='';
    const rows=Array.from($view.querySelectorAll('[data-pin]'));
    const to=rows.findIndex(row=>row.getBoundingClientRect().bottom>=e.clientY);
    movePin(drag.from,to<0 ? rows.length-1 : to);
    render();
  });

  function logAct(a, id) {
    try {
      if (/^lz[a-z]+$/.test(a)) return fdAct(a, id);
      if (a==='lpins') {
        flowReset(); flow='pins'; pinDraft=savedPins().map(p=>({...p}));
        pinQuery=''; pinOptions=pinCatalog(); render(true); return true;
      }
      if (a==='lpinlog') { logPin(savedPins()[+id]); return true; }
      if (flow==='pins' && a.startsWith('lpin')) {
        if (a==='lpinsave') {
          pinDraft.forEach(checkPin); S.logPins=pinDraft; flowReset(); save(); render(true); return true;
        }
        if (a==='lpinadd') { pinDraft.push({...pinOptions[+id]}); pinQuery=''; }
        if (a==='lpinremove') pinDraft.splice(+id,1);
        if (a==='lpinup') movePin(+id,+id-1);
        render(a==='lpinadd'); return true;
      }
      if (a === 'lpane') {
        logPane = id; bulk = entMenu = null; logAll = false;
        fsearch = voiceRes = null; haptic(); render(true); return true;
      }
      if (a === 'lmealadd') {
        flowReset(); flow = 'food'; foodMeal = id; fsearch = voiceRes = null;
        haptic(); render(true); return true;
      }
      if (a === 'lpickfood') {
        flowReset(); flow = 'food'; openSavedFood(id); haptic(); render(true); return true;
      }
      if (a === 'lquicktag') {
        const e = LS.find(S,id), at = nowAt(today());
        if (!e || e.del || e.type !== 'dailyTag' || e.status !== 'yes' ||
            logDay !== today() || LS.dayTag(S,logDay,e.name.toLowerCase())) { render(); return true; }
        const tag = LS.setDayTag(S,e.name,'yes',logDay,at,{timed:e.timed,min:e.min});
        flowReset(); haptic(); save(); render(true);
        toastUndo(e.name+' logged',()=>{ LS.remove(S,tag.id); save(); render(); });
        return true;
      }
      if (a==='lweek') { weekOpen=!weekOpen; render(true); return true; }
      if (a==='lday') {
        if (id===today() || reviewDays().includes(id)) openLogDay(id);
        return true;
      }
      if (a==='ldrink') {
        if (logDay!==today()) { openLogDay(today()); return true; }
        const drink=repeatDrinks().find(x=>x.id===id);
        if (!drink) { render(); toast('Check the amount and try again'); return true; }
        const entry=LS.add(S,drink.type,drink.fields,{at:nowAt(logDay)});
        if (flow === 'events') flowReset();
        haptic(); save(); render();
        toastUndo(drink.label+' logged',()=>{ LS.remove(S,entry.id); save(); render(); });
        return true;
      }
      if (a === 'ltag') {
        var day = logDay || today(); // the day the Log screen shows (calendar day, as everywhere else)
        flowReset(); flow = 'tag'; tagDraft = { day: day, name: '', sel: id ? [LS.tagName(id)] : [], when: 'day' }; render(true); return true;
      }
      if (a === 'ltagstop' || a === 'ltagdrop') { tagStop(a, id); return true; }
      if (flow === 'tag' && a === 'ltagback') { flowReset(); tagDraft = null; render(true); return true; }
      if (flow==='tag' && a==='ltagrule') {
        const names=tagTargets();
        if (names.length!==1 || tagDraft.edit) return true;
        tagReadTime();
        LS.setTagRule(S,names[0],id,today());
        tagDraft.sel=[names[0]]; tagDraft.name=''; tagDraft.typed=false;
        save(); render(); toast('Preference saved for '+names[0]); return true;
      }
      if (flow==='tag' && a==='ltagfocus') {
        tagDraft.sel=[id]; tagDraft.name=''; tagDraft.typed=false;
        tagDraft.when='day'; tagDraft.min=null; tagDraft.at=null;
        render(true); return true;
      }
      if (flow==='tag' && a==='ltagexception') {
        const day=tagDraft.day, key=id.toLowerCase(), rule=LS.tagRules(S,day).get(key);
        const existing=LS.dayTag(S,day,key);
        if (!rule || existing?.status==='yes') return true;
        const status=existing?'clear':rule.mode==='recurring'?'no':'yes';
        const entry=LS.setDayTag(S,id,status,day,nowAt(day));
        save(); render();
        if (entry) toastUndo(id+(status==='yes'?' logged':' skipped'),()=>{ LS.remove(S,entry.id); save(); render(); });
        return true;
      }
      if (flow === 'tag' && a === 'ltagpick') {
        if (tagDraft.edit) { toast('Save this one first, then pick more'); return true; }
        tagReadTime();
        var pn = LS.tagName(id), pl = pn.toLowerCase(), sel = tagDraft.sel || (tagDraft.sel = []);
        var at0 = sel.findIndex(function (n) { return n.toLowerCase() === pl; });
        if (at0 >= 0) sel.splice(at0, 1); else sel.push(pn);
        tagDraft.name = ''; tagDraft.typed = false; render(); return true;
      }
      if (flow === 'tag' && a === 'ltagunpick') {
        tagReadTime();
        if (id === '*') { tagDraft.sel = []; tagDraft.name = ''; }
        else { tagDraft.sel = (tagDraft.sel || []).filter(function (n) { return n !== id; }); if (LS.tagName(tagDraft.name) === id) tagDraft.name = ''; }
        tagDraft.typed = false; render(); return true;
      }
      if (flow === 'tag' && a === 'ltagwhen') { tagReadTime(); tagDraft.when = id === 'time' ? 'time' : 'day'; render(); return true; }
      if (flow === 'tag' && a === 'ltagmin') { tagReadTime(); tagDraft.min = +id; render(); return true; }
      if (flow === 'tag' && a === 'ltagtimer') {
        var tn = tagTargets(); if (!tn.length) { toast('Pick or type a tag first'); return true; }
        if (tagDraft.day !== today()) { toast('A timer runs from now, so it logs for today'); return true; }
        var runs = tagRuns(), stamp = LS.localStamp(new Date()), started = 0;
        tn.forEach(function (n) { if (!runs.some(function (r) { return r.name.toLowerCase() === n.toLowerCase(); })) { runs.push({ name: n, start: stamp }); started++; } });
        S.tagTimers = runs; save(); haptic();
        tagDraft.sel = []; tagDraft.name = ''; tagDraft.typed = false;
        toast(started ? 'Timing ' + (started === 1 ? tn[0] : started + ' tags') + '. Stop it from Log or Today.' : 'Already timing'); render(); return true;
      }
      if (flow === 'tag' && a === 'ltagsort') { tagSort = ['groups', 'Symptoms', 'Interventions'].indexOf(id) >= 0 ? id : 'az'; render(); return true; }
      if (flow === 'tag' && a === 'ltagusualpick') {
        tagDraft.name = LS.usualTags(S, tagDraft.day)[+id] || ''; render(); return true;
      }
      if (flow === 'tag' && a === 'ltagset') {
        tagDraft.name = val('tag-name') || ''; tagReadTime();
        var names = tagDraft.edit ? (tagDraft.sel || []).slice(0, 1) : tagTargets(); if (!names.length) { toast('Type or choose a tag'); return true; }
        var tday = tagDraft.day, tat = nowAt(tday), opt = { id: tagDraft.edit || undefined };
        if (id === 'yes' && tagDraft.when === 'time') {
          var hm = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(tagDraft.at || '') ? tagDraft.at : tat.slice(11, 16);
          tat = LS.stampFor(S, tday, hm); opt.timed = true; opt.min = tagDraft.min;
          if (tat > LS.localStamp(new Date())) { toast('That time hasn’t come yet'); return true; }
        }
        try { names.forEach(function (n) { LS.setDayTag(S, n, id, tday, tat, opt); }); } catch (err) { toast(err.message); return true; }
        save(); haptic();
        var tmsg = names.length > 1 ? names.length + ' tags: ' + (id === 'yes' ? 'happened' : id === 'no' ? 'didn’t happen' : 'cleared') : names[0] + (id === 'clear' ? ' cleared' : id === 'no' ? ': didn’t happen' : ': happened' + (opt.timed ? ' at ' + clock(tat.slice(11, 16)) + (opt.min ? ', ' + minText(+opt.min) : '') : ''));
        if (tagDraft.edit) { flowReset(); tagDraft = null; toast(tmsg); render(true); return true; }
        tagDraft.sel = []; tagDraft.name = ''; tagDraft.typed = false; tagDraft.min = null; tagDraft.when = 'day'; tagDraft.at = null; // ready for the next ones
        toast(tmsg); render(); return true;
      }
      if (flow === 'tag' && ['ltagroutine', 'ltagabsent', 'ltagconfirm'].indexOf(a) >= 0) {
        var name = a === 'ltagabsent' ? LS.usualTags(S, tagDraft.day)[+id] : tagTargets()[0];
        if (a !== 'ltagconfirm' && !name) { toast('Type or choose a tag'); return true; }
        var msg, stay = true;
        var day = tagDraft.day, at = nowAt(day);
        if (a === 'ltagroutine') msg = LS.toggleUsualTag(S, name, day) ? 'Pinned as a usual tag' + (LS.awayOn(S, day) ? ' while away' : '') : 'Removed from usual tags';
        else if (a === 'ltagconfirm') { var added = LS.confirmUsualTags(S, day, at); msg = added ? 'Usual tags confirmed' : 'Usual tags already answered'; }
        else {
          LS.setDayTag(S, name, 'no', day, at);
          msg = name + ': didn’t happen';
        }
        save();
        if (!stay) { flowReset(); tagDraft = null; }
        toast(msg); render(!stay); return true;
      }
      if (a === 'ltoday') { repeatTime = null; bundle = null; logDay = today(); logType = logEdit = null; fsearch = voiceRes = null; }
      else if (a === 'ladd' && id === 'movement') { flowReset(); flow = 'move'; logType = logEdit = null; }
      else if (a === 'ladd') { if (flow === 'other' || flow === 'events') flowReset(); logType = id; logEdit = null; logForm.pre = {}; logForm.base = null; logForm.fav = false; logForm.editNums = false; fsearch = null; logForm.sets = null; logForm.mode = null; }
      else if (a === 'lrepeatno') { repeatTime = null; }
      else if (a === 'lrepeatsave') {
        var r0 = repeatTime, tm = val('lr-time');
        if (!r0 || r0.day !== logDay) return true;
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(tm)) { toast('Choose when you had it'); return true; }
        var stamp = LS.stampFor(S, r0.day, tm);
        repeatTime = null;
        if (r0.combo) quickCombo(r0.id, stamp); else quickFood(r0.id, stamp);
        return true;
      }
      else if (a === 'lfood') { quickFood(id); return true; }
      else if (a === 'lwset') { var wi = document.getElementById('lf-ml'); if (wi) { wi.value = id; wi.focus(); } return true; }
      else if (a === 'lcancel') { clearLogDraft(); logForm.base = null; logForm.fav = false; logForm.editNums = false; logForm.qty = logForm.meal = null; fsearch = null; logType = logEdit = null; logForm.sets = null; logForm.mode = null; }
      // Today's morning check-in is edited where it was made, since Today no longer keeps a second row for it.
      else if (a === 'ledit' && (function (e) { return e.type === 'mood' && e.src === 'morning' && LS.dayOf(S, e.at) === HB.today(S); })(LS.find(S, id) || {})) return qAct('qstart', 'morning');
      else if (a === 'ledit' && (LS.find(S, id) || {}).type === 'dailyTag') {
        var tag = LS.find(S, id);
        flowReset(); flow = 'tag'; tagDraft = { day: tag.day, name: '', sel: [LS.tagName(tag.name)], edit: tag.id, when: tag.timed ? 'time' : 'day', at: tag.at.slice(11, 16), min: tag.min == null ? null : tag.min }; render(true); return true;
      }
      else if (a === 'ledit' && isBath(LS.find(S, id) || {})) { var be = LS.find(S, id); flowReset(); flow = 'bath'; bath = bathNew(); bath.kind = be.type; bath.edit = be.id; bath.flags[be.type] = (be.flags || []).slice(); bath.pick[be.type] = be.type === 'stool' ? be.bristol : be.color; flowAt = be.at; }
      else if (a === 'ledit' && (LS.find(S, id) || {}).type === 'cycle') { var ye = LS.find(S, id); flowReset(); flow = 'cycle'; cy = { page: ye.flow && !(ye.symptoms || []).length && !ye.ovTest && !ye.note ? 'period' : 'sym', back: [], day: ye.day, end: SC.addDays(ye.day, 3) > today() ? today() : SC.addDays(ye.day, 3) }; }
      else if (a === 'ledit' && (LS.find(S, id) || {}).type === 'glp') { var ge = LS.find(S, id); flowReset(); flow = 'glp'; gp = ge.dose ? { page: 'dose', edit: ge.id } : {}; if (ge.dose) flowAt = ge.at; }
      else if (a === 'ledit' && SX.isSexual(LS.find(S, id))) { var xe = LS.find(S, id); flowReset(); flow = 'sex'; sx = { kind: xe.type, edit: xe.id, with: xe.with, protection: xe.protection, libido: xe.libido, erection: xe.erection }; flowAt = xe.at; }
      else if (a === 'ledit' && CR.isCare(LS.find(S, id))) { var ce = LS.find(S, id), inCare = flow === 'care' && care; if (!inCare) flowReset(); flow = 'care'; careEdit(ce, !inCare); flowAt = ce.type === 'exam' ? null : ce.at; flowWhen = false; }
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
        logForm.base = null; logForm.fav = false; logForm.editNums = false; logForm.qty = logForm.meal = null; fsearch = null; logType = logEdit = null; logForm.sets = null; logForm.mode = null; clearLogDraft(); save();
        if (added && flow === 'food' && added.type === 'food') { rememberFood([added]); haptic(); render(); return true; }
        if (added) { haptic(); render(); toastUndo(loggedText(added), function () { LS.remove(S, added.id); save(); render(); toast('Taken back'); }); return true; }
      }
      else if (a === 'ldel') { if (LS.remove(S, id)) { save(); toast('Deleted'); } if (logEdit === id) logEdit = null; }
      else if (a === 'lbulk') { entMenu = null; logAll = true; bulk = { day: logDay || today(), ids: [], to: '', mode: id === 'unit' ? 'unit' : 'move' }; }
      else if (a === 'lbulkunit' && bulk) { var bu = String(id).split(':'); bulk.unit = bu[0]; bulk.meant = bu[1]; }
      else if (a === 'lbulkfix' && bulk && bulk.mode === 'unit') {
        try {
          var fixed = LS.reunit(S, bulk.ids, bulk.unit, bulk.meant), fn = fixed.map(function (p) { return p.id; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).length;
          bulk = null; save(); render();
          toastUndo(fn + (fn === 1 ? ' entry' : ' entries') + ' fixed', function () { if (LS.reunitBack(S, fixed)) { save(); render(); toast('Put back as they were'); } });
        } catch (err) { toast((err.message || 'Could not fix them') + '. Nothing was changed.'); }
        return true;
      }
      else if (a === 'lbun') { entMenu = null; bulk = null; bundleOpen(logDay || today()); }
      else if (a === 'lbunno') { bundle = null; }
      else if (a === 'lbunday' && bundle) { bundleFrom(id); }
      else if (a === 'lbunmode' && bundle) { bundle.mode = id === 'same' ? 'same' : 'now'; bundleFrom(bundle.from); }
      else if (a === 'lbunpick' && bundle) { if (bundle.pick[id]) delete bundle.pick[id]; else bundle.pick[id] = 1; }
      else if (a === 'lbungo') { if (bundle) bundleSave(); return true; }
      else if (a === 'lbulkno') { bulk = null; }
      else if (a === 'lall') { logAll = !logAll; entMenu = null; }
      else if (a === 'lbulkpick' && bulk) { var bv = val('lb-day'); if (bv) bulk.to = bv; bulk.ids = bulk.ids.indexOf(id) >= 0 ? bulk.ids.filter(function (x) { return x !== id; }) : bulk.ids.concat([id]); }
      else if (a === 'lbulkgo' && bulk) {
        var toD = val('lb-day') || bulk.to;
        if (!toD || toD > today()) { toast('Pick a day up to today'); return true; }
        if (toD === bulk.day) { toast('Pick a different day'); return true; }
        try {
          var moved = LS.moveDay(S, bulk.ids, toD), from = bulk.day; bulk = null; save(); render();
          toastUndo(moved.length + (moved.length === 1 ? ' entry' : ' entries') + ' moved to ' + nice(toD, true), function () { LS.moveBack(S, moved); save(); render(); toast('Moved back to ' + nice(from, true)); });
        } catch (err) { toast(err.message || 'Nothing was moved'); }
        return true;
      }
      else if (a === 'lmenu') { entMenu = entMenu === id ? null : id; }
      else if (a === 'ldup') { entMenu = null; logAgain(id); }
      else if (a === 'ldelu') { entMenu = null; deleteWithUndo(id); }
      else if (a === 'lsupp') {
        var it = null; LS.items(S, 'supplement').forEach(function (x) { if (x.id === id) it = x; });
        if (it) { LS.add(S, 'supplement', { name: it.name, dose: it.dose, unit: it.unit, ings: it.ings && it.ings.length ? it.ings : undefined }, { at: nowAt(logDay) }); save(); toast(it.name + ' logged'); }
      }
      else if (a === 'lhabit') {
        var on = LS.forDay(S, logDay).some(function (e) { return e.type === 'habit' && e.item === id; });
        LS.checkHabit(S, id, logDay, !on, { at: nowAt(logDay) }); save();
      }
      else if (a === 'laddhabit') { var hn = val('lnewhabit'); if (!hn) { toast('Name the habit first'); return; } LS.saveItem(S, 'habit', { name: hn }); save(); }
      else if (a === 'laddtodo') { var tn = val('lnewtodo'); if (!tn) { toast('Write the to-do first'); return; } LS.saveItem(S, 'todo', { name: tn, due: val('lnewdue') }); save(); }
      else if (a === 'ltodo') { var td = null; LS.items(S, 'todo').forEach(function (x) { if (x.id === id) td = x; }); if (td) { LS.finishTodo(S, id, !td.done, { at: nowAt(logDay) }); save(); } }
      else if (a === 'ldroptodo') { ask('Delete this to-do?', '', 'Delete', function () { LS.dropItem(S, 'todo', id); save(); render(); }, true); return true; }
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(a === 'ledit' || a === 'ladd'); return true;
  }

  /* ---------- strength form, next-session suggestions, one-tap food, next action ---------- */
  function setsText(e) {
    var sets = e.sets || [], same = sets.length && sets.every(function (x) { return x.reps === sets[0].reps && x.kg === sets[0].kg && !x.side; });
    var load = function (x) { return x.kg === undefined ? '' : ' @ ' + toShow({ unit: 'kg' }, x.kg) + ' ' + LS.shownUnit('kg', S.units) + (e.mode === 'perHand' ? ' each hand' : ''); };
    if (same) return sets.length + ' × ' + sets[0].reps + load(sets[0]);
    return sets.map(function (x) { return (x.side ? x.side + ' ' : '') + x.reps + load(x); }).join(', ');
  }
  // Usual variants offered under the Variant box, next to the ones you've used. Each variant keeps its own records.
  var VARIANTS = ['Barbell', 'Dumbbell', 'Kettlebell', 'Cable', 'Machine', 'Smith machine', 'Band', 'Incline', 'Decline', 'Close grip', 'Wide grip', 'Single-arm', 'Single-leg', 'Paused', 'Tempo', 'Assisted', 'Weighted'];
  function strengthForm() {
    var e = logEdit ? LS.find(S, logEdit) : null, pre = e || logForm.pre || {};
    if (!logForm.sets) logForm.sets = (pre.sets && pre.sets.length ? pre.sets : [{ reps: '' }]).map(function (x) { return { reps: x.reps, kg: x.kg, side: x.side || '' }; });
    var mode = logForm.mode || pre.mode || 'total', unit = LS.shownUnit('kg', S.units);
    var names = {}, vars = {}; LS.ofType(S, 'strength').forEach(function (x) { names[x.exercise] = 1; if (x.variant) vars[x.variant] = 1; });
    VARIANTS.forEach(function (v) { vars[v] = 1; });
    var h = '<div class="glass card" id="logform"><h2>' + (e ? 'Edit strength' : 'Strength') + '</h2>';
    h += fld('Exercise', inp('lf-exercise', pre.exercise, ' list="lf-exlist"')) + '<datalist id="lf-exlist">' + Object.keys(names).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    h += fld('Variant <i>optional, e.g. incline or single-arm</i>', inp('lf-variant', pre.variant, ' list="lf-varlist"')) + '<datalist id="lf-varlist">' + Object.keys(vars).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    h += '<div class="field"><span>Load counted</span><div class="chips">' + [['total', 'Total weight'], ['perHand', 'Per hand'], ['bodyweight', 'Bodyweight']].map(function (m) {
      return '<button class="chip' + (mode === m[0] ? ' on' : '') + '" data-act="lmode" data-id="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div></div>';
    logForm.sets.forEach(function (x, i) {
      // The words over the fields show on the first set only; the rest keep them for a screen reader.
      h += '<div class="setrow' + (i ? '' : ' first') + (mode === 'bodyweight' ? ' bw' : '') + '"><span class="t">Set ' + (i + 1) + '</span>' +
        fld('Reps', '<input id="lf-r' + i + '" type="number" inputmode="numeric" value="' + esc(x.reps === undefined ? '' : x.reps) + '">') +
        (mode === 'bodyweight' ? '' : fld('Weight (' + unit + ')', '<input id="lf-k' + i + '" type="number" inputmode="decimal" step="any" value="' + esc(x.kg === undefined || x.kg === '' ? '' : toShow({ unit: 'kg' }, x.kg)) + '">')) +
        fld('Side', sel('lf-s' + i, [['', 'Both'], ['L', 'Left'], ['R', 'Right']], x.side || '')) + '</div>';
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
      if (mode !== 'bodyweight' && k !== '') {
        var n = parseFloat(k.replace(',', '.'));
        if (S.units === 'us' && typeof x.kg === 'number' && String(toShow({ unit: 'kg' }, x.kg)) === String(n)) o.kg = x.kg; // unchanged: no rounding drift
        else if (isFinite(n)) o.kg = S.units === 'us' ? LS.fromUS(n, 'kg') : n;
      }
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
    if (S.restDays?.[today()]) return '<p>Training suggestions paused for today.</p>';
    var steps = (HB.settings(S).steps = HB.settings(S).steps || {}), list = PR.overview(S, today(), steps);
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

  /* 37.1 Entry actions: the ⋯ button (or a long press) on a Log row offers Edit, Log again now and Delete.
     Log again makes a new entry with a fresh id at today's date and the current time; Delete can be undone. */
  var entMenu = null, bulk = null, logAll = false;
  function canRepeat(e) { return !!e && !e.del && !e.backfilled && LS.TYPES[e.type] && ['mood', 'dailyTag', 'exam', 'note', 'cycle', 'glp'].indexOf(e.type) < 0 && e.src !== 'review' && e.src !== 'hc'; }
  function logAgain(id) {
    var e = LS.find(S, id); if (!canRepeat(e)) return;
    var f = {}; Object.keys(e).forEach(function (k) { if (['id', 'type', 'at', 'day', 'mod', 'src', 'del', 'combo', 'backfilled'].indexOf(k) < 0) f[k] = e[k]; });
    try {
      var n = LS.add(S, e.type, JSON.parse(JSON.stringify(f)), { at: LS.localStamp(new Date()) });
      logDay = n.day; save(); render();
      toastUndo(fmtEntry(n).name + ' logged again · ' + nice(n.day, true) + ', ' + clock(n.at.slice(11)), function () { if (LS.remove(S, n.id)) { save(); render(); } });
    } catch (err) { toast(err.message || 'Could not log it again'); }
  }
  function deleteWithUndo(id) {
    var e = LS.find(S, id); if (!e || e.del) return;
    var copy = JSON.parse(JSON.stringify(e)), name = fmtEntry(e).name;
    if (!LS.remove(S, id)) return;
    if (logEdit === id) logEdit = null;
    save(); render();
    toastUndo(name + ' deleted', function () { if (LS.undelete(S, copy)) { save(); render(); toast('Restored'); } });
  }
  /* 37.5 Wrong-unit fix for the picked entries: say what the numbers really were, see each old and new value,
     then confirm. LS.reunit checks every value before changing any. */
  function unitFixChoices() {
    var seen = {};
    bulk.ids.forEach(function (id) {
      var e = LS.find(S, id); if (!e || e.del || !LS.TYPES[e.type]) return;
      if (e.type === 'strength') { if (e.mode !== 'bodyweight' && (e.sets || []).some(function (x) { return x.kg > 0; })) seen.kg = 1; return; }
      LS.TYPES[e.type].fields.forEach(function (f) { if (f.kind === 'n' && LS.shownUnit(f.unit, 'us') !== f.unit && e[f.k] > 0) seen[f.unit] = 1; });
    });
    return ['kg', 'cm', 'ml', 'km'].filter(function (u) { return seen[u]; });
  }
  function unitFixText(p) {
    var u = bulk.unit, usn = LS.shownUnit(u, 'us'), f = LS.toUS(1, u), n2 = function (v) { return String(+(+v).toFixed(2)); };
    var typed = function (v) { return n2(bulk.meant === 'metric' ? v * f : v); }, wrong = bulk.meant === 'metric' ? usn : u, right = bulk.meant === 'metric' ? u : usn;
    if (p.k === 'sets') {
      var loads = p.old.filter(function (x) { return x.kg > 0; }).map(function (x) { return typed(x.kg); }).filter(function (x, i, l) { return l.indexOf(x) === i; });
      return (loads.length === 1 ? 'Load of ' : 'Loads of ') + loads.join(', ') + ' ' + wrong + (loads.length === 1 ? ' becomes ' : ' become ') + loads.join(', ') + ' ' + right;
    }
    return 'Was ' + typed(p.old) + ' ' + wrong + '. Becomes ' + typed(p.old) + ' ' + right + (LS.shownUnit(u, S.units) !== right ? ' (' + toShow({ unit: u }, p.val) + ' ' + LS.shownUnit(u, S.units) + ')' : '');
  }
  function unitFixForm() {
    var cancel = '<button class="btn ghost" data-act="lbulkno">Cancel</button>', units = unitFixChoices(), us = function (u) { return LS.shownUnit(u, 'us'); };
    if (!bulk.ids.length) return '<p class="small muted" style="margin-top:12px">Nothing picked yet.</p>' + cancel;
    if (!units.length) return '<p class="small muted" style="margin-top:12px">None of the picked entries has a weight, size, amount or distance to fix.</p>' + cancel;
    var h = '<div class="kicker" style="margin-top:12px">The numbers were really in</div><div class="chips">' + units.map(function (u) {
      return ['metric', 'us'].map(function (m) {
        var on = bulk.unit === u && bulk.meant === m;
        return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="lbulkunit" data-id="' + u + ':' + m + '">' + (m === 'metric' ? u + ', not ' + us(u) : us(u) + ', not ' + u) + '</button>';
      }).join('');
    }).join('') + '</div>';
    if (!bulk.unit || units.indexOf(bulk.unit) < 0) return h + '<p class="small muted">Nothing changes until you confirm.</p>' + cancel;
    var plan = null, err = '';
    try { plan = LS.reunit(S, bulk.ids, bulk.unit, bulk.meant, { dry: true }); } catch (e) { err = e.message || 'These can’t be fixed together'; }
    if (!plan) return h + '<p class="small" role="alert">' + esc(err) + '. Nothing will change.</p>' + cancel;
    var ids = plan.map(function (p) { return p.id; }).filter(function (x, i, l) { return l.indexOf(x) === i; }), skip = bulk.ids.length - ids.length;
    plan.forEach(function (p) { h += '<div class="line"><span class="k"><b>' + esc(fmtEntry(LS.find(S, p.id)).name) + '</b><i>' + esc(unitFixText(p)) + '</i></span></div>'; });
    return h + '<p class="small muted">' + ids.length + (ids.length === 1 ? ' entry changes' : ' entries change') + (skip ? '; ' + skip + ' picked ' + (skip === 1 ? 'entry has' : 'entries have') + ' no value in that unit and ' + (skip === 1 ? 'stays as it is' : 'stay as they are') : '') +
      '. Every value is checked first, and if one would be out of range none change. Undo stays available for a few seconds.</p>' +
      '<button class="btn" data-act="lbulkfix">Fix ' + ids.length + '</button>' + cancel;
  }

  /* 37.2 Repeat from another day: a preview of that day's food, water and supplement entries, each with its own
     tick. Food and water start ticked (for a copy made now: this meal's food and the water logged around it);
     supplements and meds never start ticked, since Lumen does not assume a dose was taken. The ticked set is
     saved together or not at all (LS.addAll), and one Undo takes back exactly that set. */
  var bundle = null;
  function bundleRows(day) {
    return LS.forDay(S, day).filter(function (e) { return (e.type === 'food' || e.type === 'water' || e.type === 'supplement' && !e.skipped) && !e.backfilled; })
      .sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
  }
  function bundleDays(to) { var out = []; for (var i = 1; i <= 30 && out.length < 4; i++) { var d = SC.addDays(to, -i); if (bundleRows(d).length) out.push(d); } return out; }
  // A copy that keeps its old clock time can't land later than now.
  function bundleLate(e) { return !!bundle && bundle.to === today() && bundle.mode === 'same' && LS.stampFor(S, bundle.to, e.at.slice(11, 16)) > LS.localStamp(new Date()); }
  function bundleFrom(day) {
    var rows = bundleRows(day); if (!rows.length) return;
    bundle.from = day; bundle.pick = {};
    if (bundle.mode === 'now') {
      var meal = LS.mealFor(new Date().getHours()), mins = function (e) { return +e.at.slice(11, 13) * 60 + +e.at.slice(14, 16); };
      var foods = rows.filter(function (e) { return e.type === 'food' && e.meal === meal; });
      foods.forEach(function (e) { bundle.pick[e.id] = 1; });
      rows.forEach(function (e) { if (e.type === 'water' && foods.some(function (f) { return Math.abs(mins(f) - mins(e)) <= 60; })) bundle.pick[e.id] = 1; });
    } else rows.forEach(function (e) { if (e.type !== 'supplement' && !bundleLate(e)) bundle.pick[e.id] = 1; });
  }
  function bundleOpen(to) {
    var days = bundleDays(to);
    if (!days.length) { toast('No food, water or supplements in the 30 days before'); return; }
    bundle = { to: to, mode: to === today() ? 'now' : 'same', pick: {} };
    bundleFrom(days[0]);
  }
  function bundleForm() {
    var b = bundle, rows = bundleRows(b.from), days = bundleDays(b.to), n = rows.filter(function (e) { return b.pick[e.id] && !bundleLate(e); }).length;
    var h = '<div class="fhdr"><button class="iconbtn" data-act="lbunno" aria-label="Back to Log">' + ic('back') + '</button><h2>Repeat from another day</h2></div>';
    h += '<div class="glass card"><p class="small muted">Copies go to ' + esc(nice(b.to)) + '. Nothing is saved until you tap Add.</p><div class="kicker">From</div><div class="chips">' + days.map(function (d) {
      return '<button class="chip' + (d === b.from ? ' on' : '') + '" aria-pressed="' + (d === b.from) + '" data-act="lbunday" data-id="' + d + '">' + esc(d === SC.addDays(today(), -1) ? 'Yesterday' : nice(d, true)) + '</button>';
    }).join('') + '</div>';
    if (b.to === today()) h += '<div class="kicker" style="margin-top:10px">Time</div><div class="chips">' + [['now', 'Now'], ['same', 'Same times as then']].map(function (m) {
      return '<button class="chip' + (b.mode === m[0] ? ' on' : '') + '" aria-pressed="' + (b.mode === m[0]) + '" data-act="lbunmode" data-id="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>';
    else h += '<p class="small muted" style="margin-top:10px">Each copy keeps the clock time it had on ' + esc(nice(b.from, true)) + '.</p>';
    h += '</div>';
    [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack'], ['food', 'Food'], ['water', 'Water'], ['supplement', 'Supplements and meds']].forEach(function (g) {
      var list = rows.filter(function (e) { return (e.type === 'food' ? (['breakfast', 'lunch', 'dinner', 'snack'].indexOf(e.meal) >= 0 ? e.meal : 'food') : e.type) === g[0]; });
      if (!list.length) return;
      h += '<div class="glass card bunlist"><div class="kicker">' + g[1] + '</div>' + (g[0] === 'supplement' ? '<p class="small muted">Not ticked for you. Tick a dose only if you took it.</p>' : '');
      list.forEach(function (e) {
        var f = fmtEntry(e), late = bundleLate(e), on = !!b.pick[e.id] && !late;
        var detail = late ? 'Later than now' : e.type === 'food' ? foodSub(e) : e.type === 'supplement' ? LS.doseWords(e.dose, e.unit) + (e.slot ? ' · ' + todOf(e.slot)[1].toLowerCase() + ' dose' : '') : f.detail;
        h += '<button class="erow' + (on ? ' on' : '') + '" role="checkbox" aria-checked="' + on + '"' + (late ? ' disabled' : '') + ' data-act="lbunpick" data-id="' + esc(e.id) + '">' + '<span class="tickbox' + (on ? ' on' : '') + '">' + (on ? ic('check') : '') + '</span>' +
          '<span class="k"><b>' + esc(f.name) + '</b>' + (detail ? '<i>' + esc(detail) + '</i>' : '') + '</span><span class="t">' + esc(clock(e.at.slice(11))) + '</span></button>';
      });
      h += '</div>';
    });
    return h + '<button class="btn" data-act="lbungo"' + (n ? '' : ' disabled') + '>Add ' + (n ? n + (n === 1 ? ' entry' : ' entries') : 'entries') + '</button><button class="btn ghost" data-act="lbunno">Cancel</button>' +
      '<p class="small muted">The ticked entries are saved together, or none are if one can’t be. Undo takes back only these.</p>';
  }
  function bundleSave() {
    var b = bundle, src = bundleRows(b.from).filter(function (e) { return b.pick[e.id] && !bundleLate(e); });
    if (!src.length) { toast('Tick at least one entry'); return; }
    var stamp = nowAt(b.to), drop = ['id', 'type', 'at', 'day', 'mod', 'src', 'del', 'combo', 'backfilled'];
    var rows = src.map(function (e) {
      var f = {}; Object.keys(e).forEach(function (k) { if (drop.indexOf(k) < 0) f[k] = e[k]; });
      return { type: e.type, fields: f, at: b.mode === 'now' && b.to === today() ? stamp : LS.stampFor(S, b.to, e.at.slice(11, 16)) };
    });
    try {
      var es = LS.addAll(S, rows, { notAfter: b.to === today() ? LS.localStamp(new Date()) : '' });
      bundle = null; save(); haptic(); render();
      toastUndo(es.length + (es.length === 1 ? ' entry' : ' entries') + ' added to ' + nice(b.to, true), function () {
        var n = 0; es.forEach(function (e) { if (LS.remove(S, e.id)) n++; });
        if (n) { save(); render(); toast('Taken back'); }
      });
    } catch (err) { toast((err.message || 'Could not add them') + '. Nothing was added.'); }
  }
  function toastUndo(msg, undo, label) {
    // Not over the support page: "… logged · Undo" repeats the words that were just written (the entry is still in Log to remove).
    if (support) return;
    var t = document.getElementById('toast');
    t.innerHTML = esc(msg) + ' <button class="undo" data-undo="1">' + esc(label || 'Undo') + '</button>';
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
    return '<div class="glass card"><h2 class="df-name">' + esc(repeatTime.name) + '</h2><p class="muted small">Add to ' + esc(nice(repeatTime.day)) + '. Lumen won’t guess a time.</p>' +
      '<label class="field"><span>Time you ate</span><input type="time" id="lr-time" required></label>' +
      '<div class="row2"><button class="btn" data-act="lrepeatsave">Log entry</button><button class="btn ghost" data-act="lrepeatno">Cancel</button></div></div>';
  }
  function quickCombo(id, at) {
    if (!at && flow === 'food' && flowAt) at = flowAt;
    if (!at && logDay && logDay < today()) { chooseRepeatTime(id, true); return; }
    var es = LS.logCombo(S, id, { at: at || nowAt(logDay || today()), meal: flow === 'food' && foodMeal || undefined });
    save();
    if (flow === 'food' && tab === 'log') { rememberFood(es); haptic(); render(); return; }
    render();
    toastUndo(es.length + (es.length === 1 ? ' food' : ' foods') + ' logged at ' + clock(es[0].at.slice(11)), function () { es.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
  }
  // Save one meal of the day as a combo: its foods, by their saved entries, logged together next time.
  function saveMealCombo(meal) {
    var es = LS.forDay(S, logDay).filter(function (e) { return e.type === 'food' && e.meal === meal; }), ids = [], names = [], por = [];
    es.forEach(function (e) { var it = savedFood(e.name); if (it && ids.indexOf(it.id) < 0) { ids.push(it.id); names.push(e.name); por.push(e); } });
    var name = 'My usual ' + meal + ': ' + names.join(' + ');
    LS.saveCombo(S, name.length > 80 ? name.slice(0, 77) + '…' : name, ids, { portions: por }); save(); render(); toast('Saved. One tap logs the whole ' + meal + ' next time.');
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
    logForm.pre = p; logForm.base = Object.assign({}, p); logForm.qty = p.qty; logForm.meal = flow === 'food' ? mealNow() : LS.mealFor(new Date().getHours());
  }
  function quickFood(id, at) {
    if (!at && flow === 'food' && flowAt) at = flowAt;
    if (!at && logDay && logDay < today()) { chooseRepeatTime(id, false); return; }
    var e = LS.logSaved(S, 'food', id, { at: at || nowAt(logDay || today()), meal: flow === 'food' && foodMeal || undefined });
    if (flow === 'events') flowReset();
    save();
    if (flow === 'food' && tab === 'log') { rememberFood([e]); haptic(); render(); return; }
    render();
    toastUndo(e.name + ' logged at ' + clock(e.at.slice(11)), function () { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
  }

  // One clear next action for Today: something late, then a fast log, then a habit, then a check-in.
  // "Not today" on the Next card hides that suggestion until tomorrow, and the next one in line shows instead.
  function nextSkipped(x) { var k = S.nextSkip, key = x.act + ':' + (x.id || ''); return !!(k && k.day === today() && (k.keys || []).indexOf(key) >= 0) || neverOn('next:' + key); }
  /* 37.4 Suggestions hidden for good, one by one. S.neverSuggest maps a key ('next:<action>' for the Today card,
     'tip:<pattern>' for the Patterns suggestion, 'limit:<exposure>' for the one-thing ranking) to { label, at }.
     Settings → Hidden suggestions lists them with Show again. Safety prompts and first-run setup can't be hidden. */
  var nextShown = null;
  var NEVER_LABEL = { 'next:qstart:morning': 'Morning check-in', 'next:qstart:evening': 'Evening review', 'next:bquick:move': 'Movement suggestions on Today', 'next:nabreathe:': 'Start winding down' };
  function neverCan(key) { return key !== 'next:nacheck:' && key !== 'next:qstart:setup'; }
  function neverOn(key) { return neverCan(key) && !!(S.neverSuggest && S.neverSuggest[key]); }
  function neverHide(key, label) {
    if (!neverCan(key)) return;
    (S.neverSuggest = S.neverSuggest || {})[key] = { label: String(NEVER_LABEL[key] || label || 'Suggestion').slice(0, 80), at: today() };
    save(); haptic(); render(); toast('Hidden for good. Settings, Hidden suggestions brings it back.');
  }
  function neverKeys() { return Object.keys(S.neverSuggest || {}).filter(function (k) { return neverCan(k) && S.neverSuggest[k] && typeof S.neverSuggest[k].at === 'string'; }).sort(function (a, b) { return S.neverSuggest[b].at.localeCompare(S.neverSuggest[a].at) || a.localeCompare(b); }); }
  function neverTips() { var o = {}; neverKeys().forEach(function (k) { if (k.indexOf('tip:') === 0) o[k.slice(4)] = 1; }); return o; }
  function nextAction(onToday) {
    var o, ok = function (x) { return !nextSkipped(x); };
    var d = HB.today(S), hr = new Date().getHours(), T = HB.todosFor(S, d);
    if (LS.checkin(S,today())?.issue) if (ok(o = {text:'Progression paused',sub:'Review today’s symptoms',act:'nacheck',id:'',btn:'Review'})) return o;
    var late = T.overdue.concat(T.today.filter(function (t) { return t.time >= 0 && t.time <= hr * 60 + new Date().getMinutes(); })).filter(function (t) { return ok({ act: 'natodo', id: t.id }); })[0];
    if (late) if (ok(o = { text: late.name, sub: late.due < d ? 'To-do, late' : 'To-do, due now', act: 'natodo', id: late.id, btn: 'Done' })) return o;
    var qd = S.sample ? null : QZ.due(S, d);
    if (qd === 'setup') if (ok(o = { text: 'Set up Lumen', sub: 'One minute: your goals, daily floor and sleep times', act: 'qstart', id: 'setup', btn: 'Start' })) return o;
    if (qd === 'morning') if (ok(o = { text: 'Morning check-in', sub: 'Sleep, energy and stress in three taps', act: 'qstart', id: 'morning', btn: 'Start' })) return o;
    if (qd === 'evening') if (ok(o = { text: 'Evening review', sub: 'Check your log and wrap up your day', act: 'qstart', id: 'evening', btn: reviewDrafts[HB.today(S)]?'Resume':'Start' })) return o;
    if (S.quizDone?.evening===d) return null;
    // Tonight: a bedtime dose coming due, then the wind-down. These come before the day's other suggestions.
    if (!S.sample) try {
      var b = bedNow(), nm = hr * 60 + new Date().getMinutes(), nmx = nm < 720 ? nm + 1440 : nm, sst = suppState(today());
      var due = bedSupps().filter(function (x) { var at = BD.doseAt(b.target, x); return !sst[x.id + '|bedtime'] && nmx >= at - 20 && nmx <= b.target + 60 && ok({ act: 'nasupp', id: x.id }); })[0];
      if (due) if (ok(o = { text: due.name, sub: 'Due ' + clockMin(BD.doseAt(b.target, due)) + ' · bed by ' + clockMin(b.target), act: 'nasupp', id: due.id, btn: 'Taken' })) return o;
      var w = QZ.windDown(S, today()), breathed = LS.forDay(S, d).some(function (e) { return e.type === 'breath' && BD.clockMin(e.at) >= w.at - 30; });
      if (w.on && !breathed && nmx >= w.at - 10 && nmx <= b.target + 30) if (ok(o = { text: 'Start winding down', sub: 'Bed by ' + clockMin(b.target) + ' for your best sleep', act: 'nabreathe', id: '', btn: 'Breathe' })) return o;
    } catch (e) { }
    if (S.restDays?.[today()]) return null;
    // The weekly action comes after time-sensitive prompts. Opening it never
    // logs a workout or marks the goal done.
    // 0.75.1: each action keeps to its own part of the day (RM.fitsNow), so the wind-down waits for the evening.
    if (onToday && !S.sample && (S.weeklyGoals?.[RM.weekOf(d)] || S.roadmap?.on) && !S.workout) {
      const p = focusToday();
      let night = null; try { night = { wind: QZ.windDown(S, today()).at, bed: bedNow().target }; } catch (e) { night = null; }
      if (RM.fitsNow(p.plan.key, hr * 60 + new Date().getMinutes(), night) && !p.paused && !p.current.done && p.progress.count<p.progress.target &&
          ok(o = {text:p.goal.title, sub:p.label+' · '+goalProgressText(p), act:'mopen', id:'roadmap', btn:'View goal'})) return o;
    }
    var mode = dayMode(), late = nearBed(), tnx = mode === 'push' && !late ? trainingDue() : null;
    if (tnx) if (ok(o = { text: tnx.name, sub: 'Push day · ' + tnx.word + ' · ' + tnx.plan, act: 'bquick', id: 'move', btn: 'Start' })) return o;
    var pg = OP.plan(S, d), kc = calNow(S.days[d], d);
    if (mode !== 'mvd' && !late && hr >= 15 && hr < 21 && kc != null && pg.cal > 0 && kc < pg.cal * 0.5) if (ok(o = { text: 'Walk for 15 minutes', sub: fmtNum(Math.round(pg.cal - kc)) + ' active kcal to today\'s target', act: 'bquick', id: 'move', btn: 'Start' })) return o;
    if (QZ.gear(S, d) === 'mvd') {
      var fl = QZ.floor(S, d, HB.habitsFor(S, d, true).some(function (x) { return x.done && x.value; })).filter(function (x) { return !x.done; })[0];
      if (fl) if (ok(o = { text: fl.label, sub: 'Daily floor · minimum viable day', act: 'qfloor', id: fl.k, btn: 'Go' })) return o;
    }
    var s = LS.summary(S, d), fav = LS.quick(S, 'food', 1)[0];
    if (fav && s.foods === 0 && hr >= 6 && hr < 11) if (ok(o = { text: 'Log ' + fav.name, sub: 'One tap, at the time you tap', act: 'nafood', id: fav.id, btn: 'Log it' })) return o;
    var hab = HB.habitsFor(S, d, true).filter(function (x) { return x.scheduled && !x.excused && !x.skipped && !x.done && !x.h.avoid && partDue(x.h) && (x.week === null || x.week < 1); }).filter(function (x) { return ok({ act: 'nahabit', id: x.h.id }); })[0];
    if (hab) hab.streak = HB.streak(S, hab.h, d);
    if (hab) if (ok(o = { text: hab.h.name, sub: 'Habit' + (hab.streak > 1 ? ' · ' + hab.streak + '-day streak' : ''), act: 'nahabit', id: hab.h.id, btn: hab.h.kind === 'check' ? 'Tick' : '+' + (hab.h.step || 1) })) return o;
    if (!s.checkedIn) if (ok(o = { text: 'How do you feel?', sub: 'Quick check-in: energy and stress', act: 'nacheck', id: '', btn: 'Check in' })) return o;
    return null;
  }
  function naAct(a, id) {
    try {
      var d = HB.today(S);
      if (a === 'naskip') {
        var k = S.nextSkip && S.nextSkip.day === today() ? S.nextSkip : { day: today(), keys: [] };
        if (k.keys.indexOf(id) < 0) k.keys.push(id);
        S.nextSkip = k;
        if (id.startsWith('qstart:')) (S.dismissedQuiz ||= {})[id.slice(7)]=d;
        var nlabel = nextShown && nextShown.key === id ? nextShown.text : '';
        save(); render();
        if (neverCan('next:' + id) && (nlabel || NEVER_LABEL['next:' + id])) toastUndo('Hidden until tomorrow', function () { neverHide('next:' + id, nlabel); }, 'Never suggest');
        else toast('Hidden until tomorrow');
        return true;
      }
      if (a === 'natodo') { HB.finish(S, id, { day: d }); save(); toast('Done'); }
      else if (a === 'nafood') { logDay = today(); quickFood(id); return true; }
      else if (a === 'nahabit') { HB.tap(S, id, d); save(); }
      else if (a === 'nafocus') { NS.done(S, d, id === 'small'); save(); toast(id === 'small' ? 'Small version done. That counts as a full day.' : 'Done'); }
      else if (a === 'nafsize') { NS.choose(S, d, id); save(); }
      else if (a === 'nalight') {
        var Hl = LS.saveItem(S, 'habit', { name: 'Morning daylight', tod: 'morning', created: d, cue: 'Within 30 minutes of waking', small: 'Two minutes at an open door or window',
          menu: ['Ten minutes outside', 'Coffee outdoors', 'A short walk round the block'] });
        NS.setFocus(S, Hl.id); save(); toast('Morning daylight is your focus habit');
      }
      else if (a === 'nacheck') { openLogDay(today()); flow = 'checkin'; render(); return true; }
      else if (a === 'nabreathe') { qAct('qbreathe', '4-7-8'); return true; }
      else if (a === 'nasupp') return metAct('msupp', id);
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(); return true;
  }

  /* ---------- lighter logging: food usuals, supplements, check-in, workouts with a live timer ---------- */
  // Each big tile opens one short screen made for that thing. The plain forms stay for editing an entry, for the
  // things under More, and for adding a workout after the fact.
  var flow = null, flowAt = null, flowWhen = false, foodMeal = null, foodAdded = [], foodBatches = [], suppEdit = false, ci = null, mvOther = false, mvPast = false, sPick = null, moreOpen = false, wHide = false, wTimer = null;
  var rcp = null;
  function flowReset() { rcp = null; flowReset0(); }
  function flowReset0() { moveEdit=moveCustom=false; bathCamStop(); bath = null; sx = null; cy = null; gp = null; glpFrom = null; care = null; sForm = null; flow = null; flowAt = null; flowWhen = false; foodList = 'saved'; foodEdit=false; foodMeal = null; foodSlot = null; foodAdded = []; foodBatches = []; suppEdit = false; ci = null; mvOther = false; mvPast = false; sPick = null; }
  var SVG = {
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    bed: '<path d="M3 18V7M3 14h18v4M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5M6.5 12.5a1.5 1.5 0 1 0 0-.01"/>',
    sunrise: '<path d="M3 18h18M1 21h22M6 18a6 6 0 0 1 12 0M12 4v4M3 8l3 3M21 8l-3 3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    lungs: '<path d="M12 4v7M12 11c-1.5 1-2.5 1.2-3.5 1M12 11c1.5 1 2.5 1.2 3.5 1M8.5 7.5C6 8 4 12 4 16.5c0 1.6 1.4 2.5 3 2 2-.6 2.5-2.5 2.5-5V8.5M15.5 7.5C18 8 20 12 20 16.5c0 1.6-1.4 2.5-3 2-2-.6-2.5-2.5-2.5-5V8.5"/>',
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
    grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    check: '<path d="M5.5 12.5l4.5 4.5 8.5-10"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    down: '<path d="M7 10l5 5 5-5"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    play: '<path d="M8 5.5v13l10.5-6.500z"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
    drop: '<path d="M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500z"/>',
    dotc: '<circle cx="12" cy="12" r="4"/>',
    loo: '<path d="M7 3.5h5v7H7zM5 10.5h14a7 7 0 0 1-14 0zM9.500 17l-1 3.500h7l-1-3.500"/>',
    chev: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    wind: '<path d="M3 9h10.5a2.8 2.8 0 1 0-2.8-2.8M3 14.5h15a2.8 2.8 0 1 1-2.8 2.8M3 11.75h5.5"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    temp: '<path d="M12 4a2 2 0 0 0-2 2v8.5a4 4 0 1 0 4 0V6a2 2 0 0 0-2-2z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    star: '<path class="f" d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    spark: '<path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6-5.6-1.9 5.6-1.9z"/>',
    pen: '<path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5 4 20zM14.5 6l3 3"/>',
    arrowup: '<path d="M12 18V6M7 11l5-5 5 5"/>',
    arrowdn: '<path d="M12 6v12M7 13l5 5 5-5"/>',
    dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M8.3 8.3h.01M15.7 8.3h.01M12 12h.01M8.3 15.7h.01M15.7 15.7h.01" stroke-width="2.6"/>',
    flame: '<path d="M12 3c.5 3.5 4.5 5 4.5 10a4.500 4.500 0 0 1-9 0c0-2 1-3.500 2-4.500.3 1.5 1 2.300 1.800 2.500C11 9 10.500 6 12 3z"/>',
    flag: '<path d="M6 21V4M6 5h11.5L15 8.5l2.5 3.500H6"/>',
    repeat: '<path d="M17 3.500l3 3-3 3M4 11.500v-1a4 4 0 0 1 4-4h12M7 20.500l-3-3 3-3M20 12.500v1a4 4 0 0 1-4 4H4"/>',
    bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/>',
    ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
    undo: '<path d="M8 5.500L4 9.500l4 4M4.500 9.500H14a5 5 0 0 1 0 10h-3"/>',
    bt: '<path d="M7 7.500l10 9-5 4.500V3l5 4.500-10 9"/>',
    ringi: '<ellipse cx="12" cy="12.500" rx="7.500" ry="8"/><ellipse cx="12" cy="12.500" rx="4.800" ry="5.300"/>',
    key: '<circle cx="8" cy="15.500" r="3.500"/><path d="M10.500 13L19 4.500M15.500 8l2.500 2.500"/>',
    bolt: '<path d="M13 3L5.500 13.500H12l-1 7.500 7.500-10.500H12z"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.5"/>',
    sync: '<path d="M19.500 12a7.500 7.500 0 0 1-13 5M4.500 12a7.500 7.500 0 0 1 13-5M17.500 3.500V7H14M6.500 20.500V17H10"/>',
    alert: '<path d="M12 4.500l8.500 15h-17zM12 10.500v4M12 17v.5"/>',
    folder: '<path d="M3.500 7a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.500"/><path d="M12 12h.01" stroke-width="2.6"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
    eye: '<path d="M2.5 12s3.500-6.500 9.500-6.500S21.500 12 21.500 12s-3.500 6.500-9.500 6.500S2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    tooth: '<path d="M9.500 3.500c-2.200 0-3.500 1.700-3.500 4 0 2.500 1 3.800 1.500 6.500.4 2.300.6 6.500 2 6.500 1.500 0 1.200-5 2.500-5s1 5 2.500 5c1.400 0 1.600-4.200 2-6.500.5-2.700 1.500-4 1.500-6.500 0-2.300-1.300-4-3.500-4-1.500 0-1.800.8-2.500.8S11 3.500 9.500 3.500z"/>',
    cam: '<path d="M4 8.500A2 2 0 0 1 6 6.500h2l1.500-2h5l1.500 2h2a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.500"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    glass: '<path d="M7 3.5h10l-1.2 8.3a3.8 3.8 0 0 1-7.6 0zM12 15.6v4.900M8.500 20.500h7M7.600 7.500h8.800"/>',
    scale: '<rect x="3.500" y="3.500" width="17" height="17" rx="4.500"/><path d="M8 9.500a5.500 5.500 0 0 1 8 0l-2 2.300a2.500 2.500 0 0 0-4 0zM12 11l1-2.200"/>',
    tape: '<circle cx="10" cy="11" r="6.500"/><circle cx="10" cy="11" r="2"/><path d="M10 17.500h10.500v-3M14 17.500v-1.800M17.500 17.500v-1.800"/>',
    flask: '<path d="M9.500 3.500h5M10.500 3.500V9L5.500 18a1.700 1.700 0 0 0 1.500 2.500h10a1.700 1.700 0 0 0 1.500-2.500l-5-9V3.500M8 14.500h8"/>',
    clip: '<rect x="5.500" y="4.500" width="13" height="16" rx="2"/><path d="M9 4.500v-1h6v1M9 10h6M9 13.500h6M9 17h3.500"/>',
    care: '<rect x="3.500" y="3.500" width="17" height="17" rx="5"/><path d="M12 8v8M8 12h8"/>'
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
    var m = { food: ['food', 'teal'], supplement: ['pill', 'peri'], mood: ['face', 'violet'], strength: ['lift', 'violet'], workout: ['pulse', 'rose'], water: ['drop', 'aqua'], caffeine: ['bolt', 'peri'], stool: ['loo', 'peri'], urine: ['loo', 'aqua'], sexual: ['heart', 'rose'], libido: ['heart', 'violet'], oral: ['tooth', 'aqua'], eye: [e.care === 'compress' ? 'temp' : 'drop', e.care === 'compress' ? 'rose' : 'aqua'], skin: ['spark', 'rose'], symptom: ['pulse', 'violet'], exam: ['clip', 'peri'], metric: ['flask', 'teal'], weight: ['scale', 'teal'], alcohol: ['glass', 'rose'], measure: ['tape', 'violet'], note: ['pen', 'violet'], dailyTag: ['flag', 'aqua'] }[e.type] || (e.type === 'cardio' ? cardioIcon(e.activity) : ['dotc', 'aqua']);
    return badge(m[0], m[1], true);
  }
  // 14:05 -> 2:05 PM
  function clock(t) { var h = +String(t).slice(0, 2), m = String(t).slice(3, 5); return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); }
  function whenLabel(at) { var d = LS.dayOf(S, at); return (d === today() ? '' : nice(d, true) + ', ') + clock(at.slice(11)); }
  function stampOf(ms) { return LS.localStamp(new Date(ms)); }
  function flowStamp() { return flowAt || nowAt(logDay || today()); }
  function mmss(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + pad(m) : m) + ':' + pad(s % 60); }
  function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }

  // Top of a short screen: back, its name, and the time the entry will carry (now unless changed).
  // Long text for one line of a list: cut at a word, with an ellipsis so it reads as cut.
  function cut(t, n) {
    t = String(t || '').trim(); if (t.length <= n) return t;
    var s = t.slice(0, n), sp = s.lastIndexOf(' ');
    return (sp > n * 0.6 ? s.slice(0, sp) : s).replace(/[\s,.;:–-]+$/, '') + '…';
  }
  function flowHead(title, whenText) {
    var h = '<div class="fhdr"><button class="iconbtn" data-act="fback" aria-label="Back">' + ic('back') + '</button><h2>' + esc(title) + '</h2>' +
      (whenText ? '<button class="chip whenchip' + (flowAt ? ' on' : '') + '" data-act="fwhen">' + ic('clock') + esc(whenText) + ic('down') + '</button>' : '') + '</div>';
    if (flowWhen && flow !== 'supp') {
      h += '<div class="glass card">' + whenField(flowStamp());
      if (flow === 'food') h += '<div class="chips mealpick" style="margin-top:4px">' + ['breakfast', 'lunch', 'dinner', 'snack'].map(function (m) { return '<button class="chip' + (mealNow() === m ? ' on' : '') + '" data-act="ffmeal" data-id="' + m + '">' + cap(m) + '</button>'; }).join('') + '</div>';
      h += '<div class="row2"><button class="btn" data-act="fwhenok">Use this time</button><button class="btn ghost" data-act="fwhennow">Back to now</button></div></div>';
    }
    return h;
  }
  function whenText() { return flowAt ? whenLabel(flowAt) : (logDay || today()) === today() ? 'Now' : nice(logDay, true); }

  /* ----- log home ----- */
  function repeatDrinks() {
    const drinks=[], start=SC.addDays(today(),-29), now=LS.localStamp(new Date());
    const recent=S.log.slice(-400).filter(e=>!e.del && e.day>=start && e.at<=now);
    const water=recent.filter(e=>e.type==='water' && e.ml>0 && e.ml<=10000);
    if (water.length) {
      const ml=usualWater(water);
      drinks.push({type:'water',id:'water-'+ml,fields:{ml},
        label:'Water · '+toShow({unit:'ml'},ml)+' '+LS.shownUnit('ml',S.units)});
    }
    const last=recent.filter(e=>e.type==='caffeine' && e.name && e.mg>0 && e.mg<=2000)
      .sort((a,b)=>b.at.localeCompare(a.at))[0];
    if (last) drinks.push({type:'caffeine',id:last.id,fields:{name:last.name,mg:last.mg},
      label:last.name+' · '+last.mg+' mg'});
    return drinks;
  }
  var logPane = 'all', foodList = 'saved', foodEdit=false;
  const MEALS = ['breakfast','lunch','dinner','snack'];
  // "2 scoops", "3 slices (40 g)", "1 egg". Only counted things take an s; grams, ounces and typed-in units stay as saved.
  const COUNTED = /^(scoop|serving|slice|cup|piece|bar|bottle|can|packet|pack|egg|bowl|shake|container|bag|tablespoon|teaspoon|stick|cookie|link|wrap|muffin|pancake|taco|burger|meal|pouch|glass|sandwich|dish|patty)(?= \(|$)/i;
  function unitFor(qty, unit) {
    return !unit || !(+qty > 1) ? unit || '' : String(unit).replace(COUNTED, w => /(ch|sh|ss)$/i.test(w) ? w+'es' : /y$/i.test(w) ? w.slice(0,-1)+'ies' : w+'s');
  }
  L._unitFor = unitFor;
  function foodAmount(e) {
    return [e.qty != null ? num1(e.qty) : '', unitFor(e.qty, e.unit)].filter(Boolean).join(' ');
  }
  function foodPortion(x) {
    return [foodAmount(x),Number.isFinite(x.kcal) ? num(x.kcal)+' kcal' : ''].filter(Boolean).join(' · ') || foodSub(x);
  }
  function foodNumbers(list, key) {
    const known = list.map(e => e[key]).filter(Number.isFinite);
    if (!known.length) return '–';
    return num(known.reduce((sum,n) => sum+n, 0)) + (known.length < list.length ? '+' : '');
  }
  /* 0.92 (Ev, Dec 21): logging leads the Food page. Search and Scan sit at the very top with your usual foods one tap
     under them; then your own times if you set any, the day's total and what you ate. Meal sections and set times are
     opt-in from Arrange your day at the foot of the page; a phone that never chose gets the plain list. */
  function foodDiary(d, s) {
    const foods = LS.forDay(S,d).filter(e => e.type === 'food'), fd = FY.settings(S);
    let h = fdQuick(d);
    if (fd.mode === 'times') h += fdRoutines(d, foods);
    // 0.89: calories only up here (Ev's pick, Dec 20); protein and the rest stay in Meal quality below and on Health.
    h += '<div class="pin-head"><span class="kicker">'+(d===today()?'Today so far':esc(nice(d)))+'</span><span class="small muted">'+foods.length+(foods.length===1?' entry':' entries')+'</span></div>'+
      '<div class="logstats n1" role="group" aria-label="Logged so far"><div><b>'+(s.kcal > 0 ? num(s.kcal) : '–')+'</b><span>kcal</span></div></div>';
    if (foods.some(e => !Number.isFinite(e.kcal)))
      h += '<p class="muted small">Some foods have no calories saved. The total counts known values only.</p>';
    if (fd.mode === 'meals') for (const m of MEALS) h += fdMeal(d, m, foods);
    else h += fdTimeList(d, foods);
    const more = mealCard(d)+gapCard(d);
    return h + foodCoverage(d,s) + (more ? detail('Meal quality and nutrient gaps',more) : '') + fdArrange(fd);
  }
  // The top of the Food page: one search field (with the microphone inside it), a Scan button beside it, and your
  // favorite and recent foods as one-tap chips. In your own times the routine's food is left out: its checklist is below.
  function fdQuick(d) {
    const fd = FY.settings(S), rf = fd.mode === 'times' ? fd.routines.map(r => r.food) : [], seen = {}, picks = [];
    const all = LS.items(S,'food').filter(x => rf.indexOf(x.id) < 0);
    all.filter(x => x.fav).concat(all.filter(x => x.lastUsed).sort((a,b) => String(b.lastUsed).localeCompare(String(a.lastUsed))))
      .forEach(x => { if (!seen[x.id] && picks.length < 8) { seen[x.id] = 1; picks.push(x); } });
    return '<div class="fd-quick"><div class="logfind"><button class="lf-open" data-act="lzfind" aria-label="Search foods">'+ic('search')+'<span>Search foods</span></button>'+
      (d===today() ? '<button class="iconbtn" data-act="lzvoice" aria-label="Say what you had">'+ICON.mic+'</button>' : '')+'</div>'+
      '<button class="fd-scan" data-act="lzscan" aria-label="Scan a barcode">'+ICON.scan+'<span>Scan</span></button></div>'+
      (picks.length ? '<div class="chips fd-favs" role="group" aria-label="Log again">'+picks.map(x => '<button class="chip" data-act="lfood" data-id="'+esc(x.id)+'" aria-label="Log '+esc(x.name)+'">'+ic('plus')+esc(x.name)+'</button>').join('')+'</div>' : '');
  }
  // Arrange your day: how this phone's Food page groups what you eat, right where you see it. Each phone keeps its own.
  function fdArrange(fd) {
    const said = { timeline: 'Everything you eat in time order. Nothing to fill in.', meals: 'Breakfast, lunch, dinner and snacks, each with its own add button.',
      times: fd.routines.length ? 'Your set times sit under Search, one tap each.' : 'A food you have at set times, such as a shake at 7, 9 and 11, becomes one tap each.' }[fd.mode];
    return '<div class="pin-head"><span class="kicker">Arrange your day</span></div><div class="glass card fd-arrange"><div class="seg">'+
      [['timeline','List'],['meals','Meals'],['times','Set Times']].map(o => '<button data-act="lzmode" data-id="'+o[0]+'"'+(fd.mode === o[0] ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"')+'>'+o[1]+'</button>').join('')+'</div>'+
      '<p class="small muted">'+said+'</p>'+(fd.mode === 'times' ? '<button class="linkbtn" data-act="xset" data-id="food">'+(fd.routines.length ? 'Change times and reminders' : 'Set up your times')+'</button>' : '')+'</div>';
  }
  /* ----- 0.89 food by your own day (foodday.js): routines at set times, meals, or a plain timeline ----- */
  var fdOpen = null, foodSlot = null;
  function fdNow() { return LS.localStamp(new Date()); }
  function fdEntryRow(e) {
    const sub = [e.backfilled ? 'Review' : clock(e.at.slice(11)),foodAmount(e)].filter(Boolean).join(' · ');
    return '<button class="simple-row" data-act="ledit" data-id="'+esc(e.id)+'"><span><b>'+esc(e.name)+'</b><small>'+
      esc(sub)+'</small></span><span>'+(Number.isFinite(e.kcal) ? num(e.kcal)+' kcal' : '–')+'</span></button>';
  }
  function fdMeal(d, m, foods) {
    const entries = foods.filter(e => (MEALS.includes(e.meal) ? e.meal : LS.mealFor(+e.at.slice(11,13))) === m);
    const skipped = FY.skips(S, d).indexOf('meal@' + m) >= 0, nowMeal = d === today() && m !== 'snack' && LS.mealFor(new Date().getHours()) === m && !entries.length;
    let h = '<section class="diary-meal glass'+(nowMeal && !skipped ? ' fd-now' : '')+'"><div class="between"><h2>'+cap(m)+'</h2>'+
      '<button class="addb" data-act="lmealadd" data-id="'+m+'" aria-label="Add '+m+'">'+ic('plus')+'</button></div>';
    if (skipped && !entries.length) h += '<p class="muted">Skipped</p><div class="chips fd-chips"><button class="chip" data-act="lzmunskip" data-id="'+m+'">Undo</button></div>';
    else if (nowMeal) {
      const u = fdUsual(m), y = fdYesterday(m);
      h += '<p class="muted">Nothing logged yet. Tap one:</p><div class="chips fd-chips">'+
        (u ? '<button class="chip on" data-act="lcombo" data-id="'+esc(u.id)+'">My Usual</button>' : '')+
        (y.length ? '<button class="chip'+(u ? '' : ' on')+'" data-act="lzyest" data-id="'+m+'">Same as Yesterday</button>' : '')+
        '<button class="chip" data-act="lmealadd" data-id="'+m+'">Search</button><button class="chip" data-act="lzmskip" data-id="'+m+'">Skipped</button></div>';
    }
    else if (!entries.length) h += '<p class="muted">Nothing logged yet</p>';
    for (const e of entries) h += fdEntryRow(e);
    return h + '</section>';
  }
  // A saved "My usual lunch: …" meal, the one used most.
  function fdUsual(m) { return LS.combos(S).filter(c => String(c.name).toLowerCase().indexOf('my usual ' + m) === 0).sort((a,b) => (b.uses||0) - (a.uses||0))[0] || null; }
  function fdYesterday(m) { return LS.forDay(S, SC.addDays(today(), -1)).filter(e => e.type === 'food' && !e.del && e.meal === m); }
  function fdRoutines(d, foods) {
    const fd = FY.settings(S), all = FY.slots(S, d, foods, fdNow());
    if (!fd.routines.length) return '<div class="glass card"><h2>Your Own Times</h2><p class="muted small">Add a food you have at set times, such as a shake at 7, 9 and 11. Each time becomes one tap.</p><button class="btn" data-act="xset" data-id="food">Set Up Your Times</button></div>';
    return fd.routines.map(r => {
      const list = all.filter(x => x.routine.id === r.id), c = FY.count(list);
      if (!list.length) return '<div class="glass card"><h2 class="df-name">'+esc(r.name)+'</h2><p class="muted small">No times yet.</p><button class="btn ghost" data-act="xset" data-id="food">Add Times</button></div>';
      return '<section class="glass card fd-rt"><div class="between"><h2 class="df-name">'+esc(r.name)+'</h2><small class="muted">'+c.done+' of '+c.all+(d === today() ? ' today' : '')+'</small></div>'+list.map(fdSlotRow).join('')+'</section>';
    }).join('');
  }
  function fdSlotRow(x) {
    const e = x.entry, k = esc(x.key), late = x.state === 'due' ? FY.mins(fdNow().slice(11,16)) - x.min : 0;
    const sub = x.state === 'done' ? 'Had it ' + clock(e.at.slice(11)) : x.state === 'skipped' ? 'Skipped' : x.state === 'due' ? (late > 0 ? 'Due ' + (late >= 60 ? Math.floor(late/60) + ' h ' + (late%60 ? late%60 + ' min ' : '') : late + ' min ') + 'ago' : late < 0 ? 'Coming up' : 'Due now') : x.state === 'open' ? 'Not logged' : FY.clock(x.time);
    let h = '<div class="fd-row '+x.state+'"><button class="fd-ck'+(e ? ' on' : '')+'" data-act="lztick" data-id="'+k+'" aria-label="'+esc(x.name)+(e ? ', had it. Tap to take it back' : ', mark as had')+'">'+(e ? ic('check') : x.state === 'skipped' ? '<i>–</i>' : '')+'</button>'+
      '<button class="fd-nm" data-act="lzopen" data-id="'+k+'" aria-expanded="'+(fdOpen === x.key)+'"><b>'+esc(x.name)+'</b><small>'+esc(sub)+'</small></button>'+
      (x.state === 'due' ? '<button class="btn sm fd-had" data-act="lzhad" data-id="'+k+'">Had It</button>' : '')+'</div>';
    if (fdOpen === x.key) {
      const isT = LS.dayOf(S, fdNow()) === (logDay || today());
      h += '<div class="chips fd-chips fd-in">'+(x.state === 'done' ? '<button class="chip" data-act="lzundo" data-id="'+k+'">Take It Back</button>' :
        x.state === 'skipped' ? '<button class="chip" data-act="lzunskip" data-id="'+k+'">Undo Skip</button>' :
        (isT ? '<button class="chip on" data-act="lznow" data-id="'+k+'">Now</button>' : '')+'<button class="chip" data-act="lzat" data-id="'+k+'">At '+FY.short(x.time)+'</button>'+
        '<button class="chip" data-act="lzhalf" data-id="'+k+'">Half</button><button class="chip" data-act="lzskip" data-id="'+k+'">Skip</button><button class="chip" data-act="lzother" data-id="'+k+'">Other Food</button>')+'</div>';
    }
    return h;
  }
  function fdTimeList(d, foods) {
    const l = foods.slice().sort((a,b) => String(a.at).localeCompare(String(b.at)));
    return '<section class="diary-meal glass fd-list">'+(l.length ? l.map(fdEntryRow).join('') : '<p class="muted">Nothing logged yet'+(d === today() ? '. Search or scan above.' : '')+'</p>')+'</section>';
  }
  function fdSlot(k) {
    const at = String(k).lastIndexOf('@'), r = FY.find(S, String(k).slice(0, at)), t = String(k).slice(at + 1);
    return r && FY.okTime(t) ? { r: r, t: t, key: k } : null;
  }
  function fdDay() { return tab === 'log' ? (logDay || today()) : today(); }
  // Log one slot: now, or at its own time (a past day always uses its own time), whole or half.
  function fdLog(k, when, half) {
    const x = fdSlot(k); if (!x) { toast('That time was removed'); return; }
    const d = fdDay(), stamp = when === 'slot' || d !== LS.dayOf(S, fdNow()) ? d + 'T' + x.t : fdNow();
    if (FY.slots(S, d, LS.forDay(S, d), fdNow()).some(s => s.key === k && s.entry)) { toast('Already logged'); return; }
    const it = LS.items(S, 'food').filter(i => i.id === x.r.food)[0];
    const e = it ? LS.logSaved(S, 'food', it.id, { at: stamp }) : LS.add(S, 'food', { name: x.r.name, meal: LS.mealFor(+stamp.slice(11, 13)) }, { at: stamp });
    if (half) {
      NUTR.forEach(n => { if (Number.isFinite(e[n])) e[n] = Math.round(e[n] / 2 * 10) / 10; });
      e.qty = Number.isFinite(+e.qty) && +e.qty > 0 ? +e.qty / 2 : 0.5;
    }
    e.slot = k; FY.setSkip(S, d, k, false); fdOpen = null; save(); haptic(); render();
    toastUndo(FY.slotName(x.r, x.t) + (half ? ', half,' : '') + ' logged at ' + clock(e.at.slice(11)), () => { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
  }
  function fdAct(a, id) {
    const d = fdDay();
    if (a === 'lzopen') { fdOpen = fdOpen === id ? null : id; haptic(); render(); return true; }
    if (a === 'lzfind' || a === 'lzscan' || a === 'lzvoice') {
      flowReset(); flow = 'food'; foodMeal = LS.mealFor(new Date().getHours()); foodSlot = null; fsearch = voiceRes = null; haptic();
      if (a === 'lzscan') { startScan(); return true; }
      render(true);
      if (a === 'lzvoice') voiceStart();
      else setTimeout(function () { const q = document.getElementById('lf-q'); if (q && q.focus) q.focus(); }, 60);
      return true;
    }
    if (a === 'lzmode') {
      if (FY.MODES.indexOf(id) < 0) return true;
      fdSave(function (f) { f.mode = id; }); haptic();
      if (id === 'times' && !FY.settings(S).routines.length) toast('Set up your times to see them here');
      return true;
    }
    if (a === 'lzhad' || a === 'lznow') { fdLog(id, 'now'); return true; }
    if (a === 'lzat') { fdLog(id, 'slot'); return true; }
    if (a === 'lzhalf') { fdLog(id, 'now', true); return true; }
    if (a === 'lztick') {
      const s = FY.slots(S, d, LS.forDay(S, d), fdNow()).filter(x => x.key === id)[0];
      if (!s) return true;
      if (s.entry) return fdAct('lzundo', id);
      if (s.state === 'skipped') return fdAct('lzunskip', id);
      // Ticking one that came and went means you had it then; the one that's due, or one still to come, is now.
      fdLog(id, s.state === 'open' ? 'slot' : 'now'); return true;
    }
    if (a === 'lzundo') {
      const s = FY.slots(S, d, LS.forDay(S, d), fdNow()).filter(x => x.key === id)[0];
      if (s && s.entry) { const e = s.entry, copy = JSON.parse(JSON.stringify(e)); LS.remove(S, e.id); fdOpen = null; save(); render(); toastUndo(s.name + ' taken back', () => { LS.undelete(S, copy); save(); render(); }); }
      return true;
    }
    if (a === 'lzskip' || a === 'lzunskip') { FY.setSkip(S, d, id, a === 'lzskip'); fdOpen = null; save(); haptic(); render(); if (a === 'lzskip') toast('Skipped. Nothing counts against you.'); return true; }
    if (a === 'lzmskip' || a === 'lzmunskip') { FY.setSkip(S, d, 'meal@' + id, a === 'lzmskip'); save(); haptic(); render(); return true; }
    if (a === 'lzother') {
      const x = fdSlot(id); if (!x) return true;
      fdOpen = null; flowReset(); flow = 'food'; foodMeal = LS.mealFor(+x.t.slice(0, 2)); foodSlot = id; fsearch = voiceRes = null; haptic(); render(true); return true;
    }
    if (a === 'lzyest') {
      const ys = fdYesterday(id); if (!ys.length) return true;
      const at = nowAt(d), es = ys.map(y => LS.add(S, 'food', Object.assign(LS.foodSnap(y) || { name: y.name }, { meal: id }), { at: at }));
      save(); haptic(); render();
      toastUndo(cap(id) + ' logged, same as yesterday', () => { es.forEach(e => LS.remove(S, e.id)); save(); render(); toast('Taken back'); });
      return true;
    }
    return false;
  }
  // Today: the next food, with its button (Ev's pick A). Times: the slot that's due or comes within the hour.
  // Meals: the meal of this hour while it's empty, when there is a usual or yesterday's to repeat.
  function foodNextCard() {
    const fd = FY.settings(S), d = today(), foods = LS.forDay(S, d);
    if (fd.mode === 'times') {
      const list = FY.slots(S, d, foods, fdNow()), x = FY.next(list, fdNow()); if (!x) return '';
      const c = FY.count(list), late = FY.mins(fdNow().slice(11, 16)) - x.min;
      return '<div class="glass card fd-next"><span class="kicker">Food · Next '+esc(FY.labelOf(x.routine))+'</span><div class="between"><span class="k"><h2 class="df-name">'+esc(x.name)+'</h2><p class="muted small">'+
        (x.state === 'due' ? (late > 0 ? 'Due ' + (late >= 60 ? Math.floor(late/60) + ' h ' + (late%60 ? late%60 + ' min ' : '') : late + ' min ') + 'ago' : late < 0 ? 'At ' + FY.clock(x.time) : 'Due now') : 'At ' + FY.clock(x.time))+' · '+c.done+' of '+c.all+' so far</p></span>'+
        '<button class="btn sm" data-act="lzhad" data-id="'+esc(x.key)+'">Had It</button></div></div>';
    }
    if (fd.mode !== 'meals') return '';
    const m = LS.mealFor(new Date().getHours());
    if (m === 'snack' || foods.some(e => e.type === 'food' && e.meal === m) || FY.skips(S, d).indexOf('meal@' + m) >= 0) return '';
    const u = fdUsual(m), y = u ? [] : fdYesterday(m); if (!u && !y.length) return '';
    const what = u ? String(u.name).replace(/^my usual [a-z]+:\s*/i, '') : y.map(e => e.name).join(' + ');
    return '<div class="glass card fd-next"><span class="kicker">Food · '+cap(m)+' Next</span><div class="between"><span class="k"><h2 class="df-name">'+esc(what)+'</h2><p class="muted small">'+(u ? 'Your usual' : 'Same as yesterday')+'</p></span>'+
      (u ? '<button class="btn sm" data-act="lcombo" data-id="'+esc(u.id)+'">Log It</button>' : '<button class="btn sm" data-act="lzyest" data-id="'+m+'">Log It</button>')+'</div></div>';
  }
  // A Had It from a notification, made while Lumen was closed.
  function fdTake(a, stamp) {
    const x = fdSlot(a.id + '@' + String(a.slot || '').replace(/^(\d\d)(\d\d)$/, '$1:$2')); if (!x) return 0;
    if (FY.slots(S, a.day, LS.forDay(S, a.day), null).some(s => s.key === x.key && s.entry)) return 0;
    const at = LS.dayOf(S, stamp) === a.day ? stamp : a.day + 'T' + x.t, it = LS.items(S, 'food').filter(i => i.id === x.r.food)[0];
    const e = it ? LS.logSaved(S, 'food', it.id, { at: at }) : LS.add(S, 'food', { name: x.r.name, meal: LS.mealFor(+at.slice(11, 13)) }, { at: at });
    e.slot = x.key; FY.setSkip(S, a.day, x.key, false); return 1;
  }

  function eventPicker(d) {
    if (flow === 'other') return '<div class="fhdr"><button class="iconbtn" data-act="fback" aria-label="Back to Log">'+
      ic('back')+'</button><h2>Other</h2></div>'+eventOptions(d,'');
    return '<div class="trend-head"><h1>Add event</h1><button class="iconbtn" data-act="fback" aria-label="Close">'+ic('back')+'</button></div>'+
      (d !== today() ? '<p class="muted">'+esc(nice(d,true))+'</p>' : '')+
      '<label class="logsearch">'+ic('search')+'<input id="event-search" type="search" placeholder="Find an event" aria-label="Find an event" autocomplete="off"></label>'+
      '<div id="event-options">'+eventOptions(d,'')+'</div>';
  }
  function eventOptions(d, query, inline=false) {
    const term = query.trim().toLowerCase();
    const browse = [
      ['supp','pill','peri','Supplements / Meds',suppActive().length ? '' : 'Set up your list','medicine vitamins medication'],
      ['checkin','face','violet','Check In','','check-in mood energy stress'],
      ['move','pulse','rose','Movement','','workout strength cardio run treadmill walk exercise'],
      ['bath','loo','peri','Bathroom','','urine stool'],
      ['tag','flag','aqua','Tags','','daily tag'],
      ['other','grid','teal','Other']
    ];
    const other = [['breathe','wind','teal','Breathe','','breathing breath calm relax 4-7-8 box slow sigh wind down'],
      ['food','food','teal','Food','','meals breakfast dinner lunch snack barcode'],
      ['care','care','aqua','Care',careSub(d),'labs oral teeth skin'],
      ['sex','heart','rose','Sexual health','','libido']];
    if (cycleOn()) other.push(['cycle','drop','rose','Cycle',cycleSub(d)]);
    if (glpOn()) other.push(['glp','pill','violet',GL.settings(S).name,glpLine(),'glp-1 medication injection shot dose ozempic wegovy mounjaro zepbound semaglutide tirzepatide']);
    other.push(...QUICK.filter(q => q[0] !== 'tag'));
    const row = ([id,icon,tone,title,sub,keywords,action]) => {
      if (term && ![title,sub,keywords].join(' ').toLowerCase().includes(term)) return '';
      const act = action || (id === 'breathe' ? 'bquick' : id === 'tag' ? 'ltag' : QUICK.some(q => q[0] === id) ? 'ladd' : 'fopen');
      return '<button class="simple-row" data-act="'+act+'"'+(act === 'ltag' ? '' : ' data-id="'+esc(id)+'"')+'>'+
        badge(icon,tone,true)+'<span><b>'+esc(title)+'</b>'+(sub ? '<small>'+esc(sub)+'</small>' : '')+
        '</span>'+(action ? '<span class="quick-plus">'+ic('plus')+'</span>' : CHEV)+'</button>';
    };
    if (inline) return browse.map(row).join('');
    if (flow === 'other') return other.map(row).join('');
    const quick = [];
    if (d === today()) {
      const foods = LS.quick(S,'food',3,{today:d});
      const pushFood = f => quick.push([f.id,'food','violet',f.name,foodPortion(f),'food','lfood']);
      if (foods.length) pushFood(foods.shift());
      for (const drink of repeatDrinks()) {
        const [name,amount] = drink.label.split(' · ');
        quick.push([drink.id,drink.type === 'water' ? 'drop' : 'bolt','peri',name,amount,drink.type,'ldrink']);
      }
      const since = SC.addDays(d,-30);
      const tag = LS.ofType(S,'dailyTag').reverse().find(e => e.status === 'yes' && e.day < d &&
        e.day >= since && !LS.dayTag(S,d,e.name.toLowerCase()));
      if (tag) quick.push([tag.id,'flag','aqua',tag.name,tag.min ? tag.min+' min' : 'Happened','tag','lquicktag']);
      foods.forEach(pushFood);
    }
    const picks = quick.map(row).filter(Boolean).slice(0,3).join('');
    let rows = (term ? browse.concat(other) : browse).map(row).join('');
    if (term.length >= 2) {
      // Search can jump straight to a saved food or preselect a tag. Neither writes a record.
      const match = x => x.name.toLowerCase().includes(term);
      const result = (act,id,title,sub) => '<button class="simple-row" data-act="'+act+'" data-id="'+esc(id)+
        '"><span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span>'+CHEV+'</button>';
      rows += LS.items(S,'food').filter(match).slice(0,5).map(f=>result('lpickfood',f.id,f.name,foodPortion(f))).join('');
      rows += LS.allTags(S).filter(match).slice(0,5).map(t=>result('ltag',t.name,t.name,'Tag')).join('');
    }
    return (picks ? '<div class="kicker">Quick add</div>'+picks : '')+
      (rows ? '<div class="kicker">Browse</div>'+rows : picks ? '' : '<p class="muted">No matching events</p>');
  }

  /* The day at a glance above the timeline. Calories always lead. The rest are only the things this person actually
     tracks: logged on 5 or more of the last 14 days (protein and fiber: on days with food), most-used first, three at most. */
  function logStats(d, s) {
    var span = spanDays(d, 14), sums = span.map(function (x) { return x === d ? s : LS.summary(S, x); });
    var used = function (f) { return sums.filter(f).length; };
    var cand = [
      ['protein', used(function (x) { return x.protein > 0; }), s.protein > 0 ? num(s.protein) + ' g' : '–', 'protein'],
      ['fiber', used(function (x) { return x.fiber > 0; }), s.fiber > 0 ? num(s.fiber) + ' g' : '–', 'fiber'],
      ['water', used(function (x) { return x.waterMl > 0; }), s.waterMl > 0 ? (S.units === 'us' ? num(s.waterMl / 29.5735) + ' oz' : num(s.waterMl) + ' ml') : '–', 'water'],
      ['move', used(function (x) { return x.workoutMin > 0; }), s.workoutMin > 0 ? num(s.workoutMin) + ' min' : '–', 'workout'],
      ['supps', used(function (x) { return x.supplements.length > 0; }), String(s.supplements.length), s.supplements.length === 1 ? 'supplement' : 'supplements'],
      ['caffeine', used(function (x) { return x.caffeineMg > 0; }), s.caffeineMg > 0 ? num(s.caffeineMg) + ' mg' : '–', 'caffeine']
    ].filter(function (c) { return c[1] >= 5; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
    // Protein rides with calories from the first food on, so a new log is not a lone number.
    if (!cand.some(function (c) { return c[0] === 'protein'; }) && s.protein > 0 && cand.length < 3) cand.unshift(['protein', 0, num(s.protein) + ' g', 'protein']);
    // Four totals in the row leave no room for the long word.
    var st = [[s.kcal > 0 ? num(s.kcal) : '–', 'kcal']].concat(cand.map(function (c) { return [c[2], c[0] === 'supps' && cand.length === 3 ? 'supps' : c[3]]; }));
    return '<div class="logstats n' + st.length + '" role="group" aria-label="Logged so far">' + st.map(function (x) { return '<div><b>' + esc(x[0]) + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>';
  }
  function logHome(d, s) {
    const w = S.workout;
    let h = '<div class="trend-head"><h1>Log</h1><button class="chip" data-act="lweek" aria-label="Recent days">'+
      esc(d===today()?'Today':nice(d,true))+ic('down')+'</button></div>';
    if (!bulk) h += '<div class="seg ttabs">'+['all','food'].map(k =>
      '<button data-act="lpane" data-id="'+k+'" aria-pressed="'+(logPane===k)+'"'+(logPane===k?' class="on"':'')+'>'+cap(k)+'</button>').join('')+'</div>';
    if (d!==today()) h+='<button class="linkbtn" data-act="ltoday">Back to today</button>';
    if (logPane === 'food' && !bulk) return h + foodDiary(d,s);

    if (!S.sample && reviewDays().includes(d) && (reviewDrafts[d] || d!==today()))
      h+='<button class="btn ghost" data-act="qreview" data-id="'+d+'">'+
        (reviewDrafts[d]?'Return to evening review':reviewDone(d)?'Edit evening review':'Review evening')+' · '+esc(nice(d,true))+'</button>';
    if (w) h += '<button class="glass card wbanner" data-act="fwshow">' + badge(w.kind === 'strength' ? 'lift' : cardioIcon(w.activity)[0], w.kind === 'strength' ? 'violet' : cardioIcon(w.activity)[1], true) +
      '<span class="k"><b>' + esc(w.kind === 'strength' ? 'Strength' : w.activity) + (w.endAt ? ' finished, not saved yet' : ' in progress') + '</b><i id="wtime">' + mmss(wElapsed(w, Date.now())) + '</i></span><em>Open</em></button>';
    if (d === today()) h += tagTimerCard();
    if (voiceRes) h += voiceCard();
    if (fsearch) h += searchResults();
    var es = LS.forDay(S, d).filter(function (e) { return e.type !== 'habit' && e.type !== 'todo' && !CR.isHistory(e); });
    if (s.issue) h+=line('Progression paused',s.issue)+'<button class="btn ghost" data-act="issue-clear">Mark symptoms resolved</button>';
    const full=!!bulk;
    if (!bulk) {
      // 0.73: search leads the page as one field, with the microphone inside it.
      h+='<div class="logfind"><button class="lf-open" data-act="fopen" data-id="events" aria-label="Search events">'+ic('search')+
        '<span>'+(d===today() ? 'Search or say what to log' : 'Search what to log')+'</span></button>'+
        (d===today() ? '<button class="iconbtn" data-act="xvoice" aria-label="Say it">'+ICON.mic+'</button>' : '')+'</div>';
      if (d===today()) h+=pinStrip();
      h+='<div class="pin-head"><span class="kicker">Browse</span></div><div class="glass pin-browse">'+eventOptions(d,'',true)+'</div>';
      // Entries show without a tap once there are any; closing the fold sticks while the page stays up.
      // A fold that was drawn empty was never closed by hand, so the day's first entry opens it.
      const fold=document.getElementById('log-history');
      const open=d!==today() || logAll || entMenu || (fold && fold.getAttribute('data-n')!=='0' ? fold.open : es.length > 0);
      h+='<details class="pin-history" data-n="'+es.length+'" id="log-history"'+(open?' open':'')+'><summary class="glass"><b>'+
        (d===today()?'Today so far':esc(nice(d)))+'</b><span>'+es.length+(es.length===1?' entry':' entries')+'</span>'+ic('down')+'</summary>'+
        logStats(d,s);
    }
    h += '<div class="glass card dlog' + (full ? '' : ' slim') + '"><div class="dlogh"><h2>Entries</h2>' +
      (bulk ? '' : '<button class="iconbtn sm" data-act="lall" aria-label="Log tools" aria-expanded="' + !!logAll + '">' + ic('dots') + '</button>') + '</div>';
    // forDay is chronological. Reverse the copy so every entry is visible, newest first.
    es.reverse();
    const allN = es.length;
    if (bulk && bulk.day !== d) bulk = null;
    if (logAll && !bulk) h += '<div class="chips logtools"><button class="chip" data-act="night-tag">' + ic('moon') + 'Tag last night</button>' + (bundleDays(d).length ? '<button class="chip" data-act="lbun">Repeat from another day</button>' : '') +
      (es.length > 1 ? '<button class="chip" data-act="lbulk">Move to another day</button><button class="chip" data-act="lbulk" data-id="unit">Fix a wrong unit</button>' : '') + '</div>';
    if (!es.length) h += '<div class="empty-log">' + ic('pen') + '<b>' + (d === today() ? 'Nothing logged yet today' : 'Nothing logged that day') + '</b><span>Choose a category above to log your first entry.</span></div>';
    if (bulk) h += '<p class="small">' + (bulk.mode === 'unit' ? 'Tap the entries that were typed in the wrong unit, then say what the numbers really were.' : 'Tap the entries to move, then pick the day. Times stay the same.') + '</p>';
    es.forEach(function (e) {
      var f = bulk ? fmtEntry(e) : entryShown(e, full);
      if (bulk) {
        var on = bulk.ids.indexOf(e.id) >= 0;
        h += '<button class="erow' + (on ? ' on' : '') + '" data-act="lbulkpick" data-id="' + esc(e.id) + '" aria-pressed="' + on + '">' + (on ? badge('check', 'teal') : entryBadge(e)) + '<span class="k"><b>' + esc(f.name) + '</b></span><span class="t">' + esc(clock(e.at.slice(11))) + '</span></button>';
        return;
      }
      if (!full) {
        var tm = e.backfilled ? 'Review' : e.type === 'dailyTag' && !e.timed ? 'All day' : clock(e.at.slice(11));
        h += '<button class="tl-row" data-act="ledit" data-id="'+esc(e.id)+'"><time>'+esc(tm.replace(/ [AP]M$/,''))+(/ [AP]M$/.test(tm)?'<small>'+tm.slice(-2)+'</small>':'')+'</time>'+entryBadge(e)+
          '<span><b>'+esc(f.name)+'</b>'+(f.detail ? '<small>'+esc(f.detail)+'</small>' : '')+'</span></button>';
        // Long press: the row's small menu, as on Habits.
        if (entMenu === e.id) h += '<div class="chips emenu tl-menu"><button class="chip" data-act="ledit" data-id="' + esc(e.id) + '">Edit</button>' +
          (canRepeat(e) ? '<button class="chip" data-act="ldup" data-id="' + esc(e.id) + '">Log again now</button>' : '') +
          '<button class="chip" data-act="ldelu" data-id="' + esc(e.id) + '">Delete</button></div>';
        return;
      }
      h += '<div class="erow2"><button class="erow" data-act="ledit" data-id="' + esc(e.id) + '">' + entryBadge(e) + '<span class="k"><b>' + esc(f.name) + '</b>' + (f.detail ? '<i>' + esc(f.detail) + '</i>' : '') + '</span><span class="t">' + esc(e.backfilled?'Review':clock(e.at.slice(11))) + '</span></button>' +
        '<button class="iconbtn sm emore" data-act="lmenu" data-id="' + esc(e.id) + '" aria-label="More for ' + esc(f.name) + '" aria-expanded="' + (entMenu === e.id) + '">' + ic('dots') + '</button></div>';
      if (entMenu === e.id) h += '<div class="chips emenu"><button class="chip" data-act="ledit" data-id="' + esc(e.id) + '">Edit</button>' +
        (canRepeat(e) ? '<button class="chip" data-act="ldup" data-id="' + esc(e.id) + '">Log again now</button>' : '') +
        '<button class="chip" data-act="ldelu" data-id="' + esc(e.id) + '">Delete</button></div>';
    });
    if (bulk && bulk.mode === 'unit') h += unitFixForm();
    else if (bulk) {
      var to = bulk.to || SC.addDays(d, -1);
      h += '<label class="field" style="margin-top:12px"><span>Move to</span><input id="lb-day" type="date" max="' + today() + '" value="' + esc(to) + '"></label>' +
        '<p class="small muted">' + (bulk.ids.length ? bulk.ids.length + (bulk.ids.length === 1 ? ' entry moves' : ' entries move') + ' from ' + esc(nice(d, true)) + ' to the day above, each at its own time. Undo stays available for a few seconds.' : 'Nothing picked yet.') + '</p>' +
        '<button class="btn" data-act="lbulkgo"' + (bulk.ids.length ? '' : ' disabled') + '>Move ' + (bulk.ids.length || '') + '</button><button class="btn ghost" data-act="lbulkno">Cancel</button>';
    }
    if (!full) return h + '</div></details>';
    // A meal with two foods or more can be saved as a combo, so the whole meal logs with one tap.
    ['breakfast', 'lunch', 'dinner', 'snack'].forEach(function (m) {
      var names = []; es.forEach(function (e) { if (e.type === 'food' && e.meal === m && !e.combo && savedFood(e.name) && names.indexOf(e.name) < 0) names.push(e.name); });
      if (names.length >= 2 && !LS.combos(S).some(function (c) { return c.name.indexOf(': ' + names.join(' + ')) > 0; }))
        h += '<button class="chip" style="margin-top:10px" data-act="lsavecombo" data-id="' + m + '">Save this ' + m + ' as a usual meal</button>';
    });
    return h + '</div>';
  }

  function rememberFood(entries) {
    var ids = entries.map(function (e) { return e.id; });
    foodAdded = foodAdded.concat(ids);
    foodBatches.push(ids);
  }
  /* ----- food: your usuals for this meal, one tap each ----- */
  function mealNow() { return foodMeal || LS.mealFor(+flowStamp().slice(11, 13)); }
  function foodSub(x) { return [x.kcal !== undefined ? Math.round(x.kcal) + ' kcal' : '', x.protein !== undefined ? Math.round(x.protein) + ' g protein' : ''].filter(Boolean).join(' · ') || (x.unit ? num1(x.qty || 1) + ' ' + unitFor(x.qty, x.unit) : 'No numbers saved'); }
  // Yesterday's entries for this meal, offered as one tap while this meal is still empty. Not on an earlier
  // day with no time set, since Lumen won't guess a time there.
  function yesterdayMeal(meal) {
    var at = flowStamp(), d = LS.dayOf(S, at);
    if (!flowAt && d < today()) return [];
    var isMeal = function (e) { return e.type === 'food' && e.meal === meal && !e.del; };
    if (LS.forDay(S, d).some(isMeal)) return [];
    return LS.forDay(S, SC.addDays(d, -1)).filter(isMeal);
  }
  function viewFood() {
    const meal = mealNow(), saved = foodList === 'saved';
    const cmb = saved ? LS.combos(S) : comboChips(), yest = yesterdayMeal(meal);
    foodAdded = foodAdded.filter(function (id) { var e = LS.find(S, id); return e && !e.del; });
    // Other Food for a slot of your own times: what you add here counts as that slot.
    if (foodSlot) foodAdded.forEach(function (id) { var e = LS.find(S, id); if (e && !e.slot) { e.slot = foodSlot; FY.setSkip(S, e.day, foodSlot, false); save(); } });
    var added = foodAdded.map(function (id) { return LS.find(S, id); }), n = Object.create(null);
    added.forEach(function (e) { var k = String(e.name).toLowerCase(); n[k] = (n[k] || 0) + 1; });
    var h = flowHead('Add '+meal, whenText());
    h += '<div class="logsearch"><input id="lf-q" aria-label="Search foods" type="search" autocomplete="off" placeholder="Search, or say what you had" value="' + esc((fsearch && fsearch.q) || '') + '">' +
      '<button class="iconbtn sm" data-act="xvoice" aria-label="Say it">' + ICON.mic + '</button><button class="iconbtn sm" data-act="xscan" aria-label="Scan a barcode">' + ICON.scan + '</button></div>';
    if (voiceRes) h += voiceCard();
    if (fsearch) h += searchResults();
    if (!fsearch && !voiceRes) {
      h += '<div id="food-lists"><div class="seg food-tabs">'+['saved','recent','recipes'].map(k =>
        '<button data-act="fflist" data-id="'+k+'" aria-pressed="'+(k===foodList)+'"'+(k===foodList?' class="on"':'')+'>'+(k==='saved'?'Favorites':cap(k))+'</button>').join('')+'</div>';
      const foods = saved ? LS.items(S,'food').slice().sort((a,b)=>Number(!!b.fav)-Number(!!a.fav) || a.name.localeCompare(b.name)) :
        foodList === 'recipes' ? recipes() : LS.items(S,'food').filter(x => x.lastUsed)
          .sort((a,b)=>String(b.lastUsed).localeCompare(String(a.lastUsed))).slice(0,12);
      if (saved) h+='<div class="pin-head"><span class="kicker">My usuals</span><button class="chip" data-act="ffedit">'+(foodEdit?'Done':'Edit')+'</button></div>';
      const row = x => {
        if (saved && foodEdit) return '<button class="simple-row" data-act="ffstar" data-id="'+esc(x.id)+'" aria-pressed="'+!!x.fav+'"><span><b>'+esc(x.name)+'</b><small>'+esc(foodPortion(x))+'</small></span>'+(x.fav?'★ Remove':'☆ Add')+'</button>';
        const c = n[String(x.name).toLowerCase()];
        return '<div class="line"><button class="k" data-act="ffopen" data-id="'+esc(x.id)+'"><b>'+(x.fav?'★ ':'')+esc(x.name)+
          '</b><i>'+esc(foodPortion(x))+(c>1?' · added '+c+' times':'')+'</i></button>'+
          '<button class="addb'+(c?' done':'')+'" data-act="lfood" data-id="'+esc(x.id)+'" aria-label="Add '+esc(x.name)+'">'+ic(c?'check':'plus')+'</button></div>';
      };
      if (saved && foodEdit) return h+'<p>Tap to add or remove favorites.</p>'+foods.map(row).join('')+'</div>';
      const main=saved?foods.filter(x=>x.fav):foods.slice(0,3);
      const rest=saved?foods.filter(x=>!x.fav):foods.slice(3);
      if (saved && !main.length && rest.length) h+='<p class="muted">Tap Edit to choose your favorites.</p>';
      h += '<div class="lines food-picks">'+main.map(row).join('')+'</div>';
      if (yest.length && foodList !== 'recipes') {
        const names = yest.map(e=>e.name+(foodAmount(e)?' ('+foodAmount(e)+')':'')).join(' + ');
        h += '<div class="glass card repeat-meal"><span class="kicker">Same as yesterday</span><h2 class="df-name">'+esc(names)+'</h2>'+
          '<p>'+foodNumbers(yest,'kcal')+' kcal</p><button class="btn" data-act="ffyest">Repeat '+meal+'</button></div>';
      }
      if (rest.length) h += (saved?'<div class="kicker">Saved foods</div>':'')+'<div class="lines food-picks">'+rest.map(row).join('')+'</div>';
      if (foodList === 'recipes') h += '<button class="btn ghost" data-act="frlist">Manage recipes</button>';
      else {
        if (!foods.length) h += '<p class="muted">No '+foodList+' foods yet. Search or scan a barcode to add one.</p>';
        if (cmb.length) h += '<div class="kicker">Saved meals</div>'+cmb.map(c =>
          '<div class="line"><span class="k"><b>'+esc(c.name)+'</b><i>'+c.foods.length+' foods</i></span>'+
          '<button class="addb" data-act="lcombo" data-id="'+esc(c.id)+'" aria-label="Add '+esc(c.name)+'">'+ic('plus')+'</button></div>').join('');
      }
      if (foods.length || cmb.length) h += '<p class="small muted">'+(!flowAt && (logDay || today()) < today() ?
        'Adding to '+esc(nice(logDay))+'. Lumen asks for the time of each one, or set one time at the top.' :
        'The plus adds it at your usual amount. Tap the name to change the amount first.')+'</p>';
      h += '<button class="linkbtn" data-act="xfmanual">Type a food in</button></div>';
    }
    if (added.length) h += '<div class="sbar"><span class="k"><b>' + added.length + ' added' + (added.some(e=>Number.isFinite(e.kcal)) ? ' · ' + foodNumbers(added,'kcal') + ' kcal' : '') + '</b><button class="linkbtn" data-act="ffundo">Undo last</button></span><button class="btn" data-act="fback">Done</button></div>';
    return h;
  }

  /* ----- recipes: enter a dish and how many servings it makes once; it then logs like any food, by the serving ----- */
  function recipes() { return LS.items(S, 'food').filter(function (x) { return x.recipe; }); }
  function rcpRead() {
    if (!rcp || !rcp.form) return;
    var f = rcp.form, n = val('rc-name'), y = val('rc-yield');
    if (document.getElementById('rc-name')) { f.name = n; f.yield = y; }
    f.ings.forEach(function (g, i) { var q = val('rc-q' + i); if (q !== undefined && q !== null && document.getElementById('rc-q' + i)) g.qty = q; });
  }
  // One serving's numbers: each ingredient's saved numbers scaled to the amount used, summed, then split by servings.
  // A nutrient any ingredient has no value for stays unknown rather than counting as zero.
  function rcpTotals(f) {
    var tot = {}, unknown = {}, y = +f.yield > 0 ? +f.yield : 0;
    f.ings.forEach(function (g) {
      var it = LS.items(S, 'food').filter(function (x) { return x.id === g.id; })[0] || g.snap || {}, base = +it.qty > 0 ? +it.qty : 1, k = (+g.qty >= 0 ? +g.qty : base) / base;
      NUTR.forEach(function (n) { if (it[n] === undefined) unknown[n] = 1; else tot[n] = (tot[n] || 0) + it[n] * k; });
    });
    var per = {};
    NUTR.forEach(function (n) { if (!unknown[n] && tot[n] !== undefined && y) per[n] = ['kcal', 'sodium', 'chol', 'potassium', 'calcium'].indexOf(n) >= 0 ? Math.round(tot[n] / y) : Math.round(tot[n] / y * 10) / 10; });
    return per;
  }
  function viewRecipe() {
    var h = flowHead(rcp.form ? (rcp.form.id ? 'Edit recipe' : 'New recipe') : 'Recipes', null);
    if (!rcp.form) {
      var l = recipes();
      h += l.length ? '<div class="glass card lines">' + l.map(function (x) {
        return '<div class="line"><button class="k sbtn" data-act="fqedit" data-id="' + esc(x.id) + '"><span class="k"><b>' + esc(x.name) + '</b><i>' + esc(foodSub(x) + ' a serving · makes ' + x.recipe.yield) + '</i></span></button><button class="addb" data-act="lfood" data-id="' + esc(x.id) + '" aria-label="Log a serving of ' + esc(x.name) + '">' + ic('plus') + '</button></div>'; }).join('') + '</div>'
        : '<div class="glass card"><p class="small muted">Enter a dish you cook once, with what goes in and how many servings it makes. Then it logs by the serving like any other food, and you can change the amount to half or two servings.</p></div>';
      return h + '<button class="btn" data-act="frnew">New recipe</button>';
    }
    var f = rcp.form, per = rcpTotals(f), pool = LS.items(S, 'food').filter(function (x) { return !x.recipe && !f.ings.some(function (g) { return g.id === x.id; }); });
    pool = LS.recent(S, 'food', 60).filter(function (x) { return pool.indexOf(x) >= 0; }).slice(0, 24);
    h += '<div class="glass card">' + fld('Name', inp('rc-name', f.name, ' maxlength="80" placeholder="e.g. Chili" autocapitalize="sentences"')) + fld('Servings it makes', inp('rc-yield', f.yield, ' type="number" inputmode="decimal" min="0" step="any" placeholder="4"')) + '</div>';
    h += '<div class="kicker">What goes in</div><div class="glass card lines">' + (f.ings.length ? f.ings.map(function (g, i) {
      var it = LS.items(S, 'food').filter(function (x) { return x.id === g.id; })[0] || g.snap || { name: g.name };
      return '<div class="line"><span class="k"><b>' + esc(it.name) + '</b><i>' + esc(foodSub(it)) + (it.qty ? ' per ' + esc(foodAmount(it)) : '') + '</i></span><input id="rc-q' + i + '" type="number" inputmode="decimal" step="any" min="0" value="' + esc(g.qty) + '" style="width:76px" aria-label="Amount of ' + esc(it.name) + '"><span class="small muted">' + esc(it.unit || '×') + '</span><button class="x" data-act="frdel" data-id="' + i + '" aria-label="Remove">×</button></div>';
    }).join('') : '<p class="small muted">Add the foods below. Each starts at its usual amount; type the amount that goes into the whole dish.</p>') + '</div>';
    if (pool.length) h += '<div class="chips" style="margin-bottom:12px">' + pool.map(function (x) { return '<button class="chip" data-act="fradd" data-id="' + esc(x.id) + '">' + ic('plus') + esc(x.name) + '</button>'; }).join('') + '</div>';
    else h += '<p class="small muted">Foods you have logged show here to add. Log or type a food in once first.</p>';
    h += '<div class="glass card"><div class="kicker" style="margin-top:0">One serving</div><p>' + (Object.keys(per).length ? esc([per.kcal !== undefined ? per.kcal + ' kcal' : '', per.protein !== undefined ? per.protein + ' g protein' : '', per.carbs !== undefined ? per.carbs + ' g carbs' : '', per.fat !== undefined ? per.fat + ' g fat' : '', per.fiber !== undefined ? per.fiber + ' g fiber' : ''].filter(Boolean).join(' · ')) : '<span class="muted small">Add foods and the number of servings.</span>') + '</p>' +
      '<p class="small muted">A nutrient that any ingredient has no number for is left unknown, not counted as zero. Saving a change updates the recipe from now on; what you already logged stays as it was.</p></div>';
    h += '<button class="btn" data-act="frsave">Save recipe</button><button class="btn ghost" data-act="frcancel">Cancel</button>';
    if (f.id) h += '<button class="btn danger" data-act="frremove">Remove recipe</button>';
    return h;
  }
  function recipeAct(a, id) {
    rcpRead();
    if (a === 'frlist') rcp = { form: null };
    else if (a === 'frnew') rcp.form = { name: '', yield: '', ings: [] };
    else if (a === 'fqedit') {
      var x = LS.items(S, 'food').filter(function (i) { return i.id === id; })[0]; if (!x || !x.recipe) return true;
      rcp.form = { id: x.id, name: x.name, yield: x.recipe.yield, ings: x.recipe.ings.map(function (g) { var it = LS.items(S, 'food').filter(function (i) { return i.id === g.id || String(i.name).toLowerCase() === String(g.name).toLowerCase(); })[0]; return { id: it ? it.id : g.id, qty: g.qty, name: g.name, snap: g.snap }; }) };
    }
    else if (a === 'fradd') { var fi = LS.items(S, 'food').filter(function (i) { return i.id === id; })[0]; if (fi) rcp.form.ings.push({ id: fi.id, qty: +fi.qty > 0 ? fi.qty : 1, name: fi.name }); }
    else if (a === 'frdel') rcp.form.ings.splice(+id, 1);
    else if (a === 'frcancel') rcp.form = null;
    else if (a === 'frremove') { ask('Remove this recipe?', 'What you already logged stays.', 'Remove', function () { if (!rcp || !rcp.form) return; LS.dropItem(S, 'food', rcp.form.id); save(); rcp.form = null; render(); }, true); return true; }
    else if (a === 'frsave') {
      var f = rcp.form, nm = cap(String(f.name || '').trim()).slice(0, 80);
      if (!nm) { toast('Name the recipe first'); return true; }
      if (!(+f.yield > 0)) { toast('Say how many servings it makes'); return true; }
      if (!f.ings.length) { toast('Add at least one food'); return true; }
      var per = rcpTotals(f), same = LS.items(S, 'food').filter(function (i) { return String(i.name).toLowerCase() === nm.toLowerCase() && i.id !== f.id; })[0];
      if (same && !same.recipe) { toast('A saved food already has that name'); return true; }
      var flds = { id: f.id || (same && same.id), name: nm, qty: 1, unit: 'serving', portions: '1:1', recipe: { yield: +f.yield, at: today(), ings: f.ings.map(function (g) {
        var it = LS.items(S, 'food').filter(function (i) { return i.id === g.id; })[0] || g.snap || {}, snap = {};
        NUTR.concat(['name', 'qty', 'unit']).forEach(function (k) { if (it[k] !== undefined) snap[k] = it[k]; });
        return { id: g.id, name: it.name || g.name, qty: +g.qty, unit: it.unit || '', snap: snap }; }) } };
      NUTR.forEach(function (n) { flds[n] = per[n] === undefined ? '' : per[n]; });
      LS.saveItem(S, 'food', flds); save(); rcp.form = null; toast(nm + ' saved. Log it by the serving.');
    }
    else return false;
    haptic(); render(); return true;
  }

  /* ----- supplements and medications: a list you set up once, then one tap each time you take one ----- */
  var TOD = [['morning', 'Morning', '08:00'], ['afternoon', 'Afternoon', '13:00'], ['evening', 'Evening', '18:00'], ['bedtime', 'Bedtime', '22:00'], ['anytime', 'Any time', '']];
  function todOf(k) { return TOD.filter(function (t) { return t[0] === k; })[0] || TOD[4]; }
  // The group a supplement shows under: the time of day picked for it, or else when it is usually taken.
  function suppGroup(x) {
    if (x.tod) return todOf(x.tod)[1];
    var hrs = []; S.log.forEach(function (e) { if (e.type === 'supplement' && !e.del && String(e.name).toLowerCase() === String(x.name).toLowerCase()) hrs.push(+e.at.slice(11, 13)); });
    if (!hrs.length) return 'Any time';
    hrs.sort(function (a, b) { return a - b; });
    var md = hrs[Math.floor(hrs.length / 2)];
    return md < 12 ? 'Morning' : md < 17 ? 'Afternoon' : md < 21 ? 'Evening' : 'Bedtime';
  }
  function suppTaken(d) { var m = {}; LS.forDay(S, d).forEach(function (e) { if (e.type === 'supplement' && !e.skipped) m[String(e.name).toLowerCase()] = e; }); return m; }
  function todKey(label) { return (TOD.filter(function (t) { return t[1] === label; })[0] || TOD[4])[0]; }
  // The day's doses of an item: one per time of day picked for it (doses), else its single usual time.
  function suppSlots(x) {
    var d = Array.isArray(x.doses) ? x.doses.filter(function (k) { return todOf(k)[0] === k; }) : [];
    return d.length ? d : [x.tod || todKey(suppGroup(x))];
  }
  // Self-checking habits (autohabit.js): bring their ticks in line with the ring, phone and log. True when it changed any.
  function autoHabits() {
    if (!S.items || !(S.items.habit || []).some(function (x) { return x.auto && !x.del; })) return false;
    return AH.sync(S, { today: HB.today(S), supps: function (d) {
      var by = suppState(d), due = 0, taken = 0, skipped = 0;
      suppActive().forEach(function (x) { suppSlots(x).forEach(function (sl) { due++; var e = by[x.id + '|' + sl]; if (e) { if (e.skipped) skipped++; else taken++; } }); });
      return { due: due, taken: taken, skipped: skipped };
    } });
  }
  function suppActive() { return LS.items(S, 'supplement').filter(function (x) { return !x.paused; }); }
  // Which logged entry answers which dose that day (taken or skipped). Entries that name their dose go there first;
  // the rest fill the earliest open doses in order, so a list logged before doses existed still reads right.
  function suppState(d) {
    var by = {}, es = LS.forDay(S, d).filter(function (e) { return e.type === 'supplement'; });
    LS.items(S, 'supplement').forEach(function (x) {
      var nm = String(x.name).toLowerCase(), slots = suppSlots(x), mine = es.filter(function (e) { return String(e.name).toLowerCase() === nm; });
      var rest = [];
      mine.forEach(function (e) { var k = x.id + '|' + e.slot; if (e.slot && slots.indexOf(e.slot) >= 0 && !by[k]) by[k] = e; else rest.push(e); });
      rest.forEach(function (e) { var open = slots.filter(function (sl) { return !by[x.id + '|' + sl]; })[0]; if (open) by[x.id + '|' + open] = e; });
    });
    return by;
  }
  // Doses left on hand: the count you entered, less every dose marked taken since you counted.
  function suppStock(x) {
    if (!(x.stock >= 0) || x.stock === undefined) return null;
    var nm = String(x.name).toLowerCase(), since = x.stockAt || '', used = 0;
    S.log.forEach(function (e) { if (!e.del && e.type === 'supplement' && !e.skipped && String(e.name).toLowerCase() === nm && e.at >= since) used++; });
    var left = Math.max(0, x.stock - used), per = suppSlots(x).length;
    return { left: left, days: Math.floor(left / per) };
  }
  function suppEntry(x, slot, extra) {
    var f = { name: x.name, dose: x.dose, unit: x.unit };
    if (Array.isArray(x.ings) && x.ings.length) f.ings = x.ings;
    if (suppSlots(x).length > 1) f.slot = slot;
    Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
    return f;
  }
  // Reminders at each dose's time, for items with reminders on. A supplement's notification has a Taken button;
  // a medication's only opens Lumen. Doses already answered today, paused items and Away-muted ones stay quiet.
  function suppReminders(now) {
    var out = [], d0 = today(), st = suppState(d0);
    suppActive().forEach(function (x) {
      if (!x.remind) return;
      suppSlots(x).forEach(function (sl) {
        var t = slotClock(x, sl); if (!t) return;
        for (var i = 0; i < REMIND_DAYS; i++) {
          var day = SC.addDays(d0, i);
          if (i === 0 && st[x.id + '|' + sl]) continue;
          if (HB.awayMuted(S, day, x.id)) continue;
          var p = day.split('-'), hm = t.split(':'), at = new Date(+p[0], +p[1] - 1, +p[2], +hm[0], +hm[1]).getTime();
          if (at > now) out.push({ at: at, key: 's:' + x.id + ':' + day + ':' + sl, title: x.name, text: [doseText(x), todOf(sl)[1].toLowerCase(), x.med ? 'medication' : ''].filter(Boolean).join(' · '), taken: !x.med });
        }
      });
    });
    return out;
  }
  // A dose's clock time: bedtime doses follow the ideal bedtime (less the item's lead); the rest keep the fixed times.
  function slotClock(x, sl) {
    if (sl !== 'bedtime') return todOf(sl)[2];
    try { var m = ((BD.doseAt(bedNow().target, x) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); } catch (e) { return todOf(sl)[2]; }
  }
  function doseText(x) { return x.dose !== undefined ? LS.doseWords(x.dose, x.unit) : x.unit ? '1 ' + LS.doseUnit(1, x.unit) : ''; }
  // Quick "taken at" times. On today only the ones already past are offered.
  function suppTimes() {
    var d = LS.dayOf(S, flowStamp()), nowS = LS.localStamp(new Date()), nowT = d !== today() ? '24:00' : nowS.slice(0, 10) === d ? nowS.slice(11) : '24:00';
    return TOD.filter(function (t) { return t[2] && t[2] <= nowT; }).map(function (t) { return [t[1], d + 'T' + t[2]]; });
  }
  var sForm = null;
  function suppFormView() {
    var f = sForm, isNew = !f.id, h = flowHead(isNew ? 'Add to my list' : 'Edit ' + f.name0, null);
    h += '<div class="glass card" id="suppform">';
    h += '<div class="chips">' + [['0', 'Supplement'], ['1', 'Medication']].map(function (k) { return '<button class="chip' + ((f.med ? '1' : '0') === k[0] ? ' on' : '') + '" data-act="fpmed" data-id="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>';
    h += fld('Name', inp('sf-name', f.name, ' placeholder="' + (f.med ? 'e.g. Sertraline' : 'e.g. Creatine') + '" autocapitalize="words"'));
    h += '<div class="when">' + fld('Dose <i>optional</i>', inp('sf-dose', f.dose, ' type="number" inputmode="decimal" step="any" placeholder="5"')) +
      fld('Unit', pickSel('sf-unit', pickList('dose', 'supplement'), f.unit, true)) + '</div>';
    h += '<div class="field"><span>When you take it <i>pick each time of day for more than one dose</i></span><div class="chips">' + TOD.map(function (t) { return '<button class="chip' + (f.doses.indexOf(t[0]) >= 0 ? ' on' : '') + '" data-act="fptod" data-id="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div></div>';
    if (f.doses.some(function (k) { return todOf(k)[2]; })) h += toggle('fpremind', !!f.remind, 'Remind me at each dose', f.med ? 'A notification at ' + f.doses.filter(function (k) { return todOf(k)[2]; }).map(function (k) { return clock(todOf(k)[2]); }).join(', ') + '. For a medication it only opens Lumen; it never marks a dose.' : 'A notification at ' + f.doses.filter(function (k) { return todOf(k)[2]; }).map(function (k) { return clock(todOf(k)[2]); }).join(', ') + ', with a Taken button.');
    h += fld('On hand <i>optional, in doses; Lumen counts down as you take them</i>', inp('sf-stock', f.stock, ' type="number" inputmode="numeric" min="0" step="1" placeholder="e.g. 60"'));
    // Several ingredients (a multivitamin, gummies): copied from the label, per serving. Folded away unless used.
    var ingN = String(f.ingsText || '').trim() ? String(f.ingsText).trim().split('\n').length : 0;
    h += '<details class="more"' + (ingN || f.ingsOpen ? ' open' : '') + '><summary>' + (ingN ? 'What is in it · ' + ingN + (ingN === 1 ? ' ingredient' : ' ingredients') : 'What is in it <i>optional, for multi-ingredient products</i>') + '</summary>' +
      fld('Label serving size <i>how many make one serving on the label</i>', inp('sf-serv', f.serving, ' type="number" inputmode="decimal" min="0" step="any" placeholder="1"')) +
      fld('Supplement Facts, per serving <i>one a line, like Vitamin C 750 mg</i>', '<textarea id="sf-ings" rows="5" placeholder="Vitamin C 750 mg\nZinc 8 mg\nVitamin D 25 mcg">' + esc(f.ingsText || '') + '</textarea>') +
      '<p class="small muted">Lumen divides these by the serving size, so taking more or fewer counts the right amount of each. Vitamin C, D, calcium, iron, potassium and sodium also add to the day\'s nutrients.</p></details>';
    h += fld('For my doctor <i>optional: a question or note, shown in the appointment summary</i>', '<textarea id="sf-doc" rows="2" maxlength="300" placeholder="e.g. Still need this dose?">' + esc(f.doc || '') + '</textarea>');
    if (isNew) {
      var d = LS.dayOf(S, flowStamp());
      h += '<div class="field"><span>' + (d === today() ? 'Taken today already?' : 'Taken on ' + esc(nice(d, true)) + '?') + '</span><div class="chips">' +
        '<button class="chip' + (f.took ? '' : ' on') + '" data-act="fptook" data-id="0">Not yet</button><button class="chip' + (f.took ? ' on' : '') + '" data-act="fptook" data-id="1">Yes, I took it</button></div></div>';
      if (f.took) h += fld('At', '<input id="sf-at" type="time" value="' + esc(f.at) + '">');
    }
    h += '<button class="btn" data-act="fpsave">' + (isNew ? 'Add to my list' : 'Save') + '</button>';
    if (isNew) h += '<button class="btn ghost" data-act="fpsave" data-id="more">Add, then add another</button>';
    h += '<button class="btn ghost" data-act="fpcancel">Cancel</button>';
    if (!isNew) h += '<button class="btn ghost" data-act="fppause">Pause it for now</button><button class="btn danger" data-act="fpdel">Remove from my list</button>';
    h += '<p class="small muted" style="margin-top:12px">' + (isNew ? 'Adding it here only puts it on your list. It is not logged as taken unless you say so above.' : 'Removing it takes it off your list. What you already logged stays.') + '</p></div>';
    return h;
  }
  function suppFormRead() {
    if (!sForm || !document.getElementById('sf-name')) return;
    sForm.name = val('sf-name'); sForm.dose = val('sf-dose'); sForm.unit = val('sf-unit'); sForm.stock = val('sf-stock');
    if (document.getElementById('sf-ings')) { sForm.ingsText = val('sf-ings'); sForm.serving = val('sf-serv'); }
    if (document.getElementById('sf-doc')) sForm.doc = val('sf-doc');
    var at = val('sf-at'); if (at && at !== sForm.at) { sForm.at = at; sForm.atSet = true; }
  }
  function suppAtDefault(tod) {
    var d = LS.dayOf(S, flowStamp()), nowT = LS.localStamp(new Date()).slice(0, 10) === d ? LS.localStamp(new Date()).slice(11) : '24:00', t = todOf(tod)[2];
    return d !== today() ? t || '12:00' : !t || t > nowT ? nowT : t;
  }
  function suppFormSave(more) {
    var f = sForm, name = cap(String(f.name || '').trim()).slice(0, 80);
    if (!name) { toast('Name it first'); return; }
    var same = LS.items(S, 'supplement').filter(function (x) { return String(x.name).toLowerCase() === name.toLowerCase() && x.id !== f.id; })[0];
    var stk = String(f.stock === undefined ? '' : f.stock).trim(), fields = { id: f.id || (same && same.id), name: name, dose: f.dose, unit: f.unit, tod: f.doses[0], doses: f.doses.length > 1 ? f.doses.slice() : '', med: !!f.med, remind: !!f.remind && f.doses.some(function (k) { return todOf(k)[2]; }) };
    var serv = +f.serving > 0 ? +f.serving : 1, ip = IG.parseLines(f.ingsText, serv);
    if (ip.bad.length) { toast('Check this ingredient line: ' + ip.bad[0]); return; }
    if (f.ingsText !== undefined) { fields.ings = ip.ings.length ? ip.ings : ''; fields.serving = ip.ings.length && serv !== 1 ? serv : ''; }
    if (f.doc !== undefined) fields.doc = String(f.doc || '').trim().slice(0, 300);
    // A new count on hand starts the count-down from now; leaving it as it was keeps counting from the last count.
    if (stk === '') fields.stock = ''; else if (+stk !== f.stock0) { fields.stock = +stk; fields.stockAt = LS.localStamp(new Date()); }
    var it = LS.saveItem(S, 'supplement', fields);
    var took = null;
    if (!f.id && f.took) {
      var d = LS.dayOf(S, flowStamp()), t = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(f.at) ? f.at : suppAtDefault(f.tod), nowS = LS.localStamp(new Date());
      // The latest past moment with that clock time on the day: 12:30 AM typed at 1 AM is half an hour ago.
      var at = LS.stampFor(S, d, t);
      if (at > nowS) at = d + 'T' + t;
      if (at > nowS) at = nowS;
      took = LS.add(S, 'supplement', suppEntry(it, f.doses[0]), { at: at });
    }
    save(); haptic();
    var msg = it.name + (f.id ? ' saved' : same ? ' updated on your list' : ' added to your list') + (took ? ', taken at ' + clock(took.at.slice(11)) : '');
    sForm = more ? { med: f.med, tod: f.tod, doses: [f.tod], unit: '', at: suppAtDefault(f.tod) } : null;
    render();
    if (more) { var el = document.getElementById('sf-name'); if (el) el.focus(); }
    toast(msg);
  }
  /* ----- import file: supplements with ingredients and skincare products (lumenImport: 1). Merge-only, with a preview. ----- */
  var igPending = null, igUndo = null;
  function igOpen(text, file) {
    try {
      var data = IG.parse(text), P = IG.plan(S, data);
      openLogDay(today()); wHide = false; flowAct('fopen', 'supp');
      igPending = { data: data, plan: P, file: file || 'import file' };
      render(); window.scrollTo(0, 0);
    } catch (e) { toast(e.message); }
  }
  function igPick() {
    if (hasNative()) { callAsync('openBackup').then(function (o) { if (o && o.ok) igOpen(o.text, o.name); else if (o && !o.cancelled) toast(o.error || 'Could not open'); }); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () { var f = inp.files[0]; if (f) f.text().then(function (t) { igOpen(t, f.name); }); }; inp.click();
  }
  function igView() {
    var P = igPending.plan, h = flowHead('Import supplements and skincare', null);
    var lab = { add: 'New', fill: 'Fills in', same: 'Already here' };
    h += '<div class="glass card"><p class="small muted" style="margin-top:0">From ' + esc(igPending.file) + '. ' + [P.adds ? P.adds + ' to add' : '', P.fills ? P.fills + ' to fill in' : '', P.same ? P.same + ' already here' : ''].filter(Boolean).join(', ') + '. Nothing is logged, and nothing you set up is changed.</p></div>';
    [['supplement', 'Supplements and meds'], ['skincare', 'Skincare products'], ['rotation', 'Skincare rotations']].forEach(function (g) {
      var rows = P.rows.filter(function (r) { return r.kind === g[0]; });
      if (!rows.length) return;
      h += '<div class="glass card lines"><span class="kicker" style="margin:0">' + g[1] + '</span>' + rows.map(function (r) {
        return '<div class="line"><span class="k"><b>' + esc(r.name) + '</b><i>' + esc(r.what.join(' · ') || 'Nothing new') + '</i></span><span class="t' + (r.act === 'same' ? ' muted' : ' ok') + '">' + lab[r.act] + '</span></div>';
      }).join('') + '</div>';
    });
    if (P.skipped.length) h += '<p class="hint">Left out: ' + esc(P.skipped.join('; ')) + '</p>';
    h += (P.adds || P.fills ? '<button class="btn" data-act="figok">' + (P.adds ? 'Add ' + P.adds + (P.fills ? ' and fill in ' + P.fills : '') : 'Fill in ' + P.fills) + '</button>' : '<p class="small muted">Everything in this file is already in Lumen.</p>') +
      '<button class="btn ghost" data-act="figno">' + (P.adds || P.fills ? 'Cancel' : 'Close') + '</button>';
    return h;
  }
  function igApply() {
    var before = JSON.stringify({ s: S.items.supplement, k: S.items.skincare || [], c: S.care && S.care.skin || null });
    var done = IG.apply(S, igPending.plan, LS);
    igPending = null; save(); haptic(); render();
    toastUndo([done.added ? done.added + ' added' : '', done.filled ? done.filled + ' filled in' : ''].filter(Boolean).join(', ') || 'Nothing changed', function () {
      var b = JSON.parse(before); S.items.supplement = b.s; S.items.skincare = b.k;
      S.care = S.care || {}; if (b.c) S.care.skin = b.c; else delete S.care.skin;
      save(); render(); toast('Import undone');
    });
  }
  // Today's ingredients from the doses taken: a folded card under the list.
  function suppIngCard(d) {
    var L = LS.summary(S, d).suppIngredients || [];
    if (!L.length) return '';
    return '<div class="glass card fold1"><details class="more"><summary>In today\'s doses · ' + L.length + (L.length === 1 ? ' ingredient' : ' ingredients') + '</summary>' +
      L.map(function (g) { return line(g.name + ' · ' + IG.fmtAmt(g.total) + ' ' + g.unit, g.from.join(', ')); }).join('') +
      '<p class="small muted">Counted from the doses marked taken. Vitamin C, D, calcium, iron, potassium and sodium also show in the day\'s nutrition.</p></details></div>';
  }
  function viewSupp() {
    if (igPending) return igView();
    if (sForm) return suppFormView();
    var d = LS.dayOf(S, flowStamp()), sup = LS.items(S, 'supplement'), tk = suppTaken(d), h = flowHead('Supplements & meds', null);
    if (!sup.length) return h + '<div class="glass card"><h2>Set up your list</h2><p class="small muted">Add the supplements and medications you take, with the dose and the time of day. Adding one does not log it. Once your list is set up, one tap marks a dose taken.</p>' +
      '<button class="btn" data-act="fpnew">Add to my list</button><button class="btn ghost" data-act="figpick">Import a list from a file</button><button class="btn ghost" data-act="ladd" data-id="supplement">Just log a one-off dose</button></div>';
    if (!suppEdit) {
      const state=suppState(d);
      const doses=sup.filter(x=>!x.paused).flatMap(x=>suppSlots(x).map(slot=>state[x.id+'|'+slot]));
      h+=completionMeter(doses.filter(e=>e && !e.skipped).length,doses.length,'taken');
      var times = suppTimes(), cur = flowAt;
      h += '<div class="glass card"><div class="kicker" style="margin-top:0">Mark taken at</div><div class="chips">' +
        '<button class="chip' + (!cur ? ' on' : '') + '" data-act="fwhennow">Now</button>' +
        times.map(function (t) { return '<button class="chip' + (cur === t[1] ? ' on' : '') + '" data-act="fpat" data-id="' + esc(t[1]) + '">' + esc(t[0]) + ' · ' + esc(clock(t[1].slice(11))) + '</button>'; }).join('') +
        '<button class="chip' + (cur && !times.some(function (t) { return t[1] === cur; }) ? ' on' : '') + '" data-act="fwhen">' + ic('clock') + (cur && !times.some(function (t) { return t[1] === cur; }) ? esc(whenLabel(cur)) : 'Other time') + '</button></div>';
      if (flowWhen) h += whenField(flowStamp()) + '<div class="row2"><button class="btn" data-act="fwhenok">Use this time</button><button class="btn ghost" data-act="fwhennow">Back to now</button></div>';
      h += '</div>';
    }
    var st = suppState(d), act = sup.filter(function (x) { return !x.paused; }), low = [];
    act.forEach(function (x) { var k = suppStock(x); if (k && k.days <= 7) low.push(x.name + (k.left ? ' (about ' + k.days + (k.days === 1 ? ' day' : ' days') + ' left)' : ' (out)')); });
    if (low.length && !suppEdit) h += '<p class="hint">Running low: ' + esc(low.join(', ')) + '. Edit an item to enter the new count after a refill.</p>';
    TOD.forEach(function (t) {
      var rows = [];
      act.forEach(function (x) { if (suppEdit ? suppSlots(x)[0] === t[0] : suppSlots(x).indexOf(t[0]) >= 0) rows.push({ x: x, sl: t[0], e: st[x.id + '|' + t[0]] }); });
      if (!rows.length) return;
      var left = rows.filter(function (r) { return !r.e; }), g = t[1];
      h+='<div class="glass card lines dose-list"><div class="between"><span class="kicker">'+g+'</span>'+
        (suppEdit?'':left.length?'<button class="chip" data-act="fsuppedit">Edit</button>':'<span class="small">'+(rows.some(r=>r.e.skipped)?'Recorded':'All done')+'</span>')+'</div>';
      rows.forEach(function (r) {
        var x = r.x, e = r.e, ds = doseText(x), n = suppSlots(x).length, k = suppStock(x);
        var sub = [ds, x.ings && x.ings.length ? x.ings.length + (x.ings.length === 1 ? ' ingredient' : ' ingredients') : '', n > 1 ? (suppEdit ? n + ' doses a day' : 'dose ' + (suppSlots(x).indexOf(r.sl) + 1) + ' of ' + n) : '', x.med ? 'medication' : '', k ? k.left + ' on hand' : '', x.remind ? 'reminder on' : ''].filter(Boolean).join(' · ');
        var key = x.id + '|' + r.sl, skipped = e && e.skipped;
        h += '<div class="line sline"><button class="k sbtn" data-act="' + (suppEdit ? 'fpedit' : 'fsupp') + '" data-id="' + esc(suppEdit ? x.id : key) + '"><span class="tick' + (e && !suppEdit ? (skipped ? ' skip' : ' done') : '') + '">' + (suppEdit ? ic('pen') : e ? (skipped ? '–' : ic('check')) : '') + '</span><span class="k"><b>' + esc(x.name) + '</b>' +
          (sub ? '<i>' + esc(sub) + '</i>' : '') + '</span><span class="t' + (suppEdit || skipped ? '' : ' ok') + '">' + (suppEdit ? 'Edit' : e ? (skipped ? 'Skipped' : 'Taken · '+esc(clock(e.at.slice(11)))) : 'Take') + '</span></button>' +
          (!suppEdit && !e ? '<button class="chip sm" data-act="fsuppskip" data-id="' + esc(key) + '" aria-label="Skip ' + esc(x.name) + ' this time">Skip</button>' : '') + '</div>';
      });
      if (!suppEdit && left.length>1) h+='<button class="btn" data-act="fsuppall" data-id="'+t[0]+'">Mark '+(left.length===2?'both':left.length)+' taken</button>';
      h += '</div>';
    });
    var paused = sup.filter(function (x) { return x.paused; });
    if (paused.length) h += '<div class="glass card lines"><span class="kicker" style="margin:0">Paused</span>' + paused.map(function (x) {
      return '<div class="line"><span class="k"><b>' + esc(x.name) + '</b><i>Off the list for now. Nothing is deleted.</i></span><button class="chip" data-act="fpresume" data-id="' + esc(x.id) + '">Resume</button></div>'; }).join('') + '</div>';
    if (!suppEdit) h += suppIngCard(d);
    h += '<div class="chips"><button class="chip" data-act="fpnew">' + ic('plus') + 'Add to my list</button><button class="chip' + (suppEdit ? ' on' : '') + '" data-act="fsuppedit">' + (suppEdit ? 'Done editing' : 'Manage supplements') + '</button>' +
      (suppEdit ? '<button class="chip" data-act="figpick">Import from a file</button>' : '<button class="chip" data-act="ladd" data-id="supplement">One-off dose</button>') + '</div>';
    h += '<p class="small muted" style="margin-top:12px">' + (suppEdit ? 'Tap one to change its dose, times, count on hand or reminders, to pause it or to remove it. What you already logged stays.' : 'One tap marks it taken ' + (flowAt ? 'at ' + esc(whenLabel(flowAt)) : 'right now') + '. Skip records that you left it out on purpose. Tap again to take either back.') + '</p>';
    return h;
  }

  // One vocabulary across the morning brief, regular check-ins and the evening review.
  // Preserve the original five levels. A mood score requires a separate choice.
  var CHECKIN = {
    energy: { label: 'Energy', ends: ['Drained', 'Wired'], steps: ['Drained', 'Low', 'Steady', 'Energized', 'Wired'] },
    stress: { label: 'Stress', ends: ['Calm', 'Overwhelmed'], steps: ['Calm', 'Mostly calm', 'Some stress', 'Stressed', 'Overwhelmed'] },
    score: {label:'Mood', steps:['Very down','Down','Neutral','Upbeat','Joyful']},
    sleepFeel: {label:'Sleep', steps:['Barely slept','Restless','Partly rested','Rested','Refreshed']},
    phrases: ['Calm and steady', 'Focused', 'Content', 'Restless', 'On edge', 'Overwhelmed', 'Flat', 'Worn out', 'Hopeful', 'Irritable', 'Anxious', 'Excited'],
    sore: ['None', 'A little', 'Some', 'Sore', 'Very'],
    off: [['Headache'], ['Slept badly'], ['Getting sick', 'illness'], ['Stomach'], ['Pain', 'pain'], ['Injury', 'injury']]
  };
  function moodWord(e,s) {
    if (!e && !s) return 'Slide either one, or skip both';
    if (!e) return CHECKIN.stress.steps[s-1];
    if (!s) return CHECKIN.energy.steps[e-1];
    const en=['Drained','Tired','Steady','Energized','Wired'][e-1];
    const stress=['calm','mostly calm','a little tense','stressed','overwhelmed'][s-1];
    return en+(e<=2 && s<=2?' but ':e>=4 && s>=4?' and ':', ')+stress;
  }
  L._moodWord=moodWord;
  function slider(state,k) {
    const c=CHECKIN[k], v=state[k], label=c.steps[v-1]||'Not set';
    return '<div class="sld"><div class="between"><span class="kicker" style="margin:0">'+c.label+'</span>'+
      '<span class="sld-v"><b id="ci-'+k+'-l">'+label+'</b><button class="linkbtn" data-act="feelclear" data-id="'+k+'" aria-label="Clear '+c.label+'"'+(v?'':' hidden')+'>Clear</button></span></div>'+
      '<input type="range" id="ci-'+k+'" min="1" max="5" step="1" value="'+(v||3)+'"'+(v?'':' class="unset"')+
      ' aria-valuetext="'+label+'" aria-label="'+c.label+'"><div class="between small muted"><span>'+c.ends[0]+'</span><span>'+c.ends[1]+'</span></div></div>';
  }
  function feelingState() {
    if (quiz?.kind==='morning') return quiz.a;
    if (quiz?.kind==='evening') return quiz.a.feeling;
    return ci;
  }
  function hasFeeling(state) {
    return !!(state && (state.energy || state.stress || state.mood || state.tags?.length));
  }
  function feelOptions(action,words,value) {
    return '<div class="chips feel-options">'+words.map((w,i)=>{
      const on=value===i+1;
      return '<button class="chip'+(on?' on':'')+'" aria-pressed="'+on+'" data-act="'+action+'" data-id="'+(i+1)+'">'+w+'</button>';
    }).join('')+'</div>';
  }
  function feelingSummary(state) {
    return [state.energy || state.stress?moodWord(state.energy,state.stress):'',
      CHECKIN.score.steps[state.mood-1],...(state.tags||[])].filter(Boolean).join(' · ') || 'optional';
  }
  function feelingPicker(state) {
    const {energy,stress,mood,tags}=state;
    const extra=[CHECKIN.score.steps[mood-1],...(tags||[]).filter(t=>CHECKIN.phrases.includes(t))].filter(Boolean);
    return '<div class="feel-picker"><div class="feel-read" id="ci-word" aria-live="polite">'+moodWord(energy,stress)+'</div>'+
      slider(state,'energy')+slider(state,'stress')+
      '<details class="more" data-feel="words"'+(state.words?' open':'')+'><summary>'+(extra.length?'Mood · '+esc(extra.join(', ')):'Add mood or feelings')+'</summary>'+
      '<p class="small muted">Mood · optional</p>'+feelOptions('feelmood',CHECKIN.score.steps,mood)+
      '<p class="small muted">Words that fit · pick any</p><div class="chips feel-options">'+CHECKIN.phrases.map(p=>
        '<button class="chip'+(has(tags,p)?' on':'')+'" data-act="fcitag" data-id="'+esc(p)+'" aria-pressed="'+has(tags,p)+'">'+esc(p)+'</button>').join('')+'</div></details></div>';
  }
  function keepFeeling(state) {
    if (!state) return;
    for (const el of document.querySelectorAll('[data-feel]')) state[el.getAttribute('data-feel')]=el.open;
  }
  function feelAct(action,id) {
    const state=feelingState();
    if (!state) return;
    if (quiz) keepQuiz();
    else if (document.getElementById('ci-note')) state.note=val('ci-note');
    keepFeeling(state);
    if (action==='feelclear' && ['stress','energy'].includes(id)) delete state[id];
    else if (action==='feelmood') state.mood=state.mood===+id?undefined:+id;
    else if (action==='feelsleep') state.slept=state.slept===+id?undefined:+id;
    else if (action==='fcitag') {
      const tags=state.tags ||= [], i=tags.indexOf(id);
      if (i<0) tags.push(id); else tags.splice(i,1);
    } else return;
    if (quiz?.kind==='evening') { state.changed=true; rememberReview(); }
    haptic(); render();
  }
  /* ----- bathroom: one screen for both, since they usually happen together. A quick photo first reads both (stool
     type and urine shade) and only suggests; you pick or change either, then one Save logs one or two entries. ----- */
  // bath: { pick: {stool, urine}, flags: {stool: [], urine: []}, guess: {stool, urine} photo results, edit: entry id, kind: the edited entry's type }
  var bath = null, bathCam = null;
  var BRISTOL_SVG = [
    '<circle cx="14" cy="22" r="6"/><circle cx="29" cy="15" r="5.5"/><circle cx="32" cy="29" r="5"/><circle cx="46" cy="21" r="6"/><circle cx="55" cy="32" r="4"/>',
    '<path d="M6 22c0-6 5-9 9-8 2-4 8-5 11-2 3-3 9-3 11 1 3-2 9-2 11 2 4-1 9 2 9 7s-5 8-9 7c-2 3-8 4-11 1-3 3-9 3-11 0-3 3-9 2-11-1-4 1-9-2-9-7z"/>',
    '<path d="M6 21c0-5 4-8 10-8h32c6 0 10 3 10 8s-4 8-10 8H16c-6 0-10-3-10-8z"/><path class="ln" d="M17 14l2 5M27 14l-1 5M36 14l2 4M46 14l-2 5"/>',
    '<path d="M5 25c4-9 12-10 20-7s14 4 21-2 14-2 13 4-6 9-13 8-12-3-19 1-18 4-22-4z"/>',
    '<ellipse cx="15" cy="20" rx="9" ry="7"/><ellipse cx="34" cy="26" rx="10" ry="7"/><ellipse cx="50" cy="17" rx="8" ry="6"/>',
    '<path d="M8 24c-2-6 4-9 7-7 1-5 8-6 10-2 2-4 9-3 9 2 3-2 8 0 7 4 5-1 9 4 6 8-2 4-7 3-9 1-2 4-8 4-10 0-3 3-9 2-10-2-4 2-10 0-10-4z"/><path d="M50 14c2-2 5-1 5 2s-4 3-5 0z"/>',
    '<path class="lq" d="M4 27c6-4 11-1 17-3s9-5 16-3 11 4 17 1 6 4 2 6-13 3-20 2-14 2-21 1-15-1-11-4z"/>'
  ];
  function bristolPic(n) { return '<svg class="bpic" viewBox="0 0 64 40" aria-hidden="true">' + BRISTOL_SVG[n - 1] + '</svg>'; }
  // The tile keeps one fixed line; today's entries are listed in the day's log below.
  function bathSub() { return 'Stool or urine'; }
  function bathDetail(e) {
    var bits = e.type === 'stool' ? [e.bristol ? 'Type ' + e.bristol + ', ' + BR.bristolWord(e.bristol).toLowerCase() : 'No type noted'] : [e.color ? 'Shade ' + e.color + ' of 8, ' + BR.urineWord(e.color).toLowerCase() : 'No shade noted'];
    if (e.flags && e.flags.length) bits.push(e.flags.join(', ').toLowerCase());
    if (e.via === 'photo') bits.push('from photo');
    return bits.join(' · ');
  }
  function bathNew() { return { pick: {}, flags: { stool: [], urine: [] }, guess: null }; }
  function bathKinds(b) { return b.edit ? [b.kind] : ['urine', 'stool']; }
  function bathSelected(b,k) { return !!b.pick[k] || b.flags[k].length > 0; }
  function bathSaveLabel(b) {
    if (b.edit) return 'Save changes';
    var st = bathSelected(b,'stool'), ur = bathSelected(b,'urine');
    return st && ur ? 'Save both' : st ? 'Save bowel movement' : ur ? 'Save urination' : 'Choose a type or shade';
  }
  function bathSaveBtn(b) { return '<button class="btn" data-act="fbsave"' + (b.edit || bathSelected(b,'stool') || bathSelected(b,'urine') ? '' : ' disabled') + '>' + esc(bathSaveLabel(b)) + '</button>'; }
  // The morning after: awake periods the ring saw last night, one tap each to log a bathroom trip at that time.
  function bathWakes() {
    const d=today(), r=S.days[d];
    if (!r || !Array.isArray(r.wakes) || new Date().getHours()>=14 || (logDay && logDay!==d)) return [];
    const minute=at=>Date.parse(at.slice(0,16)+':00Z')/60000;
    const wakes=r.wakes.filter(w=>w && typeof w.at==='string' && LS.stampOk(w.at) &&
      Number.isFinite(w.min) && w.min>0).map(w=>({...w,start:minute(w.at),done:false}));
    if (!wakes.length) return wakes;
    // Match each visit to just one closest interval. A long wake extends
    // forward from its start, never backward over a previous wake.
    for (const day of [SC.addDays(d,-1),d]) for (const e of LS.forDay(S,day)) {
      if (e.type!=='urine') continue;
      const t=minute(e.at);
      let best, distance=Infinity;
      for (const w of wakes) {
        const gap=Math.max(w.start-t,t-w.start-w.min,0);
        if (gap<=10 && gap<distance) { best=w; distance=gap; }
      }
      if (best) best.done=true;
    }
    return wakes;
  }
  function bathNightCard() {
    const wakes=bathWakes();
    if (!wakes.length) return '';
    return '<div class="glass card"><div class="kicker" style="margin:0 0 4px">Last night</div><p class="small muted" style="margin:0 0 10px">Times your ring saw you awake' +
      (wakes.some(function (w) { return w.moved; }) ? ', and up and moving' : '') + '. Tap one that was a bathroom trip to log it at that time.</p><div class="chips">' + wakes.map(function (w) {
        const done=w.done;
        return '<button class="chip' + (done ? ' on' : '') + '" data-act="fbnight" data-id="' + esc(w.at) + '"' + (done ? ' disabled aria-pressed="true"' : '') + '>' + (done ? ic('check') : '') + esc(clock(w.at.slice(11))) + ' · ' + w.min + ' min' + (w.moved ? ' · moving' : '') + '</button>';
      }).join('') + '</div></div>';
  }
  function viewBath() {
    if (!bath) bath = bathNew();
    var b = bath, kinds = bathKinds(b), G = b.guess || {};
    var h = flowHead(b.edit ? 'Change entry' : 'Bathroom', whenText());
    if (bathCam) return h + viewBathCam();
    if (!b.edit) {
      h += '<button class="glass card bathshot" data-act="fbcam">' + badge('cam', 'aqua') + '<span class="k"><b>' + (b.guess ? 'Take another photo' : 'Quick photo') + '</b>' +
        '<i>One photo reads both: stool type and urine shade. Never saved or sent.</i></span>' + CHEV + '</button>';
      if (b.guess) {
        h += '<div class="glass card guess"><div class="kicker" style="margin:0 0 6px">From the photo <i>suggestions, marked below</i></div>' + ['stool', 'urine'].map(function (k) {
          var g = G[k] || { notes: [] }, name = k === 'stool' ? 'Bowel movement' : 'Urination';
          return '<p style="margin:6px 0 2px"><b>' + name + ': ' + (g.suggest ? (k === 'stool' ? 'maybe type ' + g.suggest + ', ' + esc(BR.bristolWord(g.suggest).toLowerCase()) + '. Tap it below if that is right' : 'shade ' + g.suggest + ', ' + esc(BR.urineWord(g.suggest).toLowerCase())) : 'not found') + '</b></p>' +
            (g.notes || []).map(function (n) { return '<p class="small muted" style="margin:2px 0 0">' + esc(n) + '</p>'; }).join('');
        }).join('') + '<p class="small muted" style="margin:8px 0 0">The photo is already gone: it was never saved or sent.</p></div>';
      }
      h += bathNightCard() + '<div class="glass card"><h2 style="margin:0">Just went</h2><p class="small muted" style="margin:2px 0 10px">Log it now with no type or shade, for a night trip or a run.</p><div class="chips">' +
        '<button class="chip" data-act="fbquick" data-id="urine">' + ic('plus') + 'Urination</button><button class="chip" data-act="fbquick" data-id="stool">' + ic('plus') + 'Bowel movement</button></div></div>';
      h += '<p class="small muted bathhint">' + (b.guess ? 'Urine is marked for you. Choose a stool type or detail to include a bowel movement. Then save.' : 'Or add details below. Type and shade are optional.') + '</p>';
    }
    kinds.forEach(function (k) {
      var st = k === 'stool', sel = b.pick[k], flags = st ? BR.STOOL_FLAGS : BR.URINE_FLAGS, fl = b.flags[k];
      h += '<div class="glass card bathcard' + (sel ? ' picked' : '') + '"><div class="between"><h2>' + (st ? 'Bowel movement' : 'Urination') + '</h2>' +
        (sel ? '<button class="chip" data-act="fbclear" data-id="' + k + '">Clear</button>' : '<span class="small muted">' + (sel ? '' : 'not picked') + '</span>') + '</div>';
      if (st) h += BR.BRISTOL.map(function (x) {
        return '<button class="line bline' + (sel === x.n ? ' on' : '') + '" aria-pressed="' + (sel === x.n) + '" data-act="fbpick" data-id="stool:' + x.n + '">' + bristolPic(x.n) + '<span class="k"><b>' + x.n + ' · ' + esc(x.word) + '</b><i>' + esc(x.sub) +
          (G.stool && G.stool.suggest === x.n ? ' · from the photo' : '') + '</i></span></button>'; }).join('') +
        '<p class="small muted" style="margin:10px 0 0">Bristol stool scale. Types 3 and 4 are the usual target; 1 and 2 lean hard, 5 to 7 lean loose.</p>';
      else h += '<div class="swatches">' + BR.URINE.map(function (x) {
        return '<button class="sw' + (sel === x.n ? ' on' : '') + (G.urine && G.urine.suggest === x.n ? ' sug' : '') + '" aria-pressed="' + (sel === x.n) + '" data-act="fbpick" data-id="urine:' + x.n + '" aria-label="' + esc(x.n + ', ' + x.word) + '"><span style="background:' + x.hex + '"></span><i>' + x.n + '</i></button>'; }).join('') + '</div>' +
        '<div class="between small muted" style="margin-top:8px"><span>Almost clear</span><span>Dark amber</span></div>' +
        '<p class="small muted" style="margin:10px 0 0">Pale usually means well hydrated; darker usually means drink more. B vitamins can make it bright yellow.</p>';
      h += '<div class="kicker" style="margin:12px 0 8px">Also <i>optional</i></div><div class="chips">' + flags.map(function (f) {
        return '<button class="chip' + (has(fl, f) ? ' on' : '') + '" aria-pressed="' + has(fl, f) + '" data-act="fbflag" data-id="' + esc(k + ':' + f) + '">' + esc(f) + '</button>'; }).join('') + '</div>' +
        (fl.some(function (f) { return has(BR.WATCH, f); }) ? '<p class="small muted" style="margin:10px 0 0">If this keeps happening, it\'s worth asking a doctor. Lumen only keeps the record.</p>' : '') + '</div>';
    });
    h += bathSaveBtn(b);
    if (b.edit) h += '<button class="btn ghost" data-act="fbdel" style="margin-top:12px">Remove this entry</button>';
    return h;
  }
  function viewBathCam() {
    return '<div class="glass card"><div class="scanbox bathcam"><video id="bathv" muted playsinline autoplay></video></div>' +
      '<p class="small muted" id="bathmsg">' + esc(bathCam.msg || 'Fit the middle of the bowl inside the box, with white bowl around it.') + '</p>' +
      '<p class="small muted">Good light helps. Nothing is recorded: Lumen reads one frame for both stool and urine, then lets it go.</p></div>' +
      '<div class="row2"><button class="btn" data-act="fbshot"' + (bathCam.ready ? '' : ' disabled') + '>Check it</button><button class="btn ghost" data-act="fbcamno">Cancel</button></div>';
  }
  function bathCamStop() {
    if (bathCam && bathCam.stream) try { bathCam.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    var v = document.getElementById && document.getElementById('bathv');
    if (v) try { v.srcObject = null; } catch (e) { }
    bathCam = null;
  }
  function bathCamAttach() {
    var v = document.getElementById('bathv');
    if (!v || !bathCam || !bathCam.stream || v.srcObject === bathCam.stream) return;
    v.srcObject = bathCam.stream; try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { }); } catch (e) { }
  }
  function bathCamStart() {
    bathCam = { msg: 'Starting the camera…' };
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) { bathCam.msg = 'The camera is not available here. Pick by eye instead.'; return; }
    var mine = bathCam;
    md.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }).then(function (stream) {
      if (bathCam !== mine) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      mine.stream = stream; mine.ready = true; mine.msg = null; render(); bathCamAttach();
    }).catch(function (e) { if (bathCam === mine) { mine.msg = 'The camera did not start: ' + (e && e.message || e) + '. Pick by eye instead.'; render(); } });
  }
  // One frame, shrunk, read and wiped. The canvas never joins the page and nothing is written anywhere.
  function bathShot() {
    var v = document.getElementById('bathv');
    if (!v || !bathCam || !bathCam.stream || !v.videoWidth) { toast('The camera is still starting'); return; }
    var w = 160, hgt = Math.max(1, Math.round(v.videoHeight / v.videoWidth * w)), c = document.createElement('canvas');
    c.width = w; c.height = hgt;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, 0, 0, w, hgt);
    bathCamStop();
    var img = ctx.getImageData(0, 0, w, hgt), res;
    try { res = BR.analyzeBoth(img.data, w, hgt); } catch (e) { var no = { suggest: null, notes: ['Lumen could not read that photo. Pick by eye instead.'] }; res = { stool: no, urine: no }; }
    img.data.fill(0); ctx.clearRect(0, 0, w, hgt); c.width = c.height = 0; img = null;
    // Suggestions become the picks (you can change or clear them); flags the photo raised are added.
    bath.guess = res;
    ['stool', 'urine'].forEach(function (k) {
      var g = res[k] || {};
      // 0.38: urine shade is picked for you; a stool type never is. It is only marked, for you to confirm with a tap.
      bath.pick[k] = k === 'urine' ? g.suggest || undefined : undefined;
      (g.flags || []).forEach(function (f) { if (!has(bath.flags[k], f)) bath.flags[k].push(f); });
    });
  }
  function bathAct(a, id) {
    var b = bath || (bath = bathNew());
    var k = String(id || '').split(':')[0], v = String(id || '').slice(k.length + 1);
    if (a === 'fbpick') { var n = +v; if (k === 'stool' || k === 'urine') b.pick[k] = b.pick[k] === n && !b.edit ? undefined : n; }
    else if (a === 'fbclear') { b.pick[id] = undefined; }
    else if (a === 'fbflag') { var fl = b.flags[k] || (b.flags[k] = []), i = fl.indexOf(v); if (i >= 0) fl.splice(i, 1); else fl.push(v); }
    else if (a === 'fbquick') {
      var qe = LS.add(S, id === 'stool' ? 'stool' : 'urine', { via: 'tap' }, { at: flowStamp() });
      save(); haptic(); render(); toastUndo((id === 'stool' ? 'Bowel movement' : 'Urination') + ' logged', function () { LS.remove(S, qe.id); save(); render(); toast('Taken back'); }); return true;
    }
    else if (a === 'fbnight') {
      const wk = bathWakes().find(w=>w.at===id); if (!wk || wk.done) return true;
      var ne = LS.add(S, 'urine', { via: 'tap', flags: ['Woke me up'] }, { at: wk.at });
      save(); haptic(); render(); toastUndo('Night trip logged at ' + clock(wk.at.slice(11)), function () { LS.remove(S, ne.id); save(); render(); toast('Taken back'); }); return true;
    }
    else if (a === 'fbcam') { bathCamStart(); }
    else if (a === 'fbcamno') bathCamStop();
    else if (a === 'fbshot') bathShot();
    else if (a === 'fbdel') {
      var gone = LS.find(S, b.edit); if (gone) LS.remove(S, gone.id);
      flowReset(); save(); haptic(); render(); toast('Removed'); return true;
    }
    else if (a === 'fbsave') {
      var G = b.guess || {}, made = [], words = [];
      bathKinds(b).forEach(function (kind) {
        var n = b.pick[kind]; if (!b.edit && !bathSelected(b,kind)) return;
        var fl = b.flags[kind] || [], f = { flags: fl.length ? fl.slice() : undefined, via: G[kind] && G[kind].suggest === n ? 'photo' : 'tap' };
        f[kind === 'stool' ? 'bristol' : 'color'] = n || undefined;
        if (b.edit) { var old = LS.find(S, b.edit); if (old) { f.at = flowAt || old.at; if (old.via === 'photo' && !b.guess) f.via = 'photo'; LS.update(S, b.edit, f); } }
        else made.push(LS.add(S, kind, f, { at: flowStamp() }));
        words.push(kind === 'stool' ? (n ? 'Type ' + n : 'Bowel movement') : (n ? 'Shade ' + n : 'Urination'));
      });
      if (!words.length) { toast('Choose a type, shade or detail first'); return true; }
      flowReset(); save(); haptic(); render();
      if (b.edit) toast('Saved');
      else toastUndo(words.join(' and ') + ' logged', function () { made.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
      return true;
    }
    else return false;
    haptic(); render(); if (bathCam) bathCamAttach(); return true;
  }
  /* ----- sexual health: activity (with a partner or solo, protection), libido and morning erection ----- */
  // sx: { kind: 'sexual'|'libido', with, protection, libido, erection, edit: entry id when changing one }
  var sx = null;
  function sexSub() { return 'Activity or libido'; }
  function sexChips(act, list, cur) {
    return '<div class="chips">' + list.map(function (x) {
      var on = cur === x[0];
      return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-id="' + esc(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function sexReady(x) { return x.kind === 'sexual' ? !!x.with : !!(x.libido || x.erection); }
  /* ----- cycle tracking (cycle.js): only when S.cycle.on. Off means hidden everywhere; entries are kept. ----- */
  var cy = null;
  function cycleOn() { return !!(S.cycle && S.cycle.on); }
  function cycleDetail(e) {
    var f = CY.FLOW.filter(function (x) { return x[0] === e.flow; })[0];
    return [f ? f[1] + (e.flow === 'spotting' ? '' : ' flow') : '', (e.symptoms || []).join(', '), e.ovTest ? 'ovulation test ' + e.ovTest : '', e.note || ''].filter(Boolean).join(' · ');
  }
  function cycleSub(d) {
    var es = LS.forDay(S, d).filter(function (e) { return e.type === 'cycle'; });
    if (es.length) return cycleDetail(es[es.length - 1]);
    var st = CY.status(S.log, today());
    return st.periods ? 'Day ' + st.day + ' · ' + CY.PHASE[st.phase] : 'Period days, symptoms, ovulation tests';
  }
  // One calm line for Today: cycle day, phase, and the next period's window once two cycles are known.
  function cycleLine() {
    var st = CY.status(S.log, today());
    if (!st.periods) return 'Log your period to start';
    if (st.day > 90) return 'Log your period to pick it back up';
    var nx = st.enough && st.phase !== 'period' ? (st.phase === 'late' ? '' : st.next.inDays <= 0 ? ' · period due about now' : ' · period around ' + nice(st.next.day, true)) : '';
    return 'Day ' + st.day + ' · ' + CY.PHASE[st.phase].replace(' (estimate)', '') + nx;
  }
  /* 0.87 Cycle page (Ev's picks, Dec 20 2026, from his wife's notes): Bento home (Cycle C), Month calendar (A), Stats
     history with bars (A), Temperature compared across cycles (B), Log Period by picking the days (B). Period days
     are rose drops, estimates a dashed ring (violet for the fertile window and ovulation, rose for the period).
     cy.page: home | cal | hist | temp | period | sym; cy.back: the pages to go back through. */
  var CY_SHORT = { period: 'Period', follicular: 'Follicular', fertile: 'Fertile window', luteal: 'Luteal', late: 'Period later than usual' };
  function cyGo(page, set) { cy = cy || { page: 'home', back: [] }; cy.back = cy.back || []; cy.back.push(cy.page || 'home'); cy.page = page; Object.keys(set || {}).forEach(function (k) { cy[k] = set[k]; }); }
  function cyRange(a, b) {
    var x = new Date(a + 'T12:00:00Z'), y = new Date(b + 'T12:00:00Z');
    if (a === b) return nice(a, true);
    return x.getUTCMonth() === y.getUTCMonth() ? nice(a, true) + '–' + y.getUTCDate() : nice(a, true) + ' to ' + nice(b, true);
  }
  function cyDays(a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
  // The next fertile window, estimated from the usual cycle: this cycle's if it has not passed, else the next one's.
  function cyFertile(st) {
    if (!st.enough) return null;
    var ov = SC.addDays(st.lastStart, st.avgLen - 15); // cycle day avgLen - 14, as in CY.status
    if (SC.addDays(ov, 2) < today()) ov = SC.addDays(ov, st.avgLen);
    return { from: SC.addDays(ov, -2), to: SC.addDays(ov, 2), ov: ov };
  }
  // The cycle ring: rose for the period (logged, then the rest of the usual length fainter), a dashed violet arc for
  // the fertile estimate, and a white dot on today. Day count in the middle.
  function cyRing(st, size, label) {
    var L = Math.max(st.avgLen || 28, st.day || 1), r = 84, c = 2 * Math.PI * r;
    function arc(from, n, col, extra) {
      if (n <= 0) return '';
      return '<circle cx="100" cy="100" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + Math.max(1, n / L * c - 4).toFixed(1) + ' ' + c.toFixed(1) + '" stroke-dashoffset="' + (-(from - 1) / L * c).toFixed(1) + '" transform="rotate(-90 100 100)"' + (extra || '') + '/>';
    }
    var logged = Math.min(cyDays(st.lastStart, st.lastEnd) + 1, L), ov = (st.avgLen || 28) - 14;
    var s = '<svg class="cy-ring" viewBox="0 0 200 200" width="' + size + '" height="' + size + '" role="img" aria-label="' + esc(label) + '">' +
      '<circle cx="100" cy="100" r="' + r + '" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="13"/>' +
      arc(1, logged, 'var(--sk-low)') + (st.phase === 'period' ? arc(logged + 1, (st.periodLen || 5) - logged, 'color-mix(in srgb, var(--sk-low) 45%, transparent)') : '') +
      (st.enough ? arc(ov - 2, 5, 'var(--sk-a2)', ' opacity=".9"') : '');
    var a = (Math.min(st.day, L) - .5) / L * 2 * Math.PI - Math.PI / 2;
    s += '<circle cx="' + (100 + r * Math.cos(a)).toFixed(1) + '" cy="' + (100 + r * Math.sin(a)).toFixed(1) + '" r="10" fill="#fff" stroke="var(--sk-sky)" stroke-width="3"/>';
    return s + '<text x="100" y="117" text-anchor="middle" class="cy-rtxt">Day ' + st.day + '</text></svg>';
  }
  // Today B (Ev's pick): one card under Readiness with a small ring, the day and phase, and what comes next.
  function cycleTodayCard() {
    var st = CY.status(S.log, today()), gl = glpOn() ? GL.next(S, S.log, today()) : null, sub;
    if (MN.stage(S) === 'post') return '';
    if (!st.periods || st.day > 90) sub = st.periods ? 'Log your period to pick it back up' : 'Log your period to start';
    else if (gl && gl.inDays === 0) sub = GL.settings(S).name + ' dose today';
    else if (!st.enough) sub = 'Estimates start after two full cycles';
    else if (st.phase === 'late') sub = 'Usually ' + st.avgLen + ' days, ± ' + st.spread;
    else { var fw = cyFertile(st); sub = fw && fw.from < st.next.day && st.phase !== 'fertile' ? 'Fertile window est. ' + nice(fw.from, true) : 'Next period est. ' + nice(st.next.day, true); }
    var title = st.periods && st.day <= 90 ? 'Day ' + st.day + ' · ' + CY_SHORT[st.phase] : 'Cycle';
    var ring = st.periods && st.day <= 90 ? cyRing(st, 60, 'Cycle day ' + st.day).replace(/<text[^]*?<\/text>/, '') : '<span class="badge c-rose">' + ic('drop') + '</span>';
    return '<button class="glass card cy-today" data-act="flow" data-id="cycle" aria-label="' + esc('Cycle, ' + title + ', ' + sub) + '">' + ring +
      '<span class="cy-tx"><span class="kicker">Cycle</span><b class="sk-num">' + esc(title) + '</b><span class="sk-sub">' + esc(sub) + '</span></span>' + CHEV + '</button>';
  }
  function cyTile(act, id, kick, value, sub, cls) {
    return '<button class="glass card cy-tile' + (cls ? ' ' + cls : '') + '" data-act="' + act + '"' + (id ? ' data-id="' + id + '"' : '') + '><span class="kicker">' + esc(kick) + '</span><b class="sk-num">' + value + '</b>' + (sub ? '<span class="sk-sub">' + esc(sub) + '</span>' : '') + '</button>';
  }
  function cyLogBtns() {
    return '<div class="row2 cy-btns"><button class="btn" data-act="fypage" data-id="period">' + ic('drop') + 'Log Period</button><button class="btn ghost" data-act="fypage" data-id="sym">' + ic('face') + 'Symptoms</button></div>';
  }
  function viewCycle() {
    cy = cy || { page: 'home', back: [] };
    if (cy.page === 'cal') return cyCal();
    if (cy.page === 'hist') return cyHist();
    if (cy.page === 'temp') return cyTemp();
    if (cy.page === 'period') return cyPeriod();
    if (cy.page === 'sym') return cySym();
    var st = CY.status(S.log, today()), post = MN.stage(S) === 'post', h = flowHead('Cycle', null);
    if (!st.periods && !post) h += '<div class="glass card"><h2 style="margin:0">Log Your First Period</h2><p class="small muted" style="margin:6px 0 0">Tap the days you had it. From then on this page shows your cycle day, and after two full cycles, estimates of what comes next.</p></div>';
    else if (!post) {
      var r = S.days[today()] && typeof S.days[today()].tempDev === 'number' ? S.days[today()] : S.days[lastNight(today()) || ''] || {}, t = r.tempDev;
      var tw = typeof t !== 'number' ? 'No ring data yet' : Math.abs(t) < 0.15 ? 'Near your usual' : t > 0 ? 'Above your usual' : 'Below your usual';
      var nx = st.phase === 'late' ? ['Later', 'than usual'] : st.enough ? [esc(nice(st.next.day, true)), 'Estimate'] : ['–', 'After 2 cycles'];
      h += '<div class="cy-bento"><button class="glass card cy-big" data-act="fypage" data-id="cal" aria-label="' + esc('Cycle day ' + st.day + ', ' + CY_SHORT[st.phase] + '. Open the calendar') + '">' + cyRing(st, 132, 'Cycle day ' + st.day) + '<b class="cy-ph">' + esc(CY_SHORT[st.phase]) + '</b></button>' +
        cyTile('fypage', 'temp', 'Temperature', typeof t === 'number' ? tempText(t) + '<i>' + tempUnit() + '</i>' : '–', tw) +
        cyTile('fypage', 'cal', 'Next Period', nx[0], nx[1]) + '</div>';
    }
    h += cyLogBtns();
    if (st.periods && !post) {
      var fw = cyFertile(st);
      h += '<div class="sk-tiles cy-pair">' + cyTile('fypage', 'cal', 'Fertile, est.', fw ? esc(cyRange(fw.from, fw.to)) : '–', fw ? '' : 'After 2 cycles') +
        cyTile('fypage', 'cal', 'Calendar', esc(cyRange(st.lastStart, st.lastEnd)), 'Period logged') + '</div>';
      h += '<div class="between cy-sh"><h2>Cycle Stats</h2><button class="linkbtn" data-act="fypage" data-id="hist">History</button></div>';
      var e = st.enough;
      h += '<div class="cy-st3">' + cyTile('fyhist', '0', 'Cycle', e ? st.avgLen + '<i>days</i>' : '–', e ? 'Typical' : 'After 2 cycles') +
        cyTile('fyhist', '1', 'Varies', e ? '±' + st.spread + '<i>days</i>' : '–', e ? st.minLen + ' to ' + st.maxLen : 'After 2 cycles') +
        cyTile('fyhist', '2', 'Period', st.periodLen + '<i>days</i>', st.minPer !== null && st.minPer !== st.maxPer ? st.minPer + ' to ' + st.maxPer : 'Typical') + '</div>';
    }
    if (glpOn()) {
      var gs = GL.settings(S), gn = GL.next(S, S.log, today());
      h += '<h2 class="cy-sh">Medication</h2><div class="glass card lines">' + moreLine('fglpopen', 'cycle', 'pill', 'violet', gs.name + (gn ? ' · next dose ' + glpWhen(gn) : ''), gn ? 'Last: ' + [gn.last.dose, nice(gn.last.day)].filter(Boolean).join(', ') : 'Log a dose') + '</div>';
    }
    h += menoCard() + cycleFolds();
    return h + '<p class="small muted carefoot">Private: on Today it is one card, and only while tracking is on. Estimates come from your own past cycles and are not a form of birth control.</p>';
  }
  // Month calendar: two months from cy.month, rose drops on logged days, dashed rings on estimates. Tap a past day to
  // log the period around it.
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function cyMonth(y, m, mk) {
    var first = new Date(Date.UTC(y, m, 1)).getUTCDay(), n = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), t = today();
    var h = '<div class="glass card cy-mon"><h2>' + MONTHS[m] + ' ' + y + '</h2><div class="cy-grid">' + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(function (d) { return '<span class="cy-wd">' + d + '</span>'; }).join('');
    for (var i = 0; i < first; i++) h += '<span></span>';
    for (var d = 1; d <= n; d++) {
      var day = y + '-' + pad(m + 1) + '-' + pad(d), k = mk[day] || '', lbl = { per: 'period', spot: 'spotting', fer: 'fertile window estimate', ov: 'ovulation estimate', pper: 'period estimate' }[k];
      var cls = 'cy-d' + (k ? ' ' + k : '') + (day === t ? ' now' : '') + (day > t ? ' fut' : '');
      h += day <= t ? '<button class="' + cls + '" data-act="fyday" data-id="' + day + '" aria-label="' + esc(nice(day) + (lbl ? ', ' + lbl : '')) + '"><span class="n">' + d + '</span>' + cyDrop() + '</button>'
        : '<span class="' + cls + '"' + (lbl ? ' aria-label="' + esc(nice(day, true) + ', ' + lbl) + '"' : '') + '><span class="n">' + d + '</span>' + cyDrop() + '</span>';
    }
    return h + '</div></div>';
  }
  function cyDrop() { return '<svg class="cy-drop" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.2 4.2 6.5 7.6 6.5 11.2a6.5 6.5 0 0 1-13 0c0-3.6 3.3-7 6.5-11.2z"/></svg>'; }
  function cyCal() {
    var t = today(), base = cy.month || t.slice(0, 7), y = +base.slice(0, 4), m = +base.slice(5, 7) - 1, y2 = m === 11 ? y + 1 : y, m2 = (m + 1) % 12;
    var from = base + '-01', to = y2 + '-' + pad(m2 + 1) + '-' + pad(new Date(Date.UTC(y2, m2 + 1, 0)).getUTCDate());
    var mk = CY.marks(S.log, t, from, to), st = CY.status(S.log, t);
    var h = flowHead('Calendar', null);
    h += '<div class="cy-leg"><span>' + cyDrop() + 'Period</span><span><i class="cy-k pper"></i>Period, est.</span><span><i class="cy-k fer"></i>Fertile, est.</span><span><i class="cy-k ov"></i>Ovulation, est.</span></div>';
    h += '<div class="between cy-mnav"><button class="chip" data-act="fymon" data-id="-1" aria-label="Earlier months">' + ic('back') + '</button><button class="chip" data-act="fymon" data-id="0">This Month</button><button class="chip" data-act="fymon" data-id="1" aria-label="Later months">' + ic('chev') + '</button></div>';
    h += cyMonth(y, m, mk) + cyMonth(y2, m2, mk);
    return h + '<p class="small muted carefoot">' + (st.enough ? 'Estimates come from your past cycles. They are not birth control.' : 'Estimates show after two full cycles. They are never birth control.') + ' Tap a day to log the period around it.</p>';
  }
  // Stats history: one bar per complete cycle with the typical as a dashed line, then the same as a list.
  var CY_HIST = [['Cycle Length', 'Cycle'], ['Variability', 'Variability'], ['Period Length', 'Period']];
  function cyHist() {
    var i = cy.hv || 0, st = CY.status(S.log, today()), H = CY.history(S.log, today()).slice(-8), h = flowHead(CY_HIST[i][0], null);
    h += '<div class="seg">' + CY_HIST.map(function (x, k) { return '<button' + (k === i ? ' class="on"' : '') + ' data-act="fyhv" data-id="' + k + '">' + x[1] + '</button>'; }).join('') + '</div>';
    if (!H.length) return h + '<div class="glass card"><p class="small muted" style="margin:0">After your first full cycle, each one shows here: how long it ran and how long the period lasted.</p></div>';
    var typ = i === 0 ? st.avgLen : i === 2 ? st.periodLen : 0, val = function (c) { return i === 0 ? c.len : i === 2 ? c.period : c.len - st.avgLen; };
    var vals = H.map(val), lo = Math.min.apply(null, H.map(function (c) { return i === 2 ? c.period : c.len; })), hi = Math.max.apply(null, H.map(function (c) { return i === 2 ? c.period : c.len; }));
    var note = i === 0 ? 'Typical ' + st.avgLen + ' days. ' + (H.length > 1 ? 'Your last ' + H.length + ' ran ' + lo + ' to ' + hi + '.' : '')
      : i === 1 ? 'How far each cycle was from your typical ' + st.avgLen + ' days.' : 'Typical ' + st.periodLen + ' days. ' + (H.length > 1 && lo !== hi ? 'Your last ' + H.length + ' ran ' + lo + ' to ' + hi + '.' : '');
    h += '<div class="glass card"><p class="cy-note">' + esc(note) + '</p>' + cyBars(H, vals, typ, i === 1) + '</div>';
    var max = i === 2 ? Math.max(8, hi + 1) : Math.max(40, hi + 2), sv = Math.max(4, Math.max.apply(null, vals.map(Math.abs)));
    h += '<div class="glass card cy-hlist">' + H.slice().reverse().map(function (c) {
      var v = val(c), w = i === 1 ? Math.abs(v) / sv * 50 : v / max * 100, tp = i === 1 ? 50 : typ / max * 100;
      var bar = i === 1 ? '<i style="left:' + (v < 0 ? 50 - w : 50) + '%;width:' + Math.max(w, 1.5) + '%"></i>' : '<i style="width:' + w + '%"></i>';
      return '<div class="cy-hb"><span class="m">' + esc(nice(c.start, true)) + (i === 1 ? '<small>' + c.len + ' days</small>' : '') + '</span><span class="tr">' + bar + '<u style="left:' + tp + '%"></u></span><b>' + (i === 1 && v > 0 ? '+' : '') + (v < 0 ? '−' + -v : v) + ' d</b></div>';
    }).join('') + '</div>';
    return h + '<p class="small muted carefoot">The dashed mark is your typical' + (i === 1 ? ' (0)' : '') + '. Cycles count from one period\'s first day to the next.</p>';
  }
  function cyBars(H, vals, typ, signed) {
    var W = 340, Ht = 176, top = 24, base = 140, n = vals.length, step = W / Math.max(n, 6), bw = Math.min(30, step - 14), x0 = (W - step * n) / 2;
    var mx = signed ? Math.max(3, Math.max.apply(null, vals.map(Math.abs))) : Math.max.apply(null, vals.concat([typ])) * 1.08;
    var y = signed ? function (v) { return (top + base) / 2 - v / mx * ((base - top) / 2); } : function (v) { return base - v / mx * (base - top); };
    var s = '<svg class="cy-bars" viewBox="0 0 ' + W + ' ' + Ht + '" role="img" aria-label="' + esc(vals.map(function (v, k) { return nice(H[k].start, true) + ' ' + v; }).join(', ')) + '"><defs><linearGradient id="cyBarG" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + W + '" y2="0"><stop offset="0" stop-color="var(--sk-a1)"/><stop offset=".5" stop-color="var(--sk-a2)"/><stop offset="1" stop-color="var(--sk-a3)"/></linearGradient></defs>';
    // The typical goes under the bars, so it never crosses a number.
    var ly = signed ? y(0) : y(typ);
    s += '<line x1="0" x2="' + W + '" y1="' + ly.toFixed(1) + '" y2="' + ly.toFixed(1) + '" stroke="rgba(255,255,255,.6)" stroke-width="1.5" stroke-dasharray="4 5"/>';
    vals.forEach(function (v, k) {
      var x = x0 + k * step + (step - bw) / 2, y0 = signed ? y(0) : base, y1 = y(v), t = Math.min(y0, y1), hh = Math.max(3, Math.abs(y1 - y0));
      s += '<rect x="' + x.toFixed(1) + '" y="' + t.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="' + Math.min(8, bw / 3).toFixed(1) + '" fill="url(#cyBarG)"/>';
      var inside = !signed && hh >= 24;
      s += '<text class="v' + (inside ? ' in' : '') + '" x="' + (x + bw / 2).toFixed(1) + '" y="' + (inside ? t + 17 : signed && v < 0 ? t + hh + 15 : t - 6).toFixed(1) + '" text-anchor="middle">' + (signed && v > 0 ? '+' : '') + (v < 0 ? '−' + -v : v) + '</text>';
      s += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (Ht - 4) + '" text-anchor="middle">' + MON[+H[k].start.slice(5, 7) - 1] + '</text>';
    });
    return s + '</svg>';
  }
  // Temperature: Ev picked Compare Cycles (B). This Cycle shows the last full cycle and the current one in a row.
  function cyTempChart(series, len, o) {
    var W = 340, H = 170, l = 36, rg = 8, top = 12, bot = H - 30, us = S.units === 'us', f = us ? 1.8 : 1;
    var all = []; series.forEach(function (sr) { sr.v.forEach(function (v) { if (v !== null) all.push(v * f); }); });
    // Room above and below zero is what the readings need, so one feverish night doesn't flatten the rest; the step grows with it.
    var least = us ? 0.6 : 0.35, up = function (f2) { return Math.max(least, Math.ceil(Math.max.apply(null, all.map(f2)) * 10) / 10); };
    var hi = up(function (v) { return v; }), lo = up(function (v) { return -v; }), step = us ? 0.5 : 0.3;
    while ((hi + lo) / step > 5.2) step = us || step >= 1 ? step * 2 : step === 0.3 ? 0.5 : 1;
    var x = function (d) { return l + (d - 1) / Math.max(1, len - 1) * (W - l - rg); }, y = function (v) { return top + (hi - v) / (hi + lo) * (bot - top); };
    var s = '<svg class="cy-tchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label) + '">';
    var marks = [0]; for (var mk = step; mk <= hi + .001; mk += step) marks.unshift(Math.round(mk * 10) / 10); for (mk = step; mk <= lo + .001; mk += step) marks.push(-Math.round(mk * 10) / 10);
    marks.forEach(function (v) { s += '<text x="0" y="' + (y(v) + 4).toFixed(1) + '">' + (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '°</text>'; });
    s += '<line x1="' + l + '" x2="' + W + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="rgba(255,255,255,.55)" stroke-width="1.2" stroke-dasharray="4 5"/>';
    if (o.ov) s += '<line x1="' + x(o.ov).toFixed(1) + '" x2="' + x(o.ov).toFixed(1) + '" y1="' + top + '" y2="' + bot + '" stroke="var(--sk-a2)" stroke-width="1.5" stroke-dasharray="3 4"/><text x="' + (x(o.ov) + 5).toFixed(1) + '" y="' + (top + 10) + '" class="ov">Ovulation, est.</text>';
    series.forEach(function (sr) {
      var d = '', pen = false, last = null;
      sr.v.forEach(function (v, i) { if (v === null || i >= len) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i + 1).toFixed(1) + ' ' + y(v * f).toFixed(1) + ' '; pen = true; last = [x(i + 1), y(v * f)]; });
      if (d) s += '<path d="' + d + '" fill="none" stroke="' + (sr.main ? 'url(#skLine300)' : 'color-mix(in srgb, var(--sk-muted) 45%, transparent)') + '" stroke-width="' + (sr.main ? 3 : 1.6) + '" stroke-linejoin="round" stroke-linecap="round"/>';
      if (sr.main && last) s += '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4.5" fill="#fff"/>';
    });
    (o.per || []).forEach(function (d) { s += '<path transform="translate(' + (x(d) - 5).toFixed(1) + ' ' + (bot + 5) + ') scale(.42)" d="M12 2.5c3.2 4.2 6.5 7.6 6.5 11.2a6.5 6.5 0 0 1-13 0c0-3.6 3.3-7 6.5-11.2z" fill="var(--sk-low)"/>'; });
    (o.ticks || []).forEach(function (t, i, a) { s += '<text x="' + x(t[0]).toFixed(1) + '" y="' + (H - 2) + '" text-anchor="' + (i === a.length - 1 ? 'end' : i ? 'middle' : 'start') + '">' + esc(t[1]) + '</text>'; });
    return s + '</svg>';
  }
  function cyTemp() {
    var tv = cy.tv === undefined ? 1 : cy.tv, C = CY.tempCycles(S.log, S.days, today(), 3), h = flowHead('Temperature', null);
    h += '<div class="seg"><button' + (tv === 0 ? ' class="on"' : '') + ' data-act="fytv" data-id="0">This Cycle</button><button' + (tv === 1 ? ' class="on"' : '') + ' data-act="fytv" data-id="1">Compare Cycles</button></div>';
    var have = C.some(function (c) { return c.temps.some(function (v) { return v !== null; }); });
    if (!have) return h + '<div class="glass card"><p class="small muted" style="margin:0">Skin temperature comes from the ring, one reading a night. Once it has a few nights since your period started, they show here.</p></div>';
    if (tv === 0) {
      var cur = C[0], prev = C[1], series = [], v = [], per = [], P = CY.periods(S.log, today());
      if (prev) v = prev.temps.slice();
      var off = v.length; v = v.concat(cur.temps);
      P.forEach(function (p) { var a = cyDays(prev ? prev.start : cur.start, p.start); if (a < 0) return; for (var k = 0; k < cyDays(p.start, p.end) + 1; k++) if (a + k < v.length) per.push(a + k + 1); });
      series.push({ v: v, main: true });
      var ticks = [[1, nice(prev ? prev.start : cur.start, true)]]; if (prev && v.length - off > v.length * .25) ticks.push([off + 1, nice(cur.start, true)]); ticks.push([v.length, 'Today']);
      h += '<div class="glass card"><div class="between"><b>Since ' + esc(nice(prev ? prev.start : cur.start, true)) + '</b><span class="small muted">one point a night</span></div>' +
        cyTempChart(series, v.length, { ov: prev ? prev.len - 14 : null, per: per, ticks: ticks, label: 'Temperature change each night since ' + nice(prev ? prev.start : cur.start, true) }) + '</div>';
    } else {
      var main = C[1] || C[0], len = Math.max.apply(null, C.map(function (c) { return c.temps.length; }));
      var sr = C.slice(main === C[0] ? 1 : 2).map(function (c) { return { v: c.temps }; }); sr.push({ v: main.temps, main: true });
      h += '<div class="glass card"><div class="between"><b>By Cycle Day</b><span class="small muted">last ' + (sr.length) + (sr.length === 1 ? ' cycle' : ' cycles') + '</span></div>' +
        cyTempChart(sr, len, { ticks: [[1, 'Day 1'], [Math.round(len / 2), String(Math.round(len / 2))], [len, String(len)]], label: 'Temperature by cycle day: the cycle from ' + nice(main.start, true) + ' in colour, earlier cycles in grey.' }) +
        '<div class="cy-leg"><span><i class="cy-ln"></i>' + esc(nice(main.start, true)) + '</span>' + (sr.length > 1 ? '<span><i class="cy-ln gr"></i>Earlier</span>' : '') + '</div></div>';
    }
    var rise = CY.tempRise(C);
    if (rise) h += '<div class="glass card"><span class="kicker">Pattern</span><p class="cy-note" style="margin:4px 0 0">' + (rise.rise >= 0.1 ? 'Each cycle, your temperature ran about ' + tempText(rise.rise).replace('+', '') + ' ' + tempUnit() + ' higher in the two weeks before your period.' : 'Your temperature has stayed about the same through your cycles.') + '</p></div>';
    return h + '<p class="small muted carefoot">From your ring, as a change from your usual. Illness, alcohol and late meals can move it too.</p>';
  }
  // Log Period (B): tap each day you had it, a week at a time; one flow for the days you add.
  function cyPeriod() {
    var t = today(), end = cy.end || t, days = [], h = flowHead('Log Period', null);
    for (var k = 6; k >= 0; k--) days.push(SC.addDays(end, -k));
    if (!cy.marked) { cy.marked = {}; CY.entries(S.log).forEach(function (e) { if (e.flow) cy.marked[e.day] = e.flow; }); cy.orig = Object.assign({}, cy.marked); }
    var flowNow = cy.flow || cy.marked[t] || 'medium', changed = Object.keys(Object.assign({}, cy.marked, cy.orig)).filter(function (d) { return cy.marked[d] !== cy.orig[d]; }).length;
    h += '<div class="glass card cy-sheet"><p class="small muted" style="margin:0">Tap each day you had a period.</p><div class="cy-strip">' +
      '<button class="iconbtn" data-act="fyweek" data-id="-7" aria-label="Earlier week">' + ic('back') + '</button>' +
      days.map(function (d) { var on = !!cy.marked[d], dt = new Date(d + 'T12:00:00Z'); return '<button class="cy-sd' + (on ? ' on' : '') + (d === t ? ' now' : '') + '" data-act="fymark" data-id="' + d + '" aria-pressed="' + on + '" aria-label="' + esc(nice(d)) + '"><span>' + WD[dt.getUTCDay()].charAt(0) + '</span><b>' + dt.getUTCDate() + '</b>' + (on ? cyDrop() : '<i></i>') + '</button>'; }).join('') +
      '<button class="iconbtn" data-act="fyweek" data-id="7" aria-label="Later week"' + (end >= t ? ' disabled' : '') + '>' + ic('chev') + '</button></div>';
    h += '<div class="kicker" style="margin:6px 0 0">Flow</div><div class="cy-flow">' + CY.FLOW.map(function (f, i) {
      var on = flowNow === f[0]; return '<button class="' + (on ? 'on' : '') + '" data-act="fyflow" data-id="' + f[0] + '" aria-pressed="' + on + '"><svg viewBox="0 0 24 24" aria-hidden="true" style="transform:scale(' + [.55, .7, .85, 1][i] + ')"><path d="M12 2.5c3.2 4.2 6.5 7.6 6.5 11.2a6.5 6.5 0 0 1-13 0c0-3.6 3.3-7 6.5-11.2z"/></svg>' + f[1] + '</button>';
    }).join('') + '</div>';
    h += '<button class="btn" data-act="fysavep"' + (changed ? '' : ' disabled') + '>' + (changed ? 'Save ' + changed + (changed === 1 ? ' Day' : ' Days') : 'Save') + '</button></div>';
    return h + '<p class="small muted carefoot">The flow goes on days you add, and on today if it is marked. Spotting alone does not start a period.</p>';
  }
  // Symptoms (B): its own sheet. Edits the day's entry if there is one.
  function cySym() {
    var d = cy.day || today(), x = cy.sx;
    if (!x) {
      var had = CY.entries(S.log).filter(function (e) { return e.day === d; }).pop();
      x = cy.sx = had ? { edit: had.id, symptoms: (had.symptoms || []).slice(), ovTest: had.ovTest, note: had.note, some: !!((had.symptoms || []).length || had.ovTest || had.note) } : { symptoms: [] };
    }
    var h = flowHead(d === today() ? 'Symptoms' : 'Symptoms · ' + nice(d, true), null);
    h += '<div class="glass card cy-sheet">' + careChips('fysym', cycleSymptoms().map(function (n) { return [n, n]; }), x.symptoms, true);
    if (MN.stage(S) !== 'post') h += '<div class="kicker" style="margin:10px 0 0">Ovulation test <i>optional</i></div>' + careChips('fyov', [['positive', 'Positive'], ['negative', 'Negative']], x.ovTest);
    h += fld('Note <i>optional</i>', '<input id="cy-note" autocomplete="off" maxlength="200" value="' + esc(x.note || '') + '">');
    h += '<button class="btn" data-act="fysave">Save</button>' + (x.some ? '<button class="btn ghost" data-act="fydel">Remove This Day\'s Entry</button>' : '') + '</div>';
    return h;
  }
  // 0.51: menopause symptoms first while a menopause stage is chosen, then the rest of the cycle list.
  function cycleSymptoms() {
    if (MN.stage(S) === 'cycling') return CY.SYMPTOMS;
    var out = MN.SYMPTOMS.slice(); CY.SYMPTOMS.forEach(function (n) { if (out.indexOf(n) < 0 && !(MN.stage(S) === 'post' && /^(Cramps|Cyst pain)$/.test(n))) out.push(n); });
    return out;
  }
  // Menopause insights: cycle signs, how symptoms are trending, and what nights with hot flashes look like. No treatment advice.
  function menoCard() {
    var stg = MN.stage(S); if (stg === 'cycling') return '';
    var sg = MN.signs(CY.periods(S.log, today()), today()), tr = MN.symptomTrend(S.log, today()).filter(function (x) { return x.now || x.before; }).slice(0, 6), nt = MN.nightText(MN.nights(S.log, S.days, today()), S.units === 'us');
    var h = '<div class="glass card"><div class="kicker" style="margin:0 0 6px">Menopause insights</div>';
    var body = '';
    if (sg && sg.text.length) body += sg.text.map(function (t) { return '<p class="small" style="margin:6px 0 0">' + esc(t) + '</p>'; }).join('');
    if (tr.length) body += '<div class="lines" style="margin-top:8px">' + tr.map(function (x) {
      return line(x.name, x.now + (x.now === 1 ? ' day' : ' days') + ' in the last 30' + (x.trend === 'more' ? ', up from ' + x.before : x.trend === 'fewer' ? ', down from ' + x.before : ''));
    }).join('') + '</div>';
    if (nt) body += '<p class="small" style="margin:10px 0 0">' + esc(nt) + '</p>';
    if (!body) body = '<p class="small muted" style="margin:0">Log symptoms here on the days they show up' + (stg === 'peri' ? ' and keep logging periods' : '') + '. After a few weeks this shows how often each one comes, whether it is changing, and how nights with hot flashes or night sweats compare with other nights on the ring.</p>';
    if (stg === 'post' && LS.ofType(S, 'cycle').some(function (e) { return !e.del && e.day >= SC.addDays(today(), -30) && /light|medium|heavy/.test(e.flow || ''); }))
      body += '<p class="small" style="margin:10px 0 0">Bleeding after menopause is worth mentioning to a clinician.</p>';
    return h + body + '<p class="small muted" style="margin:10px 0 0">For what can help, talk with a clinician. Good reading: ' + MN.READ.map(function (r) { return esc(r[0]); }).join(' and ') + '.</p></div>';
  }
  // What the body did in each phase, and the symptoms logged most, folded. (Past periods moved to Stats history.)
  function cycleFolds() {
    var out = '', B = CY.byPhase(S.log, S.days, today());
    if (B) {
      var names = { period: 'Period', follicular: 'Follicular', fertile: 'Fertile window', luteal: 'Luteal' };
      out += '<div class="glass card fold1"><details class="more"><summary>Your body across the cycle</summary>' + ['period', 'follicular', 'fertile', 'luteal'].filter(function (k) { return B[k]; }).map(function (k) {
        var b = B[k]; return line(names[k], [b.hrv !== undefined ? 'HRV ' + b.hrv + ' ms' : '', b.hrLow !== undefined ? 'lowest HR ' + b.hrLow : '', b.tempDev !== undefined ? 'temp ' + tempText(b.tempDev, 2) + ' ' + tempUnit() : '', b.total !== undefined ? 'sleep ' + Math.floor(b.total / 3600) + 'h ' + Math.round(b.total % 3600 / 60) + 'm' : ''].filter(Boolean).join(' · ') + ' · ' + b.n + ' nights');
      }).join('') + '<p class="small muted" style="margin-top:10px">Averages over your complete past cycles. Temperature and resting heart rate often rise after ovulation; this shows what yours do.</p></details></div>';
    }
    var C = CY.symptomCounts(S.log, today()).slice(0, 6);
    if (C.length) out += '<div class="glass card fold1"><details class="more"><summary>Symptoms you log most</summary>' + C.map(function (c) { return line(c.name, c.n + (c.n === 1 ? ' day' : ' days') + (c.phase ? ' · mostly ' + ({ period: 'during the period', follicular: 'in the follicular phase', fertile: 'around ovulation', luteal: 'in the luteal phase' })[c.phase] : '')); }).join('') + '</details></div>';
    return out;
  }
  function cycAct(a, id) {
    cy = cy || { page: 'home', back: [] };
    var x = cy.sx, nt = document.getElementById('cy-note');
    if (nt && x) x.note = nt.value;
    if (a === 'fypage') { cyGo(id, id === 'period' ? { marked: null, flow: null, end: null } : id === 'sym' ? { sx: null, day: null } : id === 'cal' ? { month: null } : {}); }
    else if (a === 'fyhist') cyGo('hist', { hv: +id || 0 });
    else if (a === 'fyhv') cy.hv = +id || 0;
    else if (a === 'fytv') cy.tv = +id || 0;
    else if (a === 'fymon') {
      if (id === '0') cy.month = null;
      else { var b = cy.month || today().slice(0, 7), y = +b.slice(0, 4), m = +b.slice(5, 7) - 1 + (+id); y += Math.floor(m / 12); m = (m % 12 + 12) % 12; cy.month = y + '-' + pad(m + 1); }
    }
    else if (a === 'fyday') { var e7 = SC.addDays(id, 3); cyGo('period', { marked: null, flow: null, end: e7 > today() ? today() : e7 }); }
    else if (a === 'fyweek') { var ne = SC.addDays(cy.end || today(), +id); cy.end = ne > today() ? today() : ne; }
    else if (a === 'fymark') { if (id > today()) return true; if (cy.marked[id]) delete cy.marked[id]; else cy.marked[id] = cy.flow || (cy.orig || {})[id] || cy.marked[today()] || 'medium'; }
    // The flow goes on the days being added; with none added, on today if it is marked.
    else if (a === 'fyflow') {
      cy.flow = id; var M0 = cy.marked || {}, O0 = cy.orig || {}, added = Object.keys(M0).filter(function (d) { return !O0[d]; });
      if (added.length) added.forEach(function (d) { M0[d] = id; }); else if (M0[today()]) M0[today()] = id;
    }
    else if (a === 'fysavep') {
      var n = 0, M = cy.marked || {}, O = cy.orig || {};
      Object.keys(Object.assign({}, M, O)).forEach(function (d) {
        if (M[d] === O[d]) return;
        // A day can hold more than one cycle entry (one with the flow, one with symptoms), so the flow is changed where it is.
        var E7 = CY.entries(S.log).filter(function (e) { return e.day === d; }), fl = E7.filter(function (e) { return e.flow; }), had = fl.pop() || E7.pop();
        if (M[d]) { if (had) LS.update(S, had.id, { flow: M[d] }); else LS.add(S, 'cycle', { flow: M[d] }, { at: d === today() ? nowAt(d) : d + 'T12:00' }); }
        else (had && had.flow ? fl.concat(had) : []).forEach(function (e) { if ((e.symptoms && e.symptoms.length) || e.ovTest || e.note) LS.update(S, e.id, { flow: '' }); else LS.remove(S, e.id); });
        n++;
      });
      save(); haptic(); cyBack(); render(); toast(n === 1 ? '1 day saved' : n + ' days saved'); return true;
    }
    else if (a === 'fysym') { var i = x.symptoms.indexOf(id); if (i >= 0) x.symptoms.splice(i, 1); else x.symptoms.push(id); }
    else if (a === 'fyov') x.ovTest = x.ovTest === id ? undefined : id;
    else if (a === 'fydel') {
      var gone = LS.find(S, x.edit);
      if (gone) { if (gone.flow) LS.update(S, gone.id, { symptoms: '', ovTest: '', note: '' }); else LS.remove(S, gone.id); }
      save(); haptic(); cyBack(); render(); toast('Removed'); return true;
    }
    else if (a === 'fysave') {
      var d = cy.day || today(), f = { symptoms: x.symptoms.length ? x.symptoms.slice() : '', ovTest: x.ovTest || '', note: String(x.note || '').trim() };
      var old = x.edit && LS.find(S, x.edit);
      if (old) { if (!f.symptoms && !f.ovTest && !f.note && !old.flow) LS.remove(S, old.id); else LS.update(S, old.id, f); save(); haptic(); cyBack(); render(); toast('Saved'); return true; }
      if (!f.symptoms && !f.ovTest && !f.note) { toast('Pick a symptom first'); return true; }
      Object.keys(f).forEach(function (k) { if (f[k] === '') delete f[k]; });
      var e = LS.add(S, 'cycle', f, { at: d === today() ? nowAt(d) : d + 'T12:00' });
      save(); haptic(); cyBack(); render();
      toastUndo('Symptoms logged', function () { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
      return true;
    }
    else return false;
    haptic(); render(); return true;
  }
  // Back from a cycle page: to the page it came from, or out of Cycle from its home.
  function cyBack() {
    if (cy && cy.back && cy.back.length) { cy.page = cy.back.pop(); if (cy.page === 'home') cy.sx = null; return true; }
    flowReset(); return false;
  }

  /* ----- 0.87 GLP-1 log (glp.js): only when S.glp.on. Ev's pick: the Next Dose card (GLP-1 A). Lumen records the dose
     as typed and how she feels. It never suggests a dose, a change or a skip, and says nothing about weight. ----- */
  var gp = null, glpFrom = null;
  function glpOn() { return !!(S.glp && S.glp.on); }
  function glpWhen(n) { return n.inDays === 0 ? 'today' : n.inDays === 1 ? 'tomorrow' : n.inDays > 1 && n.inDays < 7 ? WD[new Date(n.day + 'T12:00:00Z').getUTCDay()] : nice(n.day, true); }
  function glpLine() {
    var gs = GL.settings(S), n = GL.next(S, S.log, today());
    if (!gs.dose) return 'Set up your dose';
    if (!n) return 'Log your first dose';
    return n.inDays === 0 ? 'Dose today' : n.inDays > 0 ? 'Next dose ' + glpWhen(n) : 'Next dose was ' + nice(n.day, true);
  }
  function viewGlp() {
    gp = gp || {};
    var gs = GL.settings(S), t = today();
    if (gp.page === 'setup' || !gs.dose) return glpSetup(gs);
    if (gp.page === 'dose') return glpDose(gs);
    var n = GL.next(S, S.log, t), h = flowHead(gs.name, null);
    var big = !n ? 'No dose logged yet' : nice(n.day), sub = !n ? '' : n.inDays === 0 ? 'today' : n.inDays === 1 ? 'tomorrow' : n.inDays > 1 ? 'in ' + n.inDays + ' days' : 'that day has passed';
    h += '<div class="glass card gl-next"><span class="kicker">Next Dose</span><div class="gl-big"><b class="sk-num">' + esc(big) + '</b>' + (sub ? '<span class="sk-sub">' + esc(sub) + '</span>' : '') + '</div>' +
      '<div class="gl-kv"><span><i>Dose</i><b>' + esc(gs.dose) + '</b></span><span><i>Last</i><b>' + (n ? esc(nice(n.last.day, true)) : '–') + '</b></span><span><i>Last site</i><b>' + (n && n.last.site ? esc(GL.siteName(n.last.site)) : '–') + '</b></span></div>' +
      '<button class="btn" data-act="fgdose">' + ic('check') + 'Log Dose</button><button class="linkbtn" data-act="fgsetup">Change dose or schedule</button></div>';
    var sy = GL.symptomsOn(S.log, t), on = sy ? sy.symptoms : [];
    h += '<h2 class="cy-sh">How Do You Feel Today?</h2>' + careChips('fgsym', GL.SYMPTOMS.map(function (s) { return [s, s]; }), on, true);
    var ad = GL.afterDose(S.log, t, 8);
    if (ad && ad.rows.length) {
      h += '<div class="between cy-sh"><h2>After Each Dose</h2><span class="small muted">days after, 8 weeks</span></div><div class="glass card"><div class="gl-after"><span></span>' +
        [0, 1, 2, 3, 4, 5, 6].map(function (k) { return '<span class="h">' + (k ? '+' + k : '0') + '</span>'; }).join('') +
        ad.rows.map(function (r) { var mx = Math.max.apply(null, r.counts); return '<span class="nm">' + esc(r.name) + '</span>' + r.counts.map(function (v, k) { var lv = !v ? 0 : mx <= 1 ? 2 : Math.max(1, Math.ceil(v / mx * 3)); return '<span class="q' + (lv ? ' l' + lv : '') + '" aria-label="' + esc(r.name + ', ' + (k ? k + (k === 1 ? ' day' : ' days') + ' after' : 'dose day') + ': ' + v) + '"></span>'; }).join(''); }).join('') + '</div>' +
        (ad.peak ? '<p class="small muted" style="margin:10px 0 0">' + esc(ad.peak.name + ' is most often logged ' + (ad.peak.day === 0 ? 'on the day of a dose' : ad.peak.day === 1 ? 'the day after a dose' : ad.peak.day + ' days after a dose') + '.') + '</p>' : '') + '</div>';
    }
    var ds = GL.doses(S.log);
    if (ds.length) {
      var since = GL.doseSince(S.log, t), show = gp.all ? ds : ds.slice(0, 4);
      h += '<div class="between cy-sh"><h2>Doses</h2>' + (ds.length > 4 ? '<button class="linkbtn" data-act="fgall">' + (gp.all ? 'Fewer' : 'All') + '</button>' : '') + '</div><div class="glass card lines">' + show.map(function (e) {
        return moreLine('fgedit', e.id, 'pill', 'violet', nice(e.day), [e.dose, GL.siteName(e.site), since && e.day === since.since && ds.indexOf(e) < ds.length - 1 ? 'first at ' + e.dose : ''].filter(Boolean).join(' · '));
      }).join('') + '</div>';
    }
    return h + '<p class="small muted carefoot">Lumen logs what you enter. Ask your prescriber about any dose change.</p>';
  }
  function glpSetup(gs) {
    var h = flowHead(gs.dose ? 'Dose and schedule' : 'Set up ' + gs.name, null), ev = gp.every || gs.every;
    h += '<div class="glass card">' + fld('Name', '<input id="gl-name" autocomplete="off" maxlength="40" value="' + esc(gp.name !== undefined ? gp.name : gs.name) + '">') +
      fld('Dose <i>as on your prescription</i>', '<input id="gl-dose" autocomplete="off" maxlength="40" placeholder="2.5 mg" value="' + esc(gp.dose !== undefined ? gp.dose : gs.dose) + '">') +
      '<div class="kicker" style="margin:20px 0 8px">How often</div>' + careChips('fgevery', [['7', 'Weekly'], ['14', 'Every 2 weeks'], ['1', 'Daily']], String(ev)) +
      '<button class="btn" data-act="fgsetok" style="margin-top:14px">Save</button></div>';
    return h + '<p class="small muted carefoot">This is only what Lumen shows and counts from. Lumen never suggests a dose or a change.</p>';
  }
  function glpDose(gs) {
    var e = gp.edit ? LS.find(S, gp.edit) : null, h = flowHead(e ? 'Change Dose' : 'Log Dose', whenText());
    if (gp.site === undefined) { var last = GL.doses(S.log)[0]; gp.site = e ? e.site || null : null; gp.lastSite = last ? last.site : null; }
    h += '<div class="glass card">' + fld('Dose', '<input id="gl-d" autocomplete="off" maxlength="40" value="' + esc(gp.d !== undefined ? gp.d : e ? e.dose : gs.dose) + '">') +
      '<div class="kicker" style="margin:20px 0 8px">Site <i>optional' + (gp.lastSite && !e ? ', last time ' + esc(GL.siteName(gp.lastSite).toLowerCase()) : '') + '</i></div>' + careChips('fgsite', GL.SITES, gp.site) +
      '<button class="btn" data-act="fgsave" style="margin-top:14px">' + (e ? 'Save Changes' : 'Save') + '</button>' + (e ? '<button class="btn ghost" data-act="fgdel" style="margin-top:10px">Remove This Dose</button>' : '') + '</div>';
    return h;
  }
  function glpAct(a, id) {
    gp = gp || {};
    var nm = document.getElementById('gl-name'), dz = document.getElementById('gl-dose'), dd = document.getElementById('gl-d');
    if (nm) gp.name = nm.value; if (dz) gp.dose = dz.value; if (dd) gp.d = dd.value;
    if (a === 'fglpopen') { openLogDay(today()); flowReset(); flow = 'glp'; gp = {}; glpFrom = id === 'cycle' ? 'cycle' : null; render(); return true; }
    if (a === 'fgsetup') { gp = { page: 'setup' }; }
    else if (a === 'fgevery') gp.every = +id;
    else if (a === 'fgsetok') {
      var dose = String(gp.dose !== undefined ? gp.dose : GL.settings(S).dose).trim();
      if (!dose) { toast('Type the dose first'); return true; }
      S.glp = Object.assign({}, S.glp, { on: true, name: String(gp.name || '').trim() || 'GLP-1', dose: dose, every: gp.every || GL.settings(S).every });
      save(); gp = {}; haptic(); render(); toast('Saved'); return true;
    }
    else if (a === 'fgdose') { gp = { page: 'dose' }; flowAt = null; }
    else if (a === 'fgedit') { var ed = LS.find(S, id); if (!ed) return true; gp = { page: 'dose', edit: id }; flowAt = ed.at; }
    else if (a === 'fgsite') gp.site = gp.site === id ? null : id;
    else if (a === 'fgall') gp.all = !gp.all;
    else if (a === 'fgsave') {
      var dv = String(gp.d !== undefined ? gp.d : gp.edit ? (LS.find(S, gp.edit) || {}).dose : GL.settings(S).dose || '').trim();
      if (!dv) { toast('Type the dose first'); return true; }
      if (gp.edit) { LS.update(S, gp.edit, { dose: dv, site: gp.site || '', at: flowStamp() }); save(); gp = {}; flowAt = null; haptic(); render(); toast('Saved'); return true; }
      var ne = LS.add(S, 'glp', gp.site ? { dose: dv, site: gp.site } : { dose: dv }, { at: flowStamp() });
      save(); gp = {}; flowAt = null; haptic(); render();
      toastUndo('Dose logged', function () { LS.remove(S, ne.id); save(); render(); toast('Taken back'); });
      return true;
    }
    else if (a === 'fgdel') { if (gp.edit) LS.remove(S, gp.edit); save(); gp = {}; flowAt = null; haptic(); render(); toast('Removed'); return true; }
    else if (a === 'fgsym') {
      var t = today(), had = GL.symptomsOn(S.log, t), list = had ? had.symptoms.slice() : [], k = list.indexOf(id);
      if (k >= 0) list.splice(k, 1); else list.push(id);
      if (had) { if (list.length) LS.update(S, had.id, { symptoms: list }); else LS.remove(S, had.id); }
      else LS.add(S, 'glp', { symptoms: list }, { at: nowAt(t) });
      save(); haptic(); render(); return true;
    }
    else return false;
    haptic(); render(); return true;
  }
  function viewSex() {
    if (!sx) sx = { kind: 'sexual' };
    var x = sx, act = x.kind === 'sexual';
    var h = flowHead(x.edit ? 'Change entry' : 'Sexual health', whenText());
    if (!x.edit) h += '<div class="seg" style="margin:0 0 12px"><button class="' + (act ? 'on' : '') + '" data-act="fxkind" data-id="sexual">Activity</button><button class="' + (!act ? 'on' : '') + '" data-act="fxkind" data-id="libido">Libido and morning</button></div>';
    if (act) {
      h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Sexual activity</div>' + sexChips('fxwith', SX.WITH, x.with) + '</div>';
      if (x.with === 'partner') h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Protection <i>optional</i></div>' + sexChips('fxprot', SX.PROTECTION, x.protection) + '</div>';
    } else {
      h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Libido <i>optional</i></div>' +
        sexChips('fxlib', SX.LIBIDO.map(function (w, i) { return [String(i + 1), w]; }), x.libido ? String(x.libido) : null) +
        '<p class="small muted" style="margin:10px 0 0">Sexual desire today, compared with what is usual for you.</p></div>' +
        '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Morning erection <i>optional</i></div>' + sexChips('fxerect', SX.ERECTION, x.erection) +
        '<p class="small muted" style="margin:10px 0 0">On waking. It tends to track sleep, recovery and circulation.</p></div>';
    }
    h += '<button class="btn" data-act="fxsave"' + (sexReady(x) ? '' : ' disabled') + '>' + (x.edit ? 'Save changes' : 'Save') + '</button>' +
      '<p class="small muted" style="text-align:center;margin:6px 0 0">Private: kept off Today. It shows on Log and in Health.</p>';
    if (x.edit) h += '<button class="btn ghost" data-act="fxdel" style="margin-top:12px">Remove this entry</button>';
    return h;
  }
  function sexAct(a, id) {
    var x = sx || (sx = { kind: 'sexual' });
    if (a === 'fxkind') { sx = { kind: id === 'libido' ? 'libido' : 'sexual' }; }
    else if (a === 'fxwith') { x.with = x.with === id ? undefined : id; if (x.with !== 'partner') x.protection = undefined; }
    else if (a === 'fxprot') x.protection = x.protection === id ? undefined : id;
    else if (a === 'fxlib') x.libido = x.libido === +id ? undefined : +id;
    else if (a === 'fxerect') x.erection = x.erection === id ? undefined : id;
    else if (a === 'fxdel') {
      var gone = LS.find(S, x.edit); if (gone) LS.remove(S, gone.id);
      flowReset(); save(); haptic(); render(); toast('Removed'); return true;
    }
    else if (a === 'fxsave') {
      if (!sexReady(x)) { toast(x.kind === 'sexual' ? 'Pick with a partner or solo' : 'Pick libido or morning erection'); return true; }
      var f = x.kind === 'sexual' ? { with: x.with, protection: x.with === 'partner' ? x.protection : undefined } : { libido: x.libido, erection: x.erection };
      if (x.edit) { var old = LS.find(S, x.edit); if (old) { f.at = flowAt || old.at; LS.update(S, x.edit, f); } flowReset(); save(); haptic(); render(); toast('Saved'); return true; }
      Object.keys(f).forEach(function (k) { if (f[k] === undefined) delete f[k]; });
      var e = LS.add(S, x.kind, f, { at: flowStamp() });
      flowReset(); save(); haptic(); render();
      toastUndo((e.type === 'sexual' ? 'Activity' : 'Libido check') + ' logged', function () { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
      return true;
    }
    else return false;
    haptic(); render(); return true;
  }
  /* ----- care: oral-care sessions, quick eye care, skincare routines, symptoms, labs and a dated care history -----
     One row on Log opens it and nothing here is shown on Today. A day with no entry is unknown: no screen says
     "not done" or "symptom-free". Text and values are kept as entered (care.js, docs/CARE.md). */
  // care: { page: 'hub'|'oral'|'eye'|'skin'|'symptom'|'labs'|'exams'|'exam', direct: opened straight from a log row,
  //         edit: the entry being changed, and the page's own picks }
  var care = null;
  function careSub(d) {
    var o = CR.daySummary(LS.forDay(S, d)), bits = [];
    if (o.oral.length) bits.push('Oral care' + (o.oral.length > 1 ? ' ×' + o.oral.length : ''));
    if (o.eye.length) bits.push('Eye care' + (o.eye.length > 1 ? ' ×' + o.eye.length : ''));
    if (o.skin.length) bits.push('Skincare');
    if (o.symptom.length) bits.push(o.symptom.length + (o.symptom.length === 1 ? ' symptom' : ' symptoms'));
    return bits.length ? bits.join(' · ') : 'Teeth, eyes, skin, symptoms, labs';
  }
  function careRow(page, icon, color, title, sub) {
    return '<button class="line" data-act="fkgo" data-id="' + page + '">' + badge(icon, color, true) + '<span class="k"><b>' + esc(title) + '</b><i>' + esc(sub) + '</i></span>' + CHEV + '</button>';
  }
  // The last time something of a kind was logged, in words. Only ever says when it was logged, never that it was not.
  function careLast(type, none) { var e = CR.lastOf(S.log, type, LS.localStamp(new Date())); return e ? 'Last logged ' + (e.day === today() ? 'today' : nice(e.day, true)) : none; }
  function careChips(act, list, cur, many) {
    return '<div class="chips">' + list.map(function (x) {
      var on = many ? has(cur, x[0]) : cur === x[0];
      return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="' + act + '" data-id="' + esc(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function careNote(label, v) { return '<div class="glass card">' + fld(label + ' <i>optional</i>', '<input id="ck-note" autocomplete="off" maxlength="200" value="' + esc(v || '') + '">') + '</div>'; }
  function careEnd(x, saveText, ready) {
    return '<button class="btn" data-act="fksave"' + (ready ? '' : ' disabled') + '>' + (x.edit ? 'Save changes' : saveText) + '</button>' +
      (x.edit ? '<button class="btn ghost" data-act="fkdel" style="margin-top:12px">Remove this entry</button>' : '');
  }
  // What is logged for the day the screen is on, each row opening that entry. Nothing is listed for what is not there.
  function careToday(types, pick) {
    var d = LS.dayOf(S, flowStamp()), es = LS.forDay(S, d).filter(function (e) { return has(types, e.type) && (!pick || pick(e)); });
    if (!es.length) return '';
    return '<div class="glass card"><div class="kicker" style="margin:0 0 4px">' + (d === today() ? 'Logged today' : 'Logged ' + esc(nice(d, true))) + '</div>' + es.map(function (e) {
      return '<button class="erow" data-act="ledit" data-id="' + esc(e.id) + '">' + entryBadge(e) + '<span class="k"><b>' + esc(CR.title(e)) + '</b><i>' + esc([CR.detail(e), e.note].filter(Boolean).join(' · ')) + '</i></span><span class="t">' + esc(clock(e.at.slice(11))) + '</span></button>'; }).join('') + '</div>';
  }
  var UNKNOWN = 'A day with no entry is unknown. Lumen never reads it as skipped or as symptom-free.';
  function viewCare() {
    if (!care) care = { page: 'hub' };
    var p = care.page;
    if (p === 'oral') return viewOral();
    if (p === 'eye') return viewEye();
    if (p === 'skin') return viewSkin();
    if (p === 'symptom') return viewSymptom();
    if (p === 'labs') return viewLabs();
    if (p === 'visit') return viewVisit();
    if (p === 'exams') return viewExams();
    if (p === 'exam') return viewExam();
    var d = LS.dayOf(S, flowStamp()), o = CR.daySummary(LS.forDay(S, d)), on = d === today() ? 'today' : nice(d, true);
    var eyeN = {}; o.eye.forEach(function (e) { eyeN[e.care] = (eyeN[e.care] || 0) + 1; });
    var G = CR.labs(S.log), H = CR.history(S.log);
    var h = flowHead('Care', null);
    h += '<div class="kicker" style="margin-top:0">Log</div><div class="glass card lines">' +
      careRow('oral', 'tooth', 'aqua', 'Oral care', o.oral.length ? (o.oral.length === 1 ? 'Logged ' + clock(o.oral[0].at.slice(11)) + ' · ' + CR.oralText(o.oral[0]).toLowerCase() : o.oral.length + ' sessions logged ' + on) : careLast('oral', 'Brushing, floss and the rest in one session')) +
      careRow('eye', 'eye', 'peri', 'Vision care', o.eye.length ? CR.EYE.filter(function (c) { return eyeN[c[0]]; }).map(function (c) { return c[1] + (eyeN[c[0]] > 1 ? ' ×' + eyeN[c[0]] : ''); }).join(' · ') + ' ' + on : careLast('eye', 'Eye drops and warm compresses, one tap')) +
      careRow('skin', 'spark', 'rose', 'Skincare', o.skin.length ? o.skin.map(function (e) { return cap(e.routine); }).filter(function (w, i, a) { return a.indexOf(w) === i; }).join(' and ') + ' routine logged ' + on : careLast('skin', 'Your morning and evening routines')) +
      careRow('symptom', 'pulse', 'violet', 'Symptom', o.symptom.length ? o.symptom.map(function (e) { return e.name; }).slice(0, 3).join(', ') + ' logged ' + on : 'What, when and, if you like, how strong') + '</div>';
    h += '<div class="kicker">Records</div><div class="glass card lines">' +
      careRow('labs', 'flask', 'teal', 'Labs and measurements', G.length ? G.length + (G.length === 1 ? ' test' : ' tests') + ' · latest ' + G[0].name + ', ' + nice(G[0].latest.day, true) : 'Results as written, with unit and range') +
      careRow('visit', 'clip', 'aqua', 'Appointment summary', 'What you take, your questions, symptoms and numbers, to share') +
      careRow('exams', 'clip', 'peri', 'Care history', H.length ? H.length + (H.length === 1 ? ' record' : ' records') + ' · latest ' + CR.title(H[0]) + ', ' + nice(H[0].day, true) : 'Exams, prescriptions, vaccinations, screenings') + '</div>';
    var rm = CR.remindTimes(S);
    h += '<div class="kicker">Reminders</div><div class="glass card">' + CR.REMIND.map(function (R) {
      var m = rm[R[0]];
      return '<label class="field"><span>' + esc(R[1]) + ' <i>optional</i></span><input id="ck-rm-' + R[0] + '" type="time" value="' + (m >= 0 ? pad(Math.floor(m / 60)) + ':' + pad(m % 60) : '') + '"></label>';
    }).join('') + '<p class="small muted" style="margin:0 0 10px">Leave a time empty for no reminder. A routine already logged that day isn\'t reminded.</p><button class="btn sm" data-act="fkremsave">Save reminders</button></div>';
    return h + '<p class="small muted carefoot">' + UNKNOWN + ' None of this is shown on Today.</p>';
  }

  /* oral care: one session, several steps */
  function viewOral() {
    var x = care;
    if (!x.steps) { var last = CR.lastOf(S.log, 'oral', LS.localStamp(new Date())); x.steps = last ? CR.oralSteps(last.steps) : ['brush']; x.fromLast = !!last; }
    var h = flowHead(x.edit ? 'Change session' : 'Oral care', whenText());
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">This session</div><div class="chips steps">' + CR.ORAL.map(function (s) {
      var on = has(x.steps, s[0]);
      return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="fkostep" data-id="' + s[0] + '">' + (on ? ic('check') : '') + esc(s[1]) + '</button>'; }).join('') + '</div>' +
      (x.edit ? '' : '<p class="small muted" style="margin:10px 0 0">' + (x.fromLast ? 'Starts from your last session. Tap a step to add it or leave it out.' : 'Tap each step you did. Next time this starts from what you pick now.') + '</p>') + '</div>';
    h += careNote('Note', x.note) + careEnd(x, x.steps.length > 1 ? 'Save session · ' + x.steps.length + ' steps' : 'Save session', x.steps.length > 0);
    return h + (x.edit ? '' : careToday(['oral']));
  }

  /* eyes: one tap for drops or a warm compress, optional symptoms. Exams and prescriptions live in Care history. */
  function viewEye() {
    var x = care, d = LS.dayOf(S, flowStamp()), side = x.side || 'both';
    var h = flowHead(x.edit ? 'Change entry' : 'Vision care', whenText());
    if (x.edit) {
      return h + '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Care</div>' + careChips('fkeyekind', CR.EYE, x.kind) + '</div>' +
        '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Which eye</div>' + careChips('fkside', CR.SIDES, side) + '</div>' + careNote('Note', x.note) + careEnd(x, 'Save', true);
    }
    var es = LS.forDay(S, d), n = {}; es.forEach(function (e) { if (e.type === 'eye') n[e.care] = (n[e.care] || 0) + 1; });
    h += '<div class="seg" style="margin:0 0 12px">' + CR.SIDES.map(function (s) { return '<button class="' + (side === s[0] ? 'on' : '') + '" aria-pressed="' + (side === s[0]) + '" data-act="fkside" data-id="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div>';
    h += '<div class="tiles">' + CR.EYE.map(function (c) {
      return '<button class="tile" data-act="fkeye" data-id="' + c[0] + '">' + badge(c[0] === 'drops' ? 'drop' : 'temp', c[0] === 'drops' ? 'aqua' : 'rose') + '<span><b>' + c[1] + '</b><i>' + (n[c[0]] ? 'Logged ' + n[c[0]] + (n[c[0]] === 1 ? ' time' : ' times') + (d === today() ? ' today' : '') : 'Tap to log') + '</i></span></button>'; }).join('') + '</div>';
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Symptoms <i>optional</i></div><div class="chips">' + CR.EYE_SYMPTOMS.map(function (w) {
      return '<button class="chip" data-act="fkeyesym" data-id="' + esc(w) + '">' + ic('plus') + esc(w) + '</button>'; }).join('') + '</div>' +
      '<p class="small muted" style="margin:10px 0 0">One tap logs it at this time. Open the entry below to add how strong it was or a note.</p></div>';
    h += careToday(['eye', 'symptom'], function (e) { return e.type === 'eye' || e.area === 'eye'; });
    return h + '<button class="btn ghost" data-act="fkgo" data-id="exams">Exams and prescriptions</button>' +
      '<p class="small muted carefoot">A day with no entry is unknown, not symptom-free. There is no vision score and no diagnosis here. Exam results and prescriptions are kept as dated records, apart from this log.</p>';
  }

  // The products behind the steps, from an import file: folded, for reference.
  function skinProducts(when) {
    var all = LS.items(S, 'skincare'), list = all.filter(function (p) { return !p.when || !p.when.length || p.when.indexOf(when) >= 0; });
    if (!all.length) return '';
    return '<div class="glass card fold1"><details class="more"><summary>Your products · ' + list.length + ' for ' + when + '</summary>' + list.map(function (p) {
      var sub = [p.kind ? cap(p.kind) : '', p.brand || '', (p.actives || []).map(function (g) { return g.n + ' ' + IG.fmtAmt(g.a) + (g.u === '%' ? '%' : ' ' + g.u); }).join(', '), p.spf ? 'SPF ' + p.spf : '', p.note || ''].filter(Boolean).join(' · ');
      return line(p.name, sub || 'No details');
    }).join('') + '<button class="btn ghost" data-act="figpick">Import from a file</button></details></div>';
  }
  /* skincare: a routine saved once, all steps on, tap what was left out this time */
  function skinNight(when) { return CR.rotNight(S, when, LS.dayOf(S, flowStamp()), S.log); }
  function skinSteps(when) { var rn = skinNight(when); return rn ? rn.night.steps.slice() : CR.routine(S, when) || CR.SKIN_DEFAULT[when].slice(); }
  // The rotation editor: each night a name and its steps, one a line.
  function rotEditor(x) {
    var h = '<div class="kicker" style="margin-top:0">' + cap(x.when) + ' rotation</div><p class="small muted" style="margin:0 0 10px">Nights take turns in this order. If you skip a night, the next one waits for you, so nothing in the cycle is missed.</p>';
    h += x.rot.map(function (n, i) {
      return '<div class="glass card"><div class="between"><span class="kicker" style="margin:0">Night ' + (i + 1) + '</span>' + (x.rot.length > 2 ? '<button class="linkbtn" data-act="fkrotdel" data-id="' + i + '">Remove</button>' : '') + '</div>' +
        fld('Name', '<input id="rt-n' + i + '" autocomplete="off" maxlength="30" value="' + esc(n.name) + '" placeholder="e.g. Retinol night">') +
        fld('Steps <i>one a line, in order</i>', '<textarea id="rt-s' + i + '" rows="4" placeholder="Cleanser\nRetinol\nMoisturizer">' + esc(n.text) + '</textarea>') + '</div>';
    }).join('');
    h += (x.rot.length < 8 ? '<button class="btn ghost" data-act="fkrotadd">Add a night</button>' : '') + '<div class="row2"><button class="btn" data-act="fkrotsave">Save rotation</button><button class="btn ghost" data-act="fkrotcancel">Cancel</button></div>' +
      (CR.rotation(S, x.when) ? '<button class="btn danger" data-act="fkrotoff">Stop rotating, keep one routine</button>' : '');
    return h + '<p class="small muted carefoot">Past entries keep the night and steps they were logged with.</p>';
  }
  function rotRead(x) { if (!x || !x.rot) return; x.rot.forEach(function (n, i) { var a = document.getElementById('rt-n' + i), b = document.getElementById('rt-s' + i); if (a) n.name = a.value; if (b) n.text = b.value; }); }
  function viewSkin() {
    var x = care;
    if (!x.when) x.when = +flowStamp().slice(11, 13) < 15 ? 'morning' : 'evening';
    x.off = x.off || [];
    var steps = x.edit ? x.all : skinSteps(x.when), saved = !!CR.routine(S, x.when);
    var h = flowHead(x.edit ? 'Change entry' : 'Skincare', x.draft || x.rot ? null : whenText());
    if (x.rot) return h + rotEditor(x);
    if (x.draft) {
      h += '<div class="glass card"><div class="kicker" style="margin:0 0 6px">' + cap(x.when) + ' routine</div>' +
        (x.draft.length ? x.draft.map(function (s, i) { return '<div class="erow"><span class="k"><b>' + esc(s) + '</b></span><button class="iconbtn sm" data-act="fkskdrop" data-id="' + i + '" aria-label="Remove ' + esc(s) + '">' + ic('close') + '</button></div>'; }).join('') : '<p class="small muted">No steps yet.</p>') +
        '<div class="addrow"><input id="ck-step" autocomplete="off" maxlength="40" placeholder="Add a step, such as Retinoid" aria-label="New step"><button class="btn sm" data-act="fkskadd">Add</button></div></div>' +
        '<div class="row2"><button class="btn" data-act="fksksave">Save routine</button><button class="btn ghost" data-act="fkskcancel">Cancel</button></div>' +
        '<p class="small muted carefoot">Saved for next time. Past entries keep the steps they were logged with.</p>';
      return h;
    }
    if (!x.edit) h += '<div class="seg" style="margin:0 0 12px">' + ['morning', 'evening'].map(function (w) { return '<button class="' + (x.when === w ? 'on' : '') + '" aria-pressed="' + (x.when === w) + '" data-act="fkskwhen" data-id="' + w + '">' + cap(w) + '</button>'; }).join('') + '</div>';
    var rn = x.edit ? null : skinNight(x.when), R = rn ? CR.rotation(S, x.when) : null;
    if (R) h += '<div class="chips rotpick" style="margin:0 0 12px">' + R.map(function (n, i) { return '<button class="chip' + (i === rn.i ? ' on' : '') + '" aria-pressed="' + (i === rn.i) + '" data-act="fkrotpick" data-id="' + i + '">' + esc(n.name) + '</button>'; }).join('') + '</div>';
    h += '<div class="glass card"><div class="between"><div class="kicker" style="margin:0 0 10px">' + (rn ? esc(rn.night.name) + ' · ' + (rn.i + 1) + ' of ' + rn.of : cap(x.when) + ' routine') + '</div>' + (x.edit ? '' : '<button class="linkbtn" data-act="' + (R ? 'fkrotedit' : 'fkskedit') + '">' + (R ? 'Edit rotation' : 'Edit routine') + '</button>') + '</div><div class="chips steps">' + steps.map(function (s, i) {
      var on = !has(x.off, s);
      return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="fkskstep" data-id="' + i + '">' + (on ? ic('check') : '') + esc(s) + '</button>'; }).join('') + '</div>' +
      '<p class="small muted" style="margin:10px 0 0">' + (x.edit ? 'Tap a step to mark it done or left out.' : R ? (rn.logged ? 'Logged tonight. Tomorrow is ' + R[(rn.i + 1) % R.length].name.toLowerCase() + '.' : 'Tonight\'s steps from your rotation. Tap one you left out; the chips above swap in another night.') : saved ? 'Every step is on. Tap one you left out this time.' : 'A starting point. Use Edit routine to make it yours; it is kept for next time.') + '</p></div>';
    if (!x.edit && !R) h += '<button class="linkbtn rotlink" data-act="fkrotedit">Rotate between routines, like retinol and peptide nights</button>';
    h += careNote('Note, such as irritation', x.note);
    var done = steps.filter(function (s) { return !has(x.off, s); }).length;
    h += careEnd(x, 'Save ' + x.when + ' routine' + (x.off.length && done ? ' · ' + done + ' of ' + steps.length + ' steps' : ''), steps.length > 0 && done > 0);
    return h + (x.edit ? '' : careToday(['skin']) + skinProducts(x.when)) + '<p class="small muted carefoot">No score and no photo needed.</p>';
  }

  /* a symptom: what, when, and optionally how strong. A record for the person, not a diagnosis. */
  function symptomNames() {
    var names = CR.SYMPTOMS.slice(), seen = {}; names.forEach(function (n) { seen[n.toLowerCase()] = 1; });
    S.log.forEach(function (e) { if (e.type === 'symptom' && !e.del && e.area !== 'eye' && e.name && !seen[e.name.toLowerCase()]) { seen[e.name.toLowerCase()] = 1; names.push(e.name); } });
    return names;
  }
  function viewSymptom() {
    var x = care, names = x.area === 'eye' ? CR.EYE_SYMPTOMS.slice() : symptomNames();
    if (x.name && !has(names, x.name)) names.push(x.name);
    var h = flowHead(x.edit ? 'Change entry' : 'Symptom', whenText());
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">What</div>' + careChips('fksym', names.map(function (n) { return [n, n]; }), x.typed ? null : x.name) +
      (x.area === 'eye' ? '' : '<div style="margin-top:12px">' + fld('Something else', '<input id="ck-name" autocomplete="off" maxlength="60" placeholder="Type it" value="' + esc(x.typed || '') + '">') + '</div>') + '</div>';
    if (x.area === 'eye') h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Which eye</div>' + careChips('fkside', CR.SIDES, x.side || 'both') + '</div>';
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">How strong <i>optional</i></div>' + careChips('fksev', CR.SEVERITY.map(function (w, i) { return [String(i + 1), w]; }), x.severity ? String(x.severity) : null) + '</div>';
    h += careNote('Note', x.note) + careEnd(x, 'Save', true); // a typed name does not redraw the screen, so Save stays live and says what is missing
    return h + (x.edit ? '' : careToday(['symptom'], function (e) { return e.area !== 'eye'; })) +
      '<p class="small muted carefoot">For your own record and for talking with a clinician. Lumen does not diagnose. ' + UNKNOWN + '</p>';
  }

  /* Key markers: the common tests on file, and the ones not logged yet or gone a while. Tap one to add a result
     with its name and usual unit filled in. Folded once most are on file. */
  function markerCard() {
    var K = CR.markers(S.log, today()), groups = [];
    K.rows.forEach(function (r) { var g = groups.filter(function (x) { return x.name === r.m.group; })[0]; if (!g) groups.push(g = { name: r.m.group, rows: [] }); g.rows.push(r); });
    var head = 'Key markers · ' + K.onFile + ' of ' + K.total + ' on file' + (K.due ? ' · ' + K.due + ' due' : '');
    var body = groups.map(function (g) {
      return '<div class="kicker" style="margin:12px 0 2px">' + esc(g.name) + '</div>' + g.rows.map(function (r) {
        var e = r.latest, sub = !e ? 'Not logged yet' : CR.asEntered(e) + ' · ' + nice(e.day, true) + ' ' + e.day.slice(0, 4) + (r.status === 'due' ? ' · due for a recheck' : '');
        return '<button class="erow mk' + (r.status === 'ok' ? '' : ' ' + r.status) + '" data-act="fkmark" data-id="' + esc(r.m.name) + '"><span class="k"><b>' + esc(r.m.name) + '</b><i>' + esc(sub) + '</i></span>' + (e ? CHEV : '<span class="t">Add</span>') + '</button>';
      }).join('');
    }).join('');
    return '<div class="glass card fold1"><details class="more"' + (K.onFile < 6 ? ' open' : '') + '><summary>' + esc(head) + '</summary>' + body +
      '<p class="small muted" style="margin-top:10px">A checklist of common tests, so gaps are easy to see. "Due" means older than a usual recheck interval (Lp(a) usually only needs one). Your clinician decides what to test and when.</p></details></div>';
  }
  /* labs and measurements: every result as it was written; a change only against the same test in the same unit */
  function labLine(e) {
    return [nice(e.day, true), e.reference ? 'lab reference ' + e.reference : '', e.method || '', e.target ? 'your target ' + e.target : ''].filter(Boolean).join(' · ');
  }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
  function viewLabs() {
    var G = CR.labs(S.log.filter(function (e) { return e.day <= today(); }));
    var h = flowHead('Labs and measurements', null) + '<button class="btn caretop" data-act="fklabadd">Add a result</button>' + markerCard();
    if (!G.length) h += '<div class="glass card"><p class="muted" style="margin:0">No results yet. Add one with its value, unit, date and the reference range printed on the report.</p></div>';
    G.forEach(function (g, gi) {
      var e = g.latest, p = g.prev;
      h += '<div class="glass card lab"><div class="kicker" style="margin:0 0 4px">' + esc(g.name) + '</div><div class="labv">' + esc(e.entered || String(e.value)) + (e.unit ? ' <small>' + esc(e.unit) + '</small>' : '') + '</div>' +
        '<p class="small muted" style="margin:2px 0 0">' + esc(labLine(e)) + '</p>';
      if (p) h += '<p class="small" style="margin:8px 0 0">Before that: ' + esc(CR.asEntered(p)) + ' on ' + esc(nice(p.day, true)) + (g.change !== null ? ' (' + esc(signed(g.change)) + (e.unit ? ' ' + esc(e.unit) : '') + ')' : '') + '.' +
        (g.otherSource ? ' The two list different sources or conditions, so read the change with care.' : '') + '</p>';
      if (g.mixed) h += '<p class="small muted" style="margin:6px 0 0">Recorded in ' + esc(g.units.map(function (u) { return u || 'no unit'; }).join(' and ')) + '. Results in different units are shown as written and not compared.</p>';
      h += '<details class="more"' + (care.open === gi ? ' open' : '') + '><summary>' + g.list.length + (g.list.length === 1 ? ' result' : ' results') + '</summary>' + g.list.map(function (r) {
        return '<button class="erow" data-act="ledit" data-id="' + esc(r.id) + '"><span class="k"><b>' + esc(CR.asEntered(r)) + '</b><i>' + esc(labLine(r)) + '</i></span>' + CHEV + '</button>'; }).join('') + '</details></div>';
    });
    return h + '<p class="small muted carefoot">Shown as entered: Lumen does not convert units, and it only compares a result with an earlier one of the same test in the same unit. A reference range is the lab’s own. Your clinician reads results; Lumen keeps them.</p>';
  }

  /* care history: dated records from a clinic, apart from the daily log */
  function viewExams() {
    var H = CR.history(S.log);
    var h = flowHead('Care history', null) + '<button class="btn caretop" data-act="fkexamadd">Add a record</button>';
    if (!H.length) h += '<div class="glass card"><p class="muted" style="margin:0">No records yet. Add an eye exam, a prescription, a dental visit, a vaccination or a screening with its date.</p></div>';
    H.forEach(function (e) {
      var rx = CR.rxText(e.rx);
      h += '<button class="glass card crec" data-act="ledit" data-id="' + esc(e.id) + '"><span class="kicker" style="margin:0 0 4px;display:block">' + esc(nice(e.day, true) + ' ' + e.day.slice(0, 4)) + ' · ' + esc(CR.word(CR.EXAMS, e.kind)) + '</span><b>' + esc(CR.title(e)) + '</b>' +
        (e.provider ? '<i>' + esc(e.provider) + '</i>' : '') + rx.map(function (l) { return '<i class="rx">' + esc(l) + '</i>'; }).join('') +
        (e.result ? '<i>As reported: ' + esc(e.result) + '</i>' : '') + (e.next ? '<i>Next due ' + esc(nice(e.next, true) + ' ' + e.next.slice(0, 4)) + '</i>' : '') + (e.note ? '<i>' + esc(e.note) + '</i>' : '') + '</button>';
    });
    return h + '<p class="small muted carefoot">Records are kept as written, by the date of the visit. They stay out of the daily log and off Today.</p>';
  }
  function viewExam() {
    var x = care, rxOn = x.kind === 'prescription' || x.kind === 'eye exam', rx = x.rx || {};
    var h = flowHead(x.edit ? 'Change record' : 'Add a record', null);
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Kind</div>' + careChips('fkexkind', CR.EXAMS, x.kind) + '</div>';
    h += '<div class="glass card">' + fld('Date of the visit', '<input id="ck-day" type="date" max="' + today() + '" value="' + esc(x.day || today()) + '">') +
      fld('What <i>optional</i>', '<input id="ck-title" autocomplete="off" maxlength="80" placeholder="Such as Annual eye exam" value="' + esc(x.title || '') + '">') +
      fld('Clinic or clinician <i>optional</i>', '<input id="ck-provider" autocomplete="off" maxlength="80" value="' + esc(x.provider || '') + '">') + '</div>';
    if (rxOn) {
      h += '<div class="glass card"><div class="kicker" style="margin:0 0 4px">Prescription <i>optional</i></div><p class="small muted" style="margin:0 0 10px">Type each value as it is written on the prescription. Lumen keeps the text and does not interpret it.</p>' +
        ['right', 'left'].map(function (sd) {
          return '<div class="rxrow"><b>' + cap(sd) + '</b>' + CR.RX_FIELDS.map(function (f) {
            return '<label><span>' + f[1] + '</span><input id="ck-rx-' + sd + '-' + f[0] + '" autocomplete="off" maxlength="12" inputmode="text" value="' + esc((rx[sd] || {})[f[0]] || '') + '"></label>'; }).join('') + '</div>'; }).join('') +
        '<div class="rxrow one"><label><span>Pupillary distance</span><input id="ck-rx-pd" autocomplete="off" maxlength="12" value="' + esc(rx.pd || '') + '"></label></div></div>';
    }
    h += '<div class="glass card">' + fld('What was reported <i>optional</i>', '<textarea id="ck-result" rows="3" maxlength="2000" placeholder="As written or as you were told">' + esc(x.result || '') + '</textarea>') +
      fld('Next due <i>optional</i>', '<input id="ck-next" type="date" value="' + esc(x.next || '') + '">') +
      fld('Note <i>optional</i>', '<input id="ck-note" autocomplete="off" maxlength="200" value="' + esc(x.note || '') + '">') + '</div>';
    return h + careEnd(x, 'Save record', !!x.kind) + '<p class="small muted carefoot">Measurements here are the clinic’s, copied by you. Lumen does not turn them into a score.</p>';
  }

  // Text boxes are read into the page's state before every action, so a tap on a chip never loses what was typed.
  function careRead() {
    var x = care; if (!x) return;
    function g(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : null; }
    var v;
    if ((v = g('ck-note')) !== null) x.note = v;
    if ((v = g('ck-name')) !== null) x.typed = v;
    if (x.page === 'exam') {
      ['day', 'title', 'provider', 'result', 'next'].forEach(function (k) { var t = g('ck-' + k); if (t !== null) x[k] = t; });
      if (document.getElementById('ck-rx-pd')) {
        var rx = { pd: g('ck-rx-pd') };
        ['right', 'left'].forEach(function (sd) { rx[sd] = {}; CR.RX_FIELDS.forEach(function (f) { rx[sd][f[0]] = g('ck-rx-' + sd + '-' + f[0]); }); });
        x.rx = rx;
      }
    }
  }
  // Start changing an entry that was tapped in a list.
  function careEdit(e, direct) {
    var x = { direct: direct, edit: e.id, note: e.note, up: care && !direct ? care.page : null };
    if (e.type === 'oral') { x.page = 'oral'; x.steps = CR.oralSteps(e.steps); }
    else if (e.type === 'eye') { x.page = 'eye'; x.kind = e.care; x.side = e.side || 'both'; }
    else if (e.type === 'skin') { x.page = 'skin'; x.when = e.routine; x.night = e.night; x.off = (e.skipped || []).slice(); x.all = skinSteps(e.routine).filter(function (s) { return has(e.steps, s) || has(e.skipped, s); }); (e.steps || []).concat(e.skipped || []).forEach(function (s) { if (!has(x.all, s)) x.all.push(s); }); }
    else if (e.type === 'symptom') { x.page = 'symptom'; x.name = e.name; x.area = e.area; x.side = e.side; x.severity = e.severity; }
    else { x.page = 'exam'; x.kind = e.kind; x.day = e.day; x.title = e.title; x.provider = e.provider; x.result = e.result; x.next = e.next; x.rx = e.rx ? JSON.parse(JSON.stringify(e.rx)) : null; }
    care = x;
  }
  // Leave a page: back to where it was opened from.
  function careUp() {
    var x = care;
    if (!x || x.page === 'hub' || x.direct) return false;
    if (x.draft) { x.draft = null; return true; }
    care = { page: x.up || (x.page === 'exam' ? 'exams' : 'hub') }; flowAt = null; flowWhen = false;
    return true;
  }
  function careClose() { if (!careUp()) flowReset(); }
  function careCommit(type, f, said, stay) {
    var x = care;
    if (x.edit) {
      var old = LS.find(S, x.edit);
      if (old) { Object.keys(f).forEach(function (k) { if (f[k] === undefined || f[k] === null) f[k] = ''; }); f.at = f.at || flowAt || old.at; LS.update(S, x.edit, f); }
      careClose(); save(); haptic(); render(); toast('Saved'); return;
    }
    var at = f.at || flowStamp(); delete f.at;
    Object.keys(f).forEach(function (k) { if (f[k] === undefined || f[k] === null || f[k] === '') delete f[k]; });
    var e = LS.add(S, type, f, { at: at });
    if (!stay) careClose();
    save(); haptic(); render();
    toastUndo(said, function () { LS.remove(S, e.id); save(); render(); toast('Taken back'); });
  }
  function careAct(a, id) {
    var x = care || (care = { page: 'hub' });
    careRead();
    if (a === 'fkgo') { care = { page: id, up: x.page === 'hub' ? null : x.page }; if (id === 'labs' || id === 'exams') { flowAt = null; flowWhen = false; } }
    else if (a === 'fkvcopy' || a === 'fkvshare') {
      var vt = visitData().text, sh = null;
      if (a === 'fkvshare' && hasNative()) { try { sh = call('shareText', { subject: 'Health summary for my appointment', text: vt }); } catch (e) { sh = null; } }
      if (!(sh && sh.ok)) { try { navigator.clipboard.writeText(vt).then(function () { toast('Copied. Paste it into a message or note.'); }, function () { toast('Copy did not work on this phone'); }); } catch (e) { toast('Copy did not work on this phone'); } }
      return true;
    }
    else if (a === 'fkremsave') {
      CR.REMIND.forEach(function (R) { var t = val('ck-rm-' + R[0]), m = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t) ? +t.slice(0, 2) * 60 + +t.slice(3) : null; CR.setRemind(S, R[0], m); });
      save(); toast('Reminders saved');
    }
    else if (a === 'fkostep') { x.steps = has(x.steps, id) ? x.steps.filter(function (s) { return s !== id; }) : CR.oralSteps(x.steps.concat([id])); }
    else if (a === 'fkside') x.side = id;
    else if (a === 'fkeyekind') x.kind = id;
    else if (a === 'fkeye') { careCommit('eye', { care: id, side: x.side || 'both' }, CR.word(CR.EYE, id) + ' logged', true); return true; }
    else if (a === 'fkeyesym') { careCommit('symptom', { name: id, area: 'eye', side: x.side || 'both' }, id + ' logged', true); return true; }
    else if (a === 'fksym') { x.name = x.name === id && !x.typed ? undefined : id; x.typed = ''; }
    else if (a === 'fksev') x.severity = x.severity === +id ? undefined : +id;
    else if (a === 'fkskwhen') { x.when = id; x.off = []; }
    else if (a === 'fkskstep') { var st = (x.edit ? x.all : skinSteps(x.when))[+id]; if (st) x.off = has(x.off, st) ? x.off.filter(function (s) { return s !== st; }) : x.off.concat([st]); }
    else if (a === 'fkskedit') x.draft = skinSteps(x.when);
    else if (a === 'fkskadd' || a === 'fksksave') {
      var el = document.getElementById('ck-step'), nv = el ? String(el.value || '').trim() : '';
      if (nv) x.draft = CR.trimList(x.draft.concat([nv]), 12);
      if (a === 'fksksave') {
        if (!x.draft.length) { toast('Add at least one step'); return true; }
        CR.setRoutine(S, x.when, x.draft); x.draft = null; x.off = []; save(); haptic(); render(); toast(cap(x.when) + ' routine saved'); return true;
      }
    }
    else if (a === 'fkskdrop') x.draft.splice(+id, 1);
    else if (a === 'fkrotedit') {
      var cr = CR.rotation(S, x.when), base = skinSteps(x.when);
      x.rot = cr ? cr.map(function (n) { return { name: n.name, text: n.steps.join('\n') }; })
        : [{ name: x.when === 'evening' ? 'Retinol night' : 'Day 1', text: (CR.routine(S, x.when) || base).join('\n') }, { name: x.when === 'evening' ? 'Peptide night' : 'Day 2', text: (CR.routine(S, x.when) || base).join('\n') }];
    }
    else if (a === 'fkrotadd') { rotRead(x); x.rot.push({ name: x.when === 'evening' ? 'Recovery night' : 'Day ' + (x.rot.length + 1), text: '' }); }
    else if (a === 'fkrotdel') { rotRead(x); x.rot.splice(+id, 1); }
    else if (a === 'fkrotcancel') x.rot = null;
    else if (a === 'fkrotsave') {
      rotRead(x);
      var nights = x.rot.map(function (n) { return { name: n.name, steps: String(n.text || '').split('\n') }; });
      if (nights.filter(function (n) { return n.steps.some(function (t) { return t.trim(); }); }).length < 2) { toast('Give at least two nights some steps'); return true; }
      CR.setRotation(S, x.when, nights); x.rot = null; x.off = []; save(); haptic(); render(); toast(cap(x.when) + ' rotation saved'); return true;
    }
    else if (a === 'fkrotoff') {
      var keep = skinSteps(x.when); CR.setRotation(S, x.when, []); CR.setRoutine(S, x.when, keep); x.rot = null; x.off = []; save(); render(); toast('One ' + x.when + ' routine again'); return true;
    }
    else if (a === 'fkrotpick') { S.care.skin.pick = { day: LS.dayOf(S, flowStamp()), when: x.when, i: +id }; x.off = []; save(); }
    else if (a === 'fkskcancel') x.draft = null;
    else if (a === 'fklabadd') { logAct('ladd', 'metric'); return true; }
    else if (a === 'fkmark') {
      var mk = CR.MARKERS.filter(function (m) { return m.name === id; })[0];
      logAct('ladd', 'metric');
      if (mk) { logForm.pre = { name: mk.name, unit: mk.unit }; render(); }
      return true;
    }
    else if (a === 'fkexamadd') care = { page: 'exam', up: 'exams', day: today(), kind: x.kind };
    else if (a === 'fkexkind') x.kind = id;
    else if (a === 'fkdel') {
      var gone = LS.find(S, x.edit); if (gone) LS.remove(S, gone.id);
      careClose(); save(); haptic(); render(); toast('Removed'); return true;
    }
    else if (a === 'fksave') {
      if (x.page === 'oral') { if (!x.steps.length) { toast('Pick at least one step'); return true; } careCommit('oral', { steps: CR.oralSteps(x.steps), note: x.note }, 'Oral care logged · ' + x.steps.length + (x.steps.length === 1 ? ' step' : ' steps')); }
      else if (x.page === 'eye') careCommit('eye', { care: x.kind, side: x.side || 'both', note: x.note }, 'Saved');
      else if (x.page === 'skin') {
        var all = x.edit ? x.all : skinSteps(x.when), se = CR.skinEntry(all, x.off);
        if (!se.steps.length) { toast('Leave at least one step on'); return true; }
        var rnl = x.edit ? null : skinNight(x.when);
        careCommit('skin', { routine: x.when, steps: se.steps, skipped: se.skipped, night: rnl ? rnl.night.name : x.night, note: x.note }, cap(x.when) + ' skincare logged' + (rnl ? ' · ' + rnl.night.name : ''));
      }
      else if (x.page === 'symptom') {
        var nm = x.typed || x.name; if (!nm) { toast('Pick or type what it is'); return true; }
        careCommit('symptom', { name: nm, area: x.area, side: x.area === 'eye' ? x.side || 'both' : undefined, severity: x.severity, note: x.note }, nm + ' logged');
      }
      else if (x.page === 'exam') {
        if (!x.kind) { toast('Pick the kind of record'); return true; }
        var day = /^\d{4}-\d\d-\d\d$/.test(x.day || '') && x.day <= today() ? x.day : today(), old = x.edit && LS.find(S, x.edit);
        careCommit('exam', { kind: x.kind, title: x.title, provider: x.provider, rx: (x.kind === 'prescription' || x.kind === 'eye exam') && CR.cleanRx(x.rx) || undefined, result: x.result,
          next: /^\d{4}-\d\d-\d\d$/.test(x.next || '') ? x.next : undefined, note: x.note, at: day + 'T' + (old && old.day === day ? old.at.slice(11) : '12:00') }, 'Record saved');
      }
      return true;
    }
    else return false;
    haptic(); render(); return true;
  }
  function viewCheckin() {
    if (!ci) ci = { tags: [] };
    var h = flowHead('Check-in', whenText());
    if (LS.checkin(S,LS.dayOf(S, flowStamp()))?.issue) h+='<div class="glass card">Progression paused. A new rating keeps your symptom flag.<button class="btn ghost" data-act="issue-clear">Mark symptoms resolved</button></div>';
    h+='<div class="glass card">'+feelingPicker(ci)+'</div>';
    h += '<div class="glass card"><div class="kicker" style="margin:0 0 10px">Soreness <i>optional</i></div><div class="scale5">' + CHECKIN.sore.map(function (w, i) {
      return '<button class="' + (ci.sore === i + 1 ? 'on' : '') + '" data-act="fcisore" data-id="' + (i + 1) + '">' + w + '</button>'; }).join('') + '</div>' +
      '<div class="kicker" style="margin:16px 0 10px">Anything off? <i>optional</i></div><div class="chips">' + CHECKIN.off.map(function (o) {
        return '<button class="chip' + (has(ci.tags, o[0]) ? ' on' : '') + '" data-act="fcitag" data-id="' + esc(o[0]) + '">' + esc(o[0]) + '</button>'; }).join('') +
      '<button class="chip' + (ci.noteOpen ? ' on' : '') + '" data-act="fcinote">' + ic('plus') + 'A note</button></div>' +
      (ci.noteOpen ? '<label class="field" style="margin-top:12px"><span>Note</span><textarea id="ci-note" rows="3">' + esc(ci.note || '') + '</textarea></label>' : '') + '</div>';
    return h + '<button class="btn" data-act="fcisave">Save check-in</button>';
  }
  // Moving a slider updates its word and the readout in place: no re-render, so the thumb never jumps mid-drag.
  function ciInput(el) {
    var k = el.id === 'ci-energy' ? 'energy' : el.id === 'ci-stress' ? 'stress' : null;
    const state=feelingState();
    if (!k || !state) return;
    state[k]=Math.min(5,Math.max(1,Math.round(+el.value)||3));
    keepFeeling(state);
    if (el.classList) el.classList.remove('unset');
    const label=CHECKIN[k].steps[state[k]-1];
    el.setAttribute?.('aria-valuetext',label);
    const l=document.getElementById('ci-'+k+'-l'), w=document.getElementById('ci-word');
    if (l) l.textContent=label;
    if (w) w.textContent=moodWord(state.energy,state.stress);
    const c=document.querySelector?.('[data-act="feelclear"][data-id="'+k+'"]');
    if (c) c.hidden=false;
    const quick=document.getElementById('morning-save');
    if (quick) quick.disabled=false;
    if (quiz?.kind==='evening') {
      state.changed=true; keepQuiz(); rememberReview();
      const summary=document.querySelectorAll('[data-review="feeling"] > summary')[0];
      if (summary) summary.textContent='How you feel now · '+feelingSummary(state);
    }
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
  let moveEdit=false, moveCustom=false;
  function movementFavorites() {
    const list=Array.isArray(S.movementFavorites) ? S.movementFavorites :
      [{name:'Treadmill',min:25},{name:'StairMaster',min:15}];
    return list.filter(f=>f && typeof f.name==='string' && f.name.trim() && Number.isInteger(f.min) && f.min>0 && f.min<=1440);
  }
  function favoritePanel() {
    const list=movementFavorites();
    let h='<div class="pin-head"><span class="kicker">Your favorites</span><button class="chip" data-act="fmedit">'+(moveEdit?'Done':'Edit')+'</button></div>';
    if (moveEdit) {
      return h+list.map((f,i)=>'<div class="rule-row"><span>'+esc(f.name)+' · '+f.min+' min</span>'+
        (i?'<button class="chip" data-act="fmfirst" data-id="'+i+'">Move up</button>':'')+
        '<button class="chip" data-act="fmremove" data-id="'+i+'">Remove</button></div>').join('')+
        '<div class="glass card">'+fld('Activity',inp('fav-name','',' maxlength="60" list="cardio-options" placeholder="Treadmill"'))+
        '<datalist id="cardio-options">'+[...new Set(['Treadmill','StairMaster',...CARDIO.map(c=>c[0]),...LS.ofType(S,'cardio').map(e=>e.activity)])].map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist>'+
        fld('Minutes',inp('fav-min','20',' type="number" min="1" max="1440"'))+
        '<button class="btn" data-act="fmadd">Add or update favorite</button></div>';
    }
    if (!list.length) return h+'<button class="btn ghost" data-act="fmedit">Choose favorites</button>';
    const main=list[0], last=lastCardio(main.name);
    const options=[...new Set([15,25,main.min])];
    return h+'<section class="glass card move-main">'+ic(cardioIcon(main.name)[0])+
      '<h2 class="df-name">'+esc(main.name)+'</h2>'+(last?'<p class="muted">Last session · '+last.min+' min</p>':'')+
      '<div class="chips">'+options.map(m=>'<button class="chip'+(main.min===m && !moveCustom?' on':'')+'" aria-pressed="'+(main.min===m && !moveCustom)+'" data-act="fmminutes" data-id="'+m+'">'+m+' min</button>').join('')+
      '<button class="chip" data-act="fmcustom">Custom</button></div>'+
      (moveCustom?fld('Minutes',inp('move-min',main.min,' type="number" min="1" max="1440"')):'')+
      '<button class="btn" data-act="fmfavorite" data-id="0">'+ic('play')+(moveCustom?'Start workout':'Start '+main.min+' min session')+'</button></section>'+
      list.slice(1).map((f,i)=>'<button class="simple-row" data-act="fmfavorite" data-id="'+(i+1)+'">'+badge(cardioIcon(f.name)[0],'teal',true)+'<span><b>'+esc(f.name)+'</b><small>'+f.min+' min</small></span>Start '+ic('play')+'</button>').join('');
  }
  function changeFavorite(action,id) {
    const list=movementFavorites().map(f=>({...f}));
    const i=+id;
    if (action==='fmedit') { moveEdit=!moveEdit; moveCustom=false; return; }
    if (action==='fmcustom') { moveCustom=!moveCustom; return; }
    if (action==='fmfirst') list.splice(i-1,0,list.splice(i,1)[0]);
    if (action==='fmremove') list.splice(i,1);
    if (action==='fmadd' || action==='fmminutes' || action==='fmfavorite') {
      const add=action==='fmadd', start=action==='fmfavorite';
      const min=add ? +val('fav-min') : !start ? i : !i && moveCustom ? +val('move-min') : list[i].min;
      if (!Number.isInteger(min) || min<1 || min>1440) throw new Error('Choose 1 to 1440 whole minutes');
      if (add) {
        const name=val('fav-name').trim().slice(0,60);
        if (!name) throw new Error('Enter an activity');
        const f=list.find(x=>x.name.toLowerCase()===name.toLowerCase());
        if (f) f.min=min; else list.push({name,min});
      } else list[start?i:0].min=min;
      moveCustom=false;
      if (start) startCardio(list[i].name,min);
    }
    S.movementFavorites=list; save();
  }
  function viewMove() {
    var h = '<div class="fhdr"><button class="iconbtn" data-act="fback" aria-label="Close">' + ic('back') + '</button><h2>Movement</h2></div>';
    if (sPick) return h + strengthPick();
    h+='<div class="seg ttabs"><button class="'+(!mvPast?'on':'')+'" data-act="fmnow">Start now</button><button class="'+(mvPast?'on':'')+'" data-act="fmpast">Log past</button></div>';
    if (mvPast) return h + '<div class="glass card" style="margin-top:12px"><p class="small muted">Type in a workout that is already done, with its own date and time.</p><div class="row2"><button class="btn ghost" data-act="ladd" data-id="cardio">Cardio</button><button class="btn ghost" data-act="ladd" data-id="strength">Strength</button></div></div>';
    h+=favoritePanel();
    if (moveEdit) return h;
    h+='<details class="more"'+(mvOther?' open':'')+'><summary>All cardio</summary><div class="tiles">'+CARDIO.map(function (c) {
      var l = lastCardio(c[0]);
      return '<button class="tile" data-act="fmstart" data-id="' + c[0] + '">' + badge(c[1], c[2]) + '<span><b>' + c[0] + '</b>' + (l ? '<i>Last: ' + Math.round(l.min) + ' min</i>' : '') + '</span></button>'; }).join('') + '</div>';
    h+='<button class="chip" data-act="fmother">Other type</button>';
    if (mvOther) h += '<div class="glass card" style="margin-top:12px">' + fld('What are you doing?', inp('mv-name', '', ' placeholder="Pickleball, yoga, yard work"')) + '<button class="btn" data-act="fmgo">Start</button></div>';
    h+='</details>';
    var sd = strengthDays()[0];
    h += '<button class="simple-row" data-act="fstr">' + badge('lift', 'violet', true) + '<span><b>Strength</b><small>' + (sd ? 'Next up: ' + esc(sd.list.slice(0, 2).map(exName).join(', ')) + (sd.list.length > 2 ? ' and ' + (sd.list.length - 2) + ' more' : '') : 'Push, pull, legs or full body, with weights or bodyweight') + '</small></span>' + CHEV + '</button>';
    return h + '<p class="small muted" style="margin-top:12px">Tap a type and the timer starts after a 3 second countdown.</p>';
  }
  // 0.41 built-in workouts: push, pull, legs and full body, with weights or bodyweight picked here, at the start.
  function wEquip() { return S.wEquip === 'bodyweight' ? 'bodyweight' : 'weights'; }
  function builtInCard() {
    var eq = wEquip(), str = LS.ofType(S, 'strength'), nx = MV.nextSplit(str);
    return '<div class="kicker">Built-in workouts</div><div class="glass card"><div class="seg">' + [['weights', 'Weights'], ['bodyweight', 'Bodyweight']].map(function (o) {
      return '<button data-act="fsequip" data-id="' + o[0] + '"' + (eq === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div><div class="lines" style="margin-top:8px">' +
      ['push', 'pull', 'legs', 'full'].map(function (k) {
        var L = MV.PROGRAMS[eq][k], ld = k === 'full' ? null : MV.lastDone(str, k);
        return '<button class="line" data-act="fsprog" data-id="' + k + '"><span class="k"><b>' + esc(MV.NAMES[k]) + (k === nx ? ' <span class="pill ok">Next</span>' : '') + '</b><i>' + esc(MV.WHAT[k] + ' · ' + L.length + ' exercises' + (ld ? ' · last ' + nice(ld, true) : '')) + '</i></span>' + CHEV + '</button>';
      }).join('') + '</div><p class="small muted" style="margin:8px 0 0">Push, pull and legs in turn, 2 to 3 times a week; full body when you only have one session. Lumen fills in last time\'s numbers and suggests when to add.</p></div>';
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
    var tpl = S.wTemplates || [];
    if (tpl.length) {
      h = '<h1 class="ftitle">Strength</h1><div class="kicker">Your routines</div><div class="glass card lines">' + tpl.map(function (t) {
        return '<div class="line"><button class="k sbtn" data-act="fstpl" data-id="' + esc(t.id) + '"><span class="k"><b>' + esc(t.name) + '</b><i>' + esc(t.list.map(exName).join(', ')) + '</i></span></button><button class="x" data-act="fstpldel" data-id="' + esc(t.id) + '" aria-label="Remove ' + esc(t.name) + '">×</button></div>'; }).join('') + '</div>' + h.replace('<h1 class="ftitle">Strength</h1>', '');
    }
    h += builtInCard();
    h += '<div class="kicker">Or pick exercises</div><div class="glass card">';
    if (known.length) h += '<div class="chips" style="margin-bottom:12px">' + known.map(function (x, i) { return '<button class="chip' + (sPick.sel.indexOf(i) >= 0 ? ' on' : '') + '" data-act="fsx" data-id="' + i + '">' + esc(exName(x)) + '</button>'; }).join('') + '</div>';
    h += '<div class="logsearch" style="margin:0"><input id="sx-name" aria-label="Exercise name" autocomplete="off" placeholder="New exercise, e.g. Bench press"><button class="iconbtn sm" data-act="fsadd" aria-label="Add exercise">' + ic('plus') + '</button></div>';
    h += '<button class="btn" data-act="fsgo"' + (sPick.sel.length ? '' : ' disabled') + '>Start' + (sPick.sel.length ? ' with ' + sPick.sel.length + (sPick.sel.length === 1 ? ' exercise' : ' exercises') : '') + '</button>';
    if (sPick.sel.length > 1) h += '<details class="more"><summary>Save these as a routine</summary><p class="small muted">In the order you picked them: ' + esc(sPick.sel.map(function (i) { return exName(known[i]); }).join(', ')) + '.</p>' +
      '<div class="logsearch" style="margin:0"><input id="st-name" aria-label="Routine name" autocomplete="off" maxlength="40" placeholder="Name, e.g. Push day"><button class="iconbtn sm" data-act="fstsave" aria-label="Save routine">' + ic('check') + '</button></div></details>';
    h += '</div>';
    return h + '<p class="small muted">Each set is filled in from last time. You tap Set done, and change the numbers only when they changed.</p>';
  }

  /* ----- a workout in progress: kept in the saved state, so it survives the screen turning off or Lumen closing ----- */
  function wElapsed(w, now) { return Math.max(0, (w.endAt || w.pauseAt || now) - w.t0 - (w.paused || 0)); }
  function wStop(w, key, now) { if (w.pauseAt) { w.paused = (w.paused || 0) + now - w.pauseAt; w.pauseAt = null; } w[key] = now; }
  function startCardio(name,goalMin) {
    name = String(name || '').trim().slice(0, 60);
    if (!name) { toast('Name the workout first'); return; }
    if (S.workout) { toast('Finish the workout in progress first'); return; }
    S.workout = { kind: 'cardio', activity: cap(name), t0: Date.now() + 3000 };
    if (goalMin) S.workout.goalMin = goalMin;
    liveBegin(cap(name), S.workout.t0);
    flowReset(); wHide = false; save();
  }
  function planFor(x) {
    var last = null, key = PR.keyOf({ type: 'strength', exercise: x.exercise, variant: x.variant, mode: x.mode || 'total' });
    LS.ofType(S, 'strength').forEach(function (e) { if (PR.keyOf(e) === key) last = e; });
    var target = last ? last.sets.map(function (st) { var o = { reps: st.reps }; if (st.kg !== undefined) o.kg = st.kg; if (st.side) o.side = st.side; return o; })
      : Array.apply(null, Array(x.sets || 3)).map(function () { return { reps: x.reps || 8 }; });
    return { exercise: x.exercise, variant: x.variant || '', mode: x.mode || 'total', target: target, fresh: !last, done: [], cur: { reps: target[0].reps, kg: target[0].kg } };
  }
  /* ----- 0.51: live heart rate from the ring and the ongoing notification while a workout or breathing session runs.
     The phone keeps the samples (Live.java); the page takes them every second it is on screen and at the end, so a
     locked screen loses nothing. Samples become 5-bpm bands in S.hrz, the same shape as Health Connect sessions, so
     zones, Zone 2 minutes and Trends treat them alike. ----- */
  var liveN = 0, liveSt = null;
  function liveWanted() { return hasNative() && !!(ringInfo && ringInfo.paired) && S.liveHr !== false; }
  function liveBegin(title, t0) {
    if (!hasNative()) return;
    liveN = 0; liveSt = null;
    try { liveSt = call('liveStart', { title: title, t0: t0, hr: liveWanted() }) || null; } catch (e) { liveSt = null; }
  }
  function liveTake(into) {
    if (!hasNative()) return null;
    var o = null; try { o = call('liveTake', { from: liveN }); } catch (e) { o = null; }
    if (!o) return null;
    if ((o.n || 0) < liveN) liveN = 0; // the phone started over (Lumen was closed): nothing is double counted
    if (into) { into.hr = into.hr || []; (o.samples || []).forEach(function (x) { if (into.hr.length < 8000) into.hr.push([+x[0], +x[1]]); }); }
    liveN = o.n || liveN; liveSt = o;
    return o;
  }
  function liveFinish(into) { var o = liveTake(into); if (hasNative()) try { call('liveEnd'); } catch (e) { } liveSt = null; liveN = 0; return o; }
  // Back on screen with a session the phone no longer tracks (Lumen was closed): start the notification and stream again.
  function liveResume() {
    var w = S.workout; if (!w || w.endAt || !hasNative()) return;
    if (!liveSt || liveSt.state === 'off' && liveWanted()) liveBegin(w.kind === 'strength' ? 'Strength' : w.activity, Date.now() - wElapsed(w, Date.now()));
  }
  function liveText(w) {
    if (!liveWanted()) return '';
    var st = liveSt && liveSt.state || 'connecting', b = liveSt && liveSt.bpm, max = ZN.maxHr(S);
    if (b > 0 && st === 'live') return ic('heart') + '<b>' + b + '</b> bpm' + (max ? ' · Zone ' + Math.max(1, ZN.zoneOf(b, max)) : '');
    if (/^error/.test(st)) return 'No live heart rate: ' + esc(st.slice(7) || 'the ring did not answer');
    if (st === 'ended') return 'Live heart rate ended';
    return 'Connecting to the ring for heart rate…';
  }
  // Samples [[ms, bpm]] to 5-bpm bands in seconds; each sample stands for the time to the next one, at most 10 s.
  function hrBands(list) {
    var bins = {}, xs = (list || []).slice().sort(function (a, b) { return a[0] - b[0]; });
    for (var i = 0; i < xs.length; i++) {
      var secs = i + 1 < xs.length ? Math.min(10, (xs[i + 1][0] - xs[i][0]) / 1000) : 2, b = Math.floor(xs[i][1] / 5) * 5;
      if (secs > 0 && xs[i][1] >= 30 && xs[i][1] <= 230) bins[b] = Math.round(((bins[b] || 0) + secs) * 10) / 10;
    }
    return bins;
  }
  function hrSummary(list) {
    var v = (list || []).map(function (x) { return x[1]; }).filter(function (x) { return x >= 30 && x <= 230; });
    if (v.length < 12) return null;
    return { avg: Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length), max: Math.max.apply(null, v), min: Math.min.apply(null, v) };
  }
  function startStrength(list) {
    if (S.workout) { toast('Finish the workout in progress first'); return; }
    if (!list.length) { toast('Pick at least one exercise'); return; }
    S.workout = { kind: 'strength', t0: Date.now(), i: 0, ex: list.map(planFor) };
    liveBegin('Strength', S.workout.t0);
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
  function walkTarget(w,elapsed) {
    return elapsed>=w.goalMin*60000 ? 'Goal reached · End and save when you’re ready' : 'Goal · '+w.goalMin+' minutes';
  }
  function viewWorkout() {
    var w = S.workout, now = Date.now(), el = wElapsed(w, now), cio = w.kind === 'strength' ? ['lift', 'violet'] : cardioIcon(w.activity), name = w.kind === 'strength' ? 'Strength' : w.activity;
    if (now < w.t0) return '<div class="wlive"><div class="whead">' + badge(cio[0], cio[1]) + '<span class="k"><b>' + esc(name) + '</b><i>Get ready</i></span></div><div class="bigtime count" id="wcount">' + Math.ceil((w.t0 - now) / 1000) + '</div>' +
      '<button class="btn ghost" data-act="fwcancel">Cancel</button></div>';
    var start = stampOf(w.t0), range = (start.slice(0, 10) === today() ? 'Today' : nice(start.slice(0, 10), true)) + ', ' + clock(start.slice(11)) + ' to ' + clock(stampOf(w.endAt || now).slice(11));
    if (w.kind === 'cardio') {
      if (w.endAt) {
        return '<div class="fhdr"><h2 class="df-name">' + esc(name) + ' finished</h2></div><div class="glass card wdone">' + badge(cio[0], cio[1]) + '<div class="bigtime sm">' + mmss(el) + '</div>' +
          hrLine(w) +
          '<details class="more"><summary>' + esc(range) + '</summary>' + whenField(start) + fld('Minutes', inp('wf-min', Math.max(1, Math.round(el / 60000)), ' type="number" inputmode="numeric"')) + '</details></div>' +
          finishTail(w, 'Save workout');
      }
      return '<div class="wlive"><div class="whead">' + badge(cio[0], cio[1]) + '<span class="k"><b>' + esc(name) + '</b><i>Started ' + esc(clock(start.slice(11))) + '</i></span><span class="chip rec' + (w.pauseAt ? ' off' : '') + '"><i></i>' + (w.pauseAt ? 'Paused' : 'Recording') + '</span></div>' +
        '<div class="bigtime" id="wtime">' + mmss(el) + '</div><p class="small muted" style="text-align:center">'+
          (w.goalMin ? '<span id="walk-target">'+walkTarget(w,el)+'</span>' : 'elapsed')+'</p>' +
        (liveWanted() ? '<p class="livehr" id="whr" aria-live="polite">' + liveText(w) + '</p>' : '') +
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
    if (w.rest) return restView(w, now, el);
    var x = w.ex[w.i], c = x.cur, n = x.done.length, full = n >= x.target.length, t = x.target[n], same = t && t.reps === c.reps && t.kg === c.kg, nx = nextOpen(w);
    var h = '<div class="whead">' + badge('lift', 'violet') + '<span class="k"><b>Strength</b><i><span id="wtime">' + mmss(el) + '</span> · exercise ' + (w.i + 1) + ' of ' + w.ex.length + '</i></span><button class="chip bad" data-act="fwend">End</button></div>' +
      (liveWanted() ? '<p class="livehr" id="whr" aria-live="polite">' + liveText(w) + '</p>' : '');
    h += '<div class="glass card"><div class="between"><h2 class="df-name" style="margin:0">' + esc(exName(x)) + '</h2></div>' +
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
    if (w.addOpen) h += '<div class="logsearch" style="margin-top:12px"><input id="sx-name" aria-label="Exercise name" autocomplete="off" placeholder="Exercise name"><button class="iconbtn sm" data-act="fsaddlive" aria-label="Add exercise">' + ic('plus') + '</button></div>';
    return h;
  }

  /* ----- 0.60 rest between sets (Ev, Dec 16: "the timer is so small", and it should be plain when the next set
     starts). After Set done the rest fills the screen with a big countdown; at 0:00 it turns into "Lift now" with the
     next set's numbers, a big Set done button and the time gone past the rest. On the phone the rest end is an alarm
     (Rest.java): it buzzes and chimes with the screen off, and the notification has +15 s, Skip rest and Set done. ----- */
  function setDesc(x, st) {
    if (!st) return '';
    return (st.kg !== undefined && x.mode !== 'bodyweight' ? toShow({ unit: 'kg' }, st.kg) + ' ' + LS.shownUnit('kg', S.units) + (x.mode === 'perHand' ? ' each hand' : '') + ' × ' : '') + st.reps + (st.kg !== undefined && x.mode !== 'bodyweight' ? '' : ' reps');
  }
  // The sets still to do, in the order they come: the rest of this exercise, then the others after it.
  function upcoming(w) {
    var out = [];
    for (var k = 0; k < w.ex.length; k++) {
      var j = (w.i + k) % w.ex.length, e = w.ex[j];
      for (var m = e.done.length; m < e.target.length; m++) out.push({ j: j, k: m, st: j === w.i && m === e.done.length ? e.cur : e.target[m] });
    }
    return out;
  }
  function upTitle(w, u) { var e = w.ex[u.j]; return u.j === w.i && w.ex[u.j].done.length ? 'Lift set ' + (u.k + 1) : 'Lift: ' + exName(e); }
  function upText(w, u) { var e = w.ex[u.j]; return exName(e) + ' · set ' + (u.k + 1) + ' of ' + e.target.length + ' · ' + setDesc(e, u.st); }
  function restSync(w) {
    if (!hasNative()) return;
    var r = w && !w.endAt && w.rest, up = r ? upcoming(w) : [];
    try {
      if (!r || !up.length) call('restSet', { end: 0 });
      else call('restSet', { end: r.at + r.len, len: r.len, nextTitle: upTitle(w, up[0]), next: upText(w, up[0]), thenTitle: up[1] ? upTitle(w, up[1]) : '', then: up[1] ? upText(w, up[1]) : '', chime: S.restChime !== false });
    } catch (e) { }
  }
  // A set is done (in Lumen or from the notification): log it, move on to the next exercise once this one is full,
  // and start the rest if there is anything left to lift.
  function doneSet(w, t) {
    var x = w.ex[w.i], o = { reps: x.cur.reps };
    if (x.mode !== 'bodyweight' && x.cur.kg !== undefined) o.kg = x.cur.kg;
    x.done.push(o); w.lastSet = t;
    if (x.done.length < x.target.length) { var tp = x.target[x.done.length - 1], nc = curSet(x); if (tp && o.kg !== undefined && o.kg !== tp.kg) nc.kg = o.kg; x.cur = nc; }
    else { var nx = nextOpen(w); if (nx >= 0) w.i = nx; }
    w.rest = upcoming(w).length ? { at: t, len: restSec() * 1000 } : null;
    w.restEdit = false;
    restSync(w);
  }
  // Taps on the notification's buttons while Lumen was behind the lock screen, in the order they came.
  function restActs(w) {
    if (!hasNative() || !w || w.kind !== 'strength' || w.endAt) return false;
    var l = null; try { l = call('restActs'); } catch (e) { l = null; }
    if (!l || !l.length) return false;
    l.forEach(function (a) {
      if (a.a === 'done') doneSet(w, a.t || Date.now());
      else if (a.a === 'skip') { w.rest = null; restSync(w); }
      else if (a.a === 'plus' && w.rest) { w.rest.len += 15000; restSync(w); }
    });
    save(); return true;
  }
  var RING_C = 2 * Math.PI * 108;
  function restView(w, now, el) {
    var r = w.rest, left = r.at + r.len - now, go = left <= 0, up = upcoming(w), u = up[0], x = w.ex[w.i], c = x.cur;
    if (!u) { w.rest = null; restSync(w); return viewWorkout(); }
    var h = '<div class="wrest' + (go ? ' go' : '') + '"><div class="whead"><span class="k"><b>' + esc(exName(x)) + '</b><i><span id="wtime">' + mmss(el) + '</span> · exercise ' + (w.i + 1) + ' of ' + w.ex.length + '</i></span><button class="chip bad" data-act="fwend">End</button></div>' +
      (liveWanted() ? '<p class="livehr" id="whr" aria-live="polite">' + liveText(w) + '</p>' : '');
    var setNo = 'Set ' + (u.k + 1) + ' of ' + x.target.length;
    if (!go) {
      var frac = Math.max(0, Math.min(1, left / r.len));
      h += '<div class="rkick">Rest</div><div class="rring"><svg viewBox="0 0 240 240" aria-hidden="true"><defs><linearGradient id="rgrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--sk-a1)"/><stop offset=".55" stop-color="var(--sk-a2)"/><stop offset="1" stop-color="var(--sk-a3)"/></linearGradient></defs>' +
        '<circle cx="120" cy="120" r="108" class="trk"/><circle id="wring" cx="120" cy="120" r="108" class="arc" stroke-dasharray="' + RING_C.toFixed(1) + '" stroke-dashoffset="' + (RING_C * (1 - frac)).toFixed(1) + '" transform="rotate(-90 120 120)"/></svg>' +
        '<div class="rnum"><b id="wrest" role="timer" aria-label="Rest left">' + mmss(left + 999) + '</b><button class="rof" data-act="fsrest" aria-label="Rest length ' + mmss(r.len) + '. Tap to change">left of ' + mmss(r.len) + '</button></div></div>' +
        '<div class="radj"><button class="chip" data-act="fqminus">−15 s</button><button class="chip" data-act="fqplus">+15 s</button></div>';
      h += '<div class="glass card rnext"><div class="kicker">Up next · ' + esc(u.j === w.i ? setNo : exName(x)) + '</div><div class="between"><b class="rset">' + esc(setDesc(x, c)) + '</b><button class="linkbtn" data-act="fqedit">' + (w.restEdit ? 'Done' : 'Change') + '</button></div>' +
        '<p class="small muted">' + esc(x.fresh && !x.done.length ? 'First time logging this exercise' : u.k < x.target.length && x.target[u.k] && x.target[u.k].reps === c.reps && x.target[u.k].kg === c.kg ? 'Same as last time' : 'Last time: ' + setsText({ sets: x.target, mode: x.mode })) + '</p>' +
        (w.restEdit ? steppers(x, c) : '') + '</div>';
      h += '<button class="btn ghost rskip" data-act="fqskip">Skip rest, I\'m lifting</button>';
    } else {
      h += '<div class="rgo"><div class="rkick">Rest is over</div><div class="rnow">Lift now</div><div class="rsub">' + esc(u.j === w.i ? setNo : exName(x)) + '</div>' +
        '<div class="rover"><i></i><span><b id="wover">+' + mmss(-left) + '</b> past your ' + mmss(r.len) + ' rest</span></div></div>';
      h += '<div class="rstrip">' + x.target.concat(x.done.slice(x.target.length)).map(function (t0, i) {
        var d = x.done[i], cur = i === x.done.length;
        return '<span class="' + (d ? 'done' : cur ? 'cur' : '') + '"><i>Set ' + (i + 1) + (d ? ' ✓' : cur ? ' · now' : '') + '</i><b>' + esc(d ? (d.kg !== undefined ? toShow({ unit: 'kg' }, d.kg) + ' × ' : '') + d.reps : setDesc(x, cur ? c : t0).replace(/ (lb|kg)( each hand)? × /, ' × ')) + '</b></span>';
      }).join('') + '</div>';
      h += '<div class="glass card rgocard">' + steppers(x, c) + '<button class="btn rdone" data-act="fsdone">' + ic('check') + 'Set ' + (u.k + 1) + ' done</button></div>';
      h += '<button class="linkbtn rall" data-act="fqskip">Show all exercises</button>';
    }
    var dn = x.done.length ? x.done : [];
    h += '<div class="rfoot2"><span>' + (dn.length && !go ? esc(dn.map(function (d, i) { return 'Set ' + (i + 1) + ' · ' + (d.kg !== undefined ? toShow({ unit: 'kg' }, d.kg) + ' × ' : '') + d.reps + ' ✓'; }).slice(-2).join('   ')) : '') + '</span>' +
      (hasNative() ? '<button class="chip' + (S.restChime !== false ? ' on' : '') + '" data-act="fqchime" aria-pressed="' + (S.restChime !== false) + '">' + (S.restChime !== false ? 'Chime on' : 'Chime off') + '</button>' : '') + '<button class="chip" data-act="fwhide">Log something else</button></div>';
    return h + '</div>';
  }
  function steppers(x, c) {
    return '<div class="stp2">' + (x.mode === 'bodyweight' ? '' : '<div class="stp"><button data-act="fskg" data-id="-" aria-label="Less weight">−</button><span><b>' + (c.kg !== undefined ? toShow({ unit: 'kg' }, c.kg) : '–') + '</b><i>' + esc(loadUnit(x)) + '</i></span><button data-act="fskg" data-id="+" aria-label="More weight">+</button></div>') +
      '<div class="stp"><button data-act="fsreps" data-id="-" aria-label="Fewer reps">−</button><span><b>' + c.reps + '</b><i>reps</i></span><button data-act="fsreps" data-id="+" aria-label="More reps">+</button></div></div>';
  }
  function hrLine(w) {
    var x = hrSummary(w.hr); if (!x) return '';
    var max = ZN.maxHr(S), z = max ? ZN.split(hrBands(w.hr), max) : null, zt = '';
    if (z) { var best = 1; for (var i = 2; i <= 5; i++) if (z[i] > z[best]) best = i; zt = ' · mostly zone ' + best; }
    return '<p class="small muted" style="text-align:center">Heart rate ' + x.avg + ' average, ' + x.max + ' max' + zt + '</p>';
  }
  function wTick() {
    var w = S.workout;
    if (!w) { clearInterval(wTimer); wTimer = null; return; }
    if (!w.endAt && now0() >= w.t0 && (!w.lastTake || Date.now() - w.lastTake >= 1000)) { w.lastTake = Date.now(); liveResume(); liveTake(w); var lh = document.getElementById('whr'); if (lh) lh.innerHTML = liveText(w); }
    var now = Date.now(), c = document.getElementById('wcount'), t = document.getElementById('wtime'), r = document.getElementById('wrest');
    if (c) { if (now >= w.t0) { haptic(); render(); } else c.textContent = Math.ceil((w.t0 - now) / 1000); return; }
    if (t) t.textContent = mmss(wElapsed(w, now));
    const target = w.goalMin && document.getElementById('walk-target');
    if (target) target.textContent = walkTarget(w,wElapsed(w,now));
    if (w.kind === 'strength' && !w.endAt && restActs(w)) { render(); return; }
    if (w.rest && !w.endAt && (r || document.getElementById('wover'))) {
      var left = w.rest.at + w.rest.len - now;
      if (left <= 0 && r) { render(); return; }
      if (r) { r.textContent = mmss(left + 999); var rg = document.getElementById('wring'); if (rg) rg.setAttribute('stroke-dashoffset', (RING_C * (1 - Math.max(0, Math.min(1, left / w.rest.len)))).toFixed(1)); }
      var ov = document.getElementById('wover'); if (ov) ov.textContent = '+' + mmss(-left);
    }
  }
  function now0() { return Date.now(); }
  // The rest between sets: counts down from the chosen length (90 s unless changed) and buzzes once when it is up.
  var RESTS = [60, 90, 120, 180];
  function restSec() { return RESTS.indexOf(S.restSec) >= 0 ? S.restSec : 90; }
  var EFFORT = { cardio: { easy: 3, mod: 6, hard: 9 }, strength: { easy: 6, mod: 8, hard: 9 } };
  function saveWorkout() {
    var w = S.workout, start = stampOf(w.t0), done = [], eff = w.effort ? EFFORT[w.kind][w.effort] : undefined;
    liveFinish(w);
    if (hrSummary(w.hr)) {
      if (!S.hrz || typeof S.hrz !== 'object' || Array.isArray(S.hrz)) S.hrz = {};
      S.hrz['lumen-' + w.t0] = { at: start, min: Math.max(1, Math.round(wElapsed(w, Date.now()) / 60000)), name: w.kind === 'strength' ? 'Strength' : w.activity, bins: hrBands(w.hr) };
    }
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
    const arriving = a === 'fopen' || a === 'fback' || a === 'ffopen';
    try {
      var w = S.workout, now = Date.now(), nt = document.getElementById('ci-note'), wn = document.getElementById('wf-note');
      if (nt && ci) ci.note = nt.value;
      if (wn && w) w.note = wn.value;
      if (a === 'fopen') { flowReset(); logType = logEdit = null; fsearch = null; voiceRes = null; flow = id; if (id === 'move' && w) wHide = false; }
      else if (a === 'fback' && igPending) igPending = null;
      else if (a === 'fback') { fsearch = voiceRes = null; if (rcp) { rcpRead(); if (rcp.form) rcp.form = null; else rcp = null; } else if (sPick) sPick = null; else if (sForm) sForm = null; else if (flow === 'cycle' && cy && cy.back && cy.back.length) cyBack(); else if (flow === 'glp' && gp && gp.page && GL.settings(S).dose) { gp = {}; flowAt = null; } else if (flow === 'glp' && glpFrom === 'cycle' && cycleOn()) { flowReset(); flow = 'cycle'; cy = { page: 'home', back: [] }; } else if (flow === 'care' && care && care.rot) care.rot = null; else if (flow === 'care' && care) { careRead(); careClose(); } else flowReset(); }
      else if (a === 'fmore') moreOpen = !moreOpen;
      else if (a === 'fwhen') flowWhen = !flowWhen;
      else if (a === 'fwhenok') { flowAt = readWhen(null); flowWhen = false; }
      else if (a === 'fwhennow') { flowAt = null; flowWhen = false; }
      else if (a==='ffedit') foodEdit=!foodEdit;
      else if (a==='ffstar') {
        const f=LS.items(S,'food').find(x=>x.id===id);
        if (f) { LS.saveItem(S,'food',{id,fav:!f.fav}); save(); }
      }
      else if (a === 'fflist') { foodEdit=false; foodList = id; fsearch = null; }
      else if (a === 'ffmeal') { foodMeal = id; keepInputs(); return true; }
      else if (/^fr[a-z]+$/.test(a)) return recipeAct(a, id);
      else if (a === 'ffopen') openSavedFood(id);
      else if (a === 'ffyest') {
        var ym = mealNow(), yat = flowStamp(), yes = yesterdayMeal(ym).map(function (e) { var f = LS.foodSnap(e); f.meal = ym; return LS.add(S, 'food', f, { at: yat }); });
        if (yes.length) { save(); rememberFood(yes); haptic(); }
      }
      else if (a === 'ffundo') {
        var batch;
        while ((batch = foodBatches.pop())) {
          var active = batch.filter(function (id) { var e = LS.find(S,id); return e && !e.del; });
          if (!active.length) continue;
          active.forEach(function (id) { LS.remove(S,id); });
          save(); break;
        }
      }
      else if (a === 'figpick') { igPick(); return true; }
      else if (a === 'figok') { if (igPending) igApply(); return true; }
      else if (a === 'figno') { igPending = null; }
      else if (a === 'fsupp' || a === 'fsuppdrop' || a === 'fsuppall' || a === 'fsuppskip') {
        var at = flowStamp(), st = suppState(LS.dayOf(S, at)), sup = LS.items(S, 'supplement');
        if (a === 'fsuppall') {
          var got = [];
          suppActive().forEach(function (x) { if (suppSlots(x).indexOf(id) >= 0 && !st[x.id + '|' + id]) got.push(LS.add(S, 'supplement', suppEntry(x, id), { at: at })); });
          save(); haptic(); render();
          if (got.length) toastUndo(got.length + ' taken', function () { got.forEach(function (e) { LS.remove(S, e.id); }); save(); render(); toast('Taken back'); });
          return true;
        }
        var pp = String(id).split('|'), it = sup.filter(function (x) { return x.id === pp[0]; })[0], sl = it && (suppSlots(it).length > 1 ? pp[1] : suppSlots(it)[0]);
        if (!it) return true;
        if (a === 'fsuppdrop') { LS.dropItem(S, 'supplement', it.id); save(); }
        else {
          var was = st[it.id + '|' + sl];
          if (was) LS.remove(S, was.id);
          else LS.add(S, 'supplement', suppEntry(it, sl, a === 'fsuppskip' ? { skipped: true } : null), { at: at });
          save();
        }
      }
      else if (a === 'fpresume') { LS.saveItem(S, 'supplement', { id: id, paused: false }); save(); toast('Back on your list'); }
      else if (/^fb/.test(a)) return bathAct(a, id);
      else if (/^fx/.test(a)) return sexAct(a, id);
      else if (/^fy/.test(a)) return cycAct(a, id);
      else if (/^fg/.test(a)) return glpAct(a, id);
      else if (/^fk/.test(a)) return careAct(a, id);
      else if (a === 'fsuppedit') suppEdit = !suppEdit;
      else if (/^fp/.test(a)) {
        suppFormRead();
        if (a === 'fpnew') sForm = { med: false, tod: 'morning', doses: ['morning'], unit: '', took: false, at: suppAtDefault('morning') };
        else if (a === 'fpedit') { var pe = LS.items(S, 'supplement').filter(function (x) { return x.id === id; })[0]; if (pe) sForm = { id: pe.id, name0: pe.name, name: pe.name, dose: pe.dose, unit: pe.unit, tod: suppSlots(pe)[0], doses: suppSlots(pe).slice(), med: !!pe.med, remind: !!pe.remind, stock: pe.stock === undefined ? '' : suppStock(pe).left, stock0: pe.stock === undefined ? undefined : suppStock(pe).left,
          ingsText: IG.toLines(pe.ings, pe.serving || 1), serving: pe.serving || '', doc: pe.doc || '' }; }
        else if (a === 'fpmed') sForm.med = id === '1';
        else if (a === 'fpremind') sForm.remind = !sForm.remind;
        else if (a === 'fppause') { LS.saveItem(S, 'supplement', { id: sForm.id, paused: true }); save(); toast(sForm.name0 + ' paused. Resume it at the bottom of the list.'); sForm = null; }
        else if (a === 'fptod') {
          // Any time stands alone; the other times can be combined, one dose each, kept in the day's order.
          var ds = sForm.doses.filter(function (k) { return k !== 'anytime'; }), on = ds.indexOf(id) >= 0;
          if (id === 'anytime' || !sForm.todSet && ds.length <= 1) ds = [id];
          else if (on && ds.length > 1) ds.splice(ds.indexOf(id), 1);
          else if (!on) ds.push(id);
          sForm.todSet = true;
          sForm.doses = TOD.map(function (t) { return t[0]; }).filter(function (k) { return ds.indexOf(k) >= 0; });
          sForm.tod = sForm.doses[0];
          if (!sForm.atSet) sForm.at = suppAtDefault(sForm.tod);
        }
        else if (a === 'fptook') { sForm.took = id === '1'; }
        else if (a === 'fpcancel') sForm = null;
        else if (a === 'fpdel') { LS.dropItem(S, 'supplement', sForm.id); save(); toast(sForm.name0 + ' removed from your list'); sForm = null; }
        else if (a === 'fpsave') { suppFormSave(id === 'more'); return true; }
        else if (a === 'fpat') { flowAt = id; flowWhen = false; }
        else return false;
      }
      else if (a === 'fcisore') ci.sore = ci.sore === +id ? undefined : +id;
      else if (a === 'fcinote') ci.noteOpen = !ci.noteOpen;
      else if (a === 'fcisave') {
        if (!hasFeeling(ci) && ci.sore === undefined && !String(ci.note || '').trim()) { toast('Add a rating, a word or a note first'); return true; }
        var issue; CHECKIN.off.forEach(function (o) { if (o[1] && has(ci.tags, o[0]) && (!issue || o[1] === 'injury' || o[1] === 'illness' && issue === 'pain')) issue = o[1]; });
        var me = LS.add(S, 'mood', { score: ci.mood, energy: ci.energy, stress: ci.stress, sore: ci.sore, tags: ci.tags, issue: issue, note: ci.note }, { at: flowStamp() });
        flowReset(); save(); haptic(); render();
        toastUndo(loggedText(me), function () { LS.remove(S, me.id); save(); render(); toast('Taken back'); });
        return true;
      }
      else if (['fmedit','fmfirst','fmremove','fmminutes','fmfavorite','fmadd','fmcustom'].includes(a)) changeFavorite(a,id);
      else if (a === 'fmnow' || a === 'fmpast') { mvPast=a==='fmpast'; moveEdit=moveCustom=mvOther=false; }
      else if (a === 'fmstart') startCardio(id);
      else if (a === 'fmother') { mvOther = !mvOther; mvPast = false; }
      else if (a === 'fmgo') startCardio(val('mv-name'));
      else if (a === 'fstr') sPick = { known: knownExercises(), sel: [] };
      else if (a === 'fsstart') { var sd = sPick && sPick.days && sPick.days[+id]; if (sd) startStrength(sd.list); }
      else if (a === 'fsx') { var si = sPick.sel.indexOf(+id); if (si >= 0) sPick.sel.splice(si, 1); else sPick.sel.push(+id); }
      else if (a === 'fsadd') { var nm = val('sx-name'); if (!nm) { toast('Type the exercise name first'); return true; } sPick.known.push({ exercise: cap(nm).slice(0, 80), mode: 'total' }); sPick.sel.push(sPick.known.length - 1); }
      else if (a === 'fsgo') startStrength(sPick.sel.map(function (i) { return sPick.known[i]; }));
      else if (a === 'fsequip') { S.wEquip = id === 'bodyweight' ? 'bodyweight' : 'weights'; save(); }
      else if (a === 'fsprog') { var pg = MV.PROGRAMS[wEquip()][id]; if (pg) startStrength(pg.map(function (x) { return { exercise: x.exercise, variant: '', mode: x.mode, reps: x.reps, sets: x.sets }; })); }
      // Routines: a named list of exercises in order. Starting one fills each set from last time, like any session.
      else if (a === 'fstpl') { var tp0 = (S.wTemplates || []).filter(function (t) { return t.id === id; })[0]; if (tp0) startStrength(tp0.list.map(function (x) { return { exercise: x.exercise, variant: x.variant, mode: x.mode }; })); }
      else if (a === 'fstsave') {
        var tn = String(val('st-name') || '').trim().slice(0, 40); if (!tn) { toast('Name the routine first'); return true; }
        S.wTemplates = (S.wTemplates || []).filter(function (t) { return t.name.toLowerCase() !== tn.toLowerCase(); });
        S.wTemplates.push({ id: 'r' + Date.now().toString(36), name: tn, list: sPick.sel.map(function (i) { var k = sPick.known[i]; return { exercise: k.exercise, variant: k.variant || '', mode: k.mode || 'total' }; }) });
        save(); toast(tn + ' saved. It is at the top next time.');
      }
      else if (a === 'fstpldel') { ask('Remove this routine?', 'Past workouts stay.', 'Remove', function () { S.wTemplates = (S.wTemplates || []).filter(function (t) { return t.id !== id; }); save(); render(); }, true); return true; }
      else if (a === 'fwshow') { wHide = false; flowReset(); logType = logEdit = null; }
      else if (a === 'fwhide') { wHide = true; save(); }
      else if (!w) return false;
      else if (a === 'fwcancel' || a === 'fwdrop') {
        var wDrop = function () { liveFinish(null); S.workout = null; save(); };
        if (a === 'fwdrop') { ask('Discard this workout?', 'Nothing from it is saved.', 'Discard', function () { wDrop(); render(true); }, true); return true; }
        wDrop();
      }
      else if (a === 'fwpause') { w.pauseAt = now; save(); if (hasNative()) try { call('livePause', { paused: true, t0: now - wElapsed(w, now) }); } catch (e) { } }
      else if (a === 'fwgo') { wStop(w, 'pauseAt', now); w.pauseAt = null; save(); if (hasNative()) try { call('livePause', { paused: false, t0: now - wElapsed(w, now) }); } catch (e) { } }
      else if (a === 'fwend') { wStop(w, 'endAt', now); w.rest = null; restSync(w); liveTake(w); save(); if (hasNative()) try { call('livePause', { paused: true, t0: w.t0 }); } catch (e) { } }
      else if (a === 'fwresume') { w.paused = (w.paused || 0) + now - w.endAt; w.endAt = null; w.retype = false; save(); }
      else if (a === 'fweffort') { w.effort = w.effort === id ? undefined : id; save(); keepInputs(); return true; }
      else if (a === 'fwnote') { w.noteOpen = !w.noteOpen; save(); keepInputs(); return true; }
      else if (a === 'fwretype') { w.retype = !w.retype; keepInputs(); return true; }
      else if (a === 'fwtype') { w.activity = id; w.retype = false; save(); keepInputs(); return true; }
      else if (a === 'fwsave') { saveWorkout(); return true; }
      else if (w.kind !== 'strength') return false;
      else {
        var x = w.ex[w.i];
        if (a === 'fskg') { var st = kgStep(x), kg = (x.cur.kg || 0) + (id === '+' ? st : -st); x.cur.kg = kg > 0.01 ? Math.round(kg * 1000) / 1000 : undefined; }
        else if (a === 'fsreps') x.cur.reps = Math.max(1, Math.min(200, x.cur.reps + (id === '+' ? 1 : -1)));
        else if (a === 'fsdone') doneSet(w, now);
        else if (a === 'fsundo') { x.done.splice(+id, 1); }
        else if (a === 'fsrest') { S.restSec = RESTS[(RESTS.indexOf(restSec()) + 1) % RESTS.length]; if (w.rest) { w.rest.len = S.restSec * 1000; restSync(w); } toast('Rest ' + mmss(S.restSec * 1000) + ' between sets'); }
        else if (a === 'fqplus' || a === 'fqminus') { if (w.rest) { w.rest.len = Math.max(15000, w.rest.len + (a === 'fqplus' ? 15000 : -15000)); restSync(w); } }
        else if (a === 'fqskip') { w.rest = null; restSync(w); }
        else if (a === 'fqedit') w.restEdit = !w.restEdit;
        else if (a === 'fqchime') { S.restChime = S.restChime === false; restSync(w); }
        else if (a === 'fsnext') { var nx = nextOpen(w); if (nx >= 0) w.i = nx; }
        else if (a === 'fsjump') { if (w.ex[+id]) w.i = +id; }
        else if (a === 'fsmode') x.mode = x.mode === 'perHand' ? 'total' : 'perHand';
        else if (a === 'fsaddopen') w.addOpen = !w.addOpen;
        else if (a === 'fsaddlive') { var en = val('sx-name'); if (!en) { toast('Type the exercise name first'); return true; } w.ex.push(planFor({ exercise: cap(en).slice(0, 80) })); w.addOpen = false; if (x.done.length >= x.target.length || !x.done.length && w.ex.length === 2 && false) w.i = w.ex.length - 1; }
        else return false;
        save();
      }
    } catch (err) { toast(err.message); return true; }
    haptic(); render(arriving); return true;
  }
  L._wShift = function (ms) { if (S.workout) S.workout.t0 -= ms; };
  L._restShift = function (ms) { if (S.workout && S.workout.rest) { S.workout.rest.at -= ms; render(); } };
  L._wTick = function () { if (S.workout) wTick(); };

  /* ---------- habits and to-dos (tab "Habits") ---------- */
  var habDay = null, habToday = null, habEdit = null, todoEdit = null, todoList = '', listsOpen = false;
  var WDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function hm2(min) { return (min < 600 ? '0' : '') + Math.floor(min / 60) + ':' + (min % 60 < 10 ? '0' : '') + (min % 60); }
  // Times typed by hand: 08:00, 20:30, 8pm, 5:30 pm, 7 am. A bare number with no colon and no am/pm is not a time.
  function parseTimes(s) {
    var out = [], re = /(\d{1,2})(?::(\d\d))?\s*(?:([ap])\.?\s*m\.?)?/gi, m;
    while ((m = re.exec(String(s || '')))) {
      var h = +m[1], mi = m[2] ? +m[2] : 0, ap = m[3] ? m[3].toLowerCase() : '';
      if (!m[2] && !ap) continue;
      if (ap) { if (h < 1 || h > 12) continue; h = h % 12 + (ap === 'p' ? 12 : 0); }
      if (h < 24 && mi < 60 && out.indexOf(h * 60 + mi) < 0) out.push(h * 60 + mi);
    }
    return out;
  }
  function dayChips(prefix, mask) { return '<div class="chips">' + WDAYS.map(function (w, i) { return '<button class="chip' + (mask & (1 << i) ? ' on' : '') + '" data-act="hwday" data-id="' + prefix + i + '">' + w + '</button>'; }).join('') + '</div>'; }
  function sel(id, opts, cur) { return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function fld(label, inner) { return '<label class="field"><span>' + label + '</span>' + inner + '</label>'; }
  function inp(id, v, extra) { return '<input id="' + id + '" autocomplete="off" value="' + esc(v === undefined || v === null ? '' : v) + '"' + (extra || '') + '>'; }

  /* The Habits tab has two halves, Habits and To-dos, and one floating action on both: "Pick one", the dice.
     A habit or a to-do opens on its own page; the long forms are behind the pencil there. */
  var habSeg = null, habOpen = null, todoOpen = null, dice = null, hTimer = null, todoLater = false, archOpen = false, press = null;
  // After a long press opens a row's menu, the tap that ends the press must not also open or tick the row.
  function pressGuard() { if (!press) return false; var fresh = Date.now() - press.t < 700; press = null; return fresh; }
  function pressMenu(kind, x) {
    if (!press || press.kind !== kind || press.id !== x.id) return '';
    var id = esc(x.id), b = [];
    b.push('<button class="chip" data-act="' + kind + 'edit" data-id="' + id + '">' + ic('pen') + 'Edit</button>');
    if (kind === 't' && !x.done && !x.quest) b.push('<button class="chip" data-act="ttomorrow" data-id="' + id + '">' + ic('moon') + 'Tomorrow</button>');
    if (kind === 'h' && !x.avoid) b.push('<button class="chip" data-act="hpskip" data-id="' + id + '">' + ((x.skips || []).indexOf(habDay || HB.today(S)) >= 0 ? 'Unskip' : 'Skip today') + '</button>');
    b.push('<button class="chip bad" data-act="' + kind + 'delete" data-id="' + id + '">' + ic('trash') + 'Delete</button>');
    return '<div class="chips emenu pmenu" role="menu">' + b.join('') + '</div>';
  }
  function countsToday(x) { return !x.h.avoid && x.scheduled && !x.excused && !(x.week !== null && x.week >= 1 && !x.value); }
  function num1(v) { return String(Math.round(v * 10) / 10); }
  function pring(frac, cls) {
    var r = 13, C = 2 * Math.PI * r;
    return '<svg class="pring' + (cls ? ' ' + cls : '') + '" viewBox="0 0 30 30" aria-hidden="true"><circle class="trk" cx="15" cy="15" r="13"/><circle class="arc" cx="15" cy="15" r="13" stroke-dasharray="' + C.toFixed(1) +
      '" stroke-dashoffset="' + (C * (1 - Math.max(0, Math.min(1, frac)))).toFixed(1) + '" transform="rotate(-90 15 15)"/></svg>';
  }
  function flame(n, unit) { return '<span class="flame">' + ic('flame') + n + (unit || '') + '</span>'; }
  function tag(t, cls, icon) { return '<span class="tag' + (cls ? ' ' + cls : '') + '">' + (icon ? ic(icon) : '') + esc(t) + '</span>'; }
  function schedWords(H) {
    if (H.avoid) return H.limit ? 'Up to ' + H.limit + ' a day is fine' : 'Every day';
    if (H.sched === 'days') { var on = WDAYS.filter(function (w, i) { return H.days & (1 << i); }); return on.length === 7 ? 'Every day' : on.join(', '); }
    if (H.sched === 'perWeek') return H.perWeek + (H.perWeek === 1 ? ' day' : ' days') + ' a week';
    if (H.sched === 'weekTotal') return num1(H.goal) + ' ' + (H.unit || '') + ' a week';
    return 'Every day';
  }
  function goalWords(x) {
    var H = x.h;
    if (H.kind === 'check') return x.target > 1 ? x.value + ' of ' + x.target : '';
    return '<b>' + num1(x.value) + '</b> of ' + num1(H.goal) + ' ' + esc(H.unit || '') + (H.sched === 'weekTotal' ? ' today counts toward the week' : '');
  }
  function timerOn(id) { return S.htimer && S.htimer.id === id ? S.htimer : null; }
  function timerStop() {
    var t = S.htimer; if (!t) return 0;
    delete S.htimer;
    if (!HB.findItem(S, 'habit', t.id)) return 0;
    var mins = Math.min(720, Math.round((Date.now() - t.t0) / 6000) / 10);
    if (mins > 0) HB.setValue(S, t.id, t.day, (HB.values(S, t.id)[t.day] || 0) + mins);
    return mins;
  }
  function hTick() {
    var el = document.getElementById('htime'), dt = document.getElementById('dtime'), now = Date.now();
    if (!S.htimer && !(dice && dice.t0) && !tagRuns().length) { clearInterval(hTimer); hTimer = null; return; }
    if (el && S.htimer) el.textContent = mmss(now - S.htimer.t0);
    if (dt && dice && dice.t0) dt.textContent = mmss(now - dice.t0);
    [].forEach.call(document.querySelectorAll('[data-since]'), function (x) { x.textContent = minText(sinceMin(x.getAttribute('data-since'))); });
  }
  function habitRow(x, d) {
    var H = x.h, id = esc(H.id), sub = [], right = '', lead, run = timerOn(H.id), dim = !H.avoid && (!x.scheduled || x.skipped || (x.excused && !x.value));
    var done = x.done && (x.value > 0 || H.avoid);
    if (H.avoid) {
      lead = '<span class="tick avoid ' + (x.done ? 'ok' : 'bad') + '">' + ic('ban') + '</span>';
      sub.push(x.value ? x.value + (x.value === 1 ? ' slip' : ' slips') + ' today' : x.streak > 0 ? x.streak + (x.streak === 1 ? ' day' : ' days') + ' clean' : 'Clean today');
      right = '<button class="chip sm" data-act="htap" data-id="' + id + '">I slipped</button>';
    } else {
      var multi = H.kind !== 'check' || x.target > 1, frac = H.sched === 'weekTotal' ? x.week : x.target ? x.value / x.target : 0;
      lead = '<button class="tick' + (done ? ' done' : '') + (multi && !done ? ' ring' : '') + '" data-act="htap" data-id="' + id + '" aria-label="' + esc((done ? 'Done: ' : 'Tick ') + H.name) + '">' +
        (done ? ic('check') : multi ? pring(frac, H.kind === 'timer' ? 'peri' : '') : '') + '</button>';
      if (x.skipped) sub.push('Skipped');
      else if (!x.scheduled) sub.push('Rest day');
      else if (H.auto && (H.nodata || []).indexOf(d) >= 0) sub.push('No data, not counted');
      else if (x.excused && !x.value) sub.push(HB.gentle(S, d) && !H.essential ? 'Resting, gentle day' : 'Day off');
      else if (H.auto) sub.push(esc(AH.describe(H.auto)) + (done ? '' : ' · checks itself'));
      else if (goalWords(x)) sub.push(goalWords(x));
      if (x.week !== null) sub.push(H.sched === 'weekTotal' ? Math.round(x.week * 100) + '% of the week' : Math.round(x.week * H.perWeek) + ' of ' + H.perWeek + ' this week');
      else if (!sub.length) sub.push(esc(schedWords(H)));
      if (run) sub.push('<span class="aq" id="htime">' + mmss(Date.now() - run.t0) + '</span>');
      else if (x.streak > 1) sub.push(flame(x.streak, x.week !== null ? ' wk' : ''));
      if (H.kind === 'timer') right = '<button class="addb' + (run ? ' done' : '') + '" data-act="htimer" data-id="' + id + '" aria-label="' + (run ? 'Stop the timer' : 'Start a timer') + '">' + ic(run ? 'stop' : 'play') + '</button>';
      else if (H.kind === 'amount' && !done) right = '<button class="addb" data-act="htap" data-id="' + id + '" aria-label="Add ' + esc(num1(H.step || 1) + ' ' + (H.unit || '')) + '">' + ic('plus') + '</button>';
      else if (x.week !== null && x.week >= 1) right = tag('Week done', 'ok');
    }
    return '<div class="hrow' + (dim ? ' dimmed' : '') + '" data-press="hpmore" data-id="' + id + '">' + lead + '<button class="k" data-act="hopen" data-id="' + id + '"><b' + (done && !H.avoid ? ' class="struck"' : '') + '>' + esc((H.emoji ? H.emoji + ' ' : '') + H.name) + '</b><i>' + sub.join('<s></s>') + '</i></button>' + right + '</div>' + pressMenu('h', H);
  }
  function habitsHalf(d, td, list) {
    var open = list.filter(countsToday), n = open.length, dn = open.filter(function (x) { return x.done; }).length, h = '';
    var top = null; list.forEach(function (x) { if (!x.h.avoid && x.week === null && x.streak > 1 && (!top || x.streak > top.streak)) top = x; });
    var wk = HB.weekOf(d, HB.settings(S).weekStart);
    var bars = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
      var day = HB.addDays(wk, i), pct = day > td ? null : habitPct0(day), wd = WD[new Date(day + 'T12:00:00Z').getUTCDay()];
      return '<button class="wkd' + (day === d ? ' on' : '') + '" data-act="hday" data-id="' + day + '"' + (day > td ? ' disabled' : '') + ' aria-label="' + wd + (pct === null ? '' : ', ' + Math.round(pct) + ' percent done') + '"><span><i style="height:' + (pct === null ? 0 : Math.max(pct ? 12 : 0, pct)) + '%"' + (pct === 100 ? ' class="full"' : '') + '></i></span><b>' + wd[0] + '</b></button>';
    }).join('');
    var soft = HB.gentle(S, d), dayW = d === td ? 'today' : 'this day';
    if (list.length) h+='<details class="more"><summary>Week and gentle day</summary>';
    h += '<div class="glass card hsum"><div class="k"><b>' + (n ? dn + ' of ' + n + ' done' : list.length ? 'Nothing scheduled' : 'No habits yet') + '</b><i>' +
      (n && dn === n ? (soft ? 'That\'s enough for a gentle day.' : 'All done. Nice.') : n ? (n - dn) + ' left' + (d === td ? ' today' : '') : soft && list.length ? 'A gentle day. Everything else can rest.' : list.length ? 'A rest day for every habit' : 'Add one below, or bring yours over in Settings') + '</i>' +
      (top ? '<span class="tag rose">' + ic('flame') + top.streak + '-day streak</span>' : '') +
      // A gentle day (sick, traveling, worn out): only Essential habits count and no streak breaks.
      (list.length ? '<button class="linkbtn hgentle' + (soft ? ' on' : '') + '" data-act="hgentle" aria-pressed="' + soft + '">' + ic('moon') + (soft ? 'Gentle day · Undo' : 'Make ' + dayW + ' a gentle day') + '</button>' : '') +
      '</div><div class="wk">' + bars + '</div></div>';
    if (list.length) h+='</details>';
    const completed=open.filter(x=>x.done && !timerOn(x.h.id));
    const focus=d===td && open.find(x=>!x.done && !x.skipped && !x.h.auto && x.h.kind==='check' && x.target===1);
    h+=completionMeter(dn,n,'done');
    // The count for one part of the day covers all of its habits, so the parts add up to the total above: it
    // includes the habit shown as Up next and the ones already under Completed.
    const partCount=tod=>{ const c=list.filter(x=>!x.h.avoid && (x.h.tod || 'anytime')===tod && countsToday(x)); return c.length ? c.filter(x=>x.done).length+' of '+c.length : ''; };
    if (focus) {
      const id=esc(focus.h.id);
      h+='<section class="glass card dawn-hero sk-up"><div class="kicker">Up next</div>'+
        '<button class="focus-name" data-act="hopen" data-id="'+id+'">'+esc(focus.h.name)+'</button>'+
        '<p class="muted">'+esc(cap(focus.h.tod || 'anytime'))+(list.some(x=>x!==focus && !completed.includes(x) && !x.h.avoid && (x.h.tod || 'anytime')===(focus.h.tod || 'anytime')) ? '' : ' · '+partCount(focus.h.tod || 'anytime'))+'</p><button class="btn" data-act="htap" data-id="'+id+'">'+ic('check')+'Mark Done</button></section>';
    }
    var groups = [['morning', 'Morning'], ['anytime', 'Anytime'], ['afternoon', 'Afternoon'], ['evening', 'Evening']];
    groups.forEach(function (g) {
      var rows = list.filter(function (x) { return x!==focus && !completed.includes(x) && !x.h.avoid && (x.h.tod || 'anytime') === g[0]; });
      if (!rows.length) return;
      h += '<div class="hsec"><span class="kicker">' + g[1] + '</span><span>' + partCount(g[0]) + '</span></div><div class="glass card hlist">' + rows.map(function (x) { return habitRow(x, d); }).join('') + '</div>';
    });
    if (completed.length) h+='<details class="more glass card" id="done-habits"'+(document.getElementById('done-habits')?.open?' open':'')+'><summary>Completed · '+completed.length+'</summary>'+completed.map(x=>habitRow(x,d)).join('')+'</details>';
    var av = list.filter(function (x) { return x.h.avoid; });
    if (av.length) h += '<div class="hsec"><span class="kicker">Staying away from</span><span>' + av.filter(function (x) { return x.done; }).length + ' of ' + av.length + '</span></div><div class="glass card hlist">' + av.map(function (x) { return habitRow(x, d); }).join('') + '</div>';
    h += '<div class="sk-pair"><button class="btn ghost" data-act="hnew">' + ic('plus') + 'New Habit</button><button class="fab" data-act="hdice" aria-label="Pick one for me">' + ic('dice') + 'Pick One</button></div>';
    // Archived habits keep their history and can come back with one tap.
    var arch = LS.items(S, 'habit').filter(function (x) { return x.archived; });
    if (arch.length) h += '<details class="more harch"' + (archOpen ? ' open' : '') + '><summary>Archived · ' + arch.length + '</summary><div class="glass card hlist">' + arch.map(function (x) {
      return '<div class="hrow"><button class="k" data-act="hopen" data-id="' + esc(x.id) + '"><b>' + esc((x.emoji ? x.emoji + ' ' : '') + x.name) + '</b><i>History kept</i></button><button class="chip sm aq" data-act="hunarch" data-id="' + esc(x.id) + '">Bring back</button></div>';
    }).join('') + '</div></details>';
    return h;
  }
  function repeatWords(t) {
    var n = t.every || 1;
    switch (t.repeat) {
      case 'days': return n === 1 ? 'Daily' : 'Every ' + n + ' days';
      case 'weeks': return n === 1 ? 'Weekly' : 'Every ' + n + ' weeks';
      case 'months': return n === 1 ? 'Monthly' : 'Every ' + n + ' months';
      case 'years': return n === 1 ? 'Yearly' : 'Every ' + n + ' years';
      case 'weekdays': return 'Some weekdays';
      case 'monthDays': return 'Monthly';
      case 'quarter': return 'Each quarter';
      case 'year': return 'Each year';
      default: return '';
    }
  }
  function todoRow(t, sec, d) {
    var id = esc(t.id), bits = [], right = '', subs = t.subtasks || [], nd = subs.filter(function (s) { return s.done; }).length;
    if (sec === 'overdue') bits.push('<span class="bad">Was due ' + esc(nice(t.due, true)) + '</span>');
    else if (sec === 'upcoming') bits.push(esc(nice(t.due, true)));
    else if (sec === 'later') bits.push('Back ' + esc(whenLabel(t.snooze)));
    if (t.time >= 0 && sec !== 'later') bits.push(clock(hm2(t.time)));
    if (t.quest) bits.push('<span class="vio">' + ic('spark') + 'Side quest</span>' + (t.lastDone === d && t.todayCount ? '<s></s>' + t.todayCount + (t.todayCount === 1 ? ' time' : ' times') + ' today' : ''));
    if (!todoList && t.list) { var L = HB.findItem(S, 'list', t.list); if (L) bits.push(esc(L.name)); }
    if (t.repeat && t.repeat !== 'none') bits.push('<span class="rep">' + ic('repeat') + esc(repeatWords(t).toLowerCase()) + '</span>');
    if (subs.length) bits.push(nd + ' of ' + subs.length + ' steps');
    if (sec === 'overdue') right = '<button class="chip sm" data-act="tlater" data-id="' + id + '">' + ic('moon') + 'Later</button>';
    else if (sec === 'later') right = '<button class="chip sm aq" data-act="tunsnz" data-id="' + id + '">Bring back</button>';
    else if (t.quest && t.lastDone === d && t.todayCount) right = '<button class="chip sm vio" data-act="tundo" data-id="' + id + '" aria-label="Take one back">×' + t.todayCount + ' ' + ic('undo') + '</button>';
    else if (subs.length && !t.done) right = pring(nd / subs.length);
    return '<div class="hrow" data-press="tpmore" data-id="' + id + '">' + (sec === 'later' ? '<span class="tick sq off">' + ic('moon') + '</span>' : '<button class="tick sq' + (t.done ? ' done' : '') + '" data-act="tdone" data-id="' + id + '" aria-label="' + esc((t.done ? 'Undo ' : 'Done: ') + t.name) + '">' + (t.done ? ic('check') : '') + '</button>') +
      '<button class="k" data-act="topen" data-id="' + id + '"><b' + (t.done ? ' class="struck"' : '') + '>' + (t.flagged ? '<span class="bad flagi">' + ic('flag') + '</span>' : '') + esc(t.name) + '</b>' + (bits.length ? '<i>' + bits.join('<s></s>') + '</i>' : '') + '</button>' + right + '</div>' + pressMenu('t', t);
  }
  function snoozed() { var now = LS.localStamp(new Date()); return LS.items(S, 'todo').filter(function (t) { return !t.done && t.snooze && t.snooze > now; }); }
  function todosHalf(d, T) {
    var lists = LS.items(S, 'list'), h = '', any = false;
    function inList(t) { return !todoList || (t.list || '') === todoList; }
    if (lists.length) h += '<div class="chips mchips"><button class="chip' + (!todoList ? ' on' : '') + '" data-act="tlist" data-id="">All</button>' + lists.map(function (l) { return '<button class="chip' + (todoList === l.id ? ' on' : '') + '" data-act="tlist" data-id="' + esc(l.id) + '">' + esc(l.name) + '</button>'; }).join('') + '</div>';
    h += '<div class="logsearch tadd"><input id="tquick" autocomplete="off" enterkeyhint="done" placeholder="Add a to-do, like “Call Sam fri 5pm”" aria-label="Add a to-do"><button class="addb" data-act="tquick" aria-label="Add">' + ic('plus') + '</button></div>';
    [['overdue', 'Late', ''], ['today', 'Today', ''], ['upcoming', 'Coming up', 'next two weeks'], ['anytime', 'Anytime', 'never late'], ['done', 'Done', '']].forEach(function (sec) {
      var items = T[sec[0]].filter(inList);
      if (sec[0] === 'upcoming') items = items.filter(function (t) { return t.due <= HB.addDays(d, 14); });
      if (!items.length) return;
      any = true;
      h += '<div class="hsec"><span class="kicker' + (sec[0] === 'overdue' ? ' bad' : '') + '">' + sec[1] + '</span><span>' + (sec[2] || items.length) + '</span></div><div class="glass card hlist' + (sec[0] === 'overdue' ? ' late' : '') + '">' + items.map(function (t) { return todoRow(t, sec[0], d); }).join('') + '</div>';
    });
    // Later holds what is hidden for now and what is due more than two weeks out, so nothing with a date ever drops off the tab.
    var sn = snoozed().filter(inList), snIds = sn.map(function (t) { return t.id; });
    var far = T.upcoming.filter(inList).filter(function (t) { return t.due > HB.addDays(d, 14) && snIds.indexOf(t.id) < 0; });
    if (sn.length + far.length) {
      any = true;
      h += '<button class="hsec asbtn" data-act="tlatershow"><span class="kicker">Later</span><span>' + (sn.length + far.length) + (far.length ? ' further out' : ' hidden for now') + ' · ' + (todoLater ? 'Hide' : 'Show') + '</span></button>';
      if (todoLater) h += '<div class="glass card hlist">' + sn.map(function (t) { return todoRow(t, 'later', d); }).join('') + far.map(function (t) { return todoRow(t, 'upcoming', d); }).join('') + '</div>';
    }
    if (!any) h += '<div class="glass card"><p class="muted small">' + (todoList ? 'Nothing on this list.' : 'No to-dos yet. Type one above and tap the plus.') + '</p></div>';
    h += '<div class="row2"><button class="btn ghost" data-act="tnew">' + ic('plus') + 'To-do with details</button></div>';
    var allTodos = LS.items(S, 'todo');
    h += '<details class="more lists"' + (listsOpen ? ' open' : '') + '><summary>Lists</summary>' + (lists.length ? '<div class="glass card hlist">' + lists.map(function (l) {
      var n = allTodos.filter(function (t) { return t.list === l.id; }).length;
      return '<div class="hrow"><span class="k"><b>' + esc(l.name) + '</b><i>' + (l.type === 'checklist' ? 'Checklist' : 'List') + ' · ' + n + (n === 1 ? ' to-do' : ' to-dos') + '</i></span><button class="iconbtn sm" data-act="tlistdel" data-id="' + esc(l.id) + '" aria-label="Delete list ' + esc(l.name) + '">' + ic('trash') + '</button></div>';
    }).join('') + '</div>' : '') + fld('New list', inp('tnewlist', '')) + '<div class="row2"><button class="btn ghost" data-act="tnewlist">Add list</button><button class="btn ghost" data-act="tnewcheck">Add checklist</button></div><p class="small muted" style="margin-top:10px">A checklist keeps ticked items until you untick them, like a shopping list.</p></details>';
    return h;
  }
  function viewHabits() {
    // The tab follows the calendar: left open past the start of a new day, it moves to that day.
    var td = HB.today(S);
    if (habToday !== td) { habToday = td; habDay = td; }
    var d = habDay || (habDay = td);
    if (d > td) d = habDay = td;
    if (habEdit === 'new') return habitForm();
    if (todoEdit === 'new') return todoForm();
    // 0.50: one tap opens an item's page, and everything, editing included, is done there. Changes save as they're made.
    if (habOpen && HB.findItem(S, 'habit', habOpen)) { habEdit = habOpen; return habitPage(d, td); }
    if (todoOpen && HB.findItem(S, 'todo', todoOpen)) return todoPage(d);
    habOpen = todoOpen = null;
    var t = new Date(d + 'T12:00:00Z'), list = HB.habitsFor(S, d), T = HB.todosFor(S, d);
    var open = list.filter(countsToday), nOpen = T.overdue.length + T.today.length + T.anytime.filter(function (x) { return !x.quest; }).length;
    var h = '<div class="hdr"><h1><span class="sub">' + WD[t.getUTCDay()] + ', ' + MON[t.getUTCMonth()] + ' ' + t.getUTCDate() + (d === td ? '' : ' · <button class="linkbtn" data-act="htoday">Back to today</button>') + '</span>Habits</h1>' + findBtn() + gearBtn() + '</div>';
    // With no habits yet, To-dos opens first, until a side is picked.
    var seg = habSeg || (list.length ? 'habits' : 'todos');
    h += '<div class="seg hseg"><button data-act="hseg" data-id="habits"' + (seg === 'habits' ? ' class="on"' : '') + '>Habits <i>· ' + open.filter(function (x) { return x.done; }).length + ' of ' + open.length + '</i></button>' +
      '<button data-act="hseg" data-id="todos"' + (seg === 'todos' ? ' class="on"' : '') + '>To-dos <i>· ' + nOpen + ' open</i></button></div>';
    h += seg === 'todos' ? todosHalf(d, T) : habitsHalf(d, td, list);
    // 0.85: Pick One sits beside New Habit (layout A). On To-dos it still floats.
    if (seg === 'todos') h += '<button class="fab" data-act="hdice" aria-label="Pick one for me">' + ic('dice') + 'Pick One</button>';
    if (dice) h += diceSheet();
    return h;
  }

  /* ----- one habit ----- */
  function habitPage(d, td) {
    var H = HB.habit(HB.findItem(S, 'habit', habOpen)), id = esc(H.id), x = null;
    HB.habitsFor(S, d).forEach(function (y) { if (y.h.id === H.id) x = y; });
    if (!x) x = { h: H, value: HB.values(S, H.id)[d] || 0, target: HB.dayTarget(H), done: false, scheduled: true, skipped: false, excused: false, week: null, streak: 0 };
    var wk = HB.weekOf(td, HB.settings(S).weekStart), st = HB.habitStats(S, H, td, HB.addDays(wk, -28), HB.addDays(wk, 6)), run = timerOn(H.id);
    var h = '<div class="fhdr"><button class="iconbtn" data-act="hback" aria-label="Back">' + ic('back') + '</button><input id="hf-name" class="ttlin h2" autocomplete="off" enterkeyhint="done" value="' + esc(H.name) + '" aria-label="Habit name"></div>';
    var dayName = d === td ? 'Today' : nice(d, true), big, status, main = '', chips = [];
    var done = x.done && (x.value > 0 || H.avoid), unit = H.unit || (H.kind === 'timer' ? 'min' : '');
    if (H.avoid) {
      big = '<span class="bigtick ' + (x.done ? 'ok' : 'bad') + '">' + ic('ban') + '</span>';
      status = x.value ? x.value + (x.value === 1 ? ' slip' : ' slips') + (H.limit ? ', ' + (x.done ? 'still fine' : 'over your limit') : '') : 'Clean so far';
      main = '<button class="btn ghost" data-act="htap" data-id="' + id + '">I slipped</button>';
      if (x.value) chips.push('<button class="chip" data-act="hminus" data-id="' + id + '">Take one back</button>');
    } else if (H.kind === 'check' && x.target <= 1) {
      big = '<span class="bigtick' + (done ? ' ok' : '') + '">' + (done ? ic('check') : '') + '</span>';
      status = done ? 'Done' : x.skipped ? 'Skipped' : !x.scheduled ? 'Rest day' : 'Not done yet';
      main = '<button class="btn' + (done ? ' ghost' : '') + '" data-act="htap" data-id="' + id + '">' + (done ? 'Undo' : ic('check') + 'Mark done') + '</button>';
    } else {
      var goal = H.kind === 'check' ? x.target : H.goal, wkTot = H.sched === 'weekTotal', shown = wkTot ? x.week * H.goal : x.value, left = Math.max(0, goal - shown);
      var R = 54, C = 2 * Math.PI * R;
      big = '<svg class="bigring' + (H.kind === 'timer' ? ' peri' : '') + '" viewBox="0 0 132 132" role="img" aria-label="' + esc(num1(shown) + ' of ' + num1(goal) + ' ' + unit) + '"><circle class="trk" cx="66" cy="66" r="54"/><circle class="arc" cx="66" cy="66" r="54" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - Math.min(1, goal ? shown / goal : 0))).toFixed(1) + '" transform="rotate(-90 66 66)"/>' +
        '<text class="num" x="66" y="70">' + esc(num1(shown)) + '</text><text class="cap" x="66" y="89">of ' + esc(num1(goal) + (unit ? ' ' + unit : '')) + '</text></svg>';
      status = (wkTot ? x.week >= 1 : done) ? (wkTot ? 'Week done' : 'Done') : x.skipped ? 'Skipped' : !x.scheduled ? 'Rest day' : num1(left) + ' ' + (unit || 'more') + ' to go' + (wkTot ? ' this week' : '');
      if (H.kind === 'timer') {
        main = '<button class="btn' + (run ? ' ghost' : '') + '" data-act="htimer" data-id="' + id + '">' + ic(run ? 'stop' : 'play') + (run ? 'Stop · <span id="htime">' + mmss(Date.now() - run.t0) + '</span>' : 'Start timer') + '</button>';
        chips.push('<button class="chip aq" data-act="hplusfive" data-id="' + id + '">+5 min</button>');
      } else {
        main = '<button class="btn" data-act="htap" data-id="' + id + '">' + ic('plus') + esc(H.kind === 'check' ? 'One more' : num1(H.step || 1) + (unit ? ' ' + unit : '')) + '</button>';
      }
      if (x.value > 0) chips.push('<button class="chip" data-act="hminus" data-id="' + id + '">' + (H.kind === 'timer' ? '−5 min' : 'Take one back') + '</button>');
    }
    if (!H.avoid && x.scheduled && !done) chips.push('<button class="chip" data-act="hskipx" data-id="' + id + '">' + (x.skipped ? 'Unskip' : 'Skip ' + (d === td ? 'today' : 'this day')) + '</button>');
    h += '<div class="glass card hhero">' + big + '<div class="k"><i>' + esc(dayName) + '</i><b>' + esc(status) + '</b>' + main + (chips.length ? '<div class="chips">' + chips.join('') + '</div>' : '') + '</div></div>';
    var unitS = st.weekly ? 'weeks' : 'days';
    h += '<div class="stats3"><div class="stat well"><div class="l">Streak</div><div class="n">' + st.streak + ' <small>' + unitS + '</small></div></div><div class="stat well"><div class="l">Best</div><div class="n">' + Math.max(st.best, st.streak) + ' <small>' + unitS + '</small></div></div>' +
      '<div class="stat well"><div class="l">' + (st.weekly ? 'This week' : 'Last 30 days') + '</div><div class="n">' + (st.weekly ? Math.round((x.week || 0) * 100) : st.rate === null ? '–' : st.rate) + '<small>%</small></div></div></div>';
    h += '<div class="glass card"><div class="between"><span class="kicker" style="margin:0">Last 5 weeks</span><span class="small muted">Tap a day to change it</span></div><div class="hgrid">' +
      [0, 1, 2, 3, 4, 5, 6].map(function (i) { return '<span class="gd">' + WD[new Date(HB.addDays(wk, i) + 'T12:00:00Z').getUTCDay()][0] + '</span>'; }).join('') +
      st.days.map(function (c) { return '<button class="g ' + c.state + (c.day === d ? ' on' : '') + '" data-act="hday" data-id="' + c.day + '"' + (c.state === 'future' ? ' disabled' : '') + ' aria-label="' + esc(nice(c.day, true) + ': ' + ({ done: 'done', part: 'partly done', miss: 'missed', open: 'not done yet', skip: 'skipped', off: 'not scheduled', future: 'not yet' })[c.state]) + '"></button>'; }).join('') +
      '</div><div class="gkey"><span><i class="g done"></i>Done</span><span><i class="g part"></i>Partly</span><span><i class="g miss"></i>Missed</span><span><i class="g skip"></i>Skipped or off</span></div></div>';
    // Notes: a line about how it went, kept with the habit. The latest few show; all of them are in the log.
    var notes = HB.habitNotes(S, H.id), shownN = notes.slice(0, 4);
    h += '<div class="glass card hnotes"><div class="between"><span class="kicker" style="margin:0">Notes</span><span class="small muted">' + (notes.length > 4 ? notes.length + ' in all, in the log' : notes.length ? '' : 'How it went, in a line') + '</span></div>' +
      (shownN.length ? '<div class="hlist">' + shownN.map(function (e) {
        return '<div class="hrow hnote"><span class="k"><i>' + esc(nice(e.day)) + '</i><b>' + esc(e.text).replace(/\n/g, '<br>') + '</b></span><button class="x" data-act="hnotedel" data-id="' + esc(e.id) + '" aria-label="Delete note">×</button></div>';
      }).join('') + '</div>' : '') +
      '<div class="logsearch tadd stepadd"><input id="hnotenew" autocomplete="off" enterkeyhint="done" placeholder="Add a note for ' + esc(d === td ? 'today' : nice(d, true)) + '" aria-label="Add a note"><button class="addb" data-act="hnote" aria-label="Save note">' + ic('plus') + '</button></div></div>';
    h += '<div class="hsec"><span class="kicker">Settings</span><span>Saved as you change them</span></div><div class="glass card hset">' + habitFields(H, true) + '</div>';
    h += '<div class="glass card slist">' +
      (H.avoid ? '' : setTog('dice', 'violet', 'In “Pick one for me”', H.dice ? (HB.inDice(H, false) ? 'The dice can land on this' : 'The dice never pick this') : H.kind === 'timer' || (H.remind || []).length ? 'Timed habits stay out unless you add them' : 'The dice can land on this', 'hdicex', H.id, HB.inDice(H, H.kind === 'timer' || (H.remind || []).length > 0))) + '</div>';
    h += '<div class="row2 hend"><button class="btn ghost" data-act="harchive">' + (H.archived ? 'Bring back' : 'Archive') + '</button><button class="btn ghost danger" data-act="hdelete">' + ic('trash') + 'Delete</button></div>';
    return h;
  }
  // A settings-style row with an icon badge: opens something, or carries a switch.
  function setLine(icon, color, title, sub, act, id, right) {
    return '<button class="srow" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' + badge(icon, color, true) + '<span><b>' + esc(title) + '</b>' + (sub ? '<i>' + esc(sub) + '</i>' : '') + '</span>' + (right || CHEV) + '</button>';
  }
  function setTog(icon, color, title, sub, act, id, on) {
    return '<button class="srow tgl2' + (on ? ' on' : '') + '" data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + ' role="switch" aria-checked="' + (on ? 'true' : 'false') + '">' + badge(icon, color, true) + '<span><b>' + esc(title) + '</b>' + (sub ? '<i>' + esc(sub) + '</i>' : '') + '</span><em></em></button>';
  }

  /* ----- one to-do ----- */
  function todoPage(d) {
    var t = HB.findItem(S, 'todo', todoOpen), id = esc(t.id), L = t.list ? HB.findItem(S, 'list', t.list) : null, subs = t.subtasks || [], tags = [];
    var now = LS.localStamp(new Date()), hidden = !t.done && t.snooze && t.snooze > now;
    var h = '<div class="fhdr"><button class="iconbtn" data-act="tback" aria-label="Back">' + ic('back') + '</button><h2>To-do</h2><button class="iconbtn' + (t.flagged ? ' flagged' : '') + '" data-act="tflagx" data-id="' + id + '" aria-label="' + (t.flagged ? 'Remove the flag' : 'Flag it') + '">' + ic('flag') + '</button></div>';
    if (t.due) tags.push(tag((t.due === d ? 'Today' : t.due < d ? 'Was due ' + nice(t.due, true) : nice(t.due, true)) + (t.time >= 0 ? ', ' + clock(hm2(t.time)) : ''), t.due < d && !t.done ? 'rose' : 'aq', 'clock'));
    if (L) tags.push(tag(L.name, 'mut'));
    if (t.repeat && t.repeat !== 'none') tags.push(tag(repeatWords(t), 'mut', 'repeat'));
    if (t.quest) tags.push(tag('Side quest', 'vio', 'spark'));
    if (t.done) tags.push(tag('Done', 'ok', 'check'));
    // The name and notes are edited right here; they save when you leave the box.
    h += '<div class="ttitle"><textarea id="tf-name" class="ttlin h1" rows="1" enterkeyhint="done" aria-label="To-do">' + esc(t.name) + '</textarea>' + (tags.length ? '<div class="tags">' + tags.join('') + '</div>' : '') +
      '<textarea id="tf-notes" class="ttlin notes" rows="' + Math.min(6, Math.max(1, String(t.notes || '').split('\n').length)) + '" placeholder="Add notes" aria-label="Notes">' + esc(t.notes || '') + '</textarea></div>';
    h += '<div class="glass card"><div class="between"><span class="kicker" style="margin:0">Steps</span><span class="small muted">' + (subs.length ? subs.filter(function (s) { return s.done; }).length + ' of ' + subs.length : 'None yet') + '</span></div><div class="hlist steps2">' +
      subs.map(function (s, i) { return '<div class="hrow"><button class="tick sq sm' + (s.done ? ' done' : '') + '" data-act="tstep" data-id="' + i + '" aria-label="' + esc((s.done ? 'Undo ' : 'Done: ') + s.text) + '">' + (s.done ? ic('check') : '') + '</button><span class="k"><b' + (s.done ? ' class="struck"' : '') + '>' + esc(s.text) + '</b></span><button class="x" data-act="tstepdel" data-id="' + i + '" aria-label="Remove step">×</button></div>'; }).join('') +
      '</div><div class="logsearch tadd stepadd"><input id="tstepnew" autocomplete="off" enterkeyhint="done" placeholder="Add a step" aria-label="Add a step"><button class="addb" data-act="taddstep" aria-label="Add step">' + ic('plus') + '</button></div></div>';
    if (!t.done) h += '<div class="glass card"><span class="kicker" style="margin:0 0 10px;display:block">Not now</span>' + (hidden ? '<p class="small muted">Hidden until ' + esc(whenLabel(t.snooze)) + '.</p><div class="chips"><button class="chip aq" data-act="tunsnz" data-id="' + id + '">Bring it back</button></div>' :
      '<div class="chips three"><button class="chip" data-act="tsnz" data-id="3h">' + ic('moon') + 'In 3 hours</button><button class="chip" data-act="tsnz" data-id="tom">Tomorrow</button><button class="chip" data-act="tsnz" data-id="week">Next week</button></div>') + '</div>';
    var timed = t.time >= 0;
    h += '<div class="hsec"><span class="kicker">When</span><span>Saved as you change it</span></div><div class="glass card hset">' + todoWhen(t) + '</div>';
    h += '<div class="glass card slist">' + setTog('spark', 'violet', 'Side quest', 'Stays in Anytime, never late, can be done again', 'tquestx', t.id, !!t.quest) +
      setTog('dice', 'aqua', 'In “Pick one for me”', HB.inDice(t, timed) ? 'The dice can land on this' : t.dice ? 'The dice never pick this' : 'To-dos with a time stay out unless you add them', 'tdicex', t.id, HB.inDice(t, timed)) + '</div>';
    h += '<button class="btn' + (t.done ? ' ghost' : '') + '" data-act="tdonex" data-id="' + id + '">' + (t.done ? 'Not done after all' : ic('check') + 'Mark done') + '</button>';
    h += '<button class="btn ghost danger" data-act="tdelete" data-id="' + id + '">' + ic('trash') + 'Delete to-do</button>';
    return h;
  }

  // A to-do's list, date, time, reminder and repeat, on its own page. Only what applies shows: the N for "Every N",
  // the weekdays for "On weekdays", the days of the month for "On days of the month".
  function todoWhen(t) {
    var lists = LS.items(S, 'list'), h = '', rp = t.repeat || 'none';
    if (lists.length) h += fld('List', sel('tf-list', [['', 'To-do']].concat(lists.map(function (l) { return [l.id, l.name]; })), t.list || ''));
    if (!t.quest) h += '<div class="row2 fl2">' + fld('Due', inp('tf-due', t.due, ' type="date"')) + fld('Time', inp('tf-time', t.time >= 0 ? hm2(t.time) : '', ' type="time"')) + '</div>';
    if (!t.quest && t.time >= 0) h += toggle('tfremind', !!t.remind, 'Remind me at ' + clock(hm2(t.time)), '');
    if (!t.quest) {
      h += fld('Repeat', sel('tf-repeat', [['none', 'No'], ['days', 'Every N days'], ['weeks', 'Every N weeks'], ['months', 'Every N months'], ['years', 'Every N years'],
        ['weekdays', 'On weekdays'], ['monthDays', 'On days of the month'], ['quarter', 'Each quarter'], ['year', 'Each year']], rp));
      if (/^(days|weeks|months|years)$/.test(rp)) h += fld('Every how many ' + rp, inp('tf-every', t.every || 1, ' type="number" inputmode="numeric"')) + toggle('tffrom', !!t.fromCompletion, 'Count from when I finish it', 'Otherwise it keeps to its schedule.');
      if (rp === 'weekdays') h += '<div class="field"><span>Weekdays</span>' + dayChips('t', t.days || 127) + '</div>';
      if (rp === 'monthDays') { var md = t.monthDays || []; h += '<div class="field"><span>Days of the month</span><div class="chips mdays">' + Array.apply(null, Array(32)).map(function (_, i) {
        var v = i === 31 ? 0 : i + 1; return '<button class="chip' + (md.indexOf(v) >= 0 ? ' on' : '') + '" data-act="tmday" data-id="' + v + '">' + (v ? v : 'Last') + '</button>'; }).join('') + '</div></div>'; }
    } else h += '<p class="small muted">A side quest has no date. Turn Side quest off below to give it one.</p>';
    return h;
  }
  // Saves what's on a to-do's page. rerender: redraw so fields that depend on it (repeat, time) show or hide.
  function todoInlineSave() {
    var t = HB.findItem(S, 'todo', todoOpen); if (!t) return false;
    function has(id) { return !!document.getElementById(id); }
    var f = { id: t.id };
    if (has('tf-name')) { var nm = val('tf-name').replace(/\s*\n\s*/g, ' '); if (nm) f.name = nm.slice(0, 300); }
    if (has('tf-notes')) f.notes = val('tf-notes');
    if (has('tf-list')) f.list = val('tf-list');
    if (has('tf-due')) f.due = val('tf-due');
    if (has('tf-time')) { var tm = parseTimes(val('tf-time')); f.time = tm.length ? tm[0] : -1; if (f.time >= 0 && !(t.time >= 0)) f.remind = true; if (f.time < 0) f.remind = false; }
    if (has('tf-repeat')) f.repeat = val('tf-repeat') || 'none';
    if (has('tf-every')) f.every = val('tf-every') || t.every || 1;
    todoStart(t, f);
    LS.saveItem(S, 'todo', f); save();
    if (f.remind) askNotify();
    return true;
  }

  /* A repeat or a time needs a date to start from. When none was typed, Lumen picks the first day the repeat falls on
     (before 0.93 it was always today, so "On days of the month: 5" sat on today's list until ticked once), and moves
     it along while the repeat is still being chosen. A date someone typed only moves forward, to the first match. */
  var todoAuto = null; // the date Lumen picked for the to-do that is open: { id, due }
  function todoStart(t, f) {
    var m = Object.assign({}, t, f), td = HB.today(S), rp = m.repeat || 'none';
    if (m.quest) return;
    var auto = !m.due || !!(todoAuto && todoAuto.id === t.id && todoAuto.due === m.due);
    var changed = (f.repeat !== undefined && f.repeat !== (t.repeat || 'none')) || f.days !== undefined || f.monthDays !== undefined;
    if (auto && (rp !== 'none' || m.time >= 0) && (changed || !m.due)) { f.due = HB.firstDue(m, td); todoAuto = { id: t.id, due: f.due }; }
    else if (!auto && changed && rp !== 'none' && m.due >= td) f.due = HB.firstDue(m, m.due);
  }
  // The Due field shows the date that was saved, also when Lumen picked or moved it.
  function todoDueShown() { var el = document.getElementById('tf-due'), t = HB.findItem(S, 'todo', todoOpen); if (el && t && el.value !== (t.due || '')) el.value = t.due || ''; }

  /* ----- the dice: "Pick one for me" ----- */
  function diceCount() { return S.dice && S.dice.day === HB.today(S) ? S.dice.n || 0 : 0; }
  function diceBump(k) { S.dice = { day: HB.today(S), n: Math.max(0, diceCount() + k) }; }
  function dicePick(pool) {
    var p = null;
    if (dice.pick) pool.forEach(function (x) { if (x.id === dice.pick.id && (x.kind === 'habit') === (dice.pick.kind === 'habit')) p = x; });
    if (!p) { p = HB.rollDice(pool, dice.filter, null); dice.pick = p ? { kind: p.kind, id: p.id } : null; dice.t0 = 0; }
    return p;
  }
  function pips(n) { return '<span class="pips" aria-hidden="true">' + [0, 1, 2, 3, 4].map(function (i) { return '<i' + (i < n ? ' class="f"' : '') + '></i>'; }).join('') + '</span>'; }
  function diceOpen() {
    dice = { filter: '', pick: null, done: null, t0: 0 }; sheetIn = true;
    if (S.diceNudgeAt) { delete S.diceNudgeAt; save(); }
  }
  function diceSheet() {
    var d = HB.today(S), pool = HB.dicePool(S, d), n = diceCount(), h = '', nudge = HB.settings(S).diceNudge;
    var head = '<div class="between dhead"><span class="kicker">Pick one for me</span><button class="sk-close" data-act="hdclose">Close</button></div>';
    var tally = '<span class="small muted">Done by dice today ' + pips(n) + (n ? ' <b>' + n + '</b>' : '') + '</span>';
    if (dice.done) {
      var D = dice.done;
      h += '<div class="dmid"><span class="dcheck">' + ic('check') + '</span><h2>That\'s one down</h2><p class="muted">' + esc(D.text) + ' <button class="linkbtn" data-act="hdundo">Undo</button></p><p>' + tally + '</p></div>' +
        '<button class="btn" data-act="hdback">Back to my break</button><button class="btn ghost" data-act="hdroll"' + (pool.length ? '' : ' disabled') + '>' + ic('dice') + (pool.length ? 'Roll another' : 'Nothing left to roll') + '</button>' +
        '<div class="dfoot"><div class="nudgel">' + ic('bell') + '<span class="small muted">Nudge me to roll again</span></div><div class="seg">' + [[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '1 hour']].map(function (o) { return '<button data-act="hdnudge" data-id="' + o[0] + '"' + (nudge === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</div></div>';
    } else {
      var p = dicePick(pool), kinds = { todo: 0, habit: 0, quest: 0 };
      pool.forEach(function (x) { kinds[x.kind]++; });
      if (!p) {
        h += '<div class="dmid"><div class="die idle"><i></i><i></i><i></i><i></i><i></i></div><h2>' + (pool.length ? 'None of that kind' : 'Nothing to roll') + '</h2><p class="muted">' + (pool.length ? 'Pick another kind below.' : 'Everything for today is done, or kept out of the dice. A to-do or habit joins from its own page.') + '</p></div>';
      } else {
        var tags = [];
        if (p.kind === 'habit') { tags.push(tag('Habit', 'mut', 'check')); if (p.hkind !== 'check' || p.goal > 1) tags.push(tag(num1(p.value) + ' of ' + num1(p.goal) + (p.unit ? ' ' + p.unit : ''), 'aq')); }
        else {
          var L = p.list ? HB.findItem(S, 'list', p.list) : null, t0 = HB.findItem(S, 'todo', p.id) || {};
          if (L) tags.push(tag(L.name, 'mut'));
          if (p.kind === 'quest') tags.push(tag('Side quest', 'vio', 'spark'));
          if (t0.repeat && t0.repeat !== 'none') tags.push(tag(repeatWords(t0), 'mut', 'repeat'));
          if (p.late) tags.push(tag('Late', 'rose')); else if (p.due === d) tags.push(tag('Due today', 'aq'));
        }
        h += '<div class="dmid"><div class="die' + (dice.spin ? ' spin' : '') + '"><i></i><i></i><i></i><i></i><i></i></div><p class="muted small">The dice say</p><h2 class="df-name">' + esc((p.emoji ? p.emoji + ' ' : '') + p.name) + '</h2><div class="tags">' + tags.join('') + '</div></div>';
        var sw = dice.t0 ? '<button class="btn ghost" data-act="hdtimer">' + ic('stop') + '<span id="dtime">' + mmss(Date.now() - dice.t0) + '</span></button>' : '<button class="btn ghost" data-act="hdtimer">' + ic('clock') + 'Start a timer</button>';
        var again = '<button class="btn ghost" data-act="hdroll"' + (pool.length > 1 ? '' : ' disabled') + '>' + ic('dice') + 'Roll again</button>';
        if (p.kind === 'habit' && p.hkind === 'timer') h += '<button class="btn" data-act="hdtimer">' + ic('play') + 'Start its timer</button><div class="row2">' + again + '<button class="btn ghost" data-act="hddone">' + ic('check') + 'Mark done</button></div>';
        else h += '<button class="btn" data-act="hddone">' + ic(p.kind === 'habit' && p.hkind === 'amount' ? 'plus' : 'check') + (p.kind === 'habit' && p.hkind === 'amount' ? 'Did one' : 'Done') + '</button><div class="row2">' + again + sw + '</div>';
      }
      h += '<div class="dfoot"><div class="between"><span class="small muted">Rolling from <b>' + pool.filter(function (x) { return !dice.filter || x.kind === dice.filter; }).length + '</b> ' + (pool.length === 1 ? 'thing' : 'things') + '</span>' + tally + '</div>' +
        '<div class="chips mchips">' + [['', 'Everything', pool.length], ['todo', 'To-dos', kinds.todo], ['habit', 'Habits', kinds.habit], ['quest', 'Side quests', kinds.quest]].filter(function (o) { return !o[0] || o[2]; }).map(function (o) {
          return '<button class="chip' + (dice.filter === o[0] ? ' on' : '') + '" data-act="hdfilter" data-id="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div>';
    }
    dice.spin = false;
    return '<div class="sheetwrap"><button class="dim" data-act="hdclose" aria-label="Close"></button><div class="sheet dsheet" role="dialog" aria-label="Pick one for me"><div class="grab"></div>' + head + h + '</div></div>';
  }
  function diceAct(a, id) {
    var d = HB.today(S), pool = HB.dicePool(S, d);
    if (a === 'hdice') { diceOpen(); dice.spin = true; }
    else if (a === 'hdnudge') { HB.settings(S).diceNudge = [0, 15, 30, 60].indexOf(+id) >= 0 ? +id : 0; if (!HB.settings(S).diceNudge) delete S.diceNudgeAt; save(); }
    else if (!dice) return;
    else if (a === 'hdclose') dice = null;
    else if (a === 'hdfilter') { dice.filter = /^(todo|habit|quest)$/.test(id) ? id : ''; dice.pick = null; dice.spin = true; dicePick(pool); }
    else if (a === 'hdroll') {
      var nx = HB.rollDice(pool, dice.filter, dice.done ? null : dice.pick);
      dice.done = null; dice.t0 = 0; dice.spin = true; dice.pick = nx ? { kind: nx.kind, id: nx.id } : null;
    }
    else if (a === 'hdtimer') {
      var p0 = dicePick(pool); if (!p0) return;
      if (p0.kind === 'habit' && p0.hkind === 'timer') { timerStop(); S.htimer = { id: p0.id, day: d, t0: Date.now() }; save(); dice = null; habSeg = 'habits'; habDay = d; habOpen = p0.id; toast('Timer started'); }
      else dice.t0 = dice.t0 ? 0 : Date.now();
    }
    else if (a === 'hddone') {
      var p = dicePick(pool); if (!p) return;
      if (p.kind === 'habit') {
        var H = HB.habit(HB.findItem(S, 'habit', p.id)), prev = HB.values(S, p.id)[d] || 0;
        if (H.kind === 'timer') HB.setValue(S, p.id, d, H.sched === 'weekTotal' ? prev + (H.step || 1) : Math.max(prev, H.goal)); else HB.tap(S, p.id, d);
        var v = HB.values(S, p.id)[d] || 0, full = HB.complete(H, v) && H.sched !== 'weekTotal';
        dice.done = { kind: 'habit', id: p.id, prev: prev, day: d, text: full || H.kind === 'check' && HB.dayTarget(H) <= 1 ? p.name + ' is done.' : p.name + ': ' + num1(v) + ' of ' + num1(H.kind === 'check' ? HB.dayTarget(H) : H.goal) + (H.unit ? ' ' + H.unit : '') + '.' };
      } else { HB.finish(S, p.id, { day: d }); dice.done = { kind: p.kind, id: p.id, text: p.name + ' is done.' }; }
      dice.t0 = 0; diceBump(1); save();
    }
    else if (a === 'hdundo') {
      var D = dice.done; if (!D) return;
      if (D.kind === 'habit') HB.setValue(S, D.id, D.day, D.prev); else HB.unfinish(S, D.id);
      diceBump(-1); dice.done = null; dice.pick = { kind: D.kind, id: D.id }; save();
    }
    else if (a === 'hdback') {
      var m = HB.settings(S).diceNudge; dice = null;
      if (m) { S.diceNudgeAt = Date.now() + m * 60000; save(); if (hasNative()) { askNotify(); toast('Lumen will nudge you in ' + (m === 60 ? 'an hour' : m + ' minutes')); } }
    }
  }

  function habitForm() {
    var H = HB.habit({ name: '' });
    var h = '<div class="glass card"><h2>New habit</h2>' + fld('Name', inp('hf-name', H.name)) + habitFields(H, false);
    return h + '<button class="btn" data-act="hsave">Save</button><button class="btn ghost" data-act="hcancel">Cancel</button></div>';
  }
  // The habit's settings: on the New habit card, and inline on a habit's own page (inline: true), where each change saves.
  // A field shows only when it applies (the goal for count and minutes, the weekdays for "On some weekdays"...).
  function habitFields(H, inline) {
    var mask = habitForm.mask === undefined ? H.days : habitForm.mask, h = '';
    var kind = habitForm.kind || H.kind, sched = habitForm.sched || H.sched, avoid = habitForm.avoid === undefined ? !!H.avoid : habitForm.avoid;
    h += fld('Emoji <i>optional</i>', inp('hf-emoji', H.emoji));
    if (!avoid) {
      h += fld('Type', sel('hf-kind', [['check', 'Tick it off'], ['amount', 'Count toward a goal'], ['timer', 'Minutes toward a goal']], kind));
      if (kind !== 'check') h += fld('Goal', inp('hf-goal', H.goal, ' type="number" inputmode="decimal" step="any"')) + fld('Unit <i>optional</i>', pickSel('hf-unit', PICKS.habitUnit, H.unit, true)) +
        fld('Each tap adds', inp('hf-step', H.step, ' type="number" inputmode="decimal" step="any"'));
      else h += fld('Times a day', inp('hf-perday', H.perDay, ' type="number" inputmode="numeric"'));
      h += fld('When', sel('hf-sched', [['daily', 'Every day'], ['days', 'On some weekdays'], ['perWeek', 'Some days a week'], ['weekTotal', 'Weekly total']], sched));
      if (sched === 'days') h += '<div class="field"><span>Weekdays</span>' + dayChips('h', mask) + '</div>';
      if (sched === 'perWeek') h += fld('Days a week', inp('hf-perweek', H.perWeek, ' type="number" inputmode="numeric"'));
    }
    h += fld('Time of day', sel('hf-tod', [['anytime', 'Anytime'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening']], H.tod));
    var au = H.auto || {}, auK = habitForm.autoK === undefined ? (au.k || '') : habitForm.autoK, R = AH.RULES[auK];
    h += fld('Checks itself <i>optional</i>', sel('hf-auto', [['', 'No, I tick it']].concat(Object.keys(AH.RULES).map(function (k) { return [k, AH.RULES[k].label + (AH.RULES[k].unit && AH.RULES[k].unit !== 'time' ? ' (' + AH.RULES[k].unit + ')' : '')]; })), auK));
    if (R && R.unit === 'time') h += fld('Time', '<input id="hf-autot" type="time" value="' + hm2(au.k === 'bed' ? au.t : R.def) + '">');
    else if (R && R.unit) h += fld(cap(R.unit), inp('hf-auton', au.k === auK && au.n !== undefined ? au.n : R.def, ' type="number" inputmode="decimal" step="any"'));
    if (R) h += '<p class="small muted" style="margin:0 0 14px">Lumen ticks it from your ring, phone and log. A day with no data is left out, so it never breaks the streak.</p>';
    var rem = habitForm.rem === undefined ? (H.remind || []).slice() : habitForm.rem;
    h += '<div class="field"><span>Reminders <i>optional</i></span>' + rem.map(function (m, i) {
      return '<div class="remrow"><input id="hf-rem' + i + '" type="time" value="' + (m >= 0 ? hm2(m) : '') + '" aria-label="Reminder ' + (i + 1) + '"><button class="iconbtn sm" data-act="hremdel" data-id="' + i + '" aria-label="Remove reminder ' + (i + 1) + '">' + ic('close') + '</button></div>';
    }).join('') + '<div class="chips"><button class="chip" data-act="hremadd">' + ic('plus') + (rem.length ? 'Add another time' : 'Add a reminder') + '</button></div></div>';
    h += toggle('hfavoid', avoid, 'A habit to avoid', 'Tap when you slip. A clean day keeps the streak.');
    if (avoid) h += fld('Slips a day that still count as fine', inp('hf-limit', H.limit, ' type="number" inputmode="numeric"'));
    h += toggle('hfess', habitForm.ess === undefined ? H.essential : habitForm.ess, 'Essential', 'Still counts on gentle days.');
    // One next step (nextstep.js): the focus habit Lumen offers each day, full or small.
    var isFocus = habitForm.focus === undefined ? !!(S.focus && S.focus.id && S.focus.id === H.id) : habitForm.focus;
    // Folded unless it's in use, so a habit's page stays short.
    var nsUsed = isFocus || H.cue || H.small || (H.menu || []).length;
    h += '<details class="more nsfold"' + (nsUsed ? ' open' : '') + '><summary>Focus habit, cue and small version</summary>';
    h += toggle('hffocus', isFocus, 'My focus habit', 'Today shows one step for it each day. Most habits take about two months to feel automatic, so one at a time.');
    h += fld('Cue <i>optional</i>', inp('hf-cue', H.cue, ' placeholder="After my morning coffee"'));
    h += fld('Small version <i>for hard days</i>', inp('hf-small', H.small, ' placeholder="' + esc(NS.smallText(HB.habit(Object.assign({}, H, { name: H.name || 'it', small: '' })))) + '"'));
    if ((habitForm.kind || H.kind) !== 'check') h += fld('Small goal', inp('hf-smallgoal', H.smallGoal, ' type="number" inputmode="decimal" step="any"'));
    h += fld('Ways to do it <i>up to three, one per line, optional</i>', '<textarea id="hf-menu" rows="3">' + esc((H.menu || []).join('\n')) + '</textarea>');
    h += '<p class="small muted" style="margin:0 0 14px">Doing the small version counts as a full day. After a missed day Lumen offers the small one, so one miss never turns into two.</p></details>';
    return h;
  }
  // Reminder rows on the habit form: one time picker each. -1 = a row left empty.
  function readRem() {
    var n = habitForm.rem === undefined ? (HB.habit(HB.findItem(S, 'habit', habEdit) || {}).remind || []).length : habitForm.rem.length, out = [];
    for (var i = 0; i < n; i++) { var m = /^(\d\d):(\d\d)$/.exec(val('hf-rem' + i)); out.push(m ? +m[1] * 60 + +m[2] : -1); }
    return out;
  }
  function remRedraw() { keepInputs(); habitForm.rem.forEach(function (m, i) { var el = document.getElementById('hf-rem' + i); if (el) el.value = m >= 0 ? hm2(m) : ''; }); }
  function readHabitForm() {
    function num(id) { var v = val(id); return v === '' ? undefined : v; }
    function has(id) { return !!document.getElementById(id); }
    var H = HB.findItem(S, 'habit', habEdit) || {};
    var avoidF = habitForm.avoid === undefined ? !!H.avoid : habitForm.avoid;
    return { id: habEdit === 'new' ? undefined : habEdit, name: val('hf-name'), emoji: val('hf-emoji'), kind: has('hf-kind') ? val('hf-kind') || 'check' : H.kind || 'check', goal: num('hf-goal'), unit: val('hf-unit'),
      step: num('hf-step'), perDay: num('hf-perday'), sched: has('hf-sched') ? val('hf-sched') || 'daily' : avoidF ? H.sched || 'daily' : 'daily', days: habitForm.mask === undefined ? (H.days || 127) : habitForm.mask || 127,
      perWeek: num('hf-perweek'), tod: val('hf-tod') || 'anytime', remind: readRem().filter(function (m, i, a) { return m >= 0 && a.indexOf(m) === i; }).sort(function (x, y) { return x - y; }),
      avoid: avoidF, limit: num('hf-limit'), essential: habitForm.ess === undefined ? !!H.essential : habitForm.ess,
      created: H.created || HB.today(S), auto: readAuto(),
      cue: val('hf-cue').slice(0, 120), small: val('hf-small').slice(0, 160), smallGoal: num('hf-smallgoal'),
      menu: val('hf-menu').split('\n').map(function (x) { return x.trim().slice(0, 160); }).filter(Boolean).slice(0, NS.MENU_MAX) };
  }
  // Saves the habit from what's on screen. inline: the habit's own page, where this runs on every change and stays quiet.
  function habitSave(inline) {
    var f = readHabitForm();
    if (!f.name) { if (!inline) toast('Name the habit first'); return false; }
    if (!f.id) delete f.id;
    if (val('hf-auto') && !f.auto) { toast('Check the number for “Checks itself”'); return false; }
    Object.keys(f).forEach(function (k) { if (f[k] === undefined) delete f[k]; }); // a field not on screen keeps its value
    // A self-checking habit is a plain tick: done or not, once a day, never one to avoid.
    if (f.auto) { f.kind = 'check'; f.perDay = 1; f.avoid = false; } else f.nodata = null;
    var wantFocus = habitForm.focus, saved = LS.saveItem(S, 'habit', f);
    if (wantFocus === true && !saved.avoid) NS.setFocus(S, saved.id); else if (wantFocus === false && S.focus && S.focus.id === saved.id) NS.setFocus(S, null);
    autoHabits(); save();
    if ((f.remind || []).length) askNotify();
    return true;
  }
  function readAuto() {
    var k = val('hf-auto'); if (!k || !AH.RULES[k]) return null;
    var m = /^(\d\d):(\d\d)$/.exec(val('hf-autot'));
    return AH.valid({ k: k, n: val('hf-auton'), t: m ? +m[1] * 60 + +m[2] : undefined });
  }

  function todoForm() {
    var t = todoEdit === 'new' ? { name: '', repeat: 'none', every: 1, days: 127, time: -1 } : HB.findItem(S, 'todo', todoEdit) || {};
    var mask = todoForm.mask === undefined ? (t.days || 127) : todoForm.mask, lists = LS.items(S, 'list'), rp = todoForm.repeat || t.repeat || 'none';
    var flags = todoForm.flags || (todoForm.flags = { remind: todoEdit === 'new' ? true : !!t.remind, fromCompletion: !!t.fromCompletion, quest: !!t.quest, flagged: !!t.flagged });
    var h = '<div class="glass card"><h2>' + (todoEdit === 'new' ? 'New to-do' : 'Edit to-do') + '</h2>';
    h += fld('To-do', inp('tf-name', t.name)) + fld('Notes <i>optional</i>', '<textarea id="tf-notes" rows="3">' + esc(t.notes || '') + '</textarea>');
    if (lists.length) h += fld('List', sel('tf-list', [['', 'To-do']].concat(lists.map(function (l) { return [l.id, l.name]; })), t.list || todoList || ''));
    h += fld('Due <i>optional</i>', inp('tf-due', t.due, ' type="date"')) + fld('Time <i>optional</i>', inp('tf-time', t.time >= 0 ? hm2(t.time) : '', ' type="time"'));
    h += toggle('tfremind', flags.remind, 'Remind me at that time', 'Needs a time above. With no due date, Lumen takes today.');
    h += fld('Repeat', sel('tf-repeat', [['none', 'No'], ['days', 'Every N days'], ['weeks', 'Every N weeks'], ['months', 'Every N months'], ['years', 'Every N years'],
      ['weekdays', 'On weekdays'], ['monthDays', 'On days of the month'], ['quarter', 'Each quarter'], ['year', 'Each year']], rp));
    // Only what the chosen repeat needs, as on a to-do's own page.
    var EV = { days: 'days', weeks: 'weeks', months: 'months', years: 'years' }[rp];
    if (EV) h += fld('Every how many ' + EV, inp('tf-every', t.every || 1, ' type="number" inputmode="numeric"')) + toggle('tffrom', flags.fromCompletion, 'Count from when I finish it', 'Otherwise it keeps to its schedule.');
    if (rp === 'weekdays') h += '<div class="field"><span>Weekdays</span>' + dayChips('t', mask) + '</div>';
    var md = todoForm.mdays === undefined ? (t.monthDays || []) : todoForm.mdays;
    if (rp === 'monthDays') h += '<div class="field"><span>Days of the month</span><div class="chips mdays">' + Array.apply(null, Array(32)).map(function (_, i) {
      var v = i === 31 ? 0 : i + 1; return '<button class="chip' + (md.indexOf(v) >= 0 ? ' on' : '') + '" data-act="tmday" data-id="' + v + '">' + (v ? v : 'Last') + '</button>';
    }).join('') + '</div></div>';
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
      monthDays: (todoForm.mdays === undefined ? (t.monthDays || []) : todoForm.mdays).slice().sort(function (x, y) { return (x || 32) - (y || 32); }),
      fromCompletion: !!F.fromCompletion, quest: !!F.quest, flagged: !!F.flagged,
      subtasks: val('tf-subs').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).map(function (x) { return { text: x.slice(0, 300), done: !!old[x] }; }) };
  }
  function askNotify() { if (hasNative()) try { var st = call('notifyStatus'); if (st && !st.granted) call('notifyAsk'); } catch (e) { } }
  function resetForms() { habEdit = todoEdit = null; habitForm.mask = habitForm.avoid = habitForm.ess = habitForm.rem = habitForm.autoK = habitForm.focus = habitForm.kind = habitForm.sched = undefined; todoForm.mdays = undefined; todoForm.mask = todoForm.repeat = undefined; todoForm.flags = null; }

  function habAct(a, id) {
    var d = habDay || HB.today(S), anim = false, it;
    function nowPlus(ms) { return LS.localStamp(new Date(Date.now() + ms)); }
    try {
      if (/^hd[a-z]+$/.test(a) && a !== 'hdelete' && a !== 'hday' && a !== 'hdicex') diceAct(a, id);
      else if (a === 'hseg') { habSeg = id === 'todos' ? 'todos' : 'habits'; listsOpen = false; }
      else if (a === 'hday') { if (/^\d{4}-\d\d-\d\d$/.test(id) && id <= HB.today(S)) habDay = id; }
      else if (a === 'htoday') habDay = HB.today(S);
      else if (a === 'hopen') { if (pressGuard()) return true; if (HB.findItem(S, 'habit', id)) { resetForms(); habOpen = id; anim = true; } }
      else if (a === 'hback') { habOpen = null; resetForms(); anim = true; }
      else if (a === 'topen') { if (pressGuard()) return true; if (HB.findItem(S, 'todo', id)) { resetForms(); todoOpen = id; anim = true; } }
      else if (a === 'tback') { todoOpen = null; resetForms(); anim = true; }
      else if (a === 'htap' && pressGuard()) return true;
      else if (a === 'htap') { var Ht = HB.findItem(S, 'habit', id); if (Ht && Ht.auto) { toast('Lumen ticks this one from your data'); return true; } HB.tap(S, id, d); save(); }
      else if (a === 'htimer') {
        if (timerOn(id)) { var mins = timerStop(); save(); toast(mins > 0 ? 'Added ' + num1(mins) + ' min' : 'Timer stopped'); }
        else { timerStop(); S.htimer = { id: id, day: HB.today(S), t0: Date.now() }; save(); }
      }
      else if (a === 'hminus' || a === 'hplusfive') {
        it = HB.habit(HB.findItem(S, 'habit', id)); var hv = HB.values(S, id)[d] || 0;
        HB.setValue(S, id, d, Math.max(0, a === 'hplusfive' ? hv + 5 : it.kind === 'timer' ? hv - 5 : it.avoid || it.kind === 'check' ? hv - 1 : hv - (it.step || 1))); save();
      }
      else if (a === 'hgentle') {
        var was = HB.gentle(S, d); HB.setGentle(S, d, !was); save();
        if (!was) toast('Gentle day: only your essential habits count');
      }
      else if (a === 'hunarch') { if (HB.findItem(S, 'habit', id)) { LS.saveItem(S, 'habit', { id: id, archived: false }); archOpen = true; save(); toast('Back on your list'); } }
      else if (a === 'hnote') {
        var nt0 = val('hnotenew'); if (!nt0) { toast('Write the note first'); return true; }
        HB.addHabitNote(S, habOpen, d, nt0); save(); toast('Note saved');
      }
      else if (a === 'hnotedel') {
        var ne = null; S.log.forEach(function (e) { if (e.id === id && !e.del) ne = e; });
        if (ne) {
          var back = { kind: ne.kind || 'note', text: ne.text, habit: ne.habit || habOpen, at: ne.at };
          LS.remove(S, id); save();
          toastUndo('Note deleted', function () { try { LS.add(S, 'note', { kind: back.kind, text: back.text, habit: back.habit }, { at: back.at }); save(); render(); } catch (e) { } });
        }
      }
      else if (a === 'hskipx') { it = HB.habit(HB.findItem(S, 'habit', id)); HB.skip(S, id, d, (it.skips || []).indexOf(d) < 0); save(); }
      else if (a === 'hdicex') { it = HB.habit(HB.findItem(S, 'habit', id)); LS.saveItem(S, 'habit', { id: id, dice: HB.inDice(it, it.kind === 'timer' || (it.remind || []).length > 0) ? 'out' : 'in' }); save(); }
      else if (a === 'tdicex') { it = HB.findItem(S, 'todo', id); LS.saveItem(S, 'todo', { id: id, dice: HB.inDice(it, it.time >= 0) ? 'out' : 'in' }); save(); }
      else if (a === 'tflagx') { it = HB.findItem(S, 'todo', id); LS.saveItem(S, 'todo', { id: id, flagged: !it.flagged }); save(); }
      else if (a === 'tquestx') { it = HB.findItem(S, 'todo', id); LS.saveItem(S, 'todo', it.quest ? { id: id, quest: false } : { id: id, quest: true, due: '', snooze: '' }); save(); }
      else if (a === 'tstep' || a === 'tstepdel' || a === 'taddstep') {
        it = HB.findItem(S, 'todo', todoOpen); if (!it) return true;
        var subs = (it.subtasks || []).map(function (x) { return { text: x.text, done: !!x.done }; });
        if (a === 'taddstep') { var st = val('tstepnew'); if (!st) { toast('Write the step first'); return true; } subs.push({ text: st.slice(0, 300), done: false }); }
        else if (!subs[+id]) return true;
        else if (a === 'tstep') subs[+id].done = !subs[+id].done;
        else subs.splice(+id, 1);
        LS.saveItem(S, 'todo', { id: it.id, subtasks: subs }); save();
      }
      else if (a === 'tlater') {
        LS.saveItem(S, 'todo', { id: id, snooze: nowPlus(3 * 3600e3) }); save();
        toastUndo('Back in 3 hours', function () { try { LS.saveItem(S, 'todo', { id: id, snooze: '' }); save(); render(); } catch (e) { } });
      }
      else if (a === 'tsnz') {
        var until = id === '3h' ? nowPlus(3 * 3600e3) : HB.addDays(HB.today(S), id === 'week' ? 7 : 1) + 'T06:00';
        LS.saveItem(S, 'todo', { id: todoOpen, snooze: until }); save(); toast('Hidden until ' + whenLabel(until));
      }
      else if (a === 'tunsnz') { LS.saveItem(S, 'todo', { id: id, snooze: '' }); save(); }
      else if (a === 'tlatershow') todoLater = !todoLater;
      else if (a === 'tdonex') {
        it = HB.findItem(S, 'todo', id);
        if (it.done) { HB.unfinish(S, id); save(); }
        else {
          var nm = it.name; HB.finish(S, id, { day: d }); save(); todoOpen = null; anim = true;
          toastUndo(nm + ' done', function () { try { HB.unfinish(S, id, { day: d }); save(); render(); } catch (e) { } });
        }
      }
      else if (a === 'hnew') { resetForms(); habEdit = 'new'; }
      else if (a === 'hedit') { if (HB.findItem(S, 'habit', id)) { resetForms(); press = null; todoOpen = null; habOpen = id; anim = true; } }
      else if (a === 'hcancel' || a === 'tcancel') resetForms();
      else if (a === 'tmday' && todoOpen) {
        var tmd = HB.findItem(S, 'todo', todoOpen); if (!tmd) return true;
        var mdl = (tmd.monthDays || []).slice(), mix = mdl.indexOf(+id); if (mix >= 0) mdl.splice(mix, 1); else mdl.push(+id);
        var fmd = { id: tmd.id, monthDays: mdl.sort(function (x, y) { return (x || 32) - (y || 32); }) }; todoStart(tmd, fmd);
        LS.saveItem(S, 'todo', fmd); save(); keepInputs(); todoDueShown(); return true;
      }
      else if (a === 'tmday') {
        var md0 = todoForm.mdays === undefined ? ((HB.findItem(S, 'todo', todoEdit) || {}).monthDays || []).slice() : todoForm.mdays, mv = +id, mi = md0.indexOf(mv);
        if (mi >= 0) md0.splice(mi, 1); else md0.push(mv);
        todoForm.mdays = md0; keepInputs(); return true;
      }
      else if (a === 'hremadd' || a === 'hremdel') {
        var rr = readRem();
        if (a === 'hremdel') rr.splice(+id, 1);
        else { var lastR = rr.filter(function (m) { return m >= 0; }).pop(), todR = { morning: 480, afternoon: 780, evening: 1200 }[val('hf-tod')] || 540; rr.push(lastR === undefined ? todR : Math.min(1439, lastR + 120)); }
        habitForm.rem = rr; remRedraw(); if (habOpen) habitSave(true); return true;
      }
      else if (a === 'hwday') {
        var bitn = 1 << +id.slice(1);
        if (id[0] === 'h') { var hm = habitForm.mask === undefined ? HB.habit(HB.findItem(S, 'habit', habEdit) || {}).days : habitForm.mask; habitForm.mask = hm ^ bitn; if (habOpen) habitSave(true); }
        else if (todoOpen) { var tw = HB.findItem(S, 'todo', todoOpen); if (tw) { var fwd = { id: tw.id, days: ((tw.days || 127) ^ bitn) || 127 }; todoStart(tw, fwd); LS.saveItem(S, 'todo', fwd); save(); keepInputs(); todoDueShown(); return true; } }
        else { var tm = todoForm.mask === undefined ? ((HB.findItem(S, 'todo', todoEdit) || {}).days || 127) : todoForm.mask; todoForm.mask = tm ^ bitn; }
        keepInputs(); return true;
      }
      else if (a === 'hffocus') {
        habitForm.focus = !(habitForm.focus === undefined ? !!(S.focus && S.focus.id && S.focus.id === habEdit) : habitForm.focus);
        if (habOpen) habitSave(true);
        keepInputs(); return true;
      }
      else if (a === 'hfavoid' || a === 'hfess') {
        var H0 = HB.findItem(S, 'habit', habEdit) || {}, k = a === 'hfavoid' ? 'avoid' : 'ess';
        habitForm[k] = !(habitForm[k] === undefined ? !!(k === 'avoid' ? H0.avoid : H0.essential) : habitForm[k]);
        if (habOpen) habitSave(true);
        keepInputs(); return true;
      }
      else if (a === 'hsave') { if (!habitSave(false)) return true; resetForms(); toast('Habit saved'); }
      else if (a === 'harchive') {
        var hid = habEdit || id, Ha = HB.findItem(S, 'habit', hid); if (!Ha) return true;
        LS.saveItem(S, 'habit', { id: hid, archived: !Ha.archived }); save();
        if (!Ha.archived) { habOpen = null; resetForms(); anim = true; toastUndo(Ha.name + ' archived', function () { try { LS.saveItem(S, 'habit', { id: hid, archived: false }); save(); render(); } catch (e) { } }); }
      }
      else if (a === 'hdelete') {
        // No "are you sure": Undo brings it back for a few seconds, and its history stays in the log either way.
        var hdId = habEdit || id, Hd = HB.findItem(S, 'habit', hdId); if (!Hd) return true;
        var keepH = JSON.parse(JSON.stringify(Hd)); delete keepH.mod;
        if (timerOn(hdId)) delete S.htimer;
        LS.dropItem(S, 'habit', hdId); if (habOpen === hdId) habOpen = null; resetForms(); press = null; save(); anim = true;
        toastUndo(Hd.name + ' deleted', function () { try { LS.saveItem(S, 'habit', keepH); save(); render(); } catch (e) { } });
      }
      else if (a === 'tlist') todoList = id || '';
      else if (a === 'tlistdel') {
        // Deleting a list never deletes its to-dos: they move to the plain To-do list, and Undo puts both back.
        var Ld = HB.findItem(S, 'list', id); if (!Ld) return true;
        var keep = JSON.parse(JSON.stringify(Ld)), moved = LS.items(S, 'todo').filter(function (t) { return t.list === id; }).map(function (t) { return t.id; });
        moved.forEach(function (tid) { LS.saveItem(S, 'todo', { id: tid, list: '' }); });
        LS.dropItem(S, 'list', id); if (todoList === id) todoList = ''; listsOpen = true; save();
        toastUndo('Deleted ' + Ld.name + (moved.length ? ' · ' + moved.length + (moved.length === 1 ? ' to-do' : ' to-dos') + ' moved to To-do' : ''), function () {
          LS.saveItem(S, 'list', keep); moved.forEach(function (tid) { if (HB.findItem(S, 'todo', tid)) LS.saveItem(S, 'todo', { id: tid, list: id }); }); save(); render();
        });
      }
      else if (a === 'tdone' && pressGuard()) return true;
      else if (a === 'tdone') { var t = HB.findItem(S, 'todo', id); if (t.done) HB.unfinish(S, id); else HB.finish(S, id, { day: d }); save(); }
      else if (a === 'tundo') { HB.unfinish(S, id); save(); }
      else if (a === 'tnew') { resetForms(); todoEdit = 'new'; }
      else if (a === 'tedit') { if (HB.findItem(S, 'todo', id)) { resetForms(); press = null; habOpen = null; todoOpen = id; anim = true; } }
      else if (a === 'tquick') {
        var q = val('tquick'); if (!q) { toast('Write the to-do first'); return true; }
        // "Call Sam tomorrow 5pm": the date and time at the end become the due date and a reminder.
        var Q = HB.parseQuick(q, HB.today(S)), nt = { name: Q.name, list: todoList };
        if (Q.due) nt.due = Q.due;
        if (Q.time >= 0) { nt.time = Q.time; nt.remind = true; }
        var made = LS.saveItem(S, 'todo', nt); save();
        if (Q.time >= 0) askNotify();
        var whenT = Q.due ? (Q.due === HB.today(S) ? 'today' : Q.due === HB.addDays(HB.today(S), 1) ? 'tomorrow' : nice(Q.due)) + (Q.time >= 0 ? ', ' + clock(hm2(Q.time)) : '') : '';
        if (whenT) toastUndo('Added for ' + whenT, function () { try { LS.saveItem(S, 'todo', { id: made.id, due: '', time: -1, remind: false }); LS.saveItem(S, 'todo', { id: made.id, name: q }); save(); render(); } catch (e) { } }, 'Keep as typed');
        else toast('Added');
      }
      else if (a === 'tnewlist' || a === 'tnewcheck') { var ln = val('tnewlist'); if (!ln) { toast('Name the list first'); return true; } todoList = LS.saveItem(S, 'list', { name: ln, type: a === 'tnewcheck' ? 'checklist' : 'tasks' }).id; save(); }
      else if (a === 'tfremind' || a === 'tffrom' || a === 'tfquest' || a === 'tfflag') {
        var key = { tfremind: 'remind', tffrom: 'fromCompletion', tfquest: 'quest', tfflag: 'flagged' }[a];
        if (todoOpen && todoEdit !== 'new') { var tt = HB.findItem(S, 'todo', todoOpen); if (tt) { var ch = { id: tt.id }; ch[key] = !tt[key]; LS.saveItem(S, 'todo', ch); save(); if (ch.remind) askNotify(); } keepInputs(); return true; }
        todoForm.flags[key] = !todoForm.flags[key]; keepInputs(); return true;
      }
      else if (a === 'tsave') {
        var tf = readTodoForm(); if (!tf.name) { toast('Write the to-do first'); return true; }
        if (!tf.id) delete tf.id;
        if (tf.quest) tf.due = '';
        if ((tf.repeat !== 'none' || tf.time >= 0) && !tf.due && !tf.quest) tf.due = HB.firstDue(tf, HB.today(S));
        LS.saveItem(S, 'todo', tf); resetForms(); save(); toast('To-do saved');
        if (tf.remind) askNotify();
      }
      else if (a === 'tsnooze') { LS.saveItem(S, 'todo', { id: todoEdit, snooze: LS.localStamp(new Date(Date.now() + 3 * 3600e3)) }); resetForms(); save(); toast('Back in 3 hours'); }
      else if (a === 'tdelete') {
        // No "are you sure": Undo brings it back for a few seconds.
        var tdId = id || todoOpen || todoEdit, Td = HB.findItem(S, 'todo', tdId); if (!Td) return true;
        var keepT = JSON.parse(JSON.stringify(Td)); delete keepT.mod;
        LS.dropItem(S, 'todo', tdId); if (todoOpen === tdId) { todoOpen = null; anim = true; } resetForms(); press = null; save();
        toastUndo('Deleted ' + Td.name, function () { try { LS.saveItem(S, 'todo', keepT); save(); render(); } catch (e) { } });
      }
      // The long-press menu on a row: Edit, Tomorrow (a to-do) or Skip today (a habit), Delete.
      else if (a === 'tpmore' || a === 'hpmore') { press = { kind: a[0], id: id, t: Date.now() }; }
      else if (a === 'tpclose') press = null;
      else if (a === 'ttomorrow') {
        var Tm = HB.findItem(S, 'todo', id); if (!Tm) return true;
        var was0 = { due: Tm.due || '', snooze: Tm.snooze || '' }, tmr = HB.addDays(HB.today(S), 1);
        LS.saveItem(S, 'todo', { id: id, due: tmr, snooze: '' }); press = null; save();
        toastUndo('Moved to tomorrow', function () { try { LS.saveItem(S, 'todo', { id: id, due: was0.due, snooze: was0.snooze }); save(); render(); } catch (e) { } });
      }
      else if (a === 'hpskip') { var Hp = HB.habit(HB.findItem(S, 'habit', id)); HB.skip(S, id, d, (Hp.skips || []).indexOf(d) < 0); press = null; save(); }
      else return false;
    } catch (err) { toast(err.message); return true; }
    haptic(); render(anim); return true;
  }
  // Re-render a form without losing what was typed.
  function keepInputs(quiet) {
    var keep = {};
    [].forEach.call(document.querySelectorAll('#view input, #view select, #view textarea'), function (el) { if (el.id) keep[el.id] = el.type === 'checkbox' || el.type === 'radio' ? { on: el.checked } : el.value; });
    if (!quiet) haptic();
    render();
    Object.keys(keep).forEach(function (k) {
      var el = document.getElementById(k); if (!el) return;
      if (typeof keep[k] === 'object') { el.checked = keep[k].on; return; }
      // A word typed after "Other…" is not in the dropdown yet: add it so it survives the redraw.
      if (el.tagName === 'SELECT' && keep[k] && ![].some.call(el.options, function (o) { return o.value === keep[k]; })) { var o = document.createElement('option'); o.value = o.textContent = keep[k]; el.insertBefore(o, el.lastChild); }
      el.value = keep[k];
    });
  }

  /* ---------- ring ---------- */
  function refreshNative() {
    if (!hasNative()) return;
    try { ringInfo = call('ringStatus'); } catch (e) { ringInfo = null; }
    try { gh = call('githubGet'); } catch (e) { gh = null; }
  }
  /* The body weight behind the ring's calorie estimates. 0.83: the newer of the last weight in the log and the weight
     typed in ring settings, so logging a weight is enough. Before, the estimate stayed on the default 165 lb (or on a
     weight typed months ago) until "Use ... from the log" was tapped on the Goals page. A weight typed on the same day
     as a logged one wins, since someone chose it. Returns { kg, from: 'log' | 'typed' | 'default', day }. */
  function calWeight() {
    var w = LS.ofType(S, 'weight').filter(function (e) { return e.day <= today() && e.kg > 0; }).pop();
    var typed = S.goals && S.goals.weightLb > 0 ? { kg: S.goals.weightLb * 0.4536, from: 'typed', day: S.weightDate || '' } : null;
    if (w && (!typed || w.day > typed.day)) return { kg: w.kg, from: 'log', day: w.day };
    // A weight taken from the log by the old button is the log's, and says so.
    if (typed && w && w.day === typed.day && Math.abs(w.kg - typed.kg) < 0.05) typed.from = 'log';
    return typed || { kg: 165 * 0.4536, from: 'default', day: '' };
  }
  function weightLb() { return Math.round(calWeight().kg / 0.4536 * 10) / 10; }
  // A weight in the units the person reads: "179.4 lb" or "81.4 kg".
  function wShown(kg) { return toShow({ unit: 'kg' }, kg) + ' ' + LS.shownUnit('kg', S.units); }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return 'just now'; if (m < 60) return m + ' minutes ago';
    var h = Math.round(m / 60); if (h < 36) return h + (h === 1 ? ' hour ago' : ' hours ago');
    return Math.round(h / 24) + ' days ago';
  }
  /* Ring setup is five short steps, one screen each, and where you are is saved as you go (S.ringSetup), so leaving
     Lumen to open the phone's Bluetooth settings or the maker's app info brings you back to the same step.
     Lumen only reports what it can really check: Bluetooth on, its own permission, and pairings the phone has saved. */
  var RSTEPS = ['Forget', 'Close app', 'Charger', 'Pair', 'Save key'], ringStage = 0, ringTries = 0;
  function rsetup() { var r = S.ringSetup; if (!r || typeof r !== 'object' || !Array.isArray(r.pre)) r = S.ringSetup = { step: 0, pre: [false, false] }; r.step = Math.max(0, Math.min(5, Math.round(+r.step) || 0)); return r; }
  function ringWizardOn() { var r = ringInfo; return hasNative() && !!S.ringSetup && rsetup().step > 0 && !(r && r.paired && r.keySaved); }
  function ringChecks() { try { return hasNative() ? call('ringChecks') || {} : {}; } catch (e) { return {}; } }
  function ringStageOf(m) {
    m = String(m || '');
    if (/Turning on ring measurements|Starting sync|Reading the ring|Saving ring readings/.test(m)) return 3;
    if (/Setting up ring replies|Giving the ring|Signing in|Resuming setup/.test(m)) return 2;
    if (/Connecting|Pairing over Bluetooth/.test(m)) return 1;
    return 0;
  }
  function stepper(now, kind) {
    return '<div class="rsteps" role="img" aria-label="Step ' + now + ' of 5: ' + RSTEPS[now - 1] + '">' + RSTEPS.map(function (l, i) {
      var n = i + 1, cls = n < now ? 'done' : n === now ? (kind || 'now') : '';
      return (i ? '<i' + (n <= now ? ' class="done"' : '') + '></i>' : '') + '<span class="' + cls + '"><b>' + (n < now ? ic('check') : n) + '</b><em>' + l + '</em></span>';
    }).join('') + '</div>';
  }
  function rhero(icon, color) { return '<div class="rhero c-' + color + '">' + ic(icon) + '</div>'; }
  function rhead(n, title, text, kind) {
    return '<div class="rtext"><span class="kicker ' + (kind === 'err' ? 'bad' : 'aq') + '">Step ' + n + ' of 5' + (kind === 'err' ? ' · didn\'t finish' : n === 5 ? ' · last one' : '') + '</span><h2>' + title + '</h2><p class="muted">' + text + '</p></div>';
  }
  function live(state, title, sub, right) {
    var lead = state === 'done' ? '<span class="tick sm done">' + ic('check') + '</span>' : state === 'now' ? '<span class="spin" aria-hidden="true"></span>' : state === 'bad' ? '<span class="tick sm badx">' + ic('close') + '</span>' : state === 'ask' ? '<span class="tick sm ask">?</span>' : '<span class="tick sm"></span>';
    return '<div class="hrow rlive ' + state + '">' + lead + '<span class="k"><b>' + title + '</b>' + (sub ? '<i>' + sub + '</i>' : '') + '</span>' + (right || '') + '</div>';
  }
  function chargerArt() {
    return '<div class="rart"><svg viewBox="0 0 220 120" aria-hidden="true"><path d="M150 40a34 34 0 0 1 0 44M163 28a52 52 0 0 1 0 68M70 40a34 34 0 0 0 0 44M57 28a52 52 0 0 0 0 68" fill="none" stroke="var(--sk-a1)" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>' +
      '<rect x="78" y="88" width="64" height="14" rx="7" fill="rgba(255,255,255,.16)" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/><rect x="100" y="70" width="20" height="20" rx="6" fill="rgba(255,255,255,.12)" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>' +
      '<ellipse cx="110" cy="52" rx="24" ry="27" fill="none" stroke="var(--sk-soft)" stroke-width="7"/><circle cx="110" cy="95" r="2.5" fill="var(--sk-a1)"/></svg></div>';
  }
  // What most likely went wrong, in the order worth checking, from the message the phone gave.
  function ringCauses(msg, ck) {
    var m = String(msg || ''), btOk = ck.bt !== false, permOk = ck.perm !== false, bonded = ck.bonded;
    var app = ['ask', 'The maker\'s app is closed', 'If it is running it takes the ring\'s connection first. Force stop it.', '<button class="chip sm aq" data-act="rsapp">App info</button>'];
    var charger = ['ask', 'Ring on its charger, charger plugged in', 'The charger light should be on, the ring next to the phone.'];
    var reset = ['ask', 'Ring was factory reset', 'And not set up again in the maker\'s app.'];
    var bt = [btOk ? 'done' : 'bad', btOk ? 'Bluetooth is on' : 'Bluetooth is off', btOk ? 'Lumen checked.' : 'Turn it on, then try again.', btOk ? '' : '<button class="chip sm aq" data-act="rsbt">Settings</button>'];
    var perm = [permOk ? 'done' : 'bad', permOk ? 'Nearby devices allowed' : 'Nearby devices not allowed', permOk ? 'Lumen checked.' : 'Lumen asks when you try again. If Android stays quiet, allow it in the phone\'s settings for Lumen.'];
    var bond = bonded === undefined ? ['ask', 'No old pairing on this phone', 'In Bluetooth settings, forget the ring if it is listed.', '<button class="chip sm aq" data-act="rsbt">Settings</button>'] :
      bonded > 0 ? ['bad', 'The phone still has a ring pairing saved', 'Forget it in Bluetooth settings.', '<button class="chip sm aq" data-act="rsbt">Settings</button>'] : ['done', 'No old ring pairing on this phone', 'Lumen checked.'];
    if (/remembers this ring/.test(m)) return { title: 'The phone still remembers the ring', text: 'The pairing it saved before the reset no longer fits. Forget the ring in the phone\'s Bluetooth settings, then try again.', items: [['bad', 'An old pairing is in the way', 'Tap the gear next to the ring, then Forget.', '<button class="chip sm aq" data-act="rsbt">Settings</button>'], bt] };
    if (/Bluetooth is off|no Bluetooth/.test(m)) return { title: 'Bluetooth is off', text: 'Nothing changed on the ring. Turn Bluetooth on, then try again.', items: [['bad', 'Bluetooth is off', 'Turn it on in the phone\'s settings.', '<button class="chip sm aq" data-act="rsbt">Settings</button>']] };
    if (/Nearby devices/.test(m) && !/scan for the ring/.test(m)) return { title: 'Lumen needs Nearby devices', text: 'That is Android\'s name for the permission to use Bluetooth. Lumen never uses it for location.', items: [perm, bt] };
    if (/More than one ring/.test(m)) return { title: 'More than one ring is nearby', text: 'Lumen won\'t guess which one to set up. Move other rings well away, then try again.', items: [charger] };
    if (/paused Bluetooth scanning/.test(m)) return { title: 'Android paused the search', text: 'After several tries in a row Android makes apps wait. Give it a minute, then try again.', items: [charger, app] };
    if (/Pair prompt|wasn't completed/.test(m)) return { title: 'The phone\'s Pair prompt wasn\'t accepted', text: 'Android asks once whether to pair with the ring. Keep Lumen open and tap Pair when it shows.', items: [charger, bond] };
    if (/refused pairing|didn't keep/.test(m)) return { title: 'The ring didn\'t take Lumen\'s key', text: 'A ring only accepts a new key while it is factory reset.', items: [reset, app, charger] };
    if (/No ring found|scan for the ring/.test(m)) return { title: 'Lumen couldn\'t find the ring', text: 'Nothing changed on the ring, and steps 1 to 3 are still done. Check these, most likely first.', items: [app, charger, reset, bt, perm, bond] };
    return { title: 'Pairing didn\'t finish', text: 'Check these, then try again. Your earlier steps are still done.', items: [charger, app, bt, bond] };
  }
  function causeCard(c) { return '<div class="glass card hlist">' + c.items.map(function (x) { return live(x[0], esc(x[1]), esc(x[2]), x[3] || ''); }).join('') + '</div>'; }
  function ringCard() {
    var r = ringInfo, h = '<div id="ring" class="rwrap">';
    if (!hasNative()) return h + '<div class="glass card"><h2>Ring <span class="pill">App only</span></h2><p class="muted small">Ring setup and sync work in the Lumen app on your phone.</p></div></div>';
    var status = '<p class="small" id="ringmsg" role="status">' + esc(ringBusy ? ringMsg : ringError || ringMsg) + '</p>';
    if (r && r.paired) {
      var b = r.battery !== undefined && r.battery >= 0 ? r.battery : null, fresh = !!S.ringSetup && !r.keySaved;
      if (fresh) h += stepper(5);
      h += '<div class="glass card rpaired"><div class="hrow"><span class="tick done lg">' + ic('check') + '</span><span class="k"><b>Ring paired</b><i>' + (ringBusy ? '<span id="ringmsg" role="status">' + esc(ringMsg || 'Syncing') + '</span>' : (r.pendingTransfer ? 'Readings received · save pending' : r.lastSync ? 'Synced ' + esc(ago(r.lastSync)) : 'Not synced yet') + (b !== null ? '<s></s>battery ' + b + '%' : '')) + '</i></span></div>' +
        (ringBusy ? '<div class="cbar thin busy"><i></i></div>' : '') + (!ringBusy && ringError ? '<p class="small bad" role="status" style="margin-top:10px">' + esc(ringError) + '</p>' : '') +
        '<button class="btn' + (fresh ? ' ghost' : '') + '" data-act="ringsync"' + (ringBusy ? ' disabled' : '') + '>' + ic('sync') + (ringBusy ? 'Syncing…' : 'Sync now') + '</button></div>';
      if (r.handback) {
        h += '<div class="rnote warn">' + ic('alert') + '<p><b>Reset sent to the ring ' + esc(ago(r.handback)) + '.</b> It should now be back in its factory state, ready for the maker\'s app.</p></div>' +
          '<div class="glass card hlist">' + live('todo', 'Forget the ring in Bluetooth settings', 'The pairing this phone saved no longer fits the ring.', '<button class="chip sm aq" data-act="rsbt">Settings</button>') +
          live('todo', 'Set the ring up in the maker\'s app', 'Ring on its charger, next to the phone.') +
          live('todo', 'Then forget it here', 'Under More options. Your saved days stay in Lumen.') + '</div>' +
          '<p class="small muted rfoot">If the maker\'s app can\'t find the ring, the reset may not have happened. Tap Sync now: if Lumen still reaches the ring, nothing changed and you can try again.</p>';
      }
      if (!r.keySaved) {
        h += rhero('key', 'aqua') + (fresh ? rhead(5, 'Save the ring\'s key', 'The ring now answers only to a key kept inside Lumen. If Lumen is uninstalled or its data is cleared, the ring stays locked until it is factory reset again.') :
          '<div class="rtext"><h2>Save the ring\'s key</h2><p class="muted">The ring answers only to a key kept inside Lumen. If Lumen is uninstalled or its data is cleared, the ring stays locked until it is factory reset again.</p></div>') +
          '<div class="glass card hlist">' + live('todo', 'Save it to a private file', 'It lets Lumen back into the ring after a reinstall.') + live('done', 'Never part of an export or backup', 'The key only leaves Lumen when you save it here.') + '</div>' +
          '<button class="btn" data-act="ringkeysave">' + ic('key') + 'Save ring key</button><p class="small muted rfoot">Lumen keeps asking here until the key is saved.</p>';
      } else {
        h += '<div class="glass card slist">' + setLine('key', 'teal', 'Ring key saved', 'Keep that file private. Tap to save it again.', 'ringkeysave') + '</div>';
      }
      h += '<div class="glass card fold1"><details class="more"><summary>More options</summary><label class="field"><span>Your weight for calorie estimates <i>lb</i></span><input id="wlb" type="number" inputmode="decimal" min="60" max="500" value="' + esc(weightLb()) + '"></label>' +
        '<p class="hint">Lumen syncs when you open it. Open it at least every few days so the ring\'s memory doesn\'t fill up. Steps aren\'t available from the ring yet, so activity uses active calories.</p>' +
        '<button class="btn ghost" data-act="ringlog">Share the ring log</button>' +
        '<div class="subsec"><h2>Going back to the maker\'s app?</h2><p class="hint first">Their app can\'t reset a ring that holds Lumen\'s key, so Lumen has to reset it for you. Hand the ring back first, then forget it here. The reset is proven on Ring 4, not yet on Ring 5: if the maker\'s app still can\'t find a Ring 5 afterwards, contact Oura support.</p>' +
        '<button class="btn ghost" data-act="ringhandback"' + (ringBusy ? ' disabled' : '') + '>Hand the ring back</button>' +
        '<button class="btn danger" data-act="ringforget"' + (ringBusy ? ' disabled' : '') + '>Forget this ring</button></div></details></div>';
      return h + '</div>';
    }
    var ck = ringChecks();
    if (r && r.pendingPair) {
      h += stepper(4, ringBusy ? 'now' : 'hold');
      if (ringBusy) return h + chargerArt() + rhead(4, 'Pairing with your ring', 'Keep the ring on its charger, next to the phone. If the phone asks to pair, tap <b>Pair</b>.') + pairingLive() + '</div>';
      h += rhero('ringi', 'peri') + '<div class="rtext center"><span class="tag peri">Setup paused at step 4</span><h2>Pick up where you left off</h2><p class="muted">Lumen saved a key for this ring, but the pairing wasn\'t confirmed. Put the <b>same ring</b> on its charger next to the phone and resume.</p></div>' +
        '<div class="rnote warn">' + ic('alert') + '<p><b>Don\'t reset or forget the ring to retry.</b> If it already took the key, starting over would mean another factory reset.</p></div>';
      if (ringError) h += '<div class="glass card hlist">' + live('bad', 'Last try: ' + esc(ringCauses(ringError, ck).title.toLowerCase()), esc(ringError)) + live(ck.bt === false ? 'bad' : 'done', ck.bt === false ? 'Bluetooth is off' : 'Bluetooth is on', ck.bt === false ? 'Turn it on, then resume.' : 'Lumen checked.') + '</div>';
      else h += '<div class="glass card hlist">' + live('done', 'Key saved in Lumen', 'It is reused, never replaced, when you resume.') + live('todo', 'Confirm the pairing', 'Resumes here.') + '</div>';
      h += '<button class="btn" data-act="ringresume">Resume pairing</button>' +
        '<details class="more rmore"><summary>More options</summary><p class="muted small">If resuming keeps failing with the ring on its charger next to the phone, you can start setup over. Lumen then deletes the key it saved for this ring. A ring that already took that key will need another factory reset before it can pair again.</p>' +
        '<button class="btn danger" data-act="ringrestart">Start setup over</button><button class="linkbtn rback" data-act="ringlog">Share the ring log</button></details>';
      return h + '</div>';
    }
    var rs = rsetup(), st = rs.step > 4 ? 4 : rs.step;
    if (st === 0) {
      h += rhero('ringi', 'aqua') + '<div class="rtext center"><h2>Pair your ring with Lumen</h2><p class="muted">Lumen reads the ring directly over Bluetooth, with no maker account. Five short steps, about five minutes.</p></div>' +
        '<div class="kicker rkick">Do these two first</div><div class="glass card hlist">' +
        [['One last sync, then ask for your data export', 'Sync in the maker\'s app. The export is requested on the maker\'s website and can take days to arrive; Lumen can import it later.'], ['Factory reset the ring', 'In the maker\'s app, while it is still connected to the ring and before you forget anything in Bluetooth. Don\'t set the ring up there again.']].map(function (x, i) {
          return '<button class="hrow asbtn" data-act="rspre" data-id="' + i + '" role="checkbox" aria-checked="' + (rs.pre[i] ? 'true' : 'false') + '"><span class="tick sq' + (rs.pre[i] ? ' done' : '') + '">' + (rs.pre[i] ? ic('check') : '') + '</span><span class="k"><b>' + x[0] + '</b><i>' + x[1] + '</i></span></button>'; }).join('') + '</div>' +
        '<div class="rnote">' + ic('info') + '<p>After this the ring works with Lumen <b>instead of</b> the maker\'s app. The maker\'s terms don\'t allow it, so it may affect the warranty.</p></div>' +
        '<div class="rnote warn">' + ic('alert') + '<p><b>Going back later:</b> Lumen can factory reset the ring for you (Hand the ring back, under More options). That reset is proven on Ring 4 but not yet on Ring 5. If it doesn\'t take on a Ring 5, only Oura support can reset it, because the maker\'s app can\'t reach a ring that holds Lumen\'s key.</p></div>' +
        '<button class="btn" data-act="rsstart"' + (rs.pre[0] && rs.pre[1] ? '' : ' disabled') + '>Start setup</button>' + (rs.pre[0] && rs.pre[1] ? '' : '<p class="small muted rfoot">Tick both boxes above to start.</p>') +
        '<details class="more rmore"><summary>Paired this ring with Lumen before?</summary><p class="muted small">If you saved the ring\'s key to a file, restore it here. The ring does not need a reset. Put it on its charger next to the phone first.</p><button class="btn ghost" data-act="ringkeyrestore"' + (ringBusy ? ' disabled' : '') + '>Restore ring key</button></details>';
      return h + '</div>';
    }
    var back = '<button class="linkbtn rback" data-act="rsprev">' + (st === 1 ? 'Back to the start' : 'Go back a step') + '</button>';
    if (st === 1) {
      var bs = ck.bt === false ? '<div class="rnote warn">' + ic('alert') + '<p>Bluetooth is off. Turn it on to see the phone\'s saved devices.</p></div>' :
        ck.bonded > 0 ? '<div class="rnote warn">' + ic('alert') + '<p>This phone still has a pairing saved that looks like a ring.</p></div>' :
        ck.bonded === 0 ? '<div class="rnote good">' + ic('check') + '<p>Lumen sees no saved pairing that looks like a ring. If the ring is in the list under another name, forget it anyway.</p></div>' :
        '<div class="rnote">' + ic('info') + '<p>Lumen can\'t see the phone\'s saved pairings until it is allowed Nearby devices, which it asks for at step 4. Look through the list yourself.</p></div>';
      h += stepper(1) + rhero('bt', 'peri') + rhead(1, 'Forget the old Bluetooth pairing', 'An old pairing on this phone blocks the new one. In Bluetooth settings, tap the gear next to the ring and choose Forget. If the ring isn\'t listed, there is nothing to do.') +
        '<div class="glass card rlook"><span class="small muted">What to look for</span><div class="rdev">' + ic('ringi') + '<span class="k"><b>Your ring</b><i>Saved device</i></span><span class="gearhint">' + ICON.gear + '</span></div><div class="rthen"><span class="small muted">then</span><span class="tag aq">Forget</span></div></div>' + bs +
        '<button class="btn" data-act="rsbt">' + ic('bt') + 'Open Bluetooth settings</button><button class="btn ghost" data-act="rsnext">' + (ck.bonded > 0 ? 'It\'s forgotten, next step' : 'Done, next step') + '</button>' + back;
    } else if (st === 2) {
      h += stepper(2) + rhero('stop', 'rose') + rhead(2, 'Force stop the maker\'s app', 'If it is running, it takes the ring\'s connection before Lumen can. Open its App info and tap Force stop. Don\'t open it again until setup is finished.') +
        '<div class="rnote">' + ic('info') + '<div><p>Lumen can\'t tell whether another app is running, so this one is on you. Already uninstalled it? Go straight on.</p>' +
        '<p>To keep it from reaching for the ring later, also turn off its <b>Nearby devices</b> permission on the same screen, or disable the app.</p></div></div>' +
        '<button class="btn" data-act="rsapp">Open the maker\'s App info</button><button class="btn ghost" data-act="rsnext">Done, next step</button>' + back;
    } else if (st === 3) {
      h += stepper(3) + chargerArt() + rhead(3, 'Put the ring on its charger', 'Plug the charger in and set the ring on it, right next to this phone. The charger light should come on. Leave it there until setup is finished.') +
        '<button class="btn" data-act="rsnext">It\'s on the charger, next step</button>' + back;
    } else if (ringBusy) {
      h += stepper(4) + chargerArt() + rhead(4, 'Pairing with your ring', 'Keep the ring on its charger, next to the phone. If the phone asks to pair, tap <b>Pair</b>.') + pairingLive();
    } else if (ringError) {
      var c = ringCauses(ringError, ck);
      h += stepper(4, 'err') + rhead(4, esc(c.title), esc(c.text), 'err') + causeCard(c) + '<p class="small muted rfoot">' + (ringTries > 1 ? 'Tried ' + ringTries + ' times. ' : '') + 'What the phone said: ' + esc(ringError) + '</p>' +
        '<button class="btn" data-act="rsretry">' + ic('sync') + 'Try again</button><button class="linkbtn rback" data-act="ringlog">Share the ring log</button>' + back;
    } else {
      h += stepper(4) + chargerArt() + rhead(4, 'Pair the ring', 'Lumen looks for the ring, asks the phone to pair with it, and gives the ring a new key. Allow Nearby devices if Android asks, and tap <b>Pair</b> when the phone shows its prompt.') +
        '<div class="glass card hlist">' + live('done', 'Old pairing forgotten', '') + live('done', 'Maker\'s app force stopped', '') + live('done', 'Ring on its charger', '') + '</div>' +
        '<button class="btn" data-act="ringpair">Pair now</button>' + back;
    }
    return h + '</div>';
  }
  function pairingLive() {
    var s = ringStage, rows = [['Finding your ring', 'Found your ring'], ['Pairing with the phone', 'Phone pairing confirmed'], ['Giving the ring its new key', 'Ring has its new key'], ['Turning on measurements', 'Measurements on']];
    return '<div class="glass card hlist">' + rows.map(function (x, i) {
      return live(i < s ? 'done' : i === s ? 'now' : 'todo', i < s ? x[1] : x[0], i === s ? '<span id="ringmsg" role="status">' + esc(ringMsg) + '</span>' : '');
    }).join('') + '</div><p class="small muted rfoot">This can take a minute. Don\'t lift the ring.</p>';
  }
  function ringSetupAct(a, id) {
    var rs = rsetup();
    try {
      if (a === 'rspre') rs.pre[+id ? 1 : 0] = !rs.pre[+id ? 1 : 0];
      else if (a === 'rsstart') { if (!(rs.pre[0] && rs.pre[1])) return; rs.step = 1; ringError = ''; ringTries = 0; }
      else if (a === 'rsnext') { rs.step = Math.min(4, rs.step + 1); ringError = ''; }
      else if (a === 'rsprev') { rs.step = Math.max(0, Math.min(4, rs.step) - 1); ringError = ''; }
      else if (a === 'rsbt') { var o = call('openBluetooth'); if (o && o.ok === false) toast(o.error || 'Open the phone\'s Bluetooth settings yourself'); return; }
      else if (a === 'rsapp') { var p = call('openAppInfo', { pkg: HC.RING_APP }); if (p && p.ok === false) toast(p.error || 'Could not open it. Is the maker\'s app still installed?'); return; }
      else if (a === 'rsretry') { startPair(); return; }
      else return;
    } catch (e) { toast(e.message); return; }
    save(); haptic(); render(true);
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
    ringBusy = false; ringMsg = ''; ringError = message || 'The ring did not answer. Try again.'; ringEnd = { ok: false };
    refreshNative();
    // The Ring page shows the failure itself, with what to check; a toast on top would only cover it.
    if (!quiet && !(tab === 'data' && setSub === 'ring')) toast(ringError);
    keepInputs(true);
  }
  function startPair() {
    if (!hasNative() || ringBusy) return;
    ringBusy = true; ringError = ''; ringMsg = 'Checking Bluetooth and Nearby devices'; ringStage = 0; ringTries++;
    // Pairing can start from a restored key on the intro screen; show it, and any failure, on the pairing step.
    if (rsetup().step < 4) rsetup().step = 4;
    render();
    ringRequest('ringPair').then(function (o) {
      if (!o || !o.ok) { ringFailure(o && o.error, false); return; }
      ringBusy = false; ringTries = 0;
      // Step 5, saving the key, is all that is left. The step is kept so the Ring page still reads as setup until then.
      rsetup().step = 5; save();
      toast('Ring paired' + (o.battery >= 0 ? ', battery ' + o.battery + '%' : '') + '. Syncing now. Save the ring key when it is done.');
      refreshNative(); ringSync(false);
    });
  }
  // Turn a finished ring transfer into days and save them, then tell the phone it may drop the raw file. Resolves with
  // the number of days updated. Shared by Sync now and the morning summary that runs without a screen.
  // Every batch of night and day numbers passes the same check before it is saved (sources.js): readings that
  // can't be real are left out and noted, never saved. The last 20 left out are kept for the sources card.
  function srcCheck(days, from, label) {
    var r = SR.check(days, from);
    if (r.dropped.length) {
      S.srcDropped = (S.srcDropped || []).concat(r.dropped.map(function (x) { return { day: x.day, k: x.k, v: x.v, from: label || from || 'hc', at: LS.localStamp(new Date()) }; })).slice(-20);
    }
    return r.days;
  }
  // Ring page: where the newest night's numbers came from, by source, and any reading left out lately.
  function sourcesCard() {
    var ds = Object.keys(S.days || {}).filter(function (d) { return S.days[d] && (S.days[d].total !== undefined || S.days[d].hrv !== undefined); }).sort();
    if (!ds.length) return '';
    var d = ds[ds.length - 1], G = SR.bySource(S.days[d], HC.appName), drop = (S.srcDropped || []).filter(function (x) { return x.at >= LS.localStamp(new Date(Date.now() - 14 * 864e5)); });
    var body = G.map(function (g) {
      var t = g.fields.map(function (f, i) { var l = f.label + (f.estimated ? ' (time in bed only)' : ''); return i && /^[A-Z][a-z]/.test(l) ? l.charAt(0).toLowerCase() + l.slice(1) : l; }).join(', ');
      return line(g.source, t);
    }).join('');
    if (drop.length) body += '<p class="small muted" style="margin-top:10px">Left out in the last 2 weeks, because they can\'t be real: ' + esc(drop.slice(-4).map(function (x) { return (SR.FIELDS[x.k] ? SR.FIELDS[x.k][0].toLowerCase() : x.k) + ' ' + x.v + ' (' + nice(x.day, true) + ')'; }).join(', ')) + '.</p>';
    return '<div class="glass card fold1"><details class="more"><summary>Where the numbers come from · ' + esc(nice(d, true)) + '</summary>' + body +
      tierNote(S.days[d]) +
      '<p class="small muted" style="margin-top:10px">The ring read directly, Health Connect, the ring maker\'s export and a Gadgetbridge export all arrive in the same shape and pass the same checks, so switching rings or apps keeps your history comparable. Every score and suggestion is worked out on this phone; no reading is sent to an AI model.</p></details></div>';
  }
  // How far to trust each number the newest night holds (sources.js TIER): one line per tier that is present.
  function tierNote(rec) {
    var by = { act: [], trend: [], soft: [] };
    SR.describe(rec).forEach(function (f) { by[f.tier].push(f.label.toLowerCase()); });
    var names = { act: 'Act on', trend: 'Trends only', soft: 'Rough' };
    var rows = ['act', 'trend', 'soft'].filter(function (t) { return by[t].length; }).map(function (t) {
      return '<p class="small"><b>' + names[t] + ':</b> ' + esc(by[t].join(', ')) + '. <span class="muted">' + esc(SR.TIER_WORDS[t]) + '.</span></p>';
    });
    return rows.length ? '<div class="kicker" style="margin-top:12px">How far to trust them</div>' + rows.join('') : '';
  }
  function applyTransfer(o, rinfo, transfer) {
      return fetch(o.eventsUrl || rinfo.eventsUrl || '/ring/events', { cache: 'no-store' }).then(function (r) {
        if (r.ok === false) throw new Error('Reading file is unavailable. Tap Sync now to retry.');
        return r.text();
      }).then(function (t) {
        // 0.65: only the days the new readings can change are rebuilt: from the midnight a day before the newest
        // reading saved last time. The ring keeps 14 days on the phone, and reading all of it every sync was slow.
        var since = 0, b = +S.ringBuiltTo || 0;
        if (b > 0) { var bd = new Date(b * 1000); since = new Date(bd.getFullYear(), bd.getMonth(), bd.getDate() - 1).getTime() / 1000; }
        var out = RG.build(t, calWeight().kg, since), n = 0, committed = false;
        if ((o.events > 0 || out.events > 0) && !out.dated) throw new Error('Readings arrived but could not yet be matched to dates. Tap Sync now to retry.');
        if (out.dated && Object.keys(out.days).length) {
          var original = S;
          S = Object.assign({}, S, { days: JSON.parse(JSON.stringify(S.days)) });
          dropSample();
          var stepsWas = movedNow();
          n = RG.merge(S.days, srcCheck(out.days, 'ring'));
          // 0.51: daytime stress and restorative time against your own still daytime normal (daytime.js).
          if (DT) Object.keys(out.days).sort().forEach(function (d) { try { DT.apply(S.days, d); } catch (e) { } });
          stepsSeen(stepsWas);
          S.ringSyncs = (S.ringSyncs || 0) + 1;
          if (out.newest > 0) S.ringBuiltTo = Math.min(Math.max(b, Math.round(out.newest)), Math.round(Date.now() / 1000));
          if (!saveNow()) { S = original; cache = {}; throw new Error('Reading data is still on the phone, but Lumen could not save it. Tap Sync now to retry.'); }
          committed = true; cur = null;
        }
        var ack = call('ringSaved', { transfer: transfer, prune: committed });
        if (!(ack && ack.ok)) throw new Error(ack && ack.error || 'The phone could not confirm this save. Tap Sync now to retry.');
        return n;
      });
  }
  function ringSync(quiet, replay) {
    if (!hasNative() || ringBusy) return;
    ringBusy = true; ringError = ''; ringEnd = null; ringMsg = replay ? 'Saving ring readings on this phone' : 'Starting sync';
    if (!quiet || replay) render();
    // A completed transfer survives a WebView/process restart; replay it without reconnecting.
    var received = replay ? Promise.resolve({ ok: true }) : ringRequest('ringSync');
    received.then(function (o) {
      if (!o || !o.ok) { ringFailure(o && o.error, quiet); return; }
      refreshNative();
      var rinfo = ringInfo || {};
      var transfer = rinfo.pendingTransfer;
      if (!transfer) throw new Error('The phone could not confirm this transfer. Tap Sync now to retry.');
      ringMsg = 'Saving ring readings on this phone'; keepInputs(true); // a number half typed on the Ring page stays
      return applyTransfer(o, rinfo, transfer).then(function (n) {
        ringBusy = false; ringEnd = { ok: true, days: n, events: !!o.events };
        ringMsg = n ? 'Ring synced: ' + n + (n === 1 ? ' day' : ' days') + ' updated' : o.events ? 'Ring synced. A night shows once the ring has analysed it.' : 'Ring synced. Nothing new yet.';
        refreshNative(); if (!quiet) toast(ringMsg); keepInputs(true);
      });
    }).catch(function (e) { ringFailure('Could not finish sync: ' + e.message, quiet); }).finally(finishAuto);
  }
  // Replay a kept transfer once per run; if that replay fails, fall back to the normal
  // 30-minute Bluetooth rule so a stuck file can't block new readings forever.
  var replayed = null, autoAt = 0;
  function autoSync() {
    if (blocked) return false;
    if (!ringInfo || !ringInfo.paired || ringInfo.busy) return;
    var p = ringInfo.pendingTransfer;
    if (p && replayed !== p) { replayed = p; ringSync(true, true); return; }
    if (ringInfo.handback) return; // the ring was handed back: only Sync now reaches for it again
    if ((S.workout && !S.workout.endAt) || (breath && breath.running)) return; // the ring is streaming live heart rate
    if (Date.now() - Math.max(ringInfo.lastSync || 0, autoAt) > 30 * 60000) { autoAt = Date.now(); ringSync(true); }
  }

  /* ---------- 0.81 pull to refresh ----------
     Pull down from the top of a screen and Lumen brings itself up to date: it reads the ring (the same sync as
     Settings > Sync now), checks Health Connect, takes in anything tapped on a widget or a reminder, and redraws.
     A small pill under the status bar follows the finger, then says what is happening and how it ended.
     It stays out of forms, sheets, check-ins and a running workout, and out of any screen holding something half
     typed: the redraw at the end would throw that away. The page itself never moves, so nothing under the finger
     shifts and a sheet or a floating button keeps its place. */
  var PTR = { el: document.getElementById('ptr'), txt: document.getElementById('ptr-t'), track: false, on: false, busy: false, ring: false, y0: 0, x0: 0, pull: 0, said: '' };
  var PULL_SLOP = 14, PULL_GO = 92, PULL_MIN_MS = 700;
  // A control the person has changed since the screen was drawn, or is typing in right now.
  function pullDirty() {
    var a = document.activeElement;
    if (a && a !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || '')) return true;
    if (!$view.querySelectorAll) return false;
    return [].some.call($view.querySelectorAll('input, textarea, select'), function (el) {
      if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
      if (el.tagName === 'SELECT') return [].some.call(el.options || [], function (o) { return o.selected !== o.defaultSelected; });
      return el.value !== el.defaultValue;
    });
  }
  function pullPlace() {
    if (blocked || support || overlay() || sheet || dice || press) return false;
    if (panel) return panel === 'time' || panel === 'discover' || panel === 'week';
    if (tab === 'log') { if (flow || logType || logEdit || bulk || bundle || repeatTime || fsearch || voiceRes || (S.workout && !wHide)) return false; }
    else if (tab === 'habits') { if (habOpen || todoOpen || habEdit || todoEdit) return false; }
    else if (tab === 'trends') { if (tCmp || tSearch) return false; }
    else if (tab === 'data') { if (setSub && !(setSub === 'ring' && !ringWizardOn() && !ringBusy)) return false; }
    return !pullDirty();
  }
  function pullPaired() { return hasNative() && !!(ringInfo && ringInfo.paired); }
  function pullSay(t) { PTR.said = t; if (PTR.txt) PTR.txt.textContent = t; }
  function pullState(state) { if (PTR.el) PTR.el.className = state; }
  function pullDraw(pull) {
    var el = PTR.el; if (!el) return;
    // The pill comes down at a little over half the finger's speed, and gives slowly once it is fully out.
    var k = Math.min(1, pull / PULL_GO), over = Math.max(0, pull - PULL_GO);
    el.style.setProperty('--py', Math.round(-64 + 64 * k + 22 * (1 - Math.exp(-over / 90))) + 'px');
    el.style.setProperty('--po', String(Math.min(1, k * 1.6)));
    el.style.setProperty('--turn', Math.round(k * 270) + 'deg');
  }
  function pullHide(after) {
    clearTimeout(PTR.hide);
    PTR.hide = setTimeout(function () { PTR.busy = false; PTR.ring = false; pullState(''); }, after || 0);
  }
  function pullRefresh() {
    PTR.busy = true; PTR.ring = false; PTR.shown = false; PTR.note = ''; ringEnd = null;
    // The pill stays long enough to be read even when there was nothing to do.
    clearTimeout(PTR.wait); PTR.wait = setTimeout(function () { PTR.shown = true; pullSettle(); }, PULL_MIN_MS);
    pullState('busy'); haptic();
    phoneFresh(); refreshNative();
    if (hasNative()) { if (bgNewer()) reloadState(); takeActions(); }
    if (pullPaired()) {
      // The ring can't sync while it is streaming live heart rate to a workout or a breathing session.
      if ((S.workout && !S.workout.endAt) || (breath && breath.running)) PTR.note = 'The ring is busy with your workout';
      else { PTR.ring = true; if (!ringBusy) ringSync(true); }
    }
    hcAuto(true, true);
    pullSay(PTR.ring ? (ringMsg && ringMsg !== 'Starting sync' ? ringMsg : 'Syncing your ring') : hcReading ? 'Checking Health Connect' : 'Refreshing');
    // Settings shows the sync on its ring card as well.
    if (tab === 'data' && PTR.ring) render();
    clearTimeout(PTR.guard);
    PTR.guard = setTimeout(function () { pullSettle(true); }, 180000); // a sync that never reports back does not leave the pill up
    pullSettle();
  }
  // Called whenever a ring sync or a Health Connect read ends (finishAuto), and once right after a pull starts.
  function pullSettle(force) {
    if (!PTR.busy || PTR.done) return;
    if (!force && (ringBusy || hcReading || !PTR.shown)) return;
    clearTimeout(PTR.guard);
    var e = PTR.ring ? ringEnd : null, failed = PTR.ring && (!e || !e.ok);
    if (failed) { pullState('fail'); pullSay('Couldn’t sync the ring'); if (ringError) toast(ringError); }
    else {
      pullState('done');
      pullSay(PTR.note ? PTR.note : !e ? 'Up to date' : e.days ? 'Synced · ' + e.days + (e.days === 1 ? ' day' : ' days') + ' updated' : e.events ? 'Synced' : 'Synced · nothing new');
      // The one result that needs a sentence: readings arrived, but the ring has not finished working out the night.
      if (e && !e.days && e.events) toast('A night shows once the ring has analysed it.');
    }
    // The clocks on the page ("synced 47 minutes ago") move on, unless the person has since started typing somewhere.
    if (!e || !e.days) { try { if (pullPlace()) render(); } catch (x) { } }
    PTR.done = true;
    pullHide(failed || PTR.note ? 1700 : 1200);
    setTimeout(function () { PTR.done = false; }, failed || PTR.note ? 1700 : 1200);
  }
  $view.addEventListener('touchstart', function (e) {
    PTR.track = false; PTR.on = false;
    if (!e.touches || e.touches.length !== 1 || PTR.busy || $view.scrollTop > 0) return;
    if (e.target && e.target.closest && e.target.closest('.pin-grip, input[type=range], .sheetwrap, [data-nopull]')) return;
    if (!pullPlace()) return;
    PTR.track = true; PTR.y0 = e.touches[0].clientY; PTR.x0 = e.touches[0].clientX; PTR.pull = 0;
  }, { passive: true });
  $view.addEventListener('touchmove', function (e) {
    if (!PTR.track || !e.touches || !e.touches.length) return;
    var t = e.touches[0], dy = t.clientY - PTR.y0, dx = t.clientX - PTR.x0;
    if (!PTR.on) {
      // It turned into a scroll, a second finger or a sideways swipe: leave it alone.
      if (e.touches.length > 1 || $view.scrollTop > 0 || dy < -8 || (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy))) { PTR.track = false; return; }
      if (dy < PULL_SLOP) return;
      PTR.on = true; PTR.y0 += PULL_SLOP; dy -= PULL_SLOP; PTR.armed = false;
      clearTimeout(PTR.hide); pullState('pull'); pullSay(pullPaired() ? 'Pull to sync' : 'Pull to refresh');
    }
    PTR.pull = Math.max(0, dy);
    var armed = PTR.pull >= PULL_GO;
    if (armed !== PTR.armed) { PTR.armed = armed; pullState(armed ? 'pull armed' : 'pull'); pullSay((armed ? 'Release to ' : 'Pull to ') + (pullPaired() ? 'sync' : 'refresh')); if (armed) haptic(); }
    pullDraw(PTR.pull);
  }, { passive: true });
  function pullEnd(e) {
    if (!PTR.track) return;
    PTR.track = false;
    if (!PTR.on) return;
    PTR.on = false;
    if (PTR.el) { PTR.el.style.removeProperty('--py'); PTR.el.style.removeProperty('--po'); PTR.el.style.removeProperty('--turn'); }
    if (e.type === 'touchend' && PTR.pull >= PULL_GO && pullPlace()) pullRefresh(); else pullState('');
  }
  $view.addEventListener('touchend', pullEnd, { passive: true });
  $view.addEventListener('touchcancel', pullEnd, { passive: true });
  L.pull = { place: pullPlace, refresh: pullRefresh, state: function () { return { busy: PTR.busy, said: PTR.said, cls: PTR.el ? PTR.el.className : '' }; } };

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
    ['daytime_hrv_ms',f('hrvDay')], ['resting_hr',f('hrRest')], ['hrv_source',f('hrvSource')], ['hr_source',f('hrSource')],
    ['activity_hours',f('activityHours')], ['activity_weight_kg',f('activityWeightKg')], ['active_calories', f('activeCal')], ['source', function (d) { return S.days[d] ? S.days[d].src || 'export' : ''; }]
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
  function canAutoExport() { return !blocked && hasNative() && S.exportAuto && !S.sample && !!(gh && gh.folder); }
  function scheduleExport() {
    if (bgOnly || !canAutoExport()) return;
    clearTimeout(exportTimer);
    exportTimer = setTimeout(function () { writeFolder(true); }, 8000);
  }
  function writeFolder(auto) {
    clearTimeout(exportTimer); exportTimer = null;
    if (!hasNative() || blocked || (auto && (!canAutoExport() || retryWrite))) return Promise.resolve(null);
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
  document.addEventListener && document.addEventListener('visibilitychange', function () { if (!document.hidden) return; writeLogDraft(); if (needsWrite() && !saveNow()) return; if (exportTimer) writeFolder(true); });
  window.addEventListener('pagehide', function () { writeLogDraft(); if (needsWrite()) saveNow(); });
  var ghTried=0, revision=0, ghBusy=false, waiting=false, waitTimer=null;
  function finishAuto() {
    pullSettle();
    if (waiting && !ringBusy && !hcReading) {
      waiting=false; clearTimeout(waitTimer); autoGitHub();
    }
  }
  function autoGitHub() {
    if (blocked) return false;
    if (!hasNative() || !S.ghAuto || S.sample || !(gh && gh.net && gh.hasToken) || S.ghLast===today() || ghBusy) return;
    if (ringBusy || hcReading) {
      if (!waiting) {
        waiting=true;
        waitTimer=setTimeout(function(){
          if (waiting) { S.ghError='Waiting for sync before exporting'; finishAuto(); }
        },90000);
      }
      return;
    }
    if (Date.now()-ghTried<3600e3) return;
    if (needsWrite() && !saveNow()) return;
    ghBusy=true; ghTried=Date.now();
    const snapshot=revision, date=today();
    callAsync('githubPush',{files:exportFiles(),message:'Lumen export '+date}).then(function(o){
      ghBusy=false;
      if (o && o.ok) {
        S.ghError='';
        if (revision!==snapshot || needsWrite() || ringBusy || hcReading) {
          ghTried=0; autoGitHub(); return;
        }
        S.ghLast=date;
      } else S.ghError=o?.error||'GitHub push failed';
      save();
    }).catch(function(){ ghBusy=false; S.ghError='GitHub push failed'; save(); });
  }

  L.exportFiles = exportFiles;
  /* The encrypted backup (Vault.java): the whole state plus the ring's key and sync files and the food search keys,
     under a passphrase. */
  function vaultCard() {
    var h = '<div class="glass card" id="vault"><h2>Encrypted backup</h2>';
    if (!hasNative()) return h + '<p class="muted small">Available in the app on the phone.</p></div>';
    var on = false; try { on = !!(call('vaultStatus') || {}).set; } catch (e) { on = false; }
    h += '<p class="muted small">One file sealed with a passphrase you choose: all your data plus the ring\'s key and your USDA and FatSecret keys, which the plain backup leaves out. On a new or wiped phone it brings everything back, and Lumen keeps reading the same ring with no reset.</p>' +
      '<div class="rnote warn">' + ic('alert') + '<p>Without the passphrase nobody can open it, you included. Write it down somewhere safe.</p></div>';
    if (on) {
      h += '<p class="small"><span class="pill ok">On</span> ' + (gh && gh.folder ? 'A sealed copy is written to ' + esc(gh.folder) + ' each time the folder is saved.' : 'Choose a folder under Export to keep a sealed copy up to date by itself.') + '</p>';
      h += '<button class="btn ghost" data-act="xvsave">' + ic('key') + 'Save an encrypted backup now</button>';
      h += '<details class="more"><summary>Change the passphrase</summary>' + vaultPassFields() + '<button class="btn ghost" data-act="xvset">Use the new passphrase</button></details>';
      h += '<button class="btn ghost" data-act="xvclear">Turn off encrypted backup</button>';
    } else {
      h += vaultPassFields() + '<button class="btn" data-act="xvset">' + ic('key') + 'Turn on encryption</button>';
    }
    h += '<details class="more"><summary>Restore from an encrypted backup</summary><p class="small muted">You see a preview before anything changes, and can undo it. A ring key in the file is put back only if this phone has no ring paired. Food search keys come back right away, wherever this phone has none of its own.</p>' +
      fld('Passphrase', '<input id="vb-open" type="password" autocomplete="off">') + '<button class="btn ghost" data-act="xvopen">Pick the file</button></details>';
    return h + '</div>';
  }
  function vaultPassFields() {
    return fld('Passphrase <i>8 characters or more</i>', '<input id="vb-pass" type="password" autocomplete="new-password">') + fld('Again', '<input id="vb-pass2" type="password" autocomplete="new-password">');
  }
  function vaultAct(a) {
    if (a === 'xvset') {
      var p1 = (document.getElementById('vb-pass') || {}).value || '', p2 = (document.getElementById('vb-pass2') || {}).value || '';
      if (p1.length < 8) { toast('Use 8 characters or more'); return true; }
      if (p1 !== p2) { toast('The two passphrases differ'); return true; }
      toast('Sealing…');
      callAsync('vaultSet', { pass: p1 }).then(function (o) {
        if (!(o && o.ok)) { toast(o && o.error || 'Could not set the passphrase'); return; }
        S.vaultOn = true; save(); render(); toast('Encrypted backup on');
        if (gh && gh.folder) { written = {}; writeFolder(true); }
      });
      return true;
    }
    if (a === 'xvsave') {
      if (!saveNow()) { toast('Could not save first. Try again.'); return true; }
      callAsync('vaultSave', {}).then(function (o) { if (o && o.ok) toast('Encrypted backup saved'); else if (!(o && o.cancelled)) toast(o && o.error || 'Could not save'); });
      return true;
    }
    if (a === 'xvclear') { call('vaultClear'); S.vaultOn = false; save(); render(); toast('Encrypted backup off. Files already written stay where they are.'); return true; }
    if (a === 'xvopen') {
      var pw = (document.getElementById('vb-open') || {}).value || '';
      if (!pw) { toast('Type the passphrase first'); return true; }
      callAsync('vaultOpen', { pass: pw }).then(function (o) {
        if (!(o && o.ok)) { if (!(o && o.cancelled)) toast(o && o.error || 'Could not open'); return; }
        var st; try { st = JSON.parse(o.text); } catch (e) { toast('That backup is damaged'); return; }
        if (o.ring === 'restored') toast('Ring key restored. Checking the data next.');
        else if (o.ring === 'kept') toast('This phone already has a ring, so its key was kept.');
        else if (o.food === 'restored') toast('Food search keys restored.');
        if (o.food === 'restored') foodKeys = null;
        restoreText(JSON.stringify({ lumenBackup: 1, at: o.at, state: st }), false);
      });
      return true;
    }
    return false;
  }
  function exportCard() {
    var h = '<div class="glass card" id="export"><h2>Export</h2><p class="muted small">Everything as spreadsheets (CSV), a Markdown journal and one full data file.</p>';
    if (!hasNative()) return h + '<button class="btn ghost" data-act="dlcsv">Download CSV</button></div>';
    if (gh && gh.folder) h += '<p class="small">Saves to ' + esc(gh.folder) + '.</p>';
    h += '<button class="btn ghost" data-act="exfolder">' + (gh && gh.folder ? 'Save the export now' : 'Choose a folder on this phone') + '</button>';
    if (gh && gh.folder) {
      h += '<button class="btn ghost" data-act="exfolderpick">Choose another folder</button>';
      h += toggle('exauto', S.exportAuto, 'Keep the folder up to date', 'Rewrites the files after each change.');
      if (S.exportError) h += '<p class="hint bad">Last automatic save failed: ' + esc(S.exportError) + '</p>';
    }
    var on = gh && gh.net;
    h += '</div><div class="glass card fold1"><details class="more"' + (on ? ' open' : '') + '><summary>GitHub <span class="pill' + (on ? ' ok">On' : '">Off') + '</span></summary>';
    h += '<p class="muted small">Pushes the same two files to a private repository you choose. This is the only time Lumen uses the internet, and only while this is on.</p>';
    h += '<label class="field"><span>Owner</span><input id="gho" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.owner : '') + '" placeholder="your GitHub name"></label>';
    h += '<label class="field"><span>Private repository</span><input id="ghr" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.repo : '') + '" placeholder="health-data"></label>';
    h += '<label class="field"><span>Branch</span><input id="ghb" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.branch : 'main') + '"></label>';
    h += '<label class="field"><span>Folder in the repository</span><input id="ghd" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(gh ? gh.dir : 'lumen') + '"></label>';
    h += '<label class="field"><span>Token' + (gh && gh.hasToken ? ' <i>saved, type a new one to replace it</i>' : '') + '</span><input id="ght" type="password" autocomplete="off" spellcheck="false" placeholder="' + (gh && gh.hasToken ? '••••••••' : 'github_pat_…') + '"></label>';
    h += '<button class="btn ghost" data-act="ghsave">Save GitHub settings</button>';
    h += '<button class="btn ghost" data-act="ghnet">' + (on ? 'Turn internet off' : 'Turn internet on') + '</button>';
    if (on) {
      h += '<button class="btn" data-act="ghpush">Push to GitHub now</button>';
      h += toggle('ghauto', S.ghAuto, 'Push once a day', 'When you open Lumen and it has not pushed yet today. All files go in as one commit.' + (S.ghLast ? ' Last push ' + S.ghLast + '.' : ''));
      if (S.ghError) h += '<p class="hint bad">Last daily push failed: ' + esc(S.ghError) + '</p>';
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
  function ghSave(extra) {
    var o = { owner: val('gho'), repo: val('ghr'), branch: val('ghb') || 'main', dir: val('ghd') };
    var t = val('ght'); if (t) o.token = t;
    Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; });
    var r = call('githubSet', o);
    if (r && r.ok === false) { toast(r.error || 'Could not save'); return false; }
    refreshNative(); return true;
  }
  function val(id) { var el = document.getElementById(id), v = el ? String(el.value || '').trim() : ''; return v === '__other' ? '' : v; }

  /* ---------- import ---------- */
  function importFiles(files) { // [{name, text}]
    var res = { files: 0, rows: 0, days: 0, errors: [] };
    files = files.filter(function (f) {
      if (/\.json$/i.test(f.name) && /"lumenImport"\s*:/.test(f.text)) { res.list = f; return false; }
      return true;
    });
    if (files.length) dropSample();
    var touched = {};
    files.forEach(function (f) {
      var r = P.ingestFile(S.days, f.name, f.text, { today: today() });
      if (r.error) res.errors.push(f.name + ': ' + r.error);
      if (r.rows) { res.files++; res.rows += r.rows; res.days = Math.max(res.days, r.days); }
      (r.touched || []).forEach(function (d) { touched[d] = 1; });
    });
    // 0.51: tags, workouts, sessions, stress, resilience and blood oxygen from the same export (oura.js).
    if (files.length && OX) {
      var ox = OX.ingest(S, LS, files);
      ox.touched.forEach(function (d) { touched[d] = 1; });
      if (ox.entries || ox.touched.length) { res.rows += ox.entries + ox.touched.length; res.extra = ox; }
    }
    // Imported files pass the same check as the ring and Health Connect before they count (sources.js).
    var batch = {};
    Object.keys(touched).forEach(function (d) { if (S.days[d]) batch[d] = S.days[d]; });
    if (Object.keys(batch).length) { var ok = srcCheck(batch, null, 'import'); Object.keys(ok).forEach(function (d) { S.days[d] = ok[d]; }); }
    if (res.rows) {
      S.imports.push({ at: new Date().toISOString(), files: res.files, rows: res.rows });
      if (S.imports.length > 20) S.imports = S.imports.slice(-20);
      save(); cur = null;
    }
    return res;
  }
  function report(res) {
    if (res.list) { igOpen(res.list.text, res.list.name); if (!res.rows) return; }
    if (!res.rows) { toast(res.errors.length ? 'Could not read that file' : 'No ring data found in that file'); return; }
    var ex = res.extra, also = ex ? [ex.tags ? ex.tags + ' tags' : '', ex.workouts ? ex.workouts + ' workouts' : '', ex.sessions ? ex.sessions + ' sessions' : ''].filter(Boolean).join(', ') : '';
    toast('Imported ' + fmtNum(res.rows) + ' rows covering ' + dayList().length + ' days' + (also ? ', with ' + also : ''));
    go('today');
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
    if (!blocked && pullActions()) save();
    var t = JSON.stringify({ lumenBackup: 1, at: new Date().toISOString(), state: S });
    var name = 'lumen-backup-' + today() + '.json';
    if (hasNative()) { callAsync('saveBackup', { text: t, name: name }).then(function (o) { if (o && o.ok) toast('Backup saved'); else if (o && !o.cancelled) toast(o.error || 'Could not save'); }); return; }
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.download = name; a.click();
  }
  var undoRestore=null;
  function replaceState(next) {
    if (ringBusy || hcReading || hcBusy || ghBusy || exportBusy) { toast('Wait for sync to finish before restoring'); return false; }
    if (!saveNow()) return false;
    const old=S;
    clearTimeout(exportTimer); exportTimer=null;
    S=next; cache={}; S.exportAuto=false; S.ghAuto=false;
    if (!saveNow(true)) { S=old; cache={}; return false; }
    clearReviewDrafts(); clearLogDraft(); undoRestore=old; written={}; cur=null; logDay=today(); hcPending=null;
    go('today'); return true;
  }
  function restoreText(t, recovery) {
    if (!!recovery !== blocked) return;
    try {
      const o=JSON.parse(t), state=o?.state;
      // A supplements and skincare list picked here by mistake goes to its own preview, never over the records.
      if (o && o.lumenImport !== undefined && !state) { if (!recovery) igOpen(o, 'that file'); return; }
      const validDate=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
        Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
      const object=x=>x && typeof x==='object' && !Array.isArray(x);
      if (o?.lumenBackup!==1 || !object(state) || !object(state.days) || state.v>LS.SCHEMA ||
          Object.keys(state.days).some(d=>!validDate(d)||!object(state.days[d])) ||
          (state.log!==undefined && (!Array.isArray(state.log)||state.log.some(e=>!e||!validDate(e.day)||!LS.stampOk(e.at)||(e.day!==e.at.slice(0,10)&&e.day!==SC.addDays(e.at.slice(0,10),-1))||!Object.hasOwnProperty.call(LS.TYPES,e.type)))) ||
          (state.items!==undefined && !object(state.items)) || (state.goals!==undefined && !object(state.goals)))
        throw new Error('Invalid backup');
      if ((state.plans && (!object(state.plans) || Object.entries(state.plans).some(([d,g])=>!validDate(d)||!object(g)||
          Object.entries(g).some(([k,v])=>!Object.prototype.hasOwnProperty.call(OP.goals,k)||!Number.isFinite(v)||v<OP.goals[k][1]||v>OP.goals[k][2])))) ||
          (state.profile && (!object(state.profile) || (state.profile.goals && !Array.isArray(state.profile.goals)))) ||
          state.log?.some(e=>!e.del && ((e.type==='strength' && (!Array.isArray(e.sets)||!e.sets.length||e.sets.some(x=>!object(x)))) ||
            (e.type==='dailyTag' && typeof e.name!=='string'))) ||
          Object.values(state.days).some(r=>['total','hrv','hrAvg','tempDev','resp','steps','activeCal'].some(k=>r[k]!=null&&!Number.isFinite(r[k]))))
        throw new Error('Invalid values');
      validateShape(state);
      const ids = new Set();
      for (const row of state.log || []) {
        if (typeof row.id !== 'string' || !row.id || ids.has(row.id)) throw Error('Invalid record ID');
        ids.add(row.id);
      }
      const candidate=LS.migrate({...blank(),...state});
      if (recovery) {
        ask('Replace unreadable records with this backup?', Object.keys(candidate.days).length+' days and '+candidate.log.filter(e=>!e.del).length+' entries. The original file will be preserved on this device.', 'Replace', function () { recoverState(candidate); });
        return;
      }
      ask('Replace current records with backup '+String(o.at||'').slice(0,10)+'?', Object.keys(candidate.days).length+' health days and '+candidate.log.filter(e=>!e.del).length+' entries. Automatic exports will be off. Undo is available in Settings until Lumen closes.', 'Replace', function () {
        if (replaceState(candidate)) toast('Backup restored. Automatic exports paused.');
      }, true);
    } catch(e) { toast('That file is not a readable Lumen backup'); }
  }
  function restore(recovery) {
    if (hasNative()) { callAsync('openBackup').then(function (o) { if (o && o.ok) restoreText(o.text, recovery); else if (o && !o.cancelled) toast(o.error || 'Could not open'); }); return; }
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () { if (inp.files[0]) inp.files[0].text().then(t => restoreText(t, recovery)); }; inp.click();
  }

  /* ---------- 0.6: quizzes, the daily floor, breathing, barcode scanning, Health Connect ---------- */
  var quiz = null, breath = null, scan = null, hcPending = null, hcBusy = false, hcMsg = '', foodNet = null;
  var QSTEPS = { setup: 5, morning: 3, evening: 1 };
  var QTITLE = { setup: 'Set up Lumen', morning: 'Morning check-in', evening: 'Evening review' };
  function overlay() { return quiz || breath || scan; }
  function closeOverlays() {
    if (quiz?.kind==='evening' && reviewDrafts[quiz.day]) { keepQuiz(); rememberReview(); }
    quiz = null;
    if (breath && breath.timer) clearInterval(breath.timer);
    if (breath && breath.running && !breath.done) liveFinish(null);
    breath = null;
    stopScan();
  }
  function qChip(field, v, label, on, sub) {
    return '<button class="chip' + (on ? ' on' : '') + '" data-act="qset" data-id="' + esc(field + ':' + v) + '">' + (sub ? '<span><b>' + esc(label) + '</b><i>' + esc(sub) + '</i></span>' : esc(label)) + '</button>';
  }
  function has(list, v) { return (list || []).indexOf(v) >= 0; }
  // A review is a dated draft. Nothing guessed from an empty log is written as a negative.
  // Local-only working copies. Do not send unfinished names or journal text
  // through the state backup, widget, sync or analytics pipelines.
  const draftKey='lumen.reviewDrafts.v1';
  /* 37.3 A half-typed Log entry survives Lumen being closed: on leaving, the open form's fields are kept on this
     device for a day, with the entry's id and version when it was an edit. On the next start the form opens again
     with them. A draft for an entry that changed or went since is dropped, and so is any draft on save, cancel or
     restoring a backup. It is never part of a backup. */
  const logDraftKey='lumen.logDraft.v1';
  function clearLogDraft() { try { localStorage.removeItem(logDraftKey); } catch (_) { } }
  function writeLogDraft() {
    try {
      if (blocked || tab !== 'log' || !(logType || logEdit) || flow) { clearLogDraft(); return; }
      var vals = {}, form = document.getElementById('logform');
      if (!form) return;
      [].forEach.call(form.querySelectorAll('input, select, textarea'), function (el) { if (el.id && el.type !== 'checkbox') vals[el.id] = el.value; });
      if (logForm.sets) try { keepSets(); } catch (_) { }
      var e = logEdit && LS.find(S, logEdit);
      localStorage.setItem(logDraftKey, JSON.stringify({ v: 1, type: logType, edit: logEdit || null, mod: e ? e.mod : null, day: logDay, sets: logForm.sets || null, mode: logForm.mode || null, vals: vals, at: Date.now() }));
    } catch (_) { }
  }
  function readLogDraft() {
    try {
      var raw = localStorage.getItem(logDraftKey); if (!raw) return null;
      clearLogDraft();
      var d = JSON.parse(raw);
      if (!d || d.v !== 1 || !(Date.now() - d.at < 864e5) || !d.vals || typeof d.vals !== 'object') return null;
      if (d.edit) { var e = LS.find(S, d.edit); if (!e || e.del || e.mod !== d.mod) return null; logEdit = d.edit; logType = null; }
      else if (LS.TYPES[d.type]) { logType = d.type; logEdit = null; logForm.pre = {}; } else return null;
      logDay = /^\d{4}-\d\d-\d\d$/.test(d.day || '') && d.day <= today() ? d.day : today();
      logForm.sets = Array.isArray(d.sets) ? d.sets : null; logForm.mode = d.mode || null;
      tab = 'log';
      return d.vals;
    } catch (_) { return null; }
  }
  function fillLogDraft(vals) {
    [].forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
    Object.keys(vals).forEach(function (k) { var el = document.getElementById(k); if (el && typeof vals[k] === 'string') el.value = vals[k]; });
    toast('Picked up where you left off');
  }
  let reviewDrafts=Object.create(null), draftWarning=false;
  function reviewDays() {
    const end=HB.today(S);
    return Array.from({length:7},(_,i)=>SC.addDays(end,-i));
  }
  function reviewDone(day) {
    return !!S.eveningReviews?.[day] || S.quizDone?.evening===day ||
      LS.forDay(S,day).some(e=>e.src==='review' && (e.type==='note'||e.type==='metric'));
  }
  function writeReviewDrafts() {
    const days=reviewDays();
    for (const d of Object.keys(reviewDrafts)) if (!days.includes(d)) delete reviewDrafts[d];
    try {
      if (!Object.keys(reviewDrafts).length) localStorage.removeItem(draftKey);
      else localStorage.setItem(draftKey,JSON.stringify(reviewDrafts));
      draftWarning=false;
    } catch (_) {
      if (!draftWarning && Object.keys(reviewDrafts).length) {
        draftWarning=true;
        toast('Draft only in memory. Finish before closing Lumen.');
      }
    }
  }
  function readReviewDrafts() {
    try {
      const raw=localStorage.getItem(draftKey);
      if (!raw) return;
      const stored=JSON.parse(raw);
      for (const d of reviewDays()) {
        const q=stored?.[d];
        if (q?.day!==d || q.kind!=='evening' || !q.a || typeof q.a!=='object' || Array.isArray(q.a)) continue;
        if (q.a.answers) q.a.answers=Object.assign(Object.create(null),q.a.answers);
        if (q.a.people) q.a.people=QZ.names(q.a.people);
        if (q.a.pinnedPeople) q.a.pinnedPeople=QZ.names(q.a.pinnedPeople);
        if (!Array.isArray(q.expanded)) q.expanded=[];
        reviewDrafts[d]=q;
      }
      writeReviewDrafts();
    } catch (_) { /* A broken working copy must never block startup. */ }
  }
  function clearReviewDrafts() {
    if (quiz?.kind==='evening') quiz=null;
    reviewDrafts=Object.create(null);
    writeReviewDrafts();
  }
  function rememberReview() {
    if (quiz?.kind!=='evening') return;
    reviewDrafts[quiz.day]=quiz;
    writeReviewDrafts();
  }
  function foodRevision(day) {
    return JSON.stringify(LS.forDay(S,day).filter(e=>e.type==='food').map(e=>[e.id,e.mod]));
  }
  function reviewButton(action, label, on, id) {
    return '<button class="chip'+(on?' on':'')+'" aria-pressed="'+!!on+'" data-act="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
  }
  function reviewSection(id, label, content) {
    return '<details class="more" data-review="'+id+'"'+(quiz.expanded?.includes(id)?' open':'')+'><summary>'+esc(label)+'</summary>'+content+'</details>';
  }
  function peopleCard(a) {
    const selected=a.people||[], pins=a.pinnedPeople||[];
    const known=QZ.names([...pins,...selected,...(QZ.profile(S).people||[])]);
    const includes=(list,name)=>list.some(x=>x.toLowerCase()===name.toLowerCase());
    const first=known.filter((name,i)=>i<5 || includes(pins,name) || includes(selected,name));
    const more=known.filter(name=>!first.includes(name));
    const person=name=>reviewButton('qperson',(includes(pins,name)?'★ ':'')+name,includes(selected,name),name);
    const chips=items=>'<div class="chips">'+items.join('')+'</div>';
    let h='<div class="glass card social"><h2>Who did you spend time with?</h2>';
    if (first.length) h+=chips(first.map(person));
    if (more.length) h+=reviewSection('people','More people',chips(more.map(person)));
    h+='<div class="person-add field">'+inp('q-people',a.peopleNew||'',' aria-label="Names, separated by commas" placeholder="Name or nickname"')+
      '<button class="chip" data-act="qaddperson">Add</button></div>';
    if (known.length) h+=reviewSection('pins','Pin people for next time',
      '<p class="small muted">Pinned names appear first. Tap a name above to include it in this review.</p>'+
      chips(known.map(name=>reviewButton('qpinperson',name,includes(pins,name),name))));
    else h+='<p class="small muted">Add names once. Next time, just tap them.</p>';
    const duration=a.socialMin==null || a.socialMin==='' ? null : Number(a.socialMin);
    const presets=[[15,'15 min'],[30,'30 min'],[60,'1 hr'],[120,'2 hr']];
    if (!selected.length) presets.unshift([0,'None']);
    const time=chips(presets.map(([n,label])=>reviewButton('qsocial',label,duration===n,n)))+
      fld('Total minutes',inp('q-social',a.socialMin??'',' inputmode="numeric" maxlength="4" placeholder="Optional"'))+
      '<p class="small muted">Count shared time once. Leave blank if unknown.</p>';
    return h+reviewSection('duration',!Number.isFinite(duration)?'Time together · optional':'Time together · '+duration+' min',time)+'</div>';
  }
  const dayWords=['Draining','Steady','Energizing'];
  function eveningReview(q) {
    const d=q.day, a=q.a, s=LS.summary(S,d), events=LS.forDay(S,d);
    const w=QZ.windDown(S,d), tasks=HB.todosFor(S,d);
    const food=events.filter(e=>e.type==='food');
    const windowMs=food.length>1 ? Date.parse(food[food.length-1].at+'Z')-Date.parse(food[0].at+'Z') : 0;
    const movement=events.filter(e=>['cardio','workout','strength'].includes(e.type));
    const last=list=>list.length?clock(list[list.length-1].at.slice(11,16)):'';
    const details=[
      food.length?'Last food '+last(food):'No food logged',
      windowMs>0?'Logged eating window '+SC.hm(windowMs/1000):'',
      s.lastCaffeine?'Caffeine '+s.caffeineMg+' mg · last '+clock(s.lastCaffeine.slice(11,16)):'',
      movement.length?'Movement logged at '+last(movement):'',
      s.alcohol!=null?s.alcohol+' drinks logged':'',
      CHECKIN.energy.steps[s.energy-1]?'Energy · '+CHECKIN.energy.steps[s.energy-1]:''
    ].filter(Boolean);
    const habits=HB.habitsFor(S,d).filter(x=>!HB.awayMuted(S,d,x.h.id) && x.scheduled && !x.excused && !x.skipped && !x.h.avoid && !x.done);
    const todo=tasks.overdue.concat(tasks.today);
    const slots=suppState(d);
    const supp=suppActive().filter(x=>!HB.awayMuted(S,d,x.id)).flatMap(x=>
      suppSlots(x).filter(slot=>!slots[x.id+'|'+slot]).map(slot=>x.name+' · '+todOf(slot)[1]));
    const away=LS.awayOn(S,d);
    const selected=a.complete??!!S.foodComplete?.[d];
    const editing=reviewDone(d), past=d!==HB.today(S);
    const page=Number.isInteger(q.page) && q.page>=0 && q.page<4?q.page:0;
    const panel=i=>'<section class="review-pane"'+(page===i?'':' hidden')+'>';
    let h='<div class="between"><button class="chip" data-act="qclose">Later</button><span>'+ (page+1)+' of 4</span></div>'+
      '<progress aria-label="Review progress" value="'+(page+1)+'" max="4"></progress>'+panel(0)+
      '<div class="hdr"><h1><span class="sub">Evening review · '+esc(nice(d,true))+'</span>'+(past?'Looking back':'Wrap up your day')+'</h1></div>';
    h+='<div class="glass card"><div class="kicker">From your log</div><p>'+esc(details.join(' · '))+'</p>';
    if (!past && w.on) h+='<p class="small muted">Wind down '+QZ.clock12(w.at)+' · bed '+QZ.clock12(w.target)+' · wake '+QZ.clock12(w.wake)+'</p>';
    if (food.length) h+=reviewSection('meals',food.length+' food entries',food.map(e=>line(e.name,clock(e.at.slice(11))+' · '+foodSub(e))).join(''));
    if (food.length) h+=reviewButton('qcomplete',selected?'Food log confirmed':'All food logged',selected,'');
    h+=' <button class="linkbtn" data-act="qcorrect">Review or add entries</button></div>';
    h+='</section>'+panel(1)+auroraArt('moon');
    h+='<div class="glass card"><h2>How did '+(past?'that day':'today')+' feel?</h2>'+
      '<div class="demand-choices">'+dayWords.map(word=>reviewButton('qdayword',word,a.feeling?.tags?.includes(word),word)).join('')+'</div>'+
      reviewSection('demand','How demanding was it?', '<div class="demand">'+[1,2,3,4,5].map(v=>reviewButton('qdemand',v,a.load===v,v)).join('')+'</div>'+
        '<div class="between small muted"><span>Easy</span><span>Exhausting</span></div>')+'</div>';
    if (!past) {
      const feeling=a.feeling ||= {};
      const word=feelingSummary(feeling);
      h+='<div class="glass card evening-feel">'+reviewSection('feeling','How you feel now · '+word,feelingPicker(feeling))+'</div>';
    }
    h+='</section>'+panel(2)+peopleCard(a)+'</section>'+panel(3);
    h+='<div class="glass card"><h2>'+(past?'That evening’s routine':away?'Away tonight':'Tonight’s routine')+'</h2><p class="small muted">Blank answers follow your tag preferences. Unspecified tags stay unknown.</p>';
    const current=k=>a.answers?.[k] ?? LS.dayTag(S,d,k.toLowerCase())?.status;
    const rules=LS.tagRules(S,d);
    const usual=LS.usualTags(S,d).filter(k=>!rules.has(k.toLowerCase()));
    const remaining=usual.filter(k=>!current(k));
    if (remaining.length) h+='<button class="btn ghost" data-act="qusual">Confirm '+esc(remaining.join(', '))+'</button>';
    const answer=k=>'<div class="review-answer" role="group" aria-label="'+esc(k)+'"><span>'+esc(k)+(!['yes','no'].includes(current(k)) && rules.has(k.toLowerCase()) ? '<small> · assumed '+(rules.get(k.toLowerCase()).mode==='recurring'?'yes':'no')+'</small>' : '')+'</span>'+
      ['yes','no'].map(v=>reviewButton('qanswer',cap(v),current(k)===v,v+':'+k)).join('')+'</div>';
    const extrasList=['Travel','Drill weekend','Nap','Screens late','Stressful day','Late meal','Late workout','Late caffeine','Alcohol']
      .filter(k=>!rules.has(k.toLowerCase()) && !usual.some(x=>x.toLowerCase()===k.toLowerCase()) && !(k==='Alcohol' && s.alcohol!=null));
    h+=Array.from(rules.values(),r=>answer(r.name)).join('')+usual.map(answer).join('');
    if (extrasList.length) h+=reviewSection('context','Other sleep factors',extrasList.map(answer).join(''));
    h+='</div>';
    const chips=(action,list)=>'<div class="chips">'+list.map(x=>reviewButton(action,x.name,false,x.id)).join('')+'</div>';
    let extras='';
    if (!past && (habits.length || todo.length)) extras+=reviewSection('tasks','Habits and tasks · '+(habits.length+todo.length)+' open','<p class="small muted">Tap to record immediately.</p>'+chips('qhab',habits.map(x=>x.h))+chips('qtodo',todo));
    if (!past && supp.length) extras+=reviewSection('supp','Supplements and medications','<p class="small muted">No entry for '+esc(supp.join(', '))+'. Use Log to record what you took and when.</p><button class="btn ghost" data-act="qcorrect" data-id="supp">Open log</button>');
    extras+=reviewSection('journal','Journal',fld(past?'What stood out that day?':'What stood out today?', '<textarea id="q-line" rows="2">'+esc(a.line||'')+'</textarea>'));
    if (reviewDrafts[d]) extras+='<button class="linkbtn" data-act="qdiscard">Discard draft</button>';
    h+='<div class="glass card">'+extras+'</div></section>';
    const finalPage=page===3;
    return '<div id="review-scroll">'+h+'</div><div class="qnav review-actions">'+
      (page?'<button class="btn ghost" data-act="qprevpage">Back</button>':'')+
      (!finalPage?'<button class="linkbtn" data-act="qadvance">Skip</button><button class="btn" data-act="qadvance">Continue</button>':'')+
      '<button class="btn" data-act="qnext"'+(finalPage?'':' hidden')+'>'+(editing?'Save changes':past?'Save review':'Finish day')+'</button></div>';
  }

  function viewQuiz() {
    if (quiz.kind==='evening') return eveningReview(quiz);
    var q = quiz, a = q.a, n = QSTEPS[q.kind], d = HB.today(S), h = '';
    h += '<div class="hdr"><h1><span class="sub">' + esc(QTITLE[q.kind]) + (q.kind==='morning' ? '' : ' · ' + (q.step + 1) + ' of ' + n) + '</span>';
    var body = '';
    if (q.kind === 'setup') {
      if (q.step === 0) { h += 'What do you want most?'; body = '<p class="small muted">Pick any. Lumen puts those metrics first in your review.</p><div class="chips">' + QZ.GOALS.map(function (g) { return qChip('goals', g[0], g[1], has(a.goals, g[0])); }).join('') + '</div>'; }
      else if (q.step === 1) { h += 'Your daily floor'; body = '<p class="small muted">The few things that make even a hard day count. Two to four is plenty. On a minimum viable day, these are all Lumen asks for.</p><div class="chips">' + QZ.FLOOR.map(function (g) { return qChip('floor', g[0], g[1], has(a.floor, g[0])); }).join('') + '</div>'; }
      else if (q.step === 2) { h += 'Your sleep times'; body = '<p class="small muted">These times guide your check-in and evening review.</p>' + fld('Usual wake-up', '<input id="q-wake" type="time" value="' + esc(a.wake || '07:00') + '">') + fld('Usual bedtime', '<input id="q-bed" type="time" value="' + esc(a.bed || '22:30') + '">'); }
      else if (q.step === 3) { h += 'Anything else to track?'; body = '<p class="small muted">Off unless you turn it on. What is off stays hidden everywhere in Lumen; change it any time in Settings → Goals and units.</p>' +
        toggle('qtog', !!a.cycle, 'Menstrual cycle', 'Period days, symptoms and ovulation tests, with your cycle day and an estimate of the next period.').replace('data-act="qtog"', 'data-act="qtog" data-id="cycle"'); }
      else { h += 'Reminders'; body = '<p class="small muted">Choose which reminders to receive. Change these in Settings → Goals and units.</p>' + toggle('qtog', !!a.remindMorning, 'Morning check-in', 'Half an hour after you wake up.').replace('data-act="qtog"', 'data-act="qtog" data-id="remindMorning"') + toggle('qtog', !!a.remindEvening, 'Evening review', 'An hour before bed.').replace('data-act="qtog"', 'data-act="qtog" data-id="remindEvening"'); }
    } else if (q.kind === 'morning') {
      if (q.step === 0) {
        h+=a.editId?'How did you feel?':'How do you feel?';
        body=feelingPicker(a)+'<div class="sleep-prompt">How did you sleep?</div>'+
          feelOptions('feelsleep',CHECKIN.sleepFeel.steps,a.slept)+
          '<button class="btn" id="morning-save" data-act="qquick"'+(a.slept || hasFeeling(a)?'':' disabled')+'>'+(a.editId?'Save changes':'Save morning')+'</button>';
      } else if (q.step === 1) { h += 'Three good things'; body = '<p class="small muted">Small is fine: coffee, a kind word, the sun.</p>' + [0, 1, 2].map(function (i) { return fld((i + 1) + '.', inp('q-g' + i, (a.good || [])[i])); }).join(''); }
      else {
        h += 'Today\'s gear';
        var issue=LS.summary(S,d).issue, tip=issue?'Progression paused · '+issue+' logged.':'';
        body = (tip ? '<p class="small muted">' + esc(tip) + '</p>' : '') + '<div class="qbig">' + qChip('gear', 'push', 'Push', a.gear === 'push', 'Energized: a quarter more movement, training first.') + qChip('gear', 'focus', 'Normal', a.gear === 'focus', 'The full plan: growth on every front.') + qChip('gear', 'mvd', 'Minimum viable day', a.gear === 'mvd', 'Just the daily floor. Still forward.') + '</div>';
      }
    }
    h += '</h1></div><div class="glass card">' + body + '</div>';
    if (a.editId) return h+'<button class="btn ghost" data-act="qclose">Cancel</button>';
    var last = q.step === n - 1;
    h += '<div class="qnav">' + (q.step ? '<button class="btn ghost" data-act="qback">Back</button>' : '<button class="btn ghost" data-act="qclose">Not now</button>') +
      '<button class="btn' + (!last && q.kind==='morning' && !q.step ? ' ghost' : '') + '" data-act="qnext">' + (last ? 'Done' : q.kind==='morning' && !q.step?'More options':'Next') + '</button></div>';
    return h;
  }
  function keepQuiz() {
    var a = quiz.a;
    if (quiz.kind === 'setup' && quiz.step === 2) { a.wake = val('q-wake') || a.wake; a.bed = val('q-bed') || a.bed; }
    if (quiz.kind==='morning' || quiz.kind==='evening') keepFeeling(feelingState());
    if (quiz.kind === 'morning' && quiz.step === 1) a.good = [val('q-g0'), val('q-g1'), val('q-g2')];
    if (quiz.kind==='evening') {
      if (document.getElementById('q-people')) a.peopleNew=document.getElementById('q-people').value.trim();
      if (document.getElementById('q-social')) a.socialMin=val('q-social');
      if (document.getElementById('q-line')) a.line=val('q-line');
      quiz.expanded=Array.from(document.querySelectorAll('[data-review][open]'),el=>el.getAttribute('data-review'));
    }
  }
  function startQuiz(kind, requestedDay) {
    closeOverlays();
    var P = QZ.profile(S), a = {};
    if (kind === 'setup') a = { goals: (P.goals || []).slice(), floor: (P.floor || ['meal', 'walk', 'gratitude']).slice(), wake: P.wake, bed: P.bed, remindMorning: P.remind ? P.remind.morning : true, remindEvening: P.remind ? P.remind.evening : true, cycle: cycleOn() };
    const day=requestedDay || HB.today(S);
    if (kind==='morning') {
      const old=LS.forDay(S,day).find(e=>e.type==='mood' && e.src==='morning');
      if (old) a={editId:old.id,mood:old.score,energy:old.energy,stress:old.stress,slept:old.sleepFeel,tags:(old.tags||[]).slice()};
    }
    const draft=kind==='evening' && reviewDrafts[day];
    quiz = draft || { kind, step:0, a, day };
    if (kind==='evening') {
      if (!draft) {
        const prior=LS.forDay(S,day).find(e=>e.type==='note' && e.kind==='evening' && e.src==='review');
        a.load=LS.forDay(S,day).find(e=>e.src==='review' && e.type==='metric' && e.name==='Day demand')?.value;
        const feeling=LS.forDay(S,day).find(e=>e.src==='evening' && e.type==='mood');
        if (feeling) a.feeling={energy:feeling.energy,stress:feeling.stress,mood:feeling.score,tags:(feeling.tags||[]).slice()};
        if (prior) { a.socialMin=prior.socialMin; a.line=prior.text==='Evening check-in'?'':prior.text; a.people=(prior.people||[]).slice(); }
      }
      if (!quiz.pinsEdited) quiz.a.pinnedPeople=QZ.names(P.pinnedPeople);
      if (quiz.a.complete && quiz.foodRevision!==foodRevision(day)) delete quiz.a.complete;
    }
    haptic(); render(true);
  }
  function finishQuiz() {
    var q = quiz, d = q.day, a = q.a;
    if (q.kind === 'setup') { QZ.saveSetup(S, a); S.cycle = Object.assign({}, S.cycle, { on: !!a.cycle, asked: true }); if (a.remindMorning || a.remindEvening) askNotify(); toast('Lumen is set up'); }
    else if (q.kind==='morning') {
      if (needsWrite() && !saveNow()) return;
      const original=S;
      S={...original,gearHistory:{...original.gearHistory},log:original.log.map(e=>e.id===a.editId?{...e}:e),quizDone:{...original.quizDone}};
      try {
        QZ.saveMorning(S,a,d,nowAt(d));
        if (!saveNow(true)) { S=original; cache={}; return; }
      } catch(e) { S=original; cache={}; throw e; }
      quiz=null; go('today');
      toast(a.editId?'Morning updated':a.gear==='mvd'?'Minimum viable day. The floor is all that counts.':'Morning saved');
      return;
    } else {
      const historical=d!==HB.today(S);
      if (a.complete && q.foodRevision!==foodRevision(d)) delete a.complete;
      var people = (a.people || []).concat(String(a.peopleNew || '').split(','));
      if (needsWrite() && !saveNow()) return;
      const original=S;
      // Isolate the review's writes without duplicating years of sensor history.
      S={...original, log:original.log.map(e=>e.day===d?{...e}:e), profile:{...original.profile},
        quizDone:{...original.quizDone},foodComplete:{...original.foodComplete}};
      try {
        QZ.saveEvening(S,{historical,feeling:a.feeling,people,pinnedPeople:q.pinsEdited?a.pinnedPeople:undefined,socialMin:a.socialMin,line:a.line,editNote:true,answers:a.answers,complete:a.complete,load:a.load},d,historical?d+'T23:59':nowAt(d));
        if (!saveNow(true)) { S=original; cache={}; return; }
      } catch(e) { S=original; cache={}; throw e; }
      delete reviewDrafts[d]; quiz=null; writeReviewDrafts();
      if (historical) openLogDay(d); else go('today');
      toast(historical?'Review saved for '+nice(d,true):'Evening saved'); return;
    }
    quiz = null; save(); tab = 'today'; go('today');
  }
  function qAct(a, id) {
    try {
      var d = HB.today(S);
      if (a==='qreview') {
        if ((weekOpen || id===logDay) && reviewDays().includes(id)) {
          weekOpen=false; logDay=id; startQuiz('evening',id);
        }
        return true;
      }
      if (a === 'qstart') { startQuiz(id); return true; }
      if (a === 'qbreathe') { closeOverlays(); breath = { k: id || 'slow', min: 3 }; haptic(); render(true); return true; }
      if (a === 'qfloor') return floorAct(id);
      if (a !== 'qback' && /^qb/.test(a)) return breathAct(a, id);
      if (!quiz) return false;
      if (a==='qclose') {
        keepQuiz(); rememberReview();
        if (!quiz.a.editId && quiz.day===d) (S.dismissedQuiz ||= {})[quiz.kind]=quiz.day;
        quiz=null; save(); go(tab); return true;
      }
      if (quiz.kind==='evening') {
        if (a==='qdiscard') {
          var qd=quiz.day;
          ask('Discard unfinished changes for '+nice(qd,true)+'?', 'Saved entries stay in your log.', 'Discard', function () {
            delete reviewDrafts[qd]; if (quiz && quiz.day===qd) quiz=null; writeReviewDrafts(); go(tab);
          }, true);
          return true;
        }
        if (d!==quiz.day && (a==='qhab'||a==='qtodo')) return true;
        d=quiz.day;
      }
      keepQuiz();
      if (quiz.kind==='evening' && (a==='qadvance' || a==='qprevpage')) {
        quiz.page=Math.min(3,Math.max(0,(quiz.page||0)+(a==='qadvance'?1:-1)));
        rememberReview(); haptic(); render(true); return true;
      }
      if (a==='qnext') rememberReview();
      if (a==='qquick' && quiz.kind==='morning') { if (quiz.a.slept || hasFeeling(quiz.a)) finishQuiz(); return true; }
      if (a==='qcorrect') {
        // An edit can change portions and invalidate a staged complete-day answer.
        delete quiz.a.complete; rememberReview();
        openLogDay(d);
        if (id==='supp') flowAct('fopen','supp');
        return true;
      }
      if (quiz.kind==='evening' && ['qaddperson','qperson','qpinperson','qsocial'].includes(a)) {
        const draft=quiz.a;
        if (a==='qaddperson') {
          if (!QZ.names(draft.peopleNew).length) { toast('Enter a name first'); return true; }
          draft.people=QZ.names([...(draft.people||[]),draft.peopleNew]);
          draft.peopleNew='';
        } else if (a==='qsocial') {
          draft.socialMin=String(draft.socialMin)===id?'':id;
        } else {
          if (a==='qpinperson') quiz.pinsEdited=true;
          const key=a==='qperson'?'people':'pinnedPeople';
          const list=draft[key] ||= [];
          const pos=list.findIndex(n=>n.toLowerCase()===id.toLowerCase());
          if (pos<0) list.push(id); else list.splice(pos,1);
        }
        if ((a==='qperson'||a==='qaddperson') && draft.people.length && String(draft.socialMin)==='0') draft.socialMin='';
        rememberReview(); haptic(); render(); return true;
      }
      if (a==='qdayword' && quiz.kind==='evening' && dayWords.includes(id)) {
        const feeling=quiz.a.feeling ||= {}, old=feeling.tags||[];
        feeling.tags=old.filter(t=>!dayWords.includes(t));
        if (!old.includes(id)) feeling.tags.push(id);
        feeling.changed=true;
        rememberReview(); keepInputs(); return true;
      }
      if (a==='qdemand') { quiz.a.load=quiz.a.load===+id?null:+id; rememberReview(); keepInputs(); return true; }
      if (a==='qcomplete') { quiz.a.complete=!(quiz.a.complete??S.foodComplete?.[d]); quiz.foodRevision=foodRevision(d); rememberReview(); keepInputs(); return true; }
      if (a==='qanswer' || a==='qusual') {
        const answers=quiz.a.answers ||= Object.create(null);
        if (a==='qusual') {
          for (const k of LS.usualTags(S,d)) if (!LS.tagRules(S,d).has(k.toLowerCase()) && !answers[k] && !LS.dayTag(S,d,k.toLowerCase())) answers[k]='yes';
        } else {
          const i=id.indexOf(':'), name=id.slice(i+1), v=id.slice(0,i);
          const status=answers[name] || LS.dayTag(S,d,name.toLowerCase())?.status;
          answers[name]=status===v?'clear':v;
        }
        rememberReview(); keepInputs(); return true;
      }
      if (a === 'qnext') { if (quiz.step >= QSTEPS[quiz.kind] - 1) { finishQuiz(); return true; } quiz.step++; haptic(); render(true); return true; }
      if (a === 'qback') { quiz.step = Math.max(0, quiz.step - 1); haptic(); render(true); return true; }
      if (a === 'qset') {
        var i = id.indexOf(':'), f = id.slice(0, i), v = id.slice(i + 1), A = quiz.a;
        if (f === 'goals' || f === 'floor' || f === 'tags') { A[f] = A[f] || []; var k = A[f].indexOf(v); if (k >= 0) A[f].splice(k, 1); else A[f].push(v); }
        else if (f === 'gear') A.gear = v;
        else A[f] = A[f] === +v ? undefined : +v;
      }
      else if (a === 'qtog') quiz.a[id] = !quiz.a[id];
      else if (a === 'qhab') { HB.tap(S, id, d); save(); toast('Ticked'); }
      else if (a === 'qtodo') { HB.finish(S, id, { day: d }); save(); toast('Done'); }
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
        '<p class="small muted" style="text-align:center" id="btime">' + (b.done ? esc(b.doneText || '') : Math.round(total / 60) + ' min') + '</p>' +
        (!b.done && liveWanted() ? '<p class="livehr" id="bhr" aria-live="polite">' + liveText(b) + '</p>' : '') + '</div>';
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
    if (liveWanted() && (!b.lastTake || Date.now() - b.lastTake > 1000)) { b.lastTake = Date.now(); liveTake(b); var bh = document.getElementById('bhr'); if (bh) bh.innerHTML = liveText(b); }
  }
  function endBreath(full) {
    var b = breath; if (!b) return;
    clearInterval(b.timer); b.timer = null; b.running = false;
    var min = Math.round((Date.now() - b.t0) / 6000) / 10;
    if (full) min = b.min;
    liveFinish(b);
    var hv = (b.hr || []).filter(function (x) { return x[1] >= 30 && x[1] <= 230; }), hrTxt = '';
    if (hv.length >= 6) {
      var q = Math.max(1, Math.floor(hv.length / 4)), avg = function (l) { return Math.round(l.reduce(function (a, x) { return a + x[1]; }, 0) / l.length); };
      var a0 = avg(hv.slice(0, q)), a1 = avg(hv.slice(-q));
      hrTxt = ' Heart rate ' + a0 + ' to ' + a1 + ' bpm' + (a1 < a0 ? ', down ' + (a0 - a1) + '.' : '.');
    }
    if (min >= 0.5) { LS.add(S, 'breath', { pattern: b.k, min: min }, { at: nowAt(HB.today(S)) }); save(); b.doneText = min + ' min of ' + QZ.pattern(b.k).name.toLowerCase() + ' logged.' + hrTxt; }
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
    else if (a === 'qbgo') { b.running = true; b.done = false; b.t0 = Date.now(); b.lastI = undefined; b.hr = []; liveBegin('Breathing', b.t0); render(); b.timer = setInterval(breathTick, 80); breathTick(); haptic(); return true; }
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
    const showFood = () => {
      if (flow === 'food') { logForm.meal = mealNow(); render(true); }
      else go('log');
    };
    var known = null; LS.items(S, 'food').forEach(function (x) { if (x.barcode === code) known = x; });
    logDay = logDay || HB.today(S); logEdit = null; logType = 'food'; tab = 'log'; logForm.sets = null; logForm.mode = null;
    logForm.base = null; logForm.qty = logForm.meal = null; logForm.editNums = false; logForm.fav = false; fsearch = null;
    if (known) { logForm.pre = Object.assign({}, known); delete logForm.pre.id; logForm.base = Object.assign({}, logForm.pre); toast('Found ' + known.name + ' in your foods'); showFood(); return; }
    logForm.pre = { barcode: code };
    if (foodNet === null && hasNative()) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    if (!(foodNet && hasNative())) { toast('New barcode. Type it in once and Lumen remembers it.'); showFood(); return; }
    toast('Looking up the barcode…');
    const draft = logForm.pre;
    callAsync('foodLookup', { code: code }).then(function (o) {
      if (tab !== 'log' || logType !== 'food' || logForm.pre !== draft) return;
      if (o && o.ok && o.found) {
        ['name', 'qty', 'unit'].concat(NUTR).forEach(function (k) { if (o[k] !== undefined) logForm.pre[k] = o[k]; });
        if (o.serving && o.unit === 'serving') logForm.pre.unit = 'serving (' + o.serving + ')';
        logForm.pre.db = 'Open Food Facts'; cafFill(logForm.pre); logForm.base = Object.assign({}, logForm.pre); toast('Found ' + o.name + (o.serving ? ', per serving (' + o.serving + ')' : ', per 100 g') + '. Check the numbers.'); }
      else toast(o && o.ok ? 'Not in the food database. Type it in once and Lumen remembers it.' : (o && o.error) || 'Lookup failed');
      showFood();
    });
  }
  /* 0.55: your own free keys. A USDA key lifts the shared DEMO_KEY limit (often used up); a FatSecret key adds
     current restaurant menus and newer branded foods. Both stay in the phone's settings file, never in the
     exported data, and go only to their own service. */
  var foodKeys = null;
  function foodKeyInfo() {
    if (foodKeys === null) try { var g = call('foodGet'); foodKeys = { usda: !!g.ownKey, fs: !!g.fatsecret }; } catch (e) { foodKeys = { usda: false, fs: false }; }
    return foodKeys;
  }
  /* 0.89 Your day: how the Food page lays out this phone's day (Ev's pick: a plain list of times). */
  var fdPick = null;
  function yourDayCard() {
    var fd = FY.settings(S), foods = LS.items(S, 'food').slice().sort(function (a, b) { return Number(!!b.fav) - Number(!!a.fav) || a.name.localeCompare(b.name); });
    var h = kick('Your day') + '<div class="glass card fd-set"><p class="small muted">How the Food page lays out your day. Each phone keeps its own.</p><div class="seg">' +
      [['timeline', 'List'], ['meals', 'Meals'], ['times', 'Set Times']].map(function (o) { return '<button data-act="xfdmode" data-id="' + o[0] + '"' + (fd.mode === o[0] ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + o[1] + '</button>'; }).join('') + '</div>' +
      '<p class="small muted">' + { meals: 'Breakfast, lunch, dinner and snacks, with your usual meal one tap away.', times: 'A food you have at set times, such as a shake at 7, 9 and 11. Each time is one tap, with an optional reminder.', timeline: 'Everything you eat in time order, with no meals or times to fill.' }[fd.mode] + '</p></div>';
    if (fd.mode !== 'times') return h;
    fd.routines.forEach(function (r) {
      var it = foods.filter(function (x) { return x.id === r.food; })[0];
      h += '<div class="glass card fd-set"><div class="between"><h2 class="df-name">' + esc(r.name) + '</h2><button class="chip" data-act="xfdchg" data-id="' + esc(r.id) + '">Change Food</button></div>' +
        (it ? '<p class="small muted">' + esc(foodPortion(it)) + ' each time</p>' : '<p class="small muted">Not a saved food, so it logs by name only. Change Food to pick one with its calories.</p>');
      if (fdPick === r.id) h += foods.length ? '<div class="chips fd-chips">' + foods.slice(0, 30).map(function (x) { return '<button class="chip' + (x.id === r.food ? ' on' : '') + '" data-act="xfdpick" data-id="' + esc(r.id + '|' + x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '</div>' : '<p class="small muted">No saved foods yet. Log the food once from the Food page, then pick it here.</p>';
      h += '<div class="fd-times">' + (r.times || []).map(function (t) {
        return '<div class="row"><span class="k entry"><b>' + FY.clock(t) + '</b><i>' + esc(FY.slotName(r, t)) + '</i></span><button class="x" data-act="xfdtdel" data-id="' + esc(r.id + '|' + t) + '" aria-label="Remove ' + FY.clock(t) + '">×</button></div>';
      }).join('') + '</div>' +
        '<div class="fd-add"><input id="fdt-' + esc(r.id) + '" type="time" aria-label="New time"><button class="btn ghost" data-act="xfdtadd" data-id="' + esc(r.id) + '">Add a Time</button></div>' +
        '<button class="tgl' + (r.remind ? ' on' : '') + '" data-act="xfdrem" data-id="' + esc(r.id) + '"><span><b>Remind me</b><i>A notification at each time, with a Had It button</i></span><em></em></button>' +
        '<button class="linkbtn" data-act="xfdrdel" data-id="' + esc(r.id) + '">Remove ' + esc(r.name) + '</button></div>';
    });
    return h + '<button class="btn ghost" data-act="xfdradd">' + (fd.routines.length ? 'Add Another Routine' : 'Add a Routine') + '</button>';
  }
  function fdSave(fn) {
    var f = S.foodDay = Object.assign({ mode: 'timeline', routines: [] }, S.foodDay);
    f.routines = (f.routines || []).slice(); fn(f); save(); render();
  }
  function foodCard() {
    if (!hasNative()) return '';
    if (foodNet === null) try { foodNet = !!call('foodGet').net; } catch (e) { foodNet = false; }
    var k = foodKeyInfo(), keyIn = function (id, saved, ph) {
      return '<input id="' + id + '" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="' + (saved ? '•••••••• saved' : ph) + '">';
    };
    var h = kick('Food search') + '<div class="glass card">' + toggle('xfoodnet', foodNet, 'Search food databases online', 'Sends only what you type or the barcode number.');
    h += '<p class="small muted foodsrc">Searching ' + ['USDA' + (k.usda ? ' (your key)' : ''), 'Open Food Facts', k.fs ? 'FatSecret' : ''].filter(Boolean).join(', ') + '.' +
      (k.fs ? '' : ' Add a free FatSecret key below for current restaurant menus and newer packaged foods.') + '</p>';
    h += '<details class="more how keys"' + (k.fs && k.usda ? '' : ' open') + '><summary>Your own free keys</summary>' +
      '<div class="keygrp"><p class="small muted"><b>FatSecret</b> has today\'s chain menus and new products. Sign up free at platform.fatsecret.com (Basic plan), open Manage API Keys, and copy the <b>REST API OAuth 1.0</b> Consumer Key and Consumer Secret.</p>' +
      fld('FatSecret Consumer Key', keyIn('fs-key', k.fs, 'Consumer Key')) + fld('FatSecret Consumer Secret', keyIn('fs-sec', k.fs, 'Consumer Secret')) + '</div>' +
      '<div class="keygrp"><p class="small muted"><b>USDA</b> without a key shares one small public limit with everyone, so searches can stop for an hour. A free key from api.data.gov/signup takes a minute.</p>' +
      fld('USDA key', keyIn('fdc-key', k.usda, 'api.data.gov key')) + '</div>' +
      '<div class="row2"><button class="btn" data-act="xfoodkeys">Save keys</button>' + (k.fs || k.usda ? '<button class="btn ghost" data-act="xfoodkeysclear">Remove keys</button>' : '') + '</div></details>';
    h += '<details class="more how"><summary>About food data</summary><p class="small muted">Search looks in USDA FoodData Central, Open Food Facts and, with your key, FatSecret. New barcodes look in Open Food Facts. Only your search words or the barcode number are sent, with no name or account. Foods you log stay on this phone and work offline. With search off, you type a new food in once and Lumen remembers it.</p><p class="small muted">Nutrition data: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central; Open Food Facts contributors (ODbL); and Powered by fatsecret.</p></details></div>';
    return h;
  }

  /* ---------- Health Connect ---------- */
  /* Optional write of sexual activity to Health Connect (HealthWrite.java). S.hcSexSent = { entry id: mod written }.
     New or edited entries are written (Health Connect updates by Lumen's id), deleted ones removed. */
  var hcSexBusy = false;
  function hcSexItem(e) {
    var p = e.at.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/), ms = new Date(+p[1], +p[2] - 1, +p[3], +p[4], +p[5]).getTime();
    return { id: e.id, ms: ms, off: -new Date(ms).getTimezoneOffset() * 60, ver: e.mod || 0, prot: e.protection === 'none' ? 'unprotected' : e.protection ? 'protected' : 'unknown' };
  }
  function hcSexPlan() {
    var sent = S.hcSexSent || {}, live = {}, items = [], del = [];
    S.log.forEach(function (e) { if (e && e.type === 'sexual') { if (!e.del) { live[e.id] = 1; if (sent[e.id] !== e.mod && items.length < 200) items.push(hcSexItem(e)); } } });
    Object.keys(sent).forEach(function (id) { if (!live[id] && del.length < 200) del.push(id); });
    return { items: items, del: del };
  }
  L._hcSexPlan = hcSexPlan;
  function hcSexSync() {
    if (!S.hcWriteSex || !hasNative() || hcSexBusy || blocked || S.sample) return;
    var plan = hcSexPlan(); if (!plan.items.length && !plan.del.length) return;
    hcSexBusy = true;
    callAsync('hcWriteSync', plan).then(function (o) {
      hcSexBusy = false;
      if (!o || !o.ok) return;
      var sent = S.hcSexSent = S.hcSexSent || {};
      plan.items.forEach(function (x) { sent[x.id] = x.ver; }); plan.del.forEach(function (id) { delete sent[id]; });
      save();
    }, function () { hcSexBusy = false; });
  }
  /* Optional write of weight, body fat, water, food and workouts (hcwrite.js plans it, HealthWrite.syncAll writes it). */
  var hcAllBusy = false;
  function hcAllSync(skip = []) {
    if (!hasNative() || hcAllBusy || blocked || S.sample || !S.hcw?.on) return;
    const target = S.hcw, batch = HW.plan(S, today(), 300, skip);
    if (!batch.put.length && !batch.del.length) return;
    hcAllBusy = true;
    callAsync('hcWriteAll', {items:batch.put, del:batch.del}).then(function (o) {
      hcAllBusy = false;
      if (!o?.ok || S.hcw !== target || blocked) return;
      const skipped = o.skipped || [], mark = HW.confirmed(batch, skipped);
      // save() itself schedules syncPhone. Saving an empty receipt would
      // repeat denied writes forever and rebuild every reminder on each pass.
      if (Object.keys(mark).length) { HW.done(S, mark); save(); }
      else if (batch.more && skipped.length) {
        setTimeout(() => { if (S.hcw === target) hcAllSync(skip.concat(skipped)); }, 500);
      }
    }, function () { hcAllBusy = false; });
  }
  function hcStatus() { try { return hasNative() ? call('hcStatus') : null; } catch (e) { return null; } }
  function hcCard() {
    var st = hcStatus();
    if (!st) return '';
    var h = kick('Read from Health Connect') + '<div class="glass card" id="hc">';
    if (!st.available) return h + '<p class="hint first">Health Connect needs Android 14 or later.</p></div>';
    h += '<p class="hint first">' + (S.hcLast ? '<span class="pill ok">Imported</span> ' : '') + 'Brings in what other apps saved: sleep, heart rate, steps and workouts. Lumen only reads it.</p>';
    if (hcPending) {
      var p = hcPending.p;
      h += '<div class="glass card" style="margin:10px 0"><b>Ready to bring in ' + p.days + ' days</b><p class="small muted">' + esc((p.first || '') + ' to ' + (p.last || '')) + ', from ' + esc(p.apps.join(', ') || 'no app') + '. ' +
        p.nights + ' nights of sleep, ' + p.hrDays + ' days of heart rate, ' + p.hrvDays + ' of HRV, ' + p.stepDays + ' of steps, ' + p.tempDays + ' of temperature, ' + p.workouts + ' workouts. ' +
        p.newDays + ' new days, ' + p.filledDays + ' days filled in. Nothing is written until you confirm.</p>' +
        (p.changed ? '<button class="btn" data-act="xhcok">Bring it in</button>' : '<p class="small">Lumen already has all of this.</p>') + '<button class="btn ghost" data-act="xhcno">Cancel</button></div>';
    }
    if (hcBusy) h += '<p class="small" id="hcmsg">' + esc(hcMsg || 'Reading…') + '</p>';
    else if (st.missing.length && !st.granted.length) h += '<button class="btn" data-act="xhcask">Allow reading</button>';
    else if (st.missing.length) h += '<button class="btn' + (hcPending ? ' ghost' : '') + '" data-act="xhcread">Read Health Connect now</button><div class="inrow hcrest"><p class="hint">Not allowed yet: ' + esc(st.missing.map(function (x) { return x.replace(/^READ_/, '').toLowerCase().replace(/_/g, ' '); }).join(', ')) + '.</p><button class="btn ghost slim" data-act="xhcask">Allow the rest</button></div>';
    else {
      h += '<button class="btn' + (hcPending ? ' ghost' : '') + '" data-act="xhcread">Read Health Connect now</button>';
    }
    if (st.granted.length) h += toggle('xhcauto', S.hcAuto !== false, 'Log new workouts and steps by itself', 'Checks the last 7 days when Lumen opens.');
    h += '<details class="more how"><summary>What it brings in</summary><p class="hint first">The ring maker\'s app above all: sleep, heart rate, HRV, breathing, blood oxygen, temperature, steps, calories and workouts. It stays on this phone. Data from the ring itself or an export always wins; Health Connect only fills gaps.</p></details></div>';
    var wk = st.writeKinds || [];
    h += kick('Write to Health Connect') + '<div class="glass card">';
    h += toggle('xhcall', !!(S.hcw && S.hcw.on) && wk.length > 0, 'Share what you log', 'Weight, body fat, water, food and workouts you log in Lumen, so other apps can use them.' + (S.hcw && S.hcw.on && wk.length < 5 ? ' Not allowed yet: ' + ['weight', 'fat', 'water', 'food', 'exercise'].filter(function (k) { return wk.indexOf(k) < 0; }).join(', ') + '.' : ''));
    h += toggle('xhcsex', !!S.hcWriteSex && !!st.writeSex, 'Share sexual activity', 'Only the time and whether protection was used. Partner or solo is never shared.');
    h += '<p class="hint">Both stay off unless you switch them on. Edits and deletes follow. What came from Health Connect is never written back.</p>';
    h += '<details class="more how"><summary>More options</summary>';
    if (S.hcLast) h += '<p class="small muted">Last read ' + esc(S.hcLast.at.slice(0, 10)) + ', ' + S.hcLast.days + ' days.</p>';
    if (st.granted.length) h += '<p class="small muted">Each workout is logged once. One you already logged near the same time is skipped, and one you delete stays gone.</p>';
    if (st.granted.length && !st.history && st.sdk >= 35) h += '<p class="small muted">Without "past data" access, Health Connect only shares the last 30 days.</p>';
    h += '<button class="btn ghost" data-act="xhcopen">Change permissions</button></details>';
    return h + '</div>';
  }
  L.hcProgress = function (m) { hcMsg = m; var el = document.getElementById('hcmsg'); if (el) el.textContent = m; };
  // The quiet check on open: new workouts and steps from the last week log themselves.
  var hcAutoAt = 0, hcReading = false;
  function hcWasOn() { return !!(S.hcBackfill || S.hcLast); }
  function hcAuto(force, quiet) {
    if (blocked) return false;
    if (!hasNative() || S.hcAuto === false || hcBusy || hcReading) return;
    if (!force && Date.now() - hcAutoAt < 15 * 60e3) return;
    var st = hcStatus();
    if (!st || !st.available || !st.granted || !['READ_EXERCISE', 'READ_STEPS', 'READ_SLEEP', 'READ_HEART_RATE', 'READ_HEART_RATE_VARIABILITY'].some(function (k) { return st.granted.indexOf(k) >= 0; })) {
      // 0.52: access was taken away (Health Connect's own settings, a phone reset, an app update) after Lumen had been
      // reading it. Without a word, steps and workouts just stop coming. Say so once a day.
      if (st && st.available && st.granted && hcWasOn() && S.hcLostSeen !== today()) { S.hcLostSeen = today(); save(); toast('Lumen can\'t read Health Connect anymore, so steps and workouts stopped coming in. Allow it again in Settings › Health Connect.'); }
      return;
    }
    hcAutoAt = Date.now(); hcReading = true;
    // The whole history once (and again when the past-data permission is newly allowed), so the baseline and
    // the roadmap start from months of nights instead of waiting weeks. It only fills what a day doesn't have.
    var backfill = !S.hcBackfill || (st.history && !S.hcBackfill.history);
    callAsync('hcRead', backfill ? { years: 10 } : { days: 7 }).then(function (o) {
      if (blocked || S.hcAuto === false || !o || !o.ok) return;
      var plan = HC.auto(o, S), sd = Object.keys(plan.steps), built = HC.build(o), nights = 0, stepsWas = movedNow(), zn = 0;
      try { zn = ZN.collect(S, o, today()); } catch (x) { zn = 0; }
      if (Object.keys(built.days).length && S.sample) dropSample();
      built.days = srcCheck(built.days, null);
      nights = HC.merge(S.days, built);
      stepsSeen(stepsWas);
      if (backfill) { S.hcBackfill = { at: new Date().toISOString(), history: !!st.history, days: nights }; cache = {}; bedC = null; }
      if (nights) { cache = {}; bedC = null; }
      if (backfill && nights) toast('Brought in ' + nights + ' days of history from Health Connect');
      if (!plan.entries.length && !sd.length) { if (nights || backfill || zn) { save(); render(); } else if (force && !quiet) toast('Nothing new in Health Connect'); return; }
      if (S.sample) dropSample();
      var added = [];
      plan.entries.forEach(function (e) {
        try { added.push(LS.add(S, e.type, e.fields, { id: e.id, at: e.at, src: 'hc' })); } catch (x) { }
      });
      sd.forEach(function (d) { var h = S.days[d] = S.days[d] || { src: 'hc' }; h.steps = plan.steps[d]; h.stepsSrc = 'hc'; h.stepsSource = built.days[d].stepsSource; });
      stepsSeen(stepsWas);
      save(); render();
      if (added.length === 1) toast('Logged from Health Connect: ' + (added[0].activity || added[0].name) + ', ' + added[0].min + ' min');
      else if (added.length) toast('Logged ' + added.length + ' workouts from Health Connect');
      else if (force && !quiet) toast('Steps updated');
    }).finally(function(){ hcReading=false; finishAuto(); });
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
  function openSet(k) { toSettings(k); }
  function xAct(a, id) {
    try {
      if (a === 'xset') { openSet(id); return true; }
      if (/^xal/.test(a) && alertsAct(a, id)) return true;
      if (/^xv/.test(a) && vaultAct(a)) return true;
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
      if (a === 'xunhide') {
        var was = S.neverSuggest && S.neverSuggest[id];
        if (was) { delete S.neverSuggest[id]; save(); render(); toastUndo(was.label + ' can show again', function () { (S.neverSuggest = S.neverSuggest || {})[id] = was; save(); render(); }); }
        return true;
      }
      if (a === 'xstepauto') {
        if (stepAutoOn() && S.stepAuto && S.stepAuto.goal) {
          // Turning it off keeps today's goal as the fixed one.
          var pk = Object.keys(S.plans || {}).filter(function (k) { return k <= today(); }).sort().pop();
          (S.plans ||= {})[today()] = Object.assign({}, pk ? S.plans[pk] : {}, { steps: S.stepAuto.goal });
        }
        S.stepAuto = stepAutoOn() ? Object.assign({}, S.stepAuto, { on: false }) : {}; cache = {}; stepAutoSync(); save(); render();
        toast(stepAutoOn() ? 'Step goal adapts weekly' : 'Step goal fixed at ' + fmtNum(OP.plan(S, today()).steps)); return true;
      }
      if (a === 'xalt') {
        var af = String(val('alt-ft')).replace(/,/g, '');
        if (af && !(+af >= -1500 && +af <= 18000)) { toast('Altitude is between −1,500 and 18,000 ft'); return true; }
        if (af) S.altFt = Math.round(+af); else delete S.altFt;
        save(); render(); toast(af ? 'Altitude saved' : 'Altitude cleared'); return true;
      }
      if (a === 'xmstage') {
        S.cycle = Object.assign({}, S.cycle, { stage: id }); save(); render();
        toast(id === 'cycling' ? 'Regular cycle tracking' : id === 'peri' ? 'Perimenopause: menopause symptoms and insights are in Cycle' : 'After menopause: symptoms and insights are in Cycle');
        return true;
      }
      if (/^xfd/.test(a)) {
        var ri = String(id || '').split('|');
        var rr = function (f) { return f.routines.filter(function (r) { return r.id === ri[0]; })[0]; };
        if (a === 'xfdmode' && FY.MODES.indexOf(id) >= 0) { fdSave(function (f) { f.mode = id; }); toast({ meals: 'Food is by meal', times: 'Food is by your own times', timeline: 'Food is a plain list' }[id]); return true; }
        if (a === 'xfdradd') {
          var fav = LS.items(S, 'food').filter(function (x) { return x.fav; })[0] || LS.recent(S, 'food', 1)[0];
          var nid = 'r' + Date.now().toString(36);
          fdSave(function (f) { f.routines.push({ id: nid, food: fav ? fav.id : '', name: fav ? fav.name : 'Food', times: [], remind: false }); });
          fdPick = nid; render(); return true;
        }
        if (a === 'xfdchg') { fdPick = fdPick === id ? null : id; render(); return true; }
        if (a === 'xfdpick') {
          var it = LS.items(S, 'food').filter(function (x) { return x.id === ri[1]; })[0]; if (!it) return true;
          fdPick = null; fdSave(function (f) { var r = rr(f); if (r) { r.food = it.id; r.name = it.name; delete r.label; } }); return true;
        }
        if (a === 'xfdtadd') {
          var tv = val('fdt-' + ri[0]);
          if (!FY.okTime(tv)) { toast('Pick a time first'); return true; }
          fdSave(function (f) { var r = rr(f); if (r) r.times = FY.cleanTimes((r.times || []).concat(tv)); }); toast(FY.clock(tv) + ' added'); return true;
        }
        if (a === 'xfdtdel') { fdSave(function (f) { var r = rr(f); if (r) r.times = (r.times || []).filter(function (t) { return t !== ri[1]; }); }); return true; }
        if (a === 'xfdrem') { var on = false; fdSave(function (f) { var r = rr(f); if (r) on = r.remind = !r.remind; }); toast(on ? 'Reminders on at each time' : 'Reminders off'); return true; }
        if (a === 'xfdrdel') { ask('Remove this routine?', 'What you already logged stays.', 'Remove', function () { fdSave(function (f) { f.routines = f.routines.filter(function (r) { return r.id !== ri[0]; }); }); }, true); return true; }
        return false;
      }
      if (a === 'xglp') {
        S.glp = Object.assign({}, S.glp, { on: !glpOn() }); save(); render();
        toast(glpOn() ? 'GLP-1 log is on. Find it on Log.' : 'GLP-1 log is off and hidden');
        return true;
      }
      if (a === 'xcycle') {
        S.cycle = Object.assign({}, S.cycle, { on: !cycleOn(), asked: true }); save(); render();
        toast(cycleOn() ? 'Cycle tracking is on. Find it on Log.' : 'Cycle tracking is off and hidden');
        return true;
      }
      if (a === 'xhrmax') {
        var mxv = val('hr-max'), agv = val('hr-age');
        if (mxv && !(+mxv >= 120 && +mxv <= 230)) { toast('Max heart rate is between 120 and 230'); return true; }
        if (agv && !(+agv >= 10 && +agv <= 100)) { toast('Age is between 10 and 100'); return true; }
        if (mxv) S.hrMax = Math.round(+mxv); else delete S.hrMax;
        if (agv) S.hrAge = Math.round(+agv); else delete S.hrAge;
        cache = {}; save(); render(); toast(ZN.maxHr(S) ? 'Zones use ' + ZN.maxHr(S) + ' bpm' : 'Max heart rate cleared'); return true;
      }
      if (a === 'xquickdays') { S.quickDays = +id || 30; save(); render(); toast('One-tap list keeps ' + S.quickDays + ' days'); return true; }
      if (a === 'xcombodel') { if (LS.dropCombo(S, id)) { save(); render(); toast('Meal removed'); } return true; }
      if (a === 'xfpick') { foodPick(id); haptic(); render(); var lf = document.getElementById('logform'); if (lf && lf.scrollIntoView) lf.scrollIntoView(); return true; }
      if (a === 'xfoodkeys' || a === 'xfoodkeysclear') {
        var kv = a === 'xfoodkeys' ? { fsKey: val('fs-key').trim(), fsSecret: val('fs-sec').trim(), fdcKey: val('fdc-key').trim() } : { fsKey: '', fsSecret: '', fdcKey: '' };
        if (a === 'xfoodkeys') {
          if (!kv.fsKey !== !kv.fsSecret) { toast('FatSecret needs both the Consumer Key and the Consumer Secret'); return true; }
          if (!kv.fsKey) { delete kv.fsKey; delete kv.fsSecret; }
          if (!kv.fdcKey) delete kv.fdcKey;
          if (!Object.keys(kv).length) { toast('Type a key first'); return true; }
        }
        var fr; try { fr = call('foodSet', kv); } catch (e) { fr = { ok: false, error: e.message }; }
        if (fr && fr.ok === false) { toast(fr.error || 'That key doesn\'t look right'); return true; }
        foodKeys = null; foodCache = {}; render();
        toast(a === 'xfoodkeys' ? 'Saved. Search the Log to try it.' : 'Keys removed'); return true;
      }
      if (a === 'xfoodnet') {
        var netFlip = function () { call('foodSet', { net: !foodNet }); foodNet = !foodNet; render(); };
        if (!foodNet) { ask('Search food databases online?', 'Lumen sends only your search words or the barcode number to USDA, Open Food Facts and, if you add a key, FatSecret.', 'Turn on', netFlip); return true; }
        netFlip(); return true;
      }
      if (a === 'xhcask') { callAsync('hcAsk').then(function (o) { if (o && o.granted && o.granted.length) hcRead(); else { toast('Nothing allowed. You can allow it in Health Connect permissions.'); render(); } }); return true; }
      if (a === 'xhcread') { hcRead(); return true; }
      if (a === 'xhcauto') { S.hcAuto = S.hcAuto === false; save(); render(); toast(S.hcAuto ? 'Workouts and steps will log themselves' : 'Automatic logging off'); if (S.hcAuto) hcAuto(true); return true; }
      if (a === 'xhcall') {
        var W = HW.state(S);
        if (W.on) { W.on = false; save(); render(); toast('No longer writing to Health Connect. What was written stays there.'); return true; }
        callAsync('hcWriteAllAsk', {}).then(function (o) {
          if (o && (o.writeKinds || []).length) {
            // From the last 30 days on, so the record other apps see starts with some history.
            W.on = true; if (!W.since) W.since = SC.addDays(today(), -30); save(); render(); toast('What you log will be written to Health Connect'); hcAllSync();
          } else { render(); toast('Health Connect did not allow writing'); }
        });
        return true;
      }
      if (a === 'xhcsex') {
        if (S.hcWriteSex) { S.hcWriteSex = false; save(); render(); toast('No longer writing to Health Connect. What was written stays there.'); return true; }
        callAsync('hcWriteAsk', {}).then(function (o) {
          if (o && o.writeSex) { S.hcWriteSex = true; save(); render(); toast('Sexual activity will be written to Health Connect'); hcSexSync(); }
          else { render(); toast('Health Connect did not allow writing'); }
        });
        return true;
      }
      if (a === 'xhcopen') { call('hcOpen'); return true; }
      if (a === 'xhcno') { hcPending = null; render(); return true; }
      if (a === 'xhcok') {
        if (!hcPending) return true;
        dropSample();
        var stepsWas = movedNow(), n = (hcPending.built.days = srcCheck(hcPending.built.days, null), HC.merge(S.days, hcPending.built));
        stepsSeen(stepsWas);
        S.hcLast = { at: new Date().toISOString(), days: n };
        hcPending = null; cur = null; save();
        toast('Brought in ' + n + ' days from Health Connect'); go('today'); return true;
      }
    } catch (err) { toast(err.message); return true; }
    return false;
  }

  /* ---------- 0.79 safety: crisis first, and a statin with muscle symptoms (safety.js) ---------- */
  var SF = window.LumenSafety, support = null, supportSince = Date.now(), supportSeen = {}, supportDayMem = null;
  var SUPPORT_KEY = 'lumen.support.v1';
  // The day the support card is showing for. Kept on this device only, like a draft: never in the saved state, a
  // backup, the widget or a sync, because that it showed is as private as what was written.
  function supportDay() { try { return localStorage.getItem(SUPPORT_KEY) || supportDayMem; } catch (_) { return supportDayMem; } }
  function setSupportDay(d) { supportDayMem = d; try { localStorage.setItem(SUPPORT_KEY, d || ''); if (!d) localStorage.removeItem(SUPPORT_KEY); } catch (_) { } }
  /* Crisis first: every entry added or changed since the last look (each carries the time it was last touched) is
     read for words about ending one's life or hurting oneself. save() calls this and every change goes through
     save(), so no form, check-in or note has to remember to ask. When something is found the support page opens at
     once, over whatever was on screen, and a card stays at the top of Today for the rest of the day. Nothing about
     the entry is copied anywhere. */
  function supportScan() {
    var since = supportSince, hit = false; supportSince = Date.now();
    if (!SF || !S || !S.log || S.sample) return;
    function fresh(e) { if (!e || e.del || !(e.mod >= since) || supportSeen[e.id] === e.mod) return false; supportSeen[e.id] = e.mod; return true; }
    for (var i = S.log.length - 1; i >= 0 && !hit; i--) {
      var e = S.log[i];
      if (fresh(e)) hit = SF.selfHarm(SF.textOf(e), e.type === 'strength' || e.type === 'cardio' || e.type === 'workout' || e.type === 'food');
    }
    // Saved list items too: a supplement or medicine has a "For my doctor" note.
    Object.keys(S.items || {}).forEach(function (k) {
      (S.items[k] || []).forEach(function (x) { if (!hit && fresh(x)) hit = SF.selfHarm(SF.textOf(x), k !== 'supplement'); });
    });
    if (hit) supportOpen();
  }
  function supportOpen() {
    setSupportDay(today());
    closeOverlays(); panel = '';
    support = { at: Date.now() };
    hushToast();
    setTimeout(function () { if (support) render(true); }, 0);
  }
  /* The notes for the doctor save as they are typed, so they are read when the field is left, and only when the words
     were not there before: adding a line to a note that already has them does not bring the page back. */
  var supportNoteWas = null;
  function supportNote(text) {
    if (!SF || S.sample) return;
    var was = supportNoteWas; supportNoteWas = String(text || '');
    if (SF.selfHarm(supportNoteWas) && !(was !== null && SF.selfHarm(was))) supportOpen();
  }
  // Put away whatever message is showing, with its Undo tap area.
  function hushToast() {
    var t = document.getElementById('toast'); if (!t) return;
    clearTimeout(toast.t); t.classList.remove('on', 'act'); t.onclick = null; t.innerHTML = '';
  }
  function helpButtons() {
    return '<div class="sf-acts"><button class="btn" data-act="sf-call" data-id="988">Call 988</button><button class="btn ghost" data-act="sf-text" data-id="988">Text 988</button></div>';
  }
  function viewSupport() {
    return '<div class="sf-page" role="alertdialog" aria-labelledby="sf-h"><h1 id="sf-h">You don\'t have to carry this alone</h1>' +
      '<p>Something you wrote sounds heavy. If you are thinking about ending your life or hurting yourself, please talk to someone now. It is free, private and open at any hour.</p>' +
      helpButtons() +
      '<p class="small">988 is the Suicide and Crisis Lifeline in the United States. If you are in danger right now, call 911. Outside the United States, call your local emergency number.</p>' +
      '<p class="small muted">Lumen is showing this because of words in what you just saved. Nothing about it leaves this phone. If it read you wrong, close it and carry on.</p>' +
      '<button class="btn ghost" data-act="sf-close">Back to Lumen</button></div>';
  }
  function supportCard() {
    if (supportDay() !== today()) return '';
    return '<div class="glass card sf-card"><b>Support is here at any hour</b><p>Call or text 988 to talk with someone. Free and private.</p>' + helpButtons() +
      '<button class="linkbtn" data-act="sf-hide">Hide this</button></div>';
  }
  /* A statin on the list and muscle pain or weakness, or dark urine, in the last 7 days (SF.statinPrompt): a prompt to
     tell the clinician, closed until tapped so what was logged is not on Today at a glance. "Got it" puts it away
     until something new is logged or it becomes a same-day matter; it can't be hidden for good. Lumen says nothing
     about the medicine itself. */
  function statinNow() {
    if (!SF || S.sample) return null;
    var d = today(), items = LS.items(S, 'supplement');
    if (!SF.statinName(items)) return null;
    var week = []; for (var i = 0; i < 7; i++) week = week.concat(LS.forDay(S, SC.addDays(d, -i)));
    var p = SF.statinPrompt(items, week, d);
    if (p) p.ack = p.key + (p.today ? '!' : '');
    return p;
  }
  function statinCard() {
    var p = statinNow();
    if (!p || (S.safetyAck && S.safetyAck.statin === p.ack)) return '';
    var noted = String((S.visit || {}).note || '').indexOf(p.note) >= 0;
    return '<details class="nstep sf-step' + (p.today ? ' now' : '') + '" data-fold="sf:statin:' + esc(p.ack) + '"><summary class="today-action"><span><small>For your safety</small><b>' + esc(p.title) + '</b></span>' + CHEV + '</summary>' +
      '<i>' + esc(p.text) + '</i><div class="stepact">' + (noted ? '<button class="btn" data-act="sf-ack">Got it</button>' :
        '<button class="btn" data-act="sf-note">Add to my appointment notes</button><button class="linkbtn" data-act="sf-ack">Got it</button>') + '</div></details>';
  }
  function safetyAct(a, id) {
    if (a === 'call' || a === 'text') {
      var to = id === '911' ? '911' : '988', manual = a === 'call' ? 'Dial ' + to + ' from your phone app' : 'Text ' + to + ' from your messages app';
      if (window.LumenNative) { var r = null; try { r = call('dial', { to: to, how: a }); } catch (e) { r = null; } if (!r || r.ok === false) toast(manual, true); }
      else { try { window.location.href = (a === 'call' ? 'tel:' : 'sms:') + to; } catch (e) { toast(manual, true); } }
      return;
    }
    if (a === 'close') { support = null; cur = null; go('today'); return; }
    if (a === 'hide') { setSupportDay(null); render(); return; }
    var p = statinNow(); if (!p) { render(); return; }
    if (a === 'note') {
      var old = String((S.visit || {}).note || '').trim();
      if (old.indexOf(p.note) < 0) S.visit = Object.assign({}, S.visit, { note: (old ? old + '\n' : '') + p.note });
      S.safetyAck = Object.assign({}, S.safetyAck, { statin: p.ack });
      save(); render(); toast('Added to your appointment notes');
      return;
    }
    if (a === 'ack') { S.safetyAck = Object.assign({}, S.safetyAck, { statin: p.ack }); save(); render(); }
  }
  // Drinks logged the evening before a night: a higher heart rate and lower HRV after them is the alcohol, not an illness.
  function drankBefore(d) { return LS.forDay(S, SC.addDays(d, -1)).some(function (e) { return e.type === 'alcohol' && e.drinks > 0; }); }

  /* ---------- events ---------- */
  document.getElementById('tabs').addEventListener('click', function (e) {
    if (blocked) return;
    var b = e.target.closest('button'); if (!b) return;
    if(longLog && b.getAttribute('data-tab')==='log') { longLog=false; return; }
    if (b.getAttribute('data-tab') === 'log') { fsearch = voiceRes = null; logPane = 'all'; logDay = today(); logType = logEdit = null; wHide = false; }
    if (b.getAttribute('data-tab') === 'trends') {
      tTab = 'overview'; tSearch = tAll = false; tQ = '';
      if (range === 'month') range = 30;
    }
    setFrom = null;
    if (b.getAttribute('data-tab') === 'today') cur = null; // the Today tab always means the newest day, even after opening an older one from Trends
    go(b.getAttribute('data-tab'));
  });
  $view.addEventListener('keydown', function (e) {
    if (e.key==='Enter' && e.target?.id==='q-people') { e.preventDefault(); qAct('qaddperson'); return; }
    if (e.key === 'Enter' && e.target && e.target.id === 'lf-q') { e.preventDefault(); foodSearch(e.target.value); }
    if (e.key === 'Escape' && e.target?.id === 'jq') { e.preventDefault(); auroraAction('close'); return; }
    if (e.key === 'Escape' && e.target?.id === 'tq') { e.preventDefault(); trendAct('vsearch'); return; }
    if (e.key === 'Enter' && e.target && e.target.id === 'tquick') { e.preventDefault(); habAct('tquick', ''); var tq = document.getElementById('tquick'); if (tq && tq.focus) tq.focus(); }
    if (e.key === 'Enter' && e.target && e.target.id === 'hnotenew') { e.preventDefault(); habAct('hnote', ''); }
    if (e.key === 'Enter' && e.target && e.target.id === 'tstepnew') { e.preventDefault(); habAct('taddstep', ''); var ts = document.getElementById('tstepnew'); if (ts && ts.focus) ts.focus(); }
  });
  // 0.91 Duskfall: Escape closes a sheet or steps back, like the phone's Back (a confirmation closes itself on Escape).
  if (document.addEventListener) document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || e.defaultPrevented || askNow || blocked) return;
    var t = e.target && e.target.id; if (t === 'jq' || t === 'tq') return;
    if ($view.querySelector && $view.querySelector('.sheetwrap')) { e.preventDefault(); L.back(); }
  });
  /* Downward drag on a sheet's handle closes it, as Back does (nothing in a sheet is unsaved work: each sheet saves as
     it goes or has its own Save). */
  $view.addEventListener('pointerdown', function (e) {
    var g = e.target && e.target.closest && e.target.closest('.sheetwrap .grab'); if (!g) return;
    var y0 = e.clientY; try { g.setPointerCapture(e.pointerId); } catch (x) { }
    g.onpointerup = function (u) { g.onpointerup = null; if (u.clientY - y0 > 54) L.back(); };
  });
  // A long press on a Log row opens its actions (Android sends contextmenu on long press).
  $view.addEventListener('contextmenu', function (e) {
    // Habits tab: a long press on a habit or to-do row opens its small menu (Edit, Tomorrow or Skip, Delete).
    var pr = !blocked && tab === 'habits' && e.target.closest && e.target.closest('[data-press]');
    if (pr) { e.preventDefault(); habAct(pr.getAttribute('data-press'), pr.getAttribute('data-id')); return; }
    var r = e.target.closest && e.target.closest('.erow2 [data-act="ledit"], .tl-row[data-act="ledit"]');
    if (!r || blocked) return;
    e.preventDefault(); entMenu = r.getAttribute('data-id'); haptic(); render();
  });
  $view.addEventListener('click', function (e) {
    // Tapping the starting midpoint can leave the native range value unchanged.
    if (/^ci-(energy|stress)$/.test(e.target.id || '')) { ciInput(e.target); return; }
    var b = e.target.closest('[data-act],[data-ring],[data-range]');
    // A tap anywhere else closes a row's long-press menu.
    if (!b) { if (press && tab === 'habits' && !blocked) { press = null; render(); } return; }
    const feel=b.getAttribute('data-act');
    if(!blocked && feel?.startsWith('sf-')) { safetyAct(feel.slice(3),b.getAttribute('data-id')); return; }
    if(!blocked && feel?.startsWith('au-')) { auroraAction(feel.slice(3),b.getAttribute('data-id')); return; }
    // A log row picked in the search acts as it does on Log, for today.
    if(panel==='jump' && feel && feel!=='settings') { panel=''; if(/^[lf]/.test(feel)) openLogDay(today()); }
    if(panel==='quick' && ['lpins','lpinlog','fopen','ltag'].includes(feel)) {
      panel='';
      if(logDay!==today()) { openLogDay(today()); toast('The day changed. Check the date and tap again.'); return; }
    }
    if (blocked) {
      if (feel === 'retry-load') boot();
      if (feel === 'recover-backup') restore(true);
      return;
    }
    if (/^(feelsleep|feelmood|feelclear|fcitag)$/.test(feel)) { feelAct(feel,b.getAttribute('data-id')); return; }
    if (b.hasAttribute('data-act') && /^b[a-z]+$/.test(b.getAttribute('data-act')) && briefAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^v[a-z]+$/.test(b.getAttribute('data-act')) && trendAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^m[a-z]+$/.test(b.getAttribute('data-act')) && metAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^l[a-z]+$/.test(b.getAttribute('data-act')) && logAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    // Today's Cycle card and GLP-1 row open their pages under Log, on today.
    if (feel === 'flow' && /^(cycle|glp)$/.test(b.getAttribute('data-id') || '')) { openLogDay(today()); wHide = false; flowAct('fopen', b.getAttribute('data-id')); render(); return; }
    if (b.hasAttribute('data-act') && /^f[a-z]+$/.test(b.getAttribute('data-act')) && flowAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (tab==='today' && ['htap','hopen','htimer'].includes(feel)) { habDay=today(); if(feel!=='htap') go('habits'); }
    if (b.hasAttribute('data-act') && /^[ht][a-z]+$/.test(b.getAttribute('data-act')) && habAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^aw[a-z]+$/.test(b.getAttribute('data-act')) && awayAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^na[a-z]+$/.test(b.getAttribute('data-act')) && naAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^q[a-z]+$/.test(b.getAttribute('data-act')) && qAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-act') && /^x[a-z]+$/.test(b.getAttribute('data-act')) && xAct(b.getAttribute('data-act'), b.getAttribute('data-id'))) return;
    if (b.hasAttribute('data-ring')) { ringSel = b.getAttribute('data-ring'); sheet = 'score'; sheetIn = true; haptic(); render(); return; }
    if (b.hasAttribute('data-range')) { var rg = b.getAttribute('data-range'); range = rg === 'month' ? 'month' : +rg; tvPick = null; haptic(); render(); return; }
    var a = b.getAttribute('data-act'), days = dayList(), nav = navDays(), i = nav.indexOf(cur);
    if (a==='rest-toggle') {
      const d=today(); S.restDays ||= {};
      if (S.restDays[d]) delete S.restDays[d]; else S.restDays[d]=true;
      cache={}; save(); render(); toast(S.restDays[d]?'Activity goals and training suggestions paused until tomorrow':'Activity goals resumed');
    }
    else if (a==='plan-open') openSet('you');
    else if (a==='plan-save') planSave();
    else if (a==='night-tag') {
      const wake=logDay||today();
      flowReset(); flow='tag'; tagDraft={day:SC.addDays(wake,-1),name:''}; render(true);
    }
    else if (a==='measure-open') {
      if (tab!=='log') openLogDay(today());
      logAct('ladd','metric');
    }
    else if (a==='measure-recent') {
      const x=LS.find(S,b.getAttribute('data-id'));
      if (x) { document.getElementById('lf-name').value=x.name||''; document.getElementById('lf-unit').value=x.unit||''; const v=document.getElementById('lf-value'); if (v) v.focus(); }
    }
    else if (a==='measure-pick') {
      const [name,unit]=OP.measures[+b.getAttribute('data-id')];
      document.getElementById('lf-name').value=name; document.getElementById('lf-unit').value=unit;
    }
    else if (a==='food-complete') {
      const d=logDay||today(); S.foodComplete ||= {}; S.foodComplete[d]=!S.foodComplete[d]; save(); render();
    }
    else if (a==='issue-clear') {
      const d=flow==='checkin'?LS.dayOf(S, flowStamp()):logDay||today();
      ask('Mark all reported symptoms resolved for this day?', '', 'Mark resolved', function () { LS.add(S,'mood',{issue:'resolved'},{at:d===today()?nowAt(d):d+'T23:59'}); save(); render(); });
    }
    else if (/^rs[a-z]+$/.test(a)) ringSetupAct(a, b.getAttribute('data-id'));
    else if (a === 'ringcard') openSet('ring');
    else if (a === 'tolog') openLogDay(cur || today());
    else if (a === 'prev' && i > 0) { cur = nav[i - 1]; haptic(); render(); }
    else if (a === 'next' && i < nav.length - 1) { cur = nav[i + 1]; haptic(); render(); }
    else if (a === 'import') startImport();
    else if (a === 'sample') {
      // Sample mode only swaps in made-up ring days. Habits, to-dos, setup and every setting stay as they are.
      S.days = {}; S.imports = []; cache = {}; S.sample = true; P.ingestFile(S.days, 'sample.json', JSON.stringify(SM.make(today(), 90))); save(); cur = null;
      toast('Sample data loaded. Import your own export to replace it.'); go('today');
    }
    else if (a === 'settings') toSettings();
    else if (a === 'totoday') { cur = null; haptic(); render(); }
    else if (a === 'mv-log' || a === 'mv-no') movesAct(a, b.getAttribute('data-id'));
    else if (a === 'setback') { if (tab === 'data' && setSub) { setSub = null; haptic(); render(true); } else leaveSettings(); }
    else if (a === 'howto') { openSet('ring'); setTimeout(function () { var el = document.getElementById('howto'); if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth' }); } }, 60); }
    else if (a === 'backup') backup();
    else if (a === 'ringpair') {
      ask('Pair a factory-reset ring with Lumen?', 'After this, the ring works with Lumen instead of the maker\'s app. The maker\'s app and your account with the maker won\'t get new data from it, Health Connect gets nothing, and the ring maker\'s terms don\'t allow this, so it may affect the warranty. The ring must already be reset and on its charger next to this phone.', 'Pair', function () {
        startPair();
      });
    }
    else if (a === 'ringresume') startPair();
    else if (a === 'ringrestart') {
      ask('Start ring setup over?', 'Lumen deletes the key it saved for this ring. If the ring already took that key, nothing can sign in to it any more and it will need another factory reset. Only do this when Resume pairing keeps failing.', 'Start over', function () {
        var rr = call('ringForget'); if (rr && rr.ok === false) toast(rr.error || 'Could not start over'); else { ringMsg = ''; ringError = ''; ringTries = 0; rsetup().step = 0; S.ringSetup.pre = [false, false]; save(); toast('Setup cleared. You can pair again.'); }
        refreshNative(); render();
      }, true);
    }
    else if (a === 'ringkeysave') ringRequest('ringKeySave').then(function (o) {
      if (o && o.ok) { toast('Ring key saved. Keep that file private.'); if (S.ringSetup) { delete S.ringSetup; save(); } } else if (!(o && o.cancelled)) toast(o && o.error || 'Could not save the ring key');
      refreshNative(); render();
    });
    else if (a === 'ringkeyrestore') ringRequest('ringKeyRestore').then(function (o) {
      if (!(o && o.ok)) { if (!(o && o.cancelled)) toast(o && o.error || 'Could not restore the ring key'); return; }
      refreshNative(); toast('Key restored. Checking it with the ring.'); startPair();
    });
    else if (a === 'ringsync') ringSync(false);
    else if (a === 'ringlog') {
      // 0.68: the log goes out with a summary of what the ring sent over the last two days (counts and sleep windows).
      var shareLog = function (extra) { var lg = null; try { lg = call('ringLogShare', { extra: extra || '' }); } catch (e) { lg = { ok: false, error: e.message }; } if (!(lg && lg.ok)) toast(lg && lg.error || 'The ring log is empty so far.'); };
      fetch((ringInfo && ringInfo.eventsUrl) || '/ring/events', { cache: 'no-store' }).then(function (r) { return r.ok === false ? '' : r.text(); })
        .then(function (t) { var x = ''; try { x = t ? RG.summary(t, 48) : ''; } catch (e) { x = 'Summary failed: ' + e.message; } shareLog(x); }, function () { shareLog(''); });
    }
    else if (a === 'ringhandback') {
      if (ringBusy) return;
      ask('Hand the ring back to the maker\'s app?', 'Lumen reads the ring one last time, then factory resets it. That erases Lumen\'s key and everything stored on the ring, and the ring stops working with Lumen. Your saved days stay. This reset is proven on Ring 4, not yet on Ring 5. If it doesn\'t take, Lumen still reaches the ring and nothing is lost. Put the ring on its charger next to this phone first.', 'Hand back', function () {
        ringBusy = true; ringError = ''; ringMsg = 'Reading the ring one last time'; render();
        ringRequest('ringHandBack').then(function (o) {
          if (!o || !o.ok) { ringFailure(o && o.error ? o.error + ' The ring was not reset.' : 'The ring was not reset. Try again.', false); return; }
          ringBusy = false; ringMsg = '';
          refreshNative(); toast('Reset sent. Now forget the ring in Bluetooth settings.'); render();
          autoSync(); // turns the last read into days; it does not reconnect
        });
      }, true);
    }
    else if (a === 'ringforget') {
      ask('Forget this ring?', 'Lumen deletes its key for the ring. Your saved days stay. To use the ring again, it has to be factory reset and paired again.', 'Forget', function () {
        var fr = call('ringForget'); if (fr && fr.ok === false) toast(fr.error || 'Could not forget the ring'); else { ringMsg = ''; ringError = ''; ringTries = 0; if (S.ringSetup) { delete S.ringSetup; save(); } toast('Ring forgotten'); }
        refreshNative(); render();
      }, true);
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
      var ghFlip = function () { if (ghSave({ net: turnOn })) { toast(turnOn ? 'Internet on for GitHub export' : 'Internet off'); render(); } };
      if (turnOn) ask('Turn on internet for the GitHub export?', 'Lumen sends your full log, including notes and health records, to the configured private repository on Push and when daily export is enabled. You can turn it off again here.', 'Turn on', ghFlip);
      else ghFlip();
    }
    else if (a === 'ghpush') {
      if (!(gh && gh.net)) { toast('Enable GitHub export first'); return; }
      if (S.sample || (!days.length && !LS.days(S).length)) { toast('Bring in your own data first'); return; }
      if (ghBusy || ringBusy || hcReading) { toast('Sync in progress. Try again when finished.'); return; }
      if (!ghSave()) return;
      ghBusy=true;
      toast('Pushing to GitHub…');
      callAsync('githubPush', { files: exportFiles(), message: 'Lumen export ' + today() }).then(function (o) {
        ghBusy=false; if (o && o.ok) { S.ghLast = today(); S.ghError = ''; save(); toast(o.unchanged ? 'GitHub already has this data' : 'Pushed ' + o.files + ' files to ' + o.repo); } else toast((o && o.error) || 'GitHub push failed');
      });
    }
    else if (a === 'exauto') {
      S.exportAuto = !S.exportAuto; S.exportError = '';
      if (!S.exportAuto) { clearTimeout(exportTimer); exportTimer = null; exportAgain = false; }
      save(); if (S.exportAuto) writeFolder(true); render();
    }
    else if (a === 'ghauto') { S.ghAuto = !S.ghAuto; save(); render(); if (S.ghAuto) autoGitHub(); }
    else if (a === 'units') { S.units = S.units === 'us' ? 'metric' : 'us'; save(); render(); }
    else if (a === 'restore') restore();
    else if (a==='restore-undo' && undoRestore) {
      ask('Return to the pre-restore records?', 'Later edits are discarded.', 'Return', function () { if (undoRestore && replaceState(undoRestore)) { undoRestore=null; toast('Previous records restored. Automatic exports paused.'); } }, true);
    }
    else if (a === 'wipe') {
      ask('Delete all Lumen data on this phone?', 'A backup file you saved is not affected.', 'Delete all', function () { clearReviewDrafts(); undoRestore=null; S = blank(); save(); cur = null; toast('All data deleted'); render(true); }, true);
    }
  });

  $view.addEventListener('input', function (e) {
    if (!e.target) return;
    if (quiz?.kind==='evening' && ['q-line','q-people','q-social'].includes(e.target.id)) { keepQuiz(); rememberReview(); }
    if (/^ci-(energy|stress)$/.test(e.target.id || '')) ciInput(e.target);
    if (e.target.id === 'tag-name' && flow === 'tag' && tagDraft) { tagDraft.name = e.target.value; tagDraft.typed = true; tagFilter(e.target.value);
      const controls=document.getElementById('tag-controls'); if (controls) controls.hidden=!tagTargets().length;
      const pref=document.getElementById('tag-pref'); if (pref) pref.innerHTML=tagPreference(); }
    if (e.target.id === 'wf-note' && S.workout) { S.workout.note = e.target.value; save(); }
    if (e.target.id === 'vs-note') { S.visit = Object.assign({}, S.visit, { note: String(e.target.value).slice(0, 2000) }); save(); }
    if (flow==='pins' && e.target.id==='pin-search') {
      pinQuery=e.target.value;
      document.getElementById('pin-results').innerHTML=availablePins(); return;
    }
    if (flow==='pins' && e.target.dataset?.amount!=null) {
      const p=pinDraft[+e.target.dataset.amount], n=e.target.valueAsNumber;
      p.amount=p.type==='water' && S.units==='us' ? LS.fromUS(n,'ml') : n;
      return;
    }
    if (e.target.id === 'event-search') {
      document.getElementById('event-options').innerHTML = eventOptions(logDay, e.target.value);
      return;
    }
    if (e.target.id === 'lf-q') liveSuggest(e.target);
    // Searching the metric list redraws only the list, so the keyboard and the cursor stay put.
    if (e.target.id === 'jq') { jumpQ = e.target.value; var jl = document.getElementById('jlist'); if (jl) jl.innerHTML = jumpList(); }
    if (e.target.id === 'tq') { tQ = e.target.value; var tl = document.getElementById('tlist'); if (tl) tl.innerHTML = metricList(trendEnd(dayList())); }
  });
  $view.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'vs-note') { supportNote(e.target.value); return; }
    if (e.target && e.target.id === 'hf-auto') {
      var ak = e.target.value; habitForm.autoK = ak; keepInputs();
      var an = document.getElementById('hf-auton'); if (an && AH.RULES[ak]) an.value = AH.RULES[ak].def;
      if (habOpen && tab === 'habits') try { habitSave(true); } catch (x) { toast(x.message); }
      return;
    }
    // A habit's or a to-do's own page saves each change as it's made; a choice that shows or hides fields redraws.
    var tid = e.target && e.target.id || '';
    if (tab === 'habits' && habOpen && /^hf-/.test(tid)) {
      if (tid === 'hf-kind') habitForm.kind = e.target.value;
      if (tid === 'hf-sched') habitForm.sched = e.target.value;
      try { habitSave(true); } catch (x) { toast(x.message); }
      if (tid === 'hf-kind' || tid === 'hf-sched') keepInputs(true);
      return;
    }
    // The New habit and New to-do forms save at the end, but a choice there shows or hides its fields right away too.
    if (tab === 'habits' && habEdit === 'new' && /^hf-(kind|sched)$/.test(tid)) { habitForm[tid.slice(3)] = e.target.value; keepInputs(true); return; }
    if (tab === 'habits' && todoEdit === 'new' && tid === 'tf-repeat') { todoForm.repeat = e.target.value; keepInputs(true); return; }
    if (tab === 'habits' && todoOpen && todoEdit !== 'new' && /^tf-/.test(tid)) {
      try { todoInlineSave(); } catch (x) { toast(x.message); }
      if (/^tf-(repeat|time|due|list)$/.test(tid)) { keepInputs(true); todoDueShown(); }
      return;
    }
    if (e.target && e.target.id === 'trange') { range = +e.target.value; tvPick = null; haptic(); render(); return; }
    if (e.target && /^ci-(energy|stress)$/.test(e.target.id || '')) ciInput(e.target);
    if (e.target && e.target.getAttribute && e.target.getAttribute('data-other') && e.target.value === '__other') pickOther(e.target);
    else if (e.target.id === 'lf-name' && logType === 'caffeine') { var mg = document.getElementById('lf-mg'), c = CAF_MG[String(e.target.value).toLowerCase()]; if (mg && !mg.value && c) mg.value = c; }
    if (e.target.id === 'lf-preset' && e.target.value !== '') {
      var m = OP.measures[+e.target.value], nm = document.getElementById('lf-name'), un = document.getElementById('lf-unit');
      if (m && nm && un) { nm.value = m[0]; un.value = m[1]; var vv = document.getElementById('lf-value'); if (vv) vv.focus(); }
    }
    if (e.target.id === 'wlb') {
      var v = parseFloat(e.target.value);
      if (v >= 60 && v <= 500) { S.goals.weightLb = v; S.weightDate=today(); save(); toast('Weight saved. It applies from the next sync.'); }
    }
  });

  window.addEventListener('error', function (e) { if (hasNative()) try { call('logError', { msg: e.message + ' @' + e.lineno }); } catch (x) { } });

  var retryButton = document.getElementById('unsaved');
  if (retryButton) retryButton.onclick = function () { if (retryWrite && saveNow()) toast('Saved'); };
  // In a browser there is no boot call: start now. In the app, MainActivity calls __lumenBoot.
  if (!window.LumenNative) boot();
})();
