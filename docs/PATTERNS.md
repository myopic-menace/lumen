# Patterns, one thing worth repeating, and the forecast (0.30)

Trends > What moves your numbers now opens with what Lumen is willing to stand behind, then the older exploratory
comparisons under their own heading. The logic is in `assets/web/js/notice.js` (no DOM); the screens are in
`app.js` (`noticeSection`, `patternCard`, `tipCard`, `forecastCard`).

## Three kinds of number, kept apart

| Label | What it is |
| --- | --- |
| **Observed** | Measured or counted from what is already recorded. |
| **Forecast** | An estimate with a range. Shown only after it has beaten a plain average on nights it had not seen. |
| **Planned** | A target: the roadmap's current week, or the sleep goal. |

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
