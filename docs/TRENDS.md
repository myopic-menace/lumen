# Today, Log and Health (0.147.0)

Everett picked every part of this layout from a page of choices on Dec 28 2026. Less on each screen, and a home for
everything that left it.

## Today

From the top: the day with arrows to earlier days, Readiness, Sleep and Movement with their seven days, and **one card**
(`dayLine`). Safety and illness notes, a running tag timer and the ring's sync line show only when there is something to say.

The card has at most two rows:

- **What is due** (`lineDue`): a medicine first, then by time, then a workout or an experiment that waits for an answer. A row
  with a ring logs with one tap. "+2" says how many more wait on Log. With nothing due, `lineAlso` shows the week on a Sunday,
  an experiment's result, a visit coming up or a backup that is overdue.
- **One next step** (`todayAction`): a tap opens why, Start and Not today. In the evening tonight's step takes its place
  (`eveStep`), and after the evening review it says Done for today.

| Was on Today | Is now |
| --- | --- |
| Tonight, sleep debt | The Sleep score's sheet |
| Stress | The Readiness score's sheet |
| Gym plan | The Movement score's sheet |
| The walk to the calorie target, this week's cardio and strength, workout recap, day mode | The Movement score's sheet, under This week and more |
| Your usual foods, a workout Lumen noticed, the experiment's question | Log |
| Daily timeline | The three dots on Log |
| Longevity roadmap | The big number on Health |
| Pinned numbers | Pinned in Every number (`S.trendPins`) |
| When night colors start | Settings, Wind-down |

