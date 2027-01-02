# Lumen back end: data model, storage and export

Status: 0.4.0 (Dec 2026). This is the plan for Lumen as one app for quantified-self data
(ring, food, supplements, body, mood, journal), and what of it is built.

## Shape of the app

Lumen stays a WebView app served from `assets/web`, with a thin Java layer for what the page
can't do (Bluetooth, files, network). All data logic is plain JS with no DOM, so Node tests cover it:

| File | Job |
|------|-----|
| `js/parse.js` | Reads the ring maker's data export (CSV/JSON) into one record per day |
| `js/ring.js` | Turns raw ring events (Bluetooth sync) into nights and activity |
| `js/score.js` | Sleep, readiness and activity scores from published research |
| `js/store.js` | Everything logged by hand, merge, export files |
| `js/habits.js` | The Lumen day (it turns at 3 AM), away days, receipts for taps made outside the app |
| `js/past.js` | Habits and to-dos from before 0.146, as text to copy out |
| `js/progress.js` | Next-session suggestion for cardio, and the list of what was done lately (`docs/PROGRESSION.md`) |
| `js/gymplan.js` | Sets, reps and weight for the next strength session, from the log, how it felt and the fitness check (`docs/PROGRESSION.md`) |
| `js/insights.js` | A few transparent comparisons (late meals, caffeine, alcohol, sleep and mood) |
| `Phone.java`, `Widget.java` | Reminders and the home-screen widget while the app is closed |
| `js/ringwhy.js` | Why a ring sync failed, in plain words, and the button that helps. New `RingLink` messages need a line here (`test/ringwhy.test.js` checks) |
| `js/aishare.js`, `ShareFile.java` | Share with AI: one text file of everything, through the share sheet ([SHARE-WITH-AI.md](SHARE-WITH-AI.md)) |
| `js/app.js` | Screens, saving, and the calls to the Java bridge |
| `MainActivity.java` | Bridge: state file, imports, folder access (SAF), ring, GitHub |
| `GitHubExport.java` | Push to a private GitHub repository |

## Data model (state schema v2)

One state object, saved as `files/state.json` in the app's private storage (atomic write).

```
{
  v: 2,
  days:    { "2026-12-12": { total, deep, rem, hrv, hrLow, tempDev, resp, steps, activeCal, ... } },  // ring sync + the maker's data export
  log:     [ entry, ... ],                     // everything logged by hand
  items:   { supplement: [], food: [], skincare: [] },   // set up once, tick off or pick
  past:    { habit: [], todo: [], list: [] },   // from before 0.146, kept and never shown as tasks
  helpRem: [{ id, name, at }],  keepRem: { meal, walk },   // reminders set once, and kept from an experiment
  habitsApp: { file, readAt, habits, todos, done, moods, food } | null,  // read-only copy of the Habits backup
  units: "us" | "metric",  exportAuto: true,  ghAuto, ghLast,
  goals, imports, sample
}
```

**Log entries** share `id, type, at ("YYYY-MM-DDTHH:MM" local), day, mod (ms), src` and add the
fields of their type. Values are stored in metric and shown in US units when `units` is `us`.

| type | fields |
|------|--------|
| food | name, meal, qty, unit, kcal, protein, carbs, fat, fiber, sugar, sodium, barcode |
| supplement | name, dose, unit |
| water | ml |
| caffeine | mg, name |
| alcohol | drinks (standard drinks), name |
| weight | kg, fatPct |
| measure | site (waist, hips, chest, neck, upper arm, thigh, calf, other), cm, note |
| workout | name, min, kcal, effort (older, free-form) |
| strength | exercise, variant, mode (total, perHand, bodyweight), sets [{reps, kg, side}], effort 1–10, note |
| cardio | activity, min, km, effort 1–10, source (manual or device), note |
| mood | the check-in: score (how you feel) 1–5, energy, stress, sore 1–5, night (trouble falling or staying asleep, both, neither), soreAt (back, legs, arms, or none), issue (pain, illness, injury), tags (context), note |
| note | kind (note, gratitude, evening), text |
| metric | name, value, unit: any other number (blood pressure, glucose, ...) |
| habit | before 0.146: item (habit id), name, value: one per habit per day |
| todo | before 0.146: item (to-do id), name: written when a to-do was finished |

