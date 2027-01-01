package com.ev.lumen;

/* The standard heart rate packet, as straps of different makes send it. */
public final class StrapProtoTest {
    static int n = 0;
    static void eq(String name, int want, int... v) {
        byte[] b = new byte[v.length]; for (int i = 0; i < v.length; i++) b[i] = (byte) v[i];
        int got = StrapProto.bpm(b);
        if (got != want) { System.out.println("FAIL " + name + ": want " + want + ", got " + got); System.exit(1); }
        n++;
    }
    public static void main(String[] a) {
        eq("plain", 72, 0x00, 72);
        eq("with beats between (Polar)", 148, 0x10, 148, 0x9a, 0x01);
        eq("contact known and there", 150, 0x16, 150, 0x90, 0x01);
        eq("contact known and lost", 0, 0x04, 150);
        eq("contact not known", 150, 0x02, 150);
        eq("two bytes", 180, 0x01, 180, 0);
        eq("two bytes over 255 is no heart rate", 0, 0x01, 0x10, 0x01);
        eq("energy and beats after it", 201, 0x1e, 201, 9, 0, 0x2c, 0x01);
        eq("zero", 0, 0x00, 0);
        eq("cut short", 0, 0x01, 180);
        eq("empty", 0);
        if (StrapProto.bpm(null) != 0) System.exit(1);
        System.out.println((n + 1) + " strap packet tests passed");
    }
}
