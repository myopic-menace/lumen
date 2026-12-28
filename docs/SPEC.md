# Lumen product spec

Draft 2 · December 12, 2026 · Private. Not medical advice.

## 1. What Lumen is

Lumen is a private health coach on the phone. It works with a smart ring directly, with no membership from the ring's maker. It tells you what to do next to get better, instead of only showing scores.

**Since 0.146 (December 28) habits, to-dos and chores are out:** the owner wants Lumen focused on longevity. What is said about them below is history.

**Goal:** Lumen fully replaces the ring maker's app. Everything is built directly into Lumen.

- **Coach, not scoreboard:** last night's sleep matters most. Through the day, Lumen says what to do next so you improve instead of standing still or slipping back.
- **Aim:** sleep, fitness, energy and focus together. It is a personal system aimed at real improvement, in the spirit of Blueprint, not general wellness.
- **Problem it solves:** decision fatigue and not knowing what to do next.
- **The owner's aim:** longevity and a very capable body, fit enough to run a marathon on a whim, with cardio back at its earlier best.
- **Movement from daily life:** much of the day's movement should come from chores and walks, not only workouts.
- **Who it's for:** built mainly for its owner, but anyone can use it. A partner, a sibling or a stranger runs a short setup quiz and gets their own plan.

## 2. What success looks like

1. **Still in use:** it's still in daily use a month, a year and ten years from now.
2. **Better than before:** health numbers, measured as many ways as possible, beat the period before. Month 7 beats month 6, and year 4 beats year 3.
3. **Your own baseline:** every comparison is against your own past, never against generic targets.

## 3. Principles

- **Private by default:** data stays on the phone. Internet is off until you turn it on.
- **One step at a time:** show the next step only. The full day's plan is one tap away.
- **No guilt pile:** a missed step gets one nudge, then quietly drops.
- **Quizzes are the main way to log:** short, tappable, a minute or two.
- **Explain the why:** every suggestion carries a short reason, such as "HRV is below your usual range."
- **Learn from you:** an override or a skipped step teaches Lumen.

## 4. The two gears

Each day runs in one of two gears.

| Gear | When | What it does |
|---|---|---|
| Focus | Good recovery, good sleep | Takes decisions away. It shows the next thing to do, in order, toward your goals. |
| Minimum viable day | Low readiness, poor sleep, high stress, or you say it's a bad day | Keeps only the floor, so you still end the day better than you started, even if only by 1%. |

**How the gear is picked**

- Lumen picks the gear each morning from ring data, compared with your own 30-day baseline: readiness, sleep score, HRV, resting heart rate, temperature and sleep debt.
- A one-tap override switches gear at any time.
- Each override is logged with that day's data. After about two weeks, Lumen adjusts its cut-off to match when you actually choose each gear.
- A stress spike during the day can suggest dropping to the minimum viable day. It suggests the switch and doesn't make it.

**The daily floor (minimum viable day)**

1. **Hygiene:** brush teeth and floss, morning and night.
2. **Movement:** a minimum dose for heart and metabolic health. For example, a 10-minute walk, or a step goal set at about half of your own average.
3. **Mental health:** a gentle breathing session. Prompts can trigger on stress spikes, since low days tend to come with stress and overwhelm.

Each person sets their own floor in the setup quiz. Floor items that are missed come back later in the day.

## 5. The next-step engine

**Inputs**

- **Goals:** your Protocol, or the goals from your setup quiz. For the owner, an optional add-on reads a goals file from a personal Protocol. For anyone else, the setup quiz writes the same file.
- **Ring data:** what fits today, from recovery, sleep, stress, temperature and activity so far.
- **Logs:** meals, caffeine, supplements, habits, chores and journal.
- **Time and calendar slots:** morning, workday, evening, and a wind-down time set from your bedtime window.

**Rules**

1. One next step at a time, with a short reason.
2. In Focus, steps come in priority order toward your goals. In the minimum viable day, only floor items appear.
3. **Missed step:** one nudge, then it drops with no penalty and no list. Floor items return later the same day.
4. Evening steps protect sleep: a caffeine cut-off, a last-meal time, screens down and a breathing session before the bedtime window.
5. A rest day is a plan too. Lumen can call for recovery instead of training.

**Delivery** (each one can be turned on or off)

