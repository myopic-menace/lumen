# The Longevity roadmap (0.105)

One or two things to work on this week, picked for what would help a long, healthy life most from where someone is now.
It replaces the four-phase plan and the weekly focus. It never changes the score: `js/longevity.js` owns the formula.

## Files

| File | What it does |
|---|---|
| `js/longplan.js` | The rules: a weekly copy of the score, which steps, how big, what comes later, the range for half a year |
| `js/longpick.js` | Which step comes first and why, the one short check, a body sliding, and steps past exercise |
| `js/longfeed.js` | Turns nights, steps and training into Monday to Sunday weeks, and moves the saved plan on a week at a time |
| `js/longgoal.js` | Goals as results, and whether a result has moved |
| `js/longday.js` | Today's share, for a Push, Normal, minimum viable or rest day |
| `js/longlabs.js` | Blood work: what a result leans the plan toward, what goes to a doctor, whether a change is real |
| `js/fitness.js` | VO2 max from a timed run or a shuttle test, and the strength marks |
| `js/roadone.js` | The roadmap's first page and the dots on Today, as HTML from plain data |
| `js/longview.js` | More, a step's page, settings and the fitness check, the same way |
| `js/app.js` | Feeds them the person's own readings (`road`, `roadToday`, `roadModel`), keeps `S.longPlan`, answers `mroad*` taps |

`S.longPlan = { week, prev, now, slots, light, ask: { heart, signs }, seen }`. `now` is this week's plan, `prev` last week's.
Tests: `longpick.test.js`, `longfront.smoke.js`, `longplan.test.js` (thousands of made-up people), `longday.test.js`, `longroad.smoke.js` (every page and tap), `roadone.test.js` (the first page in every kind of week).

## The pages (Everett's picks, Jan 1 2027: "One thing", and calm)

- **First page** (`roadone.js`): one thing in large type with why in a line and one button, the goal it serves, the week as dots, and
  a short list: today's step when something else leads, tonight's bedtime, More. One screen, 90 words at most (tested).
- **What leads**: rest, when unwell. Then `front()` (a slide, a check, something past exercise), with today's step in a row below; in a
  tired, busy or lighter week, on a trip or easing back only a slide goes ahead. Then today's step from `roadNow()`.
- **Dots**: filled is done, outlined is planned, a dash is a spare day, faint is a day that passed. They are spoken as a sentence.
- **Sunday**: once today's step is done or it is evening, the look-back takes the top and asks for next week's size.
- **More** (`longview.js more()`): the score and where it goes, this week's steps, then one line per subject. One opens at a time. A step's
  page works the same way. Nothing that was on the old page was dropped.
- Today, Health, Whole health and the Movement sheet read the same step (`roadDay()`, `roadLead()`).
- New things go under More, not on the first page.

## Choosing steps (longpick.js)

Six steps: a steadier bedtime, more sleep, easy cardio, hard minutes, strength, daily steps. The order asks what each one is
worth for a long, healthy life from where this person is now, over the effort it takes. The score only settles near ties,
because points and health are not the same: with minutes at 10% of the score, ranking by points gave someone who
walks 4,000 steps a day strength and a bedtime, and no walking.

- **Worth** is the drop in the (log) risk of dying between an average week now and that week 12 weeks on, read from published
  curves: cardio minutes (Arem 2015), steps (Paluch 2022, Ding 2025), strength (Momma 2022), night-to-night spread (Windred
  2024), short sleep (Yin 2017), fitness (Lang 2024). Each is discounted for how much is likely cause; those discounts are
  judgment, and the tests shake them to see that the pick holds. It is never shown as a number.
- Cardio and steps are mostly the same walking, so the smaller one counts a third. They run together only when cardio is a habit
  (90 minutes) and nothing else is worth the place.
- Under 6 hours asleep, sleep counts double and hard minutes wait. Hard minutes count half before any strength work.
- A good push-up check means strength is there already, however it was built.
- What barely matters (under 1.2%) is no step at all, and is left out of what comes next.
- A step under way keeps its place unless another is worth twice as much. During illness or a comeback nothing new comes in.
- A step at its smallest size and still under half done 4 weeks running doesn't fit this life now: another way gets its place for 8
  weeks (`plan.rest`, `low` in the saved step).
- `say` is the reason in one line, with the person's own number.

## What goes on top (front(), Everett's picks, Jan 1 2027)

`roadFront()` in `app.js` gives one thing: `{ kind, k, step, why, act, id, btn, alts }`. The first three hold the top only until they
are done or put off (`S.longPlan.off`, `.taken`), so the day's step is never hidden for long.

1. **slide**: average heart rate asleep up 5 or more in two months, or 7 in four, inside one ring or app. It offers a line for the
   appointment notes, and hard minutes wait. Judgment, guided by Nauman 2011. Once the two newest weeks
   are back within 3 of where it began, it no longer counts as climbing.
2. **check**: one missing number, ordered by how often it turns something up, what that is worth and how long it takes. At most one a
   week, and a blood pressure begun is finished. None while unwell. A timed mile waits for blood pressure when the heart has sped up.
