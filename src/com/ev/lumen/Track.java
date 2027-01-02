package com.ev.lumen;

import android.Manifest;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/* Keeps Lumen running while a workout or breathing session started in it is measured. Its notification shows the whole
   time. Two reasons, alone or together:

   - Live heart rate from the ring (Live.java, 0.130.1). Without this Android stops Lumen a few seconds after the screen
     goes off, the ring lets go, and the heart rate of the rest of the workout is lost.
   - Distance for a walk or run, for the cardio fitness estimate (fitwalk.js). Only after the owner turned that on. Every
     5 seconds it keeps the time, the distance so far and the height; the places themselves are never stored, logged or
     handed to the page. */
public final class Track extends Service implements LocationListener, SensorEventListener {
    static final long EVERY = 5000, MAX_MS = Live.MAX_MS;

    private static final List<double[]> fixes = new ArrayList<double[]>(); // [unix ms, metres, height or NaN]
    private static final List<Double> heights = new ArrayList<Double>();   // GPS height above sea level
    private static volatile String state = "off";
    private static volatile boolean wanted = false, up = false;
    private static volatile boolean gps = false, pulse = false, anew = false; // what it runs for; anew: the distance starts at zero
    private static PowerManager.WakeLock awake;
    private static volatile double goal = 0; // metres at which to buzz, 0 for none

    private Dist dist;
    private long lastKept, startedAt;
    private boolean listening = false;
    private double press = Double.NaN;

