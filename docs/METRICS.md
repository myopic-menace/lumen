# Metrics, bedtime and day modes (0.25)

- 0.28 replaced Today's "Last night" grid with one row that opens All metrics (see CLEAR-CONSOLE.md). Each measure there opens a metric page (`met = { k }`, viewMetric). Measures come from TM; `rhr`, `hrAvg` and `eff` were added. Usual range = middle half of the 30 days before (usualOf); arrows use GOOD for direction.
- Resting heart rate (restHR): on a night the ring measured, the lowest 5-minute block of `hrNight`; else `hrRest` from Health Connect, else the lowest of `hrNight` (stored by ring.js from 0x5d events as [position 0-1000, bpm]), else `hrLow`.
- Ideal bedtime: js/bedtime.js `ideal()` groups the last 60 nights by bedtime half hour and picks the best average sleep score among groups with 3+ nights within an hour of the usual bedtime (10+ nights needed); otherwise the wind-down target. The app stores the target in `S.bedPlan` and `QZ.windDown` uses it, so the nudge and bedtime supplement reminders follow it.
- Supplement timing: `suggest()` matches common supplements by name; `lead` (minutes before bed) is a supplement item field. Medications are never changed.
- Day modes: `S.gear = { day, mode }` with mode push | focus (normal) | mvd, and `S.restDays` for rest. `OP.plan` scales steps and active calories (push x1.25, mvd x0.6) and reports `mode`.

# Roadmap (0.27, replaced in 0.105 by [the Longevity roadmap](LONGEVITY-ROADMAP.md); `build` still gives protein and fiber targets)

- js/roadmap.js `build(rm, now, x)`: four 42-day phases from `S.roadmap.start`; each measure's target ramps weekly from the frozen baseline (`S.roadmap.base`, the 30 days before it was built) to its peak (`ideal`) over 24 weeks. Status compares the last 14 days with this week's target. `daily` (steps, aerobic, strength, sleep, protein, fiber) is written to `S.roadmap.daily`, which `OP.plan` applies while `S.roadmap.on`.
- app.js `roadmap()` builds it the first time there are 14 nights; `rmVals(end, n)` computes the measures. Health Connect: `hcAuto` reads 10 years once (`S.hcBackfill`), again when the past-data permission appears, else 7 days, and merges with `HC.merge` (fills only missing values).
- Weekly review key: the Monday of the coming week on Sundays, the current week otherwise (`S.weekFocus = { week, k }`).

## Workout heart rate (0.125)

- Source: the ring's exercise measurement (feature 0x03, set to "requested", newest value asked for every 2 seconds). Requests and replies follow the open_oura reference project. Single beats (feature 0x02) are used only for breathing sessions, as the middle of the last beats.
- The kind of activity is sent as the ring maker's number; a treadmill or a ruck is a walk. A workout waits for a sync that is under way. With no value for 45 seconds the measurement is started over, as walking and then running if the first kind never gave one, and after every kind twice the link is made again. The screen says which of these is going on.
- No value from the ring, or a reply that has not changed at all for 30 seconds, is shown as no clear heart rate. The last number is never kept on screen past 15 seconds.
- Only readings from while the workout was running count (0.133.4): `S.workout.gaps` holds each pause and each wait between End and Keep going as `[from, to]`, and `wSpans(w)` gives the stretches in between. `ZN.bands` and `ZN.summary` (zones.js) leave out everything outside them, so a pause or a finish screen left open adds nothing to the zones, the average or the calories.
- Saved in `S.hrz['lumen-' + start]` as seconds per 5 bpm band, with `ex: 1`, and since 0.133.4 with `avg` and `peak`, the readings' own average and highest (the bands alone say them to within a few beats, so an older record still reads "About").
- A band holds the whole beats b to b + 4. Where a zone starts inside one, `ZN.split` shares its seconds by how many of the five beats fall on each side; `ZN.ranges` lists the beats `ZN.zoneOf` puts in each zone, so the range on screen and the zone shown always agree.
- A session counts for the day its workout is logged on: before 3 AM (the day's start) that is the evening before, in `ZN.day` and `ZN.span` as in the log. Records without `ex` were read beat by beat before 0.125: kept, shown as not counted, and left out of zones and training minutes.
- The ring log (Settings > Ring) says how often the ring was asked and how many readings came, never the heart rate itself.
- Wake time for tonight: js/quiz.js `wakeFor()`: mornings of the same kind (workday or weekend) as the coming one. The last 7 when they agree within 45 minutes, else the middle of that kind in 28 nights (3 at least), else the middle of the last 14.
- Movement with missing days: js/score.js `movement()`: days with no readings at all are unknown. With at least 3 days' worth of readings, minutes are scaled to 7 days for the score only; the minutes shown are the real ones and a note says so. Since 0.143.1 only days with ring or phone readings are scaled; a workout logged on a day without any counts for what it is.
- Workout minutes: js/longevity.js `train()`: the entry gives the length and its heart rate the split between moderate and hard, once it covers half the entry. With less, the whole entry is moderate unless rated 8 or more. Muscle work outside the gym adds strength minutes (muscle.js): hard in full, lighter half.
- The week's cardio number is the Movement score's: `aeroMin(d)` in app.js, from `train()`, so workouts count, stretching does not and a hard minute is two. Strength days are `strongDays`, sets or a strength workout from another app.
- One workout counts once. `autowalk.js`: a timer or Health Connect workout takes only its own minutes from a ring walk; `settle` lets a copy step aside for what was logged here. `hc.js` `auto`: one of two apps' copies. `zones.js` `counted`: each stretch of heart rate once, and none from a deleted workout.
- Step target after illness: js/longday.js `stepsToday()`: days logged or read as unwell are left out of the week's average, and on such a day the target is never above the plan.
- Fertile window: js/cycle.js `FERTILE`: the five days before the estimated ovulation and that day (Wilcox et al., NEJM 1995; BMJ 2000), never after it. Score comparisons are not touched by it: `sides` leaves out two days either side of the estimate.
- Cycle estimates: js/cycle.js `WIDE`: over 7 days either way there is no fertile window, and the next period is a range.

# Heart rate recovery (0.135)

How far heart rate falls in the first minute after End on the cardio screen, from the ring's exercise measurement
(`recovery` in zones.js): the middle of the last 20 seconds against the middle of 52 to 68 seconds after. It needs three
samples on each side, and a workout that ended at 60% of maximum or more (110 bpm when the maximum isn't known). With less
it gives no number and says why. In 10,000 made-up noisy minutes, half came within 2 beats of the truth and 95% within 5.
The usual is the middle of the last 8 that ended within 15 beats of this one, from 3 on. It never changes a score.
