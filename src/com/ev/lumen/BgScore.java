package com.ev.lumen;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.concurrent.atomic.AtomicBoolean;

/* The morning summary (0.37, off until switched on): after the morning ring read, Lumen's own page runs once without a
   screen, turns the new readings into last night exactly as opening the app would, and hands back one line with sleep,
   readiness and the next step. That line becomes one notification. The scores come from the same code as Today, so the
   two never disagree. If the page can't finish within a minute and a half, a plain "last night is ready" note is shown
   instead and nothing else changes. Skipped while Lumen is open on screen: the app does the same work itself then. */
final class BgScore {
    static final String CHANNEL = "summary";
    static final int ID = 7008;
    static volatile boolean appOnScreen = false;
    /* When this page last saved the records (0: never in this process). Lumen's own page may be alive but hidden
       meanwhile; it reads this through ringStatus and loads the file again before it saves over it. */
    static volatile long savedAt = 0;
    /* How often Lumen's own page has saved. What was logged there after this page read the records would be lost in this
       page's save, so that save is turned down (0.130.1). The ring readings stay waiting, and Lumen takes them itself. */
    static volatile int appSaves = 0;
    static final Object DISK = new Object(); // the two pages never write the records at the same time
    private static final String BEHIND = "Lumen is open and has newer records";

    // wait: the ring still saw sleep, so the morning read should look again later (0.137).
    interface Done { void done(boolean wait); }

    /* Is there anything to turn into days now, and a widget to show it? At most once in every `gap`: it takes the phone
       a few seconds of work. */
    private static volatile long ranAt = 0;
    static boolean wanted(Context c, long gap) {
        if (appOnScreen || !Widget.any(c) || android.os.SystemClock.elapsedRealtime() - ranAt < gap && ranAt > 0) return false;
        String got = RingLink.read(c, "lastSync");
        return got != null && !got.equals(RingLink.read(c, "savedSync"));
    }
    private static final AtomicBoolean running = new AtomicBoolean(false);

    /* say: the morning summary is on, so its one notification is posted. Without it the records and the widgets are
       brought up to date and nothing is said. */
    static void run(final Context c, final boolean say, final Done done) {
        // A workout runs in Lumen's own page, which goes on saving while the phone is locked: this one waits until it is over.
        if (Background.busy(c)) { done.done(say); return; }
        // The morning read and a daytime read can end together; one page is enough.
        if (!running.compareAndSet(false, true)) { done.done(say); return; }
        ranAt = android.os.SystemClock.elapsedRealtime();
        final Handler ui = new Handler(Looper.getMainLooper());
        ui.post(new Runnable() { @Override public void run() {
            final AtomicBoolean over = new AtomicBoolean(false), wait = new AtomicBoolean(false);
            final WebView[] holder = new WebView[1];
            final Runnable finish = new Runnable() { @Override public void run() {
                if (holder[0] != null) { try { holder[0].destroy(); } catch (Exception ignored) { } holder[0] = null; }
                running.set(false);
                done.done(wait.get());
            } };
            if (appOnScreen) { finish.run(); return; }
            try {
                byte[] b = new byte[18]; new SecureRandom().nextBytes(b);
                final String token = android.util.Base64.encodeToString(b, android.util.Base64.NO_WRAP | android.util.Base64.URL_SAFE);
                WebView w = new WebView(c.getApplicationContext());
                holder[0] = w;
                WebSettings s = w.getSettings();
                s.setJavaScriptEnabled(true);
                s.setDomStorageEnabled(true);
                s.setAllowFileAccess(false);
                s.setAllowContentAccess(false);
                s.setCacheMode(WebSettings.LOAD_NO_CACHE);
                w.addJavascriptInterface(new Bridge(c, token, new Reply() {
                    @Override public void reply(final JSONObject o) {
                        ui.post(new Runnable() { @Override public void run() {
                            if (!over.compareAndSet(false, true)) return;
                            wait.set(o.optBoolean("wait"));
                            if (say) post(c, o);
                            finish.run();
                        } });
                    }
                }), "LumenNative");
                w.setWebViewClient(new Client(c, token, new Runnable() { @Override public void run() {
                    if (!over.compareAndSet(false, true)) return;
                    if (say) post(c, null);
                    finish.run();
                } }));
                w.loadUrl(MainActivity.ORIGIN + "/app/index.html");
                ui.postDelayed(new Runnable() { @Override public void run() {
                    if (!over.compareAndSet(false, true)) return;
                    App.logError(c, "the page in the background did not finish");
                    if (say) post(c, null);
                    finish.run();
                } }, 90000L);
            } catch (Throwable e) {
                App.logError(c, "morning summary: " + e);
                if (over.compareAndSet(false, true)) { if (say) post(c, null); finish.run(); }
            }
        } });
    }

