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

/* Today's scores (0.51): readiness, sleep and movement, each with a word, read-only. The app hands them over in
   widget.json ("scores": {cells: [{v, l, w}], asof}) after every change; tapping opens Lumen. */
public final class ScoresWidget extends AppWidgetProvider {
    private static final int[] VAL = { R.id.s_v1, R.id.s_v2, R.id.s_v3 };
    private static final int[] LAB = { R.id.s_l1, R.id.s_l2, R.id.s_l3 };
    private static final int[] WORD = { R.id.s_w1, R.id.s_w2, R.id.s_w3 };
    private static final String[] NAMES = { "Readiness", "Sleep", "Movement" };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c)); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ScoresWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = render(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews render(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_scores);
        v.setOnClickPendingIntent(R.id.s_root, PendingIntent.getActivity(c, 11, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        JSONObject h = Phone.readJson(c, "widget.json").optJSONObject("scores");
        // Drawn again while Lumen is closed: after the day rolls over, yesterday's scores are not today's.
        boolean old = h != null && Phone.isOldDay(c, h.optString("day", ""));
        JSONArray cells = h == null || old ? null : h.optJSONArray("cells");
        for (int i = 0; i < 3; i++) {
            JSONObject x = cells == null ? null : cells.optJSONObject(i);
            v.setTextViewText(VAL[i], x == null ? "–" : x.optString("v", "–"));
            v.setTextViewText(LAB[i], x == null ? NAMES[i] : x.optString("l", NAMES[i]));
            String w = x == null ? "" : x.optString("w", "");
            v.setTextViewText(WORD[i], w);
            v.setViewVisibility(WORD[i], w.isEmpty() ? View.GONE : View.VISIBLE);
        }
        String asof = h == null ? "Open Lumen to fill this in" : old ? "Open Lumen for today's scores" : h.optString("asof", "");
        v.setTextViewText(R.id.s_asof, asof);
        v.setViewVisibility(R.id.s_asof, asof.isEmpty() ? View.GONE : View.VISIBLE);
        return v;
    }
}
