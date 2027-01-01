# Care (0.29)

Log > Care holds the routine care that does not belong on Today: oral-care sessions, quick eye care, skincare
routines, symptoms, lab results and a dated care history. One row on the Log screen opens it. Nothing in it is
shown on Today.

## Three rules

1. **A day with no entry is unknown.** No screen says "not done", "skipped" or "symptom-free" for a day nothing
   was logged, no entry is written for something that was not logged, and exports have no row for an empty day.
   The Care screen only ever says what was logged, or when a kind of entry was last logged.
2. **Kept as entered.** A lab value is stored as a number and, when the number alone would lose something
   ("5.40", "<0.3"), also as the text that was typed (`entered`). Units, reference ranges, sources and the date are
   stored as typed. Nothing is converted. Prescription values are text and are never interpreted.
3. **Like with like.** Two lab results are compared only when they are the same test in the same unit. A value
   written as a limit ("<0.3") is never subtracted from. The roadmap's lab ranges judge a result only when it is in
   the unit the range is written in; anything else is listed as "not compared".

Nothing here scores, diagnoses or recommends treatment.

## Entry types (store.js)

| Type | Fields | Notes |
| --- | --- | --- |
| `oral` | `steps` (brush, floss, waterfloss, mouthwash, tongue), `note` | One entry a session, however many steps. A new session starts from the last one's steps. |
| `eye` | `care` (drops, compress), `side` (both, left, right), `note` | One tap logs it at the current time. |
| `symptom` | `name`, `area` (eye, mouth, skin, general), `side`, `severity` 1 to 3, `note` | Only the name is needed. Eye symptoms (dryness, eye strain, blurry vision) are one tap from Vision care. Separate from the check-in's own "anything wrong" flag, which still pauses training progression. |
| `skin` | `routine` (morning, evening), `steps`, `skipped`, `note` | The routine lives in `S.care.skin.morning` / `.evening`. A session stores the steps done and the steps left out that time, so a later change to the routine does not rewrite the past. |
| `exam` | `kind` (eye exam, prescription, dental, checkup, vaccination, screening, other), `title`, `provider`, `rx`, `result`, `next`, `note` | A dated record. `at` is the date of the visit at 12:00. Shown under Care history, not in the daily log. `rx` = `{ right: { sph, cyl, axis, add }, left: {...}, pd }`, all text. |
| `metric` | adds `entered` | The existing "other number" entry is the lab result: name, value, unit, reference interval, source or conditions, target. |

The schema number did not change: a 0.28 state opens as it is, and a backup made by 0.29 holds the new entries and
the saved routines. An older version of the app refuses a backup that holds entry types it does not know, rather
than dropping them.

## Screens (app.js, `flow === 'care'`)

`care = { page, edit, direct, ... }`. Pages: `hub`, `oral`, `eye`, `skin`, `symptom`, `labs`, `exams`, `exam`.
Actions start with `fk`. Text boxes are read into `care` before every action (`careRead`), so tapping a chip
does not lose what was typed. An entry tapped in the Log list opens its page directly (`direct`) and returns to the
Log; one tapped inside Care returns to the page it was on.

Labs reuses the existing result form (`logForm` for `metric`), with the value as a text box so it can be kept as
written. `CR.labs` groups results by name, newest first; day ratings from the evening review and numbers imported
from the old Habits app are `metric` entries too and are left out.

## Exports

- `lumen-care.csv`: one row an entry (oral, eye, skin, symptom, exam), with the steps, what was left out, and
  the prescription as written.
- `lumen-labs.csv`: one row a result, with the stored number, the value as entered, the unit as entered, the
  reference interval and the source.
- `lumen-log.csv` and the full file, `lumen-data.json`, hold everything. Since 0.151 the spreadsheets are made only when
  asked for (docs/BACKEND.md).

## Trends and reminders (0.34.2)

Trends has a Care group: oral care sessions, eye care, skincare routines, symptoms logged and the strongest symptom
(1 mild to 3 strong). Each counts only days with an entry (`CR.dayStats`); a day without one is a gap, never 0.

Care > Reminders sets an optional time for the morning skincare routine, the evening routine and oral care
(`S.care.remind`, minutes after midnight). `CR.reminders` lists them for the next four weeks with the other
reminders; today's is left out once that routine is logged. A tap opens that routine's page.

## Not built yet

Photos, and vision or dental scores (none planned: a score
would turn a log into a judgment the data cannot support).

## Tests

`test/care.test.js` (rules), `test/care.smoke.js` (every screen through the real app.js: the past, midnight, a
state saved by 0.28, exports, backup and restore), and the Care steps in `test/visual-check.mjs` (real Chromium at
320 and 393 px). Not yet tried on a phone.
