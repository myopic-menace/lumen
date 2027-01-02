package android.bluetooth;

import com.ev.lumen.RingProto;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/* A pretend phone radio and pretend rings for RingLinkSim: just enough of Android's Bluetooth for RingLink to run
   against, with rings that speak the protocol and take about as long as real ones over each step. The delays are
   estimates, there to compare one version of RingLink with another, not measurements of any ring. */
public final class Sim {
    private Sim() { }
    public static final java.util.concurrent.ScheduledExecutorService radio = java.util.concurrent.Executors.newSingleThreadScheduledExecutor(
        new java.util.concurrent.ThreadFactory() { public Thread newThread(Runnable r) { Thread t = new Thread(r, "radio"); t.setDaemon(true); return t; } });
    public static final List<Ring> rings = new java.util.concurrent.CopyOnWriteArrayList<Ring>();
    public static final Map<String, Integer> bonds = new java.util.concurrent.ConcurrentHashMap<String, Integer>();
    public static volatile boolean on = true;
    public static volatile int connects, live, scans, refuse, scanFail;
    /* How long the person takes to tap Pair, a connection takes once the ring is heard, and a ring takes to show
       itself again after a link closes. */
    public static volatile long tapMs = 2500, connectMs = 600, reAdvMs = 800;
    private static final long T0 = System.nanoTime();
    public static long now() { return (System.nanoTime() - T0) / 1000000L; }
    public static volatile Throwable crash;

    public static void after(long ms, final Runnable r) {
        radio.schedule(new Runnable() { public void run() { try { r.run(); } catch (Throwable e) { crash = e; e.printStackTrace(); } } }, Math.max(0, ms), TimeUnit.MILLISECONDS);
    }
    public static void reset() {
        for (Ring r : rings) r.visible = false;
        rings.clear(); bonds.clear(); on = true; connects = live = scans = refuse = scanFail = 0; tapMs = 2500; connectMs = 600; reAdvMs = 800;
    }
    static boolean bonded(String a) { Integer s = a == null ? null : bonds.get(a.toUpperCase()); return s != null && s == BluetoothDevice.BOND_BONDED; }
    /* The ring an address reaches right now: the one showing it, or the one the phone paired under it. */
    public static Ring at(String a) {
        for (Ring r : rings) if (a.equalsIgnoreCase(r.addr) || (r.bondAddr != null && a.equalsIgnoreCase(r.bondAddr) && bonded(r.bondAddr))) return r;
        return null;
    }
    /* The ring drops its link, as when it is carried out of range. */
    public static void lose(final Ring r) {
        after(0, new Runnable() { public void run() {
            BluetoothGatt g = r.link;
            if (g == null) return;
            r.unlink(g);
            g.cb.onConnectionStateChange(g, 8, BluetoothProfile.STATE_DISCONNECTED);
        } });
    }

    static void connect(final BluetoothGatt g, final Ring r, final long began) {
        if (g.closed) return;
        if (refuse > 0) { refuse--; after(300, new Runnable() { public void run() { if (!g.closed) g.cb.onConnectionStateChange(g, 133, BluetoothProfile.STATE_DISCONNECTED); } }); return; }
        if (r != null && r.visible && r.link == null && now() >= r.readyAt) {
            after(connectMs, new Runnable() { public void run() {
                if (g.closed) return;
                if (!r.visible || r.link != null) { connect(g, r, began); return; }
                r.link = g; g.ring = r; live++;
                g.cb.onConnectionStateChange(g, 0, BluetoothProfile.STATE_CONNECTED);
            } });
            return;
        }
        // Android gives up on a direct connection by itself after 30 seconds.
        if (now() - began > 30000) { g.cb.onConnectionStateChange(g, 133, BluetoothProfile.STATE_DISCONNECTED); return; }
        after(50, new Runnable() { public void run() { connect(g, r, began); } });
    }

