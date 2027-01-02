# Lumen with the phone asleep

Nothing in `test/` can show whether Android lets Lumen work while it is closed and the phone lies still. This does, on an
Android emulator: the workflow **Phone asleep** runs it when the parts behind it change, or by hand.

- `run.sh [source root] [out folder]` builds that source with a throwaway key, starts an emulator and runs the checks.
  To compare with an older Lumen, give it a checkout of that version.
- `asleep.py` sets the clock to 7:25 on a made-up morning, puts two weeks of made-up nights in place (`seed.js`) and
  forces Doze, unplugged and screen off. Then: a reminder on time, the morning read and its summary, a glass tapped on the
  widget before, a daytime read filling the widgets, Android ending the hidden page, the step count, and a restart.
- `host/` is a tiny app that puts two of Lumen's widgets somewhere, as a home screen does.

There is no ring: the last sync is set to just now, so the read itself is skipped (`test/ringsim` covers that part).
It needs `ANDROID_HOME`, Java, Node and a computer with KVM, such as GitHub's.