    interface Reply { void reply(JSONObject o); }

    /* The page's way back: the saved state, the ring files, and the finished line. Nothing else answers. */
    static final class Bridge {
        final Context c; final String token; final Reply reply;
        private volatile int read = -1; // appSaves when the records were read
        Bridge(Context c, String token, Reply reply) { this.c = c; this.token = token; this.reply = reply; }
        boolean ok(String tok) { return tok != null && MessageDigest.isEqual(tok.getBytes(), token.getBytes()); }

        @JavascriptInterface
        public String call(String tok, String method, String argsJson) {
            if (!ok(tok)) return null;
            try {
                JSONObject a = new JSONObject(argsJson == null ? "{}" : argsJson), o = new JSONObject();
                switch (method) {
                    case "getState": {
                        String st;
                        synchronized (DISK) { read = appSaves; st = new StateDisk(c.getFilesDir()).read(); }
                        return st == null ? o.put("missing", true).toString() : o.put("state", st).toString();
                    }
                    case "ringStatus": {
                        o.put("paired", RingLink.paired(c));
                        String transfer = RingLink.read(c, "lastSync"), saved = RingLink.read(c, "savedSync");
                        if (saved != null) o.put("lastSync", Long.parseLong(saved));
                        if (transfer != null && !transfer.equals(saved)) o.put("pendingTransfer", transfer);
                        o.put("busy", RingLink.BUSY.get());
                        o.put("eventsUrl", MainActivity.ORIGIN + "/ring/events");
                        o.putOpt("zoneSeen", Background.zoneSeen(c));
                        return o.toString();
                    }
                    case "hcSteps": return !appOnScreen && HealthImport.background(c) ? HealthImport.readSteps(c).toString() : "{\"ok\":false}";
                    case "ringSaved": {
                        String transfer = a.getString("transfer");
                        if (RingLink.BUSY.get() || !transfer.equals(RingLink.read(c, "lastSync"))) throw new Exception("Ring readings changed");
                        RingLink.write(c, "savedSync", transfer);
                        if (a.optBoolean("prune")) { try { RingLink.pruneSyncedEvents(c); } catch (Exception e) { App.logError(c, "summary ring cleanup: " + e.getMessage()); } }
                        return "{\"ok\":true}";
                    }
                    case "saveState": save(a.getString("state")); return "{\"ok\":true}";
                    // The night is in the records now, so the widgets show it too, before Lumen is opened.
                    case "setWidget": return !appOnScreen && Phone.setWidget(c, a.getJSONObject("data")) ? "{\"ok\":true}" : "{\"ok\":true,\"held\":true}";
                    // Taps on a widget or a reminder since Lumen was last open. Until they are in the records the phone keeps
                    // its old widgets and reminders, so they go in first. Given up only once the records are saved.
                    case "takeActions": return o.put("items", appOnScreen ? new org.json.JSONArray() : Phone.takeActions(c)).toString();
                    case "ackActions": Phone.ackActions(c, a.getJSONArray("ids")); return "{\"ok\":true}";
                    // A late start moves the day's reminders, so the morning read hands the list over again.
                    case "setReminders": return Phone.setReminders(c, a.getJSONArray("items"), a.optInt("bundle", 5)) ? "{\"ok\":true}" : "{\"ok\":true,\"held\":true}";
                    case "summaryDone": reply.reply(a); return "{\"ok\":true}";
                    case "logError": App.logError(c, "summary js: " + a.optString("msg")); return null;
                    default: return null;
                }
            } catch (Exception e) {
                App.logError(c, "summary bridge " + method + ": " + e);
                try { return new JSONObject().put("ok", false).put("error", String.valueOf(e.getMessage())).toString(); } catch (Exception x) { return null; }
            }
        }

