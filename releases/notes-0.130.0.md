# 0.130.0

**Ring syncs finish when you leave Lumen**
- Start a sync, open another app, turn the screen off: it keeps going. No new permission. A sync over ten seconds shows a small silent notification while it runs.
- If the ring drops its connection, the same sync connects again and carries on where it stopped.
- If a sync still gets cut off, opening Lumen again picks it up right away. Before, it could wait half an hour.

**Quicker ring syncs**
- Lumen reads the ring in much bigger pieces, if your ring's big pieces match the normal ones exactly. The first long sync checks that, so the gain starts partway through it.
- It asks for Bluetooth's faster mode, saves less often while reading, and skips a dozen questions to the ring it never needed.

**Nothing missed, nothing doubled**
- Lumen now checks that every reading the ring says it sent has arrived, and asks again if not.
- Readings that fall between two pieces can no longer slip through.
