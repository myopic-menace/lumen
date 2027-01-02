package com.ev.lumen;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Build;
import android.os.ParcelUuid;
import android.os.SystemClock;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/* Talks to the ring over Bluetooth LE. Every method blocks, so call it off the main thread.
   Protocol from Th0rgal's open ring protocol project (MIT). Lumen never sends the
   ring's firmware commands, and sends its factory reset only from handBack(), which the
   owner has to ask for and confirm. */
@SuppressLint("MissingPermission")
final class RingLink {
    interface Progress { void step(String msg); }

    static final String KEY = "ring_key";
    // One ring conversation at a time across the app and the morning background read.
    static final java.util.concurrent.atomic.AtomicBoolean BUSY = new java.util.concurrent.atomic.AtomicBoolean(false);
    static final long QUIET_MS = 1500, DRAIN_QUIET_MS = 6000;
    /* How long one connection attempt may stay unanswered, how long a search for a ring Lumen has paired runs
       (25 seconds for a new one), and how long a search keeps looking after the first ring it sees, so a second ring
       nearby still shows up before anything is set up. Not final: the simulated ring test shortens them. */
    static long CONNECT_MS = 20000, FIND_MS = 20000, NEW_FIND_MS = 25000, SCAN_SETTLE_MS = 1600;

    private final Context ctx;
    private final Progress progress;
    private volatile BluetoothGatt gatt;
    private volatile boolean disconnected;
    private volatile int connectionAttempt;
    private BluetoothGattCharacteristic writeChar;
    private volatile boolean signedIn;
    private final LinkedBlockingQueue<byte[]> notes = new LinkedBlockingQueue<byte[]>();
    private final LinkedBlockingQueue<int[]> ops = new LinkedBlockingQueue<int[]>();
    private static final int OP_CONN = 1, OP_MTU = 2, OP_SVC = 3, OP_DESC = 4, OP_WRITE = 5;

    RingLink(Context c, Progress p) { ctx = c.getApplicationContext(); progress = p; }

    private void say(String msg) { trace(ctx, msg); progress.step(msg); }

    /* ---------- ring log ----------
       A plain record of what each pairing and sync did, for working out a failure afterwards: the steps, Android's
       status codes, the kinds and sizes of the messages exchanged and how many readings came. Never the key, never a
       reading's contents, never the ring's full address. Kept to the last 200 KB, on the phone, until shared by hand. */
    static synchronized void trace(Context c, String msg) {
        try {
            File f = new File(dir(c), "trace.txt");
            if (f.length() > 200 * 1024) {
                String all = App.readFile(f);
                if (all != null) try (Writer w = new OutputStreamWriter(new FileOutputStream(f), StandardCharsets.UTF_8)) { w.write(all.substring(all.length() / 2)); }
            }
            try (Writer w = new OutputStreamWriter(new FileOutputStream(f, true), StandardCharsets.UTF_8)) { w.write(App.stamp() + " " + msg + "\n"); }
        } catch (Exception ignored) { }
    }
    private boolean hush = false; // while a workout asks for its heart rate every 2 seconds
    private void t(String msg) { if (!hush) trace(ctx, "  " + msg); }
    private static String kinds(List<RingProto.Packet> ps) {
        if (ps.size() > 12) return ps.size() + " packets, last " + kind(ps.get(ps.size() - 1));
        StringBuilder sb = new StringBuilder();
        for (RingProto.Packet p : ps) sb.append(sb.length() > 0 ? " " : "").append(kind(p));
        return sb.length() == 0 ? "nothing" : sb.toString();
    }
    private static String kind(RingProto.Packet p) {
        String k = Integer.toHexString(p.tag) + (p.tag == 0x2f && p.payload.length > 0 ? "/" + Integer.toHexString(p.ext()) : "") + "(" + p.payload.length + ")";
        // Status bytes of the answers that carry one; never event contents or the sign-in exchange.
        if (p.tag == 0x25 && p.payload.length > 0) k += "=" + p.u8(0);
        if (p.tag == 0x2f && (p.ext() == 0x2e || p.ext() == 0x23) && p.payload.length > 1) k += "=" + p.u8(p.payload.length > 2 && p.ext() == 0x23 ? 2 : 1);
        if (p.tag == 0x2f && p.ext() == 0x2f && p.payload.length > 1) k += "=" + p.u8(1);
        return k;
    }

    /* 0.75: how long each part of a pairing or sync took, as one line of the ring log ("timing: find 2.1 s, connect
       1.3 s, ..."), so a slow one can be told from the log instead of guessed at. */
    private long lapFrom, lapAt;
    private final StringBuilder laps = new StringBuilder();
    private void lapStart() { lapFrom = lapAt = SystemClock.elapsedRealtime(); laps.setLength(0); }
    private void lap(String what) {
        long now = SystemClock.elapsedRealtime();
        laps.append(laps.length() > 0 ? ", " : "").append(what).append(' ').append(RingProto.secs(now - lapAt));
        lapAt = now;
    }
    private void lapEnd() {
        if (lapFrom == 0) return;
        t("timing: " + (laps.length() > 0 ? laps + ", " : "") + "total " + RingProto.secs(SystemClock.elapsedRealtime() - lapFrom));
        lapFrom = 0;
    }

    /* 0.75: the link a pairing has just built is kept for the sync that follows it. Closing it and connecting again
       a moment later cost several seconds, and a ring that has only just let go often misses that first attempt.
       Only a link that is still up and signed in is handed on; MainActivity closes one nobody took. */
    private static RingLink warm;
    private boolean ready() { return gatt != null && !disconnected && signedIn; }
    static RingLink takeWarm() {
        RingLink w;
        synchronized (RingLink.class) { w = warm; warm = null; }
        if (w != null && !w.ready()) { w.close(); w = null; }
        return w;
    }
    static void dropWarm() {
        RingLink w;
        synchronized (RingLink.class) { w = warm; warm = null; }
        if (w != null) { trace(w.ctx, "  link from pairing closed unused"); w.close(); }
    }

