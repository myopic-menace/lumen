package com.ev.lumen;

import java.util.ArrayList;
import java.util.List;

import javax.crypto.Cipher;
import javax.crypto.spec.SecretKeySpec;

/* The ring's Bluetooth protocol, as documented by Th0rgal's open ring
   protocol project (MIT licence). Pure Java with no Android parts,
   so build.sh can test it on the build machine.

   Every message is tag | length | payload. A Ring 5 can pack several of these
   into one Bluetooth notification, so parseMany walks the whole buffer. */
public final class RingProto {
    private RingProto() { }

    public static final String SERVICE = "98ed0001-a541-11e4-b6a0-0002a5d5c51b";
    public static final String WRITE = "98ed0002-a541-11e4-b6a0-0002a5d5c51b";
    public static final String NOTIFY = "98ed0003-a541-11e4-b6a0-0002a5d5c51b";
    public static final String CCCD = "00002902-0000-1000-8000-00805f9b34fb";
    public static final int HISTORY_EVENT_PREFIX = 0x41;
    public static final int MAX_CURSOR_ADVANCE_DS = 180 * 24 * 60 * 60 * 10;
    public static final int MAX_PLAUSIBLE_RING_DS = 5 * 365 * 24 * 60 * 60 * 10;
    /* A worn ring keeps writing a few new events on every pass, even after it reports nothing left,
       so "read until a pass is empty" may never end. After this many small passes the read is done;
       the cursor is saved, so the next sync carries on (reference project drain_events). */
    /* A small batch after the ring said nothing is left is its live tail. One such pass ends the sync (0.65): the ring
       has just said it holds nothing more, and each extra pass was another flush and read round trip. */
    public static final int MAX_TAIL_PASSES = 1, TAIL_BATCH_EVENTS = 32;
    /* The maker's Bluetooth company number, and the service its charging case advertises. */
    public static final int MAKER_COMPANY = 0x02b2;
    public static final String CASE_SERVICE = "8bc5888f-c577-4f5d-857f-377354093f13";

    /* The charging case answers a search for the maker's number as well. It is told apart by its own service, or by
       its name where the advertisement gives one. */
    public static boolean isCase(boolean caseService, String name) {
        return caseService || (name != null && name.toLowerCase(java.util.Locale.ROOT).contains("case"));
    }

    /* Which of the rings a search saw to connect to, by address: the one Lumen already knows when it is among them,
       else the only one. Null when none was seen. Two rings and neither known is an error: Lumen never guesses
       which ring to set up. */
    public static String choose(java.util.Collection<String> seen, String want) throws Exception {
        if (want != null) for (String a : seen) if (a.equalsIgnoreCase(want)) return a;
        if (seen.size() > 1) throw new Exception("More than one ring was found. Move other rings away, then try again.");
        return seen.isEmpty() ? null : seen.iterator().next();
    }

    /* A length of time for the ring log: "2.4 s". */
    public static String secs(long ms) {
        return String.format(java.util.Locale.ROOT, "%.1f s", Math.max(0, ms) / 1000.0);
    }

    /* Event tags Lumen keeps. Everything else is dropped to keep storage small. */
    public static boolean keep(int tag) {
        switch (tag) {
            case 0x41: // ring_start
            case 0x42: // time_sync
            case 0x85: // rtc_beacon
            case 0x46: case 0x75: // temperatures
            case 0x5d: // hrv (hr, rmssd) every 5 min
            case 0x4b: case 0x4e: case 0x5a: // sleep phases
            case 0x76: // bedtime period
            case 0x6a: // sleep period info (breathing)
            case 0x50: // activity (MET)
            case 0x80: // green IBI + quality: daytime heart rate beat by beat (Ring 5)
            case 0x60: // IBI and amplitude: the same on older rings
            case 0x6f: // SpO2 percent, once a second overnight
            case 0x8b: // SpO2 R-ratio and perfusion (Ring 5)
                return true;
            default:
                return added(tag);
        }
    }
    /* Kinds kept since 0.159. The last two weeks of them come from the raw archive once (RingLink.fill). */
    public static boolean added(int tag) {
        switch (tag) {
            case 0x6b: // motion period: how much the hand moved, 0 to 3, every 30 seconds, day and night
            case 0x72: // sleep movement: six strengths every 30 seconds while the hand is quiet
            case 0x47: // motion event: which way the hand lay and the seconds it moved, every 30 seconds with movement
            case 0x7e: case 0x7f: // step features, every 30 seconds with movement
            case 0x53: // wear and charger
                return true;
            default:
                return false;
        }
    }

