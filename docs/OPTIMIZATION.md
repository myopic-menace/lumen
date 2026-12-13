# Performance tracking in Lumen

**Settings → Goals and units** stores targets effective from the local calendar day. The initial sleep plan is eight hours. Steps and estimated activity retain existing defaults. These are editable planning values. Optional nutrition, training, energy and focus goals are blank until set. The sleep goal also sets the wind-down plan. Previously saved raw measurements remain intact. Historical scores are recalculated by the new algorithm, so exported scores from older versions may differ.

**Log → Health measurement** has presets for performance tests, lab values, blood pressure, focus and other measurements. Keep measurement conditions and units consistent. Use separate entries for blood pressure components. A lab reference and a personal goal are independent text fields. Measured and estimated VO₂ max are separate. Health records enter normal backups and any previously enabled folder or private GitHub exports. They never enter the app source repository automatically.

**Log → Last night** assigns routine tags to the preceding evening for the selected wake date. Home, Travel and Drill weekend can mark context. Unanswered routine tags remain unknown. Editing food reopens its day for confirmation. Confirm food in the Nutrition section to include complete nutrient totals in goal calculations. Logged intake and measured expenditure are different estimates.

**Trends → What moves your numbers** opens with the patterns that held up, one optional suggestion and the forecast (see [PATTERNS.md](PATTERNS.md)). The comparisons below them are exploratory and retrospective. The following 90-day analysis runs locally when opened.

1. Compare recorded event times, durations, intake and explicit yes/no answers against the following night's and next day's available outcomes. Food and movement timestamps before 04:00 belong to the prior evening. Calendar totals use calendar dates. Logged times can differ from actual activity times. A lone food timestamp cannot define an eating window.
2. Divide numeric factors at the personal median. Compare days above it with days at or below it. Match without replacement within 21 days in the same half of the review, weekend category, recorded travel context and outcome measurement source. Omit missing observations and days with reported symptoms. Identical binary histories appear together.
3. Require at least seven pairs per result. Show paired means, signed difference and spread. The repeat flag needs at least three pairs in each half, agreement in direction and a gap exceeding two nominal standard errors. This is an exploratory filter. Serial dependence, unrecorded differences, logging bias and multiple comparisons can produce misleading results. No finding triggers a behavior prompt, training increase, dose change or medical interpretation.

**Before bed** comparisons use local clock minutes from the last logged dinner, food, movement or caffeine to the recorded bedtime. Logs after midnight and before 4 a.m. count with the prior evening. The calculation skips missing or estimated bedtimes and entries at or after bed. It matches the bedtime source as well as the outcome source. Travel and clock changes can affect these intervals. A longer gap can also reflect a later bedtime.

**One recurring pattern** requires at least 14 matched pairs. Both averages are shown. Lumen checks whether a different routine’s timing shifted by at least 30 minutes in the same direction in at least 80% of the pairs, including missing observations in the denominator. For example, if movement also ran later on later dinner days, the highlight says so. This is a warning about overlapping routines, not an adjustment for all other factors.

**Trends → Optimization** puts selected priorities first, compares rolling 28-day periods and shows weekly coverage. Matched exercise comparisons require separate days, equal reported effort and the same distance or lifting setup. Relative load requires a same-day weight and uniform total external load. The morning energy check uses the first energy rating from the morning review, including legacy entries that paired sleep and energy. Later energy ratings still appear in the daily log. The check compares errors using the seven closest previous readiness scores against the earlier mean. It waits for at least 14 prior comparable observations and 14 subsequent evaluations. It does not fit a clinical prediction model.

## Measurement rules

- Sleep scoring uses duration, efficiency, latency and regularity. Wearable stage estimates are descriptive. A duration alone or an inferred bed window cannot earn a sleep score. Sleep below seven hours is capped at 69. The score is a product heuristic.
- Readiness requires sleep and an overnight cardiac baseline with seven prior comparable nights within 60 days. A known sample count below six is excluded. Overnight mean replaces the isolated minimum in scoring. Some legacy imports have unknown provenance. Older Health Connect records without method metadata are excluded from cardiac scoring. Reimporting cannot always recover previously lost detail.
- Activity scoring needs steps and active energy. Ring estimates with less than 16 hours of recorded activity are partial. A ring without step data can still show energy and coverage. A blank score is not zero.
- A later check-in leaves earlier fields intact. Explicit symptom resolution applies to that day. Changing a historical record changes subsequent comparisons.
- Restore previews counts, waits for a successful write and pauses automatic exports. Undo lasts only for the current app session. Keep a separate backup. Daily GitHub exports wait for automatic imports to finish and retry stale snapshots.

## References

[Adult sleep consensus](https://pmc.ncbi.nlm.nih.gov/articles/PMC4442216/) · [CDC adult activity guidance](https://www.cdc.gov/physical-activity-basics/guidelines/adults.html) · [Finger-worn sleep staging review](https://pubmed.ncbi.nlm.nih.gov/42141446/)

The scoring weights, data coverage requirements and statistical filters are engineering choices. No clinical validation is implied.

## Verification

Run from the repository root with Node installed.

```sh
set -e
for file in test/*.test.js test/*.smoke.js
do
  TZ=America/Denver node "$file"
done
```
