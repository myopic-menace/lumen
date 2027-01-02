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
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/* What Lumen does while the app is closed: reminders (notifications at set times) and taps
   on the home-screen widget or a notification's button.

   The app works everything out (in JS) and hands over plain lists: reminders.json (upcoming
   notifications) and widget.json (what the widgets show). Taps made while the app is
   closed go into actions.json; the app applies them with its own logic the next time it opens.
   So its rules live in one place. */
public final class Phone extends BroadcastReceiver {
    static final String CHANNEL = "reminders";
    static final String ACT_ALARM = "com.ev.lumen.ALARM";
    static final String ACT_DONE = "com.ev.lumen.DONE";
    static final String ACT_WATER = "com.ev.lumen.WATER";
    static final String ACT_DAY = "com.ev.lumen.NEW_DAY";

    static File file(Context c, String n) { return new File(c.getFilesDir(), n); }

    static synchronized JSONObject readJson(Context c, String n) {
        try { String t = App.readFile(file(c, n)); return t == null ? new JSONObject() : new JSONObject(t); } catch (Exception e) { return new JSONObject(); }
    }
    static synchronized void writeJson(Context c, String n, JSONObject o) throws IOException {
        File tmp = file(c, n + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(o.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!tmp.renameTo(file(c, n))) throw new IOException("Could not save " + n);
    }

    /* ---------- from the app ---------- */
    /* Both setters answer whether the list was taken. It is declined while a tap is still waiting for the app; the app
       then offers the same list again instead of assuming the phone has it. */
    static synchronized boolean setReminders(Context c, JSONArray items, int bundle) throws Exception {
        if (takeActions(c).length() != 0) return false;
        JSONObject o = readJson(c, "reminders.json");
        java.util.Map<String, Long> fired = firedOf(o);
        JSONArray fresh = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONObject r = items.optJSONObject(i);
            if (r != null && !Fired.shown(fired, r.optString("key"), r.optLong("at"))) fresh.put(r);
        }
        o.put("items", fresh);
        o.put("bundle", Math.max(0, Math.min(30, bundle)));
        o.put("zone", java.util.TimeZone.getDefault().getID());
        writeJson(c, "reminders.json", o);
        schedule(c);
        return true;
    }
    static synchronized boolean setWidget(Context c, JSONObject data) throws Exception {
        // A tap may arrive between the WebView's read and its replacement snapshot.
        if (takeActions(c).length() != 0) return false;
        writeJson(c, "widget.json", data);
        Widget.updateAll(c);
        return true;
    }
    private static JSONObject actionFile(Context c) throws Exception {
        File f = file(c, "actions.json");
        if (!f.exists()) return new JSONObject();
        // Unlike the disposable widget cache, never treat a queue that can't be read right now as empty.
        String raw = new String(App.readAll(new java.io.FileInputStream(f)), StandardCharsets.UTF_8);
        try {
            JSONObject o = new JSONObject(raw);
            if (!o.has("items") || o.optJSONArray("items") != null) return o;
        } catch (org.json.JSONException e) { /* damaged, below */ }
        // Damaged for good: kept beside it. Left in place it would turn down every new reminder and widget from then on.
        if (!f.renameTo(file(c, "actions-damaged.json"))) throw new IOException("Invalid action queue");
        App.logError(c, "phone: the list of taps was damaged and is set aside");
        return new JSONObject();
    }
    /* Reading never consumes actions. Acknowledge only IDs included in a confirmed state save. */
    static synchronized JSONArray takeActions(Context c) throws Exception {
        JSONObject o = actionFile(c);
        JSONArray a = o.optJSONArray("items");
        if (a == null) return new JSONArray();
        boolean changed = false;
        for (int i = 0; i < a.length(); i++) {
            JSONObject item = a.optJSONObject(i);
            if (item != null && item.optString("actionId").isEmpty()) {
                item.put("actionId", java.util.UUID.randomUUID().toString());
                changed = true;
            }
        }
        if (changed) writeJson(c, "actions.json", o);
        return a;
    }
    static synchronized void ackActions(Context c, JSONArray ids) throws Exception {
        java.util.HashSet<String> ack = new java.util.HashSet<>();
        for (int i = 0; i < ids.length(); i++) ack.add(ids.getString(i));
        JSONArray a = takeActions(c), keep = new JSONArray();
        for (int i = 0; i < a.length(); i++) {
            JSONObject item = a.optJSONObject(i);
            if (item == null || !ack.contains(item.optString("actionId"))) keep.put(a.get(i));
        }
        if (keep.length() != a.length()) writeJson(c, "actions.json", new JSONObject().put("items", keep));
    }
    static synchronized void queue(Context c, JSONObject action) throws Exception {
        JSONObject o = actionFile(c);
        JSONArray a = o.optJSONArray("items");
        if (a == null) a = new JSONArray();
        action.put("actionId", java.util.UUID.randomUUID().toString());
        action.put("ts", System.currentTimeMillis());
        a.put(action);
        o.put("items", a);
        writeJson(c, "actions.json", o);
    }

