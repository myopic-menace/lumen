# Next-session suggestions: rules, sources and limits

Lumen's Log tab has a **Next session** card. For each strength exercise or cardio activity logged in
the last six weeks it proposes one of four things for next time:

- **Repeat**: the same sets, reps and load (or the same minutes).
- **Progress**: the smallest step up you have told Lumen you can make.
- **Ease back**: one set fewer (or 75% of the reps when there is a single set); 75% of the minutes for cardio.
- **Hold steady**: repeat, because there isn't enough to go on yet.

Each card says why, and how many sessions it was based on. You can tap any option; tapping one only
prefills the log form. Nothing in Lumen changes a plan, a target or a calorie goal by itself.

## Who this is for

Healthy adults doing ordinary gym or home training for general fitness. It is not for rehab, for anyone
under a clinician's care for the body part being trained, for competitive peaking or for people who are
pregnant. It is not medical advice. If something hurts, ask a professional, not an app.

## What counts as the same exercise

Sessions are compared only when the exercise name, the variant and the way load is counted all match
(`total`, `perHand` or `bodyweight`). A dumbbell press logged per hand is never compared with one logged
as the total, and a bodyweight exercise never gets an invented load. Cardio is compared by activity name.
Sessions older than 42 days are ignored.

## The rules, in the order they are checked

1. **Pain, illness or injury** ticked on the last check-in, or on the day being planned: **ease back**.
   Lumen never suggests more when you have said something hurts or you are ill.
   Next comes **a sore place** (back, legs or arms, from the morning check-in) that the exercise works: **ease back**, and Today
   suggests a workout that spares it first. The built-in split that is next skips it too.
2. **A gap of more than 14 days** since the last session: **ease back**.
3. **Fewer than two comparable sessions**: **hold** (repeat to set a baseline).
4. **No effort rating on the last session**: **hold**. Lumen will not guess how hard it was.
5. **Effort 9 or 10** last time: **repeat**.
6. **Fewer total reps than the session before**: **repeat**.
7. **Energy 1–2 or soreness 4–5** on the latest check-in: **repeat**.
8. **The last two sessions both had effort 7 or less**, and a progress step exists: **progress**.
9. Otherwise: **repeat**.

What progress means:

- Strength with load: add the smallest load jump you saved for that exercise (the step you can actually
  make with your plates or dumbbells) to every set. With no step saved, or for bodyweight, it adds one
  rep to the set with the fewest reps.
- Cardio: add the minutes you saved as that activity's step. With no step saved, cardio never
  suggests progress.

The ring's scores (readiness, sleep, HRV) never raise a suggestion, and a missing check-in or missing
ring data never escalates one. When there is no check-in Lumen says so on the card. How you say you
feel wins over any score.

## Why these numbers

- **Effort scale.** Effort is entered 1–10. On the repetitions-in-reserve scale, 10 is "nothing left",
  9 about one rep left and 7 about three left (Zourdos MC et al., *J Strength Cond Res* 2016;30(1):267–275).
  "Two sessions at 7 or less" is a conservative reading of "the current load is comfortably doable".
- **Small steps.** The ACSM position stand on progression models in resistance training recommends
  adding load (about 2–10%) once the current load can be done for one or two reps more than the target
  (*Med Sci Sports Exerc* 2009;41(3):687–708, https://pubmed.ncbi.nlm.nih.gov/19204579/). Lumen does not
  pick a percentage: it uses the smallest jump you can make, which is usually inside that range for
  ordinary equipment.
- **Not to failure.** ACSM's 2026 resistance-training update found training to failure did not
  consistently improve outcomes for healthy adults
  (https://acsm.org/resistance-training-guidelines-update-2026/). That is why effort 9–10 means repeat,
  not progress.
- **Gaps and ease-backs.** The 14-day gap, 42-day window, 75% ease-back and the check-in thresholds are
  Lumen's own conservative choices, not values from a study. They are constants at the top of
  `assets/web/js/progress.js` and are covered by `test/direction.test.js`.

## Limits

- It looks at one exercise at a time. It knows nothing about your whole program, weekly volume per
  muscle group or deloads.
- Effort ratings are subjective; the suggestion is only as good as them.
- Volume (sets × reps × load) is only added up within the same counting convention and is shown as
  data, never used to push you.
- Suggestions are reversible: ignore them, pick another option, or edit what you logged.
