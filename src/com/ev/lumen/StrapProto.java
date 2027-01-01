package com.ev.lumen;

/* The Bluetooth standard's Heart Rate Measurement (service 0x180D, characteristic 0x2A37), which every chest strap and
   armband that isn't tied to one app sends about once a second. Plain Java, so it is tested without a phone. */
final class StrapProto {
    private StrapProto() { }
    static final String SERVICE = "0000180d-0000-1000-8000-00805f9b34fb", MEASURE = "00002a37-0000-1000-8000-00805f9b34fb", CCCD = "00002902-0000-1000-8000-00805f9b34fb";
    static final int NONE = 0;

    /* Beats a minute, or NONE when this packet has no heart rate to trust: cut short, out of range, or the strap itself
       says it isn't touching skin. Flags: bit 0 a two-byte value, bit 2 the strap can tell contact, bit 1 it has it. */
    static int bpm(byte[] v) {
        if (v == null || v.length < 2) return NONE;
        int flags = v[0] & 0xff;
        boolean wide = (flags & 1) != 0;
        if (wide && v.length < 3) return NONE;
        if ((flags & 4) != 0 && (flags & 2) == 0) return NONE;
        int b = wide ? (v[1] & 0xff) | (v[2] & 0xff) << 8 : v[1] & 0xff;
        return b >= 30 && b <= 230 ? b : NONE;
    }
}
