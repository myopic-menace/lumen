package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/* Home-screen widget: the one next step, then today's habits and to-dos. Tap a row to tick it; the tap is shown at once
   and handed to the app the next time it opens (see Phone). Reads widget.json, which the app
   writes after every change with rows for today and tomorrow, so the day can roll over while the
   app stays closed. */
public final class Widget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); Phone.nextDay(c); }

    // Resized (the top line is worded for the room it has), or told that the launcher draws the glass.
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids != null) for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id)));
        HealthWidget.updateAll(c);
        ScoresWidget.updateAll(c);
        ActivityWidget.updateAll(c);
        Phone.nextDay(c);
    }

    /* Is any of the four widgets on the home screen? */
    static boolean any(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (Class<?> w : new Class<?>[] { Widget.class, ScoresWidget.class, HealthWidget.class, ActivityWidget.class }) {
            int[] ids = m.getAppWidgetIds(new ComponentName(c, w));
            if (ids != null && ids.length > 0) return true;
        }
        return false;
    }

    static RemoteViews render(Context c, Words.Spot at) {
        // With under 230 dp of room the full title and the water button don't both fit, and the title was cut to "LUM...".
        int inner = at.inner();
        boolean narrow = inner < 230;
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        Words.card(v, R.id.w_root, at);
        v.setOnClickPendingIntent(R.id.title, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        String day = Phone.today(c);
        JSONObject all = Phone.readJson(c, "widget.json"), days = all.optJSONObject("days"), x = days == null ? null : days.optJSONObject(day);
        RemoteViews.RemoteCollectionItems.Builder b = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2);
        int n = 0;
        // Android refuses a widget whose pictures add up to more than one and a half screens; this keeps well under that.
        int[] room = { 8 << 20 };
        if (x != null) {
            n += section(c, b, inner, room, "Habits", x.optJSONArray("habits"), "h", day);
            n += section(c, b, inner, room, "To-do", x.optJSONArray("todos"), "t", day);
        }
        v.setRemoteAdapter(R.id.list, b.build());
        Intent tap = new Intent(c, Phone.class).setAction(Phone.ACT_TAP);
        v.setPendingIntentTemplate(R.id.list, PendingIntent.getBroadcast(c, 2, tap, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        boolean hasNext = next(c, v, inner, all.optJSONObject("next"), day);
        // Water: one tap adds the usual glass. Shown once the app has handed over an amount.
        JSONObject w = all.optJSONObject("water");
        boolean water = w != null && w.optInt("ml") > 0;
        float left = inner;
        if (water) {
            double tot = day.equals(w.optString("day")) ? w.optDouble("total", 0) : 0;
            Bitmap b2 = Words.put(c, v, R.id.water_btn, inner * .6f, false, Words.label(c, waterLabel(inner < 170 ? 0 : tot, w.optInt("ml"), w.optBoolean("us"), narrow), R.color.w_teal));
            v.setContentDescription(R.id.water_btn, "Log a glass of water");
            left -= Words.dp(c, b2.getWidth()) + 28 + 8;
            v.setOnClickPendingIntent(R.id.water_btn, PendingIntent.getBroadcast(c, 5, new Intent(c, Phone.class).setAction(Phone.ACT_WATER), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        } else v.setViewVisibility(R.id.water_btn, View.GONE);
        Words.put(c, v, R.id.title, left, false, Words.title(c, narrow ? "Today" : c.getString(R.string.widget_title)).atLeast(8));
        v.setViewPadding(R.id.title, 0, 0, 0, Words.px(c, water ? 0 : 6));
        // The water button's tap area is taller than what is drawn, so the card's 20 dp are counted from the drawn button.
        v.setViewPadding(R.id.w_root, Words.px(c, 20), Words.px(c, water ? 13 : 20), Words.px(c, 20), Words.px(c, 20));
        Words.put(c, v, R.id.empty, inner, false, Words.sub(c, n > 0 || hasNext ? "" : x == null ? "Open Lumen to fill this in" : "All clear for today"));
        return v;
    }

    /* The one next step, as the app worked it out at its last change. A habit or to-do is done right
       here, like a row tap; anything else (a quiz, a check-in, a one-tap food) opens Lumen at that step. */
    private static boolean next(Context c, RemoteViews v, int inner, JSONObject nx, String day) {
        if (nx == null || !day.equals(nx.optString("day")) || nx.optString("text").isEmpty()) { v.setViewVisibility(R.id.next_box, View.GONE); return false; }
        v.setViewVisibility(R.id.next_box, View.VISIBLE);
        // Very narrow, the button's word moves under the step: the whole box does the same as the button.
        String btn = nx.optString("btn", "Go");
        boolean tight = inner < 170;
        Bitmap go = Words.put(c, v, R.id.next_btn, inner * .45f, false, Words.caps(new Words.Line((tight ? "" : btn).toUpperCase(java.util.Locale.getDefault()), R.font.jost_semibold, 12.5f, c.getColor(R.color.w_ink)), .12f).atLeast(9));
        Words.put(c, v, R.id.next_text, inner - 22 - (go == null ? 0 : Words.dp(c, go.getWidth()) + 40), false,
            new Words.Line(nx.optString("text"), R.font.jost_medium, 14, c.getColor(R.color.w_text)).lines(2), (tight ? Words.label(c, btn, R.color.w_teal) : Words.sub(c, nx.optString("sub"))).gap(1));
        String act = nx.optString("act"), id = nx.optString("id");
        PendingIntent pi;
        if ("natodo".equals(act) || "nahabit".equals(act)) {
            Intent t = new Intent(c, Phone.class).setAction(Phone.ACT_TAP)
                .setData(new android.net.Uri.Builder().scheme("lumen").authority("widget").appendPath(day).appendPath(act).appendPath(id).build())
                .putExtra("kind", "natodo".equals(act) ? "t" : "h").putExtra("id", id).putExtra("day", day).putExtra("next", true);
            pi = PendingIntent.getBroadcast(c, 3, t, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        } else {
            Intent o = new Intent(c, MainActivity.class).putExtra("lumenAct", act).putExtra("lumenId", id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            pi = PendingIntent.getActivity(c, 4, o, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        }
        v.setOnClickPendingIntent(R.id.next_box, pi);
        v.setOnClickPendingIntent(R.id.next_btn, pi);
        return true;
    }

    private static int section(Context c, RemoteViews.RemoteCollectionItems.Builder b, int inner, int[] room, String label, JSONArray rows, String kind, String day) {
        if (rows == null || rows.length() == 0) return 0;
        int visible = 0;
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r != null && !r.optBoolean("blocked")) visible++;
        }
        if (visible == 0) return 0;
        RemoteViews head = new RemoteViews(c.getPackageName(), R.layout.widget_head);
        Words.put(c, head, R.id.head, inner, false, Words.title(c, label));
        b.addItem(("head" + kind).hashCode(), head);
        boolean first = true;
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null || r.optBoolean("blocked")) continue;
            if (room[0] <= 0) break;
            RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.widget_row);
            row.setViewVisibility(R.id.rule, first ? View.GONE : View.VISIBLE);
            first = false;
            // The mark is drawn: an open circle or a filled tick. A count ("5/20", "×2") stays text in the same spot.
            String mk = mark(r);
            boolean done = r.optBoolean("done"), tick = "✓".equals(mk), icon = tick || "○".equals(mk);
            row.setViewVisibility(R.id.mark_ic, icon ? View.VISIBLE : View.GONE);
            row.setViewVisibility(R.id.mark, View.GONE);
            if (icon) {
                row.setImageViewResource(R.id.mark_ic, tick ? R.drawable.widget_check : R.drawable.widget_ring);
                row.setContentDescription(R.id.mark_ic, tick ? "Done" : "Not done");
            } else {
                // Over the limit of a habit to keep down: rose, the "behind" status colour. Any other count is soft mint.
                Words.put(c, row, R.id.mark, 35, false, Words.label(c, mk, r.optBoolean("avoid") && !done ? R.color.w_heart : R.color.w_teal).atLeast(8));
            }
            // Done steps back, without fading.
            Bitmap words = Words.put(c, row, R.id.name, inner - 40, false, Words.name(c, r.optString("name"), done ? R.color.w_mute : R.color.w_text), Words.sub(c, r.optString("sub")));
            if (words != null) room[0] -= words.getByteCount();
            row.setOnClickFillInIntent(R.id.row, new Intent().putExtra("kind", kind).putExtra("id", r.optString("id")).putExtra("day", day)
                .putExtra("occurrence", r.optString("due", "")));
            b.addItem((kind + r.optString("id")).hashCode(), row);
        }
        return visible;
    }

    static String mark(JSONObject r) {
        if (r.optBoolean("done")) return "✓";
        double target = r.optDouble("target", 1), value = r.optDouble("value", 0);
        if (r.optBoolean("avoid")) return value > 0 ? "×" + (int) value : "○";
        if (value > 0 && target > 1) return fmt(value) + "/" + fmt(target);
        return "○";
    }
    /* "36 oz · +12 oz", or "1.1 L · +350 ml" when Lumen is set to metric. Narrow, the total goes without its unit or not at all. */
    static String waterLabel(double totalMl, int ml, boolean us, boolean narrow) {
        if (us) return (totalMl > 0 ? Math.round(totalMl / 29.5735) + (narrow ? " · " : " oz · ") : "") + "+" + Math.round(ml / 29.5735) + " oz";
        return (totalMl > 0 && !narrow ? fmt(Math.round(totalMl / 100.0) / 10.0) + " L · " : "") + "+" + ml + " ml";
    }
    static String fmt(double d) { return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(Math.round(d * 10) / 10.0); }

    // A Next action can outlive its card (multiple widgets, a delayed tap or a rollover).
    // Match the current snapshot, rather than interpreting a stale Done button as a row toggle.
    private static boolean matchesNext(JSONObject all, String kind, String id, String day) {
        JSONObject nx = all.optJSONObject("next");
        return nx != null && day.equals(nx.optString("day")) && id.equals(nx.optString("id"))
            && ("h".equals(kind) ? "nahabit" : "natodo").equals(nx.optString("act"));
    }

    private static void clearCompletedNext(JSONObject all, JSONObject row, String kind, String id, String day) {
        if (row.optBoolean("done") && matchesNext(all, kind, id, day)) all.remove("next");
    }

    /* A row was tapped: update what the widget shows and queue the tap for the app. */
    static void tap(Context c, Intent i) throws Exception {
        String kind = i.getStringExtra("kind"), id = i.getStringExtra("id"), day = i.getStringExtra("day");
        if (kind == null || id == null || id.isEmpty() || day == null || !("h".equals(kind) || "t".equals(kind))) return;
        if (!day.equals(Phone.today(c))) { updateAll(c); return; }
        JSONObject all = Phone.readJson(c, "widget.json");
        boolean fromNext = i.getBooleanExtra("next", false);
        if (fromNext && !matchesNext(all, kind, id, day)) { updateAll(c); return; }
        JSONObject r = find(all, kind, id, day);
        String occurrence = i.getStringExtra("occurrence");
        if (r != null && (r.optBoolean("blocked") || ("t".equals(kind) && occurrence != null &&
            !occurrence.equals(r.optString("due", ""))))) { updateAll(c); return; }
        // A Next tap is one-way. A completed checkbox must never be toggled back off by it.
        if (fromNext) {
            all.remove("next");
            if (r != null && r.optBoolean("done")) {
                Phone.writeJson(c, "widget.json", all);
                updateAll(c);
                return;
            }
        }
        if (r == null) {
            if (fromNext) {
                Phone.queue(c, new JSONObject().put("type", "h".equals(kind) ? "habitTap" : "todoFinish").put("id", id).put("day", day));
                Phone.writeJson(c, "widget.json", all);
                updateAll(c);
            }
            return;
        }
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
            JSONObject action = new JSONObject().put("type", done ? "todoUnfinish" : "todoFinish").put("id", id).put("day", day);
            if (r.has("due")) action.put("occurrence", r.optString("due"));
            Phone.queue(c, action);
            reconcileLater(all, r, id, day, !done);
        }
        clearCompletedNext(all, r, kind, id, day);
        Phone.writeJson(c, "widget.json", all);
        updateAll(c);
    }

    /* The water button: queue a glass for the app, and count it on the widget straight away. */
    static void water(Context c) throws Exception {
        JSONObject all = Phone.readJson(c, "widget.json"), w = all.optJSONObject("water");
        if (w == null || w.optInt("ml") <= 0) { updateAll(c); return; }
        String day = Phone.today(c);
        int ml = w.optInt("ml");
        Phone.queue(c, new JSONObject().put("type", "water").put("ml", ml).put("day", day));
        w.put("total", (day.equals(w.optString("day")) ? w.optDouble("total", 0) : 0) + ml);
        w.put("day", day);
        Phone.writeJson(c, "widget.json", all);
        updateAll(c);
    }

    static void markDone(Context c, String kind, String id, String day) throws Exception {
        JSONObject all = Phone.readJson(c, "widget.json"), r = find(all, kind, id, day);
        if (r == null) return;
        if ("h".equals(kind)) {
            double value = r.optDouble("value", 0) + ("check".equals(r.optString("kind", "check")) ? 1 : r.optDouble("step", 1));
            r.put("value", value);
            r.put("done", value >= r.optDouble("target", 1) - 1e-6);
        } else {
            r.put("done", true);
            reconcileLater(all, r, id, day, true);
        }
        clearCompletedNext(all, r, kind, id, day);
        Phone.writeJson(c, "widget.json", all);
    }

    // The cached following day was calculated before this completion. Hide old one-off or
    // distant occurrences; a daily repeat due tomorrow remains available as a new occurrence.
    private static void reconcileLater(JSONObject all, JSONObject row, String id, String day, boolean completed) throws Exception {
        JSONObject days = all.optJSONObject("days");
        if (days == null) return;
        java.util.Iterator<String> keys = days.keys();
        while (keys.hasNext()) {
            String later = keys.next();
            if (later.compareTo(day) <= 0) continue;
            JSONObject future = find(all, "t", id, later);
            if (future == null) continue;
            if (completed) {
                if (!future.has("previousDue")) {
                    future.put("previousDue", future.optString("due", ""));
                    future.put("previousSub", future.optString("sub", ""));
                }
                String next = row.optString("nextDue", "");
                future.put("blocked", next.isEmpty() || next.compareTo(later) > 0);
                if (!future.optBoolean("blocked")) {
                    future.put("due", next);
                    String time = future.optString("timeLabel");
                    future.put("sub", next.compareTo(later) < 0 ? (time.isEmpty() ? "late" : "late · " + time) : time);
                    future.put("done", false);
                }
            } else if (future.has("previousDue")) {
                future.put("due", future.optString("previousDue"));
                future.put("sub", future.optString("previousSub"));
                future.remove("previousDue"); future.remove("previousSub"); future.remove("blocked");
            }
        }
    }

    static boolean reminderMatches(Context c, String id, String day, String due) {
        JSONObject row = find(Phone.readJson(c, "widget.json"), "t", id, day);
        return row == null || (!row.optBoolean("blocked") && (!row.has("due") || due.equals(row.optString("due"))));
    }

    private static JSONObject find(JSONObject all, String kind, String id, String day) {
        JSONObject days = all.optJSONObject("days"), x = days == null ? null : days.optJSONObject(day);
        JSONArray l = x == null ? null : x.optJSONArray("h".equals(kind) ? "habits" : "todos");
        for (int i = 0; l != null && i < l.length(); i++) { JSONObject r = l.optJSONObject(i); if (r != null && id.equals(r.optString("id"))) return r; }
        return null;
    }
}
