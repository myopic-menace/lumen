# 0.130.1

Fixes from a deep audit of the whole app.

**Workouts**
- Live heart rate keeps going with the screen off. Before, Android stopped Lumen a few seconds after the screen went dark, and the readings from then on were lost, unless GPS was on.
- If the ring loses its connection for a while, Lumen keeps trying every half minute. Before, it gave up after five tries.
- Readings taken while Lumen's page was closed are kept.

**Back button**
- Leaving Lumen with Back no longer closes it, so a workout's heart rate and a ring sync carry on.

**Mornings**
- After the morning ring read, the home screen widgets show last night's scores without opening Lumen.
- Something you log while that read is being saved can no longer be overwritten.

**Reminders**
- A reminder that came due while the phone was off shows when the phone is back on. Before, it waited for the next reminder.

**Smaller fixes**
- Opening an old entry of cycle or GLP-1 tracking that is switched off showed an empty page.
- The Daily timeline showed every habit at 12:00 PM. It now shows the real time, or none.
- A food with no brand could be named "null".
- A file picked while Android closed Lumen in the background is now opened, and a backup that could not be saved leaves no empty file behind.
