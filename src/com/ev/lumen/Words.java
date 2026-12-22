package com.ev.lumen;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Bundle;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

/* Words on a widget, drawn as pictures (0.102). A launcher builds a widget's views with a restricted context of the
   app's, and Android's text views skip an app's own fonts (res/font) in one, so a widget's TextView can only ever show
   the phone's letters. A picture shows Jost everywhere. The words go along as its description, for TalkBack, and they
   follow the phone's text size.

   Also here: what the launcher says about a widget's place (Spot), and the card behind it. */
final class Words {
    /* Where a widget sits: its size in dp as held upright (0 when the launcher hasn't said), and whether the launcher
       draws the glass card itself. Prism does, over its own blurred wallpaper, and says so with "duskfall_glass"
       (Duskfall 2.1); a widget can't blur what is behind it. */
    static final class Spot {
        final int w, h; final boolean glass;
        Spot(int w, int h, boolean glass) { this.w = w; this.h = h; this.glass = glass; }
        static Spot of(AppWidgetManager m, int id) {
            Bundle o = m.getAppWidgetOptions(id);
            return o == null ? new Spot(0, 0, false) : new Spot(o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0),
                o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0), o.getBoolean("duskfall_glass", false));
        }
        /* The room between the 20 dp sides. A launcher that doesn't say gets a middling width; a picture too wide for
           its place is drawn smaller, never cut. */
        int inner() { return (w > 0 ? w : 290) - 40; }
    }

    /* The card: none where the launcher draws it, else the layout's own (widget_bg). */
    static void card(RemoteViews v, int root, Spot s) { if (s.glass) v.setInt(root, "setBackgroundResource", 0); }

    static final class Line {
        final CharSequence text; final int font, color;
        float sp, min, gap, spacing, box = 1.2f; int lines = 1;
        Line(CharSequence text, int font, float sp, int color) { this.text = text == null ? "" : text; this.font = font; this.sp = min = sp; this.color = color; }
        /* May be set smaller, down to this size, before it is cut short. */
        Line atLeast(float v) { min = v; return this; }
        Line lines(int v) { lines = v; return this; }
        /* The same line with nothing on it. */
        Line blank() { Line l = new Line("\u00a0", font, sp, color); l.box = box; l.gap = gap; return l; }
        Line gap(float dp) { gap = dp; return this; }
    }
    static Line title(Context c, String t) { return caps(new Line(t.toUpperCase(java.util.Locale.getDefault()), R.font.jost_medium, 12.5f, c.getColor(R.color.w_teal)), .16f); }
    static Line caps(Line l, float spacing) { l.spacing = spacing; return l; }
    static Line name(Context c, String t, int color) { return new Line(t, R.font.jost_regular, 14, c.getColor(color)); }
    static Line label(Context c, String t, int color) { return new Line(t, R.font.jost_medium, 13, c.getColor(color)); }
    static Line sub(Context c, String t) { return new Line(t, R.font.jost_regular, 12, c.getColor(R.color.w_sub)); }
    static Line num(Context c, CharSequence t, float sp) { Line l = new Line(t, R.font.jost_light, sp, c.getColor(R.color.w_text)); l.box = 1.05f; return l; }

    /* Draws the lines under one another into an ImageView, no wider than max dp. Empty lines are left out, and with
       none left the view is hidden. Returns the picture, or null. */
    static Bitmap put(Context c, RemoteViews v, int id, float max, boolean centred, Line... lines) {
        StringBuilder say = new StringBuilder();
        for (Line l : lines) if (l.text.toString().trim().length() > 0) say.append(say.length() > 0 ? ", " : "").append(l.text);
        Bitmap b = say.length() == 0 ? null : draw(c, max, centred, lines);
        v.setViewVisibility(id, b == null ? View.GONE : View.VISIBLE);
        if (b == null) return null;
        v.setImageViewBitmap(id, b);
        v.setContentDescription(id, say);
        return b;
    }

    /* The line's pen, set small enough for the line to fit in room pixels, or as small as it may go. */
    private static TextPaint paint(Context c, Line l, int room) {
        TextPaint p = new TextPaint(TextPaint.ANTI_ALIAS_FLAG | TextPaint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(c.getResources().getFont(l.font)); p.setColor(l.color); p.setLetterSpacing(l.spacing); p.setFontFeatureSettings("tnum");
        for (float sp = l.sp;; sp -= .5f) {
            p.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, c.getResources().getDisplayMetrics()));
            if (l.lines > 1 || sp - .5f < l.min || Layout.getDesiredWidth(l.text, p) <= room) { l.sp = l.min = sp; return p; }
        }
    }
    /* Lines that stand beside one another get one size: the one that fits the longest. */
    static void match(Context c, float max, Line... lines) {
        float sp = Float.MAX_VALUE;
        for (Line l : lines) { paint(c, l, Math.max(1, px(c, max) - 1)); sp = Math.min(sp, l.sp); }
        for (Line l : lines) l.sp = l.min = sp;
    }

    private static Bitmap draw(Context c, float max, boolean centred, Line[] lines) {
        DisplayMetrics dm = c.getResources().getDisplayMetrics();
        int room = Math.max(1, (int) (max * dm.density)), n = lines.length;
        StaticLayout[] lay = new StaticLayout[n]; float[] wide = new float[n], high = new float[n], base = new float[n];
        float w = 1, h = 0;
        for (int i = 0; i < n; i++) {
            Line l = lines[i];
            if (l.text.length() == 0) continue;
            TextPaint p = paint(c, l, room);
            // Jost's own line box is loose, so a line is set to its size times l.box, with the capitals in the middle of it.
            float line = p.getTextSize() * l.box, own = p.getFontMetrics().descent - p.getFontMetrics().ascent;
            StaticLayout s = StaticLayout.Builder.obtain(l.text, 0, l.text.length(), p, room).setMaxLines(l.lines)
                .setEllipsize(TextUtils.TruncateAt.END).setIncludePad(false).setLineSpacing(0, line / own).build();
            lay[i] = s;
            for (int k = 0; k < s.getLineCount(); k++) wide[i] = Math.max(wide[i], s.getLineWidth(k));
            wide[i] = Math.min(room, wide[i]);
            high[i] = line * s.getLineCount();
            base[i] = h + l.gap * dm.density + line / 2 + p.getTextSize() * .35f - s.getLineBaseline(0);
            w = Math.max(w, wide[i]); h += l.gap * dm.density + high[i];
        }
        Bitmap b = Bitmap.createBitmap((int) Math.ceil(w) + 1, Math.max(1, (int) Math.ceil(h)), Bitmap.Config.ARGB_8888);
        b.setDensity(dm.densityDpi);
        Canvas g = new Canvas(b);
        for (int i = 0; i < n; i++) {
            if (lay[i] == null) continue;
            g.save(); g.translate(centred ? (w - wide[i]) / 2 : 0, base[i]); lay[i].draw(g); g.restore();
        }
        return b;
    }

    static float dp(Context c, int px) { return px / c.getResources().getDisplayMetrics().density; }
    static int px(Context c, float dp) { return Math.round(dp * c.getResources().getDisplayMetrics().density); }

    private Words() { }
}
