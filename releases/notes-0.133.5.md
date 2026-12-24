# 0.133.5

Fixes from going through Lumen part by part: every file, every screen and everything it saves.

**Medications and supplements**
- Renaming one no longer makes today's dose look like it wasn't taken, or puts used doses back in the count on hand. This holds for renames from now on.
- Doses you skipped on purpose are no longer counted as taken in the appointment summary, or as "started" in the month and week look back.

**Readings**
- A workout the ring notices shows fewer calories when part of it was easy. The easy minutes used to count as hard ones.
- Daytime stress compares a day with the days before it. The day itself used to be part of its own normal.
- A night where only time in bed is known no longer counts as time asleep in the look back, the sleep forecast or your sleep need.
- The morning ring read reads again when the last sync is more than half an hour old, so a look at 5:45 and more sleep after it can't leave the summary with half a night.
- "One thing to look at" no longer counts today's unfinished steps as a low day.
- An after-meal, random or estimated average glucose no longer counts as your fasting glucose.

**Logging**
- Saying "flu shot", "root beer", "soft drink" or "non-alcoholic beer" no longer logs alcohol.
- Decaf and herbal tea no longer log caffeine, and coffee creamer or coffee cake no longer gets a caffeine guess.
- Caffeine after midnight counts as late caffeine.
- A recipe asks for an amount left blank instead of counting it as nothing.

**Goals and habits**
- Saving your goals on a push or minimum day keeps the goals you set. That day's larger or smaller numbers used to be saved as the goal.
- Saving another goal no longer turns the adaptive step goal off.
- A workout logged as "Workout" ticks a workout habit.

**Smaller**
- Body sizes show in inches in Trends with US units.
- An older export with several tags on one row brings in all of them.
- An import with sleep stages but no total gets its sleep efficiency.
- The gratitude brought back in the morning changes every day.

Days already saved stay as they are.