The field list per type lives in `LumenStore.TYPES`; the Log screen's forms are built from it, so a
new type is one entry there plus its export columns.

**Deleting** never removes an entry outright: it keeps `id, type, at, day, del: true, mod`. That
lets two copies (the phone and a restored backup, later a second device) merge entry by entry,
newest `mod` wins, without bringing deleted things back. Tombstones older than 90 days can be purged.

**Habits and to-dos (0.4.0 to 0.145) are gone since 0.146.** Lumen is about longevity, and a task list belongs in an app
made for one. Nothing was deleted: `LS.migrate` moves `items.habit`, `items.todo` and `items.list` into `S.past`, a restore
or merge of an older backup does the same, and every backup and CSV export still has them with their log entries. Today
offers once to copy them out (`S.pastSeen`), and Settings, Export and backup always does (`js/past.js`,
`test/past.test.js`). What a habit was good for, Lumen now suggests itself: morning light in the one next step
(docs/STRESS-AND-OUTSIDE.md).

**While the app is closed** (`Phone.java`, `Widget.java`): after every change the app hands the phone the next reminders
(`reminders.json`) and what the widget shows (`widget.json`). Alarms are exact (`USE_EXACT_ALARM`) and set again after a
reboot or time change. Taps on the widget or a reminder's button go into `actions.json`, and the app applies them with the
same rules the next time it opens.
The morning read starts from an exact alarm that hands over to an expedited job, because Android holds ordinary jobs back
while an unplugged phone lies still; the ordinary job stays five minutes behind as a spare. After a ring read in the
background the hidden page (`BgScore.java`, `__lumenBg`) saves waiting taps first, since the phone turns down new widgets
and reminders while one waits. What blocks any of this (notifications off, a muted channel, battery use set to Restricted,
copies that keep failing) comes from `bgStatus` and is one line on Today (`stopNote`). `tools/asleep` tries it on a sleeping phone.
Before bedtime an exact alarm reads the ring's charge (`RingPower.java`, `ACT_POWER`, `JOB_POWER`) and notifies once, "Charge your ring
before bed", only when the charge won't last the night; the switch is "Ring won't last the night" under Reminders and nudges. With the
Activity widget placed and Health Connect's background permission given, `JOB_STEPS` reads today's steps from time to time
(`HealthImport.readSteps`) and redraws the widget.

## Storage

- One JSON file is enough for years of logging (about 150 bytes an entry; 15 entries a day for five
  years is about 4 MB). If it gets slow, split `log` into one file per month behind the same bridge.
- `allowBackup` stays off; Lumen's own backup file and the export folder are the backups.

## Getting the data out

**One file, `lumen-data.json`, holds everything** (since 0.150). The folder, GitHub and Save backup all write it, and
Restore reads it. It is the backup format: `{ lumenBackup: 1, app, version, schema, at, state, daily }`. `state` is the
whole saved state, so nothing can be left out of it. `daily` is the day table with Lumen's scores, for reading outside
Lumen; Restore ignores it and works those numbers out again. Older versions restore the file too. What is not in it: the
ring's key and the food search keys, which only the encrypted backup holds.

**Keeping copies.** A file already in the folder is first copied to `<name>-before-<date>` (`Keep.java`) when the folder was
just chosen, or when the records here were deleted or replaced since the last write (`keepExport`). That covers the
sealed copy too. Restoring pauses automatic copies (`copiesPaused`); the next copy saved by hand turns them on again.
`test/backup-safe.smoke.js` and `test/backupsim` check all of it. Any change to the sealed file must still open the old ones.

Before 0.150 the folder also got the files below, each rewritten after every change. They are all worked out from the
state (`test/onefile.smoke.js` restores the one file on an empty phone and compares every one of them), so they are now
made only when asked for: Settings, Export and backup, Save spreadsheets, as one ZIP. Lumen never deletes the old ones.
Picking such a whole folder under Import restores the full file in it. A folder just chosen that already holds a
`lumen-data.json` gets a copy of it, `lumen-data-before-<date>.json`, before the file is replaced.

