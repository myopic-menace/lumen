# Health watch

`js/watch.js` reads what was logged and says when a person should look at it, how soon, and what to do until then. It never
names a disease, never says what caused something, and never suggests starting, stopping or changing a medicine.

One card at a time on Today (`safetyCard()` in `app.js`), the most pressing first, shared with the statin prompt from
`safety.js`. It can go into the appointment notes with one tap.

- **now:** something from today or yesterday that should not wait. The card is open, and it is also said right after saving.
  "Got it" puts it away until something new is logged.
- **visit:** a pattern worth a visit. The card is closed. "Got it" puts it away for 30 days, then it returns if still true.

`S.safetyAck[id] = { key, day, level }` (the statin prompt keeps its older plain key).

## What it looks at

| | now | visit |
|---|---|---|
| Blood pressure | 180 or 120 | average of 130 or 80 over 3 days or more; under 90 or 60 with dizziness |
| Blood sugar | under 70, 300 or more | fasting 126 or A1c 6.5 through blood work |
| Temperature | 103 °F (39.4 °C) | |
| Oxygen | typed, under 92% (lower at altitude) | under the altitude flag on half of the last 14 nights, 5 at least |
| Symptoms | chest pain, stroke signs, coughing up blood, fainting, breathlessness | the same one on 8 days over 3 weeks |
| Toilet | blood again within a day, black stool | blood once, burning twice in 7 days, red urine twice in 30, watery for 3 days, a 4 week change |
| Mood | | low on 7 in 10 logged days across two weeks |
| Weight | | 5% down, unless a GLP-1 is logged |
| Blood work | | outside the lab's range, or the limits in `longlabs.js` when none was typed |

One high blood pressure reading asks for a week of readings instead of a visit.

## Where the limits come from

AHA/ACC 2025 (blood pressure), ADA Standards of Care 2026 (blood sugar), Mayo Clinic (fever, loose stools), AAFP 2021 (weight
loss), NIMH (two weeks of low mood), Dubois and Esculier 2020 (injuries). Lumen's own careful judgment: the oxygen limits, 300
for blood sugar, how many days make a symptom lasting, and the four week stool change.

## How training bends

A day with anything in the "now" column rests, whatever else is logged. Otherwise `bodyState()` gives each day one of: `ill` (an illness, a fever or a sick tag: rest), `rest` (the first 3 days of an injury or
pain), `care` (after that, the 2 days after the last injury entry, and the day after an illness: ten easy minutes, no lifting,
no hard minutes) or nothing. "Mark symptoms resolved" or "I feel fine" ends it.

## Checkups

`due()` lists dated visits from 30 days ahead until a newer record of the same kind is added. The row also names blood work on
file that is older than its usual interval in `care.js`.

Tests: `test/watch.test.js`, `test/watch.smoke.js`.
