package com.ev.lumen;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/* Keeps Lumen running while it reads the ring (0.130). Android stops an app in its tracks a few seconds after it leaves
   the screen, and the ring, hearing nothing, lets go: that is what ended a morning sync when another app was opened.
   A service for a connected device, started while Lumen is still on screen, is Android's way to finish such work. It
   needs no question to the owner. Android holds its small, silent notification back for the first ten seconds, so a
   short sync shows none, and without the notification permission it runs just the same. */
public final class RingHold extends Service {
    static final String CHANNEL = "ringsync";
    static final int ID = 7011;
    static final long MAX_MS = 15 * 60000L, SAVE_MS = 20000;

    private static final Handler ui = new Handler(Looper.getMainLooper());
    private static volatile boolean wanted = false, up = false;
    private static PowerManager.WakeLock awake;
    private static final Runnable limit = new Runnable() { @Override public void run() { stop(); } };
    private static Context app;

    /* Called just before the ring is read, with Lumen on screen and Nearby devices allowed. */
    static synchronized void begin(Context c) {
        app = c.getApplicationContext();
        wanted = true;
        ui.removeCallbacks(limit);
        ui.postDelayed(limit, MAX_MS);
        try {
            if (awake == null) {
                awake = app.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lumen:ring");
                awake.setReferenceCounted(false);
            }
            awake.acquire(MAX_MS);
        } catch (Exception e) { App.logError(app, "ring hold: " + e.getMessage()); }
        if (up) return;
        // Not allowed when Lumen has already left the screen: the read goes ahead, for as long as Android lets it.
        try { app.startForegroundService(new Intent(app, RingHold.class)); }
        catch (Exception e) { RingLink.trace(app, "  can't keep running in the background: " + e.getMessage()); }
    }
    /* The read is over. When it worked, the page still has to turn it into days: ringSaved ends the hold, or this does. */
    static synchronized void end(boolean saving) {
        ui.removeCallbacks(limit);
        if (saving) ui.postDelayed(limit, SAVE_MS); else stop();
    }
    private static synchronized void stop() {
        wanted = false;
        ui.removeCallbacks(limit);
        if (awake != null && awake.isHeld()) try { awake.release(); } catch (RuntimeException ignored) { }
        // A service told to stop before it has shown its notification takes Lumen down with it; it sees wanted is off and ends itself.
        if (up) try { app.stopService(new Intent(app, RingHold.class)); } catch (Exception ignored) { }
        up = false; // a sync that starts right after this one asks for the service afresh
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        synchronized (RingHold.class) {
            try {
                startForeground(ID, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                up = true;
            } catch (Exception e) { App.logError(this, "ring hold: " + e.getMessage()); wanted = false; }
            if (!wanted) stopSelf();
        }
        return START_NOT_STICKY;
    }
    @Override public void onDestroy() { synchronized (RingHold.class) { up = false; } super.onDestroy(); }

    private Notification note() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Ring sync", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mono)
            .setContentTitle("Syncing your ring")
            .setContentText("Keep it near your phone.")
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setOngoing(true)
            .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_DEFERRED)
            .setContentIntent(PendingIntent.getActivity(this, 11, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .build();
    }
}
