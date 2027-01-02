package com.ev.lumen;

import android.bluetooth.Sim;
import android.content.Context;
import org.json.JSONObject;
import java.io.File;

/* A workout's heart rate from a chest strap, the ring, and the change from one to the other: the real Live, Strap and
   RingLink against the pretend radio of test/ringsim. */
public final class StrapSim {
    static int n = 0;
    static Context ctx;
    static final String RING = "5A:00:00:00:00:01", STRAP = "5A:00:00:00:00:77";
    static final int[] RUN = { 12, 60, 190 };
    static void ok(String name, boolean cond) throws Exception { if (!cond) { System.out.println("FAIL " + name + "\n" + Live.take(0, 0) + "\nerrors " + App.errors + "\n" + RingLink.read(ctx, "trace.txt")); System.exit(1); } n++; }
    interface Is { boolean yes(JSONObject o) throws Exception; }
    static void until(String name, long ms, Is f) throws Exception {
        long end = Sim.now() + ms;
        while (Sim.now() < end) { if (f.yes(Live.take(0, 0))) { n++; return; } Thread.sleep(50); }
        ok(name, false);
    }
    static Is from(final boolean strap, final int bpm) { return new Is() { public boolean yes(JSONObject o) { return o.getString("state").equals("live") && o.getBoolean("strap") == strap && o.getInt("bpm") == bpm; } }; }
    static Is state(final String s) { return new Is() { public boolean yes(JSONObject o) { return o.getString("state").equals(s); } }; }
    static Sim.Ring strap(int bpm) { Sim.Ring r = new Sim.Ring(STRAP); r.strap = true; r.bpm = bpm; return r; }
    static Sim.Ring fresh(boolean ring) throws Exception {
        Sim.reset(); Secrets.kept.clear(); App.errors.clear(); Sim.tapMs = 200;
        File d = java.nio.file.Files.createTempDirectory("strapsim").toFile(); d.deleteOnExit();
        ctx = new Context(d);
        if (!ring) return null;
        Sim.Ring r = new Sim.Ring(RING).fill(5, 1000); r.bpm = 120;
        new RingLink(ctx, new RingLink.Progress() { @Override public void step(String m) { } }).pair();
        RingLink.dropWarm(); Thread.sleep(1000);
        return r;
    }
    static void begin(boolean ring, int[] w) { Live.start(ctx, "Run", System.currentTimeMillis(), true, null, w, false, false, STRAP, ring, 0); }

    static final int[] WALK = { 14, 60, 190 };
    static void ringOnly() { Live.start(ctx, "Treadmill", System.currentTimeMillis(), true, null, WALK, false, false, null, true, 0); }
    static Is failing(final String words) { return new Is() { public boolean yes(JSONObject o) { return o.getString("state").startsWith("error: ") && o.getString("state").contains(words); } }; }
    static Thread read(final String[] end) {
        Thread t = new Thread(new Runnable() { public void run() {
            try { new RingLink(ctx, new RingLink.Progress() { @Override public void step(String m) { } }).sync(); end[0] = "done"; } catch (Exception e) { end[0] = e.getMessage(); }
        } });
        t.start(); return t;
    }
    /* A treadmill with only the ring, and each way its heart rate can fail to start or stop: it has to come back by itself. */
    static void treadmill() throws Exception {
        RingLink.YIELD_MS = 3000; RingLink.CONNECT_MS = 3000; RingLink.FIND_MS = 3000;
        // 11. Lumen is reading a long night when the workout starts: the workout gets the ring, and the read carries on later.
        Sim.Ring r = fresh(true); r.fill(4000, 20000); r.slow = 900; String[] how = { null };
        Thread t = read(how); Thread.sleep(3500); String cur = RingLink.read(ctx, "cursor");
        ringOnly(); until("a read in the background is named", 2000, state("waiting"));
        until("a long read gives way", 15000, from(false, 120)); t.join(3000);
        ok("and says why: " + how[0], RingLink.FIRST.equals(how[0]));
        ok("what it read is kept", !String.valueOf(RingLink.read(ctx, "cursor")).equals(String.valueOf(cur)) || RingLink.eventsFile(ctx).length() > 0);
        // 12. The link drops: between tries no background read may slip in.
        r.visible = false; r.loseLink(); Thread.sleep(300); how[0] = null; t = read(how); t.join(3000);
        ok("no read starts during a workout: " + how[0], how[0] != null && !how[0].equals("done"));
        until("out of reach is said, in words for a workout", 25000, failing("can't reach"));
        r.visible = true; until("back in reach: it comes back by itself", 30000, from(false, 120));
        // 13. Bluetooth off and on again.
        Sim.on = false; r.loseLink(); until("Bluetooth off is said at once", 6000, failing("Bluetooth is off"));
        Sim.on = true; until("and it comes back", 15000, from(false, 120));
        Live.end(ctx); for (int i = 0; i < 100 && RingLink.BUSY.get(); i++) Thread.sleep(50);
        // 14. After the workout the rest is read.
        r.slow = 0; how[0] = null; t = read(how); t.join(40000); ok("the rest is read after it: " + how[0], "done".equals(how[0]));
        // 15. A search for a ring out of reach gives way too, and a ring that refuses one kind of workout takes the next.
        r.visible = false; r.not = 14; how[0] = null; t = read(how); Thread.sleep(300); ringOnly(); Thread.sleep(1500); r.visible = true;
        until("another kind is tried when one is refused", 20000, from(false, 120)); ok("it took running", r.kind == 12);
        Live.end(ctx); t.join(5000);
    }

