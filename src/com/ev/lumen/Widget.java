package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/* Home-screen widget: today's habits and to-dos. Tap a row to tick it; the tap is shown at once
   and handed to the app the next time it opens (see Phone). Reads widget.json, which the app
   writes after every change with rows for today and tomorrow, so the day can roll over while the
   app stays closed. */
public final class Widget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c)); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = render(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews render(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setOnClickPendingIntent(R.id.title, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        String day = Phone.today(c);
        JSONObject all = Phone.readJson(c, "widget.json"), days = all.optJSONObject("days"), x = days == null ? null : days.optJSONObject(day);
        RemoteViews.RemoteCollectionItems.Builder b = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2);
        int n = 0;
        if (x != null) {
            n += section(c, b, "Habits", x.optJSONArray("habits"), "h", day);
            n += section(c, b, "To-do", x.optJSONArray("todos"), "t", day);
        }
        v.setRemoteAdapter(R.id.list, b.build());
        Intent tap = new Intent(c, Phone.class).setAction(Phone.ACT_TAP);
        v.setPendingIntentTemplate(R.id.list, PendingIntent.getBroadcast(c, 2, tap, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        v.setTextViewText(R.id.empty, x == null ? "Open Lumen to fill this in" : "All clear for today");
        v.setViewVisibility(R.id.empty, n == 0 ? View.VISIBLE : View.GONE);
        return v;
    }

    private static int section(Context c, RemoteViews.RemoteCollectionItems.Builder b, String label, JSONArray rows, String kind, String day) {
        if (rows == null || rows.length() == 0) return 0;
        RemoteViews head = new RemoteViews(c.getPackageName(), R.layout.widget_head);
        head.setTextViewText(R.id.head, label);
        b.addItem(("head" + kind).hashCode(), head);
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null) continue;
            RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.widget_row);
            row.setTextViewText(R.id.mark, mark(r));
            row.setTextViewText(R.id.name, r.optString("name"));
            String sub = r.optString("sub");
            row.setTextViewText(R.id.sub, sub);
            row.setViewVisibility(R.id.sub, sub.isEmpty() ? View.GONE : View.VISIBLE);
            row.setOnClickFillInIntent(R.id.row, new Intent().putExtra("kind", kind).putExtra("id", r.optString("id")).putExtra("day", day));
            b.addItem((kind + r.optString("id")).hashCode(), row);
        }
        return rows.length();
    }

    static String mark(JSONObject r) {
        if (r.optBoolean("done")) return "✓";
        double target = r.optDouble("target", 1), value = r.optDouble("value", 0);
        if (r.optBoolean("avoid")) return value > 0 ? "×" + (int) value : "○";
        if (value > 0 && target > 1) return fmt(value) + "/" + fmt(target);
        return "○";
    }
    static String fmt(double d) { return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(Math.round(d * 10) / 10.0); }

    /* A row was tapped: update what the widget shows and queue the tap for the app. */
    static void tap(Context c, Intent i) throws Exception {
        String kind = i.getStringExtra("kind"), id = i.getStringExtra("id"), day = i.getStringExtra("day");
        if (kind == null || id == null || day == null) return;
        JSONObject all = Phone.readJson(c, "widget.json");
        JSONObject r = find(all, kind, id, day);
        if (r == null) return;
        if ("h".equals(kind)) {
            double v = r.optDouble("value", 0), target = r.optDouble("target", 1), step = r.optDouble("step", 1);
            boolean avoid = r.optBoolean("avoid"), check = "check".equals(r.optString("kind", "check"));
            double next = avoid ? v + 1 : check ? (v >= target ? 0 : v + 1) : v + step;
            r.put("value", next);
            r.put("done", avoid ? next <= r.optDouble("limit", 0) : next >= target - 1e-6);
            Phone.queue(c, new JSONObject().put("type", "habitTap").put("id", id).put("day", day));
        } else {
            boolean done = r.optBoolean("done");
            r.put("done", !done);
            Phone.queue(c, new JSONObject().put("type", done ? "todoUnfinish" : "todoFinish").put("id", id).put("day", day));
        }
        Phone.writeJson(c, "widget.json", all);
        updateAll(c);
    }

    static void markDone(Context c, String kind, String id, String day) throws Exception {
        JSONObject all = Phone.readJson(c, "widget.json"), r = find(all, kind, id, day);
        if (r == null) return;
        r.put("done", true);
        if ("h".equals(kind)) r.put("value", Math.max(r.optDouble("value", 0) + ("check".equals(r.optString("kind", "check")) ? 1 : r.optDouble("step", 1)), 0));
        Phone.writeJson(c, "widget.json", all);
    }

    private static JSONObject find(JSONObject all, String kind, String id, String day) {
        JSONObject days = all.optJSONObject("days"), x = days == null ? null : days.optJSONObject(day);
        JSONArray l = x == null ? null : x.optJSONArray("h".equals(kind) ? "habits" : "todos");
        for (int i = 0; l != null && i < l.length(); i++) { JSONObject r = l.optJSONObject(i); if (r != null && id.equals(r.optString("id"))) return r; }
        return null;
    }
}
