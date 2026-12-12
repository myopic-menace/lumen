# Ring setup release gate

Lumen never resets the ring or changes its firmware. This is a maintainer's test plan, not a request for a user to reset their daily ring. First use a spare test ring on the same model/firmware and Android version as the target device. Do not infer one model's compatibility from another.

| Scenario | Pass condition |
| --- | --- |
| Fresh install; Bluetooth off, then restored | Actionable error; retry does not require clearing app data. |
| First-time Nearby devices request (allow and deny) | One visible prompt; allow resumes the same action; deny leaves a clear recovery instruction and pending state clears. |
| Test ring nearby; scan fails or returns multiple rings | No fresh key is sent, and the UI identifies the correct recovery step. |
| Phone still holds a Bluetooth bond from before the ring's reset | Pairing stops with an instruction to forget the ring in the phone's Bluetooth settings; after that, Pair works without clearing app data. |
| Setup interrupted and resume cannot succeed (wrong ring, lost key) | Start setup over is offered with its cost stated; afterwards the pairing steps show again. |
| Ring key saved to a file, app data cleared, key restored | The key file is written only where the owner picks and is in no export or backup; after restore Lumen signs in to the ring before showing Paired, with no reset. A wrong file is refused. |
| Accepted pairing | Android confirms bond; GATT discovery and notification subscription succeed; Lumen verifies the ring's reply before showing Paired. |
| Interruption while pairing or before first sync | Resume on the same device without rotating the saved key; an ambiguous response does not trigger a reset or attempt to pair another device. |
| First and second sync, plus app relaunch | First supported readings are retained with correct dates; repeat sync does not duplicate them; UI distinguishes real readings, no new data, and failure. |
| Interrupt first load and simulate storage unavailable | No success claim; raw readings are retained and a retry imports them. |
| Existing daily-ring migration | Sync in the maker's app and verify the data export first; keep the maker's app usable until a compatibility-proven release is available. Test on a spare ring rather than relying on the user's first reset to discover incompatibility. |

References: [Android Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions), [Android BluetoothGatt](https://developer.android.com/reference/android/bluetooth/BluetoothGatt) and the maker's own factory reset instructions.
