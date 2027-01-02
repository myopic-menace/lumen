package com.ev.lumen;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Locale;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/* The encrypted backup: everything Lumen keeps (the whole saved state) plus what the plain backup leaves out on
   purpose, the ring's key and its sync files and the food search keys (USDA, FatSecret), sealed with a passphrase the owner chooses. With it a new or wiped
   phone gets everything back and goes on reading the same ring, with no reset on the dock.

   File: "LUMENVAULT1\n" + one line of JSON { kdf, iter, salt, iv } + "\n" + base64 of AES-256-GCM over gzip(JSON).
   The key is PBKDF2-HMAC-SHA256 of the passphrase (600,000 rounds; 210,000 up to 0.160, and those files still open). The passphrase itself is never stored; the
   derived key is kept in the phone's keystore-protected secrets so the folder copy can be refreshed on its own.
   Lose the passphrase and the file can't be opened: there is no way around that by design. */
final class Vault {
    static final String SECRET = "vault_key", NAME = "lumen-encrypted-backup.lumenvault";
    static final int ITER = 600000;
    static final String[] FOOD_KEYS = { "fdcKey", "fsKey", "fsSecret" };
    private static final SecureRandom RNG = new SecureRandom();


    static boolean has(Context c) { return Secrets.has(c, SECRET); }
    // False as well when the saved key came over from another phone and can't be read on this one (Secrets.works).
    static boolean ready(Context c) { return Secrets.works(c, SECRET); }
    static void setPass(Context c, String pass) throws Exception {
        byte[] salt = new byte[16]; RNG.nextBytes(salt);
        byte[] key = VaultCrypto.derive(pass, salt, ITER);
        Secrets.put(c, SECRET, new JSONObject().put("key", VaultCrypto.hex(key)).put("salt", VaultCrypto.hex(salt)).put("iter", ITER).toString());
    }
    static void clear(Context c) throws Exception { Secrets.put(c, SECRET, null); }

    /* Everything in one sealed file, from what is on disk now. */
    static String seal(Context c) throws Exception {
        String cfg = Secrets.get(c, SECRET);
        if (cfg == null) throw new IOException("Set a passphrase for the encrypted backup first.");
        JSONObject k = new JSONObject(cfg);
        String state = new StateDisk(c.getFilesDir()).read();
        if (state == null) throw new IOException("Nothing saved yet.");
        JSONObject o = new JSONObject().put("lumenVault", 1).put("at", App.stamp()).put("version", BuildConfig.VERSION).put("state", state);
        JSONObject st = App.settings(c), food = new JSONObject();
        for (String f : FOOD_KEYS) { String v = st.optString(f, ""); if (!v.isEmpty()) food.put(f, v); }
        if (food.length() > 0) o.put("food", food);
        String ringKey = Secrets.get(c, RingLink.KEY);
        if (ringKey != null) {
            JSONObject files = new JSONObject();
            File[] l = RingLink.dir(c).listFiles();
            if (l != null) for (File f : l) if (f.isFile() && !f.getName().endsWith(".tmp")) { String t = App.readFile(f); if (t != null) files.put(f.getName(), t); }
            o.put("ring", new JSONObject().put("key", ringKey).put("files", files));
        }
        return VaultCrypto.sealWith(VaultCrypto.unhex(k.getString("key")), VaultCrypto.unhex(k.getString("salt")), k.getInt("iter"), o.toString());
    }

    /* Opens a sealed file. Puts the ring back only when this phone has no ring of its own; returns the state for the
       app's own checked restore, which shows a preview and can be undone. */
    static JSONObject restore(Context c, String text, String pass, boolean ringBusy) throws Exception {
        JSONObject o = new JSONObject(VaultCrypto.open(text, pass));
        if (o.optInt("lumenVault") != 1 || !o.has("state")) throw new IOException("That file is not a Lumen encrypted backup.");
        JSONObject out = new JSONObject().put("ok", true).put("text", o.getString("state")).put("at", o.optString("at"));
        JSONObject ring = o.optJSONObject("ring");
        String ringNote = "none";
        if (ring != null) {
            String hexKey = ring.optString("key", "").toLowerCase(Locale.ROOT);
            if (!hexKey.matches("[0-9a-f]{32}")) ringNote = "bad";
            else if (Secrets.works(c, RingLink.KEY)) ringNote = "kept"; // this phone already talks to a ring: leave it alone
            else if (ringBusy || RingLink.BUSY.get()) throw new IOException("The ring is busy. Try again in a moment.");
            else {
                JSONObject files = ring.optJSONObject("files");
                java.util.Iterator<String> it = files == null ? null : files.keys();
                while (it != null && it.hasNext()) {
                    String n = it.next();
                    if (n.matches("[A-Za-z0-9._-]{1,40}")) RingLink.write(c, n, files.getString(n));
                }
                // lastSync and savedSync come back as they were: readings not yet turned into days at backup time
                // are replayed the next time Lumen opens, the same as after any interrupted sync.
                RingLink.write(c, "keySaved", String.valueOf(System.currentTimeMillis()));
                Secrets.put(c, RingLink.KEY, hexKey);
                ringNote = "restored";
            }
        }
        out.put("food", restoreFood(c, o.optJSONObject("food")));
        return out.put("ring", ringNote);
    }

    /* Food keys come back at once, each only where this phone has none of its own. "none", "restored" or "kept". */
    private static String restoreFood(Context c, JSONObject food) throws IOException {
        if (food == null) return "none";
        synchronized (Vault.class) {
            JSONObject st = App.settings(c);
            int put = 0, kept = 0;
            try {
                for (String f : FOOD_KEYS) {
                    String v = food.optString(f, "").trim();
                    if (!v.matches("[A-Za-z0-9]{1,64}")) continue;
                    if (st.optString(f, "").isEmpty()) { st.put(f, v); put++; } else kept++;
                }
            } catch (org.json.JSONException e) { throw new IOException(e.getMessage()); }
            if (put > 0) App.saveSettings(c, st);
            return put > 0 ? "restored" : kept > 0 ? "kept" : "none";
        }
    }
}