        private void save(String state) throws Exception {
            synchronized (DISK) {
                if (appOnScreen || read != appSaves) throw new Exception(BEHIND);
                new StateDisk(c.getFilesDir()).write(state);
                savedAt = Math.max(savedAt + 1, System.currentTimeMillis()); // also when the clock was set back
            }
        }

        @JavascriptInterface
        public String saveState(String tok, String state) {
            if (!ok(tok)) return null;
            try { if (state == null || state.isEmpty()) throw new Exception("Nothing to save"); save(state); return "{\"ok\":true}"; }
            catch (Exception e) { App.logError(c, "summary saveState: " + e); return "{\"ok\":false}"; }
        }
    }

    static final class Client extends WebViewClient {
        final Context c; final String token; final Runnable gone;
        Client(Context c, String token, Runnable gone) { this.c = c; this.token = token; this.gone = gone; }
        // Android takes the page's memory back first when it runs short. Left unanswered, that ends all of Lumen with it.
        @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail d) {
            App.logError(c, "the page in the background was ended (crash=" + d.didCrash() + ")");
            gone.run();
            return true;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (!"https".equals(u.getScheme()) || !MainActivity.HOST.equals(u.getHost())) return empty();
            String path = u.getPath() == null ? "" : u.getPath();
            try {
                InputStream in = null; String file = path;
                if (path.startsWith("/app/") && !path.contains("..")) { file = path.substring(5); in = c.getAssets().open("web/" + file, AssetManager.ACCESS_STREAMING); }
                else if (path.equals("/ring/events")) {
                    File f = RingLink.eventsFile(c);
                    in = f.isFile() ? new BufferedInputStream(new FileInputStream(f)) : new ByteArrayInputStream(new byte[0]);
                    file = "x.txt";
                }
                if (in == null) return empty();
                String mime = MainActivity.mime(file);
                return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("svg+xml") ? "utf-8" : null, in);
            } catch (Exception e) { return empty(); }
        }
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) { return true; }
        @Override public void onPageFinished(WebView view, String url) {
            if (url == null || !url.startsWith(MainActivity.ORIGIN + "/app/")) return;
            view.evaluateJavascript("window.__lumenBg && window.__lumenBg('" + token + "')", null);
        }
        static WebResourceResponse empty() { return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0])); }
    }

    /* o: { title, text } from the page, or null when it could not finish. */
    static void post(Context c, JSONObject o) {
        if (appOnScreen) return; // opened meanwhile: Today shows the night itself
        try {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Morning summary", NotificationManager.IMPORTANCE_DEFAULT));
            String title = o == null ? "" : o.optString("title", ""), text = o == null ? "" : o.optString("text", "");
            if (o != null && o.optBoolean("skip")) return;
            if (title.isEmpty()) { title = "Last night is ready"; text = "Open Lumen for your sleep and readiness."; }
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_mono)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setTimeoutAfter(6 * 3600000L)
                .setContentIntent(PendingIntent.getActivity(c, 8, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .build();
            nm.notify(ID, n);
        } catch (Exception e) { App.logError(c, "summary notify: " + e.getMessage()); }
    }
}
