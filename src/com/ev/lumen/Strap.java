package com.ev.lumen;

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
import android.os.ParcelUuid;
import android.os.SystemClock;

import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/* Heart rate from a Bluetooth chest strap or armband during a workout. It speaks the standard, so no maker's app is
   needed, and nothing is paired or written to it beyond "send me your heart rate". The one the owner chose is known by
   its address (MainActivity keeps it in the page's own saved state). It is always looked for first: a strap only shows
   itself while it is worn, and that is how Lumen knows to use it. */
@android.annotation.SuppressLint("MissingPermission")
final class Strap {
    static long CONNECT_MS = 12000, QUIET_MS = 12000, NONE_MS = 45000;
    private static final Object UP = new Object(), LISTED = new Object(), ON = new Object(), DOWN = new Object();

    private static BluetoothLeScanner scanner(Context c) {
        BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        return a == null || !a.isEnabled() ? null : a.getBluetoothLeScanner();
    }

    /* The strap, when it shows itself within ms; null when it doesn't. stop ends the wait early. */
    static BluetoothDevice find(Context c, final String addr, long ms, AtomicBoolean stop) throws InterruptedException {
        BluetoothLeScanner sc = scanner(c);
        if (sc == null || addr == null) return null;
        final AtomicReference<BluetoothDevice> got = new AtomicReference<BluetoothDevice>();
        final CountDownLatch done = new CountDownLatch(1);
        ScanCallback cb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) {
                BluetoothDevice d = r.getDevice();
                if (d != null && addr.equalsIgnoreCase(d.getAddress())) { got.set(d); done.countDown(); }
            }
            @Override public void onScanFailed(int code) { done.countDown(); }
        };
        sc.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(StrapProto.SERVICE)).build()),
            new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
        try {
            long end = SystemClock.elapsedRealtime() + ms;
            while (!stop.get() && SystemClock.elapsedRealtime() < end && !done.await(200, TimeUnit.MILLISECONDS)) { }
        } finally { try { sc.stopScan(cb); } catch (Exception ignored) { } }
        return got.get();
    }

    /* Streams until stop is set or the time is over. Throws when the strap is lost, silent, or gives no heart rate for
       45 seconds, so that the ring can take over. */
    static void live(Context c, BluetoothDevice d, RingLink.Beat out, AtomicBoolean stop, long maxMs) throws Exception {
        final LinkedBlockingQueue<Object> in = new LinkedBlockingQueue<Object>();
        final AtomicBoolean over = new AtomicBoolean(false);
        BluetoothGatt g = d.connectGatt(c, false, new BluetoothGattCallback() {
            @Override public void onConnectionStateChange(BluetoothGatt x, int status, int state) { if (!over.get()) in.offer(state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS ? UP : DOWN); }
            @Override public void onServicesDiscovered(BluetoothGatt x, int status) { if (!over.get()) in.offer(status == BluetoothGatt.GATT_SUCCESS ? LISTED : DOWN); }
            @Override public void onDescriptorWrite(BluetoothGatt x, BluetoothGattDescriptor y, int status) { if (!over.get()) in.offer(status == BluetoothGatt.GATT_SUCCESS ? ON : DOWN); }
            @SuppressWarnings("deprecation")
            @Override public void onCharacteristicChanged(BluetoothGatt x, BluetoothGattCharacteristic ch) { byte[] v = ch.getValue(); if (!over.get() && v != null) in.offer(v.clone()); }
            @Override public void onCharacteristicChanged(BluetoothGatt x, BluetoothGattCharacteristic ch, byte[] v) { if (!over.get() && v != null) in.offer(v.clone()); }
        }, BluetoothDevice.TRANSPORT_LE);
        if (g == null) throw new Exception("Android couldn't connect to the chest strap.");
        try {
            await(in, UP, stop);
            if (!stop.get() && !g.discoverServices()) throw new Exception("The chest strap didn't answer.");
            await(in, LISTED, stop);
            if (stop.get()) return;
            BluetoothGattService s = g.getService(UUID.fromString(StrapProto.SERVICE));
            BluetoothGattCharacteristic ch = s == null ? null : s.getCharacteristic(UUID.fromString(StrapProto.MEASURE));
            BluetoothGattDescriptor cc = ch == null ? null : ch.getDescriptor(UUID.fromString(StrapProto.CCCD));
            if (cc == null || !g.setCharacteristicNotification(ch, true) || !subscribe(g, cc)) throw new Exception("The chest strap doesn't share its heart rate.");
            await(in, ON, stop);
            out.state("live");
            long end = SystemClock.elapsedRealtime() + maxMs, packet = SystemClock.elapsedRealtime(), heard = packet;
            while (!stop.get() && SystemClock.elapsedRealtime() < end) {
                Object o = in.poll(500, TimeUnit.MILLISECONDS);
                long now = SystemClock.elapsedRealtime();
                if (o == DOWN) throw new Exception("The chest strap disconnected.");
                if (o instanceof byte[]) {
                    packet = now;
                    int b = StrapProto.bpm((byte[]) o);
                    if (b > 0) { heard = now; out.beat(b); }
                }
                if (now - packet > QUIET_MS || now - heard > NONE_MS) throw new Exception("The chest strap isn't giving a heart rate.");
            }
        } finally {
            over.set(true);
            try { g.disconnect(); } catch (Exception ignored) { }
            try { g.close(); } catch (Exception ignored) { }
        }
    }

    private static void await(LinkedBlockingQueue<Object> in, Object want, AtomicBoolean stop) throws Exception {
        long end = SystemClock.elapsedRealtime() + CONNECT_MS;
        while (!stop.get()) {
            long left = end - SystemClock.elapsedRealtime();
            if (left <= 0) throw new Exception("The chest strap didn't answer.");
            Object o = in.poll(Math.min(left, 300), TimeUnit.MILLISECONDS);
            if (o == DOWN) throw new Exception("The chest strap disconnected.");
            if (o == want) return;
        }
    }

    @SuppressWarnings("deprecation")
    private static boolean subscribe(BluetoothGatt g, BluetoothGattDescriptor d) {
        if (android.os.Build.VERSION.SDK_INT >= 33) return g.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0;
        d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
        return g.writeDescriptor(d);
    }
}
