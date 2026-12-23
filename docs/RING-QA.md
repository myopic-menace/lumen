# Ring setup release gate

Lumen never changes the ring's firmware, and resets the ring only from "Hand the ring back", which the owner has to choose and confirm. This is a maintainer's test plan, not a request for a user to reset their daily ring. First use a spare test ring on the same model/firmware and Android version as the target device. Do not infer one model's compatibility from another.

| Scenario | Pass condition |
| --- | --- |
| Fresh install; Bluetooth off, then restored | Actionable error; retry does not require clearing app data. |
| Paired ring; open Lumen with Bluetooth off | Today says Bluetooth is off. Turn on Bluetooth shows Android's question; yes starts a sync, no changes nothing. Turning it on in quick settings syncs without a tap. |
| First-time Nearby devices request (allow and deny) | One visible prompt; allow resumes the same action; deny leaves a clear recovery instruction and pending state clears. |
| Test ring nearby; scan fails or returns multiple rings | No fresh key is sent, and the UI identifies the correct recovery step. |
| Phone still holds a Bluetooth bond from before the ring's reset | Pairing stops with an instruction to forget the ring in the phone's Bluetooth settings; after that, Pair works without clearing app data. |
| Setup interrupted and resume cannot succeed (wrong ring, lost key) | Start setup over is offered with its cost stated; afterwards the pairing steps show again. |
| Ring key saved to a file, app data cleared, key restored | The key file is written only where the owner picks and is in no export or backup; after restore Lumen signs in to the ring before showing Paired, with no reset. A wrong file is refused. |
| Accepted pairing | Android confirms bond; GATT discovery and notification subscription succeed; Lumen verifies the ring's reply before showing Paired. |
| Interruption while pairing or before first sync | Resume on the same device without rotating the saved key; an ambiguous response does not trigger a reset or attempt to pair another device. |
| First and second sync, plus app relaunch | First supported readings are retained with correct dates; repeat sync does not duplicate them; UI distinguishes real readings, no new data, and failure. |
| Interrupt first load and simulate storage unavailable | No success claim; raw readings are retained and a retry imports them. |
| Sync with the ring worn | The read ends within a few small passes after the ring reports nothing left, even while new readings keep arriving; the next sync carries on from the saved cursor. |
| A night with no sleep stages, or no bedtime period at all | The night still shows with time in bed, heart rate, HRV and temperature, marked as having no stages; nothing is scored as measured sleep. |
| Raw archive | Every event of a sync is in files/ring/raw/raw-YYYYMMDD.gz before the cursor moves; it is in no export or backup; a write failure does not fail the sync. |
| How long it took | Each pairing and sync ends with a `timing:` line in the ring log (find, connect, phone pairing, services, sign-in, setup, read). On a phone, pairing a ring that is on its charger should spend most of its time waiting for the Pair tap; a search or connection step of 20 seconds or more means the ring was not answering where Lumen looked first. |
| Sync straight after pairing | The first sync logs "carrying on over the link from pairing" and makes no second connection. If that link dropped first, the sync connects by itself. |
| Leave Lumen during a sync | It finishes in the background (`RingHold`); after ten seconds Android shows a small silent "Syncing your ring". Coming back shows the new readings. |
| Link lost during a sync | The log says "link lost", the same sync connects again (up to three times with nothing new) and carries on from the last whole batch. No reading is missing or saved twice. |
| Workout with the screen off | Heart rate goes on (`Track`, with or without GPS). The ring log's `workout heart rate` lines keep coming every five minutes. A link lost for longer shows "No heart rate" and is tried again every half minute until it is back. |
| Large batches | On the first long read the log says whether they agree with normal ones. If so, later reads show "large batch from"; if not, normal batches go on as before and what differed is logged. |
| Hand the ring back | After the confirm: one last read, then the reset. The maker's app can set the ring up once the phone's old pairing is forgotten. Lumen keeps its key until the owner forgets the ring; Sync now still works if the reset did not take. No background read touches the ring in between. |
| Order of the switch | Sync in the maker's app, factory reset there while it is still connected, and only then forget the Bluetooth pairing and force stop the app. |
| Existing daily-ring migration | Sync in the maker's app and verify the data export first; keep the maker's app usable until a compatibility-proven release is available. Test on a spare ring rather than relying on the user's first reset to discover incompatibility. |

References: [Android Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions), [Android BluetoothGatt](https://developer.android.com/reference/android/bluetooth/BluetoothGatt) and the maker's own factory reset instructions.

`test/ringsim` runs the real `RingLink` against a pretend radio and pretend rings on the build machine (`RingLinkSim`, part of `build.sh` and the pull request checks). It covers the order of what is tried and what is written to the ring, and compares versions for speed. Its delays are estimates: it does not stand in for the rows above on a real ring.
