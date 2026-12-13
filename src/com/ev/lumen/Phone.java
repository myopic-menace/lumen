package com.ev.lumen;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/* What Lumen does while the app is closed: reminders (notifications at set times) and taps
   on the home-screen widget or a notification's Done button.

   The app works everything out (in JS) and hands over plain lists: reminders.json (upcoming
   notifications) and widget.json (what the widget shows, per day). Taps made while the app is
   closed go into actions.json; the app applies them with its own logic the next time it opens.
   So the habit and to-do rules live in one place. */
public final class Phone extends BroadcastReceiver {
    static final String CHANNEL = "reminders";
    static final String ACT_ALARM = "com.ev.lumen.ALARM";
    static final String ACT_DONE = "com.ev.lumen.DONE";
    static final String ACT_TAP = "com.ev.lumen.WIDGET_TAP";

    static File file(Context c, String n) { return new File(c.getFilesDir(), n); }

    static synchronized JSONObject readJson(Context c, String n) {
        try { String t = App.readFile(file(c, n)); return t == null ? new JSONObject() : new JSONObject(t); } catch (Exception e) { return new JSONObject(); }
    }
    static synchronized void writeJson(Context c, String n, JSONObject o) throws IOException {
        File tmp = file(c, n + ".tmp");
        try (Writer w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) { w.write(o.toString()); }
        if (!tmp.renameTo(file(c, n))) throw new IOException("Could not save " + n);
    }

    /* ---------- from the app ---------- */
    static void setReminders(Context c, JSONArray items) throws Exception {
        JSONObject o = readJson(c, "reminders.json");
        o.put("items", items);
        writeJson(c, "reminders.json", o);
        schedule(c);
    }
    static void setWidget(Context c, JSONObject data) throws Exception {
        writeJson(c, "widget.json", data);
        Widget.updateAll(c);
    }
    /* Taps made while the app was closed; handing them over empties the queue. */
    static synchronized JSONArray takeActions(Context c) {
        JSONObject o = readJson(c, "actions.json");
        JSONArray a = o.optJSONArray("items");
        if (a == null || a.length() == 0) return new JSONArray(); // nothing queued: no need to rewrite the file on every save
        try { writeJson(c, "actions.json", new JSONObject().put("items", new JSONArray())); } catch (Exception ignored) { }
        return a;
    }
    static synchronized void queue(Context c, JSONObject action) throws Exception {
        JSONObject o = readJson(c, "actions.json");
        JSONArray a = o.optJSONArray("items");
        if (a == null) a = new JSONArray();
        action.put("ts", System.currentTimeMillis());
        a.put(action);
        o.put("items", a);
        writeJson(c, "actions.json", o);
    }

    /* ---------- the day, as the app counts it (starts at dayStart minutes after midnight) ---------- */
    static String today(Context c) {
        int ds = readJson(c, "widget.json").optInt("dayStart", 180);
        Calendar k = Calendar.getInstance();
        k.add(Calendar.MINUTE, -ds);
        return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1, k.get(Calendar.DAY_OF_MONTH));
    }

    /* Is this habit or to-do already done for that day, as far as the widget knows? */
    static boolean doneInWidget(Context c, String kind, String id, String day) {
        JSONObject d = readJson(c, "widget.json").optJSONObject("days");
        JSONObject x = d == null ? null : d.optJSONObject(day);
        JSONArray l = x == null ? null : x.optJSONArray(kind.equals("h") ? "habits" : "todos");
        if (l == null) return false;
        for (int i = 0; i < l.length(); i++) { JSONObject r = l.optJSONObject(i); if (r != null && id.equals(r.optString("id"))) return r.optBoolean("done"); }
        return false;
    }

    /* ---------- reminders ---------- */
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 1, new Intent(c, Phone.class).setAction(ACT_ALARM), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(pi);
        JSONArray l = readJson(c, "reminders.json").optJSONArray("items");
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE;
        for (int i = 0; l != null && i < l.length(); i++) { long at = l.optJSONObject(i).optLong("at"); if (at > now && at < next) next = at; }
        if (next == Long.MAX_VALUE) return;
        try {
            if (am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi); }
    }

    private static void fire(Context c) throws Exception {
        JSONObject o = readJson(c, "reminders.json");
        JSONArray l = o.optJSONArray("items"), keep = new JSONArray();
        long now = System.currentTimeMillis();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject r = l.getJSONObject(i);
            if (r.optLong("at") > now + 30000) { keep.put(r); continue; }
            if (now - r.optLong("at") > 6 * 3600000L) continue; // long missed (phone off): drop quietly
            String key = r.optString("key"); // h:<id>:<day>:<min> or t:<id>:<due>
            String[] p = key.split(":");
            boolean item = p.length >= 3 && ("h".equals(p[0]) || "t".equals(p[0]));
            if (item && doneInWidget(c, p[0], p[1], p[2])) continue;
            int nid = key.hashCode();
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            String act = r.optString("act", ""); // a step Lumen opens at, from its own whitelist (the wind-down nudge opens breathing)
            if (act.matches("[a-z]{2,20}")) open.putExtra("lumenAct", act).putExtra("lumenId", "");
            Notification.Builder b = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mono)
                .setContentTitle(r.optString("title"))
                .setContentText(r.optString("text"))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            if (item) {
                Intent done = new Intent(c, Phone.class).setAction(ACT_DONE).putExtra("kind", p[0]).putExtra("id", p[1]).putExtra("day", p[2]).putExtra("nid", nid);
                b.addAction(new Notification.Action.Builder(null, "Done", PendingIntent.getBroadcast(c, nid, done, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
            }
            try { nm.notify(nid, b.build()); } catch (SecurityException e) { App.logError(c, "notify: " + e.getMessage()); }
        }
        o.put("items", keep);
        writeJson(c, "reminders.json", o);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction() == null ? "" : i.getAction();
        try {
            if (ACT_ALARM.equals(a)) fire(c);
            else if (ACT_DONE.equals(a)) {
                String kind = i.getStringExtra("kind"), id = i.getStringExtra("id"), day = i.getStringExtra("day");
                if (("h".equals(kind) || "t".equals(kind)) && id != null && !id.isEmpty() && day != null) {
                    String targetDay = "h".equals(kind) ? day : today(c);
                    if (!doneInWidget(c, kind, id, targetDay)) {
                        queue(c, new JSONObject().put("type", "h".equals(kind) ? "habitTap" : "todoFinish").put("id", id).put("day", targetDay));
                        Widget.markDone(c, kind, id, targetDay);
                    }
                }
                c.getSystemService(NotificationManager.class).cancel(i.getIntExtra("nid", 0));
            } else if (ACT_TAP.equals(a)) Widget.tap(c, i);
            // BOOT_COMPLETED, MY_PACKAGE_REPLACED, TIME_SET, TIMEZONE_CHANGED: alarms need setting again
        } catch (Exception e) { App.logError(c, "phone " + a + ": " + e); }
        schedule(c);
        if (!ACT_TAP.equals(a)) Widget.updateAll(c);
    }

}
