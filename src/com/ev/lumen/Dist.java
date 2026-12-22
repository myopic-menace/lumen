package com.ev.lumen;

/* How far a walk has gone, from GPS fixes. Uses the speed the phone measures from the satellites' Doppler shift, which
   holds steadier than adding up positions that wander a few metres each second; across a gap, or with no speed, it
   uses the straight line between the two ends. Only the distance comes out: the places are dropped as they are used. */
final class Dist {
    static final float MAX_ACC = 25f;
    private long at = 0;
    private double lat, lon, speed = -1, metres = 0;

    /* One fix; false when it is too vague or out of order to use. speed is in m/s, below 0 when the phone gave none. */
    boolean add(long ms, double la, double lo, float acc, double sp) {
        if (!(acc > 0 && acc <= MAX_ACC) || (at > 0 && ms <= at)) return false;
        if (at > 0) {
            double dt = (ms - at) / 1000.0, line = line(lat, lon, la, lo), d;
            if (sp >= 0 && speed >= 0 && dt <= 5) d = (still(speed) + still(sp)) / 2 * dt;
            else {
                // Without a speed, a small step can be noise: wait until it is clearly a move.
                if (dt <= 5 && line < Math.max(6, acc)) return true;
                d = line;
            }
            if (d / dt > 12) return false; // faster than anyone runs: a jump in the signal, not a step
            metres += d;
        }
        at = ms; lat = la; lon = lo; speed = sp;
        return true;
    }
    double metres() { return metres; }

    private static double still(double s) { return s < 0.3 ? 0 : s; }
    static double line(double la1, double lo1, double la2, double lo2) {
        double r = Math.PI / 180, x = (lo2 - lo1) * r * Math.cos((la1 + la2) / 2 * r), y = (la2 - la1) * r;
        return Math.sqrt(x * x + y * y) * 6371008.8;
    }
}
