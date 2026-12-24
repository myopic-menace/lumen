# Lumen 0.133.7

Fixes only. Nothing looks different.

- Reading Health Connect, bringing in files, exports and the GitHub export now finish when you switch apps or the screen turns off.
- When Health Connect won't hand over one kind of data, Lumen still brings in the rest and says what is missing. It tries again the next time you open Lumen, and never treats a partial read as complete.
- One file that can't be read or written no longer stops the others.
- Food search tries again after a dropped connection, checks a second Open Food Facts search when the first finds nothing, and says when a database didn't answer.
- The GitHub export tries again after a dropped connection.
- Lumen is offered for more kinds of files from other apps, and a Lumen backup opened that way can be restored.
- Heart rate reads during the day carry on after your phone cuts one short.
- A shared file is no longer brought in a second time when you come back to Lumen.
