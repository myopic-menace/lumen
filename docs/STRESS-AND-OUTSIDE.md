# Stress and time outside

How both shape the one next step on Today (0.131). Rules: `assets/web/js/calm.js`. Wiring: `calmCtx`, `calmNext` and `outHint` in `app.js`. No new screen.

## What counts as a stressful day

In this order:

1. The day's newest check-in says Stressed or Overwhelmed.
2. A calm check-in from the last four hours: not stressful, whatever the ring says.
3. *Stressful day* is logged as a tag.
4. The ring's own word for the day is stressful (`daytime.js`: six hours of readings, only while sitting still). An imported word is not used.

## What Today does with it

| When | One next step |
|---|---|
| Overwhelmed at the morning check-in | Offers a minimum viable day |
| Daylight soon after waking, nothing outside logged today | Get 10 minutes of morning light (5 on a minimum viable day) |
| Stressful, no breathing logged today | Breathe slowly for 5 minutes, before training |
| Stressful, breathing done, training done or skipped | Get outside for 20 minutes (10 on a minimum viable day) |
| Any day, easy cardio or a walk is the step | "Outside if you can" |
| Any day, everything else is done, nothing outside logged today or yesterday | Get outside for 20 minutes |

Illness, rest days and the wind-down come first. Outside is only offered from 9 AM to 4 PM, so it ends in daylight in December. Morning light (0.146) comes right after the morning check-in and before training: from waking, but not before 7 AM (8 AM from November to February), until three hours after waking and never past noon. **Done** logs *Morning sunlight*. If it is hidden for the day, the ordinary-day offer stays away too. All of them can be hidden for a day or for good.

## What counts as outside

A sunlight, *Time outside*, *Time in nature*, *Beach*, *Hike* or *Yard work* tag; a workout Lumen tracked with GPS for 300 m or more (`out` on the entry); a hike or trail run. A plain walk does not count, because it could be a treadmill. A day with nothing logged is unknown, so the words are "nothing is logged".

The evening review's "What helped or hurt" has *Time outside* as one more choice.

## Sources

- Balban 2023 (Cell Reports Medicine, 108 people): five minutes a day of long exhales lifted mood more than mindfulness did.
- Hunter 2019 (Frontiers in Psychology, 36 people): the stress hormone cortisol fell fastest at 21 to 30 minutes outside in nature.
- Lumen's own guesses: the four hours, the clock hours, and asking after two days.

Tests: `test/calm.test.js`, `test/morning-light.smoke.js`.
