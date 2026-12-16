package com.ev.lumen;

import java.util.Iterator;
import java.util.Map;

/* Reminders already shown (0.52). Bundling shows a reminder a few minutes early, together with one that is due now.
   The app then hands over its upcoming reminders again on its next save, and the early one is still "upcoming" to it,
   so it used to come a second time at its own time. The phone remembers each shown reminder by its key and time for a
   day and leaves out a reminder it has already shown. Pure Java, no Android parts, so build.sh can test it. */
final class Fired {
    private Fired() { }
    static final long KEEP_MS = 24 * 3600000L;

    static boolean shown(Map<String, Long> fired, String key, long at) {
        if (key == null || key.isEmpty()) return false;
        Long t = fired.get(key);
        return t != null && t == at;
    }
    static void prune(Map<String, Long> fired, long now) {
        for (Iterator<Map.Entry<String, Long>> it = fired.entrySet().iterator(); it.hasNext(); )
            if (it.next().getValue() < now - KEEP_MS) it.remove();
    }
}
