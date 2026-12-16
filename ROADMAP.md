# Lumen development roadmap

Updated 2026-12-13 · Last published baseline [0.34.0, Android build 41](https://github.com/myopic-menace/lumen/releases/tag/v0.34.0). Version groups below describe intended scope. Check `build.sh` and Releases before selecting the next version. The in-app Roadmap in `assets/web/js/roadmap.js` is the user's personal plan. This file tracks software development.

## Status after 0.34.0

| Area | Status | Next step |
| --- | --- | --- |
| Today | [#27](https://github.com/myopic-menace/lumen/pull/27) shipped in 0.33.1 | Preserve the approved compact layout. Check TalkBack, enlarged text and scrolling on a physical phone. |
| 0.34 reliability | [#25](https://github.com/myopic-menace/lumen/pull/25), [#28](https://github.com/myopic-menace/lumen/pull/28) and [#29](https://github.com/myopic-menace/lumen/pull/29) shipped in 0.34.0. | Finish 34.3–34.6 edge cases and verify force-stop, low storage, sync and reminders on Android. |
| 0.35 personal insights | 35.1 to 35.5 shipped (0.35.0, 0.35.3, 0.35.5) | Meal timing as a range exposure; check the wording on a phone with real history. |
| 0.36 adaptive Today | The score row and simpler shortcuts shipped early. Broader layout changes are deferred. | Keep four shortcuts. Review any further adaptation with the owner before changing the layout. |
| 0.37 logging | 37.1 to 37.5 shipped (0.35.1, 0.35.4, 0.35.5) | Check the repeat preview, the unit fix and long-press on a physical phone with TalkBack. |
| 0.38 experiments | 38.1 to 38.4 shipped (0.35.2, 0.35.3, 0.35.5) | See how the weekday-matched review reads after a few real weeks. |

## 0.68.0 · A short rest is not the night; the ring log says what the ring sent (December 16)

On 0.67 Everett's Sleep sheet showed "1h 16m in bed", one heart block, Resting HR 112 and timing 703 minutes off: the ring had sent a 1 h 16 m afternoon sleep window, and `nights()` took the longest window ending that day as the night. Ring windows under 3 hours are now never a night (they still show as naps), `RG.merge` never replaces a saved night of 3 hours or more with a much shorter one, and `LS.migrate` takes saved ring nights under 3 hours without stages back out on load, so the day says no night instead of a wrong one. A night the ring sent almost nothing for (3 heart blocks or fewer) says so plainly in the Sleep sheet. "Share the ring log" now starts with `RG.summary`: per-hour counts of each kind of reading over the last 48 hours, every sleep window with its heart block count, median heart rate and HRV, and the overnight runs Lumen found (counts and windows only). Each sync now puts the ring's measurements (`CAPTURE_FEATURES`) back to automatic once a day (`RingLink.ensureFeatures`, logged), in case a cut-off live heart rate session or the ring itself left one off. Why the ring sent so little overnight is not known yet; the shared log should show it. Not yet tried on a phone.

## 0.67.0 · Sleep and Readiness show up with a paired ring (December 16)

Everett still saw no Sleep or Readiness number at the top of Today after 0.65 and 0.66. The tiles were still there (0.66 did not drop them); the numbers were blank because 0.65's rules were too strict for a real ring's nights. (1) Readiness stayed blank until seven nights of the ring's own heart readings. It now gives an early estimate as soon as there is a scored night, from what needs no baseline (last night's sleep, sleep balance, temperature, recovery index, yesterday's load) plus heart readings against the nights there are once there are 3. It is marked `early`/`partial`, and the tile says "Estimate · baseline N of 7" (or "Estimate · no heart data"). (2) A night with no bedtime period was found only from heart blocks with no gap over 20 minutes, so one spell awake or a run of failed HRV readings split it into two short runs that were both dropped. `ring.js sleepRuns` now joins gaps up to 45 minutes and also counts the ring's sleep-period samples (0x6a) and sleep temperatures (0x75). (3) When heart blocks cover too little of the window, time asleep now comes from the ring's activity bins (`motionSleep`: still minutes under 1.5 MET, bins over half the window, 3 h minimum), flagged `sleepFrom: 'motion'`, so Sleep scores as an estimate. (4) With no heart blocks, the 0x6a samples' heart rate stands in for the night's heart rate. (5) Each ring night keeps `ringSent` (window from the ring or estimated, heart blocks, sleep samples, stages), shown as "From the ring" in the Sleep sheet, so a blank or rough score can be traced. Not yet tried on a phone or a real ring.

## 0.65.0 · Sleep and readiness scores with a paired ring, faster Sync now (December 16)

Everett saw a Movement score but no Sleep or Readiness score, and Sync now was very slow. Scores: once the ring is paired with Lumen it sends no sleep stages (the maker works those out in its own app), so every night was `sleepEstimated`/`stagesMissing` and `SC.sleepScore` returned null by design; Readiness then waited on seven earlier nights of the ring's heart readings and only said "Building your baseline". `ring.js heartSleep(ev, n)` now works out time asleep from the ring's own signals: a minute is asleep when a 5-minute heart block (0x5d, written only while the ring sees sleep) covers it and no 0x50 activity bin of 1.5 MET or more falls in it; latency is the first 10 asleep minutes in a row (not for a window taken from the heart blocks themselves). Under 3 h asleep or heart coverage under a third of the window keeps the old time-in-bed-only night. Such nights carry `sleepFrom: 'heart'` (cleared by `RG.merge` and `parse.stripSleep`), score normally, and say "About … asleep" plus a note that it is an estimate (`nightText()` in app.js). A blank readiness now returns `why` (`night`, `sleep`, `heart`, `baseline`) and `have`; the tile says "Baseline N of 7 nights" or "No heart readings", and a missing night today says "Sync to bring in last night" (no sync since the profile's wake time), "Ring sent no night yet", "Last sync didn't finish" or "Not in Health Connect yet". Sync: `RG.build(text, kg, since)` only decodes readings from the midnight a day before the newest one saved last time (`S.ringBuiltTo`), instead of all 14 days the phone keeps; same days out (test 7 in `ring.test.js`), about 6× less work on synthetic data (920 ms → 150 ms in Node). `RingLink.setupStream` stops at the first unanswered Ring 5 request and remembers a ring that never answers (`streamQuiet`), where an older ring used to sit through 14 silent 1.5 s waits each sync; `describe()` runs once a day; one tail pass ends a sync (`MAX_TAIL_PASSES` 3 → 1); progress shows a real percentage from the ring's bytes-left count. Not yet tried on a phone or a real ring.

## 0.58.0 · Food keys in the encrypted backup, rolling movement score (December 16)

Everett asked three things. (1) The USDA and FatSecret keys live in the phone's `settings.json`, which is never part of the saved state, so no plain export or backup ever held them. `Vault.seal` now adds them as `food` (`Vault.FOOD_KEYS`), and `Vault.restore` writes each one back at once, only where this phone has none (`food`: restored, kept or none, toasted in `vaultAct`). Settings reads and writes moved to `App.settings` / `App.saveSettings` with one lock so the vault and the activity share them. (2) Today's Movement score is `SC.activityLive`: today so far plus yesterday's steps and active calories times (1 − share of today gone), a rolling 24 hours that fades to today alone by midnight. `liveScores(d)` uses it only for today (tiles, score sheet, Movement sheet, both widgets); Trends, history, exports and `scores(d)` keep the day's own score. A carry-only score says "From yesterday so far". (3) Factory reset from Lumen already exists as Hand the ring back (`RingProto.reqFactoryReset`, tag 0x1a, from open_oura `docs/factory-reset.md`, verified there on a Ring 4 only). It needs Lumen to hold the ring's key, so it can't reset a ring that is set up in the Oura app. Setup and the hand-back section now say the reset is unproven on Ring 5. Not yet tried on a phone.

## 0.57.0 · Settings spacing (December 16)

Everett said the spacing around the USDA key in Settings > Food was rough: the USDA help paragraph sat directly on the Consumer Secret field. `foodCard` now wraps each key in `.keygrp` (inside `details.keys`) with a divider between groups and an even gap above Save keys; the source line is `p.foodsrc`. A "0.57 spacing" block at the end of `app.css` also gives any paragraph after a field (`label.field`, `.inrow`, `.pairrow`, `.grid2/3`) a 16px gap, and a `.hint` before a field group 8px more. Checked by walking every Settings page with a fake phone bridge and measuring sibling gaps. Not yet tried on a phone.

## 0.56.0 · Active calories on Today (December 16)

Everett asked to track active calories on Today instead of steps. `stepProgress` became `calProgress` (`.cal-progress` in `app.css`): `calNow()` against `OP.plan().cal`, the existing goal (default 400, renamed "Active calories · kcal" in `OP.goals`, shown as "Active kcal" and moved beside Sleep in `planCard`). The 3–9 PM walk nudge in `nextAction` and the walk tip in `coachText` count active kcal left (`CL.energy` walk minutes). The sync line says when calories last changed: `stepsSeen` now also saves `S.calAt`, and `CL.syncLine` takes `cal`/`calAt`. `S.stepsAt` is still kept. The Movement sheet lists active calories first. Steps remain in Day details, the Movement sheet and Trends; the adaptive step goal is unchanged. Not yet tried on a phone.

## 0.55.0 · Food search with newer foods (December 16)

Everett said food search wasn't finding newer foods and asked for "that other system" (SPEC §8 had parked a Nutritionix or FatSecret key on December 12). FatSecret won: its free Basic plan allows 5,000 calls a day, and OAuth 1.0 signing (`FatSecret.java`) needs no token server or IP allow-list, unlike its OAuth 2.0. Keys are the person's own (`fsKey`, `fsSecret`, and `fdcKey` for USDA, which previously had no UI, so every search used the shared DEMO_KEY), stored in settings.json only. `FoodLookup.search` asks USDA (now 40 results, Branded first in the dataType list), Open Food Facts (search-a-licious at search.openfoodfacts.org, cgi fallback) and FatSecret in parallel threads, dedups the same name within 5% kcal, and tags results with `brand`, `year`, `scans`, `us` and `named` (USDA SR Legacy capitals or FNDDS "(Chain)" names). `foods.js rankOnline` uses those: brand queries favour that brand, `named` USDA entries sort after any current branded match, OFF by scan count and US, plain foods still first for plain queries. `foodDetail` fills fiber, sugar, sodium, sat fat, cholesterol and potassium from `food.get.v2` after a pick (v2 gives calcium, iron and vitamin C as %DV, so they are skipped). `FoodLookupTest` now runs in CI. Not yet tried against the live FatSecret service or on a phone.

## 0.54.0 · Visual polish, Settings and ring setup (December 16)

Everett asked for a thorough clean-up, Settings and ring setup first. One "0.54 polish" block at the end of `app.css` gives the whole app the controls of the approved Today and Trends screens: Sora sentence-case titles (`.hdr h1`, `.sethdr` for Settings pages), a filled teal `.btn`, outlined `.btn.ghost`, fields as soft wells, the glass tab bar on every screen. Michroma stays on kickers. Settings list is grouped Your day, Reminders, Data, About, with the ring status card (`ringTop`) boxed on top. Goals and units is sectioned (`planCard` now emits Daily targets, Optional targets and the start of Body; `.grid2`, `.grid3`, `.subsec`, `.inrow`). Reminders (`alertsPage`) has one line per switch and the detail under "How it works". Ring setup keeps its steps, checks and wording; only layout changed. No data or scoring logic changed. `test/visual-check.mjs` now captures every Settings page at both widths and asserts each title fits on one line.

## 0.53.0 · Quieter Today and Trends (December 16)

From two owner-approved mockups ([#52](https://github.com/myopic-menace/lumen/pull/52), [#53](https://github.com/myopic-menace/lumen/pull/53)). Today: the score row, step progress against today's plan (`stepProgress`), then one primary action (`todayAction`: a due morning check-in or evening review, else the existing next-step logic inside a collapsed `stepPanel`, which logs nothing until its own button is tapped). Due now, moves, calories, Breathe, both reviews and the day links live in a collapsed Day details fold; Roadmap has its own fold. Folds stay open across a re-render (`data-fold`). The Today buttons setting and its picker are gone; a stored `S.todayBtns` is left untouched. Trends: the Metrics tab starts with up to six pinned rows with gap-preserving line charts (`pinnedList`, `pinChart`), other groups behind All metrics, search behind the magnifier. The overview rows and the chart use the same window and source (`metricPeriod`), so today's unfinished steps and calories are left out of both. Opening a lab result keeps the selected range. Reading details are folded under the chart.

## 0.52.0 · Daily-use reliability sweep (December 16)

From a sweep for anything that could make the daily routine worse than the Oura app. Morning summary: `BgScore.savedAt` (reported as `bgSaved` by `ringStatus`) tells a page that was only hidden that the background page saved the records; `L.resume` reloads them (`bgNewer`/`reloadState`) before its next save could put last night back out. `Background.RingJob` sets the next morning only after `jobFinished`, because scheduling a running job stops it (the summary lost its job mid-run). `Background.set` reschedules the jobs only when the settings changed or a job is missing, so a save no longer stops a running read or pushes the daytime read back. Daytime reads back off after misses (`DayHr.waitMinutes`: 30, 60, 120 minutes; `dayjob.json`), and skip while the ring is busy. Reminders: `Fired` keeps each shown reminder's key and time for a day, so one shown early in a bundle no longer comes again at its own time after the app hands the list over again. Health Connect: lost access after use says so once a day (`S.hcLostSeen`) and Settings reads "Access turned off". Tests: `test/resume.smoke.js`, `test/FiredTest.java`, back-off checks in `DayHrTest`. Not yet run on a phone.

## 0.51.0 · Oura parity: export, naps, sleep debt, daytime stress, live heart rate, widgets, menopause (December 15)

From Ev's pick after the "Lumen vs the Oura app" comparison. Export: `js/oura.js` (`OX.ingest`: enhancedtag/tag → dailyTag entries `oura-tag-<id>` src `oura`, workout → `workout`, session → `breath` or timed tags, dailyspo2/dailystress/dailyresilience/vo2max/cardiovascular age → day fields; `OX.presence` keeps Insights from reading untagged days inside a tag's span as "absent"), `parse.js` naps (`napsOf`, `mergeNaps`, `rec.naps`/`napMin`). `score.js`: `slept` (night + naps), `debt` (14 nights weighted, payback capped), `recoveryIndex` (from `hrNight`), readiness parts Sleep balance and Recovery index. Ring: decoders 0x80 green IBI, 0x60 IBI, 0x6f/0x8b SpO2; `oxygen()` gives `spo2`/`bdi` per night; `js/daytime.js` (`DT.bins` 5-minute awake bins in `hrDay`, `DT.moves` brisk-movement runs, `classify`/`apply` stressed and restorative minutes, `resilience`, `alertBpm`). Native: `DayHr.java` (still-and-high check over the events file), `Background.DayJob` (every 30 min in the chosen hours, notification 7009 opening breathing), `RingLink.live` + `Live.java` (connected-live daytime HR bursts every 15 s, ongoing notification 7010), bridge `liveStart/liveTake/livePause/liveEnd`. UI: Workout noticed card (`movesCard`, `S.moveSeen`), widgets `ScoresWidget` and `ActivityWidget` (`wd.scores`, `wd.activity`), `js/menopause.js` (`S.cycle.stage`, `MN.signs/symptomTrend/nights`, `menoCard()`). Tests: oura-import, daytime, menopause, DayHrTest, live-beat checks in RingProtoTest, UI smoke for the stage. Not yet run with the ring: live HR, daytime bins, SpO2, breathing dips.

**Later: brain health check-in.** A short, repeatable check (reaction time, a working-memory span, a word list recall) taken at the same time of day, trended against sleep, HRV and tags. Worth doing because Lumen already has the sleep and tag data to explain the swings; deferred because it needs careful test design (practice effects, alternate forms) and must never read as a diagnosis.

## 0.48.0 · Readability on Northlight (December 15)

Ev on his phone: the teal glow made text hard to read and some grey text was too dark. The "0.48 readability" block at the end of `app.css`: a stronger `#bg::after` scrim across the glow band, `--muted #CDD5E1`, `--text2 #E2E8F0`, an explicit `::placeholder` color, the old `#9FADC4` labels and the faded (opacity) captions raised. Checked with a contrast audit over every visual-check screen (text color against the rendered background with text hidden): all pass 4.5:1, or 3:1 for large text.

## 0.47.0 · Northlight (December 15)

Ev's finished look (design canvas Round 8). The "0.47 Northlight" block at the end of `app.css` sets the Blue surface family (`--base #0E1427`, glass `rgba(34,45,68,.65)` to `rgba(14,20,39,.65)` with backdrop blur on sheets, toast, save bar and Pick one), the soft teal accent `--au1 #8DE3D4`, and `aurora.webp` is the Northlight phone backdrop. The thick aurora (`--aurora`, ring `gGood`, stage colors, Today numbers) is back to full #5EE9D4 / #7AA7FF / #A78BFA. Native splash, accent and WebView base follow.

## 0.46.0 · Aurora look (December 15)

Ev's approved "Your mix" from the Aurora design rounds (Open style plus Essentials, colored Lumen numbers). Pure restyle: the "0.46 Aurora" block at the end of `app.css` overrides the older rules, `aurora.webp` is the painted Afterglow backdrop (from the design canvas painter), fonts are bundled in `assets/web/fonts/` (Sora, Michroma, OFL). JS changes: `DEFS` ring gradients (good = teal-blue-violet), small dial stroke 6, sleep-stage colors as `--s-deep/--s-light/--s-rem/--s-awake`. Native: splash, accent and WebView base color. Today keeps its three-number row; the big readiness ring from the mock-up is not on Today.

## 0.45.0 · Research follow-up: adapter layer, wake-anchor coach, one next step (December 14)

Built against `Lumen optimal health features.md` (features 14, 1 and 2). Adapter: `SR.TIER`/`SR.tier`/`SR.TIER_WORDS` (act: HRV and heart rate; trend: sleep time, timing, efficiency, temperature, steps; soft: stages, SpO2, breathing rate), shown by `tierNote()` in `sourcesCard()`; `SR.sleepSpan(rec)` minute-level onset/offset minus `wakes`; `js/gadgetbridge.js` (`GB.toDays/ingest`, tables matched by Gadgetbridge naming, time in bed only, ring nights never replaced) fed by `GadgetbridgeDb.java` from `stage()` (SQLite header or a ZIP entry named `Gadgetbridge`/`*.db`, staged as `gadgetbridge.json`); importers return `touched` and `importFiles` runs `srcCheck` on them. No live cloud API: once the ring is paired with Lumen the maker's cloud gets no new data, the API needs a paid membership and its agreement bars feeding data to AI models. Its JSON responses import like the export. Coach: `SL.sri` (Sleep Regularity Index, 28 days, unworn days missing), `SL.midSpread`, `SL.lightsOut`, `stats().sri/mid`, tip `regular`, `regularityCard()` on the coach page. Engine: `js/nextstep.js` (`NS.step/size/choose/done/consistency`; `S.focus = { id, since, size{day} }`; habit fields `cue`, `small`, `smallGoal`, `menu`, `minis`; `HB.complete(h, v, day)` counts `minis` days), `focusStep()`/`lightOffer()` first in `oneStep()`, acts `nafocus`/`nafsize`/`nalight`, habit form section "One next step" (`hffocus`). Tests: `test/gadgetbridge.test.js`, `test/nextstep.test.js`, `test/nextstep.smoke.js`, regularity in `test/sleepcoach.test.js`. Not yet run on a phone; Gadgetbridge import not tried on a real export.

## 0.43.0 · Several tags at once, timed tags (December 14)

`tagDraft.sel` (picked names; `ltagpick` toggles, `ltagunpick`), one answer for all (`ltagset`). dailyTag gains `timed` (hidden bool: `at` is when it started) and `min`; `LS.setDayTag(S, name, status, day, at, { timed, min, id })` keeps separate timed sessions, Didn't happen replaces them, `LS.tagMinutes`. Timers in `S.tagTimers = [{ name, start }]`, card `tagTimerCard()` on Today/Log/Add tags, acts `ltagtimer`/`ltagstop`/`ltagdrop`. Test: test/tag-timing.test.js.

## 0.42.2 · Bathroom quick log, night trips, spacing (December 14)

Stool type and urine shade are optional; "Just went" quick log. ring.js `night()` now records `wakes` (awake bouts of 2+ min, merged under 3 min apart, `moved` from activity MET); the bathroom screen offers them the next morning (act `fbnight`). CSS spacing pass at the end of app.css. Test: test/nightwake.test.js.

## 0.42.1 · Rotating skincare routines (December 14)

Shipped: `CR.rotation/setRotation/rotNight` (`S.care.skin.rot[when] = [{ name, steps }]`, tonight = logged today, else the one after the last logged in 21 days, else the first; `S.care.skin.pick = { day, when, i }` swaps one night); skin entry field `night`; reminders say tonight's night; Skincare screen picker chips and rotation editor (actions `fkrot*`); import `rotation` (merge-only). Tests: `test/rotation.test.js`.

## 0.42.0 · Health research batch, part 4 (December 14)

Shipped: `js/meals.js` (`MQ.day/sum/mealNotes`, `mealCard(d)` in the food flow and the Log day); weekly review (`LB.week/lastSunday/changes/compare`, page `lastweek`, Today row Monday–Wednesday until `S.weekSeen` is that Sunday); `js/visit.js` (`VS.build` appointment summary from `visitData()`, Care page `visit`, actions `fkvshare`/`fkvcopy`, native `shareText`; supplement item field `doc`, `S.visit.note`; `VS.caffeineLeft` 5-hour half-life and `VS.nightsAfter` behind `drinkCards()` on Tonight). Tests: `test/review.test.js`. Not yet run on a phone. This finishes the 14-item research batch.

## 0.41.0 · Health research batch, part 3 (December 14)

Shipped: `js/movement.js` (`MV.PROGRAMS` weights/bodyweight × push/pull/legs/full, `MV.nextSplit/lastDone`; `MV.stepGoal` with `S.stepAuto = { on, goal, at, why, was }`, synced once a render by `stepAutoSync()` and applied in `OP.plan` unless the roadmap sets steps; `MV.budget` Monday–Sunday cardio minutes, `weekBudget()`/`budgetText()` in the movement sheet and `coachText()`; `MV.trend` for `vo2est` and `rhr`; `MV.mvdReason` behind `mvdOffer()` in `oneStep()`, skip key `mmode:mvd`). Strength picker: `builtInCard()`, `S.wEquip`, actions `fsequip`/`fsprog`; `planFor` takes `reps`/`sets` defaults. Settings toggle `xstepauto`. Tests: `test/movement.test.js`. Not yet run on a phone. Next: meal quality and fiber, weekly what-changed review, supplement doctor notes and appointment summary, caffeine and alcohol cards.

## 0.40.0 · Health research batch, part 2 (December 14)

Shipped: wake anchor and CBT-I (`js/sleepcoach.js`: `SL.suggest/stats/tip`, `SL.firstWindow/review/due/windowOf`; `S.wakeAnchor` minutes, `S.cbti = { start, win, hist[], diary{day:{sol,waso}}, sleepy, done, stopped }`; pages `coach` and `cbti` under Tonight, actions `msc*` and `mcb*`; `QZ.windDown` takes the anchor as wake time and the window start as bed target; `bedNow()` follows the window). Readiness baseline across a ring switch (`SC.RING_FAMILY`, `SC.sameRing`, history bridges with ring-family nights while fewer than 7 exact-source nights) and `SC.illness` (two or more signs). Altitude (`js/altitude.js`: `AL.spo2Range/spo2Read/vo2Estimate/vo2Drop`; `S.altFt`, action `xalt`; metrics `spo2` and `vo2est`). Tests: `test/sleepcoach.test.js`, `test/readiness.test.js`, `test/altitude.test.js`. Not yet run on a phone. Next: movement budget and fitness trend, adaptive steps, strength workouts, minimum viable day.

## 0.39.0 · Cycle tracking and tag views (December 14)

Shipped: cycle tracking (`js/cycle.js`: `CY.periods/status/byPhase/symptomCounts`; entry type `cycle` {flow, symptoms, ovTest, note}; `S.cycle = { on, asked }`, asked in setup step 4 of 5 and toggled with `xcycle`; flow `cycle`, actions `fy*`; Today line via `cycleLine()`; everything hidden when off, entries kept); tag library groups `Symptoms` and `Interventions` hold sub-groups (body area, kind) and the tag screen sorts by `az`, `groups`, `Symptoms` or `Interventions`. Tests: `test/cycle.test.js`, setup step in `test/ui.smoke.js`.

## 0.38.0 · Health research batch, part 1 (December 14)

Shipped: multi-ingredient supplements (`js/ingredients.js`: item `ings` = what ONE unit holds, `serving`; logged doses copy `ings`; `LS.summary` adds `nutrients[].supp` and `suppIngredients`); merge-only supplements/skincare import (`lumenImport: 1`, `IG.parse/plan/apply`, `S.items.skincare`, actions `figpick/figok/figno`; format in the release notes); food suggestions while typing and a built-in common-foods list (`js/foods.js`: `FD.suggest`, `FD.rankOnline`, `FD.cafGuess`); caffeine on foods (food field `caffeine`, `cafSync` keeps a linked caffeine entry with `food: <id>`; OFF `caffeine_*` and USDA nutrient 262 in `FoodLookup.java`); stricter bathroom photo (only clearly brown regions, `none: true`, stool type never pre-picked); ring/HC/file adapter (`js/sources.js`: `SR.check` drops impossible values before every ring and Health Connect merge, `S.srcDropped`, `SR.bySource` for the Ring page card); key lab markers (`CR.MARKERS`, `CR.markers`, `fkmark`). Tests: `test/ingredients.test.js`, `test/foods.test.js`, `test/sources.test.js`, markers in `test/care.test.js`, caffeine in `test/FoodLookupTest.java`. Not yet run on a phone. Next parts: wake-anchor coach, CBT-I, baseline readiness and illness flag, altitude-aware SpO2 and cardio; then movement budget, adaptive steps, strength workouts, minimum viable day; then meal quality, weekly review, supplement doctor notes, caffeine and alcohol cards.

## 0.37.0 · Everyday usability (December 14)

Shipped: Due now on Today (`dueNow`/`dueCard`, actions `bdue*`); four Today buttons chosen in Settings (`S.todayBtns`, `TBTN`); Log with the day's entries first, a compact three-newest view with Show all (`logAll`) and a one-row quick add sorted by use; one day boundary for every entry (`LS.dayOf`/`LS.stampFor`, day starts at `S.plan.dayStart`, 3 AM by default; stamps stay wall-clock times); WebView text zoom follows the phone's font scale (capped at 160%) and no CSS text under 12 px; Morning/Evening share one row, Day mode in Settings and the Movement sheet, sync line only when stale; morning summary notification (`BgScore.java` runs the page headless after the morning ring read, `window.__lumenBg`, `morningSummary()`); wording (usuals, readiness band, kcal over). Tests: `test/logfold.smoke.js`, `test/summary.smoke.js`, store day-boundary test. Not yet run on a phone: the headless summary page and the font scale.

## 0.36.0 · Owner picks (December 14)

Shipped: delete lists; self-checking habits (`js/autohabit.js`, `h.auto` + `h.nodata`); reminder bundling (Phone.java groups reminders due within `bundle` minutes); move nudges and the morning ring read (`Background.java`, settings in `S.bg`, handed over as `bg.json`); heart rate zones (`js/zones.js`, bins per Health Connect session from `HealthImport`); Health Connect writing for weight, body fat, water, food and workouts (`js/hcwrite.js`, `HealthWrite.syncAll`); encrypted backup with the ring key (`Vault.java`, `VaultCrypto.java`). Tests: `test/autohabit.test.js`, `test/zones.test.js`, `test/hcwrite.test.js`, `test/VaultTest.java`, new checks in `test/habits-ui.smoke.js`.

Open on a phone: step counter permission and nudge timing under Doze, the background ring read while the screen is off, bundled notification layout, Health Connect write permissions, and a full encrypted-backup restore onto a wiped phone with the same ring.

## Start here for Claude or the next contributor

1. Read [PR #25](https://github.com/myopic-menace/lumen/pull/25), including checks and review comments. The first reliability changes are in `e8d1015` on `codex/lumen-034-reliability`. If merged, branch from current main. Otherwise base dependent work on that branch and retarget after merge. Do not cherry-pick changes already present.
2. Start with **34.2**. On 0.33 the browser code in `app.js` catches a read or parse failure in `load()` and can continue with blank state. Establish whether native storage can return the same response for first launch and a failed read. Trace the bridge before changing the format. Reproduce using the fake phone in `test/sweep.smoke.js`. No real health records in fixtures, screenshots, PRs or logs.
3. Work one numbered item per independently reviewable change. Record the failing reproduction, changed behavior, commands, commit or PR, device coverage and next unblocked task here. Check the earlier backlog at the bottom before rebuilding a feature.
4. Keep personal processing on device. Preserve existing opt-ins for network features. Keep private log categories out of Today, notifications and widgets. Keep older backups readable. Do not infer zero, a completed day or a positive result from silence.
5. Before releasing, follow the verification checklist below. A passing source check does not mean an APK has been published. Check release authorization for each new version.

### Current behavior worth preserving

0.33 already groups readings and movement, keeps four quick starts, honors rest and completed reviews, and surfaces the selected weekly focus. It stores dated modes, refreshes edited metrics and validates timestamps before editing. The first adaptive plan tracks earned levels per metric. A completed week can advance at most one level. Weekly review offers Keep, Adjust and Drop, matches weekdays and labels observations versus experiments. Inspect `reviewInput`, `weekSample`, `trialFor` and `trialReview` in `app.js`, `advance` and `compareWeeks` in `roadmap.js`, and `patterns` and `suggestion` in `notice.js`. Existing pattern checks cover bedtime consistency or activity versus sleep duration or overnight HRV.

## 0.34 · Data integrity and reliable sync

**34.1 · Implemented in [#25](https://github.com/myopic-menace/lumen/pull/25).** All 29 JavaScript suites passed locally. Check GitHub for merge status. Physical-device verification remains open.

| Reproduction | Implemented behavior | Regression coverage |
| --- | --- | --- |
| Reject a deferred habit save, then leave or resume with no new edits | Retry the latest state on a lifecycle event, avoid an immediate retry loop and keep rollback separate. Hold automatic exports while a failed write is pending. | `test/sweep.smoke.js` |
| Restore a valid day with a log time of 25:70 | Reject before replacing current data using the same validation as logging. | `test/sweep.smoke.js` |
| Deliver one water action ID twice in a batch and again before acknowledgement | One glass survives replay. Distinct receipts remain independent. | `test/qol2.smoke.js` |
| Import the same provider and workout start twice plus a separate session | The fixture totals 60 minutes instead of 90. No inferred identity for undated records. | `test/hc.test.js` |
| Mix Health Connect steps with ring sleep or an imported step count | Refresh Health Connect-owned steps and protect explicit export and ring readings. | `test/hc.test.js` |
| Combine phone steps and ring active calories | Trends uses the calorie reading's source for comparisons. | `test/console.smoke.js` |

**34.2 · Cold-start recovery implemented in #28 and released in 0.34.0; physical Android interruption and low-storage checks remain open.** Inspect `assets/web/js/app.js` functions `load`, `save`, `saveNow`, `takeActions`, `replaceState` and the Android bridge under `src/com/ev/lumen/`. Search for `getState`, `saveState`, `__lumenBoot` and `ackActions`.

- Simulate first install, a thrown read, a malformed payload, an unsupported future schema, a full disk and process death between write and acknowledgement. Seed existing data and one queued widget action. Count bridge writes, exports and acknowledgements.
- Distinguish verified empty storage from unavailable or invalid state. On failure, show a persistent recovery screen with Retry and a validated restore route. Block blank writes, widget consumption and automatic exports until recovery. Keep the original bytes intact. Do not include record contents in diagnostics.
- Inspect existing native atomic write and fallback behavior before adding a journal. Preserve a last-known-good snapshot and test interruption before and after commit. A retry flag in memory cannot survive process death. Expose unsaved status until a durable write succeeds.
- Pass when reopening restores either the complete prior state or the complete new state, a failed boot cannot overwrite the original, and one valid widget tap is committed once. Include real Android force-stop and low-storage checks before claiming durability.

**34.3 · Backup fidelity.** *0.34.2: `test/console.smoke.js` now restores a backup with units, combos, care routines and reminders, widget receipts, away, workout templates, private entries, an edited strength entry and a tombstone, and requires the restored state to equal the backup except the paused automatic exports.* Trace `store.js` migration, tombstones, exports and merge plus `app.js` backup, restore and undo. Round-trip old and current synthetic backups containing day modes, roadmaps, experiments, custom units, food completion, private entries, widget receipts, edited workouts and deleted rows. Compare normalized values, identifiers, timestamps and source metadata. Explicitly list intentionally reset settings such as automatic exports. Test cancellation, invalid nested values, duplicate IDs and rollback after a failed native write. Do not silently discard malformed rows. Document legacy timestamp formats and offer a recoverable migration where needed.

**34.4 · Multiple providers and duplicate workouts.** *0.34.2: a hand-logged session now matches a Health Connect one by overlapping time, across midnight too; back-to-back sessions stay separate (`test/hc.test.js`).* Trace `hc.js` build, auto and merge, `ring.js` merge, `parse.js` imports and `app.js` hcAuto. Use the same fixtures in preview, backfill and automatic refresh. Test both import orders, repeated reads, a corrected provider record, permission loss and a manual edit. A phone and ring can mirror one session. Keep distinct back-to-back sessions and never silently collapse different providers solely by start time. Preserve user edits and tombstones. Surface uncertain overlaps for review. Verify source labels, totals, and an unchanged second sync. Check the current 60-minute manual overlap rule around midnight and for adjacent workouts.

**34.5 · Dates and sleep.** *0.35.5: a to-do finished between midnight and 03:00 is stamped at the end of the day it belongs to (`test/habits.test.js`).* In `hc.js`, `ring.js`, `bedtime.js`, `habits.js` and `quiz.js`, distinguish a calendar date, the habit day starting at 03:00 and the wake date of a night. Test 23:58–00:10, a split night, a nap, 02:59–03:00, both Denver DST changes and travel across offsets. Preserve recorded offsets and elapsed duration. Reopening in another zone must not duplicate nights or move historical manual entries. Extend `test/hc.test.js`, `test/ring.test.js`, `test/bedtime.test.js` and `test/quiz.test.js`.

**34.6 · Scores, missing values and units.** *0.34.2: an unchanged number saved from an edit in US units keeps its stored metric value (`test/sweep.smoke.js`).* Use `score.js`, `clear.js`, `store.js`, `optimize.js` and the Trends and Roadmap caches in `app.js`. Freeze synthetic daily inputs and expected component scores with the formula version. Compare before and after a unit toggle, late imports, an in-place edit, deletion and same-size restore. Require metric ↔ US round trips without accumulating display rounding. Keep zero distinct from unknown. Exclude incomplete meals and incomplete nutrient fields from recommendations. Check that roadmap, widgets, detail charts, history and export agree on the same evidence. Label any deliberate formula change and preserve the original observations.

## 0.35 · Identify what helps this person

Depends on trustworthy dates, sources and coverage from 0.34. Start in `notice.js`, `lookback.js`, `insights.js` and `score.js`. Reuse the existing later-night checks. Put detail in Trends → Patterns. Today gets at most one supported action.

- [x] **35.1 Personal ranges.** *Shipped in 0.35.0 (`js/personal.js`, Trends → Patterns; see docs/PATTERNS.md).* Let the person choose an outcome, such as next-day energy, then show the observed sleep or activity range associated with better results. Keep one outcome, units and source fixed. Show dates, sample counts, variability and excluded days. A personal association is not a medical target. Suppress unstable ranges.
- [x] **35.2 Exceptional days.** *Shipped in 0.35.0 with morning energy as the outcome and weekday/weekend matching.* Compare the best tenth of adequately measured days with typical days matched by weekday and context. Use a separate outcome such as a self-rating to avoid “discovering” the inputs of the readiness formula. Handle ties and sparse histories explicitly. Include a synthetic case where weekends explain the whole apparent effect.
- [x] **35.3 Diminishing returns and bottlenecks.** *0.35.3: Your ranges names a plateau when the lowest third is clearly worse than both others in each half and the top two don't differ. *0.35.5: `PE.bottleneck` ranks one held-up range or plateau by room (recent days outside it), evidence, feasibility and relevance, and Patterns shows it as “One thing to look at” with how it was ranked; nothing when weak, in range or paused.* Compare adjacent exposure ranges. Require repeatable evidence before claiming a plateau. Rank one modifiable constraint by relevance to the chosen goal, evidence quality and feasibility. Avoid advice to increase everything. Return no suggestion if the comparison is weak or progression is paused.
- [x] **35.4 Recovery over time.** *Shipped in 0.35.0 as Sleep against your plan (14 nights, missing nights apart).* Show accumulated shortfall against the person's own plan across measured nights, separately from missing nights. Test rest days, travel and sparse coverage. Avoid converting it into a diagnosis or an automatic training increase.
- [x] **35.5 Why this suggestion?** *0.35.0: each new card has counts, dates, source, exclusions and other explanations. 0.35.5: the one-thing ranking adds the observed difference, why it was picked, what else was compared and a per-suggestion hide; it says it is an observation, not a forecast, goal or experiment.* Link every new suggestion to the observed difference, comparable count, source, dates, possible alternative explanations, confidence rationale and dismissal. Separate observation, forecast, goal and experiment. Do not claim causation. Test flat data, conflicting periods, device changes and missing outcomes in `test/notice.test.js`, `test/lookback.test.js` and `test/notice.smoke.js`.

## 0.36 · Adaptive Today

**Delivered early in 0.33.1** · [PR #27](https://github.com/myopic-menace/lumen/pull/27) added direct score breakdowns in Readiness, Movement, Sleep order. The existing activity formula is unchanged. The progress row opens the targets and walk estimate. Today retains four shortcut buttons and an in-progress workout indicator. The original summary pinned on tall screens; the owner requested normal scrolling on all screen sizes. The scores remain at the top of Today and open their breakdowns in one tap. JavaScript and two mobile browser sizes passed on the PR. Physical Android checks remain open.

[Approved Today reference](docs/today-adaptive-concept.png) · The modest revision preserves the current glass cards, four shortcuts, Morning check-in, Roadmap, Your day and navigation. Keep a few faint static stars in the header and remove redundant shortcut captions. Retain the active workout indicator. The compact progress row opens movement targets and the walk estimate. Do not add large celestial imagery or a glowing orb.

**At the top of Today.** Keep a compact row directly under the header and above the changing headline. Let it scroll away normally at every viewport height, including after the evening review. Do not pin or float it. In order, the buttons are **Readiness**, **Movement**, **Sleep**. Each opens its score breakdown in one tap. Keep the tab bar available so a person on Log, Habits or Trends can return to Today without losing their place. Do not cover editors or modal sheets.

| Visible score | Existing value from `scores(d)` | Existing detail route |
| --- | --- | --- |
| Readiness | `readiness.score` | `data-ring="readiness"` |
| Movement | `activity.score` | `data-ring="activity"` |
| Sleep | `sleep.score` | `data-ring="sleep"` |

The Movement button uses Lumen’s existing Activity score. Keep the step count, target percentage, active calories and workout controls in movement details or the contextual panel. Preserve access to the movement sheet through a clearly named control, even in the morning and evening. Never replace a missing score with steps, calories, zero or yesterday’s value. Show a dash and let the person tap for an explanation, last reading date and sync options. Keep partial estimates labeled. Historical days must clearly identify their date.

### Deferred ideas for a later review

**Owner decision, 2026-12-13: keep Today as it is.** Mockups of the four states below were reviewed and declined. Do not build 36.1–36.3 unless the owner asks again.

The following adaptive layouts and shortcut changes are exploratory. They are outside the approved first pass. Preserve all four shortcuts for now.

| State | Headline and primary surface | Primary action and shortcuts |
| --- | --- | --- |
| Morning | Mint dawn. Readiness vs personal baseline, sleep duration and sleep score. State a streak only when verified. | Morning check-in, then Breathe, Workout, Food |
| Afternoon | Ice blue. Steps or the selected activity goal, progress, amount left and active calories. | Start a walk only when appropriate, then Food, Check-in, Workout |
| Evening | Soft violet. Bedtime window and a concise review of the day. | Finish or resume review, then Breathe, Journal, Food |
| Finished | Quiet horizon. Confirm a saved review and collapse completed items. Never declare unfinished tasks complete. | Optional wind-down, then Breathe, Journal, Edit review |

- [ ] **36.1 State selection.** Extract a pure selector with an injected clock, the existing wake and wind-down settings, day mode, freshness, review state and current workout. In `app.js` connect `viewToday`, `nextAction`, `oneStep`, `quickStarts`, `roadmapRow` and `syncFoot`. Respect active sessions, symptom pauses, rest, minimum days, stale readings and muted actions before optimizing. Keep the layout stable while someone is tapping or typing.
- [ ] **36.2 Visual hierarchy.** Below the score row, use one short headline, one supporting sentence, one data panel, one primary action and three contextual shortcuts. A collapsed Completed row reopens editable entries. All displaced shortcuts remain reachable. Keep the focus, sync, historical dates and score breakdown one tap away. Use static gradients in `app.css`, accessible text equivalents for sparklines and no continuous animation. Show deltas only against comparable readings. Never use color alone.
- [ ] **36.3 Acceptance.** Extend `test/console.smoke.js`, `test/clear.test.js` and mobile browser screenshots. Test 320, 390 and 430 CSS pixels, enlarged text, reduced motion, TalkBack order, offline, missing data, a midnight rollover, a resumed draft and an active workout. No content hidden behind navigation, clipped values, phantom check-ins or private information in the headline. Verify that the proposed walk button starts the intended action. In each state, assert three buttons in the specified order with at least 48 × 48 CSS pixel targets. Open each, check the correct component breakdown, then close and confirm scroll position. Repeat with a missing activity score despite available step counts, rest mode, a completed review and a partially synced night. Confirm the score row scrolls offscreen and returns when scrolling back to the top, without obscuring controls at large font sizes.

## 0.37 · Faster logging

- [x] **37.1 Entry actions.** *Shipped in 0.35.1: ⋯ button and long press on Log rows with Edit, Log again now (fresh id, today, now; Undo) and Delete with Undo (`LS.undelete`).* Extend Log in `app.js` with long-press and an accessible overflow button for edit, duplicate and delete. Duplication gets a fresh ID and an explicit date. Provide reversible destructive actions using `toastUndo` and a longer-lived recovery path for bulk edits. Check edits across midnight and conflicts with imported data.
- [x] **37.2 Repeats and bundles.** *0.35.5: Log → Repeat from another day previews that day's food, water and supplement entries with one tick each (supplements never pre-ticked), saves the ticked set together or not at all (`LS.addAll`), and one Undo takes back only that set.* Reuse `store.js` quick items, food snapshots and meal combos. Remember quantities and serving units. Offer a preview of meal, water and supplement entries with independent checkboxes. Do not infer that a dose was taken. Save the selected set together or roll it all back. Undo the batch without disturbing unrelated entries.
- [x] **37.3 Drafts and fewer questions.** *0.35.4: an open Log form is kept on the device when Lumen closes (`lumen.logDraft.v1`, one day, entry id + mod for edits, cleared on save, cancel and restore). Prefill not extended.* Extend `writeReviewDrafts` and `readReviewDrafts` to relevant forms with day, entry ID and version. Recover interrupted input, clear committed or discarded drafts, expire stale drafts and prevent restored backups from inheriting them. Prefill known facts with an edit route. Keep subjective feelings unanswered until explicitly provided. Preserve descriptive mood and energy language.
- [x] **37.4 Search and controls.** *0.35.4: the Log search box also offers Settings pages and Trends metrics (with synonyms), never private areas. 0.35.5: “Never suggest” follows Not today and Not now (`S.neverSuggest`), with Settings → Hidden suggestions to bring one back; safety prompts and first-run setup can't be hidden.* Extend existing search to settings, metrics and logging actions. Prefer exact matches, support synonyms and respect private categories. Offer permanent dismissal per suggestion and an undo list in Settings. Leave storage and sync errors visible.
- [x] **37.5 Bulk correction.** *0.35.4: Move several to another day (`LS.moveDay` validates all first, keeps clock times, Undo via `LS.moveBack`). 0.35.5: Fix a wrong unit on several entries (`LS.reunit` checks every value first, previews old and new, Undo via `LS.reunitBack`).* Preview old and new dates, units and affected record count. Validate every row before changing any, invalidate both dates and all dependent summaries, then save once. Test cancellation, partial failure, undo after restart, repeated taps and stale selection in `test/store.test.js`, `test/qol.smoke.js`, `test/qol2.smoke.js` and `test/sweep.smoke.js`.

## 0.38 · Longer experiments and delayed effects

- [x] **38.1 Experiment history.** *Shipped in 0.35.2: `S.trials` keeps every ended trial (dropped, adjusted with a `prev` link, paused, replaced) with dates, last result and Keep reviews; Pause and a manual Resume. 0.35.3 adds an optional daily Did it today? on the Roadmap focus card (`trial.did`, unanswered = unknown).* Extend the single `weekFocus.trial` in `app.js` into a versioned history. Freeze one behavior, one outcome, baseline window, source, comparison window and review date. Preserve older trials during migration. Keep extends the same experiment, Adjust creates a linked revision and Drop archives it without deleting measurements. Allow pause. Record whether the behavior actually happened.
- [x] **38.2 Comparable observations.** *0.35.5: a trial fixes its baseline week when it starts (`trial.base`); the review pairs the same weekdays of that week and the last 7 days (`RM.trialCompare`), leaves out weekdays missing on either side, needs 5 pairs, reports the size in its own unit and whether it is inside the normal spread. The two weeks never overlap.* Match weekdays, exposure and relevant context before comparing baseline and follow-up. Report adherence, omitted days, effects in original units and uncertainty. Require adequate observations on both sides. Never count missing days as failed adherence. Prevent baseline and trial overlap.
- [x] **38.3 Delayed effects.** *0.35.3: `PE.delayed` (lags 1–3 for steps, active calories, workout minutes, caffeine, alcohol), picked in the earlier half, verified in the later half past a Bonferroni bar; Patterns → A few days later. 0.35.5: the five most-answered daily tags join as happened against didn't happen; unanswered days are left out.* In `notice.js` and `lookback.js`, define candidate lags of one, two and three days before examining later outcomes. Split by time, reserve later observations for verification, account for multiple comparisons and show inconclusive results. Test a known two-day effect, random noise, a single outlier, changing sensors and a trend unrelated to behavior.
- [x] **38.4 Plateau and review.** *0.35.5: the review tells a plateau (kept up, steady for weeks) from mostly-not-done, thin data and a target held for 3 weeks or more, and offers one adjustment. Re-picking the running focus keeps the trial; a paused or dropped one only restarts by hand.* Distinguish a stable outcome with sustained adherence from sparse logging or an unrealistic target. Show why the plan held and offer one adjustment. Verify a paused or dropped trial cannot silently restart. Extend `test/roadmap.test.js`, `test/notice.test.js`, `test/optimization.test.js` and `test/console.smoke.js`.

## Oura and WHOOP parity · priorities after reliable sync

This is a roadmap, not a claim that the features below have shipped. Lumen already has its own sleep and readiness scores, a wind-down reminder, food and habit logs, tags, strength sets, weekly targets, and some validated patterns. Extend those features rather than adding parallel scorecards or another dashboard.

1. **First: prove ring sync and continuity.** Extend the 0.34 verification on supported ring and Android combinations: first pair, interrupted transfer and resumed sync, reopening without a network, upgrade, and phone-switch backup and restore. Keep the last successful **saved** sync, source and coverage visible; distinguish missing data, a pending save, and a failed sync. Preserve history, avoid duplicates, and document the export fallback and ring-key recovery separately from a normal app backup. Do not require resetting a ring with unsaved data to run QA. Keep Lumen scores labeled separately from imported Oura scores and document that Lumen does not install ring firmware.
2. **Next: sleep planning and recovery.** Extend 35.4 and 35.5: show recent measured sleep shortfall, and suggest a bedtime window from the planned wake time, recent sleep, and reliably detected or imported naps. Keep missing nights and unsupported nap capture distinct from zero. Show what drove each score and how overnight signals compare with a same-source personal baseline. Offer an easier day when the evidence supports it; do not present baseline deviations as diagnoses. Keep the existing wind-down entry point.
3. **Make tags and daily logs useful.** Extend 35.1 and 35.5 and the later-observation checks to selected tags, meal timing, workouts, and habits; use 38.3 for delayed effects. Respect usuals and explicit exceptions without converting unlogged days into negatives. Show comparable-day counts, uncertainty, and date ranges. Point out what already seems to help and suggest one easy way to repeat it. No required experiments or extra logging. Hide weak patterns and forecasts; validate any forecast against later observations and a simple baseline.
4. **Training load beyond calories.** Build on existing cardio logs and strength sets. Where a compatible source provides usable heart-rate samples, show time in zones for activities such as treadmill or StairMaster workouts. For lifting, show weeks of training volume and suggest progress, repeat, or ease back using recent sessions and recovery context. Keep cardio and lifting measures separate, show coverage and source, and do not infer HR zones or muscular strain from calories alone.
5. **Later, only with usable inputs.** Evaluate daytime stress, automatic ring workout detection, overnight oxygen and breathing trends, and cardio fitness estimates only after verifying what the actual devices and imports supply. Label measured, imported, and estimated values; leave unavailable data blank. A biological-age score is not a priority, and device-specific ECG and rhythm alerts are out of scope.

Keep Today glanceable: readiness, sleep, movement, and at most one useful next step. Put evidence and longer history in the detail views, not additional persistent cards. For reference: [Oura membership features](https://support.ouraring.com/hc/en-us/articles/4409086524819-Oura-Membership), [WHOOP sleep planning](https://support.whoop.com/s/article/WHOOP-Sleep?language=en_US), [WHOOP Journal](https://support.whoop.com/s/article/WHOOP-Journal-Overview?language=en_US), and [WHOOP training load](https://www.whoop.com/us/en/thelocker/strain-coach/).

## Verification and handoff

Run from the repository root with Node 22 as used in CI. The following runs the actual JavaScript commands from the 0.33 build script and stops on failure. It does not sign an APK.

```bash
set -eo pipefail
sed -n '/^node test/p; /^TZ=.*node test/p' build.sh | sed 's/ | tail -1$//' |
while IFS= read -r command; do
  echo "$command"
  bash -c "$command"
done
```

Run focused date tests with `TZ=America/Denver` and repeat portable cases under UTC and a fractional offset such as Asia/Kathmandu. Use the GitHub **Verify source changes** workflow for additional checks. Review generated mobile screenshots and record what was actually tested on Android, including app backgrounding and ring reconnect. Use synthetic fixtures only.

For an authorized release, check the newest tag and Android code, increment both in `build.sh`, update the source version, README and matching release notes, and use **Build and sign release** on main. Keep the pinned certificate and repository signing setup intact. Confirm **Publish release** succeeded with the intended tag and APK before announcing availability in Obtainium.

---

## Original December 2026 backlog

The historical notes below are retained for context. Some items have shipped. Check the current source before implementing any of them.

Planned features (Dec 2026). Goal: one private app for the whole day, not just the ring.

1. **Meals:** log food, scan barcodes. Barcode lookup needs a food database: an offline list, or an
   online lookup (Open Food Facts), which stays off until turned on, like the GitHub export.
2. **Habits and chores.** Overlaps with the separate Habits app (app.personal.habits): build it into
   Lumen, read Habits' data into Lumen, or keep them separate.
3. **Breathing exercises:** guided sessions; could pair with the ring's HRV and breathing rate.
4. **Gratitude journal and evening journal** to log the day's activities.
5. **Supplement and medication log.**

Later: show meals, journal and supplements next to sleep and readiness for the same day.

## Health ideas from the full-app mock-up (Dec 12)

The mock-up (sample data only) adds these to aim for. All worked out on the phone from ring data
and the log; none of it is medical advice.

6. **Recovery and stress:** daytime stress and recovery from heart rate and HRV, strain vs recovery
   over the week, and a resilience level.
7. **Readiness breakdown:** what pulled readiness up or down (sleep, HRV balance, resting heart rate,
   temperature, recovery, activity balance).
8. **Body temperature watch:** flag nights well above the usual range.
9. **Cardio capacity:** a VO2 max estimate from heart rate during walks.
10. **Sleep detail:** hypnogram, overnight heart rate and HRV curves, sleep debt, regularity,
    and a suggested bedtime window from recent nights.
11. **"What shaped last night":** link late meals, caffeine, alcohol, workouts and breathing
    sessions to that night's sleep.
12. **Correlations:** after a few weeks, show what moves his numbers (for example late caffeine or
    nights after travel), with how sure the link is.
13. **Trends:** 7, 30 and 90 days, HRV with a usual-range band, calories in vs out, a weekly report,
    and a daily rhythm (chronotype) view.
14. **Log tabs:** meals with macros, water and caffeine; supplements as tap-to-mark; habits and chores;
    mood, three good things and an evening note.
15. **Breathing with live ring data:** heart rate and HRV during a session, session history, and
    how sessions relate to falling asleep.
16. **Habits app link:** read the Habits app's auto-backup file to show habits, to-dos and mood in
    Lumen without double entry.