    public static final class Packet {
        public final int tag;
        public final byte[] payload;
        Packet(int tag, byte[] payload) { this.tag = tag; this.payload = payload; }
        public int u8(int i) { return payload[i] & 0xff; }
        public int ext() { return payload.length > 0 ? payload[0] & 0xff : -1; }
    }

    public static final class Event {
        public final int tag;
        public final long ts; // ring deciseconds, unsigned 32 bit
        public final byte[] body;
        Event(int tag, long ts, byte[] body) { this.tag = tag; this.ts = ts; this.body = body; }
    }

    public static byte[] frame(int tag, byte[] payload) {
        byte[] b = new byte[2 + payload.length];
        b[0] = (byte) tag;
        b[1] = (byte) payload.length;
        System.arraycopy(payload, 0, b, 2, payload.length);
        return b;
    }

    public static List<Packet> parseMany(byte[] buf) {
        List<Packet> out = new ArrayList<Packet>();
        int i = 0;
        while (i + 2 <= buf.length) {
            int tag = buf[i] & 0xff, len = buf[i + 1] & 0xff;
            if (i + 2 + len > buf.length) break;
            byte[] p = new byte[len];
            System.arraycopy(buf, i + 2, p, 0, len);
            out.add(new Packet(tag, p));
            i += 2 + len;
        }
        return out;
    }

