package asleep.host;

import android.app.Activity;
import android.app.Instrumentation;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.os.Bundle;

/* Puts Lumen's widgets on this phone the way a home screen does: takes an id for each and binds it. */
public final class Host extends Instrumentation {
    @Override public void onCreate(Bundle b) { super.onCreate(b); start(); }
    @Override public void onStart() {
        Bundle out = new Bundle();
        AppWidgetHost h = new AppWidgetHost(getTargetContext(), 1);
        AppWidgetManager m = AppWidgetManager.getInstance(getTargetContext());
        int n = 0;
        for (String w : new String[]{ "Widget", "ScoresWidget" })
            if (m.bindAppWidgetIdIfAllowed(h.allocateAppWidgetId(), new ComponentName("com.ev.lumen", "com.ev.lumen." + w))) n++;
        out.putString("bound", String.valueOf(n));
        finish(Activity.RESULT_OK, out);
    }
}
