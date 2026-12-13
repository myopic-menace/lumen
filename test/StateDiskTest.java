package com.ev.lumen;
import java.nio.file.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

public class StateDiskTest {
    static void check(boolean b) { if (!b) throw new AssertionError(); }
    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("lumen-test");
        StateDisk disk = new StateDisk(dir.toFile());
        Path main = dir.resolve("state.json"), tmp = dir.resolve("state.json.tmp");
        try {
            check(disk.read() == null);
            Files.write(tmp, "first".getBytes(StandardCharsets.UTF_8));
            check(disk.read().equals("first"));
            disk.write("saved");
            Files.write(tmp, "half".getBytes(StandardCharsets.UTF_8));
            check(disk.read().equals("saved"));
            disk.write("next");
            check(disk.read().equals("next"));
            for (byte[] bad : new byte[][] {new byte[0], new byte[] {(byte)0xff}}) {
                Files.write(main, bad);
                try { disk.read(); throw new AssertionError(); } catch (IOException expected) {}
            }
            disk.preserve();
            disk.write("restored");
            check(disk.read().equals("restored"));
            try (DirectoryStream<Path> copies = Files.newDirectoryStream(dir, "recovery-*")) {
                check(Arrays.equals(Files.readAllBytes(copies.iterator().next()), new byte[] {(byte)0xff}));
            }
            System.out.println("State storage checks passed");
        } finally {
            for (java.io.File f : dir.toFile().listFiles()) f.delete();
            Files.delete(dir);
        }
    }
}
