package com.ev.lumen;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/* A Gadgetbridge database export (one SQLite file) copied out as plain rows for gadgetbridge.js:
   { "gadgetbridge": 1, "tables": { NAME: { "cols": [...], "rows": [[...], ...] } } }.
   Only the sample tables Lumen reads, only the columns it reads, only the last 180 days and at most
   ROW_CAP rows a table (the newest). The database is opened read-only and never changed. */
final class GadgetbridgeDb {
    private GadgetbridgeDb() { }

    static final int ROW_CAP = 300_000;
    private static final long DAYS = 180;
    private static final List<String> WANT = Arrays.asList("TIMESTAMP", "WAKEUP_TIME", "HEART_RATE", "STEPS", "VALUE", "SPO2", "DEVICE_ID");
    private static final String[] TABLES = { "SLEEP_SESSION_SAMPLE", "ACTIVITY_SAMPLE", "HEART_RATE_SAMPLE", "HRV_VALUE_SAMPLE", "SPO2_SAMPLE" };

    static boolean isSqlite(File f) {
        byte[] head = new byte[16];
        try (InputStream in = new FileInputStream(f)) {
            if (in.read(head) != 16) return false;
        } catch (IOException e) { return false; }
        return new String(head, 0, 15, StandardCharsets.US_ASCII).equals("SQLite format 3");
    }

    static boolean wanted(String table) {
        String t = table.toUpperCase(Locale.ROOT);
        for (String s : TABLES) if (t.endsWith(s)) return true;
        return false;
    }

    /* Writes the rows to out. Returns how many rows were written in all. */
    static int dump(File db, File out) throws Exception {
        SQLiteDatabase d = SQLiteDatabase.openDatabase(db.getPath(), null, SQLiteDatabase.OPEN_READONLY);
        int total = 0;
        try (Writer w = new OutputStreamWriter(new FileOutputStream(out), StandardCharsets.UTF_8)) {
            w.write("{\"gadgetbridge\":1,\"tables\":{");
            List<String> tables = new ArrayList<>();
            try (Cursor c = d.rawQuery("SELECT name FROM sqlite_master WHERE type='table'", null)) {
                while (c.moveToNext()) { String n = c.getString(0); if (n != null && n.matches("[A-Za-z0-9_]+") && wanted(n)) tables.add(n); }
            }
            boolean first = true;
            long sinceS = System.currentTimeMillis() / 1000 - DAYS * 86400;
            for (String t : tables) {
                List<String> cols = new ArrayList<>();
                try (Cursor c = d.rawQuery("PRAGMA table_info(" + t + ")", null)) {
                    while (c.moveToNext()) { String n = c.getString(1); if (n != null && WANT.contains(n.toUpperCase(Locale.ROOT))) cols.add(n.toUpperCase(Locale.ROOT)); }
                }
                if (!cols.contains("TIMESTAMP")) continue;
                // TIMESTAMP is seconds in activity tables and milliseconds elsewhere: either way, newer than sinceS.
                String sql = "SELECT " + String.join(",", cols) + " FROM " + t + " WHERE TIMESTAMP >= " + sinceS + " ORDER BY TIMESTAMP DESC LIMIT " + ROW_CAP;
                JSONArray rows = new JSONArray();
                try (Cursor c = d.rawQuery(sql, null)) {
                    while (c.moveToNext()) {
                        JSONArray r = new JSONArray();
                        for (int i = 0; i < cols.size(); i++) r.put(c.isNull(i) ? JSONObject.NULL : (Object) c.getLong(i));
                        rows.put(r);
                    }
                }
                if (rows.length() == 0) continue;
                JSONObject o = new JSONObject();
                o.put("cols", new JSONArray(cols));
                o.put("rows", rows);
                if (!first) w.write(",");
                w.write(JSONObject.quote(t) + ":" + o.toString());
                first = false;
                total += rows.length();
            }
            w.write("}}");
        } finally {
            d.close();
        }
        return total;
    }
}