    /* ---------- requests ---------- */
    public static byte[] reqFirmware() { return new byte[]{ 0x08, 0x03, 0x00, 0x00, 0x00 }; }
    public static byte[] reqBattery() { return new byte[]{ 0x0c, 0x00 }; }
    public static byte[] reqAuthNonce() { return new byte[]{ 0x2f, 0x01, 0x2b }; }
    public static byte[] reqAuthenticate(byte[] enc16) {
        byte[] p = new byte[17]; p[0] = 0x2d; System.arraycopy(enc16, 0, p, 1, 16);
        return frame(0x2f, p);
    }
    public static byte[] reqSetAuthKey(byte[] key16) { return frame(0x24, key16); }
    public static byte[] reqHardwareId() { return new byte[]{ 0x18, 0x03, 0x18, 0x00, 0x10 }; }
    public static byte[] reqSetNotification(int flags) { return new byte[]{ 0x1c, 0x01, (byte) flags }; }
    public static byte[] reqStreamSubscribe() { return new byte[]{ 0x16, 0x01, 0x02 }; }
    public static byte[] reqParamRead(int id) { return new byte[]{ 0x2f, 0x02, 0x20, (byte) id }; }
    public static byte[] reqSetFeatureMode(int feature, int mode) { return new byte[]{ 0x2f, 0x03, 0x22, (byte) feature, (byte) mode }; }
    public static byte[] reqSetFeatureSubscription(int feature, int mode) { return new byte[]{ 0x2f, 0x03, 0x26, (byte) feature, (byte) mode }; }
    /* Live heart rate at rest, for a breathing session (0.51): daytime HR switched to "connected live" and subscribed, re-sent every 15 seconds because
       the ring drops back after about 20; it then sends one 2f .. 28 02 frame per beat (reference project
       live_heart_rate). Not for workouts: it is the ring's reading for a still hand. */
    public static final int FEATURE_DAYTIME_HR = 0x02, FEATURE_EXERCISE_HR = 0x03, MODE_AUTOMATIC = 1, MODE_REQUESTED = 2, MODE_LIVE = 3, SUB_OFF = 0, SUB_LATEST = 2;
    public static final long LIVE_BURST_MS = 15000;
    /* One live beat: { bpm, ibi ms }, or null when the packet is something else or the beat isn't valid. */
    public static int[] liveBeat(Packet p) {
        if (p.tag != 0x2f || p.payload.length < 8 || (p.payload[0] & 0xff) != 0x28 || (p.payload[1] & 0xff) != FEATURE_DAYTIME_HR) return null;
        int lo = p.payload[6] & 0xff, hi = p.payload[7] & 0xff, ibi = ((hi & 0x0f) << 8) | lo;
        if (((hi >> 4) & 0x0f) != 1 || ibi < 300 || ibi > 2000) return null;
        return new int[]{ Math.round(60000f / ibi), ibi };
    }
    /* The middle of the last beats, so one missed or doubled beat never becomes a heart rate. Says nothing (0) until
       at least 4 beats came within 15 seconds and three in four of the last 8 are close to their middle. */
    public static final class Beats {
        private final java.util.ArrayDeque<long[]> last = new java.util.ArrayDeque<long[]>();
        public int add(int ibi, long atMs) {
            last.addLast(new long[]{ atMs, ibi });
            while (last.size() > 8 || atMs - last.peekFirst()[0] > 15000) last.removeFirst();
            int n = last.size(), near = 0, i = 0;
            if (n < 4) return 0;
            long[] v = new long[n];
            for (long[] b : last) v[i++] = b[1];
            java.util.Arrays.sort(v);
            double mid = (v[(n - 1) / 2] + v[n / 2]) / 2.0;
            for (long x : v) if (Math.abs(x - mid) <= mid * 0.2) near++;
            return near * 4 >= n * 3 ? (int) Math.round(60000 / mid) : 0;
        }
    }

    /* Workout heart rate (0.125): the ring's own exercise measurement, which works heart rate out from the light signal
       and the hand's movement together. The workout's kind and the person's resting and maximum heart rate are written
       first, then the feature is set to "requested" (reference project exercise_start). The ring sends nothing by
       itself; its newest value is asked for (reference project feature_latest). */
    public static byte[] reqWorkoutHr(int activity, int rest, int max) {
        return new byte[]{ 0x2f, 0x07, 0x29, FEATURE_EXERCISE_HR, (byte) (activity & 0xff), (byte) ((activity >> 8) & 0xff), (byte) rest, 50, (byte) max };
    }
    public static byte[] reqFeatureLatest(int feature) { return new byte[]{ 0x2f, 0x02, 0x24, (byte) feature }; }
    /* Heart rate in a reply to reqFeatureLatest(FEATURE_EXERCISE_HR), or 0 when the ring has none yet. */
    public static int workoutBpm(Packet p) {
        if (p == null || p.tag != 0x2f || p.payload.length < 12 || p.u8(0) != 0x25 || p.u8(1) != FEATURE_EXERCISE_HR || p.u8(2) != 0) return 0;
        int bpm = p.u8(11);
        return bpm >= 30 && bpm <= 230 ? bpm : 0;
    }
    /* Whether the ring said yes: result byte 0 in the reply to a feature's settings (0x2a) or its mode (0x23). */
    public static boolean accepted(Packet p) { return p != null && p.payload.length > 2 && p.u8(2) == 0; }
    public static byte[] reqDataFlush() { return new byte[]{ 0x28, 0x01, 0x00 }; }
    /* Wipes the ring back to its factory state: key, Bluetooth pairings and stored readings.
       Only for the owner's explicit "hand the ring back" action. The ring usually resets without answering. */
    public static byte[] reqFactoryReset() { return new byte[]{ 0x1a, 0x00 }; }
    public static byte[] reqSyncTime(long unixSeconds, int tzHalfHours) {
        byte[] p = new byte[9];
        for (int i = 0; i < 8; i++) p[i] = (byte) ((unixSeconds >>> (8 * i)) & 0xff);
        p[8] = (byte) tzHalfHours;
        return frame(0x12, p);
    }
    public static byte[] reqGetEvent(long startDs, int max) {
        byte[] p = new byte[9];
        for (int i = 0; i < 4; i++) p[i] = (byte) ((startDs >>> (8 * i)) & 0xff);
        p[4] = (byte) max;
        p[5] = p[6] = p[7] = p[8] = (byte) 0xff; // flags = -1
        return frame(0x10, p);
    }

