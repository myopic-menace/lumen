# Share with AI (0.121.0)

Settings, More, Share with AI. Off until switched on (`S.aiShare`); the button lives on that page and nowhere else.

A tap reads the ring and Health Connect, then opens Android's share sheet with one text file. A ring that is out of reach,
or a read that takes over 90 seconds, does not block it: the file says how old the readings are. If the person has left the
page by the time the read ends, no sheet opens over what they are doing. The file waits behind the button.

## The file

`js/aishare.js` builds `lumen-health-YYYY-MM-DD.txt`. It has to make sense to a reader that has never seen Lumen:

1. How fresh it is, units, how days and nights are dated, and that a blank is unknown, never zero.
2. What each score and unusual number means.
3. Today, averages over 7, 30, 90 and 365 days, medications, plans.
4. What was summarized.
5. A row for every recent day, hourly heart rate, and the log.

An AI chat only holds so much, so the file stays under `BUDGET` characters. `LEVELS` runs from 90 days of log and 180 daily
rows down to 7 and 30, and the first that fits is used. Older days become weekly averages, then monthly after a year. Older
labs, measurements, doses, symptoms, workouts and notes are still listed one by one; older routine entries are counted by
month. If even the smallest level is too long, the oldest records are left out and the file says how many.

Habits and to-dos from before 0.146 are left out, and the file says so. A supplement says since when it was logged, and that
a day without an entry is not a missed dose. Things assumed every night and nights away take one line each.

A new kind of log entry (`LS.TYPES`) and a new number on a day show up without any change here.

## What never goes in

Food search keys, the GitHub token and the ring key live outside the saved state. The file is also built only from the parts
of the state named in `aishare.js`, never by copying it whole. Bathroom, cycle and sexual health logs are included, and the
page says so.

`ShareFile.java` keeps the file in Lumen's private cache, readable only by the app picked in the share sheet. Each share
replaces the last one. Copies over a day old are deleted when Lumen opens, and turning the switch off deletes it at once.
