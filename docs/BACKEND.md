# Lumen back end: data model, storage and export

Status: 0.4.0 (Dec 2026). This is the plan for Lumen as one app for quantified-self data
(ring, food, supplements, body, habits, to-dos, mood, journal), and what of it is built.

## Shape of the app

Lumen stays a WebView app served from `assets/web`, with a thin Java layer for what the page
can't do (Bluetooth, files, network). All data logic is plain JS with no DOM, so Node tests cover it:

| File | Job |
|------|-----|
| `js/parse.js` | Reads the ring maker's data export (CSV/JSON) into one record per day |
| `js/ring.js` | Turns raw ring events (Bluetooth sync) into nights and activity |
| `js/score.js` | Sleep, readiness and activity scores from published research |
| `js/store.js` | Everything logged by hand, merge, export files |
| `js/habits.js` | Habit schedules and streaks, repeating to-dos, reminders, widget rows |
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
  items:   { habit: [], todo: [], supplement: [], food: [] },   // set up once, tick off or pick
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
| habit | item (habit id), name, value: one per habit per day |
| todo | item (to-do id), name: written when a to-do is finished |

The field list per type lives in `LumenStore.TYPES`; the Log screen's forms are built from it, so a
new type is one entry there plus its export columns.

**Deleting** never removes an entry outright: it keeps `id, type, at, day, del: true, mod`. That
lets two copies (the phone and a restored backup, later a second device) merge entry by entry,
newest `mod` wins, without bringing deleted things back. Tombstones older than 90 days can be purged.

**Habits and to-dos (0.4.0, `js/habits.js`).** Lumen replaces the separate Habits app.

- Habits (`items.habit`): kind `check` (tap, `perDay` taps a day), `amount` (goal, unit, step per
  tap) or `timer` (minutes); schedule `daily`, `days` (weekday mask, bit 0 = Monday), `perWeek`
  (n days a week) or `weekTotal` (goal summed over the week); `avoid` habits with a slip `limit`;
  time of day, reminder times, skipped days, `essential` (still counts on gentle days), archive.
  Each day's value is one `habit` log entry. Streaks count days, or weeks for weekly habits, and pass
  over skipped days, days off (`plan.away`), gentle days (`plan.lowDays`) and blank days. A blank day is
  unknown: it adds nothing, breaks nothing and stays out of percentages. Only a "no" (`noes`, a list of
  days; from the evening review or **Didn't do it**) breaks a streak, or a miss Lumen checked itself
  (`auto`), or a slip on an `avoid` habit. A short week breaks a weekly streak only once its noes rule the
  goal out. The day starts at `plan.dayStart` (3 AM by default).
- To-dos (`items.todo`): due date and time, reminder, lists (`items.list`, `tasks` or shopping-style
  `checklist`), flags, steps, snooze, and repeats: every N days/weeks/months/years (from the due date
  or from completion), on weekdays, on days of the month (0 = last day), each quarter, each year.
  Side quests have no due date and can be done any number of times. Each finish is a `todo` log entry.
- The old Habits app import (0.4 to 0.58) is gone since 0.59: everything came over long ago. What it
  brought in stays as ordinary Lumen habits, to-dos and log entries (ids starting `hb-`, a habit's
  `fresh` day still sets where its streak starts), and an old `S.habitsApp` mirror still shows and exports.
- While the app is closed (`Phone.java`, `Widget.java`): after every change the app hands the phone
  the next 7 days of reminders (`reminders.json`) and the widget's rows for today and tomorrow
  (`widget.json`). Alarms are exact (`USE_EXACT_ALARM`) and set again after a reboot or time change;
  a habit already ticked on the widget doesn't nag. Taps on the widget or a reminder's Done button go
  into `actions.json`, and the app applies them with the same rules the next time it opens, so the
  habit and to-do logic lives only in JS.

## Storage

- One JSON file is enough for years of logging (about 150 bytes an entry; 15 entries a day for five
  years is about 4 MB). If it gets slow, split `log` into one file per month behind the same bridge.
- `allowBackup` stays off; Lumen's own backup file and the export folder are the backups.

## Getting the data out

The same set of files goes everywhere:

| File | What |
|------|------|
| `lumen-days.csv` / `.json` | One row per day: ring numbers, Lumen's scores, and the day's totals from the log (calories, macros, water, caffeine, last caffeine, alcohol, weight in kg and lb, waist, workout, mood, supplements, habits done, to-dos done) |
| `lumen-log.csv` | Every log entry, long format (date, time, type, name, value, unit, details) |
| `lumen-food.csv`, `lumen-supplements.csv`, `lumen-body.csv` | Per area, ready for a spreadsheet |
| `lumen-habits.csv`, `lumen-todos.csv`, `lumen-mood.csv` | Lumen's own and the Habits app's |
| `lumen-care.csv`, `lumen-labs.csv` | Care entries and lab results, as entered (docs/CARE.md) |
| `lumen-training.csv` | One row per strength set or cardio session, with the load convention (`load_counted`) so totals are never mixed |
| `lumen-journal.md` | One section per day: food, supplements, weight, mood, habits, notes. Reads well in Obsidian or pasted into an AI chat |
| `lumen-data.json` | Everything, in the backup format: Restore can read it |

1. **Folder on the phone (built).** Data tab, Choose a folder. With "Keep the folder up to date" on,
   Lumen rewrites the changed files a few seconds after each change and when the app goes to the
   background, with no picker. Files that didn't change are skipped.
2. **GitHub (built).** A private repository only, with a fine-grained token (Contents read and write
   on that repository). All files go in as **one commit** per push (Git data API), nothing is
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
