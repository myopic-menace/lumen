# Lumen 0.37.1

Made for the day a ring moves from the maker's app to Lumen.

- **A sync no longer runs on and on while you wear the ring.** A worn ring keeps writing a few new readings during every read, so "read until nothing is left" could go on for a very long time and then report a failure. Lumen now stops after a few small passes; the next sync carries on from where this one ended.
- **Every reading is kept.** Until now Lumen stored only the readings it uses today and dropped the rest. It now also keeps everything the ring sends, compressed, in its private files (about half a megabyte a day, for 400 days). Nothing reads this archive yet: it is there so sleep stages can be worked out later, on rings that leave that work to the phone. It is never part of an export or backup.
- **Nights without sleep stages still show.** Some rings send the time in bed, heart rate, HRV and temperature, but no deep, REM or light sleep. Such a night now shows as "7h 40m in bed · no sleep stages from the ring" instead of not at all. If the ring sends no sleep window either, Lumen takes it from the ring's overnight heart readings and says so. Readiness for such a night is worked out from the heart readings and marked as a partial estimate; there is no sleep score for it.
- **Hand the ring back.** The maker's app cannot reset a ring that holds Lumen's key, so going back needed a hardware trick. Settings → Ring → More options → Hand the ring back now reads the ring one last time and factory resets it, after you confirm. Lumen keeps its key until you forget the ring, so nothing is lost if the reset does not take.
- **Setup says the order that works.** Sync and factory reset in the maker's app first, while it is still connected to the ring; only then forget the Bluetooth pairing and force stop the app. The data export is requested on the maker's website and can take days. Setup also suggests turning off the maker's app's Nearby devices permission, so it stops reaching for the ring.
- **Finding the ring.** If the usual search finds nothing, Lumen looks once more in a second way before giving up.

None of this has run on a real ring yet.
