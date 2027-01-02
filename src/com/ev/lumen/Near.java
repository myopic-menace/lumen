package com.ev.lumen;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/* What is in Bluetooth reach right now, and how strong its signal is: heart rate straps to choose from, or the paired ring
   someone has lost in the house. It only listens; it connects to nothing. It runs while its page is open, 10 minutes at most. */
@android.annotation.SuppressLint("MissingPermission")
final class Near {
    private Near() { }
    private static final long MOST = 600000;
    private static final Map<String, Object[]> seen = new LinkedHashMap<String, Object[]>(); // address -> { name, rssi smoothed, at }
    private static BluetoothLeScanner on;
    private static ScanCallback cb;
    private static String error = "";
    private static final Handler ui = new Handler(Looper.getMainLooper());
    private static final Runnable late = new Runnable() { @Override public void run() { stop(); } };

    static synchronized void start(Context c, final boolean ring) {
        stop();
        synchronized (seen) { seen.clear(); }
        error = "";
        BluetoothManager m = (BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null || !a.isEnabled()) { error = "Bluetooth is off"; return; }
        BluetoothLeScanner sc = a.getBluetoothLeScanner();
        if (sc == null) { error = "Bluetooth is off"; return; }
        // A link from pairing that is still up would keep the ring from showing itself.
        if (ring) RingLink.dropWarm();
        List<ScanFilter> f = new ArrayList<ScanFilter>();
        if (ring) {
            f.add(new ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(RingProto.SERVICE)).build());
            f.add(new ScanFilter.Builder().setManufacturerData(RingProto.MAKER_COMPANY, new byte[0]).build());
        } else f.add(new ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(StrapProto.SERVICE)).build());
        cb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) {
                BluetoothDevice d = r.getDevice();
                if (d == null) return;
                ScanRecord rec = r.getScanRecord();
                List<ParcelUuid> us = rec == null ? null : rec.getServiceUuids();
                String name = rec == null ? null : rec.getDeviceName();
                if (ring && RingProto.isCase(us != null && us.contains(ParcelUuid.fromString(RingProto.CASE_SERVICE)), name)) return;
                synchronized (seen) {
                    Object[] was = seen.get(d.getAddress());
                    long now = System.currentTimeMillis();
                    // One reading jumps by 10 and more as a hand or a cushion gets in the way.
                    double s = was == null || now - (Long) was[2] > 8000 ? r.getRssi() : (Double) was[1] + ((double) r.getRssi() - (Double) was[1]) * 0.3;
                    seen.put(d.getAddress(), new Object[]{ name != null ? name : was == null ? "" : was[0], s, now });
                }
            }
            @Override public void onScanFailed(int code) { error = code == 6 ? "Android paused Bluetooth searching. Wait a minute, then try again" : "Android couldn't search (code " + code + ")"; }
        };
        try {
            sc.startScan(f, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
            on = sc;
            ui.postDelayed(late, MOST);
        } catch (RuntimeException e) { error = "Android couldn't search: " + e.getMessage(); cb = null; }
    }

    static synchronized void stop() {
        ui.removeCallbacks(late);
        if (on != null && cb != null) try { on.stopScan(cb); } catch (Exception ignored) { }
        on = null; cb = null;
    }

    /* known: the address of the ring Lumen is paired with. Rings of someone else in the house are marked as not this one. */
    static synchronized JSONObject take(String known) throws Exception {
        JSONObject o = new JSONObject();
        JSONArray l = new JSONArray();
        long now = System.currentTimeMillis();
        synchronized (seen) {
            for (Map.Entry<String, Object[]> e : seen.entrySet()) {
                Object[] v = e.getValue();
                l.put(new JSONObject().put("id", e.getKey()).put("name", v[0]).put("rssi", Math.round((Double) v[1])).put("ago", now - (Long) v[2]).put("mine", known != null && known.equalsIgnoreCase(e.getKey())));
            }
        }
        return o.put("ok", error.isEmpty()).put("error", error).put("on", on != null).put("list", l);
    }
}
