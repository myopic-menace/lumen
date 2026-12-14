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
   ring's factory reset or firmware commands. */
@SuppressLint("MissingPermission")
final class RingLink {
    interface Progress { void step(String msg); }

    static final String KEY = "ring_key";
    // One ring conversation at a time across the app and the morning background read.
    static final java.util.concurrent.atomic.AtomicBoolean BUSY = new java.util.concurrent.atomic.AtomicBoolean(false);
    static final long QUIET_MS = 1500, DRAIN_QUIET_MS = 6000;

    private final Context ctx;
    private final Progress progress;
    private volatile BluetoothGatt gatt;
    private volatile boolean disconnected;
    private volatile int connectionAttempt;
    private BluetoothGattCharacteristic writeChar;
    private final LinkedBlockingQueue<byte[]> notes = new LinkedBlockingQueue<byte[]>();
    private final LinkedBlockingQueue<int[]> ops = new LinkedBlockingQueue<int[]>();
    private static final int OP_CONN = 1, OP_MTU = 2, OP_SVC = 3, OP_DESC = 4, OP_WRITE = 5;

    RingLink(Context c, Progress p) { ctx = c.getApplicationContext(); progress = p; }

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
        Secrets.put(c, KEY, null);
        File[] l = dir(c).listFiles();
        if (l != null) for (File f : l) f.delete();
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
                if (!current()) return;
                disconnected = state == BluetoothProfile.STATE_DISCONNECTED;
                ops.offer(new int[]{ OP_CONN, status, state });
            }
            @Override public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
                if (current()) ops.offer(new int[]{ OP_MTU, status, mtu });
            }
            @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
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

    BluetoothDevice scan(long ms) throws Exception {
        BluetoothLeScanner sc = adapter().getBluetoothLeScanner();
        if (sc == null) throw new Exception("Bluetooth is off. Turn it on, then try again.");
        final Map<String, BluetoothDevice> found = new LinkedHashMap<String, BluetoothDevice>();
        final AtomicInteger failure = new AtomicInteger(-1);
        final CountDownLatch observed = new CountDownLatch(1);
        ScanCallback scb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) {
                BluetoothDevice d = r.getDevice();
                if (d != null) {
                    synchronized (found) { found.put(d.getAddress(), d); }
                    observed.countDown();
                }
            }
            @Override public void onScanFailed(int code) { failure.set(code); observed.countDown(); }
        };
        List<ScanFilter> f = Collections.singletonList(new ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(RingProto.SERVICE)).build());
        sc.startScan(f, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scb);
        try {
            if (observed.await(ms, TimeUnit.MILLISECONDS) && failure.get() < 0) {
                // Give a second nearby ring time to appear; never guess which to configure.
                Thread.sleep(1600);
            }
        } finally { try { sc.stopScan(scb); } catch (Exception ignored) { } }
        if (failure.get() == 6) // ScanCallback.SCAN_FAILED_SCANNING_TOO_FREQUENTLY
            throw new Exception("Android paused Bluetooth scanning after several tries. Wait a minute, then try again.");
        if (failure.get() >= 0)
            throw new Exception("Android couldn't scan for the ring (code " + failure.get() + "). Check Bluetooth and Nearby devices, then retry.");
        synchronized (found) {
            if (found.size() > 1)
                throw new Exception("More than one ring was found. Move other rings away, then try again.");
            return found.isEmpty() ? null : found.values().iterator().next();
        }
    }

    private void open(BluetoothDevice d) throws Exception {
        ops.clear(); notes.clear();
        disconnected = false;
        gatt = d.connectGatt(ctx, false, callbacks(++connectionAttempt), BluetoothDevice.TRANSPORT_LE);
        if (gatt == null) throw new Exception("Android couldn't start a connection. Turn Bluetooth off and back on, then retry.");
        int[] c = waitOp(OP_CONN, 20000);
        if (c == null || c[1] != BluetoothGatt.GATT_SUCCESS || c[2] != BluetoothProfile.STATE_CONNECTED)
            throw new Exception("Could not connect to the ring. Put it on its charger next to the phone and try again.");
    }

    void connect(BluetoothDevice d) throws Exception {
        progress.step("Connecting to the ring");
        try { open(d); }
        catch (Exception first) {
            // Android often fails the first attempt to a device it has just seen; one more try usually works.
            close();
            progress.step("Connecting to the ring again");
            Thread.sleep(1200);
            open(d);
        }

        // Pair at the Bluetooth level before anything else: a reset ring refuses requests on a plain link.
        if (d.getBondState() != BluetoothDevice.BOND_BONDED) {
            progress.step("Pairing over Bluetooth. Tap Pair if the phone asks.");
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
                Thread.sleep(250);
            }
            if (d.getBondState() != BluetoothDevice.BOND_BONDED)
                throw new Exception("Bluetooth pairing wasn't completed. Keep Lumen open and accept the Android Pair prompt, then retry.");
            // Let Android finish encrypting the link before the next request.
            Thread.sleep(600);
            if (disconnected) throw linkLost();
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
        progress.step("Setting up ring replies");
        for (BluetoothGattCharacteristic ch : svc.getCharacteristics()) {
            int p = ch.getProperties();
            boolean notify = (p & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0, indicate = (p & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0;
            if (!notify && !indicate) continue;
            BluetoothGattDescriptor dsc = ch.getDescriptor(UUID.fromString(RingProto.CCCD));
            if (dsc == null) continue;
            byte[] v = notify ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE;
            if (!gatt.setCharacteristicNotification(ch, true) || !writeDescriptor(dsc, v))
                throw new Exception("Android couldn't enable ring replies. Keep the ring on the charger and retry.");
            int[] status = waitOp(OP_DESC, 5000);
            if (status == null || status[1] != BluetoothGatt.GATT_SUCCESS)
                throw new Exception("The ring didn't confirm its reply channel. Keep it on the charger and retry.");
            listening = true;
        }
        if (!listening) throw new Exception("This ring did not expose a reply channel Lumen can use.");
    }

    @SuppressWarnings("deprecation")
    private boolean writeDescriptor(BluetoothGattDescriptor d, byte[] v) {
        if (Build.VERSION.SDK_INT >= 33) return gatt.writeDescriptor(d, v) == 0;
        return d.setValue(v) && gatt.writeDescriptor(d);
    }

    @SuppressWarnings("deprecation")
    private void send(byte[] req) throws Exception {
        if (disconnected) throw linkLost();
        boolean ok;
        if (Build.VERSION.SDK_INT >= 33) ok = gatt.writeCharacteristic(writeChar, req, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == 0;
        else { writeChar.setValue(req); writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT); ok = gatt.writeCharacteristic(writeChar); }
        if (!ok) throw new Exception("Could not send to the ring.");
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
            if (n == null) return out;
            boolean end = false;
            for (RingProto.Packet p : RingProto.parseMany(n)) { out.add(p); if (done != null && done.done(p)) end = true; }
            if (end) return out;
        }
    }

    void close() {
        connectionAttempt++;
        BluetoothGatt g = gatt; gatt = null; writeChar = null;
        if (g != null) { try { g.disconnect(); } catch (Exception ignored) { } try { g.close(); } catch (Exception ignored) { } }
    }

    /* ---------- steps ---------- */
    private int authenticationResult(byte[] key) throws Exception {
        progress.step("Signing in to the ring");
        byte[] nonce = RingProto.findNonce(request(RingProto.reqAuthNonce(), ext(0x2c), QUIET_MS));
        if (nonce == null) throw new Exception("The ring did not answer. Keep it close to the phone and try again.");
        return RingProto.findAuthResult(request(RingProto.reqAuthenticate(RingProto.encryptNonce(key, nonce)), ext(0x2e), QUIET_MS));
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

    /* Ring 5 setup the official app runs after signing in. Best effort: a refusal only costs speed. */
    void setupStream() {
        try {
            request(RingProto.reqStreamSubscribe(), tag(0x17), QUIET_MS);
            for (int[] s : RingProto.RING5_SUBSCRIPTIONS) request(RingProto.reqEventSubscribe(s[0], s[1]), tag(0x19), QUIET_MS);
            for (int id : new int[]{ 0x02, 0x04, 0x0b, 0x0d, 0x03, 0x0b, 0x10 }) request(RingProto.reqParamRead(id), ext(0x21), QUIET_MS);
        } catch (Exception e) { App.logError(ctx, "ring setup: " + e.getMessage()); }
    }

    /* ---------- the two things Lumen does ---------- */

    /* Install a new key on a factory-reset ring. The key is saved before it is sent, so a
       crash halfway never leaves the ring with a key Lumen has lost. */
    int pair() throws Exception {
        if (paired(ctx)) throw new Exception("The ring is already paired. Use Sync now.");
        if (Secrets.has(ctx, KEY)) return resumePair();
        progress.step("Looking for the ring. Keep it on its charger next to the phone.");
        BluetoothDevice d = scan(25000);
        if (d == null) throw new Exception("No ring found. Put it on its charger next to the phone and try again.");
        // A bond the phone kept from before the reset no longer matches the ring, and Android won't replace it by itself.
        boolean remembered = d.getBondState() == BluetoothDevice.BOND_BONDED;
        try {
            try { connect(d); }
            catch (Exception e) {
                if (!remembered) throw e;
                throw new Exception("The phone still remembers this ring from before its reset, and the ring no longer accepts that. Open the phone's Bluetooth settings, forget the ring there, then tap Pair again.");
            }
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
            return finishPair();
        } finally { close(); }
    }

    private void installSavedKey(byte[] key, boolean newPair) throws Exception {
        progress.step("Giving the ring Lumen's key");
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
        progress.step("Resuming setup for this ring");
        try {
            BluetoothAdapter bt = adapter();
            BluetoothDevice d = null;
            if (addr != null && BluetoothAdapter.checkBluetoothAddress(addr)) {
                d = bt.getRemoteDevice(addr);
                try { connect(d); } catch (Exception e) { close(); d = null; }
            }
            if (d == null) {
                // No saved address (a restored key), or it went stale: look for the ring instead.
                // Its answer to the saved key below still decides whether anything is written to it.
                progress.step("Looking for the ring");
                d = scan(20000);
                if (d == null) throw new Exception("No ring found. Put it on its charger next to the phone and try again.");
                connect(d);
            }
            write(ctx, "address", d.getAddress());
            byte[] key = RingProto.unhex(hex);
            int result = authenticationResult(key);
            // On an explicit retry, the same device may report it is still factory reset
            // (the attempt stopped before provisioning). Reuse the saved key, never generate another.
            // A timeout, foreign key, or any other status must not cause a provisioning write.
            if (result == 2) {
                installSavedKey(key, false);
                authenticate(key);
            } else if (result != 0) throw new Exception(RingProto.authMessage(result));
            return finishPair();
        } finally { close(); }
    }

    private int finishPair() throws Exception {
        progress.step("Turning on ring measurements");
        // The key is on the ring by now. These extras are repeated or retried by every sync,
        // so only a lost link stops the pairing here.
        try { request(RingProto.reqSetNotification(0xbf), null, QUIET_MS); }
        catch (Exception e) { if (disconnected) throw e; App.logError(ctx, "ring notifications: " + e.getMessage()); }
        for (int f : RingProto.CAPTURE_FEATURES) {
            try { request(RingProto.reqSetFeatureMode(f, 1), ext(0x23), QUIET_MS); }
            catch (Exception e) { if (disconnected) throw e; App.logError(ctx, "feature " + f + ": " + e.getMessage()); }
        }
        try { syncTime(); }
        catch (Exception e) { if (disconnected) throw e; App.logError(ctx, "ring clock: " + e.getMessage()); }
        int b = battery();
        write(ctx, "paired", "1");
        write(ctx, "battery", String.valueOf(b));
        return b;
    }

    static final class SyncResult { int events; int battery; }

    /* Read everything new from the ring. Events go to ring/events.txt; the cursor is
       saved after each batch, so a dropped link resumes where it stopped. */
    SyncResult sync() throws Exception {
        if (!BUSY.compareAndSet(false, true)) throw new Exception("The ring is busy. Try again in a moment.");
        try { return syncLocked(); } finally { BUSY.set(false); }
    }
    private SyncResult syncLocked() throws Exception {
        if (!paired(ctx)) throw new Exception("Finish pairing the ring before syncing.");
        String hexKey = Secrets.get(ctx, KEY);
        if (hexKey == null) throw new Exception("No ring is paired.");
        byte[] key = RingProto.unhex(hexKey);
        BluetoothDevice d = null;
        String addr = read(ctx, "address");
        if (addr != null && BluetoothAdapter.checkBluetoothAddress(addr)) d = adapter().getRemoteDevice(addr);
        SyncResult res = new SyncResult();
        try {
            if (d == null) d = need(scan(20000));
            try { connect(d); }
            catch (Exception e) {
                close();
                progress.step("Looking for the ring");
                BluetoothDevice s = need(scan(20000));
                connect(s);
                d = s;
            }
            authenticate(key);
            if (d != null) write(ctx, "address", d.getAddress());
            setupStream();
            syncTime();
            res.battery = battery();
            write(ctx, "battery", String.valueOf(res.battery));
            long cur = cursor(ctx), newest = -1;
            boolean flush = true, complete = false;
            File ef = eventsFile(ctx);
            for (int i = 0; i < 5000; i++) {
                progress.step("Reading the ring: " + res.events + " new readings");
                List<RingProto.Packet> ps = new ArrayList<RingProto.Packet>();
                if (flush) ps.addAll(request(RingProto.reqDataFlush(), tag(0x29), QUIET_MS));
                ps.addAll(request(RingProto.reqGetEvent(cur, 255), tag(0x11), DRAIN_QUIET_MS));
                RingProto.Batch b = RingProto.decodeBatch(ps, cur);
                if (b.bytesLeft < 0) throw new Exception("The link dropped while reading. Sync again to carry on.");
                StringBuilder sb = new StringBuilder();
                for (RingProto.Event e : b.events) {
                    newest = Math.max(newest, e.ts);
                    if (!RingProto.keep(e.tag)) continue;
                    sb.append("E ").append(Integer.toHexString(e.tag)).append(' ').append(e.ts).append(' ').append(RingProto.hex(e.body)).append('\n');
                    res.events++;
                }
                if (sb.length() > 0) {
                    try (FileOutputStream o = new FileOutputStream(ef, true)) { o.write(sb.toString().getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
                }
                boolean progressed = b.progressed(cur);
                if (progressed) { cur = b.nextCursor; write(ctx, "cursor", String.valueOf(cur)); }
                flush = b.bytesLeft == 0;
                if (!progressed) {
                    if (b.bytesLeft == 0) { complete = true; break; }
                    throw new Exception("The ring says it has more data but sent none. Sync again later.");
                }
            }
            // The newest event was written just now, so it pairs ring time with the phone's clock.
            if (newest > 0) {
                try (Writer w = new OutputStreamWriter(new FileOutputStream(ef, true), StandardCharsets.UTF_8)) {
                    w.write("A " + newest + " " + (System.currentTimeMillis() / 1000) + "\n");
                }
            }
            if (!complete) throw new Exception("This sync reached its read limit. Sync again to continue from the last saved batch.");
            // Keep the raw readings until the UI confirms the derived days were durably saved.
            write(ctx, "lastSync", String.valueOf(System.currentTimeMillis()));
            return res;
        } finally { close(); }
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
