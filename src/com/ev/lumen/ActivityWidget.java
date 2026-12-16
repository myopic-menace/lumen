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

/* Activity (0.51): the movement score, then up to three rows (steps, active calories, cardio this week) with a bar
   toward each target. Read-only; the app hands it over in widget.json ("activity": {score, word, rows: [{l, v, p}],
   asof}). On a rest day the steps and calories rows are left out. Tapping opens Lumen. */
public final class ActivityWidget extends AppWidgetProvider {
    private static final int[] LAB = { R.id.a_l1, R.id.a_l2, R.id.a_l3 };
    private static final int[] VAL = { R.id.a_v1, R.id.a_v2, R.id.a_v3 };
    private static final int[] BAR = { R.id.a_p1, R.id.a_p2, R.id.a_p3 };
    private static final int[] ROW = { R.id.a_r1, R.id.a_r2, R.id.a_r3 };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c)); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ActivityWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = render(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews render(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_activity);
        v.setOnClickPendingIntent(R.id.a_root, PendingIntent.getActivity(c, 12, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        JSONObject a = Phone.readJson(c, "widget.json").optJSONObject("activity");
        // Drawn again while Lumen is closed: after the day rolls over, yesterday's steps are not today's.
        boolean old = a != null && Phone.isOldDay(c, a.optString("day", ""));
        if (old) a = null;
        v.setTextViewText(R.id.a_score, a == null ? "–" : a.optString("score", "–"));
        v.setTextViewText(R.id.a_word, a == null ? "Movement" : a.optString("word", "Movement"));
        JSONArray rows = a == null ? null : a.optJSONArray("rows");
        int n = rows == null ? 0 : rows.length();
        for (int i = 0; i < 3; i++) {
            JSONObject x = i < n ? rows.optJSONObject(i) : null;
            v.setViewVisibility(ROW[i], x == null ? View.GONE : View.VISIBLE);
            if (x == null) continue;
            v.setTextViewText(LAB[i], x.optString("l", ""));
            v.setTextViewText(VAL[i], x.optString("v", ""));
            v.setProgressBar(BAR[i], 100, Math.max(0, Math.min(100, x.optInt("p", 0))), false);
        }
        String asof = old ? "Open Lumen for today's numbers" : a == null ? "Open Lumen to fill this in" : a.optString("asof", "");
        v.setTextViewText(R.id.a_asof, asof);
        v.setViewVisibility(R.id.a_asof, asof.isEmpty() ? View.GONE : View.VISIBLE);
        return v;
    }
}
