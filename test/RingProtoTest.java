import com.ev.lumen.RingProto;
import java.util.ArrayList;
import java.util.List;

/* Checks Lumen's ring protocol code against the known answers in the reference project's own tests. */
public class RingProtoTest {
    static int n = 0;
    static void eq(String name, Object want, Object got) {
        if (!String.valueOf(want).equals(String.valueOf(got))) { System.out.println("FAIL " + name + ": want " + want + " got " + got); System.exit(1); }
        n++;
    }
    static List<RingProto.Packet> ps(String... hex) {
        List<RingProto.Packet> l = new ArrayList<RingProto.Packet>();
        for (String h : hex) l.addAll(RingProto.parseMany(RingProto.unhex(h)));
        return l;
    }
    public static void main(String[] a) throws Exception {
        // AES auth: reference project auth.rs known-answer vector
        byte[] enc = RingProto.encryptNonce(RingProto.unhex("4431967d8bacc2659743142b68391d9a"), RingProto.unhex("0e2d6a0a08c99b4365f458e6e97382"));
        eq("aes vector", "a38a8772d3acb6db5c2b516dd56987c8", RingProto.hex(enc));
        eq("auth request", "2f112d" + "a38a8772d3acb6db5c2b516dd56987c8", RingProto.hex(RingProto.reqAuthenticate(enc)));
        eq("nonce", "0e2d6a0a08c99b4365f458e6e97382", RingProto.hex(RingProto.findNonce(ps("2f102c0e2d6a0a08c99b4365f458e6e97382"))));
        eq("auth ok", 0, RingProto.findAuthResult(ps("2f022e00")));
        eq("auth other app", 3, RingProto.findAuthResult(ps("2f022e03")));
        // requests
        eq("sync time", "120900f15365000000000" + "2", RingProto.hex(RingProto.reqSyncTime(1700000000L, 2)));
        eq("get event", "100964000000ffffffffff", RingProto.hex(RingProto.reqGetEvent(100, 255)));
        eq("set key", "2410" + "4431967d8bacc2659743142b68391d9a", RingProto.hex(RingProto.reqSetAuthKey(RingProto.unhex("4431967d8bacc2659743142b68391d9a"))));
        eq("large get event", "2f0c4100" + "48740b4700000000" + "0008", RingProto.hex(RingProto.reqExtGetEvent(0xb5dfe2L, 2048)));
        // Large batches: the reference project's own bundle from a real ring, against the normal frames it gave for the same events
        String bundle = "a000" + "e57e13b4afb6c604ca0000d32c00a243b63b27ce5400" + "217f0f01cc16b71956f3385f8533c75a5425" + "5d4708bdbe013daf114d15"
            + "f47e10e72eac9555133d255451a806516b3f00" + "117f0f01a82ead954f9b3f59874fc8656449" + "114608fd0bcf0bb80bdd0c" + "d74709e1af013ab8054f1002"
            + "9d7e10c22d8c1e30db572ac21bcb055f963c6c" + "bf7f0f014755b44b5102544b4150cd5a6b24" + "50470983bd013cd0ec600b01";
        String[] plain = { "7e123c60ba00ca0000d32c00a243b63b27ce5400", "7f123d60ba00cc16b71956f3385f8533c75a5425", "47093061ba003daf114d15", "7e126c61ba00ac9555133d255451a806516b3f00",
            "7f126d61ba00a82ead954f9b3f59874fc8656449", "460a7b61ba00cf0bb80bdd0c", "470a5c62ba003ab8054f1002", "7e129662ba008c1e30db572ac21bcb055f963c6c", "7f129762ba004755b44b5102544b4150cd5a6b24", "470a8863ba003cd0ec600b01" };
        RingProto.Batch big = RingProto.decodeExtBatch(ps("2fa343" + bundle, "2f0a420a00000000000000" + "00"), 12214000);
        eq("large batch whole", true, big.whole);
        eq("large batch count", 10, big.events.size());
        for (int i = 0; i < plain.length; i++) {
            RingProto.Event e = big.events.get(i);
            eq("large batch event " + i, plain[i].substring(0, 2) + plain[i].substring(4), String.format("%02x%02x%02x%02x%02x", e.tag, e.ts & 255, (e.ts >> 8) & 255, (e.ts >> 16) & 255, (e.ts >> 24) & 255) + RingProto.hex(e.body));
        }
        String half1 = bundle.substring(0, 80), half2 = bundle.substring(80);
        String h1 = String.format("2f%02x43", 1 + half1.length() / 2), h2 = String.format("2f%02x43", 1 + half2.length() / 2);
        eq("split anywhere", 10, RingProto.decodeExtBatch(ps(h1 + half1, h2 + half2, "2f0a420a0000000000000000"), 1).events.size());
        eq("a lost packet: not used", false, RingProto.decodeExtBatch(ps(h1 + half1, "2f0a420a0000000000000000"), 1).whole);
        eq("a lost first packet: not used", false, RingProto.decodeExtBatch(ps(h2 + half2, "2f0a420a0000000000000000"), 1).whole);
        eq("fewer than the ring says: not used", false, RingProto.decodeExtBatch(ps("2fa343" + bundle, "2f0a420b0000000000000000"), 1).whole);
        eq("refused: not used", false, RingProto.decodeExtBatch(ps("2f0a420000000000000000ff"), 1).whole);
        eq("empty and fine", true, RingProto.decodeExtBatch(ps("2f0a42000000000000000000"), 1).whole);
        eq("no summary: not used", false, RingProto.decodeExtBatch(ps("2fa343" + bundle), 1).whole);
        // A normal batch says when some of it did not arrive
        eq("all arrived", false, RingProto.decodeBatch(ps(plain[0], plain[1], "1106020000000000"), 1).missing());
        eq("one missing", true, RingProto.decodeBatch(ps(plain[0], "1106020000000000"), 1).missing());
        // Where two batches meet
        List<RingProto.Event> ev = big.events;
        eq("overlap", 3, RingProto.overlap(ev.subList(0, 6), ev.subList(3, 10)));
        eq("no overlap", 0, RingProto.overlap(ev.subList(0, 5), ev.subList(5, 10)));
        eq("all of it again", 4, RingProto.overlap(ev, ev.subList(6, 10)));
        eq("too short to tell", "only 10 in common", RingProto.differs(ev, ev));
        eq("a burst at the end", 8, RingProto.burst(ev.subList(0, 9)) + 1);
        eq("feature", "2f03220b01", RingProto.hex(RingProto.reqSetFeatureMode(0x0b, 1)));
        eq("flush", "280100", RingProto.hex(RingProto.reqDataFlush()));
        // live heart rate (0.51): feature mode, subscription, and one beat frame 2f 08 28 02 status state t t lo hi
        eq("live mode", "2f03220203", RingProto.hex(RingProto.reqSetFeatureMode(RingProto.FEATURE_DAYTIME_HR, RingProto.MODE_LIVE)));
        eq("live subscribe", "2f03260202", RingProto.hex(RingProto.reqSetFeatureSubscription(RingProto.FEATURE_DAYTIME_HR, RingProto.SUB_LATEST)));
        int[] beat = RingProto.liveBeat(ps("2f0828020001000058" + "12").get(0));
        eq("live beat ibi", 600, beat[1]);
        eq("live beat bpm", 100, beat[0]);
        eq("live beat invalid", null, RingProto.liveBeat(ps("2f0828020001000058" + "22").get(0)) == null ? null : "beat");
        // one missed beat, or a hand that hides every other beat now and then, never shows as a heart rate
        RingProto.Beats bs = new RingProto.Beats();
        eq("beats: too few", 0, bs.add(1000, 0) + bs.add(1000, 1000) + bs.add(1000, 2000));
        eq("beats: middle", 60, bs.add(1000, 3000));
        eq("beats: one missed beat", 60, bs.add(2000, 5000));
        eq("beats: after a gap", 0, bs.add(1000, 30000));
        RingProto.Beats mix = new RingProto.Beats(); int said = 0;
        for (int i = 0; i < 20; i++) said += mix.add(i % 2 == 0 ? 353 : 706, i * 600L);
        eq("beats: no agreement", 0, said);
        // workout heart rate (0.125): reference project exercise_start and feature_latest
        eq("workout settings", "2f0729030e003732be", RingProto.hex(RingProto.reqWorkoutHr(14, 55, 190)));
        eq("workout mode", "2f03220302", RingProto.hex(RingProto.reqSetFeatureMode(RingProto.FEATURE_EXERCISE_HR, RingProto.MODE_REQUESTED)));
        eq("workout latest", "2f022403", RingProto.hex(RingProto.reqFeatureLatest(3)));
        eq("workout settings taken", true, RingProto.accepted(ps("2f032a0300").get(0)));
        eq("workout settings refused", false, RingProto.accepted(ps("2f032a0301").get(0)));
        eq("workout bpm", 170, RingProto.workoutBpm(ps("2f0f2503000202000005100" + "01daa00ab1b").get(0)));
        eq("workout bpm not available", 0, RingProto.workoutBpm(ps("2f0f250302000000000510001daa00ab1b").get(0)));
        eq("workout bpm none yet", 0, RingProto.workoutBpm(ps("2f0f250300020200000510001d0000ab1b").get(0)));
        eq("workout bpm is not a beat", null, RingProto.liveBeat(ps("2f0f250300020200000510001daa00ab1b").get(0)) == null ? null : "beat");
        eq("battery", "0c00", RingProto.hex(RingProto.reqBattery()));
        // Ring 5 packs several frames in one notification
        List<RingProto.Packet> many = RingProto.parseMany(RingProto.unhex("0d01591302aabb2f022e00ff"));
        eq("parse many count", 3, many.size());
        eq("parse many tags", "13", Integer.toHexString(many.get(1).tag));
        // legacy batch: one event at ts 100 and the 0x11 summary (reference project history.rs)
        RingProto.Batch b = RingProto.decodeBatch(ps("43086400000074657374", "1106000000000000"), 0);
        eq("batch events", 1, b.events.size());
        eq("batch ts", 100, b.events.get(0).ts);
        eq("batch body", "74657374", RingProto.hex(b.events.get(0).body));
        eq("batch left", 0, b.bytesLeft);
        eq("batch next", 101, b.nextCursor);
        // replayed events below the cursor are dropped; no summary means a dropped link
        RingProto.Batch r = RingProto.decodeBatch(ps("43086400000074657374", "4308c800000074657374"), 150);
        eq("replayed", 1, r.replayed);
        eq("kept", 1, r.events.size());
        eq("no summary", -1, r.bytesLeft);
        // a jump of more than 180 days is rejected
        RingProto.Batch j = RingProto.decodeBatch(ps("430664000000aaaa", "4306ffffff0fbbbb", "1106000000000000"), 50);
        eq("jump rejected", 1, j.rejected);
        eq("bytes left", 0x1234, RingProto.decodeBatch(ps("110600003412" + "0000"), 0).bytesLeft);
        // a worn ring's live tail: a few fresh events after the ring said nothing is left
        RingProto.Batch t = RingProto.decodeBatch(ps("430664000000aaaa", "430665000000bbbb", "1106000000000000"), 90);
        eq("tail batch", true, t.tail(90));
        eq("backlog batch is no tail", false, RingProto.decodeBatch(ps("430664000000aaaa", "1106000010000000"), 90).tail(90));
        eq("empty pass is no tail", false, RingProto.decodeBatch(ps("1106000000000000"), 90).tail(90));
        StringBuilder full = new StringBuilder();
        for (int i = 0; i < RingProto.TAIL_BATCH_EVENTS; i++) full.append("4306").append(RingProto.hex(new byte[]{ (byte) (100 + i), 0, 0, 0 })).append("aaaa");
        eq("a full batch is no tail", false, RingProto.decodeBatch(ps(full.toString(), "1106000000000000"), 90).tail(90));
        eq("factory reset bytes", "1a00", RingProto.hex(RingProto.reqFactoryReset()));
        // 0.75: which ring a search connects to
        List<String> one = java.util.Arrays.asList("AA:00:00:00:00:01"), two = java.util.Arrays.asList("AA:00:00:00:00:01", "AA:00:00:00:00:02");
        eq("no ring seen", null, RingProto.choose(new ArrayList<String>(), null));
        eq("the only ring", "AA:00:00:00:00:01", RingProto.choose(one, null));
        eq("the only ring, though not the known one", "AA:00:00:00:00:01", RingProto.choose(one, "AA:00:00:00:00:09"));
        eq("the known ring among two", "AA:00:00:00:00:02", RingProto.choose(two, "aa:00:00:00:00:02"));
        String refused = null;
        try { RingProto.choose(two, null); } catch (Exception e) { refused = e.getMessage(); }
        eq("two rings, none known", "More than one ring was found. Move other rings away, then try again.", refused);
        refused = null;
        try { RingProto.choose(two, "AA:00:00:00:00:09"); } catch (Exception e) { refused = e.getMessage(); }
        eq("two rings, the known one not there", "More than one ring was found. Move other rings away, then try again.", refused);
        eq("case by its service", true, RingProto.isCase(true, null));
        eq("case by its name", true, RingProto.isCase(false, "Ring 5 Charging Case"));
        eq("a ring is no case", false, RingProto.isCase(false, "Ring 5"));
        eq("a nameless ring is no case", false, RingProto.isCase(false, null));
        eq("log time", "2.4 s", RingProto.secs(2449));
        eq("log time never negative", "0.0 s", RingProto.secs(-5));
        System.out.println(n + " ring protocol tests passed");
    }
}
