package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/* Read-only home-screen widget: four health numbers from the ring, each with the day it is from.
   It never syncs or measures anything itself. The app hands over the numbers in widget.json
   ("health": {cells: [{v, l}], asof}) after every change; tapping opens Lumen. */
public final class HealthWidget extends AppWidgetProvider {
    private static final int[] CELL = { R.id.h_c1, R.id.h_c2, R.id.h_c3, R.id.h_c4 };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); Phone.nextDay(c); }

    // Resized, or told that the launcher draws the glass.
    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { m.updateAppWidget(id, render(c, Words.Spot.of(m, id))); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HealthWidget.class));
        if (ids != null) for (int id : ids) m.updateAppWidget(id, render(c, Words.Spot.of(m, id)));
    }

    /* "46 ms", "7h 32m": the number stays big and the unit letters are set smaller, as on the app's own screens. */
    static CharSequence units(String s) {
        SpannableString out = new SpannableString(s);
        for (int i = 0, n = s.length(); i < n; i++) {
            if (!Character.isLetter(s.charAt(i))) continue;
            int j = i;
            while (j < n && Character.isLetter(s.charAt(j))) j++;
            out.setSpan(new RelativeSizeSpan(0.62f), i, j, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            i = j;
        }
        return out;
    }

    static RemoteViews render(Context c, Words.Spot at) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_health);
        Words.card(v, R.id.h_root, at);
        v.setOnClickPendingIntent(R.id.h_root, PendingIntent.getActivity(c, 6, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        JSONObject h = Phone.readJson(c, "widget.json").optJSONObject("health");
        JSONArray cells = h == null ? null : h.optJSONArray("cells");
        // The numbers come first: the date goes when there is no room for it, then the title.
        int high = at.h > 0 ? at.h : 200;
        Words.put(c, v, R.id.h_title, at.inner(), false, Words.title(c, high < 122 ? "" : c.getString(R.string.health_title)).atLeast(8));
        for (int i = 0; i < 4; i++) {
            JSONObject x = cells == null ? null : cells.optJSONObject(i);
            Words.put(c, v, CELL[i], at.inner() / 2f - 6, false, Words.num(c, x == null ? "–" : units(x.optString("v", "–")), high < 160 ? 20 : 26).atLeast(14), Words.sub(c, x == null ? "" : x.optString("l", "")).atLeast(9));
        }
        // The numbers are dated, so they stay after the day rolls over, but "Last night" no longer is.
        String asof = h == null ? "Open Lumen to fill this in" : Phone.isOldDay(c, h.optString("day", "")) && h.has("later") ? h.optString("later") : h.optString("asof", "");
        Words.put(c, v, R.id.h_asof, at.inner(), false, Words.sub(c, high >= 160 || cells == null || cells.length() == 0 ? asof : "").atLeast(9));
        return v;
    }
}
