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
   java com.ev.lumen.RingLinkSim times    times only, for running against an older RingLink */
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
    static boolean logged(String what) { String t = RingLink.read(ctx, "trace.txt"); return t != null && t.contains(what); }

    interface Case { void run() throws Exception; }
    /* In a times-only run against an older RingLink a case may fail outright; that is noted and the rest still run. */
    static void run(int no, Case c) throws Exception {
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
            eq("one connection for pairing and its sync", 1, Sim.connects);
            eq("no link left open", 0, Sim.live);
            eq("one search", 1, Sim.scans);
            ok("timing line in the ring log", logged("timing: find "));
            ok("pairing skipped the day's measurement setup in its sync", !logged("measurements set to automatic"));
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
            ok("the unanswered part is left out for the day", timesOnly || (logged("left out until tomorrow") && third < 6000));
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
            RingLink.write(ctx, "featuresOn", "2026-01-01");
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
            eq("the day's setup is left as it was", "2026-01-01", RingLink.read(ctx, "featuresOn").trim());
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

        ok("no crash in the pretend radio", Sim.crash == null);
        for (String line : report) System.out.println("  " + line);
        if (!timesOnly) System.out.println(n + " simulated ring tests passed");
        System.exit(0);
    }
}
