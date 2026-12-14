package com.ev.lumen;

/* The encrypted backup's file format: seal, open with the right passphrase, refuse a wrong one or a changed file. */
public class VaultTest {
    static int n = 0;
    static void check(String name, boolean ok) { n++; if (!ok) { System.out.println("FAIL " + name); System.exit(1); } }
    public static void main(String[] a) throws Exception {
        byte[] salt = new byte[16]; for (int i = 0; i < 16; i++) salt[i] = (byte) i;
        byte[] key = VaultCrypto.derive("correct horse battery", salt, 1000);
        check("a 256-bit key", key.length == 32);
        StringBuilder big = new StringBuilder("{\"lumenVault\":1,\"state\":\"");
        for (int i = 0; i < 20000; i++) big.append("day ").append(i).append(' ');
        String json = big.append("\"}").toString();
        String sealed = VaultCrypto.sealWith(key, salt, 1000, json);
        check("starts with the magic line", sealed.startsWith("LUMENVAULT1\n"));
        check("compressed", sealed.length() < json.length());
        check("plain text is not in the file", !sealed.contains("day 1234"));
        check("opens with the passphrase", VaultCrypto.open(sealed, "correct horse battery").equals(json));
        boolean refused = false;
        try { VaultCrypto.open(sealed, "wrong horse battery"); } catch (java.io.IOException e) { refused = e.getMessage().contains("Wrong passphrase"); }
        check("a wrong passphrase is refused", refused);
        String[] p = sealed.split("\n");
        char[] body = p[2].toCharArray(); body[10] = body[10] == 'A' ? 'B' : 'A';
        refused = false;
        try { VaultCrypto.open(p[0] + "\n" + p[1] + "\n" + new String(body) + "\n", "correct horse battery"); } catch (Exception e) { refused = true; }
        check("a changed file is refused", refused);
        refused = false;
        try { VaultCrypto.derive("short", salt, 1000); } catch (java.io.IOException e) { refused = true; }
        check("a short passphrase is refused", refused);
        check("two seals differ (fresh IV)", !VaultCrypto.sealWith(key, salt, 1000, "{}").equals(VaultCrypto.sealWith(key, salt, 1000, "{}")));
        System.out.println(n + " encrypted backup tests passed");
    }
}
