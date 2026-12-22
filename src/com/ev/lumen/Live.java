package com.ev.lumen;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/* A workout or breathing session in progress (0.51): the ongoing notification with its running timer (the "live
   activity" on the lock screen), and live heart rate from the ring while it lasts. Samples are kept here, one every
   2 seconds at most (since 0.125 from the ring's exercise measurement, see RingLink.live), so a page paused behind the lock screen loses nothing: it takes them when it comes back and
   when the session is saved. Nothing is written to disk; closing Lumen ends the stream (the timer in the saved
   workout carries on). */
final class Live {
    private Live() { }
    static final String CHANNEL = "workout";
    static final int ID = 7010;
    static final long MAX_MS = 4 * 3600000L;

    private static final List<long[]> samples = new ArrayList<long[]>(); // [unix ms, bpm]
    private static volatile AtomicBoolean stop = null;
    private static volatile String title = "", state = "off";
    private static volatile long t0 = 0, lastNote = 0;
    private static volatile int bpm = 0;
    private static volatile long bpmAt = 0;
    static final long OLD_MS = 15000;
    /* A heart rate older than 15 seconds is not the heart rate now. */
    private static int now() { return bpm > 0 && System.currentTimeMillis() - bpmAt < OLD_MS ? bpm : 0; }
    private static volatile boolean active = false, exercise = false; // read by the ring's exercise measurement

    static synchronized JSONObject start(final Context c, String name, long startMs, boolean hr, final int[] workout, boolean gps, boolean again) {
        stopStream();
        synchronized (samples) { samples.clear(); }
        title = name == null || name.isEmpty() ? "Workout" : name; t0 = startMs; bpm = 0; state = hr ? "connecting" : "off"; pausedNow = false; active = true; exercise = hr && workout != null;
        note(c);
        if (gps) Track.begin(c, again); else Track.finish(c);
        if (hr) {
            final AtomicBoolean s = new AtomicBoolean(false);
            stop = s;
            new Thread(new Runnable() { @Override public void run() {
                // A link that drops mid-workout is made again; five failures in a row end it.
                final int[] failed = { 0 };
                final long end = System.currentTimeMillis() + MAX_MS;
                while (!s.get()) {
                    try {
                        new RingLink(c, new RingLink.Progress() { @Override public void step(String m) { } }).live(new RingLink.Beat() {
                            long lastAt = 0;
                            @Override public void beat(int b) {
                                if (stop != s) return;
                                long now = System.currentTimeMillis();
                                failed[0] = 0; bpm = b; bpmAt = now;
                                if (now - lastAt >= 1900) { lastAt = now; synchronized (samples) { if (samples.size() < 8000) samples.add(new long[]{ now, b }); } }
                                if (now - lastNote >= 10000) note(c);
                            }
                            @Override public void state(String st) { if (stop == s) state = st; }
                        }, s, end - System.currentTimeMillis(), workout);
                        if (stop == s) { state = "ended"; note(c); }
                        return;
                    } catch (Exception e) {
                        App.logError(c, "live hr: " + e.getMessage());
                        if (stop != s) return;
                        if (++failed[0] >= 5) { state = "error: " + (e.getMessage() == null ? e.toString() : e.getMessage()); note(c); return; }
                        state = "connecting"; note(c);
                        try { Thread.sleep(3000); } catch (InterruptedException x) { return; }
                    }
                }
            } }, "lumen-live-hr").start();
        }
        return take(0, 0);
    }

    static void stopStream() { AtomicBoolean s = stop; stop = null; if (s != null) s.set(true); }

    static synchronized JSONObject end(Context c) {
        stopStream();
        JSONObject o = take(0, 0);
        Track.finish(c);
        state = "off"; bpm = 0; pausedNow = false; active = false;
        Rest.clear(c);
        try { c.getSystemService(NotificationManager.class).cancel(ID); } catch (Exception ignored) { }
        synchronized (samples) { samples.clear(); }
        return o;
    }

