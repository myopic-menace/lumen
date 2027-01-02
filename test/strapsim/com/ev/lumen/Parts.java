package com.ev.lumen;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
/* Stand-ins for the parts of the app that Live talks to and this test is not about. */
final class MainActivity { }
final class R { static final class drawable { static final int ic_mono = 0; } }
final class Track {
    static void begin(Context c, boolean gps, boolean heart, boolean again) { }
    static int stops = 0, buzzes = 0;
    static void buzz(Context c) { buzzes++; }
    static void stop(Context c) { stops++; }
    static void finish(Context c) { }
    static void heartOver(Context c) { }
    static void put(org.json.JSONObject o, int from) { }
}
final class Rest {
    static final String CH_LOUD = "", CH_QUIET = "", A_DONE = "", A_PLUS = "", A_SKIP = "";
    static long end(Context c) { return 0; }
    static boolean going(Context c) { return false; }
    static boolean chime(Context c) { return false; }
    static void clear(Context c) { }
    static void channels(NotificationManager m) { }
    static String str(Context c, String k) { return ""; }
    static Notification.Action action(Context c, String a, String l, int r) { return null; }
}
