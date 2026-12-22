# Better reminder times (0.118)

When something is regularly done at another time than its reminder, the evening check-in asks whether to move the
reminder. Nothing moves without a yes. Rules in `js/remtimes.js`, tests in `test/remtimes.test.js` and
`test/remtimes.smoke.js`.

## Only times that are clearly real

People log things later than they did them. An entry gets `did` (the real moment) only from:

- one tap on its own day: Had It, or a habit's Done in the app, on a widget or on the reminder
- a time the person typed (`typed`), or the start of a timer they ran

Nothing is marked for evening check-in answers, "At 9:00", other times Lumen fills in, past days or imports. These are
marked but ignored:

- logged within 5 minutes of something else (catching up), unless the time was typed
- a food time ticked once the next one was due
- days away, unwell, resting, gentle, or that started late (`LumenDay.shiftOn`)
- a timed habit ticked by hand

## When it asks

All of these, over the last 28 days: 8 or more real times spread over 14 days or more, three quarters of them within
20 minutes of the middle, and so are 3 of the last 4. The new time (rounded down to 5 minutes) is 20 minutes to 2 hours
from the reminder. One question an evening. After an answer that reminder is left alone for 60 days, and a time changed
by hand starts it over.

## What it can move

- habits done once a day with one reminder
- set food times, in order and half an hour apart; the last one never moves later
- care routine reminders

Never medication, on the list or kept as a habit. Supplements follow parts of the day and check-ins follow sleep, so
they have no time of their own to move.

`S.remLearn = { seen: { key: { cur, since, until } }, last }`
