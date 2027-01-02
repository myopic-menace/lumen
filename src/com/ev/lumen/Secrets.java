package com.ev.lumen;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/* Small secrets (the ring's key, the GitHub token) kept in the app's private files,
   encrypted with a key that lives in Android's hardware keystore and never leaves it. */
final class Secrets {
    private Secrets() { }

    private static final String ALIAS = "lumen_secrets";

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return g.generateKey();
    }

    private static File file(Context c, String name) {
        File d = new File(c.getFilesDir(), "secrets");
        d.mkdirs();
        return new File(d, name.replaceAll("[^a-z0-9_]", "_"));
    }

    static synchronized void put(Context c, String name, String value) throws Exception {
        File f = file(c, name);
        if (value == null || value.isEmpty()) { f.delete(); return; }
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = ci.getIV();
        byte[] ct = ci.doFinal(value.getBytes(StandardCharsets.UTF_8));
        String line = Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(line.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new java.io.IOException("Could not save " + name);
    }

    static synchronized String get(Context c, String name) {
        try {
            File f = file(c, name);
            if (!f.isFile()) return null;
            String[] parts = App.readFile(f).trim().split(":");
            Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
            ci.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            return new String(ci.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) {
            App.logError(c, "secret " + name + ": " + e);
            return null;
        }
    }

    static boolean has(Context c, String name) { return file(c, name).isFile(); }
    /* A phone-to-phone move copies these files but never the keystore key they were sealed with, so there is a file that
       can't be opened again. Anything that would put a secret back asks this, not has(). */
    static boolean works(Context c, String name) { return has(c, name) && get(c, name) != null; }
}
