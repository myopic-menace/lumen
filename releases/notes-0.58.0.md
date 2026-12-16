# Lumen 0.58.0

Your food keys in the encrypted backup, and a Movement score that doesn't start the day at zero.

- **USDA and FatSecret keys are saved in the encrypted backup.** They were never in any export before. Now the passphrase-protected backup (Settings, Data, Encrypted backup) carries them, and restoring it puts them back right away on a phone that has none. They are still never in the plain backup, the folder's plain files or the GitHub export.
- **Movement counts the last 24 hours.** Today's Movement score adds a fading share of yesterday's steps and active calories to today's so far: most of yesterday early in the morning, about half at noon, none by midnight. The score sheet shows how much came from yesterday. Trends and history still keep each day's own score.
- **A clearer note about going back to the Oura app.** Lumen's Hand the ring back reset is proven on Ring 4 but not yet on Ring 5, and ring setup now says so before you start.