    public static void main(String[] a) throws Exception {
        Live.LOOK_MS = 1500; Live.AGAIN_MS = 1500; Live.GLANCE_MS = 1000;
        Strap.CONNECT_MS = 4000; Strap.QUIET_MS = 2000; Strap.NONE_MS = 2500;

        // In three parts, side by side in build.sh: each waits in real time. None named: all of them.
        String part = a.length > 0 ? a[0] : ""; Sim.Ring ring, s; int asked;
        if (part.isEmpty() || part.equals("1")) {
        // 1. The strap is worn: it is used, and the ring is left alone.
        ring = fresh(true); asked = ring.asked.size();
        s = strap(151);
        begin(true, RUN);
        until("strap heart rate", 8000, from(true, 151));
        s.bpm = 163; until("it follows the strap", 2000, from(true, 163));
        ok("the ring was never asked", ring.asked.size() == asked);
        ok("the numbers count as a workout's", Live.take(0, 0).getBoolean("ex"));
        // 2. The strap comes off: the ring takes over. Put on again, the strap takes over by itself.
        s.visible = false; s.loseLink();
        until("the ring takes over", 20000, from(false, 120));
        s.visible = true; s.bpm = 140;
        until("the strap comes back", 20000, from(true, 140));
        Thread.sleep(500); ok("the ring was let go", ring.link == null);
        // 3. Still connected but off the skin: no number is made up, then the ring takes over.
        s.bpm = 0; s.advEveryMs = 600000;
        until("off the skin the ring takes over", 25000, from(false, 120));
        JSONObject all = Live.end(ctx);
        ok("every reading is kept", all.getJSONArray("samples").length() >= 4);
        for (int i = 0; i < all.getJSONArray("samples").length(); i++) { int b = all.getJSONArray("samples").getJSONArray(i).getInt(1); ok("only real numbers", b == 151 || b == 163 || b == 140 || b == 120); }
        for (int i = 0; i < 100 && (ring.link != null || RingLink.BUSY.get()); i++) Thread.sleep(50);
        ok("both links are closed", ring.link == null && s.link == null && !RingLink.BUSY.get());

        // 4. Lifting, where the ring isn't used: without the strap it only looks for it.
        ring = fresh(true); asked = ring.asked.size();
        begin(false, RUN);
        until("it keeps looking", 5000, state("nostrap"));
        s = strap(98);
        until("the strap is found later", 12000, from(true, 98));
        ok("the ring was never asked", ring.asked.size() == asked);
        Live.end(ctx); Thread.sleep(700); ok("the strap is let go", s.link == null);

        // 5. No ring at all.
        fresh(false); s = strap(133); begin(false, RUN);
        until("a strap without a ring", 8000, from(true, 133));
        // 6. Ended while the strap is being looked for.
        Live.end(ctx); s.visible = false; Thread.sleep(700);
        begin(false, RUN); Thread.sleep(300); Live.end(ctx); s.visible = true; Thread.sleep(3000);
        ok("nothing connects after the end", s.link == null && Live.take(0, 0).getString("state").equals("off"));
        }
        if (part.isEmpty() || part.equals("2")) {
        // 7. In reach but without a number, again and again: the ring is left in peace after two tries.
        Live.dud = 0; ring = fresh(true); s = strap(0); begin(true, RUN);
        until("a strap with no number: the ring", 25000, from(false, 120));
        until("tried once more", 25000, new Is() { public boolean yes(JSONObject o) { return Live.dud == 2; } });
        until("and the ring again", 25000, from(false, 120));
        for (int i = 0; i < 60; i++) { Thread.sleep(100); ok("the ring keeps its turn", Live.take(0, 0).getString("state").equals("live")); }
        // 8. After End it reads a little longer and lets go by itself; going on again cancels that.
        Live.LINGER_MS = 1500; ok("a workout outlives the page", Live.keepsOn());
        Live.pause(ctx, true, true, 0); ok("an ended one doesn't", !Live.keepsOn());
        Thread.sleep(600); Live.pause(ctx, false, false, 0); Thread.sleep(2000);
        ok("keep going keeps the heart rate", !Live.take(0, 0).getString("state").equals("ended") && Track.stops == 0);
        Live.pause(ctx, true, true, 0);
        until("let go after End", 5000, state("ended"));
        for (int i = 0; i < 100 && RingLink.BUSY.get(); i++) Thread.sleep(50);
        ok("the ring is free before anything is saved", !RingLink.BUSY.get() && Track.stops == 1 && Live.take(0, 0).getJSONArray("samples").length() > 0);
        Live.end(ctx);
        }
        if (part.isEmpty() || part.equals("3")) {
        // 9. Android closes Lumen in the middle: what was read is still there when it opens again, and gone once it is saved.
        ring = fresh(true); s = strap(144); Live.JOT_MS = 0; begin(true, RUN); until("the strap again", 8000, from(true, 144)); Thread.sleep(4500);
        int had = Live.take(0, 0).getJSONArray("samples").length(); File copy = new File(ctx.getFilesDir(), "live.txt"), kept = new File(ctx.getFilesDir(), "kept.txt");
        ok("a copy is on disk", had >= 2 && copy.exists()); java.nio.file.Files.copy(copy.toPath(), kept.toPath());
        Live.end(ctx); ok("saved: the copy is gone", !copy.exists());
        kept.renameTo(copy); java.nio.file.Files.write(copy.toPath(), "17999".getBytes(), java.nio.file.StandardOpenOption.APPEND);
        Live.start(ctx, "Run", System.currentTimeMillis(), true, null, RUN, false, true, STRAP, true, 0);
        ok("opened again: the readings are back", Live.take(0, 0).getJSONArray("samples").length() == had);
        Live.end(ctx); begin(true, RUN); ok("a new workout starts empty", Live.take(0, 0).getJSONArray("samples").length() == 0); Live.end(ctx);
        // 10. The goal: one buzz when its minutes are up, none while paused, none when opened long after.
        long now = System.currentTimeMillis(); Live.start(ctx, "Treadmill", now - 59000, false, null, RUN, false, false, null, false, 1);
        Live.pause(ctx, true, false, now - 59000); Thread.sleep(2000); ok("paused: no buzz", Track.buzzes == 0);
        Live.pause(ctx, false, false, System.currentTimeMillis() - 59000); Thread.sleep(2200); ok("one buzz at the goal", Track.buzzes == 1);
        Live.goal(ctx, 2); Live.pause(ctx, false, false, System.currentTimeMillis() - 30000); Thread.sleep(800); ok("only one", Track.buzzes == 1); Live.end(ctx);
        Live.start(ctx, "Treadmill", System.currentTimeMillis() - 600000, false, null, RUN, false, true, null, false, 5); Thread.sleep(900); ok("long past: no buzz", Track.buzzes == 1); Live.end(ctx);
        }
        if (part.isEmpty() || part.equals("4")) treadmill();
        if (Sim.crash != null) { Sim.crash.printStackTrace(); System.exit(1); }
        System.out.println(n + " chest strap tests passed");
        System.exit(0);
    }
}
