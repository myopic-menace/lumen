package com.ev.lumen;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import org.json.JSONArray;
import org.json.JSONObject;

/* The rest between strength sets (0.60). The page hands over when the rest ends and what comes next; the phone keeps
   it in a small preference file and sets an exact alarm, so the end of the rest buzzes and chimes with the screen off
   or Lumen in the background. Once the rest is up the workout notification turns into "Lift set 2" with a Set done
   button, on a loud channel (or a vibrate-only one when the chime is off), and it nudges once more a minute later.
   Taps on +15 s, Skip rest and Set done are queued here for the page, which applies them in order when it runs; Set
   done also starts the next rest right away, so the timer keeps going while the phone stays locked. */
public final class Rest extends BroadcastReceiver {
    static final String CH_LOUD = "rest", CH_QUIET = "restq";
    static final String A_ALERT = "com.ev.lumen.REST_ALERT", A_DONE = "com.ev.lumen.REST_DONE", A_SKIP = "com.ev.lumen.REST_SKIP", A_PLUS = "com.ev.lumen.REST_PLUS";
    static final long NUDGE_MS = 60000L, PLUS_MS = 15000L;
    private static final long[] BUZZ = { 0, 260, 140, 260, 140, 260 };

    private static SharedPreferences p(Context c) { return c.getSharedPreferences("rest", Context.MODE_PRIVATE); }
    static long end(Context c) { return p(c).getLong("end", 0); }
    static boolean going(Context c) { long e = end(c); return e > 0 && System.currentTimeMillis() >= e; }

    /* From the page: {end, len, nextTitle, next, thenTitle, then, chime}, or {end: 0} when there is no rest. The same
       end again (the page catching up on a tap from the notification) keeps what was already buzzed. */
    static synchronized void set(Context c, JSONObject a) {
        SharedPreferences s = p(c);
        long end = a.optLong("end", 0), was = s.getLong("end", 0);
        SharedPreferences.Editor e = s.edit()
            .putLong("end", end).putLong("len", a.optLong("len", 90000))
            .putString("nextTitle", a.optString("nextTitle", "")).putString("next", a.optString("next", ""))
            .putString("thenTitle", a.optString("thenTitle", "")).putString("then", a.optString("then", ""))
            .putBoolean("chime", a.optBoolean("chime", true));
        if (end != was) e.putInt("stage", end > 0 && end < System.currentTimeMillis() - 5000 ? 2 : 0);
        e.apply();
        schedule(c);
        Live.note(c);
    }
    static void clear(Context c) {
        p(c).edit().putLong("end", 0).putInt("stage", 0).apply();
        schedule(c);
    }

    private static PendingIntent alertPi(Context c) {
        return PendingIntent.getBroadcast(c, 70, new Intent(c, Rest.class).setAction(A_ALERT), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
    /* One alarm at a time: the end of the rest, then a nudge a minute later, then nothing. */
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = alertPi(c);
        am.cancel(pi);
        SharedPreferences s = p(c);
        long end = s.getLong("end", 0);
        int stage = s.getInt("stage", 0);
        if (end <= 0 || stage >= 2) return;
        long at = stage == 0 ? end : end + NUDGE_MS;
        try {
            if (am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); }
    }

    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (a == null) return;
        try {
            synchronized (Rest.class) {
                SharedPreferences s = p(c);
                long now = System.currentTimeMillis(), end = s.getLong("end", 0);
                if (A_ALERT.equals(a)) {
                    if (end <= 0 || now < end - 1000) { schedule(c); return; }
                    s.edit().putInt("stage", s.getInt("stage", 0) + 1).apply();
                    schedule(c);
                    alert(c);
                    return;
                }
                if (A_DONE.equals(a)) {
                    queue(c, "done", now);
                    String nt = s.getString("thenTitle", ""), n = s.getString("then", "");
                    // The page knows only the next two sets; with nothing after this one the workout is ready to finish.
                    s.edit().putLong("end", n.isEmpty() ? 0 : now + s.getLong("len", 90000)).putInt("stage", 0)
                        .putString("nextTitle", nt).putString("next", n).putString("thenTitle", "").putString("then", "").apply();
                } else if (A_SKIP.equals(a)) {
                    queue(c, "skip", now);
                    s.edit().putLong("end", 0).putInt("stage", 0).apply();
                } else if (A_PLUS.equals(a) && end > 0) {
                    queue(c, "plus", now);
                    long ne = end + PLUS_MS;
                    s.edit().putLong("end", ne).putLong("len", s.getLong("len", 90000) + PLUS_MS).putInt("stage", ne > now ? 0 : s.getInt("stage", 0)).apply();
                }
                schedule(c);
            }
            Live.note(c);
        } catch (Exception e) { App.logError(c, "rest: " + e.getMessage()); }
    }

    private static void queue(Context c, String act, long t) {
        try {
            JSONArray l = new JSONArray(p(c).getString("acts", "[]"));
            if (l.length() < 50) l.put(new JSONObject().put("a", act).put("t", t));
            p(c).edit().putString("acts", l.toString()).commit();
        } catch (Exception ignored) { }
    }
    /* The taps the page has not seen yet, oldest first; taking them empties the queue. */
    static synchronized JSONArray takeActs(Context c) {
        JSONArray l;
        try { l = new JSONArray(p(c).getString("acts", "[]")); } catch (Exception e) { l = new JSONArray(); }
        p(c).edit().remove("acts").apply();
        return l;
    }

    /* The rest is up. With Lumen on screen the page already shows "Lift now", so only buzz (and chime); otherwise the
       notification itself alerts. */
    private static void alert(Context c) {
        boolean chime = p(c).getBoolean("chime", true);
        if (BgScore.appOnScreen) {
            Live.note(c);
            try {
                VibratorManager vm = c.getSystemService(VibratorManager.class);
                Vibrator vb = vm == null ? null : vm.getDefaultVibrator();
                if (vb != null && vb.hasVibrator()) vb.vibrate(VibrationEffect.createWaveform(BUZZ, -1));
            } catch (Exception ignored) { }
            if (chime) try {
                Ringtone r = RingtoneManager.getRingtone(c, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION));
                if (r != null) { r.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()); r.play(); }
            } catch (Exception ignored) { }
            return;
        }
        Live.goNote(c, true);
    }

    static void channels(NotificationManager nm) {
        NotificationChannel loud = new NotificationChannel(CH_LOUD, "Rest timer: chime", NotificationManager.IMPORTANCE_HIGH);
        loud.setDescription("When the rest between sets is up");
        loud.enableVibration(true); loud.setVibrationPattern(BUZZ);
        loud.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel quiet = new NotificationChannel(CH_QUIET, "Rest timer: buzz only", NotificationManager.IMPORTANCE_HIGH);
        quiet.setDescription("When the rest between sets is up and the chime is off");
        quiet.enableVibration(true); quiet.setVibrationPattern(BUZZ); quiet.setSound(null, null);
        quiet.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(loud); nm.createNotificationChannel(quiet);
    }

    static String str(Context c, String k) { return p(c).getString(k, ""); }
    static boolean chime(Context c) { return p(c).getBoolean("chime", true); }

    static Notification.Action action(Context c, String act, String label, int req) {
        PendingIntent pi = PendingIntent.getBroadcast(c, req, new Intent(c, Rest.class).setAction(act), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder(null, label, pi).build();
    }
}
