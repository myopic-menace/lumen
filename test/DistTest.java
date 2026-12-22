package com.ev.lumen;

/* Walking distance from GPS fixes (Dist.java), on made-up walks around latitude 0 to 60. */
public final class DistTest {
    static int n = 0;
    static void near(String name, double got, double want, double tol) {
        if (Math.abs(got - want) > tol) throw new AssertionError(name + ": " + got + ", wanted " + want);
        n++; System.out.println("  ok " + name);
    }
    static final double DEG = 111195.08;
    public static void main(String[] a) {
        java.util.Random r = new java.util.Random(4);
        Dist d = new Dist();
        for (int s = 0; s <= 900; s++) d.add(1000L * (s + 1), 10 + (1.8 * s + r.nextGaussian() * 3) / DEG, 20, 8, 1.8 + r.nextGaussian() * 0.15);
        near("15 minutes at 1.8 m/s, with positions that wander", d.metres(), 1620, 10);
        d = new Dist();
        for (int s = 0; s <= 600; s++) d.add(1000L * (s + 1), 10 + r.nextGaussian() * 3 / DEG, 20, 8, Math.abs(r.nextGaussian() * 0.08));
        near("standing still for 10 minutes goes nowhere", d.metres(), 0, 3);
        d = new Dist();
        for (int s = 0; s <= 600; s++) if (s < 200 || s > 260) d.add(1000L * (s + 1), 10, 20 + 1.5 * s / (DEG * Math.cos(Math.toRadians(10))), 8, 1.5);
        near("a minute without signal is bridged", d.metres(), 900, 5);
        d = new Dist();
        for (int s = 0; s <= 600; s++) d.add(1000L * (s + 1), 10 + 1.5 * s / DEG, 20, 5, -1);
        near("no measured speed falls back to positions", d.metres(), 900, 10);
        d = new Dist(); d.add(1000, 10, 20, 5, 1.5); 
        near("vague, late and jumping fixes are refused", (d.add(2000, 10, 20, 60, 1.5) ? 1 : 0) + (d.add(500, 10, 20, 5, 1.5) ? 1 : 0) + (d.add(9000, 11, 20, 5, 1.5) ? 1 : 0), 0, 0);
        System.out.println(n + " distance tests passed");
    }
}
