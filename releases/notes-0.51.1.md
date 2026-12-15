# Lumen 0.51.1

A fix for movement numbers from Health Connect.

- **Active calories keep up through the day.** Lumen kept the first active-calorie number it read from Health Connect each day, which right after midnight is often 1 or 2 kcal, and never updated it. Movement and "kcal to go" stayed stuck on that. Now each check brings active calories, total calories, steps and workouts from Health Connect up to date (when Lumen opens, and every 15 minutes while it's in use). Numbers the ring sent Lumen itself, an Oura export or your own entries are still never replaced.
- **Patterns:** days with no tags logged in an imported Oura export count as unknown, not as "no tag".
