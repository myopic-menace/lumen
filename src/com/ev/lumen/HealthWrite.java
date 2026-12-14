package com.ev.lumen;

import android.content.Context;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.SexualActivityRecord;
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

/* The one thing Lumen writes to Health Connect, and only when it is switched on in Settings: sexual activity
   entries from the private log, as time and protection (Health Connect has no field for partner or solo).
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
}
