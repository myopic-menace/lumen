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
    static String read(Context c, String name) { String s = App.readFile(new File(dir(c), name)); return s == null ? null : s.trim(); }
    static void write(Context c, String name, String v) throws Exception {
        File f = new File(dir(c), name), tmp = new File(dir(c), name + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(v.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new java.io.IOException("Could not save " + name);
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
       gzipped, one file per phone day of the sync (ring/raw/raw-YYYYMMDD.gz). Nothing reads it yet: it is kept so
       nights can be worked out again later from the full readings (sleep stages on rings that leave staging to
       the phone). It never leaves the phone, and a failure to write it never fails a sync. */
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

    private Exception linkLost() {
        return new Exception("The ring disconnected. Keep it on the charger near your phone and try again.");
    }

    private int[] waitOp(int type, long ms) throws Exception {
        long end = SystemClock.elapsedRealtime() + ms;
        while (true) {
            long left = end - SystemClock.elapsedRealtime();
            if (left <= 0) return null;
            int[] o = ops.poll(left, TimeUnit.MILLISECONDS);
            if (o == null) return null;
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
            if (observed.await(ms, TimeUnit.MILLISECONDS) && failure.get() < 0) {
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
            close();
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
        if (!put(req)) throw new Exception("Could not send to the ring.");
        int[] w = waitOp(OP_WRITE, 5000);
        if (w == null || w[1] != BluetoothGatt.GATT_SUCCESS) throw new Exception("The ring did not accept a request.");
    }

    interface Done { boolean done(RingProto.Packet p); }

    static Done tag(final int t) { return new Done() { public boolean done(RingProto.Packet p) { return p.tag == t; } }; }
    static Done ext(final int e) { return new Done() { public boolean done(RingProto.Packet p) { return p.tag == 0x2f && p.ext() == e; } }; }

    /* Send one request and collect the replies until one matches, or the ring goes quiet. */
    List<RingProto.Packet> request(byte[] req, Done done, long quietMs) throws Exception {
        notes.clear();
        send(req);
        List<RingProto.Packet> out = new ArrayList<RingProto.Packet>();
        long deadline = SystemClock.elapsedRealtime() + Math.max(15000, 5 * quietMs);
        while (true) {
            if (disconnected) throw linkLost();
            long left = deadline - SystemClock.elapsedRealtime();
            if (left <= 0) throw new Exception("The ring did not finish its reply. Try syncing again.");
            byte[] n = notes.poll(Math.min(left, quietMs), TimeUnit.MILLISECONDS);
            if (disconnected) throw linkLost();
            if (n == null) { t("sent " + sentKind(req) + ", quiet after " + kinds(out)); return out; }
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

    /* Ring 5 setup the official app runs after signing in. Best effort: a refusal only costs speed.
       0.65: a ring that doesn't answer it (older rings) used to cost 1.5 seconds of silence for each of its 14
       requests on every sync. Now the first unanswered request ends it, and a ring that never answers is
       remembered so later syncs skip it. */
    void setupStream() {
        if ("1".equals(read(ctx, "streamQuiet"))) return;
        // 0.75: a ring that takes the first request and leaves a later one unanswered cost those 1.5 seconds on every
        // sync. The rest is now left out for the remainder of that day, and tried again the next.
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
        try {
            if (RingProto.find(request(RingProto.reqStreamSubscribe(), tag(0x17), QUIET_MS), 0x17) == null) { write(ctx, "streamQuiet", "1"); t("stream setup: no answer, skipped from now on"); return; }
            if (today.equals(read(ctx, "streamPartOn"))) return;
            for (int[] s : RingProto.RING5_SUBSCRIPTIONS)
                if (RingProto.find(request(RingProto.reqEventSubscribe(s[0], s[1]), tag(0x19), QUIET_MS), 0x19) == null) { write(ctx, "streamPartOn", today); t("stream setup: subscription not answered, left out until tomorrow"); return; }
            for (int id : new int[]{ 0x02, 0x04, 0x0b, 0x0d, 0x03, 0x10 })
                if (RingProto.findExt(request(RingProto.reqParamRead(id), ext(0x21), QUIET_MS), 0x21) == null) { write(ctx, "streamPartOn", today); t("stream setup: parameter read not answered, left out until tomorrow"); return; }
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
        write(ctx, "battery", String.valueOf(b));
        // The sync that follows would set the same four measurements again; today's are done when the ring answered each.
        if (all) try { write(ctx, "featuresOn", new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date())); } catch (Exception ignored) { }
        return b;
    }

    static final class SyncResult { int events; int battery; }

    /* Read everything new from the ring. Events go to ring/events.txt; the cursor is
       saved after each batch, so a dropped link resumes where it stopped. */
    SyncResult sync() throws Exception {
        if (!BUSY.compareAndSet(false, true)) { if (ready()) close(); throw new Exception("The ring is busy. Try again in a moment."); }
        try { if (!ready()) dropWarm(); return syncLocked(); } finally { BUSY.set(false); }
    }
    private SyncResult syncLocked() throws Exception {
        if (!paired(ctx)) throw new Exception("Finish pairing the ring before syncing.");
        String hexKey = Secrets.get(ctx, KEY);
        if (hexKey == null) throw new Exception("No ring is paired.");
        byte[] key = RingProto.unhex(hexKey);
        SyncResult res = new SyncResult();
        int batches = 0;
        lapStart();
        try {
            // A link handed on from pairing is already connected and signed in (takeWarm).
            if (ready()) t("carrying on over the link from pairing");
            else openPaired(key);
            // The ring answered to Lumen's key, so an earlier hand-back reset did not happen.
            new File(dir(ctx), "handback").delete();
            describe();
            setupStream();
            ensureFeatures();
            syncTime();
            res.battery = battery();
            write(ctx, "battery", String.valueOf(res.battery));
            lap("setup");
            long cur = cursor(ctx), newest = -1;
            int pct = 0;
            boolean flush = true, complete = false;
            int tailPasses = 0;
            long startLeft = -1;
            rawPrune(ctx);
            File ef = eventsFile(ctx);
            for (int i = 0; i < 5000; i++) {
                progress.step(startLeft > 0 ? "Reading the ring · " + Math.max(0, Math.min(99, pct)) + "%" : "Reading the ring");
                List<RingProto.Packet> ps = new ArrayList<RingProto.Packet>();
                if (flush) ps.addAll(request(RingProto.reqDataFlush(), tag(0x29), QUIET_MS));
                ps.addAll(request(RingProto.reqGetEvent(cur, 255), tag(0x11), DRAIN_QUIET_MS));
                RingProto.Batch b = RingProto.decodeBatch(ps, cur);
                batches++;
                t("batch from " + cur + ": " + b.events.size() + " readings, " + b.bytesLeft + " bytes left, " + b.rejected + " rejected, " + b.replayed + " replayed, " + ps.size() + " packets");
                if (b.bytesLeft < 0) throw new Exception("The link dropped while reading. Sync again to carry on.");
                StringBuilder sb = new StringBuilder(), raw = new StringBuilder();
                for (RingProto.Event e : b.events) {
                    newest = Math.max(newest, e.ts);
                    String line = "E " + Integer.toHexString(e.tag) + ' ' + e.ts + ' ' + RingProto.hex(e.body) + '\n';
                    raw.append(line);
                    if (!RingProto.keep(e.tag)) continue;
                    sb.append(line);
                    res.events++;
                }
                // Before the cursor moves on, so a batch is never acknowledged without its full readings on disk.
                rawAppend(ctx, raw.toString());
                if (sb.length() > 0) {
                    try (FileOutputStream o = new FileOutputStream(ef, true)) { o.write(sb.toString().getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
                }
                // Real progress: the ring says how many bytes it still holds after each batch (0.65).
                if (startLeft < 0 && b.bytesLeft > 0) startLeft = b.bytesLeft;
                if (startLeft > 0) pct = (int) (100 - 100 * Math.min(b.bytesLeft, startLeft) / startLeft);
                boolean progressed = b.progressed(cur), tail = b.tail(cur);
                if (progressed) { cur = b.nextCursor; write(ctx, "cursor", String.valueOf(cur)); }
                flush = b.bytesLeft == 0;
                if (!progressed) {
                    if (b.bytesLeft == 0) { complete = true; break; }
                    throw new Exception("The ring says it has more data but sent none. Sync again later.");
                }
                // A worn ring keeps adding a few events on every pass, so an empty pass may never come.
                if (tail) {
                    if (++tailPasses >= RingProto.MAX_TAIL_PASSES) { complete = true; break; }
                } else tailPasses = 0;
            }
            // The newest event was written just now, so it pairs ring time with the phone's clock.
            if (newest > 0) {
                String anchor = "A " + newest + " " + (System.currentTimeMillis() / 1000) + "\n";
                try (Writer w = new OutputStreamWriter(new FileOutputStream(ef, true), StandardCharsets.UTF_8)) { w.write(anchor); }
                rawAppend(ctx, anchor);
            }
            if (!complete) throw new Exception("This sync reached its read limit. Sync again to continue from the last saved batch.");
            // Keep the raw readings until the UI confirms the derived days were durably saved.
            write(ctx, "lastSync", String.valueOf(System.currentTimeMillis()));
            trace(ctx, "Sync finished: " + res.events + " kept readings, battery " + res.battery + ", cursor " + cur);
            return res;
        } finally { if (batches > 0) lap("read, " + batches + (batches == 1 ? " batch" : " batches")); lapEnd(); close(); }
    }

    /* Live heart rate while a workout or a breathing session is open (0.51). Holds the ring until stop is set or maxMs
       passes, then puts its measurements back to automatic. Readings go to the listener as they come.
       workout: { kind of activity, resting, maximum heart rate } uses the ring's own exercise measurement (0.125);
       null is a still hand, read beat by beat. Beats are never used in a workout: a moving hand hides some of them, and
       the rest read as a slow, believable heart rate. */
    interface Beat { void beat(int bpm); void state(String s); }
    static long ASK_MS = 2000, SAME_MS = 30000, CHECK_MS = 30000;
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
            throw new Exception("The ring did not start its workout heart rate.");
    }

    /* Asks for the newest value every 2 seconds. A reply that hasn't changed at all for 30 seconds is an old value, not
       a steady heart rate, and is not passed on. The ring log gets how it went, never the heart rate itself. */
    private void exercise(Beat out, java.util.concurrent.atomic.AtomicBoolean stop, long end, int[] w) throws Exception {
        startExercise(w);
        out.state("live");
        hush = true;
        byte[] last = null;
        long changed = 0, check = SystemClock.elapsedRealtime() + CHECK_MS, note = 0;
        int asked = 0, got = 0, silent = 0;
        String how = "";
        try {
            while (!stop.get() && SystemClock.elapsedRealtime() < end) {
                long t0 = SystemClock.elapsedRealtime();
                if (t0 >= check) {
                    check = t0 + CHECK_MS;
                    RingProto.Packet st = RingProto.findExt(request(RingProto.reqParamRead(RingProto.FEATURE_EXERCISE_HR), ext(0x21), QUIET_MS), 0x21);
                    if (st != null && st.payload.length > 2 && st.u8(2) != RingProto.MODE_REQUESTED) { hush = false; t("workout heart rate had stopped (mode " + st.u8(2) + "), started again"); startExercise(w); hush = true; }
                }
                RingProto.Packet p = RingProto.findExt(request(RingProto.reqFeatureLatest(RingProto.FEATURE_EXERCISE_HR), ext(0x25), QUIET_MS), 0x25);
                asked++;
                if (p == null) { if (++silent >= 10) throw new Exception("The ring stopped answering."); }
                else {
                    silent = 0;
                    long now = SystemClock.elapsedRealtime();
                    if (last == null || !java.util.Arrays.equals(last, p.payload)) { last = p.payload; changed = now; }
                    int bpm = RingProto.workoutBpm(p);
                    if (bpm > 0 && now - changed < SAME_MS) { got++; out.beat(bpm); }
                    if (p.payload.length > 4) how = "result " + p.u8(2) + ", status " + p.u8(3) + ", state " + p.u8(4) + ", " + p.payload.length + " bytes";
                }
                if (t0 >= note) { note = t0 + 300000; trace(ctx, "  workout heart rate: asked " + asked + ", readings " + got + ", " + how); }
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
        prune(eventsFile(c), cursor(c));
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
