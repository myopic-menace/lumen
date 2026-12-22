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
        java.util.TimeZone den = java.util.TimeZone.getTimeZone("America/Denver"), nyc = java.util.TimeZone.getTimeZone("America/New_York"), tok = java.util.TimeZone.getTimeZone("Asia/Tokyo");
        long eight = java.time.ZonedDateTime.of(2026, 12, 23, 8, 0, 0, 0, den.toZoneId()).toInstant().toEpochMilli();
        ok("8 AM in Denver is 8 AM in New York", Fired.moved(eight, den, nyc) == java.time.ZonedDateTime.of(2026, 12, 23, 8, 0, 0, 0, nyc.toZoneId()).toInstant().toEpochMilli());
        ok("and in Tokyo, and back again", Fired.moved(eight, den, tok) == java.time.ZonedDateTime.of(2026, 12, 23, 8, 0, 0, 0, tok.toZoneId()).toInstant().toEpochMilli() && Fired.moved(Fired.moved(eight, den, tok), tok, den) == eight);
        long dst = java.time.ZonedDateTime.of(2027, 3, 14, 8, 0, 0, 0, tok.toZoneId()).toInstant().toEpochMilli();
        ok("8 AM on the day the clocks change", Fired.moved(dst, tok, den) == java.time.ZonedDateTime.of(2027, 3, 14, 8, 0, 0, 0, den.toZoneId()).toInstant().toEpochMilli());
        ok("the same zone changes nothing", Fired.moved(eight, den, den) == eight);
        System.out.println("Fired: " + n + " checks passed");
    }
}
