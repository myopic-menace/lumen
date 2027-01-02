package com.ev.lumen;

import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.HeartRateVariabilityRmssdRecord;
import android.health.connect.datatypes.OxygenSaturationRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.RespiratoryRateRecord;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/* Reads the history other apps (the ring maker's app above all) saved in Health Connect.
   Reading only; what Lumen writes there is in HealthWrite, and never comes back in through here. Android 14+.
   Samples are summed per day and per source app here, so only small daily totals cross
   into the web view. LumenHC (hc.js) turns them into Lumen's day records. */
final class HealthImport {
    static final String P = "android.permission.health.";
    static final String OWN = "com.ev.lumen";
    static final String[] BASE = { P + "READ_SLEEP", P + "READ_HEART_RATE", P + "READ_HEART_RATE_VARIABILITY", P + "READ_RESTING_HEART_RATE",
        P + "READ_STEPS", P + "READ_ACTIVE_CALORIES_BURNED", P + "READ_TOTAL_CALORIES_BURNED", P + "READ_RESPIRATORY_RATE",
        P + "READ_OXYGEN_SATURATION", P + "READ_EXERCISE" };
    // Reading while Lumen is closed (0.167), for the steps on the widget.
    static final String BACK = P + "READ_HEALTH_DATA_IN_BACKGROUND";
    // Android 15 and later: skin temperature, and data older than 30 days before the first grant.
    static final String[] V35 = { P + "READ_SKIN_TEMPERATURE", P + "READ_HEALTH_DATA_HISTORY", BACK };

    interface Progress { void say(String msg); }

    static boolean available(Context c) {
        return Build.VERSION.SDK_INT >= 34 && c.getSystemService(HealthConnectManager.class) != null;
    }

    static List<String> wanted() {
        List<String> l = new ArrayList<>();
        Collections.addAll(l, BASE);
        if (Build.VERSION.SDK_INT >= 35) Collections.addAll(l, V35);
        return l;
    }

    static boolean has(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    static boolean background(Context c) { return Build.VERSION.SDK_INT >= 35 && available(c) && has(c, P + "READ_STEPS") && has(c, BACK); }

    static List<String> missing(Context c) {
        List<String> out = new ArrayList<>();
        for (String p : wanted()) if (!has(c, p)) out.add(p);
        return out;
    }

    static JSONObject status(Context c) throws Exception {
        JSONObject o = new JSONObject();
        boolean av = available(c);
        o.put("available", av);
        o.put("sdk", Build.VERSION.SDK_INT);
        JSONArray g = new JSONArray(), m = new JSONArray();
        if (av) for (String p : wanted()) (has(c, p) ? g : m).put(p.substring(P.length()));
        o.put("granted", g);
        o.put("missing", m);
        o.put("history", av && Build.VERSION.SDK_INT >= 35 && has(c, P + "READ_HEALTH_DATA_HISTORY"));
        o.put("stepWidget", ActivityWidget.any(c));
        o.put("writeSex", av && has(c, HealthWrite.PERM));
        o.put("writeKinds", HealthWrite.grantedKinds(c));
        return o;
    }

    /* ---------- reading ---------- */
    private static final Executor DIRECT = new Executor() { @Override public void execute(Runnable r) { r.run(); } };

    interface Sink<T> { void take(T r); }

    /* One page. Health Connect refusing it once (busy, or restarting after an update) gets one more try before it counts. */
    private static <T extends Record> ReadRecordsResponse<T> page(HealthConnectManager m, ReadRecordsRequestUsingFilters<T> q) throws Exception {
        try { return pageOnce(m, q); }
        catch (HealthConnectException e) {
            if (e.getErrorCode() == HealthConnectException.ERROR_SECURITY || e.getErrorCode() == HealthConnectException.ERROR_INVALID_ARGUMENT) throw e;
        }
        Thread.sleep(1500);
        return pageOnce(m, q);
    }

    @SuppressWarnings("unchecked")
    private static <T extends Record> ReadRecordsResponse<T> pageOnce(HealthConnectManager m, ReadRecordsRequestUsingFilters<T> q) throws Exception {
        final CountDownLatch l = new CountDownLatch(1);
        final Object[] res = new Object[2];
        m.readRecords(q, DIRECT, new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
            @Override public void onResult(ReadRecordsResponse<T> r) { res[0] = r; l.countDown(); }
            @Override public void onError(HealthConnectException e) { res[1] = e; l.countDown(); }
        });
        if (!l.await(180, TimeUnit.SECONDS)) throw new IOException("Health Connect did not answer in time.");
        if (res[1] != null) throw (Exception) res[1];
        return (ReadRecordsResponse<T>) res[0];
    }

