# Next-session suggestions: rules, sources and limits

Strength: a workout started in Lumen comes with its sets, reps and weights already worked out (`js/gymplan.js`, since
0.113). The person can change any number, and what they really did is what the next session is worked out from. Nothing
is stored beside the log, so editing or deleting an entry corrects the plan too.

Cardio: the **Next session** card (the Movement score's sheet) proposes repeat, progress, ease back or hold (`js/progress.js`), for
anything logged in the last six weeks. It shows strength too, with the same numbers a workout would start with.

## Strength: the rules, in the order they are checked

A set can carry `goal` (the reps it was meant to have) and `feel` (`easy`, `ok`, `hard`). Without `feel`, the rating of the
whole workout counts: 6 or less is easy, 9 or more is hard. With no rating, finishing the reps counts as fine.

1. **New exercise:** 2 sets of 10 (or the built-in workout's own sets and reps). Leg press, chest press and lat pulldown
   start at 85% of the 8-rep best in the fitness check, if it is under 84 days old. So does the seated row. A best set of
   other reps (1 to 20) is turned into its weight for 8 with the Epley formula. Someone with a seated row result who has
   never done the lat pulldown gets the row in its place. Otherwise the person picks a weight.
2. **It hurt last time:** 70% of the weight and at most 2 sets.
3. **More than 14 days off:** 90% of the weight, 80% after 28 days, one set fewer when there are three or more.
4. **Already done today:** the same.
5. **Ill, sore there, worn out, or in a lighter week:** the same weight, one set fewer.
6. **Half the sets or more came up short on reps:** the same. After two such sessions in a row, 90% of the weight.
7. **Hard** (the last set, or half of them): the same. Twice in a row, 90% of the weight.
8. **Easy** (half the sets or more): one step more weight, two steps when every set was easy.
9. **Fine:** one more rep a set. At 12 reps, one step more weight and back to 8 reps.

The step is the one saved for that exercise, else 5 lb (10 lb on the leg press), or 2.5 kg (5 kg). Sets someone shaped
themselves, such as a lighter first one, keep their shape. Exercises logged left and right separately are only repeated.
A workout never uses the ring's scores to add weight.

## The weekday gym plan (since 0.115)

The Gym page opens from one line on Today, and is off until someone starts it (`S.gymPlan`). Monday, Wednesday and Friday are
full body on machines, two sessions in turn; Tuesday and Thursday are an easy treadmill, 15 to 45 minutes at a pace you can
talk at. The weekend is free, unless it holds a day that moved: a missed day goes to the next one, and what no longer fits by Sunday is let go, an easy day before a lifting one. A walk on a lifting day counts as that week's easy day and leaves the lifting due. Away, the gym waits. In a busy week ten minutes anywhere are enough. The Gym page then shows those ten minutes, with the full session one tap away. Start runs them on a timer, and they count as that day's lifting. One easy day cut short changes nothing; two in a row lower the next one to what was done. With the plan on, the roadmap asks for the same session that day, so there are never two. A
rest day, illness or a low reading comes first, and a small day is the first three exercises or 10 minutes. After four
sessions an exercise gets a third set.

**Only if off.** Set done means the set was about right, and stores no rating. "Too easy" and "Kicking my butt" also finish
the set, are kept as `feel`, and move the remaining sets by one step (two when the exercise is new). Missed reps count as
hard. For cardio the same two answers change the time by 5 minutes, once. A machine with no weight yet jumps to a light
start on the first tap of plus (`light` in `js/gymplan.js`, Lumen's own choice).

## Who this is for

Healthy adults doing ordinary gym or home training for general fitness. It is not for rehab, for anyone
under a clinician's care for the body part being trained, for competitive peaking or for people who are
pregnant. It is not medical advice. If something hurts, ask a professional, not an app.

## What counts as the same exercise

Sessions are compared only when the exercise name, the variant and the way load is counted all match
(`total`, `perHand` or `bodyweight`). A dumbbell press logged per hand is never compared with one logged
as the total, and a bodyweight exercise never gets an invented load. Cardio is compared by activity name.
Sessions older than 42 days are ignored.

## Cardio: the rules, in the order they are checked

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

- **How it felt decides the weight.** Setting loads by how a set felt works about as well as fixed percentages
  (Hickmott LM et al., *Sports Med Open* 2022;8:9, https://link.springer.com/article/10.1186/s40798-021-00404-9).
- **Reps, then weight.** Adding reps and adding load were compared over 8 weeks and both worked
  (Plotkin D et al., *PeerJ* 2022;10:e14142, https://peerj.com/articles/14142).
- **Lumen's own choices**, not from a study: 85% of the 8-rep best, 8 to 12 reps, the step sizes, the ease-backs, two sets
  at first. `test/gymplan.test.js` runs them on a thousand made-up lifters.

## Limits

- It looks at one exercise at a time. It knows nothing about your whole program, weekly volume per
  muscle group or deloads.
- Effort ratings are subjective; the suggestion is only as good as them.
- Volume (sets × reps × load) is only added up within the same counting convention and is shown as
  data, never used to push you.
- Every number can be changed during the workout, and edited afterwards.
