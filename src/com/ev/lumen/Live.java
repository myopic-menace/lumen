package com.ev.lumen;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/* A workout or breathing session in progress (0.51): the ongoing notification with its running timer (the "live
   activity" on the lock screen), and live heart rate from the ring while it lasts. Samples are kept here, one every
   2 seconds at most (since 0.125 from the ring's exercise measurement, see RingLink.live), so a page paused behind the lock screen loses nothing: it takes them when it comes back and
   when the session is saved. Track keeps Lumen running with the screen off meanwhile (0.130.1). Every half
   minute a workout's readings also go to a file (live.txt), deleted with the workout, in case Android closes Lumen. Swiping Lumen away ends a breathing session's stream, never a workout's: its notification is still there, so its
   heart rate and distance go on, and the page takes them when it opens again. After End they stop by themselves. */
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
    private static volatile long bpmAt = 0, heardAt = 0; // heardAt: the last number, or when the ring started measuring
    static final long OLD_MS = 15000;
    /* A heart rate older than 15 seconds is not the heart rate now. */
    private static int now() { return bpm > 0 && System.currentTimeMillis() - bpmAt < OLD_MS ? bpm : 0; }
    private static volatile boolean active = false, exercise = false; // read by the ring's exercise measurement, or a strap
    private static volatile boolean strapOn = false; // the numbers come from the chest strap now
    /* The chest strap is looked for this long before the ring takes over, and again this often while the ring measures. */
    static long LOOK_MS = 8000, AGAIN_MS = 60000, GLANCE_MS = 5000;
    /* A strap that is in reach but gives no number (in the gym bag, or held by another app) is asked less and less often:
       every try takes the ring's heart rate away for a while. One number from it, and it is back to normal. */
    static volatile int dud = 0;
    private static long again() { return AGAIN_MS * (dud < 2 ? 1 : dud == 2 ? 5 : 15); }
    /* After End the ring is read a little longer, for how far the heart rate falls; then it is let go, saved or not. */
    static long LINGER_MS = 100000;
    private static volatile int turnN = 0; // changes whenever the workout starts, ends or goes on
    private static volatile boolean sport = false, endedNow = false;
    /* A workout that is still going outlives the page. */
    static boolean keepsOn() { return active && sport && !endedNow; }

    static synchronized JSONObject start(final Context c, String name, long startMs, boolean hr, String why, final int[] workout, boolean gps, boolean again, final String strap, final boolean ring, int goalMin) {
        stopStream(); turnN++; endedNow = false; sport = workout != null; if (!again) dud = 0;
        if (!again) { synchronized (samples) { samples.clear(); } forget(c); } // asked again in the same workout: what the page has not taken yet stays
        else if (sport) recall(c);
        goalMs = goalMin * 60000L; goalDone = false;
        title = name == null || name.isEmpty() ? "Workout" : name; t0 = startMs; bpm = 0; strapOn = false; state = hr ? strap == null && RingLink.taken() ? "waiting" : strap != null ? "looking" : "connecting" : why != null ? "error: " + why : "off"; heardAt = 0; pausedNow = false; active = true; exercise = hr && workout != null;
        note(c);
        Track.begin(c, gps, hr, again);
        if (goalMs > 0) watchGoal(c, turnN);
        if (hr) {
            final AtomicBoolean s = new AtomicBoolean(false);
            stop = s;
            new Thread(new Runnable() { @Override public void run() {
                /* A link that drops mid-workout is made again. After five failures in a row Lumen says so, and keeps trying
                   every half minute: the ring may only have been left in a locker or out of reach for a while. */
                final int[] failed = { 0 };
                final long began = System.currentTimeMillis(); final boolean[] first = { false };
                RingLink.trace(c, "=== Workout heart rate" + (strap != null ? ", strap first" : ""));
                final long end = System.currentTimeMillis() + MAX_MS;
                while (!s.get()) {
                    if (strap != null) {
                        boolean tried = false;
                        try { if (strapLive(c, strap, s, end)) { if (stop == s) over(c); return; } }
                        catch (InterruptedException x) { return; }
                        catch (Exception x) { tried = true; App.logError(c, "chest strap: " + x.getMessage()); }
                        if (stop != s || s.get()) return;
                        if (tried && !strapOn) dud++;
                        if (strapOn) { strapOn = false; state = "looking"; note(c); continue; } // it was giving numbers: look for it again at once
                        // No ring to fall back on, or a workout the ring isn't used for: keep looking for the strap.
                        if (!ring) { if (System.currentTimeMillis() >= end) { over(c); return; } if (!state.equals("nostrap")) { state = "nostrap"; note(c); } try { Thread.sleep(3000); } catch (InterruptedException x) { return; } continue; }
                        if (!state.equals("connecting")) { state = "connecting"; note(c); }
                    }
                    if (stop == s) RingLink.want(true);
                    if (RingLink.taken()) {
                        if (stop == s && !state.equals("waiting")) { state = "waiting"; note(c); }
                        try { Thread.sleep(300); } catch (InterruptedException x) { return; }
                        if (System.currentTimeMillis() < end) continue;
                    }
                    if (stop == s && state.equals("waiting")) { state = "connecting"; note(c); }
                    // While the ring measures, the strap is looked for now and then: putting it on is enough to switch to it.
                    final AtomicBoolean turn = strap == null ? s : new AtomicBoolean(false);
                    try {
                        if (strap != null) watch(c, strap, s, turn);
                        new RingLink(c, new RingLink.Progress() { @Override public void step(String m) { } }).live(new RingLink.Beat() {
                            long lastAt = 0;
                            @Override public void beat(int b) {
                                if (stop != s || turn.get()) return;
                                if (!first[0]) { first[0] = true; RingLink.trace(c, "  workout heart rate: first number after " + (System.currentTimeMillis() - began) / 1000 + " s"); }
                                failed[0] = 0; lastAt = keep(c, b, lastAt);
                            }
                            @Override public void state(String st) { if (stop == s) { state = st; heardAt = System.currentTimeMillis(); } }
                        }, turn, end - System.currentTimeMillis(), workout);
                        if (turn != s && !s.get() && turn.get()) { if (stop == s) RingLink.want(false); continue; } // the strap is back
                        if (stop == s) over(c);
                        return;
                    } catch (Exception e) {
                        if (stop != s) return;
                        if (turn != s && turn.get()) continue;
                        // A ring read that was already going finishes first; that says nothing about the link.
                        boolean waiting = (RingLink.BUSY.get() || RingLink.taken()) && failed[0] < 5;
                        String m = String.valueOf(e.getMessage()), why = why(m);
                        if (!waiting && ++failed[0] <= 5) App.logError(c, "live hr: " + m);
                        if (!waiting) RingLink.trace(c, "  workout heart rate stopped, try " + failed[0] + ": " + m);
                        if (System.currentTimeMillis() >= end) { over(c); return; }
                        // One failed try is an ordinary hiccup. After that, or when waiting can't help, it is said, and tried on.
                        boolean told = !waiting && (failed[0] >= 2 || !why.equals(FAR));
                        state = told ? "error: " + why : "connecting"; note(c);
                        for (int i = 0; i < (failed[0] >= 5 ? 10 : 3) && !s.get(); i++) try { Thread.sleep(1000); } catch (InterruptedException x) { return; }
                    } finally { if (turn != s) turn.set(true); } // ends its watcher
                }
            } }, "lumen-live-hr").start();
        }
        return take(0, 0);
    }

    /* Why there is no heart rate, for someone in the middle of a workout: RingLink's own words are about a ring on its charger. */
    static final String FAR = "Lumen can't reach it. Keep your phone close.";
    static String why(String m) {
        return m.startsWith("Bluetooth is off") || m.startsWith("Pair ") || m.startsWith("No ring") || m.startsWith("This phone") ? m
            : m.contains("isn't giving") ? "It gives no number. Push it down snugly." : m.contains("did not start") ? "It won't start measuring."
            : m.contains("paused Bluetooth scanning") ? "Android holds Bluetooth back for a minute." : FAR;
    }

    /* One number: the newest, and every 2 seconds one that is kept. Returns when the last was kept. */
    private static long keep(Context c, int b, long lastAt) {
        long now = System.currentTimeMillis();
        bpm = b; bpmAt = heardAt = now;
        if (now - lastAt >= 1900) { lastAt = now; synchronized (samples) { if (samples.size() < 8000) { samples.add(new long[]{ now, b }); if (sport) jot(c, now, b); } } }
        if (now - lastNote >= 10000) note(c);
        return lastAt;
    }

    /* The spare copy on disk. All three are called with samples held, or before anything measures. */
    private static final StringBuilder jotted = new StringBuilder();
    private static long jotAt = 0;
    static long JOT_MS = 30000;
    private static File spare(Context c) { return new File(c.getFilesDir(), "live.txt"); }
    private static void jot(Context c, long at, int b) {
        jotted.append(at).append(' ').append(b).append('\n');
        if (at - jotAt < JOT_MS) return;
        jotAt = at;
        try (FileOutputStream o = new FileOutputStream(spare(c), true)) { o.write(jotted.toString().getBytes("UTF-8")); } catch (Exception e) { App.logError(c, "live copy: " + e.getMessage()); }
        jotted.setLength(0);
    }
    private static void recall(Context c) {
        synchronized (samples) {
            if (!samples.isEmpty()) return;
            String s = App.readFile(spare(c));
            if (s == null) return;
            long from = System.currentTimeMillis() - 12 * 3600000L, last = 0;
            for (String l : s.split("\n")) try {
                int i = l.indexOf(' '); long at = Long.parseLong(l.substring(0, i)); int b = Integer.parseInt(l.substring(i + 1).trim());
                if (at > Math.max(from, last) && b >= 30 && b <= 230 && samples.size() < 8000) { samples.add(new long[]{ at, b }); last = at; }
            } catch (RuntimeException torn) { } // a line cut off halfway
        }
    }
    private static void forget(Context c) { synchronized (samples) { jotted.setLength(0); jotAt = 0; File f = spare(c); if (f.exists() && !f.delete()) App.logError(c, "live copy: could not be deleted"); } }

    /* The minutes a workout was meant to last (0 for none): one buzz when they are up, also with the screen off. */
    private static volatile long goalMs = 0;
    private static volatile boolean goalDone = false;
    static void goal(Context c, int min) { long g = min * 60000L; if (g == goalMs) return; boolean watching = goalMs > 0 && !goalDone; goalMs = g; goalDone = false; if (!watching && g > 0 && active) watchGoal(c, turnN); }
    private static void watchGoal(final Context c, final int turn) {
        new Thread(new Runnable() { @Override public void run() {
            try {
                while (turnN == turn && active && goalMs > 0) {
                    if (!pausedNow && t0 > 0 && System.currentTimeMillis() - t0 >= goalMs) {
                        // Opened again long after: nothing to buzz about.
                        boolean late = System.currentTimeMillis() - t0 > goalMs + 60000;
                        if (!goalDone && !late) Track.buzz(c);
                        goalDone = true; note(c); return;
                    }
                    Thread.sleep(500);
                }
            } catch (InterruptedException ignored) { }
        } }, "lumen-live-goal").start();
    }

    /* The strap's turn. True when the workout or its time is over; false when the strap isn't there; an exception when it
       was there and got lost (strapOn then says whether it had given a number). */
    private static boolean strapLive(final Context c, String addr, final AtomicBoolean s, long end) throws Exception {
        android.bluetooth.BluetoothDevice d = Strap.find(c, addr, LOOK_MS, s);
        if (s.get()) return true;
        if (d == null) return false;
        Strap.live(c, d, new RingLink.Beat() {
            long lastAt = 0;
            @Override public void beat(int b) { if (stop != s) return; strapOn = true; dud = 0; lastAt = keep(c, b, lastAt); }
            @Override public void state(String st) { if (stop == s) { state = st; heardAt = System.currentTimeMillis(); } }
        }, s, end - System.currentTimeMillis());
        return true;
    }

    private static void watch(final Context c, final String addr, final AtomicBoolean s, final AtomicBoolean turn) {
        new Thread(new Runnable() { @Override public void run() {
            long next = System.currentTimeMillis() + again();
            while (!s.get() && !turn.get()) {
                try {
                    Thread.sleep(200);
                    if (System.currentTimeMillis() < next) continue;
                    if (Strap.find(c, addr, GLANCE_MS, turn) != null) break;
                } catch (Exception e) { App.logError(c, "chest strap: " + e.getMessage()); }
                next = System.currentTimeMillis() + again();
            }
            turn.set(true); // the strap is there, or the workout is over: the ring's stream only knows `turn`
        } }, "lumen-strap-watch").start();
    }

    private static void over(Context c) { RingLink.want(false); state = "ended"; Track.heartOver(c); note(c); }

    /* Also when Lumen is closed: what the page has not taken yet waits here for it to open again. */
    static void stopStream() { AtomicBoolean s = stop; stop = null; RingLink.want(false); if (s != null) s.set(true); }

    static synchronized JSONObject end(Context c) {
        stopStream(); turnN++; endedNow = false; sport = false;
        JSONObject o = take(0, 0);
        Track.finish(c);
        state = "off"; bpm = 0; strapOn = false; pausedNow = false; active = false;
        Rest.clear(c);
        try { c.getSystemService(NotificationManager.class).cancel(ID); } catch (Exception ignored) { }
        synchronized (samples) { samples.clear(); }
        forget(c); goalMs = 0; goalDone = false;
        return o;
    }

    /* The newest heart rate, the stream's state, and the samples from index `from` on; with a walk being measured, its
       distance so far from index `fromFix` on (Track.java). */
    static JSONObject take(int from, int fromFix) {
        JSONObject o = new JSONObject();
        try {
            o.put("bpm", now()); o.put("state", state); o.put("ex", exercise); o.put("strap", strapOn);
            if (state.equals("live") && heardAt > 0) o.put("quiet", Math.max(0, (System.currentTimeMillis() - heardAt) / 1000));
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
    static void pause(Context c, boolean paused, boolean ended, long startMs) {
        t0 = startMs; pausedNow = paused;
        if (ended != endedNow) { endedNow = ended; turnN++; if (ended) letGo(c, turnN); else if (goalMs > 0 && !goalDone) watchGoal(c, turnN); }
        note(c);
    }
    private static void letGo(final Context c, final int turn) {
        if (!active) return;
        new Thread(new Runnable() { @Override public void run() {
            try {
                for (long until = System.currentTimeMillis() + LINGER_MS; System.currentTimeMillis() < until; Thread.sleep(200)) if (turnN != turn) return;
                synchronized (Live.class) { if (turnN != turn) return; stopStream(); state = "ended"; Track.stop(c); }
                Thread.sleep(1500); // Track takes its notification with it: this puts it back
                if (turnN == turn) note(c);
            } catch (InterruptedException ignored) { }
        } }, "lumen-live-end").start();
    }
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

    /* The notification as it stands now. Track shows this same one while it runs. */
    static Notification current(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int bpm = now();
        String text = endedNow ? "Finished. Open Lumen to save it" : pausedNow ? "Paused" : bpm > 0 ? bpm + " bpm" : state.equals("live") ? "No clear heart rate right now" : state.equals("waiting") ? "Finishing the ring sync first" : state.equals("looking") || state.equals("nostrap") ? "Looking for your chest strap" : state.equals("connecting") ? "Connecting to the ring" : state.startsWith("error") ? "No heart rate from the ring" : "In progress";
        if (goalDone && !endedNow) text = goalMs / 60000 + " minutes done" + (pausedNow || bpm > 0 ? " · " + text : "");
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
