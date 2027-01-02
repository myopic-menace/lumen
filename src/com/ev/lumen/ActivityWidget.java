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

/* Activity (0.51): the movement score, then up to three rows (steps, active calories, cardio this week) with a bar
   toward each target. Read-only; the app hands it over in widget.json ("activity": {score, word, rows: [{l, v, p}],
   asof}). On a rest day the steps and calories rows are left out. Tapping opens Lumen. */
public final class ActivityWidget extends AppWidgetProvider {
    private static final int[] LAB = { R.id.a_l1, R.id.a_l2, R.id.a_l3 };
    private static final int[] VAL = { R.id.a_v1, R.id.a_v2, R.id.a_v3 };
    private static final int[] BAR = { R.id.a_p1, R.id.a_p2, R.id.a_p3 };
    private static final int[] ROW = { R.id.a_r1, R.id.a_r2, R.id.a_r3 };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); Phone.nextDay(c); }

    // Resized, or told that the launcher draws the glass.
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); }

    static boolean any(Context c) {
        int[] ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, ActivityWidget.class));
        return ids != null && ids.length > 0;
    }
    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ActivityWidget.class));
        if (ids != null) for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id)));
    }

    static RemoteViews render(Context c, Words.Spot at) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_activity);
        Words.card(v, R.id.a_root, at);
        v.setOnClickPendingIntent(R.id.a_root, PendingIntent.getActivity(c, 12, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        JSONObject a = Phone.readJson(c, "widget.json").optJSONObject("activity");
        // Drawn again while Lumen is closed: after the day rolls over, yesterday's steps are not today's.
        boolean old = a != null && Phone.isOldDay(c, a.optString("day", ""));
        if (old) a = null;
        int inner = at.inner(), high = (at.h > 0 ? at.h : 200) - 40;
        Bitmap n = Words.put(c, v, R.id.a_score, inner / 2f, false, Words.num(c, a == null ? "–" : a.optString("score", "–"), high < 120 ? 28 : 34));
        // "Movement · Good": the title, and the word under it.
        String word = a == null ? "Movement" : a.optString("word", "Movement");
        int dot = word.indexOf(" · ");
        Words.put(c, v, R.id.a_word, inner - 12 - (n == null ? 0 : Words.dp(c, n.getWidth())), false,
            Words.title(c, dot < 0 ? word : word.substring(0, dot)).atLeast(8), Words.sub(c, dot < 0 ? "" : word.substring(dot + 3)).gap(1));
        JSONArray rows = a == null ? null : a.optJSONArray("rows");
        // The top takes 31 dp and a row 26. The sync time shows only when every row still has its room.
        int all = rows == null ? 0 : Math.min(3, rows.length()), fit = Math.max(1, Math.min(all, (high - 31) / 26));
        for (int i = 0; i < 3; i++) {
            JSONObject x = i < Math.min(all, fit) ? rows.optJSONObject(i) : null;
            v.setViewVisibility(ROW[i], x == null ? View.GONE : View.VISIBLE);
            if (x == null) continue;
            Bitmap l = Words.put(c, v, LAB[i], inner * .5f, false, Words.label(c, x.optString("l", ""), R.color.w_text));
            Words.put(c, v, VAL[i], inner - 8 - (l == null ? 0 : Words.dp(c, l.getWidth())), false, Words.sub(c, x.optString("v", "")).atLeast(9));
            v.setProgressBar(BAR[i], 100, Math.max(0, Math.min(100, x.optInt("p", 0))), false);
        }
        String asof = old ? "Open Lumen for today's numbers" : a == null ? "Open Lumen to fill this in" : a.optString("asof", "");
        Words.put(c, v, R.id.a_asof, inner, false, Words.sub(c, all == 0 || high >= 31 + all * 26 + 20 ? asof : "").atLeast(9));
        return v;
    }
}
