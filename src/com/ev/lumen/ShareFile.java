package com.ev.lumen;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;

/* The one text file behind Share with AI and Share the ring log. It sits in Lumen's private cache and is reachable only through this provider,
   which is not exported: an app can read it only after the owner picks that app in the share sheet, and only that file.
   Each share replaces the last one, and a copy older than a day is deleted when Lumen opens. */
public final class ShareFile extends ContentProvider {
    static final String AUTHORITY = "com.ev.lumen.share";
    private static final int MAX = 4 * 1024 * 1024;

    private static File dir(Context c) { return new File(c.getCacheDir(), "share"); }
    // Plain names only, so a name can never point outside the folder.
    static boolean nameOk(String n) { return n != null && n.matches("[a-z0-9][a-z0-9-]{0,60}\\.txt"); }

    static Uri write(Context c, String name, String text) throws IOException {
        if (!nameOk(name)) throw new IOException("Bad file name");
        if (text.isEmpty()) throw new IOException("Nothing to share.");
        if (text.length() > MAX) throw new IOException("The file is too large to share.");
        clear(c, 0);
        File d = dir(c);
        if (!d.isDirectory() && !d.mkdirs()) throw new IOException("Could not make the file");
        try (Writer w = new OutputStreamWriter(new FileOutputStream(new File(d, name)), StandardCharsets.UTF_8)) { w.write(text); }
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(name).build();
    }
    // Delete copies older than this many milliseconds (0: all of them).
    static void clear(Context c, long olderThan) {
        File[] all = dir(c).listFiles();
        if (all == null) return;
        long now = System.currentTimeMillis();
        for (File f : all) if (olderThan <= 0 || now - f.lastModified() > olderThan) f.delete();
    }

    private File find(Uri uri) throws FileNotFoundException {
        String n = uri.getPathSegments().size() == 1 ? uri.getLastPathSegment() : null;
        File f = nameOk(n) ? new File(dir(getContext()), n) : null;
        if (f == null || !f.isFile()) throw new FileNotFoundException("No such file");
        return f;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "text/plain"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read only");
        return ParcelFileDescriptor.open(find(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    // The receiving app asks for the name and size this way.
    @Override public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        File f;
        try { f = find(uri); } catch (FileNotFoundException e) { return null; }
        if (columns == null) columns = new String[]{ OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(columns[i]) ? f.getName() : OpenableColumns.SIZE.equals(columns[i]) ? (Object) f.length() : null;
        MatrixCursor c = new MatrixCursor(columns, 1);
        c.addRow(row);
        return c;
    }
    @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
}
