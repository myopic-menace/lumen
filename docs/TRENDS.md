# Today on one screen, and Trends as Metrics, Targets and Patterns (0.32.0)

## Today

The first row is three numbers: Readiness, Sleep and Active calories. Active calories are the day's movement number,
shown against the day's own target (the roadmap's target for the week, scaled by the day's mode). The line under the row
says what is left and roughly how long a brisk walk would cover it, with the step count beside it. No reading yet is a
dash, never zero, and a rest day has no target.

The four quick starts (Breathe, Workout, Check-in, Food) sit straight under that line, so none of them needs a scroll.
The one next step, the roadmap row and the sync line follow.

The walk estimate uses about 0.055 kcal per kg per minute when a weight is known and 4.5 kcal a minute otherwise,
rounded to five minutes. It is a rough guide, not a measurement.

## Trends

Trends has three parts, switched at the top.

**Metrics** lists every number Lumen holds, grouped by area: Sleep, Recovery, Movement, Body, Habits and mood, Food,
Bathroom, Sexual health, and Labs and measurements. Each row shows the average for the range, its shape, and the change
against the same number of days before. A search box filters the list by name. Up to six starred metrics sit on top.
Numbers logged by name (a lab result, a test, a body measurement, any "other number") become metrics of their own, one
per name and unit, as soon as they have one reading.

Every metric opens the same page: the average and the change, the chart (touch a day to see what was logged), a second
metric laid over it on request, the highest and lowest days, each recent reading, the weekdays, and how to read the
comparison. The rules from the Clear Console still hold: both periods use one source, a day with no reading is a gap,
a running total leaves today out, and a measure needs three readings before it is averaged. A second metric is dashed
and drawn on its own scale, so only the shapes can be compared.

**Targets** replaces the old "Optimization" card. It shows this week, Monday to today, against each target that is
set: sleep, active calories, steps, cardio minutes, strength days, and protein and fiber when they have a goal. Each
line gives where you are, the target, and one of four standings.

- On target: the week's target is met (for an average, within 2% of it).
- On the way: a weekly total is at least 90% of what the days already over asked for. An average within 10% reads "Close".
- Behind: short of that.
- No data yet: nothing recorded this week. It is never counted as a miss.

Rest days ask for nothing. Under it, the last four weeks are set against the four before for the main numbers, and
"More checks" keeps the slower comparisons (the same workout over time, readiness against morning energy, labs as logged).

**Patterns** is what was "What moves your numbers": the patterns that held up, the one optional suggestion, the
forecast, and the exploratory comparisons (see [PATTERNS.md](PATTERNS.md)).

## Code

`js/clear.js` holds the parts that can be tested without a screen: `energy`, `walkMin` and `standing`. The views are in
`js/app.js` (`calTile`, `moveConsole`, `quickStarts`, `metricList`, `viewArea`, `viewTargets`, `movesBody`). Starred
metrics are saved as `S.trendPins`.
