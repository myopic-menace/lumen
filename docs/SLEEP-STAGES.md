# Sleep stages and lying awake, estimated

The ring sends Lumen no sleep stages; its maker works them out in its own app. From January 2027 Lumen makes its own estimate (`stages.js`, weights in `stagesnet.js`).

## What it reads
For every half minute of the night: heart rate against the night's own middle and low, how much it varies over 90 seconds to 5 minutes, slow, middle and fast swings (the fast ones follow breathing), how regular the breathing swing is, short jumps in heart rate, and how strongly the hand moved (0x72 `acm`, else 0x6b `level`, else the activity minutes). These are the signals published work on wearables uses (Walch 2019, Altini and Kinnunen 2021, Fonseca 2023). Everything is relative to the same night, so a high or low heart rate as such says nothing.

Two small convolutional networks, taught apart, are averaged. Both lean a little toward awake (`lean`), so the totals of a clinic night come out even. They see about an hour and a half to each side. Afterwards, three minutes or more without a beat while the hand moves is awake, and a doze of 6 minutes between two long spells awake is too (Webster 1982).

## What it was taught on
- Bitbrain Open Access Sleep, OpenNeuro ds005555 (CC0): 103 nights with a finger pulse sensor, 85 of them with head movement. Stages agreed by three experts.
- Haaglanden Medisch Centrum sleep staging database 1.1, PhysioNet (CC BY 4.0): 148 nights with an ECG, people sent to a sleep clinic. These have no movement sensor. While teaching, movement was drawn from the other set by stage and heart rate jump.

The two sets disagree about deep sleep: the first has about 5% of sleep, the second about 20%. Light epochs of the first set are therefore only partly held against deep.

## How well it agrees with the experts
People left out of teaching, a fifth at a time, from a little before falling asleep to just after waking. How it is now (January 2, 2027, method 2), and the first method on the same test in brackets:

| | Finger sensor nights | Clinic nights (movement made up) |
| --- | --- | --- |
| Same stage, the middle night | 74% (71%) | 75% (75%) |
| Kappa, four stages | 0.52 (0.48) | 0.61 (0.61) |
| Half minutes awake that were found | 71% | 76% |
| Half minutes asleep kept as asleep | 96% | 97% |
| Middle miss a night, awake | 10 min (10) | 10 min (12) |
| Middle miss a night, deep | 43 min (50) | 22 min (23) |
| Middle miss a night, REM | 15 min (16) | 15 min (18) |
| Middle miss a night, light | 47 min (54) | 30 min (29) |
| Average lean, awake | +3 min (-5) | -5 min (-14) |
| Average lean, deep | +36 min (+50) | 0 min (+1) |

What changed: networks 40 wide instead of 24, two instead of three, and the lean from 0.2 to 0.5. Leaning against deep as well raises the finger nights to 76%, but the experts there call almost nothing deep (half of the nights under 2%), so that isn't taken as a fault. Making a stage harder to leave (a Viterbi path) was tried and made it no better. On this test the first method gets 0.48 on finger nights, not the 0.57 first written here.

Before 0.167.0 Time asleep, which the Sleep score uses, went by movement alone. Copied onto the finger sensor nights (a headband's movement in place of the hand's, so only a likeness), that rule misses the experts' time awake by about 15 minutes on the middle night at its best setting, and this estimate by 8.

For comparison, two experts agree on about 82% of half minutes, and the ring's maker reports 76% and kappa 0.65 for its own app on 35 healthy people (Robbins 2024). On 30 watch nights with heart rate only and no beats (Walch, PhysioNet sleep-accel) it does clearly worse and finds far too much time awake, so without beats there is no estimate.

## What is not known
No one has compared it with a sleep lab on this ring. Movement came from a headband, not a finger. Real stages of anyone's own nights aren't known, so their nights can only show that it behaves sensibly. Lying awake perfectly still still looks like sleep.

## Where it goes
`stageEst` on the day, apart from the measured fields: `{ how, hyp, awake, light, deep, rem, latency }`. Shown with "Estimated". From 0.167.0 (Everett's yes, Jan 2 2027) time asleep, efficiency and the time to fall asleep come from it (`stagesNight` in score.js, `sleepFrom: 'stages'`), so the Sleep score, averages and trends do too. What stillness said stays in `sleepStill`. It is not used where it says over 30 minutes more than stillness, or under half of it. Such a night is still an estimate (`sleepHow`) and its score stops at 90. Deep and REM minutes feed no score. `addStages` puts it once on the nights still on the phone. Raise `HOW` in `stages.js` when the method changes.
