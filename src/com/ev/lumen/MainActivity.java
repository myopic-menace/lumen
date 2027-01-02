package com.ev.lumen;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.pm.PackageManager;
import android.provider.DocumentsContract;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import android.speech.RecognizerIntent;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/* Lumen: a WebView app served from assets. Data lives in the app's private files.
   Bluetooth is only used to reach the paired ring. Internet is only used for a GitHub
   export, and only after the person turns it on in the Data screen. */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;
    static final int REQ_IMPORT = 11, REQ_SAVE = 12, REQ_OPEN = 13, REQ_TREE = 14, REQ_PERM = 21, REQ_NOTIFY = 22, REQ_HC = 23, REQ_CAM = 24, REQ_VOICE = 25, REQ_KEYSAVE = 26, REQ_KEYOPEN = 27, REQ_MOVE = 28, REQ_VOPEN = 29, REQ_LOC = 30, REQ_BTON = 31;
    static final long MAX_FILE = 200L * 1024 * 1024, MAX_TOTAL = 600L * 1024 * 1024;

    private WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final ExecutorService ringExec = Executors.newSingleThreadExecutor();
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    // Food search doesn't wait behind a GitHub push, or one search behind another.
    private final ExecutorService food = Executors.newFixedThreadPool(2);
    private volatile boolean ringBusy = false;
    private Runnable afterPerm;
    private int permCb;
    private int hcCb = -1, moveCb = -1, locCb = -1;
    private volatile String vaultPass = null; // only while the restore file picker is open
    private android.webkit.PermissionRequest camReq;
    private JSONArray pendingExport;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile String token = "";
    private volatile boolean booted = false;
    private float density = 1f;
    private int insetTop, insetBottom, insetIme = -1;
    private final Map<Integer, Integer> requestCb = new HashMap<>();
    private String pendingBackup;
    private byte[] pendingZip;
    private volatile String pendingIntentResult;
    private volatile String pendingAct;
    private OnBackInvokedCallback backCb;
    private android.content.BroadcastReceiver btWatch;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        dropHabitsFolder();
        ShareFile.clear(this, 24 * 3600000L); // a shared file is only kept for a day
        density = getResources().getDisplayMetrics().density;
        Window w = getWindow();
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        w.setNavigationBarContrastEnforced(false);

        // 0.122: a sync that failed because Bluetooth was off carries on as soon as it is turned on, also from quick settings.
        btWatch = new android.content.BroadcastReceiver() {
            @Override public void onReceive(android.content.Context c, Intent i) {
                if (i.getIntExtra(android.bluetooth.BluetoothAdapter.EXTRA_STATE, -1) != android.bluetooth.BluetoothAdapter.STATE_ON) return;
                // Behind another screen there is nothing to update: coming back checks for itself.
                if (booted && web != null && BgScore.appOnScreen) web.evaluateJavascript("window.Lumen && Lumen.btOn && Lumen.btOn()", null);
            }
        };
        // Only the system can send this broadcast.
        android.content.IntentFilter btf = new android.content.IntentFilter(android.bluetooth.BluetoothAdapter.ACTION_STATE_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(btWatch, btf, RECEIVER_EXPORTED); else registerReceiver(btWatch, btf);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#04091A"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(textZoom(getResources().getConfiguration()));
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSafeBrowsingEnabled(false);
        s.setMediaPlaybackRequiresUserGesture(false); // the barcode scanner's camera preview
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.addJavascriptInterface(new Bridge(), "LumenNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR)
                    App.logError(MainActivity.this, "console: " + m.message() + " @ " + m.sourceId() + ":" + m.lineNumber());
                return true;
            }
            // The barcode scanner asks for the camera. Only Lumen's own page gets it, and only the camera.
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest r) {
                Uri o = r.getOrigin();
                boolean ours = o != null && HOST.equals(o.getHost());
                boolean video = false;
                for (String x : r.getResources()) if (android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x)) video = true;
                if (!ours || !video) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    r.grant(new String[]{ android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                } else {
                    if (camReq != null) camReq.deny();
                    camReq = r;
                    requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAM);
                }
            }
        });
        setContentView(web);
        w.setDecorFitsSystemWindows(false);
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                insetTop = Math.round(bars.top / density);
                insetBottom = Math.round(bars.bottom / density);
                pushInsets();
                // 0.89.2: Lumen draws edge to edge, so the keyboard covers the page instead of shrinking it. The page is
                // told how tall the keyboard is and makes room itself (Lumen.kb in app.js), so a field low on the page
                // is not left typing under the keyboard.
                int ime = Math.round(in.getInsets(WindowInsets.Type.ime()).bottom / density);
                if (ime != insetIme) { insetIme = ime; if (booted) web.evaluateJavascript("window.Lumen && Lumen.kb && Lumen.kb(" + ime + ")", null); }
                return in;
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            backCb = new OnBackInvokedCallback() { @Override public void onBackInvoked() { handleBack(); } };
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCb);
        }
        // Brought back after Android closed it, or opened from the recent apps: Android hands over the old request again,
        // and that file was dealt with then.
        if (saved == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) handleIntent(getIntent());
        web.loadUrl(ORIGIN + "/app/index.html");
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() { handleBack(); }

    private void handleBack() {
        if (!booted || web == null) { finish(); return; }
        web.evaluateJavascript("(function(){try{return Lumen.back()}catch(e){return false}})()", new ValueCallback<String>() {
            // Lumen steps aside like any app sent to the back, instead of closing: closing would end the live heart rate
            // of a workout, cut a ring sync off from its page and make the next opening start from nothing.
            @Override public void onReceiveValue(String v) { if (!"true".equals(v) && !moveTaskToBack(true)) finish(); }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        BgScore.appOnScreen = true;
        // Taps on the widget or a reminder's Done button while Lumen was in the background.
        if (booted && web != null) web.evaluateJavascript("window.Lumen && Lumen.resume && Lumen.resume()", null);
    }

    @Override
    protected void onPause() { super.onPause(); BgScore.appOnScreen = false; }

    @Override
    protected void onStop() { super.onStop(); Near.stop(); }

    @Override
    protected void onNewIntent(Intent intent) { super.onNewIntent(intent); handleIntent(intent); }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCb != null) getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCb);
        if (btWatch != null) { try { unregisterReceiver(btWatch); } catch (RuntimeException ignored) { } btWatch = null; }
        if (web != null) { web.removeJavascriptInterface("LumenNative"); web.destroy(); }
        io.shutdown();
        ringExec.shutdown();
        if (!Live.keepsOn()) { Live.stopStream(); Track.stop(getApplicationContext()); } // a workout goes on without the page
        net.shutdown();
        food.shutdown();
        super.onDestroy();
    }

    private void pushInsets() {
        if (booted && web != null) web.evaluateJavascript("Lumen.insets(" + insetTop + "," + insetBottom + ")", null);
    }

    /* ---------------- Files opened or shared from other apps ---------------- */
    @SuppressWarnings("deprecation")
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        // The widget's Next box: open at that step (a quiz, a check-in, a one-tap food).
        String la = intent.getStringExtra("lumenAct");
        if (la != null && la.matches("[a-z]{2,20}")) {
            String lid = intent.getStringExtra("lumenId");
            intent.removeExtra("lumenAct");
            final String js = "window.Lumen && Lumen.runAction && Lumen.runAction(" + JSONObject.quote(la) + "," + JSONObject.quote(lid == null ? "" : lid) + ")";
            if (booted) ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
            else pendingAct = js;
            return;
        }
        final List<Uri> uris = new ArrayList<>();
        String act = intent.getAction();
        if (Intent.ACTION_VIEW.equals(act) && intent.getData() != null) uris.add(intent.getData());
        else if (Intent.ACTION_SEND.equals(act)) { Object o = intent.getParcelableExtra(Intent.EXTRA_STREAM); if (o instanceof Uri) uris.add((Uri) o); }
        else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) {
            ArrayList<?> l = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (l != null) for (Object o : l) if (o instanceof Uri) uris.add((Uri) o);
        }
        // Only a file another app hands over. Not a path, and not Lumen's own provider: those would name Lumen's private files.
        for (java.util.Iterator<Uri> i = uris.iterator(); i.hasNext(); ) if (!handedOver(i.next())) i.remove();
        if (uris.isEmpty()) return;
        intent.setAction(Intent.ACTION_MAIN); // don't import again on recreate
        Steady.run(this, io, "Bringing in files", new Runnable() { @Override public void run() { deliverImport(stage(uris).toString()); } });
    }

    private boolean handedOver(Uri u) {
        String from = u.getAuthority();
        return "content".equals(u.getScheme()) && from != null && !from.substring(from.lastIndexOf('@') + 1).startsWith(getPackageName());
    }

    private void deliverImport(String r) {
        if (booted) {
            final String js = "Lumen.afterImport(" + r + ")";
            ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
        } else pendingIntentResult = r;
    }

    private File importDir() { return new File(getCacheDir(), "import"); }

    private static void wipe(File d) {
        File[] l = d.listFiles();
        if (l != null) for (File f : l) { if (f.isDirectory()) wipe(f); f.delete(); }
    }

    /* Copy CSV and JSON files (also those inside a ZIP) into the cache so the page can fetch them at /import/<n>.
       One file that can't be read is named in "unread" and the others still come in. */
    private JSONObject stage(List<Uri> uris) {
        JSONObject res = new JSONObject();
        try {
            File dir = importDir(); dir.mkdirs(); wipe(dir);
            JSONArray files = new JSONArray(), unread = new JSONArray();
            long[] total = { 0 };
            String why = null;
            for (Uri u : uris) {
                String name = "a file";
                try { name = displayName(u); stageOne(u, name, dir, files, total); }
                catch (Exception e) {
                    App.logError(this, "import: " + e);
                    if (why == null) why = e.getMessage();
                    unread.put(name);
                }
            }
            if (files.length() == 0 && why != null) throw new IOException(why);
            res.put("ok", true);
            res.put("files", files);
            res.put("unread", unread);
        } catch (Exception e) {
            try { res.put("ok", false); res.put("error", "Could not read the file: " + e.getMessage()); } catch (Exception ignored) { }
        }
        return res;
    }

    private void stageOne(Uri u, String name, File dir, JSONArray files, long[] total) throws Exception {
        File tmp = new File(dir, "src-" + files.length() + "-" + System.nanoTime());
        try (InputStream in = getContentResolver().openInputStream(u); OutputStream out = new FileOutputStream(tmp)) {
            if (in == null) throw new IOException("Could not open " + name);
            copy(in, out, MAX_TOTAL);
        }
        if (isZip(tmp)) {
            try (ZipInputStream z = new ZipInputStream(new BufferedInputStream(new FileInputStream(tmp)))) {
                ZipEntry e;
                while ((e = z.getNextEntry()) != null) {
                    String n = e.getName();
                    String low = n.toLowerCase(Locale.ROOT);
                    String base = low.substring(low.lastIndexOf('/') + 1);
                    if (!e.isDirectory() && !n.contains("..") && (base.equals("gadgetbridge") || base.endsWith(".db"))) {
                        // A Gadgetbridge export zip carries its database as one SQLite file.
                        File db = new File(dir, "db-" + files.length() + "-" + System.nanoTime());
                        try (OutputStream out = new FileOutputStream(db)) { total[0] += copy(z, out, MAX_TOTAL); }
                        if (total[0] > MAX_TOTAL) throw new IOException("The export is too large");
                        stageDb(files, dir, db);
                        continue;
                    }
                    if (e.isDirectory() || n.contains("..") || low.contains("__macosx") || !(low.endsWith(".csv") || low.endsWith(".json"))) continue;
                    File f = new File(dir, String.valueOf(files.length()));
                    try (OutputStream out = new FileOutputStream(f)) { total[0] += copy(z, out, MAX_FILE); }
                    if (total[0] > MAX_TOTAL) throw new IOException("The export is too large");
                    add(files, f, n.substring(n.lastIndexOf('/') + 1));
                }
            } finally { tmp.delete(); }
        } else if (GadgetbridgeDb.isSqlite(tmp)) {
            stageDb(files, dir, tmp);
        } else {
            File f = new File(dir, String.valueOf(files.length()));
            if (!tmp.renameTo(f)) throw new IOException("Could not stage " + name);
            total[0] += f.length();
            add(files, f, name);
        }
    }

    /* A Gadgetbridge database: its sample rows become one JSON file for the import (GadgetbridgeDb, gadgetbridge.js).
       Any other SQLite file has none of those tables and stages nothing. The database copy is deleted after. */
    private static void stageDb(JSONArray files, File dir, File db) throws Exception {
        try {
            if (!GadgetbridgeDb.isSqlite(db)) return;
            File f = new File(dir, String.valueOf(files.length()));
            if (GadgetbridgeDb.dump(db, f) > 0) add(files, f, "gadgetbridge.json"); else f.delete();
        } finally {
            db.delete();
            new File(db.getPath() + "-journal").delete();
        }
    }

    private static void add(JSONArray files, File f, String name) throws Exception {
        JSONObject o = new JSONObject();
        o.put("name", name);
        o.put("url", ORIGIN + "/import/" + f.getName());
        files.put(o);
    }

    private static boolean isZip(File f) {
        try (InputStream in = new FileInputStream(f)) { return in.read() == 'P' && in.read() == 'K'; } catch (IOException e) { return false; }
    }

    private static long copy(InputStream in, OutputStream out, long max) throws IOException {
        byte[] b = new byte[65536]; int r; long n = 0;
        while ((r = in.read(b)) > 0) { n += r; if (n > max) throw new IOException("File is too large"); out.write(b, 0, r); }
        return n;
    }

    private String displayName(Uri u) {
        String n = null;
        try (android.database.Cursor c = getContentResolver().query(u, new String[]{ android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) n = c.getString(0);
        } catch (Exception ignored) { }
        if (n == null) n = u.getLastPathSegment();
        return n == null ? "file" : n;
    }

    /* One text file, offered through the share sheet. */
    private void sendFile(Uri file, String subject, final String title) {
        final Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, file)
            .putExtra(Intent.EXTRA_SUBJECT, subject).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(subject, file)); // carries the read permission through the chooser
        ui.post(new Runnable() { @Override public void run() {
            try { startActivity(Intent.createChooser(send, title)); }
            catch (Exception e) { App.logError(MainActivity.this, title + ": " + e); }
        } });
    }

    /* ---------------- Activity results ---------------- */
    @Override
    protected void onActivityResult(int req, int code, final Intent data) {
        super.onActivityResult(req, code, data);
        final Integer cb = requestCb.remove(req);
        if (cb == null) { if (code == RESULT_OK && data != null) orphan(req, data); return; }
        if (req == REQ_BTON) { callback(cb, code == RESULT_OK ? "{\"ok\":true}" : "{\"ok\":false,\"cancelled\":true}"); return; } // answers without data
        if (code != RESULT_OK || data == null) {
            if (req == REQ_KEYSAVE || req == REQ_SAVE) { pendingBackup = null; pendingZip = null; } // don't keep the ring key in memory
            if (req == REQ_VOPEN) vaultPass = null;
            callback(cb, "{\"ok\":false,\"cancelled\":true}"); return;
        }
        final boolean keySave = req == REQ_KEYSAVE;
        if (req == REQ_VOICE) {
            ArrayList<String> heard = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            try { callback(cb, new JSONObject().put("ok", true).put("text", heard == null || heard.isEmpty() ? "" : heard.get(0)).toString()); }
            catch (Exception e) { callback(cb, err(e)); }
            return;
        }
        final Uri uri = data.getData();
        if (req == REQ_IMPORT) {
            final List<Uri> uris = picked(data);
            Steady.run(this, io, "Bringing in files", new Runnable() { @Override public void run() { callback(cb, stage(uris).toString()); } });
        } else if ((req == REQ_SAVE || keySave) && uri != null) {
            final String text = pendingBackup; pendingBackup = null;
            final byte[] zip = pendingZip; pendingZip = null;
            io.execute(new Runnable() {
                @Override public void run() {
                    try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
                        if (os == null) throw new IOException("Could not write the file");
                        os.write(!keySave && zip != null ? zip : text.getBytes(StandardCharsets.UTF_8));
                        os.flush();
                        if (keySave) RingLink.write(MainActivity.this, "keySaved", String.valueOf(System.currentTimeMillis()));
                        callback(cb, "{\"ok\":true}");
                    } catch (Exception e) { drop(uri); callback(cb, err(e)); }
                }
            });
        } else if (req == REQ_VOPEN && uri != null) {
            final String pass = vaultPass; vaultPass = null;
            io.execute(new Runnable() {
                @Override public void run() {
                    try {
                        InputStream in = getContentResolver().openInputStream(uri);
                        if (in == null) throw new IOException("Could not open the file");
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        try (InputStream i = in) { copy(i, bo, 200L * 1024 * 1024); }
                        callback(cb, Vault.restore(MainActivity.this, new String(bo.toByteArray(), StandardCharsets.UTF_8), pass, ringBusy).toString());
                    } catch (Exception e) { callback(cb, err(e)); }
                }
            });
        } else if (req == REQ_KEYOPEN && uri != null) {
            io.execute(new Runnable() {
                @Override public void run() {
                    try {
                        InputStream in = getContentResolver().openInputStream(uri);
                        if (in == null) throw new IOException("Could not open the file");
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        try (InputStream i = in) { copy(i, bo, 64L * 1024); }
                        restoreRingKey(new String(bo.toByteArray(), StandardCharsets.UTF_8));
                        callback(cb, "{\"ok\":true}");
                    } catch (Exception e) { callback(cb, err(e)); }
                }
            });
        } else if (req == REQ_OPEN && uri != null) {
            io.execute(new Runnable() {
                @Override public void run() {
                    try {
                        InputStream in = getContentResolver().openInputStream(uri);
                        if (in == null) throw new IOException("Could not open the file");
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        try (InputStream i = in) { copy(i, bo, 100L * 1024 * 1024); }
                        JSONObject o = new JSONObject();
                        o.put("ok", true);
                        o.put("text", new String(bo.toByteArray(), StandardCharsets.UTF_8));
                        callback(cb, o.toString());
                    } catch (Exception e) { callback(cb, err(e)); }
                }
            });
        } else if (req == REQ_TREE && uri != null) {
            boolean other = true;
            try {
                getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                JSONObject st = settings();
                String old = st.optString("tree", "");
                other = !old.equals(uri.toString());
                if (!old.isEmpty() && !old.equals(uri.toString())) {
                    try { getContentResolver().releasePersistableUriPermission(Uri.parse(old), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION); } catch (Exception ignored) { }
                }
                st.put("tree", uri.toString());
                st.put("treeName", treeName(uri));
                saveSettings(st);
            } catch (Exception e) { App.logError(this, "tree: " + e); }
            final JSONArray files = pendingExport; pendingExport = null;
            final boolean fresh = other;
            Steady.run(this, io, "Saving your export", new Runnable() { @Override public void run() { writeExport(cb, uri, files, fresh); } });
        } else callback(cb, "{\"ok\":false,\"cancelled\":true}");
    }

    private static List<Uri> picked(Intent data) {
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
        else if (data.getData() != null) uris.add(data.getData());
        return uris;
    }

    /* Android closed Lumen while its file picker was open, and brought it back with the answer (0.130.1). A picked file
       opens the way a shared one does. A new file has nothing to go in it any more: an empty one would look like a
       backup, so it goes, and Lumen says so. */
    private void orphan(int req, Intent data) {
        if (req == REQ_IMPORT) {
            final List<Uri> uris = picked(data);
            if (!uris.isEmpty()) Steady.run(this, io, "Bringing in files", new Runnable() { @Override public void run() { deliverImport(stage(uris).toString()); } });
        } else if ((req == REQ_SAVE || req == REQ_KEYSAVE) && data.getData() != null) {
            final Uri u = data.getData();
            io.execute(new Runnable() { @Override public void run() { drop(u); } });
            android.widget.Toast.makeText(this, "Not saved. Your phone closed Lumen meanwhile. Please save again.", android.widget.Toast.LENGTH_LONG).show();
        }
    }
    /* Takes away a file Lumen just made and could not fill. One that already holds something is left alone. */
    private void drop(Uri u) {
        try (android.os.ParcelFileDescriptor f = getContentResolver().openFileDescriptor(u, "r")) { if (f == null || f.getStatSize() != 0) return; }
        catch (Exception e) { return; }
        try { android.provider.DocumentsContract.deleteDocument(getContentResolver(), u); } catch (Exception ignored) { }
    }

    private static String err(Exception e) {
        JSONObject o = new JSONObject();
        try { o.put("ok", false); o.put("error", e.getMessage() != null ? e.getMessage() : e.toString()); } catch (Exception ignored) { }
        return o.toString();
    }

    private void callback(final int id, final String json) {
        final String js = "window.__lumenCb(" + id + "," + json + ")";
        ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
    }

    /* ---------------- Serving the app and staged imports ---------------- */
    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            String scheme = u.getScheme();
            if ("data".equals(scheme) || "blob".equals(scheme) || "about".equals(scheme)) return null;
            if (!"https".equals(scheme) || !HOST.equals(u.getHost())) return blocked();
            String path = u.getPath() == null ? "" : u.getPath();
            try {
                InputStream in = null;
                String file = path;
                if (path.startsWith("/app/")) { file = path.substring(5); in = asset("web/" + file); }
                else if (path.equals("/ring/events")) {
                    File f = RingLink.eventsFile(MainActivity.this);
                    in = f.isFile() ? new BufferedInputStream(new FileInputStream(f)) : new ByteArrayInputStream(new byte[0]);
                    file = "x.txt";
                }
                else if (path.startsWith("/import/")) {
                    String n = path.substring(8);
                    if (n.matches("\\d+")) {
                        File f = new File(importDir(), n);
                        if (f.isFile()) { in = new BufferedInputStream(new FileInputStream(f)); file = "x.txt"; }
                    }
                }
                if (in == null) return notFound();
                String mime = mime(file);
                WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("svg+xml") ? "utf-8" : null, in);
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-cache");
                h.put("X-Content-Type-Options", "nosniff");
                r.setResponseHeaders(h);
                return r;
            } catch (IOException e) {
                return notFound();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            boolean https = "https".equals(u.getScheme());
            if (https && HOST.equals(u.getHost())) return false;
            // A study's link, tapped by the person: their own browser opens it. Nothing else leaves the app.
            if (https && req.isForMainFrame() && req.hasGesture()) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url == null || !url.startsWith(ORIGIN + "/app/")) return;
            if (token.isEmpty()) token = newToken();
            booted = true;
            view.evaluateJavascript("Lumen.insets(" + insetTop + "," + insetBottom + ");window.__lumenBoot && window.__lumenBoot('" + token + "')", null);
            web.requestApplyInsets();
            String p = pendingIntentResult;
            if (p != null) { pendingIntentResult = null; deliverImport(p); }
            String pa = pendingAct;
            if (pa != null) { pendingAct = null; view.evaluateJavascript(pa, null); }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            App.logError(MainActivity.this, "WebView renderer gone (crash=" + detail.didCrash() + ")");
            if (web == view) {
                ((android.view.ViewGroup) view.getParent()).removeView(view);
                view.destroy();
                web = null;
                recreate();
            }
            return true;
        }
    }

    private InputStream asset(String p) {
        if (p.contains("..")) return null;
        try { return getAssets().open(p, AssetManager.ACCESS_STREAMING); } catch (IOException e) { return null; }
    }

    private static WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(404, "Not Found");
        return r;
    }

    private static WebResourceResponse blocked() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        r.setStatusCodeAndReasonPhrase(403, "Offline");
        return r;
    }

    static String mime(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html";
        if (n.endsWith(".js")) return "text/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".txt") || n.endsWith(".csv")) return "text/plain";
        return "application/octet-stream";
    }

    private String newToken() {
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format(Locale.ROOT, "%02x", x));
        return sb.toString();
    }

    /* ---------------- JS bridge ---------------- */
    public class Bridge {
        @JavascriptInterface
        public String call(String tok, String method, String argsJson) {
            if (tok == null || token.isEmpty() || !MessageDigest.isEqual(tok.getBytes(), token.getBytes())) return null;
            try {
                return dispatch(method, new JSONObject(argsJson == null ? "{}" : argsJson));
            } catch (Exception e) {
                App.logError(MainActivity.this, "bridge " + method + ": " + e);
                return err(e);
            }
        }

        /* A call that carries the one file (lumen-data.json), with its text beside the arguments and not inside them, for the
           same reason as saveState: it is the whole state and more, and the page waits while it is taken apart. */
        @JavascriptInterface
        public String callText(String tok, String method, String argsJson, String text) {
            if (tok == null || token.isEmpty() || !MessageDigest.isEqual(tok.getBytes(), token.getBytes())) return null;
            try {
                JSONObject a = new JSONObject(argsJson);
                a.getJSONArray("files").getJSONObject(0).put("text", text);
                return dispatch(method, a);
            } catch (Exception e) {
                App.logError(MainActivity.this, "bridge " + method + ": " + e);
                return err(e);
            }
        }

        /* The state on its own, not wrapped in a JSON argument: it is the app's largest and most frequent call, and
           wrapping it meant escaping and re-parsing a couple of megabytes on every save. */
        @JavascriptInterface
        public String saveState(String tok, String state) {
            if (tok == null || token.isEmpty() || !MessageDigest.isEqual(tok.getBytes(), token.getBytes())) return null;
            try {
                if (state == null || state.isEmpty()) throw new IOException("Nothing to save");
                synchronized (BgScore.DISK) {
                    if (BgScore.savedAt > pageSaw) return "{\"ok\":false,\"behind\":true,\"error\":\"Lumen has newer records\"}";
                    writeState(state);
                }
                return "{\"ok\":true}";
            } catch (Exception e) {
                App.logError(MainActivity.this, "bridge saveState: " + e);
                return err(e);
            }
        }

        /* The same for opening (0.74): the saved file as it is. An empty string says there is no file yet (first launch; a
           saved file is never empty, StateDisk refuses one); null is a failed read, which the page shows as "Couldn't open your records" and never as an empty app. */
        @JavascriptInterface
        public String getState(String tok) {
            if (tok == null || token.isEmpty() || !MessageDigest.isEqual(tok.getBytes(), token.getBytes())) return null;
            try {
                String saved = readState();
                return saved == null ? "" : saved;
            } catch (Exception e) {
                App.logError(MainActivity.this, "bridge getState: " + e);
                return null;
            }
        }
    }

    private void writeState(String state) throws IOException {
        synchronized (BgScore.DISK) { BgScore.appSaves++; new StateDisk(getFilesDir()).write(state); }
    }
    /* What the page in the background had saved when this page last read the records. Once it has saved more, this page
       holds older records: writing them back would take out a night or a glass of water that is already off the queue. */
    private volatile long pageSaw = 0;
    private String readState() throws IOException {
        synchronized (BgScore.DISK) { pageSaw = BgScore.savedAt; return new StateDisk(getFilesDir()).read(); }
    }

    private String dispatch(String method, final JSONObject a) throws Exception {
        JSONObject o = new JSONObject();
        switch (method) {
            case "getState": {
                String savedState = readState();
                return savedState == null ? o.put("missing", true).toString() : o.put("state", savedState).toString();
            }
            case "preserveState":
                new StateDisk(getFilesDir()).preserve();
                return o.put("ok", true).toString();
            case "saveState": writeState(a.getString("state")); return "{\"ok\":true}";
            case "pickImport": return launch(a.getInt("cb"), REQ_IMPORT, open(true));
            case "clearImport": wipe(importDir()); return null;
            case "saveBackup": {
                pendingBackup = a.getString("text"); pendingZip = null;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, a.optString("name", "lumen-backup.json"));
                return launch(a.getInt("cb"), REQ_SAVE, i);
            }
            case "saveZip": {
                // The spreadsheets, only when asked for, as one file.
                JSONArray files = a.getJSONArray("files");
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                try (java.util.zip.ZipOutputStream z = new java.util.zip.ZipOutputStream(bo)) {
                    for (int i = 0; i < files.length(); i++) {
                        z.putNextEntry(new java.util.zip.ZipEntry(files.getJSONObject(i).getString("name")));
                        z.write(files.getJSONObject(i).getString("text").getBytes(StandardCharsets.UTF_8));
                        z.closeEntry();
                    }
                }
                pendingZip = bo.toByteArray(); pendingBackup = null;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/zip");
                i.putExtra(Intent.EXTRA_TITLE, a.optString("name", "lumen-spreadsheets.zip"));
                return launch(a.getInt("cb"), REQ_SAVE, i);
            }
            case "openBackup": return launch(a.getInt("cb"), REQ_OPEN, open(false));
            case "haptic":
                ui.post(new Runnable() { @Override public void run() { if (web != null) web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); } });
                return null;
            case "logError": App.logError(this, "js: " + a.optString("msg")); return null;
            case "ringStatus": {
                boolean paired = RingLink.paired(this);
                o.put("paired", paired);
                o.put("pendingPair", !paired && Secrets.has(this, RingLink.KEY));
                o.put("keySaved", RingLink.read(this, "keySaved") != null);
                o.put("busy", ringBusy || RingLink.BUSY.get());
                String transfer = RingLink.read(this, "lastSync"), saved = RingLink.read(this, "savedSync");
                String bt = RingLink.read(this, "battery");
                if (saved != null) o.put("lastSync", Long.parseLong(saved));
                if (transfer != null && !transfer.equals(saved)) o.put("pendingTransfer", transfer);
                if (bt != null) o.put("battery", Integer.parseInt(bt));
                String hb = RingLink.read(this, "handback");
                if (hb != null) o.put("handback", Long.parseLong(hb));
                o.put("eventsUrl", ORIGIN + "/ring/events");
                if (BgScore.savedAt > 0) o.put("bgSaved", BgScore.savedAt);
                o.putOpt("zoneSeen", Background.zoneSeen(this));
                return o.toString();
            }
            case "ringChecks": {
                // What setup can honestly check by itself: Bluetooth on, Lumen's own permission, and whether the phone
                // still holds a pairing that looks like a ring (by its saved address or its name). Never a scan.
                boolean perm = hasRingPermissions();
                android.bluetooth.BluetoothManager bm = (android.bluetooth.BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
                android.bluetooth.BluetoothAdapter ad = bm == null ? null : bm.getAdapter();
                boolean on = false;
                try { on = ad != null && ad.isEnabled(); } catch (RuntimeException ignored) { }
                o.put("perm", perm);
                o.put("bt", on);
                if (perm && on) {
                    try {
                        String saved = RingLink.read(this, "address"), maker = "o" + "ura";
                        int n = 0;
                        for (android.bluetooth.BluetoothDevice d : ad.getBondedDevices()) {
                            String name = d.getName(), low = name == null ? "" : name.toLowerCase(Locale.ROOT);
                            if (d.getAddress().equalsIgnoreCase(saved) || low.contains(maker) || low.contains("ring")) n++;
                        }
                        o.put("bonded", n);
                    } catch (RuntimeException ignored) { }
                }
                return o.toString();
            }
            // 0.122: Android's own "turn on Bluetooth?" question over Lumen, one tap. It needs the Nearby devices permission.
            case "ringBtOn": {
                android.bluetooth.BluetoothManager bm = (android.bluetooth.BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
                android.bluetooth.BluetoothAdapter ad = bm == null ? null : bm.getAdapter();
                if (ad == null) return "{\"ok\":false,\"error\":\"This phone has no Bluetooth.\"}";
                if (ad.isEnabled()) return "{\"ok\":true}";
                if (!hasRingPermissions()) return "{\"ok\":false}";
                return launch(a.getInt("cb"), REQ_BTON, new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE));
            }
            // Only for a permission that was refused: once Android has stopped asking, its settings page is the way in.
            case "ringAllow": {
                final boolean ask = hasRingPermissions() || shouldShowRequestPermissionRationale(Manifest.permission.BLUETOOTH_SCAN)
                        || shouldShowRequestPermissionRationale(Manifest.permission.BLUETOOTH_CONNECT);
                if (ask) return "{\"ok\":true}";
                ui.post(new Runnable() { @Override public void run() {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
                    catch (Exception e) { App.logError(MainActivity.this, "app settings: " + e); }
                } });
                return "{\"ok\":true,\"opened\":true}";
            }
            case "openBluetooth": {
                ui.post(new Runnable() { @Override public void run() {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS)); }
                    catch (Exception e) { App.logError(MainActivity.this, "bluetooth settings: " + e); }
                } });
                return "{\"ok\":true}";
            }
            // 0.79: the support screen's "Call 988" and "Text 988". Opens the dialer or a new message with the number
            // filled in; no call is placed and nothing is sent until the person does it. Only these numbers.
            case "dial": {
                final String to = a.optString("to", ""), how = a.optString("how", "call");
                if (!to.equals("988") && !to.equals("911")) throw new IllegalArgumentException("Not a help line");
                final boolean[] failed = { false };
                final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
                ui.post(new Runnable() { @Override public void run() {
                    try {
                        startActivity("text".equals(how) ? new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + to)) : new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + to)));
                    } catch (Exception e) { failed[0] = true; App.logError(MainActivity.this, "dial: " + e); }
                    done.countDown();
                } });
                // Wait for the answer (this runs on the bridge's own thread): when no phone or messages app opens,
                // the page must say how to reach the line by hand rather than leave the button doing nothing.
                try { done.await(1500, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                return failed[0] ? "{\"ok\":false}" : "{\"ok\":true}";
            }
            case "openAppInfo": {
                final String pkg = a.optString("pkg", "");
                if (!pkg.matches("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")) throw new IllegalArgumentException("Not an app");
                ui.post(new Runnable() { @Override public void run() {
                    try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg))); }
                    catch (Exception e) {
                        App.logError(MainActivity.this, "app info: " + e);
                        try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS)); } catch (Exception ignored) { }
                    }
                } });
                return "{\"ok\":true}";
            }
            case "ringPair": return ring(a.getInt("cb"), RING_PAIR);
            case "ringSync": return ring(a.getInt("cb"), RING_SYNC);
            // Distance for the cardio fitness estimate: asked for only when the owner turns that on.
            case "locAsk": {
                final int cb = a.getInt("cb");
                if (Track.allowed(this)) { callback(cb, "{\"ok\":true,\"allowed\":true}"); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() { locCb = cb; requestPermissions(new String[]{ Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, REQ_LOC); } });
                return "{\"pending\":true}";
            }
            // 0.51: a workout or breathing session in progress, with live heart rate from the ring.
            case "liveStart": {
                // 0.133.9: a sync under way no longer costs a workout its heart rate. Live waits for it, also with the screen off.
                // A chest strap the owner chose comes before the ring (Strap.java); lifting uses only the strap, so `ring` is off there.
                String sid = a.optString("strap", "");
                final String strap = android.bluetooth.BluetoothAdapter.checkBluetoothAddress(sid) ? sid : null;
                boolean ring = a.optBoolean("ring", true) && RingLink.paired(this), hr = a.optBoolean("hr") && (ring || strap != null), may = hasRingPermissions();
                return Live.start(getApplicationContext(), a.optString("title", "Workout"), a.optLong("t0", System.currentTimeMillis()), hr && may, hr && !may ? "Allow Nearby devices for Lumen in Android's settings." : null, a.has("act") ? new int[]{ a.optInt("act"), a.optInt("rest"), a.optInt("max") } : null, a.optBoolean("gps"), a.optBoolean("again"), strap, ring, a.optInt("goal", 0)).toString();
            }
            // A strap to choose, or the lost ring: what is in reach and how near (Near.java). Android asks for Nearby devices first.
            case "nearStart": {
                final boolean ring = a.optBoolean("ring");
                final int cb = a.getInt("cb");
                if (hasRingPermissions()) { Near.start(getApplicationContext(), ring); callback(cb, "{\"ok\":true}"); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() {
                    if (afterPerm != null) { callback(cb, "{\"ok\":false,\"error\":\"Android is already asking\"}"); return; }
                    permCb = cb;
                    afterPerm = new Runnable() { @Override public void run() { Near.start(getApplicationContext(), ring); callback(cb, "{\"ok\":true}"); } };
                    try { requestPermissions(new String[]{ Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT }, REQ_PERM); }
                    catch (RuntimeException e) { afterPerm = null; callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "nearTake": return Near.take(RingLink.read(this, "address")).toString();
            case "nearStop": Near.stop(); return "{\"ok\":true}";
            case "liveTake": return Live.take(a.optInt("from", 0), a.optInt("fromFix", 0)).toString();
            case "livePause": Live.goal(getApplicationContext(), a.optInt("goal", 0)); Live.pause(getApplicationContext(), a.optBoolean("paused"), a.optBoolean("ended"), a.optLong("t0", System.currentTimeMillis())); return "{\"ok\":true}";
            // The timed mile: buzz at this distance, and keep the screen on while the pace coach is showing.
            case "liveGoal": Track.goal(a.optDouble("m", 0)); return "{\"ok\":true}";
            case "screenOn": {
                final boolean on = a.optBoolean("on");
                ui.post(new Runnable() { @Override public void run() {
                    if (on) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } });
                return "{\"ok\":true}";
            }
            case "liveEnd": return Live.end(getApplicationContext()).toString();
            // 0.60: the rest between strength sets, kept as an alarm so it buzzes with the screen off.
            case "restSet": Rest.set(getApplicationContext(), a); return null;
            case "restActs": return Rest.takeActs(getApplicationContext()).toString();
            case "ringHandBack": return ring(a.getInt("cb"), RING_HANDBACK);
            case "ringSaved": {
                // Only acknowledge the exact transfer the WebView has finished processing.
                final String transfer = a.getString("transfer");
                synchronized (this) {
                    if (ringBusy || RingLink.BUSY.get() || !transfer.equals(RingLink.read(this, "lastSync")))
                        throw new IOException("Ring readings changed. Tap Sync now to retry.");
                    RingLink.write(this, "savedSync", transfer);
                    RingLink.saving(false);
                    RingHold.end(false);
                    if (a.optBoolean("prune")) {
                        try { ringExec.execute(new Runnable() {
                            @Override public void run() {
                                try { synchronized (MainActivity.this) {
                                    if (!ringBusy && transfer.equals(RingLink.read(MainActivity.this, "lastSync")))
                                        RingLink.pruneSyncedEvents(MainActivity.this);
                                } } catch (Exception e) { App.logError(MainActivity.this, "ring cleanup: " + e.getMessage()); }
                            }
                        }); } catch (RuntimeException e) { App.logError(this, "ring cleanup: " + e.getMessage()); }
                    }
                }
                return "{\"ok\":true}";
            }
            case "ringKeySave": {
                // The key goes straight from the phone's keystore to the file the owner picks. It never
                // passes through the web page, the state file, the folder export or the GitHub export.
                String hex = Secrets.get(this, RingLink.KEY);
                if (hex == null) throw new IllegalStateException("There is no ring key to save yet.");
                JSONObject k = new JSONObject();
                k.put("lumenRingKey", 1);
                k.put("key", hex);
                String ad = RingLink.read(this, "address");
                if (ad != null) k.put("address", ad);
                k.put("savedAt", App.stamp());
                pendingBackup = k.toString();
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, "lumen-ring-key.json");
                return launch(a.getInt("cb"), REQ_KEYSAVE, i);
            }
            case "ringKeyRestore": {
                if (Secrets.works(this, RingLink.KEY)) throw new IllegalStateException("Lumen already has a key for a ring.");
                return launch(a.getInt("cb"), REQ_KEYOPEN, open(false));
            }
            case "shareText": {
                // Plain text the owner chose to share (the appointment summary) goes to whichever app they pick.
                String text = a.optString("text", "");
                if (text.isEmpty()) throw new IllegalStateException("Nothing to share.");
                if (text.length() > 60000) text = text.substring(0, 60000);
                final Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_SUBJECT, a.optString("subject", "Lumen")).putExtra(Intent.EXTRA_TEXT, text);
                ui.post(new Runnable() { @Override public void run() {
                    try { startActivity(Intent.createChooser(share, "Share")); }
                    catch (Exception e) { App.logError(MainActivity.this, "share: " + e); }
                } });
                return "{\"ok\":true}";
            }
            case "shareFile": {
                // Share with AI: one text file, offered to whichever app the owner picks. That app gets to read this file only.
                sendFile(ShareFile.write(this, a.getString("name"), a.getString("text")), a.optString("subject", "Lumen"), "Share with AI");
                return "{\"ok\":true}";
            }
            case "shareFileClear": ShareFile.clear(this, 0); return "{\"ok\":true}";
            case "ringLogShare":
            case "ringLogSave": {
                // The ring log (steps, status codes, message kinds; no key, no readings) as one text file: to whichever
                // app the owner picks, or saved where they choose. The trace keeps itself under about 200 KB.
                String log = RingLink.read(this, "trace.txt");
                // 0.68: the page adds a summary of what the ring sent hour by hour (counts and sleep windows only).
                String extra = a.optString("extra", "");
                if ((log == null || log.isEmpty()) && extra.isEmpty()) throw new IllegalStateException("The ring log is empty so far.");
                if (log == null) log = "";
                if (!extra.isEmpty()) log = extra + "\n\n" + log;
                log = "Lumen " + BuildConfig.VERSION + " ring log\n" + log;
                String name = "lumen-ring-log-" + new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date()) + ".txt";
                if (method.equals("ringLogSave")) {
                    pendingBackup = log; pendingZip = null;
                    return launch(a.getInt("cb"), REQ_SAVE, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("text/plain").putExtra(Intent.EXTRA_TITLE, name));
                }
                sendFile(ShareFile.write(this, name, log), "Lumen ring log", "Share the ring log");
                return "{\"ok\":true}";
            }
            case "ringReadingsSave": {
                // What the ring sent over the last two weeks, in full, as one zip saved where the owner chooses. Only ever by
                // that tap: it is how a night Lumen reads wrong can be worked out again. No key goes in.
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                int n = RingLink.readings(this, bo, 14);
                if (n == 0) throw new IllegalStateException("No ring readings on this phone yet.");
                pendingZip = bo.toByteArray(); pendingBackup = null;
                return launch(a.getInt("cb"), REQ_SAVE, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/zip").putExtra(Intent.EXTRA_TITLE, "lumen-ring-readings-" + new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date()) + ".zip"));
            }
            case "ringForget": {
                synchronized (this) {
                    if (ringBusy) throw new IllegalStateException("The ring is busy. Try again in a moment.");
                    RingLink.forget(this);
                }
                return "{\"ok\":true}";
            }
            // The records are about to be replaced or deleted: the next folder write keeps a copy of what is there first.
            case "keepExport": { JSONObject st = settings(); st.put("keepNext", true); saveSettings(st); return "{\"ok\":true}"; }
            case "exportFolder": {
                // auto: the quiet write after each change. It never opens the folder picker.
                final JSONArray files = a.getJSONArray("files");
                final int cb = a.getInt("cb");
                String tree = settings().optString("tree", "");
                if (!a.optBoolean("pick") && !tree.isEmpty() && hasTreeAccess(Uri.parse(tree), true)) {
                    final Uri t = Uri.parse(tree);
                    Steady.run(this, io, "Saving your export", new Runnable() { @Override public void run() { writeExport(cb, t, files, false); } });
                    return "{\"pending\":true}";
                }
                if (a.optBoolean("auto")) { callback(cb, "{\"ok\":false,\"noFolder\":true}"); return "{\"pending\":true}"; }
                pendingExport = files;
                return launch(cb, REQ_TREE, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE));
            }
            case "setReminders": return Phone.setReminders(this, a.getJSONArray("items"), a.optInt("bundle", 5)) ? "{\"ok\":true}" : "{\"ok\":true,\"held\":true}";
            case "remindersShown": return o.put("keys", Phone.shown(this)).toString();
            case "remindersClear": Phone.clear(this, a.getJSONArray("keys")); return "{\"ok\":true}";
            case "setWidget": return Phone.setWidget(this, a.getJSONObject("data")) ? "{\"ok\":true}" : "{\"ok\":true,\"held\":true}";
            case "takeActions": o.put("items", Phone.takeActions(this)); return o.toString();
            case "ackActions": Phone.ackActions(this, a.getJSONArray("ids")); return "{\"ok\":true}";
            case "notifyStatus": o.put("granted", checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED); return o.toString();
            case "notifyAsk": {
                ui.post(new Runnable() { @Override public void run() {
                    if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                        requestPermissions(new String[]{ Manifest.permission.POST_NOTIFICATIONS }, REQ_NOTIFY);
                } });
                return "{\"ok\":true}";
            }
            // Android asks about notifications twice at most, and never about a kind switched off: this is its own page for them.
            case "notifyOpen": {
                final String kind = a.optString("kind", "");
                ui.post(new Runnable() { @Override public void run() {
                    boolean one = kind.matches("[a-z]{2,12}") && getSystemService(android.app.NotificationManager.class).getNotificationChannel(kind) != null;
                    Intent i = new Intent(one ? android.provider.Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS : android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                    if (one) i.putExtra(android.provider.Settings.EXTRA_CHANNEL_ID, kind);
                    try { startActivity(i); } catch (Exception e) { App.logError(MainActivity.this, "notification settings: " + e); }
                } });
                return "{\"ok\":true}";
            }
            case "vaultStatus": o.put("set", Vault.ready(this)); return o.toString();
            case "vaultSet": {
                final int cb = a.getInt("cb"); final String pass = a.getString("pass");
                io.execute(new Runnable() { @Override public void run() {
                    try { Vault.setPass(MainActivity.this, pass); callback(cb, "{\"ok\":true}"); } catch (Exception e) { callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "vaultClear": Vault.clear(this); return "{\"ok\":true}";
            case "vaultSave": {
                pendingBackup = Vault.seal(this); pendingZip = null;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/octet-stream");
                i.putExtra(Intent.EXTRA_TITLE, Vault.NAME);
                return launch(a.getInt("cb"), REQ_SAVE, i);
            }
            case "vaultOpen": {
                vaultPass = a.getString("pass");
                return launch(a.getInt("cb"), REQ_VOPEN, open(false));
            }
            case "bgSet": Background.set(this, a.getJSONObject("cfg")); return "{\"ok\":true}";
            case "bgStatus": return Background.status(this).toString();
            case "moveAsk": {
                final int cb = a.getInt("cb");
                if (checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") == PackageManager.PERMISSION_GRANTED) { callback(cb, Background.status(this).put("ok", true).toString()); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() { moveCb = cb; requestPermissions(new String[]{ "android.permission.ACTIVITY_RECOGNITION" }, REQ_MOVE); } });
                return "{\"pending\":true}";
            }
            case "githubGet": {
                JSONObject st = settings();
                o.put("net", st.optBoolean("net", false));
                o.put("owner", st.optString("ghOwner", ""));
                o.put("repo", st.optString("ghRepo", ""));
                o.put("branch", st.optString("ghBranch", "main"));
                o.put("dir", st.optString("ghDir", "lumen"));
                o.put("hasToken", Secrets.has(this, "github_token"));
                o.put("folder", st.optString("treeName", ""));
                return o.toString();
            }
            case "githubSet": {
                JSONObject st = settings();
                if (a.has("net")) st.put("net", a.getBoolean("net"));
                if (a.has("owner")) st.put("ghOwner", a.getString("owner").trim());
                if (a.has("repo")) st.put("ghRepo", a.getString("repo").trim());
                if (a.has("branch")) st.put("ghBranch", a.getString("branch").trim());
                if (a.has("dir")) st.put("ghDir", a.getString("dir").trim());
                if (a.has("token")) Secrets.put(this, "github_token", a.getString("token").trim());
                saveSettings(st);
                return "{\"ok\":true}";
            }
            case "githubPush": {
                final JSONObject st = settings();
                if (!st.optBoolean("net", false)) throw new IllegalStateException("Turn on internet for GitHub export first.");
                final JSONArray files = a.getJSONArray("files");
                final String msg = a.optString("message", "Lumen export");
                final int cb = a.getInt("cb");
                Steady.run(this, net, "Sending your export to GitHub", new Runnable() {
                    @Override public void run() {
                        try {
                            GitHubExport.Result r = GitHubExport.push(st.optString("ghOwner"), st.optString("ghRepo"), st.optString("ghBranch", "main"),
                                st.optString("ghDir", "lumen"), Secrets.get(MainActivity.this, "github_token"), files, msg);
                            JSONObject res = new JSONObject(); res.put("ok", true); res.put("files", r.files); res.put("repo", r.repo); res.put("unchanged", r.unchanged);
                            callback(cb, res.toString());
                        } catch (Exception e) { App.logError(MainActivity.this, "github: " + e.getMessage()); callback(cb, err(e)); }
                    }
                });
                return "{\"pending\":true}";
            }
            case "hcStatus": return HealthImport.status(this).toString();
            case "hcAsk": {
                final int cb = a.getInt("cb");
                if (!HealthImport.available(this)) { callback(cb, HealthImport.status(this).put("ok", true).toString()); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() {
                    List<String> miss = HealthImport.missing(MainActivity.this);
                    if (miss.isEmpty()) { try { callback(cb, HealthImport.status(MainActivity.this).put("ok", true).toString()); } catch (Exception e) { callback(cb, err(e)); } return; }
                    hcCb = cb;
                    requestPermissions(miss.toArray(new String[0]), REQ_HC);
                } });
                return "{\"pending\":true}";
            }
            case "hcWriteAsk": {
                final int cb = a.getInt("cb");
                if (!HealthImport.available(this) || HealthWrite.allowed(this)) { callback(cb, HealthImport.status(this).put("ok", true).toString()); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() { hcCb = cb; requestPermissions(new String[]{ HealthWrite.PERM }, REQ_HC); } });
                return "{\"pending\":true}";
            }
            case "hcWriteAllAsk": {
                final int cb = a.getInt("cb");
                if (!HealthImport.available(this)) { callback(cb, HealthImport.status(this).put("ok", true).toString()); return "{\"pending\":true}"; }
                ui.post(new Runnable() { @Override public void run() {
                    List<String> miss = HealthWrite.missing(MainActivity.this);
                    if (miss.isEmpty()) { try { callback(cb, HealthImport.status(MainActivity.this).put("ok", true).toString()); } catch (Exception e) { callback(cb, err(e)); } return; }
                    hcCb = cb;
                    requestPermissions(miss.toArray(new String[0]), REQ_HC);
                } });
                return "{\"pending\":true}";
            }
            case "hcWriteAll": {
                final int cb = a.getInt("cb");
                final JSONArray items = a.optJSONArray("items"), del = a.optJSONArray("del");
                Steady.run(this, io, "Sharing with Health Connect", new Runnable() { @Override public void run() {
                    try { callback(cb, HealthWrite.syncAll(MainActivity.this, items, del).toString()); } catch (Exception e) { callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "hcWriteSync": {
                final int cb = a.getInt("cb");
                final JSONArray items = a.optJSONArray("items"), del = a.optJSONArray("del");
                Steady.run(this, io, "Sharing with Health Connect", new Runnable() { @Override public void run() {
                    try { callback(cb, HealthWrite.sync(MainActivity.this, items, del).toString()); } catch (Exception e) { callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "hcOpen": {
                ui.post(new Runnable() { @Override public void run() {
                    try {
                        Intent i = new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS");
                        i.putExtra(Intent.EXTRA_PACKAGE_NAME, getPackageName());
                        startActivity(i);
                    } catch (Exception e) {
                        try { startActivity(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS")); } catch (Exception ignored) { }
                    }
                } });
                return "{\"ok\":true}";
            }
            case "hcRead": {
                final int cb = a.getInt("cb"), years = a.optInt("years", 10), days = a.optInt("days", 0);
                Steady.run(this, io, "Reading Health Connect", new Runnable() { @Override public void run() {
                    try {
                        HealthImport.Progress quiet = new HealthImport.Progress() { @Override public void say(String m) { } };
                        JSONObject r = days > 0 ? HealthImport.readDays(MainActivity.this, days, quiet) : HealthImport.read(MainActivity.this, years, new HealthImport.Progress() {
                            @Override public void say(String m) {
                                final String js = "window.Lumen && Lumen.hcProgress && Lumen.hcProgress(" + JSONObject.quote(m) + ")";
                                ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
                            }
                        });
                        callback(cb, r.toString());
                    } catch (Exception e) { App.logError(MainActivity.this, "hc: " + e); callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            // Online food lookup is on unless the person turned it off (the owner asked for it on, Dec 12).
            case "voiceListen": {
                // The phone's own speech input (offline where it can). Lumen gets only the words back.
                Intent vi = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    .putExtra(RecognizerIntent.EXTRA_PROMPT, "Say what you had or did");
                if (vi.resolveActivity(getPackageManager()) == null) { callback(a.getInt("cb"), "{\"ok\":false,\"error\":\"none\"}"); return "{\"pending\":true}"; }
                return launch(a.getInt("cb"), REQ_VOICE, vi);
            }
            case "foodGet": { JSONObject st = settings(); o.put("net", st.optBoolean("foodNet", true)); o.put("ownKey", st.optString("fdcKey", "").length() > 0);
                o.put("fatsecret", st.optString("fsKey", "").length() > 0 && st.optString("fsSecret", "").length() > 0); return o.toString(); }
            case "foodSet": {
                JSONObject st = settings();
                if (a.has("net")) st.put("foodNet", a.getBoolean("net"));
                if (a.has("fdcKey")) { String k = a.getString("fdcKey").trim(); if (!k.matches("[A-Za-z0-9]{0,64}")) throw new IllegalArgumentException("That key doesn't look right."); st.put("fdcKey", k); }
                for (String f : new String[] { "fsKey", "fsSecret" }) if (a.has(f)) { String k = a.getString(f).trim(); if (!k.matches("[A-Za-z0-9]{0,64}")) throw new IllegalArgumentException("That key doesn't look right."); st.put(f, k); }
                saveSettings(st); return "{\"ok\":true}";
            }
            case "foodSearch": {
                if (!settings().optBoolean("foodNet", true)) throw new IllegalStateException("Online food lookup is off.");
                final String q = a.getString("q");
                final FoodLookup.Keys keys = foodKeys();
                final int cb = a.getInt("cb");
                food.execute(new Runnable() { @Override public void run() {
                    try { callback(cb, FoodLookup.search(q, keys).toString()); }
                    catch (Exception e) { App.logError(MainActivity.this, "food search: " + e.getMessage()); callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "foodDetail": {
                if (!settings().optBoolean("foodNet", true)) throw new IllegalStateException("Online food lookup is off.");
                final String id = a.getString("id"), serving = a.optString("serving", "");
                final FoodLookup.Keys keys = foodKeys();
                final int cb = a.getInt("cb");
                food.execute(new Runnable() { @Override public void run() {
                    try { callback(cb, FoodLookup.detail(id, keys, serving).toString()); }
                    catch (Exception e) { App.logError(MainActivity.this, "food detail: " + e.getMessage()); callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            case "foodLookup": {
                if (!settings().optBoolean("foodNet", true)) throw new IllegalStateException("Online food lookup is off.");
                final String code = a.getString("code");
                if (!code.matches("\\d{6,14}")) throw new IllegalArgumentException("That doesn't look like a food barcode.");
                final int cb = a.getInt("cb");
                food.execute(new Runnable() { @Override public void run() {
                    try { callback(cb, FoodLookup.lookup(code).toString()); }
                    catch (Exception e) { App.logError(MainActivity.this, "food: " + e.getMessage()); callback(cb, err(e)); }
                } });
                return "{\"pending\":true}";
            }
            default: throw new IllegalArgumentException("unknown method " + method);
        }
    }

    /* ---------- settings (plain, no secrets) ---------- */
    private FoodLookup.Keys foodKeys() {
        JSONObject st = settings();
        return new FoodLookup.Keys(st.optString("fdcKey", ""), st.optString("fsKey", ""), st.optString("fsSecret", ""));
    }
    private JSONObject settings() { return App.settings(this); }
    private void saveSettings(JSONObject o) throws IOException { App.saveSettings(this, o); }

    /* ---------- ring ---------- */
    private static final int RING_SYNC = 0, RING_PAIR = 1, RING_HANDBACK = 2;
    private String ring(final int cb, final int what) {
        final boolean pair = what == RING_PAIR;
        synchronized (this) {
            if (ringBusy) { callback(cb, "{\"ok\":false,\"error\":\"The ring is already busy.\"}"); return "{\"pending\":true}"; }
            ringBusy = true; RingLink.syncing = true; // Reserve the request before asking for permissions.
        }
        final Runnable job = new Runnable() {
            @Override public void run() {
                RingHold.begin(MainActivity.this);
                try { ringExec.execute(new Runnable() {
                    @Override public void run() {
                        boolean saving = false;
                        RingLink link = new RingLink(MainActivity.this, new RingLink.Progress() {
                            @Override public void step(String msg) { ringProgress(msg); }
                        });
                        JSONObject res = new JSONObject();
                        RingLink.trace(MainActivity.this, "=== " + (pair ? "Pair" : what == RING_HANDBACK ? "Hand back" : "Sync") + " · Lumen " + BuildConfig.VERSION + " · " + android.os.Build.MODEL + " · Android API " + android.os.Build.VERSION.SDK_INT);
                        try {
                            res.put("ok", true);
                            if (pair) { res.put("battery", link.pair()); saving = true; closeUnusedRingLink(); }
                            else if (what == RING_HANDBACK) link.handBack();
                            else {
                                // 0.75: the sync right after a pairing carries on over the link pairing left open.
                                RingLink kept = RingLink.takeWarm();
                                RingLink.SyncResult r = (kept != null ? kept : link).sync();
                                res.put("events", r.events);
                                res.put("battery", r.battery);
                                saving = true;
                            }
                            res.put("eventsUrl", ORIGIN + "/ring/events");
                        } catch (Exception e) {
                            App.logError(MainActivity.this, (pair ? "pair: " : what == RING_HANDBACK ? "hand back: " : "sync: ") + e);
                            RingLink.trace(MainActivity.this, "FAILED: " + e.getMessage());
                            try { res.put("ok", false); res.put("error", e.getMessage() != null ? e.getMessage() : e.toString()); } catch (Exception ignored) { }
                        } finally { RingLink.saving(saving); ringBusy = false; RingLink.syncing = false; RingHold.end(saving); }
                        callback(cb, res.toString());
                    }
                }); } catch (RuntimeException e) { ringBusy = false; RingLink.syncing = false; RingHold.end(false); callback(cb, err(e)); }
            }
        };
        ui.post(new Runnable() {
            @Override public void run() {
                String[] perms = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT };
                if (hasRingPermissions()) { job.run(); return; }
                afterPerm = job; permCb = cb;
                try { requestPermissions(perms, REQ_PERM); }
                catch (RuntimeException e) { afterPerm = null; ringBusy = false; RingLink.syncing = false; callback(cb, err(e)); }
            }
        });
        return "{\"pending\":true}";
    }

    /* A pairing leaves its link to the ring open for the sync the page starts next. Should that sync not come, the
       link is closed after ten seconds. Queued behind whatever the ring is doing, so it never cuts into a sync. */
    private void closeUnusedRingLink() {
        ui.postDelayed(new Runnable() {
            @Override public void run() {
                try { ringExec.execute(new Runnable() { @Override public void run() { RingLink.dropWarm(); } }); }
                catch (RuntimeException e) { RingLink.dropWarm(); }
            }
        }, 10000);
    }

    /* Put back a key saved with ringKeySave. The ring is not marked paired here: the app then
       resumes setup, which signs in to the ring with this key before anything shows as paired. */
    private void restoreRingKey(String text) throws Exception {
        JSONObject k;
        try { k = new JSONObject(text); } catch (Exception e) { throw new IOException("That file is not a Lumen ring key."); }
        String hex = k.optString("key", "").trim().toLowerCase(Locale.ROOT);
        if (k.optInt("lumenRingKey") != 1 || !hex.matches("[0-9a-f]{32}")) throw new IOException("That file is not a Lumen ring key.");
        synchronized (this) {
            if (ringBusy) throw new IOException("The ring is busy. Try again in a moment.");
            if (Secrets.works(this, RingLink.KEY)) throw new IOException("Lumen already has a key for a ring.");
            String ad = k.optString("address", "");
            if (android.bluetooth.BluetoothAdapter.checkBluetoothAddress(ad)) RingLink.write(this, "address", ad);
            RingLink.write(this, "keySaved", String.valueOf(System.currentTimeMillis()));
            Secrets.put(this, RingLink.KEY, hex);
        }
    }

    private boolean hasRingPermissions() {
        return checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    private void ringProgress(String msg) {
        final String js = "window.Lumen && Lumen.ringProgress(" + JSONObject.quote(msg) + ")";
        ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(js, null); } });
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        super.onRequestPermissionsResult(req, perms, results);
        if (req == REQ_CAM) {
            android.webkit.PermissionRequest r = camReq; camReq = null;
            if (r != null) {
                if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) r.grant(new String[]{ android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                else r.deny();
            }
            return;
        }
        if (req == REQ_LOC) {
            int cb = locCb; locCb = -1;
            if (cb >= 0) callback(cb, "{\"ok\":true,\"allowed\":" + Track.allowed(this) + "}");
            return;
        }
        if (req == REQ_MOVE) {
            int cb = moveCb; moveCb = -1;
            if (cb >= 0) { try { callback(cb, Background.status(this).put("ok", true).toString()); } catch (Exception e) { callback(cb, err(e)); } }
            return;
        }
        if (req == REQ_HC) {
            int cb = hcCb; hcCb = -1;
            if (cb >= 0) {
                try { callback(cb, HealthImport.status(this).put("ok", true).toString()); } catch (Exception e) { callback(cb, err(e)); }
            }
            return;
        }
        if (req != REQ_PERM) return;
        Runnable job = afterPerm; afterPerm = null;
        if (job == null) return;
        if (hasRingPermissions()) job.run();
        else {
            ringBusy = false; RingLink.syncing = false;
            callback(permCb, "{\"ok\":false,\"error\":\"Allow Nearby devices for Lumen and retry. If Android doesn't ask again, open Settings → Apps → Lumen → Permissions.\"}");
        }
    }

    /* ---------- export to a folder ---------- */
    private boolean hasTreeAccess(Uri tree, boolean write) {
        for (android.content.UriPermission p : getContentResolver().getPersistedUriPermissions())
            if (p.getUri().equals(tree) && (write ? p.isWritePermission() : p.isReadPermission())) return true;
        return false;
    }

    /* 0.59 removed the old Habits app import. Let go of the folder it was allowed to read, once. */
    private void dropHabitsFolder() {
        try {
            JSONObject st = settings();
            if (!st.has("habitsTree") && !st.has("habitsName")) return;
            String old = st.optString("habitsTree", "");
            if (!old.isEmpty() && !old.equals(st.optString("tree", ""))) {
                try { getContentResolver().releasePersistableUriPermission(Uri.parse(old), Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            }
            st.remove("habitsTree"); st.remove("habitsName");
            saveSettings(st);
        } catch (Exception e) { App.logError(this, "habits folder: " + e); }
    }

    private static String treeName(Uri tree) {
        String tid = DocumentsContract.getTreeDocumentId(tree);
        String n = tid.contains(":") ? tid.substring(tid.indexOf(':') + 1) : tid;
        return n.isEmpty() ? "Internal storage" : n;
    }

    /* fresh: a folder just chosen. A Lumen file already in it may be the only copy of an older phone's records, so it is
       copied to a name of its own before this phone's file takes its place. If that fails, nothing is written there.
       The same for the sealed copy, which may hold the only key to the ring, and after the records here were deleted or
       replaced (keepExport). */
    private void writeExport(int cb, Uri tree, JSONArray files, boolean fresh) {
        try {
            if (files == null) throw new IOException("Nothing to export");
            Uri dirDoc = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            Map<String, Uri> existing = new HashMap<>();
            Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            try (android.database.Cursor c = getContentResolver().query(kids, new String[]{ DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                while (c != null && c.moveToNext()) existing.put(c.getString(1), DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)));
            }
            String kept = null;
            boolean keep = fresh || settings().optBoolean("keepNext");
            if (keep) {
                List<String> names = new ArrayList<>();
                for (int i = 0; i < files.length(); i++) names.add(files.getJSONObject(i).getString("name"));
                if (Vault.has(this)) names.add(Vault.NAME);
                try { kept = Keep.copies(new Folder(dirDoc, existing), names, new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date())); }
                catch (Exception e) {
                    JSONObject st = settings(); st.remove("tree"); st.remove("treeName"); saveSettings(st);
                    throw new IOException("This folder already has a Lumen file, and Lumen couldn't keep a copy of it. Choose an empty folder.");
                }
            }
            // One file the folder won't take doesn't keep the others, or the sealed copy below, from being written.
            Exception bad = null;
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.getJSONObject(i);
                String name = f.getString("name");
                try {
                    Uri doc = existing.get(name);
                    if (doc == null) doc = DocumentsContract.createDocument(getContentResolver(), dirDoc, f.optString("mime", "text/plain"), name);
                    if (doc == null) throw new IOException("Could not create " + name);
                    try (OutputStream os = getContentResolver().openOutputStream(doc, "wt")) {
                        if (os == null) throw new IOException("Could not write " + name);
                        os.write(f.getString("text").getBytes(StandardCharsets.UTF_8));
                    }
                } catch (IOException | RuntimeException e) { if (bad == null) bad = e; }
            }
            JSONObject res = new JSONObject();
            res.put("ok", true);
            // The sealed copy rides along with every folder write once a passphrase is set.
            if (Vault.has(this)) {
                try {
                    Uri doc = existing.get(Vault.NAME);
                    if (doc == null) doc = DocumentsContract.createDocument(getContentResolver(), dirDoc, "application/octet-stream", Vault.NAME);
                    if (doc == null) throw new IOException("Could not create " + Vault.NAME);
                    try (OutputStream os = getContentResolver().openOutputStream(doc, "wt")) { os.write(Vault.seal(this).getBytes(StandardCharsets.UTF_8)); }
                    res.put("vault", true);
                } catch (Exception e) { App.logError(this, "vault: " + e); res.put("vaultError", e.getMessage()); }
            }
            if (bad != null) throw bad;
            if (keep) { JSONObject st = settings(); st.remove("keepNext"); saveSettings(st); }
            res.put("files", files.length());
            if (kept != null) res.put("kept", kept);
            res.put("folder", settings().optString("treeName", "the folder"));
            callback(cb, res.toString());
        } catch (Exception e) { App.logError(this, "export: " + e); callback(cb, err(e)); }
    }

    /* The chosen folder, as Keep sees it. */
    private final class Folder implements Keep.Place {
        private final Uri dir; private final Map<String, Uri> existing;
        Folder(Uri dir, Map<String, Uri> existing) { this.dir = dir; this.existing = existing; }
        @Override public boolean has(String name) { return existing.containsKey(name); }
        @Override public byte[] read(String name) throws IOException {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            try (InputStream in = getContentResolver().openInputStream(existing.get(name))) {
                if (in == null) throw new IOException("Could not read " + name);
                copy(in, bo, 200L * 1024 * 1024);
            }
            return bo.toByteArray();
        }
        @Override public void make(String name, byte[] text) throws IOException {
            Uri doc = DocumentsContract.createDocument(getContentResolver(), dir, name.endsWith(".json") ? "application/json" : "application/octet-stream", name);
            if (doc == null) throw new IOException("Could not create " + name);
            try (OutputStream os = getContentResolver().openOutputStream(doc, "wt")) {
                if (os == null) throw new IOException("Could not write " + name);
                os.write(text);
            }
        }
    }

    private static Intent open(boolean multiple) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        if (multiple) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        return i;
    }

    private String launch(final int cb, final int req, final Intent i) {
        ui.post(new Runnable() {
            @Override public void run() {
                requestCb.put(req, cb);
                try { startActivityForResult(i, req); } catch (Exception e) { requestCb.remove(req); callback(cb, err(e)); }
            }
        });
        return "{\"pending\":true}";
    }

    /* 0.37: follow the phone's font size (Settings → Display → Font size), the way other apps do. Capped at 160%
       so the score tiles and tab bar still fit; below 100% it is left alone so nothing gets hard to read. */
    static int textZoom(android.content.res.Configuration c) {
        float f = c == null ? 1f : c.fontScale;
        if (!(f > 0)) f = 1f;
        return Math.round(Math.max(1f, Math.min(1.6f, f)) * 100);
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        if (web != null) web.getSettings().setTextZoom(textZoom(c));
    }
}