    static boolean allowed(Context c) { return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    /* Called with Lumen on screen, right after the workout's notification is up. */
    static void begin(Context c, boolean distance, boolean heart, boolean again) {
        pulse = heart && c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        // The page asked again for the heart rate only: a distance being measured carries on.
        if (!(again && distance && wanted && gps)) {
            synchronized (fixes) { fixes.clear(); heights.clear(); }
            state = "off"; goal = 0;
            gps = distance && allowed(c);
            anew = gps;
            if (gps) state = "looking"; else if (distance) state = "error: Lumen has no permission for precise location";
        }
        wanted = gps || pulse;
        if (!wanted) { stop(c); return; }
        stayAwake(c, pulse);
        try { c.startForegroundService(new Intent(c, Track.class)); }
        catch (Exception e) { App.logError(c, "track: " + e.getMessage()); if (!up) { wanted = false; if (gps) state = "error: " + e.getMessage(); gps = false; } }
    }
    static void finish(Context c) {
        goal = 0; stop(c);
        synchronized (fixes) { fixes.clear(); heights.clear(); }
        state = "off";
    }
    /* Lumen was closed: measuring ends, and what the page has not taken yet waits for it to open again. */
    static void stop(Context c) {
        wanted = gps = pulse = false; stayAwake(c, false);
        // A service told to stop before it has shown its notification takes Lumen down with it; it sees wanted is off and ends itself.
        if (up) try { c.stopService(new Intent(c, Track.class)); } catch (Exception ignored) { }
    }
    /* The heart rate has ended by itself, after its longest time: only a distance still being measured goes on. */
    static void heartOver(Context c) { pulse = false; stayAwake(c, false); if (!gps) stop(c); }
    /* The ring is asked for a value every 2 seconds, which a sleeping processor would not do. */
    private static synchronized void stayAwake(Context c, boolean on) {
        try {
            if (awake == null) {
                if (!on) return;
                awake = c.getApplicationContext().getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lumen:workout");
                awake.setReferenceCounted(false);
            }
            if (on) awake.acquire(MAX_MS); else if (awake.isHeld()) awake.release();
        } catch (RuntimeException e) { App.logError(c, "workout hold: " + e.getMessage()); }
    }

    /* The timed mile: buzz once when the distance gets there, also with the screen off and the page asleep. */
    static void goal(double metres) { goal = metres; }
    private void arrived() { goal = 0; buzz(this); }
    static void buzz(Context c) {
        try {
            VibratorManager vm = c.getSystemService(VibratorManager.class);
            Vibrator vb = vm == null ? null : vm.getDefaultVibrator();
            // As an alarm: Android drops an ordinary buzz from an app that is not on screen.
            if (vb != null && vb.hasVibrator()) vb.vibrate(VibrationEffect.createWaveform(new long[]{ 0, 350, 150, 350, 150, 600 }, -1),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        } catch (Exception e) { App.logError(c, "track buzz: " + e.getMessage()); }
    }

    /* The state, the height above sea level, and the fixes from index `from` on, added to a live reply. */
    static void put(JSONObject o, int from) throws Exception {
        o.put("gps", state);
        JSONArray a = new JSONArray();
        synchronized (fixes) {
            for (int i = Math.max(0, from); i < fixes.size(); i++) {
                double[] f = fixes.get(i);
                a.put(new JSONArray().put((long) f[0]).put(Math.round(f[1] * 10) / 10.0).put(Double.isNaN(f[2]) ? JSONObject.NULL : (Object) (Math.round(f[2] * 10) / 10.0)));
            }
            o.put("fixN", fixes.size());
            if (!heights.isEmpty()) {
                double[] h = new double[heights.size()];
                for (int i = 0; i < h.length; i++) h[i] = heights.get(i);
                Arrays.sort(h);
                o.put("altM", Math.round(h[h.length / 2]));
            }
        }
        o.put("fix", a);
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        try {
            Notification n = Live.current(this);
            boolean place = gps; // read once: finish() can clear it at any moment
            boolean ring = pulse || !place && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
            startForeground(Live.ID, n, (place || !ring ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0) | (ring ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : 0));
            up = true;
            if (!wanted) { stopSelf(); return START_NOT_STICKY; }
            if (!place) quiet();
            else if (anew || !listening) { anew = false; listen(); }
        } catch (Exception e) {
            if (gps) state = "error: " + e.getMessage();
            App.logError(this, "track: " + e.getMessage()); stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void listen() {
        quiet();
        dist = new Dist(); lastKept = 0; startedAt = System.currentTimeMillis();
        LocationManager lm = getSystemService(LocationManager.class);
        if (lm == null || !lm.getAllProviders().contains(LocationManager.GPS_PROVIDER)) { state = "error: This phone has no GPS"; gps = false; if (!pulse) stopSelf(); return; }
        if (!lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) state = "error: Location is off on this phone";
        lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0f, this, Looper.getMainLooper());
        listening = true;
        // The barometer tells slopes far better than GPS height does.
        SensorManager sm = getSystemService(SensorManager.class);
        Sensor b = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_PRESSURE);
        if (b != null) sm.registerListener(this, b, SensorManager.SENSOR_DELAY_NORMAL);
    }
    private void quiet() {
        if (!listening) return;
        listening = false;
        try { getSystemService(LocationManager.class).removeUpdates(this); } catch (Exception ignored) { }
        try { getSystemService(SensorManager.class).unregisterListener(this); } catch (Exception ignored) { }
    }

    @Override
    public void onLocationChanged(Location l) {
        long now = System.currentTimeMillis();
        if (!wanted || !gps || now - startedAt > MAX_MS) { quiet(); if (!pulse) stopSelf(); return; }
        if (!dist.add(l.getElapsedRealtimeNanos() / 1000000L, l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : 999f, l.hasSpeed() ? l.getSpeed() : -1)) return;
        state = "live";
        if (goal > 0 && dist.metres() >= goal) arrived();
        if (now - lastKept < EVERY - 500) return;
        lastKept = now;
        double alt = l.hasAltitude() ? l.getAltitude() : Double.NaN, h = Double.isNaN(press) ? alt : press;
        synchronized (fixes) {
            if (fixes.size() < 4000) fixes.add(new double[]{ now, dist.metres(), h });
            if (!Double.isNaN(alt) && heights.size() < 4000) heights.add(alt);
        }
    }
    @Override public void onProviderDisabled(String p) { state = "error: Location is off on this phone"; }
    @Override public void onProviderEnabled(String p) { state = "looking"; }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }

    @Override public void onSensorChanged(SensorEvent e) {
        double h = SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, e.values[0]);
        press = Double.isNaN(press) ? h : press + (h - press) * 0.1;
    }
    @Override public void onAccuracyChanged(Sensor s, int a) { }

    // Lumen swiped away from recents: a breathing session ends with it. A workout goes on, with its notification.
    @Override public void onTaskRemoved(Intent i) { if (Live.keepsOn()) return; Live.stopStream(); stop(this); stopSelf(); }
    @Override public void onDestroy() { up = false; quiet(); stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy(); }
}