    /* The newest heart rate, the stream's state, and the samples from index `from` on; with a walk being measured, its
       distance so far from index `fromFix` on (Track.java). */
    static JSONObject take(int from, int fromFix) {
        JSONObject o = new JSONObject();
        try {
            o.put("bpm", now()); o.put("state", state); o.put("ex", exercise);
            JSONArray a = new JSONArray();
            synchronized (samples) {
                for (int i = Math.max(0, from); i < samples.size(); i++) a.put(new JSONArray().put(samples.get(i)[0]).put(samples.get(i)[1]));
                o.put("n", samples.size());
            }
            o.put("samples", a);
            Track.put(o, fromFix);
        } catch (Exception ignored) { }
        return o;
    }

    /* Paused: the notification's timer stops and says so; resumed: it runs again from the right start. */
    static void pause(Context c, boolean paused, long startMs) { t0 = startMs; pausedNow = paused; note(c); }
    private static volatile boolean pausedNow = false;

    /* The rest is up (0.60): the same notification, on the rest timer's channel, says which set to lift, counts the
       time gone past the rest, and has a Set done button. `alert` lets it buzz and chime; updates stay quiet. */
    static void goNote(Context c, boolean alert) {
        if (!active) return;
        try {
            lastNote = System.currentTimeMillis();
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            Rest.channels(nm);
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            String t = Rest.str(c, "nextTitle"), n = Rest.str(c, "next");
            Notification.Builder b = new Notification.Builder(c, Rest.chime(c) ? Rest.CH_LOUD : Rest.CH_QUIET)
                .setSmallIcon(R.drawable.ic_mono)
                .setContentTitle(t.isEmpty() ? "Rest is over: lift now" : t)
                .setContentText(n.isEmpty() ? "Rest is over" : "Rest is over · " + n)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setOngoing(true)
                .setOnlyAlertOnce(!alert)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setTimeoutAfter(MAX_MS)
                .setWhen(Rest.end(c)).setUsesChronometer(true).setShowWhen(true)
                .addAction(Rest.action(c, Rest.A_DONE, "Set done", 73))
                .setContentIntent(PendingIntent.getActivity(c, 10, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            // A notification that changes channel only alerts when it is posted fresh.
            if (alert) nm.cancel(ID);
            nm.notify(ID, b.build());
        } catch (Exception e) { App.logError(c, "rest note: " + e.getMessage()); }
    }

    static void note(Context c) {
        if (!active) return;
        if (Rest.going(c)) { goNote(c, false); return; }
        try {
            lastNote = System.currentTimeMillis();
            c.getSystemService(NotificationManager.class).notify(ID, current(c));
        } catch (Exception e) { App.logError(c, "live note: " + e.getMessage()); }
    }

    /* The notification as it stands now. Track shows this same one while it measures a walk. */
    static Notification current(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int bpm = now();
        String text = pausedNow ? "Paused" : bpm > 0 ? bpm + " bpm" : state.equals("live") ? "No clear heart rate right now" : state.equals("connecting") ? "Connecting to the ring" : state.startsWith("error") ? "No heart rate from the ring" : "In progress";
        Notification.Builder b = new Notification.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_mono)
            .setContentTitle(title)
            .setContentText(text)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setTimeoutAfter(MAX_MS)
            .setContentIntent(PendingIntent.getActivity(c, 10, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        long rest = Rest.end(c);
        if (rest > System.currentTimeMillis()) {
            // Resting (0.60): the notification counts down to the next set and offers +15 s and Skip rest.
            b.setContentTitle("Rest · " + title + (bpm > 0 ? " · " + bpm + " bpm" : ""))
                .setContentText(Rest.str(c, "next").isEmpty() ? "Next set" : "Next: " + Rest.str(c, "next"))
                .setWhen(rest).setUsesChronometer(true).setChronometerCountDown(true).setShowWhen(true)
                .addAction(Rest.action(c, Rest.A_PLUS, "+15 s", 71)).addAction(Rest.action(c, Rest.A_SKIP, "Skip rest", 72));
        } else if (!pausedNow && t0 > 0) b.setWhen(t0).setUsesChronometer(true).setShowWhen(true);
        return b.build();
    }
}
