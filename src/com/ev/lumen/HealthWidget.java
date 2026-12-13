package com.ev.lumen;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import java.text.DateFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** Read-only home-screen snapshot. It never initiates Bluetooth sync or makes a network request. */
public final class HealthWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(ids, render(c));
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HealthWidget.class));
        if (ids.length != 0) m.updateAppWidget(ids, render(c));
    }

    private static RemoteViews render(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.health_widget);
        Intent open = new Intent(c, MainActivity.class).putExtra("lumenAct", "today");
        v.setOnClickPendingIntent(R.id.health_widget, PendingIntent.getActivity(c, 91, open, PendingIntent.FLAG_IMMUTABLE));
        JSONObject data = Phone.readJson(c, "widget.json").optJSONObject("health");
        if (data == null) return v;
        String day = showDate(data.optString("day"));
        if (day.isEmpty()) return v;
        v.setTextViewText(R.id.health_day, day);
        v.setTextViewText(R.id.health_note, data.optBoolean("partial") ? "Partial readiness estimate" : "Readiness estimated by Lumen");
        v.setTextViewText(R.id.health_readiness_value, value(data, "readiness", " / 100"));
        v.setTextViewText(R.id.health_sleep_value, value(data, "sleep", ""));
        v.setTextViewText(R.id.health_hrv_value, value(data, "hrv", " ms"));
        v.setTextViewText(R.id.health_heart_label, data.optBoolean("resting") ? "Resting heart rate" : "Mean overnight HR");
        v.setTextViewText(R.id.health_heart_value, value(data, "heart", " bpm"));
        return v;
    }

    private static String value(JSONObject data, String key, String unit) {
        return data.isNull(key) ? "—" : data.optString(key, "—") + unit;
    }

    // Always name the measurement's date. 'Today' could become false while the app is closed.
    private static String showDate(String raw) {
        if (!raw.matches("\\d{4}-\\d{2}-\\d{2}")) return "";
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        iso.setLenient(false);
        try {
            Date d = iso.parse(raw);
            return DateFormat.getDateInstance(DateFormat.MEDIUM).format(d);
        } catch (Exception e) { return ""; }
    }
}