    /* ---------- files kept for the ring ---------- */
    static File dir(Context c) { File d = new File(c.getFilesDir(), "ring"); d.mkdirs(); return d; }
    static File eventsFile(Context c) { return new File(dir(c), "events.txt"); }
    /* Held while events.txt is added to, and while it is written anew: readings added in between would be lost, and the
       ring is never asked for them again. */
    private static final Object EVENTS = new Object();
    /* The end of the readings, some hours of them, for the daytime look at the last half hour. The whole file is two weeks. */
    static String lastEvents(Context c) {
        File f = eventsFile(c);
        if (!f.isFile()) return null;
        try (java.io.RandomAccessFile r = new java.io.RandomAccessFile(f, "r")) {
            byte[] b = new byte[(int) Math.min(512 * 1024, r.length())];
            r.seek(r.length() - b.length);
            r.readFully(b);
            String s = new String(b, StandardCharsets.UTF_8);
            return b.length < r.length() ? s.substring(s.indexOf('\n') + 1) : s;
        } catch (java.io.IOException e) { App.logError(c, "ring last readings: " + e.getMessage()); return null; }
    }
    static String read(Context c, String name) { String s = App.readFile(new File(dir(c), name)); return s == null ? null : s.trim(); }
    static void write(Context c, String name, String v) throws Exception {
        File f = new File(dir(c), name), tmp = new File(dir(c), name + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(v.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new java.io.IOException("Could not save " + name);
    }
    /* The charge, and the last 80 of them with their times, for how fast it runs down (RingPower). */
    static void charge(Context c, int pct) throws Exception {
        write(c, "battery", String.valueOf(pct));
        if (pct < 0) return;
        String s = read(c, "batteryLog");
        String[] l = s == null || s.isEmpty() ? new String[0] : s.split("\n");
        StringBuilder sb = new StringBuilder();
        for (int i = Math.max(0, l.length - 79); i < l.length; i++) sb.append(l[i]).append('\n');
        try { write(c, "batteryLog", sb.append(System.currentTimeMillis() / 1000).append(' ').append(pct).toString()); } catch (Exception ignored) { } // only a guess is lost
    }
    static long cursor(Context c) { try { return Long.parseLong(read(c, "cursor")); } catch (Exception e) { return 0; } }

    static boolean paired(Context c) {
        return Secrets.has(c, KEY) && (read(c, "paired") != null
                || read(c, "battery") != null || read(c, "lastSync") != null);
    }

    static void forget(Context c) throws Exception {
        dropWarm();
        Secrets.put(c, KEY, null);
        File[] l = dir(c).listFiles();
        // The raw archive is the owner's readings, not pairing state: its folder is left alone.
        if (l != null) for (File f : l) if (!f.isDirectory() && !f.getName().equals("trace.txt")) f.delete();
    }

    /* ---------- raw archive ----------
       Every event the ring sends, including the ones keep() drops from events.txt, in the same line format,
       gzipped, one file per phone day of the sync (ring/raw/raw-YYYYMMDD.gz). Lumen itself doesn't read it: it is kept so
       nights can be worked out again later from the full readings (sleep stages on rings that leave staging to
       the phone). It leaves the phone only when its owner saves it (readings()), and a failure to write it never fails a sync. */
    static final long RAW_KEEP_DAYS = 400, RAW_MIN_FREE = 200L * 1024 * 1024;
    static File rawDir(Context c) { File d = new File(dir(c), "raw"); d.mkdirs(); return d; }
    static String rawName(long now) {
        java.util.Calendar k = java.util.Calendar.getInstance(); k.setTimeInMillis(now);
        return String.format(java.util.Locale.ROOT, "raw-%04d%02d%02d.gz", k.get(java.util.Calendar.YEAR), k.get(java.util.Calendar.MONTH) + 1, k.get(java.util.Calendar.DAY_OF_MONTH));
    }
    static void rawAppend(Context c, String lines) {
        if (lines == null || lines.isEmpty()) return;
        try {
            File d = rawDir(c);
            if (d.getUsableSpace() < RAW_MIN_FREE) return;
            // Each write is its own gzip member; members one after another are still one valid gzip file.
            try (FileOutputStream o = new FileOutputStream(new File(d, rawName(System.currentTimeMillis())), true)) {
                java.util.zip.GZIPOutputStream z = new java.util.zip.GZIPOutputStream(o);
                z.write(lines.getBytes(StandardCharsets.UTF_8));
                z.finish(); o.flush(); o.getFD().sync();
                z.close();
            }
        } catch (Exception e) { App.logError(c, "ring raw archive: " + e.getMessage()); }
    }
    /* The last `days` days of the archive and the readings Lumen works from, as one zip. Returns how many files went in.
       The ring's key and address are in neither. */
    static int readings(Context c, java.io.OutputStream out, int days) throws Exception {
        String from = rawName(System.currentTimeMillis() - days * 86400000L);
        java.util.List<File> l = new java.util.ArrayList<>();
        File ev = eventsFile(c); if (ev.length() > 0) l.add(ev);
        File[] raw = rawDir(c).listFiles();
        if (raw != null) { java.util.Arrays.sort(raw); for (File f : raw) if (f.getName().matches("raw-\\d{8}\\.gz") && f.getName().compareTo(from) >= 0) l.add(f); }
        try (java.util.zip.ZipOutputStream z = new java.util.zip.ZipOutputStream(out)) {
            byte[] b = new byte[65536];
            for (File f : l) {
                z.putNextEntry(new java.util.zip.ZipEntry(f.getName()));
                try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { for (int n; (n = in.read(b)) > 0; ) z.write(b, 0, n); }
                z.closeEntry();
            }
        }
        return l.size();
    }
    /* A kind Lumen starts to keep is already in the archive. Once, its readings from the last two weeks go in front of
       events.txt, whole days at a time (ring.js puts events in order and drops doubles; the end of the file, which the
       next sync joins on to, stays as it is). Any failure leaves events.txt as it was. */
    static final String FILLED = "1";
    static void fill(Context c) {
        if (FILLED.equals(read(c, "filled"))) return;
        File ev = eventsFile(c), tmp = new File(ev.getPath() + ".fill");
        try {
            if (ev.length() > 0) {
                if (ev.getUsableSpace() < RAW_MIN_FREE) return;
                long w = 0;
                try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(new java.io.FileInputStream(ev), StandardCharsets.UTF_8))) {
                    for (String l; (l = r.readLine()) != null && w == 0; ) {
                        String[] p = l.split(" ");
                        try { if (p[0].equals("W") && p.length > 1) w = Long.parseLong(p[1]); else if (p[0].equals("E") && p.length > 2) w = Long.parseLong(p[2]); } catch (NumberFormatException ignored) { }
                    }
                }
                String from = rawName(System.currentTimeMillis() - 16 * 86400000L);
                File[] raw = rawDir(c).listFiles();
                if (raw != null) java.util.Arrays.sort(raw);
                int n = 0;
                try (FileOutputStream o = new FileOutputStream(tmp)) {
                    java.io.BufferedOutputStream b = new java.io.BufferedOutputStream(o, 65536);
                    if (raw != null) for (File f : raw) {
                        if (!f.getName().matches("raw-\\d{8}\\.gz") || f.getName().compareTo(from) < 0) continue;
                        // A day cut off while it was written is used up to where it breaks.
                        try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(new java.util.zip.GZIPInputStream(new java.io.FileInputStream(f)), StandardCharsets.UTF_8))) {
                            for (String l; (l = r.readLine()) != null; ) {
                                String[] p = l.split(" ");
                                if (p.length != 4 || !p[0].equals("E")) continue;
                                try { if (!RingProto.added(Integer.parseInt(p[1], 16)) || Long.parseLong(p[2]) < w) continue; } catch (NumberFormatException e) { continue; }
                                b.write((l + "\n").getBytes(StandardCharsets.UTF_8)); n++;
                            }
                        } catch (java.io.EOFException | java.util.zip.ZipException e) { App.logError(c, "ring fill " + f.getName() + ": " + e.getMessage()); }
                    }
                    try (java.io.FileInputStream in = new java.io.FileInputStream(ev)) { byte[] x = new byte[65536]; for (int k; (k = in.read(x)) > 0; ) b.write(x, 0, k); }
                    b.flush(); o.getFD().sync();
                }
                if (!tmp.renameTo(ev)) throw new java.io.IOException("Could not save ring data");
                trace(c, "  " + n + " older readings of new kinds added from the archive");
            }
            write(c, "filled", FILLED);
        } catch (Exception e) { tmp.delete(); App.logError(c, "ring fill: " + e.getMessage()); }
    }
    static void rawPrune(Context c) {
        try {
            String oldest = rawName(System.currentTimeMillis() - RAW_KEEP_DAYS * 86400000L);
            File[] l = rawDir(c).listFiles();
            if (l != null) for (File f : l) if (f.getName().matches("raw-\\d{8}\\.gz") && f.getName().compareTo(oldest) < 0) f.delete();
        } catch (Exception e) { App.logError(c, "ring raw prune: " + e.getMessage()); }
    }

    /* ---------- Bluetooth plumbing ---------- */
    private BluetoothAdapter adapter() throws Exception {
        BluetoothManager m = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null) throw new Exception("This phone has no Bluetooth.");
        if (!a.isEnabled()) throw new Exception("Bluetooth is off. Turn it on, then try again.");
        return a;
    }

    private BluetoothGattCallback callbacks(final int attempt) {
        // A late callback from a closed GATT must not complete the next connection's operation.
        return new BluetoothGattCallback() {
            private boolean current() { return attempt == connectionAttempt; }
            @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
                trace(ctx, "  link state " + state + " status " + status + (current() ? "" : " (old connection)"));
                if (!current()) return;
                disconnected = state == BluetoothProfile.STATE_DISCONNECTED;
                ops.offer(new int[]{ OP_CONN, status, state });
            }
            @Override public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
                trace(ctx, "  packet size " + mtu + " status " + status);
                if (current()) ops.offer(new int[]{ OP_MTU, status, mtu });
            }
            @Override public void onPhyUpdate(BluetoothGatt g, int tx, int rx, int status) { trace(ctx, "  radio speed " + rx + " status " + status + " (2 = fast)"); }
            @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
                trace(ctx, "  services status " + status);
                if (current()) ops.offer(new int[]{ OP_SVC, status, 0 });
            }
            @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
                if (current()) ops.offer(new int[]{ OP_DESC, status, 0 });
            }
            @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
                if (current()) ops.offer(new int[]{ OP_WRITE, status, 0 });
            }
            @SuppressWarnings("deprecation")
            @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
                byte[] v = c.getValue(); if (current() && v != null) notes.offer(v.clone());
            }
            @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) {
                if (current() && value != null) notes.offer(value.clone());
            }
        };
    }

    /* The link went, or stopped answering, partway. Connecting again and carrying on can still finish the job. */
    private static final class Lost extends Exception { Lost(String m) { super(m); } }

    private Exception linkLost() {
        return new Lost("The ring disconnected. Keep it on the charger near your phone and try again.");
    }

    private int[] waitOp(int type, long ms) throws Exception {
        long end = SystemClock.elapsedRealtime() + ms;
        while (true) {
            giveWay();
            long left = end - SystemClock.elapsedRealtime();
            if (left <= 0) return null;
            int[] o = ops.poll(Math.min(left, SLICE_MS), TimeUnit.MILLISECONDS);
            if (o == null) continue;
            if (o[0] == OP_CONN && o[2] != BluetoothProfile.STATE_CONNECTED && type != OP_CONN)
                throw linkLost();
            if (o[0] == type) return o;
        }
    }

    /* One search that knows the ring either way it shows itself: by its service, or by the maker's company number
       when the advertisement leaves the service out. The charging case carries that number too, with a service of
       its own, and is left out. 0.75: both in one pass. Before, the second way was only tried after the first had
       found nothing for the whole search, 25 seconds while pairing.
       want is the address of the ring Lumen already knows, or null: seeing that ring ends the search at once.
       Otherwise the search runs a moment longer after the first ring, and never guesses between two. */
    BluetoothDevice scan(long ms, final String want) throws Exception {
        BluetoothLeScanner sc = adapter().getBluetoothLeScanner();
        if (sc == null) throw new Exception("Bluetooth is off. Turn it on, then try again.");
        final Map<String, BluetoothDevice> found = new LinkedHashMap<String, BluetoothDevice>();
        final AtomicInteger failure = new AtomicInteger(-1);
        final CountDownLatch observed = new CountDownLatch(1), known = new CountDownLatch(1);
        ScanCallback scb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) {
                BluetoothDevice d = r.getDevice();
                if (d == null) return;
                android.bluetooth.le.ScanRecord rec = r.getScanRecord();
                List<ParcelUuid> us = rec == null ? null : rec.getServiceUuids();
                if (RingProto.isCase(us != null && us.contains(ParcelUuid.fromString(RingProto.CASE_SERVICE)), rec == null ? null : rec.getDeviceName())) return;
                synchronized (found) { found.put(d.getAddress(), d); }
                if (want != null && want.equalsIgnoreCase(d.getAddress())) known.countDown();
                observed.countDown();
            }
            @Override public void onScanFailed(int code) { failure.set(code); known.countDown(); observed.countDown(); }
        };
        List<ScanFilter> f = new ArrayList<ScanFilter>();
        f.add(new ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(RingProto.SERVICE)).build());
        f.add(new ScanFilter.Builder().setManufacturerData(RingProto.MAKER_COMPANY, new byte[0]).build());
        long began = SystemClock.elapsedRealtime();
        sc.startScan(f, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scb);
        try {
            long until = began + ms;
            while (!observed.await(Math.max(0, Math.min(SLICE_MS, until - SystemClock.elapsedRealtime())), TimeUnit.MILLISECONDS) && SystemClock.elapsedRealtime() < until) giveWay();
            if (observed.getCount() == 0 && failure.get() < 0) {
                // Give a second nearby ring time to appear; never guess which to configure.
                known.await(SCAN_SETTLE_MS, TimeUnit.MILLISECONDS);
            }
        } finally { try { sc.stopScan(scb); } catch (Exception ignored) { } }
        if (failure.get() == 6) // ScanCallback.SCAN_FAILED_SCANNING_TOO_FREQUENTLY
            throw new Exception("Android paused Bluetooth scanning after several tries. Wait a minute, then try again.");
        if (failure.get() >= 0)
            throw new Exception("Android couldn't scan for the ring (code " + failure.get() + "). Check Bluetooth and Nearby devices, then retry.");
        synchronized (found) {
            String pick = RingProto.choose(found.keySet(), want);
            t("search: " + found.size() + " found in " + RingProto.secs(SystemClock.elapsedRealtime() - began) + (want == null ? "" : pick != null && pick.equalsIgnoreCase(want) ? ", the known ring among them" : ", the known ring not among them"));
            return pick == null ? null : found.get(pick);
        }
    }

    private void open(BluetoothDevice d) throws Exception {
        ops.clear(); notes.clear();
        disconnected = false;
        gatt = d.connectGatt(ctx, false, callbacks(++connectionAttempt), BluetoothDevice.TRANSPORT_LE);
        if (gatt == null) throw new Exception("Android couldn't start a connection. Turn Bluetooth off and back on, then retry.");
        int[] c = waitOp(OP_CONN, CONNECT_MS);
        if (c == null) throw new NoAnswer();
        if (c[1] != BluetoothGatt.GATT_SUCCESS || c[2] != BluetoothProfile.STATE_CONNECTED)
            throw new Exception("Could not connect to the ring. Put it on its charger next to the phone and try again.");
    }

    /* The whole wait went by without Android reporting anything: the ring isn't answering at this address. */
    private static final class NoAnswer extends Exception {
        NoAnswer() { super("Could not connect to the ring. Put it on its charger next to the phone and try again."); }
    }

    void connect(BluetoothDevice d) throws Exception { connect(d, true); }

    /* again: whether silence is worth a second wait. It is for a ring a search has just seen. For a saved address
       it is not (0.75): the caller looks for the ring instead, which used to start only after two silent waits. */
    private void connect(BluetoothDevice d, boolean again) throws Exception {
        say("Connecting to the ring");
        try { open(d); }
        catch (Exception first) {
            close(); giveWay();
            boolean silent = first instanceof NoAnswer;
            t("first connection " + (silent ? "not answered" : "refused"));
            if (silent && !again) throw first;
            // Android often fails the first attempt to a device it has just seen; one more try usually works.
            say("Connecting to the ring again");
            Thread.sleep(1200);
            open(d);
        }
        lap("connect");

        // Pair at the Bluetooth level before anything else: a reset ring refuses requests on a plain link.
        t("phone pairing state " + d.getBondState() + " (12 = paired, 10 = none)");
        if (d.getBondState() != BluetoothDevice.BOND_BONDED) {
            say("Pairing over Bluetooth. Tap Pair if the phone asks.");
            if (d.getBondState() == BluetoothDevice.BOND_NONE && !d.createBond()
                    && d.getBondState() == BluetoothDevice.BOND_NONE)
                throw new Exception("Android couldn't start pairing. Check Nearby devices and retry.");
            long started = SystemClock.elapsedRealtime();
            boolean sawPrompt = false;
            while (d.getBondState() != BluetoothDevice.BOND_BONDED
                    && SystemClock.elapsedRealtime() - started < 60000) {
                if (disconnected) throw linkLost();
                int state = d.getBondState();
                if (state == BluetoothDevice.BOND_BONDING) sawPrompt = true;
                if (state == BluetoothDevice.BOND_NONE && (sawPrompt || SystemClock.elapsedRealtime() - started > 10000)) break;
                Thread.sleep(100);
            }
            t("phone pairing ended in state " + d.getBondState() + (sawPrompt ? ", prompt seen" : ", no prompt seen"));
            if (d.getBondState() != BluetoothDevice.BOND_BONDED)
                throw new Exception("Bluetooth pairing wasn't completed. Keep Lumen open and accept the Android Pair prompt, then retry.");
            // Let Android finish encrypting the link before the next request.
            Thread.sleep(600);
            if (disconnected) throw linkLost();
            lap("phone pairing");
        }
        gatt.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH);
        // A missing answer here only costs speed, so carry on with the default packet size.
        if (gatt.requestMtu(247) && waitOp(OP_MTU, 5000) == null) App.logError(ctx, "ring: no reply to the packet size request");
        // Bluetooth's faster radio mode, for a sync only. It reaches a little less far, so a link that is lost while it
        // is on is made again without it, and it is left off for the rest of that day.
        if (fast) try { gatt.setPreferredPhy(BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_LE_2M_MASK, BluetoothDevice.PHY_OPTION_NO_PREFERRED); }
            catch (RuntimeException e) { t("faster radio: " + e.getMessage()); }

        // Right after pairing the service list can come back empty or late, so ask up to three times.
        BluetoothGattService svc = null;
        boolean listed = false;
        for (int i = 0; i < 3 && svc == null; i++) {
            if (i > 0) Thread.sleep(700);
            if (disconnected) throw linkLost();
            if (!gatt.discoverServices()) continue;
            int[] s = waitOp(OP_SVC, 15000);
            if (s == null || s[1] != BluetoothGatt.GATT_SUCCESS) continue;
            listed = true;
            svc = gatt.getService(UUID.fromString(RingProto.SERVICE));
            writeChar = svc == null ? null : svc.getCharacteristic(UUID.fromString(RingProto.WRITE));
            if (writeChar == null) svc = null;
        }
        if (svc == null) throw new Exception(listed ? "That device is not a supported ring." : "Could not read the ring's services. Keep it on the charger next to the phone and retry.");
        boolean listening = false;
        say("Setting up ring replies");
        for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
            int p = ch.getProperties();
            boolean notify = (p & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0, indicate = (p & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0;
            if (!notify && !indicate) continue;
            BluetoothGattDescriptor dsc = ch.getDescriptor(UUID.fromString(RingProto.CCCD));
            if (dsc == null) continue;
            byte[] v = notify ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE;
            // Answers come on the ring's reply characteristic. Newer rings have extra ones beside it; one of those
            // declining must not stop a pairing, so only the reply channel itself is required.
            boolean main = ch.getUuid().equals(UUID.fromString(RingProto.NOTIFY));
            if (!gatt.setCharacteristicNotification(ch, true) || !writeDescriptor(dsc, v)) {
                t("replies on " + ch.getUuid().toString().substring(4, 8) + ": could not ask");
                if (main) throw new Exception("Android couldn't enable ring replies. Keep the ring on the charger and retry.");
                continue;
            }
            int[] status = waitOp(OP_DESC, 5000);
            t("replies on " + ch.getUuid().toString().substring(4, 8) + ": status " + (status == null ? "none" : String.valueOf(status[1])));
            if (status == null || status[1] != BluetoothGatt.GATT_SUCCESS) {
                if (main) throw new Exception("The ring didn't confirm its reply channel. Keep it on the charger and retry.");
                continue;
            }
            if (main) listening = true;
        }
        if (!listening) throw new Exception("This ring did not expose a reply channel Lumen can use.");
        lap("services");
    }

    @SuppressWarnings("deprecation")
    private boolean writeDescriptor(BluetoothGattDescriptor d, byte[] v) {
        if (Build.VERSION.SDK_INT >= 33) return gatt.writeDescriptor(d, v) == 0;
        return d.setValue(v) && gatt.writeDescriptor(d);
    }

    @SuppressWarnings("deprecation")
    private boolean put(byte[] req) {
        if (Build.VERSION.SDK_INT >= 33) return gatt.writeCharacteristic(writeChar, req, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == 0;
        writeChar.setValue(req); writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        return gatt.writeCharacteristic(writeChar);
    }

    private void send(byte[] req) throws Exception {
        if (disconnected) throw linkLost();
        if (!put(req)) throw new Lost("Could not send to the ring.");
        int[] w = waitOp(OP_WRITE, 5000);
        if (w == null || w[1] != BluetoothGatt.GATT_SUCCESS) throw new Lost("The ring did not accept a request.");
    }

    interface Done { boolean done(RingProto.Packet p); }

    static Done tag(final int t) { return new Done() { public boolean done(RingProto.Packet p) { return p.tag == t; } }; }
    static Done ext(final int e) { return new Done() { public boolean done(RingProto.Packet p) { return p.tag == 0x2f && p.ext() == e; } }; }

    /* Send one request and collect the replies until one matches, or the ring goes quiet. */
    List<RingProto.Packet> request(byte[] req, Done done, long quietMs) throws Exception { return request(req, done, quietMs, Math.max(15000, 5 * quietMs), null); }

    interface Arrived { void bytes(long n); }

    List<RingProto.Packet> request(byte[] req, Done done, long quietMs, long allMs, Arrived seen) throws Exception {
        notes.clear();
        send(req);
        List<RingProto.Packet> out = new ArrayList<RingProto.Packet>();
        long deadline = SystemClock.elapsedRealtime() + allMs, bytes = 0;
        while (true) {
            if (disconnected) throw linkLost();
            long left = deadline - SystemClock.elapsedRealtime();
            if (left <= 0) throw new Lost("The ring did not finish its reply. Try syncing again.");
            byte[] n = null;
            for (long quiet = SystemClock.elapsedRealtime() + Math.min(left, quietMs); n == null && !disconnected; ) {
                giveWay();
                long rest = quiet - SystemClock.elapsedRealtime();
                if (rest <= 0) break;
                n = notes.poll(Math.min(rest, SLICE_MS), TimeUnit.MILLISECONDS);
            }
            if (disconnected) throw linkLost();
            if (n == null) { t("sent " + sentKind(req) + ", quiet after " + kinds(out)); return out; }
            if (seen != null) seen.bytes(bytes += n.length);
            boolean end = false;
            for (RingProto.Packet p : RingProto.parseMany(n)) { out.add(p); if (done != null && done.done(p)) end = true; }
            if (end) { if ((req[0] & 0xff) != 0x10) t("sent " + sentKind(req) + ", got " + kinds(out)); return out; }
        }
    }

    private static String sentKind(byte[] req) {
        return Integer.toHexString(req[0] & 0xff) + ((req[0] & 0xff) == 0x2f && req.length > 2 ? "/" + Integer.toHexString(req[2] & 0xff) : "") + "(" + (req.length - 2) + ")";
    }

    /* Which ring this is: firmware versions and hardware name, for the ring log only. Best effort. */
    private void describe() {
        // Only for the ring log: once a day is plenty (0.65), not two extra round trips on every sync.
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
        if (today.equals(read(ctx, "describedOn"))) return;
        try {
            write(ctx, "describedOn", today);
            RingProto.Packet f = RingProto.find(request(RingProto.reqFirmware(), tag(0x09), QUIET_MS), 0x09);
            if (f != null && f.payload.length >= 12) {
                StringBuilder v = new StringBuilder();
                for (int i = 0; i < 12; i += 3) v.append(i > 0 ? " / " : "").append(f.u8(i)).append('.').append(f.u8(i + 1)).append('.').append(f.u8(i + 2));
                t("ring versions (api / firmware / bootloader / bluetooth): " + v);
            }
            RingProto.Packet h = RingProto.find(request(RingProto.reqHardwareId(), tag(0x19), QUIET_MS), 0x19);
            if (h != null) {
                StringBuilder a = new StringBuilder();
                for (byte x : h.payload) if (x >= 0x20 && x < 0x7f) a.append((char) x);
                t("ring hardware: " + a);
            }
        } catch (Exception e) { t("ring versions: " + e.getMessage()); }
    }

    void close() {
        connectionAttempt++;
        BluetoothGatt g = gatt; gatt = null; writeChar = null; signedIn = false;
        if (g != null) { try { g.disconnect(); } catch (Exception ignored) { } try { g.close(); } catch (Exception ignored) { } }
    }

    /* ---------- steps ---------- */
    private int authenticationResult(byte[] key) throws Exception {
        say("Signing in to the ring");
        byte[] nonce = RingProto.findNonce(request(RingProto.reqAuthNonce(), ext(0x2c), QUIET_MS));
        if (nonce == null) throw new Exception("The ring did not answer. Keep it close to the phone and try again.");
        int r = RingProto.findAuthResult(request(RingProto.reqAuthenticate(RingProto.encryptNonce(key, nonce)), ext(0x2e), QUIET_MS));
        signedIn = r == 0;
        return r;
    }

    void authenticate(byte[] key) throws Exception {
        int r = authenticationResult(key);
        if (r != 0) throw new Exception(RingProto.authMessage(r));
    }

    int battery() throws Exception {
        RingProto.Packet p = RingProto.find(request(RingProto.reqBattery(), tag(0x0d), QUIET_MS), 0x0d);
        return p == null || p.payload.length < 1 ? -1 : p.u8(0);
    }

    void syncTime() throws Exception {
        long now = System.currentTimeMillis();
        int tz = TimeZone.getDefault().getOffset(now) / 1800000;
        request(RingProto.reqSyncTime(now / 1000, tz), tag(0x13), QUIET_MS);
    }

    /* 0.68: pairing turns the ring's measurements on once (finishPair). A live heart rate session that was cut off can
       leave daytime heart rate in live mode, and a ring may drop a mode, so once a day each sync puts them back to
       automatic and logs what the ring answered. Best effort. */
    private void ensureFeatures() {
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
        if (today.equals(read(ctx, "featuresOn"))) return;
        StringBuilder sb = new StringBuilder();
        for (int f : RingProto.CAPTURE_FEATURES) {
            try {
                RingProto.Packet p = RingProto.findExt(request(RingProto.reqSetFeatureMode(f, RingProto.MODE_AUTOMATIC), ext(0x23), QUIET_MS), 0x23);
                sb.append(' ').append(Integer.toHexString(f)).append('=').append(p == null ? "none" : p.payload.length > 2 ? String.valueOf(p.u8(2)) : "?");
            } catch (Exception e) { if (disconnected) return; sb.append(' ').append(Integer.toHexString(f)).append("=err"); }
        }
        try { write(ctx, "featuresOn", today); } catch (Exception ignored) { }
        t("measurements set to automatic:" + sb);
    }

    /* Registers for the ring's event stream, which makes it ask for a quicker connection. Best effort, once per link:
       a refusal only costs speed, and a ring that never answers it is remembered (0.65). 0.130: the twelve requests the
       maker's app sends after it are gone. They only read product details and settings Lumen never used. */
    void setupStream() {
        if ("1".equals(read(ctx, "streamQuiet"))) return;
        try {
            if (RingProto.find(request(RingProto.reqStreamSubscribe(), tag(0x17), QUIET_MS), 0x17) == null) { write(ctx, "streamQuiet", "1"); t("stream setup: no answer, skipped from now on"); }
        } catch (Exception e) { App.logError(ctx, "ring setup: " + e.getMessage()); }
    }

    /* ---------- the two things Lumen does ---------- */

    /* Install a new key on a factory-reset ring. The key is saved before it is sent, so a
       crash halfway never leaves the ring with a key Lumen has lost. */
    int pair() throws Exception {
        if (paired(ctx)) throw new Exception("The ring is already paired. Use Sync now.");
        dropWarm();
        lapStart();
        try { return Secrets.has(ctx, KEY) ? resumePair() : newPair(); }
        finally { lapEnd(); }
    }

    /* After a pairing that worked, the link stays up for the sync that follows (see takeWarm); otherwise it closes. */
    private void closeOrKeep(boolean worked) {
        if (worked && ready()) synchronized (RingLink.class) { warm = this; }
        else close();
    }

    private int newPair() throws Exception {
        say("Looking for the ring. Keep it on its charger next to the phone.");
        BluetoothDevice d = scan(NEW_FIND_MS, null);
        lap("find");
        if (d == null) throw new Exception("No ring found. Put it on its charger next to the phone and try again.");
        // A bond the phone kept from before the reset no longer matches the ring, and Android won't replace it by itself.
        boolean remembered = d.getBondState() == BluetoothDevice.BOND_BONDED, worked = false;
        try {
            try { connect(d); }
            catch (Exception e) {
                if (!remembered) throw e;
                throw new Exception("The phone still remembers this ring from before its reset, and the ring no longer accepts that. Open the phone's Bluetooth settings, forget the ring there, then tap Pair again.");
            }
            describe();
            byte[] key = new byte[16];
            new SecureRandom().nextBytes(key);
            write(ctx, "address", d.getAddress());
            write(ctx, "cursor", "0");
            // The key is durable before transmission. Do not erase existing readings here.
            Secrets.put(ctx, KEY, RingProto.hex(key));
            installSavedKey(key, true);
            int result = authenticationResult(key);
            if (result == 2) {
                // The ring is still reset, so the key didn't land. Send the same key once more.
                installSavedKey(key, false);
                result = authenticationResult(key);
            }
            if (result == 2) throw new Exception("The ring didn't keep Lumen's key. Tap Resume pairing to try again.");
            if (result != 0) throw new Exception(RingProto.authMessage(result));
            lap("key and sign-in");
            int b = finishPair();
            worked = true;
            return b;
        } finally { closeOrKeep(worked); }
    }

    private void installSavedKey(byte[] key, boolean newPair) throws Exception {
        say("Giving the ring Lumen's key");
        RingProto.Packet r = RingProto.find(request(RingProto.reqSetAuthKey(key), tag(0x25), QUIET_MS), 0x25);
        if (r != null && r.payload.length > 0 && r.u8(0) != 0) {
            // Only discard the new key upon an explicit refusal on its first attempt.
            if (newPair) Secrets.put(ctx, KEY, null);
            throw new Exception("The ring refused pairing. Check that it is the intended ring and already factory reset.");
        }
    }

    private int resumePair() throws Exception {
        String addr = read(ctx, "address"), hex = Secrets.get(ctx, KEY);
        if (hex == null || !hex.matches("[0-9a-f]{32}"))
            throw new Exception("Lumen couldn't read the key it saved for this ring. If you saved the ring key to a file, start setup over and restore it.");
        say("Resuming setup for this ring");
        boolean worked = false;
        try {
            // With no saved address (a restored key), or one that went stale, this looks for the ring instead.
            // Its answer to the saved key below still decides whether anything is written to it.
            BluetoothDevice d = reach(addr);
            if (d == null) throw new Exception("No ring found. Put it on its charger next to the phone and try again.");
            write(ctx, "address", d.getAddress());
            describe();
            byte[] key = RingProto.unhex(hex);
            int result = authenticationResult(key);
            // On an explicit retry, the same device may report it is still factory reset
            // (the attempt stopped before provisioning). Reuse the saved key, never generate another.
            // A timeout, foreign key, or any other status must not cause a provisioning write.
            if (result == 2) {
                installSavedKey(key, false);
                authenticate(key);
            } else if (result != 0) throw new Exception(RingProto.authMessage(result));
            lap("key and sign-in");
            int b = finishPair();
            worked = true;
            return b;
        } finally { closeOrKeep(worked); }
    }

    /* Connect to the ring Lumen has a saved address for, and return it; null when it can't be found.
       Straight to the address when the phone still holds its pairing with the ring, which needs no search and is
       the usual case. 0.75 changed what happens otherwise. Silence there is followed by a search, not by a second
       20 second wait. And with no pairing on the phone the address is only where the ring was once seen (rings
       change the address they show), so the search comes first and the address is the last thing tried. */
    private BluetoothDevice reach(String addr) throws Exception {
        BluetoothDevice known = addr != null && BluetoothAdapter.checkBluetoothAddress(addr) ? adapter().getRemoteDevice(addr) : null;
        boolean bonded = known != null && known.getBondState() == BluetoothDevice.BOND_BONDED;
        if (bonded) {
            try { connect(known, false); return known; }
            catch (Exception e) { close(); lap("saved address didn't work"); }
        } else if (known != null) t("the phone holds no pairing for the saved address, searching first");
        say("Looking for the ring");
        BluetoothDevice s = null;
        Exception why = null;
        try { s = scan(FIND_MS, addr); } catch (Exception e) { why = e; }
        lap("find");
        if (s != null) { connect(s); return s; }
        if (known != null && !bonded) {
            try { connect(known, false); return known; }
            catch (Exception e) { if (why == null) throw e; close(); } // a search that couldn't run is the reason to report
        }
        if (why != null) throw why;
        return null;
    }

    private int finishPair() throws Exception {
        say("Turning on ring measurements");
        // The key is on the ring by now. These extras are repeated or retried by every sync,
        // so only a lost link stops the pairing here.
        // 0.75: the ring confirms this one with a 0x1d. Waiting for that, not for 1.5 seconds of silence, ends it at once.
        try { request(RingProto.reqSetNotification(0xbf), tag(0x1d), QUIET_MS); }
        catch (Exception e) { if (disconnected) throw e; App.logError(ctx, "ring notifications: " + e.getMessage()); }
        boolean all = true;
        for (int f : RingProto.CAPTURE_FEATURES) {
            try { if (RingProto.findExt(request(RingProto.reqSetFeatureMode(f, RingProto.MODE_AUTOMATIC), ext(0x23), QUIET_MS), 0x23) == null) all = false; }
            catch (Exception e) { if (disconnected) throw e; all = false; App.logError(ctx, "feature " + f + ": " + e.getMessage()); }
        }
        try { syncTime(); }
        catch (Exception e) { if (disconnected) throw e; App.logError(ctx, "ring clock: " + e.getMessage()); }
        int b = battery();
        lap("measurements");
        trace(ctx, "Pairing finished, battery " + b);
        write(ctx, "paired", "1");
        charge(ctx, b);
        // The sync that follows would set the same four measurements again; today's are done when the ring answered each.
        if (all) try { write(ctx, "featuresOn", new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date())); } catch (Exception ignored) { }
        return b;
    }

    static final class SyncResult { int events; int battery; }

    /* Read everything new from the ring. Events go to ring/events.txt, and the cursor is saved after them, so a sync
       that is cut off resumes where it stopped. */
    SyncResult sync() throws Exception {
        if (!BUSY.compareAndSet(false, true)) { if (ready()) close(); throw new Exception("The ring is busy. Try again in a moment."); }
        try { reading = true; if (wantedAt > 0) throw new Exception(FIRST); if (!ready()) dropWarm(); return syncLocked(); } finally { reading = false; BUSY.set(false); }
    }

    /* A lost link used to end the sync. 0.130: the ring is connected again and the read carries on from the last batch
       that arrived whole, up to three times in a row without anything new arriving, and a dozen times in all. */
    static final int LOST_MAX = 3, LOST_ALL = 12;
    static long LOST_WAIT_MS = 1500;
    private boolean fast = false;

    private static String day(long ms) { return new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date(ms)); }
    private static String today() { return day(System.currentTimeMillis()); }

    private SyncResult syncLocked() throws Exception {
        if (!paired(ctx)) throw new Exception("Finish pairing the ring before syncing.");
        String hexKey = Secrets.get(ctx, KEY);
        if (hexKey == null) throw new Exception("No ring is paired.");
        byte[] key = RingProto.unhex(hexKey);
        Reading rd = new Reading();
        lapStart();
        polite = true;
        try {
            int lost = 0, all = 0;
            Exception why = null;
            fast = adapter().isLe2MPhySupported() && !today().equals(read(ctx, "radioPlainOn"));
            while (true) {
                int had = rd.batches;
                try {
                    // A link handed on from pairing is already connected and signed in (takeWarm).
                    if (ready()) t("carrying on over the link from pairing");
                    else {
                        try { openPaired(key); }
                        catch (Exception e) {
                            // After a drop, a ring that can't be reached again is still a dropped sync; Bluetooth going off says so itself.
                            if (why == null || e instanceof Lost) throw e;
                            adapter();
                            throw why;
                        }
                    }
                    // The ring answered to Lumen's key, so an earlier hand-back reset did not happen.
                    new File(dir(ctx), "handback").delete();
                    setupStream();
                    if (!rd.begun) {
                        ensureFeatures();
                        syncTime();
                        rd.res.battery = battery();
                        charge(ctx, rd.res.battery);
                    }
                    lap("setup");
                    rd.begun = true;
                    rd.all();
                    break;
                } catch (Lost e) {
                    if (rd.batches > had) lost = 0;
                    why = e;
                    close();
                    if (++lost > LOST_MAX || ++all > LOST_ALL) throw e;
                    t("link lost: " + e.getMessage() + " Try " + lost + " of " + LOST_MAX);
                    if (fast) { fast = false; try { write(ctx, "radioPlainOn", today()); } catch (Exception ignored) { } }
                    say("Lost the ring for a moment. Connecting again");
                    lap("until the link was lost");
                    Thread.sleep(LOST_WAIT_MS);
                    giveWay();
                }
            }
            // Keep the raw readings until the UI confirms the derived days were durably saved.
            write(ctx, "lastSync", String.valueOf(System.currentTimeMillis()));
            trace(ctx, "Sync finished: " + rd.res.events + " kept readings, battery " + rd.res.battery + ", cursor " + rd.cur);
            if (rd.batches > 0) lap("read, " + rd.batches + (rd.batches == 1 ? " batch" : " batches"));
            describe();
            return rd.res;
        } finally { polite = fast = false; lapEnd(); close(); }
    }

    /* 0.130: the ring's history, read in batches. Normal batches hold 255 events, and a night is many thousands, so most
       of a morning sync went on asking for the next batch and saving the last one. Rings that know the large batch give
       up to EXT_EVENTS at once. What it holds is checked against a normal batch the first time on each ring, and every
       one after must be whole to the last byte, or that stretch is read again the normal way: a wrong reading is
       worse than a slow one. Every batch starts with the last event of the one before, and what both hold is left out,
       so no event can fall between them. */
    static int EXT_EVENTS = 2048;
    static final int EXT_BACK_DS = 50, HELD = 256;
    static final long EXT_MIN_BYTES = 4000, SAVE_MS = 2000, BATCH_MS = 180000;
    private final class Reading {
        final SyncResult res = new SyncResult();
        boolean begun = false;
        int batches = 0;
        long cur = cursor(ctx), newest = -1;
        private final List<RingProto.Event> held = new ArrayList<RingProto.Event>(); // the last events taken, from any batch
        private final List<RingProto.Event> filed = lastFiled();                      // the last ones an earlier sync saved
        private final StringBuilder kept = new StringBuilder(), raw = new StringBuilder();
        private long savedAt = SystemClock.elapsedRealtime(), left = -1, from = -1, fromPct = 0;
        private int pct = 0, tails = 0, largeLost = 0;
        private boolean countOff = false, wasBig = false;
        private String said = "";
        // Large batches: "ok" once they agreed with a normal one; otherwise the day from which they may be tried again.
        private String ext = String.valueOf(read(ctx, "largeBatches"));

        private void show(long gone) {
            long now = Math.max(0, left - gone);
            if (from > 0) pct = Math.max(pct, (int) Math.min(99, 100 - (100 - fromPct) * Math.min(now, from) / from));
            String s = from > 0 ? "Reading the ring \u00b7 " + pct + "%" : "Reading the ring";
            if (!s.equals(said)) { said = s; progress.step(s); }
        }
        private RingProto.Batch normal(long start) throws Exception {
            RingProto.Batch b = RingProto.decodeBatch(request(RingProto.reqGetEvent(start, 255), tag(0x11), DRAIN_QUIET_MS), start);
            if (b.bytesLeft < 0) throw new Lost("The link dropped while reading. Sync again to carry on.");
            if (b.missing() && !countOff) {
                // Some of it never arrived. Asked for again; a ring that counts differently gives the same answer twice.
                t("batch from " + start + ": " + b.got + " of " + b.said + " readings arrived, asking again");
                RingProto.Batch again = RingProto.decodeBatch(request(RingProto.reqGetEvent(start, 255), tag(0x11), DRAIN_QUIET_MS), start);
                if (again.bytesLeft < 0) throw new Lost("The link dropped while reading. Sync again to carry on.");
                if (again.missing() && again.got == b.got) countOff = true;
                else if (again.missing()) throw new Lost("The link dropped while reading. Sync again to carry on.");
                b = again;
            }
            return b;
        }
        /* null when it can't be used. A lost link is still a lost link. */
        private RingProto.Batch large(long start, int max, long quietMs) throws Exception {
            Done end = new Done() { public boolean done(RingProto.Packet p) { return p.tag == 0x2f && (p.ext() == 0x42 || p.ext() == 0x00 || p.ext() == 0x2f); } };
            List<RingProto.Packet> ps;
            try { ps = request(RingProto.reqExtGetEvent(start, max), end, quietMs, BATCH_MS, new Arrived() { @Override public void bytes(long n) { if (from > 0) show(n); } }); }
            catch (Lost e) { if (++largeLost > 1) largeOff(1); throw e; } // twice is no accident: the rest goes the normal way
            RingProto.Batch b = RingProto.decodeExtBatch(ps, start);
            if (b.whole) return b;
            t("large batch from " + start + " not used: " + b.got + " of " + b.said + " readings, " + b.bytesLeft + " bytes left, " + b.rejected + " rejected");
            return null;
        }
        private void largeOff(int days) {
            ext = day(System.currentTimeMillis() + days * 86400000L);
            try { write(ctx, "largeBatches", ext); } catch (Exception ignored) { }
        }

        /* The first time on this ring: the stretch a normal batch just gave, again as a large one. Only a perfect match counts. */
        private void tryLarge(RingProto.Batch b, long start) throws Exception {
            if ("ok".equals(ext) || (ext.startsWith("2") && today().compareTo(ext) < 0) || start <= EXT_BACK_DS || b.events.size() < 200 || b.bytesLeft < EXT_MIN_BYTES) return;
            // From a few seconds before, so a burst the normal batch began in is whole here too.
            largeOff(3); // until proven: a ring that lets go of the link over it is not asked twice
            RingProto.Batch l = large(start - EXT_BACK_DS, 320, 2500);
            String wrong = l == null ? "" : RingProto.differs(b.events, l.events);
            if (wrong != null) {
                // Not known to this ring, or not the same as normal ones: another try in a month, or in three days.
                t("large batches " + (l == null ? "not known to this ring" : "don't match (" + wrong + ")") + ", left out for now");
                if (l == null) largeOff(30);
                return;
            }
            t("large batches agree with normal ones, used from now on");
            ext = "ok";
            write(ctx, "largeBatches", ext);
        }

        void all() throws Exception {
            boolean flush = true, complete = false, past = false;
            tails = 0;
            rawPrune(ctx);
            fill(ctx);
            try {
                for (int i = 0; i < 5000; i++) {
                    show(0);
                    if (flush) request(RingProto.reqDataFlush(), tag(0x29), QUIET_MS);
                    int join = held.isEmpty() ? 0 : RingProto.burst(held);
                    boolean big = "ok".equals(ext) && left >= EXT_MIN_BYTES && !past && (join > 0 || held.size() == 1);
                    // More to come: from the last event's own time, not just after it, in case others share that time.
                    long start = big ? held.get(join).ts : left > 0 && !held.isEmpty() && !past ? cur - 1 : cur;
                    RingProto.Batch b = big ? large(start, EXT_EVENTS, DRAIN_QUIET_MS) : normal(start);
                    if (b == null) { largeOff(1); flush = false; continue; }
                    batches++;
                    int again = RingProto.overlap(held, b.events);
                    if (big && again == 0) { t("large batch from " + start + " does not join on, not used"); largeOff(1); flush = false; continue; }
                    if (!big && i == 0) tryLarge(b, start);
                    left = b.bytesLeft;
                    if (big && left > 0) {
                        // End where there is a gap: a burst the batch may have cut in two is left for the next one.
                        int cut = RingProto.burst(b.events);
                        if (cut <= again) { t("large batch from " + start + " is one burst, not used"); largeOff(1); flush = false; continue; }
                        b.events.subList(cut, b.events.size()).clear();
                        b.nextCursor = start;
                        for (RingProto.Event e : b.events) b.nextCursor = Math.max(b.nextCursor, e.ts + 1);
                    }
                    b.events.subList(0, again).clear();
                    t((big ? "large " : "") + "batch from " + start + ": " + b.events.size() + " readings, " + b.bytesLeft + " bytes left, " + b.rejected + " rejected, " + (b.replayed + again) + " replayed");
                    boolean progressed = !b.events.isEmpty(), tail = progressed && b.bytesLeft == 0 && b.events.size() < RingProto.TAIL_BATCH_EVENTS;
                    // The two kinds of batch need not count the bytes left alike, so the percent carries on from where it was.
                    if (left > 0 && (from < 0 || big != wasBig)) { from = left; fromPct = pct; }
                    wasBig = big;
                    take(b);
                    flush = left == 0;
                    if (!progressed) {
                        if (left == 0) { complete = true; break; }
                        // Nothing but what it had already given: step over that moment once before giving up.
                        if (!past && start < cur) { past = true; continue; }
                        throw new Exception("The ring says it has more data but sent none. Sync again later.");
                    }
                    past = false;
                    if (SystemClock.elapsedRealtime() - savedAt > SAVE_MS) save();
                    // A worn ring keeps adding a few events on every pass, so an empty pass may never come.
                    if (tail) {
                        if (++tails >= RingProto.MAX_TAIL_PASSES) { complete = true; break; }
                    } else tails = 0;
                }
            } finally { save(); }
            // The newest event was written just now, so it pairs ring time with the phone's clock. Not when the read stopped
            // halfway: then the newest one saved can be hours old.
            if (newest > 0 && complete) {
                String anchor = "A " + newest + " " + (System.currentTimeMillis() / 1000) + "\n";
                synchronized (EVENTS) { try (Writer w = new OutputStreamWriter(new FileOutputStream(eventsFile(ctx), true), StandardCharsets.UTF_8)) { w.write(anchor); } }
                rawAppend(ctx, anchor);
            }
            if (!complete) throw new Exception("This sync reached its read limit. Sync again to continue from the last saved batch.");
        }

        private void take(RingProto.Batch b) {
            // The first readings may be the last ones an earlier sync saved before it was cut off.
            List<RingProto.Event> keep = new ArrayList<RingProto.Event>();
            for (RingProto.Event e : b.events) if (RingProto.keep(e.tag)) keep.add(e);
            int before = RingProto.overlap(filed, keep);
            for (RingProto.Event e : b.events) {
                String line = "E " + Integer.toHexString(e.tag) + ' ' + e.ts + ' ' + RingProto.hex(e.body) + '\n';
                raw.append(line);
                if (RingProto.keep(e.tag)) {
                    if (before > 0) { before--; continue; }
                    kept.append(line);
                    res.events++;
                }
                newest = Math.max(newest, e.ts);
            }
            if (!keep.isEmpty()) filed.clear();
            cur = Math.max(cur, b.nextCursor);
            held.addAll(b.events);
            if (held.size() > HELD) held.subList(0, held.size() - HELD).clear();
        }

        /* The readings first, then the cursor, so nothing is ever skipped that isn't on disk. While the ring still holds
           more, the cursor stays on the last event's own time; the next read leaves out what it already has. */
        private void save() throws Exception {
            savedAt = SystemClock.elapsedRealtime();
            if (raw.length() > 0) rawAppend(ctx, raw.toString());
            if (kept.length() > 0) {
                synchronized (EVENTS) { try (FileOutputStream o = new FileOutputStream(eventsFile(ctx), true)) { o.write(kept.toString().getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); } }
            }
            raw.setLength(0); kept.setLength(0);
            if (held.isEmpty()) return;
            write(ctx, "cursor", String.valueOf(left > 0 ? cur - 1 : cur));
        }
    }

    /* The last events saved in events.txt, to leave out what a cut-off sync already has. */
    private List<RingProto.Event> lastFiled() {
        List<RingProto.Event> out = new ArrayList<RingProto.Event>();
        File f = eventsFile(ctx);
        if (!f.isFile()) return out;
        try (java.io.RandomAccessFile r = new java.io.RandomAccessFile(f, "r")) {
            byte[] b = new byte[(int) Math.min(8192, r.length())];
            r.seek(r.length() - b.length);
            r.readFully(b);
            for (String line : new String(b, StandardCharsets.UTF_8).split("\n")) {
                String[] p = line.split(" ");
                if (p.length != 4 || !p[0].equals("E")) continue;
                try { out.add(new RingProto.Event(Integer.parseInt(p[1], 16), Long.parseLong(p[2]), RingProto.unhex(p[3]))); } catch (RuntimeException ignored) { }
            }
        } catch (java.io.IOException e) { App.logError(ctx, "ring last events: " + e.getMessage()); }
        return out;
    }

    /* Live heart rate while a workout or a breathing session is open (0.51). Holds the ring until stop is set or maxMs
       passes, then puts its measurements back to automatic. Readings go to the listener as they come.
       workout: { kind of activity, resting, maximum heart rate } uses the ring's own exercise measurement (0.125);
       null is a still hand, read beat by beat. Beats are never used in a workout: a moving hand hides some of them, and
       the rest read as a slow, believable heart rate. */
    interface Beat { void beat(int bpm); void state(String s); }
    static long ASK_MS = 2000, SAME_MS = 30000, CHECK_MS = 30000, NONE_MS = 45000;
    /* 0.133.9: a workout waits for a sync that is under way, and for the page to have saved what it read. */
    static volatile boolean syncing = false;
    private static volatile long savingUntil = 0;
    /* A workout comes before a read of the ring's history, this page's or one in the background: none starts while it wants
       the ring, and one under way gets ten seconds to finish. Most need no more; one that looks for a ring out of reach,
       or reads a whole night, would keep the workout waiting for minutes. What it has read is saved batch by batch, so the
       next read carries on from there. */
    static final String FIRST = "Your workout comes first. Lumen reads the rest of the ring after it.";
    static long YIELD_MS = 10000, SLICE_MS = 500;
    private static volatile boolean reading = false;
    private static volatile long wantedAt = 0; // since when a workout wants the ring, 0 when none does
    static void want(boolean on) { if (!on) wantedAt = 0; else if (wantedAt == 0) wantedAt = Math.max(1, SystemClock.elapsedRealtime()); }
    /* Android ended the job this read belongs to. Carrying on without it, the phone falls asleep in the middle and the ring
       stays taken, once for an hour: the next read goes on from what was saved. */
    private volatile boolean cut = false;
    static final String ENDED = "Android ended the read partway."; // for the log only: no one was looking
    void cut() { cut = true; }
    private void giveWay() throws Exception { if (cut) throw new Exception(ENDED); long w = wantedAt; if (polite && w > 0 && SystemClock.elapsedRealtime() - w > YIELD_MS) throw new Exception(FIRST); }
    private boolean polite = false; // this link only reads the history
    static void saving(boolean on) { savingUntil = on ? SystemClock.elapsedRealtime() + 20000 : 0; }
    static boolean taken() { return syncing || reading || SystemClock.elapsedRealtime() < savingUntil; }
    void live(Beat out, java.util.concurrent.atomic.AtomicBoolean stop, long maxMs, int[] workout) throws Exception {
        if (!BUSY.compareAndSet(false, true)) throw new Exception("The ring is busy. Try again in a moment.");
        int feature = workout == null ? RingProto.FEATURE_DAYTIME_HR : RingProto.FEATURE_EXERCISE_HR;
        String on = null;
        try {
            dropWarm();
            if (!paired(ctx)) throw new Exception("Pair the ring first.");
            String hexKey = Secrets.get(ctx, KEY);
            if (hexKey == null) throw new Exception("No ring is paired.");
            openPaired(RingProto.unhex(hexKey));
            // Workout heart rate leans on the ring's other measurements, movement above all: they have to be on first.
            if (workout != null) ensureFeatures();
            // Until this ends well, the next sync puts the ring's measurements back to automatic (ensureFeatures).
            on = read(ctx, "featuresOn");
            write(ctx, "featuresOn", "");
            long end = SystemClock.elapsedRealtime() + maxMs;
            if (workout == null) beats(out, stop, end); else exercise(out, stop, end, workout);
        } finally {
            hush = false;
            boolean back = false;
            for (int i = 0; i < 3 && !back && gatt != null && !disconnected && signedIn; i++) {
                try { back = RingProto.accepted(RingProto.findExt(request(RingProto.reqSetFeatureMode(feature, RingProto.MODE_AUTOMATIC), ext(0x23), QUIET_MS), 0x23)); } catch (Exception ignored) { }
            }
            try {
                if (workout == null && gatt != null && !disconnected) send(RingProto.reqSetFeatureSubscription(feature, RingProto.SUB_OFF));
                if (back && on != null) write(ctx, "featuresOn", on);
            } catch (Exception ignored) { }
            close();
            BUSY.set(false);
        }
    }

    private void beats(Beat out, java.util.concurrent.atomic.AtomicBoolean stop, long end) throws Exception {
        out.state("live");
        notes.clear();
        send(RingProto.reqStreamSubscribe());
        send(RingProto.reqSetNotification(0xbf));
        RingProto.Beats mid = new RingProto.Beats();
        long next = 0;
        while (!stop.get() && SystemClock.elapsedRealtime() < end) {
            if (SystemClock.elapsedRealtime() >= next) {
                send(RingProto.reqSetFeatureMode(RingProto.FEATURE_DAYTIME_HR, RingProto.MODE_LIVE));
                send(RingProto.reqSetFeatureSubscription(RingProto.FEATURE_DAYTIME_HR, RingProto.SUB_LATEST));
                next = SystemClock.elapsedRealtime() + RingProto.LIVE_BURST_MS;
            }
            byte[] n = notes.poll(1000, TimeUnit.MILLISECONDS);
            if (disconnected) throw linkLost();
            if (n == null) continue;
            for (RingProto.Packet p : RingProto.parseMany(n)) {
                int[] b = RingProto.liveBeat(p);
                int bpm = b == null ? 0 : mid.add(b[1], SystemClock.elapsedRealtime());
                if (bpm > 0) out.beat(bpm);
            }
        }
    }

    private void startExercise(int[] w) throws Exception {
        if (!RingProto.accepted(RingProto.findExt(request(RingProto.reqWorkoutHr(w[0], w[1], w[2]), ext(0x2a), QUIET_MS), 0x2a))
            || !RingProto.accepted(RingProto.findExt(request(RingProto.reqSetFeatureMode(RingProto.FEATURE_EXERCISE_HR, RingProto.MODE_REQUESTED), ext(0x23), QUIET_MS), 0x23)))
            throw new Refused();
    }
    private static final class Refused extends Exception { Refused() { super("The ring did not start its workout heart rate."); } }
    /* A ring that says no to one kind of workout is put back to its own ways and asked for the next. Returns the kind it took. */
    private int startAny(int[] kinds, int kind, int[] w) throws Exception {
        for (int i = 0; ; i++) {
            try { startExercise(new int[]{ kinds[kind], w[1], w[2] }); return kind; }
            catch (Refused e) {
                t("workout heart rate: kind " + kinds[kind] + " refused");
                if (i >= kinds.length) throw e; // the first one twice: it may only have been busy with something of its own
                request(RingProto.reqSetFeatureMode(RingProto.FEATURE_EXERCISE_HR, RingProto.MODE_AUTOMATIC), ext(0x23), QUIET_MS);
                kind = (kind + 1) % kinds.length;
            }
        }
    }

    /* The kinds tried in turn when the ring takes the workout but gives no number: the one asked for, walking, running. */
    static int[] kinds(int act) { return act == 14 ? new int[]{ 14, 12 } : act == 12 ? new int[]{ 12, 14 } : new int[]{ act, 14, 12 }; }

    /* Asks for the newest value every 2 seconds. A reply that hasn't changed at all for 30 seconds is an old value, not
       a steady heart rate, and is not passed on. With no number for 45 seconds the measurement is started over, as the
       next kind of activity if this one never gave any; when that has been round every kind twice, the link is made
       again (Live). The ring log gets how it went, never the heart rate itself. */
    private void exercise(Beat out, java.util.concurrent.atomic.AtomicBoolean stop, long end, int[] w) throws Exception {
        int[] kinds = kinds(w[0]);
        int kind = 0, over = 0;
        kind = startAny(kinds, kind, w);
        out.state("live");
        hush = true;
        byte[] last = null;
        long changed = 0, check = SystemClock.elapsedRealtime() + CHECK_MS, note = 0, heard = SystemClock.elapsedRealtime();
        int asked = 0, got = 0, silent = 0;
        boolean ever = false;
        String how = "";
        try {
            while (!stop.get() && SystemClock.elapsedRealtime() < end) {
                long t0 = SystemClock.elapsedRealtime();
                if (t0 - heard >= NONE_MS) {
                    if (over >= 2 * kinds.length) throw new Exception("The ring is connected but isn't giving a heart rate. Check that it sits snugly.");
                    over++;
                    if (!ever) kind = (kind + 1) % kinds.length;
                    hush = false;
                    t("workout heart rate: no number for " + (t0 - heard) / 1000 + " s (" + how + "), started over as kind " + kinds[kind]);
                    try { request(RingProto.reqSetFeatureMode(RingProto.FEATURE_EXERCISE_HR, RingProto.MODE_AUTOMATIC), ext(0x23), QUIET_MS); } catch (Exception e) { if (disconnected) throw linkLost(); }
                    kind = startAny(kinds, kind, w);
                    hush = true;
                    heard = SystemClock.elapsedRealtime(); check = heard + CHECK_MS; last = null;
                } else if (t0 >= check) {
                    check = t0 + CHECK_MS;
                    RingProto.Packet st = RingProto.findExt(request(RingProto.reqParamRead(RingProto.FEATURE_EXERCISE_HR), ext(0x21), QUIET_MS), 0x21);
                    if (st != null && st.payload.length > 2 && st.u8(2) != RingProto.MODE_REQUESTED) { hush = false; t("workout heart rate had stopped (mode " + st.u8(2) + "), started again"); kind = startAny(kinds, kind, w); hush = true; }
                }
                RingProto.Packet p = RingProto.findExt(request(RingProto.reqFeatureLatest(RingProto.FEATURE_EXERCISE_HR), ext(0x25), QUIET_MS), 0x25);
                asked++;
                if (p == null) { if (++silent >= 10) throw new Exception("The ring stopped answering."); }
                else {
                    silent = 0;
                    long now = SystemClock.elapsedRealtime();
                    if (last == null || !java.util.Arrays.equals(last, p.payload)) { last = p.payload; changed = now; }
                    int bpm = RingProto.workoutBpm(p);
                    if (bpm > 0 && now - changed < SAME_MS) { got++; ever = true; over = 0; heard = now; out.beat(bpm); }
                    if (p.payload.length > 4) how = "result " + p.u8(2) + ", status " + p.u8(3) + ", state " + p.u8(4) + ", " + p.payload.length + " bytes";
                }
                if (t0 >= note) { note = t0 + 300000; trace(ctx, "  workout heart rate: kind " + kinds[kind] + ", asked " + asked + ", readings " + got + ", " + how); }
                while (!stop.get() && !disconnected && SystemClock.elapsedRealtime() - t0 < ASK_MS) Thread.sleep(100);
                if (disconnected) throw linkLost();
            }
        } finally { trace(ctx, "  workout heart rate ended: asked " + asked + ", readings " + got + ", " + how); }
    }

    /* Connect to the paired ring, by its saved address or else by looking for it, and sign in. */
    private void openPaired(byte[] key) throws Exception {
        String addr = read(ctx, "address");
        BluetoothDevice d = need(reach(addr));
        authenticate(key);
        lap("sign-in");
        if (!d.getAddress().equalsIgnoreCase(addr)) write(ctx, "address", d.getAddress());
    }

    /* Hand the ring back: factory reset it, so the maker's app can set it up again. Only the owner's explicit,
       confirmed request reaches this. The reset erases the ring's key, its Bluetooth pairings and whatever readings
       it still holds, so it is read one last time first. Lumen keeps its key and its days afterwards: if the reset
       did not take, Sync now still works, and the owner forgets the ring in Lumen once the maker's app has it. */
    void handBack() throws Exception {
        if (!BUSY.compareAndSet(false, true)) throw new Exception("The ring is busy. Try again in a moment.");
        try {
            dropWarm();
            if (!paired(ctx)) throw new Exception("No ring is paired.");
            String hexKey = Secrets.get(ctx, KEY);
            if (hexKey == null || !hexKey.matches("[0-9a-f]{32}")) throw new Exception("Lumen couldn't read its key for this ring.");
            // A failed last read doesn't stop the reset: a sync that keeps failing is a reason to hand the ring back.
            try { syncLocked(); Thread.sleep(1500); }
            catch (Exception e) { App.logError(ctx, "hand back, last read: " + e.getMessage()); close(); Thread.sleep(1500); }
            say("Connecting to the ring");
            try {
                openPaired(RingProto.unhex(hexKey));
                say("Resetting the ring");
                if (disconnected) throw linkLost();
                ops.clear();
                if (!put(RingProto.reqFactoryReset())) throw new Exception("Could not send the reset to the ring. Nothing changed.");
                // The ring resets at once and usually drops the link without answering, so neither a missing
                // confirmation nor a lost link is a failure from here on.
                try { waitOp(OP_WRITE, 3000); } catch (Exception ignored) { }
                write(ctx, "handback", String.valueOf(System.currentTimeMillis()));
                Thread.sleep(1200);
            } finally { close(); }
        } finally { BUSY.set(false); }
    }

    private static BluetoothDevice need(BluetoothDevice d) throws Exception {
        if (d == null) throw new Exception("The ring wasn't found. Keep it close to the phone and try again.");
        return d;
    }

    static void pruneSyncedEvents(Context c) throws Exception {
        synchronized (EVENTS) { prune(eventsFile(c), cursor(c)); }
    }

    /* Keep the last 14 days of ring time once the UI has committed the derived days. */
    private static void prune(File f, long cursor) throws Exception {
        String all = App.readFile(f);
        if (all == null) return;
        long min = cursor - 14L * 864000;
        boolean dropped = false;
        long prevW = 0;
        StringBuilder sb = new StringBuilder();
        for (String line : all.split("\n")) {
            String[] p = line.split(" ");
            if (p.length < 2) continue;
            if (p[0].equals("W")) { try { prevW = Math.max(prevW, Long.parseLong(p[1])); } catch (Exception ignored) { } continue; }
            long ts;
            try { ts = Long.parseLong(p[0].equals("E") ? p[2] : p[1]); } catch (Exception e) { continue; }
            if (ts >= min) sb.append(line).append('\n'); else dropped = true;
        }
        long w = dropped ? Math.max(min, prevW) : prevW;
        if (w > 0) sb.insert(0, "W " + w + "\n");
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(sb.toString().getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new java.io.IOException("Could not save ring data");
    }
}
