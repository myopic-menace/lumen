package com.ev.lumen;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/* What Lumen does on its own while closed, besides reminders (Phone):

   Morning ring read: once a day at the chosen time, a background job reads the ring the same way Sync now does. An
   alarm starts it: a job by itself waits for as long as an unplugged phone lies still, until it is picked up.
   Lumen's own page then turns the readings into the night without a screen (BgScore) when there is a summary to post
   or a widget to fill in. Without either they wait in the ring files until Lumen next opens, so nothing is lost if
   the phone is off or the ring is out of reach; the job tries again every 20 minutes until noon.

   Move nudges: every 15 minutes inside the chosen hours, Lumen reads the phone's own step counter. When the steps over
   the last stretch (60 minutes by default) stay under a small number, one notification suggests a short walk, then
   none for another stretch. Nothing is logged from this.

   Daytime ring reads (0.51): every 30 minutes in the chosen hours; after reads that miss the ring, every hour, then
   every two hours, until one works (DayHr.waitMinutes).

   Ring battery (0.167): an hour and a half before bed the ring is read once if that hasn't happened lately, and one
   notification comes when its charge won't last until the usual wake time (RingPower). Nothing is said otherwise.

   Steps (0.167): with the Activity widget on the home screen and Android's permission to read Health Connect in the
   background, a look every half hour; only when the count moved does Lumen's page bring the widget up to date.

   Settings come from the app in bg.json: { move: { on, after, from, to, steps, quietUntil }, morning: { on, at }, busyUntil }. */
public final class Background extends BroadcastReceiver {
    static final String ACT_MOVE = "com.ev.lumen.MOVE_CHECK", ACT_MORNING = "com.ev.lumen.MORNING", ACT_POWER = "com.ev.lumen.POWER";
    static final String CHANNEL_MOVE = "move";
    static final int JOB_RING = 41, JOB_DAY = 43, JOB_POWER = 44, JOB_STEPS = 45;
    private static volatile boolean reading = false; // the morning read is under way
    static final String CHANNEL_HR = "hr", CHANNEL_POWER = "power";

    static JSONObject cfg(Context c) { return Phone.readJson(c, "bg.json"); }

    /* ---------- from the app ---------- */
    static synchronized void set(Context c, JSONObject o) throws Exception {
        // The app hands this over on every save. Scheduling a job again stops it if it is running right then (a ring
        // read, the morning summary) and pushes the next daytime read back, so the jobs are only set again when the
        // settings changed or a job is missing (after a force stop).
        JSONObject was = cfg(c);
        if (!was.toString().equals(o.toString())) Phone.writeJson(c, "bg.json", o); // unchanged settings are not written to storage again
        scheduleMove(c);
        JobScheduler js = c.getSystemService(JobScheduler.class);
        // Only what decides when they run: the heart rate to nudge at moves with the readings, and a workout sets busyUntil.
        if (!when(was, "morning", "on", "at").equals(when(o, "morning", "on", "at")) || js.getPendingJob(JOB_RING) == null) scheduleRing(c, false);
        if (!when(was, "hr", "on", "from", "to").equals(when(o, "hr", "on", "from", "to")) || js.getPendingJob(JOB_DAY) == null) scheduleDay(c);
        schedulePower(c);
        scheduleSteps(c);
    }
    private static String when(JSONObject cfg, String part, String... keys) {
        JSONObject o = cfg.optJSONObject(part);
        StringBuilder sb = new StringBuilder();
        for (String k : keys) sb.append(o == null ? "" : o.optString(k)).append(' ');
        return sb.toString();
    }
    static JSONObject status(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("stepSensor", stepSensor(c) != null);
            o.put("activityPerm", c.checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") == PackageManager.PERMISSION_GRANTED);
            JSONObject m = Phone.readJson(c, "move.json");
            if (m.has("lastNudge")) o.put("lastNudge", m.optLong("lastNudge"));
            String r = RingLink.read(c, "bgRead");
            if (r != null) o.put("lastMorning", r);
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            o.put("notes", nm.areNotificationsEnabled());
            o.put("reminders", Phone.waiting(c));
            o.put("remindersMuted", muted(nm, Phone.CHANNEL));
            o.put("moveMuted", muted(nm, CHANNEL_MOVE)); o.put("hrMuted", muted(nm, CHANNEL_HR)); o.put("summaryMuted", muted(nm, BgScore.CHANNEL));
            // "Restricted" battery use: Android then holds back Lumen's alarms and jobs, without a word.
            o.put("restricted", c.getSystemService(android.app.ActivityManager.class).isBackgroundRestricted());
        } catch (Exception ignored) { }
        return o;
    }

