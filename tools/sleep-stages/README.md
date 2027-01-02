# Teaching the sleep stage networks

Makes `assets/web/js/stagesnet.js`. Needs Python with numpy, scipy and torch, Node and about 2 GB free. What it is and how well it does: `docs/SLEEP-STAGES.md`.

Work in an empty folder with these files in `code/`, next to empty `data/ch`, `ext`, `js`, `resp` folders:

1. Put each night's `channels.tsv` (psg as `<n>p.tsv`, headband as `<n>h.tsv`), events (`<n>e.tsv`) and `participants.tsv` from OpenNeuro `ds005555` in `data/ch`.
2. `python3 extract.py b 1 2 ... 128` and `python3 extract.py h 1 ... 154` download the nights one by one and keep only beats, movement and the experts' stages in `ext`.
3. `python3 tojson.py`, then `node feat.js js/*.json` (run from this folder in the repo).
4. Check: `AL=.4 python3 train.py <fold 0 to 4> <name> 24 45` leaves a fifth of the people out each time.
5. Final: `AL=.4 python3 final.py <1 to 3> 24 45`, then `python3 export.py stagesnet.js final_24_1.pt final_24_2.pt final_24_3.pt`.

No one's own ring readings are used for teaching, and none are in the repo.
