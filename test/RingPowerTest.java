package com.ev.lumen;

public final class RingPowerTest {
    static int n = 0;
    static void ok(String what, boolean yes) { if (!yes) throw new AssertionError(what); n++; }
    // A reading every 12 hours up to `now`, falling `pace` percent an hour to `pct`.
    static String log(long now, int pct, double pace, int count) {
        StringBuilder sb = new StringBuilder();
        for (int i = count - 1; i >= 0; i--) sb.append(now - i * 43200L).append(' ').append(Math.min(100, Math.round(pct + pace * i * 12))).append('\n');
        return sb.toString();
    }
    public static void main(String[] a) {
        long now = 1800000000L, morning = now + 10 * 3600;
        ok("plenty left", RingPower.low(log(now, 60, 0.7, 5), now, morning) == -1);
        ok("14% at 0.7 an hour lasts ten hours, barely not", RingPower.low(log(now, 13, 0.7, 5), now, morning) == 13);
        ok("16% does", RingPower.low(log(now, 16, 0.7, 5), now, morning) == -1);
        ok("a tired ring needs more", RingPower.low(log(now, 30, 2, 4), now, morning) == 30);
        ok("its own pace", Math.abs(RingPower.pace(RingPower.parse(log(now, 40, 0.7, 5))) - 0.7) < 0.05);
        ok("only since the last charge", Math.abs(RingPower.pace(RingPower.parse((now - 200000) + " 20\n" + (now - 190000) + " 98\n" + (now - 90000) + " 70\n" + now + " 48")) - 50 / (190000 / 3600.0)) < 0.01);
        ok("just charged: the usual pace", RingPower.pace(RingPower.parse((now - 7200) + " 20\n" + now + " 90")) == RingPower.USUAL);
        ok("one reading, low", RingPower.low(now + " 12", now, morning) == 12);
        ok("six hours old: what is left by now", RingPower.low((now - 6 * 3600) + " 20", now, morning) == 14);
        ok("a reading over a day old says nothing", RingPower.low((now - 90000) + " 9", now, morning) == -1);
        ok("nothing known", RingPower.low(null, now, morning) == -1 && RingPower.low("x y\n\n5", now, morning) == -1);
        ok("a clock set back says nothing", RingPower.low((now + 7200) + " 9", now, morning) == -1);
        System.out.println("RingPower: " + n + " ok");
    }
}
