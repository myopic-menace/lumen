package com.ev.lumen;

/* Checks the daytime "heart rate high while still" test behind the 0.51 nudge, on made-up ring events. */
public class DayHrTest {
    static int n = 0;
    static void eq(String name, Object want, Object got) {
        if (!String.valueOf(want).equals(String.valueOf(got))) { System.out.println("FAIL " + name + ": want " + want + " got " + got); System.exit(1); }
        n++;
    }
    static final long NOW = 1700000000L + 3600;
    // One hour of events: green beats at ibi ms every 6 s for the last 25 minutes, MET readings every minute.
    static String events(int ibi, int met10, int highFrom) {
        StringBuilder s = new StringBuilder("A 0 1700000000\n");
        String beat = String.format("%02x%02x", ibi >> 3, (ibi & 7) | 8);
        StringBuilder ten = new StringBuilder(); for (int i = 0; i < 10; i++) ten.append(beat);
        for (long t = 3600 - 25 * 60; t <= 3600; t += 6) s.append("E 80 ").append(t * 10).append(' ').append(ten).append('\n');
        for (long t = 3600 - 50 * 60; t <= 3600; t += 600) {
            StringBuilder m = new StringBuilder("00");
            for (int k = 0; k < 10; k++) m.append(String.format("%02x", t >= highFrom ? met10 : 10));
            s.append("E 50 ").append(t * 10).append(' ').append(m).append('\n');
        }
        return s.toString();
    }
    public static void main(String[] a) {
        eq("high while still", 100, DayHr.check(events(600, 12, 0), NOW, 95));
        eq("under threshold", -1, DayHr.check(events(750, 12, 0), NOW, 95));
        eq("moving", -1, DayHr.check(events(600, 30, 3000), NOW, 95));
        eq("no anchor", -1, DayHr.check("E 80 10 4b08\n", NOW, 95));
        eq("no movement data", -1, DayHr.check("A 0 1700000000\n", NOW, 95));
        eq("green quality", 0, DayHr.green(new byte[]{ 75, 0x10 })[0]);
        eq("ring answering: every 30 minutes", 30, DayHr.waitMinutes(0));
        eq("one miss: an hour", 60, DayHr.waitMinutes(1));
        eq("two misses: two hours", 120, DayHr.waitMinutes(2));
        eq("many misses: still two hours", 120, DayHr.waitMinutes(9));
        System.out.println("DayHr: " + n + " checks passed");
    }
}
