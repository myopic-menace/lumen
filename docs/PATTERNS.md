# Patterns, one thing worth repeating, and the forecast (0.30)

Trends > What moves your numbers now opens with what Lumen is willing to stand behind, then the older exploratory
comparisons under their own heading. The logic is in `assets/web/js/notice.js` (no DOM); the screens are in
`app.js` (`noticeSection`, `patternCard`, `tipCard`, `forecastCard`).

## Three kinds of number, kept apart

| Label | What it is |
| --- | --- |
| **Observed** | Measured or counted from what is already recorded. |
| **Forecast** | An estimate with a range. Shown only after it has beaten a plain average on nights it had not seen. |
| **Planned** | A target: the Longevity roadmap's step this week, or the sleep goal. |

Each has its own tag, and the forecast card shows the three side by side so one is never read as another.

## Patterns

Lumen looks for four things, fixed in advance (`LOOK`):

| Looked for | Outcome |
| --- | --- |
| Bedtime within 30 minutes of the usual one | Time asleep that night |
| A day at or above the usual steps | Time asleep the night after |
| Bedtime within 30 minutes of the usual one | Overnight HRV |
| A day at or above the usual steps | Overnight HRV the night after |

"Usual" is the median of the 14 readings before that day (at least 7 of them), so it only ever uses earlier data.
All four use what the ring already records. None needs anything logged.

A pattern is reported (`status: 'held'`) only when all of these are true, over the last 120 days:

1. There are at least 6 nights on each side, in both the earlier half and the later half of the nights.
2. The earlier half shows a difference worth mentioning (10 minutes of sleep, 2 ms of HRV).
3. The later half, which the pattern was not picked from, shows a difference in the same direction that is also
   worth mentioning and is larger than `z` standard errors (Welch).
4. `z` rises with the number of things that had enough nights to be rated (1.96 for one, 2.50 for four), a
   Bonferroni correction, so a chance result is less likely to get through.

The size and the range shown come from the later half only. Readings from the source most nights came from are
used; other sources are left out, so a change of device is not read as a change in the person. Missing nights and
missing step counts are left out, never treated as short nights or zero steps. Today's unfinished step count is
not used.

Everything else is `unclear` (enough nights, no clear agreement) or `thin` (not enough nights), and is listed
under "Checked, nothing to report".

Wording is tentative on purpose: "On nights when ..., you tended to ...", "what happened alongside, not proof of
what caused it". Nothing is a diagnosis or a treatment recommendation.


### Everything compared (`OP.patterns`, 0.163)

With a few things logged a day, some 250 differences are looked at. On 32 made-up people with nothing to find, the old bar (shared
over twelve) named one on nearly every one, and led the page with it for 4. Now the bar rises with how many were looked at
(Benjamini and Hochberg 1995, 5%), the line that leads the page needs more still, and Discoveries counts its tags the same way. On 100
such people about one in eight gets any line at all and one in a hundred a lead, while a real 7 ms of HRV is still found in 17 of 20.

A gap to bedtime ("Dinner to bed") is no longer compared with time asleep, the sleep score or the midpoint: the gap is long mostly
because bedtime was late, and that moves all three by itself.

## One thing worth repeating

`suggestion()` takes the first pattern that held in the helpful direction (longer sleep, higher HRV), in the fixed
order above, and turns it into one line about something the person already does, with how often they did it
lately:

> Bed between 10:34 and 11:34 PM tonight. You already did on 4 of your last 7 nights. On nights like that, you
> tended to sleep about 38 min longer.

- No pattern held: no suggestion.
- A pattern in the unhelpful direction is reported as observed and never turned into a suggestion.
- "Not now" hides it for 14 days (`S.noticeOff = { k, until }`). The observation stays.
- It asks for no logging and no experiment. The only action offered is turning on the existing wind-down nudge,
  and only when that is off.
- On Today, the "One next step" card adds one line ("Seen in your own nights: ...") only when the step shown is
  about the same thing (winding down for a steady bedtime, a walk for an active day). It opens the evidence.

## Forecast: tonight's time asleep

- The plain average: the last 28 recorded nights.
- The estimate: that average, moved toward what the same kind of night (before a weekday, or before a weekend
  day) has been over the last 56 days, more so the more of those nights there are.
- The check (`forecast()`): for every past night with enough history, both are worked out from earlier nights
  only and compared with what was measured. The forecast is shown only when there are at least 14 such checks,
  its average miss is at least 5% smaller than the plain average's, and it is still smaller on the most recent
  half of the checks.
