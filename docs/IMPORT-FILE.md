# The Lumen import file

One JSON file with `"lumenImport": 1` can hold any mix of the parts below. Open it from Log, Supplements & meds, Import from
a file, or with any Import button. A page shows every row first. It only adds what is missing, logs nothing, and has Undo.

```json
{ "lumenImport": 1,
  "supplements": [{ "name": "Example tablet", "form": "tablet", "serving": 1, "usual": 1, "when": ["morning"], "med": false,
                    "ingredients": [{ "name": "Example", "amount": 5, "unit": "mg" }] }],
  "skincare": [{ "name": "Example sunscreen", "brand": "Acme", "kind": "sunscreen", "spf": 30, "when": ["morning"], "addToRoutine": true }],
  "rotation": { "evening": [{ "name": "Clay night", "days": ["mon", "wed"], "steps": ["Example clay", "Cream"] },
                            { "name": "Plain night", "steps": ["Cream"] }] } }
```

- `usual` is how many are taken at a time. Left out, it is the serving size.
- `rotation`: a night with `days` is up on those weekdays. Nights without `days` take turns on the rest of the week.
- `habits`: left out since 0.146, and the preview says how many. Lumen no longer keeps habits.
- `tags` and `nightsAway`: see [NIGHTLY-TAGS.md](NIGHTLY-TAGS.md).
- `"add": false` on a supplement, skincare product or stay shows it as left out until the person taps it.
- A skincare product left out in the preview also loses its step (same name) in the rotation.
