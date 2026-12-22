package com.ev.lumen;

import android.content.Context;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.SexualActivityRecord;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.BloodPressureRecord;
import android.health.connect.datatypes.BodyFatRecord;
import android.health.connect.datatypes.Device;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.HeartRateVariabilityRmssdRecord;
import android.health.connect.datatypes.HydrationRecord;
import android.health.connect.datatypes.NutritionRecord;
import android.health.connect.datatypes.OxygenSaturationRecord;
import android.health.connect.datatypes.RespiratoryRateRecord;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.Vo2MaxRecord;
import android.health.connect.datatypes.WeightRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Length;
import android.health.connect.datatypes.units.Mass;
import android.health.connect.datatypes.units.Percentage;
import android.health.connect.datatypes.units.Pressure;
import android.health.connect.datatypes.units.Volume;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/* What Lumen writes to Health Connect, each only when switched on in Settings: sexual activity entries from the
   private log, as time and protection (Health Connect has no field for partner or solo); and, with its own switch,
   what is logged by hand and what the ring measured (syncAll; hcwrite.js decides what goes).
   Each record carries Lumen's entry id as its client record id, so writing again updates it rather than adding
   a copy, and deleting the entry in Lumen deletes it there. Android 14 and later. */
final class HealthWrite {
    static final String PERM = HealthImport.P + "WRITE_SEXUAL_ACTIVITY";
    private static final Executor DIRECT = new Executor() { @Override public void execute(Runnable r) { r.run(); } };

    static boolean allowed(Context c) { return HealthImport.available(c) && HealthImport.has(c, PERM); }

    static int protection(String p) {
        if ("protected".equals(p)) return SexualActivityRecord.SexualActivityProtectionUsed.PROTECTION_USED_PROTECTED;
        if ("unprotected".equals(p)) return SexualActivityRecord.SexualActivityProtectionUsed.PROTECTION_USED_UNPROTECTED;
        return SexualActivityRecord.SexualActivityProtectionUsed.PROTECTION_USED_UNKNOWN;
    }

