/* Lumen: reads the ring's file away from the screen. Turning it into days, and working out the sleep stages in them, takes
   seconds on a phone, and while the page did it itself nothing answered a tap. The same file runs in both places: in the
   page it offers start(job), which hands the job to a worker; in that worker it loads the readers and does it.
   Where a worker can't run, or doesn't answer, the page does the job itself as it always did, with the same result.

   job: { text, kg, since (only days from here on, 0 for all), stages (also every day's night, for estimates never made),
          paces (also each whole day's steps by the ring), zones (place.js), here (no worker: the background read has no screen to keep free, and 90 seconds) }. Gives { out, all, paced }, see ring.js. */
(function (root) {
  'use strict';
  var READERS = ['parse.js', 'score.js', 'place.js', 'daytime.js', 'stagesnet.js', 'stages.js', 'ring.js'];
  var UP = 8000, DONE = 120000; // milliseconds to wait for the worker to start, and for its answer
  function run(job) {
    var RG = root.LumenRing || require('./ring.js'), r = { out: RG.build(job.text, job.kg, job.since), all: null, paced: null };
    // Extras, done once each: a failure in one leaves it for the next sync and never costs the readings themselves.
    if (job.paces) try { r.paced = RG.pastPaces(job.text); } catch (e) { }
    if (job.stages) try { r.all = job.since > 0 ? RG.build(job.text, job.kg, 0).days : r.out.days; } catch (e) { r.all = null; }
    return r;
  }
  function start(job) {
    if (job.here || typeof root.Worker !== 'function') return Promise.resolve().then(function () { return run(job); });
    return new Promise(function (ok, no) {
      var w = null, t = null, over = false;
      function end() { if (over) return false; over = true; clearTimeout(t); try { if (w) w.terminate(); } catch (e) { } return true; }
      function here() { if (!end()) return; try { ok(run(job)); } catch (e) { no(e); } }
      try {
        w = new root.Worker('js/ringjob.js');
        t = setTimeout(here, UP);
        w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); here(); };
        w.onmessage = function (m) {
          var d = m.data || {};
          if (d.up) { clearTimeout(t); t = setTimeout(here, DONE); w.postMessage(job); }
          else if (d.done) { if (end()) ok(d.done); }
          else here();
        };
      } catch (e) { here(); }
    });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { run: run, start: start, READERS: READERS };
  else if (typeof root.importScripts === 'function') {
    root.importScripts.apply(root, READERS);
    root.onmessage = function (m) {
      try { root.LumenPlace.use(m.data.zones || []); root.postMessage({ done: run(m.data) }); } catch (e) { root.postMessage({ failed: String(e && e.message || e) }); }
    };
    root.postMessage({ up: true });
  } else root.LumenRingJob = { run: run, start: start, READERS: READERS };
})(this);