    /* ---------- the day, as the app counts it (starts at dayStart minutes after midnight) ---------- */
    static String today(Context c) {
        int ds = readJson(c, "widget.json").optInt("dayStart", 180);
        Calendar k = Calendar.getInstance();
        if (k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE) < ds) k.add(Calendar.DAY_OF_MONTH, -1);
        return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1, k.get(Calendar.DAY_OF_MONTH));
    }

    /* When Lumen's day next moves on. */
    private static long dayEnds(Context c) {
        int ds = readJson(c, "widget.json").optInt("dayStart", 180);
        Calendar k = Calendar.getInstance();
        k.set(Calendar.HOUR_OF_DAY, ds / 60); k.set(Calendar.MINUTE, ds % 60); k.set(Calendar.SECOND, 0); k.set(Calendar.MILLISECOND, 0);
        if (k.getTimeInMillis() <= System.currentTimeMillis()) k.add(Calendar.DAY_OF_MONTH, 1);
        return k.getTimeInMillis();
    }

    /* A widget's numbers were written for `day`, and Lumen's day has moved on since. No day (an older Lumen): not old. */
    static boolean isOldDay(Context c, String day) { return day != null && !day.isEmpty() && !day.equals(today(c)); }

    /* ---------- reminders ---------- */
    /* After a flight the reminders keep their clock times without Lumen being opened first. */
    private static void moveZone(Context c) throws Exception {
        JSONObject o = readJson(c, "reminders.json");
        JSONArray l = o.optJSONArray("items");
        java.util.TimeZone to = java.util.TimeZone.getDefault();
        String was = o.optString("zone");
        if (l == null || was.isEmpty() || was.equals(to.getID())) return;
        java.util.TimeZone from = java.util.TimeZone.getTimeZone(was);
        for (int i = 0; i < l.length(); i++) { JSONObject r = l.getJSONObject(i); r.put("at", Fired.moved(r.optLong("at"), from, to)); }
        o.put("zone", to.getID());
        writeJson(c, "reminders.json", o);
    }
    /* What the widgets show changes only when the app hands over new numbers, on a tap, and when Lumen's day moves on.
       The last one needs a clock. This one waits until the phone is awake anyway, where a widget that refreshes itself
       every half hour (updatePeriodMillis, until 0.133.6) woke the phone all day and night, once for each widget. */
    static void nextDay(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 6, new Intent(c, Phone.class).setAction(ACT_DAY), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (!Widget.any(c)) { am.cancel(pi); return; }
        am.setWindow(AlarmManager.RTC, dayEnds(c), 10 * 60000L, pi);
    }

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

    /* Takes a finished reminder down. The last one of a bundle takes the bundle's own "3 reminders" line with it, which
       Android otherwise leaves in the shade with nothing under it. */
    private static void cancelDone(NotificationManager nm, int nid) {
        String group = null;
        boolean others = false;
        try {
            android.service.notification.StatusBarNotification[] l = nm.getActiveNotifications();
            for (android.service.notification.StatusBarNotification s : l) if (s.getId() == nid) group = s.getNotification().getGroup();
            if (group != null) for (android.service.notification.StatusBarNotification s : l)
                if (s.getId() != nid && s.getId() != group.hashCode() && group.equals(s.getNotification().getGroup())) others = true;
        } catch (RuntimeException e) { group = null; } // the list can't be read: the reminder itself still goes
        nm.cancel(nid);
        if (group != null && !others) nm.cancel(group.hashCode());
    }

    static java.util.Map<String, Long> firedOf(JSONObject o) {
        java.util.Map<String, Long> m = new java.util.HashMap<>();
        JSONObject f = o.optJSONObject("fired");
        if (f != null) for (java.util.Iterator<String> it = f.keys(); it.hasNext(); ) { String k = it.next(); m.put(k, f.optLong(k)); }
        Fired.prune(m, System.currentTimeMillis());
        return m;
    }
    private static android.os.Bundle keyed(String key) { android.os.Bundle b = new android.os.Bundle(); b.putString(KEY, key); return b; }
    private static final String KEY = "lumen.key";
    /* The reminders in the shade now, by their keys: what gets logged in Lumen itself takes its own one down. */
    static JSONArray shown(Context c) {
        JSONArray l = new JSONArray();
        try {
            for (android.service.notification.StatusBarNotification s : c.getSystemService(NotificationManager.class).getActiveNotifications()) {
                String k = s.getNotification().extras.getString(KEY);
                if (k != null) l.put(k);
            }
        } catch (RuntimeException e) { App.logError(c, "reminders shown: " + e); }
        return l;
    }
    static void clear(Context c, JSONArray keys) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        for (int i = 0; i < keys.length(); i++) cancelDone(nm, keys.optString(i).hashCode());
    }
    /* How many reminders are still to come. */
    static int waiting(Context c) {
        JSONArray l = readJson(c, "reminders.json").optJSONArray("items");
        int n = 0;
        for (int i = 0; l != null && i < l.length(); i++) if (l.optJSONObject(i).optLong("at") > System.currentTimeMillis()) n++;
        return n;
    }
    private static boolean overdue(Context c) {
        JSONArray l = readJson(c, "reminders.json").optJSONArray("items");
        long now = System.currentTimeMillis();
        for (int i = 0; l != null && i < l.length(); i++) if (l.optJSONObject(i).optLong("at") <= now) return true;
        return false;
    }
    private static void fire(Context c) throws Exception {
        JSONObject o = readJson(c, "reminders.json");
        java.util.Map<String, Long> fired = firedOf(o);
        JSONArray l = o.optJSONArray("items"), keep = new JSONArray();
        long now = System.currentTimeMillis();
        // Bundling: reminders due within the next few minutes come now, together, as one group with one sound.
        long window = o.optInt("bundle", 5) * 60000L;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
        java.util.ArrayList<Notification.Builder> out = new java.util.ArrayList<>();
        java.util.ArrayList<Integer> ids = new java.util.ArrayList<>();
        java.util.ArrayList<String> titles = new java.util.ArrayList<>();
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject r = l.getJSONObject(i);
            if (r.optLong("at") > now + Math.max(30000L, window)) { keep.put(r); continue; }
            if (now - r.optLong("at") > 6 * 3600000L) continue; // long missed (phone off): drop quietly
            // A set food time is only asked about for two hours, here as in Lumen (foodday.js, WAIT).
            if (r.optString("key").startsWith("f:") && now - r.optLong("at") > 2 * 3600000L) continue;
            String key = r.optString("key"); // s:<id>:<day>:<slot>, f:<id>:<day>:<HHMM>, n:<id> and so on
            if (Fired.shown(fired, key, r.optLong("at"))) continue;
            if (!key.isEmpty()) fired.put(key, r.optLong("at"));
            String[] p = key.split(":");
            // Habits and to-dos left Lumen in 0.146: a reminder an older version set for one stays quiet.
            if ("h".equals(p[0]) || "t".equals(p[0])) continue;
            int nid = key.hashCode();
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            String act = r.optString("act", ""), arg = r.optString("arg", ""); // a step Lumen opens at, from its own whitelist (the wind-down nudge opens breathing)
            if (act.matches("[a-z]{2,20}")) open.putExtra("lumenAct", act).putExtra("lumenId", arg.matches("[A-Za-z0-9|_-]{0,80}") ? arg : "");
            Notification.Builder b = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mono)
                .addExtras(keyed(key))
                .setContentTitle(r.optString("title"))
                .setContentText(r.optString("text"))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            // A supplement dose (s:<id>:<day>:<slot>). Only supplements get a Taken button; a medication
            // reminder just opens Lumen, so a dose is never marked from the shade by mistake.
            if (p.length >= 4 && "s".equals(p[0]) && r.optBoolean("taken")) {
                Intent took = new Intent(c, Phone.class).setAction(ACT_DONE).putExtra("kind", "s").putExtra("id", p[1]).putExtra("day", p[2]).putExtra("slot", p[3]).putExtra("nid", nid);
                b.addAction(new Notification.Action.Builder(null, "Taken", PendingIntent.getBroadcast(c, nid, took, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
            }
            // A time of your own food routine (f:<routine id>:<day>:<HHMM>): Had it logs it, at that moment.
            if (p.length >= 4 && "f".equals(p[0]) && r.optBoolean("taken")) {
                b.setTimeoutAfter(120 * 60000L); // as long as Lumen itself keeps asking (foodday.js, WAIT)
                Intent had = new Intent(c, Phone.class).setAction(ACT_DONE).putExtra("kind", "f").putExtra("id", p[1]).putExtra("day", p[2]).putExtra("slot", p[3]).putExtra("nid", nid);
                b.addAction(new Notification.Action.Builder(null, "Had it", PendingIntent.getBroadcast(c, nid, had, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
            }
            out.add(b); ids.add(nid); titles.add(r.optString("title"));
        }
        String group = out.size() > 1 ? "lumen-" + (now / 60000L) : null;
        for (int i = 0; i < out.size(); i++) {
            Notification.Builder b = out.get(i);
            // In a bundle only the summary makes a sound; each reminder keeps its own Taken button inside it.
            if (group != null) b.setGroup(group).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY);
            try { nm.notify(ids.get(i), b.build()); } catch (SecurityException e) { App.logError(c, "notify: " + e.getMessage()); }
        }
        if (group != null) {
            Notification.InboxStyle inbox = new Notification.InboxStyle();
            for (String t : titles) inbox.addLine(t);
            String head = out.size() + " reminders";
            inbox.setBigContentTitle(head);
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            Notification.Builder sum = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mono)
                .setContentTitle(head)
                .setContentText(String.join(" · ", titles))
                .setStyle(inbox)
                .setGroup(group).setGroupSummary(true).setGroupAlertBehavior(Notification.GROUP_ALERT_SUMMARY)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, group.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            try { nm.notify(group.hashCode(), sum.build()); } catch (SecurityException e) { App.logError(c, "notify: " + e.getMessage()); }
        }
        o.put("items", keep);
        o.put("fired", new JSONObject(fired));
        writeJson(c, "reminders.json", o);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        synchronized (Phone.class) {
        String a = i.getAction() == null ? "" : i.getAction();
        try {
            if (ACT_ALARM.equals(a)) fire(c);
            else if (ACT_DONE.equals(a)) {
                String kind = i.getStringExtra("kind"), id = i.getStringExtra("id"), day = i.getStringExtra("day");
                if ("f".equals(kind) && id != null && !id.isEmpty() && day != null) {
                    String slot = i.getStringExtra("slot");
                    queue(c, new JSONObject().put("type", "foodTake").put("id", id).put("day", day).put("slot", slot == null ? "" : slot));
                }
                else if ("s".equals(kind) && id != null && !id.isEmpty() && day != null) {
                    String slot = i.getStringExtra("slot");
                    queue(c, new JSONObject().put("type", "suppTake").put("id", id).put("day", day).put("slot", slot == null ? "" : slot));
                }
                cancelDone(c.getSystemService(NotificationManager.class), i.getIntExtra("nid", 0));
            } else if (ACT_WATER.equals(a)) Widget.water(c);
            else if (Intent.ACTION_TIMEZONE_CHANGED.equals(a)) moveZone(c);
            // BOOT_COMPLETED, MY_PACKAGE_REPLACED, TIME_SET, TIMEZONE_CHANGED: alarms need setting again, and a reminder
            // that came due while the phone was off shows now instead of with the next one, hours later (0.130.1).
            if (!ACT_ALARM.equals(a) && !ACT_DONE.equals(a) && !ACT_WATER.equals(a) && !ACT_DAY.equals(a) && overdue(c)) fire(c);
        } catch (Exception e) { App.logError(c, "phone " + a + ": " + e); }
        schedule(c);
        Widget.updateAll(c);
        }
    }

}