    public static final class Ring {
        public volatile String addr, bondAddr, name = "Ring";
        public volatile boolean service = true, maker = true, ring5 = true, visible = true, aCase = false, listed = false;
        public volatile byte[] key; // null: factory reset
        public volatile long readyAt;
        public volatile int advEveryMs = 400, firstAdvMs = 250, battery = 81;
        public final List<byte[]> history = new ArrayList<byte[]>(); // tag, length, time (4 bytes), body
        public volatile BluetoothGatt link;
        public final List<String> asked = java.util.Collections.synchronizedList(new ArrayList<String>());
        /* Its workout heart rate: refused, none yet (0), or a value; frozen repeats one reply; drop ends the mode or the link. */
        public volatile boolean noWorkout = false, frozen = false;
        public volatile int bpm = 0, mode3 = 1, tick = 0;
        /* The kind of workout it was told, and the only kind it gives a number for (0: any). */
        public volatile int kind = -1, only = 0;
        public volatile int not = -1; // the one kind it refuses
        public volatile long slow = 0; // how much longer each batch of its history takes
        /* A chest strap instead of a ring: its heart rate (0: off the skin), sent four times a second once asked for. */
        public volatile boolean strap = false;
        void stream(final BluetoothGatt g, final BluetoothGattCharacteristic c) {
            after(250, new Runnable() { public void run() {
                if (g.closed || link != g) return;
                g.cb.onCharacteristicChanged(g, c, new byte[]{ (byte) (bpm > 0 ? 6 : 4), (byte) bpm });
                stream(g, c);
            } });
        }
        public void loseLink() { BluetoothGatt g = link; if (g != null) { unlink(g); g.cb.onConnectionStateChange(g, 8, BluetoothProfile.STATE_DISCONNECTED); } }
        /* large: knows the large history batch. eat: the notification (counted over the ring's life) that is lost on the way.
           dropAt: the one at which the link goes. bent: its large batches hold something else than its normal ones. */
        public volatile boolean large = true, bent = false, hates = false; // hates: lets go of the link when asked for one
        public volatile int notes = 0, eat = -1, dropAt = 0, fastAsked = 0;
        private static long ts(byte[] e) { return (e[2] & 0xffL) | ((e[3] & 0xffL) << 8) | ((e[4] & 0xffL) << 16) | ((e[5] & 0xffL) << 24); }
        public Ring add(int tag, long ts, int... body) {
            byte[] e = new byte[6 + body.length];
            e[0] = (byte) tag; e[1] = (byte) (4 + body.length); for (int i = 0; i < 4; i++) e[2 + i] = (byte) (ts >> (8 * i));
            for (int i = 0; i < body.length; i++) e[6 + i] = (byte) body[i];
            synchronized (history) { history.add(e); }
            return this;
        }
        /* A long night: readings of several kinds, some written in one burst (a tenth of a second apart in a normal batch,
           a thousandth in a large one), some sharing one time. */
        public Ring night(int n, long from) {
            long t = from;
            for (int i = 0; i < n; i++) {
                add(i % 3 == 0 ? 0x80 : i % 3 == 1 ? 0x6f : 0x61, t, i & 255, (i >> 8) & 255, (i >> 16) & 255, 95, 96, 95, 97, 96);
                t += i % 700 > 660 ? 1 : i % 97 == 0 ? 0 : 23;
            }
            return this;
        }
        private void varint(java.io.ByteArrayOutputStream o, long v) { while (v > 0x7f) { o.write((int) (v & 0x7f) | 0x80); v >>>= 7; } o.write((int) v); }
        private void largeBatch(byte[] q, List<byte[]> out) {
            long startMs = 0; for (int i = 0; i < 8; i++) startMs |= (q[4 + i] & 0xffL) << (8 * i);
            int max = (q[12] & 0xff) | ((q[13] & 0xff) << 8), sent = 0, inBundle = 0;
            long left = 0, ms = -1, was = -10, last = -1;
            java.io.ByteArrayOutputStream all = new java.io.ByteArrayOutputStream(), one = new java.io.ByteArrayOutputStream();
            synchronized (history) {
                for (byte[] e : history) {
                    long t = ts(e);
                    ms = t == was + 1 ? ms + 1 : t == was ? ms : t * 100; was = t;
                    if (ms < startMs) continue;
                    if (sent >= max) { left += e.length; continue; }
                    java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                    varint(b, last < 0 ? ms : ms - last); last = ms;
                    b.write(e, 6, e.length - 6);
                    if (bent) b.write(1);
                    one.write(0x11); one.write(e[0]); one.write(b.size()); one.write(b.toByteArray(), 0, b.size());
                    sent++;
                    if (++inBundle == 12) { all.write(one.size() & 255); all.write(one.size() >> 8); all.write(one.toByteArray(), 0, one.size()); one.reset(); inBundle = 0; last = -1; }
                }
            }
            if (one.size() > 0) { all.write(one.size() & 255); all.write(one.size() >> 8); all.write(one.toByteArray(), 0, one.size()); }
            byte[] d = all.toByteArray();
            for (int i = 0; i < d.length; i += 241) {
                int n = Math.min(241, d.length - i);
                byte[] c = new byte[n + 1]; c[0] = 0x43; System.arraycopy(d, i, c, 1, n);
                out.add(RingProto.frame(0x2f, c));
            }
            out.add(f(0x2f, 0x42, sent & 255, sent >> 8, 0, (int) (left & 255), (int) ((left >> 8) & 255), (int) ((left >> 16) & 255), (int) ((left >> 24) & 255), 0, 0));
        }
        private byte[] nonce;
        private boolean in;

        public Ring(String addr) { this.addr = addr; rings.add(this); }
        public Ring fill(int n, long from) {
            synchronized (history) {
                for (int i = 0; i < n; i++) {
                    long ts = from + 10L * i;
                    history.add(new byte[]{ 0x5d, 10, (byte) ts, (byte) (ts >> 8), (byte) (ts >> 16), (byte) (ts >> 24), 60, 40, 0, 0, 0, 0 });
                }
            }
            return this;
        }
        void unlink(BluetoothGatt g) { if (link == g) { link = null; in = false; readyAt = now() + reAdvMs; live--; } }
        private static byte[] f(int tag, int... p) { byte[] b = new byte[p.length]; for (int i = 0; i < p.length; i++) b[i] = (byte) p[i]; return RingProto.frame(tag, b); }

