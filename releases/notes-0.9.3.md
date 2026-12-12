A safer first ring setup, and a way to keep the ring's key. Signed with the same key as 0.5.0, so it installs over 0.5.0 and keeps your data.

If you installed 0.9.1 or 0.9.2, those were signed with a different key and Android will refuse this update. Back up from Settings, uninstall, then install 0.9.3 and restore the backup.

Ring setup
- The pairing steps now include two things that otherwise stop a first setup: force stop the maker's app, and forget the ring in the phone's Bluetooth settings.
- If the phone still remembers the ring from before its reset, Lumen says so and tells you what to do.
- Lumen pairs over Bluetooth before it sends anything else, tries the first connection twice, and reads the ring's services up to three times.
- Small hiccups after the key is on the ring no longer show as a failed pairing.
- An interrupted setup can find the ring again by scanning, and has a "Start setup over" option if it can never finish.

Ring key
- Once paired, Lumen asks you to save the ring's key to a file. The ring only answers to that key, so without it an uninstall or cleared data would lock the ring until it is factory reset.
- "Restore ring key" on the Ring page brings a saved key back with no reset. Lumen signs in to the ring with it before showing Paired.
- The key file is written only where you choose. It is never part of the folder export, the GitHub export or the backup file. Keep it private.

Ring pairing has not been run on a real ring yet.