In the ZIP:


| File | What |
|------|------|
| `lumen-days.csv` | One row per day: ring numbers, Lumen's scores, and the day's totals from the log (calories, macros, water, caffeine, last caffeine, alcohol, weight in kg and lb, waist, workout, mood, supplements, and old habits and to-dos done) |
| `lumen-log.csv` | Every log entry, long format (date, time, type, name, value, unit, details) |
| `lumen-food.csv`, `lumen-supplements.csv`, `lumen-body.csv` | Per area, ready for a spreadsheet |
| `lumen-habits.csv`, `lumen-todos.csv`, `lumen-mood.csv` | Mood, and the habits and to-dos from before 0.146 |
| `lumen-care.csv`, `lumen-labs.csv` | Care entries and lab results, as entered (docs/CARE.md) |
| `lumen-training.csv` | One row per strength set or cardio session, with the load convention (`load_counted`) so totals are never mixed |
| `lumen-journal.md` | One section per day: food, supplements, weight, mood, notes. Reads well in Obsidian or pasted into an AI chat |

1. **Folder on the phone (built).** Data tab, Choose a folder. With "Keep the folder up to date" on,
   Lumen rewrites the file a few seconds after a change and when the app goes to the background, with no picker.
2. **GitHub (built).** A private repository only, with a fine-grained token (Contents read and write
   on that repository). The file goes in as **one commit** per push (Git data API), nothing is
   committed when nothing changed, and an empty repository falls back to file-by-file. "Push once
   a day" pushes on the first open of the day while internet is on.
3. **Cloud drives (next).** The folder picker already lists any storage app that offers folders to
   other apps, so a folder synced by Syncthing or the Nextcloud app works today. Direct uploads
   (WebDAV first, since Nextcloud and many others speak it; then Google Drive or Dropbox) can reuse
   the same file list and the same on/off internet switch as GitHub.

## Ring accuracy (where it stands)

Ring sync reads the ring's own sleep stages, HRV and heart rate every 5 minutes, skin temperature,
breathing rate and MET activity. Lumen works out the scores itself. Still to do:

- A comparison view: Lumen's scores next to the ring app's own scores for the days in a data export, so the
  scoring can be tuned to match where it differs.
- Steps (the ring doesn't send a step count; it needs a step model from the motion data).
- Daytime heart rate, SpO2 and naps, where the protocol exposes them.

## Logging rules from the product notes (0.5.0)

- **One tap repeats a food.** Saved foods keep their default serving, a favorite flag, use count and last
  use. Chips show favorites first, then the most recent. A tap logs the food at the time of the tap with
  a meal guessed from the hour; an Undo button stays up for six seconds. Time, serving and meal can be
  edited afterwards but are never required.
- **Imports are previewed and repeatable.** Import ids are deterministic, so the same file twice adds nothing.
- **A blank day is not a zero.** A day without a check-in, meals, alcohol or workouts is "not logged".
  Alcohol "none" is an explicit 0. Comparisons leave unlogged days out.
- **Comparisons** (Trends tab, `insights.js`): split at your own median, sleep counted to the night
  after the day (the wake date), meals before 04:00 count to the previous day. Each side needs at least
  7 days or the comparison is held back. Each one shows the period, group sizes and how many logged
  days had a result, and says it is a pattern to test, not a cause.
- **No double counting.** The day's workout minutes add workout and cardio entries once each. Cardio
  entries carry `source` (manual or device) so a later ring or watch import can be matched with a
  manual entry; that matching is not built yet. Strength volume is only summed within one load convention.

## Next steps

1. Barcode lookup for food (Open Food Facts, off until turned on, like GitHub) and saved meals.
2. Charts for weight, waist, calories and macros on the Trends tab; log items next to sleep and
   readiness on Today ("what shaped last night").
3. Match device-recorded and manual cardio so the same session is never counted twice; more comparisons.
4. WebDAV export.
5. Health Connect import/export (weight, nutrition, sleep), so other apps can share data.
