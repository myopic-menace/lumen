# What helps, under each part of a score

A part of Readiness, Sleep or Movement that lost points gets one short line saying what to do about it, on the Points sheet, the
Points cards and the score sheet on Today. `helps.js` picks the words and has no layout in it, so any page can draw them;
`helpHtml` in app.js is today's drawing.

## Where a line comes from, in this order

| Tag | Means |
|---|---|
| Worked for you | Their own three-week test (`tryout.js`) said it helps |
| From your nights | A pattern that repeated on their own days (`patternItems`), an early last meal against a later one (`lookBack`), or their best bedtime. At least 1 bpm, 2 ms of HRV or 1% of efficiency. A hint, not proof |
| Studied | A study in people. It also says "Not sure yet if it works for you" |
| Best guess | Sensible, without a study that fits |

An idea is left out when their own test found nothing or made it worse, when they already do it (last food 3 hours before bed,
breathing most evenings), or when nothing shows they do the opposite (alcohol, late workouts and late coffee come up only when
logged). While unwell, rest comes first. During the sleep program nothing else sets a bedtime. With no bedtime known there are no
clock times and no reminders. The two HRV parts share one line, and no line is said twice on a page.

"Remind me tonight" is a to-do with a time. "Test it for 3 weeks" starts the roadmap's own experiment.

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
| Finish eating 3 hours before bed | Grimaldi et al., 2026, 39 adults | University's report |
| Alcohol: +1.4, +4.0 and +8.7 bpm in the first 3 hours | Pietilä et al., 2018, 4,098 adults | Paper |
| Hard workouts 4 hours before sleep | Leota et al., 2025, 4 million nights | Abstract |
| Steady bedtime: +0.6 bpm when 30 to 60 minutes late | Faust et al., 2020, 557 people | Paper |
| Bedroom under 24 °C, adults over 65 | BMC Medicine, 2025 | University's report |
| Caffeine 9 hours before bed | Gardiner et al., 2023 | Abstract |
| Get up when wide awake | AASM guideline, 2021 (low certainty) | Paper |
| Regular training, about 3 bpm | Reimers et al., 2018 | See RESEARCH-CHECK.md |
| Phone away, slow breathing | He 2020, Laborde 2019 | See `tryout.js` |
