# Lumen 0.52.0

A sweep for anything in the daily routine that could make Lumen feel worse than the Oura app: the morning, notifications, background reads and battery.

- **Last night no longer disappears after the morning summary.** When Lumen was still open in the background overnight and the morning summary read the ring, opening Lumen showed the older records without last night, and the next tap saved them over the summary's work, so the night could be lost. Lumen now reads the saved records again when you come back, if the summary saved since.
- **The morning summary isn't cut short.** The morning ring read set up tomorrow's read while it was still running, which made Android stop it before the summary was posted. The summary could come late or not at all. Tomorrow's read is now set up only once today's is done. Saving in the app also no longer stops a ring read that is running.
- **No more duplicate reminders.** With bundling on, a reminder due a few minutes later came early in the bundle, then came a second time at its own time if Lumen was opened in between. Each reminder now comes once.
- **Less battery when the ring is out of reach.** The heart-rate-at-rest check reads the ring every 30 minutes. When the ring is on its charger in another room, each try spent up to a minute searching over Bluetooth. After a miss it now waits an hour, then two hours, until the ring answers again.
- **Lost Health Connect access is said out loud.** If access is turned off after Lumen has been reading it, steps and workouts used to stop coming in without a word. Lumen now says so once a day, and Settings shows "Access turned off" instead of "Not allowed yet".
