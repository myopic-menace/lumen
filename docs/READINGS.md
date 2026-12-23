# Where each reading comes from

How the ring's raw events become the numbers on screen, and how sure Lumen is of each. Code: `ring.js`, `daytime.js`, `burn.js`.

| Reading | Worked out from | Certainty |
| --- | --- | --- |
| Heart rate asleep, resting | Ring's 5-minute heart blocks (0x5d). Resting is the lowest one | Measured |
| HRV | Average of the same blocks' RMSSD | Measured |
| Skin temperature | Sleep series (0x75): 7-sample median, warmest point of each steady 15 minutes, second warmest of those | Measured |
| Temperature change | Against up to 14 earlier nights read the same way (`tempHow`), 3 at least | Measured |
| Breathing | Middle of the ring's sleep samples (0x6a) | Good for trends |
| Blood oxygen | Ring's own percent (0x6f), else its light ratio (0x8b, `spo2Est`) | Estimate with the ratio |
| Oxygen dips | 3 points under the 2 minutes before, 10 seconds long, inside unbroken readings, per hour of readings | Rough |
| Time asleep without stages | Heart blocks minus moving minutes, else stillness | Estimate, shown as "About" |
| Sleep stages | The ring sends none to Lumen; its maker works them out in its own app | Left blank |
| Active calories | Ring MET a minute, (MET - 1) x weight, from 1.5 MET; plus logged workouts it missed | Estimate |
| Steps, distance walked in a day | Phone or another app; the ring sends no step count | From that app |

**Time.** An event with several readings carries the time of its last one; the rest are counted back (5 minutes for heart, 30 seconds for temperature, 1 second for oxygen). The ring's own clock events date everything. The phone's anchor is used only where the ring's differ from it by over an hour or are missing. After a flat battery, readings follow the anchor on their side of the restart; between several restarts they are left out.

**Workout calories.** Typed calories first, then trusted heart rate (share of heart rate reserve times VO2 max), then the 2024 Compendium of Physical Activities by kind and effort. The ring's own calories for those minutes are taken off. The ring's figure stays in `activeCalRing`, the added part in `activeCalLogged`.

**Broken nights.** Parts of sleep with a spell awake between them are one night: up to 3 hours awake, or 5 when sleep came back before 6 AM. Time asleep is the parts added up, and the spell awake is listed. An extra part counts only when it starts between 9 PM and 9 AM, lasts half an hour (an hour before the main part) and the ring's own sleep readings fill at least half of it. Under 3 hours in all is not a night.

**Past nights.** `S.ringRead` holds the version whose rules last read the whole file. When `RING_READ` in `app.js` is newer, one sync reads everything still on the phone (two weeks) and corrects the nights only.