    /* items: [{ id, ms, off (seconds east of UTC), prot, ver }]; del: [id, ...]. Blocks until both finish. */
    static JSONObject sync(Context c, JSONArray items, JSONArray del) throws Exception {
        if (!allowed(c)) throw new Exception("Health Connect write permission is off");
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        final String[] fail = { null };
        if (items != null && items.length() > 0) {
            List<Record> recs = new ArrayList<>();
            for (int i = 0; i < items.length(); i++) {
                JSONObject x = items.getJSONObject(i);
                Metadata md = new Metadata.Builder().setClientRecordId("lumen-" + x.getString("id")).setClientRecordVersion(x.optLong("ver", 0)).build();
                recs.add(new SexualActivityRecord.Builder(md, Instant.ofEpochMilli(x.getLong("ms")), protection(x.optString("prot")))
                    .setZoneOffset(ZoneOffset.ofTotalSeconds(x.optInt("off", 0))).build());
            }
            final CountDownLatch done = new CountDownLatch(1);
            m.insertRecords(recs, DIRECT, new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
                @Override public void onResult(InsertRecordsResponse r) { done.countDown(); }
                @Override public void onError(HealthConnectException e) { fail[0] = e.getMessage(); done.countDown(); }
            });
            if (!done.await(30, TimeUnit.SECONDS)) throw new Exception("Health Connect did not answer");
            if (fail[0] != null) throw new Exception(fail[0]);
        }
        if (del != null && del.length() > 0) {
            List<RecordIdFilter> ids = new ArrayList<>();
            for (int i = 0; i < del.length(); i++) ids.add(RecordIdFilter.fromClientRecordId(SexualActivityRecord.class, "lumen-" + del.getString(i)));
            final CountDownLatch done = new CountDownLatch(1);
            m.deleteRecords(ids, DIRECT, new OutcomeReceiver<Void, HealthConnectException>() {
                @Override public void onResult(Void r) { done.countDown(); }
                @Override public void onError(HealthConnectException e) { fail[0] = e.getMessage(); done.countDown(); }
            });
            if (!done.await(30, TimeUnit.SECONDS)) throw new Exception("Health Connect did not answer");
            if (fail[0] != null) throw new Exception(fail[0]);
        }
        return new JSONObject().put("ok", true).put("written", items == null ? 0 : items.length()).put("deleted", del == null ? 0 : del.length());
    }
    /* The kinds of record syncAll writes, as hcwrite.js names them, and the permission each needs. */
    static final String[][] KINDS = { { "weight", "WRITE_WEIGHT" }, { "fat", "WRITE_BODY_FAT" }, { "water", "WRITE_HYDRATION" }, { "food", "WRITE_NUTRITION" }, { "exercise", "WRITE_EXERCISE" },
        { "distance", "WRITE_DISTANCE" }, { "sleep", "WRITE_SLEEP" }, { "hr", "WRITE_HEART_RATE" }, { "rhr", "WRITE_RESTING_HEART_RATE" }, { "hrv", "WRITE_HEART_RATE_VARIABILITY" },
        { "resp", "WRITE_RESPIRATORY_RATE" }, { "spo2", "WRITE_OXYGEN_SATURATION" }, { "steps", "WRITE_STEPS" }, { "active", "WRITE_ACTIVE_CALORIES_BURNED" },
        { "bp", "WRITE_BLOOD_PRESSURE" }, { "vo2", "WRITE_VO2_MAX" }, { "temp", "WRITE_SKIN_TEMPERATURE" } };
    // Skin temperature came with Android 15.
    static boolean known(String kind) { return !"temp".equals(kind) || Build.VERSION.SDK_INT >= 35; }
    static String permOf(String kind) { for (String[] k : KINDS) if (k[0].equals(kind) && known(kind)) return HealthImport.P + k[1]; return null; }
    // Everything still to allow for sharing, in one prompt: writing, and the reading that shows what other apps already have.
    static List<String> missing(Context c) {
        List<String> o = new ArrayList<>();
        for (String[] k : KINDS) if (known(k[0]) && !HealthImport.has(c, HealthImport.P + k[1])) o.add(HealthImport.P + k[1]);
        o.addAll(HealthImport.missing(c));
        return o;
    }
    static JSONArray grantedKinds(Context c) {
        JSONArray o = new JSONArray();
        if (HealthImport.available(c)) for (String[] k : KINDS) if (known(k[0]) && HealthImport.has(c, HealthImport.P + k[1])) o.put(k[0]);
        return o;
    }
    static Class<? extends Record> classOf(String kind) {
        switch (kind) {
            case "weight": return WeightRecord.class;
            case "fat": return BodyFatRecord.class;
            case "water": return HydrationRecord.class;
            case "food": return NutritionRecord.class;
            case "exercise": return ExerciseSessionRecord.class;
            case "distance": return DistanceRecord.class;
            case "sleep": return SleepSessionRecord.class;
            case "hr": return HeartRateRecord.class;
            case "rhr": return RestingHeartRateRecord.class;
            case "hrv": return HeartRateVariabilityRmssdRecord.class;
            case "resp": return RespiratoryRateRecord.class;
            case "spo2": return OxygenSaturationRecord.class;
            case "steps": return StepsRecord.class;
            case "active": return ActiveCaloriesBurnedRecord.class;
            case "bp": return BloodPressureRecord.class;
            case "vo2": return Vo2MaxRecord.class;
            case "temp": return V35Writer.cls();
            default: return null;
        }
    }
    private static Mass g(double v) { return Mass.fromGrams(v); }
    static Record build(JSONObject x) throws Exception {
        String kind = x.getString("kind");
        Metadata.Builder mb = new Metadata.Builder().setClientRecordId("lumen-" + x.getString("id")).setClientRecordVersion(x.optLong("ver", 0));
        if (x.optInt("ring") == 1) mb.setRecordingMethod(Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED).setDevice(new Device.Builder().setType(Device.DEVICE_TYPE_RING).build());
        Metadata md = mb.build();
        Instant t = Instant.ofEpochMilli(x.getLong("ms"));
        ZoneOffset z = ZoneOffset.ofTotalSeconds(x.optInt("off", 0)), ez = ZoneOffset.ofTotalSeconds(x.optInt("endOff", x.optInt("off", 0)));
        Instant end = Instant.ofEpochMilli(x.optLong("end", 0));
        switch (kind) {
            case "weight": return new WeightRecord.Builder(md, t, Mass.fromGrams(x.getDouble("kg") * 1000)).setZoneOffset(z).build();
            case "fat": return new BodyFatRecord.Builder(md, t, Percentage.fromValue(x.getDouble("pct"))).setZoneOffset(z).build();
            case "water": return new HydrationRecord.Builder(md, t, t.plusSeconds(60), Volume.fromLiters(x.getDouble("ml") / 1000.0)).setStartZoneOffset(z).setEndZoneOffset(z).build();
            case "food": {
                JSONObject n = x.optJSONObject("n"); if (n == null) n = new JSONObject();
                NutritionRecord.Builder b = new NutritionRecord.Builder(md, t, t.plusSeconds(60)).setStartZoneOffset(z).setEndZoneOffset(z);
                String name = x.optString("name", ""); if (!name.isEmpty()) b.setMealName(name);
                String meal = x.optString("meal", "");
                b.setMealType("breakfast".equals(meal) ? 1 : "lunch".equals(meal) ? 2 : "dinner".equals(meal) ? 3 : "snack".equals(meal) ? 4 : 0);
                if (n.has("kcal")) b.setEnergy(Energy.fromCalories(n.getDouble("kcal") * 1000));
                if (n.has("protein")) b.setProtein(g(n.getDouble("protein")));
                if (n.has("carbs")) b.setTotalCarbohydrate(g(n.getDouble("carbs")));
                if (n.has("fat")) b.setTotalFat(g(n.getDouble("fat")));
                if (n.has("fiber")) b.setDietaryFiber(g(n.getDouble("fiber")));
                if (n.has("sugar")) b.setSugar(g(n.getDouble("sugar")));
                if (n.has("satFat")) b.setSaturatedFat(g(n.getDouble("satFat")));
                if (n.has("sodium")) b.setSodium(g(n.getDouble("sodium") / 1000));
                if (n.has("chol")) b.setCholesterol(g(n.getDouble("chol") / 1000));
                if (n.has("potassium")) b.setPotassium(g(n.getDouble("potassium") / 1000));
                if (n.has("calcium")) b.setCalcium(g(n.getDouble("calcium") / 1000));
                if (n.has("iron")) b.setIron(g(n.getDouble("iron") / 1000));
                if (n.has("vitC")) b.setVitaminC(g(n.getDouble("vitC") / 1000));
                if (n.has("vitD")) b.setVitaminD(g(n.getDouble("vitD") / 1e6));
                if (n.has("caffeine")) b.setCaffeine(g(n.getDouble("caffeine") / 1000));
                return b.build();
            }
            case "distance": {
                long min = Math.max(1, x.getLong("min"));
                return new DistanceRecord.Builder(md, t, t.plusSeconds(min * 60), Length.fromMeters(x.getDouble("km") * 1000)).setStartZoneOffset(z).setEndZoneOffset(z).build();
            }
            case "sleep": {
                SleepSessionRecord.Builder b = new SleepSessionRecord.Builder(md, t, end).setStartZoneOffset(z).setEndZoneOffset(ez);
                List<SleepSessionRecord.Stage> st = new ArrayList<>();
                JSONArray l = x.optJSONArray("stages");
                for (int i = 0; l != null && i < l.length(); i++) {
                    JSONArray g = l.getJSONArray(i);
                    st.add(new SleepSessionRecord.Stage(Instant.ofEpochMilli(g.getLong(0)), Instant.ofEpochMilli(g.getLong(1)), g.getInt(2)));
                }
                b.setStages(st);
                if (!x.optString("title", "").isEmpty()) b.setTitle(x.getString("title"));
                if (!x.optString("notes", "").isEmpty()) b.setNotes(x.getString("notes"));
                return b.build();
            }
            case "hr": {
                List<HeartRateRecord.HeartRateSample> l = new ArrayList<>();
                JSONArray s = x.getJSONArray("s");
                for (int i = 0; i < s.length(); i++) l.add(new HeartRateRecord.HeartRateSample(s.getJSONArray(i).getLong(1), Instant.ofEpochMilli(s.getJSONArray(i).getLong(0))));
                return new HeartRateRecord.Builder(md, t, end, l).setStartZoneOffset(z).setEndZoneOffset(ez).build();
            }
            case "rhr": return new RestingHeartRateRecord.Builder(md, t, x.getLong("v")).setZoneOffset(z).build();
            case "hrv": return new HeartRateVariabilityRmssdRecord.Builder(md, t, x.getDouble("v")).setZoneOffset(z).build();
            case "resp": return new RespiratoryRateRecord.Builder(md, t, x.getDouble("v")).setZoneOffset(z).build();
            case "spo2": return new OxygenSaturationRecord.Builder(md, t, Percentage.fromValue(x.getDouble("v"))).setZoneOffset(z).build();
            case "steps": return new StepsRecord.Builder(md, t, end, Math.round(x.getDouble("v"))).setStartZoneOffset(z).setEndZoneOffset(ez).build();
            case "active": return new ActiveCaloriesBurnedRecord.Builder(md, t, end, Energy.fromCalories(x.getDouble("v") * 1000)).setStartZoneOffset(z).setEndZoneOffset(ez).build();
            case "bp": return new BloodPressureRecord.Builder(md, t, BloodPressureRecord.BloodPressureMeasurementLocation.BLOOD_PRESSURE_MEASUREMENT_LOCATION_UNKNOWN,
                Pressure.fromMillimetersOfMercury(x.getDouble("sys")), Pressure.fromMillimetersOfMercury(x.getDouble("dia")), BloodPressureRecord.BodyPosition.BODY_POSITION_UNKNOWN).setZoneOffset(z).build();
            case "vo2": return new Vo2MaxRecord.Builder(md, t, Vo2MaxRecord.Vo2MaxMeasurementMethod.MEASUREMENT_METHOD_OTHER, x.getDouble("v")).setZoneOffset(z).build();
            case "temp": return V35Writer.temp(md, t, z, x);
            case "exercise": {
                long min = Math.max(1, x.getLong("min"));
                ExerciseSessionRecord.Builder b = new ExerciseSessionRecord.Builder(md, t, t.plusSeconds(min * 60), x.optInt("ex", 58)).setStartZoneOffset(z).setEndZoneOffset(z);
                String title = x.optString("title", ""); if (!title.isEmpty()) b.setTitle(title);
                return b.build();
            }
            default: throw new Exception("Unknown record " + kind);
        }
    }
    /* Kept apart so Android 14 never loads the Android 15 record class. */
    static final class V35Writer {
        static Class<? extends Record> cls() { return android.health.connect.datatypes.SkinTemperatureRecord.class; }
        static Record temp(Metadata md, Instant t, ZoneOffset z, JSONObject x) throws Exception {
            android.health.connect.datatypes.SkinTemperatureRecord.Builder b = new android.health.connect.datatypes.SkinTemperatureRecord.Builder(md, t.minusSeconds(60), t).setStartZoneOffset(z).setEndZoneOffset(z)
                .setDeltas(java.util.Collections.singletonList(new android.health.connect.datatypes.SkinTemperatureRecord.Delta(android.health.connect.datatypes.units.TemperatureDelta.fromCelsius(x.getDouble("v")), t.minusSeconds(60))));
            if (x.has("base")) b.setBaseline(android.health.connect.datatypes.units.Temperature.fromCelsius(x.getDouble("base")));
            return b.build();
        }
    }
    /* Writes a list. When the phone calls something in it invalid, the list is halved until the odd record out is alone, and
       only that one is left out, so one strange number can't hold back everything after it. Returns how many were left out. */
    private static int insert(HealthConnectManager m, List<Record> recs) throws Exception {
        final HealthConnectException[] fail = { null };
        final CountDownLatch done = new CountDownLatch(1);
        m.insertRecords(recs, DIRECT, new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
            @Override public void onResult(InsertRecordsResponse r) { done.countDown(); }
            @Override public void onError(HealthConnectException e) { fail[0] = e; done.countDown(); }
        });
        if (!done.await(60, TimeUnit.SECONDS)) throw new Exception("Health Connect did not answer");
        if (fail[0] == null) return 0;
        if (fail[0].getErrorCode() != HealthConnectException.ERROR_INVALID_ARGUMENT) throw new Exception(fail[0].getMessage());
        if (recs.size() == 1) return 1;
        int half = recs.size() / 2;
        return insert(m, new ArrayList<>(recs.subList(0, half))) + insert(m, new ArrayList<>(recs.subList(half, recs.size())));
    }
    /* items: [{ kind, id, ms, off, ver, ... }]; del: [{ id, kind }]. Kinds without permission are skipped and named. */
    static JSONObject syncAll(Context c, JSONArray items, JSONArray del) throws Exception {
        if (!HealthImport.available(c)) throw new Exception("Health Connect needs Android 14 or later");
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        final String[] fail = { null };
        java.util.HashSet<String> skipped = new java.util.HashSet<>();
        List<Record> recs = new ArrayList<>();
        int left = 0;
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject x = items.getJSONObject(i);
            String p = permOf(x.optString("kind"));
            if (p == null || !HealthImport.has(c, p)) { skipped.add(x.optString("kind")); continue; }
            // A value outside what Health Connect takes (a heart rate variability of 250) is left out, not retried for ever.
            try { recs.add(build(x)); } catch (IllegalArgumentException e) { left++; }
        }
        int refused = recs.isEmpty() ? 0 : insert(m, recs);
        List<RecordIdFilter> ids = new ArrayList<>();
        for (int i = 0; del != null && i < del.length(); i++) {
            JSONObject x = del.getJSONObject(i);
            String p = permOf(x.optString("kind"));
            if (p == null || !HealthImport.has(c, p)) { skipped.add(x.optString("kind")); continue; }
            ids.add(RecordIdFilter.fromClientRecordId(classOf(x.getString("kind")), "lumen-" + x.getString("id")));
        }
        if (!ids.isEmpty()) {
            final CountDownLatch done = new CountDownLatch(1);
            m.deleteRecords(ids, DIRECT, new OutcomeReceiver<Void, HealthConnectException>() {
                @Override public void onResult(Void r) { done.countDown(); }
                @Override public void onError(HealthConnectException e) { fail[0] = e.getMessage(); done.countDown(); }
            });
            if (!done.await(60, TimeUnit.SECONDS)) throw new Exception("Health Connect did not answer");
            if (fail[0] != null) throw new Exception(fail[0]);
        }
        JSONArray sk = new JSONArray(); for (String k : skipped) sk.put(k);
        return new JSONObject().put("ok", true).put("written", recs.size() - refused).put("left", left + refused).put("deleted", ids.size()).put("skipped", sk);
    }
}
