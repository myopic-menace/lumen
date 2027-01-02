# Checking the breathing rate

Compares `breaths` in `ring.js` with the chest and belly belts and the airflow sensor of the open sleep lab nights in OpenNeuro `ds005555` (CC0). Set the folders up and run step 1 and `python3 extract.py b ...` of `../sleep-stages/README.md`, copy `ref.py` beside it and run it there, then `node check.js <the js folder>`.

January 2, 2027: 41 nights with clear belts. Lumen gave a rate on 37 and left 4 blank. All 37 were within 1 breath a minute, the middle miss was 0.2, with no lean either way (0.1 low). The beats came from a finger clip, not a ring.
