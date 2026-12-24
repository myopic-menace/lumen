package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/* Today's scores (0.51): readiness, sleep and movement, each with a word, read-only. The app hands them over in
   widget.json ("scores": {cells: [{v, l, w}], asof}) after every change; tapping opens Lumen. */
public final class ScoresWidget extends AppWidgetProvider {
    private static final int[] CELL = { R.id.s_c1, R.id.s_c2, R.id.s_c3 };
    private static final String[] NAMES = { "Readiness", "Sleep", "Movement" };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); Phone.nextDay(c); }

    // Resized, or told that the launcher draws the glass.
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, ScoresWidget.class));
        if (ids != null) for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id)));
    }

    static RemoteViews render(Context c, Words.Spot at) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_scores);
        Words.card(v, R.id.s_root, at);
        v.setOnClickPendingIntent(R.id.s_root, PendingIntent.getActivity(c, 11, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        // One row tall there is room for the three lines and no more; taller, the numbers grow and the sync time shows.
        int h = at.h > 0 ? at.h : 96, top = Words.px(c, h < 92 ? 14 : 20);
        v.setViewPadding(R.id.s_root, Words.px(c, 16), top, Words.px(c, 16), top);
        float size = h < 114 ? 24 : h < 140 ? 28 : 34, wide = (at.inner() + 8) / 3f - 9;
        JSONObject s = Phone.readJson(c, "widget.json").optJSONObject("scores");
        // Drawn again while Lumen is closed: after the day rolls over, yesterday's scores are not today's.
        boolean old = s != null && Phone.isOldDay(c, s.optString("day", ""));
        JSONArray cells = s == null || old ? null : s.optJSONArray("cells");
        String asof = s == null ? "Open Lumen to fill this in" : old ? "Open Lumen for today's scores" : s.optString("asof", "");
        Words.Line[] name = new Words.Line[3], word = new Words.Line[3];
        boolean words = false;
        for (int i = 0; i < 3; i++) {
            JSONObject x = cells == null ? null : cells.optJSONObject(i);
            name[i] = Words.caps(Words.title(c, x == null ? NAMES[i] : x.optString("l", NAMES[i])), .1f).atLeast(7);
            word[i] = Words.sub(c, x == null ? "" : x.optString("w", "")).atLeast(8);
            words |= word[i].text.length() > 0;
        }
        Words.match(c, wide, name);
        Words.match(c, wide, word);
        for (int i = 0; i < 3; i++) {
            JSONObject x = cells == null ? null : cells.optJSONObject(i);
            // A score with no word under it keeps the empty line, so the three numbers stay level.
            Words.put(c, v, CELL[i], wide, true, Words.num(c, x == null ? "–" : x.optString("v", "–"), size), name[i],
                words && word[i].text.length() == 0 ? word[i].blank() : word[i]);
        }
        // With no scores the line says what to do, and there is room for it because the words under them are missing.
        Words.put(c, v, R.id.s_asof, at.inner(), true, Words.sub(c, h >= 114 || cells == null || cells.length() == 0 ? asof : "").atLeast(9));
        return v;
    }
}
