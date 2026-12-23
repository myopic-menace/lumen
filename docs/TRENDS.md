# Today on one screen (0.32.0), and Trends as Points, Explore, Targets and Patterns (0.97.0)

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

Trends has four parts, switched at the top. The saved ids `overview` and `metrics` still open Points and Explore.

**Points** is the first page. Three tiles give the average Readiness, Sleep and Movement score of the last 7 days and the
change from the 7 before; Movement leaves today out. A score is a weighted average of its parts, so each part has a share
of the 100 points and earns some of it every day (`js/points.js`). A part with no reading has no share that day. The
points missed are the share minus what was earned. The points a night under 7 hours loses to its ceiling count toward
Total sleep.

"Costing You Points" shows at most one card per score, the biggest gain first. It needs 4 scored days and a gain of at
least 3 points, and leaves out parts nobody can act on. Evidence is shown only when it qualifies: a pattern that held up
(see [PATTERNS.md](PATTERNS.md)), a repeated comparison, the bedtime scores, or two groups of at least 6 days whose gap is
more than twice what chance gives. Sample data never gets a comparison or a reminder, and while the sleep-window program
runs nothing here asks for an earlier bedtime. "More" holds the week against your usual, the workout recap, the week and
month look-backs, and the areas without a score.

**Explore** lists the topics (AREAS), always in the same order. Each names what moved in the chosen range against the one
before, in words, and what stayed about the same in one line. Bathroom and sexual health show only their name. A change opens
its chart, a topic opens all of its charts, and Back returns to where the chart was opened. The chart page has the average
and the change, the chart (touch a day to see what was logged), the usual range, the goal when there is one, the highest and
lowest days, the weekdays, and how to read the comparison. All metrics, at the bottom, is the full list with its search: up
to six starred metrics first, then every one by area. Numbers logged by name (a lab result, a
test, a body measurement) become metrics of their own, one per name and unit, as soon as they have one reading.

Both periods use one source, a day with no reading is a gap, a running total leaves today out, and a measure needs three
readings before it is averaged. A second metric is dashed and drawn on its own scale, so only the shapes can be compared.

**Targets** replaces the old "Optimization" card. It shows this week, Monday to today, against each target that is
set: sleep, active calories, steps, cardio minutes, strength days, and protein and fiber when they have a goal. Each
line gives where you are, the target, and one of four standings.

- On target: the week's target is met (for an average, within 2% of it).
- On the way: a weekly total is at least 90% of what the days already over asked for. An average within 10% reads "Close".
- Behind: short of that.
- No data yet: nothing recorded this week. It is never counted as a miss.

Rest days ask for nothing. Under it, the last four weeks are set against the four before for the main numbers, and
"More checks" keeps the slower comparisons (the same workout over time, readiness against morning energy, labs as logged).

**Patterns** starts with the average sleep score by bedtime. It names a best half hour only when the scores differ by 3
points or more. Then the one optional suggestion, the forecast when it has beaten the plain average, the patterns that held
up, and the exploratory comparisons in a fold.

## Code

`js/clear.js` holds the parts that can be tested without a screen: `energy`, `walkMin` and `standing`. The views are in
`js/app.js` (`calTile`, `moveConsole`, `quickStarts`, `viewPoints`, `pointPlan`,
`metricList`, `viewArea`, `viewTargets`, `movesBody`). Starred
metrics are saved as `S.trendPins`.

## Scoring (0.101.0)

`js/score.js` turns readings into the three daily scores; `js/longevity.js` adds up a day's training and works out the
long-term Longevity score. `BEFORE` is the scoring up to 0.98, kept only for Settings, How scores work, Scores before and
now (`goals.rules === 'before'`). No score is ever saved, so a change of rules rescales every past day the same way and
the readings stay as they were.

Every curve (`CURVES`) is flat past the point where large studies stop finding more benefit, so 100 never rewards
overdoing it. The directions come from the studies named in `METHODS`; the exact points and weights are Lumen's own
judgment, and no study has tested these scores as a whole. [RESEARCH-CHECK.md](RESEARCH-CHECK.md) lists each rule, its
source and whether it held up.

- **Sleep (one night):** length 45, closeness to the usual time 25, efficiency 18, time asleep by 12. At most 25 points
  above the length's own points. `sleepSpan` scores 28 or 90 nights, where regular timing and average length weigh the same.
- **Readiness:** heart rate asleep 35, HRV last night 20, HRV over 7 days 20, temperature 12.5, breathing 12.5. Normal is
  the 60 nights before the last 7 (`normal`), or, with cycle tracking on, the same half of earlier cycles (`sameHalf`).
  Only warmth costs temperature points. Two illness signs stop it at 40. Sleep has its own score and is not counted
  here, except in an early estimate before there is a normal.
- **Movement (7 days):** aerobic minutes 40, strength 25, steps 20, hard minutes 15. Active calories earn nothing. Rest
  days are left out of the step average. Today's score fades out the day about to leave the window (`activityLive`).
- **Longevity (90 days):** cardio fitness 35, sleep 25, movement 25, resting heart rate 15, multiplied together so a weak
  part pulls it down. It stops at 80 with a part under 50, and at 90 without a measured VO2 max. A test at altitude is compared
  as it would read at sea level (`vo2Drop`). Without a test, `altitude.js` estimates it from age, sex, height, weight,
  resting heart rate and training, and gives nothing when one is missing.

100 means every part is at its best (`whole100`); a rounded 99.6 reads 99, and so does a score missing a part it needs.
`to100` lists what each part takes and what it costs.
