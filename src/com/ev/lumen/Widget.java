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

import org.json.JSONObject;

/* Home-screen widget: the one next step, and one tap for a glass of water, shown at once and handed to the app the
   next time it opens (see Phone). Reads widget.json, which the app writes after every change. */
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
        JSONObject all = Phone.readJson(c, "widget.json");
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
        Words.put(c, v, R.id.empty, inner, false, Words.sub(c, hasNext ? "" : day.equals(all.optString("day")) ? "All clear for today" : "Open Lumen to fill this in"));
        return v;
    }

    /* The one next step, as the app worked it out at its last change. Tapping it opens
       Lumen at that step (a quiz, a check-in, a one-tap food). */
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
        Intent o = new Intent(c, MainActivity.class).putExtra("lumenAct", act).putExtra("lumenId", id)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 4, o, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        v.setOnClickPendingIntent(R.id.next_box, pi);
        v.setOnClickPendingIntent(R.id.next_btn, pi);
        return true;
    }

    /* "36 oz · +12 oz", or "1.1 L · +350 ml" when Lumen is set to metric. Narrow, the total goes without its unit or not at all. */
    static String waterLabel(double totalMl, int ml, boolean us, boolean narrow) {
        if (us) return (totalMl > 0 ? Math.round(totalMl / 29.5735) + (narrow ? " · " : " oz · ") : "") + "+" + Math.round(ml / 29.5735) + " oz";
        return (totalMl > 0 && !narrow ? fmt(Math.round(totalMl / 100.0) / 10.0) + " L · " : "") + "+" + ml + " ml";
    }
    static String fmt(double d) { return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(Math.round(d * 10) / 10.0); }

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
}
