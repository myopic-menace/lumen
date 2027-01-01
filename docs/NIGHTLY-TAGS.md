# Nightly tags, nights away and an estimated past (0.109)

A tag set to **Recurring** is assumed yes on every day without an answer. Nothing is written to the log. An explicit
answer always wins, and one tap on Skip in the tag screen answers no for that night.

## Rules (`S.tagRules`)

`{ name, mode, from }`, and for a recurring tag also:

| Field | Meaning |
| --- | --- |
| `home` | Not on nights slept away from home |
| `min`, `note` | Usual length, and words after it ("before bed") |
| `off` | Single days it did not happen |
| `to` | The last day the rule covers |
| `est` | The dates are the person's estimate. Shown as "estimated" |

`LS.tagRules(S, day)` answers for one night. On a night away or an off day a recurring rule comes back with mode
`occasional` (assumed no) and `out` = `away` or `off`, so comparisons, the evening review and the tag screen agree.
`LS.tagRules(S, day, true)` returns the preference as it was set, for the screen that edits it.

Setting one up: Log, three dots, Recurring tags, Add a tag. Each change starts today (`rtSet`), leaves earlier nights as
they were, and has Undo. Skip tonight writes "no" for that one night.

## Nights away (`S.nightsAway`)

`[{ from, to }]`, the first and last **night** slept away. A night belongs to the day it starts on.
`LS.awayNight(S, day)` also counts the dates in Settings, Away. When those run through the day home after a planned
stay, that last day is not a night away. Away also turns on by itself
from the first day of a planned stay through the day home (`LS.awayOn`, `LS.stayOn`): away usuals, quiet reminders. "I'm
back home" ends a stay early (`LS.endStay`).

## Import file

Part of the `"lumenImport": 1` file (`ingredients.js`). Opened from Log, Supplements & meds, Import from a file, or with any Import button:

```json
{ "lumenImport": 1,
  "nightsAway": [{ "from": "2030-02-08", "to": "2030-02-09" }],
  "tags": [{ "name": "Fan on", "same": ["Bedroom fan"], "from": "2030-03-01", "home": true, "min": 20, "note": "before bed",
             "past": { "from": "2030-02-01", "off": ["2030-02-24"] } }] }
```

- `same` lists other names for the tag. If one of them is already logged or set up, that tag is used.
- `"nightly": false` shows the nightly row as left out, so only the past is added unless the person taps it.
- The past becomes its own `est` rule. It ends the day before the first rule the tag already had.
- A preference already chosen is kept. A recurring one only gains what it lacks.
- Every row can be left out, and the start of a past can be changed, before anything is saved.
