A bug sweep across the whole app. No new screens; many things that could go wrong on a real day now do not.

**Fixed: could stop the app from opening**
- If the phone had counted steps for today but the ring had not synced yet, Lumen could open to a blank screen. Today now opens with what it has.

**Fixed: Today and Trends**
- Today always opens on today. Before, it opened on the newest day the ring had synced, so after a few days without a sync you were looking at an old date with no next step and no quick starts. The arrow still goes back to older days.
- Trends works from what you logged (habits, food, check-ins, workouts) even before the ring has synced once, and its range runs up to today.
- A new habit no longer counts as "missed" for the days before it existed, so the habits percentage and its trend are right.

**Fixed: logging**
- Leaving Lumen open past midnight no longer files the next morning's entries under yesterday.
- Entries made after midnight but before your day starts keep their place at the end of the day instead of noon.
- Coming back to Lumen in the middle of a form no longer clears what you typed or ticked.
- Opening a habit or to-do for editing, switching tabs and coming back no longer shows the old half-filled form.
- A quick-logged entry uses the local date, not the date in London.

**Fixed: reminders and the widget**
- A to-do with a time but no date is due today, so its reminder fires. New to-dos with a time remind by default.
- Reminder times can be typed as 8pm or 7:15 am as well as 20:00. Something that is not a time is refused with a message instead of being dropped without a word.
- A tap on the widget made while Lumen was saving in the background can no longer be lost.
- Tapping a reminder opens the Lumen you already have open instead of a second copy.

**Fixed: other**
- "Sample data" only swaps in made-up ring days. It no longer resets your setup answers, plan or settings.
- Form messages say what is wrong in plain words ("Check days a week (1 to 7)").
- Returning to Lumen now syncs the ring when it is due, and the daily GitHub push tries once an hour at most instead of on every return.

**Faster**
- With two years of habit history, ticking a habit took about a sixth of a second before the screen answered. It now takes about a hundredth. Trends opens about six times faster. Saving happens after the screen has drawn, and still completes before Lumen goes to the background.
