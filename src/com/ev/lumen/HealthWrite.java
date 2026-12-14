package com.ev.lumen;

import android.content.Context;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.SexualActivityRecord;
import android.health.connect.datatypes.BodyFatRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HydrationRecord;
import android.health.connect.datatypes.NutritionRecord;
import android.health.connect.datatypes.WeightRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Mass;
import android.health.connect.datatypes.units.Percentage;
import android.health.connect.datatypes.units.Volume;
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
   weight, body fat, water, food and workouts logged in Lumen (syncAll).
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
    /* Weight, body fat, water, food and workouts. */
    static final String[][] KINDS = { { "weight", "WRITE_WEIGHT" }, { "fat", "WRITE_BODY_FAT" }, { "water", "WRITE_HYDRATION" }, { "food", "WRITE_NUTRITION" }, { "exercise", "WRITE_EXERCISE" } };
    static String permOf(String kind) { for (String[] k : KINDS) if (k[0].equals(kind)) return HealthImport.P + k[1]; return null; }
    static String[] allPerms() { String[] o = new String[KINDS.length]; for (int i = 0; i < KINDS.length; i++) o[i] = HealthImport.P + KINDS[i][1]; return o; }
    static JSONArray grantedKinds(Context c) {
        JSONArray o = new JSONArray();
        if (HealthImport.available(c)) for (String[] k : KINDS) if (HealthImport.has(c, HealthImport.P + k[1])) o.put(k[0]);
        return o;
    }
    static Class<? extends Record> classOf(String kind) {
        switch (kind) {
            case "weight": return WeightRecord.class;
            case "fat": return BodyFatRecord.class;
            case "water": return HydrationRecord.class;
            case "food": return NutritionRecord.class;
            case "exercise": return ExerciseSessionRecord.class;
            default: return null;
        }
    }
    private static Mass g(double v) { return Mass.fromGrams(v); }
    static Record build(JSONObject x) throws Exception {
        String kind = x.getString("kind");
        Metadata md = new Metadata.Builder().setClientRecordId("lumen-" + x.getString("id")).setClientRecordVersion(x.optLong("ver", 0)).build();
        Instant t = Instant.ofEpochMilli(x.getLong("ms"));
        ZoneOffset z = ZoneOffset.ofTotalSeconds(x.optInt("off", 0));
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
                return b.build();
            }
            case "exercise": {
                long min = Math.max(1, x.getLong("min"));
                ExerciseSessionRecord.Builder b = new ExerciseSessionRecord.Builder(md, t, t.plusSeconds(min * 60), x.optInt("ex", 58)).setStartZoneOffset(z).setEndZoneOffset(z);
                String title = x.optString("title", ""); if (!title.isEmpty()) b.setTitle(title);
                return b.build();
            }
            default: throw new Exception("Unknown record " + kind);
        }
    }
    /* items: [{ kind, id, ms, off, ver, ... }]; del: [{ id, kind }]. Kinds without permission are skipped and named. */
    static JSONObject syncAll(Context c, JSONArray items, JSONArray del) throws Exception {
        if (!HealthImport.available(c)) throw new Exception("Health Connect needs Android 14 or later");
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        final String[] fail = { null };
        java.util.HashSet<String> skipped = new java.util.HashSet<>();
        List<Record> recs = new ArrayList<>();
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject x = items.getJSONObject(i);
            String p = permOf(x.optString("kind"));
            if (p == null || !HealthImport.has(c, p)) { skipped.add(x.optString("kind")); continue; }
            recs.add(build(x));
        }
        if (!recs.isEmpty()) {
            final CountDownLatch done = new CountDownLatch(1);
            m.insertRecords(recs, DIRECT, new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
                @Override public void onResult(InsertRecordsResponse r) { done.countDown(); }
                @Override public void onError(HealthConnectException e) { fail[0] = e.getMessage(); done.countDown(); }
            });
            if (!done.await(60, TimeUnit.SECONDS)) throw new Exception("Health Connect did not answer");
            if (fail[0] != null) throw new Exception(fail[0]);
        }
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
        return new JSONObject().put("ok", true).put("written", recs.size()).put("deleted", ids.size()).put("skipped", sk);
    }
}
