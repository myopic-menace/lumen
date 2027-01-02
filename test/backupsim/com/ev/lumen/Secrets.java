package com.ev.lumen;

import android.content.Context;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/* Secrets with a pretend keystore: what is written on one phone reads only on that phone, as with Android's. */
final class Secrets {
    private static String phone(Context c) { return c.getFilesDir().getName() + "|"; }
    private static File file(Context c, String name) { File d = new File(c.getFilesDir(), "secrets"); d.mkdirs(); return new File(d, name); }
    static void put(Context c, String name, String v) throws Exception {
        if (v == null || v.isEmpty()) { file(c, name).delete(); return; }
        try (FileOutputStream o = new FileOutputStream(file(c, name))) { o.write((phone(c) + v).getBytes(StandardCharsets.UTF_8)); }
    }
    static String get(Context c, String name) { String t = App.readFile(file(c, name)); return t == null || !t.startsWith(phone(c)) ? null : t.substring(phone(c).length()); }
    static boolean has(Context c, String name) { return file(c, name).isFile(); }
    static boolean works(Context c, String name) { return has(c, name) && get(c, name) != null; }
}
