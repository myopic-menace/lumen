package com.ev.lumen;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/* The heart-rate-at-rest check behind the daytime nudge (0.51). Reads the ring's events file as RingLink writes it
   (E tag ringTime hex, A ringTime unix) and answers one question: over the last 20 minutes, while the ring saw no
   movement, did heart rate stay at or above the threshold the app worked out from your own still normal?
   Pure Java, no Android parts, so build.sh can test it. Event layouts follow Th0rgal's open ring protocol project
   (MIT), as ring.js does. */
final class DayHr {
    private DayHr() { }

    static final int WINDOW_S = 20 * 60, STILL_S = 35 * 60;

    /* 0.52: minutes until the next daytime ring read. Every 30 minutes while the ring answers. When it doesn't (on the
       charger in another room, left on the nightstand) each try costs up to a minute of Bluetooth scanning, so after
       one miss wait an hour, after two or more wait two, until a read works again. */
    static int waitMinutes(int misses) { return misses <= 0 ? 30 : misses == 1 ? 60 : 120; }

    /* Returns the median heart rate of the window when it is at or above bpm while still, else -1. */
    static int check(String events, long nowUnix, int bpm) {
        if (events == null || bpm <= 0) return -1;
        long aDs = -1, aUnix = 0;
        String[] lines = events.split("\n");
        for (String l : lines) {
            if (!l.startsWith("A ")) continue;
            String[] f = l.trim().split(" ");
            if (f.length < 3) continue;
            try { long ds = Long.parseLong(f[1]), u = Long.parseLong(f[2]); if (ds > aDs) { aDs = ds; aUnix = u; } } catch (NumberFormatException ignored) { }
        }
        if (aDs < 0) return -1;
        // A ring that lay off the finger gave nothing new, so the phone paired "now" with a reading hours old. The ring's
        // own clock before it, with no restart in between, says so (onTime in ring.js).
        long ownDs = -1, ownUnix = 0, boot = -1;
        for (String l : lines) {
            boolean clock = l.startsWith("E 42 ") || l.startsWith("E 85 ");
            if (!clock && !l.startsWith("E 41 ")) continue;
            String[] f = l.trim().split(" ");
            try {
                long ds = Long.parseLong(f[2]);
                if (ds > aDs) continue;
                if (!clock) { boot = Math.max(boot, ds); continue; }
                byte[] b = f.length > 3 ? RingProto.unhex(f[3]) : null;
                if (b == null || b.length < 4 || ds < ownDs) continue;
                long u = (b[0] & 0xffL) | (b[1] & 0xffL) << 8 | (b[2] & 0xffL) << 16 | (b[3] & 0xffL) << 24;
                if (u > 1577836800L) { ownDs = ds; ownUnix = u; }
            } catch (RuntimeException ignored) { }
        }
        if (ownDs > boot && aUnix > ownUnix + (aDs - ownDs) / 10 + 3600) { aDs = ownDs; aUnix = ownUnix; }
        List<double[]> beats = new ArrayList<double[]>(); // [unix, ibi]
        List<double[]> met = new ArrayList<double[]>();   // [unix, MET]
        for (String l : lines) {
            if (!l.startsWith("E ")) continue;
            String[] f = l.trim().split(" ");
            if (f.length < 4) continue;
            int tag; long ts;
            try { tag = Integer.parseInt(f[1], 16); ts = Long.parseLong(f[2]); } catch (NumberFormatException e) { continue; }
            double end = aUnix + (ts - aDs) / 10.0;
            if (end < nowUnix - STILL_S - 600 || end > nowUnix + 120) continue;
            byte[] b = RingProto.unhex(f[3]);
            if (b == null) continue;
            if (tag == 0x80 || tag == 0x60) {
                int[] ibi = tag == 0x80 ? green(b) : older(b);
                if (ibi == null) continue;
                double t = end;
                for (int i = ibi.length - 1; i >= 0; i--) { if (ibi[i] > 0) beats.add(new double[]{ t, ibi[i] }); t -= (ibi[i] > 0 ? ibi[i] : 800) / 1000.0; }
            } else if (tag == 0x50 && b.length >= 2) {
                int n = b.length - 1;
                for (int k = 1; k < b.length; k++) {
                    int x = b[k] & 0xff;
                    double m = x < 0x80 ? x * 0.1 : 12.8 + (x - 128) * 0.2;
                    met.add(new double[]{ end - (n - (k - 1)) * 60.0, m });
                }
            }
        }
        // Still: some movement readings in the last 35 minutes, all of them under 1.6 MET.
        int metN = 0;
        for (double[] m : met) {
            if (m[0] < nowUnix - STILL_S || m[0] > nowUnix + 60) continue;
            if (m[1] >= 1.6) return -1;
            metN++;
        }
        if (metN < 10) return -1;
        // Heart rate: a median per minute, at least 3 minutes spanning 10, all in the last 20 minutes.
        List<Integer> perMin = new ArrayList<Integer>();
        long firstMin = Long.MAX_VALUE, lastMin = Long.MIN_VALUE;
        java.util.Map<Long, List<Double>> byMin = new java.util.TreeMap<Long, List<Double>>();
        for (double[] b : beats) {
            if (b[0] < nowUnix - WINDOW_S || b[0] > nowUnix + 60) continue;
            long m = (long) Math.floor(b[0] / 60);
            List<Double> l = byMin.get(m);
            if (l == null) { l = new ArrayList<Double>(); byMin.put(m, l); }
            l.add(b[1]);
        }
        for (java.util.Map.Entry<Long, List<Double>> e : byMin.entrySet()) {
            if (e.getValue().size() < 5) continue;
            perMin.add((int) Math.round(60000.0 / median(e.getValue())));
            firstMin = Math.min(firstMin, e.getKey()); lastMin = Math.max(lastMin, e.getKey());
        }
        if (perMin.size() < 3 || lastMin - firstMin < 10) return -1;
        List<Double> hr = new ArrayList<Double>();
        for (int v : perMin) hr.add((double) v);
        int med = (int) Math.round(median(hr));
        // Most of the minutes must be high, not one spike.
        int high = 0; for (int v : perMin) if (v >= bpm) high++;
        return med >= bpm && high * 3 >= perMin.size() * 2 ? med : -1;
    }

