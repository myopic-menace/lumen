# Lumen 0.138.1

**Fixed**

- A number is saved only in the unit you said. "Temp 99 c" was saved as 99 °F, and "HDL 5 mmol/L" as 5 mg/dL. Now neither is saved.
- "Glucose 110 after lunch", "knee pain 4" and "pooped twice" are no longer read as food.
- "Headache after coffee" logs the headache. Before, it logged a coffee and dropped the headache.
- Symptoms take a number out of 10: "stomach ache 3/10" is mild.
