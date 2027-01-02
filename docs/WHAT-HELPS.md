# What helps, under each part of a score

A part of Readiness, Sleep or Movement that lost points gets one short line saying what to do about it, on the Points sheet, the
Points cards and the score sheet on Today. `helps.js` picks the words and has no layout in it, so any page can draw them;
`helpHtml` in app.js is today's drawing.

## Where a line comes from, in this order

Folded, a line is a symbol for the idea, a few words, and a symbol for what it rests on (spoken as its word). Opened, that word
is written out.

| Symbol and word | Means |
|---|---|
| Check: Worked for you | Their own three-week test (`tryout.js`) said it helps |
| Ring: From your nights | A pattern that repeated on their own days (`patternItems`), an early last meal against a later one (`lookBack`), or their best bedtime. At least 1 bpm, 2 ms of HRV or 1% of efficiency. A hint, not proof |
| Book: Studied | A study in people. Opened, it says "not sure yet for you" |
| Question mark: Best guess | Sensible, without a study that fits |

An idea is left out when their own test found nothing or made it worse, when they already do it (last food 3 hours before bed,
breathing most evenings), or when nothing shows they do the opposite (alcohol, late workouts and late coffee come up only when
logged). While unwell, rest comes first. During the sleep program nothing else sets a bedtime. With no bedtime known there are no
clock times and no reminders. The two HRV parts share one line, and no line is said twice on a page.

The bell with a time sets one reminder for tonight. "3-week test" starts the roadmap's own experiment.

A symbol always means the same idea: bowl for the last meal, glass for alcohol, weights for workouts, moon for bedtime, wind for
breathing, thermometer for the bedroom, runner for cardio, cup for caffeine, phone, eye for lying awake, bed for rest, pill for a
medicine, cross for a doctor. Doctor lines stay in full words.

## Heart rate asleep, what it is

The average of every 5-minute reading from getting into bed until getting up. It is not the hour before bed. When the slowest
moment comes in the last 40% of most nights, the page says so, because late meals, drinks and hard evening workouts do that.

## When a doctor comes first

| Reading | Line |
|---|---|
| Heart rate asleep averages 100 or more on 2 of the last 3 nights | Call today |
| It averages 90 or more over the week, or runs 10 above their usual on 4 nights | Tell your doctor this week |
| 25 breaths a minute (29 from age 60) on 2 of the last 3 nights, or 4 above usual on all 3 | Call today |
| Skin 1 °C above usual three nights in a row | Take your temperature |

Over 100 asleep is outside the normal range (Cleveland Clinic), and 12 to 20 breaths is usual, 28 past 60 (Sleep Foundation).
The other limits are Lumen's own careful judgment. A medicine or supplement on the list that can raise heart rate (GoodRx's list)
is named with "ask your doctor", never with advice to change it. The GLP-1 log is not named.

## Sources

| Idea | Source | What was read |
|---|---|---|
| Last meal 3 hours before bed | Grimaldi et al., 2026, 39 adults | University's report |
| Alcohol: +1.4, +4.0 and +8.7 bpm in the first 3 hours | Pietilä et al., 2018, 4,098 adults | Paper |
| Hard workouts 4 hours before sleep | Leota et al., 2025, 4 million nights | Abstract |
| Steady bedtime: +0.6 bpm when 30 to 60 minutes late | Faust et al., 2020, 557 people | Paper |
| Bedroom under 24 °C, adults over 65 | BMC Medicine, 2025 | University's report |
| Caffeine 9 hours before bed | Gardiner et al., 2023 | Abstract |
| Get up when wide awake | AASM guideline, 2021 (low certainty) | Paper |
| Regular training, about 3 bpm | Reimers et al., 2018 | See RESEARCH-CHECK.md |
| Phone away, slow breathing | He 2020, Laborde 2019 | See `tryout.js` |

## One voice (0.163)

Every page that says what to do asks the same few functions, so none of them contradicts another (`test/advice.smoke.js`):

- **Hard minutes**: `hardOpen()`. Nothing suggests a harder session before the roadmap opens that step, nor while unwell or while
  something holds it. Until then the line is "Build easy minutes first".
- **Unwell**: `unwell(d)`, by what was logged or by the ring's signs. Today, the roadmap, the gym, Health and What would help all
  say rest. "I feel fine" wins over the ring that day, and the day is then a small one. So is a day without a night after such a day.
- **Late**: `roadLate()`. Once training no longer fits before bed, the roadmap says when to be in bed instead.
- **Clock times in the log** are read with `clockOf()`. `BD.clockMin` is for nights only: it puts a 9 AM workout after midnight.
- **Short nights**: when the ceiling they put on Readiness cost more than any part, the advice is sleep.
- **Bedroom under 75 °F**: for the heart only from age 60, as studied, and never while unwell.
- **The heart rate that climbs** is read in whole weeks, so its numbers stay the same from Monday to Sunday.
- **Whole health** repeats what tops the roadmap. **Last week** counts cardio as Targets does (`aeroMin`), and "First logged" is the
  first time in the whole log, which says nothing about when someone began taking it.
- **Points** are only promised where the step earns them: the session the card names, or the bedtime. A studied idea for the heart,
  temperature or breathing says which score it is for, without a number.
- **After an illness** the unwell days are left out of Readiness's advice (`wellWeek()`), and its sheet says those points come back
  by themselves. A rise that has been back to usual for two nights no longer sends anyone to a doctor.
- **Reminders**: one names the day it rings, a kept walk is not asked for while unwell, and the wind-down nudge never offers a
  bedtime that has gone by.
- **A smaller week** (busy, away or after an illness) never calls a target "Behind", and the gym page offers ten minutes anywhere
  instead of calling the day free.
- **Last week and By month** call a difference a change only when it clears one and a half standard errors of the days behind it.
  Less is "a usual swing" and never leads the page. Counts a week (workouts, minutes, drinks) are said as they are.
- **After an illness or a trip** Today gives the roadmap's own reason, never how many minutes are still missing.
- **A timed run** waits while `testHeld()`: three days of blood pressure or a doctor's word come first. Fitness says so too.
- **One thing for today**: when the roadmap has today for something else, the cardio and strength tips offer no reminder for today.
- **Blood pressure and blood work** are named for what they are. Home blood pressure alone is never called blood work.
- **New in your log** (Last week) means the first time ever, and a name that also came up most is said once.
- **The morning summary and the Next widget** name the session Today names (`roadStepNow()`), and the summary says "Rest today" on
  a day that looks ill. A food is only offered for breakfast when it is mostly had in the morning (`morningFood()`).
