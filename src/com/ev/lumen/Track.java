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
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/* Distance for a walk or run started in Lumen, for the cardio fitness estimate (fitwalk.js). Only runs after the owner
   turned that on, only while the workout runs, and its notification shows the whole time. Every 5 seconds it keeps the
   time, the distance so far and the height; the places themselves are never stored, logged or handed to the page. */
public final class Track extends Service implements LocationListener, SensorEventListener {
    static final long EVERY = 5000, MAX_MS = Live.MAX_MS;

    private static final List<double[]> fixes = new ArrayList<double[]>(); // [unix ms, metres, height or NaN]
    private static final List<Double> heights = new ArrayList<Double>();   // GPS height above sea level
    private static volatile String state = "off";
    private static volatile boolean wanted = false, up = false;
    private static volatile double goal = 0; // metres at which to buzz, 0 for none

    private Dist dist;
    private long lastKept, startedAt;
    private boolean listening = false;
    private double press = Double.NaN;

    static boolean allowed(Context c) { return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    /* Called with Lumen on screen, right after the workout's notification is up. */
    static void begin(Context c, boolean again) {
        if (again && wanted) return; // the page asked again for the heart rate only: the distance carries on
        synchronized (fixes) { fixes.clear(); heights.clear(); }
        state = "off"; wanted = false; goal = 0;
        if (!allowed(c)) { state = "error: Lumen has no permission for precise location"; return; }
        wanted = true; state = "looking";
        try { c.startForegroundService(new Intent(c, Track.class)); }
        catch (Exception e) { wanted = false; state = "error: " + e.getMessage(); App.logError(c, "track: " + e.getMessage()); }
    }
    static void finish(Context c) {
        wanted = false; goal = 0;
        // A service told to stop before it has shown its notification takes Lumen down with it; it sees wanted is off and ends itself.
        if (up) try { c.stopService(new Intent(c, Track.class)); } catch (Exception ignored) { }
        synchronized (fixes) { fixes.clear(); heights.clear(); }
        state = "off";
    }

    /* The timed mile: buzz once when the distance gets there, also with the screen off and the page asleep. */
    static void goal(double metres) { goal = metres; }
    private void arrived() {
        goal = 0;
        try {
            VibratorManager vm = getSystemService(VibratorManager.class);
            Vibrator vb = vm == null ? null : vm.getDefaultVibrator();
            // As an alarm: Android drops an ordinary buzz from an app that is not on screen.
            if (vb != null && vb.hasVibrator()) vb.vibrate(VibrationEffect.createWaveform(new long[]{ 0, 350, 150, 350, 150, 600 }, -1),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        } catch (Exception e) { App.logError(this, "track buzz: " + e.getMessage()); }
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
            startForeground(Live.ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            up = true;
            if (!wanted) { stopSelf(); return START_NOT_STICKY; }
            listen();
        } catch (Exception e) {
            state = "error: " + e.getMessage(); App.logError(this, "track: " + e.getMessage()); stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void listen() {
        quiet();
        dist = new Dist(); lastKept = 0; startedAt = System.currentTimeMillis();
        LocationManager lm = getSystemService(LocationManager.class);
        if (lm == null || !lm.getAllProviders().contains(LocationManager.GPS_PROVIDER)) { state = "error: This phone has no GPS"; stopSelf(); return; }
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
        if (!wanted || now - startedAt > MAX_MS) { quiet(); stopSelf(); return; }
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

    // Lumen swiped away from recents: the heart rate stream ends with it, so this does too.
    @Override public void onTaskRemoved(Intent i) { wanted = false; stopSelf(); }
    @Override public void onDestroy() { up = false; quiet(); stopForeground(STOP_FOREGROUND_REMOVE); super.onDestroy(); }
}
