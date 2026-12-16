package com.ev.lumen;

import java.util.HashMap;
import java.util.Map;

public final class FiredTest {
    static int n = 0;
    static void ok(String name, boolean c) { n++; if (!c) throw new AssertionError(name); }
    public static void main(String[] a) {
        long now = 1_800_000_000_000L;
        Map<String, Long> f = new HashMap<String, Long>();
        f.put("h:walk:2026-12-16:483", now + 180000L);
        ok("a reminder shown early in a bundle is not shown again at its own time", Fired.shown(f, "h:walk:2026-12-16:483", now + 180000L));
        ok("the same habit at another time still comes", !Fired.shown(f, "h:walk:2026-12-16:600", now + 600000L));
        ok("a reminder moved to a new time comes at the new time", !Fired.shown(f, "h:walk:2026-12-16:483", now + 240000L));
        ok("a reminder without a key is never held back", !Fired.shown(f, "", now));
        f.put("old", now - 2 * Fired.KEEP_MS);
        Fired.prune(f, now);
        ok("shown reminders are forgotten after a day", !f.containsKey("old") && f.containsKey("h:walk:2026-12-16:483"));
        System.out.println("Fired: " + n + " checks passed");
    }
}