The Movement score is the one number for movement (Everett's pick, Jan 2027): Today's tile and the Movement page say it with one word
(`moveWord`), and the Health page opens with it. The day's active calories and steps are under This week and more; their goals are in Targets.

Movement is one sheet (`moveNow` above the score's parts, `moveMore` folded under them). `bsheet:move` opens the same one.

## Calm by default

Since Jan 2027, on every screen outside Log and the roadmap:

- An explanation waits behind a small "i" (`why`) or a fold (`detail`). What stays is a name, a number and what to tap.
- A number is said once. A subject's list leaves out the number its page opens with.
- A screen is a few cards of one-line rows (`quietCard`): `quietRow` goes somewhere, `quietFold` opens in place. Name on the
  left, a short value on the right, and long names wrap instead of being cut off.
- A switch (`toggle`) is its name and the switch. Pressing the name shows what it does. Where the explanation has to be read
  first, use `toggleSaid` (the sleep coach's safety questions).
- What is rarely needed on a page waits under three dots in its header (`dotMenu`).
- A page that needs one explanation has its "i" in the header (`headWhy`), never loose between cards.
- One thing has one name everywhere: the menu line, the page it opens, its sheet and its toast. A number page is titled with
  its subject's short name (Heart, Labs, Weight). Something for the day is "Day mode", a pinned number is "pinned".
- Age, sex, altitude and smoking are under Settings, Goals and units, About you. The weight for ring calories is on that page
  too, and how long a usual stays is under Settings, Food.
- Everything setup asks can be changed on its own: sleep times under Goals and units, the morning check-in and evening
  review under Reminders and nudges, the floor under Daily floor. The first screen offers Restore a backup.
- Every fold ends in the same small arrow, never in the words Show or Hide. How scores work has one card per score, with
  each part's share at the end of its line. A number has the name from its own page wherever it appears.
- Back goes to the page something was opened from, in one press: a chart or a settings page opened from Today goes back to
  Today, a number to the list it was picked from, a short log sheet closed with nothing saved to the page under it.
- A number taken now and then opens on the shortest range with a chart, or else the one that holds its only reading.
- Search: two or three letters match only the start of a word, and a settings page typed by its name comes first.
- At large text a word is never cut in two; look-check.mjs reports it as CUT WORD.
- Nothing that warns is folded: a missing permission, a ring that isn't paired, words that send someone to a doctor.
- "Usual" and "about the same" are said by leaving the change out.
- A score's sheet shows one thing to try, for the part that costs the most. The others are under What 100 takes.
- Folding never removes anything: `test/calm.smoke.js` checks that each thing is still there.

The nine screens Everett picked on Jan 1 2027, and where things went:

| Screen | In sight | One press away |
|---|---|---|
| A subject's page | chart, this week's targets, what would help | its bars and reminder, readings, lifts, score, rating, what affects it |
| Tonight | bedtime, the plan | the why behind "i"; Reminders; More: reasons, sleep coach, caffeine, alcohol, phone settings |
| Supplements | a box and a name each, Take all | name: details, Skip, Change; "Now": another time; dots: add, manage, one-off dose |
| Foods | name, calories, plus; yesterday's meal as the first line | name: another amount |
| Lifting (`liftNow`) | today's gym plan workout, or the built-in one that is next, with one Start | gym plan, routines, repeat, built-in, pick exercises |
| A workout | the exercise you are on, and what is next | the whole list; dots: add, skip, per hand or total, log something else |
| Labs | latest value of each test, by date | history, reference, notes, edit; key markers; other numbers |
| Every number | pinned numbers, then subjects, a line each | each subject's numbers |
| Settings pages | switches and targets | what each one does, hours, optional targets |

Twenty more, picked the same day. A line with a round button at its end is `ckRow`: an empty ring to tick, a tick to take
back, a plus or a play (`ckBtn`).

| Screen | In sight | One press away |
|---|---|---|
| Tags (`viewTag`) | tags that repeat, with a tick; the ones now and then, with a plus | All tags: recent, sorting, the whole list; Edit: the recurring tags sheet |
| One tag | Yes and No | Time; Repeats; More: timer, clear, pin, pick more with it, remove an estimate |
| Bathroom | a plus for each, last night's wakes, read a photo | name: type or shade, details |
| Movement | favorites with a play button | name: minutes; gym plan, lifting, all cardio, log a past workout |
| Food | set times with a tick, the day's calories once, other food | a time: what it was, half, skip, other food; Nutrition; Meal times: list, meals or set times, reminders, plan a meal, stop |
| Evening review | what is missing, a line each; all supplements on one ring | name: each dose, sub-questions; If you like: feeling, what helped, people, note, details |
| A subject's page | the ways on are symbols (`hl-ways`), colored by rating | score, rating, what affects it, its own pages |
| An empty subject | one line, one button | More: what would help and the ways on |
| Health's More | one list | |
| A number (`numPage`, one page from Today and from Health) | the number, 7, 30, 90 days or Year, and its chart. "Your usual" is always the 30 days before | stages, highest and lowest with the average, by weekday, each night, what affects it, compare, other numbers |
| Export and backup | save, restore, and a line for each kind of copy with On or Off. A copy that failed says Not saved and lies open | the settings of each copy |
| Care | names, the day each was last logged, checkups due | reminder times, what the evening review asks |
| All numbers | name and number, an arrow when away from usual | usual and chart |
| Targets | done of goal, and Behind | why and notes behind "i"; Longer trends |
| What affects you | the bedtime chart, what holds up | checked with nothing to report, discoveries, more patterns, how it works |
| Today without a night | said once beside Readiness, Sync now and the newest night | |
| A score's sheet on Today | the headline, then lines | what made it, last night's numbers, trends |
| Gym | today and one Start | exercises, the week, balance, benchmarks; dots: turn it off |
| Balance | one Start and the safety line | the moves, sore places, the one-leg test |
| Fitness check | a line for each test | its boxes; Save shows once one is filled in |
| Settings | names, and a value only when it needs acting on | each page; recurring tags |

Sixteen more, picked on Jan 2 2027. An explanation about a whole page is the small "i" in its header (`headWhy`).

| Screen | In sight | One press away |
|---|---|---|
| Body clock (`viewClock`) | natural sleep once; how far weekdays and weekends are from it | their hours, the margin |
| Long-term stress | the word, twelve weeks, what moved the wrong way | everything at its usual |
| Sleep coach | the wake time, one button; the six-week program | why, two weeks of mornings, regularity; dots: stop |
| Discoveries | a line per tag: what was found, or nights to go | both sides, how it was counted |
| More patterns | five lines with what each found | each section |
| A number's history (`viewArea`) | the chart | its key and comparison behind "i"; ends, weekdays, each night, the other numbers |
| A rating (`viewWholeArea`) | the word, its readings, what raises it | why; how it is rated. Open when it says to see a doctor or has no rating yet |
| What would help | what to do and what it adds | bars, reason, reminder, the score's points |
| Compare with | the likeliest four (`LIKELY`) | All numbers |
| Care (`careBody`) | the newest of each, its day when not today | also logged, never logged, ratings. A rating that needs work stays in sight |
| A roadmap step (`stepPage`) | the goal, the week, Start, another way | why, a rough day, More: how, where it goes, when it changes |
| Workout recap | the week | heart rate zones, eight weeks |
| Breathing | four play buttons | name: what it does; minutes |
| Ring | last sync, battery, a round sync button | key, file, sources, More. An unsaved key and a blocked sync keep their words |
| Cycle | the day, Log period, Symptoms, lines; "not birth control" | calendar, history, temperature, patterns |
| Medicine | the next dose, Log dose; "ask your prescriber" | feelings, after each dose, past doses, schedule and reminder |

## Log

Calories, then one line for each thing still due. Later today and what is logged are folded (`ll.later`, `ll.done`), and
adding something is the row of symbols at the bottom.

Every sheet shows one thing at a time (Everett, Jan 1 2027: "still very busy"):

- The plus starts with the eight kinds logged most (`llFront`); Everything else holds the rest. Private kinds are only there.
- The time is one quiet button, "Now" (`llWhen`). Its choices open on a tap and close once one is picked.
- A few chips, then More. In Exercise, More is its own sheet (`acts`), with yard work, climbing and a box for anything else.
- Exercise keeps muscles, distance, effort, fitness results and favorites behind Details. The muscle choice is saved only
  when it is tapped; otherwise `muscle.js` goes by the name.
- Journal is one box. What is written stays until it is saved (`noteDraft`). Details opens the whole form with it.
- Other, beside a drink, is any amount with plus and minus (`amt`). Cocktail and spirits are there too.
- Food stays open for the next one (`s.got`); Undo takes the last one back and the count follows.
- A food or a supplement shows its short name (`foodname.js`): "Huel", with its kind on the line below when there is more than
  one. The saved name stays whole and is on the page of the entry. Two supplements that would read the same stay whole.
- Breakfast, lunch and dinner are only there when the Food page is set to Meals (`byMeal`). Otherwise food goes by its time.
- Typed in the plus, a saved food or a dose not taken yet is one tap on today, with Undo. An earlier day asks the time first.
- Food on an earlier day offers the usual times of day (`llusual`); the clock beside them opens day and time.
- Words Lumen does not know can be a tag in one tap (`llastag`). Only words that could be food are asked how big it was (`NO_FOOD`).
- The time word on a due dose opens its choices (`dose`): took it now, took it at its usual time, skip. Several doses at one time
  say the same for all of them, and One by one is the list.
- A dose's reminder opens that dose (`dose`, `arg` time|day|item); a food time's opens Log. Nothing is logged by the tap.
- Forms: a medicine shows name, dose, when and Remind me; on hand, ingredients and the note for the doctor are one fold. A food
  shows what, amount, calories and protein; the other nutrients are one fold.
- A row on the Food page opens the same small sheet as a row on Log (`llfix`). The time shows when a food is there twice.
- `LumenSaid.plain` turns everyday ways of putting it ("legs", "double espresso", "nap 1-1:30") into words the rest reads. Add a
  new one there. A medicine typed without an amount takes the one it had last time and says so.
- Foods said one after another without a pause ("eggs bacon toast coffee") are taken apart only when each is a whole name on its own
  (`apart` in voice.js). A number that could not be read is never dropped in silence: the row says Check.
- "Undo", "delete last huel" and "change my coffee" list what was logged that day (`mendRows`).
- "Skipped magnesium" marks the dose as skipped. A lift with no sets ("bench") offers the last ones again.
- "Water" with no amount is the amount logged most. A bare number within 5% of the last weight is a weight.
- The symbols at the bottom are the kinds used most, always in the same order (`llFast`). Blood pressure and weight keep theirs,
  unless something used far more often would be left out.
- Recurring tags (`rtags`, `rtag`, `rtadd`) open from the three dots on Log, the Tag sheet and by typing "recurring". One line
  each; a tap opens skip tonight, nights away, usual length and stop. "Mouth tape every night" and "no earplugs tonight" work
  when typed. See [NIGHTLY-TAGS.md](NIGHTLY-TAGS.md).
- Typed tags can carry minutes ("nap 30 min"). How someone feels, a nap or a trip is never offered as a meal.
- Typed in the plus: a question is answered from the log or declined, and never offers anything to log (`askRows`, `countRow`).
  "Last advil" with none logged says so. What the ring fills in ("readiness", "last HRV", "last night") opens its page (`RING_PAGES`, `llplace`).
- A slip of the thumb is read as the word that was meant (`spell` in voice.js): one letter off from exactly one everyday word, or from a
  long word in the name of a food or supplement of your own. Real words that lie that close (`SOUND`, from the npm list `wordlist-english`),
  every word of the food list and your own names stay as typed. Adding to `SPELL` means adding its real-word neighbors to `SOUND`.
- Small things are counted by the piece (`PIECES` in foods.js): 15 fries are fifteen fries, not fifteen orders. Six or more of anything else kept
  by the cup, ounce or plate is asked, not guessed.
- Numbers said as words become figures first (`figs` in said.js). "Nine thirty" is a time unless a weight or a load is meant.
- Two things in one sentence each keep their own hour. An evening food makes only its own hour an evening one.
  "Stop taking", "refill" or "remind me" about a medicine opens its own page (`medRows`). "X gone" puts the end on that symptom's note.
- Several things typed at once show one to a line. A number after a name is how many ("eggs 2 at 8, toast 1"); after a run it is miles ("ran 3 in 28").
- A medicine nobody listed is known by its name (`PILLS`) or by the milligrams after it (`drug`). Words that say how often it is taken open its page (`medRows`).
- Words for the app itself (settings, a note, what's left, "skip weight today") are `cmdRows`. An hour in "delete the 9am huel" picks which one.
- A dose has plus and minus on its own sheet (`llQOf`), and a symptom has mild, moderate and strong. So does food counted or weighed, "2 eggs", "6 oz" (`llCounted`); one bottle or plate keeps half, one and a half, double. Undo there also puts back its caffeine and alcohol.
- Change stands beside Undo after one thing is typed or said, as after a tap.
- An entry opened to change shows what it holds. Empty boxes are in "More details"; a lift's variant, load, sides, effort and note are
  in one fold whose line says what is set. A check-in opens on its sliders and saves as they move; Details has the rest.
- After a one-tap log on Log, Change sits beside Undo and opens the entry.

## Health

The tab is called Health; the code still says `trends`. Its first page (`viewHealth`) has as few words as it can have:

- Longevity as one big number with this week's one step (`hlLong`).
- Eight subjects and More, always in the same order and all built the same way (`hlRing`). The ring gives the state from the
  Whole health page; Heart uses the day's Readiness, and Movement the lower of its rating and this week's Movement score. A state is never color alone: needs work has a "!" and the
  spoken name says it.
- More (`hlMore`) has Mood, Checkups, Bathroom and care, Targets, What would help, What affects you, Whole health, Look back and
  Every number. Bathroom and care never shows a state.

**A subject's page** (`viewSubject`) has the same order every time: the main number against the usual with seven days as
bars, then one card: this week's targets for it, what would help, every reading, then its score, its rating and what affects
it. A page without a main number has its readings open. The two subjects beside it are at the bottom, or a sideways swipe away. Every number belongs to one subject
(`subjOf`), so nothing is listed twice.

A tile with a "!" has its reason as the first line on its page ("Why it needs work"), never inside a fold. The Heart tile needs
work whenever the roadmap asks for a doctor about a heart rate that has climbed for months (`roadSlide`), however good the morning.
With nothing logged, the page offers the first entry instead of a list of what is missing. Readings, lifts and the last fold stay
open once opened, until Lumen closes (`foldKept`). The tiles are three across at every phone width.

**Seven days** is the first range, compared with "your usual", the four weeks before. Longer ranges compare with the same
stretch before. The range goes back to seven days when the tab is tapped. A number with
too few readings in seven days (food included) opens on the shortest range with a chart, and one with no chart at all has no ranges.

**An explanation** sits behind a small i (`why`), never on the page itself. Symbols follow [SYMBOLS.md](SYMBOLS.md).

**What would help** (`viewHelp`, `pointCards`) shows at most one card per score, the biggest gain first. A score is a weighted
average of its parts, so each part has a share of the 100 points and earns some of it every day (`js/points.js`). It needs 4
scored days and a gain of at least 3 points, and leaves out parts nobody can act on. Evidence is shown only when it
qualifies: a pattern that held up (see [PATTERNS.md](PATTERNS.md)), a repeated comparison, the bedtime scores, or two groups
of at least 6 days whose gap is more than twice what chance gives. Sample data never gets a comparison or a reminder, and
while the sleep-window program runs nothing here asks for an earlier bedtime. A subject's page shows the card for its own
score; the score's sheet has the shorter tips for each part.

**Every number** (`viewTrends`) is the full list with its search: up to six starred first, then by subject. Numbers logged
by name (a lab result, a test, a body measurement) become metrics of their own, one per name and unit, as soon as they have
one reading. Both periods use one source, a day with no reading is a gap, a running total leaves today out, and a measure
needs three readings before it is averaged. A second metric is dashed and drawn on its own scale, so only the shapes can be
compared.

**Targets** shows this week, Monday to today, against each target that is set, with one of four standings.

- On target: the week's target is met (for an average, within 2% of it).
- On the way: a weekly total is at least 90% of what the days already over asked for. An average within 10% reads "Close".
- Behind: short of that. Cardio and strength can go on any day, so a day without them is not behind. They are once the days left,
  today too, would each have to hold more than a quarter of the week's minutes, or strength on two days in a row.
- No data yet: nothing recorded this week. It is never counted as a miss.

Rest days ask for nothing. Under it, the last four weeks are set against the four before, and "More checks" keeps the slower
comparisons.

**What affects you** (`movesBody`) has the best bedtime, only when the scores differ by 3 points or more, the one optional
suggestion, the forecast when it has beaten the plain average, what holds up, and the other comparisons in a fold.

## Like with like

- Nights the ring sends without stages are estimated by Lumen, and lying awake reads as asleep more often there than in the maker's own nights. `SC.sleepHow(r)` says how a night was read and `SC.alike(days, list)` keeps the days read like the newest one. Every usual, need, debt, month, experiment and best bedtime goes through one of those or `srcOf` in app.js.
- A night that is only a time in bed (`sleepEstimated`) is shown, drawn fainter and never averaged in as time asleep.
- Unfinished totals (steps, calories, stress time) leave today out. Per-week counts are divided by finished days.
- When the time before was measured another way, a look-back says "measured differently" and names no change.
- A tip from a person's own nights has to clear a bar that grows with how many things were compared and how few nights there are (`bar` in optimize.js, `tbar` in personal.js, `chance` in visit.js, `stands` in bedtime.js, `even` in Discoveries). With nothing going on, each is wrong a few times in a hundred. test/math-alike.test.js checks that.
- Blood pressure is judged everywhere by the newest 7 days with readings in the last 30, from 3 days on (`pressure` in watch.js). A change compares two averages that share no day.
- A lab's printed bands are read by name: the one called normal is the range (`bounds` in longlabs.js).

## Code

`js/clear.js` holds the parts that can be tested without a screen: `energy`, `walkMin` and `standing`. The views are in
`js/app.js`, under "0.140 Health". Starred metrics are saved as `S.trendPins`. The saved ids of the old tabs and topics
(`explore`, `patterns`, `recovery`, `habits` and so on) still open the right page (`SUBJOLD`). `test/health.smoke.js` opens
every subject, every link on it and the way back.

## Scoring (0.145.0)

`js/score.js` turns readings into the three daily scores; `js/longevity.js` adds up a day's training and works out the
long-term Longevity score. `goals.rules === 'before'` is the scoring up to 0.143 (0.144 and 0.145 came out the same day, so one mark covers both), kept only for Settings, How scores work, Scores before and
now. For Longevity `rules: 'before'` is the scoring of 0.144 to 0.147, with movement at 25 and no strength; it has its own date (`SCORED_LONG`). No score is ever saved, so a change of rules rescales every past day the same way and
the readings stay as they were. The charts say when the scoring last changed (`SCORED`, `SCORED_LONG`, `SCORED_SLEEP`, `scoredNote`, shown for 90 days).

A night Lumen had to estimate (`sleepHow` says 'estimate') stops at 90 (`EST_MAX`), because lying awake but still can read as sleep. Everett chose this on Jan 1 2027. The score carries `held`, what it would have been, and points.js counts the difference as `est`, never as a short night.

Every curve (`CURVES`) is flat past the point where large studies stop finding more benefit, so 100 never rewards
overdoing it. The directions come from the studies named in `METHODS`; the exact points and weights are Lumen's own
judgment, and no study has tested these scores as a whole. [RESEARCH-CHECK.md](RESEARCH-CHECK.md) lists each rule, its
source and whether it held up.

- **Sleep (one night):** length 50, closeness to the usual time 30, efficiency 20. No clock time earns points. At most 25 points
  above the length's own points. `sleepSpan` scores 28 or 90 nights, where regular timing and average length weigh the same.
  Times of night are points on a circle: compare them with `clockGap` and average them after `unwrap`, never raw.
  A night more than 2 hours off the usual counts as 2 hours (`spread`), so a few odd nights don't stand for 90.
- **Readiness:** heart rate asleep 46, HRV last night 27, HRV over 7 days 27. Temperature and breathing only take
  points off, up to 12.5 each (`off`), and 100 needs both. Each is judged against the person's
  own normal, which earns 78, so 100 is a great day for that person. How low the heart rate runs counts in Longevity only. Normal is
  the 60 nights before the last 7 (`normal`), less a spell of far-off nights that is over (`ordinary`: an illness two weeks ago made a strained night read 62, now 46, and 37 to 39 with no illness), or, with cycle tracking on, the same half of earlier cycles (`sameHalf`).
  Only warmth costs temperature points. Two illness signs stop it at 40, early estimates too, and one of them has to be temperature or
  breathing. Drinks the evening before are mentioned and change nothing. A fast heart with a low HRV far off normal, or for two nights, only says to take it easy (`illness().easy`).
  A short night limits it (`C.short`, naps counted): 3 h stops it at 30, 4 h at 45, 5 h at 55, 6 h at 85, no limit from
  6.5 h. Before there is a normal, sleep is part of the early estimate. The words start at 80, 60, 47 and 40 (`READY`).
- **Lives that change.** After a week of sleeping by day, two kinds of night lie over 4 hours apart and their middle is a time nobody slept, so the
  bedtime plan goes by one kind (`rhythm` in score.js), and the Sleep score says the times moved a lot. The night the clocks change is placed by the
  clock. Days the ring sent nothing for (`ringGone`) are missing, not idle: Movement skips them, as it does the steps of a day the ring was off, says so, is not held against the usual, and the roadmap names it.
  A cycle day has no phase until two full cycles are known. test/lives.test.js
- **Movement (7 days):** aerobic minutes 40, strength 25, steps 20, hard minutes 15. Anything that works the muscles counts as strength
  (`muscle.js`): hard work in full, lighter work half, on top of its aerobic minutes. Active calories earn nothing. A walk at
  1.34 m/s or more, by distance or the ring's motion, counts as moderate whatever the heart rate (`autowalk.js` `brisk`). Minutes with heart rate count as measured; the rest of the
  session is estimated from them and from its name or rating, the measured part counting fully from half the session. Rest
  days are left out of the step average. Today's score fades out the day about to leave the window (`activityLive`).
- **Longevity (90 days):** cardio fitness 35 (20 when it is an estimate), sleep 25, strength 15, resting heart rate 15, movement 10,
  multiplied together so a weak part pulls it down. What the body can do and its readings carry it, not minutes: movement counts as at
  least 30, so it costs about 10 points at most. Strength is push-ups in one set for the age and sex (`strength`, a year old at most; the
  first one also speaks for the days before it). It stops at 80 with fitness, sleep or strength under 50, at 90 without a measured VO2 max
  and at 95 without a strength check. A test at altitude is compared
  as it would read at sea level (`vo2Drop`). Without a test, `altitude.js` estimates it from age, sex, height, weight,
  resting heart rate and training, and gives nothing when one is missing. `risks.js` then multiplies the score for blood
  pressure, smoking, cholesterol, blood sugar and waist, never under half. A missing one costs nothing but stops it at 99.

100 means every part is at its best (`whole100`); a rounded 99.6 reads 99, and so does a score missing a part it needs.
`to100` lists what each part takes and what it costs.
