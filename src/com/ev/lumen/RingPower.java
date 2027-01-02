package com.ev.lumen;

import java.util.ArrayList;
import java.util.List;

/* Will the ring's charge last the night (0.167)? Its own pace comes from the readings every sync keeps ("unix percent", one
   a line, oldest first): the fall since it was last charged, over four days at most. Pure Java, tested by RingPowerTest. */
final class RingPower {
    private RingPower() { }
    /* Percent an hour until there is a day's fall to go by: a ring of a few years old, at the quick end of ordinary. */
    static final double USUAL = 1.0;
    /* Measuring all night takes more than a day at a desk, and a ring this low stops measuring. */
    static final double NIGHT = 1.3, EMPTY = 5;
    static final long OLD = 24 * 3600;

    static List<long[]> parse(String log) {
        List<long[]> out = new ArrayList<long[]>();
        if (log != null) for (String l : log.split("\n")) {
            String[] f = l.trim().split(" ");
            try { long t = Long.parseLong(f[0]), p = Long.parseLong(f[1]); if (p >= 0 && p <= 100) out.add(new long[] { t, p }); } catch (RuntimeException ignored) { }
        }
        return out;
    }
    /* Percent an hour since the last charge. */
    static double pace(List<long[]> l) {
        if (l.isEmpty()) return USUAL;
        long[] end = l.get(l.size() - 1), from = end;
        for (int i = l.size() - 2; i >= 0; i--) {
            long[] x = l.get(i);
            if (x[0] > from[0] || x[1] < from[1] - 1 || end[0] - x[0] > 4 * 86400) break; // a percent up is the gauge, more is a charge
            from = x;
        }
        double hours = (end[0] - from[0]) / 3600.0, fell = from[1] - end[1];
        return hours < 18 || fell < 4 ? USUAL : Math.min(4, Math.max(0.3, fell / hours));
    }
    /* The charge now, when it won't last until `until` (both unix seconds), else -1. Nothing to say without a reading from the last day. */
    static int low(String log, long now, long until) {
        List<long[]> l = parse(log);
        if (l.isEmpty() || until <= now) return -1;
        long[] last = l.get(l.size() - 1);
        if (now - last[0] > OLD || last[0] > now + 600) return -1;
        double p = pace(l), at = last[1] - p * Math.max(0, now - last[0]) / 3600.0;
        return at - p * NIGHT * (until - now) / 3600.0 < EMPTY ? (int) Math.max(0, Math.round(at)) : -1;
    }
}
