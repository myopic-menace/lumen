package com.ev.lumen;

import android.content.Context;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeSet;

/* The encrypted backup from one pretend phone to another, through the real Vault, StateDisk and ring files. Made-up data. */
public class BackupSim {
    static int n = 0;
    static void check(String name, boolean ok) { n++; if (!ok) { System.out.println("FAIL " + name); System.exit(1); } }
    static File root;
    static Context phone(String name) { File f = new File(root, name); f.mkdirs(); return new Context(f); }
    static final String KEY = "00112233445566778899aabbccddeeff", PASS = "korrekt hest 😀 ", STATE = "{\"days\":{\"2030-01-01\":{\"hrv\":40}},\"log\":[{\"id\":\"é😀\",\"text\":\"a \\\"b\\\"\\nc\"}]}";
    static TreeSet<String> ringFiles(Context c) { TreeSet<String> s = new TreeSet<>(); for (File f : RingLink.dir(c).listFiles()) if (f.isFile()) s.add(f.getName() + "=" + App.readFile(f)); return s; }

    public static void main(String[] a) throws Exception {
        root = Files.createTempDirectory("lumen-backup").toFile();
        Context old = phone("old");
        new StateDisk(old.getFilesDir()).write(STATE);
        String[][] files = { { "address", "AA:BB:CC:DD:EE:FF" }, { "paired", "1" }, { "battery", "80" }, { "cursor", "123456" }, { "lastSync", "1900000000000" }, { "savedSync", "1900000000000" },
            { "filled", "1" }, { "events.txt", "W 100\nE 5d 200 0a0b0c\n" }, { "trace.txt", "synced" } };
        for (String[] f : files) RingLink.write(old, f[0], f[1]);
        Secrets.put(old, RingLink.KEY, KEY);
        App.saveSettings(old, new JSONObject().put("fdcKey", "abc123").put("tree", "content://x"));
        boolean said = false;
        try { Vault.seal(old); } catch (IOException e) { said = e.getMessage().contains("passphrase"); }
        check("no sealed copy before a passphrase is set", said);
        Vault.setPass(old, PASS);
        String sealed = Vault.seal(old);
        check("no record, ring key or passphrase in the clear", !sealed.contains("hrv") && !sealed.contains(KEY) && !sealed.contains("korrekt"));
        check("made with 600,000 rounds", new JSONObject(sealed.split("\n")[1]).getInt("iter") == 600000);

        Context fresh = phone("fresh");
        said = false;
        try { Vault.restore(fresh, sealed, PASS.trim(), false); } catch (IOException e) { said = e.getMessage().contains("Wrong passphrase"); }
        check("another passphrase opens nothing and changes nothing", said && !Secrets.has(fresh, RingLink.KEY) && !new File(fresh.getFilesDir(), "settings.json").exists());
        JSONObject r = Vault.restore(fresh, sealed, PASS, false);
        check("an empty phone gets every record back, letter for letter", r.getString("text").equals(STATE));
        TreeSet<String> was = ringFiles(old), now = ringFiles(fresh);
        now.removeIf(s -> s.startsWith("keySaved="));
        check("and the ring: its key and every file", r.getString("ring").equals("restored") && KEY.equals(Secrets.get(fresh, RingLink.KEY)) && RingLink.paired(fresh) && now.equals(was));
        check("and the food keys, but not the old phone's folder", r.getString("food").equals("restored") && App.settings(fresh).getString("fdcKey").equals("abc123") && !App.settings(fresh).has("tree"));
        new StateDisk(fresh.getFilesDir()).write(r.getString("text"));
        Vault.setPass(fresh, PASS);
        check("the new phone's own sealed copy restores as well", Vault.restore(phone("third"), Vault.seal(fresh), PASS, false).getString("text").equals(STATE));

        // A phone with a ring of its own keeps it.
        Context own = phone("own"); Secrets.put(own, RingLink.KEY, "ffffffffffffffffffffffffffffffff");
        check("a phone that reads a ring keeps its key", Vault.restore(own, sealed, PASS, false).getString("ring").equals("kept") && Secrets.get(own, RingLink.KEY).startsWith("ffff"));
        // Files moved from another phone: the key file is there, but it can't be opened here.
        Context moved = phone("moved"); new File(moved.getFilesDir(), "secrets").mkdirs();
        for (File f : new File(old.getFilesDir(), "secrets").listFiles()) Files.copy(f.toPath(), new File(moved.getFilesDir(), "secrets/" + f.getName()).toPath());
        check("after a phone-to-phone move the passphrase counts as not set", Vault.has(moved) && !Vault.ready(moved));
        check("and the ring comes back from the sealed copy", Vault.restore(moved, sealed, PASS, false).getString("ring").equals("restored") && KEY.equals(Secrets.get(moved, RingLink.KEY)));

        // A file from before the rounds went up, and one that asks for absurdly many.
        byte[] salt = new byte[16];
        String before = VaultCrypto.sealWith(VaultCrypto.derive(PASS, salt, 210000), salt, 210000, new JSONObject().put("lumenVault", 1).put("state", STATE).toString());
        check("a file sealed by an older Lumen opens, without ring or food keys", Vault.restore(phone("v36"), before, PASS, false).getString("text").equals(STATE));
        said = false;
        try { VaultCrypto.open(before.replace("210000", "2100000000"), PASS); } catch (IOException e) { said = e.getMessage().contains("damaged"); }
        check("a file asking for endless work is refused at once", said);

        final Map<String, byte[]> dir = new HashMap<>();
        Keep.Place p = new Keep.Place() {
            @Override public boolean has(String k) { return dir.containsKey(k); }
            @Override public byte[] read(String k) { return dir.get(k); }
            @Override public void make(String k, byte[] t) throws IOException { if (k.contains("full")) throw new IOException("full"); dir.put(k, t); }
        };
        String[] both = { "lumen-data.json", Vault.NAME };
        check("an empty folder has nothing to keep", Keep.copies(p, Arrays.asList(both), "2030-01-02") == null && dir.isEmpty());
        dir.put(both[0], new byte[] { 1 }); dir.put(both[1], new byte[] { 2 });
        check("both files already in a folder are kept beside", "lumen-data-before-2030-01-02.json".equals(Keep.copies(p, Arrays.asList(both), "2030-01-02")) && dir.get("lumen-data-before-2030-01-02.json")[0] == 1 && dir.get("lumen-encrypted-backup-before-2030-01-02.lumenvault")[0] == 2);
        dir.put(both[0], new byte[] { 3 });
        Keep.copies(p, Arrays.asList(both), "2030-01-02");
        check("a second copy the same day never replaces the first", dir.get("lumen-data-before-2030-01-02.json")[0] == 1 && dir.get("lumen-data-before-2030-01-02-2.json")[0] == 3);
        said = false; dir.put("full.json", new byte[] { 1 });
        try { Keep.copies(p, Arrays.asList("full.json"), "2030-01-02"); } catch (IOException e) { said = true; }
        check("a copy that can't be made stops the write", said);
        System.out.println(n + " simulated backup tests passed");
    }
}