- Otherwise there is no forecast, and the card says so with both misses ("That is not better, so Lumen shows no
  forecast"), or says how many more nights it needs.
- The range is the miss that four checks in five stayed inside.
- After midnight, before the night is in, "tonight" is the night already under way.

Nothing derived is stored: patterns and the forecast are worked out from `S.days` each time. The only new state
is `S.noticeOff`.

## Limits

Four fixed comparisons on one person's nights can still mislead: nights are not independent, a late bedtime
shortens a night by itself, and things that were never recorded can drive both sides. The later-half check and
the raised bar reduce chance findings; they do not make a pattern a cause. The forecast is a small, plain model
and says nothing about illness, travel or a late night it cannot know about.

## Tests

`test/notice.test.js` (made-up histories with an effect planted or with none: found, not found, faded, too few
nights, missing nights, a second source, the suggestion, the forecast earning its place or not, no use of later
nights), `test/notice.smoke.js` (the screens through the real app.js: labels, "Not now", sample mode, missing and
stale nights, midnight, a state saved by 0.29, backup and restore), and the pattern steps in
`test/visual-check.mjs` (real Chromium at 320 and 393 px). Not yet tried on a phone or on real history.

## Personal ranges, best days and sleep shortfall (0.35)

`js/personal.js` (LumenPersonal), shown in Trends > Patterns under the patterns that held up. Rows come from
`OP.collect` for the last 120 days. Nothing here reaches Today.

- **Your ranges** (35.1): pick Energy (morning check-in), HRV or Readiness. For each exposure (sleep, sleep
  midpoint, and steps, active calories and workout minutes the day before) the days are split into thirds of the
  person's own values. A third is named only if it is best overall and in both the earlier and later half, each
  third has 3 days in each half, and it beats the next third by 2.58 standard errors. One outcome source only (the
  most common); other sources and symptom days are left out and counted. Readiness is never ranged against sleep
  inputs its own formula uses. Otherwise: "Not enough to say" with the reason.
- **Your best days** (35.2): the top tenth of mornings by morning energy (at least 3). If more than a quarter tie
  at the top rating, it says so and stops. Each best morning is compared with typical mornings of the same kind
  (weekday or weekend), so a weekend habit cannot pass as an effect; the weekend share is shown. An input is
  "clear" only when the matched difference exceeds two standard errors.
- **Sleep against your plan** (35.4): the last 14 nights. Shortfall is summed over measured nights below the
  plan's sleep target; longer nights are not subtracted; nights with no reading are counted apart, never as zero.
- **Why these** (35.5): counts, dates, the source, what was left out and other explanations, on each card.

Not built yet: meal timing as a range exposure.
Tests: `test/personal.test.js` (a planted range, noise, sources, consecutive days, a weekend-only effect, ties,
missing nights) and the Patterns checks in `test/notice.smoke.js`.

### 0.35.3 additions
- **Plateau** (35.3): when the lowest third of an exposure is clearly worse than both higher thirds (2.58 SE, and lower in
  both halves) but the middle and top thirds don't differ, Your ranges says "X or more" and that going higher added nothing clear.
- **A few days later** (38.3): `PE.delayed` checks steps, active calories, workout minutes, caffeine and alcohol 1, 2 and 3
  days before the outcome. Above vs at/below the earlier half's median (yes vs no for alcohol), 6 days per side per half,
  picked at |z| ≥ 1.96 in the earlier half, kept only if the later half agrees past a Bonferroni bar for the number picked.

### 0.35.5 additions
- **One thing to look at** (35.3, 35.5): `PE.bottleneck` takes only the ranges and plateaus that already held up and
  scores each by four numbers from 0 to 1, multiplied: room (share of the last 14 days outside the range), evidence
  (how far the difference cleared the spread, scaled by the number of mornings), feasibility (how close a typical
  miss is, in the person's own spread) and relevance (the difference against the outcome's own spread). One is
  shown, with the observed difference, counts, dates, source, how it was ranked, how many others ranked lower and
  other explanations. Nothing is shown when no range held up, when fewer than 5 recent readings exist, when under
  30% of recent days are outside the range, or when a symptom is flagged or today is a rest day. "Don't suggest
  this one" hides it for good (Settings > Hidden suggestions).
- **Tags a few days later** (38.3): the five most-answered daily tags (at least 8 happened and 8 didn't) join
  `PE.delayed` as yes/no inputs. A day with no answer is unknown and left out.
- **Hidden for good** (37.4): `NT.suggestion(P, off, never)` skips patterns the person chose never to be offered.
  The observation itself still shows under Patterns that held up.

## Weekly experiment review (38.2, 38.4)

`RM.trialCompare` in `js/roadmap.js`, shown under Your experiments on the Longevity roadmap (only for experiments begun before 0.105). A trial fixes its baseline when it
starts: the 7 days before the start date. The review compares that week with the last 7 full days, pairing the
same weekdays, so the two weeks cannot overlap once the first full week has passed (before that it says a full
week is needed). A weekday missing on either side is left out and counted. Fewer than 5 pairs (3 for protein and fiber) is "too little to
compare, not a failed week". The paired difference is called clear only when it is larger than two standard
errors of the paired differences (bedtime consistency is one number a week, so there it is 10 minutes or more);
otherwise it is "inside your normal day-to-day spread". Adherence comes from the daily Did it today? answers only; no answer is unknown.
One adjustment is offered, in this order: mostly not done (make it smaller), thin data for two weeks, a plateau
(kept up at 70% or more for two weeks with no clear change), a target that has held for three weeks, a clear
change for the worse. Picking the running focus again keeps the trial, its start and its answers.
