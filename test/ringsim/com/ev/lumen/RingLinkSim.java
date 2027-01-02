package com.ev.lumen;

import android.bluetooth.BluetoothDevice;
import android.bluetooth.Sim;
import android.content.Context;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/* Runs RingLink, the real class, against a pretend radio and pretend rings (android.bluetooth.Sim): pairing, the
   sync that follows it, later syncs, and the ways finding and connecting go wrong. It checks what RingLink does,
   and prints how long each case took. The rings' delays are estimates, so the times compare versions of RingLink
   with each other; they are not what a real ring takes.

   java com.ev.lumen.RingLinkSim          checks and times
   java com.ev.lumen.RingLinkSim 1-15     only those cases, to run parts side by side
   java com.ev.lumen.RingLinkSim times    times only, for running against an older RingLink; cases may follow */
public final class RingLinkSim {
    static int n = 0;
    static boolean timesOnly;
    static final List<String> steps = java.util.Collections.synchronizedList(new ArrayList<String>());
    static final List<String> report = new ArrayList<String>();
    static Context ctx;

    static void ok(String name, boolean cond) {
        if (timesOnly) return;
        if (!cond) { System.out.println("FAIL " + name + "\n--- ring log\n" + RingLink.read(ctx, "trace.txt") + "\n--- errors " + App.errors); System.exit(1); }
        n++;
    }
    static void eq(String name, Object want, Object got) { ok(name + ": want " + want + " got " + got, String.valueOf(want).equals(String.valueOf(got))); }

    static Context fresh() throws Exception {
        Sim.reset(); Secrets.kept.clear(); App.errors.clear(); steps.clear();
        closeParked();
        File d = java.nio.file.Files.createTempDirectory("ringsim").toFile();
        d.deleteOnExit();
        RingLink.BUSY.set(false);
        return ctx = new Context(d);
    }
    static RingLink link() { return new RingLink(ctx, new RingLink.Progress() { @Override public void step(String m) { steps.add(m); } }); }
    static long now() { return Sim.now(); }
    static String s(long ms) { return String.format(java.util.Locale.ROOT, "%.1f s", ms / 1000.0); }

    /* Newer RingLinks keep the link from pairing for the sync that follows. Older ones have no such thing. */
    static RingLink parked() {
        try { return (RingLink) RingLink.class.getDeclaredMethod("takeWarm").invoke(null); } catch (Exception e) { return null; }
    }
    static void closeParked() { try { RingLink.class.getDeclaredMethod("dropWarm").invoke(null); } catch (Exception e) { } }
    static void set(String field, long v) { try { java.lang.reflect.Field f = RingLink.class.getDeclaredField(field); f.setAccessible(true); f.setLong(null, v); } catch (Exception e) { } }

    /* What the app does when Pair now is tapped: pair, then at once the first sync. Returns { pairing ms, sync ms }. */
    static long[] pairThenSync() throws Exception {
        long t0 = now();
        int battery = link().pair();
        long t1 = now();
        RingLink kept = parked();
        RingLink.SyncResult r = (kept != null ? kept : link()).sync();
        long t2 = now();
        eq("battery after pairing", 81, battery);
        eq("battery after sync", 81, r.battery);
        return new long[]{ t1 - t0, t2 - t1 };
    }
    static long sync() throws Exception { long t0 = now(); link().sync(); return now() - t0; }
    static String failure(boolean pair) {
        try { if (pair) link().pair(); else link().sync(); return null; } catch (Exception e) { return e.getMessage(); }
    }
    static int lines(String name) { String t = RingLink.read(ctx, name); return t == null || t.isEmpty() ? 0 : t.split("\n").length; }
    static int count(Sim.Ring r, String start) { int k = 0; synchronized (r.asked) { for (String q : r.asked) if (q.startsWith(start)) k++; } return k; }
    /* events.txt holds every reading Lumen keeps, once, in the ring's order, as ring.js would read it. */
    static void complete(String name, Sim.Ring r) {
        List<String> want = new ArrayList<String>(), got = new ArrayList<String>();
        for (byte[] e : r.history) if (RingProto.keep(e[0] & 0xff)) want.add(RingProto.hex(e).substring(0, 2) + RingProto.hex(e).substring(12));
        java.util.Set<String> seen = new java.util.HashSet<String>();
        for (String l : RingLink.read(ctx, "events.txt").split("\n")) if (l.startsWith("E ") && seen.add(l)) { String[] p = l.split(" "); got.add(p[1] + p[3]); }
        if (timesOnly) { if (!want.equals(got)) report.add("  " + name + ": " + got.size() + " of " + want.size() + " readings"); return; }
        eq(name + ": how many", want.size(), got.size());
        ok(name + ": every reading once, in order", want.equals(got));
    }
    static boolean logged(String what) { String t = RingLink.read(ctx, "trace.txt"); return t != null && t.contains(what); }