        /* The notifications a request gets back, in order. */
        List<byte[]> answer(byte[] q) throws Exception {
            asked.add(RingProto.hex(q));
            List<byte[]> out = new ArrayList<byte[]>();
            int tag = q[0] & 0xff;
            if (tag == 0x08) out.add(f(0x09, 2, 1, 0, 2, 1, 3, 1, 0, 1, 9, 3, 41, 0, 0, 0, 0, 0, 0));
            else if (tag == 0x18) { if (ring5 || "1803180010".equals(RingProto.hex(q))) out.add(f(0x19, 'R', '_', '0', ring5 ? '5' : '4')); }
            else if (tag == 0x24) {
                if (key == null) { byte[] k = new byte[16]; System.arraycopy(q, 2, k, 0, 16); key = k; out.add(f(0x25, 0)); }
                else out.add(f(0x25, 1));
            }
            else if (tag == 0x1c) { out.add(f(0x1d, 0)); out.add(f(0x1f, 0x20, 0x08, 0, 0)); }
            else if (tag == 0x12) out.add(f(0x13, 0));
            else if (tag == 0x0c) out.add(in ? f(0x0d, battery) : f(0x2f, 0x2f, 1));
            else if (tag == 0x16) out.add(f(0x17, 0));
            else if (tag == 0x28) out.add(f(0x29, 0));
            else if (tag == 0x1a) { key = null; in = false; }
            else if (tag == 0x2f) {
                int ext = q[2] & 0xff;
                if (ext == 0x2b) {
                    nonce = new byte[15]; new java.util.Random(now()).nextBytes(nonce);
                    byte[] p = new byte[16]; p[0] = 0x2c; System.arraycopy(nonce, 0, p, 1, 15);
                    out.add(RingProto.frame(0x2f, p));
                } else if (ext == 0x2d) {
                    int res = 2;
                    if (key != null && nonce != null) {
                        byte[] want = RingProto.encryptNonce(key, nonce), got = new byte[16];
                        System.arraycopy(q, 3, got, 0, 16);
                        res = java.util.Arrays.equals(want, got) ? 0 : 1;
                    }
                    in = res == 0;
                    out.add(f(0x2f, 0x2e, res));
                }
                else if (!in) out.add(f(0x2f, 0x2f, 1));
                else if (ext == 0x41) { if (hates) Sim.lose(this); else if (large) largeBatch(q, out); }
                else if (ext == 0x29) { kind = (q[4] & 0xff) | ((q[5] & 0xff) << 8); out.add(f(0x2f, 0x2a, q[3], noWorkout || kind == not ? 1 : 0)); }
                else if (ext == 0x24) { if (!frozen) tick++; out.add(f(0x2f, 0x25, q[3], mode3 == 2 ? 0 : 2, 2, 2, tick & 0xff, 0, 5, 16, 0, 29, only == 0 || only == kind ? bpm : 0, 0, 0, 0)); }
                else if (ext == 0x20 && q[3] == 3) out.add(f(0x2f, 0x21, 3, mode3, 0, 0, 0));
                else if (ext == 0x22) { if (q[3] == 3) mode3 = q[4]; out.add(f(0x2f, 0x23, q[3], 0)); }
                else if (ext == 0x26) out.add(f(0x2f, 0x27, q[3], 0));
                else if (ext == 0x20) { if (ring5) out.add(f(0x2f, 0x21, q[3], 0, 0, 0, 1)); }
            }
            else if (tag == 0x10 && in) {
                long cur = (q[2] & 0xffL) | ((q[3] & 0xffL) << 8) | ((q[4] & 0xffL) << 16) | ((q[5] & 0xffL) << 24);
                int max = q[6] & 0xff, sent = 0;
                long left = 0;
                java.io.ByteArrayOutputStream note = new java.io.ByteArrayOutputStream();
                synchronized (history) {
                    for (byte[] e : history) {
                        long ts = (e[2] & 0xffL) | ((e[3] & 0xffL) << 8) | ((e[4] & 0xffL) << 16) | ((e[5] & 0xffL) << 24);
                        if (ts < cur) continue;
                        if (sent >= max) { left += e.length; continue; }
                        if (note.size() + e.length > 244) { out.add(note.toByteArray()); note.reset(); }
                        note.write(e, 0, e.length);
                        sent++;
                    }
                }
                if (note.size() > 0) out.add(note.toByteArray());
                out.add(f(0x11, sent, 0, (int) (left & 0xff), (int) ((left >> 8) & 0xff), (int) ((left >> 16) & 0xff), (int) ((left >> 24) & 0xff)));
            }
            return out;
        }
    }
}
