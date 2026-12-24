package com.ev.lumen;

import android.app.Application;
import android.content.Context;
import android.os.Build;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Steady.watch(this);
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        final File crash = new File(getFilesDir(), "crash.txt");
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override public void uncaughtException(Thread t, Throwable e) {
                try (PrintWriter w = new PrintWriter(new OutputStreamWriter(new FileOutputStream(crash), StandardCharsets.UTF_8))) {
                    w.println(stamp() + " Lumen " + BuildConfig.VERSION + " on " + Build.MODEL + " API " + Build.VERSION.SDK_INT + " thread " + t.getName());
                    e.printStackTrace(w);
                } catch (Throwable ignored) { }
                if (prev != null) prev.uncaughtException(t, e);
            }
        });
    }

    static String stamp() { return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).format(new Date()); }

    static synchronized void logError(Context c, String msg) {
        File f = new File(c.getFilesDir(), "errors.log");
        try {
            if (f.length() > 64 * 1024) { // keep the tail
                String all = readFile(f);
                try (Writer w = new OutputStreamWriter(new FileOutputStream(f), StandardCharsets.UTF_8)) { w.write(all.substring(all.length() / 2)); }
            }
            try (Writer w = new OutputStreamWriter(new FileOutputStream(f, true), StandardCharsets.UTF_8)) { w.write(stamp() + " " + msg + "\n"); }
        } catch (IOException ignored) { }
    }

    /* settings.json: the phone's own settings, kept out of the saved state and so out of every plain export. The food
       keys live here; only the encrypted backup carries them (Vault). One lock for every reader and writer. */
    private static final Object SETTINGS = new Object();
    static org.json.JSONObject settings(Context c) {
        synchronized (SETTINGS) {
            try { String t = readFile(new File(c.getFilesDir(), "settings.json")); return t == null ? new org.json.JSONObject() : new org.json.JSONObject(t); }
            catch (Exception e) { return new org.json.JSONObject(); }
        }
    }
    static void saveSettings(Context c, org.json.JSONObject o) throws IOException {
        synchronized (SETTINGS) {
            File tmp = new File(c.getFilesDir(), "settings.json.tmp");
            try (Writer w = new OutputStreamWriter(new FileOutputStream(tmp), StandardCharsets.UTF_8)) { w.write(o.toString()); }
            if (!tmp.renameTo(new File(c.getFilesDir(), "settings.json"))) throw new IOException("Could not save settings");
        }
    }

    static String readFile(File f) {
        if (!f.exists()) return null;
        try { return new String(readAll(new FileInputStream(f)), StandardCharsets.UTF_8); } catch (IOException e) { return null; }
    }

    static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536]; int r;
            while ((r = i.read(b)) > 0) o.write(b, 0, r);
            return o.toByteArray();
        }
    }
}