    interface Case { void run() throws Exception; }
    /* In a times-only run against an older RingLink a case may fail outright; that is noted and the rest still run. */
    static int first = 0, last = 999;
    static void run(int no, Case c) throws Exception {
        if (no < first || no > last) return;
        try { c.run(); }
        catch (Exception e) {
            if (!timesOnly) throw e;
            report.add("case " + no + " failed: " + e.getMessage());
        }
    }

    /* A workout's heart rate, listened to on its own thread. */
    static final class Hr implements RingLink.Beat {
        final List<Integer> got = java.util.Collections.synchronizedList(new ArrayList<Integer>());
        final java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean(false);
        volatile String state = "", error = null;
        Thread thread;
        @Override public void beat(int b) { got.add(b); }
        @Override public void state(String s) { state = s; }
        void start(final int[] w) {
            thread = new Thread(new Runnable() { @Override public void run() { try { link().live(Hr.this, stop, 60000, w); } catch (Exception e) { error = String.valueOf(e.getMessage()); } } });
            thread.start();
        }
        void until(String s) throws Exception { for (int i = 0; i < 200 && !state.equals(s) && error == null; i++) Thread.sleep(50); eq("state", s, state + (error == null ? "" : " " + error)); }
        void stop() throws Exception { stop.set(true); thread.join(15000); }
    }

    static final String A1 = "5A:00:00:00:00:01", A2 = "5A:00:00:00:00:02", A3 = "5A:00:00:00:00:03";