    private static boolean muted(NotificationManager nm, String channel) {
        NotificationChannel ch = nm.getNotificationChannel(channel); // null until its first notification
        return ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE;
    }

    /* ---------- move nudges ---------- */
    static Sensor stepSensor(Context c) {
        SensorManager sm = c.getSystemService(SensorManager.class);
        return sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
    }
    /* A workout started in Lumen is going on. */
    static boolean busy(Context c) { return cfg(c).optLong("busyUntil", 0) > System.currentTimeMillis(); }
    static int minuteOfDay(long t) { Calendar k = Calendar.getInstance(); k.setTimeInMillis(t); return k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE); }
    static boolean inHours(JSONObject mv, long t) {
        int m = minuteOfDay(t), from = mv.optInt("from", 540), to = mv.optInt("to", 1260);
        return from <= to ? m >= from && m < to : m >= from || m < to;
    }
    static void scheduleMove(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 7, new Intent(c, Background.class).setAction(ACT_MOVE), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        JSONObject mv = cfg(c).optJSONObject("move");
        if (mv == null || !mv.optBoolean("on") || stepSensor(c) == null) return;
        // Every 15 minutes inside the hours; outside them, at the next start. Inexact: Android may batch it a little.
        long now = System.currentTimeMillis(), next = now + 15 * 60000L;
        if (!inHours(mv, next)) {
            Calendar k = Calendar.getInstance(); k.setTimeInMillis(now);
            int from = mv.optInt("from", 540);
            k.set(Calendar.HOUR_OF_DAY, from / 60); k.set(Calendar.MINUTE, from % 60); k.set(Calendar.SECOND, 0);
            if (k.getTimeInMillis() <= now) k.add(Calendar.DAY_OF_MONTH, 1);
            next = k.getTimeInMillis();
        }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }
    /* Samples of the step counter [time, count] over the last three hours. A restart sets the counter back to zero,
       so a count lower than the one before starts the list over. Returns steps since `since`, or -1 if unknown. */
    static long stepsSince(JSONArray l, long since) throws Exception {
        long base = -1, last = -1;
        for (int i = 0; i < l.length(); i++) {
            JSONArray s = l.getJSONArray(i);
            if (s.getLong(0) <= since) base = s.getLong(1);
            last = s.getLong(1);
        }
        if (base < 0 || last < base) return -1;
        return last - base;
    }
    static JSONArray addSample(JSONArray l, long t, long count) throws Exception {
        JSONArray out = new JSONArray();
        long prev = -1;
        for (int i = 0; i < l.length(); i++) { JSONArray s = l.getJSONArray(i); if (s.getLong(0) >= t - 3 * 3600000L) { out.put(s); prev = s.getLong(1); } }
        if (prev >= 0 && count < prev) out = new JSONArray(); // the phone restarted
        out.put(new JSONArray().put(t).put(count));
        return out;
    }
    static boolean shouldNudge(JSONObject mv, JSONObject state, long now, long busyUntil) throws Exception {
        if (!mv.optBoolean("on") || !inHours(mv, now) || now < busyUntil || now < mv.optLong("quietUntil", 0)) return false; // quietUntil: a rest day or a day unwell
        long after = Math.max(30, mv.optInt("after", 60)) * 60000L;
        if (now - state.optLong("lastNudge", 0) < after) return false;
        JSONArray l = state.optJSONArray("samples");
        if (l == null) return false;
        long steps = stepsSince(l, now - after);
        return steps >= 0 && steps < Math.max(0, mv.optInt("steps", 50));
    }
    private void moveCheck(final Context c) {
        final JSONObject all = cfg(c), mv = all.optJSONObject("move");
        Sensor sn = stepSensor(c);
        if (mv == null || !mv.optBoolean("on") || sn == null || c.checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") != PackageManager.PERMISSION_GRANTED) return;
        final PendingResult pr = goAsync();
        final HandlerThread ht = new HandlerThread("lumen-steps"); ht.start();
        final Handler h = new Handler(ht.getLooper());
        final SensorManager sm = c.getSystemService(SensorManager.class);
        final boolean[] done = { false };
        final SensorEventListener[] lis = new SensorEventListener[1];
        final Runnable finish = new Runnable() { @Override public void run() {
            synchronized (done) { if (done[0]) return; done[0] = true; }
            try { sm.unregisterListener(lis[0]); } catch (Exception ignored) { }
            ht.quitSafely(); pr.finish();
        } };
        lis[0] = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) {
                synchronized (done) { if (done[0]) return; }
                try {
                    long now = System.currentTimeMillis();
                    JSONObject st = Phone.readJson(c, "move.json");
                    st.put("samples", addSample(st.optJSONArray("samples") == null ? new JSONArray() : st.optJSONArray("samples"), now, (long) e.values[0]));
                    if (shouldNudge(mv, st, now, all.optLong("busyUntil", 0))) { st.put("lastNudge", now); nudge(c, mv.optInt("after", 60)); }
                    Phone.writeJson(c, "move.json", st);
                } catch (Exception x) { App.logError(c, "move: " + x); }
                finish.run();
            }
            @Override public void onAccuracyChanged(Sensor s, int a) { }
        };
        sm.registerListener(lis[0], sn, SensorManager.SENSOR_DELAY_NORMAL, h);
        h.postDelayed(finish, 8000); // no reading in time: try again at the next check
    }
    static void nudge(Context c, int after) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL_MOVE, "Nudge after sitting still", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("lumenAct", "flow").putExtra("lumenId", "move");
        String span = after >= 120 ? (after / 60) + " hours" : after == 60 ? "an hour" : after + " minutes";
        Notification n = new Notification.Builder(c, CHANNEL_MOVE)
            .setSmallIcon(R.drawable.ic_mono)
            .setContentTitle("Time to move")
            .setContentText("Barely a step in " + span + ". A five-minute walk resets it.")
            .setAutoCancel(true)
            .setTimeoutAfter(30 * 60000L)
            .setContentIntent(PendingIntent.getActivity(c, 7, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .build();
        try { nm.notify(7007, n); } catch (SecurityException e) { App.logError(c, "move notify: " + e.getMessage()); }
    }

    /* ---------- morning ring read ---------- */
    static String dayKey() {
        Calendar k = Calendar.getInstance();
        return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1, k.get(Calendar.DAY_OF_MONTH));
    }
    private static void mark(Context c, String name) { try { RingLink.write(c, name, dayKey()); } catch (Exception e) { App.logError(c, "morning read mark: " + e.getMessage()); } }
    static long nextMorning(Context c, int retry) { // retry: in this many minutes, 0 for the next set time
        JSONObject mo = cfg(c).optJSONObject("morning");
        if (mo == null || !mo.optBoolean("on")) return -1;
        int at = mo.optInt("at", 450);
        long now = System.currentTimeMillis();
        Calendar k = Calendar.getInstance(); k.setTimeInMillis(now);
        boolean doneToday = dayKey().equals(RingLink.read(c, "bgDay"));
        k.set(Calendar.HOUR_OF_DAY, at / 60); k.set(Calendar.MINUTE, at % 60); k.set(Calendar.SECOND, 0); k.set(Calendar.MILLISECOND, 0);
        long t = k.getTimeInMillis();
        if (retry > 0 && !doneToday && minuteOfDay(now) < 720 && now >= t) return now + retry * 60000L;
        if (doneToday || now >= t + 5 * 3600000L || minuteOfDay(now) >= 720) { k.add(Calendar.DAY_OF_MONTH, 1); t = k.getTimeInMillis(); }
        return Math.max(t, now + 60000L);
    }
    static void scheduleRing(Context c, boolean retry) { scheduleRing(c, retry ? 20 : 0); }
    static void scheduleRing(Context c, int retry) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        long at = nextMorning(c, retry);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 13, new Intent(c, Background.class).setAction(ACT_MORNING), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        if (at < 0) { js.cancel(JOB_RING); return; }
        // The job by itself, a few minutes behind, in case the alarm never comes.
        long wait = Math.max(0, at - System.currentTimeMillis()) + 5 * 60000L;
        JobInfo j = new JobInfo.Builder(JOB_RING, new ComponentName(c, RingJob.class))
            .setMinimumLatency(wait).setOverrideDeadline(wait + 30 * 60000L)
            .setPersisted(true).build();
        try { js.schedule(j); } catch (Exception e) { App.logError(c, "ring job: " + e); }
        try {
            if (am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (RuntimeException e) { App.logError(c, "ring alarm: " + e); } // the job still comes
    }
    /* The alarm: the same job, now, as one Android also runs while the phone lies asleep. */
    private static void morningNow(Context c) {
        if (reading) return; // setting a job again while it runs stops it
        JobInfo j = new JobInfo.Builder(JOB_RING, new ComponentName(c, RingJob.class)).setExpedited(true).setPersisted(true).build();
        try { if (c.getSystemService(JobScheduler.class).schedule(j) == JobScheduler.RESULT_SUCCESS) return; }
        catch (Exception e) { App.logError(c, "ring job now: " + e); }
        scheduleRing(c, true);
    }

    /* The job's own ring read, so that it can be let go when Android ends the job. */
    private static final class Read {
        private RingLink link; private boolean over = false;
        void sync(Context c) throws Exception {
            RingLink l = new RingLink(c, new RingLink.Progress() { @Override public void step(String m) { } });
            synchronized (this) { if (over) throw new Exception("Android ended the read before it began."); link = l; }
            l.sync();
        }
        synchronized void cut() { over = true; if (link != null) link.cut(); }
    }

    public static final class RingJob extends JobService {
        private volatile Read read;
        @Override public boolean onStartJob(final JobParameters p) {
            final Context c = getApplicationContext();
            JSONObject mo = cfg(c).optJSONObject("morning");
            // After a hand-back reset the ring is the maker's app's again: leave it alone until the owner syncs or forgets it.
            if (reading || mo == null || !mo.optBoolean("on") || !RingLink.paired(c) || RingLink.read(c, "handback") != null) return false;
            reading = true;
            final Read rd = read = new Read();
            new Thread(new Runnable() { @Override public void run() {
                boolean ok = false;
                try {
                    // A sync in the last half hour (Lumen was opened) already has this morning's night. An older one may have been
                    // made half way through it: a look at 5:45, then more sleep.
                    // 0.137: after a read that found them still asleep, 15 minutes is long enough ago.
                    String last = RingLink.read(c, "lastSync");
                    int fresh = dayKey().equals(RingLink.read(c, "bgWait")) ? 15 : 30;
                    if (last == null || System.currentTimeMillis() - Long.parseLong(last) > fresh * 60000L) {
                        RingLink.trace(c, "=== Morning read · Lumen " + BuildConfig.VERSION);
                        rd.sync(c);
                    }
                    ok = true;
                    RingLink.write(c, "bgRead", String.valueOf(System.currentTimeMillis()));
                } catch (Exception e) { App.logError(c, "morning ring read: " + e.getMessage()); RingLink.trace(c, "FAILED: " + e.getMessage()); }
                // 0.37: the morning summary, when it is on, once the read worked. The job stays open until it is posted.
                // 0.52: the next morning is set only after this job has finished: scheduling the same job while it
                // runs stops it, and the summary then lost the job's hold on the phone and could come late or not at all.
                JSONObject m2 = cfg(c).optJSONObject("morning");
                boolean say = m2 != null && m2.optBoolean("summary");
                if (ok && (say || BgScore.wanted(c, 0))) {
                    // 0.137: slept in. Nothing is said yet and the morning isn't marked as read, so it looks again in 20 minutes, until noon.
                    BgScore.run(c, say, new BgScore.Done() { @Override public void done(boolean wait) {
                        mark(c, wait ? "bgWait" : "bgDay");
                        over(c, wait);
                    } });
                    return;
                }
                if (ok) mark(c, "bgDay");
                over(c, !ok);
            }
            private void over(Context c, boolean again) { reading = false; jobFinished(p, false);
                scheduleRing(c, !again ? 0 : rd.over ? 2 : 20); } // cut short by Android: the rest of the night is a short read, so it needn't wait
            }, "lumen-ring-job").start();
            return true;
        }
        // Android cut the read short: run it again later. It carries on from the last batch that was saved.
        @Override public boolean onStopJob(JobParameters p) { Read r = read; if (r != null) r.cut(); return true; }
    }

    /* ---------- daytime ring reads and the heart-rate-at-rest nudge (0.51) ----------
       Every 30 minutes between the hours the app set: a short ring read, then DayHr looks at the last 20 minutes. When
       heart rate stayed at or above the app's threshold while the ring saw no movement, one notification offers slow
       breathing, at most once every two hours, never during a workout started in Lumen. */
    static void scheduleDay(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        JSONObject hr = cfg(c).optJSONObject("hr");
        if (hr == null || !hr.optBoolean("on")) { js.cancel(JOB_DAY); return; }
        int step = DayHr.waitMinutes(Phone.readJson(c, "dayjob.json").optInt("misses", 0));
        long now = System.currentTimeMillis(), wait = step * 60000L;
        int m = minuteOfDay(now), from = hr.optInt("from", 480), to = hr.optInt("to", 1260);
        if (m < from) wait = (from - m) * 60000L;
        else if (m + step >= to) wait = (24 * 60 - m + from) * 60000L;
        JobInfo j = new JobInfo.Builder(JOB_DAY, new ComponentName(c, DayJob.class))
            .setMinimumLatency(wait).setOverrideDeadline(wait + 10 * 60000L).setPersisted(true).build();
        try { js.schedule(j); } catch (Exception e) { App.logError(c, "day job: " + e); }
    }

    public static final class DayJob extends JobService {
        private volatile Read read;
        @Override public boolean onStartJob(final JobParameters p) {
            final Context c = getApplicationContext();
            final JSONObject hr = cfg(c).optJSONObject("hr");
            if (hr == null || !hr.optBoolean("on") || !RingLink.paired(c) || RingLink.read(c, "handback") != null) { scheduleDay(c); return false; }
            final Read rd = read = new Read();
            new Thread(new Runnable() { @Override public void run() {
                int misses = Phone.readJson(c, "dayjob.json").optInt("misses", 0), was = misses;
                boolean fill = false;
                try {
                    if (inHours(hr, System.currentTimeMillis()) && !BgScore.appOnScreen) {
                        String last = RingLink.read(c, "lastSync");
                        if (last == null || System.currentTimeMillis() - Long.parseLong(last) > 10 * 60000L) {
                            if (!RingLink.BUSY.get()) {
                                rd.sync(c);
                                misses = 0;
                            }
                        } else misses = 0; // read recently (Lumen open, Sync now): the ring is in reach
                        checkHr(c, hr);
                        fill = BgScore.wanted(c, 55 * 60000L);
                    }
                } catch (Exception e) { if (!rd.over && !busy(c)) misses = Math.min(misses + 1, 9); // ended by Android, or for a workout: the ring wasn't out of reach
                    App.logError(c, "day ring read: " + e.getMessage()); }
                if (misses != was) { try { Phone.writeJson(c, "dayjob.json", new JSONObject().put("misses", misses)); } catch (Exception ignored) { } }
                // The widgets show what was just read, without Lumen being opened first.
                if (fill) BgScore.run(c, false, new BgScore.Done() { @Override public void done(boolean wait) { over(c); } });
                else over(c);
            }
            private void over(Context c) { jobFinished(p, false); scheduleDay(c); }
            }, "lumen-day-job").start();
            return true;
        }
        // Android cut the read short, maybe with the whole app: the next one is set here, or there would be none until Lumen is opened.
        @Override public boolean onStopJob(JobParameters p) { Read r = read; if (r != null) r.cut(); scheduleDay(getApplicationContext()); return false; }
    }

    /* ---------- will the ring last the night (0.167) ---------- */
    private static long nextAt(int minute, long now) {
        Calendar k = Calendar.getInstance(); k.setTimeInMillis(now);
        k.set(Calendar.HOUR_OF_DAY, minute / 60); k.set(Calendar.MINUTE, minute % 60); k.set(Calendar.SECOND, 0); k.set(Calendar.MILLISECOND, 0);
        if (k.getTimeInMillis() <= now) k.add(Calendar.DAY_OF_MONTH, 1);
        return k.getTimeInMillis();
    }
    static void schedulePower(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 14, new Intent(c, Background.class).setAction(ACT_POWER), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        JSONObject pw = cfg(c).optJSONObject("power");
        if (pw == null || !pw.optBoolean("on")) { am.cancel(pi); return; }
        // Exact where allowed: an alarm Android brings late could be moved to tomorrow by a save in between.
        long at = nextAt(pw.optInt("at", 1230), System.currentTimeMillis());
        try {
            if (am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (RuntimeException e) { App.logError(c, "ring battery alarm: " + e); }
    }
    private static void powerNow(Context c) {
        JobInfo j = new JobInfo.Builder(JOB_POWER, new ComponentName(c, PowerJob.class)).setExpedited(true).build();
        JobScheduler js = c.getSystemService(JobScheduler.class);
        try { if (js.schedule(j) == JobScheduler.RESULT_SUCCESS) return; } catch (Exception e) { App.logError(c, "ring battery job: " + e); }
        js.schedule(new JobInfo.Builder(JOB_POWER, new ComponentName(c, PowerJob.class)).setOverrideDeadline(15 * 60000L).build());
    }
    public static final class PowerJob extends JobService {
        private volatile Read read;
        @Override public boolean onStartJob(final JobParameters p) {
            final Context c = getApplicationContext();
            final JSONObject pw = cfg(c).optJSONObject("power");
            if (pw == null || !pw.optBoolean("on") || !RingLink.paired(c) || RingLink.read(c, "handback") != null || dayKey().equals(RingLink.read(c, "powerDay"))) return false;
            final Read rd = read = new Read();
            new Thread(new Runnable() { @Override public void run() {
                try {
                    String last = RingLink.read(c, "lastSync");
                    if ((last == null || System.currentTimeMillis() - Long.parseLong(last) > 2 * 3600000L) && !RingLink.BUSY.get() && !busy(c)) rd.sync(c);
                } catch (Exception e) { App.logError(c, "evening ring read: " + e.getMessage()); } // the last reading of today still says enough
                try {
                    long now = System.currentTimeMillis();
                    int left = rd.over ? -1 : RingPower.low(RingLink.read(c, "batteryLog"), now / 1000, nextAt(pw.optInt("until", 420), now) / 1000);
                    if (left >= 0) { mark(c, "powerDay"); power(c, left); }
                } catch (Exception e) { App.logError(c, "ring battery: " + e); }
                jobFinished(p, false);
            } }, "lumen-power-job").start();
            return true;
        }
        @Override public boolean onStopJob(JobParameters p) { Read r = read; if (r != null) r.cut(); return true; }
    }
    static void power(Context c, int left) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL_POWER, "Ring won't last the night", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification n = new Notification.Builder(c, CHANNEL_POWER)
            .setSmallIcon(R.drawable.ic_mono)
            .setContentTitle("Charge your ring before bed")
            .setContentText("About " + left + "% left, which won't last the night.")
            .setAutoCancel(true)
            .setTimeoutAfter(5 * 3600000L)
            .setContentIntent(PendingIntent.getActivity(c, 14, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .build();
        try { nm.notify(7014, n); } catch (SecurityException e) { App.logError(c, "ring battery notify: " + e.getMessage()); }
    }

    /* ---------- steps on the widget while Lumen is closed (0.167) ---------- */
    static boolean stepsWanted(Context c) { return ActivityWidget.any(c) && HealthImport.background(c); }
    static void scheduleSteps(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        boolean want = stepsWanted(c), have = js.getPendingJob(JOB_STEPS) != null;
        if (!want) { if (have) js.cancel(JOB_STEPS); return; }
        if (have) return;
        try { js.schedule(new JobInfo.Builder(JOB_STEPS, new ComponentName(c, StepsJob.class)).setPeriodic(30 * 60000L).setRequiresBatteryNotLow(true).setPersisted(true).build()); }
        catch (Exception e) { App.logError(c, "steps job: " + e); }
    }
    public static final class StepsJob extends JobService {
        @Override public boolean onStartJob(final JobParameters p) {
            final Context c = getApplicationContext();
            if (BgScore.appOnScreen || busy(c) || !stepsWanted(c)) return false; // Lumen open keeps them fresh itself
            new Thread(new Runnable() { @Override public void run() {
                boolean moved = false; final JSONObject now = new JSONObject();
                try {
                    JSONObject was = Phone.readJson(c, "steps.json");
                    long n = HealthImport.stepsToday(c);
                    moved = n > 0 && (!dayKey().equals(was.optString("day")) || Math.abs(n - was.optLong("n")) >= 50);
                    now.put("day", dayKey()).put("n", n);
                } catch (Exception e) { App.logError(c, "steps in the background: " + e); }
                if (!moved) { jobFinished(p, false); return; }
                BgScore.run(c, false, new BgScore.Done() { @Override public void done(boolean wait) {
                    try { Phone.writeJson(c, "steps.json", now); } catch (Exception e) { App.logError(c, "steps mark: " + e); }
                    jobFinished(p, false);
                } });
            } }, "lumen-steps-job").start();
            return true;
        }
        @Override public boolean onStopJob(JobParameters p) { return false; } // the next half hour looks again
    }

    static void checkHr(Context c, JSONObject hr) {
        int bpm = hr.optInt("bpm", 0);
        if (!hr.optBoolean("alert") || bpm <= 0) return;
        long now = System.currentTimeMillis();
        if (busy(c)) return;
        JSONObject st = Phone.readJson(c, "hralert.json");
        if (now - st.optLong("last", 0) < 2 * 3600000L) return;
        int seen = DayHr.check(RingLink.lastEvents(c), now / 1000, bpm);
        if (seen < 0) return;
        try { st.put("last", now); st.put("bpm", seen); Phone.writeJson(c, "hralert.json", st); } catch (Exception ignored) { }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL_HR, "Heart rate up while still", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("lumenAct", "breathe").putExtra("lumenId", "slow");
        Notification n = new Notification.Builder(c, CHANNEL_HR)
            .setSmallIcon(R.drawable.ic_mono)
            .setContentTitle("Heart rate up while you're still")
            .setContentText("About " + seen + " bpm for the last 20 minutes without moving. Two minutes of slow breathing?")
            .setStyle(new Notification.BigTextStyle().bigText("About " + seen + " bpm for the last 20 minutes without moving, higher than your usual when still. Two minutes of slow breathing can help it settle. If you also feel chest pain, faintness or unusual breathlessness, get care."))
            .setAutoCancel(true)
            .setTimeoutAfter(45 * 60000L)
            .setContentIntent(PendingIntent.getActivity(c, 9, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .build();
        try { nm.notify(7009, n); } catch (SecurityException e) { App.logError(c, "hr notify: " + e.getMessage()); }
    }

    /* 0.137: when the phone moves to another time zone, the moment is kept, so the readings before it stay on the clock
       they were lived on (place.js) even when Lumen is first opened hours after landing. */
    private static void noteZone(Context c) throws Exception {
        String tz = java.util.TimeZone.getDefault().getID();
        if (!tz.equals(Phone.readJson(c, "zone.json").optString("tz"))) Phone.writeJson(c, "zone.json", new JSONObject().put("tz", tz).put("at", System.currentTimeMillis() / 1000));
    }
    static JSONObject zoneSeen(Context c) { JSONObject z = Phone.readJson(c, "zone.json"); return z.has("tz") ? z : null; }

    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction() == null ? "" : i.getAction();
        try {
            if (Intent.ACTION_TIMEZONE_CHANGED.equals(a)) noteZone(c);
            if (ACT_MOVE.equals(a)) moveCheck(c);
            else if (ACT_MORNING.equals(a)) { morningNow(c); return; }
            else if (ACT_POWER.equals(a)) { powerNow(c); schedulePower(c); return; }
            else { scheduleRing(c, false); scheduleDay(c); schedulePower(c); scheduleSteps(c); } // BOOT_COMPLETED and app update: the job is persisted, set it again anyway. A new time zone moves the hours they run at
        } catch (Exception e) { App.logError(c, "background " + a + ": " + e); }
        scheduleMove(c);
    }
}