    static int[] green(byte[] b) {
        if (b.length < 2 || b.length % 2 != 0) return null;
        int[] o = new int[b.length / 2];
        for (int i = 0; i < b.length; i += 2) {
            int v = (b[i + 1] & 7) | ((b[i] & 0xff) << 3), q = ((b[i + 1] & 0xff) >> 3) & 3;
            o[i / 2] = q == 1 && v >= 300 && v <= 2000 ? v : 0;
        }
        return o;
    }
    static int[] older(byte[] b) {
        if (b.length != 14) return null;
        int[] v = {
            (b[6] & 1) | ((b[0] & 0xff) << 3) | (((b[12] & 0xff) >> 5) & 6), (b[7] & 1) | ((b[1] & 0xff) << 3) | (((b[12] & 0xff) >> 3) & 6),
            (b[8] & 1) | ((b[2] & 0xff) << 3) | (((b[12] & 0xff) >> 1) & 6), (b[9] & 1) | ((b[3] & 0xff) << 3) | ((b[12] & 3) << 1),
            (b[10] & 1) | ((b[4] & 0xff) << 3) | (((b[13] & 0xff) >> 5) & 6), (b[11] & 1) | ((b[5] & 0xff) << 3) | (((b[13] & 0xff) >> 3) & 6) };
        for (int i = 0; i < v.length; i++) if (v[i] < 300 || v[i] > 2000) v[i] = 0;
        return v;
    }
    static double median(List<Double> a) {
        List<Double> s = new ArrayList<Double>(a); Collections.sort(s);
        int h = s.size() / 2;
        return s.size() % 2 == 1 ? s.get(h) : (s.get(h - 1) + s.get(h)) / 2;
    }
}
