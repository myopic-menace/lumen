package com.ev.lumen;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** Only a confirmed absence of both files means first launch. */
final class StateDisk {
    private final File primary, pending;
    StateDisk(File dir) {
        primary = new File(dir, "state.json");
        pending = new File(dir, "state.json.tmp");
    }
    private File source() {
        if (!Files.notExists(primary.toPath())) return primary;
        return Files.notExists(pending.toPath()) ? null : pending;
    }
    String read() throws IOException {
        File f = source();
        if (f == null) return null;
        byte[] bytes = Files.readAllBytes(f.toPath());
        if (bytes.length == 0) throw new IOException("Empty saved state");
        return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
    }
    // Only used before an explicitly confirmed recovery from a damaged state.
    void preserve() throws IOException {
        File f = source();
        if (f == null) throw new IOException("Original unavailable");
        File copy = File.createTempFile("recovery-", ".json", primary.getParentFile());
        try (FileOutputStream out = new FileOutputStream(copy)) {
            Files.copy(f.toPath(), out);
            out.getFD().sync();
        } catch (IOException e) {
            copy.delete();
            throw e;
        }
    }
    void write(String state) throws IOException {
        if (state == null || state.isEmpty()) throw new IOException("Nothing to save");
        // If a first write was interrupted, keep its only copy until replacement succeeds.
        File tmp = source() == pending ? new File(primary.getParentFile(), "state.replacement.tmp") : pending;
        try {
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(state.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            Files.move(tmp.toPath(), primary.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            pending.delete();
        } finally {
            tmp.delete();
        }
    }
}
