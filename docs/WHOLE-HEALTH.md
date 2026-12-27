# Whole health

Twelve areas on one wheel, opened from the top of Trends. `assets/web/js/whole.js` rates them (no DOM, tested in `test/whole.test.js`); the "whole health" block in `app.js` gathers the readings, words the next step and draws. Its ratings never change the Longevity score, and there is no overall number.

## Rules

- **Accurate or silent.** Each area has a minimum of readings. Under it the area says "Not enough readings" and what it needs. A day nobody logged is unknown, never a miss.
- **The weakest part decides.** Eight hours of sleep does not hide a bedtime that moves by two hours.
- Points run from 0 to 100 inside the file only: under 33.3 is Needs work, from 66.7 is Good.
- **Better or worse** compares with the same rating four weeks earlier. It is shown only when both exist and differ by 12 points or more (8 for weight). Blood work uses the roadmap's rule for a real change between two tests, and only for a result from the last four weeks.
- **The health watch wins.** A pattern worth a doctor's visit (docs/HEALTH-WATCH.md) makes its area Needs work, also after "Got it". A single reading that should be repeated does not.

## What each area is rated on

| Area | Needs | Good from | Needs work from | Source |
|---|---|---|---|---|
| Sleep | 14 ring nights in 28 | 7 h, bedtime spread (SD) 40 min, 85% asleep in bed | 6 h, 80 min, 78% | AASM 2015 for hours; efficiency 85%, NSF 2017; spread is Lumen's guess, guided by Windred 2024 |
| Heart and fitness | a VO₂ max test within a year or a timed mile within 90 days, age, sex | 75th percentile, lowest pulse asleep 58 | 25th, 70 | FRIEND tables (docs/LONGEVITY-ROADMAP.md); pulse cut-offs are Lumen's guess |
| Daily movement | 14 days with steps, today left out | 8,000 steps and 150 active minutes | 4,000 and 60 | Paluch 2022 (steps count for a quarter more from 60); WHO 2020, hard minutes count twice |
| Strength | strength logged in 90 days, two weeks of workouts | 40 min and about 2 days a week | 15 min, under 1 day | WHO 2020; Momma 2022 |
| Blood pressure | 3 days in 30, both numbers | under 120/80 | 130 or 80 | AHA/ACC 2025, on a week's average |
| Blood work | a cholesterol and a sugar result within a year | everything fine | anything for the doctor | longlabs.js |
| Food | 7 fully logged days in 28 | 90% of protein and fiber | 60% | own targets, else 1.2 g/kg protein and the fiber Daily Value; sodium over 2,300 mg or saturated fat over 20 g holds it at Getting there. The percentages are Lumen's guess |
| Weight | 2 weigh-ins in 28 days, waist in 90 days, height | waist under half of height | 0.6 | NICE 2022. A BMI under 18.5 is never Good |
| Mood and stress | 10 days in 28 | average 3.4 of 5, 15% low days | 2.5, 40% | Lumen's guess |
| Digestion | 7 days with a type in 28 | types 3 to 5 on 75% of days | 40% | Bristol scale; the shares are Lumen's guess |
| Teeth | 7 days in 28 with morning and night answered | brushing 1.7 times a day, floss 4 days a week | under once a day | ADA for brushing twice; the shares are Lumen's guess. Skincare is shown, not rated |
| Checkups | a checkup, dental visit or dated visit on file | nothing overdue, dentist within a year, checkup within two | anything past its date | Lumen's guess |

## One next step

In this order: an open health watch card, an overdue visit, rest while unwell or hurt, the roadmap's own step (word for word) when sleep, fitness, movement or strength needs work, another area that needs work, the easiest missing reading while fewer than six areas are known, the roadmap's step, the next missing reading, keep going. No medicine, dose or supplement is ever suggested.

## Sunday

Today's roadmap row becomes "Your week" and opens this page, which then starts with what changed and carries the roadmap's look-back. One notification at 10 AM (`sun:<day>`, `weekReminders`), with words that say nothing about anyone's health, and none if the page was already read that day. `S.wholeWeek = false` turns it off.
