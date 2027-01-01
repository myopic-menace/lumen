# Third-party notices

The ring protocol in `src/com/ev/lumen/RingProto.java`, `src/com/ev/lumen/RingLink.java` and `assets/web/js/ring.js` is ported from Th0rgal's open ring protocol project, used under its MIT License:

```
MIT License

Copyright (c) 2026 Thomas Marchand

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ZXing for JavaScript (@zxing/library 0.21.3)

assets/web/js/zxing.min.js is from https://github.com/zxing-js/library, licensed under the
Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0). Unmodified.

## Jost font

assets/web/fonts/jost-*.woff2 and res/font/jost_*.ttf (Jost, Copyright 2020 The Jost Project Authors,
https://github.com/indestructible-type/Jost) are licensed under the SIL Open Font License, Version 1.1
(https://openfontlicense.org). The .woff2 files are the Latin subsets published by Fontsource (@fontsource/jost 5.3.1,
weights 300, 400, 500 and 600), unmodified. The .ttf files are the same four files unpacked from WOFF2 to TrueType
with fontTools, and their line spacing (ascent 960, descent 260, from 1070 and 375) is tightened so the home-screen
widgets keep their density; the letter shapes are unchanged. Duskfall 2.0, the design standard Lumen follows, names Jost.

## Sleep lab nights behind the sleep stage estimate

assets/web/js/stagesnet.js holds weights taught on, and not copies of, two open datasets:
- Bitbrain Open Access Sleep (BOAS), Lopez-Larraz et al., OpenNeuro ds005555, CC0. test/stages.night.json holds one of its nights, reduced to
  pulse intervals, movement and stages.
- Haaglanden Medisch Centrum sleep staging database 1.1, Alvarez-Estevez and Rijsman, PhysioNet, Creative Commons Attribution 4.0
  (https://creativecommons.org/licenses/by/4.0/). Only heartbeat times and stages were used.
