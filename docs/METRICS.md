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
