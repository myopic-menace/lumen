# The Clear Console (0.28)

Three screens, one question each. Today: how am I doing right now? Roadmap: what am I building this week?
Trends: what actually changed? They stay three separate views.

## Rules the screens keep

- **Unknown is not zero.** A missing score or step count is a dash with its reason. `LumenClear.movement` returns
  `done: null` for a missing reading and works nothing out from it.
- **Old data says it is old.** Today never shows an earlier night as today's: `staleNote` names the newest night and
  offers it. `LumenClear.syncLine` builds the line under Today (ring sync time, steps time, `stale`).
- **Measured, target and plan are different things.** The Roadmap labels the last measured average, this week's
  target and next week's planned target. Next week's number is the next step of the same ramp (`next` in
  `LumenRoadmap.build`), a plan and not a forecast.
- **Like with like.** `LumenClear.compare` keeps, in both periods, only readings from the source most of the
  current period came from (`srcOf` in app.js). Readings from another source are counted and reported as left out.
- **Gaps stay gaps.** `LumenClear.segments` splits a line at every missing day; averages use recorded days only.
  For running day totals (steps, active calories, workout minutes) today is left out until the day is over.

## Where things are

- `assets/web/js/clear.js` (`LumenClear`): `movement`, `syncLine`, `compare`, `stat`, `segments`. Pure, tested in
  `test/clear.test.js`.
- Since 0.105 the Roadmap page is [the Longevity roadmap](LONGEVITY-ROADMAP.md), and `weekly review` and `rmfull` are gone. The notes on them below are history.
- `assets/web/js/roadmap.js`: `build` also returns each measure's `next`, `weekStart`, `weekEnd`, `done` and
  `nextPhase`; `focus(R, key)` picks the week's measure (the weekly review's pick, else the one furthest behind);
  `changes(R)` lists the targets that move next week.
- `app.js`
  - `consoleHead(kick, title, extra)`: the shared header with the gear. Settings remembers where it was opened
    (`setFrom`, `toSettings`, `leaveSettings`) and goes back there.
  - Today: `viewToday` = `scoreTile` x2, `staleNote` or the first score note, `moveConsole`, `oneStep`,
    `roadmapRow`, `syncFoot`, then the day tiles, quick starts, rows and `dayNav`. Sheets: `score`, `move`
    (`moveDetail`), `body`, `floor`, `train`, `mode`. `S.stepsAt` is when today's step count last changed
    (`stepsSeen`, called where the ring or Health Connect bring steps in).
  - Roadmap: `met.page === 'roadmap'` is the week view (`viewRoadmap`), `'rmfull'` the whole plan
    (`viewRoadmapFull`, Labs included). A page opened from the Roadmap carries `met.from` and goes back to it.
  - Trends: `viewTrends` = area chips (`tArea`, action `varea`), `changeCards` (the change, its chart, the
    comparison), the range control, then every area as a tile. `tchart(k, a, list, color, o)` draws gaps and,
    with `o.left`, round axis labels on the left.
- `test/scripts.js` reads the script list from `index.html`, so every smoke harness loads what the phone loads.
- `test/console.smoke.js` runs the three screens with a clock the test sets: missing and stale data, no network,
  midnight (the day and the roadmap week), a state saved by 0.27, backup and restore, Settings navigation.

## Not covered by automated tests

Real ring sync timing, Health Connect on a phone, the system back gesture, and how the screens look on a real
display. See the release notes.
