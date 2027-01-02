package com.ev.lumen;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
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

/* The encrypted backup's file format, apart from Android so a desktop JVM test can check it (see Vault). */
final class VaultCrypto {
    static final String MAGIC = "LUMENVAULT1";
    // Rounds a file may ask for. The file says how many it was made with, so raising Vault.ITER never shuts out an older one.
    static final int MIN_ITER = 1000, MAX_ITER = 5000000;
    private static final SecureRandom RNG = new SecureRandom();
    private VaultCrypto() { }

    static byte[] derive(String pass, byte[] salt, int iter) throws Exception {
        if (pass == null || pass.length() < 8) throw new IOException("Use a passphrase of at least 8 characters.");
        SecretKeyFactory f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
        return f.generateSecret(new PBEKeySpec(pass.toCharArray(), salt, iter, 256)).getEncoded();
    }
    static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format(Locale.ROOT, "%02x", x & 0xff)); return s.toString(); }
    static byte[] unhex(String h) { byte[] o = new byte[h.length() / 2]; for (int i = 0; i < o.length; i++) o[i] = (byte) Integer.parseInt(h.substring(2 * i, 2 * i + 2), 16); return o; }

    static String sealWith(byte[] key, byte[] salt, int iter, String json) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        try (GZIPOutputStream gz = new GZIPOutputStream(bo)) { gz.write(json.getBytes(StandardCharsets.UTF_8)); }
        byte[] iv = new byte[12]; RNG.nextBytes(iv);
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        byte[] ct = ci.doFinal(bo.toByteArray());
        JSONObject head = new JSONObject().put("kdf", "pbkdf2-sha256").put("iter", iter).put("salt", hex(salt)).put("iv", hex(iv));
        return MAGIC + "\n" + head + "\n" + java.util.Base64.getEncoder().encodeToString(ct) + "\n";
    }
    static String open(String text, String pass) throws Exception {
        String[] p = text.split("\n");
        if (p.length < 3 || !MAGIC.equals(p[0].trim())) throw new IOException("That file is not a Lumen encrypted backup.");
        JSONObject head = new JSONObject(p[1]);
        int iter = head.getInt("iter");
        if (iter < MIN_ITER || iter > MAX_ITER) throw new IOException("That encrypted backup is damaged.");
        byte[] key = derive(pass, unhex(head.getString("salt")), iter);
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, unhex(head.getString("iv"))));
        byte[] plain;
        try { plain = ci.doFinal(java.util.Base64.getDecoder().decode(p[2].trim())); }
        catch (javax.crypto.AEADBadTagException e) { throw new IOException("Wrong passphrase, or the file was changed."); }
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        try (GZIPInputStream gz = new GZIPInputStream(new ByteArrayInputStream(plain))) { byte[] b = new byte[65536]; int r; while ((r = gz.read(b)) > 0) bo.write(b, 0, r); }
        return new String(bo.toByteArray(), StandardCharsets.UTF_8);
    }

}