- **Notification:** the next step, with Done and Skip buttons.
- **Wind-down nudge (asked for December 12):** a bedtime prompt each evening, timed from your own sleep data (when you usually fall asleep and how much sleep you need), so wind-down starts in time.
- **Home screen widget:** the next step and today's gear. Asked for on December 12: the widget shows the one "do this next" action, with a tap to do it.
- **In app:** the next step on Today, with the full plan one tap away.

## 6. Quizzes

Quick, tappable quizzes are the main way to log. Each takes about a minute, and any question can be skipped.

1. **Setup quiz (first run):**
   - Name, goals (sleep, fitness, energy, focus, other) and daily floor.
   - Wake time, bedtime goal and workdays.
   - Whether you have a ring.
   - Which delivery options to use.
   - An optional link to Protocol.
2. **Morning quiz:**
   - How did you sleep, from 1 to 5, set against the ring's score.
   - Three good things (gratitude).
   - Energy and mood.
   - Confirm or change today's gear.
3. **Evening quiz:**
   - Any food or drinks not logged, with quick picks from recent meals.
   - Who did you spend time with?
   - Habits or chores not logged.
   - Supplements or medications taken.
   - Anything that may affect sleep (alcohol, late screens, a late workout, stress).
   - A one-line note on the day.
4. **Quick check-ins:**
   - A two-question stress check when the ring shows a spike.
   - A post-workout feel check.

Quiz answers feed the correlations in section 7.

## 7. Health features

**From the ring (direct sync)**

- **Scores:** readiness, sleep and activity, calculated on the phone.
- **Sleep:**
  - Stages (hypnogram), overnight heart rate and HRV, and breathing rate.
  - Sleep debt and regularity.
  - A suggested bedtime window from recent nights.
- **Recovery and stress:**
  - Daytime stress and recovery, from heart rate and HRV.
  - Strain against recovery over the week.
- **Readiness breakdown:** what pulled readiness up or down.
- **Body temperature watch:** flags nights well above your usual range.
- **Cardio capacity:** a VO2 max estimate from heart rate during walks.

**Fitness baseline test**

You said you don't know your fitness baseline and want Lumen to find it, "so that we have a good baseline and we know where we're starting from."

- **What it is:** a short test that Lumen runs with you, step by step, then repeats about once a month to show progress.
- **Tests:**
  - Max push-ups in one set.
  - Plank hold, timed.
  - One-mile walk or run, timed.
  - A one-rep max on a few lifts, when equipment allows, estimated from a lighter set of a few reps rather than a true max attempt.
- **From the ring:** resting heart rate and cardio capacity round it out.
- **Result:** a baseline card, then a monthly "then and now" for each test. The next-step engine uses it to set training steps.

**Insights**

- **"What shaped last night":** links late meals, caffeine, alcohol, workouts and breathing sessions to that night's sleep.
- **Correlations:** after a few weeks, shows what moves your numbers, with how sure the link is.
- **Trends:**
  - 7, 30 and 90 days, plus a year.
  - HRV with a usual-range band.
  - Calories in against calories out.
  - A daily rhythm (chronotype) view.
- **Reports:**
  - A weekly report, plus month and year reports that compare each period with the one before.
  - This is the main measure of success.

## 8. Logging

- **Meals:**
  - Search like a food-diary app: your own foods first, then USDA FoodData Central and Open Food Facts. Calories, macros and micros fill in, and changing the amount scales them (built in 0.7, December 12).
  - Restaurant menus: USDA holds a set of older fast-food items (its Fast Foods group covers the big chains), and Open Food Facts and USDA Branded cover packaged foods and shakes. Current chain menus and newer branded foods come from FatSecret with the person's own free key (built in 0.55, December 16; Nutritionix was passed over because its free tier is about 200 calls a day). A personal USDA key can be added too.
  - Recent meals and barcode scanning.
  - Water and caffeine with time of day.
  - Look-ups send only the search words or barcode. Foods once logged stay on the phone and work offline.