3. **extra**: past sleep and exercise. Stopping smoking (Cho 2024), wall sits for blood pressure of 130 over 80 up to 160 over 100
   (Edwards 2023), fewer drinks (Zhao 2023; over 35 a week it is a question for the doctor, since stopping fast can be unsafe), and
   vegetables for a waist of 55% of height or more (Jayedi 2020). No medicine or supplement is ever named.
4. **step**: the week's first step.

On made-up people followed for a year, this order came out ahead of ranking by points at 13, 26, 39 and 52 weeks. That uses the same
curves it picks by, so it shows the rules do what they mean to, not that they are right.

### Limits on the steps

- Hard minutes open after 4 weeks of 120 easy minutes and two safety questions. A yes to either means a doctor first.
- Tops, past which more adds no points: 300 easy minutes, 75 hard, 90 strength, 10,000 steps (8,000 from age 60), 7.5 hours.
- Illness pauses training, and a break is followed by smaller weeks that step back up (see When life gets in the way). Travel does not count as missed.

## When life gets in the way
`longlife.js` works out what kind of day it is from the log, the nights and the dates away, so nobody has to say so. The
first that fits wins: ill, away, busy, coming back, lost days. What was missed is never added to what comes next.

- **Two spare days a week** (Everett's pick, Jan 1 2027). `longday.split()` joins sessions so a week has five at most. Today is
  free when yesterday was not and both spare days are still there; the last one is kept for whatever comes up.
- **Lost days.** A day ill or away (planned ones too) makes the week smaller: one costs nothing, then a sixth each.
- **Ill.** Rest. After two days or more, short and easy for as many days as it lasted, a week at most.
- **Coming back** (`back()`, shares of the goal): one idle week 80%; one ill week 60, 80; two or three weeks off 50, 70; four or
  more 50, 70, 80, 90. A week back that goes as well as before skips a step. The goal itself is kept after one or two weeks.
  Hard minutes wait out the first week. The steps follow the 50/30/20/10 rule written for athletes (CSCCa and NSCA, 2019), and
  a goal can be kept because endurance holds for weeks on little (Spiering et al., 2021). The exact shares are a judgment.
- **Busy** (his pick). Two planned days gone by undone make the rest of the week short: two times 15 easy minutes and two times 10 of
  strength. "Back to full size" undoes it for the week. A quiet run longer than usual carries over until the first session.
- **Away** (his pick). A 15 minute walk, or 10 minutes in the room, always a bonus. A time zone two hours or more from
  home counts as away by itself: today by the phone's clock, so from the landing on and no longer once home, an earlier day by
  its night or its evening. Home is where most nights of the 8 weeks before were.
- **Set days.** Three weeks of training on the same two or three days, such as weekends, and the week is built from those.
- **Next week's size** (his pick), chosen on Sunday: easier is 80% for a week, same holds the goal, a bit more adds one safe
  step. Illness, a break and a week under 6 hours of sleep still win.
- **Not today** moves the day's session to the next free day, or lets it go. **Shorter** makes it ten minutes.
- `S.longPlan` keeps the taps: `full`, `size` ({ week, v }), and for one day `skip`, `short`, `room`. `roadModel()` hands the page `now`,
  `dots`, `spare`, `size`, `sizeOn` and `life`.
- `test/longlife.smoke.js` plays weeks of each kind through the real app.

## Goals that follow what really happened

A week is not met or missed; it has a share. (Everett, Dec 22 2026: "It shouldn't just be a binary.")

| Share of the goal | Next week |
|---|---|
| 110% or more | Grows more than usual, never twice running |
| 95% or more | Grows a little; after three growing weeks a training goal stays put for one |
| 85 to 95% | Stays, or grows by a small step when the trend is up or three close weeks passed in a row |
| 50 to 85% | One such week after good ones changes nothing. With a reason in the week itself (small days, soreness, short sleep) it also stays, once. Otherwise it moves toward the real three-week average |
| Under 50% | Moves further toward that average |

Growth is capped against the last four real weeks. Hard minutes move only along 8, 16, 24, 32, 48, 60, 75, after two full
weeks. A sleep goal is never eased below 6 hours. The month's goal (`goalIn`) comes from the same rules, so day, week and
month agree. Each step carries one line saying why its size changed. A plan first made after a Tuesday can be raised by that
part week but not lowered.

Inside the week, a missed day is spread over the days left, at most a quarter on top of a usual session. What still does not
fit is let go, and the page says what the week can come to.

## Goals are results (Everett, Jan 1 2027)

`longgoal.js` puts a number the body shows above each step: push-ups in one set, heart rate asleep (fitness once that is near
its best), hours asleep, or how steady bedtime is. A goal holds still until its day comes or a new week finds it reached
(`S.longPlan.aims`). `goals()` gives the page plain data: words, from, to, now, by, state, ways.

- **Ways:** strength at the gym, at home or as heavy work; fitness by easy cardio, hard minutes (still behind their gate) or steps.
  One tap changes it (`mroadway`, `S.longPlan.ways`), and nothing about the goal changes with it.
- **Results decide how much it asks** (`moved()`, `way()` and `settle()` in `longplan.js`). Strength that is good for the age, or holds
  above average, asks for nothing more than what keeps it. Push-ups that grow keep the minutes where they are. A result that has not moved in 8
  weeks of the same way gets another way, not more minutes. Strength under average stays a step however many minutes are in.
  Weeks of illness or travel, and the week after, never count toward the 8.
- With the gym plan on, a lifting day is a free choice once strength holds and the week has enough muscle work (`gymSpare`).
- Today, the Movement sheet and the roadmap name the same next step (`roadMove`).

## The kind of day

- **Push:** the day's session grows by up to half (20 minutes at most), or the earned hard session comes up with a few easy
  minutes after it. The week may hold a fifth past the plan, and three Push days. The reward is the work itself: the minutes
  score like any others, and a week that passes the next size moves up early. Picking Push alone adds nothing.
- **Minimum viable day:** ten minutes, and it counts.
- **Injury or pain:** three days of rest, then ten easy minutes that don't hurt, and two more days after the last entry
  ([Health watch](HEALTH-WATCH.md)). Only illness and those first days count as sick, so goals adapt to a long injury.
- **Rest day:** nothing asked. Rest, illness, low readings, sore legs and a hard day before it all come before Push.

## Blood work

Cholesterol and blood sugar count in the score (`risks.js`); the other results don't. A result leans the order of the steps by a quarter, can add one food or walking habit, and is
compared with the last result only past normal lab-to-lab wobble. Anything outside the lab's own range says to show a doctor;
with no range typed, the limits in `longlabs.js` apply, and the one for hemoglobin rises with the home altitude. Low hemoglobin also holds hard minutes back, and so do very high blood
pressure, fainting, chest pain or breathlessness logged in the last 14 days. Blood pressure counts as the average of a week.
Results over a year old stop steering. Never medicines, doses or supplements.

## Why this, why now (0.135)

`whynow.js` puts the reasons behind the next step into words. It decides nothing: `longday.js` and `gymplan.js` pick the
step, and this says what they looked at. Every reason comes from the person's own numbers, and where there is no reading it
says so. The usual time of day needs workouts on at least a few days of the same kind (Monday to Friday, or the weekend).

`longday.js` `order()` leaves a day off between lifting days (`liftedYesterday`), but only while every session of the week
still fits. When the week is short on days, lifting comes back to back rather than being lost.

## The outlook

Always a range beside "change nothing", never one number and never years of life. The low end is a body that answers slowly
and 6 weeks in 10 met; the high end a quick one and 19 in 20.

## Elsewhere in Lumen

Today shows one row and, at an hour that fits, the day's session as the one next step. `roadDaily` feeds the same goals to the
Movement sheet, Targets and tonight's bedtime, so no screen asks for something different. `walkTest()` in `app.js` is where the guided walk test plugs in.

## The evening (0.111)

`js/evening.js` counts tonight back from the bedtime in `bedNow()`: warm and dim the screen 3 hours before, grayscale an
hour before the phone goes away, breathe for 5 minutes, phone away 30 minutes before lights out. Someone who falls asleep
within 10 minutes gets 20, someone who takes over 20 (28-night median, 7 measured nights at least) or reports trouble
falling asleep 3 times in 14 mornings gets 45 and a 10 minute session. The file's header says which numbers come from
studies and which are judgments. Lumen only suggests; it never changes the phone.

- Today: `eveCard()`, one step at a time, from half an hour before the first step until an hour after lights out. It takes
  the place of the wind-down step there; the widget keeps that step.
- Tonight: every step in the plan, the two times to set in the phone, and the reminders. New reminders start off
  (`profile.wind.away`, `.warm`, `.grey`); the wind-down nudge follows the breathing time unless `profile.wind.own` is set.
- `S.evePhone = { warm, grey, day, set }` holds those two times still through small changes. `set` is what the person said
  the phone does by itself; while it matches, both steps and their reminders stay quiet.
- The two sleep steps on the roadmap name tonight's phone time.

## Experiments (0.111)

One card on the roadmap itself (`tryCard()` in `longview.js`, `tryNow()` and `tryAct()` in `app.js`, the arithmetic in
`js/tryout.js`), one idea at a time, kept in `S.tryout = { i, now: { id, start, a, bed, did }, past }`.

- Every idea is expected to help, and nobody is ever asked for a less healthy day to compare with. A change is done every
  day and 21 nights with it are compared with up to 28 nights before it. "Studied" or "Reasonable guess" is always shown.
- Nights away, with a symptom logged, or after alcohol are left out. A day without an answer is unknown, never a no.
- The verdict comes only at the end. It needs 2.4 standard errors, widened because neighbouring nights resemble each other,
  and a difference worth acting on. `test/tryout.test.js` measures how often it is wrong on made-up people.
- The last meal is also compared across days that already happened: early against late, split at the person's own middle,
  on days with a confirmed food log. An earlier meal is only offered to someone who usually eats within about 2 hours of bed.
- Never a supplement, medicine, dose or symptom. Off during the CBT-I program and with sample data.

Experiments begun before 0.105 run on under Your experiments, linked from the roadmap while there are any.