    public static void main(String[] a) throws Exception {
        timesOnly = a.length > 0 && a[0].equals("times");
        String only = a.length == 0 ? null : !timesOnly ? a[0] : a.length > 1 ? a[1] : null;
        if (only != null) { String[] w = only.split("-"); first = Integer.parseInt(w[0]); last = Integer.parseInt(w[w.length - 1]); }
        // 1. A reset ring on its charger, showing its service: pair, first sync, then a later sync.
        run(1, new Case() { @Override public void run() throws Exception {
            fresh();
            Sim.Ring r = new Sim.Ring(A1).fill(600, 5000);
            long[] t = pairThenSync();
            report.add("pair a reset ring: pairing " + s(t[0]) + ", first sync " + s(t[1]) + ", together " + s(t[0] + t[1]));
            ok("ring took the key Lumen saved", r.key != null && RingProto.hex(r.key).equals(Secrets.get(ctx, RingLink.KEY)));
            ok("marked paired", RingLink.paired(ctx));
            eq("saved address", A1, RingLink.read(ctx, "address"));
            eq("readings kept from the first sync", 600, lines("events.txt") - 1); // one anchor line
            // The ring readings its owner can save: the readings, and each day's full archive as it is on disk.
            java.io.ByteArrayOutputStream zip = new java.io.ByteArrayOutputStream(); int files = RingLink.readings(ctx, zip, 14), seen = 0, events = 0;
            java.util.zip.ZipInputStream z = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(zip.toByteArray()));
            for (java.util.zip.ZipEntry e; (e = z.getNextEntry()) != null; seen++) {
                java.io.InputStream in = e.getName().endsWith(".gz") ? new java.util.zip.GZIPInputStream(new java.io.ByteArrayInputStream(z.readAllBytes())) : z;
                int n = 0; for (String l : new String(in.readAllBytes(), "UTF-8").split("\n")) if (l.startsWith("E ")) n++;
                if (e.getName().equals("events.txt")) eq("readings in the saved file", 600, n); else events += n;
            }
            ok("the saved file has the readings and the full archive (" + seen + " files, " + events + " events)", seen == files && seen >= 2 && events >= 600);
            ok("the ring's key is not in it", !new String(zip.toByteArray(), "ISO-8859-1").contains(Secrets.get(ctx, RingLink.KEY)));
            eq("one connection for pairing and its sync", 1, Sim.connects);
            eq("no link left open", 0, Sim.live);
            eq("one search", 1, Sim.scans);
            ok("timing line in the ring log", logged("timing: find "));
            ok("pairing skipped the day's measurement setup in its sync", !logged("measurements set to automatic"));
            // A phone from before some kinds were kept: they come from the archive once, in front, and only from the time the file covers.
            String had = RingLink.read(ctx, "events.txt"); long t0 = 0; for (String l : had.split("\n")) if (l.startsWith("E ")) { t0 = Long.parseLong(l.split(" ")[2]); break; }
            RingLink.rawAppend(ctx, "E 72 " + (t0 + 5) + " 0f002a0004001a001d000100\nE 61 " + (t0 + 6) + " 2801\nE 6b " + (t0 - 5) + " 3500\nE 6b " + (t0 + 7) + " 3501\n");
            RingLink.write(ctx, "filled", ""); RingLink.fill(ctx);
            String full = RingLink.read(ctx, "events.txt");
            eq("new kinds come from the archive, the rest stays as it was", "E 72 " + (t0 + 5) + " 0f002a0004001a001d000100\nE 6b " + (t0 + 7) + " 3501\n" + had, full);
            RingLink.fill(ctx); eq("only once", full.length(), RingLink.read(ctx, "events.txt").length());
            try (java.io.FileOutputStream o = new java.io.FileOutputStream(RingLink.eventsFile(ctx))) { o.write((had + "\n").getBytes("UTF-8")); }
            r.fill(40, 20000);
            long later = sync();
            report.add("a later sync, ring at its saved address: " + s(later));
            eq("later sync connects once more", 2, Sim.connects);
            eq("later sync needs no search", 1, Sim.scans);
            eq("later sync adds only the new readings", 640, lines("events.txt") - 2);
            eq("no link left open after a sync", 0, Sim.live);
        } });

        // 2. The same, with a ring whose advertisement leaves its service out and carries only the maker's number.
        run(2, new Case() { @Override public void run() throws Exception {
            fresh();
            Sim.Ring r = new Sim.Ring(A1).fill(600, 5000); r.service = false;
            long[] t = pairThenSync();
            report.add("pair a ring that shows only the maker's number: pairing " + s(t[0]) + ", first sync " + s(t[1]) + ", together " + s(t[0] + t[1]));
            ok("maker-only ring paired", RingLink.paired(ctx) && r.key != null);
            ok("found in one search", Sim.scans == 1);
        } });

