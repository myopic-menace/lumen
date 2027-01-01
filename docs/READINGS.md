# Where each reading comes from

How the ring's raw events become the numbers on screen, and how sure Lumen is of each. Code: `ring.js`, `daytime.js`, `burn.js`.

| Reading | Worked out from | Certainty |
| --- | --- | --- |
| Heart rate asleep, resting | Ring's 5-minute heart blocks (0x5d). Resting is the lowest one | Measured |
| HRV | Average of the same blocks' RMSSD, kept to a tenth (whole numbers up to 0.151) | Measured |
| Skin temperature | Sleep series (0x75): 7-sample median, warmest point of each steady 15 minutes, second warmest of those | Measured |
| Temperature change | Against up to 14 earlier nights of the last 45 days read the same way (`tempHow`), 3 at least. Nights over half a degree from their middle are left out, so a fever doesn't become the normal (`usualTemp`) | Measured |
| Heart rate at rest, awake | `hrStill`: the middle of each hour's still readings, then of the hours. 12 readings over 5 hours at least | Measured |
| Stressed, restorative time | Still 5-minute readings against the 14 days before. Stress is a heart rate above the usual for that hour, because it runs higher after noon on any day; rest is a low heart rate at any hour. Days from before this rule are counted again for display while their readings are kept (`stressed`). A day with under 3 hours of readings (`stressSeen`) is left out of averages and charts (`enough`) | Rough |
| Recovery index | Middle of the lowest 45 minutes of heart rate | Good for trends |
| Breathing | The rhythm the breath gives the heartbeat (0x60), middle of the night's clear 2-minute stretches (`breaths`). The ring's own sleep samples (0x6a) first, where there are any | Good for trends |
| Blood oxygen | Ring's own percent (0x6f), else its light ratio (0x8b, `spo2Est`) | Estimate with the ratio |
| Oxygen dips | 3 points under the 2 minutes before, 10 seconds long, inside unbroken readings, per hour of readings. Rises of the same size away from any dip show how unsteady the readings were, and that many come off. Ring nights from before that (`bdiHow`) are left out of averages and charts | Rough |
| Time asleep without stages | Heart blocks minus moving minutes, else stillness | Estimate, shown as "About" |
| Sleep stages | The ring sends none to Lumen; its maker works them out in its own app | Left blank |
| Steps by the ring | `stepsRing`: 10-second stretches with a clear walking rhythm in 0x7e and 0x7f, each counted at its own pace. The byte meanings are worked out, not published. Feeds no score; `steps` stays the phone's | Estimate, about a tenth off on days with the phone carried |
| Long-term stress | `longstress.js`, once a week: the middle of the last 31 days against the person's own 180 days before, for resting heart rate, HRV, heart rate at rest awake, stressed time, time awake at night and temperature. Ill days and another device's nights are left out. High needs two signals that agree. Feeds no score | Estimate |
| Body clock | `bodyclock.js`: mid-sleep on weekend nights of the last 90 days, less the sleep caught up then (MSFsc). Trips and ill nights are left out. Feeds no score | Estimate |
| Heart rate in a workout | A chest strap when one is chosen (`Strap.java`, standard 0x180D), else the ring. The ring takes over while the strap can't be found. While lifting only the strap is used, and its heart rate adds no zone minutes | Measured |
| Active calories | Ring MET a minute, (MET - 1) x weight, from 1.5 MET; plus logged workouts it missed | Estimate |
| Steps, distance walked in a day | Phone or another app; the ring's own are kept apart (`stepsRing`) | From that app. A day whose count is under 50 for each minute walked (ring or log, 10 minutes or more) is part of a day: shown as "at least", and left out of the score, the step goal and the week (`autowalk.js` `stepsShort`) |

**Time.** An event with several readings carries the time of its last one; the rest are counted back (5 minutes for heart, 30 seconds for temperature, 1 second for oxygen). The ring's own clock events date everything. The phone's anchor is used only where the ring's differ from it by over an hour or are missing. After a flat battery, readings follow the anchor on their side of the restart; between several restarts they are left out.

**Workout calories.** Typed calories first, then trusted heart rate (share of heart rate reserve times VO2 max), then the 2024 Compendium of Physical Activities by kind and effort. The ring's own calories for those minutes are taken off. The ring's figure stays in `activeCalRing`, the added part in `activeCalLogged`.

