# 0.133.4

Fixes and speed from an audit of the whole app.

**Workout heart rate**
- Only heart rate from while the workout was running counts. Readings taken during a pause, or after End while the finish screen was open, used to count too. A run saved a few minutes late showed a lower average, extra easy minutes and fewer calories.
- A saved workout shows its real average and highest heart rate. It used to show "about" a number that could be 3 beats too high.
- The zone range under the big number matches the zone shown. For some max heart rates it was one beat off.
- When a zone starts inside a 5-beat band, that band's minutes are shared between the two zones instead of all going to one.
- A workout after midnight shows its zone minutes on the same day as the workout.

**To-dos**
- A monthly or yearly to-do due on the 29th, 30th or 31st goes back to that day after a shorter month. It used to stay on the 28th from February on.

**Speed**
- Saving after each tap does less than half the work it did.
- Today redraws about a quarter faster after a change, and Trends opens about 15% faster.
- Explore opens up to three times faster when there are no daytime stress readings to go on.
- Reading the ring's full two weeks again is about an eighth faster.
- Each of these was held against the old code on made-up histories and gives the same numbers. The timings come from a year and a half of made-up data on a computer, so a phone's own will differ.

Workouts already saved keep their readings. They are read with the new zone split, so a few minutes may move between two neighbouring zones, and the cardio minutes built on them with it. Heart rate counted during a pause in an older workout can't be taken back out.