        // 3. A charging case next to the ring is never taken for a ring.
        run(3, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1);
            Sim.Ring box = new Sim.Ring(A3); box.aCase = true; box.name = "Ring Charging Case"; box.firstAdvMs = 50;
            long[] t = pairThenSync();
            ok("paired the ring, not its case", r.key != null && box.key == null);
            eq("case left alone", 0, box.asked.size());
        } });

        // 4. Two reset rings in reach: Lumen sets up neither.
        run(4, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1); Sim.Ring other = new Sim.Ring(A2); other.firstAdvMs = 900;
            String err = failure(true);
            ok("two rings refused: " + err, err != null && err.contains("More than one ring"));
            ok("no key sent to either", r.key == null && other.key == null && !Secrets.has(ctx, RingLink.KEY));
        } });

        // 5. Pairing whose sync never comes: the link is closed, and the next sync connects by itself.
        run(5, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            link().pair();
            if (!timesOnly) { eq("link kept for the sync", 1, Sim.live); closeParked(); eq("link closed when unused", 0, Sim.live); }
            sync();
            eq("sync after an unused link", 10, lines("events.txt") - 1);
        } });

        // 6. The ring drops the link between pairing and its sync: the sync connects again by itself.
        run(6, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            link().pair();
            Sim.lose(r);
            Thread.sleep(200);
            RingLink kept = parked();
            ok("a dropped link is not handed on", kept == null);
            link().sync();
            eq("sync after a dropped link", 10, lines("events.txt") - 1);
            eq("nothing left open", 0, Sim.live);
        } });

        // 7. A paired ring now shows a new address, and the phone has lost its pairing with it (forgotten in Bluetooth
        //    settings, or the app's data moved to another phone). The saved address reaches nothing.
        run(7, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            Sim.bonds.clear(); r.bondAddr = null; r.addr = A2;
            r.fill(5, 30000);
            long moved = sync();
            report.add("sync when the saved address no longer reaches the ring: " + s(moved));
            eq("found again by searching", A2, RingLink.read(ctx, "address"));
            eq("its new readings arrived", 15, lines("events.txt") - 2);
            ok("searched before waiting on the dead address", timesOnly || moved < 15000);
        } });

        // 8. Two rings in the house: a sync that has to search picks the one Lumen knows.
        run(8, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            Sim.Ring other = new Sim.Ring(A3); other.key = new byte[16]; other.firstAdvMs = 50;
            Sim.refuse = 2; // the saved address fails twice, so the sync falls back to a search
            r.fill(5, 30000);
            long two = sync();
            ok("the other ring was never asked anything", other.asked.isEmpty());
            eq("readings came from the known ring", 15, lines("events.txt") - 2);
        } });

        // 9. A first connection that Android refuses at once is simply tried again.
        run(9, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            Sim.refuse = 1;
            long refused = sync();
            ok("a refused first try needs no search", Sim.scans == 1);
            report.add("sync when Android refuses the first connection: " + s(refused));
        } });

        // 10. An older ring that takes the stream registration and leaves the rest unanswered.
        run(10, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.ring5 = false;
            long[] t = pairThenSync();
            long second = sync(), third = sync();
            report.add("older ring: first sync " + s(t[1]) + ", syncs after it " + s(second) + " and " + s(third));
ok("nothing waits on an older ring", timesOnly || third < 4000);
        } });

        // 11. Resuming a pairing that stopped after the key was saved but before the ring had it.
        run(11, new Case() { @Override public void run() throws Exception {
            fresh();
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            Secrets.put(ctx, RingLink.KEY, "000102030405060708090a0b0c0d0e0f");
            long t0 = now();
            link().pair();
            report.add("resume a pairing from a saved key: " + s(now() - t0));
            ok("resume gave the ring the saved key", r.key != null && RingProto.hex(r.key).equals("000102030405060708090a0b0c0d0e0f"));
            ok("resume marked it paired", RingLink.paired(ctx));
            closeParked();
        } });

        // 12. A restored key for a ring that already holds it (no reset): signs in, sends no key.
        run(12, new Case() { @Override public void run() throws Exception {
            fresh();
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.key = RingProto.unhex("000102030405060708090a0b0c0d0e0f");
            Secrets.put(ctx, RingLink.KEY, "000102030405060708090a0b0c0d0e0f");
            RingLink.write(ctx, "address", A2); // from another phone: reaches nothing here
            long t0 = now();
            link().pair();
            long restored = now() - t0;
            report.add("restore a ring key saved on another phone: " + s(restored));
            boolean sentKey = false;
            for (String q : r.asked) if (q.startsWith("2410")) sentKey = true;
            ok("no key written to a ring that has one", !sentKey);
            ok("restore marked it paired", RingLink.paired(ctx));
            closeParked();
        } });

        // 13. The ring is not there at all. The waits are shortened to a tenth so this stays quick; the order of
        //     what is tried is what matters. Older RingLinks have their waits built in and take the full time.
        run(13, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            r.visible = false;
            set("CONNECT_MS", 2000); set("FIND_MS", 2000);
            long t0 = now();
            String err = failure(false);
            long gone = now() - t0;
            set("CONNECT_MS", 20000); set("FIND_MS", 20000);
            ok("a missing ring is reported: " + err, err != null && err.contains("wasn't found"));
            ok("one wait on the saved address, then one search", timesOnly || (gone > 3500 && gone < 6000));
            report.add("sync when the ring is out of reach: gives up after " + s(timesOnly ? gone : gone * 10) + (timesOnly ? "" : " (worked out from a run at a tenth of the waits)"));
            eq("no link left open after a failure", 0, Sim.live);
        } });

        // 14. What stops a sync is named, not covered by "could not connect": Bluetooth off, and a search Android refused.
        if (!timesOnly) run(14, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            Sim.on = false;
            long t0 = now();
            String off = failure(false);
            ok("Bluetooth off is named at once: " + off, off != null && off.contains("Bluetooth is off") && now() - t0 < 1000);
            Sim.on = true; r.visible = false; Sim.bonds.clear(); Sim.scanFail = 6;
            set("CONNECT_MS", 500);
            String paused = failure(false);
            set("CONNECT_MS", 20000);
            ok("a paused search is named: " + paused, paused != null && paused.contains("paused Bluetooth scanning"));
        } });

        // 15. Workout heart rate (0.125) comes from the ring's exercise measurement, never from single beats.
        if (!timesOnly) run(15, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            final Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync(); closeParked();
            final String day = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
            RingLink.write(ctx, "featuresOn", day);
            RingLink.ASK_MS = 100; RingLink.SAME_MS = 700; RingLink.CHECK_MS = 600;
            r.asked.clear(); r.bpm = 0;
            Hr h = new Hr();
            h.start(new int[]{ 48, 55, 190 });
            h.until("live"); Thread.sleep(500);
            ok("settings, then the mode", r.asked.indexOf("2f07290330003732be") >= 0 && r.asked.indexOf("2f03220302") > r.asked.indexOf("2f07290330003732be"));
            ok("the still-hand mode is not used", !r.asked.contains("2f03220203"));
            eq("nothing shown before the ring has a value", 0, h.got.size());
            eq("a cut-off workout is put right by the next sync", "", String.valueOf(RingLink.read(ctx, "featuresOn")).replace("null", ""));
            r.bpm = 170; Thread.sleep(500);
            ok("the ring's own value is shown", h.got.size() > 1 && h.got.get(h.got.size() - 1) == 170);
            r.frozen = true; Thread.sleep(1200); int before = h.got.size(); Thread.sleep(500);
            eq("a reply that never changes is an old value", before, h.got.size());
            r.frozen = false; r.mode3 = 1; Thread.sleep(1500);
            eq("a mode the ring dropped is asked for again", 2, r.mode3);
            ok("and readings carry on", h.got.size() > before);
            h.stop();
            eq("ends without an error", null, h.error);
            eq("back to automatic", 1, r.mode3);
            eq("the day's setup is left as it was", day, RingLink.read(ctx, "featuresOn").trim());
            eq("no link left open after a workout", 0, Sim.live);
            ok("the ring log never holds the heart rate", logged("workout heart rate ended: asked ") && !logged("170"));
            // Refused: an error, and no number.
            r.noWorkout = true; h = new Hr(); h.start(new int[]{ 48, 55, 190 }); h.thread.join(15000);
            ok("refused is said: " + h.error, h.error != null && h.error.contains("did not start") && h.got.isEmpty());
            // A lost link is an error too, so Live connects again.
            r.noWorkout = false; h = new Hr(); h.start(new int[]{ 48, 55, 190 }); h.until("live"); r.loseLink(); h.thread.join(15000);
            ok("a lost link ends it: " + h.error, h.error != null && !h.thread.isAlive() && !RingLink.BUSY.get());
            RingLink.ASK_MS = 2000; RingLink.SAME_MS = 30000; RingLink.CHECK_MS = 30000;
        } });

        // 22. A ring that takes the workout but gives no number (0.133.9): started over as walking, then running, and said when nothing helps.
        if (!timesOnly) run(22, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync(); closeParked();
            RingLink.ASK_MS = 100; RingLink.NONE_MS = 900;
            RingLink.write(ctx, "featuresOn", "2026-01-01"); r.asked.clear();
            r.bpm = 120; r.only = 14;
            Hr h = new Hr(); h.start(new int[]{ 65535, 55, 190 }); h.until("live");
            ok("the ring's other measurements are on first", r.asked.indexOf("2f03220b01") >= 0 && r.asked.indexOf("2f03220b01") < r.asked.indexOf("2f072903ffff3732be"));
            Thread.sleep(700); eq("nothing for a kind it doesn't know", 0, h.got.size());
            Thread.sleep(1500);
            eq("started over as walking", 14, r.kind); ok("and the numbers come", h.got.size() > 2 && h.got.get(0) == 120);
            // Lost for a while in the middle: started over as the same kind, which worked.
            r.asked.clear(); r.bpm = 0; Thread.sleep(1300); eq("the kind that worked is kept", 14, r.kind); ok("and asked for again", r.asked.indexOf("2f0729030e003732be") >= 0);
            int had = h.got.size(); r.bpm = 131; Thread.sleep(600); ok("readings carry on", h.got.size() > had);
            h.stop(); eq("ends without an error", null, h.error); eq("back to automatic", 1, r.mode3);
            ok("the ring log says so, without the heart rate", logged("no number for") && logged("started over as kind 14") && !logged("131"));
            // A ring that never gives one: said plainly, after each kind twice.
            r.only = 99; h = new Hr(); h.start(new int[]{ 14, 55, 190 }); h.thread.join(20000);
            ok("said plainly: " + h.error, h.error != null && h.error.contains("isn't giving a heart rate") && h.got.isEmpty() && !RingLink.BUSY.get());
            RingLink.ASK_MS = 2000; RingLink.NONE_MS = 45000;
        } });

        // 16. A long night, read with large batches once they are shown to match (0.130). Nothing missing, nothing twice.
        run(16, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            r.night(12000, 20000);
            long t = sync();
            report.add("a night of 12,000 readings: " + s(t));
            complete("large batches", r);
            if (timesOnly) return;
            ok("checked against a normal batch first", logged("agree with normal ones"));
            ok("then used", logged("large batch from "));
            ok("far fewer requests than 48", count(r, "10") + count(r, "2f0c41") < 14);
            ok("the faster radio was asked for", r.fastAsked > 0);
            // The next night goes straight to them; its cursor follows on exactly.
            r.asked.clear();
            r.night(5000, 400000); sync();
            complete("the next night", r);
        } });

        // 17. A ring that doesn't know large batches, or whose large batches hold something else: the normal way, complete.
        run(17, new Case() { @Override public void run() throws Exception {
            for (int kind = 0; kind < 3; kind++) {
                fresh(); Sim.tapMs = 300;
                Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.large = kind != 0; r.bent = kind == 1; r.hates = kind == 2;
                pairThenSync();
                r.night(3000, 20000);
                long t = sync();
                if (kind == 0) report.add("3,000 readings, a ring without large batches: " + s(t));
                complete(kind == 0 ? "no large batches" : kind == 2 ? "a ring that drops the link over them" : "large batches that don't match", r);
                r.asked.clear(); r.night(1000, 400000); sync();
                eq("not asked again the same day", 0, timesOnly ? 0 : count(r, "2f0c41"));
                complete("and the sync after", r);
            }
        } });

        // 18. One packet lost on the way, in a large batch and in a normal one: read again, never skipped or misread.
        if (!timesOnly) run(18, new Case() { @Override public void run() throws Exception {
            for (int kind = 0; kind < 2; kind++) {
                fresh(); Sim.tapMs = 300;
                Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.large = kind == 0;
                pairThenSync();
                r.night(4000, 20000); r.eat = r.notes + 70;
                sync();
                ok("the loss was noticed", logged(kind == 0 ? "not used: " : "asking again"));
                complete(kind == 0 ? "a packet lost from a large batch" : "a packet lost from a normal batch", r);
            }
        } });

        // 19. The link goes several times during the read: the same sync connects again and finishes.
        if (!timesOnly) run(19, new Case() { @Override public void run() throws Exception {
            for (int kind = 0; kind < 2; kind++) {
                fresh(); Sim.tapMs = 300;
                final Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.large = kind == 0;
                pairThenSync();
                r.night(6000, 20000); r.dropAt = r.notes + 60;
                Thread again = new Thread(new Runnable() { @Override public void run() { try { while (r.dropAt > 0) Thread.sleep(20); r.dropAt = r.notes + 150; } catch (Exception e) { } } });
                again.start();
                sync();
                again.join();
                ok("dropped twice and carried on", RingLink.read(ctx, "trace.txt").split("link lost: ").length == 3);
                complete("two drops", r);
                ok("the faster radio is left off after a drop", RingLink.read(ctx, "radioPlainOn") != null);
                eq("nothing left open", 0, Sim.live);
            }
        } });

        // 20. The ring goes away for good halfway: the sync says so, what came is kept, and the next one carries on from there.
        if (!timesOnly) run(20, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            final Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            r.night(9000, 20000); r.dropAt = r.notes + 220;
            new Thread(new Runnable() { @Override public void run() { try { while (r.dropAt > 0) Thread.sleep(5); r.visible = false; } catch (Exception e) { } } }).start();
            set("CONNECT_MS", 1500); set("FIND_MS", 500); set("LOST_WAIT_MS", 50);
            String err = failure(false);
            ok("said as a dropped link: " + err, err != null && err.contains("disconnected"));
            int had = lines("events.txt");
            ok("what came is kept", had > 1500 && had < 6000);
            set("CONNECT_MS", 20000); set("FIND_MS", 20000); set("LOST_WAIT_MS", 1500);
            r.visible = true;
            sync();
            complete("cut off, then a new sync", r);
            // Closed by Android just after readings were saved and before the cursor was: the same readings come again.
            RingLink.write(ctx, "cursor", "20000");
            sync();
            complete("read again from an older cursor", r);
        } });

        // 21. Readings that share one time, split over two normal batches.
        run(21, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            Sim.Ring r = new Sim.Ring(A1).fill(10, 5000); r.large = false;
            pairThenSync();
            for (int i = 0; i < 600; i++) r.add(0x5d, 20000 + (i > 250 && i < 262 ? 250 : i), i & 255, i >> 8);
            sync();
            complete("one time over two batches", r);
        } });

        // 23. Android ends the background job in the middle of its read: the ring is let go at once, and the next read carries on.
        if (!timesOnly) run(23, new Case() { @Override public void run() throws Exception {
            fresh(); Sim.tapMs = 300;
            final Sim.Ring r = new Sim.Ring(A1).fill(10, 5000);
            pairThenSync();
            r.night(9000, 20000); final int from = r.notes;
            final RingLink l = new RingLink(ctx, new RingLink.Progress() { @Override public void step(String m) { } });
            final long[] at = { 0 };
            new Thread(new Runnable() { @Override public void run() { try { while (r.notes < from + 60) Thread.sleep(5); at[0] = System.currentTimeMillis(); l.cut(); } catch (Exception e) { } } }).start();
            String err = null;
            try { l.sync(); } catch (Exception e) { err = e.getMessage(); }
            long took = System.currentTimeMillis() - at[0];
            ok("said as ended by Android: " + err, err != null && err.contains("Android ended"));
            ok("let go within two seconds: " + took, at[0] > 0 && took < 2000);
            ok("the ring is free", !RingLink.BUSY.get() && Sim.live == 0);
            sync();
            complete("ended by Android, then a new read", r);
        } });

        ok("no crash in the pretend radio", Sim.crash == null);
        for (String line : report) System.out.println("  " + line);
        if (!timesOnly) System.out.println(n + " simulated ring tests passed");
        System.exit(0);
    }
}
