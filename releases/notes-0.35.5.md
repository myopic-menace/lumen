# Lumen 0.35.5

New
- Log → "Repeat from another day": a preview of that day's food, water and supplements, each with its own tick. Food and water start ticked; supplements and meds never do. The ticked set is saved together or not at all, and one Undo takes back only that set.
- Log → "Fix a wrong unit": pick entries typed in the wrong unit (kg and lb, cm and in, ml and fl oz, km and mi), see each old and new value, then confirm. If one value would be out of range, nothing changes. Undo is offered.
- "Never suggest": after Not today or Not now, the message offers to hide that one suggestion for good. Settings → Hidden suggestions lists them with Show again.
- Trends → Patterns → "One thing to look at": the single range you have been outside of lately that went with better mornings, with how it was picked. Nothing is shown when the evidence is weak, when you are already in range, or when a symptom is flagged.
- Weekly experiment review: compares the week before the experiment began with the last 7 days, weekday by weekday, so the two never overlap. It says whether the change is inside your normal spread, how often you did it, and offers one adjustment.
- "A few days later" also checks your most-answered tags. Days with no answer are left out, never counted as "didn't happen".

Fixed
- An Undo message could stay on screen invisibly and block taps just above the tab bar for a few seconds.
- Picking the same weekly focus again restarted its experiment and lost the answers.
- On narrow screens the reps "+" button in a live strength workout was cut off.
- Long words without spaces (a tag name, a search) could run off the side of the screen.
- A to-do finished after midnight was listed at about 1 AM of the previous day; it now sits at the end of that day.
- Two Undo messages showed 24-hour times.
