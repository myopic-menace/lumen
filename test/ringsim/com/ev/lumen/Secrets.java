package com.ev.lumen;
import android.content.Context;
/* Stand-in for the app's key store. */
final class Secrets {
    static final java.util.Map<String, String> kept = new java.util.HashMap<String, String>();
    static synchronized void put(Context c, String name, String value) throws Exception { if (value == null) kept.remove(name); else kept.put(name, value); }
    static synchronized String get(Context c, String name) { return kept.get(name); }
    static synchronized boolean has(Context c, String name) { return kept.containsKey(name); }
}
