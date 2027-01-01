# The built-in food list

`foods.txt` is the list people edit; `build.cjs` works out the numbers and writes `assets/web/js/foodlist.js`. Never edit the output by hand.

    node tools/food-list/build.cjs <folder with ABBREV.txt and FOOD_DES.txt> [show]

Each row: `name | amount | unit | numbers | other units and their share | other words for it`. A `~` in front marks an estimate, which the app always shows as "about".

Where the numbers come from:

- **USDA National Nutrient Database, Standard Reference 28** (public domain), written as `food id*grams`, added up for a dish. The npm package `fda-nutrient-database` carries the two text files.
- **Restaurant items** (`=kcal,protein,carbs,fat,sodium`): the chains' own published nutrition, read in December 2026 through nutriscan.app (Firehouse Subs, Chick-fil-A, Chipotle, Jersey Mike's), fastfoodnutrition.org (the Firehouse Thanksgiving sub: about 560, 1,060 and 1,680 kcal for small, medium and large) and chain menus. Menus change, so items sold in many versions are estimates.
- **Dishes with no single recipe** (a plate of nachos, sushi, pad thai) are ordinary helpings built from USDA foods or typical restaurant portions, and always estimates.

`test/foodphrases.test.js` checks about 350 ordinary phrases against this list.

A number USDA never measured for one of a dish's foods is left empty for the whole dish, and the app says it isn't known. It is never written as 0. Grams, ounces and cups are worked out from the size a helping names, then its weight in the list, then the cup weights in `foods.js` (`CUPG`). `test/math-food.test.js` checks them against USDA by hand.
