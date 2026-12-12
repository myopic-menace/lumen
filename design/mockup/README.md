# Lumen full app mock-up

A clickable design mock-up of Lumen's seven main screens (390 × 844 phone size). Every number in it is sample data.

Live version (interactive, needs a claude.ai sign-in): https://claude.ai/artifact/6LS3MsvgCGxicHzN6QJEMG
(the live copy still shows the first version; the files here are the current design)

## Screens

| # | Screen | Image | Source |
|---|--------|-------|--------|
| 1 | Today: ring battery, readiness with sleep and activity beside it, Lumen's read, stress and recovery bars, key vitals | [screens/1-today.png](screens/1-today.png) | [source/Main.dc.html](source/Main.dc.html) |
| 2 | Sleep: score, sleep stages through the night, overnight heart rate and HRV, what shaped last night | [screens/2-sleep.png](screens/2-sleep.png) | [source/Sleep.dc.html](source/Sleep.dc.html) |
| 3 | Recovery and stress: what went into readiness, stress timeline, strain and recovery over 7 days | [screens/3-recovery.png](screens/3-recovery.png) | [source/Recovery.dc.html](source/Recovery.dc.html) |
| 4 | Trends and insights: 7/30/90 day range, what moves your numbers, HRV and sleep trend charts | [screens/4-trends.png](screens/4-trends.png) | [source/Trends.dc.html](source/Trends.dc.html) |
| 5 | Log: meals, supplements, habits and journal tabs, calories and macros, water and coffee | [screens/5-log.png](screens/5-log.png) | [source/Log.dc.html](source/Log.dc.html) |
| 6 | Breathe: guided breathing patterns, session length, live heart rate, HRV and breathing rate | [screens/6-breathe.png](screens/6-breathe.png) | [source/Breathe.dc.html](source/Breathe.dc.html) |
| 7 | Scan food: barcode scanner, found product with nutrition, servings, search and label photo fallback | [screens/7-scan.png](screens/7-scan.png) | [source/Scan.dc.html](source/Scan.dc.html) |

[screens/all-screens.png](screens/all-screens.png) shows all seven side by side. Each image is the top of the
screen as it first opens; the screens scroll, so the source files hold more content below.

## Navigation in the prototype

The floating tab bar links Today, Sleep, Recovery, Trends and Log. The scores on Today open Recovery, Sleep
and Trends, Log has a Scan button, and Breathe and Scan have a back button.

## Look

Dark glass over a deep navy background with one soft aurora band: cards are translucent with a blurred
backdrop, a light top edge and a soft shadow. Aqua (`#A8E4F2`) marks actions and the current tab; teal, rose,
periwinkle and violet are kept for data. Muted text stays at 7:1 contrast or better on the cards.

The ring battery on Today is a pill with a battery glyph whose fill follows the charge, the percentage, and
the time left. Under 20% the fill turns rose and the caption reads "charge soon".

## Regenerating the images

`tools/render.mjs` renders every artboard to `screens/` at 390 × 844 (2x) and rebuilds `all-screens.png`.
It needs Node, Chrome and `playwright-core` (`npm i playwright-core` somewhere Node can find it, then
`node tools/render.mjs`). `tools/shim.js` is a small stand-in for the viewer runtime.

## About the source files

`source/*.dc.html` are design canvas artboards: HTML and inline CSS with a small template script
(`{{name}}` placeholders filled in by the script block at the bottom of each file). They load a viewer
runtime (`support.js`) that is not included here, so they do not open as plain pages in a browser; read them
as markup or render them with the tool above. `source/canvas.json` lists the artboards and their order.