- **Voice logging (asked for December 12):** say "two eggs and toast" and Lumen fills in the entries, with on-device speech recognition where the phone has it. You check the entries before they save.
- **One-tap repeats (asked for December 12):** meals you eat often come back as one tap, a whole meal at once and not only single foods.
- **Health Connect workouts and steps (asked for December 12):** workouts and steps that other apps write to Health Connect log themselves each day, so they don't need typing in.
- **Supplements and medications:** a list you set up yourself, with tap-to-mark. It keeps a record only and never suggests doses.
- **Habits and chores:** recurring habits with streaks, and chores with due dates.
- **Journal:** gratitude, the evening note, mood, and who you spent time with.
- **Breathing:**
  - Four patterns: slow breathing (5.5 breaths a minute), box, 4-7-8 and sigh.
  - Live heart rate and HRV from the ring during a session.
  - Session history, and how sessions relate to falling asleep.

## 9. Screens

From the mock-up (7 screens):

1. Today: gear, next step, scores and quick actions.
2. Sleep.
3. Recovery and stress.
4. Trends and insights.
5. Log: meals, supplements, habits and journal.
6. Breathe.
7. Scan food.

New screens:

8. **Plan:** the full day, one tap from the next step.
9. **Quiz:** the morning, evening and check-in flow.
10. **Setup:** the first-run quiz.
11. **Reports:** week, month and year against the period before. First comes a monthly look-back (asked for December 12): one simple screen with the month's trends against the month before.
12. **Settings:** delivery toggles, floor, goals, internet, exports, links and the ring. Asked for on December 12: fold the Data tab and anything set once or rarely changed into Settings, so the main views stay uncluttered, and for a simpler logging screen.

## 10. Data, privacy and export

- **On the phone:** all data stays on the phone, and secrets sit in Android Keystore.
- **Internet:** needed only for food look-ups and the GitHub export. Food look-ups are on since 0.7, at the owner's ask, and can be turned off. The GitHub export stays off until you turn it on.
- **Export:** to a folder you pick, or to a private GitHub repo. The journal stays out of exports unless you turn it on.
- **People:** one person per phone, for now (decided December 12).
- **Health advice:** none. Lumen states this on setup and in reports.

## 11. Decisions

**Decided**

1. **Setup:** a short first-run quiz for each person's goals and daily floor. A Protocol link is an optional add-on.
2. **Profiles:** one person per phone, for now.
3. **Quizzes:** the main way to log, with morning, evening and quick check-ins.
4. **Sharing:** data stays private to each phone. Opt-in partner sharing goes on the roadmap for later.
5. **Devices:** one ring only for now, with no phone-only mode. Support for other devices, such as Garmin, Whoop and Apple Watch, goes on the roadmap so Lumen isn't tied to one ring.
6. **Everything in Lumen:** habits, to-dos, chores, journal and breathing are built directly into Lumen, which replaces the Habits app. Lumen 0.4.0 already moved habits and to-dos in.
7. **Habits history:** a one-time import of the Habits backup, history included, already exists in Lumen (with a preview since 0.5.0). Whether to run it on your phone is pending your answer.

**Open, with recommendations**

1. **Protocol link format:** a goals file in the export folder, or in the private repo?
   - Recommendation: the folder. It works offline and keeps goals off the internet.

## 12. Build order

Already built (December 12): 0.3 the log, 0.4 habits and to-dos with reminders and a widget, and 0.5 one-tap food, a quick check-in, strength and cardio, and next-session suggestions.

1. **0.6:** quizzes and logging. The setup, morning and evening quizzes, barcode scanning, and breathing sessions.
2. **0.7:** food search (built December 12), then the logging redesign with Data and set-once things in Settings, then the widget's next action, voice logging, one-tap meal repeats and Health Connect workouts and steps, then the monthly look-back and the wind-down nudge (all asked for December 12). Built December 12: the logging redesign and Settings in 0.8.0; the rest in 0.9.0.
3. **Next:** the coach. Goals file, the two gears with override learning, the next-step engine with the daily floor, and the fitness baseline test.
4. **Then:** delivery. Next-step notifications with Done and Skip, and the next step on the widget.
5. **Then:** insights. Correlations, "what shaped last night", the bedtime window, and the week, month and year reports.
6. **1.0:** ready for others. Setup polish, and an export and restore that's been tested.
7. **Future maybe:** calendar-aware days that lighten the plan on busy days (December 12: not now).
8. **Later:** opt-in partner sharing (a daily summary, never raw data or the journal), and support for other devices such as Garmin, Whoop and Apple Watch.

Each release is signed and installed through Obtainium from the private repo. Nothing is published without the owner's yes.