    /* Reads one kind for readSpan. When Health Connect won't give it, the rest is still read: the kind is named in
       "failed" and what came of it so far is dropped, because half a day's steps look like a whole day's. No answer at
       all ends the read, since the next kind would wait just as long. */
    private static final class Kinds {
        final HealthConnectManager m; final Instant from, to;
        final JSONObject counts = new JSONObject(); final JSONArray failed = new JSONArray();
        HealthConnectException last;
        Kinds(HealthConnectManager m, Instant from, Instant to) { this.m = m; this.from = from; this.to = to; }
        <T extends Record> boolean read(String kind, Class<T> cls, Sink<T> sink, Bucket... into) throws Exception {
            try { counts.put(kind, readAll(m, cls, from, to, sink)); return true; }
            catch (HealthConnectException e) {
                last = e; failed.put(kind);
                for (Bucket b : into) b.m.clear();
                return false;
            }
        }
    }

    static <T extends Record> int readAll(HealthConnectManager m, Class<T> cls, Instant from, Instant to, Sink<T> sink) throws Exception {
        long tok = -1;
        int n = 0;
        do {
            ReadRecordsRequestUsingFilters.Builder<T> b = new ReadRecordsRequestUsingFilters.Builder<T>(cls)
                .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build())
                .setPageSize(5000);
            if (tok != -1) b.setPageToken(tok);
            ReadRecordsResponse<T> r = page(m, b.build());
            // Lumen's own records are left out, so nothing it shared is read back as news. Its own workouts do pass: the heart
            // rate other apps saved during them gives their zones, and hc.js knows them by their source.
            for (T x : r.getRecords()) { if (!(x instanceof ExerciseSessionRecord) && OWN.equals(origin(x))) continue; sink.take(x); n++; }
            tok = r.getNextPageToken();
        } while (tok != -1);
        return n;
    }

    static ZoneOffset off(ZoneOffset z, Instant t) { return z != null ? z : ZoneId.systemDefault().getRules().getOffset(t); }
    static String day(Instant t, ZoneOffset z) { return t.atOffset(off(z, t)).toLocalDate().toString(); }
    static String origin(Record r) {
        try { return r.getMetadata().getDataOrigin().getPackageName(); } catch (Exception e) { return "unknown"; }
    }

    /* day -> source app -> [sum, count, min] */
    static final class Bucket {
        final Map<String, Map<String, double[]>> m = new TreeMap<>();
        void add(String d, String o, double v) {
            Map<String, double[]> byO = m.get(d);
            if (byO == null) { byO = new HashMap<>(); m.put(d, byO); }
            double[] a = byO.get(o);
            if (a == null) { a = new double[]{ 0, 0, Double.MAX_VALUE }; byO.put(o, a); }
            a[0] += v; a[1]++; if (v < a[2]) a[2] = v;
        }
        boolean empty() { return m.isEmpty(); }
        JSONObject json(boolean withMin) throws Exception {
            JSONObject out = new JSONObject();
            for (Map.Entry<String, Map<String, double[]>> e : m.entrySet()) {
                JSONObject byO = new JSONObject();
                for (Map.Entry<String, double[]> x : e.getValue().entrySet()) {
                    double[] a = x.getValue();
                    JSONArray arr = new JSONArray();
                    arr.put(Math.round(a[0] * 1000) / 1000.0); arr.put((long) a[1]);
                    if (withMin) arr.put(Math.round(a[2] * 1000) / 1000.0);
                    byO.put(x.getKey(), arr);
                }
                out.put(e.getKey(), byO);
            }
            return out;
        }
    }

    /* Sleep sessions, so a heart rate or HRV sample can be told apart as "during the night".
       The night's day is the day you woke up, as on the ring. */
    static final class Nights {
        final List<long[]> spans = new ArrayList<>();
        final List<String> days = new ArrayList<>();
        void add(long s, long e, String d) { spans.add(new long[]{ s, e, days.size() }); days.add(d); }
        void sort() { Collections.sort(spans, new Comparator<long[]>() { @Override public int compare(long[] a, long[] b) { return Long.compare(a[0], b[0]); } }); }
        String at(long t) {
            int lo = 0, hi = spans.size() - 1, best = -1;
            while (lo <= hi) { int mid = (lo + hi) >>> 1; if (spans.get(mid)[0] <= t) { best = mid; lo = mid + 1; } else hi = mid - 1; }
            for (int i = best; i >= 0 && i > best - 3; i--) { long[] s = spans.get(i); if (t >= s[0] && t < s[1]) return days.get((int) s[2]); }
            return null;
        }
    }

    /* Workout sessions, so heart rate samples during each one can be counted into 5-bpm bins (seconds in each).
       Lumen works out the zones from those bins and the person's own max heart rate. */
    static final class Sessions {
        final List<long[]> spans = new ArrayList<>();      // start, end, index
        final List<List<long[]>> samples = new ArrayList<>(); // per session: [time, bpm]
        int add(long s, long e) { spans.add(new long[]{ s, e, samples.size() }); samples.add(new ArrayList<long[]>()); return samples.size() - 1; }
        void sort() { Collections.sort(spans, new Comparator<long[]>() { @Override public int compare(long[] a, long[] b) { return Long.compare(a[0], b[0]); } }); }
        void clear() { for (List<long[]> l : samples) l.clear(); }
        void sample(long t, long bpm) {
            int lo = 0, hi = spans.size() - 1, best = -1;
            while (lo <= hi) { int mid = (lo + hi) >>> 1; if (spans.get(mid)[0] <= t) { best = mid; lo = mid + 1; } else hi = mid - 1; }
            for (int i = best; i >= 0 && i > best - 4; i--) { long[] s = spans.get(i); if (t >= s[0] && t < s[1]) { samples.get((int) s[2]).add(new long[]{ t, bpm }); return; } }
        }
        // Seconds per 5-bpm bin. A gap between samples counts up to 60 s, so a dropped signal isn't filled in.
        JSONObject bins(int i) throws Exception {
            List<long[]> l = samples.get(i);
            if (l.size() < 2) return null;
            Collections.sort(l, new Comparator<long[]>() { @Override public int compare(long[] a, long[] b) { return Long.compare(a[0], b[0]); } });
            Map<Long, Long> m = new TreeMap<>();
            for (int k = 0; k < l.size(); k++) {
                long dt = k + 1 < l.size() ? Math.min(60000, l.get(k + 1)[0] - l.get(k)[0]) : 5000;
                long b = l.get(k)[1] / 5 * 5;
                Long was = m.get(b); m.put(b, (was == null ? 0 : was) + dt);
            }
            JSONObject o = new JSONObject();
            for (Map.Entry<Long, Long> e : m.entrySet()) { long sec = Math.round(e.getValue() / 1000.0); if (sec > 0) o.put(String.valueOf(e.getKey()), sec); }
            return o.length() == 0 ? null : o;
        }
    }

    static JSONObject read(Context c, int years, Progress pr) throws Exception {
        return readSpan(c, 366L * 86400 * Math.max(1, years), pr);
    }

    // A short look back (the quiet check on open that logs new workouts and today's steps).
    static JSONObject readDays(Context c, int days, Progress pr) throws Exception {
        return readSpan(c, 86400L * Math.max(1, Math.min(days, 60)), pr);
    }

    /* The steps alone, from the start of the day before yesterday: what Lumen's page takes while Lumen is closed. */
    static JSONObject readSteps(Context c) throws Exception {
        Instant from = java.time.LocalDate.now().minusDays(2).atStartOfDay(ZoneId.systemDefault()).toInstant(), to = Instant.now();
        final Bucket steps = new Bucket();
        readAll(c.getSystemService(HealthConnectManager.class), StepsRecord.class, from, to, new Sink<StepsRecord>() {
            @Override public void take(StepsRecord r) { steps.add(day(r.getStartTime(), r.getStartZoneOffset()), origin(r), r.getCount()); }
        });
        return new JSONObject().put("ok", true).put("from", from.toEpochMilli()).put("to", to.toEpochMilli()).put("steps", steps.json(false));
    }
    /* Every app's count together: only for whether it moved since the last look. */
    static long stepsToday(Context c) throws Exception {
        final long[] n = { 0 };
        readAll(c.getSystemService(HealthConnectManager.class), StepsRecord.class, java.time.LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant(), Instant.now(), new Sink<StepsRecord>() {
            @Override public void take(StepsRecord r) { n[0] += r.getCount(); }
        });
        return n[0];
    }

    static JSONObject readSpan(Context c, long seconds, Progress pr) throws Exception {
        if (!available(c)) throw new IllegalStateException("Health Connect needs Android 14 or later.");
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        final Instant to = Instant.now(), from = to.minusSeconds(seconds);
        final JSONObject out = new JSONObject();
        final Kinds kinds = new Kinds(m, from, to);
        out.put("ok", true);
        out.put("from", from.toEpochMilli());
        out.put("to", to.toEpochMilli());

        // Sleep first: the nights decide which samples count as "during sleep".
        final JSONArray sleep = new JSONArray();
        final Nights nights = new Nights();
        if (has(c, P + "READ_SLEEP")) {
            pr.say("Reading sleep");
            kinds.counts.put("sleep", readAll(m, SleepSessionRecord.class, from, to, new Sink<SleepSessionRecord>() {
                @Override public void take(SleepSessionRecord r) {
                    try {
                        long s = r.getStartTime().toEpochMilli(), e = r.getEndTime().toEpochMilli();
                        ZoneOffset z = off(r.getEndZoneOffset(), r.getEndTime());
                        String d = day(r.getEndTime(), z);
                        long[] st = new long[8];
                        for (SleepSessionRecord.Stage g : r.getStages()) {
                            int t = g.getType();
                            if (t >= 0 && t < 8) st[t] += (g.getEndTime().toEpochMilli() - g.getStartTime().toEpochMilli()) / 1000;
                        }
                        JSONObject o = new JSONObject();
                        o.put("d", d); o.put("s", s); o.put("e", e); o.put("off", z.getTotalSeconds()); o.put("o", origin(r));
                        o.put("startOff", off(r.getStartZoneOffset(), r.getStartTime()).getTotalSeconds());
                        o.put("awake", st[1] + st[7]); o.put("out", st[3]); o.put("asleep", st[2]); o.put("light", st[4]); o.put("deep", st[5]); o.put("rem", st[6]);
                        o.put("stages", r.getStages().size());
                        sleep.put(o);
                        nights.add(s, e, d);
                    } catch (Exception ignored) { }
                }
            }));
        }
        nights.sort();
        out.put("sleep", sleep);

        final JSONArray ex = new JSONArray();
        final Sessions sessions = new Sessions();
        if (has(c, P + "READ_EXERCISE")) {
            pr.say("Reading workouts");
            boolean whole = kinds.read("ex", ExerciseSessionRecord.class, new Sink<ExerciseSessionRecord>() {
                @Override public void take(ExerciseSessionRecord r) {
                    if (ex.length() >= 5000) return;
                    try {
                        JSONObject o = new JSONObject();
                        o.put("d", day(r.getStartTime(), r.getStartZoneOffset()));
                        o.put("s", r.getStartTime().toEpochMilli());
                        o.put("off", off(r.getStartZoneOffset(), r.getStartTime()).getTotalSeconds());
                        o.put("min", Math.round((r.getEndTime().toEpochMilli() - r.getStartTime().toEpochMilli()) / 60000.0));
                        o.put("type", r.getExerciseType());
                        CharSequence title = r.getTitle();
                        if (title != null && title.length() > 0) o.put("title", title.toString().length() > 60 ? title.toString().substring(0, 60) : title.toString());
                        o.put("o", origin(r));
                        o.put("i", sessions.add(r.getStartTime().toEpochMilli(), r.getEndTime().toEpochMilli()));
                        ex.put(o);
                    } catch (Exception ignored) { }
                }
            });
            if (!whole) { while (ex.length() > 0) ex.remove(ex.length() - 1); sessions.spans.clear(); sessions.samples.clear(); }
        }
        sessions.sort();
        final Bucket hr = new Bucket(), hrN = new Bucket();
        if (has(c, P + "READ_HEART_RATE")) {
            pr.say("Reading heart rate");
            boolean whole = kinds.read("hr", HeartRateRecord.class, new Sink<HeartRateRecord>() {
                @Override public void take(HeartRateRecord r) {
                    String o = origin(r);
                    for (HeartRateRecord.HeartRateSample x : r.getSamples()) {
                        long bpm = x.getBeatsPerMinute();
                        if (bpm < 25 || bpm > 240) continue;
                        Instant t = x.getTime();
                        String n = nights.at(t.toEpochMilli());
                        if (n != null) hrN.add(n, o, bpm);
                        sessions.sample(t.toEpochMilli(), bpm);
                        hr.add(day(t, r.getStartZoneOffset()), o, bpm);
                    }
                }
            }, hr, hrN);
            if (!whole) sessions.clear(); // zones from half the samples would be wrong
        }
        out.put("hr", hr.json(true)); out.put("hrN", hrN.json(true));
        for (int k = 0; k < ex.length(); k++) {
            JSONObject o = ex.getJSONObject(k);
            JSONObject b = sessions.bins(o.getInt("i"));
            o.remove("i");
            if (b != null) o.put("hrz", b);
        }
        out.put("ex", ex);

        final Bucket hrv = new Bucket(), hrvN = new Bucket();
        if (has(c, P + "READ_HEART_RATE_VARIABILITY")) {
            pr.say("Reading HRV");
            kinds.read("hrv", HeartRateVariabilityRmssdRecord.class, new Sink<HeartRateVariabilityRmssdRecord>() {
                @Override public void take(HeartRateVariabilityRmssdRecord r) {
                    double v = r.getHeartRateVariabilityMillis();
                    if (!(v > 0 && v < 400)) return;
                    String n = nights.at(r.getTime().toEpochMilli());
                    if (n != null) hrvN.add(n, origin(r), v); else hrv.add(day(r.getTime(), r.getZoneOffset()), origin(r), v);
                }
            }, hrv, hrvN);
        }
        out.put("hrv", hrv.json(false)); out.put("hrvN", hrvN.json(false));

        final Bucket rhr = new Bucket();
        if (has(c, P + "READ_RESTING_HEART_RATE")) {
            pr.say("Reading resting heart rate");
            kinds.read("rhr", RestingHeartRateRecord.class, new Sink<RestingHeartRateRecord>() {
                @Override public void take(RestingHeartRateRecord r) { rhr.add(day(r.getTime(), r.getZoneOffset()), origin(r), r.getBeatsPerMinute()); }
            }, rhr);
        }
        out.put("rhr", rhr.json(true));

        final Bucket steps = new Bucket();
        if (has(c, P + "READ_STEPS")) {
            pr.say("Reading steps");
            kinds.read("steps", StepsRecord.class, new Sink<StepsRecord>() {
                @Override public void take(StepsRecord r) { steps.add(day(r.getStartTime(), r.getStartZoneOffset()), origin(r), r.getCount()); }
            }, steps);
        }
        out.put("steps", steps.json(false));

        final Bucket aCal = new Bucket(), tCal = new Bucket();
        if (has(c, P + "READ_ACTIVE_CALORIES_BURNED")) {
            pr.say("Reading active calories");
            kinds.read("activeCal", ActiveCaloriesBurnedRecord.class, new Sink<ActiveCaloriesBurnedRecord>() {
                @Override public void take(ActiveCaloriesBurnedRecord r) { aCal.add(day(r.getStartTime(), r.getStartZoneOffset()), origin(r), r.getEnergy().getInCalories() / 1000.0); }
            }, aCal);
        }
        if (has(c, P + "READ_TOTAL_CALORIES_BURNED")) {
            pr.say("Reading total calories");
            kinds.read("totalCal", TotalCaloriesBurnedRecord.class, new Sink<TotalCaloriesBurnedRecord>() {
                @Override public void take(TotalCaloriesBurnedRecord r) { tCal.add(day(r.getStartTime(), r.getStartZoneOffset()), origin(r), r.getEnergy().getInCalories() / 1000.0); }
            }, tCal);
        }
        out.put("activeCal", aCal.json(false)); out.put("totalCal", tCal.json(false));

        final Bucket resp = new Bucket(), respN = new Bucket();
        if (has(c, P + "READ_RESPIRATORY_RATE")) {
            pr.say("Reading breathing rate");
            kinds.read("resp", RespiratoryRateRecord.class, new Sink<RespiratoryRateRecord>() {
                @Override public void take(RespiratoryRateRecord r) {
                    double v = r.getRate(); if (!(v > 3 && v < 60)) return;
                    String n = nights.at(r.getTime().toEpochMilli());
                    if (n != null) respN.add(n, origin(r), v); else resp.add(day(r.getTime(), r.getZoneOffset()), origin(r), v);
                }
            }, resp, respN);
        }
        out.put("resp", resp.json(false)); out.put("respN", respN.json(false));

        final Bucket spo2 = new Bucket(), spo2N = new Bucket();
        if (has(c, P + "READ_OXYGEN_SATURATION")) {
            pr.say("Reading blood oxygen");
            kinds.read("spo2", OxygenSaturationRecord.class, new Sink<OxygenSaturationRecord>() {
                @Override public void take(OxygenSaturationRecord r) {
                    double v = r.getPercentage().getValue(); if (!(v > 50 && v <= 100)) return;
                    String n = nights.at(r.getTime().toEpochMilli());
                    if (n != null) spo2N.add(n, origin(r), v); else spo2.add(day(r.getTime(), r.getZoneOffset()), origin(r), v);
                }
            }, spo2, spo2N);
        }
        out.put("spo2", spo2.json(false)); out.put("spo2N", spo2N.json(false));

        if (Build.VERSION.SDK_INT >= 35 && has(c, P + "READ_SKIN_TEMPERATURE")) {
            pr.say("Reading skin temperature");
            Bucket t = new Bucket();
            V35Reader.temp(kinds, t);
            out.put("temp", t.json(false));
        } else out.put("temp", new JSONObject());

        if (kinds.last != null && kinds.counts.length() == 0) throw kinds.last;
        out.put("counts", kinds.counts);
        out.put("failed", kinds.failed);
        out.put("status", status(c));
        return out;
    }

    /* Kept apart so Android 14 never loads the Android 15 record class. */
    static final class V35Reader {
        static void temp(Kinds kinds, final Bucket b) throws Exception {
            kinds.read("temp", android.health.connect.datatypes.SkinTemperatureRecord.class, new Sink<android.health.connect.datatypes.SkinTemperatureRecord>() {
                @Override public void take(android.health.connect.datatypes.SkinTemperatureRecord r) {
                    String d = day(r.getEndTime(), r.getEndZoneOffset()), o = origin(r);
                    for (android.health.connect.datatypes.SkinTemperatureRecord.Delta x : r.getDeltas()) {
                        double v = x.getDelta().getInCelsius();
                        if (v > -10 && v < 10) b.add(d, o, v);
                    }
                }
            }, b);
        }
    }
}
