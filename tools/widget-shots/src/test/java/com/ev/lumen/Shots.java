package com.ev.lumen;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.RemoteViews;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

import java.io.File;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/* Run by tools/widget-shots/shots.sh. Draws the real widget code and layouts to PNGs (clear outside the widget), one
   per fixture, widget and size, and writes tree.txt (each view's id, text, size and whether it takes a tap) so two
   versions can be compared, and draws the add-widget picker previews (widget_preview_*). In a fixture, __TODAY__ stands for Lumen's current day. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36, application = android.app.Application.class, qualifiers = "w411dp-h891dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class Shots {
    static final String[][] SIZES = {
        { "today", "270x320", "360x330", "180x200", "360x440" },
        { "health", "270x200", "360x200", "180x130" },
        { "scores", "270x96", "360x96", "200x80" },
        { "activity", "270x200", "360x200", "180x150" },
    };

    @Test
    public void shoot() throws Exception {
        Context app = RuntimeEnvironment.getApplication();
        File out = new File(System.getProperty("shots.out")); out.mkdirs();
        File[] fx = new File(System.getProperty("shots.fixtures")).listFiles();
        java.util.Arrays.sort(fx);
        PrintWriter dump = new PrintWriter(new File(out, "tree.txt"), "UTF-8");
        for (File f : fx) {
            if (!f.getName().endsWith(".json")) continue;
            String name = f.getName().replace(".json", "");
            String raw = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
            // today() reads dayStart from the file, so write it once, ask, then write it with the day filled in
            Files.write(new File(app.getFilesDir(), "widget.json").toPath(), raw.getBytes(StandardCharsets.UTF_8));
            String today = Phone.today(app);
            String txt = raw.replace("__TODAY__", today);
            Files.write(new File(app.getFilesDir(), "widget.json").toPath(), txt.getBytes(StandardCharsets.UTF_8));
            for (String[] s : SIZES) {
                for (int i = 1; i < s.length; i++) {
                    RemoteViews rv = "today".equals(s[0]) ? Widget.render(app, Integer.parseInt(s[i].split("x")[0])) : "health".equals(s[0]) ? HealthWidget.render(app)
                        : "scores".equals(s[0]) ? ScoresWidget.render(app) : ActivityWidget.render(app);
                    // A launcher gets the views through a parcel, so send them through one here too.
                    android.os.Parcel pc = android.os.Parcel.obtain();
                    rv.writeToParcel(pc, 0); pc.setDataPosition(0);
                    rv = RemoteViews.CREATOR.createFromParcel(pc); pc.recycle();
                    int w = Integer.parseInt(s[i].split("x")[0]), h = Integer.parseInt(s[i].split("x")[1]);
                    View v = draw(app, rv, w, h, new File(out, name + "-" + s[0] + "-" + s[i] + ".png"));
                    if (i == 1) { dump.println("## " + name + " " + s[0]); tree(v, dump, ""); }
                }
            }
        }
        // The add-widget picker previews (previewLayout): no code and no widget.json, just the layout as it is.
        int[] prev = { R.layout.widget_preview_today, R.layout.widget_preview_health, R.layout.widget_preview_scores, R.layout.widget_preview_activity };
        for (int k = 0; k < SIZES.length; k++) {
            for (int i = 1; i < SIZES[k].length; i++) {
                RemoteViews rv = new RemoteViews(app.getPackageName(), prev[k]);
                int w = Integer.parseInt(SIZES[k][i].split("x")[0]), h = Integer.parseInt(SIZES[k][i].split("x")[1]);
                View v = draw(app, rv, w, h, new File(out, "preview-" + SIZES[k][0] + "-" + SIZES[k][i] + ".png"));
                if (i == 1) { dump.println("## preview " + SIZES[k][0]); tree(v, dump, ""); }
            }
        }
        dump.close();
    }

    static View draw(Context app, RemoteViews rv, int wdp, int hdp, File to) throws Exception {
        Context c = new ContextThemeWrapper(app, android.R.style.Theme_DeviceDefault);
        float d = c.getResources().getDisplayMetrics().density;
        FrameLayout parent = new FrameLayout(c);
        View v = rv.apply(c, parent);
        parent.addView(v);
        fillLists(c, rv, v);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        int w = Math.round(wdp * d), h = Math.round(hdp * d);
        parent.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        parent.layout(0, 0, w, h);
        Shadows.shadowOf(Looper.getMainLooper()).idle();
        parent.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        parent.layout(0, 0, w, h);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        parent.draw(new Canvas(b));
        try (FileOutputStream o = new FileOutputStream(to)) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
        return v;
    }

    /* A collection handed over with RemoteCollectionItems is bound by the launcher's process on a phone. Here the
       rows are applied straight from the same items, which draws the same views. */
    static void fillLists(final Context c, RemoteViews rv, View root) throws Exception {
        java.lang.reflect.Field fa = RemoteViews.class.getDeclaredField("mActions"); fa.setAccessible(true);
        java.util.List<?> acts = (java.util.List<?>) fa.get(rv);
        if (acts == null) return;
        for (Object a : acts) {
            if (!a.getClass().getSimpleName().contains("CollectionItemListAdapter")) continue;
            java.lang.reflect.Field fi = null;
            for (java.lang.reflect.Field f : a.getClass().getDeclaredFields()) if (f.getType() == RemoteViews.RemoteCollectionItems.class) fi = f;
            if (fi == null) { System.out.println("no items field on " + a.getClass()); continue; }
            fi.setAccessible(true);
            final RemoteViews.RemoteCollectionItems items = (RemoteViews.RemoteCollectionItems) fi.get(a);
            java.lang.reflect.Field fv = null;
            for (Class<?> k = a.getClass(); k != null && fv == null; k = k.getSuperclass()) try { fv = k.getDeclaredField("mViewId"); } catch (NoSuchFieldException e) { }
            fv.setAccessible(true);
            final android.widget.ListView list = root.findViewById(fv.getInt(a));
            if (items == null || list == null) continue;
            if (list.getAdapter() != null && list.getAdapter().getCount() > 0) continue;
            list.setAdapter(new android.widget.BaseAdapter() {
                public int getCount() { return items.getItemCount(); }
                public Object getItem(int i) { return i; }
                public long getItemId(int i) { return items.getItemId(i); }
                public int getViewTypeCount() { return Math.max(1, items.getViewTypeCount()); }
                public View getView(int i, View old, ViewGroup p) { return items.getItemView(i).apply(c, p); }
            });
        }
    }

    static void tree(View v, PrintWriter p, String in) {
        String id = "";
        try { if (v.getId() != View.NO_ID) id = v.getResources().getResourceEntryName(v.getId()); } catch (Exception e) { }
        String t = v instanceof TextView ? " \"" + ((TextView) v).getText() + "\"" : "";
        p.println(in + v.getClass().getSimpleName() + (id.isEmpty() ? "" : " #" + id) + t + (v.getVisibility() == View.VISIBLE ? "" : " hidden")
            + (v.hasOnClickListeners() ? " TAP" : "") + " [" + v.getWidth() + "x" + v.getHeight() + " at " + v.getLeft() + "," + v.getTop() + "]");
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) tree(((ViewGroup) v).getChildAt(i), p, in + "  ");
    }
}
