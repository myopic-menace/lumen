# Release verification: widget and everyday logging

This is a source-change release candidate, not a released APK. The new
`.github/workflows/verify.yml` exercises all JavaScript suites, Android
resources, Java source, DEX and unsigned package alignment, and real Chromium
at 320 and 393 CSS pixels. None of these checks use personal data or the
production signing key.

## Physical Android acceptance (existing installation or disposable test data)

1. Add the Lumen widget to two home-screen pages. Complete a check habit from
   its row, then touch an obsolete Next card. It must not become unchecked.
2. Tap a quantity habit below its target and at its target; check displayed
   progress. Complete it from a reminder and verify that the widget and the
   in-app log agree.
3. Close the app, tick a habit, reopen with an interrupted state save (test
   harness), then reopen again. Verify exactly one tap survives, including
   interruption between the successful save and native acknowledgement.
4. Complete a nonrepeating task and a weekly task, then check tomorrow's
   widget; neither old occurrence should appear. A daily task due tomorrow
   must remain available as a new occurrence. Undo and redo today's task;
   tomorrow's row should follow the resulting schedule.
5. Tap a stale notification for an old recurring occurrence. It must not
   advance the new occurrence. Test a widget left open past the day boundary.
6. Log a saved meal, then Undo last: the entire meal is removed. Pick a saved
   food with a different amount after choosing a date/time. The date, time,
   and meal must remain consistent.
7. Select a past date in Supplements, choose a quick time or custom time,
   and verify only one date/time form appears. Check in using only soreness
   or only a note. Confirm symptom resolution applies to the selected date.
8. Finish a workout, select effort, close/reopen and verify that effort and
   completed sets survive. Check current-time versus historical logging.
9. On a paired ring, confirm normal sync, app reopening and Health Connect
   still work. Use a backed-up ring key; no factory reset is needed for this QA.
10. Inspect the screenshots from the mobile visual check. Test the actual
    Android widget at both the smallest and normal launcher sizes.

## Signing and publishing

The release environment must have the owner's **existing** Lumen keystore
and its password at the locations described in README.md. Do not create a
new key or commit a keystore, credentials, personal health data, or the
unsigned verification APK. Keep the fingerprint guard in build.sh and the
release workflow unchanged.

After all verification succeeds and the source is merged, choose the next
unused version and code with any concurrently developed evening-quiz changes
in mind. If only these changes follow 0.18.0 (code 22), a provisional patch
version is 0.18.1 (code 23):

```sh
VERSION=0.18.1 CODE=23 RELEASE=1 ./build.sh
python3 -I tools/apk-cert.py releases/Lumen-0.18.1.apk --expect "$(tr -d ' \\n' < signing-cert.sha256)"
```

Update release notes with the actual merged changes. Only commit the
verified signed APK and matching notes to main once physical QA is complete.
The existing release workflow publishes the APK to GitHub Releases for
Obtainium. Confirm the published asset's version and certificate before
announcing the release.

## Candidate release notes

- Widget actions survive interrupted saves and cannot be replayed twice.
- A stale recurring to-do completion cannot advance a different occurrence;
  tomorrow's cached widget rows follow the newly completed occurrence.
- Historical supplement and check-in logging uses the selected date; optional
  soreness and notes can be saved independently.
- Saved meal undo removes the whole meal, and picked food respects the
  selected time and meal.
- Workout effort and note state save as they change.
- Monthly look-back reports a measured zero baseline correctly.
