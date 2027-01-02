package com.ev.lumen;

import java.io.IOException;
import java.util.List;

/* Before Lumen's files in the export folder are replaced by another phone's, or by what is left after the records here
   were deleted or replaced: a copy of each beside it, "lumen-data-before-2027-01-01.json", numbered when that name is
   taken. Apart from Android so a desktop JVM test can check it. */
final class Keep {
    private Keep() { }
    interface Place {
        boolean has(String name);
        byte[] read(String name) throws IOException;
        void make(String name, byte[] text) throws IOException;
    }

    /* The first copy's name, or null when there was nothing to keep. Any failure is thrown: nothing may be replaced then. */
    static String copies(Place p, List<String> names, String day) throws IOException {
        String first = null;
        for (String name : names) {
            if (!p.has(name)) continue;
            byte[] was = p.read(name);
            if (was.length == 0) continue;
            int dot = name.lastIndexOf('.');
            String stem = name.substring(0, dot) + "-before-" + day, end = name.substring(dot), to = stem + end;
            for (int n = 2; p.has(to); n++) to = stem + "-" + n + end;
            p.make(to, was);
            if (first == null) first = to;
        }
        return first;
    }
}