    /* The same history in large batches, delta-coded, on rings that know it (reference project req_ext_get_event):
       up to 65535 events a request instead of 255, so far fewer round trips. startDs is ring time as above. */
    public static byte[] reqExtGetEvent(long startDs, int max) {
        byte[] p = new byte[12];
        long ms = startDs * 100;
        p[0] = 0x41; // p[1] = 0: the normal history buffer
        for (int i = 0; i < 8; i++) p[2 + i] = (byte) ((ms >>> (8 * i)) & 0xff);
        p[10] = (byte) (max & 0xff); p[11] = (byte) ((max >> 8) & 0xff);
        return frame(0x2f, p);
    }

    /* Feature ids switched to automatic after pairing: real steps first, then exercise HR, SpO2, daytime HR. */
    public static final int[] CAPTURE_FEATURES = { 0x0b, 0x03, 0x04, 0x02 };

    /* ---------- auth ---------- */
    public static byte[] encryptNonce(byte[] key16, byte[] nonce) throws Exception {
        Cipher c = Cipher.getInstance("AES/ECB/PKCS5Padding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key16, "AES"));
        byte[] out = c.doFinal(nonce);
        byte[] first = new byte[16];
        System.arraycopy(out, 0, first, 0, 16);
        return first;
    }

    /* Nonce reply: 0x2f with ext 0x2c, nonce in payload[1..]. */
    public static byte[] findNonce(List<Packet> ps) {
        for (Packet p : ps) if (p.tag == 0x2f && p.ext() == 0x2c && p.payload.length > 1) {
            byte[] n = new byte[p.payload.length - 1];
            System.arraycopy(p.payload, 1, n, 0, n.length);
            return n;
        }
        return null;
    }

    /* Auth reply: 0x2f ext 0x2e, result at payload[1]. -1 when missing. */
    public static int findAuthResult(List<Packet> ps) {
        for (Packet p : ps) if (p.tag == 0x2f && p.ext() == 0x2e && p.payload.length > 1) return p.u8(1);
        return -1;
    }

    public static String authMessage(int code) {
        switch (code) {
            case 0: return "ok";
            case 1: return "The ring did not accept Lumen's key.";
            case 2: return "The ring is in factory reset. Pair it first.";
            case 3: return "The ring belongs to another app. Reset it before pairing with Lumen.";
            default: return "The ring did not answer the sign-in.";
        }
    }

    public static Packet find(List<Packet> ps, int tag) {
        for (Packet p : ps) if (p.tag == tag) return p;
        return null;
    }

    public static Packet findExt(List<Packet> ps, int ext) {
        for (Packet p : ps) if (p.tag == 0x2f && p.ext() == ext) return p;
        return null;
    }

    /* ---------- history ---------- */
    public static final class Batch {
        public final List<Event> events = new ArrayList<Event>();
        public long bytesLeft = -1; // -1: no summary, the link probably dropped mid-batch
        public long nextCursor;
        public int rejected, replayed;
        public boolean progressed(long previous) { return !events.isEmpty() && nextCursor > previous; }
        /* A small batch after the ring said nothing is left: its live tail, not a backlog. */
        public boolean tail(long previous) { return progressed(previous) && bytesLeft == 0 && events.size() < TAIL_BATCH_EVENTS; }
        /* How many events the ring says it sent and how many arrived. Fewer means some were lost on the way. */
        public int said = -1, got;
        /* False when a large batch did not decode to the last byte, or the ring refused it: none of it is used. */
        public boolean whole = true;
        public boolean missing() { return said > got; }
    }

    static long u32(byte[] b, int o) {
        return (b[o] & 0xffL) | ((b[o + 1] & 0xffL) << 8) | ((b[o + 2] & 0xffL) << 16) | ((b[o + 3] & 0xffL) << 24);
    }

    /* Collect the events and the 0x11 summary of one GetEvent batch, then drop
       replayed and impossible events (reference project validate_batch). */
    public static Batch decodeBatch(List<Packet> packets, long start) {
        Batch b = new Batch();
        List<Event> raw = new ArrayList<Event>();
        for (Packet p : packets) {
            if (p.tag == 0x11 && p.payload.length >= 6) { b.bytesLeft = u32(p.payload, 2); b.said = p.u8(0); }
            else if (p.tag >= HISTORY_EVENT_PREFIX && p.payload.length >= 4) {
                byte[] body = new byte[p.payload.length - 4];
                System.arraycopy(p.payload, 4, body, 0, body.length);
                raw.add(new Event(p.tag, u32(p.payload, 0), body));
            }
        }
        b.got = raw.size();
        return checked(b, raw, start);
    }

    /* The same for a large batch (reqExtGetEvent). Its 0x43 packets carry length-prefixed bundles, split anywhere, of
       events: control | tag | length | time | body. The first time in a bundle is in milliseconds, later ones are what
       to add. The body is the one a normal batch gives (reference project ExtEventEnvelopeParser). One lost packet
       would shift everything after it into nonsense that can still look like events, so unlike the reference project
       a batch that is not whole to the last byte, or whose count is not the ring's, is marked and never used. */
    public static Batch decodeExtBatch(List<Packet> packets, long start) {
        Batch b = new Batch();
        List<Event> raw = new ArrayList<Event>();
        java.io.ByteArrayOutputStream all = new java.io.ByteArrayOutputStream();
        int result = -1;
        for (Packet p : packets) {
            if (p.tag != 0x2f) continue;
            if (p.ext() == 0x43) all.write(p.payload, 1, p.payload.length - 1);
            else if (p.ext() == 0x42 && p.payload.length >= 10) { b.said = p.u8(1) | (p.u8(2) << 8); b.bytesLeft = u32(p.payload, 4); result = p.u8(9); }
        }
        byte[] d = all.toByteArray();
        int i = 0;
        long last = -1, lastMs = -1;
        boolean ok = result == 0;
        while (ok && i < d.length) {
            int end = i + 2 > d.length ? -1 : i + 2 + ((d[i] & 0xff) | ((d[i + 1] & 0xff) << 8));
            if (end < 0 || end > d.length) { ok = false; break; }
            i += 2;
            long ms = -1;
            while (i < end) {
                int tag = i + 3 > end ? 0 : d[i + 1] & 0xff, stop = i + 3 > end ? end + 1 : i + 3 + (d[i + 2] & 0xff);
                if (tag < HISTORY_EVENT_PREFIX || stop > end) { ok = false; break; }
                int at = i + 3, shift = 0;
                long v = 0;
                boolean done = false;
                while (at < stop && shift < 63) { int x = d[at++] & 0xff; v |= (long) (x & 0x7f) << shift; shift += 7; if (x < 0x80) { done = true; break; } }
                if (!done) { ok = false; break; }
                ms = ms >= 0 && v < 100000000L ? ms + v : v;
                long ts = ms / 100;
                // A normal batch gives readings written in one burst times a tenth of a second apart, so none share one.
                if (last >= 0 && ms >= lastMs && ts <= last) ts = ms > lastMs ? last + 1 : last;
                last = ts; lastMs = ms;
                byte[] body = new byte[stop - at];
                System.arraycopy(d, at, body, 0, body.length);
                raw.add(new Event(tag, ts, body));
                i = stop;
            }
        }
        b.got = raw.size();
        b.whole = ok && b.said == b.got;
        if (!b.whole) return b;
        checked(b, raw, start);
        if (b.rejected > 0) b.whole = false;
        return b;
    }

    static boolean same(Event a, Event b) { return a.tag == b.tag && a.ts == b.ts && java.util.Arrays.equals(a.body, b.body); }

    /* How many events at the start of next are the last ones of held again: the part to leave out where two batches meet. */
    public static int overlap(List<Event> held, List<Event> next) {
        for (int k = Math.min(held.size(), next.size()); k > 0; k--) {
            int i = 0;
            while (i < k && same(held.get(held.size() - k + i), next.get(i))) i++;
            if (i == k) return k;
        }
        return 0;
    }

    /* Where the burst of readings that ends a list begins. Asking for a large batch from inside a burst would give the
       rest of it other times than a normal batch, or miss it, so batches only meet where there is a gap. */
    public static int burst(List<Event> l) {
        int i = l.size() - 1;
        while (i > 0 && Math.abs(l.get(i).ts - l.get(i - 1).ts) <= 1) i--;
        return i;
    }

    /* Null when a large batch holds exactly what a normal one did, times included, over the stretch both cover, and that
       is long enough to tell. Otherwise what differed, for the ring log. */
    public static String differs(List<Event> normal, List<Event> large) {
        String why = "nothing in common";
        for (int from = 0; from < large.size() && !normal.isEmpty(); from++) {
            Event f = normal.get(0), g = large.get(from);
            if (f.tag != g.tag || !java.util.Arrays.equals(f.body, g.body)) continue;
            int n = Math.min(normal.size(), large.size() - from), i = 0;
            while (i < n && same(normal.get(i), large.get(from + i))) i++;
            if (i == n) return n >= 100 ? null : "only " + n + " in common";
            f = normal.get(i); g = large.get(from + i);
            why = "at " + i + " of " + n + ": kind " + Integer.toHexString(f.tag) + " and " + Integer.toHexString(g.tag) + ", " + (g.ts - f.ts) + " apart in time";
            if (i > 0) return why;
        }
        return why;
    }

    private static Batch checked(Batch b, List<Event> raw, long start) {
        long anchor = -1, max = start;
        if (start != 0) anchor = start;
        else {
            List<Long> ts = new ArrayList<Long>();
            for (Event e : raw) if (e.ts <= MAX_PLAUSIBLE_RING_DS) ts.add(e.ts);
            if (!ts.isEmpty()) {
                java.util.Collections.sort(ts);
                long median = ts.get(ts.size() / 2);
                for (long t : ts) if (median - t <= MAX_CURSOR_ADVANCE_DS) { anchor = t; break; }
            }
        }
        long minAllowed = start == 0 ? anchor : -1;
        for (Event e : raw) {
            if (e.ts < start) { b.replayed++; continue; }
            if (start == 0 && e.ts > MAX_PLAUSIBLE_RING_DS) { b.rejected++; continue; }
            if (minAllowed >= 0 && e.ts < minAllowed) { b.rejected++; continue; }
            if (anchor >= 0 && e.ts > anchor + MAX_CURSOR_ADVANCE_DS) { b.rejected++; continue; }
            anchor = anchor < 0 ? e.ts : Math.max(anchor, e.ts);
            max = Math.max(max, e.ts);
            b.events.add(e);
        }
        b.nextCursor = b.events.isEmpty() ? start : max + 1;
        return b;
    }

    public static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) { sb.append(Character.forDigit((x >> 4) & 0xf, 16)); sb.append(Character.forDigit(x & 0xf, 16)); }
        return sb.toString();
    }

    public static byte[] unhex(String s) {
        byte[] b = new byte[s.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        return b;
    }
}
