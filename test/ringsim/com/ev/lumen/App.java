package com.ev.lumen;
import android.content.Context;
import java.io.File;
/* Stand-in for the app's own helper class, with only what RingLink uses. */
final class App {
    static final java.util.List<String> errors = new java.util.ArrayList<String>();
    static String stamp() { return String.format(java.util.Locale.ROOT, "%8.2f", android.bluetooth.Sim.now() / 1000.0); }
    static synchronized void logError(Context c, String msg) { errors.add(msg); }
    static String readFile(File f) {
        try { return new String(java.nio.file.Files.readAllBytes(f.toPath()), java.nio.charset.StandardCharsets.UTF_8); }
        catch (Exception e) { return null; }
    }
}
