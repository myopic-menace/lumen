package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/* Read-only home-screen widget: four health numbers from the ring, each with the day it is from.
   It never syncs or measures anything itself. The app hands over the numbers in widget.json
   ("health": {cells: [{v, l}], asof}) after every change; tapping opens Lumen. */
public final class HealthWidget extends AppWidgetProvider {
    private static final int[] VAL = { R.id.h_v1, R.id.h_v2, R.id.h_v3, R.id.h_v4 };
    private static final int[] LAB = { R.id.h_l1, R.id.h_l2, R.id.h_l3, R.id.h_l4 };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { for (int id : ids) m.updateAppWidget(id, render(c)); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HealthWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = render(c);
        for (int id : ids) m.updateAppWidget(id, v);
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

    static RemoteViews render(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_health);
        v.setOnClickPendingIntent(R.id.h_root, PendingIntent.getActivity(c, 6, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        JSONObject h = Phone.readJson(c, "widget.json").optJSONObject("health");
        JSONArray cells = h == null ? null : h.optJSONArray("cells");
        for (int i = 0; i < 4; i++) {
            JSONObject x = cells == null ? null : cells.optJSONObject(i);
            v.setTextViewText(VAL[i], x == null ? "–" : units(x.optString("v", "–")));
            v.setTextViewText(LAB[i], x == null ? "" : x.optString("l", ""));
        }
        // The numbers are dated, so they stay after the day rolls over, but "Last night" no longer is.
        String asof = h == null ? "Open Lumen to fill this in" : Phone.isOldDay(c, h.optString("day", "")) && h.has("later") ? h.optString("later") : h.optString("asof", "");
        v.setTextViewText(R.id.h_asof, asof);
        v.setViewVisibility(R.id.h_asof, asof.isEmpty() ? View.GONE : View.VISIBLE);
        return v;
    }
}
