# Lumen 0.51.3

A sweep for numbers that went stale, got counted twice or disagreed between screens, beyond Health Connect.

- **Ring calories show during the day.** When active calories came from the ring read by Lumen, Today, the "kcal to go" line and the Activity widget said "No active calories yet today" until the ring had covered 16 hours, usually late afternoon. Today's running total now shows as soon as there is one. The movement score still waits for a fuller day, as before.
- **Widgets notice a new day.** The Today's scores and Activity widgets kept showing yesterday's scores, steps and calories after midnight until Lumen was opened, and the Health widget kept saying "Last night" about an older night. After the day rolls over they now say to open Lumen for today, and the Health widget names the day its numbers are from.
- **An Oura export no longer freezes today.** Importing an export partway through the day saved today's steps and calories as they were at that moment, and Health Connect could not update them afterwards. Today's row of an export now only fills what is missing, and later Health Connect reads keep it current. Finished days still come from the export.
- **Gadgetbridge steps are not doubled.** A Gadgetbridge database with more than one device (two bands, or one ring paired twice) added every device's steps together. Each day now takes one device's count.
- **The Health widget's resting heart rate matches Trends.** It now uses the same overnight reading Trends does.