**Broken nights.** Parts of sleep with a spell awake between them are one night: up to 3 hours awake, or 5 when sleep came back before 6 AM. Time asleep is the parts added up, and the spell awake is listed. An extra part counts only when it starts between 9 PM and 9 AM, lasts half an hour (an hour before the main part) and the ring's own sleep readings fill at least half of it. Under 3 hours in all is not a night.

**Breathing rate (0.159).** The ring sends Lumen no sleep samples, so the rate comes from the beats: the heart speeds up breathing in and slows breathing out. Each 2 minutes gives a rate only when one rhythm between 9 and 30 a minute holds 30% of the signal. The night has a rate when at least 40 stretches and 40% of them are clear, half of them lie within 3 a minute, and both halves of the night agree within 1.5. Under 12.5 a minute it must be plain nearly all night, because slow swings of the heart look like slow breathing. Otherwise it is left blank. On 400 made-up nights with known rates, every rate given was within 1 a minute, and 100 nights with no breathing in the signal gave none. Not yet compared with a real night of known breathing. The re-read in 0.159 fills in the last two weeks. Until it has been compared it is marked `respHow: 'beats'`, shown as an estimate, and kept out of Readiness, signs of illness, doctor notes and Health Connect (`respRate` in `score.js`).

**Awake mornings (0.147.1).** When the last half hour or more of the ring's heart blocks runs 12 beats over the middle of the night and doesn't come back down, the night ends before it (`wakeEnd`). Only after 5 AM and 4 hours in, never with stages.

**A ring that stopped (0.147.1).** No reading from a finger (heart, warm skin, oxygen) for 2 hours from within 45 minutes of the last sleep, before 6 AM and under 6 hours in, with later readings there: `nightCut`. The night is at least that long, has no Sleep score, and doesn't limit Readiness. Its heart readings count.

**Naps (0.147.1).** 20 minutes at least. The ring writes sleep readings in shorter quiet spells too. A spell whose heart rate is no lower than that day's awake-and-still heart rate is no nap either (`awakeNaps`), because falling asleep slows the heart.

**A night still going.** Lumen opened at 3 AM, or the morning read while someone sleeps in, finds half a night. It is kept in `S.nightOpen` and not in the day, so it has no scores, until the night is over (`openNight` in `ring.js`). With Lumen closed, that is while the newest reading is itself sleep, until 11:40. Opened by hand, it is when the readings end over an hour before the usual wake-up, with under 7 hours asleep, sleep in the last 3 hours and under 10 minutes of moving about since. Sleep that began between 6 AM and 6 PM, or on shifts, waits while it is under 4 hours and went on into the last half hour. The next sync replaces it with the whole night; from 11:40 AM (4 hours later for sleep by day), or when someone says they are up, it counts as it is.

**Sleep from Health Connect.** One app's sessions follow the same rules for parts of a night (`joinSleep` in `hc.js`). A session under 3 hours that starts between 9 AM and 9 PM is a nap. One under an hour with no other sleep near it is a nap too. An early bedtime joins from 7 PM, when it lasted an hour and a half and the spell awake was 45 minutes at most; the ring follows that rule too. Halves with and without stages make one night, as an estimate. The ring maker's app comes first unless it saw under 60% of the longest night, else the app with the longest one.

**Time zones.** A reading keeps the clock of the zone it was taken in (`place.js`). The phone notes when its zone changes and `S.zones` keeps those moments, so a sync after a flight builds the days before it the same as before. Around a flight, two ring walks are compared by their real moments, not the clock on the wall. Days saved before 0.137 are left as they are.

**Workouts nobody ended.** Over 3 hours (10 for a hike), or an hour past its goal, Lumen asks when it ended before it can be saved. Heart rate, distance and pauses after that time are left out.

**The readings themselves.** Settings, Ring, More options, Ring readings saves two weeks of what the ring sent as one zip (`events.txt` and the raw archive, `RingLink.readings`). It holds no key and leaves the phone only by that tap. A night that reads wrong can be worked out again from it.

**Breathing at night, 30 days.** `SC.breathing`: the middle night's dips an hour over 30 nights from one source, 10 nights at least. Few is under 5, some under 15, many from there. Never a diagnosis.

**Past nights.** `S.ringRead` holds the version whose rules last read the whole file. When `RING_READ` in `app.js` is newer, one sync reads everything still on the phone (two weeks) and corrects the nights and naps only. What it replaces is kept in `S.ringOld` (`keepOld`), and Settings > Ring > More options > Corrected nights swaps the two (`swapOld`).
